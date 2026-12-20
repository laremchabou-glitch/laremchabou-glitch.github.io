import { useMemo, useState } from 'react';
import { Plus, Trash2, ListPlus, CheckCircle2, HelpCircle, RotateCcw, History } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { createTask, removeWithUndo, updateIncident } from '../data';
import { INCIDENT_CATEGORIES, INCIDENT_STATUSES, SEVERITIES, type Incident } from '../db';
import { useAutosave } from '../autosave';
import { Page, Empty, SearchBox, Tabs, Card, Field, Chips, Toggle, DateTimeInput, PersonInput, Combo, vehicleOpts, Badge, ExportBar } from '../ui';
import { IncidentRow, SEV_TONE } from '../items';
import { buildReport } from '../reports';
import { matches, now } from '../utils';

type Tab = 'open' | 'resolved' | 'all';

export function Incidents({ d }: { d: Data }) {
  const { t, openCapture, fmt, s } = useApp();
  const [tab, setTab] = useState<Tab>('open');
  const [search, setSearch] = useState('');
  const isOpen = (i: Incident) => i.status === 'open' || i.status === 'in_progress';
  const list = useMemo(() => {
    let l = d.incidents.filter((i) => matches(search, i.code, i.title, i.description, i.location, i.responsible, i.people, i.rootCause, d.vehicles.find((v) => v.id === i.vehicleId)?.reg));
    if (tab === 'open') l = l.filter(isOpen);
    if (tab === 'resolved') l = l.filter((i) => !isOpen(i));
    const rank = (i: Incident) => SEVERITIES.length - SEVERITIES.indexOf(i.severity);
    return l.sort((a, b) => (tab === 'open' ? rank(a) - rank(b) : 0) || b.at - a.at);
  }, [d, tab, search]);
  const resolved = d.incidents.filter((i) => i.resolvedAt);
  const avgH = resolved.length ? Math.round(resolved.reduce((s, i) => s + (i.resolvedAt! - i.at), 0) / resolved.length / 360000) / 10 : null;
  const byCat = INCIDENT_CATEGORIES.map((c) => ({ c, n: d.incidents.filter((i) => i.category === c).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);

  return (
    <Page title={t('nav.incidents')} actions={<button className="btn primary" onClick={() => openCapture({ type: 'incident' })}><Plus size={18} /> <span className="hide-s">{t('new')}</span></button>}>
      <div className="stats three">
        <div className={'stat ' + (d.incidents.filter(isOpen).length ? 'red' : '')}><span className="stat-v">{d.incidents.filter(isOpen).length}</span><span className="stat-l">{t('inc.open')}</span></div>
        <div className="stat"><span className="stat-v">{resolved.length}</span><span className="stat-l">{t('rep.resolved')}</span></div>
        <div className="stat"><span className="stat-v">{avgH == null ? '—' : avgH + ' h'}</span><span className="stat-l">{t('rep.avgResolution')}</span></div>
      </div>
      {byCat.length > 0 && <div className="key-chips">{byCat.slice(0, 6).map((x) => <span className="chip" key={x.c}>{t('ic.' + x.c)} · {x.n}</span>)}</div>}
      <SearchBox value={search} onChange={setSearch} />
      <Tabs value={tab} onChange={setTab} tabs={(['open', 'resolved', 'all'] as Tab[]).map((v) => ({ v, label: t('it.' + v) }))} />
      {list.length ? <div className="list card">{list.map((i) => <IncidentRow key={i.id} i={i} d={d} />)}</div> : <Empty text={t('dash.noIncidents')} />}
      <Card title={t('export')}><ExportBar make={() => buildReport('incidents', d, { from: Math.min(now(), ...d.incidents.map((i) => i.at)), to: now() }, t, fmt, s.name)} /></Card>
    </Page>
  );
}

export function IncidentDetail({ d, id }: { d: Data; id: string }) {
  const { t, fmt, toast, confirm, back, nav } = useApp();
  const stored = d.incidents.find((i) => i.id === id);
  const [i, set] = useAutosave<Incident>('incidents', stored);
  if (!stored || !i) return <Page title={t('nav.incidents')} back><Empty text={t('notFound')} /></Page>;
  const tasks = d.tasks.filter((x) => x.sourceIncidentId === id);
  const open = stored.status === 'open' || stored.status === 'in_progress';
  const sevN = { low: 2, medium: 3, high: 4, critical: 5 }[i.severity];
  const mkTask = async (kind: 'corrective' | 'preventive') => {
    const title = (kind === 'corrective' ? i.corrective : i.preventive) || i.title;
    const x = await createTask({ title: (kind === 'corrective' ? t('inc.corrPrefix') : t('inc.prevPrefix')) + ' ' + title, urgency: kind === 'corrective' ? sevN : 2, impact: sevN, safety: i.safety, vehicleId: i.vehicleId, assignee: i.responsible, deadline: kind === 'corrective' ? i.deadline : undefined, sourceIncidentId: id, category: 'maintenance', status: 'todo' }, t('hist.fromIncident', { v: i.code }));
    toast(t('taskCreated', { v: x.code }), { action: { label: t('open'), run: () => nav('task/' + x.id) } });
  };
  return (
    <Page title={i.code + ' · ' + i.title} back sub={<span className="row gap-s wrap"><Badge tone={SEV_TONE[i.severity]}>{t('sv.' + i.severity)}</Badge><Badge tone={open ? 'gray' : 'green'}>{t('is.' + stored.status)}</Badge><span className="small muted">{fmt.dt(i.at)} · {t('autosave')}</span></span>}>
      <div className="actions-bar">
        {open ? <button className="btn primary" onClick={() => updateIncident(id, { status: 'resolved' }, t('is.resolved'))}><CheckCircle2 size={16} /> {t('act.resolve')}</button> : <button className="btn" onClick={() => updateIncident(id, { status: 'in_progress' }, t('act.reopen'))}><RotateCcw size={16} /> {t('act.reopen')}</button>}
        <button className="btn" onClick={() => mkTask('corrective')}><ListPlus size={16} /> {t('inc.corrTask')}</button>
        <button className="btn" onClick={() => mkTask('preventive')}><ListPlus size={16} /> {t('inc.prevTask')}</button>
        <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('confirmDelete', { v: i.title }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('incidents', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>
      <Card>
        <Field label={t('f.title')}><input className="input big" value={i.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label={t('f.description')}><textarea className="input" rows={3} value={i.description || ''} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label={t('f.severity')}><Chips value={i.severity} onChange={(v) => set({ severity: v })} options={SEVERITIES.map((s) => ({ v: s, label: t('sv.' + s), tone: SEV_TONE[s] }))} /></Field>
        <Toggle checked={i.safety} onChange={(v) => set({ safety: v })} label={t('f.safety')} />
        <div className="grid2">
          <Field label={t('f.category')}>
            <select className="input" value={i.category} onChange={(e) => set({ category: e.target.value })}>{INCIDENT_CATEGORIES.map((c) => <option key={c} value={c}>{t('ic.' + c)}</option>)}</select>
          </Field>
          <Field label={t('f.status')}>
            <select className="input" value={stored.status} onChange={(e) => updateIncident(id, { status: e.target.value as Incident['status'] }, t('is.' + e.target.value))}>{INCIDENT_STATUSES.map((c) => <option key={c} value={c}>{t('is.' + c)}</option>)}</select>
          </Field>
          <Field label={t('f.time')}><DateTimeInput value={i.at} onChange={(v) => v && set({ at: v })} /></Field>
          <Field label={t('f.location')}><input className="input" value={i.location || ''} onChange={(e) => set({ location: e.target.value })} /></Field>
          <Field label={t('f.vehicle')}><Combo value={i.vehicleId} onChange={(v) => set({ vehicleId: v })} options={vehicleOpts(d)} /></Field>
          <Field label={t('f.responsible')}><PersonInput value={i.responsible} onChange={(v) => set({ responsible: v })} data={d} /></Field>
          <Field label={t('f.people')}><input className="input" value={i.people || ''} onChange={(e) => set({ people: e.target.value })} /></Field>
          <Field label={t('f.resolutionDeadline')}><DateTimeInput value={i.deadline} onChange={(v) => set({ deadline: v })} /></Field>
        </div>
        <Field label={t('f.impact')}><input className="input" value={i.impact || ''} onChange={(e) => set({ impact: e.target.value })} placeholder={t('ph.impact')} /></Field>
        <Field label={t('f.immediateAction')}><textarea className="input" rows={2} value={i.immediateAction || ''} onChange={(e) => set({ immediateAction: e.target.value })} /></Field>
      </Card>

      <Card title={t('inc.5whys')} icon={<HelpCircle size={18} />}>
        <p className="small muted">{t('inc.5whysHint')}</p>
        {i.whys.map((w, k) => (
          <Field key={k} label={t('inc.why', { n: k + 1 })}>
            <input className="input" value={w} onChange={(e) => { const n = [...i.whys]; n[k] = e.target.value; set({ whys: n }); }} placeholder={k === 0 ? t('inc.why1ph') : t('inc.whyNph')} />
          </Field>
        ))}
        <Field label={t('f.rootCause')}><input className="input" value={i.rootCause || ''} onChange={(e) => set({ rootCause: e.target.value })} /></Field>
        {!i.rootCause && i.whys.filter(Boolean).length >= 3 && <button className="btn small" onClick={() => set({ rootCause: [...i.whys].reverse().find(Boolean) })}>{t('inc.useLastWhy')}</button>}
      </Card>

      <Card title={t('inc.actions')}>
        <Field label={t('f.corrective')} hint={t('hint.corrective')}><textarea className="input" rows={2} value={i.corrective || ''} onChange={(e) => set({ corrective: e.target.value })} /></Field>
        <Field label={t('f.preventive')} hint={t('hint.preventive')}><textarea className="input" rows={2} value={i.preventive || ''} onChange={(e) => set({ preventive: e.target.value })} /></Field>
        {tasks.length > 0 && <div className="list">{tasks.map((x) => <button key={x.id} className="item item-main" onClick={() => nav('task/' + x.id)}><span className="item-title">{x.code} {x.title}</span><span className="item-meta"><Badge>{t('ts.' + x.status)}</Badge></span></button>)}</div>}
      </Card>

      <Card title={t('sec.history')} icon={<History size={18} />}>
        {stored.resolvedAt && <p className="small">{t('rep.resolutionTime')}: <b>{Math.round((stored.resolvedAt - stored.at) / 360000) / 10} h</b></p>}
        <ul className="timeline">{[...stored.history].reverse().map((h, k) => <li key={k}><span className="muted">{fmt.dt(h.at)}</span> {h.text}</li>)}</ul>
      </Card>
    </Page>
  );
}
