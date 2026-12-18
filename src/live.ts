// The snow model run live on the GPU (column.wgsl): load a case's hours of weather and the column's starting state
// that live/bake_live.py baked, run one or more columns with any settings, and hand back a run the page draws and
// load-tests like a baked one (hourly, or once a day at the snow station's hour for Paradise).

import code from "./column.wgsl";
import { type Case, type Condition, type Manifest, Run } from "./data";
import { loader } from "./loading";

export interface LiveMeta {
  id: string;
  name: string;
  start_utc: string;
  hours: number;
  step_h: number;
  site: { height_m: number; slope_deg: number; faces_deg: number; sky_seen: number; x: number; y: number };
  sin_slope: number;
  cos_slope: number;
  skier_factor: number;
  nl: number;
  stride: number;
  nout: number;
  lmax?: number;
  params: number[];
  param_names: Record<string, number>;
  file: string;
  bytes: number;
  mark_step: number;
  reference: string[];
  baked?: string;
  winter?: number;
  ext?: number; // floats an hour of the light and wind direction the teaching rules read (live/teach.py's EXT), after the reference
}

/** A spell of the course's made-up winters (live/bake_made.py): whole local days of the record at the course's slope. */
export interface MadeSpell {
  id: string;
  kind: string;
  name: string;
  days: number;
  hours: number;
  offset_h: number; // where its hours start among all the spells' (made.bin.gz)
  snow_kg_m2: number;
  rain_kg_m2: number;
  t_mean_c: number;
  t_min_c: number;
  t_max_c: number;
  cloud: number;
  wind_max_m_s: number;
  from: string;
}

/** A made-up winter: its spells in order, each one's hours in the winter, and the slabs the model let go by itself. */
export interface MadeWinter {
  id: string;
  name: string;
  lessons: number[];
  spells: string[];
  hours: number;
  parts: { spell: string; from_h: number; to_h: number }[];
  released: { h: number; thick_m: number }[];
  /** Lesson 3's winters: the hours of the week between the two storms, the learner's pick. */
  week?: { spells: string[]; from_h: number; to_h: number };
  /** The winter's own settings over the study's, by column.PARAMS name (lesson 3's grow surface hoar). */
  settings?: Record<string, number>;
}

/** made.json: the slope, the settings and the hour layout of a live case, with every spell and the winters' recipes. */
export interface MadeIndex extends LiveMeta {
  /** Foehn's skier factor for slopes of 0 to 60 degrees, one a degree (lesson 6 tilts the load test). */
  skier_factor_deg?: number[];
  spell_hours: number;
  spells: MadeSpell[];
  winters: MadeWinter[];
}

const CHUNK = 168; // hours a dispatch: a week
const NP = 64; // settings per column on the GPU: column.PARAMS, then the share of the wind-moved snow at 63 (column.wgsl)
const STRENGTH = ["slab_min_m", "wet_strength", "index_mass", "skier_load", "norm_load", "dense_scale", "sinter_from_d", "sinter_to_d", "ski_pen", "contrast",
  "facet_load", "facet_cap", "sn_release"];

export interface LiveOutput {
  out: Float32Array;
  lay: Float32Array;
  ms: number;
  cols: number;
}

export class LiveColumn {
  readonly forcing: Float32Array<ArrayBuffer>; // hours x 9
  readonly draw: Float32Array<ArrayBuffer>; // hours x 7
  readonly init: Float32Array<ArrayBuffer>; // stride
  readonly refOut: Float32Array<ArrayBuffer> | null; // hours x nout: the study's own run from the same state
  readonly refLay: Float32Array<ArrayBuffer> | null; // hours x lmax x 6
  readonly ext: Float32Array<ArrayBuffer> | null; // hours x EXT: sun positions, light and wind direction (teach.py), where baked
  private readonly pipeline: GPUComputePipeline;
  private readonly fo: GPUBuffer;
  private readonly fx: GPUBuffer;

