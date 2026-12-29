// The part of Actual's sync server that this app needs, on Postgres.
// Paths, headers and answers follow actualbudget/actual (MIT), packages/sync-server,
// so Actual's own engine can talk to it unchanged.
import {
  create,
  fromBinary,
  merkle,
  MessageEnvelopeSchema,
  SyncRequestSchema,
  SyncResponseSchema,
  Timestamp,
  toBinary,
} from '@actual-app/crdt';
import type { Sql } from 'postgres';

export type Accounts = {
  /** The user a token belongs to, or null when it is not valid any more. */
  whose: (token: string) => Promise<string | null>;
  create: (email: string, password: string) => Promise<{ ok: true } | { ok: false; status: number; reason: string }>;
  remove: (userId: string) => Promise<void>;
};

type FileRow = {
  id: string;
  owner: string;
  group_id: string | null;
  name: string;
  encrypt_meta: string | null;
  encrypt_key_id: string | null;
  encrypt_salt: string | null;
  encrypt_test: string | null;
};

const MAX_BODY = 20 * 1024 * 1024;
const MAX_FILES = 5;
/** Later messages would break sync on the user's other devices. */
const MAX_CLOCK_DRIFT_MS = 5 * 60 * 1000;
const INSERT_CHUNK = 2000;
const FILE_COLUMNS = ['id', 'owner', 'group_id', 'name', 'encrypt_meta', 'encrypt_key_id', 'encrypt_salt', 'encrypt_test'];

const CORS = {
  // Requests carry a token, never a cookie, so any origin may ask.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'content-type, authorization, apikey, x-client-info, x-actual-token, x-actual-file-id, x-actual-name, x-actual-format, x-actual-group-id, x-actual-encrypt-meta',
  'Access-Control-Max-Age': '86400',
};

/** An answer that ends the request early. */
class Refusal extends Error {
  status: number;
  body: string | object;
  constructor(status: number, body: string | object) {
    super(typeof body === 'string' ? body : 'refused');
    this.status = status;
    this.body = body;
  }
}

const reply = (body: string | object, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json' },
  });
const binary = (body: Uint8Array, type: string) =>
  new Response(new Uint8Array(body), { headers: { ...CORS, 'Content-Type': type } });
const ok = (data?: object) => reply(data ? { status: 'ok', data } : { status: 'ok' });

async function readBody(req: Request): Promise<Uint8Array> {
  if (Number(req.headers.get('content-length')) > MAX_BODY) throw new Refusal(413, 'too-large');
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length > MAX_BODY) throw new Refusal(413, 'too-large');
  return body;
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(await readBody(req)));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch (error) {
    if (error instanceof Refusal) throw error;
    throw new Refusal(400, 'invalid-json');
  }
}

