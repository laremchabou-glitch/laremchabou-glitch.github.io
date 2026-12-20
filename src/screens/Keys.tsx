import { useEffect, useId, useMemo, useState } from 'react';
import { Plus, KeyRound, Trash2, ArrowRightLeft, AlertTriangle, History } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { createKey, moveKey, removeWithUndo, logKey } from '../data';
import { KEY_CATEGORIES, type KeyItem, type KeyCategory } from '../db';
import { useAutosave } from '../autosave';
import { Page, Empty, SearchBox, Tabs, Card, Field, Chips, DateTimeInput, PersonInput, Badge, Sheet, ExportBar } from '../ui';
import { KeyRow, KS_TONE } from '../items';
import { buildReport } from '../reports';
import { addDays, atTime, HOUR, keyOverdue, KEY_OUT, matches, now } from '../utils';

type Tab = 'with_me' | 'out' | 'company' | 'personal' | 'all' | 'history';

export function Keys({ d }: { d: Data }) {
  const { t, fmt, s, nav } = useApp();
  const [tab, setTab] = useState<Tab>('with_me');
  const [search, setSearch] = useState('');
  const [moving, setMoving] = useState<KeyItem | null>(null);
  const [creating, setCreating] = useState(false);
  const live = d.keys.filter((k) => k.status !== 'archived');
  const late = d.keys.filter((k) => keyOverdue(k));
  const counts: Record<Tab, number> = {
    with_me: live.filter((k) => k.status === 'with_me').length,
    out: live.filter((k) => KEY_OUT.includes(k.status)).length,
    company: live.filter((k) => k.ownership === 'company').length,
    personal: live.filter((k) => k.ownership === 'personal').length,
    all: d.keys.length,
    history: d.keyMoves.length
  };
  const list = useMemo(() => {
    let l = d.keys.filter((k) => matches(search, k.code, k.description, k.vehicleReg, k.holder, k.location, k.notes));
    if (tab === 'with_me') l = l.filter((k) => k.status === 'with_me');
    if (tab === 'out') l = l.filter((k) => KEY_OUT.includes(k.status));
    if (tab === 'company') l = l.filter((k) => k.ownership === 'company' && k.status !== 'archived');
    if (tab === 'personal') l = l.filter((k) => k.ownership === 'personal' && k.status !== 'archived');
    return l.sort((a, b) => Number(keyOverdue(b)) - Number(keyOverdue(a)) || a.description.localeCompare(b.description));
  }, [d.keys, tab, search]);
  const moves = useMemo(() => [...d.keyMoves].sort((a, b) => b.at - a.at).filter((m) => { const k = d.keys.find((k) => k.id === m.keyId); return matches(search, k?.description, k?.vehicleReg, k?.code, m.from, m.to, m.notes); }).slice(0, 200), [d, search]);

  return (
    <Page title={t('nav.keys')} actions={<button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> <span className="hide-s">{t('keys.new')}</span></button>}>
      {late.length > 0 && (
        <div className="banner red static"><AlertTriangle size={18} /> <span>{t('keys.lateBanner', { n: late.length })}: {late.map((k) => `${k.description} (${k.holder})`).join(', ')}</span></div>
      )}
      <div className="stats three">
        <div className="stat blue"><span className="stat-v">{counts.with_me}</span><span className="stat-l">{t('ks.with_me')}</span></div>
        <div className={'stat ' + (counts.out ? 'yellow' : '')}><span className="stat-v">{counts.out}</span><span className="stat-l">{t('kt.out')}</span></div>
        <div className={'stat ' + (late.length ? 'red' : '')}><span className="stat-v">{late.length}</span><span className="stat-l">{t('rep.keysOverdue')}</span></div>
      </div>
      <SearchBox value={search} onChange={setSearch} placeholder={t('keys.search')} />
      <Tabs value={tab} onChange={setTab} tabs={(['with_me', 'out', 'company', 'personal', 'all', 'history'] as Tab[]).map((v) => ({ v, label: t('kt.' + v), count: counts[v] }))} />
      {tab === 'history' ? (
        moves.length ? (
          <div className="list card">
            {moves.map((m) => {
              const k = d.keys.find((k) => k.id === m.keyId);
              return (
                <button key={m.id} className="item item-main" onClick={() => k && nav('key/' + k.id)}>
                  <span className="item-title"><Badge tone="blue">{t('ka.' + m.action)}</Badge> {k?.description || '?'}</span>
                  <span className="item-meta"><span className="muted">{fmt.dt(m.at)}</span>{m.from && <span>{m.from}</span>}{m.to && <span>→ {m.to}</span>}{m.notes && <span className="muted">{m.notes}</span>}</span>
                </button>
              );
            })}
          </div>
        ) : <Empty text={t('keys.noMoves')} />
      ) : list.length ? (
        <div className="list card">{list.map((k) => <KeyRow key={k.id} k={k} onAction={setMoving} />)}</div>
      ) : (
        <Empty text={t('keys.empty')} action={<button className="btn small primary" onClick={() => setCreating(true)}>{t('keys.new')}</button>} />
      )}
      <Card title={t('export')}>
        <ExportBar make={() => buildReport('keys', d, { from: Math.min(now(), ...d.keyMoves.map((m) => m.at)), to: now() }, t, fmt, s.name)} />
      </Card>
      <KeyMoveSheet k={moving} onClose={() => setMoving(null)} d={d} />
      <NewKeySheet open={creating} onClose={() => setCreating(false)} d={d} />
    </Page>
  );
}

