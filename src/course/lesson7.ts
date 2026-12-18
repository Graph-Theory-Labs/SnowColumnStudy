// Lesson 7, you are the trigger: most avalanches that catch people are set off by them, and a person's weight presses
// into the snow less and less with depth. The blocks are lesson 4's facets on their crust: first under one storm's snow
// ("Facets under one storm", the same weather with quiet days for the second storm), then under both ("Buried
// facets"), each at the first noon after its storms. The learner says whether a person standing on skis will crack them, then pushes
// three ways (standing, weighting the skis, jumping: Gaume and Reuter's 780, 1,950 and 3,900 N/m along the skis, the
// research page's person) and reads what each does to the facets, from the load test on the GPU: the load that cracks
// them under the skis, and the load at which that crack is long enough to run. Then the same after the second storm.
// Every number in the words is read from the block; every fact is on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx, Rated } from "./course";
import { hoursOf } from "./lesson4";
import { ask, cm, field, fmt, nav, startNav } from "./ui";
import { both, cmq, lenM, lineq } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const PUSHES: { id: string; text: string; n: number }[] = [
  { id: "stand", text: "Standing on skis", n: 780 },
  { id: "weight", text: "Weighting the skis", n: 1950 },
  { id: "jump", text: "Jumping", n: 3900 },
];

interface Facets {
  top: number; // m below the surface
  breakLine: number; // N/m that cracks them under the skis (-1: not looked at)
  propLine: number; // N/m at which the crack is long enough to run (-1: not up to a jump)
  rc: number; // m: that length
}

let gen = 0;

const WINTERS = ["one-storm", "buried"] as const;

/** Put a winter on the block at the first noon after its storms; that hour. */
async function useWinter(ctx: LessonCtx, made: string): Promise<number | null> {
  if (ctx.engine.made()?.id !== made) await ctx.engine.setCase("live-made", 0, { made });
  const hs = hoursOf(ctx);
  if (!hs) return null;
  ctx.engine.setHour(hs.after);
  return hs.after;
}

/** The facets on the crust at hour h, as the load test rates them for a person. */
async function facetsAt(ctx: LessonCtx, h: number): Promise<Facets | null> {
  const L = ctx.engine.layers(h);
  const R: Rated[] = await ctx.engine.rate(h);
  let best: Facets | null = null;
  L.forEach((l, i) => {
    const r = R[i];
    if (!r || l.kind !== 3 || r.breakLine < 0) return;
    if (!best || r.breakLine < best.breakLine) best = { top: r.top, breakLine: r.breakLine, propLine: r.propLine, rc: r.rc };
  });
  return best;
}

function pushWords(f: Facets, n: number): { cracks: boolean; runs: boolean; text: string } {
  const cracks = n >= f.breakLine;
  const runs = cracks && f.propLine > 0 && n >= f.propLine;
  return { cracks, runs, text: !cracks ? "Nothing: the facets hold." : runs ? `The facets crack under the skis, over ${lenM(f.rc)}: long enough for the crack to run.` : "The facets crack under the skis, but the crack is too short to run on its own." };
}

function marks(ctx: LessonCtx, f: Facets | null) {
  ctx.marks(f ? [{ depth: f.top, label: `Facets · ${lenM(f.top)} down`, on: true }] : []);
  ctx.engine.highlight(f ? [f.top, f.top + 0.03] : null);
}

function pushStep(rail: string, which: 0 | 1, title: string, lead: (f: Facets) => string): Lesson["steps"][number] {
  return {
    rail,
    enter(ctx) {
      const token = ++gen;
      const alive = () => token === gen;
      void ctx.fly(BACK, 1.0);
      ctx.diagram([]);
      const tried = new Set<string>();
      let f: Facets | null = null;
      let measured = false;
      const draw = () => {
        if (!alive()) return;
        if (!f) {
          ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div><h2>${title}</h2><p class="lead">${measured ? "A person's weight doesn't reach any weak layer in this block." : "Measuring…"}</p>${nav("Next", !measured)}`);
          return;
        }
        const ff = f;
        const rows = PUSHES.map((p) => {
          const w = pushWords(ff, p.n);
          return `<button type="button" class="c-part${tried.has(p.id) ? " on" : ""}" data-push="${p.id}"><b>${p.text}</b> <small style="color:#9fb3c8">${lineq(p.n)}</small>${tried.has(p.id) ? `<span style="display:block;color:${w.runs ? "#ffd27a" : w.cracks ? "#ffe2a6" : "#cfe0f0"}">${w.text}</span>` : ""}</button>`;
        }).join("");
        const all = tried.size === PUSHES.length;
        const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>${title}</h2>
          <p class="lead">${lead(ff)}</p>
          <div class="c-parts">${rows}</div>
          <p class="c-hint">A person's weight is measured along the skis, ${both("in newtons a metre", "in pounds a foot")}. Tap each.</p>
          ${all && which === 0 ? `<p><button type="button" class="c-link" data-show>Show it: step onto the slope ›</button></p>` : ""}
          ${nav("Next", !all)}`);
        c.querySelectorAll<HTMLButtonElement>("[data-push]").forEach((b) => b.addEventListener("click", () => {
          tried.add(b.dataset.push!);
          draw();
        }));
        c.querySelector("[data-show]")?.addEventListener("click", () => void ctx.engine.test("skier", 2.4));
      };
      draw();
      void (async () => {
        const h = await useWinter(ctx, WINTERS[which]);
        if (!alive() || h === null) return;
        f = await facetsAt(ctx, h);
        if (which === 0) first = f;
        measured = true;
        if (!alive()) return;
        marks(ctx, f);
        ctx.diagram(f ? [{ id: "facets", label: "facets", top: f.top, bottom: f.top + 0.03, on: true }] : []);
        draw();
      })();
    },
    leave() {
      gen++;
    },
  };
}

