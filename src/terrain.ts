// The land round each site, for the realistic view: the surfaces (terrain/bake_terrain.py stores them smaller and
// cuts a 10 m square round each site) as textures of heights, each with a pyramid of maxima over its cells for the far
// trace in scene.wgsl. The forest's crowns are added to the heights the trace sees, from the canopy cover and tree
// height.
//
// The land comes in two parts (8 December 2026, for the page's loading). The first view needs only the case's own
// square, the 10 m ground and the forest on it (about 0.3 MB); Mount Rainier at 20 m, the land beyond at 180 m and the
// whole forest (3.6 MB) come after, and until then stand-ins hold their places and the far trace stops at the square.

import { loader, type PartKey } from "./loading";

/** A grid in bake_terrain.py's planar coding (see decodePlanar). */
interface Planar {
  file: string;
  nx: number;
  ny: number;
  step: number;
  base: number;
  planes: number;
}

export interface NearSite {
  row0: number;
  col0: number;
  site_row: number;
  site_col: number;
  ground_m: number;
  model_height_m: number;
  base: number;
  planes: number;
  forest: { file: string; row0: number; col0: number; nx: number; ny: number }; // on the overview's grid
}

export interface TerrainInfo {
  grid: { nx: number; ny: number; dx: number; left: number; top: number };
  overview: Planar & { dx: number };
  far: Planar & { dx: number; u0: number; v0: number };
  landcover: { file: string; nx: number; ny: number };
  near: { n: number; dx: number; step: number; sites: Record<string, NearSite> };
  credits: string[];
}

const BASE = "data/terrain/";

async function fetchBytes(path: string, part: PartKey): Promise<Uint8Array> {
  return new Uint8Array(await loader.bytes(BASE + path, part));
}

let infoP: Promise<TerrainInfo> | null = null;

/** The land's index (terrain.json), asked for once. */
export function terrainInfo(): Promise<TerrainInfo> {
  return (infoP ??= loader.json<TerrainInfo>(BASE + "terrain.json", "cases"));
}

/** Start what the first view needs of the land downloading now: the ground and the forest of a case's square. */
export function prefetchSite(id: string): Promise<unknown> {
  const ground = loader.prefetch(`${BASE}near-${id}.bin.gz`, "ground");
  const forest = terrainInfo().then((info) => loader.prefetch(BASE + info.near.sites[id].forest.file, "ground"));
  return Promise.all([ground, forest]);
}

/** Start Mount Rainier, the land beyond and the whole forest downloading now, for Terrain.loadMountain to take. */
export function prefetchMountain() {
  void terrainInfo().then((info) => {
    loader.prefetch(BASE + info.overview.file, "land");
    loader.prefetch(BASE + info.far.file, "land");
    loader.prefetch(BASE + info.landcover.file, "land");
  }, () => undefined);
}

/** Heights (m) from bake_terrain.py's planar coding: whole steps above `base`, each stored as its remainder against a
 * plane through its west, north and north-west neighbours, zigzagged (0, 1, 2, 3 for 0, -1, 1, -2) and split into
 * byte planes. */
export function decodePlanar(bytes: Uint8Array, nx: number, ny: number, g: { step: number; base: number; planes: number }): Float32Array {
  const n = nx * ny;
  if (bytes.length !== n * g.planes) throw new Error(`terrain: ${bytes.length} bytes, expected ${n * g.planes}`);
  const q = new Int32Array(n);
  const out = new Float32Array(n);
  const p1 = g.planes > 1;
  const p2 = g.planes > 2;
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      const k = r * nx + c;
      let u = bytes[k];
      if (p1) u |= bytes[n + k] << 8;
      if (p2) u |= bytes[2 * n + k] << 16;
      const res = (u >>> 1) ^ -(u & 1);
      const pred = r > 0 ? (c > 0 ? q[k - 1] + q[k - nx] - q[k - nx - 1] : q[k - nx]) : c > 0 ? q[k - 1] : 0;
      q[k] = res + pred;
      out[k] = (q[k] + g.base) * g.step;
    }
  }
  return out;
}

