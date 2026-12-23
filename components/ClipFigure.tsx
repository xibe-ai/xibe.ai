import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CLIPS } from "../scripts/demo-clips.mjs";
import { className, styleRule, type Screen, type Seg } from "@/lib/replay";

/**
 * A clip shown in the page (`:::clip <id>` in the docs): the recording of the
 * real xibe from scripts/demo-clips.mjs, with its title and caption.
 *
 * Server component, so the page is complete without JS: it renders one screen
 * of the clip as plain HTML (its `poster` mark, else its last screen), in both
 * themes (CSS shows the one that matches). Someone who never plays it still
 * sees what it is about. ClipInline then plays the recording in place when it
 * scrolls into view. An unrecorded clip renders nothing. The box-drawing glyph
 * CSS every clip shares is emitted once per page, by DocBody.
 */
type Info = { title: string; caption?: string; poster?: string };
type Recorded = Screen & { marks?: Record<string, number> };

const file = (id: string, light: boolean) => join(process.cwd(), "public/clips", `${id}${light ? "-light" : ""}.json`);

// The screen at the clip's `poster` mark, or its last one.
function posterScreen(s: Recorded, prefix: string, mark?: string) {
  const until = mark && s.marks?.[mark] != null ? (s.marks[mark] * s.fps) / 1000 : Infinity;
  const rows: Seg[][] = [];
  let tick = 0;
  for (const [i, [delay, changes]] of s.frames.entries()) {
    if (i > 0) tick += delay;
    if (i > 0 && tick > until) break;
    for (const [y, segs] of changes) rows[y] = segs;
  }
  const top = Math.max(0, rows.length - s.rows);
  const shown = Array.from({ length: s.rows }, (_, y) => rows[top + y] ?? []);
  const used = new Set<number>();
  shown.forEach((segs) => segs.forEach((g) => used.add(s.classes[g[3]][0])));
  return { shown, css: [...used].map((i) => styleRule(i, s.styles[i], prefix)).join("") };
}

export function ClipFigure({ id }: { id?: string }) {
  const info = id ? (CLIPS as Record<string, Info>)[id] : undefined;
  if (!id || !info || !existsSync(file(id, false)) || !existsSync(file(id, true))) return null;
  const themes = (["dark", "light"] as const).map((theme) => {
    const s = JSON.parse(readFileSync(file(id, theme === "light"), "utf8")) as Recorded;
    const prefix = `cf-${id}-${theme[0]}`;
    return { theme, s, prefix, ...posterScreen(s, prefix, info.poster) };
  });
  const { s } = themes[0];
  const seconds = Math.round(s.frames.reduce((a, f, i) => a + (i ? f[0] : 0), 0) / s.fps);
  return (
    <figure className="clip-fig" data-clip-inline={id} aria-label={`Recording: ${info.title}`}>
      <style dangerouslySetInnerHTML={{ __html: themes.map((t) => t.css).join("") }} />
      <div className="clip-fig-head">
        <span className="clip-peek-mark" aria-hidden="true">▌</span>
        <span className="clip-fig-title">{info.title}</span>
        <span className="clip-fig-len">{seconds}s recording</span>
        {/* the controls are ClipInline's: hidden until it is there to run them */}
        <span className="clip-fig-ctl">
          <button type="button" className="clip-fig-btn" data-act="zoom" hidden>fit</button>
          <button type="button" className="clip-fig-btn" data-act="restart" hidden>restart</button>
          <button type="button" className="clip-fig-btn" data-act="toggle" hidden>play</button>
        </span>
      </div>
      <div className="replay clip-fig-term">
        <div className="replay-screen">
          {themes.map(({ theme, s: scr, shown, prefix }) => (
            <div key={theme} className="replay-grid" data-for={theme} aria-hidden={theme === "light" ? true : undefined}
              style={{ "--cols": scr.cols, "--rows": scr.rows, color: scr.fg, background: scr.bg } as React.CSSProperties}>
              {shown.map((segs, y) => (
                <div key={y}>
                  {segs.map(([col, w, text, c]) => (
                    <span key={col} className={className(scr.classes[c], prefix)}
                      style={{ left: `${(col * 0.6).toFixed(1)}em`, width: `${(w * 0.6).toFixed(1)}em` }}>
                      {text}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="clip-fig-bar" data-seconds={seconds}><i /></div>
      </div>
      {info.caption && <figcaption>{info.caption}</figcaption>}
    </figure>
  );
}
