import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { buildApkFromBuffer, buildsMap, extractUrlFromText, normalizeTargetUrl, type BuildResult } from './apkBuilder.ts';
import { firebaseService, type DbConversion } from './firebaseService.ts';
import { hostingService, type HostedWebsite } from './hostingService.ts';
import { apkExtractsMap, extractApkArchive, type ApkExtractionSession } from './apkExtractorService.ts';
import { aiProService, aiProjectZipsMap, type AiChatTurn } from './aiProService.ts';
import { aiMediaBotService } from './aiMediaBotService.ts';

dotenv.config({ override: true });

export type BotId = 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6';
export type BotTarget = BotId | 'both' | 'all';

export interface BotInfo {
  id: number;
  is_bot: boolean;
  first_name: string;
  username: string;
  can_join_groups?: boolean;
  can_read_all_group_messages?: boolean;
  supports_inline_queries?: boolean;
}

export interface BotLogEntry {
  id: string;
  timestamp: string;
  type: 'info' | 'success' | 'warn' | 'error';
  user?: string;
  message: string;
}

interface PendingFile {
  buffer: Buffer;
  fileName: string;
  isZip: boolean;
}

interface UserSession {
  customName?: string;
  customIconBuffer?: Buffer;
  pendingUrl?: string;
  pendingFile?: PendingFile;
  state?: 'IDLE' | 'AWAITING_NAME' | 'AWAITING_PHOTO';
  hostingState?: 'IDLE' | 'AWAITING_SITE_RENAME' | 'AWAITING_SITE_SLUG' | 'AWAITING_SITE_SHORT' | 'AWAITING_UPLOAD';
  extractorState?: 'IDLE' | 'AWAITING_APK';
  aiState?: 'IDLE' | 'AWAITING_WEBSITE_PROMPT' | 'AWAITING_APP_NAME' | 'AWAITING_APP_ICON' | 'AWAITING_APP_PROMPT' | 'AWAITING_CODE_PROMPT';
  mediaBotState?: 'IDLE' | 'AWAITING_V2A_VIDEO' | 'AWAITING_A2V_AUDIO' | 'AWAITING_IMAGE_LINK' | 'AWAITING_APK_LINK';
  mediaCoverBuffer?: Buffer;
  aiHistory?: AiChatTurn[];
  aiAppName?: string;
  aiAppIconBuffer?: Buffer;
  lastExtractId?: string;
  targetSiteId?: string;
  lastActivity: number;
}

export interface SingleBotStatus {
  id: BotId;
  label: string;
  configured: boolean;
  isOnline: boolean;
  isPolling: boolean;
  mode: 'polling' | 'webhook';
  webhookUrl: string;
  tokenMasked: string;
  botInfo: BotInfo | null;
  totalBuilds: number;
  consecutiveErrors: number;
  isRestarting: boolean;
}

function escapeTgHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function previewHostingSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 80);
}

/**
 * Individual Telegram Bot Instance
 * Runs its own polling/webhook lifecycle concurrently.
 */
export class TelegramBotInstance {
  public readonly id: BotId;
  public readonly label: string;
  private token: string;
  private apiBaseUrl: string = (process.env.TELEGRAM_API_URL || 'https://api.telegram.org').replace(/\/+$/, '');
  private botInfo: BotInfo | null = null;
  private isPolling: boolean = false;
  private currentMode: 'polling' | 'webhook' = 'polling';
  private webhookUrl: string = '';
  private pollAbortController: AbortController | null = null;
  private pollGeneration: number = 0;
  private lastUpdateId: number = 0;
  private processedUpdateIds = new Set<number>();
  private chatQueues = new Map<number, Promise<void>>();
  private totalBuilds: number = 0;
  private sessions = new Map<number, UserSession>();
  private isRestarting: boolean = false;
  private consecutiveErrors: number = 0;
  private logEmitter: (type: 'info' | 'success' | 'warn' | 'error', message: string, user?: string) => void;

  constructor(
    id: BotId,
    label: string,
    initialToken: string,
    logEmitter: (type: 'info' | 'success' | 'warn' | 'error', message: string, user?: string) => void
  ) {
    this.id = id;
    this.label = label;
    this.token = initialToken;
    this.logEmitter = logEmitter;

    if (this.token) {
      this.initBot();
    }
  }

  public getStatus(): SingleBotStatus {
    const isOnline = Boolean(this.token && (this.isPolling || this.currentMode === 'webhook'));
    return {
      id: this.id,
      label: this.label,
      configured: Boolean(this.token),
      isOnline,
      isPolling: this.isPolling,
      mode: this.currentMode,
      webhookUrl: this.webhookUrl,
      tokenMasked: this.getTokenMasked(),
      botInfo: this.botInfo,
      totalBuilds: this.totalBuilds,
      consecutiveErrors: this.consecutiveErrors,
      isRestarting: this.isRestarting,
    };
  }

  public getTokenMasked(): string {
    if (!this.token) return '';
    const parts = this.token.split(':');
    if (parts.length === 2) {
      return `${parts[0]}:${parts[1].slice(0, 4)}...${parts[1].slice(-4)}`;
    }
    return '••••••••••••••••••••••••';
  }

  public getToken(): string {
    return this.token;
  }

  public setApiBaseUrl(apiBaseUrl?: string) {
    const cleaned = (apiBaseUrl || 'https://api.telegram.org').trim().replace(/\/+$/, '');
    if (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(cleaned)) {
      this.apiBaseUrl = cleaned;
    }
  }

  public async setToken(
    newToken: string,
    apiBaseUrl?: string
  ): Promise<{ success: boolean; message: string; botInfo?: BotInfo | null }> {
    const trimmed = (newToken || '').trim();
    if (!trimmed) {
      return { success: false, message: 'টোকেন ফাঁকা রাখা যাবে না।' };
    }
    if (apiBaseUrl) {
      this.setApiBaseUrl(apiBaseUrl);
    }

    this.stopPolling();

    try {
      const res = await fetch(`${this.apiBaseUrl}/bot${trimmed}/getMe`);
      const data = await res.json();

      if (!data.ok) {
        this.addLog('error', `[${this.label}] টোকেন যাচাই ব্যর্থ: ${data.description || 'Invalid token'}`);
        return { success: false, message: `টেলিগ্রাম এপিআই ত্রুটি: ${data.description}` };
      }

      this.token = trimmed;
      this.botInfo = data.result;
      this.currentMode = 'polling';
      this.webhookUrl = '';
      this.lastUpdateId = 0;
      this.processedUpdateIds.clear();

      this.addLog('success', `[${this.label}] বট সফলভাবে সংযুক্ত: @${this.botInfo?.username} (${this.botInfo?.first_name})`);
      this.startPolling();

      return {
        success: true,
        message: `${this.label} (@${this.botInfo?.username}) সফলভাবে কনফিগার এবং চালু হয়েছে!`,
        botInfo: this.botInfo,
      };
    } catch (err: any) {
      this.addLog('error', `[${this.label}] টোকেন সংযোগ ত্রুটি: ${err.message}`);
      return { success: false, message: `টেলিগ্রাম সার্ভারে সংযোগ করতে সমস্যা হয়েছে: ${err.message}` };
    }
  }

