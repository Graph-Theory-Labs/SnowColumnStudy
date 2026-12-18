# Snow Column Demonstration

A browser demo of the avalanche study's snowpack model. It shows a 1 m × 1 m column of
snow cut out in a snow pit, built hour by hour from recorded weather. You can load it until a
layer fails and watch the slab slide, and you can see how the model scores against
measurements. The page opens on a beginner course, *Why snow slides*, that runs on the same
engine.

- **Live:** https://graphtheorylabs.com/snowcolumn/ (unlisted, with a `noindex` tag)
- **Browser:** needs WebGPU. There is no fallback renderer.
- **Part of:** a larger avalanche study, which isn't in this repository. The page builds and
  runs without it. Only the scripts that rebuild the data need it.

## What's on the page

### The course (default)

The course has fourteen lessons and a final challenge for people new to avalanches. They run
on *made-up winters*: real weather spells from the study's record at a slope near Paradise,
joined end to end and run from bare ground. Progress stays in the browser (`localStorage`).
Nothing is sent anywhere.

- [`course/README.md`](course/README.md) covers the decisions behind the course and each lesson.
- [`course/claims.md`](course/claims.md) lists every factual claim with its source.
- `?lesson=3&step=2` opens a lesson at a step. `?lesson=final` opens the challenge.

### The snow lab (`?lab`)

The research view. Pick a case, play the season forward, and test the snowpack.

**Baked cases.** These are precomputed by `bake.py` from the study's own runs.

| Case | Site | Steps | Notes |
|---|---|---|---|
| Edith Creek–like slope, Nov–Dec 2007 | 1,787 m, 48°, faces ESE | hourly | Ten variants: as recorded, 2 °C colder or warmer, 0.5× or 1.5× snowfall, no facets, calm-air snow, no wind packing, and nearby north- and south-facing slopes. A snowshoer released a 25 cm slab on 18 Dec 2007; red tape on the block marks that depth. |
| Paradise snow pillow, 19 winters (2006–2024) | 1,570 m, flat | daily | The measured depth from the SNOTEL station is shown on a snow stake. Flat ground has no shear, so this case tests settling and melt, not stability. |
| Ingraham Direct crown, 20 May – 8 Jun 2010 | 3,800 m, 42°, faces E | hourly | Variants: as built, 2× and 3× snowfall, and all of the wind-moved snow. The reported slab (1–2 m) is from 5 June. |

**Live runs.** These run the model on your GPU (`src/column.wgsl`), not from baked data. The
sliders change air temperature (−4 to +4 °C) and snowfall (0.25× to 3×). Switches turn off
facet growth or wind packing, or make snow fall as in calm air. The crown also has a slider
for the share of wind-moved snow, and Paradise has a winter picker. A full run takes 0.1 to
1.1 s.

