// Lesson 4, burying it: a weak layer becomes a problem once a slab sits on it, and buried facets stay weak for weeks
// while the new snow above them bonds within days. The block is the made-up winter "Buried facets"
// (live/bake_made.py): lesson 1's winter, in which a cold, clear spell faceted a dusting of snow on a rain crust and two
// storms buried it, run on for ten more days of mild, cloudy weather with flurries. The learner predicts how strong the
// facets will be ten days on, watches the storms bury them, then runs the days on while a chart follows the new snow's
// strength and the facets', each against the pull of the snow above it: the model's own index, read at each noon from
// the load test on the GPU. Every number in the words is read from the block; every fact is on the claims sheet
// (course/claims.md).
import { finishNav } from "./finish";
import type { Lesson, LessonCtx, Mark } from "./course";
import type { CourseLayer, Part } from "./diagram";
import { lesson1 } from "./lesson1";
import { cmq } from "./units";

const NEAR = { yaw: 12, pitch: 8, dist: 2.3 };
const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const NOON = 12; // the winters' hours start at local midnight: the lesson stops at noon, in daylight
const DAYS = 10; // noons after the storms the chart follows (in this thin snowpack the newest snow starts to facet itself a day later)
const STORM_PER_SECOND = 30;
const RUN_SECONDS = 6; // the ten days run on in about this long
const NEW_COLOUR = "#8fc1ff";
const FACET_COLOUR = "#e07b39"; // the diagram's facets (labels.ts)

export interface Hours {
  start: number; // the cold spell's last noon, before the storms
  stormFrom: number; // the storms' hours (one storm after another)
  stormTo: number;
  storms: number;
  after: number; // the first noon after the storms: day 1
  noons: number[]; // day 1 to day DAYS
}

interface Span {
  top: number; // m below the surface
  bottom: number;
  cm: number;
}

interface Reading {
  day: number;
  h: number;
  storm: number | null; // the new snow's weakest layer: its strength against the pull of the snow above it
  facets: number | null; // the buried facets' weakest layer
}

let readings: Reading[] = []; // the ten days, once measured
let gen = 0; // bumped as a step is left, so a run still going stops changing the card

const fmt = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const idx = (v: number | null) => (v === null ? "–" : fmt(v, v < 10 ? 1 : 0));
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const num = (n: number) => WORDS[n] ?? String(n);

export function hoursOf(ctx: LessonCtx): Hours | null {
  const w = ctx.engine.made();
  if (!w?.week) return null;
  let i = w.parts.findIndex((p) => p.from_h === w.week!.to_h && p.kind === "storm");
  if (i < 0) return null;
  const stormFrom = w.parts[i].from_h;
  let stormTo = w.parts[i].to_h;
  let storms = 1;
  while (w.parts[i + 1]?.kind === "storm" && w.parts[i + 1].from_h === stormTo) {
    i++;
    storms++;
    stormTo = w.parts[i].to_h;
  }
  const after = stormTo + NOON;
  const last = ctx.engine.hours() - 1;
  const noons = Array.from({ length: DAYS }, (_, d) => after + 24 * d).filter((h) => h <= last);
  return { start: w.week.to_h - 24 + NOON, stormFrom, stormTo, storms, after, noons };
}

const spanOf = (ls: CourseLayer[]): Span | null =>
  ls.length ? { top: ls[0].top, bottom: ls[ls.length - 1].bottom, cm: ls.reduce((a, l) => a + (l.bottom - l.top), 0) * 100 } : null;

/** The block at hour h as the lesson talks about it: the new snow (what fell in the storms' hours: its age tells when),
 * the facets (the first run of faceted snow under it that was there before the storms) and what they lie on. */
