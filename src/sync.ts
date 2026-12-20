/**
 * Offline-first two-way sync with Supabase.
 *
 * The device stays the primary copy: every screen reads and writes IndexedDB.
 * In the background, changed records are pushed to one cloud table (`records`,
 * protected by row-level security) and changes made on other devices are pulled.
 * Change detection compares a fingerprint of each record with the fingerprint
 * stored at the last sync (table `syncState`), so no screen needs to know about sync.
 * Receipt photos go to the private storage bucket `receipts/<user id>/<photo id>`.
 */
import { useEffect, useState } from 'react';
import { db, getMeta, setMeta } from './db';
import { inArtifact } from './utils';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

import { trace, traceLog } from './trace';

/* ----------------------------- backend ----------------------------- */

export interface RemoteRow { tbl: string; id: string; data: unknown; deleted: boolean; updated_at: string }
export interface Backend {
  userId(): Promise<string | null>;
  email(): Promise<string | null>;
  pull(since: string, offset: number, limit: number): Promise<RemoteRow[]>;
  push(rows: { tbl: string; id: string; data: unknown; deleted: boolean }[]): Promise<void>;
  upload(path: string, blob: Blob): Promise<void>;
  download(path: string): Promise<Blob | null>;
  remove(paths: string[]): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, redirect: string): Promise<'session' | 'confirm'>;
  signOut(): Promise<void>;
  resetPassword(email: string, redirect: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  onAuth(cb: (event: string) => void): void;
  /** Send a diagnostic report (network only, never touches the local database). */
  diag?(id: string, data: unknown): Promise<void>;
  /** Push notifications: register this phone, remove it, send a test. */
  savePush?(sub: PushSubscriptionJSON, prefs: unknown): Promise<void>;
  deletePush?(endpoint: string): Promise<void>;
  testPush?(): Promise<{ sent: number; devices: number }>;
  /** Telegram reminders from the user's own bot. */
  tgGet?(): Promise<{ bot_name?: string; chat_id?: number } | null>;
  tgSave?(token: string, prefs: unknown): Promise<void>;
  tgPrefs?(prefs: unknown): Promise<void>;
  tgAction?(action: 'tg-link' | 'tg-test'): Promise<{ ok?: boolean; bot?: string; error?: string }>;
  tgDelete?(): Promise<void>;
}

type Win = Window & { __OPS_TEST_BACKEND?: Backend };
let backendP: Promise<Backend | null> | null = null;

