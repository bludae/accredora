'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  FilePlus2,
  House,
  Info,
  LayoutDashboard,
  LayoutTemplate,
  Library,
  LifeBuoy,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { ErrorBoundary } from './ErrorBoundary';
import { WorkspaceProvider, useWorkspace } from './WorkspaceContext';
import { HandoffProvider } from './Handoff';
import { Logo } from './Logo';
import { menuForRole, pageForPath, type PageEntry } from '@/lib/pages';
import { isReturned, isWaiting } from '@/lib/status';
import type { NavSection, UserRole } from '@/lib/types';
import { cn } from '@/lib/utils';

const ICONS: Record<NavSection, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  create: FilePlus2,
  upload: Upload,
  'my-reports': FileClock,
  review: ClipboardCheck,
  library: Library,
  templates: LayoutTemplate,
  criteria: ListChecks,
  help: LifeBuoy,
};

export const ROLE_LABELS: Record<UserRole, string> = {
  staff: 'Staff',
  reviewer: 'Reviewer',
  admin: 'IQAC Admin',
};

function initials(name: string): string {
  return name
    .replace(/^(Dr|Prof|Mr|Ms|Mrs|Fr|Sr)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

/** The menu: used in the desktop sidebar and in the mobile drawer. */
function SideMenu({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { activeRole, currentUser, users, evidence, switchDemoPersona, cloudConnected, signOutGoogle } = useWorkspace();
  const current = pageForPath(pathname);

  // Switching the demo role on a page the new role cannot open goes to that role's dashboard.
  const switchTo = (userId: string) => {
    const next = users.find((u) => u.id === userId);
    switchDemoPersona(userId);
    if (next && current && !current.roles.includes(next.role)) router.push('/dashboard');
  };

  // Small counters next to menu items, so people see what is waiting without opening the page.
  const counts: Partial<Record<NavSection, { n: number; tone: 'brand' | 'danger' }>> = {
    review: { n: evidence.filter(isWaiting).length, tone: 'brand' },
    'my-reports': {
      n: evidence.filter((e) => e.uploadedBy === currentUser.id && isReturned(e)).length,
      tone: 'danger',
    },
  };

  // One demo person per role keeps the switcher short.
  const personas = (['staff', 'reviewer', 'admin'] as UserRole[])
    .map((role) => (currentUser.role === role ? currentUser : users.find((u) => u.role === role)))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center px-5">
        <Link href="/" onClick={onNavigate} aria-label="ACCREDORA home">
          <Logo />
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
        {menuForRole(activeRole).map(({ group, pages }) => (
          <div key={group} className="mt-4 first:mt-1">
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{group}</p>
            <ul className="space-y-0.5">
              {pages.map((p) => (
                <MenuItem key={p.id} page={p} active={current?.id === p.id} count={counts[p.id]} onNavigate={onNavigate} />
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-slate-200 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <span
            aria-hidden
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 font-display text-sm font-bold text-brand-800"
          >
            {initials(currentUser.displayName)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{currentUser.displayName}</p>
            <p className="truncate text-xs text-slate-500">
              {ROLE_LABELS[activeRole]} · {currentUser.department}
            </p>
          </div>
        </div>
        {cloudConnected ? (
          <button
            onClick={() => void signOutGoogle()}
            className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        ) : (
          <label className="mt-1 block px-2">
            <span className="mb-1 block text-xs font-medium text-slate-500">Demo: view the app as</span>
            <select
              aria-label="Switch role"
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-medium text-slate-800"
              value={currentUser.id}
              onChange={(e) => switchTo(e.target.value)}
            >
              {personas.map((u) => (
                <option key={u.id} value={u.id}>
                  {ROLE_LABELS[u.role]} — {u.displayName}
                </option>
              ))}
            </select>
          </label>
        )}
        <Link
          href="/"
          onClick={onNavigate}
          className="mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
        >
          <House className="h-4 w-4" aria-hidden /> Back to home page
        </Link>
      </div>
    </div>
  );
}

function MenuItem({
  page,
  active,
  count,
  onNavigate,
}: {
  page: PageEntry;
  active: boolean;
  count?: { n: number; tone: 'brand' | 'danger' };
  onNavigate?: () => void;
}) {
  const Icon = ICONS[page.id];
  return (
    <li>
      <Link
        href={page.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          active ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        )}
      >
        {active && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-brand-600" />}
        <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-brand-600' : 'text-slate-400 group-hover:text-slate-600')} />
        <span className="flex-1">{page.label}</span>
        {count && count.n > 0 && (
          <span
            className={cn(
              'min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-5 tabular-nums',
              count.tone === 'danger' ? 'bg-red-100 text-red-700' : 'bg-brand-100 text-brand-700'
            )}
            aria-label={`${count.n} waiting`}
          >
            {count.n}
          </span>
        )}
      </Link>
    </li>
  );
}

/** Shown in place of a page the current role may not open. */
function NotForYourRole({ page }: { page: PageEntry }) {
  return (
    <Suspense fallback={null}>
      <NotForYourRoleUnlessSwitching page={page} />
    </Suspense>
  );
}

function NotForYourRoleUnlessSwitching({ page }: { page: PageEntry }) {
  const { activeRole, cloudConnected } = useWorkspace();
  // A link like /review?as=reviewer switches the demo role a moment after the page
  // opens; show nothing in that moment instead of flashing the notice.
  const as = useSearchParams().get('as');
  if (!cloudConnected && as && (page.roles as string[]).includes(as)) return null;
  const who = page.roles.map((r) => ROLE_LABELS[r]).join(' or ');
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
        <Lock className="h-5 w-5 text-slate-500" aria-hidden />
      </span>
      <h1 className="mt-4 font-display text-xl font-bold text-slate-900">{page.label} is not part of your role</h1>
      <p className="mt-2 text-slate-500">
        You are signed in as {ROLE_LABELS[activeRole]}. This page is for {who}.
      </p>
      <Link
        href="/dashboard"
        className="btn-primary mt-6 inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold"
      >
        <LayoutDashboard className="h-4 w-4" aria-hidden /> Go to your dashboard
      </Link>
    </div>
  );
}

/** Links from the home page can open the demo as a role: /dashboard?as=reviewer */
function RoleFromUrl() {
  const as = useSearchParams().get('as');
  const { users, cloudConnected, switchDemoPersona, currentUser } = useWorkspace();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || cloudConnected || !as) return;
    done.current = true;
    const target = users.find((u) => u.role === as);
    if (target && target.id !== currentUser.id) switchDemoPersona(target.id);
  }, [as, cloudConnected, currentUser.id, switchDemoPersona, users]);
  return null;
}

function Toast() {
  const { notification, dismissNotification } = useWorkspace();
  if (!notification) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 sm:bottom-6 sm:left-auto sm:right-6 sm:translate-x-0"
    >
      <div
        className={cn(
          'flex items-start gap-3 rounded-xl border bg-white px-4 py-3 text-sm shadow-lift',
          notification.tone === 'success' && 'border-emerald-200',
          notification.tone === 'error' && 'border-red-200',
          notification.tone === 'info' && 'border-brand-200'
        )}
      >
        {notification.tone === 'success' ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        ) : notification.tone === 'error' ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
        ) : (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
        )}
        <p className="flex-1 text-slate-800">{notification.message}</p>
        <button aria-label="Dismiss" onClick={dismissNotification} className="text-slate-400 hover:text-slate-700">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { activeRole } = useWorkspace();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const page = pageForPath(pathname);
  const allowed = !page || page.roles.includes(activeRole);

  return (
    <div className="min-h-screen">
      <Suspense fallback={null}>
        <RoleFromUrl />
      </Suspense>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">
        <SideMenu />
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        <button
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          className="-ml-1 rounded-lg p-2 text-slate-700 hover:bg-slate-100"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Link href="/" aria-label="ACCREDORA home">
          <Logo compact />
        </Link>
        <span className="ml-auto truncate text-sm font-semibold text-slate-700">{page?.label}</span>
      </header>
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            aria-label="Close menu"
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[min(85vw,288px)] animate-view-in bg-white shadow-2xl">
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            <SideMenu onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <main className="lg:pl-64">
        <div key={pathname} className="mx-auto max-w-6xl animate-view-in px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          {allowed || !page ? children : <NotForYourRole page={page} />}
        </div>
      </main>

      <Toast />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <HandoffProvider>
          <Shell>{children}</Shell>
        </HandoffProvider>
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
