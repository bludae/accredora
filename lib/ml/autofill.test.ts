import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectFieldRole,
  extractAcademicYear,
  extractKeyValueLines,
  extractParticipantCount,
  joinWrappedLines,
  keyMatchScore,
  suggestTemplateValues,
} from './template-autofill';
import { SEED_TEMPLATES } from '@/lib/seed-data';
import { splitSentences } from './text';
import type { EvidenceTemplate } from '@/lib/types';

const eventTemplate = SEED_TEMPLATES.find((t) => t.id === 'tpl-event-report') as EvidenceTemplate;
const workshopTemplate = SEED_TEMPLATES.find((t) => t.id === 'tpl-workshop-report') as EvidenceTemplate;

const CIRCULAR = `DON BOSCO COLLEGE, MAMPETTA
CIRCULAR No. CA/2026/14
Event: National Seminar on Responsible Artificial Intelligence
Organised by: Department of Computer Applications
Date: 14/02/2026
Venue: Seminar Hall
Coordinator: Prof. Rahul Menon
Resource Person: Dr. Anitha Nair, IIT Palakkad
Objectives:
1. To introduce students to ethical issues in AI.
2. To discuss responsible deployment of machine learning systems.`;

const REPORT_NOTES = `The seminar was inaugurated by the Principal and attended by 132 students from five departments.
Dr. Anitha Nair explained how bias enters training data and demonstrated fairness checks on real datasets.
Students took part in a hands-on session on model evaluation and transparency reporting.
The objective of the programme was to build awareness of responsible AI among undergraduate students.
Feedback collected from participants rated the session highly useful for their final-year projects.`;

test('key-value line extraction reads "Key: value" lines and ignores URLs and long sentences', () => {
  const pairs = extractKeyValueLines(
    'Venue: Main Auditorium\nhttps: //example.com\nThis is a long sentence that happens to contain a colon somewhere in the middle: yes\nDate - 14/02/2026'
  );
  assert.deepEqual(
    pairs.map((p) => p.key),
    ['Venue', 'Date']
  );
  assert.equal(pairs[0].value, 'Main Auditorium');
});

test('field roles and key matching use stemmed tokens plus role synonyms', () => {
  const coordinator = eventTemplate.fields.find((f) => f.name === 'coordinator')!;
  const resource = eventTemplate.fields.find((f) => f.name === 'resourcePersons')!;
  assert.equal(detectFieldRole(coordinator), 'coordinator');
  assert.equal(detectFieldRole(resource), 'resourcePerson');
  assert.ok(keyMatchScore('Convener', coordinator) >= 1);
  assert.ok(keyMatchScore('Coordinator', coordinator) > keyMatchScore('Convener', coordinator));
  assert.ok(keyMatchScore('Chief Guest', resource) >= 1);
  assert.equal(keyMatchScore('Venue', coordinator), 0);
});

test('pattern helpers find participant counts and academic years, but not years as counts', () => {
  assert.equal(extractParticipantCount('attended by 132 students from five departments'), 132);
  assert.equal(extractParticipantCount('Total participants: 85'), 85);
  assert.equal(extractParticipantCount('held in 2026 at the auditorium'), null);
  assert.equal(extractAcademicYear('Academic Year 2025-26'), '2025-26');
  assert.equal(extractAcademicYear('2025-27'), null);
});

test('event report is filled from a circular plus report notes', () => {
  const suggestions = suggestTemplateValues(
    eventTemplate,
    [
      { fileName: 'circular.pdf', text: CIRCULAR },
      { fileName: 'notes.docx', text: REPORT_NOTES },
    ],
    {}
  );
  const byField = Object.fromEntries(suggestions.map((s) => [s.fieldName, s]));

  assert.equal(byField.eventTitle.value, 'National Seminar on Responsible Artificial Intelligence');
  assert.equal(byField.eventTitle.confidence, 'high');
  assert.equal(byField.eventDate.value, '2026-02-14');
  assert.equal(byField.coordinator.value, 'Prof. Rahul Menon');
  assert.match(byField.resourcePersons.value, /Dr\. Anitha Nair/);
  assert.equal(byField.participantCount.value, '132');
  assert.equal(byField.participantCount.sourceFile, 'notes.docx');
  // Free-text fields keep what the circular says
  assert.equal(byField.venue.value, 'Seminar Hall');
  // Select fields (the workshop template still uses lists) only ever take one of the configured options
  const ws = Object.fromEntries(
    suggestTemplateValues(workshopTemplate, [{ fileName: 'circular.pdf', text: CIRCULAR }], {}).map((s) => [s.fieldName, s])
  );
  const deptField = workshopTemplate.fields.find((f) => f.name === 'department')!;
  assert.ok(deptField.options!.includes(ws.department.value));
  const venueField = workshopTemplate.fields.find((f) => f.name === 'venue')!;
  assert.ok(venueField.options!.includes(ws.venue.value));
  assert.equal(ws.department.value, 'Computer Applications');
  assert.equal(ws.venue.value, 'Seminar Hall');
  assert.match(byField.objectives.value, /^To introduce students to ethical issues in AI\./);
  assert.notEqual(byField.objectives.value, byField.eventTitle.value);
  // The narrative is a low-confidence TextRank draft made of real sentences
  assert.equal(byField.description.confidence, 'low');
  assert.ok(byField.description.value.length > 60);
  assert.ok(!byField.description.value.includes('Venue:'));
  // ...and it skips the letterhead and the objectives list
  assert.ok(!byField.description.value.includes('DON BOSCO'));
  assert.ok(!byField.description.value.includes('To introduce students'));
  assert.match(byField.description.value, /attended by 132 students/);
  // Photos are never "suggested"
  assert.equal(byField.photos, undefined);
});

