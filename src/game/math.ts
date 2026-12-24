/** Pembuat soal hitung: murni logika, supaya mudah dites. */

export const OPS = ['+', '−', '×', '÷'] as const;
export type Op = 0 | 1 | 2 | 3;
/** small = monster biasa, big = bos. */
export type Tier = 'small' | 'big';

export interface Question {
  label: string;
  /** Jawaban, sekaligus tombol angka yang harus diketik. */
  keys: string;
  op: Op;
}

/** Poin dasar per operasi, sebelum pengali kesulitan dan combo. */
export const POINTS: Record<Op, number> = { 0: 10, 1: 15, 2: 25, 3: 30 };

/** Peluang tiap operasi menurut posisi slider. Operasi di atas slider selalu nol. */
export const MIX: Record<Tier, readonly (readonly number[])[]> = {
  small: [[1, 0, 0, 0], [0.7, 0.3, 0, 0], [0.5, 0.4, 0.1, 0], [0.45, 0.35, 0.2, 0]],
  big: [[1, 0, 0, 0], [0.3, 0.7, 0, 0], [0.1, 0.25, 0.65, 0], [0.05, 0.1, 0.4, 0.45]],
};

/**
 * Tingkat soal: hanya mengatur besar angka. Jenis operasi dan kecepatan monster diatur terpisah.
 * pace = tempo monster, supaya angka besar mendapat waktu berpikir; ease = kelonggaran waktu di Indeks Hitung.
 * ops = operasi tertinggi yang disarankan; pemain tetap bebas memilih yang lain.
 */
export const GRADES = [
  { name: 'TK', pace: 0.8, ease: 1, points: 0.5, ops: 0 },
  { name: 'Kelas 1-3', pace: 1, ease: 1, points: 0.75, ops: 2 },
  { name: 'Kelas 4-6', pace: 0.95, ease: 1, points: 1, ops: 3 },
  { name: 'SMP', pace: 0.75, ease: 0.7, points: 1.5, ops: 3 },
  { name: 'SMA', pace: 0.55, ease: 0.45, points: 2, ops: 3 },
  { name: 'Kuliah', pace: 0.42, ease: 0.3, points: 3, ops: 3 },
] as const;
/** Angka sebelum ada tingkat soal kira-kira setara Kelas 4-6; dipakai untuk skor dan sesi lama. */
export const OLD_GRADE = 2;

/** Tambah dan kurang: total (atau angka awal) lo..hi, angka kedua least..most, angka satunya paling besar cap. */
interface Sum { lo: number; hi: number; least: number; most?: number; cap?: number }
type Range = readonly [number, number];
const SUMS: Record<Tier, Sum>[] = [
  { small: { lo: 2, hi: 10, least: 1, most: 9 }, big: { lo: 6, hi: 18, least: 2, most: 9, cap: 9 } },
  { small: { lo: 5, hi: 20, least: 1, most: 9 }, big: { lo: 21, hi: 60, least: 2, most: 9 } },
  { small: { lo: 10, hi: 40, least: 2, most: 20 }, big: { lo: 21, hi: 100, least: 5 } },
  { small: { lo: 30, hi: 100, least: 11 }, big: { lo: 101, hi: 250, least: 15 } },
  { small: { lo: 101, hi: 300, least: 15 }, big: { lo: 300, hi: 999, least: 101 } },
];
/** Kali: a × b. Bagi: kebalikannya. */
const TIMES: Record<Tier, readonly [Range, Range]>[] = [
  { small: [[2, 3], [1, 5]], big: [[2, 5], [2, 5]] },
  { small: [[2, 5], [1, 5]], big: [[2, 5], [2, 10]] },
  { small: [[2, 5], [1, 10]], big: [[2, 10], [2, 10]] },
  { small: [[3, 10], [3, 10]], big: [[2, 9], [11, 20]] },
  { small: [[3, 9], [11, 25]], big: [[11, 19], [12, 35]] },
  { small: [[4, 9], [12, 40]], big: [[6, 15], [12, 25]] },
];

const make = (label: string, op: Op, answer: number): Question => ({ label, keys: String(answer), op });
const between = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
/** Paling banyak `max` angka dari lo..hi, tersebar merata. */
function spread(lo: number, hi: number, max: number): number[] {
  const n = hi - lo + 1;
  if (n <= max) return Array.from({ length: Math.max(0, n) }, (_, i) => lo + i);
  return Array.from({ length: max }, (_, i) => lo + Math.floor(((i + Math.random()) * n) / max));
}

function sums(op: 0 | 1, s: Sum): Question[] {
  // Sekitar 2.000 soal sudah cukup beragam, dan tetap ringan disaring di ponsel.
  const out: Question[] = [], each = Math.max(3, Math.min(20, Math.ceil(2000 / (s.hi - s.lo + 1))));
  for (let whole = s.lo; whole <= s.hi; whole++) {
    const from = Math.max(s.least, whole - (s.cap ?? whole)), to = Math.min(s.most ?? whole, whole - (op === 0 ? s.least : 0));
    for (const b of spread(from, to, each)) out.push(op === 0 ? make(`${whole - b} + ${b}`, 0, whole) : make(`${whole} − ${b}`, 1, whole - b));
  }
  return out;
}

