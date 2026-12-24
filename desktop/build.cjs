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

build({ targets: Platform.WINDOWS.createTarget(['nsis', 'portable'], Arch.x64), publish: 'never' }).catch(error => {
  console.error(error);
  process.exit(1);
});
