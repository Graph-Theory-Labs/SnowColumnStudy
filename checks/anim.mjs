// Frames of the load test and of a natural release, and the frame's GPU time, for judging the realistic view.
//   node checks/anim.mjs out-dir
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];
const here = new URL("..", import.meta.url).pathname;
const [out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = spawn("python3", ["-m", "http.server", "5213", "--bind", "127.0.0.1", "--directory", `${here}dist`], { stdio: "ignore" });
const base = "http://127.0.0.1:5213/";
for (let i = 0; i < 50; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });
let bad = 0;
async function open(q, mobile = false) {
  const page = await browser.newPage({ viewport: mobile ? { width: 402, height: 874 } : { width: 1440, height: 900 }, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile });
  page.on("console", (m) => { if (m.type() === "error" || (m.type() === "warning" && !m.text().includes("instance count of 0"))) { bad++; console.log("console", m.type(), m.text().slice(0, 400)); } });
  page.on("pageerror", (e) => { bad++; console.log("pageerror", String(e).slice(0, 400)); });
  await page.goto(base + q);
  await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 30000 });
  return page;
}
for (const kind of ["weight", "skier"]) {
  const page = await open(`?cond=asis&hour=1150&mode=0&play=0&test=${kind}`);
  for (const [t, name] of [[1500, "loading"], [2900, "sliding-a"], [3600, "sliding-b"], [6200, "broken"]]) {
    await page.waitForTimeout(t - (name === "loading" ? 0 : 0));
    await page.screenshot({ path: `${out}/test-${kind}-${name}.png` });
  }
  console.log(kind, await page.textContent("#result"));
  await page.close();
}
{
  const page = await open(`?cond=asis&hour=1150&mode=0&play=0`, true);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/phone.png` });
  await page.close();
}
// the GPU's time for a frame: frames drawn back to back with the main loop's own work, at 1440 x 900
{
  const page = await open(`?cond=paradise-2011&hour=231&mode=0&play=0`);
  await page.waitForTimeout(500);
  const light = await page.evaluate(() => window.__snow.light());
  console.log("light (sun rgb share, sky rgb exposure, clear sun rgb scale, fog rgb night):", light.map((v) => +v.toFixed(3)).join(" "));
  await page.close();
}
await browser.close();
server.kill();
process.exit(bad ? 1 : 0);
