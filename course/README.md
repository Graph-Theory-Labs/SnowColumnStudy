# The course: *Why snow slides*

An avalanche-awareness course for beginners, built on the Snow Column Demonstration. Each
lesson is a short experiment on the snow block. You predict what will happen, run it, see the
result, and answer a check question. It's written so an instructor can also use it in class.

*Why snow slides* is a placeholder name (`COURSE_NAME` in `src/course/content.ts`). The course
will get its own name later.

- **Opening it:** the page opens on the course map. `?lesson=3&step=2` opens a lesson at a
  step, and `?lesson=final` opens the final challenge. `?lab` opens the snow lab instead, and
  `?learn` forces the course.
- **Progress:** progress and the units choice are kept in the browser's `localStorage`
  (`snowcourse.v1`, `snowcourse.units`). Nothing is sent anywhere.

## Lessons

There are four units, fourteen lessons and a final challenge, about an hour in all. Lessons
marked ★ form a short path through the course. The winter ids in the last column are the
made-up winters each lesson runs on (see [Made-up winters](#made-up-winters)).

| # | Lesson | Min | What it shows | Winters |
|---|---|---|---|---|
| | **Unit 1: How snow builds up** | | | |
| 1 ★ | One square metre of snow | 2 | The parts of a slab avalanche (slab, weak layer, bed surface), found on the block | `facets` |
| 2 | A winter, storm by storm | 3 | Storm layers settle, getting thinner and denser | `storms` |
| 3 ★ | Making a weak layer | 4 | Four weeks of weather and what each leaves for the next storm to bury: facets, surface hoar, a melt-freeze crust, a sun crust | `week-cold`, `week-calm`, `week-rain`, `week-sun` |
| 4 | Burying it | 3 | Storm snow gains strength within days, but buried facets don't (storm slab against persistent slab) | `facets`, `buried` |
| | **Unit 2: How a slab breaks** | | | |
| 5 ★ | Weight on top: a storm slab | 3 | The weight test the day after a storm, then four days later | `buried` |
| 6 | Steepness | 3 | The same layers tilted from flat to 55°: the steeper, the less weight it takes | `buried` |
| 7 | You are the trigger | 4 | Standing, weighting the skis, and jumping, on facets under one storm and under two | `one-storm`, `buried` |
| 8 ★ | Cracks that spread | 6 | A skier on the slope, then from flat ground below: the crack runs and the slab slides | `buried` |
| | **Unit 3: Wind, sun and warmth** | | | |
| 9 ★ | The wind moves the snow | 4 | The same west-wind storms on slopes facing east (lee), north (cross-loaded) and west (windward) | `wind-lee`, `wind-across`, `wind-into` |
| 10 | Which way a slope faces | 3 | A sunny week on a north face keeps its facets; a south face crusts | `face-north`, `face-south` |
| 11 | Warm-ups and rain | 3 | Rain on new snow against none, and two warm spring days | `rain`, `norain`, `spring` |
| | **Unit 4: From the snow to the field** | | | |
| 12 | Avalanche problems | 4 | The five danger levels, then naming four problems from blocks: storm, wind, persistent and wet slab | `buried`, `rain`, `wind-lee` |
| 13 ★ | Red flags | 3 | Six warning signs, each tied to a moment from an earlier lesson | `buried`, `rain`, `spring`, `wind-lee` |
| 14 ★ | Before you go | 2 | Four habits, with links to avalanche.org, avalanche.ca and the American Avalanche Association | `facets` |
| | **Final challenge** | | | |
| — | Three slopes, one forecast | 10 | A practice forecast and three slopes from one winter. For each slope: which problems are there, would a ski turn set it off, and which signs the climb would have shown | `final-west`, `final-south`, `final-east` |

Inside the code the final challenge is lesson 20 (`FINAL` in `content.ts`), so lesson 15
keeps its number for later. Each lesson ends with "Course map" and "Next lesson ›" buttons,
and both mark the lesson done. After the challenge, the map's last row, "Free mode", opens
the snow lab.

## Made-up winters

Lessons 1 to 14 and the challenge run on made-up winters rather than the real cases. This
keeps the lessons away from real accidents, and it lets each experiment change one thing at a
time.

`live/bake_made.py` builds them. It picks whole days of real weather from the study's record
by rule: storms of dry snow in light wind, quiet mild days, a cold clear week, rain then a
freeze, and so on. It joins them end to end, then runs the model from bare ground on one
slope:

- **The slope:** release area 8397, on the west side of the Nisqually valley about 3.8 km from
  Paradise. It is at 1,730 m, faces east, and is 38° steep. Its storms are among the calmest
  nearby, so new snow lands light. No accident is recorded there.
- **The winters:** there are 19 of them, listed in the table above. Some carry their own model
  settings. For example, lesson 3's weeks grow surface hoar, and lesson 9's winters use the
  wind-loading teaching rule.
- **The data:** `public/data/live/made.json` and `made.bin.gz`. `made.json` records which days
  each spell came from. The lesson text names no dates.
- **On the page:** the page runs each winter live on the GPU (`LiveColumn.made` in
  `src/live.ts`). `?cond=live-made&made=<id>` opens one in the snow lab.

## How the course drives the page

The course has no engine of its own. `src/main.ts` hands it a `CourseEngine` (defined in
`src/course/course.ts`). Through it, the course sets the case and hour, moves the camera and
frames the block, outlines depth ranges on the block, and reads the layers. It also runs the
load tests through `test`, `testState` and `stopTest`. A second, private test, `rate`, reads
layer strengths without disturbing the test on screen. While the course is open, the snow
lab's own panels are hidden.

| File | What it is |
|---|---|
| `course.ts` | The course map, the lesson player, the engine interface, and saved progress |
| `content.ts` | The outline: units, lessons, minutes, the short path, and the course name |
| `lesson1.ts` … `lesson14.ts`, `final.ts` | The lessons and the final challenge |
| `ui.ts` | The shared question card and winter cards |
| `finish.ts` | The buttons at the end of each lesson |
| `diagram.ts` | The layer diagram beside the block |
| `sketch.ts` | Lesson 1's drawing of a slab avalanche |
| `units.ts` | The Metric / US switch |
| `glossary.ts` | The glossary (53 terms) and the links from lesson text |
| `style.ts` | The course's CSS |

## Units and glossary

**Units.** A Metric / US switch sits in the top bar. Browsers set to US English start in US
units, and all others start in metric. `?units=us` or `?units=metric` sets the units for one
visit. Every quantity is written both ways, so the switch swaps the text in place without
losing your place in the lesson. Crystal sizes stay in millimetres, as US forecasts give them.

**Glossary.** A Glossary button in the top bar opens the course's 53 terms. The current
lesson's terms come first. The first time a glossary word appears on a card, it is a link that
opens the glossary at that entry. The definitions are written from the Avalanche Encyclopedia
entries quoted in `claims.md`.

## Design choices

- **Audience:** people new to avalanches, at awareness level.
- **No scores.** Every answer is explained, right or wrong.
- **Danger levels:** the five danger levels are named in lesson 12 only, not in the glossary
  or anywhere else.
- **No "this is not a forecast" disclaimer.** It's a curriculum, not a forecast.
- **Sourced claims:** every factual sentence is listed in [`claims.md`](claims.md) with its
  source. Numbers about the snow are read from the block when the lesson runs, so the text
  follows the model if a winter changes.

## Checks

- `node checks/learn.mjs` walks the whole course headless, on a desktop and on phone-sized
  screens. It checks:
  - each lesson's point against the block (for example: steeper slopes break under less
    weight, and the lee slope ends up deepest)
  - the units switch
  - that the top bar fits at phone and iPad widths
  - the glossary and the linked words
  - saved progress and Back navigation

  Screenshots go to `checks/out-learn/`.
- `node checks/live_check.mjs` runs each made-up winter on the GPU and compares it hour by hour
  with the CPU run from `bake_made.py`.
- `node checks/thumbs.mjs` re-renders the course map's thumbnails into `public/course/`. It
  isn't a check. After running it, bump `THUMBS_V` in `course.ts` so browsers fetch the new
  images.

## Status

- All fourteen lessons and the final challenge are built, and they're hosted unlisted with the
  page.
- Lesson 15, which moves to a real slope, is planned but not built.
- Three other pieces aren't built yet: the before-and-after questions, the
  warm-ups, and "read the block".
- This is a portfolio demo. No avalanche professional has reviewed the course, and it doesn't
  replace hands-on avalanche training.
- **Open bug:** on an iPhone, the final challenge's second slope once stuck on "Reading the
  slope…". A race found while looking into it was fixed, and the button now offers "Try
  again" after 20 s. The cause on the phone isn't confirmed, because phone GPUs aren't covered
  by the checks.
