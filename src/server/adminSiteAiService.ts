import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { parseAnyColorCode } from '../utils/siteColorTheme.ts';

export interface SiteControlState {
  siteName: string;
  adminName: string;
  botName: string;
  defaultAppName: string;
  siteTagline: string;
  seoDescription: string;
  announcementBanner: string;
  announcementType: 'emerald' | 'cyan' | 'amber' | 'rose';
  themeAccent: 'emerald' | 'cyan' | 'blue' | 'purple' | 'amber' | 'rose';
  siteColorHex: string;
  siteColorName: string;
  siteColorId: number;
  siteLanguage: 'bn' | 'en';
  footerText: string;
  customSectionTitle: string;
  customSectionHtml: string;
  customCss: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
}

export interface SiteAiUpdates {
  siteName?: string;
  adminName?: string;
  botName?: string;
  defaultAppName?: string;
  siteTagline?: string;
  seoDescription?: string;
  announcementBanner?: string;
  announcementType?: 'emerald' | 'cyan' | 'amber' | 'rose';
  themeAccent?: 'emerald' | 'cyan' | 'blue' | 'purple' | 'amber' | 'rose';
  siteColorHex?: string;
  siteColorName?: string;
  siteColorId?: number;
  siteLanguage?: 'bn' | 'en';
  footerText?: string;
  customSectionTitle?: string;
  customSectionHtml?: string;
  customCss?: string;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  resetCustomization?: boolean;
}

export interface SiteAiCommandResult {
  reply: string;
  applyChanges: boolean;
  changedFields: string[];
  updates: SiteAiUpdates;
  modelUsed: string;
}

const VALID_THEME_ACCENTS = new Set(['emerald', 'cyan', 'blue', 'purple', 'amber', 'rose']);
const VALID_ANNOUNCEMENT_TYPES = new Set(['emerald', 'cyan', 'amber', 'rose']);

export function sanitizeCustomHtml(rawHtml: string): string {
  const input = String(rawHtml || '').trim();
  if (!input) return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<\/?(?:script|iframe|object|embed|applet|meta|base|link|form|input|textarea|button[^>]*onclick)[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi, 'href="#"')
    .slice(0, 12000);
}

export function sanitizeCustomCss(rawCss: string): string {
  const input = String(rawCss || '').trim();
  if (!input) return '';
  return input
    .replace(/<\/style/gi, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/expression\s*\(/gi, '/* blocked */(')
    .replace(/javascript\s*:/gi, '/* blocked */:')
    .replace(/behavior\s*:/gi, '/* blocked */:')
    .slice(0, 8000);
}

function getClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('সার্ভারে GEMINI_API_KEY কনফিগার করা নেই।');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Helpful, clear Bengali reply directly answering the admin or confirming the live site changes applied.',
    },
    applyChanges: {
      type: Type.BOOLEAN,
      description: 'True if any website settings, text, name, theme, banner, section, or CSS should be saved live right now.',
    },
    changedFields: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'List of modified keys (e.g., siteName, siteTagline, announcementBanner, themeAccent, footerText, seoDescription, customSectionTitle, customSectionHtml, customCss, maintenanceMode, resetCustomization).',
    },
    updates: {
      type: Type.OBJECT,
      properties: {
        siteName: { type: Type.STRING, description: 'New website title/brand name (shown in Navbar, Browser Title, SEO, Dashboard, Footer).' },
        adminName: { type: Type.STRING, description: 'New Admin display name (only set if user explicitly asks to change admin name).' },
        botName: { type: Type.STRING, description: 'Public bot display name.' },
        siteTagline: { type: Type.STRING, description: 'Hero/dashboard subtitle tagline.' },
        seoDescription: { type: Type.STRING, description: 'Meta description for Google SEO (max 300 chars).' },
        announcementBanner: { type: Type.STRING, description: 'Top site-wide announcement text. Set to empty string "" to remove banner.' },
        announcementType: { type: Type.STRING, description: 'One of: emerald, cyan, amber, rose' },
        themeAccent: { type: Type.STRING, description: 'Primary accent theme: emerald, cyan, blue, purple, amber, rose' },
        siteColorHex: {
          type: Type.STRING,
          description: '6-digit HEX color code (e.g. #EF4444, #3B82F6, #000000) to change the FULL website color system (background, header, footer, cards, buttons, text, borders, icons). Set "" only to reset full-site color.',
        },
        siteColorName: {
          type: Type.STRING,
          description: 'Bengali display name for the chosen siteColorHex (e.g. "টকটকে লাল", "রাজকীয় নীল").',
        },
        siteColorId: {
          type: Type.INTEGER,
          description: 'Optional color ID 1..500 if requested by number, otherwise 0.',
        },
        siteLanguage: {
          type: Type.STRING,
          description: 'Optional website language: "bn" for Bengali or "en" for English.',
        },
        footerText: { type: Type.STRING, description: 'Custom footer text across the site. Empty string "" restores default footer.' },
        customSectionTitle: { type: Type.STRING, description: 'Heading for a custom dashboard highlight/promo/info card.' },
        customSectionHtml: {
          type: Type.STRING,
          description: 'Clean responsive HTML snippet using Tailwind utility classes (dark slate theme) for a custom widget/card/banner on the website dashboard. NO <script>, NO event handlers. Empty string "" removes it.',
        },
        customCss: {
          type: Type.STRING,
          description: 'Clean CSS rules injected live on the website (e.g., body background, header, cards, text colors). Empty string "" clears custom CSS.',
        },
        maintenanceMode: { type: Type.BOOLEAN, description: 'Enable/disable Telegram bot maintenance mode.' },
        maintenanceMessage: { type: Type.STRING, description: 'Maintenance notice text.' },
        resetCustomization: {
          type: Type.BOOLEAN,
          description: 'True ONLY if admin explicitly asks to reset/clear custom styling, custom section, banner, tagline, or footer back to default.',
        },
      },
    },
  },
  required: ['reply', 'applyChanges', 'changedFields', 'updates'],
};

