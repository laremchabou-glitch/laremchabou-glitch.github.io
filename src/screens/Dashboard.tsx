import { useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, PhoneCall, Users, ShieldAlert, KeyRound, Car, Clock, Target, Siren, Inbox, Gauge, Sun, Check, CalendarDays, Wallet } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { patchDay, emptyDay, cashPosition } from '../data';
import { dayMetrics } from '../metrics';
import { Card, Empty, Stat, Badge } from '../ui';
import { CallRow, IncidentRow, KeyRow, TaskRow } from '../items';
import { dateKey } from '../utils';

export function Dashboard({ d }: { d: Data }) {
  const { t, fmt, nav, s, openCapture } = useApp();
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(i);
  }, []);
  const m = dayMetrics(d, s, clock);
  const plan = m.plan || emptyDay();
  const hour = new Date(clock).getHours();
  const greet = hour < 12 ? t('dash.morning') : hour < 18 ? t('dash.afternoon') : t('dash.evening');
  const critical = m.incidents.filter((i) => i.severity === 'critical' || i.safety).length + m.overdue.filter((x) => x.safety).length + m.keysLate.length;
  const wlTone = { light: 'green', normal: 'blue', heavy: 'orange', overload: 'red' }[m.workload];
  const top3Set = plan.top3.some(Boolean);

  return (
    <div className="page">
      <div className="dash-hero">
        <div>
          <div className="muted small">{fmt.dateLong(clock)}</div>
          <h1 className="hero-title">{greet}{s.name ? ', ' + s.name.split(' ')[0] : ''}</h1>
          <div className="hero-time">{fmt.time(clock)}</div>
        </div>
        <div className="hero-gauges">
          <div className="gauge">
            <div className="ring" style={{ ['--p' as string]: (m.completion ?? 0) + '%' }}>
              <span>{m.completion == null ? '—' : m.completion + '%'}</span>
            </div>
            <span className="small muted">{t('dash.completion')}</span>
          </div>
          <div className="gauge">
            <Badge tone={wlTone}><Gauge size={14} /> {t('wl.' + m.workload)}</Badge>
            <span className="small muted">{t('dash.workload')} · {Math.round(m.load / 60 * 10) / 10}h / {Math.round(m.capacity / 60 * 10) / 10}h</span>
            <span className="small muted">{t('dash.doneToday', { n: m.doneToday.length })}</span>
          </div>
        </div>
      </div>

      {critical > 0 && (
        <button className="banner red" onClick={() => nav('emergency')}>
          <Siren size={20} />
          <span className="grow">{t('dash.criticalBanner', { n: critical })}</span>
          <b>{t('nav.emergency')} →</b>
        </button>
      )}
      {!plan.startDoneAt && hour < 14 && (
        <button className="banner blue" onClick={() => nav('day')}>
          <Sun size={20} />
          <span className="grow">{t('dash.startDay')}</span>
          <b>→</b>
        </button>
      )}

      <div className="stats">
        <Stat icon={<AlertTriangle size={18} />} label={t('dash.urgent')} value={m.urgent.length} tone={m.urgent.length ? 'orange' : ''} onClick={() => nav('tasks?f=urgent')} />
        <Stat icon={<Clock size={18} />} label={t('dash.overdue')} value={m.overdue.length} tone={m.overdue.length ? 'red' : ''} onClick={() => nav('tasks?f=overdue')} />
        <Stat icon={<PhoneCall size={18} />} label={t('dash.callbacks')} value={m.callbacks.length} tone={m.callbacks.length ? 'orange' : ''} onClick={() => nav('calls')} />
        <Stat icon={<Inbox size={18} />} label={t('dash.pendingReq')} value={m.pendingRequests.length} onClick={() => nav('calls?tab=open')} />
        <Stat icon={<Users size={18} />} label={t('dash.delegated')} value={m.delegated.length} onClick={() => nav('tasks?f=delegated')} />
        <Stat icon={<ShieldAlert size={18} />} label={t('dash.incidents')} value={m.incidents.length} tone={m.incidents.length ? 'red' : ''} onClick={() => nav('incidents')} />
        <Stat icon={<KeyRound size={18} />} label={t('dash.keysWithMe')} value={m.keysWithMe.length} tone={m.keysLate.length ? 'red' : ''} onClick={() => nav('keys')} />
        <Stat icon={<Car size={18} />} label={t('dash.vehicles')} value={m.vehicles.length} tone={m.vehicles.length ? 'yellow' : ''} onClick={() => nav('vehicles')} />
      </div>

      <div className="dash-grid">
        <Card title={t('day.top3')} icon={<Target size={18} />} onTitle={() => nav('day')}>
          {top3Set ? (
            <div className="list">
              {plan.top3.map((x, i) =>
                x ? (
                  <div className="item" key={i}>
                    <button className={'check' + (plan.top3Done[i] ? ' on' : '')} onClick={() => { const n = [...plan.top3Done]; n[i] = !n[i]; void patchDay(dateKey(), { top3Done: n }); }} aria-label={t('markDone')}>
                      <Check size={16} />
                    </button>
                    <span className={'item-main static' + (plan.top3Done[i] ? ' strike' : '')}><span className="item-title">{i + 1}. {x}</span></span>
                  </div>
                ) : null
              )}
            </div>
          ) : (
            <Empty text={t('dash.noTop3')} action={<button className="btn small primary" onClick={() => nav('day')}>{t('dash.setTop3')}</button>} />
          )}
        </Card>

        <Card title={t('dash.appointments')} icon={<CalendarDays size={18} />} right={<Badge>{m.appointments.length}</Badge>}>
          {m.appointments.length ? (
            <div className="list">
              {m.appointments.map((a) => (
                <button key={a.id} className={'item item-main' + (a.done ? ' faded' : '')} onClick={() => nav(a.link)}>
                  <span className="item-title"><b className="mono">{fmt.time(a.at)}</b> {a.title}</span>
                </button>
              ))}
            </div>
          ) : <Empty text={t('dash.noAppointments')} />}
        </Card>

        <Card title={t('dash.urgentOverdue')} icon={<AlertTriangle size={18} />} onTitle={() => nav('tasks?f=today')} right={<Badge tone={m.overdue.length ? 'red' : ''}>{new Set([...m.overdue, ...m.urgent]).size}</Badge>}>
          {m.overdue.length || m.urgent.length ? (
            <div className="list">
              {[...new Map([...m.overdue, ...m.urgent].map((x) => [x.id, x])).values()].slice(0, 6).map((x) => <TaskRow key={x.id} x={x} d={d} />)}
            </div>
          ) : <Empty text={t('dash.nothingUrgent')} action={<button className="btn small" onClick={() => openCapture({ type: 'task' })}>{t('qc.task')}</button>} />}
        </Card>

        <Card title={t('dash.callbacks')} icon={<PhoneCall size={18} />} onTitle={() => nav('calls')} right={<Badge tone={m.callbacks.length ? 'orange' : ''}>{m.callbacks.length}</Badge>}>
          {m.callbacks.length ? <div className="list">{m.callbacks.slice(0, 5).map((c) => <CallRow key={c.id} c={c} />)}</div> : <Empty text={t('dash.noCallbacks')} />}
        </Card>

        <Card title={t('dash.incidents')} icon={<ShieldAlert size={18} />} onTitle={() => nav('incidents')} right={<Badge tone={m.incidents.length ? 'red' : ''}>{m.incidents.length}</Badge>}>
          {m.incidents.length ? <div className="list">{m.incidents.slice(0, 4).map((i) => <IncidentRow key={i.id} i={i} d={d} />)}</div> : <Empty text={t('dash.noIncidents')} />}
        </Card>

        <Card title={t('dash.keysWithMe')} icon={<KeyRound size={18} />} onTitle={() => nav('keys')} right={<Badge>{m.keysWithMe.length}</Badge>}>
          {m.keysLate.length > 0 && <div className="list">{m.keysLate.map((k) => <KeyRow key={k.id} k={k} />)}</div>}
          {m.keysWithMe.length ? (
            <div className="key-chips">{m.keysWithMe.map((k) => <button key={k.id} className="chip" onClick={() => nav('key/' + k.id)}><KeyRound size={12} /> {k.description}</button>)}</div>
          ) : <Empty text={t('dash.noKeys')} />}
          {m.keysOut.length > 0 && <p className="small muted">{t('dash.keysOut', { n: m.keysOut.length })}</p>}
        </Card>

        <Card title={t('dash.vehicles')} icon={<Car size={18} />} onTitle={() => nav('vehicles')} right={<Badge tone={m.vehicles.length ? 'yellow' : ''}>{m.vehicles.length}</Badge>}>
          {m.vehicles.length ? (
            <div className="list">
              {m.vehicles.slice(0, 5).map(({ v, issues }) => (
                <button key={v.id} className="item item-main" onClick={() => nav('vehicle/' + v.id)}>
                  <span className="item-title"><b>{v.reg}</b> <span className="muted">{v.type}</span></span>
                  <span className="item-meta">{issues.map((i, k) => <Badge key={k} tone={i.level === 'critical' ? 'red' : 'yellow'}>{t('vi.' + i.kind)}</Badge>)}</span>
                </button>
              ))}
            </div>
          ) : <Empty text={t('dash.vehiclesOk')} />}
        </Card>

        {(d.expenses.length > 0 || d.cashIns.length > 0) && (() => {
          const p = cashPosition(d);
          const todays = d.expenses.filter((e) => e.date >= new Date(clock).setHours(0, 0, 0, 0));
          return (
            <Card title={t('nav.cash')} icon={<Wallet size={18} />} onTitle={() => nav('cash')} right={<Badge tone={p.balance < 0 ? 'red' : p.balance < s.cashLow ? 'orange' : 'green'}>{fmt.money(p.balance)}</Badge>}>
              <div className="kv">
                <span>{t('cash.balanceNow')}</span><b className={p.balance < 0 ? 'c-red' : ''}>{fmt.money(p.balance)}</b>
                <span>{t('cash.todaySpent')}</span><b>{fmt.money(todays.reduce((x, e) => x + e.amount, 0))} ({todays.length})</b>
                <span>{t('cash.missingProof')}</span><b className={p.missing.length ? 'c-orange' : ''}>{p.missing.length}</b>
              </div>
              <button className="btn small" onClick={() => openCapture({ type: 'expense' })}><Wallet size={14} /> {t('cash.newExpense')}</button>
            </Card>
          );
        })()}

        <Card title={t('dash.deadlines')} icon={<CalendarClock size={18} />} onTitle={() => nav('tasks?v=week')}>
          {m.deadlines.length ? <div className="list">{m.deadlines.slice(0, 6).map((x) => <TaskRow key={x.id} x={x} d={d} compact />)}</div> : <Empty text={t('dash.noDeadlines')} />}
        </Card>

        <Card title={t('dash.delegated')} icon={<Users size={18} />} onTitle={() => nav('tasks?f=delegated')} right={<Badge>{m.delegated.length}</Badge>}>
          {m.delegated.length ? <div className="list">{m.delegated.slice(0, 5).map((x) => <TaskRow key={x.id} x={x} d={d} compact />)}</div> : <Empty text={t('dash.noDelegated')} />}
        </Card>
      </div>
    </div>
  );
}
