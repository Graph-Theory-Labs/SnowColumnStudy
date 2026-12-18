"""Build the course's made-up winters from real weather.

    python -I web/snowblock/live/bake_made.py

Run from the avalanche study's root (see "Rebuilding the data" in the README). A made-up winter is a string of
spells, each a run of whole days from the record at one slope: a storm, a few quiet days, a cold clear week, rain
then a freeze. They are joined end to end and run from bare ground. Using real days keeps each hour's cloud, wind,
humidity and radiation consistent.

The slope is release area 8397, west of the Nisqually valley and about 3.8 km from Paradise: 1,730 m, facing east,
38.4 degrees. It was picked for its calm storms, because lesson 2 needs snow that lands light and settles; on
windier slopes the wind packed it within hours. No accident is recorded there.

Writes to public/data/live/:

- made.json: the slope, settings, spells (with their dates in the record), the 19 winters, and Foehn's skier factor
  by slope angle
- made.bin.gz: the bare starting column, then each spell's hourly weather
- made-ref.json, made-ref.bin.gz: CPU runs of each winter, for the checks
"""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import bake_live as BL  # noqa: E402  (puts sim/ and scripts/ on the path)
from bake_live import C, L, LC, T, bake, teach  # noqa: E402

OUT = BL.OUT
AREA = 8397
START_UTC = "2001-11-15T08:00"  # the winters' clock: a placeholder outside the record (the snow line reads its month)
DAY = 24


def site_for(sh, g):
    sites, tab = L.release_area_sites(g)
    j = int(np.nonzero(np.asarray(sites["ks"]) == AREA)[0][0])
    P = C.params()
    site = BL.Site(sh, sites, j, P)
    info = {"height_m": float(tab["z"][AREA]), "slope_deg": float(tab["slope"][AREA]), "faces_deg": float(tab["aspect"][AREA]),
            "sky_seen": float(sites["svf"][j]), "release_area": AREA, "x": float(tab["x"][AREA]), "y": float(tab["y"][AREA])}
    site.faces = info["faces_deg"]
    return site, info, P


def days_of(sh, site):
    """Every local day (08 to 08 UTC) from October to May, 2006 to 2025, with its weather summed."""
    h0 = LC.hour_of(sh, "2006-10-01T08:00")
    h1 = LC.hour_of(sh, "2025-05-31T08:00")
    out = []
    for d0 in range(h0, h1, DAY):
        t = (sh["time"][0] + np.timedelta64(d0, "h")).astype("datetime64[D]")
        month = int(str(t)[5:7])
        if month in (6, 7, 8, 9):
            continue
        F = [site.hour(h) for h in range(d0, d0 + DAY)]
        f = np.array([x[0] for x in F])
        d = np.array([x[1] for x in F])
        ta, u10, snow, rain, cloud = f[:, 0], f[:, 3], f[:, 6], f[:, 7], d[:, 6]
        night = np.r_[0:7, 18:24]
        out.append({"h": d0, "date": str(t), "month": month, "day": int(str(t)[8:10]), "snow": float(snow.sum()), "rain": float(rain.sum()),
                    "tmean": float(ta.mean()), "tmin": float(ta.min()), "tmax": float(ta.max()), "cloud": float(cloud.mean()),
                    "wmax": float(u10.max()), "wnight": float(u10[night].mean()),
                    # lesson 3: the night's peak wind and cloud, and the hourly wind and snowfall
                    "wnight_max": float(u10[night].max()), "cloud_night": float(cloud[night].mean()), "u10": u10.tolist(), "snow_h": snow.tolist(),
                    # lesson 9: mean wind direction over the day (east, north), weighted by speed
                    "wx": float((d[:, 4] * u10).sum() / max(u10.sum(), 1e-9)), "wy": float((d[:, 5] * u10).sum() / max(u10.sum(), 1e-9))})
    return out


def kind_of(d) -> str:
    if d["rain"] >= 8.0:
        return "rain"
    if d["snow"] >= 12.0 and d["rain"] < 0.15 * (d["snow"] + d["rain"]) and d["tmax"] <= 1.0:
        return "storm"
    if d["snow"] < 0.3 and d["rain"] < 0.1 and d["cloud"] <= 0.25 and d["tmax"] <= -2.0:
        return "coldclear"
    if d["snow"] < 0.3 and d["rain"] < 0.1 and d["cloud"] <= 0.3 and d["tmax"] >= 3.0:
        return "warmsun"
    if d["snow"] < 3.0 and d["rain"] < 0.5 and d["cloud"] > 0.3 and d["tmax"] <= 2.0:
        return "quiet"
    if d["wmax"] >= 13.0 and d["snow"] < 3.0 and d["rain"] < 0.5:
        return "windy"
    return "other"


