import React from "react";
import { Download, ExternalLink, ArrowRight, BookOpenCheck } from "lucide-react";

export const DownloadPerangkatAjarView: React.FC = () => {
  const targetUrl = "https://www.yefriharyanto.id/2025/10/perangkat-ajar-deep-learning-.html";

  const handleOpenLink = () => {
    window.open(targetUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#131824] rounded-2xl p-6 md:p-7 border border-[#d8e1e6] dark:border-slate-800 shadow-xs">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center space-x-2 bg-teal-50 dark:bg-teal-950/50 text-[#0d7480] dark:text-teal-300 border border-teal-200/80 dark:border-teal-800 font-semibold px-3 py-1 rounded-full text-xs">
            <BookOpenCheck className="w-4 h-4" />
            <span>Perangkat Ajar Deep Learning Kurikulum Merdeka</span>
          </div>

          <h2 className="text-2xl md:text-3xl font-display font-bold tracking-tight text-[#1f3038] dark:text-white">
            Download Perangkat Ajar
          </h2>

          <p className="text-[#51636c] dark:text-slate-400 text-sm md:text-base leading-relaxed">
            Unduh berkas Perangkat Ajar Deep Learning Kurikulum Merdeka untuk semua jenjang dan mata pelajaran melalui portal referensi Yefri Haryanto di bawah ini.
          </p>

          <div className="pt-1 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleOpenLink}
              className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold px-5 py-3 rounded-xl shadow-xs transition-colors flex items-center space-x-2.5 text-sm cursor-pointer min-h-[44px]"
            >
              <Download className="w-4 h-4" />
              <span>Unduh Perangkat Ajar Deep Learning</span>
              <ExternalLink className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Embedded Web Preview */}
      <div className="bg-white dark:bg-[#131824] rounded-2xl border border-[#d8e1e6] dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-3.5 bg-[#f7f9fa] dark:bg-slate-900 border-b border-[#d8e1e6] dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <span className="text-xs font-mono text-[#51636c] dark:text-slate-400 truncate max-w-xs md:max-w-md">
              {targetUrl}
            </span>
          </div>
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-[#0d7480] dark:text-teal-400 hover:underline flex items-center gap-1 shrink-0"
          >
            <span>Buka di Tab Baru</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="relative w-full h-[650px] bg-[#f7f9fa] dark:bg-slate-900 flex flex-col items-center justify-center p-2">
          <iframe
            src={targetUrl}
            title="Download Perangkat Ajar Deep Learning"
            className="w-full h-full border-0 rounded-b-xl bg-white"
            sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
          />
        </div>
      </div>
    </div>
  );
};
