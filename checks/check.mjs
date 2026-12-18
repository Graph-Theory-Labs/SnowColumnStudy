// Headless checks of the snow block on an RTX 3090, through Playwright.
//
//   node checks/check.mjs [out] [base]
//
// Serves dist/ on 127.0.0.1:5212 unless a base address is given. Then:
// 1. numbers: at every reference hour of every condition (checks/reference.json, written by bake.py from the model's
//    own run and its own strength law), the GPU's lowest natural and skier indices, the weight that breaks the block
//    and the skier's line load that does, with the layer each one breaks at, must match;
// 2. shots: the block at chosen hours and views, the two load tests, and a phone-sized view;
// 3. surface hoar placed by hand on a live run (the teaching hook): said so, labelled, weakest on the Edith Creek crust,
//    in the legend only where there is some;
// 4. no console error or warning anywhere.

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];

const here = new URL("..", import.meta.url).pathname;
const [out = `${here}checks/out`, baseArg] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
let server = null;
let base = baseArg;
if (!base) {
  server = spawn("python3", ["-m", "http.server", "5212", "--bind", "127.0.0.1", "--directory", `${here}dist`], { stdio: "ignore" });
  base = "http://127.0.0.1:5212/";
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
}

const errors = [];
let failed = false;
const fail = (msg) => {
  console.log("FAIL", msg);
  failed = true;
};
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });

async function open(query, viewport = { width: 1440, height: 900 }) {
  const mobile = viewport.width < 600;
  const page = await browser.newPage({ viewport, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile });
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") {
      errors.push(m.text());
      console.log("console", m.type(), m.text());
    }
  });
  page.on("pageerror", (e) => {
    errors.push(String(e));
    console.log("pageerror", String(e));
  });
  await page.goto(base + query);
  await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 30000 });
  return page;
}

// ---------------------------------------------------------------- 1. numbers
const ref = JSON.parse(readFileSync(`${here}checks/reference.json`, "utf8"));
{
  const page = await open("?check=1");
  const close = (a, b, tol) => (a < 0 && b < 0) || Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  let n = 0;
  let worst = { idx: 0, load: 0 };
  for (const [cid, rows] of Object.entries(ref.conditions)) {
    await page.evaluate((id) => window.__snow.setCondition(id), cid);
    const got = await page.evaluate(async (hours) => {
      const s = window.__snow;
      const res = [];
      for (const h of hours) {
        const r = await s.compute(h, 0, 500);
        const rated = r.filter((x) => x.rated);
        const nat = rated.length ? Math.min(...rated.map((x) => x.natural0)) : 99;
        const sks = rated.filter((x) => x.skier >= 0).map((x) => x.skier);
        const sk = sks.length ? Math.min(...sks) : 99;
        const w = s.weakestUnderWeight(r);
        const f = s.weakestUnderSkier(r);
        res.push({ h, nat, sk, w: w.load, wl: w.layer, f: f.load, fl: f.layer });
      }
      return res;
    }, rows.map((x) => x.step));
    rows.forEach((x, k) => {
      const g = got[k];
      n++;
      const di = Math.max(Math.abs(g.nat - x.model_natural_min) / Math.max(1, x.model_natural_min), Math.abs(g.sk - x.model_skier_min) / Math.max(1, x.model_skier_min));
      worst.idx = Math.max(worst.idx, x.model_natural_min > 90 ? 0 : di);
      if (!close(g.nat, x.model_natural_min, 1e-3) || !close(g.sk, x.model_skier_min, 1e-3)) {
        fail(`${cid} step ${x.step}: indices ${g.nat.toFixed(5)} / ${g.sk.toFixed(5)}, the model's ${x.model_natural_min.toFixed(5)} / ${x.model_skier_min.toFixed(5)}`);
      }
      if (!close(g.w, x.break_weight_kg_m2, 2e-3) || (x.break_weight_layer >= 0 && g.wl !== x.break_weight_layer)) {
        fail(`${cid} step ${x.step}: breaking weight ${g.w.toFixed(3)} at layer ${g.wl}, reference ${x.break_weight_kg_m2.toFixed(3)} at ${x.break_weight_layer}`);
      }
      if (!close(g.f, x.break_line_load_n_m, 2e-3) || (x.break_line_load_layer >= 0 && g.fl !== x.break_line_load_layer)) {
        fail(`${cid} step ${x.step}: breaking line load ${g.f.toFixed(2)} at layer ${g.fl}, reference ${x.break_line_load_n_m.toFixed(2)} at ${x.break_line_load_layer}`);
      }
      if (x.break_weight_kg_m2 > 0) worst.load = Math.max(worst.load, Math.abs(g.w - x.break_weight_kg_m2) / x.break_weight_kg_m2);
    });
  }
  console.log(`numbers: ${n} hours in ${Object.keys(ref.conditions).length} conditions; worst index difference ${worst.idx.toExponential(2)}, worst breaking weight ${worst.load.toExponential(2)} (relative)`);
  await page.close();
}

