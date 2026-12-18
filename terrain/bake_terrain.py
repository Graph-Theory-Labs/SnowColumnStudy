"""The terrain round each site, for the realistic view, stored smaller and cut. The surfaces are v0's: the Mt. Rainier
Avalanche Simulator's, another demo of the study.

Writes public/data/terrain/ (for each baked case's place, and the made-up winters' slope from live/made.json):
  overview.bin.gz     Mount Rainier at 20 m (v0's), in the planar coding below, in steps of OV_STEP;
  far.bin.gz          the land beyond at 180 m (v0's), planar, in whole metres (as v0 has it: nothing lost);
  landcover.bin.gz    the canopy cover and tree height on the overview's grid, copied as it is (v0's two uint8 planes);
  forest-<case>.bin.gz  the same two planes cut to the square round the case's site: the first view needs only these;
  near-<case>.bin.gz  the 10 m surface in a square of NEAR cells round the case's site, planar, in steps of NEAR_STEP;
  terrain.json        the grid, the codings and, for each case, its site's cell and its squares' corners.

The planar coding (8 December 2026, for the page's loading): heights as whole steps above the grid's lowest, each
stored as its remainder against a plane through its west, north and north-west neighbours, zigzagged (0, -1, 1, -2...
as 0, 1, 2, 3...) and split into byte planes (all the low bytes, then the next...), then gzip. A smooth surface leaves
small remainders, which gzip packs tightly: v0's overview in the same 0.1 m steps was 2.48 MB as wrapped uint16
remainders and is 1.92 MB so; the near squares were float32 (0.59 MB each) and are 0.29 MB in 1 cm steps.

Run from the avalanche study's root, in its Python environment:  python -I web/snowblock/terrain/bake_terrain.py
"""

from __future__ import annotations

import gzip
import json
import re
import shutil
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
V0 = HERE.parent.parent / "letitgo" / "public" / "data"
OUT = HERE.parent / "public" / "data" / "terrain"
NEAR = 512  # cells (10 m) each way: 5.12 km
OV_STEP = 0.25  # m: the overview's steps (v0's are 0.1 m: an eighth of a metre at most is lost)
NEAR_STEP = 0.01  # m: the near squares' steps (v0's are float32; half a centimetre at most is lost)
FOREST_PAD = 3  # overview cells kept round each near square in its forest cut


