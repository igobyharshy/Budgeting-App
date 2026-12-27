// Prints the file that tells installed Android apps about the newest version.
// node scripts/android-feed.mjs <apk> <version> <where the apk can be downloaded>
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const [apk, version, url] = process.argv.slice(2);
const file = await readFile(apk);
// The same sum as in android/app/build.gradle.
const [major, minor, patch] = version.split('.').map(Number);
console.log(JSON.stringify({
  versionCode: major * 10000 + minor * 100 + patch,
  versionName: version,
  url,
  size: file.length,
  sha256: createHash('sha256').update(file).digest('hex'),
}));