def runs(days, kind):
    """Runs of consecutive days of one kind: (first index, length)."""
    out, i = [], 0
    while i < len(days):
        if days[i]["k"] == kind:
            j = i
            while j + 1 < len(days) and days[j + 1]["k"] == kind and days[j + 1]["h"] == days[j]["h"] + DAY:
                j += 1
            out.append((i, j - i + 1))
            i = j + 1
        else:
            i += 1
    return out


def season(d, kind):
    m, day = d["month"], d["day"]
    if kind == "warmsun":
        return (m == 3 and day >= 20) or (m == 4 and day <= 20)
    if kind == "spring-storm":
        return (m == 2 and day >= 15) or m == 3 or (m == 4 and day <= 15)
    if kind == "midwinter":
        return m in (12, 1, 2)
    return m in (11, 12, 1)


NAMES = {"storm": "a storm", "windy": "a storm on a west wind", "quiet": "quiet days", "coldclear": "a cold, clear spell", "rain": "rain on the snow", "warmsun": "warm, sunny days",
         "windy": "a windy day", "freeze": "a hard freeze", "dust": "a dusting of new snow", "clear": "a clear, dry day",
         "calmclear": "clear, calm nights", "flurries": "mild, cloudy days with flurries"}

HOAR_WIND = 3.5  # m/s at 10 m: above this no surface hoar grows and the wind breaks it (column.PARAMS hoar_wind)