function smooth(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The crowns' height above the ground (m) for a canopy cover (0 to 1) and a tree height (m); as scene.wgsl's forest. */
export function crown(cover: number, treeH: number): number {
  return treeH * 0.85 * smooth(0.15, 0.7, cover) * smooth(2, 9, treeH);
}

interface Level {
  w: number;
  h: number;
  data: Float32Array;
}

/** Maxima over cells (cell i between texels i and i + 1), then over 2 x 2 blocks of those, `levels` levels in all. The
 * cells are padded (with heights far below any land) to a multiple of 2^(levels - 1) each way, so every level halves
 * the one below exactly, as WebGPU's own mip sizes do. */
function maxPyramid(z: Float32Array, nx: number, ny: number, levels = 8): Level[] {
  const k = 1 << (levels - 1);
  const w0 = Math.ceil((nx - 1) / k) * k;
  const h0 = Math.ceil((ny - 1) / k) * k;
  const l0 = new Float32Array(w0 * h0).fill(-1e9);
  for (let r = 0; r < ny - 1; r++) {
    for (let c = 0; c < nx - 1; c++) {
      const i = r * nx + c;
      l0[r * w0 + c] = Math.max(z[i], z[i + 1], z[i + nx], z[i + nx + 1]);
    }
  }
  const out: Level[] = [{ w: w0, h: h0, data: l0 }];
  for (let L = 1; L < levels; L++) {
    const p = out[L - 1];
    const w = p.w / 2;
    const h = p.h / 2;
    const d = new Float32Array(w * h);
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const a = 2 * r * p.w + 2 * c;
        d[r * w + c] = Math.max(p.data[a], p.data[a + 1], p.data[a + p.w], p.data[a + p.w + 1]);
      }
    }
    out.push({ w, h, data: d });
  }
  return out;
}

