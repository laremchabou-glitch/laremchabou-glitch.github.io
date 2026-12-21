import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowUpFromLine, Plus, Wallet, Camera, ImagePlus, Trash2, X, Receipt, ArrowDownToLine, Lock, AlertTriangle, Copy, Scale, Undo2, Car, User, Store, FileCheck2, FileX2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { cashPosition, closeCash, createCashIn, createExpense, isReturn, removeWithUndo, undoLastClose } from '../data';
import { db, DOC_TYPES, EXPENSE_CATEGORIES, type CashIn, type Expense } from '../db';
import { useAutosave } from '../autosave';
import { saveAttachment, useAttachmentURL } from '../attachments';
import { Page, Card, Field, Chips, Toggle, DateTimeInput, PersonInput, Combo, vehicleOpts, Badge, Sheet, Empty, Tabs, SearchBox, ExportBar, useSessionState } from '../ui';
import { cashBook, closeReport, expenseStatement, filterExpenses, withAnnex, type CashFilters } from '../cashReports';
import { addDays, dateKey, now, startOfDay, endOfDay } from '../utils';

/* ------------------------------ helpers ------------------------------ */

export function parseAmount(s: string): number | undefined {
  const v = s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace(/[^\d.-]/g, '');
  if (!v) return undefined;
  const n = Number(v);
  return isFinite(n) ? Math.round(n * 100) / 100 : undefined;
}

export function MoneyInput({ value, onChange, big, autoFocus, disabled }: { value?: number; onChange: (v: number | undefined) => void; big?: boolean; autoFocus?: boolean; disabled?: boolean }) {
  const { s } = useApp();
  const [txt, setTxt] = useState(value != null ? String(value).replace('.', ',') : '');
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setTxt(value != null ? String(value).replace('.', ',') : ''); } }, [value]);
  return (
    <div className="money-input">
      <input
        className={'input' + (big ? ' big money' : '')}
        inputMode="decimal"
        autoFocus={autoFocus}
        disabled={disabled}
        value={txt}
        placeholder="0"
        onChange={(e) => { setTxt(e.target.value); const n = parseAmount(e.target.value); last.current = n; onChange(n); }}
      />
      <span className="money-cur">{s.currency}</span>
    </div>
  );
}

/** Suggestions from past entries (native searchable list). */
function SuggestInput({ value, onChange, options, placeholder, disabled }: { value?: string; onChange: (v: string) => void; options: string[]; placeholder?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <>
      <input className="input" list={id} value={value || ''} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
      <datalist id={id}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </>
  );
}
const uniq = (l: (string | undefined)[]) => [...new Set(l.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b));
export const suppliersOf = (d: Data) => uniq(d.expenses.map((e) => e.supplier));
export const beneficiariesOf = (d: Data) => uniq([...d.people.map((p) => p.name), ...d.expenses.map((e) => e.beneficiary), 'Bureau', 'Atelier', 'Base']);

/* ------------------------------ photos ------------------------------ */

function Thumb({ id, onOpen }: { id: string; onOpen: () => void }) {
  const url = useAttachmentURL(id);
  return <button type="button" className="thumb" onClick={onOpen}>{url ? <img src={url} alt="" /> : <span className="spinner small" />}</button>;
}

function Viewer({ ids, start, onClose, onDelete }: { ids: string[]; start: number; onClose: () => void; onDelete?: (id: string) => void }) {
  const { t } = useApp();
  const [i, setI] = useState(start);
  const id = ids[Math.min(i, ids.length - 1)];
  const url = useAttachmentURL(id);
  if (!id) return null;
  return (
    <div className="viewer" role="dialog" aria-modal="true">
      <div className="viewer-bar">
        <span>{i + 1}/{ids.length}</span>
        <span className="grow" />
        {onDelete && <button className="btn small danger-ghost" onClick={() => { onDelete(id); if (ids.length <= 1) onClose(); else setI(Math.max(0, i - 1)); }}><Trash2 size={16} /> {t('delete')}</button>}
        <button className="icon-btn" style={{ color: '#fff' }} onClick={onClose} aria-label={t('close')}><X size={22} /></button>
      </div>
      <div className="viewer-img">{url && <img src={url} alt="" />}</div>
      {ids.length > 1 && (
        <div className="row gap center" style={{ justifyContent: 'center', padding: 12 }}>
          <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft className="flip" size={18} /></button>
          <button className="btn" disabled={i >= ids.length - 1} onClick={() => setI(i + 1)}><ChevronRight className="flip" size={18} /></button>
        </div>
      )}
    </div>
  );
}

