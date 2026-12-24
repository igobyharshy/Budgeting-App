import type { AccountType } from './types';

const set = (words: string) => new Set(words.split(/\s+/).filter(Boolean));

export const CATEGORIES = [
  'Eating out',
  'Groceries',
  'Transport',
  'Bills',
  'Health',
  'Shopping',
  'Entertainment',
  'Other',
] as const;

export const INCOME_CATEGORY = 'Income';

const list = (words: string) => words.split(',').map(w => w.trim());

/** Words that decide a category. English and common Hinglish. */
export const CATEGORY_WORDS: Record<string, string[]> = {
  'Eating out': list(
    'burger, mcchicken, mcdonalds, mcdonald, pizza, dominos, kfc, coffee, starbucks, chai, tea, lunch, dinner, breakfast, brunch, biryani, dosa, idli, samosa, momo, swiggy, zomato, restaurant, cafe, snack, thali, ice cream, juice, lassi, sandwich, chaat, vada pav, pav bhaji, paratha, maggi, noodles, pasta, cake, khana, beer, bar, canteen, tiffin, paan, shawarma, roll',
  ),
  Groceries: list(
    'grocery, groceries, ration, sabzi, vegetable, milk, doodh, dahi, curd, bread, egg, fruit, atta, rice, dal, oil, sugar, blinkit, zepto, bigbasket, instamart, dmart, kirana, onion, tomato, potato, paneer, chicken, mutton, fish, soap, shampoo, detergent',
  ),
  Transport: list(
    'uber, ola, rapido, auto, rickshaw, cab, taxi, metro, bus, petrol, diesel, fuel, cng, parking, toll, fastag, train, irctc, flight, indigo, bike service, car wash, puncture',
  ),
  Bills: list(
    'electricity, bijli, wifi, broadband, internet, recharge, jio, airtel, vi, gas, cylinder, rent, water bill, netflix, spotify, hotstar, youtube premium, prime, maid, cook, plumber, electrician, carpenter, emi, insurance, maintenance, tuition, school fee, subscription',
  ),
  Health: list(
    'medicine, dawai, tablet, doctor, pharmacy, apollo, pharmeasy, hospital, clinic, blood test, gym, dentist, haircut, salon, barber, physio, protein',
  ),
  Shopping: list(
    'amazon, flipkart, myntra, meesho, ajio, shirt, tshirt, jeans, shoe, clothes, dress, kurta, headphone, earphone, charger, phone, phone cover, cover, laptop, book, gift, bag, watch, furniture',
  ),
  Entertainment: list('movie, pvr, inox, bookmyshow, concert, game, bowling, steam, museum'),
};

/** Shops and apps that are a payee even when no "from" or "at" introduces them. */
export const MERCHANTS = set(
  'swiggy zomato blinkit zepto bigbasket instamart dmart uber ola rapido irctc amazon flipkart myntra meesho ajio netflix spotify hotstar jio airtel starbucks dominos kfc mcdonalds pvr inox bookmyshow apollo pharmeasy ikea decathlon croma steam',
);

export const BANKS: { bank: string; names: string[] }[] = [
  { bank: 'SBI', names: ['sbi', 'state bank of india', 'state bank'] },
  { bank: 'HDFC', names: ['hdfc'] },
  { bank: 'ICICI', names: ['icici'] },
  { bank: 'Axis', names: ['axis'] },
  { bank: 'Kotak', names: ['kotak', 'kotak mahindra'] },
  { bank: 'PNB', names: ['pnb', 'punjab national', 'punjab national bank'] },
  { bank: 'Bank of Baroda', names: ['bob', 'bank of baroda'] },
  { bank: 'Bank of India', names: ['boi', 'bank of india'] },
  { bank: 'Canara', names: ['canara'] },
  { bank: 'Union Bank', names: ['union bank'] },
  { bank: 'IDFC First', names: ['idfc', 'idfc first'] },
  { bank: 'IndusInd', names: ['indusind'] },
  { bank: 'Yes Bank', names: ['yes bank'] },
  { bank: 'Federal', names: ['federal bank'] },
  { bank: 'RBL', names: ['rbl'] },
  { bank: 'AU', names: ['au bank', 'au small finance'] },
  { bank: 'IDBI', names: ['idbi'] },
  { bank: 'Amex', names: ['amex', 'american express'] },
  { bank: 'OneCard', names: ['onecard', 'one card'] },
];

