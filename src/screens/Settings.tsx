import { bioAvailable, disableLock, dropBio, enableLock, enrollBio, lockCfg, lockNow, setLockDelay } from '../lock';
import { Lock as LockIcon } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Download, Upload, Trash2, Database, ShieldCheck, Bell, Globe, Palette, User, Clock, FlaskConical, Info, HardDrive } from 'lucide-react';
import { useApp, ALERT_CATS, DEFAULT_SETTINGS, persistSettings, type Settings as S } from '../store';
import { LANGS } from '../i18n';
import { db, DATA_TABLES, getMeta, setMeta } from '../db';
import { clearDemo, loadDemo, seedBase } from '../demo';
import { Page, Card, Field, Chips, Toggle } from '../ui';
import { download, dateKey } from '../utils';
import { blobToDataURL, dataURLToBlob } from '../attachments';
import { MoneyInput } from './Cash';
import { Wallet } from 'lucide-react';
import { Logo } from '../Logo';
import { CloudCard, AuthForm } from './Cloud';
import { markForcePush, resetSyncState, useSync, syncNow } from '../sync';
import { disablePush, enablePush, pushEnabled, pushSupported, syncPushPrefs, testPush, tgConnect, tgDisconnect, tgRelink, tgStatus, tgTest } from '../push';

export async function exportBackup() {
  const tables: Record<string, unknown[]> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const n of DATA_TABLES) tables[n] = await (db as any)[n].toArray();
  // photos (Blob) are stored as data URLs in the JSON file
  tables.attachments = await Promise.all((tables.attachments as { blob: Blob }[]).map(async (a) => ({ ...a, blob: await blobToDataURL(a.blob) })));
  const blob = new Blob([JSON.stringify({ app: 'my-operations-os', version: 1, exportedAt: new Date().toISOString(), tables }, null, 1)], { type: 'application/json' });
  await download(blob, `am-operations_backup_${dateKey()}.json`);
  await setMeta('lastBackupAt', Date.now());
}

