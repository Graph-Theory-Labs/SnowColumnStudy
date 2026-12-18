// The course's layer diagram: the block's snow by depth in the layer-kind colours, beside the block, with the parts a
// lesson names (the slab, the weak layer, the bed surface) bracketed beside it.
import { KIND_COLOURS } from "../labels";
import { isUS } from "./units";

export interface CourseLayer {
  i: number;
  top: number; // m below the surface
  bottom: number;
  kind: number;
  cause: number;
  age: number; // hours
  ice: number; // kg/m2
}

export interface LayerRun {
  top: number;
  bottom: number;
  kind: number;
  cause: number;
  name: string;
  age0: number;
  age1: number;
  i0: number;
  i1: number;
}

export interface Part {
  id: string; // "slab", "weak", "bed"; a lesson's own (a storm, "s1")
  top: number; // m below the surface
  bottom: number;
  label: string;
  on: boolean;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Days, as the page words them: "3 days", "1–4 days", "5 hours". */
export function ageText(h0: number, h1: number): string {
  if (h1 < 24) return `${Math.max(1, Math.round(h1))} hour${Math.round(h1) === 1 ? "" : "s"}`;
  const a = Math.round(h0 / 24);
  const b = Math.round(h1 / 24);
  return a === b ? `${a} day${a === 1 ? "" : "s"}` : `${a}–${b} days`;
}

/** Neighbouring layers of the same kind (and the same cause, for crusts and wind-laid snow) as one run. */
export function runsOf(layers: CourseLayer[], name: (kind: number, cause: number) => string): LayerRun[] {
  const out: LayerRun[] = [];
  for (const l of layers) {
    const last = out[out.length - 1];
    if (last && last.kind === l.kind && last.cause === l.cause) {
      last.bottom = l.bottom;
      last.age0 = Math.min(last.age0, l.age);
      last.age1 = Math.max(last.age1, l.age);
      last.i1 = l.i;
    } else {
      out.push({ top: l.top, bottom: l.bottom, kind: l.kind, cause: l.cause, name: l.kind === 6 ? "older snow" : name(l.kind, l.cause), age0: l.age, age1: l.age, i0: l.i, i1: l.i });
    }
  }
  return out;
}

function colour(r: LayerRun): string {
  return r.kind === 5 ? "#2a323c" : KIND_COLOURS[r.kind] ?? "#888";
}

/** The diagram as SVG, w × h px: depth down the left (cm, or inches on US units), each run a bar with its name and age,
 * the parts bracketed. */
export function diagramSvg(runs: LayerRun[], o: { w: number; h: number; parts?: Part[] }): string {
  const W = o.w;
  const H = o.h;
  const deepest = runs.length ? runs[runs.length - 1].bottom : 0.1;
  const shown = runs.filter((r) => r.kind !== 6);
  const maxB = shown.length ? shown[shown.length - 1].bottom : deepest;
  const Dm = Math.max(0.2, Math.ceil((maxB * 100 + 3) / 10) * 10 / 100); // m, to the next 10 cm
  const y0 = 18;
  const k = (H - y0 - 8) / Dm;
  const brackets = (o.parts ?? []).length > 0;
  const X = { axis: brackets ? 92 : 26, s0: brackets ? 98 : 32, s1: brackets ? 132 : 70 };
  const lab = X.s1 + 10;
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="The block's layers by depth" style="display:block;overflow:visible">`;
  // the parts' names, bracketed on the left, spread so they don't overlap (worked out first: a depth's number that
  // would sit under one is left out)
  const want = (o.parts ?? []).map((p) => y0 + ((p.top + Math.min(p.bottom, Dm)) / 2) * k + 4);
  const nameY = want.slice();
  let below = -Infinity;
  for (const i of want.map((_, i) => i).sort((a, b) => want[a] - want[b])) {
    nameY[i] = Math.max(want[i], below + 13);
    below = nameY[i];
  }
  // the depth scale: every 10 or 20 cm, or on US units every 2, 5, 10 or 20 inches (at most eight steps)
  const us = isUS();
  const per = us ? 0.0254 : 0.01; // m per unit
  const step = us ? ([2, 5, 10, 20].find((t) => Dm / per / t <= 8) ?? 20) : Dm > 0.8 ? 20 : 10;
  for (let v = 0; v * per <= Dm + 1e-6; v += step) {
    const y = y0 + v * per * k;
    const hidden = nameY.some((ny) => Math.abs(ny - (y + 3.5)) < 11);
    s += `<line x1="${X.axis}" x2="${X.axis + 4}" y1="${y}" y2="${y}" stroke="#6f8399"/>${hidden ? "" : `<text x="${X.axis - 4}" y="${y + 3.5}" font-size="10" fill="#8a9cb0" text-anchor="end">${v}</text>`}`;
  }
  if (!nameY.some((ny) => Math.abs(ny - (y0 - 8)) < 11)) s += `<text x="${X.axis - 4}" y="${y0 - 8}" font-size="9.5" fill="#6f8399" text-anchor="end">${us ? "in" : "cm"}</text>`;
  const labs: { y: number; t: string; on: boolean }[] = [];
  for (const r of runs) {
    if (r.top >= Dm) continue;
    const yt = y0 + r.top * k;
    const h = Math.max(2, (Math.min(r.bottom, Dm) - r.top) * k);
    const on = (o.parts ?? []).some((p) => p.on && p.id !== "slab" && r.top < p.bottom - 1e-4 && r.bottom > p.top + 1e-4);
    s += `<rect x="${X.s0}" y="${yt}" width="${X.s1 - X.s0}" height="${h}" fill="${colour(r)}" ${r.kind === 5 ? 'stroke="#8a96a3" stroke-width=".8"' : ""}/>`;
    if (r.kind === 6) continue;
    if (r.bottom - r.top < 0.012 && !on) continue;
    labs.push({ y: yt + h / 2, t: `${r.name} · ${ageText(r.age0, r.age1)}`, on });
  }
  // the runs' names, spread so they don't overlap
  let prev = -99;
  const placed = labs.map((l) => {
    const ly = Math.max(l.y - 4.5, prev);
    prev = ly + 13.5;
    return { ...l, ly };
  });
  const over = prev - (H - 2);
  if (over > 0) for (let i = placed.length - 1, lim = H - 2; i >= 0; i--) { placed[i].ly = Math.min(placed[i].ly, lim - 13.5); lim = placed[i].ly; }
  for (const l of placed) {
    const ty = l.ly + 9;
    s += `<path d="M${X.s1 + 1},${l.y} L${lab - 2},${ty - 3.5}" stroke="${l.on ? "#ffd27a" : "#55677a"}" stroke-width="1"/>`;
    s += `<text x="${lab}" y="${ty}" font-size="11" fill="${l.on ? "#ffe2a6" : "#d3dde8"}" font-weight="${l.on ? 680 : 400}">${esc(l.t)}</text>`;
  }
  // the parts, bracketed on the left of the column, at their names' places worked out above
  for (const [pi, p] of (o.parts ?? []).entries()) {
    const a = y0 + p.top * k;
    const b = y0 + Math.min(p.bottom, Dm) * k;
    const c = p.on ? "#ffd27a" : "#9fb3c8";
    const x = X.s0 - 8;
    if (b - a < 4) {
      s += `<line x1="${x - 4}" x2="${X.s1 + 2}" y1="${a}" y2="${a}" stroke="${c}" stroke-width="${p.on ? 2.4 : 1.4}"/>`;
    } else {
      s += `<path d="M${x + 4},${a + 0.5} h-4 v${b - a - 1} h4" fill="none" stroke="${c}" stroke-width="${p.on ? 2 : 1.2}"/>`;
      if (p.on) s += `<rect x="${X.s0 - 2.5}" y="${a - 1.5}" width="${X.s1 - X.s0 + 5}" height="${b - a + 3}" fill="none" stroke="#ffd27a" stroke-width="2" rx="2"/>`;
    }
    const ny = nameY[pi];
    if (Math.abs(ny - ((a + b) / 2 + 4)) > 2) s += `<path d="M${x - 6},${ny - 4} L${x - 1},${(a + b) / 2}" stroke="${c}" stroke-width="1"/>`;
    s += `<text x="${x - 8}" y="${ny}" font-size="11.5" font-weight="${p.on ? 700 : 600}" fill="${c}" text-anchor="end">${esc(p.label)}</text>`;
  }
  return s + `</svg>`;
}

/** The colours the runs use, for a legend. */
export function legendHtml(runs: LayerRun[]): string {
  const seen = new Map<string, string>();
  for (const r of runs) {
    if (r.kind === 6) continue;
    const n = r.kind === 5 ? "crust" : r.name.replace(/ ·.*/, "");
    if (!seen.has(n)) seen.set(n, colour(r));
  }
  return `<div class="c-legend">${[...seen].map(([n, c]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join("")}</div>`;
}
