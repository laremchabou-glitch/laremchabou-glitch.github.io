import type { Data } from './data';
import type { Fmt, T } from './i18n';
import type { Report } from './export';
import type { Task } from './db';
import { effectivePriority, isOpenTask, isOverdue, keyOverdue, matches, sortByScore, startOfDay, endOfDay, taskScore, vehicleIssues, dateKey } from './utils';

export interface Filters { from: number; to: number; person?: string; vehicleId?: string; category?: string; status?: string }
export type ReportKind = 'activity' | 'pending' | 'delegation' | 'keys' | 'calls' | 'incidents' | 'fleet';
export const REPORT_KINDS: ReportKind[] = ['activity', 'pending', 'delegation', 'keys', 'calls', 'incidents', 'fleet'];

const inRange = (ms: number | undefined, f: Filters) => !!ms && ms >= startOfDay(f.from) && ms <= endOfDay(f.to);

export function buildReport(kind: ReportKind, d: Data, f: Filters, t: T, fmt: Fmt, me: string): Report {
  const reg = (id?: string) => d.vehicles.find((v) => v.id === id)?.reg || '';
  const pOk = (...names: (string | undefined)[]) => !f.person || names.some((n) => n && matches(f.person!, n));
  const vOk = (id?: string) => !f.vehicleId || id === f.vehicleId;
  const tOk = (x: Task) => pOk(x.assignee, x.requester, x.person, x.approver) && vOk(x.vehicleId) && (!f.category || x.category === f.category) && (!f.status || x.status === f.status);
  const period = f.from === f.to || dateKey(f.from) === dateKey(f.to) ? fmt.dateLong(f.from) : `${fmt.date(f.from)} → ${fmt.date(f.to)}`;
  const sub = `${period} · ${me || ''} · ${t('app.name')}`;
  const taskCols = [t('f.code'), t('f.title'), t('f.priority'), t('f.status'), t('f.deadline'), t('f.assignee'), t('f.vehicle')];
  const taskRow = (x: Task) => [x.code, x.title, t('pr.' + effectivePriority(x)) + ` (${taskScore(x)})`, t('ts.' + x.status), fmt.dt(x.deadline), x.assignee || '', reg(x.vehicleId)];

  switch (kind) {
    case 'activity': {
      const created = d.tasks.filter((x) => inRange(x.createdAt, f) && tOk(x));
      const done = d.tasks.filter((x) => x.status === 'done' && inRange(x.completedAt, f) && tOk(x));
      const open = sortByScore(d.tasks.filter((x) => isOpenTask(x) && tOk(x) && (!x.deadline || x.deadline <= endOfDay(f.to))));
      const late = open.filter((x) => isOverdue(x));
      const calls = d.calls.filter((c) => inRange(c.at, f) && pOk(c.callerName, c.responsible) && vOk(c.vehicleId));
      const inc = d.incidents.filter((i) => inRange(i.at, f) && vOk(i.vehicleId) && pOk(i.responsible, i.people));
      const moves = d.keyMoves.filter((m) => inRange(m.at, f)).sort((a, b) => a.at - b.at);
      const decisions = d.notes.filter((n) => n.kind === 'decision' && inRange(n.at, f));
      const onTime = done.filter((x) => !x.deadline || (x.completedAt ?? 0) <= x.deadline).length;
      const withMe = d.keys.filter((k) => k.status === 'with_me');
      const day = dateKey(f.from) === dateKey(f.to) ? d.dayPlans.find((p) => p.date === dateKey(f.from)) : undefined;
      const sections: Report['sections'] = [];
      if (day && day.top3.some(Boolean)) sections.push({ heading: t('day.top3'), columns: ['#', t('f.title'), t('f.status')], rows: day.top3.map((x, i) => [i + 1, x, day.top3Done[i] ? '✓' : '✗']).filter((r) => r[1]) });
      sections.push(
        { heading: t('rep.done'), columns: [...taskCols, t('f.completedAt')], rows: done.map((x) => [...taskRow(x), fmt.dt(x.completedAt)]) },
        { heading: t('rep.open'), columns: taskCols, rows: open.map(taskRow) },
        { heading: t('nav.calls'), columns: [t('f.code'), t('f.time'), t('f.caller'), t('f.subject'), t('f.urgency'), t('f.status')], rows: calls.map((c) => [c.code, fmt.dt(c.at), c.callerName, c.subject, t('ur.' + c.urgency), t('cs.' + c.status)]) },
        { heading: t('nav.incidents'), columns: [t('f.code'), t('f.time'), t('f.title'), t('f.severity'), t('f.vehicle'), t('f.status')], rows: inc.map((i) => [i.code, fmt.dt(i.at), i.title, t('sv.' + i.severity), reg(i.vehicleId), t('is.' + i.status)]) },
        { heading: t('rep.keyMoves'), columns: [t('f.time'), t('f.key'), t('f.action'), t('f.from'), t('f.to')], rows: moves.map((m) => { const k = d.keys.find((k) => k.id === m.keyId); return [fmt.dt(m.at), k ? `${k.code} ${k.description}` : '?', t('ka.' + m.action), m.from || '', m.to || '']; }) },
        { heading: t('rep.keysWithMe'), columns: [t('f.code'), t('f.description'), t('f.category')], rows: withMe.map((k) => [k.code, k.description, t('kc.' + k.category)]) },
        { heading: t('rep.decisions'), columns: [t('f.time'), t('f.text')], rows: decisions.map((n) => [fmt.dt(n.at), n.text]) }
      );
      return {
        title: dateKey(f.from) === dateKey(f.to) ? t('rk.daily') : t('rk.activity'),
        subtitle: sub,
        summary: [
          [t('rep.tasksCreated'), created.length],
          [t('rep.tasksDone'), done.length],
          [t('rep.onTime'), done.length ? Math.round((onTime / done.length) * 100) + ' %' : '—'],
          [t('rep.overdueOpen'), late.length],
          [t('rep.callsReceived'), calls.length],
          [t('rep.callsResolved'), calls.filter((c) => c.status === 'resolved').length],
          [t('rep.callbacksPending'), d.calls.filter((c) => c.callbackRequired && c.status !== 'resolved').length],
          [t('rep.incidentsOpened'), inc.length],
          [t('rep.keyMoves'), moves.length],
          ...(day?.endNotes ? [[t('day.endNotes'), day.endNotes] as [string, string]] : [])
        ],
        sections
      };
    }
    case 'pending': {
      const open = sortByScore(d.tasks.filter((x) => isOpenTask(x) && tOk(x)));
      return {
        title: t('rk.pending'),
        subtitle: sub,
        summary: [[t('rep.total'), open.length], [t('rep.overdueOpen'), open.filter((x) => isOverdue(x)).length]],
        sections: [{ heading: t('rk.pending'), columns: [...taskCols, t('f.nextAction')], rows: open.map((x) => [...taskRow(x), x.nextAction || '']) }]
      };
    }
    case 'delegation': {
      const list = d.tasks.filter((x) => tOk(x) && (x.status === 'delegated' || (x.assignee && x.assignee !== me && isOpenTask(x))));
      return {
        title: t('rk.delegation'),
        subtitle: sub,
        summary: [[t('rep.total'), list.length], [t('rep.overdueOpen'), list.filter((x) => isOverdue(x)).length]],
        sections: [{
          heading: t('rk.delegation'),
          columns: [t('f.code'), t('f.title'), t('raci.r'), t('raci.a'), t('raci.i'), t('f.deadline'), t('f.followUpAt'), t('f.status')],
          rows: list.map((x) => [x.code, x.title, x.assignee || '', x.approver || '', x.informed || '', fmt.dt(x.deadline), fmt.dt(x.followUpAt), t('ts.' + x.status)])
        }]
      };
    }
    case 'keys': {
      const keys = d.keys.filter((k) => k.status !== 'archived' && pOk(k.holder) && (!f.vehicleId || k.vehicleReg === reg(f.vehicleId)));
      const moves = d.keyMoves.filter((m) => inRange(m.at, f) && keys.some((k) => k.id === m.keyId)).sort((a, b) => b.at - a.at);
      return {
        title: t('rk.keys'),
        subtitle: sub,
        summary: [[t('rep.total'), keys.length], [t('ks.with_me'), keys.filter((k) => k.status === 'with_me').length], [t('rep.keysOverdue'), keys.filter((k) => keyOverdue(k)).length], [t('ks.lost'), keys.filter((k) => k.status === 'lost').length]],
        sections: [
          { heading: t('rep.keyRegister'), columns: [t('f.code'), t('f.description'), t('f.category'), t('f.ownership'), t('f.vehicleReg'), t('f.holder'), t('f.status'), t('f.expectedReturn')], rows: keys.map((k) => [k.code, k.description, t('kc.' + k.category), t('own.' + k.ownership), k.vehicleReg || '', k.holder, t('ks.' + k.status), fmt.dt(k.expectedReturnAt)]) },
          { heading: t('rep.keyMoves'), columns: [t('f.time'), t('f.key'), t('f.action'), t('f.from'), t('f.to'), t('f.notes')], rows: moves.map((m) => { const k = d.keys.find((k) => k.id === m.keyId)!; return [fmt.dt(m.at), `${k.code} ${k.description}`, t('ka.' + m.action), m.from || '', m.to || '', m.notes || '']; }) }
        ]
      };
    }
    case 'calls': {
      const list = d.calls.filter((c) => inRange(c.at, f) && pOk(c.callerName, c.responsible) && vOk(c.vehicleId)).sort((a, b) => b.at - a.at);
      return {
        title: t('rk.calls'),
        subtitle: sub,
        summary: [[t('rep.total'), list.length], [t('rep.callsResolved'), list.filter((c) => c.status === 'resolved').length], [t('rep.callbacksPending'), list.filter((c) => c.callbackRequired && c.status !== 'resolved').length]],
        sections: [{ heading: t('rk.calls'), columns: [t('f.code'), t('f.time'), t('f.caller'), t('f.phone'), t('f.subject'), t('f.urgency'), t('f.responsible'), t('f.callbackAt'), t('f.status')], rows: list.map((c) => [c.code, fmt.dt(c.at), c.callerName, c.phone || '', c.subject, t('ur.' + c.urgency), c.responsible || '', c.callbackRequired ? fmt.dt(c.callbackAt) : '', t('cs.' + c.status)]) }]
      };
    }
    case 'incidents': {
      const list = d.incidents.filter((i) => inRange(i.at, f) && vOk(i.vehicleId) && pOk(i.responsible, i.people)).sort((a, b) => b.at - a.at);
      const res = list.filter((i) => i.resolvedAt);
      const avg = res.length ? Math.round(res.reduce((s, i) => s + (i.resolvedAt! - i.at), 0) / res.length / 3600000) : null;
      return {
        title: t('rk.incidents'),
        subtitle: sub,
        summary: [[t('rep.total'), list.length], [t('rep.resolved'), res.length], [t('rep.avgResolution'), avg == null ? '—' : avg + ' h']],
        sections: [{ heading: t('rk.incidents'), columns: [t('f.code'), t('f.time'), t('f.title'), t('f.category'), t('f.severity'), t('f.vehicle'), t('f.responsible'), t('f.rootCause'), t('f.status')], rows: list.map((i) => [i.code, fmt.dt(i.at), i.title, t('ic.' + i.category), t('sv.' + i.severity), reg(i.vehicleId), i.responsible || '', i.rootCause || '', t('is.' + i.status)]) }]
      };
    }
    case 'fleet': {
      const list = d.vehicles.filter((v) => vOk(v.id));
      return {
        title: t('rk.fleet'),
        subtitle: sub,
        summary: [[t('rep.total'), list.length], [t('vs.available'), list.filter((v) => v.status === 'available').length], [t('rep.needAttention'), list.filter((v) => vehicleIssues(v).length).length]],
        sections: [{ heading: t('rk.fleet'), columns: [t('f.reg'), t('f.type'), t('f.driver'), t('f.status'), t('f.mileage'), t('f.insuranceExpiry'), t('f.inspectionExpiry'), t('f.oilChangeDue'), t('f.keyHolder')], rows: list.map((v) => [v.reg, v.type, v.driver || '', t('vs.' + v.status), v.mileage ?? '', fmt.date(v.insuranceExpiry), fmt.date(v.inspectionExpiry), fmt.date(v.oilChangeDue) + (v.oilChangeKm ? ` / ${v.oilChangeKm} km` : ''), d.keys.find((k) => k.vehicleReg === v.reg && k.status !== 'archived')?.holder || '']) }]
      };
    }
  }
}
