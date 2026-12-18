"""Bake the snow model's own layers, step by step, for the snow block demo, and its report card.

    python -I web/snowblock/bake.py

(from the avalanche study's root, in the study's Python environment, with numba, matplotlib and pyproj). It runs the study's layered column (``sim/column.py``, through
``sim/layers.trace``) exactly as ``sim/layer_cases.py`` sets up its three recorded cases, with the
record's weather from its start in 2006. Nothing in the model is changed or re-implemented here.

- ``edith``: a slope like the one that released at the top of Edith Creek Basin on 18 December 2007,
  every hour from 1 November to 24 December 2007, in ten conditions: as it happened, one of the
  model's settings changed (the ones ``sim/layer_sensitivity.py`` varies), or a slope nearby that
  faces another way.
- ``paradise``: a flat column at Paradise's snow station, once a day (08 UTC, when the station's day
  starts) for each of the 19 winters, beside the station's measured snow depth and snow water.
- ``crown``: the release area at the crown of the Ingraham Direct avalanche of 5 June 2010, every
  hour from 20 May to 8 June 2010: as built, and with the changes ``layer_sensitivity.py`` tried
  (twice or three times the snowfall, all of the transport model's wind-moved snow).

Writes ``public/data/manifest.json`` (the cases, and the report card gathered from the study's own
result files in ``out/sim``) and one ``<id>.bin.gz`` per condition: for every step, the model's
diagnostics, the weather and the measurements, then the layer stack from the snow surface down to
the first base layer (thickness, ice, water, temperature, age, kind).

It also writes ``checks/reference.json``: at chosen hours on the sloped cases, the model's lowest
natural and skier indices as it recorded them, and the loads that bring the weakest layer to an
index of 1, worked out with the model's own strength law (``column.shear_strength``). The browser's
load test must give the same numbers.
"""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "sim"))
sys.path.insert(0, str(ROOT / "scripts"))
import column as C  # noqa: E402
import layer_cases as LC  # noqa: E402
import layers as L  # noqa: E402
import pra  # noqa: E402
import terrain as T  # noqa: E402
from crust_check_snotel import read_station  # noqa: E402

OUT = HERE / "public" / "data"
CHECKS = HERE / "checks"
SIM = ROOT / "out" / "sim"

# per-step fields, in this order
STEP_FIELDS = ("natural_min", "natural_slab_m", "natural_kind", "natural_age_h", "skier_min", "skier_slab_m", "skier_kind", "released_kg_m2", "released_m",
               "t_surface_c", "depth_m", "water_kg_m2", "t_air_c", "rh", "wind_m_s", "sw_w_m2", "lw_w_m2", "snowfall_kg_m2", "rain_kg_m2", "drift_kg_m2",
               "beam_w_m2", "sun_east", "sun_north", "sun_up", "wind_to_east", "wind_to_north", "n_layers", "storm_snow_min", "mid_min", "old_min",
               "measured_depth_m", "measured_water_kg_m2", "cloud_frac")
LAYER_FIELDS = ("thick_m", "ice_kg_m2", "water_kg_m2", "temp_c", "age_h", "kind_and_cause")
STRENGTH_PARAMS = ("slab_min_m", "wet_strength", "index_mass", "skier_load", "norm_load", "dense_scale", "sinter_from_d", "sinter_to_d", "ski_pen", "contrast",
                   "facet_load", "facet_cap", "sn_release")

EDITH = [
    ("asis", "As it happened", {}, "edith"),
    ("colder", "2 °C colder air", {"t_offset": -2.0}, "edith"),
    ("warmer", "2 °C warmer air", {"t_offset": 2.0}, "edith"),
    ("less", "Half the snowfall", {"precip_scale": 0.5}, "edith"),
    ("more", "50% more snowfall", {"precip_scale": 1.5}, "edith"),
    ("nofacets", "No facets", {"facets": 0.0}, "edith"),
    ("calm", "Snow falls as in calm air", {"new_wind_max": 0.0}, "edith"),
    ("nopack", "No wind packing", {"wind_pack": 0.0}, "edith"),
    ("north", "A north-facing slope nearby", {}, "north"),
    ("south", "A south-facing slope nearby", {}, "south"),
]
# id, name, settings, share of the transport model's wind-moved snow
CROWN = [
    ("crown", "As built", {}, 0.0),
    ("crown-x2", "Twice the snowfall", {"precip_scale": 2.0}, 0.0),
    ("crown-x3", "Three times the snowfall", {"precip_scale": 3.0}, 0.0),
    ("crown-drift", "All of the wind-moved snow", {}, 1.0),
]


