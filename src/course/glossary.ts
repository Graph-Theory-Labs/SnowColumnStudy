// The course's glossary: the words the lessons use, each in a sentence or two. A Glossary button in the top bar opens
// it over any lesson (and over the course map); the open lesson's words come first. In each lesson card, the first
// time a word appears it's a link (linkTerms): a tap opens the glossary at that word. The definitions are mine, written
// from the Avalanche Encyclopedia entries quoted on the claims sheet (course/claims.md, "Glossary") and from the
// lessons' own words. Like the lessons, it names no danger level (they're named in lesson 12 only).
// Quantities go through units.ts, so the switch rewrites them in place.
import { FINAL } from "./content";
import { both } from "./units";

export interface Term {
  term: string;
  /** The word's forms in the lessons' text, as regular expressions (case aside): each card links the first it finds.
   * None for a word too common to link ("layer"). */
  forms: string[];
  /** The lesson that teaches it, shown beside the word. */
  taught: number;
  /** The lessons whose cards use it: the glossary lists it under "In this lesson" in each. */
  lessons: number[];
  /** HTML; a function when it holds a quantity, so it's written in the units in use. */
  def: string | (() => string);
}

export const TERMS: Term[] = [
  { term: "Aspect", forms: ["aspects?"], taught: 10, lessons: [9, 10, 12, FINAL],
    def: "The way a slope faces: a slope facing north has a north aspect. Forecasts split aspects into eight (north, north-east, east and so on round) and mark where each avalanche problem is." },
  { term: "Avalanche forecast", forms: ["avalanche forecasts?", "forecasts?"], taught: 12, lessons: [10, 12, 14, FINAL],
    def: "An avalanche centre's report on the avalanche conditions in its region: a danger rating, and the avalanche problems behind it. Read it every day you go." },
  { term: "Avalanche problem", forms: ["avalanche problems?"], taught: 12, lessons: [10, 12, 14, FINAL],
    def: "What a forecast expects: the kind of avalanche (a storm slab, a wind slab, a wet slab and so on), where it is in the terrain, how likely a person is to set it off, and how big it would be." },
  { term: "Avalanche terrain", forms: ["avalanche terrain"], taught: 6, lessons: [6, 14],
    def: "Slopes steeper than 30°, and the ground below them, where avalanches run out." },
  { term: "Bed surface", forms: ["bed surfaces?"], taught: 1, lessons: [1],
    def: "What a slab slides off on once it breaks away: a crust, an older hard layer, the ground, or often the weak layer itself." },
  { term: "Bonding", forms: ["bonds?", "bonded", "bonding"], taught: 2, lessons: [2, 3, 4, 5, 11, 12, 13],
    def: "Snow grains welding together, within a layer and to the layers next to it, so the snow gets stronger. It goes faster when it's mild and the snow is deep. Also called sintering." },
  { term: "Cornice", forms: ["cornices?(?: falls?)?"], taught: 9, lessons: [7, 9, 12],
    def: "An overhang of wind-drifted snow on the lee side of a ridge. It can break off (a cornice fall), and its weight can set off the slope below." },
  { term: "Cross-loading", forms: ["cross-?load(?:ing|ed)"], taught: 9, lessons: [9],
    def: "Wind blowing across a slope or gully drops snow on its sheltered side, building a wind slab there." },
  { term: "Crown", forms: ["crowns?"], taught: 1, lessons: [1],
    def: "The top edge of a slab avalanche, where the slab broke away: a clean wall across the slope. Also called the crown line or fracture line." },
  { term: "Crust", forms: ["crusts?"], taught: 3, lessons: [1, 3, 4, 5, 7, 10, 11],
    def: "A hard layer, most often wet snow that froze again. It makes a slick bed surface, and weak facets often grow just above or below it." },
  { term: "Danger rating", forms: ["danger ratings?", "danger scale"], taught: 12, lessons: [12, 14],
    def: "A forecast's rating of how dangerous it is, on the North American danger scale's five levels (lesson 12 names them). The avalanche problems behind it say what kind of avalanche, where, how likely and how big." },
  { term: "Deep persistent slab", forms: ["deep persistent slabs?"], taught: 12, lessons: [12],
    def: "A persistent slab buried deep: hard to set off, but huge and deadly when it goes." },
  { term: "Density", forms: ["density", "denser"], taught: 2, lessons: [2],
    def: () => `How heavy snow is for its size, ${both("in kg/m³ (water is 1,000)", "in lb/ft³ (water is 62.4)")}. Fresh snow is mostly air; as it settles it gets denser and stronger.` },
  { term: "Dry loose", forms: ["dry loose"], taught: 12, lessons: [6, 12],
    def: "Dry snow that starts sliding at a point and fans out as it picks up more, rather than breaking away as a slab. Usually smaller than a slab avalanche. Slopes steeper than about 50° shed their snow this way before slabs can build." },
  { term: "Facets", forms: ["facets?", "faceted", "faceting"], taught: 3, lessons: [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, FINAL],
    def: "Angular, sugary snow grains that bond badly. They grow when one part of the snow is much warmer than another: most often in clear, cold weather, and where the snow is thin. A common persistent weak layer." },
  { term: "Flank", forms: ["flanks?"], taught: 1, lessons: [1],
    def: "Each side of a slab avalanche. The two flanks are joined across the top by the crown." },
  { term: "Glide", forms: ["glide"], taught: 12, lessons: [1, 12],
    def: "The whole snowpack sliding as one on the ground. A glide avalanche releases at the ground, not in a weak layer." },
  { term: "Inclinometer", forms: ["inclinometers?"], taught: 6, lessons: [6],
    def: "A tool for measuring how steep a slope is. Phone apps and maps can do it too." },
  { term: "Layer", forms: [], taught: 2, lessons: [1, 2],
    def: "Each storm, wind, warm spell or dry spell leaves its own layer, so the snowpack is a stack of them: the winter's history. Buried layers keep changing." },
  { term: "Lee (leeward)", forms: ["leeward", "lee"], taught: 9, lessons: [9, 12, 13, FINAL],
    def: "The side of a ridge or slope facing away from the wind, where blown snow piles up in drifts. Most storms in North America blow from the west, so east-facing slopes are often lee slopes." },
  { term: "Loading", forms: ["loading", "loaded"], taught: 5, lessons: [4, 5, 6, 7, 8, 9, 13, 14],
    def: () => `Weight added on top of the snow: new snow, rain, drifted snow, or a person. Added fast, it can break a weak layer before the snow adjusts. ${both("30 cm or more", "A foot or more")} of new snow in a day is a red flag.` },
  { term: "Melt-freeze crust", forms: ["melt-freeze crusts?"], taught: 11, lessons: [4, 5, 11],
    def: "A crust made when snow wetted by sun, warm air or rain freezes again. How thick and hard it gets depends on how much water there was and how hard it froze." },
  { term: "Natural avalanche", forms: ["natural avalanches?"], taught: 5, lessons: [5, 9, 11],
    def: "One that releases with no one on the slope: new snow, drifted snow, rain or warmth breaks the weak layer by itself." },
  { term: "New snow (storm snow)", forms: ["new snow", "storm snow", "storm(?:['’]s|s['’]) snow"], taught: 2, lessons: [2, 3, 4, 5, 11, 12, 13],
    def: "Snow from the latest storm. Light and loosely bonded at first, it settles and bonds over the next days." },
  { term: "Persistent slab", forms: ["persistent slabs?"], taught: 4, lessons: [4, 10, 12, FINAL],
    def: "A slab avalanche that breaks on a buried persistent weak layer. It can release weeks or months after the storm that buried the layer, and tracks on a slope are no sign it's stable." },
  { term: "Persistent weak layer", forms: ["persistent weak layers?"], taught: 4, lessons: [4, 5, 12, FINAL],
    def: "A weak layer that lasts for weeks or months once buried, such as facets or surface hoar. Behind most avalanche accidents, because it can still break long after a storm's danger has passed." },
  { term: "Propagation", forms: ["propagat(?:e|es|ed|ing|ion)"], taught: 8, lessons: [1, 7, 8, 13, FINAL],
    def: "A crack spreading through the weak layer from where it started. It can run across a whole slope, up into the slope above, and out from flat ground." },
  { term: "Rain crust", forms: ["rain crusts?"], taught: 3, lessons: [1, 3, 4],
    def: "A crust left when rain soaks the snow and it freezes again. Facets growing around one can make a persistent weak layer that lasts most of the season." },
  { term: "Rain on snow", forms: ["rain[- ]on[- ]snow"], taught: 11, lessons: [3, 11, 12, 13],
    def: "Rain falling on the snowpack: it adds weight and wets the snow, which can weaken it within hours. A red flag." },
  { term: "Rapid warming", forms: ["rapid warming"], taught: 11, lessons: [11, 13],
    def: "A sudden rise in temperature that leaves the snow surface wet or damp. It weakens the snow fast: a red flag." },
  { term: "Red flags", forms: ["red flags?"], taught: 13, lessons: [5, 8, 11, 13, 14, FINAL],
    def: "Signs the snow is unstable now: recent avalanches, whumpfs, shooting cracks, rapid warming, heavy snowfall or rain, and wind loading. Most avalanches happen when at least one is there." },
  { term: "Remote trigger", forms: ["remote triggers?", "remotely triggered", "remotely"], taught: 8, lessons: [8, 13],
    def: "Setting off an avalanche from a distance: a crack started where you are runs into a slope you're not on, even from flat ground below, beside or above it." },
  { term: "Rollerballs and pinwheels", forms: ["rollerballs?", "pinwheels?"], taught: 11, lessons: [11, 13, FINAL],
    def: "Wet snowballs and wheels rolling down a slope: the surface is getting wet, and wet avalanches may follow." },
  { term: "Runout zone", forms: ["runout zones?", "runouts?", "run out"], taught: 6, lessons: [6],
    def: "The gentler ground where an avalanche slows and stops. Too gentle to start one, but still in the path of one from above." },
  { term: "Settlement", forms: ["settlement", "settles?", "settled", "settling"], taught: 2, lessons: [2, 3, 8, 10],
    def: "Snow packing down under its own weight as its grains rearrange and round: the layer gets thinner, denser and stronger. Fastest in new snow." },
  { term: "Shooting cracks", forms: ["shooting cracks?"], taught: 8, lessons: [8, 13, FINAL],
    def: "Cracks that shoot out across the snow from your skis or boots: the weak layer breaking, and the crack running. Everything an avalanche needs is there; the slope just isn't steep enough to slide." },
  { term: "Slab", forms: ["slabs?"], taught: 1, lessons: [1, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, FINAL],
    def: "A cohesive layer of snow, or several layers acting as one, over a weak layer. When the weak layer breaks, the slab breaks away across the slope in one piece and around anyone on it, which is why slab avalanches cause most avalanche accidents." },
  { term: "Slope angle", forms: ["slope angles?"], taught: 6, lessons: [6, 8, 13, 14],
    def: "How steep a slope is, in degrees. Most slab avalanches start on slopes of 30° to 50°, most of them between 34° and 45°." },
  { term: "Snowpack", forms: ["snowpacks?"], taught: 1, lessons: [1, 12],
    def: "All the snow on the ground, layer on layer." },
  { term: "Storm slab", forms: ["storm slabs?"], taught: 5, lessons: [4, 5, 12],
    def: "A slab avalanche that breaks in the new snow, or where it meets the snow below. The danger usually lasts hours to a few days after the storm." },
  { term: "Strength", forms: ["strength"], taught: 4, lessons: [4, 5, 6, 9, 11],
    def: "In this course, a layer's strength is measured against the pull of the snow above it along the slope, plus any weight added. At 1 the layer is only just holding; at 2 it holds twice the pull; below 1 it breaks." },
  { term: "Sun crust", forms: ["sun crusts?"], taught: 10, lessons: [10],
    def: "A thin, breakable crust made when the sun melts the top of the snow and it freezes again." },
  { term: "Surface hoar", forms: ["surface hoar"], taught: 3, lessons: [3, 10],
    def: "Feathery frost that grows on the snow surface on clear, calm nights when the air is humid. Wind, sun or rain destroy it easily, but once buried it's a fragile persistent weak layer, often in patches." },
  { term: "Transceiver, probe and shovel", forms: ["transceivers?", "beacons?"], taught: 14, lessons: [14],
    def: "The rescue gear everyone in the group carries: a transceiver (a beacon) worn on you and switched to send, so the others can find you under the snow, a probe and a shovel. Practise with them often." },
  { term: "Treeline", forms: ["treeline"], taught: 12, lessons: [12, FINAL],
    def: "Where the trees stop as you climb. Forecasts often split the mountain into three bands: above, near and below treeline." },
  { term: "Trigger", forms: ["triggers?", "triggered", "triggering"], taught: 7, lessons: [1, 7, 8, 14],
    def: "Whatever breaks the weak layer and sets off an avalanche: new snow, rain, drifted snow or warmth, or a person, a cornice or another avalanche. In roughly 9 of 10 avalanche accidents, the people caught or someone with them set it off." },
  { term: "Weak layer", forms: ["weak layers?"], taught: 1, lessons: [1, 3, 4, 5, 7, 8, 10, 12, 13, 14, FINAL],
    def: "A layer of weaker snow between stronger ones: the flaw that breaks under the slab in a slab avalanche." },
  { term: "Wet loose", forms: ["wet loose"], taught: 12, lessons: [11, 12, 13],
    def: "Wet snow sliding from a point and fanning out, once sun, warmth or rain has wetted the surface. Rollerballs and pinwheels come first." },
  { term: "Wet slab", forms: ["wet slabs?"], taught: 12, lessons: [11, 12],
    def: "A slab avalanche set off by water: meltwater or rain weakening the bond between a slab and the layer under it. It comes with long or strong warm spells and rain on snow." },
  { term: "Whumpf (collapse)", forms: ["whumpfs?", "whumpfing", "collapses?", "collapsed"], taught: 8, lessons: [8, 13, FINAL],
    def: "A weak layer breaking under you: the snow drops a little, often with a “whumpf” sound. An obvious sign the snow is unstable; the crack can run on into steeper slopes nearby." },
  { term: "Wind loading", forms: ["wind[- ]loading", "wind[- ]loaded"], taught: 9, lessons: [9, 13, FINAL],
    def: "Wind picking up snow from slopes facing it and dropping it in deeper drifts on the far side of ridges and in gullies. Blowing snow and fresh drifts mean it's happening: a red flag." },
  { term: "Wind slab", forms: ["wind slabs?"], taught: 9, lessons: [9, 10, 12, 13, FINAL],
    def: "A slab built of wind-drifted snow, found below the lee side of ridges and in cross-loaded gullies." },
  { term: "Windward", forms: ["windward"], taught: 9, lessons: [9, FINAL],
    def: "The side facing into the wind. The wind strips snow from it, leaving it thin, scoured or rippled." },
];

