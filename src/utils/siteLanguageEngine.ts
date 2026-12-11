import { useEffect, useState } from 'react';
import { BENGALI_GLOSSARY, EXACT_BN_TO_EN } from '../data/bnEnDictionary.ts';

export type SiteLanguage = 'bn' | 'en';
export const SITE_LANGUAGE_STORAGE_KEY = 'site_language_v1';
export const SITE_LANGUAGE_PINNED_KEY = 'site_language_pinned_v1';

const BENGALI_CHAR_RE = /[\u0980-\u09FF]/;
// Letters/vowel signs/virama (excludes digits 09E6-09EF and danda 0964)
const BENGALI_LETTER_CODE = (code: number) =>
  (code >= 0x0980 && code <= 0x09e5) || (code >= 0x09f0 && code <= 0x09ff);

const BENGALI_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const SORTED_GLOSSARY = [...BENGALI_GLOSSARY].sort((a, b) => b[0].length - a[0].length);

export function convertBengaliDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => BENGALI_DIGIT_MAP[d] ?? d);
}

/**
 * Replaces `needle` with `replacement` ONLY when `needle` is NOT embedded inside
 * a larger Bengali word (no Bengali letter immediately before or after).
 */
function replaceWordBoundarySafe(text: string, needle: string, replacement: string): string {
  if (!text.includes(needle)) return text;

  let out = '';
  let idx = 0;
  const len = needle.length;

  while (idx < text.length) {
    const found = text.indexOf(needle, idx);
    if (found === -1) {
      out += text.slice(idx);
      break;
    }

    const prevCode = found > 0 ? text.charCodeAt(found - 1) : 0;
    const nextCode = found + len < text.length ? text.charCodeAt(found + len) : 0;

    const prevIsLetter = prevCode ? BENGALI_LETTER_CODE(prevCode) : false;
    const nextIsLetter = nextCode ? BENGALI_LETTER_CODE(nextCode) : false;

    if (!prevIsLetter && !nextIsLetter) {
      out += text.slice(idx, found) + (replacement ? ` ${replacement} ` : ' ');
      idx = found + len;
    } else {
      out += text.slice(idx, found + 1);
      idx = found + 1;
    }
  }

  return out;
}

export function translateBnToEn(raw: string): string {
  if (!raw || !BENGALI_CHAR_RE.test(raw)) {
    return raw;
  }

  const leadingWs = raw.match(/^\s*/)?.[0] || '';
  const trailingWs = raw.match(/\s*$/)?.[0] || '';
  const trimmed = raw.trim();
  const normalized = trimmed.replace(/\s+/g, ' ');

  // 1. Exact phrase match
  if (EXACT_BN_TO_EN[normalized] !== undefined) {
    return `${leadingWs}${EXACT_BN_TO_EN[normalized]}${trailingWs}`;
  }

  // 2. Numbered prefix e.g. "1. লাল" or "২৫. ঘাস সবুজ"
  const numberedMatch = normalized.match(/^([0-9০-৯]+)\.\s*(.+)$/);
  if (numberedMatch) {
    const numEn = convertBengaliDigits(numberedMatch[1]);
    const restTranslated = translateBnToEn(numberedMatch[2]);
    return `${leadingWs}${numEn}. ${restTranslated}${trailingWs}`;
  }

  // 3. Common dynamic template patterns
  let text = normalized
    .replace(/^(.+?)\s+লোড হচ্ছে\.\.\.$/, '$1 Loading...')
    .replace(/^যোগদান:\s*(.+)$/, 'Joined: $1')
    .replace(/^তৈরি:\s*(.+)$/, 'Created: $1')
    .replace(/^মোট লগইন:\s*([0-9০-৯]+)\s*বার$/, 'Total Logins: $1 times')
    .replace(/^মোট:\s*([0-9০-৯]+)\s*টি$/, 'Total: $1')
    .replace(/^মোট ফাইল:\s*([0-9০-৯]+)\s*টি$/, 'Total Files: $1')
    .replace(/^প্রদর্শিত ইউজার:\s*([0-9০-৯]+)\s*জন$/, 'Showing: $1 users')
    .replace(/^ফিল্টারকৃত তালিকা:\s*([0-9০-৯]+)\s*জন$/, 'Filtered: $1 users')
    .replace(/^([0-9০-৯]+)\s*টি মডিউল$/, '$1 Modules')
    .replace(/^আপটাইম:\s*(.+)$/, 'Uptime: $1')
    .replace(/^মোড:\s*(.+)$/, 'Mode: $1')
    .replace(/^মোট\s+([0-9০-৯]+)\s*বার$/, 'Total $1 times')
    .replace(/^([0-9০-৯]+)\s*ঘণ্টা\s*([0-9০-৯]+)\s*মিনিট$/, '$1 hr $2 min')
    .replace(/^([0-9০-৯]+)\s*মিনিট$/, '$1 min')
    .replace(/^পুনরায় পাঠান\s*\((.+)\)$/, 'Resend ($1)')
    .replace(/^আবার চেষ্টা করুন\s*\((.+)\)$/, 'Retry ($1)')
    .replace(/^কালার কোড\s*\((.+)\)$/, 'Color Code ($1)')
    .replace(/^কাস্টম কালার\s*\((.+)\)$/, 'Custom Color ($1)')
    .replace(/^কাস্টম\s*\((.+)\)$/, 'Custom ($1)');

  if (!BENGALI_CHAR_RE.test(text)) {
    return `${leadingWs}${convertBengaliDigits(text)}${trailingWs}`;
  }

  // 4. Boundary-safe glossary replacement (longest phrases first)
  for (const [bn, en] of SORTED_GLOSSARY) {
    if (text.includes(bn)) {
      text = replaceWordBoundarySafe(text, bn, en);
    }
  }

  text = convertBengaliDigits(text)
    .replace(/।/g, '.')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?:;)])/g, '$1')
    .replace(/(\()\s+/g, '$1')
    .trim();

  return `${leadingWs}${text}${trailingWs}`;
}

