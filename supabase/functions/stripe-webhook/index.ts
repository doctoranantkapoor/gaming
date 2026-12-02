// Receives Stripe's "payment finished" event and adds the Gems (exactly once per payment).
// Needs STRIPE_WEBHOOK_SECRET (from the Stripe dashboard webhook you point at this function).
import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
const enc = new TextEncoder();

async function validSignature(payload: string, header: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  const given = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  return given.some((g) => g.length === expected.length && [...g].every((c, i) => c === expected[i]));
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!secret) return new Response('payments not configured', { status: 503 });
  const payload = await req.text();
  const sig = req.headers.get('stripe-signature') ?? '';
  if (!(await validSignature(payload, sig, secret))) return new Response('bad signature', { status: 400 });
  const event = JSON.parse(payload);
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const s = event.data.object;
    if (s.payment_status === 'paid' && s.metadata?.user_id && s.metadata?.pack_id) {
      await sql`select app_private.credit_purchase(${s.metadata.user_id}::uuid, ${s.metadata.pack_id}, ${s.id}, ${s.amount_total ?? 0}, ${s.currency ?? 'usd'})`;
    } else if (s.payment_status === 'paid' && s.metadata?.user_id && s.metadata?.item_id) {
      await sql`select app_private.credit_item(${s.metadata.user_id}::uuid, ${s.metadata.item_id}, ${s.id}, ${s.amount_total ?? 0}, ${s.currency ?? 'usd'})`;
    }
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
});
