import type { ReactNode } from 'react';

import type { EntryType } from '../parser/types';
import { takesCategory } from './draft';
import type { Fields } from './draft';
import { dayLabel, timeLabel, TYPE_LABEL } from './format';
import { CategoryIcon, Icon } from './Icon';
import type { IconName } from './Icon';
import { CategoryOptions } from './parts';
import { useStore } from './store';

function Chip({ icon, label, missing, children }: { icon: IconName | ReactNode; label: string; missing?: boolean; children: ReactNode }) {
  return (
    <span className={missing ? 'chip chip-missing' : 'chip'}>
      {typeof icon === 'string' ? <Icon name={icon as IconName} /> : icon}
      <span className="chip-label" aria-hidden="true">{label}</span>
      {children}
    </span>
  );
}

const openPicker = (e: { currentTarget: HTMLInputElement }) => {
  try {
    e.currentTarget.showPicker();
  } catch {
    // Without a picker the field can still be typed into.
  }
};

type Props = {
  fields: Fields;
  onChange: (change: Partial<Fields>) => void;
  /** Hidden when several entries share one account and date, shown below them once. */
  parts?: { account?: boolean; when?: boolean; type?: boolean };
  /** Names this entry's controls when there are several. */
  label?: string;
  note?: ReactNode;
};

export function EntryFields({ fields: f, onChange, parts, label = '', note }: Props) {
  const { accounts, groups, categoryById } = useStore();
  const show = { account: true, when: true, type: true, ...parts };
  const named = (name: string) => (label ? `${name}, ${label}` : name);
  const category = f.category ? categoryById.get(f.category) : undefined;
  return (
    <div className="entry">
      <div className="entry-main">
        <input
          className="entry-item"
          data-field="item"
          aria-label={named('Item')}
          placeholder={f.type === 'transfer' ? 'Note' : 'What was it?'}
          value={f.item}
          autoCapitalize="sentences"
          onChange={e => onChange({ item: e.target.value })}
        />
        <label className="entry-amount">
          <span aria-hidden="true">₹</span>
          <input
            data-field="amount"
            aria-label={named('Amount in rupees')}
            inputMode="decimal"
            placeholder="0"
            autoComplete="off"
            size={Math.max(2, f.amountText.length)}
            value={f.amountText}
            onChange={e => onChange({ amountText: e.target.value })}
          />
        </label>
      </div>
      {note && <p className="entry-note">{note}</p>}
      <div className="chips">
        {takesCategory(f, accounts) && (
          <Chip icon={category ? <CategoryIcon icon={category.icon} hue={category.hue} size="s" /> : 'category'} label={category?.name ?? 'Pick a category'}>
            <select aria-label={named('Category')} value={category?.id ?? ''} onChange={e => onChange({ category: e.target.value || null })}>
              <option value="">No category yet</option>
              {category?.hidden && <option value={category.id}>{category.name}</option>}
              <CategoryOptions groups={groups} />
            </select>
          </Chip>
        )}
        {show.account && <AccountChips fields={f} onChange={onChange} named={named} />}
        {show.when && <WhenChips fields={f} onChange={onChange} named={named} />}
        {show.type && (
          <Chip icon="type" label={TYPE_LABEL[f.type]}>
            <select aria-label={named('Kind')} value={f.type} onChange={e => onChange({ type: e.target.value as EntryType })}>
              {Object.entries(TYPE_LABEL).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </Chip>
        )}
      </div>
    </div>
  );
}

type ChipsProps = Pick<Props, 'fields' | 'onChange'> & { named?: (name: string) => string };

export function AccountChips({ fields: f, onChange, named = n => n }: ChipsProps) {
  const { accounts } = useStore();
  const isTransfer = f.type === 'transfer';
  const pick = (key: 'accountId' | 'toAccountId', name: string, prefix: string) => {
    const chosen = accounts.find(a => a.id === f[key]);
    return (
      <Chip icon="account" label={chosen ? prefix + chosen.name : 'Which account?'} missing={!chosen}>
        <select data-field={key} aria-label={named(name)} value={f[key] ?? ''} onChange={e => onChange({ [key]: e.target.value })}>
          {!chosen && <option value="" disabled>Choose an account</option>}
          {accounts.filter(a => !a.closed || a.id === f[key]).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Chip>
    );
  };
  return (
    <>
      {pick('accountId', isTransfer ? 'From account' : 'Account', isTransfer ? 'From ' : '')}
      {isTransfer && pick('toAccountId', 'To account', 'To ')}
    </>
  );
}

export function WhenChips({ fields: f, onChange, named = n => n }: ChipsProps) {
  return (
    <>
      <Chip icon="date" label={dayLabel(f.date)}>
        <input type="date" aria-label={named('Date')} value={f.date} onClick={openPicker} onChange={e => e.target.value && onChange({ date: e.target.value })} />
      </Chip>
      <Chip icon="time" label={f.time ? timeLabel(f.time) : 'No time'}>
        <input type="time" aria-label={named('Time')} value={f.time ?? ''} onClick={openPicker} onChange={e => e.target.value && onChange({ time: e.target.value })} />
      </Chip>
    </>
  );
}
