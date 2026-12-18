// The realistic view: the column of snow, cut with plumb sides as a real one is, standing in a pit dug into the slope's
// snowpack; the snow round the pit and the ground out to NEAR_R as a mesh; and everything beyond, Mount Rainier and
// the land round it, traced pixel by pixel through the terrain's surfaces (10 m round the site, 20 m over the
// mountain, 180 m beyond), at a lower resolution into its own target. Lit by the sun and the sky of sky.wgsl,
// in linear light, tone-mapped at the end (fsTone).
//
// Scene axes: x across the slope, y up, z the way the slope faces (horizontal), in metres from the ground under the
// column's centre. The slope's own frame: u = x, s = z, and w the height normal to the slope; the layers lie along
// w, and depth below the snow's surface is H - w, H the block's height. A point (u, s, w) is (u, (w - s sin) / cos, s).

struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  sunViewProj: mat4x4f,
  eye: vec4f,      // xyz; w: tan of half the vertical field of view
  sun: vec4f,      // xyz: towards the sun; w: the pit's ramp, its length down the slope (m)
  nvec: vec4f,     // xyz: out of the slope; w: sin of the slope
  site: vec4f,     // x: the ground under the column (m above the sea); y: the snow over it, vertical (m); z: the pit's half-width (m); w: cos of the slope
  a: vec4f,        // x: hour; y: the sliding slab's hour; z: view (0 snow, 1 kinds, 2 strength margin); w: seconds
  b: vec4f,        // x: block height; y: the sliding slab's block height; z: depth of the plane that gave (-1 none); w: layers_max
  c: vec4f,        // x: layers now; y: layers in the slab's hour; z: snowfall (kg/m2 an hour); w: rain
  wind: vec4f,     // xyz: the wind (m/s); w: 1 to colour the margin by the skier index
  camR: vec4f,     // w: how far the pit's uphill wall stands behind the block's centre (m)
  camU: vec4f,     // w: how far downhill the pit's floor runs before its ramp (m)
  weather: vec4f,  // x: cloud cover; y: the snowfall's or rain's fog (1/m); z: cloud base, w: cloud top (m above the column's ground)
  look: vec4f,     // x: snowline (m above the sea); y: the surface layer's kind (-1 no snow); z: base (0 ground, 1 old firn); w: snow on the trees 0..1
  g0: vec4f,       // the 10 m grid's column at a scene point: g0.x + g0.y x + g0.z z
  g1: vec4f,       // its row: g1.x + g1.y x + g1.z z
  near: vec4f,     // the near square's first column and row on the 10 m grid, its cells across; w: the base layer's height (m): the pit's floor
  far: vec4f,      // the far grid's west and north edges (m from the 10 m grid's corner), its cell (m), cells across
  q: vec4f,        // x: steps for the far trace; y: rays for the sky seen from the pit; z: 1 for the sun's shadows on far land; w: radians a pixel
  treeViewProj: mat4x4f, // the sun's view of the trees round the site, for their shadows
  hl: vec4f,       // x, y: the top and bottom (m below the surface) of the layers outlined, the pointer's; z: 1 to outline them
  ext: vec4f,      // x: how much of Mount Rainier and the land beyond shows, 0 (not come yet: stand-ins) to 1;
                   // y: how far the crack along the plane that gave has run from its start (m; -1: the whole plane);
                   // z: where along the slope it started (m from the block's centre, + downhill); w: 1 when it runs through the pit's walls
  crk: vec4f,      // the slab a spreading crack releases round the pit: x its crown along the slope (m from the block's centre,
                   // - uphill; 0: none); y its half-width across the slope (m); z 1 to draw the cracks on the snow's surface;
                   // w 1 while the slab and the snow round its crown and flanks are drawn as boxes (the surface gives way to them)
  rec: vec4f,      // x: hours into the record of the layers drawn (a layer's age counts up to it, so this less its age is
                   // when it was laid); y: the same for the sliding slab's layers; z: how many layers are drawn above the
                   // step's own top layer (snow coming in as the record plays from one step to the next), which the load
                   // test didn't rate: its results are the step's own layers'
};

struct Light {
  sun: vec4f,       // the sun's light on a surface facing it, after the cloud; w: the share that gets through
  sky: vec4f,       // the sky's light on a surface facing up; w: the exposure
  clearSun: vec4f,  // the sun's light in clear air; w: the sky's brightness against a clear sky's
  fog: vec4f,       // the light of the overcast and the fog (radiance); w: 0 by day to 1 by night
  wb: vec4f,        // the white balance the tone pass applies
};

@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> lay: array<f32>;
@group(0) @binding(2) var<storage, read> res: array<f32>;
@group(0) @binding(3) var<storage, read> LT: Light;
@group(0) @binding(4) var skyLut: texture_2d<f32>;
@group(0) @binding(5) var linSamp: sampler;
@group(0) @binding(6) var nearG: texture_2d<f32>;   // the ground, 10 m, round the site
@group(0) @binding(7) var nearS: texture_2d<f32>;   // the ground and the forest's crowns, 10 m
@group(0) @binding(8) var nearM: texture_2d<f32>;   // its pyramid of maxima over cells
@group(0) @binding(9) var ovS: texture_2d<f32>;     // the ground and the crowns, 20 m, the whole mountain
@group(0) @binding(10) var ovM: texture_2d<f32>;
@group(0) @binding(11) var farS: texture_2d<f32>;   // 180 m beyond
@group(0) @binding(12) var farM: texture_2d<f32>;
@group(0) @binding(13) var land: texture_2d<f32>;   // r: canopy cover; g: tree height / 50 m (the overview grid)

@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var shadowSamp: sampler_comparison;
@group(1) @binding(2) var backTex: texture_2d<f32>;
@group(1) @binding(3) var treeShadowMap: texture_depth_2d;

const PI: f32 = 3.14159265;
const BETA_R = vec3f(5.8e-6, 13.5e-6, 33.1e-6);
const BETA_M: f32 = 12e-6;
const H_R: f32 = 8000.0;
const H_M: f32 = 1200.0;
const RE: f32 = 6371000.0;
const NEAR_R: f32 = 400.0;    // the near mesh's half-width (m); the far trace starts where a ray leaves it
const PLANE_R0: f32 = 30.0;   // within this the ground is the slope's own plane...
const PLANE_R1: f32 = 140.0;  // ...blending into the 10 m surface by this
const SNOW_R0: f32 = 300.0;   // the site's snow lies on the ground out to here...
const SNOW_R1: f32 = 1500.0;  // ...and is gone from the shape by this

// ---------------------------------------------------------------- noise

fn hash2(p: vec2f) -> f32 {
  var q = fract(p * vec2f(0.1031, 0.1030));
  q += dot(q, q.yx + 33.33);
  return fract((q.x + q.y) * q.x);
}

fn hash3(p: vec3f) -> f32 {
  let q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  let r = q + dot(q, q.yxz + 33.33);
  return fract((r.x + r.y) * r.z);
}

fn pcg2(v0: vec2u) -> vec2u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> vec2u(16u));
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> vec2u(16u));
  return v;
}

fn grad2(i: vec2f) -> vec2f {
  let h = pcg2(vec2u(vec2i(i) + vec2i(65536)));
  return vec2f(h & vec2u(0xffffu)) / 32767.5 - 1.0;
}

// gradient noise with its derivatives (value, d/dx, d/dy)
fn noised(p: vec2f) -> vec3f {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let ga = grad2(i);
  let gb = grad2(i + vec2f(1.0, 0.0));
  let gc = grad2(i + vec2f(0.0, 1.0));
  let gd = grad2(i + vec2f(1.0, 1.0));
  let va = dot(ga, f);
  let vb = dot(gb, f - vec2f(1.0, 0.0));
  let vc = dot(gc, f - vec2f(0.0, 1.0));
  let vd = dot(gd, f - vec2f(1.0, 1.0));
  let v = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd);
  let d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * (va - vb - vc + vd) + vec2f(vb, vc) - va);
  return vec3f(v, d);
}

// relief of wavelength `base` (m) and height `amp` (m) with finer octaves, as (height, gradient); octaves smaller than
// a few pixels (`px` m) are left out so the surface doesn't shimmer
fn relief(p: vec2f, px: f32, base: f32, amp: f32, octaves: i32) -> vec3f {
  var g = vec2f(0.0);
  var v = 0.0;
  var w = base;
  var a = amp;
  for (var o = 0; o < octaves; o++) {
    let fade = smoothstep(2.5 * px, 6.0 * px, w);
    if (fade <= 0.0) { break; }
    let nd = noised(p / w + vec2f(f32(o) * 17.3, f32(o) * 9.1));
    v += nd.x * a * fade;
    g += nd.yz * (a / w) * fade;
    w *= 0.5;
    a *= 0.48;
  }
  return vec3f(v, g);
}

fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash3(i), hash3(i + vec3f(1.0, 0.0, 0.0)), s.x), mix(hash3(i + vec3f(0.0, 1.0, 0.0)), hash3(i + vec3f(1.0, 1.0, 0.0)), s.x), s.y);
  let b = mix(mix(hash3(i + vec3f(0.0, 0.0, 1.0)), hash3(i + vec3f(1.0, 0.0, 1.0)), s.x), mix(hash3(i + vec3f(0.0, 1.0, 1.0)), hash3(i + vec3f(1.0, 1.0, 1.0)), s.x), s.y);
  return mix(a, b, s.z);
}

fn fbm2(p: vec2f, oct: i32) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var o = 0; o < oct; o++) {
    v += a * noised(q).x;
    q = q * 2.03 + vec2f(17.1, 5.3);
    a *= 0.5;
  }
  return v;
}

// ---------------------------------------------------------------- sky, air and light

fn lutUV(d: vec3f) -> vec2f {
  let s = normalize(F.sun.xz + vec2f(1e-6, 0.0));
  let h = d.xz;
  let hl = length(h);
  var c = 1.0;
  if (hl > 1e-5) { c = clamp(dot(h / hl, s), -1.0, 1.0); }
  let u = acos(c) / PI;
  let el = asin(clamp(d.y, -1.0, 1.0));
  let e = clamp(el / (PI * 0.5), -1.0, 1.0);
  let v = 0.5 + 0.5 * sign(e) * sqrt(abs(e));
  return vec2f(u, v);
}

// the clear sky's light from a direction, as the table has it, scaled as the record's sky is
fn skyClear(d: vec3f) -> vec3f {
  return textureSampleLevel(skyLut, linSamp, lutUV(vec3f(d.x, max(d.y, 0.0), d.z)), 0.0).rgb * LT.clearSun.w;
}

// the sky's light from a direction, for lighting: the clear sky turning into an even grey overcast under cloud
fn skyLight(d: vec3f) -> vec3f {
  let night = LT.fog.rgb * (0.7 + 0.6 * max(d.y, 0.0));
  var clear = skyClear(d);
  // in twilight, light scattered more than once (which the table leaves out) evens the glow out and blues it
  clear = mix(clear, vec3f(lum(clear)) * vec3f(0.82, 0.92, 1.12), clamp(LT.fog.w * 0.8, 0.0, 0.8));
  return mix(clear + night * LT.fog.w, LT.fog.rgb * (0.75 + 0.5 * max(d.y, 0.0)), F.weather.x);
}

fn opticalDepth(h1: f32, h2: f32, dist: f32, H: f32) -> f32 {
  let a = exp(-max(h1, -500.0) / H);
  let b = exp(-max(h2, -500.0) / H);
  let dh = h2 - h1;
  if (abs(dh) < 1.0) { return dist * a; }
  return dist * H * (a - b) / dh;
}

// the air between the eye and a point `t` m away in direction `d`: what gets through, and the light scattered in
fn aerial(col: vec3f, d: vec3f, t: f32) -> vec3f {
  let e = F.eye.y + F.site.x;
  let p = e + d.y * t;
  let odR = opticalDepth(e, p, t, H_R);
  let odM = opticalDepth(e, p, t, H_M);
  let T = exp(-(BETA_R * odR + vec3f(BETA_M * 1.1 * odM)));
  let horizon = mix(skyClear(normalize(vec3f(d.x, max(d.y, 0.02), d.z))), LT.fog.rgb, F.weather.x);
  var c = col * T + horizon * (1.0 - T);
  // falling snow or rain hides what is far
  let tf = exp(-F.weather.y * t);
  c = mix(LT.fog.rgb * 0.95, c, tf);
  return c;
}

// the cloud's cover at a point of the cloud layer (0 to 1): broken cloud drifts with the wind, overcast is even
fn cloudAt(xz: vec2f) -> f32 {
  let c = F.weather.x;
  if (c <= 0.01) { return 0.0; }
  let drift = F.wind.xz * F.a.w * 0.5;
  let n = fbm2((xz - drift) / 2600.0, 5) * 0.5 + 0.5;
  return smoothstep(1.0 - c - 0.12, 1.0 - c + 0.22, n + 0.12 * c);
}

