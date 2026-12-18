// Labels on the block, as on an annotated photo of a snow pit: each run of layers of one kind is named beside the
// block with a line to it, the weakest layer is marked, and the marks on and round the block are named too (the
// reported slab's tape, the stake's measured depth, the load, the plane that gave). They are the page's own text over
// the canvas, so they cost the GPU nothing and stay sharp, and they follow the block as the camera turns and the
// layers change.

import type { Manifest, Run } from "./data";
import type { LayerResult } from "./loadtest";
import type { V3 } from "./mat";

export const KIND_COLOURS = ["#a8d3f0", "#5b9bd5", "#1f4e9c", "#e07b39", "#7fc97f", "#111111", "#bbbbbb", "#c0399a"]; // the last: surface hoar
const CRUSTS = ["crust", "rain crust", "sun crust", "melt-freeze crust"]; // by the model's tag of what wetted it
const TAPE = "#d0201a"; // the reported slab's tape, as scene.wgsl draws it
const LEAD = 26; // px from the block's edge to its labels
const EDGE = 8; // px kept clear of the screen's edges and the page's panels
const GAP = 3; // px between labels

/** Where a piece that slid now is: m down the slope, m back into it (main.ts's slidePose). */
export interface Pose {
  sl: number;
  drop: number;
}

/** Layers i0 to i1 of a step's stack (0 = the surface), from `top` to `bottom` m below the snow's surface. */
export interface Band {
  top: number;
  bottom: number;
  i0: number;
  i1: number;
  kind: number;
  cause: number;
}

export interface LabelInput {
  run: Run;
  manifest: Manifest;
  step: number;
  view: number; // 0 snow, 1 layer kinds, 2 strength margin
  vp: Float32Array;
  eye: V3;
  width: number; // the canvas, CSS px
  height: number;
  sinS: number;
  cosS: number;
  H: number; // the block's height (m)
  floor: number; // the pit's floor: the top of the base layer (m)
  // between two steps as the record plays: the step's own layers are drawn at the thicknesses they have that far on,
  // under snow coming in (m thick) that is not yet a layer of the step's (main.ts, between)
  drawnDz?: (i: number) => number;
  above?: number;
  aboveCodes?: number[]; // the kind-and-cause codes of that snow's layers, from the surface down
  aboveDz?: number[]; // and their thickness as drawn (m)
  results: LayerResult[] | null; // this step's layers rated as the margin view shows them, or null
  skierIndex: boolean; // the margin shown is the skier index's
  weakLayer: number; // the layer the margin view shows weakest (-1 none)
  gave: { depth: number; pose: Pose } | null; // a load test that gave: the plane's depth, and where the slab now is
  load: { text: string; uh: number; sh: number; w0: number; w1: number; pose: Pose | null } | null; // what is on top
  tape: [number, number] | null; // depths of the reported slab's tape (m below the surface)
  stake: { w: number; text: string } | null; // the stake's mark (m above the bottom)
  released: { w0: number; w1: number; text: string; pose: Pose } | null; // a slab the model let go, sliding off
  hoverBand: Band | null;
  obstacles: DOMRect[]; // the page's own panels
}

interface Item {
  html: string;
  cls: string;
  width: number;
  anchors: [number, number][];
  want: number; // the centre y it would sit at
  near: boolean; // set beside its own anchor when that is on the other side from the block's labels
  prio: number;
  band: Band | null;
  slid: boolean; // on the slab that slid off in a load test (or that the model let go)
  x: number; // laid out: the edge next to the block (right edge on the left, left edge on the right)
  y: number;
  side: number; // -1 left of the block, 1 right
}

export function runName(m: Manifest, kind: number, cause: number): string {
  if (kind === 7) return cause === 4 ? "surface hoar, placed by hand" : "surface hoar";
  // snow the wind laid on the slope (cause 5: the teaching wind rule, or the transport model's share) is a wind slab;
  // snow the wind packed where it fell is told apart from it
  if (kind === 2) return cause === 5 ? "wind slab" : "wind-packed snow";
  return kind === 5 ? (CRUSTS[cause] ?? "crust") : m.kinds[kind];
}

