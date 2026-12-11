import { GoogleGenAI, Type, ThinkingLevel, GenerateContentResponse } from '@google/genai';
import JSZip from 'jszip';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { buildApkFromBuffer, type BuildResult } from './apkBuilder.ts';
import { hostingService, type HostedWebsite } from './hostingService.ts';
import { firebaseService } from './firebaseService.ts';

export type GeminiModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-argon'
  | 'gemini-4-carbon';

export const ALLOWED_GEMINI_MODELS: Array<{
  id: GeminiModelId;
  label: string;
  description: string;
  paidTier: boolean;
}> = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'দ্রুত, শক্তিশালী ও চ্যাট/কোডিং/ওয়েব-অ্যাপ বিল্ডারের ডিফল্ট মডেল',
    paidTier: false,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    description: 'অত্যন্ত দ্রুত উত্তর ও হালকা কোডিং কাজের জন্য',
    paidTier: false,
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon (Pro)',
    description: 'জটিল লজিক, বড় আর্কিটেকচার ও অ্যাডভান্সড কোডিং (Paid Key)',
    paidTier: true,
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Deep)',
    description: 'গভীর ডিবাগিং ও রিসার্চ রিজনিং (Paid Key)',
    paidTier: true,
  },
];

export interface AiProjectFile {
  path: string;
  content: string;
}

export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiSettingsConfig {
  defaultModel: GeminiModelId;
  dailyLimitPerUser: number;
  enabled: boolean;
  systemPrompt: string;
  updatedAt: string;
}

export interface AiErrorRecord {
  id: string;
  timestamp: string;
  action: string;
  model: string;
  userId: string;
  message: string;
  statusCode?: number;
}

export interface AiSavedProject {
  id: string;
  userId: string;
  userEmail?: string;
  name: string;
  type: 'website' | 'android' | 'code';
  prompt: string;
  model: string;
  files: AiProjectFile[];
  zipDownloadUrl?: string;
  apkBuild?: BuildResult | null;
  apkBuildError?: string | null;
  publishUrl?: string;
  githubUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiPublishRecord {
  id: string;
  projectId?: string;
  projectName: string;
  userId: string;
  provider: 'netlify' | 'github' | 'server';
  status: 'published' | 'failed';
  liveUrl?: string;
  repoUrl?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface AiUsageUserBucket {
  userId: string;
  userLabel?: string;
  todayCount: number;
  totalCount: number;
  lastDate: string;
  lastActive: string;
  blocked?: boolean;
}

interface AiProPersistentStore {
  settings: AiSettingsConfig;
  totalRequests: number;
  totalErrors: number;
  byModel: Record<string, number>;
  users: Record<string, AiUsageUserBucket>;
  projects: AiSavedProject[];
  publishes: AiPublishRecord[];
  errors: AiErrorRecord[];
}

export interface StoredAiZip {
  id: string;
  fileName: string;
  buffer: Buffer;
  createdAt: number;
}

export const aiProjectZipsMap = new Map<string, StoredAiZip>();

const STORE_FILE = path.resolve(process.cwd(), 'workspace/ai_pro_store.json');

const DEFAULT_SYSTEM_PROMPT =
  'You are SAKIB AI (AI PRO), an expert senior full-stack web developer, Android engineer, Python programmer, and bilingual (Bengali & English) AI assistant. Provide accurate, practical, production-ready answers and complete clean code. Respond in the same language the user writes in (Bengali or English).';

class AiProService {
  private store: AiProPersistentStore;

  constructor() {
    this.store = this.loadStore();
  }

  private loadStore(): AiProPersistentStore {
    const fallback: AiProPersistentStore = {
      settings: {
        defaultModel: 'gemini-4-hydrogen',
        dailyLimitPerUser: 100,
        enabled: true,
        systemPrompt: DEFAULT_SYSTEM_PROMPT,
        updatedAt: new Date().toISOString(),
      },
      totalRequests: 0,
      totalErrors: 0,
      byModel: {},
      users: {},
      projects: [],
      publishes: [],
      errors: [],
    };
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
        return {
          ...fallback,
          ...raw,
          settings: {
            ...fallback.settings,
            ...(raw.settings || {}),
            defaultModel: this.normalizeModel(raw.settings?.defaultModel),
          },
          users: raw.users || {},
          projects: Array.isArray(raw.projects) ? raw.projects : [],
          publishes: Array.isArray(raw.publishes) ? raw.publishes : [],
          errors: Array.isArray(raw.errors) ? raw.errors : [],
        };
      }
    } catch {}
    return fallback;
  }

