import {
  DEFAULT_BOT_NAMES,
  DEFAULT_BOT_AVATARS,
  DEFAULT_BOT_RISK,
  CONTRACT_LABELS_BG,
  SUIT_SYMBOLS,
} from './constants.js';
import {
  createDeck,
  shuffleDeck,
  sortHand,
  nextSeat,
  teamOf,
  sameCard,
  createBiddingState,
  getLegalBids,
  applyBid,
  getLegalPlays,
  getTrickWinner,
  findDeclarations,
  resolveDeclarations,
  canDeclareBelote,
  calculateRoundScore,
  checkMatchWinner,
} from './rules.js?v=13';
import {
  buildBotObservation,
  chooseBotBid,
  chooseBotCard,
} from './bot.js';

/**
 * Host-authoritative Belote Game Engine.
 * Manages full match lifecycle, strict per-seat view sanitization,
 * and automatic scheduling of realistic bots.
 */
export class BeloteEngine {
  constructor(options = {}) {
    this.onStateChange = options.onStateChange || (() => {});
    this.onEvent = options.onEvent || (() => {});
    this.rng = options.rng || Math.random;
    this.fastMode = Boolean(options.fastMode); // true for unit/simulation tests

    this.timers = [];
    this.botTimer = null;
    this.state = null;
  }

