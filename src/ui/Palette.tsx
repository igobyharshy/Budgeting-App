// What a computer adds: Ctrl+K finds anything, ? lists the keys.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { dayLabel, inr } from './format';
import { CategoryIcon, Icon } from './Icon';
import type { IconName } from './Icon';
import { ACCOUNT_KINDS } from './AccountSheets';
import { go, href } from './router';
import { Sheet } from './Sheet';
import { useStore } from './store';
import { setLook } from './theme';

type Hit = { id: string; group: string; label: string; detail?: string; icon: IconName | { icon: string; hue: number }; run: () => void };
const SHOWN_ENTRIES = 6;

export function Palette({ onClose, onLog, onAddAccount, onKeys }: { onClose: () => void; onLog: () => void; onAddAccount: () => void; onKeys: () => void }) {
  const { accounts, bills, categories, logs, groups } = useStore();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    const opener = document.activeElement;
    if (!node.open) node.showModal();
    return () => {
      node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const all = useMemo((): Hit[] => {
    const page = (label: string, to: string, icon: IconName): Hit => ({ id: to, group: 'Page', label, icon, run: () => go(to) });
    const setting = (label: string, id: string, icon: IconName, run = () => go('#/settings')): Hit => ({ id, group: 'Settings', label, icon, run });
    return [
      { id: 'new', group: 'Do', label: 'New entry', icon: 'add', run: onLog },
      { id: 'account', group: 'Do', label: 'Add an account', icon: 'account', run: () => setTimeout(onAddAccount) },
      page('Log', '#/', 'logPage'), page('Budget', '#/budget', 'budget'), page('Bills', '#/bills', 'bills'),
      page('Accounts', '#/accounts', 'account'), page('Insights', '#/insights', 'chart'), page('Settings', '#/settings', 'settings'),
      ...categories.filter(c => !c.hidden).map((c): Hit => ({ id: c.id, group: 'Category', label: c.name, detail: groups.find(g => g.id === c.groupId)?.name, icon: c, run: () => go(href('budget', undefined, c.id)) })),
      ...accounts.map((a): Hit => ({ id: a.id, group: 'Account', label: a.name, detail: a.closed ? 'Closed' : inr(a.balance), icon: ACCOUNT_KINDS[a.type].icon, run: () => go(href('accounts', a.id)) })),
      ...bills.filter(b => !b.done).map((b): Hit => ({ id: b.id, group: 'Bill', label: b.name, detail: inr(b.amount), icon: 'repeat', run: () => go(href('bills', b.id)) })),
      setting('Accent colour and style', 'look', 'palette'), setting('Sync your devices', 'sync', 'sync'), setting('Back up or open a backup', 'backup', 'download'),
      setting('Use the dark theme', 'dark', 'palette', () => setLook({ theme: 'dark' })), setting('Use the light theme', 'light', 'palette', () => setLook({ theme: 'light' })),
      setting('Keyboard shortcuts', 'keys', 'keyboard', onKeys),
    ];
  }, [accounts, bills, categories, groups]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (text: string) => words.every(w => text.toLowerCase().includes(w));
  const entries = (found: typeof logs) => found.map((l): Hit => ({ id: l.id, group: 'Entry', label: l.item || 'Transfer', detail: `${inr(l.amount)}, ${dayLabel(l.date)}`, icon: 'cash', run: () => go(href('log', l.id)) }));
  const hits: Hit[] = words.length === 0 ? [...all.filter(h => h.group === 'Do'), ...entries(logs.slice(0, 3)), ...all.filter(h => h.group === 'Page')] : [
    ...all.filter(h => fits(h.label)),
    ...entries(logs.filter(l => fits(`${l.item} ${l.payee ?? ''} ${l.amount / 100}`)).slice(0, SHOWN_ENTRIES)),
  ];
  const chosen = Math.min(at, hits.length - 1);
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [chosen, query]);
  const pick = (hit: Hit | undefined) => {
    if (!hit) return;
    onClose();
    hit.run();
  };

  return (
    <dialog
      ref={dialog} className="palette" aria-label="Find"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onPointerDown={e => e.target === e.currentTarget && onClose()}
    >
      <label className="palette-field">
        <Icon name="search" />
        <input
          autoFocus role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={hits.length ? `hit-${chosen}` : undefined}
          aria-label="Find pages, categories, accounts, bills and entries" placeholder="Find a page, category, account, bill or entry" value={query}
          onChange={e => { setQuery(e.target.value); setAt(0); }}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); pick(hits[chosen]); }
            const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
            if (!by || !hits.length) return;
            e.preventDefault();
            setAt((chosen + by + hits.length) % hits.length);
          }}
        />
        <kbd>Esc</kbd>
      </label>
      <ul ref={list} id="palette-list" role="listbox" aria-label="Found">
        {hits.map((h, i) => (
          <li key={h.group + h.id} id={`hit-${i}`} role="option" aria-selected={i === chosen} onPointerMove={() => setAt(i)} onClick={() => pick(h)}>
            {typeof h.icon === 'string' ? <Icon name={h.icon} /> : <CategoryIcon icon={h.icon.icon} hue={h.icon.hue} size="s" />}
            <span>{h.label}</span>
            {h.detail && <small>{h.detail}</small>}
            {h.group !== 'Do' && <small className="palette-group">{h.group}</small>}
          </li>
        ))}
      </ul>
      {hits.length === 0 && <p className="palette-none">Nothing is called “{query}”.</p>}
    </dialog>
  );
}

const KEYS: [string, [string, string][]][] = [
  ['Everywhere', [['Ctrl K', 'Find anything'], ['N', 'New entry'], ['Alt 1 to 6', 'Go to a page'], ['Ctrl Z', 'Undo the last change'], ['Esc', 'Close, or go back one step'], ['?', 'This list']]],
  ['In lists', [['↑ ↓', 'Move between rows'], ['Enter', 'Open the row'], ['Right click', 'What you can do with it']]],
  ['On a page', [['/', 'Search entries, on Log'], ['[  ]', 'Previous and next month, on Budget and Insights'], ['Tab', 'Next amount, on Budget']]],
];
export const KeysSheet = ({ onClose }: { onClose: () => void }) => (
  <Sheet title="Keyboard shortcuts" onClose={onClose} isQuestion icon="keyboard">
    <div className="keys">
      {KEYS.map(([title, keys]) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>{keys.map(([k, what]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{what}</dd></div>)}</dl>
        </section>
      ))}
    </div>
  </Sheet>
);
