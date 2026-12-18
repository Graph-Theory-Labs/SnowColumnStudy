// Screenshots through the load test and a natural release, plus GPU frame time.
//   node checks/anim.mjs <out-dir>
import { mkdirSync } from "node:fs";
import { launch, serve } from "./browser.mjs";
const [out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const base = await serve(5213);
const browser = await launch();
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
// GPU time per frame: frames drawn back to back at 1440 x 900
{
  const page = await open(`?cond=paradise-2011&hour=231&mode=0&play=0`);
  await page.waitForTimeout(500);
  const light = await page.evaluate(() => window.__snow.light());
  console.log("light (sun rgb share, sky rgb exposure, clear sun rgb scale, fog rgb night):", light.map((v) => +v.toFixed(3)).join(" "));
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
