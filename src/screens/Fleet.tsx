import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Car, Phone, User, KeyRound } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { removeWithUndo, renamePersonRefs } from '../data';
import { db, uid, AVAILABILITIES, VEHICLE_STATUSES, type Person, type Vehicle } from '../db';
import { useAutosave } from '../autosave';
import { Page, Empty, SearchBox, Card, Field, Chips, DateTimeInput, PersonInput, Badge, Sheet, ExportBar, Tabs } from '../ui';
import { TaskRow, IncidentRow, KeyRow, CallRow } from '../items';
import { buildReport } from '../reports';
import { isOpenTask, matches, telHref, vehicleIssues, now } from '../utils';

const VS_TONE: Record<string, string> = { available: 'green', in_use: 'blue', maintenance: 'yellow', breakdown: 'red', immobilized: 'red' };
const AV_TONE: Record<string, string> = { available: 'green', busy: 'yellow', mission: 'blue', absent: 'red' };

export function Vehicles({ d }: { d: Data }) {
  const { t, nav, fmt, s, toast } = useApp();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'attention' | 'available'>('all');
  const [creating, setCreating] = useState(false);
  const [reg, setReg] = useState('');
  const [type, setType] = useState('');
  useEffect(() => { if (creating) { setReg(''); setType(''); } }, [creating]);
  const list = useMemo(() => {
    let l = d.vehicles.filter((v) => matches(search, v.reg, v.type, v.driver, v.location, v.problems));
    if (tab === 'attention') l = l.filter((v) => vehicleIssues(v).length);
    if (tab === 'available') l = l.filter((v) => v.status === 'available');
    return l;
  }, [d.vehicles, search, tab]);
  return (
    <Page title={t('nav.vehicles')} actions={<button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> <span className="hide-s">{t('new')}</span></button>}>
      <div className="stats three">
        <div className="stat green"><span className="stat-v">{d.vehicles.filter((v) => v.status === 'available').length}</span><span className="stat-l">{t('vs.available')}</span></div>
        <div className="stat blue"><span className="stat-v">{d.vehicles.filter((v) => v.status === 'in_use').length}</span><span className="stat-l">{t('vs.in_use')}</span></div>
        <div className="stat red"><span className="stat-v">{d.vehicles.filter((v) => ['maintenance', 'breakdown', 'immobilized'].includes(v.status)).length}</span><span className="stat-l">{t('veh.unavailable')}</span></div>
      </div>
      <SearchBox value={search} onChange={setSearch} placeholder={t('veh.search')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'all', label: t('tp.all'), count: d.vehicles.length }, { v: 'attention', label: t('veh.attention'), count: d.vehicles.filter((v) => vehicleIssues(v).length).length }, { v: 'available', label: t('vs.available') }]} />
      {list.length ? (
        <div className="list card">
          {list.map((v) => {
            const iss = vehicleIssues(v);
            const key = d.keys.find((k) => k.vehicleReg === v.reg && k.status !== 'archived');
            return (
              <button key={v.id} className="item item-main" onClick={() => nav('vehicle/' + v.id)}>
                <span className="item-title"><Car size={14} /> <b>{v.reg}</b> <span className="muted">{v.type}</span></span>
                <span className="item-meta">
                  <Badge tone={VS_TONE[v.status]}>{t('vs.' + v.status)}</Badge>
                  {v.driver && <span><User size={12} /> {v.driver}</span>}
                  {key && <span><KeyRound size={12} /> {key.holder}</span>}
                  {v.mileage != null && <span className="muted">{fmt.num(v.mileage)} km</span>}
                  {iss.map((i, k) => <Badge key={k} tone={i.level === 'critical' ? 'red' : 'yellow'}>{t('vi.' + i.kind)}</Badge>)}
                </span>
              </button>
            );
          })}
        </div>
      ) : <Empty text={t('veh.empty')} />}
      <p className="hint">{t('veh.integrationHint')}</p>
      <Card title={t('export')}><ExportBar make={() => buildReport('fleet', d, { from: now(), to: now() }, t, fmt, s.name)} /></Card>
      <Sheet open={creating} onClose={() => setCreating(false)} title={t('veh.new')} footer={<button className="btn primary big grow" disabled={!reg.trim()} onClick={async () => {
        if (d.vehicles.some((v) => v.reg.toLowerCase() === reg.trim().toLowerCase())) { toast(t('veh.exists')); return; }
        const v: Vehicle = { id: uid(), reg: reg.trim(), type: type.trim() || '—', status: 'available' };
        await db.vehicles.put(v); setCreating(false); nav('vehicle/' + v.id);
      }}>{t('save')}</button>}>
        <Field label={t('f.reg') + ' *'}><input className="input" autoFocus value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} placeholder="01234-116-30" /></Field>
        <Field label={t('f.type')}><input className="input" value={type} onChange={(e) => setType(e.target.value)} placeholder="Toyota Hilux" /></Field>
      </Sheet>
    </Page>
  );
}

