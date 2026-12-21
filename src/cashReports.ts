import type { Data } from './data';
import { cashPosition, isReturn } from './data';
import type { Fmt, T } from './i18n';
import type { Report, AnnexImage } from './export';
import type { CashClose, Expense } from './db';
import { attachmentForPdf } from './attachments';
import { dateKey, endOfDay, matches, startOfDay } from './utils';

export interface CashFilters {
  from: number;
  to: number;
  category?: string;
  vehicleId?: string;
  search?: string; // what / supplier / voucher / beneficiary
  onlyMissing?: boolean;
  cashOnly?: boolean;
}

export function filterExpenses(d: Data, f: CashFilters): Expense[] {
  const a = startOfDay(f.from), b = endOfDay(f.to);
  const reg = (id?: string) => d.vehicles.find((v) => v.id === id)?.reg;
  return d.expenses
    .filter((e) => e.date >= a && e.date <= b)
    .filter((e) => !f.category || e.category === f.category)
    .filter((e) => !f.vehicleId || e.vehicleId === f.vehicleId)
    .filter((e) => !f.onlyMissing || !e.photos.length)
    .filter((e) => !f.cashOnly || e.fromCash)
    .filter((e) => !f.search || matches(f.search, e.code, e.description, e.supplier, e.supplierRef, e.voucherNo, e.beneficiary, e.notes, reg(e.vehicleId)))
    .sort((x, y) => x.date - y.date || x.code.localeCompare(y.code));
}

const sum = (l: { amount: number }[]) => Math.round(l.reduce((s, x) => s + x.amount, 0) * 100) / 100;

function expenseRows(d: Data, list: Expense[], t: T, fmt: Fmt) {
  const reg = (id?: string) => d.vehicles.find((v) => v.id === id)?.reg || '';
  return list.map((e) => [
    e.code, fmt.date(e.date), e.description + (e.quantity ? ` (${e.quantity}${e.unit ? ' ' + e.unit : ''})` : ''), t('xc.' + e.category),
    e.supplier || '', (e.voucherNo ? t('doc.' + e.docType) + ' ' + e.voucherNo : t('doc.' + e.docType)), e.beneficiary || '', reg(e.vehicleId),
    fmt.money(e.amount), e.photos.length ? t('cash.yesPhotos', { n: e.photos.length }) : t('cash.noProof')
  ]);
}
const expenseCols = (t: T) => [t('cash.piece'), t('f.date'), t('cash.what'), t('f.category'), t('cash.supplier'), t('cash.voucher'), t('cash.forWhom'), t('f.vehicle'), t('cash.amount'), t('cash.proof')];

function byCategory(list: Expense[], t: T, fmt: Fmt) {
  const total = sum(list);
  const m = new Map<string, Expense[]>();
  for (const e of list) m.set(e.category, [...(m.get(e.category) || []), e]);
  return [...m.entries()].sort((a, b) => sum(b[1]) - sum(a[1])).map(([c, l]) => [t('xc.' + c), l.length, fmt.money(sum(l)), total ? Math.round((sum(l) / total) * 100) + ' %' : '—']);
}