export function Settings() {
  const { t, s, set, toast, confirm, fmt } = useApp();
  const cloud = useSync();
  const fileRef = useRef<HTMLInputElement>(null);
  const [lastBackup, setLastBackup] = useState<number>();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<string>('');
  const [demoLoaded, setDemoLoaded] = useState(false);
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const refresh = async () => {
    setLastBackup(await getMeta<number | undefined>('lastBackupAt', undefined));
    setDemoLoaded(await getMeta('demoLoaded', false));
    try { setPersisted(await navigator.storage?.persisted?.() ?? null); const e = await navigator.storage?.estimate?.(); if (e?.usage != null) setUsage((e.usage / 1024 / 1024).toFixed(2) + ' Mo'); } catch { /* ignore */ }
  };
  useEffect(() => { void refresh(); }, []);

  const restore = async (file: File) => {
    try {
      const json = JSON.parse(await file.text());
      if (json?.app !== 'my-operations-os' || typeof json.tables !== 'object') throw new Error('format');
      if (!(await confirm(t('set.restoreConfirm', { v: json.exportedAt || '?' }), { danger: true, okLabel: t('set.restore') }))) return;
      await db.transaction('rw', DATA_TABLES.map((n) => (db as unknown as Record<string, never>)[n]), async () => {
        for (const n of DATA_TABLES) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const tbl = (db as any)[n];
          await tbl.clear();
          if (!Array.isArray(json.tables[n])) continue;
          if (n === 'attachments') {
            for (const a of json.tables[n]) if (typeof a.blob === 'string') a.blob = await dataURLToBlob(a.blob);
          }
          await tbl.bulkPut(json.tables[n]);
        }
      });
      const st = json.tables.meta?.find((m: { key: string }) => m.key === 'settings')?.value as S | undefined;
      if (st) persistSettings({ ...DEFAULT_SETTINGS, ...st, driving: false });
      await markForcePush();
      toast(t('set.restored'));
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      console.error(e);
      toast(t('set.restoreBad'));
    }
  };

  return (
    <Page title={t('nav.settings')}>
      <Card title={t('set.profile')} icon={<User size={18} />}>
        <Field label={t('set.name')} hint={t('set.nameHint')}><input className="input" value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder="Prénom Nom" /></Field>
      </Card>

      <Card title={t('set.display')} icon={<Palette size={18} />}>
        <Field label={t('set.language')}><Chips value={s.lang} onChange={(v) => set({ lang: v })} options={LANGS.map((l) => ({ v: l.id, label: l.label }))} /></Field>
        <Field label={t('set.theme')}><Chips value={s.theme} onChange={(v) => set({ theme: v })} options={[{ v: 'system', label: t('set.system') }, { v: 'light', label: t('set.light') }, { v: 'dark', label: t('set.dark') }]} /></Field>
        <Field label={t('set.weekStart')}><Chips value={s.weekStart} onChange={(v) => set({ weekStart: v })} options={[{ v: 0, label: t('day.sun') }, { v: 6, label: t('day.sat') }, { v: 1, label: t('day.mon') }]} /></Field>
      </Card>

      <Card title={t('set.work')} icon={<Clock size={18} />}>
        <div className="grid2">
          <Field label={t('set.workStart')}><input className="input" type="time" value={s.workStart} onChange={(e) => set({ workStart: e.target.value || '07:30' })} /></Field>
          <Field label={t('set.workEnd')}><input className="input" type="time" value={s.workEnd} onChange={(e) => set({ workEnd: e.target.value || '16:30' })} /></Field>
        </div>
      </Card>

      <Card title={t('set.cash')} icon={<Wallet size={18} />}>
        <div className="grid2">
          <Field label={t('set.cashFloat')} hint={t('set.cashFloatHint')}><MoneyInput value={s.cashFloat || undefined} onChange={(v) => set({ cashFloat: v || 0 })} /></Field>
          <Field label={t('set.cashLow')}><MoneyInput value={s.cashLow} onChange={(v) => set({ cashLow: v || 0 })} /></Field>
          <Field label={t('set.cashMax')} hint={t('set.cashMaxHint')}><MoneyInput value={s.cashMax || undefined} onChange={(v) => set({ cashMax: v || 0 })} /></Field>
          <Field label={t('set.currency')}><input className="input" value={s.currency} maxLength={5} onChange={(e) => set({ currency: e.target.value || 'DA' })} /></Field>
        </div>
      </Card>

      <Card title={t('nav.notifications')} icon={<Bell size={18} />}>
        <p className="small muted">{t('set.notifInApp')}</p>
        <div className="toggles">
          {ALERT_CATS.map((c) => <Toggle key={c} checked={s.notif[c]} onChange={(v) => set({ notif: { ...s.notif, [c]: v } })} label={t('cat.' + c)} />)}
        </div>
        <Field label={t('set.chargeHours')}><input className="input" type="number" min={1} max={72} value={s.chargeHours} onChange={(e) => set({ chargeHours: Math.max(1, Number(e.target.value) || 20) })} /></Field>
        <hr />
        <p className="small muted">{t('set.notifBrowser')}</p>
        {perm === 'unsupported' ? <p className="small c-orange">{t('set.notifUnsupported')}</p> : (
          <Toggle
            checked={s.browserNotif && perm === 'granted'}
            onChange={async (v) => {
              if (!v) return set({ browserNotif: false });
              try {
                const r = await Notification.requestPermission();
                if (r === 'granted') { set({ browserNotif: true }); toast(t('set.notifOn')); } else toast(t('set.notifDenied'));
              } catch { toast(t('set.notifDenied')); }
            }}
            label={t('set.browserNotif')}
          />
        )}
        <PushBlock />
        <TelegramBlock />
        <RoutineBlock />
        <div className="grid2">
          <Field label={t('set.quietStart')}><input className="input" type="time" value={s.quietStart} onChange={(e) => set({ quietStart: e.target.value })} /></Field>
          <Field label={t('set.quietEnd')}><input className="input" type="time" value={s.quietEnd} onChange={(e) => set({ quietEnd: e.target.value })} /></Field>
        </div>
      </Card>

      <div id="sync"><CloudCard /></div>

      <LockCard />
      <Card title={t('set.data')} icon={<Database size={18} />}>
        <p className="small"><ShieldCheck size={14} className="c-green" /> {cloud.signedIn ? t('set.privacyCloud') : t('set.privacy')}</p>
        <p className="small muted">{t('set.lastBackup')}: <b>{lastBackup ? fmt.dt(lastBackup) : t('never')}</b>{usage && <> · {t('set.usage')}: {usage}</>}</p>
        <div className="row gap-s wrap">
          <button className="btn primary" onClick={async () => { try { await exportBackup(); toast(t('exported')); } catch (e) { console.error(e); toast(t('exportFailed')); } void refresh(); }}><Download size={16} /> {t('set.backup')}</button>
          <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={16} /> {t('set.restore')}</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
        </div>
        {persisted === false && (
          <button className="btn small" onClick={async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? t('set.persistOk') : t('set.persistNo')); void refresh(); }}><HardDrive size={14} /> {t('set.persist')}</button>
        )}
        {persisted === true && <p className="small c-green">{t('set.persisted')}</p>}
        <hr />
        <div className="row gap-s wrap">
          {!demoLoaded ? (
            <button className="btn" onClick={async () => { await seedBase(t); await loadDemo(t, s.name || t('me')); toast(t('set.demoLoaded')); void refresh(); }}><FlaskConical size={16} /> {t('set.loadDemo')}</button>
          ) : (
            <button className="btn" onClick={async () => { if (await confirm(t('set.clearDemoConfirm'), { danger: true, okLabel: t('delete') })) { await clearDemo(); toast(t('set.demoCleared')); void refresh(); } }}><FlaskConical size={16} /> {t('set.clearDemo')}</button>
          )}
          <button className="btn danger-ghost" onClick={async () => {
            if (!(await confirm(cloud.signedIn ? t('set.wipeConfirmCloud') : t('set.wipeConfirm'), { danger: true, okLabel: t('set.wipe') }))) return;
            if (!(await confirm(t('set.wipeConfirm2'), { danger: true, okLabel: t('set.wipe') }))) return;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            for (const n of DATA_TABLES) await (db as any)[n].clear();
            await resetSyncState();
            await seedBase(t);
            toast(t('set.wiped'));
            void refresh();
          }}><Trash2 size={16} /> {t('set.wipe')}</button>
        </div>
      </Card>

      <Card title={t('set.about')} icon={<Info size={18} />}>
        <div className="row gap"><Logo size={48} /><p className="small"><b>AM Operations</b> — {t('app.subtitle')} · v1.2</p></div>
        <ul className="small muted bullets">
          <li>{t('lim.offline')}</li>
          <li>{t('lim.notif')}</li>
          <li>{t('lim.pdf')}</li>
          <li>{t('lim.sync')}</li>
          <li>{t('lim.calls')}</li>
        </ul>
      </Card>
    </Page>
  );
}

