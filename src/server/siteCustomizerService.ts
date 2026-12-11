import path from 'path';
import JSZip from 'jszip';
import { smartFetchWithChallengeSolver } from './siteDownloaderService.ts';

export interface CustomizeOptions {
  websiteUrl: string;
  websiteName: string;
  changes: {
    fullRedesign: boolean;
    changeLogo: boolean;
    changeBackground: boolean;
    changeImages: boolean;
    fixButtonsAndLinks: boolean;
    createNewPage: boolean;
    modifyCode: boolean;
    createAdminPanel: boolean;
    otherChanges: boolean;
  };
  finalSettings: {
    inspectAllFiles: boolean;
    replaceOldDesign: boolean;
    makeButtonsWorking: boolean;
    makeResponsive: boolean;
    outputUpdatedZip: boolean;
  };
  referenceUrl: string;
  designStyle: string;
  bgColor: string;
  accentColor: string;
  newPageName: string;
  newPageTitle: string;
  newPageContent: string;
  customHtml: string;
  customCss: string;
  customJs: string;
  otherNotes: string;
  adminUsername: string;
  adminPassword: string;
  logoFile?: { buffer: Buffer; originalname: string; mimetype: string };
  bgImageFile?: { buffer: Buffer; originalname: string; mimetype: string };
  replacementImageFiles?: Array<{ buffer: Buffer; originalname: string; mimetype: string }>;
}

export interface CustomizeResultReport {
  id: string;
  zipFileName: string;
  zipSizeBytes: number;
  zipSizeFormatted: string;
  websiteName: string;
  websiteUrl: string;
  totalFilesInOriginalZip: number;
  totalFilesInUpdatedZip: number;
  htmlFilesCount: number;
  cssFilesCount: number;
  jsFilesCount: number;
  imageFilesCount: number;
  fixedButtonsCount: number;
  fixedLinksCount: number;
  appliedPalette: {
    primary: string;
    background: string;
    surface: string;
    text: string;
    source: string;
  };
  createdFiles: string[];
  modifiedFiles: string[];
  inspectedFiles: Array<{ path: string; sizeFormatted: string; type: string; status: 'updated' | 'created' | 'checked' }>;
  appliedActions: string[];
}

export interface StoredCustomizedZip {
  id: string;
  zipBuffer: Buffer;
  zipFileName: string;
  report: CustomizeResultReport;
  createdAt: number;
}

export const customizedZipsMap = new Map<string, StoredCustomizedZip>();

// Auto-cleanup older than 45 minutes to protect RAM
setInterval(() => {
  const cutoff = Date.now() - 45 * 60 * 1000;
  for (const [id, entry] of customizedZipsMap.entries()) {
    if (entry.createdAt < cutoff) {
      customizedZipsMap.delete(id);
    }
  }
}, 5 * 60 * 1000);

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getExtFromNameOrMime(filename: string, mimetype?: string): string {
  const ext = path.posix.extname(filename || '').replace(/^\./, '').toLowerCase();
  if (ext) return ext;
  if (mimetype?.includes('png')) return 'png';
  if (mimetype?.includes('webp')) return 'webp';
  if (mimetype?.includes('svg')) return 'svg';
  if (mimetype?.includes('gif')) return 'gif';
  return 'jpg';
}

function derivePaletteFromStyle(designStyle: string, bgColor: string, accentColor: string) {
  const lower = (designStyle || '').toLowerCase();
  let primary = accentColor && /^#[0-9a-f]{3,8}$/i.test(accentColor.trim()) ? accentColor.trim() : '#2563eb';
  let background = bgColor && /^#[0-9a-f]{3,8}$/i.test(bgColor.trim()) ? bgColor.trim() : '';
  let surface = '#111827';
  let text = '#f8fafc';
  let source = 'কাস্টম সিলেকশন';

  if (/green|emerald|সবুজ/.test(lower)) {
    primary = accentColor || '#10b981';
    background = background || '#06130e';
    surface = '#0b1f18';
    text = '#ecfdf5';
  } else if (/red|rose|crimson|লাল/.test(lower)) {
    primary = accentColor || '#e11d48';
    background = background || '#14080c';
    surface = '#1f0d13';
    text = '#fff1f2';
  } else if (/gold|amber|yellow|সোনালি|হলুদ/.test(lower)) {
    primary = accentColor || '#d97706';
    background = background || '#120e07';
    surface = '#1c160b';
    text = '#fffbeb';
  } else if (/light|white|clean|minimal|সাদা|হালকা/.test(lower)) {
    primary = accentColor || '#2563eb';
    background = background || '#f8fafc';
    surface = '#ffffff';
    text = '#0f172a';
  } else {
    background = background || '#090d16';
    surface = '#111827';
    text = '#f1f5f9';
  }

  return { primary, background, surface, text, source };
}