/** A run's age, from its youngest layer to its oldest: "5 hours", "3–9 days". */
export function ageWords(h0: number, h1: number): string {
  if (h1 < 36) {
    const a = Math.max(1, Math.round(h0));
    const b = Math.max(1, Math.round(h1));
    return a === b ? (a === 1 ? "1 hour" : `${a} hours`) : `${a}–${b} hours`;
  }
  const a = Math.round(h0 / 24);
  const b = Math.round(h1 / 24);
  return a === b ? `${a} days` : `${a}–${b} days`;
}

function depthWords(a: number, b: number): string {
  const one = (d: number) => (d < 1 ? `${Math.round(d * 100)} cm` : `${+d.toFixed(2)} m`);
  if (Math.abs(a - b) < 0.005) return one(a);
  if (a >= 1 && b >= 1) return `${+a.toFixed(2)} to ${+b.toFixed(2)} m`;
  if (a < 1 && b < 1) return `${Math.round(a * 100)} to ${Math.round(b * 100)} cm`;
  return `${one(a)} to ${one(b)}`;
}

/** The strength margin view's colours (scene.wgsl's marginColour), as the legend shows them. */
export function marginColour(v: number): string {
  const red = [0.86, 0.12, 0.1];
  const orange = [0.97, 0.52, 0.12];
  const yellow = [0.98, 0.86, 0.25];
  const green = [0.45, 0.8, 0.42];
  const teal = [0.3, 0.66, 0.78];
  const mix = (a: number[], b: number[], t: number) => a.map((x, k) => x + (b[k] - x) * t);
  let c = red;
  if (v > 1 && v < 1.5) c = mix(orange, yellow, (v - 1) / 0.5);
  else if (v >= 1.5 && v < 2.5) c = mix(yellow, green, v - 1.5);
  else if (v >= 2.5) c = mix(green, teal, Math.min(1, (v - 2.5) / 3));
  return `rgb(${c.map((x) => Math.round(x * 255)).join(",")})`;
}

function indexWords(v: number): string {
  return v >= 10 ? v.toFixed(1) : v.toFixed(2);
}

function project(vp: Float32Array, p: V3, W: number, H: number): [number, number] | null {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  if (w <= 1e-4) return null;
  return [(x / w * 0.5 + 0.5) * W, (0.5 - (y / w) * 0.5) * H];
}

/** Tops for labels of height h, in order, as near the wanted tops as they can go without overlapping, within lo..hi:
 * overlapping labels are gathered into groups, each group centred on its labels' wanted places. */
export function spread(want: number[], h: number, lo: number, hi: number): number[] {
  const step = h + GAP;
  const groups: { first: number; n: number; top: number }[] = [];
  const place = (g: { first: number; n: number; top: number }) => {
    let sum = 0;
    for (let k = 0; k < g.n; k++) sum += want[g.first + k] - k * step;
    g.top = Math.max(lo, Math.min(hi - g.n * step + GAP, sum / g.n));
  };
  for (let i = 0; i < want.length; i++) {
    const g = { first: i, n: 1, top: 0 };
    place(g);
    groups.push(g);
    while (groups.length > 1) {
      const a = groups[groups.length - 2];
      const b = groups[groups.length - 1];
      if (a.top + a.n * step <= b.top + 0.01) break;
      a.n += b.n;
      groups.pop();
      place(a);
    }
  }
  const out: number[] = [];
  for (const g of groups) for (let k = 0; k < g.n; k++) out.push(g.top + k * step);
  return out;
}

export class Labels {
  private readonly halo: SVGPathElement;
  private readonly line: SVGPathElement;
  private readonly dots: SVGPathElement;
  private readonly pool: HTMLElement[] = [];
  private placed: Item[] = [];
  private labelH = 20;
  private side = -1; // the side the block's labels were on last
  private dropped: { text: string; why: string }[] = []; // what was left out last time, and why
  private lastLines = "";
  private lastDots = "";
  private readonly measure = document.createElement("canvas").getContext("2d")!;
  private readonly widths = new Map<string, number>();

