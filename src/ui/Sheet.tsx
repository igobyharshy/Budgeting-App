import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { Icon } from './Icon';

type Props = { title: string; onClose: () => void; children: ReactNode };

/** A bottom sheet on phones and a dialog on wider screens. */
export function Sheet({ title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const node = dialog.current;
    opener.current = document.activeElement;
    if (node && !node.open) node.showModal();
    return () => {
      node?.close();
      // Back to what opened it, so a keyboard user does not start over.
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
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
      className="sheet"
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
            if (e.pointerType === 'mouse' || (e.target as Element).closest('button')) return;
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
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