export function VehicleDetail({ d, id }: { d: Data; id: string }) {
  const { t, toast, confirm, back, openCapture } = useApp();
  const stored = d.vehicles.find((v) => v.id === id);
  const [v, set] = useAutosave<Vehicle>('vehicles', stored);
  if (!stored || !v) return <Page title={t('nav.vehicles')} back><Empty text={t('notFound')} /></Page>;
  const tasks = d.tasks.filter((x) => x.vehicleId === id && isOpenTask(x));
  const inc = d.incidents.filter((i) => i.vehicleId === id).sort((a, b) => b.at - a.at).slice(0, 5);
  const keys = d.keys.filter((k) => k.vehicleReg === v.reg && k.status !== 'archived');
  const calls = d.calls.filter((c) => c.vehicleId === id && c.status !== 'resolved');
  const iss = vehicleIssues(stored);
  const num = (k: keyof Vehicle) => (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: e.target.value === '' ? undefined : Number(e.target.value) } as Partial<Vehicle>);
  return (
    <Page title={v.reg} back sub={<span className="row gap-s wrap"><Badge tone={VS_TONE[v.status]}>{t('vs.' + v.status)}</Badge>{iss.map((i, k) => <Badge key={k} tone={i.level === 'critical' ? 'red' : 'yellow'}>{t('vi.' + i.kind)}</Badge>)}<span className="small muted">{t('autosave')}</span></span>}>
      <div className="actions-bar">
        <button className="btn" onClick={() => openCapture({ type: 'task' })}><Plus size={16} /> {t('qc.task')}</button>
        <button className="btn" onClick={() => openCapture({ type: 'incident' })}><Plus size={16} /> {t('qc.incident')}</button>
        <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('confirmDelete', { v: v.reg }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('vehicles', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>
      <Card>
        <Field label={t('f.status')}><Chips small value={v.status} onChange={(x) => set({ status: x })} options={VEHICLE_STATUSES.map((s) => ({ v: s, label: t('vs.' + s), tone: VS_TONE[s] }))} /></Field>
        <div className="grid2">
          <Field label={t('f.reg')}><input className="input" value={v.reg} onChange={(e) => set({ reg: e.target.value.toUpperCase() })} /></Field>
          <Field label={t('f.type')}><input className="input" value={v.type} onChange={(e) => set({ type: e.target.value })} /></Field>
          <Field label={t('f.driver')}><PersonInput value={v.driver} onChange={(x) => set({ driver: x })} data={d} /></Field>
          <Field label={t('f.location')}><input className="input" value={v.location || ''} onChange={(e) => set({ location: e.target.value })} /></Field>
          <Field label={t('f.mileage') + ' (km)'}><input className="input" type="number" inputMode="numeric" value={v.mileage ?? ''} onChange={num('mileage')} /></Field>
          <Field label={t('f.fuelLevel') + ' (%)'}><input className="input" type="number" inputMode="numeric" min={0} max={100} value={v.fuelLevel ?? ''} onChange={num('fuelLevel')} /></Field>
          <Field label={t('f.insuranceExpiry')}><DateTimeInput dateOnly value={v.insuranceExpiry} onChange={(x) => set({ insuranceExpiry: x })} /></Field>
          <Field label={t('f.inspectionExpiry')}><DateTimeInput dateOnly value={v.inspectionExpiry} onChange={(x) => set({ inspectionExpiry: x })} /></Field>
          <Field label={t('f.oilChangeDue')}><DateTimeInput dateOnly value={v.oilChangeDue} onChange={(x) => set({ oilChangeDue: x })} /></Field>
          <Field label={t('f.oilChangeKm')}><input className="input" type="number" inputMode="numeric" value={v.oilChangeKm ?? ''} onChange={num('oilChangeKm')} /></Field>
        </div>
        <Field label={t('f.problems')}><textarea className="input" rows={2} value={v.problems || ''} onChange={(e) => set({ problems: e.target.value })} /></Field>
        <Field label={t('f.notes')}><textarea className="input" rows={2} value={v.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </Card>
      <Card title={t('f.keyHolder')}>{keys.length ? <div className="list">{keys.map((k) => <KeyRow key={k.id} k={k} />)}</div> : <p className="muted small">{t('veh.noKey')}</p>}</Card>
      {tasks.length > 0 && <Card title={t('nav.tasks')}><div className="list">{tasks.map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div></Card>}
      {calls.length > 0 && <Card title={t('nav.calls')}><div className="list">{calls.map((c) => <CallRow key={c.id} c={c} />)}</div></Card>}
      {inc.length > 0 && <Card title={t('nav.incidents')}><div className="list">{inc.map((i) => <IncidentRow key={i.id} i={i} d={d} />)}</div></Card>}
    </Page>
  );
}

export function People({ d }: { d: Data }) {
  const { t, nav } = useApp();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [pos, setPos] = useState('');
  useEffect(() => { if (creating) { setName(''); setPos(''); } }, [creating]);
  const list = d.people.filter((p) => matches(search, p.name, p.position, p.role, p.phone, p.responsibilities));
  const load = (p: Person) => d.tasks.filter((x) => isOpenTask(x) && (x.assignee === p.name)).length;
  return (
    <Page title={t('nav.people')} actions={<button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> <span className="hide-s">{t('new')}</span></button>}>
      <div className="stats three">
        {(['available', 'mission', 'absent'] as const).map((a) => <div key={a} className={'stat ' + AV_TONE[a]}><span className="stat-v">{d.people.filter((p) => p.availability === a).length}</span><span className="stat-l">{t('av.' + a)}</span></div>)}
      </div>
      <SearchBox value={search} onChange={setSearch} />
      {list.length ? (
        <div className="list card">
          {list.map((p) => (
            <div className="item" key={p.id}>
              <span className={'item-ic ' + AV_TONE[p.availability]}><User size={16} /></span>
              <button className="item-main" onClick={() => nav('person/' + p.id)}>
                <span className="item-title">{p.name} <span className="muted">· {p.position}</span></span>
                <span className="item-meta"><Badge tone={AV_TONE[p.availability]}>{t('av.' + p.availability)}</Badge>{load(p) > 0 && <span>{t('people.openTasks', { n: load(p) })}</span>}</span>
              </button>
              {p.phone && <a className="icon-btn ghost" href={telHref(p.phone)} aria-label={t('callNow')}><Phone size={18} /></a>}
            </div>
          ))}
        </div>
      ) : <Empty text={t('people.empty')} />}
      <Sheet open={creating} onClose={() => setCreating(false)} title={t('people.new')} footer={<button className="btn primary big grow" disabled={!name.trim()} onClick={async () => {
        const p: Person = { id: uid(), name: name.trim(), position: pos.trim() || undefined, availability: 'available' };
        await db.people.put(p); setCreating(false); nav('person/' + p.id);
      }}>{t('save')}</button>}>
        <Field label={t('f.name') + ' *'}><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('f.position')}><input className="input" value={pos} onChange={(e) => setPos(e.target.value)} /></Field>
      </Sheet>
    </Page>
  );
}

export function PersonDetail({ d, id }: { d: Data; id: string }) {
  const { t, toast, confirm, back } = useApp();
  const stored = d.people.find((p) => p.id === id);
  const [p, set] = useAutosave<Person>('people', stored);
  const nameAtFocus = useRef('');
  if (!stored || !p) return <Page title={t('nav.people')} back><Empty text={t('notFound')} /></Page>;
  const n = stored.name;
  const assigned = d.tasks.filter((x) => isOpenTask(x) && x.assignee === n);
  const requested = d.tasks.filter((x) => isOpenTask(x) && x.requester === n && x.assignee !== n);
  const doneDeleg = d.tasks.filter((x) => x.assignee === n && x.status === 'done').length;
  const calls = d.calls.filter((c) => c.status !== 'resolved' && (c.callerName === n || c.responsible === n));
  const keys = d.keys.filter((k) => k.holder === n && k.status !== 'archived');
  return (
    <Page title={p.name} back sub={<span className="row gap-s"><Badge tone={AV_TONE[p.availability]}>{t('av.' + p.availability)}</Badge><span className="small muted">{t('autosave')}</span></span>}>
      <div className="actions-bar">
        {p.phone && <a className="btn primary" href={telHref(p.phone)}><Phone size={16} /> {t('callNow')}</a>}
        <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('confirmDelete', { v: p.name }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('people', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>
      <Card>
        <Field label={t('f.availability')}><Chips small value={p.availability} onChange={(x) => set({ availability: x })} options={AVAILABILITIES.map((a) => ({ v: a, label: t('av.' + a), tone: AV_TONE[a] }))} /></Field>
        {p.availability === 'absent' && <Field label={t('f.absenceUntil')}><DateTimeInput dateOnly value={p.absenceUntil} onChange={(x) => set({ absenceUntil: x })} /></Field>}
        <div className="grid2">
          <Field label={t('f.name')}><input className="input" value={p.name} onChange={(e) => set({ name: e.target.value })} onFocus={() => (nameAtFocus.current = p.name)} onBlur={async () => { const old = nameAtFocus.current, nn = p.name.trim(); if (old && nn && nn !== old) { const c = await renamePersonRefs(old, nn); if (c) toast(t('people.renamed', { n: c })); } }} /></Field>
          <Field label={t('f.phone')}><input className="input" type="tel" value={p.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label={t('f.position')}><input className="input" value={p.position || ''} onChange={(e) => set({ position: e.target.value })} /></Field>
          <Field label={t('f.role')}><input className="input" value={p.role || ''} onChange={(e) => set({ role: e.target.value })} /></Field>
        </div>
        <Field label={t('f.responsibilities')}><textarea className="input" rows={2} value={p.responsibilities || ''} onChange={(e) => set({ responsibilities: e.target.value })} /></Field>
        <Field label={t('f.notes')}><textarea className="input" rows={2} value={p.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </Card>
      <Card title={t('people.assigned')} right={<span className="small muted">{t('people.doneCount', { n: doneDeleg })}</span>}>{assigned.length ? <div className="list">{assigned.map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div> : <p className="muted small">—</p>}</Card>
      {requested.length > 0 && <Card title={t('people.requested')}><div className="list">{requested.map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div></Card>}
      {calls.length > 0 && <Card title={t('nav.calls')}><div className="list">{calls.map((c) => <CallRow key={c.id} c={c} />)}</div></Card>}
      {keys.length > 0 && <Card title={t('nav.keys')}><div className="list">{keys.map((k) => <KeyRow key={k.id} k={k} />)}</div></Card>}
    </Page>
  );
}
