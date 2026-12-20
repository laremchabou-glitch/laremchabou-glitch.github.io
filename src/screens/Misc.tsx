import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Siren, ShieldAlert, Clock, Phone, PhoneCall, KeyRound, Car, Users, Bell, BellOff, Search as SearchIcon, ListTodo, StickyNote, Gavel, BellRing,
  Trash2, Check, Sun, Backpack, FileBarChart, Settings as Cog, ChevronRight, CarFront, Plus, BookOpen, Wallet
} from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { removeWithUndo, cashPosition } from '../data';
import { ExpenseRow } from './Cash';
import { cashBook, expenseStatement, withAnnex, filterExpenses } from '../cashReports';
import { db, getMeta, TASK_CATEGORIES, TASK_STATUSES, EXPENSE_CATEGORIES } from '../db';
import { computeAlerts } from '../alerts';
import { Page, Card, Empty, Badge, SearchBox, Tabs, Field, ExportBar, Combo, vehicleOpts, DateTimeInput } from '../ui';
import { TaskRow, CallRow, KeyRow, IncidentRow } from '../items';
import { buildReport, REPORT_KINDS, type ReportKind } from '../reports';
import { HOUR, isOpenTask, matches, sortByScore, telHref, now, startOfDay, addDays, effectivePriority, startOfWeek } from '../utils';

