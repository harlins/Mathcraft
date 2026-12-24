/** Analitik berhitung: murni hitungan, tanpa DOM, supaya mudah dites. */
import type { Question } from './math';

export interface OpStat {
  /** Soal terjawab benar. */
  n: number;
  /** Salah jawab, atau monsternya keburu menyerang. */
  err: number;
  /** Total waktu menjawab. */
  ms: number;
}
export type OpStats = [OpStat, OpStat, OpStat, OpStat];
/** Soal → tingkat kesulitannya bagi pemain ini; hilang kalau sudah lancar. */
export type Facts = Record<string, number>;

export const noOps = (): OpStats => [0, 1, 2, 3].map(() => ({ n: 0, err: 0, ms: 0 })) as OpStats;

export interface Metrics {
  /** Soal terjawab benar. */
  solved: number;
  /** 0..1 */
  accuracy: number;
  /** Median detik per jawaban. */
  seconds: number;
  /** Indeks Hitung 0..100. */
  index: number;
}
export interface Session extends Metrics {
  at: number;
  stage: number;
  difficulty: number;
  /** Tingkat soal. */
  level: number;
  ops: number;
  score: number;
}

/** Di bawah ini datanya terlalu sedikit untuk dicatat sebagai sesi. */
export const MIN_SOLVED = 5;
const SLOWEST = 60_000;

/** 60 poin akurasi di atas 50%, 40 poin kecepatan: penuh di 2 detik, habis di 12 detik. */
export const mathIndex = (accuracy: number, seconds: number) =>
  Math.round(60 * Math.max(0, (accuracy - 0.5) / 0.5) + 40 * Math.min(1, Math.max(0, (12 - seconds) / 10)));

export const LEVELS = [{ from: 0, name: 'Pemula' }, { from: 30, name: 'Berkembang' }, { from: 50, name: 'Lancar' }, { from: 70, name: 'Mahir' }, { from: 88, name: 'Master' }] as const;
export const levelOf = (index: number) => LEVELS.findLast((l) => index >= l.from) ?? LEVELS[0];

type Asked = Pick<Question, 'label' | 'op'>;

export class MathRecorder {
  ops = noOps();
  facts: Facts = {};
  wrong = 0;
  private times: number[] = [];
  private since: number | null = null;

  /** ease < 1: angka besar boleh dijawab lebih lama tanpa menurunkan indeks. */
  constructor(private ease = 1) {}

  /** Ada soal di layar: mulai hitung waktu. */
  ready(now: number) {
    this.since ??= now;
  }
  /** Arena kosong atau dijeda: waktunya tidak dihitung. */
  idle() {
    this.since = null;
  }
  solved(q: Asked, now: number) {
    const ms = Math.min(SLOWEST, now - (this.since ?? now));
    this.since = now;
    this.times.push(ms);
    this.ops[q.op].n++;
    this.ops[q.op].ms += ms;
    this.facts[q.label] = (this.facts[q.label] ?? 0) - 1;
  }
  /** q null = salah ketik yang tidak jelas ditujukan ke soal mana. */
  missed(q: Asked | null) {
    this.wrong++;
    if (!q) return;
    this.ops[q.op].err++;
    this.facts[q.label] = (this.facts[q.label] ?? 0) + 2;
  }
  metrics(): Metrics {
    const solved = this.times.length, accuracy = solved ? solved / (solved + this.wrong) : 0;
    const seconds = ([...this.times].sort((a, b) => a - b)[Math.floor(solved / 2)] ?? 0) / 1000;
    return { solved, accuracy, seconds, index: solved ? mathIndex(accuracy, seconds * this.ease) : 0 };
  }
}

const DECAY = 0.85;
/** Data lama memudar supaya mengikuti kemampuan terkini. */
export const mergeOps = (a: OpStats, b: OpStats): OpStats => a.map((o, i) => ({ n: o.n * DECAY + b[i].n, err: o.err * DECAY + b[i].err, ms: o.ms * DECAY + b[i].ms })) as OpStats;

export function mergeFacts(old: Facts, now: Facts): Facts {
  const out: Facts = {};
  for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) {
    const v = Math.min(6, (old[k] ?? 0) + (now[k] ?? 0));
    if (v > 0) out[k] = v;
  }
  return out;
}
export const weakFacts = (f: Facts, count = 8): string[] => Object.entries(f).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, count).map(([k]) => k);

type Avg = Pick<Metrics, 'index' | 'seconds' | 'accuracy'>;
export interface Progress {
  from: Avg;
  to: Avg;
}
/** Bandingkan rata-rata sesi awal dengan sesi terakhir (maks. 3 sesi, tidak tumpang tindih). */
export function progress(s: readonly Session[]): Progress | null {
  if (s.length < 2) return null;
  const n = Math.min(3, Math.floor(s.length / 2));
  const avg = (a: readonly Session[]): Avg => {
    const m = (k: keyof Avg) => a.reduce((t, x) => t + x[k], 0) / a.length;
    return { index: m('index'), seconds: m('seconds'), accuracy: m('accuracy') };
  };
  return { from: avg(s.slice(0, n)), to: avg(s.slice(-n)) };
}
