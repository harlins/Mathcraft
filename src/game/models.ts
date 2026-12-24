import type { Pen } from '../engine/pen';
import { PAT } from '../engine/pen';

/** Semua makhluk disusun dari bentuk dasar. Menghadap +Z, kaki di y = 0. */
export type Body = 'gumpal' | 'kecambah' | 'krikil' | 'kelap' | 'arang' | 'uap' | 'kertas' | 'detik' | 'gigil' | 'sisa' | 'akar' | 'geode' | 'tungku' | 'kulkas' | 'nol';

export interface Look {
  body: Body;
  main: number;
  accent: number;
  /** Tinggi puncak kepala sebelum dikali height. */
  top: number;
  height: number;
}

export type Throw = 'biji' | 'kristal' | 'bara' | 'es' | 'angka';

export interface Pose {
  t: number;
  walk: number;
  stride: number;
  lean: number;
  /** 1 tepat saat tertembak, meluruh ke 0. */
  stagger: number;
  side: number;
  /** 0 terkulai, 1 terjulur ke depan, 2 diangkat ke atas. */
  arms: number;
  jaw: number;
  squash: number;
  /** 0..1 roboh ke belakang. */
  fall: number;
  hold: 'none' | Throw;
}

export const restPose = (): Pose => ({ t: 0, walk: 0, stride: 0, lean: 0.2, stagger: 0, side: 1, arms: 0.5, jaw: 0.2, squash: 0, fall: 0, hold: 'none' });

const DARK = 0x1a1420, WHITE = 0xfdfbe8;

/** Putih gading: putih murni memicu bloom, dan pupilnya jadi pucat. */
const EYE_WHITE = 0xb8b4a6;
function eyes(p: Pen, y: number, z: number, gap: number, r: number, t: number, iris = DARK) {
  const open = Math.sin(t * 1.7) > 0.985 ? 0.15 : 1;
  for (const s of [-1, 1]) {
    p.part('sphere', EYE_WHITE, s * gap, y, z, r * 2, r * 2 * open, r * 1.2);
    p.part('ball', iris, s * gap + Math.sin(t * 0.9) * r * 0.2, y, z + r * 0.52, r * 1.15, r * 1.25 * open, r * 0.4, { line: 0 });
  }
}
const mouth = (p: Pen, y: number, z: number, w: number, jaw: number, color = 0x4a1626, glow = 0) => p.part('sphere', color, 0, y, z, w, 0.05 + jaw * w * 0.45, 0.08, { line: 0.5, glow });

function feet(p: Pen, o: Pose, color: number, gap: number, len: number, r: number) {
  for (const s of [-1, 1]) {
    p.push().move(s * gap, len, 0).rx(Math.sin(o.walk + (s > 0 ? Math.PI : 0)) * 0.55 * o.stride);
    p.part('cyl8', color, 0, -len / 2, 0, r, len, r).part('rbox', color, 0, -len + 0.05, 0.05, r * 1.9, 0.1, r * 2.6);
    p.pop();
  }
}

/** Sepasang tangan. f menggambar satu tangan ke bawah dari bahu. */
function arms(p: Pen, o: Pose, x: number, y: number, f: () => void) {
  for (const s of [-1, 1]) {
    p.push().move(s * x, y, 0).rx(-(o.arms <= 1 ? o.arms * 1.4 : 1.4 + (o.arms - 1) * 1.3) + Math.sin(o.t * 2 + s) * 0.08 + o.stagger * 0.8).rz(s * (0.25 + o.stagger));
    f();
    if (s < 0 && o.hold !== 'none') p.at(0, -0.6, 0.1, () => drawThrow(p, o.hold as Throw));
    p.pop();
  }
}

const crystal = (p: Pen, c: number, x: number, y: number, z: number, h: number, rx = 0, rz = 0, glow = 0.5) =>
  p.push().move(x, y, z).rx(rx).rz(rz).part('cyl8', c, 0, h * 0.35, 0, h * 0.34, h * 0.7, h * 0.34, { glow }).part('cone', c, 0, h * 0.85, 0, h * 0.34, h * 0.32, h * 0.34, { glow }).pop();

