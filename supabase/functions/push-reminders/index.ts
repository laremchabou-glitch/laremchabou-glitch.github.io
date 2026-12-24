// AM Operations — reminders sent as push notifications, even when the app is closed.
// Called every 5 minutes by pg_cron (header x-cron-secret), and by the app for a test
// notification (Authorization: Bearer <user JWT>, body {"action":"test"}).
// Reminders can also go out as Telegram messages from the user's own bot (actions tg-link / tg-test),
// so a smartwatch that only lists a few apps (Telegram…) shows them.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const WINDOW = 15 * 60_000; // an event is sent if it fell due in the last 15 minutes
const MAX_PER_RUN = 4;      // more than this → one grouped notification
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

type Lang = 'fr' | 'en' | 'ar';
type Prefs = {
  lang?: Lang; quietStart?: string; quietEnd?: string; tz?: number; cats?: Record<string, boolean>;
  workStart?: string; workEnd?: string; chargeHours?: number;
  routines?: { morning?: boolean; morningList?: string; evening?: boolean; charge?: boolean; chargeAt?: string };
};
type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; prefs: Prefs };
type Ev = { key: string; at: number; cat: string; title: string; body: string; url: string; act?: string[] }; // act: Telegram button codes
type Rec = Record<string, unknown>;

const T: Record<string, [string, string, string]> = {
  task: ['Échéance : ', 'Due: ', 'موعد مهمة: '],
  call: ['Rappeler : ', 'Call back: ', 'أعد الاتصال: '],
  note: ['Rappel : ', 'Reminder: ', 'تذكير: '],
  key: ['Clé à récupérer : ', 'Key due back: ', 'مفتاح يجب استرجاعه: '],
  holder: ['Chez ', 'With ', 'عند '],
  digest: ['Votre journée', 'Your day', 'يومك'],
  overdue: [' tâche(s) en retard', ' overdue task(s)', ' مهمة متأخرة'],
  today: [' échéance(s) aujourd’hui', ' due today', ' موعد اليوم'],
  callbacks: [' appel(s) à rappeler', ' call(s) to return', ' مكالمة يجب إعادتها'],
  docs: [' document(s) véhicule à renouveler (≤ 7 j)', ' vehicle document(s) to renew (≤ 7 d)', ' وثيقة مركبة يجب تجديدها (≤ 7 أيام)'],
  more: [' rappels', ' reminders', ' تذكيرات'],
  test: ['Test réussi ✅', 'Test passed ✅', 'نجح الاختبار ✅'],
  testBody: ['Les rappels arriveront ici, même application fermée.', 'Reminders will arrive here, even with the app closed.', 'ستصلك التذكيرات هنا حتى والتطبيق مغلق.']
};
T.tgLinked = ['Telegram relié ✅ Les rappels AM Operations arriveront ici.', 'Telegram linked ✅ AM Operations reminders will arrive here.', 'تم ربط Telegram ✅ ستصلك تذكيرات AM Operations هنا.'];
T.open = ['Ouvrir', 'Open', 'فتح'];
T.bDone = ['✅ Fait', '✅ Done', '✅ تمّ'];
T.bSnooze = ['⏰ +1 h', '⏰ +1 h', '⏰ بعد ساعة'];
T.bTick = ['✅ Tout coché', '✅ All ticked', '✅ أشّرت على الكل'];
T.bCharged = ['🔋 Tout chargé', '🔋 All charged', '🔋 شحنت الكل'];
T.morning = ['☀️ ', '☀️ ', '☀️ '];
T.evening = ['🌙 Fin de journée : ', '🌙 End of day: ', '🌙 نهاية اليوم: '];
T.charge = ['🔋 À charger ce soir', '🔋 Charge tonight', '🔋 اشحن الليلة'];
T.left = [' restant(s)', ' left', ' متبقٍ'];
const APP = 'https://laremchabou-glitch.github.io';
const tr = (k: string, l: Lang) => T[k][l === 'en' ? 1 : l === 'ar' ? 2 : 0];
const hm = (s = '00:00') => { const [h, m] = s.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const localMin = (ts: number, tz: number) => { const d = new Date(ts + tz * 60_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const localDate = (ts: number, tz: number) => new Date(ts + tz * 60_000).toISOString().slice(0, 10);
function quiet(p: Prefs, ts: number) {
  const a = hm(p.quietStart || '21:00'), b = hm(p.quietEnd || '06:00'), c = localMin(ts, p.tz ?? 60);
  return a === b ? false : a < b ? c >= a && c < b : c >= a || c < b;
}

function events(recs: { tbl: string; data: Rec }[], p: Prefs, now: number): Ev[] {
  const l = p.lang || 'fr', cats = p.cats || {}, tz = p.tz ?? 60, out: Ev[] = [];
  const on = (c: string) => cats[c] !== false;
  let overdue = 0, today = 0, callbacks = 0, docs = 0;
  const day = localDate(now, tz);
  for (const { tbl, data: d } of recs) {
    if (d.demo) continue;
    if (tbl === 'tasks' && typeof d.deadline === 'number' && !['done', 'cancelled'].includes(String(d.status))) {
      if (on('tasks')) out.push({ key: `task:${d.id}:${d.deadline}`, at: d.deadline, cat: 'tasks', title: tr('task', l) + d.title, body: String(d.code || ''), url: `/#/task/${d.id}`, act: [`d|t|${d.id}`, `s|t|${d.id}`] });
      if (d.deadline < now) overdue++; else if (localDate(d.deadline, tz) === day) today++;
    }
    if (tbl === 'calls' && d.callbackRequired && typeof d.callbackAt === 'number' && d.status !== 'resolved') {
      if (on('calls')) out.push({ key: `call:${d.id}:${d.callbackAt}`, at: d.callbackAt, cat: 'calls', title: tr('call', l) + d.callerName, body: String(d.subject || '') + (d.phone ? ` · ${d.phone}` : ''), url: `/#/call/${d.id}`, act: [`d|c|${d.id}`, `s|c|${d.id}`] });
      if (d.callbackAt <= now + 86_400_000) callbacks++;
    }
    if (tbl === 'notes' && d.kind === 'reminder' && typeof d.remindAt === 'number' && !d.done && on('reminders')) {
      out.push({ key: `note:${d.id}:${d.remindAt}`, at: d.remindAt, cat: 'reminders', title: tr('note', l) + String(d.text).split('\n')[0].slice(0, 80), body: '', url: '/#/notes', act: [`d|n|${d.id}`, `s|n|${d.id}`] });
    }
    if (tbl === 'keys' && typeof d.expectedReturnAt === 'number' && ['driver', 'manager', 'awaiting_return'].includes(String(d.status)) && on('keys')) {
      out.push({ key: `key:${d.id}:${d.expectedReturnAt}`, at: d.expectedReturnAt, cat: 'keys', title: tr('key', l) + d.description, body: d.holder ? tr('holder', l) + d.holder : '', url: `/#/key/${d.id}`, act: [`s|k|${d.id}`] });
    }
    if (tbl === 'vehicles' && on('vehicles')) {
      for (const f of ['insuranceExpiry', 'inspectionExpiry']) if (typeof d[f] === 'number' && (d[f] as number) < now + 7 * 86_400_000) docs++;
    }
  }
  // Routines: morning checklist, end-of-day checklist, devices to charge (only if something is left).
  const r = p.routines || {}, at = (hhmm: number) => { const d0 = new Date(now + tz * 60_000); d0.setUTCHours(0, 0, 0, 0); return d0.getTime() - tz * 60_000 + hhmm * 60_000; };
  const lists = new Map(recs.filter((x) => x.tbl === 'checklists').map((x) => [String(x.data.id), x.data]));
  const states = new Map(recs.filter((x) => x.tbl === 'checklistStates').map((x) => [String(x.data.id), x.data]));
  const pending = (id: string) => {
    const c = lists.get(id) as { name?: string; items?: { id: string; label: string }[] } | undefined;
    if (!c?.items?.length) return null;
    const done = new Set(((states.get(`${id}|${day}`) as { checked?: string[] } | undefined)?.checked) || []);
    const left = c.items.filter((i) => !done.has(i.id));
    return left.length ? { name: String(c.name), left } : null;
  };
  if (r.morning !== false) {
    const id = r.morningList || 'cl-room', pd = pending(id);
    if (pd) out.push({ key: `rt-m:${id}:${day}`, at: at(hm(p.workStart || '07:30') - 45), cat: 'routine', title: tr('morning', l) + pd.name, body: pd.left.map((i) => '▫️ ' + i.label).join('\n'), url: `/#/equipment?open=${encodeURIComponent(id)}`, act: [`k|${id}|${day}`] });
  }
  if (r.evening !== false) {
    const id = 'cl-eod', pd = pending(id);
    if (pd) out.push({ key: `rt-e:${day}`, at: at(hm(p.workEnd || '16:30') - 15), cat: 'routine', title: tr('evening', l) + pd.left.length + tr('left', l), body: pd.left.map((i) => '▫️ ' + i.label).join('\n'), url: `/#/equipment?open=${id}`, act: [`k|${id}|${day}`] });
  }
  if (r.charge !== false) {
    const limit = (p.chargeHours || 20) * 3_600_000;
    const due = recs.filter((x) => x.tbl === 'equipment' && x.data.electronic && (!x.data.lastChargedAt || now - Number(x.data.lastChargedAt) > limit)).map((x) => String(x.data.name));
    if (due.length) out.push({ key: `rt-c:${day}`, at: at(hm(r.chargeAt || '20:00')), cat: 'routine', title: tr('charge', l), body: due.map((n) => '🔌 ' + n).join('\n'), url: '/#/equipment?tab=equipment', act: [`c|${day}`] });
  }
  // Morning summary at 07:30 local time (sent once a day, only if there is something to say).
  const m = localMin(now, tz);
  if (m >= hm('07:30') && m < hm('07:30') + 15) {
    const lines = [overdue && overdue + tr('overdue', l), today && today + tr('today', l), callbacks && callbacks + tr('callbacks', l), docs && docs + tr('docs', l)].filter(Boolean);
    if (lines.length) out.push({ key: `digest:${day}`, at: now, cat: 'digest', title: tr('digest', l), body: lines.join(' · '), url: '/#/' });
  }
  return out.filter((e) => e.at <= now && e.at > now - WINDOW);
}

async function send(cfg: Record<string, string>, s: Sub, payload: unknown): Promise<boolean> {
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
      vapidDetails: { subject: 'mailto:noreply@laremchabou-glitch.github.io', publicKey: cfg.vapid_public, privateKey: cfg.vapid_private },
      TTL: 3600, urgency: 'high'
    });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint); // phone unsubscribed
    else console.error('push failed', code, (e as Error).message);
    return false;
  }
}

