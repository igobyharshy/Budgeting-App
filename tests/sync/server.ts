// The sync function on a local Postgres, for tests. Tokens are user ids.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

import postgres from 'postgres';

import { createHandler } from '../../supabase/functions/budget-sync/handler.ts';

const MIGRATION = join(import.meta.dirname, '../../supabase/migrations/20261224150000_budget_sync.sql');

export async function startSyncServer(databaseUrl: string, port = 0) {
  const sql = postgres(databaseUrl, { onnotice: () => undefined });
  await sql.unsafe(`
    drop schema if exists sync cascade; drop schema if exists auth cascade; create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text);
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;`);
  await sql.unsafe(await readFile(MIGRATION, 'utf8'));

  const handle = createHandler(sql, {
    whose: async token => (await sql`select id from auth.users where id::text = ${token}`)[0]?.id ?? null,
    create: async (email, password) => {
      const made = await sql`insert into auth.users (email, password) values (${email}, ${password}) on conflict do nothing returning id`;
      return made.length ? { ok: true } : { ok: false, status: 409, reason: 'email-taken' };
    },
    remove: async user => void (await sql`delete from auth.users where id = ${user}`),
  });

  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const url = `http://local${req.url}`;
    const headers = new Headers(Object.entries(req.headers).map(([k, v]) => [k, String(v)] as [string, string]));
    let answer: Response;
    if (req.url?.startsWith('/auth/v1/')) {
      // Just enough of Supabase Auth for the app to sign in.
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': '*' };
      const body = chunks.length ? (JSON.parse(Buffer.concat(chunks).toString() || '{}') as Record<string, string>) : {};
      if (req.method === 'OPTIONS') answer = new Response(null, { headers: cors });
      else if (req.url.includes('/token')) {
        const id = body.refresh_token ?? (await sql`select id from auth.users where email = ${body.email ?? ''} and password = ${body.password ?? ''}`)[0]?.id;
        const [user] = id ? await sql`select id, email from auth.users where id::text = ${id}` : [];
        answer = user
          ? Response.json({ access_token: user.id, refresh_token: user.id, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user }, { headers: cors })
          : Response.json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, { status: 400, headers: cors });
      } else answer = Response.json({}, { headers: cors });
    } else {
      answer = await handle(new Request(url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : null }));
    }
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    res.end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise<void>(done => server.listen(port, '127.0.0.1', done));
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}`,
    sql,
    async stop() {
      server.closeAllConnections();
      await new Promise(done => server.close(done));
      await sql.end();
    },
  };
}
