/**
 * App lock: a PIN (stored only as a salted PBKDF2 hash, on this phone) and, if the phone offers
 * it, the fingerprint through WebAuthn (the phone's own sensor; nothing leaves the device).
 * Works offline. It is a barrier for whoever picks up the phone, not encryption of the data.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { useApp } from './store';
import { Logo } from './Logo';
import { db, DATA_TABLES } from './db';

const KEY = 'ops-lock';
export type LockCfg = { enabled: boolean; salt: string; hash: string; len: number; cred?: string; delay: number };

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function lockCfg(): LockCfg | null {
  try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c?.enabled ? c : null; } catch { return null; }
}
function saveCfg(c: LockCfg | null) { if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); }

async function hashPin(pin: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 150_000 }, k, 256);
  return b64(bits);
}

/* ---------------- locked / unlocked state shared by the whole app ---------------- */
let locked = !!lockCfg();
let hiddenAt = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const setLocked = (v: boolean) => { locked = v; emit(); };
export const useLocked = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => locked);
export const lockNow = () => { if (lockCfg()) setLocked(true); };

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const c = lockCfg();
    if (!c) return;
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= c.delay * 1000) setLocked(true);
  });
}

/* --------------------------------- setup --------------------------------- */
export async function bioAvailable(): Promise<boolean> {
  try { return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}

export async function enableLock(pin: string, delay: number) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  saveCfg({ enabled: true, salt, hash: await hashPin(pin, salt), len: pin.length, delay, cred: lockCfg()?.cred });
}
export function disableLock() { saveCfg(null); setLocked(false); }
export function setLockDelay(delay: number) { const c = lockCfg(); if (c) saveCfg({ ...c, delay }); }

/** Register the phone's fingerprint (platform authenticator) for unlocking. */
export async function enrollBio(): Promise<boolean> {
  const c = lockCfg();
  if (!c) return false;
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'AM Operations', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'am-operations', displayName: 'AM Operations' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000
    }
  })) as PublicKeyCredential | null;
  if (!cred) return false;
  saveCfg({ ...c, cred: b64(cred.rawId) });
  return true;
}
export function dropBio() { const c = lockCfg(); if (c) saveCfg({ ...c, cred: undefined }); }

async function bioUnlock(cred: string): Promise<boolean> {
  try {
    const r = await navigator.credentials.get({
      publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(cred) }], userVerification: 'required', timeout: 60_000 }
    });
    return !!r;
  } catch { return false; }
}

/* ------------------------------- lock screen ------------------------------- */
export function LockScreen() {
  const isLocked = useLocked();
  const { t, confirm } = useApp();
  const [pin, setPin] = useState('');
  const [bad, setBad] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [shake, setShake] = useState(false);
  const [, tick] = useState(0);
  const tried = useRef(false);
  const cfg = lockCfg();

  const tryBio = async () => { if (cfg?.cred && (await bioUnlock(cfg.cred))) { setPin(''); setBad(0); setLocked(false); } };
  useEffect(() => {
    if (!isLocked) { tried.current = false; return; }
    if (!tried.current && cfg?.cred && document.visibilityState === 'visible') { tried.current = true; void tryBio(); }
  }, [isLocked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (waitUntil > Date.now()) { const i = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(i); } }, [waitUntil]);

  if (!isLocked || !cfg) return null;
  const wait = Math.max(0, Math.ceil((waitUntil - Date.now()) / 1000));

  const press = async (d: string) => {
    if (wait) return;
    const next = (pin + d).slice(0, cfg.len);
    setPin(next);
    if (next.length < cfg.len) return;
    if ((await hashPin(next, cfg.salt)) === cfg.hash) { setPin(''); setBad(0); setLocked(false); return; }
    const n = bad + 1;
    setBad(n); setShake(true); setTimeout(() => { setShake(false); setPin(''); }, 400);
    if (n % 5 === 0) setWaitUntil(Date.now() + 30_000);
  };

  const forgot = async () => {
    if (!(await confirm(t('lk.forgotConfirm'), { danger: true, okLabel: t('lk.forgotOk') }))) return;
    try {
      const { signOut } = await import('./sync');
      await signOut().catch(() => undefined);
    } catch { /* offline: data wiped anyway */ }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const n of DATA_TABLES) await (db as any)[n].clear();
    await db.syncState.clear();
    disableLock();
    location.reload();
  };

  return (
    <div className="lock-screen" role="dialog" aria-modal="true">
      <div className="lock-box">
        <Logo size={56} />
        <p className="lock-title"><Lock size={16} /> {t('lk.enter')}</p>
        <div className={'lock-dots' + (shake ? ' shake' : '')} dir="ltr">
          {Array.from({ length: cfg.len }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}
        </div>
        <p className="small lock-err">{wait ? t('lk.wait', { n: wait }) : bad ? t('lk.wrong') : '\u00a0'}</p>
        <div className="lock-pad" dir="ltr">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} onClick={() => void press(d)} disabled={!!wait}>{d}</button>)}
          {cfg.cred ? <button onClick={() => void tryBio()} aria-label={t('lk.bio')}><Fingerprint size={26} /></button> : <span />}
          <button onClick={() => void press('0')} disabled={!!wait}>0</button>
          <button onClick={() => setPin((p) => p.slice(0, -1))} aria-label="⌫"><Delete size={22} /></button>
        </div>
        <button className="btn link small" onClick={() => void forgot()}>{t('lk.forgot')}</button>
      </div>
    </div>
  );
}