/** Photos of a receipt / voucher: take with the camera or pick from the gallery; compressed and stored locally. */
export function PhotoStrip({ ids, onChange, disabled }: { ids: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const { t, toast } = useApp();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const n: string[] = [];
      for (const f of Array.from(files)) n.push(await saveAttachment(f));
      onChange([...ids, ...n]);
      toast(t('cash.photoAdded', { n: n.length }));
    } catch (e) {
      console.error(e);
      toast(t('cash.photoFailed'));
    } finally { setBusy(false); }
  };
  return (
    <div className="photos">
      {ids.map((id, i) => <Thumb key={id} id={id} onOpen={() => setView(i)} />)}
      {!disabled && (
        <>
          <button type="button" className="thumb add" onClick={() => cam.current?.click()} disabled={busy}><Camera size={22} /><span>{busy ? '…' : t('cash.takePhoto')}</span></button>
          <button type="button" className="thumb add" onClick={() => gal.current?.click()} disabled={busy}><ImagePlus size={22} /><span>{t('cash.fromGallery')}</span></button>
          <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
          <input ref={gal} type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
        </>
      )}
      {view != null && (
        <Viewer ids={ids} start={view} onClose={() => setView(null)} onDelete={disabled ? undefined : async (id) => { onChange(ids.filter((x) => x !== id)); await db.attachments.delete(id); }} />
      )}
    </div>
  );
}

/* ------------------------------ period ------------------------------ */

type Period = 'today' | 'yesterday' | '7d' | 'month' | 'lastMonth' | 'all' | 'custom';
function periodRange(p: Period, from?: number, to?: number, d?: Data): [number, number] {
  const n = now();
  const x = new Date();
  switch (p) {
    case 'today': return [startOfDay(), endOfDay()];
    case 'yesterday': return [startOfDay(addDays(n, -1)), endOfDay(addDays(n, -1))];
    case '7d': return [startOfDay(addDays(n, -6)), endOfDay()];
    case 'month': return [new Date(x.getFullYear(), x.getMonth(), 1).getTime(), endOfDay()];
    case 'lastMonth': return [new Date(x.getFullYear(), x.getMonth() - 1, 1).getTime(), new Date(x.getFullYear(), x.getMonth(), 1).getTime() - 1];
    case 'all': return [Math.min(n, ...(d?.expenses.map((e) => e.date) || []), ...(d?.cashIns.map((c) => c.date) || [])), endOfDay()];
    default: return [from ?? startOfDay(), to ?? endOfDay()];
  }
}

/* ------------------------------- home ------------------------------- */

type Tab = 'expenses' | 'funds' | 'closes' | 'analysis';