/** État des dépenses (statement) for a period with filters. */
export function expenseStatement(d: Data, f: CashFilters, t: T, fmt: Fmt, me: string): Report {
  const list = filterExpenses(d, f);
  const a = startOfDay(f.from), b = endOfDay(f.to);
  const moves = d.cashIns.filter((c) => c.date >= a && c.date <= b);
  const ins = moves.filter((c) => !isReturn(c)), rets = moves.filter(isReturn);
  const pos = cashPosition(d);
  const byDay = new Map<string, Expense[]>();
  for (const e of list) byDay.set(dateKey(e.date), [...(byDay.get(dateKey(e.date)) || []), e]);
  const period = dateKey(f.from) === dateKey(f.to) ? fmt.dateLong(f.from) : `${fmt.date(f.from)} → ${fmt.date(f.to)}`;
  return {
    title: t('rk.expenses'),
    subtitle: `${period} · ${me} · ${t('app.name')}`,
    summary: [
      [t('cash.count'), list.length],
      [t('cash.totalSpent'), fmt.money(sum(list))],
      [t('cash.paidFromFund'), fmt.money(sum(list.filter((e) => e.fromCash)))],
      [t('cash.paidOther'), fmt.money(sum(list.filter((e) => !e.fromCash)))],
      [t('cash.receivedPeriod'), fmt.money(sum(ins))],
      ...(rets.length ? [[t('cash.returnedPeriod'), fmt.money(sum(rets))] as [string, string]] : []),
      [t('cash.missingProof'), list.filter((e) => !e.photos.length).length],
      [t('cash.balanceNow'), fmt.money(pos.balance)]
    ],
    sections: [
      { heading: t('cash.expenses'), columns: expenseCols(t), rows: expenseRows(d, list, t, fmt), foot: ['', '', t('rep.total'), '', '', '', '', '', fmt.money(sum(list)), ''] },
      { heading: t('cash.byCategory'), columns: [t('f.category'), t('cash.count'), t('cash.amount'), '%'], rows: byCategory(list, t, fmt) },
      { heading: t('cash.byDay'), columns: [t('f.date'), t('cash.count'), t('cash.amount')], rows: [...byDay.entries()].map(([k, l]) => [fmt.date(l[0].date), l.length, fmt.money(sum(l))]) },
      { heading: t('cash.fundsReceived'), columns: [t('cash.piece'), t('f.date'), t('cash.givenBy'), t('cash.method'), t('cash.reference'), t('cash.amount')], rows: ins.sort((x, y) => x.date - y.date).map((c) => [c.code, fmt.date(c.date), c.from, t('pm.' + c.method), c.reference || '', fmt.money(c.amount)]) },
      ...(rets.length ? [{ heading: t('cash.returns'), columns: [t('cash.piece'), t('f.date'), t('cash.returnTo'), t('cash.method'), t('cash.reference'), t('cash.amount')], rows: rets.sort((x, y) => x.date - y.date).map((c) => [c.code, fmt.date(c.date), c.from, t('pm.' + c.method), c.reference || '', '− ' + fmt.money(c.amount)]) }] : [])
    ],
    signatures: [t('sig.prepared') + (me ? ' : ' + me : ''), t('sig.checked'), t('sig.approved')]
  };
}

/** Livre de caisse: every movement of the fund in order, with the running balance. */
export function cashBook(d: Data, f: CashFilters, t: T, fmt: Fmt, me: string): Report {
  const a = startOfDay(f.from), b = endOfDay(f.to);
  type Mv = { at: number; code: string; label: string; inn: number; out: number };
  const all: Mv[] = [
    ...d.cashIns.map((c) => isReturn(c)
      ? { at: c.date, code: c.code, label: `${t('cash.returnLine')} ${c.from}${c.reference ? ' — ' + c.reference : ''}`, inn: 0, out: c.amount }
      : { at: c.date, code: c.code, label: `${t('cash.fundFrom')} ${c.from}${c.reference ? ' — ' + c.reference : ''}`, inn: c.amount, out: 0 }),
    ...d.expenses.filter((e) => e.fromCash).map((e) => ({ at: e.date, code: e.code, label: `${e.description}${e.supplier ? ' — ' + e.supplier : ''}${e.voucherNo ? ' (' + e.voucherNo + ')' : ''}`, inn: 0, out: e.amount })),
    ...d.cashCloses.filter((c) => c.gap).map((c) => ({ at: c.at, code: c.code, label: t('cash.gapLine'), inn: c.gap > 0 ? c.gap : 0, out: c.gap < 0 ? -c.gap : 0 }))
  ].sort((x, y) => x.at - y.at || x.code.localeCompare(y.code));
  let bal = 0;
  for (const m of all) if (m.at < a) bal += m.inn - m.out;
  const opening = bal;
  const rows: (string | number)[][] = [['', fmt.date(a), t('cash.opening'), '', '', fmt.money(opening)]];
  let tin = 0, tout = 0;
  for (const m of all.filter((m) => m.at >= a && m.at <= b)) {
    bal += m.inn - m.out; tin += m.inn; tout += m.out;
    rows.push([m.code, fmt.date(m.at), m.label, m.inn ? fmt.money(m.inn) : '', m.out ? fmt.money(m.out) : '', fmt.money(bal)]);
  }
  return {
    title: t('rk.cashbook'),
    subtitle: `${fmt.date(a)} → ${fmt.date(b)} · ${me} · ${t('app.name')}`,
    summary: [[t('cash.opening'), fmt.money(opening)], [t('cash.in'), fmt.money(tin)], [t('cash.out'), fmt.money(tout)], [t('cash.closingBal'), fmt.money(bal)]],
    sections: [{ heading: t('rk.cashbook'), columns: [t('cash.piece'), t('f.date'), t('cash.label'), t('cash.in'), t('cash.out'), t('cash.balance')], rows, foot: ['', '', t('rep.total'), fmt.money(tin), fmt.money(tout), fmt.money(bal)] }],
    signatures: [t('sig.prepared') + (me ? ' : ' + me : ''), t('sig.checked')]
  };
}

