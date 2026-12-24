---
name: business-logic-audit
description: Find logical inconsistencies in the budgeting app's business rules, such as totals that disagree between screens, money rounding errors, wrong month boundaries, transfers counted as spending, and flows that allow impossible states. Use when asked to audit, review or check business logic, calculations, data models, requirements or specs, and before shipping any feature that reads or changes money. For visual or UX review use impeccable or mobile-design-review.
argument-hint: "[feature, folder, spec or 'whole app']"
---

# Business logic audit

Check that the app's rules agree with each other, with the code, and with what the screen tells the user. Report only by default. Fix code only when the user asks.

## 1. Write down the rules first

Read the spec, schema, types, calculation code, API handlers and UI copy in scope. List each rule in one plain sentence with where it comes from (`file:line` or the spec section). Include rules that exist only as UI text, such as "resets on the 1st".

Mark a rule **unstated** when the code depends on it but nothing defines it. Unstated rules are findings. Do not invent the intended answer. Put the question to the user with a recommended default.

## 2. Compare the rules

For each pair that touches the same number, date or status, ask whether both can be true. Look for:

- one figure computed in two places with different filters, rounding or date ranges
- a rule in the spec that the code does not enforce, or enforces only in the UI
- a label that promises something the calculation does not do
- a state one flow can create and another flow cannot handle

## 3. Check the budgeting rules

Skip a row only when the feature does not exist, and say that you skipped it.

| Area | Must hold |
|---|---|
| Money | Stored as integer minor units or a decimal type, never a binary float. Currency travels with the amount. Minor units come from the currency (JPY has 0, KWD has 3). |
| Rounding | One rounding rule, applied at one point. Split parts add up exactly to the original, with a defined owner for the leftover cent. |
| Sign | One convention for income, expense and refund, used in storage, sums and display. |
| Transfers | Moving money between own accounts changes neither income nor spending. Paying a credit card bill is a transfer, so the original purchases are not counted twice. |
| Refunds | Reduce spending in the category, and have a defined month: the purchase's or the refund's. |
| Balances | Account balance = opening balance + every posted entry. Net worth subtracts debts. |
| Budget totals | Remaining = budgeted + rollover - spent. Category totals add up to the overall total, including uncategorized spending. |
| Rollover | Defined for both unspent and overspent amounts. Editing a past month updates every later month that depends on it. |
| Periods | Each transaction falls in exactly one period. Boundaries use the user's time zone, with a defined rule for users who travel and for daylight saving. |
| Recurring items | The 29th to 31st have a rule in shorter months. Editing the series has a rule for past and future items. Generating twice creates no duplicate. |
| Pending | Pending and posted versions of one purchase count once. |
| Multi-currency | Historical totals use a stored rate, so past months do not change when today's rate does. |
| Percentages | A zero budget or zero income does not divide by zero. Over 100% displays sensibly. |
| Goals | Contributions are not both saved and still available to spend. Over-funding and withdrawals are defined. |
| Deletion | Deleting an account or category has a defined result for its transactions, budgets and history. |
| Sync and retries | A repeated submit creates one entry. Edits from two devices have a defined winner. |
| Shared budgets | Permissions are enforced on the server. A member who leaves has a defined effect on history. |

## 4. Prove it with numbers

Work at least one example by hand for each calculation, then run the real code on the same input and compare. Pick inputs that break rules: 0, 0.01, a negative, a three-way split of 10.00, the last day of January, 29 February, a transaction at 23:59 local time, and a refund in the next month.

If the code cannot be run, say so and label the finding **by reading only**.

## 5. Report

Order findings by harm to the user: wrong money first, then lost data, blocked flows, and confusing wording.

For each finding give:

1. **What conflicts**: the two rules or places, each with its location.
2. **Example**: concrete input, what the app shows, and what it should show.
3. **Effect**: what the user would wrongly believe or do.
4. **Fix**: the smallest change, plus the test that would catch it again.

Finish with the unstated rules that need a decision and the rows that were not checked. If nothing is wrong, say that and list what was checked. Do not add filler findings.
