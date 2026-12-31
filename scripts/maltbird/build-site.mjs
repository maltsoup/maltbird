// Builds the Maltbird release assets and GitHub Pages site from the TypeScript
// plugins and the Windows loader and launcher.
// usage: node scripts/maltbird/build-site.mjs --out <dir> [--loader <phoenix.dll>] [--launcher <phoenix-inject.exe>]
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32 } from 'node:zlib';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const out = option('--out');
if (!out) {
  console.error('usage: node scripts/maltbird/build-site.mjs --out <dir> [--loader <phoenix.dll>] [--launcher <phoenix-inject.exe>]');
  process.exit(2);
}
const loaderPath = option('--loader') ?? `${root}target/release/phoenix.dll`;
const launcherPath = option('--launcher') ?? `${root}target/release/phoenix-inject.exe`;
const siteDir = `${out}/site`;
const releaseDir = `${out}/release`;
const loaderAsset = 'phoenix-windows-x86_64.dll';
const launcherAsset = 'maltbird-windows-x86_64.exe';

for (const path of [loaderPath, launcherPath]) {
  if (!existsSync(path)) {
    console.error(`missing build input: ${path}`);
    process.exit(1);
  }
}
rmSync(out, { recursive: true, force: true });
mkdirSync(`${siteDir}/plugins`, { recursive: true });
mkdirSync(releaseDir, { recursive: true });

const plugins = [];
for (const name of readdirSync(`${root}plugins`).sort()) {
  const entry = `${root}plugins/${name}/src/index.ts`;
  const manifestPath = `${root}plugins/${name}/manifest.ts`;
  if (!existsSync(entry) || !existsSync(manifestPath)) continue;
  const manifest = (await import(pathToFileURL(manifestPath).href)).default;
  // Unlisted plugins ship only in dev builds, matching web/tools/bundle-plugins.ts.
  if (manifest.unlisted) continue;
  plugins.push({ name, manifest });
}
if (plugins.length === 0) {
  console.error('no listed TypeScript plugins found');
  process.exit(1);
}

const bundler = spawnSync(
  process.execPath,
  [`${root}web/tools/bundle-plugins.ts`, '--out', `${siteDir}/plugins`, ...plugins.map(({ name }) => name)],
  { cwd: root, env: process.env, stdio: 'inherit' },
);
if (bundler.status !== 0) process.exit(bundler.status ?? 1);

const loader = readFileSync(loaderPath);
const launcher = readFileSync(launcherPath);
if (loader.subarray(0, 2).toString('latin1') !== 'MZ') {
  console.error(`${loaderPath} is not a Windows DLL`);
  process.exit(1);
}
if (launcher.subarray(0, 2).toString('latin1') !== 'MZ') {
  console.error(`${launcherPath} is not a Windows executable`);
  process.exit(1);
}
const marker = loader.toString('latin1').match(/phoenix-version:([\w.-]+);/);
if (!marker) {
  console.error(`${loaderPath} has no phoenix-version marker`);
  process.exit(1);
}

const index = [];
const crcs = {};
const versions = {};
const minDiscord = {};
for (const { name, manifest } of plugins) {
  const bundlePath = `${siteDir}/plugins/${name}.js`;
  if (!existsSync(bundlePath)) {
    console.error(`bundler did not write ${bundlePath}`);
    process.exit(1);
  }
  crcs[name] = crc32(readFileSync(bundlePath));
  if (manifest.version) versions[name] = manifest.version;
  if (manifest.minDiscord) minDiscord[name] = manifest.minDiscord;
  index.push({
    name,
    description: manifest.description,
    ...(manifest.version ? { version: manifest.version } : {}),
    ...(manifest.platform ? { platform: manifest.platform } : {}),
    ...(manifest.warning ? { warning: manifest.warning } : {}),
  });
}
const sorted = (record) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(`${siteDir}/plugins/index.json`, `${JSON.stringify(index, null, 2)}\n`);

const version = {
  loader: marker[1],
  loader_crcs: { [loaderAsset]: crc32(loader) },
  launcher_crcs: { [launcherAsset]: crc32(launcher) },
  plugins: sorted(crcs),
  wasm_plugins: {},
  plugin_versions: sorted(versions),
  plugin_min_discord: sorted(minDiscord),
  discord_loaders: {},
};
const versionJson = `${JSON.stringify(version, null, 2)}\n`;
writeFileSync(`${siteDir}/version.json`, versionJson);
writeFileSync(`${releaseDir}/version.json`, versionJson);
writeFileSync(`${siteDir}/.nojekyll`, '');

cpSync(loaderPath, `${siteDir}/plugins/${loaderAsset}`);
cpSync(loaderPath, `${releaseDir}/${loaderAsset}`);
cpSync(launcherPath, `${releaseDir}/${launcherAsset}`);
cpSync(`${root}web/discord.json`, `${siteDir}/discord.json`);
cpSync(`${root}web/maltbird/index.html`, `${siteDir}/index.html`);
cpSync(`${root}LICENSE`, `${siteDir}/LICENSE.txt`);
cpSync(`${root}docs/maltcord/LICENSE`, `${siteDir}/LICENSE-MaltCord.txt`);

const tar = spawnSync('tar', ['-czf', `${releaseDir}/site.tar.gz`, '-C', siteDir, '.']);
if (tar.error) {
  console.error(`creating site.tar.gz: ${tar.error.message}`);
  process.exit(1);
}
if (tar.status !== 0) process.exit(tar.status ?? 1);

console.log(`loader ${marker[1]}`);
console.log(`published ${plugins.length} plugin bundles in ${siteDir}`);
console.log(`release assets in ${releaseDir}`);
