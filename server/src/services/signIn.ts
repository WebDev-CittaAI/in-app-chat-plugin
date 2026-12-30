import type { Identity, IdentityVerifier } from '../identity/identity';
import { isOriginAllowed } from '../identity/origins';
import { ChatError } from '../utils/chatError';

export type SignInRules = { verifier: IdentityVerifier; allowLocalOrigins: boolean };
export type Credentials = { token: string | undefined; origin: string | undefined };

/** The one way in, for HTTP requests, live connections and renewed tokens alike. */
export async function signIn(rules: SignInRules, { token, origin }: Credentials): Promise<Identity> {
  const identity = token ? await rules.verifier.verify(token) : null;
  if (!identity) throw new ChatError('UNAUTHORIZED', 'Sign in again');
  if (!isOriginAllowed(origin, { allowed: identity.allowedOrigins, allowLocal: rules.allowLocalOrigins })) {
    throw new ChatError('FORBIDDEN', 'This website address is not allowed to use this chat');
  }
  return identity;
}
