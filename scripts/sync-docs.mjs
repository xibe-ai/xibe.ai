#!/usr/bin/env node
// Sync the docs source of truth (xibe repo: docs/website/*.md) into this
// site's content/docs/, then regenerate lib/docs-nav.generated.ts (the sidebar
// order derived from frontmatter). Run by deploy.sh before `next build`.
//
// Source resolution, in order:
//   1. XIBE_DOCS_DIR env var (an absolute path to a docs/website dir)
//   2. (no implicit local checkout: see the note in main())
//   3. GitHub (raw.githubusercontent.com) at XIBE_DOCS_REF (default: master)
//
// Never hard-fails the deploy: on any error it leaves the committed content/docs
// and committed nav in place and exits 0 with a warning, so a network blip can't
// take the site down.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { markStale } from "./stale.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const OUT_DIR = join(ROOT, "content", "docs");
const NAV_OUT = join(ROOT, "lib", "docs-nav.generated.ts");

const REF = process.env.XIBE_DOCS_REF || "master";
const REPO = "xibe-ai/xibe";
const RAW = `https://raw.githubusercontent.com/${REPO}/${REF}/docs/website`;
const API = `https://api.github.com/repos/${REPO}/contents/docs/website?ref=${REF}`;

const SECTION_ORDER = [
  "Getting Started",
  "User Manual",
  "Tools",
  "Advanced",
  "Help",
];

function log(msg) {
  console.log(`   [sync-docs] ${msg}`);
}

// ── 1. gather the markdown files (name -> content) ───────────────────────────
async function fromLocal(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md");
  return files.map((name) => ({ name, content: readFileSync(join(dir, name), "utf8") }));
}

async function fromGitHub() {
  const listRes = await fetch(API, {
    headers: { "User-Agent": "xibe-site-sync", Accept: "application/vnd.github+json" },
  });
  if (!listRes.ok) throw new Error(`GitHub API ${listRes.status}`);
  const entries = await listRes.json();
  const mdNames = entries
    .filter((e) => e.type === "file" && e.name.endsWith(".md") && e.name !== "README.md")
    .map((e) => e.name);
  const out = [];
  for (const name of mdNames) {
    const r = await fetch(`${RAW}/${name}`, { headers: { "User-Agent": "xibe-site-sync" } });
    if (!r.ok) throw new Error(`fetch ${name} → ${r.status}`);
    out.push({ name, content: await r.text() });
  }
  return out;
}


// Clone the repo and read docs/website off disk.
//
// Preferred over the contents API because that API is 60 req/h
// unauthenticated and its failure path here was "use committed content" --
// which is a tracked, months-stale copy that `git reset --hard` restores every
// deploy. The site served a pre-claybin /docs/sandboxing/ for exactly that
// reason, logging SKIPPED on every run.
//
// A sparse shallow clone is one request, no auth, no limit, and no partial
// state: either we have every file or we throw.
function fromClone() {
  const dir = mkdtempSync(join(tmpdir(), "xibe-docs-"));
  // /tmp is RAM-backed here: never leave a clone behind (775 had piled up, 7.5 GB)
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  const run = (args, cwd) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      timeout: 120000,
      stdio: ["ignore", "pipe", "ignore"],
    });
  // blobless (no --depth): full commit history, file contents only for the
  // sparse docs dir — so each page's real last-modified date is available
  run([
    "clone", "--filter=blob:none", "--sparse", "--single-branch",
    "--branch", REF, `https://github.com/${REPO}.git`, dir,
  ]);
  run(["sparse-checkout", "set", "docs/website"], dir);
  log(`source: git clone ${REPO}@${REF} (sparse)`);
  writeDocDates(dir, run);
  return fromLocal(join(dir, "docs", "website"));
}

// docs/website/<file>.md → ISO date of its last commit, for the sitemap's
// <lastmod>. A real date (instead of "now" on every deploy) is what makes
// search engines trust the field and recrawl what actually changed.
function writeDocDates(dir, run) {
  try {
    const out = run(["log", "--format=@%cI %H", "--name-only", "--", "docs/website"], dir);
    const dates = {};
    const commits = {};
    let cur = "", hash = "";
    for (const line of out.split("\n")) {
      if (line.startsWith("@")) [cur, hash] = line.slice(1).split(" ");
      else if (line.startsWith("docs/website/") && line.endsWith(".md")) {
        const name = line.slice("docs/website/".length);
        if (!name.includes("/") && !dates[name]) { dates[name] = cur; commits[name] = hash; }   // newest first
      }
    }
    writeFileSync(join(ROOT, "lib", "docs-dates.generated.json"), JSON.stringify(dates, null, 1) + "\n");
    log(`doc dates: ${Object.keys(dates).length} files`);
    // the first release whose tag contains each page's last change: the page
    // describes that version. Not yet tagged → it describes what's on master.
    const shipped = {};
    for (const [name, h] of Object.entries(commits)) {
      let tag = "";
      try { tag = run(["describe", "--contains", "--match", "v[0-9]*", h], dir).trim().replace(/[~^].*$/, ""); } catch {}
      shipped[name] = tag || "master";
    }
    writeFileSync(join(ROOT, "lib", "docs-versions.generated.json"), JSON.stringify(shipped, null, 1) + "\n");
    log(`doc versions: ${Object.values(shipped).filter((v) => v !== "master").length} tagged`);
  } catch (e) {
    log(`doc dates skipped (${e.message.split("\n")[0]})`);
  }
}

