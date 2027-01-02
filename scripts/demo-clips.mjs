// Docs clips: short recordings of the real xibe, made by record-demo.mjs
// (DEMO_CLIP=<id>) and shown in the docs when you hover a key or a phrase
// that names the feature. `node scripts/record-clips.mjs` re-records them all
// against the current xibe and refuses any recording whose `expect` checks
// fail, so a UI change can't silently publish a wrong clip.
//
// A clip:
//   title     shown in the clip window's header
//   on        [{ keys, context? }] — the [[keys]] in the docs that show this
//             clip. With `context` (a string or several), only under a heading
//             containing it (Ctrl+R reviews diffs, renames under "Thread list")
//   keys      the key script: { wait: ms } · { type: "text", cps } · { key }
//             raw bytes · { done: true } wait for the scripted answer · { mark }
//             name this moment for `expect`
//   steps     scripted model turns for each message sent (see record-demo.mjs)
//   pick      instead of steps, when the turns don't come in a fixed order:
//             ({ turn, toolResults, has(text) }) → the step for this request
//   subSteps  the turns of the subagent it starts
//   files     { path: content } added to the project for this clip only
//   caption   the line under the clip where a page shows it (:::clip <id>)
//   poster    the mark whose screen stands there before it plays (default: the end)
//   expect    [{ at: mark | "end", has: "text" | /re/ }]: must be on screen
//   kitty     answer the kitty keyboard query (Ctrl+Tab, Shift+Enter need it)
//   cols/rows terminal size (default 84×24), models: what the mock host lists

export const KEY = {
  enter: "\r", esc: "\x1b", tab: "\t", sTab: "\x1b[Z", bs: "\x7f",
  up: "\x1b[A", down: "\x1b[B", right: "\x1b[C", left: "\x1b[D",
  altEnter: "\x1b\r", altUp: "\x1b[1;3A", altDown: "\x1b[1;3B", altLeft: "\x1b[1;3D", altRight: "\x1b[1;3C",
  altBs: "\x1b\x7f", altD: "\x1bd", altK: "\x1bk",
  ctrl: (c) => String.fromCharCode(c.toUpperCase().charCodeAt(0) - 64),
  ctrlSlash: "\x1f", ctrlTab: "\x1b[9;5u", shiftEnter: "\x1b[13;2u",
};
const C = KEY.ctrl;
const SIZE = { cols: 84, rows: 24 };
const MODELS = ["qwen3-coder:30b", "devstral:24b", "gpt-oss:20b", "deepseek-r1:32b", "llama3.3:70b", "qwen2.5-coder:14b"];
const ANSWER = (text) => [{ final: text }];
const say = (text, cps = 40) => [{ type: text, cps }, { wait: 150 }, { key: KEY.enter }, { done: true }, { wait: 500 }];

const TODO = (done) => ({ todos: [
  "Read the migration guide", "Update the config loader", "Run the test suite",
].map((content, i) => ({ content, status: i < done ? "completed" : i === done ? "in_progress" : "pending" })) });

const EDIT_TWO = [
  { tools: [
    ["edit", { path: "auth/handler.py", edits: [
      { old_text: `    return fetch_remote(user_id)\n`, new_text: `    if user_id is None:\n        raise ValueError("user_id is required")\n    return fetch_remote(user_id)\n` },
    ] }],
    ["edit", { path: "net/remote.py", edits: [
      { old_text: `def fetch_remote(user_id):\n`, new_text: `def fetch_remote(user_id: int) -> str:\n` },
    ] }],
  ] },
  { final: "Added the check and typed fetch_remote." },
];

