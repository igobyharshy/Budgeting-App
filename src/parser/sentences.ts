import type { ParserAccount } from './types';

export const NOW = new Date(2026, 11, 24, 14, 0); // Thursday
const TODAY = '2026-12-24';
const YESTERDAY = '2026-12-23';

export const ACCOUNTS: ParserAccount[] = [
  { id: 'SBI Savings', name: 'SBI Savings', bank: 'SBI', type: 'bank' },
  { id: 'SBI Credit Card', name: 'SBI Credit Card', bank: 'SBI', type: 'credit' },
  { id: 'HDFC Savings', name: 'HDFC Savings', bank: 'HDFC', type: 'bank' },
  { id: 'HDFC Credit Card', name: 'HDFC Credit Card', bank: 'HDFC', type: 'credit' },
  { id: 'ICICI Credit Card', name: 'ICICI Credit Card', bank: 'ICICI', type: 'credit' },
  { id: 'Cash', name: 'Cash', type: 'cash' },
];

/** text, [item contains, rupees][], date, time (null is now), account (null asks), category, type */
export type Sentence = [
  string, [string, number][], string, string | null, string | null, (string | null)?, string?,
];

/** Written while designing the rules. */
export const DESIGN: Sentence[] = [
  ['Hey, I bought a McChicken burger and I bought chicken, and then it was about ₹556. I paid it using my SBI credit card.', [['mcchicken burger', 556]], TODAY, null, 'SBI Credit Card', 'Eating out'],
  ['coffee 180 cash', [['coffee', 180]], TODAY, null, 'Cash', 'Eating out'],
  ['spent 250 on lunch yesterday using gpay from HDFC', [['lunch', 250]], YESTERDAY, null, 'HDFC Savings', 'Eating out'],
  ['Uber to airport for 640 rupees at 6:30 am, HDFC credit card', [['uber', 640]], TODAY, '06:30', 'HDFC Credit Card', 'Transport'],
  ['chai 20, auto 150 and lunch 240 in cash', [['chai', 20], ['auto', 150], ['lunch', 240]], TODAY, null, 'Cash', 'Eating out'],
  ['paid two thousand five hundred for electricity from SBI savings', [['electricity', 2500]], TODAY, null, 'SBI Savings', 'Bills'],
  ['kal petrol dalwaya 500 ka cash', [['petrol', 500]], YESTERDAY, null, 'Cash', 'Transport'],
  ['bought 2 pizzas for 798 on Swiggy last night with ICICI', [['pizza', 798]], YESTERDAY, '21:00', 'ICICI Credit Card', 'Eating out'],
  ['groceries 1,245.50 on 20th December HDFC debit card', [['groceries', 1245.5]], '2026-12-20', null, 'HDFC Savings', 'Groceries'],
  ['rent 18k from HDFC account on 1st December', [['rent', 18000]], '2026-12-01', null, 'HDFC Savings', 'Bills'],
  ['salary 85000 credited to HDFC account', [['salary', 85000]], TODAY, null, 'HDFC Savings', 'Income', 'income'],
  ['dhai sau ka recharge kiya cash', [['recharge', 250]], TODAY, null, 'Cash', 'Bills'],
  ['movie tickets on Saturday 700 ICICI', [['movie', 700]], '2026-12-19', null, 'ICICI Credit Card', 'Entertainment'],
  ['medicine 340 sbi upi', [['medicine', 340]], TODAY, null, 'SBI Savings', 'Health'],
  ['refund of 499 from Amazon to my ICICI card', [['amazon', 499]], TODAY, null, 'ICICI Credit Card', 'Shopping', 'refund'],
];

