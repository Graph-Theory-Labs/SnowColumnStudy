// The load test on the GPU (loadtest.wgsl): every layer of one hour's stack, rated by the model's own strength law,
// with an extra weight on top and a skier's line load. The results stay in a storage buffer the renderer reads, and
// come back to the page for the readout.

import code from "./loadtest.wgsl";
import type { Run } from "./data";

export interface LayerResult {
  rated: boolean;
  natural: number; // with the extra weight on top
  skier: number; // at the line load; -1 where the skier index does not look at the layer
  breakWeight: number; // kg/m2 that brings it to 1; 0 if already there; -1 if none up to 4,096
  breakLine: number; // N/m that brings its skier index to 1; -1 where the skier index does not look at it
  top: number; // m below the snow surface
  dz: number;
  natural0: number; // with nothing on top
  // how a crack in the layer spreads (the teaching rule, live/crack.py; -1 where not rated)
  rc: number; // m: the critical crack length on this slope
  propLine: number; // N/m: the line load at which a person fails a stretch that long (-1: not up to MAX_LINE)
  rcFlat: number; // m: on flat ground
  propLineFlat: number; // N/m: a person on flat ground (-1: not up to MAX_LINE)
  collapse: number; // m the slab drops when the layer collapses
  aSkier: number; // m of the layer the model's skier fails on this slope
  slideDeg: number; // the slope a slab on this layer slides on once it is broken
}

/** The heaviest line load the crack rule looks under: Gaume and Reuter's (2017) skier jumping (crack.JUMPING_N_M). */
export const MAX_LINE = 3900;

export interface Weakest {
  layer: number; // -1: nothing gives
  load: number;
}

export const SKIER_N_M = 500; // the model's skier: Foehn's line load

export class LoadTest {
  readonly res: GPUBuffer;
  private readonly pipeline: GPUComputePipeline;
  private readonly uniform: GPUBuffer;
  private readonly staging: GPUBuffer;
  readonly crk: GPUBuffer;
  private readonly crkStaging: GPUBuffer;
  private layersBuf: GPUBuffer | null = null;
  private bind: GPUBindGroup | null = null;
  private run: Run | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly device: GPUDevice, readonly lmax: number) {
    const module = device.createShaderModule({ code, label: "loadtest" });
    this.pipeline = device.createComputePipeline({ layout: "auto", compute: { module, entryPoint: "main" }, label: "loadtest" });
    this.uniform = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "loadtest params" });
    this.res = device.createBuffer({ size: lmax * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, label: "loadtest results" });
    this.staging = device.createBuffer({ size: lmax * 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: "loadtest readback" });
    this.crk = device.createBuffer({ size: lmax * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, label: "crack results" });
    this.crkStaging = device.createBuffer({ size: lmax * 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: "crack readback" });
  }

  /** The run's layers, on the GPU; the renderer draws from the same buffer. */
  get layers(): GPUBuffer {
    return this.layersBuf!;
  }

  setRun(run: Run) {
    this.layersBuf?.destroy();
    // the run's steps, and room for one more: the block between two steps as the record plays (between, writeBetween)
    const steps = run.steps * this.lmax * 6 * 4;
    this.layersBuf = this.device.createBuffer({ size: Math.max(run.layers.byteLength, steps) + this.lmax * 6 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "layers" });
    this.device.queue.writeBuffer(this.layersBuf, 0, run.layers);
    this.bind = this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: this.layersBuf } },
        { binding: 2, resource: { buffer: this.res } },
        { binding: 3, resource: { buffer: this.crk } },
      ],
    });
    this.run = run;
  }

  /** Where in the layers buffer the block between two steps goes: one past the run's last step. */
  get between(): number {
    return this.run!.steps;
  }

  /** Put the block between two steps where the renderer reads it: its layers from the surface down, six numbers each,
   * as a step's are. */
  writeBetween(layers: Float32Array<ArrayBuffer>) {
    this.device.queue.writeBuffer(this.layersBuf!, this.run!.steps * this.lmax * 6 * 4, layers);
  }

  /** Rate every layer at hour h with `extra` kg/m2 on top and `lineLoad` N/m, and read the results back. With `slope`,
   * on a slope of that steepness instead of the run's own (the course's lesson 6: the same layers, tilted). */
  compute(h: number, extra: number, lineLoad: number, slope?: { sin: number; cos: number; skf: number }): Promise<LayerResult[]> {
    const run = this.run!;
    const c = run.cond;
    const p = c.params;
    const u = new ArrayBuffer(96);
    const ui = new Uint32Array(u);
    const uf = new Float32Array(u);
    ui[0] = h;
    ui[1] = run.count(h);
    ui[2] = this.lmax;
    uf[4] = slope ? slope.sin : c.sin_slope;
    uf[5] = slope ? slope.cos : c.cos_slope;
    uf[6] = slope ? slope.skf : c.skier_factor;
    uf[7] = extra;
    uf[8] = lineLoad;
    uf[9] = p.slab_min_m;
    uf[10] = p.wet_strength;
    uf[11] = p.index_mass;
    uf[12] = p.norm_load;
    uf[13] = p.dense_scale;
    uf[14] = p.sinter_from_d;
    uf[15] = p.sinter_to_d;
    uf[16] = p.ski_pen;
    uf[17] = p.contrast;
    uf[18] = p.facet_load;
    uf[19] = p.facet_cap;
    uf[20] = 1; // rate how cracks spread
    uf[21] = MAX_LINE;
    this.device.queue.writeBuffer(this.uniform, 0, u);
    const enc = this.device.createCommandEncoder({ label: "loadtest" });
    const pass = enc.beginComputePass();
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bind!);
    pass.dispatchWorkgroups(Math.ceil(this.lmax / 64));
    pass.end();
    const next = this.chain.then(async () => {
      const e2 = this.device.createCommandEncoder({ label: "loadtest readback" });
      e2.copyBufferToBuffer(this.res, 0, this.staging, 0, this.lmax * 32);
      e2.copyBufferToBuffer(this.crk, 0, this.crkStaging, 0, this.lmax * 32);
      this.device.queue.submit([e2.finish()]);
      await Promise.all([this.staging.mapAsync(GPUMapMode.READ), this.crkStaging.mapAsync(GPUMapMode.READ)]);
      const a = new Float32Array(this.staging.getMappedRange().slice(0));
      const c = new Float32Array(this.crkStaging.getMappedRange().slice(0));
      this.staging.unmap();
      this.crkStaging.unmap();
      return parse(a, c, this.lmax);
    });
    this.device.queue.submit([enc.finish()]);
    this.chain = next.catch(() => undefined);
    return next;
  }
}

