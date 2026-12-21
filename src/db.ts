import Dexie, { type Table } from 'dexie';

/* ------------------------------------------------------------------ */
/*  Domain model — every record is plain JSON so it can be backed up,   */
/*  restored, or synced to a server (e.g. Supabase) later unchanged.    */
/* ------------------------------------------------------------------ */

export interface Hist { at: number; text: string }
interface Base { id: string; demo?: boolean }

export type TaskStatus = 'new' | 'todo' | 'doing' | 'waiting' | 'delegated' | 'blocked' | 'done' | 'cancelled';
export const TASK_STATUSES: TaskStatus[] = ['new', 'todo', 'doing', 'waiting', 'delegated', 'blocked', 'done', 'cancelled'];
export type Priority = 'critical' | 'high' | 'medium' | 'low';
export const PRIORITIES: Priority[] = ['critical', 'high', 'medium', 'low'];
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export const TASK_CATEGORIES = ['fleet', 'fuel', 'maintenance', 'parts', 'drivers', 'personnel', 'office', 'keys', 'admin', 'report', 'field', 'appointment', 'other'] as const;

export interface Task extends Base {
  code: string;
  title: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  deadline?: number;
  urgency: number; // 1..5
  impact: number; // 1..5  (operational impact)
  safety: boolean; // HSE / safety related
  priorityOverride?: Priority;
  category: string;
  requester?: string;
  assignee?: string; // R — responsible
  approver?: string; // A — approves
  informed?: string; // I — must be informed
  vehicleId?: string;
  person?: string; // related employee
  document?: string;
  estMinutes?: number;
  status: TaskStatus;
  notes?: string;
  nextAction?: string;
  followUpAt?: number;
  completedAt?: number;
  recurrence: Recurrence;
  dependsOn: string[];
  history: Hist[];
  sourceCallId?: string;
  sourceIncidentId?: string;
}

export type CallStatus = 'open' | 'in_progress' | 'delegated' | 'resolved';
export const CALL_STATUSES: CallStatus[] = ['open', 'in_progress', 'delegated', 'resolved'];
export type Urgency = 'low' | 'normal' | 'high' | 'critical';
export const URGENCIES: Urgency[] = ['low', 'normal', 'high', 'critical'];

export interface Call extends Base {
  code: string;
  kind: 'call' | 'request';
  callerName: string;
  phone?: string;
  at: number;
  subject: string;
  request?: string;
  vehicleId?: string;
  urgency: Urgency;
  requiredAction?: string;
  responsible?: string;
  callbackRequired: boolean;
  callbackAt?: number;
  status: CallStatus;
  notes?: string;
  taskId?: string;
  followUps: Hist[];
  resolvedAt?: number;
}

export type KeyStatus = 'with_me' | 'office' | 'driver' | 'manager' | 'awaiting_return' | 'lost' | 'archived';
export const KEY_STATUSES: KeyStatus[] = ['with_me', 'office', 'driver', 'manager', 'awaiting_return', 'lost', 'archived'];
export type KeyCategory = 'office' | 'room' | 'vehicle' | 'company' | 'personal';
export const KEY_CATEGORIES: KeyCategory[] = ['office', 'room', 'vehicle', 'company', 'personal'];

export interface KeyItem extends Base {
  code: string;
  category: KeyCategory;
  ownership: 'company' | 'personal';
  description: string;
  vehicleReg?: string;
  holder: string;
  location?: string;
  status: KeyStatus;
  receivedAt?: number;
  handedAt?: number;
  expectedReturnAt?: number;
  returnedAt?: number;
  notes?: string;
  updatedAt: number;
}

export type KeyAction = 'created' | 'received' | 'handover' | 'returned' | 'stored' | 'lost' | 'archived' | 'edited';
export interface KeyMove extends Base {
  keyId: string;
  at: number;
  action: KeyAction;
  from?: string;
  to?: string;
  expectedReturnAt?: number;
  notes?: string;
}

