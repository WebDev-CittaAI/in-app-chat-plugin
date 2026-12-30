import http from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { readOptions, type AddChatOptions } from '../../src/embed/options';

afterEach(() => vi.unstubAllEnvs());
const good: AddChatOptions = { app: { use: () => undefined }, server: http.createServer(), mongoUrl: 'mongodb://u:hidden@db/x', getUser: () => null };

it('needs only four things', () => {
  expect(readOptions(good)).toMatchObject({ path: '/chat', allowedOrigins: [], website: 'website' });
});

it.each<[string, object, string]>([
  ['no app', { app: undefined }, '"app" must be your Express app'],
  ['the app as server', { server: () => undefined }, '"server" must be the HTTP server'],
  ['no database', { mongoUrl: undefined }, '"mongoUrl" is missing'],
  ['another kind of database', { mongoUrl: 'postgres://u:hidden@db/x' }, '"mongoUrl" must start with mongodb://'],
  ['no getUser', { getUser: undefined }, '"getUser" must be a function'],
  ['a wrong path', { path: 'chat/' }, '"path" must look like'],
  ['the whole website as path', { path: '/' }, '"path" must look like'],
  ['a wrong name', { website: 'My Shop' }, '"website" may only have'],
  ['any address', { allowedOrigins: ['*'] }, 'wildcards are not allowed'],
])('explains %s, without repeating the database address', (_name, wrong, message) => {
  const read = () => readOptions({ ...good, ...wrong } as AddChatOptions);
  expect(read).toThrow(message);
  expect(read).not.toThrow('hidden');
});

it('allows pages on localhost, but not in production', () => {
  const options = { ...good, allowedOrigins: ['http://localhost:5173'] };
  expect(readOptions(options).allowedOrigins).toEqual(['http://localhost:5173']);
  vi.stubEnv('NODE_ENV', 'production');
  expect(() => readOptions(options)).toThrow('localhost');
});
