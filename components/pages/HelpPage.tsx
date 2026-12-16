'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { Card, PageHeader } from '@/components/ui/kit';
import { pageById, pagesForRole } from '@/lib/pages';
import type { UserRole } from '@/lib/types';

const page = pageById('help');

const STEPS: Array<{ role: string; title: string; text: string }> = [
  { role: 'Staff', title: 'Create the report', text: 'Upload the poster, circular, attendance and photos. Write two or three lines about the event. ACCREDORA writes the report on the college letterhead.' },
  { role: 'Staff', title: 'Check and send', text: 'The report is checked for a title, a date and the required sections, and against earlier reports for duplicates. Red items must be fixed first.' },
  { role: 'Reviewer', title: 'Review', text: 'The reviewer reads a short summary, opens the file, corrects anything in place and saves a new version.' },
  { role: 'Reviewer', title: 'Verify or return', text: 'Verified reports go to the Report Library under their NAAC criteria. Returned reports go back to staff with a note.' },
];

const FAQ: Array<{ q: string; a: React.ReactNode; roles?: UserRole[] }> = [
  {
    q: 'Which files can I upload to create a report?',
    a: 'PDF, Word (.docx), Excel (.xlsx), CSV, plain text and images (JPG, PNG or WebP). Text in photos and scanned posters is read with OCR. Tick "Put in report as a photo" for event photographs you want printed in the report.',
    roles: ['staff'],
  },
  {
    q: 'The AI wrote something wrong. What do I do?',
    a: 'Every line of the report preview is editable. Click on the text, fix it, then download or send. The AI is told to use only facts from your files, but you are responsible for what you send.',
    roles: ['staff'],
  },
  {
    q: 'Why can I not send my report?',
    a: 'A red check failed: usually the date is missing, a required section (Objectives, Description or Outcomes) is too short, or the same report was already sent. Fix it and upload again. Amber items are only warnings.',
    roles: ['staff'],
  },
  {
    q: 'My report was returned. Where is the reviewer’s note?',
    a: (
      <>
        Open <Link href="/my-reports" className="font-semibold text-brand-700">My Reports</Link>. Returned reports open at the top with the note. Fix the
        report and upload the new version.
      </>
    ),
    roles: ['staff'],
  },
  {
    q: 'Can I change the report after a staff member sent it?',
    a: 'Yes. In Review & Verify choose "View & edit report", change any section and save. The version number goes up (v1 → v2) and you can download the edited PDF or Word file.',
    roles: ['reviewer', 'admin'],
  },
  {
    q: 'Do I have to write a note?',
    a: 'Only when you return a report, so the staff member knows what to fix. A note is optional when you verify.',
    roles: ['reviewer', 'admin'],
  },
  {
    q: 'How do I change the letterhead or the headings of the report?',
    a: (
      <>
        In <Link href="/templates" className="font-semibold text-brand-700">Report Templates</Link> you can change the college name, address lines, logo,
        footer, the heading (for example “REPORT OF THE EVENT”) and every field. The change applies to new reports at once.
      </>
    ),
    roles: ['admin'],
  },
  {
    q: 'How are reports mapped to NAAC criteria?',
    a: 'When a report is uploaded, its text is compared with the description and keywords of every criterion (embeddings or TF-IDF similarity) and the closest ones are suggested. Reviewers see the suggestion, and admins keep the list of criteria up to date in NAAC Criteria.',
  },
  {
    q: 'Does it work without an internet AI service?',
    a: 'Yes. When the Gemini API is not available, ACCREDORA writes the draft with its own built-in methods (keyword extraction, TextRank summarising and rule-based entity recognition). The text is simpler but every step still works.',
  },
  {
    q: 'This is the demo. Is my data saved?',
    a: 'In demo mode everything stays in your browser tab and resets when you reload the page. Once the college connects Firebase and staff sign in with Google, reports and files are stored in the cloud.',
  },
];

export function HelpPage() {
  const { activeRole } = useWorkspace();
  const pages = pagesForRole(activeRole).filter((p) => p.id !== 'help');
  const faq = FAQ.filter((f) => !f.roles || f.roles.includes(activeRole));

  return (
    <div className="space-y-6">
      <PageHeader title={page.label} hint={page.hint} />

      <Card>
        <h2 className="font-display text-lg font-semibold text-slate-900">How a report moves</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative rounded-xl bg-slate-50 p-4">
              <span className="font-mono text-xs font-semibold text-brand-700">
                {String(i + 1).padStart(2, '0')} · {s.role}
              </span>
              <p className="mt-1 font-semibold text-slate-900">{s.title}</p>
              <p className="mt-1 text-sm text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="p-0 sm:p-0">
          <h2 className="px-5 pt-5 font-display text-lg font-semibold text-slate-900 sm:px-6">Questions</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {faq.map((f) => (
              <li key={f.q}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 font-medium text-slate-800 hover:bg-slate-50 sm:px-6 [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{f.q}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="px-5 pb-5 text-sm leading-relaxed text-slate-600 sm:px-6">{f.a}</div>
                </details>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="h-fit">
          <h2 className="font-display text-base font-semibold text-slate-900">Your pages</h2>
          <ul className="mt-3 space-y-3">
            {pages.map((p) => (
              <li key={p.id}>
                <Link href={p.href} className="text-sm font-semibold text-brand-700 hover:text-brand-800">
                  {p.label}
                </Link>
                <p className="text-sm text-slate-500">{p.hint}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
