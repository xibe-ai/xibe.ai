// server.mjs — the live xibe backend.
//
// 1. Boots a mock Ollama server on a random localhost port.
// 2. Exposes a WebSocket. On connect it spawns the REAL xibe binary in a
//    PTY, in a throwaway sandbox workdir, pointed at the mock model via
//    XIBE_OLLAMA_HOST. PTY output → browser; browser keystrokes → PTY.
//
// The browser renders the stream with xterm.js, so visitors drive the actual
// xibe TUI — real composer, real streaming, real tool timeline — against a
// free mock model. No cloud, no key, no repo access.

import { WebSocketServer } from "ws";
import { spawn as ptySpawn } from "node-pty";
import { createMockOllama } from "./mock-ollama.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";

const PORT = Number(process.env.LIVE_PORT || 8790);
const XIBE_BIN = process.env.XIBE_BIN || "xibe";
const MAX_SESSIONS = Number(process.env.LIVE_MAX_SESSIONS || 12);
const MAX_PER_IP = Number(process.env.LIVE_MAX_PER_IP || 2);
const SESSION_MS = Number(process.env.LIVE_SESSION_MS || 10 * 60 * 1000); // 10 min
const IDLE_MS = Number(process.env.LIVE_IDLE_MS || 3 * 60 * 1000);        // 3 min

// ---- 1. mock Ollama on an ephemeral localhost port -----------------------
const mock = createMockOllama();
await new Promise((r) => mock.listen(0, "127.0.0.1", r));
const mockPort = mock.address().port;
const OLLAMA_HOST = `localhost:${mockPort}`;
console.log(`[live] mock ollama on ${OLLAMA_HOST}`);
// …and on a unix socket, which is the only thing the sandboxed sessions can
// reach (bridge.mjs forwards their loopback :11434 to it).
const SOCK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "xibe-live-mock-"));
const MOCK_SOCK = path.join(SOCK_DIR, "mock.sock");
const mockUnix = createMockOllama();
await new Promise((r) => mockUnix.listen(MOCK_SOCK, r));
const BRIDGE = new URL("./bridge.mjs", import.meta.url).pathname;

// ---- 2. WebSocket + tiny health HTTP -------------------------------------
const httpServer = http.createServer((req, res) => {
  if (req.url === "/live/health" || req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true, sessions: sessions.size, mockPort }));
  }
  res.writeHead(426, { "content-type": "text/plain" });
  res.end("WebSocket only");
});

