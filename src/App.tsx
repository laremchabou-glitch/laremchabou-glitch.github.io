import { LockScreen } from './lock';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutDashboard, ListTodo, Plus, Briefcase, Menu, Search, Bell, CarFront, PhoneCall, KeyRound, ShieldAlert, Car, Users, Sun, Backpack, StickyNote, FileBarChart, Settings as Cog, Siren, BookOpen, Wallet } from 'lucide-react';
import { useApp } from './store';
import { Logo } from './Logo';
import { useData } from './data';
import { getMeta } from './db';
import { computeAlerts, inQuietHours } from './alerts';
import { QuickCapture } from './screens/QuickCapture';
import { Dashboard } from './screens/Dashboard';
import { Tasks } from './screens/Tasks';
import { TaskDetail } from './screens/TaskDetail';
import { Calls, CallDetail } from './screens/Calls';
import { Keys, KeyDetail } from './screens/Keys';
import { Incidents, IncidentDetail } from './screens/Incidents';
import { Vehicles, VehicleDetail, People, PersonDetail } from './screens/Fleet';
import { Day } from './screens/Day';
import { Equipment } from './screens/Equipment';
import { Emergency, Notifications, GlobalSearch, Notes, Reports, OpsHub, MoreHub, DrivingMode, NotFoundPage } from './screens/Misc';
import { Settings, Welcome, Guide } from './screens/Settings';
import { Cash, ExpenseDetail, CashInDetail } from './screens/Cash';
import { cashPosition } from './data';
import { startSync, scheduleSync } from './sync';
import { SyncIcon, RecoverySheet } from './screens/Cloud';
import { bootError, bootStage, markBooted } from './boot';

const OPS = ['ops', 'calls', 'call', 'keys', 'key', 'incidents', 'incident', 'vehicles', 'vehicle', 'people', 'person', 'emergency', 'cash', 'expense', 'cashin'];
const TASKS = ['tasks', 'task'];

