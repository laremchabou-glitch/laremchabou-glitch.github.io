import { useState } from 'react';
import { Plus, Trash2, BatteryCharging, Check, RotateCcw, Pencil, ArrowUp, ArrowDown, ClipboardCheck, Backpack } from 'lucide-react';
import { useApp } from '../store';
import type { Data } from '../data';
import { removeWithUndo } from '../data';
import { db, uid, type Checklist, type Equipment as Eq } from '../db';
import { Page, Card, Tabs, Empty, Sheet, Field, Toggle, Badge } from '../ui';
import { dateKey, HOUR, now } from '../utils';

export function Equipment({ d, q }: { d: Data; q?: URLSearchParams }) {
  const { t, fmt, s, toast, confirm } = useApp();
  const [tab, setTab] = useState<'checklists' | 'equipment'>(q?.get('tab') === 'equipment' ? 'equipment' : 'checklists');
  const [openId, setOpenId] = useState<string | null>(q?.get('open') || null);
  const [editing, setEditing] = useState<Checklist | null>(null);
  const [newEq, setNewEq] = useState('');
  const [newEqElec, setNewEqElec] = useState(false);
  const today = dateKey();
  const state = (c: Checklist) => d.checklistStates.find((x) => x.id === c.id + '|' + today)?.checked || [];
  const toCharge = d.equipment.filter((e) => e.electronic && (!e.lastChargedAt || now() - e.lastChargedAt > s.chargeHours * HOUR));

  const setChecked = (c: Checklist, checked: string[]) => db.checklistStates.put({ id: c.id + '|' + today, checklistId: c.id, date: today, checked });
  const current = d.checklists.find((c) => c.id === openId);

  return (
    <Page title={t('nav.equipment')}>
      {toCharge.length > 0 && (
        <div className="banner yellow static"><BatteryCharging size={18} /> <span>{t('eq.toCharge')}: {toCharge.map((e) => e.name).join(', ')}</span></div>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'checklists', label: t('eq.checklists') }, { v: 'equipment', label: t('eq.myEquipment'), count: d.equipment.length }]} />

      {tab === 'checklists' && (
        <>
          <p className="hint">{t('eq.hint')}</p>
          <div className="cl-grid">
            {d.checklists.map((c) => {
              const ch = state(c).filter((id) => c.items.some((i) => i.id === id)).length;
              const full = c.items.length > 0 && ch === c.items.length;
              return (
                <button key={c.id} className={'cl-card' + (full ? ' done' : '')} onClick={() => setOpenId(c.id)}>
                  <ClipboardCheck size={20} />
                  <span className="b">{c.name}</span>
                  <span className="small muted">{ch}/{c.items.length}</span>
                  <span className="bar"><i style={{ width: (c.items.length ? (ch / c.items.length) * 100 : 0) + '%' }} /></span>
                </button>
              );
            })}
            <button className="cl-card add" onClick={async () => { const c: Checklist = { id: uid(), name: t('eq.newList'), items: [], order: d.checklists.length }; await db.checklists.put(c); setEditing(c); }}>
              <Plus size={20} /> <span>{t('eq.newList')}</span>
            </button>
          </div>
        </>
      )}

      {tab === 'equipment' && (
        <Card>
          <form className="row gap-s wrap" onSubmit={async (e) => { e.preventDefault(); if (!newEq.trim()) return; await db.equipment.put({ id: uid(), name: newEq.trim(), electronic: newEqElec, order: d.equipment.length }); setNewEq(''); setNewEqElec(false); }}>
            <input className="input grow" value={newEq} onChange={(e) => setNewEq(e.target.value)} placeholder={t('eq.addPh')} />
            <Toggle checked={newEqElec} onChange={setNewEqElec} label={t('eq.electronic')} />
            <button className="btn primary" disabled={!newEq.trim()}><Plus size={16} /> {t('add')}</button>
          </form>
          {d.equipment.length ? (
            <div className="list">
              {d.equipment.map((e: Eq) => {
                const late = e.electronic && (!e.lastChargedAt || now() - e.lastChargedAt > s.chargeHours * HOUR);
                return (
                  <div className="item" key={e.id}>
                    <span className="item-ic"><Backpack size={16} /></span>
                    <div className="item-main static">
                      <span className="item-title">{e.name}</span>
                      {e.electronic && <span className="item-meta"><span className={late ? 'c-orange' : 'muted'}><BatteryCharging size={12} /> {e.lastChargedAt ? t('eq.chargedAgo', { v: fmt.rel(e.lastChargedAt) }) : t('eq.neverCharged')}</span></span>}
                    </div>
                    {e.electronic && <button className="btn small" onClick={async () => { await db.equipment.update(e.id, { lastChargedAt: now() }); toast(t('eq.charged')); }}><BatteryCharging size={14} /> {t('eq.chargedNow')}</button>}
                    <button className="icon-btn ghost" aria-label={t('eq.electronic')} title={t('eq.electronic')} onClick={() => db.equipment.update(e.id, { electronic: !e.electronic })}><BatteryCharging size={16} className={e.electronic ? 'c-blue' : 'muted'} /></button>
                    <button className="icon-btn ghost" aria-label={t('delete')} onClick={async () => { const undo = await removeWithUndo('equipment', e.id); toast(t('deleted'), { undo }); }}><Trash2 size={16} /></button>
                  </div>
                );
              })}
            </div>
          ) : <Empty text={t('eq.empty')} />}
        </Card>
      )}

      {current && (
        <Sheet
          open
          onClose={() => setOpenId(null)}
          title={current.name}
          footer={
            <div className="row gap-s wrap">
              <button className="btn primary big" onClick={() => { void setChecked(current, current.items.map((i) => i.id)); setOpenId(null); toast(t('eq.allGood')); }}><Check size={18} /> {t('eq.checkAll')}</button>
              <button className="btn grow" onClick={() => setChecked(current, [])}><RotateCcw size={16} /> {t('eq.reset')}</button>
              <button className="btn grow" onClick={() => { setOpenId(null); setEditing(current); }}><Pencil size={16} /> {t('edit')}</button>
            </div>
          }
        >
          {current.items.length === 0 && <Empty text={t('eq.emptyList')} />}
          <div className="checklist">
            {current.items.map((i) => {
              const on = state(current).includes(i.id);
              return (
                <button key={i.id} className={'cl-item' + (on ? ' on' : '')} onClick={() => setChecked(current, on ? state(current).filter((x) => x !== i.id) : [...state(current), i.id])}>
                  <span className={'check' + (on ? ' on' : '')}><Check size={18} /></span>
                  <span>{i.label}</span>
                </button>
              );
            })}
          </div>
        </Sheet>
      )}
      {editing && <ChecklistEditor c={editing} d={d} onClose={() => setEditing(null)} onDelete={async () => {
        if (await confirm(t('confirmDelete', { v: editing.name }), { danger: true, okLabel: t('delete') })) { const undo = await removeWithUndo('checklists', editing.id); setEditing(null); toast(t('deleted'), { undo }); }
      }} />}
    </Page>
  );
}

