import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import { firebaseService, type DbHostedSite } from './firebaseService.ts';
import { botService } from './botService.ts';

export type HostedWebsite = DbHostedSite;

const HOSTED_ROOT_DIR = path.resolve(process.cwd(), 'hosted_sites');
const METADATA_FILE = path.join(HOSTED_ROOT_DIR, 'metadata.json');

const RESERVED_SLUGS = new Set([
  'api',
  'assets',
  'site',
  'go',
  's',
  'src',
  'public',
  'admin',
  'studio',
  'bot',
  'simulator',
  'guide',
  'health',
  'dist',
  'node_modules',
  'templates',
  'builds',
  'temp',
  'hosted_sites',
  'apk-converter-bot.zip',
  'favicon.ico',
  'robots.txt',
  'manifest.json',
  'index.html',
  'firebase-applet-config.json',
]);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

export function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

class HostingService {
  private sites = new Map<string, HostedWebsite>();
  private cfAccountId: string = process.env.CF_ACCOUNT_ID || '';
  private cfApiToken: string = process.env.CF_API_TOKEN || '';
  private cfWorkerUrl: string = process.env.CF_WORKER_URL || '';
  private cfWorkerName: string = process.env.CF_WORKER_NAME || 'apk-studio-link-router';
  private publicBaseOrigin: string =
    process.env.APP_URL && !process.env.APP_URL.includes('localhost')
      ? process.env.APP_URL.replace(/\/+$/, '')
      : 'https://ais-dev-liuxy2ua63ybyq6432bttv-263933732722.asia-southeast1.run.app';

  constructor() {
    this.ensureDir(HOSTED_ROOT_DIR);
    this.loadMetadata();
  }

  public setPublicBaseOrigin(origin: string) {
    const clean = (origin || '').trim().replace(/\/+$/, '');
    if (
      clean &&
      clean.startsWith('http') &&
      !clean.includes('localhost') &&
      !clean.includes('127.0.0.1') &&
      !clean.includes('0.0.0.0')
    ) {
      this.publicBaseOrigin = clean;
    }
  }

  public getPublicBaseOrigin(): string {
    return this.publicBaseOrigin;
  }

  private ensureDir(dir: string) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private hasLocalSiteFiles(siteId: string): boolean {
    return fs.existsSync(path.join(this.getSiteRootDir(siteId), 'index.html'));
  }

