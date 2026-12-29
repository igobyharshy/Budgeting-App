import { useImperativeHandle, useRef } from 'react';
import type { ReactNode, Ref } from 'react';

import type { Mark } from '../parser/types';
import { useIsPC } from './device';
import { Icon } from './Icon';

export type SentenceHandle = { focus: () => void; isEmpty: () => boolean };

type Props = {
  value: string;
  marks: Mark[];
  onChange: (text: string) => void;
  onEnter: () => void;
  autoFocus?: boolean;
  ref?: Ref<SentenceHandle>;
};

/** A text box that shows, in the sentence itself, which words were understood. */
export function SentenceField({ value, marks, onChange, onEnter, autoFocus, ref }: Props) {
  const isPC = useIsPC();
  const area = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    isEmpty: () => !area.current?.value.trim(),
  }), []);

  const pieces: ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    pieces.push(value.slice(at, m.start), <mark key={m.start} className={`read-${m.role}`}>{value.slice(m.start, m.end)}</mark>);
    at = m.end;
  }
  pieces.push(value.slice(at));

  return (
    <div className="sentence">
      {/* Sits exactly behind the text box and sets its height. */}
      <div className="sentence-marks" aria-hidden="true">{pieces}{'\u200b'}</div>
      <textarea
        ref={area}
        autoFocus={autoFocus}
        data-autofocus={autoFocus || undefined}
        rows={1}
        aria-label="What did you spend?"
        placeholder={isPC ? 'What did you spend? Lunch 240, SBI card' : 'Lunch 240, SBI card'}
        value={value}
        enterKeyHint="done"
        autoCapitalize="sentences"
        spellCheck={false}
        onChange={e => onChange(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onEnter();
          }
          // In a sheet, Escape closes the sheet, and the sentence is still there next time.
          if (e.key === 'Escape' && !e.currentTarget.closest('dialog')) {
            if (value) onChange('');
            else e.currentTarget.blur();
          }
        }}
      />
      {value && <button type="button" className="icon-button sentence-clear" aria-label="Clear" title={isPC ? 'Clear (Esc)' : undefined} onClick={() => { onChange(''); area.current?.focus(); }}><Icon name="close" /></button>}
    </div>
  );
}
