import { execFileSync, execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDirectory = path.join(root, 'build');
const releaseDirectory = path.join(root, 'release');
const clientDirectory = path.join(root, 'client', 'dist');
const entryPoint = path.join(root, 'server', 'dist', 'server', 'src', 'index.js');
const embeddedAssetsPath = path.join(buildDirectory, 'embedded-assets.cjs');
const bundlePath = path.join(buildDirectory, 'bundle.cjs');
const blobPath = path.join(buildDirectory, 'sea-prep.blob');

function run(command, args, options = {}) {
  execFileSync(command, args, { cwd: root, stdio: 'inherit', ...options });
}

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

async function collectAssets(directory, prefix = '') {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const assets = {};

  for (const entry of entries) {
    const relativePath = path.posix.join(prefix, entry.name);
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      Object.assign(assets, await collectAssets(fullPath, relativePath));
      continue;
    }

    if (!entry.isFile()) continue;
    const extension = path.extname(entry.name).toLowerCase();
    assets[`/${relativePath}`] = {
      contentType: mimeTypes[extension] ?? 'application/octet-stream',
      content: (await fs.readFile(fullPath)).toString('base64'),
    };
  }

  return assets;
}

if (process.platform !== 'win32' && process.platform !== 'darwin') {
  throw new Error(`SEA paketlemesi desteklenmiyor: ${process.platform}`);
}

console.log('İstemci ve sunucu derleniyor...');
execSync('npm --prefix client run build', { cwd: root, stdio: 'inherit' });
execSync('npm --prefix server run build', { cwd: root, stdio: 'inherit' });

await fs.mkdir(buildDirectory, { recursive: true });
await fs.mkdir(releaseDirectory, { recursive: true });

const assets = await collectAssets(clientDirectory);
if (!assets['/index.html']) {
  throw new Error(`İstemci giriş dosyası bulunamadı: ${clientDirectory}`);
}
await fs.writeFile(
  embeddedAssetsPath,
  `module.exports = { embeddedAssets: ${JSON.stringify(assets)} };\n`
);

await esbuild.build({
  entryPoints: [entryPoint],
  outfile: bundlePath,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: `node${process.versions.node.split('.')[0]}`,
  packages: 'bundle',
  define: {
    'import.meta.url': JSON.stringify(pathToFileURL(entryPoint).href),
  },
  plugins: [
    {
      name: 'embedded-client-assets',
      setup(build) {
        build.onResolve({ filter: /^\.\/embeddedAssets\.js$/ }, () => ({
          path: embeddedAssetsPath,
        }));
      },
    },
  ],
});

const seaConfigPath = path.join(root, 'sea-config.json');
await fs.writeFile(
  seaConfigPath,
  `${JSON.stringify(
    {
      main: 'build/bundle.cjs',
      output: 'build/sea-prep.blob',
      disableExperimentalSEAWarning: true,
    },
    null,
    2
  )}\n`
);
run(process.execPath, ['--experimental-sea-config', seaConfigPath]);

const outputName =
  process.platform === 'win32'
    ? 'EPUB-Auto-Fixer-win-x64.exe'
    : 'EPUB-Auto-Fixer-macos';
const executablePath = path.join(releaseDirectory, outputName);
await fs.copyFile(process.execPath, executablePath);

if (process.platform === 'win32') {
  const signatureRemoval = spawnSync(
    'signtool',
    ['remove', '/s', executablePath],
    { encoding: 'utf8' }
  );
  if (signatureRemoval.error?.code === 'ENOENT') {
    console.warn('signtool bulunamadı; imza kaldırma adımı atlandı.');
  } else if (signatureRemoval.error) {
    throw signatureRemoval.error;
  } else if (signatureRemoval.status !== 0) {
    throw new Error(
      `signtool imzayı kaldıramadı: ${signatureRemoval.stderr || signatureRemoval.stdout}`
    );
  }
} else {
  const signature = spawnSync('codesign', ['-dv', executablePath], {
    encoding: 'utf8',
  });
  if (signature.error) throw signature.error;
  if (signature.status === 0) {
    run('codesign', ['--remove-signature', executablePath]);
  }
}

const require = createRequire(import.meta.url);
const { inject } = require('postject');
await inject(executablePath, 'NODE_SEA_BLOB', await fs.readFile(blobPath), {
  machoSegmentName: 'NODE_SEA',
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
});

if (process.platform === 'darwin') {
  run('codesign', ['--force', '--sign', '-', executablePath]);
}

console.log(`SEA çalıştırılabilir dosyası oluşturuldu: ${executablePath}`);
