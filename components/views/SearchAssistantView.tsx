'use client';

import React, { useState } from 'react';
import Markdown from 'react-markdown';
import {
  Search,
  MessageSquareText,
  Send,
  FileText,
  Filter,
  ShieldCheck,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { SectionHeader, EvidenceStatusLabel, formatShortDate } from '../ui/Primitives';
import {
  EVIDENCE_CLASS_LABELS,
  EVIDENCE_DOCUMENT_CLASSES,
  type EvidenceStatus,
} from '@/lib/types';

interface SearchResultItem {
  evidenceId: string;
  title: string;
  fileName: string;
  department: string;
  documentClass?: string;
  status: EvidenceStatus;
  createdAt: string;
  criterionIds: string[];
  isDemo?: boolean;
  score: number;
  snippet: string;
}

interface AssistantCitation {
  evidenceId: string;
  fileName: string;
  title: string;
  department: string;
  score: number;
}

const EXAMPLE_QUESTIONS = [
  'What industry MoUs and internship collaborations are documented for Don Bosco College?',
  'Summarise NSS extension and community outreach activities held around Mampetta.',
  'What feedback concerns were raised by students across departments?',
  'Which workshops or FDPs on Outcome Based Education or Python have verified reports?',
];

export function SearchAssistantView() {
  const { evidence, criteria, institutionConfig, setActiveSection } = useWorkspace();
  const [activeTab, setActiveTab] = useState<'search' | 'assistant'>('search');

  // Semantic Search State
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [criterionFilter, setCriterionFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMethod, setSearchMethod] = useState<string>('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  // RAG Assistant State
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantResponse, setAssistantResponse] = useState<{
    answerMarkdown: string;
    citations: AssistantCitation[];
    method: string;
    retrievedChunks: Array<{ chunkId: string; fileName: string; score: number; text: string }>;
  } | null>(null);

  const handleRunSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
          filters: {
            department: deptFilter,
            criterionId: criterionFilter,
            documentClass: classFilter,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
          },
          evidence: evidence.map((ev) => ({
            id: ev.id,
            title: ev.title,
            fileName: ev.fileName,
            department: ev.department,
            documentClass: ev.documentClass,
            criterionIds: ev.criterionIds,
            summary: ev.summary,
            extractedText: ev.extractedText,
            createdAt: ev.createdAt,
            status: ev.status,
            isDemo: ev.isDemo,
            isConfidential: ev.isConfidential,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed.');
      setSearchResults(data.results || []);
      setSearchMethod(data.method || 'tfidf-cosine');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleAskAssistant = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? question).trim();
    if (!q) return;
    if (overrideQuestion) setQuestion(overrideQuestion);
    setAsking(true);
    setAssistantError(null);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
          evidence: evidence.map((ev) => ({
            id: ev.id,
            title: ev.title,
            fileName: ev.fileName,
            department: ev.department,
            summary: ev.summary,
            extractedText: ev.extractedText,
            status: ev.status,
            isConfidential: ev.isConfidential,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assistant request failed.');
      setAssistantResponse({
        answerMarkdown: data.answerMarkdown || '',
        citations: data.citations || [],
        method: data.method || 'tfidf-cosine',
        retrievedChunks: data.retrievedChunks || [],
      });
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Semantic Search & NAAC Evidence Assistant"
        description="Search institutional evidence by meaning across Don Bosco College files, or query the RAG assistant strictly grounded in uploaded evidence with exact file citations."
      />

      {/* Tab Bar */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('search')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'search'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>Semantic Evidence Search</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('assistant')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'assistant'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <MessageSquareText className="w-4 h-4" />
          <span>NAAC Evidence Assistant (RAG)</span>
        </button>
      </div>

      {activeTab === 'search' ? (
        <div className="space-y-5">
          {/* Query & Filter Panel */}
          <form
            onSubmit={handleRunSearch}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by meaning, e.g., 'industry internships and MoU collaborations' or 'NSS blood donation camp'..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>{searching ? 'Searching...' : 'Semantic Search'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Department
                </label>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
                >
                  <option value="all">All Departments</option>
                  {institutionConfig.departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  NAAC Indicator
                </label>
                <select
                  value={criterionFilter}
                  onChange={(e) => setCriterionFilter(e.target.value)}
                  className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
                >
                  <option value="all">All Indicators</option>
                  {criteria.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title.slice(0, 32)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Document Type
                </label>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
                >
                  <option value="all">All Document Types</option>
                  {EVIDENCE_DOCUMENT_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {EVIDENCE_CLASS_LABELS[cls]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Date From
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Date To
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
                />
              </div>
            </div>
          </form>

          {searchError ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-md text-xs text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{searchError}</span>
            </div>
          ) : null}

          {hasSearched ? (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600 bg-slate-50">
                <span className="font-medium text-slate-900">
                  {searchResults.length} Ranked Matches
                </span>
                <span className="font-mono text-[11px] flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5" />
                  Ranking Engine: {searchMethod || 'hybrid'}
                </span>
              </div>
              {searchResults.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No evidence artifacts matched your filters. Broaden the filters or adjust the query.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {searchResults.map((item) => (
                    <li key={item.evidenceId} className="p-5 hover:bg-slate-50/70 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                            {item.isDemo ? (
                              <span className="text-[10px] font-mono uppercase text-slate-500">
                                [Demo]
                              </span>
                            ) : null}
                            <EvidenceStatusLabel status={item.status} />
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 font-mono">
                            {item.fileName} · {item.department} · {formatShortDate(item.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-sm font-mono font-bold tabular-nums text-blue-700">
                            {Math.round(item.score * 100)}% match
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveSection('repository')}
                            className="text-xs font-medium text-slate-700 underline hover:text-slate-900"
                          >
                            Inspect
                          </button>
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-slate-700 leading-relaxed">{item.snippet}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Prompt & Quick Examples */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-900">Strict Evidence Grounding:</span>{' '}
                  The assistant answers solely from retrieved Don Bosco College repository chunks, cites exact file names, and explicitly lists missing evidence rather than fabricating facts.
                </div>
              </div>

              <div>
                <label
                  htmlFor="rag-question-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Ask a NAAC Evidence Question
                </label>
                <textarea
                  id="rag-question-input"
                  rows={4}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Example: What verified outreach activities and industry MoUs can we cite under NAAC Criterion 3?"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleAskAssistant()}
                disabled={asking || !question.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
              >
                {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{asking ? 'Retrieving & Synthesizing...' : 'Query Evidence Assistant'}</span>
              </button>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                  Sample IQAC Queries
                </p>
                <div className="space-y-1.5">
                  {EXAMPLE_QUESTIONS.map((sampleQ) => (
                    <button
                      key={sampleQ}
                      type="button"
                      onClick={() => void handleAskAssistant(sampleQ)}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors"
                    >
                      {sampleQ}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Grounded Answer & Citations */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Grounded Assistant Response
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every factual statement must trace back to an uploaded file in the repository.
                </p>
              </div>
              {assistantResponse ? (
                <span className="text-[11px] font-mono text-slate-500">
                  Retrieval: {assistantResponse.method}
                </span>
              ) : null}
            </div>

            {assistantError ? (
              <div className="p-4 bg-red-50 border border-red-200 rounded-md text-xs text-red-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{assistantError}</span>
              </div>
            ) : null}

            {asking ? (
              <div className="py-12 text-center space-y-2">
                <Loader2 className="w-6 h-6 text-blue-700 animate-spin mx-auto" />
                <p className="text-sm font-medium text-slate-900">
                  Chunking repository documents and retrieving top evidence passages...
                </p>
              </div>
            ) : assistantResponse ? (
              <div className="space-y-5">
                <div className="prose prose-sm prose-slate max-w-none">
                  <Markdown>{assistantResponse.answerMarkdown}</Markdown>
                </div>

                {assistantResponse.citations.length > 0 ? (
                  <div className="pt-4 border-t border-slate-200 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Cited Repository Files ({assistantResponse.citations.length})
                    </h3>
                    <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                      {assistantResponse.citations.map((cit) => (
                        <li
                          key={cit.evidenceId}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs bg-slate-50/50"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">{cit.title}</p>
                              <p className="font-mono text-[11px] text-slate-500 truncate">
                                {cit.fileName} · {cit.department}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono font-semibold text-blue-700 shrink-0 tabular-nums">
                            {Math.round(cit.score * 100)}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                Enter a NAAC question on the left or click a sample IQAC query to retrieve cited answers from Don Bosco College&apos;s repository.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