const DRAW: Record<Body, (p: Pen, l: Look, o: Pose) => void> = {
  // Gundukan lumpur dengan ranting dan sehelai daun
  gumpal(p, l, o) {
    const w = Math.sin(o.t * 4) * 0.05;
    p.part('sphere', l.main, 0, 0.28, 0, 1.15 + w, 0.7, 1.05 + w).part('sphere', l.main, 0.03, 0.68, 0, 0.86 - w, 0.7, 0.78).part('sphere', l.main, -0.04, 1.05, 0, 0.56, 0.5, 0.52);
    for (const [x, y] of [[-0.35, 0.3], [0.38, 0.42], [0.1, 0.18]]) p.part('ball', 0xa58a68, x, y, 0.43, 0.16, 0.12, 0.08, { line: 0.4 });
    eyes(p, 0.82, 0.34, 0.17, 0.12, o.t);
    mouth(p, 0.55, 0.42, 0.34, o.jaw);
    arms(p, o, 0.42, 0.75, () => p.rod(0x6a4a34, [0, 0, 0], [0, -0.45, 0], 0.045).rod(0x6a4a34, [0, -0.4, 0], [0.12, -0.6, 0], 0.03).rod(0x6a4a34, [0, -0.4, 0], [-0.1, -0.6, 0], 0.03));
    p.rod(0x5a8a3a, [0, 1.25, 0], [0.06, 1.45, 0], 0.02).turned('ball', l.accent, 0.16, 1.5, 0, 0, 0, 0.5, 0.34, 0.08, 0.2);
  },
  // Biji kacang dengan dua daun besar dan kaki akar
  kecambah(p, l, o) {
    for (const s of [-1, 0, 1]) p.rod(0xe8dcb4, [s * 0.1, 0.35, 0], [s * 0.24, 0, 0.1 - Math.abs(s) * 0.1], 0.04);
    p.part('sphere', l.accent, 0, 0.72, 0, 0.8, 0.95, 0.7).part('hemi', 0x8a5a34, 0, 0.9, 0, 0.84, 0.7, 0.74);
    eyes(p, 0.72, 0.31, 0.16, 0.12, o.t);
    mouth(p, 0.47, 0.32, 0.22, o.jaw);
    p.rod(l.main, [0, 1.2, 0], [0, 1.45, 0], 0.05);
    for (const s of [-1, 1]) p.turned('ball', l.main, s * 0.34, 1.52 + Math.sin(o.t * 5) * 0.05, 0, 0, 0, s * (0.35 + Math.sin(o.t * 5) * 0.2 + o.arms * 0.25), 0.72, 0.1, 0.4);
  },
  // Tumpukan batu yang disatukan kristal
  krikil(p, l, o) {
    feet(p, o, 0x5c6470, 0.24, 0.35, 0.2);
    p.part('rbox', l.main, 0, 0.68, 0, 0.95, 0.62, 0.7).turned('rbox', 0x8a94a4, -0.1, 1.05, 0, 0, 0.4, 0.1, 0.7, 0.4, 0.62).part('rbox', l.main, 0.03, 1.38, 0.03, 0.6, 0.42, 0.54);
    eyes(p, 1.4, 0.29, 0.14, 0.09, o.t);
    p.part('box', 0x2a2f3a, 0, 1.23, 0.3, 0.26, 0.03 + o.jaw * 0.08, 0.03, { line: 0 });
    crystal(p, l.accent, 0.3, 1.0, -0.2, 0.5, -0.5, -0.6);
    crystal(p, l.accent, -0.25, 1.05, -0.25, 0.6, -0.6, 0.5);
    arms(p, o, 0.55, 1.0, () => p.part('rbox', 0x8a94a4, 0, -0.18, 0, 0.24, 0.32, 0.24).part('rbox', l.main, 0, -0.5, 0, 0.34, 0.32, 0.34));
  },
  // Ngengat kristal yang melayang
  kelap(p, l, o) {
    p.move(0, 0.55 + Math.sin(o.t * 3) * 0.12, 0);
    p.part('cone', l.main, 0, 0.22, 0, 0.36, -0.5, 0.36, { glow: 0.4 }).part('sphere', l.main, 0, 0.6, 0, 0.5, 0.5, 0.46);
    eyes(p, 0.62, 0.2, 0.12, 0.11, o.t, 0x3a1a6a);
    mouth(p, 0.45, 0.22, 0.12, o.jaw);
    const flap = Math.sin(o.t * 16) * 0.5;
    for (const s of [-1, 1]) {
      p.push().move(s * 0.2, 0.6, -0.05).ry(s * flap).rz(s * -0.3);
      p.turned('cone', l.accent, s * 0.38, 0.12, 0, 0, 0, s * 1.57, 0.6, 0.75, 0.05, { glow: 0.7 }).turned('cone', 0xffa0e0, s * 0.28, -0.22, 0, 0, 0, s * 1.9, 0.36, 0.5, 0.05, { glow: 0.6 });
      p.pop().rod(l.main, [s * 0.08, 0.82, 0.05], [s * 0.2, 1.08, 0.1], 0.015).part('ball', 0xfff0a0, s * 0.2, 1.1, 0.1, 0.09, 0.09, 0.09, { glow: 2 });
    }
  },
  // Bongkah arang dengan retakan membara
  arang(p, l, o) {
    feet(p, o, 0x3a2c2c, 0.2, 0.4, 0.09);
    p.turned('rbox', l.main, 0, 0.88, 0, 0, 0.15, 0.06, 0.86, 0.95, 0.66);
    const g = 1.4 + Math.sin(o.t * 5) * 0.5;
    for (const [x, y, a] of [[-0.24, 1.15, 0.5], [0.25, 0.7, -0.7], [-0.18, 0.58, 1.1], [0.28, 1.2, 0.9]]) p.turned('box', l.accent, x, y, 0.34, 0, 0.15, a, 0.05, 0.28, 0.03, { glow: g, line: 0 });
    eyes(p, 0.98, 0.35, 0.18, 0.12, o.t, 0xb02a10);
    mouth(p, 0.7, 0.37, 0.28, o.jaw, 0xff7a1f, 1.5);
    for (const s of [-1, 0, 1]) p.part('cone', s ? 0xff8a2a : 0xffd23a, s * 0.17, 1.52 + Math.sin(o.t * 9 + s) * 0.04, 0, 0.2, 0.42 - Math.abs(s) * 0.12, 0.2, { glow: 1.6, line: 0 });
    arms(p, o, 0.46, 1.0, () => p.limb(0x3a2c2c, 0.42, 0.05).part('ball', l.accent, 0, -0.48, 0, 0.17, 0.17, 0.17, { glow: 0.8 }));
  },
  // Ceret yang berjalan, tutupnya terangkat uap
  uap(p, l, o) {
    feet(p, o, 0x5a4a44, 0.2, 0.32, 0.1);
    p.part('sphere', l.main, 0, 0.75, 0, 1.05, 0.95, 0.95).part('cyl', l.accent, 0, 0.36, 0, 0.7, 0.12, 0.66);
    p.part('torus', l.accent, 0, 1.12, 0, 0.62, 0.6, 0.6);
    const lid = 0.05 + o.jaw * 0.15 + Math.abs(Math.sin(o.t * 12)) * 0.04;
    p.at(0, 1.14 + lid, 0, () => p.rz(Math.sin(o.t * 12) * 0.08).part('hemi', l.main, 0, 0, 0, 0.6, 0.36, 0.56).part('ball', l.accent, 0, 0.24, 0, 0.14, 0.14, 0.14));
    p.rod(l.main, [0.44, 0.7, 0], [0.82, 1.08, 0], 0.08).part('cyl8', l.accent, 0.84, 1.1, 0, 0.22, 0.08, 0.22);
    p.turned('ring', l.accent, -0.56, 0.8, 0, 1.57, 0, 0, 0.6, 1.6, 0.6);
    eyes(p, 0.86, 0.42, 0.18, 0.13, o.t);
    mouth(p, 0.58, 0.45, 0.24, o.jaw);
    for (let i = 0; i < 3; i++) {
      const u = (o.t * 0.8 + i / 3) % 1;
      p.part('ball', 0xffffff, 0.86 + u * 0.15, 1.2 + u * 0.6, 0, 0.1 + u * 0.2, 0.1 + u * 0.18, 0.1 + u * 0.2, { line: 0, glow: 0.4 });
    }
  },
  // Burung kertas lipat yang mengepak
  kertas(p, l, o) {
    p.move(0, 0.65 + Math.sin(o.t * 2.6) * 0.14, 0);
    p.turned('cone', l.main, 0, 0.3, 0, 0.15, 0.78, 3.14, 0.6, 0.6, 0.6).turned('cone', l.main, 0, 0.62, 0.3, 0.7, 0, 0, 0.2, 0.75, 0.14).turned('cone', l.accent, 0, 0.88, 0.62, 2.0, 0, 0, 0.18, 0.36, 0.14);
    p.turned('cone', l.main, 0, 0.45, -0.42, -0.9, 0, 0, 0.3, 0.7, 0.08);
    eyes(p, 0.86, 0.5, 0.09, 0.075, o.t);
    const flap = Math.sin(o.t * 7) * 0.5;
    for (const s of [-1, 1]) p.push().move(s * 0.1, 0.5, 0).rz(s * (0.5 + flap)).turned('cone', s > 0 ? l.accent : l.main, s * 0.42, 0, 0, 0, 0, s * -1.57, 0.55, 0.9, 0.06).pop();
  },
  // Jam weker yang selalu terburu-buru
  detik(p, l, o) {
    feet(p, o, 0x4a5270, 0.2, 0.3, 0.09);
    const ring = Math.sin(o.t * 30) * 0.05 * o.jaw;
    p.rz(ring);
    p.turned('cyl', l.main, 0, 0.78, 0, 1.57, 0, 0, 1, 0.42, 1).turned('cyl', 0xfff6e0, 0, 0.78, 0.2, 1.57, 0, 0, 0.82, 0.06, 0.82, { glow: 0.2 });
    for (let i = 0; i < 12; i++) p.part('box', DARK, Math.sin(i * 0.5236) * 0.35, 0.78 + Math.cos(i * 0.5236) * 0.35, 0.24, 0.035, 0.035, 0.02, { line: 0 });
    for (const [a, h] of [[o.t * 2, 0.26], [o.t * 0.3, 0.18]]) p.turned('box', 0xd23b3b, Math.sin(a) * h * 0.5, 0.62 + Math.cos(a) * h * 0.5, 0.25, 0, 0, -a, 0.035, h, 0.02, { line: 0 });
    eyes(p, 0.92, 0.24, 0.15, 0.1, o.t);
    for (const s of [-1, 1]) p.turned('hemi', l.accent, s * 0.3, 1.24, 0, 0, 0, s * -0.5, 0.38, 0.34, 0.38);
    p.part('ball', 0x4a5270, Math.sin(o.t * 30) * 0.1 * o.jaw, 1.42, 0, 0.12, 0.16, 0.12);
    arms(p, o, 0.5, 0.8, () => p.limb(0x4a5270, 0.36, 0.04).part('ball', WHITE, 0, -0.42, 0, 0.17, 0.17, 0.17));
  },
  // Es batu yang kedinginan sendiri, pakai syal
  gigil(p, l, o) {
    p.move(Math.sin(o.t * 34) * 0.02, 0, 0);
    feet(p, o, 0x5a7a9a, 0.2, 0.28, 0.1);
    p.part('box', l.main, 0, 0.8, 0, 0.95, 1, 0.85, { glow: 0.12 }).part('box', 0xffffff, -0.3, 1.08, 0.43, 0.18, 0.26, 0.02, { line: 0, glow: 0.4 });
    p.part('box', l.accent, 0, 0.5, 0, 1.05, 0.2, 0.95, { pat: PAT.stripes }).part('box', l.accent, 0.3, 0.26, 0.5, 0.2, 0.42, 0.08);
    eyes(p, 0.98, 0.42, 0.19, 0.11, o.t);
    mouth(p, 0.74, 0.44, 0.26, o.jaw);
    for (const s of [-1, 0, 1]) p.part('cone', 0xffffff, s * 0.26, 1.4, 0, 0.2, 0.24, 0.2);
    arms(p, o, 0.52, 0.85, () => p.part('box', 0x5a7a9a, 0, -0.2, 0, 0.12, 0.4, 0.12).part('box', l.accent, 0, -0.45, 0, 0.22, 0.2, 0.2));
  },
  // Kotak bekal berisi makanan yang tidak diketahui umurnya
  sisa(p, l, o) {
    feet(p, o, 0x4a5a4a, 0.28, 0.25, 0.1);
    p.part('box', l.main, 0, 0.6, 0, 1.15, 0.7, 0.8).part('box', 0x8ac06a, 0, 1.0, 0, 1.0, 0.14, 0.66, { glow: 0.2 });
    for (const [x, z] of [[-0.3, 0.1], [0.1, -0.1], [0.34, 0.12]]) p.part('box', 0xc8e08a, x, 1.12 + Math.sin(o.t * 3 + x * 9) * 0.04, z, 0.18, 0.18, 0.18, { glow: 0.3 });
    p.push().move(0, 1.05, -0.4).rx(-0.5 - o.jaw * 0.5 - Math.sin(o.t * 4) * 0.08).part('box', l.accent, 0, 0.04, 0.42, 1.25, 0.12, 0.9).pop();
    eyes(p, 0.72, 0.4, 0.2, 0.12, o.t);
    mouth(p, 0.45, 0.41, 0.34, o.jaw);
    arms(p, o, 0.62, 0.7, () => p.part('box', 0x4a5a4a, 0, -0.2, 0, 0.1, 0.4, 0.1).part('box', l.accent, 0, -0.45, 0, 0.2, 0.18, 0.18));
  },
  // Bos 1: tunggul tua berjanggut lumut
  akar(p, l, o) {
    for (let i = 0; i < 6; i++) p.push().ry(i * 1.05 + Math.sin(o.walk + i) * 0.12).turned('cone', l.main, 0, 0.14, 0.5, 1.4, 0, 0, 0.32, 0.8, 0.28).pop();
    p.part('cyl', l.main, 0, 0.8, 0, 1.05, 1.4, 0.95, { taper: -0.15, pat: PAT.wood }).part('cyl', 0xe0c08a, 0, 1.51, 0, 0.92, 0.05, 0.84);
    p.part('torus', 0xa87a4a, 0, 1.53, 0, 0.55, 0.15, 0.5, { line: 0 });
    eyes(p, 1.15, 0.45, 0.22, 0.14, o.t, 0x2a6a2a);
    for (const s of [-1, 1]) p.turned('rbox', l.accent, s * 0.22, 1.36, 0.47, 0, 0, s * 0.35, 0.32, 0.09, 0.1);
    mouth(p, 0.84, 0.5, 0.36, o.jaw);
    for (let i = 0; i < 7; i++) p.part('cone', l.accent, -0.33 + i * 0.11, 0.56 - Math.sin((i / 6) * 3.14) * 0.12, 0.48, 0.17, -0.5, 0.14);
    arms(p, o, 0.52, 1.1, () => { p.rod(l.main, [0, 0, 0], [0, -0.5, 0], 0.1); for (const s of [-1, 0, 1]) p.rod(l.main, [0, -0.48, 0], [s * 0.18, -0.78, 0.05], 0.045); });
    p.rod(0x5a8a3a, [0.2, 1.5, 0], [0.3, 1.8, 0], 0.03).part('ball', l.accent, 0.32, 1.85, 0, 0.4, 0.26, 0.34);
  },
  // Bos 2: geode terbelah dengan mahkota kristal
  geode(p, l, o) {
    p.part('cone', 0x59607a, 0, 0.45, 0, 1.3, 0.95, 1.1).part('sphere', 0x59607a, 0, 1.05, -0.12, 1.25, 1.2, 0.95).part('sphere', l.main, 0, 1.05, 0.12, 1.02, 1.0, 0.72, { glow: 0.35 });
    for (let i = 0; i < 12; i++) { const a = i * 0.5236; crystal(p, i % 2 ? l.accent : 0xffffff, Math.sin(a) * 0.45, 1.05 + Math.cos(a) * 0.45, 0.32, 0.26, 0.9, -a, 0.7); }
    eyes(p, 1.12, 0.45, 0.17, 0.13, o.t, 0x5a1a8a);
    mouth(p, 0.84, 0.47, 0.24, o.jaw);
    for (let i = -2; i <= 2; i++) crystal(p, l.accent, i * 0.2, 1.55 - Math.abs(i) * 0.08, -0.05, 0.62 - Math.abs(i) * 0.12, 0, -i * 0.22, 0.9);
    arms(p, o, 0.62, 1.15, () => { p.limb(0x59607a, 0.4, 0.09); crystal(p, l.accent, 0, -0.42, 0, 0.45, 3.14, 0, 0.8); });
  },
  // Bos 3: tungku besi dengan api di perutnya
  tungku(p, l, o) {
    feet(p, o, 0x2a2628, 0.36, 0.3, 0.2);
    p.part('cyl', l.main, 0, 0.92, 0, 1.3, 1.25, 1.1, { pat: PAT.metal }).part('cyl', 0x6a5a58, 0, 1.56, 0, 1.42, 0.12, 1.2).part('cyl', 0x6a5a58, 0, 0.32, 0, 1.42, 0.12, 1.2);
    const g = 1.8 + Math.sin(o.t * 7) * 0.6;
    p.part('rbox', 0x1a1012, 0, 0.72, 0.5, 0.74, 0.44 + o.jaw * 0.12, 0.16);
    for (let i = -2; i <= 2; i++) p.part('cone', i % 2 ? 0xffd23a : l.accent, i * 0.13, 0.7 + Math.sin(o.t * 9 + i) * 0.03, 0.56, 0.16, 0.38, 0.08, { glow: g, line: 0 });
    for (let i = -1; i <= 1; i++) p.part('box', 0x6a5a58, i * 0.2, 0.72, 0.61, 0.04, 0.5, 0.04);
    eyes(p, 1.24, 0.5, 0.24, 0.15, o.t, 0xb02a10);
    p.part('cyl', l.main, 0.3, 1.85, -0.15, 0.32, 0.55, 0.32).part('cyl', 0xd8a23a, 0.3, 2.12, -0.15, 0.44, 0.1, 0.44);
    for (let i = 0; i < 5; i++) p.part('cone', 0xffc93c, -0.52 + i * 0.13, 1.74, 0.2, 0.14, 0.28, 0.14, { glow: 0.4 });
    arms(p, o, 0.7, 1.2, () => p.limb(0x6a5a58, 0.45, 0.1).part('rbox', l.main, 0, -0.55, 0, 0.36, 0.32, 0.32));
  },
  // Bos 4: kulkas berpangkat, pintunya penuh magnet
  kulkas(p, l, o) {
    feet(p, o, 0x4a5662, 0.36, 0.22, 0.2);
    p.part('box', l.main, 0, 1.02, 0, 1.2, 1.6, 0.95).part('box', 0x4a5662, 0, 1.24, 0.485, 1.2, 0.05, 0.02, { line: 0 });
    for (const [y, h] of [[1.52, 0.3], [0.75, 0.5]]) p.part('box', l.accent, 0.46, y, 0.53, 0.08, h, 0.1);
    eyes(p, 1.56, 0.49, 0.22, 0.14, o.t, 0x2a5a9a);
    for (const s of [-1, 1]) p.turned('box', 0x4a5662, s * 0.22, 1.76, 0.5, 0, 0, s * 0.35, 0.3, 0.07, 0.05);
    mouth(p, 1.34, 0.49, 0.4, o.jaw);
    for (const [x, y, c] of [[-0.35, 1.02, 0xff6a5a], [-0.1, 0.8, 0xffc93c], [0.15, 1.05, 0x5ad8a0], [-0.3, 0.55, 0xb06ae0]]) p.part('box', c, x, y, 0.49, 0.18, 0.18, 0.05);
    p.part('box', 0x2a4a7a, 0, 1.92, 0.05, 1.0, 0.2, 0.85).part('box', 0x1a2a4a, 0, 1.84, 0.55, 0.8, 0.06, 0.3).part('box', 0xffc93c, 0, 1.94, 0.49, 0.18, 0.18, 0.04, { glow: 0.4 });
    arms(p, o, 0.68, 1.2, () => p.part('box', 0x4a5662, 0, -0.25, 0, 0.16, 0.5, 0.16).part('box', l.main, 0, -0.55, 0, 0.3, 0.26, 0.3));
  },
  // Bos 5: angka nol raksasa yang melayang
  nol(p, l, o) {
    p.move(0, 0.35 + Math.sin(o.t * 1.8) * 0.1, 0);
    p.push().move(0, 0.8, 0).rz(Math.sin(o.t) * 0.06);
    p.turned('torus', l.main, 0, 0, 0, 1.57, 0, 0, 1.3, 1.5, 1.65, { glow: 0.12 });
    p.turned('cyl', l.accent, 0, 0, -0.04, 1.57, 0, 0, 0.8, 0.03, 1.1, { glow: 0.9, line: 0, pat: PAT.liquid });
    p.pop();
    eyes(p, 1.38, 0.17, 0.2, 0.15, o.t, 0x6a1ab0);
    for (const s of [-1, 1]) p.turned('box', DARK, s * 0.2, 1.57, 0.26, 0, 0, s * 0.4, 0.28, 0.06, 0.05, { line: 0 });
    mouth(p, 0.2, 0.2, 0.4, o.jaw);
    for (let i = 0; i < 5; i++) { const a = o.t * 0.9 + i * 1.257; p.turned('rbox', [0xff6a6a, 0xffc93c, 0x5ad8a0, 0x5ab8ff, 0xd08aff][i], Math.sin(a) * 1.1, 0.8 + Math.sin(a * 2) * 0.25, Math.cos(a) * 0.7, a, a, 0, 0.2, 0.2, 0.2, { glow: 0.4 }); }
    arms(p, o, 0.75, 0.9, () => p.part('sphere', WHITE, 0, -0.4, 0, 0.32, 0.34, 0.28));
  },
};