export const CLIPS = {
  // ── global ──────────────────────────────────────────────────────────────
  "command-palette": {
    title: "Command palette", on: [{ keys: ["Ctrl+K"] }], ...SIZE,
    keys: [{ wait: 500 }, { key: C("k") }, { wait: 1100 }, { type: "thre", cps: 8 }, { wait: 900, mark: "filtered" },
      { key: KEY.down }, { wait: 500 }, { key: KEY.down }, { wait: 1200 }, { key: KEY.esc }, { wait: 500 }],
    expect: [{ at: "filtered", has: "Command Palette" }, { at: "filtered", has: "Open threads" }],
  },
  "model-picker": {
    title: "Model picker", on: [{ keys: ["Ctrl+/"] }, { keys: ["Ctrl+F", "Enter", "↑", "↓", "Esc"], context: "model picker" }], ...SIZE, models: MODELS,
    keys: [{ wait: 500 }, { key: KEY.ctrlSlash }, { wait: 1200 }, { key: KEY.down }, { wait: 450 }, { key: KEY.down }, { wait: 450 },
      { type: "dev", cps: 7 }, { wait: 1300, mark: "search" }, { key: KEY.enter }, { wait: 1400 }],
    expect: [{ at: "search", has: "Devstral" }, { at: "end", has: "Devstral 24b" }],
  },
  "model-swap": {
    title: "Swap to the previous model", on: [{ keys: ["Ctrl+Tab"] }], ...SIZE, models: MODELS, kitty: true,
    keys: [{ wait: 400 }, { key: KEY.ctrlSlash }, { wait: 700 }, { type: "deepseek", cps: 10 }, { wait: 900 }, { key: KEY.enter },
      { wait: 1500, mark: "picked" }, { key: KEY.ctrlTab }, { wait: 1500, mark: "swapped" }, { key: KEY.ctrlTab }, { wait: 1500 }],
    expect: [{ at: "picked", has: /Deepseek R1/i }, { at: "swapped", has: /Qwen3 Coder 30b\s+▌/ }],
  },
  "provider-picker": {
    title: "Provider picker", on: [{ keys: ["Ctrl+P"] }, { keys: ["Ctrl+D", "Enter", "↑", "↓", "Esc", "c", "u", "o"], context: ["provider picker", "Pick a provider", "Adding one from the TUI"] }], ...SIZE,
    keys: [{ wait: 500 }, { key: C("p") }, { wait: 1400 }, { key: KEY.down }, { wait: 500 }, { key: KEY.down }, { wait: 500 },
      { key: KEY.down }, { wait: 1500, mark: "open" }, { key: KEY.esc }, { wait: 500 }],
    expect: [{ at: "open", has: "Providers" }],
  },
  profiles: {
    title: "Permission profiles", on: [{ keys: ["S-Tab", "Shift+Tab"] }], ...SIZE,
    keys: [{ wait: 700 }, { key: KEY.sTab }, { wait: 1300, mark: "ask" }, { key: KEY.sTab }, { wait: 1300, mark: "minimal" }, { key: KEY.sTab }, { wait: 1300 }],
    expect: [{ at: "ask", has: /A\s?S\s?K/ }, { at: "minimal", has: /M\s?I\s?N\s?I\s?M\s?A\s?L/ }, { at: "end", has: /W\s?R\s?I\s?T\s?E/ }],
  },
  "permission-prompt": {
    title: "Asking before it acts", on: [], ...SIZE,
    steps: [
      { say: "Running the tests.", tools: [["shell", { command: "python3 -m unittest -q", display_description: "Run the tests" }]] },
      { final: "One failing test: repeat lookups hit the network each time." },
    ],
    keys: [{ wait: 400 }, { key: KEY.sTab }, { wait: 700 }, { type: "run the tests", cps: 40 }, { key: KEY.enter }, { wait: 2600, mark: "asked" },
      { type: "y", cps: 2 }, { done: true }, { wait: 1200 }],
    expect: [{ at: "asked", has: /[Aa]llow|[Aa]pprove|[Pp]ermission/ }, { at: "end", has: "failing test" }],
  },
  "todo-plan": {
    title: "Plan view", on: [{ keys: ["Ctrl+T"] }], ...SIZE,
    steps: [{ say: "Planning it out.", tools: [["todo", TODO(1)]] }, { final: "Plan's ready; I'm on step 2." }],
    keys: [{ wait: 400 }, ...say("migrate the config loader to v2"), { key: C("t") }, { wait: 2600, mark: "plan" }, { key: KEY.esc }, { wait: 500 }],
    expect: [{ at: "plan", has: "Update the config loader" }],
  },
  "diff-review": {
    title: "Review changes", on: [{ keys: ["Ctrl+R"] },
      { keys: ["j", "k", "h", "l", "y", "n", "Enter", "Tab", "↑", "↓", "Ctrl+A", "Ctrl+X", "Esc", "q", "PgDn", "PgUp", "Ctrl+D", "Ctrl+U"], context: "Review pane" }],
    ...SIZE, steps: EDIT_TWO,
    keys: [{ wait: 400 }, ...say("type resolve and reject a missing user id"), { key: C("r") }, { wait: 2000, mark: "review" },
      { type: "y", cps: 2 }, { wait: 1300, mark: "kept" }, { type: "n", cps: 2 }, { wait: 1500, mark: "undone" }, { key: KEY.esc }, { wait: 700 }],
    expect: [{ at: "review", has: "Review changes" }, { at: "kept", has: /1 kept/ }, { at: "undone", has: /1 undone/ }],
  },
  "inspect-outputs": {
    title: "Inspect tool outputs", on: [{ keys: ["Ctrl+O"] }], ...SIZE,
    steps: [{ tools: [["grep", { pattern: "def " }]] }, { final: "Four functions across three files." }],
    keys: [{ wait: 400 }, ...say("list the functions"), { key: C("o") }, { wait: 1800, mark: "open" }, { key: KEY.down }, { wait: 900 }, { key: KEY.esc }, { wait: 500 }],
    expect: [{ at: "open", has: "def " }],
  },
  "smart-mode": {
    title: "Smart Mode", on: [{ keys: ["Ctrl+S"] }, { keys: ["↑", "↓", "Enter", "x", "Esc"], context: ["The overlay", "Assigning models"] }], ...SIZE,
    keys: [{ wait: 500 }, { key: C("s") }, { wait: 1800, mark: "open" }, { key: KEY.down }, { wait: 700 }, { key: KEY.down }, { wait: 1200 }, { key: KEY.esc }, { wait: 500 }],
    expect: [{ at: "open", has: /Smart/ }],
  },
  "run-code": {
    title: "Run a code block", on: [{ keys: ["Ctrl+G"] }, { keys: ["Enter", "a", "y", "Esc", "Ctrl+C"], context: "Run code blocks" }], ...SIZE,
    steps: [{ final: "Run the tests with:\n\n```sh\npython3 -m unittest -v\n```\n\nand the cache stats with:\n\n```sh\ngit log --oneline -3\n```" }],
    keys: [{ wait: 400 }, ...say("how do I run the tests?"), { key: C("g") }, { wait: 1600, mark: "list" }, { key: KEY.enter }, { wait: 2600, mark: "ran" }, { key: KEY.enter }, { wait: 1200 }],
    expect: [{ at: "list", has: "python3 -m unittest -v" }],
  },

  // ── threads ─────────────────────────────────────────────────────────────
  "new-thread": {
    title: "New thread", on: [{ keys: ["Ctrl+N"] }], ...SIZE,
    steps: ANSWER("`resolve()` returns the user's token from `fetch_remote`."),
    keys: [{ wait: 300 }, ...say("what does resolve do?"), { wait: 600, mark: "before" }, { key: C("n") }, { wait: 1600 }],
    expect: [{ at: "before", has: "fetch_remote" }, { at: "end", has: "calm middleware" }],
  },
  "thread-list": {
    title: "Thread list", on: [{ keys: ["Ctrl+J"] },
      { keys: ["↑", "↓", "Enter", "Tab", "S-Tab", "Home", "End", "PgUp", "PgDn", "Ctrl+R", "Ctrl+D", "Ctrl+N", "Esc", "←", "→", "Shift+↑", "Shift+↓", "Shift+←", "Shift+→"], context: ["Thread list", "Managing threads", "Where it's saved"] }],
    ...SIZE, steps: ANSWER("Done."),
    keys: [{ wait: 300 }, ...say("explain the token cache", 60), { key: C("n") }, { wait: 500 }, ...say("why are the tests slow", 60),
      { key: C("n") }, { wait: 500 }, ...say("add a readme section", 60), { key: C("j") }, { wait: 1500, mark: "list" },
      { key: KEY.down }, { wait: 600 }, { key: KEY.down }, { wait: 800 }, { type: "cach", cps: 7 }, { wait: 1100, mark: "filter" }, { key: KEY.enter }, { wait: 1300 }],
    expect: [{ at: "list", has: /Readme/i }, { at: "filter", has: /Token Cache|token cache/i }],
  },
  "thread-cycle": {
    title: "Quick-cycle threads", on: [{ keys: ["Alt+←/→", "Ctrl+←/→", "Alt+←", "Alt+→"] }], ...SIZE, steps: ANSWER("Done."),
    keys: [{ wait: 300 }, ...say("explain the token cache", 60), { key: C("n") }, { wait: 500 }, ...say("why are the tests slow", 60),
      // no Ctrl+J first: since xibe fdfdefbb, Alt+←/→ see threads made this
      // session (0.9.51 said "no other threads yet"; that recording stays until
      // a release passes these checks)
      { wait: 800 }, { key: KEY.altLeft }, { wait: 1600, mark: "older" }, { key: KEY.altRight }, { wait: 1600 }],
    expect: [{ at: "older", has: "explain the token cache" }, { at: "end", has: "why are the tests slow" }],
  },

  // ── composer ────────────────────────────────────────────────────────────
  "slash-commands": {
    title: "Slash commands", on: [{ keys: ["/"] }, { keys: ["Tab", "Enter", "Up", "Down", "Ctrl+P", "Ctrl+N", "Esc"], context: ["Invoking", "Browsing commands"] }], ...SIZE,
    keys: [{ wait: 500 }, { type: "/", cps: 8 }, { wait: 1200 }, { type: "mo", cps: 6 }, { wait: 1000, mark: "filtered" },
      { key: KEY.down }, { wait: 1300 }, { key: KEY.esc }, { wait: 400 }],
    expect: [{ at: "filtered", has: "/model" }],
  },
  "file-mention": {
    title: "Mention a file", on: [{ keys: ["@"] }], ...SIZE,
    keys: [{ wait: 500 }, { type: "explain ", cps: 20 }, { type: "@", cps: 8 }, { wait: 1000 }, { type: "hand", cps: 7 },
      { wait: 1000, mark: "picker" }, { key: KEY.enter }, { wait: 1300 }],
    expect: [{ at: "picker", has: "handler.py" }],
  },
  "symbol-picker": {
    title: "Jump to a symbol", on: [{ keys: ["#"] }], ...SIZE,
    keys: [{ wait: 500 }, { type: "why is ", cps: 20 }, { type: "#", cps: 8 }, { wait: 1000 }, { type: "reso", cps: 7 },
      { wait: 1200, mark: "picker" }, { key: KEY.enter }, { wait: 300 }, { type: " slow?", cps: 20 }, { wait: 1200 }],
    expect: [{ at: "picker", has: "resolve" }],
  },
  "composer-expand": {
    title: "Expanded composer", on: [{ keys: ["Ctrl+E"] }], ...SIZE,
    keys: [{ wait: 400 }, { type: "a longer prompt, ", cps: 30 }, { key: C("e") }, { wait: 1100, mark: "tall" },
      { type: "with room to think", cps: 30 }, { key: KEY.altEnter }, { type: "across several lines", cps: 30 }, { wait: 900 }, { key: C("e") }, { wait: 1100 }],
    expect: [{ at: "tall", has: "a longer prompt" }],
  },
  multiline: {
    title: "A new line in the message", on: [{ keys: ["Shift+Enter", "Alt+Enter"] }], ...SIZE, kitty: true,
    keys: [{ wait: 400 }, { type: "first, read the guide", cps: 30 }, { key: KEY.shiftEnter }, { wait: 300 }, { type: "then update the loader", cps: 30 },
      { key: KEY.shiftEnter }, { wait: 300 }, { type: "then run the tests", cps: 30 }, { wait: 1300, mark: "three" }],
    expect: [{ at: "three", has: "then update the loader" }, { at: "three", has: "then run the tests" }],
  },
  editing: {
    title: "Editing like readline", on: [{ keys: ["Ctrl+W", "Alt+D", "Ctrl+U", "Alt+K", "Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z", "Backspace", "Ctrl+←", "Ctrl+→", "Home", "End"], context: "Composer" }],
    ...SIZE,
    keys: [{ wait: 400 }, { type: "make resolve use the token cache quickly", cps: 30 }, { wait: 500 }, { key: C("w") }, { wait: 700, mark: "word" },
      { key: C("z") }, { wait: 800, mark: "undo" }, { key: C("u") }, { wait: 800, mark: "killed" }, { key: C("z") }, { wait: 1200 }],
    expect: [{ at: "word", has: "the token cache " }, { at: "undo", has: "cache quickly" }],
  },
  history: {
    title: "Message history", on: [{ keys: ["↑", "↓", "Ctrl+Shift+Z"], context: "History" }], ...SIZE, steps: ANSWER("Done."),
    keys: [{ wait: 300 }, ...say("run the tests", 50), ...say("show the diff", 50), { key: KEY.up }, { wait: 900, mark: "back1" },
      { key: KEY.up }, { wait: 900, mark: "back2" }, { key: KEY.down }, { wait: 1000 }],
    expect: [{ at: "back1", has: "show the diff" }, { at: "back2", has: "run the tests" }],
  },
  queue: {
    title: "Queue while it works", on: [{ keys: ["Alt+↑", "Alt+↓", "Alt+Backspace"] }, { keys: ["↑", "Enter", "Esc"], context: "Queue behavior" }], ...SIZE,
    steps: [{ say: "Reading the handler.", tools: [["shell", { command: "sleep 3; cat auth/handler.py", display_description: "Read the handler" }]] }, { final: "It calls `fetch_remote` every time." }],
    keys: [{ wait: 300 }, { type: "what does resolve do", cps: 40 }, { key: KEY.enter }, { wait: 900 }, { type: "then add a cache", cps: 30 }, { key: KEY.enter },
      { wait: 900, mark: "queued" }, { done: true }, { wait: 2500 }],
    expect: [{ at: "queued", has: /queued/ }],
  },
};