  public async updateTelegramBotName(
    newName: string,
    apiBaseUrl?: string
  ): Promise<{ success: boolean; message: string; botInfo?: BotInfo | null }> {
    if (!this.token) {
      return { success: false, message: 'বটের টোকেন সেট করা নেই।' };
    }
    if (apiBaseUrl) {
      this.setApiBaseUrl(apiBaseUrl);
    }
    const cleanName = newName.trim().slice(0, 64);
    if (!cleanName) {
      return { success: false, message: 'বটের নাম ফাঁকা রাখা যাবে না।' };
    }
    try {
      const res = await fetch(`${this.apiBaseUrl}/bot${this.token}/setMyName`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName }),
      });
      const data = await res.json();
      if (!data.ok) {
        return { success: false, message: data.description || 'টেলিগ্রামে নাম পরিবর্তন করা যায়নি।' };
      }
      // Refresh getMe
      try {
        const meRes = await fetch(`${this.apiBaseUrl}/bot${this.token}/getMe`);
        const meData = await meRes.json();
        if (meData.ok && meData.result) {
          this.botInfo = meData.result;
        }
      } catch {}
      this.addLog('success', `[${this.label}] @BotFather বটের নাম আপডেট হয়েছে: ${cleanName}`);
      return {
        success: true,
        message: `✅ @BotFather-এ বটের নাম "${cleanName}" হিসেবে সফলভাবে সেট করা হয়েছে!`,
        botInfo: this.botInfo,
      };
    } catch (err: any) {
      return { success: false, message: `নাম পরিবর্তন ত্রুটি: ${err.message}` };
    }
  }

  public async syncDefaultCommands(apiBaseUrl?: string): Promise<void> {
    if (!this.token) return;
    if (apiBaseUrl) this.setApiBaseUrl(apiBaseUrl);
    const commands =
      this.id === 'bot6'
        ? [
            { command: 'start', description: '🤖 AI Media Bot মেনু খুলুন' },
            { command: 'v2a', description: '🎬 Video to Audio (MP3) রূপান্তর' },
            { command: 'a2v', description: '🎵 Audio to Video (MP4) রূপান্তর' },
            { command: 'img2link', description: '🖼️ Image to Direct Link তৈরি' },
            { command: 'apk2link', description: '📦 APK to Direct Download Link' },
            { command: 'history', description: '📁 সাম্প্রতিক কনভার্ট হিস্ট্রি' },
            { command: 'status', description: '📊 মিডিয়া বট স্ট্যাটাস ও তথ্য' },
            { command: 'help', description: '📖 ব্যবহার নির্দেশিকা ও নিয়মাবলী' },
          ]
        : this.id === 'bot5'
        ? [
            { command: 'start', description: 'AI PRO (SAKIB AI) মেনু খুলুন' },
            { command: 'website', description: 'AI দিয়ে Website তৈরি করুন' },
            { command: 'app', description: 'AI দিয়ে Android App ও APK তৈরি করুন' },
            { command: 'code', description: 'AI Code Writer ও Bug Fixer' },
            { command: 'status', description: 'বট স্ট্যাটাস দেখুন' },
          ]
        : this.id === 'bot4'
        ? [
            { command: 'start', description: 'APK File to Code মেনু খুলুন' },
            { command: 'help', description: 'APK Extract নিয়মাবলী' },
            { command: 'status', description: 'বট স্ট্যাটাস দেখুন' },
          ]
        : this.id === 'bot3'
        ? [
            { command: 'start', description: 'Website Upload & Link Maker' },
            { command: 'sites', description: 'আমার সব হোস্টেড ওয়েবসাইট' },
            { command: 'status', description: 'হোস্টিং স্ট্যাটাস দেখুন' },
          ]
        : [
            { command: 'start', description: 'বট চালু করুন ও স্বাগতম বার্তা দেখুন' },
            { command: 'name', description: 'অ্যাপের নাম সেট করুন' },
            { command: 'icon', description: 'অ্যাপের লোগো/ছবি সেট করুন' },
            { command: 'help', description: 'ব্যবহারের নিয়মাবলী' },
            { command: 'status', description: 'সিস্টেম স্ট্যাটাস দেখুন' },
          ];
    try {
      await fetch(`${this.apiBaseUrl}/bot${this.token}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commands }),
      });
    } catch {}
  }

  public async initBot() {
    if (!this.token) return;
    try {
      const res = await fetch(`${this.apiBaseUrl}/bot${this.token}/getMe`);
      const data = await res.json();
      if (data.ok) {
        this.botInfo = data.result;
        this.addLog('success', `[${this.label}] বট যাচাই সম্পন্ন: @${this.botInfo?.username}`);
        if (this.currentMode === 'polling') {
          this.startPolling();
        }
      } else {
        this.addLog('warn', `[${this.label}] টোকেন ইনভ্যালিড বা রিভোক করা হয়েছে: ${data.description}`);
        if (res.status === 401 || res.status === 404) {
          this.botInfo = null;
          this.stopPolling();
        }
      }
    } catch (err: any) {
      this.addLog('warn', `[${this.label}] টেলিগ্রাম সার্ভারে যোগাযোগ করা যাচ্ছে না: ${err.message}`);
    }
  }

  public startPolling() {
    if (this.isPolling || !this.token) return;
    this.isPolling = true;
    const gen = ++this.pollGeneration;
    this.pollAbortController = new AbortController();
    this.consecutiveErrors = 0;
    this.addLog('info', `[${this.label}] লং পোলিং সক্রিয় করা হয়েছে...`);
    void this.pollLoop(gen);
  }

  public stopPolling() {
    this.pollGeneration++;
    if (!this.isPolling) return;
    this.isPolling = false;
    if (this.pollAbortController) {
      this.pollAbortController.abort();
      this.pollAbortController = null;
    }
    this.addLog('info', `[${this.label}] পোলিং সাময়িকভাবে বন্ধ করা হয়েছে।`);
  }

  public async startBot(): Promise<{ success: boolean; message: string }> {
    if (!this.token) {
      return { success: false, message: `${this.label}-এর টোকেন সেট করা নেই।` };
    }
    if (this.currentMode === 'webhook') {
      this.addLog('info', `[${this.label}] ওয়েবহুক মোডে বট সচল করা হয়েছে।`);
      return { success: true, message: `${this.label} ওয়েবহুক মোডে সচল রয়েছে।` };
    } else {
      this.startPolling();
      return { success: true, message: `${this.label} লং-পোলিং মোডে চালু হয়েছে।` };
    }
  }

  public async stopBot(): Promise<{ success: boolean; message: string }> {
    this.stopPolling();
    this.addLog('warn', `[${this.label}] অ্যাডমিন প্যানেল থেকে বট বন্ধ করা হয়েছে।`);
    return { success: true, message: `${this.label} সফলভাবে বন্ধ করা হয়েছে।` };
  }

  public async disconnect(): Promise<{ success: boolean; message: string }> {
    const oldToken = this.token;
    this.stopPolling();
    if (oldToken) {
      try {
        await fetch(`${this.apiBaseUrl}/bot${oldToken}/deleteWebhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ drop_pending_updates: false }),
        });
      } catch {}
    }
    this.token = '';
    this.botInfo = null;
    this.webhookUrl = '';
    this.currentMode = 'polling';
    this.lastUpdateId = 0;
    this.processedUpdateIds.clear();
    this.consecutiveErrors = 0;
    this.addLog('warn', `[${this.label}] টেলিগ্রাম বট সংযোগ বিচ্ছিন্ন (Disconnect) করা হয়েছে।`);
    return { success: true, message: 'টেলিগ্রাম বট সফলভাবে Disconnect করা হয়েছে।' };
  }

  public async restartBot(): Promise<{ success: boolean; message: string }> {
    if (!this.token) {
      return { success: false, message: `${this.label}-এর টোকেন সেট করা নেই।` };
    }
    this.isRestarting = true;
    this.addLog('info', `[${this.label}] বট রিস্টার্ট প্রক্রিয়া শুরু হচ্ছে...`);

    this.stopPolling();
    await new Promise((r) => setTimeout(r, 1000));

    this.isRestarting = false;
    this.consecutiveErrors = 0;

    await this.initBot();
    this.addLog('success', `[${this.label}] বট সফলভাবে রিস্টার্ট সম্পন্ন হয়েছে!`);
    return { success: true, message: `${this.label} সফলভাবে রিস্টার্ট সম্পন্ন হয়েছে!` };
  }

  public async setMode(mode: 'polling' | 'webhook', webhookUrl?: string): Promise<{ success: boolean; message: string }> {
    if (!this.token) {
      return { success: false, message: `${this.label}-এ টোকেন নেই।` };
    }

    if (mode === 'webhook') {
      if (!webhookUrl) {
        return { success: false, message: 'ওয়েবহুক URL প্রদান করা আবশ্যক।' };
      }
      this.stopPolling();
      try {
        const fullWebhookUrl = `${webhookUrl.replace(/\/+$/, '')}/${this.id}`;
        const res = await fetch(`https://api.telegram.org/bot${this.token}/setWebhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: fullWebhookUrl, drop_pending_updates: false }),
        });
        const data = await res.json();
        if (!data.ok) {
          throw new Error(data.description || 'Webhook registration failed');
        }
        this.currentMode = 'webhook';
        this.webhookUrl = fullWebhookUrl;
        this.addLog('success', `[${this.label}] ওয়েবহুক রেজিস্টার সম্পন্ন: ${fullWebhookUrl}`);
        return { success: true, message: `${this.label} ওয়েবহুক সফলভাবে সেট করা হয়েছে!` };
      } catch (err: any) {
        this.addLog('error', `[${this.label}] ওয়েবহুক ত্রুটি: ${err.message}`);
        return { success: false, message: `ওয়েবহুক ব্যর্থ: ${err.message}` };
      }
    } else {
      try {
        await fetch(`https://api.telegram.org/bot${this.token}/deleteWebhook`);
      } catch {}
      this.currentMode = 'polling';
      this.webhookUrl = '';
      this.startPolling();
      this.addLog('info', `[${this.label}] মোড পরিবর্তন: লং পোলিং সক্রিয় করা হয়েছে।`);
      return { success: true, message: `${this.label} লং পোলিং মোডে পরিবর্তন করা হয়েছে।` };
    }
  }

  private enqueueUpdate(update: any) {
    const chatId: number =
      update.message?.chat?.id ||
      update.callback_query?.message?.chat?.id ||
      0;

    const prev = this.chatQueues.get(chatId) || Promise.resolve();
    const next = prev
      .then(() => this.handleUpdate(update))
      .catch(() => {})
      .finally(() => {
        if (this.chatQueues.get(chatId) === next) {
          this.chatQueues.delete(chatId);
        }
      });

    this.chatQueues.set(chatId, next);
  }

  private async pollLoop(gen: number) {
    // Clear any active webhook before long polling starts
    try {
      await fetch(`${this.apiBaseUrl}/bot${this.token}/deleteWebhook?drop_pending_updates=false`, {
        signal: this.pollAbortController?.signal,
      });
    } catch {}

    while (this.isPolling && this.token && gen === this.pollGeneration) {
      try {
        const offsetParam = this.lastUpdateId > 0 ? `offset=${this.lastUpdateId + 1}&` : '';
        const url = `${this.apiBaseUrl}/bot${this.token}/getUpdates?${offsetParam}timeout=25`;
        const res = await fetch(url, {
          signal: this.pollAbortController?.signal,
        });

        if (gen !== this.pollGeneration || !this.isPolling) break;

        if (!res.ok) {
          this.consecutiveErrors++;
          if (res.status === 409) {
            if (this.consecutiveErrors === 1 || this.consecutiveErrors % 5 === 0) {
              this.addLog(
                'warn',
                `[${this.label}] একই বট টোকেনে অন্য জায়গা থেকেও পোলিং চলছে (409 Conflict)। ৫ সেকেন্ড অপেক্ষা করা হচ্ছে...`
              );
            }
            await new Promise((r) => setTimeout(r, 5000));
            continue;
          }
          await new Promise((r) => setTimeout(r, Math.min(3000 * this.consecutiveErrors, 15000)));
          continue;
        }

        const data = await res.json();
        if (gen !== this.pollGeneration || !this.isPolling) break;

        if (data.ok && Array.isArray(data.result) && data.result.length > 0) {
          this.consecutiveErrors = 0;

          let maxId = this.lastUpdateId;
          const freshUpdates: any[] = [];
          for (const update of data.result) {
            if (typeof update.update_id === 'number') {
              if (update.update_id > maxId) maxId = update.update_id;
              if (!this.processedUpdateIds.has(update.update_id)) {
                this.processedUpdateIds.add(update.update_id);
                freshUpdates.push(update);
              }
            }
          }
          this.lastUpdateId = maxId;

          if (this.processedUpdateIds.size > 500) {
            const iter = this.processedUpdateIds.values();
            for (let i = 0; i < 200; i++) {
              const val = iter.next().value;
              if (val !== undefined) this.processedUpdateIds.delete(val);
            }
          }

          for (const update of freshUpdates) {
            this.enqueueUpdate(update);
          }
        } else {
          this.consecutiveErrors = 0;
        }
      } catch (err: any) {
        if (err.name === 'AbortError' || !this.isPolling || gen !== this.pollGeneration) {
          break;
        }
        this.consecutiveErrors++;
        const backoffMs = Math.min(2000 * Math.pow(1.5, this.consecutiveErrors), 20000);
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
  }

  public async handleUpdate(update: any) {
    try {
      if (update.message) {
        await this.handleMessage(update.message);
      } else if (update.callback_query) {
        await this.handleCallbackQuery(update.callback_query);
      }
    } catch (err: any) {
      this.addLog('error', `[${this.label}] আপডেট হ্যান্ডলিং ত্রুটি: ${err.message}`);
      firebaseService.log('error', `handleUpdate [${this.label}]: ${err.message}`, 'telegram_bot').catch(() => {});
    }
  }

  private getSession(chatId: number): UserSession {
    if (!this.sessions.has(chatId)) {
      this.sessions.set(chatId, { lastActivity: Date.now(), state: 'IDLE' });
    }
    const s = this.sessions.get(chatId)!;
    s.lastActivity = Date.now();
    return s;
  }

  private async handleMessage(msg: any) {
    const chatId = msg.chat?.id;
    if (!chatId) return;

    const fromUser = msg.from?.username ? `@${msg.from.username}` : (msg.from?.first_name || 'প্রিয় বন্ধু');
    const rawText = (msg.text || '').trim();
    const caption = (msg.caption || '').trim();
    const session = this.getSession(chatId);

    // Track user into Firebase
    const userIdStr = String(msg.from?.id || chatId);
    firebaseService.trackUser({
      userId: userIdStr,
      chatId: String(chatId),
      username: msg.from?.username || '',
      firstName: msg.from?.first_name || '',
    }).catch(() => {});

    // Check if user is blocked
    try {
      const allUsers = await firebaseService.getAllUsers();
      const userRecord = allUsers.find((u) => u.userId === userIdStr);
      if (userRecord && (userRecord.isBlocked || userRecord.status === 'blocked')) {
        await this.sendMessage(chatId, {
          text: '❌ <b>আপনার অ্যাকাউন্টটি অ্যাডমিন কর্তৃক ব্লক করা হয়েছে।</b>\n\nআপনি বর্তমানে এই বট ব্যবহার করতে পারবেন না।',
          parse_mode: 'HTML',
        });
        return;
      }
    } catch {}

    // Check maintenance mode
    const botConfig = await firebaseService.getBotConfig();
    if (botConfig.maintenanceMode && rawText !== '/status') {
      await this.sendMessage(chatId, {
        text: `🛠️ **মেইনটেন্যান্স অ্যালার্ট**\n\n${botConfig.maintenanceMessage || 'বটটি সাময়িক রক্ষণাবেক্ষণের জন্য স্থগিত রাখা হয়েছে।'}\n\nঅনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।`,
      });
      return;
    }

    // Dedicated Website Upload & Link Maker Bot (Bot 3)
    if (this.id === 'bot3') {
      await this.handleHostingBotMessage(msg, chatId, fromUser, rawText, caption);
      return;
    }

    // Dedicated APK File to Code Downloader Bot (Bot 4)
    if (this.id === 'bot4') {
      await this.handleApkExtractorBotMessage(msg, chatId, fromUser, rawText);
      return;
    }

    // Dedicated SAKIB AI PRO Bot (Bot 5)
    if (this.id === 'bot5') {
      await this.handleAiProBotMessage(msg, chatId, fromUser, rawText, caption);
      return;
    }

    // Dedicated AI Media Bot (Bot 6)
    if (this.id === 'bot6') {
      await this.handleAiMediaBotMessage(msg, chatId, fromUser, rawText, caption);
      return;
    }

    // 1. Command /start
    if (rawText === '/start' || rawText.startsWith('/start ')) {
      this.addLog('info', `[${this.label}] /start দিয়েছেন ${fromUser}`);
      await this.sendWelcomeMessage(chatId, fromUser);
      return;
    }

    // 2. Command /help
    if (rawText === '/help' || rawText.startsWith('/help ')) {
      this.addLog('info', `[${this.label}] /help চেয়েছেন ${fromUser}`);
      await this.sendHelpMessage(chatId);
      return;
    }

    // 3. Command /status
    if (rawText === '/status') {
      this.addLog('info', `[${this.label}] /status চেক করেছেন ${fromUser}`);
      await this.sendStatusMessage(chatId);
      return;
    }

    // 4. Command /reset
    if (rawText === '/reset') {
      session.customName = undefined;
      session.customIconBuffer = undefined;
      session.pendingUrl = undefined;
      session.pendingFile = undefined;
      session.state = 'IDLE';
      this.addLog('info', `[${this.label}] ${fromUser} কাস্টম সেটিংস রিসেট করেছেন`);
      await this.sendMessage(chatId, {
        text: '🔄 **আপনার সেভ করা কাস্টম নাম, ছবি ও লিংক রিসেট করা হয়েছে!**\n\nএবার নতুন যেকোনো সাইট লিংক, ছবি বা ফাইল পাঠালে নতুন করে কনফিগার হবে।',
      });
      return;
    }

    // 5. Command /name <Custom App Name>
    if (rawText.startsWith('/name') || rawText.startsWith('/name ')) {
      const parts = rawText.split(/\s+/);
      parts.shift();
      const customName = parts.join(' ').trim();
      if (!customName) {
        await this.sendMessage(chatId, {
          text: '⚠️ **অ্যাপের নাম লিখতে হবে!**\n\nউদাহরণ:\n`/name SK SAKIB GAMING`\nঅথবা\n`/name আমার ফেসবুক`',
        });
        return;
      }
      session.customName = customName;
      session.state = 'IDLE';
      this.addLog('info', `[${this.label}] ${fromUser} অ্যাপের নাম সেট করেছেন: ${customName}`);
      await this.sendNameUpdatedCard(chatId, customName);
      return;
    }

    // 6. Command /icon
    if (rawText === '/icon') {
      session.state = 'AWAITING_PHOTO';
      await this.sendMessage(chatId, {
        text: `🖼️ **অ্যাপের ছবি (লোগো) সেট করার নিয়ম:**\n\n` +
          `সরাসরি আপনার পছন্দের যেকোনো ছবি ফোনের গ্যালারি থেকে এই চ্যাটে পাঠিয়ে দিন।\n\n` +
          `সেই ছবিটি আপনার তৈরি করা অ্যাপের প্রধান আইকন/লোগো হিসেবে যুক্ত হয়ে যাবে!`,
      });
      return;
    }

    // 7. Command /build
    if (rawText === '/build') {
      if (session.pendingUrl) {
        await this.startUrlBuild(chatId, fromUser, session.pendingUrl);
        return;
      } else if (session.pendingFile) {
        await this.startFileBuild(chatId, fromUser, session.pendingFile);
        return;
      } else {
        await this.sendMessage(chatId, {
          text: '⚠️ **কোনো ওয়েবসাইট লিংক বা ফাইল দেওয়া হয়নি!**\n\nআগে যেকোনো ওয়েবসাইট লিংক (যেমন: `https://facebook.com`) অথবা `.html/.zip` ফাইল পাঠান।',
        });
        return;
      }
    }

    // 8. Handle PHOTO Upload
    if (msg.photo && Array.isArray(msg.photo) && msg.photo.length > 0) {
      await this.handlePhotoUpload(chatId, fromUser, msg.photo, caption);
      return;
    }

    // 9. Handle DOCUMENT Upload (HTML or ZIP)
    if (msg.document) {
      await this.handleDocumentUpload(chatId, fromUser, msg.document, caption);
      return;
    }

    // 10. Handle Website URL in Text (short links OR long links) - Immediately convert and build APK!
    const extracted = extractUrlFromText(rawText);
    if (extracted) {
      const detectedUrl = extracted.url;
      const inlineName = extracted.remainingText;

      session.pendingUrl = detectedUrl;
      session.pendingFile = undefined;
      session.state = 'IDLE';

      if (inlineName.length >= 2) {
        session.customName = inlineName;
      }

      this.addLog('info', `[${this.label}] ${fromUser} থেকে ওয়েবসাইট লিংক পাওয়া গেছে: ${detectedUrl} -> সরাসরি APK তৈরি শুরু`);
      await this.startUrlBuild(chatId, fromUser, detectedUrl, session.customName);
      return;
    }

    // 11. Handle Name Setting via Plain Text
    if (rawText.length >= 1) {
      const cleanText = rawText
        .replace(/^(এপের\s*নাম|অ্যাপের\s*নাম|নাম|এপ\s*নাম|app\s*name)[\s।:—\-–]+/i, '')
        .trim();

      const finalName = cleanText || rawText;
      session.customName = finalName;
      session.state = 'IDLE';
      this.addLog('info', `[${this.label}] ${fromUser} অ্যাপের নাম সেট করেছেন: ${finalName}`);

      await this.sendNameUpdatedCard(chatId, finalName);
      return;
    }

    // 12. Fallback
    await this.sendWelcomeMessage(chatId, fromUser);
  }

  private async sendSiteConfigPrompt(chatId: number, url: string) {
    const session = this.getSession(chatId);

    let defaultName = session.customName;
    if (!defaultName) {
      try {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./, '');
        const hostFirst = host.split('.')[0] || 'App';
        defaultName = hostFirst.charAt(0).toUpperCase() + hostFirst.slice(1);
      } catch {
        defaultName = 'Web App';
      }
    }

    const hasPhoto = Boolean(session.customIconBuffer);

    const messageText = `🌐 **ওয়েবসাইট লিংক গ্রহণ করা হয়েছে:**\n🔗 \`${url}\`\n\n` +
      `📱 **আপনার Android APK সেটিংস:**\n` +
      `🏷️ **১. এপের নাম:** **${session.customName || defaultName}**\n` +
      `🖼️ **২. এপের ছবি:** **${hasPhoto ? '✅ আপনার পছন্দের ছবি সেট করা আছে' : '❌ কোনো ছবি দেওয়া হয়নি (ডিফল্ট লোগো)'}**\n\n` +
      `👇 **আপনি কি নাম বা ছবি পরিবর্তন করতে চান?**\n` +
      `• নাম পরিবর্তন করতে: মেসেজে নাম লিখে পাঠান (যেমন: \`SK SAKIB\`)\n` +
      `• ছবি পরিবর্তন করতে: গ্যালারি থেকে যেকোনো ছবি সেন্ড করুন\n` +
      `• অথবা সরাসরি নিচের বাটনে চাপুন:`;

    const inlineKeyboard: any[][] = [
      [
        { text: '✏️ এপের নাম পরিবর্তন', callback_data: 'btn_set_name' },
        { text: '🖼️ এপের ছবি পাঠান', callback_data: 'btn_set_icon' },
      ],
      [
        { text: '🚀 এই নাম ও ছবি দিয়ে এখনই APK তৈরি করুন', callback_data: 'btn_build_now' },
      ],
    ];

    await this.sendMessage(chatId, {
      text: messageText,
      reply_markup: { inline_keyboard: inlineKeyboard },
    });
  }

  private async sendNameUpdatedCard(chatId: number, name: string) {
    const session = this.getSession(chatId);
    const hasPhoto = Boolean(session.customIconBuffer);
    const hasUrl = Boolean(session.pendingUrl);
    const hasFile = Boolean(session.pendingFile);

    let text = `🏷️ **এপের নাম সফলভাবে সেট করা হয়েছে:**\n**"${name}"**\n\n` +
      `🖼️ **এপের ছবি:** ${hasPhoto ? '✅ আপনার ছবি সেট করা আছে' : '❌ কোনো ছবি দেওয়া হয়নি'}\n` +
      (hasUrl ? `🌐 **ওয়েবসাইট:** \`${session.pendingUrl}\`\n\n` : hasFile ? `📦 **ফাইল:** \`${session.pendingFile?.fileName}\`\n\n` : '\n');

    const inlineKeyboard: any[][] = [];

    if (hasUrl || hasFile) {
      text += `👇 আপনি কি এখনই এই নাম দিয়ে APK তৈরি করতে চান?`;
      inlineKeyboard.push([
        { text: `🚀 "${name}" নামে এখনই APK তৈরি করুন`, callback_data: 'btn_build_now' },
      ]);
      inlineKeyboard.push([
        { text: '🖼️ এপের ছবি পরিবর্তন করুন', callback_data: 'btn_set_icon' },
      ]);
    } else {
      text += `📱 এবার আপনার **ওয়েবসাইট লিংক** পাঠান (যেমন: \`https://facebook.com\`) অথবা **HTML/ZIP ফাইল** দিন, এই নামে সরাসরি APK তৈরি হবে!`;
      inlineKeyboard.push([
        { text: '🖼️ এপের ছবি সেট করুন', callback_data: 'btn_set_icon' },
      ]);
    }

    await this.sendMessage(chatId, {
      text,
      reply_markup: { inline_keyboard: inlineKeyboard },
    });
  }

  private async handleCallbackQuery(cq: any) {
    const chatId = cq.message?.chat?.id;
    const data = cq.data;
    if (!chatId) return;

    try {
      await fetch(`https://api.telegram.org/bot${this.token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: cq.id }),
      });
    } catch {}

    const session = this.getSession(chatId);
    const fromUser = cq.from?.username ? `@${cq.from.username}` : (cq.from?.first_name || 'প্রিয় বন্ধু');

    if (this.id === 'bot3' || (typeof data === 'string' && data.startsWith('h_'))) {
      await this.handleHostingBotCallback(chatId, fromUser, data || '');
      return;
    }

    if (this.id === 'bot4' || (typeof data === 'string' && data.startsWith('c_'))) {
      await this.handleApkExtractorCallback(chatId, fromUser, data || '');
      return;
    }

    if (this.id === 'bot5' || (typeof data === 'string' && data.startsWith('ai_'))) {
      await this.handleAiProBotCallback(chatId, fromUser, data || '');
      return;
    }

    if (this.id === 'bot6' || (typeof data === 'string' && data.startsWith('med_'))) {
      await this.handleAiMediaBotCallback(chatId, fromUser, data || '');
      return;
    }

    if (data === 'btn_set_name') {
      session.state = 'AWAITING_NAME';
      await this.sendMessage(chatId, {
        text: `✍️ **এপের নাম লিখতে:**\n\nআপনার পছন্দের নামটি লিখে সরাসরি এই চ্যাটে মেসেজ পাঠান (যেমন: "SK SAKIB GAMING" বা "আমার ফেসবুক")। সাথে সাথে এপের নাম সেট হয়ে যাবে!`,
      });
    } else if (data === 'btn_set_icon' || data === 'cmd_icon') {
      session.state = 'AWAITING_PHOTO';
      await this.sendMessage(chatId, {
        text: `🖼️ **এপের ছবি সেট করতে:**\n\nআপনার ফোনের গ্যালারি থেকে যেকোনো ছবি সরাসরি এই চ্যাটে পাঠিয়ে দিন। সেই ছবি আপনার অ্যাপের প্রধান আইকন/লোগো হয়ে যাবে!`,
      });
    } else if (data === 'btn_build_now') {
      if (session.pendingUrl) {
        await this.startUrlBuild(chatId, fromUser, session.pendingUrl);
      } else if (session.pendingFile) {
        await this.startFileBuild(chatId, fromUser, session.pendingFile);
      } else {
        await this.sendMessage(chatId, {
          text: `⚠️ **কোনো সাইট লিংক পাওয়া যায়নি!**\nঅনুগ্রহ করে প্রথমে যেকোনো ওয়েবসাইট লিংক পাঠান (যেমন: \`https://facebook.com\`)।`,
        });
      }
    } else if (data === 'cmd_help') {
      await this.sendHelpMessage(chatId);
    } else if (data === 'cmd_status') {
      await this.sendStatusMessage(chatId);
    } else if (data === 'cmd_reset') {
      session.customName = undefined;
      session.customIconBuffer = undefined;
      session.pendingUrl = undefined;
      session.pendingFile = undefined;
      session.state = 'IDLE';
      await this.sendMessage(chatId, { text: '🔄 কাস্টম সেটিংস রিসেট করা হয়েছে!' });
    }
  }

  // ================= BOT 3: WEBSITE UPLOAD & LINK MAKER HANDLERS =================

  private buildHostingMenuKeyboard() {
    return {
      inline_keyboard: [
        [
          { text: '📤 সাইট আপলোড (.html / .zip)', callback_data: 'h_upload_guide' },
          { text: '📋 আমার সব ওয়েবসাইট', callback_data: 'h_list' },
        ],
        [
          { text: '✏️ নাম / লিংক পাল্টান', callback_data: 'h_pick_rename' },
          { text: '🔗 Custom URL পাল্টান', callback_data: 'h_pick_slug' },
        ],
        [
          { text: '⚡ Short Link তৈরি', callback_data: 'h_pick_short' },
          { text: '📁 ফাইল ZIP ডাউনলোড', callback_data: 'h_pick_dl' },
        ],
        [
          { text: '🗑️ ওয়েবসাইট ডিলিট', callback_data: 'h_pick_del' },
          { text: '📊 স্ট্যাটাস (/status)', callback_data: 'h_status' },
        ],
      ],
    };
  }

  private buildSiteActionKeyboard(site: HostedWebsite) {
    return {
      inline_keyboard: [
        [
          { text: '🌍 Open Live Website', url: site.liveUrl },
          { text: '🔗 Open Custom Link', url: site.customUrl },
        ],
        [
          { text: '✏️ Edit Link Name', callback_data: `h_rename:${site.id}` },
          { text: '🔗 Change Custom URL', callback_data: `h_slug:${site.id}` },
        ],
        [
          { text: '⚡ Create Short Link', callback_data: `h_short:${site.id}` },
          { text: '📁 Download Files', callback_data: `h_dl:${site.id}` },
        ],
        [
          { text: '🗑️ Delete Website', callback_data: `h_del:${site.id}` },
          { text: '📋 সব ওয়েবসাইট', callback_data: 'h_list' },
        ],
      ],
    };
  }

  private async sendHostingWelcome(chatId: number, fromUser: string) {
    const baseOrigin = hostingService.getPublicBaseOrigin();
    const sitesCount = hostingService.getAllSites(baseOrigin).length;
    const text =
      `🌐 <b>Website Upload &amp; Link Maker Bot</b> (${escapeTgHtml(this.label)})\n\n` +
      `👋 স্বাগতম <b>${escapeTgHtml(fromUser)}</b>!\n` +
      `এই ৩ নম্বর বটের ভেতর থেকেই আপনি ওয়েবসাইট আপলোড, লাইভ হোস্টিং, কাস্টম লিংক (যেমন <code>sakib.com</code>) ও শর্ট লিংক ম্যানেজ করতে পারবেন।\n\n` +
      `🚀 <b>কীভাবে ব্যবহার করবেন?</b>\n` +
      `১. সরাসরি চ্যাটে যেকোনো <code>index.html</code> অথবা ওয়েবসাইট <code>.zip</code> ফাইল পাঠান।\n` +
      `২. চাইলে ফাইলের ক্যাপশনে পছন্দের নাম/লিংক (যেমন <code>sakib.com</code>) লিখে দিন।\n` +
      `৩. আপলোড শেষেই <b>Live URL</b>, <b>Custom URL</b> এবং <b>Short Link</b> পেয়ে যাবেন!\n\n` +
      `📦 বর্তমানে মোট লাইভ ওয়েবসাইট: <b>${sitesCount} টি</b>\n` +
      `👇 নিচের বাটনগুলো থেকে যেকোনো ফিচার ব্যবহার করুন:`;

    await this.sendMessage(chatId, {
      text,
      parse_mode: 'HTML',
      reply_markup: this.buildHostingMenuKeyboard(),
    });
  }

  private async sendHostedSiteCard(chatId: number, site: HostedWebsite, headerNote = '🌐 <b>ওয়েবসাইট বিস্তারিত</b>') {
    const text =
      `${headerNote}\n\n` +
      `🏷️ <b>নাম:</b> ${escapeTgHtml(site.name)}\n` +
      `📄 <b>মূল ফাইল:</b> <code>${escapeTgHtml(site.originalFileName)}</code> (${site.fileCount} ফাইল, ${formatBytes(site.totalSizeBytes)})\n` +
      `👁️ <b>মোট ভিজিট:</b> ${site.visits || 0}\n` +
      `☁️ <b>হোস্টিং:</b> ${site.cloudflareUrl ? 'Cloudflare Pages + Live' : 'Server Public Live'}\n\n` +
      `🌍 <b>Live URL:</b>\n${escapeTgHtml(site.liveUrl)}\n\n` +
      `🔗 <b>Custom URL:</b>\n${escapeTgHtml(site.customUrl)}\n\n` +
      `⚡ <b>Short Link:</b>\n${escapeTgHtml(site.shortUrl)}`;

    await this.sendMessage(chatId, {
      text,
      parse_mode: 'HTML',
      reply_markup: this.buildSiteActionKeyboard(site),
    });
  }

  private async sendHostedSitesList(chatId: number) {
    const baseOrigin = hostingService.getPublicBaseOrigin();
    const sites = hostingService.getAllSites(baseOrigin);

    if (sites.length === 0) {
      await this.sendMessage(chatId, {
        text: `📭 <b>এখনো কোনো ওয়েবসাইট আপলোড করা হয়নি!</b>\n\nসরাসরি চ্যাটে একটি <code>index.html</code> বা ওয়েবসাইট <code>.zip</code> ফাইল পাঠালে সাথে সাথে পাবলিক লাইভ হয়ে যাবে।`,
        parse_mode: 'HTML',
        reply_markup: this.buildHostingMenuKeyboard(),
      });
      return;
    }

    const lines = sites.slice(0, 10).map((s, idx) =>
      `${idx + 1}. <b>${escapeTgHtml(s.name)}</b> (/${escapeTgHtml(s.slug)})\n   🔗 ${escapeTgHtml(s.customUrl)}\n   ⚡ ${escapeTgHtml(s.shortUrl)}`
    );

    const buttons = sites.slice(0, 8).map((s) => [
      { text: `🌐 ${s.name} (/${s.slug})`, callback_data: `h_view:${s.id}` },
    ]);
    buttons.push([
      { text: '📤 নতুন সাইট আপলোড', callback_data: 'h_upload_guide' },
      { text: '🏠 মূল মেনু', callback_data: 'h_menu' },
    ]);

    await this.sendMessage(chatId, {
      text: `📋 <b>আপলোডকৃত ওয়েবসাইট তালিকা (${sites.length} টি)</b>\n\nযেকোনো সাইটের লিংক পরিবর্তন, ভিউ, ডাউনলোড বা ডিলিট করতে নিচের নামের উপর ট্যাপ করুন:\n\n${lines.join('\n\n')}`,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: buttons },
    });
  }

  private async sendHostingSitePicker(
    chatId: number,
    actionPrefix: 'h_rename' | 'h_slug' | 'h_short' | 'h_dl' | 'h_del',
    title: string
  ) {
    const baseOrigin = hostingService.getPublicBaseOrigin();
    const sites = hostingService.getAllSites(baseOrigin);

    if (sites.length === 0) {
      await this.sendMessage(chatId, {
        text: `📭 এখনো কোনো ওয়েবসাইট নেই! আগে একটি <code>index.html</code> বা <code>.zip</code> ফাইল আপলোড করুন।`,
        parse_mode: 'HTML',
        reply_markup: this.buildHostingMenuKeyboard(),
      });
      return;
    }

    const buttons = sites.slice(0, 10).map((s) => [
      { text: `${s.name} — /${s.slug}`, callback_data: `${actionPrefix}:${s.id}` },
    ]);
    buttons.push([{ text: '⬅️ মূল মেনুতে ফিরুন', callback_data: 'h_menu' }]);

    await this.sendMessage(chatId, {
      text: `${title}\n\nনিচের তালিকা থেকে ওয়েবসাইট নির্বাচন করুন:`,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: buttons },
    });
  }

  private async handleHostingBotMessage(
    msg: any,
    chatId: number,
    fromUser: string,
    rawText: string,
    caption: string
  ) {
    const session = this.getSession(chatId);
    const baseOrigin = hostingService.getPublicBaseOrigin();

    if (rawText === '/start' || rawText.startsWith('/start ') || rawText === '/menu') {
      session.hostingState = 'IDLE';
      session.targetSiteId = undefined;
      this.addLog('info', `[${this.label}] /start দিয়েছেন ${fromUser}`);
      await this.sendHostingWelcome(chatId, fromUser);
      return;
    }

    if (rawText === '/help' || rawText.startsWith('/help ')) {
      await this.sendMessage(chatId, {
        text:
          `📖 <b>Website Upload &amp; Link Maker — ব্যবহার নির্দেশিকা</b>\n\n` +
          `১. <b>ফাইল আপলোড:</b> সরাসরি <code>index.html</code> অথবা সম্পূর্ণ ওয়েবসাইট <code>.zip</code> ফাইল চ্যাটে পাঠান।\n` +
          `২. <b>স্বয়ংক্রিয় হোস্টিং:</b> ZIP হলে অটো Extract হয়ে সাথে সাথে Live URL তৈরি হবে।\n` +
          `৩. <b>কাস্টম নাম ও ডট সাপোর্ট:</b> কাস্টম লিংকে <code>sakib.com</code> বা <code>my-site</code> দিতে পারবেন।\n` +
          `৪. <b>ম্যানেজমেন্ট কমান্ড:</b>\n` +
          `• /sites — সব ওয়েবসাইটের তালিকা\n` +
          `• /status — সার্ভার ও হোস্টিং স্ট্যাটাস\n` +
          `• /cancel — চলমান এডিট বাতিল করুন`,
        parse_mode: 'HTML',
        reply_markup: this.buildHostingMenuKeyboard(),
      });
      return;
    }

    if (rawText === '/status') {
      const sites = hostingService.getAllSites(baseOrigin);
      const cf = hostingService.getCloudflareStatus();
      const totalViews = sites.reduce((acc, s) => acc + (s.visits || 0), 0);
      await this.sendMessage(chatId, {
        text:
          `📊 <b>Website Hosting Bot স্ট্যাটাস</b> (${escapeTgHtml(this.label)})\n\n` +
          `🟢 <b>বট:</b> @${escapeTgHtml(this.botInfo?.username || 'bot')} (Online)\n` +
          `🌐 <b>মোট লাইভ ওয়েবসাইট:</b> ${sites.length} টি\n` +
          `👁️ <b>মোট ভিজিট:</b> ${totalViews}\n` +
          `☁️ <b>Cloudflare Pages:</b> ${cf.configured ? 'সংযুক্ত (Active)' : 'সার্ভার লাইভ মোড'}`,
        parse_mode: 'HTML',
        reply_markup: this.buildHostingMenuKeyboard(),
      });
      return;
    }

    if (rawText === '/sites' || rawText === '/links') {
      session.hostingState = 'IDLE';
      await this.sendHostedSitesList(chatId);
      return;
    }

    if (rawText === '/cancel' || rawText === '/reset') {
      session.hostingState = 'IDLE';
      session.targetSiteId = undefined;
      await this.sendMessage(chatId, {
        text: '🔄 চলমান কাজ বাতিল করা হয়েছে।',
        parse_mode: 'HTML',
        reply_markup: this.buildHostingMenuKeyboard(),
      });
      return;
    }

    // Document Upload (.html or .zip) -> Instant Live Hosting!
    if (msg.document) {
      const doc = msg.document;
      const fileName = doc.file_name || 'index.html';
      const lowerName = fileName.toLowerCase();
      if (!lowerName.endsWith('.html') && !lowerName.endsWith('.htm') && !lowerName.endsWith('.zip')) {
        await this.sendMessage(chatId, {
          text: `❌ <b>অসমর্থিত ফাইল!</b>\nআপনি পাঠিয়েছেন: <code>${escapeTgHtml(fileName)}</code>\nঅনুগ্রহ করে <code>index.html</code> অথবা ওয়েবসাইট <code>.zip</code> ফাইল পাঠান।`,
          parse_mode: 'HTML',
        });
        return;
      }

      const noticeMsg = await this.sendMessage(chatId, {
        text: `⏳ <b>ফাইল ডাউনলোড ও অটো-Extract হচ্ছে...</b>\n📄 <code>${escapeTgHtml(fileName)}</code>`,
        parse_mode: 'HTML',
      });
      const statusMsgId = noticeMsg?.result?.message_id;

      try {
        const fileInfoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${doc.file_id}`);
        const fileInfoData = await fileInfoRes.json();
        if (!fileInfoData.ok || !fileInfoData.result?.file_path) {
          throw new Error('Telegram থেকে ফাইল ডাউনলোড করা যায়নি।');
        }
        const downloadUrl = `https://api.telegram.org/file/bot${this.token}/${fileInfoData.result.file_path}`;
        const fileRes = await fetch(downloadUrl);
        if (!fileRes.ok) throw new Error('ফাইল ডাউনলোড ব্যর্থ হয়েছে।');

        const fileBuffer = Buffer.from(await fileRes.arrayBuffer());
        const captionClean = caption ? caption.trim() : '';

        const hosted = await hostingService.uploadAndHostWebsite({
          fileBuffer,
          originalFileName: fileName,
          name: captionClean || undefined,
          customSlug: captionClean || undefined,
          deployToCloudflare: true,
          baseOrigin,
        });

        this.totalBuilds++;
        session.hostingState = 'IDLE';
        session.targetSiteId = hosted.id;
        this.addLog('success', `[${this.label}] ${fromUser} ওয়েবসাইট লাইভ করেছেন: ${hosted.name} -> /${hosted.slug}`);

        if (statusMsgId) {
          await fetch(`https://api.telegram.org/bot${this.token}/deleteMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, message_id: statusMsgId }),
          }).catch(() => {});
        }

        await this.sendHostedSiteCard(chatId, hosted, '🎉 <b>আপনার ওয়েবসাইট সফলভাবে পাবলিক লাইভ হয়েছে!</b>');
      } catch (err: any) {
        this.addLog('error', `[${this.label}] ওয়েবসাইট আপলোড ব্যর্থ: ${err.message}`);
        await this.sendMessage(chatId, {
          text: `❌ <b>হোস্টিং ব্যর্থ হয়েছে:</b> ${escapeTgHtml(err.message)}`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    // Handle active rename / custom slug / short code text prompt
    if (session.targetSiteId && session.hostingState && session.hostingState !== 'IDLE' && rawText) {
      const targetId = session.targetSiteId;
      try {
        let updated: HostedWebsite;
        if (session.hostingState === 'AWAITING_SITE_RENAME') {
          const derived = previewHostingSlug(rawText);
          updated = await hostingService.updateWebsiteLinks(
            targetId,
            {
              name: rawText.trim(),
              ...(derived.length >= 2 ? { slug: derived } : {}),
            },
            baseOrigin
          );
          session.hostingState = 'IDLE';
          await this.sendHostedSiteCard(chatId, updated, '✅ <b>ওয়েবসাইটের নাম ও লিংক আপডেট হয়েছে!</b>');
        } else if (session.hostingState === 'AWAITING_SITE_SLUG') {
          updated = await hostingService.updateWebsiteLinks(
            targetId,
            { slug: rawText.trim() },
            baseOrigin
          );
          session.hostingState = 'IDLE';
          await this.sendHostedSiteCard(chatId, updated, '✅ <b>নতুন Custom URL লিংক সেট হয়েছে!</b>');
        } else if (session.hostingState === 'AWAITING_SITE_SHORT') {
          updated = await hostingService.updateWebsiteLinks(
            targetId,
            { shortCode: rawText.trim() },
            baseOrigin
          );
          session.hostingState = 'IDLE';
          await this.sendHostedSiteCard(chatId, updated, '⚡ <b>নতুন Short Link তৈরি হয়েছে!</b>');
        }
      } catch (err: any) {
        await this.sendMessage(chatId, {
          text: `⚠️ <b>আপডেট করা যায়নি:</b> ${escapeTgHtml(err.message)}\n\nআবার সঠিক নাম লিখুন অথবা বাতিল করতে /cancel লিখুন।`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    // If idle in Bot 3 and user sends a website link (short or long), also build APK directly!
    const extracted = extractUrlFromText(rawText);
    if (extracted) {
      const detectedUrl = extracted.url;
      const inlineName = extracted.remainingText;
      session.pendingUrl = detectedUrl;
      session.pendingFile = undefined;
      if (inlineName.length >= 2) {
        session.customName = inlineName;
      }
      this.addLog('info', `[${this.label}] ${fromUser} থেকে ওয়েবসাইট লিংক পাওয়া গেছে: ${detectedUrl} -> APK তৈরি শুরু`);
      await this.startUrlBuild(chatId, fromUser, detectedUrl, session.customName);
      return;
    }

    // Default helpful response in Bot 3
    await this.sendHostingWelcome(chatId, fromUser);
  }

  private async handleHostingBotCallback(chatId: number, fromUser: string, data: string) {
    const session = this.getSession(chatId);
    const baseOrigin = hostingService.getPublicBaseOrigin();

    if (data === 'h_menu' || data === 'h_cancel') {
      session.hostingState = 'IDLE';
      session.targetSiteId = undefined;
      await this.sendHostingWelcome(chatId, fromUser);
      return;
    }

    if (data === 'h_upload_guide') {
      session.hostingState = 'AWAITING_UPLOAD';
      await this.sendMessage(chatId, {
        text:
          `📤 <b>নতুন ওয়েবসাইট আপলোড করতে:</b>\n\n` +
          `এখনই এই চ্যাটে আপনার <code>index.html</code> অথবা সম্পূর্ণ ওয়েবসাইট <code>.zip</code> ফাইল পাঠান।\n\n` +
          `💡 <i>টিপস:</i> ফাইল পাঠানোর সময় Caption-এ <code>sakib.com</code> লিখলে সরাসরি সেই নামেই লিংক তৈরি হবে!`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [[{ text: '🏠 মূল মেনু', callback_data: 'h_menu' }]],
        },
      });
      return;
    }

    if (data === 'h_list') {
      await this.sendHostedSitesList(chatId);
      return;
    }

    if (data === 'h_status') {
      const sites = hostingService.getAllSites(baseOrigin);
      const cf = hostingService.getCloudflareStatus();
      const totalViews = sites.reduce((acc, s) => acc + (s.visits || 0), 0);
      await this.sendMessage(chatId, {
        text:
          `📊 <b>Website Hosting Bot স্ট্যাটাস</b>\n\n` +
          `🟢 <b>অবস্থা:</b> অনলাইন ও সক্রিয়\n` +
          `🌐 <b>মোট ওয়েবসাইট:</b> ${sites.length} টি\n` +
          `👁️ <b>মোট ভিজিট:</b> ${totalViews}\n` +
          `☁️ <b>Cloudflare Pages:</b> ${cf.configured ? 'সংযুক্ত' : 'সার্ভার মোড'}`,
        parse_mode: 'HTML',
        reply_markup: this.buildHostingMenuKeyboard(),
      });
      return;
    }

    if (data === 'h_pick_rename') {
      await this.sendHostingSitePicker(chatId, 'h_rename', '✏️ <b>কোন ওয়েবসাইটের নাম ও লিংক পাল্টাবেন?</b>');
      return;
    }
    if (data === 'h_pick_slug') {
      await this.sendHostingSitePicker(chatId, 'h_slug', '🔗 <b>কোন ওয়েবসাইটের Custom URL পাল্টাবেন?</b>');
      return;
    }
    if (data === 'h_pick_short') {
      await this.sendHostingSitePicker(chatId, 'h_short', '⚡ <b>কোন ওয়েবসাইটের Short Link বানাবেন?</b>');
      return;
    }
    if (data === 'h_pick_dl') {
      await this.sendHostingSitePicker(chatId, 'h_dl', '📁 <b>কোন ওয়েবসাইটের ফাইল ZIP ডাউনলোড করবেন?</b>');
      return;
    }
    if (data === 'h_pick_del') {
      await this.sendHostingSitePicker(chatId, 'h_del', '🗑️ <b>কোন ওয়েবসাইট ডিলিট করবেন?</b>');
      return;
    }

    const [action, siteId] = data.split(':');
    if (!siteId) return;

    const existingRaw = hostingService.getSiteById(siteId);
    if (!existingRaw) {
      await this.sendMessage(chatId, {
        text: '⚠️ ওয়েবসাইটটি খুঁজে পাওয়া যায়নি বা ইতিমধ্যে ডিলিট করা হয়েছে।',
        parse_mode: 'HTML',
        reply_markup: this.buildHostingMenuKeyboard(),
      });
      return;
    }
    const site = hostingService.buildUrlsForSite(existingRaw, baseOrigin);

    if (action === 'h_view') {
      await this.sendHostedSiteCard(chatId, site);
      return;
    }

    if (action === 'h_rename') {
      session.hostingState = 'AWAITING_SITE_RENAME';
      session.targetSiteId = siteId;
      await this.sendMessage(chatId, {
        text:
          `✏️ <b>নাম ও লিংক নাম পরিবর্তন:</b> <code>${escapeTgHtml(site.name)}</code>\n\n` +
          `এখন এই চ্যাটে নতুন নাম লিখে পাঠান (যেমন: <code>sakib.com</code> বা <code>My Official Site</code>)।\n` +
          `ইংরেজি নাম দিলে একই সাথে Custom Link URL-ও আপডেট হয়ে যাবে!`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '❌ বাতিল', callback_data: 'h_cancel' }]] },
      });
      return;
    }

    if (action === 'h_slug') {
      session.hostingState = 'AWAITING_SITE_SLUG';
      session.targetSiteId = siteId;
      await this.sendMessage(chatId, {
        text:
          `🔗 <b>Custom URL পরিবর্তন:</b> <code>/${escapeTgHtml(site.slug)}</code>\n\n` +
          `নতুন কাস্টম লিংক নাম লিখে পাঠান (যেমন: <code>sakib.com</code> বা <code>my-shop</code>):`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '❌ বাতিল', callback_data: 'h_cancel' }]] },
      });
      return;
    }

    if (action === 'h_short') {
      session.hostingState = 'AWAITING_SITE_SHORT';
      session.targetSiteId = siteId;
      await this.sendMessage(chatId, {
        text:
          `⚡ <b>Short Link তৈরি / পরিবর্তন:</b> <code>/go/${escapeTgHtml(site.shortCode)}</code>\n\n` +
          `নতুন শর্ট কোড লিখে পাঠান (যেমন: <code>go</code> বা <code>vip</code> বা <code>s1</code>):`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '❌ বাতিল', callback_data: 'h_cancel' }]] },
      });
      return;
    }

    if (action === 'h_dl') {
      try {
        const { buffer, fileName } = hostingService.getDownloadZipBuffer(siteId);
        await this.sendDocument(
          chatId,
          buffer,
          fileName,
          `📁 ${site.name} — আপলোড করা সব ফাইল (.zip)`
        );
      } catch (err: any) {
        await this.sendMessage(chatId, {
          text: `❌ ফাইল ডাউনলোড ব্যর্থ: ${escapeTgHtml(err.message)}`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    if (action === 'h_del') {
      await this.sendMessage(chatId, {
        text: `🗑️ আপনি কি নিশ্চিতভাবে <b>"${escapeTgHtml(site.name)}"</b> (<code>/${escapeTgHtml(site.slug)}</code>) ওয়েবসাইটটি ডিলিট করতে চান?`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '✅ হ্যাঁ, ডিলিট করুন', callback_data: `h_del_ok:${site.id}` },
              { text: '❌ না, বাতিল করুন', callback_data: `h_view:${site.id}` },
            ],
          ],
        },
      });
      return;
    }

    if (action === 'h_del_ok') {
      try {
        await hostingService.deleteWebsite(siteId);
        session.hostingState = 'IDLE';
        session.targetSiteId = undefined;
        await this.sendMessage(chatId, {
          text: `✅ <b>"${escapeTgHtml(site.name)}"</b> সফলভাবে ডিলিট করা হয়েছে।`,
          parse_mode: 'HTML',
          reply_markup: this.buildHostingMenuKeyboard(),
        });
      } catch (err: any) {
        await this.sendMessage(chatId, {
          text: `❌ ডিলিট করা যায়নি: ${escapeTgHtml(err.message)}`,
          parse_mode: 'HTML',
        });
      }
    }
  }

  // ================= BOT 4: APK FILE TO CODE DOWNLOADER HANDLERS =================

  private buildExtractorMenuKeyboard(extractId?: string) {
    const targetId = extractId || '';
    const rows: any[][] = [
      [
        { text: '📤 APK ফাইল আপলোড করুন (.apk)', callback_data: 'c_upload_guide' },
      ],
    ];

    if (targetId) {
      rows.push([
        { text: '📜 Manifest XML দেখুন', callback_data: `c_manifest:${targetId}` },
        { text: '🧠 DEX ও কোড তথ্য', callback_data: `c_dex:${targetId}` },
      ]);
      rows.push([
        { text: '📂 ফাইলের তালিকা', callback_data: `c_files:${targetId}` },
        { text: '📦 Extract ZIP ডাউনলোড', callback_data: `c_zip:${targetId}` },
      ]);
    } else {
      rows.push([
        { text: '📜 শেষ Manifest দেখুন', callback_data: 'c_last_manifest' },
        { text: '🧠 DEX ও কোড তথ্য', callback_data: 'c_last_dex' },
      ]);
      rows.push([
        { text: '📂 ফাইলের তালিকা', callback_data: 'c_last_files' },
        { text: '📦 Extract ZIP ডাউনলোড', callback_data: 'c_last_zip' },
      ]);
    }

    rows.push([
      { text: '📖 নিয়মাবলী (/help)', callback_data: 'c_help' },
      { text: '📊 স্ট্যাটাস (/status)', callback_data: 'c_status' },
    ]);

    return { inline_keyboard: rows };
  }

  private async sendExtractorWelcome(chatId: number, fromUser: string, extractId?: string) {
    const text =
      `🧬 <b>APK File to Code Downloader Bot</b> (${escapeTgHtml(this.label)})\n\n` +
      `👋 স্বাগতম <b>${escapeTgHtml(fromUser)}</b>!\n` +
      `এই ৪ নম্বর বটে যেকোনো <code>.apk</code> ফাইল পাঠালে আমি সাথে সাথেই ভেতরের আসল কোড ও ফাইল কোনো পরিবর্তন ছাড়াই Extract করে দেই:\n\n` +
      `✅ <b>যা যা পাবেন:</b>\n` +
      `• 📜 ডিকোড করা <code>AndroidManifest.xml</code> কোড\n` +
      `• 🧠 <code>classes.dex</code> ক্লাস, মেথড ও স্ট্রিংস তথ্য\n` +
      `• 📂 XML, HTML, CSS, JS, Resources ও Assets তালিকা\n` +
      `• 📦 আসল ফাইল ও ডিকোড করা কোডসহ সম্পূর্ণ <b>ZIP ডাউনলোড</b>\n` +
      `• 📊 APK-এর নাম, সাইজ, প্যাকেজ ও ভার্সন তথ্য\n\n` +
      `👇 সরাসরি এই চ্যাটে যেকোনো <code>.apk</code> ফাইল পাঠান অথবা নিচের বাটন ব্যবহার করুন:`;

    await this.sendMessage(chatId, {
      text,
      parse_mode: 'HTML',
      reply_markup: this.buildExtractorMenuKeyboard(extractId),
    });
  }

  private async sendExtractionSummaryCard(chatId: number, extract: ApkExtractionSession) {
    const m = extract.metadata;
    const permText =
      m.permissions.length > 0
        ? m.permissions.slice(0, 6).map((p) => `• <code>${escapeTgHtml(p.replace('android.permission.', ''))}</code>`).join('\n')
        : '• কোনো বিশেষ পারমিশন নেই';

    const dexLine =
      extract.dexSummaries.length > 0
        ? extract.dexSummaries
            .map((d) => `${escapeTgHtml(d.fileName)} (v${d.version}, ${d.methodCount} methods, ${d.classCount} classes)`)
            .join('\n')
        : 'কোনো DEX ফাইল নেই';

    const summaryText =
      `✅ <b>APK সফলভাবে Extract সম্পন্ন হয়েছে!</b>\n\n` +
      `📦 <b>APK ফাইল:</b> <code>${escapeTgHtml(extract.originalApkName)}</code>\n` +
      `📏 <b>ফাইলের সাইজ:</b> ${escapeTgHtml(extract.apkSizeFormatted)}\n` +
      `📱 <b>অ্যাপের নাম:</b> <b>${escapeTgHtml(m.appName)}</b>\n` +
      `🏷️ <b>প্যাকেজ আইডি:</b> <code>${escapeTgHtml(m.packageName)}</code>\n` +
      `🔢 <b>ভার্সন:</b> ${escapeTgHtml(m.versionName)} (Build ${escapeTgHtml(m.versionCode)})\n` +
      `📊 <b>মোট ফাইল:</b> ${extract.totalFiles} টি ` +
      `(DEX: ${extract.counts.dex}, XML: ${extract.counts.xml + extract.counts.manifest}, কোড/Assets: ${extract.counts.code + extract.counts.assets})\n\n` +
      `🧠 <b>DEX তথ্য:</b>\n${dexLine}\n\n` +
      `🔐 <b>প্রধান পারমিশন:</b>\n${permText}\n\n` +
      `🔒 <i>APK-এর আসল কোড অপরিবর্তিত রেখে শুধু দেখার ও Extract করার জন্য ZIP তৈরি করা হয়েছে।</i>`;

    await this.sendMessage(chatId, {
      text: summaryText,
      parse_mode: 'HTML',
      reply_markup: this.buildExtractorMenuKeyboard(extract.id),
    });
  }

  private async sendExtractedZipToChat(chatId: number, extract: ApkExtractionSession) {
    const TELEGRAM_MAX_BYTES = 48 * 1024 * 1024;
    const baseOrigin = hostingService.getPublicBaseOrigin();
    const directDownloadUrl = `${baseOrigin}/api/apk-code/download/${extract.id}`;

    if (extract.zipBuffer.length <= TELEGRAM_MAX_BYTES) {
      const caption =
        `📦 <b>${escapeTgHtml(extract.zipFileName)}</b>\n\n` +
        `📱 অ্যাপ: <b>${escapeTgHtml(extract.metadata.appName)}</b>\n` +
        `📂 মোট ফাইল: ${extract.totalFiles} টি (মূল + <code>DECODED_CODE/</code>)\n` +
        `📏 ZIP সাইজ: ${escapeTgHtml(extract.zipSizeFormatted)}\n` +
        `✅ আসল APK-এর নাম ও ফোল্ডার স্ট্রাকচার অনুযায়ী ZIP প্রস্তুত!`;

      await this.sendDocument(
        chatId,
        extract.zipBuffer,
        extract.zipFileName,
        caption,
        this.buildExtractorMenuKeyboard(extract.id),
        'HTML'
      );
      return;
    }

    // Fallback for >48MB APKs: pack a compact DECODED_CODE-only ZIP via JSZip and provide the full web ZIP link
    const compactZip = new JSZip();
    for (const f of extract.files) {
      if (f.category === 'decoded' || f.category === 'code' || f.category === 'manifest') {
        const txt = extract.decodedTexts.get(f.path);
        if (txt !== undefined) {
          compactZip.file(f.path, txt);
        }
      }
    }
    const compactBuf = await compactZip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      platform: 'UNIX',
    });

    const compactName = `${extract.apkBaseName}_DECODED_CODE.zip`;
    const caption =
      `📦 <b>${escapeTgHtml(compactName)}</b>\n\n` +
      `⚠️ পূর্ণ ZIP সাইজ (${escapeTgHtml(extract.zipSizeFormatted)}) টেলিগ্রামের ৫০ MB সীমার বেশি হওয়ায় ডিকোড করা কোড ZIP পাঠানো হয়েছে।\n` +
      `🌐 পূর্ণ ZIP ডাউনলোড: <a href="${escapeTgHtml(directDownloadUrl)}">এখানে ক্লিক করুন</a>`;

    await this.sendDocument(
      chatId,
      compactBuf,
      compactName,
      caption,
      this.buildExtractorMenuKeyboard(extract.id),
      'HTML'
    );
  }

  private async handleApkExtractorBotMessage(
    msg: any,
    chatId: number,
    fromUser: string,
    rawText: string
  ) {
    const session = this.getSession(chatId);

    if (rawText === '/start' || rawText.startsWith('/start ') || rawText === '/menu') {
      session.extractorState = 'IDLE';
      this.addLog('info', `[${this.label}] /start দিয়েছেন ${fromUser}`);
      await this.sendExtractorWelcome(chatId, fromUser, session.lastExtractId);
      return;
    }

    if (rawText === '/help' || rawText.startsWith('/help ')) {
      await this.sendMessage(chatId, {
        text:
          `📖 <b>APK File to Code Downloader — ব্যবহার নির্দেশিকা</b>\n\n` +
          `১. <b>APK আপলোড:</b> যেকোনো <code>.apk</code> ফাইল সরাসরি এই চ্যাটে পাঠান।\n` +
          `২. <b>অটো Extract:</b> বট স্বয়ংক্রিয়ভাবে DEX, XML, AndroidManifest.xml ও Assets কোড Extract করবে।\n` +
          `৩. <b>কোড দেখা:</b> বাটনে চাপলেই Manifest XML, DEX ক্লাস/স্ট্রিংস ও সব ফাইলের লিস্ট দেখতে পাবেন।\n` +
          `৪. <b>ZIP ডাউনলোড:</b> আপলোড করা APK-এর নাম অনুযায়ী সম্পূর্ণ ফোল্ডার স্ট্রাকচারসহ <code>.zip</code> ফাইল পাঠানো হবে।\n` +
          `৫. <b>নিরাপদ মোড:</b> APK-এর কোড কোনোভাবেই পরিবর্তন করা হয় না (Read-Only Extract)।`,
        parse_mode: 'HTML',
        reply_markup: this.buildExtractorMenuKeyboard(session.lastExtractId),
      });
      return;
    }

    if (rawText === '/status') {
      const lastExt = session.lastExtractId ? apkExtractsMap.get(session.lastExtractId) : undefined;
      await this.sendMessage(chatId, {
        text:
          `📊 <b>APK Code Extractor Bot স্ট্যাটাস</b> (${escapeTgHtml(this.label)})\n\n` +
          `🟢 <b>অবস্থা:</b> অনলাইন ও সক্রিয়\n` +
          `📦 <b>মোট Extract করা APK:</b> ${this.totalBuilds} টি\n` +
          `🗂️ <b>সর্বশেষ APK:</b> ${lastExt ? escapeTgHtml(lastExt.originalApkName) : 'এখনো আপলোড করেননি'}\n` +
          `🕒 <b>আপটাইম:</b> ${Math.floor(process.uptime() / 60)} মিনিট`,
        parse_mode: 'HTML',
        reply_markup: this.buildExtractorMenuKeyboard(session.lastExtractId),
      });
      return;
    }

    // Handle .apk document upload in Bot 4
    if (msg.document) {
      const doc = msg.document;
      const fileName = doc.file_name || 'app.apk';
      const lowerName = fileName.toLowerCase();

      if (!lowerName.endsWith('.apk')) {
        await this.sendMessage(chatId, {
          text:
            `❌ <b>অসমর্থিত ফাইল ফরম্যাট!</b>\n\nআপনি পাঠিয়েছেন: <code>${escapeTgHtml(fileName)}</code>\n` +
            `এই ৪ নম্বর বটে শুধুমাত্র <code>.apk</code> ফাইল পাঠান। আমি ভেতরের DEX, XML, Manifest ও সব কোড Extract করে <b>ZIP</b> বানিয়ে দেব!`,
          parse_mode: 'HTML',
          reply_markup: this.buildExtractorMenuKeyboard(session.lastExtractId),
        });
        return;
      }

      if ((doc.file_size || 0) > 20 * 1024 * 1024) {
        await this.sendMessage(chatId, {
          text:
            `⚠️ <b>ফাইল সাইজ ২০ MB-এর বেশি!</b>\nTelegram Bot API ২০ MB-এর বড় ফাইল সরাসরি ডাউনলোড সাপোর্ট করে না। ` +
            `অনুগ্রহ করে আমাদের ওয়েবসাইটের <b>🧬 APK to Code</b> ট্যাব থেকে ৫০ MB পর্যন্ত APK Extract করুন!`,
          parse_mode: 'HTML',
          reply_markup: this.buildExtractorMenuKeyboard(session.lastExtractId),
        });
        return;
      }

      this.addLog('info', `[${this.label}] ${fromUser} APK পাঠিয়েছেন: ${fileName} (${formatBytes(doc.file_size || 0)})`);

      const noticeMsg = await this.sendMessage(chatId, {
        text: `⏳ <b>APK ডাউনলোড করা হচ্ছে...</b>\n📦 <code>${escapeTgHtml(fileName)}</code>\n\n[▓▓░░░░░░░░] ২৫%`,
        parse_mode: 'HTML',
      });
      const statusMsgId = noticeMsg?.result?.message_id;

      try {
        const fileInfoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${doc.file_id}`);
        const fileInfoData = await fileInfoRes.json();
        if (!fileInfoData.ok || !fileInfoData.result?.file_path) {
          throw new Error('Telegram সার্ভার থেকে APK ডাউনলোড করা যায়নি।');
        }

        const downloadUrl = `https://api.telegram.org/file/bot${this.token}/${fileInfoData.result.file_path}`;
        const fileRes = await fetch(downloadUrl);
        if (!fileRes.ok) throw new Error('APK ফাইল ডাটা পাওয়া যায়নি।');

        const apkBuffer = Buffer.from(await fileRes.arrayBuffer());

        if (statusMsgId) {
          await this.editMessage(
            chatId,
            statusMsgId,
            `⚙️ <b>DEX, XML ও AndroidManifest.xml Extract করা হচ্ছে...</b>\n[▓▓▓▓▓▓░░░░] ৬৫%`,
            undefined,
            'HTML'
          );
        }

        const extract = await extractApkArchive(apkBuffer, fileName);
        this.totalBuilds++;
        session.lastExtractId = extract.id;
        session.extractorState = 'IDLE';

        this.addLog(
          'success',
          `[${this.label}] APK Extract সম্পন্ন: ${extract.originalApkName} (${extract.totalFiles} files -> ${extract.zipFileName})`
        );

        if (statusMsgId) {
          await this.editMessage(
            chatId,
            statusMsgId,
            `📦 <b>ZIP প্রস্তুত! কোড ও ফাইল পাঠানো হচ্ছে...</b>\n[▓▓▓▓▓▓▓▓▓▓] ১০০%`,
            undefined,
            'HTML'
          );
        }

        await this.sendExtractionSummaryCard(chatId, extract);
        await this.sendExtractedZipToChat(chatId, extract);

        if (statusMsgId) {
          await fetch(`https://api.telegram.org/bot${this.token}/deleteMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, message_id: statusMsgId }),
          }).catch(() => {});
        }
      } catch (err: any) {
        this.addLog('error', `[${this.label}] APK Extract ব্যর্থ: ${err.message}`);
        if (statusMsgId) {
          await this.editMessage(
            chatId,
            statusMsgId,
            `❌ <b>APK Extract ব্যর্থ হয়েছে:</b>\n${escapeTgHtml(err.message)}`,
            undefined,
            'HTML'
          );
        } else {
          await this.sendMessage(chatId, {
            text: `❌ <b>ত্রুটি:</b> ${escapeTgHtml(err.message)}`,
            parse_mode: 'HTML',
          });
        }
      }
      return;
    }

    await this.sendExtractorWelcome(chatId, fromUser, session.lastExtractId);
  }

  private async handleApkExtractorCallback(chatId: number, fromUser: string, data: string) {
    const session = this.getSession(chatId);

    if (data === 'c_menu') {
      await this.sendExtractorWelcome(chatId, fromUser, session.lastExtractId);
      return;
    }

    if (data === 'c_upload_guide') {
      session.extractorState = 'AWAITING_APK';
      await this.sendMessage(chatId, {
        text:
          `📤 <b>APK ফাইল আপলোড করুন:</b>\n\n` +
          `আপনার ফোনের ফাইল ম্যানেজার থেকে যেকোনো <code>.apk</code> ফাইল সরাসরি এই চ্যাটে Document হিসেবে পাঠিয়ে দিন।\n\n` +
          `আমি সাথে সাথে ভেতরের <b>DEX, XML, Manifest, HTML/JS ও Assets</b> Extract করে <b>ZIP</b> পাঠিয়ে দেব!`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '🏠 মূল মেনু', callback_data: 'c_menu' }]] },
      });
      return;
    }

    if (data === 'c_help') {
      await this.handleApkExtractorBotMessage({}, chatId, fromUser, '/help');
      return;
    }

    if (data === 'c_status') {
      await this.handleApkExtractorBotMessage({}, chatId, fromUser, '/status');
      return;
    }

    let action = data;
    let extractId = session.lastExtractId || '';

    if (data.includes(':')) {
      const parts = data.split(':');
      action = parts[0];
      extractId = parts[1] || extractId;
    } else if (data.startsWith('c_last_')) {
      action = data.replace('c_last_', 'c_');
    }

    const extract = extractId ? apkExtractsMap.get(extractId) : undefined;
    if (!extract) {
      await this.sendMessage(chatId, {
        text: `📭 <b>এখনো কোনো APK Extract করা হয়নি বা সেশনের মেয়াদ শেষ!</b>\n\nঅনুগ্রহ করে চ্যাটে একটি নতুন <code>.apk</code> ফাইল পাঠান।`,
        parse_mode: 'HTML',
        reply_markup: this.buildExtractorMenuKeyboard(),
      });
      return;
    }

    if (action === 'c_manifest') {
      const preview = extract.manifestXml.slice(0, 3200);
      await this.sendMessage(chatId, {
        text: `📜 <b>AndroidManifest.xml (Decoded — ${escapeTgHtml(extract.originalApkName)}):</b>\n\n<pre>${escapeTgHtml(preview)}</pre>`,
        parse_mode: 'HTML',
        reply_markup: this.buildExtractorMenuKeyboard(extract.id),
      });
      await this.sendDocument(
        chatId,
        Buffer.from(extract.manifestXml, 'utf8'),
        `${extract.apkBaseName}_AndroidManifest.xml`,
        `📜 ${extract.originalApkName} — সম্পূর্ণ ডিকোড করা AndroidManifest.xml`
      );
      return;
    }

    if (action === 'c_dex') {
      if (extract.dexSummaries.length === 0) {
        await this.sendMessage(chatId, {
          text: `ℹ️ এই APK ফাইলে কোনো <code>classes.dex</code> পাওয়া যায়নি।`,
          parse_mode: 'HTML',
        });
        return;
      }

      const firstDex = extract.dexSummaries[0];
      const classesList = firstDex.sampleClasses.slice(0, 15).map((c) => `• ${escapeTgHtml(c)}`).join('\n');
      const stringsList = firstDex.sampleStrings.slice(0, 15).map((s) => `• ${escapeTgHtml(s)}`).join('\n');

      await this.sendMessage(chatId, {
        text:
          `🧠 <b>DEX কোড রিপোর্ট (${escapeTgHtml(firstDex.fileName)}):</b>\n\n` +
          `📌 ভার্সন: DEX ${firstDex.version} | সাইজ: ${firstDex.fileSizeFormatted}\n` +
          `📊 Strings: ${firstDex.stringCount} | Types: ${firstDex.typeCount} | Methods: ${firstDex.methodCount} | Classes: ${firstDex.classCount}\n\n` +
          `<b>প্রধান ক্লাসসমূহ:</b>\n<code>${classesList || 'N/A'}</code>\n\n` +
          `<b>Extract করা স্ট্রিংস (নমুনা):</b>\n<code>${stringsList || 'N/A'}</code>`,
        parse_mode: 'HTML',
        reply_markup: this.buildExtractorMenuKeyboard(extract.id),
      });

      const fullReport = extract.dexSummaries.map((d) => d.reportText).join('\n\n');
      await this.sendDocument(
        chatId,
        Buffer.from(fullReport, 'utf8'),
        `${extract.apkBaseName}_DEX_Report.txt`,
        `🧠 ${extract.originalApkName} — সম্পূর্ণ DEX ক্লাস ও স্ট্রিংস রিপোর্ট`
      );
      return;
    }

    if (action === 'c_files') {
      const parts = data.split(':');
      const page = Math.max(0, parseInt(parts[2] || '0', 10) || 0);
      const pageSize = 8;
      const totalPages = Math.max(1, Math.ceil(extract.files.length / pageSize));
      const safePage = Math.min(page, totalPages - 1);
      const start = safePage * pageSize;
      const pageFiles = extract.files.slice(start, start + pageSize);

      const listLines = pageFiles
        .map(
          (f, i) =>
            `${start + i + 1}. <code>${escapeTgHtml(f.path)}</code> (${escapeTgHtml(f.sizeFormatted)})`
        )
        .join('\n');

      const kbRows: any[][] = pageFiles.map((f, i) => {
        const globalIdx = start + i;
        return [
          {
            text: `⬇️ ${globalIdx + 1}. ${f.name.slice(0, 26)} (${f.sizeFormatted})`,
            callback_data: `c_dl:${extract.id}:${globalIdx}`,
          },
        ];
      });

      if (totalPages > 1) {
        const navRow: any[] = [];
        if (safePage > 0) {
          navRow.push({ text: '⬅️ আগের', callback_data: `c_files:${extract.id}:${safePage - 1}` });
        }
        navRow.push({ text: `পৃষ্ঠা ${safePage + 1}/${totalPages}`, callback_data: `c_files:${extract.id}:${safePage}` });
        if (safePage < totalPages - 1) {
          navRow.push({ text: 'পরের ➡️', callback_data: `c_files:${extract.id}:${safePage + 1}` });
        }
        kbRows.push(navRow);
      }

      kbRows.push([{ text: '📥 ডিকোড ফাইলগুলো একে একে পাঠান', callback_data: `c_dl_batch:${extract.id}` }]);
      kbRows.push([
        {
          text: `📦 মোট ${extract.totalFiles}টি ফাইল একসাথে ZIP ডাউনলোড`,
          callback_data: `c_zip:${extract.id}`,
        },
      ]);
      kbRows.push([{ text: '🏠 মূল মেনু', callback_data: 'c_menu' }]);

      await this.sendMessage(chatId, {
        text:
          `📂 <b>মোট ফাইল: ${extract.totalFiles} টি</b> (পৃষ্ঠা ${safePage + 1}/${totalPages})\n` +
          `<i>নিচের যেকোনো ফাইলে ট্যাপ করে একটি একটি করে ডাউনলোড করুন, অথবা লাস্টে সব ফাইল একসাথে ZIP হিসেবে নিন:</i>\n\n${listLines}`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: kbRows },
      });
      return;
    }

    if (action === 'c_dl') {
      const parts = data.split(':');
      const idx = parseInt(parts[2] || '0', 10);
      const chosen = extract.files[idx];
      if (!chosen) return;

      const textContent = extract.decodedTexts.get(chosen.path);
      if (textContent !== undefined) {
        const outName = chosen.path.toLowerCase().endsWith('.dex') ? `${chosen.name}_report.txt` : chosen.name;
        const snippet = textContent.slice(0, 2800);
        await this.sendMessage(chatId, {
          text: `📄 <b>${escapeTgHtml(chosen.path)}</b> (${escapeTgHtml(chosen.sizeFormatted)}):\n\n<pre>${escapeTgHtml(snippet)}</pre>`,
          parse_mode: 'HTML',
        });
        await this.sendDocument(chatId, Buffer.from(textContent, 'utf8'), outName, `⬇️ ${chosen.path}`);
      } else {
        const rawBuf = extract.rawEntries.get(chosen.path);
        if (rawBuf) {
          await this.sendDocument(chatId, rawBuf, chosen.name, `⬇️ ${chosen.path} (${chosen.sizeFormatted})`);
        }
      }
      return;
    }

    if (action === 'c_dl_batch') {
      const decodedList = extract.files
        .filter((f) => f.category === 'decoded' || f.category === 'manifest' || f.category === 'code')
        .slice(0, 12);

      await this.sendMessage(chatId, {
        text: `⏳ <b>মোট ${decodedList.length}টি মূল ও ডিকোড করা কোড ফাইল একটি একটি করে পাঠানো হচ্ছে...</b>`,
        parse_mode: 'HTML',
      });

      for (let i = 0; i < decodedList.length; i++) {
        const f = decodedList[i];
        const txt = extract.decodedTexts.get(f.path);
        if (txt !== undefined) {
          await this.sendDocument(
            chatId,
            Buffer.from(txt, 'utf8'),
            f.name,
            `📄 (${i + 1}/${decodedList.length}) ${f.path}`
          );
        } else {
          const rawBuf = extract.rawEntries.get(f.path);
          if (rawBuf) {
            await this.sendDocument(chatId, rawBuf, f.name, `📁 (${i + 1}/${decodedList.length}) ${f.path}`);
          }
        }
      }

      await this.sendMessage(chatId, {
        text:
          `✅ <b>একটি একটি করে কোড ফাইল পাঠানো সম্পন্ন!</b>\n\n` +
          `📦 এখন চাইলে নিচের বাটনে ট্যাপ করে <b>মোট ${extract.totalFiles}টি ফাইল একসাথে ZIP</b> আকারে ডাউনলোড করতে পারবেন:`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: `📦 মোট ${extract.totalFiles}টি ফাইল একসাথে ZIP ডাউনলোড`,
                callback_data: `c_zip:${extract.id}`,
              },
            ],
            [{ text: '🏠 মূল মেনু', callback_data: 'c_menu' }],
          ],
        },
      });
      return;
    }

    if (action === 'c_viewcode') {
      const parts = data.split(':');
      const idx = parseInt(parts[2] || '0', 10);
      const codeFiles = extract.files.filter(
        (f) => f.category === 'decoded' || f.category === 'code' || f.category === 'assets'
      );
      const chosen = codeFiles[idx];
      if (!chosen) return;

      const textContent = extract.decodedTexts.get(chosen.path);
      if (textContent) {
        const snippet = textContent.slice(0, 3000);
        await this.sendMessage(chatId, {
          text: `📄 <b>${escapeTgHtml(chosen.path)}</b> (${escapeTgHtml(chosen.sizeFormatted)}):\n\n<pre>${escapeTgHtml(snippet)}</pre>`,
          parse_mode: 'HTML',
        });
        await this.sendDocument(chatId, Buffer.from(textContent, 'utf8'), chosen.name, `📄 ${chosen.path}`);
      } else {
        const rawBuf = extract.rawEntries.get(chosen.path);
        if (rawBuf) {
          await this.sendDocument(chatId, rawBuf, chosen.name, `📁 ${chosen.path} (${chosen.sizeFormatted})`);
        }
      }
      return;
    }

    if (action === 'c_zip') {
      await this.sendExtractedZipToChat(chatId, extract);
    }
  }

  // ================= BOT 5: SAKIB AI PRO (WEBSITE, APP & CODE AI BOT) =================

  private buildAiProMenuKeyboard() {
    return {
      inline_keyboard: [
        [
          { text: '🌐 AI Website তৈরি', callback_data: 'ai_web_form' },
          { text: '📱 Android App / APK তৈরি', callback_data: 'ai_app_form' },
        ],
        [
          { text: '💻 কোড লিখুন / ফিক্স করুন', callback_data: 'ai_code_form' },
          { text: '🗑️ চ্যাট রিসেট', callback_data: 'ai_reset' },
        ],
      ],
    };
  }

  private async sendAiProWelcome(chatId: number, fromUser: string) {
    const text =
      `🤖 <b>SAKIB AI PRO — Google Gemini Powered Bot</b> (${escapeTgHtml(this.label)})\n\n` +
      `👋 স্বাগতম <b>${escapeTgHtml(fromUser)}</b>!\n` +
      `এই ৫ নম্বর বটের মাধ্যমে আপনি সরাসরি টেলিগ্রাম থেকেই <b>AI Website, Android App (APK + Source ZIP), এবং HTML/CSS/JS/Python কোড</b> তৈরি করতে পারবেন।\n\n` +
      `✨ <b>কীভাবে ব্যবহার করবেন?</b>\n` +
      `• <b>সরাসরি মেসেজ:</b> বাংলা বা ইংরেজিতে যেকোনো প্রশ্ন বা কোডের সমস্যা লিখুন।\n` +
      `• <b>🌐 Website বানাতে:</b> <code>/website</code> লিখুন অথবা নিচের বাটনে চাপুন।\n` +
      `• <b>📱 Android App বানাতে:</b> <code>/app</code> লিখুন (অ্যাপের নাম, লোগো ও ডিজাইন ফর্ম)।\n` +
      `• <b>💻 কোড লিখতে:</b> <code>/code</code> লিখুন অথবা কোড/ছবি/ZIP ফাইল আপলোড করুন।`;

    await this.sendMessage(chatId, {
      text,
      parse_mode: 'HTML',
      reply_markup: this.buildAiProMenuKeyboard(),
    });
  }

  private async runAiWebsiteBuilderInBot(chatId: number, fromUser: string, prompt: string, siteName?: string) {
    const notice = await this.sendMessage(chatId, {
      text: `🌐 <b>SAKIB AI ওয়েবসাইট তৈরি করছে...</b>\n📝 বিবরণ: <i>${escapeTgHtml(prompt.slice(0, 220))}</i>\n\n[▓▓▓░░░░░░░] প্রসেসিং...`,
      parse_mode: 'HTML',
    });
    const statusMsgId = notice?.result?.message_id;

    try {
      const result = await aiProService.buildWebsite({
        prompt,
        siteName: siteName || 'SAKIB AI Website',
        includeBackend: false,
        userId: `tg_${chatId}`,
        userLabel: fromUser,
      });

      const baseOrigin = hostingService.getPublicBaseOrigin();
      let liveUrl = '';
      const zipId = result.project.zipDownloadUrl?.split('/').pop() || '';
      const storedZip = zipId ? aiProjectZipsMap.get(zipId) : undefined;

      if (storedZip) {
        try {
          const hosted = await hostingService.uploadAndHostWebsite({
            fileBuffer: storedZip.buffer,
            originalFileName: storedZip.fileName,
            name: result.project.name,
            deployToCloudflare: true,
            baseOrigin,
          });
          liveUrl = hosted.liveUrl;
        } catch {}

        await this.sendDocument(
          chatId,
          storedZip.buffer,
          storedZip.fileName,
          `🎉 ${result.project.name} (${result.project.files.length} ফাইল)\n${liveUrl ? `🌍 লাইভ প্রিভিউ: ${liveUrl}` : ''}`
        );
      }

      const doneText =
        `✅ <b>আপনার AI Website প্রস্তুত!</b>\n\n` +
        `🏷️ <b>প্রজেক্ট:</b> ${escapeTgHtml(result.project.name)}\n` +
        `📁 <b>মোট ফাইল:</b> ${result.project.files.length} টি\n` +
        (liveUrl ? `🌍 <b>Live Preview URL:</b>\n${escapeTgHtml(liveUrl)}\n\n` : '\n') +
        `📝 <b>সারসংক্ষেপ:</b> ${escapeTgHtml(result.summary.slice(0, 600))}`;

      if (statusMsgId) {
        await this.editMessage(chatId, statusMsgId, doneText, this.buildAiProMenuKeyboard(), 'HTML');
      } else {
        await this.sendMessage(chatId, {
          text: doneText,
          parse_mode: 'HTML',
          reply_markup: this.buildAiProMenuKeyboard(),
        });
      }
      this.totalBuilds++;
      this.addLog('success', `[${this.label}] ${fromUser} এর জন্য AI Website তৈরি হয়েছে: ${result.project.name}`);
    } catch (err: any) {
      const errText = `❌ <b>Website তৈরি ব্যর্থ হয়েছে:</b>\n${escapeTgHtml(err?.message || 'Unknown error')}`;
      if (statusMsgId) {
        await this.editMessage(chatId, statusMsgId, errText, this.buildAiProMenuKeyboard(), 'HTML');
      } else {
        await this.sendMessage(chatId, { text: errText, parse_mode: 'HTML' });
      }
    }
  }

  private async runAiAndroidAppBuilderInBot(
    chatId: number,
    fromUser: string,
    appName: string,
    prompt: string,
    iconBuffer?: Buffer
  ) {
    const notice = await this.sendMessage(chatId, {
      text: `📱 <b>SAKIB AI Android App ও APK তৈরি করছে...</b>\n🏷️ অ্যাপ: <b>${escapeTgHtml(appName)}</b>\n\n[▓▓▓░░░░░░░] কোড ও বিল্ড প্রসেসিং...`,
      parse_mode: 'HTML',
    });
    const statusMsgId = notice?.result?.message_id;

    try {
      const result = await aiProService.buildAndroidApp({
        prompt,
        appName,
        iconBuffer,
        userId: `tg_${chatId}`,
        userLabel: fromUser,
      });

      const zipId = result.project.zipDownloadUrl?.split('/').pop() || '';
      const storedZip = zipId ? aiProjectZipsMap.get(zipId) : undefined;
      if (storedZip) {
        await this.sendDocument(
          chatId,
          storedZip.buffer,
          storedZip.fileName,
          `📦 Android Studio Source Code (${result.project.name})`
        );
      }

      if (result.apkBuild && fs.existsSync(result.apkBuild.filePath)) {
        const apkBuf = fs.readFileSync(result.apkBuild.filePath);
        await this.sendDocument(
          chatId,
          apkBuf,
          result.apkBuild.fileName,
          `📱 ${result.apkBuild.appName} (${result.apkBuild.fileSizeFormatted}) — আসল APK প্রস্তুত!`
        );
      }

      const summaryMsg =
        `✅ <b>Android App প্রজেক্ট সম্পন্ন!</b>\n\n` +
        `📱 <b>অ্যাপের নাম:</b> ${escapeTgHtml(result.project.name)}\n` +
        `📦 <b>Android Studio Source:</b> ${result.project.files.length} ফাইল (ZIP পাঠানো হয়েছে)\n` +
        (result.apkBuild
          ? `🟢 <b>APK বিল্ড:</b> সফল (${escapeTgHtml(result.apkBuild.fileSizeFormatted)})\n`
          : `⚠️ <b>APK বিল্ড ত্রুটি:</b> ${escapeTgHtml(result.apkBuildError || 'APK তৈরি হয়নি')}\n`) +
        `\n📝 ${escapeTgHtml(result.summary.slice(0, 600))}`;

      if (statusMsgId) {
        await this.editMessage(chatId, statusMsgId, summaryMsg, this.buildAiProMenuKeyboard(), 'HTML');
      } else {
        await this.sendMessage(chatId, {
          text: summaryMsg,
          parse_mode: 'HTML',
          reply_markup: this.buildAiProMenuKeyboard(),
        });
      }

      this.totalBuilds++;
      this.addLog('success', `[${this.label}] ${fromUser} এর জন্য AI Android App তৈরি হয়েছে: ${appName}`);
    } catch (err: any) {
      const errText = `❌ <b>Android App তৈরি ব্যর্থ হয়েছে:</b>\n${escapeTgHtml(err?.message || 'Unknown error')}`;
      if (statusMsgId) {
        await this.editMessage(chatId, statusMsgId, errText, this.buildAiProMenuKeyboard(), 'HTML');
      } else {
        await this.sendMessage(chatId, { text: errText, parse_mode: 'HTML' });
      }
    }
  }

  private async handleAiProBotMessage(
    msg: any,
    chatId: number,
    fromUser: string,
    rawText: string,
    caption: string
  ) {
    const session = this.getSession(chatId);
    if (!session.aiHistory) session.aiHistory = [];

    if (rawText === '/start' || rawText.startsWith('/start ') || rawText === '/menu') {
      session.aiState = 'IDLE';
      this.addLog('info', `[${this.label}] /start দিয়েছেন ${fromUser}`);
      await this.sendAiProWelcome(chatId, fromUser);
      return;
    }

    if (rawText === '/reset') {
      session.aiState = 'IDLE';
      session.aiHistory = [];
      session.aiAppName = undefined;
      session.aiAppIconBuffer = undefined;
      await this.sendMessage(chatId, {
        text: '🔄 <b>SAKIB AI চ্যাট হিস্ট্রি ও ফর্ম স্টেট রিসেট করা হয়েছে!</b>',
        parse_mode: 'HTML',
        reply_markup: this.buildAiProMenuKeyboard(),
      });
      return;
    }

    if (rawText === '/status') {
      const st = aiProService.getPublicStatus(`tg_${chatId}`);
      await this.sendMessage(chatId, {
        text:
          `📊 <b>SAKIB AI PRO স্ট্যাটাস</b>\n\n` +
          `🤖 <b>মডেল:</b> <code>${escapeTgHtml(st.defaultModel)}</code>\n` +
          `🔑 <b>Gemini API:</b> ${st.geminiConfigured ? '✅ সংযুক্ত' : '❌ সেট করা নেই'}\n` +
          `📈 <b>আজকের ব্যবহার:</b> ${st.usedToday} / ${st.dailyLimitPerUser}\n` +
          `📦 <b>মোট বিল্ড:</b> ${this.totalBuilds} টি`,
        parse_mode: 'HTML',
        reply_markup: this.buildAiProMenuKeyboard(),
      });
      return;
    }

    if (rawText === '/website' || rawText.startsWith('/website ')) {
      const promptPart = rawText.replace(/^\/website\s*/i, '').trim();
      if (promptPart) {
        session.aiState = 'IDLE';
        await this.runAiWebsiteBuilderInBot(chatId, fromUser, promptPart);
        return;
      }
      session.aiState = 'AWAITING_WEBSITE_PROMPT';
      await this.sendMessage(chatId, {
        text:
          `🌐 <b>AI Website Builder ফর্ম:</b>\n\n` +
          `আপনি কেমন ওয়েবসাইট বানাতে চান তা লিখে পাঠান (যেমন: <i>"আমার জন্য একটি আধুনিক ই-কমার্স ওয়েবসাইট তৈরি করো"</i>)।\n` +
          `আমি সম্পূর্ণ HTML, CSS, JavaScript, Live Preview ও ZIP ফাইল পাঠিয়ে দেব!`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (rawText === '/app' || rawText.startsWith('/app ')) {
      const inlinePrompt = rawText.replace(/^\/app\s*/i, '').trim();
      if (inlinePrompt.includes('|')) {
        const [namePart, descPart] = inlinePrompt.split('|').map((s) => s.trim());
        session.aiState = 'IDLE';
        await this.runAiAndroidAppBuilderInBot(
          chatId,
          fromUser,
          namePart || 'SAKIB AI App',
          descPart || namePart || 'Modern Android utility app',
          session.aiAppIconBuffer
        );
        return;
      }
      session.aiState = 'AWAITING_APP_NAME';
      await this.sendMessage(chatId, {
        text:
          `📱 <b>AI Android App Builder — ধাপ ১/৩:</b>\n\n` +
          `প্রথমে আপনার তৈরি করতে চাওয়া <b>অ্যাপের নাম</b> লিখে পাঠান (যেমন: <i>SK Shop</i> বা <i>My News App</i>):`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (rawText === '/code' || rawText.startsWith('/code ')) {
      const inlineCode = rawText.replace(/^\/code\s*/i, '').trim();
      if (!inlineCode) {
        session.aiState = 'AWAITING_CODE_PROMPT';
        await this.sendMessage(chatId, {
          text:
            `💻 <b>AI Code Generator ফর্ম:</b>\n\n` +
            `আপনি কোন ভাষায় (HTML, CSS, JavaScript, Python, Java) কী ধরনের কোড বা ভুল ফিক্স করতে চান তা লিখে পাঠান:`,
          parse_mode: 'HTML',
        });
        return;
      }
      // Fall through to Gemini Chat with explicit code prompt
      rawText = `Write clean, complete code with explanation for: ${inlineCode}`;
    }

    // Handle photo upload in Bot 5 (either App Logo in guided form OR Gemini Vision analysis!)
    if (msg.photo && Array.isArray(msg.photo) && msg.photo.length > 0) {
      const largest = msg.photo[msg.photo.length - 1];
      try {
        const infoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${largest.file_id}`);
        const infoJson = await infoRes.json();
        if (!infoJson.ok || !infoJson.result?.file_path) {
          throw new Error('Telegram থেকে ছবি ডাউনলোড করা যায়নি।');
        }
        const dlRes = await fetch(`https://api.telegram.org/file/bot${this.token}/${infoJson.result.file_path}`);
        const imgBuf = Buffer.from(await dlRes.arrayBuffer());

        if (session.aiState === 'AWAITING_APP_ICON') {
          session.aiAppIconBuffer = imgBuf;
          session.aiState = 'AWAITING_APP_PROMPT';
          await this.sendMessage(chatId, {
            text:
              `✅ <b>অ্যাপের লোগো সেট করা হয়েছে!</b>\n\n` +
              `📱 <b>ধাপ ৩/৩:</b> এবার আপনার অ্যাপটি কেমন হবে ও কী কী ফিচার থাকবে তা লিখে পাঠান:`,
            parse_mode: 'HTML',
          });
          return;
        }

        const result = await aiProService.chat({
          prompt: caption || 'এই ছবিটি বিশ্লেষণ করো এবং এর ডিজাইন/কোড/বিষয়বস্তু ব্যাখ্যা করো।',
          history: session.aiHistory,
          userId: `tg_${chatId}`,
          userLabel: fromUser,
          attachment: {
            fileName: 'photo.jpg',
            mimeType: 'image/jpeg',
            base64Data: imgBuf.toString('base64'),
          },
        });
        session.aiHistory.push({ role: 'user', text: caption || '[Uploaded Image]' });
        session.aiHistory.push({ role: 'assistant', text: result.reply });
        if (session.aiHistory.length > 20) session.aiHistory = session.aiHistory.slice(-20);

        await this.sendMessage(chatId, {
          text: result.reply.slice(0, 4000),
          reply_markup: this.buildAiProMenuKeyboard(),
        });
      } catch (err: any) {
        await this.sendMessage(chatId, {
          text: `❌ <b>ত্রুটি:</b> ${escapeTgHtml(err?.message || 'ছবি প্রসেস করা যায়নি')}`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    // Handle uploaded document/code/zip file in Bot 5
    if (msg.document) {
      const doc = msg.document;
      const fileName = doc.file_name || 'file.txt';
      if ((doc.file_size || 0) > 15 * 1024 * 1024) {
        await this.sendMessage(chatId, {
          text: '⚠️ ১৫ MB-এর বড় ফাইল সরাসরি টেলিগ্রাম বটে প্রসেস করা যাবে না। ওয়েব ওয়ার্কস্পেস ব্যবহার করুন।',
        });
        return;
      }

      try {
        const infoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${doc.file_id}`);
        const infoJson = await infoRes.json();
        if (!infoJson.ok || !infoJson.result?.file_path) {
          throw new Error('Telegram থেকে ফাইল ডাউনলোড করা যায়নি।');
        }
        const dlRes = await fetch(`https://api.telegram.org/file/bot${this.token}/${infoJson.result.file_path}`);
        const buf = Buffer.from(await dlRes.arrayBuffer());

        let textContent = '';
        if (fileName.toLowerCase().endsWith('.zip')) {
          const z = await JSZip.loadAsync(buf);
          const entries = Object.keys(z.files).filter((k) => !z.files[k].dir).slice(0, 12);
          const chunks: string[] = [];
          for (const k of entries) {
            if (/\.(html?|css|js|ts|tsx|py|json|xml|java|kt|md)$/i.test(k)) {
              const txt = await z.files[k].async('string');
              chunks.push(`--- ${k} ---\n${txt.slice(0, 4000)}`);
            }
          }
          textContent = chunks.join('\n\n') || `ZIP Archive contains files: ${entries.join(', ')}`;
        } else {
          textContent = buf.toString('utf8');
        }

        const result = await aiProService.chat({
          prompt: caption || `এই ফাইলটি (${fileName}) পরীক্ষা করে কোনো ভুল থাকলে ঠিক করে দাও ও ব্যাখ্যা করো।`,
          history: session.aiHistory,
          userId: `tg_${chatId}`,
          userLabel: fromUser,
          attachment: {
            fileName,
            mimeType: doc.mime_type || 'text/plain',
            textContent,
          },
        });
        session.aiHistory.push({ role: 'user', text: `[Uploaded ${fileName}] ${caption || ''}`.trim() });
        session.aiHistory.push({ role: 'assistant', text: result.reply });
        if (session.aiHistory.length > 20) session.aiHistory = session.aiHistory.slice(-20);

        await this.sendMessage(chatId, {
          text: result.reply.slice(0, 4000),
          reply_markup: this.buildAiProMenuKeyboard(),
        });
      } catch (err: any) {
        await this.sendMessage(chatId, {
          text: `❌ <b>ফাইল বিশ্লেষণ ব্যর্থ:</b> ${escapeTgHtml(err?.message || 'Error')}`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    // Guided State Handling
    if (session.aiState === 'AWAITING_WEBSITE_PROMPT' && rawText) {
      session.aiState = 'IDLE';
      await this.runAiWebsiteBuilderInBot(chatId, fromUser, rawText);
      return;
    }

    if (session.aiState === 'AWAITING_APP_NAME' && rawText) {
      session.aiAppName = rawText.slice(0, 60);
      session.aiState = 'AWAITING_APP_ICON';
      await this.sendMessage(chatId, {
        text:
          `✅ অ্যাপের নাম সেট হয়েছে: <b>${escapeTgHtml(session.aiAppName)}</b>\n\n` +
          `🖼️ <b>ধাপ ২/৩:</b> অ্যাপের লোগো হিসেবে যেকোনো ছবি পাঠান (অথবা লোগো ছাড়া এগোতে নিচের বাটনে চাপুন):`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [[{ text: '⏭️ ডিফল্ট লোগো ব্যবহার করুন', callback_data: 'ai_skip_icon' }]],
        },
      });
      return;
    }

    if (session.aiState === 'AWAITING_APP_ICON' && rawText) {
      session.aiState = 'IDLE';
      await this.runAiAndroidAppBuilderInBot(
        chatId,
        fromUser,
        session.aiAppName || 'SAKIB AI App',
        rawText,
        session.aiAppIconBuffer
      );
      return;
    }

    if (session.aiState === 'AWAITING_APP_PROMPT' && rawText) {
      session.aiState = 'IDLE';
      await this.runAiAndroidAppBuilderInBot(
        chatId,
        fromUser,
        session.aiAppName || 'SAKIB AI App',
        rawText,
        session.aiAppIconBuffer
      );
      return;
    }

    if (session.aiState === 'AWAITING_CODE_PROMPT' && rawText) {
      session.aiState = 'IDLE';
    }

    if (!rawText) {
      await this.sendAiProWelcome(chatId, fromUser);
      return;
    }

    // Standard multi-turn Gemini AI Chat
    try {
      const result = await aiProService.chat({
        prompt: rawText,
        history: session.aiHistory,
        userId: `tg_${chatId}`,
        userLabel: fromUser,
      });
      session.aiHistory.push({ role: 'user', text: rawText });
      session.aiHistory.push({ role: 'assistant', text: result.reply });
      if (session.aiHistory.length > 20) session.aiHistory = session.aiHistory.slice(-20);

      await this.sendMessage(chatId, {
        text: result.reply.slice(0, 4000),
        reply_markup: this.buildAiProMenuKeyboard(),
      });
    } catch (err: any) {
      await this.sendMessage(chatId, {
        text: `❌ <b>AI ত্রুটি:</b> ${escapeTgHtml(err?.message || 'উত্তর তৈরি করা যায়নি।')}`,
        parse_mode: 'HTML',
      });
    }
  }

  private async handleAiProBotCallback(chatId: number, fromUser: string, data: string) {
    const session = this.getSession(chatId);

    if (data === 'ai_web_form') {
      session.aiState = 'AWAITING_WEBSITE_PROMPT';
      await this.sendMessage(chatId, {
        text: `🌐 <b>AI Website Builder:</b>\nআপনি কেমন ওয়েবসাইট বানাতে চান তা লিখে পাঠান। আমি সাথে সাথে কোড, লাইভ লিংক এবং ZIP তৈরি করে দেব!`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (data === 'ai_app_form') {
      session.aiState = 'AWAITING_APP_NAME';
      await this.sendMessage(chatId, {
        text: `📱 <b>AI Android App Builder — ধাপ ১/৩:</b>\nআপনার অ্যাপের নাম লিখে পাঠান:`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (data === 'ai_skip_icon') {
      session.aiAppIconBuffer = undefined;
      session.aiState = 'AWAITING_APP_PROMPT';
      await this.sendMessage(chatId, {
        text: `📱 <b>ধাপ ৩/৩:</b> এবার অ্যাপটি কেমন হবে ও কী ফিচার থাকবে তা লিখে পাঠান:`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (data === 'ai_code_form') {
      session.aiState = 'AWAITING_CODE_PROMPT';
      await this.sendMessage(chatId, {
        text: `💻 <b>AI Code Assistant:</b>\nHTML, CSS, JavaScript, Python বা যেকোনো কোডের প্রশ্ন/ভুল লিখে পাঠান:`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (data === 'ai_reset') {
      await this.handleAiProBotMessage({}, chatId, fromUser, '/reset', '');
      return;
    }

    await this.sendAiProWelcome(chatId, fromUser);
  }

  private buildAiMediaBotKeyboard() {
    return {
      inline_keyboard: [
        [
          { text: '🎬 Video to Audio (MP3)', callback_data: 'med_v2a' },
          { text: '🎵 Audio to Video (MP4)', callback_data: 'med_a2v' },
        ],
        [
          { text: '🖼️ Image to Direct Link', callback_data: 'med_img2link' },
          { text: '📦 APK to Direct Link', callback_data: 'med_apk2link' },
        ],
        [
          { text: '📊 মিডিয়া স্ট্যাটাস', callback_data: 'med_status' },
          { text: '📁 আমার হিস্ট্রি', callback_data: 'med_history' },
        ],
        [
          { text: '📖 ব্যবহার নির্দেশিকা', callback_data: 'med_help' },
          { text: '🔄 মেনু / রিসেট', callback_data: 'med_reset' },
        ],
      ],
    };
  }

  private buildAiMediaBotReplyKeyboard() {
    return {
      keyboard: [
        [{ text: '🎬 Video to Audio (MP3)' }, { text: '🎵 Audio to Video (MP4)' }],
        [{ text: '🖼️ Image to Direct Link' }, { text: '📦 APK to Direct Link' }],
        [{ text: '📊 মিডিয়া স্ট্যাটাস' }, { text: '📁 আমার হিস্ট্রি' }],
        [{ text: '📖 ব্যবহার নির্দেশিকা' }, { text: '🔄 মেনু / রিসেট' }],
      ],
      resize_keyboard: true,
      one_time_keyboard: false,
    };
  }

  private async sendAiMediaBotWelcome(chatId: number, fromUser: string) {
    const text =
      `🤖 <b>Telegram AI Bot — All-in-One AI Media Converter</b> (${escapeTgHtml(this.label)})\n\n` +
      `স্বাগতম <b>${escapeTgHtml(fromUser)}</b>!\n` +
      `এই বট ৬-এর ভেতরেই আপনি সমস্ত মিডিয়া কনভার্ট ও সরাসরি ডাউনলোড লিংক তৈরি করতে পারবেন:\n\n` +
      `🎬 <b>১. Video to Audio Converter</b> — ভিডিও থেকে হাই-কোয়ালিটি MP3 অডিও\n` +
      `🎵 <b>২. Audio to Video Converter</b> — অডিও থেকে আকর্ষণীয় পোস্টার সহ MP4 ভিডিও\n` +
      `🖼️ <b>৩. Image to Direct Link</b> — যেকোনো ছবির স্থায়ী ডিরেক্ট URL ও কোড\n` +
      `📦 <b>৪. APK to Direct Download Link</b> — অ্যান্ড্রয়েড APK-এর হাই-স্পিড ডাউনলোড লিংক\n` +
      `📁 <b>৫. History & Records</b> — সরাসরি চ্যাটে সব কনভার্ট করা ফাইলের হিস্ট্রি\n\n` +
      `👇 <b>নিচের বড় বাটনগুলো ব্যবহার করুন অথবা সরাসরি ভিডিও/অডিও/ছবি/APK সেন্ড করুন:</b>`;

    // 1. Activate persistent mobile reply keyboard at the bottom
    await this.sendMessage(chatId, {
      text,
      parse_mode: 'HTML',
      reply_markup: this.buildAiMediaBotReplyKeyboard(),
    });

    // 2. Also provide inline action buttons
    await this.sendMessage(chatId, {
      text: `⚡ <b>কুইক অ্যাকশন বাটন:</b>`,
      parse_mode: 'HTML',
      reply_markup: this.buildAiMediaBotKeyboard(),
    });
  }

  private async sendAiMediaBotHistory(chatId: number) {
    const publicBase = (process.env.APP_URL || '').replace(/\/+$/, '');
    const items = aiMediaBotService.getHistory(10);

    if (items.length === 0) {
      await this.sendMessage(chatId, {
        text:
          `📭 <b>কোনো মিডিয়া ফাইল হিস্ট্রি নেই!</b>\n\n` +
          `আপনি এখনো কোনো ভিডিও, অডিও, ইমেজ বা APK কনভার্ট করেননি।\n` +
          `সরাসরি চ্যাটে যেকোনো ফাইল পাঠান, সাথে সাথে রূপান্তরিত হয়ে হিস্ট্রিতে যুক্ত হবে!`,
        parse_mode: 'HTML',
        reply_markup: this.buildAiMediaBotKeyboard(),
      });
      return;
    }

    const typeIcons: Record<string, string> = {
      video_to_audio: '🎬 Video ➔ Audio (MP3)',
      audio_to_video: '🎵 Audio ➔ Video (MP4)',
      image_link: '🖼️ Image Direct Link',
      apk_link: '📦 APK Direct Link',
    };

    let text = `📁 <b>সাম্প্রতিক মিডিয়া কনভার্ট হিস্ট্রি (শেষ ${items.length} টি):</b>\n\n`;

    items.forEach((item, index) => {
      const typeLabel = typeIcons[item.type] || '📁 মিডিয়া';
      const directUrl = publicBase ? `${publicBase}${item.fileUrl}` : item.fileUrl;
      const dateStr = new Date(item.createdAt).toLocaleDateString('bn-BD', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

      text += `<b>${index + 1}. ${typeLabel}</b>\n`;
      text += `🏷️ নাম: <code>${escapeTgHtml(item.title)}</code>\n`;
      text += `📏 সাইজ: ${item.fileSizeFormatted} | 🕒 ${dateStr}\n`;
      text += `🔗 লিংক: ${escapeTgHtml(directUrl)}\n\n`;
    });

    text += `👇 <i>যেকোনো নতুন ফাইল কনভার্ট করতে ফাইলটি পাঠিয়ে দিন অথবা নিচের মেনু বাটন ব্যবহার করুন।</i>`;

    await this.sendMessage(chatId, {
      text,
      parse_mode: 'HTML',
      reply_markup: this.buildAiMediaBotKeyboard(),
    });
  }

  private async sendAiMediaBotHelp(chatId: number) {
    const publicBase = (process.env.APP_URL || '').replace(/\/+$/, '');
    const text =
      `📖 <b>AI Media Bot (Bot 6) — পূর্ণাঙ্গ ব্যবহার নির্দেশিকা</b>\n\n` +
      `এই বটের মাধ্যমে আপনি সরাসরি টেলিগ্রামের ভেতর থেকেই যেকোনো মিডিয়া কনভার্ট ও ডিরেক্ট লিংক তৈরি করতে পারবেন:\n\n` +
      `🎬 <b>১. Video to Audio (MP3):</b>\n` +
      `• যেকোনো ভিডিও ফাইল (MP4, MKV, MOV, WebM ইত্যাদি) সরাসরি চ্যাটে পাঠান।\n` +
      `• বট সাথে সাথে ভিডিও থেকে উচ্চমানের ১৯২kbps MP3 অডিও আলাদা করে ফাইল ও ডাউনলোড লিংক দেবে।\n\n` +
      `🎵 <b>২. Audio to Video (MP4):</b>\n` +
      `• যেকোনো অডিও গান বা রেকর্ড চ্যাটে পাঠান।\n` +
      `• বট আর্টওয়ার্ক পোস্টার সহ পূর্ণাঙ্গ MP4 ভিডিও ফাইল ও ডিরেক্ট লিংক বানিয়ে দেবে।\n\n` +
      `🖼️ <b>৩. Image to Direct Link:</b>\n` +
      `• গ্যালারি থেকে যেকোনো ছবি সেন্ড করুন।\n` +
      `• বট তাৎক্ষণিক পার্মানেন্ট হাই-স্পিড ডিরেক্ট ইমেজ লিংক, HTML ও Markdown কোড দেবে।\n\n` +
      `📦 <b>৪. APK to Direct Download Link:</b>\n` +
      `• আপনার Android APK ফাইলটি পাঠান।\n` +
      `• শেয়ারযোগ্য হাই-স্পিড ওয়ান-ক্লিক ডিরেক্ট ডাউনলোড লিংক পেয়ে যাবেন।\n\n` +
      `⚡ <b>কমান্ড ও বাটন:</b>\n` +
      `• /start — মূল মেনু ও মোবাইল বাটন সক্রিয়করণ\n` +
      `• /v2a — ভিডিও থেকে অডিও কনভার্ট\n` +
      `• /a2v — অডিও থেকে ভিডিও কনভার্ট\n` +
      `• /img2link — ছবি থেকে ডিরেক্ট লিংক\n` +
      `• /apk2link — APK থেকে ডিরেক্ট লিংক\n` +
      `• /history — শেষ কনভার্ট হিস্ট্রি দেখা\n` +
      `• /status — সিস্টেম ও স্টোরেজ স্ট্যাটাস\n` +
      `• /reset — সেশন রিসেট`;

    await this.sendMessage(chatId, {
      text,
      parse_mode: 'HTML',
      reply_markup: this.buildAiMediaBotKeyboard(),
    });
  }

  private async handleAiMediaBotCallback(chatId: number, fromUser: string, data: string) {
    const session = this.getSession(chatId);
    if (data === 'med_v2a') {
      session.mediaBotState = 'AWAITING_V2A_VIDEO';
      await this.sendMessage(chatId, {
        text:
          `🎬 <b>Video to Audio Converter (MP3)</b>\n\n` +
          `আপনার ভিডিও ফাইলটি (MP4, MKV, WebM, MOV ইত্যাদি) এখনই চ্যাটে সেন্ড করুন।\n` +
          `বট সাথে সাথে ব্যাকগ্রাউন্ড মিউজিক/অডিও আলাদা করে উচ্চমানের MP3 ফাইল এবং ডিরেক্ট লিংক প্রদান করবে!`,
        parse_mode: 'HTML',
      });
      return;
    }
    if (data === 'med_a2v') {
      session.mediaBotState = 'AWAITING_A2V_AUDIO';
      await this.sendMessage(chatId, {
        text:
          `🎵 <b>Audio to Video Converter (MP4)</b>\n\n` +
          `আপনার অডিও ফাইলটি (MP3, WAV, M4A বা Voice Note) সেন্ড করুন।\n` +
          `বট সাথে সাথে আকর্ষণীয় পোস্টার সহ পূর্ণাঙ্গ MP4 ভিডিও ফাইল ও ডিরেক্ট লিঙ্ক বানিয়ে দেবে!`,
        parse_mode: 'HTML',
      });
      return;
    }
    if (data === 'med_img2link') {
      session.mediaBotState = 'AWAITING_IMAGE_LINK';
      await this.sendMessage(chatId, {
        text:
          `🖼️ <b>Image to Direct Link Generator</b>\n\n` +
          `যেকোনো ছবি বা ইমেজ সেন্ড করুন।\n` +
          `বট তৎক্ষণাৎ একটি পার্মানেন্ট হাই-স্পিড ডিরেক্ট ইমেজ URL, HTML &lt;img&gt; কোড ও Markdown লিংক তৈরি করে দেবে!`,
        parse_mode: 'HTML',
      });
      return;
    }
    if (data === 'med_apk2link') {
      session.mediaBotState = 'AWAITING_APK_LINK';
      await this.sendMessage(chatId, {
        text:
          `📦 <b>APK to Direct Download Link</b>\n\n` +
          `আপনার অ্যান্ড্রয়েড APK ফাইলটি ফাইল হিসেবে সেন্ড করুন।\n` +
          `বট সাথে সাথে শেয়ারযোগ্য হাই-স্পিড ডিরেক্ট ডাউনলোড লিংক জেনারেট করে দেবে!`,
        parse_mode: 'HTML',
      });
      return;
    }
    if (data === 'med_history') {
      await this.sendAiMediaBotHistory(chatId);
      return;
    }
    if (data === 'med_help') {
      await this.sendAiMediaBotHelp(chatId);
      return;
    }
    if (data === 'med_status') {
      const stats = aiMediaBotService.getStats();
      await this.sendMessage(chatId, {
        text:
          `📊 <b>AI Media Bot সামগ্রিক স্ট্যাটাস</b> (${escapeTgHtml(this.label)})\n\n` +
          `📁 <b>মোট আইটেম:</b> ${stats.totalItems} টি\n` +
          `🎬 <b>Video ➔ Audio:</b> ${stats.videoToAudioCount} টি\n` +
          `🎵 <b>Audio ➔ Video:</b> ${stats.audioToVideoCount} টি\n` +
          `🖼️ <b>Image Links:</b> ${stats.imageLinksCount} টি\n` +
          `📦 <b>APK Links:</b> ${stats.apkLinksCount} টি\n` +
          `💾 <b>ব্যবহৃত স্টোরেজ:</b> ${stats.totalSizeFormatted}\n` +
          `🟢 <b>সার্ভার স্ট্যাটাস:</b> সচল ও কার্যকর`,
        parse_mode: 'HTML',
        reply_markup: this.buildAiMediaBotKeyboard(),
      });
      return;
    }
    if (data === 'med_reset') {
      session.mediaBotState = 'IDLE';
      session.mediaCoverBuffer = undefined;
      await this.sendMessage(chatId, {
        text: `🔄 <b>AI Media Bot স্টেট রিসেট সম্পন্ন হয়েছে!</b>`,
        parse_mode: 'HTML',
        reply_markup: this.buildAiMediaBotKeyboard(),
      });
      return;
    }
    await this.sendAiMediaBotWelcome(chatId, fromUser);
  }

  private async handleAiMediaBotMessage(
    msg: any,
    chatId: number,
    fromUser: string,
    rawText: string,
    caption: string
  ) {
    const session = this.getSession(chatId);

    if (
      rawText === '/start' ||
      rawText.startsWith('/start ') ||
      rawText === '/menu' ||
      rawText.includes('মেনু') ||
      rawText.includes('রিসেট') ||
      rawText.includes('🔄')
    ) {
      session.mediaBotState = 'IDLE';
      this.addLog('info', `[${this.label}] /start দিয়েছেন ${fromUser}`);
      await this.sendAiMediaBotWelcome(chatId, fromUser);
      return;
    }

    if (
      rawText === '/help' ||
      rawText.startsWith('/help') ||
      rawText.includes('নির্দেশিকা') ||
      rawText.includes('সাহায্য') ||
      rawText.includes('help')
    ) {
      await this.sendAiMediaBotHelp(chatId);
      return;
    }

    if (
      rawText === '/history' ||
      rawText.startsWith('/history') ||
      rawText.includes('হিস্ট্রি') ||
      rawText.includes('ইতিহাস') ||
      rawText.includes('history')
    ) {
      await this.sendAiMediaBotHistory(chatId);
      return;
    }

    if (
      rawText === '/status' ||
      rawText.includes('মিডিয়া স্ট্যাটাস') ||
      rawText.includes('স্ট্যাটাস') ||
      rawText.includes('status')
    ) {
      const stats = aiMediaBotService.getStats();
      await this.sendMessage(chatId, {
        text:
          `📊 <b>AI Media Bot সামগ্রিক স্ট্যাটাস</b> (${escapeTgHtml(this.label)})\n\n` +
          `📁 <b>মোট আইটেম:</b> ${stats.totalItems} টি\n` +
          `🎬 <b>Video ➔ Audio:</b> ${stats.videoToAudioCount} টি\n` +
          `🎵 <b>Audio ➔ Video:</b> ${stats.audioToVideoCount} টি\n` +
          `🖼️ <b>Image Links:</b> ${stats.imageLinksCount} টি\n` +
          `📦 <b>APK Links:</b> ${stats.apkLinksCount} টি\n` +
          `💾 <b>ব্যবহৃত স্টোরেজ:</b> ${stats.totalSizeFormatted}\n` +
          `🟢 <b>সার্ভার স্ট্যাটাস:</b> সচল ও কার্যকর`,
        parse_mode: 'HTML',
        reply_markup: this.buildAiMediaBotKeyboard(),
      });
      return;
    }

    if (
      rawText === '/v2a' ||
      rawText.includes('Video to Audio') ||
      rawText.includes('ভিডিও থেকে অডিও') ||
      rawText.includes('video to audio')
    ) {
      await this.handleAiMediaBotCallback(chatId, fromUser, 'med_v2a');
      return;
    }

    if (
      rawText === '/a2v' ||
      rawText.includes('Audio to Video') ||
      rawText.includes('অডিও থেকে ভিডিও') ||
      rawText.includes('audio to video')
    ) {
      await this.handleAiMediaBotCallback(chatId, fromUser, 'med_a2v');
      return;
    }

    if (
      rawText === '/img2link' ||
      rawText.includes('Image to Direct Link') ||
      rawText.includes('ছবি থেকে লিংক') ||
      rawText.includes('image link')
    ) {
      await this.handleAiMediaBotCallback(chatId, fromUser, 'med_img2link');
      return;
    }

    if (
      rawText === '/apk2link' ||
      rawText.includes('APK to Direct Link') ||
      rawText.includes('APK লিংক') ||
      rawText.includes('apk link')
    ) {
      await this.handleAiMediaBotCallback(chatId, fromUser, 'med_apk2link');
      return;
    }

    const publicBase = (process.env.APP_URL || '').replace(/\/+$/, '');

    const downloadTelegramFile = async (fileId: string): Promise<Buffer> => {
      const infoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${fileId}`);
      const info = await infoRes.json();
      if (!info.ok || !info.result?.file_path) {
        throw new Error('Telegram সার্ভার থেকে ফাইল ডাউনলোড করা সম্ভব হয়নি।');
      }
      const fileRes = await fetch(`https://api.telegram.org/file/bot${this.token}/${info.result.file_path}`);
      if (!fileRes.ok) throw new Error('ফাইল ডাটা লোড ব্যর্থ হয়েছে।');
      return Buffer.from(await fileRes.arrayBuffer());
    };

    // Case 1: Video File Upload (Video -> MP3)
    const isVideoMsg = Boolean(
      msg.video ||
      (msg.document && (
        (msg.document.mime_type && msg.document.mime_type.startsWith('video/')) ||
        /\.(mp4|mkv|mov|avi|webm|flv|wmv)$/i.test(msg.document.file_name || '')
      )) ||
      session.mediaBotState === 'AWAITING_V2A_VIDEO'
    );

    if (isVideoMsg && (msg.video || msg.document)) {
      const fileId = msg.video ? msg.video.file_id : msg.document.file_id;
      const fileName = (msg.video && msg.video.file_name) || (msg.document && msg.document.file_name) || `video_${Date.now()}.mp4`;

      await this.sendMessage(chatId, {
        text: `⏳ <b>ভিডিও প্রসেসিং শুরু হয়েছে...</b>\nঅডিও (MP3) রূপান্তর করা হচ্ছে... অনুগ্রহ করে একটু অপেক্ষা করুন।`,
        parse_mode: 'HTML',
      });

      try {
        const videoBuffer = await downloadTelegramFile(fileId);
        const item = await aiMediaBotService.convertVideoToAudio({
          inputBuffer: videoBuffer,
          originalName: fileName,
          source: 'telegram',
          userId: String(chatId),
          userName: fromUser,
        });

        session.mediaBotState = 'IDLE';
        this.totalBuilds++;
        const directUrl = publicBase ? `${publicBase}${item.fileUrl}` : item.fileUrl;
        const outDiskPath = path.resolve(process.cwd(), 'public', item.fileUrl.replace(/^\//, ''));
        const mp3Buffer = fs.existsSync(outDiskPath) ? fs.readFileSync(outDiskPath) : null;

        const captionMsg =
          `🎬 <b>Video ➔ Audio (MP3) রূপান্তর সম্পন্ন!</b>\n\n` +
          `🎵 <b>নাম:</b> ${escapeTgHtml(item.title)}\n` +
          `📏 <b>সাইজ:</b> ${item.fileSizeFormatted}\n\n` +
          `🔗 <b>ডিরেক্ট ডাউনলোড লিংক:</b>\n<code>${escapeTgHtml(directUrl)}</code>`;

        if (mp3Buffer) {
          await this.sendDocument(
            chatId,
            mp3Buffer,
            path.basename(item.fileUrl),
            captionMsg,
            {
              inline_keyboard: [
                ...(publicBase ? [[{ text: '⚡ হাই-স্পিড ডাউনলোড', url: directUrl }]] : []),
                [
                  { text: '🔄 আরও কনভার্ট করুন', callback_data: 'med_v2a' },
                  { text: '📁 হিস্ট্রি দেখুন', callback_data: 'med_history' },
                ],
              ],
            },
            'HTML'
          );
        } else {
          await this.sendMessage(chatId, {
            text: captionMsg,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                ...(publicBase ? [[{ text: '⚡ হাই-স্পিড ডাউনলোড', url: directUrl }]] : []),
                [
                  { text: '🔄 আরও কনভার্ট করুন', callback_data: 'med_v2a' },
                  { text: '📁 হিস্ট্রি দেখুন', callback_data: 'med_history' },
                ],
              ],
            },
          });
        }
      } catch (err: any) {
        this.addLog('error', `[${this.label}] Video to Audio ব্যর্থ: ${err.message}`, fromUser);
        await this.sendMessage(chatId, {
          text: `❌ <b>কনভার্ট ব্যর্থ হয়েছে:</b> ${escapeTgHtml(err.message || 'ত্রুটি ঘটেছে')}`,
          parse_mode: 'HTML',
          reply_markup: this.buildAiMediaBotKeyboard(),
        });
      }
      return;
    }

    // Case 2: Audio File Upload (Audio -> MP4)
    const isAudioMsg = Boolean(
      msg.audio ||
      msg.voice ||
      (msg.document && (
        (msg.document.mime_type && msg.document.mime_type.startsWith('audio/')) ||
        /\.(mp3|wav|ogg|m4a|aac|flac|wma)$/i.test(msg.document.file_name || '')
      )) ||
      session.mediaBotState === 'AWAITING_A2V_AUDIO'
    );

    if (isAudioMsg && (msg.audio || msg.voice || msg.document)) {
      const fileId = msg.audio ? msg.audio.file_id : msg.voice ? msg.voice.file_id : msg.document.file_id;
      const fileName =
        (msg.audio && msg.audio.file_name) ||
        (msg.document && msg.document.file_name) ||
        `audio_${Date.now()}.mp3`;

      await this.sendMessage(chatId, {
        text: `⏳ <b>অডিও প্রসেসিং শুরু হয়েছে...</b>\nভিডিও (MP4) ফাইলে রূপান্তর করা হচ্ছে...`,
        parse_mode: 'HTML',
      });

      try {
        const audioBuffer = await downloadTelegramFile(fileId);
        const item = await aiMediaBotService.convertAudioToVideo({
          audioBuffer,
          coverImageBuffer: session.mediaCoverBuffer,
          originalName: fileName,
          source: 'telegram',
          userId: String(chatId),
          userName: fromUser,
        });

        session.mediaBotState = 'IDLE';
        this.totalBuilds++;
        const directUrl = publicBase ? `${publicBase}${item.fileUrl}` : item.fileUrl;
        const outDiskPath = path.resolve(process.cwd(), 'public', item.fileUrl.replace(/^\//, ''));
        const mp4Buffer = fs.existsSync(outDiskPath) ? fs.readFileSync(outDiskPath) : null;

        const captionMsg =
          `🎵 <b>Audio ➔ Video (MP4) রূপান্তর সম্পন্ন!</b>\n\n` +
          `🎬 <b>নাম:</b> ${escapeTgHtml(item.title)}\n` +
          `📏 <b>সাইজ:</b> ${item.fileSizeFormatted}\n\n` +
          `🔗 <b>ডিরেক্ট ডাউনলোড লিংক:</b>\n<code>${escapeTgHtml(directUrl)}</code>`;

        if (mp4Buffer) {
          await this.sendDocument(
            chatId,
            mp4Buffer,
            path.basename(item.fileUrl),
            captionMsg,
            {
              inline_keyboard: [
                ...(publicBase ? [[{ text: '⚡ ডিরেক্ট ডাউনলোড', url: directUrl }]] : []),
                [
                  { text: '🔄 আরও অডিও কনভার্ট', callback_data: 'med_a2v' },
                  { text: '📁 হিস্ট্রি দেখুন', callback_data: 'med_history' },
                ],
              ],
            },
            'HTML'
          );
        } else {
          await this.sendMessage(chatId, {
            text: captionMsg,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                ...(publicBase ? [[{ text: '⚡ ডিরেক্ট ডাউনলোড', url: directUrl }]] : []),
                [
                  { text: '🔄 আরও অডিও কনভার্ট', callback_data: 'med_a2v' },
                  { text: '📁 হিস্ট্রি দেখুন', callback_data: 'med_history' },
                ],
              ],
            },
          });
        }
      } catch (err: any) {
        this.addLog('error', `[${this.label}] Audio to Video ব্যর্থ: ${err.message}`, fromUser);
        await this.sendMessage(chatId, {
          text: `❌ <b>কনভার্ট ব্যর্থ হয়েছে:</b> ${escapeTgHtml(err.message || 'ত্রুটি ঘটেছে')}`,
          parse_mode: 'HTML',
          reply_markup: this.buildAiMediaBotKeyboard(),
        });
      }
      return;
    }

    // Case 3: Image Upload (Image to Direct Link)
    if (msg.photo && Array.isArray(msg.photo) && msg.photo.length > 0) {
      const largest = msg.photo[msg.photo.length - 1];
      try {
        const photoBuffer = await downloadTelegramFile(largest.file_id);
        const item = aiMediaBotService.storeImageDirectLink({
          buffer: photoBuffer,
          originalName: `photo_${Date.now()}.png`,
          source: 'telegram',
          userId: String(chatId),
          userName: fromUser,
        });

        session.mediaBotState = 'IDLE';
        this.totalBuilds++;
        const directUrl = publicBase ? `${publicBase}${item.fileUrl}` : item.fileUrl;

        await this.sendMessage(chatId, {
          text:
            `🖼️ <b>ইমেজ ডিরেক্ট লিংক তৈরি সম্পন্ন!</b>\n\n` +
            `🔗 <b>Direct Link:</b>\n<code>${escapeTgHtml(directUrl)}</code>\n\n` +
            `🌐 <b>HTML Embed:</b>\n<code>&lt;img src="${escapeTgHtml(directUrl)}" alt="${escapeTgHtml(item.title)}" /&gt;</code>\n\n` +
            `📝 <b>Markdown:</b>\n<code>![image](${escapeTgHtml(directUrl)})</code>\n\n` +
            `📏 <b>সাইজ:</b> ${item.fileSizeFormatted}`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              ...(publicBase ? [[{ text: '🔗 ব্রাউজারে ওপেন করুন', url: directUrl }]] : []),
              [
                { text: '📤 আরও ছবি আপলোড', callback_data: 'med_img2link' },
                { text: '📁 হিস্ট্রি দেখুন', callback_data: 'med_history' },
              ],
            ],
          },
        });
      } catch (err: any) {
        await this.sendMessage(chatId, {
          text: `❌ <b>ছবি সংরক্ষণ ত্রুটি:</b> ${escapeTgHtml(err.message)}`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    // Case 4: APK File Upload (APK to Direct Download Link)
    if (
      msg.document &&
      (msg.document.file_name?.toLowerCase().endsWith('.apk') ||
        session.mediaBotState === 'AWAITING_APK_LINK')
    ) {
      await this.sendMessage(chatId, {
        text: `⏳ <b>APK প্রসেসিং ও হাই-স্পিড লিংক তৈরি হচ্ছে...</b>`,
        parse_mode: 'HTML',
      });
      try {
        const apkBuffer = await downloadTelegramFile(msg.document.file_id);
        const item = aiMediaBotService.storeApkDirectLink({
          buffer: apkBuffer,
          originalName: msg.document.file_name || 'app.apk',
          source: 'telegram',
          userId: String(chatId),
          userName: fromUser,
        });

        session.mediaBotState = 'IDLE';
        this.totalBuilds++;
        const directUrl = publicBase ? `${publicBase}${item.fileUrl}` : item.fileUrl;

        await this.sendMessage(chatId, {
          text:
            `📦 <b>APK Direct Download Link সফলভাবে তৈরি হয়েছে!</b>\n\n` +
            `📱 <b>অ্যাপ নাম:</b> ${escapeTgHtml(item.title)}\n` +
            `📏 <b>সাইজ:</b> ${item.fileSizeFormatted}\n\n` +
            `⚡ <b>হাই-স্পিড ডিরেক্ট ডাউনলোড লিংক:</b>\n<code>${escapeTgHtml(directUrl)}</code>\n\n` +
            `এই লিংক যে কাউকে দিলে ব্রাউজারে ক্লিক করলেই সরাসরি APK ডাউনলোড শুরু হবে।`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              ...(publicBase ? [[{ text: '⚡ ডিরেক্ট ডাউনলোড', url: directUrl }]] : []),
              [
                { text: '📦 আরও APK আপলোড', callback_data: 'med_apk2link' },
                { text: '📁 হিস্ট্রি দেখুন', callback_data: 'med_history' },
              ],
            ],
          },
        });
      } catch (err: any) {
        await this.sendMessage(chatId, {
          text: `❌ <b>APK প্রসেসিং ত্রুটি:</b> ${escapeTgHtml(err.message)}`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    // Fallback
    await this.sendMessage(chatId, {
      text:
        `ℹ️ <b>AI Media Bot নির্দেশিকা:</b>\n\n` +
        `অনুগ্রহ করে কোনো ফাইল (ভিডিও, অডিও, ছবি বা APK) পাঠান অথবা নিচের যেকোনো বাটন চাপুন।`,
      parse_mode: 'HTML',
      reply_markup: this.buildAiMediaBotKeyboard(),
    });
  }

  private async handlePhotoUpload(chatId: number, fromUser: string, photoSizes: any[], caption: string) {
    this.addLog('info', `[${this.label}] ${fromUser} অ্যাপের জন্য ছবি আপলোড করেছেন`);
    const session = this.getSession(chatId);
    const largestPhoto = photoSizes[photoSizes.length - 1];

    const noticeMsg = await this.sendMessage(chatId, {
      text: '⏳ **ছবি ডাউনলোড ও প্রসেস করা হচ্ছে...**',
    });
    const noticeMsgId = noticeMsg?.result?.message_id;

    try {
      const fileInfoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${largestPhoto.file_id}`);
      const fileInfoData = await fileInfoRes.json();

      if (!fileInfoData.ok || !fileInfoData.result?.file_path) {
        throw new Error('Telegram থেকে ছবি ডাউনলোড করা যায়নি।');
      }

      const downloadUrl = `https://api.telegram.org/file/bot${this.token}/${fileInfoData.result.file_path}`;
      const downloadRes = await fetch(downloadUrl);
      if (!downloadRes.ok) throw new Error('ছবির ডাটা ডাউনলোড ব্যর্থ হয়েছে।');

      const photoBuffer = Buffer.from(await downloadRes.arrayBuffer());
      session.customIconBuffer = photoBuffer;

      const extractedPhotoUrl = extractUrlFromText(caption);

      if (extractedPhotoUrl) {
        const detectedUrl = extractedPhotoUrl.url;
        const inlineName = extractedPhotoUrl.remainingText.length >= 2 ? extractedPhotoUrl.remainingText : undefined;

        if (noticeMsgId) {
          const displayPhotoUrl = detectedUrl.length > 250 ? `${detectedUrl.slice(0, 250)}...` : detectedUrl;
          await this.editMessage(
            chatId,
            noticeMsgId,
            `📸 <b>ছবি ও লিংক সফলভাবে পাওয়া গেছে!</b>\n🌐 ওয়েবসাইট: <code>${escapeTgHtml(displayPhotoUrl)}</code>\n\n⚙️ APK তৈরি শুরু হচ্ছে...`,
            undefined,
            'HTML'
          );
        }

        await this.startUrlBuild(chatId, fromUser, detectedUrl, inlineName);
        return;
      }

      if (caption && caption.length >= 2) {
        const cleanCaption = caption.replace(/^(এপের\s*নাম|অ্যাপের\s*নাম|নাম)[\s।:—\-–]+/i, '').trim();
        session.customName = cleanCaption || caption;
      }

      const hasUrl = Boolean(session.pendingUrl);
      const hasFile = Boolean(session.pendingFile);

      let text = `📸 **এপের ছবি (লোগো) সফলভাবে সেভ করা হয়েছে!**\n\n` +
        `🏷️ **এপের নাম:** **${session.customName || 'সেট করা হয়নি'}**\n` +
        (hasUrl ? `🌐 **ওয়েবসাইট লিংক:** \`${session.pendingUrl}\`\n\n` : hasFile ? `📦 **ফাইল:** \`${session.pendingFile?.fileName}\`\n\n` : '\n');

      const inlineKeyboard: any[][] = [];

      if (hasUrl || hasFile) {
        text += `👇 আপনার ছবি ও নাম প্রস্তুত। এখনই কি APK তৈরি করতে চান?`;
        inlineKeyboard.push([
          { text: '🚀 এই ছবি ও নাম দিয়ে এখনই APK তৈরি করুন', callback_data: 'btn_build_now' },
        ]);
        inlineKeyboard.push([
          { text: '✏️ এপের নাম পরিবর্তন করুন', callback_data: 'btn_set_name' },
        ]);
      } else {
        text += `📱 এবার আপনার **ওয়েবসাইট লিংক** পাঠান (যেমন: \`https://facebook.com\`) অথবা **HTML/ZIP ফাইল** দিন, এই ছবি দিয়ে সরাসরি APK তৈরি হবে!`;
        inlineKeyboard.push([
          { text: '✏️ এপের নাম সেট করুন', callback_data: 'btn_set_name' },
        ]);
      }

      if (noticeMsgId) {
        await this.editMessage(chatId, noticeMsgId, text);
      } else {
        await this.sendMessage(chatId, { text, reply_markup: { inline_keyboard: inlineKeyboard } });
      }
    } catch (err: any) {
      this.addLog('error', `[${this.label}] ছবি প্রসেস ব্যর্থ: ${err.message}`);
      if (noticeMsgId) {
        await this.editMessage(chatId, noticeMsgId, `❌ ছবি প্রসেস করতে ত্রুটি: ${err.message}`);
      }
    }
  }

  public async startUrlBuild(chatId: number, fromUser: string, rawUrl: string, customNameOverride?: string) {
    const url = normalizeTargetUrl(rawUrl);
    this.addLog('info', `[${this.label}] ${fromUser} সাইট লিংক বিল্ড শুরু: ${url}`);
    const session = this.getSession(chatId);

    let appTitle = customNameOverride || session.customName;
    if (!appTitle) {
      try {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./, '');
        const namePart = host.split('.')[0] || 'App';
        appTitle = namePart.charAt(0).toUpperCase() + namePart.slice(1);
      } catch {
        appTitle = 'Web App';
      }
    }

    const hasCustomIcon = Boolean(session.customIconBuffer);
    const displayUrl = url.length > 280 ? `${url.slice(0, 280)}...` : url;

    const initialMsg = await this.sendMessage(chatId, {
      parse_mode: 'HTML',
      text: `🌐 <b>সাইট লিংক:</b> <code>${escapeTgHtml(displayUrl)}</code>\n` +
        `🏷️ <b>এপের নাম:</b> <b>${escapeTgHtml(appTitle)}</b>\n` +
        `🖼️ <b>এপের ছবি:</b> ${hasCustomIcon ? '✅ আপনার ছবি সেট করা আছে' : 'ডিফল্ট ছবি'}\n\n` +
        `⚙️ <b>Android APK তৈরির প্রক্রিয়া শুরু হচ্ছে...</b>`,
    });

    const statusMsgId = initialMsg?.result?.message_id;

    try {
      const buildResult = await buildApkFromBuffer(null, {
        sourceType: 'url',
        siteUrl: url,
        appName: appTitle,
        iconBuffer: session.customIconBuffer,
        onProgress: async (step, total, msg) => {
          if (statusMsgId) {
            const bar = '▓'.repeat(step) + '░'.repeat(total - step);
            const progressText = `⚙️ <b>APK রূপান্তর চলছে (${step}/${total})</b>\n[${bar}] ${Math.round((step / total) * 100)}%\n\n${escapeTgHtml(msg)}`;
            await this.editMessage(chatId, statusMsgId, progressText, undefined, 'HTML');
          }
        },
      });

      this.totalBuilds++;
      this.addLog('success', `[${this.label}] URL থেকে APK তৈরি সফল: ${buildResult.fileName} (${buildResult.fileSizeFormatted})`);

      firebaseService.recordConversion({
        id: buildResult.id,
        appName: buildResult.appName,
        siteUrl: url,
        fileName: buildResult.fileName,
        fileSize: buildResult.fileSize,
        userId: String(chatId),
        status: 'completed',
        createdAt: new Date().toISOString(),
      }).catch(() => {});

      firebaseService.trackUser({
        userId: String(chatId),
        chatId: String(chatId),
        username: fromUser.replace('@', ''),
        incrementBuild: true,
      }).catch(() => {});

      if (statusMsgId) {
        await this.editMessage(
          chatId,
          statusMsgId,
          `✅ <b>APK তৈরি সম্পন্ন হয়েছে!</b>\n\n📱 এপের ছবি ও APK ফাইল পাঠানো হচ্ছে...`,
          undefined,
          'HTML'
        );
      }

      const iconToSend = buildResult.iconPngBuffer || session.customIconBuffer;
      if (iconToSend) {
        await this.sendPhoto(
          chatId,
          iconToSend,
          `🖼️ <b>এপের ছবি (আইকন):</b>\n🏷️ <b>নাম:</b> <b>${escapeTgHtml(buildResult.appName)}</b>`,
          'HTML'
        );
      }

      const caption = `🎉 <b>আপনার Android APK প্রস্তুত!</b>\n\n` +
        `📱 <b>এপের নাম:</b> <b>${escapeTgHtml(buildResult.appName)}</b>\n` +
        `🌐 <b>ওয়েবসাইট:</b> <code>${escapeTgHtml(displayUrl)}</code>\n` +
        `🏷️ <b>প্যাকেজ আইডি:</b> <code>${escapeTgHtml(buildResult.packageName)}</code>\n` +
        `📦 <b>ফাইলের আকার:</b> ${escapeTgHtml(buildResult.fileSizeFormatted)}\n` +
        `🔢 <b>ভার্সন:</b> 1.0.0 (Debug Keystore v1+v2+v3 Signed)\n\n` +
        `📥 <b>নিচের APK ফাইলটি ডাউনলোড করে আপনার ফোনে ইনস্টল করুন। সরাসরি ওপেন হবে!</b>`;

      const apkBuffer = fs.readFileSync(buildResult.filePath);
      const deliveryKeyboard = {
        inline_keyboard: [
          [
            { text: '✏️ নাম পরিবর্তন করুন', callback_data: 'btn_set_name' },
            { text: '🖼️ ছবি পরিবর্তন করুন', callback_data: 'btn_set_icon' },
          ],
          [
            { text: '🔄 আবার APK তৈরি করুন', callback_data: 'btn_build_now' },
          ],
        ],
      };

      await this.sendDocument(chatId, apkBuffer, buildResult.fileName, caption, deliveryKeyboard, 'HTML');

      if (statusMsgId) {
        await this.editMessage(
          chatId,
          statusMsgId,
          `✅ <b>অভিনন্দন!</b>\nআপনার <b>এপের ছবি</b>, <b>এপের নাম</b> এবং <b>APK ফাইল</b> উপরে চ্যাটে পাঠানো হয়েছে। এখনই ডাউনলোড করে ফোনে ইনস্টল করুন!`,
          undefined,
          'HTML'
        );
      }
    } catch (err: any) {
      this.addLog('error', `[${this.label}] URL বিল্ড ব্যর্থ: ${err.message}`);
      if (statusMsgId) {
        await this.editMessage(
          chatId,
          statusMsgId,
          `❌ <b>APK তৈরিতে ত্রুটি ঘটেছে!</b>\n\n⚠️ <b>কারণ:</b> ${escapeTgHtml(err.message || 'অজানা ত্রুটি')}\n\n💡 <b>পরামর্শ:</b> লিংকটি সঠিক ফরম্যাটে আছে কিনা যাচাই করুন।`,
          undefined,
          'HTML'
        );
      } else {
        await this.sendMessage(chatId, {
          parse_mode: 'HTML',
          text: `❌ <b>ত্রুটি:</b> ${escapeTgHtml(err.message || 'অজানা ত্রুটি')}`,
        });
      }
    }
  }

  private async handleDocumentUpload(chatId: number, fromUser: string, doc: any, docCaption?: string) {
    const fileName = doc.file_name || 'app';
    const lowerName = fileName.toLowerCase();
    const isHtml = lowerName.endsWith('.html') || lowerName.endsWith('.htm');
    const isZip = lowerName.endsWith('.zip');
    const session = this.getSession(chatId);

    if (!isHtml && !isZip) {
      this.addLog('warn', `[${this.label}] অনুপযুক্ত ফাইল আপলোড করেছেন ${fromUser}: ${fileName}`);
      await this.sendMessage(chatId, {
        text: `❌ **অসমর্থিত ফাইল ফরম্যাট!**\n\nআপনি পাঠিয়েছেন: \`${fileName}\`\nঅনুগ্রহ করে শুধুমাত্র **.html** অথবা **.zip** ফাইল আপলোড করুন, অথবা সরাসরি যেকোনো **ওয়েবসাইট লিংক** বা **ছবি** পাঠান।`,
      });
      return;
    }

    this.addLog('info', `[${this.label}] ${fromUser} ফাইল পাঠিয়েছেন: ${fileName} (${formatBytes(doc.file_size || 0)})`);

    const initialMsg = await this.sendMessage(chatId, {
      text: `⏳ **ফাইল ডাউনলোড করা হচ্ছে:** \`${fileName}\`...`,
    });
    const statusMsgId = initialMsg?.result?.message_id;

    try {
      const fileInfoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${doc.file_id}`);
      const fileInfoData = await fileInfoRes.json();

      if (!fileInfoData.ok || !fileInfoData.result?.file_path) {
        throw new Error('Telegram সার্ভার থেকে ফাইল ডাউনলোড করা সম্ভব হয়নি।');
      }

      const downloadUrl = `https://api.telegram.org/file/bot${this.token}/${fileInfoData.result.file_path}`;
      const fileDownloadRes = await fetch(downloadUrl);
      if (!fileDownloadRes.ok) {
        throw new Error('ফাইল ডাটা স্ট্রিম করতে সমস্যা হয়েছে।');
      }

      const fileBuffer = Buffer.from(await fileDownloadRes.arrayBuffer());

      if (docCaption && docCaption.length >= 2) {
        const cleanCap = docCaption.replace(/^(এপের\s*নাম|অ্যাপের\s*নাম|নাম)[\s।:—\-–]+/i, '').trim();
        session.customName = cleanCap || docCaption;
      }

      const pendingFile: PendingFile = {
        buffer: fileBuffer,
        fileName,
        isZip,
      };
      session.pendingFile = pendingFile;
      session.pendingUrl = undefined;

      await this.startFileBuild(chatId, fromUser, pendingFile, statusMsgId);
    } catch (err: any) {
      this.addLog('error', `[${this.label}] ফাইল গ্রহণ ব্যর্থ: ${err.message}`);
      if (statusMsgId) {
        await this.editMessage(chatId, statusMsgId, `❌ ফাইল ডাউনলোড ব্যর্থ: ${err.message}`);
      }
    }
  }

  public async startFileBuild(chatId: number, fromUser: string, file: PendingFile, existingStatusMsgId?: number) {
    const session = this.getSession(chatId);
    const baseName = path.parse(file.fileName).name;
    const appTitle = session.customName || (baseName.toLowerCase() === 'index' ? 'My Web App' : baseName);

    let statusMsgId = existingStatusMsgId;
    if (!statusMsgId) {
      const initialMsg = await this.sendMessage(chatId, {
        text: `⏳ **ফাইল:** \`${file.fileName}\`\n🏷️ **এপের নাম:** **${appTitle}**\n\n⚙️ APK তৈরির প্রক্রিয়া শুরু হচ্ছে...`,
      });
      statusMsgId = initialMsg?.result?.message_id;
    }

    try {
      const buildResult = await buildApkFromBuffer(file.buffer, {
        originalFileName: file.fileName,
        sourceType: file.isZip ? 'zip' : 'html',
        appName: appTitle,
        iconBuffer: session.customIconBuffer,
        onProgress: async (step, total, msg) => {
          if (statusMsgId) {
            const bar = '▓'.repeat(step) + '░'.repeat(total - step);
            const progressText = `⚙️ **APK রূপান্তর চলছে (${step}/${total})**\n[${bar}] ${Math.round((step / total) * 100)}%\n\n${msg}`;
            await this.editMessage(chatId, statusMsgId, progressText);
          }
        },
      });

      this.totalBuilds++;
      this.addLog('success', `[${this.label}] APK তৈরি সফল: ${buildResult.fileName} (${buildResult.fileSizeFormatted})`);

      firebaseService.recordConversion({
        id: buildResult.id,
        appName: buildResult.appName,
        fileName: buildResult.fileName,
        fileSize: buildResult.fileSize,
        userId: String(chatId),
        status: 'completed',
        createdAt: new Date().toISOString(),
      }).catch(() => {});

      firebaseService.trackUser({
        userId: String(chatId),
        chatId: String(chatId),
        username: fromUser.replace('@', ''),
        incrementBuild: true,
      }).catch(() => {});

      if (statusMsgId) {
        await this.editMessage(
          chatId,
          statusMsgId,
          `✅ **APK তৈরি সম্পন্ন হয়েছে!**\n\n📱 এপের ছবি ও APK ফাইল পাঠানো হচ্ছে...`
        );
      }

      const iconToSend = buildResult.iconPngBuffer || session.customIconBuffer;
      if (iconToSend) {
        await this.sendPhoto(
          chatId,
          iconToSend,
          `🖼️ **এপের ছবি (আইকন):**\n🏷️ **নাম:** **${buildResult.appName}**`
        );
      }

      const captionText = `🎉 **আপনার Android APK প্রস্তুত!**\n\n` +
        `📱 **এপের নাম:** **${buildResult.appName}**\n` +
        `🏷️ **প্যাকেজ আইডি:** \`${buildResult.packageName}\`\n` +
        `📦 **ফাইলের আকার:** ${buildResult.fileSizeFormatted}\n` +
        `🔢 **ভার্সন:** ${buildResult.versionName} (বিল্ড ${buildResult.versionCode})\n` +
        `🔐 **সাইন:** Debug Keystore v1+v2+v3 Verified\n\n` +
        `📥 **উপরের ফাইলটি ডাউনলোড করে আপনার ফোনে ইনস্টল করুন। সরাসরি ওপেন হবে!**`;

      const apkBuffer = fs.readFileSync(buildResult.filePath);
      await this.sendDocument(chatId, apkBuffer, buildResult.fileName, captionText);

      if (statusMsgId) {
        await this.editMessage(
          chatId,
          statusMsgId,
          `✅ **সম্পন্ন!**\nআপনার **এপের ছবি**, **এপের নাম** এবং **APK ফাইল** উপরে চ্যাটে পাঠানো হয়েছে।`
        );
      }
    } catch (err: any) {
      this.addLog('error', `[${this.label}] বিল্ড ব্যর্থ: ${err.message}`);
      if (statusMsgId) {
        await this.editMessage(
          chatId,
          statusMsgId,
          `❌ **APK তৈরি ব্যর্থ হয়েছে!**\n\n⚠️ **কারণ:** ${err.message}`
        );
      } else {
        await this.sendMessage(chatId, { text: `❌ ত্রুটি: ${err.message}` });
      }
    }
  }

  private async sendWelcomeMessage(chatId: number, userName: string) {
    const welcomeText = `👋 **স্বাগতম ${userName}!**\n\n` +
      `আমি **APK Converter Bot** (${this.label})। যেকোনো ওয়েবসাইট লিংক অথবা ফাইল থেকে সরাসরি ইনস্টলযোগ্য **Android APK** তৈরি করে দিই!\n\n` +
      `🚀 **কীভাবে ব্যবহার করবেন?**\n\n` +
      `🌐 **১. যেকোনো ওয়েবসাইট লিংক পাঠান:**\n` +
      `যেমন: \`https://facebook.com\` বা \`www.google.com\`\n` +
      `*(লিংক দিলে বট সাথে সাথে এপের নাম ও ছবি সেট করার অপশন দেবে)*\n\n` +
      `🏷️ **২. এপের নাম সেট করতে:**\n` +
      `সরাসরি চ্যাটে নাম লিখে পাঠান (যেমন: \`SK SAKIB GAMING\`)\n\n` +
      `📸 **৩. এপের ছবি সেট করতে:**\n` +
      `ফোনের গ্যালারি থেকে যেকোনো ছবি সরাসরি এই চ্যাটে পাঠিয়ে দিন!\n\n` +
      `📁 **৪. ফাইল আপলোড:**\n` +
      `• যেকোনো একক **.html** ফাইল\n` +
      `• অথবা সম্পূর্ণ প্রজেক্টের **.zip** ফাইল\n\n` +
      `⚡ **APK প্রস্তুত হলে বট স্বয়ংক্রিয়ভাবে পাঠাবে:**\n` +
      `✔️ এপের ছবি (Icon Photo)\n` +
      `✔️ এপের নাম (App Name)\n` +
      `✔️ সরাসরি ইনস্টলযোগ্য APK ফাইল (কোনো "App not installed" হবে না!)`;

    const inlineKeyboard: any[][] = [
      [
        { text: '✏️ এপের নাম দিন', callback_data: 'btn_set_name' },
        { text: '🖼️ এপের ছবি দিন', callback_data: 'btn_set_icon' },
      ],
      [
        { text: '📖 নিয়মাবলী (/help)', callback_data: 'cmd_help' },
        { text: '📊 অবস্থা (/status)', callback_data: 'cmd_status' },
      ],
    ];

    await this.sendMessage(chatId, {
      text: welcomeText,
      reply_markup: { inline_keyboard: inlineKeyboard },
    });
  }

  private async sendHelpMessage(chatId: number) {
    const helpText = `ℹ️ **APK রূপান্তর ব্যবহারের সহজ নিয়মাবলী (${this.label}):**\n\n` +
      `🌐 **১. সাইট লিংক দিলে:**\n` +
      `যেকোনো ওয়েবসাইটের লিংক চ্যাটে দিলেই বট আপনাকে **এপের নাম** এবং **এপের ছবি** সেট করার অপশন মেসেজে পাঠিয়ে দেবে।\n\n` +
      `🏷️ **২. এপের নাম সেট করা:**\n` +
      `চ্যাটে সরাসরি যেকোনো নাম লিখলেই সেটি আপনার অ্যাপের নাম হিসেবে সেট হয়ে যাবে (যেমন: \`SK SAKIB GAMING\`)।\n\n` +
      `📸 **৩. এপের ছবি (লোগো) সেট করা:**\n` +
      `ফোনের গ্যালারি থেকে যেকোনো ছবি সেন্ড করলেই সেটি অ্যাপের লোগো হিসেবে সেট হবে।\n\n` +
      `📦 **৪. ফাইনাল আউটপুট:**\n` +
      `APK তৈরি সম্পন্ন হলে বট আপনাকে এপের ছবি, এপের নাম এবং সরাসরি ইনস্টলযোগ্য APK ফাইল পাঠিয়ে দেবে।\n\n` +
      `📱 **ফোনে ইনস্টলেশন:**\n` +
      `অ্যাপটিতে সম্পূর্ণ ইউনিক প্যাকেজ আইডি এবং আনকম্প্রেসড রিসোর্স রয়েছে, তাই ফোনে কোনো ত্রুটি ছাড়াই সরাসরি ওপেন হবে!`;

    await this.sendMessage(chatId, { text: helpText });
  }

  private async sendStatusMessage(chatId: number) {
    const session = this.getSession(chatId);
    const statusText = `📊 **বট সিস্টেম স্ট্যাটাস** (${this.label})\n\n` +
      `🟢 **অবস্থা:** সচল ও প্রস্তুত (Active)\n` +
      `🤖 **বটের নাম:** ${this.botInfo?.first_name || 'APK'} (@${this.botInfo?.username || 'bot'})\n` +
      `📦 **মোট APK বিল্ড:** ${this.totalBuilds} টি\n` +
      `🏷️ **আপনার সেভ করা এপের নাম:** ${session.customName || 'এখনও দেননি'}\n` +
      `🖼️ **আপনার সেভ করা ছবি:** ${session.customIconBuffer ? '✅ সেভ আছে' : '❌ দেননি'}\n` +
      `🕒 **আপটাইম:** ${Math.floor(process.uptime() / 60)} মিনিট\n` +
      `⚙️ **ইঞ্জিন:** AAPT + Dalvik Runtime WebView v2.0 (Dual-Bot Engine)`;

    await this.sendMessage(chatId, { text: statusText });
  }

  public async sendMessage(chatId: number, options: { text: string; parse_mode?: string; reply_markup?: any }) {
    if (!this.token) return null;
    try {
      const payload: any = {
        chat_id: chatId,
        text: options.text,
        parse_mode: options.parse_mode ?? 'Markdown',
      };
      if (options.reply_markup) payload.reply_markup = options.reply_markup;

      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data && !data.ok) {
        // Retry without parse_mode if Markdown/HTML entity parsing fails
        const plainText = options.text.replace(/<[^>]+>/g, '');
        const retryRes = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: plainText.slice(0, 4000),
            reply_markup: options.reply_markup,
          }),
        });
        return await retryRes.json();
      }
      return data;
    } catch {
      return null;
    }
  }

  public async editMessage(
    chatId: number,
    messageId: number,
    text: string,
    replyMarkup?: any,
    parseMode: string = 'Markdown'
  ) {
    if (!this.token) return null;
    try {
      const payload: any = {
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: parseMode,
      };
      if (replyMarkup) payload.reply_markup = replyMarkup;

      const res = await fetch(`https://api.telegram.org/bot${this.token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data && !data.ok && !String(data.description || '').includes('message is not modified')) {
        const retryPayload: any = {
          chat_id: chatId,
          message_id: messageId,
          text: text.replace(/<[^>]+>/g, '').slice(0, 4000),
        };
        if (replyMarkup) retryPayload.reply_markup = replyMarkup;
        const retryRes = await fetch(`https://api.telegram.org/bot${this.token}/editMessageText`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(retryPayload),
        });
        return await retryRes.json();
      }
      return data;
    } catch {
      return null;
    }
  }

  public async sendPhoto(
    chatId: number,
    photoBuffer: Buffer,
    caption?: string,
    parseMode: string = 'Markdown'
  ) {
    if (!this.token) return null;
    try {
      const formData = new FormData();
      formData.append('chat_id', chatId.toString());
      if (caption) {
        formData.append('caption', caption.slice(0, 1000));
        formData.append('parse_mode', parseMode);
      }

      const blob = new Blob([photoBuffer as unknown as BlobPart], { type: 'image/png' });
      formData.append('photo', blob, 'icon.png');

      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendPhoto`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (data && !data.ok && caption) {
        const retryForm = new FormData();
        retryForm.append('chat_id', chatId.toString());
        retryForm.append('caption', caption.replace(/<[^>]+>/g, '').slice(0, 950));
        retryForm.append('photo', new Blob([photoBuffer as unknown as BlobPart], { type: 'image/png' }), 'icon.png');
        const retryRes = await fetch(`https://api.telegram.org/bot${this.token}/sendPhoto`, {
          method: 'POST',
          body: retryForm,
        });
        return await retryRes.json();
      }
      return data;
    } catch (err: any) {
      this.addLog('error', `[${this.label}] sendPhoto এপিআই কল ব্যর্থ: ${err.message}`);
      return null;
    }
  }

  public async sendDocument(
    chatId: number,
    fileBuffer: Buffer,
    fileName: string,
    caption?: string,
    replyMarkup?: any,
    parseMode?: string
  ) {
    if (!this.token) return null;
    const lower = fileName.toLowerCase();
    const isZip = lower.endsWith('.zip');
    const isXml = lower.endsWith('.xml');
    const isTxt = lower.endsWith('.txt');
    const isHtml = lower.endsWith('.html') || lower.endsWith('.htm');
    const mime = isZip
      ? 'application/zip'
      : isXml
      ? 'text/xml'
      : isTxt
      ? 'text/plain'
      : isHtml
      ? 'text/html'
      : 'application/vnd.android.package-archive';
    try {
      const buildForm = (useParseMode: boolean, cap?: string) => {
        const fd = new FormData();
        fd.append('chat_id', chatId.toString());
        if (cap) {
          fd.append('caption', cap);
          if (useParseMode) {
            fd.append('parse_mode', parseMode || 'Markdown');
          }
        }
        if (replyMarkup) {
          fd.append('reply_markup', JSON.stringify(replyMarkup));
        }
        fd.append('document', new Blob([fileBuffer as unknown as BlobPart], { type: mime }), fileName);
        return fd;
      };

      const safeCap = caption && caption.length > 1000 ? `${caption.slice(0, 980)}...` : caption;
      const shouldParse = Boolean(parseMode) || (!isZip && !isXml && !isTxt);
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendDocument`, {
        method: 'POST',
        body: buildForm(shouldParse, safeCap),
      });
      const data = await res.json();

      if (data && !data.ok) {
        this.addLog('warn', `[${this.label}] sendDocument retry plain text: ${data.description || 'Telegram error'}`);
        const plainCap = (caption || '').replace(/<[^>]+>/g, '').slice(0, 950);
        const retryRes = await fetch(`https://api.telegram.org/bot${this.token}/sendDocument`, {
          method: 'POST',
          body: buildForm(false, plainCap || undefined),
        });
        return await retryRes.json();
      }

      return data;
    } catch (err: any) {
      this.addLog('error', `[${this.label}] sendDocument এপিআই কল ব্যর্থ: ${err.message}`);
      return null;
    }
  }

  private addLog(type: 'info' | 'success' | 'warn' | 'error', message: string, user?: string) {
    this.logEmitter(type, message, user);
  }
}

/**
 * Multi Bot Manager (Penta-Bot Engine)
 * Controls Bot 1 (Primary APK), Bot 2 (Secondary APK), Bot 3 (Website Upload & Link Maker),
 * Bot 4 (APK File to Code Downloader), and Bot 5 (SAKIB AI PRO) concurrently.
 */
class DualBotManager {
  public readonly bot1: TelegramBotInstance;
  public readonly bot2: TelegramBotInstance;
  public readonly bot3: TelegramBotInstance;
  public readonly bot4: TelegramBotInstance;
  public readonly bot5: TelegramBotInstance;
  public readonly bot6: TelegramBotInstance;
  private logs: BotLogEntry[] = [];

  constructor() {
    dotenv.config({ override: true });
    this.addLog('info', '🤖 মাল্টি টেলিগ্রাম বট সার্ভিস (Hexa-Bot Engine: বট ১, ২, ৩, ৪, ৫ ও বট ৬ AI MEDIA BOT) চালু করা হয়েছে।');

    const token1 = (process.env.BOT_TOKEN_1 || process.env.BOT_TOKEN || '').trim();
    let token2 = (process.env.BOT_TOKEN_2 || '').trim();
    let token3 = (process.env.BOT_TOKEN_3 || '').trim();
    let token4 = (process.env.BOT_TOKEN_4 || '').trim();
    let token5 = (process.env.BOT_TOKEN_5 || '').trim();
    let token6 = (process.env.BOT_TOKEN_6 || '').trim();

    if (token1 && token2 && token1 === token2) {
      this.addLog(
        'warn',
        '⚠️ [মাল্টি-বট সুরক্ষা] বট ১ এবং বট ২-এ একই টোকেন থাকায় বট ২ বিরত রাখা হয়েছে। আলাদা টোকেন ব্যবহার করুন।'
      );
      token2 = '';
    }

    if (token3 && (token3 === token1 || (token2 && token3 === token2))) {
      this.addLog(
        'warn',
        '⚠️ [মাল্টি-বট সুরক্ষা] বট ৩-এ আগের বটের একই টোকেন থাকায় বট ৩ বিরত রাখা হয়েছে। আলাদা টোকেন ব্যবহার করুন।'
      );
      token3 = '';
    }

    if (token4 && (token4 === token1 || (token2 && token4 === token2) || (token3 && token4 === token3))) {
      this.addLog(
        'warn',
        '⚠️ [মাল্টি-বট সুরক্ষা] বট ৪-এ আগের বটের একই টোকেন থাকায় বট ৪ বিরত রাখা হয়েছে। আলাদা টোকেন ব্যবহার করুন।'
      );
      token4 = '';
    }

    if (
      token5 &&
      (token5 === token1 ||
        (token2 && token5 === token2) ||
        (token3 && token5 === token3) ||
        (token4 && token5 === token4))
    ) {
      this.addLog(
        'warn',
        '⚠️ [মাল্টি-বট সুরক্ষা] বট ৫-এ আগের বটের একই টোকেন থাকায় বট ৫ বিরত রাখা হয়েছে। আলাদা টোকেন ব্যবহার করুন।'
      );
      token5 = '';
    }

    if (
      token6 &&
      (token6 === token1 ||
        (token2 && token6 === token2) ||
        (token3 && token6 === token3) ||
        (token4 && token6 === token4) ||
        (token5 && token6 === token5))
    ) {
      this.addLog(
        'warn',
        '⚠️ [মাল্টি-বট সুরক্ষা] বট ৬-এ আগের বটের একই টোকেন থাকায় বট ৬ বিরত রাখা হয়েছে। আলাদা টোকেন ব্যবহার করুন।'
      );
      token6 = '';
    }

    this.bot1 = new TelegramBotInstance('bot1', 'বট ১ (Primary APK)', token1, (t, m, u) => this.addLog(t, m, u));
    this.bot2 = new TelegramBotInstance('bot2', 'বট ২ (Secondary APK)', token2, (t, m, u) => this.addLog(t, m, u));
    this.bot3 = new TelegramBotInstance('bot3', 'বট ৩ (Website Upload & Link Maker)', token3, (t, m, u) => this.addLog(t, m, u));
    this.bot4 = new TelegramBotInstance('bot4', 'বট ৪ (APK File to Code Downloader)', token4, (t, m, u) => this.addLog(t, m, u));
    this.bot5 = new TelegramBotInstance('bot5', 'বট ৫ (🤖 SAKIB AI PRO)', token5, (t, m, u) => this.addLog(t, m, u));
    this.bot6 = new TelegramBotInstance('bot6', 'বট ৬ (🤖 AI MEDIA BOT)', token6, (t, m, u) => this.addLog(t, m, u));
  }

  public getBot(botId: BotId = 'bot1'): TelegramBotInstance {
    if (botId === 'bot2') return this.bot2;
    if (botId === 'bot3') return this.bot3;
    if (botId === 'bot4') return this.bot4;
    if (botId === 'bot5') return this.bot5;
    if (botId === 'bot6') return this.bot6;
    return this.bot1;
  }

  public getStatus(botId?: BotId) {
    const s1 = this.bot1.getStatus();
    const s2 = this.bot2.getStatus();
    const s3 = this.bot3.getStatus();
    const s4 = this.bot4.getStatus();
    const s5 = this.bot5.getStatus();
    const s6 = this.bot6.getStatus();

    if (botId === 'bot2') {
      return {
        ...s2,
        totalCompletedApks: buildsMap.size,
        uptimeSeconds: process.uptime(),
        recentLogs: this.logs.slice(-50).reverse(),
      };
    }

    if (botId === 'bot3') {
      return {
        ...s3,
        totalCompletedApks: buildsMap.size,
        uptimeSeconds: process.uptime(),
        recentLogs: this.logs.slice(-50).reverse(),
      };
    }

    if (botId === 'bot4') {
      return {
        ...s4,
        totalCompletedApks: buildsMap.size,
        uptimeSeconds: process.uptime(),
        recentLogs: this.logs.slice(-50).reverse(),
      };
    }

    if (botId === 'bot5') {
      return {
        ...s5,
        totalCompletedApks: buildsMap.size,
        uptimeSeconds: process.uptime(),
        recentLogs: this.logs.slice(-50).reverse(),
      };
    }

    if (botId === 'bot6') {
      return {
        ...s6,
        totalCompletedApks: buildsMap.size,
        uptimeSeconds: process.uptime(),
        recentLogs: this.logs.slice(-50).reverse(),
      };
    }

    const isAnyOnline = s1.isOnline || s2.isOnline || s3.isOnline || s4.isOnline || s5.isOnline || s6.isOnline;
    const isAnyPolling = s1.isPolling || s2.isPolling || s3.isPolling || s4.isPolling || s5.isPolling || s6.isPolling;
    const activeCount =
      (s1.isOnline ? 1 : 0) +
      (s2.isOnline ? 1 : 0) +
      (s3.isOnline ? 1 : 0) +
      (s4.isOnline ? 1 : 0) +
      (s5.isOnline ? 1 : 0) +
      (s6.isOnline ? 1 : 0);

    return {
      configured: s1.configured || s2.configured || s3.configured || s4.configured || s5.configured || s6.configured,
      isOnline: isAnyOnline,
      isPolling: isAnyPolling,
      mode: s1.mode,
      webhookUrl: s1.webhookUrl,
      isRestarting: s1.isRestarting || s2.isRestarting || s3.isRestarting || s4.isRestarting || s5.isRestarting || s6.isRestarting,
      consecutiveErrors:
        s1.consecutiveErrors +
        s2.consecutiveErrors +
        s3.consecutiveErrors +
        s4.consecutiveErrors +
        s5.consecutiveErrors +
        s6.consecutiveErrors,
      botInfo: s1.botInfo || s2.botInfo || s3.botInfo || s4.botInfo || s5.botInfo || s6.botInfo,
      totalBuilds: s1.totalBuilds + s2.totalBuilds + s3.totalBuilds + s4.totalBuilds + s5.totalBuilds + s6.totalBuilds,
      totalCompletedApks: buildsMap.size,
      uptimeSeconds: process.uptime(),
      recentLogs: this.logs.slice(-50).reverse(),
      dualMode: true,
      triMode: true,
      quadMode: true,
      pentaMode: true,
      hexaMode: true,
      activeBotsCount: activeCount,
      bot1: s1,
      bot2: s2,
      bot3: s3,
      bot4: s4,
      bot5: s5,
      bot6: s6,
    };
  }

  public getTokenMasked(botId: BotId = 'bot1'): string {
    return this.getBot(botId).getTokenMasked();
  }

  public async setToken(
    newToken: string,
    botId: BotId = 'bot1',
    apiBaseUrl?: string
  ): Promise<{ success: boolean; message: string; botInfo?: BotInfo | null }> {
    const trimmed = (newToken || '').trim();
    const others: Array<{ id: BotId; bot: TelegramBotInstance }> = [
      { id: 'bot1' as BotId, bot: this.bot1 },
      { id: 'bot2' as BotId, bot: this.bot2 },
      { id: 'bot3' as BotId, bot: this.bot3 },
      { id: 'bot4' as BotId, bot: this.bot4 },
      { id: 'bot5' as BotId, bot: this.bot5 },
      { id: 'bot6' as BotId, bot: this.bot6 },
    ].filter((entry) => entry.id !== botId);

    const duplicate = others.find((o) => trimmed && o.bot.getToken() === trimmed);
    if (duplicate) {
      this.addLog('warn', `[মাল্টি-বট সুরক্ষা] একই টোকেন ${duplicate.bot.label}-এ ইতিমধ্যে ব্যবহৃত হচ্ছে।`);
      return {
        success: false,
        message: `এই টোকেনটি ইতিমধ্যে ${duplicate.bot.label}-এ সক্রিয় আছে! প্রতিটি বটের জন্য @BotFather থেকে আলাদা বটের টোকেন দিন।`,
      };
    }

    const targetBot = this.getBot(botId);
    const result = await targetBot.setToken(trimmed, apiBaseUrl);

    if (result.success) {
      const envKey =
        botId === 'bot6'
          ? 'BOT_TOKEN_6'
          : botId === 'bot5'
          ? 'BOT_TOKEN_5'
          : botId === 'bot4'
          ? 'BOT_TOKEN_4'
          : botId === 'bot3'
          ? 'BOT_TOKEN_3'
          : botId === 'bot2'
          ? 'BOT_TOKEN_2'
          : 'BOT_TOKEN';
      process.env[envKey] = trimmed;
      if (botId === 'bot1') {
        process.env.BOT_TOKEN_1 = trimmed;
      }

      // Persist to .env
      try {
        const envPath = path.resolve(process.cwd(), '.env');
        let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
        if (envContent.includes(`${envKey}=`)) {
          envContent = envContent.replace(new RegExp(`${envKey}=.*`, 'g'), `${envKey}="${trimmed}"`);
        } else {
          envContent += `\n${envKey}="${trimmed}"`;
        }
        fs.writeFileSync(envPath, envContent, 'utf8');
      } catch {}
    }

    return result;
  }

  public async disconnectBot(botId: BotId = 'bot1'): Promise<{ success: boolean; message: string }> {
    const res = await this.getBot(botId).disconnect();
    const envKeys =
      botId === 'bot1'
        ? ['BOT_TOKEN', 'BOT_TOKEN_1']
        : [
            botId === 'bot6'
              ? 'BOT_TOKEN_6'
              : botId === 'bot5'
              ? 'BOT_TOKEN_5'
              : botId === 'bot4'
              ? 'BOT_TOKEN_4'
              : botId === 'bot3'
              ? 'BOT_TOKEN_3'
              : 'BOT_TOKEN_2',
          ];

    for (const key of envKeys) {
      delete process.env[key];
    }

    try {
      const envPath = path.resolve(process.cwd(), '.env');
      if (fs.existsSync(envPath)) {
        let envContent = fs.readFileSync(envPath, 'utf8');
        for (const key of envKeys) {
          envContent = envContent.replace(new RegExp(`^${key}=.*(?:\\r?\\n)?`, 'gm'), '');
        }
        fs.writeFileSync(envPath, envContent, 'utf8');
      }
    } catch {}

    return res;
  }

  public async updateTelegramBotName(
    botId: BotId,
    newName: string,
    apiBaseUrl?: string
  ): Promise<{ success: boolean; message: string; botInfo?: BotInfo | null }> {
    return await this.getBot(botId).updateTelegramBotName(newName, apiBaseUrl);
  }

  public async syncDefaultCommands(botId: BotId, apiBaseUrl?: string): Promise<void> {
    await this.getBot(botId).syncDefaultCommands(apiBaseUrl);
  }

  public startPolling(botId?: BotId) {
    if (botId) {
      this.getBot(botId).startPolling();
    } else {
      this.bot1.startPolling();
      if (this.bot2.getStatus().configured) this.bot2.startPolling();
      if (this.bot3.getStatus().configured) this.bot3.startPolling();
      if (this.bot4.getStatus().configured) this.bot4.startPolling();
      if (this.bot5.getStatus().configured) this.bot5.startPolling();
      if (this.bot6.getStatus().configured) this.bot6.startPolling();
    }
  }

  public stopPolling(botId?: BotId) {
    if (botId) {
      this.getBot(botId).stopPolling();
    } else {
      this.bot1.stopPolling();
      this.bot2.stopPolling();
      this.bot3.stopPolling();
      this.bot4.stopPolling();
      this.bot5.stopPolling();
      this.bot6.stopPolling();
    }
  }

  public async startBot(target: BotTarget = 'both'): Promise<{ success: boolean; message: string }> {
    if (
      target === 'bot1' ||
      target === 'bot2' ||
      target === 'bot3' ||
      target === 'bot4' ||
      target === 'bot5' ||
      target === 'bot6'
    ) {
      return await this.getBot(target).startBot();
    }

    const bots = [this.bot1, this.bot2, this.bot3, this.bot4, this.bot5, this.bot6].filter((b) => b.getStatus().configured);
    if (bots.length === 0) {
      return {
        success: false,
        message: 'কোনো বটের টোকেন সেট করা নেই। অনুগ্রহ করে প্রথমে @BotFather টোকেন সংযুক্ত করুন।',
      };
    }

    const results = await Promise.all(bots.map((b) => b.startBot()));
    return {
      success: results.some((r) => r.success),
      message: results.map((r) => r.message).filter(Boolean).join(' | '),
    };
  }

  public async stopBot(target: BotTarget = 'both'): Promise<{ success: boolean; message: string }> {
    if (
      target === 'bot1' ||
      target === 'bot2' ||
      target === 'bot3' ||
      target === 'bot4' ||
      target === 'bot5' ||
      target === 'bot6'
    ) {
      return await this.getBot(target).stopBot();
    }

    await this.bot1.stopBot();
    await this.bot2.stopBot();
    await this.bot3.stopBot();
    await this.bot4.stopBot();
    await this.bot5.stopBot();
    await this.bot6.stopBot();
    return { success: true, message: 'সব টেলিগ্রাম বট বন্ধ করা হয়েছে।' };
  }

  public async restartBot(target: BotTarget = 'both'): Promise<{ success: boolean; message: string }> {
    if (
      target === 'bot1' ||
      target === 'bot2' ||
      target === 'bot3' ||
      target === 'bot4' ||
      target === 'bot5' ||
      target === 'bot6'
    ) {
      return await this.getBot(target).restartBot();
    }

    const bots = [this.bot1, this.bot2, this.bot3, this.bot4, this.bot5, this.bot6].filter((b) => b.getStatus().configured);
    if (bots.length === 0) {
      return {
        success: false,
        message: 'কোনো বটের টোকেন সেট করা নেই। অনুগ্রহ করে প্রথমে @BotFather টোকেন সংযুক্ত করুন।',
      };
    }

    const results = await Promise.all(bots.map((b) => b.restartBot()));
    return {
      success: results.some((r) => r.success),
      message: results.map((r) => r.message).filter(Boolean).join(' | ') || 'সব সক্রিয় বট রিস্টার্ট সম্পন্ন হয়েছে!',
    };
  }

  public async setMode(
    mode: 'polling' | 'webhook',
    webhookUrl?: string,
    botId: BotTarget = 'both'
  ): Promise<{ success: boolean; message: string }> {
    if (
      botId === 'bot1' ||
      botId === 'bot2' ||
      botId === 'bot3' ||
      botId === 'bot4' ||
      botId === 'bot5' ||
      botId === 'bot6'
    ) {
      return await this.getBot(botId).setMode(mode, webhookUrl);
    }

    const bots = [this.bot1, this.bot2, this.bot3, this.bot4, this.bot5, this.bot6].filter((b) => b.getStatus().configured);
    if (bots.length === 0) {
      return {
        success: false,
        message: 'কোনো বটের টোকেন সেট করা নেই। অনুগ্রহ করে প্রথমে @BotFather টোকেন সংযুক্ত করুন।',
      };
    }

    const results = await Promise.all(bots.map((b) => b.setMode(mode, webhookUrl)));
    const failures = results.filter((r) => !r.success);
    return {
      success: failures.length === 0,
      message:
        failures.length > 0
          ? failures.map((f) => f.message).filter(Boolean).join(' | ')
          : `সব সক্রিয় বটের মোড পরিবর্তন করা হয়েছে: ${mode}`,
    };
  }

  public async handleUpdate(update: any, botId: BotId = 'bot1') {
    await this.getBot(botId).handleUpdate(update);
  }

  public addLog(type: 'info' | 'success' | 'warn' | 'error', message: string, user?: string) {
    const entry: BotLogEntry = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toLocaleTimeString('bn-BD', { hour12: true }),
      type,
      user,
      message,
    };
    this.logs.push(entry);
    if (this.logs.length > 300) {
      this.logs.shift();
    }
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const botService = new DualBotManager();