  private constructor(private readonly device: GPUDevice, readonly meta: LiveMeta, buf: ArrayBuffer) {
    const H = meta.hours;
    let o = 0;
    const take = (n: number) => {
      const a = new Float32Array(buf, o * 4, n);
      o += n;
      return a;
    };
    this.forcing = take(H * 9);
    this.draw = take(H * 7);
    this.init = take(meta.stride);
    this.refOut = meta.reference.includes("out") ? take(H * meta.nout) : null;
    this.refLay = meta.reference.includes("stacks") ? take(H * (meta.lmax ?? 0) * 6) : null;
    this.ext = meta.ext ? take(H * meta.ext) : null;
    const module = device.createShaderModule({ code, label: "column" });
    this.pipeline = device.createComputePipeline({ layout: "auto", compute: { module, entryPoint: "main" }, label: "column" });
    this.fo = device.createBuffer({ size: this.forcing.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "weather" });
    device.queue.writeBuffer(this.fo, 0, this.forcing);
    const ext = this.ext ?? new Float32Array(16);
    this.fx = device.createBuffer({ size: ext.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "light and wind" });
    device.queue.writeBuffer(this.fx, 0, ext);
  }

  /** The made-up winters' spells and recipes (made.json) and all the spells' hours (made.bin.gz), loaded once. */
  static async loadMade(): Promise<{ idx: MadeIndex; buf: ArrayBuffer }> {
    const idx = await loader.json<MadeIndex>("data/live/made.json", "live");
    const buf = await loader.bytes(`data/live/${idx.file}`, "live");
    if (buf.byteLength !== idx.bytes) throw new Error(`${idx.file}: ${buf.byteLength} bytes, expected ${idx.bytes}`);
    return { idx, buf };
  }

  /** A made-up winter as a live case: its spells' hours joined in order (forcing, drawing, light and wind direction),
   * from the bare column. */
  static made(device: GPUDevice, idx: MadeIndex, buf: ArrayBuffer, winter: string): LiveColumn {
    const w = idx.winters.find((x) => x.id === winter);
    if (!w) throw new Error(`no made-up winter "${winter}"`);
    const H = w.hours;
    const SH = idx.spell_hours;
    const E = idx.ext ?? 16;
    const all = new Float32Array(buf);
    const fOff = idx.stride;
    const dOff = fOff + SH * 9;
    const xOff = dOff + SH * 7;
    const out = new Float32Array(H * 9 + H * 7 + idx.stride + H * E);
    let k = 0;
    for (const id of w.spells) {
      const sp = idx.spells.find((x) => x.id === id);
      if (!sp) throw new Error(`no spell "${id}"`);
      out.set(all.subarray(fOff + sp.offset_h * 9, fOff + (sp.offset_h + sp.hours) * 9), k * 9);
      out.set(all.subarray(dOff + sp.offset_h * 7, dOff + (sp.offset_h + sp.hours) * 7), H * 9 + k * 7);
      out.set(all.subarray(xOff + sp.offset_h * E, xOff + (sp.offset_h + sp.hours) * E), H * 16 + idx.stride + k * E);
      k += sp.hours;
    }
    if (k !== H) throw new Error(`made-up winter "${winter}": ${k} hours, expected ${H}`);
    out.set(all.subarray(0, idx.stride), H * 16);
    // the winter's own settings become this case's "study's settings", as bake_made.py ran it
    const params = idx.params.slice();
    for (const [k, v] of Object.entries(w.settings ?? {})) {
      const i = idx.param_names[k];
      if (i === undefined) throw new Error(`made-up winter "${winter}": no setting "${k}"`);
      params[i] = v;
    }
    const meta: LiveMeta = { ...idx, params, id: `made-${w.id}`, name: w.name, hours: H, step_h: 1, mark_step: -1, reference: [], file: "", bytes: out.byteLength, ext: E };
    return new LiveColumn(device, meta, out.buffer);
  }

  /** Whether the teaching rules that need the hours' sun and wind direction (a slope turned, wind loading) can run. */
  get canTurn(): boolean {
    return this.ext !== null;
  }

