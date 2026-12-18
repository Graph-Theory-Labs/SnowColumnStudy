// Lesson 12, avalanche problems: forecasts describe the danger as a rating on five levels and, behind it, avalanche
// problems: what kind, where, how likely and how big. Each slab problem is something the learner has made in the block.
// The learner names four blocks from earlier lessons (a storm slab, a wind slab, a persistent slab and a wet slab: the
// made-up winters at those lessons' hours), reads a made-up forecast's rose for where a wind slab problem sits, and
// meets the other problems in a few words. The danger scale's levels are named here only. Every
// fact is on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx } from "./course";
import { ask, field, remember, startNav } from "./ui";
import { cmq } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const PROBLEMS = ["Storm slab", "Wind slab", "Persistent slab", "Wet slab"];

interface Block {
  made: string;
  hour: (ctx: LessonCtx) => number;
  what: string; // the block, in a line
  right: number; // into PROBLEMS
  why: string;
}

const partNoon = (ctx: LessonCtx, spell: string, day = 0) => {
  const p = ctx.engine.made()?.parts.find((x) => x.spell === spell);
  return p ? p.from_h + 24 * day + 12 : 0;
};

const BLOCKS: Block[] = [
  { made: "buried", hour: (c) => partNoon(c, "quiet-c"), what: `The day after two storms (lessons 4 and 5): ${cmq(50)} of new snow, still the weakest snow in the block.`, right: 0, why: "A slab of new snow, breaking in the new snow or where it meets the old: a storm slab. It heals in hours to days." },
  { made: "wind-lee", hour: (c) => partNoon(c, "flurries-c", 1), what: "A slope facing away from six storms' west winds (lesson 9): its snow piled deep by the wind.", right: 1, why: "A slab the wind built on a lee slope: a wind slab." },
  { made: "buried", hour: (c) => partNoon(c, "flurries-c", 1), what: "Ten days after the storms (lesson 4): the new snow has bonded, the buried facets haven't.", right: 2, why: "A slab on a buried persistent weak layer: a persistent slab. It can last weeks." },
  { made: "rain", hour: (c) => partNoon(c, "rain-a"), what: "Rain on yesterday's new snow (lesson 11): water soaking into the slab.", right: 3, why: "Water weakening the snow under a slab: a wet slab." },
];

/** The made-up forecast's rose: aspects round, elevation bands in (above treeline outside), the wind slab shaded. */
function rose(): string {
  const cx = 86;
  const cy = 86;
  const rings = [26, 50, 74];
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const on = (band: number, i: number) => band === 2 && (i === 1 || i === 2 || i === 3);
  let s = `<svg width="172" height="196" viewBox="0 0 172 196" role="img" aria-label="A made-up forecast's rose: a wind slab problem on north-east, east and south-east aspects above treeline">`;
  for (let band = 2; band >= 0; band--) {
    for (let i = 0; i < 8; i++) {
      const a0 = ((i * 45 - 22.5 - 90) * Math.PI) / 180;
      const a1 = ((i * 45 + 22.5 - 90) * Math.PI) / 180;
      const r1 = rings[band];
      const r0 = band ? rings[band - 1] : 0;
      const p = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
      s += `<path d="M${p(r0, a0)} L${p(r1, a0)} A${r1},${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} ${r0 ? `A${r0},${r0} 0 0 0 ${p(r0, a0)}` : ""} Z" fill="${on(band, i) ? "#ffd27a" : "rgba(255,255,255,.06)"}" stroke="#55677a" stroke-width="1"/>`;
    }
  }
  dirs.forEach((d, i) => {
    const a = ((i * 45 - 90) * Math.PI) / 180;
    s += `<text x="${(cx + 82 * Math.cos(a)).toFixed(1)}" y="${(cy + 82 * Math.sin(a) + 3.5).toFixed(1)}" font-size="9.5" fill="#9fb3c8" text-anchor="middle">${d}</text>`;
  });
  s += `<text x="86" y="178" font-size="9.5" fill="#8a9cb0" text-anchor="middle">outer ring: above treeline</text><text x="86" y="191" font-size="9.5" fill="#8a9cb0" text-anchor="middle">middle: near treeline · inner: below</text>`;
  return s + `</svg>`;
}

let gen = 0;

