// Screenshots of the page at given addresses. Prints console errors and frame time.
//   node checks/look.mjs <out-dir> "name=?query" ["name=?query" ...]

import { mkdirSync } from "node:fs";
import { launch, serve } from "./browser.mjs";

const [out, ...shots] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const base = await serve(process.env.SNOWBLOCK_PORT ?? 5213);
const browser = await launch();
let bad = 0;
for (const s of shots) {
  const [name, q] = s.split("=", 2).length === 2 ? [s.slice(0, s.indexOf("=")), s.slice(s.indexOf("=") + 1)] : [s, s];
  const mobile = name.startsWith("phone");
  const page = await browser.newPage({ viewport: mobile ? { width: 402, height: 874 } : { width: 1440, height: 900 }, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile });
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") {
      bad++;
      console.log(`[${name}] console ${m.type()}: ${m.text().slice(0, 600)}`);
    }
  });
  page.on("pageerror", (e) => {
    bad++;
    console.log(`[${name}] pageerror: ${String(e).slice(0, 600)}`);
  });
  await page.goto(base + q);
  try {
    await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 30000 });
  } catch {
    console.log(`[${name}] no frames`);
  }
  await page.waitForTimeout(Number(process.env.WAIT ?? 900));
  const ms = await page.evaluate(async () => {
    const f0 = window.__snow.frames();
    const t0 = performance.now();
    await new Promise((r) => setTimeout(r, 1000));
    return (performance.now() - t0) / Math.max(1, window.__snow.frames() - f0);
  }).catch(() => -1);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(`[${name}] ${ms.toFixed(1)} ms a frame`);
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
