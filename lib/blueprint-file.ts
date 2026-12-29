// Turns an uploaded floor plan (PDF, PNG, JPG or WebP) into one clean image for the AI and the map.
// Browser only: it draws on a canvas. pdf.js is downloaded the first time someone picks a PDF.

export interface PreparedBlueprint {
  blob: Blob; // JPEG to send to the server, at most 3.5 MB (Vercel rejects bodies over 4.5 MB)
  url: string; // object URL of a sharp image for the map; the caller revokes it
  width: number; // size of the image behind url
  height: number;
  pixels: ImageData; // same picture, longest side at most 1600 px, for wall detection
  pageNumber: number; // 1 for images
  pageCount: number; // 1 for images
}

export type BlueprintFileErrorCode = "unsupported" | "too_large" | "unreadable" | "password" | "empty";

/** The message is plain English, ready to show the user. */
export class BlueprintFileError extends Error {
  code: BlueprintFileErrorCode;

  constructor(code: BlueprintFileErrorCode, message: string) {
    super(message);
    this.name = "BlueprintFileError";
    this.code = code;
  }
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 3_500_000;
const MAP_SIDE = 3000; // longest side in pixels; safely under every browser's canvas limit
const UPLOAD_SIDES = [2400, 2000, 1600, 1200]; // tried in order until the JPEG is small enough
const UPLOAD_QUALITIES = [0.92, 0.85, 0.75];
const PIXELS_SIDE = 1600;
const MIN_IMAGE_SIDE = 200;

type FileType = "application/pdf" | "image/png" | "image/jpeg" | "image/webp";

interface Drawing {
  canvas: HTMLCanvasElement;
  pageNumber: number;
  pageCount: number;
}

export async function prepareBlueprint(
  file: File,
  options: { pageNumber?: number; signal?: AbortSignal } = {}
): Promise<PreparedBlueprint> {
  const { pageNumber = 1, signal } = options;
  signal?.throwIfAborted();
  if (file.size === 0) {
    throw new BlueprintFileError("empty", "This file is empty. Please choose another file.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new BlueprintFileError("too_large", "This file is over 25 MB. Please upload a smaller one.");
  }

  const type = await detectType(file);
  signal?.throwIfAborted();
  const { canvas, ...page } =
    type === "application/pdf"
      ? await drawPdfPage(file, pageNumber, signal)
      : { canvas: await drawImageFile(file, type), pageNumber: 1, pageCount: 1 };

  try {
    signal?.throwIfAborted();
    const pixels = readPixels(canvas);
    const blob = await makeUpload(canvas, signal);
    signal?.throwIfAborted();
    const mapImage = await toBlob(canvas, "image/png");
    signal?.throwIfAborted();
    return { blob, url: URL.createObjectURL(mapImage), width: canvas.width, height: canvas.height, pixels, ...page };
  } finally {
    freeCanvas(canvas);
  }
}

/** Looks at the first bytes, because names and MIME types can be wrong. */
async function detectType(file: File): Promise<FileType> {
  let start: string;
  try {
    start = String.fromCharCode(...new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  } catch {
    throw unreadable();
  }
  if (start.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (start.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (start.startsWith("RIFF") && start.startsWith("WEBP", 8)) return "image/webp";
  if (start.includes("%PDF-")) return "application/pdf"; // some programs write a few bytes before it
  throw new BlueprintFileError(
    "unsupported",
    "This file type isn't supported. Please upload your floor plan as a PDF, PNG, JPG or WebP file."
  );
}

// --- Images ---

async function drawImageFile(file: File, type: FileType): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    // "from-image" turns phone photos the right way up.
    bitmap = await createImageBitmap(file.slice(0, file.size, type), { imageOrientation: "from-image" });
  } catch {
    throw unreadable();
  }
  try {
    if (Math.min(bitmap.width, bitmap.height) < MIN_IMAGE_SIDE) {
      throw new BlueprintFileError(
        "unreadable",
        `This image is too small to read (${bitmap.width} × ${bitmap.height} pixels). Please upload one that is at least ${MIN_IMAGE_SIDE} pixels on each side.`
      );
    }
    return drawScaled(bitmap, MAP_SIDE);
  } finally {
    bitmap.close();
  }
}

// --- PDFs ---

let pdfjsPromise: Promise<typeof import("pdfjs-dist/legacy/build/pdf.mjs")> | undefined;

// The legacy build also runs in browsers that are a few years old.
function loadPdfjs() {
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).href;
    return pdfjs;
  });
  return pdfjsPromise;
}