Object.assign(CLIPS, {
  fork: {
    title: "Fork a thread", on: [{ keys: ["↑↓", "j", "k", "Enter", "Esc"], context: "Forking" }], ...SIZE,
    steps: ANSWER("`resolve()` returns the token from `fetch_remote`, no caching."),
    keys: [{ wait: 300 }, ...say("what does resolve do?"), { key: C("k") }, { wait: 800 }, { type: "fork", cps: 8 }, { wait: 800 }, { key: KEY.enter },
      { wait: 1300, mark: "picker" }, { key: KEY.down }, { wait: 800 }, { key: KEY.enter }, { wait: 2000, mark: "forked" }],
    expect: [{ at: "picker", has: /RAG/ }, { at: "forked", has: /Fork/ }],
  },
  rewind: {
    title: "Rewind to a checkpoint", on: [{ keys: ["↑↓", "j", "k", "Enter", "Esc"], context: ["Checkpoints", "rewind"] }], ...SIZE,
    steps: EDIT_TWO,
    keys: [{ wait: 300 }, ...say("type resolve and reject a missing user id"), { key: C("k") }, { wait: 800 }, { type: "rewind", cps: 8 }, { wait: 800 },
      { key: KEY.enter }, { wait: 1800, mark: "picker" }, { key: KEY.esc }, { wait: 500 }],
    expect: [{ at: "picker", has: /turn|checkpoint/i }],
  },
});

