// Lesson 3, making a weak layer: the weather between two storms decides what the next storm buries. Four made-up
// winters (live/bake_made.py: "week-cold", "week-calm", "week-rain", "week-sun") share a start, a storm and then quiet
// days, and the storm after it; between them lies one week of real weather, the learner's pick from four weather
// cards: cold and clear, clear calm nights, rain then a freeze, or warm sun. They run live with surface hoar grown as
// the teaching rule grows it (the winters carry that setting). The learner says which week leaves the weakest snow,
// runs the weeks one at a time from the same start, compares what each left, watches the next storm bury one, and
// answers one check. Every number in the words is read from the block, and the weeks' weather from made.json; every
// fact is on the claims sheet (course/claims.md) with its source.
import { finishNav } from "./finish";
import type { Lesson, LessonCtx, Mark } from "./course";
import type { CourseLayer, Part } from "./diagram";
import { cmq, lenM, degq, windq, rainq } from "./units";

type Key = "cold" | "calm" | "rain" | "sun";
const KEYS: Key[] = ["cold", "calm", "rain", "sun"];
const WINTER: Record<Key, string> = { cold: "week-cold", calm: "week-calm", rain: "week-rain", sun: "week-sun" };
const TITLE: Record<Key, string> = { cold: "Cold and clear", calm: "Clear, calm nights", rain: "Rain, then a freeze", sun: "Warm and sunny" };

const BASE = { yaw: 18, pitch: 6, dist: 3.6 };
const NEAR = { yaw: 12, pitch: 8, dist: 2.3 }; // close to the block's face: its layers, and the surface the week works on
const BURY = { yaw: 14, pitch: 8, dist: 2.8 }; // a little back, for the storm's new snow on top
const NOON = 12; // the winters' hours start at local midnight: the lesson stops at noon, in daylight
const SECONDS = 5; // a week runs on in about this long, whatever its length
const STORM_PER_SECOND = 30;

// the weather cards' pictures
const ICON: Record<Key, string> = {
  cold: `<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="13" cy="13" r="5.5" fill="#e3edf8"/><g stroke="#e3edf8" stroke-width="1.7" stroke-linecap="round"><path d="M13 2.5v3M13 20.5v3M2.5 13h3M20.5 13h3M5.6 5.6l2.1 2.1M18.3 18.3l2.1 2.1M5.6 20.4l2.1-2.1M18.3 7.7l2.1-2.1"/></g><g stroke="#8fc1ff" stroke-width="1.7" stroke-linecap="round"><path d="M27 19.5v13M21.4 22.75l11.2 6.5M21.4 29.25l11.2-6.5"/></g></svg>`,
  calm: `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M21 5.5A12.5 12.5 0 1 0 30.5 25 10 10 0 0 1 21 5.5z" fill="#e3edf8"/><g fill="#ffe2a6"><circle cx="7" cy="8" r="1.4"/><circle cx="30" cy="7" r="1.2"/><circle cx="31.5" cy="15" r="0.9"/></g></svg>`,
  rain: `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M9.5 21a6 6 0 0 1 .3-12A8.5 8.5 0 0 1 26 9.6 5.7 5.7 0 0 1 26.5 21z" fill="#b9c8d7"/><g stroke="#8fc1ff" stroke-width="1.9" stroke-linecap="round"><path d="M11 25l-2 5M18 25l-2 5M25 25l-2 5"/></g></svg>`,
  sun: `<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="7.5" fill="#ffd27a"/><g stroke="#ffd27a" stroke-width="2" stroke-linecap="round"><path d="M18 2.5v4M18 29.5v4M2.5 18h4M29.5 18h4M7 7l2.8 2.8M26.2 26.2 29 29M7 29l2.8-2.8M26.2 9.8 29 7"/></g></svg>`,
};

interface Span {
  cm: number;
  top: number; // m below the surface
  bottom: number;
}

