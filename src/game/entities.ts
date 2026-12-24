import type { AudioEngine } from '../engine/audio';
import { type Vec3, clamp, damp, lerp, rand, rgb, smooth } from '../engine/math';
import { PAT, type Pen } from '../engine/pen';
import { CELL, type Particles } from '../engine/sprites';
import type { Op, Question } from './math';
import { type Look, type LookName, LOOKS, type Pose, type Throw, drawBasket, drawChunk, drawMonster, drawThrow, restPose } from './models';
import type { Entrance, PropSpawn } from './stages';

/**
 * Entitas arena memakai koordinat lokal kamera: lx = ke kanan, d = jarak ke depan.
 */
export interface Arena {
  readonly half: number;
  readonly ceiling: number;
  readonly yaw: number;
  readonly fx: Particles;
  readonly audio: AudioEngine;
  /** Pengali kecepatan dari stage dan tingkat kesulitan. */
  readonly speed: number;
  readonly monsters: readonly Monster[];
  toWorld(lx: number, y: number, d: number): Vec3;
  /** 1 = normal, kurang dari itu kalau menginjak oli. */
  slowAt(lx: number, d: number): number;
  /** by = target yang tidak sempat dijawab. */
  hurt(amount: number, by: Target): void;
  shake(amount: number): void;
  /** Hanya satu monster boleh menerkam dalam satu waktu. */
  claimAttack(z: Monster): boolean;
  releaseAttack(z: Monster): void;
  launch(from: Vec3, item: Missile['item']): void;
  addDebris(d: Debris): void;
  explode(lx: number, d: number): void;
  spill(lx: number, d: number): void;
}

export abstract class Target {
  label = '';
  keys = '';
  op: Op = 0;
  /** Katanya sudah selesai diketik; tidak bisa jadi target lagi. */
  done = false;
  /** Boleh dihapus dari arena. */
  gone = false;
  lx = 0;
  d = 0;
  y = 0;
  abstract readonly style: 'monster' | 'boss' | 'missile' | 'kit' | 'gas' | 'oil';

  ask(q: Question) {
    this.label = q.label;
    this.keys = q.keys;
    this.op = q.op;
  }
  /** 0 aman … 1 hampir mengenai pemain. */
  threat(): number {
    return 0;
  }
  get typeable(): boolean {
    return !this.done && this.keys.length > 0;
  }
  abstract labelAt(a: Arena): Vec3;
  /** Titik yang dituju peluru huruf. */
  abstract aimAt(a: Arena): Vec3;
  abstract hit(a: Arena): void;
  abstract finish(a: Arena): void;
  abstract update(dt: number, a: Arena): void;
  abstract draw(p: Pen, a: Arena): void;
}

const sparks = (fx: Particles, [x, y, z]: Vec3, n: number, l: Look) => {
  fx.emit(x, y, z, { n, cell: CELL.star, color: [rgb(l.accent), rgb(0xffe27a), rgb(l.main)], size: [0.08, 0.22], speed: [1.5, 4.5], life: [0.35, 0.75], gravity: 9, floor: true, spin: 5 });
  fx.emit(x, y, z, { cell: CELL.flare, color: rgb(0xfff2a0), size: [0.9, 1.2], grow: 0.4, life: [0.09, 0.13], add: 1 });
};
export const poof = (fx: Particles, [x, y, z]: Vec3, n = 9, size = 1, color = rgb(0xe9e4f2)) =>
  fx.emit(x, y, z, { n, cell: CELL.smoke, color, size: [0.4 * size, 0.8 * size], grow: 1.7, speed: [0.6 * size, 2.2 * size], drag: 3, life: [0.4, 0.8], alpha: 0.85, spin: 1 });

// ---------------------------------------------------------------- monster