// ── Appearance: Shape and Thinking animation ───────────────────────────────────
// `needs`: a string only an xibe with the feature contains. A binary
// without it would silently fall back (an unknown shape/style does), so
// record-clips skips the clip rather than publish the wrong look.
//
// Same turn in both shapes: a real shell call that runs for a few seconds, so
// fill's live timer on the running card shows (`● Shell  2.4s  …`).
const SHAPE_STEPS = [
  { say: "Running the tests.", tools: [["shell", { command: "sleep 3; python3 -m unittest -q", display_description: "Run the tests" }]] },
  { final: "One failing test: **repeat lookups hit the network each time**. `resolve()` never checks `TokenCache`." },
];
const shapeClip = (shape, title) => ({
  title, on: [], ...SIZE, ui: { shape }, needs: "filled panels", steps: SHAPE_STEPS,
  keys: [{ wait: 400 }, { type: "run the tests", cps: 40 }, { key: KEY.enter }, { wait: 2600, mark: "running" }, { done: true }, { wait: 1400 }],
  expect: [{ at: "running", has: "Shell" }, { at: "end", has: "failing test" }],
});
Object.assign(CLIPS, {
  "shape-stroke": shapeClip("stroke", "Shape: stroke"),
  "shape-fill": shapeClip("fill", "Shape: fill"),
});

// ── Background work (docs: /docs/background) ────────────────────────────────
// Each clip brings its own slow script (`files`), so the wait is real. Their
// model turns are picked from what the conversation holds (`pick`): a
// background job reports back as a new message, which restarts the turn count.
// `caption` is the line under the clip where the docs show it inline (:::clip),
// `poster` the mark whose screen stands there before it plays (default: the end).
const SLOW_SUITE = `#!/bin/sh
# the integration suite: slow on purpose
for t in login logout refresh expiry revoke rotate scope audit replay lockout; do
  sleep 1.2
  echo "test_$t ... ok"
done
echo
echo "Ran 10 tests in 12.0s"
echo
echo "OK"
`;
const DEV_SERVER = `#!/bin/sh
echo "dev server on http://localhost:5173"
i=0
while [ $i -lt 400 ]; do
  i=$((i + 1))
  sleep 0.6
  echo "[dev] rebuilt auth/handler.py in $((18 + i * 7 % 30))ms"
done
`;
// the same sentence record-demo.mjs knows a subagent's conversation by
const FIND_CALLERS = "Find every call to fetch_remote in this repo and report it as file:line.";
const BG = { cols: 92, rows: 26 };

