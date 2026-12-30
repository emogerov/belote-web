import { DEFAULT_BOT_NAMES, DEFAULT_BOT_AVATARS, DEFAULT_USER_AVATAR } from './constants.js';

const TOPIC_PREFIX = 'bgbelote/v2';

// Reliable public TLS WebSocket MQTT brokers (work over 4G/5G mobile CGNAT & GitHub Pages!)
const BROKERS = [
  { code: 'H', name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { code: 'E', name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
];

function generateRoomSuffix() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function generateClientId() {
  return `bgb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadOrCreatePlayerToken() {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem('bgbelote_player_token');
      if (existing && existing.length >= 8) return existing;
      const fresh = `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('bgbelote_player_token', fresh);
      return fresh;
    }
  } catch {}
  return `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function brokerForRoomCode(code) {
  const first = String(code || '').toUpperCase()[0];
  return BROKERS.find((b) => b.code === first) || BROKERS[0];
}

function findNextHumanHostCandidate(lobby, afterSeat, excludePeerId = null) {
  if (!lobby) return null;
  const start = typeof afterSeat === 'number' && afterSeat >= 0 ? afterSeat : 0;
  if (Array.isArray(lobby.seats)) {
    for (let offset = 1; offset <= 4; offset++) {
      const idx = (start + offset) % 4;
      const s = lobby.seats[idx];
      if (s && !s.isBot && s.peerId && s.peerId !== excludePeerId) {
        return { kind: 'seat', seat: s.seat, obj: s };
      }
    }
  }
  if (Array.isArray(lobby.spectators)) {
    const spec = lobby.spectators.find((sp) => sp && sp.peerId && sp.peerId !== excludePeerId);
    if (spec) {
      return { kind: 'spectator', seat: -1, obj: spec };
    }
  }
  return null;
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') return reject(new Error('No DOM'));
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

/**
 * Reliable Mobile-Friendly Multiplayer Manager using MQTT over TLS WebSockets.
 * - Survives mobile 4G/5G CGNAT & app-switching (auto-reconnects!)
 * - Lobby Ready voting per seated player
 * - Spectator Mode (Зрители) — join full rooms or mid-game, switch between player & spectator
 * - Automatic Host Migration when creator leaves / closes tab / disconnects
 * - Return to Same Room Lobby after match end for easy team switching
 */
export class MultiplayerManager {
  constructor(callbacks = {}) {
    this.onLobbyUpdate = callbacks.onLobbyUpdate || (() => {});
    this.onGameView = callbacks.onGameView || (() => {});
    this.onGameEvent = callbacks.onGameEvent || (() => {});
    this.onChat = callbacks.onChat || (() => {});
    this.onStatus = callbacks.onStatus || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.onActionFromGuest = callbacks.onActionFromGuest || (() => {});
    this.onGuestDisconnected = callbacks.onGuestDisconnected || (() => {});
    this.onGuestRejoined = callbacks.onGuestRejoined || (() => {});
    this.onHostPromoted = callbacks.onHostPromoted || (() => {});
    this.onReturnToLobby = callbacks.onReturnToLobby || (() => {});
    this.onLeaderboardSync = callbacks.onLeaderboardSync || (() => {});
    this.getLocalOnlineRecords = callbacks.getLocalOnlineRecords || (() => []);
    this.onDrinkEvent = callbacks.onDrinkEvent || (() => {});
    this.onSmokeEvent = callbacks.onSmokeEvent || (() => {});
    this.onBanter = callbacks.onBanter || (() => {});
    this.onSlipperThrow = callbacks.onSlipperThrow || (() => {});

    this.client = null;
    this.clientId = generateClientId();
    this.playerToken = callbacks.playerToken || loadOrCreatePlayerToken();
    this.role = 'offline'; // 'offline' | 'host' | 'guest'
    this.roomCode = null;
    this.myName = 'Играч';
    this.myAvatar = { ...DEFAULT_USER_AVATAR };
    this.mySeat = 0; // 0..3 when seated, -1 when Spectator!

    // Room & heartbeat state
    this.lobby = null;
    this.lastEngine = null;
    this.guestHeartbeats = new Map(); // guestId -> lastSeenTs
    this.disconnectedSeats = new Map(); // seat -> { playerToken, name, avatar, disconnectedAt }
    this.heartbeatTimer = null;
    this.hostPingTimer = null;
    this.lastHostSeen = 0;
    this._guestJoinSettler = null;

    // Mobile visibility resume helper: reconnect & request fresh state/reclaim on wake-up!
    this.handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (this.client && this.role !== 'offline' && this.roomCode) {
          if (!this.client.connected) {
            try {
              this.client.reconnect();
            } catch {}
          } else if (this.role === 'guest') {
            this.publishJson(this.topicToHost(), {
              type: 'ping',
              from: this.clientId,
              playerToken: this.playerToken,
              name: this.myName,
              avatar: this.myAvatar,
              needSync: true,
            });
          } else if (this.role === 'host') {
            this.broadcastLobby();
            if (this.lastEngine && this.lobby?.started) {
              this.broadcastGameState(this.lastEngine);
            }
          }
        }
      }
    };
    // Only auto-release seat on tab close while in the LOBBY (never kill an active match on mobile app-switch!)
    this.handlePageUnload = (e) => {
      if (this.role === 'offline') return;
      if (e && e.persisted) return; // Mobile bfcache / background switch -> keep connection alive!
      if (this.lobby?.started) return; // Active match -> never kick on mobile backgrounding!
      this.destroy();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', this.handlePageUnload);
      window.addEventListener('beforeunload', this.handlePageUnload);
    }
  }

  get isSpectator() {
    return this.mySeat === -1;
  }

  async ensureMqttLoaded() {
    if (typeof window !== 'undefined' && window.mqtt && typeof window.mqtt.connect === 'function') {
      return window.mqtt;
    }
    try {
      await loadScriptOnce('https://unpkg.com/mqtt@5.10.3/dist/mqtt.min.js');
      if (window.mqtt && typeof window.mqtt.connect === 'function') {
        return window.mqtt;
      }
    } catch {}
    return null;
  }

  topicToHost() {
    return `${TOPIC_PREFIX}/${this.roomCode}/to-host`;
  }

  topicBroadcast() {
    return `${TOPIC_PREFIX}/${this.roomCode}/broadcast`;
  }

  topicPrivate(targetClientId) {
    return `${TOPIC_PREFIX}/${this.roomCode}/to/${targetClientId}`;
  }

  publishJson(topic, obj) {
    if (!this.client || !this.client.connected) return;
    try {
      this.client.publish(topic, JSON.stringify(obj), { qos: 0 });
    } catch {}
  }

  getInviteUrl() {
    if (!this.roomCode) return '';
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.roomCode);
    return url.toString();
  }

  clearTimers() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.hostPingTimer) {
      clearInterval(this.hostPingTimer);
      this.hostPingTimer = null;
    }
  }

  destroy() {
    this.clearTimers();

    if (this.client && this.client.connected && this.roomCode) {
      if (this.role === 'host' && this.lobby) {
        // Gracefully free our seat (or remove from spectators) & promote next human to Host!
        const oldSeat = this.mySeat;
        const oldName = this.myName;
        if (oldSeat >= 0 && this.lobby.seats?.[oldSeat]) {
          const leavingSeatObj = this.lobby.seats[oldSeat];
          if (this.lobby.started) {
            this.disconnectedSeats.set(oldSeat, {
              playerToken: this.playerToken,
              name: leavingSeatObj.name,
              avatar: leavingSeatObj.avatar,
              disconnectedAt: Date.now(),
            });
          }
          leavingSeatObj.isBot = true;
          leavingSeatObj.isHost = false;
          leavingSeatObj.peerId = null;
          leavingSeatObj.playerToken = null;
          leavingSeatObj.ready = false;
          leavingSeatObj.name = DEFAULT_BOT_NAMES[oldSeat];
          leavingSeatObj.avatar = DEFAULT_BOT_AVATARS[oldSeat];
        } else if (Array.isArray(this.lobby.spectators)) {
          this.lobby.spectators = this.lobby.spectators.filter((sp) => sp.peerId !== this.clientId);
        }

        const nextHost = findNextHumanHostCandidate(this.lobby, oldSeat, this.clientId);
        if (nextHost) {
          nextHost.obj.isHost = true;
          let engineState = null;
          if (this.lastEngine?.state && this.lobby.started) {
            try {
              engineState = JSON.parse(JSON.stringify(this.lastEngine.state));
              if (oldSeat >= 0 && engineState.seats?.[oldSeat]) {
                engineState.seats[oldSeat].isBot = true;
                engineState.seats[oldSeat].peerId = null;
                engineState.seats[oldSeat].name = DEFAULT_BOT_NAMES[oldSeat];
              }
            } catch {
              engineState = null;
            }
          }
          this.publishJson(this.topicBroadcast(), {
            type: 'host_transfer',
            newHostId: nextHost.obj.peerId,
            newHostSeat: nextHost.seat,
            oldHostSeat: oldSeat,
            oldHostName: oldName,
            lobby: this.lobby,
            engineState,
            disconnectedSeats: [...this.disconnectedSeats.entries()],
          });
        }
      } else if (this.role === 'guest') {
        this.publishJson(this.topicToHost(), { type: 'leave', from: this.clientId });
      }
    }

    if (this.client) {
      try {
        this.client.end(false);
      } catch {}
      this.client = null;
    }
    this.guestHeartbeats.clear();
    this.disconnectedSeats.clear();
    this.role = 'offline';
    this.roomCode = null;
    this.lobby = null;
    this.lastEngine = null;
    this.mySeat = 0;
    this._guestJoinSettler = null;
  }

  connectBroker(mqttLib, brokerUrl, timeoutMs = 6500) {
    return new Promise((resolve, reject) => {
      const clientId = generateClientId();
      this.clientId = clientId;

      const client = mqttLib.connect(brokerUrl, {
        clientId,
        clean: true,
        keepalive: 25,
        connectTimeout: timeoutMs,
        reconnectPeriod: 1800,
      });

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            client.end(true);
          } catch {}
          reject(new Error('Времето за връзка изтече'));
        }
      }, timeoutMs);

      client.once('connect', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(client);
        }
      });

      client.once('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try {
            client.end(true);
          } catch {}
          reject(err || new Error('Грешка при свързване'));
        }
      });
    });
  }

  attachUnifiedClientHandlers() {
    if (!this.client) return;

    const subscribeCurrentTopics = () => {
      if (!this.client || !this.roomCode) return;
      if (this.role === 'host') {
        this.client.subscribe(this.topicToHost(), { qos: 0 });
      } else if (this.role === 'guest') {
        this.client.subscribe(
          [this.topicBroadcast(), this.topicPrivate(this.clientId)],
          { qos: 0 }
        );
      }
    };

    this.client.on('connect', () => {
      subscribeCurrentTopics();
      if (this.role === 'host' && this.lobby) {
        this.broadcastLobby();
        if (this.lastEngine && this.lobby.started) {
          this.broadcastGameState(this.lastEngine);
        }
      } else if (this.role === 'guest' && this.roomCode && this.lobby) {
        // After mobile reconnect, immediately ask Host for fresh state (or auto-reclaim seat!)
        this.publishJson(this.topicToHost(), {
          type: 'ping',
          from: this.clientId,
          playerToken: this.playerToken,
          name: this.myName,
          avatar: this.myAvatar,
          needSync: true,
        });
      }
    });

    this.client.on('message', (_topic, payloadBuf) => {
      let msg;
      try {
        msg = JSON.parse(payloadBuf.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (this.role === 'host') {
        this.handleGuestMessage(msg);
      } else if (this.role === 'guest') {
        this.handleHostBroadcastMessage(msg);
      }
    });

    this.client.on('error', () => {
      // Non-fatal: mqtt.js auto-reconnects silently without killing the room!
    });
  }

  startHostTimers() {
    this.clearTimers();

    // Monitor guest & spectator heartbeats (90s in active match so quick calls/Viber never kick; 45s in lobby)
    this.heartbeatTimer = setInterval(() => {
      if (this.role !== 'host' || !this.lobby) return;
      const now = Date.now();
      const timeoutMs = this.lobby.started ? 90000 : 45000;
      for (const seatObj of this.lobby.seats) {
        if (!seatObj.isBot && seatObj.peerId && seatObj.peerId !== this.clientId) {
          const lastSeen = this.guestHeartbeats.get(seatObj.peerId) || now;
          if (now - lastSeen > timeoutMs) {
            this.removeGuestById(seatObj.peerId);
          }
        }
      }
      for (const spec of [...(this.lobby.spectators || [])]) {
        if (spec.peerId && spec.peerId !== this.clientId) {
          const lastSeen = this.guestHeartbeats.get(spec.peerId) || now;
          if (now - lastSeen > timeoutMs) {
            this.removeGuestById(spec.peerId);
          }
        }
      }
    }, 10000);

    // Periodic host heartbeat so guests in the lobby can detect closed host tabs and auto-promote!
    this.hostPingTimer = setInterval(() => {
      if (this.role === 'host' && this.lobby) {
        this.publishJson(this.topicBroadcast(), { type: 'host_ping', ts: Date.now() });
      }
    }, 6000);
  }

  startGuestTimers() {
    this.clearTimers();
    this.lastHostSeen = Date.now();

    // Periodic ping to host + silent host crash failover ONLY in lobby (never split-brain mid-match!)
    this.heartbeatTimer = setInterval(() => {
      if (this.role !== 'guest') return;
      this.publishJson(this.topicToHost(), { type: 'ping', from: this.clientId });

      if (this.lobby && !this.lobby.started && Date.now() - this.lastHostSeen > 20000) {
        const oldHostSeatObj = this.lobby.seats.find((s) => s.isHost);
        const oldHostSpecObj = (this.lobby.spectators || []).find((sp) => sp.isHost);
        const oldSeat = oldHostSeatObj ? oldHostSeatObj.seat : -1;
        const oldPeerId = oldHostSeatObj?.peerId || oldHostSpecObj?.peerId || null;
        const nextHost = findNextHumanHostCandidate(this.lobby, oldSeat, oldPeerId);

        if (nextHost && nextHost.obj.peerId === this.clientId) {
          const oldName = oldHostSeatObj?.name || oldHostSpecObj?.name || 'Домакин';
          if (oldHostSeatObj) {
            oldHostSeatObj.isBot = true;
            oldHostSeatObj.isHost = false;
            oldHostSeatObj.peerId = null;
            oldHostSeatObj.playerToken = null;
            oldHostSeatObj.ready = false;
            oldHostSeatObj.name = DEFAULT_BOT_NAMES[oldSeat];
            oldHostSeatObj.avatar = DEFAULT_BOT_AVATARS[oldSeat];
          } else if (oldHostSpecObj) {
            this.lobby.spectators = (this.lobby.spectators || []).filter(
              (sp) => sp.peerId !== oldPeerId
            );
          }
          nextHost.obj.isHost = true;
          this.promoteSelfToHost(this.lobby, nextHost.seat, null, oldSeat, oldName);
        }
      }
    }, 6000);
  }

  promoteSelfToHost(
    lobby,
    seat,
    engineState = null,
    oldHostSeat = 0,
    oldHostName = 'Домакин',
    disconnectedEntries = []
  ) {
    if (!this.client || !this.roomCode) return;
    this.role = 'host';
    this.mySeat = seat;
    this.lobby = lobby;
    if (!Array.isArray(this.lobby.spectators)) this.lobby.spectators = [];
    this._guestJoinSettler = null;

    this.disconnectedSeats.clear();
    if (Array.isArray(disconnectedEntries)) {
      for (const [s, info] of disconnectedEntries) {
        if (typeof s === 'number' && info) {
          this.disconnectedSeats.set(s, info);
        }
      }
    }

    const now = Date.now();
    this.guestHeartbeats.clear();
    for (const s of this.lobby.seats) {
      if (!s.isBot && s.peerId && s.peerId !== this.clientId) {
        this.guestHeartbeats.set(s.peerId, now);
      }
    }
    for (const sp of this.lobby.spectators) {
      if (sp.peerId && sp.peerId !== this.clientId) {
        this.guestHeartbeats.set(sp.peerId, now);
      }
    }

    this.client.subscribe(this.topicToHost(), { qos: 0 });
    this.startHostTimers();
    this.broadcastLobby();
    this.onStatus(`👑 Ти стана новият домакин на стая ${this.roomCode}!`);
    this.onHostPromoted({
      lobby: this.lobby,
      mySeat: this.mySeat,
      engineState,
      oldHostSeat,
      oldHostName,
    });
  }

  async createRoom(playerName, options = {}) {
    const mqttLib = await this.ensureMqttLoaded();
    if (!mqttLib) {
      const msg = 'Няма връзка с интернет за онлайн стая. Можеш да играеш офлайн!';
      this.onError(msg);
      throw new Error(msg);
    }

    this.destroy();
    this.onStatus('Свързване със сървъра за онлайн стая...');

    let connectedClient = null;
    let chosenBroker = null;
    for (const broker of BROKERS) {
      try {
        connectedClient = await this.connectBroker(mqttLib, broker.url, 6500);
        chosenBroker = broker;
        break;
      } catch {
        // Try next broker
      }
    }

    if (!connectedClient || !chosenBroker) {
      const msg = 'Неуспешно свързване с онлайн сървъра. Провери интернет връзката и опитай пак.';
      this.onError(msg);
      throw new Error(msg);
    }

    this.client = connectedClient;
    this.role = 'host';
    this.myName = (playerName || 'Домакин').trim().slice(0, 18);
    this.myAvatar = options.avatar || { ...DEFAULT_USER_AVATAR };
    this.mySeat = 0;
    this.roomCode = `${chosenBroker.code}${generateRoomSuffix()}`;

    this.lobby = {
      roomCode: this.roomCode,
      botDifficulty: 'realistic',
      noEndOnValat: options.noEndOnValat !== false,
      started: false,
      spectators: [],
      seats: [
        { seat: 0, name: this.myName, isBot: false, isHost: true, ready: false, peerId: this.clientId, playerToken: this.playerToken, avatar: this.myAvatar },
        { seat: 1, name: DEFAULT_BOT_NAMES[1], isBot: true, isHost: false, ready: false, peerId: null, playerToken: null, avatar: DEFAULT_BOT_AVATARS[1] },
        { seat: 2, name: DEFAULT_BOT_NAMES[2], isBot: true, isHost: false, ready: false, peerId: null, playerToken: null, avatar: DEFAULT_BOT_AVATARS[2] },
        { seat: 3, name: DEFAULT_BOT_NAMES[3], isBot: true, isHost: false, ready: false, peerId: null, playerToken: null, avatar: DEFAULT_BOT_AVATARS[3] },
      ],
    };

    this.attachUnifiedClientHandlers();
    this.client.subscribe(this.topicToHost(), { qos: 0 });
    this.startHostTimers();

    this.onStatus(`Стая ${this.roomCode} е готова! Изпрати линка на приятели.`);
    this.broadcastLobby();
    return { roomCode: this.roomCode, inviteUrl: this.getInviteUrl() };
  }

  removeGuestById(guestId) {
    if (!this.lobby) return;
    this.guestHeartbeats.delete(guestId);

    const seatObj = this.lobby.seats.find((s) => s.peerId === guestId);
    if (seatObj) {
      const leftName = seatObj.name;
      const botName = DEFAULT_BOT_NAMES[seatObj.seat];
      if (this.lobby.started) {
        this.disconnectedSeats.set(seatObj.seat, {
          playerToken: seatObj.playerToken || null,
          name: leftName,
          avatar: seatObj.avatar,
          disconnectedAt: Date.now(),
        });
      }
      seatObj.isBot = true;
      seatObj.isHost = false;
      seatObj.peerId = null;
      seatObj.playerToken = null;
      seatObj.ready = false;
      seatObj.name = botName;
      seatObj.avatar = DEFAULT_BOT_AVATARS[seatObj.seat];
      this.broadcastLobby();
      this.onGuestDisconnected(seatObj.seat, leftName, botName);
      return;
    }

    const specs = this.lobby.spectators || [];
    const idx = specs.findIndex((sp) => sp.peerId === guestId);
    if (idx !== -1) {
      const leftName = specs[idx].name;
      specs.splice(idx, 1);
      this.broadcastLobby();
      this.onChat({
        seat: -1,
        name: leftName,
        text: 'спря да гледа.',
        system: true,
      });
    }
  }

  findParticipantByPeerId(peerId) {
    if (!this.lobby) return null;
    const seatObj = this.lobby.seats.find((s) => s.peerId === peerId);
    if (seatObj) return { isSpectator: false, seat: seatObj.seat, obj: seatObj };
    const specObj = (this.lobby.spectators || []).find((sp) => sp.peerId === peerId);
    if (specObj) return { isSpectator: true, seat: -1, obj: specObj };
    return null;
  }

  handleGuestMessage(msg) {
    if (!this.lobby) return;
    if (!Array.isArray(this.lobby.spectators)) this.lobby.spectators = [];
    const guestId = msg.from;
    if (!guestId || guestId === this.clientId) return;

    this.guestHeartbeats.set(guestId, Date.now());

    if (msg.type === 'ping') {
      if (msg.needSync) {
        // Mobile guest woke up from background -> resync their live view (or auto-reclaim their disconnected seat!)
        const participant = this.findParticipantByPeerId(guestId);
        if (participant) {
          if (this.lastEngine && this.lobby.started) {
            this.publishJson(this.topicPrivate(guestId), {
              type: 'game_view',
              view: participant.isSpectator
                ? this.lastEngine.getSpectatorView()
                : this.lastEngine.getPlayerView(participant.seat),
            });
          } else {
            this.publishJson(this.topicPrivate(guestId), { type: 'lobby', lobby: this.lobby });
          }
        } else if (this.lobby.started && this.disconnectedSeats.size > 0) {
          // Player was asleep past 90s timeout & bot stepped in -> silently reclaim their seat on wake!
          this.handleGuestMessage({
            type: 'join',
            from: guestId,
            playerToken: msg.playerToken,
            name: msg.name,
            avatar: msg.avatar,
            asSpectator: false,
          });
        }
      }
      return;
    }

    if (msg.type === 'leave') {
      this.removeGuestById(guestId);
      return;
    }

    if (msg.type === 'join') {
      const guestName = (msg.name || 'Гост').trim().slice(0, 18);
      const guestAvatar = msg.avatar || { ...DEFAULT_USER_AVATAR };
      const incomingToken = typeof msg.playerToken === 'string' && msg.playerToken.length >= 6
        ? msg.playerToken
        : null;

      // 1) Same live clientId reconnecting -> resync seat cleanly
      const alreadySeated = this.lobby.seats.find((s) => s.peerId === guestId);
      if (alreadySeated) {
        this.publishJson(this.topicPrivate(guestId), {
          type: 'joined',
          seat: alreadySeated.seat,
          isSpectator: false,
          lobby: this.lobby,
        });
        if (this.lastEngine && this.lobby.started) {
          this.publishJson(this.topicPrivate(guestId), {
            type: 'game_view',
            view: this.lastEngine.getPlayerView(alreadySeated.seat),
          });
        }
        return;
      }

      // 2) Same player device reloaded BEFORE timeout expired (exact playerToken match ONLY!)
      //    Never touches any other player's seat!
      const sameDeviceSeat = incomingToken
        ? this.lobby.seats.find(
            (s) => !s.isBot && !s.isHost && s.playerToken && s.playerToken === incomingToken
          )
        : null;
      if (sameDeviceSeat) {
        if (sameDeviceSeat.peerId) {
          this.guestHeartbeats.delete(sameDeviceSeat.peerId);
        }
        sameDeviceSeat.peerId = guestId;
        sameDeviceSeat.name = guestName;
        sameDeviceSeat.avatar = guestAvatar;
        this.guestHeartbeats.set(guestId, Date.now());

        this.publishJson(this.topicPrivate(guestId), {
          type: 'joined',
          seat: sameDeviceSeat.seat,
          isSpectator: false,
          rejoined: true,
          lobby: this.lobby,
        });
        this.broadcastLobby();
        if (this.lastEngine && this.lobby.started) {
          this.onGuestRejoined(sameDeviceSeat.seat, guestName, guestAvatar, guestId);
          this.publishJson(this.topicPrivate(guestId), {
            type: 'game_view',
            view: this.lastEngine.getPlayerView(sameDeviceSeat.seat),
          });
        }
        return;
      }

      // 3) Mid-game safe REJOIN into a temporarily bot-controlled disconnected seat!
      //    STRICT SAFETY: ONLY seats where `isBot === true` can ever be reclaimed — NEVER kicks any live human!
      if (this.lobby.started && !msg.asSpectator && this.disconnectedSeats.size > 0) {
        let reclaimSeatIdx = null;
        if (incomingToken) {
          for (const [seatIdx, info] of this.disconnectedSeats.entries()) {
            const seatObj = this.lobby.seats[seatIdx];
            if (seatObj && seatObj.isBot && info.playerToken && info.playerToken === incomingToken) {
              reclaimSeatIdx = seatIdx;
              break;
            }
          }
        }
        if (reclaimSeatIdx === null) {
          const normName = guestName.toLowerCase();
          for (const [seatIdx, info] of this.disconnectedSeats.entries()) {
            const seatObj = this.lobby.seats[seatIdx];
            if (seatObj && seatObj.isBot && String(info.name || '').toLowerCase() === normName) {
              reclaimSeatIdx = seatIdx;
              break;
            }
          }
        }

        if (reclaimSeatIdx !== null) {
          const seatObj = this.lobby.seats[reclaimSeatIdx];
          this.disconnectedSeats.delete(reclaimSeatIdx);
          this.lobby.spectators = this.lobby.spectators.filter((sp) => sp.peerId !== guestId);

          seatObj.isBot = false;
          seatObj.isHost = false;
          seatObj.peerId = guestId;
          seatObj.playerToken = incomingToken;
          seatObj.name = guestName;
          seatObj.avatar = guestAvatar;

          this.publishJson(this.topicPrivate(guestId), {
            type: 'joined',
            seat: seatObj.seat,
            isSpectator: false,
            rejoined: true,
            lobby: this.lobby,
          });
          this.broadcastLobby();
          this.onGuestRejoined(seatObj.seat, guestName, guestAvatar, guestId);
          if (this.lastEngine) {
            this.publishJson(this.topicPrivate(guestId), {
              type: 'game_view',
              view: this.lastEngine.getPlayerView(seatObj.seat),
            });
          }
          this.broadcastChat({
            seat: seatObj.seat,
            name: guestName,
            text: 'се върна на мястото си!',
            system: true,
          });
          return;
        }
      }

      const alreadySpec = this.lobby.spectators.find((sp) => sp.peerId === guestId);
      if (alreadySpec) {
        this.publishJson(this.topicPrivate(guestId), {
          type: 'joined',
          seat: -1,
          isSpectator: true,
          lobby: this.lobby,
        });
        if (this.lastEngine && this.lobby.started) {
          this.publishJson(this.topicPrivate(guestId), {
            type: 'game_view',
            view: this.lastEngine.getSpectatorView(),
          });
        }
        return;
      }

      const freeSeat = !this.lobby.started && !msg.asSpectator
        ? this.lobby.seats.find((s) => s.isBot)
        : null;

      if (freeSeat) {
        freeSeat.isBot = false;
        freeSeat.isHost = false;
        freeSeat.ready = false;
        freeSeat.peerId = guestId;
        freeSeat.playerToken = incomingToken;
        freeSeat.name = guestName;
        freeSeat.avatar = guestAvatar;

        this.publishJson(this.topicPrivate(guestId), {
          type: 'joined',
          seat: freeSeat.seat,
          isSpectator: false,
          lobby: this.lobby,
        });

        if (Array.isArray(msg.onlineRecords) && msg.onlineRecords.length > 0) {
          this.onLeaderboardSync(msg.onlineRecords);
        }
        this.broadcastLeaderboardSync(this.getLocalOnlineRecords());
        this.broadcastLobby();
        this.onChat({
          seat: freeSeat.seat,
          name: guestName,
          text: 'се присъедини към масата!',
          system: true,
        });
        return;
      }

      // Room is full (4/4), already started, OR guest chose to watch -> join as Spectator!
      this.lobby.spectators.push({
        peerId: guestId,
        name: guestName,
        avatar: guestAvatar,
        isHost: false,
      });

      this.publishJson(this.topicPrivate(guestId), {
        type: 'joined',
        seat: -1,
        isSpectator: true,
        lobby: this.lobby,
      });

      if (Array.isArray(msg.onlineRecords) && msg.onlineRecords.length > 0) {
        this.onLeaderboardSync(msg.onlineRecords);
      }
      this.broadcastLeaderboardSync(this.getLocalOnlineRecords());
      this.broadcastLobby();

      if (this.lastEngine && this.lobby.started) {
        this.publishJson(this.topicPrivate(guestId), {
          type: 'game_view',
          view: this.lastEngine.getSpectatorView(),
        });
      }

      this.broadcastChat({
        seat: -1,
        name: guestName,
        text: 'влезе като зрител!',
        system: true,
      });
      return;
    }

    const participant = this.findParticipantByPeerId(guestId);
    if (!participant) return;

    if (msg.type === 'switch_seat' && !this.lobby.started) {
      if (participant.isSpectator) {
        this.moveSpectatorToSeat(guestId, msg.targetSeat);
      } else {
        this.switchSeat(participant.seat, msg.targetSeat);
      }
      return;
    }

    if (msg.type === 'become_spectator' && !this.lobby.started && !participant.isSpectator) {
      this.moveSeatToSpectator(participant.seat);
      return;
    }

    if (msg.type === 'lobby_ready' && !this.lobby.started && !participant.isSpectator) {
      participant.obj.ready = Boolean(msg.ready);
      this.broadcastLobby();
      return;
    }

    if (msg.type === 'return_to_lobby' && !participant.isSpectator) {
      this.executeReturnToLobby(participant.obj.name);
      return;
    }

    if (msg.type === 'chat') {
      const displayName = participant.isSpectator
        ? `👀 ${participant.obj.name}`
        : participant.obj.name;
      this.broadcastChat({
        seat: participant.seat,
        name: displayName,
        text: String(msg.text || '').slice(0, 80),
        system: false,
      });
      return;
    }

    if (msg.type === 'action' && !participant.isSpectator) {
      this.onActionFromGuest(participant.seat, msg.payload);
      return;
    }

    if (msg.type === 'leaderboard_sync' && Array.isArray(msg.records)) {
      this.onLeaderboardSync(msg.records);
      this.broadcastLeaderboardSync(this.getLocalOnlineRecords());
      return;
    }

    if (msg.type === 'drink_event' && msg.payload && !participant.isSpectator) {
      this.broadcastDrinkEvent({
        ...msg.payload,
        seat: participant.seat,
      });
      return;
    }

    if (msg.type === 'smoke_event' && msg.payload && !participant.isSpectator) {
      this.broadcastSmokeEvent({
        ...msg.payload,
        seat: participant.seat,
      });
      return;
    }

    if (msg.type === 'banter' && msg.payload) {
      const validKinds = ['shout', 'praise', 'roast'];
      this.broadcastBanter({
        seat: participant.seat,
        isSpectator: participant.isSpectator,
        name: participant.obj.name,
        text: String(msg.payload.text || '').slice(0, 70),
        kind: validKinds.includes(msg.payload.kind) ? msg.payload.kind : 'praise',
      });
      return;
    }

    if (msg.type === 'slipper_throw') {
      this.broadcastSlipperThrow({
        fromSeat: participant.isSpectator ? 0 : participant.seat,
        reaction: msg.reaction || null,
      });
    }
  }

  handleHostBroadcastMessage(msg) {
    this.lastHostSeen = Date.now();

    if (msg.type === 'host_ping') {
      return;
    }

    if (msg.type === 'host_transfer') {
      this.lobby = msg.lobby;
      if (msg.newHostId === this.clientId) {
        this.promoteSelfToHost(
          msg.lobby,
          msg.newHostSeat,
          msg.engineState || null,
          msg.oldHostSeat,
          msg.oldHostName,
          msg.disconnectedSeats || []
        );
      } else {
        const newHostObj =
          msg.newHostSeat >= 0
            ? msg.lobby?.seats?.[msg.newHostSeat]
            : (msg.lobby?.spectators || []).find((sp) => sp.peerId === msg.newHostId);
        this.syncMySeatFromLobby();
        this.onLobbyUpdate(this.lobby, this.mySeat);
        if (newHostObj) {
          this.onStatus(`👑 ${newHostObj.name} стана новият домакин на стаята.`);
        }
      }
      return;
    }

    if (msg.type === 'return_to_lobby') {
      this.lobby = msg.lobby;
      this.syncMySeatFromLobby();
      this.onReturnToLobby({
        lobby: this.lobby,
        mySeat: this.mySeat,
        byName: msg.byName || '',
      });
      return;
    }

    if (msg.type === 'rejected') {
      this._guestJoinSettler?.reject(msg.reason || 'Достъпът отказан.');
    } else if (msg.type === 'joined') {
      this.mySeat = typeof msg.seat === 'number' ? msg.seat : -1;
      this.lobby = msg.lobby;
      this._guestJoinSettler?.resolve();
    } else if (msg.type === 'seat_assigned') {
      this.mySeat = typeof msg.seat === 'number' ? msg.seat : -1;
    } else if (msg.type === 'lobby') {
      this.lobby = msg.lobby;
      this.syncMySeatFromLobby();
      this.onLobbyUpdate(this.lobby, this.mySeat);
    } else if (msg.type === 'game_view') {
      this.onGameView(msg.view);
    } else if (msg.type === 'game_event') {
      this.onGameEvent(msg.event);
    } else if (msg.type === 'chat') {
      this.onChat(msg.payload);
    } else if (msg.type === 'leaderboard_sync' && Array.isArray(msg.records)) {
      this.onLeaderboardSync(msg.records);
    } else if (msg.type === 'drink_event' && msg.payload) {
      this.onDrinkEvent(msg.payload);
    } else if (msg.type === 'smoke_event' && msg.payload) {
      this.onSmokeEvent(msg.payload);
    } else if (msg.type === 'banter' && msg.payload) {
      this.onBanter(msg.payload);
    } else if (msg.type === 'slipper_throw' && msg.payload) {
      this.onSlipperThrow(msg.payload);
    }
  }

  syncMySeatFromLobby() {
    if (!this.lobby) return;
    const mine = this.lobby.seats?.find((s) => s.peerId === this.clientId);
    if (mine) {
      this.mySeat = mine.seat;
      return;
    }
    const mySpec = (this.lobby.spectators || []).find((sp) => sp.peerId === this.clientId);
    if (mySpec) {
      this.mySeat = -1;
    }
  }

  setLobbyReady(isReady) {
    if (!this.lobby || this.lobby.started || this.mySeat < 0) return;
    if (this.role === 'host') {
      const me = this.lobby.seats[this.mySeat];
      if (me) {
        me.ready = Boolean(isReady);
        this.broadcastLobby();
      }
    } else if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'lobby_ready',
        from: this.clientId,
        ready: Boolean(isReady),
      });
    }
  }

  toggleLobbyReady() {
    if (!this.lobby || this.lobby.started || this.mySeat < 0) return;
    const me = this.lobby.seats[this.mySeat];
    this.setLobbyReady(!me?.ready);
  }

  becomeSpectator() {
    if (!this.lobby || this.lobby.started || this.mySeat < 0) return;
    if (this.role === 'host') {
      this.moveSeatToSpectator(this.mySeat);
    } else if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'become_spectator',
        from: this.clientId,
      });
    }
  }

  moveSeatToSpectator(seat) {
    if (this.role !== 'host' || !this.lobby || this.lobby.started) return;
    const src = this.lobby.seats[seat];
    if (!src || src.isBot || !src.peerId) return;
    if (!Array.isArray(this.lobby.spectators)) this.lobby.spectators = [];

    const specEntry = {
      peerId: src.peerId,
      playerToken: src.playerToken || null,
      name: src.name,
      avatar: src.avatar,
      isHost: Boolean(src.isHost),
    };
    this.lobby.spectators.push(specEntry);

    src.name = DEFAULT_BOT_NAMES[seat];
    src.isBot = true;
    src.isHost = false;
    src.ready = false;
    src.peerId = null;
    src.playerToken = null;
    src.avatar = DEFAULT_BOT_AVATARS[seat];

    if (specEntry.isHost) {
      this.mySeat = -1;
    } else {
      this.publishJson(this.topicPrivate(specEntry.peerId), {
        type: 'seat_assigned',
        seat: -1,
      });
    }
    this.broadcastLobby();
  }

  moveSpectatorToSeat(peerId, targetSeat) {
    if (this.role !== 'host' || !this.lobby || this.lobby.started) return;
    if (targetSeat < 0 || targetSeat > 3) return;
    const dst = this.lobby.seats[targetSeat];
    if (!dst || !dst.isBot) return; // Spectators can take any free seat!

    const specs = this.lobby.spectators || [];
    const idx = specs.findIndex((sp) => sp.peerId === peerId);
    if (idx === -1) return;
    const [spec] = specs.splice(idx, 1);

    dst.name = spec.name;
    dst.isBot = false;
    dst.isHost = Boolean(spec.isHost);
    dst.ready = false;
    dst.peerId = spec.peerId;
    dst.playerToken = spec.playerToken || null;
    dst.avatar = spec.avatar || { ...DEFAULT_USER_AVATAR };

    if (dst.isHost) {
      this.mySeat = targetSeat;
    } else {
      this.publishJson(this.topicPrivate(dst.peerId), {
        type: 'seat_assigned',
        seat: targetSeat,
      });
    }
    this.broadcastLobby();
  }

  requestReturnToLobby() {
    if (this.role === 'host') {
      this.executeReturnToLobby(this.myName);
    } else if (this.role === 'guest' && this.mySeat >= 0) {
      this.publishJson(this.topicToHost(), {
        type: 'return_to_lobby',
        from: this.clientId,
      });
    }
  }

  executeReturnToLobby(byName = '') {
    if (this.role !== 'host' || !this.lobby) return;
    this.lobby.started = false;
    this.lastEngine = null;
    this.disconnectedSeats.clear();
    for (const s of this.lobby.seats) {
      s.ready = false;
    }
    this.publishJson(this.topicBroadcast(), {
      type: 'return_to_lobby',
      lobby: this.lobby,
      byName,
    });
    this.onReturnToLobby({
      lobby: this.lobby,
      mySeat: this.mySeat,
      byName,
    });
  }

  switchSeat(fromSeat, targetSeat) {
    if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'switch_seat',
        from: this.clientId,
        targetSeat,
      });
      return;
    }
    if (this.role !== 'host' || !this.lobby || this.lobby.started) return;
    if (fromSeat === -1) {
      this.moveSpectatorToSeat(this.clientId, targetSeat);
      return;
    }
    if (targetSeat < 0 || targetSeat > 3 || fromSeat === targetSeat) return;

    const src = this.lobby.seats[fromSeat];
    const dst = this.lobby.seats[targetSeat];
    if (!src || !dst) return;

    if (dst.isBot) {
      dst.name = src.name;
      dst.isBot = false;
      dst.isHost = src.isHost;
      dst.ready = Boolean(src.ready);
      dst.peerId = src.peerId;
      dst.playerToken = src.playerToken || null;
      dst.avatar = src.avatar;

      src.name = DEFAULT_BOT_NAMES[fromSeat];
      src.isBot = true;
      src.isHost = false;
      src.ready = false;
      src.peerId = null;
      src.playerToken = null;
      src.avatar = DEFAULT_BOT_AVATARS[fromSeat];

      if (dst.isHost) {
        this.mySeat = targetSeat;
      }

      if (dst.peerId && dst.peerId !== this.clientId) {
        this.publishJson(this.topicPrivate(dst.peerId), {
          type: 'seat_assigned',
          seat: targetSeat,
        });
      }
    } else {
      // Direct swap between two human players (works smoothly even when room is 4/4 full!)
      const prevDst = {
        name: dst.name,
        isHost: dst.isHost,
        peerId: dst.peerId,
        playerToken: dst.playerToken || null,
        avatar: dst.avatar,
      };

      dst.name = src.name;
      dst.isHost = src.isHost;
      dst.peerId = src.peerId;
      dst.playerToken = src.playerToken || null;
      dst.avatar = src.avatar;
      dst.ready = false;

      src.name = prevDst.name;
      src.isHost = prevDst.isHost;
      src.peerId = prevDst.peerId;
      src.playerToken = prevDst.playerToken;
      src.avatar = prevDst.avatar;
      src.ready = false;

      if (dst.isHost) {
        this.mySeat = targetSeat;
      } else if (src.isHost) {
        this.mySeat = fromSeat;
      }

      if (dst.peerId && dst.peerId !== this.clientId) {
        this.publishJson(this.topicPrivate(dst.peerId), {
          type: 'seat_assigned',
          seat: targetSeat,
        });
      }
      if (src.peerId && src.peerId !== this.clientId) {
        this.publishJson(this.topicPrivate(src.peerId), {
          type: 'seat_assigned',
          seat: fromSeat,
        });
      }
    }

    this.broadcastLobby();
  }

  updateLobbySettings({ botDifficulty, noEndOnValat }) {
    if (this.role !== 'host' || !this.lobby) return;
    if (botDifficulty) this.lobby.botDifficulty = botDifficulty;
    if (typeof noEndOnValat === 'boolean') this.lobby.noEndOnValat = noEndOnValat;
    this.broadcastLobby();
  }

  broadcastLobby() {
    if (!this.lobby) return;
    this.onLobbyUpdate(this.lobby, this.mySeat);
    this.publishJson(this.topicBroadcast(), { type: 'lobby', lobby: this.lobby });
  }

  broadcastGameState(engine) {
    if (this.role !== 'host' || !this.lobby) return;
    this.lastEngine = engine;

    if (this.mySeat >= 0) {
      this.onGameView(engine.getPlayerView(this.mySeat));
    } else {
      this.onGameView(engine.getSpectatorView());
    }

    for (const seatObj of this.lobby.seats) {
      if (!seatObj.isBot && seatObj.peerId && seatObj.peerId !== this.clientId) {
        this.publishJson(this.topicPrivate(seatObj.peerId), {
          type: 'game_view',
          view: engine.getPlayerView(seatObj.seat),
        });
      }
    }

    const specView = (this.lobby.spectators || []).length > 0 ? engine.getSpectatorView() : null;
    for (const spec of this.lobby.spectators || []) {
      if (spec.peerId && spec.peerId !== this.clientId && specView) {
        this.publishJson(this.topicPrivate(spec.peerId), {
          type: 'game_view',
          view: specView,
        });
      }
    }
  }

  broadcastEvent(event) {
    this.onGameEvent(event);
    if (this.role === 'host') {
      this.publishJson(this.topicBroadcast(), { type: 'game_event', event });
    }
  }

  broadcastLeaderboardSync(records) {
    if (this.role !== 'host' || !Array.isArray(records)) return;
    this.publishJson(this.topicBroadcast(), { type: 'leaderboard_sync', records });
  }

  broadcastSmokeEvent(payload) {
    this.onSmokeEvent(payload);
    if (this.role === 'host') {
      this.publishJson(this.topicBroadcast(), { type: 'smoke_event', payload });
    }
  }

  sendSmokeEvent(payload) {
    if (this.mySeat < 0) return;
    if (this.role === 'host') {
      this.broadcastSmokeEvent({ ...payload, seat: this.mySeat });
    } else if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'smoke_event',
        from: this.clientId,
        payload,
      });
    }
  }

  broadcastDrinkEvent(payload) {
    this.onDrinkEvent(payload);
    if (this.role === 'host') {
      this.publishJson(this.topicBroadcast(), { type: 'drink_event', payload });
    }
  }

  sendDrinkEvent(payload) {
    if (this.mySeat < 0) return;
    if (this.role === 'host') {
      this.broadcastDrinkEvent({ ...payload, seat: this.mySeat });
    } else if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'drink_event',
        from: this.clientId,
        payload,
      });
    }
  }

  broadcastSlipperThrow(payload) {
    this.onSlipperThrow(payload);
    if (this.role === 'host') {
      this.publishJson(this.topicBroadcast(), { type: 'slipper_throw', payload });
    }
  }

  sendSlipperThrow(reaction) {
    if (this.role === 'host') {
      this.broadcastSlipperThrow({ fromSeat: this.mySeat >= 0 ? this.mySeat : 0, reaction });
    } else if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'slipper_throw',
        from: this.clientId,
        reaction,
      });
    }
  }

  broadcastBanter(payload) {
    this.onBanter(payload);
    if (this.role === 'host') {
      this.publishJson(this.topicBroadcast(), { type: 'banter', payload });
    }
  }

  sendBanter(text, kind = 'praise') {
    const clean = String(text || '').trim().slice(0, 70);
    if (!clean) return;
    if (this.role === 'host') {
      this.broadcastBanter({
        seat: this.mySeat,
        isSpectator: this.mySeat < 0,
        name: this.myName,
        text: clean,
        kind,
      });
    } else if (this.role === 'guest') {
      this.onBanter({
        seat: this.mySeat,
        isSpectator: this.mySeat < 0,
        name: this.myName,
        text: clean,
        kind,
        _localEcho: true,
      });
      this.publishJson(this.topicToHost(), {
        type: 'banter',
        from: this.clientId,
        payload: { text: clean, kind },
      });
    }
  }

  broadcastChat(payload) {
    this.onChat(payload);
    if (this.role === 'host') {
      this.publishJson(this.topicBroadcast(), { type: 'chat', payload });
    }
  }

  sendChat(text) {
    const clean = String(text || '').trim().slice(0, 80);
    if (!clean) return;
    if (this.role === 'host') {
      this.broadcastChat({
        seat: this.mySeat,
        name: this.mySeat < 0 ? `👀 ${this.myName}` : this.myName,
        text: clean,
        system: false,
      });
    } else if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'chat',
        from: this.clientId,
        text: clean,
      });
    }
  }

  sendActionToHost(payload) {
    if (this.role === 'guest' && this.mySeat >= 0) {
      this.publishJson(this.topicToHost(), {
        type: 'action',
        from: this.clientId,
        payload,
      });
    }
  }

  async joinRoom(roomCodeInput, playerName, avatar = null, options = {}) {
    const mqttLib = await this.ensureMqttLoaded();
    if (!mqttLib) {
      const msg = 'Няма връзка с интернет. Провери мрежата си.';
      this.onError(msg);
      throw new Error(msg);
    }

    const cleanCode = String(roomCodeInput || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(-4);
    if (cleanCode.length < 4) {
      const msg = 'Въведи валиден 4-символен код на стаята.';
      this.onError(msg);
      throw new Error(msg);
    }

    this.destroy();
    this.role = 'guest';
    this.roomCode = cleanCode;
    this.myName = (playerName || 'Играч').trim().slice(0, 18);
    this.myAvatar = avatar || { ...DEFAULT_USER_AVATAR };

    const broker = brokerForRoomCode(cleanCode);
    this.onStatus(`Свързване към стая ${cleanCode}...`);

    let client;
    try {
      client = await this.connectBroker(mqttLib, broker.url, 7000);
    } catch {
      this.destroy();
      const msg = 'Неуспешно свързване с онлайн сървъра. Провери интернет връзката.';
      this.onError(msg);
      throw new Error(msg);
    }

    this.client = client;
    this.attachUnifiedClientHandlers();

    return new Promise((resolve, reject) => {
      let settled = false;
      const sendJoin = () => {
        this.publishJson(this.topicToHost(), {
          type: 'join',
          from: this.clientId,
          playerToken: this.playerToken,
          name: this.myName,
          avatar: this.myAvatar,
          asSpectator: Boolean(options.asSpectator),
          onlineRecords: this.getLocalOnlineRecords(),
        });
      };

      const retryJoin = setTimeout(() => {
        if (!settled && this.client && this.client.connected) {
          sendJoin();
        }
      }, 2500);

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          clearTimeout(retryJoin);
          this._guestJoinSettler = null;
          this.destroy();
          const msg = `Стая ${cleanCode} не отговаря. Провери кода или дали домакинът е в стаята.`;
          this.onError(msg);
          reject(new Error(msg));
        }
      }, 10000);

      this._guestJoinSettler = {
        resolve: () => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          clearTimeout(retryJoin);
          this._guestJoinSettler = null;
          this.onStatus(
            this.mySeat === -1
              ? `Свързан като зрител в стая ${cleanCode}!`
              : `Свързан в стая ${cleanCode}!`
          );
          this.onLobbyUpdate(this.lobby, this.mySeat);
          this.startGuestTimers();
          resolve({ seat: this.mySeat, isSpectator: this.mySeat === -1, roomCode: cleanCode });
        },
        reject: (reason) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          clearTimeout(retryJoin);
          this._guestJoinSettler = null;
          this.destroy();
          this.onError(reason);
          reject(new Error(reason));
        },
      };

      this.client.subscribe(
        [this.topicBroadcast(), this.topicPrivate(this.clientId)],
        { qos: 0 },
        () => {
          sendJoin();
        }
      );
    });
  }
}
