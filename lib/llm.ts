// LLM call wrapper for PraxisCompliance agents.
// Pattern: prompt + JSON schema → Gemini API call (15 s limit) → Zod validate → 1 retry on the backup model
// → hardcoded fallback.
// A 429 (quota or rate limit) is never retried. Every fallback logs the real reason.
// When GEMINI_API_KEY is not set, skips straight to the fallback (offline demo mode).
// readImage() asks about an image the same way, but has no fallback: it throws instead.

import { unstable_cache } from "next/cache";
import { z } from "zod";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_BACKUP_MODEL = "gemini-3.1-flash-lite"; // second attempt, often free when the other is overloaded
const GEMINI_THINKING_LEVEL = "minimal"; // the lowest level these models support
const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

const MAX_ATTEMPTS = 2;
const ATTEMPT_TIMEOUT_MS = 15_000;
const REUSE_SECONDS = 24 * 60 * 60;

interface LLMCallOptions<T> {
  prompt: string;
  schema: z.ZodType<T>;
  fallback: T;
  /** Human-readable label for logging */
  agentName: string;
  /** Save a successful result for 24 hours and reuse it. Only useful when the same prompt repeats. */
  reuseFor24Hours?: boolean;
}

interface LLMCallResult<T> {
  result: T;
  usedFallback: boolean;
  /** When Gemini gave this answer (ISO date). Missing for fallback data. */
  checkedAt?: string;
}

interface InlineImage {
  mimeType: string;
  /** base64 */
  data: string;
}

interface ReadImageOptions<T> {
  prompt: string;
  image: InlineImage;
  schema: z.ZodType<T>;
  /** Human-readable label for logging */
  agentName: string;
  /** Limit for each attempt. There can be two. */
  timeoutMs: number;
  /** Stops asking when the user has left. */
  signal?: AbortSignal;
  /** Ask the backup model first, to get a different answer about the same image. */
  useBackupFirst?: boolean;
}

interface AskOptions {
  timeoutMs?: number;
  image?: InlineImage;
  signal?: AbortSignal;
  useBackupFirst?: boolean;
}

export const hasGeminiKey = Boolean(GEMINI_API_KEY);

class GeminiError extends Error {
  constructor(readonly status: number, body: string) {
    super(`Gemini API error ${status}: ${body}`);
  }
}

/**
 * Call the LLM with a structured-output prompt, validate the response,
 * retry once on failure, then fall back to the hardcoded fallback.
 */
export async function callLLM<T>(options: LLMCallOptions<T>): Promise<LLMCallResult<T>> {
  const { prompt, schema, fallback, agentName, reuseFor24Hours = false } = options;

  try {
    if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");

    const responseSchema = toGeminiSchema(schema);
    const ask = (text: string) => askGemini(text, schema, responseSchema, agentName);

    // The cache only stores what ask() returns, so a failed call is never saved.
    // The prompt is part of the cache key, so editing the sample data starts a new check.
    const getAnswer = reuseFor24Hours
      ? unstable_cache(ask, [agentName, GEMINI_MODEL, GEMINI_THINKING_LEVEL, JSON.stringify(responseSchema)], {
          revalidate: REUSE_SECONDS,
        })
      : ask;

    const { result, checkedAt } = await getAnswer(prompt);
    return { result, usedFallback: false, checkedAt };
  } catch (err) {
    console.error(`[${agentName}] FALLBACK: showing saved sample data. Reason: ${describeError(err)}`);
    return { result: fallback, usedFallback: true };
  }
}

/**
 * Ask Gemini about an image. Throws if it can't: there is no saved sample
 * for a user's own drawing, and we never show made-up data.
 */
export async function readImage<T>(options: ReadImageOptions<T>): Promise<T> {
  const { prompt, image, schema, agentName, timeoutMs, signal, useBackupFirst } = options;
  if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");

  const { result } = await askGemini(prompt, schema, toGeminiSchema(schema), agentName, {
    timeoutMs,
    image,
    signal,
    useBackupFirst,
  });
  return result;
}

/** True when trying again later may work: over the limit (429), a problem at Google (5xx) or no reply in time. */
export function isGeminiBusy(err: unknown): boolean {
  if (err instanceof GeminiError) return err.status === 429 || err.status >= 500;
  return err instanceof Error && err.name === "TimeoutError";
}

