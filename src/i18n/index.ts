/**
 * Language support. English is written in the code; for Hindi the text on
 * screen is swapped using a word list (./hi.ts) as the page changes, so every
 * screen works without rewriting it. Text inside translate="no" (chat, names)
 * is never touched.
 */
export type Lang = 'en' | 'hi';
const KEY = 'pf:lang';

export function getLang(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'hi' || v === 'en') return v;
  } catch {
    /* storage blocked */
  }
  return 'en';
}

/** Switch language. The page reloads so every screen starts fresh in the new language. */
export function setLang(l: Lang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* storage blocked */
  }
  location.reload();
}

type Pattern = { re: RegExp; to: string };
let exact: Map<string, string> | null = null;
let patterns: Pattern[] = [];
const cache = new Map<string, string | null>();

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Build the lookup tables from a word list (exported for tests). */
export function load(dict: Record<string, string>) {
  exact = new Map();
  patterns = [];
  cache.clear();
  for (const [en, to] of Object.entries(dict)) {
    if (/\{\d\}/.test(en)) {
      const parts = en.split(/\{\d\}/).map((p) => escapeRe(norm(p) === '' ? p : p.replace(/\s+/g, ' ')));
      patterns.push({ re: new RegExp(`^${parts.join('(.*?)')}$`, 's'), to });
    } else {
      exact.set(norm(en), to);
    }
  }
  // Longer patterns first: they are more specific.
  patterns.sort((a, b) => b.re.source.length - a.re.source.length);
}

/** Translate one piece of text, or null if there is nothing to change. */
export function tr(text: string): string | null {
  if (!exact) return null;
  const s = norm(text);
  if (!s || !/[A-Za-z]/.test(s) || s.length > 400) return null;
  const hit = cache.get(s);
  if (hit !== undefined) return hit;
  let out: string | null = exact.get(s) ?? null;
  if (out === null) {
    for (const p of patterns) {
      const m = p.re.exec(s);
      if (!m) continue;
      out = p.to.replace(/\{(\d)\}/g, (_, i: string) => {
        const g = m[Number(i) + 1] ?? '';
        // Names and numbers stay; known words inside (an item, a ball type) are translated too.
        return g.length < s.length ? (tr(g) ?? g) : g;
      });
      break;
    }
  }
  if (cache.size > 5000) cache.clear();
  cache.set(s, out);
  return out;
}

/** Translate text for code that shows it outside the page (confirm boxes, the tab title). */
export function t(text: string): string {
  return tr(text) ?? text;
}

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const SKIP = 'script,style,textarea,code,[translate="no"],.notranslate';

function textNode(n: Text) {
  const v = n.data;
  const out = tr(v);
  if (out === null) return;
  const lead = /^\s*/.exec(v)![0];
  const trail = /\s*$/.exec(v)![0];
  const next = lead + out + trail;
  if (next !== v && !n.parentElement?.closest(SKIP)) n.data = next;
}

function attr(el: Element, name: string) {
  const v = el.getAttribute(name);
  if (!v) return;
  const out = tr(v);
  if (out !== null && out !== v && !el.closest(SKIP)) el.setAttribute(name, out);
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return textNode(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (el.closest(SKIP)) return;
  for (const a of ATTRS) attr(el, a);
  const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && (n as Element).matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) textNode(n as Text);
    else for (const a of ATTRS) attr(n as Element, a);
  }
}

let observer: MutationObserver | null = null;

/** Start showing the app in Hindi (loads the word list first). */
export async function startHindi() {
  const { HI } = await import('./hi');
  load(HI);
  document.documentElement.lang = 'hi';
  document.title = t('TITANS — Battle on the backs of giant living creatures');
  walk(document.body);
  observer?.disconnect();
  observer = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') textNode(m.target as Text);
      else if (m.type === 'attributes') attr(m.target as Element, m.attributeName!);
      else m.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
