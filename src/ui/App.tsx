import { useEffect, useRef, useState } from 'react';

import { APP_NAME } from '../app.config';
import { AccountSheet } from './AccountSheets';
import { AccountsPage } from './AccountsPage';
import { BillsPage } from './BillsPage';
import { BudgetPage } from './BudgetPage';
import { currentDevice, useIsPC } from './device';
import { keepFocus } from './focus';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { InsightsPage } from './InsightsPage';
import { LogPage } from './LogPage';
import { KeysSheet, Palette } from './Palette';
import { QuickLog } from './QuickLog';
import { go, link, useRoute } from './router';
import type { Page } from './router';
import { SettingsPage } from './SettingsPage';
import { Sheet } from './Sheet';
import { StoreProvider, useCloud, useStore } from './store';
import { UpdateRailItem, Updates, UpdateSnackbar } from './Updates';
import { needsWelcome, Welcome } from './Welcome';

/** Four fit under a thumb. On a phone Insights opens from the month on the Log page. */
const TABS: { page: Page; label: string; icon: IconName; active: IconName; onlyPC?: boolean }[] = [
  { page: 'log', label: 'Log', icon: 'logPage', active: 'logPageFill' },
  { page: 'budget', label: 'Budget', icon: 'budget', active: 'budgetFill' },
  { page: 'bills', label: 'Bills', icon: 'bills', active: 'billsFill' },
  { page: 'accounts', label: 'Accounts', icon: 'account', active: 'accountFill' },
  { page: 'insights', label: 'Insights', icon: 'chart', active: 'chartFill', onlyPC: true },
];

export const App = () => <StoreProvider><Shell /></StoreProvider>;

