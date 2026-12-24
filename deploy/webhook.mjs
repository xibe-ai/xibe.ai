#!/usr/bin/env node
// Minimal, zero-dependency GitHub webhook listener for xibe.ai auto-deploy.
// Listens on 127.0.0.1:$PORT (nginx proxies /_deploy-hook to it). On a verified
// `push` event to master of xibe-ai/xibe or xibe-ai/xibe.ai, it kicks
// autodeploy.sh. HMAC-SHA256 verified against $WEBHOOK_SECRET — unsigned or
// mismatched requests are rejected.
//
// Env:
//   WEBHOOK_SECRET  (required) shared secret configured on the GitHub webhook
//   PORT            (default 9099)
//   AUTODEPLOY      (default /home/ayush/projects/agentpp-site/deploy/autodeploy.sh)

import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";

const PORT = Number(process.env.PORT || 9099);
const SECRET = process.env.WEBHOOK_SECRET || "";
const AUTODEPLOY =
  process.env.AUTODEPLOY ||
  "/home/ayush/projects/agentpp-site/deploy/autodeploy.sh";

// xibe moved to the xibe-ai organisation; GitHub reports the new name
// in payloads. The old name stays for any hook still configured on it.
// Every name the xibe repo has had: GitHub keeps the old ones as redirects,
// but webhook payloads carry the CURRENT full_name.
const XIBE_REPOS = new Set(["xibe-ai/xibe", "xibe-ai/xibe", "xibe-ai/xibe"]);
const WATCHED = new Set([...XIBE_REPOS, "xibe-ai/xibe.ai", "xibe-ai/xibe.ai"]);

// zero (1ay1/zero) deploys zero.xibe.ai with its own script, which lives in its
// repo (deploy/) and runs from its own checkout. Pushes to main and release
// events (the nav shows the latest tag) trigger it.
const ZERO_REPO = "1ay1/zero";
const ZERO_AUTODEPLOY =
  process.env.ZERO_AUTODEPLOY ||
  "/home/ayush/.cache/zero-site/repo/deploy/autodeploy.sh";

// hand.xibe.ai (xibe-ai/hand.xibe.ai) shows what the hand repo (1ay1/hand)
// holds: its docs, README, benchmarks, release notes, schemes, screenshots and releases.
// A push to the site, a hand push that touches any of those, a hand tag or a
// hand release redeploys it, with its own script from its own checkout.
const HAND_SITE_REPO = "xibe-ai/hand.xibe.ai";
const HAND_REPO = "1ay1/hand";
const HAND_SHOWN = ["docs/", "README.md", "CMakeLists.txt", "include/hand/config/schemes_gen.hpp", "res/linux/hand.png"];
const HAND_AUTODEPLOY =
  process.env.HAND_AUTODEPLOY ||
  "/home/ayush/.cache/hand-site/repo/deploy/autodeploy.sh";

function log(...a) {
  console.log(`[${new Date().toISOString()}]`, ...a);
}

if (!SECRET) {
  log("FATAL: WEBHOOK_SECRET not set");
  process.exit(1);
}

// What the deploy and recording scripts inherit: everything but the webhook
// secret. They run a site build and its dependencies' scripts, none of which
// has any use for the one value that lets a stranger trigger deploys.
const { WEBHOOK_SECRET: _dropped, ...CHILD_ENV } = process.env;

// Debounce: coalesce a burst of near-simultaneous pushes into one deploy.
const pendingBy = new Map();
function triggerDeploy(reason, script = AUTODEPLOY) {
  if (pendingBy.has(script)) {
    log(`deploy already queued — ${reason} folded in`);
    return;
  }
  const t = setTimeout(() => {
    pendingBy.delete(script);
    log(`launching ${script} (${reason})`);
    const child = spawn("bash", [script], {
      env: { ...CHILD_ENV, FORCE: "1" },
      detached: true,
      stdio: "ignore",
    });
    child.on("error", (e) => log("autodeploy spawn error:", e.message));
    child.unref();
  }, 3000);
  pendingBy.set(script, t);
}

// A new xibe release also re-records the demos (deploy/recordings.sh). It
// takes minutes and pushes its own commit when done; start it after the
// release assets have had a moment to land.
const RECORDINGS = process.env.RECORDINGS || "/home/ayush/projects/agentpp-site/deploy/recordings.sh";
function triggerRecordings(reason) {
  setTimeout(() => {
    log(`launching recordings (${reason})`);
    const child = spawn("bash", [RECORDINGS], { env: CHILD_ENV, detached: true, stdio: "ignore" });
    child.on("error", (e) => log("recordings spawn error:", e.message));
    child.unref();
  }, 60000);
}

