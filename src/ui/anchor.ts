// On a computer things open next to what was clicked. This keeps track of where that was.
const GAP = 4;
const EDGE = 8;

let point = { x: 0, y: 0 };
let isPointer = false;
if (typeof document !== 'undefined') {
  const remember = (e: PointerEvent | MouseEvent) => { point = { x: e.clientX, y: e.clientY }; isPointer = true; };
  document.addEventListener('pointerdown', remember, true);
  document.addEventListener('contextmenu', remember, true);
  document.addEventListener('keydown', () => { isPointer = false; }, true);
}

export const wasPointer = () => isPointer;

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Rows are as wide as the page, so on those it is the pointer that counts. */
export function anchorFor(opener: Element | null): Box | null {
  if (!opener || opener === document.body || !opener.isConnected) return null;
  const box = opener.getBoundingClientRect();
  if (!box.width) return null;
  if (box.width <= 280) return box;
  const isNear = point.y >= box.top - 2 && point.y <= box.bottom + 2 && point.x >= box.left && point.x <= box.right;
  const x = isNear ? point.x : box.left + 24;
  return { left: x, right: x, top: box.top, bottom: box.bottom };
}

export const pointBox = (x: number, y: number): Box => ({ left: x, right: x, top: y, bottom: y });

/** Below the anchor when it fits, otherwise above, and always inside the window. */
export function placeAt(node: HTMLElement, anchor: Box | null, align: 'start' | 'end' = 'start') {
  const { offsetWidth: w, offsetHeight: h } = node;
  let left = anchor ? (align === 'end' ? anchor.right - w : anchor.left) : (innerWidth - w) / 2;
  let top = anchor ? anchor.bottom + GAP : innerHeight * 0.16;
  if (anchor && top + h > innerHeight - EDGE) top = anchor.top - GAP - h >= EDGE ? anchor.top - GAP - h : innerHeight - EDGE - h;
  left = Math.max(EDGE, Math.min(left, innerWidth - w - EDGE));
  top = Math.max(EDGE, top);
  node.style.left = `${Math.round(left)}px`;
  node.style.top = `${Math.round(top)}px`;
  // It may grow downwards while it is open, never past the window.
  node.style.maxHeight = `${Math.round(innerHeight - top - EDGE)}px`;
}