/** The cloud backend, or null where it cannot run (inside the Claude preview frame). */
export function getBackend(): Promise<Backend | null> {
  if (backendP) return backendP;
  backendP = (async () => {
    const test = (window as Win).__OPS_TEST_BACKEND;
    if (test) return test;
    if (inArtifact()) return null;
    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'ops-os-auth',
        // No cross-tab Navigator lock: on Android a frozen copy of the app (Chrome tab, installed app)
        // can hold it forever and make sign-in and sync hang. One user, so a plain call is enough.
        lock: async <R>(_name: string, _timeout: number, fn: () => Promise<R>) => fn()
      }
    });
    const uid = async () => (await sb.auth.getSession()).data.session?.user.id ?? null;
    const be: Backend = {
      userId: uid,
      email: async () => (await sb.auth.getSession()).data.session?.user.email ?? null,
      async pull(since, offset, limit) {
        const { data, error } = await sb.from('records').select('tbl,id,data,deleted,updated_at').gte('updated_at', since).order('updated_at', { ascending: true }).order('tbl').order('id').range(offset, offset + limit - 1);
        if (error) throw error;
        return (data || []) as RemoteRow[];
      },
      async push(rows) {
        const u = await uid();
        if (!u) throw new Error('not signed in');
        const { error } = await sb.from('records').upsert(rows.map((r) => ({ ...r, user_id: u })), { onConflict: 'user_id,tbl,id' });
        if (error) throw error;
      },
      async upload(path, blob) {
        const { error } = await sb.storage.from('receipts').upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
        if (error) throw error;
      },
      async download(path) {
        const { data, error } = await sb.storage.from('receipts').download(path);
        if (error) return null;
        return data;
      },
      async remove(paths) {
        if (paths.length) await sb.storage.from('receipts').remove(paths);
      },
      async signIn(email, password) {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      },
      async signUp(email, password, redirect) {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        return data.session ? 'session' : 'confirm';
      },
      async signOut() { await sb.auth.signOut(); },
      async savePush(sub, prefs) {
        const u = await uid();
        if (!u || !sub.endpoint || !sub.keys) throw new Error('not signed in');
        const { error } = await sb.from('push_subscriptions').upsert({ endpoint: sub.endpoint, user_id: u, p256dh: sub.keys.p256dh, auth: sub.keys.auth, prefs, updated_at: new Date().toISOString() });
        if (error) throw error;
      },
      async tgGet() {
        const u = await uid();
        if (!u) return null;
        const { data } = await sb.from('telegram_links').select('bot_name,chat_id').eq('user_id', u).maybeSingle();
        return data;
      },
      async tgSave(token, prefs) {
        const u = await uid();
        if (!u) throw new Error('not signed in');
        const { error } = await sb.from('telegram_links').upsert({ user_id: u, bot_token: token, prefs, chat_id: null, bot_name: null, updated_at: new Date().toISOString() });
        if (error) throw error;
      },
      async tgPrefs(prefs) {
        const u = await uid();
        if (u) await sb.from('telegram_links').update({ prefs }).eq('user_id', u);
      },
      async tgAction(action) {
        const { data, error } = await sb.functions.invoke('push-reminders', { body: { action } });
        if (error) {
          // the function answers 400 with a reason (bad token, Start not pressed…)
          const ctx = (error as { context?: Response }).context;
          try { return (await ctx?.json()) as { error?: string; bot?: string }; } catch { throw error; }
        }
        return data as { ok?: boolean; bot?: string };
      },
      async tgDelete() {
        const u = await uid();
        if (u) await sb.from('telegram_links').delete().eq('user_id', u);
      },
      async deletePush(endpoint) { await sb.from('push_subscriptions').delete().eq('endpoint', endpoint); },
      async testPush() {
        const { data, error } = await sb.functions.invoke('push-reminders', { body: { action: 'test' } });
        if (error) throw error;
        return data as { sent: number; devices: number };
      },
      async diag(id, data) {
        const u = await uid();
        if (u) await sb.from('records').upsert({ user_id: u, tbl: '_diag', id, data, deleted: false }, { onConflict: 'user_id,tbl,id' });
      },
      async resetPassword(email, redirect) {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect });
        if (error) throw error;
      },
      async updatePassword(password) {
        const { error } = await sb.auth.updateUser({ password });
        if (error) throw error;
      },
      onAuth(cb) { sb.auth.onAuthStateChange((e) => cb(e)); }
    };
    return be;
  })();
  return backendP;
}

/* ------------------------------ state ------------------------------ */

export interface SyncStatus {
  available: boolean; // backend can run here
  signedIn: boolean;
  email?: string;
  state: 'idle' | 'syncing' | 'error' | 'offline';
  lastSync?: number;
  error?: string;
  pushed?: number;
  pulled?: number;
  recovery?: boolean; // password-reset link opened
}
let status: SyncStatus = { available: false, signedIn: false, state: 'idle' };
const listeners = new Set<(s: SyncStatus) => void>();
function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p };
  listeners.forEach((l) => l(status));
}
export function useSync(): SyncStatus {
  const [s, setS] = useState(status);
  useEffect(() => { listeners.add(setS); setS(status); return () => { listeners.delete(setS); }; }, []);
  return s;
}

/* --------------------------- fingerprints --------------------------- */

function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : stable(x))).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
}
/** cyrb53 hash, plenty for change detection */
function hash(str: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ':' + str.length;
}

/* ------------------------------ tables ------------------------------ */

const SYNC_TABLES = ['tasks', 'calls', 'keys', 'keyMoves', 'people', 'vehicles', 'incidents', 'notes', 'equipment', 'checklists', 'checklistStates', 'dayPlans', 'expenses', 'cashIns', 'cashCloses', 'meta', 'attachments'] as const;
type SyncTable = (typeof SYNC_TABLES)[number];
/** meta keys shared between devices (others are device settings) */
const META_SYNCED = (k: string) => k.startsWith('seq_') || k === 'templates' || k === 'weeklyReviewAt';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (t: SyncTable) => (db as any)[t] as import('dexie').Table<any, string>;
const pkOf = (t: SyncTable): string => (t === 'dayPlans' ? 'date' : t === 'meta' ? 'key' : 'id');