  static async load(device: GPUDevice, name: string): Promise<LiveColumn> {
    const meta = await loader.json<LiveMeta>(`data/live/${name}.json`, "live");
    const buf = await loader.bytes(`data/live/${meta.file}`, "live");
    if (buf.byteLength !== meta.bytes) throw new Error(`${meta.file}: ${buf.byteLength} bytes, expected ${meta.bytes}`);
    return new LiveColumn(device, meta, buf);
  }

  /** The study's settings for this case with some changed by name (drift_share is the share of the wind-moved snow). */
  settings(over: Record<string, number> = {}): number[] {
    const p = this.meta.params.slice();
    for (const [k, v] of Object.entries(over)) {
      const i = this.meta.param_names[k];
      if (i !== undefined) p[i] = v;
    }
    return p;
  }

  /** How many stacks a run keeps per drawn column: every hour, or once a day for a daily case. */
  snaps(): number {
    return Math.floor((this.meta.hours - 1) / this.meta.step_h) + 1;
  }

  /** Run one column per settings vector over every hour. Returns each hour's diagnostics for every column, and the
   * stacks (lmax layers each, from the surface down, every step_h hours) for the first `snapcols` columns. */
  async run(sets: number[][], lmax: number, snapcols = 1): Promise<LiveOutput> {
    const d = this.device;
    const H = this.meta.hours;
    const cols = sets.length;
    const every = this.meta.step_h;
    const nsnap = this.snaps();
    const t0 = performance.now();
    const state = new Float32Array(cols * this.meta.stride);
    for (let c = 0; c < cols; c++) state.set(this.init, c * this.meta.stride);
    const S = d.createBuffer({ size: state.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "columns" });
    d.queue.writeBuffer(S, 0, state);
    const pm = new Float32Array(cols * NP);
    sets.forEach((p, c) => pm.set(p.slice(0, NP), c * NP));
    const Pm = d.createBuffer({ size: pm.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "settings" });
    d.queue.writeBuffer(Pm, 0, pm);
    const outBytes = H * cols * this.meta.nout * 4;
    const layBytes = Math.max(4, snapcols * nsnap * lmax * 6 * 4);
    const O = d.createBuffer({ size: outBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, label: "hours" });
    const LAY = d.createBuffer({ size: layBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, label: "stacks" });
    const U = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "run" });
    const bind = d.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: U } },
        { binding: 1, resource: { buffer: S } },
        { binding: 2, resource: { buffer: this.fo } },
        { binding: 3, resource: { buffer: Pm } },
        { binding: 4, resource: { buffer: O } },
        { binding: 5, resource: { buffer: LAY } },
        { binding: 6, resource: { buffer: this.fx } },
      ],
    });
    // a week of hours a dispatch, each with its own uniform write, in order
    for (let h0 = 0; h0 < H; h0 += CHUNK) {
      const u = new ArrayBuffer(64);
      const ui = new Uint32Array(u);
      const uf = new Float32Array(u);
      ui[0] = h0;
      ui[1] = Math.min(CHUNK, H - h0);
      ui[2] = cols;
      ui[3] = lmax;
      uf[4] = this.meta.sin_slope;
      uf[5] = this.meta.cos_slope;
      uf[6] = this.meta.skier_factor;
      ui[7] = snapcols;
      ui[8] = H;
      ui[9] = every;
      ui[10] = 0;
      ui[11] = nsnap;
      uf[12] = this.meta.site.sky_seen;
      uf[13] = this.meta.site.faces_deg;
      ui[14] = this.ext ? 1 : 0;
      d.queue.writeBuffer(U, 0, u);
      const enc = d.createCommandEncoder({ label: "column week" });
      const pass = enc.beginComputePass();
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, bind);
      pass.dispatchWorkgroups(Math.ceil(cols / 64));
      pass.end();
      d.queue.submit([enc.finish()]);
    }
    const so = d.createBuffer({ size: outBytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const sl = d.createBuffer({ size: layBytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = d.createCommandEncoder({ label: "column readback" });
    enc.copyBufferToBuffer(O, 0, so, 0, outBytes);
    enc.copyBufferToBuffer(LAY, 0, sl, 0, layBytes);
    d.queue.submit([enc.finish()]);
    await Promise.all([so.mapAsync(GPUMapMode.READ), sl.mapAsync(GPUMapMode.READ)]);
    const out = new Float32Array(so.getMappedRange().slice(0));
    const lay = new Float32Array(sl.getMappedRange().slice(0));
    so.unmap();
    sl.unmap();
    for (const b of [S, Pm, O, LAY, U, so, sl]) b.destroy();
    return { out, lay, ms: performance.now() - t0, cols };
  }

  /** teach.slope_sw (column.wgsl's slopeSw): the hour's mean shortwave on a slope of the run's angle facing `aspect`
   * degrees from north, with the site's horizon and sky view; for the readout and chart of a slope turned another way. */
  slopeSw(h: number, aspect: number): number {
    return this.slopeLight(h, aspect)[0];
  }

  /** The hour's mean shortwave and its beam part on the turned slope (W per m2 of slope). */
  slopeLight(h: number, aspect: number): [number, number] {
    const x = this.ext!;
    const a = (aspect * Math.PI) / 180;
    const ss = this.meta.sin_slope, cs = this.meta.cos_slope, svf = this.meta.site.sky_seen;
    const nx = ss * Math.sin(a), ny = ss * Math.cos(a), nz = cs;
    let tot = 0, beam = 0;
    for (let k = 0; k < 2; k++) {
      const q = h * 16 + k * 7;
      const up = x[q + 2];
      if (up <= 0) continue;
      let b = 0;
      if (x[q + 6] > 0.5) {
        const c = nx * x[q] + ny * x[q + 1] + nz * up;
        if (c > 0) b = x[q + 3] * c;
      }
      beam += b;
      tot += b + x[q + 4] * svf + 0.6 * x[q + 5] * (1 - svf);
    }
    return [tot / 2, beam / 2];
  }

  /** A run the page draws and load-tests like a baked one, from column 0 of a live run. For a daily case each step is
   * the model at the station's hour with the day's weather after it, as bake.py's daily steps are; `measured` lends
   * its measured depth and water. */
  toRun(m: Manifest, kase: Case, settings: number[], live: LiveOutput, name: string, measured?: Run): Run {
    const H = this.meta.hours;
    const every = this.meta.step_h;
    const steps = this.snaps();
    const nf = m.step_fields.length;
    const L = m.layers_max;
    const buf = new ArrayBuffer((steps * nf + steps * L * 6) * 4);
    const f = new Float32Array(buf, 0, steps * nf);
    new Float32Array(buf, steps * nf * 4, steps * L * 6).set(live.lay.subarray(0, steps * L * 6));
    const idx = Object.fromEntries(m.step_fields.map((k, i) => [k, i]));
    const N = this.meta.nout;
    const pn = this.meta.param_names;
    const scale = settings[pn.precip_scale];
    const share = settings[pn.drift_share] ?? 0;
    const tOff = settings[pn.t_offset];
    const aspect = this.ext ? settings[pn.aspect_deg] ?? -1 : -1;
    const windLoad = !!this.ext && (settings[pn.wind_load] ?? 0) > 0;
    // a slope turned to face another way is drawn on the site's own slope with the sun and the wind turned instead,
    // by the same angle the other way, so the light and wind meet the block as they would the turned slope
    const turn = aspect >= 0 ? ((this.meta.site.faces_deg - aspect) * Math.PI) / 180 : 0;
    const ct = Math.cos(turn), st = Math.sin(turn);
    const { out, lay, cols } = live;
    const released: { step: number; thick_m: number }[] = [];
    for (let s = 0; s < steps; s++) {
      const h = s * every;
      const o = h * cols * N; // column 0
      const r = s * nf;
      const set = (k: string, v: number) => (f[r + idx[k]] = v);
      set("natural_min", out[o]);
      set("natural_slab_m", out[o + 1]);
      set("natural_kind", out[o + 3]);
      set("natural_age_h", out[o + 5]);
      set("skier_min", out[o + 6]);
      set("skier_slab_m", out[o + 7]);
      set("skier_kind", out[o + 15]);
      set("t_surface_c", out[o + 12]);
      set("depth_m", out[o + 16]);
      set("water_kg_m2", out[o + 17]);
      set("storm_snow_min", out[o + 28]);
      set("mid_min", out[o + 30]);
      set("old_min", out[o + 31]);
      // the step's weather: the hour's, or for a daily step the day's after the station's hour (means; the wind's highest)
      const span = Math.min(every, H - h);
      let ta = 0, rh = 0, wind = 0, sw = 0, lw = 0, sn = 0, rn = 0, dr = 0, rel = 0, relm = 0;
      for (let k = 0; k < span; k++) {
        const fo = (h + k) * 9;
        ta += this.forcing[fo];
        rh += this.forcing[fo + 1];
        wind = Math.max(wind, this.forcing[fo + 3]);
        sw += aspect >= 0 ? this.slopeSw(h + k, aspect) : this.forcing[fo + 4];
        lw += this.forcing[fo + 5];
        sn += this.forcing[fo + 6];
        rn += this.forcing[fo + 7];
        const ok = (h + k) * cols * N;
        // the wind-moved snow: what the column took this hour (laid less stripped) when the wind rule runs, else the input
        dr += windLoad ? out[ok + 13] / (scale > 0 ? scale : 1) : this.forcing[fo + 8] * share;
        rel += out[ok + 8];
        relm = Math.max(relm, out[ok + 9]);
      }
      set("t_air_c", ta / span + tOff);
      set("rh", rh / span);
      set("wind_m_s", wind);
      set("sw_w_m2", sw / span);
      set("lw_w_m2", lw / span);
      set("snowfall_kg_m2", (sn / span) * scale);
      set("rain_kg_m2", (rn / span) * scale);
      set("drift_kg_m2", (dr / span) * scale);
      set("released_kg_m2", every > 1 ? rel : out[o + 8]);
      set("released_m", every > 1 ? relm : out[o + 9]);
      const dh = Math.min(h + (every > 1 ? 12 : 0), H - 1) * 7; // a daily step is drawn in the day's noon light
      set("beam_w_m2", aspect >= 0 ? this.slopeLight(dh / 7, aspect)[1] : this.draw[dh]);
      const se = this.draw[dh + 1], sn2 = this.draw[dh + 2], we = this.draw[dh + 4], wn = this.draw[dh + 5];
      set("sun_east", se * ct + sn2 * st);
      set("sun_north", sn2 * ct - se * st);
      set("sun_up", this.draw[dh + 3]);
      set("wind_to_east", we * ct + wn * st);
      set("wind_to_north", wn * ct - we * st);
      set("cloud_frac", this.draw[dh + 6]);
      let n = 0;
      while (n < L && (lay[(s * L + n) * 6] > 0 || lay[(s * L + n) * 6 + 5] > 0)) n++;
      set("n_layers", n);
      set("measured_depth_m", measured && s < measured.steps ? measured.at(s, "measured_depth_m") : NaN);
      set("measured_water_kg_m2", measured && s < measured.steps ? measured.at(s, "measured_water_kg_m2") : NaN);
      if (every === 1 && out[o + 8] > 0) released.push({ step: s, thick_m: out[o + 9] });
    }
    const params: Record<string, number> = {};
    for (const k of STRENGTH) params[k] = settings[pn[k]];
    const cond: Condition = {
      id: this.meta.id, name, settings: {}, site: this.meta.site, sin_slope: this.meta.sin_slope, cos_slope: this.meta.cos_slope, skier_factor: this.meta.skier_factor,
      file: "", bytes: buf.byteLength, start_utc: this.meta.start_utc, steps, step_h: every, mark_step: this.meta.mark_step, measured: !!measured, params, released,
    };
    return new Run(m, kase, cond, buf);
  }
}
