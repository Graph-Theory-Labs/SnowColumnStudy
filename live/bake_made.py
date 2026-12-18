"""Made-up winters for the course (web/snowblock/src/course): real weather spells at a slope above Paradise, cut from
the study's record, joined end to end and run from bare ground.

    python -I web/snowblock/live/bake_made.py

(from the avalanche study's root, in the study's Python environment, with numba, matplotlib and pyproj). The course's lessons 1 to 14 stay on made-up winters, so they teach on
clean, chosen weather and stay apart from the real cases and their accidents. A made-up winter is a string of spells,
each a run of whole local days of the record at the course's slope: a storm, a few quiet days, a cold clear week,
rain then a freeze, warm sunny days. Real spells keep each hour's weather consistent (cloud, longwave, wind and
humidity belong together). Where the hours come from is kept in made.json; the course's words name no date.

The slope: the study's release area 8397, on the west side of the Nisqually valley, about 3.8 km from Paradise. It is
at 1,730 m, faces east (89 degrees) and is 38.4 degrees steep: typical avalanche terrain, away from every accident in
the study's records. It was chosen among the release areas within 4.5 km of Paradise for calm storms. A first
choice, area 8122 on Mazama Ridge at 2,042 m, had storms so windy that all their snow was packed by the wind within
hours, and lesson 2 needs new snow that lands light and settles.

Lesson 3's weather cards are four more winters that differ in one week only. Each has the same start (a storm, then
quiet days) and the same storm after, which starts calm so it can bury surface hoar whole. Between them goes one of
four weeks: cold and clear, clear calm nights, rain then a freeze, or warm sun. These four run with their own settings,
surface hoar grown as the teaching rule grows it ("settings" in made.json). The page and the checks run them the same
way.

Writes, in public/data/live/:
- made.json: the slope, the settings, every spell (its kind, days, totals and where in the record it comes from),
  and the nineteen winters' recipes (several with their own settings), and Foehn's skier factor by slope angle;
- made.bin.gz: the bare column the winters start from, then each spell's hours of weather (as bake_live.py writes a
  live case's: forcing, drawing, and teach.EXT's light and wind direction);
- made-ref.json and made-ref.bin.gz: the CPU runs of each winter (hourly diagnostics, stacks once a day) for the
  checks.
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
    """Every local day (08 to 08 UTC) from October to May, 2006 to 2025, at the slope: its hours' weather, summed."""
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
                    # for lesson 3's spells: the night's strongest wind and its cloud, and the hours' wind and snowfall
                    "wnight_max": float(u10[night].max()), "cloud_night": float(cloud[night].mean()), "u10": u10.tolist(), "snow_h": snow.tolist(),
                    # for lesson 9: where the wind blew to over the day (east, north), weighted by its speed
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

HOAR_WIND = 3.5  # m/s at 10 m: column.PARAMS hoar_wind, above which no surface hoar grows and the wind breaks what there is