/** Arrêté de caisse + demande de réapprovisionnement. */
export function closeReport(d: Data, c: CashClose, t: T, fmt: Fmt, me: string, float: number): Report {
  const list = d.expenses.filter((e) => c.expenseIds.includes(e.id)).sort((a, b) => a.date - b.date);
  const ins = d.cashIns.filter((x) => c.cashInIds.includes(x.id));
  const replenish = float > 0 ? Math.max(0, float - c.counted) : c.spent;
  return {
    title: t('cash.closeTitle') + ' ' + c.code,
    subtitle: `${fmt.date(c.periodFrom)} → ${fmt.dt(c.at)} · ${me} · ${t('app.name')}`,
    summary: [
      [t('cash.opening'), fmt.money(c.opening)],
      [t('cash.in'), fmt.money(c.received)],
      ...(c.returned ? [[t('cash.returned'), fmt.money(c.returned)] as [string, string]] : []),
      [t('cash.out'), fmt.money(c.spent)],
      [t('cash.theoretical'), fmt.money(c.theoretical)],
      [t('cash.counted'), fmt.money(c.counted)],
      [t('cash.gap'), fmt.money(c.gap) + (c.gap ? (c.gap < 0 ? ' (' + t('cash.shortage') + ')' : ' (' + t('cash.surplus') + ')') : '')],
      [t('cash.missingProof'), list.filter((e) => !e.photos.length).length],
      [t('cash.replenishAsk'), fmt.money(replenish)],
      ...(c.note ? [[t('f.notes'), c.note] as [string, string]] : [])
    ],
    sections: [
      { heading: t('cash.expenses'), columns: expenseCols(t), rows: expenseRows(d, list, t, fmt), foot: ['', '', t('rep.total'), '', '', '', '', '', fmt.money(sum(list)), ''] },
      { heading: t('cash.byCategory'), columns: [t('f.category'), t('cash.count'), t('cash.amount'), '%'], rows: byCategory(list, t, fmt) },
      { heading: t('cash.fundsReceived'), columns: [t('cash.piece'), t('f.date'), t('cash.givenBy'), t('cash.amount')], rows: ins.map((x) => [x.code, fmt.date(x.date), (isReturn(x) ? t('cash.returnLine') + ' ' : '') + x.from, (isReturn(x) ? '− ' : '') + fmt.money(x.amount)]) }
    ],
    signatures: [t('sig.custodian') + (me ? ' : ' + me : ''), t('sig.checked'), t('sig.approved')]
  };
}

/** Adds the receipt photos of the listed expenses as an annex (PDF / print). */
export async function withAnnex(r: Report, list: Expense[], t: T, fmt: Fmt): Promise<Report> {
  const annex: AnnexImage[] = [];
  for (const e of list) {
    for (let i = 0; i < e.photos.length; i++) {
      const im = await attachmentForPdf(e.photos[i]);
      if (im) annex.push({ ...im, caption: `${e.code} · ${fmt.date(e.date)} · ${e.description} · ${e.supplier || ''} ${e.voucherNo ? '· ' + e.voucherNo : ''} · ${fmt.money(e.amount)}${e.photos.length > 1 ? ` (${i + 1}/${e.photos.length})` : ''}` });
    }
  }
  return annex.length ? { ...r, annex, annexTitle: t('cash.annex') } : r;
}
