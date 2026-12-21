import { trace } from './trace';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  db, uid, nextCode, type Task, type TaskStatus, type Call, type KeyItem, type KeyAction, type Incident,
  type Person, type Vehicle, type Note, type Equipment, type Checklist, type ChecklistState, type DayPlan, type KeyMove,
  type Expense, type CashIn, type CashClose
} from './db';
import { nextOccurrence, now, dateKey } from './utils';

export interface Data {
  tasks: Task[];
  calls: Call[];
  keys: KeyItem[];
  keyMoves: KeyMove[];
  people: Person[];
  vehicles: Vehicle[];
  incidents: Incident[];
  notes: Note[];
  equipment: Equipment[];
  checklists: Checklist[];
  checklistStates: ChecklistState[];
  dayPlans: DayPlan[];
  expenses: Expense[];
  cashIns: CashIn[];
  cashCloses: CashClose[];
}

/** One live query over the whole (small, local) dataset. Re-renders on any change. */
export function useData(): Data | undefined {
  return useLiveQuery(async () => {
    const [tasks, calls, keys, keyMoves, people, vehicles, incidents, notes, equipment, checklists, checklistStates, dayPlans, expenses, cashIns, cashCloses] = await Promise.all([
      db.tasks.toArray(), db.calls.toArray(), db.keys.toArray(), db.keyMoves.toArray(), db.people.toArray(), db.vehicles.toArray(),
      db.incidents.toArray(), db.notes.toArray(), db.equipment.toArray(), db.checklists.toArray(), db.checklistStates.toArray(), db.dayPlans.toArray(),
      db.expenses.toArray(), db.cashIns.toArray(), db.cashCloses.toArray()
    ]);
    expenses.sort((a, b) => b.date - a.date || b.code.localeCompare(a.code));
    cashIns.sort((a, b) => b.date - a.date);
    cashCloses.sort((a, b) => b.at - a.at);
    people.sort((a, b) => a.name.localeCompare(b.name));
    vehicles.sort((a, b) => a.reg.localeCompare(b.reg));
    equipment.sort((a, b) => a.order - b.order);
    checklists.sort((a, b) => a.order - b.order);
    return { tasks, calls, keys, keyMoves, people, vehicles, incidents, notes, equipment, checklists, checklistStates, dayPlans, expenses, cashIns, cashCloses };
  }, []);
}

/* ------------------------------ Tasks ------------------------------ */

export async function createTask(p: Partial<Task> & { title: string }, histText = 'Créée'): Promise<Task> {
  trace('save: task');
  const t: Task = {
    id: uid(),
    code: await nextCode('T'),
    createdAt: now(),
    updatedAt: now(),
    urgency: 3,
    impact: 3,
    safety: false,
    category: 'other',
    status: 'todo',
    recurrence: 'none',
    dependsOn: [],
    history: [],
    ...p
  };
  t.history = [...(p.history || []), { at: now(), text: histText }];
  await db.tasks.put(t);
  return t;
}

export async function updateTask(id: string, patch: Partial<Task>, histText?: string) {
  const t = await db.tasks.get(id);
  if (!t) return;
  const n: Task = { ...t, ...patch, updatedAt: now() };
  if (histText) n.history = [...t.history, { at: now(), text: histText }];
  await db.tasks.put(n);
}

/** Change status; handles completion date and recurrence. Returns the created next occurrence, if any. */
export async function setTaskStatus(id: string, status: TaskStatus, label: string): Promise<Task | undefined> {
  const t = await db.tasks.get(id);
  if (!t || t.status === status) return;
  const patch: Partial<Task> = { status };
  if (status === 'done') patch.completedAt = now();
  else patch.completedAt = undefined;
  await updateTask(id, patch, label);
  if (status === 'done' && t.recurrence !== 'none') {
    const base = t.deadline ?? now();
    let next = nextOccurrence(base, t.recurrence);
    while (next < now()) next = nextOccurrence(next, t.recurrence);
    return createTask(
      { ...t, id: undefined as unknown as string, code: undefined as unknown as string, status: 'todo', deadline: next, completedAt: undefined, history: [], createdAt: now(), followUpAt: undefined, demo: t.demo },
      'Récurrence — créée depuis ' + t.code
    );
  }
}