interface Trait {
  speed: number;
  damage: number;
  /** Jeda antar lompatan ke depan, detik; 0 = tidak melompat. */
  leap: number;
  hop?: boolean;
  throws?: Throw;
}
const base: Trait = { speed: 1, damage: 14, leap: 0 };
const boss: Trait = { speed: 0.55, damage: 26, leap: 0 };
export const TRAITS: Record<LookName, Trait> = {
  gumpal: base,
  kecambah: { ...base, hop: true },
  krikil: { ...base, speed: 0.7, damage: 20 },
  kelap: { ...base, speed: 1.4, damage: 11 },
  arang: { ...base, throws: 'bara' },
  uap: { ...base, speed: 0.85, leap: 7 },
  gigil: { ...base, speed: 1.1, leap: 6 },
  sisa: { ...base, speed: 0.75, damage: 18 },
  kertas: { ...base, speed: 1.3, damage: 11 },
  detik: { ...base, speed: 1.5, leap: 6 },
  bosAkar: boss,
  bosGeode: { ...boss, throws: 'kristal' },
  bosTungku: { ...boss, throws: 'bara' },
  bosKulkas: { ...boss, throws: 'es' },
  bosNol: { ...boss, throws: 'angka' },
};

type State = 'enter' | 'walk' | 'air' | 'stagger' | 'windup' | 'lunge' | 'bite' | 'throw' | 'dead';
const G = 17;

export class Monster extends Target {
  readonly style: 'monster' | 'boss';
  readonly look: Look;
  readonly trait: Trait;
  readonly pose: Pose = restPose();
  /** Nyawa bos; monster biasa selalu 1. */
  hp = 1;
  maxHp = 1;
  state: State = 'enter';
  private timer = 0;
  private vy = 0;
  private vd = 0;
  private vx = 0;
  private slot: number;
  private leapIn: number;
  private throwIn: number;
  private from = 0;
  private flash = 0;
  private spin = 0;
  private landed: (() => void) | null = null;
  private deadFor = 0;
  private waiting = false;

  constructor(readonly kind: LookName, private how: Entrance, lx: number, dist: number, a: Arena, lives = 0, private next: () => Question | null = () => null, private throwEvery = 5) {
    super();
    this.look = LOOKS[kind];
    this.trait = TRAITS[kind];
    this.style = lives > 0 ? 'boss' : 'monster';
    if (lives > 0) this.hp = this.maxHp = lives;
    const reach = a.half - 0.7;
    this.slot = clamp(lx, -reach, reach);
    this.lx = this.slot;
    this.d = dist;
    this.leapIn = this.trait.leap * rand(0.6, 1.2);
    this.throwIn = rand(1.5, 3);
    this.pose.t = rand(20);
    this.pose.side = Math.random() < 0.5 ? -1 : 1;
    if (how === 'walk') this.d = dist + 9;
    else if (how === 'rise') {
      this.y = -2 * this.look.height;
      this.timer = 1;
    } else if (how === 'drop') {
      this.y = a.ceiling + (this.boss ? 5 : 0);
      this.vy = -2;
      this.pose.arms = 2;
    } else {
      this.lx = Math.sign(lx || 1) * (a.half + 1.4);
      this.jump(0.85, 0, (this.slot - this.lx) / 0.85);
      poof(a.fx, a.toWorld(this.lx * 0.85, 1, this.d), 7);
      a.audio.groan();
    }
  }

  get boss() {
    return this.style === 'boss';
  }
  private get reach() {
    return this.boss ? 4.6 : 2.7;
  }
  get dead() {
    return this.state === 'dead';
  }

  /** Soal bos berikutnya; dicoba lagi tiap frame kalau belum ada jawaban yang aman. */
  private renew() {
    const q = this.next();
    if (!q) return;
    this.ask(q);
    this.done = false;
    this.waiting = false;
  }

  threat() {
    if (this.dead) return 0;
    if (this.state === 'windup' || this.state === 'lunge' || this.state === 'bite') return 1;
    return clamp(1 - (this.d - this.reach) / 6.5);
  }

  headY() {
    return this.look.top * this.look.height;
  }
  labelAt(a: Arena): Vec3 {
    return a.toWorld(this.lx, Math.max(this.y, -0.6) + this.headY() + 0.2, this.d);
  }
  aimAt(a: Arena): Vec3 {
    return a.toWorld(this.lx, Math.max(0.3, this.y + 1.05 * this.look.height), this.d);
  }