// Every session runs inside bubblewrap, and the sandbox is built from
// NOTHING up: an empty root with only /usr (programs and libraries) read-only,
// the session's throwaway workdir, and the three files it needs. xibe can
// run commands (Ctrl+G runs a reply's code block; MCP servers and hooks are
// config), so the process is treated as hostile.
//
// It used to start from the whole host read-only and hide /home, /tmp, /root
// and /opt. That left everything else the service user can reach: /run (the
// Docker socket, which is root on the host, and the user's D-Bus session bus:
// --unshare-net does not stop a unix socket that has a path), /etc (the
// deploy hook's secret), /var and /srv. Hiding known-bad paths cannot be
// kept complete; listing the few good ones can.
// LIVE_SANDBOX=0 turns the sandbox off for local dev.
const BWRAP = process.env.LIVE_SANDBOX === "0" ? null : ["/usr/bin/bwrap", "/bin/bwrap"].find((p) => fs.existsSync(p)) ?? null;
if (!BWRAP && process.env.LIVE_SANDBOX !== "0") {
  console.error("[live] bubblewrap not found; refusing to start without a sandbox (LIVE_SANDBOX=0 to override)");
  process.exit(1);
}
const BIN_REAL = fs.realpathSync(XIBE_BIN.includes("/") ? XIBE_BIN : path.join("/usr/bin", XIBE_BIN));
const NODE = fs.realpathSync(process.execPath);
if (BWRAP && !NODE.startsWith("/usr/")) {
  console.error(`[live] node is at ${NODE}; the sandbox only carries /usr, so it could not start there`);
  process.exit(1);
}
// /bin, /lib and friends: on a merged-/usr system they are symlinks into
// /usr, recreated as such; where they are real directories they are bound.
function usrLinks() {
  const out = [];
  for (const p of ["/bin", "/sbin", "/lib", "/lib64", "/lib32"]) {
    let st;
    try { st = fs.lstatSync(p); } catch { continue; }
    if (st.isSymbolicLink()) out.push("--symlink", fs.readlinkSync(p), p);
    else if (st.isDirectory()) out.push("--ro-bind", p, p);
  }
  return out;
}
const USR_LINKS = usrLinks();
// The few /etc files a program expects, written here rather than taken from
// the host: xibe resolves "localhost" (no /etc/hosts means a DNS query that
// has nowhere to go), and tools look the user up by uid.
const ETC_DIR = path.join(SOCK_DIR, "etc");
fs.mkdirSync(ETC_DIR);
fs.writeFileSync(path.join(ETC_DIR, "hosts"), "127.0.0.1 localhost\n::1 localhost\n");
fs.writeFileSync(path.join(ETC_DIR, "passwd"), `demo:x:${process.getuid()}:${process.getgid()}:demo:/home/demo:/bin/sh\n`);
fs.writeFileSync(path.join(ETC_DIR, "group"), `demo:x:${process.getgid()}:\n`);
export function sandboxArgs(work) {
  return [
    "--unshare-all",                      // user, pid, net, ipc, uts, cgroup
    "--die-with-parent",
    "--ro-bind", "/usr", "/usr",
    ...USR_LINKS,
    "--dev", "/dev", "--proc", "/proc",
    "--tmpfs", "/tmp", "--tmpfs", "/run", "--tmpfs", "/var",
    "--dir", "/etc",
    "--ro-bind-try", "/etc/ld.so.cache", "/etc/ld.so.cache",
    "--ro-bind-try", "/etc/localtime", "/etc/localtime",
    "--ro-bind", path.join(ETC_DIR, "hosts"), "/etc/hosts",
    "--ro-bind", path.join(ETC_DIR, "passwd"), "/etc/passwd",
    "--ro-bind", path.join(ETC_DIR, "group"), "/etc/group",
    "--ro-bind", BIN_REAL, "/opt/xibe/xibe",
    "--ro-bind", BRIDGE, "/opt/xibe/bridge.mjs",
    "--ro-bind", MOCK_SOCK, "/opt/xibe/mock.sock",
    "--bind", work, "/home/demo",
    "--chdir", "/home/demo",
    "--setenv", "HOME", "/home/demo",
  ];
}
function sandboxed(work, args) {
  if (!BWRAP) return { file: BIN_REAL, args, ollama: OLLAMA_HOST, cwd: work, home: work };
  return { file: BWRAP, cwd: "/", home: "/home/demo", ollama: "127.0.0.1:11434", args: [
    ...sandboxArgs(work),
    "--", NODE, "/opt/xibe/bridge.mjs", "/opt/xibe/mock.sock", "/opt/xibe/xibe", ...args,
  ] };
}

const wss = new WebSocketServer({ server: httpServer, path: "/live/ws" });
const sessions = new Set();

// One sandboxed xibe for one browser. `io` is the transport:
// send(bytes) and close(reason).
// Returns the session ({ write, resize, end }) or a string saying why not.
export function startSession(ip, cols, rows, io) {
  const mine = [...sessions].filter((s) => s.ip === ip).length;
  if (sessions.size >= MAX_SESSIONS || mine >= MAX_PER_IP) return "Live demo is at capacity — try again in a minute.";

  // throwaway sandbox workdir so xibe's filesystem tools have somewhere
  // harmless to point at.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "xibe-live-"));
  seedWorkspace(work);

  const run = sandboxed(work, ["--provider", "ollama", "-m", "xibe-demo:latest"]);
  // a clean environment: nothing of the service's own (keys, tokens, paths)
  const env = {
    PATH: "/usr/local/bin:/usr/bin:/bin",
    LANG: process.env.LANG || "C.UTF-8",
    HOME: run.home,                     // isolate creds/threads to the workdir
    XIBE_OLLAMA_HOST: run.ollama,    // point the real binary at the mock
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
    XIBE_PROFILE: "ask",
  };

  let pty;
  try {
    pty = ptySpawn(run.file, run.args, {
      name: "xterm-256color",
      cols: Math.max(20, cols | 0 || 100),
      rows: Math.max(6, rows | 0 || 30),
      cwd: run.cwd,
      env,
    });
  } catch (e) {
    cleanupDir(work);
    return "Could not start xibe: " + e.message;
  }

  const sess = { pty, work, ip, lastActivity: Date.now() };
  sessions.add(sess);
  console.log(`[live] session up (${sessions.size} active, ${io.kind}) → ${work}`);

  // one message per ~frame, not one per write(): a streamed reply is many
  // tiny writes, and each message costs the browser a parse + a paint
  let out = "", flushT = null;
  const flush = () => { flushT = null; if (out) { io.send(out); out = ""; } };
  pty.onData((d) => {
    sess.lastActivity = Date.now();
    out += d;
    if (out.length > 64 * 1024) flush();
    else if (!flushT) flushT = setTimeout(flush, 12);
  });

  pty.onExit(() => end("xibe exited"));

  const hardTimer = setTimeout(() => end("session time limit reached"), SESSION_MS);
  const idleTimer = setInterval(() => {
    if (Date.now() - sess.lastActivity > IDLE_MS) end("idle timeout");
  }, 15000);

  function end(reason) {
    if (!sessions.has(sess)) return;
    sessions.delete(sess);
    clearTimeout(hardTimer);
    clearInterval(idleTimer);
    try { pty.kill(); } catch {}
    try { io.close(reason); } catch {}
    cleanupDir(work);
    console.log(`[live] session down (${sessions.size} active): ${reason}`);
  }

  return {
    write: (s) => { sess.lastActivity = Date.now(); pty.write(s); },
    resize: (c, r) => { try { pty.resize(Math.max(20, c | 0), Math.max(6, r | 0)); } catch {} },
    end,
  };
}

