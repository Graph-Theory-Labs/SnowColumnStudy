// The load test: section 9 of step() in sim/column.py (the strength of each layer against the load on it), for every
// layer of one hour's stack, with an extra weight on top and a skier's line load that the reader sets.
//
// One invocation per layer, the layers given from the snow surface down (index 0 = the surface layer), ending with the
// first base layer. shearStrength() is column.shear_strength() line for line. The extra weight adds to the load on a
// layer (its shear stress, the normal stress that strengthens it, and a facet or surface hoar layer's load-based strength); which
// layers are rated, and which the skier index looks at, is decided by the snow alone, as the model decides it.

struct Params {
  hour: u32,
  nl: u32,
  lmax: u32,
  pad: u32,
  sin_s: f32,
  cos_s: f32,
  skf: f32,
  extra: f32,        // kg per m2 of slope put on top
  line_load: f32,    // N/m: the skier's line load (the model's skier is 500)
  slab_min: f32,
  wet_strength: f32,
  index_mass: f32,
  norm_load: f32,
  dense_scale: f32,
  sinter_from: f32,
  sinter_to: f32,
  ski_pen: f32,
  contrast: f32,
  facet_load: f32,
  facet_cap: f32,
  crack: f32,        // 1: rate how a crack spreads too (crack.py's teaching rule, into crk)
  max_line: f32,     // N/m: the heaviest line load a crack is looked for under (a few people)
  pad3: f32,
  pad4: f32,
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> lay: array<f32>;          // hours x lmax x 6: thickness, ice, water, temperature, age (h), kind + 8 * cause
@group(0) @binding(2) var<storage, read_write> res: array<f32>;    // lmax x 8, below
@group(0) @binding(3) var<storage, read_write> crk: array<f32>;    // lmax x 8: how a crack spreads (crack.py; below)

// res per layer:
//   0: 1 where the model rates the layer
//   1: natural index with the extra weight on top
//   2: skier index at the line load (-1 where the skier index does not look at the layer)
//   3: the extra weight that brings its natural index to 1 (kg/m2; 0 if already there; -1 if none up to 4,096)
//   4: the line load that brings its skier index to 1 (N/m; -1 where the skier index does not look at it)
//   5: depth of its top below the snow surface (m, measured normal to the slope)
//   6: its thickness (m)
//   7: natural index with nothing on top
//
// crk per layer (the teaching rule for cracks that spread, live/crack.py; -1 where not rated):
//   0: the critical crack length on this slope (m): a crack in the layer longer than this spreads by itself
//   1: the line load (N/m) at which the stretch of the layer a person fails reaches it (-1: not up to max_line)
//   2: the critical crack length on flat ground (m)
//   3: the line load at which a person on flat ground fails as long a stretch (-1: not up to max_line)
//   4: how far the slab drops when the layer collapses (m)
//   5: the stretch a person (the model's skier, 500 N/m) fails on this slope (m)
//   6: the slope a slab on this layer slides on once it is broken (deg)
//   7: spare

const NEW: u32 = 0u;
const FACET: u32 = 3u;
const WET: u32 = 4u;
const CRUST: u32 = 5u;
const BASE: u32 = 6u;
const HOAR: u32 = 7u;
const GRAV: f32 = 9.81;
const RHO_I: f32 = 917.0;
const RHO_W: f32 = 1000.0;
const PI: f32 = 3.14159265358979;
const FACET_LOAD_MAX: f32 = 8.9;

fn L(i: u32, k: u32) -> f32 {
  return lay[(P.hour * P.lmax + i) * 6u + k];
}

fn kindOf(i: u32) -> u32 {
  return u32(round(L(i, 5u))) % 8u;
}

fn shearStrength(rho: f32, kind: u32, age_h: f32, theta_pct: f32, sig_n: f32, load_kpa: f32, slab_cm: f32, hs_cm: f32, thick_cm: f32, t_c: f32) -> f32 {
  let x = rho / RHO_I;
  if (kind == HOAR) {
    // buried surface hoar: Lehning and others' (2004) regression, in kPa (column.shear_strength)
    let sh = 0.429 + 0.0138 * age_h / 24.0 + 1.12 * load_kpa - 0.00596 * slab_cm + 0.000785 * hs_cm - 0.271 * thick_cm + 0.0202 * t_c;
    return select(0.0, 1000.0 * sh, sh > 0.0);
  }
  if (kind == FACET) {
    var s = 18.5e3 * pow(x, 2.11);
    if (P.facet_load > 0.0 && load_kpa > 0.0) {
      var z: f32;
      if (load_kpa <= FACET_LOAD_MAX || P.facet_cap <= 0.0) {
        z = 1.53e3 * pow(load_kpa, 0.64);
      } else {
        z = 1.53e3 * pow(FACET_LOAD_MAX, 0.64) * (load_kpa / FACET_LOAD_MAX);
      }
      if (z > s) {
        s = z;
      }
    }
    return s;
  }
  if (kind == WET) {
    return P.dense_scale * 4.97e-4 * pow(rho, 2.91) * exp(-P.wet_strength * theta_pct);
  }
  var s = 14.5e3 * pow(x, 1.73);
  var phi: f32;
  if (kind == NEW) {
    phi = 0.08 * s / 1000.0 + 0.056 + 0.022 * sig_n / 1000.0;
  } else {
    phi = 0.08 * s / 1000.0 + 0.224;
  }
  let a0 = P.sinter_from * 24.0;
  if (age_h > a0) {
    let dense = P.dense_scale * 9.40e-4 * pow(rho, 2.91);
    if (dense > s) {
      let w = (age_h - a0) / ((P.sinter_to - P.sinter_from) * 24.0);
      s += min(w, 1.0) * (dense - s);
    }
  }
  if (theta_pct > 0.0) {
    s *= exp(-P.wet_strength * theta_pct);
  }
  return s + P.norm_load * sig_n * phi;
}

struct Rated {
  load: f32,   // kg per m2 of slope: the snow above and half of the layer itself
  rho: f32,
  kind: u32,
  age: f32,
  theta: f32,
  slab_cm: f32,  // for surface hoar's law: the slab's vertical depth, the snow's vertical depth, the layer's thickness
  hs_cm: f32,    // and temperature (a weight on top adds load, not depth)
  thick_cm: f32,
  t_c: f32,
};

// strength and shear stress (Pa) with `extra` kg/m2 on top
fn strengthStress(r: Rated, extra: f32) -> vec2<f32> {
  let load = r.load + extra;
  let tau = load * GRAV * P.sin_s;
  let s = shearStrength(r.rho, r.kind, r.age, r.theta, load * GRAV * P.cos_s, load * GRAV / P.cos_s / 1000.0, r.slab_cm, r.hs_cm, r.thick_cm, r.t_c);
  return vec2<f32>(s, tau);
}

// ---------------------------------------------------------------- cracks that spread (live/crack.py, line for line)
// The teaching rule for a crack in a weak layer spreading under its slab (11 December 2026): the critical crack length
// SNOWPACK computes (Gaume and others 2017, Eq. 9; Richter and others 2019), set against the stretch of the layer a
// person fails (Gaume and Reuter 2017), and the slope a slab on a broken layer slides on. Sources in crack.py.

const NU: f32 = 0.2;
const GS0: f32 = 0.00125;
const RC_MAX: f32 = 3.0;

fn grainOf(kind: u32) -> f32 {
  switch (kind) {
    case 0u: { return 0.001; }   // new snow
    case 3u: { return 0.002; }   // facets
    case 4u: { return 0.001; }   // wet snow
    case 7u: { return 0.005; }   // surface hoar
    default: { return 0.0005; }  // settled and wind-packed snow
  }
}

// the slope a slab on this layer, once broken, slides on (deg): persistent layers 30, storm snow 37
fn slideDegOf(kind: u32) -> f32 {
  return select(37.0, 30.0, kind == FACET || kind == HOAR);
}

// how far the slab drops when the layer collapses (m)
fn collapseOf(kind: u32) -> f32 {
  return select(0.002, select(0.005, 0.006, kind == FACET), kind == FACET || kind == HOAR);
}

// crack.critical_length: m
fn criticalLength(D: f32, rhoSlab: f32, kind: u32, rhoWl: f32, tauP: f32, psi: f32) -> f32 {
  if (D < 0.1) {
    return RC_MAX;
  }
  let sn = rhoSlab * GRAV * D * cos(psi);
  let tg = rhoSlab * GRAV * D * sin(psi);
  let fwl = 4.6e-9 * pow((rhoWl / RHO_I) * (grainOf(kind) / GS0), -2.0);
  let e = 5.07e9 * pow(rhoSlab / RHO_I, 5.13);
  let lam = sqrt(e / (1.0 - NU * NU) * D * fwl);
  let arg = tg * tg + 2.0 * sn * (tauP - tg);
  if (arg < 0.0 || sn <= 0.0) {
    return 0.0;
  }
  return clamp(lam * (-tg + sqrt(arg)) / sn, 0.0, RC_MAX);
}

// Föhn's angular factor at angle a (rad) from the surface (crack.added_shear)
fn addedShear(a: f32, psi: f32) -> f32 {
  let sa = sin(a);
  return cos(a) * sa * sa * sin(a + psi);
}

fn shearPeak(psi: f32) -> f32 {
  var a = 1e-3;
  var b = PI - 1e-3;
  for (var k = 0u; k < 80u; k++) {
    let m1 = b - 0.618034 * (b - a);
    let m2 = a + 0.618034 * (b - a);
    if (addedShear(m1, psi) < addedShear(m2, psi)) {
      a = m1;
    } else {
      b = m2;
    }
  }
  return 0.5 * (a + b);
}

// crack.initiation_length: m along the slope a line load R (N/m) fails at depth deff below the skis
fn initiation(R: f32, deff: f32, tauP: f32, tauG: f32, psi: f32, peak: f32) -> f32 {
  if (deff <= 0.0 || R <= 0.0) {
    return 0.0;
  }
  let need = (tauP - tauG) * PI * deff / (2.0 * R);
  if (need <= 0.0) {
    return 1e6;
  }
  if (addedShear(peak, psi) < need) {
    return 0.0;
  }
  var lo = 1e-4;
  var hi = peak;
  for (var k = 0u; k < 40u; k++) {
    let m = 0.5 * (lo + hi);
    if (addedShear(m, psi) >= need) { hi = m; } else { lo = m; }
  }
  let a1 = hi;
  lo = peak;
  hi = PI - 1e-4;
  for (var k = 0u; k < 40u; k++) {
    let m = 0.5 * (lo + hi);
    if (addedShear(m, psi) >= need) { lo = m; } else { hi = m; }
  }
  let a2 = lo;
  return deff * (1.0 / tan(a1) - 1.0 / tan(a2));
}

// crack.prop_line: the least line load whose failed stretch reaches rc (N/m); -1 if not up to max_line
fn propagationLoad(rc: f32, deff: f32, tauP: f32, tauG: f32, psi: f32) -> f32 {
  let peak = shearPeak(psi);
  if (initiation(P.max_line, deff, tauP, tauG, psi, peak) < rc) {
    return -1.0;
  }
  var lo = 0.0;
  var hi = P.max_line;
  for (var k = 0u; k < 30u; k++) {
    let m = 0.5 * (lo + hi);
    if (initiation(m, deff, tauP, tauG, psi, peak) >= rc) { hi = m; } else { lo = m; }
  }
  return hi;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= P.lmax) {
    return;
  }
  let o = i * 8u;
  res[o + 0u] = 0.0;
  res[o + 1u] = 99.0;
  res[o + 2u] = -1.0;
  res[o + 3u] = -1.0;
  res[o + 4u] = -1.0;
  res[o + 5u] = 0.0;
  res[o + 6u] = 0.0;
  res[o + 7u] = 99.0;
  for (var k = 0u; k < 8u; k++) {
    crk[o + k] = -1.0;
  }
  if (i >= P.nl) {
    return;
  }
  // how far a skier's skis sink in: 42.4 over the mean density of the top 0.3 m (measured vertically), at most 0.6 m
  var pen = 0.0;
  if (P.ski_pen > 0.0 && P.cos_s > 0.0) {
    var mm = 0.0;
    var dd = 0.0;
    for (var k = 0u; k < P.nl; k++) {
      if (kindOf(k) == BASE || dd >= 0.3 * P.cos_s) {
        break;
      }
      mm += L(k, 1u) + L(k, 2u);
      dd += L(k, 0u);
    }
    if (dd > 0.0) {
      pen = min(42.4 / (mm / dd), 0.6);
    }
  }
  var mass = 0.0;
  var thick = 0.0;
  for (var k = 0u; k < i; k++) {
    mass += L(k, 1u) + L(k, 2u);
    thick += L(k, 0u);
  }
  let kind = kindOf(i);
  let dz = L(i, 0u);
  let ice = L(i, 1u);
  let liq = L(i, 2u);
  res[o + 5u] = thick;
  res[o + 6u] = dz;
  if (kind == BASE) {
    return;
  }
  // the model rates a layer only on a slope; on flat ground the crack rule still asks whether a person collapses it
  let basic = i > 0u && kind != CRUST && thick >= P.slab_min && (mass <= P.index_mass || (kind == FACET && P.facet_cap > 0.0));
  let rated = basic && P.sin_s > 0.0;
  if (!basic || (!rated && P.crack <= 0.0)) {
    return;
  }
  var r: Rated;
  r.load = mass + 0.5 * (ice + liq);
  r.rho = ice / max(dz, 1e-9);
  r.kind = kind;
  r.age = L(i, 4u);
  r.theta = 100.0 * liq / (RHO_W * max(dz, 1e-9));
  var hs = 0.0;
  for (var k = 0u; k < P.nl; k++) {
    if (kindOf(k) == BASE) {
      break;
    }
    hs += L(k, 0u);
  }
  r.slab_cm = 100.0 * thick / P.cos_s;
  r.hs_cm = 100.0 * hs / P.cos_s;
  r.thick_cm = 100.0 * dz;
  r.t_c = L(i, 3u);
  var below = BASE;
  if (i + 1u < P.nl) {
    below = kindOf(i + 1u);
  }
  let deff = thick - pen * P.cos_s;
  let weak = kind == FACET || kind == HOAR || below == CRUST || r.rho <= mass / thick - P.contrast;
  let skier = weak && thick <= 1.2 * P.cos_s && deff >= 0.05;
  let st0 = strengthStress(r, 0.0);
  if (rated) {
    let stq = strengthStress(r, P.extra);
    res[o + 0u] = 1.0;
    res[o + 1u] = stq.x / stq.y;
    res[o + 7u] = st0.x / st0.y;
    if (skier) {
      res[o + 2u] = st0.x / (st0.y + 2.0 * P.line_load * P.skf / (PI * deff));
      res[o + 4u] = max(st0.x - st0.y, 0.0) * PI * deff / (2.0 * P.skf);
    }
  }
  // the least extra weight that brings this layer to 1: 0, then 64 steps from 1 to 4,096 kg/m2 evenly in the
  // logarithm, then 24 halvings between the first step at or under 1 and the one before (as bake.py does it)
  var hit = -1.0;
  if (!rated) {
    crackOf(i, o, r, st0, kind, thick, mass, dz, deff, skier);
    return;
  }
  var prev = 0.0;
  for (var k = 0u; k < 65u; k++) {
    var q = 0.0;
    if (k > 0u) {
      q = exp2(12.0 * f32(k - 1u) / 63.0);
    }
    let sq = strengthStress(r, q);
    if (sq.x / sq.y <= 1.0) {
      if (k == 0u) {
        hit = 0.0;
        break;
      }
      var lo = prev;
      var hi = q;
      for (var b = 0u; b < 24u; b++) {
        let mid = 0.5 * (lo + hi);
        let sm = strengthStress(r, mid);
        if (sm.x / sm.y <= 1.0) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      hit = hi;
      break;
    }
    prev = q;
  }
  res[o + 3u] = hit;
  crackOf(i, o, r, st0, kind, thick, mass, dz, deff, skier);
}

// how a crack in this layer spreads (the teaching rule; crack.py): the slab is the snow above it, the strength and
// the slab's own shear the model's, as the skier index takes them (on flat ground, no shear from the slab)
fn crackOf(i: u32, o: u32, r: Rated, st0: vec2<f32>, kind: u32, thick: f32, mass: f32, dz: f32, deff: f32, skier: bool) {
  if (P.crack > 0.0 && skier) {
    let psi = asin(clamp(P.sin_s, 0.0, 1.0));
    let rhoSlab = mass / max(thick, 1e-6);
    let rc = criticalLength(thick, rhoSlab, kind, r.rho, st0.x, psi);
    crk[o + 0u] = rc;
    crk[o + 1u] = propagationLoad(rc, deff, st0.x, st0.y, psi);
    // flat ground below: no shear from the slab, and the layer's strength under the slab lying flat (its normal-load term too)
    let sFlat = shearStrength(r.rho, r.kind, r.age, r.theta, r.load * GRAV, r.load * GRAV / 1000.0, r.slab_cm * P.cos_s, r.hs_cm * P.cos_s, r.thick_cm, r.t_c);
    let rcf = criticalLength(thick, rhoSlab, kind, r.rho, sFlat, 0.0);
    crk[o + 2u] = rcf;
    crk[o + 3u] = propagationLoad(rcf, deff, sFlat, 0.0, 0.0);
    crk[o + 4u] = collapseOf(kind);
    crk[o + 5u] = initiation(500.0, deff, st0.x, st0.y, psi, shearPeak(psi));
    crk[o + 6u] = slideDegOf(kind);
  }
}
