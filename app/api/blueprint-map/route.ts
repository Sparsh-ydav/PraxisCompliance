// Blueprint Map API route
// Takes an image of the user's drawing (form field "image"), asks Gemini to read the floor plan,
// and returns the cleaned reading. If that fails it says so: it never returns sample data.
// With the form field "secondOpinion" it asks the other AI model first.

import type { BlueprintMapResponse } from "@/lib/blueprint-map";
import { BLUEPRINT_PROMPT, cleanReading, GeminiReadingSchema } from "@/lib/blueprint-reading";
import { describeError, hasGeminiKey, isGeminiBusy, readImage } from "@/lib/llm";

// Two attempts of 30 s, plus time to receive the image.
export const maxDuration = 75;
const ATTEMPT_TIMEOUT_MS = 30_000;

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const AGENT_NAME = "BlueprintMap";

export async function POST(request: Request) {
  let bytes: Buffer;
  let mimeType: string;
  let isSecondOpinion: boolean;
  try {
    const form = await request.formData();
    isSecondOpinion = form.has("secondOpinion");
    const image = form.get("image");
    if (!(image instanceof File)) throw new Error('no file in the "image" field');
    if (image.size === 0) throw new Error("the file is empty");
    if (image.size > MAX_IMAGE_BYTES) throw new Error(`the file is over 4 MB (${image.size} bytes)`);

    bytes = Buffer.from(await image.arrayBuffer());
    const detected = detectImageType(bytes);
    if (!detected) throw new Error("the file is not a JPEG, PNG or WebP image");
    mimeType = detected;
  } catch (err) {
    console.warn(`[${AGENT_NAME}] bad_image: ${describeError(err)}`);
    return reply({ status: "error", reason: "bad_image" }, 400);
  }

  if (!hasGeminiKey) {
    console.error(`[${AGENT_NAME}] no_key: GEMINI_API_KEY is not set`);
    return reply({ status: "error", reason: "no_key" }, 503);
  }

  try {
    const answer = await readImage({
      prompt: BLUEPRINT_PROMPT,
      image: { mimeType, data: bytes.toString("base64") },
      schema: GeminiReadingSchema,
      agentName: AGENT_NAME,
      timeoutMs: ATTEMPT_TIMEOUT_MS,
      signal: request.signal,
      useBackupFirst: isSecondOpinion,
    });
    const reading = cleanReading(answer);
    if (!reading.isFloorPlan || reading.rooms.length === 0) return reply({ status: "not_a_plan" });
    return reply({ status: "ok", reading });
  } catch (err) {
    const reason = isGeminiBusy(err) ? "busy" : "failed";
    console.error(`[${AGENT_NAME}] ${reason}: ${describeError(err, ATTEMPT_TIMEOUT_MS)}`);
    return reply({ status: "error", reason }, reason === "busy" ? 503 : 502);
  }
}

function reply(body: BlueprintMapResponse, status = 200) {
  return Response.json(body, { status });
}

/** Checks the first bytes of the file, because the name and MIME type can be wrong. */
function detectImageType(bytes: Buffer): string | null {
  const hex = bytes.toString("hex", 0, 12);
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex.startsWith("89504e470d0a1a0a")) return "image/png";
  if (hex.startsWith("52494646") && hex.endsWith("57454250")) return "image/webp"; // "RIFF" size "WEBP"
  return null;
}
