// Everything the apps say about updates to themselves. On the web it all shows nothing.
import './updates.css';

import { useEffect } from 'react';

import { APP_NAME } from '../app.config';
import { Icon } from './Icon';
import { SwitchRow } from './parts';
import { Sheet } from './Sheet';
import { useStore } from './store';
import { answerExplanation, dismissUpdate, requestUpdate, updates, useUpdates } from './updater';
import type { UpdateView } from './updater';

const VERSION_KEY = 'last-version';
const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;
const isPhone = (view: UpdateView) => view.kind === 'android';

type Message = { title: string; hint?: string; action?: string; onAction?: () => void; isBusy?: boolean };

/** The one wording for each state, so every place says the same thing. Null when there is nothing to say. */
function describe(view: UpdateView): Message | null {
  const { status, latest } = view;
  if (status === 'failed' && view.error) return { ...view.error, action: 'Try again', onAction: latest ? requestUpdate : () => void updates?.check() };
  if (!latest) return null;
  if (status === 'installing') return { title: `Updating to ${latest.version}`, hint: isPhone(view) ? 'Tap Update if Android asks' : `${APP_NAME} opens again in a moment`, isBusy: true };
  if (status === 'downloading') {
    const hint = latest.size ? `${Math.round((view.progress * latest.size) / 1e6)} of ${megabytes(latest.size)}` : `${Math.round(view.progress * 100)}%`;
    return { title: `Downloading ${latest.version}`, hint, action: 'Cancel', onAction: () => void updates?.cancel(), isBusy: true };
  }
  const size = latest.size && status !== 'ready' ? `${megabytes(latest.size)}. ` : '';
  const hint = view.kind === 'portable' ? 'Opens the download page' : isPhone(view) ? `${size}Closes ${APP_NAME} to update` : `${size}Restarts ${APP_NAME} to update`;
  return { title: `${APP_NAME} ${latest.version} is available`, hint, action: view.kind === 'portable' ? 'Download' : 'Update', onAction: requestUpdate };
}

const Progress = ({ view }: { view: UpdateView }) => (
  <span
    className="update-progress"
    role="progressbar"
    aria-label={view.status === 'downloading' ? 'Download' : 'Update'}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={view.status === 'downloading' ? Math.round(view.progress * 100) : undefined}
  >
    <span style={view.status === 'downloading' ? { transform: `scaleX(${view.progress})` } : undefined} />
  </span>
);

/** A download nobody asked for says nothing until it is ready. */
const isSilent = (view: UpdateView) => view.isQuiet || (view.status === 'failed' && !view.latest);

/** The offer, and how it goes. Closing it leaves the entries below. */
export function UpdateSnackbar() {
  const view = useUpdates();
  const message = view && describe(view);
  // An automatic download is about to start, or waits for the next check after it failed.
  const isWaiting = view?.status === 'idle' && view.automatic && view.kind !== 'portable';
  if (!view || !message || isSilent(view) || isWaiting || view.status === 'checking' || (view.isDismissed && !message.isBusy)) return null;
  return (
    <div className="snackbar update-snackbar">
      <span className="update-text"><strong>{message.title}</strong><small>{message.hint}</small></span>
      {message.action && <button type="button" onClick={message.onAction}>{message.action}</button>}
      {!message.isBusy && <button type="button" className="update-later" aria-label="Later" onClick={dismissUpdate}><Icon name="close" /></button>}
      {message.isBusy && <Progress view={view} />}
    </div>
  );
}

/** Stays at the top of the phone's first page once the message was closed. */
export function UpdateCard() {
  const view = useUpdates();
  const message = view && describe(view);
  if (!view?.isDismissed || !message || message.isBusy) return null;
  return (
    <ul className="group update-card">
      <li><UpdateRow message={message} /></li>
    </ul>
  );
}

const UpdateRow = ({ message }: { message: Message }) => (
  <button type="button" className="list-row" onClick={message.onAction}>
    <Icon name="download" />
    <span className="list-text"><span>{message.title}</span><small>{message.hint}</small></span>
    <span className="need-action">{message.action}</span>
  </button>
);

/** Stays in the computer's navigation for as long as an update waits. */
export function UpdateRailItem() {
  const view = useUpdates();
  const message = view && describe(view);
  if (!view?.latest || !message || view.isQuiet) return null;
  const { status } = view;
  const label = status === 'downloading' ? `${Math.round(view.progress * 100)}%` : status === 'installing' ? 'Updating' : status === 'failed' ? 'Try again' : 'Update';
  return (
    <button type="button" className="nav-item nav-update" title={message.title} disabled={message.isBusy} onClick={message.onAction}>
      <span className="nav-icon"><Icon name="download" /></span>
      <span className="nav-label">{label}</span>
    </button>
  );
}

/** Says when the app has just been updated, and explains Android's question before it opens. */
export function Updates() {
  const view = useUpdates();
  const { notify } = useStore();
  const isUpdatable = view !== null;
  useEffect(() => {
    if (!isUpdatable) return;
    const last = localStorage.getItem(VERSION_KEY);
    localStorage.setItem(VERSION_KEY, __APP_VERSION__);
    if (last && last !== __APP_VERSION__) notify({ text: `Updated to ${APP_NAME} ${__APP_VERSION__}` });
  }, [isUpdatable, notify]);

  if (!view?.isExplaining) return null;
  return (
    <Sheet title={`Let ${APP_NAME} update itself?`} onClose={() => answerExplanation(false)}>
      <p className="sheet-text">Android asks once. Turn on “Allow from this source”, then come back here and the update carries on.</p>
      <div className="sheet-actions">
        <button type="button" className="button text" onClick={() => answerExplanation(false)}>Cancel</button>
        <button type="button" className="button filled" onClick={() => answerExplanation(true)}>Open settings</button>
      </div>
    </Sheet>
  );
}

/** The part of Settings about updates. */
export function UpdateSettings() {
  const view = useUpdates();
  if (!view) return null;
  const checked = view.checkedAt && new Date(view.checkedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const message: Message =
    view.status === 'checking'
      ? { title: `${APP_NAME} ${__APP_VERSION__}`, hint: 'Checking for updates', action: 'Check' }
      : (describe(view) ?? { title: `${APP_NAME} ${__APP_VERSION__}`, hint: checked ? `Up to date, checked at ${checked}` : 'Not checked yet', action: 'Check', onAction: () => void updates?.check() });
  return (
    <section className="list-section">
      <h2>Updates</h2>
      <ul className="group">
        <li><UpdateRow message={message} />{message.isBusy && <Progress view={view} />}</li>
        {view.kind !== 'portable' && (
          <li className="update-switch">
            <SwitchRow
              label="Update automatically"
              detail={isPhone(view) ? 'Downloads new versions, and installs them while your phone is idle if Android allows it' : `Downloads new versions, and installs them when you close ${APP_NAME}`}
              checked={view.automatic}
              onChange={value => void updates?.setAutomatic(value)}
            />
          </li>
        )}
      </ul>
    </section>
  );
}
