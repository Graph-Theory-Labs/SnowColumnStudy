// The loading screen (src/loading.ts) at full speed and on throttled connections, on a desktop and a phone: it shows
// from the first paint with the page's panels hidden under it; its bar only goes forward; every part it lists ends;
// the bytes it counts are the bytes the browser fetched, and each part's time covers its files' downloads; it goes
// once the first view is drawn and the panels come up. Mount Rainier and the land round it come after the first view
// on a slow connection (the readout says they are coming) and fade in, and are in the first view when they came in
// time. A missing file the first view needs shows as a failure with a way to try again; a missing mountain leaves the
// page working and says so; without WebGPU the screen steps aside for the page's own message. Screenshots part way go
// to the output folder.
//
//   node checks/loading.mjs out-dir [only-cases-whose-name-has-this]
//
// Serves dist/ on 127.0.0.1:5216 (on an RTX 3090, with GPU flags).

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];

const here = new URL("..", import.meta.url).pathname;
const out = process.argv[2] ?? `${here}checks/out-loading`;
const only = process.argv[3] ?? "";
mkdirSync(out, { recursive: true });
const PORT = process.env.SNOWBLOCK_PORT ?? "5216"; // another port with SNOWBLOCK_PORT=
const server = spawn("python3", ["-m", "http.server", PORT, "--bind", "127.0.0.1", "--directory", `${here}dist`], { stdio: "ignore" });
const base = `http://127.0.0.1:${PORT}/`;
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}

let failures = 0;
const fail = (name, msg) => {
  failures++;
  console.log(`[${name}] FAIL ${msg}`);
};

