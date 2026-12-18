"""Does the snow model hold up in single precision? A trial on the CPU before any of it is ported to the GPU.

    python -I web/snowblock/live/f32_trial.py

(from the avalanche study's root, in the study's Python environment, with numba, matplotlib and pyproj). The study's column (``sim/column.py``) keeps its state in float64. A GPU keeps it
in float32. Here the same column is run twice through ``column.step``: once as the study runs it, and once with
every state array (layers, the column's running values, the work rows and the diagnostics) held in float32, so
the state is rounded to single precision at every store, hour after hour, as it would be on the GPU. (numba
still does each sum in float64 before the store; the GPU's own float32 arithmetic is the next check, against
the ported kernel.) Three cases, as ``sim/layer_cases.py`` runs them: the Edith Creek look-alike to
24 December 2007, Paradise's flat column over the whole record, and the 2010 crown to 8 June 2010.

Writes ``live/f32_trial.json``: per case, how far the float32 run strays from the float64 one.
"""

from __future__ import annotations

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
import bake  # noqa: E402


def run(sh, site, i, P, h1, f32: bool, driftcol=None, snaps_at=()):
    """layers.trace, with the state arrays in float32 when asked."""
    hk, hf = int(site["hk"][i]), float(site["hf"][i])
    slope = float(site["slope"][i])
    ps = np.radians(slope)
    sin_s, cos_s = float(np.sin(ps)), float(np.cos(ps))
    skf = float(C.skier_factor(slope))
    col = C.new_column(float(L.base_temperature(sh, np.array([hk]), np.array([hf]))[0]))
    if f32:
        col = {k: (v.astype(np.float32) if v.dtype == np.float64 else v) for k, v in col.items()}
    gain = 1.0 + P[26] * (float(site["z"][i]) - sh["narr_ground"]) / 1000.0
    wb = np.asarray(site["wb"][i], np.float64)
    normal, tan_h, svf = site["normal"][i], site["tan_h"][i], float(site["svf"][i])
    sf = float(site["sf"][i]) if "sf" in site else 1.0
    outs = np.zeros((h1, C.NOUT), np.float64)
    snaps = {}
    want = set(snaps_at)
    for h in range(h1):
        ta, rh, pa, u10, snow, rain = L.met_hour(h, sh["Tz"], sh["RHz"], sh["Pz"], sh["Uz"], sh["pcp"], sh["wdir"], hk, hf, wb, cos_s, sf)
        dr = float(driftcol[h // 3]) / 3.0 * cos_s if driftcol is not None else 0.0
        sw, beam = F.slope_shortwave(normal, tan_h, svf, sh["vec"][h], sh["dni"][h], sh["dif"][h], sh["glob"][h], sh["az"][h], gain)
        lw = L.longwave(ta, rh, sh["cloud"][h // 3], svf)
        C.step(col["nn"], col["ice"], col["liq"], col["dz"], col["tem"], col["born"], col["dep"], col["rf"], col["kin"], col["kind"], col["cause"], col["sv"], col["wk"],
               col["out"], float(h), ta, rh, pa, u10, sw, lw, snow * P[37], rain * P[37], dr * P[37], sin_s, cos_s, skf, P)
        outs[h] = col["out"]
        if h in want:
            n = int(col["nn"][0])
            snaps[h] = bake.stack_top_down({k: col[k][:n].astype(np.float64) for k in ("ice", "liq", "dz", "tem", "born", "kind", "cause")}, h)
    return outs, snaps


def compare(name, a, b, window, snaps64, snaps32, fields=((16, "depth_m"), (17, "water_kg_m2"), (0, "natural_min"), (6, "skier_min"), (1, "natural_slab_m"))):
    res = {}
    lo, hi = window
    for k, label in fields:
        x, y = a[lo:hi, k], b[lo:hi, k]
        ok = (x < 90) & (y < 90)
        d = np.abs(x[ok] - y[ok])
        res[label] = {"max_abs_diff": float(d.max()) if len(d) else 0.0, "mean_abs_diff": float(d.mean()) if len(d) else 0.0,
                      "hours_rated_differently": int(((x < 90) != (y < 90)).sum())}
    same_kind = (a[lo:hi, 3] == b[lo:hi, 3]) | (a[lo:hi, 0] > 90)
    res["weakest_layer_kind_differs_hours"] = int((~same_kind).sum())
    res["releases_float64"] = int((a[lo:hi, 8] > 0).sum())
    res["releases_float32"] = int((b[lo:hi, 8] > 0).sum())
    prof = {}
    for h in snaps64:
        s64, s32 = snaps64[h], snaps32[h]
        prof[str(h)] = {"layers": [len(s64), len(s32)],
                        "kinds_same": [int(r[5]) % 8 for r in s64] == [int(r[5]) % 8 for r in s32],
                        "max_thickness_diff_mm": float(max((abs(p[0] - q[0]) for p, q in zip(s64, s32)), default=0.0) * 1000.0),
                        "max_density_diff_kg_m3": float(max((abs(p[1] / max(p[0], 1e-9) - q[1] / max(q[0], 1e-9)) for p, q in zip(s64, s32)), default=0.0))}
    res["profiles"] = prof
    print(f"{name}: " + "; ".join(f"{k} max {v['max_abs_diff']:.4g}" for k, v in res.items() if isinstance(v, dict) and "max_abs_diff" in v)
          + f"; weakest kind differs {res['weakest_layer_kind_differs_hours']} h; releases {res['releases_float64']} / {res['releases_float32']}", flush=True)
    for h, p in prof.items():
        print(f"   profile at hour {h}: layers {p['layers']}, same kinds {p['kinds_same']}, thickness within {p['max_thickness_diff_mm']:.3f} mm, density within {p['max_density_diff_kg_m3']:.3f} kg/m3", flush=True)
    return res


def main() -> int:
    sh = L.shared()
    g = T.load10()
    out = {}
    # Edith Creek
    st, info = bake.edith_site("edith", g)
    P = C.params()
    a, h1, mark = LC.hour_of(sh, "2007-11-01T00:00"), LC.hour_of(sh, "2007-12-24T00:00"), LC.hour_of(sh, "2007-12-18T12:00")
    o64, s64 = run(sh, st, 0, P, h1, False, snaps_at=(mark, LC.hour_of(sh, "2007-12-05T12:00")))
    o32, s32 = run(sh, st, 0, P, h1, True, snaps_at=(mark, LC.hour_of(sh, "2007-12-05T12:00")))
    out["edith"] = compare("edith (1 Nov to 24 Dec 2007)", o64, o32, (a, h1), s64, s32)
    # Paradise, the whole record
    x, y = LC.utm(LC.PARADISE[0], LC.PARADISE[1])
    st = LC.one_site(g, x, y, 0.0, 0.0, LC.PARADISE[2], 0.3)
    P = C.params(release=0.0)
    h1 = sh["n_hours"]
    peaks = [LC.hour_of(sh, f"{yv}-03-15T08:00") for yv in (2008, 2012, 2017, 2023)]
    o64, s64 = run(sh, st, 0, P, h1, False, snaps_at=peaks)
    o32, s32 = run(sh, st, 0, P, h1, True, snaps_at=peaks)
    out["paradise"] = compare("paradise (2006 to 2025)", o64, o32, (0, h1), s64, s32, fields=((16, "depth_m"), (17, "water_kg_m2")))
    # the crown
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
    P = C.params()
    a, h1, mark = LC.hour_of(sh, "2010-05-20T00:00"), LC.hour_of(sh, "2010-06-08T00:00"), LC.hour_of(sh, "2010-06-05T11:00")
    zero = np.zeros(sh["n_hours"] // 3 + 1, np.float32)
    o64, s64 = run(sh, site, j, P, h1, False, driftcol=zero, snaps_at=(mark,))
    o32, s32 = run(sh, site, j, P, h1, True, driftcol=zero, snaps_at=(mark,))
    out["crown"] = compare("crown (20 May to 8 June 2010)", o64, o32, (a, h1), s64, s32)
    (HERE / "f32_trial.json").write_text(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
