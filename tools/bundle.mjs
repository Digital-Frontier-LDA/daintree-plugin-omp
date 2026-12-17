// tools/bundle.mjs
//
// Deterministic in-memory packaging for declarative Daintree agent plugins —
// exactly five regular, non-empty files:
//
//   plugin.json  icons/<id>.svg  skills/operating-<id>.md  LICENSE  README.md
//
// The archive is a minimal STORE zip (no compression, no extra fields):
// plugin.json first, the rest byte-sorted, every entry stamped 1980-01-01
// 00:00:00 (MS-DOS epoch) with mode 0644, the central header tagged with a
// Unix creator. Identical file bytes give identical archive bytes, whatever
// the on-disk order or mtimes. The release asset is named
// <name>-<version>.dntr, e.g. digitalfrontier.sample-0.0.1.dntr. The host's
// own packer (PluginArchive.ts) and host schema / CLI validation remain the
// release gate; this is a byte-stable reference build.
//
// The packer never stages the directory tree: it reads exactly the five
// canonical paths, so nothing else can enter. Symlinks (including symlinked
// directory components), non-regular files, empty files and executable bits
// are rejected.
//
// Manifest checks (the real 0.54.0 shape; nothing is guessed beyond it):
//   * name "digitalfrontier.<id>", semver version
//   * capabilities exactly ["agent:register"]; no "main"
//   * contributes declares only "agents" and "skills", exactly one of each:
//     agent.id is the id suffix, command and executableNames are bare
//     binaries, iconId is exactly "./icons/<id>.svg"; skill.id is
//     "operating-<id>", path is exactly "./skills/operating-<id>.md"
//   * host-owned agent fields (displayName, color, initialPromptForm,
//     nativePaths, triggers, ...) are not checked here
//
// CLI (read-only: the archive goes to stdout; nothing is written):
//
//   node tools/bundle.mjs pack <plugin-dir>
//   node tools/bundle.mjs verify <plugin-dir> <SHA256SUMS>
//
// verify requires SHA256SUMS to hold exactly one line: name exactly the
// asset name, hash exactly the pack digest. Wrong name, duplicates and
// extra rows all fail.
//
// Requires Node >= 22.15 (node:zlib crc32). No dependencies.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

export class BundleError extends Error {}

const NAME_RE = /^digitalfrontier\.[a-z0-9][a-z0-9-]*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const BARE_BIN_RE = /^[a-z0-9][a-z0-9._+-]*$/i;
const ONLY_CAPABILITY = 'agent:register';
const DOS_DATE = 0x0021; // 1980-01-01
const DOS_TIME = 0x0000; // 00:00:00
const VERSION_BY_UNIX = (3 << 8) | 20; // central header: host system 3 (Unix), version 2.0
const EXT_ATTRS = (0o100644 << 16) >>> 0; // Unix mode in the high 16 bits
const ASCII = /^[\x20-\x7e]+$/;

