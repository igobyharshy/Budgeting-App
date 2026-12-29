// Signing in with Supabase Auth, over its plain HTTP API.
import { SUPABASE_KEY, SUPABASE_URL, SYNC_URL } from '../app.config';

export type Session = { token: string; refresh: string; expiresAt: number; email: string };
export type AuthProblem =
  | 'wrong-password' | 'email-taken' | 'invalid-email' | 'weak-password' | 'too-many-sign-ups' | 'offline' | 'signed-out' | 'unknown';

export class AuthError extends Error {
  problem: AuthProblem;
  constructor(problem: AuthProblem) {
    super(problem);
    this.problem = problem;
  }
}

const KEY = 'session';
type TokenAnswer = { access_token: string; refresh_token: string; expires_at?: number; expires_in: number; user: { email?: string } };

async function call(url: string, init: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new AuthError('offline');
  }
  if (res.status >= 500) throw new AuthError('offline');
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

const auth = (path: string, body: object, token?: string, method = 'POST') =>
  call(`${SUPABASE_URL}/auth/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

function keep(answer: TokenAnswer, email: string): Session {
  const session: Session = {
    token: answer.access_token,
    refresh: answer.refresh_token,
    expiresAt: (answer.expires_at ?? Date.now() / 1000 + answer.expires_in) * 1000,
    email: answer.user.email ?? email,
  };
  localStorage.setItem(KEY, JSON.stringify(session));
  return session;
}

export function savedSession(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}
export const forgetSession = () => localStorage.removeItem(KEY);

export async function signIn(email: string, password: string): Promise<Session> {
  const { status, body } = await auth('token?grant_type=password', { email: email.trim(), password });
  if (status === 200) return keep(body as unknown as TokenAnswer, email);
  throw new AuthError(body.error_code === 'invalid_credentials' ? 'wrong-password' : body.error_code === 'validation_failed' ? 'invalid-email' : 'unknown');
}

export async function signUp(email: string, password: string): Promise<Session> {
  const { status, body } = await call(`${SYNC_URL}/account/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  if (status !== 200) throw new AuthError((body.reason as AuthProblem | undefined) ?? 'unknown');
  return signIn(email, password);
}

const MARGIN_MS = 5 * 60_000;
let refreshing: Promise<Session> | null = null;

/** The session with a token that will last a while, renewed when needed. */
export async function freshSession(): Promise<Session> {
  const session = savedSession();
  if (!session) throw new AuthError('signed-out');
  if (session.expiresAt - Date.now() > MARGIN_MS) return session;
  // A refresh token works once, so two calls must share one renewal.
  refreshing ??= (async () => {
    const { status, body } = await auth('token?grant_type=refresh_token', { refresh_token: session.refresh });
    if (status === 200) return keep(body as unknown as TokenAnswer, session.email);
    if (status === 429) throw new AuthError('offline');
    throw new AuthError('signed-out');
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function changePassword(password: string) {
  const { token } = await freshSession();
  const { status, body } = await auth('user', { password }, token, 'PUT');
  if (status !== 200) throw new AuthError(body.error_code === 'weak_password' ? 'weak-password' : 'unknown');
}

/** Ends this device's session on the server too, when it can be reached. */
export async function signOut() {
  const session = savedSession();
  forgetSession();
  if (session) await auth('logout?scope=local', {}, session.token).catch(() => undefined);
}

export async function deleteAccount() {
  const { token } = await freshSession();
  const { status } = await call(`${SYNC_URL}/account/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (status !== 200) throw new AuthError('unknown');
  forgetSession();
}
