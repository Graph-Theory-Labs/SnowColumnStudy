// Lesson 6, steepness: the steeper the slope, the harder the slab pulls downhill, and the less weight breaks it. The
// block is lesson 5's: lesson 4's winter ("Buried facets") the day after its storms. The learner guesses the slope's
// angle, says whether a steeper slope takes more weight or less to break the snow, then tilts the same layers from flat
// to 55° and reads at each angle the least weight on top that breaks them: the load test on the GPU with the slope set
// to that angle (the layers as they are; only the pull on them changes). Every number in the words is read from the
// block; every fact is on the claims sheet (course/claims.md).
import type { Lesson, LessonCtx } from "./course";
import { hoursOf } from "./lesson4";
import { ask, cm, field, fmt, nav, remember, startNav } from "./ui";
import { lenM, loadq, loadn, isUS, PSF_PER_KGM2 } from "./units";

const BACK = { yaw: 14, pitch: 8, dist: 3.0 };
const ANGLES = [0, 10, 20, 25, 30, 35, 40, 45, 50, 55];
const CAP = 400; // kg/m²: the chart's top (more is drawn as "400+")

interface AtAngle {
  angle: number;
  kg: number | null; // the least weight on top that breaks a layer; null: nothing up to 4,096 kg/m²
  name: string;
  top: number; // m below the surface
}

let rows: AtAngle[] = [];
let guess: number | null = null;
let gen = 0;

async function measure(ctx: LessonCtx, h: number): Promise<AtAngle[]> {
  const L = ctx.engine.layers(h);
  const out: AtAngle[] = [];
  // the set angles, and this slope's own
  const own = Math.round(ctx.engine.slopeDeg());
  const angles = [...new Set([...ANGLES, own])].sort((a, b) => a - b);
  for (const angle of angles) {
    const r = await ctx.engine.rate(h, { angle });
    const g = r.map((x, i) => ({ x, l: L[i] })).filter(({ x }) => x.rated && x.breakWeight >= 0).sort((p, q) => p.x.breakWeight - q.x.breakWeight)[0];
    out.push({ angle, kg: g ? g.x.breakWeight : null, name: g && g.l ? ctx.engine.kindName(g.l.kind, g.l.cause) : "", top: g ? g.x.top : 0 });
  }
  return out;
}

/** The slope drawn at `deg`, with the block on it and the angle marked. */
function slopeSvg(deg: number): string {
  const W = 150;
  const H = 96;
  const a = (deg * Math.PI) / 180;
  const x0 = 14;
  const y0 = H - 14;
  const len = 128;
  const x1 = x0 + len * Math.cos(a);
  const y1 = y0 - len * Math.sin(a);
  const bx = x0 + 0.62 * len * Math.cos(a);
  const by = y0 - 0.62 * len * Math.sin(a);
  const s = 13;
  const blk = [[0, 0], [s, 0], [s, -s], [0, -s]].map(([u, v]) => `${(bx + u * Math.cos(a) + v * Math.sin(a)).toFixed(1)},${(by - u * Math.sin(a) + v * Math.cos(a)).toFixed(1)}`).join(" ");
  const r = 30;
  const arc = deg > 0 ? `<path d="M${x0 + r},${y0} A${r},${r} 0 0 0 ${(x0 + r * Math.cos(a)).toFixed(1)},${(y0 - r * Math.sin(a)).toFixed(1)}" fill="none" stroke="#ffd27a" stroke-width="1.4"/>` : "";
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" style="display:block">
    <line x1="${x0}" y1="${y0}" x2="${W - 4}" y2="${y0}" stroke="#55677a" stroke-width="1"/>
    <polygon points="${x0},${y0} ${x1.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y0}" fill="rgba(220,232,245,.16)" stroke="#dce8f5" stroke-width="1.6"/>
    <polygon points="${blk}" fill="#8fc1ff"/>${arc}
    <text x="${x0 + r + 6}" y="${y0 - 6}" font-size="12" font-weight="700" fill="#ffd27a">${deg}°</text></svg>`;
}

/** The weight that breaks the snow at each angle, as bars; the 30° to 50° band shaded; the chosen angle outlined. */
function chart(rs: AtAngle[], pick: number, own: number): string {
  const W = 352;
  const H = 150;
  const x0 = 34;
  const x1 = W - 6;
  const y0 = 8;
  const y1 = H - 26;
  const n = rs.length;
  const bw = (x1 - x0) / n;
  const Y = (v: number) => y1 - (Math.min(v, CAP) / CAP) * (y1 - y0);
  const i30 = rs.findIndex((r) => r.angle >= 30);
  const i50 = rs.findIndex((r) => r.angle > 50);
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="The weight on top that breaks the snow, by slope angle" style="display:block;max-width:100%">`;
  if (i30 >= 0) s += `<rect x="${x0 + i30 * bw}" y="${y0}" width="${((i50 < 0 ? n : i50) - i30) * bw}" height="${y1 - y0}" fill="rgba(255,210,122,.08)"/><text x="${x0 + i30 * bw + 4}" y="${y0 + 11}" font-size="10" fill="#ffd27a">most slab avalanches start here</text>`;
  // the scale: every 100 kg/m², or on US units every 20 lb/ft² (the chart's top, 400 kg/m², is 82 lb/ft²)
  const us = isUS();
  const ticks = us ? [0, 20, 40, 60, 80].map((v) => [v / PSF_PER_KGM2, v]) : [0, 100, 200, 300, 400].map((v) => [v, v]);
  for (const [kg, v] of ticks) s += `<line x1="${x0}" x2="${x1}" y1="${Y(kg)}" y2="${Y(kg)}" stroke="rgba(255,255,255,.06)"/><text x="${x0 - 5}" y="${Y(kg) + 3.5}" font-size="10" fill="#8a9cb0" text-anchor="end">${v}</text>`;
  rs.forEach((r, i) => {
    const x = x0 + i * bw + 4;
    const on = r.angle === pick;
    if (r.kg === null) s += `<text x="${x + (bw - 8) / 2}" y="${y1 - 4}" font-size="9.5" fill="#9fb3c8" text-anchor="middle">never</text>`;
    else s += `<rect x="${x}" y="${Y(r.kg)}" width="${bw - 8}" height="${y1 - Y(r.kg)}" rx="2" fill="${on ? "#ffd27a" : "#8fc1ff"}" opacity="${on ? 1 : 0.75}"/>${r.kg > CAP ? `<text x="${x + (bw - 8) / 2}" y="${y0 + 22}" font-size="9" fill="#cfe0f0" text-anchor="middle">${fmt(us ? r.kg * PSF_PER_KGM2 : r.kg)}</text>` : ""}`;
    s += `<text x="${x + (bw - 8) / 2}" y="${H - 12}" font-size="10" fill="${r.angle === own ? "#ffe2a6" : "#8a9cb0"}" text-anchor="middle" font-weight="${r.angle === own ? 700 : 400}">${r.angle}°</text>`;
  });
  s += `<text x="${x0 - 5}" y="${H - 1}" font-size="9.5" fill="#6f8399" text-anchor="end">${us ? "lb/ft²" : "kg/m²"}</text>`;
  return s + `</svg>`;
}

