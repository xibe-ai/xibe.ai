"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useReturnFocus } from "@/lib/return-focus";
import { activeScheme, applyScheme, currentScheme, isLight, parseThemes, type Scheme } from "@/lib/scheme";
import { track } from "@/lib/analytics";

// xibe's theme browser, on the site: every scheme xibe ships, filtered
// as you type, previewed live as the arrow keys move the selection (the page
// behind is the preview; hovering only highlights), Enter or a click keeps it,
// Esc puts back what you had. Opened with `t`, from the palette, or the nav's
// theme button.
//
// Built to stay instant with 617 rows on a slow phone:
//   - only the rows in view are in the DOM (fixed-height rows, windowed by
//     the list's scrollTop): ~12 elements, not 617
//   - keeping the selection in view is arithmetic on scrollTop, never
//     scrollIntoView (which forced a layout of the whole page: 360 ms a press)
//   - holding an arrow previews at most once per frame, and the selection
//     moves immediately while the page catches up
//   - the theme list is parsed once per visit and filtered with lowercase
//     names and brightness worked out up front
type Row = { name: string; lower: string; light: boolean; scheme: Scheme | null; base?: "dark" | "light"; label?: string };

const ROW = 40;          // px; must match .theme-picker .cmdk-item in site.css
const OVERSCAN = 4;

let cache: Promise<Row[]> | null = null;
let loaded: Row[] | null = null;            // the list once parsed, for a synchronous first render
export const loadThemes = () =>
  (cache ??= fetch("/themes.json")
    .then((r) => r.json())
    .then(parseThemes)
    .then((list) => (loaded = list.map((s) => ({ name: s.name, lower: s.name.toLowerCase(), light: isLight(s), scheme: s }))))
    .catch(() => { cache = null; return []; }));

const BASE: Row[] = [
  { name: "xibe dark", lower: "xibe dark", light: false, label: "the site's own (Flexoki)", scheme: null, base: "dark" },
  { name: "xibe light", lower: "xibe light", light: true, label: "the site's own (Flexoki)", scheme: null, base: "light" },
];

const Item = memo(function Item({ r, i, sel, current, onPick }: { r: Row; i: number; sel: boolean; current: boolean; onPick: (i: number, touch: boolean) => void }) {
  const s = r.scheme;
  return (
    <button
      id={`theme-${i}`}
      className={`cmdk-item${sel ? " sel" : ""}`}
      role="option"
      aria-selected={sel}
      style={{ transform: `translateY(${i * ROW}px)` }}
      // the page changes theme only on the arrow keys (or a tap): the pointer
      // passing over the list just highlights a row
      onPointerDown={(e) => ((e.currentTarget as HTMLElement).dataset.touch = e.pointerType !== "mouse" ? "1" : "")}
      onClick={(e) => onPick(i, (e.currentTarget as HTMLElement).dataset.touch === "1")}
    >
      <span className="cmdk-title">
        {r.name}{r.label && <span className="cmdk-parent"> · {r.label}</span>}
        {current && <span className="theme-current" aria-label="current"> ✓</span>}
      </span>
      {sel && <span className="theme-keep" aria-hidden="true">tap to keep</span>}
      <span className="theme-swatch" aria-hidden="true" style={s ? { background: s.background, borderColor: s.border } : undefined} data-base={r.base}>
        {s && [s.accent, s.info, s.secondary, s.warning, s.primary].map((c, j) => <i key={j} style={{ background: c }} />)}
      </span>
    </button>
  );
});

// the row of the scheme in force: the picker opens ON it, so opening never
// changes what you see
function startIndex(rows: Row[]): number {
  let cur: string | null = null;
  try { cur = currentScheme(); } catch {}
  if (cur) { const i = rows.findIndex((r) => r.name === cur); if (i >= 0) return i; }
  return document.documentElement.getAttribute("data-theme") === "light" ? 1 : 0;
}