export function sortNames(names) {
  const bytewise = (a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  return [...names].sort((a, b) => {
    if (a === 'plugin.json') return b === 'plugin.json' ? 0 : -1;
    if (b === 'plugin.json') return 1;
    return bytewise(a, b);
  });
}

function checkManifest(json) {
  if (json === null || typeof json !== 'object' || Array.isArray(json))
    throw new BundleError('plugin.json must be a JSON object');
  if (typeof json.name !== 'string' || !NAME_RE.test(json.name))
    throw new BundleError(`name must be "digitalfrontier.<id>", got ${JSON.stringify(json.name)}`);
  if (typeof json.version !== 'string' || !SEMVER_RE.test(json.version))
    throw new BundleError(`version must be semver, got ${JSON.stringify(json.version)}`);
  if (!Array.isArray(json.capabilities) || json.capabilities.length !== 1 || json.capabilities[0] !== ONLY_CAPABILITY)
    throw new BundleError(`capabilities must be exactly ["${ONLY_CAPABILITY}"]`);
  if ('main' in json)
    throw new BundleError('"main" is not allowed: the plugin is declarative');
  const c = json.contributes;
  if (c === null || typeof c !== 'object' || Array.isArray(c))
    throw new BundleError('contributes with "agents" and "skills" is required');
  const keys = Object.keys(c);
  if (keys.length !== 2 || !keys.includes('agents') || !keys.includes('skills'))
    throw new BundleError(`contributes may declare only "agents" and "skills", got [${keys.join(', ')}]`);
  if (!Array.isArray(c.agents) || !Array.isArray(c.skills))
    throw new BundleError('contributes.agents and contributes.skills must be arrays');
  if (c.agents.length !== 1 || c.skills.length !== 1)
    throw new BundleError('exactly one agent and exactly one skill are required');
  const suffix = json.name.slice('digitalfrontier.'.length);
  const a = c.agents[0];
  if (a === null || typeof a !== 'object' || Array.isArray(a))
    throw new BundleError('contributes.agents[0] must be an object');
  if (a.id !== suffix)
    throw new BundleError(`agent.id must be "${suffix}", got ${JSON.stringify(a.id)}`);
  if (typeof a.command !== 'string' || !BARE_BIN_RE.test(a.command))
    throw new BundleError(`agent.command must be a bare binary, got ${JSON.stringify(a.command)}`);
  if (!Array.isArray(a.executableNames) || a.executableNames.length === 0 ||
      a.executableNames.some((x) => typeof x !== 'string' || !BARE_BIN_RE.test(x)))
    throw new BundleError('agent.executableNames must be a non-empty list of bare binaries');
  if (a.iconId !== `./icons/${suffix}.svg`)
    throw new BundleError(`agent.iconId must be "./icons/${suffix}.svg", got ${JSON.stringify(a.iconId)}`);
  const s = c.skills[0];
  if (s === null || typeof s !== 'object' || Array.isArray(s))
    throw new BundleError('contributes.skills[0] must be an object');
  if (s.id !== `operating-${suffix}`)
    throw new BundleError(`skill.id must be "operating-${suffix}", got ${JSON.stringify(s.id)}`);
  if (s.path !== `./skills/operating-${suffix}.md`)
    throw new BundleError(`skill.path must be "./skills/operating-${suffix}.md", got ${JSON.stringify(s.path)}`);
  return { id: json.name, version: json.version, suffix };
}

// Read one canonical path, checking every directory component: no symlinks
// anywhere, real directories in between, a regular non-empty non-executable
// file at the end.
async function stagedFile(dir, rel) {
  const parts = rel.split('/');
  let abs = dir;
  let st;
  for (let i = 0; i < parts.length; i++) {
    abs = path.join(abs, parts[i]);
    try {
      st = await lstat(abs);
    } catch {
      throw new BundleError(`missing: ${rel}`);
    }
    const last = i + 1 === parts.length;
    if (st.isSymbolicLink())
      throw new BundleError(`symbolic link not allowed: ${rel} (component "${parts[i]}")`);
    if (last ? !st.isFile() : !st.isDirectory())
      throw new BundleError(`${last ? 'not a regular file' : 'not a directory'}: ${rel}`);
  }
  if (st.size === 0) throw new BundleError(`empty file: ${rel}`);
  if (st.mode & 0o111) throw new BundleError(`executable bit set: ${rel}`);
  return { name: rel, data: await readFile(abs) };
}

export async function validatePluginDir(dir) {
  const root = path.resolve(dir);
  let st;
  try {
    st = await lstat(root);
  } catch {
    throw new BundleError(`plugin directory missing: ${root}`);
  }
  if (st.isSymbolicLink()) throw new BundleError(`plugin directory is a symbolic link: ${root}`);
  if (!st.isDirectory()) throw new BundleError(`not a directory: ${root}`);
  const manifest = await stagedFile(root, 'plugin.json');
  let json;
  try {
    json = JSON.parse(manifest.data.toString('utf8'));
  } catch {
    throw new BundleError('plugin.json is not valid JSON');
  }
  const { id, version, suffix } = checkManifest(json);
  const names = sortNames(['plugin.json', `icons/${suffix}.svg`, `skills/operating-${suffix}.md`, 'LICENSE', 'README.md']);
  const files = [];
  for (const name of names)
    files.push(name === 'plugin.json' ? manifest : await stagedFile(root, name));
  return { id, version, files };
}

// Minimal STORE zip: LFH + data per entry, central directory, EOCD. No
// compression, no extra fields, no comment — the output bytes are a
// function of (entry names, entry bytes) alone.
export function buildStoreZip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    if (!ASCII.test(name)) throw new BundleError(`non-ASCII entry name: ${name}`);
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data) >>> 0;
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed: 2.0
    lfh.writeUInt16LE(0, 6); // flags: none
    lfh.writeUInt16LE(0, 8); // method: STORE
    lfh.writeUInt16LE(DOS_TIME, 10);
    lfh.writeUInt16LE(DOS_DATE, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(data.length, 18);
    lfh.writeUInt32LE(data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0);
    cdfh.writeUInt16LE(VERSION_BY_UNIX, 4); // version made by: Unix, 2.0
    cdfh.writeUInt16LE(20, 6);
    cdfh.writeUInt16LE(0, 8);
    cdfh.writeUInt16LE(0, 10);
    cdfh.writeUInt16LE(DOS_TIME, 12);
    cdfh.writeUInt16LE(DOS_DATE, 14);
    cdfh.writeUInt32LE(crc, 16);
    cdfh.writeUInt32LE(data.length, 20);
    cdfh.writeUInt32LE(data.length, 24);
    cdfh.writeUInt16LE(nameBuf.length, 28);
    cdfh.writeUInt16LE(0, 30);
    cdfh.writeUInt16LE(0, 32);
    cdfh.writeUInt16LE(0, 34);
    cdfh.writeUInt16LE(0, 36);
    cdfh.writeUInt32LE(EXT_ATTRS, 38);
    cdfh.writeUInt32LE(offset, 42);
    parts.push(lfh, nameBuf, data);
    central.push(cdfh, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, ...central, eocd]);
}