/** What the block holds at an hour, as the lesson talks about it. */
interface Got {
  depthCm: number;
  hoarMm: number; // surface hoar on the surface: its crystals' size (mm), 0 if none
  hoarBuried: Span | null; // surface hoar under snow
  facets: Span[]; // each run of facets, from the top
  facetsCm: number;
  crust: (Span & { name: string }) | null; // the crust nearest the surface
  wet: Span | null; // the wet snow, all of it
}

/** A week once run: what it left at its last noon (and the hoar at each noon), and the block after the next storm. */
interface Tried {
  end: Got;
  nightly: number[];
  after: Got;
  newCm: number;
}

const tried = new Map<Key, Tried>(); // kept while the page is open, for the comparison
let current: Key | null = null; // the week whose winter is on the block
let gen = 0; // bumped as a step is left, so a week still running stops changing the card

const fmt = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const cm = (m: number) => Math.round(m * 100);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const an = (s: string) => (/^[aeiou]/i.test(s) ? `An ${s}` : `A ${s}`);

/** The lesson's hours in a week's winter: the start (the last noon before the week), the week's last noon, and the
 * noon after the storm that follows it. */
function hoursOf(ctx: LessonCtx, key: Key) {
  const w = ctx.engine.made(WINTER[key]);
  if (!w?.week) return null;
  const wk = w.week;
  const storm = w.parts.find((p) => p.from_h === wk.to_h);
  return {
    start: wk.from_h - 24 + NOON,
    from: wk.from_h,
    to: wk.to_h,
    end: wk.to_h - 24 + NOON,
    after: (storm?.to_h ?? wk.to_h) + NOON,
    days: Math.round((wk.to_h - wk.from_h) / 24),
    spells: w.parts.filter((p) => wk.spells.includes(p.spell)),
  };
}

/** The week's weather in a line, from its spells' numbers (made.json). */
function factLine(ctx: LessonCtx, key: Key): string {
  const h = hoursOf(ctx, key);
  if (!h || !h.spells.length) return "";
  const ps = h.spells;
  const tmin = Math.min(...ps.map((p) => p.t_min_c));
  const tmax = Math.max(...ps.map((p) => p.t_max_c));
  const rain = ps.reduce((a, p) => a + p.rain_kg_m2, 0);
  const wind = Math.max(...ps.map((p) => p.wind_max_m_s));
  if (key === "cold") return `${h.days} days of clear skies, the air ${degq(tmin)} to ${degq(tmax)}`;
  if (key === "calm") return `${h.days} clear days and nights, the wind never above ${windq(Math.ceil(wind))}`;
  if (key === "rain") return `${rainq(rain)} of rain in a day, then a clear day down to ${degq(tmin)}`;
  return `${h.days} days of sunshine, the air up to ${degq(tmax)}`;
}

/** The block at an hour, as the lesson talks about it. */
function got(ctx: LessonCtx, h: number): Got {
  const L = ctx.engine.layers(h).filter((l) => l.kind !== 6);
  const span = (ls: CourseLayer[]): Span | null =>
    ls.length ? { cm: ls.reduce((a, l) => a + (l.bottom - l.top), 0) * 100, top: ls[0].top, bottom: ls[ls.length - 1].bottom } : null;
  const runs = (kind: number): Span[] => {
    const out: Span[] = [];
    let run: CourseLayer[] = [];
    for (const l of [...L, null]) {
      if (l && l.kind === kind) run.push(l);
      else if (run.length) {
        out.push(span(run)!);
        run = [];
      }
    }
    return out;
  };
  // the model's surface hoar: its mass over crystal size is column.PARAMS hoar_size_rho (kg/m3)
  const rhoSize = ctx.engine.param("hoar_size_rho");
  const top = L[0];
  const crusts = runs(5);
  const crustTop = crusts.length ? L.find((l) => l.kind === 5)! : null;
  const facets = runs(3);
  return {
    depthCm: (L.length ? L[L.length - 1].bottom : 0) * 100,
    hoarMm: top && top.kind === 7 && rhoSize > 0 ? (top.ice / rhoSize) * 1000 : 0,
    hoarBuried: span(L.filter((l, i) => l.kind === 7 && i > 0)),
    facets,
    facetsCm: facets.reduce((a, f) => a + f.cm, 0),
    crust: crustTop ? { ...crusts[0], name: ctx.engine.kindName(5, crustTop.cause) } : null,
    wet: span(L.filter((l) => l.kind === 4)),
  };
}

