// Called when the player comes back from Cashfree: asks Cashfree if the order is paid and, if so, gives the Gems/item (once).
import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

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
  const { appId, secret, mode } = await cashfree();
  if (!appId || !secret) return json({ error: 'payments_not_configured' }, 503);
  const api = mode === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';
  let orderId = '';
  try {
    orderId = String((await req.json()).orderId ?? '');
  } catch {
    /* empty */
  }
  if (!/^pf_[a-z0-9_-]{4,60}$/i.test(orderId)) return json({ error: 'bad_request' }, 400);
  const res = await fetch(`${api}/pg/orders/${encodeURIComponent(orderId)}`, {
    headers: { 'x-client-id': appId, 'x-client-secret': secret, 'x-api-version': '2023-08-01' },
  });
  const order = await res.json();
  if (!res.ok) return json({ status: 'unknown' });
  if (order.order_status !== 'PAID') return json({ status: String(order.order_status ?? 'pending').toLowerCase() });
  const [{ r }] = await sql`select app_private.fulfil_order(${orderId}, ${Number(order.order_amount)}) as r`;
  return json({ status: r === 'already_paid' ? 'paid' : r });
});
