'use client';

import React from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileClock,
  FilePlus2,
  Layers,
  LayoutTemplate,
  ListChecks,
  PenLine,
  ScanText,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Logo } from '@/components/Logo';
import { HeroScene } from './HeroScene';
import { cn } from '@/lib/utils';

/** Fade-and-rise when a block scrolls into view (skipped for reduced motion). */
function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, delay, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {children}
    </motion.div>
  );
}

function Eyebrow({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={cn('font-mono text-xs font-semibold uppercase tracking-[0.16em]', dark ? 'text-brand-300' : 'text-brand-700')}>
      {children}
    </p>
  );
}

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#roles', label: 'Who uses it' },
  { href: '#ml', label: 'Under the hood' },
];

export function LandingPage() {
  return (
    <div className="overflow-x-clip bg-white">
      <SiteHeader />
      <Hero />
      <BeforeAfter />
      <HowItWorks />
      <Features />
      <Roles />
      <UnderTheHood />
      <FinalCta />
      <SiteFooter />
    </div>
  );
}

/* ================================ Header ================================ */

function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="ACCREDORA home">
          <Logo />
        </Link>
        <nav aria-label="Home page sections" className="ml-6 hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900">
              {n.label}
            </a>
          ))}
        </nav>
        <Link
          href="/dashboard"
          className="btn-primary ml-auto inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold"
        >
          Open the app <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </header>
  );
}

/* ================================= Hero ================================= */

function Hero() {
  const reduce = useReducedMotion();
  return (
    <section className="relative isolate">
      {/* graph-paper background that fades out */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgb(98_87_217/0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgb(98_87_217/0.07)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_80%_70%_at_50%_0%,#000_40%,transparent_100%)]"
      />
      <div aria-hidden className="absolute -top-40 right-[-10%] -z-10 h-[520px] w-[620px] rounded-full bg-brand-200/40 blur-3xl" />

      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-24 lg:pt-20">
        <div>
          <motion.p
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white px-3 py-1 text-xs font-semibold text-brand-800 shadow-card"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            For NAAC evidence at Don Bosco College, Mampetta
          </motion.p>

          <motion.h1
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08, duration: 0.6 }}
            className="mt-5 font-display text-[2.6rem] font-bold leading-[1.05] tracking-tight text-slate-950 sm:text-6xl"
          >
            From event files to a{' '}
            <span className="relative whitespace-nowrap text-brand-700">
              verified report
              <svg viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full" aria-hidden>
                <motion.path
                  d="M3 9 C 60 3, 140 3, 297 7"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.35"
                  strokeWidth="5"
                  strokeLinecap="round"
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ delay: 0.7, duration: 0.8, ease: 'easeInOut' }}
                />
              </svg>
            </span>
            .
          </motion.h1>

          <motion.p
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, duration: 0.6 }}
            className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600"
          >
            Staff drop in the poster, circular and photos of an event. ACCREDORA writes the report on the college letterhead,
            checks it, and sends it to the IQAC — so every activity has clean evidence filed under the right NAAC criterion.
          </motion.p>

          <motion.div
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.24, duration: 0.6 }}
            className="mt-8 flex flex-wrap gap-3"
          >
            <Link
              href="/dashboard"
              className="btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-3 text-base font-semibold"
            >
              Open ACCREDORA <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <a
              href="#how"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-800 hover:bg-slate-50"
            >
              See how it works
            </a>
          </motion.div>

          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">
            {['PDF & Word export', 'English + Malayalam OCR', 'Works without the AI service too'].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>

        <HeroScene />
      </div>
    </section>
  );
}

/* ============================= Before / after ============================= */

const CHANGES = [
  {
    before: 'Every department types reports in its own Word format.',
    after: 'Every report comes out on the same letterhead template.',
  },
  {
    before: 'The IQAC chases missing dates, objectives and outcomes.',
    after: 'Checks run before a report ever reaches a reviewer.',
  },
  {
    before: 'Evidence sits in WhatsApp chats and personal drives.',
    after: 'Verified reports are filed under their NAAC criteria.',
  },
];

