// The course (?learn): a course map and a lesson player over the Snow Column Demonstration. The page's engine (the
// model run, the block, the camera, the load test) is driven through CourseEngine, which main.ts hands over; the
// research page's own panels are hidden. Progress stays in this browser (localStorage):
// nothing is sent anywhere.
import { type CourseLayer, diagramSvg, legendHtml, type Part, runsOf } from "./diagram";
import { COURSE_NAME, FINAL, FINAL_INFO, UNITS, type LessonInfo } from "./content";
import { finalChallenge } from "./final";
import { lesson1 } from "./lesson1";
import { lesson2 } from "./lesson2";
import { lesson3 } from "./lesson3";
import { lesson4 } from "./lesson4";
import { lesson5 } from "./lesson5";
import { lesson6 } from "./lesson6";
import { lesson7 } from "./lesson7";
import { lesson8 } from "./lesson8";
import { lesson9 } from "./lesson9";
import { lesson10 } from "./lesson10";
import { lesson11 } from "./lesson11";
import { lesson12 } from "./lesson12";
import { lesson13 } from "./lesson13";
import { lesson14 } from "./lesson14";
import { nextLesson } from "./finish";
import { applyUnits, setUnits, switchHtml, type Units } from "./units";
import { glossaryHtml, linkTerms } from "./glossary";
import { COURSE_CSS } from "./style";

export type { CourseLayer } from "./diagram";

export interface CoursePose {
  vp: Float32Array;
  eye: [number, number, number];
  H: number; // the block's height (m), its top the snow's surface
  floor: number; // the pit's floor (m)
  sinS: number;
  cosS: number;
  width: number; // the canvas, CSS px
  height: number;
  aboveLand: number; // how far the eye is above the land under it, m (Infinity within 30 m of the block, or off the near square)
}

export interface CourseEngine {
  cam: { yaw: number; pitch: number; dist: number };
  canvas: HTMLCanvasElement;
  /** A baked case (or a live one, "live-edith"; a made-up winter, "live-made" with `made`) at an hour of its run, with
   * the study's settings or the lesson's. */
  setCase(id: string, hour: number, opts?: { made?: string; settings?: Record<string, number> }): Promise<boolean>;
  setHour(h: number): void;
  hour(): number;
  hours(): number;
  /** The made-up winter running (or, once they're loaded, another by its id), with its spells in order and the hours
   * each takes, and lesson 3's week between two storms; or null. */
  made(id?: string): { id: string; name: string; week: { spells: string[]; from_h: number; to_h: number } | null; parts: MadePart[] } | null;
  /** The running live case's setting by column.PARAMS name (NaN for a baked case). */
  param(name: string): number;
  /** The part of the screen the block should be framed in: px taken by the course's cards on each side. */
  inset(v: { l: number; r: number; t: number; b: number } | null): void;
  /** Layers to outline on the block: m below the surface, top and bottom (the pointer's own pick wins). */
  highlight(r: [number, number] | null): void;
  labels(on: boolean): void;
  view(mode: number): void;
  /** An hour's layers from the surface down (this hour's by default). */
  layers(h?: number): CourseLayer[];
  /** The layer the model rates weakest (index into layers()) under its own weight, or under a person; -1 none. */
  weakest(under?: "own" | "person"): number;
  kindName(kind: number, cause: number): string;
  /** Each layer's strength against the pull of the snow above it at an hour: the model's natural index from the GPU
   * load test, with nothing added on top, from the surface down (rated false where the model doesn't rate it). */
  rate(h: number, opts?: { angle?: number; extra?: number; line?: number }): Promise<Rated[]>;
  /** The research page's load test at the hour on the screen ("weight": weight on top until a layer gives and the slab
   * slides), its load grown over `seconds`; what it found, or null. */
  test(kind: "weight" | "skier" | "remote", seconds?: number): Promise<{ phase: string; layer: number; failDepth: number; target: number; text: string } | null>;
  /** The test running: its phase, the load on now (kg/m² for weight), what will give, and each layer's index with that
   * load (the frame's own ratings), from the surface down; or null. */
  testState(): { kind: string; phase: string; shown: number; target: number; layer: number; failDepth: number; results: { rated: boolean; natural: number; top: number; dz: number }[] } | null;
  stopTest(): void;
  /** An hour's reading of the model by name (data.ts's step fields: "natural_min", "skier_min", "depth_m", ...). */
  at(h: number, name: string): number;
  /** The slope's steepness, degrees. */
  slopeDeg(): number;
  pose(): CoursePose | null;
  onFrame(cb: (() => void) | null): void;
}

