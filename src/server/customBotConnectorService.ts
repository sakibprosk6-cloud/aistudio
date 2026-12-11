import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface TelegramBotProfile {
  id: number;
  is_bot: boolean;
  first_name: string;
  username: string;
  can_join_groups?: boolean;
  can_read_all_group_messages?: boolean;
  supports_inline_queries?: boolean;
}

export interface EncryptedSecret {
  iv: string;
  tag: string;
  data: string;
}

export interface SafeConnectedBot {
  botId: string;
  botName: string;
  botUsername: string;
  connected: boolean;
  status: 'Connected' | 'Disconnected';
  ownerLinked: boolean;
  ownerLabel: string;
  telegramStartUrl: string;
  connectedAt: string;
}

export interface SafeConnectStatusPayload {
  connected: boolean;
  status: 'Connected' | 'Disconnected';
  botName: string;
  botUsername: string;
  botId: string;
  ownerLinked: boolean;
  ownerLabel: string;
  telegramStartUrl: string;
  connectedCount: number;
  bots: SafeConnectedBot[];
  updatedAt: string;
}

interface StoredCustomBotRecord {
  botId: string;
  botName: string;
  botUsername: string;
  encryptedToken: EncryptedSecret;
  linkSecret: string;
  ownerChatId?: string;
  ownerLabel?: string;
  connectedAt: string;
}

interface StoredCustomBotVault {
  defaultOwnerChatId?: string;
  defaultOwnerLabel?: string;
  bots: StoredCustomBotRecord[];
  updatedAt: string;
}

interface RuntimeBotSession {
  botId: string;
  token: string;
  profile: TelegramBotProfile;
  linkSecret: string;
  ownerChatId?: string;
  ownerLabel?: string;
  connectedAt: string;
  isPolling: boolean;
  pollGeneration: number;
  lastUpdateId: number;
  processedUpdateIds: Set<number>;
  abortController: AbortController | null;
  pendingOwnerAction: Map<string, 'AWAITING_NAME' | 'AWAITING_DESC'>;
}

const VAULT_DIR = path.resolve(process.cwd(), 'workspace');
const VAULT_FILE = path.join(VAULT_DIR, 'connected_bots_vault.json');
const VAULT_KEY_FILE = path.join(VAULT_DIR, '.vault_key');
const TELEGRAM_API_BASE = 'https://api.telegram.org';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

class CustomBotConnectorService {
  private masterKey: Buffer;
  private vault: StoredCustomBotVault;
  private runtimes = new Map<string, RuntimeBotSession>();

  constructor() {
    this.masterKey = this.loadOrCreateMasterKey();
    this.vault = this.loadVault();
  }

