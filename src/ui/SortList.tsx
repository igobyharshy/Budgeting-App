// Entries without a category, with the category to pick right there.
import * as engine from '../engine';
import type { Log } from '../engine';
import { fieldsFromLog, toDraft } from './draft';
import { dayLabel, inr } from './format';
import { Icon } from './Icon';
import { CategoryOptions } from './parts';
import { useStore } from './store';

export function SortList({ logs, onOpen }: { logs: Log[]; onOpen: (log: Log) => void }) {
  return <ul className="group rows sort-list">{logs.map(l => <SortRow key={l.id} log={l} onOpen={onOpen} />)}</ul>;
}

function SortRow({ log, onOpen }: { log: Log; onOpen: (log: Log) => void }) {
  const { accounts, groups, accountById, categoryById, change } = useStore();
  const pick = (category: string) => {
    const fields = fieldsFromLog(log);
    let id = log.id;
    void change(
      `${log.item} is ${categoryById.get(category)?.name} now.`,
      async () => { id = await engine.replaceLog(id, toDraft({ ...fields, category }, accounts)); },
      async () => { id = await engine.replaceLog(id, toDraft(fields, accounts)); },
    );
  };
  return (
    <li className="sort-row">
      <button type="button" className="row" data-row onClick={() => onOpen(log)}>
        <span className="row-text">
          <span className="row-item">{log.item || 'Transfer'}</span>
          <span className="row-detail"><span>{dayLabel(log.date)}</span><span>{accountById.get(log.accountId)?.name}</span></span>
        </span>
        <span className="row-amount">{inr(log.amount)}</span>
      </button>
      <span className="chip">
        <Icon name="category" /><span className="chip-label" aria-hidden="true">Pick</span>
        <select aria-label={`Category for ${log.item}`} value="" onChange={e => pick(e.target.value)}>
          <option value="" disabled>Pick a category</option>
          <CategoryOptions groups={groups} />
        </select>
      </span>
    </li>
  );
}
