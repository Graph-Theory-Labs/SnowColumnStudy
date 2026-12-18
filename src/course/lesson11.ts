// Lesson 11, warm-ups and rain: rain and fast warming weaken the snow within hours. The blocks are made-up winters
// (live/bake_made.py): "Rain on snow", where a day of rain falls on the day-old snow of a storm, beside "norain", the
// same storm with quiet days instead; then "A spring warm-up", its warm, sunny last days. The learner says whether rain
// on yesterday's new snow leaves it stronger or weaker, runs both, compares how the snow holds under its own weight and
// under a person the day after, then watches a warm spring day soak the snow from the top. Every number in the words is
// read from the block; every fact is on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx } from "./course";
import { ask, field, fmt, idx, nav, remember, startNav, type WinterCard, winterCards } from "./ui";
import { cmq } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const NOON = 12;

const CLOUD = `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M9.5 24a6 6 0 0 1 .3-12A8.5 8.5 0 0 1 26 12.6 5.7 5.7 0 0 1 26.5 24z" fill="#b9c8d7"/></svg>`;
const RAIN = `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M9.5 21a6 6 0 0 1 .3-12A8.5 8.5 0 0 1 26 9.6 5.7 5.7 0 0 1 26.5 21z" fill="#b9c8d7"/><g stroke="#8fc1ff" stroke-width="1.9" stroke-linecap="round"><path d="M11 25l-2 5M18 25l-2 5M25 25l-2 5"/></g></svg>`;

const CARDS: WinterCard[] = [
  { key: "dry", made: "norain", title: "No rain", sub: "quiet, mild days after the storm", icon: CLOUD },
  { key: "rain", made: "rain", title: "Rain", sub: "a day of rain on the storm's snow", icon: RAIN },
];

interface Got {
  own: number; // strength against its own weight, the day after
  person: number; // under a person (99: nothing rated)
  wet: number; // cm of wet snow
  crust: number; // cm of crust
}
const got = new Map<string, Got>();
const tried = new Map<string, string>();
let gen = 0;

/** The storm's noon before the rain day, and the noon after the rain day. */
function span(ctx: LessonCtx): [number, number] {
  const w = ctx.engine.made();
  const storm = w?.parts.find((p) => p.spell === "storm-a");
  if (!storm) return [0, 0];
  return [storm.from_h + NOON, storm.to_h + 24 + NOON];
}

function measure(ctx: LessonCtx, k: WinterCard): string {
  const [, b] = span(ctx);
  const L = ctx.engine.layers(b);
  const sum = (kind: number) => L.filter((l) => l.kind === kind).reduce((s, l) => s + (l.bottom - l.top), 0) * 100;
  const g: Got = { own: ctx.engine.at(b, "natural_min"), person: ctx.engine.at(b, "skier_min"), wet: sum(4), crust: sum(5) };
  got.set(k.key, g);
  const person = g.person < 1 ? `under a person, <b>${idx(g.person)}</b>: below 1, a person could set it off` : g.person < 90 ? `under a person, ${idx(g.person)}` : "nothing a person can do breaks it";
  return `By the next day${g.wet >= 1 ? `, ${cmq(g.wet)} of wet snow${g.crust >= 1 ? ` under a ${cmq(g.crust)} crust` : ""}, and` : ""} its strength against its own weight is <b>${idx(g.own)}</b>; ${person}.`;
}

function summary(): string {
  const d = got.get("dry");
  const r = got.get("rain");
  return `${d && r ? `<p>Rain made the same snow ${r.own < d.own ? "weaker" : "no stronger"} by the next day: ${idx(r.own)} against ${idx(d.own)} under its own weight. Rain adds weight, and the water it brings weakens the bonds.</p>` : ""}`;
}

