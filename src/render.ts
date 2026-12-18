// The renderer of the realistic view (scene.wgsl, sky.wgsl, tone.wgsl). Each frame:
// 1. the sky's table and the light (sky.wgsl), scaled to the record's sunshine;
// 2. the sun's shadow map of the pit and the block;
// 3. the far land and the sky, traced at a fraction of the screen's resolution;
// 4. the scene in linear light with 4x multisampling: the far land laid in behind, the near ground, the pit, the block
//    and what is put on it, the falling snow;
// 5. the tone pass to the screen.

import sceneCode from "./scene.wgsl";
import skyCode from "./sky.wgsl";
import toneCode from "./tone.wgsl";
import { type NearTextures, plantTrees, type Terrain } from "./terrain";

export const MAT = { SNOW: 0, SLAB: 1, PLATE: 3, SKI: 4, MEASURED: 5, REPORTED: 6, STAKE: 7, SLOPE: 12 } as const;

export interface Box {
  u0: number;
  u1: number;
  s0: number; // across the ground, the way the slope faces (horizontal), m
  s1: number;
  w0: number; // normal to the slope, m from the bottom of the stack
  w1: number;
  shift: number; // down the slope, m
  mat: number;
  drop: number; // back into the slope, m
}

export interface FrameState {
  viewProj: Float32Array;
  invViewProj: Float32Array;
  sunViewProj: Float32Array;
  treeViewProj: Float32Array;
  eye: number[];
  tanHalfFov: number;
  camR: number[];
  camU: number[];
  pitBack: number; // the pit's uphill wall behind the block's centre (m)
  pitFront: number; // where its floor gives way to the ramp (m)
  sun: number[]; // towards the sun, scene axes
  nvec: number[];
  sinSlope: number;
  cosSlope: number;
  siteGround: number; // m above the sea
  snowVertical: number; // the snow over the ground at the site, vertical (m)
  pitHalf: number;
  hour: number; // where in the layers buffer the block's layers are: a step, or the moment between two (Tester.between)
  slabHour: number;
  recordHour: number; // hours into the record of the block's layers: their ages count up to it
  slabRecordHour: number; // and of the sliding slab's
  resultsOffset: number; // layers drawn above the step's own top layer (snow coming in between two steps), which the load test didn't rate
  view: number;
  time: number;
  height: number;
  slabHeight: number;
  failDepth: number;
  crackReach: number; // m the crack along the plane that gave has run from its start (-1: the whole plane, as before)
  crackOrigin: number; // m along the slope from the block's centre where it started (+ downhill)
  crackWalls: boolean; // it runs through the pit's walls too (it spread)
  crownS: number; // m along the slope from the block's centre (- uphill) where the slab it releases breaks away; 0: none
  crownHalf: number; // m: that slab's half-width across the slope
  surfaceCracks: boolean; // draw the cracks on the snow's surface
  slopeBoxes: boolean; // the released slab and the snow round its crown and flanks are drawn as boxes
  lmax: number;
  nl: number;
  slabNl: number;
  snow: number;
  rain: number;
  wind: number[]; // m/s, scene axes
  skierMargin: boolean;
  cloud: number;
  fog: number; // 1/m
  cloudBase: number; // m above the column's ground
  cloudTop: number;
  snowline: number; // m above the sea
  topKind: number; // -1 no snow
  baseFirn: boolean;
  treeSnow: number;
  baseHeight: number;
  rampLen: number;
  flakes: number;
  // the record, for the light
  beam: number;
  shortwave: number;
  cosIncidence: number;
  skySeen: number;
  sunUpRecord: boolean;
  facesDeg: number;
  highlight: [number, number] | null; // layers of the block to outline: their top and bottom (m below the surface)
  glide: boolean; // the record is playing: the view and the light move on a little every frame
}

export interface Quality {
  scale: number; // the far land's resolution against the screen's
  steps: number;
  aoRays: number;
  farShadows: boolean;
  shadowSize: number;
  flakes: number;
  trees: number;
  msaa: number; // 4, or 1 on dense screens (the tone pass's FXAA smooths the edges)
  ratio: number; // the canvas's pixels per CSS pixel, at most
}

