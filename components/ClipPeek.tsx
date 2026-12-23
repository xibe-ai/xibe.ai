"use client";

import { useEffect } from "react";
import { loadClip as load, rowHtml as segsHtml, siteTheme, timeline, type Clip } from "@/lib/clip-load";

/**
 * ClipPeek — hover (or focus, or tap) anything marked data-clip in the docs
 * and a small window plays that clip: a short recording of the real xibe
 * doing what the text describes (scripts/demo-clips.mjs). Clips load only
 * when asked for, follow the site theme, loop while you look, and stop the
 * moment you leave. One delegated listener; nothing runs until you hover.
 */

const STD_COLS = 84, STD_ROWS = 24;   // the docs clips' standard size (scripts/demo-clips.mjs SIZE)
const INTENT_MS = 400;                // the pointer rests this long on a key before its clip opens: passing over a column of keys opens nothing

export function ClipPeek() {
  useEffect(() => {
    const pop = document.createElement("div");
    pop.className = "clip-peek";
    pop.setAttribute("role", "tooltip");
    pop.hidden = true;
    pop.innerHTML =
      `<div class="clip-peek-head"><span class="clip-peek-mark">▌</span> xibe <span class="clip-peek-title"></span><button type="button" class="clip-peek-close" aria-label="Close the recording">close</button></div>` +
      `<div class="replay clip-peek-term"><div class="replay-screen"><div class="replay-grid"></div></div></div>`;
    document.body.append(pop);
    const grid = pop.querySelector<HTMLDivElement>(".replay-grid")!;
    const titleEl = pop.querySelector<HTMLSpanElement>(".clip-peek-title")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    let current: HTMLElement | null = null;
    let showTimer = 0, hideTimer = 0, raf = 0, token = 0, shownAt = 0;

    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };

    // the clip's screen: its last `rows` lines, every frame up to `upto`
    const draw = (clip: Clip, rows: (string | undefined)[]) => {
      const s = clip.screen;
      const top = Math.max(0, rows.length - s.rows);
      let html = "";
      for (let y = top; y < top + s.rows; y++) html += `<div>${rows[y] ?? ""}</div>`;
      grid.innerHTML = html;
    };
    const rowHtml = segsHtml;

    const play = (clip: Clip, my: number) => {
      const s = clip.screen;
      grid.style.setProperty("--cols", String(s.cols));
      grid.style.setProperty("--rows", String(s.rows));
      // One window height for every clip: the standard 84×24 recording's.
      // A taller recording (34, 40 rows) gets smaller cells instead of a
      // bigger window, so the popup never jumps size or runs off the screen.
      // On a phone the cells keep a readable size instead and the screen pans (site.css).
      grid.style.removeProperty("--cw");
      grid.style.width = grid.style.marginInline = "";
      if (s.rows > STD_ROWS && innerWidth > 720) {
        const box = grid.parentElement!, cs = getComputedStyle(box);
        const inner = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const maxH = STD_ROWS * 2 * (inner / STD_COLS);
        const cw = maxH / (2 * s.rows);
        grid.style.setProperty("--cw", `${cw.toFixed(3)}px`);
        grid.style.width = `${(cw * s.cols).toFixed(1)}px`;
        grid.style.marginInline = "auto";
      }
      grid.style.color = s.fg ?? "";
      grid.style.background = s.bg ?? "";
      const { due, end } = timeline(s);
      let rows: (string | undefined)[] = [];
      let i = 0, t0 = performance.now();
      const apply = (n: number) => { for (const [y, segs] of s.frames[n][1]) rows[y] = rowHtml(clip, segs); };
      if (reduce) { for (let n = 0; n < s.frames.length; n++) apply(n); draw(clip, rows); return; }
      const loop = (now: number) => {
        if (my !== token) return;
        const el = now - t0;
        // hold the last frame, then loop; a one-row clip (a thinking animation) loops straight on
        if (el > end + (s.rows === 1 ? 0 : 1800)) { rows = []; i = 0; t0 = now; }
        const tick = (Math.min(el, end) * s.fps) / 1000;
        let changed = false;
        while (i < s.frames.length && due[i] <= tick) { apply(i++); changed = true; }
        if (changed) draw(clip, rows);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    };

    const place = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const w = Math.min(560, innerWidth - 16);
      pop.style.width = `${w}px`;
      const h = pop.offsetHeight || w * 0.62;
      const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
      // above the word if it fits (reading down a table, what is above has
      // been read; below would cover the rows you are about to read), else
      // below; if neither, as close as it can get while staying on screen
      const nav = 60;   // the sticky header
      const fitsBelow = r.bottom + 8 + h <= innerHeight, fitsAbove = r.top - 8 - h >= nav;
      let top = fitsAbove || !fitsBelow ? r.top - 8 - h : r.bottom + 8;
      top = Math.max(8, Math.min(top, innerHeight - h - 8));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
    };

    const show = (el: HTMLElement) => {
      const id = el.dataset.clip;
      if (!id) return;
      clearTimeout(hideTimer);
      if (current === el && !pop.hidden) return;
      current = el;
      shownAt = performance.now();
      const my = ++token;
      stop();
      titleEl.textContent = el.tagName === "KBD" ? `· ${el.textContent}` : "";
      grid.innerHTML = "";
      pop.hidden = false;
      pop.dataset.loading = "";
      place(el);
      load(id, siteTheme()).then((clip) => {
        if (my !== token) return;
        delete pop.dataset.loading;
        if (!titleEl.textContent) titleEl.textContent = "";
        play(clip, my);
        place(el);
      }, () => { if (my === token) hide(true); });
    };
    const hide = (now = false) => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      const go = () => { token++; stop(); pop.hidden = true; current = null; };
      if (now) go(); else hideTimer = window.setTimeout(go, 160);
    };

    const target = (e: Event) => (e.target as HTMLElement | null)?.closest?.<HTMLElement>("[data-clip]") ?? null;
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = target(e);
      if (el) { clearTimeout(showTimer); showTimer = window.setTimeout(() => show(el), pop.hidden ? INTENT_MS : 120); }
      else if (pop.contains(e.target as Node)) clearTimeout(hideTimer);
    };
    const onOut = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const to = e.relatedTarget as Node | null;
      if (target(e) || pop.contains(e.target as Node)) {
        if (to && (pop.contains(to) || (current && current.contains(to)))) return;
        clearTimeout(showTimer);
        hide();
      }
    };
    const onFocus = (e: FocusEvent) => { const el = target(e); if (el) show(el); };
    const onBlur = (e: FocusEvent) => { if (target(e)) hide(); };
    const onClick = (e: MouseEvent) => {
      const el = target(e);
      // a tap focuses (which opens it) and then clicks: only a later click closes
      if (el) { e.preventDefault(); if (current === el && !pop.hidden && performance.now() - shownAt > 500) hide(true); else show(el); }
      else if ((e.target as HTMLElement | null)?.closest?.(".clip-peek-close")) hide(true);
      else if (!pop.contains(e.target as Node) && !pop.hidden) hide(true);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !pop.hidden) hide(true); };
    const onScroll = () => { if (current && !pop.hidden) place(current); };
    const mo = new MutationObserver(() => { if (current && !pop.hidden) { const el = current; current = null; show(el); } });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      hide(true);
      mo.disconnect();
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      pop.remove();
    };
  }, []);
  return null;
}