function ChecklistEditor({ c, d, onClose, onDelete }: { c: Checklist; d: Data; onClose: () => void; onDelete: () => void }) {
  const { t } = useApp();
  const [name, setName] = useState(c.name);
  const [items, setItems] = useState(c.items);
  const [add, setAdd] = useState('');
  const save = async () => { await db.checklists.put({ ...c, name: name.trim() || c.name, items: items.filter((i) => i.label.trim()) }); onClose(); };
  const move = (i: number, dir: number) => { const n = [...items]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setItems(n); };
  const missing = d.equipment.filter((e) => !items.some((i) => i.label === e.name));
  return (
    <Sheet open onClose={save} title={t('edit')} footer={<div className="row gap"><button className="btn danger-ghost" onClick={onDelete}><Trash2 size={16} /> {t('delete')}</button><button className="btn primary grow" onClick={save}>{t('save')}</button></div>}>
      <Field label={t('f.name')}><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="list">
        {items.map((i, k) => (
          <div className="row gap-s" key={i.id}>
            <input className="input grow" value={i.label} onChange={(e) => setItems(items.map((x) => (x.id === i.id ? { ...x, label: e.target.value } : x)))} />
            <button className="icon-btn ghost" onClick={() => move(k, -1)} aria-label="↑"><ArrowUp size={16} /></button>
            <button className="icon-btn ghost" onClick={() => move(k, 1)} aria-label="↓"><ArrowDown size={16} /></button>
            <button className="icon-btn ghost" onClick={() => setItems(items.filter((x) => x.id !== i.id))} aria-label={t('remove')}><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      <form className="row gap-s" onSubmit={(e) => { e.preventDefault(); if (add.trim()) { setItems([...items, { id: uid(), label: add.trim() }]); setAdd(''); } }}>
        <input className="input grow" value={add} onChange={(e) => setAdd(e.target.value)} placeholder={t('eq.addItem')} />
        <button className="btn"><Plus size={16} /></button>
      </form>
      {missing.length > 0 && (
        <>
          <p className="small muted">{t('eq.fromEquipment')}</p>
          <div className="key-chips">{missing.map((e) => <button key={e.id} className="chip" onClick={() => setItems([...items, { id: uid(), label: e.name }])}><Plus size={12} /> {e.name}</button>)}</div>
        </>
      )}
      <Badge>{items.length}</Badge>
    </Sheet>
  );
}
