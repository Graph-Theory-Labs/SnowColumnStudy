// A drawing of a slab avalanche on a slope, for lesson 1: the slab slid off along its crown and flanks, the bed surface
// bared behind it, the weak layer showing at the foot of the crown, and the person who set it off. Drawn, not modelled:
// the block shows the layers; this shows the slope they lie on.
export function sketchSvg(): string {
  const W = 560;
  const H = 350;
  // the slope's snow surface, seen from below and to the front, in a little perspective
  const slope = "M150,34 L470,34 L548,330 L12,330 Z";
  // where the slab was: crown across the top, flanks down the sides, its foot across the bottom
  const crownL: [number, number] = [214, 92];
  const crownR: [number, number] = [398, 92];
  const footL: [number, number] = [184, 246];
  const footR: [number, number] = [432, 246];
  const slid = 58; // px it has slid down the slope
  const sx = (x: number, y: number) => [x + ((x - 286) * slid) / 900, y + slid];
  const [a1, a2] = sx(crownL[0], crownL[1]);
  const [b1, b2] = sx(crownR[0], crownR[1]);
  const [c1, c2] = sx(footR[0], footR[1]);
  const [d1, d2] = sx(footL[0], footL[1]);
  const lab = (x: number, y: number, t: string, px: number, py: number, anchor = "start") =>
    `<line x1="${px}" y1="${py}" x2="${x + (anchor === "end" ? 4 : -4)}" y2="${y - 4}" stroke="#ffd27a" stroke-width="1.2"/><circle cx="${px}" cy="${py}" r="3" fill="#ffd27a"/>` +
    `<text x="${x}" y="${y}" font-size="13" font-weight="700" fill="#ffe2a6" text-anchor="${anchor}" paint-order="stroke" stroke="#0d1520" stroke-width="3.5">${t}</text>`;
  return `<svg width="100%" viewBox="0 0 ${W} ${H}" role="img" aria-label="A drawing of a slab avalanche: the slab has slid down the slope from its crown and flanks, leaving the bed surface bare">
  <defs><linearGradient id="cs-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfdae5"/><stop offset="1" stop-color="#eef3f8"/></linearGradient></defs>
  <path d="${slope}" fill="url(#cs-snow)"/>
  <path d="M150,34 L12,330 M470,34 L548,330" stroke="#9fb0c2" stroke-width="1"/>
  <!-- the bed surface, bared where the slab was -->
  <path d="M${crownL} L${crownR} L${footR} L${footL} Z" fill="#8ea2b7"/>
  <!-- the crown: the wall the slab broke away from, with the weak layer at its foot -->
  <path d="M${crownL} L${crownR} L${crownR[0] + 1},${crownR[1] + 12} L${crownL[0] - 1},${crownL[1] + 12} Z" fill="#dfe8f1" stroke="#5c6f84" stroke-width="1"/>
  <line x1="${crownL[0] - 1}" y1="${crownL[1] + 11}" x2="${crownR[0] + 1}" y2="${crownR[1] + 11}" stroke="#e07b39" stroke-width="3"/>
  <!-- the flanks -->
  <path d="M${crownL} L${footL} M${crownR} L${footR}" stroke="#4b5d70" stroke-width="2"/>
  <!-- the slab, slid down the slope and starting to break up -->
  <path d="M${a1},${a2} L${b1},${b2} L${c1},${c2} L${d1},${d2} Z" fill="#f4f8fb" stroke="#7d8fa3" stroke-width="1.4"/>
  <path d="M${a1},${a2} L${b1},${b2} L${b1 + 1},${b2 + 9} L${a1 - 1},${a2 + 9} Z" fill="#c9d6e2"/>
  <path d="M${a1 + 60},${a2 + 9} l-8,40 m70,-40 l10,52 m-120,40 l90,6 m30,30 l-14,40" stroke="#9aabbd" stroke-width="1.2" fill="none"/>
  <path d="M${(a1 + b1) / 2 + 84},${a2 + 40} l0,36 m-6,-8 l6,8 l6,-8" stroke="#5c6f84" stroke-width="1.6" fill="none"/>
  <!-- the person who set it off, on the slab -->
  <g transform="translate(${(a1 + b1) / 2 - 18},${a2 + 52})"><circle cx="0" cy="-15" r="4" fill="#1d2b3a"/><path d="M0,-11 L-1,2 M-1,2 l-5,9 M-1,2 l5,9 M0,-8 l-7,5 M0,-8 l7,4" stroke="#1d2b3a" stroke-width="2.2" stroke-linecap="round" fill="none"/><path d="M-12,12 L10,10" stroke="#c0392b" stroke-width="2.4" stroke-linecap="round"/></g>
  ${lab(470, 74, "Crown", crownR[0] - 30, crownR[1], "start")}
  ${lab(120, 118, "Weak layer", crownL[0] + 18, crownL[1] + 11, "end")}
  ${lab(470, 138, "Bed surface", crownR[0] - 14, (crownR[1] + a2) / 2 + 6, "start")}
  ${lab(120, 196, "Flank", (crownL[0] + footL[0]) / 2 - 4, (crownL[1] + footL[1]) / 2 + 30, "end")}
  ${lab(490, 262, "Slab", c1 - 40, c2 - 50, "start")}
  ${lab(150, 300, "Trigger: a person", (a1 + b1) / 2 - 22, a2 + 44, "end")}
</svg>`;
}
