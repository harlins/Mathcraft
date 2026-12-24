/** Geometri dasar berukuran satuan (−0.5…0.5). Semua model game disusun dari ini. */
export interface MeshData {
  /** pos(3) normal(3) arah-outline(3) */
  verts: Float32Array;
  index: Uint16Array;
}

export const MESHES = ['box', 'rbox', 'sphere', 'ball', 'cyl', 'cyl8', 'cone', 'torus', 'ring', 'hemi', 'plane'] as const;
export type MeshName = (typeof MESHES)[number];

class Builder {
  v: number[] = [];
  i: number[] = [];
  get n() {
    return this.v.length / 6;
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.v.push(x, y, z, nx / l, ny / l, nz / l);
  }
  /** Titik parametris (u,v) → kisi segitiga. */
  grid(nu: number, nv: number, f: (u: number, v: number) => number[]) {
    const o = this.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = f(i / nu, j / nv);
        this.vert(p[0], p[1], p[2], p[3], p[4], p[5]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = o + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        this.i.push(a, b, d, a, d, c);
      }
  }
  /** Pisahkan tiap segitiga dan beri normal datar: bidang tegas ala balok. */
  flat(): this {
    const v: number[] = [], out: number[] = [];
    for (let k = 0; k < this.i.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => this.v.slice(this.i[k + j] * 6, this.i[k + j] * 6 + 6));
      const u = [0, 1, 2].map((j) => b[j] - a[j]), w = [0, 1, 2].map((j) => c[j] - a[j]);
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n);
      if (l < 1e-9) continue;
      const s = n[0] * (a[3] + b[3] + c[3]) + n[1] * (a[4] + b[4] + c[4]) + n[2] * (a[5] + b[5] + c[5]) < 0 ? -l : l;
      n = n.map((x) => x / s);
      for (const p of [a, b, c]) {
        out.push(v.length / 6);
        v.push(p[0], p[1], p[2], ...n);
      }
    }
    this.v = v;
    this.i = out;
    return this;
  }
  done(): MeshData {
    const n = this.n;
    // Pastikan winding searah normal, apa pun arah parametrisasinya.
    for (let k = 0; k < this.i.length; k += 3) {
      const [a, b, c] = [this.i[k] * 6, this.i[k + 1] * 6, this.i[k + 2] * 6];
      const v = this.v;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
      const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const d = nx * (v[a + 3] + v[b + 3] + v[c + 3]) + ny * (v[a + 4] + v[b + 4] + v[c + 4]) + nz * (v[a + 5] + v[b + 5] + v[c + 5]);
      if (d < 0) [this.i[k + 1], this.i[k + 2]] = [this.i[k + 2], this.i[k + 1]];
    }
    // Normal rata-rata per posisi: outline tidak sobek di sudut tajam.
    const acc = new Map<string, number[]>();
    const key = (k: number) => [0, 1, 2].map((c) => Math.round(this.v[k * 6 + c] * 1000)).join();
    for (let k = 0; k < n; k++) {
      const a = acc.get(key(k)) ?? [0, 0, 0];
      for (let c = 0; c < 3; c++) a[c] += this.v[k * 6 + 3 + c];
      acc.set(key(k), a);
    }
    const out = new Float32Array(n * 9);
    for (let k = 0; k < n; k++) {
      const a = acc.get(key(k))!;
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      for (let c = 0; c < 6; c++) out[k * 9 + c] = this.v[k * 6 + c];
      for (let c = 0; c < 3; c++) out[k * 9 + 6 + c] = a[c] / l;
    }
    return { verts: out, index: new Uint16Array(this.i) };
  }
}

const TAU = Math.PI * 2;
const FACES: [number[], number[], number[]][] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

function box(w = 1, y0 = -0.5, y1 = 0.5) {
  const b = new Builder();
  for (const [n, u, v] of FACES)
    b.grid(1, 1, (s, t) => {
      const p = [0, 1, 2].map((c) => n[c] * 0.5 + u[c] * (s - 0.5) + v[c] * (t - 0.5));
      return [p[0] * w, y0 + (p[1] + 0.5) * (y1 - y0), p[2] * w, ...n];
    });
  return b.done();
}

/** Limas segi empat. */
function pyramid() {
  const b = new Builder();
  b.grid(4, 1, (u, v) => {
    const a = u * TAU + TAU / 8, r = v === 0 ? 0.62 : 0.001;
    return [Math.cos(a) * r, v - 0.5, Math.sin(a) * r, Math.cos(a), 0.5, Math.sin(a)];
  });
  b.grid(4, 1, (u, v) => [Math.cos(u * TAU + TAU / 8) * v * 0.62, -0.5, Math.sin(u * TAU + TAU / 8) * v * 0.62, 0, -1, 0]);
  return b.flat().done();
}

/** Bingkai persegi berlubang. */
function frame(tube: number) {
  const b = new Builder(), R = 0.5 - tube, k = Math.SQRT2;
  b.grid(4, 4, (u, v) => {
    const a = u * TAU + TAU / 8, p = v * TAU + TAU / 8, c = Math.cos(p) * k * tube;
    return [(R + c) * k * Math.cos(a), Math.sin(p) * k * tube, (R + c) * k * Math.sin(a), Math.cos(p) * Math.cos(a), Math.sin(p), Math.cos(p) * Math.sin(a)];
  });
  return b.flat().done();
}

function plane() {
  const b = new Builder();
  b.grid(1, 1, (u, v) => [u - 0.5, 0, v - 0.5, 0, 1, 0]);
  return b.done();
}

/** Nama mesh tetap menurut perannya; bentuknya semua balok. */
export const buildMeshes = (): Record<MeshName, MeshData> => ({
  box: box(),
  rbox: box(),
  sphere: box(0.86, -0.44, 0.44),
  ball: box(0.82, -0.42, 0.42),
  cyl: box(0.88),
  cyl8: box(0.86),
  cone: pyramid(),
  torus: frame(0.12),
  ring: frame(0.045),
  hemi: box(0.88, 0, 0.46),
  plane: plane(),
});