  private ensureDir() {
    if (!fs.existsSync(VAULT_DIR)) {
      fs.mkdirSync(VAULT_DIR, { recursive: true });
    }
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

  private encryptSecret(plainText: string): EncryptedSecret {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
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

  private loadVault(): StoredCustomBotVault {
    const empty: StoredCustomBotVault = {
      bots: [],
      updatedAt: new Date().toISOString(),
    };
    try {
      if (fs.existsSync(VAULT_FILE)) {
        const raw = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8'));
        return {
          defaultOwnerChatId: raw.defaultOwnerChatId ? String(raw.defaultOwnerChatId) : undefined,
          defaultOwnerLabel: raw.defaultOwnerLabel ? String(raw.defaultOwnerLabel) : undefined,
          bots: Array.isArray(raw.bots) ? raw.bots : [],
          updatedAt: raw.updatedAt || new Date().toISOString(),
        };
      }
    } catch {}
    return empty;
  }

  private saveVault() {
    this.ensureDir();
    this.vault.updatedAt = new Date().toISOString();
    fs.writeFileSync(VAULT_FILE, JSON.stringify(this.vault, null, 2), { encoding: 'utf8', mode: 0o600 });
  }

  private syncRuntimeToVault(runtime: RuntimeBotSession) {
    const encryptedToken = this.encryptSecret(runtime.token);
    const record: StoredCustomBotRecord = {
      botId: runtime.botId,
      botName: runtime.profile.first_name || 'Telegram Bot',
      botUsername: runtime.profile.username ? `@${runtime.profile.username.replace(/^@/, '')}` : '',
      encryptedToken,
      linkSecret: runtime.linkSecret,
      ownerChatId: runtime.ownerChatId,
      ownerLabel: runtime.ownerLabel,
      connectedAt: runtime.connectedAt,
    };
    const idx = this.vault.bots.findIndex((b) => b.botId === runtime.botId);
    if (idx >= 0) {
      this.vault.bots[idx] = record;
    } else {
      this.vault.bots.unshift(record);
    }
    this.saveVault();
  }

  public async restoreOnStartup() {
    for (const stored of this.vault.bots) {
      const token = this.decryptSecret(stored.encryptedToken);
      if (!token) continue;
      if (this.runtimes.has(stored.botId)) continue;
      try {
        const res = await fetch(`${TELEGRAM_API_BASE}/bot${token}/getMe`);
        const json = await res.json();
        if (json?.ok && json?.result) {
          const profile = json.result as TelegramBotProfile;
          const runtime: RuntimeBotSession = {
            botId: String(profile.id),
            token,
            profile,
            linkSecret: stored.linkSecret || crypto.randomBytes(6).toString('hex'),
            ownerChatId: stored.ownerChatId || this.vault.defaultOwnerChatId,
            ownerLabel: stored.ownerLabel || this.vault.defaultOwnerLabel,
            connectedAt: stored.connectedAt || new Date().toISOString(),
            isPolling: false,
            pollGeneration: 0,
            lastUpdateId: 0,
            processedUpdateIds: new Set<number>(),
            abortController: null,
            pendingOwnerAction: new Map(),
          };
          this.runtimes.set(runtime.botId, runtime);
          this.startPolling(runtime);
        }
      } catch {}
    }
  }

  private toSafeBot(runtime: RuntimeBotSession): SafeConnectedBot {
    const cleanUsername = (runtime.profile.username || '').replace(/^@/, '');
    const ownerLinked = Boolean(runtime.ownerChatId);
    const telegramStartUrl = cleanUsername
      ? ownerLinked
        ? `https://t.me/${cleanUsername}`
        : `https://t.me/${cleanUsername}?start=link_${runtime.linkSecret}`
      : '';

    return {
      botId: runtime.botId,
      botName: runtime.profile.first_name || 'Telegram Bot',
      botUsername: cleanUsername ? `@${cleanUsername}` : '',
      connected: runtime.isPolling,
      status: runtime.isPolling ? 'Connected' : 'Disconnected',
      ownerLinked,
      ownerLabel: runtime.ownerLabel || '',
      telegramStartUrl,
      connectedAt: runtime.connectedAt,
    };
  }

  public getStatus(): SafeConnectStatusPayload {
    const bots = Array.from(this.runtimes.values())
      .map((rt) => this.toSafeBot(rt))
      .sort((a, b) => (a.connectedAt < b.connectedAt ? 1 : -1));

    const primary = bots[0];
    return {
      connected: bots.length > 0 && Boolean(primary?.connected),
      status: bots.length > 0 && primary?.connected ? 'Connected' : 'Disconnected',
      botName: primary?.botName || '',
      botUsername: primary?.botUsername || '',
      botId: primary?.botId || '',
      ownerLinked: Boolean(primary?.ownerLinked || this.vault.defaultOwnerChatId),
      ownerLabel: primary?.ownerLabel || this.vault.defaultOwnerLabel || '',
      telegramStartUrl: primary?.telegramStartUrl || '',
      connectedCount: bots.length,
      bots,
      updatedAt: this.vault.updatedAt,
    };
  }

  private async sendTelegramMessage(
    token: string,
    chatId: string | number,
    text: string,
    replyMarkup?: Record<string, any>
  ) {
    try {
      await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      });
    } catch {}
  }

