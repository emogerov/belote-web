import {
  SUITS,
  TRUMP_ORDER,
  NON_TRUMP_ORDER,
} from './constants.js';
import {
  cardId,
  cardPoints,
  cardStrength,
  isTrumpSuit,
  teamOf,
  partnerOf,
  getLegalBids,
  getLegalPlays,
  getWinningPlay,
  findDeclarations,
  canDeclareBelote,
} from './rules.js';

/**
 * Difficulty profiles — NONE of them ever see hidden cards!
 * They differ only in memory accuracy, strategic sharpness, and decision noise.
 */
export const BOT_PROFILES = {
  easy: {
    label: 'Начинаещ',
    memoryRecallMajor: 0.65,
    memoryRecallMinor: 0.3,
    voidRecall: 0.6,
    playNoise: 12,
    bidNoise: 7,
  },
  realistic: {
    label: 'Реалистичен',
    memoryRecallMajor: 0.9,
    memoryRecallMinor: 0.55,
    voidRecall: 0.88,
    playNoise: 4.5,
    bidNoise: 4.0,
  },
  experienced: {
    label: 'Опитен',
    memoryRecallMajor: 0.99,
    memoryRecallMinor: 0.9,
    voidRecall: 0.98,
    playNoise: 1.5,
    bidNoise: 2.0,
  },
};

/**
 * STRICT INFORMATION BARRIER:
 * Builds the ONLY view a bot is ever allowed to see.
 * Contains ONLY this bot's own hand and public table history.
 */
export function buildBotObservation(gameState, seat) {
  return {
    seat,
    hand: (gameState.hands[seat] || []).map((c) => ({ ...c })),
    bidding: gameState.bidding
      ? {
          dealer: gameState.bidding.dealer,
          currentSeat: gameState.bidding.currentSeat,
          contract: gameState.bidding.contract,
          contractBidder: gameState.bidding.contractBidder,
          multiplier: gameState.bidding.multiplier,
          history: gameState.bidding.history.map((h) => ({ ...h })),
        }
      : null,
    contract: gameState.contract,
    contractBidder: gameState.contractBidder,
    multiplier: gameState.multiplier || 1,
    currentTrick: (gameState.currentTrick || []).map((p) => ({
      seat: p.seat,
      card: { ...p.card },
    })),
    completedTricks: (gameState.completedTricks || []).map((t) => ({
      winner: t.winner,
      plays: t.plays.map((p) => ({ seat: p.seat, card: { ...p.card } })),
    })),
    publicDeclarations: (gameState.declaredList || []).map((d) => ({
      seat: d.seat,
      type: d.declaration.type,
      label: d.declaration.label,
      points: d.declaration.points,
      suit: d.declaration.suit || null,
      highRank: d.declaration.highRank || null,
    })),
    belotes: (gameState.belotes || []).map((b) => ({ ...b })),
    scores: [...(gameState.scores || [0, 0])],
    roundNumber: gameState.roundNumber || 1,
    riskFactor:
      typeof gameState.seats?.[seat]?.riskFactor === 'number'
        ? gameState.seats[seat].riskFactor
        : 0.5,
  };
}

function jitter(magnitude, rng) {
  // Triangular distribution centered at 0 for natural human-like variation
  return ((rng() + rng()) - 1) * magnitude;
}

/**
 * Deterministic-ish hash for memory recall so a bot consistently remembers or forgets
 * a specific played card within a trick instead of flickering every millisecond.
 */
