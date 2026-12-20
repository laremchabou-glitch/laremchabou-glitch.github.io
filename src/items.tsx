import { Phone, PhoneCall, KeyRound, Car, ShieldAlert, Clock, User, Link2, Check, Repeat } from 'lucide-react';
import type { Call, Incident, KeyItem, Task } from './db';
import type { Data } from './data';
import { setTaskStatus } from './data';
import { useApp } from './store';
import { Badge } from './ui';
import { callOverdue, effectivePriority, isOpenTask, isOverdue, keyOverdue, taskScore, telHref } from './utils';

export const PR_TONE = { critical: 'red', high: 'orange', medium: 'blue', low: 'gray' } as const;
export const SEV_TONE = { critical: 'red', high: 'orange', medium: 'yellow', low: 'gray' } as const;
export const UR_TONE = { critical: 'red', high: 'orange', normal: 'blue', low: 'gray' } as const;
export const TS_TONE: Record<string, string> = { new: 'violet', todo: 'gray', doing: 'blue', waiting: 'yellow', delegated: 'teal', blocked: 'red', done: 'green', cancelled: 'gray' };
export const KS_TONE: Record<string, string> = { with_me: 'blue', office: 'green', driver: 'yellow', manager: 'teal', awaiting_return: 'orange', lost: 'red', archived: 'gray' };

export function TaskRow({ x, d, compact }: { x: Task; d: Data; compact?: boolean }) {
  const { t, fmt, nav, toast } = useApp();
  const p = effectivePriority(x);
  const late = isOverdue(x);
  const veh = x.vehicleId && d.vehicles.find((v) => v.id === x.vehicleId);
  const blockedBy = x.dependsOn.filter((id) => { const dep = d.tasks.find((y) => y.id === id); return dep && isOpenTask(dep); }).length;
  const open = isOpenTask(x);
  return (
    <div className={'item' + (open ? '' : ' faded')}>
      <button
        className={'check' + (x.status === 'done' ? ' on' : '')}
        aria-label={t('markDone')}
        onClick={async () => {
          if (!open) { await setTaskStatus(x.id, 'todo', t('hist.reopened')); return; }
          const next = await setTaskStatus(x.id, 'done', t('hist.status', { v: t('ts.done') }));
          toast(t('taskDone'), { undo: async () => { await setTaskStatus(x.id, x.status, t('hist.undo')); } });
          if (next) toast(t('recurringCreated', { v: fmt.dt(next.deadline) }));
        }}
      >
        <Check size={16} />
      </button>
      <button className="item-main" onClick={() => nav('task/' + x.id)}>
        <span className="item-title">
          {x.safety && <ShieldAlert size={14} className="c-red" />} {x.title}
        </span>
        <span className="item-meta">
          <Badge tone={PR_TONE[p]}>{t('pr.' + p)} · {taskScore(x)}</Badge>
          {!compact && <Badge tone={TS_TONE[x.status]}>{t('ts.' + x.status)}</Badge>}
          {x.deadline && <span className={late ? 'c-red b' : ''}><Clock size={12} /> {fmt.dt(x.deadline)}</span>}
          {x.assignee && <span><User size={12} /> {x.assignee}</span>}
          {veh && <span><Car size={12} /> {veh.reg}</span>}
          {blockedBy > 0 && <span className="c-orange"><Link2 size={12} /> {t('dependsCount', { n: blockedBy })}</span>}
          {x.recurrence !== 'none' && <Repeat size={12} />}
        </span>
      </button>
    </div>
  );
}

export function CallRow({ c }: { c: Call }) {
  const { t, fmt, nav } = useApp();
  const late = callOverdue(c);
  return (
    <div className="item">
      <span className={'item-ic ' + UR_TONE[c.urgency]}>{c.kind === 'call' ? <PhoneCall size={16} /> : <Phone size={16} />}</span>
      <button className="item-main" onClick={() => nav('call/' + c.id)}>
        <span className="item-title">{c.callerName} — {c.subject}</span>
        <span className="item-meta">
          <Badge tone={UR_TONE[c.urgency]}>{t('ur.' + c.urgency)}</Badge>
          <Badge tone={c.status === 'resolved' ? 'green' : c.status === 'delegated' ? 'teal' : 'gray'}>{t('cs.' + c.status)}</Badge>
          {c.callbackRequired && c.status !== 'resolved' && (
            <span className={late ? 'c-red b' : 'c-orange'}><PhoneCall size={12} /> {fmt.dt(c.callbackAt)}</span>
          )}
          <span className="muted">{fmt.dt(c.at)}</span>
        </span>
      </button>
      {c.phone && (
        <a className="icon-btn ghost" href={telHref(c.phone)} aria-label={t('callNow')}><Phone size={18} /></a>
      )}
    </div>
  );
}

export function KeyRow({ k, onAction }: { k: KeyItem; onAction?: (k: KeyItem) => void }) {
  const { t, fmt, nav } = useApp();
  const late = keyOverdue(k);
  return (
    <div className="item">
      <span className={'item-ic ' + KS_TONE[k.status]}><KeyRound size={16} /></span>
      <button className="item-main" onClick={() => nav('key/' + k.id)}>
        <span className="item-title">{k.description} {k.vehicleReg && <span className="muted">· {k.vehicleReg}</span>}</span>
        <span className="item-meta">
          <Badge tone={KS_TONE[k.status]}>{t('ks.' + k.status)}</Badge>
          <span><User size={12} /> {k.holder}</span>
          {k.expectedReturnAt && k.status !== 'with_me' && k.status !== 'office' && <span className={late ? 'c-red b' : ''}><Clock size={12} /> {fmt.dt(k.expectedReturnAt)}</span>}
          <span className="muted">{k.code}</span>
        </span>
      </button>
      {onAction && k.status !== 'archived' && (
        <button className="btn small" onClick={() => onAction(k)}>{t('k.move')}</button>
      )}
    </div>
  );
}

export function IncidentRow({ i, d }: { i: Incident; d: Data }) {
  const { t, fmt, nav } = useApp();
  const veh = d.vehicles.find((v) => v.id === i.vehicleId);
  return (
    <div className="item">
      <span className={'item-ic ' + SEV_TONE[i.severity]}><ShieldAlert size={16} /></span>
      <button className="item-main" onClick={() => nav('incident/' + i.id)}>
        <span className="item-title">{i.title}</span>
        <span className="item-meta">
          <Badge tone={SEV_TONE[i.severity]}>{t('sv.' + i.severity)}</Badge>
          <Badge tone={i.status === 'resolved' || i.status === 'closed' ? 'green' : 'gray'}>{t('is.' + i.status)}</Badge>
          {i.safety && <Badge tone="red">HSE</Badge>}
          {veh && <span><Car size={12} /> {veh.reg}</span>}
          <span className="muted">{i.code} · {fmt.dt(i.at)}</span>
        </span>
      </button>
    </div>
  );
}
