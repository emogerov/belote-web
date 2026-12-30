import test from 'node:test';
import assert from 'node:assert/strict';
import { BeloteEngine } from '../src/engine.js';

function mulberry32(seed) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Simulation: 4 realistic bots play 15 full matches to 151 without errors', () => {
  for (let matchIdx = 1; matchIdx <= 15; matchIdx++) {
    const rng = mulberry32(1000 + matchIdx * 97);
    const engine = new BeloteEngine({ fastMode: true, rng });

    engine.startMatch({
      seats: [
        { name: 'Бот 1', isBot: true },
        { name: 'Бот 2', isBot: true },
        { name: 'Бот 3', isBot: true },
        { name: 'Бот 4', isBot: true },
      ],
      botDifficulty: matchIdx % 3 === 0 ? 'experienced' : matchIdx % 2 === 0 ? 'realistic' : 'easy',
      noEndOnValat: true,
    });

    let safety = 0;
    while (engine.state.phase !== 'matchOver' && safety < 200) {
      safety++;
      if (engine.state.phase === 'roundSummary') {
        // Verify sanitized player views never leak other seats' hands
        for (let seat = 0; seat < 4; seat++) {
          const view = engine.getPlayerView(seat);
          assert.equal(view.hands, undefined);
          assert.equal(view.viewerSeat, seat);
        }
        engine.startNextRound();
      } else {
        throw new Error(`Unexpected stalled phase: ${engine.state.phase}`);
      }
    }

    assert.equal(engine.state.phase, 'matchOver', `Match ${matchIdx} did not finish`);
    assert.ok(
      engine.state.matchWinner === 0 || engine.state.matchWinner === 1,
      'Match must have a winner'
    );
    const winnerScore = engine.state.scores[engine.state.matchWinner];
    assert.ok(winnerScore >= 151, `Winner score ${winnerScore} should be >= 151`);
  }
});

test('Ready voting: next round starts only after all human players mark ready', () => {
  const rng = mulberry32(4242);
  const engine = new BeloteEngine({ fastMode: true, rng });
  engine.startMatch({
    seats: [
      { name: 'Емо', isBot: false },
      { name: 'Мими', isBot: true },
      { name: 'Иван', isBot: false },
      { name: 'Елена', isBot: true },
    ],
  });
  // Force roundSummary phase cleanly for testing ready-voting
  engine.state.phase = 'roundSummary';
  engine.state.readySeats = [];
  const beforeRound = engine.state.roundNumber;

  // First human clicks Ready -> should stay in roundSummary waiting for seat 2
  const startedAfterFirst = engine.markPlayerReady(0, 'next_round');
  assert.equal(startedAfterFirst, false);
  assert.equal(engine.state.phase, 'roundSummary');
  assert.deepEqual(engine.state.readySeats, [0]);

  // Second human clicks Ready -> starts next round immediately!
  const startedAfterSecond = engine.markPlayerReady(2, 'next_round');
  assert.equal(startedAfterSecond, true);
  assert.equal(engine.state.roundNumber, beforeRound + 1);
});

test('Bot takeover & recovery: mid-turn disconnect, matchOver ready cleanup, and mid-trickPause restoreState', () => {
  const rng = mulberry32(7777);
  const engine = new BeloteEngine({ fastMode: true, rng });
  engine.startMatch({
    seats: [
      { name: 'Емо', isBot: false },
      { name: 'Добрин', isBot: false },
      { name: 'Иван', isBot: false },
      { name: 'Мими', isBot: false },
    ],
  });

  // 1) Current human disconnects on their turn -> bot takes over and completes the entire round cleanly!
  const activeSeat = engine.state.currentSeat;
  engine.setSeatAsBot(activeSeat, 'Бот-Заместник');
  assert.equal(engine.state.seats[activeSeat].isBot, true);
  assert.notEqual(engine.state.currentSeat, activeSeat, 'Bot should have played the disconnected seat turn');

  // 2) Turn remaining humans into bots -> round finishes cleanly without stalling
  for (let s = 0; s < 4; s++) {
    if (!engine.state.seats[s].isBot) engine.setSeatAsBot(s, `Бот ${s}`);
  }
  assert.ok(
    engine.state.phase === 'roundSummary' || engine.state.phase === 'matchOver',
    `Expected end of round, got ${engine.state.phase}`
  );

  // 3) matchOver ready cleanup when another human disconnects
  engine.state.seats[0].isBot = false;
  engine.state.seats[1].isBot = false;
  engine.state.phase = 'matchOver';
  engine.state.readySeats = [0]; // Seat 0 already clicked rematch; waiting on seat 1
  engine.setSeatAsBot(1, 'Бот 1'); // Seat 1 leaves -> rematch starts immediately for remaining human!
  assert.equal(engine.state.phase, 'bidding');
  assert.equal(engine.state.roundNumber, 1);

  // 4) restoreState recovers seamlessly from mid-trickPause (e.g. if Host closed tab right after 4th card)
  const snapshot = JSON.parse(JSON.stringify(engine.state));
  snapshot.contract = 'all_trump';
  snapshot.phase = 'trickPause';
  snapshot.currentTrick = [
    { seat: 0, card: { id: 'spades-A', suit: 'spades', rank: 'A' } },
    { seat: 1, card: { id: 'spades-10', suit: 'spades', rank: '10' } },
    { seat: 2, card: { id: 'spades-K', suit: 'spades', rank: 'K' } },
    { seat: 3, card: { id: 'spades-Q', suit: 'spades', rank: 'Q' } },
  ];
  snapshot.trickWinnerPreview = 0;
  snapshot.completedTricks = [];

  const recovered = new BeloteEngine({ fastMode: true, rng: mulberry32(8888) });
  recovered.restoreState(snapshot);
  assert.equal(recovered.state.phase, 'playing', 'trickPause must auto-complete on restore');
  assert.equal(recovered.state.completedTricks.length, 1);
  assert.equal(recovered.state.currentSeat, 0);
});