/** Everyday sentences from the research, written before the first run of the prototype. */
export const EVERYDAY: Sentence[] = [
  ['Hey so I just had biryani with friends, it came to around 1,150 rupees, paid by HDFC credit card', [['biryani', 1150]], TODAY, null, 'HDFC Credit Card', 'Eating out'],
  ['Ordered paneer and milk from Blinkit, 312 bucks, SBI UPI', [['paneer', 312]], TODAY, null, 'SBI Savings', 'Groceries'],
  ['Took a Rapido to office this morning, 87 rupees cash', [['rapido', 87]], TODAY, '09:00', 'Cash', 'Transport'],
  ['Three samosas for sixty rupees cash', [['samosa', 60]], TODAY, null, 'Cash', 'Eating out'],
  ['I gave the maid 3000 in cash on Monday', [['maid', 3000]], '2026-12-21', null, 'Cash', 'Bills'],
  ['Netflix renewed for 649 on my ICICI card', [['netflix', 649]], TODAY, null, 'ICICI Credit Card', 'Bills'],
  ['Bought shoes from Myntra for ₹2,499 using HDFC credit card day before yesterday', [['shoes', 2499]], '2026-12-22', null, 'HDFC Credit Card', 'Shopping'],
  ['aaj subah doodh aur bread liya 95 rupaye cash', [['doodh', 95]], TODAY, '09:00', 'Cash', 'Groceries'],
  ['parso auto mein 120 rupaye diye cash', [['auto', 120]], '2026-12-22', null, 'Cash', 'Transport'],
  ['doctor fees 800, medicines 450, paid with SBI debit card', [['doctor', 800], ['medicine', 450]], TODAY, null, 'SBI Savings', 'Health'],
  ['Filled petrol worth twelve hundred using HDFC credit card', [['petrol', 1200]], TODAY, null, 'HDFC Credit Card', 'Transport'],
  ['Dinner at 9 pm yesterday 1800 ICICI card', [['dinner', 1800]], YESTERDAY, '21:00', 'ICICI Credit Card', 'Eating out'],
  ['Got a haircut, 250, cash', [['haircut', 250]], TODAY, null, 'Cash', 'Health'],
  ['Jio recharge 299 gpay SBI', [['recharge', 299]], TODAY, null, 'SBI Savings', 'Bills'],
  ['Train tickets on IRCTC 1,430.75 on 15 December HDFC debit card', [['train', 1430.75]], '2026-12-15', null, 'HDFC Savings', 'Transport'],
  ['Split dinner with Rahul, my share was 425, cash', [['dinner', 425]], TODAY, null, 'Cash', 'Eating out'],
  ['5 kg atta 260 rupees cash', [['atta', 260]], TODAY, null, 'Cash', 'Groceries'],
  ['Bought a birthday gift for mom 1.5k ICICI', [['gift', 1500]], TODAY, null, 'ICICI Credit Card', 'Shopping'],
  ['Parking 40 and toll 85 cash', [['parking', 40], ['toll', 85]], TODAY, null, 'Cash', 'Transport'],
  ['withdrew 5000 from SBI savings', [['', 5000]], TODAY, null, 'SBI Savings', null, 'transfer'],
  ['Received 2000 from Priya in my HDFC account', [['priya', 2000]], TODAY, null, 'HDFC Savings', 'Income', 'income'],
  ['Paid 99 for Spotify 3 days ago with ICICI credit card', [['spotify', 99]], '2026-12-21', null, 'ICICI Credit Card', 'Bills'],
  ['Gym membership six thousand rupees HDFC credit card', [['gym', 6000]], TODAY, null, 'HDFC Credit Card', 'Health'],
  ['Had dosa and filter coffee at Saravana Bhavan for 210, paid cash at 8:30 am', [['dosa', 210]], TODAY, '08:30', 'Cash', 'Eating out'],
  ['Phone cover 199 Amazon ICICI', [['phone cover', 199]], TODAY, null, 'ICICI Credit Card', 'Shopping'],
  ['teen sau pachas ka khana khaya cash', [['khana', 350]], TODAY, null, 'Cash', 'Eating out'],
  ['Paid the plumber 700 cash on 12/12', [['plumber', 700]], '2026-12-12', null, 'Cash', 'Bills'],
  ['Bought a book called 1984 for 299 rupees with SBI credit card', [['1984', 299]], TODAY, null, 'SBI Credit Card', 'Shopping'],
  ['Ola 230 and then lunch was 180, both on SBI UPI', [['ola', 230], ['lunch', 180]], TODAY, null, 'SBI Savings', 'Transport'],
  ['The total was 1,340 for vegetables and fruits, HDFC UPI', [['vegetables', 1340]], TODAY, null, 'HDFC Savings', 'Groceries'],
];

