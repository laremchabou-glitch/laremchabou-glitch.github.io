/**
 * Reminders as real push notifications: the cloud (Supabase function, every 5 minutes) sends
 * them at the right time even when the app is closed, so the phone, and a paired smartwatch,
 * vibrate on time. Needs the cloud account (the reminders are computed from the synced data).
 */
import { getBackend } from './sync';
import type { Settings } from './store';

export const VAPID_PUBLIC = 'BPkCU2VcyV8P1lcL48Z-nhmSXt24Nq52SxS0qs6y4mV3srSTiRo6067ufP2aeuJ_xUUod6OMOS20LJAmvSmVSZM';

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';

function key(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

export function pushPrefs(s: Settings) {
  return {
    lang: s.lang, quietStart: s.quietStart, quietEnd: s.quietEnd, tz: -new Date().getTimezoneOffset(),
    workStart: s.workStart, workEnd: s.workEnd, chargeHours: s.chargeHours, routines: s.routines,
    cats: { tasks: s.notif.tasks, calls: s.notif.calls, keys: s.notif.keys, reminders: s.notif.reminders, vehicles: s.notif.vehicles }
  };
}

async function current(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function pushEnabled(): Promise<boolean> { return !!(await current()); }

/** Ask permission, subscribe this phone and register it in the cloud. */
export async function enablePush(s: Settings): Promise<'ok' | 'denied' | 'unsupported' | 'signin'> {
  if (!pushSupported()) return 'unsupported';
  const be = await getBackend();
  if (!be?.savePush || !(await be.userId())) return 'signin';
  if ((await Notification.requestPermission()) !== 'granted') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUBLIC) }));
  await be.savePush(sub.toJSON(), pushPrefs(s));
  return 'ok';
}

export async function disablePush(): Promise<void> {
  const sub = await current();
  if (!sub) return;
  const be = await getBackend();
  await be?.deletePush?.(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe();
}

/** Keep the cloud copy of the language, quiet hours and categories up to date. */
export async function syncPushPrefs(s: Settings): Promise<void> {
  const be = await getBackend();
  if (!be || !(await be.userId())) return;
  await be.tgPrefs?.(pushPrefs(s)).catch(() => undefined);
  const sub = await current();
  if (sub && be.savePush) await be.savePush(sub.toJSON(), pushPrefs(s)).catch(() => undefined);
}

/* ------------------------------ Telegram ------------------------------ */
async function be() {
  const b = await getBackend();
  if (!b?.tgSave || !(await b.userId())) throw new Error('signin');
  return b;
}
export const tgStatus = async () => (await (await be()).tgGet!()) ?? null;
export async function tgConnect(token: string, s: Settings) {
  const b = await be();
  await b.tgSave!(token.trim(), pushPrefs(s));
  return b.tgAction!('tg-link');
}
export const tgRelink = async () => (await be()).tgAction!('tg-link');
export const tgTest = async () => (await be()).tgAction!('tg-test');
export const tgDisconnect = async () => (await be()).tgDelete!();

export async function testPush() {
  const be = await getBackend();
  if (!be?.testPush) throw new Error('unavailable');
  return be.testPush();
}
