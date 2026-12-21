import { test as base, expect } from '@playwright/test';
import http from 'node:http';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

export const test = base.extend({
  lab: [async ({}, use) => {
    const releasePath = new URL('../web/release.js', import.meta.url);
    const release = await readFile(releasePath, 'utf8');
    const model = { requests: [], commands: [], reachable: true, authorized: true, deviceName: 'Tablet', operations: [] };
    const television = http.createServer((request, response) => {
      const address = new URL(request.url, 'http://television');
      const args = Object.fromEntries(address.searchParams);
      model.requests.push({ path: address.pathname, args });
      const answer = (data, code = 200) => {
        response.writeHead(code, { 'Content-Type': typeof data === 'string' ? 'text/plain' : 'application/json' });
        response.end(typeof data === 'string' ? data : JSON.stringify(data));
      };
      if (!model.reachable) return answer('Television unavailable', 503);
      if (address.pathname === '/pair/start') return answer({ ok: true });
      if (address.pathname === '/pair') return answer(args.code === '246810' ? { token: 'fixture-phone' } : { error: 'Invalid' });
      if (!model.authorized || args.t !== 'fixture-phone') return answer('Unauthorized', 403);
      switch (address.pathname) {
        case '/apps': return answer([{ pkg: 'org.example.player', label: 'Reproductor de prueba' }, { pkg: 'bad package', label: 'Invalid package' }]);
        case '/siri/new': return answer({ token: 'fixture-shortcut' });
        case '/adbpair': return answer({ ok: true });
        case '/pc': return answer(args.do === 'state' ? 'on' : 'Petición recibida');
        case '/net/name': model.deviceName = args.name; // continue to return the updated network
        case '/net':
        case '/net/scan': return answer({ scan: Date.now(), devices: [{ name: model.deviceName, ip: '192.168.1.12', vendor: 'Example', mac: '00:11:22:33:44:55', known: true, online: true }] });
        case '/opt': {
          if (args.do === 'lista') return answer('org.example.optional|media|1|activa|App opcional\norg.example.keep|system|0|activa|App alternativa\n');
          if (args.do === 'estado') return answer('RAM|768\nLIBRE|4096\n');
          model.operations.push(args);
          return answer('OK|done\n');
        }
        default: return answer('Not found', 404);
      }
    });
    const websocket = new WebSocketServer({ noServer: true });
    television.on('upgrade', (request, socket, head) => {
      const args = new URL(request.url, 'http://television').searchParams;
      if (!model.reachable || !model.authorized || args.get('t') !== 'fixture-phone') {
        socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return;
      }
      websocket.handleUpgrade(request, socket, head, peer => {
        peer.send('{"awake":true,"ime":true,"adb":"ok"}');
        peer.on('message', bytes => {
          const message = bytes.toString();
          if (message === 'ping') peer.send('{"awake":true,"ime":true,"adb":"ok"}');
          else model.commands.push(message);
        });
      });
    });
    await new Promise(resolve => television.listen(19286, '127.0.0.1', resolve));
    let output = '';
    const proxy = spawn(process.env.CADDY_BIN || 'caddy', ['run', '--config', 'server/Caddyfile', '--adapter', 'caddyfile'], {
      env: { ...process.env, LUMA_TELEVISION: '127.0.0.1:19286', LUMA_HTTPS_PORT: '19443', LUMA_ADDRESS: 'localhost', LUMA_LISTEN: '127.0.0.1', LUMA_STORAGE: './.runtime/test-authority' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    proxy.stderr.on('data', data => { output += data; });
    proxy.on('error', error => { output += error.message; });
    try {
      let available = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        available = await new Promise(resolve => {
          const check = https.get('https://localhost:19443', { rejectUnauthorized: false }, response => { response.resume(); resolve(response.statusCode === 200); });
          check.on('error', () => resolve(false));
        });
        if (available) break;
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      if (!available) throw new Error(`Caddy did not start: ${output}`);
      await use({
        model,
        reset() { model.requests = []; model.commands = []; model.operations = []; model.authorized = true; model.reachable = true; model.deviceName = 'Tablet'; },
        closeSockets() { for (const peer of websocket.clients) peer.terminate(); },
        broadcast(status) { for (const peer of websocket.clients) peer.send(JSON.stringify(status)); },
        async changeRelease() { await writeFile(releasePath, release.replace(/export const RELEASE = '[^']+'/, "export const RELEASE = 'fixture-next'")); },
        async restoreRelease() { await writeFile(releasePath, release); },
      });
    } finally {
      await writeFile(releasePath, release);
      proxy.kill();
      for (const peer of websocket.clients) peer.terminate();
      websocket.close(); television.closeAllConnections(); television.close();
    }
  }, { scope: 'worker' }],
});
export { expect };

export async function pair(page) {
  await page.getByLabel('Código de 6 cifras').fill('246810');
  await page.getByRole('button', { name: 'Vincular', exact: true }).click();
  await expect(page.locator('#connection')).toHaveText('Conectada');
}
export async function installed(page) {
  await expect(page.locator('#pwaState')).toHaveText('Interfaz guardada en este dispositivo.');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}
