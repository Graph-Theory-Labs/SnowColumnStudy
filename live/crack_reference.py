"""The crack rule (crack.py) on the CPU for the load test's layers at some hours of the Edith Creek case, as
loadtest.wgsl rates them, into checks/crack_reference.json for checks/crack_check.mjs (GPU against CPU).

    python -I web/snowblock/live/crack_reference.py

(from the avalanche study's root, in the study's Python environment, with numba)
"""

from __future__ import annotations

import gzip
import json
import math
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "sim"))
sys.path.insert(0, str(HERE))
import column as C  # noqa: E402
import crack  # noqa: E402

DATA = HERE.parent / "public" / "data"
HOURS = [644, 1076, 1100, 1124, 1150, 1196, 1220]


def main() -> int:
    m = json.loads((DATA / "manifest.json").read_text())
    cond = next(c for k in m["cases"] for c in k["conditions"] if c["id"] == "asis")
    F, L = m["step_fields"], m["layers_max"]
    a = np.frombuffer(gzip.decompress((DATA / cond["file"]).read_bytes()), dtype="<f4")
    n = cond["steps"] * len(F)
    lay = a[n:].reshape(cond["steps"], L, 6).astype(np.float64)
    sin_s, cos_s = cond["sin_slope"], cond["cos_slope"]
    P = C.params()
    psi = math.asin(min(1.0, sin_s))
    out = {"condition": "asis", "hours": {}}
    for h in HOURS:
        st = lay[h]
        nl = 0
        while nl < L and (st[nl, 0] > 0 or st[nl, 5] > 0):
            nl += 1
        kind = [int(round(st[i, 5])) % 8 for i in range(nl)]
        # the skis' sinking: 42.4 over the mean density of the top 0.3 m (vertically), at most 0.6 m
        mm = dd = 0.0
        for k in range(nl):
            if kind[k] == C.BASE or dd >= 0.3 * cos_s:
                break
            mm += st[k, 1] + st[k, 2]
            dd += st[k, 0]
        pen = min(42.4 / (mm / dd), 0.6) if dd > 0 else 0.0
        hs = 0.0
        for k in range(nl):
            if kind[k] == C.BASE:
                break
            hs += st[k, 0]
        rows = []
        mass = thick = 0.0
        for i in range(nl):
            dz, ice, liq, tc, age = st[i, 0], st[i, 1], st[i, 2], st[i, 3], st[i, 4]
            row = None
            if kind[i] != C.BASE and i > 0 and kind[i] != C.CRUST and thick >= P[2] and (mass <= P[20] or (kind[i] == C.FACET and P[39] > 0)):
                load = mass + 0.5 * (ice + liq)
                rho = ice / max(dz, 1e-9)
                theta = 100.0 * liq / (1000.0 * max(dz, 1e-9))
                below = kind[i + 1] if i + 1 < nl else C.BASE
                deff = thick - pen * cos_s
                weak = kind[i] in (C.FACET, C.HOAR) or below == C.CRUST or rho <= mass / thick - P[35]
                if weak and thick <= 1.2 * cos_s and deff >= 0.05:
                    s = C.shear_strength(rho, kind[i], age, theta, load * 9.81 * cos_s, load * 9.81 / cos_s / 1000.0, P, 100 * thick / cos_s, 100 * hs / cos_s, 100 * dz, tc)
                    tau = load * 9.81 * sin_s
                    rho_slab = mass / thick
                    rc = crack.critical_length(thick, rho_slab, kind[i], rho, s, psi)
                    sflat = C.shear_strength(rho, kind[i], age, theta, load * 9.81, load * 9.81 / 1000.0, P, 100 * thick, 100 * hs, 100 * dz, tc)
                    rcf = crack.critical_length(thick, rho_slab, kind[i], rho, sflat, 0.0)
                    row = {"layer": i, "top": thick, "kind": kind[i], "rc": rc, "propLine": crack.prop_line(rc, deff, s, tau, psi),
                           "rcFlat": rcf, "propLineFlat": crack.prop_line(rcf, deff, sflat, 0.0, 0.0), "collapse": crack.collapse_m(kind[i]),
                           "aSkier": crack.initiation_length(500.0, deff, s, tau, psi), "slideDeg": crack.slide_deg(kind[i])}
            if row:
                rows.append(row)
            mass += ice + liq
            thick += dz
        out["hours"][str(h)] = rows
    (HERE.parent / "checks" / "crack_reference.json").write_text(json.dumps(out, indent=1))
    for h, rows in out["hours"].items():
        for r in rows:
            print(h, f"layer {r['layer']:2d} {r['top']*100:5.1f} cm k{r['kind']} rc {r['rc']*100:6.1f} cm  prop {r['propLine']:7.1f} N/m  rcFlat {r['rcFlat']*100:6.1f}  propFlat {r['propLineFlat']:7.1f}  a@500 {r['aSkier']*100:6.1f} cm  slide {r['slideDeg']:.0f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
