// Shared by the M6 tests: run a command to the end, and find room to build.
import type { StructureKind } from '../content/items';
import { snapSpot } from './build';
import { placeBlock, stepGame, type Command, type Game, type GameEvent } from './game';

export function run(game: Game, command: Command, limit = 20 * 60): GameEvent[] {
  const events = stepGame(game, { dir: null, commands: [command] }, 1);
  for (let i = 0; i < limit && game.action; i++) events.push(...stepGame(game, { dir: null }, 1));
  return events;
}

/** A grid spot near the spawn where `kind` fits with her standing just in front of it. */
export function spotFor(game: Game, kind: StructureKind, from = game.spawn): { x: number; z: number } {
  const p = game.world.player;
  const back = { x: p.x, z: p.z };
  for (let ring = 2; ring < 40; ring++) {
    for (let k = 0; k < ring * 8; k++) {
      const a = (k / (ring * 8)) * Math.PI * 2;
      const at = snapSpot(kind, from.x + Math.cos(a) * ring, from.z + Math.sin(a) * ring);
      p.x = at.x;
      p.z = at.z + (kind === 'hut' ? 2.3 : 1);
      if (placeBlock(game, kind, at.x, at.z) === null) return at;
    }
  }
  p.x = back.x;
  p.z = back.z;
  throw new Error(`no room for ${kind}`);
}

/** A land column at least `d` from (x, z), for sending her out of sight. */
export function farLand(game: Game, x: number, z: number, d = 20): { x: number; z: number } {
  const w = game.world;
  for (let i = 0; i < w.sizeX * w.sizeZ; i++) {
    if (w.water[i] || w.coast[i]! < 3) continue;
    const cx = (i % w.sizeX) + 0.5;
    const cz = Math.floor(i / w.sizeX) + 0.5;
    if (Math.hypot(cx - x, cz - z) >= d) return { x: cx, z: cz };
  }
  throw new Error('no far land');
}
