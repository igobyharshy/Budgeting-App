import { useRef, useState } from 'react';

import licences from '../../public/licences.txt?raw';
import { APP_NAME } from '../app.config';
import * as engine from '../engine';
import * as cloud from '../engine/cloud';
import type { CloudState } from '../engine/cloud';
import { dateKey } from './format';
import { Choice, Confirm, ListRow, TopBar } from './parts';
import { saveFile } from './platform';
import { Sheet } from './Sheet';
import { useCloud, useStore } from './store';
import { PasswordSheet, problemText, SyncSheet } from './SyncSheet';
import { savedTheme, setTheme } from './theme';
import type { Theme } from './theme';
import { UpdateSettings } from './Updates';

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
      return 'Syncing failed. Tap to try again.';
    case 'off':
      return '';
  }
}

export function SettingsPage() {
  const { run, notify, refresh, change } = useStore();
  const state = useCloud();
  const [theme, setChosen] = useState(savedTheme);
  const [open, setOpen] = useState<Open>(null);
  const [isRestoring, setIsRestoring] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const isOn = state.status !== 'off';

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

  return (
    <>
      <TopBar title="Settings" up="#/" />
      <main className="page settings">
        <section className="list-section">
          <h2>Sync</h2>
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
        <section className="list-section">
          <h2>Look</h2>
          <Choice<Theme> label="Theme" value={theme} options={[{ value: 'system', label: 'Device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} onChange={t => { setChosen(t); setTheme(t); }} />
        </section>
        <section className="list-section">
          <h2>Your data</h2>
          <ul className="group">
            <li><ListRow icon="download" label="Save a backup" detail="A file you can keep, or open in Actual Budget" onClick={() => void backUp()} /></li>
            <li><ListRow icon="upload" label="Open a backup" detail="From here, Actual or a YNAB export" onClick={() => picker.current?.click()} /></li>
          </ul>
          <input ref={picker} type="file" hidden aria-label="Backup file" accept=".zip,.json,.ynab4,application/zip,application/json" onChange={e => { setIsRestoring(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </section>
        <UpdateSettings />
        <section className="list-section">
          <h2>About</h2>
          <ul className="group"><li><ListRow icon="mark" label={`${APP_NAME} ${__APP_VERSION__}`} detail="Built on Actual Budget. Licences" onClick={() => setOpen('licences')} /></li></ul>
        </section>
      </main>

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
        <Sheet title="Which budget do you want?" onClose={() => setOpen(null)}>
          <p className="sheet-text">Another device put a different budget in your account, so this one stopped syncing.</p>
          <div className="stack">
            <button type="button" className="button filled" onClick={() => { setOpen(null); void change('This device now uses your account’s budget.', cloud.useAccountBudget); }}>Use the one in my account</button>
            <button type="button" className="button tonal" onClick={() => { setOpen(null); void change('Your account now has this device’s budget.', cloud.useDeviceBudget); }}>Put this one in my account</button>
          </div>
        </Sheet>
      )}
      {open === 'licences' && (
        <Sheet title="Licences" onClose={() => setOpen(null)}>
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
    </>
  );
}