def pick(days, used):
    """Choose the spells by rule: the first in the record that fits each."""
    def first(kind, n, ok, seas=None):
        for i, ln in runs(days, kind):
            for a in range(i, i + ln - n + 1):
                block = days[a:a + n]
                if any(b["h"] in used for b in block):
                    continue
                if not all(season(b, seas or kind) for b in block):
                    continue
                if ok(block):
                    for b in block:
                        used.add(b["h"])
                    return block
        raise SystemExit(f"no spell of {kind}, {n} days, fits")

    def window(name, n, ok, seas="winter"):
        """The first run of n consecutive days that all fit, whatever their kind."""
        for a in range(len(days) - n + 1):
            block = days[a:a + n]
            if any(block[j + 1]["h"] != block[j]["h"] + DAY for j in range(n - 1)):
                continue
            if any(b["h"] in used for b in block) or not all(season(b, seas) for b in block):
                continue
            if ok(block):
                for b in block:
                    used.add(b["h"])
                return block
        raise SystemExit(f"no spell for {name}, {n} days, fits")

    def calm_start(bl, first_kg=3.0):
        """Whether the wind stays under HOAR_WIND until the first `first_kg` kg/m2 has fallen, so the storm buries
        surface hoar whole.
        """
        u = np.concatenate([b["u10"] for b in bl])
        acc = np.cumsum(np.concatenate([b["snow_h"] for b in bl]))
        if acc[-1] < first_kg:
            return False
        k = int(np.argmax(acc >= first_kg))
        return bool(u[: k + 1].max() <= HOAR_WIND)

    tot = lambda bl, k: sum(b[k] for b in bl)  # noqa: E731
    mean = lambda bl, k: sum(b[k] for b in bl) / len(bl)  # noqa: E731
    S = {}
    calm = lambda bl, w: max(b["wmax"] for b in bl) <= w  # noqa: E731  (wind packs falling snow above about 7 m/s)
    mild = lambda bl: -5 <= mean(bl, "tmean") <= -1 and mean(bl, "cloud") >= 0.5  # noqa: E731  (cloudy, not cold: settling, no facets)
    # storms of dry snow in light wind, small to large
    S["storm-a"] = first("storm", 1, lambda bl: 18 <= tot(bl, "snow") <= 26 and mean(bl, "tmean") <= -2.5 and calm(bl, 8.5))
    S["storm-b"] = first("storm", 2, lambda bl: 40 <= tot(bl, "snow") <= 60 and mean(bl, "tmean") <= -2.5 and calm(bl, 8.5))
    S["storm-c"] = first("storm", 1, lambda bl: 26 <= tot(bl, "snow") <= 34 and mean(bl, "tmean") <= -3 and calm(bl, 8.5))
    # a big storm to build the base on (any wind)
    S["storm-d"] = first("storm", 2, lambda bl: 50 <= tot(bl, "snow") <= 80 and mean(bl, "tmean") <= -3)
    # quiet, cloudy, mild days for the snow to settle
    S["quiet-a"] = first("quiet", 3, lambda bl: mild(bl) and tot(bl, "snow") < 6)
    S["quiet-b"] = first("quiet", 2, lambda bl: mild(bl) and tot(bl, "snow") < 4)
    S["quiet-c"] = first("quiet", 2, lambda bl: mild(bl) and tot(bl, "snow") < 4)
    # rain then a hard freeze (a crust), a dusting of snow, then cold clear days (facets)
    S["rain-a"] = first("rain", 1, lambda bl: 12 <= tot(bl, "rain") <= 40)
    S["freeze-a"] = first("coldclear", 1, lambda bl: bl[0]["tmax"] <= -3)
    # a sunny, dry first day for a winter that starts on bare ground
    S["clear-a"] = first("coldclear", 1, lambda bl: bl[0]["cloud"] <= 0.05 and bl[0]["month"] == 11)
    S["dust-a"] = first("other", 1, lambda bl: 4 <= bl[0]["snow"] < 12 and bl[0]["rain"] < 0.2 and bl[0]["wmax"] <= 6 and bl[0]["tmean"] <= -3)
    S["coldclear-a"] = first("coldclear", 5, lambda bl: mean(bl, "cloud") <= 0.15 and mean(bl, "tmax") <= -3)
    S["coldclear-b"] = first("coldclear", 4, lambda bl: mean(bl, "cloud") <= 0.2 and mean(bl, "tmax") <= -3)
    # spring: storms, then warm sun
    S["spring-storm-a"] = first("storm", 2, lambda bl: 35 <= tot(bl, "snow") <= 70 and mean(bl, "tmean") <= -1.5, "spring-storm")
    S["spring-storm-b"] = first("storm", 1, lambda bl: 20 <= tot(bl, "snow") <= 40 and mean(bl, "tmean") <= -1.5, "spring-storm")
    S["warmsun-a"] = first("warmsun", 4, lambda bl: 4 <= mean(bl, "tmax") <= 9 and mean(bl, "cloud") <= 0.2)
    # lesson 3's weeks, picked last so the spells above don't change
    dry = lambda b: b["snow"] < 0.3 and b["rain"] < 0.1  # noqa: E731
    # clear, calm nights: frost grows surface hoar wherever the night wind stays under hoar_wind
    S["calmclear-a"] = window("calmclear-a", 4, lambda bl: all(dry(b) and b["cloud_night"] <= 0.25 and b["wnight_max"] <= HOAR_WIND and b["tmax"] <= 3 for b in bl))
    # rain, then a freeze the next day: two days in a row of the record
    pair = window("rain-b", 2, lambda bl: bl[0]["rain"] >= 10 and bl[0]["snow"] < 12
                  and bl[1]["snow"] < 1 and bl[1]["rain"] < 0.2 and bl[1]["tmax"] <= 0 and bl[1]["cloud"] <= 0.4)
    S["rain-b"], S["freeze-b"] = pair[:1], pair[1:]
    # warm, sunny midwinter days (an inversion): melt by day, freeze by night
    S["warmsun-b"] = first("warmsun", 5, lambda bl: 4 <= mean(bl, "tmax") <= 9 and mean(bl, "cloud") <= 0.2 and calm(bl, 9), "midwinter")
    # a storm that starts calm, so it buries surface hoar whole, and isn't windy enough to pack its snow
    S["storm-e"] = window("storm-e", 2, lambda bl: calm_start(bl) and 30 <= tot(bl, "snow") <= 50 and tot(bl, "rain") < 0.1 * tot(bl, "snow")
                          and mean(bl, "tmean") <= -3 and calm(bl, 7))
    # lesson 4: mild, cloudy days with flurries after the storm, so its snow bonds and no new weak layer forms. No
    # quiet spell at this slope lasts over three days, so these are two-day spells with a little snow.
    for q in "abcd":
        S[f"flurries-{q}"] = window(f"flurries-{q}", 2, lambda bl: all(b["k"] in ("quiet", "other") for b in bl) and -5 <= mean(bl, "tmean") <= -1
                                    and mean(bl, "cloud") >= 0.6 and tot(bl, "snow") < 10 and tot(bl, "rain") < 0.3
                                    and max(b["tmax"] for b in bl) <= 1 and calm(bl, 9))
    # lesson 9: storms of dry snow on a strong west wind
    for q in "abcdef":
        S[f"windy-{q}"] = first("storm", 1, lambda bl: mean(bl, "tmean") <= -3 and bl[0]["wmax"] >= 11 and bl[0]["wx"] >= 0.6)
    return S


