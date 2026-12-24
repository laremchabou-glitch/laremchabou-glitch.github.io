// AM Operations — buttons under the Telegram reminders (✅ done, ⏰ +1 h, ✅ all ticked, 🔋 all charged).
// Telegram calls this URL (?u=<user id>) with the secret set at link time in the
// X-Telegram-Bot-Api-Secret-Token header. Changes are written to the synced records;
// the phone picks them up at its next sync (a change made on the phone meanwhile wins).
import { createClient } from 'npm:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
type Lang = 'fr' | 'en' | 'ar';
type Rec = Record<string, unknown> & { history?: { at: number; text: string }[] };
const HOUR = 3_600_000;
const TBL: Record<string, string> = { t: 'tasks', c: 'calls', n: 'notes', k: 'keys' };
const T: Record<string, [string, string, string]> = {
  done: ['✅ Fait', '✅ Done', '✅ تمّ'],
  called: ['✅ Rappelé', '✅ Called back', '✅ تمّ الاتصال'],
  snoozed: ['⏰ Reporté d’1 h', '⏰ Snoozed 1 h', '⏰ أُجّل ساعة'],
  ticked: ['✅ Liste cochée', '✅ List ticked', '✅ القائمة مؤشَّرة'],
  charged: ['🔋 Appareils notés chargés', '🔋 Devices marked charged', '🔋 سُجّلت الأجهزة مشحونة'],
  gone: ['Élément introuvable (supprimé ?)', 'Item not found (deleted?)', 'العنصر غير موجود (محذوف؟)'],
  histDone: ['Terminée via Telegram', 'Done via Telegram', 'أُنجزت عبر Telegram'],
  histSnooze: ['Reportée d’1 h via Telegram', 'Snoozed 1 h via Telegram', 'أُجّلت ساعة عبر Telegram'],
  hello: ['Les rappels AM Operations arrivent ici. Utilisez les boutons sous chaque message.', 'AM Operations reminders arrive here. Use the buttons under each message.', 'تذكيرات AM Operations تصل هنا. استعمل الأزرار تحت كل رسالة.']
};
const tr = (k: string, l: Lang) => T[k][l === 'en' ? 1 : l === 'ar' ? 2 : 0];
const localDate = (ts: number, tz: number) => new Date(ts + tz * 60_000).toISOString().slice(0, 10);

Deno.serve(async (req) => {
  const ok = () => new Response('ok');
  const uid = new URL(req.url).searchParams.get('u');
  if (!uid) return new Response('forbidden', { status: 403 });
  const { data: link } = await sb.from('telegram_links').select('*').eq('user_id', uid).maybeSingle();
  const secret = req.headers.get('x-telegram-bot-api-secret-token');
  if (!link?.webhook_secret || secret !== link.webhook_secret) return new Response('forbidden', { status: 403 });
  const upd = await req.json().catch(() => ({}));
  const tg = (method: string, params: Record<string, unknown>) =>
    fetch(`https://api.telegram.org/bot${link.bot_token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) });
  const l = (link.prefs?.lang || 'fr') as Lang, tz = link.prefs?.tz ?? 60;

  // a typed message: short help (only from the linked chat)
  if (upd.message && String(upd.message.chat?.id) === String(link.chat_id)) {
    await tg('sendMessage', { chat_id: link.chat_id, text: tr('hello', l) });
    return ok();
  }
  const cq = upd.callback_query;
  if (!cq || String(cq.message?.chat?.id) !== String(link.chat_id)) return ok(); // someone else's chat: ignore
  const [a, x, y] = String(cq.data || '').split('|');
  const now = Date.now();

  const get = async (tbl: string, id: string) => {
    const { data } = await sb.from('records').select('data').eq('user_id', uid).eq('tbl', tbl).eq('id', id).eq('deleted', false).maybeSingle();
    return data?.data as Rec | undefined;
  };
  const put = (tbl: string, id: string, data: Rec) =>
    sb.from('records').upsert({ user_id: uid, tbl, id, data, deleted: false }, { onConflict: 'user_id,tbl,id' });
  const hist = (r: Rec, text: string) => { if (Array.isArray(r.history)) r.history = [...r.history, { at: now, text }]; };

  let answer = '';
  if (a === 'noop') answer = '';
  else if ((a === 'd' || a === 's') && TBL[x]) {
    const tbl = TBL[x], r = await get(tbl, y);
    if (!r) answer = tr('gone', l);
    else {
      if (a === 'd') {
        if (tbl === 'tasks') { r.status = 'done'; r.completedAt = now; hist(r, tr('histDone', l)); }
        if (tbl === 'calls') { r.status = 'resolved'; hist(r, tr('histDone', l)); }
        if (tbl === 'notes') r.done = true;
        answer = tbl === 'calls' ? tr('called', l) : tr('done', l);
      } else {
        const later = now + HOUR;
        if (tbl === 'tasks') r.deadline = later;
        if (tbl === 'calls') r.callbackAt = later;
        if (tbl === 'notes') r.remindAt = later;
        if (tbl === 'keys') r.expectedReturnAt = later;
        hist(r, tr('histSnooze', l));
        answer = tr('snoozed', l);
      }
      if ('updatedAt' in r) r.updatedAt = now;
      await put(tbl, y, r);
    }
  } else if (a === 'k') { // tick a whole checklist for that day
    const list = await get('checklists', x) as { items?: { id: string }[] } | undefined;
    if (!list) answer = tr('gone', l);
    else {
      const id = `${x}|${y}`;
      await put('checklistStates', id, { id, checklistId: x, date: y, checked: (list.items || []).map((i) => i.id) });
      answer = tr('ticked', l);
    }
  } else if (a === 'c') { // every device that needed charging is now charged
    const { data } = await sb.from('records').select('id,data').eq('user_id', uid).eq('tbl', 'equipment').eq('deleted', false);
    const limit = (link.prefs?.chargeHours || 20) * HOUR;
    for (const e of data || []) {
      const d = e.data as Rec;
      if (d.electronic && (!d.lastChargedAt || now - Number(d.lastChargedAt) > limit)) await put('equipment', e.id, { ...d, lastChargedAt: now });
    }
    answer = tr('charged', l);
  }

  await tg('answerCallbackQuery', { callback_query_id: cq.id, text: answer || undefined });
  if (answer) {
    // replace the buttons with the result, keep the "open" link if there was one
    const rows = (cq.message?.reply_markup?.inline_keyboard || []) as { text: string; url?: string }[][];
    const open = rows.flat().find((b) => b.url);
    const time = new Date(now + tz * 60_000).toISOString().slice(11, 16);
    await tg('editMessageReplyMarkup', {
      chat_id: link.chat_id, message_id: cq.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: `${answer} · ${time}`, callback_data: 'noop' }], ...(open ? [[open]] : [])] }
    });
  }
  void localDate;
  return ok();
});
