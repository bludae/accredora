import type { EvidenceArtifact, EvidenceStatus } from './types';

export type StatusTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';

/** How each report status is shown to people. */
export const STATUS_TEXT: Record<EvidenceStatus, { label: string; tone: StatusTone }> = {
  pending: { label: 'Waiting for review', tone: 'brand' },
  under_review: { label: 'Being reviewed', tone: 'brand' },
  verified: { label: 'Verified', tone: 'success' },
  rejected: { label: 'Returned for changes', tone: 'danger' },
  archived: { label: 'Archived', tone: 'neutral' },
};

export const isWaiting = (e: EvidenceArtifact) => e.status === 'pending' || e.status === 'under_review';
export const isReturned = (e: EvidenceArtifact) => e.status === 'rejected';
export const isVerified = (e: EvidenceArtifact) => e.status === 'verified';

/** Newest first, without archived items. */
export function newestFirst(items: EvidenceArtifact[]): EvidenceArtifact[] {
  return items.filter((e) => e.status !== 'archived').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
