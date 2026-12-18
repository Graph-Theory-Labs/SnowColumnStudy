// The study's layered snow column (sim/column.py) on the GPU: one invocation runs one column, hour by hour.
//
// This is column.step() line for line, in single precision: what arrives (snow, rain, wind-moved snow), albedo, the
// surface energy balance and the heat flow through the layers solved together, melt, vapour, water draining and
// refreezing, settling, wind packing, changes of kind, merging layers, and the strength of each layer against its load
// (the natural and skier indices), with the release of a slab whose natural index falls under its threshold. Every
// equation and coefficient is the study's; nothing here is fitted or simplified. The hour's weather comes baked from
// the CPU (live/bake_live.py), exactly as layers.trace hands it to column.step. Times are hours from the start of
// the run (born, dep and the last snowfall's hour too), so they stay small in single precision.
//
// Surface hoar (9 December 2026): column.py's hoar rule, line for line too. The model grows it only with the hoar
// switch (P 41) on, which the page leaves off; a layer placed by hand (P 49 and 50, the page's teaching hook) is carried
// as hoar. Snow held back on hoar until 2 cm has gathered sits in sv[9].
//
// Buffers: S holds each column's state ([n, sv[0..9], pad to 16, then ten fields of NL layers each]); Fo the hours'
// weather, with the transport model's wind-moved snow in full; Pm each column's settings (column.PARAMS, then at 63
// the share of the wind-moved snow it gets, 64 numbers apiece); O each hour's diagnostics (column.NOUT); LAY the
// stack, from the surface down to the first base layer, for the columns that are drawn, every snapEvery hours from
// snapOffset, as the renderer reads it (thickness, ice, water, temperature, age, kind + 8 * cause).

const NL: u32 = 96u;
const STRIDE: u32 = 976u; // 16 + 10 * NL
const NOUT: u32 = 32u;
const NEW: u32 = 0u;
const ROUND: u32 = 1u;
const WIND: u32 = 2u;
const FACET: u32 = 3u;
const WET: u32 = 4u;
const CRUST: u32 = 5u;
const BASE: u32 = 6u;
const HOAR: u32 = 7u;
const NP: u32 = 64u; // settings per column
const P_SHARE: u32 = 63u; // where the share of the wind-moved snow sits among them
const RHO_I: f32 = 917.0;
const RHO_W: f32 = 1000.0;
const C_I: f32 = 2100.0;
const C_W: f32 = 4180.0;
const L_F: f32 = 3.34e5;
const L_S: f32 = 2.835e6;
const C_P: f32 = 1005.0;
const R_D: f32 = 287.05;
const GRAV: f32 = 9.81;
const KARMAN: f32 = 0.4;
const SIGMA: f32 = 5.670374e-8;
const EMIS: f32 = 0.98;
const DT: f32 = 3600.0;
const YOUNG_H: f32 = 72.0;
const MID_H: f32 = 336.0;
const FACET_LOAD_MAX: f32 = 8.9;
const Z_REF: f32 = 10.0;
const WET_DT: f32 = 0.1;
const PI: f32 = 3.14159265358979;
const F_ICE: u32 = 0u;
const F_LIQ: u32 = 1u;
const F_DZ: u32 = 2u;
const F_TEM: u32 = 3u;
const F_BORN: u32 = 4u;
const F_DEP: u32 = 5u;
const F_RF: u32 = 6u;
const F_KIN: u32 = 7u;
const F_KIND: u32 = 8u;
const F_CAUSE: u32 = 9u;
const WK: u32 = 98u; // NL + 2

struct RunInfo {
  h0: u32,        // first hour of this dispatch
  hc: u32,        // hours in it
  cols: u32,
  lmax: u32,      // layers kept per drawn stack
  sin_s: f32,
  cos_s: f32,
  skf: f32,
  snapcols: u32,  // the first this many columns have their stacks kept
  hours: u32,     // hours in the whole run
  snapEvery: u32, // a stack every this many hours
  snapOffset: u32,// from this hour
  nsnap: u32,     // stacks kept per drawn column
  svf: f32,       // the site's sky view (for the sun on a slope turned another way)
  faces: f32,     // the way the site's slope faces (deg from north), for the wind rule when the slope keeps its own
  hasExt: u32,    // 1 when Fx holds the hours' sun positions, light and wind direction (live/teach.py's EXT)
  pad0: u32,
};

@group(0) @binding(0) var<uniform> R: RunInfo;
@group(0) @binding(1) var<storage, read_write> S: array<f32>;
@group(0) @binding(2) var<storage, read> Fo: array<f32>;
@group(0) @binding(3) var<storage, read> Pm: array<f32>;
@group(0) @binding(4) var<storage, read_write> O: array<f32>;
@group(0) @binding(5) var<storage, read_write> LAY: array<f32>;
@group(0) @binding(6) var<storage, read> Fx: array<f32>; // hours x EXT: the light and wind direction the teaching rules read (teach.py)

var<private> base: u32;
var<private> pbase: u32;
var<private> wk: array<f32, 882>; // 9 rows x WK
var<private> out: array<f32, 32>;

fn P(i: u32) -> f32 { return Pm[pbase + i]; }
fn g(f: u32, i: u32) -> f32 { return S[base + 16u + f * NL + i]; }
fn s(f: u32, i: u32, v: f32) { S[base + 16u + f * NL + i] = v; }
fn sv(i: u32) -> f32 { return S[base + 1u + i]; }
fn svs(i: u32, v: f32) { S[base + 1u + i] = v; }
fn W(r: u32, j: u32) -> f32 { return wk[r * WK + j]; }
fn Ws(r: u32, j: u32, v: f32) { wk[r * WK + j] = v; }
fn kindOf(i: u32) -> u32 { return u32(round(g(F_KIND, i))); }

// ---------------------------------------------------------------- material laws

fn conductivity(rho: f32) -> f32 {
  let k = 2.22362 * pow(rho / 1000.0, 1.885);
  return select(0.04, k, k > 0.04);
}

fn newSnowDensity(t_c: f32, u: f32) -> f32 {
  let r = 109.0 + 6.0 * min(t_c, 2.0) + 26.0 * sqrt(max(u, 0.0));
  return min(max(r, 50.0), 250.0);
}

fn viscosity(rho: f32, t_c: f32, theta_liq: f32, kind: u32) -> f32 {
  let f1 = 1.0 / (1.0 + 60.0 * theta_liq);
  var f2 = 1.0;
  if (kind == FACET || kind == HOAR) {
    f2 = 4.0;
  }
  return f1 * f2 * 7.62237e6 * (rho / 250.0) * exp(0.1 * (0.0 - t_c) + 0.023 * rho);
}

