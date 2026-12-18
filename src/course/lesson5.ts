// Lesson 5, weight on top: a storm slab. New snow adds weight faster than the snow beneath it gains strength; when
// the pull beats the strength, the weakest layer gives. The block is lesson 4's ("Buried facets", live/bake_made.py) on
// the day after its two storms. The learner says which part will give first, then piles weight on top with the research
// page's load test (steel plates, as heavy as so much snow) and watches the new snow's strength against its pull fall
// to 1, until a layer gives and the slab above it slides away; then the same test four days later. Every number in the
// words is read from the block; every fact is on the claims sheet (course/claims.md).
import { finishNav } from "./finish";
import type { Lesson, LessonCtx, LessonStep } from "./course";
import type { Part } from "./diagram";
import { type Hours, hoursOf, where } from "./lesson4";
import { both, cmq, lenM, loadq, PSF_PER_KGM2 } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const WATCH = { yaw: 34, pitch: 12, dist: 4.4 }; // further off, to see the slab slide away
const LATER = 4; // the second test: this many days after the first
const LOAD_SECONDS = 6; // the weight grows to what breaks the block over this long
const NEW_COLOUR = "#8fc1ff";

interface Outcome {
  storm: boolean; // it gave in the storms' snow
  name: string; // what gave
  top: number; // m below the surface: the top of the layer that gave
  kg: number; // kg/m² on top when it gave
}

const outcomes: (Outcome | null)[] = [null, null]; // the first test, the second
let gen = 0; // bumped as a step is left