WINTERS = [
    {"id": "storms", "name": "Storm by storm", "lessons": [2],
     "spells": ["clear-a", "storm-a", "quiet-a", "storm-b", "quiet-b", "storm-c", "quiet-c"]},  # a sunny dry first day: bare ground at noon
    {"id": "facets", "name": "A cold, clear spell", "lessons": [1, 4, 7, 8],
     "spells": ["storm-d", "quiet-a", "rain-a", "freeze-a", "dust-a", "coldclear-a", "coldclear-b", "storm-b", "storm-c", "quiet-c"]},
    {"id": "rain", "name": "Rain on snow", "lessons": [11],
     "spells": ["storm-d", "quiet-b", "storm-a", "rain-a", "freeze-a", "storm-b", "quiet-c"]},
    {"id": "spring", "name": "A spring warm-up", "lessons": [10, 11],
     "spells": ["storm-d", "quiet-b", "storm-b", "spring-storm-a", "spring-storm-b", "quiet-c", "warmsun-a"]},
]

# Lesson 3's four winters: the same start and the same storm after, with one different week between. They use the
# teaching rule for surface hoar.
HOAR = {"hoar": 1.0, "hoar_gain": 2.5}


def _week(wid: str, name: str, week: list[str]) -> dict:
    return {"id": wid, "name": name, "lessons": [3], "spells": ["storm-d", "quiet-a", *week, "storm-e", "quiet-c"], "week": week, "settings": HOAR}


WINTERS += [
    _week("week-cold", "Cold and clear", ["coldclear-a", "coldclear-b"]),
    _week("week-calm", "Clear, calm nights", ["calmclear-a"]),
    _week("week-rain", "Rain, then a freeze", ["rain-b", "freeze-b"]),
    _week("week-sun", "Warm and sunny", ["warmsun-b"]),
]

# Lesson 4: lesson 1's winter ("facets") run on for ten mild days. Its first 528 hours match. On about the eleventh
# day the newest snow starts to facet, so the lesson stops before that.
# Lesson 9: the same six west-wind storms on slopes facing east, north and west, with the teaching wind rule.
_WIND = ["storm-d", "windy-a", "quiet-a", "windy-b", "quiet-b", "windy-c", "quiet-c", "windy-d", "flurries-a", "windy-e", "flurries-b", "windy-f", "flurries-c"]
WINTERS += [
    {"id": "wind-lee", "name": "West winds, a slope facing east", "lessons": [9, 12], "spells": _WIND, "settings": {"aspect_deg": 90.0, "wind_load": 1.0}},
    {"id": "wind-across", "name": "West winds, a slope facing north", "lessons": [9], "spells": _WIND, "settings": {"aspect_deg": 0.0, "wind_load": 1.0}},
    {"id": "wind-into", "name": "West winds, a slope facing west", "lessons": [9], "spells": _WIND, "settings": {"aspect_deg": 270.0, "wind_load": 1.0}},
]

# Lesson 10: lesson 3's sunny week on slopes facing north and south.
WINTERS += [
    {"id": "face-north", "name": "A sunny week, facing north", "lessons": [10], "spells": ["storm-d", "quiet-a", "warmsun-b", "storm-e", "quiet-c"],
     "week": ["warmsun-b"], "settings": {**HOAR, "aspect_deg": 0.0}},
    {"id": "face-south", "name": "A sunny week, facing south", "lessons": [10], "spells": ["storm-d", "quiet-a", "warmsun-b", "storm-e", "quiet-c"],
     "week": ["warmsun-b"], "settings": {**HOAR, "aspect_deg": 180.0}},
]