export const lesson6: Lesson = {
  n: 6,
  // lesson 4's block, the first noon after its storms
  at: { id: "live-made", hour: 492, made: "buried" },
  steps: [
    {
      rail: "Start",
      enter(ctx) {
        const hs = hoursOf(ctx);
        if (hs) ctx.engine.setHour(hs.after);
        void ctx.fly(BACK, 1.4);
        ctx.diagram(null);
        const own = Math.round(ctx.engine.slopeDeg());
        const draw = (shown: boolean) => {
          const g = guess ?? 25;
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>How steep?</h2>
            <p class="lead">A slab can only slide away if the slope is steep enough. Before anything else: how steep do you think this slope is?</p>
            <label style="display:block;font-size:13px;color:#cfe0f0;margin:6px 0 10px">Your guess: <b data-g>${g}°</b>
              <input data-guess type="range" min="5" max="60" step="1" value="${g}" style="width:100%;margin-top:6px" ${shown ? "disabled" : ""}></label>
            ${shown ? `<div class="c-result">It's <b>${own}°</b>. You guessed ${g}°.${Math.abs(g - own) <= 3 ? " A good eye." : ""} Slopes are hard to judge by eye: on the snow, people measure them.</div>${startNav()}`
              : `<div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-show>Show me ›</button></div>`}`);
          const sl = c.querySelector<HTMLInputElement>("[data-guess]");
          sl?.addEventListener("input", () => {
            guess = Number(sl.value);
            c.querySelector("[data-g]")!.textContent = `${guess}°`;
          });
          c.querySelector("[data-show]")?.addEventListener("click", () => {
            guess = Number(sl?.value ?? 25);
            draw(true);
          });
        };
        draw(false);
      },
    },
    {
      rail: "Predict",
      enter(ctx) {
        ctx.diagram(null);
        ask(ctx, {
          eyebrow: ctx.eyebrow,
          title: "Steeper",
          q: "Tilt the same snow steeper. Will it take more weight on top to break it, or less?",
          choices: [
            { text: "Less: the steeper it is, the harder the slab pulls downhill", why: "The slab's weight pulls along the slope more and more as it steepens, so less is left before the weak snow gives." },
            { text: "More: steep snow holds on harder", why: "The snow's strength hardly changes with the angle; the pull on it does." },
            { text: "The same: weight is weight", why: "The weight is the same, but how much of it pulls along the slope grows with the angle." },
          ],
          right: 0,
          yes: "<b>Yes: less.</b>",
          no: "<b>It's A: less.</b>",
          more: "Tilt it and see by how much.",
          next: "Tilt it",
        });
      },
    },
    {
      rail: "Tilt it",
      enter(ctx) {
        const token = ++gen;
        const alive = () => token === gen;
        const hs = hoursOf(ctx);
        if (!hs) return;
        const h = hs.after;
        ctx.engine.setHour(h);
        void ctx.fly(BACK, 1.0);
        ctx.diagram(null);
        const own = Math.round(ctx.engine.slopeDeg());
        let pick = Math.round(ctx.engine.slopeDeg());
        const draw = () => {
          if (!alive()) return;
          if (!rows.length) {
            ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div><h2>Tilt it</h2><p class="lead">Measuring the snow from flat to ${ANGLES[ANGLES.length - 1]}°…</p>${nav("Next", true)}`);
            return;
          }
          const r = rows.find((x) => x.angle === pick) ?? rows[0];
          const at = (a: number) => rows.find((x) => x.angle === a);
          const lo = rows.find((x) => x.kg !== null);
          const hi = rows[rows.length - 1];
          const mine = rows.find((x) => x.angle === own) ?? rows[0];
          const c = ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
            <h2>Tilt it</h2>
            <p class="lead">The same layers on slopes from flat to ${ANGLES[ANGLES.length - 1]}°: the least weight on top that breaks them at each angle.</p>
            <div style="display:flex;gap:12px;align-items:center;margin:2px 0 6px">
              <div data-slope>${slopeSvg(pick)}</div>
              <div style="font-size:13.6px;line-height:1.45" data-at>${r.kg === null ? `At ${r.angle}°, nothing breaks: ${r.angle === 0 ? "on flat ground the weight pulls straight down, not along the slope" : `not even under ${loadq(4096)}`}.` : `At ${r.angle}°, <b>${loadq(r.kg)}</b> on top breaks the ${r.name}, ${lenM(r.top)} down.`}</div>
            </div>
            <input data-angle type="range" min="0" max="${rows.length - 1}" step="1" value="${rows.findIndex((x) => x.angle === pick)}" style="width:100%" aria-label="Slope angle">
            <div data-chart style="margin:8px 0 6px">${chart(rows, pick, mine.angle)}</div>
            <div class="c-result">${lo && lo.kg !== null ? `At ${lo.angle}° it took ${loadq(lo.kg)}; at ${mine.angle}°, this slope, ${loadn(mine.kg ?? 0)}; at ${hi.angle}°, ${loadn(hi.kg ?? 0)}.` : ""} ${at(0)?.kg === null ? "On flat ground nothing breaks at all." : ""}</div>
            ${remember("The steeper the slope, the less weight breaks the snow. Most slab avalanches start on slopes between 30° and 50°.")}
            ${nav()}`);
          const sl = c.querySelector<HTMLInputElement>("[data-angle]");
          sl?.addEventListener("input", () => {
            pick = rows[Number(sl.value)].angle;
            const rr = rows.find((x) => x.angle === pick)!;
            c.querySelector("[data-slope]")!.innerHTML = slopeSvg(pick);
            c.querySelector("[data-at]")!.innerHTML = rr.kg === null ? `At ${rr.angle}°, nothing breaks: ${rr.angle === 0 ? "on flat ground the weight pulls straight down, not along the slope" : `not even under ${loadq(4096)}`}.` : `At ${rr.angle}°, <b>${loadq(rr.kg)}</b> on top breaks the ${rr.name}, ${lenM(rr.top)} down.`;
            c.querySelector("[data-chart]")!.innerHTML = chart(rows, pick, mine.angle);
          });
        };
        draw();
        ctx.onUnits(draw);
        if (!rows.length) {
          void measure(ctx, h).then((rs) => {
            rows = rs;
            draw();
          });
        }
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
          eyebrow: "Lesson 6 · Check",
          title: "One question",
          q: "Which is the most typical angle for a slab avalanche to start on?",
          choices: [
            { text: "20°", why: "Too gentle: avalanches that start on slopes under 30° are rare." },
            { text: "38°", why: "Most slab avalanches start on slopes between 30° and 50°, most of them between 34° and 45°." },
            { text: "60°", why: "So steep that the snow sluffs off in small loose avalanches before slabs can build." },
          ],
          right: 1,
          yes: "<b>Yes: 38°.</b>",
          no: "<b>It's B: 38°.</b>",
          more: "About as steep as a black run at a ski area.",
          then: field("Measure slope angles: with an inclinometer, a phone app or a map. Slopes over 30° are avalanche terrain, and so is the ground below them, where avalanches run out."),
          finish: 6,
        });
      },
    },
  ],
};