const fmt = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const idx = (v: number | null) => (v === null ? "–" : fmt(v, v < 10 ? 1 : 0));
const cm = (m: number) => Math.round(m * 100);
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** The kg/m² of snow the storms brought (made.json's spells). */
function stormsKg(ctx: LessonCtx, hs: Hours): number {
  return (ctx.engine.made()?.parts ?? []).filter((p) => p.from_h >= hs.stormFrom && p.to_h <= hs.stormTo).reduce((a, p) => a + p.snow_kg_m2, 0);
}

/** The storms' snow's weakest layer: its strength against the pull of everything above it, the test's load included. */
function freshIndex(ctx: LessonCtx, hs: Hours, results: { rated: boolean; natural: number; top: number }[]): number | null {
  const h = Math.floor(ctx.engine.hour());
  let m = Infinity;
  ctx.engine.layers(h).forEach((l, i) => {
    const r = results[i];
    if (!r || !r.rated || Math.abs(r.top - l.top) > 0.002) return;
    const born = h - l.age;
    if (born >= hs.stormFrom - 0.5 && born < hs.stormTo + 0.5) m = Math.min(m, r.natural);
  });
  return Number.isFinite(m) ? m : null;
}

/** The storms' snow marked on the block and bracketed in the diagram; the layer that gave, outlined, once it has. */
function show(ctx: LessonCtx, hs: Hours, gave: { top: number; bottom: number } | null) {
  const h = Math.floor(ctx.engine.hour());
  const w = where(ctx, hs, h);
  const parts: Part[] = [];
  if (w.fresh) parts.push({ id: "new", label: "storm snow", top: w.fresh.top, bottom: w.fresh.bottom, on: !gave });
  if (gave) parts.push({ id: "gave", label: "gave", top: gave.top, bottom: gave.bottom, on: true });
  const day = Math.floor((h - hs.after + 12) / 24) + 1;
  ctx.diagram(parts, "The same snow, as a diagram", `Day ${day} after the storms · each layer by depth below the surface`);
  ctx.marks([
    ...(w.fresh ? [{ depth: (w.fresh.top + w.fresh.bottom) / 2, label: `The storms' snow · ${cmq(w.fresh.cm)}`, on: !gave }] : []),
    ...(gave ? [{ depth: gave.top, label: "It gave here", on: true }] : []),
  ]);
  ctx.engine.highlight(gave ? [gave.top, gave.bottom] : w.fresh ? [w.fresh.top, w.fresh.bottom] : null);
}

/** A bar for the new snow's strength against its pull: the full width is `max`, with a mark at 1 (it breaks). */
function bar(v: number | null, max: number): string {
  const x = (n: number) => `${Math.max(0, Math.min(100, (n / max) * 100)).toFixed(1)}%`;
  return `<div style="position:relative;height:14px;border-radius:7px;background:rgba(255,255,255,.08);margin:6px 0 4px">
    <div style="position:absolute;left:0;top:0;bottom:0;width:${v === null ? "0%" : x(v)};border-radius:7px;background:${NEW_COLOUR}"></div>
    <div style="position:absolute;left:${x(1)};top:-4px;bottom:-4px;width:2px;background:#ffd27a"></div></div>
    <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#9fb3c8"><span>0</span><span style="color:#ffd27a">1: it breaks</span><span>${fmt(max, 0)}</span></div>`;
}

const nav = (next = "Next", disabled = false) =>
  `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-act="next" ${disabled ? "disabled" : ""}>${next} ›</button></div>`;

/** A step with the weight test, `later` days after the first noon after the storms. */
function testStep(rail: string, which: 0 | 1, later: number, title: string, intro: (ctx: LessonCtx, hs: Hours) => string): LessonStep {
  return {
    rail,
    enter(ctx) {
      const token = ++gen;
      const alive = () => token === gen;
      const hs = hoursOf(ctx);
      if (!hs) return;
      const h = Math.min(ctx.engine.hours() - 1, hs.after + 24 * later);
      ctx.engine.setHour(h);
      void ctx.fly(BACK, 1.0);
      show(ctx, hs, null);
      let start: number | null = null; // the new snow's strength with nothing on top
      let running = false;
      const words = (o: Outcome) => {
        const kgStorms = stormsKg(ctx, hs);
        const first = outcomes[0];
        if (which === 0) {
          return o.storm
            ? `It gave ${lenM(o.top)} down, in the storms' new snow, under <b>${loadq(o.kg)}</b> on top: ${o.kg > kgStorms ? "a little more than" : "less than"} the ${loadq(kgStorms)} the two storms brought. The slab above it slid away: a <b>storm slab</b>.`
            : `It gave ${lenM(o.top)} down, in the ${o.name}, under <b>${loadq(o.kg)}</b> on top.`;
        }
        const times = first && first.kg > 0 ? o.kg / first.kg : 0;
        return `This time it took <b>${loadq(o.kg)}</b>${times >= 1.5 ? `, ${fmt(times, 1)} times as much` : ""}${o.storm ? `, and it gave in the new snow again, ${lenM(o.top)} down` : `, and it gave in the ${o.name}, ${lenM(o.top)} down`}. In ${WORDS[later] ?? later} days the new snow bonded: it takes far more weight to break it now.`;
      };
      const draw = (live: { shown: number; v: number | null } | null) => {
        if (!alive()) return;
        const o = outcomes[which];
        const done = !running && o !== null;
        const max = Math.max(2, (start ?? 2) * 1.15);
        const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>${title}</h2>
          ${intro(ctx, hs)}
          <div style="margin:10px 0 12px;padding:10px 12px;border:1px solid rgba(143,193,255,.35);border-radius:10px">
            <div style="display:flex;justify-content:space-between;font-size:13px"><span>On top</span><b data-kg>${loadq(live?.shown ?? (done ? o!.kg : 0))}</b></div>
            <div style="font-size:12.5px;color:#cfe0f0;margin-top:8px">The new snow's strength against its pull: <b data-v style="color:${NEW_COLOUR}">${live ? idx(live.v) : done ? "1: it gave" : idx(start)}</b></div>
            <div data-bar>${bar(live?.v ?? (done ? 1 : start), max)}</div>
          </div>
          ${done ? `<div class="c-result">${words(o!)}</div>` : running ? "" : `<p class="c-hint">The weight goes on as steel plates, so you can see it.</p>`}
          ${which === 1 && done ? `<div class="c-remember"><span class="c-k">Remember</span><div>New snow adds weight faster than it bonds. Right after a storm a little more weight can break it; days later it takes far more.</div></div>` : ""}
          <div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button>
            ${done ? `<button type="button" class="c-primary" data-act="next">Next ›</button>` : `<button type="button" class="c-primary" data-pile ${running ? "disabled" : ""}>${running ? "Piling on…" : "Pile on weight ›"}</button>`}</div>`);
        c.querySelector("[data-pile]")?.addEventListener("click", () => void pile());
      };
      const pile = async () => {
        if (running) return;
        running = true;
        outcomes[which] = null;
        ctx.engine.setHour(h);
        show(ctx, hs, null);
        draw({ shown: 0, v: start });
        const t = await ctx.engine.test("weight", LOAD_SECONDS);
        if (!alive()) return;
        if (!t || t.layer < 0) {
          running = false;
          ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div><h2>${title}</h2><p>${t?.text ?? "The test didn't run."}</p>${nav()}`);
          return;
        }
        const L = ctx.engine.layers(h);
        const gaveL = L[t.layer];
        void ctx.fly(WATCH, LOAD_SECONDS + 1);
        const tick = () => {
          if (!alive()) return;
          const s = ctx.engine.testState();
          if (!s) return;
          if (s.phase === "loading") {
            const v = freshIndex(ctx, hs, s.results);
            const k = document.querySelector("#course [data-kg]");
            if (k) k.innerHTML = loadq(s.shown);
            const vv = document.querySelector("#course [data-v]");
            if (vv && v !== null) vv.textContent = idx(v);
            const b = document.querySelector("#course [data-bar]");
            if (b) b.innerHTML = bar(v, Math.max(2, (start ?? 2) * 1.15));
            requestAnimationFrame(tick);
            return;
          }
          // it gave: the slab above slides away
          running = false;
          const born = h - (gaveL?.age ?? 0);
          outcomes[which] = {
            storm: !!gaveL && born >= hs.stormFrom - 0.5 && born < hs.stormTo + 0.5,
            name: gaveL ? ctx.engine.kindName(gaveL.kind, gaveL.cause) : "snow",
            top: gaveL?.top ?? 0,
            kg: t.target,
          };
          show(ctx, hs, gaveL ? { top: gaveL.top, bottom: gaveL.bottom } : null);
          draw(null);
        };
        requestAnimationFrame(tick);
      };
      // the new snow's strength with nothing on top, for the bar's start
      void ctx.engine.rate(h).then((R) => {
        if (!alive()) return;
        start = freshIndex(ctx, hs, R);
        if (!running) draw(null);
      });
      draw(null);
    },
    leave() {
      gen++;
    },
  };
}

