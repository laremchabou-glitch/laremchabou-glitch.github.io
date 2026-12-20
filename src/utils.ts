import type { Task, Priority, Call, KeyItem, Vehicle } from './db';

export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export const now = () => Date.now();
export const pad = (n: number) => String(n).padStart(2, '0');

export function dateKey(ms: number = Date.now()): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function startOfDay(ms: number = Date.now()): number {
  const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime();
}
export const endOfDay = (ms: number = Date.now()) => startOfDay(ms) + DAY - 1;
export function atTime(dayMs: number, h: number, m = 0): number {
  const d = new Date(dayMs); d.setHours(h, m, 0, 0); return d.getTime();
}
export function startOfWeek(ms: number, weekStart: number): number {
  const d = new Date(startOfDay(ms));
  const diff = (d.getDay() - weekStart + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d.getTime();
}
export function addDays(ms: number, n: number): number {
  const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime();
}
export function addMonths(ms: number, n: number): number {
  const d = new Date(ms); d.setMonth(d.getMonth() + n); return d.getTime();
}
export const sameDay = (a: number, b: number) => dateKey(a) === dateKey(b);

/** <input type="datetime-local"> helpers */
export function toLocalInput(ms?: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  return `${dateKey(ms)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(s: string): number | undefined {
  if (!s) return undefined;
  const t = new Date(s).getTime();
  return isNaN(t) ? undefined : t;
}
export const toDateInput = (ms?: number) => (ms ? dateKey(ms) : '');
export function fromDateInput(s: string): number | undefined {
  if (!s) return undefined;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d, 12, 0, 0).getTime();
}

/** Accent / case insensitive normalisation for search */
export function norm(s: unknown): string {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
export function matches(q: string, ...fields: unknown[]): boolean {
  const n = norm(q).trim();
  if (!n) return true;
  const hay = norm(fields.filter(Boolean).join(' '));
  return n.split(/\s+/).every((w) => hay.includes(w));
}

/* ------------------------------ Tasks ------------------------------ */

export const isOpenTask = (t: Task) => t.status !== 'done' && t.status !== 'cancelled';
export const isOverdue = (t: Task, at = now()) => isOpenTask(t) && !!t.deadline && t.deadline < at;

/**
 * Priority score 0..100.
 * urgency (1-5) ×8, operational impact (1-5) ×8, safety +25,
 * deadline proximity: overdue +25, <4h +20, <24h +15, <48h +10, <72h +5.
 */
export function taskScore(t: Task, at = now()): number {
  let d = 0;
  if (t.deadline) {
    const h = (t.deadline - at) / HOUR;
    d = h < 0 ? 25 : h < 4 ? 20 : h < 24 ? 15 : h < 48 ? 10 : h < 72 ? 5 : 0;
  }
  const raw = t.urgency * 8 + t.impact * 8 + (t.safety ? 25 : 0) + d;
  return Math.min(100, Math.round((raw / 130) * 100));
}
export function scoreToPriority(s: number): Priority {
  return s >= 70 ? 'critical' : s >= 50 ? 'high' : s >= 30 ? 'medium' : 'low';
}
export const suggestedPriority = (t: Task) => scoreToPriority(taskScore(t));
export const effectivePriority = (t: Task) => t.priorityOverride ?? suggestedPriority(t);
export const PRIORITY_RANK: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function isUrgent(t: Task, at = now()): boolean {
  return t.urgency >= 4 || (!!t.deadline && t.deadline - at < DAY);
}
export function isImportant(t: Task): boolean {
  return t.impact >= 4 || t.safety || t.priorityOverride === 'critical' || t.priorityOverride === 'high';
}
/** Eisenhower: do / plan (schedule) / delegate / eliminate */
export function quadrant(t: Task): 'do' | 'plan' | 'delegate' | 'drop' {
  const u = isUrgent(t), i = isImportant(t);
  return u && i ? 'do' : i ? 'plan' : u ? 'delegate' : 'drop';
}
export function sortByScore(list: Task[]): Task[] {
  return [...list].sort((a, b) => {
    const pa = PRIORITY_RANK[effectivePriority(a)], pb = PRIORITY_RANK[effectivePriority(b)];
    if (pa !== pb) return pa - pb;
    const sa = taskScore(a), sb = taskScore(b);
    if (sa !== sb) return sb - sa;
    return (a.deadline ?? Infinity) - (b.deadline ?? Infinity);
  });
}

/** Next occurrence of a recurring task */
export function nextOccurrence(ms: number, r: Task['recurrence']): number {
  if (r === 'daily') return addDays(ms, 1);
  if (r === 'weekly') return addDays(ms, 7);
  if (r === 'monthly') return addMonths(ms, 1);
  return ms;
}

/* ------------------------------ Calls ------------------------------ */
export const isPendingCallback = (c: Call) => c.callbackRequired && c.status !== 'resolved';
export const callOverdue = (c: Call, at = now()) => isPendingCallback(c) && !!c.callbackAt && c.callbackAt < at;

/* ------------------------------ Keys ------------------------------- */
export const KEY_OUT: KeyItem['status'][] = ['driver', 'manager', 'awaiting_return'];
export const keyOverdue = (k: KeyItem, at = now()) => KEY_OUT.includes(k.status) && !!k.expectedReturnAt && k.expectedReturnAt < at;

/* ----------------------------- Vehicles ---------------------------- */
export interface VehicleIssue { kind: 'insurance' | 'inspection' | 'oil' | 'oilKm' | 'status' | 'fuel' | 'problem'; level: 'critical' | 'warning'; date?: number }
export function vehicleIssues(v: Vehicle, at = now()): VehicleIssue[] {
  const out: VehicleIssue[] = [];
  const exp = (kind: 'insurance' | 'inspection', d?: number) => {
    if (!d) return;
    if (d < at) out.push({ kind, level: 'critical', date: d });
    else if (d - at < 15 * DAY) out.push({ kind, level: 'warning', date: d });
  };
  exp('insurance', v.insuranceExpiry);
  exp('inspection', v.inspectionExpiry);
  if (v.oilChangeDue) {
    if (v.oilChangeDue < at) out.push({ kind: 'oil', level: 'critical', date: v.oilChangeDue });
    else if (v.oilChangeDue - at < 7 * DAY) out.push({ kind: 'oil', level: 'warning', date: v.oilChangeDue });
  }
  if (v.oilChangeKm && v.mileage != null) {
    if (v.mileage >= v.oilChangeKm) out.push({ kind: 'oilKm', level: 'critical' });
    else if (v.oilChangeKm - v.mileage <= 500) out.push({ kind: 'oilKm', level: 'warning' });
  }
  if (v.status === 'breakdown' || v.status === 'immobilized') out.push({ kind: 'status', level: 'critical' });
  else if (v.status === 'maintenance') out.push({ kind: 'status', level: 'warning' });
  if (v.fuelLevel != null && v.fuelLevel < 20) out.push({ kind: 'fuel', level: 'warning' });
  if (v.problems?.trim()) out.push({ kind: 'problem', level: 'warning' });
  return out;
}

type ClaudeHost = { use: (n: string) => Promise<{ save: (r: { filename: string; data: Blob }) => Promise<unknown> } | null> };
/** True when the app runs inside a Claude artifact frame (downloads/print are routed differently). */
export const inArtifact = () => typeof (window as unknown as { claude?: ClaudeHost }).claude?.use === 'function';

/** Save a generated file. Inside a Claude artifact it goes through the platform's downloads capability. */
export async function download(blob: Blob, filename: string): Promise<void> {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (host && typeof host.use === 'function') {
    const dl = await host.use('downloads');
    if (!dl) throw new Error('downloads unavailable');
    try {
      await dl.save({ filename, data: blob });
    } catch (e) {
      if ((e as { code?: string })?.code === 'declined') return;
      throw e;
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function telHref(phone?: string) {
  return phone ? 'tel:' + phone.replace(/[^\d+]/g, '') : undefined;
}
