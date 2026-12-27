import { Capacitor } from '@capacitor/core';
import { useSyncExternalStore } from 'react';

/**
 * A phone and a computer get their own layouts, not one that stretches. The
 * Windows app is always a computer and the Android app always a phone. On the
 * web it takes a wide window and a mouse.
 */
export type Device = 'phone' | 'pc';

export const isWindowsApp = typeof location !== 'undefined' && location.protocol === 'app:';
// index.html asks the same question before the first paint.
const wide = typeof matchMedia === 'undefined' ? null : matchMedia('(min-width: 861px) and (hover: hover) and (pointer: fine)');

export const currentDevice = (): Device => (isWindowsApp || (!Capacitor.isNativePlatform() && wide?.matches) ? 'pc' : 'phone');

const listeners = new Set<() => void>();
export function startDevice() {
  const mark = () => {
    document.documentElement.dataset.device = currentDevice();
    listeners.forEach(l => l());
  };
  mark();
  document.documentElement.toggleAttribute('data-windows-app', isWindowsApp);
  wide?.addEventListener('change', mark);
}

export const useDevice = () => useSyncExternalStore(
  listener => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  currentDevice,
);
export const useIsPC = () => useDevice() === 'pc';
