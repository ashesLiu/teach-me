import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadArtifact } from '@electron/get';
import { extract } from '@electron-internal/extract-zip';
import { build } from 'esbuild';
import { Resvg } from '@resvg/resvg-js';
import { wizardBitmap } from './wizard.mjs';
import { Data, Resource, NtExecutable, NtExecutableResource } from 'resedit';

const project = fileURLToPath(new URL('../../', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));
const json = async (file) => JSON.parse(await fs.readFile(path.join(project, file), 'utf8'));
const { name, version, main } = await json('package.json');
if (!/^\d+\.\d+\.\d+$/.test(version))
  throw new Error('Windows packaging expects a numeric release version');
const electron = await json('node_modules/electron/package.json');
const checksums = await json('node_modules/electron/checksums.json');
const artifact = `TeachMeAgent-${version}-windows-x64-setup.exe`;
const out = path.join(project, 'release');
const stage = path.join(project, 'dist', 'windows');
const payload = path.join(stage, 'payload');
const app = path.join(payload, 'resources', 'app');

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function runtime() {
  const zip = await downloadArtifact({
    version: electron.version,
    artifactName: 'electron',
    platform: 'win32',
    arch: 'x64',
    checksums,
  });
  const expected = checksums[`electron-v${electron.version}-win32-x64.zip`];
  if (!expected || (await sha256(zip)) !== expected)
    throw new Error('Windows runtime checksum mismatch');
  await extract(zip, { dir: payload });
  await fs.rm(path.join(payload, 'resources', 'default_app.asar'));
}

async function brand() {
  const svg = await fs.readFile(path.join(project, 'src/renderer/icon.svg'));
  await fs.writeFile(path.join(stage, 'wizard.bmp'), wizardBitmap(svg));
  const icon = new Data.IconFile();
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    const image = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render();
    icon.icons.push({ data: new Data.RawIconItem(image.asPng(), size, size, 32) });
  }
  await fs.writeFile(path.join(stage, 'app.ico'), Buffer.from(icon.generate()));
  const original = path.join(payload, 'electron.exe');
  const exe = NtExecutable.from(await fs.readFile(original), { ignoreCert: true });
  const res = NtExecutableResource.from(exe);
  const [group] = Resource.IconGroupEntry.fromEntries(res.entries);
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group.id,
    group.lang,
    icon.icons.map((i) => i.data),
  );
  const [info] = Resource.VersionInfo.fromEntries(res.entries);
  for (const locale of info.getAllLanguagesForStringValues()) {
    info.setFileVersion(version, locale.lang);
    info.setProductVersion(version, locale.lang);
    info.setStringValues(locale, {
      ProductName: 'Teach me, Agent',
      FileDescription: 'Teach me, Agent',
      CompanyName: 'Teach me, Agent',
      OriginalFilename: 'TeachMeAgent.exe',
      InternalName: 'TeachMeAgent.exe',
    });
  }
  info.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  await fs.writeFile(path.join(payload, 'TeachMeAgent.exe'), Buffer.from(exe.generate()));
  await fs.unlink(original);
}

async function application() {
  // Ship only runtime assets. Profiles, sources, source maps and the build toolchain stay outside.
  const files = [
    main,
    'dist/host/preload.cjs',
    'dist/ui',
    'docs/AGENT-PROTOCOL.md',
    'docs/examples/save.json',
    'skills/teach-me/SKILL.md',
    'THIRD-PARTY-NOTICES.md',
  ];
  for (const file of files)
    await fs.cp(path.join(project, file), path.join(app, file), { recursive: true });
  await fs.writeFile(
    path.join(app, 'package.json'),
    JSON.stringify({ name, productName: 'Teach me, Agent', version, main }),
  );
  await build({
    entryPoints: [path.join(project, 'bin/teach-me.mjs')],
    outfile: path.join(app, 'bin/teach-me.mjs'),
    platform: 'node',
    bundle: true,
    format: 'esm',
    target: 'node24',
    define: { 'import.meta.tmaInstalled': 'true' },
  });
  const command = [
    '@echo off',
    'setlocal',
    'set "ELECTRON_RUN_AS_NODE=1"',
    '"%~dp0TeachMeAgent.exe" "%~dp0resources\\app\\bin\\teach-me.mjs" %*',
    'exit /b %errorlevel%',
    '',
  ].join('\r\n');
  for (const file of ['tma.cmd', 'teach-me-agent.cmd'])
    await fs.writeFile(path.join(payload, file), command);
}

async function installer() {
  // A precise deletion list leaves user-created files and the separate profile alone.
  const remove = [];
  let bytes = 0;
  const entries = (await fs.readdir(payload, { recursive: true })).sort().reverse();
  for (const entry of entries) {
    const stat = await fs.stat(path.join(payload, entry));
    const dest = entry.replaceAll('/', '\\');
    if (/[$"\r\n]/.test(dest)) throw new Error('Unsupported filename in installer: ' + dest);
    if (stat.isFile()) bytes += stat.size;
    remove.push(`${stat.isDirectory() ? 'RMDir' : 'Delete'} "$INSTDIR\\${dest}"`);
  }
  await fs.writeFile(path.join(stage, 'remove.nsh'), remove.join('\n') + '\n');
  await fs.writeFile(
    path.join(stage, 'build.nsh'),
    `!define APP_VERSION "${version}"\n!define SIZE_KB ${Math.ceil(bytes / 1024)}\n`,
  );
  await fs.copyFile(path.join(here, 'installer.nsi'), path.join(stage, 'installer.nsi'));
  const flag = process.platform === 'win32' ? '/' : '-';
  execFileSync(
    process.env.MAKENSIS || 'makensis',
    [flag + 'V2', flag + 'INPUTCHARSET', 'UTF8', 'installer.nsi'],
    { cwd: stage, stdio: 'inherit' },
  );
  const setup = path.join(stage, 'TeachMeAgentPackage.exe');
  const hash = await sha256(setup);
  await fs.mkdir(out, { recursive: true });
  await fs.copyFile(setup, path.join(out, artifact));
  await fs.writeFile(path.join(out, artifact + '.sha256'), `${hash}  ${artifact}\n`);
  console.log(`release/${artifact}\nSHA-256  ${hash}`);
}

await fs.rm(stage, { recursive: true, force: true });
await fs.mkdir(payload, { recursive: true });
console.log(`Preparing Electron ${electron.version} for Windows x64`);
await runtime();
await brand();
await application();
console.log('Building offline installer with NSIS');
await installer();
