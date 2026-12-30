import test from 'node:test';
import assert from 'node:assert/strict';
import { MultiplayerManager } from '../src/network.js';

/**
 * In-memory MQTT pub/sub broker mock to verify full Host <-> Guest room lifecycle.
 */
function createMockMqtt() {
  const subs = new Map(); // client -> Set<topic>
  const clients = new Set();

  return {
    connect(_url, opts) {
      const listeners = new Map();
      const emit = (ev, ...args) => {
        for (const fn of [...(listeners.get(ev) || [])]) fn(...args);
      };
      const client = {
        clientId: opts.clientId,
        connected: false,
        on(ev, fn) {
          if (!listeners.has(ev)) listeners.set(ev, new Set());
          listeners.get(ev).add(fn);
        },
        once(ev, fn) {
          const wrap = (...args) => {
            listeners.get(ev)?.delete(wrap);
            fn(...args);
          };
          this.on(ev, wrap);
        },
        subscribe(topics, _opts, cb) {
          const list = Array.isArray(topics) ? topics : [topics];
          if (!subs.has(client)) subs.set(client, new Set());
          for (const t of list) subs.get(client).add(t);
          if (cb) cb(null);
        },
        publish(topic, payload) {
          const buf = Buffer.from(payload);
          queueMicrotask(() => {
            for (const c of clients) {
              if (c.connected && subs.get(c)?.has(topic)) {
                c._emit('message', topic, buf);
              }
            }
          });
        },
        end() {
          client.connected = false;
          clients.delete(client);
          subs.delete(client);
        },
        reconnect() {},
        _emit: emit,
      };
      clients.add(client);
      queueMicrotask(() => {
        client.connected = true;
        emit('connect');
      });
      return client;
    },
  };
}

test('Multiplayer (MQTT): Host creates room, Guest joins, switches seat, and exchanges actions/slippers', async () => {
  globalThis.window = {
    mqtt: createMockMqtt(),
    location: { href: 'https://emogerov.github.io/belote-web/' },
  };

  let receivedAction = null;
  let guestReceivedSlipper = null;
  let guestLobby = null;

  const host = new MultiplayerManager({
    onActionFromGuest: (seat, payload) => {
      receivedAction = { seat, payload };
    },
  });
  const guest = new MultiplayerManager({
    onLobbyUpdate: (lobby) => {
      guestLobby = lobby;
    },
    onSlipperThrow: (payload) => {
      guestReceivedSlipper = payload;
    },
  });

  const { roomCode, inviteUrl } = await host.createRoom('Емо');
  assert.equal(roomCode.length, 4);
  assert.ok(inviteUrl.includes(`?room=${roomCode}`));

  const joined = await guest.joinRoom(roomCode, 'Иван');
  assert.equal(joined.roomCode, roomCode);
  assert.equal(joined.seat, 1);

  // Guest switches seat to become Host's partner (seat 2)
  guest.switchSeat(1, 2);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(guestLobby.seats[2].name, 'Иван');
  assert.equal(guest.mySeat, 2);

  // Guest sends a bid action to Host
  guest.sendActionToHost({ type: 'bid', action: 'hearts' });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(receivedAction, { seat: 2, payload: { type: 'bid', action: 'hearts' } });

  // Host throws a slipper -> Guest receives it
  host.sendSlipperThrow('Еййй!');
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(guestReceivedSlipper, { fromSeat: 0, reaction: 'Еййй!' });

  guest.destroy();
  host.destroy();
  delete globalThis.window;
});

