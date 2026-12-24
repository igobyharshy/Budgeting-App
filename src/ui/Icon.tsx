import add from '@material-symbols/svg-500/rounded/add.svg?raw';
import back from '@material-symbols/svg-500/rounded/arrow_back.svg?raw';
import forward from '@material-symbols/svg-500/rounded/arrow_forward.svg?raw';
import category from '@material-symbols/svg-500/rounded/category.svg?raw';
import close from '@material-symbols/svg-500/rounded/close.svg?raw';
import remove from '@material-symbols/svg-500/rounded/delete.svg?raw';
import download from '@material-symbols/svg-500/rounded/download.svg?raw';
import date from '@material-symbols/svg-500/rounded/event.svg?raw';
import time from '@material-symbols/svg-500/rounded/schedule.svg?raw';
import type from '@material-symbols/svg-500/rounded/sync_alt.svg?raw';
import account from '@material-symbols/svg-500/rounded/account_balance_wallet.svg?raw';

const ICONS = { add, back, forward, category, close, remove, download, date, time, type, account };
export type IconName = keyof typeof ICONS;

export const Icon = ({ name }: { name: IconName }) => (
  // The markup is bundled from the icon package, never from user input.
  <span className="icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
);
