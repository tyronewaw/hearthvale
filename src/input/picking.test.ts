import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { better, meets, NEARBY, type Meet } from './picking';

const cam = new PerspectiveCamera(40, 1.6, 0.1, 200);
const look = (x: number, y: number, z: number) => {
  cam.position.set(x, y, z);
  cam.lookAt(0, 0.25, 0);
  cam.updateMatrixWorld(true);
};
/** What a pointer meets of a post at the origin, `right` of its middle by a part of the view's height. */
const at = (right: number): Meet | null => {
  const p = new Vector3(0, 0.25, 0).project(cam), ray = new Raycaster();
  ray.setFromCamera(new Vector2(p.x + (right * 2) / cam.aspect, p.y), cam);
  return meets(ray.ray, cam, 0, 0, 0.5, 0, 0.1);
};

describe('pointing at things', () => {
  it('always meets what the pointer is dead on, from anywhere', () => {
    const V = new Vector3(), ray = new Raycaster();
    for (let i = 0; i < 4000; i++) {
      const x = 3 + ((i * 7.37) % 120), z = 3 + ((i * 3.91) % 120), y = (i % 9) * 0.31;
      cam.position.set(x + Math.sin(i) * (3 + (i % 40)), y + 1 + (i % 17), z + Math.cos(i) * (3 + (i % 40)));
      cam.lookAt(x + (i % 5) * 0.4, y, z - (i % 3) * 0.7);
      cam.updateMatrixWorld(true);
      V.set(x, y + 0.15, z).project(cam);
      ray.setFromCamera(new Vector2(V.x, V.y), cam);
      const m = meets(ray.ray, cam, x, y, y + 0.3, z, 0.4);
      expect(m!.off).toBeGreaterThanOrEqual(0);
      expect(m!.off).toBeLessThan(0.01);
    }
  });

  it('forgives a near miss by the same part of the picture near and far', () => {
    for (const far of [4, 12, 40]) {
      look(0, far * 0.6, far);
      const edge = 0.1 / (2 * Math.tan((20 * Math.PI) / 180) * at(0)!.t);
      expect(at(edge * 0.9)!.off).toBeLessThan(1);
      const beside = at(edge + NEARBY * 0.8)!;
      expect(beside.off).toBeGreaterThan(1.6);
      expect(beside.off).toBeLessThan(2);
      expect(Math.hypot(beside.p.x, beside.p.z)).toBeCloseTo(0.1, 3); // the side of it nearest the pointer
      expect(at(edge + NEARBY * 1.15)).toBeNull();
    }
  });

  it('prefers what is under the pointer to what is beside it, however near that stands', () => {
    const p = new Vector3(), under = { off: 0.9, t: 40, p }, beside = { off: 1.1, t: 3, p };
    expect(better(under, beside)).toBe(true);
    expect(better(beside, under)).toBe(false);
    expect(better({ off: 0.2, t: 5, p }, { off: 0.1, t: 20, p })).toBe(true); // of two under it, the one in front
  });
});
