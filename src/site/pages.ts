/**
 * Public website pages (no login, no JavaScript): Prices, Contact, Terms, Refunds and Privacy.
 * Built into dist/<slug>.html by the site-pages plugin in vite.config.ts and served at /<slug>.
 * Prices come straight from the shop catalogue, so this page always matches what players are charged.
 */
import { GEM_PACKS, PLUS_PLANS, PLUS_PERKS, SHOP_ITEMS, DAILY_GEMS, itemPriceInr, formatINR, type ItemKind } from '../game/shop';
import { BUSINESS } from './business';
import { SITE_LINKS } from './links';

export interface SitePage {
  slug: string;
  html: string;
}


const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const B = BUSINESS;
const seller = B.legalName ? esc(B.legalName) : 'the PlayForge team';
const emailLink = B.email ? `<a href="mailto:${esc(B.email)}">${esc(B.email)}</a>` : '';
const phoneLink = B.phone ? `<a href="tel:${esc(B.phone.replace(/[^\d+]/g, ''))}">${esc(B.phone)}</a>` : '';
const reach = [emailLink && `email ${emailLink}`, phoneLink && `call ${phoneLink}`].filter(Boolean).join(' or ');
const reachLine = reach ? `${reach}, or see our <a href="/contact">Contact us</a> page` : 'see our <a href="/contact">Contact us</a> page';
const courts = B.city ? `the courts at ${esc(B.city)}, India` : 'the courts of India';

const CSS = `
:root{--bg:#0b0a1a;--panel:#1a1838;--line:#2e2a5c;--text:#f3f1ff;--muted:#b6b0e0;--accent:#7c5cff;--accent2:#22e3c4;--gold:#ffd24a;color-scheme:dark}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:radial-gradient(900px 420px at 50% -140px,#2a1f6b,transparent),var(--bg);color:var(--text);font:16px/1.65 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
a{color:var(--accent2);text-underline-offset:2px}
.wrap{max-width:880px;margin:0 auto;padding:0 16px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:max(16px,env(safe-area-inset-top));padding-bottom:12px}
.brand{display:flex;align-items:center;gap:10px;color:var(--text);text-decoration:none;font-weight:900;font-size:21px;letter-spacing:-.01em}
.play{background:linear-gradient(135deg,#22e3c4,#7c5cff 55%,#ff3d7f);color:#fff;text-decoration:none;font-weight:800;padding:10px 18px;border-radius:999px;white-space:nowrap;box-shadow:0 6px 20px #7c5cff55}
.tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:4px}
.tabs::-webkit-scrollbar{display:none}
.tabs a{flex:none;padding:7px 14px;border-radius:999px;background:var(--panel);border:1px solid var(--line);color:var(--muted);text-decoration:none;font-weight:700;font-size:14px}
.tabs a[aria-current]{background:var(--accent);border-color:var(--accent);color:#fff}
main{padding-bottom:40px}
h1{font-size:clamp(30px,6vw,42px);line-height:1.1;margin:28px 0 8px;letter-spacing:-.02em}
h2{font-size:20px;line-height:1.3;margin:34px 0 8px}
h3{font-size:17px;margin:0 0 4px}
p,li{color:#e4e0ff}
ul,ol{padding-left:22px}
li{margin:4px 0}
.lead{color:var(--muted);font-size:17px;margin:0}
.updated{color:var(--muted);font-size:13px;margin:6px 0 0}
.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px 18px;margin:12px 0}
.card p{margin:4px 0}
.note{border-color:#22e3c466;background:#22e3c412}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top}
tr:last-child td{border-bottom:0}
th{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.05em}
.num{text-align:right;white-space:nowrap}
td.price{font-weight:800;color:var(--gold)}
.sub{display:block;color:var(--muted);font-size:13px;font-weight:400}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.grid .card{margin:0}
.big{font-size:26px;font-weight:900;color:var(--gold);margin:6px 0 2px}
dl{display:grid;grid-template-columns:auto 1fr;gap:10px 18px;margin:0}
dt{color:var(--muted);font-weight:700}
dd{margin:0;overflow-wrap:anywhere}
footer{border-top:1px solid var(--line);color:var(--muted);font-size:14px;padding:20px 0 max(28px,env(safe-area-inset-bottom))}
footer nav{display:flex;flex-wrap:wrap;gap:6px 18px;margin-bottom:10px}
footer a{color:var(--muted)}
@media (max-width:520px){dl{grid-template-columns:1fr;gap:2px}dd{margin-bottom:10px}.top .play{padding:9px 14px}}
`.trim();

