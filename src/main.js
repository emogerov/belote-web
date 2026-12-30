import {
  SUIT_SYMBOLS,
  SUIT_NAMES_BG,
  SUIT_COLORS,
  CONTRACT_LABELS_BG,
  CONTRACT_SHORT_BG,
  SEAT_NAMES_BG,
  DEFAULT_BOT_NAMES,
  DEFAULT_BOT_AVATARS,
  DEFAULT_BOT_RISK,
  DEFAULT_USER_AVATAR,
  AVATAR_OPTIONS,
  DRINKS,
  SMOKES,
  BANTER_CATEGORIES,
  PARTNER_REPLIES_PRAISE,
  PARTNER_REPLIES_ROAST,
  OPPONENT_REPLIES,
  FIFTH_GUY_REACTIONS,
} from './constants.js?v=15';
import { teamOf, partnerOf, nextSeat, isTrumpSuit } from './rules.js?v=15';
import { BeloteEngine } from './engine.js?v=15';
import { MultiplayerManager } from './network.js?v=15';
import { sound } from './sound.js?v=15';
import { renderDrinkGlassSVG, renderChipsSVG, renderSmokeSVG } from './drinks-svg.js?v=15';
import { renderAvatarPortraitSVG } from './avatar-preview.js?v=15';
import {
  loadMatchRecords,
  recordMatch,
  mergeOnlineMatchRecords,
  getOnlineMatchRecords,
  clearMatchRecords,
  computeLeaderboard,
  saveSoloProgress,
  loadSoloProgress,
  clearSoloProgress,
} from './storage.js?v=15';

const $ = (id) => document.getElementById(id);

const appState = {
  mode: 'menu', // 'menu' | 'solo' | 'online_host' | 'online_guest'
  currentView: null,
  lobby: null,
  myLobbySeat: 0,
  declareAnnouncements: true,
  declareBelote: true,
  lastSeenRound: 0,
  activeLeaderboardTab: 'solo',
  myDrinkId: 'beer',
  mySmokeId: 'none',
  myAvatar: { ...DEFAULT_USER_AVATAR },
  seatDrinks: [
    { drinkId: 'beer', level: 100 },
    { drinkId: 'wine', level: 100 },
    { drinkId: 'whiskey', level: 100 },
    { drinkId: 'cocktail', level: 100 },
  ],
  seatSmokes: [
    { smokeId: 'none', level: 100 },
    { smokeId: 'none', level: 100 },
    { smokeId: 'none', level: 100 },
    { smokeId: 'none', level: 100 },
  ],
  recentSipTimes: [],
  recentPuffTimes: [],
  smokeStartedAt: 0,
  fastSmokeCommentFired: false,
  drunkLevel: 0,
  drunkDialogueFired: false,
  highLevel: 0,
  highDialogueFired: false,
  banterTimers: [null, null, null, null],
  fifthGuyBubbleTimer: null,
  centerCalloutTimer: null,
  lastBanterAt: 0,
  lastLocalBanterText: '',
  lastLocalBanterTs: 0,
  lastSlipperAt: 0,
  unreadChatCount: 0,
};

let engine = null;
let scene3d = null;
let scene3dLoading = false;

async function ensureScene3D() {
  if (scene3d || scene3dLoading) return scene3d;
  const canvas = $('scene3d-canvas');
  if (!canvas) return null;
  scene3dLoading = true;
  try {
    const mod = await import('./scene3d.js?v=15');
    scene3d = new mod.BeloteScene3D(canvas, {
      onFifthGuyClicked: () => throwSlipperNow(),
      onNotebookClicked: () => openScoresheet(),
    });
    $('table-felt').classList.add('scene3d-active');
    if (appState.currentView) {
      syncScene3DFromView(appState.currentView);
    }
  } catch (err) {
    console.warn('3D scene fallback to 2D:', err);
  } finally {
    scene3dLoading = false;
  }
  return scene3d;
}

function syncScene3DFromView(view) {
  if (!scene3d || !view) return;
  const viewerSeat = view.viewerSeat;
  const myTeam = teamOf(viewerSeat);
  const oppTeam = 1 - myTeam;
  const seatsByRel = {};
  const drinksByRel = {};
  const smokesByRel = {};
  for (let rel = 0; rel < 4; rel++) {
    const abs = (viewerSeat + rel) % 4;
    seatsByRel[rel] = view.seats[abs];
    drinksByRel[rel] = appState.seatDrinks[abs] || { drinkId: 'beer', level: 100 };
    smokesByRel[rel] = appState.seatSmokes[abs] || { smokeId: 'none', level: 100 };
  }
  scene3d.syncSeats(seatsByRel, viewerSeat);
  scene3d.syncDrinks(drinksByRel);
  scene3d.syncSmokes(smokesByRel);
  scene3d.syncTrickCards(
    view.currentTrick,
    viewerSeat,
    view.contract,
    view.trickWinnerPreview,
    view.lastTrick?.winner ?? null,
    view.tricksWonCount?.[myTeam] || 0,
    view.tricksWonCount?.[oppTeam] || 0
  );

  // Always keep the high-res handwritten 3D notebook strictly up to date!
  const isEndView = view.phase === 'roundSummary' || view.phase === 'matchOver';
  scene3d.updateNotebook(view.roundHistory, view.scores, myTeam, isEndView, {
    seats: view.seats,
    matchWinner: view.matchWinner,
  });
  if (!isEndView && scene3d.cameraMode === 'notebook') {
    scene3d.resetCamera();
  }
}
const net = new MultiplayerManager({
  onLobbyUpdate: (lobby, mySeat) => {
    appState.lobby = lobby;
    appState.myLobbySeat = mySeat;
    renderLobby();
  },
  onGameView: (view) => {
    const wasInMenu = appState.currentView === null;
    appState.currentView = view;
    showScreen('game');
    ensureScene3D();
    if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
      $('btn-chat-toggle').classList.remove('hidden');
    }
    if (wasInMenu && appState.mode === 'online_guest') {
      initTableDrinks();
    }
    renderGameView(view);
  },
  onGameEvent: (event) => {
    handleGameEventAudioAndToast(event);
  },
  onChat: (payload) => {
    appendChatMessage(payload);
    if (payload.system) return;

    const drawerClosed = $('chat-drawer').classList.contains('hidden');
    const isFromMe =
      (net.mySeat >= 0 && payload.seat === net.mySeat) ||
      (net.mySeat === -1 && payload.name === `👀 ${net.myName}`);

    if (drawerClosed && !isFromMe) {
      incrementUnreadChat();
      sound.chatNotify();
    }

    // Show each player's chat message directly under THAT speaker's nameplate for 6.5s!
    if (appState.currentView) {
      if (typeof payload.seat === 'number' && payload.seat >= 0 && payload.seat <= 3) {
        showBanterBubble(payload.seat, `💬 ${payload.text}`, 'chat', 6500);
      } else {
        showFifthGuyReaction(`💬 ${payload.name}: ${payload.text}`, 6500);
      }
    } else if (drawerClosed) {
      showChatNotification(payload.name, payload.text);
    }
  },
  onStatus: (msg) => {
    setMenuStatus(msg, 'ok');
  },
  onError: (msg) => {
    setMenuStatus(msg, 'error');
    showToast(`⚠️ ${msg}`);
  },
  onActionFromGuest: (seat, payload) => {
    handleHostAction(seat, payload);
  },
  onGuestDisconnected: (seat, leftName, botName) => {
    showToast(`⚠️ ${leftName} напусна. ${botName} пое мястото!`);
    if (engine && engine.state) {
      engine.setSeatAsBot(seat, botName);
      net.broadcastGameState(engine);
    }
  },
  onGuestRejoined: (seat, playerName, avatar, peerId) => {
    showToast(`🔄 ${playerName} се върна на мястото си!`);
    if (engine && engine.state) {
      engine.setSeatAsHuman(seat, { name: playerName, peerId, avatar });
      net.broadcastGameState(engine);
    }
  },
  onHostPromoted: ({ lobby, mySeat, engineState, oldHostName }) => {
    appState.lobby = lobby;
    appState.myLobbySeat = mySeat;
    if (appState.mode === 'online_guest') {
      appState.mode = 'online_host';
    }
    showToast(`👑 ${oldHostName || 'Домакинът'} излезе — ти пое стаята!`);
    if (engineState && lobby?.started) {
      createEngineForMode(true);
      engine.restoreState(engineState);
    } else {
      renderLobby();
    }
  },
  onReturnToLobby: ({ lobby, mySeat, byName }) => {
    returnToOnlineRoomLobby(lobby, mySeat, byName);
  },
  onLeaderboardSync: (incomingRecords) => {
    mergeOnlineMatchRecords(incomingRecords);
    if (!$('modal-leaderboard').classList.contains('hidden')) {
      renderLeaderboard();
    }
  },
  getLocalOnlineRecords: () => getOnlineMatchRecords(),
  onDrinkEvent: (payload) => {
    handleIncomingDrinkEvent(payload);
  },
  onSmokeEvent: (payload) => {
    handleIncomingSmokeEvent(payload);
  },
  onBanter: (payload) => {
    handleIncomingBanter(payload);
  },
  onSlipperThrow: (payload) => {
    handleIncomingSlipperThrow(payload);
  },
});

/* ==================== HELPERS ==================== */
function showToast(text, durationMs = 3400) {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, durationMs);
}

function updateUnreadChatBadge() {
  const badge = $('chat-unread-dot');
  const btn = $('btn-chat-toggle');
  if (!badge || !btn) return;
  const count = appState.unreadChatCount || 0;
  if (count > 0) {
    badge.textContent = count > 9 ? '9+' : String(count);
    badge.classList.remove('hidden');
    btn.classList.add('has-unread');
  } else {
    badge.classList.add('hidden');
    btn.classList.remove('has-unread');
  }
}

function incrementUnreadChat() {
  appState.unreadChatCount = (appState.unreadChatCount || 0) + 1;
  updateUnreadChatBadge();
}

function clearUnreadChat() {
  appState.unreadChatCount = 0;
  updateUnreadChatBadge();
  const stack = $('chat-notif-stack');
  if (stack) stack.innerHTML = '';
}

function showChatNotification(senderName, text) {
  const stack = $('chat-notif-stack');
  if (!stack) return;

  // Keep at most 4 stacked chat cards so they never flood the screen
  while (stack.children.length >= 4) {
    stack.firstElementChild?.remove();
  }

  const card = document.createElement('div');
  card.className = 'chat-notif-card';
  card.title = 'Кликни, за да отвориш чата';

  const sender = document.createElement('span');
  sender.className = 'chat-notif-sender';
  sender.textContent = `💬 ${senderName || 'Играч'}`;

  const body = document.createElement('span');
  body.className = 'chat-notif-text';
  body.textContent = text;

  card.appendChild(sender);
  card.appendChild(body);
  card.addEventListener('click', () => {
    $('chat-drawer').classList.remove('hidden');
    clearUnreadChat();
    const list = $('chat-messages');
    if (list) list.scrollTop = list.scrollHeight;
  });

  stack.appendChild(card);

  // Stay readable for 6.5 seconds before gently fading out!
  setTimeout(() => {
    card.style.opacity = '0';
    card.style.transform = 'translateX(14px)';
    setTimeout(() => card.remove(), 320);
  }, 6500);
}

function setMenuStatus(msg, type = 'ok') {
  const el = $('menu-status');
  if (!msg) {
    el.classList.add('hidden');
    return;
  }
  el.textContent = msg;
  el.className = `menu-status ${type}`;
}

function showScreen(name) {
  $('menu-screen').classList.toggle('hidden', name !== 'menu');
  $('game-screen').classList.toggle('hidden', name !== 'game');
}

function getPlayerName() {
  const raw = $('player-name-input').value.trim();
  const name = raw || 'Играч';
  try {
    localStorage.setItem('bgbelote_name', name);
  } catch {}
  return name;
}

