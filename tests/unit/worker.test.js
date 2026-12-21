import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELEASE, SHELL } from '../../web/release.js';

let instance = 0;
async function workerFixture(t, overrides = {}) {
  const handlers = new Map();
  const calls = { open: [], deleted: [], network: 0, claimed: 0, activated: 0, precached: [] };
  const cache = {
    match: async () => new Response('cached shell'),
    addAll: async paths => { calls.precached.push(...paths); },
    ...overrides,
  };
  const values = {
    self: {
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: () => { calls.activated++; },
      clients: { claim: async () => { calls.claimed++; } },
    },
    location: new URL('https://luma.local:8443/'),
    caches: {
      open: async name => { calls.open.push(name); return cache; },
      keys: async () => ['luma-v2-old', `luma-v2-${RELEASE}`, 'another-application'],
      delete: async name => { calls.deleted.push(name); return true; },
    },
    fetch: async () => { calls.network++; return new Response('live shell'); },
  };
  const originals = new Map(Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  await import(`../../web/worker.js?unit=${instance++}`);
  return { handlers, calls };
}

test('the worker never intercepts APIs, queries, authenticated requests, writes or other origins', async t => {
  const { handlers, calls } = await workerFixture(t);
  const requests = [
    new Request('https://luma.local:8443/bridge/apps?t=private'),
    new Request('https://luma.local:8443/bridge/opt'),
    new Request('https://luma.local:8443/?code=private'),
    new Request('https://luma.local:8443/index.html', { method: 'POST' }),
    new Request('https://luma.local:8443/main.js', { headers: { Authorization: 'Bearer private' } }),
    new Request('https://another.example/main.js'),
  ];
  for (const request of requests) handlers.get('fetch')({ request, respondWith() { assert.fail(`Intercepted ${request.url}`); } });
  assert.deepEqual(calls.open, []);
  assert.equal(calls.network, 0);
});

test('a public shell file can be served from its installed release without network', async t => {
  const { handlers, calls } = await workerFixture(t);
  let result;
  handlers.get('fetch')({ request: new Request('https://luma.local:8443/main.js'), respondWith: promise => { result = promise; } });
  assert.equal(await (await result).text(), 'cached shell');
  assert.equal(calls.network, 0);
  assert.deepEqual(calls.open, [`luma-v2-${RELEASE}`]);
});

test('a cache miss uses a single network request', async t => {
  const { handlers, calls } = await workerFixture(t, { match: async () => undefined });
  let result;
  handlers.get('fetch')({ request: new Request('https://luma.local:8443/screen.css'), respondWith: promise => { result = promise; } });
  assert.equal(await (await result).text(), 'live shell');
  assert.equal(calls.network, 1);
});

test('installation precaches the complete public shell in one batch and never forces activation', async t => {
  const { handlers, calls } = await workerFixture(t);
  let completion;
  handlers.get('install')({ waitUntil: promise => { completion = promise; } });
  await completion;
  assert.deepEqual(calls.precached, SHELL);
  assert.equal(calls.precached.some(path => path.includes('?') || path.startsWith('/bridge')), false);
  assert.equal(calls.activated, 0);
});

test('a failed precache rejects installation rather than silently replacing a working version', async t => {
  const { handlers, calls } = await workerFixture(t, { addAll: async () => { throw new Error('Missing asset'); } });
  let completion;
  handlers.get('install')({ waitUntil: promise => { completion = promise; } });
  await assert.rejects(completion, /Missing asset/);
  assert.equal(calls.activated, 0);
});

test('activation deletes only obsolete Luma caches and then claims clients', async t => {
  const { handlers, calls } = await workerFixture(t);
  let completion;
  handlers.get('activate')({ waitUntil: promise => { completion = promise; } });
  await completion;
  assert.deepEqual(calls.deleted, ['luma-v2-old']);
  assert.equal(calls.claimed, 1);
});

test('only the explicit update message can activate a waiting release', async t => {
  const { handlers, calls } = await workerFixture(t);
  handlers.get('message')({ data: 'something else' });
  assert.equal(calls.activated, 0);
  handlers.get('message')({ data: 'LUMA_ACCEPT_VERSION' });
  assert.equal(calls.activated, 1);
});
