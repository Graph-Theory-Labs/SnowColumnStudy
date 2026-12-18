// A lesson's last buttons: back a step, the course map, and straight on to the next lesson. Both mark the lesson done
// (course.ts's act: "done-map" and "done-next"). After lesson 14 comes the final challenge; it has no next one: its
// button finishes the course and goes to the map.
import { FINAL, FINAL_INFO, type LessonInfo, UNITS } from "./content";

/** The next built lesson after lesson n (the final challenge after the last), or null. */
export function nextLesson(n: number): LessonInfo | null {
  if (n === FINAL) return null;
  return UNITS.flatMap((u) => u.lessons).find((l) => l.n > n && l.built) ?? (FINAL_INFO.built ? FINAL_INFO : null);
}

export function finishNav(n: number): string {
  const next = nextLesson(n);
  return `<div class="c-nav"><button type="button" class="c-link" data-act="back">‹ Back</button>
    <span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end">
      <button type="button" class="c-btn-s" data-act="done-map">Course map</button>
      ${next ? `<button type="button" class="c-primary" data-act="done-next" title="${next.n === FINAL ? "The final challenge" : `Lesson ${next.n}`}: ${next.title}">${next.n === FINAL ? "Final challenge" : "Next lesson"} ›</button>` : `<button type="button" class="c-primary" data-act="done-map">Finish the course ›</button>`}
    </span></div>
    ${next ? `<p class="c-hint" style="margin:8px 0 0;text-align:right">Next: ${next.n === FINAL ? "the final challenge" : `${next.n}.`} ${next.title}</p>` : ""}`;
}
