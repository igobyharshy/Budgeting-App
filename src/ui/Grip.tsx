// The handle that moves a row in a list: drag it, tap it for a menu, or use the arrow keys.
import { useRef } from 'react';

import { Icon } from './Icon';
import { useMenu } from './Menu';

type Props = {
  name: string;
  /** The list in its order, and where this row stands in it. The row is the parent of this handle. */
  ids: string[];
  at: number;
  /** `beforeId` is the row it should stand in front of. Null is the end. */
  onMove: (beforeId: string | null) => void;
};

export function Grip({ name, ids, at, onMove }: Props) {
  const drag = useRef<{ y: number; to: number; isMoving: boolean } | null>(null);
  const wasDragged = useRef(false);
  const moveTo = (to: number) => {
    if (to === at || to < 0 || to >= ids.length) return;
    onMove(ids.filter((_, i) => i !== at)[to] ?? null);
  };
  const { openMenu, menu } = useMenu(name, () => [
    { icon: 'up', label: 'Move up', disabled: at === 0, onClick: () => moveTo(at - 1) },
    { icon: 'down', label: 'Move down', disabled: at === ids.length - 1, onClick: () => moveTo(at + 1) },
  ]);
  const rowsOf = (handle: HTMLElement) => [...handle.closest('ul')!.children].slice(0, ids.length) as HTMLElement[];

  return (
    <>
      <button
        type="button"
        className="icon-button grip"
        aria-label={`Move ${name}`}
        aria-haspopup="menu"
        disabled={ids.length < 2}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, to: at, isMoving: false };
          wasDragged.current = false;
        }}
        onPointerMove={e => {
          const d = drag.current;
          if (!d) return;
          const by = e.clientY - d.y;
          if (!d.isMoving && Math.abs(by) < 6) return;
          d.isMoving = wasDragged.current = true;
          const rows = rowsOf(e.currentTarget);
          const own = rows[at]!;
          const middle = own.offsetTop + own.offsetHeight / 2 + by;
          d.to = rows.filter((r, i) => i !== at && r.offsetTop + r.offsetHeight / 2 < middle).length;
          rows.forEach((r, i) => {
            const shift = i === at ? by : i > at && i <= d.to ? -own.offsetHeight : i < at && i >= d.to ? own.offsetHeight : 0;
            r.style.translate = `0 ${shift}px`;
          });
          own.dataset.dragged = '';
        }}
        onLostPointerCapture={e => {
          const d = drag.current;
          drag.current = null;
          for (const r of rowsOf(e.currentTarget)) {
            r.style.translate = '';
            delete r.dataset.dragged;
          }
          if (d?.isMoving) moveTo(d.to);
        }}
        onPointerCancel={() => { drag.current = null; }}
        onClick={() => { if (!wasDragged.current) openMenu(); }}
        onKeyDown={e => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          moveTo(at + (e.key === 'ArrowUp' ? -1 : 1));
        }}
      ><Icon name="grip" /></button>
      {menu}
    </>
  );
}
