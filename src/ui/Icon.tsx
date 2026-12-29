import add from '@material-symbols/svg-500/rounded/add.svg?raw';
import account from '@material-symbols/svg-500/rounded/account_balance_wallet.svg?raw';
import accountFill from '@material-symbols/svg-500/rounded/account_balance_wallet-fill.svg?raw';
import bank from '@material-symbols/svg-500/rounded/account_balance.svg?raw';
import back from '@material-symbols/svg-500/rounded/arrow_back.svg?raw';
import forward from '@material-symbols/svg-500/rounded/arrow_forward.svg?raw';
import chart from '@material-symbols/svg-500/rounded/bar_chart.svg?raw';
import chartFill from '@material-symbols/svg-500/rounded/bar_chart-fill.svg?raw';
import category from '@material-symbols/svg-500/rounded/category.svg?raw';
import check from '@material-symbols/svg-500/rounded/check.svg?raw';
import checkCircle from '@material-symbols/svg-500/rounded/check_circle-fill.svg?raw';
import previous from '@material-symbols/svg-500/rounded/chevron_left.svg?raw';
import next from '@material-symbols/svg-500/rounded/chevron_right.svg?raw';
import close from '@material-symbols/svg-500/rounded/close.svg?raw';
import cloud from '@material-symbols/svg-500/rounded/cloud_done.svg?raw';
import cloudOff from '@material-symbols/svg-500/rounded/cloud_off.svg?raw';
import card from '@material-symbols/svg-500/rounded/credit_card.svg?raw';
import remove from '@material-symbols/svg-500/rounded/delete.svg?raw';
import download from '@material-symbols/svg-500/rounded/download.svg?raw';
import logPage from '@material-symbols/svg-500/rounded/edit_note.svg?raw';
import logPageFill from '@material-symbols/svg-500/rounded/edit_note-fill.svg?raw';
import edit from '@material-symbols/svg-500/rounded/edit.svg?raw';
import date from '@material-symbols/svg-500/rounded/event.svg?raw';
import repeat from '@material-symbols/svg-500/rounded/event_repeat.svg?raw';
import target from '@material-symbols/svg-500/rounded/flag.svg?raw';
import loan from '@material-symbols/svg-500/rounded/handshake.svg?raw';
import lock from '@material-symbols/svg-500/rounded/lock.svg?raw';
import signOut from '@material-symbols/svg-500/rounded/logout.svg?raw';
import more from '@material-symbols/svg-500/rounded/more_vert.svg?raw';
import up from '@material-symbols/svg-500/rounded/arrow_upward.svg?raw';
import down from '@material-symbols/svg-500/rounded/arrow_downward.svg?raw';
import grip from '@material-symbols/svg-500/rounded/drag_handle.svg?raw';
import keyboard from '@material-symbols/svg-500/rounded/keyboard.svg?raw';
import palette from '@material-symbols/svg-500/rounded/palette.svg?raw';
import visible from '@material-symbols/svg-500/rounded/visibility.svg?raw';
import cash from '@material-symbols/svg-500/rounded/payments.svg?raw';
import budget from '@material-symbols/svg-500/rounded/donut_small.svg?raw';
import budgetFill from '@material-symbols/svg-500/rounded/donut_small-fill.svg?raw';
import bills from '@material-symbols/svg-500/rounded/calendar_month.svg?raw';
import billsFill from '@material-symbols/svg-500/rounded/calendar_month-fill.svg?raw';
import time from '@material-symbols/svg-500/rounded/schedule.svg?raw';
import search from '@material-symbols/svg-500/rounded/search.svg?raw';
import settings from '@material-symbols/svg-500/rounded/settings.svg?raw';
import settingsFill from '@material-symbols/svg-500/rounded/settings-fill.svg?raw';
import move from '@material-symbols/svg-500/rounded/swap_horiz.svg?raw';
import sync from '@material-symbols/svg-500/rounded/sync.svg?raw';
import type from '@material-symbols/svg-500/rounded/sync_alt.svg?raw';
import trend from '@material-symbols/svg-500/rounded/trending_up.svg?raw';
import tune from '@material-symbols/svg-500/rounded/tune.svg?raw';
import upload from '@material-symbols/svg-500/rounded/upload.svg?raw';
import hidden from '@material-symbols/svg-500/rounded/visibility_off.svg?raw';
import warning from '@material-symbols/svg-500/rounded/warning.svg?raw';

