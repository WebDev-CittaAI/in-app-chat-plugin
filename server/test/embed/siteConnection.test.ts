import { randomUUID } from 'node:crypto';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { expect, inject, it, vi } from 'vitest';
import { mongo } from '../../src/data/mongo';
import { connectSite } from '../../src/embed/siteConnection';

it('keeps trying while the database is away, and says "try again" until then', async () => {
  vi.spyOn(console, 'log').mockReturnValue(undefined);
  const real = new URL(inject('mongoUrlTemplate').replace('DATABASE', `late-${randomUUID()}`));
  const gate = net.createServer((client) => {
    const target = net.connect(Number(real.port), real.hostname);
    client.pipe(target).pipe(client);
    for (const end of [client, target]) end.on('error', () => (client.destroy(), target.destroy()));
  });
  await new Promise<void>((resolve) => gate.listen(0, '127.0.0.1', resolve));
  const { port } = gate.address() as AddressInfo;
  await new Promise((resolve) => gate.close(resolve));

  const mongoUrl = `mongodb://127.0.0.1:${port}${real.pathname}?directConnection=true&serverSelectionTimeoutMS=200`;
  const site = connectSite({ mongoUrl, website: 'shop', retryMs: 50 });
  await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith(expect.stringContaining('no database'), expect.anything()), 3000);
  expect(() => site.currentSite()).toThrow(expect.objectContaining({ code: 'SERVER_ERROR' }));

  await new Promise<void>((resolve) => gate.listen(port, '127.0.0.1', resolve));
  await vi.waitFor(() => expect(site.currentSite()).toMatch(/^[0-9a-f]{24}$/), 5000);
  await mongo.connection.dropDatabase();
  await site.close();
  gate.close();
});

it('stops trying when it is closed', async () => {
  const site = connectSite({ mongoUrl: 'mongodb://127.0.0.1:1/x?serverSelectionTimeoutMS=50', website: 'shop', retryMs: 20 });
  await site.close();
  vi.mocked(console.error).mockClear();
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(console.error).not.toHaveBeenCalled();
});