// name, megabits a second (0: as fast as it goes), latency (ms), phone, query, shots (ms after the start)
const CASES = [
  ["full", 0, 0, false, "?lab", []],
  ["20mbit", 20, 40, false, "?lab", [300, 1200]],
  ["8mbit", 8, 80, false, "?lab", [150, 700, 1600, 3000, 5000]],
  ["phone-8mbit", 8, 120, true, "?lab", [700, 1800, 3500]],
  ["crown-20mbit", 20, 40, false, "?cond=crown&hour=395", [1200]],
];

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });
for (const [name, mbit, lat, phone, q, shots] of CASES) {
  if (!name.includes(only)) continue;
  const page = await browser.newPage({ viewport: phone ? { width: 402, height: 874 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone });
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") fail(name, `console ${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on("pageerror", (e) => fail(name, `pageerror: ${String(e).slice(0, 300)}`));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (mbit) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: lat, downloadThroughput: (mbit * 1e6) / 8, uploadThroughput: (mbit * 1e6) / 8 });
  // watch it from inside the page: the bar, the rows and the panels, every 50 ms from the first script on
  await page.addInitScript(() => {
    const w = window;
    w.__seen = [];
    const look = () => {
      const l = document.getElementById("loader");
      const panel = document.getElementById("panel");
      if (l && panel) {
        const t = w.__loading ? w.__loading() : null;
        w.__seen.push({
          t: performance.now(), shown: !l.hidden && getComputedStyle(l).opacity !== "0" && !l.classList.contains("gone"),
          panelHidden: getComputedStyle(panel).visibility === "hidden", fraction: t ? t.fraction : null,
          sum: l.querySelector(".sum")?.textContent ?? "", rows: l.querySelectorAll("li").length, bgText: document.getElementById("bg")?.textContent ?? "",
        });
      }
      if (!w.__snow || !w.__snow.loading || !w.__snow.loading().finished || !w.__snow.mountain().in || w.__seen.length < 400) setTimeout(look, 50);
    };
    document.addEventListener("DOMContentLoaded", look);
  });
  const t0 = Date.now();
  await page.goto(base + q, { waitUntil: "commit" });
  for (const ms of shots) {
    const wait = ms - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    await page.screenshot({ path: `${out}/${name}-${ms}ms.png` });
  }
  try {
    await page.waitForFunction(() => window.__snow && window.__snow.loading().finished && window.__snow.frames() > 3, null, { timeout: 120000, polling: 50 });
  } catch {
    fail(name, "never finished loading");
    await page.close();
    continue;
  }
  // the mountain: in the first view, or still coming (the readout says so) and then faded in
  // (whether it came late is the renderer's own record; the readout's line is read now, which is soon after the first
  // view only when no screenshots were taken first)
  const atFirst = await page.evaluate(() => ({ m: window.__snow.mountain(), bg: document.getElementById("bg").textContent }));
  try {
    await page.waitForFunction(() => window.__snow.mountain().shown >= 1, null, { timeout: 120000, polling: 50 });
  } catch {
    fail(name, `Mount Rainier never came: ${JSON.stringify(await page.evaluate(() => window.__snow.mountain()))}`);
  }
  const bgAfter = await page.evaluate(() => document.getElementById("bg").textContent);
  if (bgAfter) fail(name, `the readout still says "${bgAfter}" with the mountain in`);
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const res = performance.getEntriesByType("resource").filter((e) => e.name.includes("/data/"));
    const l = document.getElementById("loader");
    return {
      tl: window.__snow.loading(), seen: window.__seen,
      res: res.map((e) => ({ name: e.name.replace(location.origin + "/", ""), start: e.startTime, end: e.responseEnd, bytes: e.encodedBodySize })),
      loaderHidden: l.hidden || getComputedStyle(l).opacity === "0", panelVisible: getComputedStyle(document.getElementById("panel")).visibility === "visible",
      loadingClass: document.body.classList.contains("loading"), firstFrameAt: performance.now(),
    };
  });
  const { tl, seen } = r;
  // shown from the first look, with the panels hidden under it, until the end
  if (!seen.length) fail(name, "never saw the page while it loaded");
  else {
    if (!seen[0].shown) fail(name, `the loading screen wasn't up at ${seen[0].t.toFixed(0)} ms`);
    const early = seen.filter((s) => s.t < tl.readyAt - 20);
    if (early.some((s) => !s.panelHidden)) fail(name, "the panels showed before the first view");
    if (early.some((s) => !s.shown)) fail(name, "the loading screen went before the first view");
  }
  if (!r.loaderHidden || !r.panelVisible || r.loadingClass) fail(name, `after loading: screen hidden ${r.loaderHidden}, panel visible ${r.panelVisible}, still loading ${r.loadingClass}`);
  // the bar only goes forward
  let last = -1;
  let back = 0;
  for (const s of seen) {
    if (s.fraction === null || s.fraction < 0) continue;
    if (s.fraction < last - 1e-6) back++;
    last = Math.max(last, s.fraction);
  }
  if (back) fail(name, `the bar went back ${back} times`);
  // every part listed ends, after it began
  for (const row of tl.rows) if (row.t0 < 0 || row.t1 < row.t0) fail(name, `"${row.label}" never ended (${row.t0}, ${row.t1})`);
  // the bytes counted are the bytes fetched, and each part's time covers its files' downloads
  const fetched = r.res.reduce((t, e) => t + e.bytes, 0);
  const counted = tl.rows.filter((row) => row.key !== "page").reduce((t, row) => t + row.got, 0);
  if (Math.abs(fetched - counted) > 0.001 * fetched + 64) fail(name, `counted ${counted} bytes, the browser fetched ${fetched}`);
  for (const row of tl.rows) {
    for (const f of row.files) {
      const e = r.res.find((x) => f.endsWith(x.name.split("?")[0]) || x.name.endsWith(f));
      if (!e) {
        fail(name, `no browser timing for ${f}`);
        continue;
      }
      if (row.t0 > e.start + 30 || row.t1 < e.end - 5) fail(name, `"${row.label}" ${row.t0.toFixed(0)}–${row.t1.toFixed(0)} ms doesn't cover ${f} ${e.start.toFixed(0)}–${e.end.toFixed(0)} ms`);
    }
  }
  // how good the guesses of the time left were: each against when the downloads really ended
  const lastByte = Math.max(...tl.rows.filter((row) => row.files.length && !row.later).map((row) => row.t1));
  const guesses = seen.map((s) => ({ t: s.t, left: Number((s.sum.match(/about ([\d.]+) s to go/) ?? [])[1]) })).filter((g) => Number.isFinite(g.left));
  if (guesses.length) {
    const errs = guesses.map((g) => g.left * 1000 - (lastByte - g.t));
    const worst = errs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
    const late = guesses.filter((g) => g.t > guesses[0].t + 1000).map((g) => Math.abs(g.left * 1000 - (lastByte - g.t)));
    console.log(`[${name}] time-left guesses: ${guesses.length}, first "${guesses[0].left} s" at ${guesses[0].t.toFixed(0)} ms (really ${((lastByte - guesses[0].t) / 1000).toFixed(1)} s), worst off by ${(worst / 1000).toFixed(1)} s, after the first second within ${(Math.max(0, ...late) / 1000).toFixed(1)} s`);
  }
  const land = tl.rows.find((row) => row.key === "land");
  const late = await page.evaluate(() => window.__snow.mountain().late);
  const saidComing = seen.some((s) => /Still coming|Putting in/.test(s.bgText ?? "")) || /Still coming|Putting in/.test(atFirst.bg);
  const mountainNote = !late ? "in the first view" : `after it: ${land ? `${(land.total / 1e6).toFixed(2)} MB in at ${land.t1.toFixed(0)} ms` : "?"}, faded in; the readout said it was coming: ${saidComing}`;
  if (late && !saidComing) fail(name, "the mountain came after the first view and the readout never said it was coming");
  if (mbit && !late) fail(name, "the mountain was in the first view on a slow connection: the first view waited for it");
  if (!mbit && late) fail(name, "at full speed the mountain came after the first view: it should have been in it");
  console.log(`[${name}] Mount Rainier ${mountainNote}`);
  const sums = [...new Set(seen.map((s) => s.sum))];
  const parts = tl.rows.map((row) => `${row.key} ${row.t0.toFixed(0)}–${row.t1.toFixed(0)}${row.total ? ` ${(row.total / 1e6).toFixed(2)} MB` : ""}`).join(", ");
  console.log(`[${name}] ready at ${tl.readyAt.toFixed(0)} ms; ${(counted / 1e6).toFixed(2)} MB counted; ${seen.length} looks; lines shown: ${sums.length} (e.g. "${sums[Math.floor(sums.length / 2)]}", last "${sums[sums.length - 1]}")`);
  console.log(`[${name}]   ${parts}`);
  await page.screenshot({ path: `${out}/${name}-ready.png` });
  await page.close();
}

