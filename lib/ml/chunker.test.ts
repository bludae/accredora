import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkDocumentText, rankChunksTfIdf } from './chunker';

test('chunkDocumentText splits long evidence into overlapping sliding-window chunks', () => {
  const words = Array.from({ length: 260 }, (_, i) => `word${i + 1}`).join(' ');
  const chunks = chunkDocumentText(
    {
      evidenceId: 'ev-100',
      title: 'Annual IQAC Report',
      fileName: 'iqac_2025.pdf',
      department: 'IQAC',
      text: words,
    },
    100,
    25
  );
  assert.ok(chunks.length >= 3, 'Should produce at least 3 overlapping chunks');
  assert.ok(chunks[0].text.includes('word100'));
  assert.ok(chunks[1].text.includes('word76'), 'Second chunk must overlap last 25 words of first');
});

test('rankChunksTfIdf surfaces the exact relevant NAAC chunk with highest score', () => {
  const chunks = [
    ...chunkDocumentText({
      evidenceId: 'ev-1',
      title: 'MoU with UL CyberPark',
      fileName: 'mou_ul_cyberpark.pdf',
      department: 'Computer Applications',
      text: 'Don Bosco College Mampetta signed a Memorandum of Understanding with UL CyberPark Kozhikode for industry internships and student placement mentoring.',
    }),
    ...chunkDocumentText({
      evidenceId: 'ev-2',
      title: 'Annual Sports Meet',
      fileName: 'sports_meet_2025.pdf',
      department: 'Physical Education',
      text: 'Inter-collegiate athletics track and field championship held at the college main ground with gold medals in relay and long jump.',
    }),
  ];

  const ranked = rankChunksTfIdf('industry internships and MoU collaboration with CyberPark', chunks, 2);
  assert.equal(ranked[0]?.evidenceId, 'ev-1');
  assert.ok(ranked[0].score > ranked[1].score);
});
