// Build-time docs loader. Reads Markdown files from content/docs/ (synced from
// the xibe repo's docs/website/ by scripts/sync-docs.mjs), parses frontmatter,
// derives the sidebar nav from it, and renders each page to HTML. Mirrors
// lib/blog.ts — runs only at build time (static export), zero runtime deps.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { renderMarkdown, type MdHeading } from "./markdown";
import { applyTokens } from "./docs-tokens";
import { CLIPS } from "../scripts/demo-clips.mjs";

const DOCS_DIR = join(process.cwd(), "content", "docs");

// Canonical sidebar section order. A page's nav_section must be one of these;
// unknown sections are appended after, in first-seen order.
const SECTION_ORDER = [
  "Getting Started",
  "User Manual",
  "Tools",
  "Advanced",
  "Help",
] as const;

export type DocMeta = {
  slug: string; // URL segment; "" for the index (/docs)
  href: string; // "/docs" or "/docs/<slug>"
  title: string;
  description: string;
  navSection: string;
  navOrder: number;
};

export type Doc = DocMeta & { html: string; headings: MdHeading[]; source: string; file: string };

export type NavItem = { title: string; href: string };
export type NavSection = { title: string; items: NavItem[] };

function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const m = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: raw };
  const data: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    data[kv[1]] = v;
  }
  return { data, body: m[2] };
}


function loadDoc(filename: string): Doc {
  const raw = applyTokens(readFileSync(join(DOCS_DIR, filename), "utf8"));
  const { data, body } = parseFrontmatter(raw);
  const slug = data.slug ?? filename.replace(/\.md$/, "");
  const isIndex = filename === "index.md" || slug === "";
  // Many docs open by restating their frontmatter description as the first
  // paragraph; it's already shown as the lead, so drop the duplicate.
  const desc = (data.description || "").trim();
  const norm = (t: string) => t.replace(/[*_`]/g, "").replace(/\s+/g, " ").trim().replace(/\.$/, "").toLowerCase();
  const paras = body.replace(/^\s*#\s+.*\n/, "").trimStart().split(/\n\s*\n/);
  const content = desc && paras[0] && norm(paras[0]) === norm(desc) ? paras.slice(1).join("\n\n") : body;
  const md = renderMarkdown(content);
  return {
    slug: isIndex ? "" : slug,
    href: isIndex ? "/docs" : `/docs/${slug}`,
    title: data.title || slug,
    description: data.description || "",
    navSection: data.nav_section || "Advanced",
    navOrder: Number(data.nav_order ?? 999),
    html: md.html,
    headings: md.headings.filter((h) => h.level === 2 || h.level === 3),
    file: filename,
    // raw markdown for copy-page / LLMs: clips are a web-only effect. A clip
    // link keeps its text, a clip shown in the page becomes what it shows.
    source: `# ${data.title || slug}\n\n${desc ? desc + "\n\n" : ""}${content.replace(/^\s*#\s+.*\n/, "").trim().replace(/\[([^\]]+)\]\(clip:[a-z0-9-]+\)/g, "$1")
      .replace(/^:::clip[ \t]+([a-z0-9-]+)[ \t]*$/gm, (_m: string, id: string) => {
        const c = (CLIPS as Record<string, { title: string; caption?: string }>)[id];
        return c ? `_Recording: ${c.caption ?? c.title}_` : "";
      })}\n`,
  };
}

let cache: Doc[] | null = null;

export function getAllDocs(): Doc[] {
  if (cache) return cache;
  if (!existsSync(DOCS_DIR)) return (cache = []);
  const files = readdirSync(DOCS_DIR).filter((f) => f.endsWith(".md") && f !== "README.md");
  cache = files.map(loadDoc);
  return cache;
}

export function getDoc(slug: string): Doc | undefined {
  // slug is the joined [[...slug]] catch-all; "" (or undefined) → index.
  const s = slug ?? "";
  return getAllDocs().find((d) => d.slug === s);
}

// Every non-index slug, for generateStaticParams.
export function getDocSlugs(): string[] {
  return getAllDocs()
    .filter((d) => d.slug !== "")
    .map((d) => d.slug);
}

// Ordered, flattened list matching the sidebar — used for prev/next.
export function getDocsFlat(): DocMeta[] {
  return getDocsNav().flatMap((s) => s.items.map((it) => ({
    ...(getAllDocs().find((d) => d.href === it.href) as DocMeta),
  })));
}

// Build the sidebar sections from frontmatter. Sections follow SECTION_ORDER;
// items within a section sort by navOrder.
export function getDocsNav(): NavSection[] {
  const docs = getAllDocs();
  const bySection = new Map<string, Doc[]>();
  for (const d of docs) {
    if (!bySection.has(d.navSection)) bySection.set(d.navSection, []);
    bySection.get(d.navSection)!.push(d);
  }
  const sectionKeys = [
    ...SECTION_ORDER.filter((s) => bySection.has(s)),
    ...[...bySection.keys()].filter((s) => !SECTION_ORDER.includes(s as never)),
  ];
  return sectionKeys.map((title) => ({
    title,
    items: bySection
      .get(title)!
      .slice()
      .sort((a, b) => a.navOrder - b.navOrder)
      .map((d) => ({ title: d.title, href: d.href })),
  }));
}

export function getAdjacentDocs(href: string): { prev?: DocMeta; next?: DocMeta } {
  const flat = getDocsFlat();
  const i = flat.findIndex((d) => d.href === href);
  if (i === -1) return {};
  return { prev: flat[i - 1], next: flat[i + 1] };
}

// The source path in the xibe repo, for the "Edit this page" link.
export function docSourcePath(slug: string): string {
  return `docs/website/${slug === "" ? "index" : slug}.md`;
}
