"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * A code block or table that scrolls sideways is reachable by keyboard (Tab to
 * it, then the arrow keys) while it overflows, and only then: a block that
 * fits gets no tab stop. Mounted once for the whole site; looks again on every
 * page and whenever the window changes size.
 */
export function Scrollers() {
  const pathname = usePathname();
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>("main pre.code, main .tablewrap, main .cta > code")];
    if (!els.length) return;
    const mark = () => {
      for (const el of els) {
        if (el.scrollWidth > el.clientWidth + 1) {
          el.tabIndex = 0;
          el.setAttribute("role", "group");   // focusable and named, without adding a landmark per code block
          el.setAttribute("aria-label", el.matches(".tablewrap") ? "Table, scrolls sideways" : "Code, scrolls sideways");
        } else {
          el.removeAttribute("tabindex"); el.removeAttribute("role"); el.removeAttribute("aria-label");
        }
      }
    };
    const ro = new ResizeObserver(mark);
    ro.observe(document.documentElement);
    return () => ro.disconnect();
  }, [pathname]);
  return null;
}