def edith_site(kind: str, g: T.Grid) -> tuple[dict, dict]:
    px, py = LC.utm(LC.PARADISE[0], LC.PARADISE[1])
    if kind == "edith":
        x, y, z, sl, asp, dist, n = LC.match_slope(g, px, py + 900.0, 1800.0, 1804.0, 85.0, 45.0)
    elif kind == "north":
        x, y, z, sl, asp, dist, n = LC.match_slope(g, px, py + 900.0, 3000.0, 1800.0, 0.0, 40.0)
    else:
        x, y, z, sl, asp, dist, n = LC.match_slope(g, px, py + 900.0, 3000.0, 1800.0, 180.0, 40.0)
    st = LC.one_site(g, x, y, sl, asp, z, 0.6)  # the free-air wind's share outside the wind grid, as layer_cases.py edith uses
    return st, {"height_m": z, "slope_deg": sl, "faces_deg": asp, "sky_seen": float(st["svf"][0]), "x": float(x), "y": float(y)}


def stack_top_down(sn: dict, h: int) -> list[tuple]:
    """The snapshot's layers from the surface down, ending with the first base layer."""
    rows = []
    for k in range(len(sn["ice"]) - 1, -1, -1):
        rows.append((float(sn["dz"][k]), float(sn["ice"][k]), float(sn["liq"][k]), float(sn["tem"][k]), float(h - sn["born"][k]) if sn["kind"][k] != C.BASE else 1e6,
                     float(int(sn["kind"][k]) + 8 * int(sn["cause"][k]))))
        if sn["kind"][k] == C.BASE:
            break
    return rows


def rated(rows: list[tuple], P: np.ndarray, sin_s: float, cos_s: float, skf: float):
    """Section 9 of ``column.step`` on a stack given top down: the layers the model rates, and each one's numbers."""
    n = len(rows)
    skier = P[C.PARAMS["skier_load"][0]]
    pen = 0.0
    if P[34] > 0.0 and cos_s > 0.0:
        mm = dd = 0.0
        for i in range(n):
            dz, ice, liq, tem, age, code = rows[i]
            if int(code) % 8 == C.BASE or dd >= 0.3 * cos_s:
                break
            mm += ice + liq
            dd += dz
        if dd > 0.0:
            pen = min(42.4 / (mm / dd), 0.6)
    out = []
    mass_above = thick_above = 0.0
    hs = 0.0  # the seasonal snow's depth, which surface hoar's strength law reads
    for i in range(n):
        if int(rows[i][5]) % 8 == C.BASE:
            break
        hs += rows[i][0]
    for i in range(n):
        dz, ice, liq, tem, age, code = rows[i]
        kind = int(code) % 8
        if kind == C.BASE:
            break
        m = ice + liq
        if i > 0 and kind != C.CRUST and sin_s > 0.0 and thick_above >= P[2] and (mass_above <= P[20] or (kind == C.FACET and P[39] > 0.0)):
            rho = ice / max(dz, 1e-9)
            below = int(rows[i + 1][5]) % 8 if i + 1 < n else C.BASE
            deff = thick_above - pen * cos_s
            weak = kind == C.FACET or kind == C.HOAR or below == C.CRUST or rho <= mass_above / thick_above - P[35]
            rec = {"i": i, "load": mass_above + 0.5 * m, "rho": rho, "kind": kind, "age": age, "theta": 100.0 * liq / (C.RHO_W * max(dz, 1e-9)),
                   "skier": bool(weak and thick_above <= 1.2 * cos_s and deff >= 0.05), "deff": deff, "top_m": thick_above,
                   "slab_cm": 100.0 * thick_above / cos_s, "hs_cm": 100.0 * hs / cos_s, "thick_cm": 100.0 * dz, "t_c": tem}
            s, tau = strength_stress(rec, 0.0, P, sin_s, cos_s)
            rec["natural"] = s / tau
            rec["skier_index"] = s / (tau + 2.0 * skier * skf / (np.pi * deff)) if rec["skier"] else None
            rec["strength"], rec["tau"] = s, tau
            out.append(rec)
        mass_above += m
        thick_above += dz
    return out