const MAX_BOXES = 32;
const BOX_FLOATS = 9;
const HDR: GPUTextureFormat = "rgba16float";
const FRAME_FLOATS = 148;
const TREE_VERTS = 6 * 8 * 6 + 8 * 6; // as scene.wgsl: TIERS x SEG squares of the crown, SEG of the trunk
const TREE_SHADOW = 2048;
const NB = 20; // as scene.wgsl: a snow box's face is NB x NB squares
const BOX_FINE = 6 * NB * NB * 6;
const NP = 40; // a face of the pit is NP x NP squares
const PIT_FACE = NP * NP * 6;

export class Renderer {
  private readonly context: GPUCanvasContext;
  private readonly format: GPUTextureFormat;
  private readonly frameBuf: GPUBuffer;
  private readonly skyBuf: GPUBuffer;
  private readonly lightBuf: GPUBuffer;
  private readonly boxes: GPUBuffer;
  private readonly lut: GPUTexture;
  private readonly bgl0: GPUBindGroupLayout;
  private readonly bgl1: GPUBindGroupLayout;
  private readonly skyTable: GPUComputePipeline;
  private readonly skyLight: GPUComputePipeline;
  private readonly skyBind0: GPUBindGroup;
  private readonly skyBind1: GPUBindGroup;
  private shadowBox!: GPURenderPipeline;
  private shadowBoxFine!: GPURenderPipeline;
  private boxFine!: GPURenderPipeline;
  private shadowPit!: GPURenderPipeline;
  private back!: GPURenderPipeline;
  private backCopy!: GPURenderPipeline;
  private nearPipe!: GPURenderPipeline;
  private pit!: GPURenderPipeline;
  private box!: GPURenderPipeline;
  private flake!: GPURenderPipeline;
  private tree!: GPURenderPipeline;
  private treeShadowPipe!: GPURenderPipeline;
  private readonly treeShadow: GPUTexture;
  private treeBuf: GPUBuffer | null = null;
  private treeCount = 0;
  private treesFor = "";
  private tone!: GPURenderPipeline;
  private readonly linSamp: GPUSampler;
  private readonly cmpSamp: GPUSampler;
  private shadow: GPUTexture;
  private bind0: GPUBindGroup | null = null;
  private bind1: GPUBindGroup | null = null;
  private toneBind: GPUBindGroup | null = null;
  private colour: GPUTexture | null = null; // multisampled, when there is multisampling
  private readonly samples: number;
  // passes left out when nothing they draw has changed
  private farKey = "";
  private boundMountain = false; // whether bind0 holds Mount Rainier and the land beyond, or their stand-ins
  private mountainAt = -1; // when they came after the first view (ms), for their fade; -1 in it from the start
  private farAt = 0;
  private treeKey = "";
  // the view the far land was last traced from, and frames it has been held while the record plays (draw)
  private farVp: Float32Array | null = null;
  private farHeld = 0;
  private treesHeld = 0;
  skippedFar = 0;
  skippedTrees = 0;
  private resolved: GPUTexture | null = null;
  private depth: GPUTexture | null = null;
  private backTarget: GPUTexture | null = null;
  private layers: GPUBuffer | null = null;
  private results: GPUBuffer | null = null;
  private near: NearTextures | null = null;
  private readonly NG = 384;
  private readonly compiling: Promise<unknown>[] = [];