export function Welcome({ onDone }: { onDone: () => void }) {
  const { t, s, set } = useApp();
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  const cloud = useSync();
  const start = async (demo: boolean) => {
    setBusy(true);
    await seedBase(t);
    if (demo) await loadDemo(t, s.name || t('me'));
    await setMeta('welcomed', true);
    onDone();
  };
  return (
    <div className="welcome">
      <div className="welcome-card">
        <Logo size={72} className="center-block" />
        <h1>AM Operations</h1>
        <p className="muted">{t('app.subtitle')}</p>
        <Field label={t('set.language')}><Chips value={s.lang} onChange={(v) => set({ lang: v })} options={LANGS.map((l) => ({ v: l.id, label: l.label }))} /></Field>
        <Field label={t('set.name')} hint={t('set.nameHint')}><input className="input big" value={s.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <p className="small">{t('welcome.text')}</p>
        <button className="btn primary big" disabled={busy} onClick={() => start(true)}><FlaskConical size={18} /> {t('welcome.demo')}</button>
        <button className="btn big" disabled={busy} onClick={() => start(false)}>{t('welcome.empty')}</button>
        {cloud.available && !login && <button className="btn big ghost" onClick={() => setLogin(true)}>{t('welcome.restoreCloud')}</button>}
        {login && <AuthForm onDone={async () => { await start(false); await syncNow(); }} />}
        <p className="small muted"><ShieldCheck size={14} /> {t('set.privacy')}</p>
        <p className="small muted"><Globe size={14} /> {t('lim.offline')}</p>
      </div>
    </div>
  );
}

export function Guide() {
  const { t } = useApp();
  const sections = ['g.principle', 'g.morning', 'g.capture', 'g.calls', 'g.keys', 'g.priorities', 'g.delegate', 'g.incidents', 'g.cash', 'g.evening', 'g.weekly', 'g.backup'];
  return (
    <Page title={t('nav.guide')}>
      {sections.map((k) => (
        <Card key={k} title={t(k + '.t')}>
          <p className="pre small">{t(k + '.b')}</p>
        </Card>
      ))}
    </Page>
  );
}

/** Push reminders sent by the cloud (work with the app closed; a paired smartwatch shows them). */
function PushBlock() {
  const { t, s, toast } = useApp();
  const cloud = useSync();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void pushEnabled().then(setOn); }, []);
  // keep language, quiet hours and categories up to date in the cloud
  const sig = JSON.stringify([s.lang, s.quietStart, s.quietEnd, s.notif, s.workStart, s.workEnd, s.chargeHours, s.routines]);
  useEffect(() => { if (cloud.signedIn) { const id = window.setTimeout(() => void syncPushPrefs(s), 1500); return () => window.clearTimeout(id); } }, [sig, cloud.signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pushSupported()) return null;
  return (
    <div className="push-block">
      <hr />
      <p className="small"><b>{t('push.title')}</b></p>
      <p className="small muted">{t('push.help')}</p>
      {!cloud.signedIn ? <p className="small c-orange">{t('push.signin')}</p> : (
        <>
          <Toggle
            checked={on}
            label={t('push.enable')}
            onChange={async (v) => {
              if (busy) return;
              setBusy(true);
              try {
                if (!v) { await disablePush(); setOn(false); toast(t('push.off')); return; }
                const r = await enablePush(s);
                if (r === 'ok') { setOn(true); toast(t('push.on')); }
                else toast(t(r === 'denied' ? 'set.notifDenied' : r === 'signin' ? 'push.signin' : 'set.notifUnsupported'));
              } catch (e) { console.error(e); toast(t('push.failed')); } finally { setBusy(false); }
            }}
          />
          {on && (
            <button className="btn" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await testPush(); toast(t('push.testSent')); } catch (e) { console.error(e); toast(t('push.failed')); } finally { setBusy(false); }
            }}><Bell size={16} /> {t('push.test')}</button>
          )}
        </>
      )}
    </div>
  );
}

