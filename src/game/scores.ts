import { API, call, post } from './api';
import { persist, save } from './storage';

export interface ScoreEntry {
  id: string;
  name: string;
  score: number;
  /** 1..5, atau 6 kalau tamat. */
  stage: number;
  /** Kecepatan monster. */
  difficulty: number;
  /** Tingkat soal. */
  level: number;
  /** Operasi tertinggi yang dipilih: 0 +, 1 −, 2 ×, 3 ÷. */
  ops: number;
  /** Median detik per jawaban. */
  seconds: number;
  accuracy: number;
  index: number;
  at: number;
}

export interface Board {
  entries: ScoreEntry[];
  /** true kalau datang dari server, false kalau hanya skor di browser ini. */
  online: boolean;
}

const TOP = 10;

const rank = (a: ScoreEntry[]) => [...a].sort((x, y) => y.score - x.score || x.at - y.at);

/** Kirim skor yang tertunda. Skor yang isinya ditolak server dibuang, sisanya dicoba lagi nanti. */
export async function flushScores(): Promise<void> {
  if (!API) return;
  for (const e of [...save.pending]) {
    if (!(await post('/scores', e))) return;
    save.pending = save.pending.filter((p) => p.id !== e.id);
    persist();
  }
}

export function submitScore(e: ScoreEntry): Promise<void> {
  // Sepuluh besar untuk tiap gabungan pengaturan, supaya setiap saringan tetap terisi.
  const count: Record<string, number> = {};
  save.scores = rank([...save.scores, e]).filter((s) => {
    const key = `${s.difficulty}${s.level}${s.ops}`;
    return (count[key] = (count[key] ?? 0) + 1) <= TOP;
  });
  if (API) save.pending = [...save.pending, e].slice(-50);
  persist();
  return flushScores();
}

/** Saringan papan skor; null = semua. */
export interface Filter {
  level: number | null;
  difficulty: number | null;
  ops: number | null;
}

export async function loadBoard(f: Filter): Promise<Board> {
  if (API) {
    const query = new URLSearchParams({ limit: String(TOP) });
    for (const k of ['level', 'difficulty', 'ops'] as const) if (f[k] !== null) query.set(k, String(f[k]));
    try {
      const body = (await (await call(`/scores?${query}`)).json()) as { scores: ScoreEntry[] };
      return { entries: body.scores, online: true };
    } catch {
      // Server tidak terjangkau: tampilkan skor lokal.
    }
  }
  return { entries: rank(save.scores.filter((s) => (['level', 'difficulty', 'ops'] as const).every((k) => f[k] === null || s[k] === f[k]))).slice(0, TOP), online: false };
}
