import React, { useState, useEffect } from "react";
import { Sparkles, CheckCircle2, Loader2, Clock } from "lucide-react";

export interface StepItem {
  id: string;
  title: string;
  desc: string;
}

interface AiProgressStepperProps {
  steps?: StepItem[];
  currentStepIndex?: number;
  overallProgress?: string; // Optional custom progress text
  estimatedSeconds?: number;
}

const DEFAULT_STEPS: StepItem[] = [
  {
    id: "step-1",
    title: "Menganalisis Capaian Pembelajaran & Karakteristik",
    desc: "Mengekstrak elemen CP, fase, tingkat kesiapan siswa, dan alokasi JP kalender."
  },
  {
    id: "step-2",
    title: "Sintesis Pedagogi Deep Learning 3 Dimensi",
    desc: "Merancang pengalaman belajar Mindful (memahami), Meaningful (bermakna), & Joyful (menggembirakan)."
  },
  {
    id: "step-3",
    title: "Menyusun Skenario & Diferensiasi Pembelajaran",
    desc: "Memetakan diferensiasi konten, proses, produk, serta rancangan LKPD interaktif."
  },
  {
    id: "step-4",
    title: "Memformat Dokumen Standar Resmi & Pengesahan",
    desc: "Menyusun tata letak ISO/Kemdikbudristek, matriks asesmen, dan lembar tanda tangan."
  }
];

export const AiProgressStepper: React.FC<AiProgressStepperProps> = ({
  steps = DEFAULT_STEPS,
  overallProgress,
  estimatedSeconds = 25
}) => {
  const [activeStep, setActiveStep] = useState(0);
  const [secondsElapsed, setSecondsElapsed] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Automatic step simulation if no explicit currentStepIndex is passed
  useEffect(() => {
    const stepDuration = Math.max(3, Math.floor(estimatedSeconds / steps.length));
    const stepIndex = Math.min(steps.length - 1, Math.floor(secondsElapsed / stepDuration));
    setActiveStep(stepIndex);
  }, [secondsElapsed, estimatedSeconds, steps.length]);

  const percentage = Math.min(95, Math.round(((secondsElapsed + 1) / estimatedSeconds) * 100));

  return (
    <div className="w-full p-5 sm:p-7 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 shadow-sm space-y-5 transition-colors">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#d8e1e6] dark:border-slate-800">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-[#0d7480] dark:bg-teal-600 flex items-center justify-center text-white shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-sm sm:text-base text-[#1f3038] dark:text-white font-display flex items-center gap-2">
              <span>{overallProgress || "Asisten AI Sedang Menyusun Dokumen..."}</span>
            </h4>
            <p className="text-[11px] text-[#51636c] dark:text-slate-400">
              Kurikulum Merdeka &bull; Pendekatan Deep Learning
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-auto font-mono text-xs tabular-nums">
          <div className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#ecf0f2] dark:bg-slate-800 text-[#1f3038] dark:text-slate-300 border border-[#d8e1e6] dark:border-slate-700">
            <Clock className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
            <span>{secondsElapsed}d</span>
          </div>
          <span className="font-bold text-[#0d7480] dark:text-teal-400 font-mono">
            {percentage}%
          </span>
        </div>
      </div>

      {/* Progress Bar (GPU-accelerated scaleX per emil-design-eng) */}
      <div className="w-full bg-[#ecf0f2] dark:bg-slate-800 rounded-full h-2 overflow-hidden relative">
        <div
          className="h-full w-full bg-[#0d7480] dark:bg-teal-500 origin-left transition-transform duration-300 ease-out rounded-full"
          style={{ transform: `scaleX(${Math.max(0.02, percentage / 100)})` }}
        />
      </div>

      {/* Stepper Timeline List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        {steps.map((step, idx) => {
          const isDone = idx < activeStep;
          const isCurrent = idx === activeStep;
          const isPending = idx > activeStep;

          return (
            <div
              key={step.id}
              className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between ${
                isCurrent
                  ? "bg-teal-50/70 dark:bg-teal-950/30 border-[#0d7480] dark:border-teal-500"
                  : isDone
                  ? "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-500/30 opacity-90"
                  : "bg-[#f7f9fa] dark:bg-slate-900/40 border-[#d8e1e6] dark:border-slate-800 opacity-60"
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                    isCurrent
                      ? "bg-teal-100 dark:bg-teal-900/60 text-[#0d7480] dark:text-teal-200"
                      : isDone
                      ? "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200"
                      : "bg-[#ecf0f2] dark:bg-slate-800 text-[#51636c] dark:text-slate-400"
                  }`}>
                    Tahap {idx + 1}
                  </span>

                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : isCurrent ? (
                    <Loader2 className="w-4 h-4 text-[#0d7480] dark:text-teal-400 animate-spin shrink-0" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                  )}
                </div>

                <h5 className="font-bold text-xs text-[#1f3038] dark:text-white leading-snug">
                  {step.title}
                </h5>
                <p className="text-[11px] text-[#51636c] dark:text-slate-400 leading-relaxed">
                  {step.desc}
                </p>
              </div>

              <div className="mt-2 text-[10px] font-mono font-semibold">
                {isDone && <span className="text-emerald-600 dark:text-emerald-400">✓ Selesai</span>}
                {isCurrent && <span className="text-[#0d7480] dark:text-teal-400">Sedang disusun...</span>}
                {isPending && <span className="text-slate-400 dark:text-slate-600">Menunggu antrean...</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
export default AiProgressStepper;