/** A layer as the load test rates it (loadtest.ts's LayerResult; `natural` is its index with nothing on top). */
export interface Rated {
  rated: boolean;
  natural: number;
  skier: number; // -1 where the skier index doesn't look at the layer
  breakWeight: number; // kg/m2 on top that brings it to 1; 0 if already there; -1 if none up to 4,096
  breakLine: number; // N/m that brings its skier index to 1; -1 where not looked at
  top: number; // m below the surface
  dz: number;
  rc: number; // m: the crack length that spreads on this slope
  propLine: number; // N/m: a person's load that fails a stretch that long (-1: not up to MAX_LINE)
  rcFlat: number;
  propLineFlat: number; // the same on flat ground
  collapse: number; // m the slab drops when the layer collapses
  slideDeg: number; // the slope a slab on this layer slides on once it is broken
}

export interface MadePart {
  spell: string;
  from_h: number;
  to_h: number;
  kind: string;
  name: string;
  days: number;
  snow_kg_m2: number;
  rain_kg_m2: number;
  t_mean_c: number;
  t_min_c: number;
  t_max_c: number;
  cloud: number; // the days' mean cloud cover, 0 to 1
  wind_max_m_s: number;
}

export interface Mark {
  depth: number; // m below the surface, where it points on the block's edge
  label: string;
  on: boolean;
}

export interface LessonCtx {
  engine: CourseEngine;
  /** Put HTML in the story card; returns the card, for its buttons. */
  card(html: string): HTMLElement;
  /** The diagram panel: the block's layers with these parts bracketed (null hides it). */
  diagram(parts: Part[] | null, title?: string, sub?: string): void;
  marks(list: Mark[] | null): void;
  sketch(svg: string | null): void;
  /** Ease the camera to a view over `seconds` (a fly-in from far off eases in the logarithm of distance). */
  fly(to: { yaw: number; pitch: number; dist: number }, seconds: number, from?: { yaw: number; pitch: number; dist: number }): Promise<void>;
  /** Run the winter on to an hour at so many hours a second, calling back each frame; resolves false if stopped. */
  play(to: number, perSecond: number, tick?: (h: number) => void): Promise<boolean>;
  stop(): void;
  next(): void;
  back(): void;
  finish(): void;
  /** Call back when the units switch (for a drawing with a scale; the words switch by themselves). Dropped as the step
   * is left. */
  onUnits(f: () => void): void;
  /** The step's place: the lesson's rail and its eyebrow. */
  eyebrow: string;
}

export interface LessonStep {
  rail: string;
  enter(ctx: LessonCtx): void | Promise<void>;
  leave?(ctx: LessonCtx): void;
}

export interface Lesson {
  n: number;
  /** The case and hour the lesson opens on (a made-up winter's id in `made`), set while the course map covers the view. */
  at: { id: string; hour: number; made?: string; settings?: Record<string, number> };
  steps: LessonStep[];
}

