import type { Metadata } from "next";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { markdownToHtml } from "@/lib/markdown";
import { applyTokens } from "@/lib/docs-tokens";
import { site } from "@/lib/site";
import { DocBody } from "@/components/DocBody";
import { ChangelogFilter } from "@/components/ChangelogFilter";

// The changelog is rendered straight from the xibe repo's CHANGELOG.md,
// synced into content/changelog.md on every deploy (scripts/sync-changelog.mjs).
// Zero hand-authoring — edit CHANGELOG.md in xibe-ai/xibe and it appears here.

export const metadata: Metadata = {
  title: { absolute: "Changelog · xibe — every release, added, changed, fixed" },
  description:
    "Release history for xibe — every version's added, changed, and fixed, straight from the repo's CHANGELOG.md.",
  alternates: { canonical: "/changelog" },
  openGraph: {
    title: "xibe changelog",
    description: "Every xibe release: added, changed, fixed.",
    url: `${site.url}/changelog`,
    images: [`${site.url}/opengraph-image`],
  },
  twitter: {
    card: "summary_large_image",
    title: "xibe changelog",
    description: "Every xibe release: added, changed, fixed.",
    images: [`${site.url}/twitter-image`],
  },
};

function loadChangelog(): string {
  const path = join(process.cwd(), "content", "changelog.md");
  if (!existsSync(path)) return "";
  let md = readFileSync(path, "utf8");
  // Drop the top-level "# Changelog" heading + intro line; the page supplies its
  // own <h1>, so we render from the first version section down.
  md = md.replace(/^#\s+Changelog\s*\n/, "").replace(/^All notable changes[^\n]*\n/m, "");
  // drop an empty [Unreleased] section; headings read "v0.9.51 · 2026-11-08"
  md = md.replace(/^## \[Unreleased\]\s*\n(?=## )/m, "");
  md = md.replace(/^## \[([^\]]+)\]\s*-\s*(\d{4}-\d\d-\d\d)\s*$/gm, "## v$1 · $2");
  // links written for the repo (docs/website/storage.md) go to that page here
  md = md.replace(/\]\((?:\.\/)?docs\/website\/([\w-]+)\.md(#[^)]*)?\)/g, (_m, name: string, hash = "") => `](/docs/${name === "index" ? "" : name + "/"}${hash})`);
  return md.trim();
}

// `git log --graph --oneline --decorate` for releases: the graph rail, the
// tag, the date, the first change's title, and how many entries each
// section has (+added ~changed !fixed), coloured the way git colours them.
type Entry = { version: string; date: string; id: string; title: string; added: number; changed: number; fixed: number };
const count = (sec: string, kind: string) => {
  const m = sec.match(new RegExp(`^### ${kind}\\s*\\n([\\s\\S]*?)(?=^### |(?![\\s\\S]))`, "m"));
  return m ? (m[1].match(/^[-*] /gm) ?? []).length : 0;
};
function logEntries(md: string): Entry[] {
  return md.split(/^(?=## v)/m).flatMap((sec) => {
    const h = sec.match(/^## v(\S+) · (\d{4}-\d\d-\d\d)/);
    if (!h) return [];
    const bullet = sec.match(/^[-*] (.+)$/m)?.[1] ?? "";
    const first = bullet.match(/^\*\*(.+?)\*\*/)?.[1] ?? bullet;
    const title = first.replace(/\*\*|`|\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[.:]$/, "");
    const id = `v${h[1]}-${h[2]}`.toLowerCase().replace(/[^\w\s-]/g, "");
    return [{ version: h[1], date: h[2], id, title, added: count(sec, "Added"), changed: count(sec, "Changed"), fixed: count(sec, "Fixed") }];
  });
}

// a title's [[Ctrl+E]] is a key, as in the entry it came from
const titleNodes = (title: string) =>
  title.split(/\[\[([^\]\n]+)\]\]/).map((part, i) => (i % 2 ? <kbd key={i}>{part}</kbd> : part));

export default function ChangelogPage() {
  const md = applyTokens(loadChangelog());
  // one <section> per release, so the filter can show and hide whole releases
  const html = markdownToHtml(md)
    .split(/(?=<h2 id=")/)
    .map((sec) => { const id = sec.match(/^<h2 id="([^"]+)"/)?.[1]; return id ? `<section class="rel" data-rel="${id}">${sec}</section>` : sec; })
    .join("");
  const log = logEntries(md);
  // every release with a section, dated or not (the oldest have no date and no row in the log)
  const releases = (html.match(/<section class="rel" data-rel="(?!unreleased")/g) ?? []).length;
  return (
    <div className="page changelog-page">
      <h1>Changelog</h1>
      <p className="lead">
        Every xibe release: added, changed, and fixed. Sourced live from{" "}
        <a href={`${site.github}/blob/master/CHANGELOG.md`} target="_blank" rel="noopener noreferrer">
          CHANGELOG.md
        </a>{" "}
        in the repo.
      </p>
      <ChangelogFilter total={releases} />
      <ol className="gitlog" aria-label="Releases">
        {log.map((e, i) => (
          <li key={e.version} data-rel={e.id}>
            <a href={`#${e.id}`}>
              <span className="gl-graph" aria-hidden="true">*</span>
              <span className="gl-tag">
                <span className="gl-deco">({i === 0 && <><span className="gl-head">HEAD</span>, </>}tag: </span>v{e.version}<span className="gl-deco">)</span>
              </span>
              <time dateTime={e.date}>{e.date}</time>
              <span className="gl-title">{titleNodes(e.title)}</span>
              <span className="gl-stat">
                {e.added > 0 && <span className="gl-add">+{e.added}<span className="sr-only"> added</span></span>}
                {e.changed > 0 && <span className="gl-chg">~{e.changed}<span className="sr-only"> changed</span></span>}
                {e.fixed > 0 && <span className="gl-fix">!{e.fixed}<span className="sr-only"> fixed</span></span>}
              </span>
            </a>
          </li>
        ))}
      </ol>
      <DocBody html={html} />
    </div>
  );
}
