import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import {
  ACCREDORA_AI_MODEL,
  describeGeminiError,
  getGeminiClient,
  hasGeminiKey,
  withTimeout,
} from '@/lib/gemini';
import { buildDraftPrompt, buildLocalDraft, readDraftAnswer } from '@/lib/report-draft';
import { parseTemplate } from '@/lib/server-template';
import type { AutofillSource } from '@/lib/ml/template-autofill';

export const runtime = 'nodejs';

function parseSources(input: unknown): AutofillSource[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 12)
    .filter(
      (s): s is AutofillSource =>
        typeof s === 'object' && s !== null &&
        typeof (s as AutofillSource).fileName === 'string' &&
        typeof (s as AutofillSource).text === 'string'
    )
    .map((s) => ({ fileName: s.fileName.slice(0, 160), text: s.text.slice(0, 20_000) }));
}

/**
 * POST { template, summary, sources: [{fileName, text}], localOnly? }
 * -> { values, notes, writer: 'gemini' | 'local', message? }
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Send the request as JSON.' }, { status: 400 });
  }
  const template = parseTemplate(body.template);
  if (!template) {
    return NextResponse.json({ error: 'A valid report template is required.' }, { status: 400 });
  }
  const summary = typeof body.summary === 'string' ? body.summary.slice(0, 4000) : '';
  const sources = parseSources(body.sources);
  if (!summary.trim() && sources.length === 0) {
    return NextResponse.json(
      { error: 'Write a short summary of the event or add at least one file with text.' },
      { status: 400 }
    );
  }

  // 1. Local ML draft (always available).
  const local = buildLocalDraft(template, summary, sources);

  if (body.localOnly) {
    return NextResponse.json({ ...local, writer: 'local', message: 'Local-Only Mode is on, so the AI writer was not used.' });
  }
  if (!hasGeminiKey()) {
    return NextResponse.json({ ...local, writer: 'local', message: 'No Gemini key is set, so the draft was made by the offline engine. Please check and complete it.' });
  }

  // 2. Gemini writes the sections; local values win for short fields they found.
  try {
    const { systemInstruction, prompt } = buildDraftPrompt(template, summary, sources);
    const response = await withTimeout(
      getGeminiClient().models.generateContent({
        model: ACCREDORA_AI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.4,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fields: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { name: { type: Type.STRING }, value: { type: Type.STRING } },
                  required: ['name', 'value'],
                },
              },
            },
            required: ['fields'],
          },
        },
      }),
      90_000
    );
    const ai = readDraftAnswer(template, JSON.parse((response.text ?? '').trim() || '{}'));
    const values = { ...local.values };
    const notes = [...local.notes];
    for (const f of template.fields) {
      const v = ai[f.name];
      if (!v) continue;
      if (f.type === 'textarea' || !values[f.name]) {
        values[f.name] = v;
        const i = notes.findIndex((n) => n.field === f.name);
        const note = { field: f.name, how: 'Written by Gemini from your summary and files' };
        if (i >= 0) notes[i] = note;
        else notes.push(note);
      }
    }
    return NextResponse.json({ values, notes, writer: 'gemini' });
  } catch (error) {
    return NextResponse.json({
      ...local,
      writer: 'local',
      message: `The AI writer failed (${describeGeminiError(error)}), so the offline draft is shown. Please check and complete it.`,
    });
  }
}