export function drawMonster(p: Pen, l: Look, o: Pose) {
  p.push().size(l.height).rx(-o.fall * 1.5);
  const k = 1 - o.squash * 0.3;
  for (let r = 0; r < 3; r++) p.m[4 + r] *= k;
  p.move(0, Math.abs(Math.sin(o.walk)) * 0.05 * o.stride, 0).rz(Math.sin(o.walk) * 0.06 * o.stride + o.stagger * o.side * 0.3).rx(o.lean * 0.45 - o.stagger * 0.5);
  DRAW[l.body](p, l, o);
  p.pop();
}

/** Pecahan yang terpental saat monster kalah. */
export const drawChunk = (p: Pen, l: Look, i: number) => p.part('rbox', i % 2 ? l.main : l.accent, 0, 0, 0, 0.3, 0.3, 0.3);

// ---------------------------------------------------------------- benda

export function drawThrow(p: Pen, item: Throw) {
  if (item === 'biji') p.part('sphere', 0x8a5a34, 0, 0, 0, 0.26, 0.34, 0.26).part('cone', 0x6ac04a, 0, 0.2, 0, 0.12, 0.18, 0.12);
  else if (item === 'kristal') crystal(p, 0x6ae0ff, 0, -0.2, 0, 0.5, 0, 0, 1);
  else if (item === 'es') p.part('box', 0xa8e4ff, 0, 0, 0, 0.3, 0.3, 0.3, { glow: 0.5 });
  else if (item === 'bara') p.part('ball', 0x3a2c2c, 0, 0, 0, 0.32, 0.32, 0.32).part('ball', 0xff7a1f, 0, 0, 0, 0.29, 0.36, 0.29, { glow: 2, line: 0 });
  else p.turned('torus', 0xd08aff, 0, 0, 0, 1.57, 0, 0, 0.34, 0.5, 0.42, { glow: 0.8 });
}
export function drawBasket(p: Pen, t: number) {
  p.push().ry(Math.sin(t * 1.4) * 0.5);
  p.part('cyl', 0xb07a45, 0, -0.1, 0, 0.72, 0.34, 0.56, { taper: 0.3, pat: PAT.wood }).turned('ring', 0x8a5a34, 0, 0.08, 0, 1.57, 0, 0, 0.7, 1.4, 0.8);
  for (const [x, z, c] of [[-0.18, 0.05, 0xff5a5a], [0.16, 0.08, 0xffb02a], [0, -0.1, 0x7ad04a], [0.02, 0.16, 0xb06ae0]]) p.part('ball', c, x, 0.14, z, 0.27, 0.27, 0.27, { glow: 0.25 });
  p.pop();
}

