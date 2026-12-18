// The sky on the GPU: a single-scattering atmosphere (Rayleigh and Mie) worked out into a
// small table of the sky's light by direction, and then the light the sun and the sky throw on the scene, scaled to
// the record's own sunshine at the site: its beam on the slope says how much of the sun gets through the cloud, and
// its shortwave less the beam says how bright the sky is. Units: the sun's light above the air is SUN_INTENSITY
// (22), which stands for 1361 W/m2.

struct SkyIn {
  sun: vec4f,   // xyz: towards the sun (scene axes); w: the eye's height above the sea (m)
  data: vec4f,  // x: the record's beam on the slope (W/m2); y: its shortwave on the slope (W/m2); z: cloud cover 0..1; w: cos of the sun's angle to the slope's normal
  more: vec4f,  // x: the share of the sky the site sees; y: 1 when the record has the sun up; z: night light; w: exposure key
  wet: vec4f,   // x: the falling snow's or rain's extinction (1/m); y: the depth it falls through under the cloud (m)
}

struct Light {
  sun: vec4f,       // rgb: the sun's light on a surface facing it, after the cloud; w: the share that gets through
  sky: vec4f,       // rgb: the sky's light on a surface facing up; w: the exposure
  clearSun: vec4f,  // rgb: the sun's light in clear air; w: the sky's brightness against a clear sky's
  fog: vec4f,       // rgb: the light of the overcast, the fog and the cloud's underside (radiance); w: 0 by day to 1 by night
  wb: vec4f,        // the white balance the tone pass applies
}

@group(0) @binding(0) var<uniform> S: SkyIn;
@group(0) @binding(1) var lutOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(0) var<uniform> S2: SkyIn;
@group(1) @binding(1) var lutIn: texture_2d<f32>;
@group(1) @binding(2) var<storage, read_write> light: Light;

const PI: f32 = 3.14159265;
const R_PLANET: f32 = 6371e3;
const R_ATMOS: f32 = 6471e3;
const BETA_R = vec3f(5.8e-6, 13.5e-6, 33.1e-6);
const BETA_M: f32 = 12e-6;
const H_R: f32 = 8000.0;
const H_M: f32 = 1200.0;
const G: f32 = 0.76;
// ozone absorbs (it doesn't scatter): mostly orange and green light, in a layer round 25 km (Bruneton's and Hillaire's
// values). It is what keeps the twilight sky blue overhead.
const BETA_O = vec3f(0.650e-6, 1.881e-6, 0.085e-6);

fn ozone(h: f32) -> f32 {
  return max(0.0, 1.0 - abs(h - 25000.0) / 15000.0);
}
const SUN_INTENSITY: f32 = 22.0;
const MULTI: f32 = 1.8; // light scattered more than once brightens and blues the sky: a plain factor on the Rayleigh part
const W_PER_UNIT: f32 = 1361.0 / 22.0;
const LUT_W: u32 = 128u;
const LUT_H: u32 = 64u;

// distance to where a ray from inside a sphere round the planet's centre leaves it
fn raySphere(o: vec3f, d: vec3f, r: f32) -> f32 {
  let b = dot(o, d);
  let lo = length(o);
  let c = (lo - r) * (lo + r);
  let disc = b * b - c;
  if (disc < 0.0) { return -1.0; }
  return -b + sqrt(disc);
}

fn hitsGround(o: vec3f, d: vec3f) -> f32 {
  let b = dot(o, d);
  let lo = length(o);
  let c = (lo - R_PLANET) * (lo + R_PLANET);
  let disc = b * b - c;
  if (disc < 0.0) { return -1.0; }
  let t = -b - sqrt(disc);
  return select(-1.0, t, t > 0.0);
}

