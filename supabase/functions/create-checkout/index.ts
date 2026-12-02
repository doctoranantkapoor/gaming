// Starts a Stripe Checkout for a PlayForge gem pack or bundle.
// Needs the STRIPE_SECRET_KEY secret (Supabase dashboard → Edge Functions → Secrets).
// Optional ALLOWED_ORIGINS: comma-separated sites allowed to start a payment.
import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!stripeKey) return json({ error: 'payments_not_configured' }, 503);

  let input: { userId?: string; secret?: string; packId?: string; guardianEmail?: string; returnUrl?: string };
  try {
    input = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const { userId, secret, packId, guardianEmail, returnUrl } = input;
  if (!userId || !UUID.test(userId) || typeof secret !== 'string' || typeof packId !== 'string') return json({ error: 'bad_request' }, 400);
  if (typeof guardianEmail !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(guardianEmail)) return json({ error: 'guardian_email_required' }, 400);
  let site: URL;
  try {
    site = new URL(String(returnUrl));
  } catch {
    return json({ error: 'bad_return_url' }, 400);
  }
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (site.protocol !== 'https:' && site.hostname !== 'localhost') return json({ error: 'bad_return_url' }, 400);
  if (allowed.length && !allowed.includes(site.origin)) return json({ error: 'bad_return_url' }, 400);

  try {
    await sql`select app_private.check_player(${userId}::uuid, ${secret})`;
  } catch {
    return json({ error: 'not_signed_in' }, 401);
  }
  const [{ ok }] = await sql`select app_private.can_buy_pack(${userId}::uuid, ${packId}) as ok`;
  if (!ok) return json({ error: 'not_available' }, 400);
  const [pack] = await sql`select id, name, gems, amount_cents, currency from public.gem_packs where id = ${packId}`;

  const base = `${site.origin}${site.pathname}`;
  const form = new URLSearchParams({
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': pack.currency,
    'line_items[0][price_data][unit_amount]': String(pack.amount_cents),
    'line_items[0][price_data][product_data][name]': `PlayForge ${pack.name ?? pack.gems + ' Gems'}`,
    'line_items[0][price_data][product_data][description]': `${pack.gems} Gems for your PlayForge account`,
    customer_email: guardianEmail,
    success_url: `${base}?paid=1#/shop`,
    cancel_url: `${base}?cancelled=1#/shop`,
    'metadata[user_id]': userId,
    'metadata[pack_id]': packId,
    'payment_intent_data[metadata][user_id]': userId,
    'payment_intent_data[metadata][pack_id]': packId,
  });
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${stripeKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const session = await res.json();
  if (!res.ok || !session.url) {
    console.error('stripe error', session?.error?.message);
    return json({ error: 'stripe_error' }, 502);
  }
  return json({ url: session.url });
});