// ---------------------------------------------------------------- manusia

export type Human = 'nara' | 'runa';

export interface HumanPose {
  t: number;
  typing: number;
  talk: number;
  walk: number;
  stride: number;
}

export function drawHuman(p: Pen, who: Human, o: HumanPose) {
  const nara = who === 'nara';
  const skin = nara ? 0xc98a5b : 0xe0a878, hair = nara ? 0x231a26 : 0x3a2030;
  const top = nara ? 0xe8b13a : 0x7a5ac0, pants = nara ? 0x2c4270 : 0x4b5a86;
  p.push();
  const bob = Math.abs(Math.sin(o.walk)) * 0.04 * o.stride + Math.sin(o.t * 2.2) * 0.006;
  for (const s of [-1, 1]) {
    const ph = Math.sin(o.walk + (s > 0 ? Math.PI : 0)) * o.stride;
    p.push().move(s * 0.12, 0.64 + bob, 0).rx(-ph * 0.6);
    p.limb(pants, 0.3, 0.09, 0.08).move(0, -0.3, 0).rx(Math.max(0, -ph) * 0.8);
    p.limb(pants, 0.22, 0.08, 0.075);
    p.part('rbox', nara ? 0xf5f5f0 : 0x7a4a3a, 0, -0.27, 0.05, 0.17, 0.13, 0.31);
    if (nara) p.part('box', 0xe5344a, 0, -0.27, 0.05, 0.175, 0.04, 0.3, { line: 0 });
    p.pop();
  }
  p.push().move(0, 0.62 + bob, 0);
  if (!nara) p.part('cyl', top, 0, 0.0, 0, 0.5, 0.5, 0.38, { taper: -0.25 });
  p.part('rbox', top, 0, 0.29, 0, 0.47, 0.62, 0.33, { taper: 0.1 });
  if (nara) {
    p.part('torus', top, 0, 0.6, -0.05, 0.42, 0.6, 0.42);
    p.part('rbox', 0xf6cf70, 0, 0.1, 0.16, 0.32, 0.16, 0.05);
    // Papan tulis hitung yang dipeluk di dada
    p.push().move(0, 0.3, 0.27).rx(-0.25);
    p.part('rbox', 0xb07a45, 0, 0, 0, 0.56, 0.42, 0.05);
    p.part('box', 0x23443c, 0, 0, 0.026, 0.46, 0.32, 0.01, { line: 0 });
    p.part('box', 0xfff3d6, -0.1, 0, 0.034, 0.14, 0.03, 0.01, { line: 0, glow: 0.6 }).part('box', 0xfff3d6, -0.1, 0, 0.034, 0.03, 0.14, 0.01, { line: 0, glow: 0.6 });
    p.part('ball', 0xffc93c, 0.12, 0, 0.034, 0.12, 0.12, 0.03, { line: 0, glow: 0.8 });
    p.pop();
  } else {
    p.part('rbox', 0x2ab7a9, 0, 0.36, 0.13, 0.18, 0.44, 0.08, { taper: 0.5 });
    p.part('rbox', 0xffffff, -0.15, 0.36, 0.17, 0.1, 0.12, 0.02);
    p.part('box', 0x2ab7a9, -0.15, 0.38, 0.182, 0.07, 0.03, 0.01, { line: 0 });
    // Papan klip
    p.turned('rbox', 0xb9793f, 0.16, 0.16, 0.26, -0.5, 0, 0, 0.26, 0.34, 0.025);
    p.turned('box', 0xffffff, 0.16, 0.165, 0.275, -0.5, 0, 0, 0.22, 0.28, 0.01, { line: 0 });
  }
  for (const s of [-1, 1]) {
    p.push().move(s * 0.26, 0.52, 0).rx(nara ? -0.55 : s > 0 ? -0.6 : -0.1 + Math.sin(o.t * 1.6) * 0.05).rz(s * (nara ? 0.05 : 0.14));
    p.limb(top, 0.26, 0.075, 0.068);
    p.move(0, -0.26, 0).rx((nara ? -1.0 : s > 0 ? -0.9 : -0.25) + Math.sin(o.t * 21 + s * 2) * 0.12 * o.typing).rz(nara ? s * -0.55 : 0);
    p.limb(top, 0.18, 0.068, 0.06);
    p.part('sphere', skin, 0, -0.27, 0, 0.13, 0.15, 0.12);
    p.pop();
  }
  p.part('cyl', skin, 0, 0.62, 0, 0.15, 0.14, 0.15);
  p.push().move(0, 0.92, 0.03).rz(Math.sin(o.t * 1.4) * 0.03).rx(Math.sin(o.t * 9) * 0.03 * o.talk);
  p.part('sphere', skin, 0, 0, 0, 0.56, 0.56, 0.52);
  p.part('sphere', skin, 0, -0.12, 0.05, 0.44, 0.3, 0.42);
  p.part('ball', skin, 0, -0.04, 0.28, 0.08, 0.08, 0.08);
  const blink = Math.sin(o.t * 1.3 + 1) > 0.98;
  for (const s of [-1, 1]) {
    p.part('ball', skin, s * 0.28, -0.02, 0, 0.09, 0.14, 0.11);
    p.part('sphere', EYE_WHITE, s * 0.12, 0.03, 0.215, 0.15, blink ? 0.02 : 0.17, 0.09, { line: 0.5 });
    if (!blink) p.part('ball', 0x2b1a14, s * 0.115, 0.025, 0.255, 0.075, 0.095, 0.04, { line: 0 });
    p.turned('rbox', hair, s * 0.125, 0.16, 0.25, 0, 0, s * (0.12 - o.talk * 0.2), 0.14, 0.035, 0.04, { line: 0 });
    if (nara) p.turned('ring', 0x1b1b24, s * 0.125, 0.03, 0.265, 1.57, 0, 0, 0.245, 0.3, 0.245, { line: 0 });
  }
  if (nara) p.part('box', 0x1b1b24, 0, 0.04, 0.29, 0.05, 0.02, 0.02, { line: 0 });
  const mouth = 0.02 + Math.abs(Math.sin(o.t * 13)) * 0.07 * o.talk;
  p.part('sphere', 0x7a2430, 0, -0.15, 0.245, 0.13, mouth, 0.06, { line: 0 });
  p.part('hemi', hair, 0, 0.06, -0.03, 0.62, 0.6, 0.6);
  if (nara) {
    for (let i = 0; i < 7; i++) p.turned('cone', hair, -0.21 + i * 0.07, 0.24 + Math.sin(i * 1.9) * 0.03, 0.14, 0.9, 0, 0.6 - i * 0.2, 0.14, 0.24, 0.14);
    // Bando penjelajah
    p.part('ring', 0x2fb7a0, 0, 0.23, -0.03, 0.62, 0.9, 0.62);
  } else {
    p.part('sphere', hair, 0, 0.3, -0.12, 0.3, 0.28, 0.3);
    p.turned('rbox', 0xffd447, 0, 0.32, -0.02, 0, 0, 0.9, 0.03, 0.44, 0.03);
    for (const s of [-1, 1]) p.part('ball', hair, s * 0.24, 0.02, 0.06, 0.13, 0.36, 0.2);
  }
  p.pop().pop().pop();
}

