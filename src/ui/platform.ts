import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

import { goBack } from './router';

/** Hands the user a file. Resolves to false when they back out. */
export async function saveFile(name: string, data: Uint8Array): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    // Android's web view cannot download, so the file goes to the share sheet.
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    let binary = '';
    for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
    const { uri } = await Filesystem.writeFile({ path: name, data: btoa(binary), directory: Directory.Cache });
    try {
      await Share.share({ title: name, files: [uri] });
      return true;
    } catch {
      return false;
    }
  }
  const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'application/zip' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Android's Back closes an open sheet, then empties the sentence, then goes back through the pages, then leaves the app. */
export function handleBackButton() {
  if (!Capacitor.isNativePlatform()) return;
  void NativeApp.addListener('backButton', () => {
    const sheet = [...document.querySelectorAll('dialog[open]')].at(-1);
    const clear = document.querySelector<HTMLElement>('.sentence-clear');
    if (sheet) sheet.dispatchEvent(new Event('cancel', { cancelable: true }));
    else if (clear) clear.click();
    else if (!goBack()) void NativeApp.minimizeApp();
  });
}
