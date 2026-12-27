import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import licences from '../../public/licences.txt?raw';
import { APP_NAME } from '../app.config';
import * as engine from '../engine';
import * as cloud from '../engine/cloud';
import type { CloudState } from '../engine/cloud';
import { useIsPC } from './device';
import { dateKey } from './format';
import { Icon } from './Icon';
import { Choice, Confirm, ListRow, TopBar } from './parts';
import { saveFile } from './platform';
import { Sheet } from './Sheet';
import { useCloud, useStore } from './store';
import { PasswordSheet, problemText, SyncSheet } from './SyncSheet';
import { ACCENTS, setLook, useLook } from './theme';
import type { Accent, Style, Theme } from './theme';

const ACCENT_NAMES = Object.fromEntries(ACCENTS.map(a => [a, a[0]!.toUpperCase() + a.slice(1)])) as Record<Accent, string>;
import { UpdateSettings } from './Updates';
import { useUpdates } from './updater';

type Open = 'sync' | 'password' | 'sign-out' | 'delete' | 'licences' | 'replaced' | null;

function syncText({ status, syncedAt }: CloudState): string {
  switch (status) {
    case 'syncing':
      return 'Syncing';
    case 'synced':
      return `Up to date, ${new Date(syncedAt!).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
    case 'waiting':
      return 'No connection. Your changes are saved here and sync later.';
    case 'signed-out':
      return 'You were signed out. Sign in to keep syncing.';
    case 'replaced':
      return 'Another device put a different budget in your account.';
    case 'failed':
      return 'Syncing failed. Press to try again.';
    case 'off':
      return '';
  }
}

export function SettingsPage() {
  const { run, notify, refresh, change } = useStore();
  const state = useCloud();
  const [open, setOpen] = useState<Open>(null);
  const [isRestoring, setIsRestoring] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const isOn = state.status !== 'off';
  // The version is under Updates then.
  const isUpdatable = useUpdates() !== null;

  const backUp = async () => {
    const done = await run(engine.exportBackup);
    if (done && (await saveFile(`spendwell-${dateKey(new Date())}.zip`, done.value))) notify({ text: 'Backup saved.' });
  };
  const restore = async (file: File) => {
    setIsRestoring(null);
    let goBack: (() => Promise<void>) | undefined;
    // The account keeps following the budget that is open here.
    const follow = async () => {
      if (cloud.cloudState().status !== 'off' && cloud.cloudState().status !== 'signed-out') await cloud.useDeviceBudget();
    };
    await change(
      'Your backup is open.',
      async () => {
        goBack = await engine.restoreBackup(await file.arrayBuffer(), file.name);
        await follow();
      },
      async () => {
        await goBack?.();
        await follow();
      },
    );
  };
  const tryAgain = () => {
    if (state.status === 'signed-out') setOpen('sync');
    else if (state.status === 'replaced') setOpen('replaced');
    else void cloud.sync().then(hasNews => (hasNews ? refresh() : undefined));
  };
  const leave = async (work: () => Promise<void>, text: string) => {
    setOpen(null);
    try {
      await work();
      notify({ text });
    } catch (error) {
      notify({ text: problemText(error) });
    }
  };

  const isPC = useIsPC();
  const look = useLook();

  return (
    <main className="work-page settings-page">
      <TopBar title="Settings" up="#/" />
      <div className="page settings">
        <section className="list-section" aria-labelledby="set-look">
          <h2 id="set-look">Appearance</h2>
          <div className="settings-form">
            {isPC && (
              <Setting label="Style" detail={look.style === 'playful' ? 'Rounder, with big numbers and blocks of colour' : 'Quiet and compact'}>
                <Choice<Style> label="Style" value={look.style} options={[{ value: 'standard', label: 'Standard' }, { value: 'playful', label: 'Playful' }]} onChange={style => setLook({ style })} />
              </Setting>
            )}
            <Setting label="Theme">
              <Choice<Theme> label="Theme" value={look.theme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} onChange={theme => setLook({ theme })} />
            </Setting>
            <Setting label="Accent" detail={ACCENT_NAMES[look.accent]}>
              <fieldset className="accents">
                <legend className="sr-only">Accent</legend>
                {ACCENTS.map(a => (
                  <label key={a} title={ACCENT_NAMES[a]} data-accent-sample={a}>
                    <input type="radio" name="accent" aria-label={ACCENT_NAMES[a]} checked={look.accent === a} onChange={() => setLook({ accent: a })} />
                    <span>{look.accent === a && <Icon name="check" />}</span>
                  </label>
                ))}
              </fieldset>
            </Setting>
          </div>
        </section>
        <section className="list-section" aria-labelledby="set-sync">
          <h2 id="set-sync">Sync</h2>
          <ul className="group">
            {isOn ? (
              <>
                <li><ListRow icon={state.status === 'synced' || state.status === 'syncing' ? 'cloud' : 'cloudOff'} label={state.email ?? ''} detail={syncText(state)} onClick={tryAgain} /></li>
                {state.status !== 'signed-out' && <li><ListRow icon="lock" label="Change password" onClick={() => setOpen('password')} /></li>}
                <li><ListRow icon="signOut" label="Sign out" onClick={() => setOpen('sign-out')} /></li>
                {state.status !== 'signed-out' && <li><ListRow icon="remove" label="Delete account" danger onClick={() => setOpen('delete')} /></li>}
              </>
            ) : (
              <li><ListRow icon="sync" label="Sync your devices" detail="Use the same budget on your phone and computer" onClick={() => setOpen('sync')} /></li>
            )}
          </ul>
        </section>
        <section className="list-section" aria-labelledby="set-data">
          <h2 id="set-data">Your data</h2>
          <ul className="group">
            <li><ListRow icon="download" label="Back up to a file" detail="Keep it, or open it in Actual Budget" onClick={() => void backUp()} /></li>
            <li><ListRow icon="upload" label="Open a backup" detail="From here, Actual or a YNAB export" onClick={() => picker.current?.click()} /></li>
          </ul>
          <input ref={picker} type="file" hidden aria-label="Backup file" accept=".zip,.json,.ynab4,application/zip,application/json" onChange={e => { setIsRestoring(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </section>
        <UpdateSettings />
        <section className="list-section" aria-labelledby="set-about">
          <h2 id="set-about">About</h2>
          <ul className="group"><li><ListRow icon="mark" label={isUpdatable ? APP_NAME : `${APP_NAME} ${__APP_VERSION__}`} detail="Built on Actual Budget. Licences" onClick={() => setOpen('licences')} /></li></ul>
        </section>
      </div>

      {open === 'sync' && <SyncSheet email={state.email} onClose={() => setOpen(null)} />}
      {open === 'password' && <PasswordSheet onClose={() => setOpen(null)} />}
      {open === 'sign-out' && (
        <Confirm title="Sign out?" action="Sign out" onClose={() => setOpen(null)} onConfirm={() => void leave(cloud.disconnect, 'Signed out. Your budget is still on this device.')}>
          <p>Your budget stays on this device. It stops syncing until you sign in again.</p>
        </Confirm>
      )}
      {open === 'delete' && (
        <Confirm title="Delete your account?" action="Delete account" onClose={() => setOpen(null)} onConfirm={() => void leave(cloud.deleteCloudAccount, 'Account deleted. Your budget is still on this device.')}>
          <p>This deletes your sign-in and the copy of your budget in the cloud. It can’t be undone. The budget on this device stays.</p>
        </Confirm>
      )}
      {open === 'replaced' && (
        <Sheet isQuestion icon="sync" title="Which budget do you want?" onClose={() => setOpen(null)}>
          <p className="sheet-text">Another device put a different budget in your account, so this one stopped syncing.</p>
          <div className="stack">
            <button type="button" className="button filled" onClick={() => { setOpen(null); void change('This device now uses your account’s budget.', cloud.useAccountBudget); }}>Use the one in my account</button>
            <button type="button" className="button tonal" onClick={() => { setOpen(null); void change('Your account now has this device’s budget.', cloud.useDeviceBudget); }}>Put this one in my account</button>
          </div>
        </Sheet>
      )}
      {open === 'licences' && (
        <Sheet isQuestion icon="bill" width="l" title="Licences" onClose={() => setOpen(null)}>
          <div className="sheet-text licences">
            <p>{APP_NAME} is built on Actual, by James Long and the Actual contributors. They did not make or endorse this app.</p>
            <pre>{licences}</pre>
          </div>
        </Sheet>
      )}
      {isRestoring && (
        <Confirm title="Open this backup?" action="Open backup" onClose={() => setIsRestoring(null)} onConfirm={() => void restore(isRestoring)}>
          <p>{isRestoring.name} takes the place of the budget you see now{isOn ? ', here and on your other devices' : ''}. You can undo it right after.</p>
        </Confirm>
      )}
    </main>
  );
}

/** A label, then its control right beside it on a computer and under it on a phone. */
const Setting = ({ label, detail, children }: { label: string; detail?: string; children: ReactNode }) => (
  <div className="setting"><p className="setting-label">{label}{detail && <small>{detail}</small>}</p>{children}</div>
);