/** Papan tulis kayu di tangan pemain (ruang kamera, −Z ke depan). */
export function drawSlateFP(p: Pen, o: { t: number; left: number; right: number; kick: number }) {
  p.push().move(0, 0.012, -0.17).rx(-0.62 + o.kick * 0.05);
  p.part('rbox', 0xb07a45, 0, 0.105, 0, 0.41, 0.24, 0.018);
  p.part('ball', 0xffc93c, 0, 0.243, -0.004, 0.034, 0.034, 0.034, { glow: 1.2 + o.kick * 10, line: 0.4 });
  p.pop();
  // Rak manik-manik hitung
  p.part('rbox', 0x8a5a34, 0, -0.004, -0.03, 0.44, 0.026, 0.2);
  for (let r = 0; r < 2; r++) {
    p.rod(0xe0c08a, [-0.19, 0.022, -0.08 + r * 0.07], [0.19, 0.022, -0.08 + r * 0.07], 0.004, { line: 0 });
    for (let c = 0; c < 9; c++) p.part('ball', [0xff6a6a, 0xffc93c, 0x5ad8a0, 0x5ab8ff][(c + r) % 4], -0.16 + c * 0.04, 0.022, -0.08 + r * 0.07, 0.034, 0.034, 0.034, { line: 0.4 });
  }
  for (const s of [-1, 1]) {
    const press = s < 0 ? o.left : o.right;
    p.push().move(s * 0.2, 0.03 - press * 0.014, 0.02 + Math.sin(o.t * 1.3 + s) * 0.002).ry(s * 0.3);
    p.turned('cyl', 0xe8b13a, 0, -0.03, 0.17, 1.4, 0, 0, 0.095, 0.2, 0.095, { line: 0.4 });
    p.part('sphere', 0xc98a5b, 0, 0, 0.02, 0.1, 0.06, 0.11, { line: 0.4 });
    for (let f = 0; f < 3; f++) p.part('ball', 0xc98a5b, -0.028 + f * 0.028, 0.012, -0.03, 0.028, 0.03, 0.055, { line: 0.4 });
    p.pop();
  }
}

