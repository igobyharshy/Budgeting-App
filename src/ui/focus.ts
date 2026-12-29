// Keeps the keyboard's place on a computer. When the button that was pressed goes away with
// what it did, focus would fall back to the start of the page. It moves to the nearest thing instead.
const REACHABLE = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex="0"]';
const isUsable = (node: HTMLElement) => node.isConnected && !node.matches(':disabled') && node.offsetParent !== null;

type Place = { node: HTMLElement; area: HTMLElement | null; at: number };

export function keepFocus(screen: HTMLElement): () => void {
  let last: Place | null = null;
  let row: { node: HTMLElement; at: number } | null = null;

  const reachable = (area: HTMLElement) => [...area.querySelectorAll<HTMLElement>(REACHABLE)].filter(isUsable);
  const rows = () => [...screen.querySelectorAll<HTMLElement>('.page [data-row]')];
  const remember = (e: FocusEvent) => {
    const node = e.target as HTMLElement;
    const area = node.closest<HTMLElement>('.pane-body, .page');
    last = { node, area, at: area ? reachable(area).indexOf(node) : -1 };
    if (node.matches('.page [data-row]')) row = { node, at: rows().indexOf(node) };
  };
  const restore = () => {
    if (!last || isUsable(last.node) || document.activeElement !== document.body || document.querySelector('dialog[open]')) return;
    const { area, at } = last;
    const near = area?.isConnected ? reachable(area) : [];
    const back = row && (row.node.isConnected ? row.node : rows()[Math.min(row.at, rows().length - 1)]);
    const next = near[Math.min(Math.max(at, 0), near.length - 1)] ?? back ?? screen.querySelector<HTMLElement>('h1');
    last = null;
    next?.focus({ preventScroll: true });
  };
  // Enter on a row opens it beside the list, and that is where the work goes on.
  const enter = (e: KeyboardEvent) => {
    const from = e.target as HTMLElement;
    if (e.key !== 'Enter' || !from.matches('.page [data-row]')) return;
    setTimeout(() => {
      const isStill = document.activeElement === from || document.activeElement === document.body;
      const pane = from.closest('.screen')?.querySelector<HTMLElement>('.pane-body');
      if (isStill && pane && !pane.contains(from)) reachable(pane)[0]?.focus();
    }, 60);
  };
  // The browser lets go of a disabled button a frame later.
  const watcher = new MutationObserver(() => setTimeout(restore, 40));
  watcher.observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  screen.addEventListener('focusin', remember);
  screen.addEventListener('keydown', enter);
  return () => {
    watcher.disconnect();
    screen.removeEventListener('focusin', remember);
    screen.removeEventListener('keydown', enter);
  };
}