/* ------------------------------ Calls ------------------------------ */

export async function createCall(p: Partial<Call> & { callerName: string; subject: string }): Promise<Call> {
  const c: Call = {
    id: uid(),
    code: await nextCode(p.kind === 'request' ? 'D' : 'C'),
    kind: 'call',
    at: now(),
    urgency: 'normal',
    callbackRequired: false,
    status: 'open',
    followUps: [],
    ...p
  };
  await db.calls.put(c);
  return c;
}
export async function updateCall(id: string, patch: Partial<Call>, follow?: string) {
  const c = await db.calls.get(id);
  if (!c) return;
  const n = { ...c, ...patch };
  if (follow) n.followUps = [...c.followUps, { at: now(), text: follow }];
  if (patch.status === 'resolved' && !c.resolvedAt) n.resolvedAt = now();
  if (patch.status && patch.status !== 'resolved') n.resolvedAt = undefined;
  await db.calls.put(n);
}

const URG_MAP: Record<Call['urgency'], number> = { low: 1, normal: 3, high: 4, critical: 5 };
export async function taskFromCall(c: Call): Promise<Task> {
  const t = await createTask(
    {
      title: c.subject,
      description: [c.request, c.requiredAction].filter(Boolean).join('\n'),
      requester: c.callerName,
      assignee: c.responsible,
      vehicleId: c.vehicleId,
      urgency: URG_MAP[c.urgency],
      impact: URG_MAP[c.urgency],
      deadline: c.callbackAt,
      sourceCallId: c.id,
      category: 'other'
    },
    'Créée depuis ' + c.code
  );
  await updateCall(c.id, { taskId: t.id, status: c.status === 'open' ? 'in_progress' : c.status }, 'Tâche ' + t.code);
  return t;
}

/* ------------------------------- Keys ------------------------------ */

export async function createKey(p: Partial<KeyItem> & { description: string }, me: string): Promise<KeyItem> {
  const k: KeyItem = {
    id: uid(),
    code: await nextCode('K'),
    category: 'office',
    ownership: 'company',
    holder: me,
    status: 'with_me',
    updatedAt: now(),
    receivedAt: now(),
    ...p
  };
  await db.keys.put(k);
  await logKey(k.id, 'created', { to: k.holder, notes: k.description, demo: k.demo });
  return k;
}

export async function logKey(keyId: string, action: KeyAction, p: Partial<KeyMove> = {}) {
  await db.keyMoves.put({ id: uid(), keyId, at: now(), action, ...p });
}

/**
 * Movement of a key. `me` = the user's own name (holder when the key is with me).
 *  handover → given to someone (driver / manager) with optional expected return
 *  received / returned → back with me
 *  stored → put back at the office key box
 */
export async function moveKey(
  k: KeyItem,
  action: 'handover' | 'received' | 'returned' | 'stored' | 'lost' | 'archived',
  opts: { to?: string; toRole?: 'driver' | 'manager'; expectedReturnAt?: number; notes?: string; location?: string },
  me: string
) {
  const at = now();
  const patch: Partial<KeyItem> = { updatedAt: at };
  let to = opts.to;
  if (action === 'handover') {
    Object.assign(patch, { status: opts.toRole === 'manager' ? 'manager' : 'driver', holder: opts.to || '?', handedAt: at, expectedReturnAt: opts.expectedReturnAt, returnedAt: undefined });
  } else if (action === 'received' || action === 'returned') {
    to = me;
    Object.assign(patch, { status: 'with_me', holder: me, receivedAt: at, returnedAt: action === 'returned' ? at : k.returnedAt, expectedReturnAt: undefined });
  } else if (action === 'stored') {
    to = opts.location || k.location || 'Bureau';
    Object.assign(patch, { status: 'office', holder: to, location: opts.location || k.location, returnedAt: KEY_WAS_OUT(k) ? at : k.returnedAt, expectedReturnAt: undefined });
  } else if (action === 'lost') {
    Object.assign(patch, { status: 'lost' });
  } else if (action === 'archived') {
    Object.assign(patch, { status: 'archived' });
  }
  await db.keys.update(k.id, patch);
  await logKey(k.id, action, { from: k.holder, to, expectedReturnAt: opts.expectedReturnAt, notes: opts.notes });
}
const KEY_WAS_OUT = (k: KeyItem) => ['driver', 'manager', 'awaiting_return'].includes(k.status);