/** A word's key: its entry's data-term, and its links'. */
export const termKey = (term: string) => term.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const byName = (a: Term, b: Term) => a.term.localeCompare(b.term, "en");
const entry = (t: Term) =>
  `<div class="c-ge" data-term="${termKey(t.term)}"><dt><span>${t.term}</span><span class="c-gl">Lesson ${t.taught}</span></dt><dd>${typeof t.def === "function" ? t.def() : t.def}</dd></div>`;

/** The list: in a lesson, its words first and then the rest; on the course map, all of them. A to Z in each. */
export function glossaryHtml(lesson: number | null): string {
  const all = [...TERMS].sort(byName);
  if (lesson === null) return `<dl>${all.map(entry).join("")}</dl>`;
  const here = all.filter((t) => t.lessons.includes(lesson));
  const rest = all.filter((t) => !t.lessons.includes(lesson));
  return `<h3>${lesson === FINAL ? "In the challenge" : `In lesson ${lesson}`}</h3><dl>${here.map(entry).join("")}</dl><h3>More terms</h3><dl>${rest.map(entry).join("")}</dl>`;
}

// ------------------------------------------------------------ the words in a card, linked
// One pattern for every word: a group a term, its forms longest first, so "persistent weak layer" wins over "weak
// layer" and "wind slab" over "slab" where both start.
let linkRx: RegExp | null = null;
let linkOrder: Term[] = [];
function pattern(): RegExp {
  if (linkRx) return linkRx;
  linkOrder = TERMS.filter((t) => t.forms.length).sort((a, b) => Math.max(...b.forms.map((f) => f.length)) - Math.max(...a.forms.map((f) => f.length)));
  const groups = linkOrder.map((t) => `(${[...t.forms].sort((a, b) => b.length - a.length).join("|")})`);
  linkRx = new RegExp(`\\b(?:${groups.join("|")})\\b`, "gi");
  return linkRx;
}

/** Text that stays plain: titles, labels, buttons (the answers among them), links, quantities and drawings. */
const PLAIN = "h1, h2, h3, button, a, label, svg, th, input, select, .u, .c-eyebrow, .c-k, .c-fhead";

/** Make the first appearance of each glossary word under `root` a link to its entry. */
export function linkTerms(root: HTMLElement) {
  const rx = pattern();
  const done = new Set<string>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(PLAIN) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  for (const node of texts) {
    const s = node.data;
    const out = document.createDocumentFragment();
    let last = 0;
    rx.lastIndex = 0;
    for (let m = rx.exec(s); m; m = rx.exec(s)) {
      const t = linkOrder[m.findIndex((g, i) => i > 0 && g !== undefined) - 1];
      const key = termKey(t.term);
      if (done.has(key)) continue;
      done.add(key);
      out.append(s.slice(last, m.index));
      const b = document.createElement("button");
      b.type = "button";
      b.className = "c-term";
      b.dataset.term = key;
      b.title = `${t.term}, in the glossary`;
      b.textContent = m[0];
      out.append(b);
      last = m.index + m[0].length;
    }
    if (last) {
      out.append(s.slice(last));
      node.replaceWith(out);
    }
  }
}