# Lesson 7: lesson 1's winter with only its first storm on the facets. Its first 456 hours match.
WINTERS.append({"id": "one-storm", "name": "Facets under one storm", "lessons": [7],
                "spells": ["storm-d", "quiet-a", "rain-a", "freeze-a", "dust-a", "coldclear-a", "coldclear-b", "storm-b", "quiet-c"],
                "week": ["coldclear-a", "coldclear-b"]})

# Lesson 11: "Rain on snow" with quiet days in place of the rain.
WINTERS.append({"id": "norain", "name": "A storm, then no rain", "lessons": [11], "spells": ["storm-d", "quiet-b", "storm-a", "quiet-c"]})

# The final challenge: lesson 1's start, then lesson 9's storms, on slopes facing west, south and east.
_FINAL = ["storm-d", "quiet-a", "rain-a", "freeze-a", "dust-a", "coldclear-a", "coldclear-b", *_WIND[1:]]
WINTERS += [
    {"id": "final-west", "name": "The challenge, a slope facing west", "lessons": [], "spells": _FINAL, "week": ["coldclear-a", "coldclear-b"],
     "settings": {"aspect_deg": 270.0, "wind_load": 1.0}},
    {"id": "final-south", "name": "The challenge, a slope facing south", "lessons": [], "spells": _FINAL, "week": ["coldclear-a", "coldclear-b"],
     "settings": {"aspect_deg": 180.0, "wind_load": 1.0}},
    {"id": "final-east", "name": "The challenge, a slope facing east", "lessons": [], "spells": _FINAL, "week": ["coldclear-a", "coldclear-b"],
     "settings": {"aspect_deg": 90.0, "wind_load": 1.0}},
]

