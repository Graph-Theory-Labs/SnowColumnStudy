// The labels on the block (src/labels.ts), in each view and case, on a desktop and a phone, with and without a load
// test, the camera turned, and the report card open. For each: no two labels overlap; every label is on the screen
// and clear of the page's panels; the layers' labels run in depth order; the label marked weakest is the layer the
// readout calls weakest; the pointer on a label outlines its run and names it in the readout, and the pointer on the
// block lights the label of the run it is on. Screenshots go to the output folder for judging by eye.
//
//   node checks/labels.mjs out-dir [only-cases-whose-name-has-this]
//
// Serves dist/ on 127.0.0.1:5214 (on an RTX 3090, with GPU flags).

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];

const here = new URL("..", import.meta.url).pathname;
const out = process.argv[2] ?? `${here}checks/out-labels`;
const only = process.argv[3] ?? "";
mkdirSync(out, { recursive: true });
const PORT = process.env.SNOWBLOCK_PORT ?? "5214"; // another port with SNOWBLOCK_PORT=
const server = spawn("python3", ["-m", "http.server", PORT, "--bind", "127.0.0.1", "--directory", `${here}dist`], { stdio: "ignore" });
const base = `http://127.0.0.1:${PORT}/`;
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}

// name, query, and what else to do before looking
const CASES = [
  ["edith-snow", "?cond=asis&hour=1150&play=0"],
  ["edith-kinds", "?cond=asis&hour=1150&play=0&mode=1"],
  ["edith-margin", "?cond=asis&hour=1150&play=0&mode=2"],
  ["edith-weight", "?cond=asis&hour=1150&play=0&test=weight", { wait: 7000 }],
  // the skier's crack now runs and releases the slab round the pit, the camera on the slope, then back on the block
  ["edith-skier-margin", "?cond=asis&hour=1150&play=0&test=skier&mode=2", { wait: 11000 }],
  ["edith-turned", "?cond=asis&hour=1150&play=0&yaw=-55&mode=1"],
  ["edith-behind", "?cond=asis&hour=1150&play=0&yaw=150&pitch=30&mode=1"],
  ["edith-close", "?cond=asis&hour=1150&play=0&dist=1.4&mode=1"],
  ["edith-card", "?cond=asis&hour=1150&play=0&card=1&mode=1"],
  ["crown-kinds", "?cond=crown&hour=395&play=0&mode=1"],
  ["crown-weight", "?cond=crown&hour=395&play=0&test=weight", { wait: 7000 }],
  ["paradise", "?cond=paradise-2011&hour=160&play=0"],
  ["paradise-kinds", "?cond=paradise-2011&hour=60&play=0&mode=1"],
  ["early", "?cond=asis&hour=40&play=0&mode=1"],
  ["live-edith", "?cond=live-edith&play=0&mode=1", { wait: 4000 }],
  ["off", "?cond=asis&hour=1150&play=0&labels=0"],
  ["edith-folded", "?cond=asis&hour=1150&play=0&mode=1&panel=closed"],
  ["phone-open", "?cond=asis&hour=1150&play=0&mode=1&panel=open", { phone: true }],
  ["phone-snow", "?cond=asis&hour=1150&play=0", { phone: true }],
  ["phone-kinds", "?cond=asis&hour=1150&play=0&mode=1", { phone: true }],
  ["phone-margin", "?cond=asis&hour=1150&play=0&mode=2", { phone: true }],
  ["phone-crown", "?cond=crown&hour=395&play=0&mode=1", { phone: true }],
  ["phone-paradise", "?cond=paradise-2011&hour=160&play=0", { phone: true }],
  ["phone-weight", "?cond=asis&hour=1150&play=0&test=weight", { phone: true, wait: 7000 }],
];

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });
let failures = 0;
const fail = (name, msg) => {
  failures++;
  console.log(`[${name}] FAIL ${msg}`);
};