function showCenterCallout(subTitle, mainText, tone = 'gold', durationMs = 2600) {
  const box = $('center-callout');
  const sub = $('center-callout-sub');
  const main = $('center-callout-main');
  if (!box || !sub || !main) return;

  if (appState.centerCalloutTimer) {
    clearTimeout(appState.centerCalloutTimer);
  }
  sub.textContent = subTitle || '';
  sub.classList.toggle('hidden', !subTitle);
  main.textContent = mainText;
  box.className = `center-callout tone-${tone}`;
  void box.offsetWidth;

  appState.centerCalloutTimer = setTimeout(() => {
    box.classList.add('hidden');
    appState.centerCalloutTimer = null;
  }, durationMs);
}

function handleGameEventAudioAndToast(ev) {
  if (!ev) return;
  if (ev.type === 'deal') {
    sound.deal();
    if (scene3d) {
      scene3d.resetCamera();
      const dealerRel =
        typeof ev.dealer === 'number'
          ? (ev.dealer - getMyAbsSeat() + 4) % 4
          : 0;
      scene3d.animateDeal(dealerRel);
    }
  } else if (ev.type === 'bid') sound.bid();
  else if (ev.type === 'contract_set') {
    const mult = ev.multiplier === 4 ? ' (Реконтра ×4)' : ev.multiplier === 2 ? ' (Контра ×2)' : '';
    const who = ev.name || appState.currentView?.seats?.[ev.seat]?.name || 'Играч';
    showCenterCallout(
      `${who} обяви играта`,
      `${CONTRACT_LABELS_BG[ev.contract] || ''}${mult}`,
      ev.multiplier > 1 ? 'danger' : 'contract',
      2400
    );
  } else if (ev.type === 'card_play') sound.cardPlay();
  else if (ev.type === 'trick_collect') {
    sound.trickCollect();
    maybeCasualTableSip();
    maybeRandomBotSlipperThrow();
  } else if (ev.type === 'belote') {
    sound.belote();
    const who = ev.name || appState.currentView?.seats?.[ev.seat]?.name || 'Играч';
    showCenterCallout(`${who} обяви`, `Белот! ${SUIT_SYMBOLS[ev.suit] || ''} (+20)`, 'gold', 2700);
  } else if (ev.type === 'declaration') {
    sound.belote();
    const who = ev.name || appState.currentView?.seats?.[ev.seat]?.name || 'Играч';
    showCenterCallout(`${who} обяви премия`, ev.text, 'gold', 2800);
  } else if (ev.type === 'bot_comment') {
    setTimeout(() => {
      handleIncomingBanter({ seat: ev.seat, text: ev.text, kind: ev.kind || 'shout' });
    }, 650);
  } else if (ev.type === 'round_over') {
    sound.scribble();
    if (scene3d && appState.currentView) {
      const myTeam = teamOf(appState.currentView.viewerSeat);
      scene3d.zoomToNotebook(
        appState.currentView.roundHistory,
        appState.currentView.scores,
        myTeam,
        { seats: appState.currentView.seats, matchWinner: null }
      );
    }
    if (appState.mode === 'solo' && engine?.state) {
      saveSoloProgress({
        playerName: engine.state.seats[0]?.name || getPlayerName(),
        scores: [...engine.state.scores],
        hangingPoints: engine.state.hangingPoints,
        roundNumber: engine.state.roundNumber,
        dealer: engine.state.dealer,
        roundHistory: engine.state.roundHistory,
        noEndOnValat: engine.state.noEndOnValat,
        savedAt: Date.now(),
      });
      refreshResumeButton();
    }
  } else if (ev.type === 'match_over') {
    sound.highFive();
    sound.win();
    if (scene3d && appState.currentView) {
      const myTeam = teamOf(appState.currentView.viewerSeat);
      const weWon = ev.winner === myTeam;
      // 1) Celebratory 3D High-Five!
      scene3d.animateHighFive(weWon);
      // 2) Then zoom squarely onto the handwritten notebook with the final match score!
      setTimeout(() => {
        if (scene3d && appState.currentView && appState.currentView.phase === 'matchOver') {
          sound.scribble();
          scene3d.zoomToNotebook(
            appState.currentView.roundHistory,
            appState.currentView.scores,
            myTeam,
            { seats: appState.currentView.seats, matchWinner: ev.winner }
          );
          $('table-felt').classList.add('notebook-focus-mode');
          $('notebook-continue-bar').classList.remove('hidden');
        }
      }, 1650);
    }
    if (ev.matchRecord) {
      const mode = appState.mode === 'solo' ? 'solo' : 'online';
      recordMatch({ ...ev.matchRecord, mode });
      if (mode === 'solo') {
        clearSoloProgress();
        refreshResumeButton();
      } else if (appState.mode === 'online_host') {
        net.broadcastLeaderboardSync(getOnlineMatchRecords());
      }
    }
  }
}

function getDrinkById(id) {
  return DRINKS.find((d) => d.id === id) || DRINKS[0];
}

function getMyAbsSeat() {
  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    return net.mySeat >= 0 ? net.mySeat : 0;
  }
  if (appState.currentView) return appState.currentView.viewerSeat;
  return 0;
}

function isLocalSpectator() {
  return (
    Boolean(appState.currentView?.isSpectator) ||
    ((appState.mode === 'online_host' || appState.mode === 'online_guest') && net.mySeat === -1)
  );
}

function getSmokeById(id) {
  return SMOKES.find((s) => s.id === id) || SMOKES[0];
}

function initTableDrinks() {
  const mySeat = getMyAbsSeat();
  const others = DRINKS.filter((d) => d.id !== appState.myDrinkId);
  for (let s = 0; s < 4; s++) {
    if (s === mySeat) {
      appState.seatDrinks[s] = { drinkId: appState.myDrinkId, level: 100 };
      appState.seatSmokes[s] = { smokeId: appState.mySmokeId, level: 100 };
    } else {
      const pick = others[(s + Math.floor(Math.random() * others.length)) % others.length] || DRINKS[0];
      appState.seatDrinks[s] = { drinkId: pick.id, level: 100 };
      appState.seatSmokes[s] = { smokeId: 'none', level: 100 };
    }
  }
  appState.recentSipTimes = [];
  appState.recentPuffTimes = [];
  appState.smokeStartedAt = 0;
  appState.fastSmokeCommentFired = false;
  appState.drunkLevel = 0;
  appState.drunkDialogueFired = false;
  appState.highLevel = 0;
  appState.highDialogueFired = false;
  applyDrunkVisuals();
  renderMyCup();
  renderMySmokeBtn();
  renderOpponentCups();
  if (scene3d && appState.currentView) {
    syncScene3DFromView(appState.currentView);
  }

  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendDrinkEvent({ action: 'select', drinkId: appState.myDrinkId, level: 100 });
    net.sendSmokeEvent({ action: 'select', smokeId: appState.mySmokeId, level: 100 });
  }
}

function selectMySmoke(smokeId) {
  appState.mySmokeId = SMOKES.some((s) => s.id === smokeId) ? smokeId : 'none';
  try {
    localStorage.setItem('bgbelote_smoke', appState.mySmokeId);
  } catch {}
  const mySeat = getMyAbsSeat();
  appState.seatSmokes[mySeat] = { smokeId: appState.mySmokeId, level: 100 };
  appState.smokeStartedAt = 0;
  appState.fastSmokeCommentFired = false;
  renderSmokePicker();
  renderMySmokeBtn();
  if (scene3d && appState.currentView) syncScene3DFromView(appState.currentView);
  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendSmokeEvent({ action: 'select', smokeId: appState.mySmokeId, level: 100 });
  }
}

function renderSmokePicker() {
  const box = $('menu-smoke-picker');
  if (!box) return;
  box.innerHTML = '';
  for (const s of SMOKES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `smoke-opt ${s.id === appState.mySmokeId ? 'active' : ''}`;
    btn.innerHTML = `${renderSmokeSVG(s.id, 'icon', 100)}<span>${s.name}</span>`;
    btn.addEventListener('click', () => selectMySmoke(s.id));
    box.appendChild(btn);
  }
}

function renderMySmokeBtn() {
  const btn = $('btn-puff-smoke');
  const slot = $('my-smoke-slot');
  const caption = $('my-smoke-caption');
  if (!btn || !slot || !caption) return;
  const mySeat = getMyAbsSeat();
  const st = appState.seatSmokes[mySeat] || { smokeId: appState.mySmokeId, level: 100 };
  if (!st.smokeId || st.smokeId === 'none') {
    btn.classList.add('hidden');
    return;
  }
  const item = getSmokeById(st.smokeId);
  const empty = st.level <= 0;
  btn.title = empty
    ? `${item.refillLabel} (${item.name})`
    : `Дръпни (${item.name})`;
  btn.classList.toggle('is-empty', empty);
  slot.innerHTML = renderSmokeSVG(st.smokeId, 'btn', st.level);
  caption.textContent = empty ? item.refillLabel : item.name;
  btn.classList.remove('hidden');
}

function animateSmokeBtnPuff() {
  const slot = $('my-smoke-slot');
  const btn = $('btn-puff-smoke');
  if (!slot || !btn) return;
  slot.classList.remove('puffing');
  void slot.offsetWidth;
  slot.classList.add('puffing');
  setTimeout(() => slot.classList.remove('puffing'), 520);

  // Spawn 2 small floating CSS smoke wisps right above the button!
  for (let i = 0; i < 2; i++) {
    const wisp = document.createElement('span');
    wisp.className = 'btn-smoke-wisp';
    wisp.style.left = `${44 + i * 16}%`;
    wisp.style.animationDelay = `${i * 110}ms`;
    btn.appendChild(wisp);
    setTimeout(() => wisp.remove(), 900);
  }
}

function triggerFastSmokeComment(smokerAbsSeat) {
  const otherSeats = [0, 1, 2, 3].filter((s) => s !== smokerAbsSeat);
  const speakerSeat = otherSeats[Math.floor(Math.random() * otherSeats.length)];
  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendSmokeEvent({ action: 'fast_smoke' });
  } else {
    setTimeout(() => {
      if (!appState.currentView) return;
      handleIncomingBanter({
        seat: speakerSeat,
        text: 'Много пушиш...',
        kind: 'roast',
      });
    }, 650);
  }
}

function triggerHighDialogue(smokerAbsSeat) {
  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendBanter('Бая се надрах', 'shout');
  } else {
    handleIncomingBanter({
      seat: smokerAbsSeat,
      text: 'Бая се надрах',
      kind: 'shout',
    });
  }
}

