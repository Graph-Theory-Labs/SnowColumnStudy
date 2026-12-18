// The snow model run live on the GPU (src/column.wgsl) against the study's own CPU run (live/bake_live.py), hour by hour.
//   node checks/live_check.mjs [base]
import { spawn } from "node:child_process";
import { chromium } from "playwright";
const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan", "--use-vulkan=native", "--use-angle=vulkan",
  "--use-webgpu-adapter=default", "--ignore-gpu-blocklist", "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];
const here = new URL("..", import.meta.url).pathname;
let base = process.argv[2];
let server = null;
if (!base) {
  server = spawn("python3", ["-m", "http.server", "5214", "--bind", "127.0.0.1", "--directory", `${here}dist`], { stdio: "ignore" });
  base = "http://127.0.0.1:5214/";
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
}
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") { errors.push(m.text()); console.log("console", m.type(), m.text().slice(0, 600)); } });
await page.goto(base + "?check=1");
await page.waitForFunction(() => window.__snow && window.__snow.frames() > 3, null, { timeout: 30000 });
const fail = (m) => { console.log("FAIL", m); errors.push(m); };
const near = (r, tol) => r.depth <= tol.depth && r.natural <= tol.idx && r.skier <= tol.idx && !r.rated && JSON.stringify(r.releasesGpu) === JSON.stringify(r.releasesCpu);
const tol = { depth: 1e-3, idx: 1e-3 };
const line = (r) => `depth within ${(r.depth * 1000).toFixed(4)} mm, water within ${r.water.toFixed(4)} kg/m²; natural ${r.natural.toExponential(1)}, skier ${r.skier.toExponential(1)} (relative); rated differently ${r.rated} h; releases ${JSON.stringify(r.releasesGpu)} / ${JSON.stringify(r.releasesCpu)}`;
const stk = (s) => `stacks: count differs ${s.countDiffers}, kinds differ ${s.kindsDiffer} (wetting tag ${s.causeTagDiffers}); thickness within ${(s.thickness * 1000).toFixed(4)} mm, density within ${s.density.toFixed(3)} kg/m³, temperature within ${s.temperature.toFixed(4)} °C`;

// Edith Creek
const ed = await page.evaluate(() => window.__snow.liveCheck());
console.log(`Edith Creek, the study's settings, GPU against the CPU, ${ed.hours} hours (${(ed.ms / 1000).toFixed(2)} s): ${line(ed)}`);
console.log(`  ${stk(ed.stacks)}`);
if (!near(ed, tol) || ed.stacks.countDiffers || ed.stacks.kindsDiffer) fail("Edith Creek: the live column strays from the study's run");
for (const v of await page.evaluate(() => window.__snow.liveExact("edith"))) {
  console.log(`  what-if ${v.id.padEnd(9)} GPU against CPU from the same state: ${line(v)}`);
  if (!near(v, tol)) fail(`Edith Creek ${v.id}: the GPU strays from the CPU`);
}
for (const v of await page.evaluate(() => window.__snow.liveVariants())) {
  console.log(`  what-if ${v.id.padEnd(9)} live from 1 Oct against the baked run (setting since 2006): depth within ${(v.depth * 1000).toFixed(2)} mm; natural ${v.natural.toExponential(1)}, skier ${v.skier.toExponential(1)}; rated differently ${v.rated} h; releases ${JSON.stringify(v.releasesLive)} / ${JSON.stringify(v.releasesBaked)}`);
}

// surface hoar (the switch on, and a layer placed by hand), GPU against CPU from the same state, with the stacks
for (const name of ["edith-hoar", "paradise-2009-hoar"]) {
  const t = name.startsWith("paradise") ? { depth: 1e-2, idx: 1e-3 } : tol;
  for (const v of await page.evaluate((n) => window.__snow.liveHoar(n), name)) {
    console.log(`  surface hoar, ${name} ${v.id.padEnd(12)} GPU against CPU from the same state: ${line(v)}`);
    console.log(`    ${stk(v.stacks)}; layer-steps of buried hoar: GPU ${v.hoarGpu}, CPU ${v.hoarCpu}`);
    if (!near(v, t) || v.stacks.countDiffers || v.stacks.kindsDiffer || v.hoarGpu !== v.hoarCpu) fail(`surface hoar ${name} ${v.id}: the GPU strays from the CPU`);
  }
}

