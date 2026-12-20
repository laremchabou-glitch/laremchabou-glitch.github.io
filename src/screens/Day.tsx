import { useEffect, useState } from 'react';
import { Sun, Moon, Activity, Check, Wand2, CalendarArrowUp, FileText, KeyRound, PhoneCall, ListTodo, AlertTriangle, Car, CalendarDays, Target, Gavel, CalendarCheck } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { addNote, emptyDay, patchDay, updateTask } from '../data';
import { getMeta, setMeta } from '../db';
import { dayMetrics } from '../metrics';
import { Page, Card, Field, Badge, ExportBar } from '../ui';
import { TaskRow } from '../items';
import { buildReport } from '../reports';
import { exportPDF } from '../export';
import { addDays, atTime, dateKey, isOpenTask, sortByScore, startOfWeek, now, endOfDay } from '../utils';

export function Day({ d }: { d: Data }) {
  const { t, fmt, nav, s, openCapture, toast } = useApp();
  const today = dateKey();
  const tomorrow = dateKey(addDays(now(), 1));
  const m = dayMetrics(d, s);
  const plan = m.plan || emptyDay(today);
  const tPlan = d.dayPlans.find((p) => p.date === tomorrow) || emptyDay(tomorrow);
  const [top3, setTop3] = useState(plan.top3);
  const [tTop3, setTTop3] = useState(tPlan.top3);
  const [notes, setNotes] = useState(plan.endNotes || '');
  const [decision, setDecision] = useState('');
  const [weekly, setWeekly] = useState<number>();
  useEffect(() => { setTop3(plan.top3); setNotes(plan.endNotes || ''); }, [plan.date]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void getMeta<number | undefined>('weeklyReviewAt', undefined).then(setWeekly); }, []);

  const toggle = (field: 'startChecks' | 'endChecks', k: string) => {
    const cur = plan[field];
    void patchDay(today, { [field]: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] });
  };
  const saveTop3 = (v: string[], date = today) => void patchDay(date, { top3: v });
  const suggest = (date: string) => {
    const best = sortByScore(d.tasks.filter((x) => isOpenTask(x) && x.status !== 'delegated')).slice(0, 3).map((x) => x.title);
    const v = [best[0] || '', best[1] || '', best[2] || ''];
    if (date === today) setTop3(v); else setTTop3(v);
    saveTop3(v, date);
  };
  const unfinished = sortByScore([...new Map([...m.overdue, ...m.dueToday].map((x) => [x.id, x])).values()]);
  const decisionsToday = d.notes.filter((n) => n.kind === 'decision' && dateKey(n.at) === today);
  const vehAvail = d.vehicles.filter((v) => v.status === 'available').length;

  const startSteps = [
    { k: 'pending', icon: ListTodo, label: t('day.s.pending'), info: t('day.i.pending', { n: m.open.length, o: m.overdue.length }), link: 'tasks' },
    { k: 'urgent', icon: AlertTriangle, label: t('day.s.urgent'), info: t('day.i.urgent', { n: m.urgent.length, i: m.incidents.length }), link: 'emergency' },
    { k: 'keys', icon: KeyRound, label: t('day.s.keys'), info: t('day.i.keys', { n: m.keysWithMe.length, o: m.keysOut.length }), link: 'keys' },
    { k: 'vehicles', icon: Car, label: t('day.s.vehicles'), info: t('day.i.vehicles', { n: vehAvail, t: d.vehicles.length, a: m.vehicles.length }), link: 'vehicles' },
    { k: 'appointments', icon: CalendarDays, label: t('day.s.appointments'), info: t('day.i.appointments', { n: m.appointments.length, c: m.callbacks.length }), link: 'tasks?v=calendar' }
  ];
  const endSteps = [
    { k: 'done', icon: Check, label: t('day.e.done'), info: t('day.i.done', { n: m.doneToday.length }), link: 'tasks' },
    { k: 'open', icon: ListTodo, label: t('day.e.open'), info: t('day.i.open', { n: unfinished.length }), link: 'tasks?f=today' },
    { k: 'keys', icon: KeyRound, label: t('day.e.keys'), info: t('day.i.keys', { n: m.keysWithMe.length, o: m.keysOut.length }), link: 'keys' },
    { k: 'callbacks', icon: PhoneCall, label: t('day.e.callbacks'), info: t('day.i.callbacks', { n: m.callbacks.length }), link: 'calls' }
  ];
  const doneCount = startSteps.filter((x) => plan.startChecks.includes(x.k)).length;
  const endCount = endSteps.filter((x) => plan.endChecks.includes(x.k)).length;
  const dayReport = () => buildReport('activity', d, { from: now(), to: now() }, t, fmt, s.name);

  return (
    <Page title={t('nav.day')} sub={<span className="cap">{fmt.dateLong(now())}</span>}>
      <Card title={t('day.start')} icon={<Sun size={18} />} right={plan.startDoneAt ? <Badge tone="green">✓ {fmt.time(plan.startDoneAt)}</Badge> : <Badge>{doneCount}/{startSteps.length}</Badge>}>
        <div className="steps">
          {startSteps.map(({ k, icon: I, label, info, link }) => (
            <div className="step" key={k}>
              <button className={'check' + (plan.startChecks.includes(k) ? ' on' : '')} onClick={() => toggle('startChecks', k)} aria-label={label}><Check size={16} /></button>
              <button className="item-main" onClick={() => nav(link)}>
                <span className="item-title"><I size={14} /> {label}</span>
                <span className="item-meta">{info}</span>
              </button>
            </div>
          ))}
        </div>
        <div className="card-sub"><Target size={16} /> <b>{t('day.top3')}</b> <button className="btn small ghost" onClick={() => suggest(today)}><Wand2 size={14} /> {t('day.suggest')}</button></div>
        {top3.map((v, i) => (
          <div className="row gap-s" key={i}>
            <span className="num">{i + 1}</span>
            <input className="input grow" value={v} onChange={(e) => { const n = [...top3]; n[i] = e.target.value; setTop3(n); }} onBlur={() => saveTop3(top3)} placeholder={t('day.top3ph')} />
          </div>
        ))}
        {!plan.startDoneAt ? (
          <button className="btn primary big" onClick={async () => { await patchDay(today, { top3, startDoneAt: now(), startChecks: startSteps.map((x) => x.k) }); toast(t('day.started')); }}>{t('day.finishStart')}</button>
        ) : <p className="small muted">{t('day.startedAt', { v: fmt.time(plan.startDoneAt) })}</p>}
      </Card>

      <Card title={t('day.during')} icon={<Activity size={18} />}>
        <div className="quick-grid">
          <button className="btn" onClick={() => openCapture({ type: 'call' })}><PhoneCall size={16} /> {t('qc.call')}</button>
          <button className="btn" onClick={() => openCapture({ type: 'task' })}><ListTodo size={16} /> {t('qc.task')}</button>
          <button className="btn" onClick={() => openCapture({ type: 'incident' })}><AlertTriangle size={16} /> {t('qc.incident')}</button>
          <button className="btn" onClick={() => openCapture({ type: 'key' })}><KeyRound size={16} /> {t('qc.key')}</button>
        </div>
        <div className="card-sub"><Gavel size={16} /> <b>{t('rep.decisions')}</b> <Badge>{decisionsToday.length}</Badge></div>
        <form className="row gap-s" onSubmit={async (e) => { e.preventDefault(); if (!decision.trim()) return; await addNote({ text: decision.trim(), kind: 'decision' }); setDecision(''); toast(t('saved')); }}>
          <input className="input grow" value={decision} onChange={(e) => setDecision(e.target.value)} placeholder={t('day.decisionPh')} />
          <button className="btn" disabled={!decision.trim()}>{t('add')}</button>
        </form>
        {decisionsToday.length > 0 && <ul className="timeline">{decisionsToday.map((n) => <li key={n.id}><span className="muted">{fmt.time(n.at)}</span> {n.text}</li>)}</ul>}
        {m.delegated.length > 0 && <p className="small"><button className="link-btn" onClick={() => nav('tasks?f=delegated')}>{t('day.delegatedFollow', { n: m.delegated.length })}</button></p>}
      </Card>

      <Card title={t('day.end')} icon={<Moon size={18} />} right={plan.endDoneAt ? <Badge tone="green">✓ {fmt.time(plan.endDoneAt)}</Badge> : <Badge>{endCount}/{endSteps.length}</Badge>}>
        <div className="steps">
          {endSteps.map(({ k, icon: I, label, info, link }) => (
            <div className="step" key={k}>
              <button className={'check' + (plan.endChecks.includes(k) ? ' on' : '')} onClick={() => toggle('endChecks', k)} aria-label={label}><Check size={16} /></button>
              <button className="item-main" onClick={() => nav(link)}>
                <span className="item-title"><I size={14} /> {label}</span>
                <span className="item-meta">{info}</span>
              </button>
            </div>
          ))}
        </div>
        {unfinished.length > 0 && (
          <>
            <div className="card-sub"><b>{t('day.e.open')}</b>
              <button className="btn small ghost" onClick={async () => { for (const x of unfinished) await updateTask(x.id, { deadline: atTime(addDays(now(), 1), 9) }, t('hist.postponed')); toast(t('day.postponed', { n: unfinished.length })); }}><CalendarArrowUp size={14} /> {t('day.postponeAll')}</button>
            </div>
            <div className="list">{unfinished.slice(0, 8).map((x) => <TaskRow key={x.id} x={x} d={d} compact />)}</div>
          </>
        )}
        <div className="card-sub"><Target size={16} /> <b>{t('day.tomorrowTop3')}</b> <button className="btn small ghost" onClick={() => suggest(tomorrow)}><Wand2 size={14} /> {t('day.suggest')}</button></div>
        {tTop3.map((v, i) => (
          <div className="row gap-s" key={i}>
            <span className="num">{i + 1}</span>
            <input className="input grow" value={v} onChange={(e) => { const n = [...tTop3]; n[i] = e.target.value; setTTop3(n); }} onBlur={() => saveTop3(tTop3, tomorrow)} placeholder={t('day.top3ph')} />
          </div>
        ))}
        <Field label={t('day.endNotes')}><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => patchDay(today, { endNotes: notes })} placeholder={t('day.endNotesPh')} /></Field>
        <button
          className="btn primary big"
          onClick={async () => {
            await patchDay(today, { endNotes: notes, endDoneAt: now(), endChecks: endSteps.map((x) => x.k) });
            await patchDay(tomorrow, { top3: tTop3 });
            try { await exportPDF(dayReport(), `${t('app.name')} — ${s.name}`); } catch (e) { console.error(e); toast(t('exportFailed')); }
            toast(t('day.closed'));
          }}
        >
          <FileText size={18} /> {t('day.oneClick')}
        </button>
        <p className="small muted">{t('day.oneClickHint')}</p>
        <ExportBar make={dayReport} />
      </Card>

      <Card title={t('day.weekly')} icon={<CalendarCheck size={18} />} right={weekly ? <span className="small muted">{t('day.lastWeekly', { v: fmt.date(weekly) })}</span> : undefined}>
        <p className="small muted">{t('day.weeklyHint')}</p>
        <ExportBar make={() => buildReport('activity', d, { from: startOfWeek(now(), s.weekStart), to: endOfDay() }, t, fmt, s.name)} />
        <button className="btn" onClick={async () => { await setMeta('weeklyReviewAt', now()); setWeekly(now()); toast(t('saved')); }}><Check size={16} /> {t('day.weeklyDone')}</button>
      </Card>
    </Page>
  );
}