  private jump(time: number, dist: number, vx = 0) {
    this.state = 'air';
    this.vy = (G * time) / 2;
    this.vd = -dist / time;
    this.vx = vx;
  }

  hit(a: Arena) {
    if (this.dead) return;
    this.pose.side = Math.random() < 0.5 ? -1 : 1;
    this.pose.stagger = this.boss ? 0.45 : 1;
    this.flash = 1;
    sparks(a.fx, this.aimAt(a), this.boss ? 8 : 6, this.look);
    a.audio.splat();
    if (this.boss) {
      this.d += 0.07;
      // Bos tidak bisa dibatalkan sepenuhnya, hanya diperlambat.
      if (this.state === 'windup') this.timer += 0.16;
      return;
    }
    if (this.state === 'enter') return;
    a.releaseAttack(this);
    this.d += 0.2;
    if (this.state === 'air') {
      this.vd = 1;
      this.vx = 0;
      return;
    }
    this.state = 'stagger';
    this.timer = 0.42;
  }

  /** Salah jawab: monster maju sedikit. */
  nudge() {
    if (this.state === 'walk') this.d = Math.max(this.reach, this.d - 0.4);
  }

  /** Satu jawaban benar = satu nyawa. */
  finish(a: Arena) {
    this.loseLife(a, false);
  }

  loseLife(a: Arena, blast: boolean) {
    if (this.dead) return;
    this.hit(a);
    this.hp--;
    if (this.hp > 0) {
      this.done = true;
      a.releaseAttack(this);
      this.pose.stagger = 1.3;
      this.chunks(a, 3, 0.8);
      // Terpental lebih rendah kalau plafonnya pendek, supaya kepala tidak menembusnya.
      const room = clamp(a.ceiling - 2 * this.look.height, 0.15, 1.05);
      this.jump(Math.sqrt((8 * room) / G), -2.6);
      this.landed = () => {
        a.shake(0.35);
        a.audio.thud();
        this.waiting = true;
      };
      a.audio.boom(0.7);
      return;
    }
    this.done = true;
    a.releaseAttack(this);
    this.state = 'dead';
    this.chunks(a, this.boss ? 12 : 5, blast ? 1.6 : 1);
    if (blast) {
      this.vy = rand(5, 7);
      this.vd = rand(1, 4);
      this.vx = this.lx > 0 ? 2 : -2;
      this.spin = rand(3, 6);
    }
    a.audio.kill();
  }

  private chunks(a: Arena, n: number, power: number) {
    const h = this.headY();
    for (let i = 0; i < n; i++) a.addDebris(new Debris(i, this.look, a.toWorld(this.lx + rand(-0.3, 0.3), this.y + rand(0.3, 1) * h, this.d), a.yaw, power));
  }