export function where(ctx: LessonCtx, hs: Hours, h: number) {
  const L = ctx.engine.layers(h).filter((l) => l.kind !== 6);
  const born = (l: CourseLayer) => h - l.age;
  const fresh = L.filter((l) => born(l) >= hs.stormFrom - 0.5 && born(l) < hs.stormTo + 0.5);
  const i0 = L.findIndex((l) => l.kind === 3 && born(l) < hs.stormFrom - 0.5);
  let i1 = i0;
  while (i0 >= 0 && i1 + 1 < L.length && L[i1 + 1].kind === 3) i1++;
  const facets = i0 >= 0 ? L.slice(i0, i1 + 1) : [];
  const under = i0 >= 0 ? L[i1 + 1] : undefined;
  const since = L.filter((l) => l.kind <= 2 && born(l) >= hs.stormTo + 0.5);
  return {
    fresh: spanOf(fresh),
    facets: spanOf(facets),
    facetIds: new Set(facets.map((l) => l.i)),
    bed: under ? ctx.engine.kindName(under.kind, under.cause) : "",
    sinceCm: since.reduce((a, l) => a + (l.bottom - l.top), 0) * 100,
    depthCm: (L.length ? L[L.length - 1].bottom : 0) * 100,
  };
}

/** The new snow's and the facets' strength against the pull of the snow above them at hour h, from the GPU load test:
 * the weakest rated layer of each. */
async function reading(ctx: LessonCtx, hs: Hours, h: number, day: number): Promise<Reading> {
  const L = ctx.engine.layers(h);
  const R = await ctx.engine.rate(h);
  const w = where(ctx, hs, h);
  let storm = Infinity;
  let facets = Infinity;
  L.forEach((l, i) => {
    const r = R[i];
    if (!r || !r.rated || Math.abs(r.top - l.top) > 0.002) return;
    const born = h - l.age;
    if (born >= hs.stormFrom - 0.5 && born < hs.stormTo + 0.5) storm = Math.min(storm, r.natural);
    if (w.facetIds.has(l.i)) facets = Math.min(facets, r.natural);
  });
  return { day, h, storm: Number.isFinite(storm) ? storm : null, facets: Number.isFinite(facets) ? facets : null };
}

/** The new snow and the facets, marked on the block and bracketed in the diagram; the facets outlined. */
function show(ctx: LessonCtx, hs: Hours, h: number) {
  const w = where(ctx, hs, Math.floor(h));
  const parts: Part[] = [];
  const marks: Mark[] = [];
  if (w.fresh) {
    parts.push({ id: "new", label: "storm snow", top: w.fresh.top, bottom: w.fresh.bottom, on: false });
    marks.push({ depth: (w.fresh.top + w.fresh.bottom) / 2, label: `The storms' snow · ${cmq(w.fresh.cm)}`, on: false });
  }
  if (w.facets) {
    parts.push({ id: "facets", label: "facets", top: w.facets.top, bottom: w.facets.bottom, on: true });
    marks.push({ depth: (w.facets.top + w.facets.bottom) / 2, label: `Facets · ${cmq(w.facets.cm)}`, on: true });
  }
  const sub = h < hs.stormFrom ? "Before the storms" : h < hs.after - NOON ? "The storms" : `Day ${Math.floor((h - hs.after + NOON) / 24) + 1} after the storms`;
  ctx.diagram(parts, "The same snow, as a diagram", `${sub} · each layer by depth below the surface`);
  ctx.marks(marks);
  ctx.engine.highlight(w.facets ? [w.facets.top, Math.max(w.facets.bottom, w.facets.top + 0.01)] : null);
}

