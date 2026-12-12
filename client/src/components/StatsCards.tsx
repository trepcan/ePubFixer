import React from 'react';
import { ProcessStats } from '../../../shared/types';

interface StatsCardsProps {
  stats: ProcessStats;
}

export const StatsCards: React.FC<StatsCardsProps> = ({ stats }) => {
  const skipped = stats.atlananManuel + stats.atlananOneri + stats.degisiklikYok;
  const failed = stats.bulunamadi + stats.parseHatasi;

  const cards = [
    {
      label: 'Toplam Madde',
      value: stats.toplam,
      className:
        'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100',
    },
    {
      label: 'Düzeltilen',
      value: stats.duzeltilen,
      className:
        'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300',
    },
    {
      label: 'Atlanan',
      value: skipped,
      className:
        'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300',
    },
    {
      label: 'Bulunamayan + Parse',
      value: failed,
      className:
        'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((c) => (
        <div
          key={c.label}
          className={`rounded-2xl border p-5 shadow-sm ${c.className}`}
        >
          <p className="text-xs font-medium uppercase tracking-wider opacity-80">
            {c.label}
          </p>
          <p className="text-3xl font-bold mt-2">{c.value}</p>
        </div>
      ))}
    </div>
  );
};
