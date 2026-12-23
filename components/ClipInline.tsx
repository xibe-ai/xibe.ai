"use client";

import { useEffect } from "react";
import { loadClip, rowHtml, siteTheme, timeline, type Clip } from "@/lib/clip-load";

/**
 * ClipInline — plays the clips shown in the page (ClipFigure, `:::clip <id>`).
 * A clip starts when most of it is on screen and pauses when it leaves, loops
 * with a pause on its last screen, follows the site theme, and has a
 * play/pause button. With reduced motion it never starts by itself: the
 * server-rendered last screen stays, and the button plays it once asked.
 * Nothing is fetched until a clip is about to be seen.
 */
type Player = {
  fig: HTMLElement; id: string; btn: HTMLButtonElement; bar: HTMLElement; screen: HTMLElement;
  live: HTMLDivElement | null; clip: Clip | null; theme: string;
  rows: (string | undefined)[]; next: number; pos: number;   // frames applied so far; ms into the clip
  raf: number; seen: boolean; paused: boolean; token: number;
};

const HOLD_MS = 2400;   // the last screen stays this long before the clip starts over

export function ClipInline() {
  useEffect(() => {
    const figs = [...document.querySelectorAll<HTMLElement>("figure[data-clip-inline]")];
    if (!figs.length) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const players = figs.map((fig): Player => ({
      fig, id: fig.dataset.clipInline!, btn: fig.querySelector<HTMLButtonElement>(".clip-fig-btn")!,
      bar: fig.querySelector<HTMLElement>(".clip-fig-bar > i")!, screen: fig.querySelector<HTMLElement>(".replay-screen")!,
      live: null, clip: null, theme: "", rows: [], next: 0, pos: 0, raf: 0, seen: false, paused: reduce, token: 0,
    }));

    const draw = (p: Player) => {
      const s = p.clip!.screen;
      const top = Math.max(0, p.rows.length - s.rows);
      let html = "";
      for (let y = top; y < top + s.rows; y++) html += `<div>${p.rows[y] ?? ""}</div>`;
      p.live!.innerHTML = html;
    };
    const stop = (p: Player) => { if (p.raf) cancelAnimationFrame(p.raf); p.raf = 0; p.token++; };
    const label = (p: Player) => {
      const on = !!p.raf;
      p.btn.textContent = on ? "pause" : "play";
      p.btn.setAttribute("aria-label", `${on ? "Pause" : "Play"} the recording`);
      p.fig.toggleAttribute("data-playing", on);
    };

    const run = (p: Player) => {
      const clip = p.clip!, s = clip.screen;
      const { due, end } = timeline(s);
      const my = ++p.token;
      let t0 = performance.now() - p.pos;
      const loop = (now: number) => {
        if (my !== p.token) return;
        let el = now - t0;
        if (el > end + HOLD_MS) { p.rows = []; p.next = 0; t0 = now; el = 0; }
        p.pos = el;
        const tick = (Math.min(el, end) * s.fps) / 1000;
        let changed = false;
        while (p.next < s.frames.length && due[p.next] <= tick) {
          for (const [y, segs] of s.frames[p.next][1]) p.rows[y] = rowHtml(clip, segs);
          p.next++; changed = true;
        }
        if (changed) draw(p);
        p.bar.style.transform = `scaleX(${end ? Math.min(1, el / end).toFixed(4) : 0})`;
        p.raf = requestAnimationFrame(loop);
      };
      p.raf = requestAnimationFrame(loop);
      label(p);
    };

    const play = (p: Player) => {
      if (p.raf) return;
      const theme = siteTheme();
      const my = ++p.token;
      loadClip(p.id, theme).then((clip) => {
        if (my !== p.token || p.raf) return;
        if (p.clip !== clip) {
          // first play, or the site theme changed: the recording in that theme, from the start
          p.clip = clip; p.theme = theme; p.rows = []; p.next = 0; p.pos = 0;
          const s = clip.screen;
          p.live ??= p.screen.appendChild(Object.assign(document.createElement("div"), { className: "replay-grid" }));
          p.live.dataset.live = "";
          p.live.style.setProperty("--cols", String(s.cols));
          p.live.style.setProperty("--rows", String(s.rows));
          p.live.style.color = s.fg ?? "";
          p.live.style.background = s.bg ?? "";
          p.fig.dataset.loaded = "";
        }
        run(p);
      }, () => { /* offline: the server-rendered last screen stays */ });
    };
    const pause = (p: Player) => { stop(p); label(p); };
    const settle = (p: Player) => { if (p.seen && !p.paused) play(p); else pause(p); };

    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const p = players.find((x) => x.fig === e.target)!;
        p.seen = e.intersectionRatio >= 0.5;
        settle(p);
      }
    }, { threshold: [0, 0.5, 1] });
    const offs: (() => void)[] = [];
    for (const p of players) {
      p.btn.hidden = false;
      label(p);
      const onClick = () => { p.paused = !!p.raf; if (p.paused) pause(p); else play(p); };
      p.btn.addEventListener("click", onClick);
      offs.push(() => p.btn.removeEventListener("click", onClick));
      io.observe(p.fig);
    }
    // the site theme changed: a playing clip carries on in the other recording
    const mo = new MutationObserver(() => {
      for (const p of players) if (p.clip && p.theme !== siteTheme()) { const was = !!p.raf; stop(p); if (was) play(p); else p.fig.removeAttribute("data-loaded"); }
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const onHide = () => { for (const p of players) if (document.hidden) pause(p); else settle(p); };
    document.addEventListener("visibilitychange", onHide);

    return () => {
      io.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", onHide);
      for (const off of offs) off();
      for (const p of players) { stop(p); p.live?.remove(); p.fig.removeAttribute("data-loaded"); p.fig.removeAttribute("data-playing"); }
    };
  }, []);
  return null;
}
