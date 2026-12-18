// Lesson 2, a winter, storm by storm: each storm leaves a layer, and new snow settles and bonds over days. The block is
// the made-up winter "Storm by storm" (live/bake_made.py): three storms in light wind with quiet, mild days between,
// from bare ground, run live. The learner says whether a storm's layer will be thicker or thinner a week on, brings
// the storms in one at a time, then runs the winter on and drags back and forth through it. Every number in the words
// is read from the block: a storm's layer is the snow laid down in that storm's hours (its age tells when).
import { finishNav } from "./finish";
import type { Lesson, LessonCtx, MadePart } from "./course";
import type { CourseLayer, Part } from "./diagram";
import { both, cmq, rhoq } from "./units";

const BASE = { yaw: 18, pitch: 6, dist: 3.6 };
const FALLING = { yaw: 26, pitch: 10, dist: 4.6 }; // the first storm falling into the pit
const PER_SECOND = 30; // hours of the winter a second while it runs on
const NOON = 12; // the winter's hours start at local midnight: the lesson stops at noon, in daylight
const noonAfter = (h: number, hours: number) => Math.min(hours - 1, Math.ceil((h - NOON) / 24) * 24 + NOON);

interface Storm {
  n: number;
  part: MadePart;
}

interface Measure {
  cm: number;
  rho: number; // kg/m3
  top: number; // m below the surface
  bottom: number;
  facets: boolean; // some of it has turned to facets
}

const fmt = (v: number) => Math.round(v).toLocaleString("en-US");
/** The lesson opens at noon on the first storm's day, the snow falling. */
const startHour = (storms: { part: MadePart }[]) => (storms[0]?.part.from_h ?? 0) + NOON;
const day = (h: number) => Math.floor(h / 24) + 1;

function stormsOf(ctx: LessonCtx): Storm[] {
  const m = ctx.engine.made();
  return (m?.parts ?? []).filter((p) => p.kind === "storm").map((part, i) => ({ n: i + 1, part }));
}

/** The snow a storm laid down, as it lies at hour h: the layers born in the storm's hours. */
function measure(layers: CourseLayer[], h: number, s: Storm): Measure | null {
  let dz = 0, ice = 0, top = Infinity, bottom = -Infinity, facets = false;
  for (const l of layers) {
    if (l.kind === 6) continue;
    const born = h - l.age;
    if (born >= s.part.from_h - 0.5 && born < s.part.to_h + 0.5) {
      dz += l.bottom - l.top;
      ice += l.ice;
      top = Math.min(top, l.top);
      bottom = Math.max(bottom, l.bottom);
      if (l.kind === 3) facets = true;
    }
  }
  return dz > 0.003 ? { cm: dz * 100, rho: ice / dz, top, bottom, facets } : null;
}

/** The storms on the block now: marked on its edge, bracketed in the diagram, the newest outlined. */
function showStorms(ctx: LessonCtx, storms: Storm[], landed: number, on: number) {
  const h = Math.floor(ctx.engine.hour());
  const L = ctx.engine.layers(h);
  const parts: Part[] = [];
  const marks = [];
  for (const s of storms.slice(0, landed)) {
    const m = measure(L, h, s);
    if (!m) continue;
    parts.push({ id: `s${s.n}`, label: `storm ${s.n}`, top: m.top, bottom: m.bottom, on: s.n === on });
    marks.push({ depth: (m.top + m.bottom) / 2, label: `Storm ${s.n}`, on: s.n === on });
  }
  ctx.diagram(parts.length ? parts : [], "The same snow, as a diagram", `Day ${day(h)} · each layer by depth below the surface`);
  ctx.marks(marks);
  const cur = parts.find((p) => p.on);
  ctx.engine.highlight(cur ? [cur.top, cur.bottom] : null);
}

const nav = (next = "Next", disabled = false) =>
  `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-act="next" ${disabled ? "disabled" : ""}>${next} ›</button></div>`;

/** What each storm laid down, measured as it landed, for the settling step. */
const landedAt = new Map<number, Measure>();

