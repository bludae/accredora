'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  FilePlus2,
  LayoutTemplate,
  ListChecks,
  MessageSquareWarning,
  Upload,
} from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { Badge, Card, formatDate } from '@/components/ui/kit';
import { STATUS_TEXT, isReturned, isVerified, isWaiting, newestFirst } from '@/lib/status';
import type { EvidenceArtifact } from '@/lib/types';
import { cn } from '@/lib/utils';

export function DashboardPage() {
  const { activeRole } = useWorkspace();
  return activeRole === 'staff' ? <StaffDashboard /> : <ReviewerDashboard />;
}

function Welcome({ line }: { line: string }) {
  const { currentUser } = useWorkspace();
  return (
    <div className="mb-6">
      <p className="text-sm font-medium text-brand-700">Dashboard</p>
      <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">Welcome back, {currentUser.displayName}</h1>
      <p className="mt-1 text-slate-500">{line}</p>
    </div>
  );
}

/** A single headline number. Text only, so it reads without colour. */
function StatTile({ label, value, hint, accent }: { label: string; value: number | string; hint?: string; accent?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className={cn('mt-1 font-display text-3xl font-bold tabular-nums text-slate-900', accent)}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function SectionTitle({ title, href, linkText }: { title: string; href?: string; linkText?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="font-display text-lg font-semibold text-slate-900">{title}</h2>
      {href && (
        <Link href={href} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">
          {linkText} <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

function ReportLine({ item, href, showOwner = false }: { item: EvidenceArtifact; href?: string; showOwner?: boolean }) {
  const s = STATUS_TEXT[item.status];
  const body = (
    <>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-800">{item.title}</p>
        <p className="text-xs text-slate-500">
          {showOwner ? `${item.uploadedByName} · ` : ''}
          {formatDate(item.createdAt)}
        </p>
      </div>
      <Badge tone={s.tone}>{s.label}</Badge>
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50">
          {body}
        </Link>
      ) : (
        <div className="flex items-center gap-3 py-2.5">{body}</div>
      )}
    </li>
  );
}

/* ============================== Staff ============================== */

function StaffDashboard() {
  const { evidence, currentUser } = useWorkspace();
  const mine = useMemo(() => newestFirst(evidence.filter((e) => e.uploadedBy === currentUser.id)), [evidence, currentUser.id]);
  const returned = mine.filter(isReturned);

  return (
    <div>
      <Welcome line="Here is where your event reports stand." />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Link
          href="/create"
          className="group relative overflow-hidden rounded-2xl bg-brand-600 p-6 text-white shadow-brand transition-transform hover:-translate-y-0.5"
        >
          <span aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
          <span aria-hidden className="absolute -bottom-16 right-10 h-40 w-40 rounded-full bg-white/5" />
          <FilePlus2 className="h-7 w-7" aria-hidden />
          <p className="mt-4 font-display text-xl font-bold">Create a report</p>
          <p className="mt-1 max-w-sm text-sm text-brand-100">
            Upload the poster, circular and photos, write two lines about the event, and get a finished report on the college letterhead.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold">
            Start <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        <Link
          href="/upload"
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-card transition-transform hover:-translate-y-0.5"
        >
          <Upload className="h-7 w-7 text-brand-600" aria-hidden />
          <p className="mt-4 font-display text-xl font-bold text-slate-900">Upload a finished report</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">
            Already have the report as PDF or Word? It is checked for missing sections and duplicates before it reaches the reviewer.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
            Upload <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile label="Reports sent" value={mine.length} />
        <StatTile label="Waiting for review" value={mine.filter(isWaiting).length} />
        <StatTile label="Returned to you" value={returned.length} accent={returned.length ? 'text-red-700' : undefined} />
        <StatTile label="Verified" value={mine.filter(isVerified).length} />
      </div>

      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle title="Needs your attention" />
          {returned.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> Nothing was returned. You are all caught up.
            </p>
          ) : (
            <ul className="space-y-3">
              {returned.slice(0, 4).map((e) => (
                <li key={e.id} className="rounded-xl border border-red-100 bg-red-50/60 p-3">
                  <p className="font-medium text-slate-800">{e.title}</p>
                  {e.reviewNote && (
                    <p className="mt-1 flex gap-2 text-sm text-red-800">
                      <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      <span>
                        <span className="font-semibold">{e.reviewedBy || 'Reviewer'}:</span> {e.reviewNote}
                      </span>
                    </p>
                  )}
                  <Link href="/upload" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
                    Upload a fixed version <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <SectionTitle title="Recent reports" href="/my-reports" linkText="All my reports" />
          {mine.length === 0 ? (
            <p className="text-sm text-slate-500">You have not sent any reports yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {mine.slice(0, 5).map((e) => (
                <ReportLine key={e.id} item={e} href="/my-reports" />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ========================= Reviewer & admin ========================= */

function ReviewerDashboard() {
  const { evidence, criteria, activeRole } = useWorkspace();
  const all = useMemo(() => newestFirst(evidence), [evidence]);
  const waiting = all.filter(isWaiting);
  const verified = all.filter(isVerified);

  const coverage = useMemo(() => {
    return criteria
      .filter((c) => c.status === 'active')
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
      .map((c) => {
        const count = verified.filter((e) => e.criterionIds.includes(c.id)).length;
        const target = Math.max(1, c.requiredCount || 1);
        return { c, count, target, done: count >= target };
      });
  }, [criteria, verified]);
  const covered = coverage.filter((r) => r.count > 0).length;

  return (
    <div>
      <Welcome
        line={
          waiting.length
            ? `${waiting.length} report${waiting.length === 1 ? ' is' : 's are'} waiting for review.`
            : 'No reports are waiting for review right now.'
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile label="Waiting for review" value={waiting.length} accent={waiting.length ? 'text-brand-700' : undefined} />
        <StatTile label="Returned to staff" value={all.filter(isReturned).length} />
        <StatTile label="Verified reports" value={verified.length} />
        <StatTile label="Criteria with evidence" value={`${covered}/${coverage.length}`} hint="at least one verified report" />
      </div>

      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card>
          <SectionTitle title="Waiting for you" href="/review" linkText="Open review queue" />
          {waiting.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> The queue is empty.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {waiting.slice(0, 6).map((e) => (
                <ReportLine key={e.id} item={e} showOwner href={`/review?id=${encodeURIComponent(e.id)}`} />
              ))}
            </ul>
          )}
          {activeRole === 'admin' && (
            <div className="mt-5 grid gap-2 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <Link href="/templates" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <LayoutTemplate className="h-4 w-4 text-brand-600" aria-hidden /> Edit report templates
              </Link>
              <Link href="/criteria" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <ListChecks className="h-4 w-4 text-brand-600" aria-hidden /> Edit NAAC criteria
              </Link>
            </div>
          )}
        </Card>

        <Card>
          <SectionTitle title="NAAC criteria coverage" href="/library" linkText="Report library" />
          <p className="-mt-1 mb-4 text-sm text-slate-500">Verified reports per criterion, against the number the IQAC wants.</p>
          <ul className="space-y-3" aria-label="Verified reports per NAAC criterion">
            {coverage.map(({ c, count, target, done }) => (
              <li key={c.id} title={`${c.code} ${c.title}: ${count} of ${target} verified`}>
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="w-9 shrink-0 font-mono text-xs font-semibold text-slate-500">{c.code}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-700">{c.title}</span>
                  <span className="shrink-0 tabular-nums text-slate-600">
                    {count}/{target}
                  </span>
                  {done && (
                    <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Done
                    </span>
                  )}
                </div>
                <div className="ml-11 mt-1 h-2 rounded-full bg-slate-100">
                  <div
                    className="h-2 rounded-full bg-brand-500 transition-[width] duration-500"
                    style={{ width: `${Math.min(100, (count / target) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-6">
        <SectionTitle title="Recently verified" href="/library" linkText="See all" />
        {verified.length === 0 ? (
          <p className="text-sm text-slate-500">No verified reports yet.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-x-8 divide-y divide-slate-100 md:grid-cols-2 md:divide-y-0">
            {verified.slice(0, 6).map((e) => (
              <ReportLine key={e.id} item={e} showOwner href={`/library?id=${encodeURIComponent(e.id)}`} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