function Shell() {
  const { status, notice, notify, accounts, logs, today } = useStore();
  const { page, args } = useRoute();
  const cloud = useCloud();
  const isPC = useIsPC();
  const [isLogging, setIsLogging] = useState(false);
  const [tool, setTool] = useState<'find' | 'keys' | null>(null);
  const [isAddingAccount, setIsAddingAccount] = useState(false);
  const [isWelcomeDone, setIsWelcomeDone] = useState(false);
  const [isArriving, setIsArriving] = useState(true);
  useEffect(() => {
    if (status !== 'ready') return;
    const timer = setTimeout(() => setIsArriving(false), 1200);
    return () => clearTimeout(timer);
  }, [status]);
  // Pages inside another one have a back arrow and leave the bar out.
  const isOnTop = page === 'log' || ((page === 'bills' || page === 'accounts') && args.length === 0) || (page === 'budget' && args.length < 2);

  const startLog = () => {
    if (page === 'log') document.querySelector<HTMLElement>('.sentence textarea')?.focus();
    else setIsLogging(true);
  };
  useKeys({ onUndo: notice?.undo && (() => { notify(null); void notice.undo!(); }), onFind: () => setTool('find'), onKeys: () => setTool('keys'), onLog: startLog, isReady: status === 'ready' });

  useEffect(() => {
    // The keyboard makes the page shorter. The navigation bar would only take what is left.
    let tallest = innerHeight;
    let width = innerWidth;
    const measure = () => {
      if (innerWidth !== width) tallest = 0;
      width = innerWidth;
      tallest = Math.max(tallest, innerHeight);
      document.documentElement.toggleAttribute('data-keyboard', innerHeight < tallest - 150);
    };
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const screen = useRef<HTMLDivElement>(null);
  const isOpen = status === 'ready' && (isWelcomeDone || !needsWelcome(accounts, logs));
  useEffect(() => (isPC && screen.current ? keepFocus(screen.current) : undefined), [isPC, isOpen]);
  const isMoved = useRef(false);
  useEffect(() => {
    document.title = `${page === 'log' ? '' : `${page[0]!.toUpperCase()}${page.slice(1)}, `}${APP_NAME}`;
    // A new page starts at its top.
    document.querySelector('.page')?.scrollTo(0, 0);
    // So a screen reader and the Tab key start there too, unless the page has put the focus somewhere better.
    const isInside = document.activeElement?.closest('.screen, dialog');
    if (!isInside && isMoved.current) document.querySelector<HTMLElement>('.screen h1')?.focus({ preventScroll: true });
    isMoved.current = true;
  }, [page, isPC ? '' : args.join('/')]);

  if (status === 'elsewhere' || status === 'failed') {
    return (
      <main className="blocked">
        <Icon name="mark" className="empty-mark" />
        <h1>{status === 'elsewhere' ? `${APP_NAME} is open in another tab` : `${APP_NAME} couldn’t open your budget`}</h1>
        <p>
          {status === 'elsewhere'
            ? 'Only one tab can use your budget at a time. Close the other one, then try again.'
            : 'Your entries are still on this device. Private windows and full storage are the usual causes.'}
        </p>
        <button type="button" className="button filled" onClick={() => location.reload()}>Try again</button>
      </main>
    );
  }
  if (status === 'opening') {
    return <main className="opening" aria-busy="true"><Icon name="mark" className="loading-mark" /><p>Opening your budget</p></main>;
  }

  const snackbar = (
    <div className="snackbar-area" role="status">
      {notice ? (
        <div className="snackbar" key={notice.text}>
          <span>{notice.text}</span>
          {notice.undo && (
            <button type="button" onClick={() => { notify(null); void notice.undo!(); }}>Undo</button>
          )}
        </div>
      ) : page !== 'settings' && <UpdateSnackbar />}
    </div>
  );

  if (!isWelcomeDone && needsWelcome(accounts, logs)) return <>{<Welcome onDone={() => setIsWelcomeDone(true)} />}{snackbar}</>;

  return (
    <div className={`app app-${page}`} data-top={isOnTop || undefined} data-arriving={isArriving || undefined}>
      <nav className="nav" aria-label="Main">
        {isPC && (
          <>
            <a className="nav-brand" aria-label={APP_NAME} title={APP_NAME} {...link('#/')}><Icon name="mark" /><span>{APP_NAME}</span></a>
            <button type="button" className="button filled nav-log" title="New entry (N)" onClick={startLog}><Icon name="add" /><span>New entry</span></button>
          </>
        )}
        <ul>
          {TABS.filter(t => isPC || !t.onlyPC).map((t, i) => {
            const isActive = t.page === page;
            return (
              <li key={t.page}>
                <a className="nav-item" title={isPC ? `${t.label} (Alt+${i + 1})` : undefined} aria-current={isActive ? 'page' : undefined} {...link(t.page === 'log' ? '#/' : `#/${t.page}`)}>
                  <span className="nav-icon"><Icon name={isActive ? t.active : t.icon} /></span>
                  <span className="nav-label">{t.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
        {isPC && (
          <div className="nav-end">
            <UpdateRailItem />
            <button type="button" className="nav-item" title="Find anything (Ctrl+K)" onClick={() => setTool('find')}>
              <span className="nav-icon"><Icon name="search" /></span><span className="nav-label">Find</span><kbd>Ctrl K</kbd>
            </button>
            <a className="nav-item" title="Settings (Alt+6)" aria-current={page === 'settings' ? 'page' : undefined} {...link('#/settings')}>
              <span className="nav-icon">
                <Icon name={page === 'settings' ? 'settingsFill' : 'settings'} />
                {(cloud.status === 'signed-out' || cloud.status === 'replaced') && <span className="badge" />}
              </span>
              <span className="nav-label">Settings</span>
            </a>
          </div>
        )}
      </nav>

      <div ref={screen} className="screen">
        {page === 'log' && <LogPage entryId={args[0]} onAddAccount={() => setIsAddingAccount(true)}>{snackbar}</LogPage>}
        {page === 'budget' && <BudgetPage month={args[0] ?? today.slice(0, 7)} categoryId={args[1]} />}
        {page === 'bills' && <BillsPage billId={args[0]} />}
        {page === 'accounts' && <AccountsPage accountId={args[0]} onAdd={() => setIsAddingAccount(true)} />}
        {page === 'insights' && <InsightsPage month={args[0] ?? today.slice(0, 7)} />}
        {page === 'settings' && <SettingsPage />}
        {!isPC && page !== 'log' && isOnTop && (
          <button type="button" className="fab" onClick={() => setIsLogging(true)}><Icon name="add" />Log</button>
        )}
        {page !== 'log' && snackbar}
      </div>

      <Updates />
      {isLogging && <LogSheet onClose={() => setIsLogging(false)} onAddAccount={() => setIsAddingAccount(true)} />}
      {isAddingAccount && <AccountSheet onClose={() => setIsAddingAccount(false)} />}
      {tool === 'find' && <Palette onClose={() => setTool(null)} onLog={startLog} onAddAccount={() => setIsAddingAccount(true)} onKeys={() => setTimeout(() => setTool('keys'))} />}
      {tool === 'keys' && <KeysSheet onClose={() => setTool(null)} />}
    </div>
  );
}

/** Keys for a computer. Letters only count when nothing is being typed. */
function useKeys({ onUndo, onFind, onKeys, onLog, isReady }: { onUndo?: () => void; onFind: () => void; onKeys: () => void; onLog: () => void; isReady: boolean }) {
  const latest = useRef({ onUndo, onFind, onKeys, onLog });
  latest.current = { onUndo, onFind, onKeys, onLog };
  useEffect(() => {
    if (!isReady) return;
    const press = (e: KeyboardEvent) => {
      if (currentDevice() !== 'pc' || e.defaultPrevented || document.querySelector('dialog[open], .welcome')) return;
      const { onUndo, onFind, onKeys, onLog } = latest.current;
      const did = () => e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') return did(), onFind();
      if (e.altKey && !e.ctrlKey && /^Digit[1-6]$/.test(e.code)) {
        did();
        return go(['#/', '#/budget', '#/bills', '#/accounts', '#/insights', '#/settings'][Number(e.code[5]) - 1]!);
      }
      const active = document.activeElement as HTMLElement | null;
      const isTyping = active?.matches('input:not([type=radio], [type=checkbox]), textarea, select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && onUndo && (!isTyping || active!.matches('textarea') && !(active as HTMLTextAreaElement).value)) return did(), onUndo();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const row = active?.closest('[data-row]');
      if (row && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        did();
        const rows = [...(row.closest('.rows') ?? document).querySelectorAll<HTMLElement>('[data-row]')];
        return rows[rows.indexOf(row as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
      }
      if (e.key === 'Escape') return document.querySelector<HTMLElement>('[data-key=Escape]')?.click();
      if (isTyping) return;
      if (e.key === 'n' || e.key === 'N') return did(), onLog();
      if (e.key === '?') return did(), onKeys();
      const button = ['/', '[', ']'].includes(e.key) && document.querySelector<HTMLElement>(`[data-key="${e.key}"]:not(:disabled)`);
      if (!button && e.key === '/') {
        did();
        go('#/');
        return void setTimeout(() => document.querySelector<HTMLElement>('[data-key="/"]')?.focus());
      }
      if (!button) return;
      did();
      if (button.matches('input')) button.focus();
      else button.click();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [isReady]);
}

function LogSheet({ onClose, onAddAccount }: { onClose: () => void; onAddAccount: () => void }) {
  const { draft, setDraft } = useStore();
  return (
    <Sheet title="Log" onClose={onClose} width="l">
      <QuickLog text={draft} onText={setDraft} onSaved={onClose} onAddAccount={onAddAccount} autoFocus />
    </Sheet>
  );
}