WINTERS.append({"id": "buried", "name": "Buried facets", "lessons": [4],
                "spells": ["storm-d", "quiet-a", "rain-a", "freeze-a", "dust-a", "coldclear-a", "coldclear-b", "storm-b", "storm-c", "quiet-c",
                           "quiet-b", "flurries-a", "flurries-b", "flurries-c", "flurries-d"],
                "week": ["coldclear-a", "coldclear-b"]})


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    sh = L.shared()
    g = T.load10()
    site, info, P = site_for(sh, g)
    print(f"the slope: release area {AREA}, {info['height_m']:.0f} m, {info['slope_deg']:.1f} deg, facing {info['faces_deg']:.0f} deg, sky seen {info['sky_seen']:.2f}")
    days = days_of(sh, site)
    for d in days:
        d["k"] = kind_of(d)
    counts = {}
    for d in days:
        counts[d["k"]] = counts.get(d["k"], 0) + 1
    print("days by kind:", counts)
    S = pick(days, set())

    # each spell's hours, as a live case's: forcing, drawing, light and wind direction
    spells, parts_f, parts_d, parts_x = [], [], [], []
    off = 0
    for sid, block in S.items():
        h_a = block[0]["h"]
        H = DAY * len(block)
        f = np.zeros((H, 9)); d = np.zeros((H, 7)); x = np.zeros((H, teach.EXT), np.float32)
        for k in range(H):
            f[k], d[k] = site.hour(h_a + k)
            x[k] = teach.ext_hour(sh, site, h_a + k)
        parts_f.append(f); parts_d.append(d); parts_x.append(x)
        kind = sid.rsplit("-", 1)[0].replace("spring-", "").replace("freeze", "freeze")
        spells.append({"id": sid, "kind": kind, "name": NAMES.get(kind, kind), "days": len(block), "hours": H, "offset_h": off,
                       "snow_kg_m2": round(sum(b["snow"] for b in block), 1), "rain_kg_m2": round(sum(b["rain"] for b in block), 1),
                       "t_mean_c": round(sum(b["tmean"] for b in block) / len(block), 1), "t_min_c": round(min(b["tmin"] for b in block), 1),
                       "t_max_c": round(max(b["tmax"] for b in block), 1), "cloud": round(sum(b["cloud"] for b in block) / len(block), 2),
                       "wind_max_m_s": round(max(b["wmax"] for b in block), 1), "from": f"{block[0]['date']} to {block[-1]['date']} (local days)"})
        off += H
        print(f"  {sid:15s} {spells[-1]['from']:36s} snow {spells[-1]['snow_kg_m2']:5.1f} rain {spells[-1]['rain_kg_m2']:5.1f} T {spells[-1]['t_mean_c']:5.1f} ({spells[-1]['t_min_c']}..{spells[-1]['t_max_c']}) cloud {spells[-1]['cloud']}")
    init = BL.state_vector(site.new_column(), 0)
    blob = b"".join(np.ascontiguousarray(p, np.float32).tobytes() for p in [init] + parts_f + parts_d + parts_x)
    # layout: the bare column, then every spell's forcing (hours x 9), drawing fields (x 7) and light (x EXT)
    total_h = off
    by_id = {s["id"]: s for s in spells}

    winters = []
    ref_parts, ref_rows = [], []
    lmax_all = 0
    runs_out = {}
    for w in WINTERS:
        hours = sum(by_id[s]["hours"] for s in w["spells"])
        f = np.concatenate([parts_f[list(S).index(s)] for s in w["spells"]])
        x = np.concatenate([parts_x[list(S).index(s)] for s in w["spells"]])
        Pw = C.params(**w.get("settings", {}))  # the study's settings, with the winter's own (lesson 3's grow hoar)
        col = site.new_column()
        out = np.zeros((hours, C.NOUT), np.float32)
        st = []
        for k in range(hours):
            BL.step(site, col, k, float(k), f[k], Pw, 0.0, x[k])
            out[k] = col["out"]
            if k % DAY == 0:
                n = int(col["nn"][0])
                st.append(bake.stack_top_down({kk: col[kk][:n].astype(np.float64) for kk in ("ice", "liq", "dz", "tem", "born", "kind", "cause")}, k))
        lmax_all = max(lmax_all, max(len(s) for s in st))
        runs_out[w["id"]] = (out, st)
        at, marks = 0, []
        for sid in w["spells"]:
            marks.append({"spell": sid, "from_h": at, "to_h": at + by_id[sid]["hours"]})
            at += by_id[sid]["hours"]
        released = [{"h": int(k), "thick_m": float(out[k, 9])} for k in np.nonzero(out[:, 8] > 0)[0]]
        row = {**w, "hours": hours, "parts": marks, "released": released}
        if "week" in w:
            # lesson 3: the hours of the week between the two storms
            wk = [m for m in marks if m["spell"] in w["week"]]
            row["week"] = {"spells": w["week"], "from_h": wk[0]["from_h"], "to_h": wk[-1]["to_h"]}
        winters.append(row)
        print(f"{w['id']:8s} {hours} h, {hours // 24} days; depth at the end {out[-1, 16]:.2f} m; released by itself: {[(r['h'], round(r['thick_m'], 2)) for r in released]}")
    for w in WINTERS:
        out, st = runs_out[w["id"]]
        lay = np.zeros((len(st), lmax_all, 6), np.float32)
        for k, s in enumerate(st):
            lay[k, : len(s)] = s
        ref_parts += [out, lay]
        ref_rows.append({"id": w["id"], "hours": int(len(out)), "steps": len(st)})

    meta = BL.common_meta(sh, site, info, P, 0, total_h, 0.0, id="made", name="Made-up winters at a slope above Paradise", mark_step=-1, step_h=1,
                          reference=[], ext=teach.EXT)
    # lesson 6: Foehn's skier factor by slope angle, so the page can tilt the load test
    meta["skier_factor_deg"] = [round(float(C.skier_factor(float(a))), 6) for a in range(0, 61)]
    meta.update({"made_by": "web/snowblock/live/bake_made.py", "start_utc": START_UTC, "file": "made.bin.gz", "bytes": len(blob),
                 "layout": ["init", "forcing", "draw", "ext"], "spell_hours": total_h, "spells": spells, "winters": winters,
                 "note": "Each spell's 'from' is where in the study's record its days come from; the course's words name no date."})
    (OUT / "made.bin.gz").write_bytes(gzip.compress(blob, 9))
    (OUT / "made.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    rblob = b"".join(np.ascontiguousarray(p, np.float32).tobytes() for p in ref_parts)
    (OUT / "made-ref.bin.gz").write_bytes(gzip.compress(rblob, 9))
    (OUT / "made-ref.json").write_text(json.dumps({"made_by": "web/snowblock/live/bake_made.py", "nout": C.NOUT, "lmax": lmax_all, "step_h": DAY,
                                                    "winters": ref_rows, "bytes": len(rblob)}, indent=1))
    print(f"made.bin.gz {(OUT / 'made.bin.gz').stat().st_size / 1e3:.0f} kB, made-ref.bin.gz {(OUT / 'made-ref.bin.gz').stat().st_size / 1e3:.0f} kB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