export function Cash({ d }: { d: Data }) {
  const { t, fmt, s, nav, openCapture, toast, confirm } = useApp();
  const [tab, setTab] = useSessionState<Tab>('cash.tab', 'expenses');
  const [period, setPeriod] = useSessionState<Period>('cash.period', 'month');
  const [from, setFrom] = useState<number | undefined>(startOfDay(addDays(now(), -6)));
  const [to, setTo] = useState<number | undefined>(endOfDay());
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [vehicleId, setVehicleId] = useState<string>();
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [withPhotos, setWithPhotos] = useState(true);
  const [fundOpen, setFundOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);

  const pos = cashPosition(d);
  const [a, b] = periodRange(period, from, to, d);
  const f: CashFilters = { from: a, to: b, category: category || undefined, vehicleId, search: search || undefined, onlyMissing };
  const list = useMemo(() => filterExpenses(d, f).reverse(), [d, a, b, category, vehicleId, search, onlyMissing]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = list.reduce((x, e) => x + e.amount, 0);
  const byDay = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of list) m.set(dateKey(e.date), [...(m.get(dateKey(e.date)) || []), e]);
    return [...m.values()];
  }, [list]);
  const returnedLast = d.cashIns[0]?.kind === 'return' && (d.expenses[0]?.date ?? 0) < d.cashIns[0].date;
  const low = pos.balance < s.cashLow && !returnedLast;
  const replenish = s.cashFloat > 0 ? Math.max(0, s.cashFloat - pos.balance) : pos.openSpent;

  const periodBar = (
    <>
      <div className="chips small">
        {(['today', 'yesterday', '7d', 'month', 'lastMonth', 'all', 'custom'] as Period[]).map((p) => (
          <button key={p} className={'chip' + (period === p ? ' on' : '')} onClick={() => setPeriod(p)}>{t('per.' + p)}</button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="grid2">
          <Field label={t('f.from')}><DateTimeInput dateOnly value={from} onChange={setFrom} /></Field>
          <Field label={t('f.to')}><DateTimeInput dateOnly value={to} onChange={(v) => setTo(v ? endOfDay(v) : v)} /></Field>
        </div>
      )}
    </>
  );

  return (
    <Page
      title={t('nav.cash')}
      actions={<button className="btn primary" onClick={() => openCapture({ type: 'expense' })}><Plus size={18} /> <span className="hide-s">{t('cash.newExpense')}</span></button>}
    >
      <div className={'cash-hero' + (pos.balance < 0 ? ' neg' : low ? ' low' : '')}>
        <div>
          <span className="small">{t('cash.balanceNow')}</span>
          <div className="cash-bal">{fmt.money(pos.balance)}</div>
          <span className="small">{t('cash.heroLine', { r: fmt.money(pos.received), s: fmt.money(pos.spent) })}{pos.returned > 0 && <> · {t('cash.returned')} {fmt.money(pos.returned)}</>}</span>
        </div>
        <div className="cash-hero-btns">
          <button className="btn" onClick={() => setFundOpen(true)}><ArrowDownToLine size={16} /> {t('cash.addFund')}</button>
          {pos.balance > 0 && <button className="btn" onClick={() => setReturnOpen(true)}><ArrowUpFromLine size={16} /> {t('cash.return')}</button>}
          <button className="btn" onClick={() => setCloseOpen(true)}><Scale size={16} /> {t('cash.doClose')}</button>
        </div>
      </div>
      {pos.balance < 0 && <div className="banner red static"><AlertTriangle size={18} /> {t('cash.negBanner', { v: fmt.money(-pos.balance) })}</div>}
      {pos.balance >= 0 && low && <div className="banner orange static"><AlertTriangle size={18} /> {t('cash.lowBanner', { v: fmt.money(replenish) })}</div>}
      {pos.missing.length > 0 && (
        <button className="banner yellow" onClick={() => { setTab('expenses'); setPeriod('all'); setOnlyMissing(true); }}>
          <FileX2 size={18} /> <span className="grow">{t('cash.missingBanner', { n: pos.missing.length })}</span> →
        </button>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { v: 'expenses', label: t('cash.expenses'), count: d.expenses.length },
        { v: 'funds', label: t('cash.fundsReceived'), count: d.cashIns.length },
        { v: 'closes', label: t('cash.closes'), count: d.cashCloses.length },
        { v: 'analysis', label: t('cash.analysis') }
      ]} />

      {tab === 'expenses' && (
        <>
          {periodBar}
          <SearchBox value={search} onChange={setSearch} placeholder={t('cash.searchPh')} />
          <div className="grid2">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t('allCategories')}</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t('xc.' + c)}</option>)}
            </select>
            <Combo value={vehicleId} onChange={setVehicleId} options={vehicleOpts(d)} placeholder={t('cash.allVehicles')} />
          </div>
          <Toggle checked={onlyMissing} onChange={setOnlyMissing} label={t('cash.onlyMissing')} />
          <div className="total-bar"><span>{t('cash.count')}: <b>{list.length}</b></span><span>{t('rep.total')}: <b>{fmt.money(total)}</b></span></div>
          {byDay.length ? byDay.map((day) => (
            <section className="card list" key={dateKey(day[0].date)}>
              <div className="day-head"><span className="cap">{fmt.dateLong(day[0].date)}</span><b>{fmt.money(day.reduce((x, e) => x + e.amount, 0))}</b></div>
              {day.map((e) => <ExpenseRow key={e.id} e={e} d={d} />)}
            </section>
          )) : <Empty text={t('cash.empty')} action={<button className="btn small primary" onClick={() => openCapture({ type: 'expense' })}>{t('cash.newExpense')}</button>} />}
          <Card title={t('export')}>
            <Toggle checked={withPhotos} onChange={setWithPhotos} label={t('cash.withPhotos')} />
            <ExportBar make={async (fm) => {
              const r = expenseStatement(d, f, t, fmt, s.name);
              return withPhotos && (fm === 'pdf' || fm === 'print') ? withAnnex(r, filterExpenses(d, f), t, fmt) : r;
            }} />
            <p className="small muted">{t('cash.cashbookHint')}</p>
            <ExportBar formats={['pdf', 'xlsx', 'csv']} make={() => cashBook(d, f, t, fmt, s.name)} />
          </Card>
        </>
      )}

      {tab === 'funds' && (
        <>
          <p className="hint">{t('cash.fundsHint')}</p>
          <button className="btn primary" onClick={() => setFundOpen(true)}><ArrowDownToLine size={16} /> {t('cash.addFund')}</button>
          {d.cashIns.length ? (
            <div className="list card">
              {d.cashIns.map((c) => (
                <button key={c.id} className="item item-main" onClick={() => nav('cashin/' + c.id)}>
                  <span className="item-title">{isReturn(c) ? <><b className="c-orange">− {fmt.money(c.amount)}</b> · {t('cash.returnLine')} {c.from}</> : <><b className="c-green">+ {fmt.money(c.amount)}</b> · {c.from}</>}</span>
                  <span className="item-meta"><span>{c.code}</span><span>{fmt.date(c.date)}</span><Badge>{t('pm.' + c.method)}</Badge>{c.reference && <span>{c.reference}</span>}{c.photos.length > 0 && <FileCheck2 size={12} className="c-green" />}{c.closeId && <Lock size={12} />}</span>
                </button>
              ))}
            </div>
          ) : <Empty text={t('cash.noFunds')} />}
        </>
      )}

      {tab === 'closes' && (
        <>
          <p className="hint">{t('cash.closesHint')}</p>
          <button className="btn primary" onClick={() => setCloseOpen(true)}><Scale size={16} /> {t('cash.doClose')}</button>
          {d.cashCloses.length ? d.cashCloses.map((c, i) => (
            <Card key={c.id} title={`${c.code} · ${fmt.dt(c.at)}`} icon={<Lock size={16} />} right={<Badge tone={c.gap === 0 ? 'green' : c.gap < 0 ? 'red' : 'yellow'}>{c.gap === 0 ? t('cash.balanced') : fmt.money(c.gap)}</Badge>}>
              <div className="kv">
                <span>{t('cash.opening')}</span><b>{fmt.money(c.opening)}</b>
                <span>{t('cash.in')}</span><b>{fmt.money(c.received)}</b>
                <span>{t('cash.out')}</span><b>{fmt.money(c.spent)}</b>
                <span>{t('cash.theoretical')}</span><b>{fmt.money(c.theoretical)}</b>
                <span>{t('cash.counted')}</span><b>{fmt.money(c.counted)}</b>
              </div>
              <ExportBar make={async (fm) => {
                const r = closeReport(d, c, t, fmt, s.name, s.cashFloat);
                return fm === 'pdf' || fm === 'print' ? withAnnex(r, d.expenses.filter((e) => c.expenseIds.includes(e.id)).sort((x, y) => x.date - y.date), t, fmt) : r;
              }} />
              {i === 0 && <button className="btn small danger-ghost" onClick={async () => { if (await confirm(t('cash.undoCloseConfirm', { v: c.code }), { danger: true, okLabel: t('cash.undoClose') })) { await undoLastClose(d); toast(t('saved')); } }}><Undo2 size={14} /> {t('cash.undoClose')}</button>}
            </Card>
          )) : <Empty text={t('cash.noCloses')} />}
        </>
      )}

      {tab === 'analysis' && (
        <>
          {periodBar}
          <Analysis d={d} from={a} to={b} />
        </>
      )}

      <FundSheet open={fundOpen} onClose={() => setFundOpen(false)} d={d} />
      <FundSheet open={returnOpen} onClose={() => setReturnOpen(false)} d={d} mode="return" />
      <CloseSheet open={closeOpen} onClose={() => setCloseOpen(false)} d={d} />
    </Page>
  );
}