export const lesson12: Lesson = {
  n: 12,
  at: { id: "live-made", hour: 492, made: "buried" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        void ctx.fly(BACK, 1.4);
        ctx.diagram([]);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Avalanche problems</h2>
          <p class="lead">An avalanche forecast describes the danger two ways.</p>
          <p>First a <b>danger rating</b>, on five levels: Low, Moderate, Considerable, High and Extreme. Then the <b>avalanche problems</b> behind it: what kind of avalanche, where it is, how likely it is, and how big it would be.</p>
          <p>The slab problems are things you've already made in this block. You'll name them.</p>
          ${startNav()}`);
      },
    },
    {
      rail: "Name them",
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        void ctx.fly(BACK, 1.0);
        let i = 0;
        const picks: (number | null)[] = BLOCKS.map(() => null);
        const show = async () => {
          const b = BLOCKS[i];
          if (ctx.engine.made()?.id !== b.made) await ctx.engine.setCase("live-made", 0, { made: b.made });
          if (!alive()) return;
          ctx.engine.setHour(b.hour(ctx));
          ctx.diagram([]);
          draw();
        };
        const draw = () => {
          if (!alive()) return;
          const b = BLOCKS[i];
          const picked = picks[i];
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow} · block ${i + 1} of ${BLOCKS.length}</div>
            <h2>Which problem?</h2>
            <p class="lead">${b.what}</p>
            <div class="c-choices">${PROBLEMS.map((p, j) => {
              const cls = picked === null ? "" : j === b.right ? "right" : j === picked ? "picked wrong" : "wrong";
              return `<button type="button" class="c-choice ${cls}" data-j="${j}" ${picked === null ? "" : "disabled"}><span class="l">${picked !== null && j === b.right ? "✓" : "ABCD"[j]}</span><span>${p}</span></button>`;
            }).join("")}</div>
            ${picked === null ? "" : `<div class="c-feedback">${picked === b.right ? "<b>Yes.</b>" : `<b>It's ${PROBLEMS[b.right].toLowerCase()}.</b>`} ${b.why}</div>`}
            <div class="c-nav"><button type="button" class="c-link" data-prev>‹ Back</button>
              ${picked === null ? `<button type="button" class="c-primary" disabled>${i + 1 < BLOCKS.length ? "Next block" : "Next"} ›</button>` : i + 1 < BLOCKS.length ? `<button type="button" class="c-primary" data-more>Next block ›</button>` : `<button type="button" class="c-primary" data-act="next">Next ›</button>`}</div>`);
          c.querySelectorAll<HTMLButtonElement>("[data-j]").forEach((x) => x.addEventListener("click", () => {
            picks[i] = Number(x.dataset.j);
            draw();
          }));
          c.querySelector("[data-more]")?.addEventListener("click", () => {
            i++;
            void show();
          });
          c.querySelector("[data-prev]")?.addEventListener("click", () => {
            if (i === 0) ctx.back();
            else {
              i--;
              void show();
            }
          });
        };
        void show();
      },
      leave() {
        gen++;
      },
    },
    {
      rail: "The rose",
      enter(ctx) {
        ctx.diagram(null);
        ask(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Where it is",
          lead: `<p>A forecast draws each problem on a rose: the way slopes face round the outside, and three bands of height. This made-up forecast shades a <b>wind slab</b> problem.</p><div style="display:flex;justify-content:center;margin:4px 0">${rose()}</div>`,
          q: "Where will you meet it?",
          choices: [
            { text: "On slopes facing north-east to south-east, high up: below ridges and in gullies", why: "Above treeline, on those aspects: the lee of a west wind." },
            { text: "On west-facing slopes in the trees", why: "The rose doesn't mark those: west faces, below treeline." },
            { text: "Anywhere on the mountain", why: "The rose narrows it down: that's what it's for." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: `<p>Forecasts name other problems too: <b>dry loose</b> and <b>wet loose</b> snow sliding from a point; <b>cornice fall</b>; <b>glide</b>, the whole snowpack sliding on the ground; and the <b>deep persistent slab</b>, a persistent slab buried deep, hard to set off but huge when it goes.</p>`,
        });
      },
    },
    {
      rail: "Check",
      enter(ctx) {
        ask(ctx, {
          eyebrow: "Lesson 12 · Check",
          title: "One question",
          q: "What do a forecast's avalanche problems tell you that its danger rating doesn't?",
          choices: [
            { text: "What kind of avalanche, where it is, how likely it is and how big it would be", why: "The rating is how dangerous; the problems are what, where and how." },
            { text: "Nothing more: the rating says it all", why: "Two days with the same rating can call for very different choices." },
            { text: "Exactly when an avalanche will happen", why: "No forecast says that: it says where they're likely and how big." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: `${remember("The danger rating says how dangerous it is. The avalanche problems say what kind of avalanche, where, how likely and how big.")}${field("Read the forecast every day you go. Its problems tell you what to look for, and where.")}`,
          finish: 12,
        });
      },
    },
  ],
};
