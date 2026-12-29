import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { startSyncServer } from './server.ts';

// Needs a Postgres it may wipe: TEST_DATABASE_URL=postgres://… npm run test:sync
const database = process.env.TEST_DATABASE_URL;

describe.skipIf(!database)('two devices and the sync function', () => {
  let server: Awaited<ReturnType<typeof startSyncServer>>;
  let base = '';
  let asha = '';
  let ravi = '';
  let group = '';
  const devices: ChildProcess[] = [];

  const answer = (child: ChildProcess) =>
    new Promise<unknown>((resolve, reject) =>
      child.once('message', (m: { value?: unknown; error?: string }) => (m.error ? reject(new Error(m.error)) : resolve(m.value))),
    );
  async function device(token: string) {
    const dir = await mkdtemp(join(tmpdir(), 'device-'));
    const child = fork(join(import.meta.dirname, 'device.mjs'), [dir, base, token], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      // The engine syncs differently when it thinks it is under its own tests.
      env: { ...process.env, NODE_ENV: 'production' },
    });
    child.once('exit', () => void rm(dir, { recursive: true, force: true }));
    devices.push(child);
    await answer(child);
    return (action: string, ...args: unknown[]) => {
      const reply = answer(child);
      child.send({ action, args });
      return reply;
    };
  }
  const post = (path: string, body: object, token?: string) =>
    fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'x-actual-token': token } : {}) }, body: JSON.stringify(body) });
  const userId = async (email: string) => String((await server.sql`select id from auth.users where email = ${email}`)[0]!.id);

  beforeAll(async () => {
    server = await startSyncServer(database!);
    base = `${server.url}/functions/v1/budget-sync`;
  });
  afterAll(async () => {
    devices.forEach(d => d.kill());
    await server?.stop();
  });

  test('signing up checks the email and password', async () => {
    expect((await post('/account/create', { email: 'nope', password: 'long enough' })).status).toBe(400);
    expect((await post('/account/create', { email: 'asha@example.com', password: 'short' })).status).toBe(400);
    expect((await post('/account/create', { email: 'Asha@example.com', password: 'long enough' })).status).toBe(200);
    expect((await post('/account/create', { email: 'asha@example.com', password: 'long enough' })).status).toBe(409);
    expect((await post('/account/create', { email: 'ravi@example.com', password: 'long enough' })).status).toBe(200);
    asha = await userId('asha@example.com');
    ravi = await userId('ravi@example.com');
  });

  test('changes made apart meet on both devices', async () => {
    const phone = await device(asha);
    group = (await phone('create')) as string;
    const laptop = await device(asha);
    await laptop('download', group);

    await phone('add', -24000);
    await laptop('assign', 100000);
    await laptop('add', -5000);
    await phone('sync');
    await laptop('sync');
    await phone('sync');
    await laptop('sync');
    const both = { cash: -29000, budgeted: 100000, spent: -29000, balance: 71000 };
    expect(await phone('look')).toEqual(both);
    expect(await laptop('look')).toEqual(both);

    // A third device starts from the old upload and catches up on messages.
    const tablet = await device(asha);
    await tablet('download', group);
    await tablet('sync');
    expect(await tablet('look')).toEqual(both);
  }, 60_000);

  test('someone else cannot see, read or change the budget', async () => {
    const stranger = await device(ravi);
    expect(await stranger('files')).toBe(0);
    await expect(stranger('download', group)).rejects.toThrow();
    const [{ id }] = await server.sql`select id from sync.budget_files` as unknown as [{ id: string }];
    const headers = { 'x-actual-token': ravi, 'x-actual-file-id': id };
    expect((await fetch(`${base}/sync/download-user-file`, { headers })).status).toBe(403);
    expect((await fetch(`${base}/sync/get-user-file-info`, { headers })).status).toBe(403);
    expect((await post('/sync/delete-user-file', { fileId: id }, ravi)).status).toBe(403);
    expect((await post('/sync/reset-user-file', { fileId: id }, ravi)).status).toBe(403);
    expect((await fetch(`${base}/sync/upload-user-file`, { method: 'POST', headers: { ...headers, 'x-actual-name': 'x' }, body: 'x' })).status).toBe(403);
    expect((await fetch(`${base}/sync/list-user-files`)).status).toBe(401);
    expect((await fetch(`${base}/sync/list-user-files`, { headers: { 'x-actual-token': 'made up' } })).status).toBe(401);
  }, 30_000);

  test('deleting the account deletes the budget', async () => {
    expect((await post('/account/delete', {}, asha)).status).toBe(200);
    for (const table of ['budget_files', 'groups', 'messages']) {
      expect((await server.sql`select count(*)::int from ${server.sql(`sync.${table}`)}`)[0]!.count).toBe(0);
    }
  });
});