/* ----------------------------- Incidents --------------------------- */

export async function createIncident(p: Partial<Incident> & { title: string }): Promise<Incident> {
  const i: Incident = {
    id: uid(),
    code: await nextCode('I'),
    at: now(),
    category: 'other',
    severity: 'medium',
    safety: false,
    whys: ['', '', '', '', ''],
    status: 'open',
    history: [{ at: now(), text: 'Déclaré' }],
    ...p
  };
  await db.incidents.put(i);
  return i;
}
export async function updateIncident(id: string, patch: Partial<Incident>, hist?: string) {
  const i = await db.incidents.get(id);
  if (!i) return;
  const n = { ...i, ...patch };
  if (hist) n.history = [...i.history, { at: now(), text: hist }];
  if ((patch.status === 'resolved' || patch.status === 'closed') && !i.resolvedAt) n.resolvedAt = now();
  if (patch.status === 'open' || patch.status === 'in_progress') n.resolvedAt = undefined;
  await db.incidents.put(n);
}

/* ------------------------------ Day plan --------------------------- */

export function emptyDay(date = dateKey()): DayPlan {
  return { date, top3: ['', '', ''], top3Done: [false, false, false], startChecks: [], endChecks: [] };
}
export async function patchDay(date: string, patch: Partial<DayPlan>) {
  const d = (await db.dayPlans.get(date)) || emptyDay(date);
  await db.dayPlans.put({ ...d, ...patch });
}

/* ------------------------------ Generic ---------------------------- */

type AnyTable = 'tasks' | 'calls' | 'keys' | 'people' | 'vehicles' | 'incidents' | 'notes' | 'equipment' | 'checklists' | 'expenses' | 'cashIns';
/** Delete a record and return an undo function that restores it (plus key moves for keys). */
export async function removeWithUndo(table: AnyTable, id: string): Promise<() => Promise<void>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tbl = (db as any)[table];
  const rec = await tbl.get(id);
  let moves: KeyMove[] = [];
  if (table === 'keys') {
    moves = await db.keyMoves.where('keyId').equals(id).toArray();
    await db.keyMoves.where('keyId').equals(id).delete();
  }
  let atts: import('./db').Attachment[] = [];
  if ((table === 'expenses' || table === 'cashIns') && rec?.photos?.length) {
    atts = (await db.attachments.bulkGet(rec.photos)).filter(Boolean) as import('./db').Attachment[];
    await db.attachments.bulkDelete(rec.photos);
  }
  await tbl.delete(id);
  return async () => {
    if (rec) await tbl.put(rec);
    if (moves.length) await db.keyMoves.bulkPut(moves);
    if (atts.length) await db.attachments.bulkPut(atts);
  };
}

export async function addNote(p: Partial<Note> & { text: string }) {
  const n: Note = { id: uid(), at: now(), kind: 'note', done: false, ...p };
  await db.notes.put(n);
  return n;
}

/** Propagate a person's new name to every record that references the old name. */
export async function renamePersonRefs(oldName: string, newName: string): Promise<number> {
  let n = 0;
  const fix = <T extends object>(rec: T, keys: (keyof T)[]) => {
    let changed = false;
    for (const k of keys) if (rec[k] === (oldName as unknown)) { (rec[k] as unknown) = newName; changed = true; }
    if (changed) n++;
    return changed;
  };
  await db.transaction('rw', [db.tasks, db.calls, db.keys, db.vehicles, db.incidents], async () => {
    for (const x of await db.tasks.toArray()) if (fix(x, ['assignee', 'requester', 'approver', 'informed', 'person'])) await db.tasks.put(x);
    for (const x of await db.calls.toArray()) if (fix(x, ['callerName', 'responsible'])) await db.calls.put(x);
    for (const x of await db.keys.toArray()) if (fix(x, ['holder'])) await db.keys.put(x);
    for (const x of await db.vehicles.toArray()) if (fix(x, ['driver'])) await db.vehicles.put(x);
    for (const x of await db.incidents.toArray()) if (fix(x, ['responsible'])) await db.incidents.put(x);
  });
  return n;
}

