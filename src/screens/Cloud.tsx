import { useState } from 'react';
import { Cloud, CloudOff, RefreshCw, AlertTriangle, LogOut, ShieldCheck, KeyRound } from 'lucide-react';
import { useApp } from '../store';
import { Card, Field, Sheet, Tabs } from '../ui';
import { useSync, signIn, signUp, signOut, syncNow, resetPassword, updatePassword, clearRecovery } from '../sync';

function errText(t: (k: string) => string, e: unknown): string {
  const m = (e as { message?: string })?.message || String(e);
  if (/invalid login credentials/i.test(m)) return t('cloud.errLogin');
  if (/email not confirmed/i.test(m)) return t('cloud.errConfirm');
  if (/single account|saving new user/i.test(m)) return t('cloud.errSingle');
  if (/already registered/i.test(m)) return t('cloud.errExists');
  if (/password/i.test(m) && /least|short|weak/i.test(m)) return t('cloud.errWeak');
  if (/fetch|network|failed to fetch/i.test(m)) return t('cloud.errNetwork');
  return m;
}

/** Sign-in / sign-up form. The password is typed by the user only and goes straight to Supabase Auth. */
export function AuthForm({ initial = 'in', onDone }: { initial?: 'in' | 'up'; onDone?: () => void }) {
  const { t, toast } = useApp();
  const [mode, setMode] = useState<'in' | 'up'>(initial);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const valid = /\S+@\S+\.\S+/.test(email) && pw.length >= 8 && (mode === 'in' || pw === pw2);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setMsg(null);
    try {
      if (mode === 'in') { await signIn(email.trim(), pw); toast(t('cloud.signedIn')); onDone?.(); }
      else {
        const r = await signUp(email.trim(), pw);
        if (r === 'confirm') setMsg({ tone: 'blue', text: t('cloud.checkEmail', { v: email.trim() }) });
        else { toast(t('cloud.signedIn')); onDone?.(); }
      }
    } catch (err) {
      setMsg({ tone: 'red', text: errText(t, err) });
    } finally { setBusy(false); setPw(''); setPw2(''); }
  };
  return (
    <form className="auth-form" onSubmit={submit}>
      <Tabs value={mode} onChange={(v) => { setMode(v); setMsg(null); }} tabs={[{ v: 'in', label: t('cloud.signInTab') }, { v: 'up', label: t('cloud.signUpTab') }]} />
      {mode === 'up' && <p className="small muted">{t('cloud.signUpHint')}</p>}
      <Field label={t('cloud.email')}><input className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label={t('cloud.password')} hint={mode === 'up' ? t('cloud.pwHint') : undefined}><input className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      {mode === 'up' && <Field label={t('cloud.password2')}><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>}
      {mode === 'up' && pw2 && pw !== pw2 && <p className="small c-red">{t('cloud.pwMismatch')}</p>}
      {msg && <div className={'banner static ' + msg.tone}>{msg.text}</div>}
      <button className="btn primary big" disabled={!valid || busy}>{busy ? '…' : mode === 'in' ? t('cloud.signIn') : t('cloud.signUp')}</button>
      {mode === 'in' && (
        <button type="button" className="link-btn" disabled={!/\S+@\S+\.\S+/.test(email)} onClick={async () => {
          try { await resetPassword(email.trim()); setMsg({ tone: 'blue', text: t('cloud.resetSent', { v: email.trim() }) }); } catch (err) { setMsg({ tone: 'red', text: errText(t, err) }); }
        }}>{t('cloud.forgot')}</button>
      )}
    </form>
  );
}

export function CloudCard() {
  const { t, fmt, confirm, toast } = useApp();
  const st = useSync();
  if (!st.available) {
    return (
      <Card title={t('cloud.title')} icon={<CloudOff size={18} />}>
        <p className="small muted">{t('cloud.unavailable')}</p>
      </Card>
    );
  }
  if (!st.signedIn) {
    return (
      <Card title={t('cloud.title')} icon={<Cloud size={18} />}>
        <p className="small">{t('cloud.intro')}</p>
        <AuthForm />
      </Card>
    );
  }
  return (
    <Card title={t('cloud.title')} icon={<Cloud size={18} />} right={<SyncBadge />}>
      <div className="kv">
        <span>{t('cloud.account')}</span><b>{st.email}</b>
        <span>{t('cloud.lastSync')}</span><b>{st.lastSync ? fmt.dt(st.lastSync) : '—'}</b>
      </div>
      {st.state === 'error' && <div className="banner red static"><AlertTriangle size={16} /> {t('cloud.syncError')} {st.error}</div>}
      {st.state === 'offline' && <div className="banner yellow static"><CloudOff size={16} /> {t('cloud.offline')}</div>}
      <p className="small muted"><ShieldCheck size={14} className="c-green" /> {t('cloud.howItWorks')}</p>
      <div className="row gap-s wrap">
        <button className="btn primary" disabled={st.state === 'syncing'} onClick={async () => { await syncNow(); toast(t('cloud.synced')); }}><RefreshCw size={16} className={st.state === 'syncing' ? 'spin' : ''} /> {t('cloud.syncNow')}</button>
        <button className="btn danger-ghost" onClick={async () => { if (await confirm(t('cloud.signOutConfirm'), { okLabel: t('cloud.signOut') })) { await signOut(); toast(t('cloud.signedOut')); } }}><LogOut size={16} /> {t('cloud.signOut')}</button>
      </div>
    </Card>
  );
}

export function SyncBadge() {
  const { t } = useApp();
  const st = useSync();
  const map = { idle: ['green', t('cloud.ok')], syncing: ['blue', t('cloud.syncing')], error: ['red', t('cloud.error')], offline: ['yellow', t('cloud.offlineShort')] } as const;
  const [tone, label] = map[st.state];
  return <span className={'badge ' + tone}>{label}</span>;
}

/** Topbar indicator; hidden when not signed in. */
export function SyncIcon({ onClick }: { onClick: () => void }) {
  const { t } = useApp();
  const st = useSync();
  if (!st.available || !st.signedIn) return null;
  const I = st.state === 'syncing' ? RefreshCw : st.state === 'error' ? AlertTriangle : st.state === 'offline' ? CloudOff : Cloud;
  const tone = st.state === 'error' ? 'c-red' : st.state === 'offline' ? 'c-orange' : st.state === 'syncing' ? 'c-blue' : 'c-green';
  return <button className="icon-btn" onClick={onClick} aria-label={t('cloud.title')} title={t('cloud.title')}><I size={20} className={tone + (st.state === 'syncing' ? ' spin' : '')} /></button>;
}

/** Shown after opening the password-reset link from the e-mail. */
export function RecoverySheet() {
  const { t, toast } = useApp();
  const st = useSync();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  if (!st.recovery) return null;
  return (
    <Sheet open onClose={clearRecovery} title={t('cloud.newPassword')} footer={
      <button className="btn primary big grow" disabled={pw.length < 8 || pw !== pw2} onClick={async () => {
        try { await updatePassword(pw); toast(t('cloud.pwChanged')); } catch (e) { setErr(errText(t, e)); }
        setPw(''); setPw2('');
      }}><KeyRound size={16} /> {t('save')}</button>
    }>
      <Field label={t('cloud.password')} hint={t('cloud.pwHint')}><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Field label={t('cloud.password2')}><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
      {err && <p className="small c-red">{err}</p>}
    </Sheet>
  );
}