/** The deliberately hard set. The prototype got 6 of these 20. */
export const HARD: Sentence[] = [
  ['I paid 500 for groceries but got 50 back cash', [['groceries', 450]], TODAY, null, 'Cash'],
  ['Actually it was 300 not 350 for the cab cash', [['cab', 300]], TODAY, null, 'Cash'],
  ['Rahul paid 600 for dinner and I owe him half', [['dinner', 300]], TODAY, null, null],
  ['bought iPhone 15 cover for 499 ICICI', [['iphone 15 cover', 499]], TODAY, null, 'ICICI Credit Card'],
  ['2 coffees 180 each cash', [['coffee', 360]], TODAY, null, 'Cash'],
  ['tea ten rupees and samosa fifteen rupees cash', [['tea', 10], ['samosa', 15]], TODAY, null, 'Cash'],
  ['bought mexican burger for five fifty six SBI credit card', [['mexican burger', 556]], TODAY, null, 'SBI Credit Card'],
  ['lunch one twenty cash', [['lunch', 120]], TODAY, null, 'Cash'],
  ['S B I credit card 450 medicines', [['medicine', 450]], TODAY, null, 'SBI Credit Card'],
  ['paid 1200 to Sharma ji for tuition via phonepe from SBI', [['tuition', 1200]], TODAY, null, 'SBI Savings'],
  ['dinner with Amit and Priya 1500 HDFC credit card', [['dinner', 1500]], TODAY, null, 'HDFC Credit Card'],
  ['groceries 800 last week HDFC UPI', [['groceries', 800]], '2026-12-17', null, 'HDFC Savings'],
  ["didn't buy the shoes for 2000", [], TODAY, null, null],
  ['electricity bill 1,02,500 HDFC savings', [['electricity', 102500]], TODAY, null, 'HDFC Savings'],
  ['Bus 30 going and 30 coming back cash', [['bus', 60]], TODAY, null, 'Cash'],
  ['auto ko sattar rupaye diye cash', [['auto', 70]], TODAY, null, 'Cash'],
  ['swiggy order 456 with 100 off so paid 356 ICICI', [['swiggy', 356]], TODAY, null, 'ICICI Credit Card'],
  ['paid credit card bill 12000 HDFC credit card from SBI savings', [['bill', 12000]], TODAY, null, 'SBI Savings', null, 'transfer'],
  ['Uber 220 rupees yesterday and today 240 rupees cash', [['uber', 220], ['uber', 240]], YESTERDAY, null, 'Cash'],
  ['five hundred rupees petrol cash', [['petrol', 500]], TODAY, null, 'Cash'],
];

/** Written after the rules above passed, then used to fix what they still got wrong. */
export const LATER: Sentence[] = [
  ['Hey I just grabbed a coffee for two forty at Blue Tokai with my HDFC credit card', [['coffee', 240]], TODAY, null, 'HDFC Credit Card', 'Eating out'],
  ['Bought two shirts from Decathlon, 1,299 each, ICICI', [['shirts', 2598]], TODAY, null, 'ICICI Credit Card', 'Shopping'],
  ['transferred 5000 from SBI savings to HDFC savings', [['', 5000]], TODAY, null, 'SBI Savings', null, 'transfer'],
  ['paid my SBI credit card bill of 8,450 from HDFC', [['bill', 8450]], TODAY, null, 'HDFC Savings', null, 'transfer'],
  ['deposited 10000 cash in SBI', [['', 10000]], TODAY, null, 'Cash', null, 'transfer'],
  ['got salary 90000 in HDFC', [['salary', 90000]], TODAY, null, 'HDFC Savings', 'Income', 'income'],
  ['Lunch with Meera and Dev split 3 ways 1800 HDFC credit card', [['lunch with meera and dev', 600]], TODAY, null, 'HDFC Credit Card', 'Eating out'],
  ['zomato 389 yesterday at 9:15 pm cash', [['zomato', 389]], YESTERDAY, '21:15', 'Cash', 'Eating out'],
  ['12 eggs and bread 150 cash', [['eggs, bread', 150]], TODAY, null, 'Cash', 'Groceries'],
  ['bought a phone charger at Croma for one thousand two hundred ninety nine rupees SBI debit', [['phone charger', 1299]], TODAY, null, 'SBI Savings', 'Shopping'],
  ['medicine 230 plus 40 delivery cash', [['medicine', 270]], TODAY, null, 'Cash', 'Health'],
  ['500 petrol 200 chai cash', [['petrol', 500], ['chai', 200]], TODAY, null, 'Cash', 'Transport'],
  ['Movie tickets 2 x 350 icici', [['movie tickets', 700]], TODAY, null, 'ICICI Credit Card', 'Entertainment'],
  ['haircut 300, no wait, 350 cash', [['haircut', 350]], TODAY, null, 'Cash', 'Health'],
  ['bought milk 60 at 8 in the morning cash', [['milk', 60]], TODAY, '08:00', 'Cash', 'Groceries'],
  ['bought medicines worth 5 hundred and 20 from Apollo sbi upi', [['medicines', 520]], TODAY, null, 'SBI Savings', 'Health'],
  ['Flat 302 rent 18000 SBI savings', [['rent', 18000]], TODAY, null, 'SBI Savings', 'Bills'],
  ['got 500 back from Ravi in cash', [['ravi', 500]], TODAY, null, 'Cash', 'Income', 'income'],
  ['Ravi returned 500 cash', [['ravi', 500]], TODAY, null, 'Cash', 'Income', 'income'],
  ['returned 500 to Ravi cash', [['ravi', 500]], TODAY, null, 'Cash'],
  ['bought half kg paneer 220 cash', [['paneer', 220]], TODAY, null, 'Cash', 'Groceries'],
];
