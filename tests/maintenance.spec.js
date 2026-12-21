import { test, expect, pair } from './lab.js';

test.beforeEach(async ({ page, lab }) => { lab.reset(); await page.goto('/'); await pair(page); await page.getByRole('link', { name: 'Cuidar la TV', exact: true }).click(); });

test('failed maintenance invalidates its review instead of allowing a blind retry', async ({ page }) => {
  await page.getByRole('button', { name: 'Revisar TV', exact: true }).click();
  await expect(page.getByLabel('App opcional')).toBeChecked();
  let changes = 0;
  await page.route('**/bridge/opt?*', route => {
    if (new URL(route.request().url()).searchParams.get('do') !== 'aplicar') return route.continue();
    changes++;
    return route.fulfill({ status: 503, body: 'Temporarily unavailable' });
  });
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Aplicar selección' }).click();
  await expect(page.locator('#feedback')).toContainText('503');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Aplicar selección' }).click();
  await expect(page.locator('#feedback')).toContainText('Revisa la TV');
  expect(changes).toBe(1);
});

test('a review in flight locks the whole maintenance form', async ({ page }) => {
  await page.getByRole('button', { name: 'Revisar TV', exact: true }).click();
  await expect(page.getByLabel('App opcional')).toBeChecked();
  let release, intercepted = false;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/bridge/opt?*', async route => {
    if (new URL(route.request().url()).searchParams.get('do') === 'lista') { intercepted = true; await gate; }
    await route.continue();
  });
  try {
    await page.getByRole('button', { name: 'Revisar TV', exact: true }).click();
    await expect.poll(() => intercepted).toBe(true);
    await expect(page.getByRole('button', { name: 'Aplicar selección' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Limpiar caché' })).toBeDisabled();
  } finally { release(); }
  await expect(page.getByRole('button', { name: 'Aplicar selección' })).toBeEnabled();
});

test('live TV status cannot re-enable another maintenance action mid-operation', async ({ page, lab }) => {
  let finish, intercepted = false;
  const gate = new Promise(resolve => { finish = resolve; });
  await page.route('**/bridge/opt?*', async route => {
    if (new URL(route.request().url()).searchParams.get('do') !== 'cache') return route.continue();
    intercepted = true;
    await gate;
    await route.fulfill({ status: 200, body: 'CACHE|12\n' });
  });
  try {
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Limpiar caché' }).click();
    await expect.poll(() => intercepted).toBe(true);
    lab.broadcast({ awake: false, adb: 'ok' });
    await expect(page.locator('#connection')).toHaveText('TV en reposo');
    await expect(page.getByRole('button', { name: 'Aplicar selección' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Deshacer cambios' })).toBeDisabled();
  } finally { finish(); }
  await expect(page.locator('#feedback')).toContainText('terminó');
});

test('an unrecognized maintenance response is not presented as success', async ({ page }) => {
  await page.route('**/bridge/opt?*', route => route.fulfill({ status: 200, body: 'Unexpected server output' }));
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Limpiar caché' }).click();
  await expect(page.locator('#feedback')).toContainText('no confirmó el resultado');
});
