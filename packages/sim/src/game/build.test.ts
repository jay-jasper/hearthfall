import { describe, expect, test } from 'vitest';
import type { StructureKind } from '../content/items';
import { addItem, countOf } from '../inventory/inventory';
import { BUILD, fenceLinks, refundOf, snapSpot } from './build';
import { placeBlock } from './game';
import { createGame, gameHash, propById, stepGame, type Game } from './game';
import { run, spotFor } from './test-kit';
import { loadGame, saveGame } from '../save/save';

const SEED = 0x5eed;

function build(game: Game, kind: StructureKind, at = spotFor(game, kind)): number {
  addItem(game.inv, kind, 1);
  const slot = game.inv.slots.findIndex((s) => s?.item === kind);
  const events = run(game, { type: 'place', slot, x: at.x + 0.1, z: at.z - 0.1 });
  const added = events.find((e) => e.type === 'added');
  if (!added || added.type !== 'added') throw new Error(`did not place ${kind}: ${JSON.stringify(events.filter((e) => e.type === 'note'))}`);
  return added.id;
}

function fresh(): Game {
  const game = createGame(SEED);
  stepGame(game, { dir: null }, 1);
  return game;
}

describe('M6 building', () => {
  test('structures snap to the half-column grid; saplings and snares do not', () => {
    expect(snapSpot('chest', 10.26, 7.74)).toEqual({ x: 10.5, z: 7.5 });
    expect(snapSpot('hut', 3.1, 3.9)).toEqual({ x: 3, z: 4 });
    expect(snapSpot('sapling', 3.1, 3.9)).toEqual({ x: 3.1, z: 3.9 });
    expect(snapSpot('trap', 3.1, 3.9)).toEqual({ x: 3.1, z: 3.9 });
    const game = fresh();
    const id = build(game, 'chest');
    const chest = propById(game, id)!;
    expect(chest.x * 2).toBe(Math.round(chest.x * 2));
    expect(chest.z * 2).toBe(Math.round(chest.z * 2));
    expect(chest.store).toHaveLength(BUILD.chestSlots);
    // Its lid faces her (she stood on its +z side).
    expect(chest.turn).toBe(0);
  });

  test('legality: not on water, not on other things, not near a burrow or nest, one hut', () => {
    const game = fresh();
    const water = game.world.water.findIndex((w) => w === 1);
    expect(placeBlock(game, 'chest', (water % game.world.sizeX) + 0.5, Math.floor(water / game.world.sizeX) + 0.5)).toBe('cantPlace');
    const tree = game.world.props.find((p) => p.kind === 'tree')!;
    expect(placeBlock(game, 'fence', tree.x, tree.z)).toBe('cantPlace');
    const burrow = game.world.props.find((p) => p.kind === 'burrow')!;
    expect(placeBlock(game, 'chest', burrow.x + 2, burrow.z)).toBe('nearHome');
    // A snare is meant to go there.
    expect(placeBlock(game, 'trap', burrow.x + 2, burrow.z)).not.toBe('nearHome');
    build(game, 'hut');
    const again = spotFor.bind(null, game);
    expect(() => again('hut')).toThrow();
  });

  test('fence posts next to each other join; taking one down gives back half and unjoins', () => {
    const game = fresh();
    const at = spotFor(game, 'hut'); // a roomy spot
    game.world.player.x = at.x;
    game.world.player.z = at.z + 2;
    const ids = [0, 0.5, 1, 1.5].map((dx) => build(game, 'fence', { x: at.x + dx, z: at.z }));
    const posts = ids.map((id) => propById(game, id)!);
    expect(fenceLinks(game.world.props, posts[0]!).map((p) => p.id)).toEqual([ids[1]]);
    expect(fenceLinks(game.world.props, posts[1]!).map((p) => p.id)).toEqual([ids[0], ids[2]]);
    const twigs = countOf(game.inv, 'twig');
    const events = run(game, { type: 'dismantle', id: ids[1]! });
    expect(events).toContainEqual({ type: 'dismantled', id: ids[1], kind: 'fence' });
    // Its neighbours redraw without the rail.
    expect(events).toContainEqual({ type: 'changed', id: ids[0] });
    expect(events).toContainEqual({ type: 'changed', id: ids[2] });
    expect(countOf(game.inv, 'twig')).toBe(twigs + 1);
    expect(fenceLinks(game.world.props, posts[0]!)).toEqual([]);
  });

  test('refunds are half the recipe, rounded down, never nothing', () => {
    expect(refundOf('hut')).toEqual([['board', 4], ['stone', 3], ['rope', 2]]);
    expect(refundOf('chest')).toEqual([['board', 1]]);
    expect(refundOf('fence')).toEqual([['twig', 1]]);
    expect(refundOf('campfire')).toEqual([['log', 1], ['grass', 1]]);
  });

  test('a fence line stops a boar walking through it (and without it, the boar walks on)', () => {
    for (const fenced of [true, false]) {
    const game = fresh();
    const at = spotFor(game, 'hut');
    game.world.player.x = at.x - 3;
    game.world.player.z = at.z;
    if (fenced) for (let k = -3; k <= 3; k++) build(game, 'fence', { x: at.x, z: at.z + k * 0.5 });
    game.world.player.x = at.x - 20;
    // A boar on the +x side is told to walk to the -x side.
    const boar = game.mobs.find((m) => m.kind === 'boar')!;
    game.mobs = [boar];
    boar.x = at.x + 1;
    boar.z = at.z;
    boar.state = 'wander';
    boar.gx = at.x - 1.5;
    boar.gz = at.z;
    boar.t = -1000; // no new thoughts for a while
    for (let i = 0; i < 20 * 4; i++) stepGame(game, { dir: null }, 1);
    if (fenced) expect(boar.x).toBeGreaterThan(at.x);
    else expect(boar.x).toBeLessThan(at.x);
    }
  });

  test('the chest keeps nine stacks; food in it keeps longer; dismantling spills it in a bundle', () => {
    const game = fresh();
    const id = build(game, 'chest');
    addItem(game.inv, 'berry', 5);
    addItem(game.inv, 'log', 4);
    const slot = game.inv.slots.findIndex((s) => s?.item === 'berry');
    stepGame(game, { dir: null, commands: [{ type: 'store', id, slot }] }, 0);
    const kept = game.inv.slots.findIndex((s) => s?.item === 'berry');
    expect(kept).toBe(-1);
    const chest = propById(game, id)!;
    expect(chest.store![0]).toMatchObject({ item: 'berry', count: 5 });
    // Away from it she cannot reach in.
    game.world.player.x += 6;
    expect(stepGame(game, { dir: null, commands: [{ type: 'take', id, index: 0 }] }, 0)).toEqual([{ type: 'note', note: 'tooFar' }]);
    game.world.player.x -= 6;
    // A day later: the berries in the chest are fresher than the same berries in the bag would be.
    addItem(game.inv, 'berry', 5);
    stepGame(game, { dir: null }, 20 * 120);
    const inBag = game.inv.slots.find((s) => s?.item === 'berry')!.fresh!;
    expect(chest.store![0]!.fresh!).toBeGreaterThan(inBag);
    stepGame(game, { dir: null, commands: [{ type: 'take', id, index: 0 }] }, 0);
    expect(chest.store![0]).toBeNull();
    expect(countOf(game.inv, 'berry')).toBe(10);
    const logSlot = game.inv.slots.findIndex((s) => s?.item === 'log');
    stepGame(game, { dir: null, commands: [{ type: 'store', id, slot: logSlot }] }, 0);
    const events = run(game, { type: 'dismantle', id });
    expect(propById(game, id)).toBeUndefined();
    const bundle = events.find((e) => e.type === 'added');
    expect(bundle && bundle.type === 'added' && propById(game, bundle.id)).toMatchObject({ kind: 'drop', loot: [{ item: 'log', count: 4 }] });
  });

  test('the hut: three swings to take down, not while lived in; sleeping in it needs no bedroll or fire', () => {
    const game = fresh();
    const id = build(game, 'hut');
    const hut = propById(game, id)!;
    expect(hut.turn).toBe(0);
    expect(game.moveIn).toMatchObject({ hut: id });
    expect(stepGame(game, { dir: null, commands: [{ type: 'dismantle', id }] }, 0)).toEqual([{ type: 'note', note: 'hutLived' }]);
    // Dusk, at the door, nothing in the bag to sleep on, no fire.
    game.world.time = 275;
    game.world.player.x = hut.x;
    game.world.player.z = hut.z + 2.1;
    stepGame(game, { dir: null, commands: [{ type: 'sleep' }] }, 1);
    expect(game.sleep).toEqual({ bed: 'hut', hut: id });
    // The lantern keeps the mist off all night.
    for (let i = 0; i < 20 * 200 && game.sleep; i++) stepGame(game, { dir: null }, 1);
    expect(game.mist).toBe(0);
    // She came at dawn (see villager.test.ts); without her, it comes down in three swings.
    expect(game.villager?.hut).toBe(id);
    game.villager = null;
    game.moveIn = null;
    const events = run(game, { type: 'dismantle', id });
    expect(events.filter((e) => e.type === 'hit' && e.verb === 'dismantle')).toHaveLength(3);
    expect(propById(game, id)).toBeUndefined();
    expect(countOf(game.inv, 'board')).toBe(4);
  });

  test('chests, fences and the hut carry through a save, and the game plays on identically', () => {
    const a = fresh();
    const chest = build(a, 'chest');
    addItem(a.inv, 'berry', 3);
    stepGame(a, { dir: null, commands: [{ type: 'store', id: chest, slot: a.inv.slots.findIndex((s) => s?.item === 'berry') }] }, 0);
    build(a, 'hut');
    const text = saveGame(a);
    const r = loadGame(text);
    expect(r.ok).toBe(true);
    const b = r.ok ? r.game : a;
    expect(gameHash(b)).toBe(gameHash(a));
    for (let i = 0; i < 20 * 60; i++) {
      stepGame(a, { dir: null }, 1);
      stepGame(b, { dir: null }, 1);
    }
    expect(gameHash(b)).toBe(gameHash(a));
    expect(propById(b, chest)!.store![0]).toMatchObject({ item: 'berry', count: 3 });
  });
});
