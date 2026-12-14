import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type {
  AccreditationCriterion,
  EvidenceArtifact,
  GeneratedNarrative,
  SubmissionPackage,
} from '@/lib/types';
import { EVIDENCE_CLASS_LABELS } from '@/lib/types';

export const runtime = 'nodejs';

const SCOPE_DISCLAIMER =
  'ACCREDORA prepares and organises institutional evidence only for Don Bosco College, Mampetta, Kozhikode. It never certifies evidence or submits it directly to NAAC.';

function sanitizeSegment(input: string, maxLen = 40): string {
  return (
    input
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxLen) || 'item'
  );
}

function sanitizePdfText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function extractExtension(fileName: string): string {
  const parts = fileName.split('.');
  if (parts.length < 2) return 'txt';
  const ext = parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
  return ext || 'txt';
}

function formatEvidenceFilename(
  pattern: string,
  ev: EvidenceArtifact,
  criterion: AccreditationCriterion,
  ext: string
): string {
  const effectivePattern = (pattern || '{criterion}_{type}_{date}_{title}').trim();
  const datePart = (
    ev.entities?.normalizedDates?.[0] ||
    ev.exifDate?.slice(0, 10) ||
    ev.createdAt?.slice(0, 10) ||
    '2026-01-01'
  ).replace(/[^0-9-]/g, '');

  const raw = effectivePattern
    .replace(/\{criterion\}/gi, sanitizeSegment(criterion.code, 16))
    .replace(/\{standard\}/gi, sanitizeSegment(criterion.standardId, 16))
    .replace(/\{type\}/gi, sanitizeSegment(ev.documentClass || 'evidence', 24))
    .replace(/\{date\}/gi, sanitizeSegment(datePart, 16))
    .replace(/\{dept\}/gi, sanitizeSegment(ev.department || 'IQAC', 20))
    .replace(/\{title\}/gi, sanitizeSegment(ev.title, 42))
    .replace(/\{version\}/gi, sanitizeSegment(ev.version || 'v1', 10));

  const cleanBase = sanitizeSegment(raw, 96);
  return `${cleanBase}.${ext}`;
}

function isExcludedDuplicate(ev: EvidenceArtifact): boolean {
  if (!ev.qualityFlags?.isDuplicate) return false;
  const res = ev.qualityFlags.duplicateResolution;
  return !res || res === 'unresolved' || res === 'confirmed_duplicate';
}

function buildTextDossierContent(
  ev: EvidenceArtifact,
  criterion: AccreditationCriterion,
  packagedPath: string
): string {
  return [
    '====================================================================',
    'DON BOSCO COLLEGE, MAMPETTA, KOZHIKODE — NAAC EVIDENCE DOSSIER ENTRY',
    '====================================================================',
    `Notice: ${SCOPE_DISCLAIMER}`,
    ev.isDemo ? 'Dataset Tag: [DEMO / SYNTHETIC SAMPLE RECORD]' : 'Dataset Tag: Institutional Upload',
    '',
    `Packaged Path   : ${packagedPath}`,
    `Evidence ID     : ${ev.id}`,
    `Title           : ${ev.title}`,
    `Original File   : ${ev.fileName} (${ev.fileType}, ${ev.fileSizeBytes} bytes)`,
    `NAAC Criterion  : ${criterion.code} — ${criterion.title}`,
    `Standard        : ${criterion.standardId} (${criterion.standardTitle})`,
    `Department      : ${ev.department}`,
    `Document Class  : ${ev.documentClass ? EVIDENCE_CLASS_LABELS[ev.documentClass] : 'Unclassified'}`,
    `Status          : ${ev.status.toUpperCase()}`,
    `Verified By     : ${ev.reviewedBy || 'IQAC Office'}`,
    `Uploaded By     : ${ev.uploadedByName}`,
    `SHA-256 Digest  : ${ev.sha256 || 'Not computed (Demo sample)'}`,
    `EXIF Date       : ${ev.exifDate || 'N/A'}`,
    '',
    '--- Executive Summary ---',
    ev.summary || '(None)',
    '',
    '--- Extracted Text / Content ---',
    ev.extractedText || ev.summary || '(No extracted text layer available)',
    '',
    '--- Reviewer Notes ---',
    ev.reviewNote || 'Verified for NAAC evidence package organisation.',
  ].join('\n');
}

