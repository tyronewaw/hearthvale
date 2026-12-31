import { PerspectiveCamera, Raycaster, Vector2, Vector3, type Ray } from 'three';
import { N, SMALL, clamp, wd, wrap } from '../sim/world';
import { bend, syncBendUniforms } from './bend';

/**
 * An orbit camera around a focus point on the ground. The focus lives on the torus and is
 * kept in [0, N); the whole scene is laid out around it each frame, so wrapping is invisible.
 * Zoom also tilts the camera and strengthens the planet curve, so zooming out reads as
 * pulling back from a little world.
 */
/** Debug: ?nobend renders the world flat. */
const NO_BEND = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nobend');

/** How many times as far round as a small planet this one is. */
const ROUND = () => N / SMALL;

/**
 * Where a ray meets the planet's own curve (the land bent down round the focus, `h` high there), or null when it passes over the edge
 * into the sky. The curve is smooth, so what is held under the pointer slides evenly over hills and houses.
 */
export function curveHit(ray: Ray, fx: number, fz: number, k: number, h: number): Vector3 | null {
  const { origin: o, direction: d } = ray, x = o.x - fx, z = o.z - fz;
  const a = k * (d.x * d.x + d.z * d.z), b = d.y + 2 * k * (x * d.x + z * d.z), c = o.y - h + k * (x * x + z * z), s = b * b - 4 * a * c;
  if (c <= 0 || b >= 0 || s < 0) return null;
  return ray.at((2 * c) / (-b + Math.sqrt(s)), new Vector3());
}

/** Zooming about a point moves the land at most this many times as far as the eye itself moves. */
const ZOOM_SLIDE = 3;
/** How far ahead the eye looks for a roof on its way: this many seconds, and at most this many tiles. */
const AHEAD = { time: 0.4, most: 2.6 };

export class CameraRig {
  readonly camera: PerspectiveCamera;
  fx: number;
  fz: number;
  /** Smoothed ground height under the focus. */
  fy = 1;
  yaw = 0.7;
  /** 0 = closest, 1 = the whole of a small planet in view; a big one needs you to go further up, to `top`. */
  zoom = 0.42;
  readonly top = ROUND() ** (1 / 1.45);

  /** Extra tilt the player has added: up towards the horizon (−) or down (+). */
  tilt = 0;
  /** Height of the ground at a world point, so the camera never sinks into a hill. */
  ground: ((x: number, z: number) => number) | null = null;
  /** Where a wheel zoom is heading, and the screen point (NDC) it holds still. */
  private goal: { zoom: number; at: Vector2 | null; h: number } | null = null;
  /** Gliding on after the land was let go (units a second). */
  private vel = { x: 0, z: 0 };
  private flight: { x0: number; z0: number; dx: number; dz: number; zoom0: number; zoom1: number; hop: number; t: number; len: number } | null = null;
  private jolt = 0;
  private clock = 0;

  private ray = new Raycaster();
  /** How high the roofs round a point reach, so the camera never ends up inside a house. */
  roofs: ((x: number, z: number) => number) | null = null;
  /** How far it is being held up over a roof. */
  private lift = 0;
  /** Where the eye was a frame ago, to see which way it is going. */
  private eyeWas = { x: 0, z: 0 };
  /** Called when the focus passes the planet's seam, with how far everything laid out round it has just moved. */
  shifted: ((dx: number, dz: number) => void) | null = null;
  private was = { x: 0, z: 0 };

  constructor(fx: number, fz: number, aspect: number) {
    this.fx = fx;
    this.fz = fz;
    this.was = { x: fx, z: fz };
    this.camera = new PerspectiveCamera(48, aspect, 0.3, 420);
    // Portrait phones see a narrow slice, so start further out.
    if (aspect < 1) this.zoom = 0.62;
    this.apply();
  }

  /** How far up you are, 0..1. */
  get height(): number {
    return this.zoom / this.top;
  }
  get dist(): number {
    return 5.2 + 69.8 * Math.pow(this.zoom, 1.45);
  }
  get pitch(): number {
    return clamp(0.32 + 0.83 * Math.pow(Math.min(1, this.zoom), 0.8) + this.tilt, 0.12, 1.45);
  }

  /** Zoom smoothly by a wheel step, holding what's under the pointer (NDC), `h` high, in place. */
  zoomBy(step: number, at: Vector2 | null, h = this.fy): void {
    this.flight = null;
    this.goal = { zoom: clamp((this.goal?.zoom ?? this.zoom) + step, 0, this.top), at: at?.clone() ?? null, h };
  }

  /** Let go of the land with some speed: it glides on and settles. */
  glide(vx: number, vz: number): void {
    const v = Math.hypot(vx, vz), top = this.dist * 2.2, k = v > top ? top / v : 1;
    this.vel.x = vx * k;
    this.vel.z = vz * k;
  }

  /** Stop any motion of its own (the player has taken hold). */
  still(): void {
    this.vel.x = this.vel.z = 0;
    this.flight = null;
  }

  /** Fly to a place, rising over long distances. */
  flyTo(x: number, z: number, zoom = this.zoom): void {
    const dx = wd(this.fx, x), dz = wd(this.fz, z), d = Math.hypot(dx, dz);
    this.goal = null;
    this.vel.x = this.vel.z = 0;
    this.flight = { x0: this.fx, z0: this.fz, dx, dz, zoom0: this.zoom, zoom1: clamp(zoom, 0, this.top), hop: Math.min(0.3, d * 0.006), t: 0, len: 0.55 + Math.min(1.3, d * 0.03) };
  }

  /** A thump felt through the ground, 0..1. */
  shake(a: number): void {
    this.jolt = Math.min(1, Math.max(this.jolt, a));
  }