async function gather() {
  if (process.env.XIBE_DOCS_DIR && existsSync(process.env.XIBE_DOCS_DIR)) {
    log(`source: local dir ${process.env.XIBE_DOCS_DIR}`);
    return fromLocal(process.env.XIBE_DOCS_DIR);
  }
  // No implicit sibling-checkout source: the site must not build from
  // whatever happens to be on the build host. That preference is why
  // /docs/sandboxing/ served a pre-claybin page for days while master's copy
  // was current -- the local checkout was 132 commits behind and every deploy
  // still reported OK. XIBE_DOCS_DIR above remains for local iteration.
  // Clone first: no API, no rate limit. Only fall back to the contents API
  // if git itself is unusable.
  try {
    return fromClone();
  } catch (e) {
    log(`clone failed (${e.message.split("\n")[0]}) — trying the contents API`);
  }
  log(`source: GitHub API ${REPO}@${REF}`);
  return fromGitHub();
}

// ── 2. minimal frontmatter parse (matches lib/docs.ts) ───────────────────────
function parseFrontmatter(raw) {
  const m = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  const data = {};
  if (m) {
    for (const line of m[1].split("\n")) {
      const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
      if (!kv) continue;
      let v = kv[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
        v = v.slice(1, -1);
      data[kv[1]] = v;
    }
  }
  return data;
}

// ── 3. build nav array from frontmatter ──────────────────────────────────────
function buildNav(docs) {
  const bySection = new Map();
  for (const d of docs) {
    const fm = parseFrontmatter(d.content);
    const slug = fm.slug ?? d.name.replace(/\.md$/, "");
    const isIndex = d.name === "index.md" || slug === "";
    const item = {
      title: fm.title || slug,
      href: isIndex ? "/docs" : `/docs/${slug}`,
      section: fm.nav_section || "Advanced",
      order: Number(fm.nav_order ?? 999),
    };
    if (!bySection.has(item.section)) bySection.set(item.section, []);
    bySection.get(item.section).push(item);
  }
  const keys = [
    ...SECTION_ORDER.filter((s) => bySection.has(s)),
    ...[...bySection.keys()].filter((s) => !SECTION_ORDER.includes(s)),
  ];
  return keys.map((title) => ({
    title,
    items: bySection
      .get(title)
      .sort((a, b) => a.order - b.order)
      .map((i) => ({ title: i.title, href: i.href })),
  }));
}

function writeNav(nav) {
  const body = nav
    .map(
      (sec) =>
        `  {\n    title: ${JSON.stringify(sec.title)},\n    items: [\n` +
        sec.items
          .map((i) => `      { title: ${JSON.stringify(i.title)}, href: ${JSON.stringify(i.href)} },`)
          .join("\n") +
        `\n    ],\n  },`,
    )
    .join("\n");
  const out = `// AUTO-GENERATED by scripts/sync-docs.mjs from docs/website/*.md frontmatter.
// Do not edit by hand — change a doc's nav_section / nav_order instead.
// Committed so the site builds on a fresh checkout before the sync runs.

import type { NavSection } from "./site";

export const docsNav: NavSection[] = [
${body}
];
`;
  writeFileSync(NAV_OUT, out);
}

// ── main ─────────────────────────────────────────────────────────────────────
try {
  const docs = await gather();
  if (docs.length === 0) throw new Error("no docs found at source");

  // Replace content/docs wholesale so deletions in the source propagate.
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  for (const d of docs) writeFileSync(join(OUT_DIR, d.name), d.content);

  writeNav(buildNav(docs));
  log(`synced ${docs.length} docs → content/docs/ and regenerated docs-nav.generated.ts`);
} catch (err) {
  markStale("docs");
  console.warn(`   [sync-docs] SKIPPED (${err.message}); using committed content/docs + nav`);
  process.exit(0);
}