/** Reminders as Telegram messages from the user's own bot (a smartwatch can show Telegram only). */
function TelegramBlock() {
  const { t, s, toast } = useApp();
  const cloud = useSync();
  const [st, setSt] = useState<{ bot_name?: string; chat_id?: number } | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (cloud.signedIn) void tgStatus().then(setSt).catch(() => undefined); }, [cloud.signedIn]);
  if (!cloud.signedIn) return null;
  const linked = !!st?.chat_id;
  const result = (r: { ok?: boolean; bot?: string; error?: string }) => {
    if (r.ok) { toast(t('tg.ok')); void tgStatus().then(setSt); setToken(''); }
    else toast(t(r.error === 'bad-token' ? 'tg.badToken' : r.error === 'no-start' ? 'tg.noStart' : 'push.failed'));
  };
  const run = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); try { await f(); } catch (e) { console.error(e); toast(t('push.failed')); } finally { setBusy(false); } };
  return (
    <div className="push-block tg-block">
      <hr />
      <p className="small"><b>{t('tg.title')}</b></p>
      {linked ? (
        <>
          <p className="small c-green">✓ {t('tg.linked')} @{st?.bot_name}</p>
          <p className="small muted">{t('tg.watch')}</p>
          <div className="row gap-s wrap">
            <button className="btn" disabled={busy} onClick={() => run(async () => { const r = await tgTest(); toast(r.ok ? t('tg.sent') : t('push.failed')); })}>{t('tg.test')}</button>
            <button className="btn" disabled={busy} onClick={() => run(async () => { await tgDisconnect(); setSt(null); })}>{t('tg.unlink')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="small muted" style={{ whiteSpace: 'pre-line' }}>{t('tg.steps')}</p>
          <Field label={t('tg.token')}>
            <input className="input" dir="ltr" autoComplete="off" spellCheck={false} value={token} placeholder="123456789:AA…" onChange={(e) => setToken(e.target.value)} />
          </Field>
          <div className="row gap-s wrap">
            <button className="btn primary" disabled={busy || !/^\d+:[\w-]{30,}$/.test(token.trim())} onClick={() => run(async () => result(await tgConnect(token, s)))}>{t('tg.link')}</button>
            {st && !st.chat_id && <button className="btn" disabled={busy} onClick={() => run(async () => result(await tgRelink()))}>{t('tg.link')} ↻</button>}
          </div>
        </>
      )}
    </div>
  );
}

