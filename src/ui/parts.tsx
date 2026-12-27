// Small Material 3 pieces that more than one screen uses.
import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';

import type { Category, Group } from '../engine/types';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Sheet } from './Sheet';
import { goUp, link } from './router';
import { useUpdates } from './updater';

/** A top app bar. `up` is the page above, for pages that are inside another. */
export function TopBar({ title, up, children }: { title: ReactNode; up?: string; children?: ReactNode }) {
  return (
    <header className="top-bar">
      {up && <button type="button" className="icon-button" aria-label="Back" onClick={() => goUp(up)}><Icon name="back" /></button>}
      <h1>{title}</h1>
      <div className="top-bar-actions">{children}</div>
    </header>
  );
}

export function SettingsButton() {
  const hasUpdate = Boolean(useUpdates()?.latest);
  return (
    <a className="icon-button settings-button" aria-label={hasUpdate ? 'Settings, update available' : 'Settings'} {...link('#/settings')}>
      <Icon name="settings" />
      {hasUpdate && <span className="update-dot" />}
    </a>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: string; prefix?: string };

/** An outlined text field. */
export function TextField({ label, error, hint, prefix, ...input }: FieldProps) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={error ? 'field field-wrong' : 'field'}>
      <label htmlFor={id}>{label}</label>
      <div className="field-box">
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <input id={id} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} {...input} />
      </div>
      {note && <p id={`${id}-note`} className="field-note" role={error ? 'alert' : undefined}>{note}</p>}
    </div>
  );
}

export const MoneyField = (props: Omit<FieldProps, 'prefix'>) => (
  <TextField prefix="₹" inputMode="decimal" autoComplete="off" placeholder="0" {...props} />
);

export function SelectField({ label, value, onChange, children, hint }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-box">
        <select id={id} value={value} onChange={e => onChange(e.target.value)}>{children}</select>
      </div>
      {hint && <p className="field-note">{hint}</p>}
    </div>
  );
}

/** The user's groups and categories as options. */
export function CategoryOptions({ groups, except }: { groups: Group[]; except?: string }) {
  return groups
    .filter(g => !g.hidden)
    .map(g => ({ ...g, categories: g.categories.filter(c => !c.hidden && c.id !== except) }))
    .filter(g => g.categories.length)
    .map(g => (
      <optgroup key={g.id} label={g.name}>
        {g.categories.map((c: Category) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </optgroup>
    ));
}

/** A connected button group: one choice out of a few. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className="sr-only">{label}</legend>
      {options.map(o => (
        <label key={o.value}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.value === value && <Icon name="check" />}{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function SwitchRow({ label, detail, checked, onChange }: { label: string; detail?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="switch-row">
      <span><span className="switch-label">{label}</span>{detail && <small>{detail}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  );
}

/** One tappable line in a list. */
export function ListRow({ icon, label, detail, end, onClick, danger }: {
  icon: IconName; label: string; detail?: string; end?: ReactNode; onClick: () => void; danger?: boolean;
}) {
  return (
    <button type="button" className={danger ? 'list-row danger' : 'list-row'} onClick={onClick}>
      <Icon name={icon} />
      <span className="list-text"><span>{label}</span>{detail && <small>{detail}</small>}</span>
      {end}
    </button>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <Icon name="mark" className="empty-mark" />
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** Asks before something that cannot be taken back. */
export function Confirm({ title, children, action, onConfirm, onClose }: { title: string; children: ReactNode; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="sheet-text">{children}</div>
      <div className="sheet-actions">
        <button type="button" className="button text" onClick={onClose}>Cancel</button>
        <button type="button" className="button filled-danger" onClick={onConfirm}>{action}</button>
      </div>
    </Sheet>
  );
}

/** `share` is 0 to 1. More than 1 fills the bar. */
export const Bar = ({ share, tone }: { share: number; tone: 'good' | 'short' | 'over' | 'plain' }) => (
  <span className={`bar bar-${tone}`} aria-hidden="true"><span style={{ scale: `${Math.min(1, Math.max(0, share))} 1` }} /></span>
);
