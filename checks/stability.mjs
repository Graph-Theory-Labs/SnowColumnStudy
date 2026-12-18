// The page's stability, headless on the 3090: the four faults a stress check found on 9 December 2026, each made to
// happen again. On the build of 8 December (cfcc523) all 17 parts fail; after the fixes they all pass.
//
//   node checks/stability.mjs [out-dir] [dist-dir | base-url]
//
// Serves dist/ (or the folder given) on 127.0.0.1:5218, unless an address is given. Each part opens the page afresh:
// 1. switch: a case switch on a 20 Mbit/s line from a step past the end of the new case's run (after pausing and
//    dragging the scrubber, at the scrubber's end, from the crown, into a live run and out of one): the frame loop
//    keeps running, nothing is logged, and the new case shows at a step inside its run;
// 2. throw: a frame made to throw doesn't stop the frame loop, and the error is logged once, not every frame;
// 3. race: two switches in flight, the first one's files slow (picked from the Case menu, and by arrow keys in it):
//    the menu and the block agree on the last one picked. And a switch whose files don't come: the menu goes back
//    to the case shown and the panel says so; the same switch again, the files coming, comes;
// 4. lost: the graphics card lost (the device destroyed, reason "destroyed"; the GPU process crashed, "unknown"):
//    within 2 s a message with a reload button; the frame loop stops; no page error, and nothing more in the console
//    after the first second; the reload comes back to the same case, hour and view (a baked case, a live run with its
//    settings, and one playing). Also lost while loading: the loading screen says so, with "Try again";
// 5. wide: a canvas over the GPU's largest texture (8,192 px a side): drawn within it, with the screen's shape, not
//    black, and no GPU error.

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];

const here = new URL("..", import.meta.url).pathname;
const [out = `${here}checks/out-stability`, target = `${here}dist`] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server = null;
let base = target.endsWith("/") ? target : `${target}/`;
if (!/^https?:/.test(target)) {
  server = spawn("python3", ["-m", "http.server", "5218", "--bind", "127.0.0.1", "--directory", target], { stdio: "ignore" });
  base = "http://127.0.0.1:5218/";
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await sleep(100);
  }
}
const manifest = await (await fetch(`${base}data/manifest.json`)).json();

let failures = 0;
const verdict = (name, problems, detail = "") => {
  if (problems.length) {
    failures++;
    console.log(`[${name}] FAIL ${problems.join("; ")}${detail ? ` (${detail})` : ""}`);
  } else console.log(`[${name}] ok${detail ? `: ${detail}` : ""}`);
};

const launch = () => chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });
let browser = await launch();

/** A fresh page: its console errors and warnings and its page errors, with the time they came. */
async function open(name, query, { viewport = { width: 1440, height: 900 }, dpr = 1, wait = true, loseAtOnce = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  const log = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") log.push({ t: Date.now(), kind: m.type(), text: m.text() });
  });
  page.on("pageerror", (e) => log.push({ t: Date.now(), kind: "pageerror", text: String(e) }));
  // the page's device, for the check to destroy (or destroyed at once: lost while loading)
  await page.addInitScript((atOnce) => {
    const req = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (d) {
      const dev = await req.call(this, d);
      window.__dev = dev;
      if (atOnce) dev.destroy();
      return dev;
    };
  }, loseAtOnce);
  await page.goto(base + query);
  if (wait) await ready(page);
  return { ctx, page, log };
}

const ready = (page, timeout = 60000) =>
  page.waitForFunction(() => window.__snow && !document.body.classList.contains("loading") && window.__snow.frames() > 3, null, { timeout });

const state = (page) => page.evaluate(() => ({
  cond: document.getElementById("cond").value,
  when: document.getElementById("when").textContent,
  hour: Number(document.getElementById("scrub").value),
  max: Number(document.getElementById("scrub").max),
  mode: document.getElementById("mode").value,
  drift: document.getElementById("lv-drift").value,
  frames: window.__snow.frames(),
}));

/** Whether the frame loop runs: frames counted over 0.6 s. */
async function loopRuns(page) {
  const a = await page.evaluate(() => window.__snow.frames());
  await sleep(600);
  return (await page.evaluate(() => window.__snow.frames())) > a;
}