let activeLanguage: SiteLanguage = 'bn';
let domObserver: MutationObserver | null = null;
let isApplyingDomTranslation = false;
let pendingTranslateTimer: ReturnType<typeof setTimeout> | null = null;

const originalTextMap = new WeakMap<Text, string>();
const translatedTextCache = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<
  Element,
  { placeholder?: string; title?: string; ariaLabel?: string }
>();

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'SVG', 'TEXTAREA']);

function shouldSkipElement(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.closest('[data-no-translate="true"]')) return true;
  return false;
}

function processTextNode(node: Text, lang: SiteLanguage) {
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent)) return;

  const currentVal = node.nodeValue || '';
  if (!currentVal.trim()) return;

  if (lang === 'en') {
    if (BENGALI_CHAR_RE.test(currentVal)) {
      originalTextMap.set(node, currentVal);
      const nextVal = translateBnToEn(currentVal);
      if (nextVal !== currentVal) {
        translatedTextCache.set(node, nextVal);
        node.nodeValue = nextVal;
      }
      return;
    }

    const orig = originalTextMap.get(node);
    if (orig && translatedTextCache.get(node) !== currentVal) {
      const nextVal = translateBnToEn(orig);
      if (nextVal !== currentVal && BENGALI_CHAR_RE.test(orig)) {
        translatedTextCache.set(node, nextVal);
        node.nodeValue = nextVal;
      }
    }
  } else {
    const orig = originalTextMap.get(node);
    if (orig !== undefined && currentVal !== orig) {
      node.nodeValue = orig;
    }
  }
}

function processElementAttributes(el: Element, lang: SiteLanguage) {
  if (shouldSkipElement(el)) return;

  const placeholder = el.getAttribute('placeholder');
  const title = el.getAttribute('title');
  const ariaLabel = el.getAttribute('aria-label');

  if (placeholder === null && title === null && ariaLabel === null) return;

  let stored = originalAttrMap.get(el);
  if (!stored) {
    stored = {};
    originalAttrMap.set(el, stored);
  }

  if (lang === 'en') {
    if (placeholder !== null && BENGALI_CHAR_RE.test(placeholder)) {
      stored.placeholder = placeholder;
      const next = translateBnToEn(placeholder);
      if (next !== placeholder) el.setAttribute('placeholder', next);
    }
    if (title !== null && BENGALI_CHAR_RE.test(title)) {
      stored.title = title;
      const next = translateBnToEn(title);
      if (next !== title) el.setAttribute('title', next);
    }
    if (ariaLabel !== null && BENGALI_CHAR_RE.test(ariaLabel)) {
      stored.ariaLabel = ariaLabel;
      const next = translateBnToEn(ariaLabel);
      if (next !== ariaLabel) el.setAttribute('aria-label', next);
    }
  } else {
    if (stored.placeholder !== undefined && placeholder !== stored.placeholder) {
      el.setAttribute('placeholder', stored.placeholder);
    }
    if (stored.title !== undefined && title !== stored.title) {
      el.setAttribute('title', stored.title);
    }
    if (stored.ariaLabel !== undefined && ariaLabel !== stored.ariaLabel) {
      el.setAttribute('aria-label', stored.ariaLabel);
    }
  }
}