export function KeyMoveSheet({ k, onClose, d }: { k: KeyItem | null; onClose: () => void; d: Data }) {
  const { t, s, toast } = useApp();
  const [action, setAction] = useState<'handover' | 'received' | 'returned' | 'stored' | 'lost' | 'archived'>('handover');
  const [to, setTo] = useState('');
  const [role, setRole] = useState<'driver' | 'manager'>('driver');
  const [ret, setRet] = useState<number | undefined>();
  const [loc, setLoc] = useState('');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (!k) return;
    setAction(k.status === 'with_me' || k.status === 'office' ? 'handover' : KEY_OUT.includes(k.status) ? 'returned' : 'received');
    setTo(''); setRole('driver'); setRet(atTime(now(), 17)); setLoc(k.location || t('keys.officeBox')); setNotes('');
  }, [k, t]);
  if (!k) return null;
  const me = s.name || t('me');
  const ok = action !== 'handover' || !!to.trim();
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('k.move') + ' — ' + k.description}
      footer={<button className="btn primary big grow" disabled={!ok} onClick={async () => {
        await moveKey(k, action, { to: to.trim(), toRole: role, expectedReturnAt: action === 'handover' ? ret : undefined, notes: notes || undefined, location: loc || undefined }, me);
        onClose(); toast(t('keys.moved', { v: t('ka.' + action) }));
      }}>{t('confirm')}</button>}
    >
      <p className="small muted">{t('f.holder')}: <b>{k.holder}</b> · <Badge tone={KS_TONE[k.status]}>{t('ks.' + k.status)}</Badge></p>
      <Chips value={action} onChange={setAction} options={(['handover', 'received', 'returned', 'stored', 'lost', 'archived'] as const).map((a) => ({ v: a, label: t('ka.' + a), tone: a === 'lost' ? 'red' : '' }))} />
      {action === 'handover' && (
        <>
          <Field label={t('f.to') + ' *'}><PersonInput value={to} onChange={setTo} data={d} /></Field>
          <Chips small value={role} onChange={setRole} options={[{ v: 'driver', label: t('ks.driver') }, { v: 'manager', label: t('ks.manager') }]} />
          <Field label={t('f.expectedReturn')}>
            <Chips small value={undefined as number | undefined} onChange={setRet} options={[{ v: now() + HOUR, label: '+1 h' }, { v: now() + 3 * HOUR, label: '+3 h' }, { v: atTime(now(), 17), label: t('w.today') + ' 17:00' }, { v: atTime(addDays(now(), 1), 8), label: t('w.tomorrow') + ' 08:00' }]} />
          </Field>
          <DateTimeInput value={ret} onChange={setRet} />
        </>
      )}
      {action === 'stored' && <Field label={t('f.location')}><input className="input" value={loc} onChange={(e) => setLoc(e.target.value)} /></Field>}
      <Field label={t('f.notes')}><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Sheet>
  );
}

function NewKeySheet({ open, onClose, d }: { open: boolean; onClose: () => void; d: Data }) {
  const { t, s, toast, nav } = useApp();
  const listId = useId();
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState<KeyCategory>('vehicle');
  const [reg, setReg] = useState('');
  const [loc, setLoc] = useState('');
  useEffect(() => { if (open) { setDesc(''); setCat('vehicle'); setReg(''); setLoc(''); } }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={t('keys.new')} footer={<button className="btn primary big grow" disabled={!desc.trim()} onClick={async () => {
      const k = await createKey({ description: desc.trim(), category: cat, ownership: cat === 'personal' ? 'personal' : 'company', vehicleReg: reg || undefined, location: loc || undefined }, s.name || t('me'));
      onClose(); toast(t('saved'), { action: { label: t('open'), run: () => nav('key/' + k.id) } });
    }}>{t('save')}</button>}>
      <Field label={t('f.category')}><Chips small value={cat} onChange={(v) => { setCat(v); }} options={KEY_CATEGORIES.map((c) => ({ v: c, label: t('kc.' + c) }))} /></Field>
      <Field label={t('f.description') + ' *'}><input className="input" autoFocus value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={t('ph.keyDesc')} /></Field>
      {cat === 'vehicle' && (
        <Field label={t('f.vehicleReg')}>
          <input className="input" list={listId} value={reg} onChange={(e) => { setReg(e.target.value); const v = d.vehicles.find((v) => v.reg === e.target.value); if (v && !desc) setDesc(t('keys.vehicleKey', { v: v.type + ' ' + v.reg })); }} />
          <datalist id={listId}>{d.vehicles.map((v) => <option key={v.id} value={v.reg}>{v.type}</option>)}</datalist>
        </Field>
      )}
      <Field label={t('f.location')}><input className="input" value={loc} onChange={(e) => setLoc(e.target.value)} /></Field>
      <p className="hint">{t('keys.newHint')}</p>
    </Sheet>
  );
}