/** Kuliah: soal tiga angka. Kali dan bagi dikerjakan lebih dulu, seperti aturan biasa. */
function chains(op: 0 | 1, tier: Tier): Question[] {
  const [lo, hi] = tier === 'big' ? [101, 400] : [12, 60];
  return Array.from({ length: 1500 }, () => {
    const a = between(lo, hi), b = between(lo, hi), c = between(lo, hi);
    if (op === 0) return make(`${a} + ${b} + ${c}`, 0, a + b + c);
    const top = Math.max(a, b), low = Math.min(a, b);
    return Math.random() < 0.5 ? make(`${top} − ${low} + ${c}`, 1, top - low + c) : make(`${a} + ${b} − ${Math.min(c, a + b)}`, 1, a + b - Math.min(c, a + b));
  });
}

function build(grade: number, op: Op, tier: Tier): Question[] {
  const top = grade === GRADES.length - 1;
  if (op < 2) return top ? chains(op as 0 | 1, tier) : sums(op as 0 | 1, SUMS[grade][tier]);
  const [[a0, a1], [b0, b1]] = TIMES[grade][tier], out: Question[] = [];
  for (let a = a0; a <= a1; a++)
    for (let b = b0; b <= b1; b++) {
      const core = op === 2 ? `${b > 10 ? `${b} × ${a}` : `${a} × ${b}`}` : `${a * b} ÷ ${a}`, value = op === 2 ? a * b : b;
      if (!top || tier === 'small') out.push(make(core, op, value));
      else for (const c of spread(11, 99, 4)) out.push(c <= value && c % 2 ? make(`${core} − ${c}`, op, value - c) : make(`${core} + ${c}`, op, value + c));
    }
  return out;
}

const POOL = new Map<string, readonly Question[]>();
export function questions(op: Op, tier: Tier, grade: number): readonly Question[] {
  const key = `${grade}${op}${tier}`;
  let pool = POOL.get(key);
  if (!pool) POOL.set(key, (pool = build(grade, op, tier)));
  return pool;
}
/** Contoh soal untuk menu. */
export const example = (op: Op, tier: Tier, grade: number): string => {
  const pool = questions(op, tier, grade);
  return pool[Math.floor(Math.random() * pool.length)].label.replaceAll(' ', '\u00a0'); // soal tidak terpotong antarbaris
};

/** Sama atau salah satunya awalan yang lain: 1 dan 12 tidak boleh tampil bersamaan. */
export const clashes = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

export interface Ask {
  /** Operasi tertinggi yang dipilih pemain. */
  max: Op;
  tier: Tier;
  /** Tingkat soal, indeks ke GRADES. */
  grade: number;
  /** Jawaban semua target yang sedang aktif. */
  active: readonly string[];
  /** Angka yang sedang diketik; soal baru tidak boleh berawalan sama. */
  typed?: string;
  /** Soal yang sering salah; lebih sering dimunculkan. */
  weak?: readonly string[];
}

export class QuestionPicker {
  constructor(private rnd: () => number = Math.random, private recent: string[] = []) {}

  /** null kalau tidak ada jawaban yang aman; pemanggil menunggu sampai ada monster yang tumbang. */
  pick(o: Ask): Question | null {
    const fits = (q: Question) => !o.active.some((k) => clashes(k, q.keys)) && !(o.typed && q.keys[0] === o.typed[0]);
    for (const op of this.order(o)) {
      const pool = questions(op, o.tier, o.grade).filter(fits);
      if (pool.length === 0) continue;
      const weak = pool.filter((q) => o.weak?.includes(q.label));
      const fresh = pool.filter((q) => !this.recent.includes(q.label));
      const from = weak.length > 0 && this.rnd() < 0.35 ? weak : fresh.length > 0 ? fresh : pool;
      // Undi jawabannya dulu: angka besar punya lebih banyak soal dan tidak boleh mendominasi.
      const answers = [...new Set(from.map((q) => q.keys))], key = answers[Math.floor(this.rnd() * answers.length)];
      const same = from.filter((q) => q.keys === key), q = same[Math.floor(this.rnd() * same.length)];
      this.recent.push(q.label);
      if (this.recent.length > 40) this.recent.shift();
      return q;
    }
    return null;
  }

  /** Operasi hasil undian lebih dulu, lalu yang lain dari yang termudah sebagai cadangan. */
  private order(o: Ask): Op[] {
    const mix = MIX[o.tier][o.max];
    let r = this.rnd(), first = 0;
    while (first < o.max && (r -= mix[first]) >= 0) first++;
    while (mix[first] === 0) first--;
    const rest = ([0, 1, 2, 3] as Op[]).filter((op) => op !== first && mix[op] > 0);
    return [first as Op, ...rest];
  }
}