export const lesson2: Lesson = {
  n: 2,
  at: { id: "live-made", hour: 0, made: "storms" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        const storms = stormsOf(ctx);
        ctx.engine.setHour(startHour(storms));
        ctx.diagram(null);
        void ctx.fly(FALLING, 1.2);
        const days = Math.round((ctx.engine.hours() - startHour(storms)) / 24);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>A winter, storm by storm</h2>
          <p class="lead">A made-up winter on a steep mountain slope. Its first storm is falling on bare ground.</p>
          <p>Over the next ${days} days ${storms.length} storms come through, with quieter days between. You'll bring them in one at a time and watch what each one leaves.</p>
          <div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-act="next">Next ›</button></div>`);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        ctx.engine.setHour(startHour(stormsOf(ctx)));
        ctx.diagram(null);
        const choices: [string, string][] = [
          ["Thicker: more snow sticks to it", "New snow lands on top as new layers. The layer itself doesn't grow."],
          ["About the same: snow is snow", "Fresh snow is mostly air, and it doesn't stay that way."],
          ["Thinner: it packs down", "Its grains settle and bond, squeezing out air: the layer gets thinner, denser and stronger."],
        ];
        const right = 2;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Before it settles</h2>
            <div class="c-q">A storm leaves a layer of new snow. A week later, will that layer be thicker, the same, or thinner?</div>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? "" : `<div class="c-feedback">${picked === right ? "<b>Yes: thinner.</b>" : "<b>It's C: thinner.</b>"} Bring the storms in and see by how much.</div>`}
            ${nav("Bring in the storms", picked === null)}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
    {
      rail: "Three storms",
      enter(ctx) {
        void ctx.fly(BASE, 1.0);
        const storms = stormsOf(ctx);
        const hours = ctx.engine.hours();
        // how many have landed already (coming back to this step after running on)
        let landed = storms.filter((s) => ctx.engine.hour() >= noonAfter(s.part.to_h, hours)).length;
        let busy = false;
        const draw = () => {
          const h = Math.floor(ctx.engine.hour());
          const L = ctx.engine.layers(h);
          const rows = storms.map((s) => {
            const m = s.n <= landed ? landedAt.get(s.n) ?? measure(L, h, s) : null;
            return `<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-top:1px solid rgba(255,255,255,.08);font-size:14px">
              <b>Storm ${s.n}</b><span style="color:${m ? "#ffe2a6" : "#8b9bab"}">${m ? `${cmq(m.cm)} of new snow` : busy && s.n === landed + 1 ? "snowing…" : "to come"}</span></div>`;
          }).join("");
          const allIn = landed >= storms.length;
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>${allIn ? "Three storms, three layers" : "Bring in the storms"}</h2>
            <p class="lead">Day <b>${day(h)}</b> of ${Math.round(hours / 24)}.</p>
            <div style="margin:4px 0 12px">${rows}</div>
            ${allIn ? `<p>Each storm left a layer of its own, the newest on top: the snowpack is a record of its storms.</p>` : `<p class="c-hint">Each click runs the winter on through the next storm, the quiet days before it included, to the noon after it.</p>`}
            <div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button>
              ${allIn ? `<button type="button" class="c-primary" data-act="next">Next ›</button>` : `<button type="button" class="c-primary" data-storm ${busy ? "disabled" : ""}>Next storm ›</button>`}</div>`);
          c.querySelector("[data-storm]")?.addEventListener("click", () => void bring());
        };
        const bring = async () => {
          if (busy || landed >= storms.length) return;
          busy = true;
          const s = storms[landed];
          draw();
          const to = noonAfter(s.part.to_h, hours);
          const ok = await ctx.play(to, PER_SECOND, () => showStorms(ctx, storms, landed + (ctx.engine.hour() >= s.part.from_h ? 1 : 0), s.n));
          busy = false;
          if (!ok) return;
          landed++;
          // as it landed: the storm's last hour
          const last = Math.min(s.part.to_h - 1, hours - 1);
          const m = measure(ctx.engine.layers(last), last, s);
          if (m) landedAt.set(s.n, m);
          showStorms(ctx, storms, landed, s.n);
          draw();
        };
        showStorms(ctx, storms, landed, landed);
        draw();
      },
    },
    {
      rail: "Settling",
      enter(ctx) {
        const storms = stormsOf(ctx);
        const hours = ctx.engine.hours();
        const end = hours - 24 + NOON; // the last day's noon
        const table = (h: number) => {
          const L = ctx.engine.layers(h);
          return storms.map((s) => {
            const last = Math.min(s.part.to_h - 1, hours - 1);
            const a = landedAt.get(s.n) ?? measure(ctx.engine.layers(last), last, s);
            const b = h >= s.part.from_h ? measure(L, h, s) : null;
            const age = b ? Math.max(0, (h - s.part.to_h) / 24) : 0;
            return `<tr><td><b>Storm ${s.n}</b></td><td>${a ? `${cmq(a.cm)} · ${rhoq(a.rho)}` : "–"}</td><td style="color:#ffe2a6">${b ? `${cmq(b.cm)} · ${rhoq(b.rho)}` : "not yet"}</td><td style="color:#9fb3c8">${b ? `${age < 1 ? "<1" : fmt(age)} d` : ""}</td></tr>`;
          }).join("");
        };
        const draw = (h: number, ran: boolean) => {
          const L = ctx.engine.layers(h);
          const s1 = storms[0] ? measure(L, h, storms[0]) : null;
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>A week on</h2>
            <p class="lead">${ran ? `Day <b data-day>${day(h)}</b>. Each storm's snow as it landed, and now:` : "Running the winter on to its last day…"}</p>
            <table style="width:100%;border-collapse:collapse;font-size:13.4px;margin:2px 0 6px">
              <thead><tr style="color:#9fb3c8;font-size:11.5px;text-transform:uppercase;letter-spacing:.4px"><td></td><td>Landed</td><td>Now</td><td>Age</td></tr></thead>
              <tbody data-rows>${table(h)}</tbody></table>
            <p class="c-hint" style="margin:0 0 10px">Thickness, then density ${both("in kg/m³ (water is 1,000)", "in lb/ft³ (water is 62.4)")}.</p>
            ${ran ? `<label style="display:block;font-size:12.5px;color:#cfe0f0;margin:0 0 12px">Drag through the days
              <input data-scrub type="range" min="0" max="${Math.floor((hours - 1 - NOON) / 24)}" step="1" value="${Math.floor(h / 24)}" style="width:100%;margin-top:6px"></label>` : ""}
            <p>Fresh snow is mostly air. Day by day its grains settle and bond, so each layer packs down: thinner and denser, and stronger.</p>
            ${s1 && s1.facets ? `<p>Look between storm 1 and storm 2: in the cold, quiet days after storm 1, its top turned to <b>facets</b>, a weak layer. Lesson 3 is about those.</p>` : ""}
            <div class="c-remember"><span class="c-k">Remember</span><div>Each storm leaves a layer. New snow settles and bonds over days: thinner, denser and stronger.</div></div>
            ${nav("Next", !ran)}`);
          const sc = c.querySelector<HTMLInputElement>("[data-scrub]");
          sc?.addEventListener("input", () => {
            ctx.stop();
            const v = Math.min(hours - 1, Number(sc.value) * 24 + NOON); // each day's noon
            ctx.engine.setHour(v);
            c.querySelector("[data-rows]")!.innerHTML = table(v);
            c.querySelector("[data-day]")!.textContent = String(day(v));
            showStorms(ctx, storms, storms.filter((s) => v >= s.part.from_h).length, 0);
          });
        };
        draw(ctx.engine.hour(), false);
        void ctx.play(end, PER_SECOND * 1.5, () => showStorms(ctx, storms, storms.length, 0)).then((ok) => {
          if (!ok) return;
          showStorms(ctx, storms, storms.length, 0);
          draw(end, true);
        });
      },
    },
    {
      rail: "Check",
      enter(ctx) {
        const choices: [string, string][] = [
          ["The older one, lower down", "It has had longer to settle, and the snow above it presses on it."],
          ["The newer one, on top", "New snow is the lightest snow there is: mostly air."],
          ["They're the same", "They aren't: every day of settling packs a layer more."],
        ];
        const right = 0;
        const draw = (picked: number | null) => {
          const c = ctx.card(`<div class="c-eyebrow">Lesson 2 · Check</div>
            <h2>One question</h2>
            <div class="c-q">Two storms came a week apart. Which storm's layer is denser now?</div>
            <div class="c-choices">${choices.map((ch, i) => {
              const cls = picked === null ? "" : i === right ? "right" : i === picked ? "picked wrong" : "wrong";
              const mark = picked !== null && i === right ? "✓" : "ABC"[i];
              return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch[0]}${picked === null ? "" : `<small>${ch[1]}</small>`}</span></button>`;
            }).join("")}</div>
            ${picked === null ? `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button></div>` : `
            <div class="c-field"><span class="c-k">In the field</span>A snowpack is a record of its winter: each storm a layer, and the weather between storms changes the surface the next storm buries. Forecasts and snow pits read it layer by layer.</div>
            ${finishNav(2)}`}`);
          c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
        };
        draw(null);
      },
    },
  ],
};
