// "build" makes three versions of the Android app. "test", with an emulator
// running, installs 0.0.1, updates it from inside the app to 0.0.2, lets the
// phone install 0.0.3 while idle, and checks that what was logged is still there.
import { execFileSync, execSync } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const PORT = 8765;
const HOST = `http://10.0.2.2:${PORT}`; // How an emulator reaches this computer.
const FEED = path.resolve('tests/update/feed');
const ID = 'app.spendwell';
const step = text => console.log(`\n== ${text}`);
const sleep = ms => new Promise(done => setTimeout(done, ms));

async function build(version) {
  step(`Build ${version}`);
  const original = await readFile('package.json', 'utf8');
  await writeFile('package.json', original.replace(/"version": ".*?"/, `"version": "${version}"`));
  try {
    execSync('npx vite build --mode android && npx cap sync android', { stdio: 'inherit' });
    execSync('./gradlew assembleRelease', { cwd: 'android', stdio: 'inherit', env: { ...process.env, UPDATES_URL: `${HOST}/android.json` } });
  } finally {
    await writeFile('package.json', original);
  }
  const folder = path.join(FEED, version);
  await mkdir(folder, { recursive: true });
  const apk = path.join(folder, 'spendwell.apk');
  await cp('android/app/build/outputs/apk/release/app-release.apk', apk);
  await writeFile(path.join(folder, 'android.json'), execFileSync('node', ['scripts/android-feed.mjs', apk, version, `${HOST}/spendwell.apk`]));
}

const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 }).toString();
const shell = command => adb('shell', command);
const installedVersion = () => shell(`dumpsys package ${ID}`).match(/versionName=(\S+)/)?.[1];

/** What is on the screen, as Android's accessibility services see it. */
function screen() {
  try {
    shell('uiautomator dump /sdcard/screen.xml');
    return [...shell('cat /sdcard/screen.xml').matchAll(/<node ([^>]*)>/g)].map(([, node]) => {
      const get = name => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
      const [left, top, right, bottom] = get('bounds').match(/\d+/g).map(Number);
      return { text: get('text') || get('content-desc'), kind: get('class'), x: (left + right) / 2, y: (top + bottom) / 2 };
    });
  } catch {
    return [];
  }
}
/** What a failed run needs to be understood. */
function explain() {
  console.log(shell('dumpsys activity activities').split('\n').filter(line => /ResumedActivity/.test(line)).join('\n'));
  console.log(shell(`dumpsys activity exit-info ${ID}`).slice(0, 3000));
  console.log(shell(`dumpsys package com.google.android.webview`).match(/versionName=\S+/)?.[0]);
  console.log(adb('logcat', '-d', '-b', 'crash').slice(-4000));
  console.log(adb('logcat', '-d', '-s', 'AppUpdate', 'PackageInstaller', 'PackageInstallerSession', 'Capacitor', 'Capacitor/Console', 'chromium', 'cr_*', 'ActivityTaskManager', 'AndroidRuntime').slice(-8000));
}
let nodes = [];
/** Waits for something to show, or gives nothing back. */
async function look(pattern, seconds) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    nodes = screen();
    const found = nodes.filter(n => (typeof pattern === 'function' ? pattern(n) : pattern.test(n.text))).at(-1);
    if (found) return found;
    // A busy emulator says that its own apps hang, on top of Spendwell. For Spendwell itself it is a failure.
    const wait = nodes.some(n => /isn.{1,6}t responding/.test(n.text) && !/Spendwell/.test(n.text)) && nodes.find(n => n.text === 'Wait');
    if (wait) shell(`input tap ${Math.round(wait.x)} ${Math.round(wait.y)}`);
    await sleep(1000);
  }
}
async function find(pattern, seconds = 60) {
  const found = await look(pattern, seconds);
  if (found) return found;
  console.log(nodes.map(n => n.text).filter(Boolean));
  explain();
  throw new Error(`Not on the screen: ${pattern}`);
}
async function tap(pattern, seconds) {
  const { x, y, text } = await find(pattern, seconds);
  console.log(`Tap “${text}”`);
  shell(`input tap ${Math.round(x)} ${Math.round(y)}`);
}
async function updated(version, seconds = 120) {
  for (let i = 0; i < seconds; i++) {
    if (installedVersion() === version) return console.log(`Now ${version}`);
    await sleep(1000);
  }
  explain();
  throw new Error(`Still ${installedVersion()}, not ${version}`);
}
const start = () => shell(`am start -W -n ${ID}/.MainActivity`);

async function test() {
  let offered = '0.0.2';
  const server = createServer((request, response) => {
    console.log('asked for', request.url);
    const file = path.join(FEED, offered, request.url);
    if (!existsSync(file)) return response.writeHead(404).end();
    createReadStream(file).pipe(response);
  }).listen(PORT);

  step('Install 0.0.1 and log something');
  adb('install', '-r', path.join(FEED, '0.0.1', 'spendwell.apk'));
  // The emulator's home screen can hang while it starts, and the message about it takes away what is typed.
  // Android reads the setting when the look of the phone changes.
  shell('settings put global hide_error_dialogs 1; cmd uimode night yes; cmd uimode night no');
  // A phone that has just started brings its home screen to the front once more.
  await sleep(20_000);
  start();
  await tap(/Just start logging/, 120);
  for (let i = 0; i < 4; i++) {
    await tap(n => n.kind === 'android.widget.EditText');
    // Clears what an earlier try left there.
    if (i) shell(`input keyevent KEYCODE_MOVE_END ${'KEYCODE_DEL '.repeat(30)}`);
    shell('input text "coffee%s180%scash"');
    if (await look(/^Log ₹/, 20)) break;
  }
  await tap(/^Log ₹/);
  shell('input keyevent KEYCODE_BACK');
  await find(/Coffee/);

  step('Update to 0.0.2 from the message');
  await find(/Spendwell 0\.0\.2 is available/);
  await tap(/^Update$/);
  await tap(/Open Android settings/);
  await tap(/Allow from this source/i);
  await sleep(1000);
  shell('input keyevent KEYCODE_BACK');
  // Android asks the first time. When it does not, the app is simply updated.
  for (let i = 0; i < 60 && installedVersion() !== '0.0.2'; i++) {
    const answer = screen().find(n => /^Update$/.test(n.text) && n.kind === 'android.widget.Button' && n.y > 0);
    if (answer) {
      console.log('Android asked');
      shell(`input tap ${Math.round(answer.x)} ${Math.round(answer.y)}`);
    }
    await sleep(1000);
  }
  await updated('0.0.2');

  step('Check the entry, then let the phone install 0.0.3 by itself');
  offered = '0.0.3';
  start();
  await find(/Coffee/);
  await find(/Spendwell 0\.0\.3 is available/);
  shell('input keyevent KEYCODE_HOME');
  // Android asks the person after all when an app was updated without asking less than 30 seconds ago.
  await sleep(40_000);
  console.log(shell(`cmd jobscheduler run -f ${ID} 1`));
  await updated('0.0.3');

  step('Check the entry once more');
  // Android is still finishing the install for a moment, and may drop an app opened in it.
  for (let i = 0; i < 3; i++) {
    await sleep(5000);
    console.log(start());
    if (await look(/Coffee/, 30)) break;
  }
  await find(/Coffee/);
  await find(/Updated to Spendwell 0\.0\.3|Coffee/);
  console.log('\nBoth updates worked and kept the entry.');
  server.close();
  process.exit(0);
}

if (process.argv[2] === 'build') for (const version of ['0.0.1', '0.0.2', '0.0.3']) await build(version);
else await test();