function takeMyPuff() {
  const mySeat = getMyAbsSeat();
  const st = appState.seatSmokes[mySeat] || { smokeId: appState.mySmokeId, level: 100 };
  if (!st.smokeId || st.smokeId === 'none') return;
  const item = getSmokeById(st.smokeId);

  if (st.level <= 0) {
    // Reload / light fresh cigarette, cigar, or roll a fresh joint!
    st.level = 100;
    appState.seatSmokes[mySeat] = st;
    appState.smokeStartedAt = 0;
    appState.fastSmokeCommentFired = false;
    sound.lighter();
    renderMySmokeBtn();
    if (scene3d && appState.currentView) syncScene3DFromView(appState.currentView);
    const msg =
      st.smokeId === 'joint'
        ? 'Сви си нов коз!'
        : st.smokeId === 'cigar'
        ? 'Запали си нова пура!'
        : 'Запали си нова цигара!';
    showToast(msg);
    if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
      net.sendSmokeEvent({ action: 'refill', smokeId: st.smokeId, level: 100 });
    }
    return;
  }

  const now = Date.now();
  if (!appState.smokeStartedAt) appState.smokeStartedAt = now;

  const step = Math.round(100 / Math.max(1, item.maxPuffs || 4));
  st.level = Math.max(0, st.level - step);
  if (st.level < 12) st.level = 0;
  appState.seatSmokes[mySeat] = st;

  sound.puff();
  animateSmokeBtnPuff();
  renderMySmokeBtn();
  if (scene3d) scene3d.animatePuff(0, st.level);

  // Track fast smoking cadence
  appState.recentPuffTimes = appState.recentPuffTimes.filter((t) => now - t <= 16000);
  appState.recentPuffTimes.push(now);
  const fastPuffs = appState.recentPuffTimes.length;
  const finishedFast = st.level === 0 && now - appState.smokeStartedAt <= 16000;

  if (st.smokeId === 'joint') {
    let gain = 10;
    if (fastPuffs === 2) gain = 20;
    else if (fastPuffs >= 3) gain = 30;
    if (finishedFast) gain = Math.max(gain, 40);

    appState.highLevel = Math.min(100, appState.highLevel + gain);
    applyDrunkVisuals();

    if (appState.highLevel >= 35 && !appState.highDialogueFired) {
      appState.highDialogueFired = true;
      triggerHighDialogue(mySeat);
    }
  } else if (st.smokeId === 'cigarette' || st.smokeId === 'cigar') {
    if (!appState.fastSmokeCommentFired && (finishedFast || fastPuffs >= 4)) {
      appState.fastSmokeCommentFired = true;
      triggerFastSmokeComment(mySeat);
    }
  }

  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendSmokeEvent({ action: 'puff', smokeId: st.smokeId, level: st.level });
  }
}

function handleIncomingSmokeEvent(payload) {
  if (!payload || typeof payload.seat !== 'number') return;
  if (payload.action === 'fast_smoke') {
    if (appState.mode === 'online_host' && appState.currentView) {
      const others = [0, 1, 2, 3].filter((s) => s !== payload.seat);
      const speakerSeat = others[Math.floor(Math.random() * others.length)];
      setTimeout(() => {
        if (!appState.currentView) return;
        net.broadcastBanter({
          seat: speakerSeat,
          name: appState.currentView.seats[speakerSeat]?.name || 'Играч',
          text: 'Много пушиш...',
          kind: 'roast',
        });
      }, 650);
    }
    return;
  }

  const viewerSeat = getMyAbsSeat();
  if (payload.seat === viewerSeat) return;

  const existing = appState.seatSmokes[payload.seat] || { smokeId: 'none', level: 100 };
  if (payload.smokeId) existing.smokeId = payload.smokeId;
  if (typeof payload.level === 'number') existing.level = payload.level;
  appState.seatSmokes[payload.seat] = existing;

  if (payload.action === 'puff' && scene3d) {
    const rel = (payload.seat - viewerSeat + 4) % 4;
    scene3d.animatePuff(rel, existing.level);
  } else if (scene3d && appState.currentView) {
    syncScene3DFromView(appState.currentView);
  }
}

function selectMyDrink(drinkId) {
  const drink = getDrinkById(drinkId);
  appState.myDrinkId = drink.id;
  try {
    localStorage.setItem('bgbelote_drink', drink.id);
  } catch {}

  const mySeat = getMyAbsSeat();
  appState.seatDrinks[mySeat] = { drinkId: drink.id, level: 100 };
  renderDrinkPickers();
  renderMyCup();

  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendDrinkEvent({ action: 'select', drinkId: drink.id, level: 100 });
  }
}

function renderDrinkPickers() {
  const container = $('menu-drink-picker');
  if (!container) return;
  container.innerHTML = '';
  for (const d of DRINKS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `drink-opt ${d.id === appState.myDrinkId ? 'active' : ''}`;
    btn.innerHTML = `${renderDrinkGlassSVG(d.id, 100, 'icon')}<span>${d.name}</span>`;
    btn.addEventListener('click', () => selectMyDrink(d.id));
    container.appendChild(btn);
  }
}

function renderMyCup() {
  const mySeat = getMyAbsSeat();
  const state = appState.seatDrinks[mySeat] || { drinkId: appState.myDrinkId, level: 100 };
  const drink = getDrinkById(state.drinkId);
  const visual = $('my-cup-visual');
  const caption = $('my-cup-caption');
  if (!visual || !caption) return;

  visual.innerHTML = renderDrinkGlassSVG(drink.id, state.level, 'lg');
  caption.textContent = state.level > 0 ? drink.name : 'Налей';
}

function renderOpponentCups() {
  // Opponents' real 3D glasses are rendered directly on the wooden table (no 2D badge clutter!)
}

function animateCupSip(rel) {
  if (rel === 0) {
    const glass = $('my-cup-visual');
    if (!glass) return;
    glass.classList.remove('sipping');
    void glass.offsetWidth;
    glass.classList.add('sipping');
    setTimeout(() => glass.classList.remove('sipping'), 320);
  } else {
    const mini = $(`drink-rel-${rel}`);
    if (!mini) return;
    mini.classList.remove('sipping');
    void mini.offsetWidth;
    mini.classList.add('sipping');
    setTimeout(() => mini.classList.remove('sipping'), 360);
  }
}

function applyDrunkVisuals() {
  const hand = $('my-hand');
  const trick = $('trick-slots');
  const canvas3d = $('scene3d-canvas');
  const chipsBtn = $('btn-eat-chips');
  const chipsCallout = $('chips-callout-text');
  if (!hand || !trick || !chipsBtn) return;

  const dizzy = Math.max(appState.drunkLevel, appState.highLevel);
  const isHighDominant = appState.highLevel > appState.drunkLevel && appState.highLevel >= 35;

  // Tuned blur so you can still read & play your cards while dizzy (eating is strictly optional!)
  let blurPx = 0;
  if (dizzy >= 85) blurPx = 2.9;
  else if (dizzy >= 60) blurPx = 2.1;
  else if (dizzy >= 35) blurPx = 1.4;

  hand.style.setProperty('--card-blur', `${blurPx}px`);
  trick.style.setProperty('--card-blur', `${(blurPx * 0.75).toFixed(2)}px`);
  if (canvas3d) {
    canvas3d.style.setProperty('--card-blur', `${(blurPx * 0.65).toFixed(2)}px`);
    canvas3d.classList.toggle('high-haze', isHighDominant);
  }
  hand.classList.toggle('drunk-sway', dizzy >= 45);

  if (chipsCallout) {
    chipsCallout.textContent = isHighDominant
      ? 'бая огладня, хапни малко'
      : 'май не ти е добре, хапни малко';
  }

  // Optional Chips button floats cleanly above the cards — never blocks playing!
  chipsBtn.classList.toggle('hidden', dizzy < 35);
}

function triggerDrunkDialogue(drunkAbsSeat) {
  const view = appState.currentView;
  const drunkAvatar = view?.seats?.[drunkAbsSeat]?.avatar || appState.myAvatar;
  const pronoun = drunkAvatar?.gender === 'female' ? 'Тая' : 'Тоя';
  const partnerSeat = partnerOf(drunkAbsSeat);

  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendBanter('Май ми стана лошо... 🤢', 'roast');
    net.sendDrinkEvent({ action: 'drunk', gender: drunkAvatar?.gender || 'male' });
  } else {
    handleIncomingBanter({ seat: drunkAbsSeat, text: 'Май ми стана лошо... 🤢', kind: 'roast' });
    setTimeout(() => {
      if (!appState.currentView) return;
      handleIncomingBanter({
        seat: partnerSeat,
        text: `${pronoun} пак се направи на боклук! 🤦`,
        kind: 'roast',
      });
    }, 950);
  }
}

function takeMySip() {
  const mySeat = getMyAbsSeat();
  const st = appState.seatDrinks[mySeat] || { drinkId: appState.myDrinkId, level: 100 };
  const drink = getDrinkById(st.drinkId);

  if (st.level <= 0) {
    // Refill glass
    st.level = 100;
    appState.seatDrinks[mySeat] = st;
    sound.pour();
    renderMyCup();
    if (scene3d && appState.currentView) syncScene3DFromView(appState.currentView);
    showToast(`Наля си нова чаша ${drink.name.toLowerCase()}!`);
    if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
      net.sendDrinkEvent({ action: 'refill', drinkId: st.drinkId, level: 100 });
    }
    return;
  }

  // Take a sip!
  st.level = Math.max(0, st.level - 25);
  appState.seatDrinks[mySeat] = st;
  sound.sip();
  animateCupSip(0);
  renderMyCup();
  if (scene3d) scene3d.animateSip(0, st.level);

  // Detect fast drinking
  const now = Date.now();
  appState.recentSipTimes = appState.recentSipTimes.filter((t) => now - t <= 14000);
  appState.recentSipTimes.push(now);
  const fastSips = appState.recentSipTimes.length;

  let gain = 7;
  if (fastSips === 2) gain = 18;
  else if (fastSips >= 3) gain = 28;

  appState.drunkLevel = Math.min(100, appState.drunkLevel + gain * drink.strength);
  applyDrunkVisuals();

  if (appState.drunkLevel >= 35 && !appState.drunkDialogueFired) {
    appState.drunkDialogueFired = true;
    triggerDrunkDialogue(mySeat);
  }

  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendDrinkEvent({ action: 'sip', drinkId: st.drinkId, level: st.level });
  }
}

function eatChipsToSoberUp() {
  sound.crunch();
  appState.drunkLevel = 0;
  appState.drunkDialogueFired = false;
  appState.highLevel = 0;
  appState.highDialogueFired = false;
  appState.recentSipTimes = [];
  appState.recentPuffTimes = [];
  applyDrunkVisuals();
  showToast('Хруп-хруп! Вече си свеж и виждаш ясно!');
  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendDrinkEvent({ action: 'chips' });
  }
}

function handleIncomingDrinkEvent(payload) {
  if (!payload || typeof payload.seat !== 'number') return;
  if (payload.action === 'drunk') {
    if (appState.mode === 'online_host' && appState.currentView) {
      const pSeat = partnerOf(payload.seat);
      const pronoun = payload.gender === 'female' ? 'Тая' : 'Тоя';
      setTimeout(() => {
        if (!appState.currentView) return;
        net.broadcastBanter({
          seat: pSeat,
          name: appState.currentView.seats[pSeat]?.name || 'Партньор',
          text: `${pronoun} пак се направи на боклук! 🤦`,
          kind: 'roast',
        });
      }, 950);
    }
    return;
  }

  const viewerSeat = getMyAbsSeat();
  if (payload.seat === viewerSeat) return;

  const existing = appState.seatDrinks[payload.seat] || { drinkId: 'beer', level: 100 };
  if (payload.drinkId) existing.drinkId = payload.drinkId;
  if (typeof payload.level === 'number') existing.level = payload.level;
  appState.seatDrinks[payload.seat] = existing;
  renderOpponentCups();

  const rel = (payload.seat - viewerSeat + 4) % 4;
  if (payload.action === 'sip') {
    animateCupSip(rel);
    if (scene3d) scene3d.animateSip(rel, existing.level);
  } else if (payload.action === 'select' || payload.action === 'refill') {
    if (scene3d && appState.currentView) syncScene3DFromView(appState.currentView);
  } else if (payload.action === 'chips') {
    const name = appState.currentView?.seats?.[payload.seat]?.name || 'Играч';
    showToast(`${name} хапна малко чипс!`);
  }
}

function maybeCasualTableSip() {
  const view = appState.currentView;
  if (!view) return;
  const viewerSeat = view.viewerSeat;
  const botSeats = view.seats.filter((s) => s.isBot && s.seat !== viewerSeat);
  if (botSeats.length === 0 || Math.random() > 0.35) return;
  const chosen = botSeats[Math.floor(Math.random() * botSeats.length)];
  const st = appState.seatDrinks[chosen.seat];
  if (!st) return;
  st.level = st.level <= 0 ? 100 : Math.max(0, st.level - 25);
  renderOpponentCups();
  const rel = (chosen.seat - viewerSeat + 4) % 4;
  animateCupSip(rel);
  if (scene3d) scene3d.animateSip(rel, st.level);
}