def pick(days, used):
    """The spells the winters use, chosen by rule (the first that fits, in the record's order): reproducible, and each
    one clean of its kind."""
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
        """The first n days in a row, of any kinds, that fit (in the record's order)."""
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
        """Whether the wind stays under HOAR_WIND until the first `first_kg` kg/m2 of snow have fallen: snow that
        lands on surface hoar is held back until 2 cm have gathered (hoar_hold_m), so a storm that starts calm buries
        the hoar whole."""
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
    # storms of dry snow in light wind, small to large, so new snow lands light and settles
    S["storm-a"] = first("storm", 1, lambda bl: 18 <= tot(bl, "snow") <= 26 and mean(bl, "tmean") <= -2.5 and calm(bl, 8.5))
    S["storm-b"] = first("storm", 2, lambda bl: 40 <= tot(bl, "snow") <= 60 and mean(bl, "tmean") <= -2.5 and calm(bl, 8.5))
    S["storm-c"] = first("storm", 1, lambda bl: 26 <= tot(bl, "snow") <= 34 and mean(bl, "tmean") <= -3 and calm(bl, 8.5))
    # a big storm to build the base on (any wind)
    S["storm-d"] = first("storm", 2, lambda bl: 50 <= tot(bl, "snow") <= 80 and mean(bl, "tmean") <= -3)
    # quiet, cloudy, mild days for the snow to settle
    S["quiet-a"] = first("quiet", 3, lambda bl: mild(bl) and tot(bl, "snow") < 6)
    S["quiet-b"] = first("quiet", 2, lambda bl: mild(bl) and tot(bl, "snow") < 4)
    S["quiet-c"] = first("quiet", 2, lambda bl: mild(bl) and tot(bl, "snow") < 4)
    # rain on snow, then a hard freeze: a crust; a dusting of light new snow on it; then cold clear days: facets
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
    # lesson 3's weeks between two storms (picked after the rest, so every spell above stays as it was)
    dry = lambda b: b["snow"] < 0.3 and b["rain"] < 0.1  # noqa: E731
    # clear, calm nights: frost grows surface hoar wherever the night wind stays under hoar_wind
    S["calmclear-a"] = window("calmclear-a", 4, lambda bl: all(dry(b) and b["cloud_night"] <= 0.25 and b["wnight_max"] <= HOAR_WIND and b["tmax"] <= 3 for b in bl))
    # rain, then a freeze the next day: two days in a row of the record
    pair = window("rain-b", 2, lambda bl: bl[0]["rain"] >= 10 and bl[0]["snow"] < 12
                  and bl[1]["snow"] < 1 and bl[1]["rain"] < 0.2 and bl[1]["tmax"] <= 0 and bl[1]["cloud"] <= 0.4)
    S["rain-b"], S["freeze-b"] = pair[:1], pair[1:]
    # warm, sunny days in midwinter (an inversion): the sun melts the surface by day and it freezes by night
    S["warmsun-b"] = first("warmsun", 5, lambda bl: 4 <= mean(bl, "tmax") <= 9 and mean(bl, "cloud") <= 0.2 and calm(bl, 9), "midwinter")
    # a storm that starts calm, so it buries surface hoar whole, and stays light enough in the wind not to pack its snow
    S["storm-e"] = window("storm-e", 2, lambda bl: calm_start(bl) and 30 <= tot(bl, "snow") <= 50 and tot(bl, "rain") < 0.1 * tot(bl, "snow")
                          and mean(bl, "tmean") <= -3 and calm(bl, 7))
    # lesson 4's two weeks after that storm: mild, cloudy days with flurries at most, so the storm's snow settles and
    # bonds and nothing new grows on the surface. The record has no quiet spell longer than three days at this slope,
    # its quiet fortnights are clear enough to facet the new snow in the thin pack, and the mild quiet days are all used
    # above; so two-day spells, a little snow allowed.
    for q in "abcd":
        S[f"flurries-{q}"] = window(f"flurries-{q}", 2, lambda bl: all(b["k"] in ("quiet", "other") for b in bl) and -5 <= mean(bl, "tmean") <= -1
                                    and mean(bl, "cloud") >= 0.6 and tot(bl, "snow") < 10 and tot(bl, "rain") < 0.3
                                    and max(b["tmax"] for b in bl) <= 1 and calm(bl, 9))
    # lesson 9: storms of dry snow on a strong west wind (blowing towards the east), so the wind moves snow from
    # west-facing slopes to east-facing ones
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

# Lesson 3's four winters: the same start (a storm, then quiet days) and the same storm after, with one week of weather
# between them, the learner's pick. They run with surface hoar grown as the teaching rule grows it (bake_live.py's
# "hoar" variant), so a clear, calm night can leave hoar for the storm to bury.
HOAR = {"hoar": 1.0, "hoar_gain": 2.5}