  update(dt: number, a: Arena) {
    const o = this.pose;
    o.t += dt;
    o.stagger = Math.max(0, o.stagger - dt * 2.8);
    o.squash = Math.max(0, o.squash - dt * 4);
    this.flash = Math.max(0, this.flash - dt * 7);
    o.hold = 'none';

    if (this.state === 'dead') return this.updateDead(dt, a);
    if (this.waiting || (this.boss && !this.label)) this.renew();

    const slow = a.slowAt(this.lx, this.d);
    const v = this.trait.speed * a.speed * slow;
    let arms = 0.6, jaw = 0.25 + Math.sin(o.t * 3) * 0.15, stride = 0, lean = 0.22;
    this.timer -= dt;

    switch (this.state) {
      case 'enter':
        if (this.how === 'walk') {
          this.d -= Math.max(4, v) * dt;
          o.walk += dt * 9;
          stride = 1;
          if (this.d <= this.from || this.d < 15) this.state = 'walk';
        } else if (this.how === 'rise') {
          this.y += 2 * this.look.height * dt;
          arms = 2;
          jaw = 0.8;
          const [x, , z] = a.toWorld(this.lx, 0, this.d);
          if (Math.random() < dt * 30) a.fx.emit(x, 0.1, z, { n: 2, cell: CELL.smoke, color: rgb(0x7a6248), size: [0.15, 0.35], speed: [1, 2.4], dir: [0, 1, 0], spread: 0.6, gravity: 7, life: [0.4, 0.7], area: [0.3, 0, 0.3] });
          if (this.y >= 0) {
            this.y = 0;
            this.state = 'walk';
          }
        } else {
          this.vy -= G * dt;
          this.y += this.vy * dt;
          arms = 2;
          jaw = 1;
          if (this.y <= 0) this.land(a);
        }
        break;

      case 'walk': {
        const jitter = 0.65 + 0.35 * Math.sin(o.walk);
        if (this.trait.hop) {
          stride = 0;
          this.leapIn -= dt * a.speed;
          o.squash = Math.max(o.squash, clamp(0.35 - this.leapIn) * 1.6);
          if (this.d > this.reach && this.leapIn <= 0) {
            this.leapIn = this.boss ? 1.5 : 0.75;
            this.jump(0.55, Math.min((this.boss ? 1.5 : 2.2) * slow, this.d - this.reach + 0.05));
            break;
          }
        } else if (this.d > this.reach) {
          this.d -= v * jitter * dt;
          o.walk += dt * (3.2 + v * 2.6) / Math.sqrt(this.look.height);
          stride = 1;
          this.leapIn -= dt;
          if (this.trait.leap > 0 && this.leapIn <= 0 && this.d > 5.5 && slow === 1) {
            this.leapIn = this.trait.leap * rand(0.8, 1.3);
            a.audio.groan();
            this.jump(0.62, Math.min(3, this.d - 3.2));
            break;
          }
        }
        // Geser menjauh dari tetangga supaya kata tidak bertumpuk.
        let push = (this.slot * clamp(this.d / 9, 0.35, 1) - this.lx) * 0.8;
        for (const q of a.monsters) {
          if (q === this || q.dead) continue;
          const dx = this.lx - q.lx, dd = this.d - q.d;
          if (Math.abs(dx) < 1.3 && Math.abs(dd) < 1.6) push += (dx >= 0 ? 1 : -1) * (1.3 - Math.abs(dx)) * 1.8;
        }
        this.lx = clamp(this.lx + push * dt, -a.half + 0.6, a.half - 0.6);
        if (this.trait.throws) {
          this.throwIn -= dt;
          if (this.throwIn <= 0 && this.d > this.reach + 1 && this.d < 16) {
            this.throwIn = (this.boss ? this.throwEvery : 6.5) * rand(0.85, 1.2);
            this.state = 'throw';
            this.timer = 0.65;
            break;
          }
        }
        if (this.d <= this.reach && a.claimAttack(this)) {
          this.state = 'windup';
          this.timer = this.boss ? 1.5 : 0.85;
          a.audio.groan();
        }
        break;
      }

      case 'throw':
        arms = 2;
        jaw = 0.9;
        o.hold = this.trait.throws!;
        if (this.timer <= 0) {
          a.launch(a.toWorld(this.lx - 0.3, this.y + 1.9 * this.look.height, this.d - 0.3), this.trait.throws!);
          this.state = 'walk';
        }
        break;

      case 'air':
        this.vy -= G * dt;
        this.y += this.vy * dt;
        this.d = Math.max(1.2, this.d + this.vd * dt);
        this.lx += this.vx * dt;
        arms = 1.5;
        jaw = 1;
        lean = 0.45;
        if (this.y <= 0 && this.vy < 0) this.land(a);
        break;

      case 'stagger':
        arms = 0.3;
        jaw = 0.9;
        if (this.timer <= 0) this.state = 'walk';
        break;

      case 'windup':
        arms = 2;
        jaw = 1;
        lean = -0.12 + Math.sin(o.t * 40) * 0.03;
        if (this.timer <= 0) {
          this.state = 'lunge';
          this.timer = 0.3;
          this.from = this.d;
          a.audio.scare();
        }
        break;

      case 'lunge': {
        const u = 1 - clamp(this.timer / 0.3);
        this.d = lerp(this.from, this.boss ? 2.6 : 1.15, u * u);
        this.y = Math.sin(u * Math.PI * 0.6) * (this.boss ? 0 : 0.28);
        arms = 1.3;
        jaw = 1.3;
        lean = 0.35;
        if (this.timer <= 0) {
          a.hurt(this.trait.damage, this);
          this.state = 'bite';
          this.timer = 0.38;
        }
        break;
      }

      case 'bite':
        arms = 1.3 + Math.sin(o.t * 50) * 0.3;
        jaw = 0.7 + Math.sin(o.t * 45) * 0.6;
        lean = 0.35;
        if (this.timer <= 0) {
          a.releaseAttack(this);
          this.jump(0.75, -(this.boss ? 6 : 5.5));
        }
        break;
    }

    o.arms = damp(o.arms, arms, 12, dt);
    o.jaw = damp(o.jaw, jaw, 16, dt);
    o.stride = damp(o.stride, stride, 8, dt);
    o.lean = damp(o.lean, lean, 10, dt);
  }