/** Papan tulis pipih untuk layar tegak; hanya papannya, tanpa tangan. */
export function drawSlateStrip(p: Pen, w: number, h: number, kick: number) {
  p.part('rbox', 0xb07a45, 0, 0, -0.012, w, h, 0.018);
  p.part('ball', 0xffc93c, 0, h / 2, 0, h * 0.2, h * 0.2, h * 0.2, { glow: 0.8 + kick * 10, line: 0.4 });
}

// ---------------------------------------------------------------- daftar tampilan

export const LOOKS = {
  gumpal: { body: 'gumpal', main: 0x7a5a42, accent: 0x7ac04a, top: 1.5, height: 1 },
  kecambah: { body: 'kecambah', main: 0x6ac04a, accent: 0xe0b46a, top: 1.6, height: 0.95 },
  krikil: { body: 'krikil', main: 0x6f7a8c, accent: 0x5ad8f0, top: 1.65, height: 1.1 },
  kelap: { body: 'kelap', main: 0x7a5ae0, accent: 0x6ae0ff, top: 1.75, height: 1 },
  arang: { body: 'arang', main: 0x3a3034, accent: 0xff6a1f, top: 1.75, height: 1 },
  uap: { body: 'uap', main: 0x4aa0a8, accent: 0xe0a04a, top: 1.6, height: 1.05 },
  kertas: { body: 'kertas', main: 0xfdf6e4, accent: 0xff8a7a, top: 1.75, height: 1 },
  detik: { body: 'detik', main: 0x3aa0d8, accent: 0xffc93c, top: 1.55, height: 1 },
  gigil: { body: 'gigil', main: 0xa8dcf4, accent: 0xe85a6a, top: 1.5, height: 1 },
  sisa: { body: 'sisa', main: 0xd8e4e8, accent: 0x3aa0a0, top: 1.45, height: 1.05 },
  bosAkar: { body: 'akar', main: 0x7a5236, accent: 0x5f9a4a, top: 1.95, height: 2 },
  bosGeode: { body: 'geode', main: 0xb06ae0, accent: 0x6ae0ff, top: 2.1, height: 1.9 },
  bosTungku: { body: 'tungku', main: 0x4a4348, accent: 0xff6a1f, top: 2.15, height: 1.9 },
  bosKulkas: { body: 'kulkas', main: 0xb4c4ce, accent: 0x7a8a98, top: 2.05, height: 1.95 },
  bosNol: { body: 'nol', main: 0xf4ecff, accent: 0x6a2ab0, top: 2.05, height: 2.1 },
} satisfies Record<string, Look>;
export type LookName = keyof typeof LOOKS;