// the cloud layer seen along a ray from the eye out to `tMax`: what gets through, and the cloud's own light
fn cloudThrough(d: vec3f, tMax: f32) -> vec4f {
  let base = F.weather.z;
  let top = F.weather.w;
  if (F.weather.x <= 0.01 || top <= base) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let y0 = F.eye.y;
  var t0 = 0.0;
  var t1 = tMax;
  if (abs(d.y) < 1e-4) {
    if (y0 < base || y0 > top) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  } else {
    let ta = (base - y0) / d.y;
    let tb = (top - y0) / d.y;
    t0 = max(min(ta, tb), 0.0);
    t1 = min(max(ta, tb), tMax);
  }
  if (t1 <= t0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  t1 = min(t1, t0 + 60000.0);
  // a few samples along the part of the ray in the layer
  var tau = 0.0;
  var lit = 0.0;
  let n = 6;
  let dt = (t1 - t0) / f32(n);
  let sunUp = max(F.sun.y, 0.03);
  for (var i = 0; i < n; i++) {
    let t = t0 + (f32(i) + 0.5) * dt;
    let p = F.eye.xyz + d * t;
    let cov = cloudAt(p.xz);
    let thick = (top - base) * (0.35 + 0.65 * cov);
    let h = (p.y - base) / max(top - base, 1.0);
    let dens = cov * smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.35 + 0.65 * cov, 1.0, h)) * 0.012;
    // how much of the sun reaches this point through the cloud above it towards the sun
    let toSun = max(top - p.y, 0.0) / sunUp;
    let covS = cloudAt(p.xz + F.sun.xz / sunUp * max(top - p.y, 0.0) * 0.5);
    let sunT = exp(-covS * 0.012 * toSun * 0.6);
    let a = exp(-tau);
    lit += a * (1.0 - exp(-dens * dt)) * (0.55 + 0.9 * sunT);
    tau += dens * dt;
    _ = thick;
  }
  let T = exp(-tau);
  // the cloud's light: the overcast's grey, brighter where the sun reaches into it; silver towards the sun
  let mu = dot(d, F.sun.xyz);
  let forward = 1.0 + 2.5 * pow(max(mu, 0.0), 8.0);
  let col = LT.fog.rgb * 1.1 * lit + LT.sun.rgb / PI * 0.22 * lit * forward * (1.0 - F.weather.x * 0.6);
  return vec4f(col, T);
}

fn aces(x: vec3f) -> vec3f {
  let a = x * (2.51 * x + 0.03);
  let b = x * (2.43 * x + 0.59) + 0.14;
  return clamp(a / b, vec3f(0.0), vec3f(1.0));
}

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

// ---------------------------------------------------------------- the pit's size

fn pitSide() -> f32 { return F.site.z; }    // its half-width across the slope
fn pitBack() -> f32 { return F.camR.w; }    // its uphill wall, behind the block
fn pitFront() -> f32 { return F.camU.w; }   // where its floor gives way to the ramp
fn pitEnd() -> f32 { return F.camU.w + F.sun.w; } // where the ramp meets the snow's surface

// ---------------------------------------------------------------- the land's shape

fn gridOf(xz: vec2f) -> vec2f {
  return vec2f(F.g0.x + F.g0.y * xz.x + F.g0.z * xz.y, F.g1.x + F.g1.y * xz.x + F.g1.z * xz.y);
}

