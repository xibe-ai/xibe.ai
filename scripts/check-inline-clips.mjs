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
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const figs = await page.$$eval("figure[data-clip-inline]", (els) => els.map((f) => ({
    id: f.dataset.clipInline, title: f.querySelector(".clip-fig-title")?.textContent, caption: f.querySelector("figcaption")?.textContent ?? "",
    text: [...f.querySelectorAll(".replay-grid[data-for=dark] > div")].map((r) => r.textContent).join("\n"),
    shown: [...f.querySelectorAll(".replay-grid")].filter((g) => getComputedStyle(g).display !== "none").length,
    btnHidden: f.querySelector(".clip-fig-btn")?.hidden,
  })));
  ok(figs.length > 0, `no JS: ${figs.length} clip(s) in the page`);
  for (const f of figs) {
    ok(f.text.replace(/\s/g, "").length > 200, `no JS: ${f.id} has its screen (${f.text.replace(/\s/g, "").length} chars)`);
    ok(f.shown === 1, `no JS: ${f.id} shows one theme's screen`);
    ok(f.caption.length > 20 && !!f.title, `no JS: ${f.id} has a title and a caption`);
    ok(f.btnHidden === true, `no JS: ${f.id} has no dead play button`);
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
      loaded: f.hasAttribute("data-loaded"), playing: f.hasAttribute("data-playing"), btn: f.querySelector(".clip-fig-btn").textContent,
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
    await page.click(`figure[data-clip-inline="${id}"] .clip-fig-btn`);
    const c = await state(id);
    await page.waitForTimeout(700);
    const d = await state(id);
    ok(!c.playing && c.btn === "play" && d.text === c.text, `${id}: pause holds the screen`);
    await page.click(`figure[data-clip-inline="${id}"] .clip-fig-btn`);
    await page.waitForTimeout(900);
    const e = await state(id);
    ok(e.playing && e.text !== d.text, `${id}: play carries on from there`);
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
  const dark = await state(first);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await page.waitForTimeout(1200);
  const light = await state(first);
  ok(light.playing && light.bg !== dark.bg, `${first}: follows the site theme (${dark.bg} → ${light.bg})`);
  if (shot) await page.screenshot({ path: shot });
  ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  // a narrow phone
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await phone.goto(url, { waitUntil: "networkidle" });
  const narrow = await phone.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth,
    w: Math.round([...document.querySelectorAll("figure[data-clip-inline] .replay-grid")].map((g) => g.getBoundingClientRect().width).find((w) => w > 0) ?? 0) }));
  ok(!narrow.over && narrow.w > 250, `390px wide: fits (${narrow.w}px grid), no sideways scroll`);
}
// 3. reduced motion: nothing starts by itself
{
  const page = await (await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  await page.$eval("figure[data-clip-inline]", (f) => f.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1200);
  const s = await page.$eval("figure[data-clip-inline]", (f) => ({ playing: f.hasAttribute("data-playing"), btn: f.querySelector(".clip-fig-btn").textContent, hidden: f.querySelector(".clip-fig-btn").hidden }));
  ok(!s.playing && s.btn === "play" && !s.hidden, "reduced motion: stays still, with a play button");
  await page.click("figure[data-clip-inline] .clip-fig-btn");
  await page.waitForSelector("figure[data-clip-inline][data-playing]", { timeout: 8000 }).catch(() => {});
  ok(await page.$eval("figure[data-clip-inline]", (f) => f.hasAttribute("data-playing")), "reduced motion: plays when asked");
}
await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : "\nall good");
process.exit(fails.length ? 1 : 0);
