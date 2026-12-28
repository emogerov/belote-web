import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBiddingState,
  applyBid,
  getLegalBids,
  getLegalPlays,
  getTrickWinner,
  findDeclarations,
  resolveDeclarations,
  canDeclareBelote,
  roundBasePoints,
  calculateRoundScore,
  checkMatchWinner,
} from '../src/rules.js';
import {
  buildBotObservation,
  chooseBotBid,
  chooseBotCard,
} from '../src/bot.js';

const c = (rank, suit) => ({ rank, suit, id: `${rank}_${suit}` });

test('Bidding: Kontra only by opponents, Rekontra only by bidding team, 3 passes end', () => {
  let b = createBiddingState(0); // Seat 1 starts
  assert.equal(b.currentSeat, 1);

  b = applyBid(b, 1, 'hearts');
  // Seat 2 is opponent of seat 1 -> can kontra
  assert.ok(getLegalBids(b, 2).includes('kontra'));
  assert.ok(!getLegalBids(b, 2).includes('clubs'));
  assert.ok(getLegalBids(b, 2).includes('spades'));

  b = applyBid(b, 2, 'kontra');
  assert.equal(b.multiplier, 2);
  // Seat 3 is partner of seat 1 -> can rekontra
  assert.ok(getLegalBids(b, 3).includes('rekontra'));
  assert.ok(!getLegalBids(b, 3).includes('kontra'));

  b = applyBid(b, 3, 'rekontra');
  assert.equal(b.multiplier, 4);

  b = applyBid(b, 0, 'pass');
  b = applyBid(b, 1, 'pass');
  assert.equal(b.done, false);
  b = applyBid(b, 2, 'pass');
  assert.equal(b.done, true);
  assert.equal(b.contract, 'hearts');
  assert.equal(b.contractBidder, 1);
  assert.equal(b.multiplier, 4);
});

test('Bidding: 4 initial passes trigger allPassed redeal', () => {
  let b = createBiddingState(2); // starts at 3
  b = applyBid(b, 3, 'pass');
  b = applyBid(b, 0, 'pass');
  b = applyBid(b, 1, 'pass');
  b = applyBid(b, 2, 'pass');
  assert.equal(b.done, true);
  assert.equal(b.allPassed, true);
});

test('Legal plays: must overtrump on trump lead even over partner', () => {
  const hand = [c('7', 'hearts'), c('J', 'hearts'), c('A', 'spades')];
  const trick = [
    { seat: 0, card: c('9', 'hearts') }, // Partner (seat 0) leads 9 of trump!
    { seat: 1, card: c('8', 'hearts') },
  ];
  // Seat 2 (partner of seat 0) MUST raise with J of hearts in Bulgarian Belote!
  const legal = getLegalPlays(hand, trick, 'hearts', 2);
  assert.deepEqual(legal.map((x) => x.id), ['J_hearts']);
});

test('Legal plays: void in lead suit when partner is winning -> no obligation to trump', () => {
  const hand = [c('7', 'hearts'), c('Q', 'clubs')];
  const trick = [
    { seat: 0, card: c('A', 'spades') }, // Partner winning
    { seat: 1, card: c('7', 'spades') },
  ];
  const legal = getLegalPlays(hand, trick, 'hearts', 2);
  assert.equal(legal.length, 2);
});

test('Legal plays: void in lead suit when opponent already trumped -> must overtrump if able, else any card (no forced undertrump)', () => {
  const trick = [
    { seat: 0, card: c('A', 'spades') },
    { seat: 1, card: c('A', 'hearts') }, // Opponent trumped with Ace of hearts
  ];
  // Case A: can overtrump with 9 of hearts
  const handCanOver = [c('9', 'hearts'), c('7', 'hearts'), c('8', 'clubs')];
  assert.deepEqual(
    getLegalPlays(handCanOver, trick, 'hearts', 2).map((x) => x.id),
    ['9_hearts']
  );

  // Case B: only lower trump (7 of hearts) -> NOT forced to undertrump!
  const handCannotOver = [c('7', 'hearts'), c('8', 'clubs')];
  assert.equal(getLegalPlays(handCannotOver, trick, 'hearts', 2).length, 2);
});

test('Declarations: detects sequences, squares, tie cancellation, and Belote', () => {
  const hand = [
    c('J', 'clubs'),
    c('J', 'diamonds'),
    c('J', 'hearts'),
    c('J', 'spades'),
    c('Q', 'hearts'),
    c('K', 'hearts'),
    c('A', 'hearts'),
    c('7', 'clubs'),
  ];
  const decls = findDeclarations(hand, 'hearts');
  // Should pick Каре J (200) + Терца Q-K-A (20) = 220 (disjoint cards!)
  const total = decls.reduce((s, d) => s + d.points, 0);
  assert.equal(total, 220);

  // Equal highest sequence cancels both teams!
  const seqA = { type: 'sequence', points: 20, highRankIndex: 6, label: 'Терца' };
  const seqB = { type: 'sequence', points: 20, highRankIndex: 6, label: 'Терца' };
  const resolvedTie = resolveDeclarations([
    { seat: 0, declaration: seqA },
    { seat: 1, declaration: seqB },
  ]);
  assert.deepEqual(resolvedTie.teamPoints, [0, 0]);

  // Belote valid in trump suit
  assert.equal(canDeclareBelote(hand, c('K', 'hearts'), [], 'hearts', []), true);
  assert.equal(canDeclareBelote(hand, c('K', 'hearts'), [], 'no_trump', []), false);
});

