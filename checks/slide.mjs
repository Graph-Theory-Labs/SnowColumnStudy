// Screenshots through a load test's slide.
//   node checks/slide.mjs <out-dir> <query>
import { mkdirSync } from "node:fs";
import { launch, serve } from "./browser.mjs";
const [out, q] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const base = await serve(5213);
const browser = await launch();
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