/**
 * Ask Gemini, with one retry unless the error is a 429. Throws the last error if no attempt works.
 * The retry uses the other model, because one is often free when the other is overloaded.
 */
async function askGemini<T>(
  prompt: string,
  schema: z.ZodType<T>,
  responseSchema: unknown,
  agentName: string,
  { timeoutMs = ATTEMPT_TIMEOUT_MS, image, signal, useBackupFirst = false }: AskOptions = {}
): Promise<{ result: T; checkedAt: string }> {
  for (let attempt = 1; ; attempt++) {
    const startedAt = Date.now();
    const useBackup = attempt === 1 ? useBackupFirst : !useBackupFirst;
    const model = useBackup ? GEMINI_BACKUP_MODEL : GEMINI_MODEL;
    try {
      const raw = await callGemini(model, prompt, responseSchema, { timeoutMs, image, signal });
      const result = schema.parse(extractJSON(raw));
      console.log(`[${agentName}] ${model} answered on attempt ${attempt} in ${Date.now() - startedAt} ms.`);
      return { result, checkedAt: new Date().toISOString() };
    } catch (err) {
      console.warn(`[${agentName}] Attempt ${attempt} (${model}) failed after ${Date.now() - startedAt} ms: ${describeError(err, timeoutMs)}`);
      const isRateLimited = err instanceof GeminiError && err.status === 429;
      if (isRateLimited || signal?.aborted || attempt >= MAX_ATTEMPTS) throw err;
    }
  }
}

async function callGemini(
  model: string,
  prompt: string,
  responseSchema: unknown,
  { timeoutMs = ATTEMPT_TIMEOUT_MS, image, signal }: AskOptions
): Promise<string> {
  const url = `${GEMINI_BASE_URL}/models/${model}:generateContent`;
  const body = {
    contents: [{ parts: image ? [toImagePart(image), { text: prompt }] : [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      thinkingConfig: { thinkingLevel: GEMINI_THINKING_LEVEL },
      responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: responseSchema } },
    },
  };

  const timeLimit = AbortSignal.timeout(timeoutMs);
  const res = await fetch(url, {
    method: "POST",
    // The key goes in a header, not the URL, so it can't end up in logged addresses.
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY ?? "" },
    body: JSON.stringify(body),
    // Covers the whole attempt, including reading the reply.
    signal: signal ? AbortSignal.any([signal, timeLimit]) : timeLimit,
  });

  if (!res.ok) {
    throw new GeminiError(res.status, await res.text());
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    const why = data?.candidates?.[0]?.finishReason ?? data?.promptFeedback?.blockReason ?? "no reason given";
    throw new Error(`Gemini response missing content text (${why})`);
  }
  return text;
}

/** The highest detail level, so thin lines and small print on a drawing stay readable. */
function toImagePart(image: InlineImage) {
  return { inlineData: image, mediaResolution: { level: "MEDIA_RESOLUTION_ULTRA_HIGH" } };
}

/**
 * Turn a Zod schema into the JSON schema Gemini must follow.
 * Drops the keywords Gemini doesn't document. Zod still checks those rules on the reply.
 */
function toGeminiSchema(schema: z.ZodType): unknown {
  const jsonSchema = z.toJSONSchema(schema, {
    override: ({ jsonSchema: node }) => {
      delete node.exclusiveMinimum;
      delete node.minLength;
      if (node.maximum === Number.MAX_SAFE_INTEGER) delete node.maximum;
    },
  });
  delete jsonSchema.$schema;
  return jsonSchema;
}

/** The real error on one line, so it stays together in the server log. */
export function describeError(err: unknown, timeoutMs = ATTEMPT_TIMEOUT_MS): string {
  if (!(err instanceof Error)) return String(err);
  if (err.name === "TimeoutError") return `no reply from Gemini within ${timeoutMs / 1000} seconds`;
  const cause = err.cause instanceof Error ? ` (cause: ${err.cause.message})` : "";
  return `${err.message}${cause}`.replace(/\s+/g, " ");
}

/** Strip markdown code fences and parse JSON from a possibly-wrapped LLM response */
function extractJSON(raw: string): unknown {
  const stripped = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(stripped);
}
