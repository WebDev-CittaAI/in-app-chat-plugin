/// <reference lib="dom" />
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signChatToken } from '../../demo/websiteBackend';
import { switchOffKey } from '../../src/data/siteKeyRepository';
import { updateSite } from '../../src/data/siteRepository';
import { createSiteKey } from '../../src/identity/siteTokens';
import { openBrowser } from '../support/browser';
import { ChatHarness, type TestUser } from '../support/chatHarness';
import { Network, Website } from '../support/website';

const WIDGET_FOLDER = path.join(__dirname, '../../../widget');
const chat = new ChatHarness();
let network: Network;
let browser: Browser;
let shop: Website;
let clinic: Website;
let context: BrowserContext;
let problems: string[];
let people = 0;
/** Below the server's limit for one person writing quickly. */
const MESSAGES_PER_AGENT = 15;

beforeAll(async () => {
  // Built here, so an old file can't make these tests pass.
  const [, opened] = await Promise.all([promisify(execFile)('node', [path.join(WIDGET_FOLDER, 'build.mjs')]), openBrowser(), chat.start()]);
  browser = opened;
  network = new Network(Number(new URL(chat.url).port));
  const chatUrl = await network.start();
  shop = await new Website(chatUrl, await createSiteKey(chat.box, chat.sites.a.id)).start();
  clinic = await new Website(chatUrl, await createSiteKey(chat.box, chat.sites.b.id)).start();
  await updateSite(chat.sites.a.id, { allowedOrigins: [shop.url] });
  await updateSite(chat.sites.b.id, { allowedOrigins: [clinic.url] });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  [shop, clinic, network].forEach((part) => part?.stop());
  await chat.stop();
});

beforeEach(async () => {
  shop.user = clinic.user = { id: `asha-${++people}`, role: 'member', name: 'Asha' };
  context = await browser.newContext();
  context.setDefaultTimeout(5000); // so a failure says which step it was
  problems = [];
  context.on('weberror', (error) => problems.push(error.error().message));
});
afterEach(async () => {
  await context.close();
  chat.disconnectAll();
});

async function visit(website = shop): Promise<Page> {
  const page = await context.newPage();
  await page.goto(website.url);
  return page;
}
const launcher = (page: Page) => page.locator('.launcher');
const bubbles = (page: Page) => page.locator('.bubble');
const box = (page: Page) => page.getByRole('textbox', { name: 'Message' });
async function open(page: Page): Promise<Page> {
  await launcher(page).click();
  await page.locator('.note').waitFor({ state: 'hidden' });
  return page;
}
async function write(page: Page, text: string): Promise<void> {
  await box(page).fill(text);
  await box(page).press('Enter');
}
const shows = (page: Page, text: string) => bubbles(page).filter({ hasText: text }).waitFor();

/** An agent who takes the customer's conversation, like the inbox in step 4 will. */
async function answerAs(site: string): Promise<{ agent: TestUser; conversationId: string }> {
  const agent = await chat.connect(site, 'agent', `agent-${++people}`);
  const { id: conversationId } = (await agent.http('GET', '/v1/conversations?limit=1')).body.data[0];
  await agent.http('POST', `/v1/conversations/${conversationId}/participants`);
  await agent.emit('join-conversation', { conversationId });
  return { agent, conversationId };
}
const say = (agent: TestUser, conversationId: string, body: string) => agent.emit('send-message', { conversationId, body });

