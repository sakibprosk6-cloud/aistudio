import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';
import JSZip from 'jszip';
import { botService, type BotId } from './botService.ts';

export type BotServerAction =
  | 'connect'
  | 'test'
  | 'restart'
  | 'stop'
  | 'update_config'
  | 'disconnect'
  | 'set_bot_name';

export interface EncryptedSecret {
  iv: string;
  tag: string;
  data: string;
}

export interface SafeBotServerConfig {
  // Target Bot Slot on Platform
  targetBotSlot: BotId;

  // 1. Bot Information
  botName: string;
  botUsername: string;
  telegramBotId: string;
  hasBotToken: boolean;

  // 2. Server Configuration
  serverName: string;
  serverProvider: string;
  serverIpAddress: string;
  serverHostname: string;
  serverPort: string;
  serverLocation: string;
  operatingSystem: string;
  serverStatus: 'Online' | 'Offline';

  // 3. Server Connection
  serverType: 'VPS' | 'Dedicated' | 'Cloud' | 'Shared';
  sshHost: string;
  sshPort: string;
  sshUsername: string;
  hasSshSecret: boolean;
  connectionStatus: 'Connected' | 'Disconnected';

  // 4. API Configuration
  telegramApiUrl: string;
  webhookUrl: string;
  webhookPort: string;
  apiStatus: 'Active' | 'Standby' | 'Error' | 'Disconnected';
  sslCertificate: 'Enabled' | 'Disabled';

  // 5. File Storage Settings
  storageServer: string;
  storagePath: string;
  maxFileSize: string;
  allowedFileTypes: string;
  downloadPermission: string;
  fileBackup: 'Enabled' | 'Disabled';

  // 6. Database Settings
  databaseType: string;
  databaseHost: string;
  databaseName: string;
  databaseUsername: string;
  hasDbPassword: boolean;

  // Runtime Metadata
  lastTestedAt?: string;
  lastTestSummary?: string;
  updatedAt: string;
  liveBotStatus?: {
    configured: boolean;
    isOnline: boolean;
    isPolling: boolean;
    mode: 'polling' | 'webhook';
    username?: string;
    firstName?: string;
    botId?: number;
  };
}

interface StoredBotServerVault {
  config: Omit<SafeBotServerConfig, 'hasBotToken' | 'hasSshSecret' | 'hasDbPassword' | 'liveBotStatus'>;
  secrets: {
    botToken?: EncryptedSecret | null;
    slotTokens?: Partial<Record<BotId, EncryptedSecret | null>>;
    sshSecret?: EncryptedSecret | null;
    dbPassword?: EncryptedSecret | null;
  };
}

export interface BotServerInputPayload {
  targetBotSlot?: BotId;
  botName?: string;
  botUsername?: string;
  telegramBotToken?: string;
  telegramBotId?: string;

  serverName?: string;
  serverProvider?: string;
  serverIpAddress?: string;
  serverHostname?: string;
  serverPort?: string;
  serverLocation?: string;
  operatingSystem?: string;
  serverStatus?: 'Online' | 'Offline';

  serverType?: 'VPS' | 'Dedicated' | 'Cloud' | 'Shared';
  sshHost?: string;
  sshPort?: string;
  sshUsername?: string;
  sshSecret?: string;
  connectionStatus?: 'Connected' | 'Disconnected';

  telegramApiUrl?: string;
  webhookUrl?: string;
  webhookPort?: string;
  apiStatus?: 'Active' | 'Standby' | 'Error' | 'Disconnected';
  sslCertificate?: 'Enabled' | 'Disabled';

  storageServer?: string;
  storagePath?: string;
  maxFileSize?: string;
  allowedFileTypes?: string;
  downloadPermission?: string;
  fileBackup?: 'Enabled' | 'Disabled';

  databaseType?: string;
  databaseHost?: string;
  databaseName?: string;
  databaseUsername?: string;
  dbPassword?: string;
}

const VAULT_DIR = path.resolve(process.cwd(), 'workspace');
const VAULT_FILE = path.join(VAULT_DIR, 'bot_server_vault.json');
const VAULT_KEY_FILE = path.join(VAULT_DIR, '.vault_key');

function sanitizeText(val: unknown, maxLen = 200, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function normalizeBotSlot(val: unknown): BotId {
  if (val === 'bot2' || val === 'bot3' || val === 'bot4' || val === 'bot5' || val === 'bot6') return val;
  return 'bot1';
}

function normalizeTelegramApiUrl(raw?: string): string {
  const cleaned = (raw || 'https://api.telegram.org').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(cleaned)) {
    return 'https://api.telegram.org';
  }
  return cleaned;
}

function isBlockedInternalIp(host: string): boolean {
  const h = host.toLowerCase().trim();
  return (
    h === '169.254.169.254' ||
    h === 'metadata.google.internal' ||
    h.startsWith('169.254.')
  );
}

function testTcpPort(host: string, port: number, timeoutMs = 2500): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  return new Promise((resolve) => {
    const cleanHost = host.trim();
    if (!cleanHost || isBlockedInternalIp(cleanHost) || !Number.isFinite(port) || port <= 0 || port > 65535) {
      resolve({ ok: false, latencyMs: 0, error: 'অবৈধ বা অনিরাপদ হোস্ট/পোর্ট' });
      return;
    }

    const start = Date.now();
    const socket = net.createConnection({ host: cleanHost, port });
    let settled = false;

    const done = (ok: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve({ ok, latencyMs: Date.now() - start, error });
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false, 'Connection timed out'));
    socket.on('error', (err: any) => done(false, err?.code || err?.message || 'Connection refused'));
  });
}

