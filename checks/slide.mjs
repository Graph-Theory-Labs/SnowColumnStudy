// Frames through a load test's slide, for judging the slab coming off the block in the pit.
//   node checks/slide.mjs out-dir query
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];
const here = new URL("..", import.meta.url).pathname;
const [out, q] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = spawn("python3", ["-m", "http.server", "5213", "--bind", "127.0.0.1", "--directory", `${here}dist`], { stdio: "ignore" });
const base = "http://127.0.0.1:5213/";
for (let i = 0; i < 50; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(base + q);
await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 30000 });
await page.waitForTimeout(500);
const t0 = Date.now();
await page.evaluate(() => window.__snow.runTest(new URLSearchParams(location.search).get("load") ?? "weight"));
for (const t of [1200, 2500, 2900, 3300, 3800, 4500, 5600, 7000]) {
  const w = t - (Date.now() - t0);
  if (w > 0) await page.waitForTimeout(w);
  await page.screenshot({ path: `${out}/slide-${String(t).padStart(4, "0")}.png` });
}
console.log(await page.textContent("#result"));
await browser.close();
server.kill();
