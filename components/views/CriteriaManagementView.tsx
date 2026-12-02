'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Edit3, X } from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { computeCriterionCompleteness, validateCriterionInput } from '@/lib/accreditation';
import {
  ComplianceStateLabel,
  ProgressBar,
  SectionHeader,
  formatShortDate,
} from '../ui/Primitives';
import type { AccreditationCriterion } from '@/lib/types';

const STANDARD_PRESETS = [
  { id: 'STD-1', title: 'Standard 1: Mission & Integrity' },
  { id: 'STD-2', title: 'Standard 2: Governance & Ethics' },
  { id: 'STD-3', title: 'Standard 3: Teaching & Learning Quality' },
  { id: 'STD-4', title: 'Standard 4: Assessment & Evaluation' },
  { id: 'STD-5', title: 'Standard 5: Institutional Resources & Planning' },
];

export function CriteriaManagementView() {
  const {
    criteria,
    evidence,
    users,
    can,
    addCriterion,
    updateCriterion,
    deleteCriterion,
  } = useWorkspace();

  const [standardFilter, setStandardFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form fields
  const [code, setCode] = useState('');
  const [standardId, setStandardId] = useState('STD-1');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState('Academic Affairs');
  const [assigneeId, setAssigneeId] = useState(users[1]?.uid || users[0]?.uid || '');
  const [requiredCount, setRequiredCount] = useState(2);
  const [dueDate, setDueDate] = useState('2027-02-15');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const enrichedCriteria = useMemo(() => {
    return criteria
      .filter((c) => standardFilter === 'all' || c.standardId === standardFilter)
      .map((c) => computeCriterionCompleteness(c, evidence));
  }, [criteria, evidence, standardFilter]);

  const resetForm = () => {
    setEditingId(null);
    setCode('');
    setStandardId('STD-1');
    setTitle('');
    setDescription('');
    setDepartment('Academic Affairs');
    setAssigneeId(users[1]?.uid || users[0]?.uid || '');
    setRequiredCount(2);
    setDueDate('2027-02-15');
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
    setTitle(c.title);
    setDescription(c.description);
    setDepartment(c.department);
    setAssigneeId(c.assigneeId);
    setRequiredCount(c.requiredCount);
    setDueDate(c.dueDate);
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stdPreset =
      STANDARD_PRESETS.find((s) => s.id === standardId) || STANDARD_PRESETS[0];
    const assignee = users.find((u) => u.uid === assigneeId) || users[0];

    const validation = validateCriterionInput({
      code,
      standardId: stdPreset.id,
      standardTitle: stdPreset.title,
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
      });
    } else {
      await addCriterion({
        code,
        standardId: stdPreset.id,
        standardTitle: stdPreset.title,
        title,
        description,
        department,
        assigneeId: assignee.uid,
        assigneeName: assignee.displayName,
        requiredCount: Number(requiredCount),
        dueDate,
      });
    }

    setFormOpen(false);
    resetForm();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Accreditation Criteria Management"
        description="Configure institutional accreditation standards, evidence quotas, department ownership, and internal deadlines."
        action={
          can('manage_criteria') ? (
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Criterion</span>
            </button>
          ) : null
        }
      />

      {/* Admin Add/Edit Criterion Panel */}
      {formOpen && can('manage_criteria') ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? `Edit Criterion ${code}` : 'New Accreditation Criterion'}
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
                Criterion Code
              </label>
              <input
                id="crit-code"
                type="text"
                disabled={Boolean(editingId)}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g., CR-5.3"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {errors.code ? <p className="mt-1 text-xs text-red-700">{errors.code}</p> : null}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="crit-standard"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Accreditation Standard
              </label>
              <select
                id="crit-standard"
                disabled={Boolean(editingId)}
                value={standardId}
                onChange={(e) => setStandardId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {STANDARD_PRESETS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="crit-title" className="block text-xs font-medium text-slate-700 mb-1">
                Criterion Title
              </label>
              <input
                id="crit-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Library & Digital Learning Resource Adequacy"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {errors.title ? <p className="mt-1 text-xs text-red-700">{errors.title}</p> : null}
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="crit-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Compliance Requirement Description
              </label>
              <textarea
                id="crit-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specify the exact institutional proof expected by peer reviewers..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {errors.description ? (
                <p className="mt-1 text-xs text-red-700">{errors.description}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="crit-dept" className="block text-xs font-medium text-slate-700 mb-1">
                Responsible Department
              </label>
              <input
                id="crit-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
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
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                  Required Artifacts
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
                  Target Due Date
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
              {editingId ? 'Save Changes' : 'Create Criterion'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Standard Filter Bar */}
      <div
        role="tablist"
        aria-label="Filter criteria by standard"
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
          All Standards ({criteria.length})
        </button>
        {STANDARD_PRESETS.map((std) => {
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
                <th className="py-3 px-5">Code & Requirement</th>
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
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {criterion.code}
                      </span>
                      <span className="font-medium text-slate-900">{criterion.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {criterion.description}
                    </p>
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
                          aria-label={`Edit criterion ${criterion.code}`}
                          className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-100"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCriterion(criterion.id)}
                          aria-label={`Delete criterion ${criterion.code}`}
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