const pick = (page, id) => page.evaluate((v) => {
  const s = document.getElementById("cond");
  s.value = v;
  s.dispatchEvent(new Event("change"));
}, id);

const scrubTo = (page, h) => page.evaluate((v) => {
  const s = document.getElementById("scrub");
  s.value = String(v < 0 ? Number(s.max) : v);
  s.dispatchEvent(new Event("input"));
}, h);

async function throttle(page, mbit) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: (mbit * 1e6) / 8, uploadThroughput: (mbit * 1e6) / 8 });
}

/** The last step of a case's run, and the years it covers (a live run's from its own file). */
const spans = new Map();
async function span(id) {
  if (spans.has(id)) return spans.get(id);
  let s = null;
  if (id.startsWith("live-")) {
    const name = id === "live-paradise" ? "paradise-2011" : id.slice(5);
    const m = await (await fetch(`${base}data/live/${name}.json`)).json();
    const t0 = Date.parse(m.start_utc + ":00Z");
    const steps = Math.floor((m.hours - 1) / m.step_h) + 1;
    s = { last: steps - 1, years: [new Date(t0).getUTCFullYear(), new Date(t0 + (m.hours - 1) * 3600e3).getUTCFullYear()] };
  } else {
    for (const k of manifest.cases) {
      for (const c of k.conditions) {
        if (c.id !== id) continue;
        const t0 = Date.parse(c.start_utc + ":00Z");
        s = { last: c.steps - 1, years: [new Date(t0).getUTCFullYear(), new Date(t0 + (c.steps - 1) * c.step_h * 3600e3).getUTCFullYear()] };
      }
    }
  }
  spans.set(id, s);
  return s;
}

/** What is wrong with the screen for case `id`: the menu, the run behind the scrubber, the hour, the readout's date. */
async function shows(page, id) {
  const st = await state(page);
  const sp = await span(id);
  const why = [];
  if (st.cond !== id) why.push(`the menu shows ${st.cond}`);
  if (st.max !== sp.last) why.push(`the scrubber runs to ${st.max}, ${id}'s run to ${sp.last}`);
  if (st.hour > st.max) why.push(`at hour ${st.hour} of ${st.max}`);
  const y = Number((st.when.match(/\b(\d{4})\b/) ?? [])[1]);
  if (!(y >= sp.years[0] && y <= sp.years[1])) why.push(`the readout says ${st.when}, not ${sp.years.join("–")}`);
  return { st, why };
}

const errorsIn = (log, from = 0, to = Infinity) => log.filter((l) => l.t >= from && l.t <= to);
const say = (log) => log.slice(0, 2).map((l) => `${l.kind}: ${l.text.slice(0, 110)}`).join(" | ");

// ---------------------------------------------------------------- 1. a switch past the new run's end, on a slow line

