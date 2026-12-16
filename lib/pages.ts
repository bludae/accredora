import type { NavSection, UserRole } from './types';

export type PageGroup = 'Overview' | 'Reports' | 'Admin' | 'Support';

export interface PageEntry {
  id: NavSection;
  /** URL of the page inside the app. */
  href: string;
  label: string;
  hint: string;
  group: PageGroup;
  roles: UserRole[];
}

const ALL: UserRole[] = ['staff', 'reviewer', 'admin'];

/** Every page in the app's menu, in menu order, and who can open each one. */
export const PAGES: PageEntry[] = [
  {
    id: 'dashboard',
    href: '/dashboard',
    label: 'Dashboard',
    hint: 'What needs your attention today.',
    group: 'Overview',
    roles: ALL,
  },
  {
    id: 'create',
    href: '/create',
    label: 'Create Report',
    hint: 'Upload event files, write a short summary and get a finished report.',
    group: 'Reports',
    roles: ['staff'],
  },
  {
    id: 'upload',
    href: '/upload',
    label: 'Upload Report',
    hint: 'Upload a finished report. It is checked before it goes to a reviewer.',
    group: 'Reports',
    roles: ['staff'],
  },
  {
    id: 'my-reports',
    href: '/my-reports',
    label: 'My Reports',
    hint: 'Reports you have sent, their status and what the reviewer said.',
    group: 'Reports',
    roles: ['staff'],
  },
  {
    id: 'review',
    href: '/review',
    label: 'Review & Verify',
    hint: 'Read the summary, open the report, edit it and verify or return it.',
    group: 'Reports',
    roles: ['admin', 'reviewer'],
  },
  {
    id: 'library',
    href: '/library',
    label: 'Report Library',
    hint: 'Every verified report, searchable by title and NAAC criterion.',
    group: 'Reports',
    roles: ALL,
  },
  {
    id: 'templates',
    href: '/templates',
    label: 'Report Templates',
    hint: 'Change the letterhead, headings and fields of each report type.',
    group: 'Admin',
    roles: ['admin'],
  },
  {
    id: 'criteria',
    href: '/criteria',
    label: 'NAAC Criteria',
    hint: 'Add, edit or remove the NAAC criteria that reports are mapped to.',
    group: 'Admin',
    roles: ['admin'],
  },
  {
    id: 'help',
    href: '/help',
    label: 'Help',
    hint: 'How ACCREDORA works and answers to common questions.',
    group: 'Support',
    roles: ALL,
  },
];

export function pageById(id: NavSection): PageEntry {
  const page = PAGES.find((p) => p.id === id);
  if (!page) throw new Error(`Unknown page: ${id}`);
  return page;
}

/** The menu entry for a URL path, or undefined for paths outside the menu. */
export function pageForPath(pathname: string): PageEntry | undefined {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return PAGES.find((p) => clean === p.href || clean.startsWith(`${p.href}/`));
}

export function pagesForRole(role: UserRole): PageEntry[] {
  return PAGES.filter((p) => p.roles.includes(role));
}

export function canOpen(role: UserRole, page: NavSection): boolean {
  return pagesForRole(role).some((p) => p.id === page);
}

/** The menu for a role, grouped under headings, without empty groups. */
export function menuForRole(role: UserRole): Array<{ group: PageGroup; pages: PageEntry[] }> {
  const groups: PageGroup[] = ['Overview', 'Reports', 'Admin', 'Support'];
  return groups
    .map((group) => ({ group, pages: pagesForRole(role).filter((p) => p.group === group) }))
    .filter((g) => g.pages.length > 0);
}
