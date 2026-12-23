import { Fragment } from "react";
import { ReleaseTable } from "./ReleaseTable";
import { BenchBars } from "./BenchBars";
import { DocEnhance } from "./DocEnhance";
import { ClipPeek } from "./ClipPeek";
import { ClipFigure } from "./ClipFigure";
import { ClipInline } from "./ClipInline";
import { GLYPH_CSS } from "@/lib/replay";

// Server component: the docs HTML is complete at build time — highlighted code,
// copy buttons, heading anchors, and directive blocks (the release table is
// rendered right here, not hydrated later), so nothing shifts after load.
// DocEnhance only attaches one delegated click handler.
const DIRECTIVES: Record<string, (arg?: string) => React.ReactNode> = {
  "release-table": () => <ReleaseTable />,
  bench: (arg) => (
    <BenchBars metrics={["ready", "rss", "disk"]} only={arg ? arg.split(",").filter(Boolean) : undefined} />
  ),
  clip: (arg) => <ClipFigure id={arg} />,
};

export function DocBody({ html }: { html: string }) {
  const parts = html.split(/<div data-directive="([a-z0-9,:-]+)"><\/div>/);
  const inlineClips = /data-directive="clip:/.test(html);
  return (
    <div className="doc-body">
      {inlineClips && <style dangerouslySetInnerHTML={{ __html: GLYPH_CSS }} />}
      {parts.map((p, i) =>
        i % 2 === 0 ? (
          // email_off: Cloudflare otherwise rewrites anything shaped like an
          // address (terminal-bench@2.0, user@host) into "[email protected]"
          p && <div key={i} className="doc-chunk" dangerouslySetInnerHTML={{ __html: `<!--email_off-->${p}<!--/email_off-->` }} />
        ) : (
          <Fragment key={i}>{DIRECTIVES[p.split(":")[0]]?.(p.split(":")[1])}</Fragment>
        ),
      )}
      <DocEnhance />
      {/<[^>]+data-clip=/.test(html) && <ClipPeek />}
      {inlineClips && <ClipInline />}
    </div>
  );
}
