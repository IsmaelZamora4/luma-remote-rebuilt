import { TVClient } from '../../web/tv-client.js';

export function browserFixture(t, token = 'phone-before') {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const sockets = [];
  class Socket extends EventTarget {
    static OPEN = 1;
    constructor(url) {
      super(); this.url = url; this.readyState = 0; this.sent = []; this.failSend = false;
      sockets.push(this);
    }
    open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
    receive(value) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) })); }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.dispatchEvent(new Event('close')); }
    send(value) { if (this.failSend) throw new DOMException('Socket closed', 'InvalidStateError'); this.sent.push(value); }
  }
  const storage = new Map(token ? [['luma.v2.session', token]] : []);
  const globals = {
    window: new EventTarget(),
    document: Object.assign(new EventTarget(), { hidden: false }),
    location: new URL('https://luma.local:8443/'),
    navigator: { onLine: true },
    WebSocket: Socket,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
  };
  const descriptors = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  const client = new TVClient();
  t.after(() => {
    client.dispose();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return { client, sockets, storage, fetch, ...globals };
}

export function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

export const drain = () => new Promise(resolve => setImmediate(resolve));
