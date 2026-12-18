// Lesson 10, which way a slope faces: a slope's aspect sets how much sun it gets. In midwinter shaded slopes stay
// cold and keep their weak layers; sunny slopes melt a crust. The blocks are two made-up winters (live/bake_made.py,
// "face-north" and "face-south"): lesson 3's sunny week, the same weather, on this slope turned to face north and
// south. The learner says which keeps weak facets near its surface, runs both through the week and the storm after,
// and compares the surface each made and how a person would fare on it after the storm. Every number in the words is
// read from the block; every fact is on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx } from "./course";
import { compass } from "./lesson9";
import { ask, field, fmt, idx, remember, startNav, type WinterCard, winterCards } from "./ui";
import { cmq } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const NOON = 12;

const CARDS: WinterCard[] = [
  { key: "north", made: "face-north", title: "Facing north", sub: "in shade all day", icon: compass(0) },
  { key: "south", made: "face-south", title: "Facing south", sub: "into the low winter sun", icon: compass(180) },
];

interface Got {
  facets: number; // cm of facets in the top 10 cm at the week's end
  hoar: boolean;
  crust: number; // cm of crust in the top 10 cm
  wet: boolean;
  person: number; // after the storm: the weakest layer under a person (skier index; 99: none rated)
}
const got = new Map<string, Got>();
const tried = new Map<string, string>();
let gen = 0;

/** The week (its noon before, to its last noon), then the first noon after the storm that follows it. */
function hours(ctx: LessonCtx) {
  const w = ctx.engine.made();
  const wk = w?.week;
  if (!wk) return null;
  const storm = w!.parts.find((p) => p.from_h === wk.to_h);
  return { a: wk.from_h - 24 + NOON, b: wk.to_h - 24 + NOON, after: (storm?.to_h ?? wk.to_h) + NOON };
}

function measure(ctx: LessonCtx, k: WinterCard): string {
  const h = hours(ctx)!;
  const top = ctx.engine.layers(h.b).filter((l) => l.top < 0.1 && l.kind !== 6);
  const sum = (kind: number) => top.filter((l) => l.kind === kind).reduce((s, l) => s + (l.bottom - l.top), 0) * 100;
  const g: Got = { facets: sum(3), hoar: top.some((l) => l.kind === 7), crust: sum(5), wet: top.some((l) => l.kind === 4), person: ctx.engine.at(h.after, "skier_min") };
  got.set(k.key, g);
  const surface = g.crust >= 1
    ? `A sun crust ${cmq(g.crust)} thick${g.wet ? ", with wet snow on it at noon" : ""}${g.facets >= 1 ? `, and ${cmq(g.facets)} of facets near it` : ""}.`
    : g.facets >= 1 ? `${cmq(g.facets)} of facets in the top 10 cm${g.hoar ? ", with surface hoar on top" : ""}: no crust.` : "Settled snow at the surface.";
  const after = g.person < 1 ? `After the next storm, under a person its weakest layer reads <b>${idx(g.person)}</b>: below 1, a person could set it off.` : g.person < 90 ? `After the next storm, under a person its weakest layer reads <b>${idx(g.person)}</b>.` : "After the next storm, a person's weight finds no weak layer it reaches.";
  return `${surface} ${after}`;
}

function summary(): string {
  const n = got.get("north");
  const s = got.get("south");
  let both = "";
  if (n && s) {
    const kept = n.facets >= 1 && n.crust < 1 && s.crust >= 1;
    const words = kept ? "The same week of sun: the north face kept its weak snow near the surface, the south face crusted." : `The same week of sun: facing north, ${cmq(n.facets)} of facets and ${cmq(n.crust)} of crust near the surface; facing south, ${cmq(s.facets)} and ${cmq(s.crust)}.`;
    const after = n.person < 1 && s.person >= 1 ? " After the storm the north face is the one a person could set off." : ` After the storm, under a person: north ${idx(n.person)}, south ${idx(s.person)}.`;
    both = `<p>${words}${after}</p>`;
  }
  return `${both}
    ${remember("Shaded slopes stay cold and keep their weak layers longer. Sunny slopes crust between storms, and warm first.")}`;
}

export const lesson10: Lesson = {
  n: 10,
  at: { id: "live-made", hour: 108, made: "face-north" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        const h = hours(ctx);
        if (h) ctx.engine.setHour(h.a);
        void ctx.fly(BACK, 1.4);
        ctx.diagram([]);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Which way a slope faces</h2>
          <p class="lead">Lesson 3's week of winter sun again, on two slopes: one facing north, one facing south.</p>
          <p>In winter the sun is low. A slope facing north may not see it at all; one facing south takes it almost head on.</p>
          ${startNav()}`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        const wk = ctx.engine.made()?.week;
        const days = wk ? Math.round((wk.to_h - wk.from_h) / 24) : 5;
        ask(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Before the week",
          q: `After ${["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][days] ?? days} days of sun, which slope keeps weak facets near its surface?`,
          choices: [
            { text: "The one facing north", why: "In shade the surface stays cold, and the snow under it keeps faceting." },
            { text: "The one facing south", why: "The sun melts its surface, and the night freezes it: a crust." },
            { text: "Both the same", why: "The same weather, but not the same sun." },
          ],
          right: 0,
          yes: "<b>Yes: the north face.</b>",
          no: "<b>It's A: the north face.</b>",
          more: "Run both and see.",
          next: "Two slopes",
        });
      },
    },
    {
      rail: "Two slopes",
      enter(ctx) {
        const token = ++gen;
        void ctx.fly(BACK, 1.0);
        ctx.diagram([]);
        winterCards(ctx, {
          eyebrow: ctx.eyebrow,
          title: "North and south",
          lead: "Pick a slope: the sunny week runs on it.",
          hint: "Try both.",
          cards: CARDS,
          span: (c) => {
            const h = hours(c);
            return h ? [h.a, h.b] : [0, 0];
          },
          measure,
          summary,
          min: 2,
          tried,
          token: () => token === gen,
          per: 24,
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
          eyebrow: "Lesson 10 · Check",
          title: "One question",
          q: "In January a forecast puts a persistent slab on slopes facing north. Why those?",
          choices: [
            { text: "Shaded, colder slopes keep their weak layers longer", why: "Out of the sun, buried facets stay faceted; on sunny slopes they're often crusted over or melted out." },
            { text: "Those slopes get the most snow", why: "Snow amounts aren't what makes a persistent slab: a buried weak layer is." },
            { text: "The wind always blows from the south", why: "The wind sets where wind slabs form; where a buried weak layer lasts is the sun's doing." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: field("Forecasts give each problem by aspect and elevation, drawn as a rose. As days warm, sunny slopes get the wet problems, most of all in spring."),
          finish: 10,
        });
      },
    },
  ],
};
