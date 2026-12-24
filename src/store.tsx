import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { makeFmt, makeT, type Fmt, type Lang, type T } from './i18n';
import { setMeta } from './db';

export type AlertCat = 'tasks' | 'calls' | 'keys' | 'vehicles' | 'incidents' | 'reminders' | 'followups' | 'review' | 'charging' | 'cash';
export const ALERT_CATS: AlertCat[] = ['tasks', 'calls', 'keys', 'vehicles', 'incidents', 'reminders', 'followups', 'review', 'charging', 'cash'];

export interface Settings {
  lang: Lang;
  theme: 'system' | 'light' | 'dark';
  name: string;
  weekStart: number; // 0 = Sunday (Algerian work week), 1 = Monday, 6 = Saturday
  workStart: string; // HH:MM
  workEnd: string;
  notif: Record<AlertCat, boolean>;
  browserNotif: boolean;
  quietStart: string;
  quietEnd: string;
  driving: boolean;
  chargeHours: number;
  /** Routine reminders sent by the cloud (Telegram / push): morning checklist, end of day, charging. */
  routines: { morning: boolean; morningList: string; evening: boolean; charge: boolean; chargeAt: string };
  cashFloat: number; // fixed fund amount (imprest), 0 = not fixed
  cashLow: number; // low-balance alert threshold
  cashMax: number; // max amount per expense without manager approval, 0 = none
  currency: string;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'fr',
  theme: 'system',
  name: '',
  weekStart: 0,
  workStart: '07:30',
  workEnd: '16:30',
  notif: { tasks: true, calls: true, keys: true, vehicles: true, incidents: true, reminders: true, followups: true, review: true, charging: true, cash: true },
  browserNotif: false,
  quietStart: '21:00',
  quietEnd: '06:00',
  driving: false,
  chargeHours: 20,
  routines: { morning: true, morningList: 'cl-room', evening: true, charge: true, chargeAt: '20:00' },
  cashFloat: 0,
  cashLow: 5000,
  cashMax: 0,
  currency: 'DA'
};

const LS_KEY = 'ops-os-settings';
function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { ...DEFAULT_SETTINGS, ...s, notif: { ...DEFAULT_SETTINGS.notif, ...(s.notif || {}) }, routines: { ...DEFAULT_SETTINGS.routines, ...(s.routines || {}) } };
    }
  } catch { /* storage unavailable */ }
  return DEFAULT_SETTINGS;
}
export function persistSettings(s: Settings) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
  void setMeta('settings', s);
}

export type CaptureType = 'task' | 'call' | 'request' | 'incident' | 'key' | 'expense' | 'note' | 'reminder';
export interface CapturePreset { type?: CaptureType; text?: string; keyId?: string }

interface Toast { id: number; msg: string; undo?: () => void | Promise<void>; action?: { label: string; run: () => void } }
interface ConfirmReq { msg: string; danger?: boolean; okLabel?: string; resolve: (ok: boolean) => void }

interface Ctx {
  s: Settings;
  set: (p: Partial<Settings>) => void;
  t: T;
  fmt: Fmt;
  route: string[];
  nav: (path: string) => void;
  back: () => void;
  toast: (msg: string, opts?: { undo?: Toast['undo']; action?: Toast['action'] }) => void;
  confirm: (msg: string, opts?: { danger?: boolean; okLabel?: string }) => Promise<boolean>;
  capture: CapturePreset | null;
  openCapture: (p?: CapturePreset) => void;
  closeCapture: () => void;
}

const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

function parseHash(): string[] {
  const h = (typeof location !== 'undefined' ? location.hash : '').replace(/^#\/?/, '');
  return h ? h.split('/').map(decodeURIComponent) : ['dashboard'];
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings>(loadSettings);
  const [route, setRoute] = useState<string[]>(parseHash);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmReq, setConfirmReq] = useState<ConfirmReq | null>(null);
  const [capture, setCapture] = useState<CapturePreset | null>(null);
  const tid = useRef(0);

  const t = useMemo(() => makeT(s.lang), [s.lang]);
  const fmt = useMemo(() => makeFmt(s.lang, t, s.currency), [s.lang, t, s.currency]);

  const set = useCallback((p: Partial<Settings>) => {
    setS((old) => {
      const n = { ...old, ...p };
      persistSettings(n);
      return n;
    });
  }, []);

  // Language direction + theme
  useEffect(() => {
    document.documentElement.lang = s.lang;
    document.documentElement.dir = s.lang === 'ar' ? 'rtl' : 'ltr';
  }, [s.lang]);
  useEffect(() => {
    const apply = () => {
      const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b1120' : '#f8fafc');
    };
    apply();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [s.theme]);

  useEffect(() => {
    const on = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const nav = useCallback((path: string) => {
    const h = '#/' + path.replace(/^\/+/, '');
    if (location.hash === h) setRoute(parseHash());
    else location.hash = h;
  }, []);
  const back = useCallback(() => {
    if (history.length > 1) history.back();
    else nav('dashboard');
  }, [nav]);

  const toast = useCallback<Ctx['toast']>((msg, opts) => {
    const id = ++tid.current;
    setToasts((l) => [...l.slice(-1), { id, msg, ...opts }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), opts?.undo || opts?.action ? 6000 : 2800);
  }, []);

  const confirm = useCallback<Ctx['confirm']>((msg, opts) => new Promise<boolean>((resolve) => setConfirmReq({ msg, ...opts, resolve })), []);

  const openCapture = useCallback((p?: CapturePreset) => setCapture(p || {}), []);
  const closeCapture = useCallback(() => setCapture(null), []);

  const value: Ctx = { s, set, t, fmt, route, nav, back, toast, confirm, capture, openCapture, closeCapture };

  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className="toast">
            <span>{x.msg}</span>
            {x.undo && (
              <button className="toast-btn" onClick={async () => { setToasts((l) => l.filter((y) => y.id !== x.id)); await x.undo!(); }}>
                {t('undo')}
              </button>
            )}
            {x.action && (
              <button className="toast-btn" onClick={() => { setToasts((l) => l.filter((y) => y.id !== x.id)); x.action!.run(); }}>
                {x.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      {confirmReq && (
        <div className="modal-back confirm-back" onClick={() => { confirmReq.resolve(false); setConfirmReq(null); }}>
          <div className="modal small" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <p className="confirm-msg">{confirmReq.msg}</p>
            <div className="row end gap">
              <button className="btn" onClick={() => { confirmReq.resolve(false); setConfirmReq(null); }}>{t('cancel')}</button>
              <button
                className={'btn ' + (confirmReq.danger ? 'danger' : 'primary')}
                autoFocus
                onClick={() => { confirmReq.resolve(true); setConfirmReq(null); }}
              >
                {confirmReq.okLabel || t('confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppCtx.Provider>
  );
}
