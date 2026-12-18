// Lesson 8, cracks that spread: a slab avalanche starts when a crack in the weak layer grows long enough to run on its
// own, across the slope, up into slopes above, even from flat ground below. The block is lesson 4's the day after its
// storms: facets under 50 cm of new snow. The learner says whether a person on flat ground below can set the slope off,
// then runs the research page's two person tests: on the slope (the skis' load grows until the crack runs, and the slab
// breaks away round the pit), and from flat ground 15 m below (the crack runs up into the slope). The words come from
// the load test on the GPU: the load and the crack's length on the slope and on the flat, and the angle a broken slab
// slides on. Every fact is on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx, LessonStep, Rated } from "./course";
import { hoursOf } from "./lesson4";
import { ask, cm, field, fmt, startNav } from "./ui";
import { lenM, distq, lineq } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const WATCH = { yaw: 30, pitch: 16, dist: 7.5 }; // further off: the slab breaks away round the pit
const BELOW_M = 15; // the research page's REMOTE_M

interface Weak {
  name: string;
  top: number;
  propLine: number; // on the slope: the load at which the crack runs (-1: not up to a jump)
  rc: number;
  propLineFlat: number; // on flat ground
  rcFlat: number;
  slideDeg: number; // the slope a broken slab on it slides on
}

let gen = 0;
const done: Record<string, boolean> = {};

/** A person's load in words (Gaume and Reuter's skier: 780 standing, 1,950 weighting the skis, 3,900 jumping). */
export function person(n: number): string {
  if (n < 700) return "less than a person standing";
  if (n < 860) return "about a person standing";
  if (n < 1750) return "more than standing, less than weighting the skis";
  if (n < 2150) return "about a person weighting the skis";
  if (n < 3500) return "more than weighting the skis, less than a jump";
  return "about a jump";
}

/** The layer a person's crack runs in first, on the slope, as the load test rates it. */
async function weakAt(ctx: LessonCtx, h: number): Promise<Weak | null> {
  const L = ctx.engine.layers(h);
  const R: Rated[] = await ctx.engine.rate(h);
  let best: Weak | null = null;
  L.forEach((l, i) => {
    const r = R[i];
    if (!r || r.propLine < 0) return;
    if (!best || r.propLine < best.propLine) best = { name: ctx.engine.kindName(l.kind, l.cause), top: r.top, propLine: r.propLine, rc: r.rc, propLineFlat: r.propLineFlat, rcFlat: r.rcFlat, slideDeg: r.slideDeg };
  });
  return best;
}

