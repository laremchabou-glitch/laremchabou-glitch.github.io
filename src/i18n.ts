import { STRINGS } from './strings';

export type Lang = 'fr' | 'en' | 'ar';
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
  { id: 'ar', label: 'العربية' }
];
const IDX: Record<Lang, number> = { fr: 0, en: 1, ar: 2 };
const LOCALE: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-DZ' };

export type T = (key: string, vars?: Record<string, string | number>) => string;

export function makeT(lang: Lang): T {
  const i = IDX[lang];
  return (key, vars) => {
    const row = STRINGS[key];
    let s = row ? row[i] || row[0] : key;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
    return s;
  };
}

export interface Fmt {
  date: (ms?: number) => string;
  dateLong: (ms?: number) => string;
  time: (ms?: number) => string;
  dt: (ms?: number) => string;
  rel: (ms?: number) => string;
  weekday: (ms: number) => string;
  month: (ms: number) => string;
  num: (n?: number) => string;
  money: (n?: number) => string;
}

export function makeFmt(lang: Lang, t: T, currency = 'DA'): Fmt {
  const loc = LOCALE[lang];
  const opts = { numberingSystem: 'latn' } as const;
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc, { ...opts, ...o });
  const dF = f({ day: '2-digit', month: '2-digit', year: 'numeric' });
  const lF = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const tF = f({ hour: '2-digit', minute: '2-digit', hour12: false });
  const wF = f({ weekday: 'short' });
  const mF = f({ month: 'long', year: 'numeric' });
  const nF = new Intl.NumberFormat(loc, opts);
  const cF = new Intl.NumberFormat(loc, { ...opts, minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
  return {
    date: (ms) => (ms ? dF.format(ms) : '—'),
    dateLong: (ms) => (ms ? lF.format(ms) : '—'),
    time: (ms) => (ms ? tF.format(ms) : '—'),
    dt: (ms) => {
      if (!ms) return '—';
      const n = Date.now();
      if (sameDay(ms, n)) return t('rel.today') + ' ' + tF.format(ms);
      if (sameDay(ms, n + 86400000)) return t('rel.tomorrow') + ' ' + tF.format(ms);
      if (sameDay(ms, n - 86400000)) return t('rel.yesterday') + ' ' + tF.format(ms);
      return dF.format(ms) + ' ' + tF.format(ms);
    },
    rel: (ms) => {
      if (!ms) return '—';
      const diff = ms - Date.now();
      const a = Math.abs(diff);
      const m = Math.round(a / 60000), h = Math.round(a / 3600000), d = Math.round(a / 86400000);
      const v = m < 60 ? t('rel.min', { n: Math.max(1, m) }) : h < 48 ? t('rel.h', { n: h }) : t('rel.d', { n: d });
      return diff < 0 ? t('rel.ago', { v }) : t('rel.in', { v });
    },
    weekday: (ms) => wF.format(ms),
    month: (ms) => mF.format(ms),
    num: (n) => (n == null ? '—' : nF.format(n)),
    money: (n) => {
      if (n == null) return '—';
      const v = cF.format(n).replace(/\u202f|\u00a0/g, ' ') + ' ' + currency;
      return lang === 'ar' ? '\u2066' + v + '\u2069' : v; // keep amount + currency together in RTL
    }
  };
}
