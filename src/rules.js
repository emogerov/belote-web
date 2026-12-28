import {
  SUITS,
  RANKS,
  TRUMP_ORDER,
  NON_TRUMP_ORDER,
  NATURAL_ORDER,
  TRUMP_POINTS,
  NON_TRUMP_POINTS,
  CONTRACTS,
  CONTRACT_ORDER,
  KARE_POINTS,
  KARE_STRENGTH,
  TARGET_SCORE,
} from './constants.js';

export function cardId(card) {
  return `${card.rank}_${card.suit}`;
}

export function sameCard(a, b) {
  return a && b && a.suit === b.suit && a.rank === b.rank;
}

export function teamOf(seat) {
  return seat % 2; // 0 & 2 -> team 0, 1 & 3 -> team 1
}

export function partnerOf(seat) {
  return (seat + 2) % 4;
}

export function nextSeat(seat) {
  return (seat + 1) % 4; // Counter-clockwise: South -> East -> North -> West
}

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank, id: `${rank}_${suit}` });
    }
  }
  return deck;
}

export function shuffleDeck(deck, rng = Math.random) {
  const copy = deck.map((c) => ({ ...c }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function isTrumpSuit(suit, contract) {
  if (!contract || contract === 'no_trump') return false;
  if (contract === 'all_trump') return true;
  return suit === contract;
}

export function cardPoints(card, contract) {
  return isTrumpSuit(card.suit, contract)
    ? TRUMP_POINTS[card.rank]
    : NON_TRUMP_POINTS[card.rank];
}

export function cardStrength(card, contract) {
  return isTrumpSuit(card.suit, contract)
    ? TRUMP_ORDER.indexOf(card.rank)
    : NON_TRUMP_ORDER.indexOf(card.rank);
}

export function sortHand(hand, contract = null) {
  // Alternating black/red suits for visual clarity: spades, hearts, clubs, diamonds
  const suitVisualOrder = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };
  return [...hand].sort((a, b) => {
    if (a.suit !== b.suit) {
      // Put trump suit on the right if suit contract
      if (contract && SUITS.includes(contract)) {
        if (a.suit === contract) return 1;
        if (b.suit === contract) return -1;
      }
      return suitVisualOrder[a.suit] - suitVisualOrder[b.suit];
    }
    const order = contract
      ? isTrumpSuit(a.suit, contract)
        ? TRUMP_ORDER
        : NON_TRUMP_ORDER
      : NATURAL_ORDER;
    return order.indexOf(a.rank) - order.indexOf(b.rank);
  });
}

/**
 * Bidding rules
 */
export function getLegalBids(biddingState, seat) {
  const legal = ['pass'];
  const currentRank = biddingState.contract ? CONTRACT_ORDER[biddingState.contract] : 0;

  for (const c of CONTRACTS) {
    if (CONTRACT_ORDER[c] > currentRank) {
      legal.push(c);
    }
  }

  if (biddingState.contract) {
    const bidderTeam = teamOf(biddingState.contractBidder);
    const seatTeam = teamOf(seat);
    if (biddingState.multiplier === 1 && seatTeam !== bidderTeam) {
      legal.push('kontra');
    } else if (biddingState.multiplier === 2 && seatTeam === bidderTeam) {
      legal.push('rekontra');
    }
  }

  return legal;
}

export function createBiddingState(dealer) {
  return {
    dealer,
    currentSeat: nextSeat(dealer),
    contract: null,
    contractBidder: null,
    multiplier: 1, // 1 = normal, 2 = kontra, 4 = rekontra
    consecutivePasses: 0,
    history: [], // { seat, action }
    done: false,
    allPassed: false,
  };
}

export function applyBid(biddingState, seat, action) {
  if (biddingState.done) {
    throw new Error('Bidding is already finished');
  }
  if (seat !== biddingState.currentSeat) {
    throw new Error(`Not seat ${seat}'s turn to bid`);
  }
  const legal = getLegalBids(biddingState, seat);
  if (!legal.includes(action)) {
    throw new Error(`Illegal bid "${action}" for seat ${seat}`);
  }

  const next = {
    ...biddingState,
    history: [...biddingState.history, { seat, action }],
  };

  if (action === 'pass') {
    next.consecutivePasses += 1;
    if (!next.contract && next.consecutivePasses >= 4) {
      next.done = true;
      next.allPassed = true;
    } else if (next.contract && next.consecutivePasses >= 3) {
      next.done = true;
    }
  } else if (action === 'kontra') {
    next.multiplier = 2;
    next.consecutivePasses = 0;
  } else if (action === 'rekontra') {
    next.multiplier = 4;
    next.consecutivePasses = 0;
  } else {
    // New contract bid
    next.contract = action;
    next.contractBidder = seat;
    next.multiplier = 1;
    next.consecutivePasses = 0;
  }

  if (!next.done) {
    next.currentSeat = nextSeat(seat);
  }
  return next;
}

/**
 * Trick winning logic
 */
export function getWinningPlay(trick, contract) {
  if (!trick || trick.length === 0) return null;
  let best = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const play = trick[i];
    if (play.card.suit === best.card.suit) {
      if (cardStrength(play.card, contract) > cardStrength(best.card, contract)) {
        best = play;
      }
    } else if (
      isTrumpSuit(play.card.suit, contract) &&
      !isTrumpSuit(best.card.suit, contract)
    ) {
      best = play;
    }
  }
  return best;
}

export function getTrickWinner(trick, contract) {
  const best = getWinningPlay(trick, contract);
  return best ? best.seat : null;
}

/**
 * Strict Bulgarian Belote legal card plays
 */
export function getLegalPlays(hand, currentTrick, contract, seat) {
  if (!hand || hand.length === 0) return [];
  if (!currentTrick || currentTrick.length === 0) {
    return [...hand];
  }

  const leadSuit = currentTrick[0].card.suit;
  const sameSuit = hand.filter((c) => c.suit === leadSuit);

  // Case 1: Player holds the led suit -> must follow suit
  if (sameSuit.length > 0) {
    if (isTrumpSuit(leadSuit, contract)) {
      // On trump lead (or any suit in All Trumps), MUST beat highest card of led suit in trick (even over partner!)
      let highestLeadStrength = -1;
      for (const play of currentTrick) {
        if (play.card.suit === leadSuit) {
          const s = cardStrength(play.card, contract);
          if (s > highestLeadStrength) highestLeadStrength = s;
        }
      }
      const higher = sameSuit.filter(
        (c) => cardStrength(c, contract) > highestLeadStrength
      );
      return higher.length > 0 ? higher : sameSuit;
    }
    // Non-trump suit: no obligation to beat
    return sameSuit;
  }

  // Case 2: Void in led suit
  if (contract === 'no_trump' || contract === 'all_trump') {
    return [...hand];
  }

  // Suit contract & void in non-trump lead suit
  const winningPlay = getWinningPlay(currentTrick, contract);
  const partnerIsWinning = teamOf(winningPlay.seat) === teamOf(seat);

  if (partnerIsWinning) {
    // Partner currently holds the trick: no obligation to trump
    return [...hand];
  }

  // Opponent is currently winning
  const trumps = hand.filter((c) => c.suit === contract);
  if (trumps.length === 0) {
    return [...hand];
  }

  // If opponent already trumped, must overtrump if possible; if cannot overtrump, any card is legal (no forced undertrump)
  if (winningPlay.card.suit === contract) {
    const winningTrumpStrength = cardStrength(winningPlay.card, contract);
    const overtrumps = trumps.filter(
      (c) => cardStrength(c, contract) > winningTrumpStrength
    );
    return overtrumps.length > 0 ? overtrumps : [...hand];
  }

  // Nobody has trumped yet and opponent is winning -> MUST trump
  return trumps;
}

/**
 * Announcements / Declarations (Терца, 50, 100, Каре)
 * Finds the maximum-value set of non-overlapping declarations in an 8-card hand.
 */
export function findDeclarations(hand, contract) {
  if (!contract || contract === 'no_trump') return [];

  // Candidate squares (Каре)
  const byRank = {};
  for (const card of hand) {
    if (!byRank[card.rank]) byRank[card.rank] = [];
    byRank[card.rank].push(card);
  }

  const candidates = [];
  for (const [rank, cards] of Object.entries(byRank)) {
    if (cards.length === 4 && KARE_POINTS[rank]) {
      candidates.push({
        type: 'kare',
        rank,
        label: `Каре ${rank === 'J' ? 'валета' : rank === '9' ? 'девятки' : rank}`,
        points: KARE_POINTS[rank],
        strength: KARE_STRENGTH[rank],
        cards: [...cards],
      });
    }
  }

  // Candidate sequences per suit (in natural order 7..A)
  const bySuit = {};
  for (const card of hand) {
    if (!bySuit[card.suit]) bySuit[card.suit] = [];
    bySuit[card.suit].push(card);
  }

  for (const [suit, cards] of Object.entries(bySuit)) {
    const sorted = [...cards].sort(
      (a, b) => NATURAL_ORDER.indexOf(a.rank) - NATURAL_ORDER.indexOf(b.rank)
    );
    // Find maximal runs, and also allow sub-runs of length 3, 4, 5 (in case splitting an 8-run or avoiding a Каре yields more points)
    for (let i = 0; i < sorted.length; i++) {
      const run = [sorted[i]];
      for (let j = i + 1; j < sorted.length; j++) {
        const prevIdx = NATURAL_ORDER.indexOf(run[run.length - 1].rank);
        const currIdx = NATURAL_ORDER.indexOf(sorted[j].rank);
        if (currIdx === prevIdx + 1) {
          run.push(sorted[j]);
          if (run.length >= 3 && run.length <= 5) {
            const pts = run.length === 3 ? 20 : run.length === 4 ? 50 : 100;
            const label =
              run.length === 3 ? 'Терца' : run.length === 4 ? 'Кварта (50)' : 'Квинта (100)';
            candidates.push({
              type: 'sequence',
              suit,
              length: run.length,
              highRankIndex: NATURAL_ORDER.indexOf(run[run.length - 1].rank),
              highRank: run[run.length - 1].rank,
              label,
              points: pts,
              cards: [...run],
            });
          }
        } else {
          break;
        }
      }
    }
  }

  if (candidates.length === 0) return [];

  // Backtracking search to maximize total points with disjoint card sets (very small search space <= ~25 candidates)
  let bestScore = -1;
  let bestTieBreaker = -1;
  let bestCombo = [];

  function search(idx, usedIds, chosen, totalPoints, tieBreaker) {
    if (
      totalPoints > bestScore ||
      (totalPoints === bestScore && tieBreaker > bestTieBreaker)
    ) {
      bestScore = totalPoints;
      bestTieBreaker = tieBreaker;
      bestCombo = [...chosen];
    }
    if (idx >= candidates.length) return;

    // Upper bound pruning
    let remainingPossible = 0;
    for (let k = idx; k < candidates.length; k++) {
      remainingPossible += candidates[k].points;
    }
    if (totalPoints + remainingPossible < bestScore) return;

    const cand = candidates[idx];
    const overlaps = cand.cards.some((c) => usedIds.has(cardId(c)));
    if (!overlaps) {
      for (const c of cand.cards) usedIds.add(cardId(c));
      chosen.push(cand);
      const tb =
        cand.type === 'kare'
          ? cand.strength * 100
          : cand.points * 10 + cand.highRankIndex;
      search(idx + 1, usedIds, chosen, totalPoints + cand.points, tieBreaker + tb);
      chosen.pop();
      for (const c of cand.cards) usedIds.delete(cardId(c));
    }

    search(idx + 1, usedIds, chosen, totalPoints, tieBreaker);
  }

  search(0, new Set(), [], 0, 0);
  return bestCombo;
}

/**
 * Compare all declared sequences and squares between the two teams.
 * Returns { teamPoints: [t0, t1], validDeclarations: [...] }
 */
export function resolveDeclarations(declaredList) {
  // declaredList: array of { seat, declaration }
  const sequences = [[], []];
  const kares = [[], []];

  for (const item of declaredList) {
    const t = teamOf(item.seat);
    if (item.declaration.type === 'sequence') {
      sequences[t].push(item);
    } else if (item.declaration.type === 'kare') {
      kares[t].push(item);
    }
  }

  const validDeclarations = [];
  const teamPoints = [0, 0];

  // Resolve sequences
  function bestSeq(list) {
    let best = null;
    for (const item of list) {
      const d = item.declaration;
      if (
        !best ||
        d.points > best.points ||
        (d.points === best.points && d.highRankIndex > best.highRankIndex)
      ) {
        best = d;
      }
    }
    return best;
  }

  const b0 = bestSeq(sequences[0]);
  const b1 = bestSeq(sequences[1]);
  let seqWinner = -1;
  if (b0 && !b1) seqWinner = 0;
  else if (!b0 && b1) seqWinner = 1;
  else if (b0 && b1) {
    if (b0.points > b1.points) seqWinner = 0;
    else if (b1.points > b0.points) seqWinner = 1;
    else if (b0.highRankIndex > b1.highRankIndex) seqWinner = 0;
    else if (b1.highRankIndex > b0.highRankIndex) seqWinner = 1;
    // Equal highest sequence -> neither team scores sequences!
  }

  if (seqWinner !== -1) {
    for (const item of sequences[seqWinner]) {
      validDeclarations.push({ ...item, valid: true });
      teamPoints[seqWinner] += item.declaration.points;
    }
  }

  // Resolve Каре
  function bestKare(list) {
    let best = null;
    for (const item of list) {
      if (!best || item.declaration.strength > best.strength) {
        best = item.declaration;
      }
    }
    return best;
  }

  const k0 = bestKare(kares[0]);
  const k1 = bestKare(kares[1]);
  let kareWinner = -1;
  if (k0 && !k1) kareWinner = 0;
  else if (!k0 && k1) kareWinner = 1;
  else if (k0 && k1) {
    kareWinner = k0.strength > k1.strength ? 0 : 1;
  }

  if (kareWinner !== -1) {
    for (const item of kares[kareWinner]) {
      validDeclarations.push({ ...item, valid: true });
      teamPoints[kareWinner] += item.declaration.points;
    }
  }

  return { teamPoints, validDeclarations };
}

/**
 * Checks whether playing `card` from `hand` in `currentTrick` allows declaring Белот (+20).
 */
export function canDeclareBelote(hand, card, currentTrick, contract, alreadyDeclaredSuits = []) {
  if (!contract || contract === 'no_trump') return false;
  if (card.rank !== 'K' && card.rank !== 'Q') return false;
  if (alreadyDeclaredSuits.includes(card.suit)) return false;

  const otherRank = card.rank === 'K' ? 'Q' : 'K';
  const hasPartnerCard = hand.some(
    (c) => c.suit === card.suit && c.rank === otherRank
  );
  if (!hasPartnerCard) return false;

  if (contract === 'all_trump') {
    // In All Trumps, Belote is valid when leading the suit or following the led suit
    if (currentTrick.length === 0) return true;
    return currentTrick[0].card.suit === card.suit;
  }

  // Suit contract: must be trump suit
  return card.suit === contract;
}

/**
 * Exact Bulgarian Belote rounding of raw card+last10 points into game points.
 * Suit trump: sum raw = 162 -> game sum = 16 (threshold 6; tie 6/6 -> fewer rounds up)
 * All trumps: sum raw = 258 -> game sum = 26 (threshold 4; tie 4/4 -> fewer rounds up)
 * No trumps: raw already doubled (sum = 260) -> game sum = 26 (standard rounding, never .5)
 */
export function roundBasePoints(raw0, raw1, contract) {
  if (contract === 'no_trump') {
    const g0 = Math.round(raw0 / 10);
    const g1 = Math.round(raw1 / 10);
    return [g0, g1];
  }

  const targetSum = contract === 'all_trump' ? 26 : 16;
  const threshold = contract === 'all_trump' ? 4 : 6;

  let g0 = Math.floor(raw0 / 10);
  let g1 = Math.floor(raw1 / 10);
  const r0 = raw0 % 10;
  const r1 = raw1 % 10;

  if (r0 === threshold && r1 === threshold) {
    // Exact boundary tie (e.g. 76/86 in Suit, or 124/134 in All Trumps)
    // Team with fewer points rounds up so sum equals targetSum
    if (raw0 < raw1) g0 += 1;
    else if (raw1 < raw0) g1 += 1;
    else g0 += 1; // unreachable since 162/2=81 (rem 1) and 258/2=129 (rem 9)
    return [g0, g1];
  }

  if (r0 >= threshold) g0 += 1;
  if (r1 >= threshold) g1 += 1;

  // Safety guarantee that rounded base sum matches targetSum
  const sum = g0 + g1;
  if (sum < targetSum) {
    if (r0 > r1) g0 += 1;
    else g1 += 1;
  } else if (sum > targetSum) {
    if (r0 < r1) g0 -= 1;
    else g1 -= 1;
  }

  return [g0, g1];
}

/**
 * Full round scoring calculation according to Bulgarian Belote rules.
 */
export function calculateRoundScore({
  contract,
  contractTeam,
  multiplier = 1,
  tricks,
  declaredList = [],
  belotes = [], // array of { seat, suit }
  hangingPoints = 0,
}) {
  const tricksWon = [0, 0];
  const cardPts = [0, 0];

  for (let i = 0; i < tricks.length; i++) {
    const trick = tricks[i];
    const winnerTeam = teamOf(trick.winner);
    tricksWon[winnerTeam] += 1;
    for (const play of trick.plays) {
      cardPts[winnerTeam] += cardPoints(play.card, contract);
    }
  }

  const lastTrickTeam = tricks.length > 0 ? teamOf(tricks[tricks.length - 1].winner) : 0;
  const last10 = [0, 0];
  if (tricks.length === 8) {
    last10[lastTrickTeam] = 10;
  }

  const { teamPoints: declPts, validDeclarations } = resolveDeclarations(declaredList);

  const belotePts = [0, 0];
  for (const b of belotes) {
    belotePts[teamOf(b.seat)] += 20;
  }

  const baseGameTotal = contract === 'clubs' || contract === 'diamonds' || contract === 'hearts' || contract === 'spades'
    ? 16
    : 26;

  // Check Валат (Capot)
  const capotTeam = tricksWon[0] === 8 ? 0 : tricksWon[1] === 8 ? 1 : null;

  if (capotTeam !== null) {
    const valatBonusGame = 9; // +90 raw points
    const totalDeclGame = (declPts[capotTeam] + belotePts[capotTeam]) / 10;
    const baseAward = (baseGameTotal + valatBonusGame) * multiplier;
    const award = baseAward + totalDeclGame + hangingPoints;

    const awarded = [0, 0];
    awarded[capotTeam] = award;

    return {
      outcome: capotTeam === contractTeam ? 'valat_won' : 'valat_vatre',
      isValat: true,
      valatTeam: capotTeam,
      tricksWon,
      cardPts,
      last10,
      declPts,
      belotePts,
      validDeclarations,
      rawTotal: [
        (contract === 'no_trump' ? (cardPts[0] + last10[0]) * 2 : cardPts[0] + last10[0]) + declPts[0] + belotePts[0],
        (contract === 'no_trump' ? (cardPts[1] + last10[1]) * 2 : cardPts[1] + last10[1]) + declPts[1] + belotePts[1],
      ],
      awarded,
      newHangingPoints: 0,
      hangingClaimedBy: hangingPoints > 0 ? capotTeam : null,
      multiplier,
    };
  }

  // Regular (non-Valat) round
  const baseRaw =
    contract === 'no_trump'
      ? [(cardPts[0] + last10[0]) * 2, (cardPts[1] + last10[1]) * 2]
      : [cardPts[0] + last10[0], cardPts[1] + last10[1]];

  const rawTotal = [
    baseRaw[0] + declPts[0] + belotePts[0],
    baseRaw[1] + declPts[1] + belotePts[1],
  ];

  const defTeam = 1 - contractTeam;
  const totalAnnGame = (declPts[0] + declPts[1] + belotePts[0] + belotePts[1]) / 10;

  let outcome;
  let awarded = [0, 0];
  let newHangingPoints = 0;
  let hangingClaimedBy = null;

  if (rawTotal[contractTeam] > rawTotal[defTeam]) {
    // Contract succeeded
    outcome = 'won';
    if (multiplier > 1) {
      awarded[contractTeam] = baseGameTotal * multiplier + totalAnnGame + hangingPoints;
      hangingClaimedBy = hangingPoints > 0 ? contractTeam : null;
    } else {
      const [b0, b1] = roundBasePoints(baseRaw[0], baseRaw[1], contract);
      awarded[0] = b0 + (declPts[0] + belotePts[0]) / 10;
      awarded[1] = b1 + (declPts[1] + belotePts[1]) / 10;
      awarded[contractTeam] += hangingPoints;
      hangingClaimedBy = hangingPoints > 0 ? contractTeam : null;
    }
  } else if (rawTotal[contractTeam] < rawTotal[defTeam]) {
    // Вътре!
    outcome = 'vatre';
    awarded[defTeam] = baseGameTotal * multiplier + totalAnnGame + hangingPoints;
    hangingClaimedBy = hangingPoints > 0 ? defTeam : null;
  } else {
    // Висяща (exact tie!)
    outcome = 'hanging';
    const roundTotalGame = baseGameTotal * multiplier + totalAnnGame;
    const halfDef = Math.floor(roundTotalGame / 2);
    const halfHang = roundTotalGame - halfDef;
    awarded[defTeam] = halfDef;
    newHangingPoints = hangingPoints + halfHang;
  }

  return {
    outcome,
    isValat: false,
    valatTeam: null,
    tricksWon,
    cardPts,
    last10,
    declPts,
    belotePts,
    validDeclarations,
    rawTotal,
    awarded,
    newHangingPoints,
    hangingClaimedBy,
    multiplier,
  };
}

/**
 * Determine if the match has ended (Target 151, cannot end on Valat if noEndOnValat is true, cannot end on tie).
 */
export function checkMatchWinner(scores, lastRoundWasValat = false, noEndOnValat = true) {
  if (noEndOnValat && lastRoundWasValat) return null;
  if (scores[0] < TARGET_SCORE && scores[1] < TARGET_SCORE) return null;
  if (scores[0] === scores[1]) return null;
  return scores[0] > scores[1] ? 0 : 1;
}