/** The new snow on top at hour h: the layers laid since `since` (new, settled or wind-packed), from the surface down. */
function newSnowCm(ctx: LessonCtx, h: number, since: number): number {
  let d = 0;
  for (const l of ctx.engine.layers(h)) {
    if (l.kind > 2 || h - l.age < since - 0.5) break;
    d += l.bottom - l.top;
  }
  return d * 100;
}

/** The week's own mark on the block: facets in the cold, hoar on calm nights, a crust from rain or sun. */
const mainOf = (key: Key | null) => (key === "cold" ? "facets" : key === "calm" ? "hoar" : key ? "crust" : "");

/** The block's surface and what the week made, marked on its edge and bracketed in the diagram; the week's own thing
 * outlined. */
function show(ctx: LessonCtx, key: Key | null) {
  const h = Math.floor(ctx.engine.hour());
  const g = got(ctx, h);
  const main = mainOf(key);
  const parts: Part[] = [];
  const marks: Mark[] = [];
  if (g.hoarMm > 0.05) {
    parts.push({ id: "hoar", label: "surface hoar", top: 0, bottom: 0.003, on: main === "hoar" });
    marks.push({ depth: 0, label: `Surface hoar · ${fmt(g.hoarMm)} mm`, on: main === "hoar" });
  }
  if (g.hoarBuried) {
    parts.push({ id: "hoar", label: "surface hoar", top: g.hoarBuried.top, bottom: g.hoarBuried.bottom, on: main === "hoar" });
    marks.push({ depth: g.hoarBuried.top, label: "Surface hoar, buried", on: main === "hoar" });
  }
  g.facets.forEach((f, i) => {
    const on = main === "facets" && i === 0;
    parts.push({ id: `facets${i}`, label: "facets", top: f.top, bottom: f.bottom, on });
    marks.push({ depth: (f.top + f.bottom) / 2, label: `Facets · ${cmq(f.cm)}`, on });
  });
  if (g.crust) {
    const on = main === "crust";
    parts.push({ id: "crust", label: "crust", top: g.crust.top, bottom: g.crust.bottom, on });
    marks.push({ depth: (g.crust.top + g.crust.bottom) / 2, label: `${cap(g.crust.name)} · ${cmq(g.crust.cm)}`, on });
  }
  const hs = key ? hoursOf(ctx, key) : hoursOf(ctx, "cold");
  const sub = !hs || h < hs.from ? "Before the week" : h < hs.to ? `Day ${Math.floor((h - hs.from) / 24) + 1} of ${hs.days}` : h < hs.after - NOON ? "The next storm" : "After the next storm";
  ctx.diagram(parts, "The same snow, as a diagram", `${sub} · each layer by depth below the surface`);
  ctx.marks(marks);
  const on = parts.find((p) => p.on);
  ctx.engine.highlight(on ? [on.top, Math.max(on.bottom, on.top + 0.01)] : null);
}

