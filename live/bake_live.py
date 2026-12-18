"""What the browser needs to run the snow model itself (src/column.wgsl), and the CPU runs it is checked against.

    python -I web/snowblock/live/bake_live.py

(from the avalanche study's root, in the study's Python environment, with numba, matplotlib and pyproj). For each of the three recorded cases, set up as ``web/snowblock/bake.py`` sets it up:

- the weather the column reads each hour, exactly as ``layers.trace`` hands it to ``column.step`` (air, humidity,
  pressure, wind, sunshine and longwave on the slope, snowfall, rain, and the transport model's wind-moved snow in
  full, which the GPU scales by the share asked for), with the sun's direction and the wind's for drawing;
- the column's whole state at the start of the window, from the study's own run since 2006, so the browser starts
  where the model is;
- CPU runs to check the GPU against: the study's own settings over the window (its diagnostics, and its layer stack
  from the surface down, for Edith Creek), and the what-if settings from the same starting state.

The windows:

- Edith Creek look-alike: 1 October to 24 December 2007;
- Paradise's snow station: each winter from 1 October 08 UTC (when the station's day starts) for a year;
- the Ingraham Direct crown: 1 October 2009 to 8 June 2010.

Times inside the column are counted in hours from the start of the window (the study counts from 2006), so they
stay small in single precision; ages are unchanged.
"""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "sim"))
sys.path.insert(0, str(ROOT / "scripts"))
import column as C  # noqa: E402
import forcing as F  # noqa: E402
import layer_cases as LC  # noqa: E402
import layers as L  # noqa: E402
import pra  # noqa: E402
import terrain as T  # noqa: E402

sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))
import bake  # noqa: E402
import teach  # noqa: E402

OUT = HERE.parent / "public" / "data" / "live"
FIELDS = ("ice", "liq", "dz", "tem", "born", "dep", "rf", "kin", "kind", "cause")
STRIDE = 16 + len(FIELDS) * C.NL
DRIFT_SHARE = 63  # the GPU's settings vector: column.PARAMS, then at 63 the share of the wind-moved snow (column.wgsl's P_SHARE)


def state_vector(col: dict, h0: int) -> np.ndarray:
    """The column's state as the GPU keeps it: [n, sv[0..9], (pad), then each field for all NL layers], times from h0."""
    v = np.zeros(STRIDE, np.float64)
    v[0] = col["nn"][0]
    v[1:11] = col["sv"]
    v[2] -= h0  # sv[1]: the hour of the last snowfall
    for f, name in enumerate(FIELDS):
        a = col[name].astype(np.float64).copy()
        if name in ("born", "dep"):
            a = np.where(a > -1e8, a - h0, a)
        v[16 + f * C.NL: 16 + (f + 1) * C.NL] = a
    return v.astype(np.float32)