def strength_stress(rec: dict, extra: float, P, sin_s: float, cos_s: float) -> tuple[float, float]:
    """A rated layer's strength and shear stress (Pa) with ``extra`` kg per m2 of slope on top (see the README)."""
    load = rec["load"] + extra
    tau = load * C.GRAV * sin_s
    s = C.shear_strength(rec["rho"], rec["kind"], rec["age"], rec["theta"], load * C.GRAV * cos_s, load * C.GRAV / cos_s / 1000.0, P,
                         rec["slab_cm"], rec["hs_cm"], rec["thick_cm"], rec["t_c"])
    return s, tau


# the extra weights tried before the bisection, kg per m2 of slope: 0 and 64 steps from 1 to 4,096, evenly in the logarithm
WEIGHTS = [0.0] + [float(2.0 ** (12.0 * k / 63.0)) for k in range(64)]


def breaking_weight(rows, P, sin_s, cos_s, skf) -> tuple[float, int]:
    best, where = -1.0, -1
    for rec in rated(rows, P, sin_s, cos_s, skf):
        hit = -1.0
        for k, q in enumerate(WEIGHTS):
            s, tau = strength_stress(rec, q, P, sin_s, cos_s)
            if s / tau <= 1.0:
                if k == 0:
                    hit = 0.0
                    break
                lo, hi = WEIGHTS[k - 1], q
                for _ in range(24):
                    mid = 0.5 * (lo + hi)
                    sm, tm = strength_stress(rec, mid, P, sin_s, cos_s)
                    if sm / tm <= 1.0:
                        hi = mid
                    else:
                        lo = mid
                hit = hi
                break
        if hit >= 0.0 and (best < 0.0 or hit < best):
            best, where = hit, rec["i"]
    return best, where


def breaking_line_load(rows, P, sin_s, cos_s, skf) -> tuple[float, int]:
    best, where = -1.0, -1
    for rec in rated(rows, P, sin_s, cos_s, skf):
        if not rec["skier"]:
            continue
        f = max(rec["strength"] - rec["tau"], 0.0) * np.pi * rec["deff"] / (2.0 * skf)
        if best < 0.0 or f < best:
            best, where = f, rec["i"]
    return best, where