// a bilinear lookup in an unfilterable texture of heights; q in texel units (texel i at q = i)
fn bilin(t: texture_2d<f32>, q: vec2f) -> f32 {
  let dim = vec2i(textureDimensions(t)) - 1;
  let fl = floor(q);
  let f = q - fl;
  let i0 = clamp(vec2i(fl), vec2i(0), dim);
  let i1 = clamp(vec2i(fl) + 1, vec2i(0), dim);
  let a = textureLoad(t, vec2i(i0.x, i0.y), 0).r;
  let b = textureLoad(t, vec2i(i1.x, i0.y), 0).r;
  let c = textureLoad(t, vec2i(i0.x, i1.y), 0).r;
  let d = textureLoad(t, vec2i(i1.x, i1.y), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// where a point of the 10 m grid falls in each surface's texels
fn qNear(g: vec2f) -> vec2f { return g - F.near.xy - 0.5; }
fn qOv(g: vec2f) -> vec2f { return g * 0.5 - 0.5; }
fn qFar(g: vec2f) -> vec2f { return (g * 10.0 - F.far.xy) / F.far.z - 0.5; }

fn inside(q: vec2f, dim: vec2f) -> f32 {
  return min(min(q.x, q.y), min(dim.x - 1.0 - q.x, dim.y - 1.0 - q.y));
}

// the ground alone (no trees), m above the sea, from the finest surface that holds the point
fn groundAt(g: vec2f) -> f32 {
  let qn = qNear(g);
  let inN = inside(qn, vec2f(F.near.z));
  if (inN > 0.0) { return bilin(nearG, qn); }
  let qo = qOv(g);
  if (inside(qo, vec2f(textureDimensions(ovS))) > 0.0) { return bilin(ovS, qo); }
  return bilin(farS, qFar(g));
}

fn canopyAt(g: vec2f) -> vec2f {
  let uv = (g * 0.5) / vec2f(textureDimensions(land));
  let lc = textureSampleLevel(land, linSamp, uv, 0.0);
  return lc.rg;
}

fn snowShape(r: f32) -> f32 {
  return F.site.y * (1.0 - smoothstep(SNOW_R0, SNOW_R1, r));
}

fn planeY(xz: vec2f) -> f32 {
  return -xz.y * F.nvec.w / F.site.w;
}

// the snow's or the ground's surface the near mesh is drawn on (m above the column's ground): the slope's own plane at
// the site, blending into the 10 m surface, with the site's snow on it
// the snow dug out of the pit, heaped beside it on the downhill side: lumpy, about as high as the pit is deep, to 1 m
fn spoil(xz: vec2f) -> f32 {
  let H = F.site.y;
  if (H < 0.05) { return 0.0; }
  let c = vec2f(-(pitSide() + 1.3 + 0.2 * H), pitFront() + 0.3 * F.sun.w);
  let d = (xz - c) / vec2f(1.0 + 0.2 * H, 1.4 + 0.3 * H);
  let r2 = dot(d, d);
  if (r2 > 4.0) { return 0.0; }
  let lumps = 0.75 + 0.35 * noised(xz * 1.7).x + 0.15 * noised(xz * 4.3 + 3.1).x;
  return min(1.0, 0.35 + 0.25 * H) * exp(-r2 * 1.6) * lumps * (1.0 - smoothstep(2.6, 4.0, r2));
}

fn nearSurface(xz: vec2f) -> f32 {
  let r = length(xz);
  let g = gridOf(xz);
  var h = groundAt(g) - F.site.x;
  let wp = 1.0 - smoothstep(PLANE_R0, PLANE_R1, r);
  h = mix(h, planeY(xz), wp);
  return h + snowShape(r) + spoil(xz) / F.site.w;
}

// ---------------------------------------------------------------- the far trace

// The first place a ray meets a surface held as a texture `hT` of heights, with `mT` the maxima over its cells (cell
// i between texels i and i + 1) and their pyramid, between tA and tB. The ray, in the texture's texel units: q0 + dq t
// across, y0 + dy t up (m above the sea, less the drop of the Earth's curve already allowed for in y0, dy).
// Returns the distance, or -1 for no meeting.
fn trace(hT: texture_2d<f32>, mT: texture_2d<f32>, q0: vec2f, dq: vec2f, y0: f32, dy: f32, curv: f32, tA: f32, tB: f32, extra: f32, maxIt: i32) -> f32 {
  let levels = i32(textureNumLevels(mT));
  var t = tA;
  var L = min(levels - 1, 5);
  let ql = length(dq);
  // the ray's height at t, counting the Earth's curve (the land falls away as r^2 / 2R): convex in t, lowest at tv
  let tv = select(1e30, -dy / (2.0 * curv), curv > 0.0);
  for (var it = 0; it < maxIt; it++) {
    if (t >= tB) { return -1.0; }
    let q = q0 + dq * t;
    let s = exp2(f32(L));
    let cell = floor(q / s);
    let lo = cell * s;
    let hi = lo + s;
    var tx = 1e30;
    if (abs(dq.x) > 1e-12) { tx = (select(lo.x, hi.x, dq.x > 0.0) - q0.x) / dq.x; }
    var ty = 1e30;
    if (abs(dq.y) > 1e-12) { ty = (select(lo.y, hi.y, dq.y > 0.0) - q0.y) / dq.y; }
    let tOut = min(min(tx, ty), tB);
    let mdim = vec2i(textureDimensions(mT, L)) - 1;
    let ci = clamp(vec2i(cell), vec2i(0), mdim);
    let hm = textureLoad(mT, ci, L).r + extra;
    let yA = y0 + (dy + curv * t) * t;
    let yB = y0 + (dy + curv * tOut) * tOut;
    let tm = clamp(tv, t, tOut);
    let yM = y0 + (dy + curv * tm) * tm;
    let nudge = max(t * 3e-6, 1e-3 * s / max(ql, 1e-9));
    if (min(min(yA, yB), yM) > hm) {
      t = tOut + nudge;
      L = min(L + 1, levels - 1);
    } else if (L == 0) {
      // the cell's own surface, bilinear: look for the ray going under it between t and tOut
      var ta = t;
      var fa = yA - (bilin(hT, q0 + dq * ta) + extra);
      if (fa <= 0.0) { return ta; }
      for (var k = 1; k <= 4; k++) {
        let tb = mix(t, tOut, f32(k) / 4.0);
        let fb = y0 + (dy + curv * tb) * tb - (bilin(hT, q0 + dq * tb) + extra);
        if (fb <= 0.0) {
          // narrow it down
          var lo2 = ta;
          var hi2 = tb;
          for (var b = 0; b < 6; b++) {
            let m = 0.5 * (lo2 + hi2);
            let fm = y0 + (dy + curv * m) * m - (bilin(hT, q0 + dq * m) + extra);
            if (fm <= 0.0) { hi2 = m; } else { lo2 = m; }
          }
          return hi2;
        }
        ta = tb;
        fa = fb;
      }
      t = tOut + nudge;
      L = min(1, levels - 1);
    } else {
      L = L - 1;
    }
  }
  return -2.0;
}

// where a ray's segment [tA, tB] lies within a grid's box of texels (q from 0 to dim - 1)
fn clipBox(q0: vec2f, dq: vec2f, dim: vec2f, tA: f32, tB: f32) -> vec2f {
  var a = tA;
  var b = tB;
  for (var k = 0; k < 2; k++) {
    let o = q0[k];
    let v = dq[k];
    let hi = dim[k] - 1.0;
    if (abs(v) < 1e-12) {
      if (o < 0.0 || o > hi) { return vec2f(1.0, 0.0); }
    } else {
      var t0 = (0.0 - o) / v;
      var t1 = (hi - o) / v;
      if (t0 > t1) { let tmp = t0; t0 = t1; t1 = tmp; }
      a = max(a, t0);
      b = min(b, t1);
    }
  }
  return vec2f(a, b);
}

struct FarHit { t: f32, grid: i32 };

// the far land along a ray from the eye: the near square of 10 m, then the mountain's 20 m, then the 180 m beyond
fn farTrace(d: vec3f, tStart: f32, tEnd: f32, extraNear: f32, maxIt: i32) -> FarHit {
  var out: FarHit;
  out.t = -1.0;
  out.grid = -1;
  let e = F.eye.xyz;
  let g0 = gridOf(e.xz);
  let gd = vec2f(F.g0.y * d.x + F.g0.z * d.z, F.g1.y * d.x + F.g1.z * d.z);
  // the Earth's curve: the land falls away as r^2 / 2R with r the distance across the ground
  let y0 = e.y + F.site.x;
  let hl = length(d.xz);
  let curv = hl * hl / (2.0 * RE);
  var tEndAll = tEnd;
  // 1. the near square (10 m)
  {
    let q0 = qNear(g0);
    let dim = vec2f(F.near.z);
    let span = clipBox(q0, gd, dim, tStart, tEndAll);
    if (span.x < span.y) {
      let t = trace(nearS, nearM, q0, gd, y0, d.y, curv, span.x, span.y, extraNear, maxIt);
      if (t >= 0.0) { out.t = t; out.grid = 0; return out; }
      if (t < -1.5) { out.t = -2.0; return out; }
    }
  }
  // until Mount Rainier and the land beyond have come, the trace stops at the near square
  if (F.ext.x <= 0.0) { return out; }
  // 2. the mountain (20 m), beyond the near square
  {
    let q0 = qOv(g0);
    let gdo = gd * 0.5;
    let dim = vec2f(textureDimensions(ovS));
    let nearSpan = clipBox(qNear(g0), gd, vec2f(F.near.z), 0.0, tEndAll);
    let fromT = max(tStart, select(tStart, nearSpan.y, nearSpan.x < nearSpan.y));
    let span = clipBox(q0, gdo, dim, fromT, tEndAll);
    if (span.x < span.y) {
      let t = trace(ovS, ovM, q0, gdo, y0, d.y, curv, span.x, span.y, 0.0, maxIt);
      if (t >= 0.0) { out.t = t; out.grid = 1; return out; }
      if (t < -1.5) { out.t = -2.0; return out; }
    }
  }
  // 3. the land beyond (180 m)
  {
    let q0 = qFar(g0);
    let gdf = gd * 10.0 / F.far.z;
    let dim = vec2f(F.far.w);
    let ovSpan = clipBox(qOv(g0), gd * 0.5, vec2f(textureDimensions(ovS)), 0.0, tEndAll);
    let fromT = max(tStart, select(tStart, ovSpan.y, ovSpan.x < ovSpan.y));
    let span = clipBox(q0, gdf, dim, fromT, tEndAll);
    if (span.x < span.y) {
      let t = trace(farS, farM, q0, gdf, y0, d.y, curv, span.x, span.y, 0.0, maxIt);
      if (t >= 0.0) { out.t = t; out.grid = 2; return out; }
      if (t < -1.5) { out.t = -2.0; return out; }
    }
  }
  return out;
}

// the far land's height (m above the sea, with crowns) and its normal at a scene point, from the surface the ray met
fn farSurface(xz: vec2f, grid: i32) -> vec4f {
  let g = gridOf(xz);
  var cell = 10.0;
  var h = 0.0;
  var hx = 0.0;
  var hz = 0.0;
  // the scene's x and z in the grid's texels
  if (grid == 0) {
    let q = qNear(g);
    let ex = vec2f(F.g0.y, F.g1.y);
    let ez = vec2f(F.g0.z, F.g1.z);
    h = bilin(nearS, q);
    hx = bilin(nearS, q + ex * cell) - bilin(nearS, q - ex * cell);
    hz = bilin(nearS, q + ez * cell) - bilin(nearS, q - ez * cell);
  } else if (grid == 1) {
    cell = 20.0;
    let q = qOv(g);
    let ex = vec2f(F.g0.y, F.g1.y) * 0.5;
    let ez = vec2f(F.g0.z, F.g1.z) * 0.5;
    h = bilin(ovS, q);
    hx = bilin(ovS, q + ex * cell) - bilin(ovS, q - ex * cell);
    hz = bilin(ovS, q + ez * cell) - bilin(ovS, q - ez * cell);
  } else {
    cell = F.far.z;
    let q = qFar(g);
    let k = 10.0 / F.far.z;
    let ex = vec2f(F.g0.y, F.g1.y) * k;
    let ez = vec2f(F.g0.z, F.g1.z) * k;
    h = bilin(farS, q);
    hx = bilin(farS, q + ex * cell) - bilin(farS, q - ex * cell);
    hz = bilin(farS, q + ez * cell) - bilin(farS, q - ez * cell);
  }
  let n = normalize(vec3f(-hx / (2.0 * cell), 1.0, -hz / (2.0 * cell)));
  return vec4f(n, h);
}

// ---------------------------------------------------------------- the land's cover and light

// snow, rock, forest and bare ground at a point of the land; returns the light leaving it
fn landColour(p: vec3f, nMacro: vec3f, hAbs: f32, px: f32, siteSnow: f32, shade: f32, near: bool) -> vec3f {
  let xz = p.xz;
  let g = gridOf(xz);
  let lc = canopyAt(g);
  let cover = lc.r;
  let treeH = lc.g * 50.0;
  let slope = degrees(acos(clamp(nMacro.y, -1.0, 1.0)));
  let big = noised(xz / 90.0).x;
  let snowHold = 1.0 - smoothstep(44.0, 58.0, slope + big * 9.0);
  let snowAlt = smoothstep(F.look.x - 120.0, F.look.x + 160.0, hAbs + big * 140.0);
  var snow = snowHold * snowAlt;
  // at the site the record says whether there is snow
  snow = mix(snow, siteSnow, 1.0 - smoothstep(PLANE_R0, PLANE_R1 * 1.5, length(xz)));
  var forest = smoothstep(0.15, 0.7, cover) * smoothstep(2.0, 9.0, treeH);
  if (near) { forest = 0.0; }
  // relief finer than the land's own: undulating snow, broken rock, tree crowns
  var rSnow = vec3f(0.0);
  var rRock = vec3f(0.0);
  var rTree = vec3f(0.0);
  if (snow * (1.0 - forest) > 0.0) { rSnow = relief(xz, px, 30.0, 1.1, 4); }
  if ((1.0 - snow) * (1.0 - forest) > 0.0) { rRock = relief(xz + vec2f(311.0, 97.0), px, 18.0, 2.6, 5); }
  if (forest > 0.0) { rTree = relief(xz + vec2f(57.0, 913.0), px, 9.0, 3.0, 3); }
  var gr = rSnow.yz * snow + rRock.yz * (1.0 - snow) * 0.9;
  gr = mix(gr, rTree.yz, forest);
  let n = normalize(nMacro - vec3f(gr.x, 0.0, gr.y) * nMacro.y);
  // colours in linear light
  let snowAlb = vec3f(0.86, 0.89, 0.93) * (0.97 + 0.03 * rSnow.x);
  let wts = pow(abs(nMacro), vec3f(3.0));
  let tone = 0.5 + 0.5 * noised(xz / 40.0 + vec2f(29.0, 401.0)).x;
  let rockAlb = mix(vec3f(0.085, 0.080, 0.074), vec3f(0.20, 0.18, 0.16), clamp(tone, 0.0, 1.0));
  // bare ground below the snow line: autumn meadow and soil
  let meadow = mix(vec3f(0.11, 0.095, 0.055), vec3f(0.075, 0.085, 0.045), 0.5 + 0.5 * big);
  let bare = mix(meadow, rockAlb, smoothstep(30.0, 45.0, slope + big * 8.0));
  let crown = clamp(0.5 + rTree.x * 0.35, 0.0, 1.0);
  let dust = F.look.w * (0.25 + 0.35 * smoothstep(1000.0, 1700.0, hAbs)) * smoothstep(0.35, 0.8, crown);
  let treeAlb = mix(vec3f(0.020, 0.032, 0.024), vec3f(0.62, 0.65, 0.68), dust);
  var alb = mix(bare, snowAlb, snow);
  alb = mix(alb, treeAlb, forest);
  _ = wts;
  // light
  let L = F.sun.xyz;
  let wrap = 0.08 * snow;
  let ndl = clamp((dot(n, L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  let sky = LT.sky.rgb * (0.62 + 0.38 * n.y);
  let groundLight = (LT.sun.rgb * max(L.y, 0.0) + LT.sky.rgb) * 0.6;
  let bounce = groundLight * (0.5 - 0.5 * n.y) * 0.5;
  var c = alb / PI * (LT.clearSun.rgb * ndl * shade + sky + bounce);
  // a soft sheen towards the sun on snow
  let V = normalize(F.eye.xyz - p);
  let Hh = normalize(L + V);
  let fres = 0.04 + 0.96 * pow(1.0 - max(dot(V, Hh), 0.0), 5.0);
  c += LT.clearSun.rgb * pow(max(dot(n, Hh), 0.0), 40.0) * fres * snow * (1.0 - forest) * shade * max(dot(n, L), 0.0) * 0.25;
  return c;
}

// the share of the clear sun on a point of land: cloud shadows (as the record has it at the site, the drifting layer's elsewhere)
fn cloudShade(p: vec3f) -> f32 {
  let up = max(F.sun.y, 0.03);
  let base = F.weather.z;
  let top = F.weather.w;
  let mid = 0.5 * (base + top);
  let k = max(mid - p.y, 0.0) / up;
  let c = cloudAt(p.xz + F.sun.xz * k);
  let layer = exp(-c * 0.012 * (top - base) * 0.6 / up);
  let r = length(p.xz);
  return mix(LT.sun.w, layer, smoothstep(250.0, 900.0, r)) * select(1.0, 0.0, LT.sun.w <= 0.0 && r < 250.0);
}

// ---------------------------------------------------------------- the far land and the sky (half resolution)

struct FullOut {
  @builtin(position) pos: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vsFull(@builtin(vertex_index) vi: u32) -> FullOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: FullOut;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.ndc = p[vi];
  return o;
}

fn rayDir(ndc: vec2f) -> vec3f {
  let far = F.invViewProj * vec4f(ndc, 1.0, 1.0);
  let near = F.invViewProj * vec4f(ndc, 0.0, 1.0);
  return normalize(far.xyz / far.w - near.xyz / near.w);
}

fn starField(d: vec3f) -> vec3f {
  // a fixed sky of stars, brighter ones rarer
  let p = d * 420.0;
  let i = floor(p);
  let h = hash3(i);
  if (h < 0.985) { return vec3f(0.0); }
  let c = i + 0.5 + (vec3f(hash3(i + 7.1), hash3(i + 3.7), hash3(i + 1.3)) - 0.5) * 0.6;
  let r = length(p - c);
  let b = pow((h - 0.985) / 0.015, 6.0) * 2.5 + 0.08;
  return vec3f(0.85, 0.9, 1.0) * b * exp(-r * r * 30.0) * 0.004;
}

fn skyView(d: vec3f) -> vec3f {
  var col = skyClear(d) + LT.fog.rgb * LT.fog.w * (0.6 + 0.4 * max(d.y, 0.0));
  // the sun's disc
  let L = F.sun.xyz;
  let cd = dot(d, L);
  col += LT.clearSun.rgb * 900.0 * smoothstep(0.99996, 0.99999, cd);
  // the stars, where the night is clear
  col += starField(d) * LT.fog.w * (1.0 - F.weather.x) * smoothstep(0.0, 0.1, d.y);
  // the cloud layer
  let cl = cloudThrough(d, 200000.0);
  col = col * cl.a + cl.rgb;
  // under thick overcast and in falling snow the sky is the cloud's grey
  col = mix(col, LT.fog.rgb, smoothstep(0.85, 1.0, F.weather.x));
  col = mix(LT.fog.rgb * 0.95, col, exp(-F.weather.y * 4000.0));
  return col;
}

@fragment
fn fsBack(i: FullOut) -> @location(0) vec4f {
  let d = rayDir(i.ndc);
  let e = F.eye.xyz;
  // the far trace starts where the ray leaves the near mesh's square
  var tStart = 0.0;
  {
    var b = 1e30;
    if (abs(d.x) > 1e-9) { b = min(b, (sign(d.x) * NEAR_R - e.x) / d.x); }
    if (abs(d.z) > 1e-9) { b = min(b, (sign(d.z) * NEAR_R - e.z) / d.z); }
    tStart = max(b, 0.0);
  }
  // a ray climbing past the highest land meets nothing
  let topY = 4500.0 - F.site.x;
  var tEnd = 160000.0;
  if (d.y > 1e-5) { tEnd = min(tEnd, (topY - e.y) / d.y); }
  var col = vec3f(0.0);
  var hit = FarHit(-1.0, -1);
  if (tEnd > tStart) {
    hit = farTrace(d, tStart, tEnd, F.site.y, i32(F.q.x));
  }
  if (hit.t > 0.0) {
    let p = e + d * hit.t;
    let s = farSurface(p.xz, hit.grid);
    let px = hit.t * F.q.w * 2.0;
    var shade = cloudShade(p);
    // the land's own shadow towards the sun
    if (F.q.z > 0.5 && shade > 0.01 && F.sun.y > -0.02 && F.ext.x > 0.0) {
      let L = F.sun.xyz;
      let g0 = gridOf(p.xz);
      let gd = vec2f(F.g0.y * L.x + F.g0.z * L.z, F.g1.y * L.x + F.g1.z * L.z) * 0.5;
      let q0 = qOv(g0);
      let span = clipBox(q0, gd, vec2f(textureDimensions(ovS)), 0.0, 25000.0);
      if (span.x < span.y) {
        let t = trace(ovS, ovM, q0, gd, s.w + 3.0 + 0.002 * hit.t, L.y, 0.0, max(span.x, 25.0), span.y, 0.0, 48);
        if (t > 0.0) { shade *= 1.0 - F.ext.x; }
      }
    }
    let r = length(p.xz);
    let siteSnow = select(0.0, 1.0, F.look.y >= 0.0);
    col = landColour(p, s.xyz, s.w, px, siteSnow, shade, false);
    let cl = cloudThrough(d, hit.t);
    col = col * cl.a + cl.rgb;
    col = aerial(col, d, hit.t);
    _ = r;
  } else if (hit.t < -1.5) {
    // the trace ran out of steps grazing the land: call it land seen through haze
    col = aerial(LT.sky.rgb * 0.05, d, 30000.0);
  } else {
    col = skyView(d);
  }
  // until the mountain and the land beyond have come, the distance is haze below the horizon and sky above it; when
  // they come they fade in through it
  if (F.ext.x < 1.0 && hit.grid != 0) {
    let haze = mix(aerial(LT.sky.rgb * 0.05, d, 30000.0), skyView(d), smoothstep(-0.035, 0.015, d.y));
    col = mix(haze, col, F.ext.x);
  }
  return vec4f(col, 1.0);
}

// ---------------------------------------------------------------- the near ground

struct NearOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) skirt: f32,
};

const NG: u32 = 384u;

fn warp(u: f32) -> f32 {
  let a = abs(u);
  return sign(u) * NEAR_R * (0.03 * a + 0.97 * a * a * a);
}

@vertex
fn vsNear(@builtin(vertex_index) vi: u32) -> NearOut {
  let quad = vi / 6u;
  let k = vi % 6u;
  var st = array<vec2u, 6>(vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u), vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u));
  let ij = vec2u(quad % NG, quad / NG) + st[k];
  // the outermost ring of vertices hangs down as a skirt, so no gap shows against the far land
  let edge = ij.x == 0u || ij.y == 0u || ij.x == NG || ij.y == NG;
  let ijc = clamp(ij, vec2u(1u), vec2u(NG - 1u));
  let u = vec2f(ijc) / f32(NG) * 2.0 - 1.0;
  let xz = vec2f(warp(u.x), warp(u.y));
  var y = nearSurface(xz);
  if (edge) { y -= 80.0; }
  var o: NearOut;
  let w = vec3f(xz.x, y, xz.y);
  o.pos = F.viewProj * vec4f(w, 1.0);
  o.world = w;
  o.skirt = select(0.0, 1.0, edge);
  return o;
}

// ---------------------------------------------------------------- the snow

fn LL(hour: u32, i: u32, k: u32) -> f32 {
  let lmax = u32(F.b.w);
  return lay[(hour * lmax + i) * 6u + k];
}

struct At {
  li: u32,
  dTop: f32,  // how far below the layer's top the point is
  dBot: f32,  // how far above its bottom
};

// a buried layer of surface hoar is drawn at least this thick, over its neighbours: buried layers of crystals a few
// millimetres across are 8 to 20 mm thick where they are measured (Jamieson and Schweizer 2000), while the model's
// density makes them a millimetre or two (web/snowblock/README.md, "Teaching rules")
const HOAR_DRAW: f32 = 0.008;

fn layerAt(hour: u32, nl: u32, depth: f32) -> At {
  var top = 0.0;
  var o: At;
  for (var i = 0u; i < nl; i++) {
    let dz = LL(hour, i, 0u);
    if (i > 0u && dz < HOAR_DRAW && u32(round(LL(hour, i, 5u))) % 8u == 7u) {
      let c = top + 0.5 * dz;
      if (abs(depth - c) < 0.5 * HOAR_DRAW) {
        o.li = i;
        o.dTop = depth - (c - 0.5 * HOAR_DRAW);
        o.dBot = c + 0.5 * HOAR_DRAW - depth;
        return o;
      }
    }
    top += dz;
    if (top > depth + HOAR_DRAW) {
      break;
    }
  }
  top = 0.0;
  for (var i = 0u; i < nl; i++) {
    let dz = LL(hour, i, 0u);
    if (depth < top + dz || i + 1u == nl) {
      o.li = i;
      o.dTop = depth - top;
      o.dBot = top + dz - depth;
      return o;
    }
    top += dz;
  }
  o.li = 0u;
  o.dTop = 1.0;
  o.dBot = 1.0;
  return o;
}

struct Snow {
  alb: vec3f,
  hard: f32,    // 0 soft to 1 hard: a brushed wall's hard layers stand out
  grain: f32,   // grain size (m)
  glint: f32,   // how much its grains sparkle in the sun
  gloss: f32,   // a wet or icy sheen
  kind: u32,
  tilt: f32,    // how far its glinting facets lean from the surface (rad): surface hoar's plates stand up and catch a low sun
  facets: f32,  // the share of its grains with a facet that can catch the sun (surface hoar: nearly all, being plates)
  flash: f32,   // how wide a facet's flash is (1: a grain's; surface hoar's larger plates show a little wider)
};

fn snowOf(hour: u32, li: u32) -> Snow {
  let dz = max(LL(hour, li, 0u), 1e-6);
  let ice = LL(hour, li, 1u);
  let liq = LL(hour, li, 2u);
  let code = u32(round(LL(hour, li, 5u)));
  let kind = code % 8u;
  let rho = (ice + liq) / dz;
  let wet = clamp(liq / dz / 30.0, 0.0, 1.0);
  let dens = clamp((rho - 100.0) / 400.0, 0.0, 1.0);
  var s: Snow;
  s.kind = kind;
  s.gloss = 0.0;
  s.tilt = 0.55;
  s.facets = 0.22;
  s.flash = 1.0;
  switch kind {
    case 0u: { s.alb = vec3f(0.97, 0.975, 0.985); s.hard = 0.08 + 0.2 * dens; s.grain = 0.0004; s.glint = 1.0; }
    case 1u: { s.alb = vec3f(0.915, 0.93, 0.955); s.hard = 0.3 + 0.5 * dens; s.grain = 0.0005; s.glint = 0.35; }
    case 2u: { s.alb = vec3f(0.86, 0.885, 0.925); s.hard = 0.55 + 0.4 * dens; s.grain = 0.0003; s.glint = 0.2; s.gloss = 0.15; }
    case 3u: { s.alb = vec3f(0.84, 0.835, 0.83); s.hard = 0.12 + 0.25 * dens; s.grain = 0.0022; s.glint = 1.3; }
    case 4u: { s.alb = vec3f(0.78, 0.81, 0.85); s.hard = 0.35 + 0.45 * dens; s.grain = 0.0015; s.glint = 0.6; s.gloss = 0.3; }
    case 5u: { s.alb = vec3f(0.62, 0.70, 0.80); s.hard = 1.0; s.grain = 0.001; s.glint = 0.5; s.gloss = 0.8; }
    // surface hoar: large, loose, striated plates (a few mm), the softest thing in the wall (the brush scoops it out),
    // flashing where a plate meets the sun
    case 7u: { s.alb = vec3f(0.95, 0.96, 0.98); s.hard = 0.02 + 0.08 * dens; s.grain = 0.004; s.glint = 2.2; s.tilt = 1.1; s.facets = 0.9; s.flash = 3.0; }
    default: {
      if (F.look.z > 0.5) {
        // old firn of the glacier: dense, blue-grey, with the dust of past summers
        s.alb = vec3f(0.66, 0.74, 0.82);
        s.hard = 0.95;
        s.grain = 0.002;
        s.glint = 0.3;
        s.gloss = 0.2;
      } else {
        // frozen ground: soil, stones and last summer's grass
        s.alb = vec3f(0.085, 0.07, 0.055);
        s.hard = 1.0;
        s.grain = 0.004;
        s.glint = 0.0;
      }
    }
  }
  if (kind < 6u || kind == 7u) {
    // denser snow is a little greyer; wet snow greyer still and glistening
    s.alb *= 1.0 - 0.06 * dens;
    s.alb = mix(s.alb, s.alb * vec3f(0.86, 0.9, 0.93), wet);
    s.gloss = max(s.gloss, 0.6 * wet);
  }
  return s;
}

fn kindColour(kind: u32) -> vec3f {
  switch kind {
    case 0u: { return vec3f(0.659, 0.827, 0.941); }
    case 1u: { return vec3f(0.357, 0.608, 0.835); }
    case 2u: { return vec3f(0.122, 0.306, 0.612); }
    case 3u: { return vec3f(0.878, 0.482, 0.224); }
    case 4u: { return vec3f(0.498, 0.788, 0.498); }
    case 5u: { return vec3f(0.10, 0.10, 0.10); }
    case 7u: { return vec3f(0.753, 0.224, 0.604); } // surface hoar: labels.ts's #c0399a
    default: { return vec3f(0.60, 0.58, 0.55); }
  }
}

fn marginColour(v: f32) -> vec3f {
  let red = vec3f(0.86, 0.12, 0.10);
  let orange = vec3f(0.97, 0.52, 0.12);
  let yellow = vec3f(0.98, 0.86, 0.25);
  let green = vec3f(0.45, 0.80, 0.42);
  let teal = vec3f(0.30, 0.66, 0.78);
  if (v <= 1.0) { return red; }
  if (v < 1.5) { return mix(orange, yellow, (v - 1.0) / 0.5); }
  if (v < 2.5) { return mix(yellow, green, (v - 1.5) / 1.0); }
  return mix(green, teal, clamp((v - 2.5) / 3.0, 0.0, 1.0));
}

// the slope's frame of a scene point
fn wOf(p: vec3f) -> f32 { return dot(p, F.nvec.xyz); }

// the sun's share at a point of the pit and the block, from their own shadow map (sixteen taps a texel apart)
fn localShadow(p: vec3f, n: vec3f) -> f32 {
  let q = F.sunViewProj * vec4f(p + n * 0.004, 1.0);
  let uv = q.xy * vec2f(0.5, -0.5) + vec2f(0.5);
  if (min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) <= 0.0 || q.z > 1.0) { return 1.0; }
  let ts = 1.0 / vec2f(textureDimensions(shadowMap));
  var s = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1u)) - 0.5;
    s += textureSampleCompareLevel(shadowMap, shadowSamp, uv + o * ts * 1.5, q.z - 0.0008);
  }
  return s / 4.0;
}

