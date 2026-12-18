// Lesson 1, one square metre of snow: what a slab avalanche is. The camera flies from the slope down into the pit; the
// learner says where they think a slab avalanche breaks, finds the slab, the weak layer and the bed surface on the
// block, sees them on a drawn slope, and answers one check. Every number in the words is read from the block at the
// lesson's hour; every fact is on the claims sheet (course/claims.md) with its source.
//
// The block: day 22 of the made-up winter "A cold, clear spell" (live/bake_made.py), at noon. Two storms have buried
// facets that grew in a cold, clear week on a rain crust, so the slab, the weak layer and the bed surface are each
// one clear thing. The words name no place and no date.
import { finishNav } from "./finish";
import type { Lesson, LessonCtx } from "./course";
import { type Part, runsOf } from "./diagram";
import { sketchSvg } from "./sketch";
import { both, cmq } from "./units";

const BASE = { yaw: 18, pitch: 6, dist: 3.6 };
const NEAR = { yaw: 30, pitch: 4, dist: 2.9 };
const FAR = { yaw: 50, pitch: 24, dist: 160 };

type PartId = "slab" | "weak" | "bed";

interface Found {
  parts: Record<PartId, { top: number; bottom: number }>;
  slabCm: number;
  slabRuns: number;
  weakName: string;
  weakDays: number;
  bedName: string;
}

/** The slab, the weak layer and the bed surface, read off the block: the weak layer is the one the model rates weakest
 * under its own weight, the slab everything above it, the bed surface the top of the layer under it. */
function find(ctx: LessonCtx): Found | null {
  const e = ctx.engine;
  const L = e.layers();
  const wi = e.weakest();
  if (wi < 1 || wi + 1 >= L.length) return null;
  const weak = L[wi];
  const bed = L[wi + 1];
  return {
    parts: { slab: { top: 0, bottom: weak.top }, weak: { top: weak.top, bottom: weak.bottom }, bed: { top: bed.top, bottom: bed.bottom } },
    slabCm: Math.round(weak.top * 100),
    slabRuns: runsOf(L.slice(0, wi), e.kindName).length,
    weakName: e.kindName(weak.kind, weak.cause),
    weakDays: Math.round(weak.age / 24),
    bedName: e.kindName(bed.kind, bed.cause),
  };
}