function showFifthGuyReaction(text, durationMs = 3400) {
  const el = $('fifth-guy-bubble');
  if (!el) return;
  if (appState.fifthGuyBubbleTimer) clearTimeout(appState.fifthGuyBubbleTimer);

  const pos = scene3d?.getFifthGuyScreenPos?.();
  if (pos) {
    el.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, pos.x))}px`;
    el.style.top = `${Math.max(70, pos.y)}px`;
    el.style.right = 'auto';
  }
  el.textContent = text;
  el.classList.remove('hidden');
  void el.offsetWidth;
  appState.fifthGuyBubbleTimer = setTimeout(() => {
    el.classList.add('hidden');
    appState.fifthGuyBubbleTimer = null;
  }, durationMs);
}

function handleIncomingSlipperThrow(payload) {
  const viewerSeat = getMyAbsSeat();
  const fromSeat = typeof payload?.fromSeat === 'number' ? payload.fromSeat : viewerSeat;
  const fromRel = (fromSeat - viewerSeat + 4) % 4;
  const reaction =
    payload?.reaction ||
    FIFTH_GUY_REACTIONS[Math.floor(Math.random() * FIFTH_GUY_REACTIONS.length)];

  sound.slipperWhoosh();
  if (scene3d) {
    scene3d.throwSlipperAtFifthGuy(fromRel, () => {
      sound.slipperBonk();
      showFifthGuyReaction(reaction);
    });
  } else {
    setTimeout(() => {
      sound.slipperBonk();
      showFifthGuyReaction(reaction);
    }, 450);
  }
}

function throwSlipperNow() {
  const now = Date.now();
  if (now - appState.lastSlipperAt < 1300) return;
  appState.lastSlipperAt = now;

  const reaction =
    FIFTH_GUY_REACTIONS[Math.floor(Math.random() * FIFTH_GUY_REACTIONS.length)];

  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendSlipperThrow(reaction);
  } else {
    handleIncomingSlipperThrow({ fromSeat: getMyAbsSeat(), reaction });
  }
}

function maybeRandomBotSlipperThrow() {
  // Occasionally (~12% per trick) a bot spontaneously throws a slipper at the 5th guy!
  if (appState.mode === 'online_guest') return;
  const view = appState.currentView;
  if (!view || Math.random() > 0.12) return;
  const botSeats = view.seats.filter((s) => s.isBot);
  if (botSeats.length === 0) return;
  const thrower = botSeats[Math.floor(Math.random() * botSeats.length)];
  const reaction =
    FIFTH_GUY_REACTIONS[Math.floor(Math.random() * FIFTH_GUY_REACTIONS.length)];
  setTimeout(() => {
    if (!appState.currentView) return;
    if (appState.mode === 'online_host') {
      net.broadcastSlipperThrow({ fromSeat: thrower.seat, reaction });
    } else {
      handleIncomingSlipperThrow({ fromSeat: thrower.seat, reaction });
    }
  }, 550);
}

function showBanterBubble(absSeat, text, kind = 'praise', durationMs = 4600) {
  const viewerSeat = getMyAbsSeat();
  const rel = (absSeat - viewerSeat + 4) % 4;
  const el = $(`banter-bubble-rel-${rel}`);
  if (!el) return;

  if (appState.banterTimers[rel]) {
    clearTimeout(appState.banterTimers[rel]);
  }
  const styleClass =
    kind === 'chat'
      ? 'chat'
      : kind === 'roast'
      ? 'roast'
      : kind === 'shout'
      ? 'shout'
      : 'praise';
  const selfClass = rel === 0 ? ' banter-bubble-self' : '';
  el.textContent = text;
  el.className = `banter-bubble${selfClass} ${styleClass}`;
  void el.offsetWidth;

  appState.banterTimers[rel] = setTimeout(() => {
    el.classList.add('hidden');
    appState.banterTimers[rel] = null;
  }, durationMs);
}

function handleIncomingBanter(payload) {
  if (!payload || !payload.text) return;
  const viewerSeat = getMyAbsSeat();
  if (
    !payload._localEcho &&
    appState.mode === 'online_guest' &&
    ((payload.isSpectator && isLocalSpectator()) || (!payload.isSpectator && payload.seat === viewerSeat)) &&
    appState.lastLocalBanterText === payload.text &&
    Date.now() - appState.lastLocalBanterTs < 2500
  ) {
    return;
  }
  if (payload._localEcho) {
    appState.lastLocalBanterText = payload.text;
    appState.lastLocalBanterTs = Date.now();
  }
  const kind = payload.kind || 'praise';
  if (kind === 'roast') sound.roast();
  else sound.praise();

  if (payload.isSpectator || typeof payload.seat !== 'number' || payload.seat < 0) {
    const senderName = payload.name || 'Зрител';
    showFifthGuyReaction(`👀 ${senderName}: ${payload.text}`);
    appendChatMessage({ name: `👀 ${senderName}`, text: payload.text, system: false });
    return;
  }

  showBanterBubble(payload.seat, payload.text, kind);
  const senderName =
    payload.name || appState.currentView?.seats?.[payload.seat]?.name || 'Играч';
  appendChatMessage({ name: senderName, text: payload.text, system: false });
}

function triggerTableComment(text, categoryId) {
  const now = Date.now();
  if (now - appState.lastBanterAt < 1100) return;
  appState.lastBanterAt = now;

  $('banter-popover').classList.add('hidden');
  const mySeat = getMyAbsSeat();
  const isRoastLine =
    categoryId === 'opponent' || text.includes('К\'во') || text.includes('Спиш');
  const kind = categoryId === 'shout' ? 'shout' : isRoastLine ? 'roast' : 'praise';

  if (appState.mode === 'online_host' || appState.mode === 'online_guest') {
    net.sendBanter(text, kind);
  } else {
    handleIncomingBanter({ seat: mySeat, text, kind });
  }

  const view = appState.currentView;
  if (!view) return;
  if (categoryId === 'opponent') {
    const oppSeats = [1, 3]
      .map((off) => (mySeat + off) % 4)
      .filter((s) => view.seats[s]?.isBot);
    if (oppSeats.length > 0) {
      const responder = oppSeats[Math.floor(Math.random() * oppSeats.length)];
      const reply = OPPONENT_REPLIES[Math.floor(Math.random() * OPPONENT_REPLIES.length)];
      setTimeout(() => {
        if (!appState.currentView) return;
        if (appState.mode === 'online_host') {
          net.broadcastBanter({ seat: responder, name: view.seats[responder].name, text: reply, kind: 'roast' });
        } else if (appState.mode === 'solo') {
          handleIncomingBanter({ seat: responder, text: reply, kind: 'roast' });
        }
      }, 900 + Math.floor(Math.random() * 500));
    }
  } else {
    const pSeat = partnerOf(mySeat);
    const partnerInfo = view.seats[pSeat];
    if (partnerInfo && partnerInfo.isBot) {
      const pool = isRoastLine ? PARTNER_REPLIES_ROAST : PARTNER_REPLIES_PRAISE;
      const reply = pool[Math.floor(Math.random() * pool.length)];
      const replyKind = isRoastLine && Math.random() < 0.45 ? 'roast' : 'praise';
      setTimeout(() => {
        if (!appState.currentView) return;
        if (appState.mode === 'online_host') {
          net.broadcastBanter({ seat: pSeat, name: partnerInfo.name, text: reply, kind: replyKind });
        } else if (appState.mode === 'solo') {
          handleIncomingBanter({ seat: pSeat, text: reply, kind: replyKind });
        }
      }, 850 + Math.floor(Math.random() * 550));
    }
  }
}

function renderBanterMenu() {
  const box = $('banter-categories-box');
  if (!box) return;
  box.innerHTML = '';
  for (const cat of BANTER_CATEGORIES) {
    const title = document.createElement('div');
    title.className = `banter-group-title ${cat.kind}`;
    title.textContent = cat.title;
    box.appendChild(title);

    const list = document.createElement('div');
    list.className = 'banter-list';
    for (const line of cat.lines) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isRoast = cat.id === 'opponent' || line.includes('К\'во') || line.includes('Спиш');
      btn.className = `banter-opt ${cat.id === 'shout' ? 'shout' : isRoast ? 'roast' : 'praise'}`;
      btn.textContent = line;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        triggerTableComment(line, cat.id);
      });
      list.appendChild(btn);
    }
    box.appendChild(list);
  }
}

function saveMyAvatar() {
  try {
    localStorage.setItem('bgbelote_avatar', JSON.stringify(appState.myAvatar));
  } catch {}
}

function renderAvatarCreator() {
  $('menu-avatar-preview').innerHTML = renderAvatarPortraitSVG(appState.myAvatar);

  const renderChips = (elId, items, field) => {
    const el = $(elId);
    if (!el) return;
    el.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `av-chip ${appState.myAvatar[field] === item.id ? 'active' : ''}`;
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        appState.myAvatar[field] = item.id;
        saveMyAvatar();
        renderAvatarCreator();
      });
      el.appendChild(btn);
    }
  };

  const renderSwatches = (elId, items, field) => {
    const el = $(elId);
    if (!el) return;
    el.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = item.label;
      btn.className = `av-swatch ${appState.myAvatar[field] === item.id ? 'active' : ''}`;
      btn.style.backgroundColor = item.color;
      btn.addEventListener('click', () => {
        appState.myAvatar[field] = item.id;
        saveMyAvatar();
        renderAvatarCreator();
      });
      el.appendChild(btn);
    }
  };

  renderChips('av-gender', AVATAR_OPTIONS.genders, 'gender');
  renderSwatches('av-skin', AVATAR_OPTIONS.skins, 'skin');
  renderChips('av-hair-style', AVATAR_OPTIONS.hairStyles, 'hairStyle');
  renderSwatches('av-hair-color', AVATAR_OPTIONS.hairColors, 'hairColor');
  renderChips('av-facial-hair', AVATAR_OPTIONS.facialHair, 'facialHair');
  renderChips('av-top-style', AVATAR_OPTIONS.topStyles, 'topStyle');
  renderSwatches('av-outfit', AVATAR_OPTIONS.outfits, 'outfit');
  renderChips('av-accessory', AVATAR_OPTIONS.accessories, 'accessory');
}

/* ==================== ENGINE CONTROL ==================== */
function createEngineForMode(isOnlineHost) {
  if (engine) engine.clearTimers();
  engine = new BeloteEngine({
    onStateChange: (eng) => {
      if (isOnlineHost) {
        net.broadcastGameState(eng);
      } else {
        appState.currentView = eng.getPlayerView(0);
        renderGameView(appState.currentView);
      }
    },
    onEvent: (ev) => {
      if (isOnlineHost) {
        net.broadcastEvent(ev);
      } else {
        handleGameEventAudioAndToast(ev);
      }
    },
  });
}

function startSoloGame(resumeData = null) {
  const name = resumeData?.playerName || getPlayerName();
  if (!resumeData) {
    clearSoloProgress();
    refreshResumeButton();
  }
  appState.mode = 'solo';
  $('btn-chat-toggle').classList.add('hidden');
  $('chat-drawer').classList.add('hidden');

  createEngineForMode(false);
  showScreen('game');
  ensureScene3D();
  initTableDrinks();
  engine.startMatch({
    seats: [
      { name, isBot: false, avatar: { ...appState.myAvatar } },
      { name: DEFAULT_BOT_NAMES[1], isBot: true, avatar: DEFAULT_BOT_AVATARS[1], riskFactor: DEFAULT_BOT_RISK[1] },
      { name: DEFAULT_BOT_NAMES[2], isBot: true, avatar: DEFAULT_BOT_AVATARS[2], riskFactor: DEFAULT_BOT_RISK[2] },
      { name: DEFAULT_BOT_NAMES[3], isBot: true, avatar: DEFAULT_BOT_AVATARS[3], riskFactor: DEFAULT_BOT_RISK[3] },
    ],
    botDifficulty: 'realistic',
    noEndOnValat: resumeData ? resumeData.noEndOnValat : $('solo-no-end-valat').checked,
    resume: resumeData,
  });
}

function startOnlineMatch() {
  if (net.role !== 'host' || !net.lobby) return;
  appState.mode = 'online_host';
  net.lobby.started = true;
  net.broadcastLobby();
  $('btn-chat-toggle').classList.remove('hidden');

  createEngineForMode(true);
  showScreen('game');
  ensureScene3D();
  initTableDrinks();
  engine.startMatch({
    seats: net.lobby.seats.map((s, idx) => ({
      name: s.name,
      isBot: s.isBot,
      peerId: s.peerId,
      avatar: s.avatar || DEFAULT_BOT_AVATARS[idx],
      riskFactor: DEFAULT_BOT_RISK[idx],
    })),
    botDifficulty: 'realistic',
    noEndOnValat: net.lobby.noEndOnValat,
  });
}

function handleHostAction(seat, payload) {
  if (!engine || !payload) return;
  if (payload.type === 'bid') {
    engine.submitBid(seat, payload.action);
  } else if (payload.type === 'play') {
    engine.submitPlay(seat, payload.cardId, {
      declareAnnouncements: payload.declareAnnouncements,
      declareBelote: payload.declareBelote,
    });
  } else if (payload.type === 'next_round') {
    if (engine.state && engine.state.phase === 'roundSummary') {
      engine.markPlayerReady(seat, 'next_round');
    }
  } else if (payload.type === 'rematch') {
    if (engine.state && engine.state.phase === 'matchOver') {
      engine.markPlayerReady(seat, 'rematch');
    }
  }
}

function dispatchPlayerAction(payload) {
  if (appState.mode === 'online_guest') {
    net.sendActionToHost(payload);
  } else if (appState.mode === 'online_host') {
    handleHostAction(net.mySeat, payload);
  } else if (appState.mode === 'solo') {
    handleHostAction(0, payload);
  }
}

/* ==================== RENDERING CARDS & GAME TABLE ==================== */
function createCardElement(card, options = {}) {
  const {
    contract = null,
    playable = false,
    dimUnplayable = false,
    isBeloteCard = false,
    isLeadCard = false,
    animateDrop = false,
    onClick = null,
  } = options;

  const el = document.createElement('div');
  const isRed = SUIT_COLORS[card.suit] === 'red';
  const isTrump = contract ? isTrumpSuit(card.suit, contract) : false;

  el.className = 'playing-card';
  if (isRed) el.classList.add('red');
  if (isTrump) el.classList.add('trump-card');
  if (playable) el.classList.add('playable');
  if (dimUnplayable) el.classList.add('unplayable');
  if (animateDrop) el.classList.add('played-anim');

  const sym = SUIT_SYMBOLS[card.suit];
  el.innerHTML = `
    <div class="card-corner top">
      <span class="card-rank">${card.rank}</span>
      <span class="card-suit-sm">${sym}</span>
    </div>
    <div class="card-center-suit">${sym}</div>
    <div class="card-corner bottom">
      <span class="card-rank">${card.rank}</span>
      <span class="card-suit-sm">${sym}</span>
    </div>
    ${isBeloteCard ? '<span class="belote-tag" title="Белот (+20)">Б</span>' : ''}
    ${isLeadCard ? '<span class="lead-card-tag" title="Първа карта в ръката (искана боя)">1-ви</span>' : ''}
  `;

  if (playable && onClick) {
    el.addEventListener('click', () => onClick(card));
  }
  return el;
}

function renderGameView(view) {
  if (!view) return;
  const viewerSeat = view.viewerSeat;
  const myTeam = teamOf(viewerSeat);
  const oppTeam = 1 - myTeam;

    if (view.roundNumber !== appState.lastSeenRound) {
      appState.lastSeenRound = view.roundNumber;
      $('chk-declare-ann').checked = true;
      $('chk-declare-belote').checked = true;
    }

  // 1) Top HUD scores & contract
  $('score-us').textContent = view.scores[myTeam];
  $('score-them').textContent = view.scores[oppTeam];

  const hangingBadge = $('hanging-badge');
  if (view.hangingPoints > 0) {
    hangingBadge.textContent = `Висяща +${view.hangingPoints}`;
    hangingBadge.classList.remove('hidden');
  } else {
    hangingBadge.classList.add('hidden');
  }

  const contractPill = $('contract-pill');
  if (view.contract) {
    const bidderName = view.seats[view.contractBidder]?.name || '';
    $('contract-text').textContent = `${CONTRACT_LABELS_BG[view.contract]} (${bidderName})`;
    const multEl = $('contract-mult');
    if (view.multiplier === 4) {
      multEl.textContent = '×4';
      multEl.title = 'Реконтра ×4';
      multEl.classList.remove('hidden');
    } else if (view.multiplier === 2) {
      multEl.textContent = '×2';
      multEl.title = 'Контра ×2';
      multEl.classList.remove('hidden');
    } else {
      multEl.classList.add('hidden');
    }
    contractPill.classList.remove('hidden');
  } else {
    contractPill.classList.add('hidden');
  }

  const specCountPill = $('spectators-count-pill');
  const specCount = (appState.lobby?.spectators || []).length;
  if (specCountPill) {
    if (specCount > 0 && (appState.mode === 'online_host' || appState.mode === 'online_guest')) {
      specCountPill.textContent = `👀 ${specCount}`;
      specCountPill.classList.remove('hidden');
    } else {
      specCountPill.classList.add('hidden');
    }
  }

  $('status-banner').textContent = view.statusMessage || `Раздаване #${view.roundNumber}`;
  $('btn-last-trick').disabled = !view.lastTrick;

  if (appState.mode === 'online_guest') {
    $('btn-chat-toggle').classList.remove('hidden');
  }

  // 2) Render all 4 seats relative to viewerSeat (0=bottom, 1=right, 2=top, 3=left)
  const isSpectator = Boolean(view.isSpectator);
  const firstHandSeat = nextSeat(view.dealer);
  for (let rel = 0; rel < 4; rel++) {
    const absSeat = (viewerSeat + rel) % 4;
    const seatInfo = view.seats[absSeat];
    const badge = $(`badge-rel-${rel}`);
    const nameEl = $(`name-rel-${rel}`);
    const metaEl = $(`meta-rel-${rel}`);
    const dealerEl = $(`dealer-rel-${rel}`);
    const firstEl = $(`first-rel-${rel}`);
    const bubbleEl = $(`bubble-rel-${rel}`);

    nameEl.textContent = rel === 0 && !isSpectator ? `${seatInfo.name} (Ти)` : seatInfo.name;
    metaEl.textContent = rel === 2 && !isSpectator ? 'Партньор' : '';

    badge.classList.toggle(
      'active-turn',
      (view.phase === 'bidding' || view.phase === 'playing') &&
        view.currentSeat === absSeat
    );
    badge.classList.toggle('partner-team', teamOf(absSeat) === myTeam);
    badge.classList.toggle('opp-team', teamOf(absSeat) !== myTeam);
    dealerEl.classList.toggle('hidden', view.dealer !== absSeat);
    firstEl.classList.toggle('hidden', firstHandSeat !== absSeat);

    const bubble = view.actionBubbles?.[absSeat];
    if (bubble) {
      bubbleEl.textContent = bubble.text;
      bubbleEl.className = `action-bubble ${bubble.tone || 'info'}`;
    } else {
      bubbleEl.classList.add('hidden');
    }

    // Opponent card backs
    if (rel !== 0) {
      const cardsBox = $(`cards-rel-${rel}`);
      cardsBox.innerHTML = '';
      for (let i = 0; i < seatInfo.cardCount; i++) {
        const back = document.createElement('div');
        back.className = 'card-back';
        cardsBox.appendChild(back);
      }
    }
  }

  // 3) Render Center Trick Slots
  for (let rel = 0; rel < 4; rel++) {
    const slot = $(`trick-rel-${rel}`);
    slot.innerHTML = '';
    slot.classList.remove('trick-winner');
  }
  view.currentTrick.forEach((play, idx) => {
    const rel = (play.seat - viewerSeat + 4) % 4;
    const slot = $(`trick-rel-${rel}`);
    const cardEl = createCardElement(play.card, {
      contract: view.contract,
      isLeadCard: idx === 0,
      animateDrop: true,
    });
    slot.appendChild(cardEl);
    if (view.trickWinnerPreview === play.seat) {
      slot.classList.add('trick-winner');
    }
  });

  // Lead suit indicator pill
  const leadPill = $('lead-suit-pill');
  if (view.currentTrick.length > 0 && (view.phase === 'playing' || view.phase === 'trickPause')) {
    const leadPlay = view.currentTrick[0];
    const leadSuit = leadPlay.card.suit;
    const colorClass = SUIT_COLORS[leadSuit] === 'red' ? 'suit-red' : 'suit-black';
    const leaderName = view.seats[leadPlay.seat]?.name || '';
    leadPill.innerHTML = `Искана: <span class="${colorClass}">${SUIT_SYMBOLS[leadSuit]} ${SUIT_NAMES_BG[leadSuit]}</span> <small>(${leaderName})</small>`;
    leadPill.classList.remove('hidden');
  } else {
    leadPill.classList.add('hidden');
  }

  const tricksCounter = $('tricks-counter');
  if (view.phase === 'playing' || view.phase === 'trickPause') {
    $('tricks-us').textContent = view.tricksWonCount[myTeam];
    $('tricks-them').textContent = view.tricksWonCount[oppTeam];
    tricksCounter.classList.remove('hidden');
  } else {
    tricksCounter.classList.add('hidden');
  }

  // 4) Bidding Panel
  const biddingPanel = $('bidding-panel');
  const isMyBidTurn = !isSpectator && view.phase === 'bidding' && view.currentSeat === viewerSeat;
  if (isMyBidTurn) {
    biddingPanel.classList.remove('hidden');
    const highest = view.bidding?.contract;
    const mult = view.bidding?.multiplier || 1;
    $('bidding-title').textContent = highest
      ? `Текуща обява: ${CONTRACT_LABELS_BG[highest]}${mult === 2 ? ' (Контра)' : mult === 4 ? ' (Реконтра)' : ''}`
      : 'Твой ред за обявяване (на 5 карти)';

    const legalSet = new Set(view.legalBids);
    biddingPanel.querySelectorAll('.bid-btn').forEach((btn) => {
      const bidKey = btn.dataset.bid;
      if (bidKey === 'kontra' || bidKey === 'rekontra') {
        btn.classList.toggle('hidden', !legalSet.has(bidKey));
        btn.disabled = !legalSet.has(bidKey);
      } else {
        btn.disabled = !legalSet.has(bidKey);
      }
    });
  } else {
    biddingPanel.classList.add('hidden');
  }

  // 5) Declaration & Belote Toggles above Hand
  const declareBar = $('declare-bar');
  const annWrap = $('toggle-ann-wrap');
  const beloteWrap = $('toggle-belote-wrap');
  const hasAnn = view.myPendingDeclarations && view.myPendingDeclarations.length > 0;
  const hasBelote = view.beloteCardIds && view.beloteCardIds.length > 0;

  if (hasAnn) {
    const label = view.myPendingDeclarations
      .map((d) => `${d.label} (+${d.points})`)
      .join(' + ');
    $('txt-declare-ann').textContent = `Обяви: ${label}`;
    annWrap.classList.remove('hidden');
  } else {
    annWrap.classList.add('hidden');
  }
  beloteWrap.classList.toggle('hidden', !hasBelote);
  declareBar.classList.toggle('hidden', !hasAnn && !hasBelote);

  // 6) Render My Hand (or Spectator Banner if watching!)
  const handEl = $('my-hand');
  const specBanner = $('spectator-banner');
  handEl.innerHTML = '';
  if (isSpectator) {
    handEl.classList.add('hidden');
    specBanner?.classList.remove('hidden');
  } else {
    handEl.classList.remove('hidden');
    specBanner?.classList.add('hidden');
    const isMyPlayTurn = view.phase === 'playing' && view.currentSeat === viewerSeat;
    const legalPlaySet = new Set(view.legalPlays || []);
    const beloteSet = new Set(view.beloteCardIds || []);

    for (const card of view.myHand) {
      const playable = isMyPlayTurn && legalPlaySet.has(card.id);
      const dimUnplayable = isMyPlayTurn && !playable;
      const cardEl = createCardElement(card, {
        contract: view.contract,
        playable,
        dimUnplayable,
        isBeloteCard: beloteSet.has(card.id),
        onClick: (clickedCard) => {
          dispatchPlayerAction({
            type: 'play',
            cardId: clickedCard.id,
            declareAnnouncements: $('chk-declare-ann').checked,
            declareBelote: $('chk-declare-belote').checked,
          });
        },
      });
      handEl.appendChild(cardEl);
    }
  }

  // 7) Sync 3D Apartment Scene + Notebook-Only End-of-Round Action Bar
  renderMyCup();
  renderMySmokeBtn();
  renderOpponentCups();
  syncScene3DFromView(view);

  const roundModal = $('modal-round');
  const nbBar = $('notebook-continue-bar');
  const tableEl = $('table-felt');
  const readySeats = view.readySeats || [];
  const totalHumans = view.humanSeatCount || 1;
  const iAmReady = !isSpectator && readySeats.includes(viewerSeat);
  const readyCount = readySeats.length;

  const readyNextLabel = isSpectator
    ? `👀 Зрител — чакаме играчите (${readyCount}/${totalHumans})...`
    : totalHumans <= 1
    ? 'Готов съм — Следващо раздаване'
    : iAmReady
    ? `Готов ✓ (${readyCount}/${totalHumans}) — чакаме останалите...`
    : `Готов съм (${readyCount}/${totalHumans})`;

  const readyRematchLabel = isSpectator
    ? `👀 Зрител — чакаме играчите (${readyCount}/${totalHumans})...`
    : totalHumans <= 1
    ? 'Нова игра'
    : iAmReady
    ? `Готов ✓ (${readyCount}/${totalHumans}) — чакаме...`
    : `Готов за нова игра (${readyCount}/${totalHumans})`;

  const isOnline = appState.mode === 'online_host' || appState.mode === 'online_guest';
  const canReturnLobby = isOnline && (!isSpectator || net.role === 'host');

  if (view.phase === 'roundSummary') {
    if (scene3d) {
      roundModal.classList.add('hidden');
      tableEl.classList.add('notebook-focus-mode');
      $('btn-nb-next').classList.remove('hidden');
      $('btn-nb-next').disabled = isSpectator || iAmReady;
      $('btn-nb-next').textContent = readyNextLabel;
      $('nb-matchover-actions').classList.add('hidden');
      nbBar.classList.remove('hidden');
    } else {
      renderRoundModal(view);
      $('btn-next-round').disabled = isSpectator || iAmReady;
      $('btn-next-round').textContent = readyNextLabel;
      roundModal.classList.remove('hidden');
      nbBar.classList.add('hidden');
    }
  } else if (view.phase === 'matchOver') {
    if (scene3d) {
      roundModal.classList.add('hidden');
      $('btn-nb-next').classList.add('hidden');
      $('nb-matchover-actions').classList.remove('hidden');
      $('btn-nb-rematch').disabled = isSpectator || iAmReady;
      $('btn-nb-rematch').textContent = readyRematchLabel;
      $('btn-nb-lobby').classList.toggle('hidden', !canReturnLobby);
    } else {
      renderRoundModal(view);
      $('btn-rematch').disabled = isSpectator || iAmReady;
      $('btn-rematch').textContent = readyRematchLabel;
      $('btn-back-lobby').classList.toggle('hidden', !canReturnLobby);
      roundModal.classList.remove('hidden');
      nbBar.classList.add('hidden');
    }
  } else {
    tableEl.classList.remove('notebook-focus-mode');
    nbBar.classList.add('hidden');
    roundModal.classList.add('hidden');
  }
}

