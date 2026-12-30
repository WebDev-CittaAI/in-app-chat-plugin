/// <reference lib="dom" />
import { randomUUID } from 'node:crypto';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, expect, inject, it, vi } from 'vitest';
import { mongo } from '../../src/data/mongo';
import { openBrowser } from '../support/browser';
import { HostWebsite } from '../support/hostWebsite';

const mongoUrl = inject('mongoUrlTemplate').replace('DATABASE', `embedded-${randomUUID()}`);
const RULES = "default-src 'none'; script-src 'self'; connect-src 'self'";
const PAGES = {
  '/': '<script src="/chat/widget.js" data-token-url="/chat/token" async></script>',
  '/staff': '<script src="/chat/inbox.js" data-token-url="/chat/token"></script>',
};
let browser: Browser;
let shop: HostWebsite;

/** Everything on one address, with security rules that allow only that address. */
async function start(port = 0): Promise<HostWebsite> {
  const website = new HostWebsite({ mongoUrl });
  Object.assign(website.people, { asha: { id: 5, name: 'Asha' }, ravi: { id: 5, name: 'Ravi', isSupport: true } });
  for (const [path, tag] of Object.entries(PAGES)) {
    website.app.get(path, (_req, res) => void res.set('Content-Security-Policy', RULES).send(`<!doctype html><title>Shop</title><h1>Shop</h1>${tag}`));
  }
  return (await website.start(port)).ready();
}
beforeAll(async () => {
  vi.spyOn(console, 'log').mockReturnValue(undefined);
  [browser, shop] = await Promise.all([openBrowser(), start()]);
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await mongo.connection.dropDatabase();
  await shop?.stop();
});

async function visit(who: string | null, path: string): Promise<Page> {
  const context = await browser.newContext();
  context.setDefaultTimeout(10_000);
  if (who) await context.addCookies([{ name: 'who', value: who, url: shop.url }]);
  const page = await context.newPage();
  await page.goto(shop.url + path);
  return page;
}
async function write(page: Page, text: string): Promise<void> {
  const box = page.getByRole('textbox', { name: 'Message' });
  await box.fill(text);
  await box.press('Enter');
}
const bubble = (page: Page, text: string) => page.locator('.bubble', { hasText: text });

it('customer and support chat on the website itself, also after it restarts', async () => {
  const [asha, ravi] = await Promise.all([visit('asha', '/'), visit('ravi', '/staff')]);
  await asha.locator('.launcher').click();
  await write(asha, 'Hello');
  await ravi.locator('.chat', { hasText: 'Hello' }).click();
  await ravi.locator('.join').click();
  await write(ravi, 'Hi Asha');
  await bubble(asha, 'Hi Asha').waitFor();

  const port = Number(new URL(shop.url).port);
  await shop.stop();
  shop = await start(port);
  await write(asha, 'Still there?');
  await bubble(ravi, 'Still there?').waitFor({ timeout: 20_000 });
}, 45_000);

it('shows nothing to a visitor who is not signed in', async () => {
  const page = await visit(null, '/');
  const refused = page.waitForResponse('**/chat/token');
  await page.reload();
  expect((await refused).status()).toBe(401);
  await page.waitForTimeout(200);
  expect(await page.locator('.launcher').isVisible()).toBe(false);
});
