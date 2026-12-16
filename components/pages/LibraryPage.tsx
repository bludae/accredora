'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BadgeCheck, ExternalLink, FileText, Pencil, Search, X } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { Badge, Card, PageHeader, formatDate, inputClass } from '@/components/ui/kit';
import { pageById } from '@/lib/pages';
import { isVerified, newestFirst } from '@/lib/status';
import { EVIDENCE_CLASS_LABELS, type EvidenceArtifact } from '@/lib/types';
import { cn } from '@/lib/utils';

const page = pageById('library');

export function LibraryPage() {
  const { evidence, criteria } = useWorkspace();
  const verified = useMemo(() => newestFirst(evidence.filter(isVerified)), [evidence]);
  const linkedId = useSearchParams().get('id');
  const [query, setQuery] = useState('');
  const [criterionId, setCriterionId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => verified.find((e) => e.id === linkedId)?.id ?? null);

  const activeCriteria = useMemo(
    () =>
      criteria
        .filter((c) => c.status === 'active')
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [criteria]
  );

  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return verified.filter((e) => {
      if (criterionId && !e.criterionIds.includes(criterionId)) return false;
      if (!words.length) return true;
      const hay = `${e.title} ${e.department} ${e.uploadedByName} ${e.tags.join(' ')} ${e.summary}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [verified, query, criterionId]);

  const selected = verified.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader title={page.label} hint={page.hint} />

      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Search reports</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            className={cn(inputClass, 'pl-9')}
            placeholder="Search by title, department, person or topic"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by NAAC criterion"
          className={cn(inputClass, 'sm:w-72')}
          value={criterionId}
          onChange={(e) => setCriterionId(e.target.value)}
        >
          <option value="">All NAAC criteria</option>
          {activeCriteria.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} {c.title}
            </option>
          ))}
        </select>
      </div>

      <p className="text-sm text-slate-500">
        {list.length} of {verified.length} verified report{verified.length === 1 ? '' : 's'}
      </p>

      <div className={cn('grid grid-cols-1 gap-6', selected && 'lg:grid-cols-[minmax(0,1fr)_380px]')}>
        {list.length === 0 ? (
          <Card>
            <p className="text-sm text-slate-500">No verified reports match. Try a different word or criterion.</p>
          </Card>
        ) : (
          <ul className={cn('grid grid-cols-1 content-start gap-3', selected ? 'sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2' : 'sm:grid-cols-2 xl:grid-cols-3')}>
            {list.map((e) => (
              <li key={e.id}>
                <button
                  onClick={() => setSelectedId(e.id === selectedId ? null : e.id)}
                  aria-pressed={e.id === selectedId}
                  className={cn(
                    'card card-hover flex h-full w-full flex-col p-4 text-left',
                    e.id === selectedId && 'border-brand-400 ring-2 ring-brand-100'
                  )}
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <FileText className="h-3.5 w-3.5" aria-hidden />
                    {e.documentClass ? EVIDENCE_CLASS_LABELS[e.documentClass] : 'Report'}
                  </span>
                  <span className="mt-2 line-clamp-2 font-semibold text-slate-900">{e.title}</span>
                  <span className="mt-1 line-clamp-2 text-sm text-slate-500">{e.summary}</span>
                  <span className="mt-auto flex flex-wrap gap-1.5 pt-3">
                    {e.criterionIds.slice(0, 3).map((id) => {
                      const c = criteria.find((x) => x.id === id);
                      return c ? (
                        <Badge key={id} tone="brand">
                          {c.code}
                        </Badge>
                      ) : null;
                    })}
                    <span className="ml-auto text-xs text-slate-400">{formatDate(e.updatedAt || e.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selected && <LibraryDetail item={selected} onClose={() => setSelectedId(null)} />}
      </div>
    </div>
  );
}

function LibraryDetail({ item, onClose }: { item: EvidenceArtifact; onClose: () => void }) {
  const { criteria, activeRole } = useWorkspace();
  const mapped = item.criterionIds
    .map((id) => criteria.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  return (
    <Card className="h-fit lg:sticky lg:top-6">
      <div className="flex items-start justify-between gap-3">
        <Badge tone="success">
          <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Verified
        </Badge>
        <button onClick={onClose} aria-label="Close details" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X className="h-4 w-4" />
        </button>
      </div>
      <h2 className="mt-3 font-display text-lg font-semibold text-slate-900">{item.title}</h2>
      {item.summary && <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.summary}</p>}

      <dl className="mt-4 space-y-2 text-sm">
        <Row label="Department" value={item.department} />
        <Row label="Sent by" value={`${item.uploadedByName} · ${formatDate(item.createdAt)}`} />
        <Row label="Verified by" value={item.reviewedBy || '—'} />
        <Row label="Version" value={item.version} />
      </dl>

      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">NAAC criteria</p>
      {mapped.length ? (
        <ul className="mt-1.5 space-y-1 text-sm text-slate-700">
          {mapped.map((c) => (
            <li key={c.id}>
              <span className="font-mono text-xs font-semibold text-brand-700">{c.code}</span> {c.title}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-sm text-slate-500">Not mapped.</p>
      )}

      {item.reviewNote && (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <span className="font-semibold">Reviewer note:</span> {item.reviewNote}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {item.downloadUrl && (
          <a
            href={item.downloadUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"
          >
            <ExternalLink className="h-4 w-4" aria-hidden /> Open the file
          </a>
        )}
        {activeRole !== 'staff' && (
          <Link
            href={`/review?id=${encodeURIComponent(item.id)}`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Pencil className="h-4 w-4" aria-hidden /> View &amp; edit
          </Link>
        )}
      </div>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-slate-800">{value}</dd>
    </div>
  );
}
