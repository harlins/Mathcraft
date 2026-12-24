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

const make = (a: number, op: Op, b: number, answer: number): Question => ({ label: `${a} ${OPS[op]} ${b}`, keys: String(answer), op });

function build(op: Op, tier: Tier): Question[] {
  const big = tier === 'big', out: Question[] = [];
  if (op < 2) {
    const [lo, hi, least] = big ? [21, 100, 5] : [2, 20, 1];
    for (let whole = lo; whole <= hi; whole++)
      for (let b = least; b <= whole - (op === 0 ? least : 0); b++) out.push(op === 0 ? make(whole - b, 0, b, whole) : make(whole, 1, b, whole - b));
    return out;
  }
  for (let a = 2; a <= (big ? 10 : 5); a++)
    for (let b = big ? 2 : 1; b <= 10; b++) out.push(op === 2 ? make(a, 2, b, a * b) : make(a * b, 3, a, b));
  return out;
}

const POOL = Object.fromEntries((['small', 'big'] as const).map((t) => [t, ([0, 1, 2, 3] as const).map((op) => build(op, t))])) as Record<Tier, Question[][]>;
export const questions = (op: Op, tier: Tier): readonly Question[] => POOL[tier][op];

/** Sama atau salah satunya awalan yang lain: 1 dan 12 tidak boleh tampil bersamaan. */
export const clashes = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

export interface Ask {
  /** Operasi tertinggi yang dipilih pemain. */
  max: Op;
  tier: Tier;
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
      const pool = questions(op, o.tier).filter(fits);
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