def _week(wid: str, name: str, week: list[str]) -> dict:
    return {"id": wid, "name": name, "lessons": [3], "spells": ["storm-d", "quiet-a", *week, "storm-e", "quiet-c"], "week": week, "settings": HOAR}


WINTERS += [
    _week("week-cold", "Cold and clear", ["coldclear-a", "coldclear-b"]),
    _week("week-calm", "Clear, calm nights", ["calmclear-a"]),
    _week("week-rain", "Rain, then a freeze", ["rain-b", "freeze-b"]),
    _week("week-sun", "Warm and sunny", ["warmsun-b"]),
]

# Lesson 4: lesson 1's winter ("A cold, clear spell": facets on a rain crust, buried by two storms), run on ten more
# days of mild, cloudy weather with flurries. The storms' snow bonds; the facets under it don't. Its first 528 hours
# are "facets"'s, hour for hour, so lesson 1's block is in it. (In this thin snowpack the newest snow starts to facet
# itself about eleven days after the storms, so the lesson looks at ten.)
# Lesson 9: the same six storms on west winds, on a slope facing away from the wind (east, its lee), across it
# (north) and into it (west), with the teaching wind rule moving the snow.
_WIND = ["storm-d", "windy-a", "quiet-a", "windy-b", "quiet-b", "windy-c", "quiet-c", "windy-d", "flurries-a", "windy-e", "flurries-b", "windy-f", "flurries-c"]
WINTERS += [
    {"id": "wind-lee", "name": "West winds, a slope facing east", "lessons": [9, 12], "spells": _WIND, "settings": {"aspect_deg": 90.0, "wind_load": 1.0}},
    {"id": "wind-across", "name": "West winds, a slope facing north", "lessons": [9], "spells": _WIND, "settings": {"aspect_deg": 0.0, "wind_load": 1.0}},
    {"id": "wind-into", "name": "West winds, a slope facing west", "lessons": [9], "spells": _WIND, "settings": {"aspect_deg": 270.0, "wind_load": 1.0}},
]

# Lesson 10: lesson 3's sunny January week, on a slope facing north and one facing south.
WINTERS += [
    {"id": "face-north", "name": "A sunny week, facing north", "lessons": [10], "spells": ["storm-d", "quiet-a", "warmsun-b", "storm-e", "quiet-c"],
     "week": ["warmsun-b"], "settings": {**HOAR, "aspect_deg": 0.0}},
    {"id": "face-south", "name": "A sunny week, facing south", "lessons": [10], "spells": ["storm-d", "quiet-a", "warmsun-b", "storm-e", "quiet-c"],
     "week": ["warmsun-b"], "settings": {**HOAR, "aspect_deg": 180.0}},
]

# Lesson 7: lesson 1's winter with only its first storm on the facets, then quiet days: a daylight noon with the facets
# under one storm's snow, to set beside "Buried facets" under two. Its first 456 hours are "facets"'s.
WINTERS.append({"id": "one-storm", "name": "Facets under one storm", "lessons": [7],
                "spells": ["storm-d", "quiet-a", "rain-a", "freeze-a", "dust-a", "coldclear-a", "coldclear-b", "storm-b", "quiet-c"],
                "week": ["coldclear-a", "coldclear-b"]})

# Lesson 11: "Rain on snow" without its rain: the same storm, then quiet days, to set beside it.
WINTERS.append({"id": "norain", "name": "A storm, then no rain", "lessons": [11], "spells": ["storm-d", "quiet-b", "storm-a", "quiet-c"]})

# The final challenge: lesson 1's start (a storm, quiet days, rain then a freeze, and the cold, clear spell that grows
# facets on the crust), then lesson 9's six storms on west winds, on three slopes from the same storms: facing west
# (into the wind), south (across it, and in the sun) and east (its lee). The forecast it reads is made up from these.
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
    # the layout: the bare column, then every spell's forcing (hours x 9), then their drawing (x 7), then their light (x EXT)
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
    # lesson 6: Foehn's skier factor by slope angle, so the page can tilt the load test without computing it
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
