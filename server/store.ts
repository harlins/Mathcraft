/** Penyimpanan dan validasi: skor, permainan, hasil per stage, dan pemasangan PWA. */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface Score {
  id: string;
  name: string;
  score: number;
  /** 1..5, atau 6 kalau tamat. */
  stage: number;
  /** Kecepatan: 0 santai, 1 normal, 2 cepat. */
  difficulty: number;
  /** Tingkat soal 0..5. */
  level: number;
  /** Operasi tertinggi: 0 +, 1 −, 2 ×, 3 ÷. */
  ops: number;
  seconds: number;
  accuracy: number;
  index: number;
  at: number;
}

export const PLATFORMS = ['android', 'ios', 'web'] as const;
export const OUTCOMES = ['clear', 'dead', 'quit'] as const;
export const STAGE_COUNT = 5;
export const LEVEL_COUNT = 6;
/** Data lama dan game versi lama tidak menyebut tingkat soal; angkanya setara Kelas 4-6. */
const OLD_LEVEL = 2;
const MAX_EVENTS = 50;
/** Hari di dashboard dihitung menurut WIB. */
const WIB = 7 * 3_600_000;
const DAY = 86_400_000;
const HOUR = 3_600_000;

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null;
const num = (o: Row, k: string, min: number, max: number, int = true): number | null => {
  const n = o[k];
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max && (!int || Number.isInteger(n)) ? n : null;
};
const levelOf = (o: Row) => (o.level === undefined ? OLD_LEVEL : num(o, 'level', 0, LEVEL_COUNT - 1));
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{8,64}$/.test(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => list.find((x) => x === v) ?? null;

/** Validasi bentuk dan batas wajar. Mengembalikan null kalau ditolak. */
export function parseScore(o: unknown, now = Date.now()): Score | null {
  if (!isRow(o)) return null;
  const name = typeof o.name === 'string' ? o.name.trim().toUpperCase() : '';
  if (!/^[A-Z0-9 ._-]{1,12}$/.test(name) || !isId(o.id)) return null;
  const score = num(o, 'score', 0, 2_000_000), stage = num(o, 'stage', 1, STAGE_COUNT + 1), difficulty = num(o, 'difficulty', 0, 2), level = levelOf(o);
  const ops = num(o, 'ops', 0, 3), seconds = num(o, 'seconds', 0, 60, false), accuracy = num(o, 'accuracy', 0, 1, false), index = num(o, 'index', 0, 100);
  const at = num(o, 'at', 1_600_000_000_000, now + DAY);
  if (score === null || stage === null || difficulty === null || level === null || ops === null || seconds === null || accuracy === null || index === null || at === null) return null;
  return { id: o.id, name, score, stage, difficulty, level, ops, seconds, accuracy, index, at };
}

export interface StageStat {
  stage: number;
  plays: number;
  clear: number;
  dead: number;
  quit: number;
  /** Rata-rata percobaan yang cukup banyak jawabannya; null kalau belum ada. */
  perAnswer: number | null;
  accuracy: number | null;
  /** Rata-rata detik untuk menamatkan stage. */
  seconds: number | null;
}
export interface OpStat {
  op: number;
  solved: number;
  wrong: number;
  /** Rata-rata detik per jawaban benar. */
  seconds: number | null;
}
export interface PlatformStat {
  platform: (typeof PLATFORMS)[number];
  devices: number;
  runs: number;
  /** Permainan yang dibuka dari aplikasi terpasang. */
  pwaRuns: number;
  installs: number;
}
export interface Stats {
  /** 0 = sejak awal, 1 = 24 jam terakhir (bukan sejak tengah malam). */
  days: number;
  totals: { runs: number; devices: number; installs: number; finished: number; seconds: number };
  timeline: { unit: 'hour' | 'day' | 'month'; points: { key: string; runs: number }[] };
  stages: StageStat[];
  operations: OpStat[];
  platforms: PlatformStat[];
  /** Sepuluh besar per tingkat soal, dari TK sampai Kuliah. */
  leaderboards: Score[][];
}

export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS scores (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, stage INTEGER NOT NULL, difficulty INTEGER NOT NULL,
        ops INTEGER NOT NULL, seconds REAL NOT NULL, accuracy REAL NOT NULL, idx INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS scores_rank ON scores (score DESC, at ASC);
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, client TEXT NOT NULL, platform TEXT NOT NULL, pwa INTEGER NOT NULL,
        difficulty INTEGER NOT NULL, ops INTEGER NOT NULL, stage INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS runs_at ON runs (at);
      CREATE TABLE IF NOT EXISTS stages (
        run TEXT NOT NULL, stage INTEGER NOT NULL, client TEXT NOT NULL, difficulty INTEGER NOT NULL, ops INTEGER NOT NULL, outcome TEXT NOT NULL,
        seconds INTEGER NOT NULL, solved INTEGER NOT NULL, per_answer REAL NOT NULL, accuracy REAL NOT NULL, kills INTEGER NOT NULL,
        revives INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, stage));
      CREATE INDEX IF NOT EXISTS stages_at ON stages (at);
      CREATE TABLE IF NOT EXISTS answers (
        run TEXT NOT NULL, stage INTEGER NOT NULL, op INTEGER NOT NULL, solved INTEGER NOT NULL, wrong INTEGER NOT NULL,
        ms INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, stage, op));
      CREATE TABLE IF NOT EXISTS installs (client TEXT PRIMARY KEY, platform TEXT NOT NULL, at INTEGER NOT NULL);`);
    // Database dari sebelum ada tingkat soal: tambah kolomnya, baris lama dianggap Kelas 4-6.
    for (const table of ['scores', 'runs', 'stages'])
      if (!this.db.prepare(`PRAGMA table_info(${table})`).all().some((c) => (c as Row).name === 'level'))
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN level INTEGER NOT NULL DEFAULT ${OLD_LEVEL}`);
  }

  close() {
    this.db.close();
  }

  /** OR IGNORE: kiriman ulang dari browser yang sempat offline tidak dobel. */
  addScore(s: Score) {
    this.db.prepare('INSERT OR IGNORE INTO scores VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(s.id, s.name, s.score, s.stage, s.difficulty, s.ops, s.seconds, s.accuracy, s.index, s.at, s.level);
  }

  /** null = tidak disaring. */
  topScores(limit: number, difficulty: number | null = null, since = 0, ops: number | null = null, level: number | null = null): Score[] {
    return this.db.prepare('SELECT id, name, score, stage, difficulty, level, ops, seconds, accuracy, idx AS "index", at FROM scores WHERE at >= ? AND difficulty = coalesce(?, difficulty) AND ops = coalesce(?, ops) AND level = coalesce(?, level) ORDER BY score DESC, at ASC LIMIT ?').all(since, difficulty, ops, level, limit) as unknown as Score[];
  }

  /**
   * Simpan satu kiriman event dari satu perangkat. Event yang rusak dilewati;
   * null berarti amplopnya sendiri tidak valid.
   */
  addEvents(body: unknown, now = Date.now()): number | null {
    if (!isRow(body) || !isId(body.client) || !Array.isArray(body.events) || body.events.length > MAX_EVENTS) return null;
    const platform = oneOf(PLATFORMS, body.platform);
    if (!platform) return null;
    let saved = 0;
    this.db.exec('BEGIN');
    try {
      for (const e of body.events) if (isRow(e) && this.addEvent(body.client, platform, e, now)) saved++;
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return saved;
  }

  private addEvent(client: string, platform: string, e: Row, now: number): boolean {
    // Jam perangkat bisa meleset; jangan sampai ada permainan "di masa depan".
    const at = Math.min(now, num(e, 'at', 1_700_000_000_000, Number.MAX_SAFE_INTEGER) ?? now);
    if (e.type === 'install') {
      this.db.prepare('INSERT OR IGNORE INTO installs VALUES (?,?,?)').run(client, platform, at);
      return true;
    }
    const stage = num(e, 'stage', 1, STAGE_COUNT), difficulty = num(e, 'difficulty', 0, 2), level = levelOf(e), ops = num(e, 'ops', 0, 3);
    if (!isId(e.run) || stage === null || difficulty === null || level === null || ops === null) return false;
    if (e.type === 'play') {
      this.db.prepare('INSERT OR IGNORE INTO runs VALUES (?,?,?,?,?,?,?,?,?)').run(e.run, client, platform, e.pwa === true ? 1 : 0, difficulty, ops, stage, at, level);
      return true;
    }
    if (e.type !== 'stage') return false;
    const outcome = oneOf(OUTCOMES, e.outcome);
    const seconds = num(e, 'seconds', 0, 7200), solved = num(e, 'solved', 0, 5000), perAnswer = num(e, 'perAnswer', 0, 60, false), accuracy = num(e, 'accuracy', 0, 1, false);
    const kills = num(e, 'kills', 0, 1000), revives = num(e, 'revives', 0, 9);
    if (!outcome || seconds === null || solved === null || perAnswer === null || accuracy === null || kills === null || revives === null) return false;
    // Tab yang ditutup dilaporkan 'quit'. Kalau ternyata dibuka lagi dan diteruskan, hasil terakhir yang berlaku.
    const done = this.db.prepare(`INSERT INTO stages VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (run, stage) DO UPDATE SET
      outcome = excluded.outcome, seconds = excluded.seconds, solved = excluded.solved, per_answer = excluded.per_answer, accuracy = excluded.accuracy,
      kills = excluded.kills, revives = excluded.revives, at = excluded.at
      WHERE client = excluded.client AND at <= excluded.at`)
      .run(e.run, stage, client, difficulty, ops, outcome, seconds, solved, perAnswer, accuracy, kills, revives, at, level);
    // Rincian per operasi hanya ikut kalau hasil stage-nya memang diterima.
    if (done.changes && Array.isArray(e.byOp))
      e.byOp.slice(0, 4).forEach((r: unknown, op) => {
        if (!Array.isArray(r) || r.length !== 3 || !r.every((v) => Number.isInteger(v) && v >= 0 && v <= 50_000_000)) return;
        this.db.prepare('INSERT OR REPLACE INTO answers VALUES (?,?,?,?,?,?,?)').run(e.run as string, stage, op, r[0], r[1], r[2], at);
      });
    return true;
  }

  stats(days: number, now = Date.now()): Stats {
    const today = Math.floor((now + WIB) / DAY);
    // 24 jam terakhir: jam yang sedang berjalan dan 23 jam sebelumnya.
    const hour = Math.floor((now + WIB) / HOUR);
    const since = days === 1 ? (hour - 23) * HOUR - WIB : days > 0 ? (today - days + 1) * DAY - WIB : 0;
    const one = (sql: string) => this.db.prepare(sql).get(since) as Record<string, number>;
    const all = (sql: string) => this.db.prepare(sql).all(since) as Record<string, string | number | null>[];

    const runs = one('SELECT COUNT(*) AS n, COUNT(DISTINCT client) AS devices, MIN(at) AS first FROM runs WHERE at >= ?');
    const played = one(`SELECT TOTAL(seconds) AS seconds, COUNT(CASE WHEN stage = ${STAGE_COUNT} AND outcome = 'clear' THEN 1 END) AS finished FROM stages WHERE at >= ?`);

    const perStage = all(`SELECT stage, COUNT(*) AS plays, SUM(outcome = 'clear') AS clear, SUM(outcome = 'dead') AS dead, SUM(outcome = 'quit') AS quit,
      AVG(CASE WHEN solved >= 5 THEN per_answer END) AS perAnswer, AVG(CASE WHEN solved >= 5 THEN accuracy END) AS accuracy,
      AVG(CASE WHEN outcome = 'clear' THEN seconds END) AS seconds FROM stages WHERE at >= ? GROUP BY stage`) as unknown as StageStat[];
    const perOp = all('SELECT op, SUM(solved) AS solved, SUM(wrong) AS wrong, CASE WHEN SUM(solved) > 0 THEN SUM(ms) / 1000.0 / SUM(solved) END AS seconds FROM answers WHERE at >= ? GROUP BY op') as unknown as OpStat[];
    const perPlatform = all('SELECT platform, COUNT(DISTINCT client) AS devices, COUNT(*) AS runs, SUM(pwa) AS pwaRuns FROM runs WHERE at >= ? GROUP BY platform');
    const installs = all('SELECT platform, COUNT(*) AS n FROM installs WHERE at >= ? GROUP BY platform');
    const platforms = PLATFORMS.map((platform) => {
      const r = perPlatform.find((x) => x.platform === platform);
      return { platform, devices: Number(r?.devices ?? 0), runs: Number(r?.runs ?? 0), pwaRuns: Number(r?.pwaRuns ?? 0), installs: Number(installs.find((x) => x.platform === platform)?.n ?? 0) };
    });

    return {
      days,
      totals: { runs: runs.n, devices: runs.devices, installs: platforms.reduce((s, p) => s + p.installs, 0), finished: played.finished, seconds: played.seconds },
      timeline: days === 1 ? this.hourly(since, hour) : this.timeline(since, days || Math.max(7, today - Math.floor(((runs.first ?? now) + WIB) / DAY) + 1), today),
      stages: Array.from({ length: STAGE_COUNT }, (_, i) => perStage.find((s) => s.stage === i + 1) ?? { stage: i + 1, plays: 0, clear: 0, dead: 0, quit: 0, perAnswer: null, accuracy: null, seconds: null }),
      operations: [0, 1, 2, 3].map((op) => perOp.find((o) => o.op === op) ?? { op, solved: 0, wrong: 0, seconds: null }),
      platforms,
      leaderboards: Array.from({ length: LEVEL_COUNT }, (_, level) => this.topScores(10, null, since, null, level)),
    };
  }

  /** Permainan per jam selama 24 jam. Jam kosong tetap ada. */
  private hourly(since: number, last: number): Stats['timeline'] {
    const rows = this.db.prepare(`SELECT (at + ${WIB}) / ${HOUR} AS hour, COUNT(*) AS n FROM runs WHERE at >= ? GROUP BY hour`).all(since) as { hour: number; n: number }[];
    const count = new Map(rows.map((r) => [r.hour, r.n]));
    const points = Array.from({ length: 24 }, (_, i) => last - 23 + i).map((h) => ({ key: new Date(h * HOUR).toISOString().slice(0, 13), runs: count.get(h) ?? 0 }));
    return { unit: 'hour', points };
  }

  /** Permainan per hari, atau per bulan kalau rentangnya panjang. Hari kosong tetap ada. */
  private timeline(since: number, span: number, today: number): Stats['timeline'] {
    const unit = span > 92 ? 'month' : 'day', len = unit === 'day' ? 10 : 7;
    const rows = this.db.prepare(`SELECT substr(date((at + ${WIB}) / 1000, 'unixepoch'), 1, ${len}) AS key, COUNT(*) AS n FROM runs WHERE at >= ? GROUP BY key`).all(since) as { key: string; n: number }[];
    const count = new Map(rows.map((r) => [r.key, r.n]));
    const keys = new Set<string>();
    for (let d = today - span + 1; d <= today; d++) keys.add(new Date(d * DAY).toISOString().slice(0, len));
    return { unit, points: [...keys].map((key) => ({ key, runs: count.get(key) ?? 0 })) };
  }
}
