// The hosted copy (or any base): the page loads under the host's security headers at both
// its addresses, with and without the closing slash, with no failed request, no HTTP error, no
// content-security-policy report and no page error; it carries its <base> and its noindex, nofollow
// tag (unlisted since it went up on 9 Dec 2026); the files come with the headers the page needs (the
// gzipped files with no Content-Encoding, since the page unpacks them itself); the panel's Data link
// reaches about.txt at both addresses; Mount Rainier and the land round the block come in; and a live
// run with surface hoar placed by hand says so. The numbers themselves are check.mjs's and
// live_check.mjs's, which take the same base:
//
//   node checks/site.mjs [base, default https://graphtheorylabs.com/snowcolumn/] [out-dir]
//   node checks/check.mjs checks/out-site-check https://graphtheorylabs.com/snowcolumn/
//   node checks/live_check.mjs https://graphtheorylabs.com/snowcolumn/
//
// Exits non-zero on any failure. Headless Chrome through Playwright, on the 3090.

import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];

const here = new URL("..", import.meta.url).pathname;
const [base = "https://graphtheorylabs.com/snowcolumn/", out = `${here}checks/out-site`] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
let failed = false;
const fail = (msg) => { console.log("FAIL", msg); failed = true; };
const onSite = base.startsWith("https://");

// the headers of a few files, straight from the server
for (const f of ["", "main.js", "style.css", "about.txt", "data/manifest.json", "data/asis.bin.gz", "data/terrain/terrain.json",
  "data/terrain/overview.bin.gz", "data/live/edith.json", "data/live/edith.bin.gz", "data/live/edith-hoar.bin.gz"]) {
  const r = await fetch(base + f, { headers: { "accept-encoding": "gzip, br" } });
  const h = (k) => r.headers.get(k) ?? "-";
  console.log(`${String(r.status).padEnd(4)}${(f || "(page)").padEnd(32)} type ${h("content-type")}; encoding ${h("content-encoding")}; cache ${h("cache-control")}; x-cache ${h("x-cache")}`);
  if (r.status !== 200) fail(`${f || "the page"}: HTTP ${r.status}`);
  if (f.endsWith(".gz") && r.headers.get("content-encoding")) fail(`${f} arrives with Content-Encoding ${h("content-encoding")}: the page would unpack it twice`);
  if (f === "" && onSite && !r.headers.get("content-security-policy")) fail("the page has no content-security-policy header");
  if (f === "main.js" && (await r.clone().text()).includes("sourceMappingURL")) fail("main.js names a source map");
  await r.arrayBuffer();
}
for (const f of ["main.js.map"]) {
  const r = await fetch(base + f);
  if (r.status === 200 && (r.headers.get("content-type") ?? "").includes("json")) fail(`${f} is served`);
  await r.arrayBuffer();
}

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });

