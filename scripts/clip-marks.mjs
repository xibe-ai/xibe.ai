#!/usr/bin/env node
// Print a recorded clip's screen at each of its marks and at the end: what the
// `expect` checks see. For writing a clip's key script.
//
//   node scripts/clip-marks.mjs <screen.json> [mark ...]
import fs from "node:fs";
import { lengthMs, screenAt } from "./recording-look.mjs";

const [file, ...only] = process.argv.slice(2);
const s = JSON.parse(fs.readFileSync(file, "utf8"));
const marks = { ...(s.marks ?? {}), end: lengthMs(s) + 1000 };
for (const [name, at] of Object.entries(marks)) {
  if (only.length && !only.includes(name)) continue;
  console.log(`── ${name} (${(at / 1000).toFixed(1)}s) ${"─".repeat(60)}`);
  console.log(screenAt(s, at).split("\n").map((l) => l.trimEnd()).join("\n"));
}