describe('on a website with strict security rules and loud styles', () => {
  it('a customer and an agent can chat, with ticks and typing', async () => {
    const page = await open(await visit());
    await write(page, 'Hello <b>there</b>');
    await shows(page, 'Hello <b>there</b>');
    await page.locator('.tick[title=Sent]').waitFor();
    const { agent, conversationId } = await answerAs('site-a');
    await page.locator('.status', { hasText: 'Online' }).waitFor();
    await agent.emit('typing', { conversationId, isTyping: true });
    await page.locator('.typing', { hasText: 'Typing…' }).waitFor();
    await say(agent, conversationId, 'Hi Asha');
    await shows(page, 'Hi Asha');
    await agent.waitFor('message-read'); // the customer has it on screen
    await agent.http('PUT', `/v1/conversations/${conversationId}/read`);
    await page.locator('.tick[title=Read]').waitFor();
    expect(problems).toEqual([]);
  });

  it('neither changes the look of the other', async () => {
    const page = await open(await visit());
    await write(page, 'Hello');
    await page.locator('.tick[title=Sent]').waitFor();
    const look = (selector: string) => page.locator(selector).first().evaluate((e) => {
      const { fontSize, color, opacity, letterSpacing, direction } = getComputedStyle(e);
      return { fontSize, color, opacity, letterSpacing, direction };
    });
    expect(await look('.bubble')).toEqual({ fontSize: '14px', color: 'rgb(255, 255, 255)', opacity: '1', letterSpacing: 'normal', direction: 'ltr' });
    expect(await look('h1')).toMatchObject({ fontSize: '40px', color: 'rgb(255, 0, 0)' });
  });

  it('fills the screen on a phone, and fits next to the page on a computer', async () => {
    const page = await open(await visit());
    const size = async () => page.locator('.panel').boundingBox();
    await expect.poll(size).toMatchObject({ width: 380, height: 604, y: 24 }); // it moves up while opening
    await page.setViewportSize({ width: 375, height: 700 });
    await expect.poll(size).toEqual({ x: 0, y: 0, width: 375, height: 700 });
    expect(await launcher(page).isVisible()).toBe(false);
    await page.getByRole('button', { name: 'Close chat' }).click();
    expect(await launcher(page).isVisible()).toBe(true);
  });
});

describe('sites stay apart', () => {
  it('the same user id on two websites sees only the chat of each website', async () => {
    const atShop = await open(await visit(shop));
    const atClinic = await open(await visit(clinic));
    await write(atShop, 'For the shop');
    await write(atClinic, 'For the clinic');
    await shows(atShop, 'For the shop');
    await shows(atClinic, 'For the clinic');
    const { agent, conversationId } = await answerAs('site-a');
    await say(agent, conversationId, 'From the shop');
    await shows(atShop, 'From the shop');
    await atClinic.reload(); // it opens again by itself, with everything the server gives it
    await shows(atClinic, 'For the clinic');
    expect(await bubbles(atShop).count()).toBe(2);
    expect(await bubbles(atClinic).count()).toBe(1);
  });

  it("a website that uses another site's key shows no chat", async () => {
    const thief = await new Website(new URL(await scriptOf(shop)).origin, shop.key).start();
    thief.user = shop.user;
    const page = await visit(thief);
    const refused = page.waitForEvent('console', (m) => m.text().includes('not allowed to use this chat'));
    await Promise.all([refused, page.reload()]);
    expect(await launcher(page).isVisible()).toBe(false);
    thief.stop();
  });
});

const scriptOf = async (website: Website) => /src="([^"]+)"/.exec(await (await fetch(website.url)).text())![1];