// a missing file the first view needs: the screen says so and offers to try again; the panels stay hidden
if ("missing".includes(only) || !only) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route("**/near-edith.bin.gz", (route) => route.fulfill({ status: 404, body: "not here" }));
  await page.goto(base + "?lab");
  try {
    await page.waitForFunction(() => window.__loading && window.__loading().failed, null, { timeout: 30000 });
    const s = await page.evaluate(() => ({ what: document.querySelector("#loader .what").textContent, sum: document.querySelector("#loader .sum").textContent, button: !!document.querySelector("#loader .sum button"), panel: getComputedStyle(document.getElementById("panel")).visibility }));
    if (!/couldn't load/.test(s.what) || !/near-edith\.bin\.gz: HTTP 404/.test(s.sum) || !s.button || s.panel !== "hidden") fail("missing", JSON.stringify(s));
    else console.log(`[missing] says: "${s.what}" / "${s.sum}"`);
    await page.screenshot({ path: `${out}/missing.png` });
  } catch {
    fail("missing", "no failure shown");
  }
  await page.close();
  // a missing mountain: the first view comes all the same, and the readout says the mountain didn't
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await p2.route("**/overview.bin.gz", (route) => route.fulfill({ status: 404, body: "not here" }));
  await p2.goto(base + "?play=0");
  try {
    await p2.waitForFunction(() => window.__snow && window.__snow.loading().finished && window.__snow.mountain().error, null, { timeout: 30000 });
    const s = await p2.evaluate(() => ({ bg: document.getElementById("bg").textContent, panel: getComputedStyle(document.getElementById("panel")).visibility }));
    if (!/couldn't load \(overview\.bin\.gz: HTTP 404\)/.test(s.bg) || s.panel !== "visible") fail("missing-mountain", JSON.stringify(s));
    else console.log(`[missing-mountain] the page is up; the readout says: "${s.bg}"`);
    await p2.screenshot({ path: `${out}/missing-mountain.png` });
  } catch {
    fail("missing-mountain", "the page didn't come up without the mountain, or didn't say so");
  }
  await p2.close();
}
await browser.close();

// no WebGPU (Chromium without its flags here has no adapter): the loading screen steps aside for the page's message
if ("nogpu".includes(only) || !only) {
  const plain = await chromium.launch({ headless: true });
  const page = await plain.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base);
  try {
    await page.waitForFunction(() => document.getElementById("nogpu").classList.contains("on"), null, { timeout: 30000 });
    const s = await page.evaluate(() => ({ loader: document.getElementById("loader").hidden, loading: document.body.classList.contains("loading") }));
    if (!s.loader || s.loading) fail("nogpu", JSON.stringify(s));
    else console.log("[nogpu] the page's own message shows, the loading screen is gone");
    await page.screenshot({ path: `${out}/nogpu.png` });
  } catch {
    fail("nogpu", "the no-WebGPU message never showed");
  }
  await plain.close();
}
server.kill();
console.log(failures ? `${failures} failures` : "all loading checks pass");
process.exit(failures ? 1 : 0);