async function fetchStorageBytesIfSafe(downloadUrl?: string): Promise<Uint8Array | null> {
  if (!downloadUrl || !downloadUrl.startsWith('https://')) return null;
  try {
    const parsed = new URL(downloadUrl);
    // Only allow fetching from Firebase Storage / Google Cloud Storage hosts to prevent SSRF
    const allowedHosts = [
      'firebasestorage.googleapis.com',
      'storage.googleapis.com',
    ];
    if (!allowedHosts.includes(parsed.hostname)) {
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(downloadUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const contentLength = Number(res.headers.get('content-length') || '0');
    if (contentLength > 15 * 1024 * 1024) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 15 * 1024 * 1024) return null;
    return buf;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const scopeType: 'all' | 'standard' | 'criterion' =
      body.scopeType === 'standard' || body.scopeType === 'criterion' ? body.scopeType : 'all';
    const scopeValue = String(body.scopeValue || 'ALL').trim();
    const filenamePattern = String(
      body.filenamePattern || '{criterion}_{type}_{date}_{title}'
    ).trim();

    const criteria = (Array.isArray(body.criteria) ? body.criteria : []) as AccreditationCriterion[];
    const evidence = (Array.isArray(body.evidence) ? body.evidence : []) as EvidenceArtifact[];
    const submission = body.submission as SubmissionPackage | undefined;
    const generatedDocs = (
      Array.isArray(body.generatedDocs) ? body.generatedDocs : []
    ) as GeneratedNarrative[];

    const activeCriteria = criteria.filter((c) => c.status === 'active');
    const scopedCriteria = activeCriteria.filter((c) => {
      if (scopeType === 'standard') return c.standardId === scopeValue;
      if (scopeType === 'criterion') return c.id === scopeValue || c.code === scopeValue;
      return true;
    });

    if (scopedCriteria.length === 0) {
      return NextResponse.json(
        { error: 'No active NAAC criteria matched the selected package scope.' },
        { status: 400 }
      );
    }

    const critMap = new Map(scopedCriteria.map((c) => [c.id, c]));
    const scopedCritIds = new Set(scopedCriteria.map((c) => c.id));

    const scopedEvidenceAll = evidence.filter(
      (ev) => ev.status !== 'archived' && ev.criterionIds.some((cid) => scopedCritIds.has(cid))
    );

    const verifiedInScope = scopedEvidenceAll.filter((ev) => ev.status === 'verified');
    const pendingInScope = scopedEvidenceAll.filter(
      (ev) => ev.status === 'pending' || ev.status === 'under_review'
    );
    const unacknowledgedAnomalies = scopedEvidenceAll.filter(
      (ev) => ev.qualityFlags?.isAnomaly && !ev.qualityFlags?.anomalyAcknowledged
    );

    const excludedDuplicates: Array<{
      id: string;
      title: string;
      fileName: string;
      reason: string;
    }> = [];
    const includedEvidence: EvidenceArtifact[] = [];

    for (const ev of verifiedInScope) {
      if (isExcludedDuplicate(ev)) {
        excludedDuplicates.push({
          id: ev.id,
          title: ev.title,
          fileName: ev.fileName,
          reason:
            ev.qualityFlags?.duplicateResolution === 'confirmed_duplicate'
              ? 'Confirmed duplicate'
              : 'Unresolved duplicate warning',
        });
      } else {
        includedEvidence.push(ev);
      }
    }

    const zip = new JSZip();
    const usedPaths = new Set<string>();
    const packagedRows: Array<{
      standardId: string;
      criterionCode: string;
      criterionTitle: string;
      packagedPath: string;
      evidence: EvidenceArtifact;
      binaryAttached: boolean;
    }> = [];

    // 1. Add verified, non-duplicate evidence files organized by /{standardId}/{criterionCode}/
    for (const ev of includedEvidence) {
      const primaryCritId = ev.criterionIds.find((cid) => critMap.has(cid));
      const criterion = primaryCritId ? critMap.get(primaryCritId)! : scopedCriteria[0];
      const origExt = extractExtension(ev.fileName);
      const fetchedBytes = await fetchStorageBytesIfSafe(ev.downloadUrl);
      const effectiveExt = fetchedBytes ? origExt : 'txt';
      let baseFilename = formatEvidenceFilename(filenamePattern, ev, criterion, effectiveExt);
      const folder = `${sanitizeSegment(criterion.standardId, 16)}/${sanitizeSegment(criterion.code, 20)}`;
      let fullPath = `${folder}/${baseFilename}`;

      let suffix = 2;
      while (usedPaths.has(fullPath)) {
        const dotIdx = baseFilename.lastIndexOf('.');
        const stem = dotIdx > 0 ? baseFilename.slice(0, dotIdx) : baseFilename;
        const ext = dotIdx > 0 ? baseFilename.slice(dotIdx) : '';
        fullPath = `${folder}/${stem}_${suffix}${ext}`;
        suffix += 1;
      }
      usedPaths.add(fullPath);

      if (fetchedBytes) {
        zip.file(fullPath, fetchedBytes);
      } else {
        zip.file(fullPath, buildTextDossierContent(ev, criterion, fullPath));
      }

      packagedRows.push({
        standardId: criterion.standardId,
        criterionCode: criterion.code,
        criterionTitle: criterion.title,
        packagedPath: fullPath,
        evidence: ev,
        binaryAttached: Boolean(fetchedBytes),
      });
    }

    // Add approved/draft narratives relevant to scope under /01_Narratives/
    const scopedStandardIds = new Set(scopedCriteria.map((c) => c.standardId));
    const scopedNarratives = generatedDocs.filter(
      (d) => d.standardId === 'STD-ALL' || scopedStandardIds.has(d.standardId)
    );
    for (const doc of scopedNarratives) {
      const narrName = `${sanitizeSegment(doc.standardId, 16)}_${sanitizeSegment(doc.title, 48)}.md`;
      zip.file(`01_Narratives/${narrName}`, doc.contentMarkdown || '');
    }

    // Compute per-indicator coverage
    const coverageRows = scopedCriteria.map((crit) => {
      const verifiedForCrit = includedEvidence.filter((ev) =>
        ev.criterionIds.includes(crit.id)
      ).length;
      const missing = Math.max(0, crit.requiredCount - verifiedForCrit);
      const status =
        verifiedForCrit >= crit.requiredCount
          ? 'Compliant'
          : verifiedForCrit > 0
          ? 'In Progress'
          : 'Deficient';
      return { crit, verifiedForCrit, missing, status };
    });

    const missingIndicatorsCount = coverageRows.filter((r) => r.missing > 0).length;

    // 2. Build 00_NAAC_Evidence_Checklist.xlsx using ExcelJS
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'ACCREDORA — Don Bosco College, Mampetta';
    workbook.created = new Date();

    const sheetIndex = workbook.addWorksheet('Evidence Index');
    sheetIndex.columns = [
      { header: 'Standard', key: 'standard', width: 12 },
      { header: 'Indicator Code', key: 'code', width: 15 },
      { header: 'Packaged File Path', key: 'path', width: 46 },
      { header: 'Evidence Title', key: 'title', width: 36 },
      { header: 'Original File', key: 'origFile', width: 30 },
      { header: 'Department', key: 'dept', width: 22 },
      { header: 'Document Class', key: 'docClass', width: 22 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Verified By', key: 'verifiedBy', width: 24 },
      { header: 'SHA-256', key: 'sha256', width: 24 },
      { header: 'Source Flag', key: 'sourceFlag', width: 16 },
    ];
    sheetIndex.getRow(1).font = { bold: true };
    for (const row of packagedRows) {
      sheetIndex.addRow({
        standard: row.standardId,
        code: row.criterionCode,
        path: row.packagedPath,
        title: row.evidence.title,
        origFile: row.evidence.fileName,
        dept: row.evidence.department,
        docClass: row.evidence.documentClass
          ? EVIDENCE_CLASS_LABELS[row.evidence.documentClass]
          : 'Unclassified',
        status: row.evidence.status.toUpperCase(),
        verifiedBy: row.evidence.reviewedBy || 'IQAC Office',
        sha256: row.evidence.sha256 || 'N/A (Demo)',
        sourceFlag: row.evidence.isDemo ? 'Demo' : 'Institutional',
      });
    }

    const sheetCoverage = workbook.addWorksheet('Indicator Coverage');
    sheetCoverage.columns = [
      { header: 'Standard', key: 'standard', width: 12 },
      { header: 'Code', key: 'code', width: 14 },
      { header: 'Indicator Title', key: 'title', width: 42 },
      { header: 'Department', key: 'dept', width: 22 },
      { header: 'Required', key: 'required', width: 12 },
      { header: 'Verified (Packaged)', key: 'verified', width: 18 },
      { header: 'Missing', key: 'missing', width: 12 },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Placeholder Note', key: 'placeholder', width: 40 },
    ];
    sheetCoverage.getRow(1).font = { bold: true };
    for (const r of coverageRows) {
      sheetCoverage.addRow({
        standard: r.crit.standardId,
        code: r.crit.code,
        title: r.crit.title,
        dept: r.crit.department,
        required: r.crit.requiredCount,
        verified: r.verifiedForCrit,
        missing: r.missing,
        status: r.status,
        placeholder: r.crit.isPlaceholder
          ? r.crit.placeholderNote || 'Placeholder indicator — verify against applicable NAAC manual'
          : 'Institutionally verified',
      });
    }

    const sheetAudit = workbook.addWorksheet('Audit & Scope Notes');
    sheetAudit.columns = [
      { header: 'Category', key: 'category', width: 26 },
      { header: 'Item / Metric', key: 'item', width: 44 },
      { header: 'Detail', key: 'detail', width: 58 },
    ];
    sheetAudit.getRow(1).font = { bold: true };
    sheetAudit.addRow({
      category: 'Scope Disclaimer',
      item: 'Non-Certification & Manual Filing',
      detail: SCOPE_DISCLAIMER,
    });
    sheetAudit.addRow({
      category: 'Package Metadata',
      item: submission?.cycleName || 'NAAC Institutional Accreditation Cycle',
      detail: `Scope: ${scopeType.toUpperCase()} (${scopeValue}) | Filename Pattern: ${filenamePattern}`,
    });
    sheetAudit.addRow({
      category: 'Pre-Submission Summary',
      item: 'Counts in Scope',
      detail: `Packaged Verified: ${packagedRows.length} | Pending/In-Review Excluded: ${pendingInScope.length} | Duplicates Excluded: ${excludedDuplicates.length} | Unacknowledged Anomalies: ${unacknowledgedAnomalies.length}`,
    });
    for (const dup of excludedDuplicates) {
      sheetAudit.addRow({
        category: 'Excluded Duplicate',
        item: `${dup.title} (${dup.fileName})`,
        detail: `${dup.reason} — excluded automatically from NAAC ZIP package`,
      });
    }

    const xlsxArrayBuffer = await workbook.xlsx.writeBuffer();
    zip.file('00_NAAC_Evidence_Checklist.xlsx', new Uint8Array(xlsxArrayBuffer as ArrayBuffer));

    // 3. Build 00_NAAC_Index_and_Checklist.pdf using pdf-lib
    const pdfDoc = await PDFDocument.create();
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    let page = pdfDoc.addPage([595.28, 841.89]);
    let y = 795;
    const marginX = 44;

    const addFooter = (p: typeof page) => {
      p.drawText(
        sanitizePdfText(
          'Don Bosco College, Mampetta, Kozhikode | ACCREDORA prepares & organises evidence only (not NAAC certification).'
        ),
        { x: marginX, y: 26, size: 7.5, font: fontRegular, color: rgb(0.42, 0.47, 0.55) }
      );
    };

    const ensureY = (needed: number) => {
      if (y - needed < 54) {
        addFooter(page);
        page = pdfDoc.addPage([595.28, 841.89]);
        y = 795;
      }
    };

    page.drawText('DON BOSCO COLLEGE, MAMPETTA, KOZHIKODE', {
      x: marginX,
      y,
      size: 14,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 17;
    page.drawText(
      sanitizePdfText(
        `NAAC Evidence Package Index & Checklist — ${submission?.cycleName || 'Accreditation Cycle'}`
      ),
      { x: marginX, y, size: 10, font: fontRegular, color: rgb(0.28, 0.33, 0.41) }
    );
    y -= 20;

    page.drawText(sanitizePdfText(`SCOPE NOTICE: ${SCOPE_DISCLAIMER}`).slice(0, 96), {
      x: marginX,
      y,
      size: 8.5,
      font: fontBold,
      color: rgb(0.12, 0.25, 0.55),
    });
    y -= 13;
    page.drawText(sanitizePdfText(SCOPE_DISCLAIMER.slice(82)), {
      x: marginX,
      y,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.12, 0.25, 0.55),
    });
    y -= 22;

    const summaryLines = [
      `Generated At: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
      `Package Scope: ${scopeType.toUpperCase()} (${scopeValue}) | Filename Pattern: ${filenamePattern}`,
      `Verified Artifacts Packaged: ${packagedRows.length} | Excluded Duplicates: ${excludedDuplicates.length} | Pending Excluded: ${pendingInScope.length}`,
      `Indicators in Scope: ${coverageRows.length} | Indicators Missing Evidence: ${missingIndicatorsCount} | Unacknowledged Anomalies: ${unacknowledgedAnomalies.length}`,
    ];
    for (const line of summaryLines) {
      ensureY(15);
      page.drawText(sanitizePdfText(line), {
        x: marginX,
        y,
        size: 9,
        font: fontRegular,
        color: rgb(0.15, 0.2, 0.28),
      });
      y -= 14;
    }

    y -= 10;
    ensureY(24);
    page.drawText('1. NAAC Indicator Coverage Summary', {
      x: marginX,
      y,
      size: 11,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 16;

    for (const row of coverageRows) {
      ensureY(15);
      const line = `${row.crit.code.padEnd(7)} | ${row.crit.title.slice(0, 44).padEnd(45)} | ${row.verifiedForCrit}/${row.crit.requiredCount} | ${row.status}`;
      page.drawText(sanitizePdfText(line), {
        x: marginX,
        y,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.15, 0.2, 0.28),
      });
      y -= 13;
    }

    y -= 12;
    ensureY(24);
    page.drawText('2. Packaged Verified Evidence Index', {
      x: marginX,
      y,
      size: 11,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 16;

    if (packagedRows.length === 0) {
      ensureY(15);
      page.drawText('No verified non-duplicate evidence items matched this scope.', {
        x: marginX,
        y,
        size: 9,
        font: fontRegular,
        color: rgb(0.55, 0.2, 0.2),
      });
      y -= 14;
    } else {
      for (const row of packagedRows) {
        ensureY(26);
        page.drawText(
          sanitizePdfText(
            `[${row.criterionCode}] ${row.evidence.title.slice(0, 56)}${row.evidence.isDemo ? ' [Demo]' : ''}`
          ),
          { x: marginX, y, size: 9, font: fontBold, color: rgb(0.08, 0.12, 0.2) }
        );
        y -= 12;
        page.drawText(
          sanitizePdfText(
            `Path: ${row.packagedPath} | Dept: ${row.evidence.department} | Verified by: ${row.evidence.reviewedBy || 'IQAC'}`
          ).slice(0, 98),
          { x: marginX + 8, y, size: 8, font: fontRegular, color: rgb(0.35, 0.4, 0.48) }
        );
        y -= 14;
      }
    }

    if (excludedDuplicates.length > 0) {
      y -= 10;
      ensureY(24);
      page.drawText('3. Excluded Duplicates (Not Bundled in ZIP)', {
        x: marginX,
        y,
        size: 11,
        font: fontBold,
        color: rgb(0.65, 0.15, 0.15),
      });
      y -= 15;
      for (const dup of excludedDuplicates) {
        ensureY(14);
        page.drawText(
          sanitizePdfText(`- ${dup.title} (${dup.fileName}): ${dup.reason}`).slice(0, 96),
          { x: marginX, y, size: 8.5, font: fontRegular, color: rgb(0.5, 0.15, 0.15) }
        );
        y -= 13;
      }
    }

    addFooter(page);
    const pdfBytes = await pdfDoc.save();
    zip.file('00_NAAC_Index_and_Checklist.pdf', pdfBytes);

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const scopeSlug = sanitizeSegment(scopeType === 'all' ? 'ALL_CRITERIA' : scopeValue, 24);
    const fileName = `DBC_Mampetta_NAAC_Package_${scopeSlug}.zip`;

    return NextResponse.json({
      zipBase64: zipBuffer.toString('base64'),
      fileName,
      includedCount: packagedRows.length,
      excludedDuplicateCount: excludedDuplicates.length,
      excludedDuplicates,
      pendingExcludedCount: pendingInScope.length,
      unacknowledgedAnomalyCount: unacknowledgedAnomalies.length,
      missingIndicatorsCount,
      packagedFiles: packagedRows.map((r) => ({
        criterionCode: r.criterionCode,
        packagedPath: r.packagedPath,
        title: r.evidence.title,
        binaryAttached: r.binaryAttached,
      })),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to build NAAC submission ZIP package.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
