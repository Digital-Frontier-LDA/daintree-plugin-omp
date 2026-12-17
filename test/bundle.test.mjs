// test/bundle.test.mjs — node:test regression for tools/bundle.mjs.
// Synthetic temporary fixtures only. Run separately:
//
//   node --test test/bundle.test.mjs
//
// Needs Node >= 22.15 (zlib.crc32).

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, chmod, rm, rmdir, utimes, symlink, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const { BundleError, sortNames, validatePluginDir, buildStoreZip, packPlugin, parseSums, verifySums } =
  await import(fileURLToPath(new URL('../tools/bundle.mjs', import.meta.url)));

const scratch = await mkdtemp(path.join(tmpdir(), 'daintree-bundle-'));
after(() => rm(scratch, {recursive:true,force:true}));
const mk = (name) => path.join(scratch, name);

// The real 0.54.0 declarative-agent shape.
const MANIFEST = {
  name: 'digitalfrontier.sample',
  version: '0.0.1',
  displayName: 'Prompt fixture',
  description: 'Inert parser fixture',
  engines: { daintree: '>=0.54.0' },
  capabilities: ['agent:register'],
  contributes: {
    agents: [
      {
        id: 'sample',
        name: 'Prompt Fixture',
        color: '#3366AA',
        command: 'sample',
        iconId: './icons/sample.svg',
        initialPromptForm: {
          interactive: { args: ['--', '{prompt}'] },
          headless: { args: ['--print', '--', '{prompt}'], caveat: 'exits-after-reply' },
        },
        nativePaths: ['~/.local/bin/sample'],
        executableNames: ['sample'],
      },
    ],
    skills: [
      { id: 'operating-sample', name: 'Operating sample', path: './skills/operating-sample.md', triggers: ['sample'] },
    ],
  },
};
const FILES = {
  'plugin.json': JSON.stringify(MANIFEST),
  'icons/sample.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#3366AA"/></svg>\n',
  'skills/operating-sample.md': '# operating-sample\n\nUse this skill when the task is Sample-shaped.\n',
  LICENSE: 'MIT License\n\nCopyright (c) 2026\n',
  'README.md': '# digitalfrontier.sample\n\nA declarative Daintree agent plugin.\n',
};
const ASSET = 'digitalfrontier.sample-0.0.1.dntr';
const ENTRIES = ['plugin.json', 'LICENSE', 'README.md', 'icons/sample.svg', 'skills/operating-sample.md'];

