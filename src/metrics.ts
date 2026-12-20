import type { Data } from './data';
import type { Settings } from './store';
import { effectivePriority, endOfDay, isOpenTask, isOverdue, isPendingCallback, sortByScore, startOfDay, vehicleIssues, now, dateKey, keyOverdue } from './utils';

function hm(s: string) { const [h, m] = s.split(':').map(Number); return (h || 0) * 60 + (m || 0); }

export function dayMetrics(d: Data, s: Settings, at = now()) {
  const a = startOfDay(at), b = endOfDay(at);
  const open = d.tasks.filter(isOpenTask);
  const overdue = sortByScore(open.filter((x) => isOverdue(x, at)));
  const dueToday = open.filter((x) => x.deadline && x.deadline >= a && x.deadline <= b);
  const urgent = sortByScore(open.filter((x) => { const p = effectivePriority(x); return p === 'critical' || p === 'high'; }));
  const doneToday = d.tasks.filter((x) => x.status === 'done' && x.completedAt && x.completedAt >= a && x.completedAt <= b);
  const plannedOpen = new Set([...dueToday, ...overdue].map((x) => x.id));
  const denom = doneToday.length + plannedOpen.size;
  const completion = denom ? Math.round((doneToday.length / denom) * 100) : null;
  const appointments = [
    ...d.tasks.filter((x) => x.category === 'appointment' && x.status !== 'cancelled' && x.deadline && x.deadline >= a && x.deadline <= b).map((x) => ({ id: x.id, at: x.deadline!, title: x.title, link: 'task/' + x.id, done: x.status === 'done' })),
    ...d.notes.filter((n) => n.kind === 'reminder' && n.remindAt && n.remindAt >= a && n.remindAt <= b).map((n) => ({ id: n.id, at: n.remindAt!, title: n.text, link: 'notes', done: n.done }))
  ].sort((x, y) => x.at - y.at);
  const callbacks = d.calls.filter(isPendingCallback).sort((x, y) => (x.callbackAt ?? Infinity) - (y.callbackAt ?? Infinity));
  const pendingRequests = d.calls.filter((c) => c.status !== 'resolved').sort((x, y) => y.at - x.at);
  const delegated = open.filter((x) => x.status === 'delegated');
  const incidents = d.incidents.filter((i) => i.status === 'open' || i.status === 'in_progress').sort((x, y) => ['critical', 'high', 'medium', 'low'].indexOf(x.severity) - ['critical', 'high', 'medium', 'low'].indexOf(y.severity));
  const keysWithMe = d.keys.filter((k) => k.status === 'with_me');
  const keysOut = d.keys.filter((k) => ['driver', 'manager', 'awaiting_return'].includes(k.status));
  const keysLate = d.keys.filter((k) => keyOverdue(k, at));
  const vehicles = d.vehicles.map((v) => ({ v, issues: vehicleIssues(v, at) })).filter((x) => x.issues.length).sort((x, y) => y.issues.filter((i) => i.level === 'critical').length - x.issues.filter((i) => i.level === 'critical').length);
  const deadlines = sortByScore(open.filter((x) => x.deadline && x.deadline > b && x.deadline <= b + 7 * 86400000)).sort((x, y) => x.deadline! - y.deadline!);

  // Workload: estimated minutes of work due today (+ overdue) vs. remaining working minutes.
  const load = [...plannedOpen].reduce((sum, id) => sum + (d.tasks.find((x) => x.id === id)?.estMinutes || 30), 0) + callbacks.length * 5 + incidents.filter((i) => i.severity === 'critical' || i.severity === 'high').length * 30;
  const nowMin = new Date(at).getHours() * 60 + new Date(at).getMinutes();
  const ws = hm(s.workStart), we = hm(s.workEnd);
  const remaining = nowMin < ws ? we - ws : Math.max(0, we - nowMin);
  const capacity = Math.max(remaining, 60);
  const ratio = load / capacity;
  const workload: 'light' | 'normal' | 'heavy' | 'overload' = ratio < 0.6 ? 'light' : ratio < 1 ? 'normal' : ratio < 1.4 ? 'heavy' : 'overload';

  const plan = d.dayPlans.find((p) => p.date === dateKey(at));
  return { open, overdue, dueToday, urgent, doneToday, completion, appointments, callbacks, pendingRequests, delegated, incidents, keysWithMe, keysOut, keysLate, vehicles, deadlines, load, capacity, ratio, workload, plan };
}
export type DayMetrics = ReturnType<typeof dayMetrics>;
