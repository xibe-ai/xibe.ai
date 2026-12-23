// Loading a docs clip in the browser (public/clips/<id>[-light].json) and the
// pieces every clip player shares: ClipPeek (the hover window) and ClipInline
// (a clip shown in the page with `:::clip <id>`).
import { GLYPH_CSS, styleRule, type Screen, type Seg } from "@/lib/replay";

export type Clip = { screen: Screen; prefix: string; names: string[] };
export type ClipTheme = "dark" | "light";

const cache = new Map<string, Promise<Clip>>();
let sheetSeq = 0;
let glyphsIn = false;

function addCss(css: string) {
  const el = document.createElement("style");
  el.textContent = css;
  document.head.append(el);
}

/** The clip in this theme; fetched once, its styles added to the page once. */
export function loadClip(id: string, theme: ClipTheme): Promise<Clip> {
  const key = `${id}-${theme}`;
  if (!cache.has(key)) {
    cache.set(key, fetch(`/clips/${id}${theme === "light" ? "-light" : ""}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((screen: Screen) => {
        if (!glyphsIn) { addCss(GLYPH_CSS); glyphsIn = true; }
        const prefix = `k${++sheetSeq}_`;
        addCss(screen.styles.map((st, n) => styleRule(n, st, prefix)).join(""));
        const names = screen.classes.map(([s, g]) => (g ? `${prefix}${s} g g${g}` : `${prefix}${s}`));
        return { screen, prefix, names };
      })
      .catch((e) => { cache.delete(key); throw e; }));
  }
  return cache.get(key)!;
}

export const siteTheme = (): ClipTheme => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** One screen row as HTML: its segments, placed on the cell grid. */
export const rowHtml = (clip: Clip, segs: Seg[]) =>
  segs.map(([c, w, t, ci]) =>
    `<span class="${clip.names[ci]}" style="left:${(c * 0.6).toFixed(1)}em;width:${(w * 0.6).toFixed(1)}em">${esc(t)}</span>`).join("");

/** When each frame is due, in ticks from the start, and the clip's length in ms. */
export function timeline(s: Screen): { due: Float64Array; end: number } {
  const due = new Float64Array(s.frames.length);
  for (let n = 1, acc = 0; n < s.frames.length; n++) due[n] = acc += s.frames[n][0];
  return { due, end: s.frames.length ? (due[s.frames.length - 1] * 1000) / s.fps : 0 };
}
