import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { X, ChevronLeft, Search, FileText, FileSpreadsheet, Printer, Download, Inbox } from 'lucide-react';
import { useApp } from './store';
import { matches, toLocalInput, fromLocalInput, toDateInput, fromDateInput, inArtifact } from './utils';
import type { Data } from './data';
import { runExport, type ExportFormat, type Report } from './export';

export function Page({ title, back, actions, children, sub }: { title: string; back?: boolean; actions?: ReactNode; children: ReactNode; sub?: ReactNode }) {
  const { back: goBack, t } = useApp();
  return (
    <div className="page">
      <div className="page-head">
        {back && (
          <button className="icon-btn" onClick={goBack} aria-label={t('back')}>
            <ChevronLeft className="flip" size={22} />
          </button>
        )}
        <div className="grow min0">
          <h1 className="page-title">{title}</h1>
          {sub && <div className="page-sub">{sub}</div>}
        </div>
        {actions && <div className="row gap-s">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Card({ title, icon, right, children, className = '', onTitle }: { title?: ReactNode; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; onTitle?: () => void }) {
  return (
    <section className={'card ' + className}>
      {title && (
        <div className="card-head">
          <button className="card-title" onClick={onTitle} disabled={!onTitle}>
            {icon}
            <span>{title}</span>
          </button>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={28} strokeWidth={1.5} />
      <p>{text}</p>
      {action}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: string; children: ReactNode }) {
  return <span className={'badge ' + tone}>{children}</span>;
}

export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const { t } = useApp();
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.classList.add('noscroll');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll'); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t('close')}><X size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, full }: { label: string; children: ReactNode; hint?: string; full?: boolean }) {
  return (
    <label className={'field' + (full ? ' full' : '')}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Chips<V extends string | number>({ value, options, onChange, small }: { value: V | undefined; options: { v: V; label: ReactNode; tone?: string }[]; onChange: (v: V) => void; small?: boolean }) {
  return (
    <div className={'chips' + (small ? ' small' : '')} role="radiogroup">
      {options.map((o) => (
        <button type="button" role="radio" aria-checked={value === o.v} key={String(o.v)} className={'chip ' + (o.tone || '') + (value === o.v ? ' on' : '')} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-ui" />
      <span>{label}</span>
    </label>
  );
}

export function DateTimeInput({ value, onChange, dateOnly }: { value?: number; onChange: (v: number | undefined) => void; dateOnly?: boolean }) {
  return dateOnly ? (
    <input className="input" type="date" value={toDateInput(value)} onChange={(e) => onChange(fromDateInput(e.target.value))} />
  ) : (
    <input className="input" type="datetime-local" value={toLocalInput(value)} onChange={(e) => onChange(fromLocalInput(e.target.value))} />
  );
}

/** Free text with suggestions from the people directory (native searchable datalist). */
export function PersonInput({ value, onChange, data, placeholder }: { value?: string; onChange: (v: string) => void; data: Data; placeholder?: string }) {
  const id = useId();
  return (
    <>
      <input className="input" list={id} value={value || ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
      <datalist id={id}>
        {data.people.map((p) => (
          <option key={p.id} value={p.name}>{p.position}</option>
        ))}
      </datalist>
    </>
  );
}

export interface ComboOpt { id: string; label: string; sub?: string }
/** Searchable dropdown storing an id. */
export function Combo({ value, onChange, options, placeholder }: { value?: string; onChange: (id: string | undefined) => void; options: ComboOpt[]; placeholder?: string }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const cur = options.find((o) => o.id === value);
  const list = useMemo(() => options.filter((o) => matches(q, o.label, o.sub)).slice(0, 50), [options, q]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="combo" ref={ref}>
      {open ? (
        <div className="input-icon">
          <Search size={16} />
          <input className="input" autoFocus value={q} placeholder={t('search')} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'Enter' && list[0]) { e.preventDefault(); onChange(list[0].id); setOpen(false); } }} />
        </div>
      ) : (
        <button type="button" className="input combo-btn" onClick={() => { setQ(''); setOpen(true); }}>
          <span className={cur ? '' : 'muted'}>{cur ? cur.label + (cur.sub ? ' · ' + cur.sub : '') : placeholder || t('choose')}</span>
          {cur && (
            <span className="combo-x" role="button" aria-label={t('clear')} onClick={(e) => { e.stopPropagation(); onChange(undefined); }}>
              <X size={14} />
            </span>
          )}
        </button>
      )}
      {open && (
        <div className="combo-list">
          {list.length === 0 && <div className="combo-item muted">{t('noResults')}</div>}
          {list.map((o) => (
            <button type="button" key={o.id} className={'combo-item' + (o.id === value ? ' on' : '')} onClick={() => { onChange(o.id); setOpen(false); }}>
              <b>{o.label}</b> {o.sub && <span className="muted">{o.sub}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const vehicleOpts = (d: Data): ComboOpt[] => d.vehicles.map((v) => ({ id: v.id, label: v.reg, sub: v.type + (v.driver ? ' · ' + v.driver : '') }));

export function ExportBar({ make, formats = ['pdf', 'xlsx', 'csv', 'print'] }: { make: (f: ExportFormat) => Report | Promise<Report>; formats?: ExportFormat[] }) {
  const { t, s, toast } = useApp();
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const icons = { pdf: <FileText size={16} />, xlsx: <FileSpreadsheet size={16} />, csv: <Download size={16} />, print: <Printer size={16} /> };
  return (
    <div className="row gap-s wrap">
      {formats.filter((f) => f !== 'print' || !inArtifact()).map((f) => (
        <button
          key={f}
          className="btn small"
          disabled={!!busy}
          onClick={async () => {
            setBusy(f);
            try {
              await runExport(await make(f), f, `${t('app.name')} — ${s.name || ''} — ${new Date().toLocaleString()}`, s.lang === 'en' ? ',' : ';');
              if (f !== 'print') toast(t('exported'));
            } catch (e) {
              console.error(e);
              toast(t('exportFailed'));
            } finally {
              setBusy(null);
            }
          }}
        >
          {icons[f]} {busy === f ? '…' : t('fmt.' + f)}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { t } = useApp();
  return (
    <div className="input-icon">
      <Search size={16} />
      <input className="input" type="search" value={value} placeholder={placeholder || t('search')} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Tabs<V extends string>({ value, onChange, tabs }: { value: V; onChange: (v: V) => void; tabs: { v: V; label: string; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((x) => (
        <button key={x.v} role="tab" aria-selected={value === x.v} className={'tab' + (value === x.v ? ' on' : '')} onClick={() => onChange(x.v)}>
          {x.label}
          {x.count != null && <span className="tab-count">{x.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, tone, icon, onClick }: { label: string; value: ReactNode; tone?: string; icon?: ReactNode; onClick?: () => void }) {
  return (
    <button className={'stat ' + (tone || '')} onClick={onClick} disabled={!onClick}>
      <span className="stat-top">{icon}<span className="stat-v">{value}</span></span>
      <span className="stat-l">{label}</span>
    </button>
  );
}

export function useSessionState<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const r = sessionStorage.getItem('ss-' + key);
      return r ? (JSON.parse(r) as T) : init;
    } catch { return init; }
  });
  const set = (n: T) => { setV(n); try { sessionStorage.setItem('ss-' + key, JSON.stringify(n)); } catch { /* ignore */ } };
  return [v, set];
}
