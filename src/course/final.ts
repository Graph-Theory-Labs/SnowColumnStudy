// The final challenge, three slopes, one forecast: four storms in eleven days on west winds, a made-up forecast with two
// avalanche problems, and three slopes from the same storms. They are made-up winters (live/bake_made.py's final-west,
// final-south and final-east): lesson 1's facets on a rain crust, then lesson 9's storms on west winds, on slopes facing
// west (into the wind), south (across it) and east (its lee). For each slope the learner says which of the forecast's
// problems live there and what a skier's turn would do to the weak layer, then runs the research page's person test.
// Last, the signs they'd have seen on the way up. No scores: every answer is explained. The numbers in the words are
// read from the blocks when the challenge runs; the facts are on the claims sheet (course/claims.md, "Final
// challenge").
import type { Lesson, LessonCtx, LessonStep } from "./course";
import { FINAL } from "./content";
import { finishNav } from "./finish";
import { person } from "./lesson8";
import { cap, startNav, WORDS } from "./ui";
import { cmq, lenM, lineq } from "./units";

/** The morning the challenge is set on: 10:00, the day after the fourth storm (local time: the made-up winters start
 * at local midnight). The forecast's words are written for this hour. */
export const HOUR = 682;
/** A skier's turn: Gaume and Reuter's skier weighting the skis, N/m (lessons 7 and 8). */
const TURN = 1950;
const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
/** How long a slope may take to load before the learner is told so and offered another try, ms. */
const LONG = 20000;
const WATCH = { yaw: 30, pitch: 16, dist: 7.5 }; // further off: the slab breaks away round the pit

type Problem = "wind" | "persistent";
type Pick = Problem | "neither";
type Turn = "holds" | "stays" | "runs";

interface Slope {
  key: string;
  made: string;
  title: string;
  sub: string;
  /** The forecast's problems on this slope's aspect: the rose's answer. */
  problems: Problem[];
}

const SLOPES: Slope[] = [
  { key: "west", made: "final-west", title: "West-facing slope", sub: "Into the wind", problems: ["persistent"] },
  { key: "south", made: "final-south", title: "South-facing slope", sub: "Across the wind", problems: ["persistent"] },
  { key: "east", made: "final-east", title: "East-facing slope", sub: "The wind's lee", problems: ["wind", "persistent"] },
];

/** The made-up forecast's two problems. Rose bands: 0 below treeline, 1 near, 2 above; aspects from north, clockwise. */
const PROBLEMS: { key: Problem; name: string; how: string; where: string; on: (band: number, i: number) => boolean; words: (days: number) => string }[] = [
  {
    key: "wind", name: "Wind slab", how: "Likely · small to large", where: "north-east to south-east",
    on: (band, i) => band >= 1 && i >= 1 && i <= 3,
    words: () => "Fresh slabs of wind-drifted snow in the lee of the west wind, thickest below ridges and in gullies.",
  },
  {
    key: "persistent", name: "Persistent slab", how: "Possible · large", where: "every aspect",
    on: (band) => band >= 1,
    words: (days) => `Facets that grew in a cold, clear spell, buried ${WORDS[days] ?? days} days ago by the first storm. A person can start a crack in them, and it can run far.`,
  },
];

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const NAMES = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** A forecast rose, as lesson 12 draws it: aspects round the circle, above treeline the outer ring. */
function rose(p: (typeof PROBLEMS)[number]): string {
  const cx = 86;
  const cy = 86;
  const rings = [26, 50, 74];
  const lit = DIRS.map((_, i) => i).filter((i) => p.on(2, i));
  let s = `<svg width="80" height="80" viewBox="-14 -14 200 200" role="img" aria-label="${p.name}: ${lit.length === 8 ? "every aspect" : lit.map((i) => NAMES[i]).join(", ")}, near and above treeline">`;
  for (let band = 2; band >= 0; band--) {
    for (let i = 0; i < 8; i++) {
      const a0 = ((i * 45 - 22.5 - 90) * Math.PI) / 180;
      const a1 = ((i * 45 + 22.5 - 90) * Math.PI) / 180;
      const r1 = rings[band];
      const r0 = band ? rings[band - 1] : 0;
      const q = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
      s += `<path d="M${q(r0, a0)} L${q(r1, a0)} A${r1},${r1} 0 0 1 ${q(r1, a1)} L${q(r0, a1)} ${r0 ? `A${r0},${r0} 0 0 0 ${q(r0, a0)}` : ""} Z" fill="${p.on(band, i) ? "#ffd27a" : "rgba(255,255,255,.06)"}" stroke="#55677a" stroke-width="1.5"/>`;
    }
  }
  DIRS.forEach((d, i) => {
    if (i % 2) return;
    const a = ((i * 45 - 90) * Math.PI) / 180;
    s += `<text x="${(cx + 83 * Math.cos(a)).toFixed(1)}" y="${(cy + 83 * Math.sin(a) + 6).toFixed(1)}" font-size="17" font-weight="700" fill="#9fb3c8" text-anchor="middle">${d}</text>`;
  });
  return s + `</svg>`;
}