export type Availability = 'available' | 'busy' | 'mission' | 'absent';
export const AVAILABILITIES: Availability[] = ['available', 'busy', 'mission', 'absent'];
export interface Person extends Base {
  name: string;
  position?: string;
  role?: string;
  phone?: string;
  availability: Availability;
  responsibilities?: string;
  absenceUntil?: number;
  notes?: string;
}

export type VehicleStatus = 'available' | 'in_use' | 'maintenance' | 'breakdown' | 'immobilized';
export const VEHICLE_STATUSES: VehicleStatus[] = ['available', 'in_use', 'maintenance', 'breakdown', 'immobilized'];
export interface Vehicle extends Base {
  reg: string;
  type: string;
  driver?: string;
  status: VehicleStatus;
  mileage?: number;
  fuelLevel?: number; // %
  insuranceExpiry?: number;
  inspectionExpiry?: number;
  oilChangeDue?: number; // date
  oilChangeKm?: number; // km at which next oil change is due
  location?: string;
  problems?: string;
  notes?: string;
}

export type Severity = 'low' | 'medium' | 'high' | 'critical';
export const SEVERITIES: Severity[] = ['low', 'medium', 'high', 'critical'];
export type IncidentStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export const INCIDENT_STATUSES: IncidentStatus[] = ['open', 'in_progress', 'resolved', 'closed'];
export const INCIDENT_CATEGORIES = ['breakdown', 'fuel', 'key', 'driver_absence', 'delay', 'maintenance', 'part', 'admin', 'unavailable', 'conflict', 'hse', 'other'] as const;

export interface Incident extends Base {
  code: string;
  at: number;
  title: string;
  description?: string;
  location?: string;
  category: string;
  severity: Severity;
  safety: boolean;
  impact?: string;
  vehicleId?: string;
  people?: string;
  immediateAction?: string;
  responsible?: string;
  whys: string[];
  rootCause?: string;
  corrective?: string;
  preventive?: string;
  deadline?: number;
  status: IncidentStatus;
  resolvedAt?: number;
  history: Hist[];
}

export interface Note extends Base {
  at: number;
  text: string;
  kind: 'note' | 'reminder' | 'decision';
  remindAt?: number;
  done: boolean;
}

export interface Equipment extends Base { name: string; electronic: boolean; lastChargedAt?: number; order: number }
export interface ChecklistItem { id: string; label: string }
export interface Checklist extends Base { name: string; items: ChecklistItem[]; order: number }
export interface ChecklistState { id: string; checklistId: string; date: string; checked: string[] }

export interface DayPlan {
  date: string; // YYYY-MM-DD
  top3: string[];
  top3Done: boolean[];
  startChecks: string[];
  startDoneAt?: number;
  endChecks: string[];
  endDoneAt?: number;
  endNotes?: string;
}


/* ------------------------- Cash & expenses ------------------------- */
export const EXPENSE_CATEGORIES = ['fuel', 'parts', 'repair', 'lubricants', 'tyres', 'washing', 'office', 'food', 'water', 'transport', 'lodging', 'admin_fees', 'tools', 'cleaning', 'phone', 'other'] as const;
export type DocType = 'facture' | 'btc' | 'bl' | 'ticket' | 'bon_caisse' | 'none';
export const DOC_TYPES: DocType[] = ['facture', 'btc', 'bl', 'ticket', 'bon_caisse', 'none'];

/** One cash disbursement (pièce de caisse). */
export interface Expense extends Base {
  code: string; // N° de pièce, sequential: E-0001
  date: number;
  amount: number; // DA
  category: string;
  description: string; // what was bought
  quantity?: number;
  unit?: string;
  beneficiary?: string; // for whom (person / service)
  vehicleId?: string;
  supplier?: string; // from whom
  supplierRef?: string; // NIF / RC of supplier
  docType: DocType;
  voucherNo?: string; // N° bon / facture
  fromCash: boolean; // paid with the petty-cash fund
  photos: string[]; // attachment ids
  notes?: string;
  createdAt: number;
  closeId?: string; // locked by an arrêté de caisse
}

