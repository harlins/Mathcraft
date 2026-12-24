import type { LookName } from './models';

export type Entrance = 'walk' | 'rise' | 'drop' | 'side';

export interface Spawn {
  kind: LookName;
  how: Entrance;
  x: number;
  z: number;
  /** Detik sejak gelombang mulai. */
  at: number;
}

/** Benda yang bisa ditembak: gas = tabung gas yang meledak, oil = toples madu yang melambatkan. */
export interface PropSpawn {
  type: 'gas' | 'oil';
  x: number;
  z: number;
}

export interface Encounter {
  /** Jarak di sepanjang rel. */
  s: number;
  spawns: Spawn[];
  /** Keranjang buah penambah nyawa muncul di tengah gelombang. */
  kit?: boolean;
  props?: PropSpawn[];
  tip?: string;
}

export interface BossDef {
  kind: LookName;
  s: number;
  /** Jumlah nyawa, sama dengan jumlah soal yang harus dijawab. */
  lives: number;
  minions: LookName[];
  props: PropSpawn[];
  /** Jeda antar lemparan, detik; 0 = tidak melempar. */
  throwEvery: number;
}

export interface StageDef {
  env: 'kebun' | 'gua' | 'kawah' | 'kutub' | 'langit';
  points: [number, number][];
  half: number;
  speed: number;
  encounters: Encounter[];
  boss: BossDef;
}

const gas = (x: number, z: number): PropSpawn => ({ type: 'gas', x, z });
const oil = (x: number, z: number): PropSpawn => ({ type: 'oil', x, z });
const m = (kind: LookName, how: Entrance, x: number, z: number, at: number): Spawn => ({ kind, how, x, z, at });

/** Mudah, Normal, Sulit: kecepatan dan jumlah monster. Jenis soalnya diatur terpisah oleh slider operasi. */
export const LEVEL = [
  { speed: 0.45, damage: 0.5, active: 3, credits: 4, points: 1 },
  { speed: 0.7, damage: 0.8, active: 5, credits: 3, points: 1.5 },
  { speed: 1.05, damage: 1, active: 7, credits: 2, points: 2 },
];