export function KeyDetail({ d, id }: { d: Data; id: string }) {
  const { t, fmt, toast, confirm, back } = useApp();
  const listId = useId();
  const stored = d.keys.find((k) => k.id === id);
  const [k, set] = useAutosave<KeyItem>('keys', stored);
  const [moving, setMoving] = useState(false);
  if (!stored || !k) return <Page title={t('nav.keys')} back><Empty text={t('notFound')} /></Page>;
  const moves = d.keyMoves.filter((m) => m.keyId === id).sort((a, b) => b.at - a.at);
  return (
    <Page title={k.code + ' · ' + k.description} back sub={<span className="row gap-s wrap"><Badge tone={KS_TONE[stored.status]}>{t('ks.' + stored.status)}</Badge>{keyOverdue(stored) && <Badge tone="red">{t('rep.keysOverdue')}</Badge>}<span className="small muted">{t('autosave')}</span></span>}>
      <div className="actions-bar">
        {stored.status !== 'archived' && <button className="btn primary" onClick={() => setMoving(true)}><ArrowRightLeft size={16} /> {t('k.move')}</button>}
        <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('confirmDelete', { v: k.description }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('keys', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>
      <Card title={t('keys.current')} icon={<KeyRound size={18} />}>
        <div className="kv">
          <span>{t('f.holder')}</span><b>{stored.holder}</b>
          <span>{t('f.receivedAt')}</span><b>{fmt.dt(stored.receivedAt)}</b>
          <span>{t('f.handedAt')}</span><b>{fmt.dt(stored.handedAt)}</b>
          <span>{t('f.expectedReturn')}</span><b className={keyOverdue(stored) ? 'c-red' : ''}>{fmt.dt(stored.expectedReturnAt)}</b>
          <span>{t('f.returnedAt')}</span><b>{fmt.dt(stored.returnedAt)}</b>
        </div>
      </Card>
      <Card>
        <Field label={t('f.description')}><input className="input" value={k.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label={t('f.category')}><Chips small value={k.category} onChange={(v) => set({ category: v, ownership: v === 'personal' ? 'personal' : 'company' })} options={KEY_CATEGORIES.map((c) => ({ v: c, label: t('kc.' + c) }))} /></Field>
        <div className="grid2">
          <Field label={t('f.vehicleReg')}>
            <input className="input" list={listId} value={k.vehicleReg || ''} onChange={(e) => set({ vehicleReg: e.target.value })} />
            <datalist id={listId}>{d.vehicles.map((v) => <option key={v.id} value={v.reg}>{v.type}</option>)}</datalist>
          </Field>
          <Field label={t('f.location')}><input className="input" value={k.location || ''} onChange={(e) => set({ location: e.target.value })} /></Field>
          {KEY_OUT.includes(stored.status) && <Field label={t('f.expectedReturn')}><DateTimeInput value={k.expectedReturnAt} onChange={(v) => set({ expectedReturnAt: v })} /></Field>}
          {KEY_OUT.includes(stored.status) && <Field label={t('f.holder')}><PersonInput value={k.holder} onChange={(v) => set({ holder: v })} data={d} /></Field>}
        </div>
        <Field label={t('f.notes')}><textarea className="input" rows={2} value={k.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
        {stored.status === 'awaiting_return' || KEY_OUT.includes(stored.status) ? (
          <button className="btn small" onClick={async () => { await set({ status: 'awaiting_return' }); await logKey(id, 'edited', { notes: t('ks.awaiting_return') }); toast(t('saved')); }} disabled={stored.status === 'awaiting_return'}>{t('keys.markAwaiting')}</button>
        ) : null}
      </Card>
      <Card title={t('keys.history')} icon={<History size={18} />}>
        <ul className="timeline">
          {moves.map((m) => (
            <li key={m.id}><span className="muted">{fmt.dt(m.at)}</span> <b>{t('ka.' + m.action)}</b> {m.from && <>· {m.from}</>} {m.to && <>→ {m.to}</>} {m.expectedReturnAt && <span className="muted">({t('f.expectedReturn')} {fmt.dt(m.expectedReturnAt)})</span>} {m.notes && <span className="muted">— {m.notes}</span>}</li>
          ))}
        </ul>
      </Card>
      <KeyMoveSheet k={moving ? stored : null} onClose={() => setMoving(false)} d={d} />
    </Page>
  );
}
