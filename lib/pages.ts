import type { NavSection, UserRole } from './types';

export interface PageEntry {
  id: NavSection;
  label: string;
  hint: string;
  roles: UserRole[];
}

/** The only four pages in the app, and who can open each one. */
export const PAGES: PageEntry[] = [
  { id: 'create', label: 'Create Report', hint: 'Upload event files, write a short summary and get a finished report.', roles: ['staff'] },
  { id: 'upload', label: 'Upload Report', hint: 'Upload a finished report. It is checked before it goes to a reviewer.', roles: ['staff'] },
  { id: 'review', label: 'Review & Verify', hint: 'Read the summary, open the report, edit it and verify or return it.', roles: ['admin', 'reviewer'] },
  { id: 'settings', label: 'Templates & Criteria', hint: 'Change the report templates and the NAAC criteria list.', roles: ['admin'] },
];

export function pagesForRole(role: UserRole): PageEntry[] {
  return PAGES.filter((p) => p.roles.includes(role));
}

export function canOpen(role: UserRole, page: NavSection): boolean {
  return pagesForRole(role).some((p) => p.id === page);
}

export function homePage(role: UserRole): NavSection {
  return pagesForRole(role)[0]?.id ?? 'create';
}