  private land(a: Arena) {
    const hard = this.boss || this.state === 'enter';
    this.y = 0;
    this.vy = this.vd = this.vx = 0;
    this.pose.squash = 1;
    this.state = 'walk';
    if (hard) {
      a.shake(this.boss ? 0.7 : 0.12);
      poof(a.fx, a.toWorld(this.lx, 0.15, this.d), this.boss ? 18 : 7, this.boss ? 2 : 1, rgb(0xcfc4b4));
      if (this.boss) a.audio.boom(0.8);
      else a.audio.thud();
    }
    const f = this.landed;
    this.landed = null;
    f?.();
  }

  private updateDead(dt: number, a: Arena) {
    this.deadFor += dt;
    this.vy -= G * dt;
    this.y = Math.max(0, this.y + this.vy * dt);
    if (this.y > 0) {
      this.d += this.vd * dt;
      this.lx += this.vx * dt;
    }
    this.pose.fall = this.spin ? this.deadFor * this.spin : smooth((this.deadFor - 0.12) / 0.45);
    const end = this.boss ? 2 : 0.95;
    if (this.boss && Math.random() < dt * 9) {
      const [x, y, z] = a.toWorld(this.lx + rand(-1, 1), rand(0.5, 3), this.d + rand(-1, 1));
      poof(a.fx, [x, y, z], 5, 1.4);
      a.fx.emit(x, y, z, { n: 6, cell: CELL.star, color: rgb(0xffd23a), size: [0.2, 0.4], speed: [2, 6], gravity: 6, life: [0.6, 1.2], spin: 5 });
      a.audio.boom(0.4);
    }
    if (this.deadFor > end) {
      poof(a.fx, a.toWorld(this.lx, 0.4, this.d + 0.5), this.boss ? 26 : 10, this.boss ? 2.4 : 1);
      this.gone = true;
    }
  }

  draw(p: Pen, a: Arena) {
    const [x, y, z] = a.toWorld(this.lx, this.y, this.d);
    // Selalu menghadap pemain, juga saat dekat dan di samping.
    const yaw = a.yaw + Math.PI - Math.atan2(this.lx, Math.max(this.d, 0.8));
    p.reset().move(x, y, z).ry(yaw);
    p.flash = this.flash;
    if (this.boss && this.state === 'windup') {
      p.tint = [0.9, 0.05, 0.05];
      p.tintAmount = 0.25 + Math.sin(this.pose.t * 24) * 0.2;
    }
    drawMonster(p, this.look, this.pose);
    p.flash = 0;
    p.tint = null;
  }
}

// ---------------------------------------------------------------- potongan tubuh

