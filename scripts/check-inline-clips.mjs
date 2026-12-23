#!/usr/bin/env node
// Check the clips shown in a docs page (:::clip, ClipFigure + ClipInline) in a
// real headless browser: each has a server-rendered screen before any JS, then
// plays in place once on screen, pauses on its button, and follows the theme.
//
//   node scripts/check-inline-clips.mjs http://localhost:3000/docs/background [out.png]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright-core");

const url = process.argv[2];
const shot = process.argv[3];
if (!url) throw new Error("usage: check-inline-clips.mjs <url> [screenshot.png]");
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome-stable" });
const fails = [];
const ok = (cond, what) => { if (!cond) fails.push(what); console.log(`${cond ? "✓" : "✗"} ${what}`); };

// 1. without JS: the page still shows every clip's screen
{
  const page = await (await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(url, { waitUntil: "load" });
  const figs = await page.$$eval("figure[data-clip-inline]", (els) => els.map((f) => ({
    id: f.dataset.clipInline, title: f.querySelector(".clip-fig-title")?.textContent, caption: f.querySelector("figcaption")?.textContent ?? "",
    text: [...f.querySelectorAll(".replay-grid[data-for=dark] > div")].map((r) => r.textContent).join("\n"),
    shown: [...f.querySelectorAll(".replay-grid")].filter((g) => getComputedStyle(g).display !== "none").length,
    btnHidden: [...f.querySelectorAll(".clip-fig-btn")].every((b) => b.hidden) && !f.querySelector(".clip-fig-bar").hasAttribute("role"),
  })));
  ok(figs.length > 0, `no JS: ${figs.length} clip(s) in the page`);
  for (const f of figs) {
    ok(f.text.replace(/\s/g, "").length > 200, `no JS: ${f.id} has its screen (${f.text.replace(/\s/g, "").length} chars)`);
    ok(f.shown === 1, `no JS: ${f.id} shows one theme's screen`);
    ok(f.caption.length > 20 && !!f.title, `no JS: ${f.id} has a title and a caption`);
    ok(f.btnHidden === true, `no JS: ${f.id} has no dead controls`);
  }
}

// 2. with JS: plays when on screen, pauses, follows the theme
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(url, { waitUntil: "networkidle" });
  const ids = await page.$$eval("figure[data-clip-inline]", (els) => els.map((f) => f.dataset.clipInline));
  const state = (id) => page.$eval(`figure[data-clip-inline="${id}"]`, (f) => {
    const live = f.querySelector(".replay-grid[data-live]");
    const r = f.getBoundingClientRect(), g = (live ?? f.querySelector(".replay-grid")).getBoundingClientRect();
    return {
      loaded: f.hasAttribute("data-loaded"), playing: f.hasAttribute("data-playing"), btn: f.querySelector('[data-act="toggle"]').textContent,
      now: Number(f.querySelector(".clip-fig-bar").getAttribute("aria-valuenow")), max: Number(f.querySelector(".clip-fig-bar").getAttribute("aria-valuemax")),
      text: live ? [...live.children].map((d) => d.textContent).join("\n") : "", bar: f.querySelector(".clip-fig-bar > i").style.transform,
      w: Math.round(r.width), gridW: Math.round(g.width), gridH: Math.round(g.height),
      overflow: document.documentElement.scrollWidth > innerWidth,
      shown: [...f.querySelectorAll(".replay-grid")].filter((x) => getComputedStyle(x).display !== "none").length,
      bg: live ? live.style.background : "",
    };
  });
  for (const id of ids) {
    await page.$eval(`figure[data-clip-inline="${id}"]`, (f) => f.scrollIntoView({ block: "center" }));
    await page.waitForSelector(`figure[data-clip-inline="${id}"][data-playing]`, { timeout: 8000 }).catch(() => {});
    const a = await state(id);
    ok(a.loaded && a.playing && a.btn === "pause", `${id}: plays once on screen`);
    ok(a.shown === 1, `${id}: only the playing screen shows`);
    ok(a.gridW > 400 && a.gridH > 200 && !a.overflow, `${id}: ${a.w}px wide, grid ${a.gridW}×${a.gridH}, no sideways scroll`);
    await page.waitForTimeout(2500);
    const b = await state(id);
    ok(b.text !== a.text && b.bar !== a.bar, `${id}: the screen and the progress line move`);
    await page.click(`figure[data-clip-inline="${id}"] [data-act="toggle"]`);
    const c = await state(id);
    await page.waitForTimeout(700);
    const d = await state(id);
    ok(!c.playing && c.btn === "play" && d.text === c.text, `${id}: pause holds the screen`);
    // the progress line is a slider: End shows the last screen, Home the first, paused all along
    await page.focus(`figure[data-clip-inline="${id}"] .clip-fig-bar`);
    await page.keyboard.press("End"); await page.waitForTimeout(250);
    const atEnd = await state(id);
    await page.keyboard.press("Home"); await page.waitForTimeout(250);
    const atStart = await state(id);
    ok(atEnd.max > 3 && atEnd.now === atEnd.max && atStart.now === 0 && atEnd.text !== atStart.text && !atStart.playing, `${id}: the slider seeks (0 … ${atEnd.max}s) and stays paused`);
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); await page.waitForTimeout(250);
    ok((await state(id)).now === 2, `${id}: arrow keys step a second`);
    await page.click(`figure[data-clip-inline="${id}"] [data-act="toggle"]`);
    await page.waitForTimeout(900);
    const e = await state(id);
    ok(e.playing && e.now >= 2, `${id}: play carries on from there`);
    await page.waitForTimeout(1500);
    await page.click(`figure[data-clip-inline="${id}"] [data-act="restart"]`);
    await page.waitForTimeout(400);
    const r = await state(id);
    ok(r.playing && r.now <= 1, `${id}: restart plays from the start`);
  }
  // off screen: it stops
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(400);
  const last = ids.at(-1);
  if (ids.length > 1) ok(!(await state(last)).playing, `${last}: pauses when it leaves the screen`);
  // the other theme: a playing clip switches recording
  const first = ids[0];
  await page.$eval(`figure[data-clip-inline="${first}"]`, (f) => f.scrollIntoView({ block: "center" }));
  await page.waitForSelector(`figure[data-clip-inline="${first}"][data-playing]`, { timeout: 8000 }).catch(() => {});
  const before = await state(first);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light"));
  await page.waitForTimeout(1200);
  const after = await state(first);
  ok(after.playing && after.bg !== before.bg, `${first}: follows the site theme (${before.bg} → ${after.bg})`);
  if (shot) await page.screenshot({ path: shot });
  ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  // a narrow phone: readable letters, panned inside the frame; "fit" shows it whole
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(url, { waitUntil: "networkidle" });
  const narrow = () => phone.evaluate(() => { const f = document.querySelector("figure[data-clip-inline]"); const g = [...f.querySelectorAll(".replay-grid")].find((x) => x.getBoundingClientRect().width > 0); const s = f.querySelector(".replay-screen"); const z = f.querySelector('[data-act="zoom"]');
    return { over: document.documentElement.scrollWidth > innerWidth, px: parseFloat(getComputedStyle(g).fontSize), pans: s.scrollWidth > s.clientWidth + 4, zoomBtn: z.hidden ? null : z.textContent, btnH: Math.round(f.querySelector('[data-act="toggle"]').getBoundingClientRect().height) }; });
  const z1 = await narrow();
  ok(!z1.over && z1.px >= 9.5 && z1.pans && z1.zoomBtn === "fit", `390px wide: ${z1.px.toFixed(1)}px letters, pans in its frame, no sideways page scroll`);
  ok(z1.btnH >= 44, `390px wide: controls are ${z1.btnH}px tall`);
  await phone.tap('figure[data-clip-inline] [data-act="zoom"]');
  const z2 = await narrow();
  ok(!z2.pans && z2.zoomBtn === "zoom" && z2.px < z1.px, `390px wide: "fit" shows the whole screen (${z2.px.toFixed(1)}px)`);
}
// 3. reduced motion: nothing starts by itself
{
  const page = await (await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  await page.$eval("figure[data-clip-inline]", (f) => f.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1200);
  const s = await page.$eval("figure[data-clip-inline]", (f) => ({ playing: f.hasAttribute("data-playing"), btn: f.querySelector('[data-act="toggle"]').textContent, hidden: f.querySelector('[data-act="toggle"]').hidden }));
  ok(!s.playing && s.btn === "play" && !s.hidden, "reduced motion: stays still, with a play button");
  await page.click('figure[data-clip-inline] [data-act="toggle"]');
  await page.waitForSelector("figure[data-clip-inline][data-playing]", { timeout: 8000 }).catch(() => {});
  ok(await page.$eval("figure[data-clip-inline]", (f) => f.hasAttribute("data-playing")), "reduced motion: plays when asked");
}
await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : "\nall good");
process.exit(fails.length ? 1 : 0);