// light scattered towards the eye along a ray, from an eye `alt` metres up
fn scatter(d: vec3f, sun: vec3f, alt: f32) -> vec3f {
  let o = vec3f(0.0, R_PLANET + alt, 0.0);
  var tMax = raySphere(o, d, R_ATMOS);
  let g = hitsGround(o, d);
  if (g > 0.0) { tMax = min(tMax, g); }
  let nView = 16;
  let nLight = 8;
  let ds = tMax / f32(nView);
  var odR = 0.0;
  var odM = 0.0;
  var odO = 0.0;
  var sumR = vec3f(0.0);
  var sumM = vec3f(0.0);
  for (var i = 0; i < nView; i++) {
    let t = (f32(i) + 0.5) * ds;
    let p = o + d * t;
    let h = length(p) - R_PLANET;
    let dR = exp(-h / H_R) * ds;
    let dM = exp(-h / H_M) * ds;
    odR += dR;
    odM += dM;
    odO += ozone(h) * ds;
    if (hitsGround(p, sun) > 0.0) { continue; } // the sun is below this point's horizon
    let tl = raySphere(p, sun, R_ATMOS);
    let dl = tl / f32(nLight);
    var lR = 0.0;
    var lM = 0.0;
    var lO = 0.0;
    for (var j = 0; j < nLight; j++) {
      let q = p + sun * ((f32(j) + 0.5) * dl);
      let hh = length(q) - R_PLANET;
      lR += exp(-hh / H_R) * dl;
      lM += exp(-hh / H_M) * dl;
      lO += ozone(hh) * dl;
    }
    let att = exp(-(BETA_R * (odR + lR) + vec3f(BETA_M * 1.1 * (odM + lM)) + BETA_O * (odO + lO)));
    sumR += dR * att;
    sumM += dM * att;
  }
  let mu = dot(d, sun);
  let pR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let pM = 3.0 / (8.0 * PI) * (1.0 - G * G) * (1.0 + mu * mu) / ((2.0 + G * G) * pow(1.0 + G * G - 2.0 * G * mu, 1.5));
  return SUN_INTENSITY * (MULTI * sumR * BETA_R * pR + sumM * BETA_M * pM);
}

// the table: x the azimuth away from the sun (0 to pi), y the elevation (more rows near the horizon)
@compute @workgroup_size(8, 8)
fn skyTable(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= LUT_W || id.y >= LUT_H) { return; }
  let s = normalize(S.sun.xyz);
  let saz = atan2(s.x, -s.z);
  let v = (f32(id.y) + 0.5) / f32(LUT_H);
  let e = v * 2.0 - 1.0;
  let el = sign(e) * e * e * (PI * 0.5);
  let phi = (f32(id.x) + 0.5) / f32(LUT_W) * PI;
  let az = saz + phi;
  let d = vec3f(cos(el) * sin(az), sin(el), -cos(el) * cos(az));
  let L = scatter(d, s, S.sun.w);
  textureStore(lutOut, vec2u(id.xy), vec4f(L, 1.0));
}

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

var<workgroup> part: array<vec3f, 64>;

