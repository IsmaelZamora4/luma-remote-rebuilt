// The pointer has no persistent queue. Motion is coalesced only within one frame.
export function attachPointer(element, client) {
  let finger = null, frame = 0, held = 0, dx = 0, dy = 0;
  function flush() {
    frame = 0;
    if (dx || dy) client.send(`p ${dx.toFixed(2)} ${dy.toFixed(2)} ${Math.round(performance.now())}`);
    dx = dy = 0;
  }
  function cancel() {
    clearTimeout(held); cancelAnimationFrame(frame);
    finger = null; frame = 0; dx = dy = 0;
    element.dataset.active = 'false';
  }
  element.addEventListener('pointerdown', event => {
    if (!client.connected || finger || !event.isPrimary) return;
    element.setPointerCapture(event.pointerId);
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0, long: false, at: performance.now() };
    element.dataset.active = 'true';
    held = setTimeout(() => {
      if (finger && finger.distance < 6) { finger.long = true; client.send('cl'); }
    }, 550);
  });
  element.addEventListener('pointermove', event => {
    if (finger?.id !== event.pointerId) return;
    const x = event.clientX - finger.x, y = event.clientY - finger.y;
    finger.x = event.clientX; finger.y = event.clientY;
    finger.distance += Math.hypot(x, y);
    if (finger.distance >= 6) clearTimeout(held);
    dx += x; dy += y;
    if (!frame) frame = requestAnimationFrame(flush);
  });
  element.addEventListener('pointerup', event => {
    if (finger?.id !== event.pointerId) return;
    if (!finger.long && finger.distance < 6 && performance.now() - finger.at < 550) client.send('c');
    else if (frame) { cancelAnimationFrame(frame); flush(); }
    cancel();
  });
  element.addEventListener('pointercancel', cancel);
  element.addEventListener('lostpointercapture', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  client.addEventListener('status', () => { if (!client.connected) cancel(); });
  window.addEventListener('blur', cancel);
}
