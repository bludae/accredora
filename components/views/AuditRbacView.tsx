'use client';

import React, { useMemo, useState } from 'react';
import { Search, Download, Check, Minus } from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { RBAC_MATRIX } from '@/lib/accreditation';
import { SectionHeader, formatDateTime, getInitials } from '../ui/Primitives';
import type { AuditResourceType, PermissionAction, UserRole } from '@/lib/types';

const PERMISSION_ROWS: Array<{ action: PermissionAction; label: string }> = [
  { action: 'view_admin_dashboard', label: 'Access Executive Admin Dashboard' },
  { action: 'manage_criteria', label: 'Create, Edit & Delete Accreditation Criteria' },
  { action: 'upload_evidence', label: 'Upload Evidence & Run AI Classification' },
  { action: 'approve_evidence', label: 'Verify or Request Revision on Evidence' },
  { action: 'delete_any_evidence', label: 'Delete Any Repository Evidence Artifact' },
  { action: 'generate_documents', label: 'Generate AI Accreditation Narrative Drafts' },
  { action: 'finalize_documents', label: 'Approve & Finalize Assurance Arguments' },
  { action: 'lock_submission', label: 'Lock Dossier & Submit to Accreditor' },
  { action: 'manage_roles', label: 'Assign & Revoke Institutional RBAC Roles' },
  { action: 'view_audit_logs', label: 'Inspect Immutable Activity Audit Trail' },
];

export function AuditRbacView() {
  const { auditLogs, users, can, updateUserRole } = useWorkspace();

  const [logSearch, setLogSearch] = useState('');
  const [resourceFilter, setResourceFilter] = useState<'all' | AuditResourceType>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (resourceFilter !== 'all' && log.resourceType !== resourceFilter) return false;
      if (roleFilter !== 'all' && log.actorRole !== roleFilter) return false;
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.resourceId.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, logSearch, resourceFilter, roleFilter]);

  const handleExportAuditCsv = () => {
    const headers = ['Timestamp', 'Actor', 'Role', 'Action', 'ResourceType', 'ResourceId', 'Summary'];
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = filteredLogs.map((l) =>
      [l.createdAt, l.actorName, l.actorRole, l.action, l.resourceType, l.resourceId, l.summary]
        .map(escapeCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `accredora-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Activity Audit Logs & Role-Based Access Control"
        description="Monitor real-time immutable compliance events across the institution and govern role privileges for Administrators, Staff, and External Reviewers."
        action={
          <button
            type="button"
            onClick={handleExportAuditCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export Audit CSV</span>
          </button>
        }
      />

      {/* Section 1: Real-Time Immutable Activity Audit Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Real-Time Activity Audit Stream
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Append-only log enforcing non-repudiation (updates and deletions disabled by security rules)
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {filteredLogs.length} events shown
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="audit-search" className="sr-only">
                Search audit logs
              </label>
              <input
                id="audit-search"
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter by actor, action code, resource ID, or summary..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex gap-2">
              <label htmlFor="audit-resource-filter" className="sr-only">
                Filter by resource type
              </label>
              <select
                id="audit-resource-filter"
                value={resourceFilter}
                onChange={(e) => setResourceFilter(e.target.value as 'all' | AuditResourceType)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">All Resources</option>
                <option value="evidence">Evidence</option>
                <option value="criterion">Criteria</option>
                <option value="document">Narratives</option>
                <option value="submission">Submissions</option>
                <option value="user">RBAC Users</option>
              </select>

              <label htmlFor="audit-role-filter" className="sr-only">
                Filter by actor role
              </label>
              <select
                id="audit-role-filter"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">All Roles</option>
                <option value="admin">Admin</option>
                <option value="staff">Staff</option>
                <option value="reviewer">Reviewer</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
              <tr className="text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Timestamp</th>
                <th className="py-2.5 px-4">Actor & Role</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Resource</th>
                <th className="py-2.5 px-6">Audit Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-6 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-medium text-slate-900">{log.actorName}</span>
                    <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                    <span className="capitalize text-slate-600">{log.actorRole}</span>
                  </td>
                  <td className="py-3 px-4 font-mono font-medium text-slate-800 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {log.resourceType}/{log.resourceId}
                  </td>
                  <td className="py-3 px-6 text-slate-700 leading-relaxed max-w-md">
                    {log.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: RBAC Directory & Permission Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Team Role Assignment Directory */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Institutional Directory & Role Assignment
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {can('manage_roles')
                ? 'Reassigning a member role takes effect immediately and is written to the audit trail.'
                : 'Read-only directory view. Contact an Accreditation Administrator to modify roles.'}
            </p>
          </div>
          <ul className="divide-y divide-slate-200">
            {users.map((member) => (
              <li
                key={member.id}
                className="px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-md bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center shrink-0">
                    {getInitials(member.displayName)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {member.displayName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {member.title} · {member.department}
                    </p>
                  </div>
                </div>
                <div className="shrink-0">
                  {can('manage_roles') ? (
                    <select
                      aria-label={`Assign role for ${member.displayName}`}
                      value={member.role}
                      onChange={(e) => updateUserRole(member.id, e.target.value as UserRole)}
                      className="text-xs font-medium bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="admin">Admin</option>
                      <option value="staff">Staff</option>
                      <option value="reviewer">Reviewer</option>
                    </select>
                  ) : (
                    <span className="text-xs font-mono font-medium text-slate-700 capitalize">
                      {member.role}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Enterprise RBAC Permission Matrix */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              RBAC Privilege Enforcement Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enforced identically in UI access gates and Firestore security rules
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Capability</th>
                  <th className="py-2.5 px-3 text-center">Admin</th>
                  <th className="py-2.5 px-3 text-center">Staff</th>
                  <th className="py-2.5 px-3 text-center">Reviewer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {PERMISSION_ROWS.map((row) => (
                  <tr key={row.action} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 text-slate-800">{row.label}</td>
                    {(['admin', 'staff', 'reviewer'] as UserRole[]).map((role) => {
                      const allowed = RBAC_MATRIX[role][row.action];
                      return (
                        <td key={role} className="py-2.5 px-3 text-center">
                          {allowed ? (
                            <Check
                              className="w-4 h-4 text-emerald-700 inline-block"
                              aria-label={`${role} allowed`}
                            />
                          ) : (
                            <Minus
                              className="w-4 h-4 text-slate-300 inline-block"
                              aria-label={`${role} denied`}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
