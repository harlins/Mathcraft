import { type Vec3, TAU, rgb, scale, seeded } from '../engine/math';
import { PAT, type Pen } from '../engine/pen';
import type { Atmosphere, PointLight, Renderer } from '../engine/renderer';
import { SignSheet } from '../engine/signs';
import { CELL, type Particles } from '../engine/sprites';
import { RailPath } from './path';
import type { StageDef } from './stages';

type Env = StageDef['env'] | 'fajar';

export interface World {
  path: RailPath;
  atmos: Atmosphere;
  lights: PointLight[];
  /** Tinggi asal monster yang jatuh dari atas. */
  ceiling: number;
  draw(p: Pen, t: number): void;
  ambience(fx: Particles, eye: Vec3, dt: number, t: number): void;
  dispose(): void;
}

const c3 = (hex: number, k = 1): Vec3 => scale(rgb(hex), k);

export const ATMOS: Record<Env, Atmosphere> = {
  kebun: {
    sunDir: [0.45, 0.7, 0.5], sun: c3(0xffe0a8, 1.0), ambSky: c3(0x9ac8d8, 0.5), ambGround: c3(0x7a8a5a, 0.6), rim: c3(0xfff0c0, 0.4),
    fog: c3(0xa8ccc8, 0.75), fogParams: [0.019, 1.4, 0.25], skyTop: c3(0x4a90b8), skyHorizon: c3(0xd8e4c8, 0.9),
    moonDir: [-0.4, 0.4, -1], moonSize: 0.07, moon: c3(0xfff0b0, 2), stars: 0, clouds: 0.9, exposure: 0.95,
  },
  gua: {
    sunDir: [0.12, 1, 0.3], sun: c3(0xb0c0ff, 0.45), ambSky: c3(0x6a78c0, 0.55), ambGround: c3(0x6a4a90, 0.55), rim: c3(0x90e0ff, 0.45),
    fog: c3(0x1a1840, 0.8), fogParams: [0.024, 1, 0.15], skyTop: c3(0x100e28), skyHorizon: c3(0x1a1840, 0.8),
    moonDir: [0, -1, 0], moonSize: 0.01, moon: [0, 0, 0], stars: 0, clouds: 0, exposure: 1.2,
  },
  kawah: {
    sunDir: [-0.4, 0.7, 0.45], sun: c3(0xffa070, 1.2), ambSky: c3(0x9a5a5a, 0.6), ambGround: c3(0xb04a20, 0.6), rim: c3(0xffb070, 0.5),
    fog: c3(0x5a2420, 0.75), fogParams: [0.02, 1.3, 0.2], skyTop: c3(0x2a1020), skyHorizon: c3(0xc05030, 0.8),
    moonDir: [0.4, 0.3, -1], moonSize: 0.09, moon: c3(0xffa060, 1.2), stars: 0.3, clouds: 0.9, exposure: 1.1,
  },
  kutub: {
    sunDir: [0.3, 0.9, 0.4], sun: c3(0xd8f0ff, 0.7), ambSky: c3(0x9ad0f0, 0.4), ambGround: c3(0x7aa0c0, 0.35), rim: c3(0xffffff, 0.15),
    fog: c3(0x7ab0d0, 0.7), fogParams: [0.02, 1.2, 0.35], skyTop: c3(0x3a6a9a), skyHorizon: c3(0xa8d8f0, 0.8),
    moonDir: [0.2, 0.5, -1], moonSize: 0.09, moon: c3(0xfff8d8, 1.1), stars: 0, clouds: 0, exposure: 1,
  },
  langit: {
    sunDir: [0.4, 0.8, 0.4], sun: c3(0xffe0f0, 0.75), ambSky: c3(0xb0a8f0, 0.42), ambGround: c3(0xd8a0c0, 0.4), rim: c3(0xffffff, 0.2),
    fog: c3(0xb8a0e0, 0.7), fogParams: [0.015, 1.2, 0.3], skyTop: c3(0x5a4ab0), skyHorizon: c3(0xf0b0c8, 0.9),
    moonDir: [-0.3, 0.35, -1], moonSize: 0.12, moon: c3(0xfff4e0, 1.3), stars: 0.5, clouds: 1, exposure: 0.95,
  },
  fajar: {
    sunDir: [-0.5, 0.42, -0.6], sun: c3(0xffd09a, 1.2), ambSky: c3(0x9cc0ff, 0.5), ambGround: c3(0xb08060, 0.55), rim: c3(0xffd8a0, 0.7),
    fog: c3(0xffc8a0, 0.75), fogParams: [0.011, 1.5, 0.1], skyTop: c3(0x4a90e0, 0.9), skyHorizon: c3(0xffd0a0, 1),
    moonDir: [-0.3, 0.16, -1], moonSize: 0.1, moon: c3(0xfff0b0, 1.8), stars: 0, clouds: 0.7, exposure: 0.95,
  },
};

