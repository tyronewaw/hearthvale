import { BoxGeometry, type Camera, InstancedMesh, Matrix4, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, type Scene, Vector3, type WebGLRenderer } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { castUnseen, shadeWhere, sight } from './casters';

const maps = [new OrthographicCamera(), new OrthographicCamera(), new OrthographicCamera()], view = new PerspectiveCamera(50, 1.6, 0.1, 200);

/** Copies of a box a unit across, standing at these places. */
const boxes = (...at: [number, number, number][]): InstancedMesh => {
  const m = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new MeshBasicMaterial(), Math.max(1, at.length));
  at.forEach(([x, y, z], i) => m.setMatrixAt(i, new Matrix4().makeTranslation(x, y, z)));
  m.count = at.length;
  return m;
};
/** How many copies go into each shadow map, as three asks it. */
const drawn = (m: InstancedMesh): number[] => maps.map((cam) => {
  const was = m.count, any = null as never;
  m.onBeforeShadow(null as unknown as WebGLRenderer, m as never, view, cam as Camera, m.geometry, any, any);
  const n = m.count;
  m.onAfterShadow(null as unknown as WebGLRenderer, m as never, view, cam as Camera, m.geometry, any, any);
  expect(m.count).toBe(was);
  return n;
});

beforeEach(() => {
  // looking along −z from just above the ground, the maps shading 0 to 10, 10 to 30 and 30 to 90 units deep
  view.position.set(0, 2, 0);
  sight.slices.splice(0, 9, { camera: maps[0]!, lo: 0, hi: 10 }, { camera: maps[1]!, lo: 10, hi: 30 }, { camera: maps[2]!, lo: 30, hi: 90 });
  sight.look(view, new Vector3(0, 1, 0));
});

describe('shadeWhere', () => {
  it('draws a thing only into the shadow maps its shadow falls in', () => {
    const near = boxes([0, 0, -5]), far = boxes([0, 0, -50]), both = boxes([0, 0, -5], [0, 0, -50]), aside = boxes([80, 0, -5]);
    for (const m of [near, far, both, aside]) shadeWhere(m);
    expect(drawn(near)).toEqual([1, 0, 0]);
    expect(drawn(far)).toEqual([0, 0, 1]);
    expect(drawn(both)).toEqual([2, 0, 2]);
    expect(drawn(aside)).toEqual([0, 0, 0]);
  });

  it('follows the camera from frame to frame', () => {
    const m = boxes([0, 0, -5]);
    shadeWhere(m);
    expect(drawn(m)).toEqual([1, 0, 0]);
    view.position.z = 15;
    sight.look(view, new Vector3(0, 1, 0));
    expect(drawn(m)).toEqual([0, 1, 0]);
    view.position.z = 0;
  });

  it('keeps the long shadow of evening, though what throws it stands in another map', () => {
    const m = boxes([0, 0, -36]);
    sight.look(view, new Vector3(0, 0.15, -1).normalize());
    shadeWhere(m);
    expect(drawn(m)).toEqual([0, 1, 1]);
  });

  it('leaves everything as it was where there is only one shadow map', () => {
    sight.slices.length = 0;
    const m = boxes([80, 0, -5]);
    shadeWhere(m);
    expect(drawn(m)).toEqual([1, 1, 1]);
  });
});

it('castUnseen draws nothing in the picture and everything in the shadows', () => {
  const m = boxes([0, 0, -5], [1, 0, -5]), any = null as never;
  castUnseen(m);
  m.onBeforeRender(any, any as Scene, view, m.geometry, any, any);
  expect(m.count).toBe(0);
  m.onAfterRender(any, any as Scene, view, m.geometry, any, any);
  expect(m.count).toBe(2);
});
