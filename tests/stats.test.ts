import { describe, expect, it } from 'vitest';
import { MathRecorder, mathIndex, mergeFacts, progress, weakFacts } from '../src/game/stats';

const q = (label: string, op: 0 | 1 | 2 | 3 = 0) => ({ label, op });

describe('MathRecorder', () => {
  it('menghitung akurasi, waktu, dan rincian operasi', () => {
    const r = new MathRecorder();
    r.ready(1000);
    r.solved(q('1 + 2'), 3000);
    r.solved(q('2 × 3', 2), 7000);
    r.missed(q('2 × 4', 2));
    r.missed(null);
    expect(r.metrics()).toMatchObject({ solved: 2, accuracy: 0.5, seconds: 4 });
    expect(r.ops[2]).toEqual({ n: 1, err: 1, ms: 4000 });
  });
  it('waktu jeda tidak dihitung', () => {
    const r = new MathRecorder();
    r.ready(0);
    r.idle();
    r.ready(50_000);
    r.solved(q('1 + 1'), 51_000);
    expect(r.metrics().seconds).toBe(1);
  });
});
it('indeks dari 0 sampai 100', () => {
  expect([mathIndex(1, 2), mathIndex(0.5, 12), mathIndex(1, 7)]).toEqual([100, 0, 80]);
});
it('soal lemah hilang setelah sering dijawab benar', () => {
  const f = mergeFacts({ '7 × 8': 2 }, { '7 × 8': 2, '1 + 1': -1 });
  expect(weakFacts(f)).toEqual(['7 × 8']);
  expect(mergeFacts(f, { '7 × 8': -4 })).toEqual({});
});
it('kemajuan perlu dua sesi', () => expect(progress([])).toBeNull());
