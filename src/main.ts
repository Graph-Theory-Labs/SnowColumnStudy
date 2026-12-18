// Snow Column Demonstration: the study's layered snow model (sim/column.py), baked step by step by bake.py, drawn as a block of
// snow on the slope it was run for, with what the model was checked against. The load test rates every layer with
// the model's own strength law on the GPU (loadtest.wgsl) and finds the weight, or the skier's line load, at which the
// first layer gives. The report card lists the model's checks, hits and misses alike, from the study's own results.

import { type CourseEngine, type CourseLayer, type CoursePose, startCourse } from "./course/course";
import { crackHiss, whumpf } from "./sound";
import { type CardRow, type Case, type Condition, findCondition, loadManifest, loadRun, localTime, type Manifest, prefetchRun, type Run } from "./data";
import { ageWords, type Band, KIND_COLOURS, Labels, runName } from "./labels";
import { LiveColumn, type MadeIndex } from "./live";
import { loader, mb, sec } from "./loading";
import { firstToSpread, type LayerResult, LoadTest, MAX_LINE, SKIER_N_M, weakestUnderSkier, weakestUnderWeight } from "./loadtest";
import { add, cross, dot, invert, lookAt, mul, norm, perspective, scale, sub, type V3 } from "./mat";
import { type Box, MAT, type Quality, Renderer } from "./render";
import { type NearTextures, nearHeightAt, prefetchMountain, prefetchSite, Terrain, terrainInfo } from "./terrain";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const DEG = Math.PI / 180;
const FIXED_TIME = params.has("time") ? Number(params.get("time")) : null; // the scene's clock held still (checks)
const BLEND = params.get("blend") !== "0"; // ?blend=0: the record plays step by step, as before 12 December 2026 (checks)
const T_LOAD = 2.4; // seconds for the load to grow to the one that breaks the block
/** The seconds the test takes to load, the course's choice (courseEngine.test), else T_LOAD. */
let tLoad = T_LOAD;
const T_SLIDE = 3.2; // seconds the slab is shown sliding off
const T_CRACK = 0.9; // seconds the crack is shown running (it runs at tens of metres a second: slowed down to be seen)
const CRACK_SHOWN_M = 6; // m the crack is drawn running out to, through the pit's walls
const REMOTE_M = 15; // m below the block, on flatter ground, where the person stands for a crack set off from below
const CROWN_M = 3.5; // m uphill of the pit's back wall where a released slab breaks away (its crown), as drawn
const SLAB_HALF = 5; // m: half the width of the slab a spreading crack releases round the pit, as drawn
const SLOPE_RUN = 1.3; // m the released slab is shown running down the slope before the view holds
const SLOPE_VIEW = { yaw: 35, pitch: 24, dist: 10 }; // the camera, from the side and a way off, to show a slab released round the pit
const SLOPE_HOLD = 1.5; // s the camera stays on the released slab before it comes back to the block, to read what gave
const MAX_WEIGHT = 4096; // kg/m2: the most the load test tries
const VERDICT_CLASS: Record<string, string> = {
  pass: "good", close: "good", hit: "good", fitted: "plain", "mean only": "warn", "too slow": "warn", "too little": "warn", "too often": "warn",
  "adds nothing": "warn", failed: "bad", miss: "bad",
};

type TestKind = "weight" | "skier" | "remote";
interface Test {
  kind: TestKind;
  phase: "loading" | "cracking" | "sliding" | "collapsed" | "held" | "nothing";
  spread: boolean; // the crack spreads through the slope (the teaching rule for cracks; live/crack.py)
  slides: boolean; // the slab slides off after the crack (else it settles onto the collapsed layer)
  collapse: number; // m the slab drops when the layer collapses
  crackFrom: number; // m along the slope from the block's centre where the crack starts (+ downhill)
  localReach: number; // m a crack that doesn't spread runs, round where the person stands
  slope: boolean; // the crack releases the slab round the pit, not the block's alone (a person's crack that spreads on a slope)
  t0: number;
  target: number;
  layer: number;
  failDepth: number; // m below the surface: the bottom of the layer that gave
  text: string;
}
interface Slab {
  step: number; // the step before the model released it: drawn from that step's stack
  thick: number;
  t0: number;
}

let manifest: Manifest;
let run: Run;
let renderer: Renderer;
let tester: LoadTest;
let step = 0;
let playing = false;
let speed = 12; // hours of the record a second
let view = 0;
let latest: LayerResult[] = [];
let latestStep = -1; // the step `latest` rates
let latestCount = 0; // and that step's layers
let pendingKey = "";
let test: Test | null = null;
let slab: Slab | null = null;
let lastNow = 0;
let rimLift = NaN; // degrees the eye is raised over the pit's rim to see the whole block (NaN: to be found afresh)
let frameHv = NaN; // the block's height (vertical, m) the camera frames it by (NaN: the block's own, afresh)
let hover = -1; // the layer under the pointer
let hoverBand: Band | null = null; // what is outlined on the block: the layer under the pointer, or a label's run
let hoverTag: Band | null = null; // the run whose label is under the pointer
let pointer: { x: number; y: number } | null = null; // the mouse over the view
let tapAt: { x: number; y: number } | null = null; // a tap on a touch screen, to be resolved in the next frame
let picked: { band: Band; layer: number; tag: boolean; step: number } | null = null; // what a tap picked, kept until the next tap or drag
let dragging = false;
let labels: Labels;
let showLabels = params.get("labels") !== "0";
let lastLabelKey = "";
let mountainError = ""; // why Mount Rainier and the land round it didn't come, if they didn't
// the page's own panels where they last were (kept by a ResizeObserver, so the frame reads them without forcing a layout)
type BoxId = "title" | "readout" | "panel" | "card";
const ui: Record<BoxId, DOMRect | null> = { title: null, readout: null, panel: null, card: null };
let uiSeen = 0;
let viewShift = NaN; // how far up the block's middle is drawn (in clip space), eased to the middle of the free screen
let labelMs = 0; // the labels' update time, smoothed (checks/labels.mjs)
let frames = 0;
let gpu: GPUDevice;
let terrain: Terrain;
let lastDrawKey = "";
let lastDrawAt = 0;
let drawn = 0;
let skipped = 0;
let resultsSeen = 0; // load-test results that have come back, so a new one is drawn
let fpsBox: HTMLElement | null = null;
let aimEase = 0; // 0 to 1: how far the camera's aim has moved towards a load test's resting slab
let slopeEase = 0; // 0 to 1: how far the camera has drawn back and up the slope to show a slab released round the pit
let switchGen = 0; // the latest case switch asked for: a switch overtaken by a later one drops its result
let testAsk = 0; // bumped when a load test starts or is reset: a test's result applies only if nothing changed meanwhile
let lostInfo: GPUDeviceLostInfo | null = null; // the graphics card, once lost: everything stops and the page says so
const logged = new Set<string>(); // errors logged already: one that repeats (every frame, say) is logged once
// the pit round the block, sized from the deepest block of the run: half its width across the slope, how far its uphill
// wall stands behind the block's centre, how far downhill its floor runs before the ramp, and the ramp's length
let pitHalf = 1.5;
const PIT_BACK = 1.15;
let pitFront = 2;
let rampLen = 3;
const cam = { yaw: Number(params.get("yaw") ?? 18), pitch: Number(params.get("pitch") ?? 6), dist: Number(params.get("dist") ?? 3.6) };
// the course (src/course), which the page opens on: a lesson player drives the page through CourseEngine, with its own
// cards in place of the research page's panels. It frames the block in what its cards leave free, outlines the parts a
// lesson names, and reads the camera's pose to point at depths on the block. The research page, the snow lab, opens
// with ?lab, or with any of its own settings in the address (hereUrl writes them, so its links, reloads and checks come
// back to it); ?learn opens the course whatever else is there.
const LAB_KEYS = ["lab", "cond", "hour", "mode", "yaw", "pitch", "dist", "play", "test", "card", "labels", "air", "snowfall", "facets", "pack", "calm", "drift", "winter", "made", "hoar", "hoar_at", "aspect", "wind", "grow", "check", "panel"];
const learn = params.has("learn") || !LAB_KEYS.some((k) => params.has(k));
let courseInset: { l: number; r: number; t: number; b: number } | null = null;
let courseHighlight: [number, number] | null = null;
let courseFrame: (() => void) | null = null;
let coursePose: CoursePose | null = null;
let viewShiftX = NaN;

function noGpu() {
  loader.hide();
  $("nogpu").classList.add("on");
}

function lastStep() {
  return run.steps - 1;
}

function clampStep(s: number) {
  return Math.max(0, Math.min(lastStep(), s));
}

function fmt(v: number, d = 0) {
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

function daily() {
  return run.cond.step_h >= 24;
}

/** The speed a case opens at, in hours of the record a second: half a day a second, or a week a second for a
 * record kept by the day. */
function openingSpeed() {
  return daily() ? 168 : 12;
}

/** Log an error, once: one that repeats every frame would flood the console. Quiet once the graphics card is lost
 * (every GPU call fails then, and the page has said so). */
function logOnce(what: string, e: unknown) {
  if (lostInfo) return;
  const text = e instanceof Error ? (e.stack ?? `${e.name}: ${e.message}`) : String(e);
  const key = `${what}|${text.split("\n")[0]}`;
  if (logged.has(key) || logged.size >= 100) return;
  logged.add(key);
  console.error(`${what}: ${text}`);
}

// ---------------------------------------------------------------- the slope's frame

function slopeFrame(c: Condition) {
  const psi = c.site.slope_deg * DEG;
  const D: V3 = [0, -Math.sin(psi), Math.cos(psi)];
  const N: V3 = [0, Math.cos(psi), Math.sin(psi)];
  return { D, N };
}

/** East, north and up (the weather's axes) to the scene's: x across the slope, y up, z the way the slope faces. */
function toScene(c: Condition, e: number, n: number, u: number): V3 {
  const A = c.site.faces_deg * DEG;
  const B = A - Math.PI / 2;
  return [e * Math.sin(B) + n * Math.cos(B), u, e * Math.sin(A) + n * Math.cos(A)];
}

// ---------------------------------------------------------------- cases and conditions

function fillConditions() {
  const sel = $<HTMLSelectElement>("cond");
  for (const k of manifest.cases) {
    const g = document.createElement("optgroup");
    g.label = k.name;
    for (const c of k.conditions) {
      const o = document.createElement("option");
      o.value = c.id;
      o.textContent = c.name;
      g.append(o);
    }
    sel.append(g);
  }
  const g = document.createElement("optgroup");
  g.label = "Run live on your graphics card";
  for (const [k, name] of Object.entries(LIVE_NAMES)) {
    if (k === "made") continue; // the course's, not the research page's
    const o = document.createElement("option");
    o.value = `live-${k}`;
    o.textContent = name;
    g.append(o);
  }
  sel.append(g);
  sel.addEventListener("change", () => void setCondition(sel.value).catch(switchFailed));
}

/** The case on the screen, as the Case menu names it. */
function shownId(): string {
  return run.kase.id.startsWith("live-") ? run.kase.id : run.cond.id;
}

/** A switch whose files didn't come: the menu goes back to the case on the screen, and the panel says what failed. */
function switchFailed(e: unknown) {
  if (lostInfo) return;
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`Snow Column Demonstration: a case didn't load: ${msg}`);
  if (run) $<HTMLSelectElement>("cond").value = shownId();
  $("result").textContent = `That case didn't load (${msg}).`;
}

/** Where a condition opens: a little before the reported hour for a case with a report, 1 November for a winter. */
function openingStep(c: Condition): number {
  if (c.mark_step >= 0) return Math.max(0, c.mark_step - (c.step_h >= 24 ? 7 : 30));
  if (c.measured) return 31;
  return 0;
}

/** The step of `r` at the moment of step `s` of the run before it. */
function sameMoment(prev: Run, s: number, next: Condition): number {
  const t = Date.parse(prev.cond.start_utc + ":00Z") + s * prev.cond.step_h * 3600e3;
  return Math.round((t - Date.parse(next.start_utc + ":00Z")) / (next.step_h * 3600e3));
}

/** Switch to a baked condition. Its run and its site's land come first, while the view stays on the case before, and
 * then all of it is put on the screen at once (useRun). Resolves false when a later switch overtook this one (its
 * result is dropped: the menu, and arrow keys in it, can ask for several before the first has come); rejects when its
 * files didn't come. */
async function setCondition(id: string, at?: number): Promise<boolean> {
  if (id.startsWith("live-")) {
    const which = id.slice(5) as LiveCase;
    // a baked Paradise winter becomes the same winter run live
    const w = run?.cond.id.match(/^paradise-(\d{4})$/);
    if (which === "paradise" && w) liveWinter = Number(w[1]);
    return setLive(which, at);
  }
  const found = findCondition(manifest, id);
  if (!found) return false;
  const gen = ++switchGen;
  $<HTMLSelectElement>("cond").value = id;
  let next: Run;
  let near: NearTextures;
  try {
    [next, near] = await Promise.all([loadRun(manifest, found.kase, found.cond), terrain.nearFor(family(found.kase))]);
  } catch (e) {
    if (gen !== switchGen || lostInfo) return false;
    throw e;
  }
  if (gen !== switchGen || lostInfo) return false;
  // the moment on the screen now, in the new run (the same place's other runs), or where the case opens
  const prevCase = run?.kase.id;
  if (at === undefined && run && family(run.kase) === family(found.kase) && prevCase !== found.kase.id) at = sameMoment(run, step, found.cond);
  if (at === undefined) at = prevCase !== found.kase.id ? openingStep(found.cond) : step;
  $("live-row").hidden = true;
  useRun(next, near, at);
  if (prevCase !== found.kase.id) {
    speed = openingSpeed();
    $<HTMLSelectElement>("speed").value = String(speed);
  }
  drawChart();
  return true;
}

/** Put a run on the screen with its site's land, at a step inside it, all at once. Frames are drawn while a switch
 * waits for its files, and none may see the new run at the old one's step (past its end, where its numbers are
 * undefined) or with the other site's land. Also sizes the pit wide enough to see the run's deepest block from inside. */
function useRun(next: Run, near: NearTextures, at: number) {
  run = next;
  tester.setRun(run);
  renderer.setBuffers(tester.layers, tester.res);
  renderer.setNear(near);
  landNear = near;
  let hv = 0;
  for (let s = 0; s < run.steps; s++) hv = Math.max(hv, run.height(s));
  hv /= Math.max(run.cond.cos_slope, 0.2);
  pitHalf = Math.max(1.4, Math.min(3.5, 0.9 + 0.3 * hv));
  pitFront = Math.max(1.6, Math.min(5, 1.2 + 0.55 * hv));
  rampLen = Math.max(2.5, 1.3 * hv * run.cond.cos_slope);
  resetTest();
  slab = null;
  picked = null;
  pendingKey = "";
  latest = [];
  rimLift = NaN;
  frameHv = NaN;
  releaseReadout();
  step = clampStep(at);
  $<HTMLInputElement>("scrub").max = String(lastStep());
  $<HTMLInputElement>("scrub").value = String(Math.floor(step));
}

// ---------------------------------------------------------------- between two steps

/** The block as drawn: a step's own layers, or, while the record plays from one step to the next, that step's layers at
 * the thicknesses they have that far on, under the snow coming in (between). */
interface Drawn {
  s: number; // the step whose layers they are: the load test's, the labels' and the readout's
  slot: number; // where the renderer reads them in the layers buffer: the step, or Tester.between
  nl: number; // layers drawn
  H: number; // the block's height (m)
  base: number; // the base layer's thickness: the pit's floor (m)
  above: number; // snow coming in, drawn over the step's own top layer (m)
  over: number; // the layers it is drawn as, over the step's own
  dz: Float32Array | null; // the step's own layers' thickness as drawn, by their place from the surface (null: as they are)
  aboveCodes: number[]; // the kind-and-cause codes of the snow coming in, from the surface down
  aboveDz: number[]; // and its layers' thickness as drawn (m)
}

let drawnBlock: Drawn = { s: 0, slot: 0, nl: 0, H: 0, base: 0, above: 0, over: 0, dz: null, aboveCodes: [], aboveDz: [] };
// scratch for `between`, reused each frame
let betweenDz = new Float32Array(0);
let betweenLayers = new Float32Array(0);
let iceB = new Float64Array(0);
let highB = new Float64Array(0);
let betweenFor: { run: Run; s: number; f: number } | null = null; // what drawnBlock was last worked out for
/** A layer's ice, in kg/m², at the least, so that one with none still has a place in the ice under the layers. */
const ICE_FLOOR = 1e-3;

function ownStep(s: number): Drawn {
  return { s, slot: s, nl: run.count(s), H: run.height(s), base: run.base(s), above: 0, over: 0, dz: null, aboveCodes: [], aboveDz: [] };
}

/** The block a share f of the way from step s to the next. The record doesn't say what the snow did between its steps (a
 * daily one keeps each day's end), so as it plays the one step is drawn turning into the next rather than jumping to it.
 * Each of step s's layers keeps its place in the stack, its kind and its ice, and is followed by the ice under it: snow
 * keeps its ice as it settles, so the ice under a layer's top and under its bottom say where those are in the next step
 * too, and they move there in a straight line (the layer thinning, so growing denser, as it settles). The next step's
 * snow above all of step s's ice (snow that fell or drifted in) grows in on top from nothing, as the next step's own top
 * layers; snow that melted or blew away from the top thins to nothing. Where layers merge, or one changes its kind, the
 * next step shows it when it comes. */
