'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Archive,
  Lock,
  FileCheck2,
  FileEdit,
} from 'lucide-react';
import type { EvidenceStatus, GeneratedDocStatus, SubmissionStatus } from '@/lib/types';

export function EvidenceStatusLabel({ status }: { status: EvidenceStatus }) {
  const config: Record<
    EvidenceStatus,
    { label: string; icon: React.ReactNode; className: string }
  > = {
    verified: {
      label: 'Verified',
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      className: 'text-emerald-700',
    },
    under_review: {
      label: 'Under Review',
      icon: <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      className: 'text-amber-700',
    },
    pending: {
      label: 'Pending Review',
      icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      className: 'text-slate-600',
    },
    rejected: {
      label: 'Revision Required',
      icon: <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      className: 'text-red-700',
    },
    archived: {
      label: 'Archived',
      icon: <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      className: 'text-slate-500',
    },
  };

  const item = config[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${item.className}`}>
      {item.icon}
      <span>{item.label}</span>
    </span>
  );
}

export function ComplianceStateLabel({
  state,
}: {
  state: 'compliant' | 'in_progress' | 'deficient';
}) {
  if (state === 'compliant') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Compliant</span>
      </span>
    );
  }
  if (state === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>In Progress</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Deficient</span>
    </span>
  );
}

export function DocStatusLabel({ status }: { status: GeneratedDocStatus }) {
  if (status === 'finalized') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <FileCheck2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Finalized</span>
      </span>
    );
  }
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Approved</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <FileEdit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Draft</span>
    </span>
  );
}

export function SubmissionStatusLabel({ status }: { status: SubmissionStatus }) {
  const map: Record<SubmissionStatus, { label: string; color: string; icon: React.ReactNode }> = {
    draft: {
      label: 'Draft Assembly',
      color: 'text-slate-700',
      icon: <FileEdit className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    in_review: {
      label: 'Internal Quality Review',
      color: 'text-amber-700',
      icon: <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    locked: {
      label: 'Dossier Locked for Filing',
      color: 'text-blue-700',
      icon: <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    submitted: {
      label: 'Submitted to Accreditor',
      color: 'text-emerald-700',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  };
  const item = map[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${item.color}`}>
      {item.icon}
      <span>{item.label}</span>
    </span>
  );
}

export function ProgressBar({
  value,
  tone = 'primary',
}: {
  value: number;
  tone?: 'primary' | 'emerald' | 'amber' | 'red';
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const barColor =
    tone === 'emerald'
      ? 'bg-emerald-600'
      : tone === 'amber'
      ? 'bg-amber-600'
      : tone === 'red'
      ? 'bg-red-600'
      : 'bg-slate-900';

  return (
    <div
      className="w-full h-1.5 bg-slate-200 rounded-sm overflow-hidden"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full ${barColor} transition-transform duration-200 origin-left`}
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
    </div>
  );
}

export function MetricTile({
  label,
  value,
  detail,
  accent,
}: {
  label: string;
  value: string | number;
  detail: string;
  accent?: 'default' | 'emerald' | 'amber' | 'red';
}) {
  const valueColor =
    accent === 'emerald'
      ? 'text-emerald-700'
      : accent === 'amber'
      ? 'text-amber-700'
      : accent === 'red'
      ? 'text-red-700'
      : 'text-slate-900';

  return (
    <div className="bg-white p-5 flex flex-col justify-between">
      <span className="text-xs font-medium text-slate-500">{label}</span>
      <span className={`mt-2 text-2xl font-bold font-mono tabular-nums tracking-tight ${valueColor}`}>
        {value}
      </span>
      <span className="mt-1.5 text-xs text-slate-500 leading-relaxed">{detail}</span>
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-600 max-w-3xl leading-relaxed">{description}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

const UTC_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const month = UTC_MONTHS[d.getUTCMonth()];
    const day = d.getUTCDate();
    const year = d.getUTCFullYear();
    return `${month} ${day}, ${year}`;
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const month = UTC_MONTHS[d.getUTCMonth()];
    const day = d.getUTCDate();
    const hours = String(d.getUTCHours()).padStart(2, '0');
    const minutes = String(d.getUTCMinutes()).padStart(2, '0');
    return `${month} ${day}, ${hours}:${minutes} UTC`;
  } catch {
    return iso;
  }
}

export function getInitials(name: string): string {
  return name
    .replace(/^(Dr\.|Prof\.)\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}
