// Lesson 14, before you go: four habits to take onto the snow, and where to go next. No experiment: the block stays as
// lesson 1 showed it. The links go to the avalanche centres' sites and to the American Avalanche Association's course
// page; the snow block's own research page is the snow lab. Every fact is on the claims sheet (course/claims.md).
import type { Lesson } from "./course";
import { finishNav } from "./finish";

const BACK = { yaw: 18, pitch: 6, dist: 3.6 };

const HABITS: [string, string][] = [
  ["Read the forecast", `Every day you go, for where you're going: its danger rating and its avalanche problems (lesson 12). In the US, <a href="https://avalanche.org/" target="_blank" rel="noopener">avalanche.org</a> links every forecast centre; in Canada, <a href="https://avalanche.ca/" target="_blank" rel="noopener">avalanche.ca</a>.`],
  ["Carry the rescue gear, and practise with it", "A transceiver worn on you and switched to send, a probe and a shovel: everyone in the group, practised often so you're quick with them."],
  ["Take a course with field days", `Rescue practice, snow pits and travel in avalanche terrain are learned in person. The <a href="https://www.americanavalancheassociation.org/" target="_blank" rel="noopener">American Avalanche Association</a> lists courses.`],
  ["Read the terrain, and the day", "How steep it is, and what's above and below you (lessons 6 and 8). The red flags (lesson 13). And the weather of the last few days, which made the snow you're on."],
];

export const lesson14: Lesson = {
  n: 14,
  at: { id: "live-made", hour: 516, made: "facets" },
  steps: [
    {
      rail: "Four habits",
      enter(ctx) {
        void ctx.fly(BACK, 1.4);
        ctx.diagram(null);
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>Before you go</h2>
          <p class="lead">Four habits to take onto the snow.</p>
          <div class="c-parts">${HABITS.map(([t, d], i) => `<div class="c-part still"><b style="font-weight:680">${i + 1}. ${t}</b><span>${d}</span></div>`).join("")}</div>
          <div class="c-nav"><button type="button" class="c-link" data-act="map">‹ Course map</button><button type="button" class="c-primary" data-act="next">Next ›</button></div>`);
      },
    },
    {
      rail: "A start",
      enter(ctx) {
        ctx.diagram(null);
        const lab = `${location.pathname}?lab`;
        ctx.card(`<div class="c-eyebrow">${ctx.eyebrow}</div>
          <h2>A start, not a course</h2>
          <p class="lead">You've seen what makes snow slide: slabs, weak layers and the weather that makes them, the slope, and the trigger.</p>
          <p>That's the start. The field parts of avalanche training, rescue practice, snow pits and travel in avalanche terrain, have to be learned in person.</p>
          <div class="c-field"><span class="c-k">The snow lab</span>The block you've used runs on real weather from a mountain slope. <a href="${lab}">Open it on its own</a> to run any winter, change the weather and load it however you like.</div>
          ${finishNav(14)}`);
      },
    },
  ],
};
