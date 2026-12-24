import { describe, expect, it } from 'vitest';
import { MIX, type Op, type Question, QuestionPicker, type Tier, clashes, questions } from '../src/game/math';
import { TypingEngine } from '../src/game/typing';

const OPS: Op[] = [0, 1, 2, 3], TIERS: Tier[] = ['small', 'big'];

describe('soal', () => {
  it('jawabannya benar, bulat, dan tidak negatif', () => {
    for (const op of OPS) for (const tier of TIERS) for (const q of questions(op, tier)) {
      const [a, , b] = q.label.split(' '), x = Number(a), y = Number(b);
      expect(Number(q.keys)).toBe([x + y, x - y, x * y, x / y][op]);
      expect(q.keys).toMatch(/^\d{1,3}$/);
    }
  });
  it('peluang operasi berjumlah satu dan tidak melewati slider', () => {
    for (const t of TIERS) MIX[t].forEach((m, max) => {
      expect(m.reduce((s, v) => s + v, 0)).toBeCloseTo(1);
      expect(m.slice(max + 1).every((v) => v === 0)).toBe(true);
    });
  });
});

describe('QuestionPicker', () => {
  it('sepuluh soal aktif tidak pernah bentrok, dan operasinya tidak melewati slider', () => {
    for (const max of OPS) for (const tier of TIERS) for (let i = 0; i < 100; i++) {
      const p = new QuestionPicker(), active: string[] = [];
      for (let k = 0; k < 10; k++) {
        const q = p.pick({ max, tier, active });
        if (!q) break;
        expect(q.op).toBeLessThanOrEqual(max);
        expect(active.some((a) => clashes(a, q.keys))).toBe(false);
        active.push(q.keys);
      }
      expect(active.length).toBeGreaterThanOrEqual(7);
    }
  });
  it('menghindari awalan yang sedang diketik', () => {
    for (let i = 0; i < 200; i++) expect(new QuestionPicker().pick({ max: 0, tier: 'small', active: ['12'], typed: '1' })!.keys[0]).not.toBe('1');
  });
  it('mengembalikan null kalau semua awalan terpakai', () => {
    expect(new QuestionPicker().pick({ max: 3, tier: 'small', active: [...'0123456789'] })).toBeNull();
  });
  it('bos lebih sering memakai operasi tersulit daripada monster kecil', () => {
    const share = (tier: Tier) => Array.from({ length: 1500 }, () => new QuestionPicker().pick({ max: 3, tier, active: [] })!).filter((q) => q.op >= 2).length / 1500;
    expect(share('big')).toBeGreaterThan(share('small') + 0.4);
  });
});

describe('TypingEngine', () => {
  const q = (keys: string): Question => ({ label: keys, keys, op: 0 });
  const a = q('12'), b = q('15'), c = q('2'), all = [a, b, c];
  it('digit kedua menentukan target dan menembak tanpa Enter', () => {
    const e = new TypingEngine<Question>();
    expect(e.press('1', all)).toMatchObject({ hits: [a, b], completed: null });
    // 2 di tengah jawaban tidak mengenai monster berjawaban 2
    expect(e.press('2', all)).toMatchObject({ hits: [a], dropped: [b], completed: a });
    expect(e.press('2', all)).toMatchObject({ completed: c });
  });
  it('salah ketik menghapus jawaban', () => {
    const e = new TypingEngine<Question>();
    e.press('1', all);
    expect(e.press('9', all)).toEqual({ type: 'miss', lost: [a, b] });
    expect(e.buffer).toBe('');
  });
});
