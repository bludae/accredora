/**
 * Sidebar navigation: which pages exist, what they are called, and who sees them.
 *
 * A page the current role cannot use is hidden rather than shown as "Locked",
 * and the technical pages (criteria setup, ML, audit log) sit in a collapsible
 * "Advanced" group so day-to-day users see only what they need.
 */

import { hasPermission } from './accreditation';
import type { NavSection, PermissionAction, UserRole } from './types';

export type NavGroup = 'main' | 'advanced';

export interface NavEntry {
  id: NavSection;
  label: string;
  /** One line shown as a tooltip, in plain words. */
  hint: string;
  group: NavGroup;
  /** Shown only to roles with this permission. */
  permission?: PermissionAction;
  /** Shown only to these roles (used for the two dashboards). */
  roles?: UserRole[];
}

export const NAV_ENTRIES: NavEntry[] = [
  {
    id: 'admin-dashboard',
    label: 'Dashboard',
    hint: 'Overall NAAC progress for the college',
    group: 'main',
    roles: ['admin', 'reviewer'],
  },
  {
    id: 'staff-dashboard',
    label: 'Dashboard',
    hint: 'Your tasks and the evidence you still need to add',
    group: 'main',
    roles: ['staff'],
  },
  {
    id: 'upload',
    label: 'Upload Evidence',
    hint: 'Add a file; ACCREDORA reads it and suggests the NAAC criterion',
    group: 'main',
    permission: 'upload_evidence',
  },
  {
    id: 'repository',
    label: 'Evidence Library',
    hint: 'Every uploaded file, with its status',
    group: 'main',
  },
  {
    id: 'review-queue',
    label: 'Review & Verify',
    hint: 'Check uploaded evidence and verify or return it',
    group: 'main',
    permission: 'review_queue',
  },
  {
    id: 'completeness',
    label: 'Progress & Gaps',
    hint: 'Which criteria still need evidence',
    group: 'main',
  },
  {
    id: 'generator',
    label: 'Create Report',
    hint: 'Turn programme files into an event report or a NAAC narrative',
    group: 'main',
    permission: 'generate_documents',
  },
  {
    id: 'search-assistant',
    label: 'Search & Ask',
    hint: 'Find evidence by meaning or ask a question about it',
    group: 'main',
  },
  {
    id: 'submission',
    label: 'NAAC Submission',
    hint: 'Final checklist and the ZIP package for the NAAC portal',
    group: 'main',
  },
  {
    id: 'criteria',
    label: 'Criteria Setup',
    hint: 'Edit NAAC indicators, targets and college lists',
    group: 'advanced',
    permission: 'manage_criteria',
  },
  {
    id: 'insights',
    label: 'ML Insights',
    hint: 'Clusters, topics, feedback sentiment and anomalies',
    group: 'advanced',
    permission: 'view_insights',
  },
  {
    id: 'model-lab',
    label: 'ML Model Lab',
    hint: 'Train and compare the four document classifiers',
    group: 'advanced',
    permission: 'manage_ml_models',
  },
  {
    id: 'audit-rbac',
    label: 'Audit Log',
    hint: 'Who did what, and what each role may do',
    group: 'advanced',
    permission: 'view_audit_logs',
  },
];

export function canSeeSection(role: UserRole, entry: NavEntry): boolean {
  if (entry.roles && !entry.roles.includes(role)) return false;
  if (entry.permission && !hasPermission(role, entry.permission)) return false;
  return true;
}

export function visibleNavEntries(role: UserRole): NavEntry[] {
  return NAV_ENTRIES.filter((entry) => canSeeSection(role, entry));
}

export function isSectionVisible(role: UserRole, section: NavSection): boolean {
  const entry = NAV_ENTRIES.find((e) => e.id === section);
  return entry ? canSeeSection(role, entry) : false;
}

/** The page a role lands on: its dashboard. */
export function homeSection(role: UserRole): NavSection {
  return role === 'staff' ? 'staff-dashboard' : 'admin-dashboard';
}
