import jwt from 'jsonwebtoken';

/**
 * What a client website adds to its own backend. It has no code in common with the chat server:
 * this is the same recipe as in STANDALONE.md.
 */
export type SiteKey = { keyId: string; secret: string };
export type WebsiteUser = { id: string | number; role: 'member' | 'agent' | 'admin'; name: string };

export function signChatToken(user: WebsiteUser, { keyId, secret }: SiteKey): string {
  return jwt.sign({ role: user.role, name: user.name }, secret, {
    algorithm: 'HS256',
    keyid: keyId,
    subject: String(user.id),
    audience: 'in-app-chat',
    expiresIn: '10m',
  });
}
