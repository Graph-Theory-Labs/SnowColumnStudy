// Sky and light on the GPU. A single-scattering atmosphere (Rayleigh and Mie) is computed into a small table, then
// scaled to the sunshine in the weather record: the beam on the slope gives how much sun gets through the cloud, and
// the rest of the shortwave gives the sky's brightness. Sunlight above the atmosphere is SUN_INTENSITY (22), standing
// for 1361 W/m2.

struct SkyIn {
  sun: vec4f,   // xyz: towards the sun (scene axes); w: the eye's height above the sea (m)
  data: vec4f,  // x: the record's beam on the slope (W/m2); y: its total shortwave (W/m2); z: cloud cover, 0 to 1; w: cos of the angle between the sun and the slope's normal
  more: vec4f,  // x: share of the sky the site sees; y: 1 when the sun is up; z: night light; w: exposure key
  wet: vec4f,   // x: extinction by falling snow or rain (1/m); y: the depth it falls through under the cloud (m)
}

struct Light {
  sun: vec4f,       // rgb: sunlight on a surface facing the sun, after cloud; w: the fraction that gets through
  sky: vec4f,       // rgb: the sky's light on a surface facing up; w: the exposure
  clearSun: vec4f,  // rgb: the sun's light in clear air; w: the sky's brightness against a clear sky's
  fog: vec4f,       // rgb: light of the overcast, fog and cloud base (radiance); w: 0 by day to 1 by night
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
// ozone absorbs orange and green light in a layer around 25 km (values from Bruneton and Hillaire), which keeps the
// twilight sky blue overhead
const BETA_O = vec3f(0.650e-6, 1.881e-6, 0.085e-6);

fn ozone(h: f32) -> f32 {
  return max(0.0, 1.0 - abs(h - 25000.0) / 15000.0);
}
const SUN_INTENSITY: f32 = 22.0;
const MULTI: f32 = 1.8; // multiple scattering, as a plain factor on the Rayleigh part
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

// table axes: x the azimuth from the sun (0 to pi), y the elevation, with more rows near the horizon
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

// sky and sun light on a surface facing up (one workgroup sums the table), scaled to the record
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
  // Share of the sun that gets through: the record's beam over the clear sky's. When the sun is behind the slope, use
  // the cloud cover instead.
  let dniClear = lum(clearSun) * W_PER_UNIT;
  var share = 1.0 - pow(cloud, 1.6);
  if (S2.data.w > 0.08 && dniClear > 20.0) {
    share = clamp(S2.data.x / (S2.data.w * dniClear), 0.0, 1.0);
  }
  if (S2.more.y < 0.5) { share = 0.0; }
  // Dim the beam by the snow or rain it crosses under the cloud. The record's beam ignores falling snow, so a low sun
  // would otherwise turn the snow brown-orange under an overcast sky (Edith Creek, 14 November 2007, 07:00). It
  // barely matters at noon.
  share *= exp(-S2.wet.x * S2.wet.y / max(sun.y, 0.01));
  // sky brightness: the record's diffuse light over the clear sky's
  let svf = clamp(S2.more.x, 0.3, 1.0);
  let diffData = max(S2.data.y - S2.data.x, 0.0) / (svf + 0.25 * (1.0 - svf));
  let diffClear = lum(skyUp) * W_PER_UNIT;
  var scale = 1.0;
  if (S2.data.y < 0.0) {
    // daily steps have the day's mean shortwave, not noon's, so use the cloud cover
    scale = mix(1.0, 0.55, cloud);
  } else if (diffClear > 3.0 && S2.more.y > 0.5) {
    scale = clamp(diffData / diffClear, 0.12, 3.5);
  }
  // under cloud the sky's light turns grey
  var sky = skyUp * scale;
  sky = mix(sky, vec3f(lum(sky)) * vec3f(0.96, 0.99, 1.04), cloud);
  // night: a faint bluish light so the snow is still visible
  let night = 1.0 - smoothstep(-0.12, 0.02, sun.y);
  let nightLight = vec3f(0.62, 0.80, 1.35) * S2.more.z;
  sky += nightLight * night;
  let sunNow = clearSun * share;
  // Exposure, set for the snow but held back at night. With the sun near the horizon it is set for snow facing the
  // sun, which is many times brighter than the sky; a halfway setting pushes bright orange into the tone curve's
  // shoulder and turns it yellow (Edith Creek, 20 November 2007, 07:00).
  let facing = mix(1.0, mix(max(sun.y, 0.2), 1.0, 0.45), smoothstep(0.03, 0.3, sun.y));
  // White balance: part of the way towards white snow, none at night. Red and blue are set against green; setting
  // each against luminance raised the green of an orange sunrise and turned it yellow.
  let illum = sunNow * facing + sky;
  var wb = vec3f(illum.g) / max(illum, vec3f(1e-6));
  wb = clamp(wb, vec3f(0.7), vec3f(1.45));
  wb = mix(wb, vec3f(1.0), 0.35);
  wb = mix(wb, vec3f(1.0), night);
  let snowLit = 0.9 / PI * (lum(sunNow) * facing + lum(sky));
  let floorLit = 0.9 / PI * lum(nightLight) * 7.0;
  // Expose strongly coloured light down by its brightest channel over its luminance, to keep that channel out of the
  // tone curve's shoulder, where orange turns yellow. Daylight is unaffected.
  let seen = illum * wb;
  let tint = max(seen.r, max(seen.g, seen.b)) / max(lum(seen), 1e-6);
  let exposure = S2.more.w / max(snowLit, floorLit) * min(1.0, 1.25 / tint);
  light.sun = vec4f(sunNow, share);
  light.sky = vec4f(sky, exposure);
  light.clearSun = vec4f(clearSun, scale);
  light.fog = vec4f(sky / PI, night);
  light.wb = vec4f(wb, 1.0);
}