fn shearStrength(rho: f32, kind: u32, age_h: f32, theta_pct: f32, sig_n: f32, load_kpa: f32, slab_cm: f32, hs_cm: f32, thick_cm: f32, t_c: f32) -> f32 {
  let x = rho / RHO_I;
  if (kind == HOAR) {
    // buried surface hoar: Lehning and others' (2004) regression, in kPa (see column.shear_strength)
    let sh = 0.429 + 0.0138 * age_h / 24.0 + 1.12 * load_kpa - 0.00596 * slab_cm + 0.000785 * hs_cm - 0.271 * thick_cm + 0.0202 * t_c;
    return select(0.0, 1000.0 * sh, sh > 0.0);
  }
  if (kind == FACET) {
    var s0 = 18.5e3 * pow(x, 2.11);
    if (P(36u) > 0.0 && load_kpa > 0.0) {
      var z: f32;
      if (load_kpa <= FACET_LOAD_MAX || P(39u) <= 0.0) {
        z = 1.53e3 * pow(load_kpa, 0.64);
      } else {
        z = 1.53e3 * pow(FACET_LOAD_MAX, 0.64) * (load_kpa / FACET_LOAD_MAX);
      }
      if (z > s0) {
        s0 = z;
      }
    }
    return s0;
  }
  if (kind == WET) {
    return P(30u) * 4.97e-4 * pow(rho, 2.91) * exp(-P(10u) * theta_pct);
  }
  var s0 = 14.5e3 * pow(x, 1.73);
  var phi: f32;
  if (kind == NEW) {
    phi = 0.08 * s0 / 1000.0 + 0.056 + 0.022 * sig_n / 1000.0;
  } else {
    phi = 0.08 * s0 / 1000.0 + 0.224;
  }
  let a0 = P(31u) * 24.0;
  if (age_h > a0) {
    let dense = P(30u) * 9.40e-4 * pow(rho, 2.91);
    if (dense > s0) {
      let w = (age_h - a0) / ((P(32u) - P(31u)) * 24.0);
      s0 += min(w, 1.0) * (dense - s0);
    }
  }
  if (theta_pct > 0.0) {
    s0 *= exp(-P(10u) * theta_pct);
  }
  return s0 + P(25u) * sig_n * phi;
}

fn qsat(t_c: f32, p: f32) -> f32 {
  var es: f32;
  if (t_c < 0.0) {
    es = 611.2 * exp(22.46 * t_c / (272.62 + t_c));
  } else {
    es = 611.2 * exp(17.67 * t_c / (t_c + 243.5));
  }
  return 0.622 * es / (p - 0.378 * es);
}

struct Atm {
  f: f32,
  df: f32,
  ex: f32,
  qs: f32,
  sens: f32,
  lat: f32,
  lwn: f32,
};

// the net flux from the air and sky into a surface at ts (W/m2), its slope in ts, and its parts
fn atm(ts: f32, t_air: f32, u: f32, rho_a: f32, chn: f32, cdn: f32, q_a: f32, p_air: f32, sw_net: f32, lw: f32, rain_heat: f32, z0: f32, ri_max: f32, latent: f32) -> Atm {
  let tsk = ts + 273.15;
  var ri = GRAV * Z_REF * (t_air - ts) / ((t_air + 273.15) * u * u);
  if (ri > ri_max) {
    ri = ri_max;
  }
  var fh: f32;
  if (ri > 0.0) {
    fh = 1.0 / (1.0 + 15.0 * ri * sqrt(1.0 + 5.0 * ri));
  } else {
    fh = 1.0 - 15.0 * ri / (1.0 + 75.0 * cdn * sqrt(-ri * Z_REF / z0));
  }
  let ex = rho_a * chn * fh * u;
  let qs = qsat(ts, p_air);
  let dqs = qs * 6150.0 / (tsk * tsk);
  let sens = C_P * ex * (t_air - ts);
  let lat = L_S * ex * (q_a - qs) * latent;
  let lwn = EMIS * (lw - SIGMA * tsk * tsk * tsk * tsk);
  var a: Atm;
  a.f = sw_net + lwn + sens + lat + rain_heat;
  a.df = -4.0 * EMIS * SIGMA * tsk * tsk * tsk - C_P * ex - L_S * ex * dqs * latent;
  a.ex = ex;
  a.qs = qs;
  a.sens = sens;
  a.lat = lat;
  a.lwn = lwn;
  return a;
}

// ---------------------------------------------------------------- layer bookkeeping

fn push(n: u32, m: f32, rho: f32, t: f32, kd: u32, now: f32, k0: f32) -> u32 {
  s(F_ICE, n, m);
  s(F_LIQ, n, 0.0);
  s(F_DZ, n, m / rho);
  s(F_TEM, n, t);
  s(F_BORN, n, now);
  s(F_DEP, n, now);
  s(F_RF, n, 0.0);
  s(F_KIN, n, k0);
  s(F_KIND, n, f32(kd));
  s(F_CAUSE, n, 0.0);
  return n + 1u;
}

fn shiftDown(from_: u32, n: u32) {
  // layers from_+1 .. n-1 move down one place
  for (var i = from_; i + 1u < n; i++) {
    for (var f = 0u; f < 10u; f++) {
      s(f, i, g(f, i + 1u));
    }
  }
}

// merge layer j into layer j-1 (the one below it) and close the gap; returns the new count
fn mergeDown(n: u32, j: u32, keepUpper: bool) -> u32 {
  let a = j - 1u;
  let b = j;
  let ia = g(F_ICE, a);
  let ib = g(F_ICE, b);
  let m = ia + ib;
  if (m > 0.0) {
    s(F_TEM, a, (g(F_TEM, a) * ia + g(F_TEM, b) * ib) / m);
    s(F_BORN, a, (g(F_BORN, a) * ia + g(F_BORN, b) * ib) / m);
    if (kindOf(a) != BASE) {
      s(F_DEP, a, (g(F_DEP, a) * ia + g(F_DEP, b) * ib) / m);
    }
    s(F_KIN, a, (g(F_KIN, a) * ia + g(F_KIN, b) * ib) / m);
  }
  if (keepUpper || (kindOf(a) != BASE && ib > ia)) {
    if (kindOf(a) != BASE) {
      s(F_KIND, a, g(F_KIND, b));
      s(F_CAUSE, a, g(F_CAUSE, b));
    }
  }
  s(F_ICE, a, m);
  s(F_LIQ, a, g(F_LIQ, a) + g(F_LIQ, b));
  s(F_DZ, a, g(F_DZ, a) + g(F_DZ, b));
  s(F_RF, a, g(F_RF, a) + g(F_RF, b));
  shiftDown(b, n);
  return n - 1u;
}