export const STAGES: StageDef[] = [
  {
    env: 'kebun', points: [[0, 0], [0, -66], [52, -66], [52, -128]], half: 6, speed: 0.95,
    encounters: [
      { s: 10, tip: 'Hitung soalnya, lalu ketik jawabannya!', spawns: [m('gumpal', 'walk', -1.7, 13, 0), m('gumpal', 'walk', 1.7, 14, 2)] },
      { s: 32, tip: 'Tabung gas merah bisa meledak. Tunggu monster mendekat, lalu jawab soalnya!', props: [gas(2.6, 9)], spawns: [m('gumpal', 'side', -2, 12, 0), m('kecambah', 'walk', 1.5, 16, 2), m('gumpal', 'rise', -0.5, 11, 6), m('kecambah', 'walk', 3, 18, 9)] },
      { s: 70, kit: true, tip: 'Keranjang buah menambah nyawa. Madu tumpah membuat monster lambat!', props: [oil(-2.6, 8)], spawns: [m('kecambah', 'drop', 0, 10, 0), m('gumpal', 'side', -3, 13, 2), m('gumpal', 'side', 3, 13, 5), m('kecambah', 'walk', 0, 18, 8)] },
      { s: 92, props: [gas(-2.6, 8.5), oil(2.6, 7)], spawns: [m('gumpal', 'walk', 0, 16, 0), m('kecambah', 'side', -3, 14, 2), m('kecambah', 'side', 3, 14, 4), m('gumpal', 'rise', 1, 9, 8), m('gumpal', 'rise', -1.5, 10, 10)] },
    ],
    boss: { kind: 'bosAkar', s: 123, lives: 5, minions: ['gumpal', 'kecambah'], props: [gas(-2.8, 8)], throwEvery: 0 },
  },
  {
    env: 'gua', points: [[0, 0], [0, -60], [-50, -60], [-50, -122]], half: 5, speed: 1,
    encounters: [
      { s: 10, spawns: [m('krikil', 'walk', -2, 14, 0), m('kelap', 'walk', 2, 15, 1), m('kelap', 'side', 2.5, 12, 5)] },
      { s: 30, props: [oil(2.8, 8)], spawns: [m('krikil', 'rise', 0, 13, 0), m('kelap', 'walk', -2.5, 17, 2), m('kecambah', 'rise', 2, 11, 6), m('krikil', 'drop', -1, 10, 9)] },
      { s: 64, kit: true, props: [gas(-2.8, 9)], spawns: [m('krikil', 'walk', -2.4, 14, 0), m('krikil', 'walk', 2.4, 15, 2), m('kelap', 'walk', 0, 17, 4), m('kelap', 'side', 3, 13, 7), m('gumpal', 'side', -3, 13, 10)] },
      { s: 86, props: [gas(2.8, 9), oil(-2.6, 7)], spawns: [m('krikil', 'drop', -1.5, 11, 0), m('krikil', 'drop', 1.5, 12, 1), m('kelap', 'walk', 0, 16, 3), m('kelap', 'side', -3, 14, 6), m('krikil', 'walk', 2, 17, 9), m('kelap', 'walk', -2, 17, 11)] },
    ],
    boss: { kind: 'bosGeode', s: 115, lives: 6, minions: ['kelap', 'krikil'], props: [gas(2.8, 8)], throwEvery: 9 },
  },
  {
    env: 'kawah', points: [[0, 0], [0, -56], [46, -56], [46, -120]], half: 5.6, speed: 1.08,
    encounters: [
      { s: 9, tip: 'Bara terbang bisa ditangkis dengan menjawab soalnya.', props: [gas(-2.6, 9)], spawns: [m('arang', 'walk', 0, 14, 0), m('uap', 'walk', -2.6, 15, 3), m('uap', 'side', 3, 14, 6)] },
      { s: 28, props: [oil(2.5, 7.5)], spawns: [m('uap', 'rise', -2, 11, 0), m('arang', 'rise', 2, 12, 1), m('kelap', 'walk', 0, 17, 4), m('arang', 'walk', -2.5, 16, 8)] },
      { s: 60, kit: true, props: [gas(2.6, 8.5)], spawns: [m('uap', 'drop', 0, 11, 0), m('arang', 'drop', -2.5, 12, 1), m('krikil', 'walk', 2, 16, 3), m('uap', 'side', -3, 13, 7), m('arang', 'rise', 0, 10, 10)] },
      { s: 80, props: [gas(-2.6, 9), oil(2.4, 7)], spawns: [m('arang', 'rise', -3, 13, 0), m('arang', 'rise', 3, 13, 0.5), m('uap', 'rise', -1, 14, 1), m('krikil', 'walk', 1, 17, 4), m('uap', 'side', 3, 13, 8), m('kelap', 'walk', 0, 17, 11)] },
    ],
    boss: { kind: 'bosTungku', s: 108, lives: 6, minions: ['arang', 'uap'], props: [oil(-2.6, 8), gas(2.6, 8)], throwEvery: 9 },
  },
  {
    env: 'kutub', points: [[0, 0], [0, -58], [-48, -58], [-48, -122]], half: 5.4, speed: 1.1,
    encounters: [
      { s: 10, props: [gas(2.6, 9)], spawns: [m('gigil', 'walk', -2, 14, 0), m('sisa', 'walk', 1.5, 15, 1), m('gigil', 'side', 3, 13, 5)] },
      { s: 29, props: [oil(-2.6, 8)], spawns: [m('sisa', 'rise', 0, 12, 0), m('gigil', 'side', 3, 13, 2), m('kelap', 'walk', -2.5, 17, 4), m('gigil', 'drop', 1, 11, 8)] },
      { s: 62, kit: true, props: [gas(-2.6, 9)], spawns: [m('sisa', 'walk', -2, 14, 0), m('sisa', 'walk', 2, 15, 1), m('gigil', 'drop', 0, 11, 4), m('gigil', 'side', -3, 13, 7), m('krikil', 'walk', 1, 16, 10)] },
      { s: 84, props: [gas(2.6, 9), oil(-2.4, 7)], spawns: [m('gigil', 'drop', -2, 12, 0), m('gigil', 'drop', 2, 12, 1), m('sisa', 'walk', 0, 16, 3), m('kelap', 'side', 3, 13, 7), m('sisa', 'side', -3, 13, 9), m('gigil', 'walk', 1, 17, 12)] },
    ],
    boss: { kind: 'bosKulkas', s: 113, lives: 7, minions: ['gigil', 'sisa'], props: [gas(2.6, 8)], throwEvery: 8 },
  },
  {
    env: 'langit', points: [[0, 0], [0, -60], [50, -60], [50, -130]], half: 6, speed: 1.12,
    encounters: [
      { s: 10, props: [oil(2.8, 8)], spawns: [m('kertas', 'walk', -2, 14, 0), m('detik', 'walk', 2, 16, 1), m('kertas', 'side', 3, 13, 5)] },
      { s: 30, props: [gas(-2.8, 9)], spawns: [m('detik', 'side', -3, 13, 0), m('kertas', 'side', 3, 13, 1), m('uap', 'walk', 0, 16, 4), m('detik', 'walk', 2, 17, 7), m('kertas', 'drop', 0, 11, 10)] },
      { s: 64, kit: true, props: [gas(2.8, 9), oil(-2.6, 7)], spawns: [m('krikil', 'walk', -1.5, 15, 0), m('kertas', 'walk', 1.5, 16, 1), m('detik', 'drop', 0, 12, 4), m('kertas', 'side', -3, 13, 7), m('arang', 'side', 3, 13, 9), m('detik', 'walk', 2, 17, 12)] },
      { s: 88, kit: true, props: [gas(-2.8, 9), gas(2.8, 8), oil(-1.2, 6)], spawns: [m('detik', 'drop', -2, 12, 0), m('detik', 'drop', 2, 12, 1), m('kertas', 'drop', 0, 12, 3), m('arang', 'walk', -2.5, 17, 6), m('krikil', 'walk', 1, 17, 8), m('kertas', 'side', 3, 13, 11), m('detik', 'side', -3, 14, 14)] },
    ],
    boss: { kind: 'bosNol', s: 122, lives: 8, minions: ['kertas', 'detik'], props: [gas(-2.8, 8), gas(2.8, 8)], throwEvery: 8 },
  },
];
