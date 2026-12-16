'use client';

import React, { createContext, useContext, useState } from 'react';

/** A report made on "Create Report" that the staff member chose to send for review. */
export interface ReportHandoff {
  file: File;
  templateId: string;
  /** Plain text of the report (so the upload checks do not need to read the PDF again). */
  text: string;
}

const HandoffContext = createContext<{
  handoff: ReportHandoff | null;
  setHandoff: (h: ReportHandoff | null) => void;
} | null>(null);

export function HandoffProvider({ children }: { children: React.ReactNode }) {
  const [handoff, setHandoff] = useState<ReportHandoff | null>(null);
  return <HandoffContext.Provider value={{ handoff, setHandoff }}>{children}</HandoffContext.Provider>;
}

export function useHandoff() {
  const ctx = useContext(HandoffContext);
  if (!ctx) throw new Error('useHandoff must be used inside HandoffProvider');
  return ctx;
}
