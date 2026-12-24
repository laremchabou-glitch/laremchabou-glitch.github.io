/**
 * Voice quick capture: the phone's speech recognition (Chrome, needs Internet) turns speech into
 * text, then a small rule-based parser (Arabic, Algerian darija, French) guesses what it is
 * (expense, reminder, call, task) and fills the fields: amount, supplier, category, time.
 * The user always checks the form before saving.
 */
import type { CaptureType } from './store';

type SR = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
const Ctor = (): (new () => SR) | undefined =>
  typeof window === 'undefined' ? undefined : ((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => SR) | undefined;

export const speechSupported = () => !!Ctor();

export type Listening = { stop: () => void; done: Promise<string> };

/** Start listening; `onText` gets the words as they are recognised. Resolves with the final text. */
/** Ask for the microphone first: in an installed app the speech service often fails silently without it. */
export async function micPermission(): Promise<string | null> {
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    st.getTracks().forEach((tr) => tr.stop());
    return null;
  } catch (e) { return (e as DOMException).name || 'mic'; }
}

export function listen(lang: string, onText: (t: string) => void): Listening {
  const C = Ctor();
  if (!C) return { stop: () => undefined, done: Promise.reject(new Error('unsupported')) };
  const r = new C();
  r.lang = lang; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let text = '', err = '';
  const done = new Promise<string>((resolve, reject) => {
    r.onresult = (e) => {
      text = Array.from(e.results).map((x) => x[0].transcript).join(' ').trim();
      onText(text);
    };
    r.onerror = (e) => { err = e.error; };
    r.onend = () => { clearTimeout(guard); text ? resolve(text) : reject(new Error(err || 'no-speech')); };
  });
  const guard = setTimeout(() => { try { r.stop(); } catch { /* ignore */ } }, 12_000);
  try { r.start(); } catch (e) { clearTimeout(guard); return { stop: () => undefined, done: Promise.reject(new Error((e as Error).name || 'start')) }; }
  return { stop: () => r.stop(), done };
}

/* ------------------------------- parsing ------------------------------- */

export type Parsed = {
  type: CaptureType;
  text: string;
  amount?: number;
  supplier?: string;
  beneficiary?: string;
  category?: string;
  at?: number; // absolute time (deadline / reminder / call-back)
  caller?: string;
};

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const norm = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/ـ/g, '').replace(/[إأآ]/g, 'ا').replace(/\s+/g, ' ').trim();

/** A whole-word pattern that also works for Arabic letters (\b only knows ASCII). */
const w = (src: string, flags = '') => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`, 'iu' + flags);

const CURRENCY = '(?:da|dzd|dinars?|دج|دينار|دنانير|دينارا)';
const THOUSAND = '(?:الف|الاف|آلاف|ألف|mille)';
const BUY = /^(?:انا\s+)?(?:اشتريت|شريت|شرية|صرفت|خلصت|دفعت|j['’ ]?ai\s+(?:acheté|payé|pris)|acheté|achat(?:\s+de|\s+d['’])?|payé|dépense(?:\s+de|\s+d['’])?)(?![\p{L}])\s*/iu;
const REMIND = /^(?:ذكرني|فكرني|ذكّرني|لا\s+تنس(?:ى|ا)?|rappelle[-\s]?moi(?:\s+de(?=\s)|\s+d['’])?|rappel\s*:?|n['’ ]?oublie\s+pas(?:\s+de(?=\s)|\s+d['’])?)(?![\p{L}])\s*/iu;
const CALL = /^(?:اتصل(?:\s+ب(?:ـ)?)?|عيط(?:\s+ل(?:ـ)?)?|كلم|appeler|rappeler|téléphoner\s+à|appelle)\s*/iu;

const CATS: [string, RegExp][] = [
  ['fuel', w(String.raw`مازوت|ديزل|بنزين|وقود|ليصانص|gasoil|gazole|essence|carburant|naftal|نفطال`)],
  ['tyres', w(String.raw`عجل|بنو|pneu`)],
  ['washing', w(String.raw`غسيل|غسل|lavage|laver`)],
  ['water', w(String.raw`ماء|قارورات|bouteilles? d['’ ]?eau|eau`)],
  ['food', w(String.raw`اكل|غداء|عشاء|فطور|سندويش|repas|déjeuner|dîner|sandwich`)],
  ['parts', w(String.raw`قطع(?:ة)? غيار|قطعة|فلتر|فيلتر|بطارية|filtre|pièce|batterie|ampoule|لمبة`)],
  ['lubricants', w(String.raw`زيت|huile|vidange|فيدونج`)],
  ['repair', w(String.raw`تصليح|اصلاح|ميكانيك|réparation|réparer|mécanicien`)],
  ['office', w(String.raw`ورق|اوراق|طابعة|حبر|stylo|papier|bureau|encre|cartouche`)],
  ['phone', w(String.raw`فليكسي|flexy|رصيد|recharge|crédit`)],
  ['transport', w(String.raw`taxi|تاكسي|كلونديستان|نقل|transport`)],
  ['tools', w(String.raw`outil|clé à|عدة|مفك`)],
  ['cleaning', w(String.raw`تنظيف|نظافة|nettoyage|savon|صابون`)]
];

