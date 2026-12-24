import { GRADES, OLD_GRADE, OPS } from '../game/math';
import type { Board, Filter, ScoreEntry } from '../game/scores';
import { type Facts, type OpStats, type Session, levelOf, progress, weakFacts } from '../game/stats';
import { STAGES } from '../game/stages';
import { el } from './hud';

const NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

export const DIFFICULTY = ['Santai', 'Normal', 'Cepat'];
export const GRADE_NAME = GRADES.map((g) => g.name as string);
export const OPS_NAME = OPS.map((_, i) => OPS.slice(0, i + 1).join(' '));
const sec = (v: number) => `${v.toFixed(1).replace('.', ',')} dtk`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const date = (t: number) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
const time = (t: number) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const signed = (v: number, unit = '') => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)}${unit}`;

interface Metric {
  name: string;
  value: (s: Session) => number;
  show: (v: number) => string;
  range: (max: number, min: number) => [number, number];
}
const METRICS: Metric[] = [
  { name: 'Indeks', value: (s) => s.index, show: (v) => String(Math.round(v)), range: () => [0, 100] },
  { name: 'Akurasi', value: (s) => s.accuracy * 100, show: (v) => `${Math.round(v)}%`, range: () => [0, 100] },
  { name: 'Waktu jawab', value: (s) => s.seconds, show: (v) => v.toFixed(1).replace('.', ','), range: (max) => [0, Math.max(4, Math.ceil(max / 4) * 4)] },
];

function lineChart(sessions: readonly Session[], m: Metric): HTMLElement {
  const W = 620, H = 210, L = 38, R = 46, T = 14, B = 26;
  const vals = sessions.map(m.value);
  const [lo, hi] = m.range(Math.max(...vals), Math.min(...vals));
  const x = (i: number) => (sessions.length === 1 ? (L + W - R) / 2 : L + (i / (sessions.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${m.name} per sesi, dari ${m.show(vals[0])} ke ${m.show(vals.at(-1)!)}` });
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4;
    s.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 8, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, m.show(v)));
  }
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  if (vals.length > 1) {
    s.append(svg('polygon', { points: `${x(0)},${y(lo)} ${pts.join(' ')} ${x(vals.length - 1)},${y(lo)}`, class: 'wash' }), svg('polyline', { points: pts.join(' '), class: 'line' }));
  }
  if (vals.length <= 24) vals.forEach((v, i) => s.append(svg('circle', { cx: x(i), cy: y(v), r: 4, class: 'dot' })));
  const last = vals.length - 1;
  s.append(svg('circle', { cx: x(last), cy: y(vals[last]), r: 5.5, class: 'dot' }), svg('text', { x: x(last) + 11, y: y(vals[last]) + 5, class: 'end' }, m.show(vals[last])));
  s.append(svg('text', { x: x(0), y: H - 6, class: 'tick', 'text-anchor': vals.length > 1 ? 'start' : 'middle' }, date(sessions[0].at)));
  if (vals.length > 1) s.append(svg('text', { x: x(last), y: H - 6, class: 'tick', 'text-anchor': 'end' }, date(sessions[last].at)));

  const cross = svg('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }), mark = svg('circle', { r: 6, class: 'dot', visibility: 'hidden' });
  s.append(cross, mark);
  const tip = el('div', 'tooltip');
  tip.hidden = true;
  const box = el('div', 'chart', s as unknown as Node, tip);
  const move = (e: PointerEvent) => {
    const r = s.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = sessions.length === 1 ? 0 : Math.max(0, Math.min(last, Math.round(((px - L) / (W - L - R)) * last)));
    for (const n of [cross, mark]) n.setAttribute('visibility', 'visible');
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    mark.setAttribute('cx', String(x(i)));
    mark.setAttribute('cy', String(y(vals[i])));
    tip.hidden = false;
    tip.replaceChildren(el('b', '', `${m.name} ${m.show(vals[i])}`), `Stage ${sessions[i].stage + 1} · ${time(sessions[i].at)}`);
    tip.style.left = `${Math.min(82, Math.max(18, (x(i) / W) * 100))}%`;
  };
  s.addEventListener('pointermove', move as EventListener);
  s.addEventListener('pointerleave', () => {
    tip.hidden = true;
    for (const n of [cross, mark]) n.setAttribute('visibility', 'hidden');
  });
  return box;
}

