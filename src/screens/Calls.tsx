import { useMemo, useState } from 'react';
import { PhoneCall, MessageSquare, CheckCircle2, CalendarClock, Users, MessageSquarePlus, ListPlus, Trash2, Phone, RotateCcw } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { removeWithUndo, taskFromCall, updateCall } from '../data';
import { CALL_STATUSES, URGENCIES, type Call } from '../db';
import { useAutosave } from '../autosave';
import { Page, Empty, SearchBox, Tabs, Card, Field, Chips, Toggle, DateTimeInput, PersonInput, Combo, vehicleOpts, Badge, Sheet, ExportBar } from '../ui';
import { CallRow, UR_TONE } from '../items';
import { buildReport } from '../reports';
import { addDays, atTime, callOverdue, HOUR, isPendingCallback, matches, MIN, now, telHref } from '../utils';

type Tab = 'callbacks' | 'open' | 'resolved' | 'all';

export function Calls({ d, q }: { d: Data; q: URLSearchParams }) {
  const { t, openCapture, fmt, s } = useApp();
  const [tab, setTab] = useState<Tab>((q.get('tab') as Tab) || 'callbacks');
  const [search, setSearch] = useState('');
  const counts = {
    callbacks: d.calls.filter(isPendingCallback).length,
    open: d.calls.filter((c) => c.status !== 'resolved').length,
    resolved: d.calls.filter((c) => c.status === 'resolved').length,
    all: d.calls.length
  };
  const list = useMemo(() => {
    let l = d.calls.filter((c) => matches(search, c.code, c.callerName, c.phone, c.subject, c.request, c.responsible, c.notes, d.vehicles.find((v) => v.id === c.vehicleId)?.reg));
    if (tab === 'callbacks') l = l.filter(isPendingCallback).sort((a, b) => (a.callbackAt ?? Infinity) - (b.callbackAt ?? Infinity));
    else {
      if (tab === 'open') l = l.filter((c) => c.status !== 'resolved');
      if (tab === 'resolved') l = l.filter((c) => c.status === 'resolved');
      l.sort((a, b) => b.at - a.at);
    }
    return l;
  }, [d, tab, search]);
  const late = d.calls.filter((c) => callOverdue(c)).length;

  return (
    <Page
      title={t('nav.calls')}
      sub={late ? <span className="c-red b">{t('calls.late', { n: late })}</span> : undefined}
      actions={
        <>
          <button className="btn primary" onClick={() => openCapture({ type: 'call' })}><PhoneCall size={18} /> <span className="hide-s">{t('qc.call')}</span></button>
          <button className="btn" onClick={() => openCapture({ type: 'request' })}><MessageSquare size={18} /> <span className="hide-s">{t('qc.request')}</span></button>
        </>
      }
    >
      <SearchBox value={search} onChange={setSearch} placeholder={t('calls.search')} />
      <Tabs value={tab} onChange={setTab} tabs={(['callbacks', 'open', 'resolved', 'all'] as Tab[]).map((v) => ({ v, label: t('ct.' + v), count: counts[v] }))} />
      {list.length ? <div className="list card">{list.map((c) => <CallRow key={c.id} c={c} />)}</div> : <Empty text={tab === 'callbacks' ? t('dash.noCallbacks') : t('calls.empty')} />}
      <Card title={t('export')}>
        <ExportBar make={() => buildReport('calls', d, { from: Math.min(...d.calls.map((c) => c.at), now()), to: now() }, t, fmt, s.name)} />
      </Card>
    </Page>
  );
}