function heightTexture(device: GPUDevice, z: Float32Array, w: number, h: number, label: string): GPUTexture {
  const t = device.createTexture({ size: [w, h], format: "r32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, label });
  device.queue.writeTexture({ texture: t }, z as Float32Array<ArrayBuffer>, { bytesPerRow: w * 4 }, [w, h]);
  return t;
}

function pyramidTexture(device: GPUDevice, levels: Level[], label: string): GPUTexture {
  const t = device.createTexture({
    size: [levels[0].w, levels[0].h],
    format: "r32float",
    mipLevelCount: levels.length,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label,
  });
  levels.forEach((l, i) => device.queue.writeTexture({ texture: t, mipLevel: i }, l.data as Float32Array<ArrayBuffer>, { bytesPerRow: l.w * 4 }, [l.w, l.h]));
  return t;
}

export interface NearTextures {
  id: string;
  site: NearSite;
  ground: GPUTexture; // the 10 m ground
  surface: GPUTexture; // the ground and the crowns
  maxima: GPUTexture;
  /** The ground and the crowns again, kept on the CPU (n by n, rows north to south), for the camera to stay above. */
  heights: Float32Array;
  n: number;
}

/** The ground and the crowns (m above the sea) at a point of a near square, in its cells (cell i at q = i), bilinear
 * as the scene's shader reads it; NaN off the square. */
export function nearHeightAt(near: NearTextures, qx: number, qy: number): number {
  const n = near.n;
  if (!(qx >= 0 && qy >= 0 && qx <= n - 1 && qy <= n - 1)) return NaN;
  const x0 = Math.floor(qx);
  const y0 = Math.floor(qy);
  const x1 = Math.min(n - 1, x0 + 1);
  const y1 = Math.min(n - 1, y0 + 1);
  const fx = qx - x0;
  const fy = qy - y0;
  const h = near.heights;
  const a = h[y0 * n + x0] + (h[y0 * n + x1] - h[y0 * n + x0]) * fx;
  const b = h[y1 * n + x0] + (h[y1 * n + x1] - h[y1 * n + x0]) * fx;
  return a + (b - a) * fy;
}

export class Terrain {
  info!: TerrainInfo;
  overview!: GPUTexture;
  overviewMax!: GPUTexture;
  far!: GPUTexture;
  farMax!: GPUTexture;
  land!: GPUTexture;
  mountain = false; // Mount Rainier and the land beyond are in (until then stand-ins hold their places)
  private cover!: Uint8Array;
  private treeH!: Uint8Array;
  private forestAll = false;
  private readonly forestIn = new Set<string>();
  private near = new Map<string, Promise<NearTextures>>();

  constructor(private readonly device: GPUDevice) {}

  /** The land's index, an empty forest, and stand-ins for the mountain and the land beyond: the far trace stops at the
   * case's own square until loadMountain. */
  async load(): Promise<void> {
    this.info = await terrainInfo();
    const lc = this.info.landcover;
    this.cover = new Uint8Array(lc.nx * lc.ny);
    this.treeH = new Uint8Array(lc.nx * lc.ny);
    this.land = this.device.createTexture({ size: [lc.nx, lc.ny], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, label: "land cover" });
    const blank = heightTexture(this.device, new Float32Array([-1e4]), 1, 1, "stand-in for the land not yet come");
    this.overview = this.overviewMax = this.far = this.farMax = blank;
  }

  /** The forest over a case's square, unless the whole forest is in already. */
  private async forestFor(id: string): Promise<void> {
    if (this.forestAll || this.forestIn.has(id)) return;
    const f = this.info.near.sites[id].forest;
    const b = await fetchBytes(f.file, "ground");
    if (this.forestAll || this.forestIn.has(id)) return;
    const lc = this.info.landcover;
    const n = f.nx * f.ny;
    const rgba = new Uint8Array(n * 4);
    for (let r = 0; r < f.ny; r++) {
      for (let c = 0; c < f.nx; c++) {
        const k = r * f.nx + c;
        const g = (f.row0 + r) * lc.nx + f.col0 + c;
        this.cover[g] = b[k];
        this.treeH[g] = b[n + k];
        rgba[k * 4] = b[k];
        rgba[k * 4 + 1] = b[n + k];
        rgba[k * 4 + 3] = 255;
      }
    }
    this.device.queue.writeTexture({ texture: this.land, origin: [f.col0, f.row0] }, rgba, { bytesPerRow: f.nx * 4 }, [f.nx, f.ny]);
    this.forestIn.add(id);
  }

  /** Mount Rainier at 20 m (with the forest's crowns on it), the land beyond at 180 m and the whole forest, in place of
   * the stand-ins (the renderer binds them anew when it sees `mountain`). */
  async loadMountain(): Promise<void> {
    const { overview: ov, far, landcover: lc } = this.info;
    const [ob, fb, lb] = await Promise.all([fetchBytes(ov.file, "land"), fetchBytes(far.file, "land"), fetchBytes(lc.file, "land")]);
    const n = lc.nx * lc.ny;
    this.cover = lb.slice(0, n);
    this.treeH = lb.slice(n, 2 * n);
    this.forestAll = true;
    const rgba = new Uint8Array(n * 4);
    for (let k = 0; k < n; k++) {
      rgba[k * 4] = this.cover[k];
      rgba[k * 4 + 1] = this.treeH[k];
      rgba[k * 4 + 3] = 255;
    }
    this.device.queue.writeTexture({ texture: this.land }, rgba, { bytesPerRow: lc.nx * 4 }, [lc.nx, lc.ny]);
    const zo = decodePlanar(ob, ov.nx, ov.ny, ov);
    for (let k = 0; k < zo.length; k++) zo[k] += crown(this.cover[k] / 255, (this.treeH[k] / 255) * 50);
    const zf = decodePlanar(fb, far.nx, far.ny, far);
    this.overview = heightTexture(this.device, zo, ov.nx, ov.ny, "overview");
    this.overviewMax = pyramidTexture(this.device, maxPyramid(zo, ov.nx, ov.ny), "overview maxima");
    this.far = heightTexture(this.device, zf, far.nx, far.ny, "far");
    this.farMax = pyramidTexture(this.device, maxPyramid(zf, far.nx, far.ny), "far maxima");
    this.mountain = true;
  }

  /** The canopy (cover 0..1, tree height m) at a point of the 10 m grid, bilinear on the overview's cells. */
  canopy(col: number, row: number): [number, number] {
    const { nx, ny } = this.info.landcover;
    const x = col / 2 - 0.5;
    const y = row / 2 - 0.5;
    const c0 = Math.max(0, Math.min(nx - 1, Math.floor(x)));
    const r0 = Math.max(0, Math.min(ny - 1, Math.floor(y)));
    const c1 = Math.min(nx - 1, c0 + 1);
    const r1 = Math.min(ny - 1, r0 + 1);
    const fx = Math.max(0, Math.min(1, x - c0));
    const fy = Math.max(0, Math.min(1, y - r0));
    const at = (a: Uint8Array, r: number, c: number) => a[r * nx + c];
    const bl = (a: Uint8Array) => (at(a, r0, c0) * (1 - fx) + at(a, r0, c1) * fx) * (1 - fy) + (at(a, r1, c0) * (1 - fx) + at(a, r1, c1) * fx) * fy;
    return [bl(this.cover) / 255, (bl(this.treeH) / 255) * 50];
  }

  /** The 10 m square round a case's site, loaded once. */
  nearFor(id: string): Promise<NearTextures> {
    let p = this.near.get(id);
    if (!p) {
      p = (async () => {
        const site = this.info.near.sites[id];
        if (!site) throw new Error(`no terrain for ${id}`);
        const nn = this.info.near.n;
        const [bytes] = await Promise.all([fetchBytes(`near-${id}.bin.gz`, "ground"), this.forestFor(id)]);
        loader.begin("build");
        const z = decodePlanar(bytes, nn, nn, { step: this.info.near.step, base: site.base, planes: site.planes });
        const zs = new Float32Array(z.length);
        for (let r = 0; r < nn; r++) {
          for (let c = 0; c < nn; c++) {
            const [cv, th] = this.canopy(site.col0 + c + 0.5, site.row0 + r + 0.5);
            zs[r * nn + c] = z[r * nn + c] + crown(cv, th);
          }
        }
        return {
          id,
          site,
          ground: heightTexture(this.device, z, nn, nn, `near ground ${id}`),
          surface: heightTexture(this.device, zs, nn, nn, `near surface ${id}`),
          maxima: pyramidTexture(this.device, maxPyramid(zs, nn, nn), `near maxima ${id}`),
          heights: zs,
          n: nn,
        };
      })();
      this.near.set(id, p);
      // a download that failed is asked for again next time, not kept as failed
      p.catch(() => {
        if (this.near.get(id) === p) this.near.delete(id);
      });
    }
    return p;
  }
}

/** Trees to draw round a site, from the canopy map: [x, z, height, crown radius] for each, in the scene's axes (x across
 * the slope, z the way it faces), within `reach` m but clear of the pit, the nearest `cap` of them. */
export function plantTrees(terrain: Terrain, site: NearSite, facesDeg: number, reach: number, cap: number): Float32Array {
  const A = (facesDeg * Math.PI) / 180;
  const B = A - Math.PI / 2;
  const dx = terrain.info.grid.dx;
  const hash = (x: number, y: number, k: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const step = 3.4;
  const found: { d: number; v: [number, number, number, number] }[] = [];
  for (let gz = -reach; gz <= reach; gz += step) {
    for (let gx = -reach; gx <= reach; gx += step) {
      const x = gx + (hash(gx, gz, 1) - 0.5) * step * 0.9;
      const z = gz + (hash(gx, gz, 2) - 0.5) * step * 0.9;
      const d = Math.hypot(x, z);
      if (d > reach || d < 16) continue;
      const col = site.site_col + (x * Math.sin(B) + z * Math.sin(A)) / dx;
      const row = site.site_row - (x * Math.cos(B) + z * Math.cos(A)) / dx;
      const [cover, treeH] = terrain.canopy(col, row);
      if (treeH < 2.5) continue;
      const p = Math.pow(Math.max(0, Math.min(1, (cover - 0.1) / 0.65)), 1.2);
      if (hash(gx, gz, 3) >= p) continue;
      const h = Math.min(45, treeH * (0.55 + 0.6 * hash(gx, gz, 4)));
      const r = h * (0.16 + 0.06 * hash(gx, gz, 5)) + 0.4;
      found.push({ d, v: [x, z, h, r] });
    }
  }
  found.sort((a, b) => a.d - b.d);
  const keep = found.slice(0, cap);
  const out = new Float32Array(keep.length * 4);
  keep.forEach((f, i) => out.set(f.v, i * 4));
  return out;
}
