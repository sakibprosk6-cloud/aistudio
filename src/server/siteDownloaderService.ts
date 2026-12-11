import path from 'path';
import vm from 'vm';
import JSZip from 'jszip';

export type FileCategory = 'image' | 'document' | 'archive' | 'media' | 'code' | 'other';

export interface ExtractedSiteFile {
  id: string;
  name: string;
  url: string;
  type: string;
  category: FileCategory;
  isPrimary?: boolean;
  sizeBytes?: number;
  sizeFormatted?: string;
}

export interface AdminScanResult {
  status: 'found' | 'protected' | 'not_found';
  adminUrl?: string;
  primaryFileName?: string;
  primaryFileSizeFormatted?: string;
  totalFiles: number;
  files: ExtractedSiteFile[];
  sourceCode?: string;
  sourceTruncated?: boolean;
  probedUrls: Array<{ url: string; status: number | string; note?: string }>;
  message: string;
}

export interface ScanSiteResult {
  targetUrl: string;
  primaryFileName: string;
  primaryFileSize: number;
  primaryFileSizeFormatted: string;
  contentType: string;
  isHtml: boolean;
  totalFiles: number;
  categoryCounts: {
    all: number;
    image: number;
    document: number;
    archive: number;
    media: number;
    code: number;
    other: number;
  };
  files: ExtractedSiteFile[];
  primarySourceCode?: string;
  primarySourceTruncated?: boolean;
  admin?: AdminScanResult;
}

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
};

// Anti-bot Challenge Cookie Jar (InfinityFree / ByetHost / Cloudflare __test cookies)
const domainCookieJar = new Map<string, Map<string, string>>();

export function getCookiesForUrl(u: string): string {
  try {
    const host = new URL(u).hostname.toLowerCase();
    const cookies: string[] = [];
    for (const [domain, cookieMap] of domainCookieJar.entries()) {
      if (host === domain || host.endsWith(`.${domain}`) || domain.endsWith(`.${host}`)) {
        for (const [name, val] of cookieMap.entries()) {
          cookies.push(`${name}=${val}`);
        }
      }
    }
    return cookies.join('; ');
  } catch {
    return '';
  }
}

export function storeCookiesFromHeader(u: string, setCookieHeader: string | string[] | null | undefined) {
  if (!setCookieHeader) return;
  try {
    const host = new URL(u).hostname.toLowerCase();
    if (!domainCookieJar.has(host)) {
      domainCookieJar.set(host, new Map());
    }
    const cookieMap = domainCookieJar.get(host)!;
    const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
    for (const headerStr of list) {
      for (const item of headerStr.split(',')) {
        const firstPair = item.split(';')[0].trim();
        const eqIdx = firstPair.indexOf('=');
        if (eqIdx > 0) {
          const name = firstPair.slice(0, eqIdx).trim();
          const val = firstPair.slice(eqIdx + 1).trim();
          if (name) cookieMap.set(name, val);
        }
      }
    }
  } catch {}
}

export function storeCookieString(u: string, cookieString: string) {
  if (!cookieString) return;
  try {
    const host = new URL(u).hostname.toLowerCase();
    if (!domainCookieJar.has(host)) {
      domainCookieJar.set(host, new Map());
    }
    const cookieMap = domainCookieJar.get(host)!;
    for (const part of cookieString.split(';')) {
      const trimmed = part.trim();
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        const name = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim();
        if (
          name &&
          !['path', 'expires', 'domain', 'max-age', 'samesite', 'secure', 'httponly'].includes(name.toLowerCase())
        ) {
          cookieMap.set(name, val);
        }
      }
    }
  } catch {}
}

export interface SmartFetchResponse {
  response: Response;
  finalUrl: string;
  buffer: Buffer;
  contentType: string;
  contentDisposition: string;
  isHtml: boolean;
}

export async function smartFetchWithChallengeSolver(
  targetUrl: string,
  extraHeaders: Record<string, string> = {},
  depth = 0
): Promise<SmartFetchResponse> {
  if (depth > 6) {
    throw new Error('অতিরিক্ত রিডাইরেক্ট বা চ্যালেঞ্জ লুপ শনাক্ত হয়েছে।');
  }

  const cookieHeader = getCookiesForUrl(targetUrl);
  const headers: Record<string, string> = {
    ...BROWSER_HEADERS,
    ...extraHeaders,
  };
  if (cookieHeader) {
    headers['Cookie'] = cookieHeader;
  }

  const response = await fetch(targetUrl, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
  });

  const finalUrl = response.url || targetUrl;
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) {
    storeCookiesFromHeader(finalUrl, setCookie);
  }

  const contentType = (response.headers.get('content-type') || 'application/octet-stream').toLowerCase();
  const contentDisposition = response.headers.get('content-disposition') || '';
  const isHtml = contentType.includes('text/html') || contentType.includes('application/xhtml+xml');

  const ab = await response.arrayBuffer();
  const buffer = Buffer.from(ab);

  // If HTML, check for anti-bot challenges
  if (isHtml) {
    const htmlText = buffer.toString('utf8');

    // 1. InfinityFree / ByetHost / slowAES challenge detection
    const isSlowAes =
      htmlText.includes('slowAES') ||
      (htmlText.includes('/aes.js') && htmlText.includes('document.cookie')) ||
      (htmlText.includes('toNumbers') && htmlText.includes('toHex') && htmlText.includes('document.cookie='));

    if (isSlowAes) {
      const scriptSrcMatch = htmlText.match(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
      let extScript = '';
      if (scriptSrcMatch && scriptSrcMatch[1]) {
        try {
          const scriptUrl = new URL(scriptSrcMatch[1], finalUrl).href;
          const sRes = await fetch(scriptUrl, {
            headers: {
              ...BROWSER_HEADERS,
              ...(getCookiesForUrl(scriptUrl) ? { Cookie: getCookiesForUrl(scriptUrl) } : {}),
            },
            signal: AbortSignal.timeout(8000),
          });
          if (sRes.ok) {
            extScript = await sRes.text();
          }
        } catch {}
      }

      const sandbox: any = {
        window: {},
        document: { cookie: '' },
        location: { href: finalUrl },
        navigator: { userAgent: BROWSER_HEADERS['User-Agent'] },
      };
      sandbox.window = sandbox;
      vm.createContext(sandbox);

      if (extScript) {
        try {
          vm.runInContext(extScript, sandbox, { timeout: 3000 });
        } catch {}
      }

      const inlineMatches = htmlText.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) || [];
      for (const s of inlineMatches) {
        if (s.includes('src=')) continue;
        const code = s.replace(/<script\b[^>]*>/i, '').replace(/<\/script>/i, '').trim();
        try {
          vm.runInContext(code, sandbox, { timeout: 3000 });
        } catch {}
      }

      if (sandbox.document.cookie) {
        storeCookieString(finalUrl, sandbox.document.cookie);
        const nextUrl =
          sandbox.location.href && sandbox.location.href !== finalUrl
            ? sandbox.location.href
            : new URL('?i=1', finalUrl).href;
        return smartFetchWithChallengeSolver(nextUrl, { Referer: finalUrl }, depth + 1);
      }
    }

    // 2. Meta-refresh redirect (e.g. <meta http-equiv="refresh" content="0;url=...">) on small wrapper pages
    if (buffer.length < 2500) {
      const metaRefreshMatch = htmlText.match(
        /<meta\b[^>]*http-equiv=["']?refresh["']?[^>]*content=["']?[0-9]*;\s*url=([^"'>\s]+)["']?[^>]*>/i
      );
      if (metaRefreshMatch && metaRefreshMatch[1]) {
        try {
          const nextUrl = new URL(decodeHtmlEntitiesInUrl(metaRefreshMatch[1]), finalUrl).href;
          if (nextUrl !== finalUrl) {
            return smartFetchWithChallengeSolver(nextUrl, { Referer: finalUrl }, depth + 1);
          }
        } catch {}
      }

      // 3. Simple JS location redirect on tiny wrapper pages
      const jsLocationMatch = htmlText.match(/(?:window\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']/i);
      if (jsLocationMatch && jsLocationMatch[1] && !htmlText.includes('<body') && !htmlText.includes('<header')) {
        try {
          const nextUrl = new URL(decodeHtmlEntitiesInUrl(jsLocationMatch[1]), finalUrl).href;
          if (nextUrl !== finalUrl) {
            return smartFetchWithChallengeSolver(nextUrl, { Referer: finalUrl }, depth + 1);
          }
        } catch {}
      }
    }
  }

  return {
    response,
    finalUrl,
    buffer,
    contentType,
    contentDisposition,
    isHtml,
  };
}

const ASSET_DOWNLOAD_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico', 'bmp', 'tiff', 'avif',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'csv',
  'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'apk', 'aab', 'iso', 'jar',
  'mp4', 'mkv', 'webm', 'avi', 'mov', 'mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac',
  'css', 'js', 'mjs', 'json', 'xml', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'webmanifest',
]);

const FONT_EXTS = new Set(['woff', 'woff2', 'ttf', 'otf', 'eot']);

const MIME_TO_EXT: Record<string, string> = {
  'text/html': 'html',
  'application/xhtml+xml': 'html',
  'text/css': 'css',
  'application/javascript': 'js',
  'text/javascript': 'js',
  'application/x-javascript': 'js',
  'application/json': 'json',
  'application/manifest+json': 'webmanifest',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/avif': 'avif',
  'font/woff': 'woff',
  'font/woff2': 'woff2',
  'application/font-woff': 'woff',
  'application/font-woff2': 'woff2',
  'font/ttf': 'ttf',
  'font/otf': 'otf',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/vnd.android.package-archive': 'apk',
};

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function categorizeFileType(ext: string): FileCategory {
  const cleanExt = ext.toLowerCase().replace(/^\.+/, '');
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico', 'bmp', 'tiff', 'avif'].includes(cleanExt)) {
    return 'image';
  }
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'csv'].includes(cleanExt)) {
    return 'document';
  }
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'apk', 'aab', 'iso', 'jar'].includes(cleanExt)) {
    return 'archive';
  }
  if (['mp4', 'mkv', 'webm', 'avi', 'mov', 'mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac'].includes(cleanExt)) {
    return 'media';
  }
  if (['html', 'htm', 'css', 'js', 'mjs', 'ts', 'json', 'xml', 'php', 'py', 'sh', 'sql', 'webmanifest'].includes(cleanExt)) {
    return 'code';
  }
  return 'other';
}

