import type { Data } from './data';
import { cashPosition } from './data';
import type { Fmt, T } from './i18n';
import type { AlertCat, Settings } from './store';
import { callOverdue, dateKey, HOUR, isOpenTask, isOverdue, keyOverdue, effectivePriority, vehicleIssues, now, isPendingCallback, DAY } from './utils';

export interface Alert {
  id: string;
  cat: AlertCat;
  level: 'critical' | 'warning' | 'info';
  title: string;
  detail?: string;
  at?: number;
  link: string;
}

function hm(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}
export function inQuietHours(s: Settings, at = new Date()): boolean {
  const cur = at.getHours() * 60 + at.getMinutes();
  const a = hm(s.quietStart), b = hm(s.quietEnd);
  return a === b ? false : a < b ? cur >= a && cur < b : cur >= a || cur < b;
}

/** All in-app alerts computed live from the data (nothing is stored, nothing is faked). */
export function computeAlerts(d: Data, s: Settings, t: T, fmt: Fmt, weeklyReviewAt?: number): Alert[] {
  const at = now();
  const out: Alert[] = [];
  const vReg = (id?: string) => d.vehicles.find((v) => v.id === id)?.reg;

  if (s.notif.tasks) {
    for (const x of d.tasks.filter(isOpenTask)) {
      if (isOverdue(x, at)) {
        const p = effectivePriority(x);
        out.push({ id: 'to-' + x.id, cat: 'tasks', level: p === 'critical' || p === 'high' || x.safety ? 'critical' : 'warning', title: t('al.taskOverdue', { v: x.title }), detail: x.code + ' · ' + fmt.rel(x.deadline), at: x.deadline, link: 'task/' + x.id });
      } else if (x.deadline && x.deadline - at < 2 * HOUR) {
        out.push({ id: 'ts-' + x.id, cat: 'tasks', level: 'warning', title: t('al.taskSoon', { v: x.title }), detail: x.code + ' · ' + fmt.rel(x.deadline), at: x.deadline, link: 'task/' + x.id });
      }
    }
  }
  if (s.notif.followups) {
    for (const x of d.tasks.filter((x) => isOpenTask(x) && x.followUpAt && x.followUpAt <= at)) {
      out.push({ id: 'tf-' + x.id, cat: 'followups', level: x.status === 'delegated' ? 'warning' : 'info', title: t('al.followUp', { v: x.title }), detail: (x.assignee ? x.assignee + ' · ' : '') + fmt.rel(x.followUpAt), at: x.followUpAt, link: 'task/' + x.id });
    }
  }
  if (s.notif.calls) {
    for (const c of d.calls) {
      if (callOverdue(c, at)) out.push({ id: 'co-' + c.id, cat: 'calls', level: c.urgency === 'critical' || c.urgency === 'high' ? 'critical' : 'warning', title: t('al.callback', { v: c.callerName }), detail: c.subject + ' · ' + fmt.rel(c.callbackAt), at: c.callbackAt, link: 'call/' + c.id });
      else if (isPendingCallback(c) && c.callbackAt && c.callbackAt - at < HOUR) out.push({ id: 'cs-' + c.id, cat: 'calls', level: 'info', title: t('al.callbackSoon', { v: c.callerName }), detail: c.subject + ' · ' + fmt.rel(c.callbackAt), at: c.callbackAt, link: 'call/' + c.id });
      else if (c.status === 'open' && !c.callbackRequired && at - c.at > DAY) out.push({ id: 'cp-' + c.id, cat: 'calls', level: 'info', title: t('al.requestPending', { v: c.subject }), detail: c.callerName + ' · ' + fmt.rel(c.at), at: c.at, link: 'call/' + c.id });
    }
  }
  if (s.notif.keys) {
    for (const k of d.keys) {
      if (keyOverdue(k, at)) out.push({ id: 'ko-' + k.id, cat: 'keys', level: 'critical', title: t('al.keyOverdue', { v: k.description }), detail: k.holder + ' · ' + fmt.rel(k.expectedReturnAt), at: k.expectedReturnAt, link: 'key/' + k.id });
      if (k.status === 'lost') out.push({ id: 'kl-' + k.id, cat: 'keys', level: 'critical', title: t('al.keyLost', { v: k.description }), detail: k.code, link: 'key/' + k.id });
    }
  }
  if (s.notif.vehicles) {
    for (const v of d.vehicles) {
      for (const i of vehicleIssues(v, at)) {
        if (i.kind === 'problem' || i.kind === 'fuel') continue; // shown on vehicle cards, not as notifications
        out.push({ id: `v-${i.kind}-${v.id}`, cat: 'vehicles', level: i.level, title: t('al.v.' + i.kind, { v: v.reg }), detail: i.date ? fmt.date(i.date) : i.kind === 'oilKm' ? fmt.num(v.mileage) + ' / ' + fmt.num(v.oilChangeKm) + ' km' : t('vs.' + v.status), at: i.date, link: 'vehicle/' + v.id });
      }
    }
  }
  if (s.notif.incidents) {
    for (const i of d.incidents.filter((i) => i.status === 'open' || i.status === 'in_progress')) {
      if (i.severity === 'critical' || i.severity === 'high' || i.safety || (i.deadline && i.deadline < at)) {
        out.push({ id: 'i-' + i.id, cat: 'incidents', level: i.severity === 'critical' || i.safety ? 'critical' : 'warning', title: t('al.incident', { v: i.title }), detail: i.code + (vReg(i.vehicleId) ? ' · ' + vReg(i.vehicleId) : '') + ' · ' + fmt.rel(i.at), at: i.at, link: 'incident/' + i.id });
      }
    }
  }
  if (s.notif.reminders) {
    for (const n of d.notes.filter((n) => n.kind === 'reminder' && !n.done && n.remindAt && n.remindAt <= at)) {
      out.push({ id: 'n-' + n.id, cat: 'reminders', level: 'warning', title: n.text, detail: fmt.dt(n.remindAt), at: n.remindAt, link: 'notes' });
    }
  }
  if (s.notif.review) {
    const today = d.dayPlans.find((p) => p.date === dateKey());
    const h = new Date().getHours() * 60 + new Date().getMinutes();
    if (!today?.startDoneAt && h >= hm(s.workStart) - 30 && h < hm(s.workEnd)) out.push({ id: 'r-start', cat: 'review', level: 'info', title: t('al.startDay'), link: 'day' });
    if (!today?.endDoneAt && h >= hm(s.workEnd) - 30) out.push({ id: 'r-end', cat: 'review', level: 'info', title: t('al.endDay'), link: 'day' });
    // Weekly review: last work day of the week (Thursday in Algeria when week starts Sunday)
    const lastDay = (s.weekStart + 4) % 7;
    if (new Date().getDay() === lastDay && h >= 12 * 60 && (!weeklyReviewAt || at - weeklyReviewAt > 3 * DAY)) out.push({ id: 'r-week', cat: 'review', level: 'info', title: t('al.weekReview'), link: 'day' });
  }
  if (s.notif.cash && (d.expenses.length || d.cashIns.length)) {
    const p = cashPosition(d);
    if (p.balance < 0) out.push({ id: 'cash-neg', cat: 'cash', level: 'critical', title: t('al.cashNeg', { v: fmt.money(-p.balance) }), link: 'cash' });
    // after handing the remaining cash back, an empty fund is expected: no "low balance" alert
    else if (p.balance < s.cashLow && !(d.cashIns[0]?.kind === 'return' && (d.expenses[0]?.date ?? 0) < d.cashIns[0].date)) out.push({ id: 'cash-low', cat: 'cash', level: 'warning', title: t('al.cashLow', { v: fmt.money(p.balance) }), link: 'cash' });
    const old = p.missing.filter((e) => at - e.createdAt > DAY);
    if (old.length) out.push({ id: 'cash-proof', cat: 'cash', level: 'warning', title: t('al.cashProof', { n: old.length }), detail: fmt.money(old.reduce((x, e) => x + e.amount, 0)), link: 'cash' });
    if (s.cashMax > 0) for (const e of d.expenses.filter((e) => !e.closeId && e.amount > s.cashMax)) out.push({ id: 'cash-max-' + e.id, cat: 'cash', level: 'info', title: t('al.cashMax', { v: e.description }), detail: fmt.money(e.amount), link: 'expense/' + e.id });
    const lastClose = d.cashCloses[0]?.at ?? Math.min(...d.expenses.map((e) => e.date), ...d.cashIns.map((c) => c.date));
    if (p.openExp.length && at - lastClose > 30 * DAY) out.push({ id: 'cash-close', cat: 'cash', level: 'info', title: t('al.cashClose'), link: 'cash' });
  }
  if (s.notif.charging) {
    for (const e of d.equipment.filter((e) => e.electronic)) {
      if (!e.lastChargedAt || at - e.lastChargedAt > s.chargeHours * HOUR) out.push({ id: 'e-' + e.id, cat: 'charging', level: 'info', title: t('al.charge', { v: e.name }), detail: e.lastChargedAt ? fmt.rel(e.lastChargedAt) : t('never'), link: 'equipment' });
    }
  }
  const rank = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || (a.at ?? Infinity) - (b.at ?? Infinity));
}