/* --------------------------- Cash & expenses ------------------------ */

export async function createExpense(p: Partial<Expense> & { amount: number; description: string }): Promise<Expense> {
  const e: Expense = {
    id: uid(), code: await nextCode('E'), date: now(), category: 'other', docType: 'ticket', fromCash: true, photos: [], createdAt: now(), ...p
  };
  await db.expenses.put(e);
  return e;
}
/** A fund movement that gives money back (restitution du reliquat). */
export const isReturn = (c: Pick<CashIn, 'kind'>) => c.kind === 'return';

export async function createCashIn(p: Partial<CashIn> & { amount: number; from: string }): Promise<CashIn> {
  const c: CashIn = { id: uid(), code: await nextCode(p.kind === 'return' ? 'RS' : 'F'), date: now(), method: 'cash', photos: [], createdAt: now(), ...p };
  await db.cashIns.put(c);
  return c;
}

/** Cash position. Balance = funds received − expenses paid from the fund + counting gaps recorded at arrêtés. */
export function cashPosition(d: Pick<Data, 'expenses' | 'cashIns' | 'cashCloses'>) {
  const received = d.cashIns.filter((c) => !isReturn(c)).reduce((s, c) => s + c.amount, 0);
  const returned = d.cashIns.filter(isReturn).reduce((s, c) => s + c.amount, 0);
  const spent = d.expenses.filter((e) => e.fromCash).reduce((s, e) => s + e.amount, 0);
  const gaps = d.cashCloses.reduce((s, c) => s + c.gap, 0);
  const last = d.cashCloses[0]; // sorted newest first
  const openExp = d.expenses.filter((e) => !e.closeId && e.fromCash);
  const openIns = d.cashIns.filter((c) => !c.closeId);
  const openSpent = openExp.reduce((s, e) => s + e.amount, 0);
  const openReceived = openIns.filter((c) => !isReturn(c)).reduce((s, c) => s + c.amount, 0);
  const openReturned = openIns.filter(isReturn).reduce((s, c) => s + c.amount, 0);
  const opening = last ? last.counted : 0;
  return {
    received, returned, spent, gaps,
    balance: Math.round((received - returned - spent + gaps) * 100) / 100,
    last, opening, openExp, openIns, openSpent, openReceived, openReturned,
    theoretical: Math.round((opening + openReceived - openReturned - openSpent) * 100) / 100,
    missing: d.expenses.filter((e) => !e.photos.length)
  };
}

/** Record an arrêté de caisse: locks every open movement and stores the counted cash. */
export async function closeCash(d: Data, counted: number, note?: string): Promise<CashClose> {
  const p = cashPosition(d);
  const c: CashClose = {
    id: uid(), code: await nextCode('AR'), at: now(),
    periodFrom: p.last?.at ?? Math.min(now(), ...p.openExp.map((e) => e.date), ...p.openIns.map((x) => x.date)),
    opening: p.opening, received: p.openReceived, returned: p.openReturned, spent: p.openSpent, theoretical: p.theoretical,
    counted, gap: Math.round((counted - p.theoretical) * 100) / 100, note,
    expenseIds: d.expenses.filter((e) => !e.closeId).map((e) => e.id), cashInIds: p.openIns.map((x) => x.id)
  };
  await db.transaction('rw', db.cashCloses, db.expenses, db.cashIns, async () => {
    await db.cashCloses.put(c);
    for (const id of c.expenseIds) await db.expenses.update(id, { closeId: c.id });
    for (const id of c.cashInIds) await db.cashIns.update(id, { closeId: c.id });
  });
  return c;
}

/** Cancel the most recent arrêté (unlocks its movements). */
export async function undoLastClose(d: Data) {
  const c = d.cashCloses[0];
  if (!c) return;
  await db.transaction('rw', db.cashCloses, db.expenses, db.cashIns, async () => {
    for (const id of c.expenseIds) await db.expenses.update(id, { closeId: undefined });
    for (const id of c.cashInIds) await db.cashIns.update(id, { closeId: undefined });
    await db.cashCloses.delete(c.id);
  });
}
