import React from 'react';
import { ArrowRight } from 'lucide-react';

interface DiffCellProps {
  oldText: string;
  newText: string;
}

export const DiffCell: React.FC<DiffCellProps> = ({ oldText, newText }) => {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono leading-relaxed">
      <span className="rounded bg-rose-50 dark:bg-rose-950/50 px-1.5 py-0.5 text-rose-700 dark:text-rose-300 line-through break-all">
        {oldText}
      </span>
      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      <span className="rounded bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300 break-all">
        {newText}
      </span>
    </div>
  );
};