const LESSONS: Record<number, Lesson> = {
  1: lesson1, 2: lesson2, 3: lesson3, 4: lesson4, 5: lesson5, 6: lesson6, 7: lesson7,
  8: lesson8, 9: lesson9, 10: lesson10, 11: lesson11, 12: lesson12, 13: lesson13, 14: lesson14, [FINAL]: finalChallenge,
};
/** "1", "1 and 2", "1, 2 and 3". */
const andList = (xs: (string | number)[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const KEY = "snowcourse.v1";
/** The lessons' thumbnails' version (checks/thumbs.mjs renders them): bumped when they're redone, so browsers fetch them again. */
const THUMBS_V = 3;
const BASE_VIEW = { yaw: 18, pitch: 6, dist: 3.6 };

interface Saved {
  done: number[];
  at: { lesson: number; step: number } | null;
}

function loadSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (v && Array.isArray(v.done)) return { done: v.done.filter((n: unknown) => typeof n === "number"), at: v.at ?? null };
  } catch {
    // a browser that won't keep it, or an old shape: start afresh
  }
  return { done: [], at: null };
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage refused (private mode, full): progress is just not kept
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

function project(vp: Float32Array, p: [number, number, number], W: number, H: number): [number, number] | null {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  if (w <= 1e-4) return null;
  return [((x / w) * 0.5 + 0.5) * W, (0.5 - (y / w) * 0.5) * H];
}

export function startCourse(engine: CourseEngine, params: URLSearchParams) {
  const style = document.createElement("style");
  style.textContent = COURSE_CSS;
  document.head.appendChild(style);
  document.body.classList.add("learn");
  document.title = COURSE_NAME;
  engine.labels(false);

  const root = el("div", "");
  root.id = "course";
  const shade = el("div", "c-shade");
  const marksSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  marksSvg.setAttribute("class", "c-marks");
  const tags = el("div", "c-tags");
  const sketchBox = el("div", "c-sketch glass");
  const top = el("div", "c-top");
  const brand = el("div", "c-brand", `<b>${COURSE_NAME}</b><span class="c-chip"></span>`);
  const steps = el("nav", "c-steps glass");
  steps.setAttribute("aria-label", "The lesson's steps");
  const topr = el("div", "c-topr", `<button type="button" class="c-btn-s" data-glossary popovertarget="c-gloss">Glossary</button>${switchHtml()}<button type="button" class="c-btn-s" data-act="map" aria-label="Course map"><span class="c-long">Course map</span><span class="c-short">Map</span></button>`);
  const mapBtn = topr.querySelector<HTMLButtonElement>("[data-act=map]")!;
  top.append(brand, steps, topr);
  const card = el("section", "c-card glass");
  card.setAttribute("aria-live", "polite");
  const panel = el("aside", "c-panel glass");
  const map = el("div", "c-map");
  // the glossary: a popover (the browser closes it on Escape or a tap outside), its list rewritten for each lesson
  const gloss = el("div", "c-gloss glass", `<div class="c-gloss-h"><b>Glossary</b><button type="button" class="c-gloss-x" popovertarget="c-gloss" popovertargetaction="hide" aria-label="Close the glossary">✕</button></div><div class="c-gloss-list"></div>`);
  gloss.id = "c-gloss";
  gloss.setAttribute("popover", "");
  gloss.setAttribute("role", "dialog");
  gloss.setAttribute("aria-label", "Glossary");
  const glossList = gloss.querySelector<HTMLElement>(".c-gloss-list")!;
  // a linked word in a card opens the glossary at its entry, marked; the Glossary button opens it at the top
  const showTerm = (key: string) => {
    if (!gloss.matches(":popover-open")) gloss.showPopover();
    glossList.querySelectorAll(".c-ge.on").forEach((e) => e.classList.remove("on"));
    const e = glossList.querySelector<HTMLElement>(`.c-ge[data-term="${key}"]`);
    if (!e) return;
    e.classList.add("on");
    glossList.scrollTop += e.getBoundingClientRect().top - glossList.getBoundingClientRect().top - 6;
  };
  card.addEventListener("click", (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>(".c-term");
    if (t?.dataset.term) showTerm(t.dataset.term);
  });
  // closing leaves it at the top, unmarked (while it still shows: a hidden list keeps its scroll but can't be moved)
  gloss.addEventListener("beforetoggle", (ev) => {
    if ((ev as Event & { newState?: string }).newState !== "closed") return;
    glossList.scrollTop = 0;
    glossList.querySelectorAll(".c-ge.on").forEach((e) => e.classList.remove("on"));
  });
  root.append(shade, marksSvg, tags, sketchBox, top, card, panel, map, gloss);
  document.body.appendChild(root);

  const saved = loadSaved();
  let lesson: Lesson | null = null;
  let stepIx = 0;
  let marks: Mark[] = [];
  let parts: Part[] | null = null;
  let flyGen = 0;

  // ------------------------------------------------------------ framing: the block sits in what the cards leave free
  const phone = () => window.innerWidth <= 700;
  const insets = () => {
    if (!lesson) return null;
    const W = window.innerWidth;
    const Hh = window.innerHeight;
    const c = card.getBoundingClientRect();
    const p = panel.hidden ? null : panel.getBoundingClientRect();
    const sk = sketchBox.classList.contains("on");
    if (phone()) return { l: 0, r: 0, t: 52, b: Math.max(0, Hh - c.top) + 8 };
    return { l: c.right + 10, r: p && p.width > 0 && !sk ? W - p.left + 10 : 20, t: 60, b: 16 };
  };
  const reframe = () => {
    engine.inset(insets());
    placeSketch();
  };
  const ro = new ResizeObserver(reframe);
  ro.observe(card);
  ro.observe(panel);
  window.addEventListener("resize", reframe);

  // ------------------------------------------------------------ the top bar on one line: the step names go to dots
  // (always on a phone), then the gaps narrow, then, if the bar still runs off the screen, the course's name goes
  const fitTop = () => {
    top.classList.remove("c-tight", "c-bare");
    top.classList.toggle("c-dots", phone());
    const over = () => {
      const pad = parseFloat(getComputedStyle(top).paddingRight) || 0;
      return topr.getBoundingClientRect().right > top.getBoundingClientRect().right - pad + 0.5;
    };
    for (const c of ["c-dots", "c-tight", "c-bare"]) if (over()) top.classList.add(c);
  };
  window.addEventListener("resize", fitTop);
  // the bar sits over the course map, so the units switch works there too; once the map scrolls, a band behind the bar
  map.addEventListener("scroll", () => top.classList.toggle("c-over", map.scrollTop > 2), { passive: true });

  // ------------------------------------------------------------ the marks on the block's edge
  let lastMarkKey = "";
  const placeMarks = () => {
    const p = engine.pose();
    if (!p || !marks.length || !lesson) {
      if (lastMarkKey !== "") {
        marksSvg.innerHTML = "";
        tags.innerHTML = "";
        lastMarkKey = "";
      }
      return;
    }
    const key = `${Array.from(p.vp, (v) => v.toFixed(4)).join(",")}|${marks.map((m) => `${m.label}${m.on}${m.depth}`).join(";")}|${p.width}x${p.height}`;
    if (key === lastMarkKey) return;
    lastMarkKey = key;
    const at = (u: number, s: number, w: number): [number, number, number] => [u, (w - s * p.sinS) / p.cosS, s];
    const mid = (p.floor + p.H) / 2;
    const corners: [number, number][] = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    let left: [number, number] = corners[0];
    let right: [number, number] = corners[0];
    let lx = Infinity;
    let rx = -Infinity;
    for (const c of corners) {
      const q = project(p.vp, at(c[0], c[1], mid), p.width, p.height);
      if (!q) continue;
      if (q[0] < lx) [lx, left] = [q[0], c];
      if (q[0] > rx) [rx, right] = [q[0], c];
    }
    if (!Number.isFinite(lx)) return;
    const ins = insets() ?? { l: 0, r: 0, t: 0, b: 0 };
    // the tags first, to measure them: they go on the side of the block with room for them, else the roomier side
    tags.innerHTML = "";
    const els = marks.map((m) => {
      const t = el("div", `c-tag${m.on ? " on" : ""}`, m.label);
      tags.appendChild(t);
      return t;
    });
    applyUnits(tags);
    const need = Math.max(...els.map((t) => t.offsetWidth)) + 42;
    const roomR = p.width - ins.r - rx;
    const roomL = lx - ins.l;
    const side = roomR >= need ? 1 : roomL >= need ? -1 : roomR >= roomL ? 1 : -1;
    const edge = side < 0 ? left : right;
    const items: { m: Mark; q: [number, number]; t: HTMLElement }[] = [];
    marks.forEach((m, k) => {
      const w = Math.max(p.floor, Math.min(p.H, p.H - m.depth));
      const q = project(p.vp, at(edge[0], edge[1], w), p.width, p.height);
      if (q) items.push({ m, q, t: els[k] });
      else els[k].remove();
    });
    // spread down the screen so the tags never overlap
    items.sort((a, b) => a.q[1] - b.q[1]);
    const hTag = 26;
    let prev = -Infinity;
    const ys = items.map((x) => {
      const y = Math.max(x.q[1] - hTag / 2, prev + hTag + 4);
      prev = y;
      return y;
    });
    let svg = "";
    items.forEach((x, i) => {
      const t = x.t;
      const tw = t.offsetWidth;
      // kept on the screen, inside what the cards leave free
      const tx = Math.max(ins.l + 4, Math.min(p.width - ins.r - 4 - tw, side < 0 ? x.q[0] - 34 - tw : x.q[0] + 34));
      t.style.transform = `translate(${Math.round(tx)}px, ${Math.round(ys[i])}px)`;
      const ex = side < 0 ? tx + tw : tx;
      const ey = ys[i] + hTag / 2;
      const c = x.m.on ? "#ffd27a" : "rgba(255,255,255,0.85)";
      svg += `<path d="M${ex},${ey} L${x.q[0] + side * 6},${x.q[1]}" stroke="rgba(0,0,0,.45)" stroke-width="3.2" fill="none"/>`;
      svg += `<path d="M${ex},${ey} L${x.q[0] + side * 6},${x.q[1]}" stroke="${c}" stroke-width="1.3" fill="none"/>`;
      svg += `<circle cx="${x.q[0] + side * 3}" cy="${x.q[1]}" r="3.2" fill="${c}" stroke="rgba(0,0,0,.5)"/>`;
    });
    marksSvg.innerHTML = svg;
  };
  engine.onFrame(placeMarks);

  // ------------------------------------------------------------ the sketch, framed in the free part of the screen
  function placeSketch() {
    if (!sketchBox.classList.contains("on")) return;
    const ins = insets() ?? { l: 0, r: 0, t: 0, b: 0 };
    const W = window.innerWidth;
    const Hh = window.innerHeight;
    const freeW = W - ins.l - ins.r;
    const freeH = Hh - ins.t - ins.b;
    const w = Math.max(240, Math.min(620, freeW - 32, (freeH - 40) * 1.55));
    sketchBox.style.width = `${w}px`;
    sketchBox.style.left = `${ins.l + (freeW - w) / 2}px`;
    sketchBox.style.top = `${ins.t + Math.max(8, (freeH - w / 1.55 - 30) / 2)}px`;
  }

  // ------------------------------------------------------------ the camera
  const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const fly: LessonCtx["fly"] = (to, seconds, from) => {
    const gen = ++flyGen;
    const a = from ?? { ...engine.cam };
    if (from) Object.assign(engine.cam, from);
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = (now: number) => {
        if (gen !== flyGen) return resolve();
        const x = Math.min(1, (now - t0) / (seconds * 1000));
        const e = ease(x);
        engine.cam.dist = Math.exp(Math.log(a.dist) + (Math.log(to.dist) - Math.log(a.dist)) * e);
        engine.cam.pitch = a.pitch + (to.pitch - a.pitch) * e;
        engine.cam.yaw = a.yaw + (to.yaw - a.yaw) * e;
        if (x < 1) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
  };
  // a drag on the block takes the camera back from a flight
  engine.canvas.addEventListener("pointerdown", () => flyGen++);

  // ------------------------------------------------------------ the winter running on
  let playGen = 0;
  const play: LessonCtx["play"] = (to, perSecond, tick) => {
    const gen = ++playGen;
    const from = engine.hour();
    const t0 = performance.now();
    const span = Math.abs(to - from);
    return new Promise((resolve) => {
      const step = (now: number) => {
        if (gen !== playGen) return resolve(false);
        const done = Math.min(span, ((now - t0) / 1000) * perSecond);
        const h = from + Math.sign(to - from) * done;
        engine.setHour(h);
        tick?.(h);
        if (done < span) requestAnimationFrame(step);
        else resolve(true);
      };
      requestAnimationFrame(step);
    });
  };

  // ------------------------------------------------------------ the lesson player
  const ctx: LessonCtx = {
    engine,
    eyebrow: "",
    card(html) {
      card.innerHTML = html;
      applyUnits(card);
      linkTerms(card);
      card.scrollTop = 0;
      card.querySelectorAll<HTMLElement>("[data-act]").forEach((b) => b.addEventListener("click", () => act(b.dataset.act!)));
      return card;
    },
    diagram(p, title = "The same snow, as a diagram", sub = "Each layer by depth below the surface") {
      parts = p;
      lastDiagram = { title, sub };
      if (!p) {
        panel.hidden = true;
        reframe();
        return;
      }
      const runs = runsOf(engine.layers(), engine.kindName);
      panel.hidden = false;
      panel.innerHTML = `<h3>${title}</h3><div class="sub">${sub}</div>${diagramSvg(runs, { w: 312, h: 330, parts: p })}${legendHtml(runs)}`;
      reframe();
    },
    marks(list) {
      marks = list ?? [];
      lastMarkKey = "-";
      placeMarks();
    },
    sketch(svg) {
      sketchBox.classList.toggle("on", !!svg);
      sketchBox.innerHTML = svg ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:14px">On a slope</b><span class="c-drawn">Drawing</span></div>${svg}` : "";
      reframe();
    },
    fly,
    play,
    onUnits: (f) => void unitHooks.push(f),
    stop: () => void playGen++,
    next: () => go(stepIx + 1),
    back: () => (stepIx > 0 ? go(stepIx - 1) : showMap()),
    finish() {
      if (lesson && !saved.done.includes(lesson.n)) saved.done.push(lesson.n);
      saved.at = null;
      save(saved);
      showMap();
    },
  };

  function act(a: string) {
    if (a === "map") showMap();
    else if (a === "next") ctx.next();
    else if (a === "back") ctx.back();
    else if (a === "done-map") ctx.finish();
    else if (a === "done-next") {
      // done, and straight on to the next built lesson
      const n = lesson?.n ?? 0;
      if (lesson && !saved.done.includes(lesson.n)) saved.done.push(lesson.n);
      saved.at = null;
      save(saved);
      const next = nextLesson(n);
      if (next && LESSONS[next.n]) void openLesson(next.n, 0);
      else showMap();
    }
  }
  mapBtn.addEventListener("click", () => showMap());

  // ------------------------------------------------------------ the units switch: the words in place, the scales redrawn
  let unitHooks: (() => void)[] = [];
  let lastDiagram = { title: "", sub: "" };
  const switchTo = (u: Units) => {
    setUnits(u, root);
    topr.querySelectorAll<HTMLButtonElement>("[data-units]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.units === u)));
    if (parts && !panel.hidden) ctx.diagram(parts, lastDiagram.title, lastDiagram.sub);
    lastMarkKey = "-";
    placeMarks();
    for (const f of unitHooks) f();
  };
  topr.querySelectorAll<HTMLButtonElement>("[data-units]").forEach((b) => b.addEventListener("click", () => switchTo(b.dataset.units as Units)));

  function rail() {
    if (!lesson) return;
    steps.innerHTML = "";
    lesson.steps.forEach((s, i) => {
      const b = el("button", i === stepIx ? "on" : i < stepIx ? "done" : "", s.rail) as HTMLButtonElement;
      b.type = "button";
      b.setAttribute("aria-current", i === stepIx ? "step" : "false");
      b.disabled = i > stepIx;
      b.addEventListener("click", () => go(i));
      steps.appendChild(b);
    });
    fitTop();
  }

  function go(i: number) {
    if (!lesson) return;
    if (i >= lesson.steps.length) return ctx.finish();
    lesson.steps[stepIx]?.leave?.(ctx);
    unitHooks = [];
    playGen++;
    engine.stopTest();
    stepIx = Math.max(0, i);
    saved.at = { lesson: lesson.n, step: stepIx };
    save(saved);
    ctx.marks(null);
    ctx.sketch(null);
    engine.highlight(null);
    rail();
    void lesson.steps[stepIx].enter(ctx);
    reframe();
  }

  async function openLesson(n: number, step = 0) {
    const l = LESSONS[n];
    if (!l) return;
    lesson = l;
    const info = UNITS.flatMap((u) => u.lessons).find((x) => x.n === n);
    ctx.eyebrow = n === FINAL ? "Final challenge" : `Lesson ${n} · ${info?.title ?? ""}`;
    brand.querySelector(".c-chip")!.textContent = n === FINAL ? "Final challenge" : `Lesson ${n} of ${UNITS.flatMap((u) => u.lessons).length}`;
    await engine.setCase(l.at.id, l.at.hour, { made: l.at.made, settings: l.at.settings });
    map.hidden = true;
    top.classList.remove("c-over");
    glossList.innerHTML = glossaryHtml(n);
    glossList.scrollTop = 0;
    steps.hidden = false;
    card.hidden = false;
    mapBtn.hidden = false;
    stepIx = Math.min(step, l.steps.length - 1);
    if (stepIx > 0) Object.assign(engine.cam, BASE_VIEW);
    go(stepIx);
  }

  // ------------------------------------------------------------ the course map
  function showMap() {
    flyGen++;
    playGen++;
    if (lesson) lesson.steps[stepIx]?.leave?.(ctx);
    unitHooks = [];
    engine.stopTest();
    lesson = null;
    ctx.marks(null);
    ctx.sketch(null);
    ctx.diagram(null);
    engine.highlight(null);
    engine.inset(null);
    steps.hidden = true;
    card.hidden = true;
    mapBtn.hidden = true;
    brand.querySelector(".c-chip")!.textContent = "Course";
    glossList.innerHTML = glossaryHtml(null);
    glossList.scrollTop = 0;
    fitTop();
    const all = UNITS.flatMap((u) => u.lessons);
    const resume = saved.at && LESSONS[saved.at.lesson] ? saved.at : null;
    const nextN = resume?.lesson ?? all.find((l) => l.built && !saved.done.includes(l.n))?.n ?? (FINAL_INFO.built && !saved.done.includes(FINAL) ? FINAL : 1);
    const lc = (l: LessonInfo) => {
      const done = saved.done.includes(l.n);
      const on = l.n === nextN;
      return `<button type="button" class="c-lc glass${on ? " on" : ""}" data-lesson="${l.n}" ${l.built ? "" : "disabled"}>
        <img src="course/thumb-${l.n}.jpg?v=${THUMBS_V}" alt="" loading="lazy">
        ${l.short ? `<span class="c-badge short">Short path</span>` : ""}
        ${done ? `<span class="c-badge done">Done</span>` : l.built ? "" : `<span class="c-badge todo">Not built yet</span>`}
        <span class="c-lt"><span><span style="color:#9fb3c8">${l.n}.</span> ${l.title}</span><small>${l.minutes} min</small></span></button>`;
    };
    map.innerHTML = `<div class="c-map-in">
      <h1>How avalanches happen, one experiment at a time</h1>
      <p class="c-lead">Four units, fourteen lessons and a final challenge. Each lesson is one experiment on a block of snow built hour by hour from real mountain weather. About 70 minutes, in sittings as short as you like.</p>
      <div class="c-go"><button type="button" class="c-primary" data-lesson="${nextN}">▶ ${resume ? "Continue" : saved.done.includes(nextN) ? "Again" : saved.done.length ? "Next lesson" : "Start"}: ${nextN === FINAL ? "the final challenge" : `lesson ${nextN}`}</button>
        <span style="font-size:13px;color:#9fb3c8">${all.every((l) => l.built) ? "All fourteen lessons and the final challenge are built." : `Lessons ${andList(all.filter((l) => l.built).map((l) => l.n))} are built so far.`} Your progress stays in this browser.</span></div>
      ${UNITS.map((u, i) => `<div class="c-unit"><div><div class="c-um">Unit ${i + 1} · ${u.minutes} min</div><h2>${u.title}</h2></div><div class="c-cards">${u.lessons.map(lc).join("")}</div></div>`).join("")}
      <div class="c-unit"><div><div class="c-um" style="color:#ffd27a">Then · ${FINAL_INFO.minutes} min</div><h2>Final challenge</h2></div><div class="c-cards"><button type="button" class="c-lc glass${nextN === FINAL ? " on" : ""}" data-lesson="${FINAL}" ${FINAL_INFO.built ? "" : "disabled"}><img src="course/thumb-final.jpg?v=${THUMBS_V}" alt="" loading="lazy">${saved.done.includes(FINAL) ? `<span class="c-badge done">Done</span>` : FINAL_INFO.built ? "" : `<span class="c-badge todo">Not built yet</span>`}<span class="c-lt"><span>${FINAL_INFO.title}</span><small>${FINAL_INFO.minutes} min</small></span></button></div></div>
      <div class="c-unit"><div><div class="c-um">Any time</div><h2>Free mode</h2></div><div class="c-cards"><a class="c-lc glass" href="?lab" data-free><img src="course/thumb-free.jpg?v=${THUMBS_V}" alt="" loading="lazy"><span class="c-lt"><span>The snow lab</span><small>no lessons</small></span><span class="c-ld">The block on its own: any winter, any weather, any load.</span></a></div></div>
      <p class="c-foot">A start, not a course: take one with field days.</p>
    </div>`;
    map.hidden = false;
    top.classList.toggle("c-over", map.scrollTop > 2);
    map.querySelectorAll<HTMLButtonElement>("[data-lesson]").forEach((b) =>
      b.addEventListener("click", () => {
        const n = Number(b.dataset.lesson);
        void openLesson(n, resume && resume.lesson === n ? resume.step : 0);
      }),
    );
    // the view behind the map: the first lesson's block from far off, still
    Object.assign(engine.cam, { yaw: 50, pitch: 24, dist: 160 });
  }

  // ?learn&lesson=1&step=2 opens a lesson at a step (the checks use it)
  const want = params.get("lesson") === "final" ? FINAL : Number(params.get("lesson"));
  if (want && LESSONS[want]) void openLesson(want, Number(params.get("step") ?? 0));
  else showMap();

  // for checks/learn.mjs
  (window as unknown as { __course: unknown }).__course = {
    state: () => ({ lesson: lesson?.n ?? null, step: stepIx, rail: lesson?.steps[stepIx]?.rail ?? null, saved: loadSaved(), parts, marks, cam: { ...engine.cam } }),
    open: (n: number, step = 0) => openLesson(n, step),
    map: () => showMap(),
    act,
    engine,
    units: (u: Units) => switchTo(u),
  };
}