export async function packPlugin(dir) {
  const { id, version, files } = await validatePluginDir(dir);
  const archive = buildStoreZip(files);
  return {
    archive,
    sha256: createHash('sha256').update(archive).digest('hex'),
    entries: files.map((f) => f.name),
    assetName: `${id}-${version}.dntr`,
  };
}

// git-sha256sum lines: "<64-hex>  <name>" (text) or "<64-hex>  *<name>" (binary).
export function parseSums(text) {
  const lines = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    const m = line.match(/^([0-9a-f]{64})[ ]{1,2}(\*?)(\S.*)$/);
    if (!m) throw new BundleError(`malformed SHA256SUMS line: ${line}`);
    lines.push({ hash: m[1], name: m[3] });
  }
  return lines;
}

// The checked-in SHA256SUMS must hold exactly one line, tied to the exact
// asset name, with the exact pack digest.
export function verifySums(digest, expectedName, sumsText) {
  const lines = parseSums(sumsText);
  if (lines.length !== 1)
    return { ok: false, reason: lines.length === 0 ? 'no checksum line' : `expected a single line, found ${lines.length}` };
  const [line] = lines;
  if (line.name !== expectedName)
    return { ok: false, reason: `line name ${JSON.stringify(line.name)} is not ${JSON.stringify(expectedName)}` };
  if (line.hash !== digest.toLowerCase())
    return { ok: false, reason: 'hash does not match the pack digest' };
  return { ok: true, name: line.name };
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'pack') {
    if (rest.length !== 1) throw new Error('usage: bundle.mjs pack <plugin-dir>');
    const { archive } = await packPlugin(rest[0]);
    process.stdout.write(archive);
    return;
  }
  if (cmd === 'verify') {
    if (rest.length !== 2) throw new Error('usage: bundle.mjs verify <plugin-dir> <SHA256SUMS>');
    const { sha256, assetName } = await packPlugin(rest[0]);
    const r = verifySums(sha256, assetName, readFileSync(rest[1], 'utf8'));
    if (!r.ok) throw new Error(`SHA256SUMS invalid: ${r.reason}`);
    process.stdout.write(`OK ${r.name}\n`);
    return;
  }
  throw new Error('usage: bundle.mjs pack <plugin-dir> | bundle.mjs verify <plugin-dir> <SHA256SUMS>');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    process.stderr.write(`bundle: ${e.message}\n`);
    process.exitCode = 1;
  });
