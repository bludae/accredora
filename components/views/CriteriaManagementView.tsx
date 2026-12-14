'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Edit3, X, Upload, Download, AlertCircle, Building2 } from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import {
  computeCriterionCompleteness,
  criteriaToCsv,
  parseCriteriaCsv,
  validateCriterionInput,
} from '@/lib/accreditation';
import { PLACEHOLDER_CRITERIA_NOTICE } from '@/lib/seed-data';
import {
  ComplianceStateLabel,
  ProgressBar,
  SectionHeader,
  formatShortDate,
} from '../ui/Primitives';
import type { AccreditationCriterion } from '@/lib/types';

export function CriteriaManagementView() {
  const {
    criteria,
    evidence,
    users,
    can,
    institutionConfig,
    addCriterion,
    updateCriterion,
    deleteCriterion,
    importCriteriaCsv,
    updateInstitutionConfig,
    notify,
  } = useWorkspace();

  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [standardFilter, setStandardFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [replaceOnImport, setReplaceOnImport] = useState(false);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [refPanelOpen, setRefPanelOpen] = useState(false);

  // Reference list editor inputs
  const [newDept, setNewDept] = useState('');
  const [newVenue, setNewVenue] = useState('');
  const [newOrg, setNewOrg] = useState('');

  // Form fields (dynamic — zero hardcoded NAAC criteria)
  const [code, setCode] = useState('');
  const [standardId, setStandardId] = useState('C1');
  const [standardTitle, setStandardTitle] = useState('Criterion 1: Curricular Aspects');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState(institutionConfig.departments[0] || 'IQAC');
  const [assigneeId, setAssigneeId] = useState(users[3]?.uid || users[0]?.uid || '');
  const [requiredCount, setRequiredCount] = useState(2);
  const [dueDate, setDueDate] = useState('2027-02-15');
  const [keywordHintsText, setKeywordHintsText] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Dynamically derive available Criterion groups from loaded criteria (never hardcoded)
  const standardGroups = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of criteria) {
      if (!map.has(c.standardId)) {
        map.set(c.standardId, c.standardTitle);
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, label]) => ({ id, title: label }));
  }, [criteria]);

  const hasPlaceholderCriteria = useMemo(
    () => criteria.some((c) => c.isPlaceholder),
    [criteria]
  );

  const enrichedCriteria = useMemo(() => {
    return criteria
      .filter((c) => standardFilter === 'all' || c.standardId === standardFilter)
      .map((c) => computeCriterionCompleteness(c, evidence));
  }, [criteria, evidence, standardFilter]);

  const resetForm = () => {
    setEditingId(null);
    setCode('');
    setStandardId(standardGroups[0]?.id || 'C1');
    setStandardTitle(standardGroups[0]?.title || 'Criterion 1: Curricular Aspects');
    setTitle('');
    setDescription('');
    setDepartment(institutionConfig.departments[0] || 'IQAC');
    setAssigneeId(users[3]?.uid || users[0]?.uid || '');
    setRequiredCount(2);
    setDueDate('2027-02-15');
    setKeywordHintsText('');
    setErrors({});
  };

  const openNewForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (c: AccreditationCriterion) => {
    setEditingId(c.id);
    setCode(c.code);
    setStandardId(c.standardId);
    setStandardTitle(c.standardTitle);
    setTitle(c.title);
    setDescription(c.description);
    setDepartment(c.department);
    setAssigneeId(c.assigneeId);
    setRequiredCount(c.requiredCount);
    setDueDate(c.dueDate);
    setKeywordHintsText((c.keywordHints || []).join(', '));
    setErrors({});
    setFormOpen(true);
  };

  const handleStandardSelect = (nextId: string) => {
    setStandardId(nextId);
    const matched = standardGroups.find((g) => g.id === nextId);
    if (matched) setStandardTitle(matched.title);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const assignee = users.find((u) => u.uid === assigneeId) || users[0];
    const keywordHints = keywordHintsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25);

    const validation = validateCriterionInput({
      code,
      standardId,
      standardTitle,
      title,
      description,
      department,
      requiredCount: Number(requiredCount),
      dueDate,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    if (editingId) {
      await updateCriterion(editingId, {
        title,
        description,
        department,
        assigneeId: assignee.uid,
        assigneeName: assignee.displayName,
        requiredCount: Number(requiredCount),
        dueDate,
        keywordHints,
        isPlaceholder: false,
      });
    } else {
      await addCriterion({
        code,
        standardId,
        standardTitle,
        title,
        description,
        department,
        assigneeId: assignee.uid,
        assigneeName: assignee.displayName,
        requiredCount: Number(requiredCount),
        dueDate,
        keywordHints,
        isPlaceholder: false,
      });
    }

    setFormOpen(false);
    resetForm();
  };

  const handleExportCsv = () => {
    const csv = criteriaToCsv(criteria);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dbc-mampetta-naac-criteria-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify('info', `Exported ${criteria.length} NAAC indicators to CSV.`);
  };

  const handleCsvFileSelected = async (file: File) => {
    setCsvErrors([]);
    try {
      const text = await file.text();
      const parsed = parseCriteriaCsv(text);
      if (parsed.errors.length > 0 && parsed.rows.length === 0) {
        setCsvErrors(parsed.errors);
        return;
      }
      if (parsed.errors.length > 0) {
        setCsvErrors(parsed.errors);
      }
      if (parsed.rows.length > 0) {
        await importCriteriaCsv(parsed.rows, replaceOnImport);
      }
    } catch (err) {
      setCsvErrors([err instanceof Error ? err.message : 'Unable to read CSV file.']);
    } finally {
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const addRefItem = async (
    field: 'departments' | 'venues' | 'organisations',
    value: string,
    clear: () => void
  ) => {
    const clean = value.trim();
    if (!clean) return;
    const current = institutionConfig[field];
    if (current.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      clear();
      return;
    }
    await updateInstitutionConfig(
      { [field]: [...current, clean] },
      `Added "${clean}" to institutional ${field} reference list.`
    );
    clear();
  };

  const removeRefItem = async (field: 'departments' | 'venues' | 'organisations', value: string) => {
    const next = institutionConfig[field].filter((item) => item !== value);
    await updateInstitutionConfig(
      { [field]: next },
      `Removed "${value}" from institutional ${field} reference list.`
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="NAAC Criteria & Indicator Management"
        description="Configure Don Bosco College, Mampetta NAAC criteria, evidence quotas, keyword hints for semantic mapping, and department ownership."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            {can('manage_criteria') ? (
              <>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleCsvFileSelected(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRefPanelOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>College Lists</span>
                </button>
                <button
                  type="button"
                  onClick={openNewForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Indicator</span>
                </button>
              </>
            ) : null}
          </div>
        }
      />

      {/* Placeholder NAAC Framework Notice + CSV Import Mode */}
      {hasPlaceholderCriteria ? (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{PLACEHOLDER_CRITERIA_NOTICE}</p>
              <p className="mt-0.5 text-amber-900">
                Seeded criteria (1.1–7.2) are editable placeholders. Use <strong>Import CSV</strong> to load Don Bosco College&apos;s official NAAC RAF / Maturity-Based framework metrics without code changes.
              </p>
            </div>
          </div>
          {can('manage_criteria') ? (
            <label className="inline-flex items-center gap-2 text-xs text-amber-950 whitespace-nowrap shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceOnImport}
                onChange={(e) => setReplaceOnImport(e.target.checked)}
                className="rounded border-amber-400 text-slate-900 focus:ring-blue-600"
              />
              <span>Replace existing on CSV import</span>
            </label>
          ) : null}
        </div>
      ) : null}

      {csvErrors.length > 0 ? (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-4 text-xs text-red-900 space-y-1">
          <p className="font-semibold">CSV Import Warnings / Errors</p>
          <ul className="list-disc list-inside space-y-0.5">
            {csvErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Admin-Editable College Reference Lists (Appendix B: Departments, Venues, Organisations) */}
      {refPanelOpen && can('manage_criteria') ? (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Don Bosco College, Mampetta — Reference Lists (Admin-Editable)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Used automatically by rule-based NER, upload forms, and document templates
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRefPanelOpen(false)}
              aria-label="Close reference lists"
              className="p-1 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Departments */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-900">
                Departments & Units ({institutionConfig.departments.length})
              </h3>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value)}
                  placeholder="Add department..."
                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => void addRefItem('departments', newDept, () => setNewDept(''))}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  Add
                </button>
              </div>
              <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md max-h-44 overflow-y-auto text-xs">
                {institutionConfig.departments.map((d) => (
                  <li key={d} className="px-3 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-800 truncate">{d}</span>
                    <button
                      type="button"
                      onClick={() => void removeRefItem('departments', d)}
                      aria-label={`Remove department ${d}`}
                      className="text-slate-400 hover:text-red-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Venues */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-900">
                Campus Venues ({institutionConfig.venues.length})
              </h3>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newVenue}
                  onChange={(e) => setNewVenue(e.target.value)}
                  placeholder="Add venue..."
                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => void addRefItem('venues', newVenue, () => setNewVenue(''))}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  Add
                </button>
              </div>
              <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md max-h-44 overflow-y-auto text-xs">
                {institutionConfig.venues.map((v) => (
                  <li key={v} className="px-3 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-800 truncate">{v}</span>
                    <button
                      type="button"
                      onClick={() => void removeRefItem('venues', v)}
                      aria-label={`Remove venue ${v}`}
                      className="text-slate-400 hover:text-red-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Partner Organisations */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-900">
                Partner Organisations ({institutionConfig.organisations.length})
              </h3>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newOrg}
                  onChange={(e) => setNewOrg(e.target.value)}
                  placeholder="Add organisation..."
                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => void addRefItem('organisations', newOrg, () => setNewOrg(''))}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  Add
                </button>
              </div>
              <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md max-h-44 overflow-y-auto text-xs">
                {institutionConfig.organisations.map((o) => (
                  <li key={o} className="px-3 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-800 truncate">{o}</span>
                    <button
                      type="button"
                      onClick={() => void removeRefItem('organisations', o)}
                      aria-label={`Remove organisation ${o}`}
                      className="text-slate-400 hover:text-red-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {/* Admin Add/Edit Criterion Panel */}
      {formOpen && can('manage_criteria') ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? `Edit Indicator ${code}` : 'New NAAC Indicator'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              aria-label="Close criterion form"
              className="p-1 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="crit-code" className="block text-xs font-medium text-slate-700 mb-1">
                Indicator Code
              </label>
              <input
                id="crit-code"
                type="text"
                disabled={Boolean(editingId)}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g., 3.3.1"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {errors.code ? <p className="mt-1 text-xs text-red-700">{errors.code}</p> : null}
            </div>

            <div>
              <label
                htmlFor="crit-standard-id"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Criterion Group ID
              </label>
              <input
                id="crit-standard-id"
                type="text"
                list="naac-group-ids"
                disabled={Boolean(editingId)}
                value={standardId}
                onChange={(e) => handleStandardSelect(e.target.value)}
                placeholder="e.g., C1, C2..."
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <datalist id="naac-group-ids">
                {standardGroups.map((g) => (
                  <option key={g.id} value={g.id} />
                ))}
              </datalist>
              {errors.standardId ? <p className="mt-1 text-xs text-red-700">{errors.standardId}</p> : null}
            </div>

            <div>
              <label
                htmlFor="crit-standard-title"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Criterion Group Title
              </label>
              <input
                id="crit-standard-title"
                type="text"
                disabled={Boolean(editingId)}
                value={standardTitle}
                onChange={(e) => setStandardTitle(e.target.value)}
                placeholder="e.g., Criterion 1: Curricular Aspects"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {errors.standardTitle ? (
                <p className="mt-1 text-xs text-red-700">{errors.standardTitle}</p>
              ) : null}
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="crit-title" className="block text-xs font-medium text-slate-700 mb-1">
                Indicator Title
              </label>
              <input
                id="crit-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Functional MoUs and Industry Collaborations"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {errors.title ? <p className="mt-1 text-xs text-red-700">{errors.title}</p> : null}
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="crit-desc" className="block text-xs font-medium text-slate-700 mb-1">
                NAAC Indicator Description
              </label>
              <textarea
                id="crit-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specify the exact institutional documentation expected for this NAAC metric..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {errors.description ? (
                <p className="mt-1 text-xs text-red-700">{errors.description}</p>
              ) : null}
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="crit-hints" className="block text-xs font-medium text-slate-700 mb-1">
                Semantic Mapping Keyword Hints (comma-separated, used for embedding & TF-IDF matching)
              </label>
              <input
                id="crit-hints"
                type="text"
                value={keywordHintsText}
                onChange={(e) => setKeywordHintsText(e.target.value)}
                placeholder="e.g., seminar, workshop, research publication, MoU, IPR"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="crit-dept" className="block text-xs font-medium text-slate-700 mb-1">
                Responsible Department
              </label>
              <select
                id="crit-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {institutionConfig.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              {errors.department ? (
                <p className="mt-1 text-xs text-red-700">{errors.department}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="crit-assignee"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Assigned Coordinator
              </label>
              <select
                id="crit-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.department})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="crit-quota"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Required Files
                </label>
                <input
                  id="crit-quota"
                  type="number"
                  min={1}
                  max={50}
                  value={requiredCount}
                  onChange={(e) => setRequiredCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {errors.requiredCount ? (
                  <p className="mt-1 text-xs text-red-700">{errors.requiredCount}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="crit-due" className="block text-xs font-medium text-slate-700 mb-1">
                  Target Date
                </label>
                <input
                  id="crit-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {errors.dueDate ? (
                  <p className="mt-1 text-xs text-red-700">{errors.dueDate}</p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              {editingId ? 'Save Changes' : 'Create Indicator'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Dynamic NAAC Criterion Filter Bar */}
      <div
        role="tablist"
        aria-label="Filter indicators by NAAC criterion"
        className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md overflow-x-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={standardFilter === 'all'}
          onClick={() => setStandardFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
            standardFilter === 'all'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All Criteria ({criteria.length})
        </button>
        {standardGroups.map((std) => {
          const count = criteria.filter((c) => c.standardId === std.id).length;
          const active = standardFilter === std.id;
          return (
            <button
              key={std.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStandardFilter(std.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {std.id} ({count})
            </button>
          );
        })}
      </div>

      {/* Criteria Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Code & NAAC Indicator</th>
                <th className="py-3 px-4">Owner & Department</th>
                <th className="py-3 px-4">Evidence Progress</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Status</th>
                {can('manage_criteria') ? (
                  <th className="py-3 px-5 text-right">Manage</th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {enrichedCriteria.map(({ criterion, verifiedCount, percentage, complianceState }) => (
                <tr key={criterion.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-4 px-5 max-w-md">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {criterion.standardId} · {criterion.code}
                      </span>
                      <span className="font-medium text-slate-900">{criterion.title}</span>
                      {criterion.isPlaceholder ? (
                        <span className="text-[11px] font-mono text-amber-800">Placeholder</span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {criterion.description}
                    </p>
                    {criterion.keywordHints && criterion.keywordHints.length > 0 ? (
                      <p className="mt-1 text-[11px] text-slate-400 truncate">
                        Keywords: {criterion.keywordHints.slice(0, 6).join(', ')}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-4 px-4 text-xs whitespace-nowrap">
                    <p className="font-medium text-slate-800">{criterion.assigneeName}</p>
                    <p className="text-slate-500 mt-0.5">{criterion.department}</p>
                  </td>
                  <td className="py-4 px-4 w-44">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 mb-1">
                      <span>
                        {verifiedCount}/{criterion.requiredCount}
                      </span>
                      <span>{percentage}%</span>
                    </div>
                    <ProgressBar
                      value={percentage}
                      tone={
                        complianceState === 'compliant'
                          ? 'emerald'
                          : complianceState === 'in_progress'
                          ? 'amber'
                          : 'red'
                      }
                    />
                  </td>
                  <td className="py-4 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                    {formatShortDate(criterion.dueDate)}
                  </td>
                  <td className="py-4 px-4 whitespace-nowrap">
                    <ComplianceStateLabel state={complianceState} />
                  </td>
                  {can('manage_criteria') ? (
                    <td className="py-4 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(criterion)}
                          aria-label={`Edit indicator ${criterion.code}`}
                          className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-100"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCriterion(criterion.id)}
                          aria-label={`Delete indicator ${criterion.code}`}
                          className="p-1.5 text-red-700 hover:text-red-900 border border-slate-200 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
