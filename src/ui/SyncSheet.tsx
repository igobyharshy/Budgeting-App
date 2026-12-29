import { useState } from 'react';

import * as cloud from '../engine/cloud';
import type { AuthProblem } from '../engine/auth';
import { AuthError } from '../engine/cloud';
import { useIsPC } from './device';
import { Icon } from './Icon';
import { Choice, TextField } from './parts';
import { Sheet } from './Sheet';
import { useStore } from './store';

const MIN_PASSWORD = 8;

export const PROBLEMS: Record<AuthProblem, string> = {
  'wrong-password': 'That email and password don’t match an account.',
  'email-taken': 'There is already an account with this email. Sign in instead.',
  'invalid-email': 'Check the email address.',
  'weak-password': 'Pick a longer password that is harder to guess.',
  'too-many-sign-ups': 'Too many new accounts right now. Try again in an hour.',
  offline: 'Can’t reach the server. Check your connection and try again.',
  'signed-out': 'You were signed out. Sign in again.',
  unknown: 'Something went wrong. Try again.',
};
export const problemText = (error: unknown) => {
  if (!(error instanceof AuthError)) console.error(error);
  return PROBLEMS[error instanceof AuthError ? error.problem : 'unknown'];
};

export function SyncSheet({ email: known, startsAtSignIn, onClose }: { email?: string | null; startsAtSignIn?: boolean; onClose: () => void }) {
  const { logs, accounts, refresh, notify } = useStore();
  const [mode, setMode] = useState<'in' | 'up'>(known || startsAtSignIn ? 'in' : 'up');
  const [email, setEmail] = useState(known ?? '');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [hasBoth, setHasBoth] = useState(false);
  const isPC = useIsPC();
  const isLong = mode === 'in' || password.length >= MIN_PASSWORD;
  const hasEmail = /.+@.+\..+/.test(email.trim());
  const isReady = hasEmail && password.length > 0 && isLong;

  const attempt = async (work: () => Promise<'done' | 'both' | void>) => {
    setIsBusy(true);
    setProblem(null);
    try {
      if ((await work()) === 'both') return setHasBoth(true);
      await refresh();
      onClose();
      notify({ text: 'Your budget now syncs.' });
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setIsBusy(false);
    }
  };

  if (hasBoth) {
    // Leaving here without choosing would be signed in with nothing syncing.
    const cancel = () => {
      void cloud.disconnect();
      onClose();
    };
    return (
      <Sheet isQuestion icon="sync" title="You have two budgets" onClose={cancel}>
        <p className="sheet-text">There is one on this device and one in your account. Which one do you want to keep using?</p>
        <div className="stack">
          <button type="button" className="button filled" disabled={isBusy} onClick={() => void attempt(cloud.useAccountBudget)}>Use the one in my account</button>
          <button type="button" className="button tonal" disabled={isBusy} onClick={() => void attempt(cloud.useDeviceBudget)}>Use the one on this device</button>
        </div>
        <p className="field-note">Choosing the account leaves this device’s budget unused. Choosing this device replaces the one in your account everywhere. Save a backup first if you may want it back.</p>
        <p className="form-error" role="alert">{problem}</p>
      </Sheet>
    );
  }
  return (
    <Sheet title={startsAtSignIn ? 'Open your budget' : 'Sync your devices'} onClose={onClose} isQuestion={startsAtSignIn} icon="sync">
      <form
        noValidate
        onSubmit={e => {
          e.preventDefault();
          if (!hasEmail) return setProblem(PROBLEMS['invalid-email']);
          if (!isReady || isBusy) return;
          void attempt(() => cloud.connect(email, password, mode === 'up', logs.length > 0 || accounts.some(a => a.name !== 'Cash' || a.balance !== 0)));
        }}
      >
        <Choice label="Account" value={mode} options={[{ value: 'up', label: 'New account' }, { value: 'in', label: 'Sign in' }]} onChange={m => { setMode(m); setProblem(null); }} />
        <p className="sheet-text">Your budget stays on this device and works offline. An account keeps a copy, so your phone and computer show the same thing.</p>
        <TextField label="Email" type="email" autoFocus={isPC} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
        <TextField label="Password" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)}
          hint={mode === 'up' ? `At least ${MIN_PASSWORD} characters` : undefined} />
        {mode === 'up' && <p className="caution"><Icon name="warning" />Save the password somewhere safe. It can’t be reset by email.</p>}
        <p className="form-error" role="alert">{problem}</p>
        <div className="sheet-actions">
          <button type="button" className="button text" onClick={onClose}>Not now</button>
          <button type="submit" className="button filled" aria-disabled={!isReady || isBusy}>{isBusy ? (mode === 'up' ? 'Creating account…' : 'Signing in…') : mode === 'up' ? 'Create account' : 'Sign in'}</button>
        </div>
      </form>
    </Sheet>
  );
}

export function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { notify } = useStore();
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isReady = password.length >= MIN_PASSWORD && !isBusy;
  return (
    <Sheet title="Change password" onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!isReady) return;
          setIsBusy(true);
          cloud.changePassword(password).then(
            () => { onClose(); notify({ text: 'Password changed.' }); },
            (error: unknown) => { setProblem(problemText(error)); setIsBusy(false); },
          );
        }}
      >
        <TextField label="New password" type="password" autoComplete="new-password" autoFocus value={password} onChange={e => setPassword(e.target.value)} hint={`At least ${MIN_PASSWORD} characters`} />
        <p className="form-error" role="alert">{problem}</p>
        <div className="sheet-actions"><span /><button type="submit" className="button filled" aria-disabled={!isReady}>{isBusy ? 'Changing password…' : 'Change password'}</button></div>
      </form>
    </Sheet>
  );
}
