import test from 'node:test';
import assert from 'node:assert/strict';
import { extractEntitiesRuleBased, extractIndianDates } from './ner';
import {
  extractRakeKeywords,
  extractTextRankKeywords,
  summarizeExtractiveTextRank,
} from './keywords';

test('extractIndianDates parses and normalizes all Appendix B Indian date formats', () => {
  const sample = `
    Event 1: 15/08/2025
    Event 2: 04-02-2026
    Event 3: 22.11.2025
    Event 4: 12 Jan 2026
    Event 5: 26th January 2026
    Event 6: March 5, 2026
    Event 7: 2025-10-19
  `;
  const dates = extractIndianDates(sample);
  assert.ok(dates.normalized.includes('2025-08-15'));
  assert.ok(dates.normalized.includes('2026-02-04'));
  assert.ok(dates.normalized.includes('2025-11-22'));
  assert.ok(dates.normalized.includes('2026-01-12'));
  assert.ok(dates.normalized.includes('2026-01-26'));
  assert.ok(dates.normalized.includes('2026-03-05'));
  assert.ok(dates.normalized.includes('2025-10-19'));
});

test('extractEntitiesRuleBased extracts Don Bosco College people, venues, departments, orgs, and events', () => {
  const doc = `
    DON BOSCO COLLEGE, MAMPETTA, KOZHIKODE
    WORKSHOP REPORT: Hands-on Python Data Analytics
    Date: 18/09/2025 | Venue: Bosco Auditorium
    Organised by Department of Computer Applications in partnership with UL CyberPark Kozhikode.
    Inaugurated by Fr. Thomas Mathew and coordinated by Dr. Anitha Joseph and Prof. Rahul Menon.
  `;
  const entities = extractEntitiesRuleBased(doc);
  assert.ok(entities.normalizedDates.includes('2025-09-18'));
  assert.ok(entities.venues.some((v) => v.includes('Bosco Auditorium')));
  assert.ok(entities.departments.some((d) => d.includes('Computer Applications')));
  assert.ok(entities.people.includes('Fr. Thomas Mathew'));
  assert.ok(entities.people.includes('Dr. Anitha Joseph'));
  assert.ok(entities.people.includes('Prof. Rahul Menon'));
  assert.ok(entities.organisations.some((o) => o.includes('UL CyberPark')));
  assert.ok(entities.events.some((e) => e.includes('Hands-on Python Data Analytics')));
});

test('RAKE and TextRank extract relevant NAAC keywords and extractive summaries', () => {
  const text = `
    Don Bosco College Mampetta signed a Memorandum of Understanding with UL CyberPark Kozhikode.
    The collaboration enables industry internships, joint workshops on cloud computing, and student placement drives.
    Computer Applications students completed live software engineering projects mentored by industry architects.
    IQAC reviewed the annual collaboration outcomes and recorded verified evidence under Criterion 3.
    Faculty exchange sessions further strengthened curriculum enrichment and practical assessment rubrics.
  `;

  const rake = extractRakeKeywords(text, 6);
  const tr = extractTextRankKeywords(text, 6);
  const summary = summarizeExtractiveTextRank(text, 2);

  assert.ok(rake.length >= 3, 'RAKE should extract multiple phrases');
  assert.ok(tr.length >= 3, 'TextRank should extract multiple keywords');
  assert.equal(summary.length, 2, 'TextRank summarizer should return requested sentence count');
});