interface Ctx {
  /** Dekorasi yang menjatuhkan bayangan. */
  p: Pen;
  /** Lantai, plafon, benda jauh: tanpa bayangan. */
  n: Pen;
  path: RailPath;
  rnd: () => number;
  sign: SignSheet;
  lights: PointLight[];
  dyn: ((p: Pen, t: number) => void)[];
  taken: { x: number; z: number; r: number }[];
}

const pick = <T>(c: Ctx, a: readonly T[]): T => a[Math.floor(c.rnd() * a.length)];

/** Titik dunia dari matriks pena saat ini. */
const spot = (p: Pen, x: number, y: number, z: number): Vec3 => {
  const m = p.m;
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
};

/**
 * Tebarkan dekorasi di kiri-kanan rel. Pena sudah berada di posisinya dan
 * sumbu +Z menghadap ke jalan. Slot yang menabrak jalan atau benda lain dilewati.
 */
function row(c: Ctx, o: { step: number; off: number; r: number; jitter?: number; chance?: number; caps?: boolean; start?: number; /** Geser lingkaran tabrakan ke belakang, untuk bangunan dalam. */ deep?: number }, f: (side: number, i: number) => void) {
  let i = 0;
  const place = (x: number, z: number, fx: number, fz: number, side: number) => {
    i++;
    if (o.chance !== undefined && c.rnd() > o.chance) return;
    const j = o.jitter ?? 0;
    x += (c.rnd() - 0.5) * j;
    z += (c.rnd() - 0.5) * j;
    if (c.path.inside(x, z, o.off - c.path.half - 0.3 - j / 2)) return;
    if (o.r > 0) {
      const cx = x - fx * (o.deep ?? 0), cz = z - fz * (o.deep ?? 0);
      if (c.taken.some((t) => Math.hypot(t.x - cx, t.z - cz) < t.r + o.r)) return;
      c.taken.push({ x: cx, z: cz, r: o.r });
    }
    for (const p of [c.p, c.n]) p.reset().move(x, 0, z).ry(Math.atan2(fx, fz));
    f(side, i);
  };
  const { segs } = c.path;
  segs.forEach((g, gi) => {
    for (let s = -o.off + (o.start ?? 0); s <= g.len + o.off; s += o.step)
      for (const side of [-1, 1]) {
        const rx = -g.dz * side, rz = g.dx * side;
        place(g.x + g.dx * s + rx * o.off, g.z + g.dz * s + rz * o.off, -rx, -rz, side);
      }
    if (o.caps === false) return;
    for (const [on, k, d] of [[gi === 0, 0, -1], [gi === segs.length - 1, g.len, 1]] as const) {
      if (!on) continue;
      for (let l = -o.off; l <= o.off; l += o.step)
        place(g.x + g.dx * (k + d * (o.off + 0.31)) - g.dz * l, g.z + g.dz * (k + d * (o.off + 0.31)) + g.dx * l, -g.dx * d, -g.dz * d, d);
    }
  });
}

