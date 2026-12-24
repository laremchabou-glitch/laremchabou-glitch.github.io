import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, PhoneCall, MessageSquare, ShieldAlert, KeyRound, StickyNote, BellRing, Star, X, Wallet, Mic, Square } from 'lucide-react';
import { listen, micPermission, parseUtterance, speechSupported, type Listening, type Parsed } from '../voice';
import { Sparkles } from 'lucide-react';
import { useApp, type CaptureType } from '../store';
import type { Data } from '../data';
import { addNote, createCall, createExpense, createIncident, createTask, moveKey } from '../data';
import { MoneyInput, PhotoStrip, suppliersOf, beneficiariesOf } from './Cash';
import { db, getMeta, setMeta, EXPENSE_CATEGORIES, type Severity, type Urgency, type DocType } from '../db';
import { Chips, Combo, Field, PersonInput, Sheet, Toggle, DateTimeInput, vehicleOpts } from '../ui';
import { addDays, atTime, HOUR, MIN, now } from '../utils';

const TYPES: { v: CaptureType; icon: typeof CheckSquare }[] = [
  { v: 'task', icon: CheckSquare },
  { v: 'call', icon: PhoneCall },
  { v: 'request', icon: MessageSquare },
  { v: 'incident', icon: ShieldAlert },
  { v: 'key', icon: KeyRound },
  { v: 'expense', icon: Wallet },
  { v: 'note', icon: StickyNote },
  { v: 'reminder', icon: BellRing }
];

const BUILTIN_TEMPLATES: Record<CaptureType, string[]> = {
  task: ['tpl.fuel', 'tpl.oil', 'tpl.part', 'tpl.report', 'tpl.docs'],
  call: ['tpl.vehicleReq', 'tpl.keyReq', 'tpl.breakdownCall', 'tpl.info'],
  request: ['tpl.vehicleReq', 'tpl.keyReq', 'tpl.fuelReq', 'tpl.docReq'],
  incident: ['ic.breakdown', 'ic.fuel', 'ic.key', 'ic.driver_absence', 'ic.delay'],
  key: [],
  expense: ['tpl.fuelBuy', 'tpl.water', 'tpl.office', 'tpl.wash', 'tpl.partsBuy'],
  note: [],
  reminder: ['tpl.callBack', 'tpl.checkDelivery', 'tpl.chargeDevices']
};

type When = 'none' | '30m' | '1h' | '2h' | 'today' | 'tomorrow' | 'week' | 'custom';
function resolveWhen(w: When, custom?: number): number | undefined {
  const n = now();
  switch (w) {
    case '30m': return n + 30 * MIN;
    case '1h': return n + HOUR;
    case '2h': return n + 2 * HOUR;
    case 'today': return Math.max(atTime(n, 16, 0), n + 30 * MIN);
    case 'tomorrow': return atTime(addDays(n, 1), 9, 0);
    case 'week': return atTime(addDays(n, 3), 12, 0);
    case 'custom': return custom;
    default: return undefined;
  }
}

