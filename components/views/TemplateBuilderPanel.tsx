'use client';

import React, { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Save } from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import {
  EVIDENCE_CLASS_LABELS,
  EVIDENCE_DOCUMENT_CLASSES,
  type EvidenceDocumentClass,
  type EvidenceTemplate,
  type TemplateField,
} from '@/lib/types';

function createBlankTemplate(): EvidenceTemplate {
  return {
    id: `tpl-${Date.now().toString(36)}`,
    name: 'New NAAC Evidence Template',
    description: 'Custom institutional evidence format for Don Bosco College, Mampetta.',
    defaultDocumentClass: 'event_report',
    defaultCriterionCode: 'C1.1',
    headerTitle: 'DON BOSCO COLLEGE, MAMPETTA, KOZHIKODE',
    headerSubtitle: 'Internal Quality Assurance Cell (IQAC) — NAAC Evidence Record',
    footerText:
      'Don Bosco College, Mampetta, Kozhikode · Prepared via ACCREDORA for IQAC verification.',
    fields: [
      {
        id: `fld-${Date.now().toString(36)}-1`,
        name: 'title',
        label: 'Document / Event Title',
        type: 'text',
        required: true,
        placeholder: 'Enter title',
      },
      {
        id: `fld-${Date.now().toString(36)}-2`,
        name: 'date',
        label: 'Date',
        type: 'date',
        required: true,
      },
      {
        id: `fld-${Date.now().toString(36)}-3`,
        name: 'summary',
        label: 'Detailed Narrative & Outcomes',
        type: 'textarea',
        required: true,
        placeholder: 'Describe objectives, proceedings, and measurable outcomes...',
      },
    ],
    visibility: 'institution',
    updatedAt: new Date().toISOString(),
  };
}