Object.assign(CLIPS, {
  // Ctrl+B: stop waiting on a command. The queued question goes in, the
  // command reports back when it ends.
  "background-move": {
    title: "Move a running command to the background", on: [{ keys: ["Ctrl+B"] }], ...BG,
    caption: "A slow test run holds the turn up. A question is typed and queued, Ctrl+B moves the tests aside, the agent answers, and the tests report back when they finish.",
    needs: "queued message goes in now",
    files: { "tests/slow.sh": SLOW_SUITE },
    pick: ({ toolResults, has }) =>
      has("[background] job") ? { final: "The slow suite finished: 10 tests, all passing." }
      : has("what does resolve") ? { final: "`resolve()` returns the user's token from `fetch_remote`. The slow suite is still running; I'll report when it ends." }
      : toolResults === 0 ? { say: "Running the slow suite.", tools: [["shell", { command: "sh tests/slow.sh", display_description: "Run the slow suite" }]] }
      : { final: "Done." },
    keys: [{ wait: 400 }, { type: "run the slow tests", cps: 40 }, { wait: 150 }, { key: KEY.enter },
      { wait: 7400, mark: "hint" },                       // the box offers ctrl+b after 3 s of waiting
      { type: "what does resolve() do?", cps: 30 }, { wait: 1000, mark: "typing" }, { key: KEY.enter }, { wait: 1200, mark: "queued" },
      { key: C("b") }, { wait: 1500, mark: "moved" }, { done: true },   // the answer to the question
      { done: true }, { wait: 2600 }],                    // the suite ends and reports back
    expect: [{ at: "hint", has: /ctrl\+b to background it/ }, { at: "typing", has: "then ctrl+b sends it now" },
      { at: "moved", has: "moved to the background" }, { at: "moved", has: /You moved it to the background as proc-\d/ },
      { at: "end", has: "BACKGROUND" }, { at: "end", has: "all passing" }],
  },
  // Ctrl+D: what is running, all of its output live, and stopping it.
  "background-panel": {
    title: "Background: watch it, read it, stop it", on: [{ keys: ["Ctrl+D"] },
      { keys: ["Enter", "x", "Esc", "↑", "↓", "End", "/", "y"], context: ["Watch it", "Read all of its output", "Background (Ctrl+D)"] }], ...BG,
    caption: "A dev server started in the background. The composer names it, Ctrl+D lists it, Enter opens all of its output live, and x twice stops it.",
    poster: "panel",
    needs: "The turn is waiting on",
    files: { "scripts/dev.sh": DEV_SERVER },
    steps: [{ say: "Starting it in the background.", tools: [["process_start", { command: "sh scripts/dev.sh" }]] },
      { final: "The dev server is up at http://localhost:5173. It keeps running in the background." }],
    keys: [{ wait: 400 }, ...say("start the dev server"), { wait: 1500, mark: "chip" },
      { key: C("d") }, { wait: 2600, mark: "panel" }, { key: KEY.enter }, { wait: 3600, mark: "live" }, { key: KEY.esc }, { wait: 1100, mark: "back" },
      { type: "x", cps: 2 }, { wait: 1300, mark: "confirm" }, { type: "x", cps: 2 }, { wait: 2000, mark: "stopped" }, { key: KEY.esc }, { wait: 700 }],
    expect: [{ at: "chip", has: /↗ .*dev\.sh/ }, { at: "panel", has: /RUNNING IN THE BACKGROUND/i }, { at: "panel", has: "all output" },
      { at: "live", has: "LIVE" }, { at: "live", has: "[dev] rebuilt" }, { at: "back", has: /RUNNING IN THE BACKGROUND/i },
      { at: "confirm", has: "x again to stop" }, { at: "stopped", has: /FINISHED/i }, { at: "stopped", has: /stopped/ }],
  },
  // A subagent started in the background: go inside it, come back, get its report.
  "background-subagent": {
    title: "A subagent in the background", on: [], ...BG,
    caption: "An explorer is started in the background. Ctrl+D lists it, Enter goes inside its conversation, Esc goes back to the list and Esc again closes it. Its report arrives in the thread when it is done.",
    needs: "The turn is waiting on",
    pick: ({ toolResults, has }) =>
      has("[background] subagent") ? { final: "The explorer is back: one call site, `auth/handler.py:6`, inside `resolve()`." }
      : toolResults === 0 ? { say: "An explorer can look while we carry on.", tools: [["task", { agent_type: "explorer", background: true, prompt: FIND_CALLERS, display_description: "Find fetch_remote callers" }]] }
      : { final: "It's looking in the background. Ask me anything meanwhile." },
    subSteps: [{ ttft: 2600, say: "Searching for calls.", tools: [["grep", { pattern: "fetch_remote" }]] },
      { ttft: 3200, say: "Reading the one caller.", tools: [["read", { path: "auth/handler.py" }]] },
      { ttft: 3400, final: "One call site: `auth/handler.py:6` in `resolve()`. `net/remote.py` only defines it." }],
    keys: [{ wait: 400 }, { type: "find who calls fetch_remote, in the background", cps: 40 }, { wait: 150 }, { key: KEY.enter }, { done: true },
      { wait: 1000, mark: "started" }, { key: C("d") }, { wait: 2200, mark: "panel" }, { key: KEY.enter }, { wait: 3400, mark: "inside" },
      { key: KEY.esc }, { wait: 1300, mark: "list" }, { key: KEY.esc }, { wait: 900, mark: "out" }, { done: true }, { wait: 2600 }],
    expect: [{ at: "started", has: /Started in the background as sa-/ }, { at: "panel", has: /RUNNING IN THE BACKGROUND/i }, { at: "panel", has: "explorer" },
      { at: "inside", has: "esc back" }, { at: "out", has: /↗ explorer/ }, { at: "end", has: "BACKGROUND" }, { at: "end", has: "one call site" }],
  },
});