// merge layers that no longer need to be told apart, and keep the count under the cap
fn tidy(n0: u32, now: f32) -> u32 {
  var n = n0;
  let top_max = P(13u);
  let frac = P(15u);
  let index_mass = P(20u);
  // slivers
  var j: i32 = i32(n) - 1;
  loop {
    if (j < 1) {
      break;
    }
    let ju = u32(j);
    if (g(F_ICE, ju) < 0.05 && g(F_LIQ, ju) < 0.05 && kindOf(ju) != BASE && !(kindOf(ju) == HOAR && ju == n - 1u)) {
      n = mergeDown(n, ju, false);
    }
    j -= 1;
  }
  if (n == 1u && kindOf(0u) != BASE && g(F_ICE, 0u) < 0.05 && g(F_LIQ, 0u) < 0.05) {
    svs(7u, sv(7u) + g(F_ICE, 0u) + g(F_LIQ, 0u));
    n = 0u;
  }
  // snow older than a year and a bit joins the base (its mass leaves the seasonal pack)
  var nb = 0u;
  loop {
    if (!(nb < n && kindOf(nb) == BASE)) {
      break;
    }
    nb++;
  }
  if (nb >= 1u) {
    loop {
      if (!(n > nb && (now - g(F_DEP, nb)) > P(21u) * 24.0)) {
        break;
      }
      svs(7u, sv(7u) + g(F_ICE, nb) + g(F_LIQ, nb));
      let m = g(F_ICE, nb - 1u);
      s(F_TEM, nb - 1u, (g(F_TEM, nb - 1u) * m + g(F_TEM, nb) * g(F_ICE, nb)) / (m + g(F_ICE, nb)));
      shiftDown(nb, n);
      n -= 1u;
    }
  }
  // buried neighbours of one kind: a layer may grow to a share of what lies on it
  var above = 0.0;
  j = i32(n) - 1;
  loop {
    if (j < 1) {
      break;
    }
    let ju = u32(j);
    let a = ju - 1u;
    let pair = g(F_ICE, a) + g(F_ICE, ju);
    if (kindOf(a) != BASE && kindOf(ju) != BASE && ju < n - 1u) {
      let limit = max(top_max, frac * above);
      let same = kindOf(a) == kindOf(ju);
      let deep = above > index_mass;
      if (pair <= limit && (same || deep)) {
        let ra = g(F_ICE, a) / max(g(F_DZ, a), 1e-9);
        let rb = g(F_ICE, ju) / max(g(F_DZ, ju), 1e-9);
        if (deep || abs(ra - rb) <= 0.25 * 0.5 * (ra + rb) || pair <= 0.5 * top_max) {
          n = mergeDown(n, ju, false);
          j -= 1;
          continue;
        }
      }
    }
    above += g(F_ICE, ju) + g(F_LIQ, ju);
    j -= 1;
  }
  // the cap: merge from the bottom of the seasonal pack upward
  loop {
    if (n <= NL - 6u) {
      break;
    }
    var jj = 1u;
    if (n > nb + 1u) {
      jj = nb + 1u;
    }
    n = mergeDown(n, jj, false);
  }
  return n;
}

fn refreezeCold(i: u32) {
  // water in a cold layer freezes until the layer is at 0 C or dry
  let ice = g(F_ICE, i);
  let tem = g(F_TEM, i);
  let liq = g(F_LIQ, i);
  var fr = -C_I * ice * tem / L_F;
  if (fr > liq) {
    fr = liq;
  }
  var tn = (C_I * ice * tem + fr * L_F) / (C_I * (ice + fr));
  s(F_ICE, i, ice + fr);
  s(F_LIQ, i, liq - fr);
  s(F_RF, i, g(F_RF, i) + fr);
  if (liq - fr > 0.0) {
    tn = 0.0;
  }
  s(F_TEM, i, tn);
}

// ---------------------------------------------------------------- one hour

