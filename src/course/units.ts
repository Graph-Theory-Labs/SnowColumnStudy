// The course's units: metric, or US units (inches, feet, pounds, °F, mph). Every quantity goes into the page as a span
// holding both versions, so switching rewrites the words in place (applyUnits) without redrawing a step or losing the
// learner's place; the few drawings with a scale (the diagram's depth axis, lesson 6's chart) are redrawn. The choice is
// kept in this browser. A browser set to US English starts on US units, any other on metric; ?units=us or
// ?units=metric sets it for one visit (the checks use it). Crystal sizes stay in millimetres either way, as US
// avalanche forecasts and courses give them.
export type Units = "metric" | "us";

const KEY = "snowcourse.units";

function first(): Units {
  const q = new URLSearchParams(location.search).get("units");
  if (q === "us" || q === "metric") return q;
  try {
    const s = localStorage.getItem(KEY);
    if (s === "us" || s === "metric") return s;
  } catch {
    // storage refused: go by the browser's language
  }
  const lang = (navigator.languages?.[0] ?? navigator.language ?? "").toLowerCase();
  return lang === "en-us" || lang === "es-us" ? "us" : "metric";
}

let now: Units = first();

export const units = (): Units => now;
export const isUS = () => now === "us";

/** Switch, keep the choice, and rewrite every quantity under `root`. */
export function setUnits(u: Units, root?: ParentNode) {
  now = u;
  try {
    localStorage.setItem(KEY, u);
  } catch {
    // not kept: this visit only
  }
  if (root) applyUnits(root);
}

/** Show each quantity under `root` in the units in use. */
export function applyUnits(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("span.u").forEach((e) => {
    const h = (now === "us" ? e.dataset.us : e.dataset.m) ?? "";
    if (e.innerHTML !== h) e.innerHTML = h;
  });
}

const nf = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A number to a tenth below `below`, whole above; never "-0". */
const tenth = (v: number, below: number) => {
  const r = Math.abs(v) < below ? Math.round(v * 10) / 10 : Math.round(v);
  return nf(r === 0 ? 0 : r, Math.abs(v) < below && r !== Math.round(r) ? 1 : 0);
};

/** Words in both systems (HTML allowed), the one in use shown. */
export function both(metric: string, us: string): string {
  return `<span class="u" data-m="${esc(metric)}" data-us="${esc(us)}">${now === "us" ? us : metric}</span>`;
}

// the conversions
export const IN_PER_CM = 1 / 2.54;
export const FT_PER_M = 3.28084;
export const PSF_PER_KGM2 = 0.204816; // lb/ft² per kg/m²
export const PLF_PER_NM = 0.0685218; // lbf/ft per N/m
export const PCF_PER_KGM3 = 0.0624280; // lb/ft³ per kg/m³

/** A length of snow, given in cm: "13 cm" / "5 in" (tenths of an inch under 4). */
export const cmq = (cm: number) => both(`${nf(Math.round(cm))} cm`, `${tenth(cm * IN_PER_CM, 3.95)} in`);
/** The same, given in metres. */
export const lenM = (m: number) => cmq(m * 100);
/** A distance in metres: "15 m" / "49 ft". */
export const distq = (m: number) => both(`${nf(m, m < 10 && m !== Math.round(m) ? 1 : 0)} m`, `${nf(Math.round(m * FT_PER_M))} ft`);
/** Weight on top, kg/m²: "107 kg/m²" / "22 lb/ft²". */
export const loadq = (v: number) => both(`${nf(Math.round(v))} kg/m²`, `${tenth(v * PSF_PER_KGM2, 9.95)} lb/ft²`);
/** The same, the number only (the unit given once nearby). */
export const loadn = (v: number) => both(nf(Math.round(v)), tenth(v * PSF_PER_KGM2, 9.95));
/** A person's push along the skis, N/m: "780 N/m" / "53 lb/ft". */
export const lineq = (v: number) => both(`${nf(Math.round(v))} N/m`, `${nf(Math.round(v * PLF_PER_NM))} lb/ft`);
/** Density, kg/m³, the number only: "150" / "9.4" (the unit goes in the table's note). */
export const rhoq = (v: number) => both(nf(Math.round(v)), nf(v * PCF_PER_KGM3, 1));
/** Air temperature: "−14 °C" / "7 °F" (metric shows a + on warm days). */
export const degq = (t: number) => {
  const c = Math.round(t);
  const f = Math.round((t * 9) / 5 + 32);
  return both(`${c < 0 ? "−" : c > 0 ? "+" : ""}${Math.abs(c)} °C`, `${f < 0 ? "−" : ""}${Math.abs(f)} °F`);
};
/** Wind: "4 m/s" / "9 mph". */
export const windq = (v: number) => both(`${nf(Math.round(v))} m/s`, `${nf(Math.round(v * 2.23694))} mph`);
/** Rain, mm of water: "24 mm" / "0.9 in". */
export const rainq = (mm: number) => both(`${nf(Math.round(mm))} mm`, `${nf(mm / 25.4, 1)} in`);

/** The switch, for the top bar: two buttons, the one in use pressed. */
export function switchHtml(): string {
  const b = (u: Units, long: string, short: string) =>
    `<button type="button" data-units="${u}" aria-pressed="${now === u}"><span class="c-long">${long}</span><span class="c-short">${short}</span></button>`;
  return `<div class="c-units" role="group" aria-label="Units">${b("metric", "Metric", "m·kg")}${b("us", "US", "ft·lb")}</div>`;
}