/** Which routine reminders the cloud sends (morning checklist, end of day, devices to charge). */
function RoutineBlock() {
  const { t, s, set } = useApp();
  const checklists = useLiveQuery(() => db.checklists.toArray().then((l) => l.sort((a, b) => a.order - b.order)), []) || [];
  const cloud = useSync();
  if (!cloud.signedIn) return null;
  const r = s.routines;
  const upd = (p: Partial<typeof r>) => set({ routines: { ...r, ...p } });
  return (
    <div className="push-block">
      <hr />
      <p className="small"><b>{t('rt.title')}</b></p>
      <p className="small muted">{t('rt.help')}</p>
      <Toggle checked={r.morning} label={t('rt.morning')} onChange={(v) => upd({ morning: v })} />
      {r.morning && checklists.length > 0 && (
        <Field label={t('rt.list')}>
          <select className="input" value={r.morningList} onChange={(e) => upd({ morningList: e.target.value })}>
            {checklists.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      )}
      <Toggle checked={r.evening} label={t('rt.evening')} onChange={(v) => upd({ evening: v })} />
      <div className="row gap-s" style={{ alignItems: 'center' }}>
        <Toggle checked={r.charge} label={t('rt.charge')} onChange={(v) => upd({ charge: v })} />
        {r.charge && <input className="input" type="time" style={{ width: 120 }} value={r.chargeAt} onChange={(e) => upd({ chargeAt: e.target.value || '20:00' })} />}
      </div>
    </div>
  );
}

/** App lock: PIN (+ fingerprint when the phone has one), delay before locking again. */
function LockCard() {
  const { t, toast, confirm } = useApp();
  const [cfg, setCfg] = useState(lockCfg());
  const [step, setStep] = useState<'idle' | 'new' | 'again'>('idle');
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [bio, setBio] = useState(false);
  useEffect(() => { void bioAvailable().then(setBio); }, []);
  const refresh = () => setCfg(lockCfg());
  const valid = (p: string) => /^\d{4,6}$/.test(p);
  const addBio = async () => {
    try { if (await enrollBio()) { toast(t('lk.bioOn')); refresh(); } else toast(t('lk.bioFail')); }
    catch (e) { console.error(e); toast(t('lk.bioFail')); }
  };
  return (
    <Card title={t('lk.title')} icon={<LockIcon size={18} />}>
      <p className="small muted">{t('lk.help')}</p>
      {!cfg && step === 'idle' && <button className="btn primary" onClick={() => { setPin1(''); setPin2(''); setStep('new'); }}>{t('lk.enable')}</button>}
      {step !== 'idle' && (
        <>
          <Field label={step === 'new' ? t('lk.newPin') : t('lk.repeatPin')} hint={t('lk.pinHint')}>
            <input className="input lock-input" type="password" inputMode="numeric" pattern="[0-9]*" autoComplete="new-password" maxLength={6} autoFocus dir="ltr"
              value={step === 'new' ? pin1 : pin2} onChange={(e) => (step === 'new' ? setPin1 : setPin2)(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <div className="row gap-s wrap">
            <button className="btn" onClick={() => setStep('idle')}>{t('cancel')}</button>
            {step === 'new'
              ? <button className="btn primary" disabled={!valid(pin1)} onClick={() => setStep('again')}>{t('next')}</button>
              : <button className="btn primary" disabled={pin2.length < 4} onClick={async () => {
                  if (pin2 !== pin1) { toast(t('lk.mismatch')); setPin2(''); return; }
                  await enableLock(pin1, cfg?.delay ?? 60); setStep('idle'); setPin1(''); setPin2(''); refresh(); toast(t('lk.on'));
                  if (bio && !lockCfg()?.cred && (await confirm(t('lk.askBio'), { okLabel: t('lk.addBio') }))) await addBio();
                }}>{t('save')}</button>}
          </div>
        </>
      )}
      {cfg && step === 'idle' && (
        <>
          <p className="small c-green">✓ {t('lk.active')}</p>
          <Field label={t('lk.delay')}>
            <Chips small value={String(cfg.delay)} onChange={(v) => { setLockDelay(Number(v)); refresh(); }}
              options={[{ v: '0', label: t('lk.now') }, { v: '60', label: '1 min' }, { v: '300', label: '5 min' }, { v: '900', label: '15 min' }]} />
          </Field>
          {bio && (cfg.cred
            ? <Toggle checked label={t('lk.bio')} onChange={() => { dropBio(); refresh(); }} />
            : <button className="btn" onClick={() => void addBio()}>{t('lk.addBio')}</button>)}
          <div className="row gap-s wrap">
            <button className="btn" onClick={() => lockNow()}><LockIcon size={16} /> {t('lk.lockNow')}</button>
            <button className="btn" onClick={() => { setPin1(''); setPin2(''); setStep('new'); }}>{t('lk.change')}</button>
            <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('lk.offConfirm'), { danger: true, okLabel: t('lk.off') })) { disableLock(); refresh(); toast(t('lk.offDone')); } }}>{t('lk.off')}</button>
          </div>
        </>
      )}
    </Card>
  );
}