export function App() {
  const { t, route, nav, s, set, openCapture, fmt, capture } = useApp();
  const d = useData();
  const [welcomed, setWelcomed] = useState<boolean | null>(null);
  const [weekly, setWeekly] = useState<number>();
  const [tick, setTick] = useState(0);
  useEffect(() => { void getMeta('welcomed', false).then((w) => { bootStage('meta-ready'); setWelcomed(w); }).catch(bootError); void getMeta<number | undefined>('weeklyReviewAt', undefined).then(setWeekly); }, []);
  const ready = !!d && welcomed !== null;
  useEffect(() => { if (ready) markBooted(); else if (welcomed !== null) bootStage('data-loading'); }, [ready, welcomed]);
  useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 60_000); return () => clearInterval(i); }, []);
  useEffect(() => { void startSync(); }, []);
  // push local edits a few seconds after they happen
  const first = useRef(true);
  useEffect(() => { if (!d) return; if (first.current) { first.current = false; return; } scheduleSync(); }, [d]);

  const alerts = useMemo(() => (d ? computeAlerts(d, s, t, fmt, weekly) : []), [d, s, t, fmt, weekly, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Background-ish notifications: only while the app is open (see Settings > limitations)
  useEffect(() => {
    if (!s.browserNotif || typeof Notification === 'undefined' || Notification.permission !== 'granted' || inQuietHours(s)) return;
    let sent: Record<string, number> = {};
    try { sent = JSON.parse(localStorage.getItem('ops-os-notified') || '{}'); } catch { /* ignore */ }
    const fresh = alerts.filter((a) => a.level !== 'info' && (!sent[a.id] || Date.now() - sent[a.id] > 6 * 3600_000));
    for (const a of fresh.slice(0, 3)) {
      sent[a.id] = Date.now();
      const opts = { body: a.detail, tag: a.id, icon: './icon-192.png' };
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) void navigator.serviceWorker.ready.then((r) => r.showNotification(a.title, opts)).catch(() => undefined);
      else { try { new Notification(a.title, opts); } catch { /* not allowed on this platform without a service worker */ } }
    }
    try { localStorage.setItem('ops-os-notified', JSON.stringify(sent)); } catch { /* ignore */ }
  }, [alerts, s]);

  // Keyboard shortcuts (desktop): N = quick capture, / = search
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || capture || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'n') { e.preventDefault(); openCapture(); }
      if (e.key === '/') { e.preventDefault(); nav('search'); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [capture, openCapture, nav]);

  if (!d || welcomed === null) return <div className="loading"><div className="spinner" /></div>;
  if (!welcomed) return <Welcome onDone={() => setWelcomed(true)} />;
  if (s.driving) return <DrivingMode />;

  const [name, qs] = route[0].split('?');
  const q = new URLSearchParams(qs || '');
  const id = route[1];
  const crit = alerts.filter((a) => a.level === 'critical').length;
  const important = alerts.filter((a) => a.level !== 'info').length;

  let page: JSX.Element;
  switch (name) {
    case 'dashboard': page = <Dashboard d={d} />; break;
    case 'tasks': page = <Tasks d={d} q={q} />; break;
    case 'task': page = <TaskDetail key={id} d={d} id={id} />; break;
    case 'calls': page = <Calls d={d} q={q} />; break;
    case 'call': page = <CallDetail key={id} d={d} id={id} />; break;
    case 'keys': page = <Keys d={d} />; break;
    case 'key': page = <KeyDetail key={id} d={d} id={id} />; break;
    case 'incidents': page = <Incidents d={d} />; break;
    case 'incident': page = <IncidentDetail key={id} d={d} id={id} />; break;
    case 'vehicles': page = <Vehicles d={d} />; break;
    case 'vehicle': page = <VehicleDetail key={id} d={d} id={id} />; break;
    case 'people': page = <People d={d} />; break;
    case 'person': page = <PersonDetail key={id} d={d} id={id} />; break;
    case 'cash': page = <Cash d={d} />; break;
    case 'expense': page = <ExpenseDetail key={id} d={d} id={id} />; break;
    case 'cashin': page = <CashInDetail key={id} d={d} id={id} />; break;
    case 'day': page = <Day d={d} />; break;
    case 'equipment': page = <Equipment d={d} q={q} />; break;
    case 'emergency': page = <Emergency d={d} />; break;
    case 'notifications': page = <Notifications d={d} />; break;
    case 'search': page = <GlobalSearch d={d} />; break;
    case 'notes': page = <Notes d={d} />; break;
    case 'reports': page = <Reports d={d} />; break;
    case 'settings': page = <Settings />; break;
    case 'guide': page = <Guide />; break;
    case 'ops': page = <OpsHub d={d} />; break;
    case 'more': page = <MoreHub d={d} alerts={important} />; break;
    default: page = <NotFoundPage />;
  }

  const section = TASKS.includes(name) ? 'tasks' : OPS.includes(name) ? 'ops' : name === 'dashboard' ? 'dashboard' : 'more';
  const side: { k: string; icon: typeof Bell; label: string; badge?: number }[] = [
    { k: 'dashboard', icon: LayoutDashboard, label: t('nav.dashboard') },
    { k: 'day', icon: Sun, label: t('nav.day') },
    { k: 'tasks', icon: ListTodo, label: t('nav.tasks') },
    { k: 'calls', icon: PhoneCall, label: t('nav.calls'), badge: d.calls.filter((c) => c.callbackRequired && c.status !== 'resolved').length },
    { k: 'keys', icon: KeyRound, label: t('nav.keys') },
    { k: 'cash', icon: Wallet, label: t('nav.cash'), badge: cashPosition(d).missing.length || undefined },
    { k: 'incidents', icon: ShieldAlert, label: t('nav.incidents'), badge: d.incidents.filter((i) => i.status === 'open' || i.status === 'in_progress').length },
    { k: 'vehicles', icon: Car, label: t('nav.vehicles') },
    { k: 'people', icon: Users, label: t('nav.people') },
    { k: 'equipment', icon: Backpack, label: t('nav.equipment') },
    { k: 'notes', icon: StickyNote, label: t('nav.notes') },
    { k: 'reports', icon: FileBarChart, label: t('nav.reports') },
    { k: 'emergency', icon: Siren, label: t('nav.emergency') },
    { k: 'guide', icon: BookOpen, label: t('nav.guide') },
    { k: 'settings', icon: Cog, label: t('nav.settings') }
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><Logo size={38} /><div><b>AM Operations</b><span className="small muted block">{t('app.subtitle')}</span></div></div>
        <button className="btn primary capture-side" onClick={() => openCapture()}><Plus size={18} /> {t('qc.title')} <kbd>N</kbd></button>
        <nav>
          {side.map(({ k, icon: I, label, badge }) => (
            <button key={k} className={'side-link' + (name === k || name === k.replace(/s$/, '') ? ' on' : '')} onClick={() => nav(k)}>
              <I size={18} /> <span className="grow">{label}</span>{badge ? <span className="side-badge">{badge}</span> : null}
            </button>
          ))}
        </nav>
        <button className="side-link" onClick={() => set({ driving: true })}><CarFront size={18} /> {t('drive.title')}</button>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="brand-mini" onClick={() => nav('dashboard')}><Logo size={32} /><b className="hide-xs">AM Operations</b></button>
          <div className="grow" />
          <SyncIcon onClick={() => nav('settings')} />
          <button className="icon-btn" onClick={() => nav('search')} aria-label={t('nav.search')}><Search size={20} /></button>
          <button className="icon-btn rel" onClick={() => nav('notifications')} aria-label={t('nav.notifications')}>
            <Bell size={20} />
            {important > 0 && <span className={'dot-badge' + (crit ? ' red' : '')}>{important > 99 ? '99+' : important}</span>}
          </button>
          <DriveBtn />
        </header>
        <main className="content">{page}</main>
      </div>

      <nav className="bottom-nav">
        <button className={section === 'dashboard' ? 'on' : ''} onClick={() => nav('dashboard')}><LayoutDashboard size={22} /><span>{t('nav.dashboard')}</span></button>
        <button className={section === 'tasks' ? 'on' : ''} onClick={() => nav('tasks')}><ListTodo size={22} /><span>{t('nav.tasks')}</span></button>
        <button className="fab" onClick={() => openCapture()} aria-label={t('qc.title')}><Plus size={30} /></button>
        <button className={section === 'ops' ? 'on' : ''} onClick={() => nav('ops')}><Briefcase size={22} /><span>{t('nav.ops')}</span></button>
        <button className={section === 'more' ? 'on' : ''} onClick={() => nav('more')}><Menu size={22} /><span>{t('nav.more')}</span>{crit > 0 && <i className="nav-dot" />}</button>
      </nav>

      <QuickCapture d={d} />
      <RecoverySheet />
      <LockScreen />
    </div>
  );
}

function DriveBtn() {
  const { set, t } = useApp();
  return <button className="icon-btn" onClick={() => set({ driving: true })} aria-label={t('drive.title')} title={t('drive.title')}><CarFront size={20} /></button>;
}
