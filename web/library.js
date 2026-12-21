import { readTable } from './tv-client.js';

export function mountLibrary(client, perform, report) {
  const apps = document.getElementById('appList');
  const choices = document.getElementById('careChoices');
  const controls = document.getElementById('careControls');
  let reviewed = false;
  let careBusy = false;
  let reviewing = false;
  let reviewRevision = 0;
  function syncCareControls() {
    controls.disabled = !client.connected || careBusy || reviewing;
    choices.disabled = !reviewed;
  }
  async function refreshApps() {
    const data = await client.call('/apps');
    if (!Array.isArray(data)) throw new Error('La TV no ha devuelto una lista de aplicaciones válida.');
    apps.replaceChildren();
    for (const app of data) {
      if (typeof app.pkg !== 'string' || !/^[\w]+(?:\.[\w]+)+$/.test(app.pkg)) continue;
      const button = document.createElement('button');
      button.className = 'app-tile';
      button.dataset.connected = '';
      const mark = document.createElement('span');
      mark.className = 'app-monogram'; mark.setAttribute('aria-hidden', 'true');
      mark.textContent = String(app.label || app.pkg).slice(0, 1).toLocaleUpperCase('es');
      const title = document.createElement('span'); title.textContent = String(app.label || app.pkg);
      button.append(mark, title);
      button.addEventListener('click', () => { if (!client.send(`app ${app.pkg}`)) report('La TV no está conectada. No se envió la orden.'); });
      apps.append(button);
    }
    if (!apps.children.length) apps.textContent = 'La TV todavía no tiene aplicaciones disponibles para abrir.';
  }
  async function refreshCare() {
    if (careBusy || reviewing) throw new Error('Espera a que termine la operación en curso.');
    const revision = ++reviewRevision;
    reviewed = false; reviewing = true; syncCareControls();
    try {
      const [list, state] = await Promise.all([
        client.call('/opt', { do: 'lista' }, { text: true }),
        client.call('/opt', { do: 'estado' }, { text: true }),
      ]);
      if (revision !== reviewRevision || !client.connected) return;
      const legend = document.createElement('legend'); legend.textContent = 'Elige qué aplicaciones desactivar';
      choices.replaceChildren(legend);
      for (const row of readTable(list)) {
        if (row.length < 5 || !/^[\w]+(?:\.[\w]+)+$/.test(row[0])) continue;
        const [pkg, , recommended, state, description] = row;
        const label = document.createElement('label'); label.className = 'choice';
        const input = document.createElement('input'); input.type = 'checkbox'; input.value = pkg; input.name = 'package';
        input.disabled = state !== 'activa'; input.checked = !input.disabled && recommended === '1';
        const words = document.createElement('span'); words.textContent = description;
        const hint = document.createElement('small'); hint.textContent = input.disabled ? 'Ya está desactivada' : recommended === '1' ? 'Sugerida por la TV' : 'Opcional';
        words.append(hint); label.append(input, words); choices.append(label);
      }
      const stats = new Map(readTable(state).map(parts => [parts[0], parts[1]]));
      document.getElementById('tvStats').textContent = `${stats.get('RAM') || '—'} MB de RAM disponibles · ${stats.get('LIBRE') || '—'} MB de almacenamiento libres`;
      reviewed = true;
    } finally {
      if (revision === reviewRevision) reviewing = false;
      syncCareControls();
    }
  }
  async function maintain(operation, selected = []) {
    if (careBusy || reviewing) throw new Error('Ya hay una operación de mantenimiento en curso.');
    if (!client.connected) throw new Error('La TV no está conectada. Revisa su estado antes de continuar.');
    reviewed = false; reviewRevision++;
    careBusy = true;
    syncCareControls();
    try {
      const args = { do: operation };
      if (operation === 'aplicar') args.pkgs = selected.length ? selected.join(',') : 'ninguna';
      const result = await client.call('/opt', args, { text: true, timeout: 120000 });
      const rows = readTable(result);
      if (!rows.some(row => ['OK', 'CACHE', 'ANIM', 'ERR', 'ERROR'].includes(row[0]))) throw new Error('La TV no confirmó el resultado. Revisa su estado antes de repetir.');
      const failures = rows.filter(row => row[0] === 'ERROR' || row[0] === 'ERR');
      report(failures.length ? 'La TV terminó con incidencias. Revisa el estado antes de repetir.' : 'La TV terminó la operación. Puedes revisar su estado de nuevo.');
    } finally { careBusy = false; syncCareControls(); }
  }
  document.getElementById('refreshApps').onclick = event => perform(event.currentTarget, refreshApps);
  document.getElementById('refreshCare').onclick = event => perform(event.currentTarget, refreshCare);
  document.getElementById('careForm').onsubmit = event => {
    event.preventDefault();
    if (!reviewed) { report('Revisa la TV antes de aplicar una selección.'); return; }
    const selected = [...choices.querySelectorAll('input:checked:not(:disabled)')].map(input => input.value);
    if (confirm(`Se desactivarán ${selected.length} aplicaciones. También se ajustarán animaciones y se limpiará caché. ¿Continuar?`)) {
      perform(event.submitter, () => maintain('aplicar', selected));
    }
  };
  document.getElementById('clearCache').onclick = event => {
    if (confirm('Se eliminará la caché de aplicaciones de la TV. No se puede recuperar esa caché. ¿Continuar?')) perform(event.currentTarget, () => maintain('cache'));
  };
  document.getElementById('undoCare').onclick = event => {
    if (confirm('¿Pedir a la TV que reactive las apps y restaure los ajustes que modificó su optimizador?')) perform(event.currentTarget, () => maintain('revertir'));
  };
  client.addEventListener('status', () => {
    if (!client.connected) { reviewed = false; reviewing = false; reviewRevision++; }
    syncCareControls();
  });
  syncCareControls();
  return { refreshApps };
}