export const UPI_WORDS: string[] = [
  'google pay', 'phone pe', 'upi', 'gpay', 'phonepe', 'paytm', 'bhim',
];
export const CASH_WORDS = set('cash nakad nakit');

/** Words that say which kind of account a bank mention means. */
export const KIND_WORDS: Record<string, AccountType | null> = {
  credit: 'credit',
  debit: 'bank',
  savings: 'bank',
  saving: 'bank',
  current: 'bank',
  account: null,
  acc: null,
  card: null,
  bank: null,
};

export const CURRENCY = set('₹ rs rs. inr rupee rupees rupaye rupay rupaiya bucks /-');

export const UNITS = set(
  'kg kgs g gm gms gram grams litre litres liter liters l ltr ml km kms people persons pieces piece pcs plates plate packets packet pack packs days hours hrs min mins minutes tickets cups cup glass glasses bottles bottle dozen % percent gb mb months nights bhk',
);

/** After one of these a number is part of the name: "iPhone 15", "platform 9". */
export const NUMBERED_NAMES = set(
  'iphone ipad galaxy pixel oneplus redmi realme poco note ps playstation xbox windows vitamin flat room gate platform sector block phase size part season episode volume class seat called named titled',
);

/** Words before a number that point to it being the price. */
export const PRICE_CUES = set(
  'for was were about around cost costs costing paid spent spend of total roughly approximately worth is ka ki ke = @ share pay to just only',
);

export const APPROX_WORDS = set('about around roughly approximately almost lagbhag approx');

/** Words that only say which leg of a trip an amount was for. */
export const LEG_WORDS = set('going coming back return returning way onward up down there');
export const EXTRA_WORDS = set('tip gst tax delivery packing');

export const SEPARATORS = set(', ; . ! ? and aur plus then & + also but phir');

export const FILLER = set(`
  hey hi ok okay so um uh umm well please log add note record i we me my mine our us the a an some it its it's that's
  was were is are be been and then also just about around roughly approximately approx almost like for of on in at from to
  with using use via by through paid pay paying payed spent spend bought buy buying got get getting gave give given
  purchased ordered had have has took take taken cost costs costing price total totally altogether overall
  rupees rupee rs inr bucks card account acc bank that this these those which who today now currently only
  ka ki ke ko se ne mein me par pe wala wali liya liye li diya diye di kiya kiye kari hua hue hui tha thi the hai hain maine
  mera meri mere aur phir ago last night morning evening afternoon ate eat drank worth amount de gaya gaye gayi khaya khayi
  khaye piya received recieved credited credit debit savings came come comes went go share split half owe owes both each all
  he she him her they them his their you your one actually sorry mean wait no not instead rather make scratch
  dalwaya dalwayi bharwaya filled yaar bhai basically maybe think guess something payment did do done lagbhag kharcha
  renewed withdrew withdraw withdrawn withdrawal transferred transfer moved move deposited deposit sent send money
  after final finally paisa paise refund refunded cashback
  grabbed picked ways kg kgs gm gms gram grams litre litres liter liters ml
`);

export const INCOME_WORDS = set('received recieved salary credited sold bonus reimbursed reimbursement');
export const REFUND_WORDS = set('refund refunded cashback');

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const matchers = Object.entries(CATEGORY_WORDS).flatMap(([category, words]) =>
  words.map(word => ({
    category,
    length: word.length,
    re: new RegExp(`(?<![\\p{L}])${escapeRegExp(word)}(?:e?s)?(?![\\p{L}])`, 'u'),
  })),
);

/** The category of the first known word, preferring the longer of two that start together. */
export function categorise(text: string): string | null {
  const lower = text.toLowerCase();
  let best: { category: string; at: number; length: number } | null = null;
  for (const { category, length, re } of matchers) {
    const at = lower.search(re);
    if (at === -1) continue;
    if (!best || at < best.at || (at === best.at && length > best.length)) {
      best = { category, at, length };
    }
  }
  return best?.category ?? null;
}
