import { test, expect, pair, installed } from './lab.js';

test.beforeEach(async ({ page, lab }) => { lab.reset(); await page.goto('/'); });

test('pairs with a valid code and sends native keyboard, media and text commands', async ({ page, lab }) => {
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  await page.getByLabel('Código de 6 cifras').fill('123');
  await page.getByRole('button', { name: 'Vincular', exact: true }).click();
  expect(lab.model.requests.some(entry => entry.path === '/pair')).toBe(false);
  await page.getByRole('button', { name: 'Mostrar código en la TV' }).click();
  await expect.poll(() => lab.model.requests.some(entry => entry.path === '/pair/start')).toBe(true);
  await pair(page);
  await page.getByRole('button', { name: 'Arriba', exact: true }).click();
  await page.getByLabel('Escribe desde aquí.').fill('Película ñ');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect.poll(() => lab.model.commands).toEqual(['k 19', 't Película ñ', 'k 66']);
  await installed(page);
  if (process.env.LUMA_CAPTURE) {
    await page.locator('#workspace').focus();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: 'docs/preview.png' });
  }
  expect(problems).toEqual([]);
});

test('loads and launches applications without trusting invalid package names', async ({ page, lab }) => {
  await pair(page);
  await page.getByRole('link', { name: 'Aplicaciones', exact: true }).click();
  await page.getByRole('button', { name: 'Reproductor de prueba', exact: true }).click();
  await expect.poll(() => lab.model.commands).toContain('app org.example.player');
  await expect(page.getByRole('button', { name: 'Invalid package' })).toHaveCount(0);
});

test('maintenance requires a review and explicit consent, cancellation sends nothing', async ({ page, lab }) => {
  await pair(page);
  await page.getByRole('link', { name: 'Cuidar la TV', exact: true }).click();
  await page.getByRole('button', { name: 'Aplicar selección' }).click();
  await expect(page.locator('#feedback')).toContainText('Revisa la TV');
  expect(lab.model.operations).toHaveLength(0);
  await page.getByRole('button', { name: 'Revisar TV', exact: true }).click();
  await expect(page.locator('#tvStats')).toContainText('768');
  await expect(page.getByLabel('App opcional')).toBeChecked();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Aplicar selección' }).click();
  expect(lab.model.operations).toHaveLength(0);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Aplicar selección' }).click();
  await expect.poll(() => lab.model.operations.length).toBe(1);
  expect(lab.model.operations[0].pkgs).toBe('org.example.optional');
});

test('network naming treats device names as text, and Siri links remain HTTPS', async ({ page, lab }) => {
  await pair(page);
  await page.getByRole('link', { name: 'Mi red', exact: true }).click();
  await expect(page.locator('#deviceList')).toContainText('Tablet');
  page.once('dialog', dialog => dialog.accept('<img src=x onerror=alert(1)>'));
  await page.getByRole('button', { name: 'Nombrar', exact: true }).click();
  await expect(page.locator('#deviceList strong')).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#deviceList img')).toHaveCount(0);
  await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.locator('#pcState')).toContainText('encendido');
  await page.getByRole('button', { name: 'Crear enlace de atajo' }).click();
  await expect(page.locator('#shortcutUrl')).toHaveValue(/^https:\/\//);
  const address = new URL(await page.locator('#shortcutUrl').inputValue());
  expect(address.protocol).toBe('https:');
  expect(address.pathname).toBe('/bridge/api');
  expect(address.searchParams.get('t')).toBe('fixture-shortcut');
});

test('offline reload keeps the shell but neither responses nor deferred commands', async ({ page, context, lab }) => {
  await pair(page); await installed(page);
  await page.getByRole('button', { name: 'Derecha', exact: true }).click();
  await expect.poll(() => lab.model.commands.length).toBe(1);
  await page.getByLabel('Escribe desde aquí.').fill('No reenviar');
  await context.setOffline(true);
  await expect(page.locator('#tvText')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Derecha', exact: true })).toBeDisabled();
  await page.reload();
  await expect(page).toHaveTitle('Luma Remote');
  await expect(page.locator('#notice')).toContainText('Sin conexión');
  const cachedPaths = await page.evaluate(async () => {
    const values = [];
    for (const key of await caches.keys()) values.push(...(await (await caches.open(key)).keys()).map(request => new URL(request.url).pathname));
    return values;
  });
  expect(cachedPaths.length).toBeGreaterThan(10);
  expect(cachedPaths.some(path => path.startsWith('/bridge'))).toBe(false);
  expect(await page.evaluate(async () => { try { await fetch('/bridge/apps?t=fixture-phone'); return true; } catch { return false; } })).toBe(false);
  await context.setOffline(false);
  await expect(page.locator('#connection')).toHaveText('Conectada');
  expect(lab.model.commands).toEqual(['k 22']);
});

test('revoked authorization clears the session instead of reconnecting forever', async ({ page, lab }) => {
  await pair(page);
  lab.model.authorized = false;
  lab.closeSockets();
  await expect(page.locator('#pairing')).toBeVisible();
  await expect(page.locator('#connection')).toHaveText('Sin vincular');
  expect(await page.evaluate(() => localStorage.getItem('luma.v2.session'))).toBeNull();
});

test('touchpad and arrow keys use the live socket', async ({ page, lab }) => {
  await pair(page);
  await page.getByRole('group', { name: 'Superficie táctil del puntero' }).tap();
  await expect.poll(() => lab.model.commands).toContain('c');
  await page.locator('#workspace').focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => lab.model.commands).toContain('k 20');
});

test('static files are isolated from configuration and HTTPS headers are restrictive', async ({ page }) => {
  await installed(page);
  const response = await page.request.get('/');
  expect(response.headers()['content-security-policy']).toContain("default-src 'none'");
  expect(response.headers()['content-security-policy']).not.toContain('unsafe-inline');
  for (const path of ['/server/Caddyfile', '/.git/config', '/.runtime/test-authority/pki/authorities/local/root.key']) expect((await page.request.get(path)).status()).toBe(404);
  expect((await page.request.get('/bridge/apps?t=incorrect')).status()).toBe(403);
});

test('new releases remain waiting until the user accepts them', async ({ page, lab }) => {
  await installed(page);
  try {
    await lab.changeRelease();
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    const update = page.getByRole('button', { name: 'Instalar nueva interfaz' });
    await expect(update).toBeVisible();
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).waiting !== null)).toBe(true);
    await Promise.all([page.waitForEvent('load'), update.click()]);
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('luma-v2-fixture-next'))).toBe(true);
  } finally { await lab.restoreRelease(); }
});

test('navigation fits small phones, tablets and desktop widths', async ({ page }) => {
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Mando', 'Aplicaciones', 'Cuidar la TV', 'Mi red', 'Ajustes']) {
      await page.getByRole('link', { name, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});
