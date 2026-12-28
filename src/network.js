import { DEFAULT_BOT_NAMES, DEFAULT_BOT_AVATARS, DEFAULT_USER_AVATAR } from './constants.js';

const PEER_PREFIX = 'bgbelote-v1-';

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * WebRTC Peer-to-Peer Multiplayer Manager via PeerJS.
 * Works 100% statically on GitHub Pages with zero custom backend!
 * Host runs the authoritative BeloteEngine and sends sanitized views to each guest.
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
    this.onLeaderboardSync = callbacks.onLeaderboardSync || (() => {});
    this.getLocalOnlineRecords = callbacks.getLocalOnlineRecords || (() => []);
    this.onDrinkEvent = callbacks.onDrinkEvent || (() => {});
    this.onBanter = callbacks.onBanter || (() => {});
    this.onSlipperThrow = callbacks.onSlipperThrow || (() => {});

    this.peer = null;
    this.role = 'offline'; // 'offline' | 'host' | 'guest'
    this.roomCode = null;
    this.myName = 'Играч';
    this.mySeat = 0;

    // Host state
    this.connections = new Map(); // peerId -> DataConnection
    this.lobby = null;

    // Guest state
    this.hostConn = null;
  }

  isPeerAvailable() {
    return typeof window !== 'undefined' && typeof window.Peer === 'function';
  }

  getInviteUrl() {
    if (!this.roomCode) return '';
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.roomCode);
    return url.toString();
  }

  destroy() {
    for (const conn of this.connections.values()) {
      try { conn.close(); } catch {}
    }
    this.connections.clear();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    this.role = 'offline';
    this.roomCode = null;
    this.lobby = null;
  }

  createRoom(playerName, options = {}) {
    return new Promise((resolve, reject) => {
      if (!this.isPeerAvailable()) {
        const msg = 'PeerJS не е зареден (провери интернет връзката). Можеш да играеш офлайн!';
        this.onError(msg);
        reject(new Error(msg));
        return;
      }

      this.destroy();
      this.role = 'host';
      this.myName = (playerName || 'Домакин').trim().slice(0, 18);
      this.myAvatar = options.avatar || { ...DEFAULT_USER_AVATAR };
      this.mySeat = 0;
      this.roomCode = generateRoomCode();
      const peerId = `${PEER_PREFIX}${this.roomCode}`;

      this.lobby = {
        roomCode: this.roomCode,
        botDifficulty: options.botDifficulty || 'realistic',
        noEndOnValat: options.noEndOnValat !== false,
        started: false,
        seats: [
          { seat: 0, name: this.myName, isBot: false, isHost: true, peerId: 'HOST', avatar: this.myAvatar },
          { seat: 1, name: DEFAULT_BOT_NAMES[1], isBot: true, isHost: false, peerId: null, avatar: DEFAULT_BOT_AVATARS[1] },
          { seat: 2, name: DEFAULT_BOT_NAMES[2], isBot: true, isHost: false, peerId: null, avatar: DEFAULT_BOT_AVATARS[2] },
          { seat: 3, name: DEFAULT_BOT_NAMES[3], isBot: true, isHost: false, peerId: null, avatar: DEFAULT_BOT_AVATARS[3] },
        ],
      };

      this.onStatus('Свързване със сървъра за онлайн стая...');
      const peer = new window.Peer(peerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;

      const timeout = setTimeout(() => {
        if (!peer.open) {
          this.destroy();
          const msg = 'Неуспешно свързване със сървъра. Опитай пак или играй офлайн.';
          this.onError(msg);
          reject(new Error(msg));
        }
      }, 12000);

      peer.on('open', () => {
        clearTimeout(timeout);
        this.onStatus(`Стая ${this.roomCode} е готова! Изпрати линка на приятели.`);
        this.broadcastLobby();
        resolve({ roomCode: this.roomCode, inviteUrl: this.getInviteUrl() });
      });

      peer.on('connection', (conn) => {
        this.handleIncomingGuest(conn);
      });

      peer.on('error', (err) => {
        clearTimeout(timeout);
        const msg =
          err.type === 'unavailable-id'
            ? 'Кодът на стаята е зает — опитай пак.'
            : `Мрежова грешка (${err.type || 'peer'}).`;
        this.onError(msg);
        if (!peer.open) reject(err);
      });
    });
  }

  handleIncomingGuest(conn) {
    conn.on('open', () => {
      this.connections.set(conn.peer, conn);
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      this.handleGuestMessage(conn, msg);
    });

    conn.on('close', () => {
      this.connections.delete(conn.peer);
      if (!this.lobby) return;
      const seatObj = this.lobby.seats.find((s) => s.peerId === conn.peer);
      if (seatObj) {
        const leftName = seatObj.name;
        const botName = DEFAULT_BOT_NAMES[seatObj.seat];
        seatObj.isBot = true;
        seatObj.peerId = null;
        seatObj.name = DEFAULT_BOT_NAMES[seatObj.seat];
        this.broadcastLobby();
        this.onGuestDisconnected(seatObj.seat, leftName, botName);
      }
    });
  }

  handleGuestMessage(conn, msg) {
    if (!this.lobby) return;

    if (msg.type === 'join') {
      if (this.lobby.started) {
        conn.send({ type: 'rejected', reason: 'Играта в тази стая вече е започнала.' });
        return;
      }
      const freeSeat = this.lobby.seats.find((s) => s.isBot);
      if (!freeSeat) {
        conn.send({ type: 'rejected', reason: 'Стаята е пълна (4/4 играчи).' });
        return;
      }

      const guestName = (msg.name || 'Гост').trim().slice(0, 18);
      freeSeat.isBot = false;
      freeSeat.peerId = conn.peer;
      freeSeat.name = guestName;
      freeSeat.avatar = msg.avatar || { ...DEFAULT_USER_AVATAR };

      conn.send({
        type: 'joined',
        seat: freeSeat.seat,
        lobby: this.lobby,
      });
      // Sync online leaderboard records with newly joined guest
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

    const senderSeatObj = this.lobby.seats.find((s) => s.peerId === conn.peer);
    if (!senderSeatObj) return;

    if (msg.type === 'switch_seat' && !this.lobby.started) {
      this.switchSeat(senderSeatObj.seat, msg.targetSeat);
      return;
    }

    if (msg.type === 'chat') {
      const payload = {
        seat: senderSeatObj.seat,
        name: senderSeatObj.name,
        text: String(msg.text || '').slice(0, 80),
        system: false,
      };
      this.broadcastChat(payload);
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
      const payload = {
        ...msg.payload,
        seat: senderSeatObj.seat,
      };
      this.broadcastDrinkEvent(payload);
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

  switchSeat(fromSeat, targetSeat) {
    if (this.role === 'guest') {
      if (this.hostConn && this.hostConn.open) {
        this.hostConn.send({ type: 'switch_seat', targetSeat });
      }
      return;
    }
    if (this.role !== 'host' || !this.lobby || this.lobby.started) return;
    if (targetSeat < 0 || targetSeat > 3 || fromSeat === targetSeat) return;

    const src = this.lobby.seats[fromSeat];
    const dst = this.lobby.seats[targetSeat];
    if (!dst.isBot) return; // Can only move into a bot/empty seat

    dst.name = src.name;
    dst.isBot = false;
    dst.isHost = src.isHost;
    dst.peerId = src.peerId;
    dst.avatar = src.avatar;

    src.name = DEFAULT_BOT_NAMES[fromSeat];
    src.isBot = true;
    src.isHost = false;
    src.peerId = null;
    src.avatar = DEFAULT_BOT_AVATARS[fromSeat];

    if (dst.isHost) {
      this.mySeat = targetSeat;
    }

    // Notify moved guest of their new seat
    if (dst.peerId && dst.peerId !== 'HOST') {
      const conn = this.connections.get(dst.peerId);
      if (conn && conn.open) {
        conn.send({ type: 'seat_assigned', seat: targetSeat });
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
    for (const conn of this.connections.values()) {
      if (conn.open) {
        conn.send({ type: 'lobby', lobby: this.lobby });
      }
    }
  }

  broadcastGameState(engine) {
    if (this.role !== 'host' || !this.lobby) return;
    // Host gets its own sanitized view
    this.onGameView(engine.getPlayerView(this.mySeat));
    // Each connected guest receives ONLY their own sanitized view!
    for (const seatObj of this.lobby.seats) {
      if (!seatObj.isBot && seatObj.peerId && seatObj.peerId !== 'HOST') {
        const conn = this.connections.get(seatObj.peerId);
        if (conn && conn.open) {
          conn.send({
            type: 'game_view',
            view: engine.getPlayerView(seatObj.seat),
          });
        }
      }
    }
  }

  broadcastEvent(event) {
    this.onGameEvent(event);
    if (this.role === 'host') {
      for (const conn of this.connections.values()) {
        if (conn.open) {
          conn.send({ type: 'game_event', event });
        }
      }
    }
  }

  broadcastLeaderboardSync(records) {
    if (this.role !== 'host' || !Array.isArray(records)) return;
    for (const conn of this.connections.values()) {
      if (conn.open) {
        conn.send({ type: 'leaderboard_sync', records });
      }
    }
  }

  broadcastDrinkEvent(payload) {
    this.onDrinkEvent(payload);
    if (this.role === 'host') {
      for (const conn of this.connections.values()) {
        if (conn.open) {
          conn.send({ type: 'drink_event', payload });
        }
      }
    }
  }

  sendDrinkEvent(payload) {
    if (this.role === 'host') {
      this.broadcastDrinkEvent({ ...payload, seat: this.mySeat });
    } else if (this.role === 'guest' && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'drink_event', payload });
    }
  }

  broadcastSlipperThrow(payload) {
    this.onSlipperThrow(payload);
    if (this.role === 'host') {
      for (const conn of this.connections.values()) {
        if (conn.open) {
          conn.send({ type: 'slipper_throw', payload });
        }
      }
    }
  }

  sendSlipperThrow(reaction) {
    if (this.role === 'host') {
      this.broadcastSlipperThrow({ fromSeat: this.mySeat, reaction });
    } else if (this.role === 'guest' && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'slipper_throw', reaction });
    }
  }

  broadcastBanter(payload) {
    this.onBanter(payload);
    if (this.role === 'host') {
      for (const conn of this.connections.values()) {
        if (conn.open) {
          conn.send({ type: 'banter', payload });
        }
      }
    }
  }

  sendBanter(text, kind = 'praise') {
    const clean = String(text || '').trim().slice(0, 60);
    if (!clean) return;
    if (this.role === 'host') {
      this.broadcastBanter({
        seat: this.mySeat,
        name: this.myName,
        text: clean,
        kind,
      });
    } else if (this.role === 'guest' && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'banter', payload: { text: clean, kind } });
    }
  }

  broadcastChat(payload) {
    this.onChat(payload);
    if (this.role === 'host') {
      for (const conn of this.connections.values()) {
        if (conn.open) {
          conn.send({ type: 'chat', payload });
        }
      }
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
    } else if (this.role === 'guest' && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'chat', text: clean });
    }
  }

  sendActionToHost(payload) {
    if (this.role === 'guest' && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'action', payload });
    }
  }

  joinRoom(roomCodeInput, playerName, avatar = null) {
    return new Promise((resolve, reject) => {
      if (!this.isPeerAvailable()) {
        const msg = 'PeerJS не е зареден (провери интернет връзката).';
        this.onError(msg);
        reject(new Error(msg));
        return;
      }

      const cleanCode = String(roomCodeInput || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(-4);
      if (cleanCode.length < 4) {
        const msg = 'Въведи валиден 4-символен код на стаята.';
        this.onError(msg);
        reject(new Error(msg));
        return;
      }

      this.destroy();
      this.role = 'guest';
      this.roomCode = cleanCode;
      this.myName = (playerName || 'Играч').trim().slice(0, 18);
      this.myAvatar = avatar || { ...DEFAULT_USER_AVATAR };

      this.onStatus(`Свързване към стая ${cleanCode}...`);
      const peer = new window.Peer(undefined, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.destroy();
          const msg = `Стая ${cleanCode} не отговаря. Провери кода или дали домакинът е отворил стаята.`;
          this.onError(msg);
          reject(new Error(msg));
        }
      }, 12000);

      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          conn.send({
            type: 'join',
            name: this.myName,
            avatar: this.myAvatar,
            onlineRecords: this.getLocalOnlineRecords(),
          });
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'rejected') {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              this.destroy();
              this.onError(msg.reason || 'Достъпът отказан.');
              reject(new Error(msg.reason));
            }
          } else if (msg.type === 'joined') {
            this.mySeat = msg.seat;
            this.lobby = msg.lobby;
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              this.onStatus(`Свързан в стая ${cleanCode}!`);
              this.onLobbyUpdate(this.lobby, this.mySeat);
              resolve({ seat: this.mySeat, roomCode: cleanCode });
            }
          } else if (msg.type === 'seat_assigned') {
            this.mySeat = msg.seat;
          } else if (msg.type === 'lobby') {
            this.lobby = msg.lobby;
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
          } else if (msg.type === 'banter' && msg.payload) {
            this.onBanter(msg.payload);
          } else if (msg.type === 'slipper_throw' && msg.payload) {
            this.onSlipperThrow(msg.payload);
          }
        });

        conn.on('close', () => {
          this.onError('Връзката с домакина беше прекъсната.');
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            const msg = `Неуспешно свързване към стая ${cleanCode}.`;
            this.onError(msg);
            reject(new Error(msg));
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          const msg =
            err.type === 'peer-unavailable'
              ? `Стая ${cleanCode} не беше намерена.`
              : `Мрежова грешка (${err.type || 'peer'}).`;
          this.onError(msg);
          reject(err);
        }
      });
    });
  }
}
