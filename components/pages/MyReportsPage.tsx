'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronDown, ExternalLink, FilePlus2, MessageSquareWarning, Upload } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { Badge, Card, PageHeader, formatBytes, formatDate } from '@/components/ui/kit';
import { pageById } from '@/lib/pages';
import { STATUS_TEXT, isReturned, isVerified, isWaiting, newestFirst } from '@/lib/status';
import type { EvidenceArtifact } from '@/lib/types';
import { cn } from '@/lib/utils';

const page = pageById('my-reports');

type Filter = 'all' | 'waiting' | 'returned' | 'verified';
const FILTERS: Array<{ id: Filter; label: string; match: (e: EvidenceArtifact) => boolean }> = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'waiting', label: 'Waiting', match: isWaiting },
  { id: 'returned', label: 'Returned', match: isReturned },
  { id: 'verified', label: 'Verified', match: isVerified },
];

export function MyReportsPage() {
  const { evidence, currentUser } = useWorkspace();
  const mine = useMemo(() => newestFirst(evidence.filter((e) => e.uploadedBy === currentUser.id)), [evidence, currentUser.id]);
  const [filter, setFilter] = useState<Filter>(() => (mine.some(isReturned) ? 'returned' : 'all'));
  const list = mine.filter(FILTERS.find((f) => f.id === filter)!.match);

  return (
    <div className="space-y-6">
      <PageHeader
        title={page.label}
        hint={page.hint}
        actions={
          <div className="flex gap-2">
            <Link href="/create" className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold">
              <FilePlus2 className="h-4 w-4" aria-hidden /> New report
            </Link>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter reports">
        {FILTERS.map((f) => {
          const n = mine.filter(f.match).length;
          return (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors',
                filter === f.id
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              )}
            >
              {f.label} <span className={cn('ml-0.5 tabular-nums', filter === f.id ? 'text-brand-100' : 'text-slate-400')}>{n}</span>
            </button>
          );
        })}
      </div>

      <Card className="p-0 sm:p-0">
        {list.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-medium text-slate-700">
              {mine.length === 0 ? 'You have not sent any reports yet.' : 'No reports in this list.'}
            </p>
            {mine.length === 0 && (
              <p className="mt-1 text-sm text-slate-500">
                <Link href="/create" className="font-semibold text-brand-700">
                  Create a report
                </Link>{' '}
                or{' '}
                <Link href="/upload" className="font-semibold text-brand-700">
                  upload one you already have
                </Link>
                .
              </p>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((e) => (
              <ReportRow key={e.id} item={e} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function ReportRow({ item }: { item: EvidenceArtifact }) {
  const { criteria } = useWorkspace();
  const s = STATUS_TEXT[item.status];
  const criteriaNames = item.criterionIds
    .map((id) => criteria.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((c) => `${c.code} ${c.title}`);

  return (
    <li>
      <details className="group" open={isReturned(item)}>
        <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-slate-800">{item.title}</p>
            <p className="text-xs text-slate-500">
              Sent {formatDate(item.createdAt)} · {item.version}
            </p>
          </div>
          <Badge tone={s.tone}>{s.label}</Badge>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-3 px-5 pb-5 text-sm">
          {item.reviewNote && (
            <p
              className={cn(
                'flex gap-2 rounded-lg px-3 py-2',
                isReturned(item) ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-900'
              )}
            >
              <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                <span className="font-semibold">{item.reviewedBy || 'Reviewer'}:</span> {item.reviewNote}
              </span>
            </p>
          )}
          {item.summary && <p className="text-slate-600">{item.summary}</p>}
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            <div>
              <dt className="inline text-slate-500">File: </dt>
              <dd className="inline text-slate-700">
                {item.fileName} ({formatBytes(item.fileSizeBytes)})
              </dd>
            </div>
            <div>
              <dt className="inline text-slate-500">NAAC criteria: </dt>
              <dd className="inline text-slate-700">{criteriaNames.join(', ') || 'Not mapped yet'}</dd>
            </div>
          </dl>
          {item.aiGaps.length > 0 && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4" aria-hidden /> Warnings when you sent it
              </p>
              <ul className="mt-1 list-disc pl-6">
                {item.aiGaps.slice(0, 5).map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-4 pt-1">
            {item.downloadUrl && (
              <a href={item.downloadUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700">
                <ExternalLink className="h-4 w-4" aria-hidden /> Open the file
              </a>
            )}
            {isReturned(item) && (
              <Link href="/upload" className="inline-flex items-center gap-1 font-semibold text-brand-700">
                <Upload className="h-4 w-4" aria-hidden /> Upload a fixed version
              </Link>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