let first: Facets | null = null;

export const lesson7: Lesson = {
  n: 7,
  // the facets under one storm's snow, the first noon after it
  at: { id: "live-made", hour: 468, made: "one-storm" },
  steps: [
    {
      rail: "Start",
      async enter(ctx) {
        void ctx.fly(BACK, 1.4);
        ctx.diagram([]);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>You are the trigger</h2>
          <p class="lead">In roughly 9 of 10 avalanche accidents, the avalanche is set off by the people caught, or someone with them.</p>
          <p>A person's weight presses into the snow below them, less and less the deeper it goes. Here, lesson 4's facets on their crust, with the first storm's snow on them.</p>
          ${startNav()}`);
        const h = await useWinter(ctx, WINTERS[0]);
        if (h === null) return;
        first = await facetsAt(ctx, h);
        marks(ctx, first);
      },
    },
    {
      rail: "Predict",
      async enter(ctx) {
        if (!first) {
          const h = await useWinter(ctx, WINTERS[0]);
          if (h !== null) first = await facetsAt(ctx, h);
        }
        const f = first;
        const depth = f ? cm(f.top) : 0;
        const right = !f ? 0 : f.breakLine <= 780 ? 0 : f.breakLine <= 3900 ? 2 : 1;
        ask(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Before you step on",
          q: `These facets lie ${cmq(depth)} down. Will a person standing on skis crack them?`,
          choices: [
            { text: "Yes", why: f && f.breakLine <= 780 ? `They crack at ${lineq(f.breakLine)}: less than a person standing.` : "Not here: standing isn't enough." },
            { text: "No: they're too deep to reach", why: `${cmq(depth)} is well within reach: people mostly set off weak layers ${both("within about 1 to 1.5 m", "within about 3 to 5 feet")} of the surface.` },
            { text: "Only by jumping", why: f && f.breakLine <= 780 ? "Less is enough." : "A harder push does it." },
          ],
          right,
          yes: "<b>Yes.</b>",
          no: `<b>It's ${"ABC"[right]}.</b>`,
          more: "Push three ways and see what each does.",
          next: "Push",
        });
      },
    },
    pushStep("Three pushes", 0, "Three pushes", (f) => `The facets lie ${lenM(f.top)} down, under the first storm's snow.`),
    pushStep("Deeper", 1, "After the second storm", (f) => `The second storm has buried the same facets deeper: ${lenM(f.top)} down now${first ? `, from ${cm(first.top)}` : ""}. The same three pushes:`),
    {
      rail: "Check",
      enter(ctx) {
        ctx.diagram(null);
        ask(ctx, {
          eyebrow: "Lesson 7 · Check",
          title: "One question",
          q: `A weak layer lies ${both("1.5 m", "5 feet")} down. Why might it still be dangerous?`,
          choices: [
            { text: "A thin spot, or a heavy load, can still reach it, and the slab above it would be huge", why: "Near rocks and edges the slab is thinner; a group, a cornice or a smaller avalanche weighs far more than one person." },
            { text: "It isn't: nothing reaches that deep", why: "A person standing on thick snow may not, but the snow isn't the same thickness everywhere." },
            { text: "Deep layers are always the weakest", why: "Not always; but when a deep one does go, all the snow above it goes too." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: field("Thin spots near rocks, trees and the edges of slopes are where people reach deep weak layers. Many people may cross a slope before one finds the spot that breaks."),
          finish: 7,
        });
      },
    },
  ],
};
