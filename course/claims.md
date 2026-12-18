# Claims sheet

Every sentence in the course that states a fact, with where it comes from. The sheet is for
the avalanche educator who will review the course before it goes public. The course itself is
described in [`README.md`](README.md).

## How to read it

Each lesson has a table of its factual sentences. The **Kind** column says what backs each
one:

- **published:** a published source, quoted word for word under [Sources](#sources).
- **engine:** read from the snow block by the lesson's code while the lesson runs. Numbers in
  `{braces}` are filled in at that moment, so the words follow the block if a winter changes.
  The values shown in braces are examples.
- **definition:** true by what the words mean.

Many rows combine two kinds, such as "engine + published". The **Source** column names the
source entry, often with the words that back the sentence.

**Terms used in the tables:**

- **Strength against the pull:** the model's natural index. This is a layer's shear strength
  divided by the shear stress from the snow above it. At 1 a layer is only just holding; at 2
  it holds twice the pull.
- **Under a person:** the model's skier index, the same measure with a person's weight added.
- **A person's weight:** Gaume and Reuter's (2017) skier, as a load along the skis: standing
  780 N/m, weighting the skis 1,950 N/m, jumping 3,900 N/m. The snow lab and `live/crack.py`
  use the same values.

**Units.** The sentences here are given in metric. The course can also show US units
(`src/course/units.ts`). Numbers are converted, and a few phrases are worded differently:

| Metric | US units |
|---|---|
| "30 cm or more" | "A foot or more of new snow in a day" |
| "within about 1 to 1.5 m" | "within about 3 to 5 feet of the surface" (avalanche.org's own words) |
| "1.5 m down" | "A weak layer lies 5 feet down" |
| "in newtons a metre" | "in pounds a foot" |
| "kg/m³ (water is 1,000)" | "lb/ft³ (water is 62.4)" |
| "one square metre of it" | "one square metre of it (about a square yard)" |
| "A metre or more of snow" | "Three feet or more of snow" |

Crystal sizes stay in millimetres in both.

## Sources

Unless noted otherwise, every quote is from the US avalanche centres' Avalanche Encyclopedia
(https://avalanche.org/avalanche-encyclopedia/), read entry by entry on 11 December 2026. The
entries are grouped by the lesson that first uses them.

### Lessons 1 and 2

- **Slab**
  - "The reason slab avalanches account for the large majority of avalanche accidents is because their failures propagate across the slope and around the victim, making them harder to escape than a point release avalanche."
  - "Slabs can be hard or soft, thick or thin."
  - "Slabs form as snow settles and becomes denser or winds load or add cohesion to snow."
  - "Slabs release across a slope as one cohesive unit before disintegrating into moving debris."
  - "Slabs can be made up of multiple layers, but will act as one cohesive unit."
- **Weak Layer**
  - "The mechanical flaw responsible for slab avalanche failures. A layer of relatively weak snow sandwiched between layers of stronger snow."
  - "A slab avalanche occurs when a weak layer collapses and fractures under the weight of an overlying slab."
- **Bed Surface**
  - "The planar surface over which an avalanche releases and slides on."
  - "The bed surface can be any layer within the snowpack or the ground. Common bed surfaces include crusts or hard, old layers in the snowpack, or in many cases, avalanches slide along the weak snow that caused the initial failure."
- **Crown line / Fracture line**
  - "The top fracture surface of a slab avalanche."
- **Flank**
  - "The side of a slab avalanche, forming its lateral boundaries."
  - "Two flanks, on each side of the slab, are connected by the crown."
- **Loose snow avalanche**
  - "Loose snow avalanches release immediately below their trigger point and are typically smaller and more predictable than slab avalanches. As a result, they cause fewer avalanche fatalities."
- **Glide** (https://avalanche.org/avalanche-encyclopedia/avalanche/avalanche-release/glide/)
  - "The process of the entire snowpack sliding as a unit on the ground."
- **Snow Layer**
  - "The snowpack is stratified – or made up of layers upon layers stacked on each other."
  - "the snowpack stratigraphy tells the history of the season's snowpack. Snow layers initially form due to distinct weather episodes such as snowstorms, wind events, warm-ups, and dry spells. They then further evolve within the snowpack."
  - "In a snowpit, you can identify and classify layers based on distinct changes in hardness, grain size, grain shape, and density." (read 18 December 2026)
- **Settlement**
  - "The gradual consolidation of snow. Settlement is the slow process of snow consolidating either due to gravitational forces rearranging the grains or as a result of rounding metamorphism. In both cases the snow becomes stronger and denser. Settlement typically occurs fairly quickly in new snow."
- **Bonding (or Sintering)**
  - "Layers of the snowpack gaining strength as snow grains weld together."
  - "Bonding describes snow grains forming stronger bonds with one another both within a layer and also between adjacent layers."
  - "Sintering or bonding of the snow happens more readily in deep snowpacks and when temperatures are relatively mild."
  - "The snowpack stability improves as weak layers sinter or bond."
- **Snow metamorphism**
  - "Snow crystals are continuously evolving and changing. These changes are brought about by sublimation and deposition of water vapor, melting and freezing, overburden weight, wind redistribution, grain boundary diffusion, and more."
- **Human Trigger**
  - "In roughly 90% of avalanche accidents, the avalanche is triggered by the victim or someone in the victim's party" (read 8 December 2026; https://avalanche.org/avalanche-encyclopedia/avalanche/trigger/artificial-trigger/human-trigger/)
  - "Humans ... induce a “bulb” of stress into the snowpack that radiates in diminishing intensity away from them. In most cases, weak layers need to be within about 3 to 5 feet of the snow surface for human-triggered slides."

### Lesson 3

- **Faceting**
  - "A metamorphic process that causes snow grains to become angular with weaker bonds"
  - "This movement of water vapor changes the shape of snow grains to squares, cups, or other angular shapes which don't bond as well to surrounding grains. This process most commonly occurs near the snow surface, around crusts, or near the ground. Sometimes the entire snowpack can facet during prolonged cold spells or in a shallow snowpack."
- **Facets**
  - "Sugary or angular snow grains that form weak bonds with surrounding layers."
  - "Facets are a common type of persistent weak layer."
  - "When some layers in the snowpack are considerably warmer or colder than others, water vapor preferentially moves from warm snow to cold snow and re-aligns itself to transform existing snow into weak, angular snow crystals."
  - "strong temperature gradients most often result from clear, cold weather during the winter. This drives faceting between the relatively warm snow near the ground and the colder snow surface, especially when the snowpack is thin."
  - "Grains have angular corners and square edges."
- **Depth Hoar / Basal Facets**
  - "Depth hoar most commonly forms where the seasonal snowpack is shallow and exposed to prolonged cold temperatures, which create a strong temperature gradient from the relatively warm ground."
- **Surface Hoar**
  - "A fragile weak layer notorious for surprising behavior and persistent instabilities."
  - "Surface hoar develops as feathery crystals on the snow surface if the air above it is cooled to the frost point. The recipe for effective surface hoar growth is rather specific: a clear, cold sky, a high relative humidity, and relatively calm winds. When these conditions come together, surface hoar can form very quickly, just like the frost on your windshield. It is equally challenging for these fragile feathers to survive on the snow surface. Wind, rain, sun, or sluffs can easily destroy surface hoar before it gets buried. Thus, the spatial patterns of a buried surface hoar layer can be fickle and “pockety”."
  - "Carefully tracking the formation and location of preserved surface hoar before it gets buried is the best strategy for avoiding the problems it causes in the future."
- **Melt-freeze crust**
  - "A crust that forms when a wet snow layer (from melt or rain) refreezes."
  - "Wetting the snow surface may be caused by rain, strong sunshine, warm air temperatures, and/or a ‘greenhousing’ solar radiation effect. The thickness and hardness of these crusts depends on the amount of water available to re-freeze and the intensity of the freeze."
- **Rain crust**
  - "Rain crust is often used as a catch-all term to describe crusts that form from rain-on-snow events. More commonly, rain causes snowmelt that is technically classified as a melt-freeze crust"
  - "If facets develop around a rain crust, they can plague the snowpack for most of the season as a persistent weak layer."
- **Sun crust**
  - "Sun crusts are generally thin, breakable surfaces that form when radiation from the sun melts a near-surface snow layer and it subsequently refreezes from radiative cooling."
- **Faceted crust / near-crust faceting**
  - "A relatively hard and slick layer (a crust) with a faceted persistent weak layer above or below."
  - "Crusts that form early season or mid-winter often develop weak facets above or below them."
  - "The result after the snow refreezes is a faceted crust: weak, angular snow grains above a hard, sliding surface."
- **Persistent Weak Layers**
  - "Long-lasting weak layers that can produce slab avalanches weeks or months after they get buried."
  - "Persistent weak layers are the culprit in most avalanche accidents because they can cause avalanches long after the obvious danger from a storm has passed."
  - "because weaknesses can last through an entire winter, they are capable of producing larger avalanches that break deeper into the season's snowpack than one might expect." (read 18 December 2026)
- **Storm snow weak layers**
  - "Relatively short-lived weaknesses within new-fallen or windblown snow."
  - "Unlike persistent weak layers, these instabilities have a relatively short lifespan, generally ranging from a few hours to a few days."

### Lesson 4

- **Storm Slab**
  - "Release of a soft cohesive layer (a slab) of new snow that breaks within the storm snow or at the interface between new and old snow."
  - "Storm Slab problems typically last between a few hours and a few days"
  - "Storm Slabs that form over a persistent weak layer (e.g. surface hoar, depth hoar, or near-surface facets) may be termed Persistent Slabs or may develop into Persistent Slabs, in which case, their instabilities will last longer"
  - "You can reduce your risk from Storm Slabs by waiting a day or two after a storm before venturing into steep terrain."
- **Persistent Slab**
  - "Release of a cohesive layer of snow (a slab), when the bond to an underlying persistent weak layer breaks."
  - "Persistent weak layers include surface hoar, depth hoar, near-surface facets, and faceted crusts. These layers can vary greatly over short distances and continue to produce avalanches weeks or even months after burial."
  - "They can be triggered long after a storm has passed or release under modest loading events."
  - "However, feedback is often irregular because of spatial differences in weak layer and slab thickness. Thus, tracks on a slope are not an indicator of stability."

### Lesson 5

- **Heavy snowfall or rain**
  - "Simply put, new snow or rain adds weight to the snowpack. The more weight you add and the faster you add it, the more likely the snowpack will reach its breaking point. Although the threshold for instabilities varies from slope to slope, a foot or more of new snow (or ~1.0” Snow Water Equivalent) in the past 24 hours is a rough rule of thumb for highlighting obvious instability."
- **Loading / Loading Rate**
  - "The snowpack is like someone lifting weights at the gym. If you add too much weight too quickly, it may fail. If you add small amounts of weight incrementally over a long time span, it is more likely to gain strength and adjust."
  - "in general, a foot of new snow, an inch of snow water equivalent, or heavy wind transport in the past 24 hours are all red flags warning of excessive loading."

### Lessons 6 to 14 and the final challenge

- **Slope Angle**
  - "Most slab avalanches initiate on slopes where the steepest slope angle is between 30° and 50° (about the steepness of a black or double black diamond run at a ski hill)"
  - "Avalanches initiating on slopes less than 30 degrees are rare because the incline is so flat. Slopes steeper than 50 degrees are so steep that small loose avalanches run frequently so they only rarely develop the structure for larger slab avalanches."
  - "96% of avalanches released on slope angles between 30 and 50 degrees, and most released on slopes between 34 and 45 degrees."
- **Runout zone**
  - "Even though the runout zone is not steep enough to start an avalanche, it is still in harm's way from overhead hazards."
- **Inclinometer**
  - "Inclinometers are used to measure slope angle, and thus, are an excellent tool for identifying avalanche terrain."
  - "There are also smartphone apps that measure slope angles"
- **Trigger point**
  - "sometimes dozens of people can travel across a slope before one unlucky person hits the trigger point"
  - "shallow areas where a thick overlying slab is softer or thinner, such as near rock outcrops or near the margins of a slab"
- **Remote Trigger**
  - "A remotely triggered avalanche occurs when a crack is initiated and propagates into adjacent terrain before causing a slab to release."
  - "you can initiate an avalanche while traveling on a flat slope below, above, or adjacent to an avalanche path."
- **Collapse (or Whumpf)**
  - "A sudden drop in the snowpack, often with a "whumpfing" sound. An obvious sign of instability."
  - "caused by the fracture of a lower snow layer"
  - "Collapses that propagate into surrounding steeper terrain can result in remotely triggered avalanches."
- **Shooting cracks**
  - "Shooting cracks indicate that all the ingredients are in place to trigger an avalanche, but the slope wasn’t quite steep enough to slide."
- **Wind loading**
  - "Wind erodes snow from windward features and deposits it into thicker drifts on the downwind side of ridges, gullies, or convexities."
  - "Winds often deposit snow 3 to 5 times faster than snow falling from the sky." (read 18 December 2026)
  - "Blowing snow and fresh drifts are indications of active or recent wind loading"
- **Wind Slab**
  - "Release of a cohesive layer of snow (a slab) formed by the wind drifted snow."
  - "below the leeward side of ridges or in crossloaded gullies"
- **Leeward**
  - "In North America, easterly aspects are commonly leeward terrain because most storm systems bring winds originating from a westerly direction."
  - "In some cases, leeward terrain is easy to identify because it is guarded by an overhanging cornice."
  - "Thicker drifts and dunes of wind deposited snow indicate leeward terrain."
- **Windward**
  - "Windward terrain typically has more bare ground exposed or holds shallower snow depths because it is subject to more wind erosion."
  - "Rippled erosional textures, called sastrugi, are characteristic of windward terrain."
- **Aspect**
  - "Forecasters commonly categorize terrain into 8 octants"
  - "a dangerous weak layer might form on all aspects, but get subsequently destroyed by the sun on southerly aspects."
- **Wet Slab**
  - "Release of a cohesive layer of snow (a slab) caused by meltwater weakening the bond between the slab and an underlying weak layer."
  - "Wet Slabs often occur during intense or prolonged warming events and/or rain-on-snow events."
- **Wet Loose**
  - "Wet Loose instabilities develop as sunshine, warming temperatures, and/or rain-on-snow wet and weaken the snow surface"
  - "Rollerballs and pinwheels are obvious precursors to Wet Loose avalanches."
  - "Move to colder, shadier aspects or off of rain-soaked slopes before the snow surface turns slushy."
- **Dry Loose**
  - "Dry Loose avalanches start at a point and entrain more snow as they fan out and move downhill."
- **Cornice Fall**
  - "The release of an overhanging mass of snow formed by wind deposits."
- **Rapid warming**
  - "A dramatic and sudden rise in temperature to the point where the snow surface becomes wet or damp."
  - "deteriorating instability is often indicated by rollerballs, pinwheels, tree bombs, or rain-on-snow."
- **Rollerballs / Pinwheels**
  - "Wet or damp snowballs rolling down a slope. A precursor to wet avalanches."
- **Rain on snow**
  - "Rain on snow can quickly destabilize the snow surface and/or trigger deeper instabilities."
- **Melt-freeze processes**
  - "In a general sense, snow weakens as ice-to-ice bonds break, and strengthens as they are created."
- **Signs of Instability / Red Flags**
  - "Most avalanches occur when at least one of these signs of instability is present." (Recent avalanche activity, collapse, shooting cracks, rapid warming, heavy snowfall or rain, wind loading.)
- **Recent Avalanche Activity**
  - "Natural or human-triggered avalanches in the past 48 hours are the number one sign of instability."
- **Snowpack Test**
  - "only use snowpack tests to conclude a slope is unstable, and do not use them alone to conclude a slope is stable."
- **North American Public Avalanche Danger Scale**
  - "It consists of five levels, from least to highest amount of danger: 1 – Low, 2 – Moderate, 3 – Considerable, 4 – High, 5 – Extreme."
- **Avalanche Problems**
  - "A description of the avalanche hazard or situation that provides a foundation for travel management and decision making in avalanche terrain." (read 18 December 2026)
  - "Avalanche problems consists of: The avalanche problem type ... The distribution, or where that avalanche concern is thought to exist in the terrain The likelihood, or probability of a human triggering the avalanche The size of expected avalanches."
- **Deep Persistent Slab**
  - "Deep Persistent Slabs are characterized by hard-to-trigger (low likelihood) but deadly (high consequence) events due to the enormous mass of snow involved."
- **Transceiver/ Beacon**
  - "To be effective, a transceiver must always be worn on your person and in send/transmit mode."
  - "Practice regularly with your transceiver so that you are skilled and efficient in the event of a rescue."

### Other sources

This entry is not from the encyclopedia.

- **A3 FAQ (American Avalanche Association)**
  - "All field components (rescue practice, snow profiles, terrain travel) must be completed in person" (read 8 December 2026; https://www.americanavalancheassociation.org/faq)

## Lesson 1: One square metre of snow

**The block:** day 22 of the made-up winter "A cold, clear spell" (`facets`), at noon. The
winter runs:

1. a big storm, then quiet days
2. rain on the snow, then a hard freeze, which leaves crusts
3. a dusting of new snow, then nine cold, clear days, which turn the dusting to facets
4. two storms that bury them

**At that hour:** a 48 cm slab in 2 runs of layers, over facets 14 days old, on a melt-freeze
crust. The facets are the weakest layer both under the snow's own weight and under a person.
The lesson names no place and no date.

| Step | Sentence | Kind | Source |
|---|---|---|---|
| Arrive | Most avalanches that catch people are one kind: slab avalanches. | published | Slab ("the large majority of avalanche accidents") |
| Arrive | …one square metre of it, cut out of a steep slope and built hour by hour from real mountain weather. | engine | The block is 1 m by 1 m; the slope is 38°; the model steps hour by hour on the record's weather (`sim/column.py`; the main `README.md`) |
| Predict, A | That's how loose-snow avalanches start: from a single point, just below whatever set them off. They're usually smaller, and cause fewer deaths. | published | Loose snow avalanche |
| Predict, B | A weak layer lies between stronger ones. When it breaks, the snow above it can slide away as one piece. | published | Weak Layer ("sandwiched"); Slab ("one cohesive unit") |
| Predict, C | The whole snowpack can slide on the ground, in a glide avalanche. But a slab avalanche breaks in a weak layer, wherever that layer lies. | published | Glide; Weak Layer ("the mechanical flaw responsible for slab avalanche failures"); Bed Surface ("any layer within the snowpack or the ground") |
| Look inside | The slab: everything above the weak layer: here {48} cm of snow in {2} layers. Different layers, but they hold together and would slide as one piece. | engine + published | Depth and runs read from the block; Slab ("multiple layers … one cohesive unit") |
| Look inside | The weak layer: {facets} {14} days old, {48} cm down, weaker than the snow above and below it. It's the layer that breaks. | engine + published | The model's weakest layer under its own weight at the hour (its natural index), read from the block; Weak Layer |
| Look inside | The bed surface: what the slab would slide on: here the top of the {melt-freeze crust} under the weak layer. Crusts and hard old layers are common bed surfaces. | engine + published | The layer under the weak layer, read from the block; Bed Surface |
| On a slope | When the weak layer breaks, the crack runs through it: across the slope and around the person who set it off. | published | Slab ("propagate across the slope and around the victim") |
| On a slope | The slab breaks away along a crown at the top and flanks down the sides, and slides off on the bed surface. | published | Crown line; Flank; Bed Surface |
| On a slope | That's why slabs catch so many people: the whole slope moves at once, not just the snow at your feet. | published | Slab ("harder to escape"; "across a slope as one cohesive unit") |
| On a slope | The drawing | definition | Labelled "Drawing" on screen; crown, flanks, bed surface, weak layer, slab and trigger as defined above |
| Check | A slope steep enough to slide: flat snow can break, but it can't slide away. | definition | Lesson 8 shows the break on flat ground, a whumpf |
| Check | Fresh powder on top: not needed. Slabs can be hard or soft, old snow or new. | published | Slab ("hard or soft"; "form as snow settles and becomes denser or winds load") |
| Check | A metre or more of snow: not needed. Slabs can be thick or thin: the one in this block is {48} cm. | published + engine | Slab ("thick or thin") |
| Check | Something has to break the weak layer: a trigger. Most often that's the people caught, or someone with them. | published | Human trigger (roughly 90%) |
| In the field | A weak layer lies buried between stronger ones, so the surface won't show it. That's why avalanche forecasts describe the layers, and why courses teach you to dig down and test them. | published | Weak Layer ("sandwiched"); A3 FAQ (snow profiles in person) |

## Lesson 2: A winter, storm by storm

**The block:** the made-up winter "Storm by storm" (`storms`). It starts with a clear, dry day
on bare ground. Then come three storms of dry snow in light wind, followed by three, two and
two quiet, mild days. The lesson opens at noon on the first storm's day and stops at noon each
day, in daylight. A storm's layer is the snow laid down during that storm's hours, found by
each layer's age.

**Example values** (read 11 December 2026):

- The three storms landed 13, 36 and 20 cm of new snow, at 150, 155 and 138 kg/m³.
- On day 12, storm 1 was 9 cm at 233 kg/m³ (10 days old), storm 2 was 24 cm at 206, and
  storm 3 was 19 cm at 151.
- Cold nights in the quiet days after storm 1 turned its top to facets.

| Step | Sentence | Kind | Source |
|---|---|---|---|
| Start | A made-up winter on a steep mountain slope. Its first storm is falling on bare ground. | engine | The winter's recipe; the slope is 38° |
| Predict, C | Its grains settle and bond, squeezing out air: the layer gets thinner, denser and stronger. | published | Settlement ("the snow becomes stronger and denser"); Bonding |
| Predict, B | Fresh snow is mostly air, and it doesn't stay that way. | engine + definition | New snow at 138 to 155 kg/m³ is 83 to 85% air (ice is 917 kg/m³) |
| Predict, A | New snow lands on top as new layers. The layer itself doesn't grow. | published | Snow Layer ("layers upon layers stacked on each other") |
| Three storms | Storm {1}: {13} cm of new snow (as the storm ends) | engine | The layers born in the storm's hours, at its last hour |
| Three storms | Each storm left a layer of its own, the newest on top: the snowpack is a record of its storms. | published | Snow Layer ("tells the history of the season's snowpack"; "snowstorms ... dry spells") |
| Settling | The table: each storm's thickness and density as it landed and now | engine | Read from the block at each noon |
| Settling | Fresh snow is mostly air. Day by day its grains settle and bond, so each layer packs down: thinner and denser, and stronger. | published + engine | Settlement; Bonding; the table |
| Settling | In the cold, quiet days after storm 1, its top turned to facets, a weak layer. | engine | Shown only when the block has facets in storm 1's snow |
| Check, A | It has had longer to settle, and the snow above it presses on it. | published + engine | Settlement ("gravitational forces"); Snow metamorphism ("overburden weight"); the table (233 against 151 kg/m³) |
| Check, B | New snow is the lightest snow there is: mostly air. | engine + definition | As Predict, B |
| In the field | A snowpack is a record of its winter: each storm a layer, and the weather between storms changes the surface the next storm buries. Forecasts and snow pits read it layer by layer. | published | Snow Layer ("snowstorms, wind events, warm-ups, and dry spells"; "In a snowpit, you can identify and classify layers") |

## Lesson 3: Making a weak layer

**The blocks:** four made-up winters, `week-cold`, `week-calm`, `week-rain` and `week-sun`.
They share a start and an end, with a different week between:

- **Start:** a storm of 77 kg/m², then three quiet days.
- **The weeks:**
  - nine cold, clear days
  - four clear, calm days and nights
  - a day of 47 mm of rain, then a clear day with a freeze
  - five warm, sunny days, from a January inversion
- **End:** a storm that starts calm, then two quiet days.

Every winter starts the same, so each week starts from the same snow. The lesson stops at the
week's last noon, and at the noon after the storm. The weeks grow surface hoar with a teaching
rule: the study's own rule (`sim/column.py`) switched on, with 2.5 times the frost
(`live/teach.py`).

**Example values** (read 11 December 2026):

- **Cold and clear:** 27 cm of the 37 cm faceted, from the ground up to 11 cm below the
  surface.
- **Clear, calm nights:** surface hoar 2, 4, 7 and 9 mm long by each noon, and 9 cm of facets
  at the bottom.
- **Rain, then a freeze:** a 7 cm melt-freeze crust over 19 cm of wet snow. The model tags
  what wetted it as warm air, so the page calls it a melt-freeze crust, not a rain crust.
- **Warm and sunny:** a 4 cm sun crust, with 1 cm of wet snow on it at noon.
- **After the storm:** 26 cm of new snow on each week's surface. The surface hoar was buried
  whole, because the storm was chosen to start calm: under the model's 3.5 m/s until its first
  3 kg/m². 7 cm of facets had grown under the sun crust.

| Step | Sentence | Kind | Source |
|---|---|---|---|
| Start | A storm and a few quiet days have left {41} cm of snow on this slope. | engine | The block's depth at the start |
| Start | The weak layers that last for weeks don't come with the storms. They form in the weather between them, on and in the snow the last storm left. Then the next storm buries them. | published | Snow Layer ("distinct weather episodes such as snowstorms, wind events, warm-ups, and dry spells"); Persistent Weak Layers ("weeks or months after they get buried"); Storm snow weak layers ("a few hours to a few days") |
| Predict, A | Facets grow: the cold sky against the warmer ground turns the snow's grains sugary and angular. | published + engine | Facets ("relatively warm snow near the ground and the colder snow surface, especially when the snowpack is thin"; "Sugary or angular"); the cold week's run |
| Predict, B | Surface hoar grows: feathers of frost on the snow, on clear, calm nights. | published + engine | Surface Hoar ("feathery crystals"; "a clear, cold sky, a high relative humidity, and relatively calm winds"); the calm week's run |
| Predict, C and D | A crust: hard, not weak, though snow can slide on it later and facets can grow beside it. | published | Faceted crust ("A relatively hard and slick layer"; "often develop weak facets above or below them"); Bed Surface ("Common bed surfaces include crusts") |
| Predict | Cold, clear days grow facets; clear, calm nights grow surface hoar. Rain and sun make crusts, which are hard. | published + engine | As above. The question's answer ("the weakest snow") rests on facets and surface hoar being persistent weak layers (Facets; Surface Hoar), not on a strength the lesson measures |
| The weather | Each week's line: its days, the air's range, the rain, the wind's highest | engine | made.json's spells (the record's days at the slope) |
| Cold and clear | {27} cm of the {37} cm of snow has turned to facets, from the ground up to {11} cm below the surface | engine | The facets in the block at the week's last noon |
| Cold and clear | sugary, angular grains that bond poorly. In thin snow the cold surface lies close to the warmer ground, and water vapour moving from warm to cold rebuilds the grains with square edges. | published | Facets ("water vapor preferentially moves from warm snow to cold snow"; "especially when the snowpack is thin"; "angular corners and square edges"); Faceting ("Sometimes the entire snowpack can facet during prolonged cold spells or in a shallow snowpack") |
| Clear, calm nights | Feathers of frost grew on the surface, a little more each clear, calm night: {2, 4, 7, 9} mm long by each noon. | engine + published | The hoar on the surface at each noon: its mass over the model's hoar_size_rho (30 kg/m³), grown with the teaching gain; Surface Hoar ("feathery crystals") |
| Clear, calm nights | They lie loose on the snow, fragile. | published | Surface Hoar ("these fragile feathers") |
| Clear, calm nights | At the bottom, the same clear cold has started facets too: {9} cm. | engine + published | Shown only when the block has facets; Depth Hoar / Basal Facets |
| Rain, then a freeze | {A melt-freeze crust}. The rain soaked the snow, and the freeze turned its top {7} cm into a hard crust, over {19} cm of snow that's still wet. | engine + published | The crust's name is the model's tag of what wetted it (labels.ts); Melt-freeze crust ("forms when a wet snow layer (from melt or rain) refreezes"); Rain crust ("technically classified as a melt-freeze crust") |
| Warm and sunny | {A sun crust}. Each day the sun melted the surface, and each clear night froze it again: {4} cm of crust has built up, and at noon the sun is melting its top again. | engine + published | Sun crust ("radiation from the sun melts a near-surface snow layer and it subsequently refreezes from radiative cooling"); the wet snow on top, shown only when there is some |
| The weather | A weak layer, waiting for the next storm to bury it. | published | Facets ("a common type of persistent weak layer"); Surface Hoar ("A fragile weak layer") |
| The weather | A crust is hard, not weak. But snow can slide on it, and facets often grow above or below it. | published | Faceted crust; Bed Surface |
| Buried | The storm buried the facets under {26} cm of new snow: a slab on a buried weak layer. | engine + definition | The facets' depth after the storm; lesson 1's slab |
| Buried | The storm began calm, so it buried the surface hoar whole, under {26} cm of new snow: a thin, fragile weak layer under a slab. | engine + published | The storm's choice (bake_made.py's calm start; column.PARAMS hoar_wind and hoar_hold_m); Surface Hoar ("Wind ... can easily destroy surface hoar before it gets buried") |
| Buried | The storm buried the {sun crust} under {26} cm of new snow: a hard, slick surface under the slab. | engine + published | Faceted crust ("relatively hard and slick") |
| Buried | And right under the crust, {7} cm of facets have grown: weak, angular grains against a hard, sliding surface. | engine + published | Shown only when facets touch the crust; Faceted crust ("weak, angular snow grains above a hard, sliding surface"; "above or below") |
| Buried | Remember: weak layers form between storms: facets in cold, clear spells, surface hoar on clear, calm nights. Rain and sun make crusts: hard, but slick, and facets often grow beside them. | published | As above |
| Check, A | A clear sky cools the snow's surface, and frost grows on it from still, moist air, like frost on a windshield. | published | Surface Hoar ("cooled to the frost point"; "a clear, cold sky, a high relative humidity, and relatively calm winds"; "just like the frost on your windshield") |
| Check, B and C | Wind breaks the fragile feathers, before snow can bury them. The sun melts it away. | published | Surface Hoar ("Wind, rain, sun, or sluffs can easily destroy surface hoar before it gets buried") |
| Check | And wind, rain or sun can destroy it before a storm buries it, so it lies in some places and not others. | published | Surface Hoar ("fickle and “pockety”") |
| In the field | Notice the weather between storms. Long cold, clear spells and clear, calm nights make the weak layers of next week's avalanches. | published | Persistent Weak Layers; Surface Hoar ("Carefully tracking the formation ... before it gets buried") |

## Lesson 4: Burying it

**The block:** the made-up winter "Buried facets" (`buried`). It is lesson 1's winter hour for
hour: facets in a dusting of snow on a crust, buried by two storms (55 and 27 kg/m²). It then
runs on for ten more days of mild, cloudy weather with flurries: two quiet days, then four
two-day spells of 6 to 9 kg/m² at −2 to −4 °C under 60% cloud. It runs with the study's
settings, so lesson 1's block (day 22, noon) is part of it.

**What "strength" means here:** the model's natural index for each layer, read from the load
test on the GPU at each noon with nothing added on top (see [How to read it](#how-to-read-it)).
The storm snow is the weakest rated layer laid down in the storms' hours. The facets are the
weakest of the faceted layers under it.

The lesson covers ten days. About eleven days after the storms, the model starts to facet the
newest snow in this thin snowpack (about 90 cm). That is a new weak layer forming, and the
lesson stops before it.

**Example values** (read 11 December 2026):

- 4 cm of facets on the surface before the storms, and 50 cm of new snow from the two storms.
- **Day 1:** storm snow 2.1, facets 3.1. The storm snow is the weaker: a storm slab.
- **Day 2:** storm snow 3.4, stronger than the facets from then on.
- **Day 10:** storm snow 10, facets 2.8, with 18 cm of flurries on top.
- The CPU run of the same winter agrees: 2.13 and 3.08 on day 1, 10.5 and 2.77 on day 11.

| Step | Sentence | Kind | Source |
|---|---|---|---|
| Start | This is lesson 1's block, {five} days before you saw it. | engine | Lesson 1 opens at hour 516 of the same hours; this lesson at 396 |
| Start | A cold, clear spell has turned the snow on its surface into facets: {4} cm of them, on a crust. | engine | The first run of facets from the top, and the layer under it |
| Start | A weak layer on the surface has no slab on it yet. It becomes a problem once snow buries it under one. | published + definition | Weak Layer ("collapses and fractures under the weight of an overlying slab"); lesson 1 (a slab avalanche needs a slab on a weak layer) |
| Predict, A | New snow does: watch it. But facets bond poorly, and time alone does little for them. | published + engine | Bonding; Facets ("form weak bonds"); the run |
| Predict, B | Their grains don't bond well, so they stay weak for weeks: a persistent weak layer. | published | Facets; Persistent Weak Layers ("weeks or months after they get buried") |
| Predict, C | It goes the other way: within days the new snow is far stronger than the facets. | engine | The chart |
| Buried | {Two storms} laid {50} cm of new snow on the facets: a slab on a buried weak layer. | engine + definition | The layers born in the storms' hours |
| Buried | How strong is each layer? Measure it against the pull of the snow above it, along the slope. At 1 a layer is only just holding; at 2 it holds twice the pull. | definition | The model's natural index (strength over the slab's shear stress); 1 is where the model lets a slab go |
| Buried | The storm snow {2.1}; the facets {3.1} | engine | The GPU load test at the first noon after the storms |
| Buried | Right after the storms their new snow is the weaker of the two: it hasn't bonded yet. A slab breaking in new snow like this is a storm slab. | engine + published | Shown only when the storm snow reads lower; Storm Slab ("breaks within the storm snow or at the interface between new and old snow") |
| Buried | Next: ten mild, cloudy days, with flurries now and then. | engine | The spells' numbers in made.json |
| Ten days | The chart: each one's strength, day by day | engine | The GPU load test at each noon |
| Ten days | The storm snow went from {2.1} to {10}: weaker than the facets on day 1, stronger from day {2} on, as its grains bonded, most of it in the first days. | engine + published | The readings; Bonding ("gaining strength as snow grains weld together"). In the model, buried snow moves from the weak-layer strength law to the dense-snow law between 3 and 7 days old (column.PARAMS sinter_from_d, sinter_to_d) |
| Ten days | The facets went from {3.1} to {2.8}: no stronger, with {18} cm more snow on top from the flurries. | engine + published | The readings: the model's facet strength has no age in it, only density and load (column.shear_strength); Facets ("form weak bonds") |
| Ten days | Remember: new snow bonds within days. Buried facets stay weak for weeks: a persistent weak layer, under a slab. | published | Storm Slab ("a few hours and a few days"); Persistent Weak Layers ("weeks or months after they get buried"); Facets |
| Check | A storm slab breaks in the new snow, or where it meets the old. A persistent slab breaks on a buried persistent weak layer, like these facets. | published | Storm Slab; Persistent Slab ("when the bond to an underlying persistent weak layer breaks") |
| Check, A | Storm slabs last from a few hours to a few days, until the new snow bonds. | published | Storm Slab ("typically last between a few hours and a few days") |
| Check, B | Weeks to months: the buried weak layer under it is slow to bond. | published | Persistent Slab ("weeks or even months after burial"); Bonding ("stability improves as weak layers sinter or bond") |
| Check, C | One bonds within days; the other can last the winter. | published | Storm Slab; Persistent Weak Layers ("weaknesses can last through an entire winter") |
| Check | It can be set off long after the last storm. | published | Persistent Slab ("triggered long after a storm has passed") |
| In the field | The danger from a buried weak layer outlasts the storm that buried it. Tracks on a slope are no sign it's stable: the next person may find the spot that breaks. | published | Persistent Slab ("triggered long after a storm has passed"; "spatial differences in weak layer and slab thickness"; "tracks on a slope are not an indicator of stability") |

## Lesson 5: Weight on top: a storm slab

**The block:** lesson 4's, first at the noon after its two storms, then four days later. The
test is the snow lab's "Weight on top". The load grows (over 6 s in the course) until it
brings a rated layer's strength to 1. That layer gives, and the slab above it slides away. The
load is drawn as steel plates of the same weight.

**Example values** (read 11 December 2026):

- **The day after the storms:** the new snow gave 13 cm down under 106 kg/m². The storms had
  brought 82 kg/m².
- **Four days later:** it gave in the new snow again, 13 cm down, under 425 kg/m².

**What the lesson leaves out:** in this model, weight spread over the slope never brings the
buried facets to 1. Their strength grows with their load, as Zeidler (2004) measured, up to a
cap (`column.shear_strength`). So the lesson says nothing about facets under a storm's weight.
Its field habit keeps avalanche.org's warning that persistent slabs can be set off long after
a storm.

| Step | Sentence | Kind | Source |
|---|---|---|---|
| Start | Lesson 4's block, the day after its two storms: {50} cm of new snow, {82} kg of it on every square metre of the slope. | engine | The layers born in the storms' hours; the storms' snow in made.json (55.4 + 26.7 kg/m²) |
| Start | A storm adds weight fast, and new snow takes days to bond. | published + engine | Heavy snowfall or rain ("new snow or rain adds weight to the snowpack"); Storm Slab ("a few hours and a few days"); lesson 4's chart |
| Start | A slab avalanche that breaks in the new snow, or where it meets the snow below, is a storm slab. | published | Storm Slab ("breaks within the storm snow or at the interface between new and old snow") |
| Predict, A | It hasn't bonded yet, and every kilogram on top adds to the pull on it. | published + engine | Loading / Loading Rate; lesson 4's chart |
| Predict, B | Not in this block, not today: while the new snow is this fresh, it gives first. | engine | The weight test at this hour gives in the new snow |
| Predict, C | A crust is hard: it's what a slab slides on, not what breaks. | published + engine | Bed Surface ("Common bed surfaces include crusts"); the model never rates a crust as a failing layer |
| Weight on top | The weight goes on as steel plates, so you can see it. | definition | The page draws the load as steel plates of the same weight |
| Weight on top | The new snow's strength against its pull, with the load on: the bar | engine | The frame's load test with the load as it stands: the storms' snow's weakest rated layer |
| Weight on top | It gave {13} cm down, in the storms' new snow, under {106} kg/m² on top: a little more than the {82} kg/m² the two storms brought. The slab above it slid away: a storm slab. | engine + published | The load test's break weight, and the layer's birth in the storms' hours; Storm Slab |
| Four days later | This time it took {425} kg/m², {4.0} times as much, and it gave in the new snow again, {13} cm down. In four days the new snow bonded: it takes far more weight to break it now. | engine + published | The load test four days on; Bonding ("gaining strength as snow grains weld together") |
| Four days later | Remember: new snow adds weight faster than it bonds. Right after a storm a little more weight can break it; days later it takes far more. | published + engine | Loading / Loading Rate ("If you add too much weight too quickly, it may fail. If you add small amounts of weight incrementally over a long time span, it is more likely to gain strength and adjust"); the two tests |
| Check, A | The load comes faster than the snow bonds. The new snow is at its heaviest and least bonded at once. Here it broke under {106} kg/m² the day after, and took {425} four days on. | published + engine | Heavy snowfall or rain ("The more weight you add and the faster you add it"); Loading; the two tests |
| Check, B | It isn't slipperiness: it's the weight on a layer against its strength. | published | Weak Layer ("collapses and fractures under the weight of an overlying slab") |
| Check, C | The slope stays as it was; the weight on it grows. | definition | |
| Check | The more weight comes, and the faster, the nearer the snow is to breaking. | published | Heavy snowfall or rain |
| In the field | 30 cm (US units: a foot) or more of new snow in a day is a red flag. | published | Heavy snowfall or rain ("a foot or more of new snow ... in the past 24 hours is a rough rule of thumb"); Loading / Loading Rate ("all red flags") |
| In the field | Waiting a day or two after a storm lets the new snow bond, but a slab on a buried persistent weak layer can still be set off long after (lesson 4). | published | Storm Slab ("waiting a day or two after a storm"); Persistent Slab ("triggered long after a storm has passed") |

## Lesson 6: Steepness

**The block:** lesson 5's. The load test runs with the slope set to each angle (its sine and
cosine, and Foehn's skier factor baked into `made.json`), so only the pull changes.

**Example values** (read 11 December 2026): the least weight that broke it was 383 kg/m² at
20°, 107 at 38° (this slope), and 51 at 55°. Nothing broke on flat ground.

| Sentence | Kind | Source |
|---|---|---|
| A slab can only slide away if the slope is steep enough. | published | Slope Angle ("less than 30 degrees are rare because the incline is so flat") |
| It's {38}°. | engine | The run's slope |
| Slopes are hard to judge by eye: on the snow, people measure them. | published | Inclinometer |
| Less: the slab's weight pulls along the slope more and more as it steepens. | definition + engine | The shear stress is the load times the sine of the angle; the chart |
| The snow's strength hardly changes with the angle; the pull on it does. | engine | The strength laws' only angle term is the normal load, by its cosine |
| At {a}°, {kg} kg/m² on top breaks the {layer}, {cm} cm down. On flat ground nothing breaks. | engine | The load test at that angle |
| Remember: the steeper the slope, the less weight breaks the snow. Most slab avalanches start on slopes between 30° and 50°. | engine + published | The chart; Slope Angle |
| Check: 20°: too gentle, avalanches that start on slopes under 30° are rare. 38°: most between 30° and 50°, most of them between 34° and 45°. 60°: so steep the snow sluffs off in small loose avalanches before slabs can build. About as steep as a black run at a ski area. | published | Slope Angle |
| In the field: measure slope angles with an inclinometer, a phone app or a map. Slopes over 30° are avalanche terrain, and so is the ground below them, where avalanches run out. | published | Inclinometer; Slope Angle; Runout zone |

## Lesson 7: You are the trigger

**The blocks:** "Facets under one storm" (`one-storm`: lesson 1's winter with quiet days in
place of its second storm) and "Buried facets" (`buried`), each at the first noon after its
storms. The load test gives each facet layer two loads: the load that cracks it under the skis
(`breakLine`), and the load at which that crack is long enough to run (`propLine`,
`live/crack.py`).

**Example values** (read 11 December 2026):

- **Under one storm:** the facets lay 35 cm down. Standing cracked them, but the crack was too
  short to run. Weighting the skis and jumping ran it.
- **Under two storms:** they lay 50 cm down. Standing did nothing. Weighting the skis and
  jumping cracked them and ran it.

| Sentence | Kind | Source |
|---|---|---|
| In roughly 9 of 10 avalanche accidents, the avalanche is set off by the people caught, or someone with them. | published | Human Trigger |
| A person's weight presses into the snow below them, less and less the deeper it goes. | published | Human Trigger ("radiates in diminishing intensity") |
| {35} cm is well within reach: people mostly set off weak layers within about 1 to 1.5 m of the surface. | published | Human Trigger ("within about 3 to 5 feet") |
| Each push's result: nothing / cracks but too short to run / long enough to run | engine | The load test's breakLine and propLine against the push |
| A person's weight is measured along the skis, in newtons a metre. | definition | The research page's line load |
| Check: a thin spot, or a heavy load, can still reach it, and the slab above it would be huge; near rocks and edges the slab is thinner; a group, a cornice or a smaller avalanche weighs far more than one person. | published | Trigger point ("shallow areas ... near rock outcrops or near the margins"); Deep Persistent Slab ("hard-to-trigger ... but deadly") |
| In the field: thin spots near rocks, trees and the edges of slopes are where people reach deep weak layers. Many people may cross a slope before one finds the spot that breaks. | published | Trigger point |

## Lesson 8: Cracks that spread

**The block:** lesson 5's. The two tests are the snow lab's person tests: "A skier" on the
slope, and "A skier on flat ground below", 15 m downhill.

**Example values** (read 11 December 2026):

- **On the slope:** 1,426 N/m broke the facets 50 cm down over 18 cm, and the slab slid (the
  slope is 38°, and a slab on broken facets slides above 30°).
- **From below:** on the flat it took 2,971 N/m to break them over 27 cm, and the crack ran up
  into the slope.

| Sentence | Kind | Source |
|---|---|---|
| A slab avalanche starts when a crack in the weak layer grows long enough to run on its own; once it runs it can go across the slope, up into the slope above, even out from flat ground. | published + engine | Remote Trigger; Collapse; the model's crack rule (Gaume and Reuter 2017, live/crack.py) |
| The whumpf and the shooting cracks people notice are that crack at work. | published | Collapse (or Whumpf) ("caused by the fracture of a lower snow layer"); Shooting cracks |
| Predict: a crack started on the flat can run up into the steeper slope joined to it. | published | Remote Trigger |
| Under {1,426} N/m the {facets}, {50} cm down, broke over {18} cm: long enough for the crack to run. It ran across the slope, and at {38}°, steeper than the {30}° a broken slab on it slides on, the slab broke away and slid. | engine | The load test's propLine, rc and slideDeg |
| On the flat it took {2,971} N/m to break the {facets} over {27} cm. The layer collapsed with a whumpf, and the crack ran 15 m up into the slope: the slab above released. | engine + published | propLineFlat, rcFlat; Collapse ("Collapses that propagate into surrounding steeper terrain can result in remotely triggered avalanches") |
| Check: a weak layer collapsed, and the crack could run into the slope above. A whumpf is a weak layer breaking: an obvious sign the snow is unstable. | published | Collapse (or Whumpf) |
| In the field: whumpfs and shooting cracks are red flags. Stay off steep slopes joined to where you are, and out from under them. | published | Signs of Instability / Red Flags; Remote Trigger |

## Lesson 9: The wind moves the snow

**The blocks:** `wind-lee`, `wind-across` and `wind-into`. Each is the same six storms on west
winds, chosen by rule from the record (dry snow, wind at least 11 m/s, blowing east), with
quiet days between. The slope is turned to face east, north and west (`aspect_deg` in
`sim/column.py`'s settings), with the wind-loading teaching rule on (`wind_load`).

**Example values** (read 11 December 2026):

| Slope | Snow | Packed by the wind (CPU, last day) | At its closest to breaking under its own weight |
|---|---|---|---|
| Facing east | 146 cm | 48 cm | 1.8 |
| Facing north | 136 cm | 32 cm | 1.9 |
| Facing west | 109 cm | 11 cm | 2.2 |

| Sentence | Kind | Source |
|---|---|---|
| Wind lifts snow off slopes that face it and drops it where it slows: on slopes facing away, their lee, and in gullies across it. | published | Wind loading; Wind Slab ("crossloaded gullies") |
| Each slope's snow, how much of it the wind packed hard (the block's wind slab and wind-packed snow), and its lowest strength against its own weight at any noon | engine | The run's depth and layers, and natural_min at each noon |
| Facing east, away from the wind, the slope ended with {37} cm more snow than facing into it, and came closer to breaking by itself. | engine | The three runs |
| Remember: the wind moves snow from slopes facing it onto slopes facing away, and into gullies across it. Those lee slopes load fastest, with wind slabs. | published | Wind loading ("Winds often deposit snow 3 to 5 times faster than snow falling from the sky"); Leeward |
| Check: east-facing ones, and gullies running across the wind. | published | Leeward ("easterly aspects are commonly leeward terrain"); Wind Slab |
| In the field: cornices, pillows and drifts mark lee slopes; scoured, rippled snow marks windward ones. Snow blowing off a ridge means a slope is loading now. | published | Leeward; Windward ("Rippled erosional textures, called sastrugi"); Wind loading ("Blowing snow and fresh drifts") |

## Lesson 10: Which way a slope faces

**The blocks:** `face-north` and `face-south`: lesson 3's sunny January week, with this slope
turned to face north and south, and lesson 3's settings.

**Example values** (read 11 December 2026):

- **Facing north:** 2 cm of facets in the top 10 cm and no crust. Under a person after the
  storm: 0.6.
- **Facing south:** a 2 cm sun crust with wet snow on it at noon. Under a person after the
  storm: 1.4.

| Sentence | Kind | Source |
|---|---|---|
| In winter the sun is low. A slope facing north may not see it at all; one facing south takes it almost head on. | engine | The sun on the turned slope (teach.py's slope_sw) |
| The surface each week made, and the weakest layer under a person after the storm | engine | The layers at the week's last noon; skier_min after the storm |
| Remember: shaded slopes stay cold and keep their weak layers longer. Sunny slopes crust between storms, and warm first. | published + engine | Aspect ("a dangerous weak layer might form on all aspects, but get subsequently destroyed by the sun on southerly aspects"); the two runs |
| Check: shaded, colder slopes keep their weak layers longer. | published | Aspect |
| In the field: forecasts give each problem by aspect and elevation, drawn as a rose. As days warm, sunny slopes get the wet problems, most of all in spring. | published | Avalanche Problems ("The distribution"); Aspect ("8 octants"); Wet Loose |

## Lesson 11: Warm-ups and rain

**The blocks:** "Rain on snow" (`rain`), its twin `norain` with quiet days in place of the
rain day, and "A spring warm-up" (`spring`).

**Example values** (read 11 December 2026):

- **The day after the rain day:** with rain, 1.7 under its own weight and 0.3 under a person.
  Without rain, 6.7, and nothing a person can do breaks it.
- **Two warm spring days:** the wet snow grew from 4 to 26 cm deep, and its strength against
  the pull fell from 5.7 to 2.4.

| Sentence | Kind | Source |
|---|---|---|
| Rain and fast warming work within hours. | published | Rain on snow ("can quickly destabilize"); Rapid warming |
| Rain adds weight, and water in the snow weakens the bonds between its grains. | published | Heavy snowfall or rain ("new snow or rain adds weight"); Melt-freeze processes ("snow weakens as ice-to-ice bonds break") |
| The results of each day | engine | natural_min and skier_min the day after; the wet and crust layers |
| Remember: rain on snow and fast warming weaken the snow within hours. The wet problems come with them. | published + engine | Rain on snow; Wet Slab; Wet Loose; the runs |
| Check: the surface is warming fast, and wet snow is starting to move. Rollerballs and pinwheels come before wet avalanches. | published | Rollerballs / Pinwheels; Wet Loose |
| In the field: rain on snow and rapid warming are red flags; rollerballs, pinwheels and snow falling off trees are their signs. Be off steep sunny slopes before they warm. | published | Signs of Instability / Red Flags; Rapid warming ("tree bombs"); Wet Loose |

## Lesson 12: Avalanche problems

**The blocks:** four earlier winters at those lessons' hours:

- `buried` the day after its storms (storm slab)
- `wind-lee` at its last noon (wind slab)
- `buried` ten days on (persistent slab)
- `rain` on its rain day (wet slab)

The forecast rose is a made-up forecast's. This is the only lesson that names the five danger
levels.

| Sentence | Kind | Source |
|---|---|---|
| A danger rating, on five levels: Low, Moderate, Considerable, High and Extreme. | published | North American Public Avalanche Danger Scale (named in this lesson only) |
| The avalanche problems behind it: what kind of avalanche, where it is, how likely it is, and how big it would be. | published | Avalanche Problems |
| Storm slab / wind slab / persistent slab / wet slab, each with its why | published | Storm Slab; Wind Slab; Persistent Slab; Wet Slab |
| A forecast draws each problem on a rose: the way slopes face round the outside, and three bands of height. | published | Aspect ("8 octants"); Avalanche Problems ("The distribution") |
| Dry loose and wet loose snow sliding from a point; cornice fall; glide, the whole snowpack sliding on the ground; the deep persistent slab, hard to set off but huge when it goes. | published | Dry Loose; Wet Loose; Cornice Fall; Glide; Deep Persistent Slab |
| Check, and Remember: the danger rating says how dangerous it is; the avalanche problems say what kind of avalanche, where, how likely and how big. | published | Avalanche Problems; North American Public Avalanche Danger Scale |
| In the field: read the forecast every day you go. Its problems tell you what to look for, and where. | published | Avalanche Problems ("a foundation for travel management and decision making") |

## Lesson 13: Red flags

Each sign puts the block at a moment from an earlier lesson's winter. "Recent avalanches" runs
the weight test, and "Cracks and whumpfs" runs the person test from flat ground below.

| Sentence | Kind | Source |
|---|---|---|
| These signs are clear warnings that it's unstable, and most avalanches happen when at least one of them is there. | published | Signs of Instability / Red Flags |
| Recent avalanches: fresh avalanches in the last day or two are the number one sign: more are likely. | published | Recent Avalanche Activity |
| Cracks and whumpfs; heavy snowfall (a foot or more in a day); blowing snow; rain on snow; rapid warming (rollerballs and pinwheels): each with what it tells you | published | Collapse; Shooting cracks; Heavy snowfall or rain; Wind loading; Rapid warming; Rollerballs / Pinwheels |
| Check: you can't tell: buried weak layers often give no sign. | published + engine | Persistent Slab ("feedback is often irregular"); lesson 4's facets |
| In the field: recent avalanches are the plainest sign of all. A test in a snow pit can show you unstable snow; it can't prove a slope stable. | published | Recent Avalanche Activity; Snowpack Test |

## Lesson 14: Before you go

| Sentence | Kind | Source |
|---|---|---|
| Read the forecast every day you go: its danger rating and its avalanche problems. | published | Avalanche Problems |
| A transceiver worn on you and switched to send, a probe and a shovel: everyone in the group, practised often. | published | Transceiver/ Beacon ("must always be worn on your person and in send/transmit mode"; "Practice regularly") |
| Rescue practice, snow pits and travel in avalanche terrain are learned in person. | published | A3 FAQ ("All field components (rescue practice, snow profiles, terrain travel) must be completed in person") |
| How steep it is, and what's above and below you; the red flags; and the weather of the last few days. | published | Slope Angle; Runout zone; Signs of Instability / Red Flags; lessons 2 to 4 |
| Links: avalanche.org, avalanche.ca, the American Avalanche Association | definition | |

## Final challenge: three slopes, one forecast

**The blocks:** three made-up winters, `final-west`, `final-south` and `final-east`. Each
starts as lesson 1's winter does: a storm, quiet days, rain then a freeze, and the cold, clear
spell that grows facets on the crust. Then come lesson 9's storms on west winds. The three
differ only in the way the slope faces: west, south or east. The challenge is set at hour 682,
10:00 on the day after the fourth storm. GPU and CPU runs agree on all three winters
(`checks/live_check.mjs`).

**The forecast** is made up and says so ("Made up"). It names no danger level. Its two
problems, their likelihood and size, and its roses are the forecast's own; the blocks bear
them out.

**Example values** at that hour (read 12 December 2026):

- **West, into the wind:** 87 cm deep, with facets 46 cm down. They crack at 1,077 N/m, and
  the crack runs at 1,360. No snow drifted in.
- **South, across the wind:** 110 cm deep, 3 cm of it drifted in. The wind-packed snow 39 cm
  down cracks at 1,328 N/m, but the crack doesn't run. The facets, 70 cm down, run at 2,907.
- **East, the lee:** 122 cm deep, 37 cm of it packed by the wind, 6 cm of that drifted in. The
  facets, 79 cm down, run at 3,650.
- Each slope's weakest layer holds its own weight (3.06, 2.57 and 2.42), and none slid by
  itself during the winter.

**The weather at that hour,** from the winter's own hours (`made.bin.gz`): the fourth storm
blew up to 11.3 m/s from the west on day 27. The wind dropped to 6.1 m/s by 22:00 and to
2.1 m/s by 10:00 on day 28. It was −1.5 °C at 10:00, and below freezing all morning.

| Sentence | Kind | Source |
|---|---|---|
| Four storms in eleven days, each on a strong west wind; the last one ended last night. | engine | The winter's parts: its storms' hours and the hour set |
| Wind slab: fresh slabs of wind-drifted snow in the lee of the west wind, thickest below ridges and in gullies. | published | Wind Slab ("below the leeward side of ridges or in crossloaded gullies"); Wind loading ("thicker drifts on the downwind side of ridges, gullies, or convexities") |
| Persistent slab: facets that grew in a cold, clear spell, buried eleven days ago. A person can start a crack in them, and it can run far. | published + engine | Persistent Slab; Facets; the winter's spells |
| Likely · small to large; Possible · large | definition | The made-up forecast's likelihood and size (Avalanche Problems: "The likelihood … The size of expected avalanches") |
| A skier turns on it, pressing on the skis | definition | Gaume and Reuter's skier weighting the skis, 1,950 N/m, as in lessons 7 and 8 |
| The snow on it is {87} cm deep. | engine | `depth_m` at the hour |
| Which problems live here: the forecast's roses; then the wind's snow and the facets, in the block's numbers | engine | The layers at the hour: wind-packed (kind 2), drifted in (kind 2, cause 5), facets (kind 3) |
| No wind slab: the wind took snow off this slope, and none drifted in. | engine + published | No drifted layer on the west slope; Windward ("more wind erosion") |
| A turn sets it off / breaks the {layer} but the crack stays put / breaks nothing; it took {N/m} ({a person's load in words}) to start a crack that ran; then a {cm} slab broke away and slid. | engine | The load test's crack and run loads (`breakLine`, `propLine`) against 1,950 N/m, and the slope a broken slab slides on |
| Harder to set off, and far bigger if it goes. | engine + published | The east slope's loads and slab; Deep Persistent Slab ("hard-to-trigger … but deadly") in kind |
| Snow blowing off the ridge: not this morning: the wind dropped overnight. Yesterday it was blowing hard. | engine | The winter's wind (above) |
| Fresh drifts and pillows: yesterday's wind drifted snow onto lee slopes like the east one. | engine + published | The east slope's drifted snow; Wind loading ("Blowing snow and fresh drifts are indications of active or recent wind loading") |
| Shooting cracks, whumpfs: on the west side, a thin slab lies on the facets, and a skier's weight breaks them and the crack runs. | engine + published | The west slope's loads; Shooting cracks; Collapse (or Whumpf) |
| Fresh avalanches: none on these slopes: each held its own weight. This morning the danger comes from people. | engine + published | Each slope's weakest layer above 1, no release in the winter; Human trigger (90%) |
| Rollerballs: it stayed below freezing, and the sun didn't wet the snow. | engine + published | The winter's temperature (above); Rollerballs / Pinwheels |
| The forecast's two problems were in the snow where it put them … what a person could do was different on each. | engine | The three slopes' readings |

## Glossary

The Glossary button in the top bar opens the glossary over any lesson and over the course map
(`src/course/glossary.ts`). The definitions were written from the encyclopedia entries under
[Sources](#sources) and from the lessons' own sentences. Like the lessons, the glossary names
no danger level, and `checks/learn.mjs` fails if one appears. Each term shows the lesson that
teaches it, and in a lesson, the terms that lesson uses come first.

| Term | Kind | Source |
|---|---|---|
| Aspect | published | Aspect ("8 octants"); Avalanche Problems ("The distribution") |
| Avalanche forecast | definition + published | Avalanche Problems; lesson 14 |
| Avalanche problem | published | Avalanche Problems ("The likelihood, or probability of a human triggering the avalanche") |
| Avalanche terrain | published | Slope Angle; Runout zone (lesson 6's In the field) |
| Bed surface | published | Bed Surface |
| Bonding (sintering) | published | Bonding (or Sintering), in full ("more readily in deep snowpacks and when temperatures are relatively mild") |
| Cornice | published | Cornice Fall; Leeward ("guarded by an overhanging cornice"); lesson 7 (a cornice weighs far more than one person) |
| Cross-loading | published | Wind Slab ("crossloaded gullies") |
| Crown | published | Crown line / Fracture line |
| Crust | published | Melt-freeze crust; Faceted crust ("relatively hard and slick"; "facets above or below them") |
| Danger rating | published | North American Public Avalanche Danger Scale ("five levels"), its levels not named; Avalanche Problems |
| Deep persistent slab | published | Deep Persistent Slab ("hard-to-trigger … but deadly … enormous mass of snow") |
| Density, with lesson 2's units | definition | Lesson 2 ("Fresh snow is mostly air"; settles "thinner, denser and stronger") |
| Dry loose | published | Dry Loose; Loose snow avalanche ("typically smaller"); Slope Angle ("Slopes steeper than 50 degrees …") |
| Facets | published | Facets; Faceting ("in a shallow snowpack") |
| Flank | published | Flank |
| Glide | published | Glide ("the entire snowpack sliding as a unit on the ground") |
| Inclinometer | published | Inclinometer ("smartphone apps"); lesson 6 (or a map) |
| Layer | published | Snow Layer |
| Lee (leeward) | published | Leeward ("most storm systems bring winds originating from a westerly direction"); Wind loading |
| Loading (a foot or more in a day, a red flag) | published | Loading / Loading Rate; Heavy snowfall or rain |
| Melt-freeze crust | published | Melt-freeze crust |
| Natural avalanche | definition | An avalanche with no person as its trigger; lessons 5, 9 and 11 (the snow breaking by itself) |
| New snow (storm snow) | published | Settlement ("fairly quickly in new snow"); Storm snow weak layers; lesson 5 ("new snow takes days to bond") |
| Persistent slab | published | Persistent Slab ("weeks or even months after burial"; "tracks on a slope are not an indicator of stability") |
| Persistent weak layer | published | Persistent Weak Layers ("the culprit in most avalanche accidents") |
| Propagation | published | Remote Trigger ("a crack is initiated and propagates"); Slab ("failures propagate across the slope"); lesson 8 |
| Rain crust | published | Rain crust ("plague the snowpack for most of the season") |
| Rain on snow | published | Rain on snow; Heavy snowfall or rain ("adds weight"); lesson 11 (within hours) |
| Rapid warming | published | Rapid warming |
| Red flags | published | Signs of Instability / Red Flags |
| Remote trigger | published | Remote Trigger ("on a flat slope below, above, or adjacent") |
| Rollerballs and pinwheels | published | Rollerballs / Pinwheels |
| Runout zone | published | Runout zone |
| Settlement | published | Settlement |
| Shooting cracks | published | Shooting cracks; lesson 8 (the crack at work) |
| Slab | published | Slab ("the large majority of avalanche accidents"; "one cohesive unit") |
| Slope angle | published | Slope Angle |
| Snowpack | definition | |
| Storm slab | published | Storm Slab ("between a few hours and a few days") |
| Strength, the course's number | engine | Lesson 4's words: at 1 a layer is only just holding, at 2 it holds twice the pull |
| Sun crust | published | Sun crust |
| Surface hoar | published | Surface Hoar; lesson 3 (clear, calm nights) |
| Transceiver, probe and shovel | published | Transceiver/ Beacon; lesson 14 |
| Treeline | definition | Lesson 12's rose (above, near and below treeline) |
| Trigger (roughly 9 of 10 accidents) | published | Human trigger ("In roughly 90% of avalanche accidents …"); lesson 7 (a cornice, another avalanche) |
| Weak layer | published | Weak Layer |
| Wet loose | published | Wet Loose |
| Wet slab | published | Wet Slab ("intense or prolonged warming events and/or rain-on-snow events") |
| Whumpf (collapse) | published | Collapse (or Whumpf) ("propagate into surrounding steeper terrain") |
| Wind loading | published | Wind loading ("Blowing snow and fresh drifts"); Signs of Instability |
| Wind slab | published | Wind Slab |
| Windward | published | Windward ("sastrugi"), in plain words: scoured or rippled |
