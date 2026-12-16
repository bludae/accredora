import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanExtractedText, judgeToken, lineReadability, weekdayConsistency } from './text-quality';

// Real Tesseract output from a WhatsApp poster (mixed Malayalam/English, decorative fonts).
const POSTER_OCR = [
  'ദ്വ 1 = WEDNESDAY ം MAMPETTA iT',
  '\\ hat =i] bie ꯗ od ഥ 2 J er യ | By 181 ] NY et 0 | ⓘ 4 ക dl Fr So. CR, of ആ be ꠅ Pe 4 ച y / ꠅ ഇ, > » Together for a healthier, stigma-free society a',
].join('\n');

test('judgeToken separates words from OCR noise', () => {
  for (const good of ['Seminar', 'NSS', 'IQAC', '12/03/2026', '10:30am', 'stigma-free', 'of', 'B.Com', 'ബോധവൽക്കരണം', 'കോളേജ്', 'a']) {
    assert.equal(judgeToken(good), 'good', good);
  }
  for (const bad of ['=i]', 'ꯗ', 'ഥ', 'J', 'iT', 'dl', '»', '\\']) {
    assert.equal(judgeToken(bad), 'bad', bad);
  }
  assert.equal(judgeToken('-'), 'neutral');
  assert.equal(judgeToken('ദ്വ'), 'neutral', 'two-letter Malayalam fragment is not counted either way');
});

test('clean document lines are kept exactly as they are', () => {
  const text = 'Event: National Seminar on Data Science\nVenue: Seminar Hall, Don Bosco College\nDate: 12/03/2026';
  const cleaned = cleanExtractedText(text);
  assert.equal(cleaned.text, text);
  assert.equal(cleaned.droppedLines, 0);
  assert.ok(lineReadability('Venue: Seminar Hall') > 0.9);
});

test('poster gibberish is dropped and the readable phrase is rescued', () => {
  const cleaned = cleanExtractedText(POSTER_OCR);
  assert.ok(!cleaned.text.includes('=i]'));
  assert.ok(!cleaned.text.includes('iT'));
  assert.ok(cleaned.text.includes('Together for a healthier, stigma-free society'));
  assert.ok(!/society a$/.test(cleaned.text), 'stray trailing letter removed');
  assert.equal(cleaned.droppedLines, 1);
  assert.equal(cleaned.rescuedLines, 1);
});

test('weekday check catches dates that do not fit the poster', () => {
  assert.equal(weekdayConsistency('2026-12-09', 'WEDNESDAY, 9 December'), 'match');
  assert.equal(weekdayConsistency('2026-12-08', 'held on Wednesday'), 'mismatch');
  assert.equal(weekdayConsistency('2026-12-08', 'no weekday here'), 'unknown');
  assert.equal(weekdayConsistency('2026-12-08', 'Monday and Tuesday'), 'unknown');
});