test('Multiplayer (MQTT): Lobby Ready voting, Host Migration on leave, and Return to Same Room Lobby', async () => {
  globalThis.window = {
    mqtt: createMockMqtt(),
    location: { href: 'https://emogerov.github.io/belote-web/' },
  };

  let phonePromoted = false;
  let phoneLobby = null;
  let friendLobby = null;
  let phoneReturnEvent = null;
  let friendReturnEvent = null;

  const pcHost = new MultiplayerManager({});
  const phoneGuest = new MultiplayerManager({
    onLobbyUpdate: (lobby) => {
      phoneLobby = lobby;
    },
    onHostPromoted: ({ lobby }) => {
      phonePromoted = true;
      phoneLobby = lobby;
    },
    onReturnToLobby: (info) => {
      phoneReturnEvent = info;
    },
  });
  const friendGuest = new MultiplayerManager({
    onLobbyUpdate: (lobby) => {
      friendLobby = lobby;
    },
    onReturnToLobby: (info) => {
      friendReturnEvent = info;
    },
  });

  // 1) PC creates room, Phone (seat 1) & Friend (seat 2) join
  const { roomCode } = await pcHost.createRoom('Емо-PC');
  await phoneGuest.joinRoom(roomCode, 'Емо-Телефон');
  await friendGuest.joinRoom(roomCode, 'Добрин');
  await new Promise((r) => setTimeout(r, 30));

  // 2) Lobby Ready toggle works & survives seat switch
  phoneGuest.toggleLobbyReady();
  friendGuest.toggleLobbyReady();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(pcHost.lobby.seats[1].ready, true);
  assert.equal(pcHost.lobby.seats[2].ready, true);

  friendGuest.switchSeat(2, 3);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(pcHost.lobby.seats[3].name, 'Добрин');
  assert.equal(pcHost.lobby.seats[3].ready, true);
  assert.equal(pcHost.lobby.seats[2].isBot, true);

  // 3) PC leaves the room -> PC profile is removed from seat 0 & Phone (seat 1) becomes Host!
  pcHost.destroy();
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(phonePromoted, true, 'Phone should be promoted to Host');
  assert.equal(phoneGuest.role, 'host');
  assert.equal(phoneLobby.seats[0].isBot, true, 'Old PC seat 0 should now be free');
  assert.equal(phoneLobby.seats[1].isHost, true, 'Phone seat 1 should now hold Host crown');
  assert.equal(friendLobby.seats[1].isHost, true, 'Friend should see Phone as new Host');

  // 4) New Host (Phone) can move into old PC seat 0, and Friend can switch seats via new Host!
  phoneGuest.switchSeat(1, 0);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(phoneGuest.mySeat, 0);
  assert.equal(friendLobby.seats[0].name, 'Емо-Телефон');

  // 5) Start match, then return everyone to the SAME room lobby to swap teams!
  phoneGuest.lobby.started = true;
  phoneGuest.broadcastLobby();
  await new Promise((r) => setTimeout(r, 20));

  friendGuest.requestReturnToLobby();
  await new Promise((r) => setTimeout(r, 40));

  assert.ok(phoneReturnEvent, 'New Host should return to lobby');
  assert.ok(friendReturnEvent, 'Friend should return to lobby');
  assert.equal(phoneReturnEvent.lobby.roomCode, roomCode);
  assert.equal(friendReturnEvent.lobby.roomCode, roomCode);
  assert.equal(phoneReturnEvent.lobby.started, false);
  assert.equal(phoneReturnEvent.lobby.seats[0].ready, false);
  assert.equal(phoneReturnEvent.lobby.seats[3].ready, false);

  friendGuest.destroy();
  phoneGuest.destroy();
  delete globalThis.window;
});

test('Multiplayer (MQTT): Direct human-to-human seat swap in a full 4/4 room', async () => {
  globalThis.window = {
    mqtt: createMockMqtt(),
    location: { href: 'https://emogerov.github.io/belote-web/' },
  };

  const p0 = new MultiplayerManager({});
  const p1 = new MultiplayerManager({});
  const p2 = new MultiplayerManager({});
  const p3 = new MultiplayerManager({});

  const { roomCode } = await p0.createRoom('Ани');
  await p1.joinRoom(roomCode, 'Боби');
  await p2.joinRoom(roomCode, 'Вики');
  await p3.joinRoom(roomCode, 'Гошо');
  await new Promise((r) => setTimeout(r, 30));

  // Mark everyone ready first
  p0.setLobbyReady(true);
  p1.setLobbyReady(true);
  p2.setLobbyReady(true);
  p3.setLobbyReady(true);
  await new Promise((r) => setTimeout(r, 30));

  // Room is 4/4 full: Боби (seat 1) clicks Вики (seat 2) to swap teams!
  p1.switchSeat(1, 2);
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(p0.lobby.seats[2].name, 'Боби');
  assert.equal(p0.lobby.seats[1].name, 'Вики');
  assert.equal(p1.mySeat, 2);
  assert.equal(p2.mySeat, 1);
  // Swapped players have ready reset so they confirm the new teams; others stay ready
  assert.equal(p0.lobby.seats[1].ready, false);
  assert.equal(p0.lobby.seats[2].ready, false);
  assert.equal(p0.lobby.seats[0].ready, true);
  assert.equal(p0.lobby.seats[3].ready, true);

  // Host (Ани, seat 0) can also swap directly with Гошо (seat 3)!
  p0.switchSeat(0, 3);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(p0.mySeat, 3);
  assert.equal(p3.mySeat, 0);
  assert.equal(p0.lobby.seats[3].isHost, true);
  assert.equal(p0.lobby.seats[0].name, 'Гошо');
  assert.equal(p0.lobby.seats[3].name, 'Ани');

  p3.destroy();
  p2.destroy();
  p1.destroy();
  p0.destroy();
  delete globalThis.window;
});

