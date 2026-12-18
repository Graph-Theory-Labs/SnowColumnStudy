// The snow model's baked runs (bake.py): a manifest of cases and their conditions, the report card, and per
// condition every step's diagnostics, weather and measurements and its layer stack.

import { loader } from "./loading";

export interface Site { height_m: number; slope_deg: number; faces_deg: number; sky_seen: number; x: number; y: number; release_area?: number }

export interface Condition {
  id: string;
  name: string;
  settings: Record<string, number>;
  site: Site;
  sin_slope: number;
  cos_slope: number;
  skier_factor: number;
  file: string;
  bytes: number;
  start_utc: string;
  steps: number;
  step_h: number;
  mark_step: number;
  measured: boolean;
  params: Record<string, number>;
  released: { step: number; thick_m: number }[];
}

export interface Case {
  id: string;
  name: string;
  verdict: string;
  report: string;
  report_depth_m?: [number, number];
  report_window_h?: [number, number];
  conditions: Condition[];
}

export interface CardRow { name: string; case?: string; model: string; against: string; verdict: string }

export interface Manifest {
  local_utc_offset_h: number;
  layers_max: number;
  step_fields: string[];
  layer_fields: string[];
  kinds: string[];
  causes: string[];
  cases: Case[];
  report_card: { sources: string; exact: CardRow[]; measured: CardRow[] };
}

/** One condition's run. Layers are stored from the snow surface down, ending with the first base layer. */
export class Run {
  readonly nf: number;
  readonly steps: number;
  readonly fields: Float32Array<ArrayBuffer>;
  readonly layers: Float32Array<ArrayBuffer>;
  private readonly f: Record<string, number> = {};

  constructor(readonly m: Manifest, readonly kase: Case, readonly cond: Condition, buf: ArrayBuffer) {
    this.nf = m.step_fields.length;
    this.steps = cond.steps;
    const n = this.steps * this.nf;
    this.fields = new Float32Array(buf, 0, n);
    this.layers = new Float32Array(buf, n * 4, this.steps * m.layers_max * 6);
    m.step_fields.forEach((name, i) => (this.f[name] = i));
  }

  /** A per-step field by name. */
  at(s: number, name: string): number {
    return this.fields[s * this.nf + this.f[name]];
  }

  count(s: number): number {
    return Math.round(this.at(s, "n_layers"));
  }

  /** Layer i (0 = the surface) at step s: thickness, ice, water, temperature, age (hours), kind, cause. */
  layer(s: number, i: number) {
    const o = (s * this.m.layers_max + i) * 6;
    const L = this.layers;
    const code = Math.round(L[o + 5]);
    return { dz: L[o], ice: L[o + 1], liq: L[o + 2], tem: L[o + 3], age: L[o + 4], kind: code % 8, cause: Math.floor(code / 8) };
  }

  /** Height of the block: every stored layer, the base layer included. */
  height(s: number): number {
    let h = 0;
    for (let i = 0; i < this.count(s); i++) h += this.layers[(s * this.m.layers_max + i) * 6];
    return h;
  }

  /** Thickness of the base layer at the bottom of the stored stack. */
  base(s: number): number {
    const n = this.count(s);
    return n > 0 ? this.layers[(s * this.m.layers_max + n - 1) * 6] : 0;
  }
}

export async function loadManifest(): Promise<Manifest> {
  return loader.json<Manifest>("data/manifest.json", "cases");
}

/** Start downloading a condition's run now, for loadRun to take later. */
export function prefetchRun(c: Condition): Promise<ArrayBuffer> {
  return loader.prefetch(`data/${c.file}`, "run");
}

export function findCondition(m: Manifest, id: string): { kase: Case; cond: Condition } | null {
  for (const kase of m.cases) {
    const cond = kase.conditions.find((c) => c.id === id);
    if (cond) return { kase, cond };
  }
  return null;
}

export async function loadRun(m: Manifest, kase: Case, c: Condition): Promise<Run> {
  const buf = await loader.bytes(`data/${c.file}`, "run");
  if (buf.byteLength !== c.bytes) throw new Error(`data/${c.file}: ${buf.byteLength} bytes, expected ${c.bytes}`);
  return new Run(m, kase, c, buf);
}

const PACIFIC = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Los_Angeles", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** Mount Rainier's local time of step s, summer time included: "Tue 18 Dec 2007, 14:00", or the date alone for daily steps
 * (a daily step is the station's day, which starts at 08 UTC). */
export function localTime(_m: Manifest, c: Condition, s: number): string {
  const t = Date.parse(c.start_utc + ":00Z") + s * c.step_h * 3600e3;
  const p = Object.fromEntries(PACIFIC.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const day = `${p.weekday} ${p.day} ${p.month} ${p.year}`;
  return c.step_h >= 24 ? day : `${day}, ${p.hour}:${p.minute}`;
}
