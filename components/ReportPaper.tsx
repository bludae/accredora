'use client';

import React from 'react';
import type { EvidenceTemplate } from '@/lib/types';
import {
  detailFields,
  formatFieldValue,
  reportHeading,
  sectionFields,
  splitListItems,
  splitPipes,
  titleField,
  type ReportValues,
} from '@/lib/report';
import { cn } from '@/lib/utils';

/**
 * The report shown as a page on the college letterhead (same layout as the PDF).
 * With `onChange` every part of the report can be edited in place.
 */
export function ReportPaper({
  template,
  values,
  onChange,
  photos = [],
  notes = {},
}: {
  template: EvidenceTemplate;
  values: ReportValues;
  onChange?: (name: string, value: string) => void;
  photos?: string[];
  /** Small "how the AI found this" text shown under a section while editing. */
  notes?: Record<string, string>;
}) {
  const editable = Boolean(onChange);
  const title = titleField(template);
  const subtitle = splitPipes(template.headerSubtitle);
  const footer = splitPipes(template.footerText);

  return (
    <article className="mx-auto w-full max-w-[794px] rounded-sm bg-white font-serif text-[15px] leading-relaxed text-black shadow-lift ring-1 ring-slate-200">
      {/* Letterhead */}
      <header className="px-6 pt-6 sm:px-12">
        <div className="flex items-center justify-center gap-3">
          {template.logoDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={template.logoDataUrl} alt="" className="h-12 w-12 object-contain" />
          )}
          <p className="text-center text-2xl font-bold tracking-wide text-[#1F2A6B] sm:text-3xl">{template.headerTitle}</p>
        </div>
        {subtitle.map((line, i) => (
          <p key={i} className={cn('text-center', i === 0 ? 'text-xs font-bold text-[#1F2A6B]' : 'text-[10px] text-slate-700')}>
            {line}
          </p>
        ))}
        <div className="mt-2 h-[2px] bg-[#C8102E]" />
      </header>

      <div className="px-6 py-6 sm:px-14">
        <p className="text-center font-bold underline underline-offset-2">{reportHeading(template)}</p>

        {title &&
          (editable ? (
            <input
              aria-label={title.label}
              value={values[title.name] || ''}
              onChange={(e) => onChange?.(title.name, e.target.value)}
              placeholder={title.placeholder || title.label}
              className="mt-2 w-full rounded border border-dashed border-slate-300 bg-amber-50/40 px-2 py-1 text-center font-bold focus:border-brand-500 focus:outline-none"
            />
          ) : (
            <p className="mt-2 text-center font-bold">{values[title.name] || '—'}</p>
          ))}

        {detailFields(template)
          .filter((f) => f.showInReport && values[f.name])
          .map((f) => (
            <p key={f.name} className="mt-1">
              <b>{f.label}:</b> {formatFieldValue(f, values[f.name])}
            </p>
          ))}

        {sectionFields(template).map((f) => {
          const raw = values[f.name] || '';
          const isList = f.format === 'numbered' || f.format === 'bullets';
          return (
            <section key={f.name} className="mt-6">
              <p className="mb-2 font-bold underline underline-offset-2">
                {f.label}
                {isList ? ':' : ''}
              </p>
              {editable ? (
                <>
                  <textarea
                    aria-label={f.label}
                    value={raw}
                    onChange={(e) => onChange?.(f.name, e.target.value)}
                    rows={isList ? Math.max(4, splitListItems(raw).length + 1) : Math.max(6, Math.ceil(raw.length / 85) + 1)}
                    placeholder={isList ? 'One point per line' : 'Write the paragraph here'}
                    className="w-full resize-y rounded border border-dashed border-slate-300 bg-amber-50/40 px-2 py-1.5 text-justify focus:border-brand-500 focus:outline-none"
                  />
                  <p className="mt-1 font-sans text-xs text-slate-500">
                    {isList ? 'One point per line. Numbers and bullets are added for you. ' : ''}
                    {notes[f.name] ? `Source: ${notes[f.name]}` : ''}
                  </p>
                </>
              ) : isList ? (
                f.format === 'numbered' ? (
                  <ol className="ml-8 list-decimal space-y-2 text-justify">
                    {splitListItems(raw).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ol>
                ) : (
                  <ul className="ml-8 space-y-2 text-justify">
                    {splitListItems(raw).map((item, i) => (
                      <li key={i} className="relative pl-1 before:absolute before:-left-5 before:content-['-']">
                        {item}
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <p className="whitespace-pre-line text-justify">{raw || '—'}</p>
              )}
            </section>
          );
        })}

        {photos.length > 0 && (
          <section className="mt-6">
            <p className="mb-2 font-bold underline underline-offset-2">Photographs:</p>
            <div className="grid grid-cols-2 gap-3">
              {photos.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={src} alt={`Event photograph ${i + 1}`} className="aspect-[4/3] w-full rounded object-cover" />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Footer */}
      <footer className="px-6 pb-5 sm:px-12">
        <div className="mb-2 h-[2px] bg-[#C8102E]" />
        <div className="grid grid-cols-3 gap-2 font-sans text-[10px] text-slate-700">
          {footer.map((part, i) => (
            <div key={i} className={cn(i === 0 ? 'font-bold text-[#C8102E]' : '', i === 1 ? 'text-center' : '', i === 2 ? 'text-right' : '')}>
              {part.split(';').map((p, j) => (
                <div key={j}>{p.trim()}</div>
              ))}
            </div>
          ))}
        </div>
      </footer>
    </article>
  );
}
