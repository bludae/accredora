'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, RotateCcw, Send, XCircle } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { useHandoff } from '@/components/Handoff';
import { Badge, Button, Card, FileDrop, Notice, PageHeader, StepTitle, formatBytes, formatDate, inputClass } from '@/components/ui/kit';
import { ACCEPTED_REPORTS, extractFile, postJson, type ExtractResult } from '@/lib/client';
import { canSendForReview, checkReportText, titleField, type ReportCheck } from '@/lib/report';
import { uploadEvidenceFile } from '@/lib/firebase';
import { PAGES } from '@/lib/pages';
import {
  EVIDENCE_CLASS_LABELS,
  type AiClassificationResult,
  type EvidenceArtifact,
  type EvidenceDocumentClass,
  type EvidenceStatus,
  type QualityFlags,
} from '@/lib/types';

const page = PAGES.find((p) => p.id === 'upload')!;

const REPORT_CLASSES: EvidenceDocumentClass[] = [
  'event_report',
  'workshop_report',
  'activity_report',
  'achievement_report',
  'meeting_minutes',
];

interface CheckedReport {
  file: File;
  extracted: Pick<ExtractResult, 'sha256' | 'dHash' | 'extractedText' | 'extractionMethod' | 'ocrConfidence'>;
  checks: ReportCheck[];
  title: string;
  /** Short summary for the reviewer: the first sentences of the report's description. */
  summary: string;
  ai: AiClassificationResult | null;
  quality: QualityFlags | null;
}

export const STATUS_TEXT: Record<EvidenceStatus, { label: string; tone: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' }> = {
  pending: { label: 'Waiting for review', tone: 'brand' },
  under_review: { label: 'Being reviewed', tone: 'brand' },
  verified: { label: 'Verified', tone: 'success' },
  rejected: { label: 'Returned for changes', tone: 'danger' },
  archived: { label: 'Archived', tone: 'neutral' },
};

/** The first `n` sentences of a text, at most 500 characters. */
function firstSentences(text: string, n: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const parts = flat.match(/[^.!?]+[.!?]+(\s|$)/g) || [flat];
  return parts.slice(0, n).join('').trim().slice(0, 500);
}