function between(s: number, f: number): Drawn {
  const lmax = manifest.layers_max;
  const L = run.layers;
  const nA = run.count(s);
  const nB = run.count(s + 1);
  if (!(f > 0) || nA < 1 || nB < 1) return ownStep(s);
  if (betweenDz.length < lmax) {
    betweenDz = new Float32Array(lmax);
    betweenLayers = new Float32Array(lmax * 6);
    iceB = new Float64Array(lmax + 1);
    highB = new Float64Array(lmax + 1);
  }
  const oA = s * lmax * 6;
  const oB = (s + 1) * lmax * 6;
  // the next step's snow from the bottom up (its base layer apart): the ice under each of its boundaries, and their
  // heights over the base
  iceB[0] = 0;
  highB[0] = 0;
  for (let j = 0; j < nB - 1; j++) {
    const i = nB - 2 - j;
    iceB[j + 1] = iceB[j] + Math.max(L[oB + i * 6 + 1], 0) + ICE_FLOOR;
    highB[j + 1] = highB[j] + L[oB + i * 6];
  }
  const allB = iceB[nB - 1];
  const snowB = highB[nB - 1];
  // where the snow with ice m under it is in the next step (asked for in rising m): within a layer, in proportion to its
  // ice; over all of the next step's ice, at its top
  let jb = 0;
  const heightB = (m: number) => {
    if (m >= allB) return snowB;
    while (jb < nB - 2 && iceB[jb + 1] <= m) jb++;
    const dm = iceB[jb + 1] - iceB[jb];
    return highB[jb] + (dm > 0 ? ((m - iceB[jb]) / dm) * (highB[jb + 1] - highB[jb]) : 0);
  };
  // step s's own snow layers, from the bottom up, each top moved that far towards where its ice is in the next step
  const dz = betweenDz;
  let ice = 0;
  let high = 0;
  let drawnTop = 0;
  for (let j = 0; j < nA - 1; j++) {
    const i = nA - 2 - j;
    ice += Math.max(L[oA + i * 6 + 1], 0) + ICE_FLOOR;
    high += L[oA + i * 6];
    const top = high + (heightB(ice) - high) * f;
    dz[i] = Math.max(0, top - drawnTop);
    drawnTop = top;
  }
  const base = run.base(s) + (run.base(s + 1) - run.base(s)) * f;
  dz[nA - 1] = base;
  // the next step's snow over all of step s's ice: its top layers, or the part of one over it, growing in
  const out = betweenLayers;
  let over = 0;
  let above = 0;
  const stepH = run.cond.step_h;
  // (with no room left for another layer, the snow still to come goes onto step s's own top layer)
  let spareDz = 0;
  let spareIce = 0;
  let spareLiq = 0;
  for (let i = 0; i < nB - 1; i++) {
    const j = nB - 2 - i;
    const lo = iceB[j];
    const hi = iceB[j + 1];
    if (hi <= ice) break;
    const share = (hi - Math.max(lo, ice)) / Math.max(hi - lo, 1e-12);
    const o = oB + i * 6;
    if (over + nA >= lmax) {
      spareDz += L[o] * share * f;
      spareIce += L[o + 1] * share * f;
      spareLiq += L[o + 2] * share * f;
      continue;
    }
    const k = over * 6;
    out[k] = L[o] * share * f;
    out[k + 1] = L[o + 1] * share * f;
    out[k + 2] = L[o + 2] * share * f;
    out[k + 3] = L[o + 3];
    out[k + 4] = L[o + 4] - stepH; // its age counted to step s's hour (the shader draws its tone from when it was laid)
    out[k + 5] = L[o + 5];
    above += out[k];
    over++;
  }
  // and step s's own layers under it, as they are but for their thickness
  for (let i = 0; i < nA; i++) {
    const k = (over + i) * 6;
    const o = oA + i * 6;
    out[k] = dz[i];
    out[k + 1] = L[o + 1];
    out[k + 2] = L[o + 2];
    out[k + 3] = L[o + 3];
    out[k + 4] = L[o + 4];
    out[k + 5] = L[o + 5];
  }
  if (spareDz > 0 && nA > 1) {
    const k = over * 6;
    dz[0] += spareDz;
    out[k] += spareDz;
    out[k + 1] += spareIce;
    out[k + 2] += spareLiq;
  }
  let H = above;
  for (let i = 0; i < nA; i++) H += dz[i];
  tester.writeBetween(out.subarray(0, (over + nA) * 6));
  const aboveCodes: number[] = [];
  const aboveDz: number[] = [];
  for (let k = 0; k < over; k++) {
    aboveCodes.push(out[k * 6 + 5]);
    aboveDz.push(out[k * 6]);
  }
  return { s, slot: tester.between, nl: over + nA, H, base, above, over, dz, aboveCodes, aboveDz };
}

/** A layer of step s's as drawn: its thickness this frame (between). */
function drawnDz(s: number, i: number): number {
  return drawnBlock.s === s && drawnBlock.dz ? drawnBlock.dz[i] : run.layer(s, i).dz;
}

/** The snow over the base (m, normal to the slope), and the kind of the layer at its surface (-1 when there is none). */
function snowAt(s: number): { depth: number; top: number } {
  let depth = 0;
  for (let i = 0; i < run.count(s); i++) {
    const l = run.layer(s, i);
    if (l.kind !== 6) depth += l.dz;
  }
  const top = run.count(s) > 0 ? run.layer(s, 0).kind : 6;
  return { depth, top: depth > 0.02 && top !== 6 ? top : -1 };
}

// ---------------------------------------------------------------- the load test

function layerWords(s: number, i: number): string {
  const L = run.layer(s, i);
  const below = i + 1 < run.count(s) ? run.layer(s, i + 1) : null;
  const age = L.age / 24;
  let w = L.kind === 7 || L.kind === 2 ? runName(manifest, L.kind, L.cause) : manifest.kinds[L.kind];
  // a hoar layer's age runs from its burial (its strength law reads it so)
  if (L.kind === 7 && i > 0) w += age < 1 ? ` (buried ${fmt(L.age)} hours)` : ` (buried ${fmt(age, 1)} days)`;
  else if (L.kind !== 6) w += age < 1 ? ` (${fmt(L.age)} hours old)` : ` (${fmt(age, 1)} days old)`;
  if (below && below.kind === 5) w += " on a crust";
  return w;
}

/** A labelled run of layers, for the readout while its label is under the pointer. */
function runWords(s: number, b: Band): string {
  let dz = 0;
  let ice = 0;
  let a0 = Infinity;
  let a1 = 0;
  for (let i = b.i0; i <= b.i1; i++) {
    const L = run.layer(s, i);
    dz += L.dz;
    ice += L.ice;
    a0 = Math.min(a0, L.age);
    a1 = Math.max(a1, L.age);
  }
  const n = b.i1 - b.i0 + 1;
  const ages = b.kind === 7 && b.top > 0 ? `buried ${ageWords(a0, a1)}` : `${ageWords(a0, a1)} old`;
  let w = `<span class="k">Layers:</span> ${runName(manifest, b.kind, b.cause)} · ${fmt(dz * 100, 1)} cm${n > 1 ? ` in ${n} layers` : ""} · ${ages} · ${fmt(ice / Math.max(dz, 1e-6))} kg/m³`
    + ` · ${fmt(b.top * 100)} to ${fmt(b.bottom * 100)} cm down`;
  const res = resultsNow(s);
  if (res) {
    let v = Infinity;
    for (let i = b.i0; i <= b.i1; i++) if (res[i]?.rated) v = Math.min(v, res[i].natural);
    if (Number.isFinite(v)) w += ` · lowest index ${fmt(v, 2)}`;
  }
  return w;
}

/** The layer at index i of step s as a band of the block. */
function layerBand(s: number, i: number): Band {
  // (where it is drawn: between two steps, under the snow coming in)
  let top = drawnBlock.s === s ? drawnBlock.above : 0;
  for (let k = 0; k < i; k++) top += drawnDz(s, k);
  const L = run.layer(s, i);
  return { top, bottom: top + drawnDz(s, i), i0: i, i1: i, kind: L.kind, cause: L.cause };
}

/** The load test's ratings of step s's layers: this step's, or while playing a step or two behind, matched from the
 * bottom (the stack grows at its top); null when there are none near enough. */
function resultsNow(s: number): LayerResult[] | null {
  if (latestStep < 0 || !latest.length || Math.abs(latestStep - s) > 6) return null;
  const n = run.count(s);
  const out: LayerResult[] = [];
  for (let i = 0; i < n; i++) {
    const j = i + latestCount - n;
    out.push(j >= 0 && j < latestCount ? latest[j] : { rated: false, natural: 99, skier: -1, breakWeight: -1, breakLine: -1, top: 0, dz: 0, natural0: 99, rc: -1, propLine: -1, rcFlat: -1, propLineFlat: -1, collapse: -1, aSkier: -1, slideDeg: -1 });
  }
  return out;
}

/** The layer the strength margin view shows weakest (-1 none): the model's own at rest, the load test's under a load. */
function weakestLayer(s: number, res: LayerResult[] | null): number {
  if (run.cond.sin_slope <= 0) return -1;
  if (!test) {
    if (!(run.at(s, "natural_min") < 90)) return -1;
    const d = run.at(s, "natural_slab_m"); // the snow over the weakest layer
    let top = 0;
    for (let i = 0; i < run.count(s); i++) {
      if (Math.abs(top - d) < 0.001) return i;
      top += run.layer(s, i).dz;
    }
    return -1;
  }
  if (!res) return -1;
  let best = -1;
  let low = Infinity;
  res.forEach((x, i) => {
    if (!x.rated) return;
    const v = test!.kind === "skier" && x.skier >= 0 ? x.skier : x.natural;
    if (v < low) {
      low = v;
      best = i;
    }
  });
  return best;
}

function resetTest() {
  testAsk++;
  test = null;
  $("result").textContent = "";
  $("test").textContent = "Run the load test";
}

/** A line load in a skier's terms: Gaume and Reuter's (2017) skier standing (780 N/m), weighting the skis (1,950) and
 * jumping (3,900). */
function personWords(n: number): string {
  if (n < 700) return "less than a skier standing";
  if (n < 860) return "about a skier standing";
  if (n < 1750) return "more than a skier standing, less than one weighting the skis";
  if (n < 2150) return "about a skier weighting the skis";
  if (n < 3500) return "more than that, less than a skier jumping";
  return "about a skier jumping";
}

async function runTest() {
  if (test) {
    resetTest();
    return;
  }
  if (lostInfo) return;
  const ask = ++testAsk;
  playing = false;
  $("play").textContent = "Play";
  slab = null;
  const s = Math.floor(step);
  // the test is of the step's own layers: the block stops between steps (where a pause left it) and is drawn as they are
  step = s;
  const kind = $<HTMLSelectElement>("load").value as TestKind;
  const now = performance.now() / 1000;
  $("test").textContent = "Reset";
  const none = { spread: false, slides: false, collapse: 0, crackFrom: 0, localReach: 0, slope: false };
  const flatGround = run.cond.sin_slope <= 0;
  if (flatGround && kind === "weight") {
    test = { kind, phase: "nothing", t0: now, target: 0, layer: -1, failDepth: -1, ...none, text: "Flat ground: the snow has no shear stress to give under a weight, so this test needs a slope. A person can still collapse a weak layer here: try a skier." };
    return;
  }
  let r: LayerResult[];
  try {
    r = await tester.compute(s, 0, SKIER_N_M);
  } catch (e) {
    logOnce("Snow Column Demonstration: the load test failed", e);
    if (ask === testAsk) resetTest();
    return;
  }
  // reset, or another case or hour taken, while the GPU worked: the result is for what was on the screen before
  if (ask !== testAsk || lostInfo) return;
  const angle = (Math.asin(Math.min(1, run.cond.sin_slope)) * 180) / Math.PI;
  if (kind !== "weight") {
    // a person: the load grows until the stretch of a weak layer they fail is long enough for the crack to spread
    // (crack.py); then it runs through the slope, and the slab slides if the slope is steeper than a broken layer holds
    const flat = kind === "remote" || flatGround; // on flat ground the person stands on the layer they collapse
    const sp = firstToSpread(r, flat);
    const init = weakestUnderSkier(r);
    if (sp.layer >= 0) {
      const L = r[sp.layer];
      const where = `${layerWords(s, sp.layer)}, ${fmt(L.top * 100)} cm down`;
      const slides = angle >= L.slideDeg;
      const rc = flat ? L.rcFlat : L.rc;
      const people = `${fmt(sp.load)} N/m, ${personWords(sp.load)}`;
      const then = slides
        ? `It ran up into this ${fmt(angle)}° slope, and the slab above broke away along a crown and slid.`
        : `The layer collapsed under the slab with a whumpf, but at ${fmt(angle)}° (under ${fmt(L.slideDeg)}°) the slab stayed put.`;
      const text = flatGround
        ? `Under ${people}, the ${where} broke over ${fmt(rc * 100)} cm, enough for the crack to spread: the layer collapsed under the slab with a whumpf. Nothing slides on flat ground, but a crack like this can run on into a steeper slope joined to it and release it.`
        : flat
        ? `A person on flat ground ${REMOTE_M} m below (${people}) broke the ${where} over ${fmt(rc * 100)} cm, enough for the crack to spread. ${then}`
        : `Under ${people}, the ${where} broke over ${fmt(rc * 100)} cm under the skis, enough for the crack to spread. ${slides ? "It ran across the slope, and the whole slab broke away along a crown above the pit and slid." : `The layer collapsed under the slab with a whumpf, but at ${fmt(angle)}° (under ${fmt(L.slideDeg)}°) the slab stayed put.`}`;
      test = { kind, phase: "loading", t0: now, target: sp.load, layer: sp.layer, failDepth: L.top + L.dz, spread: true, slides: slides && !flatGround, collapse: L.collapse,
        crackFrom: kind === "remote" && !flatGround ? REMOTE_M : 0, localReach: 0, slope: slides && !flatGround, text };
      return;
    }
    if (!flat && !flatGround && init.layer >= 0) {
      const L = r[init.layer];
      const where = `${layerWords(s, init.layer)}, ${fmt(L.top * 100)} cm down`;
      test = { kind, phase: "loading", t0: now, target: init.load, layer: init.layer, failDepth: L.top + L.dz, ...none, localReach: 0.35,
        text: `The ${where} cracked under ${fmt(init.load)} N/m (${personWords(init.load)}), but the crack didn't spread, not even under a skier jumping: no avalanche.` };
      return;
    }
    test = { kind, phase: "nothing", t0: now, target: flat ? 0 : MAX_LINE, layer: -1, failDepth: -1, ...none,
      text: flatGround ? "Nothing up to a skier jumping collapses a weak layer here: no crack spreads in this snow." : flat ? "From flat ground below, nothing up to a skier jumping starts a crack that spreads in this snow." : r.every((x) => !x.rated)
        ? "No slab to test yet: the model rates a layer only under 10 cm or more of snow."
        : "The skier index looks at no layer here: it needs a weak layer under a slab no more than 1.2 m thick." };
    return;
  }
  const w = weakestUnderWeight(r);
  if (w.layer < 0) {
    const none = r.every((x) => !x.rated);
    const text = none ? "No slab to test yet: the model rates a layer only under 10 cm or more of snow." : `Nothing gives under up to ${fmt(MAX_WEIGHT)} kg/m² on top.`;
    test = { kind, phase: "nothing", t0: now, target: !none ? MAX_WEIGHT : 0, layer: -1, failDepth: -1, spread: false, slides: false, collapse: 0, crackFrom: 0, localReach: 0, slope: false, text };
    return;
  }
  const L = r[w.layer];
  const where = `${layerWords(s, w.layer)}, ${fmt(L.top * 100)} cm down`;
  let text: string;
  if (w.load <= 0) text = `The ${where} is already at its limit under its own snow.`;
  else text = `It gave at the ${where}, under ${fmt(w.load)} kg/m² on top: as much as ${fmt(w.load)} cm of new snow at 100 kg/m³.`;
  test = { kind, phase: "loading", t0: now, target: w.load, layer: w.layer, failDepth: L.top + L.dz, spread: true, slides: true, collapse: 0, crackFrom: 0, localReach: 0, slope: false, text };
}

/** Whether the camera should be on the slab a spreading crack released round the pit: while the crack runs and the
 * slab slides, and for a moment after; then it comes back to the block. */
function slopeWanted(now: number): boolean {
  if (!test || !test.slope) return false;
  if (test.phase === "cracking" || test.phase === "sliding") return true;
  return test.phase === "held" && now - test.t0 < T_SLIDE + SLOPE_HOLD;
}

function testLoad(now: number): { extra: number; line: number; shown: number } {
  if (!test) return { extra: 0, line: SKIER_N_M, shown: 0 };
  const f = Math.min(1, (now - test.t0) / tLoad);
  const ease = 1 - Math.pow(1 - f, 3);
  const shown = test.phase === "loading" || test.phase === "nothing" ? test.target * ease : test.target;
  // a person below on flat ground adds nothing to this slope's stresses: the crack comes to it
  return test.kind === "weight" ? { extra: shown, line: SKIER_N_M, shown } : test.kind === "remote" ? { extra: 0, line: SKIER_N_M, shown } : { extra: 0, line: shown, shown };
}

// ---------------------------------------------------------------- the readout

function setText(id: string, s: string) {
  const el = $(id);
  if (el.innerHTML !== s) el.innerHTML = s;
}

function nearMark(s: number): boolean {
  const w = run.kase.report_window_h;
  if (!w || run.cond.mark_step < 0) return false;
  const dh = (s - run.cond.mark_step) * run.cond.step_h;
  return dh >= w[0] && dh <= w[1];
}