export function QuickCapture({ d }: { d: Data }) {
  const { t, capture, closeCapture, toast, nav, s } = useApp();
  const [type, setType] = useState<CaptureType>('task');
  const [text, setText] = useState('');
  const [when, setWhen] = useState<When>('none');
  const [custom, setCustom] = useState<number>();
  const [level, setLevel] = useState<Urgency>('normal');
  const [safety, setSafety] = useState(false);
  const [vehicleId, setVehicleId] = useState<string>();
  const [caller, setCaller] = useState('');
  const [phone, setPhone] = useState('');
  const [callback, setCallback] = useState(false);
  const [location, setLocation] = useState('');
  const [keyId, setKeyId] = useState<string>();
  const [keyAction, setKeyAction] = useState<'handover' | 'received' | 'stored'>('handover');
  const [person, setPerson] = useState('');
  const [decision, setDecision] = useState(false);
  const [more, setMore] = useState(false);
  const [custTpl, setCustTpl] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [amount, setAmount] = useState<number>();
  const [xcat, setXcat] = useState('fuel');
  const [supplier, setSupplier] = useState('');
  const [voucher, setVoucher] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [benef, setBenef] = useState('');
  const [fromCash, setFromCash] = useState(true);
  const [docType, setDocType] = useState<DocType>('ticket');
  // voice capture
  const [vLang, setVLang] = useState(() => { try { return localStorage.getItem('ops-voice-lang') || 'ar-DZ'; } catch { return 'ar-DZ'; } });
  const [heard, setHeard] = useState<string | null>(null);
  const [vMsg, setVMsg] = useState('');
  const rec = useRef<Listening | null>(null);
  const pendingAt = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!capture) return;
    setType(capture.type || 'task');
    setText(capture.text || '');
    setWhen('none'); setCustom(undefined); setLevel('normal'); setSafety(false); setVehicleId(undefined);
    setCaller(''); setPhone(''); setCallback(false); setLocation(''); setKeyId(capture.keyId); setKeyAction('handover'); setPerson(''); setDecision(false); setMore(false);
    setAmount(undefined); setXcat('fuel'); setSupplier(''); setVoucher(''); setPhotos([]); setBenef(''); setFromCash(true); setDocType(d.expenses[0]?.docType && d.expenses[0].docType !== 'none' ? d.expenses[0].docType : 'ticket');
    void getMeta<Record<string, string[]>>('templates', {}).then(setCustTpl);
    setHeard(null); setVMsg('');
    return () => { rec.current?.stop(); rec.current = null; };
  }, [capture]);

  useEffect(() => {
    if (pendingAt.current) { setWhen('custom'); setCustom(pendingAt.current); pendingAt.current = undefined; if (type === 'call') setCallback(true); return; }
    // sensible default per type
    if (type === 'reminder') setWhen('1h');
    else if (type === 'call') { setCallback(true); setWhen('1h'); }
    else setWhen('none');
  }, [type]);

  const keyOpts = useMemo(() => d.keys.filter((k) => k.status !== 'archived').map((k) => ({ id: k.id, label: k.description, sub: `${k.code} · ${t('ks.' + k.status)} · ${k.holder}` })), [d.keys, t]);
  const applyVoice = (p: Parsed) => {
    if (p.at) { if (p.type === type) { setWhen('custom'); setCustom(p.at); } else pendingAt.current = p.at; }
    setType(p.type);
    setText(p.text);
    if (p.type === 'expense') {
      if (p.amount) setAmount(p.amount);
      if (p.supplier) setSupplier(p.supplier);
      if (p.beneficiary) setBenef(p.beneficiary);
      if (p.category) setXcat(p.category);
    }
    if (p.type === 'call') { setCaller(p.caller || ''); setCallback(true); }
    const bits = [t('qc.' + p.type), p.amount ? p.amount.toLocaleString('fr-FR') + ' DA' : '', p.supplier || '', p.caller || '', p.at ? new Date(p.at).toLocaleString(s.lang === 'ar' ? 'ar-DZ' : 'fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean);
    setVMsg(t('vc.understood', { v: bits.join(' · ') }));
  };
  const startVoice = async () => {
    if (rec.current) { rec.current.stop(); return; }
    setVMsg(''); setHeard('');
    const denied = await micPermission();
    if (denied) { setHeard(null); setVMsg(t('vc.denied') + ' (' + denied + ')\n' + t('vc.keyboard')); return; }
    const l = listen(vLang, setHeard);
    rec.current = l;
    try { applyVoice(parseUtterance(await l.done)); }
    catch (e) {
      const c = (e as Error).message;
      const msg = c === 'not-allowed' || c === 'service-not-allowed' ? 'vc.denied' : c === 'network' ? 'vc.network' : c === 'unsupported' ? 'vc.unsupported' : 'vc.noSpeech';
      setVMsg(t(msg) + ' (' + c + ')\n' + t('vc.keyboard'));
    } finally { rec.current = null; setHeard(null); }
  };
  /** Fill the form from the sentence in the text box (typed, or dictated with the keyboard's microphone). */
  const fillFromText = () => { if (text.trim()) applyVoice(parseUtterance(text)); };
  const setVoiceLang = (v: string) => { setVLang(v); try { localStorage.setItem('ops-voice-lang', v); } catch { /* ignore */ } };

  if (!capture) return null;

  const needsText = type !== 'key';
  const canSave = !saving && (type === 'key' ? !!keyId && (keyAction !== 'handover' || !!person.trim()) : type === 'expense' ? !!amount && amount > 0 && !!text.trim() : !!text.trim());
  const urgN = { low: 1, normal: 3, high: 4, critical: 5 }[level];
  const sevMap: Record<Urgency, Severity> = { low: 'low', normal: 'medium', high: 'high', critical: 'critical' };

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      const title = text.trim();
      const due = resolveWhen(when, custom);
      let undo: () => Promise<void>;
      if (type === 'expense') {
        const x = await createExpense({ amount: amount!, description: title, category: xcat, supplier: supplier.trim() || undefined, voucherNo: voucher.trim() || undefined, docType, photos, beneficiary: benef.trim() || undefined, vehicleId, fromCash });
        undo = async () => { await db.expenses.delete(x.id); await db.attachments.bulkDelete(x.photos); };
      } else if (type === 'task') {
        const x = await createTask({ title, deadline: due, urgency: urgN, impact: Math.max(3, urgN), safety, vehicleId, status: 'new' }, t('hist.created'));
        undo = () => db.tasks.delete(x.id);
      } else if (type === 'call' || type === 'request') {
        const c = await createCall({
          kind: type, callerName: caller.trim() || t('unknownCaller'), phone: phone.trim() || undefined, subject: title.split('\n')[0].slice(0, 80), request: title,
          urgency: level, vehicleId, callbackRequired: callback, callbackAt: callback ? due ?? now() + HOUR : undefined
        });
        undo = () => db.calls.delete(c.id);
      } else if (type === 'incident') {
        const i = await createIncident({ title, severity: sevMap[level], safety, vehicleId, location: location || undefined, deadline: due });
        undo = () => db.incidents.delete(i.id);
      } else if (type === 'key') {
        const k = d.keys.find((k) => k.id === keyId)!;
        const before = { ...k };
        const movesBefore = (await db.keyMoves.where('keyId').equals(k.id).toArray()).map((m) => m.id);
        await moveKey(k, keyAction, { to: person.trim(), toRole: 'driver', expectedReturnAt: keyAction === 'handover' ? due : undefined, notes: title || undefined }, s.name || t('me'));
        undo = async () => {
          await db.keys.put(before);
          const all = await db.keyMoves.where('keyId').equals(k.id).toArray();
          await db.keyMoves.bulkDelete(all.filter((m) => !movesBefore.includes(m.id)).map((m) => m.id));
        };
      } else {
        const n = await addNote({ text: title, kind: type === 'reminder' ? 'reminder' : decision ? 'decision' : 'note', remindAt: type === 'reminder' ? due ?? now() + HOUR : undefined });
        undo = () => db.notes.delete(n.id);
      }
      closeCapture();
      toast(t('saved'), { undo });
    } finally {
      setSaving(false);
    }
  }

  const tpls = [...BUILTIN_TEMPLATES[type].map((k) => t(k)), ...(custTpl[type] || [])];
  const saveTpl = async () => {
    const v = text.trim();
    if (!v) return;
    const n = { ...custTpl, [type]: Array.from(new Set([...(custTpl[type] || []), v])) };
    setCustTpl(n); await setMeta('templates', n); toast(t('tplSaved'));
  };
  const delTpl = async (v: string) => {
    const n = { ...custTpl, [type]: (custTpl[type] || []).filter((x) => x !== v) };
    setCustTpl(n); await setMeta('templates', n);
  };

  const whenOpts: { v: When; label: string }[] =
    type === 'reminder' || type === 'call' || type === 'request'
      ? [{ v: '30m', label: '+30 min' }, { v: '1h', label: '+1 h' }, { v: '2h', label: '+2 h' }, { v: 'today', label: t('w.today') }, { v: 'tomorrow', label: t('w.tomorrow') }, { v: 'custom', label: t('w.custom') }]
      : [{ v: 'none', label: t('w.none') }, { v: '1h', label: '+1 h' }, { v: 'today', label: t('w.today') }, { v: 'tomorrow', label: t('w.tomorrow') }, { v: 'week', label: t('w.week') }, { v: 'custom', label: t('w.custom') }];

  return (
    <Sheet
      open
      onClose={closeCapture}
      title={t('qc.title')}
      footer={
        <div className="row gap">
          <button className="btn" onClick={closeCapture}>{t('cancel')}</button>
          <button className="btn primary grow big" disabled={!canSave} onClick={save}>{t('save')}</button>
        </div>
      }
    >
      {speechSupported() && (
        <div className="voice-row">
          <button type="button" className={'btn voice-btn' + (heard != null ? ' on' : '')} onClick={() => void startVoice()}>
            {heard != null ? <Square size={18} /> : <Mic size={18} />} {heard != null ? t('vc.stop') : t('vc.dictate')}
          </button>
          <Chips small value={vLang} onChange={setVoiceLang} options={[{ v: 'ar-DZ', label: 'العربية' }, { v: 'fr-FR', label: 'Français' }]} />
        </div>
      )}
      {heard != null && <div className="voice-live" dir="auto"><span className="voice-dot" /> {heard || t('vc.listening')}</div>}
      {heard == null && vMsg && <div className="voice-msg small" dir="auto" style={{ whiteSpace: 'pre-line' }}>{vMsg}</div>}
      <div className="qc-types">
        {TYPES.map(({ v, icon: I }) => (
          <button key={v} className={'qc-type' + (type === v ? ' on' : '')} onClick={() => setType(v)}>
            <I size={20} />
            <span>{t('qc.' + v)}</span>
          </button>
        ))}
      </div>

      {type === 'key' && (
        <>
          <Field label={t('f.key')}>
            <Combo value={keyId} onChange={setKeyId} options={keyOpts} placeholder={t('qc.chooseKey')} />
          </Field>
          <Chips value={keyAction} onChange={setKeyAction} options={[{ v: 'handover', label: t('ka.handover') }, { v: 'received', label: t('ka.received') }, { v: 'stored', label: t('ka.stored') }]} />
          {keyAction === 'handover' && (
            <>
              <Field label={t('f.to')}><PersonInput value={person} onChange={setPerson} data={d} placeholder={t('qc.whoKey')} /></Field>
              <Field label={t('f.expectedReturn')}>
                <Chips small value={when} onChange={setWhen} options={[{ v: 'none', label: t('w.none') }, { v: '1h', label: '+1 h' }, { v: '2h', label: '+2 h' }, { v: 'today', label: t('w.today') }, { v: 'tomorrow', label: t('w.tomorrow') }, { v: 'custom', label: t('w.custom') }]} />
              </Field>
              {when === 'custom' && <DateTimeInput value={custom} onChange={setCustom} />}
            </>
          )}
        </>
      )}

      {(type === 'call' || type === 'request') && (
        <div className="grid2">
          <Field label={t('f.caller')}><PersonInput value={caller} onChange={(v) => { setCaller(v); const p = d.people.find((p) => p.name === v); if (p?.phone && !phone) setPhone(p.phone); }} data={d} /></Field>
          <Field label={t('f.phone')}><input className="input" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        </div>
      )}

      {type === 'expense' && (
        <Field label={t('cash.amount') + ' *'}><MoneyInput big autoFocus value={amount} onChange={setAmount} /></Field>
      )}

      <Field label={needsText ? t('qc.what.' + type) : t('f.notes')}>
        <textarea
          className="input"
          rows={type === 'note' ? 4 : 2}
          autoFocus={type !== 'key' && type !== 'expense'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save(); }}
          placeholder={t('qc.ph.' + type)}
        />
      </Field>
      {needsText && text.trim().length > 6 && (
        <button type="button" className="btn small fill-btn" onClick={fillFromText}><Sparkles size={15} /> {t('vc.fill')}</button>
      )}

      {tpls.length > 0 && (
        <div className="tpl-row">
          {tpls.map((v) => (
            <span key={v} className="tpl">
              <button type="button" onClick={() => setText(text && !text.endsWith(' ') ? v + ' — ' + text : v + ' ')}>{v}</button>
              {(custTpl[type] || []).includes(v) && <button type="button" className="tpl-x" aria-label={t('delete')} onClick={() => delTpl(v)}><X size={12} /></button>}
            </span>
          ))}
          {text.trim() && <button type="button" className="tpl add" onClick={saveTpl}><Star size={12} /> {t('qc.saveTpl')}</button>}
        </div>
      )}
      {!tpls.length && text.trim() && type !== 'key' && <button type="button" className="tpl add" onClick={saveTpl}><Star size={12} /> {t('qc.saveTpl')}</button>}

      {type === 'expense' && (
        <>
          <Field label={t('f.category')}>
            <select className="input" value={xcat} onChange={(e) => setXcat(e.target.value)}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t('xc.' + c)}</option>)}</select>
          </Field>
          <div className="grid2">
            <Field label={t('cash.supplier')}><input className="input" list="qc-suppliers" value={supplier} onChange={(e) => setSupplier(e.target.value)} autoComplete="off" /><datalist id="qc-suppliers">{suppliersOf(d).map((x) => <option key={x} value={x} />)}</datalist></Field>
            <Field label={t('cash.voucher')}><input className="input" value={voucher} onChange={(e) => setVoucher(e.target.value)} /></Field>
          </div>
          <Chips small value={docType} onChange={setDocType} options={(['facture', 'btc', 'bl', 'ticket', 'none'] as DocType[]).map((x) => ({ v: x, label: t('doc.' + x) }))} />
          <Field label={t('cash.receiptPhotos')}><PhotoStrip ids={photos} onChange={setPhotos} /></Field>
          <button type="button" className="link-btn" onClick={() => setMore(!more)}>{more ? t('lessDetails') : t('moreDetails')}</button>
          {more && (
            <div className="grid2">
              <Field label={t('cash.forWhom')}><input className="input" list="qc-benef" value={benef} onChange={(e) => setBenef(e.target.value)} autoComplete="off" /><datalist id="qc-benef">{beneficiariesOf(d).map((x) => <option key={x} value={x} />)}</datalist></Field>
              <Field label={t('f.vehicle')}><Combo value={vehicleId} onChange={setVehicleId} options={vehicleOpts(d)} /></Field>
              <Toggle checked={fromCash} onChange={setFromCash} label={t('cash.fromCash')} />
            </div>
          )}
        </>
      )}

      {(type === 'task' || type === 'call' || type === 'request' || type === 'incident') && (
        <Field label={type === 'incident' ? t('f.severity') : t('f.urgency')}>
          <Chips value={level} onChange={setLevel} options={[{ v: 'low', label: t('ur.low') }, { v: 'normal', label: t('ur.normal') }, { v: 'high', label: t('ur.high'), tone: 'orange' }, { v: 'critical', label: t('ur.critical'), tone: 'red' }]} />
        </Field>
      )}

      {(type === 'call' || type === 'request') && <Toggle checked={callback} onChange={setCallback} label={t('f.callbackRequired')} />}

      {(type === 'task' || type === 'reminder' || type === 'incident' || ((type === 'call' || type === 'request') && callback)) && (
        <Field label={type === 'reminder' ? t('f.remindAt') : type === 'task' ? t('f.deadline') : type === 'incident' ? t('f.resolutionDeadline') : t('f.callbackAt')}>
          <Chips small value={when} onChange={setWhen} options={whenOpts} />
        </Field>
      )}
      {when === 'custom' && type !== 'key' && <DateTimeInput value={custom} onChange={setCustom} />}

      {type === 'note' && <Toggle checked={decision} onChange={setDecision} label={t('qc.isDecision')} />}

      {(type === 'task' || type === 'incident' || type === 'call' || type === 'request') && (
        <>
          <button type="button" className="link-btn" onClick={() => setMore(!more)}>{more ? t('lessDetails') : t('moreDetails')}</button>
          {more && (
            <div className="grid2">
              <Field label={t('f.vehicle')}><Combo value={vehicleId} onChange={setVehicleId} options={vehicleOpts(d)} /></Field>
              {(type === 'task' || type === 'incident') && <Toggle checked={safety} onChange={setSafety} label={t('f.safety')} />}
              {type === 'incident' && <Field label={t('f.location')}><input className="input" value={location} onChange={(e) => setLocation(e.target.value)} /></Field>}
            </div>
          )}
        </>
      )}
      <p className="hint">{t('qc.hint')} <button className="link-btn" onClick={() => { closeCapture(); nav(type === 'expense' ? 'cash' : type === 'key' ? 'keys' : type === 'note' || type === 'reminder' ? 'notes' : type === 'incident' ? 'incidents' : type === 'task' ? 'tasks' : 'calls'); }}>{t('qc.openModule')}</button></p>
    </Sheet>
  );
}