async function makePlugin(name, manifest = MANIFEST, { remove = [] } = {}) {
  const dir = mk(name);
  const all = { ...FILES, 'plugin.json': JSON.stringify(manifest) };
  for (const [rel, content] of Object.entries(all)) {
    const abs = path.join(dir, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }
  for (const rel of remove) await rm(path.join(dir, rel));
  return dir;
}

// Walk local file headers of a STORE zip.
const walkLfh = (zip) => {
  const out = [];
  let off = 0;
  while (zip.subarray(off, off + 4).toString('hex') === '504b0304') {
    const lfh = zip.subarray(off, off + 30);
    const nameLen = lfh.readUInt16LE(26);
    const extraLen = lfh.readUInt16LE(28);
    const start = off + 30 + nameLen + extraLen;
    out.push({
      lfh,
      name: zip.subarray(off + 30, off + 30 + nameLen).toString('utf8'),
      data: zip.subarray(start, start + lfh.readUInt32LE(18)),
    });
    off = start + lfh.readUInt32LE(18);
  }
  return { entries: out, after: off };
};

test('packs the five canonical files, plugin.json first, rest byte-sorted', async () => {
  const { archive, sha256, entries, assetName } = await packPlugin(await makePlugin('basic'));
  assert.ok(Buffer.isBuffer(archive));
  assert.equal(archive.subarray(0, 4).toString('hex'), '504b0304');
  assert.deepEqual(entries, ENTRIES);
  assert.match(sha256, /^[0-9a-f]{64}$/);
  assert.equal(assetName, ASSET);
});

test('deterministic: changed on-disk order and mtimes give identical bytes', async () => {
  const first = await packPlugin(await makePlugin('basic'));
  const dir2 = await makePlugin('basic-again');
  const names = [...Object.keys(FILES).reverse()];
  for (const rel of names)
    await utimes(path.join(dir2, rel), new Date(Date.UTC(2026, 11, 17 + names.indexOf(rel))), new Date(Date.UTC(2026, 11, 17)));
  const second = await packPlugin(dir2);
  assert.ok(first.archive.equals(second.archive));
  assert.equal(second.sha256, first.sha256);
});

test('real manifest shape passes, benign nativePaths and initialPromptForm included', async () => {
  const dir = await makePlugin('real-shape');
  const r = await validatePluginDir(dir);
  assert.equal(r.id, MANIFEST.name);
  assert.equal(r.version, MANIFEST.version);
  assert.deepEqual(r.files.map((f) => f.name), ENTRIES);
  assert.deepEqual(r.files.find((f) => f.name === 'plugin.json').data.toString('utf8'), JSON.stringify(MANIFEST));
});

test('sortNames: plugin.json first, the rest in byte order', () => {
  assert.deepEqual(sortNames(['README.md', 'LICENSE', 'icons/sample.svg', 'plugin.json', 'skills/operating-sample.md']), ENTRIES);
});

test('manifest checks: name, semver, sole capability, no main, one agent + one skill, exact paths', async () => {
  const mut = (fn) => {
    const m = JSON.parse(JSON.stringify(MANIFEST));
    fn(m);
    return m;
  };
  const cases = [
    [mut((m) => { m.name = 'other.sample'; }), /name must be "digitalfrontier/],
    [mut((m) => { m.name = 'daintree.sample'; }), /name must be "digitalfrontier/],
    [mut((m) => { delete m.name; }), /name must be "digitalfrontier/],
    [mut((m) => { m.version = '0.1'; }), /semver/],
    [mut((m) => { m.capabilities = ['agent:register', 'tool:invoke']; }), /capabilities must be exactly/],
    [mut((m) => { delete m.capabilities; }), /capabilities must be exactly/],
    [mut((m) => { m.main = './main.js'; }), /"main" is not allowed/],
    [mut((m) => { m.contributes.hooks = []; }), /only "agents" and "skills"/],
    [mut((m) => { m.contributes.agents.push(m.contributes.agents[0]); }), /exactly one agent/],
    [mut((m) => { m.contributes.agents[0].id = 'other'; }), /agent\.id/],
    [mut((m) => { m.contributes.agents[0].command = 'bin/sample'; }), /bare binary/],
    [mut((m) => { m.contributes.agents[0].executableNames = ['./bin/sample']; }), /bare binaries/],
    [mut((m) => { m.contributes.agents[0].iconId = './icons/other.svg'; }), /agent\.iconId/],
    [mut((m) => { m.contributes.skills[0].path = './skills/operating-other.md'; }), /skill\.path/],
  ];
  for (const [m, re] of cases) {
    const dir = await makePlugin('m-case', m);
    await assert.rejects(packPlugin(dir), (e) => e instanceof BundleError && re.test(e.message));
  }
});

test('rejects symlinks: a file, a directory component, and the plugin root itself', async () => {
  const real = await makePlugin('link-real', MANIFEST, { remove: ['LICENSE'] });
  await writeFile(mk('shared-license'), 'MIT License\n');
  await symlink(mk('shared-license'), path.join(real, 'LICENSE'));
  await assert.rejects(packPlugin(real), (e) => e instanceof BundleError && /symbolic link/.test(e.message));

  const real2 = await makePlugin('link-real2', MANIFEST, { remove: ['icons/sample.svg'] });
  await mkdir(mk('icon-dir'), { recursive: true });
  await writeFile(path.join(mk('icon-dir'), 'sample.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>\n');
  await rmdir(path.join(real2, 'icons'));
  await symlink(mk('icon-dir'), path.join(real2, 'icons'));
  await assert.rejects(packPlugin(real2), (e) => e instanceof BundleError && /component "icons"/.test(e.message));

  await symlink(real, mk('link-root'));
  await assert.rejects(packPlugin(mk('link-root')), (e) => e instanceof BundleError && /symbolic link/.test(e.message));
});

test('rejects non-regular staged files (a directory in place of LICENSE)', async () => {
  const dir = await makePlugin('not-regular', MANIFEST, { remove: ['LICENSE'] });
  await mkdir(path.join(dir, 'LICENSE'));
  await assert.rejects(packPlugin(dir), (e) => e instanceof BundleError && /not a regular file/.test(e.message));
});

test('rejects empty files and executable bits', async () => {
  const empty = await makePlugin('empty');
  await writeFile(path.join(empty, 'LICENSE'), '');
  await assert.rejects(packPlugin(empty), (e) => e instanceof BundleError && /empty file/.test(e.message));
  const exec = await makePlugin('exec-bit');
  await chmod(path.join(exec, 'LICENSE'), 0o755);
  await assert.rejects(packPlugin(exec), (e) => e instanceof BundleError && /executable bit/.test(e.message));
});

test('stages only the five canonical files: extra material stays out, .dntrignore never staged', async () => {
  const dir = await makePlugin('no-ignore');
  await mkdir(path.join(dir, 'dist'), { recursive: true });
  await writeFile(path.join(dir, 'dist', 'bundle.js'), 'console.log("hi")\n');
  await writeFile(path.join(dir, '.dntrignore'), 'dist/\n');
  const { entries } = await packPlugin(dir);
  assert.deepEqual(entries, ENTRIES);
});

test('rejects manifest that is not a JSON object (array, null); missing directory is a clean error', async () => {
  const bad = await makePlugin('json-array', []);
  await assert.rejects(packPlugin(bad), (e) => e instanceof BundleError && /JSON object/.test(e.message));
  const nullm = await makePlugin('json-null', null);
  await assert.rejects(packPlugin(nullm), (e) => e instanceof BundleError && /JSON object/.test(e.message));
  await assert.rejects(packPlugin(path.join(scratch, 'no-such-dir')), (e) =>
    e instanceof BundleError && /plugin directory missing/.test(e.message));
});

test('STORE zip layout: STORE method, fixed 1980-01-01 time, 0644 via high 16 bits, Unix creator', () => {
  const files = [
    { name: 'plugin.json', data: Buffer.from('{}') },
    { name: 'LICENSE', data: Buffer.from('MIT\n') },
  ];
  const zip = buildStoreZip(files);
  const { entries, after } = walkLfh(zip);
  assert.deepEqual(entries.map((e) => e.name), ['plugin.json', 'LICENSE']);
  for (const e of entries) {
    assert.equal(e.lfh.readUInt16LE(6), 0, 'no flags');
    assert.equal(e.lfh.readUInt16LE(8), 0, 'STORE method');
    assert.equal(e.lfh.readUInt16LE(10), 0x0000, 'DOS time 00:00:00');
    assert.equal(e.lfh.readUInt16LE(12), 0x0021, 'DOS date 1980-01-01');
    assert.ok(e.data.equals(files.find((f) => f.name === e.name).data), `stored bytes of ${e.name}`);
    assert.equal(crc32(e.data) >>> 0, e.lfh.readUInt32LE(14), `crc of ${e.name}`);
  }
  // Central directory sits right after the local headers (EOCD +16).
  const cdAt = zip.readUInt32LE(zip.length - 22 + 16);
  assert.equal(cdAt, after, 'central directory directly after local headers');
  assert.equal(zip.subarray(cdAt, cdAt + 4).toString('hex'), '504b0102');
  assert.equal(zip.subarray(cdAt, cdAt + 46).readUInt16LE(4), (3 << 8) | 20, 'version made by: Unix 2.0');
  assert.equal(zip.subarray(cdAt, cdAt + 46).readUInt32LE(38) >>> 16, 0o100644, 'external attrs high 16 bits');
  const eocd = zip.subarray(zip.length - 22);
  assert.equal(eocd.subarray(0, 4).toString('hex'), '504b0506');
  assert.equal(eocd.readUInt16LE(10), 2, 'two entries');
  assert.equal(eocd.readUInt32LE(16), after, 'CD offset');
  assert.equal(eocd.readUInt32LE(12) + 22, zip.length - after, 'CD size + EOCD fill the tail');
});

test('unarchived integrity: unpacking and repacking reproduces the exact bytes', async () => {
  const { archive } = await packPlugin(await makePlugin('roundtrip'));
  const { entries } = walkLfh(archive);
  assert.equal(entries.length, 5);
  assert.equal(entries[0].name, 'plugin.json');
  assert.ok(archive.equals(buildStoreZip(entries.map((e) => ({ name: e.name, data: Buffer.from(e.data) })))));
});

test('verifySums: a single checksum line tied to the exact asset name', async () => {
  const dir = await makePlugin('verify-real');
  const { sha256, assetName } = await packPlugin(dir);
  assert.deepEqual(verifySums(sha256, assetName, `${sha256}  ${assetName}`), { ok: true, name: assetName });
  assert.equal(verifySums(sha256, assetName, `${sha256} *${assetName}`).ok, true, 'binary-mode star accepted');
  assert.equal(verifySums(sha256, assetName, `${sha256}  digitalfrontier.sample-0.0.2.dntr`).ok, false, 'wrong name rejects');
  assert.equal(verifySums(sha256, assetName, '').ok, false, 'no line rejects');
  assert.equal(verifySums(sha256, assetName, `${sha256}  ${assetName}\n${sha256}  ${assetName}`).ok, false, 'duplicates reject');
  assert.equal(verifySums(sha256, assetName, `${sha256}  ${assetName}\n${'0'.repeat(64)}  other.dntr`).ok, false, 'extra rows reject');
  assert.equal(verifySums(sha256, assetName, `${sha256.slice(0, 8)}${'0'.repeat(56)}  ${assetName}`).ok, false, 'wrong hash rejects');
  assert.throws(() => parseSums(`${sha256}x ${assetName}`), BundleError, 'malformed line throws');
});

test('changed on-disk bytes change the archive (fresh reads, no caching)', async () => {
  const dir = await makePlugin('fresh-read');
  const license = path.join(dir, 'LICENSE');
  await writeFile(license, 'MIT License\n\nCopyright (c) 2026\n');
  const first = await packPlugin(dir);
  await writeFile(license, 'MIT License\n');
  const second = await packPlugin(dir);
  assert.ok(!first.archive.equals(second.archive));
  assert.equal((await readFile(license, 'utf8')).includes('2026'), false);
});