  clearBotTimer() {
    if (this.botTimer !== null) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  clearTimers() {
    this.clearBotTimer();
    for (const id of this.timers) {
      clearTimeout(id);
    }
    this.timers = [];
  }

  schedule(fn, ms) {
    if (this.fastMode) {
      fn();
      return;
    }
    const id = setTimeout(() => {
      this.timers = this.timers.filter((t) => t !== id);
      fn();
    }, ms);
    this.timers.push(id);
  }

  startMatch({
    seats, // array of 4: { name, isBot, peerId? }
    botDifficulty = 'realistic',
    noEndOnValat = true,
    resume = null, // optional saved { scores, hangingPoints, roundNumber, dealer, roundHistory }
  }) {
    this.clearTimers();

    const normalizedSeats = [0, 1, 2, 3].map((i) => {
      const s = seats?.[i];
      if (s) {
        return {
          seat: i,
          name: s.name || DEFAULT_BOT_NAMES[i],
          isBot: Boolean(s.isBot),
          peerId: s.peerId || null,
          avatar: s.avatar || DEFAULT_BOT_AVATARS[i],
          riskFactor:
            typeof s.riskFactor === 'number'
              ? s.riskFactor
              : DEFAULT_BOT_RISK[i] ?? 0.5,
        };
      }
      return {
        seat: i,
        name: DEFAULT_BOT_NAMES[i],
        isBot: i !== 0,
        peerId: null,
        avatar: DEFAULT_BOT_AVATARS[i],
        riskFactor: DEFAULT_BOT_RISK[i] ?? 0.5,
      };
    });

    this.state = {
      matchId: `M-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      phase: 'bidding', // 'bidding' | 'redealPause' | 'playing' | 'trickPause' | 'roundSummary' | 'matchOver'
      seats: normalizedSeats,
      botDifficulty: 'realistic',
      noEndOnValat,
      scores: resume?.scores ? [...resume.scores] : [0, 0],
      hangingPoints: resume?.hangingPoints || 0,
      roundNumber: resume?.roundNumber || 0,
      dealer: typeof resume?.dealer === 'number' ? resume.dealer : Math.floor(this.rng() * 4),
      roundHistory: Array.isArray(resume?.roundHistory) ? [...resume.roundHistory] : [],
      matchWinner: null,

      // Per-round fields
      deck: [],
      hands: [[], [], [], []],
      bidding: null,
      contract: null,
      contractBidder: null,
      multiplier: 1,
      currentSeat: 0,
      currentTrick: [],
      lastTrick: null,
      completedTricks: [],
      availableDeclarations: [[], [], [], []],
      declaredList: [], // { seat, declaration }
      declarationsResolved: null,
      belotes: [], // { seat, suit }
      lastRoundResult: null,
      readySeats: [],
      statusMessage: '',
      actionBubbles: [null, null, null, null], // transient per-seat bubble { text, tone, ts }
    };

    this.startNextRound();
  }

  markPlayerReady(seat, mode = 'next_round') {
    const s = this.state;
    if (!s) return false;
    if (mode === 'next_round' && s.phase !== 'roundSummary') return false;
    if (mode === 'rematch' && s.phase !== 'matchOver') return false;

    if (!s.readySeats.includes(seat)) {
      s.readySeats.push(seat);
    }

    const humanSeats = s.seats.filter((st) => !st.isBot).map((st) => st.seat);
    const allReady = humanSeats.every((hs) => s.readySeats.includes(hs));

    if (allReady) {
      if (mode === 'next_round') {
        this.startNextRound();
      } else {
        this.startMatch({
          seats: s.seats,
          botDifficulty: s.botDifficulty,
          noEndOnValat: s.noEndOnValat,
        });
      }
      return true;
    }

    this.emitState();
    return false;
  }

  setSeatAsBot(seat, botName) {
    const s = this.state;
    if (!s || !s.seats[seat]) return;
    s.seats[seat].isBot = true;
    s.seats[seat].peerId = null;
    if (botName) s.seats[seat].name = botName;
    if (typeof s.seats[seat].riskFactor !== 'number') {
      s.seats[seat].riskFactor = DEFAULT_BOT_RISK[seat] ?? 0.5;
    }
    // Remove disconnected seat from readySeats so X/Y counts stay accurate
    s.readySeats = (s.readySeats || []).filter((r) => r !== seat);

    // Check if remaining humans are already all ready!
    if (s.phase === 'roundSummary' || s.phase === 'matchOver') {
      const humanSeats = s.seats.filter((st) => !st.isBot).map((st) => st.seat);
      if (humanSeats.length > 0 && humanSeats.every((hs) => s.readySeats.includes(hs))) {
        if (s.phase === 'roundSummary') {
          this.startNextRound();
        } else {
          this.startMatch({
            seats: s.seats,
            botDifficulty: s.botDifficulty,
            noEndOnValat: s.noEndOnValat,
          });
        }
        return;
      }
    }
    this.emitState();
    this.maybeTriggerBot();
  }

  setSeatAsHuman(seat, { name, peerId = null, avatar = null } = {}) {
    const s = this.state;
    if (!s || !s.seats[seat]) return false;
    const st = s.seats[seat];
    st.isBot = false;
    if (name) st.name = name;
    st.peerId = peerId;
    if (avatar) st.avatar = avatar;
    // Cancel only a pending bot move for this seat (never cancel trickPause/redealPause timers!)
    if ((s.phase === 'bidding' || s.phase === 'playing') && s.currentSeat === seat) {
      this.clearBotTimer();
    }
    this.emitState();
    return true;
  }

  completeTrickPause() {
    const s = this.state;
    if (!s || s.phase !== 'trickPause') return;
    const winner =
      typeof s.trickWinnerPreview === 'number'
        ? s.trickWinnerPreview
        : s.currentTrick.length > 0
        ? getTrickWinner(s.currentTrick, s.contract)
        : s.currentSeat;
    const finishedTrick = {
      plays: s.currentTrick.map((p) => ({ seat: p.seat, card: { ...p.card } })),
      winner,
    };
    if (s.completedTricks.length === 0 && s.declaredList.length > 0 && !s.declarationsResolved) {
      s.declarationsResolved = resolveDeclarations(s.declaredList);
    }
    s.completedTricks.push(finishedTrick);
    s.lastTrick = finishedTrick;
    s.currentTrick = [];
    s.trickWinnerPreview = null;
    this.clearBubbles();
    this.onEvent({ type: 'trick_collect', winner });

    if (s.completedTricks.length === 8) {
      this.finishRound();
    } else {
      s.phase = 'playing';
      s.currentSeat = winner;
      this.emitState();
      this.maybeTriggerBot();
    }
  }

  restoreState(snapshot) {
    if (!snapshot) return;
    this.clearTimers();
    this.state = JSON.parse(JSON.stringify(snapshot));
    const s = this.state;
    // Sanitize readySeats against bots after host migration
    s.readySeats = (s.readySeats || []).filter((seatIdx) => s.seats[seatIdx] && !s.seats[seatIdx].isBot);

    this.emitState();

    // Recover transient pause phases cleanly if host left mid-pause!
    if (s.phase === 'trickPause') {
      this.schedule(() => this.completeTrickPause(), this.fastMode ? 0 : 500);
      return;
    }
    if (s.phase === 'redealPause') {
      this.schedule(() => this.startNextRound(), this.fastMode ? 0 : 500);
      return;
    }
    if (s.phase === 'roundSummary' || s.phase === 'matchOver') {
      const humanSeats = s.seats.filter((st) => !st.isBot).map((st) => st.seat);
      if (humanSeats.length > 0 && humanSeats.every((hs) => s.readySeats.includes(hs))) {
        if (s.phase === 'roundSummary') this.startNextRound();
        else {
          this.startMatch({
            seats: s.seats,
            botDifficulty: s.botDifficulty,
            noEndOnValat: s.noEndOnValat,
          });
        }
        return;
      }
    }
    this.maybeTriggerBot();
  }

  setBubble(seat, text, tone = 'info') {
    if (!this.state) return;
    this.state.actionBubbles[seat] = {
      text,
      tone,
      ts: Date.now(),
    };
  }

  clearBubbles() {
    if (!this.state) return;
    this.state.actionBubbles = [null, null, null, null];
  }

  startNextRound() {
    this.clearTimers();
    const s = this.state;
    if (!s) return;

    s.roundNumber += 1;
    s.dealer = nextSeat(s.dealer);
    s.deck = shuffleDeck(createDeck(), this.rng);
    s.hands = [[], [], [], []];

    // Deal first 5 cards to each player (3 + 2)
    let cursor = 0;
    for (let i = 0; i < 4; i++) {
      const seat = (s.dealer + 1 + i) % 4;
      s.hands[seat].push(...s.deck.slice(cursor, cursor + 3));
      cursor += 3;
    }
    for (let i = 0; i < 4; i++) {
      const seat = (s.dealer + 1 + i) % 4;
      s.hands[seat].push(...s.deck.slice(cursor, cursor + 2));
      cursor += 2;
    }
    for (let i = 0; i < 4; i++) {
      s.hands[i] = sortHand(s.hands[i], null);
    }

    s.remainingDeck = s.deck.slice(cursor); // 12 cards left (3 per player)
    s.bidding = createBiddingState(s.dealer);
    s.contract = null;
    s.contractBidder = null;
    s.multiplier = 1;
    s.currentSeat = s.bidding.currentSeat;
    s.currentTrick = [];
    s.lastTrick = null;
    s.completedTricks = [];
    s.availableDeclarations = [[], [], [], []];
    s.declaredList = [];
    s.declarationsResolved = null;
    s.belotes = [];
    s.lastRoundResult = null;
    s.readySeats = [];
    s.phase = 'bidding';
    s.statusMessage = `Раздаване #${s.roundNumber} — Наддаване`;
    this.clearBubbles();

    this.onEvent({ type: 'deal', dealer: s.dealer });
    this.emitState();
    this.maybeTriggerBot();
  }

  submitBid(seat, action) {
    const s = this.state;
    if (!s || s.phase !== 'bidding') return { ok: false, error: 'Не е фаза на наддаване' };
    if (seat !== s.bidding.currentSeat) return { ok: false, error: 'Не си на ход' };

    try {
      s.bidding = applyBid(s.bidding, seat, action);
    } catch (err) {
      return { ok: false, error: err.message };
    }

    const bubbleText =
      action === 'pass'
        ? 'Пас'
        : action === 'kontra'
        ? 'Контра!'
        : action === 'rekontra'
        ? 'Реконтра!'
        : CONTRACT_LABELS_BG[action];
    const tone =
      action === 'pass'
        ? 'muted'
        : action === 'kontra' || action === 'rekontra'
        ? 'danger'
        : 'gold';

    this.setBubble(seat, bubbleText, tone);
    this.onEvent({ type: 'bid', seat, action });

    if (s.bidding.done) {
      if (s.bidding.allPassed) {
        s.phase = 'redealPause';
        s.statusMessage = 'Всички казаха Пас — ново раздаване...';
        this.emitState();
        this.schedule(() => this.startNextRound(), 1300);
        return { ok: true };
      }

      // Bidding succeeded! Deal remaining 3 cards to each player
      s.contract = s.bidding.contract;
      s.contractBidder = s.bidding.contractBidder;
      s.multiplier = s.bidding.multiplier;

      let cursor = 0;
      for (let i = 0; i < 4; i++) {
        const targetSeat = (s.dealer + 1 + i) % 4;
        s.hands[targetSeat].push(...s.remainingDeck.slice(cursor, cursor + 3));
        cursor += 3;
      }
      for (let i = 0; i < 4; i++) {
        s.hands[i] = sortHand(s.hands[i], s.contract);
        s.availableDeclarations[i] = findDeclarations(s.hands[i], s.contract);
      }

      s.phase = 'playing';
      s.currentSeat = nextSeat(s.dealer);
      const multLabel =
        s.multiplier === 4 ? ' (Реконтра)' : s.multiplier === 2 ? ' (Контра)' : '';
      s.statusMessage = `Игра: ${CONTRACT_LABELS_BG[s.contract]}${multLabel}`;
      this.onEvent({
        type: 'contract_set',
        seat: s.contractBidder,
        name: s.seats[s.contractBidder]?.name || '',
        contract: s.contract,
        multiplier: s.multiplier,
      });

      // Keep final bid bubbles briefly, then clear as play starts
      this.emitState();
      this.schedule(() => {
        if (this.state && this.state.phase === 'playing' && this.state.completedTricks.length === 0 && this.state.currentTrick.length === 0) {
          this.clearBubbles();
          this.emitState();
        }
      }, 900);

      this.maybeTriggerBot();
      return { ok: true };
    }

    s.currentSeat = s.bidding.currentSeat;
    this.emitState();
    this.maybeTriggerBot();
    return { ok: true };
  }

  submitPlay(seat, cardIdStr, options = {}) {
    const s = this.state;
    if (!s || s.phase !== 'playing') return { ok: false, error: 'Не е фаза на игра' };
    if (seat !== s.currentSeat) return { ok: false, error: 'Не си на ход' };

    const hand = s.hands[seat];
    const card = hand.find((c) => c.id === cardIdStr);
    if (!card) return { ok: false, error: 'Картата не е в ръката ти' };

    const legal = getLegalPlays(hand, s.currentTrick, s.contract, seat);
    if (!legal.some((c) => sameCard(c, card))) {
      return { ok: false, error: 'Невалиден ход по правилата на белота' };
    }

    // 1) Handle Trick 1 Declarations (Терца / 50 / 100 / Каре)
    const isFirstTrick = s.completedTricks.length === 0;
    const declareAnnouncements = options.declareAnnouncements !== false;
    if (isFirstTrick && declareAnnouncements && s.availableDeclarations[seat].length > 0) {
      const decls = s.availableDeclarations[seat];
      for (const d of decls) {
        s.declaredList.push({ seat, declaration: d });
      }
      const text = decls.map((d) => d.label).join(' + ');
      this.setBubble(seat, text, 'gold');
      this.onEvent({
        type: 'declaration',
        seat,
        name: s.seats[seat]?.name || '',
        text,
      });
    }
    if (isFirstTrick) {
      s.availableDeclarations[seat] = [];
    }

    // 2) Handle Белот (+20)
    const declareBelote = options.declareBelote !== false;
    const alreadyBeloteSuits = s.belotes
      .filter((b) => b.seat === seat)
      .map((b) => b.suit);
    if (
      declareBelote &&
      canDeclareBelote(hand, card, s.currentTrick, s.contract, alreadyBeloteSuits)
    ) {
      s.belotes.push({ seat, suit: card.suit });
      this.setBubble(seat, `Белот! ${SUIT_SYMBOLS[card.suit]} (+20)`, 'gold');
      this.onEvent({
        type: 'belote',
        seat,
        name: s.seats[seat]?.name || '',
        suit: card.suit,
      });
    }

    // 3) Remove card from hand & place on table
    s.hands[seat] = hand.filter((c) => !sameCard(c, card));
    s.currentTrick.push({ seat, card });
    this.onEvent({ type: 'card_play', seat, card });

    // 4) Check if trick is complete (4 cards)
    if (s.currentTrick.length === 4) {
      const winner = getTrickWinner(s.currentTrick, s.contract);
      const finishedTrick = {
        plays: s.currentTrick.map((p) => ({ seat: p.seat, card: { ...p.card } })),
        winner,
      };

      // After Trick 1 finishes, resolve competing declarations immediately so players know whose counted!
      if (s.completedTricks.length === 0 && s.declaredList.length > 0) {
        s.declarationsResolved = resolveDeclarations(s.declaredList);
      }

      s.phase = 'trickPause';
      s.trickWinnerPreview = winner;
      this.emitState();

      const pauseMs = this.fastMode ? 0 : 1150;
      this.schedule(() => this.completeTrickPause(), pauseMs);

      return { ok: true };
    }

    s.currentSeat = nextSeat(seat);
    this.emitState();
    this.maybeTriggerBot();
    return { ok: true };
  }

  finishRound() {
    const s = this.state;
    const contractTeam = teamOf(s.contractBidder);
    const result = calculateRoundScore({
      contract: s.contract,
      contractTeam,
      multiplier: s.multiplier,
      tricks: s.completedTricks,
      declaredList: s.declaredList,
      belotes: s.belotes,
      hangingPoints: s.hangingPoints,
    });

    s.scores[0] += result.awarded[0];
    s.scores[1] += result.awarded[1];
    s.hangingPoints = result.newHangingPoints;
    s.lastRoundResult = {
      roundNumber: s.roundNumber,
      contract: s.contract,
      contractBidder: s.contractBidder,
      contractTeam,
      ...result,
      scoresAfter: [...s.scores],
    };
    s.roundHistory.push(s.lastRoundResult);

    const winner = checkMatchWinner(s.scores, result.isValat, s.noEndOnValat);
    if (winner !== null) {
      s.matchWinner = winner;
      s.phase = 'matchOver';
      s.statusMessage =
        winner === 0 ? 'Победа за Отбор 1 (Юг/Север)!' : 'Победа за Отбор 2 (Изток/Запад)!';

      const valats = [0, 0];
      const belotesCount = [0, 0];
      for (const rh of s.roundHistory) {
        if (rh.isValat && (rh.valatTeam === 0 || rh.valatTeam === 1)) {
          valats[rh.valatTeam] += 1;
        }
        belotesCount[0] += Math.round((rh.belotePts?.[0] || 0) / 20);
        belotesCount[1] += Math.round((rh.belotePts?.[1] || 0) / 20);
      }

      this.emitState();
      this.onEvent({
        type: 'match_over',
        winner,
        matchRecord: {
          id: s.matchId,
          timestamp: Date.now(),
          scores: [...s.scores],
          winnerTeam: winner,
          roundsCount: s.roundHistory.length,
          valats,
          belotes: belotesCount,
          players: s.seats.map((st) => ({
            seat: st.seat,
            name: st.name,
            isBot: st.isBot,
            team: teamOf(st.seat),
          })),
        },
      });
    } else {
      s.phase = 'roundSummary';
      s.statusMessage = result.isValat
        ? 'Валат!'
        : result.outcome === 'vatre'
        ? 'Вътре!'
        : result.outcome === 'hanging'
        ? 'Висяща!'
        : `Край на раздаване #${s.roundNumber}`;

      this.emitState();
      this.onEvent({ type: 'round_over', result: s.lastRoundResult });

      // Classic BG Belote saying when a bot goes inside early in the match!
      if (
        result.outcome === 'vatre' &&
        s.seats[s.contractBidder]?.isBot &&
        s.scores[0] < 50 &&
        s.scores[1] < 50
      ) {
        this.onEvent({
          type: 'bot_comment',
          seat: s.contractBidder,
          text: 'Първо вътре не е вътре! 😎',
          kind: 'shout',
        });
      }
    }
  }

  maybeTriggerBot() {
    const s = this.state;
    if (!s) return;
    if (s.phase !== 'bidding' && s.phase !== 'playing') return;

    const seat = s.currentSeat;
    const seatInfo = s.seats[seat];
    if (!seatInfo || !seatInfo.isBot) return;

    this.clearBotTimer();

    const runBotTurn = () => {
      this.botTimer = null;
      if (!this.state) return;
      if (this.state.phase !== 'bidding' && this.state.phase !== 'playing') return;
      if (this.state.currentSeat !== seat) return;
      if (!this.state.seats[seat].isBot) return;

      // STRICT INFORMATION ISOLATION: bot ONLY receives sanitized observation!
      const obs = buildBotObservation(this.state, seat);

      if (this.state.phase === 'bidding') {
        const bid = chooseBotBid(obs, this.state.botDifficulty, this.rng);
        this.submitBid(seat, bid);
      } else if (this.state.phase === 'playing') {
        const chosenCard = chooseBotCard(obs, this.state.botDifficulty, this.rng);
        this.submitPlay(seat, chosenCard.id, {
          declareAnnouncements: true,
          declareBelote: true,
        });
      }
    };

    if (this.fastMode) {
      runBotTurn();
      return;
    }

    const delay =
      s.phase === 'bidding'
        ? 580 + Math.floor(this.rng() * 420)
        : 620 + Math.floor(this.rng() * 480);

    this.botTimer = setTimeout(runBotTurn, delay);
  }

  /**
   * Produces a STRICTLY sanitized view for a specific human seat.
   * Other seats' hands are NEVER included — only their card count!
   */
  getPlayerView(viewerSeat) {
    const s = this.state;
    if (!s) return null;

    const myHand = (s.hands[viewerSeat] || []).map((c) => ({ ...c }));
    const legalBids =
      s.phase === 'bidding' && s.currentSeat === viewerSeat
        ? getLegalBids(s.bidding, viewerSeat)
        : [];
    const legalPlays =
      s.phase === 'playing' && s.currentSeat === viewerSeat
        ? getLegalPlays(myHand, s.currentTrick, s.contract, viewerSeat).map((c) => c.id)
        : [];

    const alreadyBeloteSuits = s.belotes
      .filter((b) => b.seat === viewerSeat)
      .map((b) => b.suit);

    const beloteCardIds =
      s.phase === 'playing' && s.currentSeat === viewerSeat
        ? myHand
            .filter(
              (c) =>
                legalPlays.includes(c.id) &&
                canDeclareBelote(myHand, c, s.currentTrick, s.contract, alreadyBeloteSuits)
            )
            .map((c) => c.id)
        : [];

    const myPendingDeclarations =
      s.phase === 'playing' &&
      s.completedTricks.length === 0 &&
      s.currentSeat === viewerSeat
        ? s.availableDeclarations[viewerSeat] || []
        : [];

    return {
      viewerSeat,
      phase: s.phase,
      seats: s.seats.map((st, idx) => ({
        seat: st.seat,
        name: st.name,
        isBot: st.isBot,
        avatar: st.avatar,
        cardCount: s.hands[idx]?.length || 0,
      })),
      botDifficulty: s.botDifficulty,
      noEndOnValat: s.noEndOnValat,
      scores: [...s.scores],
      hangingPoints: s.hangingPoints,
      roundNumber: s.roundNumber,
      dealer: s.dealer,
      roundHistory: s.roundHistory,
      matchWinner: s.matchWinner,

      myHand,
      legalBids,
      legalPlays,
      beloteCardIds,
      myPendingDeclarations,

      bidding: s.bidding
        ? {
            currentSeat: s.bidding.currentSeat,
            contract: s.bidding.contract,
            contractBidder: s.bidding.contractBidder,
            multiplier: s.bidding.multiplier,
            history: s.bidding.history,
          }
        : null,
      contract: s.contract,
      contractBidder: s.contractBidder,
      multiplier: s.multiplier,
      currentSeat: s.currentSeat,
      currentTrick: s.currentTrick,
      trickWinnerPreview: s.trickWinnerPreview ?? null,
      lastTrick: s.lastTrick,
      tricksPlayedCount: s.completedTricks.length,
      tricksWonCount: [
        s.completedTricks.filter((t) => teamOf(t.winner) === 0).length,
        s.completedTricks.filter((t) => teamOf(t.winner) === 1).length,
      ],
      declaredList: s.declaredList.map((d) => ({
        seat: d.seat,
        label: d.declaration.label,
        points: d.declaration.points,
        type: d.declaration.type,
      })),
      declarationsResolved: s.declarationsResolved,
      belotes: s.belotes,
      lastRoundResult: s.lastRoundResult,
      readySeats: [...(s.readySeats || [])],
      humanSeatCount: s.seats.filter((st) => !st.isBot).length,
      statusMessage: s.statusMessage,
      actionBubbles: s.actionBubbles,
      isSpectator: false,
    };
  }

  /**
   * Produces a STRICTLY sanitized view for spectators:
   * NO player's private hand cards or legal moves are ever exposed!
   */
  getSpectatorView() {
    const base = this.getPlayerView(0);
    if (!base) return null;
    return {
      ...base,
      isSpectator: true,
      myHand: [],
      legalBids: [],
      legalPlays: [],
      beloteCardIds: [],
      myPendingDeclarations: [],
    };
  }

  emitState() {
    this.onStateChange(this);
  }
}