export async function processSiteCommand(
  instruction: string,
  currentState: SiteControlState,
  history: Array<{ role: 'user' | 'assistant'; text: string }> = []
): Promise<SiteAiCommandResult> {
  const ai = getClient();

  const systemPrompt = `You are the Super-Powerful Admin AI Site Architect & Assistant for this live website.
Whatever the Admin asks or commands in Bengali (or Banglish/English):
1. If they ask ANY question ("তুমি কী পারো?", "সাইটের নাম কী?", "SEO কীভাবে করবো?", etc.), answer clearly and concisely in Bengali inside "reply" with applyChanges = false.
2. If they tell you to CHANGE anything on their website ("আমার সাইটের নাম X করো", "রঙ/থিম নীল করো", "ব্যাকগ্রাউন্ড পরিবর্তন করো", "ব্যানার দাও", "নতুন কার্ড/অফার/কন্ট্যাক্ট সেকশন বানাও", "ফুটার বদলাও", "রিসেট করো"), set applyChanges = true and populate the appropriate "updates" fields!

CRITICAL RULES:
- NEVER change adminEmail or admin password.
- Site Rename: When asked to rename the website, set updates.siteName = "<new name>" and include "siteName" in changedFields.
- Visual Theme / Full-Site Color Code Change: When asked to change site colors using ANY color code (e.g. "#FF5733", "#F00", "rgb(255,0,0)", "blue", "লাল", "সবুজ") or theme/background:
  * ALWAYS set updates.siteColorHex to the normalized 6-digit "#RRGGBB" HEX code, updates.siteColorName to a clear Bengali name, and include "siteColorHex" in changedFields so the Full Website Color Engine updates every page immediately!
  * Also set updates.themeAccent to the closest match: emerald | cyan | blue | purple | amber | rose.
- Adding New Features / Notice / Pricing / Welcome Box / Links on the Website:
  * Set updates.customSectionTitle and write clean responsive dark-theme Tailwind HTML inside updates.customSectionHtml (NEVER use <script>, <iframe>, or on* event handlers).
- Preserve untouched fields by OMITTING them from "updates". Only pass "" if explicitly asked to remove/clear that field.
- Always respond in natural, friendly Bengali inside "reply".

CURRENT LIVE WEBSITE STATE:
${JSON.stringify({
  siteName: currentState.siteName,
  adminName: currentState.adminName,
  botName: currentState.botName,
  siteTagline: currentState.siteTagline,
  seoDescription: currentState.seoDescription,
  announcementBanner: currentState.announcementBanner,
  announcementType: currentState.announcementType,
  themeAccent: currentState.themeAccent,
  siteColorHex: currentState.siteColorHex,
  siteColorName: currentState.siteColorName,
  footerText: currentState.footerText,
  customSectionTitle: currentState.customSectionTitle,
  hasCustomSectionHtml: Boolean(currentState.customSectionHtml),
  hasCustomCss: Boolean(currentState.customCss),
  maintenanceMode: currentState.maintenanceMode,
})}`;

  const trimmedHistory = (history || [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Admin' : 'AI'}: ${String(m.text || '').slice(0, 350)}`)
    .join('\n');

  const userPrompt = trimmedHistory
    ? `Recent conversation:\n${trimmedHistory}\n\nAdmin's Message:\n${instruction}`
    : `Admin's Message:\n${instruction}`;

  // Use gemini-3.1-flash-lite first for fast 1-3s responses, with gemini-4-hydrogen as fallback
  const modelsToTry: Array<{ model: string; level: ThinkingLevel; timeoutMs: number }> = [
    { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, timeoutMs: 18000 },
    { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, timeoutMs: 25000 },
  ];

  let lastError: any = null;

  for (const candidate of modelsToTry) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: candidate.model,
          contents: userPrompt,
          config: {
            systemInstruction: systemPrompt,
            thinkingConfig: { thinkingLevel: candidate.level },
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
        candidate.timeoutMs,
        candidate.model
      );

      const rawText = (response.text || '').trim();
      const parsed = JSON.parse(rawText);

      const rawUpdates = (parsed?.updates || {}) as Record<string, any>;
      const cleanUpdates: SiteAiUpdates = {};

      if (typeof rawUpdates.siteName === 'string' && rawUpdates.siteName.trim()) {
        cleanUpdates.siteName = rawUpdates.siteName.trim().slice(0, 80);
        cleanUpdates.defaultAppName = cleanUpdates.siteName;
      }
      if (typeof rawUpdates.adminName === 'string' && rawUpdates.adminName.trim()) {
        cleanUpdates.adminName = rawUpdates.adminName.trim().slice(0, 60);
      }
      if (typeof rawUpdates.botName === 'string' && rawUpdates.botName.trim()) {
        cleanUpdates.botName = rawUpdates.botName.trim().slice(0, 60);
      }
      if (typeof rawUpdates.siteTagline === 'string') {
        cleanUpdates.siteTagline = rawUpdates.siteTagline.trim().slice(0, 180);
      }
      if (typeof rawUpdates.seoDescription === 'string') {
        cleanUpdates.seoDescription = rawUpdates.seoDescription.trim().slice(0, 320);
      }
      if (typeof rawUpdates.announcementBanner === 'string') {
        cleanUpdates.announcementBanner = rawUpdates.announcementBanner.trim().slice(0, 260);
      }
      if (typeof rawUpdates.announcementType === 'string' && VALID_ANNOUNCEMENT_TYPES.has(rawUpdates.announcementType)) {
        cleanUpdates.announcementType = rawUpdates.announcementType as SiteAiUpdates['announcementType'];
      }
      if (typeof rawUpdates.themeAccent === 'string' && VALID_THEME_ACCENTS.has(rawUpdates.themeAccent)) {
        cleanUpdates.themeAccent = rawUpdates.themeAccent as SiteAiUpdates['themeAccent'];
      }
      if (typeof rawUpdates.siteColorHex === 'string') {
        const trimmedColor = rawUpdates.siteColorHex.trim();
        if (trimmedColor === '') {
          cleanUpdates.siteColorHex = '';
          cleanUpdates.siteColorName = '';
          cleanUpdates.siteColorId = 0;
        } else {
          const parsedColor = parseAnyColorCode(trimmedColor);
          if (parsedColor) {
            cleanUpdates.siteColorHex = parsedColor.hex;
            cleanUpdates.siteColorName =
              typeof rawUpdates.siteColorName === 'string' && rawUpdates.siteColorName.trim()
                ? rawUpdates.siteColorName.trim().slice(0, 100)
                : `কালার কোড (${parsedColor.hex})`;
            cleanUpdates.siteColorId =
              Number(rawUpdates.siteColorId) > 0
                ? Math.min(500, Math.max(1, Math.round(Number(rawUpdates.siteColorId))))
                : 0;
          }
        }
      }
      if (rawUpdates.siteLanguage === 'bn' || rawUpdates.siteLanguage === 'en') {
        cleanUpdates.siteLanguage = rawUpdates.siteLanguage;
      }
      if (typeof rawUpdates.footerText === 'string') {
        cleanUpdates.footerText = rawUpdates.footerText.trim().slice(0, 200);
      }
      if (typeof rawUpdates.customSectionTitle === 'string') {
        cleanUpdates.customSectionTitle = rawUpdates.customSectionTitle.trim().slice(0, 120);
      }
      if (typeof rawUpdates.customSectionHtml === 'string') {
        cleanUpdates.customSectionHtml = sanitizeCustomHtml(rawUpdates.customSectionHtml);
      }
      if (typeof rawUpdates.customCss === 'string') {
        cleanUpdates.customCss = sanitizeCustomCss(rawUpdates.customCss);
      }
      if (typeof rawUpdates.maintenanceMode === 'boolean') {
        cleanUpdates.maintenanceMode = rawUpdates.maintenanceMode;
      }
      if (typeof rawUpdates.maintenanceMessage === 'string') {
        cleanUpdates.maintenanceMessage = rawUpdates.maintenanceMessage.trim().slice(0, 300);
      }
      if (rawUpdates.resetCustomization === true) {
        cleanUpdates.resetCustomization = true;
      }

      const changedFields = Array.isArray(parsed?.changedFields)
        ? parsed.changedFields.map((x: any) => String(x)).filter(Boolean)
        : Object.keys(cleanUpdates);

      return {
        reply: String(parsed?.reply || 'নির্দেশনা অনুযায়ী সাইট আপডেট সম্পন্ন হয়েছে!'),
        applyChanges: Boolean(parsed?.applyChanges) && Object.keys(cleanUpdates).length > 0,
        changedFields,
        updates: cleanUpdates,
        modelUsed: candidate.model,
      };
    } catch (err: any) {
      lastError = err;
    }
  }

  throw new Error(lastError?.message || 'AI সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে।');
}
