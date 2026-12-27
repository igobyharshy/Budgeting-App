// Builds the Windows installer and the portable app, on Windows, macOS or Linux.
const path = require('node:path');

// To make the uninstaller, electron-builder runs a small Windows program, which
// on Linux takes 32-bit Wine. It can also read the file directly, but only does
// so on a Mac. Saying yes here uses that way everywhere but Windows.
if (process.platform !== 'win32') {
  const library = path.dirname(require.resolve('app-builder-lib/package.json'));
  require(path.join(library, 'out/util/macosVersion.js')).isMacOsCatalina = () => true;
}

const { Arch, build, Platform } = require('electron-builder');

const { version } = require('../package.json');

// Where the app looks for updates. The update test points it at a server of its own.
const publish = process.env.UPDATES_URL
  ? { provider: 'generic', url: process.env.UPDATES_URL }
  : { provider: 'github', owner: 'igobyharshy', repo: 'spendwell-updates' };

build({
  targets: Platform.WINDOWS.createTarget(process.env.UPDATES_URL ? ['nsis'] : ['nsis', 'portable'], Arch.x64),
  config: { extraMetadata: { version: process.env.APP_VERSION || version }, publish },
  publish: 'never',
}).catch(error => {
  console.error(error);
  process.exit(1);
});