type Tg = { user_id: string; bot_token: string; bot_name?: string; chat_id?: number; prefs: Prefs };
const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function tgCall(token: string, method: string, params: Record<string, unknown> = {}) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) });
  return await r.json() as { ok: boolean; result?: any; description?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
async function tgSend(t: Tg, m: { title: string; body: string; url: string; act?: string[] }, l: Lang): Promise<boolean> {
  if (!t.chat_id) return false;
  const label = (c: string) => tr(c[0] === 'd' ? 'bDone' : c[0] === 's' ? 'bSnooze' : c[0] === 'k' ? 'bTick' : 'bCharged', l);
  const keyboard = [
    ...(m.act?.length ? [m.act.map((c) => ({ text: label(c), callback_data: c }))] : []),
    [{ text: tr('open', l) + ' ›', url: APP + m.url }]
  ];
  const text = `<b>${esc(m.title)}</b>${m.body ? '\n' + esc(m.body) : ''}`;
  const r = await tgCall(t.bot_token, 'sendMessage', { chat_id: t.chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: keyboard } });
  if (!r.ok) console.error('telegram failed', r.description);
  return r.ok;
}
/** Point the bot's buttons at the tg-webhook function (secret checked there). */
async function tgHook(t: Tg): Promise<boolean> {
  const secret = crypto.randomUUID().replace(/-/g, '');
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/tg-webhook?u=${t.user_id}`;
  const r = await tgCall(t.bot_token, 'setWebhook', { url, secret_token: secret, allowed_updates: ['callback_query', 'message'] });
  if (r.ok) await sb.from('telegram_links').update({ webhook_secret: secret }).eq('user_id', t.user_id);
  else console.error('setWebhook failed', r.description);
  return r.ok;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  const { data: cfg, error } = await sb.rpc('push_config');
  if (error || !cfg?.vapid_private) return json({ error: 'config' }, 500);
  const now = Date.now();

  // Test from the app: the signed-in user only.
  const body = await req.json().catch(() => ({}));
  if (['test', 'tg-link', 'tg-test'].includes(body?.action)) {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
    const { data: u } = await sb.auth.getUser(jwt);
    if (!u?.user) return json({ error: 'auth' }, 401);
    if (body.action !== 'test') {
      const { data: t } = await sb.from('telegram_links').select('*').eq('user_id', u.user.id).maybeSingle();
      if (!t) return json({ error: 'no-token' }, 400);
      const l = (t.prefs?.lang || 'fr') as Lang;
      if (body.action === 'tg-link') {
        const me = await tgCall(t.bot_token, 'getMe');
        if (!me.ok) return json({ error: 'bad-token' }, 400);
        await tgCall(t.bot_token, 'deleteWebhook'); // getUpdates only works without a webhook
        const up = await tgCall(t.bot_token, 'getUpdates', { limit: 100 });
        const msgs = ((up.result || []) as any[]).map((x) => x.message).filter((m) => m?.chat?.type === 'private'); // eslint-disable-line @typescript-eslint/no-explicit-any
        const chat = msgs.length ? msgs[msgs.length - 1].chat.id : t.chat_id;
        if (!chat) { if (t.chat_id) await tgHook(t as Tg); return json({ error: 'no-start', bot: me.result.username }, 400); }
        await sb.from('telegram_links').update({ chat_id: chat, bot_name: me.result.username, updated_at: new Date().toISOString() }).eq('user_id', u.user.id);
        await tgHook({ ...t, chat_id: chat } as Tg);
        await tgSend({ ...t, chat_id: chat } as Tg, { title: tr('tgLinked', l), body: '', url: '/#/' }, l);
        return json({ ok: true, bot: me.result.username });
      }
      const ok = await tgSend(t as Tg, { title: tr('test', l), body: tr('testBody', l), url: '/#/' }, l);
      return json({ ok });
    }
    const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', u.user.id);
    let ok = 0;
    for (const s of (subs || []) as Sub[]) {
      const l = s.prefs?.lang || 'fr';
      if (await send(cfg, s, { title: tr('test', l), body: tr('testBody', l), url: '/#/', tag: 'test' })) ok++;
    }
    return json({ sent: ok, devices: subs?.length || 0 });
  }

  // Scheduled run (and a self-test of the signing/encryption, server only).
  if (req.headers.get('x-cron-secret') !== cfg.push_cron) return json({ error: 'forbidden' }, 403);
  if (body?.action === 'tg-hook-all') {
    const { data: all } = await sb.from('telegram_links').select('*').not('chat_id', 'is', null);
    let n = 0;
    for (const t of (all || []) as Tg[]) if (await tgHook(t)) n++;
    return json({ hooked: n });
  }
  if (body?.action === 'selftest' && body.sub) {
    try {
      await webpush.sendNotification(body.sub, JSON.stringify({ title: 'selftest' }), { vapidDetails: { subject: 'mailto:noreply@laremchabou-glitch.github.io', publicKey: cfg.vapid_public, privateKey: cfg.vapid_private } });
      return json({ ok: true });
    } catch (e) { return json({ statusCode: (e as { statusCode?: number }).statusCode, message: (e as Error).message }); }
  }
  const { data: subs } = await sb.from('push_subscriptions').select('*');
  const { data: tgs } = await sb.from('telegram_links').select('*').not('chat_id', 'is', null);
  const byUser = new Map<string, Sub[]>();
  const tgBy = new Map<string, Tg>(((tgs || []) as Tg[]).map((t) => [t.user_id, t]));
  for (const s of (subs || []) as Sub[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);
  for (const uid of tgBy.keys()) if (!byUser.has(uid)) byUser.set(uid, []);
  let sent = 0;
  for (const [uid, list] of byUser) {
    const tg = tgBy.get(uid);
    const p = list[0]?.prefs || tg?.prefs || {};
    const { data: base } = await sb.from('records').select('tbl,data').eq('user_id', uid).eq('deleted', false).in('tbl', ['tasks', 'calls', 'notes', 'keys', 'vehicles', 'equipment', 'checklists']).limit(5000);
    // today's ticks only (one row per list per day, so the table keeps growing)
    const { data: ticks } = await sb.from('records').select('tbl,data').eq('user_id', uid).eq('deleted', false).eq('tbl', 'checklistStates').like('id', `%|${localDate(now, p.tz ?? 60)}`);
    const recs = [...(base || []), ...(ticks || [])];
    // Quiet hours: only the reminders you set yourself at a precise time still go out;
    // deadlines, call-backs and keys wait for the morning summary.
    const isQuiet = quiet(p, now);
    const evs = events((recs || []) as { tbl: string; data: Rec }[], p, now).filter((e) => !isQuiet || e.cat === 'reminders');
    if (!evs.length) continue;
    // claim the keys first, so two overlapping runs never send the same reminder
    const { data: claimed } = await sb.from('push_sent').upsert(evs.map((e) => ({ user_id: uid, key: e.key })), { onConflict: 'user_id,key', ignoreDuplicates: true }).select('key');
    const fresh = evs.filter((e) => claimed?.some((c) => c.key === e.key));
    if (!fresh.length) continue;
    const l = p.lang || 'fr';
    const rt = fresh.filter((e) => e.cat === 'routine'), other = fresh.filter((e) => e.cat !== 'routine');
    const msgs = [
      ...rt.map((e) => ({ title: e.title, body: e.body, url: e.url, tag: e.key, act: e.act })),
      ...(other.length > MAX_PER_RUN
        ? [{ title: other.length + tr('more', l), body: other.map((e) => e.title).join(' · ').slice(0, 300), url: '/#/notifications', tag: 'group' }]
        : other.map((e) => ({ title: e.title, body: e.body, url: e.url, tag: e.key, act: e.act })))
    ];
    for (const s of list) for (const m of msgs) if (await send(cfg, s, m)) sent++;
    if (tg) for (const m of msgs) if (await tgSend(tg, m, l)) sent++;
  }
  await sb.from('push_sent').delete().lt('sent_at', new Date(now - 30 * 86_400_000).toISOString());
  return json({ sent });
});
