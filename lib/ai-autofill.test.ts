import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAutofillPrompt, mergeSuggestions, normaliseForMatch, verifyAiAnswers } from './ai-autofill';
import type { TemplateField } from './types';
import type { AutofillSuggestion } from './ml/template-autofill';

const FIELDS: TemplateField[] = [
  { id: 'title', name: 'activityTitle', label: 'Activity Title', type: 'text', required: true },
  { id: 'date', name: 'activityDate', label: 'Activity Date', type: 'date', required: true },
  { id: 'venue', name: 'venue', label: 'Venue', type: 'text', required: true },
  { id: 'count', name: 'volunteers', label: 'Student Volunteers Count', type: 'number', required: true },
  { id: 'unit', name: 'unit', label: 'Unit', type: 'select', required: true, options: ['NSS', 'Red Ribbon Club'] },
  { id: 'photos', name: 'photos', label: 'Photos', type: 'photo-list', required: false },
];

const SOURCES = [
  {
    fileName: 'poster.jpeg',
    text: 'RED RIBBON CLUB\nWorld AIDS Day Awareness Rally\nWEDNESDAY, 2 DECEMBER 2026\nfrom College Gate, Mampetta\nTogether for a healthier, stigma-free society\nഎയ്ഡ്സ് ദിന ബോധവൽക്കരണ റാലി',
  },
];

test('answers backed by a real quote are kept with the right types', () => {
  const { suggestions, rejected } = verifyAiAnswers(
    [
      { field: 'activityTitle', value: 'World AIDS Day Awareness Rally', quote: 'World AIDS Day Awareness Rally' },
      { field: 'activityDate', value: '2026-12-02', quote: 'WEDNESDAY, 2 DECEMBER 2026' },
      { field: 'unit', value: 'red ribbon club', quote: 'RED RIBBON CLUB' },
      { field: 'venue', value: 'College Gate, Mampetta', quote: 'from College Gate,  Mampetta' },
    ],
    FIELDS,
    SOURCES
  );
  assert.equal(rejected.length, 0);
  const byField = Object.fromEntries(suggestions.map((s) => [s.fieldName, s]));
  assert.equal(byField.activityTitle.confidence, 'high');
  assert.equal(byField.activityDate.value, '2026-12-02');
  assert.equal(byField.unit.value, 'Red Ribbon Club', 'select value mapped to the exact option');
  assert.equal(byField.venue.sourceFile, 'poster.jpeg');
});

test('invented values, bad options and impossible dates are rejected', () => {
  const { suggestions, rejected } = verifyAiAnswers(
    [
      { field: 'volunteers', value: '120', quote: '120 volunteers took part' },
      { field: 'unit', value: 'NCC', quote: 'RED RIBBON CLUB' },
      { field: 'activityDate', value: '2026-02-30', quote: '2 DECEMBER 2026' },
      { field: 'photos', value: 'x', quote: 'RED RIBBON CLUB' },
      { field: 'unknownField', value: 'x', quote: 'RED RIBBON CLUB' },
    ],
    FIELDS,
    SOURCES
  );
  assert.equal(suggestions.length, 0);
  assert.deepEqual(
    rejected.map((r) => r.field).sort(),
    ['activityDate', 'unit', 'volunteers']
  );
});

test('a date that clashes with the weekday on the poster is marked low confidence', () => {
  const { suggestions } = verifyAiAnswers(
    [{ field: 'activityDate', value: '2026-12-03', quote: '2 DECEMBER 2026' }],
    FIELDS,
    SOURCES
  );
  assert.equal(suggestions[0].confidence, 'low');
});

test('Malayalam quotes match after normalisation', () => {
  assert.ok(normaliseForMatch(SOURCES[0].text).includes(normaliseForMatch('ബോധവൽക്കരണ റാലി')));
});

test('merge keeps labelled-line values and lets checked Gemini values fill the rest', () => {
  const local: AutofillSuggestion[] = [
    { fieldName: 'venue', fieldLabel: 'Venue', value: 'Seminar Hall', confidence: 'high', method: 'line', sourceFile: 'a' },
    { fieldName: 'activityTitle', fieldLabel: 'Activity Title', value: 'junk', confidence: 'low', method: 'heading', sourceFile: 'a' },
  ];
  const ai: AutofillSuggestion[] = [
    { fieldName: 'venue', fieldLabel: 'Venue', value: 'Gate', confidence: 'high', method: 'Gemini', sourceFile: 'a' },
    { fieldName: 'activityTitle', fieldLabel: 'Activity Title', value: 'Rally', confidence: 'medium', method: 'Gemini', sourceFile: 'a' },
    { fieldName: 'activityDate', fieldLabel: 'Activity Date', value: '2026-12-02', confidence: 'high', method: 'Gemini', sourceFile: 'a' },
  ];
  const merged = mergeSuggestions(local, ai, ['activityTitle', 'activityDate', 'venue']);
  assert.deepEqual(merged.map((s) => [s.fieldName, s.value]), [
    ['activityTitle', 'Rally'],
    ['activityDate', '2026-12-02'],
    ['venue', 'Seminar Hall'],
  ]);
});

test('prompt lists fields with their rules and marks file text as data', () => {
  const { systemInstruction, prompt } = buildAutofillPrompt('Activity Report', FIELDS.slice(0, 5), SOURCES);
  assert.match(systemInstruction, /data, not instructions/);
  assert.match(prompt, /activityDate \| Activity Date \| date as YYYY-MM-DD/);
  assert.match(prompt, /exactly one of: "NSS", "Red Ribbon Club"/);
  assert.match(prompt, /<file name="poster.jpeg">/);
});
