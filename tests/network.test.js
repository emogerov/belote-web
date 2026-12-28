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