export function ThemePicker({ onClose }: { onClose: () => void }) {
  const [all, setAll] = useState<Row[]>(() => loaded ?? []);
  const [q, setQ] = useState("");
  const [sel, setSelRaw] = useState(() => startIndex([...BASE, ...(loaded ?? [])]));
  const [nudge, setNudge] = useState(0);        // re-preview the same index (a tap on the selected row)
  const setSel: typeof setSelRaw = (v) => { setSelRaw(v); setNudge((n) => n + 1); };
  // the page previews a row only after the arrow keys (or a tap) moved to it:
  // not on opening, not while typing a filter
  const navigated = useRef(false);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(480);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const before = useRef<{ css: string; theme: string; scheme: string | null } | null>(null);
  const kept = useRef(false);
  useReturnFocus(true);

  useEffect(() => {
    const d = document.documentElement;
    before.current = { css: d.style.cssText, theme: d.getAttribute("data-theme") || "dark", scheme: currentScheme() };
    if (!loaded) void loadThemes().then((l) => { setAll(l); setSel(startIndex([...BASE, ...l])); });
    // on a touch screen, don't throw the keyboard up over the preview
    if (!matchMedia("(hover: none)").matches) input.current?.focus();
    return () => {
      cancelAnimationFrame(previewRaf.current);
      if (kept.current || !before.current) return;
      d.style.cssText = before.current.css;              // Esc / click away: undo the preview
      d.classList.toggle("has-scheme", !!before.current.css);
      d.setAttribute("data-theme", before.current.theme);
      window.__xibeScheme = undefined;                // back to what's stored
      window.dispatchEvent(new CustomEvent("xibe:scheme-change", { detail: activeScheme() }));
    };
  }, []);

  // the scheme in force when the picker opened (✓ in the list)
  const current = before.current?.scheme ?? (before.current?.theme === "light" ? "xibe light" : "xibe dark");

  const rows = useMemo<Row[]>(() => {
    // words match the name; "dark" and "light" also match how bright a scheme
    // is, so "light nord" finds the light Nords whatever they're called
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [...BASE, ...all];
    const hit = (r: Row) => words.every((w) => r.lower.includes(w) || (w === "light" && r.light) || (w === "dark" && !r.light));
    return [...BASE.filter(hit), ...all.filter(hit)];
  }, [q, all]);

  // a new filter starts at its first match, without previewing it
  const firstQ = useRef(true);
  useEffect(() => {
    if (firstQ.current) { firstQ.current = false; return; }
    navigated.current = false;
    setSel(0);
  }, [q]);

  // phones: follow the visual viewport, so the keyboard (opened by tapping
  // the filter) lifts the sheet instead of covering it
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vv = window.visualViewport, el = overlay.current;
    if (!vv || !el) return;
    const fit = () => {
      el.style.setProperty("--vv-h", `${vv.height}px`);
      el.style.setProperty("--vv-top", `${vv.offsetTop}px`);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
  }, []);

  // the visible window of rows
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    setHeight(el.clientHeight);
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // keep the selection in view: plain scrollTop arithmetic, no layout of the page
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const y = sel * ROW;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ROW > el.scrollTop + el.clientHeight) el.scrollTop = y + ROW - el.clientHeight;
  }, [sel]);

  // preview the selection, at most once per frame (holding an arrow key
  // moves the highlight every repeat; the page repaints as fast as it can)
  const previewRaf = useRef(0);
  useEffect(() => {
    cancelAnimationFrame(previewRaf.current);
    const r = rows[sel];
    if (!r || !navigated.current) return;
    previewRaf.current = requestAnimationFrame(() => applyScheme(r.scheme, r.base, false));
  }, [sel, rows, nudge]);

  const keep = (r: Row | undefined) => {
    if (!r) return;
    cancelAnimationFrame(previewRaf.current);
    kept.current = true;
    applyScheme(r.scheme, r.base, true);
    track("theme-pick", { scheme: r.name });
    onClose();
  };
  const rowsRef = useRef(rows); rowsRef.current = rows;
  const selRef = useRef(sel); selRef.current = sel;
  const onPick = useMemo(() => (i: number, touch: boolean) => {
    // touch: the first tap on a row previews it, a tap on the row being
    // previewed keeps it (a filtered list's first row is selected but not yet
    // previewed, so it needs the preview tap too)
    if (touch && !(navigated.current && i === selRef.current)) { navigated.current = true; setSel(i); }
    else keep(rowsRef.current[i]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = Math.max(0, Math.floor(top / ROW) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((top + height) / ROW) + OVERSCAN);
  const go = (i: number) => { navigated.current = true; setSel(Math.min(rows.length - 1, Math.max(0, i))); };
  const move = (d: number) => { navigated.current = true; setSel((s) => Math.min(rows.length - 1, Math.max(0, s + d))); };

  return (
    <div ref={overlay} className="cmdk-overlay theme-overlay" onClick={onClose}>
      <div className="cmdk theme-picker" role="dialog" aria-modal="true" aria-label="Theme" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-inputrow">
          <span className="cmdk-prompt" aria-hidden="true">theme</span>
          <input
            ref={input}
            className="cmdk-input"
            aria-label="Filter themes"
            placeholder={all.length ? `filter ${all.length} schemes` : "loading…"}
            value={q}
            role="combobox"
            aria-expanded="true"
            aria-controls="theme-results"
            aria-activedescendant={rows[sel] ? `theme-${sel}` : undefined}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) { e.preventDefault(); move(1); }
              else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) { e.preventDefault(); move(-1); }
              else if (e.key === "PageDown") { e.preventDefault(); move(10); }
              else if (e.key === "PageUp") { e.preventDefault(); move(-10); }
              else if (e.key === "Home" && !q) { e.preventDefault(); go(0); }
              else if (e.key === "End" && !q) { e.preventDefault(); go(rows.length - 1); }
              else if (e.key === "Enter") { e.preventDefault(); keep(rows[sel]); }
              else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
            }}
          />
          <kbd className="cmdk-esc">esc</kbd>
        </div>
        <div className="cmdk-results theme-results" id="theme-results" ref={list} role="listbox" aria-label="Themes"
          onScroll={(e) => setTop((e.currentTarget as HTMLElement).scrollTop)}>
          {all.length > 0 && rows.length === 0 && <div className="cmdk-empty">no scheme matches</div>}
          <div className="theme-space" style={{ height: rows.length * ROW }}>
            {rows.slice(first, last).map((r, k) => {
              const i = first + k;
              return <Item key={r.name} r={r} i={i} sel={i === sel} current={r.name === current} onPick={onPick} />;
            })}
          </div>
        </div>
        <div className="cmdk-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> preview</span>
          <span><kbd>↵</kbd> keep</span>
          <span><kbd>esc</kbd> put back</span>
        </div>
      </div>
    </div>
  );
}
