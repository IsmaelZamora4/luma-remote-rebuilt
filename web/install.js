// MDN lifecycle reference: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
export async function prepareInstallation(report) {
  const label = document.getElementById('pwaState');
  const button = document.getElementById('installUpdate');
  if (!isSecureContext || !('serviceWorker' in navigator)) {
    label.textContent = 'Para guardar la interfaz necesitas abrir la dirección HTTPS de Caddy.';
    return;
  }
  try {
    const registration = await navigator.serviceWorker.register('/worker.js', { type: 'module', updateViaCache: 'none' });
    let accepted = false;
    const announce = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        button.hidden = false;
        label.textContent = 'Hay una nueva versión. Instálala cuando termines de usar el mando.';
      }
    };
    registration.addEventListener('updatefound', () => {
      const pending = registration.installing;
      pending?.addEventListener('statechange', announce);
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (accepted) location.reload(); });
    button.addEventListener('click', () => {
      if (!registration.waiting) return;
      accepted = true;
      button.disabled = true;
      registration.waiting.postMessage('LUMA_ACCEPT_VERSION');
    });
    announce();
    await navigator.serviceWorker.ready;
    if (button.hidden) label.textContent = 'Interfaz guardada en este dispositivo.';
  } catch {
    label.textContent = 'No se pudo guardar la interfaz. Revisa el certificado HTTPS y vuelve a abrir Luma.';
    report('El mando puede funcionar conectado, pero la instalación sin conexión no está preparada.');
  }
}
