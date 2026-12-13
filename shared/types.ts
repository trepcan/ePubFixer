export type ItemStatus =
  | 'Düzeltilen'
  | 'Atlandı - Manuel'
  | 'Atlandı - Öneri'
  | 'Atlandı - Değişiklik Yok'
  | 'Atlandı - Parse Hatası'
  | 'Bulunamadı';

export interface ParsedReportItem {
  id: string;
  blockIndex: number;
  hataNo: string;
  hataTuru: string;
  bulunduguYer: string;
  mevcutHali: string;
  onerilenDuzeltme: string;
  aciklama: string;
  replaceAllForbidden: boolean;
  initialStatus?: 'Atlandı - Öneri' | 'Atlandı - Parse Hatası';
}

export interface ProcessStats {
  toplam: number;
  duzeltilen: number;
  atlananManuel: number;
  atlananOneri: number;
  degisiklikYok: number;
  bulunamadi: number;
  parseHatasi: number;
}

export interface ProcessResultItem {
  id: string;
  hataNo: string;
  hataTuru: string;
  dosyaAdi: string;
  mevcutHali: string;
  onerilenDuzeltme: string;
  durum: ItemStatus;
  baglam: string;
}

export interface ProcessResponse {
  stats: ProcessStats;
  items: ProcessResultItem[];
  log: string[];
  downloadUrl?: string;
  generatedReportMarkdown?: string;
  durationMs?: number;
  aiModels?: string[];
  thinkingLevel?: 'low' | 'medium' | 'high';
}

export type GeminiModelCategory = 'fast' | 'pro' | 'other';

export interface GeminiModelOption {
  id: string;
  displayName: string;
  category: GeminiModelCategory;
}