function getDefaultVault(): StoredBotServerVault {
  return {
    config: {
      targetBotSlot: 'bot1',
      botName: 'APK Converter Bot',
      botUsername: '',
      telegramBotId: '',

      serverName: 'SAKIB Bot Cloud Server',
      serverProvider: 'Cloud VPS',
      serverIpAddress: '',
      serverHostname: '',
      serverPort: '3000',
      serverLocation: 'Singapore',
      operatingSystem: 'Ubuntu 24.04 LTS',
      serverStatus: 'Offline',

      serverType: 'VPS',
      sshHost: '',
      sshPort: '22',
      sshUsername: 'root',
      connectionStatus: 'Disconnected',

      telegramApiUrl: 'https://api.telegram.org',
      webhookUrl: '',
      webhookPort: '443',
      apiStatus: 'Standby',
      sslCertificate: 'Enabled',

      storageServer: 'Local Server Disk',
      storagePath: './workspace/bot_storage',
      maxFileSize: '50 MB',
      allowedFileTypes: '.html,.zip,.apk,.png,.jpg,.pdf,.js,.css',
      downloadPermission: 'All Users',
      fileBackup: 'Enabled',

      databaseType: 'Firebase Firestore',
      databaseHost: 'firestore.googleapis.com',
      databaseName: 'sakib_bot_db',
      databaseUsername: '',

      updatedAt: new Date().toISOString(),
    },
    secrets: {
      botToken: null,
      slotTokens: {},
      sshSecret: null,
      dbPassword: null,
    },
  };
}

class BotServerService {
  private masterKey: Buffer;
  private vault: StoredBotServerVault;

  constructor() {
    this.masterKey = this.loadOrCreateMasterKey();
    this.vault = this.loadVault();
    this.ensureStorageFolder();
  }

  private ensureDir() {
    if (!fs.existsSync(VAULT_DIR)) {
      fs.mkdirSync(VAULT_DIR, { recursive: true });
    }
  }

  private ensureStorageFolder() {
    try {
      const storageTarget = this.vault.config.storagePath || './workspace/bot_storage';
      const resolved = path.resolve(process.cwd(), storageTarget);
      if (resolved.startsWith(process.cwd()) && !fs.existsSync(resolved)) {
        fs.mkdirSync(resolved, { recursive: true });
      }
    } catch {}
  }

