// Lesson 13, red flags: recent avalanches, cracking and collapsing, heavy snow or rain, wind-blown snow and rapid
// warming are the snow saying it's unstable, and each is a process the learner has seen in the block. No red flags
// doesn't mean safe. The learner opens each sign: the block goes to a moment of it from an earlier lesson's made-up
// winter (the research page's tests show the slab sliding and the crack running), with what it tells you. Every fact is
// on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx } from "./course";
import { ask, field, nav, startNav } from "./ui";
import { both } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const WIDE = { yaw: 30, pitch: 16, dist: 7.5 };

interface Sign {
  key: string;
  title: string;
  made: string;
  hour: (ctx: LessonCtx) => number;
  test?: "weight" | "remote";
  tells: string;
}

const partNoon = (ctx: LessonCtx, spell: string, day = 0) => {
  const p = ctx.engine.made()?.parts.find((x) => x.spell === spell);
  return p ? p.from_h + 24 * day + 12 : 0;
};

const SIGNS: Sign[] = [
  { key: "recent", title: "Recent avalanches", made: "buried", hour: (c) => partNoon(c, "quiet-c"), test: "weight", tells: "Slopes like this one are releasing now. Fresh avalanches in the last day or two are the number one sign: more are likely." },
  { key: "cracks", title: "Cracks and whumpfs", made: "buried", hour: (c) => partNoon(c, "quiet-c"), test: "remote", tells: "A weak layer is breaking under you, and the crack can run into steeper slopes nearby (lesson 8)." },
  { key: "snow", title: "Heavy snowfall", made: "buried", hour: (c) => partNoon(c, "storm-b", 1), tells: `Weight is arriving faster than the snow can bond (lesson 5). ${both("30 cm or more", "A foot or more")} in a day is a red flag.` },
  { key: "wind", title: "Blowing snow", made: "wind-lee", hour: (c) => partNoon(c, "windy-e"), tells: "The wind is loading slopes facing away from it right now: wind slabs (lesson 9)." },
  { key: "rain", title: "Rain on snow", made: "rain", hour: (c) => partNoon(c, "rain-a"), tells: "Water is weakening the snow within hours (lesson 11)." },
  { key: "warm", title: "Rapid warming", made: "spring", hour: (c) => partNoon(c, "warmsun-a", 2), tells: "The snow is getting wet from the top: wet avalanches come next. Rollerballs and pinwheels are the sign (lesson 11)." },
];

let gen = 0;
const seen = new Set<string>();

export const lesson13: Lesson = {
  n: 13,
  at: { id: "live-made", hour: 492, made: "buried" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        void ctx.fly(BACK, 1.4);
        ctx.diagram([]);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Red flags</h2>
          <p class="lead">Often the snow warns you. These signs are clear warnings that it's unstable, and most avalanches happen when at least one of them is there.</p>
          <p>Each is something you've seen happen in the block.</p>
          ${startNav()}`);
      },
    },
    {
      rail: "Six signs",
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        void ctx.fly(BACK, 1.0);
        ctx.diagram([]);
        let open: Sign | null = null;
        let busy = false;
        const draw = () => {
          if (!alive()) return;
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Six signs</h2>
            <p class="lead">Open each one: the block goes to a moment of it.</p>
            <div class="c-parts">${SIGNS.map((s) => `<button type="button" class="c-part${open?.key === s.key ? " on" : ""}${seen.has(s.key) ? " seen" : ""}" data-sign="${s.key}" ${busy ? "disabled" : ""}><b>${s.title}</b><span>${s.tells}</span></button>`).join("")}</div>
            ${seen.size < SIGNS.length ? `<p class="c-hint">${SIGNS.length - seen.size} to open.</p>` : ""}
            ${nav("Next", seen.size < 4)}`);
          c.querySelectorAll<HTMLButtonElement>("[data-sign]").forEach((b) => b.addEventListener("click", () => void pick(SIGNS.find((s) => s.key === b.dataset.sign)!)));
        };
        const pick = async (s: Sign) => {
          if (busy) return;
          busy = true;
          open = s;
          seen.add(s.key);
          draw();
          ctx.engine.stopTest();
          if (ctx.engine.made()?.id !== s.made) await ctx.engine.setCase("live-made", 0, { made: s.made });
          if (!alive()) return;
          ctx.engine.setHour(s.hour(ctx));
          ctx.diagram([]);
          void ctx.fly(s.test ? WIDE : BACK, 1.0);
          if (s.test) await ctx.engine.test(s.test, 1.5);
          busy = false;
          draw();
        };
        draw();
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
          eyebrow: "Lesson 13 · Check",
          title: "One question",
          q: "No cracks, no whumpfs, no recent avalanches. Is the slope stable?",
          choices: [
            { text: "You can't tell: buried weak layers often give no sign", why: "Lesson 4's facets sat quietly under the slab for weeks." },
            { text: "Yes: the snow would have warned you", why: "Often it does; but no warning isn't the same as safe." },
            { text: "Only if it's cold", why: "Cold keeps wet problems away, not buried weak layers." },
          ],
          right: 0,
          yes: "<b>Yes.</b>",
          no: "<b>It's A.</b>",
          then: field("Recent avalanches are the plainest sign of all. A test in a snow pit can show you unstable snow; it can't prove a slope stable."),
          finish: 13,
        });
      },
    },
  ],
};
