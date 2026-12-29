# Spendwell

A budget you keep by saying what you spent. Type "McChicken burger 556 using my SBI card" and Spendwell logs it, takes it out of the right category, and shows what is left. It runs in the browser, as a Windows app and as an Android app, and syncs between them.

<p>
<img src="docs/phone.png" width="240" alt="A sentence with two purchases typed into the phone app, and what was understood below it">
<img src="docs/phone-budget.png" width="240" alt="The Budget page on a phone, with money ready to assign and what is left in each category">
<img src="docs/desktop.png" width="640" alt="The Budget page on a computer, with assigned, spent and available columns and one category open beside them">
<img src="docs/desktop-playful.png" width="640" alt="The same page in the Playful style, with rounded tiles and big numbers">
</p>

## Run it

Needs Node 22 or newer.

```sh
npm install
npm run dev                      # development server
npm test                         # rules, budget and storage tests
npm run build && npm run e2e     # browser tests, phone and desktop
```

The sync tests are skipped unless `TEST_DATABASE_URL` points at an empty Postgres database. They drop and create schemas in it, so never point it at the live one.

## Build the apps

| App | Command | Result |
|---|---|---|
| Web | `npm run build` | `dist/`, which any static host can serve |
| Windows | `npm run build`, then `npm install` and `npm run build` in `desktop/` | `desktop/release/`, an installer and a portable app |
| Android | `npm run android` (needs JDK 21 and Android SDK 36, with `ANDROID_HOME` set) | `android/app/build/outputs/apk/debug/app-debug.apk` |

The Windows app is not signed, so Windows asks before running the installer the first time. Updates from inside the app do not ask.

## Put out an update

1. Raise `version` in `package.json`, for example from `1.1.0` to `1.2.0`. Both apps take their version from there.
2. Merge to `main`.

`.github/workflows/release.yml` then builds both apps and puts them in [spendwell-updates](https://github.com/igobyharshy/spendwell-updates), a public repository with installers and no source. Installed apps look there when they open and every four hours. Merging without raising the version releases nothing.

It needs two secrets in this repository, under Settings, Secrets and variables, Actions:

| Secret | What it is |
|---|---|
| `UPDATES_TOKEN` | A fine-grained token with Contents: read and write on `spendwell-updates` only. Releases stop when it expires; installed apps keep working. |
| `SPENDWELL_KEYSTORE` | The Android signing key: its password on the first line, then the keystore in base64. |

Android only installs an update that is signed with the same key as the app on the phone. Keep a copy of the key somewhere safe: without it, everyone has to uninstall Spendwell once.

`.github/workflows/update-test.yml` installs an old version on Windows and on an Android emulator, updates it from inside the app and checks that the entries are still there.

## How it fits together

| Folder | What it does |
|---|---|
| `src/parser` | Turns a sentence or a pasted bank message into entries with rules. No AI model, no network. |
| `src/budget` | The words, dates and choices around the budget: bill matching, plans for assigning money, bank messages. |
| `src/engine` | The only code that talks to Actual's engine (`@actual-app/api`), and the account and sync client (`cloud.ts`). |
| `src/ui` | The screens. `app.css` has what both devices share and the phone layout, `pc.css` the computer layout, `playful.css` the Playful style. `tokens.css` comes from `npm run theme`. |
| `supabase` | The sync server: tables in a private `sync` schema and the `budget-sync` Edge Function. |
| `desktop` | The Windows shell around the web build. `updates.cjs` updates it. |
| `android` | The Capacitor project around the web build. `AppUpdate.java` updates it. |

To fix a sentence the app misreads, add it to `src/parser/sentences.ts` with the right answer, then change the rules until every sentence passes.

The name lives in `src/app.config.ts`. The app ids are in `capacitor.config.ts`, `android/app/build.gradle` and `desktop/package.json`.

## How it looks

The design follows the skill in `.claude/skills/harshy-design-system`. Phones and computers share pages, words and colours, and each has its own layout: four tabs and sheets on a phone, and a sidebar, tables, side panes and right-click menus on a computer. Press `?` on a computer for the shortcuts.

Under Settings, Appearance, you can pick light or dark, one of twelve colours and, on a computer, the Standard or Playful style. To change a colour, edit `scripts/theme.mjs` and run `npm run theme`. `npm test` checks that text stays readable in all of them.

## Rules the app follows

- Only money you have can be assigned. What is ready to assign, what is in categories and what is kept for next month always add up to what is in your accounts.
- What is left in a category carries over to the next month. Overspending does not: it comes out of next month's money unless you cover it.
- Moving money between your own accounts, including paying a card bill, is not spending. Refunds reduce spending on the day they arrive.
- A bill stays due until it is paid or skipped. Logging a purchase with the bill's name pays it.
- Amounts are whole paise. Nothing is saved until every entry in the sentence is complete.
- Unsaid dates and times mean now. A date without a year is the last time that day came round.
- When a phrase such as "SBI card" fits two accounts, the app asks once and remembers.
- Actual stores dates without a time, so the time goes in the transaction's `imported_id` and account details go in the account's note. A backup still opens in Actual.

## Sync

Signing in is optional. Without it, everything stays on the device. With it, every change is sent to the `budget-sync` function on Supabase and picked up by your other devices, and the app keeps working offline in between. The function speaks Actual's own sync protocol and checks the sign-in on each request. Only its service role can read the tables, and the data is not end-to-end encrypted, so whoever runs the Supabase project can read it.

To use another Supabase project, run the migration in `supabase/migrations`, deploy `supabase/functions/budget-sync` without JWT verification (it checks tokens itself), and set the address and publishable key in `src/app.config.ts`.

## Licences

The budgeting engine is from [Actual Budget](https://github.com/actualbudget/actual), copyright James Long, under the MIT licence. This app is separate from Actual Budget and YNAB. Notices are in `public/licences.txt`, which the app links to under Settings.
