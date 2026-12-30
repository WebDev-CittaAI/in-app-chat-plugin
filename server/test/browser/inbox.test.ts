/// <reference lib="dom" />
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { updateSite } from '../../src/data/siteRepository';
import { createSiteKey } from '../../src/identity/siteTokens';
import { openBrowser } from '../support/browser';
import { ChatHarness, type TestUser } from '../support/chatHarness';
import { Network, Website } from '../support/website';

const chat = new ChatHarness();
let network: Network;
let browser: Browser;
let shop: Website;
let clinic: Website;
let context: BrowserContext;
let problems: string[];
let people = 0;

beforeAll(async () => {
  [browser] = await Promise.all([openBrowser(), chat.start()]);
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
  people += 1;
  shop.agent = { id: `ravi-${people}`, role: 'agent', name: 'Ravi' };
  clinic.agent = { id: `ravi-${people}`, role: 'agent', name: 'Outsider' }; // the same id on purpose
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  problems = [];
  context.on('weberror', (error) => problems.push(error.error().message));
});
afterEach(async () => {
  await context.close();
  chat.disconnectAll();
});

async function visitInbox(website = shop): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${website.url}/staff`);
  await page.locator('.side .note', { hasText: 'Loading' }).waitFor({ state: 'hidden' });
  return page;
}

/** A customer who has written something. Every test has its own, because the site is shared. */
async function customer(text: string): Promise<{ member: TestUser; name: string; conversationId: string }> {
  const member = await chat.connect('site-a', 'member', `asha-${people}-${Math.random().toString(36).slice(2)}`);
  const conversationId = await chat.startConversation(member);
  await member.emit('join-conversation', { conversationId });
  await member.emit('send-message', { conversationId, body: text });
  return { member, name: member.user.name!, conversationId };
}
const row = (page: Page, name: string) => page.locator('.chat', { hasText: name });
const bubble = (page: Page, text: string) => page.locator('.bubble', { hasText: text });
const box = (page: Page) => page.getByRole('textbox', { name: 'Message' });
const tab = (page: Page, name: string) => page.locator('.tab', { hasText: name });
async function answer(page: Page, name: string): Promise<void> {
  await row(page, name).click();
  await page.getByRole('button', { name: 'Answer this customer' }).click();
  await box(page).waitFor();
}
async function write(page: Page, text: string): Promise<void> {
  await box(page).fill(text);
  await box(page).press('Enter');
}

describe('on a website with strict security rules and loud styles', () => {
  it('an agent sees a waiting customer, reads, joins and answers', async () => {
    const page = await visitInbox();
    const { member, name, conversationId } = await customer('Hello <b>there</b>');
    await row(page, name).click();
    await bubble(page, 'Hello <b>there</b>').waitFor();
    await page.locator('.thread .status.online').waitFor();
    await member.emit('typing', { conversationId, isTyping: true });
    await page.locator('.typing', { hasText: 'Typing…' }).waitFor();
    expect(member.received('conversation-read')).toEqual([]); // looking is not reading

    await page.getByRole('button', { name: 'Answer this customer' }).click();
    await member.waitFor('conversation-read');
    await write(page, 'How can I help?');
    const { id: messageId } = await member.waitFor('new-message', (m) => m.body === 'How can I help?');
    await member.emit('message-read', { messageId });
    await page.locator('.tick[title=Read]').waitFor();
    await member.emit('send-message', { conversationId, body: 'My order is late' });
    await bubble(page, 'My order is late').waitFor();
    await member.waitFor('message-read');
    expect(problems).toEqual([]);
  });

  it('the website cannot change how it looks, only its height', async () => {
    const { name } = await customer('Hello');
    const page = await visitInbox();
    const look = await row(page, name).locator('.who').evaluate((e) => {
      const { fontSize, color, letterSpacing, direction } = getComputedStyle(e);
      return { fontSize, color, letterSpacing, direction };
    });
    expect(look).toEqual({ fontSize: '14px', color: 'rgb(23, 26, 33)', letterSpacing: 'normal', direction: 'ltr' });
    expect((await page.locator('in-app-chat-inbox').boundingBox())!.height).toBe(500);
    expect(await page.locator('in-app-chat-inbox').evaluate((e) => e.nextElementSibling!.tagName)).toBe('FOOTER');
  });
});

describe('separation', () => {
  it('an agent of another website with the same user id sees nothing of this one', async () => {
    const page = await visitInbox(clinic);
    const mine = await visitInbox();
    const { name, member, conversationId } = await customer('Only for the shop');
    await answer(mine, name);
    await write(mine, 'Secret answer');
    await member.waitFor('new-message');
    await member.emit('send-message', { conversationId, body: 'Thanks' });
    await bubble(mine, 'Thanks').waitFor();
    for (const filter of ['Waiting', 'Mine', 'All']) {
      await tab(page, filter).click();
      expect(await page.locator('.chat').count()).toBe(0);
    }
    await page.reload();
    await tab(page, 'All').click();
    await page.locator('.side .note', { hasText: 'No customer has written yet' }).waitFor();
  });

  it('a customer who gets hold of the page sees no chats', async () => {
    await customer('Private');
    shop.agent = { id: 'curious', role: 'member', name: 'Curious' };
    const page = await context.newPage();
    await page.goto(`${shop.url}/staff`);
    await page.locator('.problem', { hasText: 'not available' }).waitFor();
    expect(await page.locator('.chat').count()).toBe(0);
  });
});

describe('a team', () => {
  it('sees at once that a colleague has taken a customer', async () => {
    const { name } = await customer('Who will help me?');
    const first = await visitInbox();
    shop.agent = { id: `meera-${people}`, role: 'admin', name: 'Meera' };
    const second = await visitInbox();
    await row(first, name).waitFor();
    await answer(second, name);
    await row(first, name).waitFor({ state: 'detached' });
    await tab(first, 'All').click();
    await row(first, name).locator('.with', { hasText: 'With Meera' }).waitFor();
    await write(second, 'I will');
    await row(first, name).locator('.last', { hasText: 'I will' }).waitFor();
  });

  it('two tabs of one agent agree on what is read', async () => {
    const { member, name, conversationId } = await customer('One');
    const [first, second] = [await visitInbox(), await visitInbox()];
    await answer(first, name);
    await first.locator('.tab', { hasText: 'All' }).click();
    await tab(second, 'Mine').click();
    await row(second, name).locator('.count').waitFor({ state: 'hidden' });
    await member.emit('send-message', { conversationId, body: 'Two' });
    await bubble(first, 'Two').waitFor();
    await row(second, name).locator('.last', { hasText: 'Two' }).waitFor();
  });
});

describe('when the connection is lost', () => {
  it('missed messages arrive, and an answer written offline is sent once', async () => {
    const { member, name, conversationId } = await customer('Before');
    const page = await visitInbox();
    await answer(page, name);
    network.cut();
    await page.locator('.problem', { hasText: 'No connection' }).waitFor();
    await write(page, 'Written offline');
    await member.emit('send-message', { conversationId, body: 'While you were away' }); // not through the cut network
    const late = await customer('New customer meanwhile');
    network.restore();
    await member.waitFor('new-message', (m) => m.body === 'Written offline');
    await bubble(page, 'While you were away').waitFor();
    await tab(page, 'Waiting').click();
    await row(page, late.name).waitFor();
    const { body } = await member.http('GET', `/v1/conversations/${conversationId}/messages`);
    expect(body.data.filter((m: any) => m.body === 'Written offline')).toHaveLength(1);
  });
});

it('shows the list or the chat on a phone, and works with the keyboard', async () => {
  const { name } = await customer('Hello');
  const page = await visitInbox();
  await page.setViewportSize({ width: 390, height: 780 });
  await page.locator('.root.narrow').waitFor();
  await row(page, name).focus();
  await page.keyboard.press('Enter');
  await bubble(page, 'Hello').waitFor();
  expect(await page.locator('.side').isVisible()).toBe(false);
  await page.getByRole('button', { name: 'Back to all chats' }).press('Enter');
  expect(await row(page, name).evaluate((e) => (e.getRootNode() as ShadowRoot).activeElement === e)).toBe(true);
});
