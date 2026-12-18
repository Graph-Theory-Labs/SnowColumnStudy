"""Teaching rules for the Snow Column Demonstration's walk-through.

The course needs four things the study's model can't produce accurately yet, so these rules stand in for them: wind loading,
which way a slope faces, surface hoar, and cracks that spread. The study's model (sim/column.py) leaves the first two
to its forcing and has no rule for the fourth; its hoar rule is behind a switch and grows too little frost. These are
the rules the walk-through runs instead, each kept simple and taken from published work, and each run where the hour's
forcing is made (here, for the CPU runs that check the GPU; column.wgsl and loadtest.wgsl on the GPU), so the study's
own runs never meet them. Every setting is in column.PARAMS (51 on), at a default that changes nothing.

- **Which way the slope faces** (``aspect_deg``): the sun on a slope of the run's angle facing any way, from the hour's
  two sun positions, beam, diffuse and global light as forcing.slope_shortwave takes them, with the site's own horizon
  and sky view kept (the terrain round the place doesn't turn with the slope). The wind rule reads the aspect too.
- **Wind loading** (``wind_load``): see ``drift_hour``: snow blown off the windward side laid on a lee slope, and a
  windward slope stripped, by how squarely the wind meets it.
- **Surface hoar**: column.py's own rule with its switch on and ``hoar_gain`` on the frost that grows it.
- **Cracks that spread**: crack.py (the load test's propagation), not a forcing.
"""

from __future__ import annotations

import math

import numpy as np

EXT = 16  # floats per hour: for each of the hour's two sun positions east, north, up, beam (normal, with the site's gain), diffuse, global, seen (1 above the site's horizon); then the wind's direction (towards east, towards north)
SUB = 2
ALBEDO_TERRAIN = 0.6  # forcing.ALBEDO_TERRAIN