export function getSafeFileNameFromUrl(
  fileUrl: string,
  fallbackName: string = 'file',
  hintExt?: string
): { name: string; ext: string } {
  try {
    const parsed = new URL(fileUrl);
    const rawBase = decodeURIComponent(path.basename(parsed.pathname) || '').split('?')[0].split('#')[0];
    const cleanBase = rawBase.replace(/[^\w.\-()]/g, '_');
    const rawExt = path.extname(cleanBase).slice(1).toLowerCase();

    if (cleanBase && rawExt) {
      return { name: cleanBase, ext: rawExt };
    }
    if (cleanBase && hintExt) {
      return { name: `${cleanBase}.${hintExt}`, ext: hintExt };
    }
    if (hintExt) {
      const fbBase = path.parse(fallbackName).name || 'asset';
      return { name: `${fbBase}.${hintExt}`, ext: hintExt };
    }
    const fallbackExt = path.extname(fallbackName).slice(1).toLowerCase() || 'file';
    return { name: cleanBase || fallbackName, ext: fallbackExt };
  } catch {
    const fallbackExt = hintExt || path.extname(fallbackName).slice(1).toLowerCase() || 'file';
    return { name: fallbackName, ext: fallbackExt };
  }
}

function decodeHtmlEntitiesInUrl(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/g, '&')
    .replace(/&#x26;/gi, '&')
    .trim();
}

function isIgnorableUrl(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  return (
    !s ||
    s.startsWith('javascript:') ||
    s.startsWith('mailto:') ||
    s.startsWith('tel:') ||
    s.startsWith('sms:') ||
    s.startsWith('#') ||
    s.startsWith('data:') ||
    s.startsWith('blob:') ||
    s.startsWith('about:')
  );
}

function getEffectiveBaseUrl(html: string, pageUrl: string): string {
  const baseMatch = html.match(/<base\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i);
  if (baseMatch && baseMatch[1]) {
    try {
      return new URL(decodeHtmlEntitiesInUrl(baseMatch[1]), pageUrl).href;
    } catch {}
  }
  return pageUrl;
}

function extractUrlsFromCss(cssText: string, cssBaseUrl: string): Array<{ url: string; hintExt?: string }> {
  const found: Array<{ url: string; hintExt?: string }> = [];
  const seen = new Set<string>();

  const importRegex = /@import\s+(?:url\(\s*["']?([^"')]+)["']?\s*\)|["']([^"']+)["'])/gi;
  let m: RegExpExecArray | null;
  while ((m = importRegex.exec(cssText)) !== null) {
    const raw = decodeHtmlEntitiesInUrl(m[1] || m[2] || '');
    if (isIgnorableUrl(raw)) continue;
    try {
      const abs = new URL(raw, cssBaseUrl).href;
      if (!seen.has(abs)) {
        seen.add(abs);
        found.push({ url: abs, hintExt: 'css' });
      }
    } catch {}
  }

  const urlRegex = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;
  while ((m = urlRegex.exec(cssText)) !== null) {
    const raw = decodeHtmlEntitiesInUrl(m[1] || '');
    if (isIgnorableUrl(raw)) continue;
    try {
      const abs = new URL(raw, cssBaseUrl).href;
      if (!seen.has(abs)) {
        seen.add(abs);
        found.push({ url: abs });
      }
    } catch {}
  }

  return found;
}

function getAttr(tagHtml: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tagHtml.match(re);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? null;
}