fn step(now: f32, t_air_in: f32, rh: f32, p_air: f32, wind: f32, sw: f32, lw: f32, snow: f32, rain: f32, drift: f32, sin_s: f32, cos_s: f32, skf: f32) {
  var n = u32(round(S[base]));
  let t_air = t_air_in + P(11u);
  let u = select(0.3, wind, wind > 0.3);
  for (var i = 0u; i < NOUT; i++) {
    out[i] = 0.0;
  }
  out[0] = 99.0;
  out[6] = 99.0;
  out[28] = 99.0;
  out[30] = 99.0;
  out[31] = 99.0;

  // 1. what arrives (snow held back on surface hoar whose hoar has gone is laid now)
  var falls = snow;
  if (sv(9u) > 0.0 && !(n > 1u && kindOf(n - 1u) == HOAR)) {
    falls += sv(9u);
    svs(9u, 0.0);
  }
  var gain = falls + max(drift, 0.0);
  if (drift < 0.0 && n > 0u) {
    var m = -drift;
    loop {
      if (!(m > 1e-9 && n > 0u)) {
        break;
      }
      let top = n - 1u;
      let kt = kindOf(top);
      if (!(kt == NEW || kt == WIND) || g(F_LIQ, top) > 0.0) {
        break;
      }
      if (g(F_ICE, top) / max(g(F_DZ, top), 1e-9) > P(24u)) {
        break;
      }
      let it = g(F_ICE, top);
      let take = select(it, m, m < it);
      if (take >= it - 1e-9) {
        n -= 1u;
      } else {
        s(F_DZ, top, g(F_DZ, top) * (1.0 - take / it));
        s(F_ICE, top, it - take);
      }
      m -= take;
      svs(7u, sv(7u) + take);
      out[13] -= take;
    }
  }
  if (gain > 0.0) {
    var rho_s = newSnowDensity(t_air, select(P(40u), wind, wind < P(40u)));
    let blown = max(drift, 0.0);
    var lay = true;
    if (n > 1u && kindOf(n - 1u) == HOAR) {
      if (sv(9u) + gain < P(48u) * rho_s) {
        svs(9u, sv(9u) + gain); // a trace: held back, and the hoar stays on the surface
        lay = false;
      } else {
        falls += sv(9u);
        gain += sv(9u);
        svs(9u, 0.0);
        if (g(F_ICE, n - 1u) < P(46u) / 1000.0 * P(47u)) {
          // crystals too small to be kept as a layer once buried: the hoar joins the snow beneath it, first
          s(F_KIND, n - 1u, g(F_KIND, n - 2u));
          s(F_CAUSE, n - 1u, g(F_CAUSE, n - 2u));
          n = mergeDown(n, n - 1u, false);
        } else {
          s(F_BORN, n - 1u, now); // surface hoar is buried: its age runs from now
        }
      }
    }
    if (lay) {
      if (blown > 0.0) {
        let rho_d = select(P(23u), rho_s, rho_s > P(23u));
        rho_s = gain / (falls / rho_s + blown / rho_d);
      }
      var kd = NEW;
      if (blown >= 0.5 * gain) {
        kd = WIND;
      }
      let t_new = select(0.0, t_air, t_air < 0.0);
      // how far from round the falling grains are: 1 - sphericity, which Crocus sets from the wind
      let sph = 0.08 * wind + 0.38;
      var sc = sph;
      if (sph < 0.5) {
        sc = 0.5;
      } else if (sph > 0.9) {
        sc = 0.9;
      }
      let k0 = 1.0 - sc;
      var joined = false;
      if (n > 0u) {
        let top = n - 1u;
        if (kindOf(top) == kd && g(F_LIQ, top) <= 0.0 && (now - sv(1u)) <= P(14u) && g(F_ICE, top) + gain <= P(13u)) {
          let it = g(F_ICE, top);
          let w = it + gain;
          s(F_TEM, top, (g(F_TEM, top) * it + t_new * gain) / w);
          s(F_BORN, top, (g(F_BORN, top) * it + now * gain) / w);
          s(F_DEP, top, (g(F_DEP, top) * it + now * gain) / w);
          s(F_KIN, top, (g(F_KIN, top) * it + k0 * gain) / w);
          s(F_ICE, top, w);
          s(F_DZ, top, g(F_DZ, top) + gain / rho_s);
          joined = true;
        }
      }
      if (!joined) {
        n = push(n, gain, rho_s, t_new, kd, now, k0);
      }
      if (kd == WIND && blown > 0.0) {
        s(F_CAUSE, n - 1u, 5.0); // laid by the wind (blown snow), as against snow the wind packed where it fell
      }
      svs(1u, now);
    }
    out[13] += blown;
    out[14] += snow;
  }
  if (n == 0u) {
    svs(3u, sv(3u) + rain);
    svs(2u, min(t_air, 0.0));
    S[base] = 0.0;
    return;
  }

  // 2. albedo
  let melting = sv(2u) >= -0.01;
  let tau = select(P(6u), P(7u), melting);
  let rt = 1.0 / tau + snow / P(8u);
  let alim = (P(5u) / tau + snow * P(4u) / P(8u)) / rt;
  svs(0u, alim + (sv(0u) - alim) * exp(-rt));
  let albedo = sv(0u);

  // 3. energy: the surface balance and the heat flow through the layers, solved together (see column.py)
  for (var j = 0u; j < n; j++) {
    let i = n - 1u - j;
    if (g(F_LIQ, i) > 0.0 && g(F_TEM, i) < 0.0) {
      refreezeCold(i);
    }
    Ws(7u, j, select(0.0, 1.0, g(F_LIQ, i) > 0.0));
  }
  for (var j = 0u; j + 1u < n; j++) {
    let i = n - 1u - j;
    let ib = n - 2u - j;
    let ka = conductivity(g(F_ICE, i) / max(g(F_DZ, i), 1e-9));
    let kb = conductivity(g(F_ICE, ib) / max(g(F_DZ, ib), 1e-9));
    Ws(6u, j, 1.0 / (max(g(F_DZ, i), 1e-5) / (2.0 * ka) + max(g(F_DZ, ib), 1e-5) / (2.0 * kb)));
  }
  let topl = n - 1u;
  let ks = 2.0 * conductivity(g(F_ICE, topl) / max(g(F_DZ, topl), 1e-9)) / max(g(F_DZ, topl), 1e-4);
  let rho_a = p_air / (R_D * (t_air + 273.15));
  let lz = log(Z_REF / P(3u));
  let chn = KARMAN * KARMAN / (lz * log(Z_REF / (0.1 * P(3u))));
  let cdn = (KARMAN / lz) * (KARMAN / lz);
  let es_a = 611.2 * exp(17.67 * t_air / (t_air + 243.5));
  let q_a = 0.622 * rh * es_a / (p_air - 0.378 * rh * es_a);
  let sw_net = (1.0 - albedo) * sw;
  let rain_heat = C_W * rain / DT * max(t_air, 0.0);
  var ts = 0.0;
  var q_melt = 0.0;
  var A: Atm;
  var ta = 0.0;
  var tb = 0.0;
  for (var attempt = 0u; attempt < 6u; attempt++) {
    for (var j = 0u; j < n; j++) {
      let i = n - 1u - j;
      let w7 = W(7u, j);
      if (w7 == 1.0) {
        Ws(5u, j, C_I * g(F_ICE, i) + C_W * g(F_LIQ, i) + L_F * g(F_LIQ, i) / WET_DT);
        Ws(8u, j, 0.0);
      } else if (w7 == 2.0) {
        Ws(5u, j, C_I * (g(F_ICE, i) + g(F_LIQ, i)));
        Ws(8u, j, L_F * g(F_LIQ, i) / DT);
      } else {
        Ws(5u, j, C_I * g(F_ICE, i) + C_W * g(F_LIQ, i));
        Ws(8u, j, 0.0);
      }
      if (W(5u, j) < 1e-6) {
        Ws(5u, j, 1e-6);
      }
    }
    for (var j = 0u; j < n; j++) {
      var ku = ks;
      if (j > 0u) {
        ku = W(6u, j - 1u);
      }
      var kdn = 0.0;
      if (j + 1u < n) {
        kdn = W(6u, j);
      }
      let cdt = W(5u, j) / DT;
      Ws(0u, j, select(0.0, -ku, j > 0u));
      Ws(1u, j, cdt + ku + kdn);
      Ws(2u, j, -kdn);
      Ws(3u, j, cdt * g(F_TEM, n - 1u - j) + W(8u, j));
      Ws(4u, j, 0.0);
    }
    Ws(4u, 0u, ks);
    for (var j = 1u; j < n; j++) {
      let w = W(0u, j) / W(1u, j - 1u);
      Ws(1u, j, W(1u, j) - w * W(2u, j - 1u));
      Ws(3u, j, W(3u, j) - w * W(3u, j - 1u));
      Ws(4u, j, W(4u, j) - w * W(4u, j - 1u));
    }
    Ws(3u, n - 1u, W(3u, n - 1u) / W(1u, n - 1u));
    Ws(4u, n - 1u, W(4u, n - 1u) / W(1u, n - 1u));
    var jj: i32 = i32(n) - 2;
    loop {
      if (jj < 0) {
        break;
      }
      let j = u32(jj);
      Ws(3u, j, (W(3u, j) - W(2u, j) * W(3u, j + 1u)) / W(1u, j));
      Ws(4u, j, (W(4u, j) - W(2u, j) * W(4u, j + 1u)) / W(1u, j));
      jj -= 1;
    }
    ta = W(3u, 0u); // the top layer's new temperature = ta + tb * (surface temperature)
    tb = W(4u, 0u);
    A = atm(0.0, t_air, u, rho_a, chn, cdn, q_a, p_air, sw_net, lw, rain_heat, P(3u), P(12u), P(19u));
    q_melt = A.f + ks * ta; // what is left over with the surface held at 0 C
    ts = 0.0;
    if (q_melt < 0.0) {
      q_melt = 0.0;
      var lo = -90.0;
      var hi = 0.0;
      ts = select(-1e-3, sv(2u), sv(2u) < -1e-3);
      if (ts < -89.0) {
        ts = -89.0;
      }
      for (var it = 0u; it < 80u; it++) {
        A = atm(ts, t_air, u, rho_a, chn, cdn, q_a, p_air, sw_net, lw, rain_heat, P(3u), P(12u), P(19u));
        let r = A.f - ks * ((1.0 - tb) * ts - ta);
        if (r > 0.0) {
          lo = ts;
        } else {
          hi = ts;
        }
        var tn = ts - r / (A.df - ks * (1.0 - tb));
        if (!(tn > lo && tn < hi)) {
          tn = 0.5 * (lo + hi);
        }
        let done = abs(tn - ts) < 1e-7;
        ts = tn;
        if (done) {
          break;
        }
      }
      A = atm(ts, t_air, u, rho_a, chn, cdn, q_a, p_air, sw_net, lw, rain_heat, P(3u), P(12u), P(19u));
    }
    var again = false;
    for (var j = 0u; j < n; j++) {
      if (W(7u, j) == 1.0) {
        let i = n - 1u - j;
        if (W(5u, j) * (0.0 - (W(3u, j) + ts * W(4u, j))) > L_F * g(F_LIQ, i) * (1.0 + 1e-9) + 1e-9) {
          Ws(7u, j, 2.0);
          again = true;
        }
      }
    }
    if (!again) {
      break;
    }
  }
  let g_top = ks * (ts - (ta + tb * ts));
  let resid = (A.f - q_melt - g_top) * DT; // J/m2 left by the tolerance, given to the first layer with some heat capacity
  var jr = 0u;
  loop {
    if (!(jr + 1u < n && W(5u, jr) < 2000.0)) {
      break;
    }
    jr++;
  }
  for (var j = 0u; j < n; j++) {
    let i = n - 1u - j;
    var t_new = W(3u, j) + ts * W(4u, j);
    if (j == jr) {
      t_new += resid / W(5u, jr);
    }
    if (W(7u, j) == 2.0) {
      // the layer froze right through; if the solve leaves it above 0 C, that heat is water that stayed liquid
      var keep = 0.0;
      if (t_new > 0.0) {
        keep = W(5u, j) * t_new / L_F;
      }
      let liq = g(F_LIQ, i);
      if (keep > liq) {
        keep = liq;
      }
      let fr = liq - keep;
      s(F_ICE, i, g(F_ICE, i) + fr);
      s(F_RF, i, g(F_RF, i) + fr);
      s(F_LIQ, i, keep);
      s(F_TEM, i, min(t_new, 0.0));
    } else if (g(F_LIQ, i) > 0.0) {
      let q = W(5u, j) * (0.0 - t_new); // J/m2 taken out of a layer that sat at 0 C
      if (q <= 0.0) {
        let ice = g(F_ICE, i);
        let melt = min(-q / L_F, ice); // heat came in: it melts ice
        if (ice > 0.0) {
          s(F_DZ, i, g(F_DZ, i) * (1.0 - melt / ice));
        }
        s(F_ICE, i, ice - melt);
        s(F_LIQ, i, g(F_LIQ, i) + melt);
        s(F_TEM, i, 0.0);
      } else {
        var fr = q / L_F;
        let liq = g(F_LIQ, i);
        if (fr > liq) {
          fr = liq;
        }
        s(F_ICE, i, g(F_ICE, i) + fr);
        s(F_LIQ, i, liq - fr);
        s(F_RF, i, g(F_RF, i) + fr);
        s(F_TEM, i, 0.0);
      }
    } else {
      if (t_new > 0.0) {
        let ice = g(F_ICE, i);
        let melt = min(C_I * ice * t_new / L_F, ice); // a dry layer pushed past 0 C: the excess melts some of it
        if (ice > 0.0) {
          s(F_DZ, i, g(F_DZ, i) * (1.0 - melt / ice));
        }
        s(F_ICE, i, ice - melt);
        s(F_LIQ, i, g(F_LIQ, i) + melt);
        t_new = 0.0;
      }
      s(F_TEM, i, t_new);
    }
  }
  svs(2u, ts);
  svs(6u, sv(6u) + A.f * DT);

  // 4. melt at the surface, vapour, rain
  var e_mass = A.ex * (q_a - A.qs) * P(19u) * DT; // kg/m2: + frost, - sublimation
  svs(5u, sv(5u) + e_mass);
  out[24] = e_mass;
  out[25] = rain;
  if (n > 1u && kindOf(n - 1u) == HOAR && wind > P(42u)) {
    // wind above the threshold breaks surface hoar on the surface and mixes it into the snow beneath
    s(F_KIND, n - 1u, g(F_KIND, n - 2u));
    s(F_CAUSE, n - 1u, g(F_CAUSE, n - 2u));
    n = mergeDown(n, n - 1u, false);
  }
  var m_left = q_melt * DT; // J/m2
  // what is wetting the surface this hour: 1 rain, 2 sun, 3 warm air or a warm sky
  var cause_now = 3.0;
  if (rain > 0.0 && rain >= m_left / L_F) {
    cause_now = 1.0;
  } else if (sw_net > max(A.sens, 0.0) + max(A.lat, 0.0) + max(A.lwn, 0.0)) {
    cause_now = 2.0;
  }
  var carry = rain; // water handed down to the top layer
  var melt_hr = 0.0;
  loop {
    if (!((m_left > 1e-6 || e_mass < -1e-12) && n > 0u)) {
      break;
    }
    let top = n - 1u;
    if (kindOf(top) == BASE) {
      // the base does not shrink: its melt runs off
      svs(8u, sv(8u) + m_left / L_F);
      out[27] = m_left / L_F;
      melt_hr += m_left / L_F;
      carry += m_left / L_F;
      break;
    }
    let need = L_F - C_I * g(F_TEM, top);
    let m = m_left / need;
    let sub = max(-e_mass, 0.0);
    let ice = g(F_ICE, top);
    if (m + sub >= ice - 1e-9) {
      // the whole layer goes; the rest of the energy works on the next one
      let share = ice / (m + sub);
      let melted = m * share;
      carry += melted + g(F_LIQ, top);
      melt_hr += melted;
      n -= 1u;
      m_left -= melted * need;
      e_mass += sub * share;
      if (share >= 1.0 - 1e-9) {
        m_left = 0.0;
        e_mass = 0.0;
      }
    } else {
      s(F_DZ, top, g(F_DZ, top) * (1.0 - (m + sub) / ice));
      s(F_ICE, top, ice - (m + sub));
      s(F_LIQ, top, g(F_LIQ, top) + m);
      melt_hr += m;
      m_left = 0.0;
      e_mass = 0.0;
    }
  }
  if (e_mass > 0.0 && n > 0u && kindOf(n - 1u) != BASE) {
    if (P(41u) > 0.0 && wind <= P(42u) && rh <= P(44u) && t_air < P(45u) && ts < 0.0 && g(F_LIQ, n - 1u) <= 0.0) {
      // frost on a dry, frozen surface in light wind, under air neither saturated nor warm, grows surface hoar
      if (P(52u) != 1.0) {
        // the teaching gain on the frost that grows hoar (1 in the study); the vapour balance and the diagnostic take it too
        let extra = e_mass * (P(52u) - 1.0);
        e_mass += extra;
        svs(5u, sv(5u) + extra);
        out[24] += extra;
      }
      if (kindOf(n - 1u) == HOAR) {
        s(F_ICE, n - 1u, g(F_ICE, n - 1u) + e_mass);
        s(F_DZ, n - 1u, g(F_DZ, n - 1u) + e_mass / P(43u));
      } else {
        n = push(n, e_mass, P(43u), ts, HOAR, now, 1.0);
      }
    } else {
      s(F_ICE, n - 1u, g(F_ICE, n - 1u) + e_mass);
      s(F_DZ, n - 1u, g(F_DZ, n - 1u) + e_mass / 150.0);
    }
  }
  if (P(49u) > 0.0 && now == P(50u) && n > 0u && kindOf(n - 1u) != BASE) {
    // a teaching hook, not physics: surface hoar of P(49) mm crystals placed by hand at hour P(50), tagged 4
    let m_p = P(49u) / 1000.0 * P(47u);
    if (kindOf(n - 1u) == HOAR) {
      s(F_ICE, n - 1u, g(F_ICE, n - 1u) + m_p);
      s(F_DZ, n - 1u, g(F_DZ, n - 1u) + m_p / P(43u));
    } else {
      n = push(n, m_p, P(43u), ts, HOAR, now, 1.0);
    }
    s(F_CAUSE, n - 1u, 4.0);
  }
  svs(4u, sv(4u) + melt_hr);
  out[11] = melt_hr;
  if (n == 0u) {
    svs(3u, sv(3u) + carry);
    out[23] = carry;
    S[base] = 0.0;
    return;
  }

  // 5. water drains down and refreezes in cold layers
  if (carry > 0.0) {
    s(F_LIQ, n - 1u, g(F_LIQ, n - 1u) + carry);
  }
  var flux = 0.0;
  var ii: i32 = i32(n) - 1;
  loop {
    if (ii < 0) {
      break;
    }
    let i = u32(ii);
    if (flux > 0.0) {
      s(F_LIQ, i, g(F_LIQ, i) + flux);
      flux = 0.0;
    }
    if (kindOf(i) == BASE) {
      flux = g(F_LIQ, i);
      s(F_LIQ, i, 0.0);
      ii -= 1;
      continue;
    }
    if (g(F_LIQ, i) > 0.0 && g(F_TEM, i) < 0.0) {
      refreezeCold(i);
    }
    let solid = g(F_ICE, i) / RHO_I;
    if (g(F_DZ, i) < solid + g(F_LIQ, i) / RHO_W) {
      if (g(F_DZ, i) < solid) {
        s(F_DZ, i, solid);
      }
    }
    let pore = g(F_DZ, i) - g(F_ICE, i) / RHO_I;
    let hold = P(9u) * pore * RHO_W;
    if (g(F_LIQ, i) > hold) {
      flux = g(F_LIQ, i) - hold;
      s(F_LIQ, i, hold);
    }
    ii -= 1;
  }
  svs(3u, sv(3u) + flux);
  out[23] = flux;

  // 6. settling
  var above = 0.0;
  ii = i32(n) - 1;
  loop {
    if (ii < 0) {
      break;
    }
    let i = u32(ii);
    let m = g(F_ICE, i) + g(F_LIQ, i);
    let dzi = g(F_DZ, i);
    if (P(27u) > 0.0 && kindOf(i) != BASE && dzi > 0.0) {
      let rho = g(F_ICE, i) / dzi;
      if (rho < 600.0) {
        var sigma = (above + 0.5 * m) * GRAV * cos_s;
        if (kindOf(i) == NEW) {
          sigma += P(29u);
        }
        let eta = viscosity(rho, g(F_TEM, i), g(F_LIQ, i) / (RHO_W * dzi), kindOf(i));
        let dz_new = dzi * exp(-sigma * DT / eta);
        let floor_ = g(F_ICE, i) / 600.0;
        s(F_DZ, i, max(dz_new, floor_));
      }
    }
    above += m;
    ii -= 1;
  }
  if (P(33u) > 0.0 && P(27u) > 0.0) {
    // wind packs dry snow at the surface towards 350 kg/m3 (Vionnet and others 2012, with CLM5's mobility index)
    var zp = 0.0;
    ii = i32(n) - 1;
    loop {
      if (ii < 0) {
        break;
      }
      let i = u32(ii);
      let k = kindOf(i);
      if (k == BASE || k == CRUST || g(F_LIQ, i) > 0.0 || g(F_DZ, i) <= 0.0) {
        break;
      }
      let rho = g(F_ICE, i) / g(F_DZ, i);
      let mo = -0.069 + 0.66 * (1.25 - 0.0042 * (max(50.0, rho) - 50.0));
      let si = -2.868 * exp(-0.085 * wind) + 1.0 + mo;
      let gam = si * exp(-zp / 0.1);
      if (gam <= 0.0) {
        break;
      }
      if (rho < 350.0) {
        let rho_new = rho + (350.0 - rho) * (1.0 - exp(-gam / 48.0));
        s(F_DZ, i, g(F_ICE, i) / rho_new);
        if (k == NEW && rho_new > 200.0) {
          s(F_KIND, i, f32(WIND));
        }
      }
      zp += g(F_DZ, i) * (3.25 - si);
      ii -= 1;
    }
  }

  // 7. kinds
  for (var i = 0u; i < n; i++) {
    let k = kindOf(i);
    if (k == BASE) {
      continue;
    }
    let tot = g(F_ICE, i) + g(F_LIQ, i);
    var wet_share = 0.0;
    if (tot > 0.0) {
      wet_share = g(F_LIQ, i) / tot;
    }
    if (wet_share >= 0.01) {
      if (k != WET) {
        s(F_CAUSE, i, cause_now); // what first wetted it this time: 1 rain, 2 sun, 3 warm air
      }
      s(F_KIND, i, f32(WET));
      s(F_KIN, i, 0.0); // wetting rounds the grains
      continue;
    }
    let rfi = g(F_RF, i);
    let icei = g(F_ICE, i);
    if (g(F_LIQ, i) <= 0.0 && (k == WET || rfi >= P(18u) * icei)) {
      if (rfi >= P(18u) * icei) {
        if (k != CRUST) {
          if (k != WET) {
            s(F_CAUSE, i, cause_now); // water froze into a cold layer without ever soaking it
          }
          s(F_KIND, i, f32(CRUST));
          s(F_BORN, i, now); // a crust's age runs from the freeze
        }
      } else if (k == WET) {
        s(F_KIND, i, f32(ROUND));
      }
      continue;
    }
    if (k == CRUST) {
      continue;
    }
    if (k == HOAR) {
      continue; // surface hoar keeps its kind, on the surface or buried; only water (above) turns it into something else
    }
    // temperature gradient across the layer, from its neighbours
    var t_up: f32;
    var d_up: f32;
    if (i == n - 1u) {
      t_up = sv(2u);
      d_up = 0.5 * g(F_DZ, i);
    } else {
      t_up = g(F_TEM, i + 1u);
      d_up = 0.5 * (g(F_DZ, i) + g(F_DZ, i + 1u));
    }
    var tg: f32;
    if (i > 0u) {
      tg = abs(t_up - g(F_TEM, i - 1u)) / (d_up + 0.5 * (g(F_DZ, i) + g(F_DZ, i - 1u)));
    } else {
      tg = abs(t_up - g(F_TEM, i)) / max(d_up, 1e-3);
    }
    let rho = g(F_ICE, i) / max(g(F_DZ, i), 1e-9);
    // kin runs from 0 (round) to 1 (faceted): it grows under a gradient at Crocus's rate and falls back slowly without one
    var kin = g(F_KIN, i);
    if (P(17u) > 0.0 && tg > P(16u) && rho < 350.0) {
      kin += 2.0e8 * exp(-6000.0 / (g(F_TEM, i) + 273.15)) * pow(tg, 0.4) / 24.0;
      if (kin > 1.0) {
        kin = 1.0;
      }
    } else if (kin > 0.0) {
      let back = 5.4e-3 + 1.8e-4 * g(F_TEM, i);
      if (back > 0.0) {
        kin -= back / 24.0;
      }
    }
    s(F_KIN, i, kin);
    if (kin >= 1.0 && k != FACET) {
      s(F_KIND, i, f32(FACET));
    } else if (k == FACET && kin < 0.75) {
      s(F_KIND, i, f32(ROUND));
    } else if (k == NEW && ((now - g(F_BORN, i)) > 96.0 || rho > 250.0)) {
      s(F_KIND, i, f32(ROUND));
    }
  }

  // 8. tidy the stack
  if (P(28u) > 0.0) {
    n = tidy(n, now);
  }

  // 9. strength against load
  var pen = 0.0;
  if (P(34u) > 0.0 && cos_s > 0.0) {
    var mm = 0.0;
    var dd = 0.0;
    ii = i32(n) - 1;
    loop {
      if (ii < 0) {
        break;
      }
      let i = u32(ii);
      if (kindOf(i) == BASE || dd >= 0.3 * cos_s) {
        break;
      }
      mm += g(F_ICE, i) + g(F_LIQ, i);
      dd += g(F_DZ, i);
      ii -= 1;
    }
    if (dd > 0.0) {
      pen = 42.4 / (mm / dd);
      if (pen > 0.6) {
        pen = 0.6;
      }
    }
  }
  var hs_cm = 0.0; // the seasonal snow's vertical depth, which the strength law of buried surface hoar reads
  ii = i32(n) - 1;
  loop {
    if (ii < 0) {
      break;
    }
    if (kindOf(u32(ii)) == BASE) {
      break;
    }
    hs_cm += g(F_DZ, u32(ii));
    ii -= 1;
  }
  if (cos_s > 0.0) {
    hs_cm *= 100.0 / cos_s;
  } else {
    hs_cm = 0.0;
  }
  var sn_min = 99.0;
  var sk_min = 99.0;
  var young_min = 99.0;
  var mid_min = 99.0;
  var old_min = 99.0;
  var young_thick = 0.0;
  var sn_j: i32 = -1;
  var sk_j: i32 = -1;
  var mass_above = 0.0;
  var thick_above = 0.0;
  var sn_mass = 0.0;
  var sn_thick = 0.0;
  var sk_thick = 0.0;
  ii = i32(n) - 1;
  loop {
    if (ii < 0) {
      break;
    }
    let i = u32(ii);
    let k = kindOf(i);
    if (k == BASE) {
      break;
    }
    let m = g(F_ICE, i) + g(F_LIQ, i);
    if (i + 1u < n && k != CRUST && sin_s > 0.0 && thick_above >= P(2u) && (mass_above <= P(20u) || (k == FACET && P(39u) > 0.0))) {
      let load = mass_above + 0.5 * m;
      let tau = load * GRAV * sin_s;
      let sig_n = load * GRAV * cos_s;
      let rho = g(F_ICE, i) / max(g(F_DZ, i), 1e-9);
      let st = shearStrength(rho, k, now - g(F_BORN, i), 100.0 * g(F_LIQ, i) / (RHO_W * max(g(F_DZ, i), 1e-9)), sig_n, load * GRAV / cos_s / 1000.0,
                             100.0 * thick_above / cos_s, hs_cm, 100.0 * g(F_DZ, i), g(F_TEM, i));
      let v = st / tau;
      if (v < sn_min) {
        sn_min = v;
        sn_j = ii;
        sn_mass = mass_above;
        sn_thick = thick_above;
      }
      let age = now - g(F_BORN, i);
      if (age <= YOUNG_H) {
        if (v < young_min) {
          young_min = v;
          young_thick = thick_above;
        }
      } else if (age <= MID_H) {
        if (v < mid_min) {
          mid_min = v;
        }
      } else if (v < old_min) {
        old_min = v;
      }
      let deff = thick_above - pen * cos_s;
      var below_crust = false;
      if (i > 0u) {
        below_crust = kindOf(i - 1u) == CRUST;
      }
      let weak = k == FACET || k == HOAR || below_crust || rho <= mass_above / thick_above - P(35u);
      if (weak && thick_above <= 1.2 * cos_s && deff >= 0.05) {
        let v2 = st / (tau + 2.0 * P(22u) * skf / (PI * deff));
        if (v2 < sk_min) {
          sk_min = v2;
          sk_j = ii;
          sk_thick = thick_above;
        }
      }
    }
    mass_above += m;
    thick_above += g(F_DZ, i);
    ii -= 1;
  }
  out[0] = sn_min;
  out[6] = sk_min;
  out[28] = young_min;
  out[29] = young_thick;
  out[30] = mid_min;
  out[31] = old_min;
  if (sn_j >= 0) {
    let j = u32(sn_j);
    out[1] = sn_thick;
    out[2] = sn_mass;
    out[3] = f32(kindOf(j));
    if (j > 0u) {
      out[4] = f32(kindOf(j - 1u));
    } else {
      out[4] = f32(BASE);
    }
    out[5] = now - g(F_BORN, j);
  }
  if (sk_j >= 0) {
    out[7] = sk_thick;
    out[15] = f32(kindOf(u32(sk_j)));
  }

  // 10. release
  if (P(0u) > 0.0 && sn_j >= 0 && sn_min < P(1u)) {
    let j = u32(sn_j);
    var wet = 0.0;
    for (var i = j; i < n; i++) {
      wet += g(F_LIQ, i);
      svs(7u, sv(7u) + g(F_ICE, i) + g(F_LIQ, i));
    }
    out[8] = sn_mass + g(F_ICE, j) + g(F_LIQ, j);
    out[9] = sn_thick + g(F_DZ, j);
    out[10] = wet;
    n = j;
  }
  // the column's totals
  var hs = 0.0;
  var swe = 0.0;
  var wtop = 0.0;
  var depth = 0.0;
  var ncr = 0.0;
  var dcr = -1.0;
  var year_mass = 0.0;
  ii = i32(n) - 1;
  loop {
    if (ii < 0) {
      break;
    }
    let i = u32(ii);
    let k = kindOf(i);
    if (k == BASE) {
      break;
    }
    if (g(F_DEP, i) >= P(38u)) {
      year_mass += g(F_ICE, i) + g(F_LIQ, i);
    }
    if (depth < 0.5) {
      wtop += g(F_LIQ, i);
    }
    if (k == CRUST && depth > 0.02 && depth < 2.0) {
      ncr += 1.0;
      if (dcr < 0.0) {
        dcr = depth;
      }
    }
    depth += g(F_DZ, i);
    hs += g(F_DZ, i);
    swe += g(F_ICE, i) + g(F_LIQ, i);
    ii -= 1;
  }
  out[12] = ts;
  out[16] = hs;
  out[17] = swe;
  out[18] = wtop;
  out[19] = ncr;
  out[20] = dcr;
  out[21] = albedo;
  out[22] = f32(n);
  out[26] = year_mass;
  S[base] = f32(n);
}