// Scanned drawings (CCITT, JBIG2 and JPEG 2000 images) and symbol fonts need these files, or they come out
// blank. pdf.js asks for them by name, so each name is mapped to its copy on our own site.
// Not included: the 168 character maps for Chinese, Japanese and Korean fonts that aren't embedded in the PDF.
const PDF_EXTRA_FILES: Record<string, URL> = {
  "jbig2.wasm": new URL("pdfjs-dist/wasm/jbig2.wasm", import.meta.url),
  "openjpeg.wasm": new URL("pdfjs-dist/wasm/openjpeg.wasm", import.meta.url),
  "FoxitSymbol.pfb": new URL("pdfjs-dist/standard_fonts/FoxitSymbol.pfb", import.meta.url),
  "FoxitDingbats.pfb": new URL("pdfjs-dist/standard_fonts/FoxitDingbats.pfb", import.meta.url),
};

class PdfExtraFiles {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = PDF_EXTRA_FILES[filename];
    if (!url) throw new Error(`${filename} is not included`); // pdf.js then skips that text
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${filename}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

async function drawPdfPage(file: File, wantedPage: number, signal?: AbortSignal): Promise<Drawing> {
  const pdfjs = await loadPdfjs().catch(() => {
    pdfjsPromise = undefined; // try again next time
    throw new BlueprintFileError(
      "unreadable",
      "The PDF reader didn't load. Please check your connection and try again."
    );
  });
  const data = await file.arrayBuffer().catch(() => {
    throw unreadable();
  });
  signal?.throwIfAborted();

  const task = pdfjs.getDocument({ data, BinaryDataFactory: PdfExtraFiles });
  let canvas: HTMLCanvasElement | undefined;
  try {
    const pdf = await task.promise;
    signal?.throwIfAborted();
    const pageCount = pdf.numPages;
    if (pageCount === 0) {
      throw new BlueprintFileError("empty", "This PDF has no pages. Please choose another file.");
    }
    const pageNumber = Math.min(Math.max(Math.trunc(wantedPage) || 1, 1), pageCount);
    const page = await pdf.getPage(pageNumber);
    signal?.throwIfAborted();

    // Fit every sheet size, from letter to A0, to the same number of pixels. The viewport includes page rotation.
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: MAP_SIDE / Math.max(size.width, size.height) });
    canvas = makeCanvas(viewport.width, viewport.height);
    const render = page.render({ canvas, viewport }); // pdf.js paints the white background
    const cancel = () => render.cancel();
    signal?.addEventListener("abort", cancel);
    await render.promise.finally(() => signal?.removeEventListener("abort", cancel));
    return { canvas, pageNumber, pageCount };
  } catch (error) {
    if (canvas) freeCanvas(canvas);
    signal?.throwIfAborted();
    if (error instanceof BlueprintFileError) throw error;
    if (error instanceof pdfjs.PasswordException) {
      throw new BlueprintFileError(
        "password",
        "This PDF is locked with a password. Please save a copy without the password and upload that."
      );
    }
    throw unreadable();
  } finally {
    await task.destroy().catch(() => {}); // also stops the worker
  }
}

// --- Canvas helpers ---

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** Safari keeps canvas memory for a long time unless the canvas is shrunk. */
function freeCanvas(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 0;
}

/** Copies a picture onto a white canvas, shrinking it to fit maxSide. Never enlarges. */
function drawScaled(source: ImageBitmap | HTMLCanvasElement, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const canvas = makeCanvas(source.width * scale, source.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw outOfMemory();
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function readPixels(source: HTMLCanvasElement): ImageData {
  const canvas = drawScaled(source, PIXELS_SIDE);
  try {
    return canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    freeCanvas(canvas);
  }
}

/** Lowers the JPEG quality first, then the size, until it fits the upload limit. */
async function makeUpload(source: HTMLCanvasElement, signal?: AbortSignal): Promise<Blob> {
  for (const side of UPLOAD_SIDES) {
    const canvas = drawScaled(source, side);
    try {
      for (const quality of UPLOAD_QUALITIES) {
        const blob = await toBlob(canvas, "image/jpeg", quality);
        signal?.throwIfAborted();
        if (blob.size <= MAX_UPLOAD_BYTES) return blob;
      }
    } finally {
      freeCanvas(canvas);
    }
  }
  throw new BlueprintFileError("too_large", "This drawing is too detailed to send. Please upload a smaller version.");
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(outOfMemory())), type, quality);
  });
}

function unreadable() {
  return new BlueprintFileError(
    "unreadable",
    "We couldn't open this file. It may be damaged or too big for your browser. Please export it again or try another file."
  );
}

function outOfMemory() {
  return new BlueprintFileError(
    "unreadable",
    "Your browser ran out of memory for this drawing. Please close some tabs or upload a smaller file."
  );
}