// ---------------------------------------------------------------- 2. shots
const m = JSON.parse(readFileSync(`${here}public/data/manifest.json`, "utf8"));
const mark = m.cases.find((k) => k.id === "edith").conditions[0].mark_step;
const crownMark = m.cases.find((k) => k.id === "crown").conditions[0].mark_step;
const shots = [
  ["mark-snow", `?cond=asis&hour=${mark}&mode=0`],
  ["mark-kinds", `?cond=asis&hour=${mark}&mode=1`],
  ["mark-margin", `?cond=asis&hour=${mark}&mode=2`],
  ["rain-3dec", `?cond=asis&hour=772&mode=0`],
  ["snowing", `?cond=asis&hour=1120&mode=0&yaw=60&pitch=18&dist=5`],
  ["night", `?cond=asis&hour=${mark + 10}&mode=0`],
  ["north-kinds", `?cond=north&hour=${mark}&mode=1`],
  ["paradise-2011-peak", `?cond=paradise-2011&hour=170&mode=0`],
  ["paradise-2011-melt", `?cond=paradise-2011&hour=250&mode=1`],
  ["crown-mark-kinds", `?cond=crown&hour=${crownMark}&mode=1`],
  ["crown-mark-margin", `?cond=crown&hour=${crownMark}&mode=2`],
  ["crown-x3-kinds", `?cond=crown-x3&hour=${crownMark}&mode=1`],
  ["report-card", `?cond=asis&hour=${mark}&mode=0&card=1`],
];
for (const [name, q] of shots) {
  const page = await open(q);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
}
for (const kind of ["weight", "skier"]) {
  const page = await open(`?cond=asis&hour=${mark}&mode=2&test=${kind}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/test-${kind}-loading.png` });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${out}/test-${kind}-sliding-a.png` });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/test-${kind}-sliding-b.png` });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `${out}/test-${kind}-broken.png` });
  const text = await page.textContent("#result");
  console.log(`test ${kind}: ${text}`);
  if (!text) fail(`no result text after the ${kind} test`);
  await page.close();
}
{
  const page = await open(`?cond=asis&hour=${mark}&mode=0`, { width: 402, height: 874 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/phone.png` });
  await page.close();
}

// ---------------------------------------------------------------- 3. surface hoar placed by hand (my model grows none)
{
  // the teaching hook: 5 mm crystals laid on the Edith Creek crust at 15 UTC on 6 December 2007, the live run on the 18th
  const liveMark = JSON.parse(readFileSync(`${here}public/data/live/edith.json`, "utf8")).mark_step; // the live run starts on 1 October
  const page = await open(`?cond=live-edith&hoar=5&hoar_at=2007-12-06T15:00&hour=${liveMark}&mode=2&play=0`);
  await page.waitForTimeout(1500);
  const status = await page.textContent("#lv-status");
  const weak = await page.textContent("#weak");
  const labels = await page.evaluate(() => [...document.querySelectorAll("#labels > div")].map((e) => e.textContent));
  await page.screenshot({ path: `${out}/hoar-placed-margin.png` });
  console.log(`hoar placed: "${status}" | ${weak} | label: ${labels.find((t) => t.includes("surface hoar")) ?? "none"}`);
  if (!status.includes("placed by hand") || !status.includes("doesn't grow it")) fail("the live run doesn't say the surface hoar was placed by hand");
  if (!weak.includes("surface hoar")) fail("the placed surface hoar is not the weakest layer under its own weight on 18 December");
  if (!labels.some((t) => t.startsWith("surface hoar, placed by hand · index"))) fail("no label names the placed surface hoar");
  await page.close();
  // and without it: no hoar anywhere, and the legend leaves its colour out
  const plain = await open(`?cond=live-edith&hour=${liveMark}&mode=1&play=0`);
  await plain.waitForTimeout(1200);
  const legend0 = await plain.textContent("#legend");
  const labels0 = await plain.evaluate(() => [...document.querySelectorAll("#labels > div")].map((e) => e.textContent));
  if (legend0.includes("surface hoar") || labels0.some((t) => t.includes("surface hoar"))) fail("surface hoar shows on a run without any");
  await plain.close();
  const kinds = await open(`?cond=live-edith&hoar=5&hoar_at=2007-12-06T15:00&hour=${liveMark}&mode=1&play=0`);
  await kinds.waitForTimeout(1500);
  const legend1 = await kinds.textContent("#legend");
  await kinds.screenshot({ path: `${out}/hoar-placed-kinds.png` });
  if (!legend1.includes("surface hoar")) fail("the layer kinds legend leaves out the surface hoar that is there");
  await kinds.close();
}

await browser.close();
if (server) server.kill();
if (errors.length) fail(`${errors.length} console errors or warnings`);
console.log(failed ? "SOME CHECKS FAILED" : "all good");
process.exit(failed ? 1 : 0);
