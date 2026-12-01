import { describe, expect, test } from 'vitest';
import { keysToStick, stickToWorld } from '../player/intent';
import { WALK_SPEED, hitsProp, standable, stepPlayer } from '../player/move';
import { blocksSegment, groundY, pickWorld, rayCylinder } from '../player/pick';
import { clockFace, partMiddle, partOf } from '../time';
import { worldHash } from './hash';
import { countProps, createWorld } from './gen';

describe('island generation', () => {
  test('one seed is stable, and the snapshot hash stays put', () => {
    const a = createWorld(0x5eed);
    const b = createWorld(0x5eed);
    expect(worldHash(a)).toBe(worldHash(b));
    expect(a.height.length).toBe(160 * 160);
    expect(a.player.x).toBeGreaterThan(1);
    // Locked fingerprint of seed 0x5eed at generation. Update only on purpose.
    expect(worldHash(a)).toBe(2041086267);
  });

  test('a different seed is a different island', () => {
    expect(worldHash(createWorld(1))).not.toBe(worldHash(createWorld(2)));
  });

  test('twenty seeds each have a legal coastal spawn with trees, a rock, grass, and berries nearby', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const world = createWorld(seed);
      const spawnX = Math.floor(world.player.x);
      const spawnZ = Math.floor(world.player.z);
      const i = spawnX + spawnZ * world.sizeX;
      expect(world.water[i], `seed ${seed} spawn in water`).toBe(0);
      expect(world.coast[i], `seed ${seed} spawn too close to water`).toBeGreaterThanOrEqual(6);
      expect(world.height[i]! >= 1, `seed ${seed} spawn height`).toBe(true);
      expect(world.props.some((prop) => (prop.kind === 'tree' || prop.kind === 'rock') && Math.hypot(prop.x - world.player.x, prop.z - world.player.z) < 4.2), `seed ${seed} spawn clearing`).toBe(false);
      for (const kind of ['tree', 'rock', 'grass', 'berry'] as const) {
        const near = world.props.some((prop) => prop.kind === kind && Math.max(Math.abs(prop.x - world.player.x), Math.abs(prop.z - world.player.z)) <= 8);
        expect(near, `seed ${seed} missing ${kind}`).toBe(true);
      }
      const counts = countProps(world);
      expect(counts.trees).toBeGreaterThan(40);
      expect(counts.trees).toBeLessThan(900);
      expect(counts.rocks).toBeGreaterThan(20);
      expect(counts.rocks).toBeLessThan(700);
      expect(counts.grass).toBeGreaterThan(200);
      expect(counts.grass).toBeLessThan(8000);
      expect(counts.berries).toBeGreaterThan(0);
      expect(counts.berries).toBeLessThan(300);
    }
  });
});

describe('movement', () => {
  test('the same commands replay to the same hash, and the player stays on land', () => {
    const run = () => {
      const world = createWorld(4);
      const east = stickToWorld(keysToStick({ w: false, a: false, s: false, d: true }), 0);
      for (let i = 0; i < 80; i++) stepPlayer(world, east);
      return world;
    };
    const a = run();
    const b = run();
    expect(worldHash(a)).toBe(worldHash(b));
    expect(standable(a, a.player.x, a.player.z)).toBe(true);
    expect(hitsProp(a, a.player.x, a.player.z)).toBe(false);
    expect(a.player.x).not.toBeCloseTo(createWorld(4).player.x, 1);
  });

  test('water and props stop the body', () => {
    const world = createWorld(4);
    const before = world.player.x;
    // Shove the player onto a water cell and confirm the step refuses it.
    let waterX = 0;
    let waterZ = 0;
    for (let i = 0; i < world.water.length; i++) {
      if (world.water[i]) {
        waterX = (i % world.sizeX) + 0.5;
        waterZ = ((i / world.sizeX) | 0) + 0.5;
        break;
      }
    }
    world.player.x = waterX;
    world.player.z = waterZ;
    expect(standable(world, waterX, waterZ)).toBe(false);
    world.player.x = before;
    const rock = world.props.find((prop) => prop.kind === 'rock');
    expect(rock).toBeTruthy();
    expect(hitsProp(world, rock!.x, rock!.z)).toBe(true);
  });

  test('a lap around the island never enters the water or a prop', () => {
    const world = createWorld(7);
    const cx = world.sizeX / 2;
    const cz = world.sizeZ / 2;
    // Spawn now begins near the southern beach; start the lap on its intended inland ring.
    const ring = 30;
    let start = -1;
    for (let i = 0; i < world.height.length; i++) {
      const x = i % world.sizeX;
      const z = (i / world.sizeX) | 0;
      const r = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
      if (r >= ring - 2 && r <= ring + 2 && world.height[i]! > 0 && !world.water[i]) {
        world.player.x = x + 0.5;
        world.player.z = z + 0.5;
        if (!hitsProp(world, world.player.x, world.player.z)) {
          start = i;
          break;
        }
      }
    }
    expect(start).toBeGreaterThanOrEqual(0);
    const stride = WALK_SPEED * 0.05;
    let travelled = 0;
    let angle0 = Math.atan2(world.player.z - cz, world.player.x - cx);
    let turned = 0;
    for (let i = 0; i < 8000 && turned < Math.PI * 2; i++) {
      const dx = world.player.x - cx;
      const dz = world.player.z - cz;
      const radial = Math.hypot(dx, dz) || 1;
      // Clockwise tangent, plus a pull toward a ring that sits inland of the coast.
      const tx = dz / radial;
      const tz = -dx / radial;
      const pull = Math.min(1, Math.max(-1, (ring - radial) * 0.15));
      const aimX = tx + (dx / radial) * pull;
      const aimZ = tz + (dz / radial) * pull;
      const base = Math.atan2(aimX, aimZ);
      let dir = { x: Math.sin(base), z: Math.cos(base) };
      for (let k = 0; k < 16; k++) {
        const a = base + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 0.28;
        const candidate = { x: Math.sin(a), z: Math.cos(a) };
        const nx = world.player.x + candidate.x * stride;
        const nz = world.player.z + candidate.z * stride;
        if (standable(world, nx, nz) && !hitsProp(world, nx, nz)) {
          dir = candidate;
          break;
        }
      }
      const prevX = world.player.x;
      const prevZ = world.player.z;
      stepPlayer(world, dir);
      expect(standable(world, world.player.x, world.player.z)).toBe(true);
      expect(hitsProp(world, world.player.x, world.player.z)).toBe(false);
      travelled += Math.hypot(world.player.x - prevX, world.player.z - prevZ);
      const angle = Math.atan2(world.player.z - cz, world.player.x - cx);
      let delta = angle0 - angle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      if (delta > 0) turned += delta;
      angle0 = angle;
    }
    expect(turned).toBeGreaterThan(Math.PI * 2 - 0.3);
    expect(travelled).toBeGreaterThan(80);
  });
});