function layout(slug: string, title: string, lead: string, body: string, showUpdated = true): SitePage {
  const tabs = SITE_LINKS.map((l) => `<a href="/${l.slug}"${l.slug === slug ? ' aria-current="page"' : ''}>${l.label}</a>`).join('');
  const html = `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} · PlayForge</title>
<meta name="description" content="${esc(lead.replace(/<[^>]+>/g, ''))}">
<meta name="theme-color" content="#0b0a1a">
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
<link rel="canonical" href="${B.site}/${slug}">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header class="top"><a class="brand" href="/"><img src="/icons/icon.svg" alt="" width="36" height="36">PlayForge</a><a class="play" href="/">▶ Play free</a></header>
<nav class="tabs" aria-label="PlayForge information">${tabs}</nav>
<main>
<h1>${esc(title)}</h1>
<p class="lead">${lead}</p>
${showUpdated ? `<p class="updated">Last updated: ${esc(B.updated)}</p>` : ''}
${body}
</main>
<footer>
<nav>${SITE_LINKS.map((l) => `<a href="/${l.slug}">${l.label}</a>`).join('')}</nav>
<div>© ${new Date().getFullYear()} PlayForge${B.legalName ? ` · ${esc(B.legalName)}` : ''}${B.address ? ` · ${esc(B.address)}` : ''}</div>
<div>Payments are processed securely by Cashfree Payments. All prices are in Indian Rupees (₹).</div>
</footer>
</div>
</body>
</html>
`;
  return { slug, html };
}

/* ---------------- Prices ---------------- */

const KIND: Record<ItemKind, string> = { hat: 'Hat', figure: 'Character', back: 'Back item', tool: 'Tool' };
const itemName = (id: string) => SHOP_ITEMS.find((i) => i.id === id)?.name ?? id;
const gems = (n: number) => `${n.toLocaleString('en-IN')} Gems`;

function pricingPage(): SitePage {
  const packs = GEM_PACKS.filter((p) => p.price_inr).sort((a, b) => a.price_inr! - b.price_inr!);
  const plain = packs.filter((p) => !p.items?.length);
  const bundles = packs.filter((p) => p.items?.length);
  const items = SHOP_ITEMS.filter((i) => i.price > 0 && !i.plus_only).sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));

  const body = `
<div class="card note"><p><b>PlayForge is free to play.</b> Every game, building tool and multiplayer server is free. Buying anything is optional.</p>
<p>Everything below is a digital item delivered instantly to your PlayForge account. The price shown is the exact amount you pay.</p></div>

<h2>💎 Gem packs</h2>
<p>Gems are PlayForge’s in-game currency. Spend them on avatar items in the Gem Shop and on game passes inside player-made games.</p>
<div class="card scroll"><table>
<thead><tr><th>Pack</th><th class="num">You get</th><th class="num">Price</th></tr></thead>
<tbody>${plain.map((p) => `<tr><td>${esc(p.name ?? gems(p.gems))}</td><td class="num">${gems(p.gems)}</td><td class="num price">${formatINR(p.price_inr!)}</td></tr>`).join('')}</tbody>
</table></div>

<h2>🎁 Bundles</h2>
<div class="grid">${bundles
    .map(
      (p) => `<div class="card"><h3>${esc(p.name ?? gems(p.gems))}</h3>
