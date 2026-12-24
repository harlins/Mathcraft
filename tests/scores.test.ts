import { expect, it } from 'vitest';
import { loadBoard, submitScore } from '../src/game/scores';

const entry = (score: number, difficulty: number, ops: number) => ({ id: `id-${score}`, name: 'A', score, stage: 1, difficulty, level: score / 100, ops, seconds: 4, accuracy: 0.9, index: 40, at: score });

it('papan skor lokal bisa disaring per tingkat dan operasi', async () => {
  for (const [s, d, o] of [[100, 0, 0], [300, 1, 0], [200, 0, 3]]) await submitScore(entry(s, d, o));
  const scores = async (difficulty: number | null, ops: number | null, level: number | null = null) => (await loadBoard({ level, difficulty, ops })).entries.map((e) => e.score);
  expect(await scores(null, null)).toEqual([300, 200, 100]);
  expect(await scores(0, null)).toEqual([200, 100]);
  expect(await scores(null, 0)).toEqual([300, 100]);
  expect(await scores(0, 3)).toEqual([200]);
  expect(await scores(null, null, 3)).toEqual([300]);
});
