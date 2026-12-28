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
