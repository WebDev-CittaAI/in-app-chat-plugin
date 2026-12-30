const encode = (part: object): string =>
  Buffer.from(JSON.stringify(part)).toString('base64url');

/** Looks like a token. The widget never checks the signature, only the server does. */
export function fakeToken(claims: object = {}): string {
  const iat = Math.floor(Date.now() / 1000);
  return `${encode({ alg: 'HS256' })}.${encode({ sub: 'asha', role: 'member', iat, exp: iat + 600, ...claims })}.x`;
}