function readout(s: number, load: { shown: number }) {
  setText("when", localTime(manifest, run.cond, s));
  const t = run.at(s, "t_air_c");
  const snow = run.at(s, "snowfall_kg_m2");
  const rain = run.at(s, "rain_kg_m2");
  const wind = run.at(s, "wind_m_s");
  let wx: string;
  if (daily()) {
    wx = `Air ${fmt(t, 1)} °C on average · wind up to ${fmt(wind)} m/s`;
    if (snow * 24 >= 1) wx += ` · ${fmt(snow * 24)} mm of snow in the day`;
    if (rain * 24 >= 1) wx += ` · ${fmt(rain * 24)} mm of rain`;
  } else {
    wx = `Air ${fmt(t, 1)} °C · wind ${fmt(wind)} m/s`;
    if (snow > 0.05) wx += ` · snowing ${fmt(snow, 1)} mm an hour`;
    if (rain > 0.05) wx += ` · raining ${fmt(rain, 1)} mm an hour`;
    if (snow <= 0.05 && rain <= 0.05) {
      // the sun just up (within three degrees or so) is a sunrise or a sunset, as the view shows it, not night
      const up = run.at(s, "sun_up");
      const morning = Number(localTime(manifest, run.cond, s).slice(-5, -3)) < 12;
      wx += up <= 0 ? " · night" : up < 0.05 ? (morning ? " · sunrise" : " · sunset") : run.at(s, "beam_w_m2") > 150 ? " · sun" : " · cloud";
    }
  }
  setText("weather", wx);
  let pack = `<span class="k">Model:</span> snow ${fmt(run.at(s, "depth_m"), 2)} m deep, ${fmt(run.at(s, "water_kg_m2"))} kg/m² of water, in ${Math.max(0, run.count(s) - 1)} layers`;
  if (run.cond.measured) {
    const md = run.at(s, "measured_depth_m");
    const mw = run.at(s, "measured_water_kg_m2");
    pack += Number.isFinite(md) || Number.isFinite(mw)
      ? `<br><span class="k">Measured:</span> ${Number.isFinite(md) ? `${fmt(md, 2)} m deep` : "no depth"}, ${Number.isFinite(mw) ? `${fmt(mw)} kg/m² of water` : "no water reading"}`
      : `<br><span class="k">Measured:</span> no reading this day`;
  }
  setText("pack", pack);
  const nat = run.at(s, "natural_min");
  const sk = run.at(s, "skier_min");
  let weak = "";
  if (run.cond.sin_slope <= 0) {
    weak = `<span class="k">Flat ground: no shear, so no stability index. This case tests the layers' settling and melt.</span>`;
  } else if (nat < 90) {
    weak += `<span class="k">Weakest under its own weight:</span> ${manifest.kinds[Math.round(run.at(s, "natural_kind"))]}, ${fmt(run.at(s, "natural_slab_m") * 100)} cm down, index ${fmt(nat, 2)}`;
  } else {
    weak += `<span class="k">No slab of 10 cm or more yet.</span>`;
  }
  if (sk < 90) {
    weak += `<br><span class="k">Under a skier:</span> ${manifest.kinds[Math.round(run.at(s, "skier_kind"))]}, ${fmt(run.at(s, "skier_slab_m") * 100)} cm down, index ${fmt(sk, 2)}${sk < 1 ? " (under 1: a skier could set it off)" : ""}`;
  } else if (run.cond.sin_slope > 0 && nat < 90) {
    weak += `<br><span class="k">Under a skier:</span> no layer the skier index looks at`;
  }
  setText("weak", weak);
  if (hoverTag && hoverTag.i1 < run.count(s)) {
    setText("layer", runWords(s, hoverTag));
  } else if (hover >= 0 && hover < run.count(s)) {
    const L = run.layer(s, hover);
    let h = `<span class="k">Layer:</span> ${layerWords(s, hover)} · ${fmt(L.dz * 100, 1)} cm · ${fmt(L.ice / Math.max(L.dz, 1e-6))} kg/m³ · ${fmt(L.tem, 1)} °C`;
    if (L.liq > 0.01) h += ` · ${fmt((100 * L.liq) / (1000 * Math.max(L.dz, 1e-6)), 1)}% water`;
    const r = latest[hover];
    if (r && r.rated) {
      h += ` · index ${fmt(r.natural, 2)}`;
      if (r.skier >= 0) h += ` (skier ${fmt(r.skier, 2)})`;
    }
    setText("layer", h);
  } else setText("layer", "");
  let note = "";
  if (test) {
    note = test.kind === "weight" ? `Load on top: ${fmt(load.shown)} kg/m²` : `Line load: ${fmt(load.shown)} N/m (${fmt(load.shown / SKIER_N_M, 2)} of the model's skier)`;
  } else if (slab) {
    note = `My model released a ${fmt(slab.thick * 100)} cm slab here: its natural index fell under 1.`;
  } else if (nearMark(s)) {
    note = run.kase.verdict ? `${run.kase.report} <span class="chip ${VERDICT_CLASS[run.kase.verdict] ?? "plain"}">${run.kase.verdict}</span>` : run.kase.report;
  } else if (run.cond.measured) {
    note = `<span class="k">The orange mark on the snow stake is the depth the station measured.</span>`;
  }
  setText("note", note);
  setText("bg", mountainLine());
}

// ---------------------------------------------------------------- the chart

function drawChart() {
  const cv = $<HTMLCanvasElement>("chart");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = cv.clientWidth;
  const Hh = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr)) cv.width = Math.round(W * dpr);
  if (cv.height !== Math.round(Hh * dpr)) cv.height = Math.round(Hh * dpr);
  const g = cv.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, Hh);
  if (!run) return;
  const n = run.steps;
  const x = (s: number) => (s / (n - 1)) * W;
  const top = 4;
  const bot = Hh - 14;
  const per = daily() ? 24 : 1;
  const k = daily() ? 0.35 : 8;
  for (let s = 0; s < n; s++) {
    const sn = run.at(s, "snowfall_kg_m2") * per;
    const rn = run.at(s, "rain_kg_m2") * per;
    if (sn > 0.02) {
      g.fillStyle = "rgba(160,200,255,0.5)";
      g.fillRect(x(s), bot - Math.min(sn * k, 30), Math.max(1, W / n), Math.min(sn * k, 30));
    }
    if (rn > 0.02) {
      g.fillStyle = "rgba(120,210,140,0.6)";
      g.fillRect(x(s), bot - Math.min(rn * k, 30), Math.max(1, W / n), Math.min(rn * k, 30));
    }
  }
  const line = (field: string, colour: string, yv: (v: number) => number, skip: (v: number) => boolean) => {
    g.strokeStyle = colour;
    g.lineWidth = 1.4;
    g.beginPath();
    let on = false;
    for (let s = 0; s < n; s++) {
      const v = run.at(s, field);
      if (!Number.isFinite(v) || skip(v)) {
        on = false;
        continue;
      }
      if (!on) g.moveTo(x(s), yv(v));
      else g.lineTo(x(s), yv(v));
      on = true;
    }
    g.stroke();
  };
  const labels: [string, string][] = [];
  if (run.cond.measured) {
    let mx = 0.5;
    for (let s = 0; s < n; s++) {
      mx = Math.max(mx, run.at(s, "depth_m"));
      const md = run.at(s, "measured_depth_m");
      if (Number.isFinite(md)) mx = Math.max(mx, md);
    }
    const yd = (v: number) => bot - (v / mx) * (bot - top);
    line("measured_depth_m", "#ffb347", yd, () => false);
    line("depth_m", "#7fb8ff", yd, () => false);
    labels.push(["model's depth", "#7fb8ff"], ["measured depth", "#ffb347"]);
  } else {
    const yv = (v: number) => bot - (Math.min(v, 4) / 4) * (bot - top);
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(0, yv(1));
    g.lineTo(W, yv(1));
    g.stroke();
    g.setLineDash([]);
    line("natural_min", "#7fb8ff", yv, (v) => v > 90);
    line("skier_min", "#ff8a7a", yv, (v) => v > 90);
    labels.push(["natural index", "#7fb8ff"], ["skier index", "#ff8a7a"]);
  }
  for (const r of run.cond.released) {
    g.fillStyle = "#ffb347";
    g.beginPath();
    g.moveTo(x(r.step), top);
    g.lineTo(x(r.step) - 4, top + 7);
    g.lineTo(x(r.step) + 4, top + 7);
    g.fill();
  }
  if (run.cond.mark_step >= 0) {
    g.strokeStyle = "rgba(255,120,110,0.95)";
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(x(run.cond.mark_step), top);
    g.lineTo(x(run.cond.mark_step), bot);
    g.stroke();
    g.setLineDash([]);
  }
  g.strokeStyle = "#ffffff";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x(step), 0);
  g.lineTo(x(step), bot);
  g.stroke();
  g.font = "11px system-ui, sans-serif";
  let lx = 4;
  for (const [t, c] of labels) {
    g.fillStyle = c;
    g.fillRect(lx, Hh - 9, 10, 2);
    g.fillStyle = "#b8c7d6";
    g.fillText(t, lx + 14, Hh - 2);
    lx += 24 + g.measureText(t).width;
  }
  if (W < 560) return;
  g.fillStyle = "#b8c7d6";
  if (!run.cond.measured) {
    g.fillText("1: the layer cannot hold", lx, Hh - 2);
    lx += 14 + g.measureText("1: the layer cannot hold").width;
  }
  if (run.cond.mark_step >= 0) {
    g.fillStyle = "rgba(255,120,110,0.95)";
    g.fillRect(lx, Hh - 9, 2, 8);
    g.fillStyle = "#b8c7d6";
    g.fillText("reported", lx + 6, Hh - 2);
  }
  g.fillText("snowfall", W - 112, Hh - 2);
  g.fillStyle = "rgba(160,200,255,0.8)";
  g.fillRect(W - 122, Hh - 9, 7, 7);
  g.fillStyle = "#b8c7d6";
  g.fillText("rain", W - 34, Hh - 2);
  g.fillStyle = "rgba(120,210,140,0.9)";
  g.fillRect(W - 44, Hh - 9, 7, 7);
}

/** Whether a run has a layer of surface hoar at any step (my model grows none; a layer can be placed by hand). */
const hoarRuns = new WeakMap<Run, boolean>();
function runHasHoar(r: Run): boolean {
  let has = hoarRuns.get(r);
  if (has === undefined) {
    has = false;
    const a = r.layers;
    for (let k = 5; k < a.length && !has; k += 6) has = Math.round(a[k]) % 8 === 7;
    hoarRuns.set(r, has);
  }
  return has;
}

function legend() {
  const el = $("legend");
  let s = "";
  if (view === 1) {
    s = manifest.kinds.map((k, i) => (i === 7 && !runHasHoar(run) ? "" : `<span><i style="background:${KIND_COLOURS[i]}"></i>${k}</span>`)).join("");
  } else if (view === 2) {
    s = [["#db1f1a", "1 or under: gives"], ["#f7851f", "1 to 1.5"], ["#fadb40", "1.5 to 2.5"], ["#73cc6b", "over 2.5"], ["#dbe0e8", "not rated"]]
      .map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("") + "<span>strength over the shear stress on each layer</span>";
  }
  el.innerHTML = s;
}

// ---------------------------------------------------------------- the report card

function cardRows(rows: CardRow[]): string {
  return rows.map((r) => {
    const show = r.case ? ` <button type="button" class="show" data-case="${r.case}">Show</button>` : "";
    return `<li><span class="chip ${VERDICT_CLASS[r.verdict] ?? "plain"}">${r.verdict}</span><div><b>${r.name}</b>${show}<br>`
      + `<span class="model">Model: ${r.model}</span><br><span class="against">Against: ${r.against}</span></div></li>`;
  }).join("");
}

function buildCard() {
  const c = manifest.report_card;
  $("card-body").innerHTML = `<h3>Against measurements and records</h3><ul>${cardRows(c.measured)}</ul>`
    + `<h3>Against exact answers</h3><ul>${cardRows(c.exact)}</ul><p class="src">From the study's own results: ${c.sources}.</p>`;
  $("card-body").querySelectorAll<HTMLButtonElement>("button.show").forEach((b) => {
    b.addEventListener("click", () => void showCase(b.dataset.case!).catch(switchFailed));
  });
  $("card-toggle").addEventListener("click", () => $("card").classList.toggle("on"));
  $("card-close").addEventListener("click", () => $("card").classList.remove("on"));
}

async function showCase(id: string) {
  const kase = manifest.cases.find((k: Case) => k.id === id);
  if (!kase) return;
  const cond = id === "paradise" ? kase.conditions.find((c) => c.id === "paradise-2011") ?? kase.conditions[0] : kase.conditions[0];
  if (!(await setCondition(cond.id, id === "paradise" ? 160 : Math.max(0, cond.mark_step - 6)))) return; // overtaken
  resetTest();
  playing = id === "paradise";
  $("play").textContent = playing ? "Pause" : "Play";
  if (window.innerWidth < 900) $("card").classList.remove("on");
}

// ---------------------------------------------------------------- camera and picking

let pose: { vp: Float32Array; inv: Float32Array; eye: V3 } = { vp: new Float32Array(16), inv: new Float32Array(16), eye: [0, 0, 0] };

function unproject(inv: Float32Array, x: number, y: number, z: number): V3 {
  const v = [x, y, z, 1];
  const o = [0, 0, 0, 0];
  for (let r = 0; r < 4; r++) o[r] = inv[r] * v[0] + inv[4 + r] * v[1] + inv[8 + r] * v[2] + inv[12 + r] * v[3];
  return [o[0] / o[3], o[1] / o[3], o[2] / o[3]];
}

/** The layer of the block under a point of the page (-1 none); after a load test gave, the slab that slid is picked
 * where it now lies. */
function pick(clientX: number, clientY: number, slid: { depth: number; pose: { sl: number; drop: number } } | null = null): number {
  if (!run) return -1;
  const cv = renderer.canvas;
  const rect = cv.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 2 - 1;
  const y = 1 - ((clientY - rect.top) / rect.height) * 2;
  const p0 = unproject(pose.inv, x, y, 0);
  const p1 = unproject(pose.inv, x, y, 1);
  const dir = norm(sub(p1, p0));
  const { N } = slopeFrame(run.cond);
  // the block's sides are plumb (x and z), its top and bottom along the slope (w = N . p)
  const o = [p0[0], p0[2], dot(p0, N)];
  const r = [dir[0], dir[2], dot(dir, N)];
  const s = Math.floor(step);
  // (the block as drawn: between two steps, its layers as thick as they are that far on, under the snow coming in)
  const H = drawnBlock.s === s ? drawnBlock.H : run.height(s);
  // the block, or what is left of it and the slab where it came to rest (moved sl cos down the slope, drop into it)
  const boxes: { lo: number[]; hi: number[]; drop: number }[] = [];
  if (slid) {
    const wp = Math.max(0, H - slid.depth);
    const ds = slid.pose.sl * run.cond.cos_slope;
    boxes.push({ lo: [-0.5, -0.5, 0], hi: [0.5, 0.5, wp], drop: 0 });
    boxes.push({ lo: [-0.5, -0.5 + ds, wp - slid.pose.drop], hi: [0.5, 0.5 + ds, H - slid.pose.drop], drop: slid.pose.drop });
  } else {
    boxes.push({ lo: [-0.5, -0.5, 0], hi: [0.5, 0.5, H], drop: 0 });
  }
  let near = Infinity;
  let w = 0;
  for (const { lo, hi, drop } of boxes) {
    let t0 = -Infinity;
    let t1 = Infinity;
    let miss = false;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(r[k]) < 1e-9) {
        if (o[k] < lo[k] || o[k] > hi[k]) miss = true;
        continue;
      }
      let a = (lo[k] - o[k]) / r[k];
      let b = (hi[k] - o[k]) / r[k];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
    }
    if (miss || t0 > t1 || t1 < 0) continue;
    const t = Math.max(t0, 0);
    if (t < near) {
      near = t;
      w = o[2] + r[2] * t + drop;
    }
  }
  if (!Number.isFinite(near)) return -1;
  const depth = H - w;
  let top = drawnBlock.s === s ? drawnBlock.above : 0;
  for (let i = 0; i < run.count(s); i++) {
    const dz = drawnDz(s, i);
    if (depth < top + dz) return i;
    top += dz;
  }
  return run.count(s) - 1;
}

function controls() {
  const cv = renderer.canvas;
  const pts = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let travel = 0; // px the pointers have moved since the first went down
  let several = false;
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      travel = 0;
      several = false;
    }
    dragging = true;
    if (pts.size === 2) {
      several = true;
      const [a, b] = [...pts.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  cv.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId);
    if (!p) {
      if (e.pointerType === "mouse") pointer = { x: e.clientX, y: e.clientY };
      return;
    }
    travel += Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (pts.size === 1) {
      cam.yaw -= (e.clientX - p.x) * 0.35;
      cam.pitch = Math.max(-8, Math.min(80, cam.pitch + (e.clientY - p.y) * 0.3));
    } else if (pts.size === 2) {
      p.x = e.clientX;
      p.y = e.clientY;
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) cam.dist = Math.max(1.4, Math.min(16, (cam.dist * pinch) / d));
      pinch = d;
      return;
    }
    p.x = e.clientX;
    p.y = e.clientY;
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    pinch = 0;
    dragging = pts.size > 0;
    // on a touch screen a tap picks what to name (a layer, or a label's run), once, and a drag lets it go
    if (e.pointerType !== "mouse" && pts.size === 0) {
      if (e.type === "pointerup" && travel < 8 && !several) tapAt = { x: e.clientX, y: e.clientY };
      else picked = null;
    }
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") pointer = null;
  });
  cv.addEventListener("wheel", (e) => {
    e.preventDefault();
    cam.dist = Math.max(1.4, Math.min(16, cam.dist * Math.exp(e.deltaY * 0.0012)));
  }, { passive: false });
}

// ---------------------------------------------------------------- the frame

// The resolution holds a frame budget on slower GPUs: the canvas's pixel ratio comes down by steps while frames run
// long, and goes back up while they're quick.
let dynScale = 1;
let dynSlow = 0;
let dynQuick = 0;
let frameEma = 16.7;

function dynamic(dtMs: number) {
  frameEma += (dtMs - frameEma) * 0.1;
  if (frameEma > 21) {
    dynSlow++;
    dynQuick = 0;
  } else if (frameEma < 13) {
    dynQuick++;
    dynSlow = 0;
  } else {
    dynSlow = 0;
    dynQuick = 0;
  }
  if (dynSlow > 45 && dynScale > 0.55) {
    dynScale = Math.max(0.55, dynScale - 0.1);
    dynSlow = 0;
    frameEma = 16.7;
  } else if (dynQuick > 180 && dynScale < 1) {
    dynScale = Math.min(1, dynScale + 0.1);
    dynQuick = 0;
    frameEma = 16.7;
  }
}