// Every thinking animation (maya's kThinkings), one clip each: the model takes
// its time before the first token, so the row above the composer plays it.
// `crop: "thinking"`: published as just that row (scripts/crop-clip.mjs).
export const THINKING = ["tape", "shimmer", "spinner", "dots", "aurora", "wave", "trace", "bars", "ember",
  "scanner", "flow", "pulse", "comet", "pong", "ripple", "stars", "matrix", "decrypt", "typewriter", "quiet"];
for (const style of THINKING) {
  CLIPS[`thinking-${style}`] = {
    title: `Thinking: ${style}`, on: [], ...SIZE, ui: { activity: style }, needs: "Thinking animation", crop: "thinking",
    steps: [{ ttft: 5200, final: "`resolve()` calls `fetch_remote` on every lookup; nothing is cached." }],
    keys: [{ wait: 300 }, { type: "why is resolve slow?", cps: 40 }, { key: KEY.enter }, { wait: 3800, mark: "thinking" }, { done: true }, { wait: 900 }],
    expect: [{ at: "end", has: "nothing is cached" }],
  };
}

// ── Appearance: every setting, shown by its effect ───────────────────────────
// Each clip writes one `ui` setting into the recording's settings.json (the
// same value the Appearance panel stores; enums are stored by index) and plays
// a turn that makes the difference visible. The docs link them from the
// Appearance table (docs/website/interface.md in the xibe repo).
const CODE_ANSWER = [{ final: "Make `resolve` cache-first:\n\n```python\nfrom auth.token_cache import TokenCache\n\n_cache = TokenCache()\n\n\ndef resolve(user_id):\n    token = _cache.lookup(user_id)\n    if token is None:\n        token = fetch_remote(user_id)\n        _cache.store(user_id, token)\n    return token\n```" }];
const LONG_ANSWER = "`resolve()` asks the remote token service for every lookup, so three lookups of the same user cost three network round-trips. `TokenCache` already exists in `auth/token_cache.py` and keeps tokens in memory, but nothing calls it. Checking the cache first and only calling `fetch_remote` on a miss makes repeat lookups free, and a regression test can pin that down by counting `remote.CALLS`.";
const TOOL_TURN = [
  { say: "Looking at every function.", tools: [["grep", { pattern: "def ", display_description: "Every function" }], ["read", { path: "tests/test_handler.py" }]] },
  { final: "Five functions; the tests call `resolve` and expect one network call for three lookups." },
];
// longer than collapsed's 8-row cap, so shown and collapsed look different
const THINK_TURN = [{
  think: "Three lookups should cost one network call, so resolve() can't be caching. TokenCache exists in auth/token_cache.py with lookup and store, and nothing calls it. The test counts remote.CALLS, so the fix has to stop the second and third fetch_remote calls, not just make them cheaper. Options: memoise resolve() with functools.lru_cache, or route it through TokenCache. lru_cache would cache per process and ignore the existing class, and the README says TokenCache is where tokens live, so use that. The smallest fix is to check the cache first and fall back to fetch_remote on a miss, then store the result. Nothing else calls fetch_remote, so a cache in resolve() covers every path. Entries never expire, which matches the docstring, so no TTL handling is needed here. A regression test should resolve one user three times and assert remote.CALLS moved by exactly one.",
  final: "`resolve()` never touches `TokenCache`; checking it first makes repeat lookups free." }];
const ASK = (q, cps = 40) => [{ wait: 300 }, ...say(q, cps)];
// Ctrl+K → Settings → Enter: Appearance is the first row. Settings lists its
// panes alphabetically, so it stays first; counting arrows down to it broke
// every time a row was added (the clip recorded the Subagents pane instead).
const OPEN_APPEARANCE = [{ key: C("k") }, { wait: 900 }, { type: "settings", cps: 9 }, { wait: 600 }, { key: KEY.enter }, { wait: 1200 },
  { key: KEY.enter }];
const set = (title, ui, steps, keys, expect, extra = {}) => ({ title, on: [], ...SIZE, ui, steps, keys, expect, ...extra });