function BeforeAfter() {
  return (
    <section className="border-y border-slate-200 bg-slate-50">
      <div className="mx-auto grid max-w-6xl gap-px overflow-hidden px-4 py-12 sm:px-6 md:grid-cols-3 md:gap-8">
        {CHANGES.map((c, i) => (
          <Reveal key={c.after} delay={i * 0.08} className="py-3">
            <p className="text-sm text-slate-500 line-through decoration-slate-400/70">{c.before}</p>
            <p className="mt-2 flex gap-2 font-medium text-slate-800">
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              {c.after}
            </p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ============================== How it works ============================== */

const STEPS = [
  { icon: FilePlus2, who: 'Staff', title: 'Drop in the event files', text: 'Poster, circular, attendance sheet and photos — PDF, Word, Excel or images.' },
  { icon: Sparkles, who: 'ACCREDORA', title: 'The report writes itself', text: 'Title, date, venue, objectives, description and outcomes, each with the file it came from.' },
  { icon: ListChecks, who: 'ACCREDORA', title: 'Checked before review', text: 'Missing sections, missing dates and duplicate reports are stopped at the door.' },
  { icon: ClipboardCheck, who: 'Reviewer', title: 'Edit, verify or return', text: 'The reviewer reads a short summary, fixes anything in place and verifies it.' },
];

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-16">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Reveal className="max-w-2xl">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Four steps from the event to the evidence file.
          </h2>
        </Reveal>

        <ol className="relative mt-14 grid gap-10 md:grid-cols-4 md:gap-6">
          <div aria-hidden className="absolute left-0 right-0 top-6 hidden h-px bg-gradient-to-r from-brand-200 via-brand-300 to-emerald-300 md:block" />
          {STEPS.map((s, i) => (
            <Reveal key={s.title} delay={i * 0.1} className="relative">
              <li className="list-none">
                <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-200 bg-white shadow-card">
                  <s.icon className="h-5 w-5 text-brand-600" aria-hidden />
                  <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                    {i + 1}
                  </span>
                </span>
                <p className="mt-5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{s.who}</p>
                <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.text}</p>
              </li>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ================================ Features ================================ */

function Tile({ className, children, delay = 0 }: { className?: string; children: React.ReactNode; delay?: number }) {
  return (
    <Reveal delay={delay} className={cn('flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-card', className)}>
      {children}
    </Reveal>
  );
}

function TileText({ icon: Icon, title, text }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string }) {
  return (
    <div className="mt-auto pt-6">
      <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900">
        <Icon className="h-5 w-5 text-brand-600" aria-hidden /> {title}
      </h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
    </div>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-16 bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Reveal className="max-w-2xl">
          <Eyebrow>Features</Eyebrow>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Everything a NAAC report needs. Nothing it doesn’t.
          </h2>
        </Reveal>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {/* Draft */}
          <Tile className="md:col-span-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 font-serif text-sm">
              <p className="font-bold text-slate-900">Objectives:</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-slate-700">
                <li>
                  To create awareness about voluntary blood donation among students.{' '}
                  <SourceChip>circular.pdf</SourceChip>
                </li>
                <li>
                  To collect blood for the district blood bank. <SourceChip>poster.jpg</SourceChip>
                </li>
              </ol>
              <p className="mt-3 font-bold text-slate-900">Outcomes:</p>
              <p className="text-slate-700">
                – 86 students and staff took part. <SourceChip>attendance.xlsx</SourceChip>
              </p>
            </div>
            <TileText
              icon={Sparkles}
              title="Writes the first draft"
              text="The draft draws on your files and can include source references. Review every section and verify the facts before using it."
            />
          </Tile>

          {/* OCR */}
          <Tile delay={0.05}>
            <div className="relative h-32 overflow-hidden rounded-2xl bg-gradient-to-br from-amber-100 via-rose-100 to-brand-100 p-4">
              <p className="font-display text-lg font-extrabold leading-tight text-rose-900">
                BLOOD
                <br />
                DONATION
              </p>
              <p className="mt-1 text-xs font-semibold text-rose-800">രക്തദാനം · 14 Aug</p>
              <div className="animate-scan absolute inset-x-0 h-8 bg-gradient-to-b from-transparent via-brand-500/30 to-transparent" />
            </div>
            <TileText icon={ScanText} title="Reads posters and scans" text="Text in photos and scanned pages is read with OCR, in English and Malayalam." />
          </Tile>

          {/* Checks */}
          <Tile delay={0.05}>
            <ul className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm">
              {[
                ['Report has a title', true],
                ['Date of the event', true],
                ['Outcomes · 1 item', false],
              ].map(([label, ok]) => (
                <li key={String(label)} className="flex items-center gap-2 text-slate-700">
                  {ok ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Passed" />
                  ) : (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-red-100 text-[10px] font-bold text-red-700" aria-label="Must fix">
                      !
                    </span>
                  )}
                  {label}
                </li>
              ))}
            </ul>
            <TileText icon={ListChecks} title="Checked before review" text="Red items must be fixed before the report can be sent. Reviewers only see complete reports." />
          </Tile>

          {/* Duplicates */}
          <Tile delay={0.1}>
            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">Similar to an earlier report</span>
                <span className="font-mono font-semibold text-red-700">94%</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-slate-200">
                <div className="h-2 w-[94%] rounded-full bg-red-500" />
              </div>
              <p className="mt-2 text-xs text-slate-500">Blocked: sent on 2 Aug by the same department.</p>
            </div>
            <TileText icon={Copy} title="Stops duplicates" text="The same report sent twice — even re-saved or re-scanned — is caught by text and image fingerprints." />
          </Tile>

          {/* Letterhead */}
          <Tile delay={0.15}>
            <div className="rounded-2xl bg-slate-50 p-4 text-center font-serif">
              <p className="text-sm font-bold tracking-wide text-slate-900">DON BOSCO COLLEGE</p>
              <p className="text-[10px] text-slate-500">MAMPETTA, MUKKOM, CALICUT 673 602</p>
              <div className="mx-auto mt-2 h-0.5 w-full bg-red-700" />
              <p className="mt-2 text-[11px] font-bold underline">REPORT OF THE EVENT</p>
            </div>
            <TileText icon={LayoutTemplate} title="Your letterhead, your rules" text="The IQAC admin edits the letterhead, logo, footer, headings and fields — no code needed." />
          </Tile>

          {/* Review */}
          <Tile className="md:col-span-2" delay={0.05}>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 font-serif text-sm text-slate-700">
                <p className="font-bold text-slate-900">Description</p>
                <p className="mt-1">
                  The Red Ribbon Club organised a blood donation camp on{' '}
                  <span className="rounded border border-dashed border-amber-400 bg-amber-50 px-1">14 August 2026</span> in the college
                  auditorium…
                </p>
              </div>
              <div className="flex flex-row gap-2 sm:flex-col">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1 font-mono text-xs font-semibold text-white">
                  v1 → v2
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Verified
                </span>
              </div>
            </div>
            <TileText
              icon={PenLine}
              title="Reviewers edit in place"
              text="No sending files back and forth for a wrong date. The reviewer corrects it, saves a new version and downloads the final PDF or Word file."
            />
          </Tile>

          {/* Criteria */}
          <Tile delay={0.1}>
            <div className="flex flex-wrap gap-2 rounded-2xl bg-slate-50 p-4">
              {['1.2 Value-added courses', '3.4 Extension', '5.1 Student support', '7.1 Values'].map((c) => (
                <span key={c} className="rounded-full border border-brand-200 bg-white px-2.5 py-1 text-xs font-medium text-brand-800">
                  {c}
                </span>
              ))}
            </div>
            <TileText icon={Layers} title="Filed under NAAC criteria" text="Each report’s text is matched against every criterion’s description to suggest where it belongs. The library is searchable by criterion." />
          </Tile>
        </div>
      </div>
    </section>
  );
}

function SourceChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="ml-1 whitespace-nowrap rounded bg-brand-50 px-1.5 py-0.5 align-middle font-sans text-[10px] font-semibold text-brand-700">
      {children}
    </span>
  );
}

/* ================================= Roles ================================= */

const ROLES = [
  {
    as: 'staff',
    icon: PenLine,
    name: 'Staff',
    line: 'Teachers and club coordinators who run events.',
    can: ['Create a report from event files', 'Upload a finished report', 'Track status and reviewer notes'],
  },
  {
    as: 'reviewer',
    icon: ClipboardCheck,
    name: 'Reviewer',
    line: 'IQAC members who check the evidence.',
    can: ['See a summary before opening the file', 'Edit the report and save a version', 'Verify, or return with a note'],
  },
  {
    as: 'admin',
    icon: ShieldCheck,
    name: 'IQAC Admin',
    line: 'The IQAC coordinator who sets things up.',
    can: ['Everything a reviewer can do', 'Edit report templates and letterhead', 'Keep the NAAC criteria list up to date'],
  },
];

function Roles() {
  return (
    <section id="roles" className="scroll-mt-16">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <Eyebrow>Who uses it</Eyebrow>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Three roles. Each sees only what they need.
            </h2>
          </div>
          <p className="max-w-sm text-sm text-slate-500">The demo has one person for each role — open it as any of them.</p>
        </Reveal>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {ROLES.map((r, i) => (
            <Reveal key={r.as} delay={i * 0.08} className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-card">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50">
                <r.icon className="h-5 w-5 text-brand-600" aria-hidden />
              </span>
              <h3 className="mt-4 font-display text-xl font-semibold text-slate-900">{r.name}</h3>
              <p className="mt-1 text-sm text-slate-500">{r.line}</p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                {r.can.map((c) => (
                  <li key={c} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                    {c}
                  </li>
                ))}
              </ul>
              <Link
                href={`/dashboard?as=${r.as}`}
                className="group mt-auto inline-flex items-center gap-1 pt-6 text-sm font-semibold text-brand-700 hover:text-brand-800"
              >
                Try it as {r.name}
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============================= Under the hood ============================= */

const ML_GROUPS = [
  {
    title: 'Reading documents',
    items: [
      ['OCR (Tesseract)', 'Text from posters, photos and scans — English and Malayalam.'],
      ['Named-entity rules', 'Finds dates, venues, departments and people.'],
      ['TextRank + RAKE', 'Picks the key sentences and keywords.'],
    ],
  },
  {
    title: 'Classifying',
    items: [
      ['TF-IDF + cosine similarity', 'Turns text into numbers, and matches reports to NAAC criteria.'],
      ['Naive Bayes · Logistic Regression', 'Two classic text classifiers for the report type.'],
      ['Linear SVM · k-Nearest Neighbours', 'Two more, so their answers can be compared.'],
    ],
  },
  {
    title: 'Quality checks',
    items: [
      ['SHA-256 + MinHash', 'Exact copies and near-copies of earlier reports.'],
      ['dHash', 'The same photo or scan, even resized.'],
      ['Isolation Forest', 'Flags reports that look unusual compared to the rest.'],
    ],
  },
  {
    title: 'Writing',
    items: [
      ['Gemini (structured JSON)', 'Writes the sections, told to use only facts from the files.'],
      ['Local fallback', 'Without the AI service, the draft is built from the methods on the left.'],
      ['Server-side validation', 'Every AI answer is checked before it reaches the page.'],
    ],
  },
];

function UnderTheHood() {
  return (
    <section id="ml" className="relative scroll-mt-16 overflow-hidden bg-slate-950 text-white">
      <div aria-hidden className="absolute -left-40 top-0 h-[420px] w-[520px] rounded-full bg-brand-600/25 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <Reveal className="max-w-2xl">
          <Eyebrow dark>Under the hood</Eyebrow>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">More than one API call.</h2>
          <p className="mt-4 text-slate-300">
            The classifiers, keyword extraction, duplicate detection and anomaly detection are written from scratch in TypeScript and
            run on ACCREDORA’s own server. When configured, Gemini can draft text, read uploaded images and support semantic search. Local fallbacks remain available without it.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          {ML_GROUPS.map((g, i) => (
            <Reveal key={g.title} delay={i * 0.06} className="bg-slate-950/90 p-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-brand-300">{g.title}</p>
              <ul className="mt-4 space-y-4">
                {g.items.map(([name, text]) => (
                  <li key={name}>
                    <p className="font-semibold text-white">{name}</p>
                    <p className="mt-0.5 text-sm text-slate-400">{text}</p>
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ================================ CTA + footer ================================ */

function FinalCta() {
  return (
    <section className="bg-white">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <Reveal className="relative overflow-hidden rounded-[2rem] bg-brand-600 px-6 py-14 text-center text-white shadow-brand sm:px-12">
          <div aria-hidden className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" />
          <div aria-hidden className="absolute -bottom-24 -left-10 h-64 w-64 rounded-full bg-white/5" />
          <h2 className="relative font-display text-3xl font-bold tracking-tight sm:text-4xl">Your next event report, done before tea.</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-brand-100">
            Open the demo, pick a role, and send a report through the whole journey — from files to verified.
          </p>
          <div className="relative mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/create?as=staff"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-brand-700 shadow-lift hover:bg-brand-50"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden /> Create a report
            </Link>
            <Link
              href="/review?as=reviewer"
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-5 py-3 font-semibold text-white hover:bg-white/10"
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden /> Review reports
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const APP_LINKS = [
  { href: '/dashboard', label: 'Dashboard', icon: FileClock },
  { href: '/create', label: 'Create a report', icon: FilePlus2 },
  { href: '/upload', label: 'Upload a report', icon: Upload },
  { href: '/library', label: 'Report library', icon: Layers },
];

function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm text-slate-500">
            An AI-assisted NAAC evidence and report system, built as a BCA final year project at Don Bosco College, Mampetta,
            Kozhikode.
          </p>
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900">The app</p>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            {APP_LINKS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="inline-flex items-center gap-2 hover:text-brand-700">
                  <Icon className="h-4 w-4 text-slate-400" aria-hidden /> {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900">On this page</p>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="hover:text-brand-700">
                  {n.label}
                </a>
              </li>
            ))}
            <li>
              <Link href="/help" className="hover:text-brand-700">
                Help &amp; FAQ
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-200">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-slate-400 sm:px-6">
          Demo mode keeps data in your browser tab only. NAAC criteria shown are placeholders until the IQAC adds the official list.
        </p>
      </div>
    </footer>
  );
}
