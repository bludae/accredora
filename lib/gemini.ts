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
