// Lesson 9, the wind moves the snow: wind lifts snow off slopes facing it and drops it on slopes facing away (their
// lee) and into gullies across it, building wind slabs. The blocks are three made-up winters (live/bake_made.py,
// "wind-lee", "wind-across", "wind-into"): the same six storms on west winds, on this slope turned to face east, north
// and west, with the teaching wind rule moving the snow. The learner says which slope ends with the most snow, runs the
// three, and compares their depth, the snow the wind packed, and how close each came to breaking under its own weight.
// Every number in the words is read from the block; every fact is on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx } from "./course";
import { ask, field, fmt, idx, remember, startNav, type WinterCard, winterCards } from "./ui";
import { cmq } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.4 };
const NOON = 12;

/** A compass: the way the slope faces (gold) and the wind from the west (blue). */
export function compass(deg: number): string {
  const a = ((deg - 90) * Math.PI) / 180;
  const x = 16 + 11 * Math.cos(a);
  const y = 16 + 11 * Math.sin(a);
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="none" stroke="#55677a" stroke-width="1.2"/><text x="16" y="7.5" font-size="6" fill="#9fb3c8" text-anchor="middle">N</text>
    <line x1="16" y1="16" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ffd27a" stroke-width="2.4" stroke-linecap="round"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" fill="#ffd27a"/></svg>`;
}

const CARDS: WinterCard[] = [
  { key: "lee", made: "wind-lee", title: "Facing east", sub: "away from the wind: its lee", icon: compass(90) },
  { key: "across", made: "wind-across", title: "Facing north", sub: "across the wind", icon: compass(0) },
  { key: "into", made: "wind-into", title: "Facing west", sub: "into the wind", icon: compass(270) },
];

interface Got {
  depth: number; // cm
  wind: number; // cm packed by the wind (laid there, or packed where it fell)
  closest: number; // the lowest strength against its own weight at any noon
}
const got = new Map<string, Got>();
const tried = new Map<string, string>();
let gen = 0;

/** From the first storm's second noon to the winter's last noon. */
function span(ctx: LessonCtx): [number, number] {
  return [NOON + 24, Math.floor((ctx.engine.hours() - 1 - NOON) / 24) * 24 + NOON];
}

function measure(ctx: LessonCtx, k: WinterCard): string {
  const [a, b] = span(ctx);
  const L = ctx.engine.layers(b);
  // packed by the wind: snow it laid there (the block's "wind slab") and snow it packed where it fell ("wind-packed snow")
  const wind = L.filter((l) => l.kind === 2).reduce((s, l) => s + (l.bottom - l.top), 0) * 100;
  let closest = Infinity;
  for (let h = a; h <= b; h += 24) {
    const v = ctx.engine.at(h, "natural_min");
    if (Number.isFinite(v) && v > 0) closest = Math.min(closest, v);
  }
  const g = { depth: ctx.engine.at(b, "depth_m") * 100, wind, closest };
  got.set(k.key, g);
  return `${cmq(g.depth)} of snow, ${cmq(g.wind)} of it packed hard by the wind. At its closest to breaking under its own weight: <b>${idx(g.closest)}</b>.`;
}

function summary(): string {
  const rows = CARDS.filter((k) => got.has(k.key)).map((k) => {
    const g = got.get(k.key)!;
    return `<tr style="border-top:1px solid rgba(255,255,255,.08)"><td style="padding:5px 4px 5px 0">${k.title}</td><td style="text-align:right">${cmq(g.depth)}</td><td style="text-align:right">${cmq(g.wind)}</td><td style="text-align:right">${idx(g.closest)}</td></tr>`;
  }).join("");
  const lee = got.get("lee");
  const into = got.get("into");
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;margin:2px 0 8px"><thead><tr style="color:#9fb3c8;font-size:11px;text-transform:uppercase;letter-spacing:.4px"><td></td><td style="text-align:right">Snow</td><td style="text-align:right">Wind-packed</td><td style="text-align:right">Closest</td></tr></thead><tbody>${rows}</tbody></table>
    ${lee && into ? `<p>Facing east, away from the wind, the slope ended with ${cmq(lee.depth - into.depth)} ${lee.depth >= into.depth ? "more" : "less"} snow than facing into it${lee.closest < into.closest ? ", and came closer to breaking by itself" : ""}.</p>` : ""}
    ${remember("The wind moves snow from slopes facing it onto slopes facing away, and into gullies across it. Those lee slopes load fastest, with wind slabs.")}`;
}

export const lesson9: Lesson = {
  n: 9,
  at: { id: "live-made", hour: 36, made: "wind-lee" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        ctx.engine.setHour(span(ctx)[0]);
        void ctx.fly(BACK, 1.4);
        ctx.diagram([]);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>The wind moves the snow</h2>
          <p class="lead">Six storms are coming, each on a strong west wind.</p>
          <p>Wind lifts snow off slopes that face it and drops it where it slows: on slopes facing away, their lee, and in gullies across it. You'll run the same storms on this slope turned three ways.</p>
          ${startNav()}`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        ask(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Before the storms",
          q: "After six storms on west winds, which slope holds the most snow?",
          choices: [
            { text: "One facing east, away from the wind", why: "It's the lee: the wind drops there the snow it took from the other side." },
            { text: "One facing north, across the wind", why: "Some, in its gullies and behind ribs, but less than the lee." },
            { text: "One facing west, into the wind", why: "The wind strips it: it ends with the least." },
          ],
          right: 0,
          yes: "<b>Yes: the lee.</b>",
          no: "<b>It's A: the lee.</b>",
          more: "Run all three and see by how much.",
          next: "Three slopes",
        });
      },
    },
    {
      rail: "Three slopes",
      enter(ctx) {
        const token = ++gen;
        void ctx.fly(BACK, 1.0);
        ctx.diagram([]);
        winterCards(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Three slopes, the same storms",
          lead: "Pick a slope: the six storms run on it, wind and all.",
          hint: "Try at least two.",
          cards: CARDS,
          span,
          measure,
          summary,
          min: 2,
          tried,
          token: () => token === gen,
          per: 70,
        });
      },
      leave() {
        gen++;
      },
    },
    {
      rail: "Check",
      enter(ctx) {
        ctx.diagram(null);
        ask(ctx, {
          eyebrow: "Lesson 9 · Check",
          title: "One question",
          q: "The wind blew from the west all night. Which slopes would you expect to be loaded?",
          choices: [
            { text: "East-facing ones, and gullies running across the wind", why: "The lee, and the sheltered sides of gullies and ribs: cross-loading." },
            { text: "West-facing ones", why: "Those face into the wind: it strips them." },
            { text: "None: the wind blows the snow away", why: "It moves it, and drops it where it slows." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: field("Cornices, pillows and drifts mark lee slopes; scoured, rippled snow marks windward ones. Snow blowing off a ridge means a slope is loading now."),
          finish: 9,
        });
      },
    },
  ],
};
