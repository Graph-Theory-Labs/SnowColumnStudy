"""Crack propagation in a weak layer, as run by the load test (src/loadtest.wgsl). This CPU version is for the checks.

The study's column rates whether a layer holds its load but has no rule for a crack spreading. This adds one:

1. **Critical crack length** (``critical_length``): Gaume and others (2017, Eq. 9), as SNOWPACK computes it
   (Richter and others 2019):
       r_c = Lambda * (-tau_g + sqrt(tau_g^2 + 2 sigma_n (tau_p - tau_g))) / sigma_n
   tau_g = rho g D sin(psi) and sigma_n = rho g D cos(psi) are the slab's shear and normal stress (D its thickness
   normal to the slope, rho its mean density), and tau_p is the weak layer's shear strength, from the model. Lambda
   = sqrt(E' D F_wl), with E' = E / (1 - nu^2), nu = 0.2, E = 5.07e9 (rho/917)^5.13 Pa (Scapozza 2004) and F_wl =
   4.6e-9 ((rho_wl/917)(gs/0.00125))^-2 m/Pa (Richter and others 2019, Eq. 9). As in SNOWPACK, r_c is 0 if the slab
   alone exceeds the strength, and 3 m for slabs under 10 cm or lengths over 3 m.
2. **Crack length from a person** (``initiation_length``): Gaume and Reuter (2017). Föhn's (1987) line load R adds
   shear 2R cos(a) sin(a)^2 sin(a + psi) / (pi D) at angle a between the surface and the line to the point (D is
   the depth below the skis). The layer fails where that plus the slab's own shear exceeds its strength, over l = D
   (1/tan a1 - 1/tan a2). The crack spreads once l reaches r_c; ``prop_line`` is the load that does it. Loads: 780
   N/m standing, 1,950 weighting the skis, 3,900 jumping. The model's own skier is 500.
3. **Whether the slab slides** (``SLIDE_DEG``): on slopes over about 30 degrees for persistent weak layers (facets,
   surface hoar) and 37 for storm snow (van Herwijnen and Heierli 2009; van Herwijnen and others 2016). Below that
   the layer collapses with a whumpf and nothing slides. A crack started on gentle ground can still run into a
   steeper slope and release it.
4. **Slab drop** (``COLLAPSE_M``): a few millimetres. Measured: 0.4 to 31 mm, median 3.6 (van Herwijnen and others
   2016); facets 5 to 8 mm and surface hoar 3 to 7 mm (van Herwijnen and others 2010).

The model doesn't carry grain size, so F_wl uses a typical size for each kind (``GRAIN_M``).
"""

from __future__ import annotations

import math

GRAV = 9.81
RHO_ICE = 917.0
NU = 0.2
GS0 = 0.00125  # m: Richter and others' (2019) reference grain size
F_A, F_B = 4.6e-9, -2.0  # their compliance law's coefficient (m/Pa) and exponent
RC_MAX = 3.0  # m: SNOWPACK's cap
NEW, ROUND, WIND, FACET, WET, CRUST, BASE, HOAR = 0, 1, 2, 3, 4, 5, 6, 7
# grain size by kind (m): facets 1.5 to 2.5 mm (van Herwijnen and others 2010); buried surface hoar about 4 to 10 mm
# (Jamieson and Schweizer 2000); storm and settled snow finer
GRAIN_M = {NEW: 0.001, ROUND: 0.0005, WIND: 0.0005, FACET: 0.002, WET: 0.001, HOAR: 0.005}
SLIDE_DEG = {FACET: 30.0, HOAR: 30.0}  # persistent weak layers; the rest (storm snow) 37
SLIDE_DEG_STORM = 37.0
COLLAPSE_M = {FACET: 0.006, HOAR: 0.005}  # the rest 0.002 (van Herwijnen and others 2016: 2.1 mm median where cracks stopped)
COLLAPSE_M_OTHER = 0.002
JUMPING_N_M = 3900.0  # Gaume and Reuter's skier jumping: the heaviest line load a crack is looked for under