/** Money received for the fund (approvisionnement / avance). */
export interface CashIn extends Base {
  code: string; // F-0001
  date: number;
  amount: number;
  from: string; // who gave it (manager); for a return: who received the money back
  /** 'return' = remaining cash handed back (money OUT of the fund). Absent = funds received. */
  kind?: 'return';
  method: 'cash' | 'cheque' | 'transfer';
  reference?: string;
  note?: string;
  photos: string[];
  createdAt: number;
  closeId?: string;
}

/** Arrêté de caisse: reconciliation of a period. */
export interface CashClose extends Base {
  code: string; // AR-0001
  at: number;
  periodFrom: number;
  opening: number;
  received: number;
  returned?: number; // cash handed back during the period
  spent: number;
  theoretical: number;
  counted: number;
  gap: number; // counted - theoretical
  note?: string;
  expenseIds: string[];
  cashInIds: string[];
}

export interface Attachment { id: string; blob: Blob; mime: string; createdAt: number; demo?: boolean }

export interface Meta { key: string; value: unknown }
/** Last synced fingerprint of each record (device-local, never backed up). */
export interface SyncState { k: string; h: string }

class OpsDB extends Dexie {
  tasks!: Table<Task, string>;
  calls!: Table<Call, string>;
  keys!: Table<KeyItem, string>;
  keyMoves!: Table<KeyMove, string>;
  people!: Table<Person, string>;
  vehicles!: Table<Vehicle, string>;
  incidents!: Table<Incident, string>;
  notes!: Table<Note, string>;
  equipment!: Table<Equipment, string>;
  checklists!: Table<Checklist, string>;
  checklistStates!: Table<ChecklistState, string>;
  dayPlans!: Table<DayPlan, string>;
  meta!: Table<Meta, string>;
  expenses!: Table<Expense, string>;
  cashIns!: Table<CashIn, string>;
  cashCloses!: Table<CashClose, string>;
  attachments!: Table<Attachment, string>;
  syncState!: Table<SyncState, string>;

  constructor() {
    super('my-operations-os');
    this.version(1).stores({
      tasks: 'id, status, deadline, createdAt, completedAt',
      calls: 'id, status, at, callbackAt',
      keys: 'id, status, ownership',
      keyMoves: 'id, keyId, at',
      people: 'id, name',
      vehicles: 'id, reg',
      incidents: 'id, status, at',
      notes: 'id, at, kind',
      equipment: 'id',
      checklists: 'id',
      checklistStates: 'id, date',
      dayPlans: 'date',
      meta: 'key'
    });
    this.version(2).stores({
      expenses: 'id, date, category, closeId',
      cashIns: 'id, date, closeId',
      cashCloses: 'id, at',
      attachments: 'id'
    });
    this.version(3).stores({ syncState: 'k' });
  }
}

export const db = new OpsDB();

export const DATA_TABLES = ['tasks', 'calls', 'keys', 'keyMoves', 'people', 'vehicles', 'incidents', 'notes', 'equipment', 'checklists', 'checklistStates', 'dayPlans', 'meta', 'expenses', 'cashIns', 'cashCloses', 'attachments'] as const;
export type TableName = (typeof DATA_TABLES)[number];

export function uid(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  } catch { /* non-secure context */ }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/** Human readable sequential codes: T-0001, C-0001, K-0001, I-0001 */
export async function nextCode(prefix: string): Promise<string> {
  return db.transaction('rw', db.meta, async () => {
    const key = 'seq_' + prefix;
    const cur = ((await db.meta.get(key))?.value as number) || 0;
    await db.meta.put({ key, value: cur + 1 });
    return `${prefix}-${String(cur + 1).padStart(4, '0')}`;
  });
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const r = await db.meta.get(key);
  return r === undefined ? fallback : (r.value as T);
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });
