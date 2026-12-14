import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyByHeading, suggestDocumentTitle } from './heading-rules';
import { extractEntitiesRuleBased } from './ner';

test('heading rules read the document type from real headings', () => {
  const cases: Array<[string, string | null]> = [
    ['DON BOSCO COLLEGE\nCIRCULAR No. DCA/2025-26/14   Date: 05/02/2026', 'circular_notice'],
    ['MEMORANDUM OF UNDERSTANDING\nbetween\nDON BOSCO COLLEGE', 'mou'],
    ['Minutes of the IQAC Meeting\nDate: 20/01/2026', 'meeting_minutes'],
    ['CERTIFICATE OF PARTICIPATION\nThis is to certify that Ms. Neethu Thomas', 'certificate'],
    ['Respondent,Class,Content Rating (1-5),Comments', 'feedback_form'],
    ['Activity: World AIDS Day Awareness Rally\nUnit: NSS', 'activity_report'],
    ['--- Sheet: Attendance ---\nSl No,Name,Class,Status', null],
  ];
  for (const [text, expected] of cases) {
    assert.equal(classifyByHeading('', text)?.label ?? null, expected, text.split('\n')[0]);
  }
});

test('heading rules only read the top of the document', () => {
  const body = ['ANNUAL ACTIVITY SUMMARY', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'The circular was sent to all staff.'].join('\n');
  assert.equal(classifyByHeading('', body)?.label ?? null, null);
});

test('document title comes from a labelled line or the first non-letterhead heading', () => {
  assert.equal(
    suggestDocumentTitle('DON BOSCO COLLEGE, MAMPETTA\nAffiliated to the University of Calicut\nEvent: National Seminar on Artificial Intelligence in Education\nDate: 14/02/2026'),
    'National Seminar on Artificial Intelligence in Education'
  );
  assert.equal(suggestDocumentTitle('MINUTES OF THE IQAC MEETING\nDate: 20/01/2026'), 'Minutes of the IQAC Meeting');
  assert.equal(suggestDocumentTitle('Respondent,Class,Content Rating (1-5),Comments\nR01,I BCA,4,Good'), '');
});

test('organisation names stay on one line and skip "Affiliated to the University"', () => {
  const text =
    'DON BOSCO COLLEGE, MAMPETTA\nAffiliated to the University of Calicut\nResource Person: Dr. Arun Kumar, National Institute of Technology Calicut\nIn association with: BrightPath Technologies, Kozhikode';
  const orgs = extractEntitiesRuleBased(text, { organisations: ['__none__'] }).organisations;
  assert.deepEqual(orgs, ['University of Calicut', 'National Institute of Technology Calicut', 'BrightPath Technologies']);
});

test('names survive PDF line wrapping without swallowing the next line', () => {
  const text =
    'Resource Person: Dr. Arun Kumar, Department of Computer Science, National Institute\nof Technology Calicut\n' +
    'Coordinator: Ms. Neethu Thomas\nTotal participants: 82\n' +
    'organised by the Internal Quality Assurance Cell, St.\nJoseph\'s College, Devagiri\n' +
    'in association with Kodenchery Primary Health Centre. The Primary Health Centre staff joined.';
  const entities = extractEntitiesRuleBased(text, { organisations: ['__none__'] });
  assert.ok(entities.people.includes('Ms. Neethu Thomas'), entities.people.join(' | '));
  assert.ok(!entities.people.some((p) => /Total/.test(p)), entities.people.join(' | '));
  assert.ok(entities.organisations.includes('National Institute of Technology Calicut'), entities.organisations.join(' | '));
  assert.ok(entities.organisations.includes("St. Joseph's College"), entities.organisations.join(' | '));
  assert.ok(entities.organisations.includes('Kodenchery Primary Health Centre'), entities.organisations.join(' | '));
  assert.ok(!entities.organisations.includes('Primary Health Centre'), entities.organisations.join(' | '));
});