// the stack from the surface down to the first base layer, as the renderer reads it
fn snapshot(c: u32, h: u32, now: f32) {
  if (h < R.snapOffset || (h - R.snapOffset) % R.snapEvery != 0u) {
    return;
  }
  let idx = (h - R.snapOffset) / R.snapEvery;
  if (idx >= R.nsnap) {
    return;
  }
  let n = u32(round(S[base]));
  let o = (c * R.nsnap + idx) * R.lmax * 6u;
  var k = 0u;
  var ii: i32 = i32(n) - 1;
  loop {
    if (ii < 0 || k >= R.lmax) {
      break;
    }
    let i = u32(ii);
    let kd = kindOf(i);
    let q = o + k * 6u;
    LAY[q] = g(F_DZ, i);
    LAY[q + 1u] = g(F_ICE, i);
    LAY[q + 2u] = g(F_LIQ, i);
    LAY[q + 3u] = g(F_TEM, i);
    LAY[q + 4u] = select(now - g(F_BORN, i), 1e6, kd == BASE);
    LAY[q + 5u] = f32(kd) + 8.0 * round(g(F_CAUSE, i));
    k++;
    if (kd == BASE) {
      break;
    }
    ii -= 1;
  }
  loop {
    if (k >= R.lmax) {
      break;
    }
    let q = o + k * 6u;
    for (var f = 0u; f < 6u; f++) {
      LAY[q + f] = 0.0;
    }
    k++;
  }
}