function testStep(rail: string, kind: "skier" | "remote", title: string, lead: string, button: string, words: (w: Weak, angle: number) => string): LessonStep {
  return {
    rail,
    enter(ctx) {
      const token = ++gen;
      const alive = () => token === gen;
      const hs = hoursOf(ctx);
      if (!hs) return;
      const h = hs.after;
      ctx.engine.setHour(h);
      void ctx.fly(BACK, 1.0);
      ctx.diagram([]);
      let w: Weak | null = null;
      let running = false;
      const angle = Math.round(ctx.engine.slopeDeg());
      const draw = () => {
        if (!alive()) return;
        const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>${title}</h2>
          <p class="lead">${lead}</p>
          ${done[kind] && w ? `<div class="c-result">${words(w, angle)}</div>` : ""}
          <div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button>
            ${done[kind] ? `<button type="button" class="c-primary" data-act="next">Next ›</button>` : `<button type="button" class="c-primary" data-go ${running || !w ? "disabled" : ""}>${running ? "Watch…" : button} ›</button>`}</div>`);
        c.querySelector("[data-go]")?.addEventListener("click", () => void go());
      };
      const go = async () => {
        if (running) return;
        running = true;
        draw();
        void ctx.fly(WATCH, 3);
        await ctx.engine.test(kind, 2.4);
        const tick = () => {
          if (!alive()) return;
          const s = ctx.engine.testState();
          if (s && (s.phase === "loading" || s.phase === "cracking")) {
            requestAnimationFrame(tick);
            return;
          }
          running = false;
          done[kind] = true;
          draw();
        };
        requestAnimationFrame(tick);
      };
      draw();
      void weakAt(ctx, h).then((x) => {
        w = x;
        if (w) {
          ctx.marks([{ depth: w.top, label: `${w.name.charAt(0).toUpperCase()}${w.name.slice(1)} · ${lenM(w.top)} down`, on: true }]);
          ctx.engine.highlight([w.top, w.top + 0.03]);
          ctx.diagram([{ id: "weak", label: "weak layer", top: w.top, bottom: w.top + 0.03, on: true }]);
        }
        draw();
      });
    },
    leave() {
      gen++;
    },
  };
}

export const lesson8: Lesson = {
  n: 8,
  // lesson 4's block, the first noon after its storms
  at: { id: "live-made", hour: 492, made: "buried" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        const hs = hoursOf(ctx);
        if (hs) ctx.engine.setHour(hs.after);
        void ctx.fly(BACK, 1.4);
        ctx.diagram([]);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Cracks that spread</h2>
          <p class="lead">A slab avalanche starts when a crack in the weak layer grows long enough to run on its own.</p>
          <p>Once it runs it can go across the slope, up into the slope above, even out from flat ground. The whumpf and the shooting cracks people notice are that crack at work.</p>
          ${startNav()}`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        ctx.diagram(null);
        ask(ctx, {
          eyebrow: ctx.eyebrow,
          title: "From below",
          q: `You stand on flat ground ${distq(BELOW_M)} below this slope. Can you set off the slope above?`,
          choices: [
            { text: "Yes", why: "A crack started on the flat can run up into the steeper slope joined to it." },
            { text: "No: avalanches start where you stand", why: "Not always: the crack can run a long way from where it starts." },
            { text: "Only if the flat is steep", why: "Flat ground can't slide, but the crack can still start there." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A: yes.</b>",
          more: "First on the slope, then from below.",
          next: "On the slope",
        });
      },
    },
    testStep("On the slope", "skier", "On the slope", "A person steps onto the slope, pressing harder and harder until the weak layer cracks and the crack runs.", "Step on",
      (w, angle) => `Under <b>${lineq(w.propLine)}</b> (${person(w.propLine)}) the ${w.name}, ${lenM(w.top)} down, broke over ${lenM(w.rc)}: long enough for the crack to run. It ran across the slope, and ${angle >= w.slideDeg ? `at ${angle}°, steeper than the ${fmt(w.slideDeg)}° a broken slab on it slides on, the slab broke away and slid` : "the slab settled where it was"}.`),
    testStep("From below", "remote", "From below", `Now the person stands on flat ground ${distq(BELOW_M)} below the slope.`, "Stamp",
      (w, angle) => w.propLineFlat > 0
        ? `On the flat it took <b>${lineq(w.propLineFlat)}</b> (${person(w.propLineFlat)}) to break the ${w.name} over ${lenM(w.rcFlat)}. The layer collapsed with a whumpf, and the crack ran ${distq(BELOW_M)} up into the ${angle}° slope${angle >= w.slideDeg ? ": the slab above released" : ", but the slope is too gentle for the broken slab to slide"}.`
        : `On the flat nothing a person can do starts a crack that runs in this snow.`),
    {
      rail: "Check",
      enter(ctx) {
        ctx.diagram(null);
        ask(ctx, {
          eyebrow: "Lesson 8 · Check",
          title: "One question",
          q: "You hear a whumpf crossing a flat meadow below a steep slope. What does it tell you?",
          choices: [
            { text: "A weak layer collapsed, and the crack could run into the slope above", why: "That's what you just watched happen from below." },
            { text: "The snow is settling: nothing to worry about", why: "A whumpf is a weak layer breaking: an obvious sign the snow is unstable." },
            { text: "You're safe: the meadow is flat", why: "The meadow can't slide, but the slope above it can, and the crack can reach it." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: field("Whumpfs and shooting cracks are red flags. Stay off steep slopes joined to where you are, and out from under them."),
          finish: 8,
        });
      },
    },
  ],
};

