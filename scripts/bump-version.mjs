import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bumpType = process.argv[2];
const bumpers = {
  patch: (major, minor, patch) => `${major}.${minor}.${patch + 1}`,
  minor: (major, minor) => `${major}.${minor + 1}.0`,
  major: (major) => `${major + 1}.0.0`,
};

if (!Object.hasOwn(bumpers, bumpType)) {
  throw new Error('Kullanım: node scripts/bump-version.mjs <patch|minor|major>');
}

const packagePaths = ['package.json', 'client/package.json', 'server/package.json'];
const packageData = await Promise.all(
  packagePaths.map(async (relativePath) => ({
    relativePath,
    content: JSON.parse(
      await fs.readFile(path.join(root, relativePath), 'utf8')
    ),
  }))
);

const currentVersion = packageData[0].content.version;
const semver = /^(\d+)\.(\d+)\.(\d+)$/.exec(currentVersion);
if (!semver) {
  throw new Error(`Geçersiz proje sürümü: ${currentVersion}`);
}

if (packageData.some(({ content }) => content.version !== currentVersion)) {
  throw new Error('package.json sürümleri senkron değil; önce elle eşitleyin.');
}

const [, major, minor, patch] = semver.map(Number);
const nextVersion = bumpers[bumpType](major, minor, patch);
const now = new Date();
const releaseDate = [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, '0'),
  String(now.getDate()).padStart(2, '0'),
].join('-');

const lockData = await Promise.all(
  packagePaths.map(async (relativePath) => {
    const lockPath = path.join(
      root,
      path.dirname(relativePath),
      'package-lock.json'
    );
    const lock = JSON.parse(await fs.readFile(lockPath, 'utf8'));
    if (!lock.packages?.['']) {
      throw new Error(`package-lock.json geçersiz: ${lockPath}`);
    }
    return { lockPath, lock };
  })
);

const versionPath = path.join(root, 'shared/version.ts');
let versionSource = await fs.readFile(versionPath, 'utf8');

for (const [name, value] of [
  ['APP_VERSION', nextVersion],
  ['RELEASE_DATE', releaseDate],
]) {
  const pattern = new RegExp(
    `^export const ${name} = (["'])[^"']*\\1;$`,
    'm'
  );
  if (!pattern.test(versionSource)) {
    throw new Error(`shared/version.ts içinde ${name} bulunamadı.`);
  }
  versionSource = versionSource.replace(pattern, `export const ${name} = "${value}";`);
}

for (const { relativePath, content } of packageData) {
  content.version = nextVersion;
  await fs.writeFile(
    path.join(root, relativePath),
    `${JSON.stringify(content, null, 2)}\n`
  );
}

for (const { lockPath, lock } of lockData) {
  lock.version = nextVersion;
  lock.packages[''].version = nextVersion;
  await fs.writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
}

await fs.writeFile(versionPath, versionSource);
console.log(`Sürüm ${currentVersion} -> ${nextVersion} (${releaseDate})`);