import food from '@material-symbols/svg-500/rounded/restaurant-fill.svg?raw';
import basket from '@material-symbols/svg-500/rounded/shopping_basket-fill.svg?raw';
import car from '@material-symbols/svg-500/rounded/directions_car-fill.svg?raw';
import bill from '@material-symbols/svg-500/rounded/receipt_long-fill.svg?raw';
import heart from '@material-symbols/svg-500/rounded/favorite-fill.svg?raw';
import bag from '@material-symbols/svg-500/rounded/shopping_bag-fill.svg?raw';
import movie from '@material-symbols/svg-500/rounded/movie-fill.svg?raw';
import other from '@material-symbols/svg-500/rounded/grid_view-fill.svg?raw';
import home from '@material-symbols/svg-500/rounded/home-fill.svg?raw';
import school from '@material-symbols/svg-500/rounded/school-fill.svg?raw';
import flight from '@material-symbols/svg-500/rounded/flight-fill.svg?raw';
import gift from '@material-symbols/svg-500/rounded/redeem-fill.svg?raw';
import shield from '@material-symbols/svg-500/rounded/shield-fill.svg?raw';
import party from '@material-symbols/svg-500/rounded/celebration-fill.svg?raw';
import pet from '@material-symbols/svg-500/rounded/pets-fill.svg?raw';
import gym from '@material-symbols/svg-500/rounded/fitness_center-fill.svg?raw';
import savings from '@material-symbols/svg-500/rounded/savings-fill.svg?raw';
import label from '@material-symbols/svg-500/rounded/bookmark-fill.svg?raw';
import coffee from '@material-symbols/svg-500/rounded/local_cafe-fill.svg?raw';
import child from '@material-symbols/svg-500/rounded/child_care-fill.svg?raw';
import plant from '@material-symbols/svg-500/rounded/potted_plant-fill.svg?raw';
import bolt from '@material-symbols/svg-500/rounded/bolt-fill.svg?raw';
import mark from './mark.svg?raw';

/** The icons a category can have, by the name saved with it. */
export const CATEGORY_ICONS = {
  food, coffee, basket, home, bill, bolt, car, flight, bag, gift, heart, gym, school, child, pet, movie, plant, shield, savings, party, label, other,
};
export const CATEGORY_ICON_NAMES: Record<keyof typeof CATEGORY_ICONS, string> = {
  food: 'Cutlery', coffee: 'Coffee cup', basket: 'Basket', home: 'House', bill: 'Bill', bolt: 'Lightning', car: 'Car', flight: 'Plane', bag: 'Shopping bag',
  gift: 'Gift', heart: 'Heart', gym: 'Dumbbell', school: 'Graduation cap', child: 'Child', pet: 'Paw', movie: 'Film', plant: 'Plant', shield: 'Shield',
  savings: 'Piggy bank', party: 'Party popper', label: 'Bookmark', other: 'Squares',
};

const ICONS = {
  add, account, accountFill, bank, back, forward, chart, chartFill, category, check, checkCircle, previous, next, close, grip, cloud, cloudOff, card, remove, download,
  logPage, logPageFill, edit, date, repeat, target, loan, lock, signOut, more, cash, budget, budgetFill, bills, billsFill, time, search, settings, settingsFill,
  move, sync, type, trend, tune, upload, hidden, visible, warning, mark, up, down, keyboard, palette, ...CATEGORY_ICONS,
};
export type IconName = keyof typeof ICONS;

export const Icon = ({ name, className = '' }: { name: IconName; className?: string }) => (
  // The markup is bundled from the icon package, never from user input.
  <span className={`icon ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
);

/** A category's icon in its own colour. */
export function CategoryIcon({ icon, hue, size = 'm' }: { icon: string; hue: number; size?: 's' | 'm' | 'l' }) {
  const name = icon in CATEGORY_ICONS ? (icon as IconName) : 'label';
  return (
    <span
      className={`tile tile-${size} tile-category`}
      style={{ '--hue': `var(--category-${hue})`, '--hue-container': `var(--category-${hue}-container)`, '--on-hue-container': `var(--on-category-${hue}-container)` } as React.CSSProperties}
      aria-hidden="true"
    >
      <Icon name={name} />
    </span>
  );
}