// the course's made-up winters (live/bake_made.py): the spells joined in the browser and run from bare ground, GPU
// against CPU, hour by hour, with the stacks once a day
for (const v of await page.evaluate(() => window.__snow.liveMade())) {
  console.log(`  made-up winter ${v.id.padEnd(7)} ${v.hours} h, GPU against CPU from bare ground: ${line(v)}`);
  console.log(`    ${stk(v.stacks)}`);
  if (!near(v, tol) || v.stacks.countDiffers || v.stacks.kindsDiffer) fail(`made-up winter ${v.id}: the GPU strays from the CPU`);
}

// Paradise, every winter
const par = await page.evaluate(() => window.__snow.liveParadiseCheck());
let worst = { depth: 0, water: 0, count: 0, kinds: 0, tags: 0, ms: 0 };
for (const w of par) {
  worst = { depth: Math.max(worst.depth, w.depth), water: Math.max(worst.water, w.water), count: worst.count + w.stacks.countDiffers, kinds: worst.kinds + w.stacks.kindsDiffer, tags: worst.tags + w.stacks.causeTagDiffers, ms: Math.max(worst.ms, w.ms) };
  if (w.depth > 1e-2 || w.stacks.countDiffers || w.stacks.kindsDiffer) console.log(`  ${w.id}: depth within ${(w.depth * 1000).toFixed(3)} mm, water ${w.water.toFixed(3)} kg/m²; ${stk(w.stacks)}`);
}
console.log(`Paradise, the study's settings, ${par.length} winters run live against the study's baked winters, day by day: depth within ${(worst.depth * 1000).toFixed(3)} mm, water within ${worst.water.toFixed(3)} kg/m²; days whose layer count differs ${worst.count}, whose kinds differ ${worst.kinds}; layer-days whose wetting tag differs ${worst.tags}; slowest winter ${(worst.ms / 1000).toFixed(2)} s`);
if (worst.depth > 1e-2 || worst.count || worst.kinds) fail("Paradise: a live winter strays from the study's");

// the crown
const cr = await page.evaluate(() => window.__snow.liveCrownCheck());
console.log(`The crown, the study's settings, GPU against the CPU, ${cr.hours} hours (${(cr.ms / 1000).toFixed(2)} s): ${line(cr)}`);
console.log(`  against the baked run, 20 May to 8 June: ${stk(cr.stacks)}`);
if (!near(cr, tol) || cr.stacks.countDiffers || cr.stacks.kindsDiffer) fail("the crown: the live column strays from the study's run");
for (const v of await page.evaluate(() => window.__snow.liveExact("crown"))) {
  console.log(`  what-if ${v.id.padEnd(11)} GPU against CPU from the same state: ${line(v)}`);
  if (!near(v, tol)) fail(`the crown ${v.id}: the GPU strays from the CPU`);
}

// the pages
for (const [which, over, winter, hour, shot] of [["paradise", {}, 2011, 170, "live-paradise"], ["crown", { drift_share: 1 }, 0, 0, "live-crown-drift"]]) {
  await page.evaluate(([o, w, wi]) => window.__snow.setLive(o, w, wi || undefined), [over, which, winter]);
  await page.waitForTimeout(400);
  if (hour) await page.evaluate((h) => window.__snow.setHour(h), hour);
  else await page.evaluate(() => window.__snow.setHour(5998 - 69));
  await page.waitForTimeout(900);
  console.log(`${which}: ${await page.textContent("#lv-status")}`);
  await page.screenshot({ path: `${here}checks/out/${shot}.png` });
}
await browser.close();
if (server) server.kill();
process.exit(errors.length ? 1 : 0);