function extractAssetsFromHtml(
  html: string,
  pageUrl: string
): Array<{ url: string; hintExt?: string; isStylesheet?: boolean }> {
  const effectiveBase = getEffectiveBaseUrl(html, pageUrl);
  const assets: Array<{ url: string; hintExt?: string; isStylesheet?: boolean }> = [];
  const seen = new Set<string>();

  const addCandidate = (rawUrl: string | null | undefined, hintExt?: string, isStylesheet = false) => {
    if (!rawUrl) return;
    const cleaned = decodeHtmlEntitiesInUrl(rawUrl);
    if (isIgnorableUrl(cleaned)) return;
    try {
      const abs = new URL(cleaned, effectiveBase).href;
      if (!abs.startsWith('http://') && !abs.startsWith('https://')) return;
      if (!seen.has(abs)) {
        seen.add(abs);
        assets.push({ url: abs, hintExt, isStylesheet });
      }
    } catch {}
  };

  // 1. <link ... href="...">
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    const rel = (getAttr(tag, 'rel') || '').toLowerCase();
    const href = getAttr(tag, 'href');
    if (!href) continue;
    if (rel.includes('stylesheet')) {
      addCandidate(href, 'css', true);
    } else if (rel.includes('icon') || rel.includes('apple-touch-icon')) {
      addCandidate(href, 'png');
    } else if (rel.includes('manifest')) {
      addCandidate(href, 'webmanifest');
    } else if (rel.includes('preload') || rel.includes('modulepreload')) {
      const asAttr = (getAttr(tag, 'as') || '').toLowerCase();
      const hint = asAttr === 'style' ? 'css' : asAttr === 'script' ? 'js' : asAttr === 'image' ? 'png' : undefined;
      addCandidate(href, hint, asAttr === 'style');
    }
  }

  // 2. <script ... src="...">
  const scriptTags = html.match(/<script\b[^>]*>/gi) || [];
  for (const tag of scriptTags) {
    const src = getAttr(tag, 'src');
    if (src) addCandidate(src, 'js');
  }

  // 3. <img ...>
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  for (const tag of imgTags) {
    addCandidate(getAttr(tag, 'src'), 'png');
    addCandidate(getAttr(tag, 'data-src'), 'png');
    addCandidate(getAttr(tag, 'data-lazy-src'), 'png');
    addCandidate(getAttr(tag, 'data-original'), 'png');
    const srcset = getAttr(tag, 'srcset');
    if (srcset) {
      for (const part of srcset.split(',')) {
        const candidateUrl = part.trim().split(/\s+/)[0];
        if (candidateUrl) addCandidate(candidateUrl, 'png');
      }
    }
  }

  // 4. <source ...>
  const sourceTags = html.match(/<source\b[^>]*>/gi) || [];
  for (const tag of sourceTags) {
    addCandidate(getAttr(tag, 'src'));
    const srcset = getAttr(tag, 'srcset');
    if (srcset) {
      for (const part of srcset.split(',')) {
        const candidateUrl = part.trim().split(/\s+/)[0];
        if (candidateUrl) addCandidate(candidateUrl, 'png');
      }
    }
  }

  // 5. <video ...> and <audio ...>
  const mediaTags = html.match(/<(?:video|audio)\b[^>]*>/gi) || [];
  for (const tag of mediaTags) {
    addCandidate(getAttr(tag, 'src'));
    addCandidate(getAttr(tag, 'poster'), 'jpg');
  }

  // 6. <meta ... content="..."> for og:image / twitter:image / TileImage
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    const prop = (getAttr(tag, 'property') || getAttr(tag, 'name') || '').toLowerCase();
    if (prop === 'og:image' || prop === 'twitter:image' || prop === 'msapplication-tileimage') {
      addCandidate(getAttr(tag, 'content'), 'png');
    }
  }

  // 7. <a href="..."> ONLY when linking directly to downloadable files (not pages)
  const anchorTags = html.match(/<a\b[^>]*>/gi) || [];
  for (const tag of anchorTags) {
    const href = getAttr(tag, 'href');
    if (!href) continue;
    const cleaned = decodeHtmlEntitiesInUrl(href);
    if (isIgnorableUrl(cleaned)) continue;
    try {
      const abs = new URL(cleaned, effectiveBase).href;
      const { ext } = getSafeFileNameFromUrl(abs);
      if (ext !== 'file' && ext !== 'html' && ext !== 'htm' && ASSET_DOWNLOAD_EXTS.has(ext)) {
        addCandidate(abs, ext);
      }
    } catch {}
  }

  // 8. Inline CSS url(...) inside <style> and style="..."
  for (const cssRef of extractUrlsFromCss(html, effectiveBase)) {
    addCandidate(cssRef.url, cssRef.hintExt);
  }

  return assets;
}

function extractCandidateAdminUrls(html: string, pageUrl: string): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  let origin = '';
  try {
    origin = new URL(pageUrl).origin;
  } catch {
    return [];
  }

  const addIfSameOrigin = (raw: string) => {
    const cleaned = decodeHtmlEntitiesInUrl(raw);
    if (isIgnorableUrl(cleaned)) return;
    try {
      const abs = new URL(cleaned, pageUrl);
      if (abs.origin !== origin) return;
      const href = abs.href.split('#')[0];
      if (href === pageUrl.split('#')[0]) return;
      if (!seen.has(href)) {
        seen.add(href);
        candidates.push(href);
      }
    } catch {}
  };

  // 1. Links/iframes in the page that mention admin/dashboard/panel/manage
  const tagUrlRe = /<(?:a|iframe|link)\b[^>]*\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagUrlRe.exec(html)) !== null) {
    const raw = (m[1] ?? m[2] ?? '').trim();
    if (/admin|dashboard|cpanel|panel|manage|moderator/i.test(raw)) {
      addIfSameOrigin(raw);
    }
  }

  // 2. Quoted path literals inside inline JS or HTML pointing to admin paths
  const quotedPathRe = /["'](\/?(?:admin|dashboard|panel|administrator|admin-panel|wp-admin)[a-zA-Z0-9_\-/.]*)["']/gi;
  while ((m = quotedPathRe.exec(html)) !== null) {
    const raw = (m[1] || '').trim();
    if (raw.length > 1 && raw.length < 80 && !/\s/.test(raw)) {
      addIfSameOrigin(raw);
    }
  }

  // 3. Common standard admin entry paths on same origin
  const commonPaths = [
    '/admin',
    '/admin.html',
    '/admin/index.html',
    '/admin-panel.html',
    '/dashboard',
    '/dashboard.html',
    '/panel',
    '/panel.html',
    '/admin/login.html',
    '/administrator',
  ];
  for (const p of commonPaths) {
    addIfSameOrigin(p);
  }

  return candidates.slice(0, 12);
}