function runDomLanguagePass(rootNode?: Node) {
  if (typeof document === 'undefined') return;
  const target = rootNode || document.body;
  if (!target) return;

  isApplyingDomTranslation = true;
  try {
    if (target.nodeType === Node.TEXT_NODE) {
      processTextNode(target as Text, activeLanguage);
      return;
    }

    if (target.nodeType === Node.ELEMENT_NODE) {
      processElementAttributes(target as Element, activeLanguage);
    }

    const walker = document.createTreeWalker(
      target,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      null
    );
    let current: Node | null = walker.currentNode;
    while (current) {
      if (current.nodeType === Node.TEXT_NODE) {
        processTextNode(current as Text, activeLanguage);
      } else if (current.nodeType === Node.ELEMENT_NODE) {
        processElementAttributes(current as Element, activeLanguage);
      }
      current = walker.nextNode();
    }
  } finally {
    isApplyingDomTranslation = false;
  }
}

function ensureDomObserver() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  if (domObserver) return;
  if (!document.body) return;

  domObserver = new MutationObserver(() => {
    if (isApplyingDomTranslation || activeLanguage !== 'en') return;
    if (pendingTranslateTimer) clearTimeout(pendingTranslateTimer);
    pendingTranslateTimer = setTimeout(() => {
      pendingTranslateTimer = null;
      if (activeLanguage === 'en') {
        runDomLanguagePass(document.body);
      }
    }, 24);
  });

  domObserver.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'title', 'aria-label'],
  });
}

export function getSavedSiteLanguage(): SiteLanguage {
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(SITE_LANGUAGE_STORAGE_KEY);
      if (saved === 'en' || saved === 'bn') return saved;
    } catch {}
  }
  return 'bn';
}

export function isSiteLanguagePinnedLocally(): boolean {
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(SITE_LANGUAGE_PINNED_KEY) === '1';
    } catch {}
  }
  return false;
}

export function clearLocalLanguagePin() {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(SITE_LANGUAGE_PINNED_KEY);
    } catch {}
  }
}

export function getActiveSiteLanguage(): SiteLanguage {
  return activeLanguage;
}

export function applySiteLanguageToDocument(lang: SiteLanguage, persistLocal = true) {
  const nextLang: SiteLanguage = lang === 'en' ? 'en' : 'bn';
  activeLanguage = nextLang;

  if (typeof document !== 'undefined') {
    document.documentElement.lang = nextLang;
    document.documentElement.setAttribute('data-site-language', nextLang);
  }

  if (persistLocal && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SITE_LANGUAGE_STORAGE_KEY, nextLang);
    } catch {}
  }

  if (typeof document !== 'undefined') {
    ensureDomObserver();
    runDomLanguagePass(document.body);
    setTimeout(() => runDomLanguagePass(document.body), 60);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('site-language-changed', { detail: nextLang }));
  }
}

/**
 * Live website switcher called directly from Navbar / Auth Gate / Admin controls.
 * Immediately flips the whole DOM, persists locally, and if an admin session is active,
 * syncs the global default to the backend as well.
 */
export async function switchSiteLanguageLive(
  lang: SiteLanguage,
  options: { pinLocal?: boolean } = { pinLocal: true }
) {
  const nextLang: SiteLanguage = lang === 'en' ? 'en' : 'bn';

  if (typeof localStorage !== 'undefined') {
    try {
      if (options.pinLocal) {
        localStorage.setItem(SITE_LANGUAGE_PINNED_KEY, '1');
      } else {
        localStorage.removeItem(SITE_LANGUAGE_PINNED_KEY);
      }
    } catch {}
  }

  applySiteLanguageToDocument(nextLang, true);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('site-settings-updated', { detail: { siteLanguage: nextLang } })
    );
  }

  // If admin is signed in, persist globally on server too
  if (typeof localStorage !== 'undefined') {
    try {
      const adminToken = localStorage.getItem('admin_token');
      if (adminToken) {
        await fetch('/api/admin/settings/language', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ language: nextLang }),
        }).catch(() => {});
      }
    } catch {}
  }
}

export function useSiteLanguage(): SiteLanguage {
  const [lang, setLang] = useState<SiteLanguage>(() => getSavedSiteLanguage());

  useEffect(() => {
    const sync = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail === 'bn' || detail === 'en') {
        setLang(detail);
      } else if (
        detail &&
        typeof detail === 'object' &&
        (detail.siteLanguage === 'bn' || detail.siteLanguage === 'en')
      ) {
        setLang(detail.siteLanguage);
      } else {
        setLang(getSavedSiteLanguage());
      }
    };
    window.addEventListener('site-language-changed', sync);
    window.addEventListener('site-settings-updated', sync);
    return () => {
      window.removeEventListener('site-language-changed', sync);
      window.removeEventListener('site-settings-updated', sync);
    };
  }, []);

  return lang;
}