export const lesson11: Lesson = {
  n: 11,
  at: { id: "live-made", hour: 108, made: "rain" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        ctx.engine.setHour(span(ctx)[0]);
        void ctx.fly(BACK, 1.4);
        ctx.diagram([]);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Warm-ups and rain</h2>
          <p class="lead">Most of what this course has shown takes days. Rain and fast warming work within hours.</p>
          <p>A storm has just laid new snow on this slope. Then the weather turns.</p>
          ${startNav()}`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        ask(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Rain on new snow",
          q: "Rain falls on yesterday's new snow. By the next day, is the snow stronger or weaker?",
          choices: [
            { text: "Weaker", why: "Rain adds weight, and water in the snow weakens the bonds between its grains." },
            { text: "Stronger: the rain packs it down", why: "It does pack it, but it weakens it first; a crust only forms later, when it freezes." },
            { text: "No change", why: "Rain changes snow fast." },
          ],
          right: 0,
          yes: "<b>Yes: weaker.</b>",
          no: "<b>It's A: weaker.</b>",
          more: "Run both and see.",
          next: "Rain",
        });
      },
    },
    {
      rail: "Rain",
      enter(ctx) {
        const token = ++gen;
        void ctx.fly(BACK, 1.0);
        ctx.diagram([]);
        winterCards(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Rain, or no rain",
          lead: "The same storm, then one of two days. Pick one.",
          hint: "Try both.",
          cards: CARDS,
          span,
          measure,
          summary,
          min: 2,
          tried,
          token: () => token === gen,
          per: 14,
        });
      },
      leave() {
        gen++;
      },
    },
    {
      rail: "Warm sun",
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        void ctx.fly(BACK, 1.0);
        ctx.diagram([]);
        let a = 0;
        let b = 0;
        let start: { own: number; wet: number } | null = null;
        let end: { own: number; wet: number } | null = null;
        const read = (h: number) => {
          const wet = ctx.engine.layers(h).filter((l) => l.kind === 4).reduce((s, l) => s + (l.bottom - l.top), 0) * 100;
          return { own: ctx.engine.at(h, "natural_min"), wet };
        };
        const draw = (running: boolean) => {
          if (!alive()) return;
          const now = Math.floor(ctx.engine.hour());
          const r = read(now);
          ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>A warm, sunny day</h2>
            <p class="lead">Spring, after a run of storms: the sun comes out and the air turns warm.</p>
            <div style="margin:8px 0 12px;padding:10px 12px;border:1px solid rgba(143,193,255,.35);border-radius:10px;font-size:13.4px">
              <div style="display:flex;justify-content:space-between"><span>Wet snow from the top down</span><b data-wet>${cmq(r.wet)}</b></div>
              <div style="display:flex;justify-content:space-between;margin-top:4px"><span>Strength against its own weight</span><b data-own>${idx(r.own)}</b></div>
            </div>
            ${!running && start && end ? `<div class="c-result">In ${fmt((b - a) / 24)} warm days the wet snow went from ${fmt(start.wet)} to ${cmq(end.wet)} deep, and the snow's strength against its own weight fell from ${idx(start.own)} to ${idx(end.own)}.</div>
            ${remember("Rain on snow and fast warming weaken the snow within hours. The wet problems come with them.")}` : ""}
            ${nav("Next", running)}`);
        };
        void (async () => {
          if (ctx.engine.made()?.id !== "spring") await ctx.engine.setCase("live-made", 0, { made: "spring" });
          if (!alive()) return;
          const w = ctx.engine.made();
          const sun = w?.parts.find((p) => p.spell === "warmsun-a");
          if (!sun) return;
          a = sun.from_h + NOON;
          b = Math.min(ctx.engine.hours() - 1, a + 48);
          ctx.engine.setHour(a);
          ctx.diagram([]);
          start = read(a);
          draw(true);
          let last = -1;
          const ok = await ctx.play(b, 10, (h) => {
            if (Math.floor(h / 6) !== last) {
              last = Math.floor(h / 6);
              ctx.diagram([]);
            }
            const r = read(Math.floor(h));
            const wv = document.querySelector("#course [data-wet]");
            if (wv) wv.innerHTML = cmq(r.wet);
            const ov = document.querySelector("#course [data-own]");
            if (ov) ov.textContent = idx(r.own);
          });
          if (!alive()) return;
          if (!ok) ctx.engine.setHour(b);
          ctx.diagram([]);
          end = read(b);
          draw(false);
        })();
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
          eyebrow: "Lesson 11 · Check",
          title: "One question",
          q: "You see snowballs rolling and wheeling down below a sunny slope. What's happening?",
          choices: [
            { text: "The surface is warming fast, and wet snow is starting to move", why: "Rollerballs and pinwheels come before wet avalanches." },
            { text: "The snow is drying out", why: "It's the other way: it's getting wet." },
            { text: "Someone skied the slope above", why: "They can, but sunny slopes throw them off by themselves as they warm." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: field("Rain on snow and rapid warming are red flags; rollerballs, pinwheels and snow falling off trees are their signs. Be off steep sunny slopes before they warm."),
          finish: 11,
        });
      },
    },
  ],
};
