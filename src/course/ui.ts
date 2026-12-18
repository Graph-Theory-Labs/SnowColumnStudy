// The course's shared pieces for lessons 6 onward: a question card with its answers explained, the plain nav, and
// small helpers for numbers.
import type { LessonCtx } from "./course";
import { finishNav } from "./finish";

export const fmt = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
export const idx = (v: number | null) => (v === null || !Number.isFinite(v) ? "–" : fmt(v, v < 10 ? 1 : 0));
export const cm = (m: number) => Math.round(m * 100);
export const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const nav = (next = "Next", disabled = false) =>
  `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button><button type="button" class="c-primary" data-act="next" ${disabled ? "disabled" : ""}>${next} ›</button></div>`;

export const startNav = () =>
  `<div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-act="next">Next ›</button></div>`;

export interface Choice {
  text: string;
  why: string; // shown under it once an answer is picked
}

export interface Ask {
  eyebrow: string;
  title: string;
  lead?: string; // html before the question
  q: string;
  hint?: string;
  choices: Choice[];
  right: number | number[];
  yes: string; // the feedback's opening, picked right
  no: string; // picked wrong
  more?: string; // after either opening
  then?: string; // html under the feedback: an "In the field" box, say
  next?: string; // the next button's label
  finish?: number; // this is lesson `finish`'s last card: the finish buttons instead
}

/** A question card: the answers as buttons, each explained once one is picked, then the feedback and the way on. */
export function ask(ctx: LessonCtx, o: Ask) {
  const right = new Set(Array.isArray(o.right) ? o.right : [o.right]);
  const draw = (picked: number | null) => {
    const c = ctx.card(`<div class="c-eyebrow">${o.eyebrow}</div>
      <h2>${o.title}</h2>
      ${o.lead ?? ""}
      <div class="c-q">${o.q}</div>
      ${o.hint ? `<p class="c-hint">${o.hint}</p>` : ""}
      <div class="c-choices">${o.choices.map((ch, i) => {
        const cls = picked === null ? "" : right.has(i) ? "right" : i === picked ? "picked wrong" : "wrong";
        const mark = picked !== null && right.has(i) ? "✓" : "ABCDEF"[i];
        return `<button type="button" class="c-choice ${cls}" data-i="${i}" ${picked === null ? "" : "disabled"}><span class="l">${mark}</span><span>${ch.text}${picked === null ? "" : `<small>${ch.why}</small>`}</span></button>`;
      }).join("")}</div>
      ${picked === null
        ? o.finish ? `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button></div>` : nav(o.next ?? "Next", true)
        : `<div class="c-feedback">${right.has(picked) ? o.yes : o.no}${o.more ? ` ${o.more}` : ""}</div>${o.then ?? ""}${o.finish ? finishNav(o.finish) : nav(o.next ?? "Next")}`}`);
    c.querySelectorAll<HTMLButtonElement>(".c-choice").forEach((b) => b.addEventListener("click", () => draw(Number(b.dataset.i))));
  };
  draw(null);
}

/** "In the field" box. */
export const field = (html: string) => `<div class="c-field"><span class="c-k">In the field</span>${html}</div>`;
/** "Remember" box. */
export const remember = (html: string) => `<div class="c-remember"><span class="c-k">Remember</span><div>${html}</div></div>`;

// ------------------------------------------------------------------------------------------------ cards of winters

export interface WinterCard {
  key: string;
  made: string; // the made-up winter it runs
  title: string;
  sub: string;
  icon: string; // svg
}

export interface CardsOpts {
  eyebrow: string;
  title: string;
  lead: string;
  hint: string;
  cards: WinterCard[];
  /** The hours to play in a card's winter (it's on the block when these are asked). */
  span(ctx: LessonCtx): [number, number];
  /** What a card's winter shows, once played: html for the result box. */
  measure(ctx: LessonCtx, card: WinterCard): Promise<string> | string;
  /** Under the cards once `min` are tried: the comparison. */
  summary(tried: Map<string, string>): string;
  min: number;
  tried: Map<string, string>; // kept by the lesson while the page is open
  token: () => boolean; // false once the step is left
  per?: number; // hours a second
  camera?: { yaw: number; pitch: number; dist: number };
}

/** Pick a card: its winter runs on the GPU and plays over its span; what it shows is kept and compared. */
export function winterCards(ctx: LessonCtx, o: CardsOpts) {
  let running: WinterCard | null = null;
  const draw = (shown: WinterCard | null) => {
    if (!o.token()) return;
    const enough = o.tried.size >= o.min;
    const c = ctx.card(`<div class="c-eyebrow">${o.eyebrow}</div>
      <h2>${o.title}</h2>
      <p class="lead">${running ? `Running: <b>${running.title}</b>…` : o.lead}</p>
      ${shown && o.tried.has(shown.key) ? `<div class="c-result"><b>${shown.title}.</b> ${o.tried.get(shown.key)}</div>` : ""}
      <div class="c-weeks">${o.cards.map((k) => `<button type="button" class="c-week${o.tried.has(k.key) ? " tried" : ""}" data-card="${k.key}" ${running ? "disabled" : ""}>${k.icon}<b>${k.title}</b><small>${k.sub}</small>${o.tried.has(k.key) ? `<span class="c-got">✓ tried</span>` : ""}</button>`).join("")}</div>
      ${enough ? o.summary(o.tried) : `<p class="c-hint">${o.hint}</p>`}
      ${nav("Next", !enough || !!running)}`);
    c.querySelectorAll<HTMLButtonElement>("[data-card]").forEach((b) => b.addEventListener("click", () => void run(o.cards.find((k) => k.key === b.dataset.card)!)));
  };
  const run = async (k: WinterCard) => {
    if (running) return;
    running = k;
    draw(null);
    ctx.stop();
    if (ctx.engine.made()?.id !== k.made) await ctx.engine.setCase("live-made", 0, { made: k.made });
    if (!o.token()) return;
    const [a, b] = o.span(ctx);
    ctx.engine.setHour(a);
    ctx.diagram([]);
    if (o.camera) void ctx.fly(o.camera, 1.0);
    let last = -1;
    const ok = await ctx.play(b, o.per ?? Math.max(20, (b - a) / 6), (h) => {
      // the diagram follows the winter, a few times a day
      if (Math.floor(h / 6) !== last) {
        last = Math.floor(h / 6);
        ctx.diagram([]);
      }
    });
    if (!o.token()) return;
    ctx.diagram([]);
    running = null;
    if (ok) o.tried.set(k.key, await o.measure(ctx, k));
    if (!o.token()) return;
    draw(k);
  };
  draw(null);
}
