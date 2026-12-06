/**
 * Safe chat. Many players are kids, so chat hides:
 * - swear words and slurs (English and Hindi written in English letters), even with tricks like "fuuuck" or "sh1t"
 * - phone numbers, emails, links and social media handles, so nobody can pull a child off to a private app
 * Hidden parts become ### (like other kids' games do).
 */

/** Words that are bad however they end (fucking, shitty, chutiye…). */
const STEMS = [
  'fuck', 'fuk', 'fck', 'shit', 'bitch', 'bastard', 'asshole', 'arsehole', 'cunt', 'whore', 'slut', 'nigga', 'nigger', 'faggot', 'retard',
  'porn', 'sexy', 'penis', 'vagina', 'dildo', 'rape', 'motherf', 'wank', 'twat', 'bollock',
  'chutiy', 'chutia', 'madarc', 'maderc', 'behenc', 'bhenc', 'bhanc', 'bhosd', 'bsdk', 'gandu', 'randi', 'harami', 'haraami',
  'lauda', 'lawda', 'lodu', 'jhant', 'kutiya', 'kamina', 'kameena', 'chinal',
];
/** Short words that are only bad on their own ("ass", but not "class" or "assassin"). */
const WORDS = ['ass', 'arse', 'dick', 'dicks', 'cock', 'cocks', 'pussy', 'tits', 'boobs', 'sex', 'nude', 'nudes', 'kys', 'lund', 'loda', 'chod', 'gaand', 'gand', 'mf', 'stfu'];
/** Apps people use to take a chat somewhere private (whole words only). */
const APPS = ['whats\\s?app\\w*', 'watsapp', 'whatsap', 'insta', 'instagram', 'snap\\s?chat', 'telegram', 'discord', 'tiktok', 'facebook', 'fb', 'messenger', 'kik'];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '+': 't' };

/** Lowercase and undo look-alike symbols ("Sh1t" → "shit", "@ss" → "ass"). */
function plain(word: string): string {
  return word
    .toLowerCase()
    .replace(/!+$/, '')
    .split('')
    .map((c) => LEET[c] ?? c)
    .join('')
    .replace(/[^a-z]/g, '');
}

/** Each letter may be stretched ("fuuuck"), but no letter may be missing ("night" is not "nigga"). */
const stretch = (w: string) => w.split('').map((c) => `${c}+`).join('');
const STEM_RE = STEMS.map((w) => new RegExp(`^${stretch(w)}`));
const WORD_RE = WORDS.map((w) => new RegExp(`^${stretch(w)}$`));

function badWord(word: string): boolean {
  const p = plain(word);
  if (!p) return false;
  return WORD_RE.some((r) => r.test(p)) || STEM_RE.some((r) => r.test(p));
}

const hide = (s: string) => '#'.repeat(Math.max(3, Math.min(s.length, 8)));

export function cleanChat(text: string): string {
  let t = String(text ?? '').slice(0, 200);
  // Links and emails.
  t = t.replace(/\b(?:https?:\/\/|www\.)\S+/gi, hide);
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, hide);
  t = t.replace(/\b[\w-]+\.(?:com|net|org|io|gg|xyz|app|link|ly|tk|ru|in|me|co)\b\S*/gi, hide);
  t = t.replace(/\b[\w-]+\s+dot\s+com\b/gi, hide);
  // Handles like @someone.
  t = t.replace(/@[\w.]{3,}/g, hide);
  // Phone numbers: 6 or more digits, even with spaces, dashes or dots between them.
  t = t.replace(/\+?\d(?:[\s\-.()]*\d){5,}/g, hide);
  // Private chat apps.
  t = t.replace(new RegExp(`\\b(?:${APPS.join('|')})\\b`, 'gi'), hide);
  // Swear words, one word at a time (punctuation and emoji stay as they were).
  t = t.replace(/[\p{L}\d@$!+]+/gu, (w) => (badWord(w) ? hide(w) : w));
  // Spaced-out swears like "f u c k" or "s.h.i.t".
  t = t.replace(/(?<![\p{L}])(?:\p{L}[\s._-]){2,}\p{L}(?![\p{L}])/gu, (w) => (badWord(w.replace(/[\s._-]/g, '')) ? hide(w) : w));
  return t;
}

/** Ready-made messages: one tap, nothing to type. */
export const QUICK_CHAT = ['Hi! 👋', 'GG 🤝', "Let's go! 🚀", 'Nice one! 🔥', 'One more? 🔁', 'Wait for me ⏳', 'Follow me ➡️', 'Oops 😅'];