export class Debris {
  life = rand(1.1, 1.8);
  private v: Vec3;
  private r = 0;
  private vr = rand(6, 12);
  constructor(private i: number, private look: Look, private p: Vec3, private yaw: number, power: number) {
    // Terlempar menjauhi pemain.
    const f = rand(-1, 3) * power, s = rand(-2.5, 2.5) * power;
    this.v = [Math.sin(yaw) * f + Math.cos(yaw) * s, rand(3, 5.5) * power, Math.cos(yaw) * f - Math.sin(yaw) * s];
  }
  update(dt: number, fx: Particles) {
    this.life -= dt;
    this.v[1] -= 13 * dt;
    for (let i = 0; i < 3; i++) this.p[i] += this.v[i] * dt;
    this.r += this.vr * dt;
    const floor = 0.14 * this.look.height;
    if (this.p[1] < floor) {
      this.p[1] = floor;
      this.v = [this.v[0] * 0.6, Math.abs(this.v[1]) * 0.45, this.v[2] * 0.6];
      this.vr *= 0.55;
    }
    if (this.life <= 0) poof(fx, this.p, 2, 0.5);
  }
  draw(p: Pen) {
    p.reset().move(...this.p).ry(this.yaw + this.i).rx(-this.r).size(this.look.height * Math.min(1, this.life * 3));
    drawChunk(p, this.look, this.i);
  }
}

// ---------------------------------------------------------------- lemparan

export class Missile extends Target {
  readonly style = 'missile';
  private t = 0;
  private spin = 0;
  private away: Vec3 | null = null;
  private pos: Vec3;
  constructor(readonly item: Throw, private from: Vec3, private to: Vec3, private time: number, q: Question) {
    super();
    this.ask(q);
    this.pos = [...from];
  }
  threat() {
    return clamp(this.t / this.time) * 0.9 + 0.1;
  }
  labelAt(): Vec3 {
    return [this.pos[0], this.pos[1] + 0.35, this.pos[2]];
  }
  aimAt(): Vec3 {
    return this.pos;
  }
  hit() {}
  finish(a: Arena) {
    this.done = true;
    this.t = 0;
    this.away = [rand(-5, 5), rand(4, 7), 0];
    const [x, y, z] = this.pos;
    a.fx.emit(x, y, z, { n: 7, cell: CELL.star, color: rgb(0xffe27a), size: [0.12, 0.26], speed: [1, 4], life: [0.3, 0.6], spin: 6 });
    a.audio.splat();
  }
  update(dt: number, a: Arena) {
    this.t += dt;
    this.spin += dt * 9;
    if (this.away) {
      const f = a.toWorld(0, 0, 1), o = a.toWorld(0, 0, 0);
      this.away[1] -= 14 * dt;
      this.pos = [this.pos[0] + (f[0] - o[0]) * 9 * dt + this.away[0] * dt, this.pos[1] + this.away[1] * dt, this.pos[2] + (f[2] - o[2]) * 9 * dt];
      if (this.t > 1) this.gone = true;
      return;
    }
    const u = this.t / this.time;
    for (let i = 0; i < 3; i++) this.pos[i] = lerp(this.from[i], this.to[i], u);
    this.pos[1] += Math.sin(u * Math.PI) * 1.1;
    this.d = 12 * (1 - u);
    if (u >= 1) {
      a.hurt(10, this);
      poof(a.fx, this.pos, 5, 0.5);
      this.done = this.gone = true;
    }
  }
  draw(p: Pen) {
    p.reset().move(...this.pos).ry(this.spin * 0.6).rx(this.spin).size(1.25);
    drawThrow(p, this.item);
  }
}

// ---------------------------------------------------------------- keranjang buah

