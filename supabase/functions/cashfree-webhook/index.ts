// Cashfree "payment success" webhook: a backup in case the player closes the page before returning.
// Signature = base64(HMAC-SHA256(secret, timestamp + raw body)).
import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
const enc = new TextEncoder();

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
  const { secret } = await cashfree();
  if (!secret) return new Response('payments not configured', { status: 503 });
  const raw = await req.text();
  const ts = req.headers.get('x-webhook-timestamp') ?? '';
  const sig = req.headers.get('x-webhook-signature') ?? '';
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(ts + raw)));
  const expected = btoa(String.fromCharCode(...mac));
  if (!sig || sig.length !== expected.length || ![...sig].every((c, i) => c === expected[i])) return new Response('bad signature', { status: 400 });
  const event = JSON.parse(raw);
  const order = event?.data?.order;
  const payment = event?.data?.payment;
  if (String(event?.type ?? '').startsWith('PAYMENT_SUCCESS') && payment?.payment_status === 'SUCCESS' && order?.order_id) {
    await sql`select app_private.fulfil_order(${order.order_id}, ${Number(payment.payment_amount ?? order.order_amount)})`;
  }
  return new Response('ok');
});