wss.on("connection", (ws, req) => {
  const ip = String(req.headers["x-real-ip"] || req.socket.remoteAddress || "");
  // the browser sends its terminal size up front (?cols=&rows=), so xibe
  // starts at that size and its first frame is final: no resize, no redraw
  const q = new URL(req.url || "/", "http://x").searchParams;
  const clamp = (v, lo, hi, d) => (Number.isFinite(+v) && +v > 0 ? Math.min(hi, Math.max(lo, +v | 0)) : d);
  const cols = clamp(q.get("cols"), 20, 300, 100), rows = clamp(q.get("rows"), 6, 120, 30);
  const s = startSession(ip, cols, rows, {
    kind: "web",
    send: (d) => { if (ws.readyState === ws.OPEN) ws.send(d); },
    close: (reason) => {
      try { ws.send(JSON.stringify({ t: "end", m: reason })); } catch {}
      try { ws.close(); } catch {}
    },
  });
  if (typeof s === "string") {
    try { ws.send(JSON.stringify({ t: "err", m: s })); } catch {}
    ws.close();
    return;
  }
  ws.on("message", (raw) => {
    // control frames are JSON ({resize}); everything else is raw keystrokes
    const str = raw.toString();
    if (str.startsWith("\x00json:")) {
      try {
        const msg = JSON.parse(str.slice(6));
        if (msg.t === "resize" && msg.cols && msg.rows) {
          const c = clamp(msg.cols, 20, 300, cols), r = clamp(msg.rows, 6, 120, rows);
          s.resize(c, r);
        }
      } catch {}
      return;
    }
    s.write(str);
  });
  ws.on("close", () => s.end("client disconnected"));
  ws.on("error", () => s.end("socket error"));
});

httpServer.listen(PORT, "127.0.0.1", () => {
  console.log(`[live] ws server on 127.0.0.1:${PORT} (path /live/ws)`);
});

// ---- helpers -------------------------------------------------------------
function seedWorkspace(dir) {
  try {
    // xibe's own settings for the demo: its defaults (full motion), unless
    // LIVE_MOTION says otherwise (0 full, 1 reduced, 2 off). Output is
    // frame-batched and the replay pauses underneath, so full motion costs a
    // phone ~4 long tasks in 6 s (measured, 4x CPU throttle).
    const motion = Number(process.env.LIVE_MOTION ?? 0);
    fs.mkdirSync(path.join(dir, ".xibe"), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, ".xibe", "settings.json"), JSON.stringify({ ui: { motion } }) + "\n");
  } catch {}
  try {
    fs.writeFileSync(path.join(dir, "README.md"),
      "# demo workspace\n\nThis is a throwaway sandbox for the xibe live demo.\n" +
      "Nothing here is real — the model is a mock and the directory is deleted when you leave.\n");
    fs.writeFileSync(path.join(dir, "hello.py"),
      "def greet(name):\n    return f\"hello, {name}!\"\n\n\nprint(greet(\"xibe\"))\n");
  } catch {}
}

function cleanupDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

// graceful shutdown
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    for (const s of sessions) { try { s.pty.kill(); } catch {} cleanupDir(s.work); }
    cleanupDir(SOCK_DIR);
    process.exit(0);
  });
}