test('Multiplayer (MQTT): Spectator mode (5th player in 4/4 room, mid-game spectator join with zero card leaks, seat <-> spectator switch)', async () => {
  const { BeloteEngine } = await import('../src/engine.js');
  globalThis.window = {
    mqtt: createMockMqtt(),
    location: { href: 'https://emogerov.github.io/belote-web/' },
  };

  let spec5View = null;
  let spec6View = null;
  let hostReceivedBanter = null;

  const p0 = new MultiplayerManager({
    onBanter: (b) => {
      hostReceivedBanter = b;
    },
  });
  const p1 = new MultiplayerManager({});
  const p2 = new MultiplayerManager({});
  const p3 = new MultiplayerManager({});
  const spec5 = new MultiplayerManager({
    onGameView: (v) => {
      spec5View = v;
    },
  });
  const spec6 = new MultiplayerManager({
    onGameView: (v) => {
      spec6View = v;
    },
  });

  const { roomCode } = await p0.createRoom('Ани');
  await p1.joinRoom(roomCode, 'Боби');
  await p2.joinRoom(roomCode, 'Вики');
  await p3.joinRoom(roomCode, 'Гошо');

  // 1) 5th person joins full 4/4 room -> automatically becomes Spectator!
  const j5 = await spec5.joinRoom(roomCode, 'Пепи-Зрител');
  assert.equal(j5.seat, -1);
  assert.equal(j5.isSpectator, true);
  assert.equal(p0.lobby.spectators.length, 1);
  assert.equal(p0.lobby.spectators[0].name, 'Пепи-Зрител');

  // 2) Seated player (Гошо, seat 3) steps to Spectators, and Пепи-Зрител takes seat 3!
  p3.becomeSpectator();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(p0.lobby.seats[3].isBot, true);
  assert.equal(p3.mySeat, -1);
  assert.equal(p0.lobby.spectators.length, 2);

  spec5.switchSeat(-1, 3);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(spec5.mySeat, 3);
  assert.equal(p0.lobby.seats[3].name, 'Пепи-Зрител');
  assert.equal(p0.lobby.spectators.length, 1); // Only Гошо is spectating now

  // Swap back so Пепи-Зрител is spectating for the live match test
  spec5.becomeSpectator();
  await new Promise((r) => setTimeout(r, 30));
  p3.switchSeat(-1, 3);
  await new Promise((r) => setTimeout(r, 30));

  // 3) Start match -> Spectator receives sanitized view with ZERO private hand cards!
  const eng = new BeloteEngine({ fastMode: true });
  p0.lobby.started = true;
  eng.startMatch({ seats: p0.lobby.seats });
  p0.broadcastGameState(eng);
  await new Promise((r) => setTimeout(r, 30));

  assert.ok(spec5View, 'Spectator 5 should receive live game view');
  assert.equal(spec5View.isSpectator, true);
  assert.deepEqual(spec5View.myHand, [], 'Spectator must NEVER see private hand cards');
  assert.deepEqual(spec5View.legalBids, []);

  // 4) 6th friend joins MID-GAME -> automatically joins live as Spectator!
  const j6 = await spec6.joinRoom(roomCode, 'Митко-Късен');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(j6.seat, -1);
  assert.equal(j6.isSpectator, true);
  assert.ok(spec6View, 'Late-joining spectator should immediately receive live game view');
  assert.equal(spec6View.isSpectator, true);
  assert.deepEqual(spec6View.myHand, []);

  // 5) Spectator can send table banter (visible to everyone!)
  spec6.sendBanter('Удрииии!', 'shout');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(hostReceivedBanter?.isSpectator, true);
  assert.equal(hostReceivedBanter?.name, 'Митко-Късен');
  assert.equal(hostReceivedBanter?.text, 'Удрииии!');

  spec6.destroy();
  spec5.destroy();
  p3.destroy();
  p2.destroy();
  p1.destroy();
  p0.destroy();
  delete globalThis.window;
});