function renderRoundModal(view) {
  const r = view.lastRoundResult;
  if (!r) return;
  const myTeam = teamOf(view.viewerSeat);
  const oppTeam = 1 - myTeam;
  const isMatchOver = view.phase === 'matchOver';

  const titleEl = $('round-modal-title');
  const badgeEl = $('round-modal-badge');

  if (isMatchOver) {
    const weWon = view.matchWinner === myTeam;
    titleEl.textContent = weWon ? '🏆 ПОБЕДА!' : 'Край на играта';
    badgeEl.textContent = weWon
      ? `Спечелихте мача с ${view.scores[myTeam]} : ${view.scores[oppTeam]}!`
      : `Загубихте мача с ${view.scores[myTeam]} : ${view.scores[oppTeam]}`;
    badgeEl.className = `outcome-badge ${weWon ? 'win' : 'vatre'}`;
  } else {
    titleEl.textContent = `Раздаване #${r.roundNumber} — ${CONTRACT_LABELS_BG[r.contract]}`;
    if (r.isValat) {
      badgeEl.textContent =
        r.valatTeam === myTeam ? '🔥 ВАЛАТ за Ние! (+90)' : '💀 ВАЛАТ за Вие! (+90)';
      badgeEl.className = `outcome-badge ${r.valatTeam === myTeam ? 'gold' : 'vatre'}`;
    } else if (r.outcome === 'vatre') {
      const weWereInside = r.contractTeam === myTeam;
      badgeEl.textContent = weWereInside ? '😬 ВЪТРЕ! Противниците взимат всичко' : '🎉 Противниците са ВЪТРЕ!';
      badgeEl.className = `outcome-badge ${weWereInside ? 'vatre' : 'win'}`;
    } else if (r.outcome === 'hanging') {
      badgeEl.textContent = `⚖️ ВИСЯЩА! (+${r.newHangingPoints} чакат следващото раздаване)`;
      badgeEl.className = 'outcome-badge gold';
    } else {
      badgeEl.textContent =
        r.multiplier > 1
          ? `Изкарана игра (×${r.multiplier})!`
          : 'Успешна игра';
      badgeEl.className = 'outcome-badge win';
    }
  }

  const multText = r.multiplier === 4 ? ' (Реконтра ×4)' : r.multiplier === 2 ? ' (Контра ×2)' : '';
  const bidderName = view.seats[r.contractBidder]?.name || '';
  const bidderTeamLabel = r.contractTeam === myTeam ? 'Ние' : 'Вие';
  const declRow =
    r.declPts[myTeam] > 0 || r.declPts[oppTeam] > 0
      ? `<tr><td>Премии (Терца/50/100/Каре)</td><td>+${r.declPts[myTeam]}</td><td>+${r.declPts[oppTeam]}</td></tr>`
      : '';
  const beloteRow =
    r.belotePts[myTeam] > 0 || r.belotePts[oppTeam] > 0
      ? `<tr><td>Белот</td><td>+${r.belotePts[myTeam]}</td><td>+${r.belotePts[oppTeam]}</td></tr>`
      : '';
  const noEndValatNote =
    !isMatchOver && r.isValat && (view.scores[0] >= 151 || view.scores[1] >= 151)
      ? `<p class="hint center-text">⚡ Играта не свършва на валат — играе се още едно раздаване!</p>`
      : '';

  const ptsUs = r.cardPts[myTeam] + r.last10[myTeam];
  const ptsThem = r.cardPts[oppTeam] + r.last10[oppTeam];
  const ptsUsLabel = r.contract === 'no_trump' ? `${ptsUs} (×2 = ${ptsUs * 2})` : `${ptsUs}`;
  const ptsThemLabel = r.contract === 'no_trump' ? `${ptsThem} (×2 = ${ptsThem * 2})` : `${ptsThem}`;

  $('round-modal-body').innerHTML = `
    <p class="hint">Обявил: <strong>${bidderName} (${bidderTeamLabel})</strong> — ${CONTRACT_LABELS_BG[r.contract]}${multText}</p>
    <table class="summary-table">
      <thead>
        <tr><th>Показател</th><th>Ние</th><th>Вие</th></tr>
      </thead>
      <tbody>
        <tr><td>Ръце (от 8)</td><td>${r.tricksWon[myTeam]}</td><td>${r.tricksWon[oppTeam]}</td></tr>
        <tr><td>Карти + последно 10</td><td>${ptsUsLabel}</td><td>${ptsThemLabel}</td></tr>
        ${declRow}
        ${beloteRow}
        <tr><td>Спечелени точки</td><td><strong>+${r.awarded[myTeam]}</strong></td><td><strong>+${r.awarded[oppTeam]}</strong></td></tr>
        <tr class="total-row"><td>Общ резултат (до 151)</td><td>${view.scores[myTeam]}</td><td>${view.scores[oppTeam]}</td></tr>
      </tbody>
    </table>
    ${noEndValatNote}
  `;

  const isOnline = appState.mode === 'online_host' || appState.mode === 'online_guest';
  $('btn-next-round').classList.toggle('hidden', isMatchOver);
  $('btn-rematch').classList.toggle('hidden', !isMatchOver);
  $('btn-back-lobby').classList.toggle('hidden', !isMatchOver || !isOnline);
  $('btn-back-menu').classList.toggle('hidden', !isMatchOver);
}