function parse(a: Float32Array, c: Float32Array, lmax: number): LayerResult[] {
  const out: LayerResult[] = [];
  for (let i = 0; i < lmax; i++) {
    const o = i * 8;
    out.push({
      rated: a[o] > 0.5, natural: a[o + 1], skier: a[o + 2], breakWeight: a[o + 3], breakLine: a[o + 4], top: a[o + 5], dz: a[o + 6], natural0: a[o + 7],
      rc: c[o], propLine: c[o + 1], rcFlat: c[o + 2], propLineFlat: c[o + 3], collapse: c[o + 4], aSkier: c[o + 5], slideDeg: c[o + 6],
    });
  }
  return out;
}

/** The layer a person sets off a spreading crack in first (the least line load), on this slope or, for `flat`, from
 * flat ground below; -1 if none up to MAX_LINE. */
export function firstToSpread(r: LayerResult[], flat = false): Weakest {
  let best: Weakest = { layer: -1, load: -1 };
  r.forEach((x, i) => {
    const p = flat ? x.propLineFlat : x.propLine;
    if (p >= 0 && (best.layer < 0 || p < best.load)) best = { layer: i, load: p };
  });
  return best;
}

/** The layer that gives first under a growing weight, and the weight. */
export function weakestUnderWeight(r: LayerResult[]): Weakest {
  let best: Weakest = { layer: -1, load: -1 };
  r.forEach((x, i) => {
    if (x.rated && x.breakWeight >= 0 && (best.layer < 0 || x.breakWeight < best.load)) best = { layer: i, load: x.breakWeight };
  });
  return best;
}

/** The layer that gives first under a growing line load, and the load. */
export function weakestUnderSkier(r: LayerResult[]): Weakest {
  let best: Weakest = { layer: -1, load: -1 };
  r.forEach((x, i) => {
    if (x.rated && x.breakLine >= 0 && (best.layer < 0 || x.breakLine < best.load)) best = { layer: i, load: x.breakLine };
  });
  return best;
}