function ground(c: Ctx, color: number, pat: number, road: number, roadPat: number, roadHalf: number) {
  const n = c.n.reset();
  const xs = c.path.segs.flatMap((g) => [g.x, g.x + g.dx * g.len]), zs = c.path.segs.flatMap((g) => [g.z, g.z + g.dz * g.len]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2;
  n.part('plane', color, mx, -0.02, mz, 420, 1, 420, { pat, line: 0 });
  c.path.segs.forEach((g, i) => {
    n.reset().move(g.x + (g.dx * g.len) / 2, 0, g.z + (g.dz * g.len) / 2).ry(Math.atan2(g.dx, g.dz));
    n.part('box', road, 0, -0.045 + i * 0.002, 0, roadHalf * 2, 0.1, g.len + roadHalf * 2, { pat: roadPat, line: 0 });
  });
}

const ceilingOf = (c: Ctx, h: number, color: number) => {
  for (const g of c.path.segs) c.n.reset().move(g.x + (g.dx * g.len) / 2, h, g.z + (g.dz * g.len) / 2).ry(Math.atan2(g.dx, g.dz)).part('box', color, 0, 0.1, 0, 26, 0.2, g.len + 26, { pat: PAT.soil, line: 0 });
};
/** Tumpukan balok seperti bukit bertingkat. */
function mound(c: Ctx, colors: readonly number[], w: number, h: number) {
  let y = 0;
  for (let i = 0; i < 3; i++) {
    const s = w * (1 - i * 0.27), k = h * (0.3 + c.rnd() * 0.25);
    c.p.part('box', colors[i % colors.length], (c.rnd() - 0.5) * w * 0.15, y + k / 2, (c.rnd() - 0.5) * w * 0.15, s, k, s, { pat: PAT.soil });
    y += k;
  }
}
/** Medan kubus bertingkat yang makin tinggi menjauhi jalan. */
function terrain(c: Ctx, top: readonly number[], soil: number, rise: number) {
  for (const [k, off] of [11, 14, 17, 20].entries())
    row(c, { step: 3, off, r: 0 }, () => {
      const h = 0.5 + Math.floor(c.rnd() * 3 + k * rise);
      c.n.part('box', soil, 0, h / 2 - 0.2, 0, 3.04, h, 3.04, { pat: PAT.soil, line: 0.4 }).part('box', pick(c, top), 0, h, 0, 3.06, 0.45, 3.06, { line: 0.6 });
    });
}
/** Awan balok yang hanyut pelan. */
function clouds(c: Ctx, color: number) {
  const list = Array.from({ length: 16 }, () => { const a = c.path.at(c.rnd() * c.path.length); return { x: a.x + (c.rnd() - 0.5) * 110, y: 19 + c.rnd() * 9, z: a.z + (c.rnd() - 0.5) * 90, w: 5 + c.rnd() * 7 }; });
  c.dyn.push((p, t) => { for (const q of list) { const x = q.x + ((t * 0.6 + q.w * 9) % 60) - 30; p.reset().move(x, q.y, q.z).part('box', color, 0, 0, 0, q.w, 1.3, q.w * 0.6, { line: 0, glow: 0.35 }).part('box', color, q.w * 0.15, 1, 0, q.w * 0.55, 1.2, q.w * 0.4, { line: 0, glow: 0.35 }); } });
}
function lantern(c: Ctx, color: number, power: number, post: number) {
  c.p.part('box', post, 0, 1.1, 0, 0.2, 2.2, 0.2).part('box', post, 0, 2.2, 0.25, 0.16, 0.16, 0.7);
  c.n.part('rbox', color, 0, 1.85, 0.5, 0.4, 0.5, 0.4, { glow: 3, line: 0.5 });
  c.lights.push({ pos: spot(c.p, 0, 1.9, 0.9), color: c3(color, power), radius: 10 });
}
function gate(c: Ctx, s: number, text: string, sub: string, pillar: number, sign: { bg: string; fg: string }) {
  const a = c.path.at(s), w = c.path.half + 0.4;
  const p = c.p.reset().move(a.x, 0, a.z).ry(Math.atan2(-a.dx, -a.dz));
  for (const x of [-w, w]) p.part('box', pillar, x, 1.7, 0, 0.9, 3.4, 0.9, { pat: PAT.brick }).turned('rbox', pillar, x, 3.7, 0, 0, 0.78, 0, 0.8, 0.8, 0.8);
  p.part('box', pillar, 0, 3.75, 0, w * 2, 0.8, 0.3);
  c.sign.put(p, 0, 3.75, 0.17, 3.4, text, { ...sign, sub }, 1);
}

// ---------------------------------------------------------------- Stage 1: Kebun Kabut

function kebun(c: Ctx) {
  ground(c, 0x86a85a, PAT.soil, 0xa88458, PAT.soil, 3.6);
  row(c, { step: 9, off: 8, r: 2.2, jitter: 2 }, () => {
    // Pohon payung bertajuk mangkuk
    const p = c.p, h = 2.6 + c.rnd() * 1.6, leaf = pick(c, [0xe89a4a, 0xd8c04a, 0x5fae6a, 0xe07a6a]);
    p.part('cyl8', 0xf0e0c0, 0, h / 2, 0, 0.45, h, 0.45, { taper: 0.4 });
    for (let i = 0; i < 3; i++) p.part('hemi', leaf, 0, h - 0.1 + i * 0.7, 0, 4 - i * 1.1, 1.3, 4 - i * 1.1);
  });
  row(c, { step: 3, off: 5.2, r: 0.7, jitter: 0.8, chance: 0.8, caps: false }, (_, i) => {
    const p = c.p;
    if (i % 3 === 0) {
      p.part('rbox', 0x9a6a3e, 0, 0.18, 0, 1.4, 0.36, 0.9, { pat: PAT.wood });
      for (const x of [-0.4, 0, 0.4]) p.part('cone', 0x5fae4a, x, 0.6, 0, 0.3, 0.6, 0.3).part('ball', pick(c, [0xff6a5a, 0xffc93c, 0xb06ae0]), x, 0.92, 0, 0.3, 0.26, 0.3);
    } else for (let k = 0; k < 4; k++) p.turned('cone', 0x6ab85a, (c.rnd() - 0.5) * 0.8, 0.3, (c.rnd() - 0.5) * 0.6, 0, 0, (c.rnd() - 0.5) * 0.7, 0.14, 0.7, 0.14);
  });
  row(c, { step: 14, off: 4.7, r: 0.4, start: 5, caps: false }, () => lantern(c, 0xffd070, 1.2, 0x8a5a34));
  terrain(c, [0x5fa88a, 0x74b88a, 0x8ac48a], 0x7a5068, 1);
  clouds(c, 0xfff4e0);
  gate(c, 21, 'KEBUN KABUT', 'JALAN PELAN, HITUNG TEPAT', 0xb08a68, { bg: '#4a6a3a', fg: '#fff3d0' });
}

// ---------------------------------------------------------------- Stage 2: Gua Kristal

const GUA_CEILING = 5.4;

function gua(c: Ctx) {
  ground(c, 0x2a2848, PAT.soil, 0x4a4a78, PAT.tile, 4.2);
  ceilingOf(c, GUA_CEILING, 0x2a2848);
  row(c, { step: 3, off: 6.4, r: 0 }, () => {
    const h = GUA_CEILING * (0.55 + c.rnd() * 0.45);
    c.p.turned('box', pick(c, [0x4a4870, 0x3e3c64, 0x565080]), 0, h / 2, -0.9, 0, (c.rnd() - 0.5) * 0.5, 0, 3.3, h, 2.4, { pat: PAT.soil });
    c.n.part('box', 0x34325a, 0, GUA_CEILING / 2, -2.4, 3.3, GUA_CEILING, 0.4, { line: 0 });
    c.p.turned('cone', 0x4a4870, (c.rnd() - 0.5) * 2, GUA_CEILING - 0.5, 0.6 + c.rnd(), 3.14, 0, 0, 0.6, 1.1, 0.6);
  });
  row(c, { step: 5, off: 4.9, r: 0.8, jitter: 0.5, chance: 0.85, start: 2 }, (_, i) => {
    const col = [0x5ad8f0, 0xc07aff, 0xff8ac8][i % 3];
    for (let k = 0; k < 4; k++) {
      const h = 0.7 + c.rnd() * 1.3, x = (c.rnd() - 0.5) * 1.1, a = -x * 0.5;
      c.p.push().move(x, 0, (c.rnd() - 0.5) * 0.6).rz(a).part('cyl8', col, 0, h / 2, 0, h * 0.26, h, h * 0.26, { glow: 0.7 }).part('cone', col, 0, h * 1.12, 0, h * 0.26, h * 0.25, h * 0.26, { glow: 0.7 }).pop();
    }
    c.lights.push({ pos: spot(c.p, 0, 1.4, 1), color: c3(col, 4), radius: 9 });
  });
  gate(c, 20, 'GUA KRISTAL', 'AWAS GEMA', 0x565080, { bg: '#2a1f5a', fg: '#a0f0ff' });
}

// ---------------------------------------------------------------- Stage 3: Kawah Bara

function kawah(c: Ctx) {
  ground(c, 0xff6a1f, PAT.liquid, 0x5a4448, PAT.brick, 5.4);
  // Kolam bara di luar jalan ikut berpendar
  const g0 = c.path.segs[1];
  c.n.reset().move(g0.x, 0, g0.z).part('plane', 0xff6a1f, 0, -0.012, 0, 400, 1, 400, { pat: PAT.liquid, glow: 0.7, line: 0 });
  row(c, { step: 2.2, off: 5.7, r: 0, caps: false }, () => c.p.part('rbox', 0x7a5a58, 0, 0.12, 0, 1.9, 0.34, 0.5));
  row(c, { step: 8, off: 10, r: 2.6, jitter: 2 }, (_, i) => {
    if (i % 3 === 0) {
      // Cerobong tua
      c.p.part('cyl', 0x6a4a48, 0, 2.6, 0, 2.6, 5.2, 2.6, { taper: -0.35, pat: PAT.brick }).part('cyl', 0x9a6a50, 0, 5.2, 0, 2.2, 0.4, 2.2);
      c.n.part('cyl', 0xffa040, 0, 5.42, 0, 1.6, 0.05, 1.6, { glow: 2.5, line: 0 });
    } else mound(c, [0x4a383e, 0x5e464a, 0x3a2c34], 4.4, 4);
  });
  row(c, { step: 10, off: 6.5, r: 0.5, start: 4 }, () => {
    c.p.part('cyl8', 0x4a383e, 0, 0.5, 0, 0.5, 1, 0.5, { taper: 0.5 });
    for (const x of [-0.12, 0.12, 0]) c.n.part('cone', x ? 0xff8a2a : 0xffd23a, x, 1.3, 0, 0.36, 0.8, 0.36, { glow: 3, line: 0 });
    c.lights.push({ pos: spot(c.p, 0, 1.8, 0.7), color: c3(0xff8a40, 5), radius: 11 });
  });
  terrain(c, [0x5a3a44, 0x6a4048], 0x3a2830, 2.4);
  gate(c, 22, 'KAWAH BARA', 'JANGAN SENTUH APA PUN', 0x7a5a58, { bg: '#7a2410', fg: '#ffe0a0' });
}

// ---------------------------------------------------------------- Stage 4: Kutub Kulkas

function kutub(c: Ctx) {
  ground(c, 0xb8d4e4, PAT.soil, 0x8ab4cc, PAT.tile, 5.2);
  terrain(c, [0xe8f4fa, 0xd4eaf6], 0x7aa8c8, 1.6);
  // Isi kulkas sebesar rumah
  row(c, { step: 7.5, off: 8.2, r: 2.4, jitter: 1.4 }, (_, i) => {
    const p = c.p;
    p.ry((c.rnd() - 0.5) * 0.5);
    if (i % 4 === 0) {
      p.part('box', 0xf4f8fa, 0, 2.2, 0, 2.4, 4.4, 2.4).part('box', 0x4a9ad8, 0, 1.6, 0, 2.44, 1.2, 2.44, { line: 0 }).turned('box', 0xf4f8fa, 0, 4.7, 0, 0.6, 0, 0, 2.4, 1.6, 0.3);
      c.sign.put(p, 0, 2.9, 1.24, 2.1, 'SUSU', { bg: '#f4f8fa', fg: '#2a5a9a', border: '#4a9ad8' });
    } else if (i % 4 === 1) {
      p.part('box', 0x2a5a9a, 0, 1, 0, 3.4, 2, 3).part('box', 0x3a70b8, 0, 2.1, 0, 3.6, 0.4, 3.2);
      c.sign.put(p, 0, 1, 1.53, 2.8, 'BISKUIT', { bg: '#2a5a9a', fg: '#ffe08a', sub: 'BUKAN BENANG JAHIT' });
    } else if (i % 4 === 2) {
      p.part('box', 0xff9ab0, 0, 0.9, 0, 2.8, 1.8, 2.2).part('box', 0xfff0d8, 0, 1.95, 0, 3, 0.35, 2.4);
      c.sign.put(p, 0, 0.9, 1.13, 2.4, 'ES KRIM', { bg: '#ff9ab0', fg: '#7a2040', sub: 'SUNGGUH, BUKAN IKAN' });
    } else for (let k = 0; k < 3; k++) p.part('box', 0xff8a3a, (k - 1) * 0.9, 2.1, 0, 0.8, 1.1, 0.8).part('box', 0xf47a2a, (k - 1) * 0.9, 1.1, 0, 0.56, 1, 0.56).part('box', 0xe86a1a, (k - 1) * 0.9, 0.3, 0, 0.3, 0.7, 0.3).part('box', 0x5ab85a, (k - 1) * 0.9, 2.9, 0, 0.4, 0.7, 0.4);
  });
  row(c, { step: 4, off: 6, r: 0.6, jitter: 0.7, chance: 0.7, caps: false }, () => { const s = 0.5 + c.rnd() * 0.7; c.p.ry(c.rnd()).part('box', 0xa8e0f8, 0, s / 2, 0, s, s, s, { glow: 0.25 }); });
  row(c, { step: 13, off: 6.4, r: 0.4, start: 5 }, () => lantern(c, 0xffd890, 0.7, 0x6a8aa0));
  gate(c, 21, 'KUTUB KULKAS', 'TUTUP PINTUNYA RAPAT-RAPAT', 0xc8dce8, { bg: '#2a5a8a', fg: '#ffffff' });
}

// ---------------------------------------------------------------- Stage 5: Pulau Langit

function langit(c: Ctx) {
  ground(c, 0xc8b8e8, PAT.soil, 0xc8a898, PAT.tile, 5);
  row(c, { step: 2.4, off: 5.4, r: 0, caps: false }, () => c.p.part('rbox', 0xffffff, 0, 0.25, 0, 0.3, 0.7, 0.3).part('box', 0xd8a0c8, 0, 0.55, 0, 2.4, 0.12, 0.14));
  row(c, { step: 6, off: 9, r: 2, jitter: 3 }, (_, i) => {
    if (i % 2) {
      // Menara buku
      let y = 0;
      for (let k = 0; k < 6; k++) {
        const h = 0.45 + c.rnd() * 0.3;
        c.p.turned('box', pick(c, [0xe86a6a, 0x5aa8d8, 0xf0b84a, 0x6ac08a, 0x9a7ad8]), 0, y + h / 2, 0, 0, (c.rnd() - 0.5) * 0.7, 0, 2.4, h, 1.7).part('box', 0xfff8e8, 0, y + h / 2, 0.5, 1.6, h * 0.7, 0.9, { line: 0 });
        y += h;
      }
    } else for (const [x, y, s] of [[0, 0.7, 2.6], [-1.2, 0.5, 1.7], [1.2, 0.5, 1.9], [0.3, 1.5, 1.6]]) c.p.part('sphere', 0xffffff, x, y, 0, s, s * 0.7, s, { line: 0.4 });
  });
  row(c, { step: 13, off: 6.2, r: 0.4, start: 6 }, () => lantern(c, 0xffb0e0, 3, 0xb090d8));
  // Balok angka yang melayang di langit
  const cubes = Array.from({ length: 26 }, () => { const a = c.path.at(c.rnd() * c.path.length), s = c.rnd() < 0.5 ? -1 : 1, o = 9 + c.rnd() * 14; return { x: a.x - a.dz * s * o, y: 4 + c.rnd() * 7, z: a.z + a.dx * s * o, k: 0.8 + c.rnd() * 1.5, col: pick(c, [0xff8a8a, 0xffd06a, 0x7ae0b0, 0x7ac8ff, 0xd0a0ff]), f: c.rnd() * TAU }; });
  c.dyn.push((p, t) => { for (const q of cubes) p.reset().move(q.x, q.y + Math.sin(t * 0.7 + q.f) * 0.5, q.z).ry(t * 0.2 + q.f).rx(q.f).part('rbox', q.col, 0, 0, 0, q.k, q.k, q.k, { glow: 0.2 }); });
  clouds(c, 0xffffff);
  gate(c, 21, 'PULAU LANGIT', 'RUMAH SEMUA ANGKA', 0xc8a8e0, { bg: '#5a3aa0', fg: '#fff0ff' });
}

// ----------------------------------------------------------------

const BUILD: Record<Env, (c: Ctx) => void> = { kebun, gua, kawah, kutub, langit, fajar: kebun };

export function buildWorld(r: Renderer, stage: StageDef, env: Env = stage.env): World {
  r.beginStatic();
  const sign = new SignSheet(r);
  const c: Ctx = {
    p: r.penStatic, n: r.penStaticNoShadow, path: new RailPath(stage.points, stage.half), rnd: seeded(stage.points[2][0] + 77), sign, lights: [], dyn: [], taken: [],
  };
  BUILD[env](c);
  r.endStatic();
  sign.upload();

  let acc = 0;
  return {
    path: c.path,
    atmos: ATMOS[env],
    lights: c.lights,
    ceiling: env === 'gua' ? GUA_CEILING - 0.3 : 8,
    draw: (p, t) => {
      for (const d of c.dyn) d(p, t);
    },
    ambience(fx, eye, dt, t) {
      acc += dt * 14;
      const around = (h: number): Vec3 => [eye[0] + (Math.random() - 0.5) * 26, h, eye[2] + (Math.random() - 0.5) * 26];
      for (; acc > 1; acc--) {
        const [x, y, z] = around(0.4 + Math.random() * 2.6);
        if (env === 'kebun') fx.emit(x, y, z, { cell: CELL.glow, color: rgb(0xfff0a0), size: [0.07, 0.14], speed: [0.1, 0.4], life: [1.5, 3], add: 1 });
        else if (env === 'gua') fx.emit(x, y, z, { cell: CELL.star, color: [rgb(0x6ae0ff), rgb(0xd08aff)], size: [0.04, 0.09], speed: [0, 0.2], life: [0.6, 1.4], add: 1 });
        else if (env === 'kawah') fx.emit(x, 0.2, z, { cell: CELL.glow, color: rgb(0xff8a3a), size: [0.05, 0.12], dir: [0, 1, 0], spread: 0.3, speed: [0.5, 1.3], life: [2, 4], add: 1 });
        else if (env === 'kutub') fx.emit(x, 6, z, { cell: CELL.paper, color: rgb(0xffffff), size: [0.05, 0.1], grow: 1, dir: [0.2, -1, 0], spread: 0.3, speed: [0.6, 1.2], life: [4, 6] });
        else fx.emit(x, 6, z, { cell: CELL.paper, color: [rgb(0xffffff), rgb(0xffc0b0), rgb(0xa0e0ff)], size: [0.07, 0.13], grow: 1, dir: [Math.sin(t) * 0.3, -1, 0], spread: 0.4, speed: [0.5, 1], life: [4, 6], spin: 4 });
      }
    },
    dispose() {
      sign.dispose();
    },
  };
}
