/**
 * The interface's pictures: glyphs drawn here as small SVGs (two flat paints, like the painted
 * marks on the tribe's shields) and portraits rendered from the game's own 3D models by
 * scripts/uiart.mjs. A glyph takes its colours from CSS: --g1 (body), --g2 (accent), --g3 (second accent).
 */
import type { StructKind } from '../sim/defs';
import type { PetKind } from '../sim/pet';

const A = 'fill="var(--g1)"', B = 'fill="var(--g2)"', C = 'fill="var(--g3)"';
const line = (d: string, w: number, v = 1) => `<path d="${d}" fill="none" stroke="var(--g${v})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const rays = (cx: number, cy: number, r0: number, r1: number, n: number, w: number, v: number) => {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    d += `M${(cx + Math.sin(a) * r0).toFixed(1)} ${(cy - Math.cos(a) * r0).toFixed(1)}L${(cx + Math.sin(a) * r1).toFixed(1)} ${(cy - Math.cos(a) * r1).toFixed(1)}`;
  }
  return line(d, w, v);
};
const petals = (cx: number, cy: number, r: number, n: number, rx: number, ry: number) =>
  Array.from({ length: n }, (_, i) => `<ellipse cx="${cx}" cy="${cy - r}" rx="${rx}" ry="${ry}" ${B} transform="rotate(${(i * 360) / n} ${cx} ${cy})"/>`).join('');

const GLYPHS: Record<string, string> = {
  // the ten tools
  hand: line('M15.5 25V12.5M22 24V8.5M28.5 24V9.5M34.6 26V14', 5.4) + line('M12 33.5L7.6 27', 5.6) +
    `<path d="M12.8 24h24.5v6.5c0 7.5-4.8 12-12.2 12-6 0-9.6-2.6-12.3-7.6z" ${A}/><circle cx="25" cy="32.5" r="3.3" ${B}/>` + rays(25, 32.5, 5, 6.6, 8, 1.5, 2),
  raise: `<path d="M4 41c5-1 8.500-13 13.500-15.500 3-1.500 5.500 1.500 8 .5C30 24 34 38 44 41z" ${A}/><path d="M24 4.500l9.500 10.500h-5.600v8h-7.800v-8h-5.600z" ${B}/>` + line('M14 36.500c3-1 4.500-4 7-4M28 35.500c2 .2 3.500 1.500 5 2.500', 1.8, 3),
  lower: `<path d="M4 24c5.500.5 8 2.500 10.500 7.500C17 36.500 20 38 24 38s7-1.500 9.500-6.500C36 26.500 38.500 24.500 44 24v18.500H4z" ${A}/><path d="M24 31.500L14.500 21h5.600V8h7.800v13h5.600z" ${B}/>` + line('M9 38.500h6M33 38.500h6', 1.8, 3),
  build: `<path d="M12 25h24v16.500H12z" ${A}/><path d="M24 5L5.500 25.500c5 2.600 11 3.700 18.500 3.700s13.500-1.100 18.500-3.700z" ${B}/><path d="M20 41.500V34a4 4 0 0 1 8 0v7.500z" ${C}/>` + line('M24 11.500l-3 6M24 11.500l3 6M15.500 23l2-3.500M32.500 23l-2-3.500', 1.8, 3),
  totem: `<path d="M17 14h14v27.500H17z" ${A}/><path d="M17 17L4.500 12.500 7 22l10 3.500zM31 17l12.500-4.500L41 22l-10 3.500z" ${B}/><circle cx="24" cy="8" r="4.600" ${B}/>` +
    `<circle cx="21" cy="20.500" r="1.900" ${C}/><circle cx="27" cy="20.500" r="1.900" ${C}/><circle cx="21" cy="33" r="1.900" ${C}/><circle cx="27" cy="33" r="1.900" ${C}/>` + line('M20.500 25.500h7M17.500 29h13M20.500 38h7', 2, 3),
  water: `<path d="M24 3.500c8 11.500 12.500 17.500 12.500 24a12.500 12.500 0 0 1-25 0c0-6.500 4.500-12.500 12.500-24z" ${B}/>` + line('M17.500 28c.5 3.500 2.600 5.600 5.500 6.200', 2.6, 3) + line('M4 41.500c3.300-2.600 6.700-2.600 10 0s6.700 2.600 10 0 6.700-2.600 10 0 6.700 2.600 10 0', 3),
  heal: rays(24, 20, 15.500, 20, 12, 2.6, 3) + `<path d="M24 34C13.500 26.500 11 21.500 11 17c0-4.500 3.300-7.500 6.800-7.500 2.700 0 5 1.700 6.200 4.200 1.200-2.500 3.500-4.200 6.200-4.200 3.500 0 6.800 3 6.800 7.500 0 4.500-2.500 9.500-13 17z" ${B}/>` + line('M8 38c5 5.500 10 7 16 7s11-1.500 16-7', 4),
  shield: `<path d="M4.500 38a19.500 19.500 0 0 1 39 0z" ${B} opacity=".42"/>` + line('M4.500 38a19.500 19.500 0 0 1 39 0', 3, 2) + `<path d="M17 30h14v9H17z" ${A}/><path d="M24 20.500l-11.500 11c3.500 1.300 7 1.800 11.500 1.800s8-.5 11.500-1.800z" ${C}/>` + line('M3 41.500h42', 3.4) + line('M11.500 29c1.700-4 4.500-6.600 8-8', 2, 3),
  fire: `<path d="M25 3c2 8.500 13.500 14 13.500 27A14.500 14.500 0 0 1 24 45 14.500 14.500 0 0 1 9.500 30.500C9.500 22 15 18.500 17 12c2.200 2 3.300 4.200 3.700 7C24 15 25.500 10 25 3z" ${B}/><path d="M24.500 22c1 5 7 7.500 7 14a7.500 7.500 0 0 1-15 0c0-4.500 3-6 4-10 1.200 1 1.800 2.200 2 3.500 1.300-2 2-4.500 2-7.500z" ${C}/>`,
  bolt: `<path d="M29 2.500L10.500 26.500h11L17 45.500 38 19.500H26.500z" ${B}/>` + line('M27 8L15.500 23.500', 2, 3) + line('M40 30l4 3.500M36.500 36.500l3 5M8 14l-4-3M6 21.500H2.500', 2.6),
  verdant: `<path d="M21.500 27h5L28 45h-8z" ${A}/><circle cx="24" cy="14" r="10.500" ${B}/><circle cx="13.500" cy="21.500" r="8.500" ${B}/><circle cx="34.500" cy="21.500" r="8.500" ${B}/>` + line('M24 30v-9M24 26.500l-5.500-4M24 24l5-4', 2, 1) + `<circle cx="18" cy="13" r="2" ${C}/><circle cx="30" cy="16" r="2" ${C}/><circle cx="12.500" cy="23" r="2" ${C}/><circle cx="35.500" cy="24" r="2" ${C}/>`,
  meteor: `<path d="M45 3C33 6 22.500 12.500 14 22l12 12C35.500 25.500 42 15 45 3z" ${B}/><path d="M38 10c-7.500 3-13.500 7.500-18 13l5 5c5.500-4.500 10-10.500 13-18z" ${C}/><circle cx="16" cy="32" r="12" ${A}/>` + `<circle cx="12.500" cy="28.500" r="2.600" ${C} opacity=".55"/><circle cx="19.500" cy="34" r="3.200" ${C} opacity=".55"/><circle cx="12" cy="37" r="1.800" ${C} opacity=".55"/>`,
  gift: line('M17.500 18.500C17.500 9.500 31 9.500 31 18.500c0 6-7 5.500-7 12', 4) + `<circle cx="24" cy="38" r="2.800" ${A}/>`,
  bloom: line('M24 24c.5 7 .5 12-1 19', 3) + `<path d="M24 38c3-6.500 8.500-8.500 14-8-1.500 6-7 9.500-14 8zM23 35c-2-5-6.500-6.500-11-6 1 5 5.500 7.500 11 6z" ${A}/>` + petals(24, 17, 7.4, 6, 4.1, 5.6) + `<circle cx="24" cy="17" r="4" ${C}/>`,
  flat: `<path d="M3.500 29h41v4.500c-4 5-10 8.500-20.500 8.500S7.500 38.500 3.500 33.500z" ${A}/><path d="M15.500 21.500V26L5.500 19l10-7v4.800h17V12l10 7-10 7v-4.500z" ${B}/>` + line('M12 35h7M25 36.500h9', 1.8, 3),
  rain: `<path d="M13.500 26.500a8 8 0 0 1-.6-16A11 11 0 0 1 34 12.600a7 7 0 0 1 .8 13.900z" ${A}/>` + `<path d="M14.500 30.500c2.600 4 3.400 5.300 3.400 7a3.400 3.400 0 0 1-6.800 0c0-1.700.8-3 3.400-7zM25 33c2.600 4 3.400 5.300 3.400 7a3.400 3.400 0 0 1-6.800 0c0-1.700.8-3 3.400-7zM35 30.500c2.600 4 3.400 5.300 3.400 7a3.400 3.400 0 0 1-6.800 0c0-1.700.8-3 3.400-7z" ${B}/>`,
  isle: `<path d="M8 32.500C12 25 18 22 24.500 22S37 25 40.500 32.500z" ${A}/>` + line('M25 23.500c1-5 .6-8.500-1.500-13', 3) + `<path d="M23.500 11C19 6.500 13.500 7 10.500 11.500c5-1 8.500-.5 13-.5zM23.500 11C27 5 33 4.500 37.500 8c-5 .5-9 1.500-14 3zM23.500 11c5.500 0 9 3 9.500 8-3-3.500-5.500-5.500-9.500-8zM23.500 11c-5 1.500-7.500 4.500-7 9.500 2-4 3.500-6.500 7-9.500z" ${C}/>` +
    line('M4 37.500c3.300-2.600 6.700-2.600 10 0s6.700 2.600 10 0 6.700-2.600 10 0 6.700 2.600 10 0M9 43c2.500-1.800 5-1.800 7.500 0s5 1.800 7.500 0 5-1.800 7.500 0 5 1.800 7.500 0', 2.6, 2),
  fest: line('M3.500 8c10 7.500 31 7.500 41 0', 2.2) + `<path d="M6.500 11l8 4-5.500 6.500zM33.500 15l8-4-2.500 10.500z" ${B}/><path d="M19.500 15.500h9L30 18H18z" ${A}/><path d="M17.500 19h13c4 4.500 4 12.500 0 17h-13c-4-4.500-4-12.500 0-17z" ${B}/><path d="M18 37h12l-1.500 2.500h-9z" ${A}/>` + line('M24 20v15M20 20.500c-1.800 4-1.800 10 0 14M28 20.500c1.800 4 1.800 10 0 14', 1.7, 3) + line('M24 40v4', 2),
  clear: `<path d="M13 5h21l4 5-4 5H13c-3-2-3-8 0-10z" ${C}/><path d="M21 15h6v28a3 3 0 0 1-6 0z" ${A}/>` + line('M8 23l4 5-3 3 4 6M40 23l-4 5 3 3-4 6', 2.6, 2),
  // what the village has
  faith: `<circle cx="24" cy="24" r="9" ${B}/>` + rays(24, 24, 13.5, 19.5, 12, 3.4, 2) + line('M20.500 24.500c1 1.600 6 1.600 7 0', 1.8, 3),
  belief: line('M24 45V31', 5) + `<path d="M24 34C13 33 8 27 7 15l5-1c1 6 4 9.5 8 11l-1-15 5-.5 5 .5-1 15c4-1.500 7-5 8-11l5 1c-1 12-6 18-17 19z" ${A}/><circle cx="24" cy="7" r="4" ${B}/>` + line('M13.500 6l-2.500-3M34.500 6l2.500-3', 2.6, 2),
  // what they ask for
  homes: `<path d="M11 25h26v17H11z" ${A}/><path d="M24 5L4 26c6 2.500 12 3.500 20 3.500S38 28.500 44 26z" ${B}/><path d="M19.500 42v-7a4.500 4.500 0 0 1 9 0v7z" ${C}/>`,
  children: `<circle cx="24" cy="15" r="9" ${A}/><path d="M10 43c0-12 5-17 14-17s14 5 14 17z" ${B}/>` + line('M20 16.500c1.500 2.500 6.500 2.500 8 0M24 5.500c0-3 3-3.500 4-1.500', 2, 3),
  games: `<circle cx="24" cy="24" r="17" ${A}/><path d="M24 7c6 5 8 10 8 17s-2 12-8 17c-6-5-8-10-8-17s2-12 8-17z" ${B}/>` + line('M8 20c10 4 22 4 32 0M8 29c10 4 22 4 32 0', 2.4, 3),
  pray: line('M24 45V31', 5) + `<path d="M24 34C13 33 8 27 7 15l5-1c1 6 4 9.5 8 11l-1-15 5-.5 5 .5-1 15c4-1.500 7-5 8-11l5 1c-1 12-6 18-17 19z" ${A}/><circle cx="24" cy="7" r="4" ${B}/>`,
  mercy: `<path d="M24 42C8 31 5 24 5 17.500 5 11 10 7 15 7c4 0 7.500 2.500 9 6 1.500-3.500 5-6 9-6 5 0 10 4 10 10.500C43 24 40 31 24 42z" ${A}/>` + line('M24 13l-4 7 7 4-4 8', 2.6, 3),
  food: `<path d="M24 45V20" stroke="var(--g2)" stroke-width="3" stroke-linecap="round"/>` + [12, 20, 28].map((y) => `<path d="M24 ${y + 8}c-7 0-9.500-4-9.500-9 6 0 9.500 3 9.500 9zM24 ${y + 8}c7 0 9.500-4 9.500-9-6 0-9.500 3-9.500 9z" ${B}/>`).join('') + `<path d="M24 14c-4-4-4-8 0-12 4 4 4 8 0 12z" ${B}/>`,
  wood: `<path d="M16 24h24a7 7 0 0 1 0 15H14z" ${C}/><circle cx="14" cy="31.500" r="7.500" ${A}/><circle cx="14" cy="31.500" r="3.400" ${C}/><path d="M22 9h18a6.500 6.500 0 0 1 0 13H20z" ${C}/><circle cx="20" cy="15.500" r="6.500" ${A}/><circle cx="20" cy="15.500" r="2.900" ${C}/>`,
  folk: `<circle cx="24" cy="13" r="8" ${A}/><path d="M8 43c0-12 6-19 16-19s16 7 16 19z" ${B}/>` + line('M18 25.500l6 6.500 6-6.500', 2.6),
  // buttons
  pause: `<path d="M13 9h8v30h-8zM27 9h8v30h-8z" ${A}/>`,
  play: `<path d="M14 7.500L39 24 14 40.500z" ${A}/>`,
  sound: `<path d="M5 18h8L24 8v32L13 30H5z" ${A}/>` + line('M30.500 17c4 4 4 10 0 14M36 11.500c7 7 7 18 0 25', 3.4),
  mute: `<path d="M5 18h8L24 8v32L13 30H5z" ${A}/>` + line('M31 18.500l11 11M42 18.500l-11 11', 3.4, 3),
  voice: `<path d="M8 8h32a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H24l-10 8v-8H8a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" ${A}/><circle cx="15" cy="21" r="2.700" fill="var(--cut)"/><circle cx="24" cy="21" r="2.700" fill="var(--cut)"/><circle cx="33" cy="21" r="2.700" fill="var(--cut)"/>`,
  hush: `<g opacity=".55"><path d="M8 8h32a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H24l-10 8v-8H8a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" ${A}/></g>` + line('M7 41L41 5', 4, 3),
  help: line('M16 17.500C16 8 32 8 32 17.500c0 6.500-8 6-8 13', 5) + `<circle cx="24" cy="39.500" r="3.400" ${A}/>`,
  install: line('M24 7v21M14.500 20l9.500 9.500 9.500-9.500M8 33v7h32v-7', 4.4),
  globe: `<circle cx="24" cy="24" r="17.500" fill="none" stroke="var(--g1)" stroke-width="3.400"/><path d="M12 16c5-5 9-5 13-4 3 1.500 0 5-3 6s-1 5-5 6-7-3-5-8zM27 25c4-2 9 0 10.500 2-1 6-4 9-8 10-3-3-6-9-2.500-12z" ${A}/>`,
  menu: line('M9 13h30M9 24h30M9 35h30', 4.6),
};

/** An inline SVG glyph. */
export const glyph = (id: string): string => `<svg class="g" viewBox="0 0 48 48" aria-hidden="true">${GLYPHS[id] ?? ''}</svg>`;

const files = import.meta.glob<string>('../assets/ui/*.webp', { eager: true, query: '?url', import: 'default' });
/** The picture of a work building or a pet, rendered from its 3D model ('' if it hasn't been rendered yet). */
export const picture = (k: 'home' | 'road' | StructKind | PetKind | `${PetKind}${number}`): string => files[`../assets/ui/${k}.webp`] ?? '';