test('Scoring: exact BG Belote rounding on 76/86 (suit) and 124/134 (all trump)', () => {
  // Suit trump 76 vs 86 -> fewer rounds up -> 8 vs 8 (sum 16)
  assert.deepEqual(roundBasePoints(76, 86, 'hearts'), [8, 8]);
  // All trumps 124 vs 134 -> fewer rounds up -> 13 vs 13 (sum 26)
  assert.deepEqual(roundBasePoints(124, 134, 'all_trump'), [13, 13]);
  // All trumps 119 vs 139 -> both round up -> 12 vs 14 (sum 26)
  assert.deepEqual(roundBasePoints(119, 139, 'all_trump'), [12, 14]);
  // No trumps 64*2=128 vs 66*2=132 -> 13 vs 13 (sum 26)
  assert.deepEqual(roundBasePoints(128, 132, 'no_trump'), [13, 13]);
});

test('Scoring: Вътре and Валат and no-end-on-Valat rule', () => {
  // Build 8 tricks all won by team 0 in hearts (Валат!)
  const tricks = [
    { winner: 0, plays: [ { seat: 0, card: c('J', 'hearts') }, { seat: 1, card: c('7', 'hearts') }, { seat: 2, card: c('8', 'hearts') }, { seat: 3, card: c('Q', 'hearts') } ] },
    { winner: 0, plays: [ { seat: 0, card: c('9', 'hearts') }, { seat: 1, card: c('K', 'hearts') }, { seat: 2, card: c('10', 'hearts') }, { seat: 3, card: c('A', 'hearts') } ] },
    { winner: 2, plays: [ { seat: 0, card: c('A', 'spades') }, { seat: 1, card: c('7', 'spades') }, { seat: 2, card: c('10', 'spades') }, { seat: 3, card: c('8', 'spades') } ] },
    { winner: 2, plays: [ { seat: 0, card: c('K', 'spades') }, { seat: 1, card: c('9', 'spades') }, { seat: 2, card: c('Q', 'spades') }, { seat: 3, card: c('J', 'spades') } ] },
    { winner: 0, plays: [ { seat: 0, card: c('A', 'clubs') }, { seat: 1, card: c('7', 'clubs') }, { seat: 2, card: c('10', 'clubs') }, { seat: 3, card: c('8', 'clubs') } ] },
    { winner: 0, plays: [ { seat: 0, card: c('K', 'clubs') }, { seat: 1, card: c('9', 'clubs') }, { seat: 2, card: c('Q', 'clubs') }, { seat: 3, card: c('J', 'clubs') } ] },
    { winner: 0, plays: [ { seat: 0, card: c('A', 'diamonds') }, { seat: 1, card: c('7', 'diamonds') }, { seat: 2, card: c('10', 'diamonds') }, { seat: 3, card: c('8', 'diamonds') } ] },
    { winner: 0, plays: [ { seat: 0, card: c('K', 'diamonds') }, { seat: 1, card: c('9', 'diamonds') }, { seat: 2, card: c('Q', 'diamonds') }, { seat: 3, card: c('J', 'diamonds') } ] },
  ];

  const res = calculateRoundScore({
    contract: 'hearts',
    contractTeam: 0,
    multiplier: 1,
    tricks,
    declaredList: [],
    belotes: [],
    hangingPoints: 0,
  });

  assert.equal(res.isValat, true);
  assert.deepEqual(res.awarded, [25, 0]);
  assert.equal(checkMatchWinner([155, 100], true, true), null); // Cannot end on Valat!
  assert.equal(checkMatchWinner([155, 100], false, true), 0);
});

test('Bot AI: STRICT information isolation (bot never sees other players hands)', () => {
  const myHand = [
    c('10', 'spades'),
    c('7', 'spades'),
    c('A', 'clubs'),
    c('9', 'hearts'),
    c('Q', 'diamonds'),
  ];

  const stateA = {
    hands: [
      myHand,
      [c('A', 'spades'), c('J', 'hearts'), c('10', 'clubs'), c('8', 'diamonds'), c('7', 'clubs')],
      [c('K', 'spades'), c('8', 'hearts'), c('K', 'clubs'), c('9', 'diamonds'), c('7', 'diamonds')],
      [c('Q', 'spades'), c('7', 'hearts'), c('Q', 'clubs'), c('10', 'diamonds'), c('8', 'clubs')],
    ],
    contract: 'hearts',
    contractBidder: 1,
    multiplier: 1,
    currentTrick: [{ seat: 3, card: c('8', 'spades') }],
    completedTricks: [],
    declaredList: [],
    belotes: [],
    scores: [40, 35],
    roundNumber: 3,
    bidding: createBiddingState(0),
  };

  // Completely swap all hidden cards of seats 1, 2, 3!
  const stateB = {
    ...stateA,
    hands: [
      myHand,
      [c('Q', 'spades'), c('7', 'hearts'), c('Q', 'clubs'), c('10', 'diamonds'), c('8', 'clubs')],
      [c('A', 'spades'), c('J', 'hearts'), c('10', 'clubs'), c('8', 'diamonds'), c('7', 'clubs')],
      [c('K', 'spades'), c('8', 'hearts'), c('K', 'clubs'), c('9', 'diamonds'), c('7', 'diamonds')],
    ],
  };

  const obsA = buildBotObservation(stateA, 0);
  const obsB = buildBotObservation(stateB, 0);

  // Observations must be byte-for-byte identical!
  assert.deepEqual(obsA, obsB);

  // And deterministic RNG produces identical play regardless of hidden cards
  const fixedRng = () => 0.5;
  const playA = chooseBotCard(obsA, 'realistic', fixedRng);
  const playB = chooseBotCard(obsB, 'realistic', fixedRng);
  assert.equal(playA.id, playB.id);

  // Same for bidding!
  const bidA = chooseBotBid(obsA, 'realistic', fixedRng);
  const bidB = chooseBotBid(obsB, 'realistic', fixedRng);
  assert.equal(bidA, bidB);
});
