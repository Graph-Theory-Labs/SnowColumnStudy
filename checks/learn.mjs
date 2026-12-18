// The course (?learn) on the test page, walked through headless on the GPU: the course map, then lessons 1 to 14, the
// last ten each straight on from the one before by its Next lesson button, from their openings to their checks; then
// the units switch, the top bar on phones and an iPad, and the glossary. Screenshots go in checks/out-learn/ to look
// at. Fails on a console error, a step that doesn't come, a part or a week's layer that doesn't show on the block,
// progress that isn't kept, a top-bar button that runs off the screen or lies under something, a glossary that
// doesn't open, list, follow the units or close as it should, or a linked word that's out of place or doesn't open
// the glossary at its entry.
//   node checks/learn.mjs [base url]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://127.0.0.1:5199/snowblock/";
const OUT = new URL("./out-learn/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];
let failures = 0;
const fail = (msg) => { failures++; console.log(`FAIL ${msg}`); };
const ok = (msg) => console.log(`ok   ${msg}`);

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args: GPU_ARGS });

// every page opens on metric units (the words below are matched in them) unless the query names its own
async function open(vp, q, mobile = false) {
  if (!/[?&]units=/.test(q)) q += "&units=metric";
  const page = await browser.newPage({ viewport: vp, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile });
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") fail(`console ${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => fail(`pageerror: ${String(e).slice(0, 300)}`));
  await page.goto(BASE + q, { waitUntil: "load" });
  await page.waitForFunction(() => !document.body.classList.contains("loading") && window.__course, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  return page;
}
const st = (page) => page.evaluate(() => window.__course.state());

// The final challenge, as a learner takes it: the made-up forecast (two problems, no danger level named), the three
// slopes (the right answers, then the test, its words read from the block), the signs on the way up, and its ending.
async function finalChallenge(page, mobile) {
  const name = mobile ? "phone" : "desktop";
  const press = (sel) => (mobile ? page.tap(sel, { timeout: 5000 }) : page.click(sel, { timeout: 5000 }));
  const text = async () => ((await page.textContent(".c-card")) ?? "").replace(/\s+/g, " ");
  let t = await text();
  if (!/Practice forecast/.test(t) || !/Wind slab/.test(t) || !/Persistent slab/.test(t) || (await page.$$(".c-card .c-prob svg")).length !== 2) fail(`${name}: the challenge should open on its forecast's two problems: ${t.slice(0, 300)}`);
  else if (/\b(Low|Moderate|Considerable|High|Extreme)\b/.test(t)) fail(`${name}: the challenge's forecast names a danger level`);
  else if (!/Four storms in eleven days/.test(t) || !/buried eleven days ago/.test(t)) fail(`${name}: the forecast's storms and days: ${t.slice(0, 300)}`);
  else ok(`${name}: the final challenge opens on its made-up forecast, two problems, no danger level named`);
  await shot(page, `48-final-forecast-${name}`);
  await press(".c-card [data-act=next]");
  const WANT = {
    West: { picks: ["persistent"], turn: "runs", depth: "87 cm", re: /A turn sets it off\. Under 1,360 N\/m \(more than standing, less than weighting the skis\) the facets, 46 cm down/ },
    South: { picks: ["persistent"], turn: "stays", depth: "110 cm", re: /A turn breaks the wind-packed snow, 39 cm down, but the crack stays put\. It took 2,907 N\/m/ },
    East: { picks: ["wind", "persistent"], turn: "holds", depth: "122 cm", re: /A turn breaks nothing here\. It took 3,650 N\/m \(about a jump\) to start a crack in the facets, 79 cm down/ },
  };
  for (const [rail, w] of Object.entries(WANT)) {
    await page.waitForFunction(() => { const b = document.querySelector(".c-card [data-go]"); return b && !/Reading/.test(b.textContent); }, null, { timeout: 90000 });
    await page.waitForTimeout(600);
    // "Neither" clears the others, and they clear it
    await press(".c-card [data-pick=neither]");
    for (const k of w.picks) await press(`.c-card [data-pick=${k}]`);
    const pressed = await page.$$eval(".c-card [data-pick][aria-pressed=true]", (bs) => bs.map((b) => b.dataset.pick).sort().join());
    if (pressed !== [...w.picks].sort().join()) fail(`${name} ${rail}: picking should leave ${w.picks} pressed: ${pressed}`);
    await press(`.c-card [data-turn=${w.turn}]`);
    await press(".c-card [data-go]");
    await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 90000 });
    await page.waitForTimeout(1500);
    t = await text();
    const rp = await page.$$eval(".c-card [data-pick].right", (bs) => bs.map((b) => b.dataset.pick).sort().join());
    const rt = await page.$$eval(".c-card [data-turn].right", (bs) => bs.map((b) => b.dataset.turn).join());
    if (rp !== [...w.picks].sort().join() || rt !== w.turn) fail(`${name} ${rail}: the right answers should be ${w.picks} and ${w.turn}: ${rp} / ${rt}`);
    else if (!w.re.test(t) || !t.includes(`The snow on it is ${w.depth} deep`)) fail(`${name} ${rail}: ${t.slice(0, 500)}`);
    else ok(`${name}: ${rail.toLowerCase()}-facing slope: ${(t.match(/A turn [^.]*\./) ?? [""])[0]}`);
    await shot(page, `49-final-${rail.toLowerCase()}-${name}`);
    await press(".c-card [data-act=next]");
  }
  // the way up: what the slopes tell the signs (each held its own weight; no avalanches of their own)
  await page.waitForSelector(".c-card [data-sign]", { timeout: 20000 });
  for (const k of ["drifts", "cracks", "whumpfs"]) await press(`.c-card [data-sign=${k}]`);
  await press(".c-card [data-check]");
  await page.waitForTimeout(400);
  t = await text();
  const right = await page.$$eval(".c-card [data-sign].right", (bs) => bs.map((b) => b.dataset.sign).sort().join());
  if (right !== "cracks,drifts,whumpfs") fail(`${name}: the way up's expected signs: ${right}`);
  else if (!/on the west-facing slope a turn set it off; on the south-facing slope a turn broke the snow, and the crack stayed put; on the east-facing slope a turn broke nothing, and it took about a jump to set it off/.test(t)) fail(`${name}: the challenge's ending: ${t.slice(-600)}`);
  else ok(`${name}: the way up: drifts, shooting cracks and whumpfs, then the three slopes in a sentence`);
  await shot(page, `50-final-signs-${name}`);
  if (!mobile) {
    const held = await page.evaluate(async () => {
      const e = window.__course.engine;
      const out = [];
      for (const m of ["final-west", "final-south", "final-east"]) {
        await e.setCase("live-made", 0, { made: m });
        e.setHour(682);
        out.push(e.at(682, "natural_min"));
      }
      return out;
    });
    if (!held.every((v) => v > 1)) fail(`each slope should hold its own weight at the challenge's hour: ${held}`);
    else ok(`each slope holds its own weight that morning (${held.map((v) => v.toFixed(2)).join(", ")}): no avalanches of their own`);
  }
}
// what lies over a top-bar button's middle, if not the button itself ("" when the button is on top and on the screen)
const covered = (page, sel) => page.$eval(sel, (b) => {
  const r = b.getBoundingClientRect();
  if (r.left < 0 || r.right > innerWidth) return `off the screen (${Math.round(r.left)} to ${Math.round(r.right)} of ${innerWidth})`;
  const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return b.contains(e) ? "" : `under ${e ? `${e.tagName.toLowerCase()}.${e.className}` : "nothing"}`;
});
// on the course map the units switch is on top, at rest and with the map scrolled under the bar, and a click (a tap on
// a phone) switches the units and keeps them
async function mapSwitch(page, name, tap = false) {
  await page.evaluate(() => window.__course.map());
  await page.waitForTimeout(500);
  for (const [u, scroll] of [["us", 0], ["metric", 0], ["us", 600], ["metric", 600]]) {
    await page.evaluate((y) => { const m = document.querySelector("#course .c-map"); m.scrollTop = y; m.dispatchEvent(new Event("scroll")); }, scroll);
    await page.waitForTimeout(150);
    const sel = `#course [data-units=${u}]`;
    const under = await covered(page, sel);
    if (under) return fail(`${name}: the ${u} button on the course map is ${under}${scroll ? " (map scrolled)" : ""}`);
    if (tap) await page.tap(sel, { timeout: 3000 }); else await page.click(sel, { timeout: 3000 });
    await page.waitForTimeout(250);
    const pressed = await page.getAttribute(sel, "aria-pressed");
    const kept = await page.evaluate(() => localStorage.getItem("snowcourse.units"));
    if (pressed !== "true" || kept !== u) return fail(`${name}: ${tap ? "a tap" : "a click"} on ${u} on the course map didn't switch (pressed ${pressed}, kept ${kept})`);
    const band = await page.$eval("#course .c-top", (t) => t.classList.contains("c-over"));
    if (band !== scroll > 0) return fail(`${name}: the band behind the top bar should ${scroll ? "show with the map scrolled" : "stay off with the map at the top"}`);
  }
  ok(`${name}: the units switch works on the course map by ${tap ? "tap" : "click"}, the map at the top and scrolled`);
}
const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` });

// ---- desktop: the map, then lesson 1 all the way through
{
  const page = await open({ width: 1440, height: 900 }, "?learn&sound=0");
  await page.evaluate(() => localStorage.removeItem("snowcourse.v1"));
  await page.evaluate(() => window.__course.map());
  await page.waitForTimeout(600);
  const cards = await page.$$eval(".c-lc[data-lesson]", (bs) => bs.map((b) => ({ n: b.dataset.lesson, off: b.disabled })));
  const open1 = cards.filter((c) => !c.off).map((c) => c.n);
  if (open1.join() !== [...Array.from({ length: 14 }, (_, i) => i + 1), 20].join()) fail(`the map should open lessons 1 to 14 and the final challenge: ${JSON.stringify(open1)}`); else ok("the map opens lessons 1 to 14 and the final challenge");
  await shot(page, "0-map");
  await page.click(".c-go .c-primary");
  await page.waitForTimeout(1500);
  await shot(page, "1-arrive-flying");
  await page.waitForTimeout(6000);
  let s = await st(page);
  if (s.lesson !== 1 || s.rail !== "Arrive") fail(`lesson 1 didn't open on Arrive: ${JSON.stringify(s)}`);
  if (Math.abs(s.cam.dist - 3.6) > 0.05) fail(`the fly-in didn't end at the block: dist ${s.cam.dist}`); else ok("the fly-in ends at the block");
  await shot(page, "1-arrive");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(1500);
  s = await st(page);
  if (s.rail !== "Predict") fail(`no Predict step: ${s.rail}`);
  if (!(await page.$eval(".c-card [data-act=next]", (b) => b.disabled))) fail("Look inside should wait for an answer");
  await page.click(".c-choice[data-i='0']");
  await page.waitForTimeout(300);
  const fb = await page.textContent(".c-feedback");
  if (!/It's B/.test(fb ?? "")) fail(`a wrong answer's feedback: ${fb}`); else ok("a wrong answer is explained");
  await shot(page, "2-predict");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(1800);
  s = await st(page);
  if (s.rail !== "Look inside") fail(`no Look inside step: ${s.rail}`);
  if ((s.marks ?? []).length !== 3) fail(`three marks wanted on the block: ${JSON.stringify(s.marks)}`);
  for (const id of ["slab", "weak", "bed"]) {
    await page.click(`.c-part[data-part=${id}]`);
    await page.waitForTimeout(900);
    const p = await st(page);
    const on = (p.parts ?? []).find((x) => x.on);
    if (!on || on.id !== id) fail(`${id} not outlined in the diagram: ${JSON.stringify(p.parts)}`);
    const tags = await page.$$eval(".c-tag", (ts) => ts.map((t) => ({ t: t.textContent, on: t.classList.contains("on"), r: t.getBoundingClientRect().toJSON() })));
    if (tags.length !== 3 || !tags.some((t) => t.on)) fail(`${id}: the marks on the block ${JSON.stringify(tags)}`);
    for (const t of tags) if (t.r.left < 0 || t.r.right > 1440 || t.r.top < 0 || t.r.bottom > 900) fail(`${id}: mark off the screen ${JSON.stringify(t)}`);
    await shot(page, `3-look-${id}`);
  }
  ok("the three parts outline in turn");
  const words = await page.textContent(".c-card");
  if (!/cm of snow/.test(words ?? "")) fail("the slab's words lack its depth");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(2200);
  s = await st(page);
  if (s.rail !== "On a slope") fail(`no On a slope step: ${s.rail}`);
  if (!(await page.$eval(".c-sketch", (e) => e.classList.contains("on")))) fail("the drawing isn't shown");
  await shot(page, "4-slope");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(1800);
  for (const i of [0, 1, 2]) await page.click(`.c-choice[data-i='${i}']`);
  await page.click("[data-check]");
  await page.waitForTimeout(400);
  const rights = await page.$$eval(".c-choice.right", (b) => b.length);
  if (rights !== 3) fail(`three answers marked right: ${rights}`);
  await shot(page, "5-check");
  await page.click("[data-act=done-map]");
  await page.waitForTimeout(900);
  s = await st(page);
  if (s.lesson !== null || !(s.saved.done ?? []).includes(1)) fail(`lesson 1 not kept as done: ${JSON.stringify(s.saved)}`); else ok("lesson 1 kept as done");
  const done = await page.$eval(".c-lc[data-lesson='1'] .c-badge.done", (e) => !!e).catch(() => false);
  if (!done) fail("the map doesn't mark lesson 1 done");
  await shot(page, "6-map-done");

  // lesson 2: a made-up winter, storm by storm
  await page.click(".c-lc[data-lesson='2']");
  await page.waitForTimeout(2500);
  s = await st(page);
  if (s.lesson !== 2 || s.rail !== "Start") fail(`lesson 2 didn't open on Start: ${JSON.stringify(s)}`);
  await shot(page, "8-l2-start");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(600);
  await page.click(".c-choice[data-i='2']");
  await page.waitForTimeout(300);
  if (!/Yes: thinner/.test((await page.textContent(".c-feedback")) ?? "")) fail("lesson 2: the right answer isn't confirmed");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(1500);
  for (let k = 1; k <= 3; k++) {
    await page.click("[data-storm]");
    await page.waitForFunction((k) => [...document.querySelectorAll(".c-card b")].some((b) => b.textContent === `Storm ${k}`) && !document.querySelector("[data-storm]:disabled") && (document.querySelector(".c-card")?.textContent ?? "").split("cm of new snow").length - 1 >= k, k, { timeout: 20000 });
    await page.waitForTimeout(500);
    await shot(page, `9-l2-storm-${k}`);
  }
  const landed = await page.$$eval(".c-card div > span", (ss) => ss.map((x) => x.textContent).filter((t) => /cm of new snow/.test(t)));
  if (landed.length !== 3) fail(`three storms should have landed: ${JSON.stringify(landed)}`); else ok(`three storms landed: ${landed.join("; ")}`);
  await page.click(".c-card [data-act=next]");
  await page.waitForFunction(() => !!document.querySelector("[data-scrub]"), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const rows = await page.$$eval("[data-rows] tr", (trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent)));
  const num = (t) => (t.match(/[\d,]+/g) ?? []).map((x) => Number(x.replace(/,/g, "")));
  const [l1, n1] = [num(rows[0][1]), num(rows[0][2])];
  const n3 = num(rows[2][2]);
  if (!(n1[0] < l1[0] && n1[1] > l1[1])) fail(`storm 1 should be thinner and denser a week on: ${JSON.stringify(rows[0])}`); else ok(`storm 1 settled: ${rows[0].slice(1, 3).join(" → ")}`);
  if (!(n1[1] > n3[1])) fail(`the oldest storm should be the densest: ${JSON.stringify(rows)}`); else ok("the oldest storm's layer is the densest");
  await shot(page, "10-l2-settled");
  await page.$eval("[data-scrub]", (e) => { e.value = "4"; e.dispatchEvent(new Event("input")); });
  await page.waitForTimeout(700);
  await shot(page, "11-l2-scrub");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(500);
  await page.click(".c-choice[data-i='0']");
  await page.waitForTimeout(300);
  await shot(page, "12-l2-check");
  await page.click("[data-act=done-map]");
  await page.waitForTimeout(800);
  s = await st(page);
  if (!(s.saved.done ?? []).includes(2)) fail(`lesson 2 not kept as done: ${JSON.stringify(s.saved)}`); else ok("lesson 2 kept as done");

  // lesson 3: the weather between two storms, four weeks from the same start
  await page.click(".c-lc[data-lesson='3']");
  await page.waitForTimeout(2500);
  s = await st(page);
  if (s.lesson !== 3 || s.rail !== "Start") fail(`lesson 3 didn't open on Start: ${JSON.stringify(s)}`);
  await shot(page, "14-l3-start");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(600);
  await page.click(".c-choice[data-k='rain']");
  await page.waitForTimeout(300);
  if (!/It's A and B/.test((await page.textContent(".c-feedback")) ?? "")) fail("lesson 3: a wrong answer's feedback");
  if ((await page.$$eval(".c-choice.right", (b) => b.length)) !== 2) fail("lesson 3: both weak-layer weeks should be marked right");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(1500);
  if (!(await page.$eval(".c-card [data-act=next]", (b) => b.disabled))) fail("lesson 3: Next should wait for two weeks");
  const want3 = {
    cold: { words: /Facets\. \d+ cm of the \d+ cm of snow has turned to facets/, mark: /^Facets/ },
    calm: { words: /Surface hoar\. .* (\d+, )+\d+ mm long/, mark: /^Surface hoar/ },
    rain: { words: /crust\. The rain soaked the snow/, mark: /crust/ },
    sun: { words: /A sun crust\./, mark: /^Sun crust/ },
  };
  for (const [k, w] of Object.entries(want3)) {
    await page.click(`[data-week=${k}]`);
    await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 30000 });
    await page.waitForTimeout(600);
    const words = (await page.textContent(".c-result")) ?? "";
    const on = ((await st(page)).marks ?? []).find((m) => m.on);
    if (!w.words.test(words)) fail(`lesson 3, ${k}: ${words}`);
    else if (!on || !w.mark.test(on.label)) fail(`lesson 3, ${k}: the week's own mark ${JSON.stringify(on)}`);
    else ok(`lesson 3, ${k}: ${words.slice(0, 90)}…`);
    if (k === "calm") {
      const mm = (words.match(/((\d+, )+\d+) mm/)?.[1] ?? "").split(", ").map(Number);
      if (!(mm.length >= 3 && mm.every((v, i) => i === 0 || v > mm[i - 1]))) fail(`lesson 3: the hoar should grow night by night: ${mm}`);
    }
    await shot(page, `15-l3-${k}`);
    await page.click("[data-rewind]");
    await page.waitForTimeout(700);
  }
  await page.click(".c-card [data-act=next]");
  await page.waitForFunction(() => !document.querySelector(".c-card [data-act=next]")?.disabled, null, { timeout: 30000 });
  for (const [k, re] of [["calm", /buried the surface hoar whole, under \d+ cm of new snow/], ["sun", /buried the sun crust under \d+ cm of new snow/]]) {
    await page.click(`[data-bury=${k}]`);
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector(".c-card [data-act=next]")?.disabled, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    const lead = (await page.textContent(".c-card .lead")) ?? "";
    if (!re.test(lead)) fail(`lesson 3, burying ${k}: ${lead}`); else ok(`lesson 3, burying ${k}: ${lead.slice(0, 80)}…`);
    await shot(page, `16-l3-buried-${k}`);
  }
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(500);
  await page.click(".c-choice[data-i='0']");
  await page.waitForTimeout(300);
  await shot(page, "17-l3-check");
  await page.click("[data-act=done-map]");
  await page.waitForTimeout(800);
  s = await st(page);
  if (!(s.saved.done ?? []).includes(3)) fail(`lesson 3 not kept as done: ${JSON.stringify(s.saved)}`); else ok("lesson 3 kept as done");

  // lesson 4: lesson 1's facets buried by two storms, then ten days on, rated on the GPU at each noon
  await page.click(".c-lc[data-lesson='4']");
  await page.waitForTimeout(2500);
  s = await st(page);
  if (s.lesson !== 4 || s.rail !== "Start") fail(`lesson 4 didn't open on Start: ${JSON.stringify(s)}`);
  if (!/lesson 1's block, \w+ days before you saw it.*facets: \d+ cm/.test((await page.textContent(".c-card")) ?? "")) fail("lesson 4: the start's words");
  await shot(page, "19-l4-start");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(600);
  await page.click(".c-choice[data-i='0']");
  await page.waitForTimeout(300);
  if (!/It's B/.test((await page.textContent(".c-feedback")) ?? "")) fail("lesson 4: a wrong answer's feedback");
  await page.click(".c-card [data-act=next]");
  await page.waitForFunction(() => !document.querySelector(".c-card [data-act=next]")?.disabled, null, { timeout: 30000 });
  await page.waitForTimeout(600);
  const buried = (await page.textContent(".c-card")) ?? "";
  const b4 = [...buried.matchAll(/The (?:storm snow|facets)\s*([\d.]+)/g)].map((m) => Number(m[1]));
  if (!/laid \d+ cm of new snow on the facets/.test(buried) || b4.length !== 2) fail(`lesson 4, buried: ${buried.slice(0, 300)}`);
  else ok(`lesson 4, buried: storm snow ${b4[0]}, facets ${b4[1]} on day 1${b4[0] < b4[1] ? " (a storm slab)" : ""}`);
  await shot(page, "20-l4-buried");
  await page.click(".c-card [data-act=next]");
  await page.waitForFunction(() => !!document.querySelector("[data-scrub]"), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const res4 = (await page.textContent(".c-result")) ?? "";
  const m4 = res4.match(/storm snow went from ([\d.]+) to ([\d.]+).*facets went from ([\d.]+) to ([\d.]+)/);
  if (!m4) fail(`lesson 4, ten days: ${res4}`);
  else {
    const [s0, s1, f0, f1] = m4.slice(1).map(Number);
    if (!(s1 > 2 * s0 && f1 <= 1.1 * f0 && s1 > f1)) fail(`lesson 4: the storm snow should bond and the facets not: ${res4}`);
    else ok(`lesson 4, ten days: storm snow ${s0} → ${s1}, facets ${f0} → ${f1}`);
  }
  const pts = await page.$$eval("[data-chart] circle", (cs) => cs.length);
  if (pts < 16) fail(`lesson 4: the chart should have both lines, day by day: ${pts} points`);
  await shot(page, "21-l4-ten-days");
  await page.$eval("[data-scrub]", (e) => { e.value = "2"; e.dispatchEvent(new Event("input")); });
  await page.waitForTimeout(600);
  await shot(page, "22-l4-day2");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(500);
  await page.click(".c-choice[data-i='1']");
  await page.waitForTimeout(300);
  await shot(page, "23-l4-check");
  await page.click("[data-act=done-map]");
  await page.waitForTimeout(800);
  s = await st(page);
  if (!(s.saved.done ?? []).includes(4)) fail(`lesson 4 not kept as done: ${JSON.stringify(s.saved)}`); else ok("lesson 4 kept as done");

  // lesson 5: weight on top of lesson 4's block the day after the storms, then four days later
  await page.click(".c-lc[data-lesson='5']");
  await page.waitForTimeout(2500);
  s = await st(page);
  if (s.lesson !== 5 || s.rail !== "Start") fail(`lesson 5 didn't open on Start: ${JSON.stringify(s)}`);
  if (!/\d+ cm of new snow, \d+ kg of it on every square metre/.test((await page.textContent(".c-card")) ?? "")) fail("lesson 5: the start's words");
  await shot(page, "25-l5-start");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(600);
  await page.click(".c-choice[data-i='1']");
  await page.waitForTimeout(300);
  if (!/It's A/.test((await page.textContent(".c-feedback")) ?? "")) fail("lesson 5: a wrong answer's feedback");
  await page.click(".c-card [data-act=next]");
  await page.waitForTimeout(1500);
  const piled = [];
  for (const [k, re] of [["26-l5-day1", /It gave \d+ cm down, in the storms' new snow, under ([\d,]+) kg\/m²/], ["27-l5-later", /it took ([\d,]+) kg\/m²/]]) {
    await page.click("[data-pile]");
    await page.waitForTimeout(3000);
    if (k === "26-l5-day1") await shot(page, "26-l5-loading");
    await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 30000 });
    await page.waitForTimeout(3500);
    const r = (await page.textContent(".c-result")) ?? "";
    const m = r.match(re);
    if (!m) fail(`lesson 5, ${k}: ${r}`); else piled.push(Number(m[1].replace(/,/g, "")));
    await shot(page, k);
    await page.click(".c-card [data-act=next]");
    await page.waitForTimeout(1500);
  }
  if (piled.length === 2 && piled[1] > 2 * piled[0]) ok(`lesson 5: the new snow gave under ${piled[0]} kg/m² the day after, ${piled[1]} four days on`);
  else fail(`lesson 5: four days on should take far more weight: ${piled}`);
  await page.click(".c-choice[data-i='0']");
  await page.waitForTimeout(300);
  await shot(page, "28-l5-check");
  // straight on to lesson 6 by the Next lesson button
  await page.click("[data-act=done-next]");
  await page.waitForTimeout(3000);
  s = await st(page);
  if (s.lesson !== 6 || !(s.saved.done ?? []).includes(5)) fail(`Next lesson should mark 5 done and open 6: ${JSON.stringify({ lesson: s.lesson, done: s.saved.done })}`); else ok("Next lesson opens lesson 6, lesson 5 kept as done");
  const nextStep = async () => { await page.click(".c-card [data-act=next]"); await page.waitForTimeout(1200); };
  const pick = async (i) => { await page.click(`.c-choice[data-i='${i}']`); await page.waitForTimeout(300); };
  const card = async () => ((await page.textContent(".c-card")) ?? "").replace(/\s+/g, " ");
  const onward = async (n) => {
    await page.click("[data-act=done-next]");
    await page.waitForTimeout(3000);
    const x = await st(page);
    if (x.lesson !== n + 1 || !(x.saved.done ?? []).includes(n)) fail(`lesson ${n}: Next lesson should open ${n + 1}: ${JSON.stringify({ lesson: x.lesson, done: x.saved.done })}`);
  };

  // lesson 6: steepness
  await page.click("[data-show]");
  await page.waitForTimeout(300);
  if (!/It's \d+°/.test(await card())) fail("lesson 6: the slope's angle isn't shown");
  await nextStep(); await pick(0); await nextStep();
  await page.waitForFunction(() => !!document.querySelector("[data-chart]"), null, { timeout: 60000 });
  await page.waitForTimeout(400);
  const t6 = await card();
  const m6 = t6.match(/At (\d+)° it took ([\d,]+) kg\/m²; at (\d+)°, this slope, ([\d,]+); at (\d+)°, ([\d,]+)/);
  if (!m6) fail(`lesson 6: ${t6.slice(0, 300)}`);
  else {
    const [w0, w1, w2] = [m6[2], m6[4], m6[6]].map((v) => Number(v.replace(/,/g, "")));
    if (!(w0 > w1 && w1 > w2) || !/On flat ground nothing breaks/.test(t6)) fail(`lesson 6: steeper should take less weight: ${m6[0]}`); else ok(`lesson 6: ${m6[0]}`);
  }
  await shot(page, "30-l6-tilt");
  await nextStep(); await pick(1);
  await onward(6);

  // lesson 7: the trigger, under one storm then two
  await nextStep();
  await page.waitForFunction(() => !!document.querySelector(".c-choice"), null, { timeout: 30000 });
  await pick(0); await nextStep();
  const pushes = async () => {
    await page.waitForFunction(() => !!document.querySelector("[data-push]"), null, { timeout: 60000 });
    for (const p of ["stand", "weight", "jump"]) { await page.click(`[data-push=${p}]`); await page.waitForTimeout(150); }
    return card();
  };
  const t7a = await pushes();
  const t7b = await (async () => { await nextStep(); return pushes(); })();
  const stand = (t) => (t.match(/Standing on skis [\d,]+ N\/m(.*?)Weighting/) ?? [])[1] ?? "";
  if (!/crack under the skis/.test(stand(t7a)) || !/Nothing/.test(stand(t7b))) fail(`lesson 7: standing should crack the facets under one storm and not under two: ${stand(t7a)} | ${stand(t7b)}`);
  else ok(`lesson 7: standing cracks the facets under one storm, not under two`);
  await shot(page, "31-l7-deeper");
  await nextStep(); await pick(0);
  await onward(7);

  // lesson 8: cracks that spread, on the slope and from below
  await nextStep(); await pick(0); await nextStep();
  for (const [k, re] of [["32-l8-slope", /long enough for the crack to run/], ["33-l8-below", /the crack ran \d+ m up into the/]]) {
    await page.waitForFunction(() => !document.querySelector("[data-go]")?.disabled, null, { timeout: 60000 });
    await page.click("[data-go]");
    await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    const r = (await page.textContent(".c-result")) ?? "";
    if (!re.test(r)) fail(`lesson 8, ${k}: ${r}`); else ok(`lesson 8: ${r.slice(0, 90)}…`);
    await shot(page, k);
    await nextStep();
  }
  await pick(0);
  await onward(8);

  // lessons 9 to 11: winters side by side
  const runCards = async (keys) => {
    for (const k of keys) {
      await page.waitForFunction((k) => { const b = document.querySelector(`[data-card=${k}]`); return b && !b.disabled; }, k, { timeout: 60000 });
      await page.click(`[data-card=${k}]`);
      await page.waitForFunction((k) => !!document.querySelector(".c-card .c-result") && !document.querySelector(`[data-card=${k}]`)?.disabled, k, { timeout: 90000 });
      await page.waitForTimeout(300);
    }
    return card();
  };
  await nextStep(); await pick(0); await nextStep();
  const t9 = await runCards(["lee", "across", "into"]);
  const rows9 = Object.fromEntries([...t9.matchAll(/Facing (east|north|west)\s*([\d,]+) cm/g)].map((m) => [m[1], Number(m[2].replace(/,/g, ""))]));
  if (!(rows9.east > rows9.west) || !/more snow than facing into it/.test(t9)) fail(`lesson 9: the lee should end deepest: ${JSON.stringify(rows9)}`); else ok(`lesson 9: lee ${rows9.east} cm, across ${rows9.north}, into ${rows9.west}`);
  await shot(page, "34-l9-slopes");
  await nextStep(); await pick(0);
  await onward(9);

  await nextStep(); await pick(0); await nextStep();
  const t10 = await runCards(["north", "south"]);
  if (!/kept its weak snow near the surface, the south face crusted/.test(t10)) fail(`lesson 10: ${t10.slice(0, 300)}`); else ok("lesson 10: the north face keeps its facets, the south face crusts");
  await shot(page, "35-l10-slopes");
  await nextStep(); await pick(0);
  await onward(10);

  await nextStep(); await pick(0); await nextStep();
  const t11 = await runCards(["dry", "rain"]);
  const m11 = t11.match(/weaker by the next day: (\d+(?:\.\d+)?) against (\d+(?:\.\d+)?)/);
  if (!m11 || !(Number(m11[1]) < Number(m11[2]))) fail(`lesson 11, rain: ${t11.slice(0, 300)}`); else ok(`lesson 11: rain ${m11[1]} against ${m11[2]} with none`);
  await nextStep();
  await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 60000 });
  const r11 = (await page.textContent(".c-result")) ?? "";
  const s11 = r11.match(/fell from (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)/);
  if (!s11 || !(Number(s11[2]) < Number(s11[1]))) fail(`lesson 11, warm sun: ${r11}`); else ok(`lesson 11: warm sun, strength ${s11[1]} → ${s11[2]}`);
  await shot(page, "36-l11-sun");
  await nextStep(); await pick(0);
  await onward(11);

  // lesson 12: name four blocks, read the rose
  await nextStep();
  for (let i = 0; i < 4; i++) {
    await page.waitForFunction(() => !!document.querySelector("[data-j]"), null, { timeout: 60000 });
    await page.click(`[data-j='${i}']`);
    await page.waitForTimeout(300);
    if (!/^.*Yes\./.test((await page.textContent(".c-feedback")) ?? "")) fail(`lesson 12, block ${i + 1}: the right problem isn't confirmed`);
    if (i < 3) { await page.click("[data-more]"); await page.waitForTimeout(1200); }
  }
  ok("lesson 12: four blocks named");
  await nextStep();
  await shot(page, "37-l12-rose");
  await pick(0); await nextStep(); await pick(0);
  await onward(12);

  // lesson 13: six signs
  await nextStep();
  for (const k of ["recent", "cracks", "snow", "wind", "rain", "warm"]) {
    await page.waitForFunction((k) => { const b = document.querySelector(`[data-sign=${k}]`); return b && !b.disabled; }, k, { timeout: 60000 });
    await page.click(`[data-sign=${k}]`);
    await page.waitForTimeout(1500);
  }
  await page.waitForFunction(() => !document.querySelector(".c-card [data-act=next]")?.disabled, null, { timeout: 30000 });
  await shot(page, "38-l13-signs");
  ok("lesson 13: six signs opened");
  await nextStep(); await pick(0);
  await onward(13);

  // lesson 14, then on to the final challenge, and the end of the course
  await shot(page, "39-l14-habits");
  await nextStep();
  if (!/Final challenge ›/.test(await card())) fail("lesson 14 should lead on to the final challenge");
  await page.click("[data-act=done-next]");
  await page.waitForTimeout(2500);
  s = await st(page);
  if (s.lesson !== 20 || !(s.saved.done ?? []).includes(14)) fail(`Final challenge should mark 14 done and open the challenge: ${JSON.stringify({ lesson: s.lesson, done: s.saved.done })}`); else ok("lesson 14 leads on to the final challenge");
  await finalChallenge(page, false);
  await page.click("[data-act=done-map]");
  await page.waitForTimeout(1200);
  s = await st(page);
  const all = [...Array.from({ length: 14 }, (_, i) => i + 1), 20];
  if (s.lesson !== null || !all.every((n) => (s.saved.done ?? []).includes(n))) fail(`every lesson and the challenge should be kept as done: ${JSON.stringify(s.saved.done)}`);
  else if (!/Done/.test(await page.textContent('.c-map [data-lesson="20"]'))) fail("the map should show the challenge done");
  else ok("all fourteen lessons and the final challenge kept as done");
  await shot(page, "40-map-all-done");
  await page.close();
}
// ---- the final challenge on a phone, from its address
{
  const page = await open({ width: 393, height: 852 }, "?learn&lesson=final&sound=0", true);
  await finalChallenge(page, true);
  await page.close();
}
// ---- a slope asked for while another winter is still running: the engine queues it, and the slope waits for its own
// winter before reading the block (it once could read the one before)
{
  const page = await open({ width: 1440, height: 900 }, "?learn&lesson=final&step=1&sound=0");
  await page.waitForFunction(() => { const b = document.querySelector(".c-card [data-go]"); return b && !/Running|Reading/.test(b.textContent); }, null, { timeout: 90000 });
  await page.evaluate(() => { void window.__course.engine.setCase("live-made", 0, { made: "final-east" }); window.__course.act("next"); });
  try {
    await page.waitForFunction(() => { const b = document.querySelector(".c-card [data-go]"); return b && !/Running|Reading/.test(b.textContent); }, null, { timeout: 60000 });
    const t = ((await page.textContent(".c-card")) ?? "").replace(/\s+/g, " ");
    const made = await page.evaluate(() => window.__course.engine.made()?.id);
    if (!/South-facing slope/.test(t) || !/The snow on it is 110 cm deep/.test(t) || made !== "final-south") fail(`a slope asked for behind another run should read its own winter: ${made} | ${t.slice(0, 200)}`);
    else ok("a slope asked for while another winter runs waits for its own, then reads it (110 cm deep)");
  } catch {
    fail(`the south slope stuck loading behind another run: ${((await page.textContent(".c-card")) ?? "").replace(/\s+/g, " ").slice(0, 200)}`);
  }
  await page.close();
}
// ---- the page opens on the course with nothing in its address, and the course's lab link opens the snow lab
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => fail(`pageerror: ${String(e).slice(0, 300)}`));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(() => !document.body.classList.contains("loading") && window.__course, null, { timeout: 90000 });
  const landing = await page.evaluate(() => ({ learn: document.body.classList.contains("learn"), map: !!document.querySelector("#course .c-map:not([hidden])"), lab: document.querySelector("#course [data-free]")?.getAttribute("href"), after: document.querySelector("#course [data-free]")?.closest(".c-unit")?.previousElementSibling?.querySelector("h2")?.textContent, title: document.querySelector("#course [data-free]")?.closest(".c-unit")?.querySelector("h2")?.textContent }));
  if (!landing.learn || !landing.map) fail(`the bare address should open the course's map: ${JSON.stringify(landing)}`);
  else if (landing.lab !== "?lab" || landing.title !== "Free mode" || landing.after !== "Final challenge") fail(`the map's Free mode card, after the final challenge, should open the lab: ${JSON.stringify(landing)}`);
  else {
    await page.click("#course [data-free]");
    await page.waitForFunction(() => window.__snow && !document.body.classList.contains("loading") && window.__snow.frames() > 3, null, { timeout: 90000 });
    const lab = await page.evaluate(() => ({ learn: document.body.classList.contains("learn"), panel: getComputedStyle(document.getElementById("panel")).visibility }));
    if (lab.learn || lab.panel !== "visible") fail(`?lab should open the snow lab: ${JSON.stringify(lab)}`);
    else ok("the bare address opens the course's map, and its Free mode card, after the final challenge, opens the lab");
  }
  await page.close();
}
// ---- Back: on a phone (a swipe from the screen's edge, say) it stays on the page, and a button at the edge still works;
// on a desktop it leaves as usual
for (const [name, opts] of [["phone", { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }], ["desktop", { viewport: { width: 1440, height: 900 } }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto("data:text/html,<title>before</title>the page before");
  await page.goto(BASE + "?lesson=1&step=1&sound=0&units=metric", { waitUntil: "load" });
  await page.waitForFunction(() => !document.body.classList.contains("loading") && window.__course, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  let edge = "";
  if (name === "phone") {
    const b = await page.$eval(".c-card [data-act=back]", (x) => { const r = x.getBoundingClientRect(); return { x: r.left + 4, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(b.x, b.y);
    await page.waitForTimeout(800);
    if ((await st(page)).step !== 0) fail(`phone: the card's Back, ${b.x.toFixed(0)} px from the edge, should still work`);
    else edge = `; the card's Back, ${b.x.toFixed(0)} px from the edge, still works`;
  }
  await page.goBack({ timeout: 8000 }).catch(() => null);
  await page.waitForTimeout(1500);
  const stayed = await page.evaluate(() => !!window.__course);
  if (name === "phone" && !stayed) fail("phone: Back should stay on the page");
  else if (name === "desktop" && stayed) fail("desktop: Back should leave the page as usual");
  else ok(`${name}: Back ${name === "phone" ? "stays on the page" : "leaves the page, as usual"}${edge}`);
  await ctx.close();
}
// ---- lesson 1's flight in on a phone, framed from far off: the eye stays above the land all the way (it once flew
// through a ridge)
{
  const page = await open({ width: 393, height: 852 }, "?learn&sound=0", true);
  await page.evaluate(() => localStorage.removeItem("snowcourse.v1"));
  await page.evaluate(() => window.__course.map());
  await page.waitForTimeout(4000);
  await page.tap(".c-go .c-primary");
  let lowest = Infinity;
  for (let k = 0; k < 35; k++) {
    await page.waitForTimeout(200);
    const a = await page.evaluate(() => window.__course.engine.pose()?.aboveLand ?? Infinity);
    lowest = Math.min(lowest, a);
  }
  const s = await st(page);
  if (!(lowest > 1)) fail(`lesson 1's flight in should stay above the land: lowest ${lowest.toFixed(1)} m`);
  else if (Math.abs(s.cam.dist - 3.6) > 0.05) fail(`the flight should still end at the block: dist ${s.cam.dist}`);
  else ok(`lesson 1's flight in on a phone stays above the land (lowest ${lowest.toFixed(1)} m over it) and ends at the block`);
  await page.close();
}

// ---- a phone: the lesson in a bottom sheet, the block above it
{
  const page = await open({ width: 390, height: 844 }, "?learn&lesson=1&step=2&sound=0", true);
  await page.waitForTimeout(2200);
  await page.click(".c-part[data-part=weak]");
  await page.waitForTimeout(1200);
  const card = await page.$eval(".c-card", (e) => e.getBoundingClientRect().toJSON());
  if (card.bottom > 845 || card.top < 300) fail(`the sheet on a phone: ${JSON.stringify(card)}`); else ok("the lesson sits in a bottom sheet on a phone");
  await shot(page, "7-phone-look");
  await page.close();
}
{
  const page = await open({ width: 390, height: 844 }, "?learn&lesson=2&step=3&sound=0", true);
  await page.waitForFunction(() => !!document.querySelector("[data-scrub]"), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await shot(page, "13-phone-l2-settled");
  await page.close();
}
{
  const page = await open({ width: 390, height: 844 }, "?learn&lesson=3&step=2&sound=0", true);
  await page.waitForTimeout(1500);
  await page.click("[data-week=calm]");
  await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await shot(page, "18-phone-l3-calm");
  await page.close();
}
{
  const page = await open({ width: 390, height: 844 }, "?learn&lesson=4&step=3&sound=0", true);
  await page.waitForFunction(() => !!document.querySelector("[data-scrub]"), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await shot(page, "24-phone-l4-ten-days");
  await page.close();
}
{
  const page = await open({ width: 390, height: 844 }, "?learn&lesson=5&step=2&sound=0", true);
  await page.waitForTimeout(1500);
  await page.click("[data-pile]");
  await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 30000 });
  await page.waitForTimeout(3500);
  await shot(page, "29-phone-l5-gave");
  await page.close();
}
// ---- the units switch: lesson 7 in US units and back, then kept in the browser for lesson 6's chart
{
  const page = await open({ width: 1440, height: 900 }, "?learn&lesson=7&step=3&sound=0");
  const text = async () => ((await page.textContent(".c-card")) ?? "").replace(/\s+/g, " ");
  const axis = () => page.$eval(".c-panel svg", (s) => [...s.querySelectorAll("text")].map((t) => t.textContent).join(" "));
  const tags = () => page.$$eval(".c-tag", (ts) => ts.map((t) => t.textContent).join(" | "));
  await page.waitForFunction(() => !!document.querySelector("[data-push]"), null, { timeout: 60000 });
  for (const p of ["stand", "weight", "jump"]) { await page.click(`[data-push=${p}]`); await page.waitForTimeout(150); }
  await page.waitForTimeout(800);
  const m = await text();
  if (!/780 N\/m/.test(m) || !/\b50 cm down/.test(m) || !/\bcm\b/.test(await axis())) fail(`lesson 7 in metric: ${m.slice(0, 200)} | ${await axis()}`);
  await page.click("[data-units=us]");
  await page.waitForTimeout(800);
  const u = await text();
  const ax = await axis();
  const tg = await tags();
  // 780 N/m is 53 lb/ft; 50 cm is 20 in
  if (!/53 lb\/ft/.test(u) || !/\b20 in down/.test(u) || /N\/m|\d cm\b/.test(u)) fail(`lesson 7 in US units: ${u.slice(0, 300)}`);
  else if (!/\bin\b/.test(ax) || /\bcm\b/.test(ax)) fail(`the diagram's scale should be in inches: ${ax}`);
  else if (!/20 in down/.test(tg)) fail(`the block's mark should be in inches: ${tg}`);
  else if ((await page.getAttribute("[data-units=us]", "aria-pressed")) !== "true") fail("the US button should show pressed");
  else ok(`US units: ${(u.match(/Standing on skis[^W]*/) ?? [""])[0].trim()} · mark ${tg}`);
  await shot(page, "42-units-us-l7");
  // kept in the browser: lesson 6 opened again with no units asked for comes up in US units, its chart's scale too
  await page.goto(BASE + "?learn&lesson=6&step=2&sound=0", { waitUntil: "load" });
  await page.waitForFunction(() => !document.body.classList.contains("loading") && window.__course, null, { timeout: 90000 });
  await page.waitForFunction(() => !!document.querySelector("[data-chart]"), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const u6 = await text();
  const chart6 = await page.$eval("[data-chart] svg", (s) => [...s.querySelectorAll("text")].map((t) => t.textContent).join(" "));
  const m6 = u6.match(/At (\d+)° it took ([\d,.]+) lb\/ft²; at (\d+)°, this slope, ([\d,.]+); at (\d+)°, ([\d,.]+)/);
  if (!m6 || !/lb\/ft²/.test(chart6) || /kg\/m²/.test(u6 + chart6)) fail(`lesson 6 kept on US units: ${u6.slice(0, 300)} | ${chart6}`);
  else ok(`lesson 6 kept on US units: ${m6[0]}`);
  await shot(page, "43-units-us-l6");
  await page.click("[data-units=metric]");
  await page.waitForTimeout(600);
  const b6 = await text();
  const chartB = await page.$eval("[data-chart] svg", (s) => [...s.querySelectorAll("text")].map((t) => t.textContent).join(" "));
  if (!/At \d+° it took [\d,]+ kg\/m²/.test(b6) || !/kg\/m²/.test(chartB) || /lb\//.test(b6 + chartB)) fail(`lesson 6 back on metric: ${b6.slice(0, 300)}`);
  else ok("back on metric, the chart's scale too");
  // the switch works on the course map as well (the map once lay over it, so taps there did nothing)
  await mapSwitch(page, "1440×900");
  await page.close();
}
// ---- the top bar on one line in every lesson, on an iPhone 16, a small phone and an iPad mini in portrait: the
// Glossary button, the switch and the Map button on the screen and on top; then the switch on the map, tapped on the
// phones
for (const [w, h, mobile] of [[393, 852, true], [375, 667, true], [744, 1133, false]]) {
  const page = await open({ width: w, height: h }, "?learn&lesson=1&sound=0", mobile);
  const bad = [];
  for (let n = 1; n <= 14; n++) {
    await page.evaluate((n) => window.__course.open(n, 0), n);
    await page.waitForTimeout(150);
    for (const sel of ["[data-glossary]", "[data-units=metric]", "[data-units=us]", "[data-act=map]"]) {
      const under = await covered(page, `#course .c-topr ${sel}`);
      if (under) bad.push(`lesson ${n} ${sel} ${under}`);
    }
  }
  if (bad.length) fail(`${w}×${h}: the top bar doesn't fit: ${bad.slice(0, 4).join("; ")}${bad.length > 4 ? ` and ${bad.length - 4} more` : ""}`);
  else ok(`${w}×${h}: the top bar fits in all fourteen lessons`);
  if (w === 393) await shot(page, "44-phone-topbar-l14");
  await mapSwitch(page, `${w}×${h}`, mobile);
  if (w === 393) await shot(page, "45-phone-map-scrolled");
  await page.close();
}
{
  const page = await open({ width: 390, height: 844 }, "?learn&lesson=9&step=2&sound=0", true);
  await page.waitForTimeout(1500);
  await page.click("[data-card=lee]");
  await page.waitForFunction(() => !!document.querySelector(".c-card .c-result"), null, { timeout: 90000 });
  await page.waitForTimeout(800);
  await shot(page, "41-phone-l9-lee");
  await page.close();
}

// ---- the glossary: opens over a lesson with that lesson's words first, scrolls, follows the units switch, closes by
// its button, Escape and a tap outside; on the course map it lists every word; it names no danger level (lesson 12 alone does)
for (const [w, h, mobile] of [[1440, 900, false], [393, 852, true]]) {
  const name = `${w}×${h}`;
  const page = await open({ width: w, height: h }, "?learn&lesson=8&step=1&sound=0", mobile);
  const press = (sel) => (mobile ? page.tap(sel, { timeout: 3000 }) : page.click(sel, { timeout: 3000 }));
  const isOpen = () => page.$eval("#c-gloss", (g) => g.matches(":popover-open"));
  const read = () => page.evaluate(() => {
    const l = document.querySelector("#c-gloss .c-gloss-list"), r = document.querySelector("#c-gloss").getBoundingClientRect();
    const dd = (t) => [...l.querySelectorAll("dt")].find((d) => d.firstElementChild.textContent === t)?.nextElementSibling.textContent ?? "";
    return { heads: [...l.querySelectorAll("h3")].map((x) => x.textContent), first: [...l.querySelector("dl").querySelectorAll("dt > span:first-child")].map((x) => x.textContent),
      n: l.querySelectorAll("dt").length, scrolls: l.scrollHeight > l.clientHeight + 50, inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
      bottom: r.bottom, loading: dd("Loading"), text: l.textContent };
  });
  await press("[data-glossary]");
  await page.waitForTimeout(300);
  let g = await read();
  const want = ["Propagation", "Remote trigger", "Shooting cracks", "Whumpf (collapse)"];
  if (!(await isOpen())) fail(`${name}: the Glossary button should open the glossary`);
  else if (g.heads.join() !== "In lesson 8,More terms" || !want.every((t) => g.first.includes(t))) fail(`${name}: lesson 8's words should come first: ${JSON.stringify(g.heads)} ${JSON.stringify(g.first)}`);
  else if (g.n < 50 || !g.scrolls || !g.inView) fail(`${name}: the glossary should hold every word, scroll and sit on the screen: ${g.n} words, scrolls ${g.scrolls}, on screen ${g.inView}`);
  else if (/\b(Low|Moderate|Considerable|High|Extreme)\b/.test(g.text)) fail(`${name}: the glossary names a danger level`);
  else if (!/30 cm or more of new snow in a day/.test(g.loading)) fail(`${name}: Loading in metric: ${g.loading}`);
  else ok(`${name}: the glossary opens on lesson 8's ${g.first.length} words, then ${g.n - g.first.length} more; it scrolls`);
  await shot(page, `46-glossary-${mobile ? "phone" : "desktop"}`);
  // the units under it, switched with it open
  await page.evaluate(() => window.__course.units("us"));
  await page.waitForTimeout(200);
  g = await read();
  if (!(await isOpen()) || !/A foot or more of new snow in a day/.test(g.loading)) fail(`${name}: in US units the open glossary should say a foot: ${g.loading}`);
  await page.evaluate(() => window.__course.units("metric"));
  // closing: its button, Escape, a tap outside (below it, on the lesson's card on a phone, on the block on a desktop)
  await press(".c-gloss-x");
  await page.waitForTimeout(200);
  const byX = !(await isOpen());
  await press("[data-glossary]");
  await page.waitForTimeout(200);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const byEsc = !(await isOpen());
  await press("[data-glossary]");
  await page.waitForTimeout(200);
  const out = mobile ? [w - 30, Math.min(h - 20, (await read()).bottom + 40)] : [800, 700];
  if (mobile) await page.touchscreen.tap(out[0], out[1]); else await page.mouse.click(out[0], out[1]);
  await page.waitForTimeout(200);
  const byOut = !(await isOpen());
  if (!byX || !byEsc || !byOut) fail(`${name}: the glossary should close by its button (${byX}), Escape (${byEsc}) and a tap outside (${byOut})`);
  else ok(`${name}: the glossary closes by its button, Escape and a tap outside, and follows the units switch`);
  // on the course map: every word, no headings
  await page.evaluate(() => window.__course.map());
  await page.waitForTimeout(500);
  await press("[data-glossary]");
  await page.waitForTimeout(200);
  g = await read();
  if (!(await isOpen()) || g.heads.length || g.n < 50) fail(`${name}: on the course map the glossary should list every word: ${g.n}, ${JSON.stringify(g.heads)}`);
  else ok(`${name}: on the course map the glossary lists all ${g.n} words`);
  await page.close();
}

// ---- the words linked in the cards: on every step's card, each link goes to an entry and sits in the lesson's own
// text (not a title, label, answer, button or quantity); a tap opens the glossary at that entry, marked, at the top;
// another word while it's open moves it there; the Glossary button opens it at the top, unmarked
{
  const page = await open({ width: 1440, height: 900 }, "?learn&lesson=1&sound=0");
  let links = 0;
  const bad = [];
  for (const n of [...Array.from({ length: 14 }, (_, i) => i + 1), 20]) {
    let last = -1;
    for (let k = 0; k < 8; k++) {
      await page.evaluate(([n, k]) => window.__course.open(n, k), [n, k]);
      await page.waitForTimeout(250);
      const r = await page.evaluate(() => {
        const ts = [...document.querySelectorAll("#course .c-card .c-term")];
        const keys = new Set([...document.querySelectorAll("#c-gloss .c-ge")].map((e) => e.dataset.term));
        return { step: window.__course.state().step, n: ts.length,
          bad: ts.filter((t) => !keys.has(t.dataset.term) || t.parentElement.closest("h1,h2,h3,button,a,label,svg,th,.u,.c-eyebrow,.c-k")).map((t) => t.textContent),
          twice: ts.length - new Set(ts.map((t) => t.dataset.term)).size };
      });
      if (r.step === last) break;
      last = r.step;
      links += r.n;
      if (r.bad.length || r.twice) bad.push(`lesson ${n} step ${r.step}: ${r.bad.join(", ")}${r.twice ? ` (${r.twice} linked twice)` : ""}`);
    }
  }
  if (bad.length) fail(`linked words out of place: ${bad.slice(0, 4).join("; ")}`);
  else if (links < 60) fail(`only ${links} words linked across the lessons' cards`);
  else ok(`${links} words linked across the fourteen lessons' and the challenge's cards, each once a card, each to its entry`);
  await page.close();
}
for (const [w, h, mobile] of [[1440, 900, false], [393, 852, true]]) {
  const name = `${w}×${h}`;
  const page = await open({ width: w, height: h }, "?learn&lesson=1&step=3&sound=0", mobile);
  const press = (sel) => (mobile ? page.tap(sel, { timeout: 3000 }) : page.click(sel, { timeout: 3000 }));
  const state = () => page.evaluate(() => {
    const g = document.querySelector("#c-gloss"), l = g.querySelector(".c-gloss-list"), on = [...l.querySelectorAll(".c-ge.on")];
    return { open: g.matches(":popover-open"), on: on.map((e) => e.dataset.term), top: on[0] ? Math.round(on[0].getBoundingClientRect().top - l.getBoundingClientRect().top) : null, scroll: l.scrollTop };
  });
  await press('.c-card .c-term[data-term="bed-surface"]');
  await page.waitForTimeout(300);
  const a = await state();
  await shot(page, `47-term-${mobile ? "phone" : "desktop"}`);
  await press('.c-card .c-term[data-term="weak-layer"]');
  await page.waitForTimeout(300);
  const b = await state();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await press("[data-glossary]");
  await page.waitForTimeout(300);
  const c = await state();
  if (!a.open || a.on.join() !== "bed-surface" || a.top === null || Math.abs(a.top) > 12) fail(`${name}: "bed surface" should open the glossary at its entry, marked: ${JSON.stringify(a)}`);
  else if (!b.open || b.on.join() !== "weak-layer" || Math.abs(b.top) > 12) fail(`${name}: "weak layer" with the glossary open should move it there: ${JSON.stringify(b)}`);
  else if (!c.open || c.on.length || c.scroll !== 0) fail(`${name}: the Glossary button should open it at the top, unmarked: ${JSON.stringify(c)}`);
  else ok(`${name}: a linked word opens the glossary at its entry, marked; another moves it; the button opens it plain`);
  await page.close();
}

await browser.close();
console.log(failures ? `${failures} failures` : "all learn checks pass");
process.exit(failures ? 1 : 0);