// the sky's light on a surface facing up (one workgroup sums the table), the sun's, and both scaled to the record
@compute @workgroup_size(64)
fn skyLight(@builtin(local_invocation_index) li: u32) {
  let y = li;
  let v = (f32(y) + 0.5) / f32(LUT_H);
  let e = v * 2.0 - 1.0;
  let el = sign(e) * e * e * (PI * 0.5);
  var acc = vec3f(0.0);
  if (el > 0.0) {
    let dEl = (PI * 0.5) * abs(2.0 * e) * (2.0 / f32(LUT_H));
    let w = sin(el) * cos(el) * dEl * (PI / f32(LUT_W)) * 2.0;
    for (var x = 0u; x < LUT_W; x++) {
      acc += textureLoad(lutIn, vec2u(x, y), 0).rgb * w;
    }
  }
  part[li] = acc;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (li < s) { part[li] += part[li + s]; }
    workgroupBarrier();
  }
  if (li != 0u) { return; }
  let skyUp = part[0];
  // the sun's light after its path through the air
  let sun = normalize(S2.sun.xyz);
  let o = vec3f(0.0, R_PLANET + S2.sun.w, 0.0);
  var clearSun = vec3f(0.0);
  if (hitsGround(o, sun) < 0.0) {
    let tl = raySphere(o, sun, R_ATMOS);
    let dl = tl / 32.0;
    var lR = 0.0;
    var lM = 0.0;
    var lO = 0.0;
    for (var j = 0; j < 32; j++) {
      let q = o + sun * ((f32(j) + 0.5) * dl);
      let hh = length(q) - R_PLANET;
      lR += exp(-hh / H_R) * dl;
      lM += exp(-hh / H_M) * dl;
      lO += ozone(hh) * dl;
    }
    clearSun = SUN_INTENSITY * exp(-(BETA_R * lR + vec3f(BETA_M * 1.1 * lM) + BETA_O * lO));
    // the sun's disc sinks through the horizon over about half a degree, not at once
    clearSun *= smoothstep(-0.01, 0.01, sun.y + 0.0045);
  }
  let cloud = clamp(S2.data.z, 0.0, 1.0);
  // the share of the sun that gets through: the record's beam on the slope over the clear sky's. Where the sun is
  // behind the slope the beam says nothing, and the cloud cover stands in.
  let dniClear = lum(clearSun) * W_PER_UNIT;
  var share = 1.0 - pow(cloud, 1.6);
  if (S2.data.w > 0.08 && dniClear > 20.0) {
    share = clamp(S2.data.x / (S2.data.w * dniClear), 0.0, 1.0);
  }
  if (S2.more.y < 0.5) { share = 0.0; }
  // falling snow or rain under the cloud takes the beam on its slant through it. The record's beam is the hour's
  // shortwave split in two and doesn't know it is snowing: with a low sun it let through a share of a deep-red beam
  // while the sky was overcast and grey, and the snow turned brown-orange (Edith Creek, 14 November 2007, 07:00).
  // A sun a degree or two up crosses some thirty times the falling snow it would at noon; at noon this barely counts.
  share *= exp(-S2.wet.x * S2.wet.y / max(sun.y, 0.01));
  // the sky's brightness: the record's diffuse light (its shortwave less the beam, per sky the site sees) over the clear sky's
  let svf = clamp(S2.more.x, 0.3, 1.0);
  let diffData = max(S2.data.y - S2.data.x, 0.0) / (svf + 0.25 * (1.0 - svf));
  let diffClear = lum(skyUp) * W_PER_UNIT;
  var scale = 1.0;
  if (S2.data.y < 0.0) {
    // a daily step has the day's mean shortwave, not noon's: the cloud cover stands in
    scale = mix(1.0, 0.55, cloud);
  } else if (diffClear > 3.0 && S2.more.y > 0.5) {
    scale = clamp(diffData / diffClear, 0.12, 3.5);
  }
  // under cloud the sky's light turns grey
  var sky = skyUp * scale;
  sky = mix(sky, vec3f(lum(sky)) * vec3f(0.96, 0.99, 1.04), cloud);
  // the night: a faint bluish light, as from the moon and stars, so the snow still reads
  let night = 1.0 - smoothstep(-0.12, 0.02, sun.y);
  let nightLight = vec3f(0.62, 0.80, 1.35) * S2.more.z;
  sky += nightLight * night;
  let sunNow = clearSun * share;
  // the exposure: as a camera set for the snow in the light there is, but held back at night so it stays night
  // (between snow lying flat and snow facing the sun, so sunlit walls keep their texture). With the sun within a few
  // degrees of the horizon it is set for snow facing the sun: its light is then many times the sky's (twelve at a
  // clear sunrise), and the halfway setting put the sunlit snow in the tone curve's shoulder, where a bright orange
  // turns yellow (Edith Creek, 20 November 2007, 07:00).
  let facing = mix(1.0, mix(max(sun.y, 0.2), 1.0, 0.45), smoothstep(0.03, 0.3, sun.y));
  // a camera's white balance: part of the way towards making the snow's light white, none of the way at night. Red
  // and blue are set against green (a colour temperature), not each against the light's brightness: that raised the
  // green of an orange sunrise and turned it yellow.
  let illum = sunNow * facing + sky;
  var wb = vec3f(illum.g) / max(illum, vec3f(1e-6));
  wb = clamp(wb, vec3f(0.7), vec3f(1.45));
  wb = mix(wb, vec3f(1.0), 0.35);
  wb = mix(wb, vec3f(1.0), night);
  let snowLit = 0.9 / PI * (lum(sunNow) * facing + lum(sky));
  let floorLit = 0.9 / PI * lum(nightLight) * 7.0;
  // and a strongly coloured light (a low sun's, after the white balance) is exposed down by how far its brightest
  // channel stands over its brightness, so that channel stays out of the tone curve's shoulder, where it would
  // flatten while the others rose and an orange turned yellow. Daylight's stands at 1.1 or less and is untouched.
  let seen = illum * wb;
  let tint = max(seen.r, max(seen.g, seen.b)) / max(lum(seen), 1e-6);
  let exposure = S2.more.w / max(snowLit, floorLit) * min(1.0, 1.25 / tint);
  light.sun = vec4f(sunNow, share);
  light.sky = vec4f(sky, exposure);
  light.clearSun = vec4f(clearSun, scale);
  light.fog = vec4f(sky / PI, night);
  light.wb = vec4f(wb, 1.0);
}
