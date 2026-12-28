import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLeaderboard } from '../src/storage.js';

test('Leaderboard: separates solo and online stats, ranks players, and tracks streaks', () => {
  const records = [
    {
      id: 'm1',
      mode: 'solo',
      timestamp: 1000,
      scores: [154, 112],
      winnerTeam: 0,
      valats: [1, 0],
      belotes: [2, 0],
      players: [
        { seat: 0, name: 'Иван', isBot: false, team: 0 },
        { seat: 1, name: 'Мими', isBot: true, team: 1 },
        { seat: 2, name: 'Пешо', isBot: true, team: 0 },
        { seat: 3, name: 'Елена', isBot: true, team: 1 },
      ],
    },
    {
      id: 'm2',
      mode: 'solo',
      timestamp: 2000,
      scores: [160, 90],
      winnerTeam: 0,
      valats: [0, 0],
      belotes: [1, 0],
      players: [
        { seat: 0, name: 'Иван', isBot: false, team: 0 },
        { seat: 1, name: 'Мими', isBot: true, team: 1 },
        { seat: 2, name: 'Пешо', isBot: true, team: 0 },
        { seat: 3, name: 'Елена', isBot: true, team: 1 },
      ],
    },
    {
      id: 'm3',
      mode: 'online',
      timestamp: 3000,
      scores: [155, 130],
      winnerTeam: 0,
      valats: [0, 0],
      belotes: [1, 1],
      players: [
        { seat: 0, name: 'Иван', isBot: false, team: 0 },
        { seat: 1, name: 'Мария', isBot: false, team: 1 },
        { seat: 2, name: 'Георги', isBot: false, team: 0 },
        { seat: 3, name: 'Елена', isBot: true, team: 1 },
      ],
    },
  ];

  const solo = computeLeaderboard(records, 'solo');
  assert.equal(solo.rows.length, 1);
  assert.equal(solo.rows[0].name, 'Иван');
  assert.equal(solo.rows[0].wins, 2);
  assert.equal(solo.rows[0].bestStreak, 2);
  assert.equal(solo.rows[0].valats, 1);
  assert.equal(solo.rows[0].winRate, 100);

  const online = computeLeaderboard(records, 'online');
  assert.equal(online.rows.length, 3); // Bots excluded!
  assert.equal(online.rows[0].wins, 1);
  assert.equal(online.rows[2].name, 'Мария');
  assert.equal(online.rows[2].losses, 1);
});
