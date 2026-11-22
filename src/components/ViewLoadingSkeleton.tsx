import React from "react";

interface ViewLoadingSkeletonProps {
  title?: string;
}

export const ViewLoadingSkeleton: React.FC<ViewLoadingSkeletonProps> = ({
  title = "Memuat Modul..."
}) => {
  return (
    <div className="flex-1 p-4 md:p-8 space-y-6 animate-pulse max-w-7xl mx-auto w-full" aria-busy="true" aria-label={title}>
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-6 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800">
        <div className="space-y-2.5">
          <div className="h-6 w-52 bg-[#ecf0f2] dark:bg-slate-800 rounded-lg" />
          <div className="h-4 w-72 bg-[#f1f5f7] dark:bg-slate-800/60 rounded" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-10 w-28 bg-[#ecf0f2] dark:bg-slate-800 rounded-xl" />
          <div className="h-10 w-32 bg-teal-600/15 dark:bg-teal-500/20 rounded-xl" />
        </div>
      </div>

      {/* Grid Cards Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="p-5 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 space-y-3"
          >
            <div className="flex justify-between items-start">
              <div className="w-10 h-10 rounded-xl bg-[#ecf0f2] dark:bg-slate-800" />
              <div className="w-12 h-5 rounded-full bg-[#f1f5f7] dark:bg-slate-800/60" />
            </div>
            <div className="h-7 w-20 bg-[#ecf0f2] dark:bg-slate-800 rounded" />
            <div className="h-4 w-32 bg-[#f1f5f7] dark:bg-slate-800/60 rounded" />
          </div>
        ))}
      </div>

      {/* Workspace Panel Skeleton */}
      <div className="p-6 md:p-8 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 space-y-4">
        <div className="flex justify-between items-center pb-4 border-b border-[#d8e1e6] dark:border-slate-800">
          <div className="h-5 w-40 bg-[#ecf0f2] dark:bg-slate-800 rounded" />
          <div className="h-8 w-24 bg-[#f1f5f7] dark:bg-slate-800/60 rounded-lg" />
        </div>
        <div className="space-y-3 pt-2">
          <div className="h-4 w-full bg-[#f1f5f7] dark:bg-slate-800/60 rounded" />
          <div className="h-4 w-5/6 bg-[#f1f5f7] dark:bg-slate-800/60 rounded" />
          <div className="h-4 w-4/6 bg-[#f1f5f7] dark:bg-slate-800/60 rounded" />
        </div>
        <div className="h-44 w-full bg-[#f7f9fa] dark:bg-slate-900/50 rounded-xl border border-dashed border-[#d8e1e6] dark:border-slate-800 flex items-center justify-center">
          <span className="text-xs text-[#51636c] dark:text-slate-400 font-medium">
            {title}
          </span>
        </div>
      </div>
    </div>
  );
};
export default ViewLoadingSkeleton;
