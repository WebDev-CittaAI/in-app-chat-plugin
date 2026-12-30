import { expect, it } from 'vitest';
import root from '../../package.json';
import server from '../package.json';

it('the installable package needs the same versions that are tested here', () => {
  const { dotenv: _onlyForTheSeparateServer, ...needed } = server.dependencies;
  expect(root.dependencies).toEqual(needed);
});
