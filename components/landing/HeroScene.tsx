'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, FileImage, FileSpreadsheet, FileText } from 'lucide-react';

/**
 * The hero picture: event files fly in, the report writes itself on the college
 * letterhead, the checks pass and the IQAC stamp lands. Plays once.
 */
export function HeroScene() {
  const reduce = useReducedMotion();
  const from = <T extends object>(initial: T) => (reduce ? false : initial);

  const files = [
    { icon: FileImage, name: 'poster.jpg', note: 'OCR · 212 words' },
    { icon: FileText, name: 'circular.pdf', note: 'text · 148 words' },
    { icon: FileSpreadsheet, name: 'attendance.xlsx', note: '86 rows' },
  ];
  const checks = ['Title found', 'Date: 14 Aug 2026', 'Objectives · 3 items', 'Not a duplicate'];

  // Widths of the "written" lines, so the paper looks like real paragraphs.
  const objectives = [86, 72, 80];
  const description = [100, 97, 100, 94, 100, 61];
  const outcomes = [78, 88];

  const lineDelay = (n: number) => 0.95 + n * 0.075;

  return (
    <div className="relative mx-auto aspect-[5/5.6] w-full max-w-[520px] select-none" aria-hidden>
      {/* soft glow */}
      <div className="absolute inset-[8%] rounded-full bg-brand-400/25 blur-3xl" />

      {/* The report paper */}
      <motion.div
        initial={from({ opacity: 0, y: 24, rotate: -4 })}
        animate={{ opacity: 1, y: 0, rotate: -1.5 }}
        transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}
        className="absolute left-[18%] right-[3%] top-[4%] bottom-[6%] rounded-[6px] bg-white px-[7%] pt-[6%] font-serif text-slate-900 shadow-[0_30px_60px_-20px_rgb(21_26_45/0.35),0_0_0_1px_rgb(21_26_45/0.06)]"
      >
        <div className="text-center">
          <p className="text-[clamp(10px,2.4vw,15px)] font-bold tracking-[0.06em]">DON BOSCO COLLEGE</p>
          <p className="mt-0.5 text-[clamp(5px,1.05vw,7.5px)] leading-tight text-slate-600">
            MAMPETTA, MUKKOM, CALICUT 673 602
            <br />
            ACCREDITED BY NAAC WITH B++
          </p>
        </div>
        <motion.div
          initial={from({ scaleX: 0 })}
          animate={{ scaleX: 1 }}
          transition={{ delay: 0.55, duration: 0.5 }}
          className="mt-[3%] h-[2px] origin-left bg-red-700"
        />
        <p className="mt-[5%] text-center text-[clamp(6px,1.3vw,9px)] font-bold underline underline-offset-2">REPORT OF THE EVENT</p>
        <motion.p
          initial={from({ opacity: 0 })}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.85 }}
          className="mt-[2%] text-center text-[clamp(8px,1.8vw,12px)] font-bold"
        >
          Blood Donation Camp 2026
        </motion.p>

        <PaperLabel>Objectives:</PaperLabel>
        {objectives.map((w, i) => (
          <div key={`o${i}`} className="mt-[1.6%] flex items-center gap-1.5">
            <span className="w-2 text-[clamp(5px,1vw,7px)] text-slate-500">{i + 1}.</span>
            <Bar width={w} delay={lineDelay(i)} reduce={!!reduce} />
          </div>
        ))}

        <PaperLabel>Description</PaperLabel>
        {description.map((w, i) => (
          <div key={`d${i}`} className="mt-[1.6%]">
            <Bar width={w} delay={lineDelay(objectives.length + i)} reduce={!!reduce} />
          </div>
        ))}

        <PaperLabel>Outcomes:</PaperLabel>
        {outcomes.map((w, i) => (
          <div key={`u${i}`} className="mt-[1.6%] flex items-center gap-1.5">
            <span className="w-2 text-[clamp(5px,1vw,7px)] text-slate-500">–</span>
            <Bar width={w} delay={lineDelay(objectives.length + description.length + i)} reduce={!!reduce} />
          </div>
        ))}

        <div className="absolute inset-x-[7%] bottom-[4%] border-t border-slate-200 pt-[2%]">
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-1">
                <div className="h-[3px] w-4/5 rounded-full bg-slate-200" />
                <div className="h-[3px] w-3/5 rounded-full bg-slate-200" />
              </div>
            ))}
          </div>
        </div>

        {/* IQAC stamp */}
        <motion.div
          initial={from({ opacity: 0, scale: 1.8, rotate: -4 })}
          animate={{ opacity: 1, scale: 1, rotate: -12 }}
          transition={{ delay: 3.1, type: 'spring', stiffness: 380, damping: 18 }}
          className="absolute right-[6%] top-[30%] rounded-md border-[2.5px] border-emerald-600 px-2.5 py-1 text-center font-sans text-emerald-700"
        >
          <p className="text-[clamp(9px,1.9vw,13px)] font-extrabold tracking-[0.14em]">VERIFIED</p>
          <p className="text-[clamp(5px,1vw,7px)] font-semibold tracking-[0.18em]">IQAC · DBC</p>
        </motion.div>
      </motion.div>

      {/* Source files */}
      <div className="absolute left-0 top-[36%] w-[40%] space-y-2 font-sans">
        {files.map((f, i) => (
          <motion.div
            key={f.name}
            initial={from({ opacity: 0, x: -28 })}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 + i * 0.14, duration: 0.45, ease: 'easeOut' }}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 shadow-lift backdrop-blur"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50">
              <f.icon className="h-3.5 w-3.5 text-brand-600" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-semibold text-slate-800 sm:text-xs">{f.name}</span>
              <span className="block truncate text-[10px] text-slate-500">{f.note}</span>
            </span>
          </motion.div>
        ))}
      </div>

      {/* Checks */}
      <motion.div
        initial={from({ opacity: 0, y: 16 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 2.15, duration: 0.45 }}
        className="absolute bottom-0 left-[2%] w-[50%] rounded-xl border border-slate-200 bg-white/95 p-3 font-sans shadow-lift backdrop-blur"
      >
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Basic checks</p>
        <ul className="mt-1.5 space-y-1">
          {checks.map((c, i) => (
            <motion.li
              key={c}
              initial={from({ opacity: 0, x: -6 })}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 2.35 + i * 0.16 }}
              className="flex items-center gap-1.5 text-[11px] text-slate-700 sm:text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              {c}
            </motion.li>
          ))}
        </ul>
      </motion.div>
    </div>
  );
}

function PaperLabel({ children }: { children: React.ReactNode }) {
  return <p className="mt-[4%] text-[clamp(6px,1.25vw,8.5px)] font-bold">{children}</p>;
}

function Bar({ width, delay, reduce }: { width: number; delay: number; reduce: boolean }) {
  return (
    <motion.div
      initial={reduce ? false : { width: 0 }}
      animate={{ width: `${width}%` }}
      transition={{ delay, duration: 0.35, ease: 'easeOut' }}
      className="h-[4px] rounded-full bg-slate-300/80"
    />
  );
}