<div class="big">${formatINR(p.price_inr!)}</div>
<p>${gems(p.gems)} + ${p.items!.map((id) => esc(itemName(id))).join(', ')}</p>
${p.once_per_player ? '<p class="sub">One per player</p>' : ''}</div>`,
    )
    .join('')}</div>

<h2>⭐ PlayForge Plus membership</h2>
<p>A prepaid pass. You pay once for the time you choose. <b>It never renews or charges you automatically.</b></p>
<div class="grid">${PLUS_PLANS.map(
    (p) => `<div class="card"><h3>${esc(p.name.replace('Plus · ', 'Plus: '))}</h3><div class="big">${formatINR(p.price_inr)}</div><p class="sub">${p.days} days of membership</p></div>`,
  ).join('')}</div>
<div class="card"><h3>What members get</h3><ul>${PLUS_PERKS.map((k) => `<li>${k.icon} <b>${esc(k.title)}</b>: ${esc(k.text)}</li>`).join('')}</ul></div>

<h2>🧢 Avatar items</h2>
<p>Buy each item with Gems in the Gem Shop, or buy it directly with money.</p>
<div class="card scroll"><table>
<thead><tr><th>Item</th><th class="num">With Gems</th><th class="num">Or pay</th></tr></thead>
<tbody>${items.map((i) => `<tr><td>${esc(i.name)}<span class="sub">${KIND[i.kind]}</span></td><td class="num">💎 ${i.price.toLocaleString('en-IN')}</td><td class="num price">${formatINR(itemPriceInr(i.price))}</td></tr>`).join('')}</tbody>
</table></div>

<h2>🆓 Always free</h2>
<ul>
<li>Playing every game, joining servers and making friends</li>
<li>Making and publishing your own games</li>
<li>Your starting character, plus free hats (Cap, Cat ears, Bow)</li>
<li>${DAILY_GEMS} free Gems every day and one free daily spin. Spins can’t be bought.</li>
</ul>

<h2>💳 How you pay</h2>
<p>Pay securely with UPI, debit or credit cards, net banking and wallets through <b>Cashfree Payments</b>. PlayForge never sees or stores your card or UPI details.</p>

<h2>⚡ Delivery</h2>
<p>All items are digital. There is nothing shipped to you. Gems, bundles, items and Plus membership are added to your account within seconds of a successful payment. If something hasn’t arrived within 30 minutes, ${reachLine}. See our <a href="/refunds">Refunds &amp; Cancellations</a> policy.</p>
`;
  return layout('pricing', 'Prices', 'Everything you can buy in PlayForge, with prices in Indian Rupees (₹).', body, false);
}

/* ---------------- Contact ---------------- */

function contactPage(): SitePage {
  const rows = [
    ['Business', seller],
    B.email && ['Email', emailLink],
    B.phone && ['Phone', phoneLink],
    B.address && ['Address', esc(B.address)],
    ['Website', `<a href="${B.site}">${B.site.replace('https://', '')}</a>`],
  ].filter(Boolean) as [string, string][];
  const body = `
<div class="card"><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>
<p>We usually reply within 2 working days.</p>

<h2>Help with a payment</h2>
<p>Please include your <b>PlayForge username</b>, the <b>order ID</b> (it starts with <code>pf_</code> and appears on your payment receipt), the date and the amount. This helps us find your order quickly.</p>

<h2>Report a player or a game</h2>
<p>Send us the username or the game’s name and tell us what happened. We review every report.</p>

<h2>Forgot your password?</h2>
<p>Use <b>Log in → Forgot password</b> with the recovery code you saved when you created your account.</p>
`;
  return layout('contact', 'Contact us', 'Questions, payment problems or feedback: we’re here to help.', body, false);
}

/* ---------------- Terms ---------------- */

