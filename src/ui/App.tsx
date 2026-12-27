import { useEffect, useState } from 'react';

import { APP_NAME } from '../app.config';
import { AccountSheet } from './AccountSheets';
import { AccountsPage } from './AccountsPage';
import { BillsPage } from './BillsPage';
import { BudgetPage } from './BudgetPage';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { InsightsPage } from './InsightsPage';
import { LogPage } from './LogPage';
import { QuickLog } from './QuickLog';
import { link, useRoute } from './router';
import type { Page } from './router';
import { SettingsPage } from './SettingsPage';
import { Sheet } from './Sheet';
import { StoreProvider, useCloud, useStore } from './store';
import { UpdateRailItem, Updates, UpdateSnackbar } from './Updates';
import { needsWelcome, Welcome } from './Welcome';

const TABS: { page: Page; label: string; icon: IconName; active: IconName }[] = [
  { page: 'log', label: 'Log', icon: 'logPage', active: 'logPageFill' },
  { page: 'budget', label: 'Budget', icon: 'budget', active: 'budgetFill' },
  { page: 'bills', label: 'Bills', icon: 'bills', active: 'billsFill' },
  { page: 'accounts', label: 'Accounts', icon: 'account', active: 'accountFill' },
  { page: 'insights', label: 'Insights', icon: 'chart', active: 'chartFill' },
];

export const App = () => <StoreProvider><Shell /></StoreProvider>;

function Shell() {
  const { status, notice, notify, accounts, logs, today } = useStore();
  const { page, args } = useRoute();
  const cloud = useCloud();
  const [isLogging, setIsLogging] = useState(false);
  const [isAddingAccount, setIsAddingAccount] = useState(false);
  const [isWelcomeDone, setIsWelcomeDone] = useState(false);
  const isOnTop = (page !== 'settings' && args.length === 0) || (page === 'budget' && args.length < 2) || (page === 'insights' && args.length < 2);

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
  useEffect(() => {
    document.title = `${page === 'log' ? '' : `${page[0]!.toUpperCase()}${page.slice(1)}, `}${APP_NAME}`;
    // A new page starts at its top.
    document.querySelector('.page')?.scrollTo(0, 0);
  }, [page, args.join('/')]);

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
    <div className={`app app-${page}`} data-top={isOnTop || undefined}>
      <nav className="nav" aria-label="Main">
        <button type="button" className="fab rail-fab" onClick={() => setIsLogging(true)} hidden={page === 'log'}><Icon name="add" />Log</button>
        <ul>
          {TABS.map(t => {
            const isActive = t.page === page;
            return (
              <li key={t.page}>
                <a className="nav-item" aria-current={isActive ? 'page' : undefined} {...link(t.page === 'log' ? '#/' : `#/${t.page}`)}>
                  <span className="nav-icon"><Icon name={isActive ? t.active : t.icon} /></span>
                  <span>{t.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
        <UpdateRailItem />
        <a className="nav-item rail-settings" aria-current={page === 'settings' ? 'page' : undefined} {...link('#/settings')}>
          <span className="nav-icon">
            <Icon name={page === 'settings' ? 'settingsFill' : 'settings'} />
            {(cloud.status === 'signed-out' || cloud.status === 'replaced') && <span className="badge" />}
          </span>
          <span>Settings</span>
        </a>
      </nav>

      <div className="screen">
        {page === 'log' && <LogPage onAddAccount={() => setIsAddingAccount(true)}>{snackbar}</LogPage>}
        {page === 'budget' && <BudgetPage month={args[0] ?? today.slice(0, 7)} categoryId={args[1]} />}
        {page === 'bills' && <BillsPage />}
        {page === 'accounts' && <AccountsPage accountId={args[0]} onAdd={() => setIsAddingAccount(true)} />}
        {page === 'insights' && <InsightsPage month={args[0] ?? today.slice(0, 7)} />}
        {page === 'settings' && <SettingsPage />}
        {page !== 'log' && page !== 'settings' && isOnTop && (
          <button type="button" className="fab" onClick={() => setIsLogging(true)}><Icon name="add" />Log</button>
        )}
        {page !== 'log' && snackbar}
      </div>

      <Updates />
      {isLogging && <LogSheet onClose={() => setIsLogging(false)} onAddAccount={() => setIsAddingAccount(true)} />}
      {isAddingAccount && <AccountSheet onClose={() => setIsAddingAccount(false)} />}
    </div>
  );
}

function LogSheet({ onClose, onAddAccount }: { onClose: () => void; onAddAccount: () => void }) {
  const [text, setText] = useState('');
  return (
    <Sheet title="Log" onClose={onClose}>
      <QuickLog text={text} onText={setText} onSaved={onClose} onAddAccount={onAddAccount} autoFocus />
    </Sheet>
  );
}