function cut(s: string, re: RegExp): [string, RegExpMatchArray | null] {
  const m = s.match(re);
  return m ? [(s.slice(0, m.index) + ' ' + s.slice((m.index || 0) + m[0].length)).replace(/\s+/g, ' ').trim(), m] : [s, null];
}

/** Times: "بعد ساعة", "dans 30 minutes", "غدا الساعة 10", "demain à 15h", "اليوم 16:30", "la semaine prochaine". */
function parseTime(s: string, now: number): [string, number | undefined] {
  const d = new Date(now);
  const at = (days: number, h: number, m = 0) => { const x = new Date(d); x.setDate(x.getDate() + days); x.setHours(h, m, 0, 0); return x.getTime(); };
  let rest = s, when: number | undefined, m: RegExpMatchArray | null;

  [rest, m] = cut(rest, w(String.raw`(?:بعد|dans)\s+(?:نصف\s+ساعة|نص\s+ساعة|une\s+demi[-\s]heure)`));
  if (m) return [rest, now + 30 * 60_000];
  [rest, m] = cut(rest, w(String.raw`(?:بعد|dans)\s+(?:(\d+)\s*)?(?:ساعات|ساعتين|ساعة|une\s+heure|heures?|h)`));
  if (m) return [rest, now + (m[0].includes('ساعتين') ? 2 : Number(m[1] || 1)) * 3_600_000];
  [rest, m] = cut(rest, w(String.raw`(?:بعد|dans)\s+(\d+)\s*(?:دقائق|دقيقة|دقايق|minutes?|min)`));
  if (m) return [rest, now + Number(m[1]) * 60_000];

  let days: number | undefined;
  [rest, m] = cut(rest, w(String.raw`بعد\s+غد(?:ا|وة)?|après[-\s]demain`)); if (m) days = 2;
  if (days == null) { [rest, m] = cut(rest, w(String.raw`غد(?:ا|وة)?|demain`)); if (m) days = 1; }
  if (days == null) { [rest, m] = cut(rest, w(String.raw`الاسبوع\s+(?:القادم|الجاي)|السمانة\s+الجاية|la\s+semaine\s+prochaine`)); if (m) days = 7; }
  if (days == null) { [rest, m] = cut(rest, w(String.raw`اليوم|ليوم|aujourd['’ ]?hui`)); if (m) days = 0; }

  // clock time: "الساعة 3", "على 10", "à 15h30", "15:30", "a 9 h"
  let h: number | undefined, mi = 0;
  [rest, m] = cut(rest, /(?<![\p{L}])(?:(?:على\s+)?الساعة|على|vers|à|a)\s*(\d{1,2})(?:\s*[:hH.]\s*(\d{2})?|\s*و\s*(نصف|نص|ربع))?(?:\s*(?:heures?|h)(?![\p{L}]))?/iu);
  if (!m) [rest, m] = cut(rest, /\b(\d{1,2})[:hH](\d{2})?\b/);
  if (m) {
    h = Number(m[1]); mi = Number(m[2] || 0);
    if (m[3]) mi = m[3] === 'ربع' ? 15 : 30;
    const pm = /مساء|المساء|العشية|عشية|soir|après[-\s]midi/i.test(s), am = /صباحا|الصباح|matin/i.test(s);
    if (!am && (pm || (h >= 1 && h <= 6))) h += h < 12 ? 12 : 0; // "3" at work means 15:00
    rest = rest.replace(/مساء|المساء|العشية|عشية|صباحا|الصباح|du soir|de l['’]après[-\s]midi|du matin|le soir|le matin/gi, ' ').replace(/\s+/g, ' ').trim();
  }
  if (days != null || h != null) {
    const dd = days ?? 0;
    when = at(dd, h ?? (dd === 0 ? 16 : 9), mi);
    if (days == null && when <= now) when = at(1, h!, mi); // a time already past today means tomorrow
  }
  return [rest, when];
}

function parseAmount(s: string): [string, number | undefined] {
  const re = new RegExp(`(\\d[\\d\\s.,]*)\\s*(${THOUSAND})?\\s*${CURRENCY}?`, 'i');
  const all = [...s.matchAll(new RegExp(re.source, 'gi'))];
  // prefer a number followed by a currency or "thousand" word, else the biggest number with 3+ digits
  const pick = all.find((m) => new RegExp(`${CURRENCY}|${THOUSAND}`, 'i').test(m[0])) ||
    all.filter((m) => m[1].replace(/\D/g, '').length >= 3).sort((a, b) => Number(b[1].replace(/\D/g, '')) - Number(a[1].replace(/\D/g, '')))[0];
  if (!pick) return [s, undefined];
  let raw = pick[1].trim();
  // "4 500" / "4.500" / "4,500" thousands; "12,50" decimals
  raw = /[.,]\d{1,2}$/.test(raw) ? raw.replace(/[\s.](?=\d{3})/g, '').replace(',', '.') : raw.replace(/[\s.,]/g, '');
  let v = Number(raw);
  if (pick[2]) v *= 1000;
  if (!isFinite(v) || v <= 0) return [s, undefined];
  return [(s.slice(0, pick.index) + ' ' + s.slice((pick.index || 0) + pick[0].length)).replace(/\s+/g, ' ').trim(), v];
}

export function parseUtterance(input: string, now = Date.now()): Parsed {
  let s = norm(input);
  const out: Parsed = { type: 'task', text: '' };

  if (REMIND.test(s)) { out.type = 'reminder'; s = s.replace(REMIND, ''); }
  else if (CALL.test(s)) { out.type = 'call'; s = s.replace(CALL, ''); }

  let at: number | undefined;
  [s, at] = parseTime(s, now);
  out.at = at;

  const bought = BUY.test(s);
  let amount: number | undefined;
  [s, amount] = parseAmount(s);
  if (amount != null && (bought || out.type === 'task')) {
    out.type = 'expense'; out.amount = amount; s = s.replace(BUY, '');
    let m: RegExpMatchArray | null;
    [s, m] = cut(s, /(?:لصالح|pour\s+(?:le|la|l['’])?)\s*([^\d]+?)(?=\s+(?:من|chez|عند|de\s+chez)\b|$)/i);
    if (m) out.beneficiary = m[1].trim();
    [s, m] = cut(s, /(?:من\s+عند|عند|من|chez|de\s+chez|à\s+la|auprès\s+de)\s+([^\d]+)$/i);
    if (m) out.supplier = m[1].replace(/^(?:ال)?(?:محل|حانوت)\s+/, (x) => x).trim();
    s = s.replace(/(?:\s+(?:ب|بـ|à|a|de|pour|من|عند))+$/iu, '').trim();
    const hay = norm(input);
    out.category = (CATS.find(([, re]) => re.test(s)) || CATS.find(([, re]) => re.test(hay)))?.[0] || 'other';
  } else if (amount != null) {
    s = norm(input); // a number in a reminder or a call is part of the sentence
  }

  if (out.type === 'call') {
    // "اتصل بكريم غدا بخصوص العجلات" → caller "كريم", subject "العجلات"
    const m = s.match(/^(.+?)(?:\s+(?:بخصوص|على|عن|حول|pour|au sujet de|concernant)\s+(.+))?$/i);
    out.caller = (m?.[1] || s).replace(/^(?:ب|بـ|ل|لـ)(?=\S)/, '').trim();
    out.text = (m?.[2] || '').trim() || out.caller;
  } else {
    out.text = s.replace(/^[,.:;\s-]+|[,.:;\s-]+$/g, '').replace(/^(?:de\s+|d['’])/i, '');
  }
  if (!out.text && out.supplier) out.text = out.supplier;
  return out;
}
