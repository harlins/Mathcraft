import { type Facts, type MathRecorder, type OpStats, type Session, MIN_SOLVED, mergeFacts, mergeOps, noOps } from './stats';
import { OLD_GRADE } from './math';
import type { ScoreEntry } from './scores';
import type { GameEvent } from './telemetry';

export interface Profile {
  sessions: Session[];
  ops: OpStats;
  /** Soal yang masih sering salah. */
  facts: Facts;
  /** Permainan yang belum selesai, disimpan setiap kali sebuah stage tamat. */
  resume?: Resume;
}

interface Save {
  player: string;
  /** Kecepatan monster: 0 santai, 1 normal, 2 cepat. */
  difficulty: number;
  /** Tingkat soal (besar angka), indeks ke GRADES; −1 = belum pernah memilih. */
  level: number;
  /** Operasi tertinggi: 0 +, 1 −, 2 ×, 3 ÷. */
  ops: number;
  muted: boolean;
  /** Stage tertinggi yang boleh dipilih (0-based). */
  unlocked: number;
  profiles: Record<string, Profile>;
  scores: ScoreEntry[];
  /** Skor yang belum terkirim ke server. */
  pending: ScoreEntry[];
  /** ID acak perangkat ini untuk statistik; dibuat saat event pertama. */
  client: string;
  /** Event statistik yang belum terkirim. */
  events: GameEvent[];
  /** Soal yang baru muncul, supaya permainan berikutnya memakai soal lain. */
  recent: string[];
  /** Sudah dipasang sebagai aplikasi dari browser ini. */
  installed: boolean;
}

const KEY = 'mathcraft/v1';
const MAX_SESSIONS = 300;

const blank = (): Save => ({ player: '', difficulty: 0, level: -1, ops: 0, muted: false, unlocked: 0, profiles: {}, scores: [], pending: [], client: '', events: [], recent: [], installed: false });

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function load(): Save {
  try {
    const s: Save = { ...blank(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>) };
    // Catatan dari sebelum ada tingkat soal.
    for (const p of Object.values(s.profiles)) for (const x of [...p.sessions, ...(p.resume ? [p.resume] : [])]) x.level ??= OLD_GRADE;
    for (const x of [...s.scores, ...s.pending]) x.level ??= OLD_GRADE;
    return s;
  } catch {
    return blank();
  }
}

export const save: Save = load();

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Mode privat / kuota penuh: permainan tetap jalan, hanya tidak tersimpan.
  }
}

/** Keadaan permainan di awal sebuah stage, supaya bisa diteruskan setelah update memuat ulang halaman. */
export interface Checkpoint {
  stage: number;
  run: string;
  score: number;
  hp: number;
  combo: number;
  credits: number;
}
/** Titik lanjut permanen. `stage` sama dengan jumlah stage berarti tinggal akhir cerita. */
export interface Resume extends Checkpoint {
  difficulty: number;
  level: number;
  ops: number;
}

const CHECKPOINT = 'mathcraft/lanjut';

/** true kalau berhasil disimpan. Memakai sessionStorage: hanya berlaku untuk tab ini. */
export function keepCheckpoint(c: Checkpoint): boolean {
  try {
    sessionStorage.setItem(CHECKPOINT, JSON.stringify(c));
    return true;
  } catch {
    return false;
  }
}

/** Ambil sekaligus hapus, jadi memuat ulang sendiri tidak mengulang stage dari titik ini. */
export function takeCheckpoint(): Checkpoint | null {
  try {
    const raw = sessionStorage.getItem(CHECKPOINT);
    sessionStorage.removeItem(CHECKPOINT);
    return raw ? (JSON.parse(raw) as Checkpoint) : null;
  } catch {
    return null;
  }
}

export const profile = (name = save.player): Profile => (save.profiles[name] ??= { sessions: [], ops: noOps(), facts: {} });

/** Simpan titik lanjut pemain ini dan buka stage berikutnya. */
export function keepResume(r: Resume, stages: number) {
  profile().resume = r;
  save.unlocked = Math.max(save.unlocked, Math.min(r.stage, stages - 1));
  persist();
}

/** Permainan sudah berakhir dan skornya dikirim: titik lanjutnya tidak berlaku lagi. */
export function dropResume(run: string) {
  const p = profile();
  if (p.resume?.run !== run) return;
  delete p.resume;
  persist();
}

export function recordSession(rec: MathRecorder, stage: number, difficulty: number, score: number): Session | null {
  const m = rec.metrics();
  if (m.solved < MIN_SOLVED) return null;
  const p = profile();
  const s: Session = { ...m, at: Date.now(), stage, difficulty, level: save.level, ops: save.ops, score };
  p.sessions.push(s);
  p.sessions = p.sessions.slice(-MAX_SESSIONS);
  p.ops = mergeOps(p.ops, rec.ops);
  p.facts = mergeFacts(p.facts, rec.facts);
  persist();
  return s;
}