/** What a slope's block says at the hour: its depth, the facets, the wind's snow, and what a person's load breaks. */
interface Reading {
  depth: number; // m
  facets: { top: number; bottom: number } | null; // the first facets from the top
  drifted: number; // m of snow the wind drifted in (wind slab)
  packed: number; // m of wind-packed snow, drifted in or packed where it fell
  first: { name: string; top: number; line: number } | null; // the first layer a growing load cracks
  runs: { name: string; top: number; bottom: number; line: number; rc: number; slideDeg: number } | null; // the first a crack runs in
  natural: number; // the weakest layer's strength against its own weight
}
const readings = new Map<string, Reading>();

async function read(ctx: LessonCtx): Promise<Reading> {
  const e = ctx.engine;
  const L = e.layers(HOUR);
  const R = await e.rate(HOUR);
  const r: Reading = { depth: e.at(HOUR, "depth_m"), facets: null, drifted: 0, packed: 0, first: null, runs: null, natural: e.at(HOUR, "natural_min") };
  L.forEach((l, i) => {
    const dz = l.bottom - l.top;
    if (l.kind === 2) {
      r.packed += dz;
      if (l.cause === 5) r.drifted += dz;
    }
    if (l.kind === 3 && !r.facets) r.facets = { top: l.top, bottom: l.bottom };
    const q = R[i];
    if (!q) return;
    const name = e.kindName(l.kind, l.cause);
    if (q.breakLine > 0 && (!r.first || q.breakLine < r.first.line)) r.first = { name, top: q.top, line: q.breakLine };
    if (q.propLine > 0 && (!r.runs || q.propLine < r.runs.line)) r.runs = { name, top: q.top, bottom: q.top + dz, line: q.propLine, rc: q.rc, slideDeg: q.slideDeg };
  });
  return r;
}

const turnOf = (r: Reading): Turn => (r.runs && r.runs.line <= TURN ? "runs" : r.first && r.first.line <= TURN ? "stays" : "holds");

const PICKS: { key: Pick; text: string }[] = [
  { key: "wind", text: "Wind slab" },
  { key: "persistent", text: "Persistent slab" },
  { key: "neither", text: "Neither" },
];
const TURNS: { key: Turn; text: string }[] = [
  { key: "holds", text: "hold" },
  { key: "stays", text: "break, and the crack stays put" },
  { key: "runs", text: "break, and the crack runs" },
];

/** The answer to "which problems live here?", in the block's own numbers. */
function problemWords(s: Slope, r: Reading): string {
  const both = s.problems.length === 2;
  const head = both ? "Both." : s.problems.includes("wind") ? "Wind slab." : "Persistent slab.";
  const wind = s.problems.includes("wind")
    ? `The wind packed ${cmq(r.packed * 100)} of snow onto this slope, ${cmq(r.drifted * 100)} of it drifted in from the ridge: a wind slab.`
    : r.drifted >= 0.005
      ? `Across the wind, only ${cmq(r.drifted * 100)} drifted in: the forecast puts its wind slab on slopes facing ${PROBLEMS[0].where}.`
      : "No wind slab: the wind took snow off this slope, and none drifted in.";
  const fac = r.facets ? `The facets are under it, ${lenM(r.facets.top)} down: the persistent slab.` : "";
  return `<b>${head}</b> ${s.problems.includes("wind") ? `${wind} ${fac}` : `${fac} ${wind}`}`;
}