function memoryHash(seat, roundNumber, cardKey) {
  let h = 2166136261 ^ (seat * 16777619) ^ (roundNumber * 31337);
  for (let i = 0; i < cardKey.length; i++) {
    h ^= cardKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Reconstruct what the bot believes about played cards & player voids
 * strictly from public history, subject to human-like memory limits.
 */
function buildPublicMemory(obs, profile) {
  const rememberedPlayed = new Set();
  const knownVoids = [new Set(), new Set(), new Set(), new Set()];
  const contract = obs.contract;

  const totalPast = obs.completedTricks.length;
  for (let tIdx = 0; tIdx < totalPast; tIdx++) {
    const trick = obs.completedTricks[tIdx];
    const leadSuit = trick.plays[0].card.suit;
    // More recent tricks are much easier for humans to remember
    const recencyBoost = tIdx >= totalPast - 2 ? 0.15 : 0;

    for (const play of trick.plays) {
      const card = play.card;
      const isMajor =
        card.rank === 'A' ||
        (isTrumpSuit(card.suit, contract) && (card.rank === 'J' || card.rank === '9')) ||
        card.rank === '10';
      const recallThreshold = Math.min(
        1,
        (isMajor ? profile.memoryRecallMajor : profile.memoryRecallMinor) + recencyBoost
      );
      const roll = memoryHash(obs.seat, obs.roundNumber, cardId(card));
      if (roll <= recallThreshold) {
        rememberedPlayed.add(cardId(card));
      }

      if (play.card.suit !== leadSuit) {
        const voidRoll = memoryHash(
          obs.seat,
          obs.roundNumber,
          `void_${play.seat}_${leadSuit}_${tIdx}`
        );
        if (voidRoll <= Math.min(1, profile.voidRecall + recencyBoost)) {
          knownVoids[play.seat].add(leadSuit);
        }
      }
    }
  }

  // Always remember cards currently sitting right in front of us on the table!
  if (obs.currentTrick.length > 0) {
    const leadSuit = obs.currentTrick[0].card.suit;
    for (const play of obs.currentTrick) {
      rememberedPlayed.add(cardId(play.card));
      if (play.card.suit !== leadSuit) {
        knownVoids[play.seat].add(leadSuit);
      }
    }
  }

  return { rememberedPlayed, knownVoids };
}

function getRemainingStrongerCards(card, contract, hand, rememberedPlayed) {
  const order = isTrumpSuit(card.suit, contract) ? TRUMP_ORDER : NON_TRUMP_ORDER;
  const myIdx = order.indexOf(card.rank);
  const handIds = new Set(hand.map(cardId));
  const stronger = [];
  for (let i = myIdx + 1; i < order.length; i++) {
    const id = `${order[i]}_${card.suit}`;
    if (!handIds.has(id) && !rememberedPlayed.has(id)) {
      stronger.push(order[i]);
    }
  }
  return stronger;
}

function countRemainingUnseenInSuit(suit, hand, rememberedPlayed) {
  const handIds = new Set(hand.map(cardId));
  let count = 0;
  for (const r of NON_TRUMP_ORDER) {
    const id = `${r}_${suit}`;
    if (!handIds.has(id) && !rememberedPlayed.has(id)) {
      count++;
    }
  }
  return count;
}

function hasBelotePair(hand, suit) {
  return (
    hand.some((c) => c.suit === suit && c.rank === 'K') &&
    hand.some((c) => c.suit === suit && c.rank === 'Q')
  );
}

/**
 * Realistic Bidding AI (evaluates ONLY the bot's 5 cards + public bidding history)
 */
export function chooseBotBid(obs, difficulty = 'realistic', rng = Math.random) {
  const profile = BOT_PROFILES[difficulty] || BOT_PROFILES.realistic;
  const bidding = obs.bidding;
  const legal = getLegalBids(bidding, obs.seat);
  const hand = obs.hand;
  const myTeam = teamOf(obs.seat);
  const partner = partnerOf(obs.seat);

  // Individual bot risk personality (0.0 cautious .. 1.0 daring) + situational pressure!
  const baseRisk = typeof obs.riskFactor === 'number' ? obs.riskFactor : 0.5;
  const myScore = obs.scores?.[myTeam] || 0;
  const oppScore = obs.scores?.[1 - myTeam] || 0;

  // "Първо вътре не е вътре!" — early in the match bots gladly take bolder bids
  let situationalRisk = 0;
  if (myScore < 35 && oppScore < 35) {
    situationalRisk += 6; // Early game freedom to gamble
  }
  if (oppScore - myScore >= 35 || oppScore >= 120) {
    situationalRisk += 7; // Trailing / desperation push
  } else if (myScore >= 125 && myScore > oppScore + 15) {
    situationalRisk -= 6; // Protect a big lead close to 151
  }

  // Combine bot's intrinsic risk factor (-6 to +8) with situational risk
  const riskAdjustment = (baseRisk - 0.5) * 14 + situationalRisk;
  const seatRiskBias = ((obs.seat * 7 + obs.roundNumber * 3) % 5) - 2; // -2 to +2

  const partnerBids = bidding.history.filter(
    (h) => h.seat === partner && h.action !== 'pass' && h.action !== 'kontra' && h.action !== 'rekontra'
  );
  const partnerCurrentlyWinning =
    bidding.contract && teamOf(bidding.contractBidder) === myTeam;
  const opponentCurrentlyWinning =
    bidding.contract && teamOf(bidding.contractBidder) !== myTeam;

  // Evaluate each suit as trump
  const suitScores = {};
  for (const suit of SUITS) {
    const inSuit = hand.filter((c) => c.suit === suit);
    const ranks = new Set(inSuit.map((c) => c.rank));
    let score = 0;

    if (ranks.has('J')) score += 28;
    if (ranks.has('9')) score += 18;
    if (ranks.has('A')) score += 10;
    if (ranks.has('10')) score += 7;
    if (ranks.has('K')) score += 4;
    if (ranks.has('Q')) score += 3;
    if (ranks.has('K') && ranks.has('Q')) score += 10; // Belote potential!
    if (ranks.has('J') && ranks.has('9')) score += 12; // Dominant trump pair

    if (inSuit.length === 2) score += 2;
    else if (inSuit.length === 3) score += 12;
    else if (inSuit.length === 4) score += 26;
    else if (inSuit.length >= 5) score += 40;

    // Require at least 2 trumps or J+another strength unless desperate
    if (inSuit.length < 2) score -= 22;

    // Side suit strength
    for (const other of SUITS) {
      if (other === suit) continue;
      const side = hand.filter((c) => c.suit === other);
      const sRanks = new Set(side.map((c) => c.rank));
      if (sRanks.has('A')) score += 11;
      if (sRanks.has('10') && side.length >= 2) score += 5;
      if (sRanks.has('K') && sRanks.has('A')) score += 3;
    }

    // Bonus if partner already showed interest in something or we have a sequence
    const seqs = findDeclarations(hand, suit);
    if (seqs.length > 0) score += 8;

    suitScores[suit] = score + seatRiskBias + jitter(profile.bidNoise, rng);
  }

  // Evaluate All Trumps (Всичко коз)
  let atScore = 0;
  let jacks = 0;
  let nines = 0;
  for (const suit of SUITS) {
    const inSuit = hand.filter((c) => c.suit === suit);
    const ranks = new Set(inSuit.map((c) => c.rank));
    if (ranks.has('J')) {
      jacks++;
      atScore += 26;
      if (inSuit.length >= 2) atScore += 4;
    }
    if (ranks.has('9')) {
      nines++;
      atScore += inSuit.length >= 2 || ranks.has('J') ? 14 : 7;
    }
    if (ranks.has('J') && ranks.has('9')) atScore += 10;
    if (ranks.has('A')) atScore += 6;
    if (ranks.has('K') && ranks.has('Q')) atScore += 7;
  }
  // Penalty for trying All Trumps with only 0-1 Jacks unless backed by partner + strong risk appetite
  if (jacks === 0) atScore -= 24;
  else if (jacks === 1 && partnerBids.length === 0) atScore -= 10;

  // If partner bid a suit, All Trumps becomes attractive with strong Jacks
  if (partnerBids.length > 0 && jacks >= 2) {
    atScore += 12;
  } else if (partnerBids.length > 0 && jacks >= 1 && nines >= 2) {
    atScore += 8;
  }
  atScore += seatRiskBias + riskAdjustment * 0.8 + jitter(profile.bidNoise, rng);

  // Evaluate No Trumps (Без коз)
  let ntScore = 0;
  let aces = 0;
  for (const suit of SUITS) {
    const inSuit = hand.filter((c) => c.suit === suit);
    const ranks = new Set(inSuit.map((c) => c.rank));
    if (ranks.has('A')) {
      aces++;
      ntScore += 24;
    }
    if (ranks.has('10')) {
      ntScore += ranks.has('A') ? 14 : inSuit.length >= 2 ? 9 : 2;
    }
    if (ranks.has('K') && (ranks.has('A') || ranks.has('10'))) {
      ntScore += 6;
    }
  }
  if (aces >= 3) ntScore += 16;
  if (partnerBids.length > 0 && aces >= 2) ntScore += 6;
  ntScore += seatRiskBias + jitter(profile.bidNoise, rng);

  // Check Kontra / Rekontra opportunities
  if (legal.includes('kontra') && opponentCurrentlyWinning) {
    const oppContract = bidding.contract;
    let kontraStrength = 0;
    if (SUITS.includes(oppContract)) {
      const oppTrumps = hand.filter((c) => c.suit === oppContract);
      const ranks = new Set(oppTrumps.map((c) => c.rank));
      if (ranks.has('J')) kontraStrength += 32;
      if (ranks.has('9')) kontraStrength += 22;
      if (oppTrumps.length >= 3) kontraStrength += 20;
      if (ranks.has('J') && ranks.has('9')) kontraStrength += 18;
      for (const c of hand) {
        if (c.suit !== oppContract && c.rank === 'A') kontraStrength += 12;
      }
    } else if (oppContract === 'all_trump') {
      kontraStrength = atScore + (jacks >= 2 ? 12 : 0);
    } else if (oppContract === 'no_trump') {
      kontraStrength = ntScore + (aces >= 2 ? 10 : 0);
    }
    kontraStrength += jitter(profile.bidNoise, rng);
    if (kontraStrength >= 78) {
      return 'kontra';
    }
  }

  if (legal.includes('rekontra') && partnerCurrentlyWinning) {
    const myContract = bidding.contract;
    let myStrength = 0;
    if (SUITS.includes(myContract)) myStrength = suitScores[myContract];
    else if (myContract === 'all_trump') myStrength = atScore;
    else if (myContract === 'no_trump') myStrength = ntScore;
    if (myStrength >= 84) {
      return 'rekontra';
    }
  }

  // Decide best candidate contract bid
  let bestAction = 'pass';
  let bestMargin = 0;

  // Higher thresholds when overbidding partner or overbidding opponent; shifted by bot's risk profile & game situation
  const suitThreshold = (partnerCurrentlyWinning ? 68 : opponentCurrentlyWinning ? 56 : 50) - riskAdjustment * 0.55;
  const ntThreshold = (partnerCurrentlyWinning ? 72 : opponentCurrentlyWinning ? 64 : 58) - riskAdjustment * 0.45;
  const atThreshold = (partnerCurrentlyWinning ? 72 : opponentCurrentlyWinning ? 68 : 64) - riskAdjustment * 0.4;

  for (const suit of SUITS) {
    if (!legal.includes(suit)) continue;
    const margin = suitScores[suit] - suitThreshold;
    if (margin > bestMargin) {
      bestMargin = margin;
      bestAction = suit;
    }
  }

  if (legal.includes('no_trump')) {
    const margin = ntScore - ntThreshold;
    if (margin > bestMargin) {
      bestMargin = margin;
      bestAction = 'no_trump';
    }
  }

  if (legal.includes('all_trump')) {
    const margin = atScore - atThreshold;
    if (margin > bestMargin) {
      bestMargin = margin;
      bestAction = 'all_trump';
    }
  }

  return bestAction;
}

/**
 * Realistic Card Play AI (strictly imperfect information!)
 */
export function chooseBotCard(obs, difficulty = 'realistic', rng = Math.random) {
  const profile = BOT_PROFILES[difficulty] || BOT_PROFILES.realistic;
  const { seat, hand, contract, contractBidder, currentTrick } = obs;
  const legal = getLegalPlays(hand, currentTrick, contract, seat);

  if (legal.length === 1) {
    return legal[0];
  }

  const { rememberedPlayed, knownVoids } = buildPublicMemory(obs, profile);
  const myTeam = teamOf(seat);
  const partner = partnerOf(seat);
  const opp1 = (seat + 1) % 4;
  const opp2 = (seat + 3) % 4;
  const weDeclared = teamOf(contractBidder) === myTeam;
  const isSuitGame = SUITS.includes(contract);
  const trumpSuit = isSuitGame ? contract : null;

  // How many cards per suit we hold
  const suitCounts = {};
  for (const s of SUITS) suitCounts[s] = 0;
  for (const c of hand) suitCounts[c.suit]++;

  const trickPointsSoFar = currentTrick.reduce(
    (sum, p) => sum + cardPoints(p.card, contract),
    0
  );

  // Check if partner bid a specific suit (useful hint in All Trumps or Suit game)
  const partnerSuitBids = (obs.bidding?.history || [])
    .filter((h) => h.seat === partner && SUITS.includes(h.action))
    .map((h) => h.action);

  const scored = legal.map((card) => {
    let score = 0;
    const pts = cardPoints(card, contract);
    const strength = cardStrength(card, contract);
    const cardIsTrump = isTrumpSuit(card.suit, contract);
    const strongerOut = getRemainingStrongerCards(
      card,
      contract,
      hand,
      rememberedPlayed
    );
    const isMaster = strongerOut.length === 0;
    const unseenInSuit = countRemainingUnseenInSuit(
      card.suit,
      hand,
      rememberedPlayed
    );

    // Protect Belote pair slightly unless playing it declares Belote right now
    const declaresBeloteNow = canDeclareBelote(
      hand,
      card,
      currentTrick,
      contract,
      obs.belotes.filter((b) => b.seat === seat).map((b) => b.suit)
    );
    if (declaresBeloteNow) {
      score += 12;
    }

    // Protect a guarded 10 in non-trump (10 + 1 small card)
    const isGuardedTen =
      !cardIsTrump &&
      card.rank === '10' &&
      suitCounts[card.suit] >= 2 &&
      !isMaster;

    if (currentTrick.length === 0) {
      // ==================== LEADING THE TRICK ====================
      if (isSuitGame) {
        const unseenTrumps = countRemainingUnseenInSuit(
          trumpSuit,
          hand,
          rememberedPlayed
        );
        const oppsMightHaveTrump =
          unseenTrumps > 0 &&
          (!knownVoids[opp1].has(trumpSuit) || !knownVoids[opp2].has(trumpSuit));

        if (cardIsTrump) {
          if (weDeclared && oppsMightHaveTrump) {
            // Pull opponents' trumps!
            if (isMaster) score += 32;
            else if (contractBidder === partner && pts <= 4) score += 24; // Feed partner's trump suit!
            else if (suitCounts[trumpSuit] >= 3) score += 16 - pts * 0.4;
            else score += 6;
          } else if (!weDeclared) {
            // Usually defenders avoid leading trump unless forced or holding master trump late
            score -= oppsMightHaveTrump ? 14 : 4;
            if (isMaster && hand.length <= 3) score += 14;
          } else {
            // Opponents are out of trumps — don't waste trumps leading if we have side winners
            score -= 6;
          }
        } else {
          // Non-trump lead in Suit game
          const oppKnownVoid =
            knownVoids[opp1].has(card.suit) || knownVoids[opp2].has(card.suit);
          const partnerKnownVoid = knownVoids[partner].has(card.suit);

          if (isMaster) {
            score += oppKnownVoid && oppsMightHaveTrump ? -10 : 28;
          } else if (partnerKnownVoid && !knownVoids[partner].has(trumpSuit) && pts === 0) {
            // Give partner a ruff (цакане)!
            score += 22;
          } else if (isGuardedTen) {
            score -= 18; // Don't lead 10 into opponent's Ace!
          } else if (card.rank === '10' && suitCounts[card.suit] === 1 && !isMaster) {
            score -= 14;
          } else {
            // Neutral probing lead: prefer low cards from non-ten suits
            score += 6 - pts * 0.8;
            if (oppKnownVoid && oppsMightHaveTrump) score -= 12;
          }
        }
      } else if (contract === 'all_trump') {
        // ==================== ALL TRUMPS LEAD ====================
        if (isMaster) {
          score += 34 + (unseenInSuit > 0 ? 4 : -6);
        } else if (card.rank === '9' && !isMaster) {
          // Leading a naked 9 when J is still out is very risky!
          score -= 22;
        } else if (card.rank === 'A' && strongerOut.length >= 2) {
          score -= 12;
        } else if (partnerSuitBids.includes(card.suit) && pts <= 4) {
          score += 18; // Lead low into partner's bid suit
        } else {
          // Safe low lead (7, 8, Q, K)
          score += 10 - pts * 0.9;
          if (hasBelotePair(hand, card.suit) && (card.rank === 'K' || card.rank === 'Q')) {
            score += 10; // Cash Belote!
          }
        }
      } else {
        // ==================== NO TRUMPS LEAD ====================
        if (isMaster) {
          score += 34 + (suitCounts[card.suit] >= 3 ? 6 : 0);
        } else if (isGuardedTen) {
          score -= 18;
        } else if (card.rank === '10' && !isMaster) {
          score -= 14;
        } else {
          // Lead low from longer suits or neutral low card
          score += 8 - pts * 0.7 + (suitCounts[card.suit] >= 3 ? 4 : 0);
        }
      }
    } else {
      // ==================== FOLLOWING / PLAYING 2ND, 3RD, 4TH ====================
      const playersLeft = 3 - currentTrick.length;
      const currentWinner = getWinningPlay(currentTrick, contract);
      const partnerWinning = teamOf(currentWinner.seat) === myTeam;
      const simulatedTrick = [...currentTrick, { seat, card }];
      const newWinner = getWinningPlay(simulatedTrick, contract);
      const iWinNow = newWinner.seat === seat;

      // Estimate if partner's current winning card is safe from remaining opponents
      let partnerSafe = false;
      if (partnerWinning) {
        if (playersLeft === 0) {
          partnerSafe = true;
        } else {
          const strongerThanPartner = getRemainingStrongerCards(
            currentWinner.card,
            contract,
            hand,
            rememberedPlayed
          );
          const nextOpp = (seat + 1) % 4; // Next player is always opponent if playersLeft >= 1
          const oppMightTrump =
            isSuitGame &&
            !isTrumpSuit(currentWinner.card.suit, contract) &&
            knownVoids[nextOpp].has(currentTrick[0].card.suit) &&
            !knownVoids[nextOpp].has(trumpSuit);
          partnerSafe = strongerThanPartner.length === 0 && !oppMightTrump;
        }
      }

      if (playersLeft === 0) {
        // ---------- 4TH PLAYER (LAST TO ACT) ----------
        if (partnerWinning && !iWinNow) {
          // Partner wins the trick! Give points ("мазня"), keep masters/trumps!
          if (cardIsTrump && !isTrumpSuit(currentTrick[0].card.suit, contract)) {
            score -= 20; // Don't waste trump on partner's winning trick
          } else {
            score += pts * 2.2;
            if (isMaster && pts >= 11 && hand.length > 2) {
              score -= 14; // Prefer keeping a side Ace as a future trick winner over throwing it
            }
            if (card.rank === '10' && !isMaster) {
              score += 10; // Great! Dump a vulnerable 10 onto partner's trick!
            }
          }
        } else if (iWinNow) {
          // We win the trick (taking from opponent, or forced overtrump on partner)
          if (partnerWinning) {
            // Forced to overtake partner (e.g. on trump lead): use cheapest legal card
            score += 10 - strength * 2 - pts * 0.3;
          } else {
            // Beating opponent on last card! Huge value proportional to trick points
            const totalHaul = trickPointsSoFar + pts;
            score += 24 + totalHaul * 1.1;
            // Win as cheaply as possible in trump, or with high points if non-trump
            if (cardIsTrump) {
              score -= strength * 2.5;
            } else {
              // In non-trump, winning with 10 or A adds points, winning cheaply preserves A
              score += pts * 0.4 - strength * 1.2;
            }
          }
        } else {
          // Opponent wins the trick and we can't (or don't) beat them -> discard trash!
          score -= pts * 2.6;
          if (isMaster) score -= 18;
          if (isGuardedTen) score -= 12;
          if (cardIsTrump) score -= 14;
          // Slight bonus to void a weak non-trump singleton so we can trump later
          if (isSuitGame && !cardIsTrump && suitCounts[card.suit] === 1 && pts === 0) {
            score += 6;
          }
        }
      } else {
        // ---------- 2ND OR 3RD PLAYER ----------
        if (partnerWinning && !iWinNow) {
          if (partnerSafe) {
            // Partner has master card -> feed points safely!
            if (cardIsTrump && !isTrumpSuit(currentTrick[0].card.suit, contract)) {
              score -= 22;
            } else {
              score += pts * 1.7;
              if (isMaster && hand.length > 2) score -= 14;
              if (card.rank === '10' && !isMaster) score += 8;
            }
          } else {
            // Partner is currently winning, but opponent still plays after us -> play low, don't feed big points!
            score -= pts * 1.3;
            if (isMaster) score -= 10;
            if (cardIsTrump && !isTrumpSuit(currentTrick[0].card.suit, contract)) {
              score -= 18;
            }
          }
        } else if (iWinNow) {
          if (partnerWinning && partnerSafe) {
            // Partner already safely wins; avoid overtaking unless forced
            score -= 18 + strength * 2;
          } else if (isMaster) {
            // Secure the trick with a master card!
            score += 26 + trickPointsSoFar * 0.9;
            if (cardIsTrump && !isTrumpSuit(currentTrick[0].card.suit, contract)) {
              // Ruffing with master trump: fine if big points, otherwise prefer smaller trump
              score -= 6;
            }
          } else {
            // Taking over with a non-master card (risk of being beaten by remaining opponent)
            const nextOpp = (seat + 1) % 4;
            const oppVoidInCardSuit = knownVoids[nextOpp].has(card.suit);
            const likelyHolds =
              oppVoidInCardSuit ||
              (strongerOut.length === 1 && playersLeft === 1);
            if (cardIsTrump && !isTrumpSuit(currentTrick[0].card.suit, contract)) {
              // Ruffing (цакане): prefer cheap trump, unless we want to force a high overtrump
              score += 18 + trickPointsSoFar * 0.8 - strength * 2.2;
            } else if (likelyHolds) {
              score += 18 + trickPointsSoFar * 0.7 - pts * 0.3;
            } else {
              // Risky to throw 10 or 9 into remaining opponent who might hold A or J
              score += 8 - pts * 0.7;
            }
          }
        } else {
          // Cannot beat current opponent -> dump lowest useless card
          score -= pts * 2.4;
          if (isMaster) score -= 16;
          if (isGuardedTen) score -= 12;
          if (cardIsTrump) score -= 12;
          if (isSuitGame && !cardIsTrump && suitCounts[card.suit] === 1 && pts === 0) {
            score += 5;
          }
        }
      }
    }

    // Add realistic human-like variation
    score += jitter(profile.playNoise, rng);
    return { card, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].card;
}