export function ExpenseRow({ e, d }: { e: Expense; d: Data }) {
  const { t, fmt, nav } = useApp();
  const veh = d.vehicles.find((v) => v.id === e.vehicleId);
  return (
    <button className="item item-main" onClick={() => nav('expense/' + e.id)}>
      <span className="exp-line">
        <span className="item-title">{e.description}</span>
        <b className="exp-amt">{fmt.money(e.amount)}</b>
      </span>
      <span className="item-meta">
        <Badge>{t('xc.' + e.category)}</Badge>
        {e.supplier && <span><Store size={12} /> {e.supplier}</span>}
        {e.voucherNo && <span>N° {e.voucherNo}</span>}
        {e.beneficiary && <span><User size={12} /> {e.beneficiary}</span>}
        {veh && <span><Car size={12} /> {veh.reg}</span>}
        {e.photos.length ? <span className="c-green"><FileCheck2 size={12} /> {e.photos.length}</span> : <span className="c-orange"><FileX2 size={12} /> {t('cash.noProof')}</span>}
        {!e.fromCash && <Badge tone="violet">{t('cash.notFund')}</Badge>}
        {e.closeId && <Lock size={12} />}
        <span className="muted">{e.code} · {fmt.time(e.date)}</span>
      </span>
    </button>
  );
}