/** What is sent for a local record (null = never synced: demo data, device-only settings). */
function cloudData(t: SyncTable, rec: Record<string, unknown>): Record<string, unknown> | null {
  if (rec.demo) return null;
  if (t === 'meta') return META_SYNCED(String(rec.key)) ? rec : null;
  if (t === 'attachments') { const { blob: _b, ...rest } = rec; void _b; return rest; }
  return rec;
}

/* ------------------------------ engine ------------------------------ */

let running: Promise<void> | null = null;
let again = false;

/** Run one pull + push cycle (coalesces overlapping calls). */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do {
        again = false;
        // never stay on "Synchronisation…" forever (stalled network or database)
        let to: number | undefined;
        await Promise.race([cycle(), new Promise<void>((res) => { to = window.setTimeout(() => { again = false; setStatus({ state: 'error', error: 'timeout' }); res(); }, 60_000); })]);
        window.clearTimeout(to);
      } while (again);
    } finally { running = null; }
  })();
  return running;
}

async function cycle() {
  const be = await getBackend();
  if (!be) return;
  trace('sync: start');
  const uid = await be.userId();
  trace('sync: user ok');
  if (!uid) { setStatus({ signedIn: false, state: 'idle' }); return; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus({ state: 'offline' }); return; }
  setStatus({ state: 'syncing', error: undefined });
  try {
    const forcePush = await getMeta('sync_forcePush', false);
    trace('sync: meta read');
    const pulled = forcePush ? 0 : await pull(be, uid);
    if (!visible()) { setStatus({ state: 'idle' }); return; }
    const pushed = await push(be, uid);
    trace('sync: done');
    if (forcePush) { await setMeta('sync_forcePush', false); await pull(be, uid); }
    setStatus({ state: 'idle', lastSync: Date.now(), pulled, pushed });
    await setMeta('sync_lastAt', Date.now());
  } catch (e) {
    console.error('sync', e);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    setStatus({ state: offline ? 'offline' : 'error', error: e instanceof Error ? e.message : String((e as { message?: string })?.message || e) });
  }
}

async function pull(be: Backend, uid: string): Promise<number> {
  const last = await getMeta<string>('sync_lastPull', '1970-01-01T00:00:00Z');
  // small overlap: re-applying a row is harmless, missing one is not
  const since = new Date(new Date(last).getTime() - 5000).toISOString();
  let offset = 0, count = 0, maxTs = last;
  const LIMIT = 500;
  for (;;) {
    trace('pull: request');
    const rows = await be.pull(since, offset, LIMIT);
    trace(`pull: ${rows.length} rows`);
    count += await applyBatch(be, uid, rows.filter((r) => (SYNC_TABLES as readonly string[]).includes(r.tbl)));
    for (const r of rows) if (r.updated_at > maxTs) maxTs = r.updated_at;
    if (rows.length < LIMIT) break;
    offset += LIMIT;
  }
  trace(`pull: applied ${count}`);
  await setMeta('sync_lastPull', maxTs);
  trace('pull: saved');
  return count;
}

type Change = { t: SyncTable; id: string; k: string; h?: string; data?: Record<string, unknown>; del?: boolean; photo?: boolean };

/**
 * Apply a page of cloud rows. A row is skipped when this device changed the same record
 * since the last sync (the local edit wins and is pushed). Everything is read in one go and
 * written in ONE transaction, so the screens refresh once per page instead of once per record
 * (this is what made the first sync after signing in slow on a phone).
 */
