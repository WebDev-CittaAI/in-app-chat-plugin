import { chromium, type Browser } from 'playwright-core';

/** The installed Google Chrome, or the browser from `npx playwright-core install chromium`. */
export async function openBrowser(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    return chromium.launch(); // its error says how to install one
  }
}