  private loadOrCreateMasterKey(): Buffer {
    const envSecret = (process.env.VAULT_MASTER_KEY || process.env.ADMIN_JWT_SECRET || '').trim();
    if (envSecret) {
      return crypto.createHash('sha256').update(envSecret).digest();
    }
    try {
      this.ensureDir();
      if (fs.existsSync(VAULT_KEY_FILE)) {
        const hex = fs.readFileSync(VAULT_KEY_FILE, 'utf8').trim();
        if (hex.length === 64) {
          return Buffer.from(hex, 'hex');
        }
      }
      const key = crypto.randomBytes(32);
      fs.writeFileSync(VAULT_KEY_FILE, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
      return key;
    } catch {
      return crypto.createHash('sha256').update(process.cwd() + '_sakib_vault_fallback').digest();
    }
  }

  private encryptSecret(plainText: string): EncryptedSecret | null {
    const clean = plainText.trim();
    if (!clean) return null;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, iv);
    const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: encrypted.toString('hex'),
    };
  }

  private decryptSecret(secret?: EncryptedSecret | null): string {
    if (!secret || !secret.iv || !secret.tag || !secret.data) return '';
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        this.masterKey,
        Buffer.from(secret.iv, 'hex')
      );
      decipher.setAuthTag(Buffer.from(secret.tag, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(secret.data, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      return '';
    }
  }

  private loadVault(): StoredBotServerVault {
    const fallback = getDefaultVault();
    try {
      if (fs.existsSync(VAULT_FILE)) {
        const raw = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8'));
        return {
          config: {
            ...fallback.config,
            ...(raw.config || {}),
            targetBotSlot: normalizeBotSlot(raw.config?.targetBotSlot),
          },
          secrets: {
            botToken: raw.secrets?.botToken || null,
            slotTokens: raw.secrets?.slotTokens || {},
            sshSecret: raw.secrets?.sshSecret || null,
            dbPassword: raw.secrets?.dbPassword || null,
          },
        };
      }
    } catch {}
    return fallback;
  }

  private saveVault() {
    this.ensureDir();
    this.vault.config.updatedAt = new Date().toISOString();
    fs.writeFileSync(VAULT_FILE, JSON.stringify(this.vault, null, 2), { encoding: 'utf8', mode: 0o600 });
    this.ensureStorageFolder();
  }

  /**
   * Restores all saved @BotFather bot connections on server startup if vault contains valid encrypted tokens
   */
  public async restoreOnStartup() {
    const slotsToRestore: BotId[] = ['bot1', 'bot2', 'bot3', 'bot4', 'bot5', 'bot6'];
    for (const slot of slotsToRestore) {
      const slotEncrypted = this.vault.secrets.slotTokens?.[slot];
      const fallbackToken =
        slot === this.vault.config.targetBotSlot ? this.vault.secrets.botToken : null;
      const token = this.decryptSecret(slotEncrypted || fallbackToken);
      if (!token) continue;
      const existingBot = botService.getBot(slot);
      if (!existingBot.getStatus().configured) {
        await botService.setToken(token, slot, this.vault.config.telegramApiUrl);
      }
    }
  }

  /**
   * Returns strictly sanitized configuration — NEVER exposes Bot Token, SSH Password/Key, or DB Password!
   */
  public getSafeConfig(): SafeBotServerConfig {
    const botStatus = botService.getBot(this.vault.config.targetBotSlot).getStatus();
    const hasTokenInVault = Boolean(this.decryptSecret(this.vault.secrets.botToken));
    const hasTokenLive = Boolean(botStatus.configured);

    return {
      ...this.vault.config,
      botUsername: botStatus.botInfo?.username
        ? `@${botStatus.botInfo.username.replace(/^@/, '')}`
        : this.vault.config.botUsername,
      telegramBotId: botStatus.botInfo?.id
        ? String(botStatus.botInfo.id)
        : this.vault.config.telegramBotId,
      hasBotToken: hasTokenInVault || hasTokenLive,
      hasSshSecret: Boolean(this.decryptSecret(this.vault.secrets.sshSecret)),
      hasDbPassword: Boolean(this.decryptSecret(this.vault.secrets.dbPassword)),
      liveBotStatus: {
        configured: botStatus.configured,
        isOnline: botStatus.isOnline,
        isPolling: botStatus.isPolling,
        mode: botStatus.mode,
        username: botStatus.botInfo?.username,
        firstName: botStatus.botInfo?.first_name,
        botId: botStatus.botInfo?.id,
      },
    };
  }

  private getEffectiveBotToken(): string {
    const fromVault = this.decryptSecret(this.vault.secrets.botToken);
    if (fromVault) return fromVault;
    return botService.getBot(this.vault.config.targetBotSlot).getToken();
  }

  /**
   * Applies fields onto vault and optionally syncs Bot Token & Bot Name directly with @BotFather / Telegram API
   */
  public async saveOrUpdateConfig(
    payload: BotServerInputPayload,
    mode: 'save' | 'update' = 'save'
  ): Promise<{ success: boolean; message: string; config: SafeBotServerConfig; telegramSynced?: boolean }> {
    const c = this.vault.config;
    const nextSlot = payload.targetBotSlot ? normalizeBotSlot(payload.targetBotSlot) : c.targetBotSlot;

    const updatedConfig: StoredBotServerVault['config'] = {
      ...c,
      targetBotSlot: nextSlot,
      botName: payload.botName !== undefined ? sanitizeText(payload.botName, 64, c.botName) : c.botName,
      botUsername: payload.botUsername !== undefined ? sanitizeText(payload.botUsername, 80, c.botUsername) : c.botUsername,
      telegramBotId: payload.telegramBotId !== undefined ? sanitizeText(payload.telegramBotId, 40, c.telegramBotId) : c.telegramBotId,

      serverName: payload.serverName !== undefined ? sanitizeText(payload.serverName, 100, c.serverName) : c.serverName,
      serverProvider: payload.serverProvider !== undefined ? sanitizeText(payload.serverProvider, 80, c.serverProvider) : c.serverProvider,
      serverIpAddress: payload.serverIpAddress !== undefined ? sanitizeText(payload.serverIpAddress, 80) : c.serverIpAddress,
      serverHostname: payload.serverHostname !== undefined ? sanitizeText(payload.serverHostname, 140) : c.serverHostname,
      serverPort: payload.serverPort !== undefined ? sanitizeText(payload.serverPort, 10, '3000') : c.serverPort,
      serverLocation: payload.serverLocation !== undefined ? sanitizeText(payload.serverLocation, 80) : c.serverLocation,
      operatingSystem: payload.operatingSystem !== undefined ? sanitizeText(payload.operatingSystem, 80) : c.operatingSystem,
      serverStatus: payload.serverStatus === 'Online' || payload.serverStatus === 'Offline' ? payload.serverStatus : c.serverStatus,

      serverType:
        payload.serverType === 'VPS' ||
        payload.serverType === 'Dedicated' ||
        payload.serverType === 'Cloud' ||
        payload.serverType === 'Shared'
          ? payload.serverType
          : c.serverType,
      sshHost: payload.sshHost !== undefined ? sanitizeText(payload.sshHost, 140) : c.sshHost,
      sshPort: payload.sshPort !== undefined ? sanitizeText(payload.sshPort, 10, '22') : c.sshPort,
      sshUsername: payload.sshUsername !== undefined ? sanitizeText(payload.sshUsername, 80) : c.sshUsername,
      connectionStatus:
        payload.connectionStatus === 'Connected' || payload.connectionStatus === 'Disconnected'
          ? payload.connectionStatus
          : c.connectionStatus,

      telegramApiUrl:
        payload.telegramApiUrl !== undefined
          ? normalizeTelegramApiUrl(payload.telegramApiUrl)
          : c.telegramApiUrl,
      webhookUrl: payload.webhookUrl !== undefined ? sanitizeText(payload.webhookUrl, 300) : c.webhookUrl,
      webhookPort: payload.webhookPort !== undefined ? sanitizeText(payload.webhookPort, 10, '443') : c.webhookPort,
      apiStatus:
        payload.apiStatus === 'Active' ||
        payload.apiStatus === 'Standby' ||
        payload.apiStatus === 'Error' ||
        payload.apiStatus === 'Disconnected'
          ? payload.apiStatus
          : c.apiStatus,
      sslCertificate:
        payload.sslCertificate === 'Enabled' || payload.sslCertificate === 'Disabled'
          ? payload.sslCertificate
          : c.sslCertificate,

      storageServer: payload.storageServer !== undefined ? sanitizeText(payload.storageServer, 100) : c.storageServer,
      storagePath: payload.storagePath !== undefined ? sanitizeText(payload.storagePath, 200, './workspace/bot_storage') : c.storagePath,
      maxFileSize: payload.maxFileSize !== undefined ? sanitizeText(payload.maxFileSize, 30, '50 MB') : c.maxFileSize,
      allowedFileTypes: payload.allowedFileTypes !== undefined ? sanitizeText(payload.allowedFileTypes, 250) : c.allowedFileTypes,
      downloadPermission: payload.downloadPermission !== undefined ? sanitizeText(payload.downloadPermission, 60) : c.downloadPermission,
      fileBackup:
        payload.fileBackup === 'Enabled' || payload.fileBackup === 'Disabled'
          ? payload.fileBackup
          : c.fileBackup,

      databaseType: payload.databaseType !== undefined ? sanitizeText(payload.databaseType, 80) : c.databaseType,
      databaseHost: payload.databaseHost !== undefined ? sanitizeText(payload.databaseHost, 140) : c.databaseHost,
      databaseName: payload.databaseName !== undefined ? sanitizeText(payload.databaseName, 100) : c.databaseName,
      databaseUsername: payload.databaseUsername !== undefined ? sanitizeText(payload.databaseUsername, 100) : c.databaseUsername,
      updatedAt: new Date().toISOString(),
    };

    // Handle write-only secrets strictly on backend:
    // If new non-empty secret provided, encrypt and overwrite; otherwise preserve existing encrypted secret!
    const incomingToken = typeof payload.telegramBotToken === 'string' ? payload.telegramBotToken.trim() : '';
    const incomingSsh = typeof payload.sshSecret === 'string' ? payload.sshSecret.trim() : '';
    const incomingDbPass = typeof payload.dbPassword === 'string' ? payload.dbPassword.trim() : '';

    if (incomingToken) {
      this.vault.secrets.botToken = this.encryptSecret(incomingToken);
    }
    if (incomingSsh) {
      this.vault.secrets.sshSecret = this.encryptSecret(incomingSsh);
    }
    if (incomingDbPass) {
      this.vault.secrets.dbPassword = this.encryptSecret(incomingDbPass);
    }

    this.vault.config = updatedConfig;

    let telegramSynced = false;
    let statusMessage =
      mode === 'update'
        ? '✅ সেটিংস সফলভাবে আপডেট ও এনক্রিপ্ট করে সংরক্ষণ করা হয়েছে!'
        : '✅ Telegram Bot Server কনফিগারেশন সফলভাবে সংরক্ষণ করা হয়েছে!';

    const effectiveToken = incomingToken || this.getEffectiveBotToken();
    if (effectiveToken) {
      const apiBase = this.vault.config.telegramApiUrl;
      // Connect/sync bot to @BotFather API & live bot engine
      const connectRes = await botService.setToken(effectiveToken, nextSlot, apiBase);
      if (connectRes.success && connectRes.botInfo) {
        telegramSynced = true;
        this.vault.config.botUsername = connectRes.botInfo.username
          ? `@${connectRes.botInfo.username}`
          : this.vault.config.botUsername;
        this.vault.config.telegramBotId = String(connectRes.botInfo.id);
        this.vault.config.apiStatus = 'Active';
        this.vault.config.serverStatus = 'Online';
        this.vault.config.connectionStatus = 'Connected';

        // If user specified a custom Bot Name, push it directly to @BotFather via Telegram setMyName API!
        if (this.vault.config.botName) {
          const renameRes = await botService.updateTelegramBotName(nextSlot, this.vault.config.botName, apiBase);
          if (renameRes.success) {
            statusMessage = `🎉 @${connectRes.botInfo.username} বটটি @BotFather-এর সাথে সংযুক্ত হয়ে "${this.vault.config.botName}" নামে আপনার কন্ট্রোলে চালু হয়েছে!`;
          } else {
            statusMessage = `✅ @${connectRes.botInfo.username} সংযুক্ত ও চালু হয়েছে! (নাম আপডেট নোট: ${renameRes.message})`;
          }
        } else {
          this.vault.config.botName = connectRes.botInfo.first_name || this.vault.config.botName;
          statusMessage = `🎉 @${connectRes.botInfo.username} বটটি সফলভাবে আপনার কন্ট্রোলে সংযুক্ত হয়েছে!`;
        }

        // Sync commands menu on Telegram
        await botService.syncDefaultCommands(nextSlot, apiBase);
      } else if (incomingToken) {
        // Invalid new token provided — revert encrypted secret so bad token isn't kept
        this.vault.secrets.botToken = null;
        this.vault.config.apiStatus = 'Error';
        this.saveVault();
        return {
          success: false,
          message: connectRes.message || 'প্রদত্ত @BotFather টোকেনটি সঠিক নয়।',
          config: this.getSafeConfig(),
        };
      }
    }

    this.saveVault();

    return {
      success: true,
      message: statusMessage,
      config: this.getSafeConfig(),
      telegramSynced,
    };
  }

  public async deleteConfiguration(): Promise<{ success: boolean; message: string; config: SafeBotServerConfig }> {
    const slot = this.vault.config.targetBotSlot;
    await botService.stopBot(slot);
    this.vault = getDefaultVault();
    try {
      if (fs.existsSync(VAULT_FILE)) {
        fs.unlinkSync(VAULT_FILE);
      }
    } catch {}

    return {
      success: true,
      message: '🗑️ সার্ভার কনফিগারেশন ও সংরক্ষিত সিক্রেট (টোকেন/পাসওয়ার্ড) নিরাপদভাবে মুছে ফেলা হয়েছে।',
      config: this.getSafeConfig(),
    };
  }

  public async performManagementAction(
    action: BotServerAction,
    optionalPayload?: BotServerInputPayload
  ): Promise<{
    success: boolean;
    message: string;
    config: SafeBotServerConfig;
    diagnostics?: Record<string, any>;
  }> {
    // Save non-secret updates first if supplied alongside management action
    if (optionalPayload && Object.keys(optionalPayload).length > 0 && action !== 'disconnect') {
      const saveRes = await this.saveOrUpdateConfig(optionalPayload, 'update');
      if (!saveRes.success) {
        return {
          success: false,
          message: saveRes.message,
          config: saveRes.config,
        };
      }
    }

    const slot = this.vault.config.targetBotSlot;
    const token = this.getEffectiveBotToken();
    const apiBase = normalizeTelegramApiUrl(this.vault.config.telegramApiUrl);

    if (action === 'connect') {
      if (!token) {
        return {
          success: false,
          message: '⚠️ কানেক্ট করার আগে ১ নং সেকশনে আপনার @BotFather Bot Token দিন এবং Save/Connect করুন।',
          config: this.getSafeConfig(),
        };
      }
      const res = await botService.setToken(token, slot, apiBase);
      if (!res.success) {
        this.vault.config.apiStatus = 'Error';
        this.vault.config.connectionStatus = 'Disconnected';
        this.saveVault();
        return { success: false, message: res.message, config: this.getSafeConfig() };
      }

      if (this.vault.config.botName) {
        await botService.updateTelegramBotName(slot, this.vault.config.botName, apiBase);
      }
      await botService.syncDefaultCommands(slot, apiBase);

      if (this.vault.config.webhookUrl && this.vault.config.sslCertificate === 'Enabled') {
        await botService.setMode('webhook', this.vault.config.webhookUrl, slot);
      }

      this.vault.config.serverStatus = 'Online';
      this.vault.config.connectionStatus = 'Connected';
      this.vault.config.apiStatus = 'Active';
      if (res.botInfo) {
        this.vault.config.botUsername = res.botInfo.username ? `@${res.botInfo.username}` : this.vault.config.botUsername;
        this.vault.config.telegramBotId = String(res.botInfo.id);
      }
      this.saveVault();
      return {
        success: true,
        message: `🟢 সার্ভার সংযুক্ত ও @${res.botInfo?.username || 'bot'} (@BotFather) লাইভ কন্ট্রোল চালু হয়েছে!`,
        config: this.getSafeConfig(),
      };
    }

    if (action === 'test') {
      const checks: Record<string, any> = {};
      const messages: string[] = [];

      // 1. Live Telegram API test
      if (token) {
        const t0 = Date.now();
        try {
          const [meRes, whRes] = await Promise.all([
            fetch(`${apiBase}/bot${token}/getMe`),
            fetch(`${apiBase}/bot${token}/getWebhookInfo`),
          ]);
          const meJson = await meRes.json();
          const whJson = await whRes.json();
          const latencyMs = Date.now() - t0;

          if (meJson.ok && meJson.result) {
            checks.telegram = {
              ok: true,
              latencyMs,
              username: `@${meJson.result.username}`,
              botId: meJson.result.id,
              firstName: meJson.result.first_name,
              webhookUrl: whJson.result?.url || '(Polling Mode)',
            };
            this.vault.config.botUsername = `@${meJson.result.username}`;
            this.vault.config.telegramBotId = String(meJson.result.id);
            this.vault.config.apiStatus = 'Active';
            messages.push(`Telegram API সচল (@${meJson.result.username}, ${latencyMs}ms)`);
          } else {
            checks.telegram = { ok: false, error: meJson.description || 'Invalid Token' };
            this.vault.config.apiStatus = 'Error';
            messages.push(`Telegram API ত্রুটি: ${meJson.description || 'Invalid Token'}`);
          }
        } catch (err: any) {
          checks.telegram = { ok: false, error: err?.message || 'Network failed' };
          this.vault.config.apiStatus = 'Error';
          messages.push(`Telegram সংযোগ ব্যর্থ: ${err?.message}`);
        }
      } else {
        checks.telegram = { ok: false, error: 'Bot Token সেট করা নেই' };
        messages.push('Bot Token সেট করা নেই');
      }

      // 2. TCP reachability test for SSH / Server IP if configured
      const targetHost = this.vault.config.sshHost || this.vault.config.serverHostname || this.vault.config.serverIpAddress;
      const targetPort = Number(this.vault.config.sshPort || this.vault.config.serverPort || 22);
      if (targetHost) {
        const tcpRes = await testTcpPort(targetHost, targetPort);
        checks.serverTcp = { host: targetHost, port: targetPort, ...tcpRes };
        messages.push(
          tcpRes.ok
            ? `সার্ভার ${targetHost}:${targetPort} রিচেবল (${tcpRes.latencyMs}ms)`
            : `সার্ভার ${targetHost}:${targetPort} অপ্রাপ্য (${tcpRes.error})`
        );
      } else {
        checks.serverTcp = { ok: true, localMode: true, note: 'বিল্ট-ইন লোকাল ক্লাউড সার্ভার সক্রিয়' };
        messages.push('বিল্ট-ইন সার্ভার সচল');
      }

      // 3. Database TCP check if external host configured
      if (this.vault.config.databaseHost && !this.vault.config.databaseHost.includes('firestore')) {
        const dbPort = this.vault.config.databaseType.toLowerCase().includes('postgres')
          ? 5432
          : this.vault.config.databaseType.toLowerCase().includes('mysql')
          ? 3306
          : this.vault.config.databaseType.toLowerCase().includes('mongo')
          ? 27017
          : 443;
        const dbRes = await testTcpPort(this.vault.config.databaseHost, dbPort);
        checks.databaseTcp = { host: this.vault.config.databaseHost, port: dbPort, ...dbRes };
        messages.push(
          dbRes.ok
            ? `ডাটাবেস ${this.vault.config.databaseHost}:${dbPort} সংযুক্ত`
            : `ডাটাবেস হোস্ট উত্তর দেয়নি (${dbRes.error})`
        );
      }

      this.vault.config.lastTestedAt = new Date().toISOString();
      this.vault.config.lastTestSummary = messages.join(' · ');
      this.saveVault();

      return {
        success: Boolean(checks.telegram?.ok),
        message: `🧪 টেস্ট রিপোর্ট: ${messages.join(' | ')}`,
        config: this.getSafeConfig(),
        diagnostics: checks,
      };
    }

    if (action === 'restart') {
      if (!token) {
        return {
          success: false,
          message: 'বট রিস্টার্ট করতে প্রথমে Bot Token সংযুক্ত করুন।',
          config: this.getSafeConfig(),
        };
      }
      const res = await botService.restartBot(slot);
      if (res.success && this.vault.config.botName) {
        await botService.updateTelegramBotName(slot, this.vault.config.botName, apiBase);
      }
      this.vault.config.serverStatus = res.success ? 'Online' : 'Offline';
      this.vault.config.connectionStatus = res.success ? 'Connected' : 'Disconnected';
      this.vault.config.apiStatus = res.success ? 'Active' : 'Error';
      this.saveVault();
      return {
        success: res.success,
        message: res.message,
        config: this.getSafeConfig(),
      };
    }

    if (action === 'stop') {
      const res = await botService.stopBot(slot);
      this.vault.config.apiStatus = 'Standby';
      this.saveVault();
      return {
        success: res.success,
        message: `🛑 ${res.message}`,
        config: this.getSafeConfig(),
      };
    }

    if (action === 'set_bot_name') {
      const targetName = (optionalPayload?.botName || this.vault.config.botName || '').trim();
      if (!targetName) {
        return { success: false, message: 'অনুগ্রহ করে Bot Name লিখুন।', config: this.getSafeConfig() };
      }
      if (!token) {
        this.vault.config.botName = targetName;
        this.saveVault();
        return {
          success: false,
          message: 'নাম লোকালি সেভ হয়েছে। @BotFather-এ আপডেট করতে Bot Token দিন।',
          config: this.getSafeConfig(),
        };
      }
      const renameRes = await botService.updateTelegramBotName(slot, targetName, apiBase);
      if (renameRes.success) {
        this.vault.config.botName = targetName;
        this.saveVault();
      }
      return {
        success: renameRes.success,
        message: renameRes.message,
        config: this.getSafeConfig(),
      };
    }

    if (action === 'update_config') {
      if (token) {
        if (this.vault.config.botName) {
          await botService.updateTelegramBotName(slot, this.vault.config.botName, apiBase);
        }
        await botService.syncDefaultCommands(slot, apiBase);
        if (this.vault.config.webhookUrl && this.vault.config.sslCertificate === 'Enabled') {
          await botService.setMode('webhook', this.vault.config.webhookUrl, slot);
        } else {
          await botService.setMode('polling', undefined, slot);
        }
        this.vault.config.apiStatus = 'Active';
        this.vault.config.serverStatus = 'Online';
        this.vault.config.connectionStatus = 'Connected';
        this.saveVault();
      }
      return {
        success: true,
        message: '🔄 সার্ভার কনফিগারেশন, @BotFather নাম ও কমান্ড সফলভাবে আপডেট হয়েছে!',
        config: this.getSafeConfig(),
      };
    }

    if (action === 'disconnect') {
      await botService.stopBot(slot);
      this.vault.config.serverStatus = 'Offline';
      this.vault.config.connectionStatus = 'Disconnected';
      this.vault.config.apiStatus = 'Disconnected';
      this.saveVault();
      return {
        success: true,
        message: '🔌 সার্ভার ডিসকানেক্ট করা হয়েছে ও বট পোলিং বন্ধ করা হয়েছে।',
        config: this.getSafeConfig(),
      };
    }

    return {
      success: false,
      message: 'অজানা সার্ভার অ্যাকশন।',
      config: this.getSafeConfig(),
    };
  }

  /**
   * Builds a clean, secret-free, ready-to-deploy ZIP containing ALL Telegram Bot code files & server settings!
   * Strictly omits real Bot Token, SSH Password, and Database Password.
   */
  public async createBotCodeZip(): Promise<Buffer> {
    const zip = new JSZip();
    const safeCfg = this.getSafeConfig();

    const serverFilesToInclude = [
      'src/server/botService.ts',
      'src/server/botServerService.ts',
      'src/server/apkBuilder.ts',
      'src/server/apkTemplate.ts',
      'src/server/pureApkEngine.ts',
      'src/server/hostingService.ts',
      'src/server/apkExtractorService.ts',
      'src/server/aiProService.ts',
      'src/server/aiMediaBotService.ts',
      'src/server/firebaseService.ts',
      'server.ts',
      'package.json',
      'tsconfig.json',
    ];

    for (const relPath of serverFilesToInclude) {
      const absPath = path.resolve(process.cwd(), relPath);
      if (fs.existsSync(absPath)) {
        zip.file(relPath, fs.readFileSync(absPath));
      }
    }

    // Export strictly non-secret configuration JSON (secrets redacted as env placeholders)
    const redactedExportConfig = {
      botInformation: {
        targetBotSlot: safeCfg.targetBotSlot,
        botName: safeCfg.botName,
        botUsername: safeCfg.botUsername,
        telegramBotId: safeCfg.telegramBotId,
        telegramBotToken: 'SET_VIA_ENV_BOT_TOKEN',
      },
      serverConfiguration: {
        serverName: safeCfg.serverName,
        serverProvider: safeCfg.serverProvider,
        serverIpAddress: safeCfg.serverIpAddress,
        serverHostname: safeCfg.serverHostname,
        serverPort: safeCfg.serverPort,
        serverLocation: safeCfg.serverLocation,
        operatingSystem: safeCfg.operatingSystem,
        serverStatus: safeCfg.serverStatus,
      },
      serverConnection: {
        serverType: safeCfg.serverType,
        sshHost: safeCfg.sshHost,
        sshPort: safeCfg.sshPort,
        sshUsername: safeCfg.sshUsername,
        sshSecret: 'SET_VIA_ENV_OR_SSH_KEY',
      },
      apiConfiguration: {
        telegramApiUrl: safeCfg.telegramApiUrl,
        webhookUrl: safeCfg.webhookUrl,
        webhookPort: safeCfg.webhookPort,
        sslCertificate: safeCfg.sslCertificate,
      },
      fileStorageSettings: {
        storageServer: safeCfg.storageServer,
        storagePath: safeCfg.storagePath,
        maxFileSize: safeCfg.maxFileSize,
        allowedFileTypes: safeCfg.allowedFileTypes,
        downloadPermission: safeCfg.downloadPermission,
        fileBackup: safeCfg.fileBackup,
      },
      databaseSettings: {
        databaseType: safeCfg.databaseType,
        databaseHost: safeCfg.databaseHost,
        databaseName: safeCfg.databaseName,
        databaseUsername: safeCfg.databaseUsername,
        dbPassword: 'SET_VIA_ENV_DB_PASSWORD',
      },
    };

    zip.file('bot-server-config.json', JSON.stringify(redactedExportConfig, null, 2));

    zip.file(
      '.env.example',
      `# Telegram Bot Server Environment Variables (Secrets must be filled on your server, never committed publicly)
BOT_TOKEN=""
BOT_TOKEN_2=""
BOT_TOKEN_3=""
BOT_TOKEN_4=""
BOT_TOKEN_5=""
TELEGRAM_API_URL="${safeCfg.telegramApiUrl || 'https://api.telegram.org'}"
PORT="${safeCfg.serverPort || '3000'}"
WEBHOOK_URL="${safeCfg.webhookUrl || ''}"
DB_HOST="${safeCfg.databaseHost || ''}"
DB_NAME="${safeCfg.databaseName || ''}"
DB_USER="${safeCfg.databaseUsername || ''}"
DB_PASSWORD=""
VAULT_MASTER_KEY=""
`
    );

    zip.file(
      'ecosystem.config.cjs',
      `module.exports = {
  apps: [
    {
      name: '${(safeCfg.serverName || 'telegram-bot-server').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase()}',
      script: 'npx',
      args: 'tsx server.ts',
      env: {
        NODE_ENV: 'production',
        PORT: '${safeCfg.serverPort || '3000'}'
      }
    }
  ]
};
`
    );

    zip.file(
      'deploy-vps.sh',
      `#!/usr/bin/env bash
set -e
echo "Installing dependencies for ${safeCfg.botName || 'Telegram Bot Server'}..."
npm install
echo "Building frontend & initializing storage at ${safeCfg.storagePath}..."
mkdir -p "${safeCfg.storagePath || './workspace/bot_storage'}"
npm run build
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example — please add your BOT_TOKEN and DB_PASSWORD before starting."
fi
echo "Ready! Start server with: npm start (or pm2 start ecosystem.config.cjs)"
`
    );

    zip.file(
      'README_BOT_SERVER.md',
      `# ${safeCfg.botName || 'Telegram Bot Server'} — Complete Bot Code Package

## নিরাপত্তা (Security Notice)
এই ZIP ফাইলের ভেতর কোনো গোপন **Bot Token**, **SSH Password**, বা **Database Password** রাখা হয়নি। আপনার সার্ভারে \`.env\` ফাইল তৈরি করে টোকেন ও পাসওয়ার্ড সেট করুন।

## দ্রুত চালু করার নিয়ম (VPS / Cloud / Local)
1. ZIP ফাইলটি আনজিপ করুন
2. \`npm install\` রান করুন
3. \`.env.example\` কপি করে \`.env\` বানান এবং \`BOT_TOKEN\` সেট করুন
4. \`npm run build && npm start\` দিয়ে বট সার্ভার চালু করুন
`
    );

    return await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });
  }

  public getSimpleConnectStatus(preferredSlot?: BotId) {
    const allSlots: Array<{ slot: BotId; roleLabel: string }> = [
      { slot: 'bot1', roleLabel: 'Bot 1 · প্রধান বট (APK & Menu)' },
      { slot: 'bot2', roleLabel: 'Bot 2 · আরেক মোবাইল (APK & Menu)' },
      { slot: 'bot3', roleLabel: 'Bot 3 · Website Hosting' },
      { slot: 'bot4', roleLabel: 'Bot 4 · APK to Code' },
      { slot: 'bot5', roleLabel: 'Bot 5 · SAKIB AI PRO' },
      { slot: 'bot6', roleLabel: 'Bot 6 · AI Media Bot (All-in-One Converter)' },
    ];

    const bots = allSlots.map(({ slot, roleLabel }) => {
      const st = botService.getBot(slot).getStatus();
      const connected = Boolean(st.configured && st.botInfo && (st.isOnline || st.isPolling));
      return {
        slot,
        label: st.label,
        roleLabel,
        connected,
        status: connected ? ('Connected' as const) : ('Disconnected' as const),
        botName: connected && st.botInfo?.first_name ? st.botInfo.first_name : '',
        botUsername:
          connected && st.botInfo?.username ? `@${st.botInfo.username.replace(/^@/, '')}` : '',
        botId: connected && st.botInfo?.id ? String(st.botInfo.id) : '',
      };
    });

    const connectedBots = bots.filter((b) => b.connected);
    const activeEntry =
      (preferredSlot ? bots.find((b) => b.slot === preferredSlot && b.connected) : undefined) ||
      (preferredSlot ? bots.find((b) => b.slot === preferredSlot) : undefined) ||
      connectedBots[0] ||
      bots[0];

    const anyConnected = connectedBots.length > 0;
    const activeConnected = Boolean(activeEntry?.connected);

    return {
      connected: preferredSlot ? activeConnected : anyConnected,
      status: (preferredSlot ? activeConnected : anyConnected)
        ? ('Connected' as const)
        : ('Disconnected' as const),
      activeSlot: activeEntry?.slot || 'bot1',
      botName: activeEntry?.botName || '',
      botUsername: activeEntry?.botUsername || '',
      botId: activeEntry?.botId || '',
      connectedCount: connectedBots.length,
      bots,
      updatedAt: this.vault.config.updatedAt,
    };
  }

  public async connectSimpleBot(
    rawToken: string,
    requestedSlot: BotId | 'auto' = 'auto'
  ): Promise<{
    success: boolean;
    message: string;
    data: ReturnType<BotServerService['getSimpleConnectStatus']>;
  }> {
    const trimmed = typeof rawToken === 'string' ? rawToken.trim() : '';
    const allSlots: BotId[] = ['bot1', 'bot2', 'bot3', 'bot4', 'bot5', 'bot6'];

    if (!trimmed) {
      return {
        success: false,
        message: 'অনুগ্রহ করে @BotFather থেকে পাওয়া বৈধ Telegram Bot Token লিখুন।',
        data: this.getSimpleConnectStatus(requestedSlot === 'auto' ? undefined : requestedSlot),
      };
    }

    if (!/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
      return {
        success: false,
        message: 'ভুল Bot Token ফরম্যাট! অনুগ্রহ করে @BotFather থেকে সঠিক টোকেন দিন।',
        data: this.getSimpleConnectStatus(requestedSlot === 'auto' ? undefined : requestedSlot),
      };
    }

    const existingWithSameToken = allSlots.find((s) => botService.getBot(s).getToken() === trimmed);

    let targetSlot: BotId;
    if (requestedSlot === 'auto') {
      if (existingWithSameToken) {
        targetSlot = existingWithSameToken;
      } else if (!botService.getBot('bot1').getStatus().configured) {
        targetSlot = 'bot1';
      } else if (!botService.getBot('bot2').getStatus().configured) {
        targetSlot = 'bot2';
      } else {
        const freeOther = allSlots.find((s) => !botService.getBot(s).getStatus().configured);
        targetSlot = freeOther || 'bot2';
      }
    } else {
      targetSlot = normalizeBotSlot(requestedSlot);
      // If same token is currently active on a different slot, disconnect old slot seamlessly
      if (existingWithSameToken && existingWithSameToken !== targetSlot) {
        await botService.disconnectBot(existingWithSameToken);
        if (this.vault.secrets.slotTokens) {
          this.vault.secrets.slotTokens[existingWithSameToken] = null;
        }
      }
    }

    const apiBase = normalizeTelegramApiUrl(this.vault.config.telegramApiUrl);
    const result = await botService.setToken(trimmed, targetSlot, apiBase);

    if (!result.success || !result.botInfo) {
      return {
        success: false,
        message: result.message || 'ভুল Bot Token! Telegram API যাচাই ব্যর্থ হয়েছে।',
        data: this.getSimpleConnectStatus(targetSlot),
      };
    }

    await botService.syncDefaultCommands(targetSlot, apiBase);

    if (!this.vault.secrets.slotTokens) {
      this.vault.secrets.slotTokens = {};
    }
    this.vault.secrets.slotTokens[targetSlot] = this.encryptSecret(trimmed);

    if (targetSlot === 'bot1' || !this.vault.secrets.botToken) {
      this.vault.config.targetBotSlot = targetSlot;
      this.vault.config.botName = result.botInfo.first_name || this.vault.config.botName;
      this.vault.config.botUsername = result.botInfo.username
        ? `@${result.botInfo.username.replace(/^@/, '')}`
        : '';
      this.vault.config.telegramBotId = String(result.botInfo.id);
      this.vault.config.connectionStatus = 'Connected';
      this.vault.config.serverStatus = 'Online';
      this.vault.config.apiStatus = 'Active';
      this.vault.secrets.botToken = this.encryptSecret(trimmed);
    }
    this.saveVault();

    return {
      success: true,
      message: `Telegram Bot "${result.botInfo.first_name}" (@${result.botInfo.username}) সফলভাবে @BotFather API-এর মাধ্যমে ${targetSlot.toUpperCase()}-এ Connected হয়েছে!`,
      data: this.getSimpleConnectStatus(targetSlot),
    };
  }

  public async disconnectSimpleBot(slotOrAll: BotId | 'all' = 'all'): Promise<{
    success: boolean;
    message: string;
    data: ReturnType<BotServerService['getSimpleConnectStatus']>;
  }> {
    const allSlots: BotId[] = ['bot1', 'bot2', 'bot3', 'bot4', 'bot5', 'bot6'];
    const targets: BotId[] =
      slotOrAll === 'all' ? allSlots : [normalizeBotSlot(slotOrAll)];

    for (const slot of targets) {
      await botService.disconnectBot(slot);
      if (this.vault.secrets.slotTokens) {
        this.vault.secrets.slotTokens[slot] = null;
      }
      if (this.vault.config.targetBotSlot === slot || slotOrAll === 'all') {
        this.vault.secrets.botToken = null;
        this.vault.config.connectionStatus = 'Disconnected';
        this.vault.config.serverStatus = 'Offline';
        this.vault.config.apiStatus = 'Disconnected';
        this.vault.config.botUsername = '';
        this.vault.config.telegramBotId = '';
      }
    }
    this.saveVault();

    const msg =
      slotOrAll === 'all'
        ? 'সব Telegram Bot সংযোগ নিরাপদে Disconnect করা হয়েছে।'
        : `${String(slotOrAll).toUpperCase()} Telegram Bot সংযোগ নিরাপদে Disconnect করা হয়েছে।`;

    return {
      success: true,
      message: msg,
      data: this.getSimpleConnectStatus(),
    };
  }
}

export const botServerService = new BotServerService();
