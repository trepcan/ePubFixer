import type { ProcessResultItem } from '../../../shared/types';

const filenameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function getUnfixedItems(
  items: ProcessResultItem[]
): ProcessResultItem[] {
  return items.filter((item) => item.durum !== 'Düzeltilen');
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim() || '—';
}

export function buildUnfixedChecklist(items: ProcessResultItem[]): string {
  const unfixedItems = getUnfixedItems(items);
  const groupedItems = new Map<string, ProcessResultItem[]>();
  for (const item of unfixedItems) {
    const group = groupedItems.get(item.dosyaAdi) ?? [];
    group.push(item);
    groupedItems.set(item.dosyaAdi, group);
  }

  const lines = [
    '# Düzeltilmeyenler Kontrol Listesi',
    '',
    `Toplam madde: ${unfixedItems.length}`,
    '',
  ];

  const sortedGroups = [...groupedItems.entries()].sort(([left], [right]) =>
    filenameCollator.compare(left, right)
  );
  if (sortedGroups.length === 0) {
    lines.push('Tüm maddeler otomatik olarak düzeltildi.');
  } else {
    for (const [filename, fileItems] of sortedGroups) {
      lines.push(`## ${filename}`, '');
      for (const item of fileItems) {
        lines.push(
          `- [ ] **[${oneLine(item.hataTuru)}]** Mevcut: ${oneLine(item.mevcutHali)} → Öneri: ${oneLine(item.onerilenDuzeltme)} (Bağlam: ${oneLine(item.baglam)})`
        );
      }
      lines.push('');
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

export function downloadMarkdown(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