const watch = async (page) => {
  const bad = [];
  page.on("console", (m) => { if (m.type() === "error") bad.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => bad.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => bad.push(`failed: ${r.url()} ${r.failure()?.errorText ?? ""}`));
  page.on("response", (r) => { if (r.status() >= 400) bad.push(`HTTP ${r.status()}: ${r.url()}`); });
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return bad;
};
const ready = (page) => page.waitForFunction(() => window.__snow && window.__snow.frames() > 3 && !document.body.classList.contains("loading"), null, { timeout: 120000 });
const mountain = async (page) => {
  await page.waitForFunction(() => { const m = window.__snow.mountain(); return (m.in && m.shown) || m.error; }, null, { timeout: 120000 });
  return page.evaluate(() => window.__snow.mountain());
};

for (const addr of [base, base.replace(/\/$/, "")]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const bad = await watch(page);
  const res = await page.goto(addr);
  await ready(page);
  const m = await mountain(page);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(async () => ({
    robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null,
    baseURI: document.baseURI,
    adapter: (await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }))?.info?.vendor ?? "unknown",
    csp: window.__csp,
    title: document.title,
    text: document.body.innerText,
  }));
  console.log(`${addr}: HTTP ${res.status()}, adapter ${info.adapter}, robots "${info.robots}", base ${info.baseURI}, title "${info.title}"`);
  console.log(`  Mount Rainier and the land round the block: ${m.error ? `FAILED (${m.error})` : `in${m.late ? ", came late" : ""}`}`);
  if (info.adapter !== "nvidia") fail(`adapter is ${info.adapter}, not the 3090`);
  if (info.robots !== "noindex, nofollow") fail(`the robots tag is "${info.robots}", not "noindex, nofollow"`);
  if (onSite && !info.baseURI.endsWith("/snowcolumn/")) fail(`base is ${info.baseURI}`);
  if (m.error) fail(`the mountain didn't load: ${m.error}`);
  if (/test only|private test|test page/i.test(info.text)) fail("the page calls itself a test page");
  for (const w of [/\bwe\b/i, /\bour\b/i]) if (w.test(info.text)) fail(`page copy has ${w}`);
  if (info.csp.length) fail(`content-security-policy reports: ${info.csp.join("; ")}`);
  // about.txt, the data's credits: the panel's Data link must reach it from both addresses (through the <base> from the
  // one without the slash)
  const about = await page.evaluate(async () => {
    const a = document.getElementById("credits");
    if (!a) return null;
    const r = await fetch(a.href);
    const b = new Uint8Array(await r.arrayBuffer());
    return { href: a.href, status: r.status, type: r.headers.get("content-type"), bom: b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf, text: new TextDecoder().decode(b) };
  });
  if (!about) fail("no Data link to about.txt");
  else {
    console.log(`  about.txt: ${about.href}, HTTP ${about.status}, type ${about.type}, byte-order mark ${about.bom ? "yes" : "NO"}`);
    if (about.href !== base + "about.txt") fail(`the Data link goes to ${about.href}`);
    if (about.status !== 200) fail(`about.txt: HTTP ${about.status}`);
    if (!about.bom) fail("about.txt has no UTF-8 byte-order mark");
    for (const s of ["North American Regional Reanalysis", "SNOTEL", "Copernicus WorldDEM-30", "ESA WorldCover", "CC BY 4.0"]) if (!about.text.includes(s)) fail(`about.txt lacks "${s}"`);
    for (const w of [/\bwe\b/i, /\bour\b/i]) if (w.test(about.text)) fail(`about.txt has ${w}`);
  }
  await page.screenshot({ path: `${out}/open-${addr.endsWith("/") ? "slash" : "noslash"}.png` });
  // the address opens the course (the course is the landing page, with no ?learn needed)
  const opens = await page.evaluate(() => ({ learn: document.body.classList.contains("learn"), course: !!document.getElementById("course"), map: !!document.querySelector("#course .c-map:not([hidden])") }));
  if (!opens.learn || !opens.course || !opens.map) fail(`${addr} should open the course on its map: ${JSON.stringify(opens)}`);
  else console.log("  opens the course, on its map");
  if (bad.length) { for (const b of bad) console.log("  ", b); fail(`${bad.length} errors at ${addr}`); }
  await page.close();
}

// the snow lab, the research page, at ?lab: its panel, and its Course link back to the course's address
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const bad = await watch(page);
  await page.goto(`${base}?lab`);
  await ready(page);
  await page.waitForTimeout(1000);
  const lab = await page.evaluate(() => ({ learn: document.body.classList.contains("learn"), panel: getComputedStyle(document.getElementById("panel")).visibility, course: document.getElementById("course-link")?.href ?? null }));
  if (lab.learn || lab.panel !== "visible") fail(`?lab should open the snow lab: ${JSON.stringify(lab)}`);
  else if (lab.course !== base) fail(`the lab's Course link goes to ${lab.course}, not ${base}`);
  else console.log(`?lab opens the snow lab; its Course link goes to ${lab.course}`);
  if (bad.length) { for (const b of bad) console.log("  ", b); fail(`${bad.length} errors at ?lab`); }
  await page.close();
}

// a live run, with surface hoar placed by hand, from the address without the slash (the <base> again), and a load test on it
{
  const liveMark = (await (await fetch(base + "data/live/edith.json")).json()).mark_step; // the live run starts on 1 October
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const bad = await watch(page);
  await page.goto(`${base.replace(/\/$/, "")}?cond=live-edith&hoar=5&hoar_at=2007-12-06T15:00&hour=${liveMark}&mode=1&play=0`);
  await ready(page);
  await page.waitForFunction(() => (document.getElementById("lv-status")?.textContent ?? "").includes("placed by hand"), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const status = await page.$eval("#lv-status", (e) => e.textContent);
  const labels = await page.evaluate(() => [...document.querySelectorAll("#labels > div")].map((e) => e.textContent).filter((t) => t.includes("surface hoar")));
  console.log(`live run: "${status}"; hoar label: ${labels[0] ?? "none"}`);
  if (!status.includes("doesn't grow it")) fail("the live run doesn't say the model grows no surface hoar");
  if (!labels.length) fail("no label names the placed surface hoar");
  await page.screenshot({ path: `${out}/hoar-placed-kinds.png` });
  await page.evaluate(() => window.__snow.runTest("skier"));
  await page.waitForTimeout(2500);
  const result = await page.$eval("#result", (e) => e.textContent);
  console.log(`load test (a skier): "${result}"`);
  if (!result.trim()) fail("the load test gave no result");
  await page.screenshot({ path: `${out}/hoar-placed-skier.png` });
  const csp = await page.evaluate(() => window.__csp);
  if (csp.length) fail(`content-security-policy reports during the live run: ${csp.join("; ")}`);
  if (bad.length) { for (const b of bad) console.log("  ", b); fail(`${bad.length} errors on the live run`); }
  await page.close();
}

await browser.close();
console.log(failed ? "FAILED" : "all good");
process.exit(failed ? 1 : 0);
