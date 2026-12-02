// Called when the player comes back from Cashfree: asks Cashfree if the order is paid and, if so, gives the Gems/item (once).
import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const appId = Deno.env.get('CASHFREE_APP_ID');
  const secret = Deno.env.get('CASHFREE_SECRET_KEY');
  if (!appId || !secret) return json({ error: 'payments_not_configured' }, 503);
  const api = Deno.env.get('CASHFREE_ENV') === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';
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