async function applyBatch(be: Backend, uid: string, rows: RemoteRow[]): Promise<number> {
  if (!rows.length) return 0;
  const keys = rows.map((r) => r.tbl + ':' + r.id);
  const bases = new Map((await db.syncState.bulkGet(keys)).map((s, i) => [keys[i], s?.h]));
  const locals = new Map<string, Record<string, unknown> | undefined>();
  const byTable = new Map<SyncTable, string[]>();
  for (const r of rows) { const t = r.tbl as SyncTable; byTable.set(t, [...(byTable.get(t) || []), r.id]); }
  for (const [t, ids] of byTable) {
    const recs = await table(t).bulkGet(ids);
    ids.forEach((id, i) => locals.set(t + ':' + id, recs[i]));
  }

  const changes: Change[] = [];
  for (const r of rows) {
    const t = r.tbl as SyncTable, k = t + ':' + r.id;
    const base = bases.get(k), local = locals.get(k);
    if (local && base !== undefined) {
      const ld = cloudData(t, local);
      if (ld && hash(stable(ld)) !== base) continue; // local edit pending
    }
    if (r.deleted) {
      changes.push({ t, id: r.id, k, del: !!local && !local.demo });
      continue;
    }
    let data = r.data as Record<string, unknown>;
    const h = hash(stable(data));
    if (base === h) continue; // already identical, or deleted here and the deletion is not pushed yet
    if (t === 'meta' && String(data.key).startsWith('seq_')) {
      data = { ...data, value: Math.max(Number(data.value) || 0, Number(local?.value) || 0) };
    }
    changes.push({ t, id: r.id, k, h, data, photo: t === 'attachments' && !local });
    locals.set(k, data); // a later row of the same page sees this version
  }

  // Receipt photos: download before the write transaction (network can't run inside it), 4 at a time.
  const photos = changes.filter((c) => c.photo);
  const blobs = new Map<string, Blob | null>();
  for (let i = 0; i < photos.length; i += 4) {
    await Promise.all(photos.slice(i, i + 4).map(async (c) => blobs.set(c.id, await be.download(`${uid}/${c.id}`).catch(() => null))));
  }

  const tables = [...new Set(changes.map((c) => c.t))].map(table);
  if (!changes.length) return 0;
  let n = 0;
  await db.transaction('rw', [...tables, db.syncState], async () => {
    for (const c of changes) {
      if (c.data === undefined) { // deletion
        if (c.del) { await table(c.t).delete(c.id); n++; }
        await db.syncState.delete(c.k);
        continue;
      }
      if (c.t === 'attachments') {
        if (c.photo) {
          const blob = blobs.get(c.id);
          if (!blob) continue; // retry on a later sync
          await db.attachments.put({ ...(c.data as object), blob } as never);
        }
      } else {
        await table(c.t).put(c.data);
      }
      await db.syncState.put({ k: c.k, h: c.h! });
      n++;
    }
  });
  return n;
}

async function push(be: Backend, uid: string): Promise<number> {
  trace('push: read state');
  const states = new Map((await db.syncState.toArray()).map((s) => [s.k, s.h]));
  const rows: { tbl: string; id: string; data: unknown; deleted: boolean }[] = [];
  const newStates: { k: string; h: string }[] = [];
  const uploads: { id: string; blob: Blob }[] = [];
  const seen = new Set<string>();
  for (const t of SYNC_TABLES) {
    trace('push: read ' + t);
    const all = await table(t).toArray();
    const pk = pkOf(t);
    for (const rec of all) {
      const id = String(rec[pk]);
      const k = t + ':' + id;
      const data = cloudData(t, rec);
      if (!data) continue;
      seen.add(k);
      const h = hash(stable(data));
      if (states.get(k) === h) continue;
      rows.push({ tbl: t, id, data, deleted: false });
      newStates.push({ k, h });
      if (t === 'attachments' && !states.has(k)) uploads.push({ id, blob: rec.blob });
    }
  }
  // records deleted on this device since they were synced
  const removedPhotos: string[] = [];
  for (const k of states.keys()) {
    if (seen.has(k)) continue;
    const [tbl, ...rest] = k.split(':');
    const id = rest.join(':');
    rows.push({ tbl, id, data: null, deleted: true });
    if (tbl === 'attachments') removedPhotos.push(`${uid}/${id}`);
  }
  trace(`push: ${rows.length} rows, ${uploads.length} photos`);
  for (const u of uploads) await be.upload(`${uid}/${u.id}`, u.blob); // photos first, then their records
  for (let i = 0; i < rows.length; i += 200) await be.push(rows.slice(i, i + 200));
  trace('push: sent');
  await db.transaction('rw', db.syncState, async () => {
    await db.syncState.bulkPut(newStates);
    await db.syncState.bulkDelete(rows.filter((r) => r.deleted).map((r) => r.tbl + ':' + r.id));
  });
  if (removedPhotos.length) await be.remove(removedPhotos).catch(() => undefined);
  return rows.length;
}