function resize() {
  const cv = renderer.canvas;
  const ratio = renderer.quality.ratio * dynScale;
  let w = Math.max(1, Math.round(cv.clientWidth * ratio));
  let h = Math.max(1, Math.round(cv.clientHeight * ratio));
  // no side over the GPU's largest texture (8,192 px with the default limits; a wider canvas can't be drawn at all):
  // both sides scaled down alike, so the view keeps the screen's shape, and the browser stretches it to fit
  const most = gpu.limits.maxTextureDimension2D;
  if (w > most || h > most) {
    const k = most / Math.max(w, h);
    w = Math.max(1, Math.min(most, Math.floor(w * k)));
    h = Math.max(1, Math.min(most, Math.floor(h * k)));
  }
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Flagging tape all round the block at height w: the measured depth (orange) or the reported slab's depth (red). */
function ring(w: number, mat: number, out: Box[]) {
  const h = 0.012;
  const e = 0.0025;
  out.push({ u0: -0.5 - e, u1: 0.5 + e, s0: -0.5 - e, s1: -0.5, w0: w - h, w1: w + h, shift: 0, mat, drop: 0 });
  out.push({ u0: -0.5 - e, u1: 0.5 + e, s0: 0.5, s1: 0.5 + e, w0: w - h, w1: w + h, shift: 0, mat, drop: 0 });
  out.push({ u0: -0.5 - e, u1: -0.5, s0: -0.5, s1: 0.5, w0: w - h, w1: w + h, shift: 0, mat, drop: 0 });
  out.push({ u0: 0.5, u1: 0.5 + e, s0: -0.5, s1: 0.5, w0: w - h, w1: w + h, shift: 0, mat, drop: 0 });
}

/** Where a slab is `t` s after it gave: it slides down the slope along the plane that gave, drops to the pit's floor
 * once it is half off the block, and comes to rest there, short of the ramp. `sl` m down the slope, `drop` m back into it. */
function slidePose(t: number, wp: number, floorW: number, cosS: number): { sl: number; drop: number } {
  const stop = Math.min((pitFront - 0.6) / cosS, 1.4);
  const sl = Math.min(stop, 0.9 * t * t);
  const tEdge = Math.sqrt(0.5 / 0.9);
  const drop = t > tEdge ? Math.min(Math.max(0, wp - floorW), 4.9 * (t - tEdge) * (t - tEdge)) : 0;
  return { sl, drop };
}

/** An orthographic view (WebGPU's depth 0 to 1) of half-width `half`, from `near` to `far` along -z. */
function ortho(half: number, near: number, far: number): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1 / half;
  m[5] = 1 / half;
  m[10] = -1 / (far - near);
  m[14] = -near / (far - near);
  m[15] = 1;
  return m;
}

/** Whether the snow round the pit hides any of `targets` from the eye (or the eye is in the snow or on the pit's floor). */
function blocked(eye: V3, H: number, base: number, N: V3, targets: V3[]): boolean {
  // the pit's floor under a point: the ground, then the ramp climbing back to the snow's surface
  const floorAt = (q: V3) => {
    if (Math.abs(q[0]) >= pitHalf || q[2] <= -PIT_BACK || q[2] >= pitFront + rampLen) return H;
    return base + (H - base) * Math.max(0, Math.min(1, (q[2] - pitFront) / rampLen));
  };
  if (dot(eye, N) < floorAt(eye) + 0.35) return true;
  for (const t of targets) {
    for (let k = 1; k < 16; k++) {
      const q = add(eye, scale(sub(t, eye), k / 16));
      if (dot(q, N) < floorAt(q) - 0.01) return true;
    }
  }
  return false;
}

/** The snow line round the site (m above the sea): Rainier's by the month, moved so the site itself has the snow the model has. */
function snowlineAt(s: number, ground: number, depth: number): number {
  const t = new Date(Date.parse(run.cond.start_utc + ":00Z") + s * run.cond.step_h * 3600e3);
  const byMonth = [700, 700, 750, 1000, 1300, 1700, 2000, 2200, 2200, 1700, 1100, 800];
  let line = byMonth[t.getUTCMonth()];
  if (depth > 0.05 && line > ground - 150) line = ground - 150 - Math.min(500, depth * 300);
  if (depth <= 0.05 && line < ground + 150) line = ground + 150;
  return line;
}

/** The weather and the light at a step, as the view shows them. */
interface Look {
  sunE: number;
  sunN: number;
  sunUp: number;
  windE: number;
  windN: number;
  ws: number;
  snow: number;
  rain: number;
  cloud: number;
  fog: number;
  cloudBase: number;
  cloudTop: number;
  snowline: number;
  treeSnow: number;
  flakes: number;
  beam: number;
  shortwave: number;
  md: number; // the depth measured (NaN: none)
}

function weatherAt(s: number, ground: number): Look {
  const c = run.cond;
  const snow = run.at(s, "snowfall_kg_m2");
  const rain = run.at(s, "rain_kg_m2");
  const wet = snow + rain;
  // falling snow or rain comes from a full overcast, whatever the cloud factor says
  const cloud = Math.max(Math.max(0, Math.min(1, run.at(s, "cloud_frac") || 0)), wet > 0.05 ? 0.92 : 0, wet > 0.5 ? 1 : 0);
  // how far one sees in falling snow or rain (Rasmussen and others' snow: about 1 km at 1 mm an hour)
  let fog = 0;
  if (snow > 0.02) fog += 3 / (1000 / Math.pow(Math.max(snow, 0.05), 0.75));
  if (rain > 0.02) fog += 3 / (6000 / Math.pow(Math.max(rain, 0.05), 0.6));
  let cloudBase: number;
  let cloudTop: number;
  if (wet > 0.05) {
    cloudBase = 150;
    cloudTop = 3000;
  } else if (cloud >= 0.5) {
    cloudBase = Math.max(350, 2300 - ground);
    cloudTop = cloudBase + 1500;
  } else {
    cloudBase = Math.max(600, 2600 - ground);
    cloudTop = cloudBase + 900;
  }
  // the trees hold snow after a fall in the cold
  let recent = 0;
  for (let k = 0; k < (c.step_h >= 24 ? 2 : 48); k++) recent += s - k >= 0 ? run.at(s - k, "snowfall_kg_m2") * c.step_h : 0;
  const treeSnow = Math.min(1, Math.min(1, recent / 12) * (run.at(s, "t_air_c") < 1 ? 1 : 0.35));
  return {
    sunE: run.at(s, "sun_east"), sunN: run.at(s, "sun_north"), sunUp: run.at(s, "sun_up"),
    windE: run.at(s, "wind_to_east"), windN: run.at(s, "wind_to_north"), ws: run.at(s, "wind_m_s"),
    snow, rain, cloud, fog, cloudBase, cloudTop, snowline: snowlineAt(s, ground, snowAt(s).depth), treeSnow,
    flakes: Math.min(renderer.quality.flakes, wet * 60000),
    beam: run.at(s, "beam_w_m2"), shortwave: c.step_h >= 24 ? -1 : run.at(s, "sw_w_m2"),
    md: run.at(s, "measured_depth_m"),
  };
}

/** The look a share f of the way from a to b: the sky clouding over, the snow starting to fall or easing, the sun moving. */
function mixLook(a: Look, b: Look, f: number): Look {
  const o = { ...a };
  for (const k of Object.keys(a) as (keyof Look)[]) o[k] = a[k] + (b[k] - a[k]) * f;
  if (!Number.isFinite(a.md) || !Number.isFinite(b.md)) o.md = a.md;
  return o;
}

/** The frame loop. It asks for its next frame whatever a frame does, so a fault in one frame (logged once) can't stop
 * the page; it stops only when the graphics card is lost. */
function frame(nowMs: number) {
  if (lostInfo) return;
  try {
    drawFrame(nowMs);
  } catch (e) {
    logOnce("Snow Column Demonstration: a frame failed", e);
  }
  requestAnimationFrame(frame);
}

