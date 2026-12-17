// P8 offline node:test suite (Linux only). This file's parent of test/ is the
// plugin root. Seals a receipt-provided, read-only, symlink-free daintree-plugin
// 0.2.0 SDK for Daintree 0.54.0 commit
// 65dbea3a71e9cf6dc4f312cea5387f400000689e, then exercises only that SDK's
// runValidate. No network, no installs, no child_process, no alternate import.
// The seal covers package.json and dist/index.js only: SDK dependencies are NOT
// verified here, so no broader trust in the SDK is claimed. Thrown diagnostics
// are fixed generic labels; no paths or externally supplied error text is ever
// rethrown or disclosed. Returned verdicts, including ok:false, pass through to
// assertions untouched.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MPATH = path.join(ROOT, "plugin.json");
const SDK_PKG_SHA = "a65359071a7c9a1c23d71d7c317f5faf5768a2f9582edfdd5c676580e56dc2e0";
// Exact $schema from the named manifest template extract (0.54.0 commit).
const SCHEMA_URL = "https://raw.githubusercontent.com/daintreehq/daintree/65dbea3a71e9cf6dc4f312cea5387f400000689e/schemas/plugin.schema.json";

const hex64 = (s) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
const digest = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const sha = (p) => digest(fs.readFileSync(p));
const noSymlink = (p) => { try { for (;;) { if (fs.lstatSync(p).isSymbolicLink()) return false; if (p === path.dirname(p)) return true; p = path.dirname(p); } } catch { return false; } };
const shapeProblems = (r) => (!r || typeof r !== "object" || typeof r.ok !== "boolean" || !Array.isArray(r.errors) || !r.errors.every((x) => typeof x === "string") || !Array.isArray(r.warnings) || !r.warnings.every((x) => typeof x === "string") ? 1 : 0);

// Runs before every validation; missing, malformed, or old SDK fails here.
// Every throw below is a fresh Error with a fixed label; nothing external is rethrown.
const sealed = () => {
  if (process.platform !== "linux") throw new Error("seal: platform");
  const dir = process.env.P8_SDK_DIR;
  const idx = process.env.P8_SDK_INDEX_SHA256;
  if (!dir || typeof dir !== "string" || !path.isAbsolute(dir) || path.normalize(dir) !== dir) throw new Error("seal: env dir");
  if (!hex64(idx)) throw new Error("seal: env hash");
  try {
    if (!noSymlink(dir)) throw new Error("seal: symlink");
    if (fs.realpathSync(dir) !== dir) throw new Error("seal: canonical");
    const dist = path.join(dir, "dist");
    const pkg = path.join(dir, "package.json");
    const entry = path.join(dir, "dist", "index.js");
    for (const p of [pkg, entry, MPATH]) if (!noSymlink(p)) throw new Error("seal: path");
    const stDir = fs.lstatSync(dir);
    if (!stDir.isDirectory() || (stDir.mode & 0o222) !== 0) throw new Error("seal: root mode");
    const stDist = fs.lstatSync(dist);
    if (!stDist.isDirectory() || (stDist.mode & 0o222) !== 0) throw new Error("seal: dist mode");
    for (const p of [pkg, entry]) {
      const st = fs.lstatSync(p);
      if (!st.isFile() || st.size === 0 || (st.mode & 0o222) !== 0) throw new Error("seal: file mode");
    }
    if (sha(pkg) !== SDK_PKG_SHA) throw new Error("seal: pkg digest");
    if (JSON.parse(fs.readFileSync(pkg, "utf8")).version !== "0.2.0") throw new Error("seal: sdk version");
    if (sha(entry) !== idx) throw new Error("seal: index digest");
    return dir;
  } catch (e) {
    throw new Error("seal: state");
  }
};

const loadSdk = async (dir) => {
  try {
    return await import(pathToFileURL(path.join(dir, "dist", "index.js")).href);
  } catch (e) {
    throw new Error("seal: sdk load");
  }
};

const validate = async (origin) => {
  const mod = await loadSdk(sealed());
  try {
    return await mod.runValidate({ dir: ROOT, origin, env: false });
  } catch (e) {
    throw new Error("seal: sdk validation");
  }
};

test("seal: receipt env and sealed SDK, checked before any import", sealed);

test("runValidate accepts the manifest under user origin", async () => {
  const r = await validate("user");
  assert.equal(shapeProblems(r), 0, "result shape");
  assert.equal(r.ok, true);
  assert.equal(r.errors.length, 0);
  assert.equal(r.warnings.length, 0);
});

test("runValidate rejects the same manifest under forced project origin", async () => {
  const r = await validate("project");
  assert.equal(shapeProblems(r), 0, "result shape");
  assert.equal(r.ok, false);
  assert.ok(r.errors.length > 0, "project origin rejected");
});

test("packet identity: pinned schema, one agent, no main", () => {
  assert.ok(noSymlink(MPATH), "symlink-free manifest path");
  let m;
  try {
    m = JSON.parse(fs.readFileSync(MPATH, "utf8"));
  } catch (e) {
    throw new Error("seal: manifest");
  }
  assert.equal(m.$schema, SCHEMA_URL, "exactly the pinned schema URL");
  assert.deepEqual(m.capabilities, ["agent:register"], "capabilities exactly agent:register");
  assert.ok(m.contributes && typeof m.contributes === "object", "contributes object");
  assert.ok(Array.isArray(m.contributes.agents), "agents array");
  assert.equal(m.contributes.agents.length, 1, "one agent");
  const a = m.contributes.agents[0];
  assert.equal(m.name, "digitalfrontier." + a.id, "name is digitalfrontier.<id>");
  assert.match(a.command, /^[a-zA-Z0-9._-]+$/, "bare command");
  assert.equal(a.command, a.id, "command equals id");
  assert.ok(!("inputLine" in a), "no own agent.inputLine");
  assert.ok(!("main" in m), "no m.main");
  assert.deepEqual(Object.keys(m.contributes).sort(), ["agents", "skills"], "only agents and skills in contributes");
});

test("pure helpers reject adverse digests and malformed result shapes", () => {
  assert.equal(hex64(SDK_PKG_SHA), true);
  assert.equal(hex64(SDK_PKG_SHA.toUpperCase()), false);
  assert.equal(hex64(SDK_PKG_SHA.slice(0, 63)), false);
  assert.equal(hex64("g".repeat(64)), false);
  assert.equal(digest(Buffer.from("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(shapeProblems({ ok: true, errors: [], warnings: [] }), 0);
  assert.equal(shapeProblems({ ok: false, errors: ["e"], warnings: [] }), 0);
  assert.equal(shapeProblems({ ok: true }), 1);
  assert.equal(shapeProblems({ ok: "yes", errors: [], warnings: [] }), 1);
  assert.equal(shapeProblems({ ok: true, errors: [1], warnings: [] }), 1);
  assert.equal(shapeProblems(null), 1);
});
