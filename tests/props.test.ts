import { expect, it } from 'vitest';
import { type Arena, Prop } from '../src/game/entities';

it('prop yang tersisa diam di tempatnya saat arena berpindah', () => {
  const arena = { yaw: 0, z: 10, toWorld(lx: number, y: number, d: number) { return [-lx, y, this.z + d]; } };
  const prop = new Prop({ type: 'gas', x: 2, z: 8 }, { label: '1 + 1', keys: '2', op: 0 }, arena as unknown as Arena);
  arena.z = 50;
  arena.yaw = 1;
  expect(prop.aimAt()).toEqual([-2, 0.6, 18]);
});
