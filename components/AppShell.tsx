'use client';

import React, { useEffect, useState } from 'react';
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
    approvalStatus,
    signInGoogle,
    signOutGoogle,
    notification,
    dismissNotification,
  } = useWorkspace();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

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
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Wordmark */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => handleSelectSection(activeRole === 'staff' ? 'staff-dashboard' : 'admin-dashboard')}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          ACCREDORA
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
              <div className="px-2.5 mb-2 text-xs font-medium text-slate-500">
                {groupName}
              </div>
              <ul className="space-y-0.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  const isRestricted = item.id === 'admin-dashboard' && !can('view_admin_dashboard');
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectSection(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-slate-900 text-white font-medium'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-white' : 'text-slate-500'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {isRestricted ? (
                          <span
                            className={`text-[11px] font-mono ${
                              isActive ? 'text-slate-300' : 'text-slate-400'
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
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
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
              className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out Cloud Sync</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={signInGoogle}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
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
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:bg-slate-900 focus:text-white focus:rounded-md"
      >
        Skip to workspace content
      </a>
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean SaaS Top Bar Contract: Breadcrumb Left — Single Primary CTA Right */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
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
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <UploadCloud className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Upload Evidence</span>
                <span className="sm:hidden">Upload</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSelectSection('submission')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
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
                : 'bg-blue-50 border-blue-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {notification.tone === 'error' ? (
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              ) : notification.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-blue-700 shrink-0" />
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
        <main id="main-content" className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {firebaseUser && approvalStatus !== 'approved' ? (
            <div className="bg-white border border-amber-200 rounded-lg p-8 max-w-xl mx-auto mt-8 space-y-3">
              <div className="flex items-center gap-2.5 text-amber-800">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h1 className="text-base font-semibold">Institutional Approval Pending</h1>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Your Google account is authenticated, but an Institutional Administrator must approve your staff or reviewer membership before institutional evidence and criteria can be accessed.
              </p>
              <button
                type="button"
                onClick={signOutGoogle}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
              >
                Sign Out
              </button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
