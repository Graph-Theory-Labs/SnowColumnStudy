// Opens the snow lab, presses the load-test button, and takes screenshots through the test.
//   node checks/click.mjs <out-dir> [query] [preset]
import { mkdirSync } from "node:fs";
import { launch, serve } from "./browser.mjs";
const [out, q = "?lab&hour=1150", preset = "mac"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const presets = { mac: { viewport: { width: 1512, height: 860 }, deviceScaleFactor: 2 }, desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } };
const browser = await launch();
const page = await browser.newPage(presets[preset]);
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("console", m.type(), m.text().slice(0, 300)); });
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.goto((await serve(5213)) + q);
await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 60000 });
await page.waitForTimeout(1500);
// pause where it is, as a visitor would before testing
const playBtn = page.locator("#play");
if ((await playBtn.textContent()).trim() === "Pause") await playBtn.click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/0-before.png` });
console.log("before:", (await page.textContent("#when")).trim(), "|", (await page.textContent("#test")).trim());
await page.click("#test");
const t0 = Date.now();
for (const t of [600, 1500, 2600, 3400, 4500, 6500]) {
  const w = t - (Date.now() - t0);
  if (w > 0) await page.waitForTimeout(w);
  await page.screenshot({ path: `${out}/${t}.png` });
  console.log(t, "result:", JSON.stringify((await page.textContent("#result")).trim()), "| note:", JSON.stringify((await page.textContent("#note")).trim().slice(0, 80)), "| button:", (await page.textContent("#test")).trim());
}
await browser.close();
