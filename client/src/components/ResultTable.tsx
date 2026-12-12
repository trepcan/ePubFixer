import React, { useMemo, useState } from 'react';
import { ProcessResultItem } from '../../../shared/types';
import { DiffCell } from './DiffCell';

interface ResultTableProps {
  items: ProcessResultItem[];
}

type TabKey = 'all' | 'fixed' | 'skipped' | 'notfound';

export const ResultTable: React.FC<ResultTableProps> = ({ items }) => {
  const [tab, setTab] = useState<TabKey>('all');

  const filtered = useMemo(() => {
    switch (tab) {
      case 'fixed':
        return items.filter((i) => i.durum === 'Düzeltilen');
      case 'skipped':
        return items.filter((i) => i.durum.startsWith('Atlandı'));
      case 'notfound':
        return items.filter(
          (i) => i.durum === 'Bulunamadı' || i.durum === 'Atlandı - Parse Hatası'
        );
      default:
        return items;
    }
  }, [items, tab]);

  const statusBadge = (durum: ProcessResultItem['durum']) => {
    if (durum === 'Düzeltilen') {
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
    }
    if (durum === 'Bulunamadı' || durum === 'Atlandı - Parse Hatası') {
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300';
    }
    return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
  };

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'all', label: 'Tümü' },
    { key: 'fixed', label: 'Düzeltilenler' },
    { key: 'skipped', label: 'Atlananlar' },
    { key: 'notfound', label: 'Bulunamayanlar' },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          İşlem Sonuçları
        </h3>
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-medium">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                tab === t.key
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">Hata Türü</th>
              <th className="px-4 py-3 font-medium">Dosya</th>
              <th className="px-4 py-3 font-medium">Eski → Yeni</th>
              <th className="px-4 py-3 font-medium">Durum</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-slate-400 dark:text-slate-500"
                >
                  Bu sekmede gösterilecek madde yok.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {item.id}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {item.hataTuru}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {item.dosyaAdi}
                  </td>
                  <td className="px-4 py-3 min-w-[260px]">
                    <DiffCell
                      oldText={item.mevcutHali}
                      newText={item.onerilenDuzeltme}
                    />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadge(
                        item.durum
                      )}`}
                    >
                      {item.durum}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