export const lesson5: Lesson = {
  n: 5,
  // lesson 4's block, the first noon after its storms
  at: { id: "live-made", hour: 492, made: "buried" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        const hs = hoursOf(ctx);
        if (!hs) return;
        ctx.engine.setHour(hs.after);
        void ctx.fly(BACK, 1.4);
        show(ctx, hs, null);
        const w = where(ctx, hs, hs.after);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Weight on top</h2>
          <p class="lead">Lesson 4's block, the day after its two storms: ${cmq(w.fresh?.cm ?? 0)} of new snow, ${both(`${fmt(stormsKg(ctx, hs))} kg of it on every square metre of the slope`, `${fmt(stormsKg(ctx, hs) * PSF_PER_KGM2)} lb of it on every square foot of the slope`)}.</p>
          <p>A storm adds weight fast, and new snow takes days to bond. A slab avalanche that breaks in the new snow, or where it meets the snow below, is a <b>storm slab</b>.</p>
          <p>You'll pile weight on this block, as more snow would, and see what gives.</p>
          <div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-act="next">Next ›</button></div>`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        const hs = hoursOf(ctx);
        if (hs) {
          ctx.engine.setHour(hs.after);
          show(ctx, hs, null);
        }
        const choices: [string, string][] = [
          ["The new snow", `It hasn't bonded yet, and ${both("every kilogram", "every pound")} on top adds to the pull on it.`],
          ["The facets under the new snow", "Not in this block, not today: while the new snow is this fresh, it gives first."],
          ["The crusts at the bottom", "A crust is hard: it's what a slab slides on, not what breaks."],
        ];
        const right = 0;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Before you pile it on</h2>
            <div class="c-q">Add weight on top, more and more. Which part of the block gives first?</div>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? "" : `<div class="c-feedback">${picked === right ? "<b>Yes: the new snow.</b>" : "<b>It's A: the new snow.</b>"} Pile it on and see.</div>`}
            ${nav("Pile it on", picked === null)}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
    testStep("Weight on top", 0, 0, "Pile it on", () => `<p class="lead">The day after the storms. Press the button and the weight grows until something gives.</p>`),
    testStep(`${WORDS[LATER].charAt(0).toUpperCase()}${WORDS[LATER].slice(1)} days later`, 1, LATER, `${WORDS[LATER].charAt(0).toUpperCase()}${WORDS[LATER].slice(1)} days later`, () =>
      `<p class="lead">The same block ${WORDS[LATER]} quiet days on, the same test.</p>`),
    {
      rail: "Check",
      enter(ctx) {
        void ctx.fly(BACK, 1.0);
        const a = outcomes[0];
        const b = outcomes[1];
        const choices: [string, string][] = [
          ["The load comes faster than the snow bonds", a && b ? `The new snow is at its heaviest and least bonded at once. Here it broke under ${loadq(a.kg)} the day after, and took ${fmt(b.kg)} ${WORDS[LATER]} days on.` : "The new snow is at its heaviest and least bonded at once."],
          ["New snow is slippery", "It isn't slipperiness: it's the weight on a layer against its strength."],
          ["A storm makes the slope steeper", "The slope stays as it was; the weight on it grows."],
        ];
        const right = 0;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">Lesson 5 · Check</div>
            <h2>One question</h2>
            <div class="c-q">Why are the hours during and just after a big storm so dangerous?</div>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button></div>` : `
            <div class="c-feedback">${picked === right ? "<b>Yes.</b>" : "<b>It's A.</b>"} The more weight comes, and the faster, the nearer the snow is to breaking.</div>
            <div class="c-field"><span class="c-k">In the field</span>${both("30 cm or more", "A foot or more")} of new snow in a day is a red flag. Waiting a day or two after a storm lets the new snow bond, but a slab on a buried persistent weak layer can still be set off long after (lesson 4).</div>
            ${finishNav(5)}`}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
  ],
};