export function createHandler(sql: Sql, accounts: Accounts) {
  async function signedIn(token: unknown): Promise<string> {
    const user = typeof token === 'string' && token ? await accounts.whose(token) : null;
    if (!user) throw new Refusal(401, { status: 'error', reason: 'unauthorized', details: 'token-not-found' });
    return user;
  }

  async function ownFile(id: unknown, user: string, missing: string | object = 'file-not-found'): Promise<FileRow> {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Refusal(400, 'invalid fileId');
    const [file] = await sql<FileRow[]>`select ${sql(FILE_COLUMNS)} from sync.budget_files where id = ${id}`;
    if (!file) throw new Refusal(400, missing);
    if (file.owner !== user) throw new Refusal(403, 'file-access-not-allowed');
    return file;
  }

  async function sync(req: Request) {
    const user = await signedIn(req.headers.get('x-actual-token'));
    let request;
    try {
      request = fromBinary(SyncRequestSchema, await readBody(req));
    } catch (error) {
      if (error instanceof Refusal) throw error;
      throw new Refusal(400, { status: 'error', reason: 'invalid-request' });
    }
    const { since, messages } = request;
    if (!since) throw new Refusal(422, { status: 'error', reason: 'unprocessable-entity', details: 'since-required' });
    if (!request.fileId) throw new Refusal(400, 'file-not-found');
    const file = await ownFile(request.fileId, user);
    // Reset on another device: this one has to download the budget again.
    if (!file.group_id) throw new Refusal(400, 'file-needs-upload');
    if (request.groupId !== file.group_id) throw new Refusal(400, 'file-has-reset');
    if ((request.keyId || null) !== file.encrypt_key_id) throw new Refusal(400, 'file-has-new-key');

    const result = await sql.begin(async tx => {
      const [group] = await tx<{ merkle: string }[]>`select merkle from sync.groups where id = ${file.group_id} for update`;
      if (!group) throw new Refusal(400, 'file-has-reset');
      // Read before writing, so a device is not sent its own messages back.
      const unseen = await tx<{ timestamp: string; is_encrypted: boolean; content: Uint8Array }[]>`
        select timestamp, is_encrypted, content from sync.messages
        where group_id = ${file.group_id} and timestamp > ${since} order by timestamp`;

      let trie = JSON.parse(group.merkle) as merkle.TrieNode;
      for (let i = 0; i < messages.length; i += INSERT_CHUNK) {
        const rows = messages.slice(i, i + INSERT_CHUNK).map(m => ({
          group_id: file.group_id!, timestamp: m.timestamp, is_encrypted: m.isEncrypted, content: m.content,
        }));
        const added = await tx<{ timestamp: string }[]>`
          insert into sync.messages ${tx(rows, 'group_id', 'timestamp', 'is_encrypted', 'content')}
          on conflict do nothing returning timestamp`;
        for (const { timestamp } of added) {
          const parsed = Timestamp.parse(timestamp);
          if (!parsed) throw new Refusal(400, 'invalid-timestamp');
          if (parsed.millis() - Date.now() > MAX_CLOCK_DRIFT_MS) throw new Refusal(400, 'clock-drift');
          trie = merkle.insert(trie, parsed);
        }
      }
      trie = merkle.prune(trie);
      const stored = JSON.stringify(trie);
      if (messages.length) await tx`update sync.groups set merkle = ${stored} where id = ${file.group_id}`;
      return { stored, unseen };
    });

    const response = create(SyncResponseSchema, {
      merkle: result.stored,
      messages: result.unseen.map(m =>
        create(MessageEnvelopeSchema, { timestamp: m.timestamp, isEncrypted: m.is_encrypted, content: new Uint8Array(m.content) }),
      ),
    });
    return binary(toBinary(SyncResponseSchema, response), 'application/actual-sync');
  }

  async function upload(req: Request) {
    const user = await signedIn(req.headers.get('x-actual-token'));
    const id = req.headers.get('x-actual-file-id') ?? '';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Refusal(400, 'invalid fileId');
    let name: string;
    let keyId: string | null;
    const encryptMeta = req.headers.get('x-actual-encrypt-meta');
    try {
      name = decodeURIComponent(req.headers.get('x-actual-name') ?? '').slice(0, 200);
      keyId = encryptMeta ? ((JSON.parse(encryptMeta) as { keyId?: string }).keyId ?? null) : null;
    } catch {
      throw new Refusal(400, 'invalid headers');
    }
    if (!name) throw new Refusal(400, 'single x-actual-name is required');
    const groupId = req.headers.get('x-actual-group-id');
    const version = Number(req.headers.get('x-actual-format')) || null;
    const contents = await readBody(req);
    if (!contents.length) throw new Refusal(400, 'empty-file');

    const newGroup = await sql.begin(async tx => {
      const [file] = await tx<FileRow[]>`
        select ${tx(FILE_COLUMNS)} from sync.budget_files where id = ${id} for update`;
      if (file && file.owner !== user) throw new Refusal(403, 'file-access-not-allowed');
      if (file) {
        if (groupId !== file.group_id) throw new Refusal(400, 'file-has-reset');
        if (keyId !== file.encrypt_key_id) throw new Refusal(400, 'file-has-new-key');
      } else {
        const [{ count }] = await tx<[{ count: number }]>`select count(*)::int from sync.budget_files where owner = ${user}`;
        if (count >= MAX_FILES) throw new Refusal(400, 'too-many-files');
      }
      const group = file?.group_id ?? crypto.randomUUID();
      await tx`
        insert into sync.budget_files (id, owner, group_id, name, sync_version, encrypt_meta, contents)
        values (${id}, ${user}, ${group}, ${name}, ${version}, ${encryptMeta}, ${contents})
        on conflict (id) do update set group_id = excluded.group_id, name = excluded.name,
          sync_version = excluded.sync_version, encrypt_meta = excluded.encrypt_meta,
          contents = excluded.contents, updated_at = now()
        where budget_files.owner = excluded.owner`;
      await tx`insert into sync.groups (id, file_id) values (${group}, ${id}) on conflict do nothing`;
      return group;
    });
    return reply({ status: 'ok', groupId: newGroup });
  }

  const describe = (f: FileRow) => ({
    deleted: 0, fileId: f.id, groupId: f.group_id, name: f.name, encryptKeyId: f.encrypt_key_id, owner: f.owner, usersWithAccess: [],
  });

  async function getRoutes(path: string, req: Request) {
    const user = await signedIn(req.headers.get('x-actual-token'));
    const fileId = req.headers.get('x-actual-file-id');
    switch (path) {
      case '/account/validate':
        return ok({ validated: true, userId: user, permission: 'BASIC', loginMethod: 'password' });
      case '/sync/list-user-files': {
        const files = await sql<FileRow[]>`select ${sql(FILE_COLUMNS)} from sync.budget_files where owner = ${user} order by updated_at desc`;
        return ok(files.map(describe));
      }
      case '/sync/get-user-file-info': {
        const file = await ownFile(fileId, user, { status: 'error', reason: 'file-not-found' });
        return ok({ ...describe(file), encryptMeta: file.encrypt_meta ? JSON.parse(file.encrypt_meta) : null });
      }
      case '/sync/download-user-file': {
        const file = await ownFile(fileId, user, 'User or file not found');
        const [row] = await sql<[{ contents: Uint8Array }]>`select contents from sync.budget_files where id = ${file.id}`;
        return binary(row.contents, 'application/octet-stream');
      }
    }
    throw new Refusal(404, 'not-found');
  }

  async function postRoutes(path: string, req: Request) {
    if (path === '/sync/sync') return sync(req);
    if (path === '/sync/upload-user-file') return upload(req);

    const body = await readJson(req);
    if (path === '/account/create') {
      const { email, password } = body;
      if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email)) throw new Refusal(400, { reason: 'invalid-email' });
      if (typeof password !== 'string' || password.length < 8) throw new Refusal(400, { reason: 'weak-password' });
      const made = await accounts.create(email.trim().toLowerCase(), password);
      return made.ok ? ok() : reply({ reason: made.reason }, made.status);
    }

    const user = await signedIn(body.token ?? req.headers.get('x-actual-token'));
    switch (path) {
      case '/account/delete':
        // The user's budgets go with the account (on delete cascade).
        await accounts.remove(user);
        return ok();
      case '/sync/user-get-key': {
        const file = await ownFile(body.fileId, user);
        return ok({ id: file.encrypt_key_id, salt: file.encrypt_salt, test: file.encrypt_test });
      }
      case '/sync/reset-user-file': {
        const file = await ownFile(body.fileId, user, 'User or file not found');
        await sql.begin(async tx => {
          await tx`update sync.budget_files set group_id = null where id = ${file.id}`;
          await tx`delete from sync.groups where file_id = ${file.id}`;
        });
        return ok();
      }
      case '/sync/update-user-filename': {
        const file = await ownFile(body.fileId, user);
        if (typeof body.name !== 'string' || !body.name.trim()) throw new Refusal(400, 'invalid name');
        await sql`update sync.budget_files set name = ${body.name.slice(0, 200)} where id = ${file.id}`;
        return ok();
      }
      case '/sync/delete-user-file': {
        const file = await ownFile(body.fileId, user);
        await sql`delete from sync.budget_files where id = ${file.id}`;
        return ok();
      }
    }
    throw new Refusal(404, 'not-found');
  }

  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    // Supabase serves the function at /budget-sync/…
    const path = new URL(req.url).pathname.replace(/^\/(functions\/v1\/)?budget-sync/, '');
    try {
      if (req.method === 'GET') return await getRoutes(path, req);
      if (req.method === 'POST') return await postRoutes(path, req);
      return reply('method-not-allowed', 405);
    } catch (error) {
      if (error instanceof Refusal) return reply(error.body, error.status);
      console.error(path, error);
      return reply({ status: 'error', reason: 'internal-error' }, 500);
    }
  };
}
