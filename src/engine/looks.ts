// What each category starts as: its icon and colour, and where it goes in a new budget.

/** The eight category colours. src/ui/tokens.css has the tones for each. */
export const HUES = ['orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink', 'red'] as const;

export type Look = { icon: string; hue: number };

export const TEMPLATE: { group: string; categories: { name: string; look: Look; isStarter?: boolean }[] }[] = [
  {
    group: 'Needs',
    categories: [
      { name: 'Rent', look: { icon: 'home', hue: 4 } },
      { name: 'Groceries', look: { icon: 'basket', hue: 2 }, isStarter: true },
      { name: 'Bills', look: { icon: 'bill', hue: 1 }, isStarter: true },
      { name: 'Transport', look: { icon: 'car', hue: 3 }, isStarter: true },
      { name: 'Health', look: { icon: 'heart', hue: 7 }, isStarter: true },
      { name: 'Education', look: { icon: 'school', hue: 5 } },
    ],
  },
  {
    group: 'Wants',
    categories: [
      { name: 'Eating out', look: { icon: 'food', hue: 0 }, isStarter: true },
      { name: 'Shopping', look: { icon: 'bag', hue: 6 }, isStarter: true },
      { name: 'Entertainment', look: { icon: 'movie', hue: 5 }, isStarter: true },
      { name: 'Travel', look: { icon: 'flight', hue: 4 } },
      { name: 'Gifts', look: { icon: 'gift', hue: 7 } },
      { name: 'Other', look: { icon: 'other', hue: 4 }, isStarter: true },
    ],
  },
  {
    group: 'Savings',
    categories: [
      { name: 'Emergency fund', look: { icon: 'shield', hue: 3 }, isStarter: true },
      { name: 'Big purchase', look: { icon: 'party', hue: 5 } },
    ],
  },
];

const KNOWN = new Map(TEMPLATE.flatMap(g => g.categories.map(c => [c.name.toLowerCase(), c] as const)));

const GUESSES: [RegExp, Look][] = [
  [/rent|house|home|society/, { icon: 'home', hue: 4 }],
  [/fuel|petrol|car|bike|commute/, { icon: 'car', hue: 3 }],
  [/trip|holiday|vacation|flight/, { icon: 'flight', hue: 4 }],
  [/gift|festival|diwali|donation/, { icon: 'gift', hue: 7 }],
  [/kid|child|baby|school|course|book/, { icon: 'school', hue: 5 }],
  [/pet|dog|cat\b/, { icon: 'pet', hue: 0 }],
  [/gym|fitness|sport/, { icon: 'gym', hue: 2 }],
  [/food|restaurant|coffee|dining/, { icon: 'food', hue: 0 }],
  [/phone|internet|subscription|electric|water|insurance|emi|tax/, { icon: 'bill', hue: 1 }],
  [/save|saving|fund|invest|emergency/, { icon: 'savings', hue: 2 }],
];

/** An icon and colour for a category that has none saved. */
export function guessLook(name: string): Look {
  const lower = name.toLowerCase();
  const known = KNOWN.get(lower)?.look ?? GUESSES.find(([re]) => re.test(lower))?.[1];
  if (known) return known;
  // The same name always gets the same colour.
  const sum = [...lower].reduce((n, c) => n + c.charCodeAt(0), 0);
  return { icon: 'label', hue: sum % HUES.length };
}
