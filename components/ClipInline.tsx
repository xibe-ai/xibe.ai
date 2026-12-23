"use client";

import { useEffect } from "react";
import { loadClip, rowHtml, siteTheme, timeline, type Clip } from "@/lib/clip-load";

/**
 * ClipInline — plays the clips shown in the page (ClipFigure, `:::clip <id>`).
 * A clip starts when most of it is on screen and pauses when it leaves, loops
 * with a pause on its last screen, and follows the site theme. Its controls:
 * play/pause, restart, and the progress line, which is a slider (click or drag
 * it, or focus it and use the arrow keys). Where the frame is too narrow for
 * readable letters (a phone), the clip is shown at a readable size and pans
 * sideways; "fit" shows the whole screen instead. With reduced motion it never
 * starts by itself: the server-rendered screen stays until play is pressed.
 * Nothing is fetched until a clip is about to be seen.
 */
type Player = {
  fig: HTMLElement; id: string; btn: HTMLButtonElement; again: HTMLButtonElement; zoom: HTMLButtonElement;
  track: HTMLElement; bar: HTMLElement; screen: HTMLElement;
  live: HTMLDivElement | null; clip: Clip | null; theme: string; due: Float64Array; end: number;
  rows: (string | undefined)[]; next: number; pos: number;   // frames applied so far; ms into the clip
  raf: number; seen: boolean; paused: boolean; token: number;
};