async function extractPaletteFromReferenceUrl(
  referenceUrl: string,
  fallback: { primary: string; background: string; surface: string; text: string; source: string }
) {
  if (!referenceUrl || !/^https?:\/\//i.test(referenceUrl.trim())) return fallback;
  try {
    const fetched = await smartFetchWithChallengeSolver(referenceUrl.trim());
    if (!fetched.response.ok || !fetched.isHtml) return fallback;
    const html = fetched.buffer.toString('utf8');

    const themeColorMatch = html.match(/<meta\b[^>]*name=["']theme-color["'][^>]*content=["']([^"']+)["'][^>]*>/i);
    const hexMatches = html.match(/#[0-9a-fA-F]{6}\b/g) || [];
    const primaryCandidate =
      (themeColorMatch && /^#[0-9a-fA-F]{3,8}$/.test(themeColorMatch[1].trim()) && themeColorMatch[1].trim()) ||
      hexMatches.find((h) => !['#ffffff', '#000000', '#f8fafc', '#111827'].includes(h.toLowerCase())) ||
      fallback.primary;

    return {
      ...fallback,
      primary: primaryCandidate,
      source: `Reference URL (${new URL(fetched.finalUrl).hostname})`,
    };
  } catch {
    return fallback;
  }
}

export async function processAndCustomizeWebsiteZip(
  zipBuffer: Buffer,
  originalZipName: string,
  opts: CustomizeOptions
): Promise<StoredCustomizedZip> {
  const loadedZip = await JSZip.loadAsync(zipBuffer);
  const allEntries = Object.values(loadedZip.files).filter((f) => !f.dir);

  if (allEntries.length === 0) {
    throw new Error('আপলোড করা ZIP ফাইলের ভেতর কোনো ফাইল পাওয়া যায়নি।');
  }

  // Detect common top-level wrapper folder (e.g. "my-site/index.html" -> strip "my-site/")
  let stripPrefix = '';
  const topSegments = new Set<string>();
  let hasRootIndex = false;
  for (const entry of allEntries) {
    const norm = entry.name.replace(/^\/+/, '');
    if (norm.toLowerCase() === 'index.html') hasRootIndex = true;
    const firstSlash = norm.indexOf('/');
    if (firstSlash > 0) {
      topSegments.add(norm.slice(0, firstSlash + 1));
    } else {
      topSegments.add('');
    }
  }
  if (!hasRootIndex && topSegments.size === 1) {
    const onlyPrefix = Array.from(topSegments)[0];
    if (onlyPrefix) stripPrefix = onlyPrefix;
  }

  const outZip = new JSZip();
  const createdFiles: string[] = [];
  const modifiedFiles: string[] = [];
  const inspectedFiles: CustomizeResultReport['inspectedFiles'] = [];
  const appliedActions: string[] = [];

  let htmlFilesCount = 0;
  let cssFilesCount = 0;
  let jsFilesCount = 0;
  let imageFilesCount = 0;
  let fixedButtonsCount = 0;
  let fixedLinksCount = 0;

  // Determine theme palette (supports reference URL + design style + user colors)
  const basePalette = derivePaletteFromStyle(opts.designStyle, opts.bgColor, opts.accentColor);
  const palette = opts.referenceUrl
    ? await extractPaletteFromReferenceUrl(opts.referenceUrl, basePalette)
    : basePalette;

  // Store uploaded custom assets cleanly into assets/
  let customLogoZipPath = '';
  if (opts.changes.changeLogo && opts.logoFile) {
    const logoExt = getExtFromNameOrMime(opts.logoFile.originalname, opts.logoFile.mimetype);
    customLogoZipPath = `assets/custom-logo.${logoExt}`;
    outZip.file(customLogoZipPath, opts.logoFile.buffer);
    createdFiles.push(customLogoZipPath);
    inspectedFiles.push({
      path: customLogoZipPath,
      sizeFormatted: formatBytes(opts.logoFile.buffer.length),
      type: logoExt,
      status: 'created',
    });
    appliedActions.push(`নতুন লোগো (${customLogoZipPath}) যুক্ত ও প্রতিস্থাপন করা হয়েছে`);
  }

  let customBgZipPath = '';
  if (opts.changes.changeBackground && opts.bgImageFile) {
    const bgExt = getExtFromNameOrMime(opts.bgImageFile.originalname, opts.bgImageFile.mimetype);
    customBgZipPath = `assets/custom-background.${bgExt}`;
    outZip.file(customBgZipPath, opts.bgImageFile.buffer);
    createdFiles.push(customBgZipPath);
    inspectedFiles.push({
      path: customBgZipPath,
      sizeFormatted: formatBytes(opts.bgImageFile.buffer.length),
      type: bgExt,
      status: 'created',
    });
    appliedActions.push(`নতুন ব্যাকগ্রাউন্ড ছবি (${customBgZipPath}) সেট করা হয়েছে`);
  }

  const replacementImagePaths: string[] = [];
  if (opts.changes.changeImages && opts.replacementImageFiles && opts.replacementImageFiles.length > 0) {
    opts.replacementImageFiles.forEach((imgFile, idx) => {
      const imgExt = getExtFromNameOrMime(imgFile.originalname, imgFile.mimetype);
      const rel = `assets/custom-image-${idx + 1}.${imgExt}`;
      outZip.file(rel, imgFile.buffer);
      replacementImagePaths.push(rel);
      createdFiles.push(rel);
      inspectedFiles.push({
        path: rel,
        sizeFormatted: formatBytes(imgFile.buffer.length),
        type: imgExt,
        status: 'created',
      });
    });
    appliedActions.push(`${replacementImagePaths.length}টি নতুন ছবি ওয়েবসাইটে যুক্ত করা হয়েছে`);
  }

  // Decide stylesheet & interactive script paths to inject
  const shouldInjectThemeCss =
    opts.changes.fullRedesign ||
    opts.changes.changeBackground ||
    opts.changes.modifyCode ||
    opts.finalSettings.replaceOldDesign ||
    opts.finalSettings.makeResponsive;

  const shouldInjectInteractiveJs =
    opts.changes.fixButtonsAndLinks ||
    opts.finalSettings.makeButtonsWorking ||
    (opts.changes.modifyCode && Boolean(opts.customJs.trim()));

  // First pass: collect HTML page paths for smart link fixing & Admin Panel listing
  const normalizedPaths: string[] = [];
  const htmlPagePaths: string[] = [];
  for (const entry of allEntries) {
    let relPath = entry.name.replace(/^\/+/, '');
    if (stripPrefix && relPath.startsWith(stripPrefix)) {
      relPath = relPath.slice(stripPrefix.length);
    }
    if (!relPath) continue;
    normalizedPaths.push(relPath);
    const ext = path.posix.extname(relPath).replace(/^\./, '').toLowerCase();
    if (ext === 'html' || ext === 'htm') {
      htmlPagePaths.push(relPath);
    }
  }

  // Optional new custom page path
  let newPageRelPath = '';
  if (opts.changes.createNewPage) {
    const rawSlug = (opts.newPageName || 'new-page')
      .trim()
      .toLowerCase()
      .replace(/\.html?$/i, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-page';
    newPageRelPath = `${rawSlug}.html`;
    if (newPageRelPath === 'index.html' || newPageRelPath === 'admin.html') {
      newPageRelPath = `${rawSlug}-page.html`;
    }
  }

  // Build custom theme CSS file if needed
  const themeCssPath = 'assets/site-customizer-theme.css';
  if (shouldInjectThemeCss) {
    const bgCss = customBgZipPath
      ? `background-image: linear-gradient(rgba(9, 13, 22, 0.72), rgba(9, 13, 22, 0.84)), url('./custom-background.${getExtFromNameOrMime(opts.bgImageFile?.originalname || '', opts.bgImageFile?.mimetype)}'); background-size: cover; background-attachment: fixed; background-position: center;`
      : opts.changes.changeBackground || opts.changes.fullRedesign || opts.finalSettings.replaceOldDesign
      ? `background-color: ${palette.background};`
      : '';

    const themeCssLines: string[] = [
      '/* Generated by Website ZIP Customizer */',
      `:root { --site-primary: ${palette.primary}; --site-bg: ${palette.background}; --site-surface: ${palette.surface}; --site-text: ${palette.text}; }`,
      '* { box-sizing: border-box; }',
      'html, body { max-width: 100%; overflow-x: hidden; scroll-behavior: smooth; }',
    ];

    if (opts.changes.fullRedesign || opts.finalSettings.replaceOldDesign || opts.changes.changeBackground) {
      themeCssLines.push(
        `body { ${bgCss} color: ${palette.text}; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; line-height: 1.65; }`,
        `header, nav, footer { border-color: rgba(148, 163, 184, 0.2); }`,
        `a { color: ${palette.primary}; text-decoration: none; transition: opacity 0.2s ease; }`,
        `a:hover { opacity: 0.85; }`,
        `button, [role="button"], .btn, input[type="submit"], input[type="button"] { cursor: pointer; min-height: 40px; border-radius: 10px; transition: transform 0.15s ease, filter 0.15s ease; }`,
        `button:hover, [role="button"]:hover, .btn:hover { filter: brightness(1.06); }`,
        `.customizer-brand-bar { width: 100%; background: ${palette.surface}; border-bottom: 1px solid rgba(148,163,184,0.22); padding: 12px 20px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }`,
        `.customizer-brand-left { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; color: ${palette.text}; }`,
        `.customizer-brand-left img { width: 34px; height: 34px; object-fit: cover; border-radius: 8px; }`,
        `.customizer-brand-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; font-size: 14px; }`
      );
    }

    if (opts.finalSettings.makeResponsive) {
      themeCssLines.push(
        'img, video, iframe, canvas, svg { max-width: 100%; height: auto; }',
        'table { display: block; width: 100%; overflow-x: auto; }',
        '@media (max-width: 768px) { body { padding-left: 0; padding-right: 0; } .container, main, section { padding-left: 14px; padding-right: 14px; } button, input, select, textarea { min-height: 44px; font-size: 15px; } }'
      );
    }

    if (opts.changes.modifyCode && opts.customCss.trim()) {
      themeCssLines.push('/* User Custom CSS */', opts.customCss.trim());
    }

    outZip.file(themeCssPath, themeCssLines.join('\n'));
    createdFiles.push(themeCssPath);
    inspectedFiles.push({
      path: themeCssPath,
      sizeFormatted: formatBytes(Buffer.byteLength(themeCssLines.join('\n'), 'utf8')),
      type: 'css',
      status: 'created',
    });
  }

  // Build interactive JS helper if requested
  const interactiveJsPath = 'assets/site-customizer-actions.js';
  if (shouldInjectInteractiveJs) {
    const jsLines: string[] = [
      '(function(){',
      '  try {',
      '    var saved = JSON.parse(localStorage.getItem("customizer_site_settings") || "null");',
      '    if (saved && saved.siteName) {',
      '      document.title = saved.siteName;',
      '      var brandEl = document.querySelector("[data-customizer-brand]");',
      '      if (brandEl) brandEl.textContent = saved.siteName;',
      '    }',
      '    if (saved && saved.accentColor) {',
      '      document.documentElement.style.setProperty("--site-primary", saved.accentColor);',
      '    }',
      '    if (saved && saved.bgColor) {',
      '      document.body.style.backgroundColor = saved.bgColor;',
      '    }',
      '  } catch(e) {}',
      '  document.addEventListener("DOMContentLoaded", function(){',
      '    document.querySelectorAll("button").forEach(function(btn){',
      '      if (!btn.getAttribute("type")) btn.setAttribute("type", "button");',
      '    });',
      '    document.querySelectorAll("a[href=\'#\'], a[href=\'\']").forEach(function(a){',
      '      a.addEventListener("click", function(ev){',
      '        if (a.getAttribute("href") === "#" || !a.getAttribute("href")) {',
      '          ev.preventDefault();',
      '          var targetId = a.getAttribute("data-scroll-target");',
      '          if (targetId && document.getElementById(targetId)) {',
      '            document.getElementById(targetId).scrollIntoView({ behavior: "smooth" });',
      '          }',
      '        }',
      '      });',
      '    });',
      '  });',
      '})();',
    ];

    if (opts.changes.modifyCode && opts.customJs.trim()) {
      jsLines.push('\n/* User Custom JavaScript */\n', opts.customJs.trim());
    }

    const jsContent = jsLines.join('\n');
    outZip.file(interactiveJsPath, jsContent);
    createdFiles.push(interactiveJsPath);
    inspectedFiles.push({
      path: interactiveJsPath,
      sizeFormatted: formatBytes(Buffer.byteLength(jsContent, 'utf8')),
      type: 'js',
      status: 'created',
    });
  }

  // Process every original entry inside the uploaded ZIP
  for (const entry of allEntries) {
    let relPath = entry.name.replace(/^\/+/, '');
    if (stripPrefix && relPath.startsWith(stripPrefix)) {
      relPath = relPath.slice(stripPrefix.length);
    }
    if (!relPath) continue;

    const ext = path.posix.extname(relPath).replace(/^\./, '').toLowerCase();
    const rawBuf = await entry.async('nodebuffer');
    const dirDepth = relPath.split('/').length - 1;
    const rootRelPrefix = dirDepth > 0 ? '../'.repeat(dirDepth) : './';

    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico', 'avif'].includes(ext)) {
      imageFilesCount++;
    } else if (ext === 'css') {
      cssFilesCount++;
    } else if (['js', 'mjs', 'ts'].includes(ext)) {
      jsFilesCount++;
    }

    if (ext === 'html' || ext === 'htm') {
      htmlFilesCount++;
      let html = rawBuf.toString('utf8');
      const originalHtml = html;

      // 1. Update Website Name (<title> + og:title)
      if (opts.websiteName.trim()) {
        const safeName = escapeHtml(opts.websiteName.trim());
        if (/<title>[\s\S]*?<\/title>/i.test(html)) {
          html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeName}</title>`);
        } else if (/<head\b[^>]*>/i.test(html)) {
          html = html.replace(/<head\b[^>]*>/i, (m) => `${m}\n  <title>${safeName}</title>`);
        }
        html = html.replace(
          /(<meta\b[^>]*property=["']og:title["'][^>]*content=["'])([^"']*)(["'][^>]*>)/gi,
          `$1${safeName}$3`
        );
      }

      // 2. Update Website URL (canonical / og:url / root links)
      if (opts.websiteUrl.trim()) {
        const cleanSiteUrl = escapeHtml(opts.websiteUrl.trim());
        if (/<meta\b[^>]*property=["']og:url["']/i.test(html)) {
          html = html.replace(
            /(<meta\b[^>]*property=["']og:url["'][^>]*content=["'])([^"']*)(["'][^>]*>)/gi,
            `$1${cleanSiteUrl}$3`
          );
        } else if (/<head\b[^>]*>/i.test(html)) {
          html = html.replace(
            /<head\b[^>]*>/i,
            (m) => `${m}\n  <meta property="og:url" content="${cleanSiteUrl}">`
          );
        }
      }

      // 3. Responsive viewport meta
      if (opts.finalSettings.makeResponsive && !/<meta\b[^>]*name=["']viewport["']/i.test(html)) {
        if (/<head\b[^>]*>/i.test(html)) {
          html = html.replace(
            /<head\b[^>]*>/i,
            (m) => `${m}\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">`
          );
        }
      }

      // 4. Logo replacement across favicon & logo images
      if (customLogoZipPath) {
        const relLogo = `${rootRelPrefix}${customLogoZipPath}`;
        if (/<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/i.test(html)) {
          html = html.replace(
            /(<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*\bhref=["'])([^"']*)(["'][^>]*>)/gi,
            `$1${relLogo}$3`
          );
        } else if (/<head\b[^>]*>/i.test(html)) {
          html = html.replace(/<head\b[^>]*>/i, (m) => `${m}\n  <link rel="icon" href="${relLogo}">`);
        }

        html = html.replace(
          /<img\b([^>]*\b(?:id|class|alt)\s*=\s*["'][^"']*logo[^"']*["'][^>]*)>/gi,
          (full, attrs) =>
            `<img${attrs.replace(/(\bsrc\s*=\s*["'])([^"']*)(["'])/i, `$1${relLogo}$3`)}>`
        );
      }

      // 5. Image replacements (replaces first N non-logo <img> elements cleanly)
      if (replacementImagePaths.length > 0) {
        let imgIdx = 0;
        html = html.replace(/<img\b([^>]*)>/gi, (full, attrs) => {
          if (/logo/i.test(attrs) && customLogoZipPath) return full;
          if (imgIdx < replacementImagePaths.length) {
            const relImg = `${rootRelPrefix}${replacementImagePaths[imgIdx++]}`;
            if (/\bsrc\s*=/i.test(attrs)) {
              return `<img${attrs.replace(/(\bsrc\s*=\s*["'])([^"']*)(["'])/i, `$1${relImg}$3`)}>`;
            }
          }
          return full;
        });
      }

      // 6. Fix broken buttons & dead links
      if (opts.changes.fixButtonsAndLinks || opts.finalSettings.makeButtonsWorking) {
        html = html.replace(/<button\b([^>]*)>/gi, (full, attrs) => {
          if (!/\btype\s*=/i.test(attrs)) {
            fixedButtonsCount++;
            return `<button type="button"${attrs}>`;
          }
          return full;
        });

        html = html.replace(/<a\b([^>]*)>/gi, (full, attrs) => {
          let updated = attrs;
          if (/\bhref\s*=\s*["']\s*(?:javascript:void\(0\);?|javascript:;|\s*)["']/i.test(updated)) {
            fixedLinksCount++;
            updated = updated.replace(
              /(\bhref\s*=\s*["'])([^"']*)(["'])/i,
              `$1${rootRelPrefix}index.html$3`
            );
          }
          if (/\btarget\s*=\s*["']_blank["']/i.test(updated) && !/\brel\s*=/i.test(updated)) {
            fixedLinksCount++;
            updated = `${updated} rel="noopener noreferrer"`;
          }
          return `<a${updated}>`;
        });
      }

      // 7. Inject header brand bar if redesign/new page/admin panel added and missing clean nav
      const navExtraLinks: string[] = [];
      if (newPageRelPath) {
        navExtraLinks.push(`<a href="${rootRelPrefix}${newPageRelPath}">${escapeHtml(opts.newPageTitle || 'New Page')}</a>`);
      }
      if (opts.changes.createAdminPanel) {
        navExtraLinks.push(`<a href="${rootRelPrefix}admin.html">Admin Panel</a>`);
      }

      if (
        (opts.changes.fullRedesign || opts.finalSettings.replaceOldDesign || customLogoZipPath || navExtraLinks.length > 0) &&
        /<body\b[^>]*>/i.test(html) &&
        !html.includes('customizer-brand-bar')
      ) {
        const brandTitle = escapeHtml(opts.websiteName.trim() || 'Updated Website');
        const logoImgHtml = customLogoZipPath
          ? `<img src="${rootRelPrefix}${customLogoZipPath}" alt="${brandTitle}">`
          : '';
        const navHtml = [
          `<a href="${rootRelPrefix}index.html">Home</a>`,
          ...navExtraLinks,
        ].join('');
        const brandBar = `\n  <div class="customizer-brand-bar">\n    <div class="customizer-brand-left">${logoImgHtml}<span data-customizer-brand>${brandTitle}</span></div>\n    <div class="customizer-brand-nav">${navHtml}</div>\n  </div>`;
        html = html.replace(/<body\b[^>]*>/i, (m) => `${m}${brandBar}`);
      }

      // 8. Link theme CSS inside </head>
      if (shouldInjectThemeCss) {
        const cssLinkTag = `<link rel="stylesheet" href="${rootRelPrefix}${themeCssPath}">`;
        if (/<\/head>/i.test(html)) {
          html = html.replace(/<\/head>/i, `  ${cssLinkTag}\n</head>`);
        } else {
          html = `${cssLinkTag}\n${html}`;
        }
      }

      // 9. Inject custom HTML / interactive JS before </body>
      const customHtmlSnippet =
        opts.changes.modifyCode && opts.customHtml.trim() ? `\n  <!-- Custom HTML -->\n  ${opts.customHtml.trim()}\n` : '';
      const otherNoteSnippet =
        opts.changes.otherChanges && opts.otherNotes.trim()
          ? `\n  <!-- Custom Update Note -->\n  <meta name="customizer-notes" content="${escapeHtml(opts.otherNotes.trim().slice(0, 200))}">\n`
          : '';
      const jsScriptTag = shouldInjectInteractiveJs
        ? `\n  <script src="${rootRelPrefix}${interactiveJsPath}"></script>`
        : '';

      if (customHtmlSnippet || jsScriptTag) {
        if (/<\/body>/i.test(html)) {
          html = html.replace(/<\/body>/i, `${customHtmlSnippet}${jsScriptTag}\n</body>`);
        } else {
          html = `${html}${customHtmlSnippet}${jsScriptTag}`;
        }
      }
      if (otherNoteSnippet && /<\/head>/i.test(html)) {
        html = html.replace(/<\/head>/i, `  ${otherNoteSnippet}</head>`);
      }

      outZip.file(relPath, html);
      const isChanged = html !== originalHtml;
      if (isChanged) modifiedFiles.push(relPath);
      inspectedFiles.push({
        path: relPath,
        sizeFormatted: formatBytes(Buffer.byteLength(html, 'utf8')),
        type: ext,
        status: isChanged ? 'updated' : 'checked',
      });
    } else if (ext === 'css' && (opts.changes.changeBackground || opts.changes.fullRedesign || opts.finalSettings.replaceOldDesign)) {
      let cssText = rawBuf.toString('utf8');
      const originalCss = cssText;
      if (opts.changes.changeBackground && opts.bgColor && /^#[0-9a-f]{3,8}$/i.test(opts.bgColor.trim())) {
        cssText += `\n\n/* Customizer Override */\nbody { background-color: ${opts.bgColor.trim()} !important; }\n`;
      }
      outZip.file(relPath, cssText);
      const isChanged = cssText !== originalCss;
      if (isChanged) modifiedFiles.push(relPath);
      inspectedFiles.push({
        path: relPath,
        sizeFormatted: formatBytes(Buffer.byteLength(cssText, 'utf8')),
        type: ext,
        status: isChanged ? 'updated' : 'checked',
      });
    } else {
      outZip.file(relPath, rawBuf);
      inspectedFiles.push({
        path: relPath,
        sizeFormatted: formatBytes(rawBuf.length),
        type: ext || 'file',
        status: 'checked',
      });
    }
  }

  // Create new custom page if requested
  if (opts.changes.createNewPage && newPageRelPath) {
    const pageTitle = escapeHtml(opts.newPageTitle.trim() || 'নতুন পেজ');
    const siteBrand = escapeHtml(opts.websiteName.trim() || 'Website');
    const pageBody = escapeHtml(
      opts.newPageContent.trim() ||
        `${siteBrand}-এর নতুন পেজে স্বাগতম। এখান থেকে সহজেই কন্টেন্ট ও নেভিগেশন ব্যবহার করা যাবে।`
    ).replace(/\n/g, '<br>');

    const newPageHtml = `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${pageTitle} - ${siteBrand}</title>
  ${shouldInjectThemeCss ? `<link rel="stylesheet" href="./${themeCssPath}">` : ''}
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: ${palette.background}; color: ${palette.text}; }
    .page-wrap { max-width: 920px; margin: 40px auto; padding: 28px; background: ${palette.surface}; border: 1px solid rgba(148,163,184,0.2); border-radius: 18px; }
    .page-btn { display: inline-block; margin-top: 20px; padding: 10px 20px; border-radius: 10px; background: ${palette.primary}; color: #fff; font-weight: 700; text-decoration: none; }
  </style>
</head>
<body>
  <div class="customizer-brand-bar">
    <div class="customizer-brand-left">${customLogoZipPath ? `<img src="./${customLogoZipPath}" alt="${siteBrand}">` : ''}<span data-customizer-brand>${siteBrand}</span></div>
    <div class="customizer-brand-nav">
      <a href="./index.html">Home</a>
      ${opts.changes.createAdminPanel ? '<a href="./admin.html">Admin Panel</a>' : ''}
    </div>
  </div>
  <main class="page-wrap">
    <h1>${pageTitle}</h1>
    <p style="margin-top:12px; opacity:0.9;">${pageBody}</p>
    <a class="page-btn" href="./index.html">হোম পেজে ফিরে যান</a>
  </main>
  ${shouldInjectInteractiveJs ? `<script src="./${interactiveJsPath}"></script>` : ''}
</body>
</html>`;

    outZip.file(newPageRelPath, newPageHtml);
    createdFiles.push(newPageRelPath);
    inspectedFiles.push({
      path: newPageRelPath,
      sizeFormatted: formatBytes(Buffer.byteLength(newPageHtml, 'utf8')),
      type: 'html',
      status: 'created',
    });
    appliedActions.push(`নতুন পেজ (${newPageRelPath}) তৈরি ও সাইটের সাথে যুক্ত করা হয়েছে`);
  }

  // Create working Admin Panel (admin.html) inside the ZIP if requested
  if (opts.changes.createAdminPanel) {
    const siteBrand = escapeHtml(opts.websiteName.trim() || 'Website Admin');
    const adminUser = escapeHtml(opts.adminUsername.trim() || 'admin');
    const adminPass = escapeHtml(opts.adminPassword.trim() || 'admin123');
    const pagesJson = JSON.stringify([...htmlPagePaths, ...(newPageRelPath ? [newPageRelPath] : [])]);

    const adminHtml = `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Admin Panel - ${siteBrand}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, sans-serif; background: #090d16; color: #e2e8f0; min-height: 100vh; }
    .wrap { max-width: 980px; margin: 0 auto; padding: 24px 16px; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 16px; padding: 24px; margin-bottom: 20px; }
    h1, h2 { color: #f8fafc; margin-bottom: 8px; }
    label { display: block; font-size: 12px; color: #94a3b8; margin: 12px 0 6px; font-weight: 600; }
    input { width: 100%; padding: 10px 14px; border-radius: 10px; border: 1px solid #334155; background: #090d16; color: #f8fafc; font-size: 14px; }
    button { margin-top: 14px; padding: 10px 18px; border-radius: 10px; border: none; background: ${palette.primary}; color: #fff; font-weight: 700; cursor: pointer; font-size: 14px; }
    button.secondary { background: #1e293b; color: #cbd5e1; margin-left: 8px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-top: 16px; }
    .stat { background: #0b1220; border: 1px solid #1e293b; border-radius: 12px; padding: 14px; }
    .hidden { display: none; }
    .msg { margin-top: 12px; padding: 10px 14px; border-radius: 10px; font-size: 13px; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.35); color: #6ee7b7; }
    .err { background: rgba(244, 63, 94, 0.15); border-color: rgba(244, 63, 94, 0.35); color: #fda4af; }
    a.link-btn { display: inline-block; margin-top: 8px; color: #38bdf8; text-decoration: none; font-size: 13px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div id="loginBox" class="card">
      <h1>অ্যাডমিন প্যানেল লগইন</h1>
      <p style="font-size:13px;color:#94a3b8;">${siteBrand}-এর অ্যাডমিন সেটিংস ও পেজ নিয়ন্ত্রণ করুন</p>
      <label for="u">ইউজারনেম</label>
      <input id="u" type="text" value="${adminUser}">
      <label for="p">পাসওয়ার্ড</label>
      <input id="p" type="password" placeholder="পাসওয়ার্ড লিখুন">
      <button type="button" id="loginBtn">লগইন করুন</button>
      <a class="link-btn" href="./index.html" style="display:block;margin-top:14px;">হোম পেজে ফিরে যান</a>
      <div id="loginErr" class="msg err hidden"></div>
    </div>

    <div id="dashBox" class="hidden">
      <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h1 id="dashTitle">${siteBrand} — Admin Panel</h1>
          <p style="font-size:13px;color:#94a3b8;">ওয়েবসাইটের নাম, থিম রঙ এবং পেজসমূহ পরিচালনা করুন</p>
        </div>
        <div>
          <a class="link-btn" href="./index.html" style="margin-right:12px;">লাইভ সাইট দেখুন</a>
          <button type="button" id="logoutBtn" class="secondary">লগআউট</button>
        </div>
      </div>

      <div class="grid">
        <div class="stat"><div style="font-size:12px;color:#94a3b8;">মোট HTML পেজ</div><div id="pageCount" style="font-size:24px;font-weight:800;margin-top:4px;">0</div></div>
        <div class="stat"><div style="font-size:12px;color:#94a3b8;">বর্তমান থিম রঙ</div><div id="themeVal" style="font-size:18px;font-weight:700;margin-top:4px;">${palette.primary}</div></div>
      </div>

      <div class="card" style="margin-top:20px;">
        <h2>সাইট কাস্টমাইজেশন সেটিংস</h2>
        <label for="siteNameInp">ওয়েবসাইটের নাম</label>
        <input id="siteNameInp" type="text" value="${siteBrand}">
        <label for="accentInp">প্রাইমারি রঙ (Hex)</label>
        <input id="accentInp" type="color" value="${palette.primary}" style="height:44px;padding:4px;">
        <label for="bgInp">ব্যাকগ্রাউন্ড রঙ (Hex)</label>
        <input id="bgInp" type="color" value="${palette.background}" style="height:44px;padding:4px;">
        <button type="button" id="saveSettingsBtn">সেটিংস সেভ করুন</button>
        <div id="saveMsg" class="msg hidden"></div>
      </div>

      <div class="card">
        <h2>সাইটের পেজ তালিকা</h2>
        <div id="pagesList" style="margin-top:10px;display:flex;flex-wrap:wrap;gap:10px;"></div>
      </div>
    </div>
  </div>

  <script>
    (function(){
      var expectedUser = ${JSON.stringify(opts.adminUsername.trim() || 'admin')};
      var expectedPass = ${JSON.stringify(opts.adminPassword.trim() || 'admin123')};
      var pages = ${pagesJson};
      var loginBox = document.getElementById('loginBox');
      var dashBox = document.getElementById('dashBox');

      function showDash() {
        loginBox.classList.add('hidden');
        dashBox.classList.remove('hidden');
        document.getElementById('pageCount').textContent = String(pages.length);
        var listEl = document.getElementById('pagesList');
        listEl.innerHTML = '';
        pages.forEach(function(p) {
          var a = document.createElement('a');
          a.href = './' + p;
          a.textContent = p;
          a.className = 'link-btn';
          a.style.padding = '8px 12px';
          a.style.background = '#090d16';
          a.style.border = '1px solid #334155';
          a.style.borderRadius = '8px';
          listEl.appendChild(a);
        });
      }

      if (sessionStorage.getItem('zip_admin_auth') === '1') showDash();

      document.getElementById('loginBtn').addEventListener('click', function() {
        var u = document.getElementById('u').value.trim();
        var p = document.getElementById('p').value;
        var err = document.getElementById('loginErr');
        if (u === expectedUser && p === expectedPass) {
          sessionStorage.setItem('zip_admin_auth', '1');
          err.classList.add('hidden');
          showDash();
        } else {
          err.textContent = 'ভুল ইউজারনেম বা পাসওয়ার্ড!';
          err.classList.remove('hidden');
        }
      });

      document.getElementById('logoutBtn').addEventListener('click', function() {
        sessionStorage.removeItem('zip_admin_auth');
        dashBox.classList.add('hidden');
        loginBox.classList.remove('hidden');
      });

      document.getElementById('saveSettingsBtn').addEventListener('click', function() {
        var data = {
          siteName: document.getElementById('siteNameInp').value.trim(),
          accentColor: document.getElementById('accentInp').value,
          bgColor: document.getElementById('bgInp').value
        };
        localStorage.setItem('customizer_site_settings', JSON.stringify(data));
        document.getElementById('dashTitle').textContent = (data.siteName || 'Website') + ' — Admin Panel';
        document.getElementById('themeVal').textContent = data.accentColor;
        var msg = document.getElementById('saveMsg');
        msg.textContent = 'সেটিংস সেভ হয়েছে! হোম পেজ রিফ্রেশ করলেই নতুন নাম ও রঙ দেখা যাবে।';
        msg.classList.remove('hidden');
      });
    })();
  </script>
</body>
</html>`;

    outZip.file('admin.html', adminHtml);
    createdFiles.push('admin.html');
    inspectedFiles.push({
      path: 'admin.html',
      sizeFormatted: formatBytes(Buffer.byteLength(adminHtml, 'utf8')),
      type: 'html',
      status: 'created',
    });
    appliedActions.push(`নতুন Admin Panel (admin.html) তৈরি করা হয়েছে (Username: ${opts.adminUsername.trim() || 'admin'})`);
  }

  // Record readable summary of applied options
  if (opts.websiteName.trim()) {
    appliedActions.push(`ওয়েবসাইটের নাম "${opts.websiteName.trim()}"-এ আপডেট করা হয়েছে`);
  }
  if (opts.websiteUrl.trim()) {
    appliedActions.push(`Website URL (${opts.websiteUrl.trim()}) মেটা ও লিংকে যুক্ত করা হয়েছে`);
  }
  if (opts.changes.fullRedesign || opts.finalSettings.replaceOldDesign) {
    appliedActions.push(`নতুন ডিজাইন ও কালার থিম (${palette.source}) সব HTML পেজে প্রয়োগ করা হয়েছে`);
  }
  if (opts.changes.changeBackground && !customBgZipPath) {
    appliedActions.push(`ব্যাকগ্রাউন্ড রঙ (${palette.background}) আপডেট করা হয়েছে`);
  }
  if (opts.changes.fixButtonsAndLinks || opts.finalSettings.makeButtonsWorking) {
    appliedActions.push(`বাটন ও লিংক যাচাই করে ${fixedButtonsCount}টি বাটন ও ${fixedLinksCount}টি লিংক কার্যকর করা হয়েছে`);
  }
  if (opts.finalSettings.makeResponsive) {
    appliedActions.push('মোবাইল, ট্যাবলেট ও ডেস্কটপের জন্য Responsive লেআউট ও Viewport যুক্ত করা হয়েছে');
  }
  if (opts.changes.modifyCode && (opts.customHtml.trim() || opts.customCss.trim() || opts.customJs.trim())) {
    appliedActions.push('আপনার দেওয়া কাস্টম HTML, CSS ও JavaScript কোড যুক্ত করা হয়েছে');
  }

  const finalZipBuffer = await outZip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const baseSlug = (opts.websiteName || path.parse(originalZipName || 'website').name || 'website')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'updated_website';

  const id = `cust_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
  const zipFileName = `${baseSlug}_updated.zip`;

  const report: CustomizeResultReport = {
    id,
    zipFileName,
    zipSizeBytes: finalZipBuffer.length,
    zipSizeFormatted: formatBytes(finalZipBuffer.length),
    websiteName: opts.websiteName.trim() || 'Updated Website',
    websiteUrl: opts.websiteUrl.trim(),
    totalFilesInOriginalZip: allEntries.length,
    totalFilesInUpdatedZip: inspectedFiles.length,
    htmlFilesCount,
    cssFilesCount,
    jsFilesCount,
    imageFilesCount,
    fixedButtonsCount,
    fixedLinksCount,
    appliedPalette: palette,
    createdFiles,
    modifiedFiles,
    inspectedFiles,
    appliedActions,
  };

  const stored: StoredCustomizedZip = {
    id,
    zipBuffer: finalZipBuffer,
    zipFileName,
    report,
    createdAt: Date.now(),
  };

  customizedZipsMap.set(id, stored);
  return stored;
}
