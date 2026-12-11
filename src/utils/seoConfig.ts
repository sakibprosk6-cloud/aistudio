export interface SeoPageConfig {
  id: string;
  title: string;
  description: string;
  path: string;
  priority: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  includeInSitemap: boolean;
}

export const DEFAULT_SEO_TITLE = 'APK Converter Bot Studio – HTML & ZIP to Android APK';
export const DEFAULT_SEO_DESCRIPTION =
  'Convert any website URL, HTML, or ZIP archive into a signed Android APK online with live Telegram Bot automation and hosting.';

export const PAGE_SEO_CONFIG: Record<string, SeoPageConfig> = {
  studio: {
    id: 'studio',
    title: 'APK Converter Bot Studio – HTML & ZIP to Android APK',
    description:
      'Convert any website URL, HTML, or ZIP archive into a signed Android APK online with live Telegram Bot automation and build tracking.',
    path: '/',
    priority: '1.0',
    changefreq: 'daily',
    includeInSitemap: true,
  },
  dashboard: {
    id: 'dashboard',
    title: 'User Dashboard – APK Converter Bot Studio',
    description:
      'Access your verified Gmail account profile, Android APK converter tools, AI website builder, and Telegram Bot server workspace.',
    path: '/?tab=dashboard',
    priority: '0.8',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  'ai-pro': {
    id: 'ai-pro',
    title: 'AI PRO Website & App Builder – SAKIB AI Studio',
    description:
      'Build complete responsive websites, Android APK apps, and clean source code from text prompts with live preview and instant hosting.',
    path: '/?tab=ai-pro',
    priority: '0.95',
    changefreq: 'daily',
    includeInSitemap: true,
  },
  'apk-code': {
    id: 'apk-code',
    title: 'APK to Source Code Extractor – Download ZIP Online',
    description:
      'Extract, inspect, and download readable source code, HTML assets, and manifest files from Android APK packages in seconds.',
    path: '/?tab=apk-code',
    priority: '0.9',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  'link-downloader': {
    id: 'link-downloader',
    title: 'Website Link Downloader – Scan & Export Site Files',
    description:
      'Scan any public website URL to preview, inspect, and download organized HTML, CSS, JavaScript, and media files as a ZIP.',
    path: '/?tab=link-downloader',
    priority: '0.9',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  'zip-customizer': {
    id: 'zip-customizer',
    title: 'Website ZIP Customizer & Admin Builder Studio',
    description:
      'Upload your website ZIP archive to update branding, logo, site name, and generate a ready-to-deploy Admin Control Panel.',
    path: '/?tab=zip-customizer',
    priority: '0.85',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  hosting: {
    id: 'hosting',
    title: 'Free Website & Short Link Hosting Portal',
    description:
      'Upload HTML or ZIP website files and publish live immediately with custom URL slugs, short links, and real-time analytics.',
    path: '/?tab=hosting',
    priority: '0.9',
    changefreq: 'daily',
    includeInSitemap: true,
  },
  'bot-server': {
    id: 'bot-server',
    title: 'Telegram Bot Server Settings & Control Manager',
    description:
      'Connect and manage your Telegram Bot server, webhooks, storage configuration, and @BotFather integrations securely.',
    path: '/?tab=bot-server',
    priority: '0.85',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  bot: {
    id: 'bot',
    title: 'Telegram Bot Setup & Commands Guide',
    description:
      'Set up your Telegram Bot with @BotFather to build Android APKs, extract APK code, and host websites directly from Telegram.',
    path: '/?tab=bot',
    priority: '0.8',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  simulator: {
    id: 'simulator',
    title: 'Telegram Bot Live Simulator – Test Commands',
    description:
      'Test and preview Telegram Bot APK conversion commands and automated replies interactively right in your browser.',
    path: '/?tab=simulator',
    priority: '0.75',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  deploy: {
    id: 'deploy',
    title: 'Deployment & Hosting Guides – Termux, Railway, Render',
    description:
      'Follow clear step-by-step guides to deploy your APK Converter Bot and Web Studio on Termux, Railway, Render, or VPS.',
    path: '/?tab=deploy',
    priority: '0.8',
    changefreq: 'weekly',
    includeInSitemap: true,
  },
  admin: {
    id: 'admin',
    title: 'Admin Control Panel – APK Converter Bot Studio',
    description:
      'Manage website branding, Google Search Console SEO settings, registered users, bot controls, and APK build logs.',
    path: '/?tab=admin',
    priority: '0.5',
    changefreq: 'monthly',
    includeInSitemap: false,
  },
};

export function getSeoForPage(tabId?: string, siteName?: string, customDescription?: string): SeoPageConfig {
  const key = tabId && PAGE_SEO_CONFIG[tabId] ? tabId : 'studio';
  const base = PAGE_SEO_CONFIG[key];
  const cleanSite = String(siteName || '').trim();
  const title =
    cleanSite && cleanSite !== 'APK Converter Bot Studio'
      ? key === 'studio'
        ? `${cleanSite} – HTML & ZIP to Android APK`
        : `${base.title.split('–')[0].trim()} – ${cleanSite}`
      : base.title;
  const description =
    key === 'studio' && customDescription && customDescription.trim().length >= 20
      ? customDescription.trim()
      : base.description;

  return {
    ...base,
    title: title.slice(0, 80),
    description: description.slice(0, 165),
  };
}

export function parseGoogleVerificationCode(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  const metaContentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  if (metaContentMatch?.[1]) {
    return metaContentMatch[1].trim().slice(0, 128);
  }
  return trimmed.replace(/[<>"'\s]/g, '').slice(0, 128);
}

export function getSitemapPublicPages(): SeoPageConfig[] {
  return Object.values(PAGE_SEO_CONFIG).filter((p) => p.includeInSitemap);
}
