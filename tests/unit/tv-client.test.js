import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTable } from '../../web/tv-client.js';
import { browserFixture, deferred, drain } from './browser.js';

test('an old unauthorized response cannot erase a newer session', async t => {
  const { client, fetch } = browserFixture(t);
  const response = deferred();
  fetch.mock.mockImplementation(() => response.promise);
  const pending = client.call('/apps');
  const rejected = assert.rejects(pending);
  client.save('phone-after');
  response.resolve(new Response('Unauthorized', { status: 403 }));
  await rejected;
  assert.equal(client.token, 'phone-after');
});

test('forgetting while a pair request is pending cannot resurrect the session', async t => {
  const { client, fetch, storage } = browserFixture(t, '');
  const response = deferred();
  fetch.mock.mockImplementation(() => response.promise);
  const pending = client.pair('246810');
  const rejected = assert.rejects(pending);
  client.forget();
  response.resolve(Response.json({ token: 'too-late' }));
  await rejected;
  assert.equal(client.token, '');
  assert.equal(storage.has('luma.v2.session'), false);
});

test('forgetting cancels outstanding HTTP requests', async t => {
  const { client, fetch } = browserFixture(t);
  const response = deferred();
  let signal;
  fetch.mock.mockImplementation((url, options) => { signal = options.signal; return response.promise; });
  const pending = client.call('/apps');
  const rejected = assert.rejects(pending);
  client.forget();
  response.resolve(Response.json([]));
  await rejected;
  assert.equal(signal.aborted, true);
});

test('a socket that never finishes connecting has a deadline', async t => {
  const { client, sockets } = browserFixture(t);
  client.open();
  assert.equal(client.phase, 'connecting');
  t.mock.timers.tick(10001);
  await drain();
  assert.equal(sockets[0].readyState, 3);
  assert.equal(client.phase, 'reconnecting');
});

test('a send failure is reported as unsent and is never replayed', async t => {
  const { client, sockets } = browserFixture(t);
  client.open(); sockets[0].open();
  sockets[0].failSend = true;
  assert.equal(client.send('power'), false);
  await drain();
  t.mock.timers.tick(500);
  await drain();
  sockets.at(-1).open();
  assert.equal(sockets.flatMap(socket => socket.sent).includes('power'), false);
});

test('invalid status fields do not alter the previous TV state', t => {
  const { client, sockets } = browserFixture(t);
  client.open(); sockets[0].open();
  sockets[0].receive({ awake: true, ime: false, adb: 'ok' });
  sockets[0].receive({ awake: 'false', ime: 'yes', adb: 'ok' });
  assert.equal(client.snapshot.awake, true);
  assert.equal(client.snapshot.ime, false);
  sockets[0].receive({ awake: false });
  assert.equal(client.snapshot.awake, false);
  assert.equal(client.snapshot.ime, false);
});

test('events from a replaced socket cannot overwrite the active state', t => {
  const { client, sockets } = browserFixture(t);
  client.open(); sockets[0].open();
  client.open(); sockets[1].open();
  sockets[1].receive({ awake: true, adb: 'ok' });
  sockets[0].receive({ awake: false, adb: 'off' });
  assert.equal(client.snapshot.awake, true);
  assert.equal(client.phase, 'ready');
});

test('offline calls and malformed pairing codes never reach the network', async t => {
  const { client, fetch, navigator } = browserFixture(t);
  navigator.onLine = false;
  await assert.rejects(client.call('/opt', { do: 'cache' }), /No hay conexión/);
  await assert.rejects(client.pair('123'), /seis cifras/);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(client.send('power'), false);
});

test('HTTP timeout aborts the original request without retrying', async t => {
  const { client, fetch } = browserFixture(t);
  fetch.mock.mockImplementation((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  const pending = assert.rejects(client.call('/opt', { do: 'cache' }, { timeout: 100 }), /no respondió a tiempo/);
  t.mock.timers.tick(100);
  await pending;
  assert.equal(fetch.mock.callCount(), 1);
});

test('only pairing endpoints can be called without a session', async t => {
  const { client, fetch } = browserFixture(t, '');
  await assert.rejects(client.call('/apps', {}, { anonymous: true }));
  await assert.rejects(client.call('/not-a-route'));
  assert.equal(fetch.mock.callCount(), 0);
});

test('HTTP errors and token-bearing query values stay in a single no-store request', async t => {
  const { client, fetch } = browserFixture(t);
  fetch.mock.mockImplementation(async () => new Response('', { status: 429 }));
  await assert.rejects(client.call('/net/name', { name: 'Sala & TV', mac: '00:11' }), /esperar/);
  const [address, options] = fetch.mock.calls[0].arguments;
  assert.equal(address.searchParams.get('name'), 'Sala & TV');
  assert.equal(address.searchParams.get('t'), 'phone-before');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.redirect, 'error');
  assert.equal(fetch.mock.callCount(), 1);
});

test('table responses tolerate CRLF and discard unrelated diagnostic lines', () => {
  assert.deepEqual(readTable('diagnostic\r\n RAM|768 \r\n\nLIBRE|4096\n'), [['RAM', '768'], ['LIBRE', '4096']]);
  assert.deepEqual(readTable(''), []);
});

test('a current unauthorized response revokes the local session', async t => {
  const { client, fetch, storage } = browserFixture(t);
  fetch.mock.mockImplementation(async () => new Response('', { status: 403 }));
  await assert.rejects(client.call('/apps'), /revocado/);
  assert.equal(client.token, '');
  assert.equal(client.phase, 'unpaired');
  assert.equal(storage.has('luma.v2.session'), false);
});

test('a stale response body cannot escape after the identity changes', async t => {
  const { client, fetch } = browserFixture(t);
  const body = deferred();
  fetch.mock.mockImplementation(async () => ({ ok: true, status: 200, json: () => body.promise }));
  const pending = client.call('/apps');
  const rejected = assert.rejects(pending, /vinculación cambió/);
  await drain();
  client.save('new-identity');
  body.resolve([{ pkg: 'private.old.data' }]);
  await rejected;
});

test('disposing stops network events and prevents reopening a dead client', async t => {
  const { client, sockets, window } = browserFixture(t);
  client.open(); sockets[0].open();
  client.dispose();
  window.dispatchEvent(new Event('online'));
  client.open();
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].readyState, 3);
  await assert.rejects(client.call('/apps'), /cerrado/);
});

test('invalid pairing payloads never create a session', async t => {
  const { client, fetch, sockets } = browserFixture(t, '');
  for (const value of [null, {}, { token: 123 }, { token: '' }, { token: 'x'.repeat(1025) }]) {
    fetch.mock.mockImplementation(async () => Response.json(value));
    await assert.rejects(client.pair('246810'), /código/);
    assert.equal(client.token, '');
  }
  assert.equal(sockets.length, 0);
});