function verify(sigHeader, body) {
  if (!sigHeader) return false;
  const expected = "sha256=" + createHmac("sha256", SECRET).update(body).digest("hex");
  const a = Buffer.from(sigHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const server = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end("ok\n");
  }
  if (req.method !== "POST") {
    res.writeHead(405);
    return res.end("method not allowed\n");
  }

  const chunks = [];
  let size = 0;
  req.on("data", (c) => {
    size += c.length;
    if (size > 5_000_000) req.destroy(); // 5 MB guard
    chunks.push(c);
  });
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    const sig = req.headers["x-hub-signature-256"];
    if (!verify(sig, body)) {
      log("rejected: bad signature");
      res.writeHead(401);
      return res.end("bad signature\n");
    }
    const event = req.headers["x-github-event"];
    let payload = {};
    try {
      payload = JSON.parse(body.toString("utf8"));
    } catch {
      res.writeHead(400);
      return res.end("bad json\n");
    }

    if (event === "ping") {
      log("ping from", payload.repository?.full_name);
      res.writeHead(200);
      return res.end("pong\n");
    }

    if (payload.repository?.full_name === ZERO_REPO) {
      const ok = event === "release"
        ? !payload.release?.draft
        : event === "push" && (payload.ref === "refs/heads/main" || String(payload.ref).startsWith("refs/tags/"));
      if (!ok) {
        log(`ignored ${event} ${payload.ref ?? payload.action ?? ""} on ${ZERO_REPO}`);
        res.writeHead(202);
        return res.end("ignored\n");
      }
      log(`accepted ${event} on ${ZERO_REPO} → zero.xibe.ai deploy`);
      triggerDeploy(`${event} ${ZERO_REPO}`, ZERO_AUTODEPLOY);
      res.writeHead(202);
      return res.end("deploy queued\n");
    }

    const repoName = payload.repository?.full_name;
    if (repoName === HAND_SITE_REPO || repoName === HAND_REPO) {
      let ok = false;
      if (event === "release") ok = !payload.release?.draft;
      else if (event === "push" && String(payload.ref).startsWith("refs/tags/")) ok = repoName === HAND_REPO;
      else if (event === "push" && payload.ref === "refs/heads/main") {
        if (repoName === HAND_SITE_REPO) ok = true;
        else {
          const files = (payload.commits || []).flatMap((c) => [...(c.added || []), ...(c.modified || []), ...(c.removed || [])]);
          ok = files.some((f) => HAND_SHOWN.some((p) => f === p || f.startsWith(p)));
        }
      }
      if (!ok) {
        log(`ignored ${event} ${payload.ref ?? payload.action ?? ""} on ${repoName} (nothing hand.xibe.ai shows)`);
        res.writeHead(202);
        return res.end("ignored\n");
      }
      log(`accepted ${event} on ${repoName} → hand.xibe.ai deploy`);
      triggerDeploy(`${event} ${repoName}`, HAND_AUTODEPLOY);
      res.writeHead(202);
      return res.end("deploy queued\n");
    }

    if (event === "push") {
      const repo = payload.repository?.full_name;
      const ref = payload.ref;
      if (!WATCHED.has(repo)) {
        log(`ignored push from unwatched repo ${repo}`);
        res.writeHead(202);
        return res.end("ignored\n");
      }
      if (ref !== "refs/heads/master") {
        log(`ignored push to ${ref} on ${repo}`);
        res.writeHead(202);
        return res.end("ignored (not master)\n");
      }
      // For the xibe repo, only redeploy when docs/website changed — a code
      // push shouldn't rebuild the site. (The site refetches version/sizes on
      // the release-published path anyway.)
      if (XIBE_REPOS.has(repo)) {
        const files = new Set(
          (payload.commits || []).flatMap((c) => [
            ...(c.added || []),
            ...(c.modified || []),
            ...(c.removed || []),
          ]),
        );
        const touchedDocs = [...files].some((f) => f.startsWith("docs/website/"));
        if (!touchedDocs) {
          log(`xibe push ${payload.after?.slice(0, 8)} did not touch docs/website — ignored`);
          res.writeHead(202);
          return res.end("ignored (no docs change)\n");
        }
      }
      log(`accepted push ${repo}@${payload.after?.slice(0, 8)} → deploy`);
      triggerDeploy(`push ${repo}`);
      res.writeHead(202);
      return res.end("deploy queued\n");
    }

    // A release changes what the site advertises (version, asset sizes, notes),
    // so any action that mutates a PUBLISHED release must trigger a rebuild —
    // not just "published". Release notes are routinely tweaked after the fact
    // ("edited" is by far the most common action), and those edits used to be
    // picked up only by the 30-min backstop timer. Drafts are skipped: they are
    // not public yet and fetch-release.mjs resolves the latest non-draft.
    if (event === "release") {
      const action = payload.action;
      const deployActions = new Set(["published", "released", "edited", "deleted", "unpublished"]);
      if (!deployActions.has(action)) {
        log(`ignored release.${action}`);
        res.writeHead(202);
        return res.end("ignored\n");
      }
      if (payload.release?.draft) {
        log(`ignored release.${action} (draft)`);
        res.writeHead(202);
        return res.end("ignored (draft)\n");
      }
      log(`release ${action} on ${payload.repository?.full_name} → deploy (refresh version/sizes)`);
      triggerDeploy(`release ${action}`);
      if (action === "published" || action === "released") triggerRecordings(`release ${action}`);
      res.writeHead(202);
      return res.end("deploy queued\n");
    }

    log(`ignored event: ${event}`);
    res.writeHead(202);
    res.end("ignored\n");
  });
});

server.listen(PORT, "127.0.0.1", () => log(`webhook listener on 127.0.0.1:${PORT}`));