export class Basket extends Target {
  readonly style = 'kit';
  private t = 0;
  constructor(lx: number, d: number, q: Question, private onHeal: (at: Vec3) => void) {
    super();
    this.ask(q);
    this.lx = lx;
    this.d = d;
    this.y = 7;
  }
  labelAt(a: Arena): Vec3 {
    return a.toWorld(this.lx, this.y + 0.45, this.d);
  }
  aimAt(a: Arena): Vec3 {
    return a.toWorld(this.lx, this.y, this.d);
  }
  hit(a: Arena) {
    const [x, y, z] = this.aimAt(a);
    a.fx.emit(x, y, z, { n: 5, cell: CELL.star, color: rgb(0xa8ffc8), size: [0.1, 0.22], speed: [1, 3], life: [0.3, 0.6], spin: 4 });
  }
  finish(a: Arena) {
    this.done = this.gone = true;
    const at = this.aimAt(a);
    a.fx.emit(...at, { n: 16, cell: CELL.heart, color: [rgb(0xff5a7a), rgb(0x7affb0)], size: [0.18, 0.36], speed: [1.5, 4], life: [0.6, 1.1], drag: 2, upright: true });
    this.onHeal(at);
  }
  update(dt: number, a: Arena) {
    this.t += dt;
    this.y = damp(this.y, 1.45 + Math.sin(this.t * 2.4) * 0.1, 2.2, dt);
    if (this.t > 22) {
      this.done = this.gone = true;
      poof(a.fx, this.aimAt(a), 6, 0.7);
    }
  }
  draw(p: Pen, a: Arena) {
    // Berkedip menjelang hilang.
    if (this.t > 19 && Math.sin(this.t * 18) < -0.2) return;
    p.reset().move(...a.toWorld(this.lx, this.y, this.d)).ry(a.yaw + Math.PI);
    drawBasket(p, this.t);
    if (this.y > 1.7) {
      p.part('hemi', 0xff6a7a, 0, 1.0, 0, 1.3, 0.9, 1.3);
      for (const s of [-1, 1]) p.rod(0xffffff, [s * 0.35, 0.25, 0], [s * 0.55, 1, 0], 0.012, { line: 0 });
    }
  }
}

// ---------------------------------------------------------------- tabung gas & toples madu

/** Gambar piksel kecil di permukaan depan benda; titik berarti kosong. */
function icon(p: Pen, rows: readonly string[], y: number, z: number, u: number) {
  rows.forEach((line, r) => [...line].forEach((c, i) => {
    if (c !== '.') p.part('box', INK[c], (i - (line.length - 1) / 2) * u, y + ((rows.length - 1) / 2 - r) * u, z, u * 1.02, u * 1.02, 0.014, { line: 0, glow: c === 'k' ? 0 : 0.3 });
  }));
}
const INK: Record<string, number> = { r: 0xe8401f, o: 0xff9a1f, y: 0xffe04a, k: 0x22222a, b: 0x9ad8f0 };
const FLAME = ['..r..', '.rr..', '.rrr.', 'rorrr', 'rooor', '.oyo.'];
const BEE = ['..bb...', '.bbbb..', 'ykykyk.', 'ykykykk', 'ykykyk.'];

