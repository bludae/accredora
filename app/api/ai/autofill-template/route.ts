import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { ACCREDORA_AI_MODEL, describeGeminiError, getGeminiClient, hasGeminiKey, withTimeout } from '@/lib/gemini';
import { buildAutofillPrompt, verifyAiAnswers, type AiFieldSpec } from '@/lib/ai-autofill';
import type { TemplateField } from '@/lib/types';
import type { AutofillSource } from '@/lib/ml/template-autofill';

export const runtime = 'nodejs';

const FIELD_TYPES = new Set<TemplateField['type']>(['text', 'textarea', 'date', 'number', 'select']);

function parseFields(input: unknown): TemplateField[] {
  if (!Array.isArray(input)) return [];
  const fields: TemplateField[] = [];
  for (const raw of input.slice(0, 40)) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as Record<string, unknown>;
    const name = typeof f.name === 'string' ? f.name.slice(0, 60) : '';
    const type = f.type as TemplateField['type'];
    if (!/^[A-Za-z][\w-]*$/.test(name) || !FIELD_TYPES.has(type)) continue;
    fields.push({
      id: name,
      name,
      label: typeof f.label === 'string' ? f.label.slice(0, 120) : name,
      type,
      required: Boolean(f.required),
      options: Array.isArray(f.options)
        ? f.options.filter((o): o is string => typeof o === 'string').map((o) => o.slice(0, 120)).slice(0, 60)
        : undefined,
    });
  }
  return fields;
}

function parseSources(input: unknown): AutofillSource[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 10)
    .filter((s): s is { fileName: string; text: string } =>
      Boolean(s) && typeof s.fileName === 'string' && typeof s.text === 'string'
    )
    .map((s) => ({ fileName: s.fileName.slice(0, 160), text: s.text.slice(0, 20_000) }))
    .filter((s) => s.text.trim().length > 0);
}

/**
 * POST { templateName, fields, sources, confidentialLocalOnly }
 * Asks Gemini to fill the form from the programme files, then keeps only answers whose quotes
 * are found in the files (see lib/ai-autofill.ts).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body?.confidentialLocalOnly) {
      return NextResponse.json({ suggestions: [], skipped: 'Local-Only Mode is on, so Gemini was not used.' });
    }
    if (!hasGeminiKey()) {
      return NextResponse.json({ suggestions: [], skipped: 'GEMINI_API_KEY is not set, so only local suggestions are shown.' });
    }
    const fields = parseFields(body?.fields);
    const sources = parseSources(body?.sources);
    const templateName = typeof body?.templateName === 'string' ? body.templateName.slice(0, 120) : 'Report';
    if (fields.length === 0 || sources.length === 0) {
      return NextResponse.json({ error: 'Send at least one form field and one file with text.' }, { status: 400 });
    }

    const specs: AiFieldSpec[] = fields.map((f) => ({ name: f.name, label: f.label, type: f.type, options: f.options }));
    const { systemInstruction, prompt } = buildAutofillPrompt(templateName, specs, sources);
    const ai = getGeminiClient();
    const response = await withTimeout(
      ai.models.generateContent({
        model: ACCREDORA_AI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    field: { type: Type.STRING },
                    value: { type: Type.STRING },
                    quote: { type: Type.STRING },
                  },
                  required: ['field', 'value', 'quote'],
                },
              },
            },
            required: ['answers'],
          },
        },
      }),
      60_000
    );

    let answers: unknown = [];
    try {
      answers = JSON.parse((response.text ?? '').trim() || '{}').answers;
    } catch {
      return NextResponse.json({ suggestions: [], skipped: 'Gemini returned an unreadable answer, so only local suggestions are shown.' });
    }
    const { suggestions, rejected } = verifyAiAnswers(answers, fields, sources);
    return NextResponse.json({ suggestions, rejected });
  } catch (error) {
    const message = describeGeminiError(error);
    // Not a hard failure: the client keeps its local suggestions.
    return NextResponse.json({ suggestions: [], skipped: `Gemini could not check the files (${message}).` });
  }
}
