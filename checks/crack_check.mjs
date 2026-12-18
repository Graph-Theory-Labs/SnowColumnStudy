// The crack rule on the GPU (loadtest.wgsl) against the CPU (checks/crack_reference.json).
//   node checks/crack_check.mjs [url]
import { readFileSync } from "node:fs";
import { launch, serve } from "./browser.mjs";
const here = new URL("..", import.meta.url).pathname;
const ref = JSON.parse(readFileSync(`${here}checks/crack_reference.json`, "utf8"));
const base = process.argv[2] ?? (await serve(5215));
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.goto(base + `?cond=${ref.condition}&hour=1100&check=1&sound=0`);
await page.waitForFunction(() => window.__snow && window.__snow.frames() > 3, null, { timeout: 60000 });
let worst = { rc: 0, rcFlat: 0, prop: 0, propFlat: 0, a: 0 }, mismatched = 0, rows = 0;
for (const [h, want] of Object.entries(ref.hours)) {
  const got = await page.evaluate(async (h) => { window.__snow.setHour(h); return window.__snow.compute(h, 0, 500); }, Number(h));
  for (const w of want) {
    const g = got[w.layer];
    rows++;
    const rel = (a, b) => Math.abs(a - b) / Math.max(1e-6, Math.abs(b));
    worst.rc = Math.max(worst.rc, rel(g.rc, w.rc));
    worst.rcFlat = Math.max(worst.rcFlat, rel(g.rcFlat, w.rcFlat));
    worst.a = Math.max(worst.a, Math.abs(g.aSkier - w.aSkier));
    for (const [k, gk] of [["propLine", "prop"], ["propLineFlat", "propFlat"]]) {
      if ((g[k] < 0) !== (w[k] < 0)) { mismatched++; console.log(`  hour ${h} layer ${w.layer}: ${k} GPU ${g[k]} CPU ${w[k]}`); }
      else if (w[k] >= 0) worst[gk] = Math.max(worst[gk], rel(g[k], w[k]));
    }
    if (g.slideDeg !== w.slideDeg || Math.abs(g.collapse - w.collapse) > 1e-6) { mismatched++; console.log(`  hour ${h} layer ${w.layer}: slide/collapse differ`); }
  }
}
console.log(`crack rule, GPU against CPU, ${rows} layer-hours: critical length within ${(worst.rc * 100).toExponential(1)}% (flat ${(worst.rcFlat * 100).toExponential(1)}%), ` +
  `spreading load within ${(worst.prop * 100).toExponential(1)}% (flat ${(worst.propFlat * 100).toExponential(1)}%), stretch under the model's skier within ${(worst.a * 1000).toFixed(3)} mm; ${mismatched} mismatched`);
const ok = mismatched === 0 && worst.rc < 1e-3 && worst.rcFlat < 1e-3 && worst.prop < 5e-3 && worst.propFlat < 5e-3 && worst.a < 1e-3;
console.log(ok ? "PASS" : "FAIL");
await browser.close();
process.exit(ok ? 0 : 1);
