'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ErrorBoundary } from './ErrorBoundary';
import { WorkspaceProvider, useWorkspace } from './WorkspaceContext';
import { AppShell } from './AppShell';
import { AdminDashboardView } from './views/AdminDashboardView';
import { StaffDashboardView } from './views/StaffDashboardView';
import { RepositoryView } from './views/RepositoryView';
import { UploadClassifyView } from './views/UploadClassifyView';
import { CriteriaManagementView } from './views/CriteriaManagementView';
import { CompletenessView } from './views/CompletenessView';
import { DocumentGeneratorView } from './views/DocumentGeneratorView';
import { SubmissionPrepView } from './views/SubmissionPrepView';
import { AuditRbacView } from './views/AuditRbacView';
import { ModelLabView } from './views/ModelLabView';
import { SearchAssistantView } from './views/SearchAssistantView';
import { InsightsView } from './views/InsightsView';
import { ReviewQueueView } from './views/ReviewQueueView';
import type { NavSection } from '@/lib/types';

const VALID_SECTIONS: NavSection[] = [
  'admin-dashboard',
  'staff-dashboard',
  'repository',
  'upload',
  'search-assistant',
  'criteria',
  'completeness',
  'generator',
  'submission',
  'insights',
  'review-queue',
  'model-lab',
  'audit-rbac',
];

function WorkspaceViewport() {
  const { activeSection, setActiveSection } = useWorkspace();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const requestedView = params.get('view') as NavSection | null;
    if (requestedView && VALID_SECTIONS.includes(requestedView)) {
      setActiveSection(requestedView);
    }
  }, [setActiveSection]);

  const renderSection = () => {
    switch (activeSection) {
      case 'admin-dashboard':
        return <AdminDashboardView />;
      case 'staff-dashboard':
        return <StaffDashboardView />;
      case 'repository':
        return <RepositoryView />;
      case 'upload':
        return <UploadClassifyView />;
      case 'search-assistant':
        return <SearchAssistantView />;
      case 'criteria':
        return <CriteriaManagementView />;
      case 'completeness':
        return <CompletenessView />;
      case 'generator':
        return <DocumentGeneratorView />;
      case 'submission':
        return <SubmissionPrepView />;
      case 'insights':
        return <InsightsView />;
      case 'review-queue':
        return <ReviewQueueView />;
      case 'model-lab':
        return <ModelLabView />;
      case 'audit-rbac':
        return <AuditRbacView />;
      default:
        return <AdminDashboardView />;
    }
  };

  return (
    <AppShell>
      <AnimatePresence mode="wait">
        <motion.div
          key={activeSection}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {renderSection()}
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}

export function AccredoraApp() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <WorkspaceViewport />
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