function termsPage(): SitePage {
  const body = `
<p>These terms are an agreement between you and ${seller}${B.address ? ` (${esc(B.address)})` : ''}, who runs PlayForge (“we”, “us”). By creating an account or using PlayForge at <a href="${B.site}">${B.site.replace('https://', '')}</a> you agree to them. If you don’t agree, please don’t use PlayForge.</p>

<h2>1. What PlayForge is</h2>
<p>PlayForge is a free-to-play 3D game platform. You can play games made by other players, play together on online servers, make friends, and create and publish your own games. You can choose to buy digital items, listed with prices on our <a href="/pricing">Prices</a> page.</p>

<h2>2. Your account</h2>
<ul>
<li>Keep your password and recovery code private. You are responsible for everything done with your account.</li>
<li>Give a real birthday and don’t pretend to be someone else. Choose a username that isn’t rude or hurtful.</li>
<li>We may suspend or close accounts that break these terms.</li>
</ul>

<h2>3. Children and parents</h2>
<p>Players of all ages are welcome. <b>If you are under 18, you must have your parent’s or guardian’s permission before you buy anything.</b> Purchases made from an account are treated as made by, or with the permission of, the account holder and their parent or guardian. Parents, please keep your payment apps and cards protected.</p>

<h2>4. Gems and digital items</h2>
<ul>
<li>Gems are a virtual in-game currency. Gems, avatar items, bundles, game passes and Plus perks can only be used inside PlayForge.</li>
<li>They have <b>no real-money value</b>. They can’t be exchanged for cash, refunded as cash (except as our <a href="/refunds">Refunds policy</a> says), or sold or transferred outside PlayForge.</li>
<li>When you buy something you get a personal licence to use it in PlayForge. You don’t own it as property.</li>
<li>We may change prices, items and how they work in the game. A price change never affects something you have already bought.</li>
</ul>

<h2>5. Daily spin and free rewards</h2>
<p>The daily spin is free: one spin a day (two for Plus members). Spins can’t be bought. The prizes are Gems only, never money. The chances of each prize are shown in the Gem Shop. Daily rewards and round rewards are also free. PlayForge is not real-money gaming, and nothing in it pays out money.</p>

<h2>6. Payments</h2>
<p>Prices are in Indian Rupees (₹), and the price shown is the amount you pay. Payments are processed by Cashfree Payments using UPI, cards, net banking or wallets. We never see or store your card or UPI details. Digital items are delivered to your account right after the payment succeeds.</p>

<h2>7. PlayForge Plus</h2>
<p>Plus is a prepaid membership for 30, 90 or 365 days. It <b>does not renew automatically</b>, and we never charge you again unless you buy another pass. Member perks (monthly Gems, discounts, extra spin, Plus Aura and name tag) last only while your membership is active. You claim the monthly Gems in the app.</p>

<h2>8. Games and content you create</h2>
<ul>
<li>You keep the rights to the games you make. By publishing a game, you let us host it, show it to other players and use screenshots of it to promote PlayForge.</li>
<li>Don’t publish anything hateful, sexual, scary for young players beyond normal game suspense, or copied from someone else. Don’t share personal information such as phone numbers or addresses.</li>
<li>Creators can sell game passes for Gems and receive 70% of the Gems spent on them. These Gems follow section 4 and can’t be cashed out.</li>
<li>We may remove any game or content that breaks these rules.</li>
</ul>

<h2>9. Playing fair and being kind</h2>
<p>No bullying, hate, cheating, hacking, exploiting bugs, spamming, or trying to trick other players. Breaking these rules can lead to suspension. A suspended account may lose its Gems and items without a refund.</p>

<h2>10. Changes and availability</h2>
<p>We keep improving PlayForge and may add, change or remove games, features and items. We try to keep PlayForge online, but it may sometimes be unavailable. If we change these terms, we’ll update the date at the top of this page. Continuing to use PlayForge means you accept the new terms.</p>

<h2>11. Responsibility</h2>
<p>PlayForge is provided “as is”. As far as the law allows, we are not responsible for indirect losses. Our total responsibility for any claim is limited to the amount you paid us in the 3 months before the claim. Nothing in these terms takes away rights you have under Indian consumer law.</p>

<h2>12. Law and disputes</h2>
<p>These terms are governed by the laws of India. Any dispute will be handled by ${courts}. Please contact us first. Most problems can be sorted out quickly.</p>

<h2>13. Contact</h2>
<p>Questions about these terms? ${reachLine.charAt(0).toUpperCase() + reachLine.slice(1)}.</p>
`;
  return layout('terms', 'Terms & Conditions', 'The rules for using PlayForge and buying Gems, items and memberships.', body);
}

/* ---------------- Refunds ---------------- */

