// The course map's lesson thumbnails (public/course/thumb-N.jpg, 560 × 350), rendered from the built lessons' made-up
// winters on the test page, in the realistic view. The engine is driven from the course map, so no lesson moves the
// camera; the map, its shade and the course's labels are hidden. Each shot names a winter, an hour (made-up winters
// start at local midnight, so h % 24 is the hour of day), a camera, a layer kind to light up (3 facets), and a test to
// run with the moment after its start to keep. The map shows the middle band of each (object-fit: cover at 234 × 96
// on a desktop), so the block is kept near the middle.
//
//   node checks/thumbs.mjs                 every shot, into public/course/
//   node checks/thumbs.mjs <dir> [keys]    into another folder, only some shots (e.g. 5 8)
//   node checks/thumbs.mjs <dir> <shots.json>   trial shots, same shape as SHOTS below
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const BASE = "http://127.0.0.1:5199/snowblock/";
const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan", "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist", "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const WIDE = { yaw: 30, pitch: 16, dist: 7.5 };
export const SHOTS = {
  // the slab, the weak layer lit, on its bed surface
  1: { made: "facets", hour: 516, cam: { yaw: 18, pitch: 6, dist: 3.6 }, hl: 3 },
  // the block after the second storm
  2: { made: "storms", hour: 156, cam: BACK },
  // the cold, clear week's facets at sunrise
  3: { made: "week-cold", hour: 320, cam: BACK, hl: 3 },
  // the facets buried by the storms
  4: { made: "buried", hour: 492, cam: BACK, hl: 3 },
  // the weight test: the storm slab slides off
  5: { made: "buried", hour: 492, cam: BACK, test: "weight", secs: 1.2, at: 3400 },
  // the slope from the side
  6: { made: "buried", hour: 492, cam: { yaw: 270, pitch: 2, dist: 7 } },
  // a person's weight on the facets under one storm
  7: { made: "one-storm", hour: 468, cam: BACK, test: "skier", secs: 1.2, at: 1200, hl: 3 },
  // the crack has run: the crown, and the slab gone
  8: { made: "buried", hour: 492, cam: WIDE, test: "skier", secs: 1.2, at: 3200 },
  // the lee slope's deep, wind-loaded snow
  9: { made: "wind-lee", hour: 370, cam: BACK },
  // the south face under a blue sky
  10: { made: "face-south", hour: 228, cam: BACK },
  // a warm spring morning
  11: { made: "spring", hour: 320, cam: BACK },
  // the four blocks the lesson names: storm, wind, persistent and wet slab
  12: { row: [
    { made: "buried", hour: 492, cam: BACK },
    { made: "wind-lee", hour: 492, cam: BACK },
    { made: "buried", hour: 708, cam: BACK, hl: 3 },
    { made: "rain", hour: 132, cam: BACK },
  ] },
  // shooting cracks across the surface
  13: { made: "one-storm", hour: 468, cam: BACK, test: "skier", secs: 1.2, at: 1900 },
  // the block at dusk
  14: { made: "facets", hour: 400, cam: { yaw: 18, pitch: 10, dist: 5 } },
  // free mode, the snow lab: the block in the lab's view of its layers, each kind its colour
  free: { made: "facets", hour: 516, cam: { yaw: 24, pitch: 8, dist: 3.4 }, view: 1 },
  // the final challenge: its three slopes, facing west, south and east, the facets lit under each
  final: { row: [
    { made: "final-west", hour: 682, cam: BACK, hl: 3 },
    { made: "final-south", hour: 682, cam: BACK, hl: 3 },
    { made: "final-east", hour: 682, cam: BACK, hl: 3 },
  ] },
};

const arg = process.argv.slice(2);
const OUT = arg[0] ?? new URL("../public/course/", import.meta.url).pathname;
const trial = arg[1]?.endsWith(".json") ? JSON.parse(readFileSync(arg[1], "utf8")) : null;
const only = trial ? [] : arg.slice(1);
const shots = Object.entries(trial ?? SHOTS).filter(([k]) => !only.length || only.includes(k));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });
const shrink = await browser.newPage();
/** Screenshots to a 560 × 350 JPEG, drawn down in the browser: one whole, or several side by side, the middle of each. */
async function toThumb(pngs) {
  const b64 = await shrink.evaluate(async (srcs) => {
    const c = document.createElement("canvas");
    c.width = 560;
    c.height = 350;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    const n = srcs.length;
    for (let i = 0; i < n; i++) {
      const img = new Image();
      img.src = srcs[i];
      await img.decode();
      const sw = img.width / n; // the middle of each render, as wide as its share
      g.drawImage(img, (img.width - sw) / 2, 0, sw, img.height, (560 / n) * i, 0, 560 / n, 350);
      if (i) g.fillStyle = "rgba(13,21,32,.9)", g.fillRect((560 / n) * i - 1, 0, 2, 350);
    }
    return c.toDataURL("image/jpeg", 0.86).split(",")[1];
  }, pngs.map((png) => `data:image/png;base64,${png.toString("base64")}`));
  return Buffer.from(b64, "base64");
}

const page = await browser.newPage({ viewport: { width: 1120, height: 700 } });
page.on("pageerror", (e) => console.log(`pageerror: ${String(e).slice(0, 300)}`));
await page.goto(`${BASE}?learn&units=metric&sound=0`, { waitUntil: "load" });
await page.waitForFunction(() => !document.body.classList.contains("loading") && window.__course, null, { timeout: 90000 });
await page.evaluate(() => window.__course.map());
await page.addStyleTag({ content: "#course .c-map, #course .c-shade, #course .c-top, #course .c-tags, #course .c-marks { display: none !important; }" });

/** One render of a shot. */
async function render(s) {
  await page.evaluate(async (s) => {
    const e = window.__course.engine;
    e.stopTest();
    await e.setCase("live-made", 0, { made: s.made });
    e.setHour(s.hour);
    Object.assign(e.cam, s.cam);
    e.view(s.view ?? 0);
    e.highlight(null);
    if (s.hl !== undefined) {
      const L = e.layers().filter((l) => l.kind === s.hl);
      if (L.length) e.highlight([Math.min(...L.map((l) => l.top)), Math.max(...L.map((l) => l.bottom))]);
    }
  }, s);
  await page.waitForTimeout(s.wait ?? 1800);
  if (s.test) {
    await page.evaluate((s) => window.__course.engine.test(s.test, s.secs), s);
    await page.waitForTimeout(s.at);
  }
  return page.screenshot();
}

for (const [key, s] of shots) {
  const pngs = [];
  for (const one of s.row ?? [s]) pngs.push(await render(one));
  writeFileSync(`${OUT}/thumb-${key}.jpg`, await toThumb(pngs));
  console.log(`thumb-${key}`);
}
await page.evaluate(() => window.__course.engine.stopTest());
await browser.close();