// the trees' shadow at a point near the site (nine taps a texel apart); 1 beyond the map
fn treeShadow(p: vec3f) -> f32 {
  let q = F.treeViewProj * vec4f(p, 1.0);
  let uv = q.xy * vec2f(0.5, -0.5) + vec2f(0.5);
  if (min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) <= 0.0 || q.z > 1.0) { return 1.0; }
  let ts = 1.0 / vec2f(textureDimensions(treeShadowMap));
  var s = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1u)) - 0.5;
    s += textureSampleCompareLevel(treeShadowMap, shadowSamp, uv + o * ts * 1.5, q.z - 0.0015);
  }
  return s / 4.0;
}

// A ray from a point in the pit: how much of it leaves through the pit's mouth (and so sees the sky)? Each ray stands for
// a cone `cone` radians wide, so its sight of the mouth's edge and of the block fades in smoothly, without bands. The pit:
// plumb walls across at x = +-pitSide and uphill at z = -pitBack, open downhill over the ramp; the mouth at w = H; the
// block: |x|, |z| < 0.5, w to Hb.
fn escapes(p: vec3f, d: vec3f, H: f32, Hb: f32, cone: f32) -> f32 {
  let N = F.nvec.xyz;
  let wp = dot(p, N);
  let dw = dot(d, N);
  if (dw <= 1e-4) { return 0.0; }
  let tMouth = max((H - wp) / dw, 0.0);
  let m = p + d * tMouth;
  // how far inside the mouth the ray comes out, as an angle seen from the point
  let inside = min(min(pitSide() - abs(m.x), m.z + pitBack()), pitEnd() - m.z);
  let vis = smoothstep(-cone, cone, inside / max(tMouth, 0.05));
  if (vis <= 0.0) { return 0.0; }
  // the block, as two boxes a cone's width larger and smaller at its distance
  let dc = max(length(p.xz), 0.3);
  var blocked = 0.0;
  for (var g = 0; g < 2; g++) {
    let grow = select(-1.0, 1.0, g == 0) * cone * dc * 0.7;
    let half = 0.5 + grow;
    var a = 0.0;
    var b = tMouth;
    var miss = half <= 0.0;
    for (var k = 0; k < 2; k++) {
      let o = select(p.x, p.z, k == 1);
      let v = select(d.x, d.z, k == 1);
      if (abs(v) < 1e-7) {
        if (abs(o) > half) { miss = true; }
      } else {
        var t0 = (-half - o) / v;
        var t1 = (half - o) / v;
        if (t0 > t1) { let tmp = t0; t0 = t1; t1 = tmp; }
        a = max(a, t0);
        b = min(b, t1);
      }
    }
    var t0 = (0.0 - wp) / dw;
    var t1 = (Hb + grow - wp) / dw;
    if (t0 > t1) { let tmp = t0; t0 = t1; t1 = tmp; }
    a = max(a, t0);
    b = min(b, t1);
    if (!miss && a < b && b > 0.001) { blocked += 0.5; }
  }
  return vis * (1.0 - blocked);
}

