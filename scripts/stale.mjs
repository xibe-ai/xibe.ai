// A fetch that fell back to older data says so here. Each sync script keeps
// the deploy going when GitHub is unreachable, which is right, but the build
// that results is not a fresh one: deploy.sh names a file in XIBE_SYNC_STALE,
// every script that fell back adds its name to it, and autodeploy.sh then
// leaves that build unrecorded so the next timer run fetches again.
import { appendFileSync } from "node:fs";

export function markStale(what) {
  const file = process.env.XIBE_SYNC_STALE;
  if (!file) return;
  try {
    appendFileSync(file, `${what}\n`);
  } catch {
    // The marker is advice for the next run; never a reason to fail this one.
  }
}
