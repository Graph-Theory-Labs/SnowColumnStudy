"""Teaching rules: stand-ins for things the course needs and the study's model can't do well yet. They are simple,
taken from published work, and never used in the study's own runs. Their settings are in column.PARAMS from 51 on
and change nothing by default. column.wgsl has the same rules.

- **Aspect** (``aspect_deg``): the sun on a slope facing any direction, keeping the site's own horizon and sky
  view.
- **Wind loading** (``wind_load``): snow moved from windward to lee slopes; see ``drift_hour``.
- **Surface hoar**: the model's own rule, with ``hoar_gain`` on the frost.
- **Crack propagation**: see crack.py.
"""

from __future__ import annotations

import math

import numpy as np

EXT = 16  # floats per hour: for each of two sun positions: east, north, up, beam (normal, with the site's gain), diffuse, global, 1 if above the site's horizon; then the wind's direction (east, north)
SUB = 2
ALBEDO_TERRAIN = 0.6  # forcing.ALBEDO_TERRAIN


def ext_hour(sh: dict, site, h: int) -> np.ndarray:
    """The hour's sun and wind direction, as the GPU needs them for any aspect."""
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
    """Mean shortwave over the hour on a slope facing ``aspect_deg`` (W/m2 of slope), and its beam part. As
    forcing.slope_shortwave, but with the slope's own normal.
    """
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
    """Chance that dry snow is blowing at a 10 m wind u10 (m/s), air at ta (C) and snow age_h hours old (Li and
    Pomeroy 1997b, as coded in VIC): 1/(1 + exp(sqrt(pi)(m - u10)/s)), m = 11.2 + 0.365 ta + 0.00706 ta^2 + 0.9
    ln(age), s = 4.3 + 0.145 ta + 0.00196 ta^2.
    """
    m = 11.2 + 0.365 * ta + 0.00706 * ta * ta + 0.9 * math.log(max(age_h, 1.0))
    sd = 4.3 + 0.145 * ta + 0.00196 * ta * ta
    return 1.0 / (1.0 + math.exp(math.sqrt(math.pi) * (m - u10) / sd))


def fetch_factor(fetch_m: float) -> float:
    """Share of full transport reached over a fetch F (Pomeroy and Gray, as in VIC): 1 + (500/3F)(exp(-3F/500) - 1)."""
    return 1.0 + (500.0 / (3.0 * fetch_m)) * (math.exp(-3.0 * fetch_m / 500.0) - 1.0)


def drift_hour(col: dict, x: np.ndarray, f, P, site, now: float) -> float:
    """kg/m2 of snow the wind lays on (+) or strips from (-) the slope this hour.

    Follows SNOWPACK's virtual slopes (Lehning and others 1999; Lehning and Fierz 2008): snow eroded from a
    windward slope lands on the lee slope opposite, over 70 m. The amount is weighted by the cosine of the angle
    between the wind and the slope's aspect (MicroMet, Liston and others 2007). Wind blowing across the slope fills
    the lee of its ribs and gullies (Mott and others 2010); that adds a share ``wind_cross`` of the transport.

    Transport is Tabler's (2003) U^3.8/233847 kg per meter of width a second, times the chance that snow is blowing
    (Li and Pomeroy 1997b), times the fetch factor. Only dry new or wind-packed snow no denser than erode_rho can
    move, and only above ``wind_u_t``. The slope's own surface stands in for the windward one.
    """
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
    # wind across the slope: a share P[57] of the transport
    return -w * e + P[57] * abs(c) * e