  /** Move by itself (zoom, glide, flight), ease the focus height toward the ground below it, then reposition. */
  update(dt: number, groundY: number): void {
    this.clock += dt;
    this.jolt *= Math.exp(-dt * 5);
    const F = this.flight, G = this.goal;
    if (F) {
      F.t = Math.min(1, F.t + dt / F.len);
      const u = F.t * F.t * F.t * (F.t * (F.t * 6 - 15) + 10);
      this.fx = wrap(F.x0 + F.dx * u);
      this.fz = wrap(F.z0 + F.dz * u);
      this.zoom = F.zoom0 + (F.zoom1 - F.zoom0) * u + F.hop * Math.sin(u * Math.PI);
      if (F.t >= 1) this.flight = null;
    } else if (G) {
      const a = G.at && this.landHit(G.at, G.h), from = this.dist;
      this.zoom += (G.zoom - this.zoom) * (1 - Math.exp(-dt * 9));
      if (Math.abs(G.zoom - this.zoom) < 0.0008) this.goal = null;
      this.apply();
      const b = a && G.at && this.landHit(G.at, G.h);
      if (a && b) {
        // (out towards the edge of the world a hair's breadth on the screen is a long way: there it only leans that way)
        const dx = a.x - b.x, dz = a.z - b.z, far = Math.hypot(dx, dz), most = Math.abs(this.dist - from) * ZOOM_SLIDE, s = far > most ? most / far : 1;
        this.pan(dx * s, dz * s);
      }
    }
    if (this.vel.x || this.vel.z) {
      this.pan(this.vel.x * dt, this.vel.z * dt);
      const k = Math.exp(-dt * 4.2);
      this.vel.x *= k;
      this.vel.z *= k;
      if (Math.hypot(this.vel.x, this.vel.z) < 0.05) this.vel.x = this.vel.z = 0;
    }
    this.fy += (groundY - this.fy) * Math.min(1, dt * 5);
    this.apply();
    if (this.roofs) {
      // (it looks ahead along its own way, or a quick turn beside a tall house brings it into the thatch before it has risen)
      const p = this.camera.position, W = this.eyeWas, mx = wd(W.x, p.x), mz = wd(W.z, p.z), m = Math.hypot(mx, mz), far = Math.min(AHEAD.most, (m / Math.max(dt, 0.001)) * AHEAD.time);
      const here = this.roofs(p.x, p.z);
      let roof = here;
      if (m > 1e-4) for (let k = 1; k <= 4; k++) roof = Math.max(roof, this.roofs(p.x + (mx / m) * far * (k / 4), p.z + (mz / m) * far * (k / 4)));
      W.x = p.x;
      W.z = p.z;
      const flat = p.y - this.lift, want = Math.max(0, roof + 0.3 - flat), was = this.lift;
      this.lift += (want - this.lift) * (1 - Math.exp(-dt * 6));
      // (rising gently is for the eye's comfort, but not when it is late and about to go into the straw: then it steps up quickly)
      this.lift = Math.max(this.lift, Math.min(here + 0.12 - flat, was + dt * 12));
      if (this.lift < 0.002) this.lift = 0;
      this.apply();
    }
  }

  /** Recompute the camera from fx, fz, yaw and zoom (call after any change mid-frame). */
  apply(): void {
    this.fx = wrap(this.fx);
    this.fz = wrap(this.fz);
    this.zoom = clamp(this.zoom, 0, this.top);
    const over = (now: number, was: number) => (now - was > N / 2 ? N : was - now > N / 2 ? -N : 0), sx = over(this.fx, this.was.x), sz = over(this.fz, this.was.z);
    this.was.x = this.fx;
    this.was.z = this.fz;
    if (sx || sz) this.shifted?.(sx, sz);
    bend.focus.set(this.fx, this.fz);
    // (the bigger the planet, the gentler its curve)
    bend.k = NO_BEND ? 0 : (0.0032 + 0.0075 * this.height ** 2) / ROUND();
    syncBendUniforms();
    const d = this.dist, p = this.pitch, c = this.camera;
    c.position.set(
      this.fx + Math.sin(this.yaw) * Math.cos(p) * d,
      this.fy + Math.sin(p) * d,
      this.fz + Math.cos(this.yaw) * Math.cos(p) * d,
    );
    if (this.ground) c.position.y = Math.max(c.position.y, this.ground(c.position.x, c.position.z) + 0.55);
    c.position.y += this.lift;
    // look a little above the ground up close, so a creature standing there fits the view
    const eye = 0.9 * Math.max(0, 1 - this.zoom * 2.4), j = this.jolt * this.jolt * 0.16 * Math.min(3, d * 0.12), t = this.clock * 47;
    c.lookAt(this.fx + Math.sin(t) * j, this.fy + eye + Math.sin(t * 1.31 + 1) * j, this.fz);
    c.near = Math.max(0.18, d * 0.04);
    c.far = d * 2.4 + 120;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  /** Move the focus by a world-space offset. */
  pan(dx: number, dz: number): void {
    this.fx += dx;
    this.fz += dz;
  }

  /** Forward and right directions on the ground, for keyboard panning. */
  axes(): { fwd: [number, number]; right: [number, number] } {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { fwd: [-s, -c], right: [c, -s] };
  }

  /** Where a screen point (NDC) meets the curve of the land, `h` high. Null for the sky. */
  landHit(ndc: Vector2, h = this.fy): Vector3 | null {
    this.ray.setFromCamera(ndc, this.camera);
    return curveHit(this.ray.ray, this.fx, this.fz, bend.k, h);
  }

  /** Units of land a pixel covers at the focus, on a view `high` pixels high. */
  pixel(high: number): number {
    return (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.dist) / high;
  }

  rayFrom(ndc: Vector2): Raycaster {
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray;
  }
}
