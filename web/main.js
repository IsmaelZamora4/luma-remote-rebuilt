import { TVClient } from './tv-client.js';
import { attachPointer } from './gestures.js';
import { mountLibrary } from './library.js';
import { mountHousehold } from './household.js';
import { prepareInstallation } from './install.js';

const client = new TVClient();
const busy = new Set();
const report = message => { document.getElementById('feedback').textContent = message; };
let previousConnection = false;
const labels = { unpaired: 'Sin vincular', connecting: 'Conectando', ready: 'Conectada', reconnecting: 'Reconectando', offline: 'Sin red' };
const titles = { mando: 'Tu momento de pausa.', apps: 'Algo bueno que ver.', tv: 'Menos carga. Más TV.', red: 'En buena compañía.', ajustes: 'Todo en su sitio.' };

function updateControls() {
  document.querySelectorAll('[data-connected]').forEach(button => { button.disabled = !client.connected || busy.has(button); });
}
async function perform(button, action) {
  if (button && busy.has(button)) return;
  if (button) { busy.add(button); button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  try { return await action(); }
  catch (error) { report(error instanceof TypeError ? 'No se pudo hablar con la TV. Comprueba la conexión.' : error.message); }
  finally {
    if (button) { busy.delete(button); button.disabled = false; button.removeAttribute('aria-busy'); }
    updateControls();
  }
}
const library = mountLibrary(client, perform, report);
const household = mountHousehold(client, perform, report);

function showPage() {
  const requested = location.hash.slice(1), page = Object.hasOwn(titles, requested) ? requested : 'mando';
  document.getElementById('pageTitle').textContent = titles[page];
  document.querySelectorAll('[data-view]').forEach(view => { view.hidden = view.dataset.view !== page; });
  document.querySelectorAll('[data-page]').forEach(link => {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (page !== 'mando') client.send('h');
  if (client.connected && page === 'apps') perform(document.getElementById('refreshApps'), library.refreshApps);
  if (client.connected && page === 'red') perform(document.getElementById('scanNetwork'), () => household.network());
}
window.addEventListener('hashchange', showPage);
client.addEventListener('status', event => {
  const { phase, paired, connected, snapshot } = event.detail;
  const connection = document.getElementById('connection');
  connection.textContent = phase === 'ready' && snapshot.awake === false ? 'TV en reposo' : labels[phase];
  connection.dataset.state = phase;
  document.getElementById('pairing').hidden = paired;
  document.getElementById('deviceState').textContent = paired ? 'Este navegador está vinculado a la TV.' : 'Todavía no está vinculado.';
  document.getElementById('requestCode').disabled = !navigator.onLine || busy.has(document.getElementById('requestCode'));
  const tips = {
    off: 'La TV necesita activar depuración por red o vincular la depuración inalámbrica.',
    ask: 'Mira la pantalla de la TV y acepta el permiso de depuración que acabas de solicitar.',
    denied: 'La TV no ha autorizado el control. Revisa su aviso de depuración.',
    pair: 'La autorización de depuración de la TV debe volver a vincularse.',
  };
  const notice = document.getElementById('notice');
  notice.textContent = !navigator.onLine ? 'Sin conexión. La interfaz guardada sigue disponible, pero las órdenes no se enviarán.'
    : !isSecureContext ? 'Estás en HTTP. Abre la dirección HTTPS de Caddy para habilitar la instalación sin conexión.'
      : tips[snapshot.adb] || (paired && phase !== 'ready' ? 'No responde la TV. Comprueba NEO, el PC y tu red doméstica.' : '');
  notice.hidden = !notice.textContent;
  document.getElementById('adbForm').hidden = !(connected && snapshot.wl && ['off', 'pair'].includes(snapshot.adb));
  if (!connected) document.getElementById('tvText').value = '';
  if (connected && !previousConnection) showPage();
  previousConnection = connected;
  updateControls();
});
document.getElementById('requestCode').onclick = event => perform(event.currentTarget, async () => {
  await client.call('/pair/start', {}, { anonymous: true });
  report('Busca las seis cifras en la pantalla de la TV.');
  document.getElementById('pairCode').focus();
});
document.getElementById('pairForm').onsubmit = event => {
  event.preventDefault();
  perform(event.submitter, async () => {
    await client.pair(document.getElementById('pairCode').value.trim());
    document.getElementById('pairCode').value = '';
    report('Dispositivo vinculado. Ya puedes usar el mando.');
  });
};
document.getElementById('forgetDevice').onclick = () => {
  if (confirm('¿Borrar la vinculación guardada en este dispositivo?')) { client.forget(); report('Vinculación local eliminada.'); }
};
document.querySelectorAll('[data-key], [data-wire]').forEach(button => {
  button.onclick = () => { if (!client.send(button.dataset.key ? `k ${button.dataset.key}` : button.dataset.wire)) report('La TV no está conectada. No se envió la orden.'); };
});
document.addEventListener('keydown', event => {
  if (event.target.closest('input, textarea, select, button') || event.altKey || event.ctrlKey || event.metaKey) return;
  const key = { ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21, ArrowRight: 22 }[event.key];
  if (key && client.connected && !document.querySelector('[data-view="mando"]').hidden) { event.preventDefault(); client.send(`k ${key}`); }
});
document.getElementById('textForm').onsubmit = event => {
  event.preventDefault();
  const field = document.getElementById('tvText');
  const normalized = client.snapshot.ime ? field.value.normalize('NFC') : field.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '');
  const text = normalized.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 500);
  if (!text) return;
  if (client.send(`t ${text}`)) { client.send('k 66'); field.value = ''; report('Texto enviado a la TV.'); }
  else { field.value = ''; report('Se perdió la conexión. El texto no se ha guardado para enviarlo después.'); }
};
document.getElementById('adbForm').onsubmit = event => {
  event.preventDefault();
  const code = document.getElementById('adbCode').value.trim();
  const port = document.getElementById('adbPort').value.trim();
  if (!/^\d{6}$/.test(code) || (port && (!/^\d+$/.test(port) || +port < 1 || +port > 65535))) { report('Revisa el código y el puerto de la TV.'); return; }
  perform(event.submitter, async () => {
    const result = await client.call('/adbpair', { code, port }, { timeout: 20000 });
    document.getElementById('adbCode').value = '';
    report(result.ok ? 'La TV ha autorizado el control.' : result.error || 'No se pudo autorizar la TV.');
  });
};
attachPointer(document.getElementById('trackpad'), client);
showPage();
client.open();
prepareInstallation(report);
