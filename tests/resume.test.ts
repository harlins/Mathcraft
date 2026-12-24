import { expect, it } from 'vitest';
import { type Resume, dropResume, keepResume, profile, save } from '../src/game/storage';

const at = (stage: number, run: string): Resume => ({ stage, run, score: 500, hp: 80, combo: 7, credits: 2, difficulty: 1, level: 3, ops: 2 });

it('titik lanjut terpisah per pemain dan membuka stage berikutnya', () => {
  save.player = 'NARA';
  keepResume(at(2, 'a'), 5);
  save.player = 'RUNA';
  expect(profile().resume).toBeUndefined();
  save.player = 'NARA';
  expect(profile().resume).toEqual(at(2, 'a'));
  expect(save.unlocked).toBe(2);
});

it('stage yang terbuka tidak melewati stage terakhir', () => {
  keepResume(at(5, 'a'), 5);
  expect(save.unlocked).toBe(4);
});

it('hanya permainan yang berakhir yang dihapus titik lanjutnya', () => {
  dropResume('lain');
  expect(profile().resume?.run).toBe('a');
  dropResume('a');
  expect(profile().resume).toBeUndefined();
});
