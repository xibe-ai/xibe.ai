#!/usr/bin/env node
// Check every link in the built site (out/): a page that does not exist, or an
// #anchor no heading on the target page has. Run after `next build`:
//
//   node scripts/check-links.mjs            # the pages; exit 1 on a dead link
//   node scripts/check-links.mjs --external # also fetch the links that leave the site
//
// Docs are written in another repo (xibe-ai/xibe docs/website), where a
// renamed heading silently breaks every link to it. This is what notices.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "out");
if (!existsSync(OUT)) { console.error("no out/: run `next build` first"); process.exit(2); }

const pages = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== "_next") walk(p); }
    else if (f === "index.html") pages.push(p);
  }
})(OUT);

const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) {
    const html = existsSync(file) ? readFileSync(file, "utf8") : null;
    cache.set(file, html && { html, ids: new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])) });
  }
  return cache.get(file);
};
// /docs/tools/ → out/docs/tools/index.html; a file (install.sh, llms.txt) as it is
const target = (path) => {
  const p = join(OUT, decodeURIComponent(path));
  if (existsSync(p) && statSync(p).isFile()) return { file: p, page: false };
  return { file: join(p, "index.html"), page: true };
};

const dead = new Set(), external = new Map();
for (const file of pages) {
  const from = "/" + file.slice(OUT.length + 1).replace(/index\.html$/, "");
  if (from.startsWith("/404")) continue;
  const body = load(file).html.replace(/<script[\s\S]*?<\/script>/g, "");
  for (const m of body.matchAll(/<a\s[^>]*?href="([^"]+)"/g)) {
    const href = m[1].replace(/&amp;/g, "&");
    if (/^(mailto:|tel:|javascript:)/.test(href)) continue;
    const u = new URL(href, "https://site.invalid" + from);
    if (u.origin !== "https://site.invalid") { if (!external.has(u.href)) external.set(u.href, from); continue; }
    const t = target(u.pathname);
    const doc = t.page ? load(t.file) : existsSync(t.file);
    if (!doc) { dead.add(`${from} → ${u.pathname} (no such page)`); continue; }
    if (t.page && u.hash.length > 1 && !doc.ids.has(decodeURIComponent(u.hash.slice(1)))) dead.add(`${from} → ${u.pathname}${u.hash} (no such anchor)`);
  }
}
console.log(`${pages.length} pages, ${dead.size} dead internal link(s)`);
for (const d of [...dead].sort()) console.log("  " + d);

let deadExt = 0;
if (process.argv.includes("--external")) {
  const UA = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36" };
  const get = async (u, method) => { try { return (await fetch(u, { method, headers: UA, redirect: "follow", signal: AbortSignal.timeout(15000) })).status; } catch { return 0; } };
  const list = [...external.entries()];
  let i = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (i < list.length) {
      const [u, from] = list[i++];
      let s = await get(u, "HEAD");
      if (s !== 200) s = await get(u, "GET");
      // 404 and 410 are a dead link; 403/429/0 are a site refusing a script, not a verdict
      if (s === 404 || s === 410) { deadExt++; console.log(`  ${s} ${u}  (on ${from})`); }
    }
  }));
  console.log(`${list.length} external links, ${deadExt} dead`);
}
process.exit(dead.size || deadExt ? 1 : 0);