async function collectFilesFromHtmlPage(
  htmlText: string,
  pageUrl: string,
  primaryBuffer: Buffer,
  prefixId: string
): Promise<ExtractedSiteFile[]> {
  const files: ExtractedSiteFile[] = [];
  const seenUrls = new Set<string>();
  const parsedPrimary = getSafeFileNameFromUrl(pageUrl, 'index.html', 'html');
  const primaryName =
    parsedPrimary.name.endsWith('.html') || parsedPrimary.name.endsWith('.htm')
      ? parsedPrimary.name
      : 'index.html';

  files.push({
    id: `${prefixId}_primary`,
    name: primaryName,
    url: pageUrl,
    type: 'html',
    category: 'code',
    isPrimary: true,
    sizeBytes: primaryBuffer.length,
    sizeFormatted: formatFileSize(primaryBuffer.length),
  });
  seenUrls.add(pageUrl);

  const htmlAssets = extractAssetsFromHtml(htmlText, pageUrl);
  const stylesheetUrls: string[] = [];

  for (const item of htmlAssets) {
    if (seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);

    const { name, ext } = getSafeFileNameFromUrl(item.url, 'asset', item.hintExt);
    const cat = categorizeFileType(ext);
    files.push({
      id: `${prefixId}_${files.length + 1}_${Math.random().toString(36).substring(2, 7)}`,
      name: name.length > 60 ? `${name.substring(0, 52)}.${ext}` : name,
      url: item.url,
      type: ext,
      category: cat,
    });

    if (item.isStylesheet || ext === 'css') {
      stylesheetUrls.push(item.url);
    }
  }

  const cssToScan = stylesheetUrls.slice(0, 15);
  const cssResults = await Promise.allSettled(
    cssToScan.map(async (cssUrl) => {
      const res = await fetch(cssUrl, {
        headers: {
          ...BROWSER_HEADERS,
          Accept: 'text/css,*/*;q=0.1',
          Referer: pageUrl,
          ...(getCookiesForUrl(cssUrl) ? { Cookie: getCookiesForUrl(cssUrl) } : {}),
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return null;
      const txt = await res.text();
      return { cssUrl, txt };
    })
  );

  for (const resItem of cssResults) {
    if (resItem.status !== 'fulfilled' || !resItem.value) continue;
    const { cssUrl, txt } = resItem.value;
    const nestedRefs = extractUrlsFromCss(txt, cssUrl);
    for (const ref of nestedRefs) {
      if (seenUrls.has(ref.url)) continue;
      seenUrls.add(ref.url);
      const { name, ext } = getSafeFileNameFromUrl(ref.url, 'asset', ref.hintExt);
      const cat = categorizeFileType(ext);
      files.push({
        id: `${prefixId}_${files.length + 1}_${Math.random().toString(36).substring(2, 7)}`,
        name: name.length > 60 ? `${name.substring(0, 52)}.${ext}` : name,
        url: ref.url,
        type: ext,
        category: cat,
      });
    }
  }

  return files;
}

export async function scanAdminForSite(params: {
  siteUrl: string;
  customAdminUrl?: string;
  mainHtmlText?: string;
  mainBuffer?: Buffer;
  mainSiteFiles?: ExtractedSiteFile[];
}): Promise<AdminScanResult> {
  const { siteUrl, customAdminUrl, mainHtmlText = '', mainBuffer, mainSiteFiles = [] } = params;
  const probedUrls: Array<{ url: string; status: number | string; note?: string }> = [];

  // Mode 1: Explicit custom Admin URL provided by user
  if (customAdminUrl && customAdminUrl.trim()) {
    let resolvedUrl = customAdminUrl.trim();
    try {
      if (!/^https?:\/\//i.test(resolvedUrl)) {
        if (resolvedUrl.startsWith('/')) {
          resolvedUrl = new URL(resolvedUrl, siteUrl).href;
        } else if (resolvedUrl.includes('.') && !resolvedUrl.includes('/')) {
          resolvedUrl = `https://${resolvedUrl}`;
        } else {
          resolvedUrl = new URL(resolvedUrl, siteUrl).href;
        }
      }
    } catch {
      return {
        status: 'not_found',
        totalFiles: 0,
        files: [],
        probedUrls: [],
        message: 'অনুগ্রহ করে একটি বৈধ অ্যাডমিন পেজের URL বা পাথ (যেমন /admin) লিখুন।',
      };
    }

    try {
      const fetched = await smartFetchWithChallengeSolver(resolvedUrl, { Referer: siteUrl });
      const status = fetched.response.status;
      if (status === 401 || status === 403) {
        probedUrls.push({ url: resolvedUrl, status, note: 'লগইন/অনুমতি প্রয়োজন' });
        return {
          status: 'protected',
          adminUrl: fetched.finalUrl,
          totalFiles: 0,
          files: [],
          probedUrls,
          message: `অ্যাডমিন লিংক পাওয়া গেছে, কিন্তু এটি লগইন বা অনুমতি দিয়ে সুরক্ষিত (HTTP ${status})।`,
        };
      }
      if (!fetched.response.ok) {
        probedUrls.push({ url: resolvedUrl, status, note: 'পাওয়া যায়নি' });
        return {
          status: 'not_found',
          totalFiles: 0,
          files: [],
          probedUrls,
          message: `এই অ্যাডমিন লিংকে কোনো সচল কোড পাওয়া যায়নি (HTTP ${status})।`,
        };
      }

      const buf = fetched.buffer;
      const isHtml = fetched.isHtml;
      const MAX_VIEW_BYTES = 500 * 1024;
      const sourceTruncated = buf.length > MAX_VIEW_BYTES;
      const sourceCode = (sourceTruncated ? buf.subarray(0, MAX_VIEW_BYTES) : buf).toString('utf8');

      const adminFiles = isHtml
        ? await collectFilesFromHtmlPage(buf.toString('utf8'), fetched.finalUrl, buf, 'admin_file')
        : [
            {
              id: 'admin_file_primary',
              name: getSafeFileNameFromUrl(fetched.finalUrl, 'admin_code.txt').name,
              url: fetched.finalUrl,
              type: getSafeFileNameFromUrl(fetched.finalUrl, 'txt').ext,
              category: categorizeFileType(getSafeFileNameFromUrl(fetched.finalUrl, 'txt').ext),
              isPrimary: true,
              sizeBytes: buf.length,
              sizeFormatted: formatFileSize(buf.length),
            },
          ];

      probedUrls.push({ url: fetched.finalUrl, status, note: 'সফল' });
      const primary = adminFiles[0];
      return {
        status: 'found',
        adminUrl: fetched.finalUrl,
        primaryFileName: primary?.name || 'admin.html',
        primaryFileSizeFormatted: formatFileSize(buf.length),
        totalFiles: adminFiles.length,
        files: adminFiles,
        sourceCode,
        sourceTruncated,
        probedUrls,
        message: `✅ অ্যাডমিন লিংক থেকে আসল কোড ও মোট ${adminFiles.length}টি ফাইল পাওয়া গেছে!`,
      };
    } catch (err: any) {
      return {
        status: 'not_found',
        totalFiles: 0,
        files: [],
        probedUrls: [{ url: resolvedUrl, status: 'error', note: err.message }],
        message: `অ্যাডমিন লিংক স্ক্যান করতে সমস্যা হয়েছে: ${err.message || 'নেটওয়ার্ক ত্রুটি'}`,
      };
    }
  }

  // Mode 2: Automatic discovery on same origin
  const candidates = extractCandidateAdminUrls(mainHtmlText, siteUrl);
  let protectedHit: { url: string; status: number } | null = null;
  let foundCandidate: { url: string; buffer: Buffer; htmlText: string; status: number } | null = null;

  const probeResults = await Promise.allSettled(
    candidates.map(async (candUrl) => {
      const res = await fetch(candUrl, {
        headers: {
          ...BROWSER_HEADERS,
          Referer: siteUrl,
          ...(getCookiesForUrl(candUrl) ? { Cookie: getCookiesForUrl(candUrl) } : {}),
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(5500),
      });
      const finalUrl = res.url || candUrl;
      const cType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.status === 401 || res.status === 403) {
        return { candUrl, finalUrl, status: res.status, kind: 'protected' as const };
      }
      if (!res.ok) {
        return { candUrl, finalUrl, status: res.status, kind: 'miss' as const };
      }
      if (!cType.includes('text/html') && !cType.includes('application/xhtml+xml')) {
        return { candUrl, finalUrl, status: res.status, kind: 'non_html' as const };
      }
      const ab = await res.arrayBuffer();
      const buf = Buffer.from(ab);
      const htmlStr = buf.toString('utf8');

      // Ignore identical SPA fallback HTML or obvious soft-404 pages
      if (mainBuffer && buf.equals(mainBuffer)) {
        return { candUrl, finalUrl, status: res.status, kind: 'duplicate_spa' as const };
      }
      if (/404\s*(not\s*found|error)|page\s*not\s*found/i.test(htmlStr.slice(0, 2000))) {
        return { candUrl, finalUrl, status: res.status, kind: 'soft_404' as const };
      }
      return { candUrl, finalUrl, status: res.status, kind: 'found' as const, buffer: buf, htmlStr };
    })
  );

  for (const r of probeResults) {
    if (r.status !== 'fulfilled') continue;
    const item = r.value;
    if (item.kind === 'found') {
      probedUrls.push({ url: item.finalUrl, status: item.status, note: 'আসল অ্যাডমিন পেজ পাওয়া গেছে' });
      if (!foundCandidate) {
        foundCandidate = {
          url: item.finalUrl,
          buffer: item.buffer,
          htmlText: item.htmlStr,
          status: item.status,
        };
      }
    } else if (item.kind === 'protected') {
      probedUrls.push({ url: item.finalUrl, status: item.status, note: 'সুরক্ষিত (লগইন প্রয়োজন)' });
      if (!protectedHit) {
        protectedHit = { url: item.finalUrl, status: item.status };
      }
    }
  }

  if (foundCandidate) {
    const MAX_VIEW_BYTES = 500 * 1024;
    const sourceTruncated = foundCandidate.buffer.length > MAX_VIEW_BYTES;
    const sourceCode = (
      sourceTruncated ? foundCandidate.buffer.subarray(0, MAX_VIEW_BYTES) : foundCandidate.buffer
    ).toString('utf8');
    const adminFiles = await collectFilesFromHtmlPage(
      foundCandidate.htmlText,
      foundCandidate.url,
      foundCandidate.buffer,
      'admin_file'
    );
    const primary = adminFiles[0];
    return {
      status: 'found',
      adminUrl: foundCandidate.url,
      primaryFileName: primary?.name || 'admin.html',
      primaryFileSizeFormatted: formatFileSize(foundCandidate.buffer.length),
      totalFiles: adminFiles.length,
      files: adminFiles,
      sourceCode,
      sourceTruncated,
      probedUrls,
      message: `✅ সাইট থেকে আসল অ্যাডমিন কোড (${adminFiles.length}টি ফাইল) পাওয়া গেছে!`,
    };
  }

  // Fallback check: real admin-named JS/CSS chunks present on the scanned site
  const adminChunkFiles = mainSiteFiles.filter(
    (f) =>
      !f.isPrimary &&
      f.category === 'code' &&
      /(?:^|[/_.-])(admin|dashboard|cpanel|panel)(?:[/_.-]|$)/i.test(`${f.name} ${f.url}`)
  );

  if (adminChunkFiles.length > 0) {
    let firstSourceCode: string | undefined;
    let firstTruncated = false;
    let firstSizeFormatted: string | undefined;
    try {
      const codeData = await fetchOriginalFileCode(adminChunkFiles[0].url);
      firstSourceCode = codeData.code;
      firstTruncated = codeData.truncated;
      firstSizeFormatted = codeData.sizeFormatted;
    } catch {}

    return {
      status: 'found',
      adminUrl: adminChunkFiles[0].url,
      primaryFileName: adminChunkFiles[0].name,
      primaryFileSizeFormatted: firstSizeFormatted,
      totalFiles: adminChunkFiles.length,
      files: adminChunkFiles,
      sourceCode: firstSourceCode,
      sourceTruncated: firstTruncated,
      probedUrls,
      message: `✅ সাইটে ব্যবহৃত আসল অ্যাডমিন স্ক্রিপ্ট/স্টাইল কোড (${adminChunkFiles.length}টি ফাইল) পাওয়া গেছে!`,
    };
  }

  if (protectedHit) {
    return {
      status: 'protected',
      adminUrl: protectedHit.url,
      totalFiles: 0,
      files: [],
      probedUrls,
      message: `অ্যাডমিন প্যানেল (${protectedHit.url}) লগইন বা পাসওয়ার্ড দিয়ে সুরক্ষিত (HTTP ${protectedHit.status})। নিরাপত্তা বাইপাস করা সম্ভব নয়।`,
    };
  }

  return {
    status: 'not_found',
    totalFiles: 0,
    files: [],
    probedUrls,
    message:
      'এই সাইটে প্রকাশ্য কোনো অ্যাডমিন কোড পাওয়া যায়নি (সার্ভার-সাইড বা আলাদা গোপন লিংকে থাকতে পারে)। যদি আপনার কাছে সরাসরি অ্যাডমিন পেজের লিংক থাকে, নিচে দিয়ে স্ক্যান করুন।',
  };
}

export async function scanWebsiteOrFile(targetUrl: string, customAdminUrl?: string): Promise<ScanSiteResult> {
  const fetched = await smartFetchWithChallengeSolver(targetUrl);
  const response = fetched.response;

  if (!response.ok) {
    throw new Error(`লিংক থেকে রেসপন্স পাওয়া যায়নি: HTTP ${response.status} ${response.statusText}`);
  }

  const finalUrl = fetched.finalUrl;
  const contentType = fetched.contentType;
  const contentDisposition = fetched.contentDisposition;
  const isHtml = fetched.isHtml;

  let primaryFileName = 'index.html';
  const match = contentDisposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  if (match && match[1]) {
    primaryFileName = decodeURIComponent(match[1]);
  } else if (!isHtml) {
    const mimeExt = MIME_TO_EXT[contentType.split(';')[0].trim()];
    const parsed = getSafeFileNameFromUrl(finalUrl, 'downloaded_file', mimeExt);
    primaryFileName = parsed.name;
  }

  const primaryBuffer = fetched.buffer;
  const primarySizeFormatted = formatFileSize(primaryBuffer.length);

  const allFiles: ExtractedSiteFile[] = [];
  const seenUrls = new Set<string>();

  if (isHtml) {
    const htmlText = primaryBuffer.toString('utf8');

    // Primary entry file is always named index.html so it works when hosted anywhere
    allFiles.push({
      id: 'file_primary_html',
      name: 'index.html',
      url: finalUrl,
      type: 'html',
      category: 'code',
      isPrimary: true,
      sizeBytes: primaryBuffer.length,
      sizeFormatted: primarySizeFormatted,
    });
    seenUrls.add(finalUrl);

    const htmlAssets = extractAssetsFromHtml(htmlText, finalUrl);
    const stylesheetUrls: string[] = [];

    for (const item of htmlAssets) {
      if (seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);

      const { name, ext } = getSafeFileNameFromUrl(item.url, 'asset', item.hintExt);
      const cat = categorizeFileType(ext);
      allFiles.push({
        id: `file_${allFiles.length + 1}_${Math.random().toString(36).substring(2, 7)}`,
        name: name.length > 60 ? `${name.substring(0, 52)}.${ext}` : name,
        url: item.url,
        type: ext,
        category: cat,
      });

      if (item.isStylesheet || ext === 'css') {
        stylesheetUrls.push(item.url);
      }
    }

    // Deep scan up to 15 stylesheets for fonts, @imports, and background images
    const cssToScan = stylesheetUrls.slice(0, 15);
    const cssResults = await Promise.allSettled(
      cssToScan.map(async (cssUrl) => {
        const res = await fetch(cssUrl, {
          headers: {
            ...BROWSER_HEADERS,
            Accept: 'text/css,*/*;q=0.1',
            Referer: finalUrl,
            ...(getCookiesForUrl(cssUrl) ? { Cookie: getCookiesForUrl(cssUrl) } : {}),
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return null;
        const txt = await res.text();
        return { cssUrl, txt };
      })
    );

    for (const resItem of cssResults) {
      if (resItem.status !== 'fulfilled' || !resItem.value) continue;
      const { cssUrl, txt } = resItem.value;
      const nestedRefs = extractUrlsFromCss(txt, cssUrl);
      for (const ref of nestedRefs) {
        if (seenUrls.has(ref.url)) continue;
        seenUrls.add(ref.url);
        const { name, ext } = getSafeFileNameFromUrl(ref.url, 'asset', ref.hintExt);
        const cat = categorizeFileType(ext);
        allFiles.push({
          id: `file_${allFiles.length + 1}_${Math.random().toString(36).substring(2, 7)}`,
          name: name.length > 60 ? `${name.substring(0, 52)}.${ext}` : name,
          url: ref.url,
          type: ext,
          category: cat,
        });
      }
    }
  } else {
    const mimeExt = MIME_TO_EXT[contentType.split(';')[0].trim()];
    const parsed = getSafeFileNameFromUrl(finalUrl, primaryFileName, mimeExt);
    allFiles.push({
      id: 'file_primary_direct',
      name: primaryFileName,
      url: finalUrl,
      type: parsed.ext,
      category: categorizeFileType(parsed.ext),
      isPrimary: true,
      sizeBytes: primaryBuffer.length,
      sizeFormatted: primarySizeFormatted,
    });
  }

  const categoryCounts = {
    all: allFiles.length,
    image: allFiles.filter((f) => f.category === 'image').length,
    document: allFiles.filter((f) => f.category === 'document').length,
    archive: allFiles.filter((f) => f.category === 'archive').length,
    media: allFiles.filter((f) => f.category === 'media').length,
    code: allFiles.filter((f) => f.category === 'code').length,
    other: allFiles.filter((f) => f.category === 'other').length,
  };

  const isTextPrimary =
    isHtml ||
    contentType.startsWith('text/') ||
    contentType.includes('javascript') ||
    contentType.includes('json') ||
    contentType.includes('xml') ||
    contentType.includes('svg');

  const MAX_INLINE_CODE_BYTES = 500 * 1024;
  let primarySourceCode: string | undefined;
  let primarySourceTruncated = false;

  if (isTextPrimary) {
    if (primaryBuffer.length > MAX_INLINE_CODE_BYTES) {
      primarySourceCode = primaryBuffer.subarray(0, MAX_INLINE_CODE_BYTES).toString('utf8');
      primarySourceTruncated = true;
    } else {
      primarySourceCode = primaryBuffer.toString('utf8');
    }
  }

  let adminResult: AdminScanResult | undefined;
  if (isHtml || (customAdminUrl && customAdminUrl.trim())) {
    try {
      adminResult = await scanAdminForSite({
        siteUrl: finalUrl,
        customAdminUrl,
        mainHtmlText: isHtml ? primaryBuffer.toString('utf8') : '',
        mainBuffer: isHtml ? primaryBuffer : undefined,
        mainSiteFiles: allFiles,
      });
    } catch {}
  }

  return {
    targetUrl: finalUrl,
    primaryFileName: isHtml ? 'index.html' : primaryFileName,
    primaryFileSize: primaryBuffer.length,
    primaryFileSizeFormatted: primarySizeFormatted,
    contentType,
    isHtml,
    totalFiles: allFiles.length,
    categoryCounts,
    files: allFiles,
    primarySourceCode,
    primarySourceTruncated,
    admin: adminResult,
  };
}

export async function fetchOriginalFileCode(fileUrl: string): Promise<{
  code: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sizeFormatted: string;
  truncated: boolean;
}> {
  const fetched = await smartFetchWithChallengeSolver(fileUrl, { Referer: fileUrl });
  const finalUrl = fetched.finalUrl || fileUrl;
  const contentType = fetched.contentType;
  const mimeExt = MIME_TO_EXT[contentType.split(';')[0].trim()];
  const parsed = getSafeFileNameFromUrl(finalUrl, 'source.txt', mimeExt);

  const buf = fetched.buffer;
  const MAX_VIEW_BYTES = 1500 * 1024;
  const truncated = buf.length > MAX_VIEW_BYTES;
  const text = (truncated ? buf.subarray(0, MAX_VIEW_BYTES) : buf).toString('utf8');

  return {
    code: text,
    fileName: contentType.includes('text/html') && !parsed.name.endsWith('.html') ? 'index.html' : parsed.name,
    contentType,
    sizeBytes: buf.length,
    sizeFormatted: formatFileSize(buf.length),
    truncated,
  };
}

function rewriteSrcset(
  srcsetValue: string,
  baseUrl: string,
  urlToRelativePath?: Map<string, string>
): string {
  return srcsetValue
    .split(',')
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return trimmed;
      const parts = trimmed.split(/\s+/);
      const rawUrl = decodeHtmlEntitiesInUrl(parts[0]);
      if (isIgnorableUrl(rawUrl)) return trimmed;
      try {
        const abs = new URL(rawUrl, baseUrl).href;
        const local = urlToRelativePath?.get(abs);
        parts[0] = local ? `./${local}` : abs;
      } catch {}
      return parts.join(' ');
    })
    .join(', ');
}

function rewriteCssUrls(
  cssText: string,
  cssBaseUrl: string,
  cssZipDir?: string,
  urlToZipPath?: Map<string, string>
): string {
  const resolveRef = (rawRef: string): string => {
    const cleaned = decodeHtmlEntitiesInUrl(rawRef);
    if (isIgnorableUrl(cleaned)) return rawRef;
    try {
      const abs = new URL(cleaned, cssBaseUrl).href;
      const mapped = urlToZipPath?.get(abs);
      if (mapped) {
        if (cssZipDir !== undefined) {
          const rel = path.posix.relative(cssZipDir, mapped);
          return rel.startsWith('.') ? rel : `./${rel}`;
        }
        return `./${mapped}`;
      }
      return abs;
    } catch {
      return rawRef;
    }
  };

  let out = cssText.replace(
    /url\(\s*(["']?)([^"')]+)\1\s*\)/gi,
    (_m, quote, ref) => `url(${quote}${resolveRef(ref)}${quote})`
  );

  out = out.replace(
    /@import\s+(["'])([^"']+)\1/gi,
    (_m, quote, ref) => `@import ${quote}${resolveRef(ref)}${quote}`
  );

  return out;
}

export function rewriteHtmlUrls(
  html: string,
  pageUrl: string,
  urlToZipPath?: Map<string, string>
): string {
  const effectiveBase = getEffectiveBaseUrl(html, pageUrl);

  // Remove <base>, CSP meta, and X-Frame-Options meta that block hosted rendering
  let output = html
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:Content-Security-Policy|X-Frame-Options)["']?[^>]*>/gi, '');

  const resolveUrl = (rawVal: string, onlyLocalIfAssetTag: boolean): string => {
    const cleaned = decodeHtmlEntitiesInUrl(rawVal);
    if (isIgnorableUrl(cleaned)) return rawVal;
    try {
      const abs = new URL(cleaned, effectiveBase).href;
      if (onlyLocalIfAssetTag && urlToZipPath?.has(abs)) {
        return `./${urlToZipPath.get(abs)}`;
      }
      return abs;
    } catch {
      return rawVal;
    }
  };

  // Rewrite <link>, <script>, <img>, <source>, <video>, <audio>, <meta>, <a>, <form>
  output = output.replace(
    /<(link|script|img|source|video|audio|iframe|meta|a|form)\b([^>]*)>/gi,
    (fullMatch, tagNameRaw: string, attrs: string) => {
      const tagName = tagNameRaw.toLowerCase();
      let updatedAttrs = attrs;
      let rewroteToLocal = false;

      if (tagName === 'img' || tagName === 'source' || tagName === 'script' || tagName === 'video' || tagName === 'audio') {
        for (const attr of ['src', 'data-src', 'data-lazy-src', 'data-original', 'poster']) {
          const re = new RegExp(`(\\b${attr}\\s*=\\s*)(["'])([^"']*)\\2`, 'i');
          updatedAttrs = updatedAttrs.replace(re, (_m, prefix, q, val) => {
            const nextVal = resolveUrl(val, true);
            if (nextVal.startsWith('./assets/')) rewroteToLocal = true;
            return `${prefix}${q}${nextVal}${q}`;
          });
        }
        updatedAttrs = updatedAttrs.replace(
          /(\bsrcset\s*=\s*)(["'])([^"']*)\2/i,
          (_m, prefix, q, val) => `${prefix}${q}${rewriteSrcset(val, effectiveBase, urlToZipPath)}${q}`
        );
      } else if (tagName === 'link') {
        const rel = (getAttr(fullMatch, 'rel') || '').toLowerCase();
        const isAssetLink =
          rel.includes('stylesheet') ||
          rel.includes('icon') ||
          rel.includes('manifest') ||
          rel.includes('preload') ||
          rel.includes('modulepreload');

        updatedAttrs = updatedAttrs.replace(
          /(\bhref\s*=\s*)(["'])([^"']*)\2/i,
          (_m, prefix, q, val) => {
            const nextVal = resolveUrl(val, isAssetLink);
            if (nextVal.startsWith('./assets/')) rewroteToLocal = true;
            return `${prefix}${q}${nextVal}${q}`;
          }
        );
      } else if (tagName === 'a') {
        updatedAttrs = updatedAttrs.replace(
          /(\bhref\s*=\s*)(["'])([^"']*)\2/i,
          (_m, prefix, q, val) => {
            const cleaned = decodeHtmlEntitiesInUrl(val);
            if (isIgnorableUrl(cleaned)) return `${prefix}${q}${val}${q}`;
            try {
              const abs = new URL(cleaned, effectiveBase).href;
              const mapped = urlToZipPath?.get(abs);
              return `${prefix}${q}${mapped ? `./${mapped}` : abs}${q}`;
            } catch {
              return `${prefix}${q}${val}${q}`;
            }
          }
        );
      } else if (tagName === 'form') {
        updatedAttrs = updatedAttrs.replace(
          /(\baction\s*=\s*)(["'])([^"']*)\2/i,
          (_m, prefix, q, val) => `${prefix}${q}${resolveUrl(val, false)}${q}`
        );
      } else if (tagName === 'meta') {
        const prop = (getAttr(fullMatch, 'property') || getAttr(fullMatch, 'name') || '').toLowerCase();
        if (prop === 'og:image' || prop === 'twitter:image' || prop === 'msapplication-tileimage') {
          updatedAttrs = updatedAttrs.replace(
            /(\bcontent\s*=\s*)(["'])([^"']*)\2/i,
            (_m, prefix, q, val) => `${prefix}${q}${resolveUrl(val, true)}${q}`
          );
        }
      }

      // Remove SRI integrity / crossorigin if asset is bundled locally so browser doesn't block it
      if (rewroteToLocal) {
        updatedAttrs = updatedAttrs
          .replace(/\s+\bintegrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
          .replace(/\s+\bcrossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
      }

      return `<${tagNameRaw}${updatedAttrs}>`;
    }
  );

  // Rewrite inline CSS url(...) inside <style> blocks and style="..."
  output = output.replace(
    /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
    (_m, open, cssBody, close) => `${open}${rewriteCssUrls(cssBody, effectiveBase, '', urlToZipPath)}${close}`
  );

  output = output.replace(
    /(\bstyle\s*=\s*)(["'])([\s\S]*?)\2/gi,
    (_m, prefix, q, styleBody) => `${prefix}${q}${rewriteCssUrls(styleBody, effectiveBase, '', urlToZipPath)}${q}`
  );

  return output;
}

export function makeCssPortableForSingleHost(cssText: string, cssUrl: string): string {
  return rewriteCssUrls(cssText, cssUrl);
}

function getAssetFolder(ext: string): string {
  const clean = ext.toLowerCase();
  if (clean === 'css') return 'assets/css';
  if (clean === 'js' || clean === 'mjs') return 'assets/js';
  if (FONT_EXTS.has(clean)) return 'assets/fonts';
  const cat = categorizeFileType(clean);
  if (cat === 'image') return 'assets/images';
  if (cat === 'media') return 'assets/media';
  if (cat === 'document') return 'assets/docs';
  if (cat === 'archive') return 'assets/files';
  return 'assets/other';
}

function assignUniqueZipPath(
  fileUrl: string,
  preferredName: string,
  detectedExt: string,
  usedPaths: Set<string>
): string {
  const folder = getAssetFolder(detectedExt);
  const parsed = path.parse(preferredName || 'asset');
  let base = (parsed.name || 'asset').replace(/[^\w.-]/g, '_').slice(0, 48);
  const ext = (detectedExt || parsed.ext.slice(1) || 'bin').replace(/[^\w]/g, '').toLowerCase();

  let candidate = `${folder}/${base}.${ext}`;
  let counter = 2;
  while (usedPaths.has(candidate.toLowerCase())) {
    candidate = `${folder}/${base}_${counter}.${ext}`;
    counter++;
  }
  usedPaths.add(candidate.toLowerCase());
  return candidate;
}

async function populateZipContainer(
  zip: JSZip,
  params: {
    targetUrl?: string;
    files: Array<{ url: string; name: string; isPrimary?: boolean; type?: string }>;
    mode?: 'hosting' | 'raw';
  }
): Promise<{ primaryFinalUrl: string; includedFiles: number }> {
  const { targetUrl, files, mode = 'hosting' } = params;
  const usedPaths = new Set<string>(['index.html']);
  const urlToZipPath = new Map<string, string>();
  const downloadedCssFiles: Array<{ url: string; zipPath: string; content: string; rawBuffer: Buffer }> = [];

  const primaryItem =
    files.find((f) => f.isPrimary) ||
    (targetUrl ? files.find((f) => f.url === targetUrl) : undefined) ||
    files[0];

  let primaryBuffer: Buffer | null = null;
  let primaryContentType = '';
  let primaryFinalUrl = targetUrl || primaryItem?.url || '';

  if (primaryFinalUrl) {
    try {
      const pFetched = await smartFetchWithChallengeSolver(primaryFinalUrl);
      if (pFetched.response.ok) {
        primaryFinalUrl = pFetched.finalUrl;
        primaryContentType = pFetched.contentType;
        primaryBuffer = pFetched.buffer;
      }
    } catch {}
  }

  const isHtmlSite =
    primaryBuffer !== null &&
    (primaryContentType.includes('text/html') || primaryContentType.includes('application/xhtml+xml'));

  if (!isHtmlSite) {
    const nonHtmlPaths = new Set<string>();
    const limited = files.slice(0, 250);
    await Promise.allSettled(
      limited.map(async (f) => {
        try {
          const r = await fetch(f.url, {
            headers: {
              ...BROWSER_HEADERS,
              ...(getCookiesForUrl(f.url) ? { Cookie: getCookiesForUrl(f.url) } : {}),
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(12000),
          });
          if (!r.ok) return;
          const buf = Buffer.from(await r.arrayBuffer());
          const rawName = (f.name || getSafeFileNameFromUrl(f.url).name).replace(/[^\w.-]/g, '_');
          const parsed = path.parse(rawName);
          let finalName = rawName;
          let count = 2;
          while (nonHtmlPaths.has(finalName.toLowerCase())) {
            finalName = `${parsed.name}_${count}${parsed.ext}`;
            count++;
          }
          nonHtmlPaths.add(finalName.toLowerCase());
          zip.file(finalName, buf);
        } catch {}
      })
    );

    return { primaryFinalUrl, includedFiles: nonHtmlPaths.size };
  }

  const rawHtml = primaryBuffer!.toString('utf8');
  const assetCandidates = files.filter((f) => !f.isPrimary && f.url !== primaryFinalUrl).slice(0, 250);

  const fetchAndStoreAsset = async (assetUrl: string, preferredName?: string, hintExt?: string) => {
    if (urlToZipPath.has(assetUrl)) return;
    try {
      const r = await fetch(assetUrl, {
        headers: {
          ...BROWSER_HEADERS,
          Accept: '*/*',
          Referer: primaryFinalUrl,
          ...(getCookiesForUrl(assetUrl) ? { Cookie: getCookiesForUrl(assetUrl) } : {}),
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(9000),
      });
      if (!r.ok) return;

      const contentLenHeader = Number(r.headers.get('content-length') || '0');
      if (contentLenHeader > 12 * 1024 * 1024) return;

      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 12 * 1024 * 1024) return;

      const cType = (r.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
      const mimeExt = MIME_TO_EXT[cType];
      const parsed = getSafeFileNameFromUrl(assetUrl, preferredName || 'asset', mimeExt || hintExt);
      const finalExt = mimeExt && parsed.ext === 'file' ? mimeExt : parsed.ext;

      if (cType === 'text/html' && finalExt !== 'html' && finalExt !== 'htm') {
        return;
      }

      const assignRawZipPath = (aUrl: string, pName: string, dExt: string): string => {
        try {
          const baseHost = new URL(primaryFinalUrl).hostname.toLowerCase();
          const assetObj = new URL(aUrl);
          if (assetObj.hostname.toLowerCase() === baseHost) {
            const safeSegs = decodeURIComponent(assetObj.pathname)
              .split('/')
              .map((s) => s.trim().replace(/[^\w.\-()]/g, '_'))
              .filter((s) => s && s !== '.' && s !== '..');
            if (safeSegs.length > 0) {
              let relPath = safeSegs.join('/');
              const extNow = path.posix.extname(relPath).slice(1).toLowerCase();
              if (!extNow && dExt) {
                relPath = `${relPath}.${dExt}`;
              }
              if (relPath.toLowerCase() !== 'index.html' && !usedPaths.has(relPath.toLowerCase())) {
                usedPaths.add(relPath.toLowerCase());
                return relPath;
              }
            }
          }
        } catch {}
        return assignUniqueZipPath(aUrl, pName, dExt, usedPaths);
      };

      const zipPath =
        mode === 'raw'
          ? assignRawZipPath(assetUrl, parsed.name, finalExt)
          : assignUniqueZipPath(assetUrl, parsed.name, finalExt, usedPaths);
      urlToZipPath.set(assetUrl, zipPath);

      if (finalExt === 'css' || cType === 'text/css') {
        downloadedCssFiles.push({ url: assetUrl, zipPath, content: buf.toString('utf8'), rawBuffer: buf });
      } else {
        zip.file(zipPath, buf);
      }
    } catch {}
  };

  for (let i = 0; i < assetCandidates.length; i += 12) {
    const batch = assetCandidates.slice(i, i + 12);
    await Promise.allSettled(
      batch.map((item) => fetchAndStoreAsset(item.url, item.name, item.type))
    );
  }

  const extraCssRefs: Array<{ url: string; hintExt?: string }> = [];
  for (const cssFile of downloadedCssFiles) {
    for (const ref of extractUrlsFromCss(cssFile.content, cssFile.url)) {
      if (!urlToZipPath.has(ref.url)) {
        extraCssRefs.push(ref);
      }
    }
  }
  const uniqueExtra = Array.from(new Map(extraCssRefs.map((x) => [x.url, x])).values()).slice(0, 60);
  for (let i = 0; i < uniqueExtra.length; i += 12) {
    const batch = uniqueExtra.slice(i, i + 12);
    await Promise.allSettled(
      batch.map((ref) => fetchAndStoreAsset(ref.url, undefined, ref.hintExt))
    );
  }

  for (const cssFile of downloadedCssFiles) {
    if (mode === 'raw') {
      zip.file(cssFile.zipPath, cssFile.rawBuffer);
    } else {
      const cssDir = path.posix.dirname(cssFile.zipPath);
      const rewrittenCss = rewriteCssUrls(cssFile.content, cssFile.url, cssDir, urlToZipPath);
      zip.file(cssFile.zipPath, rewrittenCss);
    }
  }

  if (mode === 'raw') {
    zip.file('index.html', primaryBuffer!);
  } else {
    const rewrittenHtml = rewriteHtmlUrls(rawHtml, primaryFinalUrl, urlToZipPath);
    zip.file('index.html', rewrittenHtml);
  }

  return { primaryFinalUrl, includedFiles: 1 + urlToZipPath.size };
}

export async function buildHostingReadyZip(params: {
  targetUrl?: string;
  files: Array<{ url: string; name: string; isPrimary?: boolean; type?: string }>;
  zipName?: string;
  mode?: 'hosting' | 'raw';
}): Promise<{ zipBuffer: Buffer; finalZipName: string; includedFiles: number }> {
  const { targetUrl, files, zipName, mode = 'hosting' } = params;
  const zip = new JSZip();

  const { primaryFinalUrl, includedFiles } = await populateZipContainer(zip, {
    targetUrl,
    files,
    mode,
  });

  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const hostSlug = (() => {
    try {
      return new URL(primaryFinalUrl || 'https://website.local').hostname.replace(/^www\./, '').replace(/[^\w.-]/g, '_');
    } catch {
      return 'website';
    }
  })();

  const finalZipName = (
    zipName || `${hostSlug}_${mode === 'raw' ? 'original_code' : 'hosting_ready'}.zip`
  ).replace(/[^\w.-]/g, '_');
  return {
    zipBuffer,
    finalZipName,
    includedFiles,
  };
}

export async function buildCombinedSiteAndAdminZip(params: {
  siteTargetUrl?: string;
  siteFiles: Array<{ url: string; name: string; isPrimary?: boolean; type?: string }>;
  adminTargetUrl?: string;
  adminFiles?: Array<{ url: string; name: string; isPrimary?: boolean; type?: string }>;
  zipName?: string;
  mode?: 'hosting' | 'raw';
}): Promise<{ zipBuffer: Buffer; finalZipName: string; siteIncludedFiles: number; adminIncludedFiles: number }> {
  const {
    siteTargetUrl,
    siteFiles,
    adminTargetUrl,
    adminFiles = [],
    zipName,
    mode = 'raw',
  } = params;

  const rootZip = new JSZip();
  const siteFolder = rootZip.folder('site-code')!;
  const siteRes = await populateZipContainer(siteFolder, {
    targetUrl: siteTargetUrl,
    files: siteFiles,
    mode,
  });

  let adminIncludedFiles = 0;
  if (adminFiles.length > 0) {
    const adminFolder = rootZip.folder('admin-code')!;
    const adminRes = await populateZipContainer(adminFolder, {
      targetUrl: adminTargetUrl,
      files: adminFiles,
      mode,
    });
    adminIncludedFiles = adminRes.includedFiles;
  }

  const zipBuffer = await rootZip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const hostSlug = (() => {
    try {
      return new URL(siteRes.primaryFinalUrl || siteTargetUrl || 'https://website.local')
        .hostname.replace(/^www\./, '')
        .replace(/[^\w.-]/g, '_');
    } catch {
      return 'website';
    }
  })();

  const finalZipName = (
    zipName ||
    `${hostSlug}_${adminFiles.length > 0 ? 'site_and_admin_code' : 'site_original_code'}.zip`
  ).replace(/[^\w.-]/g, '_');

  return {
    zipBuffer,
    finalZipName,
    siteIncludedFiles: siteRes.includedFiles,
    adminIncludedFiles,
  };
}