/** What a week left, in words, from what it measured. */
function leftWords(key: Key, t: Tried): string {
  const g = t.end;
  const f0 = g.facets[0];
  const toGround = !!f0 && g.depthCm / 100 - g.facets[g.facets.length - 1].bottom < 0.02;
  if (key === "cold") {
    if (!g.facetsCm) return "<b>No facets yet.</b> The snow is still settled snow.";
    return `<b>Facets.</b> ${cmq(g.facetsCm)} of the ${cmq(g.depthCm)} of snow has turned to facets${toGround && f0.top > 0.01 ? `, from the ground up to ${lenM(f0.top)} below the surface` : ""}: sugary, angular grains that bond poorly. In thin snow the cold surface lies close to the warmer ground, and water vapour moving from warm to cold rebuilds the grains with square edges.`;
  }
  if (key === "calm") {
    const grew = t.nightly.filter((v) => v > 0.05);
    let s = g.hoarMm > 0.05
      ? `<b>Surface hoar.</b> Feathers of frost grew on the surface, a little more each clear, calm night: ${grew.map((v) => fmt(v)).join(", ")} mm long by each noon. They lie loose on the snow, fragile.`
      : "<b>No surface hoar on the surface now.</b>";
    if (g.facetsCm) s += ` At the bottom, the same clear cold has started facets too: ${cmq(g.facetsCm)}.`;
    return s;
  }
  if (!g.crust) return "<b>No crust.</b>";
  const c = g.crust;
  if (key === "rain") {
    return `<b>${an(c.name)}.</b> The rain soaked the snow, and the freeze turned its top ${cmq(c.cm)} into a hard crust${g.wet ? `, over ${cmq(g.wet.cm)} of snow that's still wet` : ""}.`;
  }
  const wetTop = !!g.wet && g.wet.top < 0.005;
  return `<b>${an(c.name)}.</b> Each day the sun melted the surface, and each clear night froze it again: ${cmq(c.cm)} of crust has built up${wetTop ? ", and at noon the sun is melting its top again" : ""}.`;
}

/** Whether what a week left is a weak layer, in a few words. */
function verdict(key: Key, t: Tried): { weak: boolean; words: string } {
  const g = t.end;
  if (key === "cold" && g.facetsCm) return { weak: true, words: `facets, ${cmq(g.facetsCm)}` };
  if (key === "calm" && g.hoarMm > 0.05) return { weak: true, words: `surface hoar, ${fmt(g.hoarMm)} mm` };
  if (g.crust) return { weak: false, words: `${g.crust.name}, ${cmq(g.crust.cm)}` };
  return { weak: false, words: "settled snow" };
}

/** The block after the next storm, in words: where the week's surface went, and the new snow on it (all the snow
 * above it now). */
function buriedWords(key: Key, t: Tried): string {
  const a = t.after;
  if (key === "cold") {
    return a.facets.length ? `The storm buried the facets under ${lenM(a.facets[0].top)} of new snow: a slab on a buried weak layer.` : `The storm laid ${cmq(t.newCm)} of new snow.`;
  }
  if (key === "calm") {
    return a.hoarBuried
      ? `The storm began calm, so it buried the surface hoar whole, under ${lenM(a.hoarBuried.top)} of new snow: a thin, fragile weak layer under a slab.`
      : `The storm laid ${cmq(t.newCm)} of new snow, but its wind broke the surface hoar first.`;
  }
  if (!a.crust) return `The storm laid ${cmq(t.newCm)} of new snow.`;
  const near = a.facets.find((f) => Math.abs(f.top - a.crust!.bottom) < 0.01 || Math.abs(f.bottom - a.crust!.top) < 0.01);
  return `The storm buried the ${a.crust.name} under ${lenM(a.crust.top)} of new snow: a hard, slick surface under the slab.${near ? ` And right ${near.top >= a.crust.bottom - 0.01 ? "under" : "over"} the crust, ${cmq(near.cm)} of facets have grown: weak, angular grains against a hard, sliding surface.` : ""}`;
}

function measure(ctx: LessonCtx, key: Key): Tried | null {
  const h = hoursOf(ctx, key);
  if (!h) return null;
  const nightly: number[] = [];
  for (let d = 0; d < h.days; d++) nightly.push(got(ctx, h.from + d * 24 + NOON).hoarMm);
  const after = Math.min(ctx.engine.hours() - 1, h.after);
  return { end: got(ctx, h.end), nightly, after: got(ctx, after), newCm: newSnowCm(ctx, after, h.to) };
}

