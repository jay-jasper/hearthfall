import { describe, expect, test } from 'vitest';
import { wheelIntent } from './wheel';

describe('wheel', () => {
  test('a mouse wheel zooms and a sideways trackpad yaws', () => {
    expect(wheelIntent(0, 100, false)).toEqual({ kind: 'zoom', delta: 100 });
    expect(wheelIntent(40, 2, false).kind).toBe('yaw');
    expect(wheelIntent(40, 80, true)).toEqual({ kind: 'zoom', delta: 80 });
  });
});