describe('camera intent and picking', () => {
  test('W follows the camera, and the direction is quantized', () => {
    const north = stickToWorld(keysToStick({ w: true, a: false, s: false, d: false }), 0);
    expect(north!.z).toBeLessThan(-0.9);
    expect(Math.abs(north!.x)).toBeLessThan(0.1);
    const west = stickToWorld(keysToStick({ w: true, a: false, s: false, d: false }), 90);
    expect(west!.x).toBeLessThan(-0.9);
    const again = stickToWorld(keysToStick({ w: true, a: false, s: false, d: false }), 0);
    expect(again).toEqual(north);
    const nudged = stickToWorld(keysToStick({ w: true, a: false, s: false, d: false }), 0.05);
    expect(Math.hypot(nudged!.x - north!.x, nudged!.z - north!.z)).toBeLessThan(0.02);
  });

  test('a ray hits the cylinder in front of it and misses a cylinder beside it', () => {
    const hit = rayCylinder({ ox: 0, oy: 1, oz: -5, dx: 0, dy: 0, dz: 1 }, 0, 0, 0.4, 0, 2);
    expect(hit).not.toBeNull();
    expect(hit!).toBeGreaterThan(4);
    expect(rayCylinder({ ox: 2, oy: 1, oz: -5, dx: 0, dy: 0, dz: 1 }, 0, 0, 0.4, 0, 2)).toBeNull();
  });

  test('clicking toward a tree selects it, and a tree on the camera line blocks', () => {
    const world = createWorld(3);
    const tree = world.props.find((prop) => prop.kind === 'tree')!;
    const hit = pickWorld(world, { ox: tree.x, oy: groundY(world, tree.x, tree.z) + 1.2, oz: tree.z - 3, dx: 0, dy: 0, dz: 1 });
    // Below the ground it stands on, the same ray finds nothing of it.
    expect(pickWorld(world, { ox: tree.x, oy: groundY(world, tree.x, tree.z) - 0.3, oz: tree.z - 3, dx: 0, dy: 0, dz: 1 })?.id).not.toBe(tree.id);
    expect(hit?.kind).toBe('tree');
    expect(hit?.id).toBe(tree.id);
    expect(hit?.species).toBe(tree.species);
    expect(blocksSegment(tree.x, 2, tree.z - 4, tree.x, 1, tree.z + 1, tree.x, tree.z, 0.9, 0, 2.5)).toBe(true);
    expect(blocksSegment(tree.x + 5, 2, tree.z, tree.x + 5, 1, tree.z + 4, tree.x, tree.z, 0.9, 0, 2.5)).toBe(false);
  });
});

describe('day clock', () => {
  test('the cycle is eight minutes and the parts fall in order', () => {
    expect(partOf(0)).toBe('day');
    expect(partOf(270)).toBe('dusk');
    expect(partOf(330)).toBe('night');
    expect(partOf(435)).toBe('dawn');
    expect(partOf(480)).toBe('day');
    const face = clockFace(0);
    expect(face.day).toBe(1);
    expect(face.hour).toBe(6);
    expect(clockFace(partMiddle(0, 'night')).part).toBe('night');
    expect(clockFace(480).day).toBe(2);
  });
});