/* ----------------------------- Emergency ----------------------------- */
export function Emergency({ d }: { d: Data }) {
  const { t, fmt, nav } = useApp();
  const at = now();
  const critInc = d.incidents.filter((i) => (i.status === 'open' || i.status === 'in_progress') && (i.severity === 'critical' || i.severity === 'high'));
  const safety = [...d.incidents.filter((i) => (i.status === 'open' || i.status === 'in_progress') && i.safety && !critInc.includes(i))];
  const safetyTasks = sortByScore(d.tasks.filter((x) => isOpenTask(x) && x.safety));
  const urgent = sortByScore(d.tasks.filter((x) => isOpenTask(x) && !x.safety && effectivePriority(x) === 'critical'));
  const deadlines = sortByScore(d.tasks.filter((x) => isOpenTask(x) && x.deadline && x.deadline - at < 2 * HOUR && !urgent.includes(x) && !safetyTasks.includes(x)));
  const callsLate = d.calls.filter((c) => c.callbackRequired && c.status !== 'resolved' && (c.urgency === 'critical' || c.urgency === 'high'));
  const keysLate = d.keys.filter((k) => ['driver', 'manager', 'awaiting_return'].includes(k.status) && k.expectedReturnAt && k.expectedReturnAt < at);
  const names = new Set<string>();
  [...critInc, ...safety].forEach((i) => i.responsible && names.add(i.responsible));
  [...safetyTasks, ...urgent, ...deadlines].forEach((x) => x.assignee && names.add(x.assignee));
  keysLate.forEach((k) => names.add(k.holder));
  const people = [...names].map((n) => ({ n, p: d.people.find((p) => p.name === n) }));
  const total = critInc.length + safety.length + safetyTasks.length + urgent.length + deadlines.length;
  return (
    <div className="page emergency">
      <div className="em-head">
        <Siren size={26} />
        <div className="grow"><h1>{t('nav.emergency')}</h1><p>{t('em.sub')}</p></div>
        <button className="btn" onClick={() => nav('dashboard')}>{t('close')}</button>
      </div>
      {total === 0 && !callsLate.length && !keysLate.length && <Empty text={t('em.calm')} />}
      {critInc.length > 0 && <Card title={'1. ' + t('em.critical')} icon={<ShieldAlert size={18} />}><div className="list">{critInc.map((i) => <IncidentRow key={i.id} i={i} d={d} />)}</div></Card>}
      {(safety.length > 0 || safetyTasks.length > 0) && <Card title={'2. ' + t('em.safety')} icon={<ShieldAlert size={18} />}><div className="list">{safety.map((i) => <IncidentRow key={i.id} i={i} d={d} />)}{safetyTasks.map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div></Card>}
      {urgent.length > 0 && <Card title={'3. ' + t('em.urgent')} icon={<ListTodo size={18} />}><div className="list">{urgent.map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div></Card>}
      {(deadlines.length > 0 || callsLate.length > 0 || keysLate.length > 0) && (
        <Card title={'4. ' + t('em.deadlines')} icon={<Clock size={18} />}>
          <div className="list">
            {deadlines.map((x) => <TaskRow key={x.id} x={x} d={d} />)}
            {callsLate.map((c) => <CallRow key={c.id} c={c} />)}
            {keysLate.map((k) => <KeyRow key={k.id} k={k} />)}
          </div>
        </Card>
      )}
      {people.length > 0 && (
        <Card title={'5. ' + t('em.people')} icon={<Users size={18} />}>
          <div className="list">
            {people.map(({ n, p }) => (
              <div className="item" key={n}>
                <span className="item-main static"><span className="item-title">{n}</span><span className="item-meta">{p?.position}{p && <Badge>{t('av.' + p.availability)}</Badge>}</span></span>
                {p?.phone && <a className="btn primary" href={telHref(p.phone)}><Phone size={16} /> {p.phone}</a>}
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card title={t('em.triage')}>
        <div className="triage">
          <div><b className="c-red">{t('em.do')}</b><p className="small">{t('em.doHint')}</p></div>
          <div><b className="c-blue">{t('em.delegate')}</b><p className="small">{t('em.delegateHint')}</p></div>
          <div><b className="c-orange">{t('em.wait')}</b><p className="small">{t('em.waitHint')}</p></div>
          <div><b className="muted">{t('em.escalate')}</b><p className="small">{t('em.escalateHint')}</p></div>
        </div>
      </Card>
      <p className="small muted tc">{fmt.dt(at)}</p>
    </div>
  );
}

/* --------------------------- Notifications --------------------------- */
export function Notifications({ d }: { d: Data }) {
  const { t, fmt, s, nav } = useApp();
  const [weekly, setWeekly] = useState<number>();
  useEffect(() => { void getMeta<number | undefined>('weeklyReviewAt', undefined).then(setWeekly); }, []);
  const alerts = computeAlerts(d, s, t, fmt, weekly);
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  return (
    <Page title={t('nav.notifications')} actions={<button className="btn small" onClick={() => nav('settings')}><Cog size={16} /> {t('nav.settings')}</button>}>
      <p className="hint">{t('notif.explain')} {s.browserNotif && perm === 'granted' ? t('notif.browserOn') : t('notif.browserOff')}</p>
      {alerts.length ? (
        <div className="list card">
          {alerts.map((a) => (
            <button key={a.id} className="item item-main" onClick={() => nav(a.link)}>
              <span className="item-title"><i className={'dot ' + (a.level === 'critical' ? 'red' : a.level === 'warning' ? 'orange' : 'blue')} /> {a.title}</span>
              <span className="item-meta"><Badge>{t('cat.' + a.cat)}</Badge>{a.detail && <span className="muted">{a.detail}</span>}</span>
            </button>
          ))}
        </div>
      ) : <Empty text={t('notif.none')} />}
    </Page>
  );
}

/* ------------------------------- Search ------------------------------ */
export function GlobalSearch({ d }: { d: Data }) {
  const { t, fmt, nav } = useApp();
  const [q, setQ] = useState('');
  const r = useMemo(() => {
    if (q.trim().length < 2) return null;
    const vReg = (id?: string) => d.vehicles.find((v) => v.id === id)?.reg;
    return {
      tasks: d.tasks.filter((x) => matches(q, x.code, x.title, x.description, x.assignee, x.requester, x.person, x.notes, x.nextAction, x.document, vReg(x.vehicleId))).slice(0, 30),
      calls: d.calls.filter((c) => matches(q, c.code, c.callerName, c.phone, c.subject, c.request, c.responsible, c.notes, vReg(c.vehicleId), ...c.followUps.map((f) => f.text))).slice(0, 30),
      keys: d.keys.filter((k) => matches(q, k.code, k.description, k.vehicleReg, k.holder, k.location, k.notes)).slice(0, 30),
      incidents: d.incidents.filter((i) => matches(q, i.code, i.title, i.description, i.location, i.responsible, i.people, i.rootCause, i.corrective, i.preventive, vReg(i.vehicleId))).slice(0, 30),
      vehicles: d.vehicles.filter((v) => matches(q, v.reg, v.type, v.driver, v.location, v.problems, v.notes)).slice(0, 30),
      people: d.people.filter((p) => matches(q, p.name, p.position, p.role, p.phone, p.responsibilities)).slice(0, 30),
      notes: d.notes.filter((n) => matches(q, n.text)).slice(0, 30),
      expenses: d.expenses.filter((e) => matches(q, e.code, e.description, e.supplier, e.supplierRef, e.voucherNo, e.beneficiary, e.notes, String(e.amount), vReg(e.vehicleId))).slice(0, 30)
    };
  }, [d, q]);
  const total = r ? Object.values(r).reduce((s, l) => s + l.length, 0) : 0;
  return (
    <Page title={t('nav.search')}>
      <div className="input-icon big"><SearchIcon size={18} /><input className="input big" autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.ph')} /></div>
      {!r && <p className="hint">{t('search.hint')}</p>}
      {r && total === 0 && <Empty text={t('noResults')} />}
      {r && r.people.length > 0 && <Card title={t('nav.people')} icon={<Users size={16} />}><div className="list">{r.people.map((p) => <div className="item" key={p.id}><button className="item-main" onClick={() => nav('person/' + p.id)}><span className="item-title">{p.name}</span><span className="item-meta">{p.position} {p.phone}</span></button>{p.phone && <a className="icon-btn ghost" href={telHref(p.phone)} aria-label={t('callNow')}><Phone size={18} /></a>}</div>)}</div></Card>}
      {r && r.vehicles.length > 0 && <Card title={t('nav.vehicles')} icon={<Car size={16} />}><div className="list">{r.vehicles.map((v) => <button key={v.id} className="item item-main" onClick={() => nav('vehicle/' + v.id)}><span className="item-title"><b>{v.reg}</b> {v.type}</span><span className="item-meta"><Badge>{t('vs.' + v.status)}</Badge>{v.driver}</span></button>)}</div></Card>}
      {r && r.keys.length > 0 && <Card title={t('nav.keys')} icon={<KeyRound size={16} />}><div className="list">{r.keys.map((k) => <KeyRow key={k.id} k={k} />)}</div></Card>}
      {r && r.tasks.length > 0 && <Card title={t('nav.tasks')} icon={<ListTodo size={16} />}><div className="list">{sortByScore(r.tasks).map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div></Card>}
      {r && r.calls.length > 0 && <Card title={t('nav.calls')} icon={<PhoneCall size={16} />}><div className="list">{r.calls.map((c) => <CallRow key={c.id} c={c} />)}</div></Card>}
      {r && r.incidents.length > 0 && <Card title={t('nav.incidents')} icon={<ShieldAlert size={16} />}><div className="list">{r.incidents.map((i) => <IncidentRow key={i.id} i={i} d={d} />)}</div></Card>}
      {r && r.expenses.length > 0 && <Card title={t('nav.cash')} icon={<Wallet size={16} />}><div className="list">{r.expenses.map((e) => <ExpenseRow key={e.id} e={e} d={d} />)}</div></Card>}
      {r && r.notes.length > 0 && <Card title={t('nav.notes')} icon={<StickyNote size={16} />}><div className="list">{r.notes.map((n) => <button key={n.id} className="item item-main" onClick={() => nav('notes')}><span className="item-title">{n.text}</span><span className="item-meta"><Badge>{t('nk.' + n.kind)}</Badge><span className="muted">{fmt.dt(n.at)}</span></span></button>)}</div></Card>}
    </Page>
  );
}

/* -------------------------------- Notes ------------------------------ */
export function Notes({ d }: { d: Data }) {
  const { t, fmt, toast, openCapture } = useApp();
  const [tab, setTab] = useState<'reminder' | 'note' | 'decision'>('reminder');
  const [search, setSearch] = useState('');
  const list = d.notes.filter((n) => n.kind === tab && matches(search, n.text)).sort((a, b) => (tab === 'reminder' ? Number(a.done) - Number(b.done) || (a.remindAt ?? 0) - (b.remindAt ?? 0) : b.at - a.at));
  const icon = { reminder: BellRing, note: StickyNote, decision: Gavel }[tab];
  const I = icon;
  return (
    <Page title={t('nav.notes')} actions={<button className="btn primary" onClick={() => openCapture({ type: tab === 'reminder' ? 'reminder' : 'note' })}><Plus size={18} /> <span className="hide-s">{t('new')}</span></button>}>
      <SearchBox value={search} onChange={setSearch} />
      <Tabs value={tab} onChange={setTab} tabs={(['reminder', 'note', 'decision'] as const).map((v) => ({ v, label: t('nk.' + v + 's'), count: d.notes.filter((n) => n.kind === v && (v !== 'reminder' || !n.done)).length }))} />
      {list.length ? (
        <div className="list card">
          {list.map((n) => (
            <div className={'item' + (n.done ? ' faded' : '')} key={n.id}>
              {n.kind === 'reminder' ? (
                <button className={'check' + (n.done ? ' on' : '')} onClick={() => db.notes.update(n.id, { done: !n.done })} aria-label={t('markDone')}><Check size={16} /></button>
              ) : <span className="item-ic"><I size={16} /></span>}
              <div className="item-main static">
                <span className="item-title pre">{n.text}</span>
                <span className="item-meta">
                  {n.remindAt && <span className={!n.done && n.remindAt < now() ? 'c-red b' : ''}><Bell size={12} /> {fmt.dt(n.remindAt)}</span>}
                  <span className="muted">{fmt.dt(n.at)}</span>
                </span>
                {n.kind === 'reminder' && !n.done && (
                  <span className="row gap-s">
                    <button className="btn small ghost" onClick={() => db.notes.update(n.id, { remindAt: now() + HOUR })}>{t('snooze')} +1 h</button>
                    <button className="btn small ghost" onClick={() => db.notes.update(n.id, { remindAt: addDays(startOfDay(), 1) + 8 * HOUR })}>{t('w.tomorrow')}</button>
                  </span>
                )}
              </div>
              <button className="icon-btn ghost" aria-label={t('delete')} onClick={async () => { const undo = await removeWithUndo('notes', n.id); toast(t('deleted'), { undo }); }}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      ) : <Empty text={t('notes.empty')} />}
    </Page>
  );
}

/* ------------------------------- Reports ----------------------------- */
export function Reports({ d }: { d: Data }) {
  const { t, fmt, s } = useApp();
  const [kind, setKind] = useState<ReportKind | 'expenses' | 'cashbook'>('activity');
  const [from, setFrom] = useState<number | undefined>(startOfDay());
  const [to, setTo] = useState<number | undefined>(now());
  const [person, setPerson] = useState('');
  const [vehicleId, setVehicleId] = useState<string>();
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const f = { from: from ?? startOfDay(), to: to ?? now(), person: person || undefined, vehicleId, category: category || undefined, status: status || undefined };
  const isCash = kind === 'expenses' || kind === 'cashbook';
  const cf = { from: f.from, to: f.to, category: category || undefined, vehicleId, search: person || undefined };
  const rep = kind === 'expenses' ? expenseStatement(d, cf, t, fmt, s.name) : kind === 'cashbook' ? cashBook(d, cf, t, fmt, s.name) : buildReport(kind, d, f, t, fmt, s.name);
  const preset = (a: number, b: number) => { setFrom(a); setTo(b); };
  return (
    <Page title={t('nav.reports')}>
      <Card>
        <Field label={t('rep.kind')}>
          <select className="input" value={kind} onChange={(e) => { setKind(e.target.value as ReportKind); setCategory(''); }}>{[...REPORT_KINDS, 'expenses', 'cashbook'].map((k) => <option key={k} value={k}>{t('rk.' + k)}</option>)}</select>
        </Field>
        <div className="chips small">
          <button className="chip" onClick={() => preset(startOfDay(), now())}>{t('rel.today')}</button>
          <button className="chip" onClick={() => preset(startOfDay(addDays(now(), -1)), startOfDay() - 1)}>{t('rel.yesterday')}</button>
          <button className="chip" onClick={() => preset(startOfWeek(now(), s.weekStart), now())}>{t('rep.thisWeek')}</button>
          <button className="chip" onClick={() => { const x = new Date(); preset(new Date(x.getFullYear(), x.getMonth(), 1).getTime(), now()); }}>{t('rep.thisMonth')}</button>
          <button className="chip" onClick={() => preset(startOfDay(addDays(now(), -30)), now())}>{t('rep.last30')}</button>
        </div>
        <div className="grid2">
          <Field label={t('f.from')}><DateTimeInput dateOnly value={from} onChange={setFrom} /></Field>
          <Field label={t('f.to')}><DateTimeInput dateOnly value={to} onChange={setTo} /></Field>
          <Field label={isCash ? t('cash.searchLabel') : t('f.person')}><input className="input" value={person} onChange={(e) => setPerson(e.target.value)} list="rep-people" /><datalist id="rep-people">{d.people.map((p) => <option key={p.id} value={p.name} />)}</datalist></Field>
          <Field label={t('f.vehicle')}><Combo value={vehicleId} onChange={setVehicleId} options={vehicleOpts(d)} /></Field>
          <Field label={t('f.category')}><select className="input" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">{t('allCategories')}</option>{isCash ? EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t('xc.' + c)}</option>) : TASK_CATEGORIES.map((c) => <option key={c} value={c}>{t('tc.' + c)}</option>)}</select></Field>
          {!isCash && <Field label={t('f.status')}><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">—</option>{TASK_STATUSES.map((c) => <option key={c} value={c}>{t('ts.' + c)}</option>)}</select></Field>}
        </div>
        <ExportBar make={(fm) => (kind === 'expenses' && (fm === 'pdf' || fm === 'print') ? withAnnex(rep, filterExpenses(d, cf), t, fmt) : rep)} />
        {s.lang === 'ar' && <p className="small muted">{t('rep.arabicPdf')}</p>}
      </Card>
      <Card title={rep.title} right={<span className="small muted">{rep.subtitle}</span>}>
        {rep.summary && <div className="kv">{rep.summary.map(([k, v]) => <Fragment key={k}><span>{k}</span><b>{v}</b></Fragment>)}</div>}
        {rep.sections.map((sec) => (
          <div key={sec.heading} className="rep-sec">
            <h3>{sec.heading} <Badge>{sec.rows.length}</Badge></h3>
            {sec.rows.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr>{sec.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>{sec.rows.slice(0, 100).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
                  {sec.foot && <tfoot><tr>{sec.foot.map((c, j) => <th key={j}>{c}</th>)}</tr></tfoot>}
                </table>
              </div>
            ) : <p className="muted small">—</p>}
          </div>
        ))}
      </Card>
    </Page>
  );
}

/* ------------------------------ Hubs --------------------------------- */
function HubLink({ icon: I, label, sub, onClick, count, tone }: { icon: typeof Bell; label: string; sub?: string; onClick: () => void; count?: number; tone?: string }) {
  return (
    <button className="hub-link" onClick={onClick}>
      <span className={'hub-ic ' + (tone || '')}><I size={20} /></span>
      <span className="grow"><b>{label}</b>{sub && <span className="small muted block">{sub}</span>}</span>
      {count != null && count > 0 && <Badge tone={tone}>{count}</Badge>}
      <ChevronRight size={18} className="flip muted" />
    </button>
  );
}

export function OpsHub({ d }: { d: Data }) {
  const { t, nav } = useApp();
  const open = d.calls.filter((c) => c.status !== 'resolved').length;
  return (
    <Page title={t('nav.ops')}>
      <div className="hub">
        <HubLink icon={PhoneCall} label={t('nav.calls')} sub={t('hub.calls')} count={open} tone="orange" onClick={() => nav('calls')} />
        <HubLink icon={Wallet} label={t('nav.cash')} sub={t('hub.cash')} count={cashPosition(d).missing.length} tone="teal" onClick={() => nav('cash')} />
        <HubLink icon={KeyRound} label={t('nav.keys')} sub={t('hub.keys')} count={d.keys.filter((k) => k.status === 'with_me').length} tone="blue" onClick={() => nav('keys')} />
        <HubLink icon={ShieldAlert} label={t('nav.incidents')} sub={t('hub.incidents')} count={d.incidents.filter((i) => i.status === 'open' || i.status === 'in_progress').length} tone="red" onClick={() => nav('incidents')} />
        <HubLink icon={Car} label={t('nav.vehicles')} sub={t('hub.vehicles')} count={d.vehicles.length} onClick={() => nav('vehicles')} />
        <HubLink icon={Users} label={t('nav.people')} sub={t('hub.people')} count={d.people.length} onClick={() => nav('people')} />
        <HubLink icon={Siren} label={t('nav.emergency')} sub={t('hub.emergency')} tone="red" onClick={() => nav('emergency')} />
      </div>
    </Page>
  );
}

export function MoreHub({ d, alerts }: { d: Data; alerts: number }) {
  const { t, nav, set } = useApp();
  return (
    <Page title={t('nav.more')}>
      <div className="hub">
        <HubLink icon={Sun} label={t('nav.day')} sub={t('hub.day')} onClick={() => nav('day')} />
        <HubLink icon={Backpack} label={t('nav.equipment')} sub={t('hub.equipment')} onClick={() => nav('equipment')} />
        <HubLink icon={StickyNote} label={t('nav.notes')} sub={t('hub.notes')} count={d.notes.filter((n) => n.kind === 'reminder' && !n.done).length} onClick={() => nav('notes')} />
        <HubLink icon={Bell} label={t('nav.notifications')} count={alerts} tone="orange" onClick={() => nav('notifications')} />
        <HubLink icon={SearchIcon} label={t('nav.search')} sub={t('hub.search')} onClick={() => nav('search')} />
        <HubLink icon={FileBarChart} label={t('nav.reports')} sub={t('hub.reports')} onClick={() => nav('reports')} />
        <HubLink icon={CarFront} label={t('drive.title')} sub={t('hub.drive')} onClick={() => set({ driving: true })} />
        <HubLink icon={BookOpen} label={t('nav.guide')} sub={t('hub.guide')} onClick={() => nav('guide')} />
        <HubLink icon={Cog} label={t('nav.settings')} sub={t('hub.settings')} onClick={() => nav('settings')} />
      </div>
    </Page>
  );
}

/* ---------------------------- Driving mode --------------------------- */
export function DrivingMode() {
  const { t, set, openCapture, confirm } = useApp();
  return (
    <div className="driving" role="dialog" aria-modal="true">
      <CarFront size={64} strokeWidth={1.5} />
      <h1>{t('drive.title')}</h1>
      <p className="drive-msg">{t('drive.msg')}</p>
      <button className="btn big drive-btn" onClick={async () => { if (await confirm(t('drive.confirmStopped'), { okLabel: t('drive.yesStopped') })) { set({ driving: false }); openCapture({ type: 'call' }); } }}>
        <PhoneCall size={22} /> {t('drive.capture')}
      </button>
      <button className="btn big ghost-light" onClick={() => set({ driving: false })}><BellOff size={20} /> {t('drive.exit')}</button>
      <p className="small drive-foot">{t('drive.foot')}</p>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useApp();
  return <Page title="404" back><Empty text={t('notFound')} /></Page>;
}