Object.assign(CLIPS, {
  // the panel itself: Ctrl+K → Settings → Appearance
  appearance: {
    title: "Appearance", on: [], ...SIZE,
    keys: [{ wait: 500 }, ...OPEN_APPEARANCE, { wait: 900, mark: "open" },
      ...Array.from({ length: 6 }, () => [{ key: KEY.down }, { wait: 450 }]).flat(), { wait: 900, mark: "rows" }, { key: KEY.esc }, { wait: 400 }, { key: KEY.esc }, { wait: 400 }],
    expect: [{ at: "open", has: /Appearance|Scheme|Theme/ }, { at: "rows", has: /Density|Shape|Motion/ }],
  },
  settings: {
    title: "Settings", on: [], ...SIZE,
    keys: [{ wait: 500 }, { key: C("k") }, { wait: 900 }, { type: "settings", cps: 9 }, { wait: 600 }, { key: KEY.enter }, { wait: 1400, mark: "open" },
      { wait: 600 }, { type: "sand", cps: 7 }, { wait: 1200, mark: "filtered" }, { key: KEY.esc }, { wait: 400 }, { key: KEY.esc }, { wait: 400 }],
    expect: [{ at: "open", has: "Settings" }, { at: "open", has: "Smart Mode" }, { at: "filtered", has: "Sandbox" }],
  },

  // Scheme: the fuzzy browser over the built-in schemes (2nd row of Appearance)
  schemes: {
    title: "Scheme browser", on: [], ...SIZE,
    keys: [{ wait: 500 }, ...OPEN_APPEARANCE, { wait: 1200 }, { key: KEY.down }, { wait: 500 }, { key: KEY.enter }, { wait: 1400, mark: "open" },
      { type: "drac", cps: 6 }, { wait: 1400, mark: "filtered" }, { key: KEY.down }, { wait: 900 }, { key: KEY.esc }, { wait: 400 }, { key: KEY.esc }, { wait: 400 }, { key: KEY.esc }, { wait: 300 }],
    expect: [{ at: "filtered", has: /Dracula/ }],
  },

  // the interface language: the Appearance and Sandbox panels are translated
  "lang-ja": set("Language: 日本語", { lang: "ja" }, undefined,
    [{ wait: 500 }, ...OPEN_APPEARANCE, { wait: 1600, mark: "panel" }, { key: KEY.esc }, { wait: 400 }, { key: KEY.esc }, { wait: 400 }],
    [{ at: "panel", has: /配 ?色|言 ?語/ }]),
  "lang-de": set("Language: Deutsch", { lang: "de" }, undefined,
    [{ wait: 500 }, ...OPEN_APPEARANCE, { wait: 1600, mark: "panel" }, { key: KEY.esc }, { wait: 400 }, { key: KEY.esc }, { wait: 400 }],
    [{ at: "panel", has: /[äöüß]|Farb|Breite|Bewegung/ }]),

  // Colors: the same turn drawn with 16 colours (tier 3). Mono (tier 4) is
  // left out: xibe renders it exactly like 16 today.
  "colors-16": set("Colors: 16", { tier: 3 }, TOOL_TURN, ASK("what functions are there?"), [{ at: "end", has: "Five functions" }]),

  // Density: how tall panels get (0 compact … 3 tall), seen on the command palette
  "density-compact": set("Density: compact", { density: 0 }, undefined,
    [{ wait: 500 }, { key: C("k") }, { wait: 1600, mark: "open" }, { key: KEY.down }, { wait: 500 }, { key: KEY.down }, { wait: 900 }, { key: KEY.esc }, { wait: 400 }],
    [{ at: "open", has: "Command Palette" }]),
  "density-tall": set("Density: tall", { density: 3 }, undefined,
    [{ wait: 500 }, { key: C("k") }, { wait: 1600, mark: "open" }, { key: KEY.down }, { wait: 500 }, { key: KEY.down }, { wait: 900 }, { key: KEY.esc }, { wait: 400 }],
    [{ at: "open", has: "Command Palette" }], { rows: 34 }),

  "prose-width": set("Prose width: 48", { prose_width: 48 }, [{ final: LONG_ANSWER }],
    ASK("why is resolve slow?"), [{ at: "end", has: "round-trips" }]),
  "compact-turns": set("Compact layout", { compact_turns: true }, ANSWER("Done."),
    [...ASK("run the tests", 50), ...say("show the diff", 50), ...say("commit it", 50)], [{ at: "end", has: "commit it" }]),
  "thread-preview-off": {
    ...CLIPS["thread-list"], title: "Thread preview: off", on: [], ui: { thread_preview: false },
  },

  // Motion: off draws each reply as it lands, no reveal (2 = off)
  "smooth-streaming": set("Smooth streaming", {}, [{ final: LONG_ANSWER }],
    [{ wait: 300 }, { type: "why is resolve slow?", cps: 40 }, { key: KEY.enter }, { wait: 2200, mark: "mid" }, { done: true }, { wait: 900 }], [{ at: "end", has: "round-trips" }]),
  "motion-off": set("Motion: off", { motion: 2 }, [{ final: LONG_ANSWER }],
    ASK("why is resolve slow?"), [{ at: "end", has: "round-trips" }]),

  "syntax-off": set("Syntax highlighting: off", { syntax: false }, CODE_ANSWER,
    ASK("make resolve cache-first"), [{ at: "end", has: "_cache.lookup" }]),
  "syntax-on": set("Syntax highlighting: on", {}, CODE_ANSWER,
    ASK("make resolve cache-first"), [{ at: "end", has: "_cache.lookup" }]),

  // Tool output: 0 collapsed / 1 preview (default) / 2 full
  "tool-output-collapsed": set("Tool output: collapsed", { tool_output: 0 }, TOOL_TURN,
    ASK("what functions are there?"), [{ at: "end", has: "Five functions" }]),
  "tool-output-preview": set("Tool output: preview", { tool_output: 1 }, TOOL_TURN,
    ASK("what functions are there?"), [{ at: "end", has: "Five functions" }]),
  "tool-output-full": set("Tool output: full", { tool_output: 2 }, TOOL_TURN,
    ASK("what functions are there?"), [{ at: "end", has: "Five functions" }], { rows: 40 }),

  // Thinking (the model's reasoning): 0 shown / 1 collapsed (default) / 2 hidden
  "reasoning-shown": set("Thinking: shown", { thinking: 0 }, THINK_TURN,
    ASK("why is resolve slow?"), [{ at: "end", has: "never touches TokenCache" }, { at: "end", has: /fall back/ }], { rows: 34 }),
  "reasoning-collapsed": set("Thinking: collapsed", { thinking: 1 }, THINK_TURN,
    ASK("why is resolve slow?"), [{ at: "end", has: "never touches TokenCache" }], { rows: 34 }),
  "reasoning-hidden": set("Thinking: hidden", { thinking: 2 }, THINK_TURN,
    ASK("why is resolve slow?"), [{ at: "end", has: "never touches TokenCache" }], { rows: 34 }),

  // Timestamps: 1 relative / 2 absolute
  "timestamps-relative": set("Timestamps: relative", { timestamps: 1 }, ANSWER("`resolve()` calls `fetch_remote` every time."),
    [...ASK("what does resolve do?"), ...say("and the cache?"), { wait: 1500 }], [{ at: "end", has: "and the cache?" }]),
  "timestamps-absolute": set("Timestamps: absolute", { timestamps: 2 }, ANSWER("`resolve()` calls `fetch_remote` every time."),
    [...ASK("what does resolve do?"), ...say("and the cache?"), { wait: 1500 }], [{ at: "end", has: "and the cache?" }]),

  // ── the screen's parts ──
  "status-bar": set("The status bar", {}, [
    { say: "Running the tests.", tools: [["shell", { command: "sleep 3; python3 -m unittest -q", display_description: "Run the tests" }]] },
    { final: "One failing test: repeat lookups hit the network each time." }],
    [{ wait: 300 }, { type: "run the tests", cps: 40 }, { key: KEY.enter }, { wait: 2400, mark: "working" }, { done: true }, { wait: 1200 }],
    [{ at: "working", has: /CTX|ctx|t\/s/ }]),
  "tool-widgets": set("Tool widgets", {}, [
    { say: "Mapping the code.", tools: [["todo", { display_description: "Plan", todos: [{ content: "Find the cache", status: "in_progress" }, { content: "Make resolve cache-first", status: "pending" }] }],
      ["repo_map", { focus: "resolve token cache", display_description: "Map the repo" }], ["grep", { pattern: "class TokenCache" }]] },
    { tools: [["edit", { path: "auth/handler.py", display_description: "Resolve through TokenCache", edits: [
      { old_text: "    return fetch_remote(user_id)\n", new_text: "    token = _cache.lookup(user_id)\n    return token or fetch_remote(user_id)\n" }] }],
      ["shell", { command: "python3 -m unittest -q", display_description: "Run the tests" }]] },
    { final: "Cache-first now." }],
    ASK("make resolve cache-first"), [{ at: "end", has: "Cache-first now" }], { rows: 34 }),
});

