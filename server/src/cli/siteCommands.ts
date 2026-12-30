import { parseArgs } from 'node:util';
import { listKeys, switchOffKey } from '../data/siteKeyRepository';
import { createSite, findSiteBySlug, updateSite, type Site } from '../data/siteRepository';
import { isDuplicateKey } from '../data/mongoErrors';
import { parseOrigin } from '../identity/origins';
import { createSecretBox } from '../identity/secretBox';
import { createSiteKey } from '../identity/siteTokens';

export type ToolSettings = { masterKey: Buffer | null; allowLocalOrigins: boolean };
type Options = { site?: string; name?: string; key?: string; origin?: string[] };
type Command = { usage: string; run(options: Options, settings: ToolSettings): Promise<string> };

/** A mistake by the person typing: the message is enough, no technical details. */
export class UsageError extends Error {}

function required(options: Options, field: 'site' | 'name' | 'key'): string {
  const value = options[field]?.trim();
  if (!value) throw new UsageError(`--${field} is missing`);
  return value;
}

async function requireSite(options: Options): Promise<Site> {
  const slug = required(options, 'site');
  const site = await findSiteBySlug(slug);
  if (!site) throw new UsageError(`There is no site "${slug}"`);
  return site;
}

function readOrigins({ origin = [] }: Options, { allowLocalOrigins }: ToolSettings): string[] {
  try {
    return [...new Set(origin.map((text) => parseOrigin(text, { allowLocal: allowLocalOrigins })))];
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
}

const describeOrigins = (origins: string[]): string =>
  origins.length ? origins.map((o) => `  ${o}`).join('\n') : '  none, so no browser can use this site yet';

async function setActive(options: Options, isActive: boolean): Promise<string> {
  const site = await requireSite(options);
  await updateSite(site.id, { isActive });
  return isActive
    ? `Site "${site.slug}" is on again.`
    : `Site "${site.slug}" is switched off. Open connections close within a minute.`;
}

const COMMANDS: Record<string, Command> = {
  'create-site': {
    usage: '--site my-shop --name "My Shop" [--origin https://shop.example.com]...',
    async run(options, settings) {
      const allowedOrigins = readOrigins(options, settings);
      const slug = required(options, 'site');
      try {
        const site = await createSite({ slug, name: required(options, 'name'), allowedOrigins });
        return `Created site "${site.slug}". Allowed addresses:\n${describeOrigins(allowedOrigins)}`;
      } catch (err) {
        if (isDuplicateKey(err)) throw new UsageError(`Site "${slug}" already exists`);
        if ((err as Error).name === 'ValidationError') throw new UsageError((err as Error).message);
        throw err;
      }
    },
  },
  'set-origins': {
    usage: '--site my-shop --origin https://shop.example.com [--origin ...]   (replaces the whole list)',
    async run(options, settings) {
      const allowedOrigins = readOrigins(options, settings);
      if (allowedOrigins.length === 0) throw new UsageError('--origin is missing');
      const site = await requireSite(options);
      await updateSite(site.id, { allowedOrigins });
      return `Allowed addresses for "${site.slug}":\n${describeOrigins(allowedOrigins)}`;
    },
  },
  'create-key': {
    usage: '--site my-shop',
    async run(options, { masterKey }) {
      if (!masterKey) throw new UsageError('SITE_KEYS_MASTER_KEY is not set');
      const site = await requireSite(options);
      const { keyId, secret } = await createSiteKey(createSecretBox(masterKey), site.id);
      return [
        `New key for "${site.slug}". The secret is shown only this once. Keep it on the website's`,
        'backend, never in a web page, a repository or a chat message.',
        `  Key id: ${keyId}`,
        `  Secret: ${secret}`,
      ].join('\n');
    },
  },
  'list-keys': {
    usage: '--site my-shop',
    async run(options) {
      const site = await requireSite(options);
      const lines = (await listKeys(site.id)).map(({ keyId, createdAt, switchedOffAt }) => {
        const state = switchedOffAt ? `switched off ${switchedOffAt.toISOString()}` : 'working';
        return `  ${keyId}  created ${createdAt.toISOString()}  ${state}`;
      });
      return [`Keys of "${site.slug}"${site.isActive ? '' : ' (site is switched off)'}:`, ...(lines.length ? lines : ['  none'])].join('\n');
    },
  },
  'switch-off-key': {
    usage: '--site my-shop --key key_...   (this can not be undone)',
    async run(options) {
      const keyId = required(options, 'key');
      const site = await requireSite(options);
      if (!(await switchOffKey(site.id, keyId))) throw new UsageError(`"${site.slug}" has no working key "${keyId}"`);
      return `Key ${keyId} is switched off. Open connections using it close within a minute.`;
    },
  },
  'switch-off-site': { usage: '--site my-shop', run: (options) => setActive(options, false) },
  'switch-on-site': { usage: '--site my-shop', run: (options) => setActive(options, true) },
};

export const helpText = (): string =>
  ['Usage: npm run sites -- <command> [options]', '', ...Object.entries(COMMANDS).map(([name, { usage }]) => `  ${name} ${usage}`)].join('\n');

function readOptions(args: string[]): Options {
  try {
    const text = { type: 'string' } as const;
    return parseArgs({ args, options: { site: text, name: text, key: text, origin: { type: 'string', multiple: true } } }).values;
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
}

/** Runs one command and returns what to show. Throws UsageError for a typing mistake. */
export async function runSiteCommand([name = '', ...args]: string[], settings: ToolSettings): Promise<string> {
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) throw new UsageError(helpText());
  return command.run(readOptions(args), settings);
}