// the sky's and the pit's light reaching a point of the pit or the block with normal n: rays over the half of the sky
// it faces, each seeing the sky through the pit's mouth or the snow of the walls (lit by what comes in, and bluer)
fn pitLight(p: vec3f, n: vec3f, H: f32, Hb: f32) -> vec3f {
  let nr = i32(F.q.y);
  let t1 = normalize(select(cross(n, vec3f(0.0, 1.0, 0.0)), cross(n, vec3f(1.0, 0.0, 0.0)), abs(n.y) > 0.9));
  let t2 = cross(n, t1);
  // the light the pit's snow gives back: the sky's and the sun's light coming in, turned blue by the snow it passed
  let inPit = LT.sky.rgb * 0.42 + LT.sun.rgb * max(F.sun.y, 0.0) * 0.22;
  let wallLight = inPit * 0.9 / PI * vec3f(0.95, 0.975, 1.0);
  var e = vec3f(0.0);
  for (var i = 0; i < nr; i++) {
    // cosine-weighted directions on a fixed spiral
    let fi = (f32(i) + 0.5) / f32(nr);
    let r = sqrt(fi);
    let a = f32(i) * 2.39996323;
    let dl = vec3f(r * cos(a), r * sin(a), sqrt(max(1.0 - fi, 0.0)));
    let d = normalize(t1 * dl.x + t2 * dl.y + n * dl.z);
    let v = escapes(p, d, H, Hb, 1.6 / sqrt(f32(nr)));
    e += skyLight(d) * v + wallLight * (1.0 - v);
  }
  return e * (PI / f32(nr));
}

// grains glinting in the sun: a grid of grains on the surface, each with a facet tilted at random; a few catch the sun
fn glints(sp: vec2f, n: vec3f, t1: vec3f, t2: vec3f, V: vec3f, L: vec3f, grain: f32, px: f32, tiltMax: f32, facets: f32, flash: f32) -> f32 {
  let g = max(grain, 1e-4);
  if (g < px * 0.35) { return 0.0; }
  let c = floor(sp / g);
  let h = pcg2(vec2u(vec2i(c) + vec2i(1 << 20)));
  let r1 = f32(h.x & 0xffffu) / 65535.0;
  let r2 = f32(h.x >> 16u) / 65535.0;
  let r3 = f32(h.y & 0xffffu) / 65535.0;
  if (r3 > facets) { return 0.0; }
  let ang = r1 * 2.0 * PI;
  let tilt = r2 * tiltMax;
  let m = normalize(n + (t1 * cos(ang) + t2 * sin(ang)) * tilt);
  let Hh = normalize(L + V);
  let d = dot(m, Hh);
  // the facet shows as a point within its grain
  let f = fract(sp / g) - 0.5;
  let spot = exp(-dot(f, f) * 40.0 / flash); // a plate flashes over more of its grain than a grain's facet does
  return smoothstep(1.0 - 0.0025 * flash, 1.0 - 0.0005 * flash, d) * spot * smoothstep(0.35, 1.0, g / max(px, 1e-5));
}

struct BoxOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) local: vec3f,              // u, s, w of the point in the block before any slide
  @location(2) normal: vec3f,
  @location(3) @interpolate(flat) mat: u32,
  @location(4) @interpolate(flat) faceAxis: u32,
  @location(5) @interpolate(flat) wTop: f32,  // the box's top before the cut's unevenness (the pit: the snow's surface)
};

// (u, s, w) to the scene
fn slopePoint(u: f32, s: f32, w: f32) -> vec3f {
  return vec3f(u, (w - s * F.nvec.w) / F.site.w, s);
}

struct BoxIn {
  @location(0) us: vec4f,    // u0, u1, s0, s1 (s across the ground, horizontal)
  @location(1) wm: vec4f,    // w0, w1, slide down the slope (m), material
  @location(2) drop: f32,    // drop back into the slope (m)
};

const NB: u32 = 20u; // each face of a snow box is NB x NB squares

// how a snow box's surface departs from a flat cut at (u, s, w): small unevenness on its faces, and edges and corners
// crumbled in. A field over the box's own coordinates, so a vertex shared by two faces moves the same either way.
fn boxShift(q: vec3f, lo: vec3f, hi: vec3f, mat: u32) -> vec3f {
  let dLo = q - lo;
  let dHi = hi - q;
  // near each face: 1 on it, 0 a few centimetres in
  let r = 0.03;
  let wLo = 1.0 - smoothstep(vec3f(0.0), vec3f(r), dLo);
  let wHi = 1.0 - smoothstep(vec3f(0.0), vec3f(r), dHi);
  // the snow's unevenness: a few millimetres (more on the soft new snow of a load)
  let amp = select(0.0018, 0.005, mat == 3u);
  let nz = (vnoise3(q * 14.0) - 0.5) * 2.0 * amp + (vnoise3(q * 41.0 + 3.0) - 0.5) * amp * 0.6;
  // edges: where two faces are near, the snow has crumbled in by up to 1.5 cm
  let near2 = wLo + wHi;
  let e = clamp((near2.x + near2.y + near2.z) - 1.0, 0.0, 1.5);
  let crumble = e * (0.004 + 0.012 * vnoise3(q * 33.0 + 11.0));
  let outward = wHi - wLo;
  return outward * (nz - crumble);
}

fn boxPoint(a: f32, c: f32, face: u32, b: BoxIn, fine: bool) -> BoxOut {
  let axis = face / 2u;
  let side = f32(face % 2u);
  var p = vec3f(0.0);
  var nl = vec3f(0.0);
  if (axis == 0u) {
    p = vec3f(side, a, c);
    nl = vec3f(side * 2.0 - 1.0, 0.0, 0.0);
  } else if (axis == 1u) {
    p = vec3f(c, side, a);
    nl = vec3f(0.0, side * 2.0 - 1.0, 0.0);
  } else {
    p = vec3f(a, c, side);
    nl = vec3f(0.0, 0.0, side * 2.0 - 1.0);
  }
  let lo = vec3f(b.us.x, b.us.z, b.wm.x);
  let hi = vec3f(b.us.y, b.us.w, b.wm.y);
  var q = mix(lo, hi, p);
  let mat = u32(b.wm.w + 0.5);
  if (fine) { q += boxShift(q, lo, hi, mat); }
  let slide = b.wm.z * F.site.w;
  let world = slopePoint(q.x, q.y + slide, q.z - b.drop);
  var o: BoxOut;
  o.pos = F.viewProj * vec4f(world, 1.0);
  o.world = world;
  o.local = q;
  // plumb sides; the top and the bottom lie along the slope
  o.normal = select(select(vec3f(nl.x, 0.0, 0.0), vec3f(0.0, 0.0, nl.y), axis == 1u), F.nvec.xyz * nl.z, axis == 2u);
  o.mat = mat;
  o.faceAxis = axis;
  o.wTop = hi.z;
  return o;
}

fn boxCorner(vi: u32, b: BoxIn) -> BoxOut {
  var st = array<vec2f, 6>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let k = vi % 6u;
  return boxPoint(st[k].x, st[k].y, vi / 6u, b, false);
}

fn boxFine(vi: u32, b: BoxIn) -> BoxOut {
  var st = array<vec2f, 6>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let per = NB * NB * 6u;
  let face = vi / per;
  let r = vi % per;
  let quad = r / 6u;
  let k = r % 6u;
  let ij = vec2f(f32(quad % NB), f32(quad / NB)) + st[k];
  return boxPoint(ij.x / f32(NB), ij.y / f32(NB), face, b, true);
}

@vertex
fn vsBox(@builtin(vertex_index) vi: u32, b: BoxIn) -> BoxOut {
  return boxCorner(vi, b);
}

@vertex
fn vsBoxFine(@builtin(vertex_index) vi: u32, b: BoxIn) -> BoxOut {
  return boxFine(vi, b);
}

@vertex
fn vsBoxShadow(@builtin(vertex_index) vi: u32, b: BoxIn) -> @builtin(position) vec4f {
  let o = boxCorner(vi, b);
  return F.sunViewProj * vec4f(o.world, 1.0);
}

@vertex
fn vsBoxFineShadow(@builtin(vertex_index) vi: u32, b: BoxIn) -> @builtin(position) vec4f {
  let o = boxFine(vi, b);
  return F.sunViewProj * vec4f(o.world, 1.0);
}

// the pit, as one is dug on a slope: a floor on the ground (the top of the base layer), walls uphill and to either side,
// and open downhill, where a ramp climbs back to the snow's surface. Faces point into the pit.
fn rampFloor(s: f32) -> f32 {
  let b = F.near.w;
  return b + (F.b.x - b) * clamp((s - pitFront()) / max(F.sun.w, 0.1), 0.0, 1.0);
}

const NP: u32 = 40u;

fn pitPoint(face: u32, a: f32, c: f32) -> BoxOut {
  let P = pitSide();
  let B = pitBack();
  let Fr = pitFront();
  let H = F.b.x;
  let bse = F.near.w;
  let R = pitEnd();
  var q = vec3f(0.0);
  var n = vec3f(0.0);
  var axis = 0u;
  if (face == 0u) {
    q = vec3f(mix(-P, P, a), mix(-B, Fr, c), bse);
    n = F.nvec.xyz;
    axis = 2u;
  } else if (face == 1u) {
    let s = mix(Fr, R, c);
    q = vec3f(mix(-P, P, a), s, rampFloor(s));
    let along = normalize(slopePoint(0.0, R, H) - slopePoint(0.0, Fr, bse));
    n = normalize(cross(along, vec3f(1.0, 0.0, 0.0)));
    if (dot(n, F.nvec.xyz) < 0.0) { n = -n; }
    axis = 3u;
  } else if (face == 2u) {
    q = vec3f(mix(-P - 0.06, P + 0.06, a), -B, mix(bse - 0.06, H, c));
    n = vec3f(0.0, 0.0, 1.0);
    axis = 1u;
  } else {
    let sgn = select(-1.0, 1.0, face == 4u);
    let s = mix(-B - 0.06, R, a);
    q = vec3f(sgn * P, s, mix(rampFloor(s) - 0.06, H, c));
    n = vec3f(-sgn, 0.0, 0.0);
  }
  if (face >= 2u) {
    // the shovel's work: back into the snow by 0.5 to 2.5 cm, broad and fine
    let k = vnoise3(q * 2.6) * 0.016 + vnoise3(q * 9.0 + 5.0) * 0.006 + 0.004;
    if (face == 2u) { q.y -= k; } else { q.x -= n.x * k; }
  }
  let world = slopePoint(q.x, q.y, q.z);
  var o: BoxOut;
  o.pos = F.viewProj * vec4f(world, 1.0);
  o.world = world;
  o.local = q;
  o.normal = n;
  o.mat = 10u;
  o.faceAxis = axis;
  o.wTop = H;
  return o;
}

fn pitCorner(vi: u32) -> BoxOut {
  var st = array<vec2f, 6>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let per = NP * NP * 6u;
  let face = vi / per;
  let r = vi % per;
  let quad = r / 6u;
  let k = r % 6u;
  let ij = vec2f(f32(quad % NP), f32(quad / NP)) + st[k];
  return pitPoint(face, ij.x / f32(NP), ij.y / f32(NP));
}

@vertex
fn vsPit(@builtin(vertex_index) vi: u32) -> BoxOut {
  return pitCorner(vi);
}

@vertex
fn vsPitShadow(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  // the walls only (faces 2 to 4)
  let o = pitCorner(vi + 2u * NP * NP * 6u);
  return F.sunViewProj * vec4f(o.world, 1.0);
}

// boot prints from digging the pit: trails of left and right prints along paths round its rim, softened by fresh snow.
// `along` and `off`: where a point is along a path (m) and how far to its side; returns (depth, d/d along, d/d off).
fn trail(along: f32, off: f32, seed: f32) -> vec3f {
  let stride = 0.36;
  let i0 = floor(along / stride);
  var h = 0.0;
  var g = vec2f(0.0);
  for (var k = -1; k <= 1; k++) {
    let i = i0 + f32(k);
    let r1 = hash2(vec2f(i, seed));
    let r2 = hash2(vec2f(i + 17.0, seed));
    if (r1 < 0.12) { continue; }
    let side = select(-1.0, 1.0, (i32(i) & 1) == 0);
    let c = vec2f((i + 0.5) * stride + (r2 - 0.5) * 0.08, side * 0.11 + (r1 - 0.5) * 0.05);
    let ang = (r2 - 0.5) * 0.5;
    let ax = vec2f(cos(ang), sin(ang));
    let q = vec2f(along, off) - c;
    let lq = vec2f(dot(q, ax) / 0.15, dot(q, vec2f(-ax.y, ax.x)) / 0.055);
    let rr = dot(lq, lq);
    if (rr >= 1.6) { continue; }
    let depth = 0.022 + 0.012 * r1;
    // a dent with a little raised rim of pushed snow round it
    let x = sqrt(rr);
    let prof = select(-depth * (1.0 - rr) * (1.0 - rr), depth * 0.12 * sin((x - 1.0) / 0.6 * 3.14159), rr >= 1.0);
    let dprof = select(4.0 * depth * (1.0 - rr), depth * 0.12 * cos((x - 1.0) / 0.6 * 3.14159) * 3.14159 / 0.6 / max(2.0 * x, 1e-3), rr >= 1.0);
    h += prof;
    let gl = vec2f(lq.x / 0.15, lq.y / 0.055) * dprof;
    g += ax * gl.x + vec2f(-ax.y, ax.x) * gl.y;
  }
  return vec3f(h, g);
}