/* ==================== LOBBY RENDERING ==================== */
function renderLobby() {
  const lobby = appState.lobby;
  if (!lobby) return;

  $('host-create-box').classList.add('hidden');
  $('online-lobby-box').classList.remove('hidden');
  $('lobby-room-code').textContent = lobby.roomCode;

  const isHost = net.role === 'host';
  const iAmSpectator = appState.myLobbySeat === -1;
  $('lobby-host-controls').classList.toggle('hidden', !isHost);
  $('lobby-guest-wait').classList.toggle('hidden', isHost);

  const readyBtn = $('btn-lobby-ready');
  if (readyBtn) {
    if (iAmSpectator) {
      readyBtn.classList.add('hidden');
    } else {
      readyBtn.classList.remove('hidden');
      const mySeatObj = lobby.seats[appState.myLobbySeat];
      const iAmReady = Boolean(mySeatObj?.ready);
      readyBtn.textContent = iAmReady ? '✓ Готов съм (Отмени)' : 'Готов съм';
      readyBtn.classList.toggle('is-ready', iAmReady);
    }
  }

  const specBtn = $('btn-become-spectator');
  if (specBtn) {
    specBtn.classList.toggle('hidden', iAmSpectator);
  }

  const specListEl = $('lobby-spectators-list');
  const spectators = lobby.spectators || [];
  if (specListEl) {
    if (spectators.length === 0) {
      specListEl.innerHTML =
        '<span class="spec-empty">Няма зрители. При пълна стая (4/4) или започнала игра новите влизат тук.</span>';
    } else {
      specListEl.innerHTML = spectators
        .map((sp) => {
          const isMeSpec = sp.peerId === net.clientId;
          const crown = sp.isHost ? '👑 ' : '';
          return `<span class="spectator-chip ${isMeSpec ? 'is-me' : ''}">${crown}👀 ${escapeHtml(sp.name)}${isMeSpec ? ' (Ти)' : ''}</span>`;
        })
        .join('');
    }
  }

  const humans = lobby.seats.filter((s) => !s.isBot);
  const otherHumans = humans.filter((s) => s.seat !== appState.myLobbySeat);
  const readyCount = humans.filter((s) => s.ready).length;
  const allOthersReady = otherHumans.every((s) => s.ready);

  if (isHost) {
    const startBtn = $('btn-start-online');
    if (otherHumans.length === 0) {
      startBtn.disabled = false;
      startBtn.textContent = 'Започни играта';
    } else if (allOthersReady) {
      startBtn.disabled = false;
      startBtn.textContent = 'Започни играта (Всички готови ✓)';
    } else {
      startBtn.disabled = true;
      startBtn.textContent = `Чакаме готови (${readyCount}/${humans.length})`;
    }
  } else if (iAmSpectator) {
    $('lobby-guest-wait').textContent =
      'Гледаш като зрител — кликни върху свободно място, ако искаш да играеш, или изчакай старта.';
  } else {
    const iAmReady = Boolean(lobby.seats[appState.myLobbySeat]?.ready);
    $('lobby-guest-wait').textContent = iAmReady
      ? `Готов си (${readyCount}/${humans.length}) — чакаме домакинът да пусне играта...`
      : 'Натисни „Готов съм“, за да знае домакинът кога да пусне играта.';
  }

  for (let seat = 0; seat < 4; seat++) {
    const s = lobby.seats[seat];
    const el = $(`lobby-seat-${seat}`);
    if (!el) continue;

    const isMe = !iAmSpectator && seat === appState.myLobbySeat;
    const canClick = iAmSpectator ? s.isBot : !isMe;
    el.className = 'lobby-seat';
    if (s.isBot) el.classList.add('is-bot');
    if (isMe) el.classList.add('is-me');
    if (canClick) el.classList.add('can-swap');
    if (!s.isBot && s.ready) el.classList.add('is-ready');

    el.title = isMe
      ? 'Твоето място'
      : s.isBot
      ? 'Кликни, за да седнеш тук'
      : iAmSpectator
      ? 'Заето място'
      : 'Кликни, за да си размените местата';

    const icon = s.isBot ? '○' : s.isHost ? '👑' : '🧑';
    const rightTag = s.isBot
      ? '<small>Свободно (кликни)</small>'
      : s.ready
      ? '<span class="ready-pill ok">✓ Готов</span>'
      : '<span class="ready-pill wait">Чака...</span>';
    el.innerHTML = `
      <span>${icon} <strong>${escapeHtml(s.name)}</strong> <small>(${SEAT_NAMES_BG[seat]})</small></span>
      ${rightTag}
    `;
    el.onclick = () => {
      if (canClick) {
        net.switchSeat(appState.myLobbySeat, seat);
      }
    };
  }
}

