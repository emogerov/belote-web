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

function brokerForRoomCode(code) {
  const first = String(code || '').toUpperCase()[0];
  return BROKERS.find((b) => b.code === first) || BROKERS[0];
}

function findNextHumanSeat(lobby, afterSeat, excludePeerId = null) {
  if (!lobby?.seats) return null;
  for (let offset = 1; offset <= 3; offset++) {
    const idx = (afterSeat + offset) % 4;
    const s = lobby.seats[idx];
    if (s && !s.isBot && s.peerId && s.peerId !== excludePeerId) {
      return s;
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
 * - Lobby Ready voting per player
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
    this.role = 'offline'; // 'offline' | 'host' | 'guest'
    this.roomCode = null;
    this.myName = 'Играч';
    this.myAvatar = { ...DEFAULT_USER_AVATAR };
    this.mySeat = 0;

    // Room & heartbeat state
    this.lobby = null;
    this.lastEngine = null;
    this.guestHeartbeats = new Map(); // guestId -> lastSeenTs
    this.heartbeatTimer = null;
    this.hostPingTimer = null;
    this.lastHostSeen = 0;
    this._guestJoinSettler = null;

    // Mobile visibility resume helper
    this.handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (this.client && !this.client.connected && this.role !== 'offline') {
          try {
            this.client.reconnect();
          } catch {}
        }
      }
    };
    // Cleanly release seat / hand over Host when closing PC tab or leaving page!
    this.handlePageUnload = () => {
      if (this.role !== 'offline') {
        this.destroy();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', this.handlePageUnload);
      window.addEventListener('beforeunload', this.handlePageUnload);
    }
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
        // Gracefully free our seat & promote the next human in seat order to Host!
        const oldSeat = this.mySeat;
        const oldName = this.myName;
        const leavingSeatObj = this.lobby.seats[oldSeat];
        if (leavingSeatObj) {
          leavingSeatObj.isBot = true;
          leavingSeatObj.isHost = false;
          leavingSeatObj.peerId = null;
          leavingSeatObj.ready = false;
          leavingSeatObj.name = DEFAULT_BOT_NAMES[oldSeat];
          leavingSeatObj.avatar = DEFAULT_BOT_AVATARS[oldSeat];
        }

        const nextHost = findNextHumanSeat(this.lobby, oldSeat, this.clientId);
        if (nextHost) {
          nextHost.isHost = true;
          let engineState = null;
          if (this.lastEngine?.state && this.lobby.started) {
            try {
              engineState = JSON.parse(JSON.stringify(this.lastEngine.state));
              if (engineState.seats?.[oldSeat]) {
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
            newHostId: nextHost.peerId,
            newHostSeat: nextHost.seat,
            oldHostSeat: oldSeat,
            oldHostName: oldName,
            lobby: this.lobby,
            engineState,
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
    this.role = 'offline';
    this.roomCode = null;
    this.lobby = null;
    this.lastEngine = null;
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

    // Monitor guest heartbeats (45s silence -> replace with bot)
    this.heartbeatTimer = setInterval(() => {
      if (this.role !== 'host' || !this.lobby) return;
      const now = Date.now();
      for (const seatObj of this.lobby.seats) {
        if (!seatObj.isBot && seatObj.peerId && seatObj.peerId !== this.clientId) {
          const lastSeen = this.guestHeartbeats.get(seatObj.peerId) || now;
          if (now - lastSeen > 45000) {
            this.removeGuestById(seatObj.peerId);
          }
        }
      }
    }, 10000);

    // Periodic host heartbeat so guests can detect abrupt crashes and auto-promote!
    this.hostPingTimer = setInterval(() => {
      if (this.role === 'host' && this.lobby) {
        this.publishJson(this.topicBroadcast(), { type: 'host_ping', ts: Date.now() });
      }
    }, 6000);
  }

  startGuestTimers() {
    this.clearTimers();
    this.lastHostSeen = Date.now();

    // Periodic ping to host + silent host crash failover detection (18s)
    this.heartbeatTimer = setInterval(() => {
      if (this.role !== 'guest') return;
      this.publishJson(this.topicToHost(), { type: 'ping', from: this.clientId });

      if (this.lobby && Date.now() - this.lastHostSeen > 18000) {
        const oldHost = this.lobby.seats.find((s) => s.isHost);
        const oldSeat = oldHost ? oldHost.seat : 0;
        const nextHost = findNextHumanSeat(this.lobby, oldSeat, oldHost?.peerId || null);
        if (nextHost && nextHost.peerId === this.clientId) {
          const oldName = oldHost?.name || 'Домакин';
          if (oldHost) {
            oldHost.isBot = true;
            oldHost.isHost = false;
            oldHost.peerId = null;
            oldHost.ready = false;
            oldHost.name = DEFAULT_BOT_NAMES[oldSeat];
            oldHost.avatar = DEFAULT_BOT_AVATARS[oldSeat];
          }
          nextHost.isHost = true;
          this.promoteSelfToHost(this.lobby, this.mySeat, null, oldSeat, oldName);
        }
      }
    }, 6000);
  }

  promoteSelfToHost(lobby, seat, engineState = null, oldHostSeat = 0, oldHostName = 'Домакин') {
    if (!this.client || !this.roomCode) return;
    this.role = 'host';
    this.mySeat = seat;
    this.lobby = lobby;
    this._guestJoinSettler = null;

    // Seed heartbeats for all remaining human guests so nobody gets immediately kicked
    const now = Date.now();
    this.guestHeartbeats.clear();
    for (const s of this.lobby.seats) {
      if (!s.isBot && s.peerId && s.peerId !== this.clientId) {
        this.guestHeartbeats.set(s.peerId, now);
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
      seats: [
        { seat: 0, name: this.myName, isBot: false, isHost: true, ready: false, peerId: this.clientId, avatar: this.myAvatar },
        { seat: 1, name: DEFAULT_BOT_NAMES[1], isBot: true, isHost: false, ready: false, peerId: null, avatar: DEFAULT_BOT_AVATARS[1] },
        { seat: 2, name: DEFAULT_BOT_NAMES[2], isBot: true, isHost: false, ready: false, peerId: null, avatar: DEFAULT_BOT_AVATARS[2] },
        { seat: 3, name: DEFAULT_BOT_NAMES[3], isBot: true, isHost: false, ready: false, peerId: null, avatar: DEFAULT_BOT_AVATARS[3] },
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
    if (!seatObj) return;
    const leftName = seatObj.name;
    const botName = DEFAULT_BOT_NAMES[seatObj.seat];
    seatObj.isBot = true;
    seatObj.isHost = false;
    seatObj.peerId = null;
    seatObj.ready = false;
    seatObj.name = botName;
    seatObj.avatar = DEFAULT_BOT_AVATARS[seatObj.seat];
    this.broadcastLobby();
    this.onGuestDisconnected(seatObj.seat, leftName, botName);
  }

  handleGuestMessage(msg) {
    if (!this.lobby) return;
    const guestId = msg.from;
    if (!guestId || guestId === this.clientId) return;

    this.guestHeartbeats.set(guestId, Date.now());

    if (msg.type === 'ping') {
      return;
    }

    if (msg.type === 'leave') {
      this.removeGuestById(guestId);
      return;
    }

    if (msg.type === 'join') {
      // Allow same client to resync cleanly if reconnected!
      const alreadySeated = this.lobby.seats.find((s) => s.peerId === guestId);
      if (alreadySeated) {
        this.publishJson(this.topicPrivate(guestId), {
          type: 'joined',
          seat: alreadySeated.seat,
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

      if (this.lobby.started) {
        this.publishJson(this.topicPrivate(guestId), {
          type: 'rejected',
          reason: 'Играта в тази стая вече е започнала.',
        });
        return;
      }

      const freeSeat = this.lobby.seats.find((s) => s.isBot);
      if (!freeSeat) {
        this.publishJson(this.topicPrivate(guestId), {
          type: 'rejected',
          reason: 'Стаята е пълна (4/4 играчи).',
        });
        return;
      }

      const guestName = (msg.name || 'Гост').trim().slice(0, 18);
      freeSeat.isBot = false;
      freeSeat.isHost = false;
      freeSeat.ready = false;
      freeSeat.peerId = guestId;
      freeSeat.name = guestName;
      freeSeat.avatar = msg.avatar || { ...DEFAULT_USER_AVATAR };

      this.publishJson(this.topicPrivate(guestId), {
        type: 'joined',
        seat: freeSeat.seat,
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

    const senderSeatObj = this.lobby.seats.find((s) => s.peerId === guestId);
    if (!senderSeatObj) return;

    if (msg.type === 'switch_seat' && !this.lobby.started) {
      this.switchSeat(senderSeatObj.seat, msg.targetSeat);
      return;
    }

    if (msg.type === 'lobby_ready' && !this.lobby.started) {
      senderSeatObj.ready = Boolean(msg.ready);
      this.broadcastLobby();
      return;
    }

    if (msg.type === 'return_to_lobby') {
      this.executeReturnToLobby(senderSeatObj.name);
      return;
    }

    if (msg.type === 'chat') {
      this.broadcastChat({
        seat: senderSeatObj.seat,
        name: senderSeatObj.name,
        text: String(msg.text || '').slice(0, 80),
        system: false,
      });
      return;
    }

    if (msg.type === 'action') {
      this.onActionFromGuest(senderSeatObj.seat, msg.payload);
      return;
    }

    if (msg.type === 'leaderboard_sync' && Array.isArray(msg.records)) {
      this.onLeaderboardSync(msg.records);
      this.broadcastLeaderboardSync(this.getLocalOnlineRecords());
      return;
    }

    if (msg.type === 'drink_event' && msg.payload) {
      this.broadcastDrinkEvent({
        ...msg.payload,
        seat: senderSeatObj.seat,
      });
      return;
    }

    if (msg.type === 'smoke_event' && msg.payload) {
      this.broadcastSmokeEvent({
        ...msg.payload,
        seat: senderSeatObj.seat,
      });
      return;
    }

    if (msg.type === 'banter' && msg.payload) {
      const validKinds = ['shout', 'praise', 'roast'];
      this.broadcastBanter({
        seat: senderSeatObj.seat,
        name: senderSeatObj.name,
        text: String(msg.payload.text || '').slice(0, 70),
        kind: validKinds.includes(msg.payload.kind) ? msg.payload.kind : 'praise',
      });
      return;
    }

    if (msg.type === 'slipper_throw') {
      this.broadcastSlipperThrow({
        fromSeat: senderSeatObj.seat,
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
          msg.oldHostName
        );
      } else {
        const newHostObj = msg.lobby?.seats?.[msg.newHostSeat];
        this.onLobbyUpdate(this.lobby, this.mySeat);
        if (newHostObj) {
          this.onStatus(`👑 ${newHostObj.name} стана новият домакин на стаята.`);
        }
      }
      return;
    }

    if (msg.type === 'return_to_lobby') {
      this.lobby = msg.lobby;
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
      this.mySeat = msg.seat;
      this.lobby = msg.lobby;
      this._guestJoinSettler?.resolve();
    } else if (msg.type === 'seat_assigned') {
      this.mySeat = msg.seat;
    } else if (msg.type === 'lobby') {
      this.lobby = msg.lobby;
      const mine = this.lobby?.seats?.find((s) => s.peerId === this.clientId);
      if (mine) this.mySeat = mine.seat;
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

  setLobbyReady(isReady) {
    if (!this.lobby || this.lobby.started) return;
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
    if (!this.lobby || this.lobby.started) return;
    const me = this.lobby.seats[this.mySeat];
    this.setLobbyReady(!me?.ready);
  }

  requestReturnToLobby() {
    if (this.role === 'host') {
      this.executeReturnToLobby(this.myName);
    } else if (this.role === 'guest') {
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
      dst.avatar = src.avatar;

      src.name = DEFAULT_BOT_NAMES[fromSeat];
      src.isBot = true;
      src.isHost = false;
      src.ready = false;
      src.peerId = null;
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
        avatar: dst.avatar,
      };

      dst.name = src.name;
      dst.isHost = src.isHost;
      dst.peerId = src.peerId;
      dst.avatar = src.avatar;
      dst.ready = false;

      src.name = prevDst.name;
      src.isHost = prevDst.isHost;
      src.peerId = prevDst.peerId;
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
    this.onGameView(engine.getPlayerView(this.mySeat));
    for (const seatObj of this.lobby.seats) {
      if (!seatObj.isBot && seatObj.peerId && seatObj.peerId !== this.clientId) {
        this.publishJson(this.topicPrivate(seatObj.peerId), {
          type: 'game_view',
          view: engine.getPlayerView(seatObj.seat),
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
      this.broadcastSlipperThrow({ fromSeat: this.mySeat, reaction });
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
        name: this.myName,
        text: clean,
        kind,
      });
    } else if (this.role === 'guest') {
      // Show immediately on sender's screen too (no waiting for MQTT round-trip on mobile!)
      this.onBanter({
        seat: this.mySeat,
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
        name: this.myName,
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
    if (this.role === 'guest') {
      this.publishJson(this.topicToHost(), {
        type: 'action',
        from: this.clientId,
        payload,
      });
    }
  }

  async joinRoom(roomCodeInput, playerName, avatar = null) {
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
          name: this.myName,
          avatar: this.myAvatar,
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
          this.onStatus(`Свързан в стая ${cleanCode}!`);
          this.onLobbyUpdate(this.lobby, this.mySeat);
          this.startGuestTimers();
          resolve({ seat: this.mySeat, roomCode: cleanCode });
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