fn prints(p: vec2f) -> vec3f {
  let P = pitSide();
  let B = pitBack();
  let R = pitEnd();
  var h = 0.0;
  var g = vec2f(0.0);
  // two paths, 0.55 m and 1.25 m outside the rim, round the uphill end and down both sides
  for (var k = 0; k < 2; k++) {
    let o = select(1.25, 0.55, k == 0);
    let Q = P + o;
    var along = 0.0;
    var off = 0.0;
    var ta = vec2f(0.0);
    var tn = vec2f(0.0);
    if (p.y < -B && abs(p.x) < Q) {
      along = p.x;
      off = -B - o - p.y;
      ta = vec2f(1.0, 0.0);
      tn = vec2f(0.0, -1.0);
    } else {
      let sgn = select(-1.0, 1.0, p.x > 0.0);
      along = p.y;
      off = sgn * (abs(p.x) - Q);
      ta = vec2f(0.0, 1.0);
      tn = vec2f(sgn, 0.0);
      if (p.y > R + 1.0) { continue; }
    }
    if (abs(off) > 0.35) { continue; }
    let tr = trail(along, off, f32(k) * 31.0 + select(0.0, 7.0, p.x > 0.0));
    h += tr.x;
    g += ta * tr.y + tn * tr.z;
  }
  return vec3f(h, g);
}

// the snow's surface, on the block's top and the slope round the pit: its look from the layer at the surface
fn surfaceSnow(kind: f32) -> Snow {
  var s: Snow;
  s.kind = u32(max(kind, 0.0));
  s.gloss = 0.0;
  s.hard = 0.0;
  s.tilt = 0.55;
  s.facets = 0.22;
  s.flash = 1.0;
  switch s.kind {
    case 0u: { s.alb = vec3f(0.975, 0.98, 0.99); s.grain = 0.0005; s.glint = 1.4; }
    case 1u: { s.alb = vec3f(0.94, 0.95, 0.97); s.grain = 0.0006; s.glint = 0.6; }
    case 2u: { s.alb = vec3f(0.92, 0.935, 0.96); s.grain = 0.0004; s.glint = 0.35; s.gloss = 0.12; }
    case 3u: { s.alb = vec3f(0.93, 0.94, 0.955); s.grain = 0.0018; s.glint = 1.6; }
    case 4u: { s.alb = vec3f(0.80, 0.84, 0.88); s.grain = 0.0015; s.glint = 0.5; s.gloss = 0.5; }
    case 5u: { s.alb = vec3f(0.86, 0.90, 0.94); s.grain = 0.001; s.glint = 0.8; s.gloss = 0.7; }
    // surface hoar on the surface: feathery plates up to several mm standing on the snow, glittering in a low morning sun
    case 7u: { s.alb = vec3f(0.975, 0.98, 0.99); s.grain = 0.005; s.glint = 3.2; s.tilt = 1.3; s.facets = 0.95; s.flash = 4.0; }
    default: { s.alb = vec3f(0.94, 0.95, 0.97); s.grain = 0.0006; s.glint = 0.5; }
  }
  return s;
}