/* ==================== SCORE SHEET & LAST TRICK ==================== */
function openScoresheet() {
  const view = appState.currentView;
  if (!view) return;
  const myTeam = teamOf(view.viewerSeat);
  const oppTeam = 1 - myTeam;

  if (!view.roundHistory || view.roundHistory.length === 0) {
    $('scoresheet-body').innerHTML =
      '<p class="hint center-text">Все още няма завършени раздавания.</p>';
  } else {
    const rows = view.roundHistory
      .map((r) => {
        const tag = r.isValat
          ? 'Валат'
          : r.outcome === 'vatre'
          ? 'Вътре'
          : r.outcome === 'hanging'
          ? 'Висяща'
          : '';
        const mult = r.multiplier > 1 ? ` ×${r.multiplier}` : '';
        return `
          <tr>
            <td>#${r.roundNumber} ${CONTRACT_SHORT_BG[r.contract]}${mult} ${tag ? `<small>(${tag})</small>` : ''}</td>
            <td>+${r.awarded[myTeam]} <small>(${r.scoresAfter[myTeam]})</small></td>
            <td>+${r.awarded[oppTeam]} <small>(${r.scoresAfter[oppTeam]})</small></td>
          </tr>
        `;
      })
      .join('');
    $('scoresheet-body').innerHTML = `
      <table class="summary-table">
        <thead><tr><th>Раздаване</th><th>Ние</th><th>Вие</th></tr></thead>
        <tbody>
          ${rows}
          <tr class="total-row"><td>Общо</td><td>${view.scores[myTeam]}</td><td>${view.scores[oppTeam]}</td></tr>
        </tbody>
      </table>
    `;
  }
  $('modal-scoresheet').classList.remove('hidden');
}

function openLastTrick() {
  const view = appState.currentView;
  if (!view || !view.lastTrick) return;

  const grid = document.createElement('div');
  grid.className = 'last-trick-grid';

  for (const play of view.lastTrick.plays) {
    const item = document.createElement('div');
    const isWin = play.seat === view.lastTrick.winner;
    item.className = `last-trick-item ${isWin ? 'winner' : ''}`;
    const label = document.createElement('div');
    label.textContent = `${view.seats[play.seat]?.name || ''}${isWin ? ' ★' : ''}`;
    item.appendChild(createCardElement(play.card, { contract: view.contract }));
    item.appendChild(label);
    grid.appendChild(item);
  }

  const body = $('last-trick-body');
  body.innerHTML = '';
  body.appendChild(grid);
  $('modal-last-trick').classList.remove('hidden');
}

function appendChatMessage(payload) {
  const list = $('chat-messages');
  const el = document.createElement('div');
  el.className = `chat-msg ${payload.system ? 'system' : ''}`;
  if (payload.system) {
    el.textContent = `${payload.name} ${payload.text}`;
  } else {
    const strong = document.createElement('strong');
    strong.textContent = `${payload.name}: `;
    el.appendChild(strong);
    el.appendChild(document.createTextNode(payload.text));
  }
  list.appendChild(el);
  list.scrollTop = list.scrollHeight;
}

function refreshResumeButton() {
  const saved = loadSoloProgress();
  const btn = $('btn-resume-solo');
  if (!btn) return;
  if (saved && (saved.scores[0] > 0 || saved.scores[1] > 0 || saved.roundNumber > 0)) {
    btn.textContent = `▶ Продължи мача (${saved.scores[0]} : ${saved.scores[1]})`;
    btn.classList.remove('hidden');
  } else {
    btn.classList.add('hidden');
  }
}