  private async syncExternalBotCommands(token: string) {
    try {
      await fetch(`${TELEGRAM_API_BASE}/bot${token}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [
            { command: 'start', description: 'নতুন বট চালু করুন ও কানেকশন দেখুন' },
            { command: 'status', description: 'বটের লাইভ স্ট্যাটাস দেখুন' },
            { command: 'botfather', description: '@BotFather নাম ও বিবরণ কন্ট্রোল' },
            { command: 'myid', description: 'আপনার Telegram Chat ID জানুন' },
          ],
        }),
      });
    } catch {}
  }

  private startPolling(runtime: RuntimeBotSession) {
    if (runtime.isPolling) return;
    runtime.isPolling = true;
    const gen = ++runtime.pollGeneration;
    runtime.abortController = new AbortController();
    void this.pollLoop(runtime, gen);
  }

  private stopPolling(runtime: RuntimeBotSession) {
    runtime.pollGeneration++;
    runtime.isPolling = false;
    if (runtime.abortController) {
      runtime.abortController.abort();
      runtime.abortController = null;
    }
  }

  private async pollLoop(runtime: RuntimeBotSession, gen: number) {
    try {
      await fetch(
        `${TELEGRAM_API_BASE}/bot${runtime.token}/deleteWebhook?drop_pending_updates=false`,
        { signal: runtime.abortController?.signal }
      );
    } catch {}

    let errorStreak = 0;
    while (runtime.isPolling && runtime.token && gen === runtime.pollGeneration) {
      try {
        const offsetParam = runtime.lastUpdateId > 0 ? `offset=${runtime.lastUpdateId + 1}&` : '';
        const res = await fetch(
          `${TELEGRAM_API_BASE}/bot${runtime.token}/getUpdates?${offsetParam}timeout=25`,
          { signal: runtime.abortController?.signal }
        );

        if (!runtime.isPolling || gen !== runtime.pollGeneration) break;

        if (!res.ok) {
          errorStreak++;
          if (res.status === 401 || res.status === 404) {
            // Token revoked on @BotFather
            this.stopPolling(runtime);
            break;
          }
          await new Promise((r) => setTimeout(r, Math.min(3000 * errorStreak, 15000)));
          continue;
        }

        const data = await res.json();
        if (!runtime.isPolling || gen !== runtime.pollGeneration) break;

        if (data?.ok && Array.isArray(data.result)) {
          errorStreak = 0;
          for (const update of data.result) {
            if (typeof update.update_id === 'number') {
              if (update.update_id > runtime.lastUpdateId) {
                runtime.lastUpdateId = update.update_id;
              }
              if (runtime.processedUpdateIds.has(update.update_id)) continue;
              runtime.processedUpdateIds.add(update.update_id);
              if (runtime.processedUpdateIds.size > 400) {
                const first = runtime.processedUpdateIds.values().next().value;
                if (first !== undefined) runtime.processedUpdateIds.delete(first);
              }
              await this.handleBotUpdate(runtime, update);
            }
          }
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' || !runtime.isPolling || gen !== runtime.pollGeneration) {
          break;
        }
        errorStreak++;
        await new Promise((r) => setTimeout(r, Math.min(2000 * errorStreak, 15000)));
      }
    }
  }

  private async handleBotUpdate(runtime: RuntimeBotSession, update: any) {
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id || cq.from?.id || '');
      const data = String(cq.data || '');

      try {
        await fetch(`${TELEGRAM_API_BASE}/bot${runtime.token}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ callback_query_id: cq.id }),
        });
      } catch {}

      if (!chatId) return;

      if (data === 'ext_status') {
        await this.sendOwnerPanel(runtime, chatId);
        return;
      }

      if (runtime.ownerChatId && chatId !== runtime.ownerChatId) {
        await this.sendTelegramMessage(runtime.token, chatId, '🔒 শুধুমাত্র বটের মালিক এই কন্ট্রোল ব্যবহার করতে পারবেন।');
        return;
      }

      if (data === 'ext_rename') {
        runtime.pendingOwnerAction.set(chatId, 'AWAITING_NAME');
        await this.sendTelegramMessage(
          runtime.token,
          chatId,
          `✏️ <b>@BotFather বটের নতুন নাম লিখুন:</b>\n\nযেমন: <code>My Smart Assistant</code>\n(বাতিল করতে /cancel লিখুন)`
        );
        return;
      }

      if (data === 'ext_desc') {
        runtime.pendingOwnerAction.set(chatId, 'AWAITING_DESC');
        await this.sendTelegramMessage(
          runtime.token,
          chatId,
          `📝 <b>@BotFather বটের নতুন Description লিখুন:</b>\n\n(বাতিল করতে /cancel লিখুন)`
        );
        return;
      }
      return;
    }

    const msg = update.message;
    if (!msg) return;
    const chatId = String(msg.chat?.id || '');
    if (!chatId) return;

    const text = String(msg.text || '').trim();
    const senderName = msg.from?.username
      ? `@${msg.from.username}`
      : msg.from?.first_name || 'Telegram User';

    // Handle owner link secret: /start link_<secret>
    if (text === `/start link_${runtime.linkSecret}`) {
      runtime.ownerChatId = chatId;
      runtime.ownerLabel = senderName;
      this.vault.defaultOwnerChatId = chatId;
      this.vault.defaultOwnerLabel = senderName;
      this.syncRuntimeToVault(runtime);

      await this.sendTelegramMessage(
        runtime.token,
        chatId,
        `✅ <b>নতুন বট সফলভাবে আপনার টেলিগ্রামে যুক্ত হয়েছে!</b>\n\n` +
          `🤖 <b>Bot Name:</b> ${escapeHtml(runtime.profile.first_name)}\n` +
          `🔗 <b>Username:</b> @${escapeHtml(runtime.profile.username)}\n` +
          `🆔 <b>Bot ID:</b> <code>${escapeHtml(runtime.botId)}</code>\n` +
          `👑 <b>Linked Telegram:</b> ${escapeHtml(senderName)} (<code>${escapeHtml(chatId)}</code>)\n\n` +
          `এখন থেকে আপনি সরাসরি এই টেলিগ্রাম থেকেই নতুন বটটির @BotFather নাম, বিবরণ ও স্ট্যাটাস নিয়ন্ত্রণ করতে পারবেন এবং কেউ বটে মেসেজ দিলে তা এখানে চলে আসবে।`,
        {
          inline_keyboard: [
            [
              { text: '✏️ @BotFather নাম পরিবর্তন', callback_data: 'ext_rename' },
              { text: '📝 Description সেট করুন', callback_data: 'ext_desc' },
            ],
            [
              { text: '📊 বট স্ট্যাটাস', callback_data: 'ext_status' },
              { text: '🤖 @BotFather খুলুন', url: 'https://t.me/BotFather' },
            ],
          ],
        }
      );
      return;
    }

    if (text === '/cancel') {
      runtime.pendingOwnerAction.delete(chatId);
      await this.sendTelegramMessage(runtime.token, chatId, '✅ অপারেশন বাতিল করা হয়েছে।');
      return;
    }

    // Handle pending owner action (@BotFather setMyName / setMyDescription)
    const pending = runtime.pendingOwnerAction.get(chatId);
    if (pending && text && !text.startsWith('/')) {
      runtime.pendingOwnerAction.delete(chatId);
      if (pending === 'AWAITING_NAME') {
        const upd = await this.updateBotFatherName(runtime.botId, text);
        await this.sendTelegramMessage(runtime.token, chatId, upd.message);
        return;
      }
      if (pending === 'AWAITING_DESC') {
        try {
          const r = await fetch(`${TELEGRAM_API_BASE}/bot${runtime.token}/setMyDescription`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ description: text.slice(0, 512) }),
          });
          const j = await r.json();
          await this.sendTelegramMessage(
            runtime.token,
            chatId,
            j?.ok
              ? `✅ @BotFather-এ বটের Description আপডেট হয়েছে!`
              : `❌ আপডেট ব্যর্থ: ${escapeHtml(j?.description || 'Error')}`
          );
        } catch (err: any) {
          await this.sendTelegramMessage(runtime.token, chatId, `❌ ত্রুটি: ${escapeHtml(err?.message)}`);
        }
        return;
      }
    }

    if (text === '/myid') {
      await this.sendTelegramMessage(
        runtime.token,
        chatId,
        `🆔 আপনার Telegram Chat ID: <code>${escapeHtml(chatId)}</code>`
      );
      return;
    }

    if (text === '/status' || text === '/botfather') {
      await this.sendOwnerPanel(runtime, chatId);
      return;
    }

    if (text === '/start' || text.startsWith('/start ')) {
      // Auto-link first /start user if no owner linked yet
      if (!runtime.ownerChatId) {
        runtime.ownerChatId = chatId;
        runtime.ownerLabel = senderName;
        this.vault.defaultOwnerChatId = chatId;
        this.vault.defaultOwnerLabel = senderName;
        this.syncRuntimeToVault(runtime);
      }

      if (runtime.ownerChatId === chatId) {
        await this.sendOwnerPanel(runtime, chatId);
      } else {
        await this.sendTelegramMessage(
          runtime.token,
          chatId,
          `👋 <b>স্বাগতম ${escapeHtml(senderName)}!</b>\n\n` +
            `🤖 আপনি <b>${escapeHtml(runtime.profile.first_name)}</b> (@${escapeHtml(runtime.profile.username)}) বটের সাথে যুক্ত হয়েছেন।\n` +
            `আপনি এখানে যেকোনো মেসেজ পাঠালে তা সরাসরি বটের অ্যাডমিনের কাছে পৌঁছে যাবে।`
        );
      }
      return;
    }

    // Direct owner command: /setname New Name
    if (text.startsWith('/setname ') && runtime.ownerChatId === chatId) {
      const nextName = text.slice('/setname '.length).trim();
      const upd = await this.updateBotFatherName(runtime.botId, nextName);
      await this.sendTelegramMessage(runtime.token, chatId, upd.message);
      return;
    }

    // Forward messages from other users straight to owner's Telegram!
    if (runtime.ownerChatId && chatId !== runtime.ownerChatId) {
      const previewText = text || (msg.caption ? `[মিডিয়া] ${msg.caption}` : '[মেসেজ/ফাইল]');
      await this.sendTelegramMessage(
        runtime.token,
        runtime.ownerChatId,
        `📩 <b>নতুন বটে মেসেজ এসেছে (@${escapeHtml(runtime.profile.username)})</b>\n` +
          `👤 প্রেরক: ${escapeHtml(senderName)} (<code>${escapeHtml(chatId)}</code>)\n` +
          `💬 বার্তা: ${escapeHtml(previewText)}`
      );
      await this.sendTelegramMessage(
        runtime.token,
        chatId,
        '✅ আপনার বার্তা বটের মালিকের টেলিগ্রামে পাঠানো হয়েছে!'
      );
    } else if (runtime.ownerChatId === chatId && text) {
      await this.sendTelegramMessage(
        runtime.token,
        chatId,
        `🤖 <b>${escapeHtml(runtime.profile.first_name)} (@${escapeHtml(runtime.profile.username)})</b> সচল আছে।\n\nকমান্ড: /status · /botfather · /myid`
      );
    }
  }

  private async sendOwnerPanel(runtime: RuntimeBotSession, chatId: string) {
    const isOwner = runtime.ownerChatId === chatId;
    await this.sendTelegramMessage(
      runtime.token,
      chatId,
      `🤖 <b>${escapeHtml(runtime.profile.first_name)}</b> (@${escapeHtml(runtime.profile.username)})\n` +
        `📡 স্ট্যাটাস: <b>Connected & Live</b>\n` +
        `🆔 Bot ID: <code>${escapeHtml(runtime.botId)}</code>` +
        (isOwner ? `\n👑 Owner Linked: <b>হ্যাঁ</b>` : ''),
      isOwner
        ? {
            inline_keyboard: [
              [
                { text: '✏️ @BotFather নাম পরিবর্তন', callback_data: 'ext_rename' },
                { text: '📝 Description সেট করুন', callback_data: 'ext_desc' },
              ],
              [{ text: '🤖 @BotFather-এ যান', url: 'https://t.me/BotFather' }],
            ],
          }
        : undefined
    );
  }

  public async connectNewBot(
    rawToken: string,
    ownerChatIdInput?: string
  ): Promise<{
    success: boolean;
    message: string;
    data: SafeConnectStatusPayload;
  }> {
    const trimmed = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!trimmed) {
      return {
        success: false,
        message: 'অনুগ্রহ করে @BotFather থেকে পাওয়া বৈধ Telegram Bot Token লিখুন।',
        data: this.getStatus(),
      };
    }

    if (!/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
      return {
        success: false,
        message: 'ভুল Bot Token ফরম্যাট! অনুগ্রহ করে @BotFather থেকে পাওয়া সঠিক টোকেন দিন।',
        data: this.getStatus(),
      };
    }

    try {
      const meRes = await fetch(`${TELEGRAM_API_BASE}/bot${trimmed}/getMe`);
      const meJson = await meRes.json();

      if (!meRes.ok || !meJson?.ok || !meJson?.result) {
        return {
          success: false,
          message: `ভুল Bot Token! টেলিগ্রাম API ত্রুটি: ${meJson?.description || 'Unauthorized'}`,
          data: this.getStatus(),
        };
      }

      const profile = meJson.result as TelegramBotProfile;
      const botId = String(profile.id);

      // Stop previous runtime for same botId if reconnecting
      const existing = this.runtimes.get(botId);
      if (existing) {
        this.stopPolling(existing);
      }

      const cleanOwnerChatId =
        (ownerChatIdInput || '').trim() ||
        existing?.ownerChatId ||
        this.vault.defaultOwnerChatId ||
        undefined;

      if (cleanOwnerChatId) {
        this.vault.defaultOwnerChatId = cleanOwnerChatId;
      }

      const runtime: RuntimeBotSession = {
        botId,
        token: trimmed,
        profile,
        linkSecret: existing?.linkSecret || crypto.randomBytes(6).toString('hex'),
        ownerChatId: cleanOwnerChatId,
        ownerLabel: existing?.ownerLabel || this.vault.defaultOwnerLabel,
        connectedAt: new Date().toISOString(),
        isPolling: false,
        pollGeneration: 0,
        lastUpdateId: 0,
        processedUpdateIds: new Set<number>(),
        abortController: null,
        pendingOwnerAction: new Map(),
      };

      await this.syncExternalBotCommands(trimmed);
      this.runtimes.set(botId, runtime);
      this.startPolling(runtime);
      this.syncRuntimeToVault(runtime);

      // If user already linked their Telegram Chat ID earlier, notify them immediately in Telegram!
      if (runtime.ownerChatId) {
        await this.sendTelegramMessage(
          runtime.token,
          runtime.ownerChatId,
          `🎉 <b>আপনার আরেক মোবাইলের নতুন বট টেলিগ্রামে যুক্ত হয়েছে!</b>\n\n` +
            `🤖 <b>Bot Name:</b> ${escapeHtml(profile.first_name)}\n` +
            `🔗 <b>Username:</b> @${escapeHtml(profile.username)}\n` +
            `🆔 <b>Bot ID:</b> <code>${escapeHtml(botId)}</code>`,
          {
            inline_keyboard: [
              [
                { text: '✏️ @BotFather নাম পরিবর্তন', callback_data: 'ext_rename' },
                { text: '📝 Description সেট করুন', callback_data: 'ext_desc' },
              ],
              [{ text: '🤖 @BotFather খুলুন', url: 'https://t.me/BotFather' }],
            ],
          }
        );
      }

      return {
        success: true,
        message: `নতুন বট "${profile.first_name}" (@${profile.username}) সফলভাবে Connected হয়েছে!`,
        data: this.getStatus(),
      };
    } catch (err: any) {
      return {
        success: false,
        message: `টেলিগ্রাম API-এর সাথে সংযোগ করতে সমস্যা হয়েছে: ${err?.message || 'Network Error'}`,
        data: this.getStatus(),
      };
    }
  }

  public async updateBotFatherName(
    botId: string,
    newName: string
  ): Promise<{ success: boolean; message: string; data: SafeConnectStatusPayload }> {
    const runtime = this.runtimes.get(String(botId));
    const cleanName = String(newName || '').trim().slice(0, 64);
    if (!runtime) {
      return { success: false, message: 'বটটি সংযুক্ত নেই।', data: this.getStatus() };
    }
    if (!cleanName) {
      return { success: false, message: 'নতুন নাম ফাঁকা রাখা যাবে না।', data: this.getStatus() };
    }

    try {
      const res = await fetch(`${TELEGRAM_API_BASE}/bot${runtime.token}/setMyName`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName }),
      });
      const json = await res.json();
      if (!json?.ok) {
        return {
          success: false,
          message: `@BotFather নাম পরিবর্তন ব্যর্থ: ${json?.description || 'Error'}`,
          data: this.getStatus(),
        };
      }
      runtime.profile.first_name = cleanName;
      this.syncRuntimeToVault(runtime);
      return {
        success: true,
        message: `✅ @BotFather-এ বটের নাম "${cleanName}" হিসেবে আপডেট হয়েছে!`,
        data: this.getStatus(),
      };
    } catch (err: any) {
      return {
        success: false,
        message: `ত্রুটি: ${err?.message || 'Network error'}`,
        data: this.getStatus(),
      };
    }
  }

  public async disconnectBot(botId?: string): Promise<{
    success: boolean;
    message: string;
    data: SafeConnectStatusPayload;
  }> {
    const targetIds =
      botId && botId !== 'all' ? [String(botId)] : Array.from(this.runtimes.keys());

    for (const id of targetIds) {
      const runtime = this.runtimes.get(id);
      if (runtime) {
        const tok = runtime.token;
        this.stopPolling(runtime);
        if (tok) {
          try {
            await fetch(`${TELEGRAM_API_BASE}/bot${tok}/deleteWebhook`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ drop_pending_updates: false }),
            });
          } catch {}
        }
        runtime.token = '';
        this.runtimes.delete(id);
      }
    }

    if (!botId || botId === 'all') {
      this.vault.bots = [];
    } else {
      this.vault.bots = this.vault.bots.filter((b) => b.botId !== String(botId));
    }
    this.saveVault();

    return {
      success: true,
      message:
        !botId || botId === 'all'
          ? 'সব নতুন Telegram Bot সংযোগ নিরাপদে Disconnect করা হয়েছে।'
          : 'Telegram Bot সংযোগ নিরাপদে Disconnect করা হয়েছে।',
      data: this.getStatus(),
    };
  }
}

export const customBotConnectorService = new CustomBotConnectorService();
