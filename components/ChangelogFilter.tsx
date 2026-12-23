"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The changelog's filter: type a word (a key, a setting, a version) and only
 * the releases that mention every word stay, in the log and in the page below
 * it. The text is read from the page once, on the first keystroke.
 */
export function ChangelogFilter({ total }: { total: number }) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(total);
  const index = useRef<{ id: string; text: string; els: HTMLElement[] }[] | null>(null);

  useEffect(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length && !index.current) return;
    index.current ??= [...document.querySelectorAll<HTMLElement>("section.rel[data-rel]")].map((sec) => ({
      id: sec.dataset.rel!, text: (sec.textContent ?? "").toLowerCase(),
      els: [sec, ...document.querySelectorAll<HTMLElement>(`.gitlog li[data-rel="${sec.dataset.rel}"]`)],
    }));
    let n = 0;
    for (const r of index.current) {
      const hit = words.every((w) => r.text.includes(w));
      if (hit && r.id !== "unreleased") n++;
      for (const el of r.els) el.hidden = !hit;
    }
    setShown(n);
  }, [q]);

  return (
    <div className="gl-filter" role="search">
      <label htmlFor="gl-q">filter</label>
      <input
        id="gl-q" type="search" value={q} onChange={(e) => setQ(e.target.value)}
        placeholder="a key, a version…" autoComplete="off" spellCheck={false}
        onKeyDown={(e) => { if (e.key === "Escape" && q) { e.stopPropagation(); setQ(""); } }}
      />
      <span className="gl-count" aria-live="polite">
        {q.trim() ? (shown ? `${shown} of ${total} releases` : "no release mentions that") : `${total} releases`}
      </span>
    </div>
  );
}
