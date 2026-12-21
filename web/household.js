const SHORTCUT_KEY = 'luma.v2.shortcut';

export function mountHousehold(client, perform, report) {
  const devices = document.getElementById('deviceList');
  const output = document.getElementById('shortcutUrl');
  const copy = document.getElementById('copyShortcut');
  let shortcutToken = '';
  try { shortcutToken = localStorage.getItem(SHORTCUT_KEY) || ''; } catch { /* Optional persistence. */ }
  async function network(scan = false) {
    const response = await client.call(scan ? '/net/scan' : '/net');
    if (!Array.isArray(response.devices)) throw new Error('No se pudo interpretar la lista de dispositivos.');
    devices.replaceChildren();
    for (const device of response.devices) {
      const row = document.createElement('li'); row.className = 'device-row';
      const info = document.createElement('div');
      const title = document.createElement('strong'); title.textContent = device.name || device.vendor || 'Dispositivo sin nombre';
      const detail = document.createElement('p'); detail.textContent = `${device.ip || 'IP no disponible'} · ${device.online ? 'En línea' : 'No visto en el último escaneo'}${device.known ? '' : ' · Sin identificar'}`;
      info.append(title, detail);
      const rename = document.createElement('button'); rename.textContent = 'Nombrar'; rename.dataset.connected = '';
      rename.onclick = () => {
        const name = prompt('Nombre que quieres asignar a este dispositivo:', device.name || '');
        if (name === null) return;
        if (name.trim().length > 80) { report('Usa un nombre de hasta 80 caracteres.'); return; }
        perform(rename, async () => { await client.call('/net/name', { mac: device.mac, name: name.trim() }); await network(); });
      };
      row.append(info, rename); devices.append(row);
    }
    if (!devices.children.length) {
      const empty = document.createElement('li'); empty.className = 'empty'; empty.textContent = 'La TV aún no ha detectado dispositivos.'; devices.append(empty);
    }
  }
  document.getElementById('scanNetwork').onclick = event => perform(event.currentTarget, () => network(true));
  document.getElementById('refreshPc').onclick = event => perform(event.currentTarget, async () => {
    const state = (await client.call('/pc', { do: 'state' }, { text: true })).trim();
    document.getElementById('pcState').textContent = state === 'on' ? 'El PC está encendido.' : state === 'off' ? 'El PC está apagado o suspendido.' : 'El control del PC todavía no está configurado en la TV.';
  });
  document.querySelectorAll('[data-pc]').forEach(button => {
    button.onclick = () => {
      if (button.dataset.pc !== 'on' && !confirm('Esta acción puede cerrar tu trabajo y detener Caddy. ¿Quieres continuar?')) return;
      perform(button, async () => {
        document.getElementById('pcState').textContent = await client.call('/pc', { do: button.dataset.pc }, { text: true, timeout: 25000 });
      });
    };
  });
  document.getElementById('createShortcut').onclick = event => perform(event.currentTarget, async () => {
    if (!shortcutToken) {
      const value = await client.call('/siri/new');
      if (typeof value.token !== 'string' || !value.token) throw new Error('La TV no pudo autorizar el atajo.');
      shortcutToken = value.token;
      try { localStorage.setItem(SHORTCUT_KEY, shortcutToken); } catch { /* The displayed URL remains usable. */ }
    }
    const url = new URL('/bridge/api', location.origin);
    url.searchParams.set('t', shortcutToken);
    url.searchParams.set('do', document.getElementById('shortcutAction').value);
    output.value = url.href;
    copy.disabled = false;
    report('Enlace preparado. Pégalo en la acción «Obtener contenido de URL» de Atajos.');
  });
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(output.value); report('Enlace copiado. Mantenlo privado.'); }
    catch { output.focus(); output.select(); report('Mantén pulsado el enlace seleccionado y elige Copiar.'); }
  };
  client.addEventListener('status', event => {
    if (!event.detail.paired) {
      shortcutToken = ''; output.value = ''; copy.disabled = true;
      try { localStorage.removeItem(SHORTCUT_KEY); } catch { /* Storage may be unavailable. */ }
    }
  });
  return { network };
}