  constructor(private readonly root: HTMLElement) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("aria-hidden", "true");
    const path = (cls: string) => {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("class", cls);
      svg.append(p);
      return p;
    };
    this.halo = path("halo");
    this.line = path("line");
    this.dots = path("dots");
    root.append(svg);
  }

  show(on: boolean) {
    this.root.hidden = !on;
    if (!on) this.placed = [];
  }

  /** The label at a point of the page (CSS px), if there is one. */
  hit(x: number, y: number): Item | null {
    for (const it of this.placed) {
      const x0 = it.side < 0 ? it.x - it.width : it.x;
      if (x >= x0 - 2 && x <= x0 + it.width + 2 && y >= it.y - 2 && y <= it.y + this.labelH + 2) return it;
    }
    return null;
  }

  /** What the labels say and where they stand now, and what was left out, for checks/labels.mjs. */
  state() {
    return {
      shown: this.placed.map((it) => ({
        text: it.html.replace(/<[^>]+>/g, ""), cls: it.cls, side: it.side, x: it.x, y: it.y, w: it.width, h: this.labelH,
        anchors: it.anchors, band: it.band, slid: it.slid,
      })),
      dropped: this.dropped,
    };
  }

  private textWidth(t: string, px: number, bold = false): number {
    const k = `${px}${bold ? "b" : ""}|${t}`;
    let w = this.widths.get(k);
    if (w === undefined) {
      if (this.widths.size > 600) this.widths.clear();
      this.measure.font = `${bold ? "600 " : ""}${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      w = this.measure.measureText(t).width;
      this.widths.set(k, w);
    }
    return w;
  }

  update(a: LabelInput) {
    const W = a.width;
    const Hh = a.height;
    const phone = W <= 700;
    const h = phone ? 17 : 20;
    const font = phone ? 11 : 12;
    const pad = phone ? 10 : 14;
    const lead = phone ? 18 : LEAD;
    this.labelH = h;
    const proj = (p: V3) => project(a.vp, p, W, Hh);
    const at = (u: number, s: number, w: number, pose: Pose | null): V3 => {
      const ss = s + (pose ? pose.sl * a.cosS : 0);
      const ww = w - (pose ? pose.drop : 0);
      return [u, (ww - ss * a.sinS) / a.cosS, ss];
    };

    // the block on the screen: how far it reaches, and its edges, left and right, half way up
    const lo = a.floor;
    const hiW = Math.max(a.H, lo + 0.02);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const reach = (p: [number, number] | null) => {
      if (!p) return;
      minX = Math.min(minX, p[0]);
      maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    };
    const corners: [number, number][] = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    let leftEdge = corners[0];
    let rightEdge = corners[0];
    let lx = Infinity;
    let rx = -Infinity;
    for (const [u, s] of corners) {
      reach(proj(at(u, s, lo, null)));
      reach(proj(at(u, s, hiW, null)));
      if (a.gave) reach(proj(at(u, s, hiW, a.gave.pose)));
      const m = proj(at(u, s, (lo + hiW) / 2, null));
      if (m && m[0] < lx) {
        lx = m[0];
        leftEdge = [u, s];
      }
      if (m && m[0] > rx) {
        rx = m[0];
        rightEdge = [u, s];
      }
    }
    if (!Number.isFinite(minX)) return this.render([], h);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    // how wide on the screen the face is that the camera sees beside each side's edge
    const faceWidth = (s: number) => {
      const [ue, se] = s < 0 ? leftEdge : rightEdge;
      const uSeen = Math.sign(ue) * (a.eye[0] - ue) > 0;
      const sSeen = Math.sign(se) * (a.eye[2] - se) > 0;
      const mid = (lo + hiW) / 2;
      const p = proj(at(ue, se, mid, null));
      const q = sSeen && !uSeen ? proj(at(-ue, se, mid, null)) : uSeen && !sSeen ? proj(at(ue, -se, mid, null)) : null;
      return p && q ? Math.abs(q[0] - p[0]) : 0;
    };
    // after a load test the slab lies in front of what is left of the block: a point either one hides is not pointed at
    // (boxes in the slope's frame: across, along the ground, and w normal to the slope)
    const toSlope = (p: V3) => [p[0], p[2], p[1] * a.cosS + p[2] * a.sinS];
    const hiders: { lo: number[]; hi: number[] }[] = [];
    if (a.gave) {
      const wp = a.H - a.gave.depth;
      const ds = a.gave.pose.sl * a.cosS;
      hiders.push({ lo: [-0.5, -0.5, 0], hi: [0.5, 0.5, wp] });
      hiders.push({ lo: [-0.5, -0.5 + ds, wp - a.gave.pose.drop], hi: [0.5, 0.5 + ds, a.H - a.gave.pose.drop] });
    }
    const eyeS = toSlope(a.eye);
    const seen = (P: V3) => {
      const q = toSlope(P);
      const d = [q[0] - eyeS[0], q[1] - eyeS[1], q[2] - eyeS[2]];
      for (const b of hiders) {
        let t0 = 0;
        let t1 = 1;
        for (let k = 0; k < 3 && t0 <= t1; k++) {
          if (Math.abs(d[k]) < 1e-12) {
            if (eyeS[k] < b.lo[k] || eyeS[k] > b.hi[k]) t0 = 2;
            continue;
          }
          let u = (b.lo[k] - eyeS[k]) / d[k];
          let v = (b.hi[k] - eyeS[k]) / d[k];
          if (u > v) [u, v] = [v, u];
          t0 = Math.max(t0, u);
          t1 = Math.min(t1, v);
        }
        if (t0 <= t1 && t0 < 0.995) return false;
      }
      return true;
    };
    const point = (P: V3): [number, number][] => {
      if (!seen(P)) return [];
      const p = proj(P);
      return p ? [p] : [];
    };

    // the labels' words; the anchors wait for the side
    type Draft = { html: string; cls: string; width: number; prio: number; near: boolean; band: Band | null; slid?: boolean; where: (side: number) => [number, number][] };
    this.dropped = [];
    const plain = (html: string) => html.replace(/<[^>]+>/g, "");
    const drafts: Draft[] = [];
    const chip = (c: string) => `<i style="background:${c}"></i>`;
    const width = (text: string, hasChip: boolean, extra = "") =>
      Math.ceil(pad + this.textWidth(text, font) + (hasChip ? (phone ? 12 : 14) : 0) + (extra ? 5 + this.textWidth(extra, font, true) : 0) + 2);
    // a point on the block's face beside the edge the labels are on, `d` m below the surface (3 cm in from the edge, on
    // the face the camera sees)
    // the block's column of labels, once its side is chosen: anchors keep clear of it (where the screen is too narrow
    // for the labels to stand clear of the block, they reach over its edge and the anchors move in along the face)
    let colSide = 0;
    let clearX = 0;
    const onEdge = (side: number, d: number, pose: Pose | null): [number, number][] => {
      const [ue, se] = side < 0 ? leftEdge : rightEdge;
      const uSeen = Math.sign(ue) * (a.eye[0] - ue) > 0;
      const sSeen = Math.sign(se) * (a.eye[2] - se) > 0;
      for (const inset of [0.03, 0.08, 0.14, 0.22, 0.32]) {
        let u = ue;
        let s = se;
        if (sSeen && !uSeen) u -= Math.sign(ue) * inset;
        else if (uSeen && !sSeen) s -= Math.sign(se) * inset;
        const P = at(u, s, a.H - d, pose);
        const p = proj(P);
        if (!p) return [];
        const clear = side !== colSide || (side < 0 ? p[0] >= clearX : p[0] <= clearX);
        if (clear || inset === 0.32 || (sSeen === uSeen)) return seen(P) ? [p] : [];
      }
      return [];
    };

    // the runs of layers of one kind, from the surface down to the base (which lies under the pit's floor)
    const r = a.run;
    const n = r.count(a.step);
    const runs: (Band & { age0: number; age1: number; key: number })[] = [];
    let top = a.above ?? 0;
    for (let i = 0; i < n; i++) {
      const L = r.layer(a.step, i);
      if (L.kind === 6) break;
      if (a.drawnDz) L.dz = a.drawnDz(i);
      // crusts of different makings stay apart, and so do the slab that slid and the snow it left
      const key = (L.kind === 5 || L.kind === 7 ? L.kind + 8 * L.cause : L.kind) + (a.gave && top >= a.gave.depth - 1e-6 ? 100 : 0);
      const last = runs[runs.length - 1];
      if (last && last.key === key) {
        last.bottom = top + L.dz;
        last.i1 = i;
        last.age0 = Math.min(last.age0, L.age);
        last.age1 = Math.max(last.age1, L.age);
      } else {
        runs.push({ top, bottom: top + L.dz, i0: i, i1: i, kind: L.kind, cause: L.cause, age0: L.age, age1: L.age, key });
      }
      top += L.dz;
    }
    // snow coming in of the top run's own kind, next to it, is named with it, so that the run's name doesn't jump when
    // the snow joins it
    const codeKey = (code: number) => {
      const kind = Math.round(code) % 8;
      const cause = Math.floor(Math.round(code) / 8);
      return kind === 5 || kind === 7 ? kind + 8 * cause : kind;
    };
    if (runs.length && a.above && a.aboveCodes && a.aboveDz) {
      for (let k = a.aboveCodes.length - 1; k >= 0 && codeKey(a.aboveCodes[k]) === runs[0].key; k--) runs[0].top -= a.aboveDz[k];
      runs[0].top = Math.max(0, runs[0].top);
    }
    const minThick = phone ? 0.04 : 0.02;
    for (const b of runs) {
      const weakest = a.weakLayer >= b.i0 && a.weakLayer <= b.i1;
      const thick = b.bottom - b.top;
      if (thick < minThick && b.kind !== 5 && b.kind !== 7 && !weakest) continue; // crusts and surface hoar are thin and named anyway
      const name = runName(a.manifest, b.kind, b.cause);
      let text: string;
      let colour = "";
      if (a.view === 2) {
        let v = Infinity;
        if (a.results) {
          for (let i = b.i0; i <= b.i1; i++) {
            const x = a.results[i];
            if (!x || !x.rated) continue;
            v = Math.min(v, a.skierIndex && x.skier >= 0 ? x.skier : x.natural);
          }
        }
        // (on a phone, shorter: the readout has the rest when a label or a layer is tapped)
        text = Number.isFinite(v) ? `${name} · ${phone ? "" : "index "}${indexWords(v)}` : phone ? name : `${name} · not rated`;
        colour = Number.isFinite(v) ? marginColour(v) : "#dbe0e8";
      } else {
        text = phone ? name : `${name} · ${b.kind === 7 && b.top > 0 ? "buried " : ""}${ageWords(b.age0, b.age1)}`;
        if (a.view === 1) colour = KIND_COLOURS[b.kind];
      }
      const extra = weakest ? "weakest" : "";
      const mid = (b.top + b.bottom) / 2;
      const pose = a.gave && mid < a.gave.depth ? a.gave.pose : null;
      drafts.push({
        html: `${colour ? chip(colour) : ""}${text}${extra ? `<b>${extra}</b>` : ""}`,
        cls: weakest ? "weak" : "",
        width: width(text, !!colour, extra),
        prio: (weakest ? 1000 : 0) + (b.kind === 7 ? 40 : 0) + (b.kind === 5 ? 30 : 0) + (b.kind === 3 ? 10 : b.kind === 2 ? 5 : 0) + thick * 100,
        near: false,
        band: { top: b.top, bottom: b.bottom, i0: b.i0, i1: b.i1, kind: b.kind, cause: b.cause },
        slid: !!pose,
        where: (side) => onEdge(side, mid, pose),
      });
    }
    // the marks on and round the block
    if (a.tape) {
      const [d1, d2] = a.tape;
      const text = `reported slab: ${depthWords(d1, d2)}`;
      drafts.push({
        html: chip(TAPE) + text, cls: "marker", width: width(text, true), prio: 120, near: false, band: null,
        where: (side) => (Math.abs(d1 - d2) < 0.005 ? onEdge(side, d1, null) : [...onEdge(side, d1, null), ...onEdge(side, d2, null)]),
      });
    }
    if (a.gave) {
      // the bed surface: the top of what is left of the block, where the slab slid from (its cut face is behind the slab)
      const g = a.gave;
      drafts.push({
        html: chip(TAPE) + "gave here", cls: "gave", width: width("gave here", true), prio: 200, near: false, band: null,
        where: (side) => {
          const [ue] = side < 0 ? leftEdge : rightEdge;
          const bed = point(at(Math.sign(ue) * 0.3, 0, a.H - g.depth, null));
          return bed.length ? bed : onEdge(side, g.depth, null);
        },
      });
    }
    if (a.load) {
      const L = a.load;
      drafts.push({
        html: L.text, cls: "marker", width: width(L.text, false), prio: 150, near: false, band: null, slid: !!L.pose,
        where: (side) => {
          const [ue, se] = side < 0 ? leftEdge : rightEdge;
          return point(at(Math.sign(ue) * L.uh, Math.sign(se) * L.sh, (L.w0 + L.w1) / 2, L.pose));
        },
      });
    }
    if (a.released) {
      const R = a.released;
      drafts.push({
        html: R.text, cls: "marker", width: width(R.text, false), prio: 150, near: false, band: null, slid: true,
        where: (side) => onEdge(side, a.H - (R.w0 + R.w1) / 2, R.pose),
      });
    }
    if (a.stake) {
      const S = a.stake;
      drafts.push({
        html: S.text, cls: "marker", width: width(S.text, false), prio: 120, near: true, band: null,
        where: () => {
          const p = proj(at(0.905, -0.955, S.w, null));
          return p ? [p] : [];
        },
      });
    }
    if (!drafts.length) return this.render([], h);

    // the side: where there is room for the labels beside the block, and where the face beside the block's edge is one
    // the camera sees well (from high above, the far edge's face is a sliver); the side they were on last is kept
    // unless the other is clearly better, so they don't jump about as the camera turns
    let leftLimit = 0;
    let rightLimit = W;
    for (const o of a.obstacles) {
      // a panel that only grazes the block's height leaves the side open (the column keeps below it)
      if (Math.min(o.bottom, maxY) - Math.max(o.top, minY) < 0.3 * (maxY - minY)) continue;
      if (o.right <= cx) leftLimit = Math.max(leftLimit, o.right);
      else if (o.left >= cx) rightLimit = Math.min(rightLimit, o.left);
    }
    const wMax = Math.max(...drafts.filter((d) => !d.near).map((d) => d.width), 0);
    const need = wMax + lead + EDGE;
    const score = (s: number) => {
      const room = s < 0 ? minX - leftLimit : rightLimit - maxX;
      return 2 * Math.min(1, Math.max(0, room) / need) + Math.min(1, faceWidth(s) / 60) + (s === this.side ? 0.25 : 0) + (s < 0 ? 0.05 : 0);
    };
    const side = score(-1) >= score(1) ? -1 : 1;
    this.side = side;
    colSide = side;
    clearX = side < 0 ? Math.max(minX - lead, leftLimit + EDGE + wMax) + 8 : Math.min(maxX + lead, rightLimit - EDGE - wMax) - 8;

    const items: Item[] = [];
    for (const d of drafts) {
      let s = side;
      let anchors = d.where(side);
      if (d.near && anchors.length) s = anchors[0][0] >= cx ? 1 : -1;
      if (s !== side) anchors = d.where(s);
      // an anchor off the screen or under a panel takes its label with it
      anchors = anchors.filter(([x, y]) => x >= EDGE && x <= W - EDGE && y >= EDGE && y <= Hh - EDGE
        && !a.obstacles.some((o) => x >= o.left && x <= o.right && y >= o.top && y <= o.bottom));
      if (!anchors.length) {
        this.dropped.push({ text: plain(d.html), why: "hidden" });
        continue;
      }
      const want = anchors.reduce((t, p) => t + p[1], 0) / anchors.length;
      items.push({ html: d.html, cls: d.cls, width: d.width, anchors, want, near: d.near && s !== side, prio: d.prio, band: d.band, slid: !!d.slid, x: 0, y: 0, side: s });
    }

    // a column of labels beside the block on the chosen side, and one for each mark on the other side
    const placed: Item[] = [];
    const column = (list: Item[], s: number, edgeX: number) => {
      if (!list.length) return;
      const wide = Math.max(...list.map((it) => it.width));
      const x = s < 0 ? Math.max(edgeX - lead, leftLimit + EDGE + wide) : Math.min(edgeX + lead, rightLimit - EDGE - wide);
      const x0 = s < 0 ? x - wide : x;
      const x1 = s < 0 ? x : x + wide;
      let top = EDGE;
      let bottom = Hh - EDGE;
      for (const o of a.obstacles) {
        if (o.right <= x0 || o.left >= x1) continue;
        if ((o.top + o.bottom) / 2 < cy) top = Math.max(top, o.bottom + 4);
        else bottom = Math.min(bottom, o.top - 4);
      }
      // as many as fit, the least telling left out first
      const fit = Math.max(0, Math.floor((bottom - top + GAP) / (h + GAP)));
      const cap = phone ? 6 : 10;
      const ranked = [...list].sort((p, q) => q.prio - p.prio);
      let keep = ranked.slice(0, Math.min(fit, cap));
      for (const it of ranked.slice(keep.length)) this.dropped.push({ text: plain(it.html), why: "no room" });
      keep = keep.sort((p, q) => p.want - q.want);
      const ys = spread(keep.map((it) => it.want - h / 2), h, top, bottom);
      keep.forEach((it, k) => {
        it.x = Math.round(x);
        it.y = Math.round(ys[k]);
        placed.push(it);
      });
    };
    column(items.filter((it) => !it.near), side, side < 0 ? minX : maxX);
    for (const it of items.filter((x) => x.near)) column([it], it.side, it.anchors[0][0]);
    this.render(placed, h, a.hoverBand);
  }

  private render(items: Item[], h: number, hb: Band | null = null) {
    this.placed = items;
    let lines = "";
    let dots = "";
    const r = h > 18 ? 2.6 : 2.2;
    items.forEach((it, k) => {
      let el = this.pool[k];
      if (!el) {
        el = document.createElement("div");
        this.root.append(el);
        this.pool.push(el);
      }
      const on = !!(hb && it.band && it.band.i0 <= hb.i0 && hb.i1 <= it.band.i1);
      const cls = `tag${it.side < 0 ? " left" : ""}${it.cls ? " " + it.cls : ""}${on ? " on" : ""}`;
      if (el.className !== cls) el.className = cls;
      if (el.dataset.html !== it.html) {
        el.innerHTML = it.html;
        el.dataset.html = it.html;
      }
      const tf = `translate(${it.x}px, ${it.y}px)${it.side < 0 ? " translateX(-100%)" : ""}`;
      if (el.dataset.tf !== tf) {
        el.style.transform = tf;
        el.dataset.tf = tf;
      }
      if (el.hidden) el.hidden = false;
      const ax = it.side < 0 ? it.x + 1 : it.x - 1;
      const ay = it.y + h / 2;
      const f = (v: number) => v.toFixed(1);
      if (it.anchors.length > 1) {
        // a bracket joining its anchors (the two tapes of a reported range), and one line from it
        const xs = it.anchors.map((p) => p[0]);
        const ys = it.anchors.map((p) => p[1]);
        const sx = it.side < 0 ? Math.min(...xs) - 7 : Math.max(...xs) + 7;
        for (const [x, y] of it.anchors) lines += `M${f(x)} ${f(y)}L${f(sx)} ${f(y)}`;
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        lines += `M${f(sx)} ${f(y0)}L${f(sx)} ${f(y1)}M${f(sx)} ${f((y0 + y1) / 2)}L${ax} ${f(ay)}`;
      } else {
        for (const [x, y] of it.anchors) lines += `M${f(x)} ${f(y)}L${ax} ${f(ay)}`;
      }
      for (const [x, y] of it.anchors) dots += `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    });
    for (let k = items.length; k < this.pool.length; k++) if (!this.pool[k].hidden) this.pool[k].hidden = true;
    if (lines !== this.lastLines) {
      this.lastLines = lines;
      this.halo.setAttribute("d", lines);
      this.line.setAttribute("d", lines);
    }
    if (dots !== this.lastDots) {
      this.lastDots = dots;
      this.dots.setAttribute("d", dots);
    }
  }
}
