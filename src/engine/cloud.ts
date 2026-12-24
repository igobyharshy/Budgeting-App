// Keeps this device's budget in step with the user's other devices, through
// Actual's own sync protocol. Everything works without it.
import * as actual from '@actual-app/api';

import { opened, openBudgetId, send } from '.';
import { SYNC_URL } from '../app.config';
import * as auth from './auth';
import { AuthError } from './auth';

export { AuthError } from './auth';
export { changePassword } from './auth';

export type CloudStatus =
  | 'off'
  | 'syncing'
  | 'synced'
  /** No connection. Changes wait on this device. */
  | 'waiting'
  /** The session ended, so the user has to sign in again. */
  | 'signed-out'
  /** Another device put a different budget in the account. */
  | 'replaced'
  | 'failed';
export type CloudState = { status: CloudStatus; email: string | null; syncedAt: number | null };

let state: CloudState = { status: 'off', email: null, syncedAt: null };
const listeners = new Set<() => void>();
const set = (change: Partial<CloudState>) => {
  state = { ...state, ...change };
  listeners.forEach(l => l());
};
export const cloudState = () => state;
export const onCloudChange = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The address to start the engine with, when this device is signed in. */
export const serverAtStart = () => (auth.savedSession() ? SYNC_URL : undefined);

type RemoteFile = { fileId: string; groupId: string | null; name: string };
type SyncAnswer = { messages: unknown[] } | { error: { reason?: string; message?: string } };

async function useToken() {
  const { token } = await auth.freshSession();
  await send('subscribe-set-token', { token });
}

async function useServer() {
  await send('set-server-url', { url: SYNC_URL, validate: false });
  await useToken();
}

async function remoteFiles(): Promise<RemoteFile[]> {
  const files = (await send('get-remote-files')) as RemoteFile[] | null;
  if (!files) throw new AuthError('offline');
  return files;
}

const localFile = async () => (await actual.getBudgets()).find(b => b.id === openBudgetId()) as { cloudFileId?: string; groupId?: string } | undefined;

/** Turns sync back on after a restart. Returns whether other devices' changes came in. */
export async function resume(): Promise<boolean> {
  const session = auth.savedSession();
  if (!session) return false;
  set({ email: session.email, status: 'syncing' });
  try {
    await useServer();
  } catch (error) {
    set({ status: error instanceof AuthError && error.problem === 'signed-out' ? 'signed-out' : 'waiting' });
    return false;
  }
  return sync();
}

let running: Promise<boolean> | null = null;

/** Sends and fetches changes. Returns whether any came in. */
export function sync(): Promise<boolean> {
  if (!state.email || state.status === 'signed-out' || state.status === 'replaced') return Promise.resolve(false);
  running ??= syncOnce().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce(): Promise<boolean> {
  set({ status: 'syncing' });
  try {
    if (state.syncedAt === null) await useServer();
    else await useToken();
    if (!(await localFile())?.groupId) {
      // Signing in was cut short before this budget reached the account.
      set({ status: 'failed' });
      return false;
    }
    const answer = (await send('sync')) as SyncAnswer;
    if ('error' in answer) {
      const reason = answer.error.reason ?? '';
      if (['file-not-found', 'file-has-reset', 'file-needs-upload', 'file-has-new-key'].includes(reason)) set({ status: 'replaced' });
      else if (reason === 'unauthorized' || reason === 'token-expired') set({ status: 'signed-out' });
      else if (reason === 'network-failure') set({ status: 'waiting' });
      else {
        console.error('sync', answer.error);
        set({ status: 'failed' });
      }
      return false;
    }
    set({ status: 'synced', syncedAt: Date.now() });
    return answer.messages.length > 0;
  } catch (error) {
    const isSignedOut = error instanceof AuthError && error.problem === 'signed-out';
    if (!(error instanceof AuthError)) console.error('sync', error);
    set({ status: isSignedOut ? 'signed-out' : error instanceof AuthError ? 'waiting' : 'failed' });
    return false;
  }
}

async function upload() {
  const result = (await send('upload-budget', {})) as { error?: { reason?: string } } | undefined;
  if (result?.error) {
    console.error('upload', result.error);
    throw new AuthError('unknown');
  }
}

/** Signs in. `both` means this device and the account each have a budget, and the user has to pick. */
export async function connect(email: string, password: string, isNew: boolean, hasLocalData: boolean): Promise<'done' | 'both'> {
  const session = isNew ? await auth.signUp(email, password) : await auth.signIn(email, password);
  await useServer();
  const files = await remoteFiles();
  const mine = await localFile();
  const isSame = Boolean(mine?.cloudFileId) && files.some(f => f.fileId === mine?.cloudFileId && f.groupId === mine?.groupId);
  if (isSame) {
    set({ email: session.email, status: 'syncing' });
    await reopen();
    await sync();
    return 'done';
  }
  if (files.length && hasLocalData) return 'both';
  if (files.length) await useAccountBudget();
  else await useDeviceBudget();
  return 'done';
}

const signedInAs = () => auth.savedSession()?.email ?? null;

/** Opens the account's budget here. The one on this device is kept, but not shown. */
export async function useAccountBudget() {
  set({ email: signedInAs(), status: 'syncing' });
  const [file] = await remoteFiles();
  if (!file?.groupId) return useDeviceBudget();
  const before = openBudgetId();
  try {
    await actual.downloadBudget(file.groupId);
  } catch (error) {
    // Downloading closes the open budget first.
    if (before) await actual.loadBudget(before);
    set({ status: 'waiting' });
    throw error;
  }
  const local = (await actual.getBudgets()).find(b => b.id && (b as { groupId?: string }).groupId === file.groupId);
  await opened(local?.id ?? null);
  set({ status: 'synced', syncedAt: Date.now() });
}

/** Puts this device's budget in the account, in place of any that is there. */
export async function useDeviceBudget() {
  set({ email: signedInAs(), status: 'syncing' });
  const mine = await localFile();
  // A copy that belonged to another account, or was replaced, starts as a new file.
  if (mine?.cloudFileId && !(await remoteFiles()).some(f => f.fileId === mine.cloudFileId && f.groupId === mine.groupId)) await reopenAsNew();
  await upload();
  await reopen();
  const kept = (await localFile())?.cloudFileId;
  for (const { fileId } of await remoteFiles()) if (kept && fileId !== kept) await removeRemote(fileId);
  set({ status: 'synced', syncedAt: Date.now() });
}

async function removeRemote(fileId: string) {
  const { token } = await auth.freshSession();
  await fetch(`${SYNC_URL}/sync/delete-user-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, fileId }),
  });
}

/** Actual decides whether a budget syncs when it opens it, by whether it knows a server then. */
async function reopen() {
  const id = openBudgetId();
  if (!id) return;
  await send('close-budget');
  await actual.loadBudget(id);
}

/** An exported copy has no ties to the server. */
async function reopenAsNew() {
  const { id } = await actual.importBudget(await actual.exportBudget(), { filename: 'budget.zip' });
  await opened(id);
}

/** Stops syncing. The budget stays on this device. */
export async function disconnect() {
  await auth.signOut();
  await leaveServer();
}

/** Deletes the account and the copy it holds. The budget stays on this device. */
export async function deleteCloudAccount() {
  await auth.deleteAccount();
  await leaveServer();
}

async function leaveServer() {
  // Actual takes null for "no server", though its types do not say so.
  await send('set-server-url', { url: null as unknown as string });
  await reopen();
  set({ status: 'off', email: null, syncedAt: null });
}