async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function UploadReportPage() {
  const { templates, criteria, evidence, currentUser, institutionConfig, addEvidence, cloudConnected, notify } = useWorkspace();
  const { handoff, setHandoff } = useHandoff();

  const [templateId, setTemplateId] = useState(handoff?.templateId ?? templates[0]?.id ?? '');
  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckedReport | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const runChecks = useCallback(
    async (file: File, knownText?: string) => {
      if (!template) return;
      setChecking(true);
      setResult(null);
      setError('');
      try {
        const extracted: CheckedReport['extracted'] = knownText
          ? { sha256: await sha256Hex(file), extractedText: knownText, extractionMethod: 'text-layer' }
          : await extractFile(file);
        const text = extracted.extractedText || '';
        const { checks, sections } = checkReportText(template, text);
        const tf = titleField(template);
        const title = (tf && sections[tf.name]) || file.name.replace(/\.[^.]+$/, '');

        // ML checks on the server: document type + NAAC criterion (classifier), duplicates (hashing).
        const others = evidence.filter((e) => e.status !== 'archived');
        const [ai, quality] = await Promise.all([
          postJson<AiClassificationResult>('/api/ai/classify', {
            title,
            fileName: file.name,
            contentExcerpt: text.slice(0, 14000),
            department: currentUser.department,
            criteria: criteria
              .filter((c) => c.status === 'active')
              .map((c) => ({
                id: c.id,
                code: c.code,
                standardTitle: c.standardTitle,
                title: c.title,
                description: c.description,
                department: c.department,
                keywordHints: c.keywordHints,
              })),
            activeModelId: institutionConfig.activeModelId,
            confidenceThreshold: institutionConfig.confidenceThreshold,
            confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
            departments: institutionConfig.departments,
            venues: institutionConfig.venues,
            organisations: institutionConfig.organisations,
          }).catch(() => null),
          postJson<{ qualityFlags: QualityFlags }>('/api/ml/quality', {
            text,
            title,
            sha256: extracted.sha256,
            dHash: extracted.dHash,
            ocrConfidence: extracted.ocrConfidence,
            confidentialLocalOnly: true,
            existingEvidence: others.map((e) => ({
              id: e.id,
              title: e.title,
              fileName: e.fileName,
              documentClass: e.documentClass,
              sha256: e.sha256,
              dHash: e.dHash,
              extractedText: e.extractedText,
              summary: e.summary,
              createdAt: e.createdAt,
            })),
          })
            .then((r) => r.qualityFlags)
            .catch(() => null),
        ]);

        const allChecks = [...checks];
        const strongDup = quality?.duplicateMatches.find((m) => m.matchType === 'exact-sha256' || m.similarity >= 0.9);
        allChecks.push({
          id: 'duplicate',
          label: 'Not already submitted',
          passed: !strongDup,
          severity: 'must',
          detail: strongDup
            ? `Looks the same as "${strongDup.title}" (${Math.round(strongDup.similarity * 100)}% match).`
            : quality
              ? 'No matching report was found.'
              : 'The duplicate check could not run.',
        });
        if (ai?.documentClass) {
          const looksLikeReport = ai.documentClass === template.defaultDocumentClass || REPORT_CLASSES.includes(ai.documentClass);
          allChecks.push({
            id: 'doctype',
            label: 'Looks like a report',
            passed: looksLikeReport,
            severity: 'should',
            detail: `The classifier reads it as: ${EVIDENCE_CLASS_LABELS[ai.documentClass]} (${ai.documentClassConfidence ?? Math.round(ai.confidence)}% sure).`,
          });
        }
        const longest = Object.entries(sections)
          .filter(([k]) => k !== tf?.name)
          .map(([, v]) => v)
          .sort((a, b) => b.length - a.length)[0];
        const summary = firstSentences(longest || text, 3) || ai?.summary || title;
        setResult({ file, extracted, checks: allChecks, title, summary, ai, quality });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not check this file.');
      } finally {
        setChecking(false);
      }
    },
    [criteria, currentUser.department, evidence, institutionConfig, template]
  );

  // A report made on "Create Report" arrives here ready to check.
  const handled = useRef(false);
  useEffect(() => {
    if (!handoff || handled.current) return;
    handled.current = true;
    const { file, text } = handoff;
    setHandoff(null);
    void runChecks(file, text);
  }, [handoff, runChecks, setHandoff]);

  const send = async () => {
    if (!result || !template) return;
    setSending(true);
    try {
      const upload = await uploadEvidenceFile(result.file, result.file.name, `report-${Date.now()}`, cloudConnected);
      const warnings = result.checks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.detail}`);
      const ai = result.ai;
      const saved = await addEvidence({
        title: result.title.slice(0, 240),
        fileName: result.file.name,
        fileType: result.file.name.split('.').pop()?.toUpperCase() || 'PDF',
        fileSizeBytes: result.file.size,
        department: ai?.recommendedDepartment || currentUser.department,
        summary: result.summary.slice(0, 2500),
        criterionIds: ai?.suggestedCriterionIds ?? [],
        tags: [template.name, ...(ai?.tags ?? [])].slice(0, 15),
        aiConfidence: ai?.confidence ?? 0,
        aiRationale: ai?.rationale ?? '',
        aiGaps: warnings.slice(0, 15),
        storagePath: upload.storagePath,
        downloadUrl: upload.downloadUrl,
        sha256: result.extracted.sha256 || upload.sha256,
        extractedText: result.extracted.extractedText.slice(0, 20000),
        extractionMethod: result.extracted.extractionMethod,
        ocrConfidence: result.extracted.ocrConfidence,
        dHash: result.extracted.dHash,
        documentClass: ai?.documentClass ?? template.defaultDocumentClass,
        modelUsed: ai?.modelUsed,
        topContributingWords: ai?.topContributingWords,
        entities: ai?.entities,
        keywords: ai?.keywords,
        criterionSuggestions: ai?.criterionSuggestions,
        qualityFlags: result.quality ?? undefined,
      });
      if (saved) {
        notify('success', `"${saved.title}" was sent to the reviewer.`);
        setResult(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not send the report.');
    } finally {
      setSending(false);
    }
  };

  const myReports = useMemo(
    () =>
      evidence
        .filter((e) => e.uploadedBy === currentUser.id && e.status !== 'archived')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [currentUser.id, evidence]
  );

  if (!template) return <Notice tone="warning">No report template exists yet. Ask the IQAC admin to add one.</Notice>;
  const ready = result ? canSendForReview(result.checks) : false;

  return (
    <div className="space-y-6">
      <PageHeader title={page.label} hint={page.hint} />

      <Card>
        <StepTitle step={1} title="Choose the report type and upload the file" hint="The report is checked against this template." />
        <select aria-label="Report type" className={`${inputClass} mb-4`} value={template.id} onChange={(e) => setTemplateId(e.target.value)}>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <FileDrop
          accept={ACCEPTED_REPORTS}
          onFiles={(f) => void runChecks(f[0])}
          disabled={checking || sending}
          title={checking ? 'Checking the report…' : 'Click to choose the report, or drop it here'}
          hint="PDF or Word (a clear photo or scan also works) · up to 15 MB"
        />
        {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
      </Card>

      {result && (
        <Card>
          <StepTitle
            step={2}
            title="Basic checks"
            hint="Red items must be fixed before the report can go to the reviewer. Amber items are warnings."
          />
          <div className="mb-4 flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-3">
            <FileText className="h-5 w-5 text-slate-400" aria-hidden />
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-800">{result.title}</p>
              <p className="text-xs text-slate-500">
                {result.file.name} · {formatBytes(result.file.size)}
              </p>
            </div>
          </div>
          <ul className="space-y-2">
            {result.checks.map((c) => (
              <li key={c.id} className="flex items-start gap-3">
                {c.passed ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-label="Passed" />
                ) : c.severity === 'must' ? (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-label="Must fix" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-label="Warning" />
                )}
                <div>
                  <p className="text-sm font-medium text-slate-800">{c.label}</p>
                  <p className="text-sm text-slate-500">{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>
          {result.ai?.criterionSuggestions?.[0] && (
            <p className="mt-4 text-sm text-slate-600">
              Suggested NAAC criterion: <b>{result.ai.criterionSuggestions[0].code}</b> {result.ai.criterionSuggestions[0].title}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button icon={<Send className="h-4 w-4" />} disabled={!ready} loading={sending} onClick={send}>
              Send to reviewer
            </Button>
            <Button variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setResult(null)}>
              Upload a different file
            </Button>
            {!ready && <p className="text-sm text-red-700">Fix the red items and upload the report again.</p>}
          </div>
        </Card>
      )}

      <Card>
        <StepTitle title="My reports" hint="Reports you have sent and what the reviewer decided." />
        {myReports.length === 0 ? (
          <p className="text-sm text-slate-500">You have not sent any reports yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {myReports.map((e) => (
              <MyReportRow key={e.id} item={e} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function MyReportRow({ item }: { item: EvidenceArtifact }) {
  const s = STATUS_TEXT[item.status];
  return (
    <li className="flex flex-wrap items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-800">{item.title}</p>
        <p className="text-xs text-slate-500">Sent {formatDate(item.createdAt)}</p>
        {item.status === 'rejected' && item.reviewNote && (
          <p className="mt-1 rounded bg-red-50 px-2 py-1 text-sm text-red-800">Reviewer: {item.reviewNote}</p>
        )}
      </div>
      <Badge tone={s.tone}>{s.label}</Badge>
    </li>
  );
}