  private loadMetadata() {
    let changed = false;
    try {
      if (fs.existsSync(METADATA_FILE)) {
        const raw = fs.readFileSync(METADATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as HostedWebsite[];
        if (Array.isArray(parsed)) {
          for (const site of parsed) {
            if (site && site.id && (this.hasLocalSiteFiles(site.id) || site.cloudflareUrl)) {
              this.sites.set(site.id, site);
            } else {
              changed = true;
            }
          }
        }
      }
    } catch (err: any) {
      console.warn('⚠️ Hosted sites metadata load warning:', err.message);
    }

    // Reconcile per-site directories (auto-recover any uploaded site on disk not in metadata.json)
    try {
      if (fs.existsSync(HOSTED_ROOT_DIR)) {
        for (const entry of fs.readdirSync(HOSTED_ROOT_DIR)) {
          if (!entry.startsWith('site_')) continue;
          if (this.sites.has(entry)) continue;
          const siteDir = path.join(HOSTED_ROOT_DIR, entry);
          const stat = fs.statSync(siteDir);
          if (!stat.isDirectory()) continue;
          const perSiteMeta = path.join(siteDir, 'site.json');
          if (fs.existsSync(perSiteMeta)) {
            try {
              const s = JSON.parse(fs.readFileSync(perSiteMeta, 'utf8')) as HostedWebsite;
              if (s && s.id && (this.hasLocalSiteFiles(s.id) || s.cloudflareUrl)) {
                this.sites.set(s.id, s);
                changed = true;
                continue;
              }
            } catch {}
          }
          // Reconstruct minimal metadata if site/index.html exists without site.json
          const indexFile = path.join(siteDir, 'site', 'index.html');
          if (fs.existsSync(indexFile)) {
            const htmlSample = fs.readFileSync(indexFile, 'utf8').slice(0, 4096);
            const titleMatch = htmlSample.match(/<title[^>]*>([^<]+)<\/title>/i);
            const parsedName = titleMatch?.[1]?.trim() || 'Hosted Website';
            const files = this.collectFilesRecursively(path.join(siteDir, 'site'));
            const totalSizeBytes = files.reduce((sum, f) => sum + f.size, 0);
            const slug = this.generateUniqueSlug(parsedName);
            const shortCode = this.generateUniqueShortCode();
            const now = stat.mtime.toISOString();
            const recovered: HostedWebsite = {
              id: entry,
              name: parsedName,
              originalFileName: 'index.html',
              slug,
              shortCode,
              liveUrl: `/site/${slug}/`,
              customUrl: `/${slug}`,
              shortUrl: `/go/${shortCode}`,
              hostingProvider: 'server',
              status: 'live',
              fileCount: files.length,
              totalSizeBytes,
              files: files.map((f) => f.relPath).slice(0, 100),
              visits: 0,
              createdAt: now,
              updatedAt: now,
            };
            this.sites.set(entry, recovered);
            try {
              fs.writeFileSync(perSiteMeta, JSON.stringify(recovered, null, 2), 'utf8');
            } catch {}
            changed = true;
          }
        }
      }
    } catch (err: any) {
      console.warn('⚠️ Hosted sites directory reconcile warning:', err.message);
    }

    if (changed) {
      this.saveMetadataToDisk();
    }

    // Also hydrate from Firestore asynchronously only if local files or Cloudflare live URL exist
    firebaseService
      .getAllHostedSites()
      .then((cloudSites) => {
        let added = false;
        for (const site of cloudSites) {
          if (
            site &&
            site.id &&
            !this.sites.has(site.id) &&
            (this.hasLocalSiteFiles(site.id) || site.cloudflareUrl)
          ) {
            this.sites.set(site.id, site);
            added = true;
          }
        }
        if (added) this.saveMetadataToDisk();
      })
      .catch(() => {});
  }

  private saveMetadataToDisk() {
    try {
      this.ensureDir(HOSTED_ROOT_DIR);
      const list = Array.from(this.sites.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      fs.writeFileSync(METADATA_FILE, JSON.stringify(list, null, 2), 'utf8');
    } catch (err: any) {
      console.error('Failed saving hosted metadata:', err.message);
    }
  }

  private persistSite(site: HostedWebsite) {
    this.sites.set(site.id, site);
    this.saveMetadataToDisk();
    try {
      const siteDir = path.join(HOSTED_ROOT_DIR, site.id);
      this.ensureDir(siteDir);
      fs.writeFileSync(path.join(siteDir, 'site.json'), JSON.stringify(site, null, 2), 'utf8');
    } catch {}
    firebaseService.saveHostedSite(site).catch(() => {});
  }

  public extractSlugInput(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    // If user pasted a full URL or path like "https://gfpages.dev/sakib", "https://sakib.com", or "/go/vip"
    if (trimmed.includes('://') || trimmed.includes('/')) {
      try {
        const parsed = trimmed.includes('://')
          ? new URL(trimmed)
          : new URL(`https://x.local/${trimmed.replace(/^\/+/, '')}`);
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length > 0) {
          return parts[parts.length - 1];
        }
        if (trimmed.includes('://') && parsed.hostname) {
          return parsed.hostname.replace(/^www\./i, '');
        }
        return '';
      } catch {
        const parts = trimmed.split('/').filter(Boolean);
        return parts[parts.length - 1] || '';
      }
    }
    return trimmed;
  }

  private normalizeSlugChars(raw: string, maxLen = 80): string {
    const extracted = this.extractSlugInput(raw);
    return extracted
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/\.{2,}/g, '.')
      .replace(/-{2,}/g, '-')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, maxLen);
  }

  public sanitizeSlug(input: string, fallbackPrefix = 'site'): string {
    const cleaned = this.normalizeSlugChars(input, 80);

    if (!cleaned || cleaned.includes('..') || RESERVED_SLUGS.has(cleaned)) {
      return `${fallbackPrefix}-${crypto.randomBytes(3).toString('hex')}`;
    }
    return cleaned;
  }

  public generateUniqueSlug(preferred?: string): string {
    const base = this.sanitizeSlug(preferred || '', 'site');
    let candidate = base;
    let counter = 1;
    while (this.isSlugOrShortTaken(candidate)) {
      candidate = `${base}-${counter}`;
      counter++;
    }
    return candidate;
  }

  public generateUniqueShortCode(preferred?: string): string {
    if (preferred && preferred.trim()) {
      const cleaned = this.sanitizeSlug(preferred, 'go');
      if (!this.isSlugOrShortTaken(cleaned)) {
        return cleaned;
      }
    }
    // Try memorable short codes first if preferred isn't taken
    let candidate = `go-${crypto.randomBytes(2).toString('hex')}`;
    while (this.isSlugOrShortTaken(candidate)) {
      candidate = `s-${crypto.randomBytes(3).toString('hex')}`;
    }
    return candidate;
  }

  public isSlugOrShortTaken(value: string, excludeSiteId?: string): boolean {
    const norm = value.toLowerCase().trim();
    if (!norm || RESERVED_SLUGS.has(norm)) return true;
    for (const site of this.sites.values()) {
      if (excludeSiteId && site.id === excludeSiteId) continue;
      if (site.slug.toLowerCase() === norm || site.shortCode.toLowerCase() === norm) {
        return true;
      }
    }
    return false;
  }

  public buildUrlsForSite(site: HostedWebsite, baseOrigin: string): HostedWebsite {
    const cleanOrigin = baseOrigin.replace(/\/+$/, '');
    const serverSiteUrl = `${cleanOrigin}/site/${site.slug}/`;
    const serverCustomUrl = `${cleanOrigin}/${site.slug}`;
    const serverShortUrl = `${cleanOrigin}/go/${site.shortCode}`;

    const workerBase = this.cfWorkerUrl ? this.cfWorkerUrl.replace(/\/+$/, '') : '';
    const liveUrl = site.cloudflareUrl || serverSiteUrl;
    const customUrl = workerBase ? `${workerBase}/${site.slug}` : serverCustomUrl;
    const shortUrl = workerBase ? `${workerBase}/${site.shortCode}` : serverShortUrl;

    return {
      ...site,
      liveUrl,
      customUrl,
      shortUrl,
    };
  }

  public getAllSites(baseOrigin: string): HostedWebsite[] {
    return Array.from(this.sites.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((s) => this.buildUrlsForSite(s, baseOrigin));
  }

  public getSiteById(id: string): HostedWebsite | undefined {
    return this.sites.get(id);
  }

  public getSiteBySlug(slug: string): HostedWebsite | undefined {
    const norm = slug.toLowerCase().trim();
    for (const site of this.sites.values()) {
      if (site.slug.toLowerCase() === norm) {
        return site;
      }
    }
    return undefined;
  }

  public getSiteByShortCode(code: string): HostedWebsite | undefined {
    const norm = code.toLowerCase().trim();
    for (const site of this.sites.values()) {
      if (site.shortCode.toLowerCase() === norm) {
        return site;
      }
    }
    return undefined;
  }

  public incrementVisit(siteId: string) {
    const site = this.sites.get(siteId);
    if (!site) return;
    site.visits = (site.visits || 0) + 1;
    this.sites.set(siteId, site);
    this.saveMetadataToDisk();
  }

  private getSiteRootDir(siteId: string): string {
    return path.join(HOSTED_ROOT_DIR, siteId, 'site');
  }

  private getSiteArchivePath(siteId: string): string {
    return path.join(HOSTED_ROOT_DIR, siteId, 'archive.zip');
  }

  public resolveSiteAsset(siteId: string, requestedSubPath: string): string | null {
    const siteRoot = this.getSiteRootDir(siteId);
    if (!fs.existsSync(siteRoot)) return null;

    let cleanSub = decodeURIComponent(requestedSubPath || '').replace(/^\/+/, '');
    if (!cleanSub || cleanSub === '/') {
      cleanSub = 'index.html';
    }

    const resolved = path.resolve(siteRoot, cleanSub);
    // Strict path traversal check
    if (resolved !== siteRoot && !resolved.startsWith(siteRoot + path.sep)) {
      return null;
    }

    if (fs.existsSync(resolved)) {
      const stat = fs.statSync(resolved);
      if (stat.isFile()) return resolved;
      if (stat.isDirectory()) {
        const indexInDir = path.join(resolved, 'index.html');
        if (fs.existsSync(indexInDir) && fs.statSync(indexInDir).isFile()) {
          return indexInDir;
        }
      }
    }

    // Try appending .html for clean URLs inside uploaded sites
    if (!path.extname(resolved)) {
      const htmlCandidate = `${resolved}.html`;
      if (fs.existsSync(htmlCandidate) && fs.statSync(htmlCandidate).isFile()) {
        return htmlCandidate;
      }
    }

    return null;
  }

  private collectFilesRecursively(dir: string, baseDir = dir): Array<{ relPath: string; fullPath: string; size: number }> {
    const results: Array<{ relPath: string; fullPath: string; size: number }> = [];
    if (!fs.existsSync(dir)) return results;

    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        results.push(...this.collectFilesRecursively(full, baseDir));
      } else if (stat.isFile()) {
        const relPath = path.relative(baseDir, full).replace(/\\/g, '/');
        results.push({ relPath, fullPath: full, size: stat.size });
      }
    }
    return results;
  }

  public async uploadAndHostWebsite(params: {
    fileBuffer: Buffer;
    originalFileName: string;
    name?: string;
    customSlug?: string;
    shortCode?: string;
    deployToCloudflare?: boolean;
    baseOrigin: string;
  }): Promise<HostedWebsite> {
    const { fileBuffer, originalFileName, name, customSlug, shortCode, deployToCloudflare, baseOrigin } = params;
    const ext = path.extname(originalFileName).toLowerCase();
    const isHtml = ext === '.html' || ext === '.htm';
    const isZip = ext === '.zip';

    if (!isHtml && !isZip) {
      throw new Error('অসমর্থিত ফাইল ফরম্যাট! শুধুমাত্র index.html অথবা ওয়েবসাইট .zip ফাইল আপলোড করুন।');
    }

    const siteId = `site_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const siteBaseDir = path.join(HOSTED_ROOT_DIR, siteId);
    const siteRoot = path.join(siteBaseDir, 'site');
    const archivePath = path.join(siteBaseDir, 'archive.zip');
    this.ensureDir(siteRoot);

    try {
      if (isHtml) {
        fs.writeFileSync(path.join(siteRoot, 'index.html'), fileBuffer);
        const zip = new AdmZip();
        zip.addFile('index.html', fileBuffer);
        zip.writeZip(archivePath);
      } else {
        // Save original ZIP for later download
        fs.writeFileSync(archivePath, fileBuffer);
        const zip = new AdmZip(fileBuffer);
        const entries = zip.getEntries();

        // Filter out system junk and validate Zip Slip safety
        const validFiles: Array<{ relPath: string; data: Buffer }> = [];
        for (const entry of entries) {
          if (entry.isDirectory) continue;
          const entryName = entry.entryName.replace(/\\/g, '/');
          if (
            entryName.startsWith('__MACOSX/') ||
            entryName.includes('/__MACOSX/') ||
            entryName.endsWith('.DS_Store') ||
            entryName.startsWith('/') ||
            entryName.includes('..')
          ) {
            continue;
          }
          validFiles.push({ relPath: entryName, data: entry.getData() });
        }

        if (validFiles.length === 0) {
          throw new Error('আপলোড করা ZIP ফাইলটি খালি অথবা কোনো বৈধ ওয়েবসাইট ফাইল নেই।');
        }

        // Check if files are wrapped inside a single root folder (e.g., my-site/index.html)
        const hasRootIndex = validFiles.some((f) => f.relPath.toLowerCase() === 'index.html');
        let commonPrefix = '';
        if (!hasRootIndex) {
          const firstSegments = validFiles.map((f) => f.relPath.split('/')[0]);
          const allHaveSlash = validFiles.every((f) => f.relPath.includes('/'));
          const uniqueFirst = new Set(firstSegments);
          if (allHaveSlash && uniqueFirst.size === 1) {
            commonPrefix = `${firstSegments[0]}/`;
          }
        }

        for (const f of validFiles) {
          const stripped = commonPrefix && f.relPath.startsWith(commonPrefix)
            ? f.relPath.slice(commonPrefix.length)
            : f.relPath;

          if (!stripped || stripped.includes('..')) continue;
          const targetPath = path.resolve(siteRoot, stripped);
          if (!targetPath.startsWith(siteRoot + path.sep)) continue;
          this.ensureDir(path.dirname(targetPath));
          fs.writeFileSync(targetPath, f.data);
        }

        // Ensure index.html exists at root of siteRoot
        const rootIndexPath = path.join(siteRoot, 'index.html');
        if (!fs.existsSync(rootIndexPath)) {
          const allExtracted = this.collectFilesRecursively(siteRoot);
          const nestedIndex = allExtracted
            .filter((f) => path.basename(f.relPath).toLowerCase() === 'index.html')
            .sort((a, b) => a.relPath.length - b.relPath.length)[0];

          if (nestedIndex) {
            // Copy nested index's folder or index.html to root
            const nestedDir = path.dirname(nestedIndex.fullPath);
            for (const subEntry of this.collectFilesRecursively(nestedDir)) {
              const dest = path.join(siteRoot, subEntry.relPath);
              this.ensureDir(path.dirname(dest));
              fs.copyFileSync(subEntry.fullPath, dest);
            }
          } else {
            const anyHtml = allExtracted
              .filter((f) => f.relPath.toLowerCase().endsWith('.html') || f.relPath.toLowerCase().endsWith('.htm'))
              .sort((a, b) => a.relPath.length - b.relPath.length)[0];
            if (anyHtml) {
              fs.copyFileSync(anyHtml.fullPath, rootIndexPath);
            } else {
              throw new Error('ZIP ফাইলের ভেতরে কোনো index.html বা .html ফাইল পাওয়া যায়নি!');
            }
          }
        }
      }

      const collected = this.collectFilesRecursively(siteRoot);
      const totalSizeBytes = collected.reduce((sum, f) => sum + f.size, 0);
      const fileList = collected.map((f) => f.relPath).slice(0, 100);

      const defaultName = name?.trim() || path.parse(originalFileName).name || 'My Website';
      const slug = this.generateUniqueSlug(customSlug?.trim() || defaultName);
      const finalShortCode = this.generateUniqueShortCode(shortCode?.trim());

      const now = new Date().toISOString();
      let site: HostedWebsite = {
        id: siteId,
        name: defaultName,
        originalFileName,
        slug,
        shortCode: finalShortCode,
        liveUrl: `${baseOrigin.replace(/\/+$/, '')}/site/${slug}/`,
        customUrl: `${baseOrigin.replace(/\/+$/, '')}/${slug}`,
        shortUrl: `${baseOrigin.replace(/\/+$/, '')}/go/${finalShortCode}`,
        hostingProvider: 'server',
        status: 'live',
        fileCount: collected.length,
        totalSizeBytes,
        files: fileList,
        visits: 0,
        createdAt: now,
        updatedAt: now,
      };

      site = this.buildUrlsForSite(site, baseOrigin);
      await this.persistSite(site);

      // Deploy to Cloudflare Pages if configured and requested
      if (deployToCloudflare !== false && this.isCloudflareConfigured()) {
        try {
          site = await this.deploySiteToCloudflare(site.id, baseOrigin);
        } catch (cfErr: any) {
          // Keep server live hosting active, attach Cloudflare diagnostic message cleanly
          site.errorMessage = `Cloudflare Pages সতর্কতা: ${cfErr.message} (সার্ভার লাইভ হোস্টিং সচল আছে)`;
          await this.persistSite(site);
        }
      }

      botService.addLog(
        'success',
        `নতুন ওয়েবসাইট লাইভ হয়েছে: ${site.name} (${site.liveUrl})`
      );

      return this.buildUrlsForSite(site, baseOrigin);
    } catch (err: any) {
      // Cleanup partial folder on error
      try {
        if (fs.existsSync(siteBaseDir)) {
          fs.rmSync(siteBaseDir, { recursive: true, force: true });
        }
      } catch {}
      throw err;
    }
  }

  public async updateWebsiteLinks(
    siteId: string,
    updates: { name?: string; slug?: string; shortCode?: string },
    baseOrigin: string
  ): Promise<HostedWebsite> {
    const existing = this.sites.get(siteId);
    if (!existing) {
      throw new Error('ওয়েবসাইটটি পাওয়া যায়নি।');
    }

    let nextName = existing.name;
    let nextSlug = existing.slug;
    let nextShortCode = existing.shortCode;

    if (updates.name !== undefined) {
      const trimmedName = updates.name.trim();
      if (!trimmedName) throw new Error('ওয়েবসাইটের নাম খালি রাখা যাবে না।');
      nextName = trimmedName;
    }

    if (updates.slug !== undefined) {
      const cleanedSlug = this.normalizeSlugChars(updates.slug, 80);

      if (!cleanedSlug || cleanedSlug.length < 2 || cleanedSlug.includes('..')) {
        throw new Error('কাস্টম লিংক নাম অন্তত ২ অক্ষরের হতে হবে (ইংরেজি অক্ষর, সংখ্যা, ডট . বা হাইফেন -)।');
      }
      if (RESERVED_SLUGS.has(cleanedSlug)) {
        throw new Error(`"${cleanedSlug}" সিস্টেম রিজার্ভড নাম! অনুগ্রহ করে অন্য একটি নাম দিন।`);
      }
      if (this.isSlugOrShortTaken(cleanedSlug, siteId)) {
        const owner = Array.from(this.sites.values()).find(
          (s) => s.id !== siteId && (s.slug.toLowerCase() === cleanedSlug || s.shortCode.toLowerCase() === cleanedSlug)
        );
        throw new Error(
          owner
            ? `"${cleanedSlug}" লিংকটি ইতিমধ্যে "${owner.name}" ওয়েবসাইটে ব্যবহৃত হচ্ছে। অন্য নাম দিন অথবা আগেরটি ডিলিট করুন।`
            : `"${cleanedSlug}" লিংকটি ইতিমধ্যে অন্য একটি ওয়েবসাইটে ব্যবহৃত হচ্ছে।`
        );
      }
      nextSlug = cleanedSlug;
    }

    if (updates.shortCode !== undefined) {
      const cleanedShort = this.normalizeSlugChars(updates.shortCode, 48);

      if (!cleanedShort || cleanedShort.length < 2 || cleanedShort.includes('..')) {
        throw new Error('শর্ট লিংক কোড অন্তত ২ অক্ষরের হতে হবে।');
      }
      if (RESERVED_SLUGS.has(cleanedShort)) {
        throw new Error(`"${cleanedShort}" সিস্টেম রিজার্ভড! অন্য একটি শর্ট কোড ব্যবহার করুন।`);
      }
      if (this.isSlugOrShortTaken(cleanedShort, siteId)) {
        const owner = Array.from(this.sites.values()).find(
          (s) => s.id !== siteId && (s.slug.toLowerCase() === cleanedShort || s.shortCode.toLowerCase() === cleanedShort)
        );
        throw new Error(
          owner
            ? `"${cleanedShort}" শর্ট লিংকটি ইতিমধ্যে "${owner.name}" ওয়েবসাইটে ব্যবহৃত হচ্ছে।`
            : `"${cleanedShort}" শর্ট লিংকটি ইতিমধ্যে ব্যবহৃত হচ্ছে।`
        );
      }
      nextShortCode = cleanedShort;
    }

    const updated: HostedWebsite = this.buildUrlsForSite(
      {
        ...existing,
        name: nextName,
        slug: nextSlug,
        shortCode: nextShortCode,
        updatedAt: new Date().toISOString(),
      },
      baseOrigin
    );

    await this.persistSite(updated);
    botService.addLog('info', `অ্যাডমিন ওয়েবসাইট লিংক আপডেট করেছেন: ${updated.name} (/${updated.slug})`);
    return updated;
  }

  public async deleteWebsite(siteId: string): Promise<boolean> {
    const existing = this.sites.get(siteId);
    if (!existing) {
      throw new Error('ওয়েবসাইটটি খুঁজে পাওয়া যায়নি।');
    }

    const siteBaseDir = path.join(HOSTED_ROOT_DIR, siteId);
    if (fs.existsSync(siteBaseDir)) {
      fs.rmSync(siteBaseDir, { recursive: true, force: true });
    }

    this.sites.delete(siteId);
    this.saveMetadataToDisk();
    firebaseService.deleteHostedSite(siteId).catch(() => {});
    botService.addLog('info', `অ্যাডমিন হোস্টেড ওয়েবসাইট ডিলিট করেছেন: ${existing.name}`);
    return true;
  }

  public getDownloadZipBuffer(siteId: string): { buffer: Buffer; fileName: string } {
    const site = this.sites.get(siteId);
    if (!site) {
      throw new Error('ওয়েবসাইট পাওয়া যায়নি।');
    }

    const archivePath = this.getSiteArchivePath(siteId);
    if (fs.existsSync(archivePath)) {
      return {
        buffer: fs.readFileSync(archivePath),
        fileName: `${site.slug || 'website'}-files.zip`,
      };
    }

    const siteRoot = this.getSiteRootDir(siteId);
    if (!fs.existsSync(siteRoot)) {
      throw new Error('ওয়েবসাইটের ফাইল পাওয়া যায়নি।');
    }

    const zip = new AdmZip();
    zip.addLocalFolder(siteRoot);
    const buffer = zip.toBuffer();
    return {
      buffer,
      fileName: `${site.slug || 'website'}-files.zip`,
    };
  }

  // ================= CLOUDFLARE BACKEND INTEGRATION =================

  public isCloudflareConfigured(): boolean {
    return Boolean(this.cfAccountId && this.cfApiToken);
  }

  private maskSecret(val: string): string {
    if (!val) return '';
    if (val.length <= 8) return '••••••';
    return `${val.slice(0, 4)}••••••${val.slice(-4)}`;
  }

  public getCloudflareStatus() {
    return {
      configured: this.isCloudflareConfigured(),
      accountIdMasked: this.maskSecret(this.cfAccountId),
      tokenMasked: this.maskSecret(this.cfApiToken),
      workerUrl: this.cfWorkerUrl,
      workerName: this.cfWorkerName,
    };
  }

  private updateEnvVariables(vars: Record<string, string>) {
    const envPath = path.resolve(process.cwd(), '.env');
    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';

    for (const [key, value] of Object.entries(vars)) {
      const safeLine = `${key}="${value}"`;
      const regex = new RegExp(`^${key}=.*$`, 'm');
      if (regex.test(content)) {
        content = content.replace(regex, safeLine);
      } else {
        content = content.trim() ? `${content.trim()}\n${safeLine}\n` : `${safeLine}\n`;
      }
      process.env[key] = value;
    }
    fs.writeFileSync(envPath, content, 'utf8');
  }

  public async saveAndVerifyCloudflareConfig(params: {
    accountId: string;
    apiToken?: string;
    workerUrl?: string;
    workerName?: string;
  }) {
    const accountId = params.accountId.trim();
    const apiToken = params.apiToken?.trim() || this.cfApiToken;
    const workerUrl = params.workerUrl?.trim() ?? this.cfWorkerUrl;
    const workerName = (params.workerName?.trim() || this.cfWorkerName || 'apk-studio-link-router')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-');

    if (!accountId || !apiToken) {
      throw new Error('Cloudflare Account ID এবং API Token উভয়ই প্রদান করুন।');
    }

    // Verify credentials against real Cloudflare API
    const verifyRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects`,
      {
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const verifyJson = (await verifyRes.json()) as any;
    if (!verifyRes.ok || !verifyJson.success) {
      const errMsg = verifyJson?.errors?.[0]?.message || 'Cloudflare API যাচাইকরণ ব্যর্থ হয়েছে। টোকেন ও Account ID পরীক্ষা করুন।';
      throw new Error(errMsg);
    }

    this.cfAccountId = accountId;
    this.cfApiToken = apiToken;
    this.cfWorkerUrl = workerUrl;
    this.cfWorkerName = workerName;

    this.updateEnvVariables({
      CF_ACCOUNT_ID: accountId,
      CF_API_TOKEN: apiToken,
      CF_WORKER_URL: workerUrl,
      CF_WORKER_NAME: workerName,
    });

    botService.addLog('success', `Cloudflare Pages ও Workers ব্যাকএন্ড সংযুক্ত হয়েছে (${verifyJson.result?.length || 0} প্রজেক্ট)।`);

    return {
      ...this.getCloudflareStatus(),
      existingProjectsCount: Array.isArray(verifyJson.result) ? verifyJson.result.length : 0,
    };
  }

  public async deploySiteToCloudflare(siteId: string, baseOrigin: string): Promise<HostedWebsite> {
    if (!this.isCloudflareConfigured()) {
      throw new Error('Cloudflare Account ID এবং API Token সেট করা নেই। অনুগ্রহ করে Cloudflare সেটিংস থেকে যুক্ত করুন।');
    }

    const site = this.sites.get(siteId);
    if (!site) {
      throw new Error('ওয়েবসাইট পাওয়া যায়নি।');
    }

    const siteRoot = this.getSiteRootDir(siteId);
    const files = this.collectFilesRecursively(siteRoot);
    if (files.length === 0) {
      throw new Error('আপলোড করার জন্য কোনো ওয়েবসাইট ফাইল পাওয়া যায়নি।');
    }

    const accountId = this.cfAccountId;
    const token = this.cfApiToken;
    const sanitizedProjBase = site.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '');
    const projectName = site.cloudflareProjectName || `apkstudio-${sanitizedProjBase}`.slice(0, 56);

    // Step 1: Ensure Cloudflare Pages Project exists
    const getProjRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (getProjRes.status === 404) {
      const createRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: projectName,
            production_branch: 'main',
          }),
        }
      );
      const createData = (await createRes.json()) as any;
      if (!createRes.ok || !createData.success) {
        throw new Error(createData?.errors?.[0]?.message || 'Cloudflare Pages প্রজেক্ট তৈরি ব্যর্থ হয়েছে।');
      }
    } else if (!getProjRes.ok) {
      const errData = (await getProjRes.json()) as any;
      throw new Error(errData?.errors?.[0]?.message || 'Cloudflare Pages প্রজেক্ট চেক করতে সমস্যা হয়েছে।');
    }

    // Step 2: Obtain Direct Upload JWT token
    const tokenRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}/upload-token`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const tokenJson = (await tokenRes.json()) as any;
    if (!tokenRes.ok || !tokenJson.success || !tokenJson.result?.jwt) {
      throw new Error(tokenJson?.errors?.[0]?.message || 'Cloudflare Direct Upload টোকেন পাওয়া যায়নি।');
    }
    const uploadJwt = tokenJson.result.jwt as string;

    // Step 3: Build manifest & upload payloads
    const manifest: Record<string, string> = {};
    const hashes: string[] = [];
    const assetPayloads: Array<{
      key: string;
      value: string;
      metadata: { contentType: string };
      base64: boolean;
    }> = [];

    for (const file of files) {
      const buf = fs.readFileSync(file.fullPath);
      const b64 = buf.toString('base64');
      const ext = path.extname(file.relPath).replace(/^\./, '');
      // 32-char deterministic hash key for asset
      const key = crypto.createHash('sha256').update(b64 + ext).digest('hex').slice(0, 32);
      const webPath = `/${file.relPath.replace(/^\/+/, '')}`;
      manifest[webPath] = key;
      hashes.push(key);
      assetPayloads.push({
        key,
        value: b64,
        metadata: { contentType: getMimeType(file.relPath) },
        base64: true,
      });
    }

    // Upload assets in chunks (Cloudflare Direct Upload API expects <= 50MB per payload)
    const CHUNK_SIZE = 25;
    for (let i = 0; i < assetPayloads.length; i += CHUNK_SIZE) {
      const chunk = assetPayloads.slice(i, i + CHUNK_SIZE);
      const uploadRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${uploadJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });
      const uploadJson = (await uploadRes.json()) as any;
      if (!uploadRes.ok || !uploadJson.success) {
        throw new Error(uploadJson?.errors?.[0]?.message || 'Cloudflare অ্যাসেট আপলোড ব্যর্থ হয়েছে।');
      }
    }

    // Step 4: Upsert hashes
    const upsertRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${uploadJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ hashes }),
    });
    const upsertJson = (await upsertRes.json()) as any;
    if (!upsertRes.ok || !upsertJson.success) {
      throw new Error(upsertJson?.errors?.[0]?.message || 'Cloudflare হ্যাশ রেজিস্ট্রেশন ব্যর্থ হয়েছে।');
    }

    // Step 5: Trigger production deployment with manifest
    const form = new FormData();
    form.append('manifest', JSON.stringify(manifest));

    const deployRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}/deployments`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: form,
      }
    );
    const deployJson = (await deployRes.json()) as any;
    if (!deployRes.ok || !deployJson.success) {
      throw new Error(deployJson?.errors?.[0]?.message || 'Cloudflare Pages ডেপ্লয়মেন্ট তৈরি ব্যর্থ হয়েছে।');
    }

    const cfLiveUrl = `https://${projectName}.pages.dev`;
    const updated: HostedWebsite = this.buildUrlsForSite(
      {
        ...site,
        cloudflareUrl: cfLiveUrl,
        cloudflareProjectName: projectName,
        cloudflareDeploymentId: deployJson.result?.id || '',
        hostingProvider: 'cloudflare+server',
        status: 'live',
        errorMessage: undefined,
        updatedAt: new Date().toISOString(),
      },
      baseOrigin
    );

    await this.persistSite(updated);
    botService.addLog('success', `Cloudflare Pages-এ লাইভ হয়েছে: ${updated.name} -> ${cfLiveUrl}`);
    return updated;
  }

  public generateCloudflareWorkerScript(baseOrigin: string): string {
    const sites = this.getAllSites(baseOrigin);
    const routeMap: Record<string, string> = {};

    for (const site of sites) {
      const target = site.cloudflareUrl || `${baseOrigin.replace(/\/+$/, '')}/site/${site.slug}/`;
      routeMap[site.slug] = target;
      if (site.shortCode) {
        routeMap[site.shortCode] = target;
      }
    }

    return `/**
 * Cloudflare Worker: Custom Slug & Short Link Router (D1 + R2 + Pages Proxy)
 * Generated by APK Converter Bot Studio
 * Bindings (Optional):
 *   - DB (Cloudflare D1 Database): table "short_links(slug TEXT PRIMARY KEY, target_url TEXT, is_redirect INTEGER)"
 *   - BUCKET (Cloudflare R2 Bucket): static website files under "<slug>/index.html"
 */

const STATIC_ROUTES = ${JSON.stringify(routeMap, null, 2)};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathParts = url.pathname.replace(/^\\/+|\\/+$/g, '').split('/');
    const slug = (pathParts[0] || '').toLowerCase();
    const restPath = pathParts.slice(1).join('/') || 'index.html';

    if (!slug) {
      return new Response('APK Converter Bot Studio — Edge Link Router Active', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }

    // 1. Check Cloudflare D1 database if bound
    if (env.DB) {
      try {
        const row = await env.DB.prepare('SELECT target_url, is_redirect FROM short_links WHERE slug = ?')
          .bind(slug)
          .first();
        if (row && row.target_url) {
          if (row.is_redirect) {
            return Response.redirect(row.target_url, 302);
          }
          const targetUrl = new URL(restPath === 'index.html' ? '' : restPath, row.target_url.endsWith('/') ? row.target_url : row.target_url + '/');
          return fetch(targetUrl.toString(), request);
        }
      } catch (e) {}
    }

    // 2. Check Cloudflare R2 Bucket if bound
    if (env.BUCKET) {
      try {
        const obj = await env.BUCKET.get(\`\${slug}/\${restPath}\`);
        if (obj) {
          const headers = new Headers();
          obj.writeHttpMetadata(headers);
          headers.set('etag', obj.httpEtag);
          return new Response(obj.body, { headers });
        }
      } catch (e) {}
    }

    // 3. Built-in Live Route Map (Pages / Origin Mirror)
    const target = STATIC_ROUTES[slug];
    if (target) {
      const base = target.endsWith('/') ? target : target + '/';
      const destUrl = restPath === 'index.html' ? target : base + restPath;
      return fetch(destUrl, {
        headers: { 'User-Agent': request.headers.get('User-Agent') || 'CF-Worker' },
      });
    }

    return new Response('404 — Custom Link Not Found', { status: 404 });
  },
};
`;
  }

  public async deployCloudflareWorker(baseOrigin: string): Promise<{ workerUrl: string; scriptName: string }> {
    if (!this.isCloudflareConfigured()) {
      throw new Error('Cloudflare Account ID এবং API Token কনফিগার করা নেই।');
    }

    const accountId = this.cfAccountId;
    const token = this.cfApiToken;
    const scriptName = this.cfWorkerName || 'apk-studio-link-router';
    const workerCode = this.generateCloudflareWorkerScript(baseOrigin);

    const form = new FormData();
    form.append(
      'metadata',
      new Blob(
        [
          JSON.stringify({
            main_module: 'worker.js',
            compatibility_date: '2024-09-23',
          }),
        ],
        { type: 'application/json' }
      )
    );
    form.append('worker.js', new Blob([workerCode], { type: 'application/javascript+module' }), 'worker.js');

    const uploadRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: form,
      }
    );
    const uploadJson = (await uploadRes.json()) as any;
    if (!uploadRes.ok || !uploadJson.success) {
      throw new Error(uploadJson?.errors?.[0]?.message || 'Cloudflare Worker আপলোড ব্যর্থ হয়েছে।');
    }

    // Enable workers.dev subdomain for this script
    await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/subdomain`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ enabled: true }),
      }
    ).catch(() => {});

    // Fetch account workers.dev subdomain
    let resolvedWorkerUrl = this.cfWorkerUrl;
    try {
      const subRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/subdomain`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const subJson = (await subRes.json()) as any;
      if (subJson?.success && subJson.result?.subdomain) {
        resolvedWorkerUrl = `https://${scriptName}.${subJson.result.subdomain}.workers.dev`;
        this.cfWorkerUrl = resolvedWorkerUrl;
        this.updateEnvVariables({ CF_WORKER_URL: resolvedWorkerUrl });
      }
    } catch {}

    botService.addLog('success', `Cloudflare Worker ডিপ্লয় সম্পন্ন: ${resolvedWorkerUrl || scriptName}`);
    return {
      workerUrl: resolvedWorkerUrl || `https://${scriptName}.workers.dev`,
      scriptName,
    };
  }
}

export const hostingService = new HostingService();