Any live run can also grow surface hoar. The Edith Creek and crown runs can also turn the
slope to face another way and add wind loading. These are teaching rules, as is the crack
propagation the skier tests use (see [Teaching rules](#teaching-rules)).

**Views.** There are three:

- realistic snow
- layer types, in the study's colours
- strength margin, each layer coloured by its natural stability index

Labels name each run of layers ("facets · 9–12 days") and mark the weakest one.

**Load tests:**

- **Weight on top** adds weight until the first layer fails.
- **A skier** increases a skier's line load until a crack in the weak layer spreads.
- **A skier on flat ground below** starts the crack 15 m downhill. The crack then travels up
  into the slope.

If the slope is steeper than the failed layer can hold, the slab slides off. Otherwise the
layer collapses with a "whumpf".

**Chart and readout.** For the sloped cases, the chart shows the lowest natural and skier
stability index at each step. For Paradise, it shows modelled against measured depth. The
readout gives the step's weather, the depth, the weakest layer, and the layer under the
pointer.

**Report card.** This shows how the model holds up, hits and misses alike, using the study's
own result files:

- **Against exact answers:** heat flow, freezing fronts, mass and energy conservation,
  settling, the stability indices worked by hand, and more. Every check passes.
- **Against measurements:** settling and density at Paradise are close. Spring melt is too
  slow (about a week late). Wind-moved snow failed and is left out. Edith Creek is a hit, and
  the Ingraham Direct crown is a miss. Against the avalanche record, the model adds nothing
  beyond snowfall.

### Teaching rules

The course needs to show some things the study's model doesn't do well yet. Each of these
follows a published rule. None of them change the study's own runs: the model's settings for
them default to off, and the crack rule runs only in the page's load test.

| Rule | Where | Source |
|---|---|---|
| Slope aspect (sun on a slope facing any direction) | `live/teach.py`, `src/column.wgsl` | the study's own slope shortwave |
| Wind loading, lee and cross-loading | `live/teach.py`, `src/column.wgsl` | SNOWPACK virtual slopes (Lehning et al.), Tabler transport |
| Surface hoar that grows | `sim/column.py` (`hoar` switch), `src/column.wgsl` | the study's rule, with a gain on frost |
| Cracks that spread (critical crack length, collapse, slab friction) | `live/crack.py`, `src/loadtest.wgsl` | Gaume et al. 2017, Richter et al. 2019, van Herwijnen et al. |

None of these are validated against Rainier observations. The sources are listed in full in
the Python files. You can also lay surface hoar by hand on a live run with
`&hoar=<mm>&hoar_at=<UTC>`.

## Getting started

Requirements:

- Node 22 or newer (see `.nvmrc`)
- Python 3, to serve the build locally

```bash
npm install
```

```bash
npm run build
```

`npm run build` runs `build.sh`. It type-checks, bundles `src/main.ts` (with its WGSL
shaders as text) into `dist/`, and copies `public/` into `dist/`. There is no dev server or
watch mode, so rebuild after each change and reload the page.

To view it, serve `dist/` and open http://127.0.0.1:8000/ (add `?lab` for the snow lab):

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

## Rebuilding the data

The baked data is committed in `public/data/` (about 24 MB), so you only need to re-bake when
the study's model changes.

**These scripts can't run from a clone of this repository alone.** They import the avalanche
study's model (`sim/`) and read its weather and terrain data, none of which is included here.
They expect this repository at `web/snowblock` inside the study, and run from the study's root
in its Python environment (numba, matplotlib, pyproj):

| Command | Writes |
|---|---|
| `python -I web/snowblock/bake.py` | The baked cases, `manifest.json` with the report card, and `checks/reference.json` |
| `python -I web/snowblock/live/bake_live.py` | Each live case's weather and starting state, plus the CPU runs the GPU is checked against (`public/data/live/`) |
| `python -I web/snowblock/live/bake_made.py` | The course's made-up winters (`made.json`, `made.bin.gz`, `made-ref.*`) |
| `python -I web/snowblock/terrain/bake_terrain.py` | The terrain and forest around each site (`public/data/terrain/`) |
| `python -I web/snowblock/live/crack_reference.py` | `checks/crack_reference.json` |

## Checks

The checks drive headless Chromium on the GPU through Playwright. They launch it with Vulkan
flags, so they expect a Linux machine with a working GPU. They were written and run on an RTX
3090. Build first. Each check serves `dist/` itself on a local port unless you pass a URL, so
the same checks can run against the hosted copy.

One-time setup:

```bash
npx playwright install chromium
```

| Check | What it verifies |
|---|---|
| `node checks/check.mjs [out] [url]` | The GPU's stability indices and breaking loads match `checks/reference.json`, and every case renders without console errors. Saves screenshots. |
| `node checks/live_check.mjs [url]` | The model on the GPU matches the study's CPU run hour by hour (depth within hundredths of a millimetre, indices within about 1e-4, the same layers and releases) |
| `node checks/crack_check.mjs [url]` | The crack rule on the GPU against `live/crack.py` |
| `node checks/labels.mjs <out>` | Labels don't overlap, stay on screen, run in depth order, and respond to pointer and tap |
| `node checks/loading.mjs <out>` | The loading screen at full speed and on throttled connections, including failed downloads |
| `node checks/stability.mjs [out] [dist\|url]` | Case-switch races, a lost GPU device, a GPU process crash, and oversized canvases |
| `node checks/learn.mjs [url]` | Walks through the whole course, on desktop and phone |
| `node checks/site.mjs [url]` | The hosted copy: both addresses, headers, the `noindex` tag, credits, and a live run |

These scripts are tools for looking at the page, not pass/fail checks:

- `look.mjs`: screenshots at given URLs
- `slide.mjs`, `anim.mjs`, `click.mjs`: frames through a load test
- `perf.mjs`: GPU time per pass
- `thumbs.mjs`: renders the course map's thumbnails into `public/course/`

## URL parameters

Any of these, apart from `?learn`, opens the snow lab instead of the course.

| Parameter | Effect |
|---|---|
| `?lab` | Open the snow lab |
| `?learn` | Open the course, whatever else is set |
| `cond=<id>` | Case. Ids are in `public/data/manifest.json`. The live runs are `live-edith`, `live-paradise` and `live-crown`. |
| `hour=<step>` | Step to open at. Edith Creek's report is step 1150 and the crown's is 395. |
| `mode=0\|1\|2` | View: realistic, layer types, strength margin |
| `test=weight\|skier\|remote` | Run a load test on open |
| `play=0\|1` | Play or pause |
| `card=1` | Open the report card |
| `yaw=` `pitch=` `dist=` | Camera. `yaw=0` looks up the slope from below. |
| `air=` `snowfall=` `facets=0` `pack=0` `calm=1` `drift=` `winter=` | Live-run settings |
| `aspect=<deg>` `wind=1` `grow=1` | Teaching rules on a live run |
| `hoar=<mm>&hoar_at=<UTC>` | Lay surface hoar by hand on a live run |
| `labels=0`, `sound=0` | Turn off labels or sound |
| `panel=open\|closed` | Start with the control drawer open or folded |
| `q=low\|high` | Force the phone or the full rendering tier |
| `fps=1` | Show the frame rate |
| `blend=0` | Step through the record without blending between steps |
| `time=` | Hold the clock still (for comparing renders) |

## Hosted build

```bash
npm run build:site
```

`npm run build:site` runs `site.sh`. It builds, then copies `dist/` to `site/` and makes three
changes:

- adds `<base href="/snowcolumn/">`, so the page also works at `/snowcolumn` without the slash
- drops the source map
- fails if the `noindex, nofollow` tag is missing

The output is all static files. Hosting and deploys are not part of this repository. After a
deploy, check the live page:

```bash
node checks/site.mjs https://graphtheorylabs.com/snowcolumn/
```

## Layout

```
bake.py                 baked cases, report card, checks/reference.json
build.sh, site.sh       local build (dist/) and hosted build (site/)
src/
  main.ts               the page: cases, playback, camera, readout, chart, report card
  column.wgsl, live.ts  the snow model on the GPU, and running it from the page
  loadtest.wgsl, .ts    the load tests
  scene.wgsl, render.ts realistic view: terrain, trees, pit, block, snowfall
  sky.wgsl, tone.wgsl   sky and lighting; exposure, white balance, tone curve
  terrain.ts            terrain textures and tree placement
  labels.ts             labels drawn over the canvas
  loading.ts            loading screen and the shared fetcher
  sound.ts              whumpf and crack sounds (Web Audio)
  data.ts, mat.ts       data decoding, matrix helpers
  course/               the course: map, lesson player, lessons 1–14, final challenge
live/                   live-run bakes, teaching rules, crack rule, float32 trial
terrain/                terrain bake
public/                 index.html, style.css, about.txt (credits), data/, course/ images
checks/                 headless checks and their reference data
course/                 course decisions and sourced claims
```

## Known limitations

- The model has no extended column test (tapping). The crack rules are for teaching and are
  not validated.
- Aspect and wind loading only apply to Edith Creek and the crown. Paradise is flat.
- Live runs start from the study's state on 1 October of their season, so changed settings
  don't reach back to 2006.
- Buried surface hoar is drawn at least 8 mm thick so that it's visible. The model's own
  layers are 1–2 mm.
- A released slab slides 1.3 m as rigid boxes. It doesn't break up or fall into the pit, and
  every crack runs at the same slowed speed.
- Labels don't know about the pit walls. They can point at a spot a wall hides, though the
  camera usually avoids this.
- Testing is headless Chrome on an RTX 3090. Safari, phone GPUs, and live runs on a phone
  haven't been checked systematically.

## Data and credits

The full credits are in [`public/about.txt`](public/about.txt), which the page links as
"Data". They cover NOAA NARR weather, NRCS SNOTEL at Paradise, National Park Service accident
accounts, USGS 3DEP, Copernicus WorldDEM-30, ESA WorldCover, and Meta/WRI canopy height.

Before listing the page publicly:

- The Edith Creek account is hosted by the Northwest Avalanche Center under non-commercial
  terms; the narrative itself is the Park Service's.
- The page names two fatal accidents by place and date (Edith Creek, 18 Dec 2007; Ingraham
  Direct, 5 Jun 2010). It doesn't yet link the official reports.

## License

The code is under the [MIT License](LICENSE). The licence doesn't cover material that belongs
to others:

- **Data:** the files in `public/data/` are built from the sources credited in
  [`public/about.txt`](public/about.txt), and each source's terms still apply. The forest data
  is CC BY 4.0. The distant terrain was produced using Copernicus WorldDEM-30, whose licence
  requires its notices in `about.txt` to be passed on with the data.
- **Quotes:** the passages quoted in [`course/claims.md`](course/claims.md) belong to their
  publishers, mainly avalanche.org.