  private saveStore() {
    try {
      const dir = path.dirname(STORE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(STORE_FILE, JSON.stringify(this.store, null, 2), 'utf8');
    } catch {}
  }

  public normalizeModel(raw?: string): GeminiModelId {
    const valid = ALLOWED_GEMINI_MODELS.map((m) => m.id);
    if (raw && valid.includes(raw as GeminiModelId)) {
      return raw as GeminiModelId;
    }
    return 'gemini-4-hydrogen';
  }

  private getFastThinkingConfig(model: GeminiModelId) {
    if (model === 'gemini-3.1-flash-lite') {
      return { thinkingLevel: ThinkingLevel.MINIMAL };
    }
    return { thinkingLevel: ThinkingLevel.LOW };
  }

  private getClient(): GoogleGenAI {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      const err: any = new Error(
        'Gemini API Key সেট করা নেই। অনুগ্রহ করে Settings > Secrets প্যানেলে GEMINI_API_KEY যুক্ত করুন।'
      );
      err.statusCode = 503;
      throw err;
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

  private extractRawErrorMessage(err: any): string {
    let msg = String(err?.message || err || 'AI অনুরোধ প্রক্রিয়ায় ত্রুটি হয়েছে।');
    // Unwrap nested JSON error objects returned by Gemini SDK
    for (let i = 0; i < 3; i++) {
      const trimmed = msg.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed?.error?.message) {
            msg = String(parsed.error.message);
            continue;
          }
          if (parsed?.message) {
            msg = String(parsed.message);
            continue;
          }
        } catch {
          break;
        }
      }
      break;
    }
    return msg;
  }

  private isTransientOverloadError(err: any): boolean {
    const status = Number(err?.status || err?.statusCode || 0);
    const msg = this.extractRawErrorMessage(err).toLowerCase();
    return (
      status === 429 ||
      status === 503 ||
      status === 502 ||
      status === 504 ||
      msg.includes('resource_exhausted') ||
      msg.includes('rate limit') ||
      msg.includes('quota') ||
      msg.includes('unavailable') ||
      msg.includes('high demand') ||
      msg.includes('overloaded') ||
      msg.includes('temporarily') ||
      msg.includes('deadline_exceeded') ||
      msg.includes('timed out') ||
      msg.includes('timeout') ||
      msg.includes('econnreset') ||
      msg.includes('etimedout') ||
      msg.includes('fetch failed')
    );
  }

  private getFallbackModel(model: GeminiModelId): GeminiModelId | null {
    if (model === 'gemini-4-hydrogen') return 'gemini-3.1-flash-lite';
    if (model === 'gemini-3.1-flash-lite') return 'gemini-4-hydrogen';
    if (model === 'gemini-4-argon' || model === 'gemini-4-carbon') return 'gemini-3.1-flash-lite';
    return null;
  }

  private withModelTimeout<T>(promise: Promise<T>, ms: number, model: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        const err: any = new Error(`Model ${model} timed out after ${ms}ms`);
        err.statusCode = 504;
        reject(err);
      }, ms);
      promise.then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        }
      );
    });
  }

  private async runWithModelFallback<T>(
    primaryModel: GeminiModelId,
    fn: (activeModel: GeminiModelId) => Promise<T>
  ): Promise<{ result: T; resolvedModel: GeminiModelId }> {
    const fallback = this.getFallbackModel(primaryModel);
    try {
      const result = fallback
        ? await this.withModelTimeout(fn(primaryModel), 22000, primaryModel)
        : await fn(primaryModel);
      return { result, resolvedModel: primaryModel };
    } catch (firstErr: any) {
      if (!this.isTransientOverloadError(firstErr)) {
        throw firstErr;
      }
      if (fallback && fallback !== primaryModel) {
        try {
          const result = await fn(fallback);
          return { result, resolvedModel: fallback };
        } catch (secondErr: any) {
          if (this.isTransientOverloadError(secondErr)) {
            await new Promise((r) => setTimeout(r, 900));
            const result = await fn(fallback);
            return { result, resolvedModel: fallback };
          }
          throw secondErr;
        }
      }
      await new Promise((r) => setTimeout(r, 900));
      const result = await fn(primaryModel);
      return { result, resolvedModel: primaryModel };
    }
  }

  public formatGeminiError(err: any): { message: string; statusCode: number } {
    const rawMsg = this.extractRawErrorMessage(err);
    const lower = rawMsg.toLowerCase();
    const status = Number(err?.status || err?.statusCode || 0) || (
      lower.includes('unavailable') || lower.includes('high demand') ? 503 : 500
    );

    if (
      rawMsg.includes('PERMISSION_DENIED') ||
      rawMsg.includes('API_KEY_INVALID') ||
      status === 403 ||
      (status === 400 && lower.includes('api key'))
    ) {
      return {
        statusCode: status === 403 ? 403 : 400,
        message:
          'Gemini API Key সঠিক নয় বা অনুমতি নেই। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে আপনার GEMINI_API_KEY পরীক্ষা করুন।',
      };
    }

    if (rawMsg.includes('RESOURCE_EXHAUSTED') || status === 429) {
      return {
        statusCode: 429,
        message:
          'Gemini API কোটা পূর্ণ হয়েছে অথবা নির্বাচিত প্রো মডেলের জন্য পেইড কী প্রয়োজন। ফ্রি-টিয়ার মডেল (Gemini 4 Hydrogen / 3.1 Flash Lite) ব্যবহার করুন।',
      };
    }

    if (this.isTransientOverloadError(err)) {
      return {
        statusCode: 503,
        message:
          'Gemini সার্ভারে এখন সাময়িক অতিরিক্ত চাপ রয়েছে। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন বা Gemini 3.1 Flash Lite মডেল বেছে নিন।',
      };
    }

    if (rawMsg.includes('NOT_FOUND') || status === 404) {
      return {
        statusCode: 404,
        message:
          'নির্বাচিত Gemini মডেলটি পাওয়া যায়নি। অনুগ্রহ করে Gemini 4 Hydrogen বা Gemini 3.1 Flash Lite নির্বাচন করুন।',
      };
    }

    return {
      statusCode: status >= 400 && status < 600 ? status : 500,
      message: rawMsg,
    };
  }

  private checkAndTrackUsage(userId: string, userLabel: string | undefined, model: GeminiModelId) {
    if (!this.store.settings.enabled) {
      const err: any = new Error('অ্যাডমিন সাময়িকভাবে AI PRO সার্ভিস বন্ধ রেখেছেন।');
      err.statusCode = 403;
      throw err;
    }

    const uid = (userId || 'guest').slice(0, 120);
    const today = new Date().toISOString().slice(0, 10);
    const existing = this.store.users[uid] || {
      userId: uid,
      userLabel: userLabel || uid,
      todayCount: 0,
      totalCount: 0,
      lastDate: today,
      lastActive: new Date().toISOString(),
      blocked: false,
    };

    if (existing.blocked) {
      const err: any = new Error('এই অ্যাকাউন্টটির AI ব্যবহারের অনুমতি অ্যাডমিন দ্বারা স্থগিত করা হয়েছে।');
      err.statusCode = 403;
      throw err;
    }

    if (existing.lastDate !== today) {
      existing.todayCount = 0;
      existing.lastDate = today;
    }

    const limit = Math.max(1, Number(this.store.settings.dailyLimitPerUser) || 100);
    if (existing.todayCount >= limit) {
      const err: any = new Error(
        `আপনার আজকের দৈনিক ব্যবহারের সীমা (${limit} রিকোয়েস্ট) পূর্ণ হয়েছে।`
      );
      err.statusCode = 429;
      throw err;
    }

    existing.todayCount += 1;
    existing.totalCount += 1;
    existing.lastActive = new Date().toISOString();
    if (userLabel) existing.userLabel = userLabel;

    this.store.users[uid] = existing;
    this.store.totalRequests += 1;
    this.store.byModel[model] = (this.store.byModel[model] || 0) + 1;
    this.saveStore();

    return {
      usedToday: existing.todayCount,
      dailyLimit: limit,
      remainingToday: Math.max(0, limit - existing.todayCount),
    };
  }

  private recordError(action: string, model: string, userId: string, message: string, statusCode?: number) {
    this.store.totalErrors += 1;
    this.store.errors.unshift({
      id: `err_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      action,
      model,
      userId,
      message: message.slice(0, 500),
      statusCode,
    });
    if (this.store.errors.length > 100) {
      this.store.errors.pop();
    }
    this.saveStore();
    firebaseService.log('error', `[AI PRO ${action}] ${message}`, 'ai_pro').catch(() => {});
  }

  public getPublicStatus(userId?: string) {
    const uid = (userId || 'guest').slice(0, 120);
    const today = new Date().toISOString().slice(0, 10);
    const bucket = this.store.users[uid];
    const usedToday = bucket && bucket.lastDate === today ? bucket.todayCount : 0;
    const limit = this.store.settings.dailyLimitPerUser;
    return {
      enabled: this.store.settings.enabled,
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      defaultModel: this.store.settings.defaultModel,
      models: ALLOWED_GEMINI_MODELS,
      dailyLimitPerUser: limit,
      usedToday,
      remainingToday: Math.max(0, limit - usedToday),
      netlifyEnvConfigured: Boolean((process.env.NETLIFY_AUTH_TOKEN || '').trim()),
      githubEnvConfigured: Boolean((process.env.GITHUB_TOKEN || '').trim()),
    };
  }

  public getAdminOverview() {
    return {
      settings: this.store.settings,
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      stats: {
        totalRequests: this.store.totalRequests,
        totalErrors: this.store.totalErrors,
        byModel: this.store.byModel,
        totalUsers: Object.keys(this.store.users).length,
        totalProjects: this.store.projects.length,
        totalPublishes: this.store.publishes.length,
      },
      users: Object.values(this.store.users).sort(
        (a, b) => new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime()
      ),
      projects: this.store.projects.map((p) => ({
        ...p,
        filesCount: p.files.length,
      })),
      publishes: this.store.publishes,
      errors: this.store.errors,
    };
  }

  public updateAdminSettings(partial: Partial<AiSettingsConfig>): AiSettingsConfig {
    this.store.settings = {
      ...this.store.settings,
      ...(partial.defaultModel !== undefined
        ? { defaultModel: this.normalizeModel(partial.defaultModel) }
        : {}),
      ...(partial.dailyLimitPerUser !== undefined
        ? { dailyLimitPerUser: Math.max(1, Math.min(10000, Number(partial.dailyLimitPerUser) || 100)) }
        : {}),
      ...(partial.enabled !== undefined ? { enabled: Boolean(partial.enabled) } : {}),
      ...(partial.systemPrompt !== undefined && partial.systemPrompt.trim()
        ? { systemPrompt: partial.systemPrompt.trim().slice(0, 2000) }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    this.saveStore();
    return this.store.settings;
  }

  public setUserBlocked(userId: string, blocked: boolean) {
    if (this.store.users[userId]) {
      this.store.users[userId].blocked = blocked;
      this.saveStore();
    }
    return this.store.users[userId] || null;
  }

  public resetUserDailyQuota(userId?: string) {
    if (userId && this.store.users[userId]) {
      this.store.users[userId].todayCount = 0;
    } else if (!userId) {
      for (const uid of Object.keys(this.store.users)) {
        this.store.users[uid].todayCount = 0;
      }
    }
    this.saveStore();
  }

  public deleteProject(projectId: string): boolean {
    const before = this.store.projects.length;
    this.store.projects = this.store.projects.filter((p) => p.id !== projectId);
    this.saveStore();
    return this.store.projects.length < before;
  }

  public getProjectsForUser(userId?: string): AiSavedProject[] {
    if (!userId) return this.store.projects.slice(0, 50);
    return this.store.projects.filter((p) => p.userId === userId || p.userId === 'guest').slice(0, 50);
  }

  public storeProjectZip(fileName: string, files: AiProjectFile[]): Promise<{ id: string; downloadUrl: string; buffer: Buffer }> {
    return (async () => {
      const zip = new JSZip();
      for (const f of files) {
        const cleanPath = String(f.path || 'index.html').replace(/^\/+/, '');
        if (cleanPath) {
          zip.file(cleanPath, String(f.content || ''));
        }
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      const id = `aizip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const safeName = fileName.endsWith('.zip') ? fileName : `${fileName}.zip`;
      aiProjectZipsMap.set(id, {
        id,
        fileName: safeName,
        buffer,
        createdAt: Date.now(),
      });
      // Auto clean after 60 mins
      setTimeout(() => aiProjectZipsMap.delete(id), 60 * 60 * 1000);
      return {
        id,
        downloadUrl: `/api/ai-pro/download-zip/${id}`,
        buffer,
      };
    })();
  }

  private buildConversationContents(
    history: AiChatTurn[],
    prompt: string,
    attachment?: { fileName: string; mimeType: string; base64Data?: string; textContent?: string }
  ) {
    const contents: Array<{ role: 'user' | 'model'; parts: any[] }> = [];

    for (const turn of (history || []).slice(-20)) {
      const text = typeof turn?.text === 'string' ? turn.text.trim() : '';
      if (!text) continue;
      const role: 'user' | 'model' = turn.role === 'assistant' ? 'model' : 'user';
      // Gemini requires conversation history to start with a user turn
      if (contents.length === 0 && role === 'model') continue;

      const prev = contents[contents.length - 1];
      if (prev && prev.role === role) {
        prev.parts.push({ text });
      } else {
        contents.push({
          role,
          parts: [{ text }],
        });
      }
    }

    // Ensure history ends with 'model' so the upcoming 'user' turn strictly alternates
    while (contents.length > 0 && contents[contents.length - 1].role === 'user') {
      contents.pop();
    }

    const cleanPrompt = prompt.trim() || 'Please help me with this.';
    const userParts: any[] = [];
    if (attachment) {
      const mime = attachment.mimeType || 'application/octet-stream';
      const isImageOrPdf =
        mime.startsWith('image/') || mime === 'application/pdf';
      if (isImageOrPdf && attachment.base64Data) {
        userParts.push({
          inlineData: {
            mimeType: mime,
            data: attachment.base64Data,
          },
        });
        userParts.push({
          text: `Attached file: ${attachment.fileName}\n\n${cleanPrompt}`,
        });
      } else if (attachment.textContent !== undefined) {
        userParts.push({
          text: `Attached file (${attachment.fileName}):\n\`\`\`\n${attachment.textContent.slice(0, 60000)}\n\`\`\`\n\nUser request:\n${cleanPrompt}`,
        });
      } else {
        userParts.push({ text: cleanPrompt });
      }
    } else {
      userParts.push({ text: cleanPrompt });
    }

    contents.push({
      role: 'user',
      parts: userParts,
    });

    return contents;
  }

  private extractResponseText(resp: GenerateContentResponse | undefined): string {
    if (!resp) return '';
    try {
      if (typeof resp.text === 'string' && resp.text.length > 0) {
        return resp.text;
      }
    } catch {}
    const parts = resp.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      return parts
        .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('');
    }
    return '';
  }

  public async chat(params: {
    prompt: string;
    history?: AiChatTurn[];
    model?: string;
    language?: 'bn' | 'en' | 'auto';
    userId?: string;
    userLabel?: string;
    attachment?: { fileName: string; mimeType: string; base64Data?: string; textContent?: string };
  }) {
    const model = this.normalizeModel(params.model || this.store.settings.defaultModel);
    const userId = params.userId || 'guest';
    const usage = this.checkAndTrackUsage(userId, params.userLabel, model);

    try {
      const ai = this.getClient();
      const langInstruction =
        params.language === 'bn'
          ? ' Reply primarily in natural, clear Bengali (বাংলা), keeping technical code accurate.'
          : params.language === 'en'
          ? ' Reply in clear English.'
          : '';

      const contents = this.buildConversationContents(
        params.history || [],
        params.prompt,
        params.attachment
      );
      const chatWebRule =
        ' If the user asks to create, build, or design a website/webpage/landing page (e.g. "সাইট বানান", "website"), immediately include a complete, modern, responsive, self-contained HTML5 page inside a single ```html code block (with inline <style> and working interactive <script>) so it renders live right away.';
      const systemInstruction = `${this.store.settings.systemPrompt}${langInstruction}${chatWebRule}`;

      const { result: response, resolvedModel } = await this.runWithModelFallback(
        model,
        (activeModel) =>
          ai.models.generateContent({
            model: activeModel,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: this.getFastThinkingConfig(activeModel),
            },
          })
      );

      const replyText = this.extractResponseText(response);
      if (!replyText.trim()) {
        throw new Error('AI থেকে কোনো উত্তর পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
      }

      return {
        reply: replyText,
        model: resolvedModel,
        usage,
      };
    } catch (err: any) {
      const formatted = this.formatGeminiError(err);
      this.recordError('chat', model, userId, formatted.message, formatted.statusCode);
      const wrapped: any = new Error(formatted.message);
      wrapped.statusCode = formatted.statusCode;
      throw wrapped;
    }
  }

  public async *streamChat(params: {
    prompt: string;
    history?: AiChatTurn[];
    model?: string;
    language?: 'bn' | 'en' | 'auto';
    userId?: string;
    userLabel?: string;
    attachment?: { fileName: string; mimeType: string; base64Data?: string; textContent?: string };
  }): AsyncGenerator<{ type: 'chunk' | 'done'; text?: string; model: GeminiModelId; usage?: any }> {
    const primaryModel = this.normalizeModel(params.model || this.store.settings.defaultModel);
    const userId = params.userId || 'guest';
    const usage = this.checkAndTrackUsage(userId, params.userLabel, primaryModel);

    try {
      const ai = this.getClient();
      const langInstruction =
        params.language === 'bn'
          ? ' Reply primarily in natural, clear Bengali (বাংলা), keeping technical code accurate.'
          : params.language === 'en'
          ? ' Reply in clear English.'
          : '';

      const contents = this.buildConversationContents(
        params.history || [],
        params.prompt,
        params.attachment
      );
      const chatWebRule =
        ' If the user asks to create, build, or design a website/webpage/landing page (e.g. "সাইট বানান", "website"), immediately include a complete, modern, responsive, self-contained HTML5 page inside a single ```html code block (with inline <style> and working interactive <script>) so it renders live right away.';
      const systemInstruction = `${this.store.settings.systemPrompt}${langInstruction}${chatWebRule}`;

      const candidateModels: GeminiModelId[] = [primaryModel];
      const fallbackModel = this.getFallbackModel(primaryModel);
      if (fallbackModel && fallbackModel !== primaryModel) {
        candidateModels.push(fallbackModel);
      }

      let yieldedChars = 0;
      let activeModel: GeminiModelId = primaryModel;
      let lastErr: any = null;

      for (let i = 0; i < candidateModels.length; i++) {
        activeModel = candidateModels[i];
        try {
          const stream = await ai.models.generateContentStream({
            model: activeModel,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: this.getFastThinkingConfig(activeModel),
            },
          });

          for await (const chunk of stream) {
            const text = this.extractResponseText(chunk as GenerateContentResponse);
            if (text) {
              yieldedChars += text.length;
              yield { type: 'chunk', text, model: activeModel };
            }
          }
          lastErr = null;
          break;
        } catch (attemptErr: any) {
          lastErr = attemptErr;
          // Only fall back if no partial output has been streamed yet and error is transient overload
          if (yieldedChars === 0 && this.isTransientOverloadError(attemptErr) && i < candidateModels.length - 1) {
            continue;
          }
          throw attemptErr;
        }
      }

      if (lastErr) {
        throw lastErr;
      }

      // If stream yielded zero text without throwing, do a direct non-stream fallback call
      if (yieldedChars === 0) {
        const { result: directResp, resolvedModel } = await this.runWithModelFallback(
          activeModel,
          (m) =>
            ai.models.generateContent({
              model: m,
              contents,
              config: {
                systemInstruction,
                thinkingConfig: this.getFastThinkingConfig(m),
              },
            })
        );
        const directText = this.extractResponseText(directResp);
        if (!directText.trim()) {
          throw new Error('AI থেকে কোনো উত্তর পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
        }
        activeModel = resolvedModel;
        yield { type: 'chunk', text: directText, model: activeModel };
      }

      yield { type: 'done', model: activeModel, usage };
    } catch (err: any) {
      const formatted = this.formatGeminiError(err);
      this.recordError('stream_chat', primaryModel, userId, formatted.message, formatted.statusCode);
      const wrapped: any = new Error(formatted.message);
      wrapped.statusCode = formatted.statusCode;
      throw wrapped;
    }
  }

  public async suggestWebsiteIdea(params: {
    topic?: string;
    category?: string;
    siteLanguage?: string;
    model?: string;
    userId?: string;
    userLabel?: string;
  }) {
    const model = this.normalizeModel(params.model || this.store.settings.defaultModel);
    const userId = params.userId || 'guest';
    const usage = this.checkAndTrackUsage(userId, params.userLabel, model);

    try {
      const ai = this.getClient();
      const topicText = (params.topic || '').trim();
      const catHint = (params.category || '').trim();
      const langHint = (params.siteLanguage || 'bn+en').trim();

      const { result: response, resolvedModel } = await this.runWithModelFallback(
        model,
        (activeModel) =>
          ai.models.generateContent({
            model: activeModel,
            contents:
              `Generate a creative, practical, complete website blueprint for a user form.\n` +
              `Topic/Keyword: "${topicText || 'একটি আধুনিক ও জনপ্রিয় বাংলা/আন্তর্জাতিক ওয়েবসাইট আইডিয়া দাও'}"\n` +
              `Preferred Category: "${catHint || 'auto'}"\n` +
              `Target Language: "${langHint}"\n\n` +
              `Choose exact option IDs from these allowed lists:\n` +
              `- category: one of ['ecommerce', 'restaurant', 'portfolio', 'news', 'education', 'clinic', 'saas', 'dashboard', 'custom']\n` +
              `- designStyle: one of ['modern-dark', 'clean-light', 'gradient-tech', 'corporate']\n` +
              `- colorTheme: one of ['emerald', 'cyan', 'purple', 'amber', 'rose']\n` +
              `- siteLanguage: one of ['bn', 'en', 'bn+en']\n` +
              `- features: 3 to 6 IDs from ['hero', 'cards', 'search', 'order-form', 'cart', 'pricing', 'auth-modal', 'faq']\n` +
              `- prompt: Rich, specific Bengali description (3-5 sentences) explaining exact sections, interactive features, sample items, and layout AI will build.\n` +
              `- blueprintPreview: Short Bengali bullet-style explanation of what the resulting website will look like and do.`,
            config: {
              systemInstruction:
                'You are a creative web product planner. Return concise, practical JSON so the Website Builder Form gets auto-filled with a compelling, buildable website idea.',
              thinkingConfig: this.getFastThinkingConfig(activeModel),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  siteName: { type: Type.STRING },
                  category: { type: Type.STRING },
                  designStyle: { type: Type.STRING },
                  colorTheme: { type: Type.STRING },
                  siteLanguage: { type: Type.STRING },
                  features: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  prompt: { type: Type.STRING },
                  blueprintPreview: { type: Type.STRING },
                },
                required: [
                  'siteName',
                  'category',
                  'designStyle',
                  'colorTheme',
                  'siteLanguage',
                  'features',
                  'prompt',
                  'blueprintPreview',
                ],
              },
            },
          })
      );

      const parsed = JSON.parse(this.extractResponseText(response) || '{}');
      return {
        idea: {
          siteName: String(parsed.siteName || 'SAKIB Digital Studio'),
          category: String(parsed.category || 'ecommerce'),
          designStyle: String(parsed.designStyle || 'modern-dark'),
          colorTheme: String(parsed.colorTheme || 'emerald'),
          siteLanguage: String(parsed.siteLanguage || 'bn+en'),
          features: Array.isArray(parsed.features) ? parsed.features.map(String) : ['hero', 'cards', 'order-form'],
          prompt: String(parsed.prompt || ''),
          blueprintPreview: String(parsed.blueprintPreview || ''),
        },
        model: resolvedModel,
        usage,
      };
    } catch (err: any) {
      const formatted = this.formatGeminiError(err);
      this.recordError('suggest_website_idea', model, userId, formatted.message, formatted.statusCode);
      const wrapped: any = new Error(formatted.message);
      wrapped.statusCode = formatted.statusCode;
      throw wrapped;
    }
  }

  public async buildWebsite(params: {
    prompt: string;
    siteName?: string;
    category?: string;
    designStyle?: string;
    colorTheme?: string;
    siteLanguage?: string;
    features?: string[];
    includeBackend?: boolean;
    existingFiles?: AiProjectFile[];
    model?: string;
    userId?: string;
    userLabel?: string;
  }): Promise<{ project: AiSavedProject; summary: string; usage: any }> {
    const model = this.normalizeModel(params.model || this.store.settings.defaultModel);
    const userId = params.userId || 'guest';
    const usage = this.checkAndTrackUsage(userId, params.userLabel, model);

    try {
      const ai = this.getClient();
      const cleanName = (params.siteName || 'SAKIB AI Website').trim();
      const existingContext =
        params.existingFiles && params.existingFiles.length > 0
          ? `\n\nExisting files to update/improve:\n${params.existingFiles
              .slice(0, 8)
              .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 6000)}`)
              .join('\n\n')}`
          : '';

      const formSpecs: string[] = [];
      if (params.category) formSpecs.push(`Website Category: ${params.category}`);
      if (params.designStyle) formSpecs.push(`Visual Design Style: ${params.designStyle}`);
      if (params.colorTheme) formSpecs.push(`Primary Color Accent: ${params.colorTheme}`);
      if (params.siteLanguage) {
        const langLabel =
          params.siteLanguage === 'bn'
            ? 'Bengali (বাংলা) UI copy'
            : params.siteLanguage === 'en'
            ? 'English UI copy'
            : 'Bilingual Bengali + English UI copy';
        formSpecs.push(`Website Content Language: ${langLabel}`);
      }
      if (params.features && params.features.length > 0) {
        formSpecs.push(`Required Sections & Interactive Features: ${params.features.join(', ')}`);
      }
      const specBlock = formSpecs.length > 0 ? `\nStructured Form Specifications:\n- ${formSpecs.join('\n- ')}` : '';

      const backendInstruction = params.includeBackend
        ? 'Also generate a clean backend API file (netlify/functions/api.js and package.json) plus README.md.'
        : 'Generate complete self-contained HTML, CSS, and JavaScript files (index.html, styles.css, script.js).';

      const { result: response, resolvedModel } = await this.runWithModelFallback(
        model,
        (activeModel) =>
          ai.models.generateContent({
            model: activeModel,
            contents: `Create a complete, modern, responsive, production-ready website.\nProject Name: "${cleanName}"${specBlock}\nUser Request: ${params.prompt}${existingContext}`,
            config: {
              systemInstruction:
                `You are an elite full-stack web architect. ${backendInstruction} ` +
                `Rules: 1) Always include index.html, styles.css, script.js with relative paths (<link rel="stylesheet" href="styles.css"> and <script src="script.js"></script>) so Live Preview & static hosting work directly. ` +
                `2) Strictly follow the requested Visual Design Style, Color Accent, Language, and all Required Sections/Features from the form. ` +
                `3) Every button, form, filter tab, cart/booking counter, and modal must work cleanly in JavaScript with zero dead controls. ` +
                `4) Fully responsive for both mobile and desktop. 5) Provide a helpful summary in Bengali & English.`,
              thinkingConfig: this.getFastThinkingConfig(activeModel),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  projectTitle: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  files: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        path: { type: Type.STRING },
                        content: { type: Type.STRING },
                      },
                      required: ['path', 'content'],
                    },
                  },
                },
                required: ['projectTitle', 'summary', 'files'],
              },
            },
          })
      );

      const parsed = JSON.parse(this.extractResponseText(response) || '{}');
      const files: AiProjectFile[] = Array.isArray(parsed.files)
        ? parsed.files
            .filter((f: any) => f && f.path && typeof f.content === 'string')
            .map((f: any) => ({
              path: String(f.path).replace(/^\/+/, ''),
              content: String(f.content),
            }))
        : [];

      if (files.length === 0) {
        throw new Error('AI থেকে কোনো ওয়েবসাইট ফাইল পাওয়া যায়নি। অনুগ্রহ করে আরও স্পষ্টভাবে বর্ণনা দিন।');
      }

      const finalTitle = String(parsed.projectTitle || cleanName).slice(0, 100);
      const slugBase = finalTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sakib-ai-site';
      const zipInfo = await this.storeProjectZip(`${slugBase}.zip`, files);

      const now = new Date().toISOString();
      const project: AiSavedProject = {
        id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        userId,
        userEmail: params.userLabel,
        name: finalTitle,
        type: 'website',
        prompt: params.prompt,
        model: resolvedModel,
        files,
        zipDownloadUrl: zipInfo.downloadUrl,
        createdAt: now,
        updatedAt: now,
      };

      this.store.projects.unshift(project);
      if (this.store.projects.length > 60) this.store.projects.pop();
      this.saveStore();

      return {
        project,
        summary: String(parsed.summary || 'ওয়েবসাইট সফলভাবে তৈরি হয়েছে!'),
        usage,
      };
    } catch (err: any) {
      const formatted = this.formatGeminiError(err);
      this.recordError('build_website', model, userId, formatted.message, formatted.statusCode);
      const wrapped: any = new Error(formatted.message);
      wrapped.statusCode = formatted.statusCode;
      throw wrapped;
    }
  }

  public async buildAndroidApp(params: {
    prompt: string;
    appName: string;
    packageName?: string;
    versionName?: string;
    iconBuffer?: Buffer;
    model?: string;
    userId?: string;
    userLabel?: string;
  }): Promise<{
    project: AiSavedProject;
    summary: string;
    apkBuild: BuildResult | null;
    apkBuildError: string | null;
    usage: any;
  }> {
    const model = this.normalizeModel(params.model || this.store.settings.defaultModel);
    const userId = params.userId || 'guest';
    const usage = this.checkAndTrackUsage(userId, params.userLabel, model);

    const appName = (params.appName || 'SAKIB AI App').trim().slice(0, 80);
    const cleanSlug = appName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'sakibapp';
    const packageName =
      (params.packageName || `com.sakibai.${cleanSlug}`).replace(/[^a-zA-Z0-9._]/g, '').slice(0, 80) ||
      'com.sakibai.app';
    const versionName = (params.versionName || '1.0.0').trim();
    const pkgPath = packageName.replace(/\./g, '/');

    try {
      const ai = this.getClient();
      const { result: response, resolvedModel } = await this.runWithModelFallback(
        model,
        (activeModel) =>
          ai.models.generateContent({
            model: activeModel,
            contents: `Design and build an Android App named "${appName}" (package "${packageName}", version "${versionName}").\nApp Requirements: ${params.prompt}`,
            config: {
              systemInstruction:
                `You are a senior Android Studio & Hybrid App architect. Return JSON with:\n` +
                `1) "summary": Bengali/English overview of the app.\n` +
                `2) "webAppHtml": A complete, standalone, mobile-first single-file HTML5/CSS3/JS mobile app UI (with touch-friendly bottom tabs, interactive state, localStorage persistence, working buttons, viewport meta width=device-width) that powers the Android WebView and works directly inside an APK!\n` +
                `3) "mainActivityCode": Complete Android Studio Java MainActivity.java source code using package "${packageName}" that loads file:///android_asset/www/index.html with JavaScript enabled, back navigation, and progress handling.\n` +
                `4) "layoutXml": Complete Android Studio activity_main.xml layout file.\n` +
                `5) "manifestXml": Complete AndroidManifest.xml with package="${packageName}" and android:label="${appName}".`,
              thinkingConfig: this.getFastThinkingConfig(activeModel),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  webAppHtml: { type: Type.STRING },
                  mainActivityCode: { type: Type.STRING },
                  layoutXml: { type: Type.STRING },
                  manifestXml: { type: Type.STRING },
                },
                required: ['summary', 'webAppHtml', 'mainActivityCode', 'layoutXml', 'manifestXml'],
              },
            },
          })
      );

      const parsed = JSON.parse(this.extractResponseText(response) || '{}');
      const webAppHtml = String(parsed.webAppHtml || '').trim();
      if (!webAppHtml || !webAppHtml.includes('<')) {
        throw new Error('AI থেকে বৈধ Android App UI কোড পাওয়া যায়নি। আবার চেষ্টা করুন।');
      }

      // Assemble complete Android Studio Compatible Project structure
      const projectFiles: AiProjectFile[] = [
        {
          path: 'settings.gradle',
          content: `rootProject.name = "${appName.replace(/"/g, '')}"\ninclude ':app'\n`,
        },
        {
          path: 'build.gradle',
          content:
            `buildscript {\n  repositories { google(); mavenCentral() }\n  dependencies { classpath 'com.android.tools.build:gradle:8.2.2' }\n}\nallprojects {\n  repositories { google(); mavenCentral() }\n}\n`,
        },
        {
          path: 'app/build.gradle',
          content:
            `plugins { id 'com.android.application' }\n\nandroid {\n  namespace '${packageName}'\n  compileSdk 34\n  defaultConfig {\n    applicationId '${packageName}'\n    minSdk 23\n    targetSdk 34\n    versionCode 1\n    versionName '${versionName}'\n  }\n  buildTypes {\n    release { minifyEnabled false }\n  }\n}\n\ndependencies {\n  implementation 'androidx.appcompat:appcompat:1.6.1'\n  implementation 'com.google.android.material:material:1.11.0'\n}\n`,
        },
        {
          path: 'app/src/main/AndroidManifest.xml',
          content: String(parsed.manifestXml || ''),
        },
        {
          path: `app/src/main/java/${pkgPath}/MainActivity.java`,
          content: String(parsed.mainActivityCode || ''),
        },
        {
          path: 'app/src/main/res/layout/activity_main.xml',
          content: String(parsed.layoutXml || ''),
        },
        {
          path: 'app/src/main/res/values/strings.xml',
          content: `<resources>\n  <string name="app_name">${appName.replace(/[<>&]/g, '')}</string>\n</resources>\n`,
        },
        {
          path: 'app/src/main/assets/www/index.html',
          content: webAppHtml,
        },
        {
          path: 'README.md',
          content: `# ${appName}\n\nPackage: \`${packageName}\`\nVersion: \`${versionName}\`\n\nGenerated by SAKIB AI PRO. Open this folder directly in Android Studio to customize native Java/XML code or run Gradle builds.\n`,
        },
      ];

      const zipInfo = await this.storeProjectZip(`${cleanSlug}-android-studio.zip`, projectFiles);

      // Build REAL APK via Android Build Engine (never fake!)
      let apkBuild: BuildResult | null = null;
      let apkBuildError: string | null = null;
      try {
        apkBuild = await buildApkFromBuffer(Buffer.from(webAppHtml, 'utf8'), {
          originalFileName: 'index.html',
          sourceType: 'html',
          appName,
          packageName,
          versionName,
          orientation: 'portrait',
          fullscreen: false,
          iconBuffer: params.iconBuffer,
        });

        firebaseService
          .recordConversion({
            id: apkBuild.id,
            appName: apkBuild.appName,
            fileName: apkBuild.fileName,
            fileSize: apkBuild.fileSize,
            userId,
            status: 'completed',
            createdAt: new Date().toISOString(),
          })
          .catch(() => {});
      } catch (buildErr: any) {
        const errText: string = String(buildErr?.message || 'Android APK বিল্ড ইঞ্জিনে ত্রুটি হয়েছে।');
        apkBuildError = errText;
        this.recordError('apk_build', model, userId, errText, 500);
      }

      const now = new Date().toISOString();
      const project: AiSavedProject = {
        id: `app_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        userId,
        userEmail: params.userLabel,
        name: appName,
        type: 'android',
        prompt: params.prompt,
        model: resolvedModel,
        files: projectFiles,
        zipDownloadUrl: zipInfo.downloadUrl,
        apkBuild,
        apkBuildError,
        createdAt: now,
        updatedAt: now,
      };

      this.store.projects.unshift(project);
      if (this.store.projects.length > 60) this.store.projects.pop();
      this.saveStore();

      return {
        project,
        summary: String(parsed.summary || 'Android App প্রজেক্ট তৈরি সম্পন্ন হয়েছে!'),
        apkBuild,
        apkBuildError,
        usage,
      };
    } catch (err: any) {
      const formatted = this.formatGeminiError(err);
      this.recordError('build_android_app', model, userId, formatted.message, formatted.statusCode);
      const wrapped: any = new Error(formatted.message);
      wrapped.statusCode = formatted.statusCode;
      throw wrapped;
    }
  }

  public async codeAssist(params: {
    action: 'generate' | 'fix' | 'explain';
    fileName: string;
    code: string;
    instruction: string;
    model?: string;
    userId?: string;
    userLabel?: string;
  }) {
    const model = this.normalizeModel(params.model || this.store.settings.defaultModel);
    const userId = params.userId || 'guest';
    const usage = this.checkAndTrackUsage(userId, params.userLabel, model);

    try {
      const ai = this.getClient();
      const { result: response, resolvedModel } = await this.runWithModelFallback(
        model,
        (activeModel) =>
          ai.models.generateContent({
            model: activeModel,
            contents: `Action: ${params.action}\nTarget File: ${params.fileName}\nInstruction: ${params.instruction}\n\nCurrent Code:\n\`\`\`\n${params.code.slice(0, 40000)}\n\`\`\``,
            config: {
              systemInstruction:
                `You are a senior software debugger and code architect. Return JSON with:\n` +
                `- "explanation": Clear explanation in Bengali & English (what was fixed/created/explained).\n` +
                `- "updatedCode": Complete, ready-to-save source code for "${params.fileName}" (if action is "explain", keep original code unchanged unless requested).`,
              thinkingConfig: this.getFastThinkingConfig(activeModel),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  explanation: { type: Type.STRING },
                  updatedCode: { type: Type.STRING },
                },
                required: ['explanation', 'updatedCode'],
              },
            },
          })
      );

      const parsed = JSON.parse(this.extractResponseText(response) || '{}');
      return {
        explanation: String(parsed.explanation || 'কোড আপডেট সম্পন্ন হয়েছে।'),
        updatedCode: String(parsed.updatedCode ?? params.code),
        model: resolvedModel,
        usage,
      };
    } catch (err: any) {
      const formatted = this.formatGeminiError(err);
      this.recordError('code_assist', model, userId, formatted.message, formatted.statusCode);
      const wrapped: any = new Error(formatted.message);
      wrapped.statusCode = formatted.statusCode;
      throw wrapped;
    }
  }

  public async publishToNetlify(params: {
    projectId?: string;
    projectName: string;
    files: AiProjectFile[];
    netlifyToken?: string;
    userId?: string;
  }): Promise<AiPublishRecord> {
    const token = (params.netlifyToken || process.env.NETLIFY_AUTH_TOKEN || '').trim();
    if (!token) {
      const err: any = new Error(
        'Netlify API Token (Personal Access Token) প্রদান করা হয়নি। Publish করার জন্য Netlify Token দিন।'
      );
      err.statusCode = 400;
      throw err;
    }

    if (!params.files || params.files.length === 0) {
      const err: any = new Error('Netlify-তে Publish করার জন্য প্রজেক্টে অন্তত একটি ফাইল থাকতে হবে।');
      err.statusCode = 400;
      throw err;
    }

    const cleanSlug =
      params.projectName
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'sakib-ai-site';

    try {
      const siteRes = await fetch('https://api.netlify.com/api/v1/sites', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: `${cleanSlug}-${Date.now().toString(36)}`,
        }),
      });
      const siteData: any = await siteRes.json().catch(() => ({}));
      if (!siteRes.ok || !siteData?.id) {
        throw new Error(
          siteData?.message || `Netlify সাইট তৈরি ব্যর্থ হয়েছে (HTTP ${siteRes.status})`
        );
      }

      const digestMap: Record<string, string> = {};
      const fileBuffers = new Map<string, Buffer>();
      for (const file of params.files) {
        const cleanPath = `/${String(file.path || '').replace(/^\/+/, '')}`;
        const buf = Buffer.from(String(file.content || ''), 'utf8');
        const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
        digestMap[cleanPath] = sha1;
        fileBuffers.set(cleanPath, buf);
      }

      const deployRes = await fetch(`https://api.netlify.com/api/v1/sites/${siteData.id}/deploys`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ files: digestMap }),
      });
      const deployData: any = await deployRes.json().catch(() => ({}));
      if (!deployRes.ok || !deployData?.id) {
        throw new Error(
          deployData?.message || `Netlify deploy শুরু করা যায়নি (HTTP ${deployRes.status})`
        );
      }

      const required = new Set<string>(Array.isArray(deployData.required) ? deployData.required : []);
      for (const [cleanPath, sha1] of Object.entries(digestMap)) {
        if (required.size === 0 || required.has(sha1)) {
          const buf = fileBuffers.get(cleanPath);
          if (buf) {
            const upRes = await fetch(
              `https://api.netlify.com/api/v1/deploys/${deployData.id}/files${cleanPath}`,
              {
                method: 'PUT',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/octet-stream',
                },
                body: new Uint8Array(buf),
              }
            );
            if (!upRes.ok) {
              const errTxt = await upRes.text().catch(() => '');
              throw new Error(`Netlify ফাইল আপলোড ব্যর্থ (${cleanPath}): ${errTxt || upRes.status}`);
            }
          }
        }
      }

      const liveUrl = String(
        siteData.ssl_url || siteData.url || deployData.ssl_url || deployData.url || ''
      );

      const record: AiPublishRecord = {
        id: `pub_${Date.now().toString(36)}`,
        projectId: params.projectId,
        projectName: params.projectName,
        userId: params.userId || 'guest',
        provider: 'netlify',
        status: 'published',
        liveUrl,
        createdAt: new Date().toISOString(),
      };
      this.store.publishes.unshift(record);
      if (params.projectId) {
        const proj = this.store.projects.find((p) => p.id === params.projectId);
        if (proj) proj.publishUrl = liveUrl;
      }
      this.saveStore();
      return record;
    } catch (err: any) {
      const msg = err?.message || 'Netlify Publish ব্যর্থ হয়েছে।';
      this.recordError('publish_netlify', 'netlify-api', params.userId || 'guest', msg, 500);
      const record: AiPublishRecord = {
        id: `pub_${Date.now().toString(36)}`,
        projectId: params.projectId,
        projectName: params.projectName,
        userId: params.userId || 'guest',
        provider: 'netlify',
        status: 'failed',
        errorMessage: msg,
        createdAt: new Date().toISOString(),
      };
      this.store.publishes.unshift(record);
      this.saveStore();
      throw new Error(msg);
    }
  }

  public async publishToGithub(params: {
    projectId?: string;
    projectName: string;
    repoName: string;
    files: AiProjectFile[];
    githubToken?: string;
    isPrivate?: boolean;
    userId?: string;
  }): Promise<AiPublishRecord> {
    const token = (params.githubToken || process.env.GITHUB_TOKEN || '').trim();
    if (!token) {
      const err: any = new Error(
        'GitHub Personal Access Token প্রদান করা হয়নি। GitHub Repository-তে Push করতে টোকেন দিন।'
      );
      err.statusCode = 400;
      throw err;
    }

    const cleanRepo =
      params.repoName
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80) || 'sakib-ai-project';

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'SAKIB-AI-PRO',
      'Content-Type': 'application/json',
    };

    try {
      const userRes = await fetch('https://api.github.com/user', { headers });
      const userData: any = await userRes.json().catch(() => ({}));
      if (!userRes.ok || !userData?.login) {
        throw new Error(
          userData?.message || `GitHub ইউজার যাচাই ব্যর্থ হয়েছে (HTTP ${userRes.status})`
        );
      }

      const owner = String(userData.login);

      // Check or create repo
      const checkRepo = await fetch(`https://api.github.com/repos/${owner}/${cleanRepo}`, { headers });
      let repoHtmlUrl = `https://github.com/${owner}/${cleanRepo}`;

      if (checkRepo.status === 404) {
        const createRes = await fetch('https://api.github.com/user/repos', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: cleanRepo,
            private: Boolean(params.isPrivate),
            description: `Generated by SAKIB AI PRO (${params.projectName})`,
            auto_init: false,
          }),
        });
        const createData: any = await createRes.json().catch(() => ({}));
        if (!createRes.ok) {
          throw new Error(createData?.message || `GitHub রিপোজিটরি তৈরি ব্যর্থ (HTTP ${createRes.status})`);
        }
        repoHtmlUrl = createData.html_url || repoHtmlUrl;
      } else if (!checkRepo.ok) {
        const checkData: any = await checkRepo.json().catch(() => ({}));
        throw new Error(checkData?.message || `GitHub রিপোজিটরি অ্যাক্সেস ব্যর্থ (HTTP ${checkRepo.status})`);
      }

      for (const file of params.files.slice(0, 40)) {
        const filePath = String(file.path || '').replace(/^\/+/, '');
        if (!filePath) continue;

        let existingSha: string | undefined;
        try {
          const getFileRes = await fetch(
            `https://api.github.com/repos/${owner}/${cleanRepo}/contents/${filePath}`,
            { headers }
          );
          if (getFileRes.ok) {
            const existingJson: any = await getFileRes.json().catch(() => ({}));
            if (existingJson?.sha) existingSha = existingJson.sha;
          }
        } catch {}

        const putRes = await fetch(
          `https://api.github.com/repos/${owner}/${cleanRepo}/contents/${filePath}`,
          {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              message: `Deploy ${filePath} via SAKIB AI PRO`,
              content: Buffer.from(String(file.content || ''), 'utf8').toString('base64'),
              ...(existingSha ? { sha: existingSha } : {}),
            }),
          }
        );
        if (!putRes.ok) {
          const errJson: any = await putRes.json().catch(() => ({}));
          throw new Error(`GitHub ফাইল আপলোড ব্যর্থ (${filePath}): ${errJson?.message || putRes.status}`);
        }
      }

      const record: AiPublishRecord = {
        id: `pub_${Date.now().toString(36)}`,
        projectId: params.projectId,
        projectName: params.projectName,
        userId: params.userId || 'guest',
        provider: 'github',
        status: 'published',
        liveUrl: repoHtmlUrl,
        repoUrl: repoHtmlUrl,
        createdAt: new Date().toISOString(),
      };
      this.store.publishes.unshift(record);
      if (params.projectId) {
        const proj = this.store.projects.find((p) => p.id === params.projectId);
        if (proj) proj.githubUrl = repoHtmlUrl;
      }
      this.saveStore();
      return record;
    } catch (err: any) {
      const msg = err?.message || 'GitHub Publish ব্যর্থ হয়েছে।';
      this.recordError('publish_github', 'github-api', params.userId || 'guest', msg, 500);
      const record: AiPublishRecord = {
        id: `pub_${Date.now().toString(36)}`,
        projectId: params.projectId,
        projectName: params.projectName,
        userId: params.userId || 'guest',
        provider: 'github',
        status: 'failed',
        errorMessage: msg,
        createdAt: new Date().toISOString(),
      };
      this.store.publishes.unshift(record);
      this.saveStore();
      throw new Error(msg);
    }
  }

  public async publishToLiveServer(params: {
    projectId?: string;
    projectName: string;
    files: AiProjectFile[];
    customSlug?: string;
    baseOrigin: string;
    userId?: string;
  }): Promise<{ hosted: HostedWebsite; record: AiPublishRecord }> {
    const zipInfo = await this.storeProjectZip(`${params.projectName}.zip`, params.files);
    const hosted = await hostingService.uploadAndHostWebsite({
      fileBuffer: zipInfo.buffer,
      originalFileName: `${params.projectName}.zip`,
      name: params.projectName,
      customSlug: params.customSlug?.trim() || undefined,
      deployToCloudflare: true,
      baseOrigin: params.baseOrigin,
    });

    const record: AiPublishRecord = {
      id: `pub_${Date.now().toString(36)}`,
      projectId: params.projectId,
      projectName: params.projectName,
      userId: params.userId || 'guest',
      provider: 'server',
      status: 'published',
      liveUrl: hosted.liveUrl,
      createdAt: new Date().toISOString(),
    };
    this.store.publishes.unshift(record);
    if (params.projectId) {
      const proj = this.store.projects.find((p) => p.id === params.projectId);
      if (proj) proj.publishUrl = hosted.liveUrl;
    }
    this.saveStore();
    return { hosted, record };
  }
}

export const aiProService = new AiProService();