export class Prop extends Target {
  readonly style: 'gas' | 'oil';
  private t = 0;
  private wobble = 0;
  /** Posisi dan arah tetap di dunia: prop yang tersisa tertinggal saat pemain berjalan ke arena berikutnya. */
  private readonly at: Vec3;
  private readonly yaw: number;
  constructor(readonly def: PropSpawn, q: Question, a: Arena) {
    super();
    this.style = def.type;
    this.lx = def.x;
    this.d = def.z;
    this.at = a.toWorld(def.x, 0, def.z);
    this.yaw = a.yaw;
    this.ask(q);
  }
  labelAt(): Vec3 {
    return [this.at[0], 1.6, this.at[2]];
  }
  aimAt(): Vec3 {
    return [this.at[0], 0.6, this.at[2]];
  }
  hit(a: Arena) {
    this.wobble = 1;
    const [x, y, z] = this.aimAt();
    a.fx.emit(x, y, z, { n: 6, cell: CELL.flare, color: rgb(0xffd27a), size: [0.15, 0.35], speed: [2, 4], gravity: 8, life: [0.15, 0.35], add: 1 });
  }
  finish(a: Arena) {
    this.done = true;
    this.t = 0;
    if (this.style === 'oil') a.spill(this.lx, this.d);
  }
  update(dt: number, a: Arena) {
    this.t += dt;
    this.wobble = Math.max(0, this.wobble - dt * 3);
    if (this.done && this.style === 'gas' && this.t > 0.14 && !this.gone) {
      this.gone = true;
      a.explode(this.lx, this.d);
    }
  }
  draw(p: Pen) {
    p.reset().move(...this.at).ry(this.yaw + Math.PI).rz(Math.sin(this.t * 40) * 0.08 * this.wobble);
    if (this.style === 'gas') {
      // Tabung gas merah; belang kuning-hitam dan gambar api menandakan bahaya ledakan
      const heat = this.done ? 3 : 0, blink = this.done || Math.sin(this.t * 5) > 0 ? 3 : 0.2;
      p.part('box', 0x3a3a44, 0, 0.06, 0, 0.66, 0.12, 0.66).part('box', 0xd8321f, 0, 0.6, 0, 0.78, 0.96, 0.78, { glow: heat });
      p.part('box', 0xd8321f, 0, 1.13, 0, 0.56, 0.12, 0.56, { glow: heat }).part('box', 0x8a8f9a, 0, 1.26, 0, 0.2, 0.16, 0.2);
      for (const s of [-1, 1]) p.part('box', 0x3a3a44, s * 0.24, 1.3, 0, 0.07, 0.26, 0.4);
      p.part('box', 0x3a3a44, 0, 1.42, 0, 0.55, 0.07, 0.4).part('box', 0xff3a1f, 0, 1.5, 0, 0.14, 0.12, 0.14, { glow: blink });
      p.part('box', 0xffc93c, 0, 0.2, 0, 0.81, 0.15, 0.81, { line: 0.4 });
      for (let i = 0; i < 4; i++) p.part('box', 0x22222a, -0.3 + i * 0.2, 0.2, 0.41, 0.1, 0.15, 0.012, { line: 0 });
      p.part('box', 0xfff3d6, 0, 0.68, 0.395, 0.56, 0.62, 0.012, { line: 0.5 });
      icon(p, FLAME, 0.68, 0.41, 0.085);
      return;
    }
    // Toples madu: tetesannya tebal dan sudah menggenang, jadi terlihat lengket
    const tip = this.done ? smooth(this.t / 0.35) : 0, drip = 0.04 * Math.sin(this.t * 1.6);
    if (tip === 0) p.part('box', 0xffa81a, 0.05, 0.02, 0.12, 1.3, 0.04, 1.15, { line: 0.4, glow: 0.15 }).part('box', 0xffa81a, 0.3, 0.02, 0.6, 0.5, 0.04, 0.4, { line: 0.4, glow: 0.15 });
    p.move(0, tip * 0.36, 0).rz((this.lx > 0 ? 1 : -1) * tip * 1.5);
    p.part('box', 0xffa81a, 0, 0.5, 0, 0.86, 0.9, 0.86, { glow: 0.25 }).part('box', 0xfff0c0, 0, 1.0, 0, 0.7, 0.12, 0.7);
    p.push().move(0, 1.14, 0).rz(0.1).part('box', 0x9a6234, 0, 0, 0, 0.92, 0.16, 0.92, { pat: PAT.wood }).pop();
    for (const [x, h] of [[-0.33, 0.5], [-0.12, 0.26], [0.32, 0.38]]) p.part('box', 0xffc83a, x, 1.02 - h / 2 - drip, 0.45, 0.15, h, 0.08, { glow: 0.35, line: 0.5 });
    p.part('box', 0xfff3d6, 0.02, 0.42, 0.436, 0.62, 0.5, 0.012, { line: 0.5 });
    icon(p, BEE, 0.42, 0.45, 0.075);
  }
}

export class Puddle {
  private t = 0;
  static readonly RADIUS = 3.4;
  constructor(readonly lx: number, readonly d: number, private at: Vec3) {}
  covers(lx: number, d: number) {
    return Math.hypot(lx - this.lx, d - this.d) < Puddle.RADIUS * Math.min(1, this.t * 1.5);
  }
  update(dt: number) {
    this.t += dt;
  }
  draw(p: Pen) {
    const r = Puddle.RADIUS * 2 * smooth(this.t * 1.2);
    p.reset().move(this.at[0], 0.03, this.at[2]);
    for (const [x, z, k] of [[0, 0, 0.8], [0.2, 0.12, 0.55], [-0.22, 0.1, 0.5], [0.05, -0.22, 0.55], [-0.1, 0.25, 0.4]]) p.part('cyl', 0xd88a1a, x * r, 0, z * r, k * r, 0.02 + k * 0.01, k * r, { line: 0 });
    p.part('cyl', 0xffd878, -0.1 * r, 0.02, -0.06 * r, 0.25 * r, 0.02, 0.13 * r, { line: 0, glow: 0.1 });
  }
}
