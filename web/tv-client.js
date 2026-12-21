// Compatibility adapter. Protocol details: docs/protocol.md.
const SESSION_KEY = 'luma.v2.session';
const ENDPOINTS = new Set(['/pair/start', '/pair', '/apps', '/opt', '/net', '/net/scan', '/net/name', '/net/forget', '/adbpair', '/pc', '/siri/new']);
const PUBLIC_ENDPOINTS = new Set(['/pair/start', '/pair']);
const ADB_STATES = new Set(['', 'ok', 'off', 'ask', 'denied', 'pair']);
const stored = () => { try { return localStorage.getItem(SESSION_KEY) || ''; } catch { return ''; } };

function readStatus(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const status = {};
  for (const key of ['awake', 'ime', 'wl']) {
    if (!Object.hasOwn(data, key)) continue;
    if (typeof data[key] !== 'boolean') return null;
    status[key] = data[key];
  }
  if (Object.hasOwn(data, 'adb')) {
    if (!ADB_STATES.has(data.adb)) return null;
    status.adb = data.adb;
  }
  return Object.keys(status).length ? status : null;
}

export class TVClient extends EventTarget {
  constructor() {
    super();
    this.token = stored();
    this.phase = 'unpaired';
    this.snapshot = {};
    this.socket = null;
    this.serial = 0;
    this.sessionRevision = 0;
    this.requests = new Set();
    this.disposed = false;
    this.failures = 0;
    this.lastMessage = 0;
    this.reconnectTimer = null;
    this.heartbeat = null;
    this.connectDeadline = null;
    this.onNetwork = () => this.open();
    this.onVisibility = () => {
      if (!document.hidden && this.token) {
        if (this.connected && Date.now() - this.lastMessage < 12000) this.send('ping');
        else this.open();
      }
    };
    window.addEventListener('online', this.onNetwork);
    window.addEventListener('offline', this.onNetwork);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pageshow', this.onVisibility);
  }
  get connected() { return this.phase === 'ready' && this.socket?.readyState === WebSocket.OPEN; }
  publish(phase = this.phase) {
    this.phase = phase;
    this.dispatchEvent(new CustomEvent('status', { detail: { phase, paired: Boolean(this.token), connected: this.connected, snapshot: this.snapshot } }));
  }
  save(token) {
    this.cancelRequests();
    this.token = token;
    try { token ? localStorage.setItem(SESSION_KEY, token) : localStorage.removeItem(SESSION_KEY); } catch { /* Memory-only sessions still work. */ }
  }
  cancelRequests() {
    this.sessionRevision++;
    for (const controller of this.requests) controller.abort();
    this.requests.clear();
  }
  assertSession(revision) {
    if (this.disposed || revision !== this.sessionRevision) throw new Error('La vinculación cambió. Vuelve a realizar la operación si sigue siendo necesaria.');
  }
  disconnect() {
    this.serial++;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.heartbeat);
    clearTimeout(this.connectDeadline);
    this.socket?.close();
    this.socket = null;
  }
  forget() {
    this.disconnect();
    this.save('');
    this.snapshot = {};
    this.publish('unpaired');
  }
  async call(path, parameters = {}, { anonymous = false, text = false, timeout = 15000 } = {}) {
    if (this.disposed) throw new Error('Este cliente ya está cerrado.');
    if (!ENDPOINTS.has(path)) throw new Error('Esta operación no está disponible.');
    if (anonymous && !PUBLIC_ENDPOINTS.has(path)) throw new Error('Esta operación necesita una vinculación.');
    if (!navigator.onLine) throw new Error('No hay conexión. No se ha enviado la orden.');
    if (!anonymous && !this.token) throw new Error('Vincula este dispositivo primero.');
    const address = new URL(`/bridge${path}`, location.origin);
    for (const [key, value] of Object.entries(parameters)) address.searchParams.set(key, String(value));
    if (!anonymous) address.searchParams.set('t', this.token);
    const abort = new AbortController();
    const revision = this.sessionRevision;
    this.requests.add(abort);
    const deadline = setTimeout(() => abort.abort(), timeout);
    try {
      const response = await fetch(address, { cache: 'no-store', redirect: 'error', signal: abort.signal });
      this.assertSession(revision);
      if (response.status === 403 && !anonymous) {
        this.requests.delete(abort);
        this.forget();
        throw new Error('La TV ha revocado la vinculación. Solicita un código nuevo.');
      }
      if (response.status === 429) throw new Error('La TV pide esperar antes de intentarlo otra vez.');
      if (!response.ok) throw new Error(`La TV no pudo completar la petición (${response.status}).`);
      const result = text ? await response.text() : await response.json();
      this.assertSession(revision);
      return result;
    } catch (error) {
      if (abort.signal.aborted) {
        this.assertSession(revision);
        throw new Error('La TV no respondió a tiempo. Comprueba su estado antes de repetir.');
      }
      throw error;
    } finally { clearTimeout(deadline); this.requests.delete(abort); }
  }
  async pair(code) {
    if (!/^\d{6}$/.test(code)) throw new Error('Escribe las seis cifras de la pantalla de la TV.');
    const revision = this.sessionRevision;
    const response = await this.call('/pair', { code }, { anonymous: true });
    this.assertSession(revision);
    if (typeof response?.token !== 'string' || !response.token || response.token.length > 1024) throw new Error('El código ha vencido o no coincide. Pide otro.');
    this.save(response.token);
    this.failures = 0;
    this.open();
  }
  open() {
    if (this.disposed) return;
    this.disconnect();
    if (!this.token) { this.publish('unpaired'); return; }
    if (!navigator.onLine) { this.publish('offline'); return; }
    this.publish('connecting');
    const generation = this.serial;
    const address = new URL('/bridge/ws', location.origin);
    address.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    address.searchParams.set('t', this.token);
    const socket = new WebSocket(address);
    this.socket = socket;
    this.connectDeadline = setTimeout(() => { if (generation === this.serial) socket.close(); }, 10000);
    socket.addEventListener('open', () => {
      if (generation !== this.serial) return;
      clearTimeout(this.connectDeadline);
      this.failures = 0;
      this.lastMessage = Date.now();
      this.publish('ready');
      if (!this.send('ping')) return;
      this.heartbeat = setInterval(() => {
        if (document.hidden) return;
        if (Date.now() - this.lastMessage > 15000) socket.close();
        else this.send('ping');
      }, 4000);
    });
    socket.addEventListener('message', message => {
      if (generation !== this.serial) return;
      try {
        const data = readStatus(JSON.parse(message.data));
        if (!data) return;
        this.lastMessage = Date.now();
        this.snapshot = { ...this.snapshot, ...data };
        this.publish();
      } catch { /* A malformed status is never treated as a command. */ }
    });
    socket.addEventListener('close', async () => {
      if (generation !== this.serial) return;
      clearInterval(this.heartbeat);
      clearTimeout(this.connectDeadline);
      this.socket = null;
      this.publish(navigator.onLine ? 'reconnecting' : 'offline');
      if (!navigator.onLine) return;
      // Probe authorization with a read-only endpoint, never by replaying a command.
      try { await this.call('/apps', {}, { timeout: 4000 }); } catch { /* call handles revocation. */ }
      if (generation !== this.serial || !this.token) return;
      const delay = Math.min(400 * 2 ** this.failures++, 12000);
      this.reconnectTimer = setTimeout(() => this.open(), delay);
    });
  }
  send(message) {
    if (!navigator.onLine || !this.connected) return false;
    const socket = this.socket;
    try { socket.send(message); return true; }
    catch {
      this.publish('reconnecting');
      socket.close();
      return false;
    }
  }
  dispose() {
    this.disposed = true;
    this.cancelRequests();
    this.disconnect();
    window.removeEventListener('online', this.onNetwork);
    window.removeEventListener('offline', this.onNetwork);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pageshow', this.onVisibility);
  }
}

export function readTable(text) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(line => line.includes('|')).map(line => line.split('|'));
}
