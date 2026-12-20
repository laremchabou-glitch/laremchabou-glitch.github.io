import { useEffect, useRef, useState } from 'react';
import { db } from './db';

type Tbl = 'calls' | 'keys' | 'incidents' | 'vehicles' | 'people' | 'expenses' | 'cashIns';

/**
 * Local draft of a record whose field edits are written to IndexedDB automatically
 * (debounced). Only the fields edited in the form are written, so concurrent
 * changes made by actions (status, history…) are never overwritten.
 */
export function useAutosave<T extends { id: string }>(table: Tbl, stored: T | undefined): [T | undefined, (p: Partial<T>) => void] {
  const [draft, setDraft] = useState<T | undefined>(stored);
  const pending = useRef<Partial<T>>({});
  const timer = useRef<number>();
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setDraft(stored);
  }, [stored]);

  const flush = async () => {
    if (!stored) return;
    const p = pending.current;
    pending.current = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db as any)[table].update(stored.id, p);
    dirty.current = false;
  };
  useEffect(() => () => { window.clearTimeout(timer.current); if (dirty.current) void flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (p: Partial<T>) => {
    setDraft((d) => (d ? { ...d, ...p } : d));
    pending.current = { ...pending.current, ...p };
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 500);
  };
  return [draft, set];
}
