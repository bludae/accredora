'use client';

import React from 'react';
import { CheckCircle2, ClipboardCheck, FilePlus2, Info, Settings2, Upload, X, XCircle } from 'lucide-react';
import { ErrorBoundary } from './ErrorBoundary';
import { WorkspaceProvider, useWorkspace } from './WorkspaceContext';
import { HandoffProvider } from './Handoff';
import { CreateReportPage } from './pages/CreateReportPage';
import { UploadReportPage } from './pages/UploadReportPage';
import { ReviewPage } from './pages/ReviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { canOpen, homePage, pagesForRole } from '@/lib/pages';
import type { NavSection, UserRole } from '@/lib/types';
import { cn } from '@/lib/utils';

const ICONS: Record<NavSection, React.ComponentType<{ className?: string }>> = {
  create: FilePlus2,
  upload: Upload,
  review: ClipboardCheck,
  settings: Settings2,
};

const ROLE_LABELS: Record<UserRole, string> = {
  staff: 'Staff',
  reviewer: 'Reviewer',
  admin: 'IQAC Admin',
};

function Shell() {
  const {
    activeRole,
    activeSection,
    setActiveSection,
    currentUser,
    users,
    switchDemoPersona,
    cloudConnected,
    signOutGoogle,
    notification,
    dismissNotification,
  } = useWorkspace();

  // A page the current role may not open falls back to that role's first page.
  const section = canOpen(activeRole, activeSection) ? activeSection : homePage(activeRole);
  const pages = pagesForRole(activeRole);
  // One demo person per role keeps the switcher short.
  const personas = (['staff', 'reviewer', 'admin'] as UserRole[])
    .map((role) => (currentUser.role === role ? currentUser : users.find((u) => u.role === role)))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 font-display text-sm font-bold text-white">A</span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">ACCREDORA</span>
          </div>
          <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
            {pages.map((p) => {
              const Icon = ICONS[p.id];
              return (
                <button
                  key={p.id}
                  onClick={() => setActiveSection(p.id)}
                  aria-current={section === p.id ? 'page' : undefined}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                    section === p.id ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {p.label}
                </button>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {cloudConnected ? (
              <>
                <span className="hidden text-sm text-slate-600 sm:inline">
                  {currentUser.displayName} · {ROLE_LABELS[activeRole]}
                </span>
                <button onClick={() => void signOutGoogle()} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
                  Sign out
                </button>
              </>
            ) : (
              <label className="flex items-center gap-2 text-sm text-slate-500">
                <span className="hidden sm:inline">Viewing as</span>
                <select
                  aria-label="Switch role"
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-medium text-slate-800"
                  value={currentUser.id}
                  onChange={(e) => switchDemoPersona(e.target.value)}
                >
                  {personas.map((u) => (
                    <option key={u.id} value={u.id}>
                      {ROLE_LABELS[u.role]} — {u.displayName}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {section === 'create' && <CreateReportPage />}
        {section === 'upload' && <UploadReportPage />}
        {section === 'review' && <ReviewPage />}
        {section === 'settings' && <SettingsPage />}
      </main>

      {notification && (
        <div role="status" className="fixed bottom-4 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 sm:bottom-6 sm:left-auto sm:right-6 sm:translate-x-0">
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
      )}
    </div>
  );
}

export function AccredoraApp() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <HandoffProvider>
          <Shell />
        </HandoffProvider>
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
