import { describe, expect, it } from 'vitest';
import { Vector2 } from 'three';
import { N, wd } from '../sim/world';
import { bendDrop } from './bend';
import { CameraRig, curveHit } from './camera-rig';

const at = (zoom: number, tilt = 0, x = 60, z = 60) => {
  const r = new CameraRig(x, z, 1.6);
  r.zoom = zoom;
  r.tilt = tilt;
  r.apply();
  return r;
};

describe('the land under the pointer', () => {
  it('is on the bent land exactly, and is nothing in the sky', () => {
    for (const zoom of [0, 0.2, 0.6, 1]) for (const y of [-0.9, -0.4, 0]) {
      const r = at(zoom), p = r.landHit(new Vector2(0.3, y), 1.5)!;
      expect(p.y).toBeCloseTo(1.5 - bendDrop(p.x, p.z), 4);
    }
    expect(at(0.1, -0.3).landHit(new Vector2(0, 0.95))).toBeNull();
  });
  it('flat land works too', () => {
    const r = at(0.3), ray = r.rayFrom(new Vector2(0, -0.5)).ray, p = curveHit(ray, r.fx, r.fz, 0, 1)!;
    expect(p.y).toBeCloseTo(1);
  });
});

describe('zooming near the horizon', () => {
  it('never carries the view off', () => {
    for (const zoom of [0.05, 0.2, 0.5]) for (const y of [0.2, 0.4, 0.5, 0.6, 0.7]) for (const step of [-0.14, 0.14]) {
      const r = at(zoom, -0.35), x = r.fx, z = r.fz, d = r.dist;
      r.zoomBy(step, new Vector2(0.1, y));
      for (let i = 0; i < 80; i++) r.update(1 / 60, 1);
      expect(Math.hypot(wd(x, r.fx), wd(z, r.fz))).toBeLessThanOrEqual(Math.abs(r.dist - d) * 3 + 1e-6);
    }
  });
  it('holds what is under the pointer in the middle of the view', () => {
    const r = at(0.4), ndc = new Vector2(0.4, -0.3), a = r.landHit(ndc, 1)!;
    r.zoomBy(-0.12, ndc, 1);
    for (let i = 0; i < 120; i++) r.update(1 / 60, 1);
    const b = r.landHit(ndc, 1)!;
    expect(Math.hypot(wd(a.x, b.x), wd(a.z, b.z))).toBeLessThan(0.05);
  });
});

describe('passing the seam', () => {
  it('says how far everything has moved, once, and only then', () => {
    const r = at(0.3, 0, N - 0.5, 0.5), said: number[][] = [];
    r.shifted = (x, z) => said.push([x, z]);
    r.pan(0.2, -0.2);
    r.apply();
    expect(said).toEqual([]);
    r.pan(0.6, -0.6);
    r.apply();
    r.apply();
    expect(said).toEqual([[-N, N]]);
  });
  it('a flight across it says so too', () => {
    const r = at(0.3, 0, N - 3, 60), said: number[][] = [];
    r.shifted = (x, z) => said.push([x, z]);
    r.flyTo(5, 60);
    for (let i = 0; i < 200; i++) r.update(1 / 60, 1);
    expect(r.fx).toBeCloseTo(5, 3);
    expect(said).toEqual([[-N, 0]]);
  });
});

describe('a roof under the eye', () => {
  it('lifts the view over it, smoothly', () => {
    const r = at(0), y0 = r.camera.position.y;
    r.update(1 / 60, 1);
    r.roofs = () => y0 + 1;
    let was = r.camera.position.y, most = 0;
    for (let i = 0; i < 120; i++) {
      r.update(1 / 60, 1);
      most = Math.max(most, r.camera.position.y - was);
      was = r.camera.position.y;
    }
    expect(was).toBeGreaterThan(y0 + 1.2);
    expect(most).toBeLessThan(0.25);
  });
  it('is up in time when a quick turn carries it over a house', () => {
    const r = at(0), p = r.camera.position;
    r.update(1 / 30, 1);
    // a house a quarter of the way round, as tall as they come, that only shows once the eye is nearly there
    r.yaw += 1.5;
    r.apply();
    const hx = p.x, hz = p.z, top = p.y + 0.4;
    r.yaw -= 1.5;
    r.apply();
    r.roofs = (x, z) => (Math.hypot(x - hx, z - hz) < 1.6 ? top : -1e9);
    let over = 0;
    for (let i = 0; i < 60; i++) {
      r.yaw += 0.052;
      r.apply();
      r.update(1 / 30, 1);
      if (Math.hypot(p.x - hx, p.z - hz) > 0.8) continue;
      over++;
      expect(p.y).toBeGreaterThan(top);
    }
    expect(over).toBeGreaterThan(2);
  });
});