const SWITCHES = [
  // name, how the page opens, what is done before the switch, the case switched to
  ["after-pause", "?cond=asis&play=1", { pause: true, scrub: 1200 }, "paradise-2010"],
  ["at-end", "?cond=asis&play=1", { pause: true, scrub: -1 }, "crown"],
  ["crown-to-paradise", "?cond=crown&hour=420", {}, "paradise-2010"],
  ["into-live", "?cond=asis&hour=1200", {}, "live-paradise"],
  ["out-of-live", "?cond=asis&hour=1200", { live: "live-crown", scrub: 5000 }, "paradise-2010"],
];
for (const [name, query, before, to] of SWITCHES) {
  const { ctx, page, log } = await open(`switch-${name}`, query);
  if (before.live) {
    await pick(page, before.live);
    const last = (await span(before.live)).last;
    await page.waitForFunction((m) => Number(document.getElementById("scrub").max) === m, last, { timeout: 30000 }).catch(() => undefined);
  }
  if (before.pause) {
    await sleep(800);
    await page.evaluate(() => document.getElementById("play").click());
  }
  if (before.scrub !== undefined) await scrubTo(page, before.scrub);
  await sleep(300);
  const at = await state(page);
  await throttle(page, 20);
  await pick(page, to);
  const last = (await span(to)).last;
  const came = await page.waitForFunction((m) => Number(document.getElementById("scrub").max) === m, last, { timeout: 30000 }).then(() => true, () => false);
  await sleep(500);
  const runs = await loopRuns(page);
  const { st, why } = await shows(page, to);
  const problems = [];
  if (!came) problems.push(`${to} never came`);
  if (!runs) problems.push("the frame loop stopped");
  problems.push(...why);
  if (log.length) problems.push(`${log.length} errors: ${say(log)}`);
  verdict(`switch ${name}`, problems, `from ${at.cond} at hour ${at.hour} to ${to}: ${st.when}, hour ${st.hour} of ${st.max}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 2. a frame that throws

{
  const { ctx, page, log } = await open("throw", "?cond=asis&hour=1150&play=1");
  // the chart is drawn every third frame: for a second its text throws
  await page.evaluate(() => {
    const C = CanvasRenderingContext2D.prototype;
    window.__fillText = C.fillText;
    C.fillText = () => {
      throw new Error("made to throw by checks/stability.mjs");
    };
  });
  await sleep(1000);
  await page.evaluate(() => (CanvasRenderingContext2D.prototype.fillText = window.__fillText));
  const runs = await loopRuns(page);
  const thrown = log.filter((l) => l.text.includes("made to throw"));
  const other = log.filter((l) => !l.text.includes("made to throw"));
  const problems = [];
  if (!runs) problems.push("the frame loop stopped");
  if (thrown.length !== 1) problems.push(`the error was logged ${thrown.length} times, not once`);
  if (thrown.some((l) => l.kind === "pageerror")) problems.push("it went uncaught");
  if (other.length) problems.push(`${other.length} other errors: ${say(other)}`);
  verdict("throw", problems, `logged ${thrown.length} time(s): ${thrown[0]?.text.split("\n")[0].slice(0, 90) ?? "-"}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 3. two switches in flight

const RACES = [
  // name, how the page opens, the files that come slowly (2.5 s late), what is picked first, then
  ["crown-then-colder", "?cond=asis&hour=1200", /crown/, "crown", "colder"],
  ["paradise-then-crown", "?cond=asis&hour=1200", /paradise-2010|near-paradise|forest-paradise/, "paradise-2010", "crown"],
  ["live-then-colder", "?cond=asis&hour=1200", /\/live\//, "live-crown", "colder"],
  ["arrow-keys", "?cond=south&hour=1200", /paradise-2006\.bin/, "ArrowDown", "ArrowDown"],
];
for (const [name, query, slow, first, then] of RACES) {
  const { ctx, page, log } = await open(`race-${name}`, query);
  await page.route(slow, async (route) => {
    await sleep(2500);
    await route.continue().catch(() => undefined);
  });
  let want = then;
  if (first === "ArrowDown") {
    // the Case menu has the keys: south, then down to the first Paradise winter (slow), then the second
    await page.focus("#cond");
    await page.keyboard.press("ArrowDown");
    await sleep(150);
    await page.keyboard.press("ArrowDown");
    want = "paradise-2007";
  } else {
    await pick(page, first);
    await sleep(300);
    await pick(page, then);
  }
  await sleep(9000);
  const runs = await loopRuns(page);
  const { st, why } = await shows(page, want);
  const problems = [];
  if (!runs) problems.push("the frame loop stopped");
  problems.push(...why);
  if (log.length) problems.push(`${log.length} errors: ${say(log)}`);
  verdict(`race ${name}`, problems, `menu ${st.cond}, scrubber to ${st.max}, ${st.when}`);
  await page.screenshot({ path: `${out}/race-${name}.png` });
  await ctx.close();
}

// a switch whose files don't come (the crown's ground refused), then the same switch again with them coming: the menu
// goes back to the case shown and the panel says so; the second try comes
{
  const { ctx, page, log } = await open("switch-failed", "?cond=asis&hour=1200");
  let refuse = true;
  await page.route(/near-crown/, (route) => (refuse ? route.fulfill({ status: 503, body: "" }) : route.continue()));
  await pick(page, "crown");
  await sleep(2000);
  const first = await state(page);
  const said = await page.textContent("#result");
  refuse = false;
  await pick(page, "crown");
  const came = await page.waitForFunction(() => Number(document.getElementById("scrub").max) === 455, null, { timeout: 15000 }).then(() => true, () => false);
  await sleep(500);
  const runs = await loopRuns(page);
  const { st, why } = await shows(page, "crown");
  const problems = [];
  if (first.cond !== "asis" || first.max !== 1271) problems.push(`after the failure the menu shows ${first.cond}, the scrubber runs to ${first.max}`);
  if (!/didn't load/.test(said)) problems.push(`the panel says "${said}"`);
  if (!came) problems.push("the second try didn't come");
  if (!runs) problems.push("the frame loop stopped");
  problems.push(...why);
  // the browser's own line for the refused file and the page's one line are expected; nothing else
  const other = log.filter((l) => l.kind === "pageerror" || !/503|didn't load/.test(l.text));
  if (other.length) problems.push(`${other.length} errors: ${say(other)}`);
  verdict("switch failed, then again", problems, `"${said}"; then ${st.cond}, ${st.when}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 4. the graphics card lost

/** Lose the device as `how` says, then: the message and its reload button, the loop stopped, the console quiet; the
 * reload's address and what it opens. */
async function lose(name, query, how, setup, expect) {
  const { ctx, page, log } = await open(`lost-${name}`, query);
  if (setup) await setup(page);
  await sleep(700);
  const before = await state(page);
  const t0 = Date.now();
  if (how === "destroy") await page.evaluate(() => window.__dev.destroy());
  else {
    const b = await browser.newBrowserCDPSession();
    await b.send("Browser.crashGpuProcess").catch(() => undefined);
  }
  await sleep(2000);
  const problems = [];
  const lost = await page.evaluate(() => window.__dev.lost.then((i) => i.reason, () => "?"));
  const button = page.getByRole("button", { name: /reload/i });
  const shown = (await button.count()) > 0 && (await button.first().isVisible());
  if (!shown) problems.push("no message with a reload button");
  if (await loopRuns(page)) problems.push("the frame loop still runs");
  const atLoss = await state(page);
  await sleep(1000);
  const firstSecond = errorsIn(log, t0, t0 + 1000);
  const after = errorsIn(log, t0 + 1000);
  const pageErrors = errorsIn(log, t0).filter((l) => l.kind === "pageerror");
  if (pageErrors.length) problems.push(`${pageErrors.length} page errors after the loss: ${say(pageErrors)}`);
  if (after.length) problems.push(`${after.length} console lines after the first second: ${say(after)}`);
  if (firstSecond.length > 4) problems.push(`${firstSecond.length} console lines in the first second`);
  if (errorsIn(log, 0, t0 - 1).length) problems.push(`errors before the loss: ${say(errorsIn(log, 0, t0 - 1))}`);
  await page.screenshot({ path: `${out}/lost-${name}.png` });
  let detail = `reason ${lost}; ${firstSecond.length} console line(s) in the first second${firstSecond.length ? ` (${say(firstSecond)})` : ""}`;
  if (shown) {
    const loaded = page.waitForEvent("load", { timeout: 30000 });
    await button.first().click();
    await loaded;
    const t1 = Date.now();
    await ready(page).catch(() => problems.push("the reloaded page didn't come up"));
    await sleep(800);
    const url = new URL(page.url());
    const back = await state(page);
    const q = Object.fromEntries(url.searchParams);
    const want = expect(before, atLoss);
    for (const [k, v] of Object.entries(want.query ?? {})) if (q[k] !== String(v)) problems.push(`the reload's ${k} is ${q[k]}, not ${v}`);
    for (const [k, v] of Object.entries(want.state ?? {})) if (back[k] !== v) problems.push(`after the reload ${k} is ${back[k]}, not ${v}`);
    const reloadErrors = errorsIn(log, t1);
    if (reloadErrors.length) problems.push(`the reloaded page logged ${reloadErrors.length}: ${say(reloadErrors)}`);
    detail += `; reloaded ${url.search}: ${back.cond}, ${back.when}, view ${back.mode}`;
  }
  verdict(`lost ${name}`, problems, detail);
  await ctx.close();
}

await lose("destroyed", "?cond=north&hour=1150&mode=1&yaw=40&pitch=12&dist=4.2", "destroy", null, (b) => ({
  query: { cond: "north", hour: 1150, mode: 1, yaw: 40, pitch: 12, dist: 4.2 },
  state: { cond: b.cond, when: b.when, mode: b.mode, hour: b.hour },
}));
await lose("live", "?cond=asis&hour=1150&mode=2", "destroy", async (page) => {
  await page.evaluate(() => window.__snow.setLive({ drift_share: 0.5 }, "crown"));
  await page.evaluate(() => window.__snow.setHour(5000));
}, (b) => ({
  query: { cond: "live-crown", hour: 5000, mode: 2, drift: 0.5 },
  state: { cond: "live-crown", when: b.when, hour: 5000, mode: "2", drift: "0.5" },
}));

// lost while loading: the loading screen says so, with "Try again"
{
  const { ctx, page, log } = await open("lost-loading", "?cond=asis&hour=1150", { wait: false, loseAtOnce: true });
  await sleep(4000);
  const st = await page.evaluate(() => ({
    failed: document.getElementById("loader").classList.contains("failed"),
    what: document.querySelector("#loader .what")?.textContent,
    sum: document.querySelector("#loader .sum")?.textContent,
    loading: document.body.classList.contains("loading"),
  }));
  const again = page.getByRole("button", { name: /try again/i });
  const problems = [];
  if (!st.failed || !(await again.count()) || !(await again.first().isVisible())) problems.push("the loading screen doesn't say it failed, with Try again");
  const pageErrors = log.filter((l) => l.kind === "pageerror");
  if (pageErrors.length) problems.push(`${pageErrors.length} page errors: ${say(pageErrors)}`);
  verdict("lost while loading", problems, `${st.what}: ${st.sum}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 5. a canvas over the GPU's largest texture

for (const [w, h, dpr] of [[5760, 1600, 2], [9000, 1200, 1]]) {
  const { ctx, page, log } = await open(`wide-${w}`, "?cond=asis&hour=1150", { viewport: { width: w, height: h }, dpr });
  await sleep(1500);
  const r = await page.evaluate(() => {
    const c = document.getElementById("view");
    return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, most: window.__dev.limits.maxTextureDimension2D };
  });
  const png = await page.screenshot({ clip: { x: w / 2 - 400, y: h / 2 - 300, width: 800, height: 450 }, scale: "css" });
  const bright = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const g = new OffscreenCanvas(img.width, img.height).getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return s / (d.length / 4);
  }, png.toString("base64"));
  const problems = [];
  if (r.w > r.most || r.h > r.most) problems.push(`the canvas is ${r.w} x ${r.h}, over ${r.most}`);
  if (Math.abs(r.w / r.h / (r.cw / r.ch) - 1) > 0.005) problems.push(`its shape ${(r.w / r.h).toFixed(3)} is not the screen's ${(r.cw / r.ch).toFixed(3)}`);
  if (bright < 40) problems.push(`the view is black (mean ${bright.toFixed(1)} of 255)`);
  if (log.length) problems.push(`${log.length} errors: ${say(log)}`);
  verdict(`wide ${w}x${h}@${dpr}`, problems, `canvas ${r.w} x ${r.h} for ${r.cw} x ${r.ch} CSS px, mean ${bright.toFixed(0)} of 255`);
  await ctx.close();
}

// ---------------------------------------------------------------- 4 again: the GPU process crashed while playing

// last: the crash takes the whole browser's GPU process down
await lose("gpu-crash", "?cond=asis&hour=1100&play=1&mode=0", "crash", null, (_b, a) => ({
  query: { cond: "asis", hour: a.hour, mode: 0, play: 1 },
  state: { cond: "asis", mode: "0" },
}));

await browser.close();
if (server) server.kill();
console.log(failures ? `${failures} failed` : "all good");
process.exit(failures ? 1 : 0);