def planar(h: np.ndarray, step: float) -> tuple[bytes, dict]:
    """A grid of heights (m) in the planar coding; returns the gzip bytes and what terrain.ts needs to read them."""
    q = np.round(np.asarray(h, np.float64) / step).astype(np.int64)
    base = int(q.min())
    q -= base
    p = np.zeros_like(q)
    p[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    p[0, 1:] = q[0, :-1]
    p[1:, 0] = q[:-1, 0]
    r = q - p
    u = ((r << 1) ^ (r >> 63)).astype(np.uint64)
    planes = max(1, (int(u.max()).bit_length() + 7) // 8)
    if planes > 3:
        raise SystemExit("planar: remainders too large for three byte planes")
    b = u.astype("<u4").view(np.uint8).reshape(-1, 4)[:, :planes]
    raw = np.ascontiguousarray(b.T).tobytes()
    # read it back as terrain.ts does
    back = unplanar(raw, h.shape[1], h.shape[0], planes, step, base)
    err = np.abs(back - np.asarray(h, np.float64)).max()
    if err > step / 2 + 1e-6:
        raise SystemExit(f"planar: read back off by {err} m")
    return gzip.compress(raw, 9), {"coding": "planar", "step": step, "base": base, "planes": planes}


def unplanar(raw: bytes, nx: int, ny: int, planes: int, step: float, base: int) -> np.ndarray:
    n = nx * ny
    b = np.frombuffer(raw, np.uint8).reshape(planes, n).astype(np.int64)
    u = sum(b[k] << (8 * k) for k in range(planes))
    r = ((u >> 1) ^ -(u & 1)).reshape(ny, nx)
    q = np.zeros((ny, nx), np.int64)
    q[0] = np.cumsum(r[0])
    for i in range(1, ny):
        # q[i, c] = r[i, c] + q[i, c - 1] + q[i - 1, c] - q[i - 1, c - 1]: a running sum along the row
        d = r[i] + q[i - 1] - np.concatenate([[0], q[i - 1, :-1]])
        q[i] = np.cumsum(d)
    return (q + base) * step


def v0_overview(m: dict) -> np.ndarray:
    """v0's overview in metres: uint16 tenths of a metre, wrapped remainders against the same plane."""
    ov = m["overview"]
    nx, ny = ov["nx"], ov["ny"]
    r = np.frombuffer(gzip.decompress((V0 / ov["file"]).read_bytes()), np.uint16, nx * ny).reshape(ny, nx).astype(np.int64)
    v = np.zeros((ny, nx), np.int64)
    v[0] = np.cumsum(r[0]) & 0xFFFF
    for i in range(1, ny):
        d = r[i] + v[i - 1] - np.concatenate([[0], v[i - 1, :-1]])
        v[i] = np.cumsum(d) & 0xFFFF
    return v * ov["unit"]


def tile(ty: int, tx: int, size: int, nx: int, ny: int) -> np.ndarray:
    raw = gzip.decompress((V0 / "z10" / f"{ty}_{tx}.bin.gz").read_bytes())
    tw = min(size, nx - tx * size)
    th = min(size, ny - ty * size)
    n = tw * th
    b = np.frombuffer(raw, np.uint8).reshape(4, n).T.copy()  # undo the split of byte planes
    return b.view("<f4").reshape(th, tw)


def region(m: dict, r0: int, c0: int, n: int) -> np.ndarray:
    size = m["tiles"]["size"]
    nx, ny = m["grid"]["nx"], m["grid"]["ny"]
    out = np.full((n, n), np.nan, np.float32)
    for ty in range(max(r0, 0) // size, min(r0 + n, ny) // size + 1):
        for tx in range(max(c0, 0) // size, min(c0 + n, nx) // size + 1):
            if ty * size >= ny or tx * size >= nx:
                continue
            t = tile(ty, tx, size, nx, ny)
            rr0, rr1 = max(r0, ty * size), min(r0 + n, ty * size + t.shape[0])
            cc0, cc1 = max(c0, tx * size), min(c0 + n, tx * size + t.shape[1])
            if rr0 >= rr1 or cc0 >= cc1:
                continue
            out[rr0 - r0:rr1 - r0, cc0 - c0:cc1 - c0] = t[rr0 - ty * size:rr1 - ty * size, cc0 - tx * size:cc1 - tx * size]
    return out


def main():
    m = json.loads((V0 / "manifest.json").read_text())
    s = json.loads((HERE.parent / "public" / "data" / "manifest.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.bin.gz"):
        old.unlink()
    shutil.copyfile(V0 / m["landcover"]["file"], OUT / "landcover.bin.gz")
    g = m["grid"]
    ov = dict(m["overview"])
    data, coding = planar(v0_overview(m), OV_STEP)
    (OUT / "overview.bin.gz").write_bytes(data)
    ov.update(coding, file="overview.bin.gz")
    ov.pop("unit", None)
    far = dict(m["far"])
    fz = np.frombuffer(gzip.decompress((V0 / far["file"]).read_bytes()), "<i2").reshape(far["ny"], far["nx"])
    data, coding = planar(fz, 1.0)
    (OUT / "far.bin.gz").write_bytes(data)
    far.update(coding, file="far.bin.gz")
    lc = m["landcover"]
    lraw = gzip.decompress((V0 / lc["file"]).read_bytes())
    nlc = lc["nx"] * lc["ny"]
    cover = np.frombuffer(lraw, np.uint8, nlc).reshape(lc["ny"], lc["nx"])
    tree = np.frombuffer(lraw, np.uint8, nlc, nlc).reshape(lc["ny"], lc["nx"])
    info = {
        "format": "snowblock-terrain-2",
        "source": "the Mt. Rainier Avalanche Simulator's terrain (v0), as baked there, stored smaller here",
        "grid": g,
        "overview": ov,
        "far": far,
        "landcover": {**lc, "file": "landcover.bin.gz"},
        "near": {"n": NEAR, "dx": g["dx"], "coding": "planar", "step": NEAR_STEP, "sites": {}},
        "credits": [re.sub(r", as packed for \w+", "", c) for c in m["credits"] if not c.startswith("Release areas") and not c.startswith("Friction")],
    }
    # the baked cases' places, then the live-only ones: the course's made-up winters (live/bake_made.py's made.json)
    places = [(k["id"], k["conditions"][0]["site"]) for k in s["cases"]]
    made = HERE.parent / "public" / "data" / "live" / "made.json"
    if made.exists():
        places.append(("made", json.loads(made.read_text())["site"]))
    for kid, site in places:
        k = {"id": kid}
        col = (site["x"] - g["left"]) / g["dx"]
        row = (g["top"] - site["y"]) / g["dx"]
        r0 = int(round(row)) - NEAR // 2
        c0 = int(round(col)) - NEAR // 2
        z = region(m, r0, c0, NEAR)
        if np.isnan(z).any():
            raise SystemExit(f"{k['id']}: the near square runs off the 10 m grid")
        data, coding = planar(z, NEAR_STEP)
        (OUT / f"near-{k['id']}.bin.gz").write_bytes(data)
        # the forest over the square (the overview's grid is half as fine), with a margin for the bilinear lookups
        fr0 = max(0, r0 // 2 - FOREST_PAD)
        fc0 = max(0, c0 // 2 - FOREST_PAD)
        fr1 = min(lc["ny"], (r0 + NEAR) // 2 + FOREST_PAD + 1)
        fc1 = min(lc["nx"], (c0 + NEAR) // 2 + FOREST_PAD + 1)
        cut = np.concatenate([cover[fr0:fr1, fc0:fc1].ravel(), tree[fr0:fr1, fc0:fc1].ravel()])
        (OUT / f"forest-{k['id']}.bin.gz").write_bytes(gzip.compress(cut.tobytes(), 9))
        # the ground under the column, from the 10 m surface (bilinear at the site's own point)
        fr, fc = row - r0 - 0.5, col - c0 - 0.5
        i, j = int(np.floor(fr)), int(np.floor(fc))
        a, b2 = fr - i, fc - j
        zs = (z[i, j] * (1 - a) * (1 - b2) + z[i, j + 1] * (1 - a) * b2 + z[i + 1, j] * a * (1 - b2) + z[i + 1, j + 1] * a * b2)
        info["near"]["sites"][k["id"]] = {"row0": r0, "col0": c0, "site_row": row, "site_col": col, "ground_m": float(zs),
                                          "model_height_m": site["height_m"], "base": coding["base"], "planes": coding["planes"],
                                          "forest": {"file": f"forest-{k['id']}.bin.gz", "row0": fr0, "col0": fc0, "nx": fc1 - fc0, "ny": fr1 - fr0}}
        print(f"{k['id']}: rows {r0}..{r0 + NEAR}, cols {c0}..{c0 + NEAR}; ground {zs:.1f} m on the 10 m surface, the model's {site['height_m']:.1f} m")
    (OUT / "terrain.json").write_text(json.dumps(info, indent=1))
    for p in sorted(OUT.iterdir()):
        print(f"  {p.name:24s} {p.stat().st_size / 1e6:6.3f} MB")
    tot = sum(p.stat().st_size for p in OUT.iterdir())
    print(f"wrote {OUT} ({tot / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