  constructor(private readonly device: GPUDevice, readonly canvas: HTMLCanvasElement, private readonly terrain: Terrain, readonly quality: Quality) {
    this.samples = quality.msaa;
    this.context = canvas.getContext("webgpu")!;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device, format: this.format, alphaMode: "opaque" });
    const scene = device.createShaderModule({ code: sceneCode, label: "scene" });
    const sky = device.createShaderModule({ code: skyCode, label: "sky" });
    const toneMod = device.createShaderModule({ code: toneCode, label: "tone" });
    this.frameBuf = device.createBuffer({ size: FRAME_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "frame" });
    this.skyBuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "sky in" });
    this.lightBuf = device.createBuffer({ size: 80, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, label: "light" });
    this.boxes = device.createBuffer({ size: MAX_BOXES * BOX_FLOATS * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, label: "boxes" });
    this.lut = device.createTexture({ size: [128, 64], format: "rgba16float", usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, label: "sky table" });
    this.linSamp = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    this.cmpSamp = device.createSampler({ compare: "less", magFilter: "linear", minFilter: "linear" });
    this.shadow = this.makeShadow(quality.shadowSize);
    this.treeShadow = this.makeShadow(TREE_SHADOW);

    // the sky
    this.skyTable = device.createComputePipeline({ layout: "auto", compute: { module: sky, entryPoint: "skyTable" }, label: "sky table" });
    this.skyLight = device.createComputePipeline({ layout: "auto", compute: { module: sky, entryPoint: "skyLight" }, label: "sky light" });
    this.skyBind0 = device.createBindGroup({
      layout: this.skyTable.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.skyBuf } }, { binding: 1, resource: this.lut.createView() }],
    });
    this.skyBind1 = device.createBindGroup({
      layout: this.skyLight.getBindGroupLayout(1),
      entries: [{ binding: 0, resource: { buffer: this.skyBuf } }, { binding: 1, resource: this.lut.createView() }, { binding: 2, resource: { buffer: this.lightBuf } }],
    });

    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const unf = { sampleType: "unfilterable-float" as const };
    this.bgl0 = device.createBindGroupLayout({
      label: "scene",
      entries: [
        { binding: 0, visibility: VF, buffer: { type: "uniform" } },
        { binding: 1, visibility: VF, buffer: { type: "read-only-storage" } },
        { binding: 2, visibility: VF, buffer: { type: "read-only-storage" } },
        { binding: 3, visibility: VF, buffer: { type: "read-only-storage" } },
        { binding: 4, visibility: VF, texture: { sampleType: "float" } },
        { binding: 5, visibility: VF, sampler: { type: "filtering" } },
        { binding: 6, visibility: VF, texture: unf },
        { binding: 7, visibility: VF, texture: unf },
        { binding: 8, visibility: VF, texture: unf },
        { binding: 9, visibility: VF, texture: unf },
        { binding: 10, visibility: VF, texture: unf },
        { binding: 11, visibility: VF, texture: unf },
        { binding: 12, visibility: VF, texture: unf },
        { binding: 13, visibility: VF, texture: { sampleType: "float" } },
      ],
    });
    this.bgl1 = device.createBindGroupLayout({
      label: "scene extras",
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "depth" } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "comparison" } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "depth" } },
      ],
    });
    const only0 = device.createPipelineLayout({ bindGroupLayouts: [this.bgl0] });
    const both = device.createPipelineLayout({ bindGroupLayouts: [this.bgl0, this.bgl1] });
    const boxLayout: GPUVertexBufferLayout = {
      arrayStride: BOX_FLOATS * 4,
      stepMode: "instance",
      attributes: [
        { shaderLocation: 0, offset: 0, format: "float32x4" },
        { shaderLocation: 1, offset: 16, format: "float32x4" },
        { shaderLocation: 2, offset: 32, format: "float32" },
      ],
    };
    const shadowDepth: GPUDepthStencilState = { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" };
    this.pipe({
      layout: only0,
      vertex: { module: scene, entryPoint: "vsBoxShadow", buffers: [boxLayout] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: shadowDepth,
      label: "shadow: boxes",
    }, (p) => (this.shadowBox = p));
    this.pipe({
      layout: only0,
      vertex: { module: scene, entryPoint: "vsBoxFineShadow", buffers: [boxLayout] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: shadowDepth,
      label: "shadow: snow boxes",
    }, (p) => (this.shadowBoxFine = p));
    this.pipe({
      layout: only0,
      vertex: { module: scene, entryPoint: "vsPitShadow" },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: shadowDepth,
      label: "shadow: pit",
    }, (p) => (this.shadowPit = p));
    this.pipe({
      layout: only0,
      vertex: { module: scene, entryPoint: "vsFull" },
      fragment: { module: scene, entryPoint: "fsBack", targets: [{ format: HDR }] },
      label: "far land and sky",
    }, (p) => (this.back = p));
    const ms = { count: this.samples };
    const target = [{ format: HDR }];
    const depthOn: GPUDepthStencilState = { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" };
    this.pipe({
      layout: both,
      vertex: { module: scene, entryPoint: "vsFull" },
      fragment: { module: scene, entryPoint: "fsBackCopy", targets: target },
      depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "always" },
      multisample: ms,
      label: "far land laid in",
    }, (p) => (this.backCopy = p));
    this.pipe({
      layout: both,
      vertex: { module: scene, entryPoint: "vsNear" },
      fragment: { module: scene, entryPoint: "fsNear", targets: target },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: depthOn,
      multisample: ms,
      label: "near ground",
    }, (p) => (this.nearPipe = p));
    this.pipe({
      layout: both,
      vertex: { module: scene, entryPoint: "vsPit" },
      fragment: { module: scene, entryPoint: "fsBox", targets: target },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: depthOn,
      multisample: ms,
      label: "pit",
    }, (p) => (this.pit = p));
    this.pipe({
      layout: both,
      vertex: { module: scene, entryPoint: "vsBox", buffers: [boxLayout] },
      fragment: { module: scene, entryPoint: "fsBox", targets: target },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: depthOn,
      multisample: ms,
      label: "boxes",
    }, (p) => (this.box = p));
    this.pipe({
      layout: both,
      vertex: { module: scene, entryPoint: "vsBoxFine", buffers: [boxLayout] },
      fragment: { module: scene, entryPoint: "fsBox", targets: target },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: depthOn,
      multisample: ms,
      label: "snow boxes",
    }, (p) => (this.boxFine = p));
    this.pipe({
      layout: both,
      vertex: { module: scene, entryPoint: "vsFlake" },
      fragment: {
        module: scene,
        entryPoint: "fsFlake",
        targets: [{
          format: HDR,
          blend: {
            color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha", operation: "add" },
            alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
          },
        }],
      },
      depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less" },
      multisample: ms,
      label: "flakes",
    }, (p) => (this.flake = p));
    const treeLayout: GPUVertexBufferLayout = { arrayStride: 16, stepMode: "instance", attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }] };
    this.pipe({
      layout: both,
      vertex: { module: scene, entryPoint: "vsTree", buffers: [treeLayout] },
      fragment: { module: scene, entryPoint: "fsTree", targets: target },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: depthOn,
      multisample: ms,
      label: "trees",
    }, (p) => (this.tree = p));
    this.pipe({
      layout: only0,
      vertex: { module: scene, entryPoint: "vsTreeShadow", buffers: [treeLayout] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: shadowDepth,
      label: "shadow: trees",
    }, (p) => (this.treeShadowPipe = p));
    this.pipe({
      layout: "auto",
      vertex: { module: toneMod, entryPoint: "vsFull" },
      fragment: { module: toneMod, entryPoint: "fsTone", targets: [{ format: this.format }] },
      label: "tone",
    }, (p) => (this.tone = p));
  }

  private makeShadow(size: number): GPUTexture {
    return this.device.createTexture({ size: [size, size], format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, label: "shadow" });
  }

  /** The run's layers and the load test's results, which the snow is drawn from. */
  /** A program compiled off the page's thread, side by side with the others (and with the downloads). */
  private pipe(desc: GPURenderPipelineDescriptor, set: (p: GPURenderPipeline) => void) {
    this.compiling.push(this.device.createRenderPipelineAsync(desc).then(set));
  }

  /** Once every program is compiled: nothing is drawn before. */
  ready(): Promise<void> {
    return Promise.all(this.compiling).then(() => undefined);
  }

  setBuffers(layers: GPUBuffer, results: GPUBuffer) {
    this.layers = layers;
    this.results = results;
    this.bind0 = null;
  }

  /** The light buffer as sky.wgsl last wrote it (for checks). */
  async readLight(): Promise<number[]> {
    const b = this.device.createBuffer({ size: 80, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = this.device.createCommandEncoder();
    e.copyBufferToBuffer(this.lightBuf, 0, b, 0, 80);
    this.device.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const v = Array.from(new Float32Array(b.getMappedRange().slice(0)));
    b.unmap();
    b.destroy();
    return v;
  }

  /** The ground under the column (m above the sea), from the 10 m surface. */
  siteGround(): number {
    return this.near ? this.near.site.ground_m : 0;
  }

  /** The case's own 10 m square of land. */
  setNear(n: NearTextures) {
    if (this.near === n) return;
    this.near = n;
    this.bind0 = null;
  }

  /** How much of Mount Rainier and the land beyond shows, 0 to 1: they fade in over a second when they come after the
   * first view, and are simply there when they came before it. */
  mountainShown(): number {
    if (!this.terrain.mountain) return 0;
    if (this.mountainAt < 0) return 1;
    const x = Math.min(1, (performance.now() - this.mountainAt) / 1200);
    return x * x * (3 - 2 * x);
  }

  /** Whether the mountain came after the first view (and so faded in). */
  cameLate(): boolean {
    return this.mountainAt >= 0;
  }

  /** Whether the mountain is still fading in (frames must keep coming). */
  fading(): boolean {
    return this.terrain.mountain && this.mountainAt >= 0 && performance.now() - this.mountainAt < 1300;
  }

  private bindings() {
    const t = this.terrain;
    if (this.bind0 && this.boundMountain !== t.mountain) {
      // the mountain has come: bind it in place of the stand-ins, and fade it in if a view was already up
      this.bind0 = null;
      this.mountainAt = performance.now();
    }
    if (this.bind0 || !this.layers || !this.results || !this.near) return;
    this.boundMountain = t.mountain;
    this.bind0 = this.device.createBindGroup({
      layout: this.bgl0,
      entries: [
        { binding: 0, resource: { buffer: this.frameBuf } },
        { binding: 1, resource: { buffer: this.layers } },
        { binding: 2, resource: { buffer: this.results } },
        { binding: 3, resource: { buffer: this.lightBuf } },
        { binding: 4, resource: this.lut.createView() },
        { binding: 5, resource: this.linSamp },
        { binding: 6, resource: this.near.ground.createView() },
        { binding: 7, resource: this.near.surface.createView() },
        { binding: 8, resource: this.near.maxima.createView() },
        { binding: 9, resource: t.overview.createView() },
        { binding: 10, resource: t.overviewMax.createView() },
        { binding: 11, resource: t.far.createView() },
        { binding: 12, resource: t.farMax.createView() },
        { binding: 13, resource: t.land.createView() },
      ],
    });
  }

  private targets() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (this.resolved && this.resolved.width === w && this.resolved.height === h) return;
    this.colour?.destroy();
    this.resolved?.destroy();
    this.depth?.destroy();
    this.backTarget?.destroy();
    this.farKey = "";
    this.colour = this.samples > 1 ? this.device.createTexture({ size: [w, h], format: HDR, sampleCount: this.samples, usage: GPUTextureUsage.RENDER_ATTACHMENT, label: "scene" }) : null;
    this.resolved = this.device.createTexture({ size: [w, h], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, label: "scene resolved" });
    this.depth = this.device.createTexture({ size: [w, h], format: "depth24plus", sampleCount: this.samples, usage: GPUTextureUsage.RENDER_ATTACHMENT, label: "depth" });
    const bw = Math.max(1, Math.round(w * this.quality.scale));
    const bh = Math.max(1, Math.round(h * this.quality.scale));
    this.backTarget = this.device.createTexture({ size: [bw, bh], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, label: "far land" });
    this.bind1 = this.device.createBindGroup({
      layout: this.bgl1,
      entries: [
        { binding: 0, resource: this.shadow.createView() },
        { binding: 1, resource: this.cmpSamp },
        { binding: 2, resource: this.backTarget.createView() },
        { binding: 3, resource: this.treeShadow.createView() },
      ],
    });
    this.toneBind = this.device.createBindGroup({
      layout: this.tone.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: this.resolved.createView() },
        { binding: 1, resource: this.linSamp },
        { binding: 2, resource: { buffer: this.lightBuf } },
      ],
    });
  }

  draw(f: FrameState, boxes: Box[]) {
    this.bindings();
    if (!this.bind0 || !this.near) return;
    this.targets();
    const site = this.near.site;
    const info = this.terrain.info;
    const q = this.quality;
    // the scene's (x, z) to the 10 m grid's (col, row): x across the slope and z the way it faces, east and north turned by the aspect
    const A = f.facesDeg * (Math.PI / 180);
    const B = A - Math.PI / 2;
    // e = x sinB + z sinA; n = x cosB + z cosA; col = site_col + e / dx; row = site_row - n / dx
    const dx = info.grid.dx;
    const g0 = [site.site_col, Math.sin(B) / dx, Math.sin(A) / dx, 0];
    const g1 = [site.site_row, -Math.cos(B) / dx, -Math.cos(A) / dx, 0];
    const u = new Float32Array(FRAME_FLOATS);
    u.set(f.viewProj, 0);
    u.set(f.invViewProj, 16);
    u.set(f.sunViewProj, 32);
    u.set([f.eye[0], f.eye[1], f.eye[2], f.tanHalfFov], 48);
    u.set([f.sun[0], f.sun[1], f.sun[2], f.rampLen], 52);
    u.set([f.nvec[0], f.nvec[1], f.nvec[2], f.sinSlope], 56);
    u.set([f.siteGround, f.snowVertical, f.pitHalf, f.cosSlope], 60);
    u.set([f.hour, f.slabHour, f.view, f.time], 64);
    u.set([f.height, f.slabHeight, f.failDepth, f.lmax], 68);
    u.set([f.nl, f.slabNl, f.snow, f.rain], 72);
    u.set([f.wind[0], f.wind[1], f.wind[2], f.skierMargin ? 1 : 0], 76);
    u.set([f.camR[0], f.camR[1], f.camR[2], f.pitBack], 80);
    u.set([f.camU[0], f.camU[1], f.camU[2], f.pitFront], 84);
    u.set([f.cloud, f.fog, f.cloudBase, f.cloudTop], 88);
    u.set([f.snowline, f.topKind, f.baseFirn ? 1 : 0, f.treeSnow], 92);
    u.set(g0, 96);
    u.set(g1, 100);
    u.set([site.col0, site.row0, info.near.n, f.baseHeight], 104);
    u.set([info.far.u0, info.far.v0, info.far.dx, info.far.nx], 108);
    u.set([q.steps, q.aoRays, q.farShadows ? 1 : 0, (2 * Math.atan(f.tanHalfFov)) / this.canvas.height], 112);
    u.set(f.treeViewProj, 116);
    u.set(f.highlight ? [f.highlight[0], f.highlight[1], 1, 0] : [0, 0, 0, 0], 132);
    const shown = this.mountainShown();
    u.set([shown, f.crackReach, f.crackOrigin, f.crackWalls ? 1 : 0], 136);
    u.set([f.crownS, f.crownHalf, f.surfaceCracks ? 1 : 0, f.slopeBoxes ? 1 : 0], 140);
    u.set([f.recordHour, f.slabRecordHour, f.resultsOffset, 0], 144);
    // the trees round this site, planted once
    const key = `${this.near.id}|${f.facesDeg}`;
    if (key !== this.treesFor) {
      this.treesFor = key;
      const tr = plantTrees(this.terrain, site, f.facesDeg, 380, q.trees);
      this.treeCount = tr.length / 4;
      this.treeBuf?.destroy();
      this.treeBuf = this.device.createBuffer({ size: Math.max(16, tr.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, label: "trees" });
      if (tr.byteLength) this.device.queue.writeBuffer(this.treeBuf, 0, tr as Float32Array<ArrayBuffer>);
    }
    this.device.queue.writeBuffer(this.frameBuf, 0, u);
    const sk = new Float32Array(16);
    sk.set([f.sun[0], f.sun[1], f.sun[2], f.siteGround + f.eye[1]], 0);
    sk.set([f.beam, f.shortwave, f.cloud, f.cosIncidence], 4);
    sk.set([f.skySeen, f.sunUpRecord ? 1 : 0, 0.012, 0.7], 8);
    // the falling snow or rain (none when dry) and the depth it falls through under the cloud, for the sun's beam
    sk.set([f.fog, f.cloudBase, 0, 0], 12);
    this.device.queue.writeBuffer(this.skyBuf, 0, sk);
    // the snow boxes (finely divided) first, then the rest
    const isSnow = (b: Box) => b.mat === MAT.SNOW || b.mat === MAT.SLAB || b.mat === MAT.SLOPE;
    const sorted = [...boxes.filter(isSnow), ...boxes.filter((b) => !isSnow(b))].slice(0, MAX_BOXES);
    const n = sorted.length;
    const nSnow = sorted.filter(isSnow).length;
    const bf = new Float32Array(MAX_BOXES * BOX_FLOATS);
    for (let i = 0; i < n; i++) {
      const b = sorted[i];
      bf.set([b.u0, b.u1, b.s0, b.s1, b.w0, b.w1, b.shift, b.mat, b.drop], i * BOX_FLOATS);
    }
    this.device.queue.writeBuffer(this.boxes, 0, bf);

    const enc = this.device.createCommandEncoder({ label: "frame" });
    {
      const c = enc.beginComputePass({ label: "sky" });
      c.setPipeline(this.skyTable);
      c.setBindGroup(0, this.skyBind0);
      c.dispatchWorkgroups(16, 8);
      c.setPipeline(this.skyLight);
      c.setBindGroup(1, this.skyBind1);
      c.dispatchWorkgroups(1);
      c.end();
    }
    {
      const s = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: this.shadow.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        label: "shadow",
      });
      s.setBindGroup(0, this.bind0);
      s.setPipeline(this.shadowPit);
      s.draw(3 * PIT_FACE);
      s.setVertexBuffer(0, this.boxes);
      if (nSnow > 0) {
        s.setPipeline(this.shadowBoxFine);
        s.draw(BOX_FINE, nSnow);
      }
      if (n > nSnow) {
        s.setPipeline(this.shadowBox);
        s.draw(36, n - nSnow, 0, nSnow);
      }
      s.end();
    }
    // (to about a twentieth of a degree of sun and 2 cm of snow; while the record plays, at most every other frame)
    const treeKey = `${this.treesFor}|${f.sun.map((x) => x.toFixed(3)).join(",")}|${Math.round(f.snowVertical / 0.02)}|${f.pitHalf}|${f.rampLen}`;
    const holdTrees = treeKey !== this.treeKey && f.glide && this.treesHeld < 1;
    if (holdTrees) this.treesHeld++;
    if (treeKey !== this.treeKey && !holdTrees) {
      this.treeKey = treeKey;
      this.treesHeld = 0;
      const s = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: this.treeShadow.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        label: "shadow: trees",
      });
      if (this.treeCount > 0) {
        s.setBindGroup(0, this.bind0);
        s.setPipeline(this.treeShadowPipe);
        s.setVertexBuffer(0, this.treeBuf!);
        s.draw(TREE_VERTS, this.treeCount);
      }
      s.end();
    } else this.skippedTrees++;
    const farKey = [...f.viewProj, ...f.sun, f.cloud, f.fog, f.cloudBase, f.snowline, f.snowVertical, f.beam, f.shortwave, f.treeSnow, shown].map((x) => x.toFixed(5)).join(",");
    // while the record plays, the view glides and the light changes a little every frame: the far land is then traced
    // again at most every other frame (a frame's lag out there is a pixel or two at most), but at once when the view
    // turns further (a drag)
    const due = farKey !== this.farKey || f.time - this.farAt > 0.5;
    let turned = Infinity;
    if (this.farVp) {
      turned = 0;
      for (let k = 0; k < 16; k++) turned = Math.max(turned, Math.abs(f.viewProj[k] - this.farVp[k]));
    }
    const holdFar = due && f.glide && turned < 0.005 && this.farHeld < 1;
    if (holdFar) this.farHeld++;
    if (due && !holdFar) {
      this.farKey = farKey;
      this.farAt = f.time;
      this.farVp = f.viewProj.slice();
      this.farHeld = 0;
      const b = enc.beginRenderPass({
        colorAttachments: [{ view: this.backTarget!.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" }],
        label: "far land",
      });
      b.setBindGroup(0, this.bind0);
      b.setPipeline(this.back);
      b.draw(3);
      b.end();
    } else this.skippedFar++;
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [this.colour
          ? { view: this.colour.createView(), resolveTarget: this.resolved!.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "discard" }
          : { view: this.resolved!.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" }],
        depthStencilAttachment: { view: this.depth!.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
        label: "scene",
      });
      pass.setBindGroup(0, this.bind0);
      pass.setBindGroup(1, this.bind1!);
      pass.setPipeline(this.backCopy);
      pass.draw(3);
      pass.setPipeline(this.nearPipe);
      pass.draw(this.NG * this.NG * 6);
      if (this.treeCount > 0) {
        pass.setPipeline(this.tree);
        pass.setVertexBuffer(0, this.treeBuf!);
        pass.draw(TREE_VERTS, this.treeCount);
      }
      pass.setPipeline(this.pit);
      pass.draw(5 * PIT_FACE);
      pass.setVertexBuffer(0, this.boxes);
      if (nSnow > 0) {
        pass.setPipeline(this.boxFine);
        pass.draw(BOX_FINE, nSnow);
      }
      if (n > nSnow) {
        pass.setPipeline(this.box);
        pass.draw(36, n - nSnow, 0, nSnow);
      }
      if (f.flakes > 0) {
        pass.setPipeline(this.flake);
        pass.draw(6, f.flakes);
      }
      pass.end();
    }
    {
      const t = enc.beginRenderPass({
        colorAttachments: [{ view: this.context.getCurrentTexture().createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" }],
        label: "tone",
      });
      t.setPipeline(this.tone);
      t.setBindGroup(0, this.toneBind!);
      t.draw(3);
      t.end();
    }
    this.device.queue.submit([enc.finish()]);
  }
}