const NAMES: Record<PartId, string> = { slab: "slab", weak: "weak layer", bed: "bed surface" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nav = (next = "Next", disabled = false) =>
  `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-act="next" ${disabled ? "disabled" : ""}>${next} ›</button></div>`;

function partsFor(f: Found, on: PartId | null): Part[] {
  return (["slab", "weak", "bed"] as PartId[]).map((id) => ({ id, label: NAMES[id], on: id === on, top: f.parts[id].top, bottom: id === "bed" ? f.parts.bed.top + 0.001 : f.parts[id].bottom }));
}

export const lesson1: Lesson = {
  n: 1,
  at: { id: "live-made", hour: 516, made: "facets" },
  steps: [
    {
      rail: "Arrive",
      enter(ctx) {
        ctx.diagram(null);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>One square metre of snow</h2>
          <p class="lead">Most avalanches that catch people are one kind: slab avalanches.</p>
          <p>To see what that means, you'll look inside the snow: ${both("one square metre of it", "one square metre of it (about a square yard)")}, cut out of a steep slope and built hour by hour from real mountain weather.</p>
          <div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-act="next">Next ›</button></div>`);
        void ctx.fly(BASE, 6.5, FAR);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        ctx.diagram(null);
        void ctx.fly(BASE, 1.2);
        const choices: [string, string][] = [
          ["At the snow's surface", "That's how loose-snow avalanches start: from a single point, just below whatever set them off. They're usually smaller, and cause fewer deaths."],
          ["In a weaker layer, buried under the surface", "A weak layer lies between stronger ones. When it breaks, the snow above it can slide away as one piece."],
          ["At the ground, under all the snow", "The whole snowpack can slide on the ground, in a glide avalanche. But a slab avalanche breaks in a weak layer, wherever that layer lies."],
        ];
        const right = 1;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Before you look</h2>
            <div class="c-q">Where do you think a slab avalanche starts to break?</div>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? "" : `<div class="c-feedback">${picked === right ? "<b>Yes: inside the snow.</b> Look inside to find it." : "<b>It's B: inside the snow.</b> Look inside to find it."}</div>`}
            ${nav("Look inside", picked === null)}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
    {
      rail: "Look inside",
      enter(ctx) {
        void ctx.fly(NEAR, 1.4);
        const f = find(ctx);
        if (!f) {
          ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div><h2>Three parts</h2><p>This block has no slab over a weak layer at this hour.</p>${nav()}`);
          return;
        }
        const seen = new Set<PartId>();
        const words: Record<PartId, string> = {
          slab: `Everything above the weak layer: here ${cmq(f.slabCm)} of snow in ${f.slabRuns} layer${f.slabRuns === 1 ? "" : "s"}. Different layers, but they hold together and would slide as one piece.`,
          weak: `${cap(f.weakName)} ${f.weakDays} days old, ${cmq(f.slabCm)} down, weaker than the snow above and below it. It's the layer that breaks. Lesson 3 shows how layers like it form.`,
          bed: `What the slab would slide on: here the top of the ${f.bedName} under the weak layer. Crusts and hard old layers are common bed surfaces.`,
        };
        const show = (on: PartId | null) => {
          if (on) seen.add(on);
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Three parts</h2>
            <p class="lead">Tap each part to find it in the block.</p>
            <div class="c-parts">${(["slab", "weak", "bed"] as PartId[]).map((id) => `<button type="button" class="c-part${on === id ? " on" : ""}${seen.has(id) ? " seen" : ""}" data-part="${id}" aria-expanded="${on === id}"><b>The ${NAMES[id]}</b><span>${words[id]}</span></button>`).join("")}</div>
            <p class="c-hint">Drag the block to turn it.</p>
            ${nav()}`);
          c.querySelectorAll<HTMLButtonElement>(".c-part").forEach((b) => b.addEventListener("click", () => show(b.dataset.part as PartId)));
          ctx.engine.highlight(on ? [f.parts[on].top, on === "bed" ? f.parts.bed.bottom : f.parts[on].bottom] : null);
          ctx.diagram(partsFor(f, on), "The same snow, as a diagram", "Each layer by depth below the surface");
          ctx.marks((["slab", "weak", "bed"] as PartId[]).map((id) => ({
            depth: id === "slab" ? f.parts.slab.bottom / 2 : id === "weak" ? (f.parts.weak.top + f.parts.weak.bottom) / 2 : f.parts.bed.top,
            label: cap(NAMES[id]),
            on: id === on,
          })));
        };
        show(null);
      },
    },
    {
      rail: "On a slope",
      enter(ctx) {
        ctx.diagram(null);
        void ctx.fly({ yaw: 34, pitch: 22, dist: 11 }, 1.6);
        ctx.sketch(sketchSvg());
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>On a real slope</h2>
          <p>When the weak layer breaks, the crack runs through it: across the slope and around the person who set it off. The slab breaks away along a <b>crown</b> at the top and <b>flanks</b> down the sides, and slides off on the <b>bed surface</b>.</p>
          <p>That's why slabs catch so many people: the whole slope moves at once, not just the snow at your feet.</p>
          <div class="c-remember"><span class="c-k">Remember</span><div>A slab avalanche is a slab of snow that breaks away on a weak layer and slides on the bed surface.</div></div>
          <p class="c-hint">You'll set one off yourself in lesson 8.</p>
          ${nav()}`);
      },
    },
    {
      rail: "Check",
      enter(ctx) {
        void ctx.fly(BASE, 1.4);
        const f = find(ctx);
        if (f) ctx.diagram(partsFor(f, null));
        const slabCm = f?.slabCm ?? 0;
        const opts: [string, boolean, string][] = [
          ["A slab", true, "The snow that breaks away and slides."],
          ["A weak layer under it", true, "The layer that breaks."],
          ["A slope steep enough to slide", true, "Flat snow can break, but it can't slide away. Lesson 6 measures how steep is steep enough."],
          ["Fresh powder on top", false, "Not needed. Slabs can be hard or soft, old snow or new."],
          [both("A metre or more of snow", "Three feet or more of snow"), false, `Not needed. Slabs can be thick or thin: the one in this block is ${cmq(slabCm)}.`],
        ];
        const picked = new Set<number>();
        const draw = (checked: boolean) => {
          const allRight = opts.every((o, i) => o[1] === picked.has(i));
          const c = ctx.card(`<div class="c-eyebrow">Lesson 1 · Check</div>
            <h2>One question</h2>
            <div class="c-q">Which of these does a slab avalanche need? Pick all that apply.</div>
            <div class="c-choices">${opts.map((o, i) => {
              const cls = !checked ? (picked.has(i) ? "picked" : "") : o[1] ? "right" : picked.has(i) ? "picked wrong" : "wrong";
              const mark = !checked ? (picked.has(i) ? "✓" : "") : o[1] ? "✓" : "✗";
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" aria-pressed="${picked.has(i)}" ${checked ? "disabled" : ""}><span class="l">${mark}</span><span>${o[0]}${checked ? `<small>${o[2]}</small>` : ""}</span></button>`;
            }).join("")}</div>
            ${!checked ? `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-check ${picked.size ? "" : "disabled"}>Check</button></div>` : `
            <div class="c-feedback">${allRight ? "<b>All right.</b> " : "<b>The first three.</b> "}And something has to break the weak layer: a <b>trigger</b>. Most often that's the people caught, or someone with them (lesson 7).</div>
            <div class="c-field"><span class="c-k">In the field</span>A weak layer lies buried between stronger ones, so the surface won't show it. That's why avalanche forecasts describe the layers, and why courses teach you to dig down and test them.</div>
            ${finishNav(1)}`}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => {
            const i = Number(b.dataset.i);
            if (picked.has(i)) picked.delete(i);
            else picked.add(i);
            draw(false);
          }));
          c.querySelector("[data-check]")?.addEventListener("click", () => draw(true));
        };
        draw(false);
      },
    },
  ],
};