/** What the person test found, against a skier's turn. */
function turnWords(r: Reading, angle: number): string {
  const w = r.runs;
  if (!w) return "<b>Nothing a person can do starts a crack that runs here.</b>";
  const slab = angle >= w.slideDeg ? `a ${lenM(w.top)} slab broke away and slid` : "the slab settled where it was";
  if (w.line <= TURN) return `<b>A turn sets it off.</b> Under ${lineq(w.line)} (${person(w.line)}) the ${w.name}, ${lenM(w.top)} down, broke over ${lenM(w.rc)}, long enough for the crack to run: ${slab}.`;
  const crack = r.first && r.first.line <= TURN
    ? `<b>A turn breaks the ${r.first.name}, ${lenM(r.first.top)} down, but the crack stays put.</b>`
    : "<b>A turn breaks nothing here.</b>";
  return `${crack} It took ${lineq(w.line)} (${person(w.line)}) to start a crack in the ${w.name}, ${lenM(w.top)} down, that ran; then ${slab}.${turnOf(r) === "holds" ? " Harder to set off, and far bigger if it goes." : ""}`;
}

interface Answers {
  picks: Set<Pick>;
  turn: Turn | null;
  ran: boolean;
}
const answers = new Map<string, Answers>();
let gen = 0;

const tog = (attr: string, key: string, text: string, pressed: boolean, mark: "" | "right" | "wrong", disabled: boolean) =>
  `<button type="button" class="c-tog${mark ? ` ${mark}` : ""}" ${attr}="${key}" aria-pressed="${pressed}" ${disabled ? "disabled" : ""}>${mark === "right" ? "✓ " : ""}${text}</button>`;