describe('when things change', () => {
  it('nothing is lost or sent twice when the network breaks', async () => {
    const page = await open(await visit());
    await write(page, 'one');
    await shows(page, 'one');
    const { agent, conversationId } = await answerAs('site-a');
    network.cut();
    await page.locator('.status', { hasText: 'No connection' }).waitFor();
    await write(page, 'two');
    await write(page, 'three');
    await say(agent, conversationId, 'while you were away');
    network.restore();
    await expect.poll(() => bubbles(page).filter({ has: page.locator('.tick[title=Sending]') }).count(), { timeout: 10_000 }).toBe(0);
    const stored = (await agent.http('GET', `/v1/conversations/${conversationId}/messages`)).body.data.map((m: any) => m.body);
    expect(stored).toEqual(['one', 'while you were away', 'two', 'three']);
    await expect.poll(() => bubbles(page).count()).toBe(4);
  });

  it('a message is sent even if the customer goes to another page at once', async () => {
    const page = await open(await visit());
    network.cut();
    await write(page, 'one last thing');
    await page.goto(shop.url, { waitUntil: 'commit' });
    network.restore();
    await page.reload();
    await shows(page, 'one last thing');
    await page.locator('.tick[title=Sent]').waitFor();
    expect(await bubbles(page).count()).toBe(1);
  });

  it('stays connected past the end of its first token', async () => {
    shop.sign = (user, { keyId, secret }) =>
      jwt.sign({ role: user.role, name: user.name }, secret, { keyid: keyId, subject: String(user.id), audience: 'in-app-chat', expiresIn: 3 });
    const given = shop.tokensGiven;
    const page = await open(await visit());
    const states: string[] = [];
    await page.exposeFunction('note', (text: string) => states.push(text));
    await page.evaluate(() => {
      const status = document.querySelector('in-app-chat')!.shadowRoot!.querySelector('.status')!;
      new MutationObserver(() => (window as any).note(status.textContent)).observe(status, { childList: true });
    });
    await expect.poll(() => shop.tokensGiven - given, { timeout: 10_000 }).toBeGreaterThanOrEqual(4);
    shop.sign = signChatToken;
    expect(states).toEqual([]);
    await write(page, 'still here');
    await shows(page, 'still here');
  });

  it('moves to the new key when the old one is switched off', async () => {
    const page = await open(await visit());
    const old = shop.key;
    shop.key = await createSiteKey(chat.box, chat.sites.a.id);
    await switchOffKey(chat.sites.a.id, old.keyId);
    await page.locator('.status', { hasText: 'No connection' }).waitFor();
    await page.locator('.status', { hasText: 'Write to us' }).waitFor();
    await write(page, 'new key');
    await shows(page, 'new key');
  });

  it('shows nothing to visitors who are not signed in', async () => {
    shop.user = null;
    const page = await context.newPage();
    await Promise.all([page.waitForResponse('**/chat-token'), page.goto(shop.url)]);
    expect(await launcher(page).isVisible()).toBe(false);
  });

  it('two tabs share one conversation, also when both start it at once', async () => {
    const [one, two] = [await open(await visit()), await open(await visit())];
    await Promise.all([write(one, 'from one'), write(two, 'from two')]);
    for (const page of [one, two]) await expect.poll(() => bubbles(page).count()).toBe(2);
  });
});

describe('unread messages and history', () => {
  it('counts what arrives while closed, until it is opened', async () => {
    const page = await open(await visit());
    await write(page, 'Hello');
    await shows(page, 'Hello');
    await page.keyboard.press('Escape');
    const { agent, conversationId } = await answerAs('site-a');
    await say(agent, conversationId, 'one');
    await say(agent, conversationId, 'two');
    await page.locator('.badge', { hasText: '2' }).waitFor();
    await page.reload();
    await page.locator('.badge', { hasText: '2' }).waitFor();
    await open(page);
    await agent.waitFor('conversation-read');
    await page.reload();
    await page.locator('.composer').waitFor(); // it was left open
    await page.keyboard.press('Tab');
    expect(await page.locator('.badge').isVisible()).toBe(false);
  });

  it('goes back through old messages without jumping', async () => {
    const page = await open(await visit());
    await write(page, 'message 100');
    await shows(page, 'message 100');
    let { agent, conversationId } = await answerAs('site-a');
    for (let i = 101; i < 170; i += 1) {
      if (i % MESSAGES_PER_AGENT === 0) ({ agent } = await answerAs('site-a'));
      await say(agent, conversationId, `message ${i}`);
    }
    await page.reload();
    await shows(page, 'message 169');
    expect(await bubbles(page).count()).toBe(50);
    const oldest = bubbles(page).first();
    const button = page.getByRole('button', { name: 'Show earlier messages' });
    await button.scrollIntoViewIfNeeded();
    const text = (await oldest.textContent())!;
    const before = (await oldest.boundingBox())!.y;
    await button.click();
    await expect.poll(() => bubbles(page).count()).toBe(70);
    const after = (await bubbles(page).filter({ hasText: 'message 120' }).boundingBox())!.y;
    expect(text).toContain('message 120');
    expect(Math.abs(after - before)).toBeLessThan(2);
  });
});