/* ------------------------------- auth ------------------------------- */

export const redirectUrl = () => location.origin + location.pathname;

/** Forget what was synced (sign-out, full erase): the next sign-in pulls everything again. */
export async function resetSyncState() {
  await db.syncState.clear();
  await setMeta('sync_lastPull', '1970-01-01T00:00:00Z');
}
/** After restoring a backup: the restored data overwrites the cloud copy on the next sync. */
export async function markForcePush() {
  await resetSyncState();
  await setMeta('sync_forcePush', true);
}

export async function refreshAuth() {
  const be = await getBackend();
  if (!be) { setStatus({ available: false, signedIn: false }); return; }
  const email = await be.email();
  setStatus({ available: true, signedIn: !!email, email: email || undefined, lastSync: (await getMeta<number | undefined>('sync_lastAt', undefined)) ?? status.lastSync });
}

const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

let started = false;
let signingIn = false;
/** Called once by the app shell: auth listener, periodic sync, sync on reconnect and when the app goes to the background. */
export async function startSync() {
  if (started) return;
  started = true;
  const be = await getBackend();
  if (!be) { setStatus({ available: false }); return; }
  be.onAuth((e) => {
    if (e === 'PASSWORD_RECOVERY') setStatus({ recovery: true });
    const byForm = signingIn; // signIn() syncs itself
    void refreshAuth().then(() => { if (e === 'SIGNED_IN' && !byForm) void syncNow(); });
  });
  await refreshAuth();
  if (status.signedIn) void syncNow();
  // Only sync while the app is on screen. Android freezes a page soon after it goes to the
  // background; frozen in the middle of a database write, it would block every other copy
  // of the app (Chrome tab, installed app) until Chrome is force-stopped.
  setInterval(() => { if (status.signedIn && visible()) void syncNow(); }, 90_000);
  window.addEventListener('online', () => { if (status.signedIn && visible()) void syncNow(); });
  document.addEventListener('visibilitychange', () => { if (status.signedIn && visible()) void syncNow(); });
}

let debounce: number | undefined;
/** Ask for a sync a few seconds after local edits. */
export function scheduleSync() {
  if (!status.signedIn) return;
  window.clearTimeout(debounce);
  debounce = window.setTimeout(() => { if (visible()) void syncNow(); }, 6000);
}

export async function signIn(email: string, password: string) {
  const be = await getBackend();
  if (!be) throw new Error('unavailable');
  signingIn = true;
  try {
    await be.signIn(email, password);
    await refreshAuth();
  } finally { signingIn = false; }
  await syncNow();
}
export async function signUp(email: string, password: string) {
  const be = await getBackend();
  if (!be) throw new Error('unavailable');
  const r = await be.signUp(email, password, redirectUrl());
  await refreshAuth();
  if (r === 'session') await syncNow();
  return r;
}
export async function signOut() {
  const be = await getBackend();
  if (!be) return;
  await be.signOut();
  await resetSyncState();
  setStatus({ signedIn: false, email: undefined, state: 'idle', lastSync: undefined });
}
export async function resetPassword(email: string) {
  const be = await getBackend();
  if (!be) throw new Error('unavailable');
  await be.resetPassword(email, redirectUrl());
}
export async function updatePassword(pw: string) {
  const be = await getBackend();
  if (!be) throw new Error('unavailable');
  await be.updatePassword(pw);
  setStatus({ recovery: false });
}
export const clearRecovery = () => setStatus({ recovery: false });

/** Send what the app was doing to the cloud (used when the database is stuck), so it can be diagnosed remotely. */
export async function sendDiagnostic(stage: string): Promise<void> {
  try {
    const be = await getBackend();
    if (!be?.diag) return;
    await be.diag(new Date().toISOString(), {
      stage, trail: traceLog(), visible: document.visibilityState, ua: navigator.userAgent,
      standalone: matchMedia('(display-mode: standalone)').matches, sw: !!navigator.serviceWorker?.controller, url: location.href
    });
  } catch { /* best effort */ }
}