def ext_hour(sh: dict, site, h: int) -> np.ndarray:
    """The hour's light and wind direction as the GPU needs them to put the sun on any slope at the site."""
    v = np.zeros(EXT, np.float32)
    vec, dni, dif, glob, az = sh["vec"][h], sh["dni"][h], sh["dif"][h], sh["glob"][h], sh["az"][h]
    for s in range(SUB):
        up = float(vec[s, 2])
        horiz = math.sqrt(max(1.0 - up * up, 1e-12))
        seen = 1.0 if (up > 0.0 and up / horiz > float(site.tan_h[az[s]])) else 0.0
        v[s * 7: s * 7 + 7] = (vec[s, 0], vec[s, 1], up, float(dni[s]) * site.gain, dif[s], glob[s], seen)
    wd = sh["wdir"][h // 3]
    v[14], v[15] = wd[0], wd[1]
    return v


def slope_normal(aspect_deg: float, sin_s: float, cos_s: float) -> tuple[float, float, float]:
    a = math.radians(aspect_deg)
    return sin_s * math.sin(a), sin_s * math.cos(a), cos_s


def slope_sw(x: np.ndarray, aspect_deg: float, sin_s: float, cos_s: float, svf: float) -> tuple[float, float]:
    """Mean shortwave over the hour on a slope facing ``aspect_deg`` (W per m2 of slope) and its beam part:
    forcing.slope_shortwave with the slope's own normal and the site's horizon (``seen``) and sky view."""
    nx, ny, nz = slope_normal(aspect_deg, sin_s, cos_s)
    tot = beam = 0.0
    x = x.astype(np.float64)
    for s in range(SUB):
        e, n, u, dn, df, gl, seen = x[s * 7: s * 7 + 7]
        if u <= 0.0:
            continue
        b = 0.0
        if seen > 0.5:
            c = nx * e + ny * n + nz * u
            if c > 0.0:
                b = dn * c
        beam += b
        tot += b + df * svf + ALBEDO_TERRAIN * gl * (1.0 - svf)
    return tot / SUB, beam / SUB


# the column's kinds (column.py)
NEW, WIND, WET, CRUST, BASE = 0, 2, 4, 5, 6


def blowing_chance(u10: float, ta: float, age_h: float) -> float:
    """The chance that dry snow is blowing at a 10 m wind u10 (m/s), with the air at ta (C) and the snow age_h hours
    old (Li and Pomeroy 1997b, J. Geophys. Res. 102, 21955, as the VIC model codes it): 1/(1 + exp(sqrt(pi)(m - u10)/s)),
    m = 11.2 + 0.365 ta + 0.00706 ta^2 + 0.9 ln(age), s = 4.3 + 0.145 ta + 0.00196 ta^2."""
    m = 11.2 + 0.365 * ta + 0.00706 * ta * ta + 0.9 * math.log(max(age_h, 1.0))
    sd = 4.3 + 0.145 * ta + 0.00196 * ta * ta
    return 1.0 / (1.0 + math.exp(math.sqrt(math.pi) * (m - u10) / sd))


def fetch_factor(fetch_m: float) -> float:
    """The share of fully grown transport over a fetch (the VIC model's form of Pomeroy and Gray's): 1 + (500/3F)(exp(-3F/500) - 1)."""
    return 1.0 + (500.0 / (3.0 * fetch_m)) * (math.exp(-3.0 * fetch_m / 500.0) - 1.0)


def drift_hour(col: dict, x: np.ndarray, f, P, site, now: float) -> float:
    """kg per m2 of slope the wind lays on (+) or strips from (-) the slope this hour: SNOWPACK's virtual slopes
    (Lehning and others 1999; Lehning and Fierz 2008), a windward slope eroded and its snow laid on the lee slope
    opposite at the same mass per square metre over 70 m, with the wind's angle to the slope weighting it (cos of the
    wind's direction against the way the slope faces: +1 straight up the slope, windward; -1 straight down it, lee;
    0 across it, as MicroMet weights it, Liston and others 2007). Wind across a slope cross-loads it: it fills the lee
    of the ribs and gullies running down it (Mott and others 2010 saw a cross-loaded slope fill that way, patchily),
    here a share ``wind_cross`` of the transport by the sine of the same angle: a slope square across the wind gains
    half what a lee slope does.

    How much blows: Tabler's (2003) transport, U^3.8/233847 kg per metre of width a second, times the chance that the
    snow is blowing at all (Li and Pomeroy 1997b), times the fetch's share, over the 70 m. Whether it can: the slope's
    own surface stands for the windward one (same weather): dry new or wind-packed snow no denser than the step lets
    the wind strip (column.PARAMS erode_rho), nothing below ``wind_u_t``. The snow laid takes the column's wind-moved
    snow path (column.step's drift: a wind slab of at least drift_rho, then packed by the wind as any surface snow)."""
    ta, rh, pa, u10, sw, lw, snow, rain, dr = f
    n = int(col["nn"][0])
    if n == 0 or u10 < P[54]:
        return 0.0
    top = n - 1
    k = int(col["kind"][top])
    if k not in (NEW, WIND) or col["liq"][top] > 0.0 or col["ice"][top] / max(col["dz"][top], 1e-9) > P[24]:
        return 0.0
    aspect = P[51] if P[51] >= 0.0 else site.faces
    a = math.radians(aspect)
    te, tn = float(x[14]), float(x[15])
    norm = math.hypot(te, tn)
    if norm <= 0.0:
        return 0.0
    w = -(te * math.sin(a) + tn * math.cos(a)) / norm  # the wind's from-direction against the facing: + windward, - lee
    c = (te * math.cos(a) - tn * math.sin(a)) / norm  # how far it blows across the slope (sine of the same angle)
    age = now - float(col["sv"][1])
    q = blowing_chance(u10, ta + P[11], age) * u10 ** 3.8 / 233847.0 * fetch_factor(P[55])
    e = q * 3600.0 / P[56]
    # cross-loading: wind across the slope fills the lee of its ribs and gullies, a share P[57] of it
    return -w * e + P[57] * abs(c) * e
