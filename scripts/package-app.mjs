import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const action = process.argv[2] ?? 'copy';

if (action === 'copy') {
  const source = path.join(root, 'client', 'dist');
  const destination = path.join(root, 'server', 'dist', 'public');
  await fs.access(path.join(source, 'index.html'));
  await fs.mkdir(destination, { recursive: true });
  await fs.cp(source, destination, { recursive: true });
} else if (action === 'guide') {
  const release = path.join(root, 'release');
  await fs.mkdir(release, { recursive: true });
  await fs.writeFile(
    path.join(release, 'MAC-KULLANIM-KILAVUZU.txt'),
    [
      'EPUB Auto-Fixer - macOS Kullanım Kılavuzu',
      '',
      '1. Mac’inize uygun dosyayı çalıştırın:',
      '   Apple Silicon: EPUB-Auto-Fixer-mac-arm64',
      '   Intel: EPUB-Auto-Fixer-mac-x64',
      '2. Gatekeeper uyarısı çıkarsa uygulamaya sağ tıklayın ve Aç’ı seçin.',
      '3. Gerekirse Terminal’de dosyanın bulunduğu klasöre gidip şu komutları çalıştırın:',
      '   chmod +x ./EPUB-Auto-Fixer-mac-arm64',
      '   xattr -cr ./EPUB-Auto-Fixer-mac-arm64',
      '   Intel sürümü için komutlardaki dosya adını EPUB-Auto-Fixer-mac-x64 olarak değiştirin.',
      '',
      'Uygulama varsayılan tarayıcıda açılır. Kapatmak için uygulama penceresini kapatın veya Ctrl+C basın.',
      '',
    ].join('\n'),
    'utf8'
  );
} else {
  throw new Error(`Bilinmeyen paketleme işlemi: ${action}`);
}
