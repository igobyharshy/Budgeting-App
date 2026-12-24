# Kharcha

A budgeting app where you log an expense by typing or dictating one sentence. It runs in the browser on Windows and Android, and as an Android APK. "Kharcha" is a working title.

<img src="docs/phone.png" width="300" alt="A sentence with the item, amount and account highlighted, above a card showing what was understood">

## Run it

Needs Node 22 or newer.

```sh
npm install
npm run dev        # development server
npm test           # parser and storage tests
npm run build && npm run e2e   # browser tests, phone and desktop
```

## Build the APK

Needs JDK 21 and the Android SDK (platform 36), with `ANDROID_HOME` set.

```sh
npm run android    # android/app/build/outputs/apk/debug/app-debug.apk
```

Android only installs an update over an app signed with the same key. Debug builds use `~/.android/debug.keystore`, so keep that file if you change computers.

## How it fits together

| Folder | What it does |
|---|---|
| `src/parser` | Turns a sentence into entries with rules. No AI model, no network. `sentences.ts` holds the test sentences. |
| `src/engine` | The only code that talks to Actual's engine (`@actual-app/api`), which stores everything on the device. |
| `src/ui` | The screens. `tokens.css` comes from `scripts/theme.mjs`. |
| `android` | The Capacitor project around the web build. |

To fix a sentence the app misreads, add it to `src/parser/sentences.ts` with the right answer, then change the rules until every sentence passes.

## Rules the app follows

- Amounts are whole paise. Nothing is saved until every entry in the sentence is complete.
- Unsaid dates and times mean now. A date without a year is the last time that day came round.
- Moving money between your own accounts, including paying a card bill, is not spending. Refunds reduce spending on the day they arrive.
- When a phrase such as "SBI card" fits two accounts, the app asks once and remembers. Nicknames can be removed under Accounts.
- Actual stores dates without a time, so the time goes in the transaction's `imported_id` and account details go in the account's note. A backup still opens in Actual.
- Android's cloud backup is off, so entries leave the phone only when you download a backup.

## Licences

The budgeting engine is from [Actual Budget](https://github.com/actualbudget/actual), copyright James Long, under the MIT licence. This app is separate from Actual Budget and YNAB. Notices are in `public/licences.txt`, which the app links to under Accounts.