// light leaving a snow surface: the sun (with its shadow), the sky (`sky`, already worked out for the point), the
// glints of its grains and a sheen
fn shadeSnow(s: Snow, p: vec3f, n: vec3f, sky: vec3f, sh: f32, sp: vec2f, t1: vec3f, t2: vec3f, px: f32) -> vec3f {
  let L = F.sun.xyz;
  let V = normalize(F.eye.xyz - p);
  // snow's light goes into it and out again round about: a soft wrap round the edge of the lit side
  let wrap = 0.18;
  let ndl = clamp((dot(n, L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  var c = s.alb / PI * (LT.sun.rgb * ndl * sh + sky);
  let lit = sh * max(dot(n, L), 0.0);
  if (lit > 0.0) {
    let g = glints(sp, n, t1, t2, V, L, s.grain, px, s.tilt, s.facets, s.flash);
    c += LT.sun.rgb * g * s.glint * 1.6 * lit;
    let Hh = normalize(L + V);
    let fres = 0.03 + 0.97 * pow(1.0 - max(dot(V, Hh), 0.0), 5.0);
    c += LT.sun.rgb * (pow(max(dot(n, Hh), 0.0), 18.0 + 120.0 * s.gloss) * (0.04 + 0.6 * s.gloss) * fres) * lit;
  }
  // the sky's sheen on icy or wet snow
  if (s.gloss > 0.0) {
    let R = reflect(-V, n);
    let fres = 0.02 + 0.98 * pow(1.0 - max(dot(V, n), 0.0), 5.0);
    c += skyLight(R) * fres * s.gloss * 0.12;
  }
  return c;
}

struct MainOut {
  @location(0) colour: vec4f,
};

fn crackHash(x: f32) -> f32 {
  return fract(sin(x * 127.1) * 43758.5453);
}

// cracks across the snow's surface from a load test's spreading crack: shooting cracks out from where it started (a
// person's weight, or a collapse), and the crown and flanks of the slab it releases, drawn as far as the crack has run
// (F.ext.y; -1: all of them), as dark hairlines. A multiplier on the surface's colour.
fn crackMark(p: vec3f, px: f32) -> f32 {
  if (F.crk.z < 0.5) {
    return 1.0;
  }
  let o = vec2f(0.0, F.ext.z);
  let q = vec2f(p.x, p.z);
  let reach = select(1e6, F.ext.y, F.ext.y >= 0.0);
  if (length(q - o) > reach) {
    return 1.0;
  }
  let lw = max(0.006, px * 0.9);
  var m = 1e6;
  // shooting cracks: seven, out from where it started, each wandering a little
  for (var k = 0u; k < 7u; k++) {
    let a = 6.2831853 * (f32(k) + 0.35 * crackHash(f32(k) + 1.7)) / 7.0;
    let dir = vec2f(sin(a), cos(a));
    let along = dot(q - o, dir);
    let len = 3.0 + 6.0 * crackHash(f32(k) * 3.1 + 0.2);
    if (along <= 0.0 || along > len) {
      continue;
    }
    let wob = 0.12 * sin(along * 2.3 + f32(k) * 1.9) + 0.05 * sin(along * 7.1 + f32(k));
    m = min(m, abs(dot(q - o, vec2f(dir.y, -dir.x)) - wob));
  }
  // the crown across the slope and the flanks down it, when the crack releases a slab
  if (F.crk.x < 0.0) {
    let c = F.crk.x;
    let hw = F.crk.y;
    if (abs(q.x) < hw) {
      m = min(m, abs(q.y - c - 0.05 * sin(q.x * 1.7)));
    }
    if (q.y > c && q.y < -pitBack()) {
      m = min(m, abs(abs(q.x) - hw - 0.05 * sin(q.y * 1.9)));
    }
  }
  return mix(0.28, 1.0, smoothstep(lw * 0.5, lw * 1.5, m));
}

@fragment
fn fsNear(i: NearOut) -> MainOut {
  let p = i.world;
  let dx = dpdx(p);
  let dy = dpdy(p);
  // the pit's mouth and its ramp are a hole in the snow
  if (abs(p.x) < pitSide() && p.z > -pitBack() && p.z < pitEnd()) { discard; }
  // a slab released round the pit by a load test's crack: it, and the snow round its crown and flanks, are boxes
  if (F.crk.w > 0.5 && abs(p.x) < F.crk.y + 0.5 && p.z > F.crk.x - 0.5 && p.z < -pitBack()) { discard; }
  var n = normalize(cross(dy, dx));
  if (n.y < 0.0) { n = -n; }
  let r = length(p.xz);
  let dist = length(p - F.eye.xyz);
  let px = dist * F.q.w;
  let snowHere = F.look.y >= 0.0;
  var col = vec3f(0.0);
  if (r < PLANE_R1 && snowHere) {
    // the snow round the pit: the slope's plane with drifts, ripples and the surface layer's own look
    let N = F.nvec.xyz;
    let t1 = vec3f(1.0, 0.0, 0.0);
    let t2 = normalize(cross(t1, N));
    let sp = vec2f(p.x, dot(p, t2));
    let wind = F.look.y > 1.5 && F.look.y < 2.5;
    let und = relief(sp, px, 5.0, 0.09, 5);
    var gr = und.yz;
    if (wind) {
      // ripples and small sastrugi across the wind
      let wd = normalize(F.wind.xz + vec2f(1e-4, 0.0));
      let a = dot(p.xz, wd);
      let rip = noised(vec2f(a * 2.2, dot(p.xz, vec2f(-wd.y, wd.x)) * 0.35));
      gr += vec2f(wd.x, wd.y) * rip.y * 0.02;
    }
    let fine = relief(sp + vec2f(13.0, 7.0), px, 0.4, 0.006, 3);
    gr += fine.yz;
    // prints round the pit's rim (falling snow softens them)
    let bp = prints(p.xz);
    let fresh = 1.0 - 0.7 * smoothstep(0.1, 1.0, F.c.z);
    let walkable = 1.0 - smoothstep(0.55, 0.75, F.nvec.w);
    gr += vec2f(bp.y, bp.z * F.site.w) * 0.5 * fresh * walkable * smoothstep(0.3, 1.2, 0.02 / max(px, 1e-5));
    let nn = normalize(N - t1 * gr.x - t2 * gr.y);
    let s = surfaceSnow(F.look.y);
    let sh = localShadow(p, nn) * treeShadow(p);
    let sky = LT.sky.rgb * (0.62 + 0.38 * nn.y);
    col = shadeSnow(s, p, nn, sky, sh, sp, t1, t2, px);
    // blend into the far land's look where the plane gives way to the 10 m surface
    let wl = smoothstep(PLANE_R0, PLANE_R1, r);
    if (wl > 0.0) {
      let lcol = landColour(p, n, p.y + F.site.x, px, 1.0, cloudShade(p), true);
      col = mix(col, lcol, wl);
    }
  } else {
    col = landColour(p, n, p.y + F.site.x, px, select(0.0, 1.0, snowHere), cloudShade(p), true);
  }
  col *= crackMark(p, px);
  col = aerial(col, normalize(p - F.eye.xyz), dist);
  var o: MainOut;
  o.colour = vec4f(col, 1.0);
  return o;
}

// the snow of the block, the pit's walls and floor, and what is put on the block
@fragment
fn fsBox(i: BoxOut) -> MainOut {
  let N = F.nvec.xyz;
  var n = normalize(i.normal);
  let p = i.world;
  let dist = length(p - F.eye.xyz);
  let px = dist * F.q.w;
  var o: MainOut;
  let H = F.b.x;
  let view = u32(F.a.z);
  if (i.mat == 3u) {
    // the load: a stack of steel plates 2.5 cm thick, dull galvanised, the gaps between them dark on the sides
    let L = F.sun.xyz;
    let V = normalize(F.eye.xyz - p);
    let sh = localShadow(p, n) * treeShadow(p);
    let k = fract(max(i.local.z - i.wTop + 0.5, 0.0) / 0.025);
    let gap = smoothstep(0.0, 0.1, k) * (1.0 - smoothstep(0.9, 1.0, k));
    var alb = vec3f(0.30, 0.31, 0.33) * (0.88 + 0.24 * vnoise3(p * 23.0));
    if (i.faceAxis != 2u) { alb *= mix(0.3, 1.0, gap); }
    let ndl = max(dot(n, L), 0.0);
    let Hh = normalize(L + V);
    let fres = 0.56 + 0.44 * pow(1.0 - max(dot(V, Hh), 0.0), 5.0);
    var c = alb / PI * (LT.sun.rgb * ndl * sh + LT.sky.rgb * (0.62 + 0.38 * n.y)) * 0.5;
    c += LT.sun.rgb * pow(max(dot(n, Hh), 0.0), 50.0) * fres * 0.35 * sh * ndl;
    c += skyLight(reflect(-V, n)) * fres * alb * 0.9;
    o.colour = vec4f(aerial(c, normalize(p - F.eye.xyz), dist), 1.0);
    return o;
  }
  if (i.mat == 4u) {
    // a ski: red plastic with a gloss
    let L = F.sun.xyz;
    let V = normalize(F.eye.xyz - p);
    let sh = localShadow(p, n);
    let alb = vec3f(0.55, 0.04, 0.03);
    var c = alb / PI * (LT.sun.rgb * max(dot(n, L), 0.0) * sh + LT.sky.rgb * (0.62 + 0.38 * n.y));
    let Hh = normalize(L + V);
    c += LT.sun.rgb * pow(max(dot(n, Hh), 0.0), 120.0) * 0.6 * sh;
    let R = reflect(-V, n);
    c += skyLight(R) * (0.04 + 0.96 * pow(1.0 - max(dot(V, n), 0.0), 5.0)) * 0.6;
    o.colour = vec4f(c, 1.0);
    return o;
  }
  if (i.mat == 7u) {
    // the snow stake: white, a black mark every 10 cm and a red one every metre
    let L = F.sun.xyz;
    let sh = localShadow(p, n);
    let m = i.local.z;
    let f10 = fract(m * 10.0 + 0.5);
    let f100 = fract(m + 0.5);
    var alb = vec3f(0.80, 0.80, 0.78);
    if (abs(f10 - 0.5) > 0.42) { alb = vec3f(0.03, 0.03, 0.03); }
    if (abs(f100 - 0.5) > 0.485) { alb = vec3f(0.6, 0.03, 0.02); }
    var c = alb / PI * (LT.sun.rgb * max(dot(n, L), 0.0) * sh + LT.sky.rgb * (0.62 + 0.38 * n.y));
    c = max(c, alb * 0.03 / max(LT.sky.w, 1e-3) * LT.fog.w);
    o.colour = vec4f(aerial(c, normalize(p - F.eye.xyz), dist), 1.0);
    return o;
  }
  if (i.mat == 5u || i.mat == 6u) {
    // flagging tape round the block: orange at the measured depth, red at the reported slab's
    var alb = vec3f(1.0, 0.30, 0.02);
    if (i.mat == 6u) { alb = vec3f(0.85, 0.03, 0.03); }
    let L = F.sun.xyz;
    let sh = localShadow(p, n);
    var c = alb / PI * (LT.sun.rgb * max(dot(n, L), 0.0) * sh + LT.sky.rgb * 0.8 + LT.fog.rgb * 2.0);
    // it holds its colour by night, as a lamp would show it
    c = max(c, alb * 0.04 / max(LT.sky.w, 1e-3) * LT.fog.w);
    o.colour = vec4f(c, 1.0);
    return o;
  }
  // snow: material 0 the block at this hour, 1 the slab sliding off (from its own hour), 10 the pit's walls and floor,
  // 12 the slope round the pit where a spreading crack released its slab (the same layers, lit as open snow)
  var hour = u32(F.a.x);
  var nl = u32(F.c.x);
  var height = H;
  var recH = F.rec.x;
  if (i.mat == 1u) {
    hour = u32(F.a.y);
    nl = u32(F.c.y);
    height = F.b.y;
    recH = F.rec.y;
  }
  let w = i.local.z;
  // a top face reads its layer at its own height, not where the cut's unevenness has moved it
  let topFace = i.faceAxis == 2u && dot(normalize(i.normal), N) > 0.5 && i.mat != 10u;
  let depth = select(max(height - w, 0.0), max(height - i.wTop, 0.0), topFace);
  let at = layerAt(hour, nl, depth);
  let snow = snowOf(hour, at.li);
  let isTop = i.faceAxis == 2u && dot(n, N) > 0.5;
  let isSurface = isTop && abs(w - height) < 0.01;
  let isFloor = i.mat == 10u && i.faceAxis == 2u;
  let isRamp = i.mat == 10u && i.faceAxis == 3u;
  // the face's own axes: t1 along the face across, t2 along the face up (towards the snow's surface)
  var t1 = vec3f(0.0, 1.0, 0.0);
  if (i.faceAxis == 0u) { t1 = vec3f(0.0, 0.0, 1.0); }
  if (i.faceAxis >= 1u) { t1 = vec3f(1.0, 0.0, 0.0); }
  var t2 = normalize(cross(n, t1));
  if (dot(t2, N) < 0.0 && i.faceAxis != 2u) { t2 = -t2; }
  let sp = vec2f(dot(p, t1), dot(p, t2));
  var s = snow;
  if (isSurface && i.mat != 10u && F.look.y >= 0.0) {
    s = surfaceSnow(F.look.y);
  }
  if (isFloor) {
    s = snowOf(hour, max(nl, 1u) - 1u);
    if (F.look.y >= 0.0 && s.kind == 6u && F.look.z < 0.5) {
      // crumbs from cutting the walls and the block: clumps of a few centimetres, more near them
      let toWall = min(pitSide() - abs(i.local.x), i.local.y + pitBack());
      let toBlock = max(abs(i.local.x), abs(i.local.y)) - 0.5;
      let near = max(1.0 - smoothstep(0.0, 0.35, toWall), 1.0 - smoothstep(0.0, 0.25, toBlock));
      let cl = vnoise3(vec3f(sp * 18.0, 7.0)) * 0.65 + vnoise3(vec3f(sp * 45.0, 2.0)) * 0.35;
      let crumb = smoothstep(0.80, 0.84, cl) * near;
      s.alb = mix(s.alb, vec3f(0.88, 0.9, 0.93), crumb);
      s.glint = crumb * 0.6;
      s.grain = mix(s.grain, 0.0008, crumb);
    }
  }
  // the cut faces: brushed, so hard layers stand proud and soft ones are scooped out; the saw's and the shovel's marks
  if (!isTop && !isFloor && !isRamp && s.kind != 6u) {
    let e = 0.004;
    let k = smoothstep(0.6, 2.5, e / max(px, 1e-5));
    if (k > 0.0) {
      let rh = (s.hard - 0.5) * 0.007;
      var ru = rh;
      var rd = rh;
      if (at.li > 0u) { ru = (snowOf(hour, at.li - 1u).hard - 0.5) * 0.007; }
      if (at.li + 1u < nl) { rd = (snowOf(hour, at.li + 1u).hard - 0.5) * 0.007; }
      // d(relief)/d(depth): smooth steps half way to each neighbour over e either side of each boundary
      var dr = 0.0;
      if (at.dTop < e) { let x = at.dTop; dr += -(ru - rh) * 0.5 * 6.0 * x * (e - x) / (e * e * e) * -1.0; }
      if (at.dBot < e) { let x = at.dBot; dr += (rd - rh) * 0.5 * 6.0 * x * (e - x) / (e * e * e) * -1.0; }
      let Nt = N - dot(N, n) * n;
      n = normalize(n + dr * Nt * k);
    }
    // grain-scale roughness: coarse for facets and wet grains, fine for the rest
    let gs = max(s.grain, 0.0003) * 2.5;
    if (gs > px * 0.7) {
      let gn = vec2f(vnoise3(vec3f(sp / gs, 1.7)), vnoise3(vec3f(sp / gs, 9.3))) - 0.5;
      n = normalize(n + (t1 * gn.x + t2 * gn.y) * (0.25 + 0.35 * s.glint) * smoothstep(0.7, 2.0, gs / max(px, 1e-5)));
    }
    if (i.mat == 10u) {
      // the shovel's marks on the pit's walls: broad scoops and their ridges
      let sv = relief(sp * vec2f(1.0, 0.55) + vec2f(3.0, 1.0), px, 0.3, 0.005, 3);
      let sc = noised(vec2f(sp.x * 3.1, sp.y * 1.3) + vec2f(11.0, 4.0));
      n = normalize(n - (t1 * (sv.y + sc.y * 0.005) + t2 * (sv.z + sc.z * 0.0025)));
    } else {
      // the saw's strokes and the cut's small unevenness
      let st = noised(vec2f(dot(p, t1) * 1.5, dot(p, t2) * 90.0) + vec2f(5.0, 2.0));
      n = normalize(n + t2 * st.z * 0.0006 * smoothstep(0.0005, 0.002, 0.01 / max(px, 1e-5)));
      let un = relief(sp + vec2f(41.0, 17.0), px, 0.09, 0.0016, 3);
      n = normalize(n - (t1 * un.y + t2 * un.z));
    }
  }
  // a dug or cut face's matte texture: centimetre blotches, and small pits where clumps of grains came away
  if (s.kind != 6u && !isSurface && !isFloor) {
    let k1 = smoothstep(0.4, 1.5, 0.02 / max(px, 1e-5));
    let bl = vnoise3(vec3f(sp * 38.0, 1.0)) - 0.5;
    let pitc = smoothstep(0.78, 0.92, vnoise3(vec3f(sp * 70.0, 4.0)));
    s.alb *= 1.0 + k1 * (bl * select(0.05, 0.08, i.mat == 10u) - pitc * 0.12);
  }
  // each layer its own tone, as real ones differ (bands a brushed wall shows from a few metres), and the grains' speckle.
  // The tone is drawn from when the layer was laid, which stays as the record plays (its age doesn't)
  if (s.kind != 6u && !isSurface) {
    let born = recH - LL(hour, at.li, 4u);
    let tone = hash3(vec3f(floor(born / 6.0), f32(s.kind), 5.0));
    s.alb *= 0.955 + 0.07 * tone;
    // where the hardness changes the brushed wall steps, and the step's edge shows as a fine dark line
    let edgeW = max(0.0018, px * 0.8);
    var line = 0.0;
    if (at.dTop < edgeW && at.li > 0u) { line = max(line, abs(snowOf(hour, at.li - 1u).hard - s.hard)); }
    if (at.dBot < edgeW && at.li + 1u < nl) { line = max(line, abs(snowOf(hour, at.li + 1u).hard - s.hard)); }
    s.alb *= 1.0 - 0.35 * clamp(line * 1.6, 0.0, 1.0) * smoothstep(0.3, 1.2, 0.004 / max(px, 1e-5));
    let gs = max(s.grain, 0.0003) * 2.0;
    let sk = smoothstep(0.5, 1.5, gs / max(px, 1e-5));
    s.alb *= 1.0 - sk * 0.07 * vnoise3(vec3f(sp / gs, 2.3)) * (0.5 + s.glint * 0.5);
  }
  // the block's edges crumble a little and catch the light
  if (i.mat == 0u || i.mat == 1u) {
    let eu = 0.5 - abs(i.local.x);
    let es = 0.5 - abs(i.local.y);
    let et = height - w;
    let bev = 0.006 + 0.004 * vnoise3(p * 90.0);
    if (i.faceAxis == 0u && es < bev) { n = normalize(n + vec3f(0.0, 0.0, sign(i.local.y)) * (1.0 - es / bev) * 0.8); }
    if (i.faceAxis == 1u && eu < bev) { n = normalize(n + vec3f(sign(i.local.x), 0.0, 0.0) * (1.0 - eu / bev) * 0.8); }
    if (i.faceAxis != 2u && et < bev * 1.5) { n = normalize(n + N * (1.0 - et / (bev * 1.5)) * 0.9); }
    if (isTop && min(eu, es) < bev * 1.5) {
      let side = select(vec3f(0.0, 0.0, sign(i.local.y)), vec3f(sign(i.local.x), 0.0, 0.0), eu < es);
      n = normalize(n + side * (1.0 - min(eu, es) / (bev * 1.5)) * 0.9);
    }
  }
  // where faces meet (the floor and the walls, the walls with each other, the block and the floor) less light reaches
  var occ = 1.0;
  {
    let P = pitSide();
    let lx = i.local.x;
    let ls = i.local.y;
    let jw = w - F.near.w;
    if (i.mat == 10u) {
      if (i.faceAxis >= 2u) {
        occ *= 0.5 + 0.5 * smoothstep(0.0, 0.45, min(P - abs(lx), ls + pitBack()));
        occ *= 0.55 + 0.45 * smoothstep(0.0, 0.35, max(abs(lx), abs(ls)) - 0.5);
      } else {
        occ *= 0.55 + 0.45 * smoothstep(0.0, 0.4, jw);
        let toCorner = select(ls + pitBack(), P - abs(lx), i.faceAxis == 1u);
        occ *= 0.6 + 0.4 * smoothstep(0.0, 0.4, toCorner);
      }
    } else if (i.mat == 0u) {
      occ *= 0.6 + 0.4 * smoothstep(0.0, 0.3, jw);
    }
  }
  // light: the sun through the pit's mouth, the sky and the pit's own blue light
  let shM = localShadow(p, normalize(i.normal));
  let sh = shM * treeShadow(p);
  var sky: vec3f;
  let Hb = select(H, max(H - max(F.b.z, 0.0), 0.0), F.b.z >= 0.0 && i.mat != 10u);
  if ((isTop && i.mat != 10u) || i.mat == 12u) {
    sky = LT.sky.rgb * (0.62 + 0.38 * n.y);
  } else {
    sky = pitLight(p + normalize(i.normal) * 0.002, normalize(i.normal), H, select(H, Hb, F.b.z >= 0.0));
  }
  var col = shadeSnow(s, p, n, sky * occ, sh, sp, t1, t2, px);
  // a slab released round the pit keeps the cracks that broke it as it slides: they're drawn where they were on the
  // surface before the slide (the box's own u and s), so they ride down with it, and the crown's and flanks' lines
  // stay on the snow round them. (The bed it leaves bare has none.)
  if (i.mat == 12u && isTop && i.wTop > H - 0.01) {
    col *= crackMark(vec3f(i.local.x, 0.0, i.local.y), px);
  }
  // light that goes into the snow and comes out bluer, strongest where the sun lights the snow round about
  if (s.kind != 6u || F.look.z > 0.5) {
    let deep = vec3f(0.75, 0.88, 1.0) * s.alb * 0.3;
    col += deep * (LT.sky.rgb * 0.035 + LT.sun.rgb * max(F.sun.y, 0.0) * 0.02) / PI;
  }
  // the diagnostic views colour the block (the walls stay as they are)
  if (view != 0u && (i.mat == 0u || i.mat == 1u)) {
    var base = kindColour(snow.kind);
    if (view == 2u) {
      // the load test rated the step's own layers: those drawn above them (snow coming in) have no rating yet
      let ri = i32(at.li) - i32(round(F.rec.z));
      if (i.mat == 0u && ri >= 0 && res[u32(ri) * 8u] > 0.5) {
        var v = res[u32(ri) * 8u + 1u];
        if (F.wind.w > 0.5 && res[u32(ri) * 8u + 2u] >= 0.0) { v = res[u32(ri) * 8u + 2u]; }
        base = marginColour(v);
      } else if (snow.kind == 6u) {
        base = kindColour(6u);
      } else {
        base = vec3f(0.86, 0.88, 0.91);
      }
    }
    // a layer's edge as a fine dark line
    if (min(at.dTop, at.dBot) < max(0.0015, px * 0.7) && !isTop) { base *= 0.78; }
    // lit as a matte paint by day; by night it holds its colour, as under a lamp
    let lightLvl = (LT.sun.rgb * max(dot(n, F.sun.xyz), 0.0) * sh + sky) / PI;
    let night = 0.6 / max(LT.sky.w, 1e-3);
    col = base * max(lightLvl, vec3f(night * 0.35));
  }
  // the layer the pointer is on (or the run of layers a label names), outlined on the cut faces in a colour that
  // holds whatever the light
  if (F.hl.z > 0.5 && i.mat == 0u && !isTop) {
    let lw = max(0.0025, px * 1.5);
    if (depth > F.hl.x - lw && depth < F.hl.y + lw && (depth < F.hl.x + lw || depth > F.hl.y - lw)) {
      col = vec3f(1.0, 0.78, 0.28) * 1.3 / max(LT.sky.w, 1e-3) / max(LT.wb.rgb, vec3f(0.5));
    }
  }
  // the plane that gave in the load test, and the crack running along it: drawn as far as it has run from where it
  // started (F.ext.y < 0: the whole plane), and through the pit's walls too when it spreads through the slope (F.ext.w)
  let fd = F.b.z;
  let onWall = (i.mat == 10u && !isFloor && !isRamp && F.ext.w > 0.5) || (i.mat == 12u && F.ext.w > 0.5);
  if (fd >= 0.0 && (i.mat == 0u || onWall) && abs(depth - fd) < max(0.005, px) && !isTop) {
    if (F.ext.y < 0.0 || length(vec2f(i.local.x, i.local.y - F.ext.z)) <= F.ext.y) {
      col = vec3f(0.95, 0.15, 0.10) * (LT.sky.rgb + LT.sun.rgb * 0.3) / PI * 1.2 + vec3f(0.95, 0.15, 0.10) * 0.03 / max(LT.sky.w, 1e-3);
    }
  }
  col = aerial(col, normalize(p - F.eye.xyz), dist);
  o.colour = vec4f(col, 1.0);
  return o;
}

// ---------------------------------------------------------------- the far land and sky laid in behind the rest

@fragment
fn fsBackCopy(i: FullOut) -> MainOut {
  let uv = i.ndc * vec2f(0.5, -0.5) + 0.5;
  var o: MainOut;
  o.colour = vec4f(textureSampleLevel(backTex, linSamp, uv, 0.0).rgb, 1.0);
  return o;
}

// ---------------------------------------------------------------- snowfall and rain

struct FlakeOut {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) rain: u32,
  @location(2) fade: f32,
  @location(3) light: vec3f,
  @location(4) @interpolate(flat) len: f32,
};

fn h1(n: u32) -> f32 {
  var x = n * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  x = (x >> 22u) ^ x;
  return f32(x) / 4294967295.0;
}

@vertex
fn vsFlake(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FlakeOut {
  let rain = F.c.w > F.c.z;
  let r = vec3f(h1(ii * 4u), h1(ii * 4u + 1u), h1(ii * 4u + 2u));
  let r4 = h1(ii * 4u + 3u);
  let t = F.a.w;
  // flakes fill a box round the eye that wraps as they fall and drift, fixed to the ground so they don't follow the eye
  let span = 9.0;
  let fall = select(0.7 + 0.6 * r4, 6.5 + 2.5 * r4, rain);
  var vel = vec3f(F.wind.x, -fall, F.wind.z) * vec3f(0.85, 1.0, 0.85);
  if (!rain) {
    vel.x += sin(t * 1.3 + r.z * 40.0) * 0.25;
    vel.z += cos(t * 1.1 + r.x * 40.0) * 0.25;
  }
  let c = F.eye.xyz + F.camR.xyz * 0.0;
  let rel = fract((r * span + vel * t - c) / span) * span - span * 0.5;
  let p = c + rel;
  // a streak along the flake's path over the shutter's time (1/60 s)
  var corner = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let cc = corner[vi];
  let size0 = select(0.0015 + 0.0025 * r4, 0.0006, rain);
  let pxs = length(p - F.eye.xyz) * F.q.w * 0.8;
  let size = max(size0, pxs);
  let streak = vel / select(1000.0, 150.0, rain);
  let V = normalize(p - F.eye.xyz);
  var along = streak - V * dot(streak, V);
  let al = length(along);
  var ax = F.camU.xyz;
  if (al > 1e-5) { ax = along / al; }
  let side = normalize(cross(V, ax));
  let world = p + ax * cc.y * (size + al * 0.5) + side * cc.x * size;
  var o: FlakeOut;
  o.pos = F.viewProj * vec4f(world, 1.0);
  let L = (size + al * 0.5) / max(size, 1e-5);
  o.q = vec2f(cc.x, cc.y * L);
  o.len = L;
  o.rain = select(0u, 1u, rain);
  let d = length(rel);
  // near the eye a flake is out of focus and fades; far ones go into the haze
  o.fade = smoothstep(0.25, 0.9, d) * (1.0 - smoothstep(span * 0.32, span * 0.5, d)) / max(1.0, L * 0.35) * (size0 * size0) / (size * size);
  o.light = (LT.sky.rgb * 0.9 + LT.sun.rgb * 0.5) / PI * 1.1;
  return o;
}

@fragment
fn fsFlake(i: FlakeOut) -> @location(0) vec4f {
  let qy = sign(i.q.y) * max(abs(i.q.y) - (i.len - 1.0), 0.0);
  let r = length(vec2f(i.q.x, qy));
  if (r > 1.0) { discard; }
  var a = (1.0 - r * r) * i.fade;
  if (i.rain == 1u) {
    a *= 0.35;
  }
  return vec4f(i.light, a * 0.9);
}

// ---------------------------------------------------------------- the trees round the site

// A subalpine fir or mountain hemlock: a narrow spire of drooping tiers round a trunk, each tier's edge ragged, standing
// in the snow on the near ground. Its place, height and crown come from the canopy map (terrain.ts plants them).
const TIERS: u32 = 6u;
const SEG: u32 = 8u;

struct TreeIn {
  @location(0) t: vec4f, // x, z, height (m), crown radius (m)
};

struct TreeOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) local: vec3f,              // x: 1 at a tier's outer edge, 0 by the trunk; y: height up the tree (0 to 1); z: -1 on the trunk
  @location(3) @interpolate(flat) seed: f32,
};

fn treePoint(vi: u32, t: vec4f, ii: u32) -> TreeOut {
  var st = array<vec2f, 6>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let seed = h1(ii * 7u + 1u);
  let H = t.z;
  let R = t.w;
  let base = t.xy;
  let y0 = nearSurface(base) - 0.4;
  let perTier = SEG * 6u;
  var p = vec3f(0.0);
  var n = vec3f(0.0);
  var loc = vec3f(0.0);
  if (vi < TIERS * perTier) {
    let tier = vi / perTier;
    let r = vi % perTier;
    let seg = r / 6u;
    let k = r % 6u;
    let segV = (seg + u32(st[k].x)) % SEG;
    let a = f32(segV) / f32(SEG);
    let up = st[k].y;
    let ft = f32(tier) / f32(TIERS);
    let yb = H * (0.10 + 0.78 * ft);
    let yt = min(yb + H * 0.30, H);
    let rb = R * pow(max(1.0 - yb / H, 0.02), 0.85) * (0.85 + 0.3 * h1(ii * 13u + tier));
    let ang = a * 6.28318 + seed * 6.28318 + f32(tier) * 0.9;
    let jag = 0.7 + 0.55 * h1(ii * 31u + tier * 17u + segV);
    let rr = mix(rb * jag, 0.04 * R, up);
    let yy = mix(yb - 0.06 * H * jag, yt, up);
    p = vec3f(base.x + cos(ang) * rr, y0 + yy, base.y + sin(ang) * rr);
    let rise = max(yt - yb, 0.1);
    n = normalize(vec3f(cos(ang) * rise, rb, sin(ang) * rise));
    loc = vec3f(1.0 - up, yy / H, 0.0);
  } else {
    let r = vi - TIERS * perTier;
    let seg = r / 6u;
    let k = r % 6u;
    let a = f32((seg + u32(st[k].x)) % SEG) / f32(SEG);
    let ang = a * 6.28318;
    let tr = 0.025 * H + 0.05;
    p = vec3f(base.x + cos(ang) * tr, y0 + st[k].y * H * 0.35, base.y + sin(ang) * tr);
    n = vec3f(cos(ang), 0.0, sin(ang));
    loc = vec3f(0.0, st[k].y * 0.35, -1.0);
  }
  var o: TreeOut;
  o.pos = F.viewProj * vec4f(p, 1.0);
  o.world = p;
  o.normal = n;
  o.local = loc;
  o.seed = seed;
  return o;
}

@vertex
fn vsTree(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32, t: TreeIn) -> TreeOut {
  return treePoint(vi, t.t, ii);
}

@vertex
fn vsTreeShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32, t: TreeIn) -> @builtin(position) vec4f {
  let o = treePoint(vi, t.t, ii);
  return F.treeViewProj * vec4f(o.world, 1.0);
}

