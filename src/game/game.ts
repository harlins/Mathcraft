import { AudioEngine } from '../engine/audio';
import { type Vec3, clamp, damp, dampAngle, lerp, mix3, rand, rgb, scale } from '../engine/math';
import type { Camera, PointLight, Post, Renderer } from '../engine/renderer';
import { CELL, Particles, letterCell } from '../engine/sprites';
import { Hud, type MenuItem, el } from '../ui/hud';
import { applyUpdate, canInstall, checkUpdate, install, isInstalledApp, updateReady } from '../pwa';
import { DIFFICULTY, GRADE_NAME, OPS_NAME, boardView, resultView, statsView, topView } from '../ui/stats-view';
import { type Arena, Basket, type Debris, Missile, Prop, Puddle, type Target, Monster } from './entities';
import { LOOKS, type LookName, drawHuman, drawMonster, drawSlateFP, restPose } from './models';
import { type Op, POINTS, QuestionPicker, type Tier, GRADES, OLD_GRADE, example } from './math';
import { type Board, type Filter, type ScoreEntry, flushScores, loadBoard, submitScore } from './scores';
import { type Encounter, LEVEL, type PropSpawn, STAGES, type Spawn } from './stages';
import { MathRecorder, weakFacts } from './stats';
import { type Checkpoint, type Resume, dropResume, keepCheckpoint, keepResume, newId, persist, profile, recordSession, save, takeCheckpoint } from './storage';
import { BOSS_QUOTES, CHAPTERS, ENDING, type Line, NAMES, type Speaker } from './story';
import { flushEvents, track } from './telemetry';
import { TypingEngine } from './typing';
import { type World, buildWorld } from './world';

const EYE = 1.62;
const FOV = 0.88;

class Aborted extends Error {}

interface Bullet {
  letter: number;
  from: Vec3;
  target: Target;
  t: number;
  land: () => void;
}

type View = 'title' | 'cutscene' | 'play' | 'ending';

export class Game implements Arena {
  readonly fx = new Particles();
  readonly audio = new AudioEngine();
  readonly hud: Hud;
  monsters: Monster[] = [];
  yaw = 0;
  half = 6;
  ceiling = 8;
  speed = 1;

  private world!: World;
  private view: View = 'title';
  private stage = 0;
  private time = 0;
  private origin: Vec3 = [0, 0, 0];
  private rail = 0;
  private railSpeed = 0;
  private targets: Target[] = [];
  private scenery: Prop[] = [];
  private puddles: Puddle[] = [];
  private debris: Debris[] = [];
  private bullets: Bullet[] = [];
  private flashes: { light: PointLight; life: number; max: number; c: Vec3 }[] = [];
  private typing = new TypingEngine<Target>();
  private picker = new QuestionPicker(Math.random, save.recent);
  private rec = new MathRecorder();
  private weak: string[] = [];
  /** Leaderboard terakhir, supaya menu tidak berkedip saat dibuka lagi. */
  private top: Board | null = null;
  private attacker: Monster | null = null;
  private attackRest = 0;

  private hp = 100;
  private score = 0;
  private combo = 0;
  private kills = 0;
  private credits = 0;
  /** ID permainan ini di statistik server. */
  private runId = '';
  private revives = 0;
  /** Waktu mulai stage yang sedang dimainkan; null kalau hasilnya sudah dilaporkan. */
  private stageStart: number | null = null;
  private down = false;
  private fighting = false;
  private paused = false;

  private shakeAmt = 0;
  private post: Post = { hurt: 0, white: 0, fade: 1, saturation: 1 };
  private fadeTo = 0;
  private look = 0;
  private pitch = 0;
  private press = { kick: 0 };
  private slate = document.createElement('canvas');
  private slateTex: WebGLTexture;
  private slateKey = '';
  private portraits: Partial<Record<Speaker, string>> = {};
  private talk: Speaker | null = null;
  private scene = { t: 0, walk: 0, runa: false, drink: 0 };

  private waits: { ok: () => boolean; res: () => void }[] = [];
  private run = new AbortController();

