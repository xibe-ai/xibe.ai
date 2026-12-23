"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { LiveTerminal } from "./LiveTerminal";
import "./live-terminal.css";

// Scripted fallback — the polished JS mock. Loaded lazily and only shown if
// the live backend is unreachable, so the demo never looks broken.
const DevTerminal = dynamic(() => import("./DevTerminal"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        position: "fixed", inset: 0, background: "#07080b", color: "#5c6370",
        fontFamily: "var(--font-mono), ui-monospace, monospace",
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13,
      }}
    >
      ⠋ booting xibe…
    </div>
  ),
});

/**
 * Prefer the REAL xibe binary streamed over WebSocket (LiveTerminal). If
 * that backend can't be reached — capacity, service down, local dev without
 * the live server — fall back to the scripted DevTerminal.
 */
export function DevTerminalMount() {
  const [live, setLive] = useState(true);
  // The live backend is proxied on dev.xibe.ai only. On the main site /dev/
  // has no socket to talk to, so it sends you to where the real one runs
  // instead of playing the scripted stand-in.
  const [where, setWhere] = useState<"" | "here" | "away">("");
  useEffect(() => {
    const h = location.hostname;
    const away = /(^|\.)xibe\.ai$/.test(h) && h !== "dev.xibe.ai";
    setWhere(away ? "away" : "here");
    if (away) location.replace("https://dev.xibe.ai/");
  }, []);
  if (where !== "here") return <div className="devt-root" />;
  return (
    <div className="devt-root">
      {live ? <LiveTerminal onUnavailable={() => setLive(false)} /> : <DevTerminal />}
    </div>
  );
}