function slopeStep(s: Slope, k: number): LessonStep {
  return {
    rail: cap(s.key),
    enter(ctx) {
      const token = ++gen;
      const alive = () => token === gen;
      const a = answers.get(s.key) ?? { picks: new Set<Pick>(), turn: null, ran: false };
      answers.set(s.key, a);
      let r: Reading | null = readings.get(s.key) ?? null;
      let ready = false;
      let running = false;
      // loading the slope: its winter run, then its layers rated. A failure (or a wait past LONG) says so, with a way
      // to try again, rather than leave the button grey
      let stage: "run" | "read" | "slow" | "failed" = "run";
      let why = "";
      ctx.diagram(null);
      const angle = () => Math.round(ctx.engine.slopeDeg());
      const show = () => {
        // after the test: the slab and the layer it broke on, on the block and in the diagram
        const w = r?.runs;
        if (!a.ran || !w) {
          ctx.diagram([]);
          return;
        }
        ctx.marks([{ depth: w.top, label: `${cap(w.name)} · ${lenM(w.top)} down`, on: true }]);
        ctx.engine.highlight([w.top, w.bottom]);
        ctx.diagram([
          { id: "slab", label: "slab", top: 0, bottom: w.top, on: false },
          { id: "weak", label: "weak layer", top: w.top, bottom: w.bottom, on: true },
        ]);
      };
      const draw = () => {
        if (!alive()) return;
        const right = new Set<Pick>(s.problems);
        const pickMark = (p: Pick): "" | "right" | "wrong" => (!a.ran ? "" : right.has(p) ? "right" : a.picks.has(p) ? "wrong" : "");
        const want = r ? turnOf(r) : null;
        const turnMark = (t: Turn): "" | "right" | "wrong" => (!a.ran ? "" : t === want ? "right" : t === a.turn ? "wrong" : "");
        const can = ready && !running && a.picks.size > 0 && a.turn !== null;
        const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow} · slope ${k + 1} of 3</div>
          <h2>${s.title}</h2>
          <p class="lead">${s.sub}.${r ? ` The snow on it is ${lenM(r.depth)} deep.` : ""}</p>
          <p class="c-fc">The forecast: <b>wind slab</b> on slopes facing ${PROBLEMS[0].where}; <b>persistent slab</b> on ${PROBLEMS[1].where}.</p>
          <div class="c-q2">1. Which problems live here?</div>
          <div class="c-togs">${PICKS.map((p) => tog("data-pick", p.key, p.text, a.picks.has(p.key), pickMark(p.key), a.ran || running)).join("")}</div>
          <div class="c-q2">2. A skier turns on it, pressing on the skis. The weak layer will…</div>
          <div class="c-togs">${TURNS.map((t) => tog("data-turn", t.key, t.text, a.turn === t.key, turnMark(t.key), a.ran || running)).join("")}</div>
          ${a.ran && r ? `<div class="c-result">${problemWords(s, r)}</div><div class="c-result">${turnWords(r, angle())}</div>` : ""}
          <div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button>
            ${!ready && (stage === "failed" || stage === "slow") ? `<p class="c-hint" data-load-note>${stage === "failed" ? `This slope didn't load${why ? ` (${why})` : ""}.` : "This slope is taking a while to load."}</p>` : ""}
          ${a.ran ? `<button type="button" class="c-primary" data-act="next">${k < 2 ? "Next slope" : "The way up"} ›</button>`
              : !ready && (stage === "failed" || stage === "slow") ? `<button type="button" class="c-primary" data-retry>Try again ›</button>`
              : `<button type="button" class="c-primary" data-go ${can ? "" : "disabled"}>${running ? "Watch…" : !ready ? (stage === "run" ? "Running this slope's winter…" : "Reading the slope…") : "Run the test"} ›</button>`}</div>`);
        c.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((b) => b.addEventListener("click", () => {
          const p = b.dataset.pick as Pick;
          if (a.picks.has(p)) a.picks.delete(p);
          else {
            if (p === "neither") a.picks.clear();
            else a.picks.delete("neither");
            a.picks.add(p);
          }
          draw();
        }));
        c.querySelectorAll<HTMLButtonElement>("[data-turn]").forEach((b) => b.addEventListener("click", () => {
          a.turn = b.dataset.turn as Turn;
          draw();
        }));
        c.querySelector("[data-go]")?.addEventListener("click", () => void go());
        c.querySelector("[data-retry]")?.addEventListener("click", () => void load());
      };
      const go = async () => {
        if (running || !r) return;
        running = true;
        draw();
        void ctx.fly(WATCH, 3);
        await ctx.engine.test("skier", 2.4);
        const tick = () => {
          if (!alive()) return;
          const t = ctx.engine.testState();
          if (t && (t.phase === "loading" || t.phase === "cracking")) {
            requestAnimationFrame(tick);
            return;
          }
          running = false;
          a.ran = true;
          show();
          draw();
        };
        requestAnimationFrame(tick);
      };
      let tries = 0;
      const load = async () => {
        const mine = ++tries;
        const live = () => alive() && mine === tries;
        stage = "run";
        why = "";
        draw();
        const slow = setTimeout(() => {
          if (!live() || ready) return;
          stage = "slow";
          draw();
        }, LONG);
        try {
          // the slope's own winter. The engine queues a run asked for while another is going (and says so), so ask
          // once and wait until the block is this slope's before reading it; asking again would restart the run
          if (ctx.engine.made()?.id !== s.made) {
            await ctx.engine.setCase("live-made", 0, { made: s.made });
            if (!live()) return;
            const t0 = performance.now();
            while (ctx.engine.made()?.id !== s.made) {
              if (performance.now() - t0 > 3 * LONG) throw new Error("its winter didn't run");
              await new Promise((res) => setTimeout(res, 250));
              if (!live()) return;
            }
          }
          stage = "read";
          draw();
          ctx.engine.setHour(HOUR);
          void ctx.fly(BACK, 1.2);
          const got = await read(ctx);
          if (!live()) return;
          r = got;
          readings.set(s.key, got);
          ready = true;
          show();
          draw();
        } catch (e) {
          if (!live()) return;
          console.warn(`the final challenge's ${s.key}-facing slope didn't load`, e);
          stage = "failed";
          why = e instanceof Error ? e.message : String(e);
          draw();
        } finally {
          clearTimeout(slow);
        }
      };
      void load();
    },
    leave() {
      gen++;
    },
  };
}

const SIGNS: { key: string; text: string; right: boolean; why: string }[] = [
  { key: "blowing", text: "Snow blowing off the ridge", right: false, why: "Not this morning: the wind dropped overnight. Yesterday it was blowing hard." },
  { key: "drifts", text: "Fresh drifts and pillows", right: true, why: "Yes: yesterday's wind drifted snow onto lee slopes like the east one." },
  { key: "cracks", text: "Shooting cracks", right: true, why: "Yes, on the west side you climbed: a thin slab lies on the facets there, and a skier's weight breaks them and the crack runs." },
  { key: "whumpfs", text: "Whumpfs", right: true, why: "Yes, for the same reason: the facets collapsing under you where the snow on them is thin." },
  { key: "slides", text: "Fresh avalanches", right: false, why: "None on these slopes: each held its own weight. This morning the danger comes from people." },
  { key: "roll", text: "Rollerballs", right: false, why: "No: it stayed below freezing, and the sun didn't wet the snow." },
];
const signsPicked = new Set<string>();
let signsChecked = false;

/** The challenge's ending: what each slope's test found, in a sentence. */
function ending(): string {
  const rs = SLOPES.map((s) => ({ s, r: readings.get(s.key) }));
  if (rs.some((x) => !x.r)) return "";
  const what = (r: Reading) => {
    const t = turnOf(r);
    if (t === "runs") return "a turn set it off";
    if (t === "stays") return "a turn broke the snow, and the crack stayed put";
    return r.runs ? `a turn broke nothing, and it took ${person(r.runs.line)} to set it off` : "nothing a person can do set it off";
  };
  const one = rs.map(({ s, r }) => `on the ${s.key}-facing slope ${what(r!)}`);
  return `<div class="c-remember"><span class="c-k">Three slopes</span><div>The forecast's two problems were in the snow where it put them: the wind slab on the lee slope, the facets under all three. What a person could do was different on each: ${one[0]}; ${one[1]}; ${one[2]}.</div></div>`;
}

export const finalChallenge: Lesson = {
  n: FINAL,
  at: { id: "live-made", hour: HOUR, made: "final-west" },
  steps: [
    {
      rail: "Forecast",
      enter(ctx) {
        // taken again after it was finished: a fresh start
        if (signsChecked) {
          answers.clear();
          signsPicked.clear();
          signsChecked = false;
        }
        ctx.diagram(null);
        void ctx.fly(BACK, 1.4);
        const parts = ctx.engine.made()?.parts ?? [];
        const storms = parts.filter((p) => p.spell.startsWith("windy-") && p.from_h < HOUR);
        const days = storms.length ? Math.floor((HOUR - storms[0].from_h) / 24) : 0;
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Three slopes, one forecast</h2>
          <p class="lead">${cap(WORDS[storms.length] ?? String(storms.length))} storms in ${WORDS[days] ?? days} days, each on a strong west wind; the last one ended last night. This morning you climbed the west side of a ridge. Three slopes drop from its top: one faces west, one south, one east.</p>
          <div class="c-fcast">
            <div class="c-fhead"><b>Practice forecast</b><span class="c-made">Made up</span></div>
            ${PROBLEMS.map((p) => `<div class="c-prob">${rose(p)}<div><b>${p.name}</b><small>${p.how} · ${p.where}</small><p>${p.words(days)}</p></div></div>`).join("")}
            <p class="c-hint" style="margin:6px 0 0">Each rose: the way slopes face round the outside; the outer ring above treeline, then near, then below.</p>
          </div>
          <p>On each slope: which of these problems live there, and what a skier's turn would do. Then the test.</p>
          ${startNav()}`);
      },
    },
    ...SLOPES.map((s, k) => slopeStep(s, k)),
    {
      rail: "Signs",
      enter(ctx) {
        ctx.diagram(null);
        ctx.marks(null);
        ctx.engine.highlight(null);
        void ctx.fly(BACK, 1.2);
        const draw = () => {
          const mark = (x: (typeof SIGNS)[number]): "" | "right" | "wrong" => (!signsChecked ? "" : x.right ? "right" : signsPicked.has(x.key) ? "wrong" : "");
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow} · the way up</div>
            <h2>On the way up</h2>
            <div class="c-q2">3. Climbing the west side this morning, which signs would you expect to have seen?</div>
            <div class="c-togs">${SIGNS.map((x) => tog("data-sign", x.key, x.text, signsPicked.has(x.key), mark(x), signsChecked)).join("")}</div>
            ${signsChecked ? `<ul class="c-whys">${SIGNS.map((x) => `<li class="${x.right ? "right" : ""}"><b>${x.text}.</b> ${x.why}</li>`).join("")}</ul>${ending()}${finishNav(FINAL)}`
              : `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-check ${signsPicked.size ? "" : "disabled"}>Check ›</button></div>`}`);
          c.querySelectorAll<HTMLButtonElement>("[data-sign]").forEach((b) => b.addEventListener("click", () => {
            const key = b.dataset.sign!;
            if (signsPicked.has(key)) signsPicked.delete(key);
            else signsPicked.add(key);
            draw();
          }));
          c.querySelector("[data-check]")?.addEventListener("click", () => {
            signsChecked = true;
            draw();
          });
        };
        draw();
      },
    },
  ],
};
