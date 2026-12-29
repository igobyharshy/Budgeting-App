// Small pieces that more than one screen uses.
import { useId, useState } from 'react';
import type { FocusEvent, InputHTMLAttributes, ReactNode } from 'react';
import { flushSync } from 'react-dom';

import type { Category, Group } from '../engine/types';
import { useIsPC } from './device';
import { groupDigits } from './format';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Sheet } from './Sheet';
import { goUp, link } from './router';
import { useUpdates } from './updater';

/**
 * The bar at the top of a page: an app bar on a phone, and on a computer the
 * window's title bar, with the page's name and its controls.
 */
export function TopBar({ title, up, children }: { title: ReactNode; /** The page above, on a phone. */ up?: string; children?: ReactNode }) {
  const isPC = useIsPC();
  return (
    <header className="top-bar">
      {up && !isPC && <button type="button" className="icon-button" aria-label="Back" onClick={() => goUp(up)}><Icon name="back" /></button>}
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  );
}

/** The sidebar has it on a computer. */
export function SettingsButton() {
  const isPC = useIsPC();
  const hasUpdate = Boolean(useUpdates()?.latest);
  if (isPC) return null;
  return (
    <a className="icon-button settings-button" aria-label={hasUpdate ? 'Settings, update available' : 'Settings'} {...link('#/settings')}>
      <Icon name="settings" />
      {hasUpdate && <span className="update-dot" />}
    </a>
  );
}

/** Previous, the month, next. The name keeps its width, so the arrows stay where they are. */
export function MonthSwitch({ label, onPrevious, onNext, onNow }: { label: string; onPrevious: (() => void) | null; onNext: (() => void) | null; /** Back to this month, when it is another one. */ onNow: (() => void) | null }) {
  const isPC = useIsPC();
  return (
    <div className={onNow ? 'month-switch month-switch-other' : 'month-switch'}>
      <button type="button" className="icon-button" aria-label="Previous month" title={isPC ? 'Previous month ([)' : undefined} disabled={!onPrevious} onClick={onPrevious ?? undefined} data-key="["><Icon name="previous" /></button>
      <h2 aria-live="polite">{label}</h2>
      <button type="button" className="icon-button" aria-label="Next month" title={isPC ? 'Next month (])' : undefined} disabled={!onNext} onClick={onNext ?? undefined} data-key="]"><Icon name="next" /></button>
      {onNow && <button type="button" className="button text" onClick={onNow}>This month</button>}
    </div>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: ReactNode; prefix?: string };

/** An outlined text field. */
export function TextField({ label, error, hint, prefix, ...input }: FieldProps) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={error ? 'field field-wrong' : 'field'}>
      <label htmlFor={id}>{label}</label>
      <div className="field-box">
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <input id={id} data-autofocus={input.autoFocus || undefined} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} {...input} />
      </div>
      {note && <p id={`${id}-note`} className="field-note" role={error ? 'alert' : undefined}>{note}</p>}
    </div>
  );
}

/** What is typed replaces the amount. Waits for the click to have placed the cursor. */
export function selectAll(input: HTMLInputElement) {
  const digits = () => input.value.replace(/\D/g, '');
  const before = digits();
  // Fast typing can be there first, and must not be typed over.
  requestAnimationFrame(() => {
    if (document.activeElement === input && digits() === before) input.select();
  });
}

/** Shows an amount with its commas while it is not being typed. */
export function useGrouped(value: string) {
  const [isTyping, setIsTyping] = useState(false);
  return {
    shown: isTyping ? value : groupDigits(value),
    typing: {
      onFocus: (e: FocusEvent<HTMLInputElement>) => {
        setIsTyping(true);
        selectAll(e.currentTarget);
      },
      onBlur: () => setIsTyping(false),
    },
  };
}

export function AmountInput({ value, onFocus, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onBlur'> & { value: string }) {
  const { shown, typing } = useGrouped(value);
  return <input inputMode="decimal" autoComplete="off" value={shown} {...props} onBlur={typing.onBlur} onFocus={e => { typing.onFocus(e); onFocus?.(e); }} />;
}

export function MoneyField({ value, ...props }: Omit<FieldProps, 'prefix' | 'value'> & { value: string }) {
  const { shown, typing } = useGrouped(value);
  return <TextField prefix="₹" inputMode="decimal" autoComplete="off" placeholder="0" value={shown} {...typing} {...props} />;
}

export function SelectField({ label, name, value, onChange, children, hint }: { label: string; /** Read out in place of a short label. */ name?: string; value: string; onChange: (value: string) => void; children: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-box">
        <select id={id} aria-label={name} value={value} onChange={e => onChange(e.target.value)}>{children}</select>
      </div>
      {hint && <p className="field-note">{hint}</p>}
    </div>
  );
}

/** A name that is changed where it stands. Empty or taken names go back to what they were. */
export function NameField({ label, name, isTaken, onRename }: { label: string; name: string; isTaken: (name: string) => boolean; onRename: (name: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const next = (text ?? '').trim();
  const isWrong = text !== null && (!next || isTaken(next));
  return (
    <input
      className="name-field" aria-label={label} title={isWrong ? (next ? 'You already have one with this name' : 'It needs a name') : 'Rename'}
      aria-invalid={isWrong || undefined} spellCheck={false} value={text ?? name}
      onFocus={() => setText(name)}
      onChange={e => setText(e.target.value)}
      onBlur={() => {
        if (text !== null && !isWrong && next !== name) onRename(next);
        setText(null);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.stopPropagation();
          const field = e.currentTarget;
          flushSync(() => setText(name));
          field.blur();
        }
      }}
    />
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

/** A segmented button: one choice out of a few. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className="sr-only">{label}</legend>
      {options.map(o => (
        <label key={o.value}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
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
export function Confirm({ title, children, action, isReady = true, onConfirm, onClose }: { title: string; children: ReactNode; action: string; isReady?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose} isQuestion>
      <div className="sheet-text">{children}</div>
      <div className="sheet-actions">
        <button type="button" className="button text" data-autofocus autoFocus onClick={onClose}>Cancel</button>
        <button type="button" className="button filled-danger" aria-disabled={!isReady} onClick={() => isReady && onConfirm()}>{action}</button>
      </div>
    </Sheet>
  );
}

/** How much of the money is used, 0 to 1. */
export const Bar = ({ share, isOver }: { share: number; isOver: boolean }) => (
  <span className={isOver ? 'bar bar-over' : 'bar'} aria-hidden="true"><span style={{ scale: `${Math.min(1, Math.max(0, share))} 1` }} /></span>
);