@fragment
fn fsTree(i: TreeOut) -> MainOut {
  let p = i.world;
  var n = normalize(i.normal);
  let dist = length(p - F.eye.xyz);
  let px = dist * F.q.w;
  var o: MainOut;
  var alb = vec3f(0.0);
  var occ = 1.0;
  if (i.local.z < -0.5) {
    alb = vec3f(0.06, 0.045, 0.035);
    occ = 0.35;
  } else {
    // needles: dark green, varying from tree to tree; the tier darker inside, under the one above
    let tone = 0.8 + 0.4 * i.seed;
    alb = vec3f(0.022, 0.040, 0.028) * tone;
    occ = mix(0.35, 1.0, i.local.x);
    // branch texture: twigs across the tier
    let ang = atan2(p.z - (p.z - n.z), p.x - (p.x - n.x));
    let tw = noised(vec2f(ang * 9.0 + i.seed * 40.0, i.local.y * 60.0)).x;
    n = normalize(n + vec3f(0.0, tw * 0.25, 0.0));
    // snow lying on the tiers after a fall: on the upper, outer parts
    // snow lies in clumps on the tiers' upper, outer parts: more of them the more snow the trees hold
    let lie = (n.y + 0.35 * noised(p.xz * 2.3 + vec2f(i.seed * 9.0, p.y * 1.7)).x) * smoothstep(0.1, 0.5, i.local.x);
    let snowAmt = smoothstep(0.62 - 0.4 * F.look.w, 0.68 - 0.4 * F.look.w, lie) * step(0.02, F.look.w);
    alb = mix(alb, vec3f(0.80, 0.83, 0.87), snowAmt);
    occ = mix(occ, max(occ, 0.8), snowAmt);
    _ = px;
  }
  let L = F.sun.xyz;
  let sh = treeShadow(p + n * 0.15);
  let ndl = clamp((dot(n, L) + 0.3) / 1.3, 0.0, 1.0);
  let sky = LT.sky.rgb * (0.55 + 0.45 * max(n.y, 0.0));
  var c = alb / PI * (LT.sun.rgb * ndl * sh + sky * occ + LT.sky.rgb * 0.15 * occ);
  c = aerial(c, normalize(p - F.eye.xyz), dist);
  o.colour = vec4f(c, 1.0);
  return o;
}
