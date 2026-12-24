import { API, call, post } from './api';
import { persist, save } from './storage';

export interface ScoreEntry {
  id: string;
  name: string;
  score: number;
  /** 1..5, atau 6 kalau tamat. */
  stage: number;
  difficulty: number;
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
  save.scores = [...Array(12).keys()].flatMap((i) => rank([...save.scores, e].filter((s) => s.difficulty === i % 3 && s.ops === Math.floor(i / 3))).slice(0, 10));
  if (API) save.pending = [...save.pending, e].slice(-50);
  persist();
  return flushScores();
}

/** Saringan papan skor; null = semua. */
export interface Filter {
  difficulty: number | null;
  ops: number | null;
}

export async function loadBoard(f: Filter): Promise<Board> {
  if (API) {
    try {
      const body = (await (await call(`/scores?limit=${TOP}${f.difficulty === null ? '' : `&difficulty=${f.difficulty}`}${f.ops === null ? '' : `&ops=${f.ops}`}`)).json()) as { scores: ScoreEntry[] };
      return { entries: body.scores, online: true };
    } catch {
      // Server tidak terjangkau: tampilkan skor lokal.
    }
  }
  return { entries: rank(save.scores.filter((s) => (f.difficulty === null || s.difficulty === f.difficulty) && (f.ops === null || s.ops === f.ops))).slice(0, TOP), online: false };
}
