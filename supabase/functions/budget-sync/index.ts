import postgres from 'postgres';

import { createHandler } from './handler.ts';
import type { Accounts } from './handler.ts';

declare const Deno: { env: { get: (name: string) => string | undefined }; serve: (handler: (req: Request) => Promise<Response>) => void };

const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });

const admin = (path: string, init: RequestInit) =>
  fetch(`${url}/auth/v1/admin/${path}`, {
    ...init,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
  });

/** Sign-ups across everyone. The app has no email service, so no address is checked before this. */
const MAX_SIGN_UPS_PER_HOUR = 30;
const CACHE_MS = 30_000;
const known = new Map<string, { user: string; until: number }>();

const accounts: Accounts = {
  async whose(token) {
    const hit = known.get(token);
    if (hit && hit.until > Date.now()) return hit.user;
    known.delete(token);
    // Asking the auth server also catches signed-out sessions and deleted users.
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: serviceKey, Authorization: `Bearer ${token}` } });
    if (res.status >= 500) throw new Error(`Auth answered ${res.status}`);
    if (!res.ok) return null;
    const { id } = (await res.json()) as { id: string };
    if (known.size > 500) known.clear();
    known.set(token, { user: id, until: Date.now() + CACHE_MS });
    return id;
  },
  async create(email, password) {
    const [{ count }] = await sql<[{ count: number }]>`select count(*)::int from auth.users where created_at > now() - interval '1 hour'`;
    if (count >= MAX_SIGN_UPS_PER_HOUR) return { ok: false, status: 429, reason: 'too-many-sign-ups' };
    const res = await admin('users', { method: 'POST', body: JSON.stringify({ email, password, email_confirm: true }) });
    if (res.ok) return { ok: true };
    const { error_code } = (await res.json().catch(() => ({}))) as { error_code?: string };
    if (error_code === 'email_exists') return { ok: false, status: 409, reason: 'email-taken' };
    if (error_code === 'weak_password') return { ok: false, status: 400, reason: 'weak-password' };
    console.error('sign-up', res.status, error_code);
    return { ok: false, status: 400, reason: 'invalid-email' };
  },
  async remove(user) {
    const res = await admin(`users/${user}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`Auth answered ${res.status}`);
    known.clear();
  },
};

Deno.serve(createHandler(sql, accounts));