export function CallDetail({ d, id }: { d: Data; id: string }) {
  const { t, fmt, nav, toast, confirm, back } = useApp();
  const stored = d.calls.find((c) => c.id === id);
  const [c, set] = useAutosave<Call>('calls', stored);
  const [sheet, setSheet] = useState<null | 'callback' | 'delegate' | 'follow'>(null);
  const [val, setVal] = useState('');
  const [when, setWhen] = useState<number | undefined>();
  if (!stored || !c) return <Page title={t('nav.calls')} back><Empty text={t('notFound')} /></Page>;
  const task = c.taskId ? d.tasks.find((x) => x.id === c.taskId) : undefined;

  const resolve = async () => {
    const old = stored.status;
    await updateCall(id, { status: 'resolved' }, t('cs.resolved'));
    toast(t('calls.resolved'), { undo: () => updateCall(id, { status: old }, t('hist.undo')) });
  };

  return (
    <Page
      title={c.code + ' · ' + c.callerName}
      back
      sub={<span className="row gap-s wrap"><Badge tone={UR_TONE[c.urgency]}>{t('ur.' + c.urgency)}</Badge><Badge tone={stored.status === 'resolved' ? 'green' : 'gray'}>{t('cs.' + stored.status)}</Badge><span className="muted small">{fmt.dt(c.at)} · {t('autosave')}</span></span>}
    >
      <div className="actions-bar">
        {c.phone && <a className="btn" href={telHref(c.phone)}><Phone size={16} /> {t('callNow')}</a>}
        {stored.status !== 'resolved' ? <button className="btn primary" onClick={resolve}><CheckCircle2 size={16} /> {t('act.resolve')}</button> : <button className="btn" onClick={() => updateCall(id, { status: 'open' }, t('act.reopen'))}><RotateCcw size={16} /> {t('act.reopen')}</button>}
        {!task && <button className="btn" onClick={async () => { const x = await taskFromCall(stored); toast(t('taskCreated', { v: x.code }), { action: { label: t('open'), run: () => nav('task/' + x.id) } }); }}><ListPlus size={16} /> {t('act.toTask')}</button>}
        <button className="btn" onClick={() => { setWhen(c.callbackAt || now() + HOUR); setSheet('callback'); }}><CalendarClock size={16} /> {t('act.callback')}</button>
        <button className="btn" onClick={() => { setVal(c.responsible || ''); setSheet('delegate'); }}><Users size={16} /> {t('act.delegate')}</button>
        <button className="btn" onClick={() => { setVal(''); setSheet('follow'); }}><MessageSquarePlus size={16} /> {t('act.followUp')}</button>
        <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('confirmDelete', { v: c.subject }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('calls', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>
      {task && <button className="banner blue" onClick={() => nav('task/' + task.id)}><ListPlus size={18} /> <span className="grow">{t('linkedTask')}: {task.code} — {task.title} ({t('ts.' + task.status)})</span></button>}

      <Card>
        <Chips value={c.kind} onChange={(v) => set({ kind: v })} options={[{ v: 'call', label: t('qc.call') }, { v: 'request', label: t('qc.request') }]} />
        <div className="grid2">
          <Field label={t('f.caller')}><PersonInput value={c.callerName} onChange={(v) => set({ callerName: v })} data={d} /></Field>
          <Field label={t('f.phone')}><input className="input" type="tel" value={c.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label={t('f.time')}><DateTimeInput value={c.at} onChange={(v) => v && set({ at: v })} /></Field>
          <Field label={t('f.vehicle')}><Combo value={c.vehicleId} onChange={(v) => set({ vehicleId: v })} options={vehicleOpts(d)} /></Field>
        </div>
        <Field label={t('f.subject')}><input className="input" value={c.subject} onChange={(e) => set({ subject: e.target.value })} /></Field>
        <Field label={t('f.request')}><textarea className="input" rows={3} value={c.request || ''} onChange={(e) => set({ request: e.target.value })} /></Field>
        <Field label={t('f.urgency')}><Chips value={c.urgency} onChange={(v) => set({ urgency: v })} options={URGENCIES.map((u) => ({ v: u, label: t('ur.' + u), tone: UR_TONE[u] }))} /></Field>
        <Field label={t('f.requiredAction')}><input className="input" value={c.requiredAction || ''} onChange={(e) => set({ requiredAction: e.target.value })} /></Field>
        <div className="grid2">
          <Field label={t('f.responsible')}><PersonInput value={c.responsible} onChange={(v) => set({ responsible: v })} data={d} /></Field>
          <Field label={t('f.status')}>
            <select className="input" value={stored.status} onChange={(e) => updateCall(id, { status: e.target.value as Call['status'] }, t('cs.' + e.target.value))}>
              {CALL_STATUSES.map((x) => <option key={x} value={x}>{t('cs.' + x)}</option>)}
            </select>
          </Field>
        </div>
        <Toggle checked={c.callbackRequired} onChange={(v) => set({ callbackRequired: v, callbackAt: v ? c.callbackAt || now() + HOUR : c.callbackAt })} label={t('f.callbackRequired')} />
        {c.callbackRequired && <Field label={t('f.callbackAt')}><DateTimeInput value={c.callbackAt} onChange={(v) => set({ callbackAt: v })} /></Field>}
        <Field label={t('f.notes')}><textarea className="input" rows={2} value={c.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </Card>

      <Card title={t('sec.followups')}>
        {c.followUps.length ? <ul className="timeline">{[...stored.followUps].reverse().map((f, i) => <li key={i}><span className="muted">{fmt.dt(f.at)}</span> {f.text}</li>)}</ul> : <p className="muted small">—</p>}
        {stored.resolvedAt && <p className="small muted">{t('cs.resolved')}: {fmt.dt(stored.resolvedAt)}</p>}
      </Card>

      <Sheet open={sheet === 'callback'} onClose={() => setSheet(null)} title={t('act.callback')} footer={<button className="btn primary big grow" onClick={async () => { await updateCall(id, { callbackRequired: true, callbackAt: when }, t('hist.callbackAt', { v: fmt.dt(when) })); setSheet(null); toast(t('saved')); }}>{t('save')}</button>}>
        <Chips small value={undefined as number | undefined} onChange={(v) => setWhen(v)} options={[{ v: now() + 15 * MIN, label: '+15 min' }, { v: now() + HOUR, label: '+1 h' }, { v: now() + 3 * HOUR, label: '+3 h' }, { v: atTime(addDays(now(), 1), 8, 30), label: t('w.tomorrow') }]} />
        <Field label={t('f.callbackAt')}><DateTimeInput value={when} onChange={setWhen} /></Field>
      </Sheet>
      <Sheet open={sheet === 'delegate'} onClose={() => setSheet(null)} title={t('act.delegate')} footer={<button className="btn primary big grow" disabled={!val.trim()} onClick={async () => { await updateCall(id, { responsible: val.trim(), status: 'delegated' }, t('hist.delegated', { v: val.trim() })); setSheet(null); toast(t('delegatedTo', { v: val.trim() })); }}>{t('act.delegate')}</button>}>
        <Field label={t('f.responsible')}><PersonInput value={val} onChange={setVal} data={d} /></Field>
        <p className="hint">{t('calls.delegateHint')}</p>
      </Sheet>
      <Sheet open={sheet === 'follow'} onClose={() => setSheet(null)} title={t('act.followUp')} footer={<button className="btn primary big grow" disabled={!val.trim()} onClick={async () => { await updateCall(id, {}, val.trim()); setSheet(null); toast(t('saved')); }}>{t('save')}</button>}>
        <Field label={t('f.text')}><textarea className="input" rows={3} autoFocus value={val} onChange={(e) => setVal(e.target.value)} /></Field>
      </Sheet>
    </Page>
  );
}
