import { useEffect, useRef, useState } from 'react';
import { Play, Check, Pause, Users, Ban, XCircle, Copy, Trash2, PhoneCall, ShieldAlert, Link2, X, History } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { createTask, removeWithUndo, setTaskStatus, updateTask } from '../data';
import { db, PRIORITIES, TASK_CATEGORIES, TASK_STATUSES, type Task, type TaskStatus } from '../db';
import { Page, Field, Chips, Toggle, DateTimeInput, PersonInput, Combo, vehicleOpts, Badge, Card, Empty, Sheet } from '../ui';
import { PR_TONE, TS_TONE } from '../items';
import { effectivePriority, isOpenTask, isOverdue, suggestedPriority, taskScore, quadrant, now, addDays, atTime } from '../utils';

/** Field changes are saved automatically (debounced). Status changes are logged in the history. */
export function TaskDetail({ d, id }: { d: Data; id: string }) {
  const { t, fmt, nav, toast, confirm, back } = useApp();
  const stored = d.tasks.find((x) => x.id === id);
  const [draft, setDraft] = useState<Task | undefined>(stored);
  const [delegating, setDelegating] = useState(false);
  const timer = useRef<number>();
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setDraft(stored);
  }, [stored]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!stored || !draft) return <Page title={t('nav.tasks')} back><Empty text={t('notFound')} /></Page>;

  const set = (p: Partial<Task>) => {
    const n = { ...draft, ...p };
    setDraft(n);
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const cur = await db.tasks.get(id);
      if (cur) await db.tasks.put({ ...cur, ...p, ...pick(n, cur), updatedAt: now() });
      dirty.current = false;
    }, 500);
  };
  // keep fields edited in the form, but never overwrite status/history changed elsewhere
  const pick = (n: Task, cur: Task) => { const { status: _s, history: _h, completedAt: _c, ...rest } = n; void _s; void _h; void _c; return { ...rest, status: cur.status, history: cur.history, completedAt: cur.completedAt }; };

  const status = async (st: TaskStatus) => {
    const old = stored.status;
    const next = await setTaskStatus(id, st, t('hist.status', { v: t('ts.' + st) }));
    toast(t('movedTo', { v: t('ts.' + st) }), { undo: async () => { await setTaskStatus(id, old, t('hist.undo')); } });
    if (next) toast(t('recurringCreated', { v: fmt.dt(next.deadline) }));
  };

  const score = taskScore(draft);
  const sugg = suggestedPriority(draft);
  const eff = effectivePriority(draft);
  const deps = draft.dependsOn.map((x) => d.tasks.find((y) => y.id === x)).filter(Boolean) as Task[];
  const blocking = deps.filter(isOpenTask);
  const dependents = d.tasks.filter((x) => x.dependsOn.includes(id));
  const call = draft.sourceCallId ? d.calls.find((c) => c.id === draft.sourceCallId) : undefined;
  const lvl = (n: number) => [1, 2, 3, 4, 5].map((v) => ({ v, label: String(v), tone: v >= 4 ? (v === 5 ? 'red' : 'orange') : '' }));

  return (
    <Page
      title={draft.code}
      back
      sub={<span className="row gap-s wrap"><Badge tone={TS_TONE[stored.status]}>{t('ts.' + stored.status)}</Badge><Badge tone={PR_TONE[eff]}>{t('pr.' + eff)} · {score}</Badge>{isOverdue(stored) && <Badge tone="red">{t('tp.overdue')}</Badge>}<span className="muted small">{t('autosave')}</span></span>}
    >
      <div className="actions-bar">
        {stored.status !== 'doing' && isOpenTask(stored) && <button className="btn" onClick={() => status('doing')}><Play size={16} /> {t('act.start')}</button>}
        {isOpenTask(stored) && <button className="btn primary" onClick={() => status('done')} disabled={blocking.length > 0} title={blocking.length ? t('blockedByDeps') : ''}><Check size={16} /> {t('act.done')}</button>}
        {!isOpenTask(stored) && <button className="btn" onClick={() => status('todo')}>{t('act.reopen')}</button>}
        {isOpenTask(stored) && stored.status !== 'waiting' && <button className="btn" onClick={() => status('waiting')}><Pause size={16} /> {t('ts.waiting')}</button>}
        {isOpenTask(stored) && <button className="btn" onClick={() => setDelegating(true)}><Users size={16} /> {t('act.delegate')}</button>}
        {isOpenTask(stored) && stored.status !== 'blocked' && <button className="btn" onClick={() => status('blocked')}><Ban size={16} /> {t('ts.blocked')}</button>}
        {isOpenTask(stored) && <button className="btn" onClick={() => status('cancelled')}><XCircle size={16} /> {t('act.cancel')}</button>}
        <button className="btn" onClick={async () => { const c = await createTask({ ...draft, id: undefined as unknown as string, code: undefined as unknown as string, status: 'todo', completedAt: undefined, history: [], createdAt: now(), demo: undefined }, t('hist.duplicated', { v: draft.code })); nav('task/' + c.id); }}><Copy size={16} /> {t('act.duplicate')}</button>
        <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('confirmDelete', { v: draft.title }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('tasks', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>
      {blocking.length > 0 && <div className="banner orange static"><Link2 size={18} /> {t('blockedByDeps')}: {blocking.map((x) => x.code).join(', ')}</div>}

      <Card>
        <Field label={t('f.title')}><input className="input big" value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label={t('f.description')}><textarea className="input" rows={3} value={draft.description || ''} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label={t('f.nextAction')}><input className="input" value={draft.nextAction || ''} onChange={(e) => set({ nextAction: e.target.value })} placeholder={t('ph.nextAction')} /></Field>
      </Card>

      <Card title={t('sec.priority')} icon={<ShieldAlert size={18} />}>
        <div className="grid2">
          <Field label={t('f.urgency') + ' (1-5)'}><Chips small value={draft.urgency} onChange={(v) => set({ urgency: v })} options={lvl(draft.urgency)} /></Field>
          <Field label={t('f.impact') + ' (1-5)'}><Chips small value={draft.impact} onChange={(v) => set({ impact: v })} options={lvl(draft.impact)} /></Field>
        </div>
        <Toggle checked={draft.safety} onChange={(v) => set({ safety: v })} label={t('f.safety')} />
        <div className="score-box">
          <div><span className="muted small">{t('score')}</span><b className="score-n">{score}</b>/100</div>
          <div><span className="muted small">{t('suggested')}</span><Badge tone={PR_TONE[sugg]}>{t('pr.' + sugg)}</Badge></div>
          <div><span className="muted small">{t('mx.title')}</span><b>{t('mx.' + quadrant(draft))}</b></div>
        </div>
        <Field label={t('f.priorityOverride')} hint={t('hint.override')}>
          <Chips small value={draft.priorityOverride ?? 'auto'} onChange={(v) => set({ priorityOverride: v === 'auto' ? undefined : v })} options={[{ v: 'auto' as const, label: t('auto') }, ...PRIORITIES.map((p) => ({ v: p, label: t('pr.' + p), tone: PR_TONE[p] }))]} />
        </Field>
      </Card>

      <Card title={t('sec.planning')}>
        <div className="grid2">
          <Field label={t('f.status')}>
            <select className="input" value={stored.status} onChange={(e) => status(e.target.value as TaskStatus)}>
              {TASK_STATUSES.map((s) => <option key={s} value={s}>{t('ts.' + s)}</option>)}
            </select>
          </Field>
          <Field label={t('f.category')}>
            <select className="input" value={draft.category} onChange={(e) => set({ category: e.target.value })}>
              {TASK_CATEGORIES.map((c) => <option key={c} value={c}>{t('tc.' + c)}</option>)}
            </select>
          </Field>
          <Field label={t('f.deadline')}><DateTimeInput value={draft.deadline} onChange={(v) => set({ deadline: v })} /></Field>
          <Field label={t('f.followUpAt')}><DateTimeInput value={draft.followUpAt} onChange={(v) => set({ followUpAt: v })} /></Field>
          <Field label={t('f.estMinutes')}><input className="input" type="number" inputMode="numeric" min={0} step={5} value={draft.estMinutes ?? ''} onChange={(e) => set({ estMinutes: e.target.value ? Number(e.target.value) : undefined })} /></Field>
          <Field label={t('f.recurrence')}>
            <select className="input" value={draft.recurrence} onChange={(e) => set({ recurrence: e.target.value as Task['recurrence'] })}>
              {(['none', 'daily', 'weekly', 'monthly'] as const).map((r) => <option key={r} value={r}>{t('rec.' + r)}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title={t('sec.people')}>
        <div className="grid2">
          <Field label={t('f.requester')}><PersonInput value={draft.requester} onChange={(v) => set({ requester: v })} data={d} /></Field>
          <Field label={t('raci.r')}><PersonInput value={draft.assignee} onChange={(v) => set({ assignee: v })} data={d} /></Field>
          <Field label={t('raci.a')}><PersonInput value={draft.approver} onChange={(v) => set({ approver: v })} data={d} /></Field>
          <Field label={t('raci.i')}><PersonInput value={draft.informed} onChange={(v) => set({ informed: v })} data={d} /></Field>
          <Field label={t('f.person')}><PersonInput value={draft.person} onChange={(v) => set({ person: v })} data={d} /></Field>
          <Field label={t('f.vehicle')}><Combo value={draft.vehicleId} onChange={(v) => set({ vehicleId: v })} options={vehicleOpts(d)} /></Field>
          <Field label={t('f.document')} full><input className="input" value={draft.document || ''} onChange={(e) => set({ document: e.target.value })} placeholder={t('ph.document')} /></Field>
        </div>
      </Card>

      <Card title={t('sec.deps')} icon={<Link2 size={18} />}>
        <p className="small muted">{t('hint.deps')}</p>
        <div className="key-chips">
          {deps.map((x) => (
            <span key={x.id} className={'chip ' + (isOpenTask(x) ? 'orange' : 'green')}>
              <button className="link-btn" onClick={() => nav('task/' + x.id)}>{x.code} {x.title}</button>
              <button aria-label={t('remove')} onClick={() => set({ dependsOn: draft.dependsOn.filter((y) => y !== x.id) })}><X size={12} /></button>
            </span>
          ))}
        </div>
        <Combo value={undefined} onChange={(v) => v && !draft.dependsOn.includes(v) && set({ dependsOn: [...draft.dependsOn, v] })} options={d.tasks.filter((x) => x.id !== id && !draft.dependsOn.includes(x.id) && isOpenTask(x) && !x.dependsOn.includes(id)).map((x) => ({ id: x.id, label: x.code + ' ' + x.title, sub: t('ts.' + x.status) }))} placeholder={t('addDependency')} />
        {dependents.length > 0 && <p className="small muted">{t('dependents')}: {dependents.map((x) => x.code).join(', ')}</p>}
      </Card>

      <Card title={t('f.notes')}>
        <textarea className="input" rows={3} value={draft.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
        {call && <button className="btn small" onClick={() => nav('call/' + call.id)}><PhoneCall size={14} /> {t('fromCall')} {call.code} — {call.callerName}</button>}
        {draft.sourceIncidentId && <button className="btn small" onClick={() => nav('incident/' + draft.sourceIncidentId)}><ShieldAlert size={14} /> {t('fromIncident')}</button>}
      </Card>

      <Card title={t('sec.history')} icon={<History size={18} />}>
        <div className="small muted">{t('f.createdAt')}: {fmt.dt(stored.createdAt)}{stored.completedAt && <> · {t('f.completedAt')}: {fmt.dt(stored.completedAt)}</>}</div>
        <ul className="timeline">
          {[...stored.history].reverse().map((h, i) => <li key={i}><span className="muted">{fmt.dt(h.at)}</span> {h.text}</li>)}
        </ul>
      </Card>

      <DelegateSheet open={delegating} onClose={() => setDelegating(false)} task={stored} d={d} />
    </Page>
  );
}

export function DelegateSheet({ open, onClose, task, d }: { open: boolean; onClose: () => void; task: Task; d: Data }) {
  const { t, toast } = useApp();
  const [r, setR] = useState(task.assignee || '');
  const [a, setA] = useState(task.approver || '');
  const [i, setI] = useState(task.informed || '');
  const [deadline, setDeadline] = useState(task.deadline);
  const [follow, setFollow] = useState<number | undefined>(task.followUpAt || atTime(addDays(now(), 1), 9));
  useEffect(() => { if (open) { setR(task.assignee || ''); setA(task.approver || ''); setI(task.informed || ''); setDeadline(task.deadline); setFollow(task.followUpAt || atTime(addDays(now(), 1), 9)); } }, [open, task]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('act.delegate') + ' — ' + task.code}
      footer={<button className="btn primary big grow" disabled={!r.trim()} onClick={async () => {
        await updateTask(task.id, { assignee: r.trim(), approver: a || undefined, informed: i || undefined, deadline, followUpAt: follow, status: 'delegated' }, t('hist.delegated', { v: r.trim() }));
        onClose(); toast(t('delegatedTo', { v: r.trim() }));
      }}>{t('act.delegate')}</button>}
    >
      <p className="hint">{t('raci.hint')}</p>
      <Field label={t('raci.r') + ' *'}><PersonInput value={r} onChange={setR} data={d} /></Field>
      <Field label={t('raci.a')}><PersonInput value={a} onChange={setA} data={d} /></Field>
      <Field label={t('raci.i')}><PersonInput value={i} onChange={setI} data={d} /></Field>
      <div className="grid2">
        <Field label={t('f.deadline')}><DateTimeInput value={deadline} onChange={setDeadline} /></Field>
        <Field label={t('f.followUpAt')}><DateTimeInput value={follow} onChange={setFollow} /></Field>
      </div>
    </Sheet>
  );
}
