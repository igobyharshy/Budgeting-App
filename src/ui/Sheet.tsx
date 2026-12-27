import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { anchorFor, placeAt } from './anchor';
import { useIsPC } from './device';
import { Icon } from './Icon';
import type { IconName } from './Icon';

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** A question that has to be answered first. On a computer it sits in the middle, everything else opens where it was asked for. */
  isQuestion?: boolean;
  /** For the badge of a question. */
  icon?: IconName;
  width?: 'm' | 'l';
};

/** A bottom sheet on phones. On a computer, a small window next to what was clicked. Another title is another sheet. */
export const Sheet = (props: Props) => <SheetWindow key={props.title} {...props} />;

function SheetWindow({ title, onClose, children, isQuestion, icon = 'warning', width = 'm' }: Props) {
  const isPC = useIsPC();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    opener.current = document.activeElement;
    if (node && !node.open) {
      node.showModal();
      if (isPC && !isQuestion) placeAt(node, anchorFor(opener.current));
      // Ready to type in on a computer. On a phone that would open the keyboard, so only where typing is what it is for.
      const first = node.querySelector<HTMLElement>('[data-autofocus]')
        ?? (isPC ? node.querySelector<HTMLElement>('.sheet-body > :not(header) :is(input:not([type=hidden]), select, textarea, .filled)') : null)
        ?? node.querySelector<HTMLElement>('h2');
      first?.focus({ preventScroll: true });
    }
    return () => {
      node?.close();
      // Back to what opened it, so a keyboard user does not start over.
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus({ preventScroll: true });
    };
  }, []);

  // Swipe down on the handle or title to dismiss, as sheets do on Android.
  const drag = useRef<{ from: number; by: number } | null>(null);
  const settle = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const { by } = drag.current;
    drag.current = null;
    if (by > 96) return onClose();
    dialog.current?.style.removeProperty('translate');
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <dialog
      ref={dialog}
      className={`sheet sheet-${width}${isPC ? (isQuestion ? ' sheet-question' : ' sheet-anchored') : ''}`}
      aria-label={title}
      onCancel={e => {
        // Selects and file pickers inside send this too.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onPointerDown={e => e.target === e.currentTarget && onClose()}
    >
      <div className="sheet-body">
        <header
          onPointerDown={e => {
            if (isPC || e.pointerType === 'mouse' || (e.target as Element).closest('button')) return;
            drag.current = { from: e.clientY, by: 0 };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            if (!drag.current) return;
            drag.current.by = Math.max(0, e.clientY - drag.current.from);
            if (dialog.current) dialog.current.style.translate = `0 ${drag.current.by}px`;
          }}
          onPointerUp={settle}
          onPointerCancel={settle}
        >
          {/* Only Playful shows it. */}
          {isPC && isQuestion && <Icon name={icon} className={icon === 'warning' ? 'sheet-badge sheet-badge-warning' : 'sheet-badge'} />}
          <h2 tabIndex={-1}>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" title={isPC ? 'Close (Esc)' : undefined} onClick={onClose}><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