for (const [name, q, opt = {}] of CASES) {
  if (!name.includes(only)) continue;
  const phone = !!opt.phone;
  const page = await browser.newPage({ viewport: phone ? { width: 402, height: 874 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone });
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") fail(name, `console ${m.type()}: ${m.text().slice(0, 400)}`);
  });
  page.on("pageerror", (e) => fail(name, `pageerror: ${String(e).slice(0, 400)}`));
  await page.goto(base + q);
  try {
    await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 30000 });
  } catch {
    fail(name, "no frames");
    await page.close();
    continue;
  }
  await page.waitForTimeout(opt.wait ?? 1200);
  const st = await page.evaluate(() => {
    const rect = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden || getComputedStyle(el).display === "none") return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    };
    const card = document.getElementById("card").classList.contains("on") ? rect("card") : null;
    return {
      labels: window.__snow.labels().shown,
      dropped: window.__snow.labels().dropped,
      depth: Number((document.getElementById("pack").textContent.match(/snow ([\d.]+) m deep/) ?? [0, 0])[1]),
      panels: { title: rect("title"), readout: rect("readout"), panel: rect("panel"), card },
      weak: document.getElementById("weak").textContent,
      W: innerWidth, H: innerHeight,
      liveRowShown: !document.getElementById("live-row").hidden && getComputedStyle(document.getElementById("live-row")).display !== "none",
      liveRowAttr: document.getElementById("live-row").hidden,
    };
  });
  const L = st.labels;
  const box = (l) => ({ left: l.side < 0 ? l.x - l.w : l.x, right: l.side < 0 ? l.x : l.x + l.w, top: l.y, bottom: l.y + l.h });
  // the live controls show only for live runs
  if (st.liveRowAttr && st.liveRowShown) fail(name, "the live controls show for a baked run");
  const off = q.includes("labels=0");
  if (off) {
    if (L.length) fail(name, `labels shown with labels=0: ${L.length}`);
  } else if (!L.length && st.depth >= 0.05) {
    fail(name, `no labels on ${st.depth} m of snow`);
  }
  // inside the screen, clear of the panels, apart from each other
  for (const l of L) {
    const b = box(l);
    if (b.left < 0 || b.right > st.W || b.top < 0 || b.bottom > st.H) fail(name, `off the screen: "${l.text}" ${JSON.stringify(b)}`);
    for (const [k, p] of Object.entries(st.panels)) {
      if (p && b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top) fail(name, `"${l.text}" under the ${k}`);
    }
  }
  for (let i = 0; i < L.length; i++) {
    for (let j = i + 1; j < L.length; j++) {
      const a = box(L[i]);
      const b = box(L[j]);
      if (a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5) fail(name, `"${L[i].text}" overlaps "${L[j].text}"`);
    }
  }
  // the layers' labels, top to bottom, in depth order on each side (the slab that slid and the block it left apart)
  for (const [side, slid] of [[-1, false], [-1, true], [1, false], [1, true]]) {
    const runs = L.filter((l) => l.band && l.side === side && l.slid === slid).sort((a, b) => a.y - b.y);
    for (let i = 1; i < runs.length; i++) {
      if (runs[i].band.top < runs[i - 1].band.top) fail(name, `out of depth order: "${runs[i - 1].text}" over "${runs[i].text}"`);
    }
  }
  // the label marked weakest is the layer the readout names (at rest; a test's load moves it)
  const weakLabel = L.find((l) => l.text.endsWith("weakest"));
  const m = st.weak.match(/Weakest under its own weight:\s*([a-z -]+?), (\d+) cm down/);
  if (!opt.wait && m && !off) {
    const left = st.dropped.find((d) => d.text.endsWith("weakest"));
    if (!weakLabel && left) console.log(`[${name}] the weakest layer's label left out: ${left.why}`);
    else if (!weakLabel) fail(name, `the readout names a weakest layer (${m[1]}, ${m[2]} cm) and no label is marked`);
    else {
      if (!weakLabel.text.startsWith(m[1]) && !(phone && weakLabel.text.startsWith(m[1].split(" ")[0]))) fail(name, `weakest label "${weakLabel.text}" against the readout's ${m[1]}`);
      const top = Number(m[2]) / 100;
      if (top < weakLabel.band.top - 0.006 || top > weakLabel.band.bottom + 0.006) fail(name, `weakest label's band ${weakLabel.band.top.toFixed(3)}–${weakLabel.band.bottom.toFixed(3)} m against the readout's ${top} m`);
    }
  }
  const summary = L.map((l) => `${l.side < 0 ? "L" : "R"}${l.slid ? "*" : ""} ${l.text}`).join(" | ");
  console.log(`[${name}] ${L.length} labels: ${summary}${st.dropped.length ? `  (left out: ${st.dropped.map((d) => `${d.text} [${d.why}]`).join(", ")})` : ""}`);
  await page.screenshot({ path: `${out}/${name}.png` });

  // the pointer on a run's label, then on the block at that run's anchor (desktop: a mouse)
  if (!phone && L.length && !off) {
    const run = L.filter((l) => l.band).sort((a, b) => (b.band.bottom - b.band.top) - (a.band.bottom - a.band.top))[0];
    if (run) {
      const b = box(run);
      const cx = (b.left + b.right) / 2;
      const cy = (b.top + b.bottom) / 2;
      await page.evaluate(([x, y]) => window.__snow.point(x, y), [cx, cy]);
      await page.waitForTimeout(250);
      const h1 = await page.evaluate(() => ({ ...window.__snow.hovered(), on: [...document.querySelectorAll("#labels .tag.on")].map((e) => e.textContent) }));
      if (!h1.tag || h1.tag.i0 !== run.band.i0 || h1.tag.i1 !== run.band.i1) fail(name, `the pointer on "${run.text}" did not pick its run: ${JSON.stringify(h1.tag)}`);
      if (!h1.on.includes(run.text)) fail(name, `"${run.text}" not lit under the pointer (lit: ${JSON.stringify(h1.on)})`);
      if (!/^Layers:/.test(h1.layer ?? "")) fail(name, `the readout does not name the run: "${h1.layer}"`);
      if (name === "edith-kinds") await page.screenshot({ path: `${out}/${name}-label-hover.png` });
      // on the block, a little inside the face from the label's anchor
      const [ax, ay] = run.anchors[0];
      const inX = ax + (run.side < 0 ? 6 : -6);
      await page.evaluate(([x, y]) => window.__snow.point(x, y), [inX, ay]);
      await page.waitForTimeout(250);
      const h2 = await page.evaluate(() => ({ ...window.__snow.hovered(), on: [...document.querySelectorAll("#labels .tag.on")].map((e) => e.textContent) }));
      if (h2.hover < run.band.i0 || h2.hover > run.band.i1) fail(name, `the pointer on "${run.text}"'s layers picked layer ${h2.hover}, not ${run.band.i0}–${run.band.i1}`);
      else if (!h2.on.includes(run.text)) fail(name, `the pointer on the block did not light "${run.text}" (lit: ${JSON.stringify(h2.on)})`);
      if (!/^Layer:/.test(h2.layer ?? "")) fail(name, `the readout does not name the layer: "${h2.layer}"`);
      if (name === "edith-kinds" || name === "edith-snow") await page.screenshot({ path: `${out}/${name}-block-hover.png` });
      await page.evaluate(() => window.__snow.point(null));
    }
  }
  // on a touch screen: a tap on a label picks its run, a tap on the block a layer, a tap on nothing lets go
  if (name === "phone-kinds" && L.length) {
    const run = L.find((l) => l.band);
    const b = box(run);
    await page.touchscreen.tap((b.left + b.right) / 2, (b.top + b.bottom) / 2);
    await page.waitForTimeout(300);
    const h1 = await page.evaluate(() => ({ ...window.__snow.hovered(), on: [...document.querySelectorAll("#labels .tag.on")].map((e) => e.textContent) }));
    if (!h1.tag || h1.tag.i0 !== run.band.i0) fail(name, `a tap on "${run.text}" did not pick its run`);
    if (!h1.on.includes(run.text)) fail(name, `a tap on "${run.text}" did not light it`);
    if (!/^Layers:/.test(h1.layer ?? "")) fail(name, `after a tap the readout does not name the run: "${h1.layer}"`);
    await page.screenshot({ path: `${out}/${name}-tap.png` });
    const [ax, ay] = run.anchors[0];
    await page.touchscreen.tap(ax + 8, ay);
    await page.waitForTimeout(300);
    const h2 = await page.evaluate(() => window.__snow.hovered());
    if (h2.hover < run.band.i0 || h2.hover > run.band.i1) fail(name, `a tap on "${run.text}"'s layers picked layer ${h2.hover}`);
    await page.touchscreen.tap(st.W - 12, st.H * 0.45);
    await page.waitForTimeout(300);
    const h3 = await page.evaluate(() => window.__snow.hovered());
    if (h3.band || h3.hover >= 0) fail(name, `a tap on nothing kept ${JSON.stringify(h3.band)}`);
  }
  await page.close();
}
// playing: the labels keep to one side and keep up, at little cost to the frame
for (const [name, q, phone] of [["play-edith", "?cond=asis&hour=900&play=0&mode=1", false], ["play-paradise", "?cond=paradise-2011&hour=20&play=0", false], ["play-phone", "?cond=asis&hour=900&play=0", true]]) {
  if (!name.includes(only)) continue;
  const page = await browser.newPage({ viewport: phone ? { width: 402, height: 874 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone });
  page.on("pageerror", (e) => fail(name, `pageerror: ${String(e).slice(0, 400)}`));
  await page.goto(base + q);
  await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const r = await page.evaluate(async () => {
    window.__snow.play(true);
    const sides = [];
    let flips = 0;
    let last = 0;
    let most = 0;
    const f0 = window.__snow.frames();
    const t0 = performance.now();
    for (let k = 0; k < 40; k++) {
      await new Promise((res) => setTimeout(res, 100));
      const L = window.__snow.labels().shown.filter((l) => l.band);
      most = Math.max(most, L.length);
      const side = L.length ? Math.sign(L.reduce((t, l) => t + l.side, 0)) : 0;
      if (side && last && side !== last) flips++;
      if (side) last = side;
      sides.push(side);
    }
    window.__snow.play(false);
    return { flips, most, ms: (performance.now() - t0) / Math.max(1, window.__snow.frames() - f0), labelMs: window.__snow.labelMs() };
  });
  console.log(`[${name}] 4 s playing: ${r.flips} side changes, up to ${r.most} layer labels, ${r.ms.toFixed(1)} ms a frame, labels ${r.labelMs.toFixed(3)} ms an update`);
  if (r.flips > 1) fail(name, `the labels changed sides ${r.flips} times while playing`);
  if (r.labelMs > 1.5) fail(name, `the labels take ${r.labelMs.toFixed(2)} ms an update`);
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
}

// the drawer: open on a desktop and folded on a phone to start with; its tab folds and opens it; folded, only the play
// button and the time slider show; the block is drawn in the middle of the screen the panels leave free
if ("drawer".includes(only) || !only) {
  for (const phone of [false, true]) {
    const name = phone ? "drawer-phone" : "drawer-desktop";
    const page = await browser.newPage({ viewport: phone ? { width: 402, height: 874 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone });
    page.on("pageerror", (e) => fail(name, `pageerror: ${String(e).slice(0, 300)}`));
    await page.goto(base + "?cond=asis&hour=1150&play=0&mode=1");
    await page.waitForFunction(() => window.__snow && window.__snow.frames() > 5, null, { timeout: 30000 });
    await page.waitForTimeout(900);
    const look = () => page.evaluate(() => {
      const panel = document.getElementById("panel");
      const shown = [...panel.querySelectorAll("button, select, input, canvas, label")].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden").map((e) => e.id || e.textContent.trim().slice(0, 12));
      const r = panel.getBoundingClientRect();
      const L = window.__snow.labels().shown;
      const block = L.length ? L.reduce((t, l) => t + l.anchors[0][1], 0) / L.length : -1;
      return { folded: panel.classList.contains("collapsed"), expanded: document.getElementById("drawer").getAttribute("aria-expanded"), top: r.top, height: r.height, shown, block, labels: L.map((l) => ({ y: l.y, h: l.h })) };
    });
    const a = await look();
    if (a.folded !== phone || a.expanded !== String(!phone)) fail(name, `to start with: folded ${a.folded}, aria-expanded ${a.expanded}`);
    await page.screenshot({ path: `${out}/${name}-start.png` });
    await page.click("#drawer");
    await page.waitForTimeout(700);
    const b = await look();
    if (b.folded === a.folded) fail(name, "the tab didn't fold or open the panel");
    const folded = a.folded ? a : b;
    const open = a.folded ? b : a;
    if (folded.shown.some((s) => !["drawer", "play", "scrub"].includes(s))) fail(name, `folded, it still shows ${JSON.stringify(folded.shown)}`);
    if (!(folded.height < open.height * 0.5)) fail(name, `folded ${folded.height.toFixed(0)} px tall, open ${open.height.toFixed(0)} px`);
    // the block's labels sit lower when the panel is folded (the free middle is lower), and clear of the panel either way
    if (folded.block >= 0 && open.block >= 0 && !(folded.block > open.block + 10)) fail(name, `the block didn't move down into the room the folded panel left (${open.block.toFixed(0)} -> ${folded.block.toFixed(0)} px)`);
    for (const s of [a, b]) for (const l of s.labels) if (l.y + l.h > s.top + 0.5) fail(name, `a label runs under the panel (${(l.y + l.h).toFixed(0)} > ${s.top.toFixed(0)})`);
    await page.screenshot({ path: `${out}/${name}-toggled.png` });
    console.log(`[${name}] starts ${a.folded ? "folded" : "open"} (${a.height.toFixed(0)} px); the tab ${b.folded ? "folds" : "opens"} it (${b.height.toFixed(0)} px); folded shows ${folded.shown.join(", ")}; the block's labels at ${open.block.toFixed(0)} px open, ${folded.block.toFixed(0)} px folded`);
    await page.close();
  }
}

await browser.close();
server.kill();
console.log(failures ? `${failures} failures` : "all labels checks pass");
process.exit(failures ? 1 : 0);