/** The chart: each one's strength against the pull of the snow above it, day by day, as far as `upTo`; a line at 1. */
function chart(rs: Reading[], upTo: number, mark: number | null): string {
  const W = 352;
  const H = 168;
  const x0 = 30;
  const x1 = W - 92;
  const y0 = 10;
  const y1 = H - 24;
  const top = Math.max(4, ...rs.map((r) => Math.max(r.storm ?? 0, r.facets ?? 0)));
  const ymax = Math.ceil((top * 1.08) / 2) * 2;
  const n = Math.max(2, rs.length);
  const X = (d: number) => x0 + ((d - 1) / (n - 1)) * (x1 - x0);
  const Y = (v: number) => y1 - (Math.min(v, ymax) / ymax) * (y1 - y0);
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="The storm snow's strength and the facets', day by day" style="display:block;max-width:100%;overflow:visible">`;
  const step = ymax > 12 ? 4 : 2;
  for (let v = 0; v <= ymax; v += step) s += `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(255,255,255,.07)"/><text x="${x0 - 6}" y="${Y(v) + 3.5}" font-size="10" fill="#8a9cb0" text-anchor="end">${v}</text>`;
  s += `<line x1="${x0}" x2="${x1}" y1="${Y(1)}" y2="${Y(1)}" stroke="#ffd27a" stroke-dasharray="4 3" stroke-width="1.2"/><text x="${x1 + 4}" y="${Y(1) + 3.5}" font-size="10.5" fill="#ffd27a">1: breaks</text>`;
  for (const d of [1, Math.round((n + 1) / 2), n]) s += `<text x="${X(d)}" y="${H - 8}" font-size="10" fill="#8a9cb0" text-anchor="middle">day ${d}</text>`;
  if (mark !== null) s += `<line x1="${X(mark)}" x2="${X(mark)}" y1="${y0}" y2="${y1}" stroke="rgba(255,255,255,.35)"/>`;
  const shown = rs.filter((r) => r.day <= upTo);
  const line = (k: "storm" | "facets", c: string, name: string) => {
    const pts = shown.filter((r) => r[k] !== null);
    if (!pts.length) return "";
    const last = pts[pts.length - 1];
    return `<polyline points="${pts.map((r) => `${X(r.day).toFixed(1)},${Y(r[k]!).toFixed(1)}`).join(" ")}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/>` +
      pts.map((r) => `<circle cx="${X(r.day).toFixed(1)}" cy="${Y(r[k]!).toFixed(1)}" r="2.3" fill="${c}"/>`).join("") +
      `<text x="${X(last.day) + 7}" y="${Y(last[k]!) + 4}" font-size="11.5" font-weight="650" fill="${c}">${name} ${idx(last[k])}</text>`;
  };
  s += line("facets", FACET_COLOUR, "facets") + line("storm", NEW_COLOUR, "storm snow");
  return s + `</svg>`;
}

/** What the ten days showed, in words, from the readings. */
function resultWords(rs: Reading[], sinceCm: number): string {
  const first = rs[0];
  const last = rs[rs.length - 1];
  if (!first || !last || first.storm === null || last.storm === null || first.facets === null || last.facets === null) return "";
  const passed = rs.find((r) => r.storm !== null && r.facets !== null && r.storm > r.facets);
  const startWeaker = first.storm < first.facets;
  const mid = rs[Math.floor((rs.length - 1) / 2)];
  const early = mid.storm !== null && mid.storm - first.storm > last.storm - mid.storm;
  let s = `The storm snow went from <b>${idx(first.storm)}</b> to <b>${idx(last.storm)}</b>${startWeaker && passed ? `: weaker than the facets on day 1, stronger from day ${passed.day} on` : ""}, as its grains bonded${early ? ", most of it in the first days" : ""}.`;
  s += ` The facets went from <b>${idx(first.facets)}</b> to <b>${idx(last.facets)}</b>${last.facets <= first.facets ? ": no stronger" : ": hardly stronger"}${sinceCm >= 1 ? `, with ${cmq(sinceCm)} more snow on top from the flurries` : ""}.`;
  return s;
}

const nav = (next = "Next", disabled = false) =>
  `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-act="next" ${disabled ? "disabled" : ""}>${next} ›</button></div>`;