function drawFrame(nowMs: number) {
  const now = nowMs / 1000;
  const dt = lastNow ? Math.min(0.1, now - lastNow) : 0;
  lastNow = now;
  if (!playing) releaseReadout();
  // inside the run, always (a switch puts its run and step on the screen together, so this is only a guard)
  if (!(step >= 0 && step <= lastStep())) step = Number.isFinite(step) ? clampStep(step) : 0;
  if (playing && !test) {
    const before = Math.floor(step);
    step = Math.min(step + (dt * speed) / run.cond.step_h, lastStep());
    for (let s = before + 1; s <= Math.floor(step); s++) {
      const r = run.at(s, "released_m");
      if (r > 0 && run.cond.step_h < 24) slab = { step: s - 1, thick: r, t0: now };
    }
    if (step >= lastStep()) {
      playing = false;
      $("play").textContent = "Play";
    }
    $<HTMLInputElement>("scrub").value = String(Math.floor(step));
  }
  if (slab && now - slab.t0 > T_SLIDE + 1.5) slab = null;
  const s = Math.floor(step);
  // as the record plays from step s to the next, it is drawn turning into the next (between), not jumping to it: the
  // weather and the light too (weatherAt). Not while a load test runs (it is the step's own layers'), nor into a step where
  // the model lets a slab go (the slab slides off from the step before, as it was)
  const mixF = BLEND && !test && s < lastStep() ? step - s : 0;
  if (!(betweenFor && betweenFor.run === run && betweenFor.s === s && betweenFor.f === mixF)) {
    drawnBlock = mixF > 1e-4 && !(run.cond.step_h < 24 && run.at(s + 1, "released_m") > 0) ? between(s, mixF) : ownStep(s);
    betweenFor = { run, s, f: mixF };
  }
  if (test && test.phase === "loading" && now - test.t0 >= tLoad) {
    // the weight test's slab slides at once; a person's crack runs first, then the slab slides or settles
    test.phase = test.kind === "weight" ? "sliding" : "cracking";
    test.t0 = now;
    $("result").textContent = test.text;
    if (test.phase === "cracking") {
      crackHiss(test.spread ? 0.45 : 0.15);
      if (test.spread) whumpf(Math.min(1, test.collapse / 0.01), test.crackFrom > 0 ? 0.35 : 0.05);
    }
  }
  if (test && test.phase === "cracking" && now - test.t0 >= T_CRACK) {
    test.phase = !test.spread ? "held" : test.slides ? "sliding" : "collapsed";
    test.t0 = now;
  }
  if (test && test.phase === "nothing" && now - test.t0 >= tLoad && !$("result").textContent) $("result").textContent = test.text;
  if (test && test.phase === "sliding" && now - test.t0 >= T_SLIDE) test.phase = "held";
  const load = testLoad(now);
  const key = `${run.cond.id}|${s}|${load.extra.toFixed(2)}|${load.line.toFixed(1)}`;
  if (key !== pendingKey) {
    pendingKey = key;
    const count = run.count(s);
    void tester.compute(s, load.extra, load.line).then((r) => {
      if (pendingKey === key) {
        latest = r;
        latestStep = s;
        latestCount = count;
      }
      resultsSeen++;
    }, (e) => logOnce("Snow Column Demonstration: the load test failed", e));
  }
  resize();
  const c = run.cond;
  const { N } = slopeFrame(c);
  const cosS = Math.max(c.cos_slope, 0.2);
  const sinS = c.sin_slope;
  const H = drawnBlock.H;
  const baseH = drawnBlock.base;
  const Hv = H / cosS;
  // while a load test runs, the camera's aim eases down the slope towards where the slab will come to rest: over half
  // way, so the slab's cut face (and the layer that gave, at its foot) clears the control panel
  const testAim = test && test.failDepth > 0 ? 1 : 0;
  aimEase += (testAim - aimEase) * Math.min(1, dt * 3);
  // a slab released round the pit: the camera draws back and looks up the slope to its crown as the crack runs
  const slopeAim = slopeWanted(now) ? 1 : 0;
  slopeEase += (slopeAim - slopeEase) * Math.min(1, dt * 2.2);
  const restS = Math.min((pitFront - 0.6) / cosS, 1.4) * cosS;
  const restY = (baseH - restS * sinS) / cosS;
  // the camera frames the block by its height: eased while the record plays, so that it glides on rather than changing
  // pace each time the snow does (as a storm starts or stops), and at once otherwise
  frameHv = playing && !test && Number.isFinite(frameHv) ? frameHv + (Hv - frameHv) * Math.min(1, dt * 8) : Hv;
  const centre: V3 = [0, Math.max(frameHv, 0.4) * 0.5, 0];
  let target: V3 = add(centre, scale(sub([0, restY, restS], centre), 0.55 * aimEase));
  if (slopeEase > 0.001) {
    // halfway up to the crown, on the snow's surface there
    const sUp = -(PIT_BACK + 0.5 * CROWN_M);
    const up: V3 = [0, (H - sUp * sinS) / cosS - 0.3, sUp];
    target = add(target, scale(sub(up, target), slopeEase));
  }
  const cv = renderer.canvas;
  // a deep pack or a narrow screen is seen from further away
  // far enough back to frame the whole block (and further on a narrow screen)
  // (and while a load test runs, a little further back, so the load and the slab's resting place both show)
  // (the course's cards take part of the screen: the block is framed in what they leave free)
  const freeW = courseInset ? Math.max(160, cv.clientWidth - courseInset.l - courseInset.r) : cv.clientWidth;
  const freeH = courseInset ? Math.max(160, cv.clientHeight - courseInset.t - courseInset.b) : cv.clientHeight;
  const fitH = courseInset ? cv.clientHeight / freeH : 1;
  const blockDist = (1.25 + 0.35 * aimEase) * cam.dist * Math.max(1, 0.42 * frameHv + 0.35) * Math.max(1, 1.05 / (freeW / Math.max(1, freeH))) * fitH;
  // a slab released round the pit is seen from the side and a way off, eased to from the reader's own view
  const dist = blockDist + (SLOPE_VIEW.dist * Math.max(1, 1.05 / (cv.width / cv.height)) - blockDist) * slopeEase;
  const yawE = cam.yaw + (SLOPE_VIEW.yaw - cam.yaw) * slopeEase;
  const eyeAt = (pitchDeg: number): V3 => {
    const cy = Math.cos(pitchDeg * DEG);
    return add(target, [dist * Math.sin(yawE * DEG) * cy, dist * Math.sin(pitchDeg * DEG), dist * Math.cos(yawE * DEG) * cy]);
  };
  // the eye stays clear of the land and sees the block over it. A far view (a flight in, the course map's) could
  // otherwise sit inside a ridge or behind one, more so on a narrow screen, framed from further off. The lowest clear
  // pitch is found by halves; the eye rises to it at once and settles back as the way clears
  let pitch = cam.pitch + (SLOPE_VIEW.pitch - cam.pitch) * slopeEase;
  let needLift = 0;
  if (dist > LAND_NEAR && !landClear(eyeAt(pitch), target)) {
    let lo = pitch;
    let hi = 86;
    if (landClear(eyeAt(hi), target)) {
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if (landClear(eyeAt(m), target)) hi = m;
        else lo = m;
      }
    }
    needLift = hi - pitch;
  }
  landLift = Math.max(needLift, landLift + (needLift - landLift) * Math.min(1, dt * 1.5));
  if (landLift < 0.01) landLift = 0;
  pitch = Math.min(86, pitch + landLift);
  // the eye rises over the pit's rim until it sees the whole block: at once, but smoothly while the record plays (the
  // block growing or settling under it)
  const pitch0 = pitch;
  while (pitch < 86 && blocked(eyeAt(pitch), H, baseH, N, [target, [0, (baseH + 0.06) / cosS, 0]])) pitch += 1.5;
  const needRim = pitch - pitch0;
  rimLift = playing && !test && Number.isFinite(rimLift) ? rimLift + (needRim - rimLift) * Math.min(1, dt * 6) : needRim;
  pitch = Math.min(86, pitch0 + rimLift);
  const eye = eyeAt(pitch);
  const fovY = 46 * DEG;
  const viewM = lookAt(eye, target, [0, 1, 0]);
  const proj = perspective(fovY, cv.width / cv.height, 0.05, 1500);
  // the block's middle is drawn at the middle of what the page's panels leave free of the screen (the control panel
  // covers its bottom, and on a phone the readout its top), eased as the panel folds or opens. The readout's top is an
  // allowance, not its height now: that changes with its words (a picked layer adds a line), and the view mustn't
  // follow it about.
  const topFree = courseInset ? courseInset.t : cv.clientWidth < 700 ? 0.2 * cv.clientHeight : 0;
  const bottomFree = courseInset ? cv.clientHeight - courseInset.b : ui.panel ? ui.panel.top : cv.clientHeight;
  const wantShift = Math.max(-0.45, Math.min(0.5, 1 - (topFree + bottomFree) / Math.max(1, cv.clientHeight)));
  if (!Number.isFinite(viewShift)) viewShift = wantShift;
  viewShift += (wantShift - viewShift) * Math.min(1, dt * 8);
  proj[9] -= viewShift;
  // and across: the middle of what the course's cards leave free
  const wantX = courseInset ? Math.max(-0.6, Math.min(0.6, (courseInset.l - courseInset.r) / Math.max(1, cv.clientWidth))) : 0;
  if (!Number.isFinite(viewShiftX)) viewShiftX = wantX;
  viewShiftX += (wantX - viewShiftX) * Math.min(1, dt * 8);
  proj[8] -= viewShiftX;
  const vp = mul(proj, viewM);
  const inv = invert(vp);
  pose = { vp, inv, eye };
  coursePose = learn ? { vp, eye, H, floor: baseH, sinS, cosS, width: cv.clientWidth, height: cv.clientHeight, aboveLand: Math.hypot(eye[0] - target[0], eye[2] - target[2]) > LAND_NEAR ? eye[1] - landY(eye[0], eye[2]) : Infinity } : null;
  const fwd = norm(sub(target, eye));
  const camR = norm(cross(fwd, [0, 1, 0]));
  const camU = cross(camR, fwd);
  const ground = renderer.siteGround();
  const lk = mixF > 1e-4 ? mixLook(weatherAt(s, ground), weatherAt(s + 1, ground), mixF) : weatherAt(s, ground);
  const sunUp = lk.sunUp;
  const sun = norm(toScene(c, lk.sunE, lk.sunN, sunUp));
  // the sun's view of the pit and the block, for their shadows
  const sl = norm([sun[0], Math.max(sun[1], 0.05), sun[2]]);
  const R = Math.hypot(pitHalf, pitFront + rampLen) + Hv + 1.5;
  const sc: V3 = [0, Hv * 0.5, 0];
  const sunView = lookAt(add(sc, scale(sl, R + 20)), sc, Math.abs(sl[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]);
  const sunViewProj = mul(ortho(R, 1, 2 * R + 40), sunView);
  // and of the trees round the site
  const treeView = lookAt(scale(sl, 600), [0, 0, 0], Math.abs(sl[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]);
  const treeViewProj = mul(ortho(200, 100, 1100), treeView);
  const wdir = toScene(c, lk.windE, lk.windN, 0);
  const ws = lk.ws;
  const { snow, rain, cloud, fog, cloudBase, cloudTop, snowline, treeSnow } = lk;
  // the kind of snow at the surface: the next step's once its snow is coming in on top
  const sn = snowAt(drawnBlock.over > 0 ? s + 1 : s);
  const flakes = Math.round(lk.flakes);
  const boxes: Box[] = [];
  let failDepth = -1;
  // the crack along the plane that gave, as far as it has run (the whole plane, as before, unless a crack is running)
  const crackView = { reach: -1, origin: 0, walls: false };
  // the slab a spreading crack releases round the pit, and the cracks on the snow's surface
  const slopeView = { crown: 0, boxes: false, cracks: false };
  // and what the labels name: the plane that gave and where the slab is, the load, the tape, the stake, a released slab
  let gave: { depth: number; pose: { sl: number; drop: number } } | null = null;
  let onTop: { text: string; uh: number; sh: number; w0: number; w1: number; pose: { sl: number; drop: number } | null } | null = null;
  let tape: [number, number] | null = null;
  let stake: { w: number; text: string } | null = null;
  let released: { w0: number; w1: number; text: string; pose: { sl: number; drop: number } } | null = null;
  const loadText = (shown: number) => (test!.kind === "weight" ? `load: ${fmt(shown)} kg/m²` : test!.kind === "remote" ? `a person ${REMOTE_M} m below: ${fmt(shown)} N/m` : `skier: ${fmt(shown)} N/m`);
  // how far a slab can slide before the pit's downhill wall stops it (m along the slope)
  // the crack along the plane that gave: running out from where it started, through the pit's walls when it spreads
  if (test && test.failDepth > 0 && test.phase !== "loading" && test.phase !== "nothing") {
    const far = test.slope ? Math.hypot(SLAB_HALF, test.crackFrom + PIT_BACK + CROWN_M) + 1 : CRACK_SHOWN_M + Math.abs(test.crackFrom) + 3;
    const t = test.phase === "cracking" ? Math.min(1, (now - test.t0) / T_CRACK) : 1;
    crackView.reach = test.spread ? (test.phase === "cracking" ? t * far : -1) : t * test.localReach;
    crackView.origin = test.crackFrom;
    crackView.walls = test.spread;
    slopeView.cracks = test.spread && test.kind !== "weight";
    if (test.slope) slopeView.crown = -(PIT_BACK + CROWN_M);
  }
  const slidOff = !!test && test.slides && test.spread && (test.phase === "sliding" || test.phase === "held");
  const settled = !!test && test.spread && !test.slides && (test.phase === "collapsed" || test.phase === "held");
  if (test && test.failDepth > 0 && (test.phase === "cracking" || ((test.phase === "held" || test.phase === "collapsed") && !slidOff && !settled))) {
    // the crack is running (or ran and stopped): the block stands whole, the crack drawn along the plane
    failDepth = test.failDepth;
    boxes.push({ u0: -0.5, u1: 0.5, s0: -0.5, s1: 0.5, w0: 0, w1: H, shift: 0, mat: MAT.SNOW, drop: 0 });
    if (test.kind === "skier") boxes.push(ski(H, 0, 0));
    gave = { depth: test.failDepth, pose: { sl: 0, drop: 0 } };
    if (test.kind === "skier") onTop = { text: loadText(test.target), uh: 0.62, sh: 0.035, w0: H, w1: H + 0.025, pose: null };
  } else if (test && settled && test.failDepth > 0) {
    // the layer collapsed under the slab: the slab sits lower by the collapse, and stays (a whumpf, no avalanche)
    failDepth = test.failDepth;
    const wp = Math.max(0, H - test.failDepth);
    const drop = test.collapse * Math.min(1, (now - test.t0) / 0.15);
    boxes.push({ u0: -0.5, u1: 0.5, s0: -0.5, s1: 0.5, w0: 0, w1: wp, shift: 0, mat: MAT.SNOW, drop: 0 });
    boxes.push({ u0: -0.5, u1: 0.5, s0: -0.5, s1: 0.5, w0: wp, w1: H, shift: 0, mat: MAT.SNOW, drop });
    if (test.kind === "skier") boxes.push(ski(H, 0, drop));
    gave = { depth: test.failDepth, pose: { sl: 0, drop } };
  } else if (test && slidOff && test.failDepth > 0) {
    failDepth = test.failDepth;
    const wp = Math.max(0, H - test.failDepth);
    if (test.slope) {
      // the slab round the pit breaks away along its crown and runs down the slope: drawn as boxes of the same layers
      // (the slab, its bed, and the snow round its crown and flanks), which take the place of the snow's surface there
      const crown = -(PIT_BACK + CROWN_M);
      const t = test.phase === "sliding" ? now - test.t0 : T_SLIDE;
      // a slab on a broken layer at the slope's angle, against the friction the layer is left with: a = g (sin - tan(slide) cos)
      const L0 = latest[test.layer];
      const mu = Math.tan(((L0?.slideDeg ?? 30) * Math.PI) / 180);
      const acc = Math.max(0.5, 9.81 * (sinS - mu * cosS));
      const ran = Math.min(SLOPE_RUN, 0.5 * acc * t * t);
      const end = -PIT_BACK - 0.01;
      const slabW: [number, number] = [wp, H];
      boxes.push({ u0: -SLAB_HALF, u1: SLAB_HALF, s0: crown, s1: end, w0: slabW[0], w1: slabW[1], shift: ran, mat: MAT.SLOPE, drop: 0 });
      boxes.push({ u0: -SLAB_HALF - 0.5, u1: SLAB_HALF + 0.5, s0: crown - 0.5, s1: crown, w0: slabW[0], w1: slabW[1], shift: 0, mat: MAT.SLOPE, drop: 0 });
      boxes.push({ u0: -SLAB_HALF - 0.5, u1: -SLAB_HALF, s0: crown, s1: end, w0: slabW[0], w1: slabW[1], shift: 0, mat: MAT.SLOPE, drop: 0 });
      boxes.push({ u0: SLAB_HALF, u1: SLAB_HALF + 0.5, s0: crown, s1: end, w0: slabW[0], w1: slabW[1], shift: 0, mat: MAT.SLOPE, drop: 0 });
      boxes.push({ u0: -SLAB_HALF - 0.5, u1: SLAB_HALF + 0.5, s0: crown - 0.5, s1: end, w0: baseH, w1: wp, shift: 0, mat: MAT.SLOPE, drop: 0 });
      slopeView.crown = crown;
      slopeView.boxes = true;
    }
    boxes.push({ u0: -0.5, u1: 0.5, s0: -0.5, s1: 0.5, w0: 0, w1: wp, shift: 0, mat: MAT.SNOW, drop: 0 });
    // the slab slides off and stays where it came to rest, with the load still on it, until the test is reset
    const { sl, drop } = slidePose(test.phase === "sliding" ? now - test.t0 : T_SLIDE, wp, baseH, cosS);
    boxes.push({ u0: -0.5, u1: 0.5, s0: -0.5, s1: 0.5, w0: wp, w1: H, shift: sl, mat: MAT.SNOW, drop });
    const top = test.kind === "skier" ? ski(H, sl, drop) : test.kind === "remote" ? null : { ...plate(H, test.target), shift: sl, drop };
    if (top) boxes.push(top);
    gave = { depth: test.failDepth, pose: { sl, drop } };
    if (top) onTop = { text: loadText(test.target), uh: top.u1, sh: top.s1, w0: top.w0, w1: top.w1, pose: { sl, drop } };
  } else {
    boxes.push({ u0: -0.5, u1: 0.5, s0: -0.5, s1: 0.5, w0: 0, w1: H, shift: 0, mat: MAT.SNOW, drop: 0 });
    let top: Box | null = null;
    if (test && test.kind === "weight" && (test.phase === "loading" || test.phase === "nothing") && load.shown > 0) top = plate(H, load.shown);
    if (test && test.kind === "skier" && (test.phase === "loading" || test.phase === "nothing")) top = ski(H, 0, 0);
    if (top) {
      boxes.push(top);
      onTop = { text: loadText(load.shown), uh: top.u1, sh: top.s1, w0: top.w0, w1: top.w1, pose: null };
    }
  }
  // what the model is held against: the measured depth, and the depth of the reported slab
  if (c.measured) {
    // a snow stake beside the block, marked where the station measured the depth
    // (between two steps the mark moves from the one's depth to the other's; its label says the step's own)
    const md = lk.md;
    const top = Math.max(H, baseH + (Number.isFinite(md) ? md : 0)) + 0.6;
    boxes.push({ u0: 0.88, u1: 0.93, s0: -0.98, s1: -0.93, w0: 0, w1: top, shift: 0, mat: MAT.STAKE, drop: 0 });
    if (Number.isFinite(md) && md > 0.01) {
      const w = baseH + md;
      boxes.push({ u0: 0.865, u1: 0.945, s0: -0.995, s1: -0.915, w0: w - 0.02, w1: w + 0.02, shift: 0, mat: MAT.MEASURED, drop: 0 });
      stake = { w, text: `measured depth: ${fmt(run.at(s, "measured_depth_m"), 2)} m` };
    }
  }
  if (nearMark(s) && run.kase.report_depth_m && !test) {
    const [a, b] = run.kase.report_depth_m;
    if (H - a > 0) ring(H - a, MAT.REPORTED, boxes);
    if (b !== a && H - b > 0) ring(H - b, MAT.REPORTED, boxes);
    const shown = [a, b].filter((d) => H - d > 0);
    if (shown.length) tape = [shown[0], shown[shown.length - 1]];
  }
  let slabStep = s;
  let slabHeight = H;
  if (slab) {
    slabStep = slab.step;
    slabHeight = run.height(slab.step);
    const t = now - slab.t0;
    const wp = Math.max(0, slabHeight - slab.thick);
    const { sl, drop } = slidePose(t, wp, baseH, cosS);
    if (t < T_SLIDE) {
      boxes.push({ u0: -0.5, u1: 0.5, s0: -0.5, s1: 0.5, w0: wp, w1: slabHeight, shift: sl, mat: MAT.SLAB, drop });
      released = { w0: wp, w1: slabHeight, text: `released: a ${fmt(slab.thick * 100)} cm slab`, pose: { sl, drop } };
    }
  }
  // what a tap picked (resolved now, where the labels and the slab are, and kept: the view may move under it)
  if (tapAt) {
    const t = showLabels ? labels.hit(tapAt.x, tapAt.y) : null;
    if (t && t.band) {
      picked = { band: t.band, layer: -1, tag: true, step: s };
    } else {
      const L = run.count(s) > 0 ? pick(tapAt.x, tapAt.y, gave) : -1;
      picked = L >= 0 && run.layer(s, L).kind !== 6 ? { band: layerBand(s, L), layer: L, tag: false, step: s } : null;
    }
    tapAt = null;
  }
  if (picked && picked.step !== s) picked = null;
  // what the mouse is on: a label (its run of layers), or a layer of the block or of the slab that slid
  hover = -1;
  hoverTag = null;
  hoverBand = null;
  if (picked && !pointer) {
    hover = picked.layer;
    hoverTag = picked.tag ? picked.band : null;
    hoverBand = picked.band;
  } else if (pointer && !dragging && run.count(s) > 0) {
    const t = showLabels ? labels.hit(pointer.x, pointer.y) : null;
    if (t) {
      hoverTag = t.band;
      hoverBand = t.band;
    } else {
      hover = pick(pointer.x, pointer.y, gave);
      if (hover >= 0 && run.layer(s, hover).kind !== 6) hoverBand = layerBand(s, hover);
    }
  }
  // nothing to draw while nothing on screen would change: paused, the camera still, no test or slab moving, no flakes
  const moving = playing || flakes > 0 || !!slab || Math.abs(aimEase - testAim) > 0.002 || Math.abs(slopeEase - (slopeWanted(now) ? 1 : 0)) > 0.002 || renderer.fading() || Math.abs(wantShift - viewShift) > 0.001 || Math.abs(wantX - viewShiftX) > 0.001 || (!!test && test.phase !== "held" && !(test.phase === "nothing" && now - test.t0 > tLoad + 0.2));
  const hlKey = hoverBand ? `${hoverBand.i0}-${hoverBand.i1}` : courseHighlight ? `c${courseHighlight[0]}-${courseHighlight[1]}` : "";
  const drawKey = `${run.cond.id}|${s}|${mixF.toFixed(4)}|${view}|${cam.yaw}|${cam.pitch}|${cam.dist}|${landLift.toFixed(3)}|${cv.width}x${cv.height}|${test ? test.phase + test.kind + test.target : ""}|${resultsSeen}|${hlKey}|${terrain.mountain}`;
  if (!moving && drawKey === lastDrawKey) {
    skipped++;
  } else {
    lastDrawKey = drawKey;
    if (lastDrawAt > 0 && nowMs - lastDrawAt < 100) dynamic(nowMs - lastDrawAt);
    lastDrawAt = nowMs;
    drawn++;
    if (drawn === 1) loader.begin("view");
    renderer.draw({
    viewProj: vp, invViewProj: inv, sunViewProj, treeViewProj, eye, tanHalfFov: Math.tan(fovY / 2), camR, camU, pitBack: PIT_BACK, pitFront, sun, nvec: N, sinSlope: sinS, cosSlope: cosS,
    // the snow's surface round the pit is level with the block's top: the base layer is taken as lying on the ground's surface
    siteGround: ground, snowVertical: H / cosS, pitHalf, hour: drawnBlock.slot, slabHour: slabStep, view, time: FIXED_TIME ?? now, height: H, slabHeight, failDepth,
    recordHour: s * c.step_h, slabRecordHour: slabStep * c.step_h, resultsOffset: drawnBlock.over,
    crackReach: crackView.reach, crackOrigin: crackView.origin, crackWalls: crackView.walls,
    crownS: slopeView.crown, crownHalf: SLAB_HALF, surfaceCracks: slopeView.cracks, slopeBoxes: slopeView.boxes,
    lmax: manifest.layers_max, nl: drawnBlock.nl, slabNl: run.count(slabStep), snow, rain, wind: [wdir[0] * ws, 0, wdir[2] * ws],
    skierMargin: !!test && test.kind === "skier", cloud, fog, cloudBase, cloudTop, snowline, topKind: sn.top, baseFirn: ground > 2500,
    treeSnow: Math.min(1, treeSnow), baseHeight: baseH, rampLen, flakes, beam: lk.beam, shortwave: lk.shortwave,
    cosIncidence: dot(sun, N), skySeen: c.site.sky_seen, sunUpRecord: sunUp > 0, facesDeg: c.site.faces_deg,
    highlight: hoverBand ? [hoverBand.top, hoverBand.bottom] : courseHighlight,
    glide: playing && !test,
  }, boxes);
    if (drawn === 1) {
      void gpu.queue.onSubmittedWorkDone().then(() => {
        loader.end("view");
        loader.finish();
      }, () => undefined); // the graphics card lost meanwhile: gpuLost has said so
    }
  }
  // the labels follow the block whenever it is drawn anew, and when the page's own panels move
  if (showLabels) {
    const card = $("card").classList.contains("on");
    const labelKey = `${drawKey}|${card}|${uiSeen}|${hoverTag ? "t" : ""}`;
    if (moving || labelKey !== lastLabelKey) {
      lastLabelKey = labelKey;
      const res = resultsNow(s);
      const obstacles = [ui.title, ui.readout, ui.panel, card ? ui.card : null].filter((r): r is DOMRect => !!r);
      const t0 = performance.now();
      labels.update({
        run, manifest, step: s, view, vp, eye, width: cv.clientWidth, height: cv.clientHeight, sinS, cosS, H, floor: baseH,
        drawnDz: drawnBlock.dz ? (i: number) => drawnDz(s, i) : undefined, above: drawnBlock.above, aboveCodes: drawnBlock.aboveCodes, aboveDz: drawnBlock.aboveDz,
        results: res, skierIndex: !!test && test.kind === "skier", weakLayer: weakestLayer(s, res),
        gave, load: onTop, tape, stake, released, hoverBand,
        obstacles,
      });
      labelMs += (performance.now() - t0 - labelMs) * 0.1;
    }
  }
  if (courseFrame) courseFrame();
  if (fpsBox && frames % 15 === 0) {
    const fps = 1000 / Math.max(1, frameEma);
    fpsBox.textContent = `${moving ? fps.toFixed(0) + " fps" : "still"} · ${cv.width} × ${cv.height} (${(renderer.quality.ratio * dynScale).toFixed(2)}x${renderer.quality.msaa > 1 ? ", 4x MSAA" : ""}) · ${skipped} frames not drawn`;
  }
  frames++;
  if (frames % 3 === 0) {
    readout(s, load);
    drawChart();
  }
}

function plate(H: number, kg: number): Box {
  // the weight: a stack of steel plates (7,850 kg/m3), as heavy as the load on the block's square metre; the result
  // still reads it as so much new snow
  const t = Math.max(0.004, kg / 7850);
  return { u0: -0.45, u1: 0.45, s0: -0.45, s1: 0.45, w0: H, w1: H + t, shift: 0, mat: MAT.PLATE, drop: 0 };
}

function ski(H: number, shift: number, drop: number): Box {
  return { u0: -0.62, u1: 0.62, s0: -0.035, s1: 0.035, w0: H, w1: H + 0.025, shift, mat: MAT.SKI, drop };
}

// ---------------------------------------------------------------- the model run live

type LiveCase = "edith" | "paradise" | "crown" | "made";
const LIVE_NAMES: Record<LiveCase, string> = {
  edith: "Edith Creek slope, your settings",
  paradise: "Paradise's pillow, your settings",
  crown: "The 2010 crown, your settings",
  // the course's made-up winters (live/bake_made.py): not in the Case menu; the course opens them, or ?cond=live-made&made=<id>
  made: "A made-up winter, your settings",
};
const lives = new Map<string, LiveColumn>();
// the places, for the message when the graphics card is lost
const SITE_NAMES: Record<string, string> = { edith: "Edith Creek", paradise: "Paradise", crown: "the Ingraham Direct crown", made: "a made-up winter's slope" };
/** The made-up winters' spells and recipes, once loaded, and which winter runs. */
let madeIdx: { idx: MadeIndex; buf: ArrayBuffer } | null = null;
let madeWinter = "storms";
/** The land round the run's site, for the camera to keep clear of (useRun sets it). */
let landNear: NearTextures | null = null;
/** How far the camera's pitch is lifted to keep the eye clear of the land, degrees (eased down, risen at once). */
let landLift = 0;
/** Round the block the pit's own test (blocked) keeps the eye clear; the land's starts this far off, m. */
const LAND_NEAR = 30;

/** The land under a point of the scene (x across, z the way the slope faces): the scene's height of the ground and the
 * crowns there, as the shader places the 10 m surface; -Infinity off the near square or before it's loaded. */
function landY(x: number, z: number): number {
  if (!landNear || !run) return -Infinity;
  const site = landNear.site;
  const dx = terrain.info.grid.dx;
  const A = run.cond.site.faces_deg * DEG;
  const B = A - Math.PI / 2;
  const col = site.site_col + (x * Math.sin(B) + z * Math.sin(A)) / dx;
  const row = site.site_row - (x * Math.cos(B) + z * Math.cos(A)) / dx;
  const h = nearHeightAt(landNear, col - site.col0 - 0.5, row - site.row0 - 0.5);
  return Number.isFinite(h) ? h - site.ground_m : -Infinity;
}

/** Whether an eye is clear of the land and sees the target over it: some metres above the ground and the crowns under
 * it, and the line to the target above them, but for the last LAND_NEAR m round the block. */
function landClear(eye: V3, target: V3): boolean {
  if (eye[1] < landY(eye[0], eye[2]) + 8) return false;
  const dx = eye[0] - target[0];
  const dz = eye[2] - target[2];
  const hd = Math.hypot(dx, dz);
  if (hd <= LAND_NEAR) return true;
  const n = Math.min(64, Math.ceil((hd - LAND_NEAR) / 8));
  for (let i = 0; i < n; i++) {
    const t = (LAND_NEAR + ((hd - LAND_NEAR) * i) / n) / hd;
    if (target[1] + (eye[1] - target[1]) * t < landY(target[0] + dx * t, target[2] + dz * t) + 2) return false;
  }
  return true;
}
/** The made-up winter of the run on the screen (madeWinter is the one asked for, which a queued run may not yet be). */
let runMade: string | null = null;

async function liveColumn(name: string): Promise<LiveColumn> {
  let lc = lives.get(name);
  if (!lc && name.startsWith("made-")) {
    madeIdx ??= await LiveColumn.loadMade();
    lc = LiveColumn.made(gpu, madeIdx.idx, madeIdx.buf, name.slice(5));
    lives.set(name, lc);
  }
  if (!lc) {
    lc = await LiveColumn.load(gpu, name);
    lives.set(name, lc);
  }
  return lc;
}

/** The place a case belongs to: a live run and the baked runs of the same place share it. */
function family(k?: Case): string {
  return k ? k.id.replace(/^live-/, "") : "";
}

const liveSet: Record<string, number> = {
  t_offset: 0, precip_scale: 1, facets: 1, wind_pack: 1, new_wind_max: 1e9, drift_share: 0,
  // the teaching rules (live/teach.py; 11 December 2026): the slope turned to face another way, wind loading, hoar grown
  aspect_deg: -1, wind_load: 0, hoar: 0, hoar_gain: 1,
};
/** liveSet as the study runs it, for the course to start each lesson from. */
const LIVE_DEFAULTS: Record<string, number> = { ...liveSet };
/** The teaching gain on the frost that grows surface hoar when "Surface hoar grows" is on (column.PARAMS hoar_gain). */
const HOAR_GAIN = 2.5;
/** The ways a slope can be turned to face, from north. */
const ASPECTS: [number, string][] = [[0, "north"], [45, "north-east"], [90, "east"], [135, "south-east"], [180, "south"], [225, "south-west"], [270, "west"], [315, "north-west"]];
/** Surface hoar placed by hand on a live run (a teaching hook: my model doesn't grow hoar, its switch is off): crystal
 * size in mm and the UTC time to lay it, or none. */
let placedHoar: { mm: number; at: string } | null = null;

/** liveSet as the column reads it: with the placed hoar's hour counted from the live run's start. */
function liveSettings(lc: LiveColumn): number[] {
  const over: Record<string, number> = { ...liveSet, hoar_place_mm: 0, hoar_place_h: -1 };
  if (placedHoar) {
    const h = Math.round((Date.parse(placedHoar.at + "Z") - Date.parse(lc.meta.start_utc + ":00Z")) / 3600e3);
    if (h >= 0 && h < lc.meta.hours) {
      over.hoar_place_mm = placedHoar.mm;
      over.hoar_place_h = h;
    }
  }
  return lc.settings(over);
}

/** The status line's words for the teaching rules that are on (the slope turned, wind loading, hoar grown). */
function teachWords(lc: LiveColumn): string {
  const on: string[] = [];
  if (lc.canTurn && liveSet.aspect_deg >= 0) on.push(`the slope turned to face ${ASPECTS.find(([v]) => v === liveSet.aspect_deg)?.[1] ?? `${liveSet.aspect_deg}°`}`);
  if (lc.canTurn && liveSet.wind_load > 0) on.push("the wind loading lee slopes and stripping windward ones");
  if (liveSet.hoar > 0) on.push("surface hoar growing on clear, calm nights");
  return on.length ? `, with ${on.join(", ")}` : "";
}

/** The readout's words for the placed hoar, if any. */
function placedWords(lc: LiveColumn): string {
  if (!placedHoar) return "";
  const h = Math.round((Date.parse(placedHoar.at + "Z") - Date.parse(lc.meta.start_utc + ":00Z")) / 3600e3);
  if (!(h >= 0 && h < lc.meta.hours)) return ` Surface hoar couldn't be placed: ${placedHoar.at} UTC is outside this run.`;
  return ` Surface hoar of ${fmt(placedHoar.mm, 1)} mm crystals placed by hand at ${placedHoar.at.replace("T", " ")} UTC: my model doesn't grow it.`;
}
let liveCase: LiveCase = "edith";
let liveWinter = 2011;
let liveBusy = false;
let liveQueued: { which: LiveCase; at?: number; gen: number } | null = null; // a run asked for while one was running

function liveFile(which: LiveCase): string {
  return which === "paradise" ? `paradise-${liveWinter}` : which === "made" ? `made-${madeWinter}` : which;
}

/** Run my snow model live for a case with liveSet's settings, then put it on the screen with its site's land, all at
 * once (useRun). One run at a time on the GPU: one asked for meanwhile (a slider moved again) waits its turn, the
 * latest only. Resolves false when a later switch overtook this one or it is waiting its turn; rejects when its files
 * didn't come. */
async function setLive(which: LiveCase = liveCase, at?: number, gen = ++switchGen): Promise<boolean> {
  liveCase = which;
  if (liveBusy) {
    liveQueued = { which, at, gen };
    return false;
  }
  liveBusy = true;
  $("lv-status").textContent = "Running my snow model on your graphics card…";
  try {
    const file = liveFile(which);
    const [lc, near] = await Promise.all([liveColumn(file), terrain.nearFor(which)]);
    if (gen !== switchGen || lostInfo) return false;
    const settings = liveSettings(lc);
    loader.begin("model");
    const res = await lc.run([settings], manifest.layers_max);
    loader.end("model");
    // a made-up winter has no baked case: no report, no tape
    const baked = manifest.cases.find((k) => k.id === which) ?? { id: which, name: LIVE_NAMES[which], verdict: "", report: "", conditions: [] };
    const kase: Case = { ...baked, id: `live-${which}`, name: LIVE_NAMES[which], verdict: "", conditions: [] };
    let measured: Run | undefined;
    if (which === "paradise") {
      const c = baked.conditions.find((x) => x.id === `paradise-${liveWinter}`)!;
      measured = await loadRun(manifest, baked, c);
    }
    if (gen !== switchGen || lostInfo) return false;
    const next = lc.toRun(manifest, kase, settings, res, LIVE_NAMES[which], measured);
    const samePlace = !!run && family(run.kase) === which;
    if (at === undefined && samePlace) at = sameMoment(run, step, next.cond);
    $<HTMLSelectElement>("cond").value = `live-${which}`;
    $("live-row").hidden = false;
    $("lv-winter-wrap").hidden = which !== "paradise";
    $("lv-drift-wrap").hidden = which !== "crown";
    $("lv-aspect-wrap").hidden = !lc.canTurn;
    $("lv-wind-wrap").hidden = !lc.canTurn;
    ownAspect(lc.meta.site.faces_deg);
    $<HTMLSelectElement>("lv-winter").value = String(liveWinter);
    useRun(next, near, at ?? openingStep(next.cond));
    runMade = which === "made" ? file.slice("made-".length) : null;
    if (!samePlace) {
      speed = openingSpeed();
      $<HTMLSelectElement>("speed").value = String(speed);
    }
    $("lv-status").textContent = `Ran ${fmt(lc.meta.hours)} hours of my snow model in ${fmt(res.ms / 1000, 2)} s on your graphics card${teachWords(lc)}.${placedWords(lc)}`;
    drawChart();
    return true;
  } catch (e) {
    if (gen !== switchGen || lostInfo) return false;
    throw e;
  } finally {
    liveBusy = false;
    const q = liveQueued;
    liveQueued = null;
    // the run asked for meanwhile, unless a later switch overtook it too
    if (q && q.gen === switchGen && !lostInfo) void setLive(q.which, q.at, q.gen).catch(switchFailed);
  }
}

/** The live controls as liveSet has them. */
function syncLiveControls() {
  $<HTMLInputElement>("lv-t").value = String(liveSet.t_offset);
  $<HTMLInputElement>("lv-p").value = String(liveSet.precip_scale);
  $<HTMLInputElement>("lv-facets").checked = liveSet.facets > 0;
  $<HTMLInputElement>("lv-pack").checked = liveSet.wind_pack > 0;
  $<HTMLInputElement>("lv-calm").checked = liveSet.new_wind_max <= 0;
  $<HTMLInputElement>("lv-drift").value = String(liveSet.drift_share);
  $<HTMLSelectElement>("lv-aspect").value = String(liveSet.aspect_deg);
  $<HTMLInputElement>("lv-wind").checked = liveSet.wind_load > 0;
  $<HTMLInputElement>("lv-grow").checked = liveSet.hoar > 0;
  $<HTMLSelectElement>("lv-winter").value = String(liveWinter);
  labelLiveControls();
}

/** The way the live run's own slope faces (deg from north), for the aspect menu's first entry. */
let ownFaces = -1;
/** The aspect menu's first entry: the slope's own way, named (once the menu has its entries). */
function ownAspect(faces = ownFaces) {
  ownFaces = faces;
  const sel = $<HTMLSelectElement>("lv-aspect");
  if (!sel.options.length || faces < 0) return;
  const near = ASPECTS.reduce((a, b) => (Math.abs(((b[0] - faces + 540) % 360) - 180) < Math.abs(((a[0] - faces + 540) % 360) - 180) ? b : a));
  sel.options[0].textContent = `its own way (${near[1]}, ${Math.round(faces)}°)`;
}

function labelLiveControls() {
  $("lv-t-out").textContent = `${liveSet.t_offset >= 0 ? "+" : "−"}${fmt(Math.abs(liveSet.t_offset), 1)} °C`;
  $("lv-p-out").textContent = `× ${fmt(liveSet.precip_scale, 2)}`;
  $("lv-drift-out").textContent = liveSet.drift_share <= 0 ? "none (as the study runs it)" : `${fmt(liveSet.drift_share * 100)}% of the transport model's`;
}

function liveControls() {
  const t = $<HTMLInputElement>("lv-t");
  const p = $<HTMLInputElement>("lv-p");
  const facets = $<HTMLInputElement>("lv-facets");
  const pack = $<HTMLInputElement>("lv-pack");
  const calm = $<HTMLInputElement>("lv-calm");
  const drift = $<HTMLInputElement>("lv-drift");
  const aspect = $<HTMLSelectElement>("lv-aspect");
  const wind = $<HTMLInputElement>("lv-wind");
  const grow = $<HTMLInputElement>("lv-grow");
  const winter = $<HTMLSelectElement>("lv-winter");
  for (const [v, t] of [[-1, "its own way"] as [number, string], ...ASPECTS]) {
    const o = document.createElement("option");
    o.value = String(v);
    o.textContent = t;
    aspect.append(o);
  }
  aspect.value = String(liveSet.aspect_deg);
  ownAspect();
  for (let yv = 2006; yv <= 2024; yv++) {
    const o = document.createElement("option");
    o.value = String(yv);
    o.textContent = `${yv}–${String(yv + 1).slice(2)}`;
    winter.append(o);
  }
  winter.value = String(liveWinter);
  let timer = 0;
  const changed = () => {
    liveSet.t_offset = Number(t.value);
    liveSet.precip_scale = Number(p.value);
    liveSet.facets = facets.checked ? 1 : 0;
    liveSet.wind_pack = pack.checked ? 1 : 0;
    liveSet.new_wind_max = calm.checked ? 0 : 1e9;
    liveSet.drift_share = Number(drift.value);
    liveSet.aspect_deg = Number(aspect.value);
    liveSet.wind_load = wind.checked ? 1 : 0;
    liveSet.hoar = grow.checked ? 1 : 0;
    liveSet.hoar_gain = grow.checked ? HOAR_GAIN : 1;
    labelLiveControls();
    clearTimeout(timer);
    timer = window.setTimeout(() => void setLive(liveCase).catch(switchFailed), 180);
  };
  for (const el of [t, p, facets, pack, calm, drift, aspect, wind, grow]) el.addEventListener("input", changed);
  winter.addEventListener("change", () => {
    liveWinter = Number(winter.value);
    void setLive("paradise", step).catch(switchFailed); // the same day of the season
  });
}

// ---------------------------------------------------------------- checks of the live runs (checks/live_check.mjs)

/** The study's own what-if settings run live on the Edith Creek slope (from 1 October 2007, on the column as the study
 * had it then) against the same settings in the study's baked runs (applied since 2006), from 1 November. */
async function liveVariants() {
  const lc = await liveColumn("edith");
  const edith = manifest.cases.find((k) => k.id === "edith")!;
  const offset = Math.round((Date.parse(edith.conditions[0].start_utc + ":00Z") - Date.parse(lc.meta.start_utc + ":00Z")) / 3600e3);
  const rows = [];
  for (const c of edith.conditions) {
    // the same slope only: the north- and south-facing ones have weather of their own
    if (Math.abs(c.site.slope_deg - lc.meta.site.slope_deg) > 0.01 || Math.abs(c.site.faces_deg - lc.meta.site.faces_deg) > 0.1) continue;
    const { out } = await lc.run([lc.settings(c.settings)], 1, 0);
    const baked = await loadRun(manifest, edith, c);
    const N = lc.meta.nout;
    const r = { id: c.id, depth: 0, natural: 0, skier: 0, rated: 0, releasesLive: [] as number[], releasesBaked: [] as number[] };
    for (let s = 0; s < baked.steps; s++) {
      const o = (s + offset) * N;
      r.depth = Math.max(r.depth, Math.abs(out[o + 16] - baked.at(s, "depth_m")));
      const a = out[o], b = baked.at(s, "natural_min");
      if ((a < 90) !== (b < 90)) r.rated++;
      else if (a < 90) r.natural = Math.max(r.natural, Math.abs(a - b) / Math.max(1, b));
      const as = out[o + 6], bs = baked.at(s, "skier_min");
      if ((as < 90) !== (bs < 90)) r.rated++;
      else if (as < 90) r.skier = Math.max(r.skier, Math.abs(as - bs) / Math.max(1, bs));
      if (out[o + 8] > 0) r.releasesLive.push(s);
      if (baked.at(s, "released_kg_m2") > 0) r.releasesBaked.push(s);
    }
    rows.push(r);
  }
  return rows;
}

/** A case's what-if settings run on the GPU and on the CPU from the same starting state. */
async function liveExact(name = "edith") {
  const lc = await liveColumn(name);
  const meta = await (await fetch(`data/live/${name}-variants.json`)).json();
  const res = await fetch(`data/live/${name}-variants.bin.gz`);
  const buf = await new Response(res.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const N = meta.nout;
  const H = meta.hours;
  const rows = [];
  for (let v = 0; v < meta.variants.length; v++) {
    const cpu = new Float32Array(buf, v * H * N * 4, H * N);
    const { out } = await lc.run([lc.settings(meta.variants[v].settings)], 1, 0);
    rows.push({ id: meta.variants[v].id, ...compareOut(out, cpu, H, N) });
  }
  return rows;
}

/** Each hour's diagnostics against another run's: depth, water, the two indices, and the hours of release. */
function compareOut(out: Float32Array, ref: Float32Array, H: number, N: number, refOffset = 0) {
  const r = { depth: 0, water: 0, natural: 0, skier: 0, rated: 0, releasesGpu: [] as number[], releasesCpu: [] as number[] };
  for (let h = 0; h < H; h++) {
    const o = h * N;
    const q = (h + refOffset) * N;
    r.depth = Math.max(r.depth, Math.abs(out[o + 16] - ref[q + 16]));
    r.water = Math.max(r.water, Math.abs(out[o + 17] - ref[q + 17]));
    for (const [k, key] of [[0, "natural"], [6, "skier"]] as const) {
      const a = out[o + k], b = ref[q + k];
      if ((a < 90) !== (b < 90)) r.rated++;
      else if (a < 90) r[key] = Math.max(r[key], Math.abs(a - b) / Math.max(1, b));
    }
    if (out[o + 8] > 0) r.releasesGpu.push(h);
    if (ref[q + 8] > 0) r.releasesCpu.push(h);
  }
  return r;
}

/** A live stack against a baked one, layer by layer: how many steps differ in the count of layers or their kinds, and
 * how far the thickness, density and temperature stray where they agree. */
function compareStacks(lay: Float32Array, La: number, baked: Float32Array, Lb: number, steps: number, offA = 0, offB = 0) {
  // kinds are compared exactly; the tag of what last wetted a layer (read only for crusts) is counted apart
  const r = { countDiffers: 0, kindsDiffer: 0, causeTagDiffers: 0, thickness: 0, density: 0, temperature: 0, firstDifferent: -1, examples: [] as number[][] };
  const count = (a: Float32Array, L: number, s: number) => {
    let n = 0;
    while (n < L && (a[(s * L + n) * 6] > 0 || a[(s * L + n) * 6 + 5] > 0)) n++;
    return n;
  };
  for (let s = 0; s < steps; s++) {
    const sa = s + offA;
    const sb = s + offB;
    const na = count(lay, La, sa);
    const nb = count(baked, Lb, sb);
    if (na !== nb) {
      r.countDiffers++;
      if (r.firstDifferent < 0) r.firstDifferent = s;
      continue;
    }
    let same = true;
    for (let k = 0; k < na; k++) {
      const a = (sa * La + k) * 6;
      const b = (sb * Lb + k) * 6;
      const ca = Math.round(lay[a + 5]);
      const cb = Math.round(baked[b + 5]);
      if (ca % 8 !== cb % 8 || ((ca % 8 === 5 || ca % 8 === 7) && ca !== cb)) {
        same = false;
        // step, layer from the top, kind+8*cause live and baked, the layer's thickness (cm), density, temperature, age (days)
        if (r.examples.length < 12) r.examples.push([s, k, ca, cb, lay[a] * 100, lay[a + 1] / Math.max(lay[a], 1e-6), lay[a + 3], lay[a + 4] / 24]);
      } else if (ca !== cb) {
        r.causeTagDiffers++;
      }
      r.thickness = Math.max(r.thickness, Math.abs(lay[a] - baked[b]));
      r.density = Math.max(r.density, Math.abs(lay[a + 1] / Math.max(lay[a], 1e-6) - baked[b + 1] / Math.max(baked[b], 1e-6)));
      r.temperature = Math.max(r.temperature, Math.abs(lay[a + 3] - baked[b + 3]));
    }
    if (!same) {
      r.kindsDiffer++;
      if (r.firstDifferent < 0) r.firstDifferent = s;
    }
  }
  return r;
}

/** Surface hoar (the switch on, or placed by hand) run on the GPU against the CPU from the same starting state: each
 * hour's diagnostics and the stacks, so the hoar layers must come at the same steps with the same tag. */
async function liveHoar(name = "edith-hoar") {
  const lc = await liveColumn(name.replace(/-hoar$/, ""));
  const meta = await (await fetch(`data/live/${name}.json`)).json();
  const res = await fetch(`data/live/${name}.bin.gz`);
  const buf = await new Response(res.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const N = meta.nout;
  const H = meta.hours;
  const Lr = meta.lmax;
  const S = meta.steps;
  const L = manifest.layers_max;
  const hoarSteps = (a: Float32Array, Lx: number, steps: number) => {
    let c = 0;
    for (let s = 0; s < steps; s++) for (let k = 1; k < Lx; k++) if (Math.round(a[(s * Lx + k) * 6 + 5]) % 8 === 7 && a[(s * Lx + k) * 6] > 0) c++;
    return c;
  };
  const rows = [];
  let off = 0;
  for (const v of meta.variants) {
    const cpu = new Float32Array(buf, off * 4, H * N);
    off += H * N;
    const lay = new Float32Array(buf, off * 4, S * Lr * 6);
    off += S * Lr * 6;
    const g = await lc.run([lc.settings(v.settings)], L);
    rows.push({ id: v.id, ...compareOut(g.out, cpu, H, N), stacks: compareStacks(g.lay, L, lay, Lr, S), hoarGpu: hoarSteps(g.lay, L, S), hoarCpu: hoarSteps(lay, Lr, S) });
  }
  return rows;
}

/** The teaching rules (a slope turned to face another way, wind loading, hoar grown with the teaching gain) run on the
 * GPU against the CPU runs live/bake_live.py made with teach.py from the same starting state: every hour's diagnostics,
 * and the stacks every step_h hours. */
async function liveTeach(name = "edith-teach") {
  const lc = await liveColumn(name.replace(/-teach$/, ""));
  const meta = await (await fetch(`data/live/${name}.json`)).json();
  const res = await fetch(`data/live/${name}.bin.gz`);
  const buf = await new Response(res.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const N = meta.nout;
  const H = meta.hours;
  const Lr = meta.lmax;
  const S = meta.steps;
  const every = meta.step_h;
  const L = manifest.layers_max;
  const rows = [];
  let off = 0;
  for (const v of meta.variants) {
    const cpu = new Float32Array(buf, off * 4, H * N);
    off += H * N;
    const lay = new Float32Array(buf, off * 4, S * Lr * 6);
    off += S * Lr * 6;
    const g = await lc.run([lc.settings(v.settings)], L);
    const sub = new Float32Array(S * L * 6);
    for (let k = 0; k < S; k++) sub.set(g.lay.subarray(k * every * L * 6, (k * every + 1) * L * 6), k * L * 6);
    // the sun the GPU put on the slope against the CPU's, through the diagnostics it shapes (surface temperature, depth)
    rows.push({ id: v.id, ...compareOut(g.out, cpu, H, N), stacks: compareStacks(sub, L, lay, Lr, S) });
  }
  return rows;
}

/** The course's made-up winters: each one's GPU run (the spells joined in the browser, from the bare column) against
 * live/bake_made.py's CPU run, hour by hour, and the stacks once a day. */
async function liveMade() {
  madeIdx ??= await LiveColumn.loadMade();
  const meta = await (await fetch("data/live/made-ref.json")).json();
  const res = await fetch("data/live/made-ref.bin.gz");
  const buf = await new Response(res.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const N = meta.nout;
  const Lr = meta.lmax;
  const every = meta.step_h;
  const L = manifest.layers_max;
  const rows = [];
  let off = 0;
  for (const w of meta.winters) {
    const H = w.hours;
    const S = w.steps;
    const cpu = new Float32Array(buf, off * 4, H * N);
    off += H * N;
    const lay = new Float32Array(buf, off * 4, S * Lr * 6);
    off += S * Lr * 6;
    const lc = LiveColumn.made(gpu, madeIdx.idx, madeIdx.buf, w.id);
    const g = await lc.run([lc.settings({})], L);
    const sub = new Float32Array(S * L * 6);
    for (let k = 0; k < S; k++) sub.set(g.lay.subarray(k * every * L * 6, (k * every + 1) * L * 6), k * L * 6);
    rows.push({ id: w.id, hours: H, ...compareOut(g.out, cpu, H, N), stacks: compareStacks(sub, L, lay, Lr, S) });
  }
  return rows;
}

/** Edith Creek: the GPU's column with the study's settings against the study's own CPU run, hour by hour. */
async function liveCheck() {
  const lc = await liveColumn("edith");
  const m = lc.meta;
  const { out, lay, ms } = await lc.run([lc.settings()], manifest.layers_max);
  return { hours: m.hours, ms, ...compareOut(out, lc.refOut!, m.hours, m.nout), stacks: compareStacks(lay, manifest.layers_max, lc.refLay!, m.lmax!, m.hours) };
}

/** Paradise: each winter run live with the study's settings against the study's own baked winter, day by day. */
async function liveParadiseCheck() {
  const kase = manifest.cases.find((k) => k.id === "paradise")!;
  const rows = [];
  for (const c of kase.conditions) {
    const lc = await liveColumn(c.id);
    const { out, lay, ms } = await lc.run([lc.settings()], manifest.layers_max);
    const baked = await loadRun(manifest, kase, c);
    const steps = Math.min(baked.steps, lc.snaps());
    let depth = 0;
    let water = 0;
    for (let s = 0; s < steps; s++) {
      const o = s * 24 * lc.meta.nout;
      depth = Math.max(depth, Math.abs(out[o + 16] - baked.at(s, "depth_m")));
      water = Math.max(water, Math.abs(out[o + 17] - baked.at(s, "water_kg_m2")));
    }
    lives.delete(c.id);
    rows.push({ id: c.id, ms, depth, water, stacks: compareStacks(lay, manifest.layers_max, baked.layers, manifest.layers_max, steps) });
  }
  return rows;
}

/** The crown: run live with the study's settings against the study's CPU run from the same state (every hour since
 * 1 October 2009), and against its baked run's stacks (20 May to 8 June 2010). */
async function liveCrownCheck() {
  const lc = await liveColumn("crown");
  const m = lc.meta;
  const { out, lay, ms } = await lc.run([lc.settings()], manifest.layers_max);
  const kase = manifest.cases.find((k) => k.id === "crown")!;
  const baked = await loadRun(manifest, kase, kase.conditions[0]);
  const off = Math.round((Date.parse(baked.cond.start_utc + ":00Z") - Date.parse(m.start_utc + ":00Z")) / 3600e3);
  return { hours: m.hours, ms, ...compareOut(out, lc.refOut!, m.hours, m.nout), stacks: compareStacks(lay, manifest.layers_max, baked.layers, manifest.layers_max, baked.steps, off, 0) };
}

// ---------------------------------------------------------------- start

/** How much the realistic view draws: less on phones (or with ?q=low). */
function qualityTier(): Quality {
  const q = params.get("q");
  const dpr = window.devicePixelRatio || 1;
  const phone = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;
  // dense screens: a pixel ratio of 1.5 and no multisampling (the pixels are the cost).
  // Nor on a screen of over 5 million pixels (a 4K screen at a ratio of 1), whose pixels are as small: there 4x
  // multisampling took 530 MB of the graphics card's memory (180 without; no dense screen takes over 320) and 15% of
  // the frame's GPU time, for edges the FXAA draws as well (9 December 2026). Up to 3,440 x 1,440 it stays.
  const dense = dpr > 1.25;
  const big = screen.width * screen.height * dpr * dpr > 5e6;
  if (q === "low" || (phone && q !== "high")) return { scale: 0.4, steps: 96, aoRays: 6, farShadows: false, shadowSize: 1024, flakes: 15000, trees: 1800, msaa: 1, ratio: Math.min(dpr, 1.5) };
  return { scale: 0.5, steps: 140, aoRays: 8, farShadows: true, shadowSize: 2048, flakes: 40000, trees: 4000, msaa: dense || big ? 1 : 4, ratio: Math.min(dpr, 1.5) };
}

/** While the record plays, the readout keeps the height of its tallest lines so far, so that its edge (and the labels
 * kept clear of it) doesn't jump as lines come and go from one step to the next. It fits its lines again once the
 * record stops or the case changes (releaseReadout). */
let readoutHeld = 0;
function holdReadout() {
  const el = $("readout");
  new ResizeObserver((entries) => {
    const e = entries[entries.length - 1];
    const h = e.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight;
    if (playing && h > readoutHeld + 0.5) {
      readoutHeld = h;
      el.style.minHeight = `${h}px`;
    }
  }).observe(el, { box: "border-box" });
}

function releaseReadout() {
  if (!readoutHeld) return;
  readoutHeld = 0;
  $("readout").style.minHeight = "";
}

/** Keep `ui` up to date: the panels' places change with their contents, the screen's size and the drawer. */
function watchBoxes() {
  const ids: BoxId[] = ["title", "readout", "panel", "card"];
  const read = () => {
    for (const id of ids) {
      const r = $(id).getBoundingClientRect();
      ui[id] = r.width > 0 && r.height > 0 ? r : null;
    }
    if (ui.panel) document.documentElement.style.setProperty("--panel-h", `${Math.round(window.innerHeight - ui.panel.top + 26)}px`);
    uiSeen++;
  };
  const ro = new ResizeObserver(read);
  for (const id of ids) ro.observe($(id));
  window.addEventListener("resize", read);
  read();
}

/** The control panel folds down to its play button and time slider, from a tab on its top edge; it starts folded on a
 * phone (or as ?panel=closed / ?panel=open says). */
function drawer() {
  const panel = $("panel");
  const tab = $<HTMLButtonElement>("drawer");
  const fold = (folded: boolean) => {
    panel.classList.toggle("collapsed", folded);
    tab.setAttribute("aria-expanded", String(!folded));
    tab.setAttribute("aria-label", folded ? "Show the controls" : "Hide the controls");
    tab.title = folded ? "Show the controls" : "Hide the controls";
    if (!folded && run) drawChart();
  };
  const want = params.get("panel");
  fold(want === "closed" || (want !== "open" && matchMedia("(max-width: 700px)").matches));
  tab.addEventListener("click", () => fold(!panel.classList.contains("collapsed")));
}

/** On a phone or a tablet, a swipe in from the screen's edge goes back a page, and it's easy to do by accident in the
 * middle of a lesson. A page
 * can't turn the gesture off, so on a touch screen: a touch that starts at the edge, not on a control, doesn't start
 * it where the browser lets the page say so; and the page keeps a step of history of its own, so a back that happens
 * anyway lands on this page, which puts itself back. On a desktop, Back works as usual. */
function holdBack() {
  const touch = matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  if (!touch) return;
  const EDGE = 24; // px from either side
  document.addEventListener(
    "touchstart",
    (e) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1 || (t.clientX > EDGE && t.clientX < innerWidth - EDGE)) return;
      if ((e.target as Element | null)?.closest?.("button, a, input, select, textarea, label, [role=button], [popover]")) return;
      e.preventDefault();
    },
    { passive: false },
  );
  history.replaceState({ ...(history.state ?? {}), held: 0 }, "");
  history.pushState({ held: 1 }, "");
  addEventListener("popstate", (e) => {
    if ((e.state as { held?: number } | null)?.held === 0) history.pushState({ held: 1 }, "");
  });
}

async function start() {
  holdBack();
  if (!navigator.gpu) return noGpu();
  drawer();
  watchBoxes();
  holdReadout();
  // a live run the address asks for (?cond=live-crown&drift=0.5, as hereUrl writes it), or a baked one
  const want = params.get("cond") ?? "asis";
  const liveWant = /^live-(edith|paradise|crown|made)$/.test(want) ? (want.slice(5) as LiveCase) : null;
  // what the first view needs is asked for at once, side by side, while the graphics card starts (loading.ts shows it
  // coming): the cases and the land's index first, then the run and the ground and forest round its site. Mount
  // Rainier and the land round it (3.6 MB of the 4.3) come after those, and fill in when they come.
  loader.expect(liveWant ? ["gpu", "cases", "live", "ground", "programs", "model", "build", "view"] : ["gpu", "cases", "run", "ground", "programs", "build", "view"]);
  loader.background("land");
  const manifestP = loadManifest();
  void terrainInfo().catch(() => undefined);
  loader.begin("gpu");
  const deviceP = (async () => {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    return adapter ? adapter.requestDevice() : null;
  })();
  manifest = await manifestP;
  if (liveWant) liveFromAddress();
  const found = liveWant ? want : findCondition(manifest, want) ? want : "asis";
  let firstBytes: Promise<unknown>;
  if (liveWant) {
    firstBytes = prefetchSite(liveWant);
  } else {
    const opening = findCondition(manifest, found)!;
    loader.label("run", `My snow model's run: ${opening.cond.name}`);
    firstBytes = Promise.all([prefetchRun(opening.cond), prefetchSite(family(opening.kase))]);
  }
  void firstBytes.then(() => prefetchMountain(), () => undefined);
  const device = await deviceP;
  if (!device) return noGpu();
  loader.end("gpu");
  gpu = device;
  void device.lost.then(gpuLost);
  device.addEventListener("uncapturederror", (e) => logOnce("WebGPU", (e as GPUUncapturedErrorEvent).error.message));
  tester = new LoadTest(device, manifest.layers_max);
  terrain = new Terrain(device);
  // the graphics programs compile while the land is still coming (the queue is done once they are)
  loader.begin("programs");
  renderer = new Renderer(device, $<HTMLCanvasElement>("view"), terrain, qualityTier());
  const compiled = renderer.ready().then(() => loader.end("programs"));
  compiled.catch(() => undefined); // handled where it is awaited (a lost graphics card can fail it first)
  await terrain.load();
  labels = new Labels($("labels"));
  labels.show(showLabels);
  const labelsBox = $<HTMLInputElement>("labels-on");
  labelsBox.checked = showLabels;
  labelsBox.addEventListener("change", () => {
    showLabels = labelsBox.checked;
    labels.show(showLabels);
    lastLabelKey = "";
  });
  fillConditions();
  buildCard();
  await setCondition(found, params.has("hour") ? Number(params.get("hour")) : undefined);
  // Mount Rainier and the land round it: in the first view if they have come by now, else filled in after it
  if (loader.progress("land").done) await terrain.loadMountain();
  loader.end("build");
  await compiled;
  if (!params.has("hour") && !liveWant && run.cond.sin_slope > 0) {
    // open two days before the first slab the model rates (a live run opens where the Case menu opens it)
    let first = 0;
    while (first < lastStep() && run.at(first, "natural_min") > 90) first++;
    step = clampStep(first - 48);
  }
  view = Number(params.get("mode") ?? 0);
  $<HTMLSelectElement>("mode").value = String(view);
  playing = !learn && (params.get("play") === "1" || (!params.has("hour") && params.get("play") !== "0" && !params.has("check")));
  $("play").textContent = playing ? "Pause" : "Play";
  const scrub = $<HTMLInputElement>("scrub");
  scrub.addEventListener("input", () => {
    step = Number(scrub.value);
    slab = null;
    resetTest();
  });
  $("play").addEventListener("click", () => {
    if (step >= lastStep()) step = 0;
    playing = !playing;
    if (playing) resetTest();
    $("play").textContent = playing ? "Pause" : "Play";
  });
  $<HTMLSelectElement>("speed").addEventListener("change", (e) => (speed = Number((e.target as HTMLSelectElement).value)));
  $<HTMLSelectElement>("mode").addEventListener("change", (e) => {
    view = Number((e.target as HTMLSelectElement).value);
    legend();
  });
  $("test").addEventListener("click", () => void runTest().catch((e) => logOnce("Snow Column Demonstration: the load test failed", e)));
  const chart = $<HTMLCanvasElement>("chart");
  const seek = (e: PointerEvent) => {
    const r = chart.getBoundingClientRect();
    step = clampStep(Math.round(((e.clientX - r.left) / r.width) * lastStep()));
    scrub.value = String(step);
    slab = null;
    resetTest();
  };
  chart.addEventListener("pointerdown", (e) => {
    chart.setPointerCapture(e.pointerId);
    seek(e);
  });
  chart.addEventListener("pointermove", (e) => {
    if (e.buttons) seek(e);
  });
  if (params.get("fps") === "1") {
    fpsBox = document.createElement("div");
    fpsBox.id = "fps";
    document.body.appendChild(fpsBox);
  }
  controls();
  liveControls();
  if (liveWant) syncLiveControls(); // the settings the address gave
  legend();
  if (params.get("card") === "1") $("card").classList.add("on");
  window.addEventListener("resize", drawChart);
  (window as unknown as { __snow: unknown }).__snow = {
    manifest,
    setCondition: (id: string) => setCondition(id),
    setHour: (h: number) => {
      step = clampStep(h);
      slab = null;
      test = null;
    },
    compute: (h: number, extra: number, line: number) => tester.compute(h, extra, line),
    weakestUnderWeight,
    weakestUnderSkier,
    runTest: async (kind: TestKind) => {
      $<HTMLSelectElement>("load").value = kind;
      test = null;
      await runTest();
    },
    frames: () => frames,
    // the block as this frame drew it (between two steps as the record plays), the step, and the eye
    block: () => ({ step, s: drawnBlock.s, H: drawnBlock.H, base: drawnBlock.base, above: drawnBlock.above, over: drawnBlock.over, nl: drawnBlock.nl, between: !!drawnBlock.dz, eye: pose ? [...pose.eye] : null }),
    labels: () => labels.state(),
    loading: () => loader.timeline(),
    mountain: () => ({ in: terrain.mountain, shown: renderer.mountainShown(), late: renderer.cameLate(), error: mountainError }),
    labelMs: () => labelMs,
    play: (on: boolean) => {
      playing = on;
      $("play").textContent = playing ? "Pause" : "Play";
    },
    // the pointer at a point of the page (null: gone), as a mouse would put it
    point: (x: number | null, y = 0) => (pointer = x === null ? null : { x, y }),
    hovered: () => ({ hover, band: hoverBand, tag: hoverTag, layer: $("layer").textContent }),
    weakest: () => weakestLayer(Math.floor(step), resultsNow(Math.floor(step))),
    light: () => renderer.readLight(),
    turn: (deg: number) => (cam.yaw += deg),
    scale: () => dynScale,
    skipped: () => skipped,
    liveCheck,
    liveVariants,
    liveExact,
    liveHoar,
    liveTeach,
    liveMade,
    liveParadiseCheck,
    liveCrownCheck,
    // surface hoar placed by hand on the live runs (a teaching hook): mm of crystal size and a UTC time, or null
    placeHoar: (mm: number | null, at?: string) => {
      placedHoar = mm && at ? { mm, at } : null;
      return setLive(liveCase);
    },
    setLive: (over: Record<string, number>, which?: LiveCase, winter?: number) => {
      Object.assign(liveSet, over);
      if (winter) liveWinter = winter;
      syncLiveControls();
      return setLive(which ?? liveCase);
    },
  };
  if (params.get("test") === "weight" || params.get("test") === "skier" || params.get("test") === "remote") {
    $<HTMLSelectElement>("load").value = params.get("test")!;
    void runTest().catch((e) => logOnce("Snow Column Demonstration: the load test failed", e));
  }
  requestAnimationFrame(frame);
  if (learn) startCourse(courseEngine(), params);
  if (!terrain.mountain) {
    void (async () => {
      await loader.ready;
      if (lostInfo) return;
      await terrain.loadMountain(); // the renderer sees it and fades it in
    })().catch((e) => {
      mountainError = e instanceof Error ? e.message : String(e);
      console.warn("Mount Rainier and the land round it:", mountainError);
    });
  }
}

// ---------------------------------------------------------------- the course's hold on the page

function courseEngine(): CourseEngine {
  const layersAt = (s: number): CourseLayer[] => {
    const out: CourseLayer[] = [];
    let top = 0;
    for (let i = 0; i < run.count(s); i++) {
      const L = run.layer(s, i);
      out.push({ i, top, bottom: top + L.dz, kind: L.kind, cause: L.cause, age: L.age, ice: L.ice });
      top += L.dz;
    }
    return out;
  };
  return {
    cam,
    canvas: renderer.canvas,
    setCase: async (id: string, hour: number, opts?: { made?: string; settings?: Record<string, number> }) => {
      let ok = true;
      if (id.startsWith("live-")) {
        // a live run (a made-up winter, say) with the study's settings, a made-up winter's own (lesson 3's grow
        // surface hoar), or the lesson's
        const which = id.slice(5) as LiveCase;
        let own: Record<string, number> = {};
        if (which === "made") {
          madeIdx ??= await LiveColumn.loadMade();
          own = madeIdx.idx.winters.find((w) => w.id === (opts?.made ?? madeWinter))?.settings ?? {};
        }
        const want = { ...LIVE_DEFAULTS, ...own, ...(opts?.settings ?? {}) };
        const sameRun = run && run.kase.id === id && (which !== "made" || opts?.made === (runMade ?? madeWinter)) && Object.entries(want).every(([k, v]) => liveSet[k] === v);
        if (opts?.made) madeWinter = opts.made;
        Object.assign(liveSet, want);
        placedHoar = null;
        if (!sameRun) ok = await setLive(which, hour);
      } else if (!(run.cond.id === id && run.kase.id === findCondition(manifest, id)?.kase.id)) {
        ok = await setCondition(id, hour);
      }
      step = clampStep(hour);
      $<HTMLInputElement>("scrub").value = String(Math.floor(step));
      playing = false;
      slab = null;
      resetTest();
      return ok;
    },
    setHour: (h: number) => {
      step = clampStep(h);
      $<HTMLInputElement>("scrub").value = String(Math.floor(step));
      slab = null;
      resetTest();
    },
    hour: () => step,
    hours: () => lastStep() + 1,
    made: (id?: string) => {
      // the winter running, or (once the made-up winters are loaded) another by its id
      if (!madeIdx || (!id && (!run || run.kase.id !== "live-made"))) return null;
      const w = madeIdx.idx.winters.find((x) => x.id === (id ?? runMade ?? madeWinter));
      if (!w) return null;
      return { id: w.id, name: w.name, week: w.week ?? null, parts: w.parts.map((p) => ({ ...p, ...madeIdx!.idx.spells.find((x) => x.id === p.spell)! })) };
    },
    param: (name: string) => {
      // the running live case's setting by column.PARAMS name (NaN for a baked case)
      const lc = run?.kase.id.startsWith("live-") ? lives.get(liveFile(liveCase)) : undefined;
      const i = lc?.meta.param_names[name];
      return lc && i !== undefined ? lc.meta.params[i] : NaN;
    },
    inset: (v) => (courseInset = v),
    highlight: (r) => (courseHighlight = r),
    labels: (on: boolean) => {
      showLabels = on;
      labels.show(on);
      lastLabelKey = "";
    },
    view: (m: number) => {
      view = m;
      legend();
    },
    layers: (h?: number) => layersAt(Math.floor(h ?? step)),
    weakest: (under: "own" | "person" = "own") => {
      const s = Math.floor(step);
      if (under === "person") {
        // the layer the model's skier index rates weakest: the one under the skier's slab
        if (!(run.at(s, "skier_min") < 90)) return -1;
        const d = run.at(s, "skier_slab_m");
        let top = 0;
        for (let i = 0; i < run.count(s); i++) {
          if (Math.abs(top - d) < 0.001) return i;
          top += run.layer(s, i).dz;
        }
        return -1;
      }
      const saved = test;
      test = null; // the model's own weakest, under its own weight
      const w = weakestLayer(s, null);
      test = saved;
      return w;
    },
    kindName: (kind: number, cause: number) => runName(manifest, kind, cause),
    rate: (h: number, opts?: { angle?: number; extra?: number; line?: number }) => {
      // the load test of its own on the GPU (the frame's tester keeps rating the hour on the screen into the buffer the
      // snow is drawn from), one hour at a time: each layer's index under its own weight, from the surface down. With
      // `angle`, the same layers on a slope that steep (Foehn's skier factor from bake_made.py's table)
      const p = rateChain.then(async () => {
        const s = Math.floor(clampStep(h));
        rater ??= new LoadTest(gpu, manifest.layers_max);
        if (raterRun !== run) {
          rater.setRun(run);
          raterRun = run;
        }
        let slope: { sin: number; cos: number; skf: number } | undefined;
        if (opts?.angle !== undefined) {
          const table = madeIdx?.idx.skier_factor_deg ?? [];
          const a = Math.max(0, Math.min(table.length - 1, Math.round(opts.angle)));
          slope = { sin: Math.sin((a * Math.PI) / 180), cos: Math.cos((a * Math.PI) / 180), skf: table[a] ?? run.cond.skier_factor };
        }
        const r = await rater.compute(s, opts?.extra ?? 0, opts?.line ?? SKIER_N_M, slope);
        return r.slice(0, run.count(s)).map((x) => ({ ...x, natural: x.natural0 }));
      });
      rateChain = p.catch(() => undefined);
      return p;
    },
    test: async (kind: TestKind, seconds?: number) => {
      // the research page's load test at the hour on the screen, its load grown over `seconds`
      if (test) resetTest();
      tLoad = seconds ?? T_LOAD;
      $<HTMLSelectElement>("load").value = kind;
      await runTest();
      return test ? { phase: test.phase, layer: test.layer, failDepth: test.failDepth, target: test.target, text: test.text } : null;
    },
    testState: () => {
      if (!test) return null;
      const s = Math.floor(step);
      const load = testLoad(performance.now() / 1000);
      // the frame's own ratings with the load as it stands, once they are for this hour
      const results = latestStep === s ? latest.slice(0, latestCount).map((x) => ({ rated: x.rated, natural: x.natural, top: x.top, dz: x.dz })) : [];
      return { kind: test.kind, phase: test.phase, shown: load.shown, target: test.target, layer: test.layer, failDepth: test.failDepth, results };
    },
    stopTest: () => {
      resetTest();
      tLoad = T_LOAD;
    },
    at: (h: number, name: string) => run.at(Math.floor(clampStep(h)), name),
    slopeDeg: () => (Math.asin(Math.min(1, run.cond.sin_slope)) * 180) / Math.PI,
    pose: () => coursePose,
    onFrame: (cb) => (courseFrame = cb),
  };
}

/** The course's own load test (courseEngine's rate), its run, and its queue. */
let rater: LoadTest | null = null;
let raterRun: Run | null = null;
let rateChain: Promise<unknown> = Promise.resolve();

// ---------------------------------------------------------------- the graphics card lost

/** The graphics card lost: a driver reset, the GPU process crashing, a phone taking a background tab's graphics card
 * back, or the device destroyed. Every GPU job stops (the frame loop, the load test, live runs, all of which would
 * fail from now on) and the page goes quiet; a message offers a reload that comes back to the same case, hour and
 * view. While the page is still loading, the loading screen says so instead, with its "Try again". */
function gpuLost(info: GPUDeviceLostInfo) {
  if (lostInfo) return;
  const wasPlaying = playing;
  lostInfo = info;
  playing = false;
  liveQueued = null;
  console.warn(`WebGPU: the graphics card was lost (${info.reason})${info.message ? `: ${info.message}` : ""}`);
  if (!run || document.body.classList.contains("loading")) {
    loader.fail("The graphics card was lost");
    return;
  }
  const url = hereUrl(wasPlaying);
  // the Case and View menus' words inside a sentence ("As it happened" to "as it happened"; "2 °C colder air" as it is;
  // none of them starts with a name)
  const option = (id: string) => ($<HTMLSelectElement>(id).selectedOptions[0]?.textContent ?? "").replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase());
  const live = run.kase.id.startsWith("live-");
  const kase = live ? `${run.kase.name.replace(/, your settings$/, "").replace(/^The /, "the ")} run live with your settings` : `${SITE_NAMES[family(run.kase)] ?? run.kase.name}, ${option("cond")}`;
  $("lost-where").textContent = `Reload to come back to ${kase}, ${localTime(manifest, run.cond, Math.floor(step))}, in the ${option("mode")} view.`;
  $("lost").hidden = false;
  const again = $<HTMLButtonElement>("lost-reload");
  again.addEventListener("click", () => location.replace(url));
  again.focus();
}

/** The page's address for what is on the screen: the case (a live run with its settings), the hour, the view, the
 * camera, the labels and the report card, so a reload comes back to it. Other parameters (`q`, `fps`, ...) stay. */
function hereUrl(play: boolean): string {
  const q = new URLSearchParams(location.search);
  for (const k of ["cond", "hour", "mode", "yaw", "pitch", "dist", "play", "test", "card", "labels", "air", "snowfall", "facets", "pack", "calm", "drift", "winter", "made", "hoar", "hoar_at", "aspect", "wind", "grow"]) q.delete(k);
  q.set("cond", shownId());
  if (run.kase.id.startsWith("live-")) {
    const which = run.kase.id.slice(5) as LiveCase;
    if (liveSet.t_offset !== 0) q.set("air", String(liveSet.t_offset));
    if (liveSet.precip_scale !== 1) q.set("snowfall", String(liveSet.precip_scale));
    if (!liveSet.facets) q.set("facets", "0");
    if (!liveSet.wind_pack) q.set("pack", "0");
    if (liveSet.new_wind_max <= 0) q.set("calm", "1");
    if (which === "crown" && liveSet.drift_share > 0) q.set("drift", String(liveSet.drift_share));
    if (which === "paradise") q.set("winter", String(liveWinter));
    if (which === "made") q.set("made", madeWinter);
    if (liveSet.aspect_deg >= 0 && which !== "paradise") q.set("aspect", String(liveSet.aspect_deg));
    if (liveSet.wind_load > 0 && which !== "paradise") q.set("wind", "1");
    if (liveSet.hoar > 0) q.set("grow", "1");
    if (placedHoar) {
      q.set("hoar", String(placedHoar.mm));
      q.set("hoar_at", placedHoar.at);
    }
  }
  q.set("hour", String(Math.floor(step)));
  q.set("mode", String(view));
  q.set("yaw", String(Math.round(cam.yaw * 10) / 10));
  q.set("pitch", String(Math.round(cam.pitch * 10) / 10));
  q.set("dist", String(Math.round(cam.dist * 100) / 100));
  if (play) q.set("play", "1");
  if (!showLabels) q.set("labels", "0");
  if ($("card").classList.contains("on")) q.set("card", "1");
  return `${location.pathname}?${q}`;
}

/** A live run's settings from the address, as hereUrl writes them (each left out stays as the study runs it). */
function liveFromAddress() {
  const num = (k: string, lo: number, hi: number, set: (v: number) => void) => {
    const v = Number(params.get(k));
    if (params.has(k) && Number.isFinite(v)) set(Math.max(lo, Math.min(hi, v)));
  };
  num("air", -4, 4, (v) => (liveSet.t_offset = v));
  num("snowfall", 0.25, 3, (v) => (liveSet.precip_scale = v));
  num("drift", 0, 1, (v) => (liveSet.drift_share = v));
  num("winter", 2006, 2024, (v) => (liveWinter = Math.round(v)));
  if (params.get("made")) madeWinter = params.get("made")!;
  if (params.get("facets") === "0") liveSet.facets = 0;
  if (params.get("pack") === "0") liveSet.wind_pack = 0;
  if (params.get("calm") === "1") liveSet.new_wind_max = 0;
  // the teaching rules: &aspect=<deg from north>, &wind=1, &grow=1
  if (params.has("aspect")) {
    const a = Number(params.get("aspect"));
    if (ASPECTS.some(([v]) => v === a)) liveSet.aspect_deg = a;
  }
  if (params.get("wind") === "1") liveSet.wind_load = 1;
  if (params.get("grow") === "1") {
    liveSet.hoar = 1;
    liveSet.hoar_gain = HOAR_GAIN;
  }
  // surface hoar placed by hand: &hoar=<mm of crystal size>&hoar_at=<UTC, e.g. 2007-12-14T12:00>
  const mm = Number(params.get("hoar"));
  const at = params.get("hoar_at") ?? "";
  if (params.has("hoar") && Number.isFinite(mm) && mm > 0 && /^\d{4}-\d\d-\d\dT\d\d(:\d\d)?$/.test(at)) {
    placedHoar = { mm: Math.min(mm, 30), at: at.length === 13 ? `${at}:00` : at };
  }
}

/** The readout's line while Mount Rainier and the land round it are still coming after the first view. */
function mountainLine(): string {
  if (!terrain || terrain.mountain) return "";
  if (mountainError) return `<span class="k">Mount Rainier and the land round it couldn't load (${mountainError}).</span>`;
  const p = loader.progress("land");
  if (!p.started) return "";
  if (p.done) return `<span class="k">Putting in Mount Rainier and the land round it…</span>`;
  const f = p.total > 0 ? Math.min(1, p.got / p.total) : 0;
  return `<span class="k">Still coming:</span> Mount Rainier and the land round it, ${p.total > 0 ? `${mb(p.got)} of ${mb(p.total)}` : mb(p.got)} MB`
    + `${p.left >= 0 ? ` · about ${sec(p.left)} s` : ""}<i class="mini"><b style="width:${(f * 100).toFixed(1)}%"></b></i>`;
}

start().catch((e) => {
  if (lostInfo) return; // the graphics card was lost while loading: the loading screen says so
  console.error(e);
  const msg = e instanceof Error ? e.message : String(e);
  loader.fail(msg);
  $("result").textContent = `Something went wrong: ${msg}`;
});