const tile = (label: string, value: string, delta?: string, good?: boolean) =>
  el('div', 'tile', el('span', '', label), el('b', '', value), ...(delta ? [el('small', good === undefined ? '' : good ? 'up' : 'down', delta)] : []));

function opBars(ops: OpStats): HTMLElement {
  return el('div', 'bars', ...ops.map((o, i) => {
    const total = o.n + o.err, acc = total > 0 ? o.n / total : 0, fill = el('i');
    fill.style.width = pct(acc);
    return el('div', '', el('b', '', OPS[i]), el('i', '', fill), el('span', '', total < 1 ? 'Belum ada data' : `${pct(acc)} benar${o.n > 0 ? ` · ${sec(o.ms / o.n / 1000)}` : ''}`));
  }));
}

export function statsView(player: string, sessions: readonly Session[], ops: OpStats, facts: Facts): Node[] {
  const head = el('h2', '', `Kemajuan ${player}`);
  if (sessions.length === 0) return [head, el('p', 'empty', 'Belum ada sesi yang tercatat. Mainkan satu stage dulu, lalu lihat Indeks Hitungmu di sini.')];
  const last = sessions.at(-1)!, p = progress(sessions);
  const gain = p ? Math.round(p.to.index) - Math.round(p.from.index) : 0;
  const hero = el('div', 'hero',
    el('div', 'big', el('b', '', String(last.index)), el('span', '', `Indeks Hitung · ${levelOf(last.index).name}`)),
    el('p', '', !p ? 'Ini titik awalmu. Main lagi untuk melihat perubahannya.'
      : gain > 0 ? `Naik ${gain} poin sejak sesi pertamamu. Hebat!`
      : gain < 0 ? `Turun ${-gain} poin dari sesi awal. Wajar kalau operasi atau tingkatnya naik.` : 'Masih sama dengan sesi awalmu. Coba latih soal di bawah.'));
  const tiles = el('div', 'tiles',
    tile('Akurasi', pct(last.accuracy), p ? `${signed(Math.round((p.to.accuracy - p.from.accuracy) * 100), ' poin')} sejak awal` : undefined, p ? p.to.accuracy >= p.from.accuracy : undefined),
    tile('Waktu jawab', sec(last.seconds), 'per soal'), tile('Terjawab', String(last.solved), 'di sesi terakhir'));
  const holder = el('div'), tabs = el('div', 'tabs');
  const show = (m: Metric) => {
    holder.replaceChildren(lineChart(sessions.slice(-60), m));
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(METRICS[i] === m)));
  };
  for (const m of METRICS) {
    const b = el('button', '', m.name);
    b.type = 'button';
    b.addEventListener('click', () => show(m));
    tabs.append(b);
  }
  show(METRICS[0]);
  const weak = weakFacts(facts);
  const table = el('table');
  table.append(el('thead', '', el('tr', '', ...['Waktu', 'Stage', 'Tingkat', 'Kecepatan', 'Operasi', 'Indeks', 'Akurasi', 'Per soal'].map((h) => el('th', '', h)))));
  table.append(el('tbody', '', ...[...sessions].reverse().slice(0, 30).map((s) =>
    el('tr', '', ...[time(s.at), String(s.stage + 1), GRADE_NAME[s.level], DIFFICULTY[s.difficulty], OPS_NAME[s.ops], String(s.index), pct(s.accuracy), sec(s.seconds)].map((v) => el('td', '', v))))));
  return [
    head, hero, tiles,
    el('section', '', el('h3', '', 'Per operasi'), opBars(ops), el('p', '', weak.length > 0 ? `Latih dulu: ${weak.join(',  ')}. Soal ini akan lebih sering muncul.` : 'Belum ada soal yang sering salah.')),
    el('section', '', el('div', 'row', el('h3', '', 'Per sesi'), tabs), holder),
    el('details', '', el('summary', '', 'Lihat semua angka'), el('div', 'scroll', table)),
    el('details', '', el('summary', '', 'Cara menghitung indeks'), el('p', '', '60 poin dari akurasi di atas 50%, dan 40 poin dari waktu menjawab: penuh di 2 detik, habis di 12 detik. Mulai tingkat SMP, batas waktunya lebih longgar karena angkanya lebih besar.')),
  ];
}