test('host department is not mistaken for a collaborating organisation, and missing data is not guessed', () => {
  const suggestions = suggestTemplateValues(workshopTemplate, [{ fileName: 'circular.pdf', text: CIRCULAR }], {});
  const byField = Object.fromEntries(suggestions.map((s) => [s.fieldName, s]));
  assert.notEqual(byField.collaboratingOrg?.value, 'Department of Computer Applications');
  // The circular says nothing about duration or participant numbers
  assert.equal(byField.durationHours, undefined);
  assert.equal(byField.participantCount, undefined);
  assert.equal(suggestTemplateValues(workshopTemplate, [{ fileName: 'empty.txt', text: '   ' }]).length, 0);
  // A venue that is not in the college's configured list is not forced onto a list option
  const unknownVenue = suggestTemplateValues(
    workshopTemplate,
    [{ fileName: 'c.txt', text: 'Venue: Rooftop Garden\nEvent: Poetry Evening' }],
    {}
  );
  assert.equal(unknownVenue.find((s) => s.fieldName === 'venue'), undefined);
});

test('sentence splitter keeps titles and initials attached to names', () => {
  const s = splitSentences('The talk was led by Dr. Anitha Nair from IIT Palakkad. Circular No. 14 was issued by K. K. Safwan on time.');
  assert.deepEqual(s, [
    'The talk was led by Dr. Anitha Nair from IIT Palakkad.',
    'Circular No. 14 was issued by K. K. Safwan on time.',
  ]);
});

test('noisy poster OCR gives no gibberish suggestions and no "Venue:" line as the title', () => {
  const activityTemplate = SEED_TEMPLATES.find((t) => t.fields.some((f) => /activity title/i.test(f.label)));
  assert.ok(activityTemplate, 'seed data has an activity template');
  const ocr = [
    'ദ്വ 1 = WEDNESDAY ം MAMPETTA iT',
    '\\ hat =i] bie ꯗ od ഥ 2 J er യ | By 181 ] NY et 0 | ⓘ 4 ക dl Fr So. CR, of ആ be ꠅ Pe 4 ച y / ꠅ ഇ, > » Together for a healthier, stigma-free society a',
    'Venue: Seminar Hall',
  ].join('\n');
  const result = suggestTemplateValues(activityTemplate!, [{ fileName: 'poster.jpeg', text: ocr }]);
  for (const s of result) {
    assert.ok(!/=i\]|ꯗ|\biT\b/.test(s.value), `no gibberish in ${s.fieldName}: ${s.value}`);
    assert.ok(!/^venue:/i.test(s.value), `labelled line not used as ${s.fieldName}`);
  }
  assert.ok(result.some((s) => s.value === 'Seminar Hall'));
});

test('wrapped PDF lines, closing lines after a list and a heading line do not leak into the report', () => {
  const circular = [
    'DON BOSCO COLLEGE, MAMPETTA, KOZHIKODE',
    'Resource Person: Dr. Arun Kumar, Professor, Department of Computer Science, National Institute',
    'of Technology Calicut',
    'Objectives',
    '1. To introduce students to practical uses of artificial intelligence in teaching and learning.',
    '2. To discuss ethical and responsible use of generative AI tools by students.',
    'All BCA students are directed to attend. Attendance will be recorded.',
    'Principal',
  ].join('\n');
  const notes = [
    'Report Notes – National Seminar on AI in Education',
    '',
    'The seminar was inaugurated by the Principal at 10:00 AM. Dr. Arun Kumar delivered the keynote session on how machine learning models are used for adaptive learning.',
    '',
    'In the afternoon session, students worked in teams on a hands-on exercise that built a simple text classifier using open datasets.',
  ].join('\n');
  const byField = Object.fromEntries(
    suggestTemplateValues(eventTemplate, [
      { fileName: 'circular.pdf', text: circular },
      { fileName: 'notes.docx', text: notes },
    ]).map((s) => [s.fieldName, s.value])
  );
  const resource = Object.entries(byField).find(([k]) => /resource|guest/i.test(k))?.[1] || '';
  assert.match(resource, /National Institute of Technology Calicut/);
  const objectives = Object.entries(byField).find(([k]) => /objective/i.test(k))?.[1] || '';
  assert.equal(objectives.split('\n').length, 2, objectives);
  assert.doesNotMatch(objectives, /Principal|directed to attend/);
  const narrative = Object.entries(byField).find(([k]) => /narrative|description|outcome/i.test(k))?.[1] || '';
  assert.match(narrative, /inaugurated by the Principal/);

  assert.equal(joinWrappedLines('Venue: Hall\nof the college'), 'Venue: Hall of the college');
  assert.equal(joinWrappedLines('Ends here.\nnext line'), 'Ends here.\nnext line');
});