// Documented keys a scripted recording can't show truthfully, and why. The
// coverage report lists them apart from real gaps.
export const NOT_CLIPPED = {
  c: "copies a real OAuth device code during sign-in",
  o: "re-opens the browser during a real OAuth sign-in",
  u: "copies a real OAuth sign-in URL",
  a: "plugins panel: needs live MCP servers",
  p: "plugins panel: needs live MCP servers",
  d: "plugins panel: needs live MCP servers",
  "Ctrl+X": "Settings → Sandbox list editor (a candidate for a clip)",
  "Ctrl+U": "global Ctrl+U expands a retrieved-context card, which needs a retrieval index",
};

// Keys too generic to deserve a clip on their own (they're explained by the
// feature they sit next to); the coverage report doesn't count them as gaps.
export const GENERIC = ["Enter", "Esc", "esc", "↑", "↓", "←", "→", "Tab", "Up", "Down", "Ctrl+C", "Ctrl+L", "Ctrl+V", "Alt+V", "Ctrl+Cmd+V", "Ctrl+Shift+V"];

// ── which clip a key shows ─────────────────────────────────────────────────
// "Ctrl+K", "^K", "C-k", "ctrl k" all name the same key.
export const normKey = (k) =>
  String(k).trim().toLowerCase().replace(/^\^/, "ctrl+").replace(/^c-/, "ctrl+").replace(/\s+/g, "+").replace(/^shift\+tab$/, "s-tab");

const ctxList = (c) => (c == null ? [] : Array.isArray(c) ? c : [c]);
const ENTRIES = Object.entries(CLIPS).flatMap(([id, c]) => (c.on ?? []).flatMap((o) => o.keys.map((k) => ({ id, key: normKey(k), contexts: ctxList(o.context) }))));
const CONTEXTS = [...new Set(ENTRIES.flatMap((e) => e.contexts))];

/** The clip for a [[key]] mentioned under these headings (outermost first), or null. */
export function clipFor(key, sections = []) {
  const k = normKey(key);
  const where = sections.join(" › ");
  const inContext = CONTEXTS.filter((c) => where.includes(c));
  // inside a section that belongs to a context, that context's clip wins;
  // otherwise the key's general clip
  // the innermost matching heading wins (a table under "Thread list" inside "Keys")
  const own = ENTRIES.filter((e) => e.key === k && e.contexts.some((c) => inContext.includes(c)))
    .sort((a, b) => Math.max(...b.contexts.map((c) => where.lastIndexOf(c))) - Math.max(...a.contexts.map((c) => where.lastIndexOf(c))))[0];
  if (own) return own.id;
  const hit = ENTRIES.find((e) => e.key === k && !e.contexts.length);
  return hit ? hit.id : null;
}