  constructor(private r: Renderer, ui: HTMLElement) {
    this.hud = new Hud(ui);
    this.hud.onLetter = (c) => this.letter(c);
    this.hud.onBackspace = () => this.backspace();
    this.hud.onPause = () => void this.pause();
    this.hud.onMenuKey = (ok) => (ok ? this.audio.blip() : this.audio.miss());
    this.audio.muted = save.muted;
    this.slate.width = 512;
    this.slate.height = 104;
    this.slateTex = r.gl.createTexture()!;
    this.paintPortraits();
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('pointerdown', () => this.audio.unlock());
    addEventListener('blur', () => void this.pause());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return checkUpdate();
      // Bisa jadi tabnya ditutup. Kalau ternyata diteruskan, hasil akhirnya menimpa laporan ini.
      this.reportStage(this.down ? 'dead' : 'quit', false);
      void this.pause();
    });
  }

  // ================================================================ alur utama

  async main() {
    const flush = () => {
      void flushScores();
      void flushEvents();
    };
    addEventListener('online', flush);
    flush();
    this.enterTitle();
    if (!save.player) await this.rename();
    // Ada titik lanjut kalau halaman baru saja dimuat ulang oleh update di antara dua stage.
    let back = takeCheckpoint();
    if (save.level < 0) {
      if (back) save.level = OLD_GRADE;
      else await this.guide();
    }
    for (;;) {
      const updated = back !== null;
      const pick = back ?? (await this.titleMenu());
      if (typeof pick !== 'number') back = pick;
      try {
        await this.campaign(typeof pick === 'number' ? pick : pick.stage, back, updated ? 'Game sudah diperbarui ke versi terbaru.' : 'Skormu dilanjutkan. Selamat datang kembali!');
      } catch (e) {
        if (!(e instanceof Aborted)) throw e;
      }
      back = null;
      if (updateReady()) await this.updateNow();
      this.enterTitle();
    }
  }

  private async rename() {
    save.player = await this.hud.askName(save.player);
    persist();
  }

  private load(stage: number, env?: 'fajar') {
    this.world?.dispose();
    this.stage = stage;
    this.world = buildWorld(this.r, STAGES[stage], env);
    this.half = this.world.path.half;
    this.ceiling = this.world.ceiling;
    this.fx.clear();
    this.clearArena();
    this.scenery = [];
    this.rail = 0;
    this.railSpeed = 0;
    this.look = this.pitch = 0;
    this.placeArena(0, true);
  }

  private enterTitle() {
    this.run = new AbortController();
    this.waits = [];
    this.view = 'title';
    this.fighting = this.down = false;
    this.hud.show(false);
    this.hud.hideTitle();
    this.load(0);
    this.post = { hurt: 0, white: 0, fade: 1, saturation: 1 };
    this.fadeTo = 0;
    this.audio.music('title');
  }

  private async titleMenu(): Promise<number | Resume> {
    for (;;) {
      const logo = el('h1', 'logo');
      logo.setAttribute('aria-label', 'MathCraft');
      const row = (cls: string, word: string) => el('span', cls, ...[...word].map((c, i) => {
        const k = el('span', '', c);
        k.style.setProperty('--i', String(i));
        return k;
      }));
      logo.append(row('caps', 'MATH'), row('caps craft', 'CRAFT'));
      const saved = profile().resume;
      const items: MenuItem<string>[] = [
        ...(saved ? [{ word: 'LANJUTKAN', value: 'resume', hint: `${saved.stage < STAGES.length ? `Stage ${saved.stage + 1}` : 'Akhir cerita'} · skor ${saved.score.toLocaleString('id-ID')}`, primary: true }] : []),
        { word: 'MULAI', value: 'start', hint: saved ? 'Dari stage 1' : `${GRADE_NAME[save.level]} · ${OPS_NAME[save.ops]}`, primary: !saved },
        ...(save.unlocked > 0 ? [{ word: 'PILIH STAGE', value: 'stage', hint: `Sampai stage ${save.unlocked + 1}` }] : []),
        ...(canInstall() ? [{ word: 'PASANG', value: 'install', hint: 'Jadikan aplikasi' }] : []),
        { word: 'TINGKAT', value: 'level', hint: GRADE_NAME[save.level] },
        { word: 'KECEPATAN', value: 'speed', hint: DIFFICULTY[save.difficulty] },
        { word: 'OPERASI', value: 'ops', hint: OPS_NAME[save.ops] },
        { word: 'KEMAJUAN', value: 'stats', hint: 'Indeks Hitung' },
        { word: 'RANKING', value: 'board', hint: 'Papan skor' },
        { word: 'GANTI NAMA', value: 'name', hint: save.player },
        { word: save.muted ? 'BUNYIKAN' : 'SENYAP', value: 'mute', hint: save.muted ? 'Suara mati' : 'Suara nyala' },
      ];
      const pick = await this.hud.choose('home', [logo, el('p', 'lead', 'Tambah, kurang, kali, bagi! Hitung soal di atas kepala monster, lalu ketik jawabannya.'), this.topBoard()], items);
      this.audio.unlock();
      this.audio.chime([76, 83]);
      if (pick === 'resume' && saved) {
        // Tingkat dan operasinya mengikuti permainan yang disimpan, supaya skornya tetap adil.
        save.difficulty = saved.difficulty;
        save.level = saved.level;
        save.ops = saved.ops;
        persist();
        return saved;
      }
      if (pick === 'start') return 0;
      if (pick === 'stage') {
        const s = await this.hud.choose('', [el('h2', '', 'Mulai dari mana?'), el('p', 'help', 'Skor dihitung dari nol di stage yang dipilih.')], [
          ...CHAPTERS.slice(0, save.unlocked + 1).map((c, i) => ({ word: c.word, value: i, hint: `Stage ${i + 1} · ${c.title}` })),
          { word: 'BALIK', value: -1, primary: true },
        ]);
        if (s >= 0) return s;
      } else if (pick === 'level') await this.changeGrade();
      else if (pick === 'speed') {
        save.difficulty = await this.hud.choose('', [el('h2', '', 'Kecepatan monster'), el('p', 'help', 'Santai cocok untuk pemula, dan untuk yang ingin berpikir tenang dengan angka besar.')], [
          { word: 'SANTAI', value: 0, hint: 'Maksimal 3 monster · skor ×1', primary: save.difficulty === 0 },
          { word: 'NORMAL', value: 1, hint: 'Maksimal 5 monster · skor ×1,5', primary: save.difficulty === 1 },
          { word: 'CEPAT', value: 2, hint: 'Maksimal 7 monster · skor ×2', primary: save.difficulty === 2 },
        ]);
        persist();
      } else if (pick === 'ops') {
        await this.hud.choose('', [el('h2', '', 'Operasi hitung'), el('p', 'help', 'Geser ke kanan untuk menambah jenis soal. Bos lebih sering memakai soal tersulit.'), this.hud.slider(OPS_NAME, save.ops, (v) => (save.ops = v))], [{ word: 'SIMPAN', value: 0, primary: true }]);
        persist();
      } else if (pick === 'install') {
        const manual = await install();
        if (manual) await this.hud.choose('', [el('h2', '', 'Pasang sebagai aplikasi'), el('p', '', manual), el('p', 'help', 'Setelah terpasang, game terbuka dari ikonnya dan tetap bisa dimainkan tanpa internet.')], [{ word: 'BALIK', value: 0, primary: true }]);
      } else if (pick === 'stats') {
        const p = profile();
        await this.hud.choose('wide', statsView(save.player, p.sessions, p.ops, p.facts), [{ word: 'BALIK', value: 0, primary: true }]);
      } else if (pick === 'board') await this.showBoard();
      else if (pick === 'name') await this.rename();
      else {
        save.muted = !save.muted;
        this.audio.setMuted(save.muted);
        persist();
      }
    }
  }

  /** Panduan singkat, sekali saja: tingkat dulu, lalu operasi dengan saran untuk tingkat itu. */
  private async guide() {
    await this.pickGrade([
      el('h2', '', `Halo, ${save.player}!`),
      el('p', '', 'Di sini kamu bisa berlatih tambah, kurang, kali, dan bagi.'),
      el('p', 'help', 'Langkah 1 dari 2: pilih besar angkanya. Dewasa dan lansia bebas pilih yang terasa menantang.'),
    ], (g) => g.ops);
    const { name, ops } = GRADES[save.level], words = ['TAMBAH', 'KURANG', 'KALI', 'BAGI'];
    save.ops = await this.hud.choose('', [
      el('h2', '', 'Pilih operasi'),
      el('p', 'help', `Langkah 2 dari 2: mau berlatih sampai mana? Untuk ${name}, kami sarankan ${words[ops]}. Semua bisa diubah lagi di menu.`),
    ], words.map((word, i) => ({ word, value: i, hint: `${OPS_NAME[i]}${i === 0 ? ' saja' : ''}, misalnya\u00a0${example(i as Op, 'small', save.level)}`, primary: i === ops })));
    persist();
  }

  /** Pilih besar angka; contohnya memakai operasi dari `op`. */
  private async pickGrade(content: Node[], op: (g: (typeof GRADES)[number]) => Op) {
    const now = Math.max(0, save.level);
    save.level = await this.hud.choose('grades', content,
      GRADES.map((g, i) => ({ word: g.name.toUpperCase(), value: i, hint: `${example(op(g), 'small', i)} · bos\u00a0${example(op(g), 'big', i)}`, primary: i === now })));
    persist();
  }

  /** Ganti tingkat dari menu. Operasinya tetap pilihan pemain, tetapi yang cocok ditawarkan. */
  private async changeGrade() {
    await this.pickGrade([el('h2', '', 'Pilih tingkat'), el('p', 'help', 'Menentukan besar angkanya. Dewasa dan lansia bebas pilih yang terasa menantang.')], () => save.ops as Op);
    const { name, ops } = GRADES[save.level];
    if (save.ops === ops) return;
    const more = ops > save.ops;
    save.ops = await this.hud.choose('', [
      el('h2', '', more ? `Aktifkan sampai ${['', 'pengurangan', 'perkalian', 'pembagian'][ops]}?` : 'Pakai operasi yang lebih mudah?'),
      el('p', 'help', `Sekarang operasinya ${OPS_NAME[save.ops]}. Untuk ${name}, kami sarankan ${OPS_NAME[ops]}.`),
    ], [
      { word: 'PAKAI SARAN', value: ops, hint: OPS_NAME[ops], primary: true },
      { word: 'TETAP', value: save.ops, hint: OPS_NAME[save.ops] },
    ]);
    persist();
  }

  private async showBoard(mine?: string) {
    const f: Filter = { level: null, difficulty: null, ops: null };
    const turn = (v: number | null, count: number) => (v === null ? 0 : v + 1 < count ? v + 1 : null);
    for (;;) {
      const next = await this.hud.choose('wide', boardView(await loadBoard(f), f, mine), [
        { word: 'TINGKAT', value: 'level', hint: f.level === null ? 'Semua' : GRADE_NAME[f.level] },
        { word: 'KECEPATAN', value: 'speed', hint: f.difficulty === null ? 'Semua' : DIFFICULTY[f.difficulty] },
        { word: 'OPERASI', value: 'ops', hint: f.ops === null ? 'Semua' : OPS_NAME[f.ops] },
        { word: 'BALIK', value: 'back', primary: true },
      ]);
      if (next === 'back') return;
      if (next === 'level') f.level = turn(f.level, GRADES.length);
      else if (next === 'speed') f.difficulty = turn(f.difficulty, LEVEL.length);
      else f.ops = turn(f.ops, OPS_NAME.length);
    }
  }

  /** Lima besar di layar menu. Menu tidak menunggu server. */
  private topBoard(): HTMLElement {
    const box = el('aside', 'topscore');
    const show = (b: Board) => box.replaceChildren(...topView(b, (e) => save.scores.some((s) => s.id === e.id)));
    if (this.top) show(this.top);
    void loadBoard({ level: null, difficulty: null, ops: null }).then((b) => show((this.top = b)));
    return box;
  }

  private async campaign(from: number, back: Checkpoint | null, welcome = '') {
    const lv = LEVEL[save.difficulty];
    this.score = this.combo = 0;
    this.hp = 100;
    this.credits = lv.credits;
    this.runId = newId();
    if (back) {
      this.runId = back.run;
      this.score = back.score;
      this.hp = back.hp;
      this.combo = back.combo;
      this.credits = back.credits;
      this.hud.toast(welcome);
    } else track({ type: 'play', run: this.runId, stage: from + 1, difficulty: save.difficulty, level: save.level, ops: save.ops, pwa: isInstalledApp() });
    for (let i = from; i < STAGES.length; i++) {
      // Yang baru saja dimuat ulang tidak dimuat ulang lagi, supaya tidak pernah berputar-putar.
      const resumed = back !== null && i === from;
      if (updateReady() && !resumed && keepCheckpoint({ stage: i, run: this.runId, score: this.score, hp: this.hp, combo: this.combo, credits: this.credits })) await this.updateNow();
      checkUpdate();
      await this.playStage(i);
      this.hp = this.rested();
    }
    await this.ending();
    await this.finishRun(STAGES.length + 1);
  }

  /** Nyawa di awal stage berikutnya. */
  private rested() {
    return Math.min(100, this.hp + 40);
  }

  private updateNow() {
    this.hud.title('Memperbarui game', 'Sebentar, lanjut otomatis');
    return applyUpdate();
  }

  private async playStage(i: number) {
    const def = STAGES[i], ch = CHAPTERS[i];
    await this.fade(1);
    this.load(i);
    this.speed = def.speed * LEVEL[save.difficulty].speed * GRADES[save.level].pace;
    this.rec = new MathRecorder(GRADES[save.level].ease);
    this.kills = 0;
    this.weak = weakFacts(profile().facts);
    const scoreAt = this.score;

    this.audio.music(def.env);
    this.hud.show(false);
    this.view = 'cutscene';
    this.scene = { t: 0, walk: 0, runa: false, drink: 0 };
    this.fadeTo = 0;
    this.hud.title(ch.title, `Stage ${i + 1} · ${ch.place}`);
    await this.wait(2.4);
    this.hud.hideTitle();
    await this.talkThrough(ch.intro);
    await this.fade(1);

    this.view = 'play';
    this.stageStart = this.time;
    this.revives = 0;
    this.rail = 0;
    this.placeArena(0, true);
    this.hud.show(true);
    this.fadeTo = 0;
    for (const e of def.encounters) {
      await this.travel(e.s);
      await this.fight(e);
    }
    await this.travel(def.boss.s);
    await this.bossFight();
    this.reportStage('clear');
    checkUpdate(); // terunduh selagi pemain membaca hasil

    await this.wait(1);
    this.hud.show(false);
    this.view = 'cutscene';
    this.scene = { t: 0, walk: 0, runa: i === STAGES.length - 1, drink: 0 };
    await this.talkThrough(ch.outro);
    await this.results(i, scoreAt);
  }

  /** Catat hasil stage ke statistik server. */
  private reportStage(outcome: 'clear' | 'dead' | 'quit', final = true) {
    if (this.stageStart === null) return;
    const m = this.rec.metrics();
    track({
      type: 'stage', run: this.runId, stage: this.stage + 1, difficulty: save.difficulty, level: save.level, ops: save.ops, outcome, seconds: Math.round(this.time - this.stageStart),
      solved: m.solved, perAnswer: Math.round(m.seconds * 10) / 10, accuracy: m.accuracy, kills: this.kills, revives: this.revives,
      byOp: this.rec.ops.map((o) => [o.n, o.err, Math.round(o.ms)]),
    });
    if (final) this.stageStart = null;
  }

  private async results(i: number, scoreAt: number) {
    const p = profile(), prev = p.sessions.at(-1) ?? null;
    const m = this.rec.metrics();
    const bonus = Math.round(m.accuracy * 200 * this.worth);
    this.score += bonus;
    const session = recordSession(this.rec, i, save.difficulty, this.score - scoreAt);
    // Sebelum layar hasil: tab boleh ditutup kapan saja sesudah ini.
    keepResume({ stage: i + 1, run: this.runId, score: Math.round(this.score), hp: this.rested(), combo: this.combo, credits: this.credits, difficulty: save.difficulty, level: save.level, ops: save.ops }, STAGES.length);
    const g = m.accuracy * 85 + Math.min(15, Math.max(0, 15 - m.seconds * GRADES[save.level].ease));
    const rank = g >= 92 ? 'S' : g >= 82 ? 'A' : g >= 70 ? 'B' : g >= 58 ? 'C' : 'D';
    this.audio.chime();
    await this.ask('', resultView(`Stage ${i + 1} selesai · bonus akurasi +${bonus.toLocaleString('id-ID')}`, { score: this.score, kills: this.kills, session, prev, facts: profile().facts, rank }), [
      { word: 'LANJUT', value: 0, primary: true, hint: i + 1 < STAGES.length ? `Berikutnya: ${CHAPTERS[i + 1].title}` : 'Lihat akhir cerita' },
    ]);
  }

  private async ending() {
    await this.fade(1);
    this.load(0, 'fajar');
    this.audio.music('fajar');
    this.view = 'ending';
    this.scene = { t: 0, walk: 0, runa: true, drink: 0 };
    this.fadeTo = 0;
    this.hud.title('Semua Angka Pulang', 'Negeri Kotak, tepat pukul 05.58');
    await this.wait(2.8);
    this.hud.hideTitle();
    await this.talkThrough(ENDING);
    this.hud.title('Tamat', 'Terima kasih sudah berhitung');
    await this.wait(3);
    this.hud.hideTitle();
  }

  /** Kirim skor lalu tampilkan papan skor. */
  private async finishRun(stage: number) {
    const last = profile().sessions.at(-1);
    const e: ScoreEntry = {
      id: newId(), name: save.player, score: Math.round(this.score), stage, difficulty: save.difficulty, level: save.level,
      ops: save.ops, seconds: Math.round((last?.seconds ?? 0) * 10) / 10, accuracy: last?.accuracy ?? 0, index: last?.index ?? 0, at: Date.now(),
    };
    dropResume(this.runId);
    await submitScore(e);
    await this.showBoard(e.id);
  }

  // ---------------------------------------------------------------- alat alur

  /** Tunggu sejumlah detik permainan, atau sampai syarat terpenuhi. Batal kalau pemain keluar. */
  private wait(until: number | (() => boolean)): Promise<void> {
    const signal = this.run.signal;
    if (signal.aborted) return Promise.reject(signal.reason);
    const end = typeof until === 'number' ? this.time + until : 0;
    const ok = typeof until === 'number' ? () => this.time >= end : until;
    return new Promise((res, rej) => {
      this.waits.push({ ok, res });
      signal.addEventListener('abort', () => rej(signal.reason), { once: true });
    });
  }

  private fade(to: number) {
    this.fadeTo = to;
    return this.wait(() => Math.abs(this.post.fade - to) < 0.02);
  }

  private async ask<T>(cls: string, content: (Node | string)[], items: MenuItem<T>[]): Promise<T> {
    const v = await this.hud.choose(cls, content, items);
    if (this.run.signal.aborted) throw this.run.signal.reason;
    return v;
  }

  private async talkThrough(lines: Line[]) {
    for (const l of lines) {
      this.talk = l.who;
      const skip = await this.hud.say(NAMES[l.who] ?? '', this.portraits[l.who] ?? '', l.text, this.run.signal, () => this.audio.blip()).finally(() => (this.talk = null));
      if (skip) break;
    }
  }

  private async pause() {
    if (this.paused || this.view !== 'play' || this.hud.menuOpen) return;
    this.paused = true;
    const kept = profile().resume;
    this.rec.idle();
    this.audio.suspend(true);
    const v = await this.hud.choose('', [el('h2', '', 'Dijeda'), el('p', 'help', 'Backspace melepas target yang terkunci.')], [
      { word: 'TERUSKAN', value: 'go', primary: true },
      { word: 'KELUAR', value: 'quit', hint: kept?.run === this.runId ? `Bisa dilanjutkan dari stage ${kept.stage + 1}` : 'Skor sesi ini tidak dikirim' },
    ]);
    this.paused = false;
    this.audio.suspend(false);
    if (v === 'quit') {
      this.reportStage('quit');
      this.run.abort(new Aborted());
    }
  }

  // ================================================================ pertempuran

  private placeArena(s: number, snap = false) {
    const a = this.world.path.smoothAt(s), ahead = this.world.path.at(s + 0.5);
    this.origin = [a.x, 0, a.z];
    const yaw = Math.atan2(ahead.dx, ahead.dz);
    if (snap) this.yaw = yaw;
    return yaw;
  }

  toWorld(lx: number, y: number, d: number): Vec3 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return [this.origin[0] + s * d - c * lx, y, this.origin[2] + c * d + s * lx];
  }

  private async travel(s: number) {
    this.hud.clearLabels();
    const target = Math.min(s, this.world.path.length);
    await this.wait(() => {
      const left = target - this.rail;
      this.railSpeed = damp(this.railSpeed, clamp(left * 1.6, 0, 7), 4, 1 / 60);
      return left < 0.08;
    });
    this.rail = target;
    this.railSpeed = 0;
    this.yaw = this.placeArena(this.rail);
  }

  private clearArena() {
    this.targets = [];
    this.monsters = [];
    this.puddles = [];
    this.debris = [];
    this.bullets = [];
    this.typing.clear();
    this.attacker = null;
    this.hud.clearLabels();
  }

  private activeKeys() {
    return this.targets.filter((t) => t.typeable).map((t) => t.keys);
  }

  private add(t: Target) {
    this.targets.push(t);
    if (t instanceof Monster) this.monsters.push(t);
  }

  /** Soal yang jawabannya tidak bentrok dengan target lain; null kalau sedang tidak ada. */
  private question(tier: Tier) {
    return this.picker.pick({ max: save.ops as Op, tier, grade: save.level, active: this.activeKeys(), typed: this.typing.buffer, weak: this.weak });
  }

  private spawn(s: Spawn): boolean {
    const q = this.question('small');
    if (!q) return false;
    const z = new Monster(s.kind, s.how, s.x, s.z, this);
    z.ask(q);
    this.add(z);
    return true;
  }

  private placeProps(list: PropSpawn[]) {
    this.scenery = [];
    for (const p of list) {
      const q = this.question('small');
      if (!q) continue;
      // Layar tegak lebih sempit: geser benda ke dalam supaya bentuknya terlihat utuh.
      const edge = Math.tan(FOV / 2) * (this.r.width / this.r.height) * p.z - 1.25;
      const prop = new Prop({ ...p, x: Math.sign(p.x) * Math.min(Math.abs(p.x), Math.max(1, edge)) }, q, this);
      this.add(prop);
      this.scenery.push(prop);
    }
  }

  private dropKit(): boolean {
    const q = this.question('small');
    if (!q) return false;
    this.add(new Basket(rand(-1.8, 1.8), 6.5, q, (at) => {
      this.hp = Math.min(100, this.hp + 35);
      this.audio.chime([67, 72, 76, 79]);
      this.hud.pop('+35 nyawa', this.r.project(at), 'heal');
    }));
    this.audio.chime([79, 84], 0.12);
    return true;
  }

  private async fight(e: Encounter) {
    this.placeProps(e.props ?? []);
    if (e.tip) this.hud.toast(e.tip);
    this.fighting = true;
    const queue = [...e.spawns].sort((a, b) => a.at - b.at);
    const max = LEVEL[save.difficulty].active;
    let clock = 0, last = this.time, since = 0, kit = e.kit ? 5 : Infinity;
    await this.wait(() => {
      clock += this.time - last;
      since += this.time - last;
      last = this.time;
      if (clock > kit && this.dropKit()) kit = Infinity;
      for (;;) {
        const alive = this.monsters.filter((z) => !z.dead).length;
        // Pemain cepat tidak dibiarkan menunggu: arena sepi = monster berikutnya masuk.
        const early = alive === 0 || (alive === 1 && since > 3);
        if (queue.length === 0 || alive >= max || (queue[0].at > clock && !early)) break;
        since = 0;
        clock = Math.max(clock, queue[0].at);
        if (!this.spawn(queue[0])) break;
        queue.shift();
      }
      return queue.length === 0 && this.monsters.length === 0 && !this.down;
    });
    await this.endFight();
  }

  private async bossFight() {
    const b = STAGES[this.stage].boss;
    this.audio.music('boss');
    this.placeProps(b.props);
    this.hud.title(NAMES[b.kind]!, BOSS_QUOTES[b.kind], 'bossname');
    this.shake(0.2);
    const boss = new Monster(b.kind, 'drop', 0, 15, this, b.lives, () => this.question('big'), b.throwEvery);
    this.add(boss);
    this.fighting = true;
    await this.wait(2.6);
    this.hud.hideTitle();
    let next = this.time + 4, kit = false;
    await this.wait(() => {
      this.hud.boss(boss.dead ? null : { name: NAMES[b.kind]!, hp: boss.hp, max: boss.maxHp });
      const minions = this.monsters.filter((z) => z !== boss && !z.dead).length;
      if (!boss.dead && this.time > next && minions < 2) {
        next = this.time + rand(6, 9) / this.speed;
        const x = rand(-1, 1) > 0 ? 3 : -3;
        this.spawn({ kind: b.minions[Math.floor(rand(b.minions.length))], how: 'side', x: this.half < 5 ? x * 0.6 : x, z: rand(9, 13), at: 0 });
      }
      if (!kit && boss.hp <= boss.maxHp / 2) kit = this.dropKit();
      if (boss.dead) for (const z of this.monsters) if (!z.dead) this.defeat(z, true);
      return boss.gone && this.monsters.length === 0 && !this.down;
    });
    this.score += 200 * this.worth;
    this.audio.music(STAGES[this.stage].env);
    this.audio.chime();
    await this.endFight();
  }

  private async endFight() {
    this.fighting = false;
    persist(); // termasuk soal yang baru muncul
    this.rec.idle();
    this.clearArena();
    await this.wait(0.5);
  }

  /** Kalahkan monster tanpa menjawab (ledakan, minion bos, lanjut main). */
  private defeat(z: Monster, blast: boolean) {
    if (z.dead || z.boss && !z.typeable) return;
    this.typing.remove(z);
    z.loseLife(this, blast);
    if (z.dead) this.reward(z);
  }

  private get mult() {
    return Math.min(5, 1 + Math.floor(this.combo / 10));
  }
  /** Pengali skor dari kecepatan dan tingkat soal. */
  private get worth() {
    return LEVEL[save.difficulty].points * GRADES[save.level].points;
  }
  /** Poin satu soal: operasi × kecepatan × tingkat × combo. */
  private points(t: Target) {
    return Math.round(POINTS[t.op] * this.worth * this.mult);
  }

  private reward(z: Monster) {
    this.kills++;
    const pts = this.points(z);
    this.score += pts;
    this.hud.pop(`+${pts}`, this.r.project(z.labelAt(this)));
  }

  // ---------------------------------------------------------------- layanan untuk entitas (Arena)

  slowAt(lx: number, d: number) {
    return this.puddles.some((p) => p.covers(lx, d)) ? 0.32 : 1;
  }
  shake(n: number) {
    this.shakeAmt = Math.min(1.2, this.shakeAmt + n);
  }
  claimAttack(z: Monster) {
    if (this.attacker || this.attackRest > 0 || this.down) return false;
    this.attacker = z;
    return true;
  }
  releaseAttack(z: Monster) {
    if (this.attacker !== z) return;
    this.attacker = null;
    this.attackRest = 0.9;
  }
  addDebris(d: Debris) {
    this.debris.push(d);
  }
  launch(from: Vec3, item: Missile['item']) {
    const q = this.targets.some((t) => t instanceof Missile && t.typeable) ? null : this.question('small');
    if (!q) return;
    const eye: Vec3 = this.toWorld(rand(-0.25, 0.25), EYE - 0.1, 0.5);
    this.add(new Missile(item, from, eye, 6 / Math.sqrt(this.speed), q));
  }
  hurt(amount: number, by: Target) {
    if (this.down) return;
    this.rec.missed(by);
    this.hp = Math.max(0, this.hp - amount * LEVEL[save.difficulty].damage);
    this.combo = 0;
    this.post.hurt = 1;
    this.shake(0.8);
    this.audio.hurt();
    if (this.hp <= 0) void this.knockout();
  }
  spill(lx: number, d: number) {
    const at = this.toWorld(lx * 0.45, 0, d);
    this.puddles.push(new Puddle(lx * 0.45, d, at));
    this.fx.emit(at[0], 0.4, at[2], { n: 22, cell: CELL.splat, color: [rgb(0xd88a1a), rgb(0xffc85a)], size: [0.12, 0.3], speed: [1.5, 5], gravity: 9, life: [0.5, 0.9], floor: true });
    this.audio.pour();
    this.hud.pop('Lengket! Jadi lambat', this.r.project([at[0], 1, at[2]]), 'oil');
    this.score += 10;
  }
  explode(lx: number, d: number) {
    const [x, y, z] = this.toWorld(lx, 0.7, d);
    this.fx.emit(x, y, z, { n: 26, cell: CELL.smoke, color: [rgb(0xff8a2a), rgb(0xffd23a), rgb(0xff4a1f)], size: [0.7, 1.7], grow: 1.5, speed: [2, 8], drag: 4, life: [0.3, 0.7], add: 0.6, spin: 2 });
    this.fx.emit(x, y + 0.4, z, { n: 14, cell: CELL.smoke, color: rgb(0x4a4252), size: [0.8, 1.5], grow: 2, speed: [1, 3.5], drag: 2, life: [0.8, 1.6], alpha: 0.7 });
    this.fx.emit(x, y, z, { cell: CELL.ring, color: rgb(0xfff0b0), size: [1.4, 1.4], grow: 7, life: [0.35, 0.35], add: 1 });
    this.fx.emit(x, y, z, { n: 24, cell: CELL.flare, color: rgb(0xffc04a), size: [0.2, 0.5], speed: [5, 12], gravity: 9, life: [0.4, 0.9], add: 1, floor: true });
    this.flashLight([x, 1.6, z], [60, 28, 8], 0.55, 17);
    this.post.white = 0.35;
    this.shake(1);
    this.audio.boom(1.2);
    let n = 0;
    for (const q of this.monsters)
      if (!q.dead && Math.hypot(q.lx - lx, q.d - d) < 5) {
        this.defeat(q, true);
        n++;
      }
    this.hud.pop(n > 1 ? `Duar! ${n} sekaligus` : 'Duar!', this.r.project([x, 1.8, z]), 'boom');
    this.score += n > 1 ? n * 10 : 0;
  }

  private flashLight(pos: Vec3, c: Vec3, life: number, radius: number) {
    this.flashes.push({ light: { pos, color: c, radius }, life, max: life, c });
  }

  /** Nyawa habis: tawarkan lanjut selama kredit masih ada. */
  private async knockout() {
    this.down = true;
    this.typing.clear();
    this.rec.idle();
    try {
      await this.wait(1.1);
      const deadline = performance.now() + 15_000;
      const count = el('b', 'count', '15');
      const again = this.credits > 0
        ? this.hud.choose('gameover', [el('h2', '', 'Waduh, kehabisan tenaga!'), el('p', 'help', `Sisa kredit: ${this.credits}`), count], [
            { word: 'BANGKIT', value: true, primary: true, hint: 'Lanjut dari sini' },
            { word: 'MENYERAH', value: false },
          ])
        : this.hud.choose('gameover', [el('h2', '', 'Game over'), el('p', 'help', 'Kredit habis. Minum dulu, lalu coba lagi.')], [{ word: 'SELESAI', value: false, primary: true }]);
      const timer = this.credits > 0
        ? setInterval(() => {
            const left = Math.ceil((deadline - performance.now()) / 1000);
            count.textContent = String(Math.max(0, left));
            if (left <= 0) [...document.querySelectorAll<HTMLButtonElement>('.gameover nav button')].at(-1)?.click();
          }, 200)
        : undefined;
      const go = await again;
      clearInterval(timer);
      if (go) {
        this.credits--;
        this.revives++;
        this.hp = 100;
        this.down = false;
        this.shake(0.8);
        this.post.white = 0.5;
        this.audio.boom(1);
        for (const z of this.monsters) if (!z.boss) this.defeat(z, true);
        return;
      }
      this.reportStage('dead');
      const i = this.stage;
      recordSession(this.rec, i, save.difficulty, Math.round(this.score));
      this.hud.show(false);
      await this.finishRun(i + 1);
      this.run.abort(new Aborted());
    } catch (e) {
      if (!(e instanceof Aborted)) throw e;
    }
  }

  // ================================================================ masukan

  private onKey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.audio.unlock();
    // Slider menerima panah sendiri; Enter tetap memilih tombol utama.
    if (e.target instanceof HTMLInputElement && (e.target.type !== 'range' || e.key.startsWith('Arrow'))) return;
    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    // Enter/Spasi pada tombol yang difokus lewat Tab: biarkan browser yang mengklik.
    if (e.target instanceof HTMLButtonElement && (k === 'Enter' || k === ' ')) return;
    if (k === 'Backspace' || k === ' ' || k === "'" || k === '/') e.preventDefault();
    if (e.repeat && k !== 'Backspace') return;
    if (/^[A-Z0-9]$/.test(k)) this.letter(k);
    else if (k === 'Backspace') this.backspace();
    else if (!this.hud.key(k) && k === 'Escape') void this.pause();
  }

  private backspace() {
    if (this.hud.menuOpen) return void this.hud.key('Backspace');
    if (this.typing.clear().length > 0) this.audio.blip();
  }

  private letter(c: string) {
    if (this.hud.key(c)) return;
    if (!this.fighting || this.down || this.paused || !/\d/.test(c)) return;
    const active = this.targets.filter((t) => t.typeable);
    if (active.length === 0) return;
    const r = this.typing.press(c, active);
    if (r.type === 'miss') {
      const near = this.monsters.filter((z) => z.typeable).sort((a, b) => a.d - b.d)[0];
      const meant = r.lost.length === 1 ? r.lost[0] : active.length === 1 ? active[0] : null;
      this.audio.miss();
      this.rec.missed(meant);
      this.combo = 0;
      (meant instanceof Monster ? meant : near)?.nudge();
      this.hud.wrong();
      return;
    }
    this.press.kick = 1;
    this.audio.shoot(this.combo);
    const from = this.muzzle();
    this.fx.emit(...from, { cell: CELL.flare, color: rgb(0xffe27a), size: [0.16, 0.24], life: [0.05, 0.08], add: 1 });
    this.flashLight(from, [5, 4, 1.5], 0.1, 7);
    if (r.completed) {
      r.completed.done = true;
      this.combo++;
      this.rec.solved(r.completed, performance.now());
    }
    for (const t of r.hits) {
      const done = t === r.completed;
      this.bullets.push({ letter: letterCell(c), from, target: t, t: 0, land: () => this.land(t, done) });
    }
  }

  private land(t: Target, done: boolean) {
    if (t.gone) return;
    if (!done) return t.hit(this);
    if (t instanceof Monster) {
      t.finish(this);
      if (t.dead) this.reward(t);
      else {
        const pts = this.points(t);
        this.score += pts;
        this.hud.pop(`Tepat! +${pts}`, this.r.project(t.labelAt(this)), 'boom');
      }
      return;
    }
    this.score += this.points(t);
    t.finish(this);
  }

  // ================================================================ per frame

  update(dt: number) {
    if (this.paused) return;
    this.time += dt;
    this.scene.t += dt;

    for (const w of [...this.waits])
      if (w.ok()) {
        this.waits = this.waits.filter((q) => q !== w);
        w.res();
      }

    if (this.view === 'play') {
      if (this.railSpeed > 0) {
        this.rail = Math.min(this.world.path.length, this.rail + this.railSpeed * dt);
        this.scene.walk += this.railSpeed * dt * 1.9;
      }
      const yaw = this.placeArena(this.rail);
      if (!this.fighting) this.yaw = dampAngle(this.yaw, yaw, 3.2, dt);
    }

    // Saat jatuh, dunia melambat supaya momennya terasa.
    const gdt = this.down ? dt * 0.12 : dt;
    this.attackRest -= gdt;
    // Prop tetap berjalan setelah arena dibersihkan, supaya ledakan atau barrel yang sedang jatuh tuntas.
    for (const t of new Set<Target>([...this.targets, ...this.scenery])) t.update(gdt, this);
    for (const t of this.targets) if (t.gone) this.typing.remove(t);
    this.targets = this.targets.filter((t) => !t.gone);
    this.monsters = this.monsters.filter((z) => !z.gone);
    this.scenery = this.scenery.filter((p) => !p.gone);
    for (const p of this.puddles) p.update(gdt);
    for (const d of this.debris) d.update(gdt, this.fx);
    this.debris = this.debris.filter((d) => d.life > 0);
    for (const b of this.bullets) {
      b.t += dt / 0.075;
      if (b.t >= 1) b.land();
    }
    this.bullets = this.bullets.filter((b) => b.t < 1);
    this.fx.update(gdt);
    const eye = this.camera().eye;
    this.world.ambience(this.fx, eye, dt, this.time);
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter((f) => f.life > 0);

    if (this.fighting && !this.down && this.targets.some((t) => t.typeable)) this.rec.ready(performance.now());

    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.4);
    this.press.kick = Math.max(0, this.press.kick - dt * 10);
    const low = this.view === 'play' && this.hp < 26 ? 0.16 + Math.sin(this.time * 5) * 0.08 : 0;
    this.post.hurt = Math.max(low, this.post.hurt - dt * 1.7);
    this.post.white = Math.max(0, this.post.white - dt * 2.2);
    this.post.fade = this.fadeTo > this.post.fade ? Math.min(this.fadeTo, this.post.fade + dt * 2.6) : Math.max(this.fadeTo, this.post.fade - dt * 1.8);
    this.post.saturation = damp(this.post.saturation, this.down ? 0.15 : 1.08, 5, dt);

    // Pandangan condong ke target yang terkunci atau yang paling mendesak.
    const focus = this.typing.locked ?? this.monsters.filter((z) => !z.dead).sort((a, b) => b.threat() - a.threat())[0];
    const aim = focus && this.fighting ? Math.atan2(focus.lx, Math.max(3, focus.d)) * 0.3 : 0;
    this.look = damp(this.look, aim, 3.5, dt);
    this.pitch = damp(this.pitch, focus instanceof Monster && focus.boss && this.fighting ? 0.075 : 0, 3, dt);

    if (this.view === 'play') this.hud.update({ player: save.player, hp: this.hp, score: this.score, combo: this.combo, mult: this.mult, stage: `Stage ${this.stage + 1} · ${CHAPTERS[this.stage].title}` });
  }

  private camera(): Camera {
    const t = this.time;
    if (this.view === 'play') {
      const walking = clamp(this.railSpeed / 5), w = this.scene.walk;
      const sh = this.shakeAmt * this.shakeAmt;
      const bob = Math.abs(Math.sin(w)) * 0.07 * walking;
      const eye = this.toWorld(Math.sin(w) * 0.05 * walking + Math.sin(t * 0.9) * 0.02 + rand(-1, 1) * sh * 0.09, EYE + bob + Math.sin(t * 1.7) * 0.012 + rand(-1, 1) * sh * 0.09, 0);
      const a = this.look + Math.sin(t * 0.6) * 0.006 + rand(-1, 1) * sh * 0.02;
      const drop = this.down ? 0.35 : 0;
      const f = this.toWorld(Math.sin(a) * 10, EYE - 0.55 + this.pitch * 10 + drop * 6, Math.cos(a) * 10);
      return { eye: [eye[0], eye[1] - drop * 1.6, eye[2]], target: f, roll: Math.sin(w) * 0.008 * walking + (this.down ? 0.3 : 0) + rand(-1, 1) * sh * 0.02, fov: FOV };
    }
    // Kamera cerita: di depan pahlawan, bergerak perlahan.
    const wide = this.r.width / this.r.height > 1.1;
    const title = this.view === 'title';
    const s = this.scene.t;
    const dist = (title ? 3.1 : 3.4) - Math.min(s * 0.03, 0.5), side = title ? (wide ? 0.6 : 0) : Math.sin(s * 0.12) * 0.7 + 0.9;
    const at = this.stand();
    const c = Math.cos(at.yaw), n = Math.sin(at.yaw);
    const local = (x: number, y: number, z: number): Vec3 => [at.pos[0] + c * x + n * z, y, at.pos[2] - n * x + c * z];
    const pan = title ? (wide ? -0.62 : 0) : wide ? (this.scene.runa ? 0.45 : -0.35) : 0.1;
    return { eye: local(side, 1.42 + Math.sin(t * 0.4) * 0.04, dist), target: local(pan, title ? (wide ? 1.02 : 0.6) : 0.95, 0), roll: 0, fov: wide ? 0.85 : 1.1 };
  }

  /** Tempat berdiri Nara pada adegan cerita; menghadap balik ke arah kamera. */
  private stand(): { pos: Vec3; yaw: number } {
    const a = this.world.path.smoothAt(this.view === 'cutscene' && this.rail > 5 ? this.rail - 6 : this.view === 'ending' ? 22 : 13);
    const yaw = Math.atan2(a.dx, a.dz) + Math.PI;
    return { pos: [a.x, 0, a.z], yaw };
  }

  private muzzle(): Vec3 {
    const inv = this.r.view;
    // Titik pemancar slate pada ruang kamera → dunia (rotasi view transpos).
    const p: Vec3 = [0, -Math.tan(FOV / 2) * 0.7, -1], e = this.camera().eye;
    return [0, 1, 2].map((i) => e[i] + inv[i * 4] * p[0] + inv[i * 4 + 1] * p[1] + inv[i * 4 + 2] * p[2]) as Vec3;
  }

  render() {
    const r = this.r, t = this.time;
    const cam = this.camera();
    r.beginFrame();
    const pen = r.pen;
    this.world.draw(pen, t);

    if (this.view === 'play') {
      for (const p of this.puddles) p.draw(r.penFx);
      for (const q of this.targets) if (!(q instanceof Prop)) q.draw(pen, this);
      for (const p of this.scenery) p.draw(pen);
      for (const d of this.debris) d.draw(pen);
      this.drawSlate(cam);
    } else this.drawScene();

    for (const b of this.bullets) {
      const to = b.target.aimAt(this), u = clamp(b.t), p = mix3(b.from, to, u);
      const size = lerp(0.16, 0.5, u);
      r.sprite(p[0], p[1], p[2], size * 2.2, rgb(0xffc84a), 0.7, 0, CELL.glow, 1);
      r.sprite(p[0], p[1], p[2], size, scale(rgb(0xfffbe0), 2.4), 1, 0, b.letter, 0.4);
      const q = mix3(b.from, to, Math.max(0, u - 0.18));
      r.sprite(q[0], q[1], q[2], size * 1.4, rgb(0xff9a3a), 0.5, 0, CELL.glow, 1);
    }
    this.fx.draw(r);

    const lights = [...this.flashes.map((f) => ({ ...f.light, color: scale(f.c, f.life / f.max) })), ...this.world.lights];
    // Lampu isi supaya wajah terbaca di adegan cerita.
    if (this.view !== 'play') lights.unshift({ pos: [cam.eye[0], cam.eye[1] + 0.9, cam.eye[2]], color: [1, 0.9, 0.8], radius: 9 });
    // Cahaya layar slate menerangi monster di depan pemain.
    else for (const [d, k] of [[2.5, 1.1], [9.5, 2.2]]) lights.unshift({ pos: this.toWorld(0, 3, d), color: [k, k, k * 1.05], radius: 10 });
    r.render(cam, this.world.atmos, lights, this.post, t);
    if (this.view === 'play' && this.fighting && !this.down) this.hud.labels(this.targets, this.typing, r, (q) => q.labelAt(this));
    else this.hud.clearLabels();
  }

  private drawSlate(cam: Camera) {
    const r = this.r;
    r.setCamera(cam);
    const v = r.view;
    // Matriks kamera → dunia, supaya papan tulis menempel di layar.
    const world = new Float32Array([v[0], v[4], v[8], 0, v[1], v[5], v[9], 0, v[2], v[6], v[10], 0, cam.eye[0], cam.eye[1], cam.eye[2], 1]);
    const p = r.penFx.reset(world);
    const walk = clamp(this.railSpeed / 5), w = this.scene.walk, kick = this.press.kick;
    const key = `${this.typing.buffer}|${this.typing.locked?.label ?? ''}|${Math.floor(this.time * 2) % 2}`;
    if (key !== this.slateKey) {
      this.slateKey = key;
      this.paintSlate();
      r.texture(this.slate, this.slateTex);
    }
    // Setengah tinggi dan lebar layar pada jarak papan. Papan paling lebar tiga perempat layar
    // dan paling tinggi sekitar sepertujuh layar.
    const Z = 0.77, H = Math.tan(cam.fov / 2) * Z, W = H * (r.width / r.height);
    const bw = Math.min(W * 1.5, H * 1.12), bh = bw * 0.25;
    p.move(Math.sin(w) * 0.004 * walk, -H * 0.97 + bh / 2 + Math.abs(Math.sin(w)) * 0.004 * walk - kick * 0.004, -Z);
    drawSlateFP(p, bw, bh, kick);
    const q = new Float32Array(p.m);
    for (let i = 0; i < 3; i++) {
      q[i] *= bw * 0.94;
      q[4 + i] *= bh * 0.76;
    }
    r.quads.push({ m: q, tex: this.slateTex, rect: [0, 0, 1, 1], glow: 1.15 });
  }

  private paintSlate() {
    const g = this.slate.getContext('2d')!;
    g.fillStyle = '#23443c';
    g.fillRect(0, 0, 512, 104);
    g.textBaseline = 'middle';
    const buf = this.typing.buffer, lock = this.typing.locked;
    g.fillStyle = '#9ac8b0';
    if (!buf) {
      g.textAlign = 'center';
      g.font = '52px "Jersey 10", sans-serif';
      g.fillText('ketik jawabannya', 256, 54);
      return;
    }
    // Satu baris: soal dan jawabannya berdampingan.
    const ask = lock ? `${lock.label} = ` : '';
    g.textAlign = 'left';
    g.font = '82px "Jersey 10", sans-serif';
    // Soal tiga angka bisa lebih lebar dari papannya.
    const wide = g.measureText(`${ask}${buf}_`).width;
    if (wide > 480) g.font = `${Math.floor((82 * 480) / wide)}px "Jersey 10", sans-serif`;
    const a = g.measureText(ask).width, x = 256 - (a + g.measureText(`${buf}_`).width) / 2;
    g.fillText(ask, x, 54);
    g.fillStyle = '#fff3d6';
    g.fillText(buf + (Math.floor(this.time * 2) % 2 ? '_' : ''), x + a, 54);
  }

  // ---------------------------------------------------------------- adegan cerita

  private drawScene() {
    const pen = this.r.pen, t = this.time;
    const { pos, yaw } = this.stand();
    const at = (x: number, z: number, turn = 0) => pen.reset().move(...pos).ry(yaw).move(x, 0, z).ry(turn);
    const typing = this.view === 'title' ? 1 : this.talk === 'nara' ? 0.3 : 0;
    at(0, 0, this.view === 'title' ? 0.12 : 0.25);
    drawHuman(pen, 'nara', { t, typing, talk: this.talk === 'nara' ? 1 : 0, walk: 0, stride: 0 });
    if (this.scene.runa) {
      at(0.95, -0.15, 0.05);
      drawHuman(pen, 'runa', { t: t + 3, typing: 0, talk: this.talk === 'runa' ? 1 : 0, walk: 0, stride: 0 });
    }
    if (this.view === 'title') {
      const crowd: [LookName, number, number][] = [['gumpal', -2.1, -2.6], ['kecambah', 1.5, -2.9], ['kelap', -0.9, -4.2], ['uap', 2.9, -4.4], ['krikil', 0.6, -5.8], ['arang', -3.3, -5], ['detik', 3.9, -6.6], ['kertas', -1.8, -7.2], ['gigil', 2.1, -8], ['sisa', -4.2, -8]];
      crowd.forEach(([k, x, z], i) => {
        const p = restPose();
        p.t = t + i * 7;
        p.walk = t * 3 + i;
        p.stride = 0.7;
        p.arms = 0.75 + Math.sin(t + i) * 0.2;
        p.jaw = 0.4 + Math.sin(t * 2 + i) * 0.3;
        if (k === 'kecambah') p.squash = Math.max(0, Math.sin(t * 5));
        at(x + Math.sin(t * 0.5 + i) * 0.15, z);
        if (k === 'kecambah') pen.move(0, Math.max(0, -Math.sin(t * 5)) * 0.35, 0);
        drawMonster(pen, LOOKS[k], p);
      });
    } else if (this.view === 'ending') {
      const nap: [LookName, number, number, number][] = [['gumpal', -1.6, -2.2, 0.8], ['arang', 1.9, -2, -0.9], ['detik', 0.3, -3.4, 1.6], ['krikil', -2.7, -4.2, -0.4], ['uap', 2.6, -4.6, 2.2], ['kecambah', -0.7, -5.4, 0.3], ['bosNol', 0.9, -8, 1.2]];
      nap.forEach(([k, x, z, a], i) => {
        const p = restPose();
        p.t = 0.4;
        p.fall = 1;
        p.arms = 0.1;
        p.lean = 0;
        p.jaw = 0.3 + Math.sin(t * 1.6 + i) * 0.25;
        at(x, z, a).move(0, 0.35 * LOOKS[k].height, 0);
        drawMonster(pen, LOOKS[k], p);
        const m = pen.reset().move(...pos).ry(yaw).move(x, 0, z).m;
        for (let q = 0; q < 3; q++) {
          const u = (t * 0.35 + i * 0.37 + q / 3) % 1;
          this.r.sprite(m[12] + Math.sin(u * 6 + i) * 0.15, 0.7 + u * 1.3, m[14], 0.16 + u * 0.24, rgb(0xffffff), Math.sin(u * Math.PI), 0, letterCell('Z'), 0);
        }
      });
    }
  }

  /** Potret dialog dirender sekali dari model 3D yang sama. */
  private paintPortraits() {
    const r = this.r;
    const q = r.quality;
    r.quality = 1 / Math.min(devicePixelRatio || 1, 1.5);
    r.resize(240, 240);
    const atmos = {
      sunDir: [0.5, 0.8, 0.9] as Vec3, sun: [0.62, 0.6, 0.55] as Vec3, ambSky: [0.42, 0.42, 0.7] as Vec3, ambGround: [0.4, 0.22, 0.3] as Vec3, rim: [0.2, 0.2, 0.35] as Vec3,
      fog: rgb(0x5a2f7a), fogParams: [0.0001, 1, 0] as Vec3, skyTop: rgb(0x3a1f6a), skyHorizon: rgb(0x8a3f8a), moonDir: [0, -1, 0] as Vec3, moonSize: 0.01, moon: [0, 0, 0] as Vec3, stars: 0, clouds: 0, exposure: 1,
    };
    const who: Speaker[] = ['nara', 'runa', 'bosAkar', 'bosGeode', 'bosTungku', 'bosKulkas', 'bosNol'];
    for (const w of who) {
      r.beginFrame();
      let h = 1.5;
      if (w === 'nara' || w === 'runa') drawHuman(r.pen, w, { t: 2.4, typing: 0, talk: 0.3, walk: 0, stride: 0 });
      else {
        const p = restPose();
        p.t = 0.4;
        p.lean = 0.1;
        p.jaw = 0.7;
        drawMonster(r.pen, LOOKS[w], p);
        h = 0.75 * LOOKS[w].top * LOOKS[w].height;
      }
      const k = w === 'nara' || w === 'runa' ? 1 : 0.95 * LOOKS[w].height;
      r.render({ eye: [0.5 * k, h + 0.12 * k, 1.75 * k], target: [0, h - 0.06 * k, 0], roll: 0.04, fov: 0.62 }, atmos, [], { hurt: 0, white: 0, fade: 0, saturation: 1.05 }, 0);
      this.portraits[w] = (r.gl.canvas as HTMLCanvasElement).toDataURL('image/png');
    }
    r.quality = q;
  }

}
