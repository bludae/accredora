'use client';

import React, { useState } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  FolderOpen,
  UploadCloud,
  ListChecks,
  BarChart3,
  FileText,
  PackageCheck,
  ShieldCheck,
  Menu,
  X,
  LogIn,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Info,
  FlaskConical,
  Search,
  LineChart as LineChartIcon,
  ClipboardCheck,
} from 'lucide-react';
import { useWorkspace } from './WorkspaceContext';
import { getInitials } from './ui/Primitives';
import { INSTITUTION_NAME } from '@/lib/seed-data';
import type { NavSection } from '@/lib/types';

interface NavItem {
  id: NavSection;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Overview' | 'Evidence & Standards' | 'Reporting & Governance';
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'admin-dashboard',
    label: 'Admin Dashboard',
    breadcrumb: 'Admin Dashboard',
    icon: LayoutDashboard,
    group: 'Overview',
  },
  {
    id: 'staff-dashboard',
    label: 'Staff Dashboard',
    breadcrumb: 'Staff Dashboard',
    icon: ClipboardList,
    group: 'Overview',
  },
  {
    id: 'repository',
    label: 'Document Repository',
    breadcrumb: 'Document Repository',
    icon: FolderOpen,
    group: 'Evidence & Standards',
  },
  {
    id: 'upload',
    label: 'Upload & AI Classify',
    breadcrumb: 'Upload & AI Classification',
    icon: UploadCloud,
    group: 'Evidence & Standards',
  },
  {
    id: 'search-assistant',
    label: 'Search & Assistant',
    breadcrumb: 'Semantic Search & NAAC Assistant',
    icon: Search,
    group: 'Evidence & Standards',
  },
  {
    id: 'criteria',
    label: 'Criteria Management',
    breadcrumb: 'Criteria Management',
    icon: ListChecks,
    group: 'Evidence & Standards',
  },
  {
    id: 'completeness',
    label: 'Evidence Completeness',
    breadcrumb: 'Evidence Completeness',
    icon: BarChart3,
    group: 'Evidence & Standards',
  },
  {
    id: 'generator',
    label: 'Document Generator',
    breadcrumb: 'Document Generator',
    icon: FileText,
    group: 'Reporting & Governance',
  },
  {
    id: 'submission',
    label: 'Submission Prep',
    breadcrumb: 'Submission Preparation',
    icon: PackageCheck,
    group: 'Reporting & Governance',
  },
  {
    id: 'insights',
    label: 'ML Insights',
    breadcrumb: 'Institutional ML Insights',
    icon: LineChartIcon,
    group: 'Reporting & Governance',
  },
  {
    id: 'review-queue',
    label: 'Review Queue',
    breadcrumb: 'IQAC Review Queue & Feedback Loop',
    icon: ClipboardCheck,
    group: 'Reporting & Governance',
  },
  {
    id: 'model-lab',
    label: 'ML Model Lab',
    breadcrumb: 'ML Model Lab',
    icon: FlaskConical,
    group: 'Reporting & Governance',
  },
  {
    id: 'audit-rbac',
    label: 'Audit Logs & RBAC',
    breadcrumb: 'Audit Logs & Access Control',
    icon: ShieldCheck,
    group: 'Reporting & Governance',
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeSection,
    setActiveSection,
    currentUser,
    activeRole,
    can,
    users,
    switchDemoPersona,
    firebaseUser,
    cloudConnected,
    signInGoogle,
    signOutGoogle,
    notification,
    dismissNotification,
  } = useWorkspace();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) || NAV_ITEMS[0];

  const handleSelectSection = (id: NavSection) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
  };

  const navGroups: Array<NavItem['group']> = [
    'Overview',
    'Evidence & Standards',
    'Reporting & Governance',
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/80">
      {/* Brand Wordmark */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 shrink-0">
        <button
          type="button"
          onClick={() => handleSelectSection(activeRole === 'staff' ? 'staff-dashboard' : 'admin-dashboard')}
          className="group flex items-center gap-2.5 whitespace-nowrap rounded-md"
          aria-label="ACCREDORA home"
        >
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 text-white grid place-items-center shadow-[var(--shadow-brand)] transition-transform duration-200 group-hover:-rotate-6"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4.5 19.5 12 4.5l7.5 15" />
              <path d="M8.2 13.2h7.6" />
            </svg>
          </span>
          <span className="flex flex-col items-start leading-none">
            <span className="font-display text-[15px] font-bold tracking-[0.08em] text-slate-900">ACCREDORA</span>
            <span className="mt-1 text-[10px] font-medium tracking-wide text-slate-500">NAAC evidence workspace</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navGroups.map((groupName) => {
          const groupItems = NAV_ITEMS.filter((i) => i.group === groupName);
          return (
            <div key={groupName}>
              <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                {groupName}
              </div>
              <ul className="space-y-0.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  const isRestricted =
                    (item.id === 'admin-dashboard' && !can('view_admin_dashboard')) ||
                    (item.id === 'model-lab' && !can('manage_ml_models')) ||
                    (item.id === 'insights' && !can('view_insights')) ||
                    (item.id === 'review-queue' && !can('review_queue'));
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectSection(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`group/nav relative w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-sm rounded-lg transition-colors duration-150 whitespace-nowrap ${
                          isActive
                            ? 'bg-brand-50 text-brand-800 font-semibold before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-full before:bg-brand-600'
                            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-brand-600' : 'text-slate-400 group-hover/nav:text-slate-600'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {isRestricted ? (
                          <span
                            className={`text-[11px] font-mono ${
                              isActive ? 'text-brand-400' : 'text-slate-400'
                            }`}
                          >
                            Locked
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Account, Role Context & Cloud Sync Panel */}
      <div className="p-4 border-t border-slate-200/80 bg-slate-50/60 space-y-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-800 ring-2 ring-white text-xs font-semibold flex items-center justify-center shrink-0">
            {getInitials(currentUser.displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {currentUser.displayName}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {activeRole.charAt(0).toUpperCase() + activeRole.slice(1)} · {currentUser.department}
            </p>
          </div>
        </div>

        {!cloudConnected ? (
          <div>
            <label
              htmlFor="role-persona-select"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Active Role View
            </label>
            <select
              id="role-persona-select"
              value={currentUser.id}
              onChange={(e) => switchDemoPersona(e.target.value)}
              className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.role.toUpperCase()} — {u.displayName}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="pt-1">
          {firebaseUser ? (
            <button
              type="button"
              onClick={signOutGoogle}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out Cloud Sync</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={signInGoogle}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex text-slate-900">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 bg-white shadow-2xl">{sidebarContent}</div>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean SaaS Top Bar Contract: Breadcrumb Left — Single Primary CTA Right */}
        <header className="sticky top-0 z-30 h-16 bg-white/80 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                {INSTITUTION_NAME}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {currentNav.breadcrumb}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {can('upload_evidence') ? (
              <button
                type="button"
                onClick={() => handleSelectSection('upload')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium btn-primary rounded-md whitespace-nowrap shrink-0"
              >
                <UploadCloud className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Upload Evidence</span>
                <span className="sm:hidden">Upload</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSelectSection('submission')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium btn-primary rounded-md whitespace-nowrap shrink-0"
              >
                <PackageCheck className="w-4 h-4 shrink-0" />
                <span>Inspect Dossier</span>
              </button>
            )}
          </div>
        </header>

        {/* Inline Action Feedback Banner */}
        {notification ? (
          <div
            role="status"
            aria-live="polite"
            className={`px-4 sm:px-6 lg:px-8 py-2.5 border-b text-xs sm:text-sm flex items-center justify-between gap-3 ${
              notification.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : notification.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-brand-50 border-brand-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {notification.tone === 'error' ? (
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              ) : notification.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-brand-700 shrink-0" />
              )}
              <span className="truncate">{notification.message}</span>
            </div>
            <button
              type="button"
              onClick={dismissNotification}
              aria-label="Dismiss notification"
              className="p-1 text-slate-500 hover:text-slate-900 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {/* Viewport Container */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