export const lesson4: Lesson = {
  n: 4,
  // the cold spell's last noon, before the storms
  at: { id: "live-made", hour: 396, made: "buried" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        const hs = hoursOf(ctx);
        if (!hs) return;
        ctx.engine.setHour(hs.start);
        void ctx.fly(NEAR, 1.4);
        show(ctx, hs, hs.start);
        const w = where(ctx, hs, hs.start);
        const before = Math.round((lesson1.at.hour - hs.start) / 24);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Burying it</h2>
          <p class="lead">This is lesson 1's block, ${num(before)} days before you saw it. A cold, clear spell has turned the snow on its surface into facets: ${cmq(w.facets?.cm ?? 0)} of them${w.bed.includes("crust") ? ", on a crust" : ""}.</p>
          <p>A weak layer on the surface has no slab on it yet. It becomes a problem once snow buries it under one. ${hs.storms === 2 ? "Two storms are" : "A storm is"} on the way. Then the question is how long the facets stay weak.</p>
          <div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-act="next">Next ›</button></div>`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        const hs = hoursOf(ctx);
        if (hs) {
          ctx.engine.setHour(hs.start);
          show(ctx, hs, hs.start);
        }
        const choices: [string, string][] = [
          ["Much stronger: snow gets stronger as it ages", "New snow does: watch it. But facets bond poorly, and time alone does little for them."],
          ["About as weak as they are now", "Their grains don't bond well, so they stay weak for weeks: a persistent weak layer."],
          ["Stronger than the new snow above them", "It goes the other way: within days the new snow is far stronger than the facets."],
        ];
        const right = 1;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Before the storms</h2>
            <div class="c-q">Snow is about to bury the facets. Ten days later, how strong will they be?</div>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? "" : `<div class="c-feedback">${picked === right ? "<b>Yes: about as weak.</b>" : "<b>It's B: about as weak.</b>"} Bury them and see.</div>`}
            ${nav("Bring the storms", picked === null)}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
    {
      rail: "Buried",
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        const hs = hoursOf(ctx);
        if (!hs) return;
        void ctx.fly(BACK, 1.2);
        const draw = (r: Reading | null) => {
          if (!alive()) return;
          const w = where(ctx, hs, Math.floor(ctx.engine.hour()));
          const done = r !== null;
          const weakest = done && r.storm !== null && r.facets !== null && r.storm < r.facets;
          ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Buried</h2>
            <p class="lead">${done && w.fresh ? `${hs.storms === 2 ? "Two storms" : "The storm"} laid ${cmq(w.fresh.cm)} of new snow on the facets: a slab on a buried weak layer.` : `${hs.storms === 2 ? "The storms are" : "The storm is"} coming in…`}</p>
            ${done ? `<p>How strong is each layer? Measure it against the pull of the snow above it, along the slope. At <b>1</b> a layer is only just holding; at 2 it holds twice the pull.</p>
            <div style="display:flex;gap:10px;margin:2px 0 12px">
              <div style="flex:1;border:1px solid rgba(143,193,255,.4);border-radius:10px;padding:8px 10px"><div style="font-size:12px;color:#9fb3c8">The storm snow</div><div style="font-size:22px;font-weight:700;color:${NEW_COLOUR}">${idx(r.storm)}</div></div>
              <div style="flex:1;border:1px solid rgba(224,123,57,.5);border-radius:10px;padding:8px 10px"><div style="font-size:12px;color:#9fb3c8">The facets</div><div style="font-size:22px;font-weight:700;color:${FACET_COLOUR}">${idx(r.facets)}</div></div>
            </div>
            <p>${weakest ? "Right after the storms their new snow is the weaker of the two: it hasn't bonded yet. A slab breaking in new snow like this is a <b>storm slab</b>." : "Right after the storms the new snow is loose, and not much stronger than the facets."}</p>
            <p>Next: ${num(DAYS)} mild, cloudy days, with flurries now and then.</p>` : ""}
            ${nav(`Run on ${num(DAYS)} days`, !done)}`);
        };
        draw(null);
        void (async () => {
          ctx.engine.setHour(hs.start);
          show(ctx, hs, hs.start);
          const ok = await ctx.play(hs.after, STORM_PER_SECOND, (h) => show(ctx, hs, h));
          if (!ok || !alive()) return;
          show(ctx, hs, hs.after);
          const r = await reading(ctx, hs, hs.after, 1).catch(() => null);
          draw(r ?? { day: 1, h: hs.after, storm: null, facets: null });
        })();
      },
      leave() {
        gen++;
      },
    },
    {
      rail: `${WORDS[DAYS].charAt(0).toUpperCase()}${WORDS[DAYS].slice(1)} days`,
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        const hs = hoursOf(ctx);
        if (!hs) return;
        void ctx.fly(BACK, 1.0);
        let ran = false;
        const day = () => Math.max(1, Math.min(hs.noons.length, Math.floor((ctx.engine.hour() - hs.after) / 24) + 1));
        const draw = () => {
          if (!alive()) return;
          const d = day();
          const w = where(ctx, hs, Math.floor(ctx.engine.hour()));
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>${num(DAYS).charAt(0).toUpperCase()}${num(DAYS).slice(1)} days on</h2>
            <p class="lead">${readings.length ? `Day <b data-day>${d}</b> after the storms. Each one's strength against the pull of the snow above it:` : "Measuring…"}</p>
            <div data-chart style="margin:2px 0 8px">${readings.length ? chart(readings, ran ? DAYS : d, d) : ""}</div>
            ${ran ? `
            <label style="display:block;font-size:12.5px;color:#cfe0f0;margin:0 0 10px">Drag through the days
              <input data-scrub type="range" min="1" max="${hs.noons.length}" step="1" value="${d}" style="width:100%;margin-top:6px"></label>
            <div class="c-result">${resultWords(readings, w.sinceCm)}</div>
            <div class="c-remember"><span class="c-k">Remember</span><div>New snow bonds within days. Buried facets stay weak for weeks: a persistent weak layer, under a slab.</div></div>` : ""}
            ${nav("Next", !ran)}`);
          const sc = c.querySelector<HTMLInputElement>("[data-scrub]");
          sc?.addEventListener("input", () => {
            ctx.stop();
            const h = hs.noons[Number(sc.value) - 1] ?? hs.after;
            ctx.engine.setHour(h);
            c.querySelector("[data-chart]")!.innerHTML = chart(readings, DAYS, Number(sc.value));
            c.querySelector("[data-day]")!.textContent = sc.value;
            show(ctx, hs, h);
          });
        };
        void (async () => {
          if (readings.length !== hs.noons.length) {
            draw();
            ctx.engine.setHour(hs.after);
            const rs: Reading[] = [];
            for (const [i, h] of hs.noons.entries()) {
              const r = await reading(ctx, hs, h, i + 1).catch(() => null);
              if (!alive()) return;
              if (r) rs.push(r);
            }
            readings = rs;
          }
          if (!alive()) return;
          ctx.engine.setHour(hs.after);
          show(ctx, hs, hs.after);
          draw();
          const end = hs.noons[hs.noons.length - 1];
          const ok = await ctx.play(end, Math.max(20, (end - hs.after) / RUN_SECONDS), (h) => {
            show(ctx, hs, h);
            const el = document.querySelector("#course [data-chart]");
            if (el) el.innerHTML = chart(readings, day(), day());
            const dd = document.querySelector("#course [data-day]");
            if (dd) dd.textContent = String(day());
          });
          if (!alive()) return;
          ran = true;
          if (!ok) ctx.engine.setHour(end);
          show(ctx, hs, ctx.engine.hour());
          draw();
        })();
      },
      leave() {
        gen++;
      },
    },
    {
      rail: "Check",
      enter(ctx) {
        void ctx.fly(BACK, 1.0);
        const choices: [string, string][] = [
          ["A storm slab", "Storm slabs last from a few hours to a few days, until the new snow bonds."],
          ["A persistent slab", "Weeks to months: the buried weak layer under it is slow to bond."],
          ["About the same", "One bonds within days; the other can last the winter."],
        ];
        const right = 1;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">Lesson 4 · Check</div>
            <h2>One question</h2>
            <div class="c-q">Which lasts longer: a storm slab or a persistent slab?</div>
            <p class="c-hint">A storm slab breaks in the new snow, or where it meets the old. A persistent slab breaks on a buried persistent weak layer, like these facets.</p>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button></div>` : `
            <div class="c-feedback">${picked === right ? "<b>Yes: a persistent slab.</b>" : "<b>It's B: a persistent slab.</b>"} It can be set off long after the last storm.</div>
            <div class="c-field"><span class="c-k">In the field</span>The danger from a buried weak layer outlasts the storm that buried it. Tracks on a slope are no sign it's stable: the next person may find the spot that breaks.</div>
            ${finishNav(4)}`}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
  ],
};