const nav = (next = "Next", disabled = false) =>
  `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-act="next" ${disabled ? "disabled" : ""}>${next} ›</button></div>`;

/** Put a week's winter on the block (it runs on the GPU if it isn't already) at an hour. */
async function useWeek(ctx: LessonCtx, key: Key, hour: (h: NonNullable<ReturnType<typeof hoursOf>>) => number): Promise<boolean> {
  const h = hoursOf(ctx, key);
  if (!h) return false;
  ctx.stop();
  const ok = await ctx.engine.setCase("live-made", hour(h), { made: WINTER[key] });
  if (ok) current = key;
  return ok;
}

export const lesson3: Lesson = {
  n: 3,
  // every week's winter starts the same: this one opens the lesson at its start
  at: { id: "live-made", hour: 108, made: "week-cold" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        const h = hoursOf(ctx, current ?? "cold");
        if (h) ctx.engine.setHour(h.start);
        void ctx.fly(NEAR, 1.4);
        show(ctx, null);
        ctx.marks([{ depth: 0, label: "The surface", on: true }]);
        const g = got(ctx, Math.floor(ctx.engine.hour()));
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Making a weak layer</h2>
          <p class="lead">A storm and a few quiet days have left ${cmq(g.depthCm)} of snow on this slope. The next storm is days away.</p>
          <p>The weak layers that last for weeks don't come with the storms. They form in the weather between them, on and in the snow the last storm left. Then the next storm buries them.</p>
          <p>You'll pick the weather for the days between, and watch what it does.</p>
          <div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-act="next">Next ›</button></div>`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        const h = hoursOf(ctx, current ?? "cold");
        if (h) ctx.engine.setHour(h.start);
        show(ctx, null);
        const why: Record<Key, string> = {
          cold: "Facets grow: the cold sky against the warmer ground turns the snow's grains sugary and angular.",
          calm: "Surface hoar grows: feathers of frost on the snow, on clear, calm nights.",
          rain: "A crust: hard, not weak, though snow can slide on it later and facets can grow beside it.",
          sun: "A crust again, from the sun: hard, not weak, though facets can grow beside it.",
        };
        const right = new Set<Key>(["cold", "calm"]);
        const draw = (picked: Key | null) => {
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Before you try</h2>
            <div class="c-q">Which weather leaves the weakest snow for the next storm to bury?</div>
            <div class="c-choices">${KEYS.map((k, i) => {
              const cls = picked === null ? "" : right.has(k) ? "right" : k === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && right.has(k) ? "✓" : "ABCD"[i];
              return `<button type="button" class="c-choice ${cls}" data-k="${k}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span><span class="c-ico">${ICON[k]}</span>${TITLE[k]}${picked === null ? "" : `<small>${why[k]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? "" : `<div class="c-feedback">${right.has(picked) ? "<b>Yes: A and B both do.</b>" : "<b>It's A and B.</b>"} Cold, clear days grow facets; clear, calm nights grow surface hoar. Rain and sun make crusts, which are hard. Run the weeks and see.</div>`}
            ${nav("Pick the weather", picked === null)}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(b.dataset.k as Key)));
        };
        draw(null);
      },
    },
    {
      rail: "The weather",
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        void ctx.fly(NEAR, 1.0);
        let running: Key | null = null;
        let shown: Key | null = null; // the week whose result is on the card
        const draw = () => {
          if (!alive()) return;
          if (running || shown) {
            const k = (running ?? shown)!;
            const h = hoursOf(ctx, k)!;
            const t = tried.get(k);
            const now = ctx.engine.hour();
            const day = Math.min(h.days, Math.max(1, Math.floor((now - h.from) / 24) + 1));
            const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
              <div class="c-wk-head">${ICON[k]}<div><b>${TITLE[k]}</b><small>${factLine(ctx, k)}</small></div></div>
              ${running ? `<p class="lead" data-day>${now < h.from ? "Starting from the same snow…" : `Day <b>${day}</b> of ${h.days}`}</p><p class="c-hint">Watch the surface, and the diagram.</p>` : ""}
              ${!running && t ? `<div class="c-result">${leftWords(k, t)}</div><p>${verdict(k, t).weak ? "A <b>weak layer</b>, waiting for the next storm to bury it." : "A crust is hard, not weak. But snow can slide on it, and facets often grow above or below it."}</p>` : ""}
              ${running ? "" : `<div class="c-nav"><button type="button" class="c-link" data-rewind>‹ Rewind, try another</button><button type="button" class="c-primary" data-act="next" ${tried.size >= 2 ? "" : "disabled"}>Next ›</button></div>
              ${tried.size < 2 ? `<p class="c-hint" style="margin:8px 0 0">Try at least two weeks.</p>` : ""}`}`);
            c.querySelector("[data-rewind]")?.addEventListener("click", () => {
              shown = null;
              const hh = hoursOf(ctx, current ?? k);
              if (hh) ctx.engine.setHour(hh.start);
              show(ctx, null);
              draw();
            });
            return;
          }
          const g = got(ctx, Math.floor(ctx.engine.hour()));
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Pick the weather</h2>
            <p class="lead">${cmq(g.depthCm)} of snow, and days before the next storm. Pick the weather in between:</p>
            <div class="c-weeks">${KEYS.map((k) => {
              const t = tried.get(k);
              return `<button type="button" class="c-week${t ? " tried" : ""}" data-week="${k}">${ICON[k]}<b>${TITLE[k]}</b><small>${factLine(ctx, k)}</small>${t ? `<span class="c-got"${verdict(k, t).weak ? "" : ' style="color:#cfe0f0"'}>✓ ${cap(verdict(k, t).words)}</span>` : ""}</button>`;
            }).join("")}</div>
            <p class="c-hint">Each one starts from the same snow.${tried.size < 2 ? " Try at least two." : ""}</p>
            ${nav("Next", tried.size < 2)}`);
          c.querySelectorAll<HTMLButtonElement>("[data-week]").forEach((b) => b.addEventListener("click", () => void run(b.dataset.week as Key)));
        };
        const run = async (k: Key) => {
          if (running) return;
          running = k;
          shown = null;
          draw();
          const ok = await useWeek(ctx, k, (h) => h.start);
          if (!alive()) return;
          const h = hoursOf(ctx, k);
          if (!ok || !h) {
            running = null;
            draw();
            return;
          }
          show(ctx, k);
          const per = Math.max(14, (h.end - h.start) / SECONDS);
          const done = await ctx.play(h.end, per, () => {
            show(ctx, k);
            const el = document.querySelector("#course [data-day]");
            const now = ctx.engine.hour();
            if (el) el.innerHTML = now < h.from ? "Starting from the same snow…" : `Day <b>${Math.min(h.days, Math.floor((now - h.from) / 24) + 1)}</b> of ${h.days}`;
          });
          if (!alive()) return;
          running = null;
          if (done) {
            const t = measure(ctx, k);
            if (t) tried.set(k, t);
            shown = k;
          }
          show(ctx, done ? k : null);
          draw();
        };
        // back on this step after the comparison: start afresh from the same snow
        const h = hoursOf(ctx, current ?? "cold");
        if (h) ctx.engine.setHour(h.start);
        show(ctx, null);
        draw();
      },
      leave() {
        gen++;
      },
    },
    {
      rail: "Buried",
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        void ctx.fly(BURY, 1.2);
        let busy = false;
        const draw = (k: Key | null, done: boolean) => {
          if (!alive()) return;
          const t = k ? tried.get(k) : null;
          const rows = KEYS.filter((x) => tried.has(x)).map((x) => {
            const v = verdict(x, tried.get(x)!);
            return `<tr style="border-top:1px solid rgba(255,255,255,.08)"><td style="padding:7px 6px 7px 0"><span class="c-ico">${ICON[x]}</span><b style="font-weight:640">${TITLE[x]}</b>
              <div style="margin:2px 0 0 24px;color:${v.weak ? "#ffe2a6" : "#cfe0f0"}">${cap(v.words)} · <span style="color:${v.weak ? "#ffd27a" : "#9fb3c8"}">${v.weak ? "a weak layer" : "hard, and slick"}</span></div></td>
              <td style="padding:7px 0 7px 4px;text-align:right;white-space:nowrap;vertical-align:top">${x === k ? "<small style='color:#8fc1ff'>buried now</small>" : `<button type="button" class="c-link" style="padding:0" data-bury="${x}" ${busy ? "disabled" : ""}>Bury it ›</button>`}</td></tr>`;
          }).join("");
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>The next storm</h2>
            ${t && k ? `<p class="lead">${done ? buriedWords(k, t) : `Burying the week of <b>${TITLE[k].toLowerCase()}</b>…`}</p>` : `<p class="lead">${done ? "Try a week first." : "The next storm is coming…"}</p>`}
            <table style="width:100%;border-collapse:collapse;font-size:13.4px;margin:4px 0 10px"><tbody>${rows}</tbody></table>
            <div class="c-remember"><span class="c-k">Remember</span><div>Weak layers form between storms: facets in cold, clear spells, surface hoar on clear, calm nights. Rain and sun make crusts: hard, but slick, and facets often grow beside them.</div></div>
            ${nav("Next", !done)}`);
          c.querySelectorAll<HTMLButtonElement>("[data-bury]").forEach((b) => b.addEventListener("click", () => void bury(b.dataset.bury as Key)));
        };
        const bury = async (k: Key) => {
          if (busy) return;
          busy = true;
          draw(k, false);
          const ok = current === k ? (() => {
            const h = hoursOf(ctx, k);
            if (h) ctx.engine.setHour(h.end);
            return true;
          })() : await useWeek(ctx, k, (h) => h.end);
          if (!alive()) return;
          const h = hoursOf(ctx, k);
          if (!ok || !h) {
            busy = false;
            draw(null, true);
            return;
          }
          show(ctx, k);
          const done = await ctx.play(Math.min(ctx.engine.hours() - 1, h.after), STORM_PER_SECOND, () => show(ctx, k));
          if (!alive()) return;
          busy = false;
          show(ctx, k);
          draw(k, done);
        };
        // the week last run, or any tried; none (the lesson resumed here): the calm nights, run unseen first
        const k = current && tried.has(current) ? current : (KEYS.find((x) => tried.has(x)) ?? null);
        if (k) void bury(k);
        else {
          draw(null, false);
          void useWeek(ctx, "calm", (h) => h.end).then((ok) => {
            if (!ok || !alive()) return;
            const t = measure(ctx, "calm");
            if (t) tried.set("calm", t);
            void bury("calm");
          });
        }
      },
      leave() {
        gen++;
      },
    },
    {
      rail: "Check",
      enter(ctx) {
        void ctx.fly(BASE, 1.2);
        const choices: [string, string][] = [
          ["Clear, calm, cold nights", "A clear sky cools the snow's surface, and frost grows on it from still, moist air, like frost on a windshield."],
          ["Windy nights", "Wind breaks the fragile feathers, before snow can bury them."],
          ["Warm, sunny afternoons", "The sun melts it away."],
        ];
        const right = 0;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">Lesson 3 · Check</div>
            <h2>One question</h2>
            <div class="c-q">Surface hoar grows on…</div>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button></div>` : `
            <div class="c-feedback">${picked === right ? "<b>Yes.</b>" : "<b>It's A.</b>"} And wind, rain or sun can destroy it before a storm buries it, so it lies in some places and not others.</div>
            <div class="c-field"><span class="c-k">In the field</span>Notice the weather between storms. Long cold, clear spells and clear, calm nights make the weak layers of next week's avalanches.</div>
            ${finishNav(3)}`}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
  ],
};
