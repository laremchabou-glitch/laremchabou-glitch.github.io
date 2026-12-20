/**
 * Start-up watchdog. If the app has not shown its first screen after a few seconds
 * (database not opening, a broken update in the cache, a crash), a rescue panel appears
 * instead of an endless spinner. It never deletes the user's data.
 */
import { db } from './db';
import { lastStep, trace } from './trace';

let diagSent = false;
function report() {
  if (diagSent) return;
  diagSent = true;
  void import('./sync').then((m) => m.sendDiagnostic(stage)).catch(() => undefined);
}

let booted = false;
let stage = 'start';
let lastError = '';
let timer: number | undefined;

export function bootStage(s: string) { stage = s; }
export function bootError(e: unknown) {
  lastError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  showRescue(true);
}
export function markBooted() {
  booted = true;
  window.clearTimeout(timer);
  document.getElementById('boot-rescue')?.remove();
}

/**
 * When the app comes back on screen, check that the database still answers. If another copy
 * of the app (frozen in the background by Android) is holding it, saving would hang silently:
 * show the rescue panel instead, with the way out (force-stop Chrome).
 */
function healthCheck() {
  if (!booted || document.visibilityState !== 'visible') return;
  let done = false;
  void db.meta.get('welcomed').then(() => { done = true; }, () => { done = true; });
  window.setTimeout(() => { if (!done) { stage = 'db-locked'; showRescue(true); } }, 6000);
}

export function startWatchdog(ms = 9000) {
  document.addEventListener('visibilitychange', healthCheck);
  window.setInterval(healthCheck, 30_000);
  // Open the database early, so a failure is reported instead of waiting forever.
  bootStage('db-open');
  db.on('blocked', () => { bootStage('db-blocked'); });
  // Another copy of the app (newer version) needs the database: give it up and reload.
  db.on('versionchange', () => { db.close(); window.setTimeout(() => location.reload(), 200); return false; });
  db.open().then(() => bootStage('db-ready')).catch(bootError);
  window.addEventListener('error', (e) => { if (!booted) bootError(e.error ?? e.message); });
  window.addEventListener('unhandledrejection', (e) => { if (!booted && String(e.reason).includes('Dexie')) bootError(e.reason); });
  timer = window.setTimeout(() => showRescue(), ms);
}

const TXT = {
  ar: { locked: 'قاعدة البيانات محجوزة من نسخة أخرى للتطبيق', title: 'التطبيق يتأخر في الفتح', body: 'بياناتك لم تُحذف. جرّب «إصلاح» أولاً.', reload: 'إعادة المحاولة', repair: 'إصلاح (دون حذف البيانات)', help: 'إن بقي عالقاً: نسخة أخرى من التطبيق مفتوحة في الخلفية. أغلق Chrome بالكامل (الإعدادات ← التطبيقات ← Chrome ← فرض الإيقاف) ثم افتح التطبيق من أيقونة واحدة فقط.' },
  fr: { locked: 'Base de données bloquée par une autre copie de l’application', title: 'L’application tarde à s’ouvrir', body: 'Vos données ne sont pas supprimées. Essayez « Réparer » d’abord.', reload: 'Réessayer', repair: 'Réparer (sans effacer les données)', help: 'Si cela persiste, une autre copie de l’application est ouverte en arrière-plan : forcez l’arrêt de Chrome (Paramètres › Applications › Chrome › Forcer l’arrêt), puis rouvrez l’application depuis une seule icône.' },
  en: { locked: 'Database held by another copy of the app', title: 'The app is taking too long to open', body: 'Your data has not been deleted. Try “Repair” first.', reload: 'Try again', repair: 'Repair (keeps your data)', help: 'If it persists: force-stop Chrome (Settings › Apps › Chrome › Force stop), then reopen the app.' }
};

function lang(): keyof typeof TXT {
  try {
    const s = JSON.parse(localStorage.getItem('ops-os-settings') || '{}');
    if (s.lang === 'ar' || s.lang === 'en' || s.lang === 'fr') return s.lang;
  } catch { /* ignore */ }
  return (navigator.language || '').startsWith('ar') ? 'ar' : 'fr';
}

/** Remove the cached copy of the app (service worker + caches), keep IndexedDB, reload. */
async function repair() {
  try { db.close(); } catch { /* ignore */ }
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch { /* ignore */ }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch { /* ignore */ }
  location.reload();
}

function showRescue(force = false) {
  if ((booted && !force) || document.getElementById('boot-rescue')) return;
  const L = lang(), t = TXT[L];
  const box = document.createElement('div');
  box.id = 'boot-rescue';
  box.dir = L === 'ar' ? 'rtl' : 'ltr';
  box.innerHTML = `<div class="boot-card"><h2></h2><p class="b"></p>
    <button class="btn primary big" data-a="repair"></button>
    <button class="btn big" data-a="reload"></button>
    <p class="h"></p><p class="d"></p></div>`;
  box.querySelector('h2')!.textContent = stage === 'db-locked' ? t.locked : t.title;
  box.querySelector('.b')!.textContent = t.body;
  box.querySelector('[data-a=repair]')!.textContent = t.repair;
  box.querySelector('[data-a=reload]')!.textContent = t.reload;
  box.querySelector('.h')!.textContent = t.help;
  box.querySelector('.d')!.textContent = `code: ${stage}${lastError ? ' · ' + lastError : ''} · ${lastStep()}`;
  trace('rescue: ' + stage);
  report();
  box.querySelector('[data-a=repair]')!.addEventListener('click', () => void repair());
  box.querySelector('[data-a=reload]')!.addEventListener('click', () => location.reload());
  document.body.appendChild(box);
}