// ---------------------------------------------------------------- teaching rules (live/teach.py, line for line)
// They stand in for what the study's model can't produce yet. Each runs where the hour's forcing is made, as the
// study makes its forcing outside column.step; with their settings at the defaults nothing here runs.
const EXT: u32 = 16u;
const ALBEDO_TERRAIN: f32 = 0.6;

// teach.slope_sw: the hour's mean shortwave on a slope of the run's angle facing `aspect` degrees from north, from the
// hour's two sun positions (beam where the sun is above the site's horizon and in front of the slope, diffuse by the
// site's sky view, and light reflected from the terrain round it)
fn slopeSw(h: u32, aspect: f32, sin_s: f32, cos_s: f32) -> f32 {
  let a = aspect * PI / 180.0;
  let nx = sin_s * sin(a);
  let ny = sin_s * cos(a);
  let nz = cos_s;
  var tot = 0.0;
  for (var k = 0u; k < 2u; k++) {
    let q = h * EXT + k * 7u;
    let up = Fx[q + 2u];
    if (up <= 0.0) {
      continue;
    }
    var b = 0.0;
    if (Fx[q + 6u] > 0.5) {
      let c = nx * Fx[q] + ny * Fx[q + 1u] + nz * up;
      if (c > 0.0) {
        b = Fx[q + 3u] * c;
      }
    }
    tot += b + Fx[q + 4u] * R.svf + ALBEDO_TERRAIN * Fx[q + 5u] * (1.0 - R.svf);
  }
  return tot / 2.0;
}