function Bars({ title, rows, fmt }: { title: string; rows: [string, number, number][]; fmt: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Card title={title}>
      {rows.length ? rows.map(([label, v, n]) => (
        <div className="bar-row" key={label}>
          <div className="bar-top"><span>{label} <span className="muted">· {n}</span></span><b>{fmt(v)}</b></div>
          <div className="bar"><i style={{ width: (v / max) * 100 + '%', background: 'var(--accent)' }} /></div>
        </div>
      )) : <p className="muted small">—</p>}
    </Card>
  );
}

function Analysis({ d, from, to }: { d: Data; from: number; to: number }) {
  const { t, fmt } = useApp();
  const list = filterExpenses(d, { from, to });
  const group = (key: (e: Expense) => string | undefined, limit = 10): [string, number, number][] => {
    const m = new Map<string, [number, number]>();
    for (const e of list) { const k = key(e) || '—'; const c = m.get(k) || [0, 0]; m.set(k, [c[0] + e.amount, c[1] + 1]); }
    return [...m.entries()].map(([k, [v, n]]) => [k, Math.round(v * 100) / 100, n] as [string, number, number]).sort((a, b) => b[1] - a[1]).slice(0, limit);
  };
  const total = list.reduce((s, e) => s + e.amount, 0);
  const days = Math.max(1, Math.round((Math.min(to, now()) - from) / 86400000) + 1);
  return (
    <>
      <div className="stats three">
        <div className="stat"><span className="stat-v small-v">{fmt.money(total)}</span><span className="stat-l">{t('cash.totalSpent')}</span></div>
        <div className="stat"><span className="stat-v small-v">{fmt.money(total / days)}</span><span className="stat-l">{t('cash.perDay')}</span></div>
        <div className={'stat ' + (list.some((e) => !e.photos.length) ? 'yellow' : 'green')}><span className="stat-v">{list.length ? Math.round((list.filter((e) => e.photos.length).length / list.length) * 100) : 100}%</span><span className="stat-l">{t('cash.proofRate')}</span></div>
      </div>
      <Bars title={t('cash.byCategory')} rows={group((e) => t('xc.' + e.category), 20)} fmt={fmt.money} />
      <Bars title={t('cash.bySupplier')} rows={group((e) => e.supplier)} fmt={fmt.money} />
      <Bars title={t('cash.byVehicle')} rows={group((e) => d.vehicles.find((v) => v.id === e.vehicleId)?.reg)} fmt={fmt.money} />
      <Bars title={t('cash.byBeneficiary')} rows={group((e) => e.beneficiary)} fmt={fmt.money} />
    </>
  );
}

/* --------------------------- fund received --------------------------- */

function FundSheet({ open, onClose, d, mode = 'in' }: { open: boolean; onClose: () => void; d: Data; mode?: 'in' | 'return' }) {
  const ret = mode === 'return';
  const { t, toast, nav, s, fmt } = useApp();
  const bal = cashPosition(d).balance;
  const [amount, setAmount] = useState<number>();
  const [from, setFrom] = useState('');
  const [date, setDate] = useState<number | undefined>(now());
  const [method, setMethod] = useState<CashIn['method']>('cash');
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    const lastFrom = d.cashIns.find((c) => !isReturn(c))?.from || d.cashIns[0]?.from || '';
    // a return proposes the whole remaining balance; funds received propose what refills the float
    setAmount(ret ? (bal > 0 ? bal : undefined) : s.cashFloat > 0 ? Math.max(0, Math.round((s.cashFloat - bal) * 100) / 100) || undefined : undefined);
    setFrom(lastFrom); setDate(now()); setMethod('cash'); setRef(''); setNote(''); setPhotos([]);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet open={open} onClose={onClose} title={t(ret ? 'cash.returnTitle' : 'cash.addFund')} footer={
      <button className="btn primary big grow" disabled={!amount || amount <= 0 || !from.trim() || (ret && amount > bal + 0.001)} onClick={async () => {
        const c = await createCashIn({ amount: amount!, from: from.trim(), date: date || now(), method, reference: ref || undefined, note: note || undefined, photos, ...(ret ? { kind: 'return' as const } : {}) });
        onClose();
        toast(t(ret ? 'cash.returnSaved' : 'cash.fundSaved'), { undo: async () => { await db.cashIns.delete(c.id); await db.attachments.bulkDelete(c.photos); } });
        void nav;
      }}>{t('save')}</button>
    }>
      <p className="hint">{t(ret ? 'cash.returnHelp' : 'cash.fundsHint')}</p>
      <Field label={t('cash.amount') + ' *'} hint={ret ? t('cash.balanceNow') + ' : ' + fmt.money(bal) + (amount != null && amount <= bal ? ' · ' + t('cash.balanceAfter') + ' : ' + fmt.money(Math.round((bal - amount) * 100) / 100) : '') : undefined}><MoneyInput big autoFocus value={amount} onChange={setAmount} /></Field>
      {ret && amount != null && amount > bal + 0.001 && <p className="small c-red">{t('cash.returnTooMuch', { v: fmt.money(bal) })}</p>}
      <Field label={t(ret ? 'cash.returnTo' : 'cash.givenBy') + ' *'}><PersonInput value={from} onChange={setFrom} data={d} placeholder={t('cash.givenByPh')} /></Field>
      <div className="grid2">
        <Field label={t('f.date')}><DateTimeInput value={date} onChange={setDate} /></Field>
        <Field label={t('cash.method')}><Chips small value={method} onChange={setMethod} options={(['cash', 'cheque', 'transfer'] as const).map((m) => ({ v: m, label: t('pm.' + m) }))} /></Field>
      </div>
      <Field label={t('cash.reference')}><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={t('cash.referencePh')} /></Field>
      <Field label={t('f.notes')}><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <Field label={t(ret ? 'cash.returnPhoto' : 'cash.fundPhoto')}><PhotoStrip ids={photos} onChange={setPhotos} /></Field>
    </Sheet>
  );
}