class Site:
    """One column's place: what it needs to turn the record's weather into the hour's forcing."""

    def __init__(self, sh, st, i, P, driftcol=None):
        self.sh, self.st, self.i = sh, st, i
        self.hk, self.hf = int(st["hk"][i]), float(st["hf"][i])
        self.slope = float(st["slope"][i])
        ps = np.radians(self.slope)
        self.sin_s, self.cos_s = float(np.sin(ps)), float(np.cos(ps))
        self.skf = float(C.skier_factor(self.slope))
        self.gain = 1.0 + P[26] * (float(st["z"][i]) - sh["narr_ground"]) / 1000.0
        self.wb = np.asarray(st["wb"][i], np.float64)
        self.normal, self.tan_h, self.svf = st["normal"][i], st["tan_h"][i], float(st["svf"][i])
        self.sf = float(st["sf"][i]) if "sf" in st else 1.0
        self.driftcol = driftcol  # the transport model's wind-moved snow in full, per 3-hour step
        self.faces = float(np.degrees(np.arctan2(self.normal[0], self.normal[1]))) % 360.0  # the way the slope faces, from its normal

    def new_column(self):
        return C.new_column(float(L.base_temperature(self.sh, np.array([self.hk]), np.array([self.hf]))[0]))

    def hour(self, h: int):
        """The hour's forcing as layers.trace makes it, with the wind-moved snow in full, and what drawing needs."""
        sh = self.sh
        ta, rh, pa, u10, snow, rain = L.met_hour(h, sh["Tz"], sh["RHz"], sh["Pz"], sh["Uz"], sh["pcp"], sh["wdir"], self.hk, self.hf, self.wb, self.cos_s, self.sf)
        sw, beam = F.slope_shortwave(self.normal, self.tan_h, self.svf, sh["vec"][h], sh["dni"][h], sh["dif"][h], sh["glob"][h], sh["az"][h], self.gain)
        lw = L.longwave(ta, rh, sh["cloud"][h // 3], self.svf)
        dr = float(self.driftcol[h // 3]) / 3.0 * self.cos_s if self.driftcol is not None else 0.0
        sun = sh["vec"][h].mean(axis=0)
        wd = sh["wdir"][h // 3]
        return (ta, rh, pa, u10, sw, lw, snow, rain, dr), (beam, sun[0], sun[1], sun[2], wd[0], wd[1], sh["cloud"][h // 3])


def step(site: Site, col: dict, h: int, now: float, f, P, share: float, x=None, svf: float | None = None):
    """One hour of the study's column. With the hour's light and wind direction ``x`` (teach.EXT) the teaching rules
    run as column.wgsl runs them: the slope turned to face P[51], and the teaching wind rule (P[53])."""
    ta, rh, pa, u10, sw, lw, snow, rain, dr = f
    dr = dr * share * P[37]
    if x is not None:
        if P[51] >= 0.0:
            sw = teach.slope_sw(x, P[51], site.sin_s, site.cos_s, site.svf if svf is None else svf)[0]
        if P[53] > 0.0:
            dr += teach.drift_hour(col, x, f, P, site, now)
    C.step(col["nn"], col["ice"], col["liq"], col["dz"], col["tem"], col["born"], col["dep"], col["rf"], col["kin"], col["kind"], col["cause"], col["sv"], col["wk"],
           col["out"], now, ta, rh, pa, u10, sw, lw, snow * P[37], rain * P[37], dr, site.sin_s, site.cos_s, site.skf, P)


def copy_col(col: dict) -> dict:
    return {k: (v.copy() if hasattr(v, "copy") else v) for k, v in col.items()}


def windows(site: Site, P, share: float, starts: list[int], end: int):
    """Run the study's column from 2006 to `end` and keep, at each start, the column as it stands then.
    Returns the states and the forcing of every hour from the first start."""
    col = site.new_column()
    states = {}
    forcing = np.zeros((end - starts[0], 9), np.float64)
    draw = np.zeros((end - starts[0], 7), np.float64)
    ext = np.zeros((end - starts[0], teach.EXT), np.float32)
    want = set(starts)
    for h in range(end):
        if h in want:
            states[h] = copy_col(col)
        f, d = site.hour(h)
        if h >= starts[0]:
            forcing[h - starts[0]] = f
            draw[h - starts[0]] = d
            ext[h - starts[0]] = teach.ext_hour(site.sh, site, h)
        step(site, col, h, float(h), f, P, share)
    return states, forcing, draw, ext


def reference(site: Site, start_col: dict, h0: int, forcing: np.ndarray, P, share: float, stacks: bool, ext: np.ndarray | None = None):
    """The CPU run over a window from a given state: each hour's diagnostics, and its stack from the surface down.
    With ``ext`` the teaching rules run, as the GPU runs them from the same hours."""
    col = copy_col(start_col)
    H = len(forcing)
    out = np.zeros((H, C.NOUT), np.float32)
    st = []
    for k in range(H):
        step(site, col, h0 + k, float(h0 + k), forcing[k], P, share, None if ext is None else ext[k])
        out[k] = col["out"]
        if stacks:
            n = int(col["nn"][0])
            st.append(bake.stack_top_down({kk: col[kk][:n].astype(np.float64) for kk in ("ice", "liq", "dz", "tem", "born", "kind", "cause")}, h0 + k))
    return out, st


def write(name: str, meta: dict, parts: list[np.ndarray]):
    blob = b"".join(np.ascontiguousarray(p, np.float32).tobytes() for p in parts)
    (OUT / f"{name}.bin.gz").write_bytes(gzip.compress(blob, 9))
    meta = {**meta, "file": f"{name}.bin.gz", "bytes": len(blob)}
    (OUT / f"{name}.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    print(f"  {name}: {len(blob) / 1e6:.1f} MB raw, {(OUT / f'{name}.bin.gz').stat().st_size / 1e6:.2f} MB gzipped", flush=True)


def gpu_params(P, share: float) -> list[float]:
    """The settings vector as the GPU reads it: column.PARAMS, zeros up to DRIFT_SHARE, then the share."""
    assert len(P) <= DRIFT_SHARE
    return [float(x) for x in P] + [0.0] * (DRIFT_SHARE - len(P)) + [share]


def common_meta(sh, site: Site, info: dict, P, h0: int, H: int, share: float, **more) -> dict:
    p = gpu_params(P, share)
    names = {name: idx for name, (idx, _) in C.PARAMS.items()}
    names["drift_share"] = DRIFT_SHARE
    return {"made_by": "web/snowblock/live/bake_live.py", "start_utc": str((sh["time"][0] + np.timedelta64(h0, "h")).astype("datetime64[m]")), "hours": H,
            "site": info, "sin_slope": site.sin_s, "cos_slope": site.cos_s, "skier_factor": site.skf, "nl": C.NL, "stride": STRIDE, "nout": C.NOUT,
            "faces_deg_normal": site.faces,
            "forcing": ["t_air_c", "rh", "p_air_pa", "wind_m_s", "sw_w_m2", "lw_w_m2", "snowfall_kg_m2", "rain_kg_m2", "drift_kg_m2"],
            "draw": ["beam_w_m2", "sun_east", "sun_north", "sun_up", "wind_to_east", "wind_to_north", "cloud_frac"],
            "params": p, "param_names": names, **more}


def variants_file(name: str, site: Site, start_col: dict, h0: int, forcing: np.ndarray, sets: list[tuple[str, dict, float]]):
    outs, rows = [], []
    for cid, over, share in sets:
        Pv = C.params(**over)
        out, _ = reference(site, start_col, h0, forcing, Pv, share, False)
        outs.append(out)
        rows.append({"id": cid, "settings": {**over, "drift_share": share}})
    blob = b"".join(o.tobytes() for o in outs)
    (OUT / f"{name}.bin.gz").write_bytes(gzip.compress(blob, 9))
    (OUT / f"{name}.json").write_text(json.dumps({"made_by": "web/snowblock/live/bake_live.py", "hours": len(forcing), "nout": C.NOUT, "variants": rows,
                                                  "bytes": len(blob)}, indent=1))


def hoar_file(name: str, site: Site, start_col: dict, h0: int, forcing: np.ndarray, sets: list[tuple[str, dict]], step_h: int):
    """CPU runs with surface hoar (the switch on, or a layer placed by hand) from a window's starting state, with their
    stacks every step_h hours, for checks/live_check.mjs: the GPU must make the same hoar layers at the same hours. A
    placement hour is given in the window's own hours (as the GPU counts) and moved to the study's for the CPU."""
    outs, lays, rows = [], [], []
    for cid, over in sets:
        cpu = dict(over)
        if "hoar_place_h" in cpu:
            cpu["hoar_place_h"] = float(h0 + over["hoar_place_h"])
        out, st = reference(site, start_col, h0, forcing, C.params(**cpu), 0.0, True)
        st = st[::step_h]
        outs.append(out)
        lays.append(st)
        rows.append({"id": cid, "settings": {**over, "drift_share": 0.0}, "hoar_layers_kept": int(sum(1 for s in st for r in s[1:] if int(r[5]) % 8 == C.HOAR))})
    lmax = max(max(len(s) for s in st) for st in lays)
    parts = []
    for out, st in zip(outs, lays):
        lay = np.zeros((len(st), lmax, 6), np.float32)
        for k, s in enumerate(st):
            lay[k, : len(s)] = s
        parts += [out, lay]
    blob = b"".join(np.ascontiguousarray(p, np.float32).tobytes() for p in parts)
    (OUT / f"{name}.bin.gz").write_bytes(gzip.compress(blob, 9))
    (OUT / f"{name}.json").write_text(json.dumps({"made_by": "web/snowblock/live/bake_live.py", "hours": len(forcing), "nout": C.NOUT, "step_h": step_h,
                                                  "steps": len(lays[0]), "lmax": lmax, "variants": rows, "bytes": len(blob)}, indent=1))
    print(f"  {name}: {len(blob) / 1e6:.1f} MB raw, {(OUT / f'{name}.bin.gz').stat().st_size / 1e6:.2f} MB gzipped; " +
          ", ".join(f"{r['id']} {r['hoar_layers_kept']} buried hoar layer-steps" for r in rows), flush=True)


# the teaching rules' CPU runs for checks/live_check.mjs (settings by name; aspect in degrees from north)
TEACH_SETS = [
    ("north", {"aspect_deg": 0.0}),
    ("south", {"aspect_deg": 180.0}),
    ("own-aspect", {"aspect_deg": -2.0}),  # replaced by the site's own aspect in teach_file: the computed sun should match the baked
    ("hoar", {"hoar": 1.0, "hoar_gain": 2.5}),
    ("wind", {"wind_load": 1.0}),  # the slope as it faces (east-south-east): lee to a west wind
    ("wind-west", {"wind_load": 1.0, "aspect_deg": 270.0}),  # turned to face west: windward to it
    ("wind-south", {"wind_load": 1.0, "aspect_deg": 180.0}),  # turned to face south: across a west wind, cross-loaded
    ("all", {"wind_load": 1.0, "hoar": 1.0, "hoar_gain": 2.5, "aspect_deg": 45.0}),
]


def teach_file(name: str, site: Site, start_col: dict, h0: int, forcing: np.ndarray, ext: np.ndarray, sets: list[tuple[str, dict]], step_h: int):
    """CPU runs with the teaching rules on, from a window's starting state: each hour's diagnostics and a stack every
    step_h hours, for checks/live_check.mjs (the GPU must make the same)."""
    outs, lays, rows = [], [], []
    for cid, over in sets:
        o = dict(over)
        if o.get("aspect_deg") == -2.0:
            o["aspect_deg"] = site.faces
        out, st = reference(site, start_col, h0, forcing, C.params(**o), 0.0, True, ext)
        st = st[::step_h]
        outs.append(out)
        lays.append(st)
        rows.append({"id": cid, "settings": {**o, "drift_share": 0.0}})
    lmax = max(max(len(s) for s in st) for st in lays)
    parts = []
    for out, st in zip(outs, lays):
        lay = np.zeros((len(st), lmax, 6), np.float32)
        for k, s in enumerate(st):
            lay[k, : len(s)] = s
        parts += [out, lay]
    blob = b"".join(np.ascontiguousarray(p, np.float32).tobytes() for p in parts)
    (OUT / f"{name}.bin.gz").write_bytes(gzip.compress(blob, 9))
    (OUT / f"{name}.json").write_text(json.dumps({"made_by": "web/snowblock/live/bake_live.py", "hours": len(forcing), "nout": C.NOUT, "step_h": step_h,
                                                  "steps": len(lays[0]), "lmax": lmax, "variants": rows, "bytes": len(blob)}, indent=1))
    print(f"  {name}: {len(blob) / 1e6:.1f} MB raw, {(OUT / f'{name}.bin.gz').stat().st_size / 1e6:.2f} MB gzipped", flush=True)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    sh = L.shared()
    g = T.load10()

    # ---------------------------------------------------------------- Edith Creek, 1 October to 24 December 2007
    st, info = bake.edith_site("edith", g)
    P = C.params()
    site = Site(sh, st, 0, P)
    site.faces = float(info["faces_deg"])  # the way the GPU is told the slope faces (meta.site), for the wind rule
    h0, h1 = LC.hour_of(sh, "2007-10-01T00:00"), LC.hour_of(sh, "2007-12-24T00:00")
    states, forcing, draw, ext = windows(site, P, 0.0, [h0], h1)
    out, stacks = reference(site, states[h0], h0, forcing, P, 0.0, True)
    lmax = max(len(s) for s in stacks)
    lay = np.zeros((len(stacks), lmax, 6), np.float32)
    for k, s in enumerate(stacks):
        lay[k, : len(s)] = s
    meta = common_meta(sh, site, info, P, h0, h1 - h0, 0.0, id="edith-live", name="A slope like Edith Creek's, Oct–Dec 2007, run live",
                       lmax=lmax, mark_step=LC.hour_of(sh, "2007-12-18T22:00") - h0, step_h=1, reference=["out", "stacks"], ext=teach.EXT)
    write("edith", meta, [forcing, draw, state_vector(states[h0], h0), out, lay, ext])
    teach_file("edith-teach", site, states[h0], h0, forcing, ext, TEACH_SETS, 24)
    variants_file("edith-variants", site, states[h0], h0, forcing, [(cid, over, 0.0) for cid, name, over, where in bake.EDITH if where == "edith" and over])
    # surface hoar: the switch on, and 5 mm crystals placed by hand on the crust the day after it froze and before the storm of 15 December
    hoar_file("edith-hoar", site, states[h0], h0, forcing, [("hoar", {"hoar": 1.0}),
              ("placed-6dec", {"hoar_place_mm": 5.0, "hoar_place_h": float(LC.hour_of(sh, "2007-12-06T15:00") - h0)}),
              ("placed-14dec", {"hoar_place_mm": 5.0, "hoar_place_h": float(LC.hour_of(sh, "2007-12-14T12:00") - h0)})], 1)

    # ---------------------------------------------------------------- Paradise, each winter from 1 October 08 UTC
    x, y = LC.utm(LC.PARADISE[0], LC.PARADISE[1])
    st = LC.one_site(g, x, y, 0.0, 0.0, LC.PARADISE[2], 0.3)
    P = C.params(release=0.0)
    site = Site(sh, st, 0, P)
    info = {"height_m": LC.PARADISE[2], "slope_deg": 0.0, "faces_deg": 180.0, "sky_seen": float(st["svf"][0]), "x": float(x), "y": float(y)}
    starts = [LC.hour_of(sh, f"{yv}-10-01T08:00") for yv in range(2006, 2025)]
    end = LC.hour_of(sh, "2025-09-30T08:00") + 24
    states, forcing, draw, _ = windows(site, P, 0.0, starts, end)
    for k, yv in enumerate(range(2006, 2025)):
        a = starts[k]
        b = starts[k + 1] if k + 1 < len(starts) else end
        meta = common_meta(sh, site, info, P, a, b - a, 0.0, id=f"paradise-{yv}-live", name=f"Paradise, winter {yv}–{str(yv + 1)[2:]}, run live",
                           mark_step=-1, step_h=24, winter=yv, reference=[], baked=f"paradise-{yv}")
        write(f"paradise-{yv}", meta, [forcing[a - starts[0]: b - starts[0]], draw[a - starts[0]: b - starts[0]], state_vector(states[a], a)])
        if yv == 2009:  # a winter whose buried hoar lasts (sim/README.md, surface hoar round 2)
            hoar_file("paradise-2009-hoar", site, states[a], a, forcing[a - starts[0]: b - starts[0]], [("hoar", {"hoar": 1.0, "release": 0.0})], 24)

    # ---------------------------------------------------------------- the crown, 1 October 2009 to 8 June 2010
    sites, tab = L.release_area_sites(g)
    lab, _ = pra.load()
    r, c0 = g.rc(*LC.CROWN_XY)
    ks = sites["ks"]
    kset = set(ks.tolist())
    best, bd = None, 1e9
    for dr in range(-8, 9):
        for dc in range(-8, 9):
            v = lab[r + dr, c0 + dc] - 1
            if v >= 0 and np.hypot(dr, dc) < bd and v in kset:
                best, bd = v, np.hypot(dr, dc)
    j = int(np.nonzero(ks == best)[0][0])
    dcol = np.asarray(np.load(L.DRIFT, mmap_mode="r")[:, j], np.float32)
    P = C.params()
    site = Site(sh, sites, j, P, driftcol=dcol)
    info = {"height_m": float(tab["z"][best]), "slope_deg": float(tab["slope"][best]), "faces_deg": float(tab["aspect"][best]), "sky_seen": float(sites["svf"][j]),
            "release_area": int(best), "x": float(tab["x"][best]), "y": float(tab["y"][best])}
    site.faces = float(info["faces_deg"])
    h0, h1 = LC.hour_of(sh, "2009-10-01T00:00"), LC.hour_of(sh, "2010-06-08T00:00")
    states, forcing, draw, ext = windows(site, P, 0.0, [h0], h1)
    out, _ = reference(site, states[h0], h0, forcing, P, 0.0, False)
    meta = common_meta(sh, site, info, P, h0, h1 - h0, 0.0, id="crown-live", name="The Ingraham Direct crown, Oct 2009 – June 2010, run live",
                       mark_step=LC.hour_of(sh, "2010-06-05T11:00") - h0, step_h=1, reference=["out"], baked="crown", ext=teach.EXT)
    write("crown", meta, [forcing, draw, state_vector(states[h0], h0), out, ext])
    # with the hoar switch on too (its hourly diagnostics only: the crown's stacks every hour would be 3.6 MB)
    variants_file("crown-variants", site, states[h0], h0, forcing, [(cid, over, share) for cid, name, over, share in bake.CROWN if over or share] + [("hoar", {"hoar": 1.0}, 0.0)])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
