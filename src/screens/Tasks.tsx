import { useMemo, useState } from 'react';
import { Plus, ChevronLeft, ChevronRight, List, Columns3, Grid2x2, CalendarRange, CalendarDays, Sun, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { setTaskStatus, updateTask } from '../data';
import { TASK_CATEGORIES, TASK_STATUSES, type Task, type TaskStatus } from '../db';
import { Page, Empty, SearchBox, Tabs, useSessionState, ExportBar, Badge } from '../ui';
import { TaskRow, TS_TONE } from '../items';
import { addDays, addMonths, atTime, dateKey, effectivePriority, endOfDay, isOpenTask, isOverdue, matches, quadrant, sortByScore, startOfDay, startOfWeek, sameDay, PRIORITY_RANK } from '../utils';

type View = 'today' | 'list' | 'kanban' | 'matrix' | 'week' | 'calendar';
type Preset = 'all' | 'open' | 'urgent' | 'overdue' | 'delegated' | 'today' | 'waiting' | 'done';

export function Tasks({ d, q }: { d: Data; q: URLSearchParams }) {
  const { t, openCapture, s, fmt } = useApp();
  const [view, setView] = useSessionState<View>('tasks.view', 'today');
  const [preset, setPreset] = useSessionState<Preset>('tasks.preset', 'open');
  const [search, setSearch] = useState('');
  const [cat, setCat] = useSessionState<string>('tasks.cat', '');
  const [sort, setSort] = useSessionState<'score' | 'deadline' | 'created'>('tasks.sort', 'score');
  const [showFilters, setShowFilters] = useState(false);

  // deep links from dashboard (#/tasks?f=overdue / ?v=week)
  const qf = q.get('f') as Preset | null, qv = q.get('v') as View | null;
  const effPreset: Preset = qf || preset;
  const effView: View = qv || (qf ? 'list' : view);

  const filtered = useMemo(() => {
    const at = Date.now();
    let l = d.tasks.filter((x) => matches(search, x.code, x.title, x.description, x.assignee, x.requester, x.person, x.notes, x.nextAction, d.vehicles.find((v) => v.id === x.vehicleId)?.reg));
    if (cat) l = l.filter((x) => x.category === cat);
    switch (effPreset) {
      case 'open': l = l.filter(isOpenTask); break;
      case 'urgent': l = l.filter((x) => isOpenTask(x) && PRIORITY_RANK[effectivePriority(x)] <= 1); break;
      case 'overdue': l = l.filter((x) => isOverdue(x, at)); break;
      case 'delegated': l = l.filter((x) => isOpenTask(x) && x.status === 'delegated'); break;
      case 'waiting': l = l.filter((x) => x.status === 'waiting' || x.status === 'blocked'); break;
      case 'today': l = l.filter((x) => isOpenTask(x) && x.deadline && x.deadline <= endOfDay(at)); break;
      case 'done': l = l.filter((x) => x.status === 'done' || x.status === 'cancelled'); break;
    }
    if (sort === 'score') return sortByScore(l);
    if (sort === 'deadline') return [...l].sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
    return [...l].sort((a, b) => b.createdAt - a.createdAt);
  }, [d, search, cat, effPreset, sort]);

  const views: { v: View; icon: typeof List }[] = [
    { v: 'today', icon: Sun }, { v: 'list', icon: List }, { v: 'kanban', icon: Columns3 }, { v: 'matrix', icon: Grid2x2 }, { v: 'week', icon: CalendarRange }, { v: 'calendar', icon: CalendarDays }
  ];
  const setV = (v: View) => { setView(v); if (qv || qf) location.hash = '#/tasks'; };

  return (
    <Page
      title={t('nav.tasks')}
      actions={<button className="btn primary" onClick={() => openCapture({ type: 'task' })}><Plus size={18} /> <span className="hide-s">{t('new')}</span></button>}
    >
      <div className="seg-views">
        {views.map(({ v, icon: I }) => (
          <button key={v} className={'seg' + (effView === v ? ' on' : '')} onClick={() => setV(v)} aria-label={t('tv.' + v)}>
            <I size={16} /> <span>{t('tv.' + v)}</span>
          </button>
        ))}
      </div>

      {effView === 'today' && <TodayView d={d} />}

      {effView !== 'today' && (
        <>
          <div className="row gap-s">
            <div className="grow"><SearchBox value={search} onChange={setSearch} placeholder={t('tasks.search')} /></div>
            <button className={'icon-btn' + (showFilters ? ' on' : '')} onClick={() => setShowFilters(!showFilters)} aria-label={t('filters')}><SlidersHorizontal size={18} /></button>
          </div>
          {(effView === 'list' || showFilters) && (
            <Tabs
              value={effPreset}
              onChange={(v) => { setPreset(v); if (qf) location.hash = '#/tasks'; }}
              tabs={(['open', 'today', 'urgent', 'overdue', 'delegated', 'waiting', 'done', 'all'] as Preset[]).map((v) => ({ v, label: t('tp.' + v) }))}
            />
          )}
          {showFilters && (
            <div className="row gap-s wrap filters">
              <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">{t('allCategories')}</option>
                {TASK_CATEGORIES.map((c) => <option key={c} value={c}>{t('tc.' + c)}</option>)}
              </select>
              <select className="input" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="score">{t('sort.score')}</option>
                <option value="deadline">{t('sort.deadline')}</option>
                <option value="created">{t('sort.created')}</option>
              </select>
              <ExportBar make={() => ({ title: t('nav.tasks'), subtitle: fmt.dateLong(Date.now()) + (s.name ? ' · ' + s.name : ''), sections: [{ heading: t('nav.tasks'), columns: [t('f.code'), t('f.title'), t('f.priority'), t('f.status'), t('f.deadline'), t('f.assignee'), t('f.category')], rows: filtered.map((x) => [x.code, x.title, t('pr.' + effectivePriority(x)), t('ts.' + x.status), fmt.dt(x.deadline), x.assignee || '', t('tc.' + x.category)]) }] })} />
            </div>
          )}

          {effView === 'list' && (filtered.length ? <div className="list card">{filtered.map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div> : <Empty text={t('tasks.empty')} />)}
          {effView === 'kanban' && <Kanban d={d} list={filtered} />}
          {effView === 'matrix' && <Matrix d={d} list={filtered.filter(isOpenTask)} />}
          {effView === 'week' && <Week d={d} list={filtered} />}
          {effView === 'calendar' && <Calendar d={d} list={filtered} />}
        </>
      )}
    </Page>
  );
}

function TodayView({ d }: { d: Data }) {
  const { t } = useApp();
  const at = Date.now();
  const open = d.tasks.filter(isOpenTask);
  const overdue = sortByScore(open.filter((x) => isOverdue(x, at)));
  const today = sortByScore(open.filter((x) => x.deadline && x.deadline >= at && x.deadline <= endOfDay(at)));
  const doing = sortByScore(open.filter((x) => x.status === 'doing' && !overdue.includes(x) && !today.includes(x)));
  const inbox = sortByScore(open.filter((x) => x.status === 'new' && !x.deadline));
  const done = d.tasks.filter((x) => x.status === 'done' && x.completedAt && sameDay(x.completedAt, at));
  const sec = (title: string, l: Task[], tone?: string) =>
    l.length > 0 && (
      <section className="card">
        <div className="card-head"><span className="card-title">{title}</span><Badge tone={tone}>{l.length}</Badge></div>
        <div className="list">{l.map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div>
      </section>
    );
  const nothing = !overdue.length && !today.length && !doing.length && !inbox.length;
  return (
    <>
      {sec(t('tp.overdue'), overdue, 'red')}
      {sec(t('tasks.dueToday'), today, 'orange')}
      {sec(t('ts.doing'), doing, 'blue')}
      {sec(t('tasks.inbox'), inbox, 'violet')}
      {nothing && <Empty text={t('tasks.todayEmpty')} />}
      {sec(t('tasks.doneToday'), done, 'green')}
    </>
  );
}

function StatusSelect({ x }: { x: Task }) {
  const { t, toast } = useApp();
  return (
    <select
      className={'mini-select ' + TS_TONE[x.status]}
      value={x.status}
      aria-label={t('f.status')}
      onChange={async (e) => {
        const old = x.status;
        const st = e.target.value as TaskStatus;
        await setTaskStatus(x.id, st, t('hist.status', { v: t('ts.' + st) }));
        toast(t('movedTo', { v: t('ts.' + st) }), { undo: () => setTaskStatus(x.id, old, t('hist.undo')).then(() => undefined) });
      }}
    >
      {TASK_STATUSES.map((st) => <option key={st} value={st}>{t('ts.' + st)}</option>)}
    </select>
  );
}

function Kanban({ d, list }: { d: Data; list: Task[] }) {
  const { t } = useApp();
  const cols: TaskStatus[] = ['new', 'todo', 'doing', 'waiting', 'delegated', 'blocked', 'done'];
  const weekAgo = Date.now() - 7 * 86400000;
  return (
    <div className="kanban">
      {cols.map((c) => {
        const l = list.filter((x) => x.status === c && (c !== 'done' || (x.completedAt ?? 0) > weekAgo));
        return (
          <div className="kcol" key={c}>
            <div className="kcol-head"><Badge tone={TS_TONE[c]}>{t('ts.' + c)}</Badge><span className="muted">{l.length}</span></div>
            {l.map((x) => (
              <div className="kcard" key={x.id}>
                <TaskRow x={x} d={d} compact />
                <StatusSelect x={x} />
              </div>
            ))}
            {!l.length && <div className="kempty">—</div>}
          </div>
        );
      })}
    </div>
  );
}

function Matrix({ d, list }: { d: Data; list: Task[] }) {
  const { t } = useApp();
  const qs: { k: ReturnType<typeof quadrant>; tone: string }[] = [
    { k: 'do', tone: 'red' }, { k: 'plan', tone: 'blue' }, { k: 'delegate', tone: 'yellow' }, { k: 'drop', tone: 'gray' }
  ];
  return (
    <>
      <p className="hint">{t('matrix.hint')}</p>
      <div className="matrix">
        {qs.map(({ k, tone }) => {
          const l = list.filter((x) => quadrant(x) === k);
          return (
            <section className={'card quad ' + tone} key={k}>
              <div className="card-head"><span className="card-title">{t('mx.' + k)}</span><Badge tone={tone}>{l.length}</Badge></div>
              <p className="small muted">{t('mx.' + k + '.hint')}</p>
              <div className="list">{l.map((x) => <TaskRow key={x.id} x={x} d={d} compact />)}</div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Week({ d, list }: { d: Data; list: Task[] }) {
  const { t, fmt, s } = useApp();
  const [ref, setRef] = useState(Date.now());
  const start = startOfWeek(ref, s.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const unscheduled = sortByScore(list.filter((x) => isOpenTask(x) && !x.deadline));
  return (
    <>
      <div className="row gap-s center">
        <button className="icon-btn" onClick={() => setRef(addDays(ref, -7))} aria-label={t('prev')}><ChevronLeft className="flip" size={20} /></button>
        <b className="grow tc">{fmt.date(start)} → {fmt.date(addDays(start, 6))}</b>
        <button className="btn small" onClick={() => setRef(Date.now())}>{t('rel.today')}</button>
        <button className="icon-btn" onClick={() => setRef(addDays(ref, 7))} aria-label={t('next')}><ChevronRight className="flip" size={20} /></button>
      </div>
      <div className="week">
        {days.map((day) => {
          const l = sortByScore(list.filter((x) => x.deadline && sameDay(x.deadline, day)));
          const isToday = sameDay(day, Date.now());
          return (
            <section className={'card wday' + (isToday ? ' today' : '')} key={day}>
              <div className="card-head"><span className="card-title">{fmt.weekday(day)} {new Date(day).getDate()}</span><Badge>{l.length}</Badge></div>
              <div className="list">{l.map((x) => <TaskRow key={x.id} x={x} d={d} compact />)}</div>
            </section>
          );
        })}
      </div>
      {unscheduled.length > 0 && (
        <section className="card">
          <div className="card-head"><span className="card-title">{t('week.unscheduled')}</span><Badge>{unscheduled.length}</Badge></div>
          <div className="list">
            {unscheduled.map((x) => (
              <div className="kcard" key={x.id}>
                <TaskRow x={x} d={d} compact />
                <select className="mini-select" value="" aria-label={t('week.planOn')} onChange={(e) => { const day = Number(e.target.value); if (day) void updateTask(x.id, { deadline: atTime(day, 16, 0) }, t('hist.planned', { v: fmt.date(day) })); }}>
                  <option value="">{t('week.planOn')}</option>
                  {days.map((day) => <option key={day} value={day}>{fmt.weekday(day)} {fmt.date(day)}</option>)}
                </select>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Calendar({ d, list }: { d: Data; list: Task[] }) {
  const { t, fmt, s } = useApp();
  const [month, setMonth] = useState(() => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), 1).getTime(); });
  const [sel, setSel] = useState(startOfDay());
  const first = startOfWeek(month, s.weekStart);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const byDay = useMemo(() => {
    const m = new Map<string, { tasks: Task[]; calls: number }>();
    for (const x of list) if (x.deadline) { const k = dateKey(x.deadline); m.set(k, { tasks: [...(m.get(k)?.tasks || []), x], calls: m.get(k)?.calls || 0 }); }
    for (const c of d.calls) if (c.callbackRequired && c.status !== 'resolved' && c.callbackAt) { const k = dateKey(c.callbackAt); m.set(k, { tasks: m.get(k)?.tasks || [], calls: (m.get(k)?.calls || 0) + 1 }); }
    return m;
  }, [list, d.calls]);
  const selItems = byDay.get(dateKey(sel));
  const curMonth = new Date(month).getMonth();
  return (
    <>
      <div className="row gap-s center">
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label={t('prev')}><ChevronLeft className="flip" size={20} /></button>
        <b className="grow tc cap">{fmt.month(month)}</b>
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label={t('next')}><ChevronRight className="flip" size={20} /></button>
      </div>
      <div className="cal card">
        {cells.slice(0, 7).map((c) => <div key={'h' + c} className="cal-h">{fmt.weekday(c)}</div>)}
        {cells.map((c) => {
          const it = byDay.get(dateKey(c));
          const n = it?.tasks.filter(isOpenTask).length || 0;
          const late = it?.tasks.some((x) => isOverdue(x));
          return (
            <button key={c} className={'cal-d' + (new Date(c).getMonth() !== curMonth ? ' out' : '') + (sameDay(c, Date.now()) ? ' today' : '') + (sameDay(c, sel) ? ' sel' : '')} onClick={() => setSel(c)}>
              <span>{new Date(c).getDate()}</span>
              <span className="cal-dots">
                {n > 0 && <i className={late ? 'dot red' : 'dot blue'} />}
                {(it?.calls || 0) > 0 && <i className="dot orange" />}
              </span>
            </button>
          );
        })}
      </div>
      <section className="card">
        <div className="card-head"><span className="card-title cap">{fmt.dateLong(sel)}</span></div>
        {selItems?.tasks.length ? <div className="list">{sortByScore(selItems.tasks).map((x) => <TaskRow key={x.id} x={x} d={d} />)}</div> : <Empty text={t('cal.empty')} />}
        {(selItems?.calls || 0) > 0 && <p className="small c-orange">{t('cal.callbacks', { n: selItems!.calls })}</p>}
      </section>
    </>
  );
}