export function CashInDetail({ d, id }: { d: Data; id: string }) {
  const { t, fmt, toast, confirm, back } = useApp();
  const stored = d.cashIns.find((c) => c.id === id);
  const [c, set] = useAutosave<CashIn>('cashIns', stored);
  if (!stored || !c) return <Page title={t('cash.fundsReceived')} back><Empty text={t('notFound')} /></Page>;
  const locked = !!stored.closeId;
  return (
    <Page title={c.code + ' · ' + (isReturn(c) ? '− ' : '') + fmt.money(c.amount)} back sub={<span className="small muted">{t(isReturn(c) ? 'cash.returnTitle' : 'cash.fundsReceived')} · {t('autosave')}</span>}>
      {locked && <div className="banner blue static"><Lock size={16} /> {t('cash.lockedBanner', { v: d.cashCloses.find((x) => x.id === stored.closeId)?.code || '' })}</div>}
      <div className="actions-bar">
        <button className="btn danger-ghost" disabled={locked} onClick={async () => { if (await confirm(t('confirmDelete', { v: c.code + ' ' + fmt.money(c.amount) }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('cashIns', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>
      <Card>
        <Field label={t('cash.amount')}><MoneyInput big value={c.amount} disabled={locked} onChange={(v) => v != null && v > 0 && set({ amount: v })} /></Field>
        <Field label={t(isReturn(c) ? 'cash.returnTo' : 'cash.givenBy')}><PersonInput value={c.from} onChange={(v) => set({ from: v })} data={d} /></Field>
        <div className="grid2">
          <Field label={t('f.date')}><DateTimeInput value={c.date} onChange={(v) => v && !locked && set({ date: v })} /></Field>
          <Field label={t('cash.method')}><Chips small value={c.method} onChange={(v) => set({ method: v })} options={(['cash', 'cheque', 'transfer'] as const).map((m) => ({ v: m, label: t('pm.' + m) }))} /></Field>
        </div>
        <Field label={t('cash.reference')}><input className="input" value={c.reference || ''} onChange={(e) => set({ reference: e.target.value })} /></Field>
        <Field label={t('f.notes')}><textarea className="input" rows={2} value={c.note || ''} onChange={(e) => set({ note: e.target.value })} /></Field>
        <Field label={t('cash.fundPhoto')}><PhotoStrip ids={c.photos} onChange={(p) => set({ photos: p })} /></Field>
      </Card>
    </Page>
  );
}

/* ---------------------------- arrêté de caisse ---------------------------- */

const NOTES = [2000, 1000, 500, 200, 100, 50, 20, 10, 5];

function CloseSheet({ open, onClose, d }: { open: boolean; onClose: () => void; d: Data }) {
  const { t, fmt, toast, s } = useApp();
  const [counted, setCounted] = useState<number>();
  const [note, setNote] = useState('');
  const [byNotes, setByNotes] = useState(false);
  const [qty, setQty] = useState<Record<number, number>>({});
  useEffect(() => { if (open) { setCounted(undefined); setNote(''); setQty({}); setByNotes(false); } }, [open]);
  const pos = cashPosition(d);
  const notesTotal = NOTES.reduce((x, v) => x + v * (qty[v] || 0), 0);
  const c = byNotes ? notesTotal : counted;
  const gap = c == null ? null : Math.round((c - pos.theoretical) * 100) / 100;
  const missing = pos.openExp.filter((e) => !e.photos.length).length;
  return (
    <Sheet open={open} onClose={onClose} title={t('cash.doClose')} footer={
      <button className="btn primary big grow" disabled={c == null} onClick={async () => {
        const r = await closeCash(d, c!, (note + (byNotes ? `\n${NOTES.filter((v) => qty[v]).map((v) => `${qty[v]}×${v}`).join(' + ')}` : '')).trim() || undefined);
        onClose(); toast(t('cash.closed', { v: r.code }));
      }}>{t('cash.confirmClose')}</button>
    }>
      <p className="hint">{t('cash.closeHint')}</p>
      <div className="kv">
        <span>{t('cash.opening')}</span><b>{fmt.money(pos.opening)}</b>
        <span>{t('cash.in')} ({pos.openIns.length})</span><b className="c-green">+ {fmt.money(pos.openReceived)}</b>
        <span>{t('cash.out')} ({pos.openExp.length})</span><b className="c-red">− {fmt.money(pos.openSpent)}</b>
        <span>{t('cash.theoretical')}</span><b>{fmt.money(pos.theoretical)}</b>
      </div>
      {missing > 0 && <div className="banner yellow static"><FileX2 size={16} /> {t('cash.closeMissing', { n: missing })}</div>}
      <Toggle checked={byNotes} onChange={setByNotes} label={t('cash.countByNotes')} />
      {byNotes ? (
        <div className="notes-grid">
          {NOTES.map((v) => (
            <label key={v} className="note-cell">
              <span>{v} {s.currency}</span>
              <input className="input" inputMode="numeric" value={qty[v] || ''} placeholder="0" onChange={(e) => setQty({ ...qty, [v]: Math.max(0, parseInt(e.target.value || '0', 10) || 0) })} />
            </label>
          ))}
          <div className="note-total">{t('cash.counted')}: <b>{fmt.money(notesTotal)}</b></div>
        </div>
      ) : (
        <Field label={t('cash.counted') + ' *'}><MoneyInput big value={counted} onChange={setCounted} /></Field>
      )}
      {gap != null && <div className={'banner static ' + (gap === 0 ? 'green' : gap < 0 ? 'red' : 'yellow')}>{gap === 0 ? t('cash.balancedLong') : t(gap < 0 ? 'cash.shortageLong' : 'cash.surplusLong', { v: fmt.money(Math.abs(gap)) })}</div>}
      <Field label={t('f.notes')}><textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('cash.closeNotePh')} /></Field>
      {s.cashFloat > 0 && c != null && <p className="small">{t('cash.replenishAsk')}: <b>{fmt.money(Math.max(0, s.cashFloat - c))}</b></p>}
    </Sheet>
  );
}

/* ------------------------------ expense detail ------------------------------ */

export function ExpenseDetail({ d, id }: { d: Data; id: string }) {
  const { t, fmt, toast, confirm, back, nav, s } = useApp();
  const stored = d.expenses.find((e) => e.id === id);
  const [e, set] = useAutosave<Expense>('expenses', stored);
  if (!stored || !e) return <Page title={t('nav.cash')} back><Empty text={t('notFound')} /></Page>;
  const locked = !!stored.closeId;
  const dup = e.voucherNo?.trim() ? d.expenses.filter((x) => x.id !== id && x.voucherNo?.trim().toLowerCase() === e.voucherNo!.trim().toLowerCase() && (!e.supplier || !x.supplier || x.supplier.toLowerCase() === e.supplier.toLowerCase())) : [];
  const over = s.cashMax > 0 && e.amount > s.cashMax;
  return (
    <Page
      title={e.code + ' · ' + fmt.money(e.amount)}
      back
      sub={<span className="row gap-s wrap"><Badge>{t('xc.' + e.category)}</Badge>{e.photos.length ? <Badge tone="green">{t('cash.justified')}</Badge> : <Badge tone="orange">{t('cash.noProof')}</Badge>}<span className="small muted">{fmt.dt(e.date)} · {t('autosave')}</span></span>}
    >
      {locked && <div className="banner blue static"><Lock size={16} /> {t('cash.lockedBanner', { v: d.cashCloses.find((x) => x.id === stored.closeId)?.code || '' })}</div>}
      {dup.length > 0 && <button className="banner red" onClick={() => nav('expense/' + dup[0].id)}><AlertTriangle size={18} /> <span className="grow">{t('cash.dupVoucher', { v: dup.map((x) => x.code).join(', ') })}</span></button>}
      {over && <div className="banner orange static"><AlertTriangle size={18} /> {t('cash.overMax', { v: fmt.money(s.cashMax) })}</div>}
      <div className="actions-bar">
        <button className="btn" onClick={async () => { const c = await createExpense({ ...e, id: undefined as unknown as string, code: undefined as unknown as string, photos: [], voucherNo: undefined, date: now(), createdAt: now(), closeId: undefined, demo: undefined }); nav('expense/' + c.id); }}><Copy size={16} /> {t('act.duplicate')}</button>
        <button className="btn danger-ghost" disabled={locked} onClick={async () => { if (await confirm(t('confirmDelete', { v: e.description + ' — ' + fmt.money(e.amount) }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('expenses', id); back(); toast(t('deleted'), { undo }); } }}><Trash2 size={16} /> {t('delete')}</button>
      </div>

      <Card title={t('cash.receiptPhotos')} icon={<Receipt size={18} />}>
        <PhotoStrip ids={e.photos} onChange={(p) => set({ photos: p })} />
        {!e.photos.length && <p className="small c-orange">{t('cash.photoHint')}</p>}
      </Card>

      <Card>
        <Field label={t('cash.amount')}><MoneyInput big value={e.amount} disabled={locked} onChange={(v) => v != null && v > 0 && set({ amount: v })} /></Field>
        <Field label={t('cash.what')}><input className="input" value={e.description} onChange={(x) => set({ description: x.target.value })} /></Field>
        <div className="grid2">
          <Field label={t('cash.qty')}><input className="input" inputMode="decimal" value={e.quantity ?? ''} onChange={(x) => set({ quantity: x.target.value ? Number(x.target.value.replace(',', '.')) || undefined : undefined })} /></Field>
          <Field label={t('cash.unit')}><SuggestInput value={e.unit} onChange={(v) => set({ unit: v })} options={['L', 'kg', 'u', 'm', 'boîte', 'carton']} /></Field>
        </div>
        <Field label={t('f.category')}>
          <select className="input" value={e.category} onChange={(x) => set({ category: x.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t('xc.' + c)}</option>)}</select>
        </Field>
        <div className="grid2">
          <Field label={t('f.date')}><DateTimeInput value={e.date} onChange={(v) => v && !locked && set({ date: v })} /></Field>
          <Field label={t('cash.forWhom')}><SuggestInput value={e.beneficiary} onChange={(v) => set({ beneficiary: v })} options={beneficiariesOf(d)} /></Field>
          <Field label={t('f.vehicle')}><Combo value={e.vehicleId} onChange={(v) => set({ vehicleId: v })} options={vehicleOpts(d)} /></Field>
        </div>
      </Card>

      <Card title={t('cash.supplierDoc')} icon={<Store size={18} />}>
        <div className="grid2">
          <Field label={t('cash.supplier')}><SuggestInput value={e.supplier} onChange={(v) => set({ supplier: v })} options={suppliersOf(d)} /></Field>
          <Field label={t('cash.supplierRef')}><input className="input" value={e.supplierRef || ''} onChange={(x) => set({ supplierRef: x.target.value })} placeholder="NIF / RC" /></Field>
        </div>
        <Field label={t('cash.docType')}><Chips small value={e.docType} onChange={(v) => set({ docType: v })} options={DOC_TYPES.map((x) => ({ v: x, label: t('doc.' + x) }))} /></Field>
        <Field label={t('cash.voucher')}><input className="input" value={e.voucherNo || ''} onChange={(x) => set({ voucherNo: x.target.value })} /></Field>
        {e.docType === 'none' && <p className="small c-orange">{t('cash.noDocHint')}</p>}
        <Toggle checked={e.fromCash} onChange={(v) => !locked && set({ fromCash: v })} label={t('cash.fromCash')} />
        <Field label={t('f.notes')}><textarea className="input" rows={2} value={e.notes || ''} onChange={(x) => set({ notes: x.target.value })} /></Field>
      </Card>
      <p className="small muted tc">{t('f.createdAt')}: {fmt.dt(stored.createdAt)} · <Wallet size={12} /> {stored.fromCash ? t('cash.fromCashShort') : t('cash.notFund')}</p>
    </Page>
  );
}