const settings = (e: ScoreEntry) => `${GRADE_NAME[e.level ?? OLD_GRADE]} · ${OPS_NAME[e.ops]} · ${DIFFICULTY[e.difficulty]}`;

/** Lima besar untuk layar menu; di ponsel hanya tiga yang tampil. */
export function topView(b: Board, isMine: (e: ScoreEntry) => boolean): Node[] {
  const head = el('h3', '', 'Leaderboard'), note = b.online ? [] : [el('p', '', 'Skor di browser ini')];
  if (b.entries.length === 0) return [head, ...note, el('p', '', 'Masih kosong. Jadilah yang pertama!')];
  return [head, ...note, el('ol', '', ...b.entries.slice(0, 5).map((e) => el('li', isMine(e) ? 'me' : '', el('span', '', e.name), el('b', '', e.score.toLocaleString('id-ID')))))];
}

export function boardView(b: Board, f: Filter, mine?: string): Node[] {
  const which = [f.level === null ? 'semua tingkat' : GRADE_NAME[f.level], f.difficulty === null ? 'semua kecepatan' : DIFFICULTY[f.difficulty], f.ops === null ? 'semua operasi' : OPS_NAME[f.ops]].join(', ');
  const head = [el('h2', '', 'Papan skor'), el('p', 'help', `${b.online ? 'Sepuluh besar semua pemain' : 'Skor di browser ini'}: ${which}.`)];
  if (b.entries.length === 0) return [...head, el('p', 'empty', 'Masih kosong. Jadilah yang pertama.')];
  const row = (e: ScoreEntry, i: number) => el('tr', e.id === mine ? 'mine' : '',
    ...[String(i + 1), e.name, e.score.toLocaleString('id-ID'), settings(e), e.stage > STAGES.length ? 'Tamat' : `Stage ${e.stage}`, pct(e.accuracy)].map((v) => el('td', '', v)));
  const t = el('table', 'board');
  t.append(el('thead', '', el('tr', '', ...['#', 'Nama', 'Skor', 'Pengaturan', 'Sampai', 'Akurasi'].map((h) => el('th', '', h)))), el('tbody', '', ...b.entries.map(row)));
  return [...head, el('div', 'scroll', t)];
}

export function resultView(title: string, s: { score: number; kills: number; session: Session | null; prev: Session | null; facts: Facts; rank: string }): Node[] {
  const m = s.session;
  const nodes: Node[] = [el('p', 'help', title), el('div', 'rank', el('b', '', s.rank), el('div', '', el('strong', '', Math.round(s.score).toLocaleString('id-ID')), el('span', '', `poin · ${s.kills} monster kalah`)))];
  if (!m) return [...nodes, el('p', 'help', 'Jawabanmu di stage ini terlalu sedikit untuk dihitung ke Indeks Hitung.')];
  const d = s.prev ? m.index - s.prev.index : null;
  nodes.push(el('div', 'tiles',
    tile('Indeks Hitung', String(m.index), d === null ? levelOf(m.index).name : `${signed(d)} dari sesi lalu`, d === null ? undefined : d >= 0),
    tile('Akurasi', pct(m.accuracy)), tile('Waktu jawab', sec(m.seconds))));
  const weak = weakFacts(s.facts, 4);
  if (weak.length > 0) nodes.push(el('p', '', `Yuk latih: ${weak.join(',  ')}`));
  return nodes;
}
