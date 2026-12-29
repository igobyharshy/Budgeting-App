// The one place for the name. The Android package id is in capacitor.config.ts
// and android/app/build.gradle; the desktop id is in desktop/package.json.
export const APP_NAME = 'Spendwell';

const PROJECT = 'https://vzxxxlvyqicsszobxceb.supabase.co';
const env = import.meta.env ?? {};

/** Public by design: the key only lets a client ask to sign in. */
export const SUPABASE_URL: string = env.VITE_SUPABASE_URL ?? PROJECT;
export const SUPABASE_KEY = 'sb_publishable_MQxVJ8Pm0ciSXgu8tSVyiA_kTcanGVE';
export const SYNC_URL = `${SUPABASE_URL}/functions/v1/budget-sync`;
