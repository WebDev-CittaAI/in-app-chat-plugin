import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** 32 random bytes nearly always hold about 30 different values. A hand-typed key holds few. */
const MIN_DIFFERENT_BYTES = 16;

/** Encrypts the site secrets that are kept in the database. */
export type SecretBox = {
  /** `boundTo` names what the secret belongs to. Opening it with any other name fails. */
  seal(secret: string, boundTo: string): string;
  open(sealed: string, boundTo: string): string;
};

/** Throws, without repeating the value, unless it is 32 random-looking bytes written as hex. */
export function parseMasterKey(hex: string): Buffer {
  if (!new RegExp(`^[0-9a-f]{${KEY_BYTES * 2}}$`, 'i').test(hex)) {
    throw new Error(`SITE_KEYS_MASTER_KEY must be ${KEY_BYTES * 2} hex characters. Make one with: openssl rand -hex ${KEY_BYTES}`);
  }
  const key = Buffer.from(hex, 'hex');
  if (new Set(key).size < MIN_DIFFERENT_BYTES) {
    throw new Error(`SITE_KEYS_MASTER_KEY is too easy to guess. Make one with: openssl rand -hex ${KEY_BYTES}`);
  }
  return key;
}

export function createSecretBox(masterKey: Buffer): SecretBox {
  return {
    seal(secret, boundTo) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, masterKey, iv, { authTagLength: TAG_BYTES });
      cipher.setAAD(Buffer.from(boundTo));
      const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
      return [VERSION, ...[iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url'))].join('.');
    },
    open(sealed, boundTo) {
      const [version, ...parts] = sealed.split('.');
      if (version !== VERSION || parts.length !== 3) throw new Error('A stored site secret has an unknown format');
      const [iv, tag, data] = parts.map((part) => Buffer.from(part, 'base64url'));
      try {
        const decipher = createDecipheriv(ALGORITHM, masterKey, iv, { authTagLength: TAG_BYTES });
        decipher.setAAD(Buffer.from(boundTo));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
      } catch {
        throw new Error('A stored site secret could not be opened. Is SITE_KEYS_MASTER_KEY the right one?');
      }
    },
  };
}
