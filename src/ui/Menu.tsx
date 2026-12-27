import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { anchorFor, placeAt, pointBox, wasPointer } from './anchor';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export type MenuItem = { icon: IconName; label: string; detail?: string; onClick: () => void; danger?: boolean; disabled?: boolean; keys?: string } | 'line';
type Place = { x: number; y: number } | 'opener';

/** A short list of actions, opened from its button or with a right click. */
export function useMenu(label: string, items: () => MenuItem[]) {
  const [place, setPlace] = useState<Place | null>(null);
  return {
    openMenu: () => setPlace('opener'),
    onContextMenu: (e: React.MouseEvent) => {
      // Text fields keep their own menu, for pasting.
      if ((e.target as Element).closest('input, textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      // Closing the menu goes back to the row.
      (e.currentTarget.matches('[data-row]') ? e.currentTarget as HTMLElement : e.currentTarget.querySelector<HTMLElement>('[data-row]'))?.focus({ preventScroll: true });
      setPlace({ x: e.clientX, y: e.clientY });
    },
    menu: place && <Menu label={label} items={items()} place={place} onClose={() => setPlace(null)} />,
  };
}

export function MoreButton({ label, items }: { label: string; items: () => MenuItem[] }) {
  const { openMenu, menu } = useMenu(label, items);
  return (
    <>
      <button type="button" className="icon-button" aria-label={label} title={label} aria-haspopup="menu" onClick={openMenu}><Icon name="more" /></button>
      {menu}
    </>
  );
}

function Menu({ label, items, place, onClose }: { label: string; items: MenuItem[]; place: Place; onClose: () => void }): ReactNode {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    const opener = document.activeElement;
    if (!node.open) node.showModal();
    // Opened with the mouse, the first item waits for the arrow keys. It is not picked yet.
    if (wasPointer()) node.focus();
    placeAt(node, place === 'opener' ? anchorFor(opener) : pointBox(place.x, place.y), place === 'opener' ? 'end' : 'start');
    return () => {
      node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  const step = (by: number) => {
    const all = [...dialog.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[at < 0 && by < 0 ? all.length - 1 : (at + by + all.length) % all.length]?.focus();
  };
  return (
    <dialog
      ref={dialog} tabIndex={-1} className="menu" aria-label={label}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      onPointerDown={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onContextMenu={e => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          step(e.key === 'ArrowDown' ? 1 : -1);
        }
      }}
    >
      <div role="menu" aria-label={label}>
        {items.map((item, i) => item === 'line' ? <hr key={i} /> : (
          <button key={item.label} type="button" role="menuitem" className={item.danger ? 'danger' : undefined} disabled={item.disabled} onClick={() => { onClose(); item.onClick(); }}>
            <Icon name={item.icon} /><span>{item.label}{item.detail && <small>{item.detail}</small>}</span>{item.keys && <kbd>{item.keys}</kbd>}
          </button>
        ))}
      </div>
    </dialog>
  );
}