function refundsPage(): SitePage {
  const body = `
<div class="card note"><p><b>In short:</b> everything sold on PlayForge is a digital item delivered instantly, so purchases are final once delivered. If something goes wrong with a payment, such as a charge with nothing delivered, a double charge, or a failed payment where money was taken, we will fix it or refund you in full.</p></div>

<h2>When you get a full refund</h2>
<ul>
<li><b>Paid but nothing arrived.</b> If your payment succeeded but the Gems, item or membership didn’t reach your account, we will deliver it. If we can’t, we refund the full amount.</li>
<li><b>Charged twice.</b> If you were charged more than once for the same order, we refund the extra payment.</li>
<li><b>Payment failed but money was deducted.</b> Your bank or UPI app usually returns this automatically within 5–7 working days. If it doesn’t, contact us and we’ll help.</li>
</ul>

<h2>When purchases can’t be refunded</h2>
<ul>
<li>Gems, bundles, avatar items and game passes that were delivered to your account, including Gems that have been spent.</li>
<li>PlayForge Plus time that has started, including unused days.</li>
<li>Gems and items lost because an account was suspended for breaking our <a href="/terms">Terms</a>.</li>
<li>Purchases made from your account by someone using it, such as a family member (see section 3 of our <a href="/terms">Terms</a>).</li>
</ul>
<p>This doesn’t affect any rights you have under Indian consumer law.</p>

<h2>How to ask for a refund</h2>
<ol>
<li>Contact us within <b>7 days</b> of the payment: ${reachLine}.</li>
<li>Tell us your PlayForge username, the order ID (it starts with <code>pf_</code>), the date and the amount.</li>
<li>We reply within 2 working days.</li>
</ol>
<p>Approved refunds go back to your original payment method (UPI, card, net banking or wallet) and reach you within <b>5–7 working days</b>.</p>

<h2>Cancellations</h2>
<ul>
<li>You can cancel any purchase before you pay by closing the payment page. You are not charged.</li>
<li>After a payment succeeds, the order is delivered instantly, so it can’t be cancelled.</li>
<li><b>PlayForge Plus never auto-renews</b>, so there is no subscription to cancel. Your membership simply ends when its time runs out.</li>
<li>You can delete your account at any time by contacting us. Gems and items left in the account are not refunded.</li>
</ul>

<h2>Delivery</h2>
<p>We don’t ship anything physical. All purchases are delivered digitally to your PlayForge account within seconds of payment. If anything is missing after 30 minutes, contact us.</p>
`;
  return layout('refunds', 'Refunds & Cancellations', 'When you can get your money back, and how to ask.', body);
}

/* ---------------- Privacy ---------------- */

function privacyPage(): SitePage {
  const body = `
<p>This policy explains what information PlayForge collects, why, and what you can do about it. PlayForge is run by ${seller}.</p>

<h2>What we collect</h2>
<ul>
<li><b>Account:</b> username, password (stored only in scrambled, hashed form), birthday, gender (used to pick your free starting character) and, if you choose to add one, your email.</li>
<li><b>Your game life:</b> your avatar, the games you make, likes, friends, Gems, items you own and your purchases (order ID, item and amount).</li>
<li><b>Payments:</b> the phone number and email you type at checkout go to Cashfree Payments to process the payment. Card and UPI details go only to Cashfree. We never see or store them.</li>
<li><b>While you play:</b> your position in a game and chat messages are sent live to the other players in the same server. We don’t keep a history of chat.</li>
<li><b>On your device:</b> settings such as sound, graphics and vibration are saved in your browser.</li>
</ul>

<h2>What others can see</h2>
<p>Your username, avatar, online status, the games you publish and your Plus name tag are visible to other players. Your birthday, email, phone number and purchases are never shown to anyone else.</p>

<h2>How we use it</h2>
<ul>
<li>To run your account, save your progress and deliver what you buy</li>
<li>To let you play with friends and show you games you’ll like</li>
<li>To keep PlayForge safe and fair, and to answer your messages</li>
</ul>
<p>We <b>don’t sell your information</b> and we don’t show advertising.</p>

<h2>Who helps us</h2>
<p>Supabase stores accounts and runs our online servers. Vercel hosts the website. Cashfree Payments processes payments. They only use your information to provide these services to us.</p>

<h2>Children</h2>
<p>We collect as little as we can: no email is required, and nobody else sees a player’s birthday or contact details. Parents can contact us to see or delete their child’s account.</p>

<h2>Keeping it safe</h2>
<p>Everything travels over encrypted connections (HTTPS). Passwords are hashed and access to data is checked on our servers.</p>

<h2>Your choices</h2>
<p>You can change your avatar and profile at any time in the app. To get a copy of your information, correct it or delete your account, ${reachLine}. We keep purchase records for as long as tax law requires.</p>

<h2>Grievance officer</h2>
<p>${B.legalName ? `${esc(B.legalName)}${emailLink ? `, ${emailLink}` : ''}${phoneLink ? `, ${phoneLink}` : ''}. ` : ''}We acknowledge complaints within 24 hours and resolve them within 15 days.</p>

<h2>Changes</h2>
<p>If we change this policy, we’ll update the date at the top of this page.</p>
`;
  return layout('privacy', 'Privacy Policy', 'What we collect, why, and the choices you have.', body);
}

export function sitePages(): SitePage[] {
  return [pricingPage(), contactPage(), termsPage(), refundsPage(), privacyPage()];
}
