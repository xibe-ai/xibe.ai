#!/usr/bin/env node
// sync-content.mjs — pull ALL site content (blog + SEO landing pages) from the
// xibe repo, so the xibe.ai site is a pure rendering runtime with zero
// hand-authored content. This is the sibling of sync-docs.mjs (which handles
// docs/website/*.md); together they make the xibe repo the single source of
// truth for everything on the site.
//
// Source of truth in the xibe repo:  docs/website/content/<section>/*.md
//   • blog/          → content/blog/
//   • compare/       → content/compare/
//   • guides/        → content/guides/
//   • alternatives/  → content/alternatives/
//
// Source resolution, in order (same contract as sync-docs.mjs):
//   1. XIBE_CONTENT_DIR env var (absolute path to docs/website/content)
//   2. (no implicit local checkout: see localBase)
//   3. GitHub (raw.githubusercontent.com + contents API) at XIBE_DOCS_REF
//
// NEVER hard-fails the deploy: on any error per section it leaves the committed
// content in place and moves on, so a network blip can't take the site down.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { markStale } from "./stale.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const REF = process.env.XIBE_DOCS_REF || "master";
const REPO = "xibe-ai/xibe";
const BASE_PATH = "docs/website/content";
const RAW = `https://raw.githubusercontent.com/${REPO}/${REF}/${BASE_PATH}`;
const API = `https://api.github.com/repos/${REPO}/contents/${BASE_PATH}`;

// The content sections we sync, in source → destination mapping.
const SECTIONS = ["blog", "compare", "guides", "alternatives", "pages"];

function log(msg) {
  console.log(`   [sync-content] ${msg}`);
}

// ── source resolvers ─────────────────────────────────────────────────────────
function localBase() {
  if (process.env.XIBE_CONTENT_DIR && existsSync(process.env.XIBE_CONTENT_DIR)) {
    return process.env.XIBE_CONTENT_DIR;
  }
  // No implicit local CHECKOUT -- that is how the site built from a
  // 132-commit-stale box. But a fresh sparse CLONE is exactly what we want:
  // it IS the remote repo, just materialised on disk.
  //
  // Preferred over the contents API because that API is 60 req/h
  // unauthenticated and this script calls it once PER SECTION, then falls back
  // to "committed content" -- a tracked, stale copy that `git reset --hard`
  // restores every deploy. That is why published pages went stale while every
  // run logged success.
  try {
    const dir = mkdtempSync(join(tmpdir(), "xibe-content-"));
  // /tmp is RAM-backed here: never leave a clone behind (775 had piled up, 7.5 GB)
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
    const run = (args, cwd) =>
      execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        timeout: 120000,
        stdio: ["ignore", "pipe", "ignore"],
      });
    run([
      "clone", "--depth", "1", "--filter=blob:none", "--sparse",
      "--branch", REF, `https://github.com/${REPO}.git`, dir,
    ]);
    run(["sparse-checkout", "set", BASE_PATH], dir);
    return join(dir, BASE_PATH);
  } catch (e) {
    // Never silent. This catch previously discarded the reason, which hid a
    // missing-import ReferenceError as "the clone just didn't happen" and sent
    // the script to the rate-limited API instead.
    log(`clone failed (${String(e.message || e).split("\n")[0]}) — falling back to the API`);
    return null;
  }
}

function fromLocalSection(base, section) {
  const dir = join(base, section);
  if (!existsSync(dir)) return null;
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .map((name) => ({ name, content: readFileSync(join(dir, name), "utf8") }));
}

async function fromGitHubSection(section) {
  const listRes = await fetch(`${API}/${section}?ref=${REF}`, {
    headers: { "User-Agent": "xibe-site-sync", Accept: "application/vnd.github+json" },
  });
  if (listRes.status === 404) return null; // section doesn't exist upstream yet
  if (!listRes.ok) throw new Error(`GitHub API ${listRes.status}`);
  const entries = await listRes.json();
  const names = entries
    .filter((e) => e.type === "file" && e.name.endsWith(".md") && e.name !== "README.md")
    .map((e) => e.name);
  const out = [];
  for (const name of names) {
    const r = await fetch(`${RAW}/${section}/${name}`, {
      headers: { "User-Agent": "xibe-site-sync" },
    });
    if (!r.ok) throw new Error(`fetch ${section}/${name} → ${r.status}`);
    out.push({ name, content: await r.text() });
  }
  return out;
}

// ── write a section's files, replacing wholesale so deletions propagate ───────
function writeSection(section, files) {
  const outDir = join(ROOT, "content", section);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const f of files) writeFileSync(join(outDir, f.name), f.content);
}

// ── main ─────────────────────────────────────────────────────────────────────
const base = localBase();
if (base) log(`source: local ${base}`);
else log(`source: GitHub ${REPO}@${REF} (${BASE_PATH})`);

let synced = 0;
let skipped = 0;
for (const section of SECTIONS) {
  try {
    const files = base
      ? fromLocalSection(base, section)
      : await fromGitHubSection(section);
    if (files === null) {
      // Section not present upstream yet → keep whatever is committed.
      log(`${section}: not in source yet — keeping committed content`);
      skipped++;
      continue;
    }
    if (files.length === 0) {
      log(`${section}: source is empty — keeping committed content`);
      skipped++;
      continue;
    }
    writeSection(section, files);
    log(`${section}: synced ${files.length} file(s)`);
    synced++;
  } catch (err) {
    markStale(`content/${section}`);
    console.warn(`   [sync-content] ${section}: SKIPPED (${err.message}); using committed content`);
    skipped++;
  }
}

log(`done — ${synced} section(s) synced, ${skipped} left as committed`);
process.exit(0);