const HOLD_MS = 2400;     // the last screen stays this long before the clip starts over
const READABLE_PX = 9.5;  // letters smaller than this in the fitted frame: offer the zoomed view
const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export function ClipInline() {
  useEffect(() => {
    const figs = [...document.querySelectorAll<HTMLElement>("figure[data-clip-inline]")];
    if (!figs.length) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const q = <T extends HTMLElement>(fig: HTMLElement, sel: string) => fig.querySelector<T>(sel)!;
    const players = figs.map((fig): Player => ({
      fig, id: fig.dataset.clipInline!, btn: q(fig, '[data-act="toggle"]'), again: q(fig, '[data-act="restart"]'), zoom: q(fig, '[data-act="zoom"]'),
      track: q(fig, ".clip-fig-bar"), bar: q(fig, ".clip-fig-bar > i"), screen: q(fig, ".replay-screen"),
      live: null, clip: null, theme: "", due: new Float64Array(0), end: 0,
      rows: [], next: 0, pos: 0, raf: 0, seen: false, paused: reduce, token: 0,
    }));

    const draw = (p: Player) => {
      const s = p.clip!.screen;
      const top = Math.max(0, p.rows.length - s.rows);
      let html = "";
      for (let y = top; y < top + s.rows; y++) html += `<div>${p.rows[y] ?? ""}</div>`;
      p.live!.innerHTML = html;
    };
    const paint = (p: Player) => {
      const at = Math.min(p.pos, p.end);
      p.bar.style.transform = `scaleX(${p.end ? (at / p.end).toFixed(4) : 0})`;
      p.track.setAttribute("aria-valuenow", String(Math.round(at / 1000)));
      p.track.setAttribute("aria-valuetext", `${fmt(at)} of ${fmt(p.end)}`);
    };
    // the frames up to p.pos; `fresh` starts from an empty screen
    const advance = (p: Player, fresh = false) => {
      const s = p.clip!.screen;
      if (fresh) { p.rows = []; p.next = 0; }
      const tick = (Math.min(p.pos, p.end) * s.fps) / 1000;
      let changed = fresh;
      while (p.next < s.frames.length && p.due[p.next] <= tick) {
        for (const [y, segs] of s.frames[p.next][1]) p.rows[y] = rowHtml(p.clip!, segs);
        p.next++; changed = true;
      }
      if (changed) draw(p);
    };
    const stop = (p: Player) => { if (p.raf) cancelAnimationFrame(p.raf); p.raf = 0; p.token++; };
    const label = (p: Player) => {
      const on = !!p.raf;
      p.btn.textContent = on ? "pause" : "play";
      p.btn.setAttribute("aria-label", `${on ? "Pause" : "Play"} the recording`);
      p.fig.toggleAttribute("data-playing", on);
    };

    const run = (p: Player) => {
      const my = ++p.token;
      let t0 = performance.now() - p.pos;
      const loop = (now: number) => {
        if (my !== p.token) return;
        let el = now - t0;
        const over = el > p.end + HOLD_MS;
        if (over) { t0 = now; el = 0; }
        p.pos = el;
        advance(p, over);
        paint(p);
        p.raf = requestAnimationFrame(loop);
      };
      p.raf = requestAnimationFrame(loop);
      label(p);
    };

    // the recording in the site's theme, with its screen in the page
    const ready = (p: Player): Promise<void> => {
      const theme = siteTheme();
      return loadClip(p.id, theme).then((clip) => {
        if (p.clip === clip) return;
        // first use, or the site theme changed: that recording, from the start
        const s = clip.screen, t = timeline(s);
        p.clip = clip; p.theme = theme; p.due = t.due; p.end = t.end; p.rows = []; p.next = 0; p.pos = 0;
        p.live ??= p.screen.appendChild(Object.assign(document.createElement("div"), { className: "replay-grid" }));
        p.live.dataset.live = "";
        p.live.style.setProperty("--cols", String(s.cols));
        p.live.style.setProperty("--rows", String(s.rows));
        p.live.style.color = s.fg ?? "";
        p.live.style.background = s.bg ?? "";
        p.fig.dataset.loaded = "";
        p.track.setAttribute("aria-valuemax", String(Math.round(p.end / 1000)));
        advance(p, true);
      });
    };
    const play = (p: Player) => {
      if (p.raf) return;
      const my = ++p.token;
      ready(p).then(() => { if (my === p.token && !p.raf) run(p); }, () => { /* offline: the server-rendered screen stays */ });
    };
    const pause = (p: Player) => { stop(p); label(p); };
    const settle = (p: Player) => { if (p.seen && !p.paused) play(p); else pause(p); };
    // jump to `ms`; it carries on from there if it should be playing
    const seek = (p: Player, ms: number, thenPlay = false) => {
      stop(p);
      const my = p.token;
      ready(p).then(() => {
        if (my !== p.token) return;
        p.pos = Math.max(0, Math.min(ms, p.end));
        advance(p, true);
        paint(p);
        if (thenPlay || (p.seen && !p.paused)) run(p); else label(p);
      }, () => {});
    };

    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const p = players.find((x) => x.fig === e.target)!;
        p.seen = e.intersectionRatio >= 0.5;
        settle(p);
      }
    }, { threshold: [0, 0.5, 1] });

    // too narrow for readable letters: show it readable and pan, with "fit" to see it whole
    const fitZoom = (p: Player) => {
      const grid = p.screen.querySelector<HTMLElement>(".replay-grid");
      const cols = Number(grid?.style.getPropertyValue("--cols")) || 0;
      const cs = getComputedStyle(p.screen);
      const inner = p.screen.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const small = cols > 0 && inner / cols / 0.6 < READABLE_PX;
      p.zoom.hidden = !small;
      if (!small) p.fig.removeAttribute("data-zoom");
      else if (!p.fig.hasAttribute("data-fit")) p.fig.dataset.zoom = "";
      p.zoom.textContent = p.fig.hasAttribute("data-zoom") ? "fit" : "zoom";
      p.zoom.setAttribute("aria-label", p.fig.hasAttribute("data-zoom") ? "Fit the whole screen in the frame" : "Show the recording at a readable size");
      // a screen that pans is reachable by keyboard (Tab to it, then the arrow keys)
      if (p.fig.hasAttribute("data-zoom")) { p.screen.tabIndex = 0; p.screen.setAttribute("role", "group"); p.screen.setAttribute("aria-label", "Recording screen, scrolls sideways"); }
      else for (const a of ["tabindex", "role", "aria-label"]) p.screen.removeAttribute(a);
    };
    const ro = new ResizeObserver(() => { for (const p of players) fitZoom(p); });

    const ac = new AbortController();
    const on = { signal: ac.signal };
    for (const p of players) {
      p.btn.hidden = p.again.hidden = false;
      label(p);
      p.again.setAttribute("aria-label", "Play the recording from the start");
      p.btn.addEventListener("click", () => { p.paused = !!p.raf; if (p.paused) pause(p); else play(p); }, on);
      p.again.addEventListener("click", () => { p.paused = false; seek(p, 0, true); }, on);
      p.zoom.addEventListener("click", () => { p.fig.toggleAttribute("data-fit", p.fig.hasAttribute("data-zoom")); p.fig.removeAttribute("data-zoom"); fitZoom(p); }, on);
      // the progress line is a slider
      const t = p.track;
      t.setAttribute("role", "slider"); t.tabIndex = 0;
      t.setAttribute("aria-label", "Position in the recording");
      t.setAttribute("aria-valuemin", "0"); t.setAttribute("aria-valuemax", t.dataset.seconds ?? "0"); t.setAttribute("aria-valuenow", "0");
      const to = (e: PointerEvent) => { const r = t.getBoundingClientRect(); seek(p, ((e.clientX - r.left) / r.width) * (p.end || Number(t.dataset.seconds) * 1000)); };
      t.addEventListener("pointerdown", (e) => { t.setPointerCapture(e.pointerId); to(e); }, on);
      t.addEventListener("pointermove", (e) => { if (t.hasPointerCapture(e.pointerId)) to(e); }, on);
      t.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 5000 : 1000;
        const jump: Record<string, number> = { ArrowLeft: p.pos - step, ArrowDown: p.pos - step, ArrowRight: p.pos + step, ArrowUp: p.pos + step, Home: 0, End: p.end || Infinity };
        if (e.key in jump) { e.preventDefault(); seek(p, jump[e.key]); }
        else if (e.key === " " || e.key === "Enter") { e.preventDefault(); p.btn.click(); }
      }, on);
      io.observe(p.fig);
      ro.observe(p.screen);
    }
    // the site theme changed: a playing clip carries on in the other recording
    const mo = new MutationObserver(() => {
      for (const p of players) if (p.clip && p.theme !== siteTheme()) { const was = !!p.raf; stop(p); if (was) play(p); else p.fig.removeAttribute("data-loaded"); }
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", () => { for (const p of players) if (document.hidden) pause(p); else settle(p); }, on);

    return () => {
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      ac.abort();
      for (const p of players) {
        stop(p); p.live?.remove();
        for (const a of ["data-loaded", "data-playing", "data-zoom", "data-fit"]) p.fig.removeAttribute(a);
        for (const a of ["tabindex", "role", "aria-label"]) p.screen.removeAttribute(a);
        for (const a of ["role", "tabindex", "aria-label", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext"]) p.track.removeAttribute(a);
        p.btn.hidden = p.again.hidden = p.zoom.hidden = true;
      }
    };
  }, []);
  return null;
}
