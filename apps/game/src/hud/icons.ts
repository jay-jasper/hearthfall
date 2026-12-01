// Item icons, drawn in code as small SVGs: a soft wash of colour under a wobbly ink line, the same
// paper-and-ink look as the island. One shared filter (in index.html) roughens every line.

import type { ItemId } from '@hearthfall/sim';

const INK = '#3a2f2a';
const wash = (d: string, fill: string, opacity = 0.9): string =>
  `<path d="${d}" fill="${fill}" fill-opacity="${opacity}" stroke="none" filter="url(#wash)"/>`;
const line = (d: string, width = 1.6): string =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" filter="url(#ink)"/>`;
const both = (d: string, fill: string, width = 1.5): string => wash(d, fill) + line(d, width);
const dot = (x: number, y: number, r: number, fill: string): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="1.2" filter="url(#ink)"/>`;

const DRAW: Record<ItemId, () => string> = {
  twig: () => line('M6 26 L26 7 M15 17 L12 9 M20 12 L27 14', 2.2) + line('M6 26 L26 7', 1),
  grass: () =>
    wash('M9 27 Q8 15 5 8 Q12 14 14 27 Z M14 27 Q15 12 17 5 Q19 14 18 27 Z M18 27 Q21 15 27 9 Q23 18 23 27 Z', '#c9bd78') +
    line('M9 27 Q8 15 5 8 M14 27 Q15 12 17 5 M18 27 Q21 15 27 9 M7 27 H25', 1.4),
  log: () => both('M5 12 L22 9 Q28 13 26 19 L9 23 Z', '#a8774c') + both('M5 12 Q1 17 9 23 Q13 18 5 12 Z', '#e0bf8c') + line('M6 15 Q7 18 8 20', 1),
  stone: () => both('M6 22 Q4 13 12 10 Q19 6 25 12 Q29 19 23 24 Q14 28 6 22 Z', '#a7a296') + line('M13 15 Q17 13 20 16', 1),
  flint: () => both('M8 24 L12 9 L22 6 L26 17 L17 26 Z', '#7d8590') + line('M12 9 L17 17 L26 17 M17 17 L17 26', 1),
  berry: () => dot(12, 19, 5.5, '#d65a4b') + dot(20, 21, 5, '#c84d42') + dot(17, 13, 4.5, '#dc6150') + line('M17 9 Q19 5 23 5', 1.4),
  pinecone: () =>
    both('M16 5 Q24 12 21 22 Q16 28 11 22 Q8 12 16 5 Z', '#9a6b43') + line('M12 12 L20 12 M11 17 L21 17 M12 22 L20 22 M16 6 L16 26', 1),
  rope: () => both('M16 6 A10 10 0 1 1 15.9 6 Z M16 11 A5 5 0 1 0 16.1 11 Z', '#d8bf88') + line('M16 6 Q22 2 27 6', 1.4),
  board: () => both('M4 13 L27 9 L28 16 L5 20 Z', '#c79a62') + line('M7 15 L25 12', 0.9),
  axe: () => line('M8 27 L22 7', 2.6) + both('M17 6 Q26 3 29 10 Q24 14 20 12 Z', '#a8b0b4'),
  pickaxe: () => line('M9 27 L20 9', 2.6) + both('M5 10 Q15 2 28 9 Q16 6 5 10 Z', '#9ea4a6', 1.4),
  torch: () =>
    line('M13 28 L18 13', 2.6) +
    wash('M19 13 Q12 9 16 4 Q17 8 20 7 Q25 9 21 13 Z', '#ffb040', 0.95) +
    line('M19 13 Q12 9 16 4 Q17 8 20 7 Q25 9 21 13 Z', 1.2) +
    both('M16 13 L21 13 L20 16 L16 16 Z', '#c9ad73', 1.1),
  spear: () => line('M6 28 L24 8', 2.2) + both('M22 10 L28 3 L26 12 Z', '#7d8590', 1.2),
  armor: () => both('M9 6 L23 6 L27 12 L24 27 L8 27 L5 12 Z', '#b0814f') + line('M9 13 H23 M9 19 H23 M16 6 V27', 1),
  strawhat: () => both('M3 21 Q16 27 29 21 Q22 17 16 17 Q10 17 3 21 Z', '#e1c97f') + both('M10 19 Q11 9 16 9 Q21 9 22 19 Z', '#e9d58f') + line('M10 17 Q16 19 22 17', 1.6),
  scarf: () => both('M5 11 Q16 17 27 11 L27 16 Q16 22 5 16 Z', '#c8584a') + both('M19 18 L23 28 L18 28 L16 19 Z', '#d46a56', 1.2),
  mat: () => both('M4 12 L28 12 L28 22 L4 22 Z', '#d6c07c') + line('M8 12 V22 M13 12 V22 M18 12 V22 M23 12 V22', 0.9),
  basket: () => both('M6 12 L26 12 L23 27 L9 27 Z', '#b98d55') + line('M7 17 H25 M8 22 H24 M11 12 Q16 3 21 12', 1.3),
  campfire: () =>
    both('M6 24 L26 18 M6 18 L26 24', '#674631', 2.4) +
    wash('M16 21 Q9 15 14 6 Q15 11 18 9 Q24 14 16 21 Z', '#f6a23c', 0.95) +
    line('M16 21 Q9 15 14 6 Q15 11 18 9 Q24 14 16 21 Z', 1.2) +
    dot(6, 26, 2.6, '#9d988c') + dot(26, 26, 2.6, '#918c82') + dot(16, 28, 2.4, '#88837a'),
  firepit: () =>
    wash('M16 21 Q10 16 14 8 Q15 12 18 10 Q23 15 16 21 Z', '#f6a23c', 0.95) +
    [4, 9, 15, 21, 27].map((x, i) => dot(x + 0.5, 24 + (i % 2) * 2, 3, i % 2 ? '#a19c90' : '#8f8a80')).join(''),
  bench: () => both('M3 12 L29 12 L29 16 L3 16 Z', '#b0814f') + line('M6 16 L5 28 M26 16 L27 28 M6 23 H26', 2) + dot(23, 9.5, 2.6, '#9d988c'),
  pot: () => both('M6 13 L26 13 Q27 27 16 27 Q5 27 6 13 Z', '#8c8a84') + line('M4 13 H28 M11 9 Q16 6 21 9', 1.4),
  chest: () => both('M5 12 L27 12 L27 26 L5 26 Z', '#a8774c') + both('M5 12 Q16 5 27 12 Z', '#b98a5a') + line('M14 16 H18 V20 H14 Z', 1.1),
  fence: () => line('M8 27 V8 M16 27 V6 M24 27 V8 M4 13 H28 M4 21 H28', 2) + line('M8 8 L6 10 M16 6 L14 8 M24 8 L22 10', 1),
  hut: () => both('M5 15 L16 5 L27 15 Z', '#c6a467') + both('M8 15 H24 V27 H8 Z', '#d8c39a') + line('M14 27 V20 H18 V27', 1.2),
};

/** The icon as SVG markup, 32×32 units, scaled by CSS. */
export function iconSvg(item: ItemId): string {
  return `<svg class="icon" viewBox="0 0 32 32" aria-hidden="true">${DRAW[item]()}</svg>`;
}

/** The two filters every icon uses; put once in the page. */
export const ICON_FILTERS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="0.9"/>
  </filter>
  <filter id="wash" x="-15%" y="-15%" width="130%" height="130%">
    <feTurbulence type="fractalNoise" baseFrequency="0.35" numOctaves="2" seed="7" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" result="d"/>
    <feGaussianBlur in="d" stdDeviation="0.35"/>
  </filter>
</svg>`;
