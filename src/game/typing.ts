/**
 * Aturan mengetik: murni logika, tanpa rendering, supaya mudah dites.
 *
 * - Tombol pertama mengenai SEMUA target yang jawabannya diawali tombol itu;
 *   tombol berikutnya menyaring sampai tinggal satu.
 * - Jawaban lengkap langsung menembak, tanpa Enter.
 * - Tombol salah menghapus jawaban yang sedang diketik, supaya menebak asal tidak menguntungkan.
 * - Backspace melepas kuncian sehingga bisa pindah target.
 */

export interface Typeable {
  readonly keys: string;
}

export type KeyResult<T> =
  | { type: 'miss'; /** Target yang progresnya hilang. */ lost: T[] }
  | { type: 'hit'; hits: T[]; dropped: T[]; completed: T | null };

export class TypingEngine<T extends Typeable> {
  buffer = '';
  candidates: T[] = [];

  get locked(): T | null {
    return this.candidates.length === 1 ? this.candidates[0] : null;
  }

  progressOf(t: T): number {
    return this.candidates.includes(t) ? this.buffer.length : 0;
  }

  press(key: string, active: readonly T[]): KeyResult<T> {
    const at = this.buffer.length;
    const hits = (at > 0 ? this.candidates : active).filter((t) => t.keys[at] === key);
    if (hits.length === 0) return { type: 'miss', lost: this.clear() };
    const dropped = this.candidates.filter((t) => !hits.includes(t));
    this.buffer += key;
    this.candidates = hits;
    const completed = hits.find((t) => t.keys.length === this.buffer.length) ?? null;
    if (completed) {
      dropped.push(...hits.filter((t) => t !== completed));
      this.clear();
    }
    return { type: 'hit', hits, dropped, completed };
  }

  clear(): T[] {
    const released = this.candidates;
    this.buffer = '';
    this.candidates = [];
    return released;
  }

  remove(t: T): void {
    if (!this.candidates.includes(t)) return;
    this.candidates = this.candidates.filter((c) => c !== t);
    if (this.candidates.length === 0) this.buffer = '';
  }
}

export const toKeys = (word: string): string => word.toUpperCase().replace(/[^A-Z0-9]/g, '');
