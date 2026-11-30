// Adapted from littlecity.io (MIT) src/style/palette.ts @ e834832a
// The city block ramps (core/kinds, StructureKind) are not part of the island. Colours only.

import { defineStyle } from '@/core/style';

export const PALETTE = defineStyle('palette', {
  ink: '#3a2f2a',
  paper: '#f2ede3',
  grass: '#b9dc94',
  grassSide: '#a3cf80',
  /** High ground: each terrace above the first leans a step toward this lighter, sunnier green. */
  grassHigh: '#d6eeae',
  dirt: '#dcc39c',
  dirtDark: '#c7a982',
  sand: '#f0e2b6',
  /** Cliff rock: a warm stone a step darker and greyer than the earth banks. */
  rock: '#c8b59c',
  path: '#f3e8d0',
  plaza: '#ece3d1',
  garden: '#a9d488',
  sea: '#a7d1f0',
  seaDeep: '#8fc0ea',
  seaSide: '#86b6e0',
  foam: '#f4fbff',
  shallow: '#c3e3f6',
  stone: '#f4eee3',
  stoneShade: '#dfd5c5',
  wood: '#c99764',
  white: '#fdfaf3',
  glass: '#7b96cf',
  leaf: '#9bcd76',
  leafDark: '#6fab62',
  bush: '#88c26b',
  trunk: '#9a6b4a',
  brick: '#d98a6c',
  redDark: '#bb5a4d',
  red: '#e56b58',
  yellow: '#ffd96e',
  pink: '#f4a3bf',
  metal: '#4b4a55',
  marble: '#f8f5ef',
  magic: '#c6b2ff',
});