export function TemplateBuilderPanel() {
  const { templates, can, saveTemplate, deleteTemplate } = useWorkspace();
  const [editing, setEditing] = useState<EvidenceTemplate>(
    () => templates[0] || createBlankTemplate()
  );

  if (!can('manage_templates')) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
        Only IQAC Administrators can create, edit, or delete NAAC document templates.
      </div>
    );
  }

  const updateField = (index: number, patch: Partial<TemplateField>) => {
    setEditing((prev) => {
      const nextFields = [...prev.fields];
      nextFields[index] = { ...nextFields[index], ...patch };
      return { ...prev, fields: nextFields };
    });
  };

  const moveField = (index: number, delta: -1 | 1) => {
    setEditing((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.fields.length) return prev;
      const nextFields = [...prev.fields];
      const [moved] = nextFields.splice(index, 1);
      nextFields.splice(target, 0, moved);
      return { ...prev, fields: nextFields };
    });
  };

  const addField = () => {
    const idx = editing.fields.length + 1;
    setEditing((prev) => ({
      ...prev,
      fields: [
        ...prev.fields,
        {
          id: `fld-${Date.now().toString(36)}-${idx}`,
          name: `customField${idx}`,
          label: `Custom Field ${idx}`,
          type: 'text',
          required: false,
          placeholder: '',
        },
      ],
    }));
  };

  const removeField = (index: number) => {
    setEditing((prev) => ({
      ...prev,
      fields: prev.fields.filter((_, i) => i !== index),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing.name.trim()) return;
    await saveTemplate({
      ...editing,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Existing Templates List */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Templates ({templates.length})
          </h2>
          <button
            type="button"
            onClick={() => setEditing(createBlankTemplate())}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>
        <ul className="divide-y divide-slate-200">
          {templates.map((tpl) => {
            const active = tpl.id === editing.id;
            return (
              <li
                key={tpl.id}
                className={`px-5 py-3 flex items-center justify-between gap-2 ${
                  active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setEditing({ ...tpl, fields: tpl.fields.map((f) => ({ ...f })) })}
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-xs font-semibold text-slate-900 truncate">{tpl.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {tpl.defaultCriterionCode || 'General'} · {tpl.fields.length} fields
                  </p>
                </button>
                {templates.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Delete template ${tpl.name}`}
                    onClick={() => deleteTemplate(tpl.id)}
                    className="p-1.5 text-slate-400 hover:text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Right: Template Schema Editor */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Template Schema Builder</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize institutional header, footer, default NAAC mapping, and form fields
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Template</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tb-name" className="block text-xs font-medium text-slate-700 mb-1">
              Template Name
            </label>
            <input
              id="tb-name"
              type="text"
              required
              value={editing.name}
              onChange={(e) => setEditing((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="tb-class" className="block text-xs font-medium text-slate-700 mb-1">
              Default Document Class
            </label>
            <select
              id="tb-class"
              value={editing.defaultDocumentClass}
              onChange={(e) =>
                setEditing((prev) => ({
                  ...prev,
                  defaultDocumentClass: e.target.value as EvidenceDocumentClass,
                }))
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {EVIDENCE_DOCUMENT_CLASSES.map((cls) => (
                <option key={cls} value={cls}>
                  {EVIDENCE_CLASS_LABELS[cls]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tb-code" className="block text-xs font-medium text-slate-700 mb-1">
              Default NAAC Indicator Code
            </label>
            <input
              id="tb-code"
              type="text"
              value={editing.defaultCriterionCode || ''}
              onChange={(e) =>
                setEditing((prev) => ({ ...prev, defaultCriterionCode: e.target.value }))
              }
              placeholder="e.g. C3.4"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label htmlFor="tb-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <input
              id="tb-desc"
              type="text"
              value={editing.description}
              onChange={(e) => setEditing((prev) => ({ ...prev, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="tb-header" className="block text-xs font-medium text-slate-700 mb-1">
              Document Header Title
            </label>
            <input
              id="tb-header"
              type="text"
              value={editing.headerTitle}
              onChange={(e) => setEditing((prev) => ({ ...prev, headerTitle: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="tb-subtitle" className="block text-xs font-medium text-slate-700 mb-1">
              Document Header Subtitle
            </label>
            <input
              id="tb-subtitle"
              type="text"
              value={editing.headerSubtitle}
              onChange={(e) => setEditing((prev) => ({ ...prev, headerSubtitle: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="tb-footer" className="block text-xs font-medium text-slate-700 mb-1">
              Document Footer Text
            </label>
            <input
              id="tb-footer"
              type="text"
              value={editing.footerText}
              onChange={(e) => setEditing((prev) => ({ ...prev, footerText: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>

        {/* Dynamic Field List */}
        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Template Form Fields ({editing.fields.length})
            </h3>
            <button
              type="button"
              onClick={addField}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Field</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {editing.fields.map((field, idx) => (
              <div
                key={field.id}
                className="border border-slate-200 rounded-md p-3 bg-slate-50/50 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
              >
                <div className="sm:col-span-4">
                  <label className="block text-[11px] text-slate-500 mb-0.5">Field Label</label>
                  <input
                    type="text"
                    value={field.label}
                    onChange={(e) =>
                      updateField(idx, {
                        label: e.target.value,
                        name: e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+(.)/g, (_, chr: string) => chr.toUpperCase())
                          .replace(/[^a-zA-Z0-9]/g, ''),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-0.5">Type</label>
                  <select
                    value={field.type}
                    onChange={(e) =>
                      updateField(idx, { type: e.target.value as TemplateField['type'] })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="text">Short Text</option>
                    <option value="textarea">Long Narrative</option>
                    <option value="date">Date</option>
                    <option value="number">Number</option>
                    <option value="photo-list">Photo Section</option>
                  </select>
                </div>
                <div className="sm:col-span-2 pt-4">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(e) => updateField(idx, { required: e.target.checked })}
                      className="rounded border-slate-300"
                    />
                    <span>Required</span>
                  </label>
                </div>
                <div className="sm:col-span-3 flex items-center justify-end gap-1 pt-4">
                  <button
                    type="button"
                    aria-label={`Move ${field.label} up`}
                    disabled={idx === 0}
                    onClick={() => moveField(idx, -1)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${field.label} down`}
                    disabled={idx === editing.fields.length - 1}
                    onClick={() => moveField(idx, 1)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${field.label}`}
                    onClick={() => removeField(idx)}
                    className="p-1.5 text-slate-400 hover:text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
}