function formatDateShort(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString('bg-BG', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function openLeaderboard(defaultTab = null) {
  if (defaultTab) {
    appState.activeLeaderboardTab = defaultTab;
  }
  $('lb-tab-solo').classList.toggle('active', appState.activeLeaderboardTab === 'solo');
  $('lb-tab-online').classList.toggle('active', appState.activeLeaderboardTab === 'online');
  renderLeaderboard();
  $('modal-leaderboard').classList.remove('hidden');
}

function renderLeaderboard() {
  const mode = appState.activeLeaderboardTab;
  const records = loadMatchRecords();
  const { rows, recentMatches } = computeLeaderboard(records, mode);
  const body = $('leaderboard-body');

  if (rows.length === 0) {
    const emptyMsg =
      mode === 'solo'
        ? 'Още нямаш завършени соло мачове. Изиграй един мач до 151 и резултатът ще се запази тук!'
        : 'Още няма завършени онлайн мачове. Създай стая, покани приятели и след края на мача класацията ще се синхронизира автоматично за всички!';
    body.innerHTML = `<div class="lb-empty">${emptyMsg}</div>`;
    return;
  }

  let summaryCardsHtml = '';
  if (mode === 'solo') {
    const meName = ($('player-name-input').value || 'Играч').trim().toLowerCase();
    const myRow = rows.find((r) => r.name.toLowerCase() === meName) || rows[0];
    summaryCardsHtml = `
      <div class="lb-summary-cards">
        <div class="lb-stat-card"><div class="stat-val">${myRow.wins} / ${myRow.games}</div><div class="stat-lbl">Победи</div></div>
        <div class="lb-stat-card"><div class="stat-val">${myRow.winRate}%</div><div class="stat-lbl">Успеваемост</div></div>
        <div class="lb-stat-card"><div class="stat-val">${myRow.bestStreak}</div><div class="stat-lbl">Най-добра серия</div></div>
        <div class="lb-stat-card"><div class="stat-val">${myRow.valats}</div><div class="stat-lbl">Валати</div></div>
      </div>
    `;
  }

  const medals = ['🥇', '🥈', '🥉'];
  const tableRows = rows
    .map((r, idx) => {
      const rank = idx < 3 ? medals[idx] : `${idx + 1}.`;
      return `
        <tr>
          <td>${rank} <strong>${escapeHtml(r.name)}</strong></td>
          <td>${r.wins}</td>
          <td>${r.losses}</td>
          <td>${r.winRate}%</td>
          <td>${r.valats}</td>
          <td>${r.pointsFor}</td>
        </tr>
      `;
    })
    .join('');

  const recentHtml = recentMatches
    .map((m) => {
      const humans = (m.players || []).filter((p) => !p.isBot);
      const t0Names = humans
        .filter((p) => p.team === 0)
        .map((p) => p.name)
        .join(' & ') || 'Отбор 1';
      const t1Names = humans
        .filter((p) => p.team === 1)
        .map((p) => p.name)
        .join(' & ') || 'Отбор 2';
      const label =
        mode === 'solo'
          ? m.winnerTeam === 0
            ? `<span class="win-tag">Победа</span> (${m.scores[0]} : ${m.scores[1]})`
            : `<span class="loss-tag">Загуба</span> (${m.scores[0]} : ${m.scores[1]})`
          : `<span>${escapeHtml(t0Names)} <strong>${m.scores[0]} : ${m.scores[1]}</strong> ${escapeHtml(t1Names)}</span>`;
      return `
        <div class="lb-recent-item">
          <div>${label}</div>
          <small>${formatDateShort(m.timestamp)}</small>
        </div>
      `;
    })
    .join('');

  const syncNote =
    mode === 'online'
      ? 'Онлайн резултатите се пазят локално и се синхронизират автоматично между приятелите в стаята.'
      : 'Соло резултатите се пазят автоматично в браузъра ти.';

  body.innerHTML = `
    ${summaryCardsHtml}
    <table class="summary-table">
      <thead>
        <tr>
          <th>Играч</th>
          <th>Поб.</th>
          <th>Заг.</th>
          <th>%</th>
          <th>Валат</th>
          <th>Точки</th>
        </tr>
      </thead>
      <tbody>${tableRows}</tbody>
    </table>
    <div class="lb-section-title">Последни мачове</div>
    <div class="lb-recent-list">${recentHtml}</div>
    <div class="lb-footer-bar">
      <small class="hint" style="margin:0">${syncNote}</small>
      <button id="btn-clear-lb" class="btn btn-ghost btn-sm">Изчисти</button>
    </div>
  `;

  const clearBtn = body.querySelector('#btn-clear-lb');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      const label = mode === 'solo' ? 'соло статистиката' : 'онлайн класацията';
      if (confirm(`Сигурен ли си, че искаш да изчистиш ${label}?`)) {
        clearMatchRecords(mode);
        renderLeaderboard();
      }
    });
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ==================== UI WIRING ==================== */
function switchTab(tabName) {
  document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${tabName}`);
  });
}

function initUI() {
  // Restore saved player name, drink & avatar
  try {
    const saved = localStorage.getItem('bgbelote_name');
    if (saved) $('player-name-input').value = saved;
    const savedDrink = localStorage.getItem('bgbelote_drink');
    if (savedDrink && DRINKS.some((d) => d.id === savedDrink)) {
      appState.myDrinkId = savedDrink;
    }
    const savedSmoke = localStorage.getItem('bgbelote_smoke');
    if (savedSmoke && SMOKES.some((s) => s.id === savedSmoke)) {
      appState.mySmokeId = savedSmoke;
    }
    const savedAv = localStorage.getItem('bgbelote_avatar');
    if (savedAv) {
      appState.myAvatar = { ...DEFAULT_USER_AVATAR, ...JSON.parse(savedAv) };
    }
  } catch {}

  renderAvatarCreator();
  renderDrinkPickers();
  renderSmokePicker();
  renderMySmokeBtn();
  renderBanterMenu();
  $('chips-icon-slot').innerHTML = renderChipsSVG();
  refreshResumeButton();

  $('btn-toggle-avatar').addEventListener('click', () => {
    $('avatar-creator-panel').classList.toggle('hidden');
  });

  // Partner banter popover toggle & slipper throw button
  $('btn-banter').addEventListener('click', (e) => {
    e.stopPropagation();
    $('banter-popover').classList.toggle('hidden');
  });
  $('btn-throw-slipper').addEventListener('click', throwSlipperNow);

  // Drink cup, smoke puff, and optional chips sober-up wiring (drink choice is locked during gameplay)
  $('btn-drink-cup').addEventListener('click', takeMySip);
  $('btn-puff-smoke').addEventListener('click', takeMyPuff);
  $('btn-eat-chips').addEventListener('click', eatChipsToSoberUp);
  $('btn-more-menu').addEventListener('click', (e) => {
    e.stopPropagation();
    $('more-menu-popover').classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    const bPop = $('banter-popover');
    if (bPop && !bPop.classList.contains('hidden') && !bPop.contains(e.target) && !e.target.closest('#btn-banter')) {
      bPop.classList.add('hidden');
    }
    const mPop = $('more-menu-popover');
    if (mPop && !mPop.classList.contains('hidden') && !mPop.contains(e.target) && !e.target.closest('#btn-more-menu')) {
      mPop.classList.add('hidden');
    }
  });

  // Gentle natural sobering over time (slow enough to enjoy playing dizzy if you skip chips!)
  setInterval(() => {
    let changed = false;
    if (appState.drunkLevel > 0) {
      appState.drunkLevel = Math.max(0, appState.drunkLevel - 1.5);
      if (appState.drunkLevel < 20) appState.drunkDialogueFired = false;
      changed = true;
    }
    if (appState.highLevel > 0) {
      appState.highLevel = Math.max(0, appState.highLevel - 1.5);
      if (appState.highLevel < 20) appState.highDialogueFired = false;
      changed = true;
    }
    if (changed) applyDrunkVisuals();
  }, 3000);

  // Mode tabs
  document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
      setMenuStatus('');
    });
  });

  // Leaderboard tabs
  document.querySelectorAll('.lb-tabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.activeLeaderboardTab = btn.dataset.lb;
      $('lb-tab-solo').classList.toggle('active', appState.activeLeaderboardTab === 'solo');
      $('lb-tab-online').classList.toggle('active', appState.activeLeaderboardTab === 'online');
      renderLeaderboard();
    });
  });

  // Start / Resume Solo
  $('btn-resume-solo').addEventListener('click', () => {
    const saved = loadSoloProgress();
    if (saved) startSoloGame(saved);
  });
  $('btn-start-solo').addEventListener('click', () => startSoloGame(null));

  // Create Online Room
  $('btn-create-room').addEventListener('click', async () => {
    const btn = $('btn-create-room');
    btn.disabled = true;
    try {
      await net.createRoom(getPlayerName(), {
        botDifficulty: 'realistic',
        noEndOnValat: $('host-no-end-valat').checked,
        avatar: { ...appState.myAvatar },
      });
    } catch {
      // Error already shown via callback
    } finally {
      btn.disabled = false;
    }
  });

  // Copy Invite Link
  $('btn-copy-link').addEventListener('click', async () => {
    const url = net.getInviteUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      showToast('📋 Линкът за покана е копиран!');
    } catch {
      prompt('Копирай този линк и го изпрати на приятели:', url);
    }
  });

  // Leave Room
  $('btn-leave-room').addEventListener('click', () => {
    net.destroy();
    appState.lobby = null;
    $('online-lobby-box').classList.add('hidden');
    $('host-create-box').classList.remove('hidden');
    setMenuStatus('');
  });

  // Lobby Ready toggle, Become Spectator & Start Online Match
  $('btn-lobby-ready').addEventListener('click', () => {
    net.toggleLobbyReady();
  });
  $('btn-become-spectator').addEventListener('click', () => {
    net.becomeSpectator();
  });
  $('btn-start-online').addEventListener('click', startOnlineMatch);

  // Join Online Room
  $('btn-join-room').addEventListener('click', async () => {
    const code = $('join-code-input').value;
    const asSpectator = Boolean($('join-as-spectator')?.checked);
    const btn = $('btn-join-room');
    btn.disabled = true;
    try {
      await net.joinRoom(code, getPlayerName(), { ...appState.myAvatar }, { asSpectator });
      appState.mode = 'online_guest';
      switchTab('host'); // Show shared lobby view
    } catch {
      // Error already shown
    } finally {
      btn.disabled = false;
    }
  });

  // Bidding buttons
  $('bidding-panel').querySelectorAll('.bid-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      dispatchPlayerAction({ type: 'bid', action: btn.dataset.bid });
    });
  });

  // Round modal & Notebook-only action bar buttons
  $('btn-next-round').addEventListener('click', () => {
    dispatchPlayerAction({ type: 'next_round' });
  });
  $('btn-nb-next').addEventListener('click', () => {
    dispatchPlayerAction({ type: 'next_round' });
  });
  $('btn-rematch').addEventListener('click', () => {
    dispatchPlayerAction({ type: 'rematch' });
  });
  $('btn-nb-rematch').addEventListener('click', () => {
    dispatchPlayerAction({ type: 'rematch' });
  });
  $('btn-back-lobby').addEventListener('click', () => {
    net.requestReturnToLobby();
  });
  $('btn-nb-lobby').addEventListener('click', () => {
    net.requestReturnToLobby();
  });
  $('btn-back-menu').addEventListener('click', exitToMenu);
  $('btn-nb-menu').addEventListener('click', exitToMenu);

  // Top HUD buttons
  $('btn-scoresheet').addEventListener('click', openScoresheet);
  $('btn-last-trick').addEventListener('click', () => {
    $('more-menu-popover').classList.add('hidden');
    openLastTrick();
  });
  $('btn-leaderboard-game').addEventListener('click', () => {
    $('more-menu-popover').classList.add('hidden');
    openLeaderboard(appState.mode === 'solo' ? 'solo' : 'online');
  });
  $('btn-open-leaderboard-menu').addEventListener('click', () => openLeaderboard('solo'));
  $('btn-sound-toggle').addEventListener('click', () => {
    const muted = sound.toggleMute();
    $('icon-sound-on').classList.toggle('hidden', muted);
    $('icon-sound-off').classList.toggle('hidden', !muted);
  });
  $('btn-rules-game').addEventListener('click', () => {
    $('more-menu-popover').classList.add('hidden');
    $('modal-rules').classList.remove('hidden');
  });
  $('btn-open-rules-menu').addEventListener('click', () =>
    $('modal-rules').classList.remove('hidden')
  );
  $('btn-exit-game').addEventListener('click', () => {
    $('more-menu-popover').classList.add('hidden');
    if (confirm('Сигурен ли си, че искаш да напуснеш текущата игра?')) {
      exitToMenu();
    }
  });

  // Chat controls (top bar icon button)
  $('btn-chat-toggle').addEventListener('click', () => {
    $('more-menu-popover').classList.add('hidden');
    const drawer = $('chat-drawer');
    drawer.classList.toggle('hidden');
    if (!drawer.classList.contains('hidden')) {
      clearUnreadChat();
      const list = $('chat-messages');
      if (list) list.scrollTop = list.scrollHeight;
    }
  });
  $('btn-chat-close').addEventListener('click', () => {
    $('chat-drawer').classList.add('hidden');
  });
  document.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      net.sendChat(btn.dataset.emote);
    });
  });
  $('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('chat-input');
    if (input.value.trim()) {
      net.sendChat(input.value);
      input.value = '';
    }
  });

  // Modal close buttons & backdrop click
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $(btn.dataset.close).classList.add('hidden');
    });
  });
  ['modal-scoresheet', 'modal-last-trick', 'modal-rules', 'modal-leaderboard'].forEach((id) => {
    $(id).addEventListener('click', (e) => {
      if (e.target.id === id) $(id).classList.add('hidden');
    });
  });

  // Check URL ?room=XXXX invite parameter!
  const params = new URLSearchParams(window.location.search);
  const inviteRoom = params.get('room');
  if (inviteRoom) {
    $('join-code-input').value = inviteRoom.toUpperCase();
    switchTab('join');
    setMenuStatus(`Покана за стая ${inviteRoom.toUpperCase()}! Въведи името си и натисни „Влез в стаята“.`, 'ok');
  }
}

function returnToOnlineRoomLobby(lobby, mySeat, byName = '') {
  if (engine) {
    engine.clearTimers();
    engine = null;
  }
  appState.currentView = null;
  appState.lobby = lobby;
  appState.myLobbySeat = mySeat;
  appState.mode = net.role === 'host' ? 'online_host' : 'online_guest';
  appState.drunkLevel = 0;
  appState.drunkDialogueFired = false;
  appState.highLevel = 0;
  appState.highDialogueFired = false;
  appState.recentSipTimes = [];
  appState.recentPuffTimes = [];
  appState.smokeStartedAt = 0;
  appState.fastSmokeCommentFired = false;
  if (scene3d) scene3d.resetCamera();
  applyDrunkVisuals();
  $('banter-popover').classList.add('hidden');
  $('more-menu-popover').classList.add('hidden');
  $('notebook-continue-bar').classList.add('hidden');
  $('table-felt').classList.remove('notebook-focus-mode');
  $('center-callout').classList.add('hidden');
  $('fifth-guy-bubble').classList.add('hidden');
  for (let rel = 0; rel < 4; rel++) {
    $(`banter-bubble-rel-${rel}`)?.classList.add('hidden');
  }
  $('modal-round').classList.add('hidden');
  $('chat-drawer').classList.add('hidden');
  clearUnreadChat();
  showScreen('menu');
  switchTab('host');
  renderLobby();
  if (byName) {
    showToast(`🔄 ${byName} върна стаята — сменете отборите и натиснете „Готов съм“!`);
  }
}

function exitToMenu() {
  if (appState.mode === 'solo' && engine?.state && engine.state.phase !== 'matchOver') {
    if (engine.state.scores[0] > 0 || engine.state.scores[1] > 0 || engine.state.roundHistory.length > 0) {
      saveSoloProgress({
        playerName: engine.state.seats[0]?.name || getPlayerName(),
        scores: [...engine.state.scores],
        hangingPoints: engine.state.hangingPoints,
        roundNumber: engine.state.roundNumber,
        dealer: engine.state.dealer,
        roundHistory: engine.state.roundHistory,
        noEndOnValat: engine.state.noEndOnValat,
        savedAt: Date.now(),
      });
    }
  }
  if (engine) {
    engine.clearTimers();
    engine = null;
  }
  net.destroy();
  appState.mode = 'menu';
  appState.lobby = null;
  appState.currentView = null;
  appState.drunkLevel = 0;
  appState.drunkDialogueFired = false;
  appState.highLevel = 0;
  appState.highDialogueFired = false;
  appState.recentSipTimes = [];
  appState.recentPuffTimes = [];
  appState.smokeStartedAt = 0;
  appState.fastSmokeCommentFired = false;
  if (scene3d) scene3d.resetCamera();
  applyDrunkVisuals();
  $('banter-popover').classList.add('hidden');
  $('more-menu-popover').classList.add('hidden');
  $('notebook-continue-bar').classList.add('hidden');
  $('table-felt').classList.remove('notebook-focus-mode');
  $('center-callout').classList.add('hidden');
  $('fifth-guy-bubble').classList.add('hidden');
  for (let rel = 0; rel < 4; rel++) {
    $(`banter-bubble-rel-${rel}`)?.classList.add('hidden');
  }
  $('online-lobby-box').classList.add('hidden');
  $('host-create-box').classList.remove('hidden');
  $('modal-round').classList.add('hidden');
  $('chat-drawer').classList.add('hidden');
  clearUnreadChat();
  $('btn-chat-toggle').classList.add('hidden');
  $('spectators-count-pill')?.classList.add('hidden');
  $('spectator-banner')?.classList.add('hidden');
  refreshResumeButton();
  showScreen('menu');
}

document.addEventListener('DOMContentLoaded', initUI);
