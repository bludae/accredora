import { GoogleGenAI } from '@google/genai';

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not set on the server. Add it to .env.local (see .env.example) or to your hosting provider\'s environment variables.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'accredora',
      },
    },
  });
}

/**
 * Gemini model used for generation. Set GEMINI_MODEL in .env.local to change it without
 * editing code (the default is the model the project was originally built with).
 */
export const ACCREDORA_AI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';

/**
 * Rejects if `promise` takes longer than `ms`, so a slow or stuck Gemini call never leaves a
 * spinner running forever. Callers catch the error and fall back to the local engines.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, what = 'Gemini'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${what} did not answer within ${Math.round(ms / 1000)} seconds`)),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/** True when a Gemini key is configured on the server. */
export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/** Turns a Gemini SDK error (often raw JSON) into one short readable sentence. */
export function describeGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'unknown error');
  try {
    const start = raw.indexOf('{');
    if (start >= 0) {
      const parsed = JSON.parse(raw.slice(start));
      const msg = parsed?.error?.message;
      if (typeof msg === 'string' && msg) return msg.slice(0, 200);
    }
  } catch {
    // not JSON; fall through
  }
  return raw.slice(0, 200);
}