def modulus(rho: float) -> float:
    """The slab's elastic modulus (Pa) from its density (Scapozza 2004)."""
    return 5.07e9 * (rho / RHO_ICE) ** 5.13


def critical_length(D: float, rho_slab: float, kind: int, rho_wl: float, tau_p: float, psi: float) -> float:
    """Critical crack length (m) for a slab D thick (normal to the slope) of mean density rho_slab, on a weak layer of
    a given kind, density and shear strength tau_p (Pa).
    """
    if D < 0.1:
        return RC_MAX
    sn = rho_slab * GRAV * D * math.cos(psi)
    tg = rho_slab * GRAV * D * math.sin(psi)
    gs = GRAIN_M.get(kind, 0.001)
    fwl = F_A * ((rho_wl / RHO_ICE) * (gs / GS0)) ** F_B
    lam = math.sqrt(modulus(rho_slab) / (1.0 - NU * NU) * D * fwl)
    arg = tg * tg + 2.0 * sn * (tau_p - tg)
    if arg < 0.0 or sn <= 0.0:
        return 0.0
    rc = lam * (-tg + math.sqrt(arg)) / sn
    return min(max(rc, 0.0), RC_MAX)


def added_shear(a: float, psi: float) -> float:
    """Föhn's angular factor: the person's added shear at angle a (rad) from the surface is 2R/(pi D) times this."""
    return math.cos(a) * math.sin(a) ** 2 * math.sin(a + psi)


def initiation_length(R: float, deff: float, tau_p: float, tau_g: float, psi: float) -> float:
    """Length (m) of the layer that a line load R (N/m) cracks at depth deff below the skis (Gaume and Reuter 2017). 0
    if nothing fails; 1e6 if the slab alone exceeds the strength.
    """
    if deff <= 0.0 or R <= 0.0:
        return 0.0
    need = (tau_p - tau_g) * math.pi * deff / (2.0 * R)
    if need <= 0.0:
        return 1e6
    peak = _peak(psi)
    if added_shear(peak, psi) < need:
        return 0.0
    lo, hi = 1e-4, peak  # the shallow side: the factor rises with the angle up to the peak
    for _ in range(40):
        m = 0.5 * (lo + hi)
        if added_shear(m, psi) >= need:
            hi = m
        else:
            lo = m
    a1 = hi
    lo, hi = peak, math.pi - 1e-4  # the steep side: it falls from the peak
    for _ in range(40):
        m = 0.5 * (lo + hi)
        if added_shear(m, psi) >= need:
            lo = m
        else:
            hi = m
    a2 = lo
    return deff * (1.0 / math.tan(a1) - 1.0 / math.tan(a2))


def _peak(psi: float) -> float:
    a, b = 1e-3, math.pi - 1e-3
    for _ in range(80):
        m1, m2 = b - 0.618034 * (b - a), a + 0.618034 * (b - a)
        if added_shear(m1, psi) < added_shear(m2, psi):
            a = m1
        else:
            b = m2
    return 0.5 * (a + b)


def prop_line(rc: float, deff: float, tau_p: float, tau_g: float, psi: float, rmax: float = JUMPING_N_M) -> float:
    """Smallest line load (N/m) whose crack reaches rc; -1 if not up to rmax."""
    if initiation_length(rmax, deff, tau_p, tau_g, psi) < rc:
        return -1.0
    lo, hi = 0.0, rmax
    for _ in range(30):
        m = 0.5 * (lo + hi)
        if initiation_length(m, deff, tau_p, tau_g, psi) >= rc:
            hi = m
        else:
            lo = m
    return hi


def slide_deg(kind: int) -> float:
    return SLIDE_DEG.get(kind, SLIDE_DEG_STORM)


def collapse_m(kind: int) -> float:
    return COLLAPSE_M.get(kind, COLLAPSE_M_OTHER)