class Baker:
    def __init__(self, sh: dict):
        self.sh = sh
        self.blobs: list[tuple[str, np.ndarray, np.ndarray]] = []  # id, per-step fields, layer stacks (ragged until padded)
        self.reference: dict = {}

    def hourly(self, tr: dict, a: int, b: int, stacks: list[list[tuple]]) -> np.ndarray:
        """Per-step fields for hourly steps a..b (model hours)."""
        o, m = tr["out"][a:b], tr["met"][a:b]
        sh = self.sh
        f = np.full((b - a, len(STEP_FIELDS)), np.nan, np.float32)
        f[:, 0], f[:, 1], f[:, 2], f[:, 3] = o[:, 0], o[:, 1], o[:, 3], o[:, 5]
        f[:, 4], f[:, 5], f[:, 6] = o[:, 6], o[:, 7], o[:, 15]
        f[:, 7], f[:, 8], f[:, 9], f[:, 10], f[:, 11] = o[:, 8], o[:, 9], o[:, 12], o[:, 16], o[:, 17]
        f[:, 12:21] = m[:, [0, 1, 2, 3, 4, 5, 6, 7, 8]]
        f[:, 21:24] = sh["vec"][a:b].mean(axis=1)
        f[:, 24:26] = sh["wdir"][np.arange(a, b) // 3]
        f[:, 26] = [len(s) for s in stacks]
        f[:, 27], f[:, 28], f[:, 29] = o[:, 28], o[:, 30], o[:, 31]
        f[:, 32] = sh["cloud"][np.arange(a, b) // 3]
        return f

    def daily(self, tr: dict, hours: np.ndarray, stacks: list[list[tuple]]) -> np.ndarray:
        """Per-step fields for daily steps at the given model hours (08 UTC): the model's state at the hour, the day's weather after it."""
        o, m = tr["out"], tr["met"]
        sh = self.sh
        f = np.full((len(hours), len(STEP_FIELDS)), np.nan, np.float32)
        for k, h in enumerate(hours):
            d = slice(h, min(h + 24, len(o)))
            f[k, 0], f[k, 1], f[k, 2], f[k, 3] = o[h, 0], o[h, 1], o[h, 3], o[h, 5]
            f[k, 4], f[k, 5], f[k, 6] = o[h, 6], o[h, 7], o[h, 15]
            f[k, 7], f[k, 8] = o[d, 8].sum(), o[d, 9].max()
            f[k, 9], f[k, 10], f[k, 11] = o[h, 12], o[h, 16], o[h, 17]
            f[k, 12], f[k, 13], f[k, 14] = m[d, 0].mean(), m[d, 1].mean(), m[d, 2].max()
            f[k, 15], f[k, 16] = m[d, 3].mean(), m[d, 4].mean()
            f[k, 17], f[k, 18], f[k, 19] = m[d, 5].mean(), m[d, 6].mean(), m[d, 7].mean()  # mean rates over the day
            noon = min(h + 12, len(o) - 1)  # 20 UTC: local noon
            f[k, 20] = m[noon, 8]
            f[k, 21:24] = sh["vec"][noon].mean(axis=0)
            f[k, 24:26] = sh["wdir"][noon // 3]
            f[k, 26] = len(stacks[k])
            f[k, 27], f[k, 28], f[k, 29] = o[h, 28], o[h, 30], o[h, 31]
            f[k, 32] = sh["cloud"][noon // 3]
        return f

    def add(self, cid: str, fields: np.ndarray, stacks: list[list[tuple]]):
        self.blobs.append((cid, fields, stacks))

    def reference_hours(self, cid: str, fields: np.ndarray, stacks, P, sin_s, cos_s, skf, hours):
        ref = []
        for h in hours:
            if fields[h, 7] > 0:
                continue
            r = rated(stacks[h], P, sin_s, cos_s, skf)
            sn = min((x["natural"] for x in r), default=99.0)
            sk = min((x["skier_index"] for x in r if x["skier_index"] is not None), default=99.0)
            qw, qi = breaking_weight(stacks[h], P, sin_s, cos_s, skf)
            fl, fi = breaking_line_load(stacks[h], P, sin_s, cos_s, skf)
            ref.append({"step": int(h), "model_natural_min": float(fields[h, 0]), "model_skier_min": float(fields[h, 4]), "natural_min": sn, "skier_min": sk,
                        "break_weight_kg_m2": qw, "break_weight_layer": qi, "break_line_load_n_m": fl, "break_line_load_layer": fi})
            if not (abs(sn - fields[h, 0]) <= 1e-4 * max(1.0, abs(sn)) and abs(sk - fields[h, 4]) <= 1e-4 * max(1.0, abs(sk))):
                print(f"  {cid} step {h}: my rating {sn:.5f}/{sk:.5f} against the model's {fields[h, 0]:.5f}/{fields[h, 4]:.5f}", flush=True)
        self.reference[cid] = ref

    def write(self) -> int:
        lmax = max(max(len(s) for s in st) for _, _, st in self.blobs)
        sizes = {}
        for cid, fields, stacks in self.blobs:
            lay = np.zeros((len(stacks), lmax, len(LAYER_FIELDS)), np.float32)
            for k, s in enumerate(stacks):
                lay[k, : len(s)] = s
            blob = fields.astype(np.float32).tobytes() + lay.tobytes()
            (OUT / f"{cid}.bin.gz").write_bytes(gzip.compress(blob, 9))
            sizes[cid] = len(blob)
            print(f"  {cid}: {len(stacks)} steps, {len(blob) / 1e6:.1f} MB raw, {(OUT / f'{cid}.bin.gz').stat().st_size / 1e6:.2f} MB gzipped", flush=True)
        self.sizes = sizes
        return lmax


def condition(cid, name, over, info, P, start, steps, step_h, released, mark_step=-1, measured=False) -> dict:
    ps = np.radians(info["slope_deg"])
    return {"id": cid, "name": name, "settings": over, "site": info, "sin_slope": float(np.sin(ps)), "cos_slope": float(np.cos(ps)),
            "skier_factor": float(C.skier_factor(info["slope_deg"])) if info["slope_deg"] > 0 else 0.0,
            "file": f"{cid}.bin.gz", "start_utc": start, "steps": int(steps), "step_h": step_h, "mark_step": int(mark_step), "measured": measured,
            "params": {k: float(P[C.PARAMS[k][0]]) for k in STRENGTH_PARAMS}, "released": released}


def iso(sh, h: int) -> str:
    return str((sh["time"][0] + np.timedelta64(int(h), "h")).astype("datetime64[m]"))


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    CHECKS.mkdir(parents=True, exist_ok=True)
    sh = L.shared()
    g = T.load10()
    bk = Baker(sh)
    cases = []

    # ---------------------------------------------------------------- Edith Creek
    a, h1, mark = LC.hour_of(sh, "2007-11-01T00:00"), LC.hour_of(sh, "2007-12-24T00:00"), LC.hour_of(sh, "2007-12-18T22:00")
    sites = {}
    conds = []
    for cid, name, over, where in EDITH:
        if where not in sites:
            sites[where] = edith_site(where, g)
        st, info = sites[where]
        P = C.params(**over)
        tr = L.trace(sh, st, 0, P, h1=h1, snap_from=a, snap_to=h1, snap_every=1)
        stacks = [stack_top_down(sn, sn["h"]) for sn in tr["snaps"]]
        f = bk.hourly(tr, a, h1, stacks)
        bk.add(cid, f, stacks)
        released = [{"step": int(i), "thick_m": round(float(f[i, 8]), 3)} for i in np.nonzero(f[:, 7] > 0)[0]]
        c = condition(cid, name, over, info, P, iso(sh, a), h1 - a, 1, released, mark - a)
        conds.append(c)
        bk.reference_hours(cid, f, stacks, P, c["sin_slope"], c["cos_slope"], c["skier_factor"], sorted(set(list(range(22, h1 - a, 24)) + [mark - a])))
        print(f"edith {name}: {info['height_m']:.0f} m, {info['slope_deg']:.1f} deg, faces {info['faces_deg']:.0f}", flush=True)
    cases.append({"id": "edith", "name": "A slope like Edith Creek's, Nov–Dec 2007", "verdict": "hit",
                  "report": "On 18 December 2007, about 14:00, a snowshoer released a slab 25 cm thick at the top of Edith Creek Basin (1,804 m, facing east, "
                            "45 degrees) on a failure plane the investigators put at 12 days old (National Park Service).",
                  "report_depth_m": [0.25, 0.25], "report_window_h": [-36, 12], "conditions": conds})

    # ---------------------------------------------------------------- Paradise's snow pillow
    x, y = LC.utm(LC.PARADISE[0], LC.PARADISE[1])
    st = LC.one_site(g, x, y, 0.0, 0.0, LC.PARADISE[2], 0.3)
    P = C.params(release=0.0)
    first = LC.hour_of(sh, "2006-10-01T08:00")
    tr = L.trace(sh, st, 0, P, snap_from=first, snap_to=sh["n_hours"], snap_every=24)
    snaps = {sn["h"]: sn for sn in tr["snaps"]}
    obs = read_station(ROOT / "data" / "snotel" / "679_daily.csv")
    obs_by_day = {str(d): (s, dp / 1000.0) for d, s, dp in zip(obs["date"], obs["swe"], obs["depth"])}
    info = {"height_m": LC.PARADISE[2], "slope_deg": 0.0, "faces_deg": 180.0, "sky_seen": float(st["svf"][0]), "x": float(x), "y": float(y)}
    conds = []
    for yv in range(2006, 2025):
        h0 = LC.hour_of(sh, f"{yv}-10-01T08:00")
        hl = LC.hour_of(sh, f"{yv + 1}-09-30T08:00")
        hours = np.arange(h0, hl + 1, 24)
        hours = hours[hours + 24 <= len(tr["out"])]
        stacks = [stack_top_down(snaps[int(h)], int(h)) for h in hours]
        f = bk.daily(tr, hours, stacks)
        for k, h in enumerate(hours):
            day = str((sh["time"][0] + np.timedelta64(int(h), "h")).astype("datetime64[D]"))
            if day in obs_by_day:
                f[k, 30], f[k, 31] = obs_by_day[day][1], obs_by_day[day][0]
        cid = f"paradise-{yv}"
        bk.add(cid, f, stacks)
        conds.append(condition(cid, f"Winter {yv}–{str(yv + 1)[2:]}", {}, info, P, iso(sh, int(hours[0])), len(hours), 24, [], -1, True))
    print(f"paradise: {len(conds)} winters", flush=True)
    cases.append({"id": "paradise", "name": "Paradise's snow pillow, 19 winters", "verdict": "close",
                  "report": "Paradise SNOTEL 679 (1,570 m, flat ground): the station's measured snow depth and snow water, at the start of each day (USDA NRCS).",
                  "conditions": conds})

    # ---------------------------------------------------------------- the Ingraham Direct crown
    site, tab = L.release_area_sites(g)
    lab, _ = pra.load()
    r, c0 = g.rc(*LC.CROWN_XY)
    ks = site["ks"]
    kset = set(ks.tolist())
    best, bd = None, 1e9
    for dr in range(-8, 9):
        for dc in range(-8, 9):
            v = lab[r + dr, c0 + dc] - 1
            if v >= 0 and np.hypot(dr, dc) < bd and v in kset:
                best, bd = v, np.hypot(dr, dc)
    j = int(np.nonzero(ks == best)[0][0])
    dcol = np.asarray(np.load(L.DRIFT, mmap_mode="r")[:, j], np.float32)
    info = {"height_m": float(tab["z"][best]), "slope_deg": float(tab["slope"][best]), "faces_deg": float(tab["aspect"][best]), "sky_seen": float(site["svf"][j]),
            "release_area": int(best), "x": float(tab["x"][best]), "y": float(tab["y"][best])}
    a, h1, mark = LC.hour_of(sh, "2010-05-20T00:00"), LC.hour_of(sh, "2010-06-08T00:00"), LC.hour_of(sh, "2010-06-05T11:00")
    conds = []
    for cid, name, over, share in CROWN:
        P = C.params(**over)
        tr = L.trace(sh, site, j, P, driftcol=dcol * np.float32(share), h1=h1, snap_from=a, snap_to=h1, snap_every=1)
        stacks = [stack_top_down(sn, sn["h"]) for sn in tr["snaps"]]
        f = bk.hourly(tr, a, h1, stacks)
        bk.add(cid, f, stacks)
        released = [{"step": int(i), "thick_m": round(float(f[i, 8]), 3)} for i in np.nonzero(f[:, 7] > 0)[0]]
        cc = condition(cid, name, {**over, **({"wind_moved_snow": share} if share else {})}, info, P, iso(sh, a), h1 - a, 1, released, mark - a)
        conds.append(cc)
        bk.reference_hours(cid, f, stacks, P, cc["sin_slope"], cc["cos_slope"], cc["skier_factor"], sorted(set(list(range(11, h1 - a, 24)) + [mark - a])))
        print(f"crown {name}: natural index at the hour {f[mark - a, 0]:.2f}, released {[(iso(sh, a + x['step'])[5:13], x['thick_m']) for x in released]}", flush=True)
    cases.append({"id": "crown", "name": "The Ingraham Direct crown, June 2010", "verdict": "miss",
                  "report": "On 5 June 2010 a slab 1 to 2 m deep released from about 3,800 m on the Ingraham Direct, at 04:35 by the seismic record "
                            "(reported to rangers at 04:45) (National Park Service).",
                  "report_depth_m": [1.0, 2.0], "report_window_h": [-48, 24], "conditions": conds})

    lmax = bk.write()
    for case in cases:
        for c in case["conditions"]:
            c["bytes"] = bk.sizes[c["id"]]
    manifest = {
        "made_by": "web/snowblock/bake.py from sim/column.py (the study's layered snow model), run as sim/layer_cases.py runs its cases",
        "local_utc_offset_h": -8, "layers_max": lmax, "step_fields": STEP_FIELDS, "layer_fields": LAYER_FIELDS, "kinds": C.KIND_NAMES,
        "causes": ["", "rain", "sun", "thaw", "placed by hand", "wind"],
        "cases": cases, "report_card": report_card(cases),
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False))
    (CHECKS / "reference.json").write_text(json.dumps({"what": "the model's own indices at chosen steps, and the loads that bring the weakest layer to 1 by column.shear_strength",
                                                       "conditions": bk.reference}, indent=1))
    print(f"layers_max {lmax}; reference steps {sum(len(v) for v in bk.reference.values())}")
    return 0


def report_card(cases: list[dict]) -> dict:
    """The snow model's checks, from the study's own result files (out/sim) and sim/README.md."""
    col = json.loads((SIM / "check-column.json").read_text())
    par = json.loads((SIM / "layers-paradise-lw.json").read_text())
    stk = json.loads((SIM / "stake-check-lw.json").read_text())
    crn = json.loads((SIM / "layers-crown-2010-lw.json").read_text())
    ed = json.loads((SIM / "layers-edith-2007-lw.json").read_text())
    # surface hoar, a rule left off in my model (sim/README.md, "Surface hoar, behind a switch"): its check, and the Edith Creek crust
    hc = json.loads((SIM / "check-column-hoar3.json").read_text())["surface hoar"]
    he = json.loads((SIM / "hoar2-edith-2007.json").read_text())["released"]
    crust_hoar = max(e["most_kg_m2"] for e in he["hoar_on_the_surface"] if "2007-12-06" <= e["start"][:10] <= "2007-12-08")
    day18 = [x for x in ed["released"] if x["day"] == "2007-12-18"][0]
    before = [x for x in ed["released"] if x["day"] in ("2007-12-15", "2007-12-16", "2007-12-17")]
    s = col["sun"]["noon"]
    noon_err = max(abs(v["model_deg"] - v["noon_height_exact_deg"]) for v in s.values())
    crown_variants = {c["id"]: c["released"] for c in cases[2]["conditions"]}
    exact = [
        {"name": "Heat flowing into the snow", "model": f"within {col['conduction']['error_c']:.2f} °C of the exact answer", "against": "a 10 °C drop at the surface, after a day, top 0.6 m (error-function solution)", "verdict": "pass"},
        {"name": "A freezing front in wet snow", "model": f"{col['freezing']['model_m']:.3f} m", "against": f"{col['freezing']['exact_m']:.3f} m after 5 days (Neumann's solution)", "verdict": "pass"},
        {"name": "Energy and water kept", "model": f"{col['budget']['energy_error']:.0e} of the energy and {col['budget']['mass_error']:.0e} of the water unaccounted", "against": "60 days of made-up snow, rain, sun and thaws", "verdict": "pass"},
        {"name": "Three harsh made-up years", "model": f"no bad value in 26,280 hours; {col['rough weather']['lightest_layer_kg_m3']:.0f} to {col['rough weather']['densest_layer_kg_m3']:.0f} kg/m³", "against": "wind stripping and adding snow on a 40° slope", "verdict": "pass"},
        {"name": "Settling", "model": f"{col['settling']['model_kg_m3']:.0f} kg/m³", "against": f"{col['settling']['exact_kg_m3']:.0f} kg/m³: a 100 kg/m³ layer under 160 kg/m² for 48 h, the law integrated finely", "verdict": "pass"},
        {"name": "Stability by hand", "model": f"natural {col['indices']['natural_model']:.4f}, skier {col['indices']['skier_model']:.4f}", "against": f"{col['indices']['natural_exact']:.4f} and {col['indices']['skier_exact']:.4f} worked by hand: 0.5 m slab on new snow at 38°", "verdict": "pass"},
        {"name": "Deep facets", "model": "the same index as by hand under 500, 760 and 1,100 kg/m²", "against": "and level once the slab is heavier than the strength law's data", "verdict": "pass"},
        {"name": "The sun", "model": f"noon heights within {noon_err:.2f}°; a June day's energy {col['sun']['day_energy_model_mj']:.2f} MJ/m²", "against": f"{col['sun']['day_energy_exact_mj']:.2f} MJ/m² at the top of the air", "verdict": "pass"},
        {"name": "A rain crust", "model": f"forms, made by rain, {col['crust']['depth_to_first_crust_m']:.2f} m down", "against": "under exactly the new snow that fell after it (0.25 m)", "verdict": "pass"},
        {"name": "Surface hoar (a rule left off)", "model": f"grows on a clear, calm, humid night and not in wind, saturated or warm air; sun, melt, rain and wind take it; 2 cm of snow buries it; "
                                                          f"natural index {hc['natural_model']:.4f}, skier {hc['skier_model']:.4f} by its strength law",
         "against": f"made-up weather; {hc['natural_exact']:.4f} and {hc['skier_exact']:.4f} worked by hand (Lehning and others 2004)", "verdict": "pass"},
    ]
    m = par["melt_season_loss_rate"]
    measured = [
        {"name": "Settling and density", "case": "paradise", "model": f"{par['bulk_density_model_kg_m3']:.0f} kg/m³; depth {par['depth_bias_dec_mar_m_mean']:+.2f} m", "against": f"{par['bulk_density_obs_kg_m3']:.0f} kg/m³ measured, December to March, 19 winters (Paradise's pillow and depth sensor)", "verdict": "close"},
        {"name": "Spring melt", "case": "paradise", "model": f"loses {100 * m['model_over_pillow']:.0f}% of what the pillow loses; snow gone {par['snow_gone_model_minus_obs_days_mean']:.0f} days late on average", "against": "Paradise's pillow, melt season, 18 winters", "verdict": "too slow"},
        {"name": "Water on 1 April", "case": "paradise", "model": f"{100 * par['apr1_water_model_over_obs']:.0f}% of the pillow's (r {par['apr1_water_correlation']:.2f})", "against": "not a test: the snowfall correction was set partly on this pillow", "verdict": "fitted"},
        {"name": "Winter snow up high", "model": f"measured over model {stk['winter_above_2500m']['measured_over_model']:.2f}; year to year r {stk['winter_above_2500m']['correlation']:.2f}", "against": f"{stk['winter_above_2500m']['n']} stake-winters above 2,500 m on the Nisqually and Emmons glaciers, 2010–2016 (Park Service)", "verdict": "mean only"},
        {"name": "Summer melt up high", "model": "the model's surface melts 1.0 to 1.8 m and, read as a stake, loses 0.1 to 1.0 m", "against": "the stakes above 2,500 m lose 2.1 to 3.0 m of water a summer", "verdict": "too little"},
        {"name": "Wind-moved snow", "model": "strips 2.1 m of water a winter at the Muir Snowfield and 2.4 m at Ingraham Flats", "against": "the open stakes above 2,500 m hold the snowfall alone, within 0.25 m", "verdict": "failed"},
        {"name": "Edith Creek, 18 Dec 2007", "case": "edith", "model": f"{day18['weak_layer']} {day18['weak_layer_age_days']:.0f} days old on a {day18['bed']}, about {100 * day18['skier_slab_m']:.0f} cm down; skier index under 1 the three days before (low {min(x['skier_index_min'] for x in before):.2f})", "against": "a slab 25 cm thick on a failure plane 12 days old (Park Service)", "verdict": "hit"},
        {"name": "Surface hoar on that crust (a rule left off)", "case": "edith", "model": f"grows hoar on the crust on 6 to 8 December, at most {crust_hoar:.3f} kg/m² (crystals of {crust_hoar / 0.03:.1f} mm), "
                                                                                     "and the wind takes it on the 8th; none is kept, so my model doesn't grow it here",
         "against": "the investigators suspected buried surface hoar on the rain crust (Park Service)", "verdict": "failed"},
        {"name": "Ingraham Direct, 5 June 2010", "case": "crown", "model": "", "against": "a slab 1 to 2 m deep (Park Service)", "verdict": "miss"},
        {"name": "Against avalanche records", "model": "the layered index ranks the radar deposits at 0.62 and the seismic storm days at 0.60, and adds nothing once snowfall is known; old layers at chance (0.54, 0.52)",
         "against": "snowfall alone ranks them at 0.67 and 0.62 (chance 0.5): 115 radar deposits and 1,806 seismic signals, November to March", "verdict": "adds nothing"},
        {"name": "How often a skier could set it off", "model": "skier index under 1 on about 81 days a year at a typical slope above 3,000 m", "against": "too often to read at its field value", "verdict": "too often"},
    ]
    # the crown's what-if runs, from this bake
    hints = []
    for cid, label in (("crown-x2", "twice the snowfall"), ("crown-x3", "three times"), ("crown-drift", "all the wind-moved snow")):
        rel = crown_variants[cid]
        if rel:
            thick = ", ".join("%.2f m" % x["thick_m"] for x in rel)
            plural = "s" if len(rel) > 1 else ""
            hints.append(f"{label}: {len(rel)} slab{plural} ({thick}), none on 5 June")
        else:
            hints.append(f"{label}: nothing released")
    measured[8]["model"] = (f"natural index {crn['released_at_the_hour']['natural_index']:.2f} at the hour, weakest {100 * crn['released_at_the_hour']['slab_m']:.0f} cm down; "
                            f"no layer a skier could set off. With {'; with '.join(hints)}")
    return {"sources": "out/sim/check-column.json, layers-paradise-lw.json, stake-check-lw.json, layers-edith-2007-lw.json, layers-crown-2010-lw.json; "
                       "the avalanche-record ranks from sim/README.md, 'The longwave pairing fixed'; surface hoar from check-column-hoar3.json and hoar2-edith-2007.json",
            "exact": exact, "measured": measured}


if __name__ == "__main__":
    raise SystemExit(main())
