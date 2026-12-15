import test from 'node:test';
import assert from 'node:assert/strict';
import { keywordHintScore, rankCriteriaForDocument } from './embeddings';
import { SEED_CRITERIA } from '../seed-data';

const criteria = SEED_CRITERIA.map((c) => ({
  id: c.id,
  code: c.code,
  standardTitle: c.standardTitle,
  title: c.title,
  description: c.description,
  keywordHints: c.keywordHints,
}));

test('keyword hints count whole words and weigh the heading three times', () => {
  assert.equal(keywordHintScore('National Seminar on AI', ['seminar']), 3 / 4);
  assert.equal(keywordHintScore(`Report\n${'x '.repeat(60)}a seminar was held`, ['seminar']), 1 / 4);
  assert.equal(keywordHintScore('Seminars and workshops and a conference', ['seminar', 'workshop', 'conference']), 1);
  assert.equal(keywordHintScore('the ICTA lab', ['ICT']), 0);
  assert.equal(keywordHintScore('anything', []), 0);
});

test('local criteria ranking puts a seminar circular under research and seminars', async () => {
  const text =
    'DON BOSCO COLLEGE, MAMPETTA\nCIRCULAR\nNational Seminar on Artificial Intelligence in Education\n' +
    'The Department of Computer Applications is organising a one-day national seminar in the college auditorium. ' +
    'Faculty are requested to present papers. Projector and ICT support will be arranged.';
  const ranked = await rankCriteriaForDocument(text, criteria, { confidentialLocalOnly: true, topK: 3 });
  assert.equal(ranked[0].code, '3.1');
});

test('local criteria ranking puts an NSS rally under extension and outreach', async () => {
  const text = 'NSS Unit 142\nActivity: AIDS awareness rally\n48 volunteers took part in the community outreach in the panchayat.';
  const ranked = await rankCriteriaForDocument(text, criteria, { confidentialLocalOnly: true, topK: 3 });
  assert.equal(ranked[0].code, '3.2');
});
