import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim/sim';
import type { Grave } from '../sim/world';
import { bendDrop } from './bend';
import { graveUnder } from './graves';
import { surfaceY } from './scale';

const S = Sim.newWorld(3).S, [x, z] = [S.start[0] + 3.5, S.start[1] + 2.5], y = surfaceY(S, x, z) - bendDrop(x, z);
const g: Grave = { id: 9, x, y: z, t: 0, sex: 0, age: 80, kids: 1, tribe: 0 };
S.graves = [{ ...g, id: 8, x: x + 1.4 }, g];
const cam = new PerspectiveCamera(40, 1.6, 0.1, 200);
/** The stone under a pointer aimed `right` of it and `up` from its foot, from `high` above the ground. */
const at = (right: number, up: number, high: number): number | undefined => {
  cam.position.set(x, y + high, z + 4);
  cam.lookAt(x, y + 0.2, z);
  cam.updateMatrixWorld(true);
  const p = new Vector3(x + right, surfaceY(S, x + right, z) - bendDrop(x + right, z) + up, z).project(cam), ray = new Raycaster();
  ray.setFromCamera(new Vector2(p.x, p.y), cam);
  return graveUnder(S, ray.ray, cam, x, z)?.id;
};

describe('pointing at a gravestone', () => {
  it('reads the stone you point at, top or foot, from low down and from above', () => {
    for (const high of [0.6, 2, 7]) for (const up of [0.02, 0.15, 0.27]) expect(at(0, up, high)).toBe(9);
    expect(at(1.4, 0.15, 1)).toBe(8);
  });
  it('and not the grass beside it', () => {
    expect(at(0.7, 0.1, 1)).toBeUndefined();
    expect(at(-0.6, 0.1, 1)).toBeUndefined();
    expect(at(0, 0.8, 0.6)).toBeUndefined();
  });
});
