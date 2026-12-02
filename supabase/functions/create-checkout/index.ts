// Starts a Cashfree payment for a PlayForge gem pack, bundle, single avatar item or PlayForge Plus pass.
// Secrets (Supabase dashboard → Edge Functions → Secrets):
//   CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_ENV = "production" (or "sandbox" for testing)
// (or the same names stored in Supabase Vault).
import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Cashfree settings: Edge Function secrets if set, otherwise the encrypted Supabase Vault.
let cfCache: { at: number; appId?: string; secret?: string; mode: 'production' | 'sandbox' } | null = null;
async function cashfree() {
  if (cfCache && Date.now() - cfCache.at < 300_000) return cfCache;
  let appId = Deno.env.get('CASHFREE_APP_ID');
  let secret = Deno.env.get('CASHFREE_SECRET_KEY');
  let env = Deno.env.get('CASHFREE_ENV');
  if (!appId || !secret) {
    const rows = await sql`select name, decrypted_secret from vault.decrypted_secrets where name in ('CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV')`;
    const v = Object.fromEntries(rows.map((r) => [r.name, r.decrypted_secret]));
    appId ||= v.CASHFREE_APP_ID;
    secret ||= v.CASHFREE_SECRET_KEY;
    env ||= v.CASHFREE_ENV;
  }
  cfCache = { at: Date.now(), appId, secret, mode: env === 'production' ? 'production' : 'sandbox' };
  return cfCache;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const { appId, secret, mode } = await cashfree();
  if (!appId || !secret) return json({ error: 'payments_not_configured' }, 503);
  const api = mode === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';

  let input: { userId?: string; secret?: string; packId?: string; itemId?: string; planId?: string; phone?: string; email?: string; returnUrl?: string };
  try {
    input = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const { userId, packId, itemId, planId, phone, email, returnUrl } = input;
  const chosen = [packId, itemId, planId].filter((x) => typeof x === 'string').length;
  if (!userId || !UUID.test(userId) || typeof input.secret !== 'string' || chosen !== 1) return json({ error: 'bad_request' }, 400);
  const digits = String(phone ?? '').replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(digits)) return json({ error: 'bad_phone' }, 400);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'bad_email' }, 400);
  let site: URL;
  try {
    site = new URL(String(returnUrl));
  } catch {
    return json({ error: 'bad_return_url' }, 400);
  }
  if (site.protocol !== 'https:' && site.hostname !== 'localhost') return json({ error: 'bad_return_url' }, 400);

  try {
    await sql`select app_private.check_player(${userId}::uuid, ${input.secret})`;
  } catch {
    return json({ error: 'not_signed_in' }, 401);
  }

  let name: string;
  let amount: number;
  if (typeof planId === 'string') {
    const [plan] = await sql`select name, price_inr from public.plus_plans where id = ${planId}`;
    if (!plan) return json({ error: 'not_available' }, 400);
    name = plan.name;
    amount = plan.price_inr;
  } else if (typeof itemId === 'string') {
    const [{ ok }] = await sql`select app_private.can_buy_item(${userId}::uuid, ${itemId}) as ok`;
    if (!ok) return json({ error: 'not_available' }, 400);
    const [item] = await sql`select name, price_inr from public.shop_items where id = ${itemId}`;
    name = item.name;
    amount = item.price_inr;
  } else {
    const [{ ok }] = await sql`select app_private.can_buy_pack(${userId}::uuid, ${packId}) as ok`;
    if (!ok) return json({ error: 'not_available' }, 400);
    const [pack] = await sql`select name, gems, price_inr from public.gem_packs where id = ${packId}`;
    name = pack.name ?? `${pack.gems} Gems`;
    amount = pack.price_inr;
  }
  if (!amount) return json({ error: 'not_available' }, 400);

  const orderId = `pf_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
  await sql`insert into app_private.payment_orders (order_id, user_id, pack_id, item_id, plan_id, amount_inr)
            values (${orderId}, ${userId}::uuid, ${packId ?? null}, ${itemId ?? null}, ${planId ?? null}, ${amount})`;
  const base = `${site.origin}${site.pathname}`;
  const res = await fetch(`${api}/pg/orders`, {
    method: 'POST',
    headers: { 'x-client-id': appId, 'x-client-secret': secret, 'x-api-version': '2023-08-01', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      order_id: orderId,
      order_amount: amount,
      order_currency: 'INR',
      order_note: `PlayForge ${name}`,
      customer_details: { customer_id: userId.replace(/-/g, ''), customer_phone: digits, ...(email ? { customer_email: email } : {}) },
      order_meta: {
        return_url: `${base}?order_id={order_id}#/${planId ? 'plus' : 'shop'}`,
        notify_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/cashfree-webhook`,
      },
    }),
  });
  const order = await res.json();
  if (!res.ok || !order.payment_session_id) {
    console.error('cashfree error', res.status, order?.code, order?.message);
    return json({ error: 'gateway_error', detail: String(order?.message ?? '').slice(0, 160) }, 502);
  }
  return json({ paymentSessionId: order.payment_session_id, orderId, mode });
});