// teach.blowing_chance: the chance dry snow is blowing (Li and Pomeroy 1997b)
fn blowingChance(u10: f32, ta: f32, age_h: f32) -> f32 {
  let m = 11.2 + 0.365 * ta + 0.00706 * ta * ta + 0.9 * log(max(age_h, 1.0));
  let sd = 4.3 + 0.145 * ta + 0.00196 * ta * ta;
  return 1.0 / (1.0 + exp(sqrt(PI) * (m - u10) / sd));
}

// teach.fetch_factor: the share of fully grown transport over a fetch of F m
fn fetchFactor(F: f32) -> f32 {
  return 1.0 + (500.0 / (3.0 * F)) * (exp(-3.0 * F / 500.0) - 1.0);
}

// teach.drift_hour: kg per m2 of slope the wind lays on (+) or strips from (-) the slope this hour, from the column
// as it stands before the hour (its surface stands for the windward slope's), the wind's speed and direction, and the
// way the slope faces
fn windDrift(h: u32, now: f32, ta: f32, u10: f32) -> f32 {
  let n = u32(round(S[base]));
  if (n == 0u || u10 < P(54u)) {
    return 0.0;
  }
  let top = n - 1u;
  let k = kindOf(top);
  if (!(k == NEW || k == WIND) || g(F_LIQ, top) > 0.0 || g(F_ICE, top) / max(g(F_DZ, top), 1e-9) > P(24u)) {
    return 0.0;
  }
  var aspect = P(51u);
  if (aspect < 0.0) {
    aspect = R.faces;
  }
  let a = aspect * PI / 180.0;
  let te = Fx[h * EXT + 14u];
  let tn = Fx[h * EXT + 15u];
  let nrm = sqrt(te * te + tn * tn);
  if (nrm <= 0.0) {
    return 0.0;
  }
  let w = -(te * sin(a) + tn * cos(a)) / nrm; // + windward, - lee
  let c = (te * cos(a) - tn * sin(a)) / nrm; // across the slope
  let q = blowingChance(u10, ta + P(11u), now - sv(1u)) * pow(u10, 3.8) / 233847.0 * fetchFactor(P(55u));
  let e = q * 3600.0 / P(56u);
  return -w * e + P(57u) * abs(c) * e; // lee and windward, and cross-loading behind the slope's ribs
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let c = gid.x;
  if (c >= R.cols) {
    return;
  }
  base = c * STRIDE;
  pbase = c * NP;
  for (var k = 0u; k < R.hc; k++) {
    let h = R.h0 + k;
    let fo = h * 9u;
    let scale = P(37u);
    let now = f32(h);
    var sw = Fo[fo + 4u];
    if (R.hasExt == 1u && P(51u) >= 0.0) {
      sw = slopeSw(h, P(51u), R.sin_s, R.cos_s); // the slope turned to face another way
    }
    var drift = Fo[fo + 8u] * scale * P(P_SHARE);
    if (R.hasExt == 1u && P(53u) > 0.0) {
      drift += windDrift(h, now, Fo[fo], Fo[fo + 3u]); // the teaching wind rule: wind loading
    }
    step(now, Fo[fo], Fo[fo + 1u], Fo[fo + 2u], Fo[fo + 3u], sw, Fo[fo + 5u], Fo[fo + 6u] * scale, Fo[fo + 7u] * scale, drift,
         R.sin_s, R.cos_s, R.skf);
    let ob = (h * R.cols + c) * NOUT;
    for (var i = 0u; i < NOUT; i++) {
      O[ob + i] = out[i];
    }
    if (c < R.snapcols) {
      snapshot(c, h, now);
    }
  }
}
