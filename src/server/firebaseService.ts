import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocs,
  collection,
  deleteDoc,
  query,
  limit,
  setLogLevel,
  Firestore,
} from 'firebase/firestore/lite';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export function hashAdminPassword(password: string): string {
  const salt = 'sksakib_secure_salt_1616';
  return crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
}

export interface DbAdminSettings {
  siteName: string;
  adminName: string;
  adminEmail: string;
  adminPasswordHash: string;
  logoUrl: string;
  logoDataUrl?: string;
  logoHidden?: boolean;
  loginAttemptLimit: number;
  otpExpiryMinutes: number;
  sessionTimeoutMinutes: number;
  googleSiteVerification?: string;
  seoDescription?: string;
  siteTagline?: string;
  announcementBanner?: string;
  announcementType?: 'emerald' | 'cyan' | 'amber' | 'rose';
  themeAccent?: 'emerald' | 'cyan' | 'blue' | 'purple' | 'amber' | 'rose';
  footerText?: string;
  customSectionTitle?: string;
  customSectionHtml?: string;
  customCss?: string;
  siteColorHex?: string;
  siteColorName?: string;
  siteColorId?: number;
  siteLanguage?: 'bn' | 'en';
  passwordCustomized?: boolean;
  updatedAt: string;
}

export interface DbUser {
  userId: string;
  chatId: string;
  username?: string;
  firstName?: string;
  email?: string;
  status?: 'active' | 'blocked';
  isBlocked?: boolean;
  buildCount: number;
  lastActive: string;
  createdAt: string;
}

export interface DbConversion {
  id: string;
  appName: string;
  siteUrl?: string;
  fileName: string;
  fileSize: number;
  userId: string;
  status: 'completed' | 'failed' | 'building';
  createdAt: string;
}

export interface DbBotConfig {
  botName: string;
  defaultAppName: string;
  status: 'running' | 'stopped' | 'paused' | 'restarting';
  mode: 'polling' | 'webhook';
  maintenanceMode: boolean;
  maintenanceMessage?: string;
  customIconPath?: string;
  webhookUrl?: string;
  updatedAt: string;
}

export interface DbSystemLog {
  id: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  source: string;
  timestamp: string;
}

export interface DbHostedSite {
  id: string;
  name: string;
  originalFileName: string;
  slug: string;
  shortCode: string;
  liveUrl: string;
  customUrl: string;
  shortUrl: string;
  cloudflareUrl?: string;
  cloudflareProjectName?: string;
  cloudflareDeploymentId?: string;
  hostingProvider: 'server' | 'cloudflare' | 'cloudflare+server';
  status: 'live' | 'deploying' | 'error';
  errorMessage?: string;
  fileCount: number;
  totalSizeBytes: number;
  files?: string[];
  visits: number;
  createdAt: string;
  updatedAt: string;
}

class FirebaseService {
  private db: Firestore | null = null;
  private isConnected: boolean = false;
  private quotaExceeded: boolean = false;
  private fallbackUsers = new Map<string, DbUser>();
  private fallbackConversions = new Map<string, DbConversion>();
  private fallbackHostedSites = new Map<string, DbHostedSite>();
  private fallbackLogs: DbSystemLog[] = [];
  private fallbackConfig: DbBotConfig = {
    botName: 'APK Converter Bot',
    defaultAppName: 'My Web App',
    status: 'running',
    mode: 'polling',
    maintenanceMode: false,
    maintenanceMessage: 'বটটি সাময়িক রক্ষণাবেক্ষণের জন্য বন্ধ আছে। কিছুক্ষণের মধ্যে আবার চেষ্টা করুন।',
    updatedAt: new Date().toISOString(),
  };

  private quotaStateFile = path.resolve(process.cwd(), 'hosted_sites/.firestore_quota_state.json');
  private adminSettingsLocalFile = path.resolve(process.cwd(), 'hosted_sites/.admin_settings_local.json');

  constructor() {
    this.loadQuotaState();
    this.loadLocalAdminSettings();
    this.init();
  }

  private loadQuotaState() {
    try {
      if (fs.existsSync(this.quotaStateFile)) {
        const raw = JSON.parse(fs.readFileSync(this.quotaStateFile, 'utf8'));
        if (raw?.quotaExceededUntil && Date.now() < Number(raw.quotaExceededUntil)) {
          this.quotaExceeded = true;
        } else {
          fs.unlinkSync(this.quotaStateFile);
        }
      }
    } catch {}
  }

  private persistQuotaState() {
    try {
      const dir = path.dirname(this.quotaStateFile);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      // Pause Firestore writes until next UTC day boundary (or max 12 hours)
      const now = new Date();
      const nextUtcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5, 0);
      fs.writeFileSync(
        this.quotaStateFile,
        JSON.stringify({ quotaExceededUntil: nextUtcMidnight, markedAt: now.toISOString() }),
        'utf8'
      );
    } catch {}
  }

  private init() {
    try {
      const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(configPath)) {
        console.warn('⚠️ firebase-applet-config.json পাওয়া যায়নি, লোকাল মেমোরি মোড ব্যবহৃত হবে।');
        return;
      }

      const configRaw = fs.readFileSync(configPath, 'utf8');
      const firebaseConfig = JSON.parse(configRaw);

      setLogLevel('silent');
      const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
      this.db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
      this.isConnected = true;
      console.log('🔥 Firebase Firestore (REST) সফলভাবে সংযুক্ত হয়েছে! (Database ID:', firebaseConfig.firestoreDatabaseId, ')');

      // Validate Firestore connection on startup
      getDoc(doc(this.db, 'bot_config', 'global')).catch((err: any) => {
        if (err?.message?.includes('client is offline')) {
          console.error('Please check your Firebase configuration.');
        }
      });
    } catch (err: any) {
      console.warn('⚠️ Firebase ইনিশিয়ালাইজেশন সতর্কবার্তা:', err.message);
      this.isConnected = false;
    }
  }

  public getStatus() {
    return {
      connected: this.isConnected,
      quotaExceeded: this.quotaExceeded,
      fallbackMode: !this.isConnected || this.quotaExceeded,
      totalUsersCached: this.fallbackUsers.size,
      totalConversionsCached: this.fallbackConversions.size,
    };
  }

  private handleWriteError(context: string, err: any) {
    const msg = err?.message || String(err);
    if (
      err?.code === 'resource-exhausted' ||
      msg.includes('Quota limit exceeded') ||
      msg.includes('Quota exceeded')
    ) {
      if (!this.quotaExceeded) {
        this.quotaExceeded = true;
        this.persistQuotaState();
        console.warn(
          '⚠️ Firestore daily free write quota reached. Switching writes to local persistence until daily quota resets.'
        );
      }
      return;
    }
    console.warn(`⚠️ ${context}:`, msg);
  }

  // --- Bot Config ---
  public async getBotConfig(): Promise<DbBotConfig> {
    if (this.db) {
      try {
        const configDoc = await getDoc(doc(this.db, 'bot_config', 'global'));
        if (configDoc.exists()) {
          const data = configDoc.data() as DbBotConfig;
          this.fallbackConfig = { ...this.fallbackConfig, ...data };
          return this.fallbackConfig;
        }
      } catch (err: any) {
        console.error('Firestore Config Load Error:', err.message);
      }
    }
    return this.fallbackConfig;
  }

  public async updateBotConfig(partial: Partial<DbBotConfig>): Promise<DbBotConfig> {
    this.fallbackConfig = {
      ...this.fallbackConfig,
      ...partial,
      updatedAt: new Date().toISOString(),
    };

    if (this.db && !this.quotaExceeded) {
      try {
        await setDoc(doc(this.db, 'bot_config', 'global'), this.fallbackConfig, { merge: true });
      } catch (err: any) {
        this.handleWriteError('Firestore Config Save', err);
      }
    }

    return this.fallbackConfig;
  }

  // --- Telegram User Tracking ---
  public async trackUser(userData: {
    userId: string | number;
    chatId: string | number;
    username?: string;
    firstName?: string;
    incrementBuild?: boolean;
  }): Promise<DbUser> {
    const uid = String(userData.userId);
    const existing = this.fallbackUsers.get(uid);

    const user: DbUser = {
      userId: uid,
      chatId: String(userData.chatId),
      username: userData.username || existing?.username || '',
      firstName: userData.firstName || existing?.firstName || '',
      buildCount: (existing?.buildCount || 0) + (userData.incrementBuild ? 1 : 0),
      lastActive: new Date().toISOString(),
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    this.fallbackUsers.set(uid, user);

    if (this.db && !this.quotaExceeded) {
      try {
        await setDoc(doc(this.db, 'users', uid), user, { merge: true });
      } catch (err: any) {
        this.handleWriteError('Firestore User Save', err);
      }
    }

    return user;
  }

  public async updateUserStatus(userId: string, status: 'active' | 'blocked'): Promise<DbUser | null> {
    const uid = String(userId);
    const existing = this.fallbackUsers.get(uid);
    const isBlocked = status === 'blocked';

    const updated: DbUser = {
      userId: uid,
      chatId: existing?.chatId || uid,
      username: existing?.username || '',
      firstName: existing?.firstName || '',
      email: existing?.email || `${uid}@telegram.org`,
      status,
      isBlocked,
      buildCount: existing?.buildCount || 0,
      lastActive: existing?.lastActive || new Date().toISOString(),
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    this.fallbackUsers.set(uid, updated);

    if (this.db && !this.quotaExceeded) {
      try {
        await setDoc(doc(this.db, 'users', uid), { status, isBlocked }, { merge: true });
      } catch (err: any) {
        this.handleWriteError('Firestore User Status Update', err);
      }
    }

    return updated;
  }

  public async getAllUsers(): Promise<DbUser[]> {
    if (this.db) {
      try {
        const q = query(collection(this.db, 'users'), limit(200));
        const snap = await getDocs(q);
        const list: DbUser[] = [];
        snap.forEach((d) => list.push(d.data() as DbUser));
        if (list.length > 0) {
          list.forEach((u) => this.fallbackUsers.set(u.userId, u));
          return list.sort((a, b) => new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime());
        }
      } catch (err: any) {
        console.warn('⚠️ Firestore Get Users:', err.message);
      }
    }
    return Array.from(this.fallbackUsers.values()).sort(
      (a, b) => new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime()
    );
  }

  // --- Conversion Tracking ---
  public async recordConversion(conv: DbConversion): Promise<void> {
    this.fallbackConversions.set(conv.id, conv);

    if (this.db && !this.quotaExceeded) {
      try {
        await setDoc(doc(this.db, 'conversions', conv.id), conv);
      } catch (err: any) {
        this.handleWriteError('Firestore Conversion Save', err);
      }
    }
  }

  public async getAllConversions(): Promise<DbConversion[]> {
    if (this.db) {
      try {
        const q = query(collection(this.db, 'conversions'), limit(200));
        const snap = await getDocs(q);
        const list: DbConversion[] = [];
        snap.forEach((d) => list.push(d.data() as DbConversion));
        if (list.length > 0) {
          list.forEach((c) => this.fallbackConversions.set(c.id, c));
          return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }
      } catch (err: any) {
        console.warn('⚠️ Firestore Get Conversions:', err.message);
      }
    }
    return Array.from(this.fallbackConversions.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public async deleteConversion(id: string): Promise<boolean> {
    this.fallbackConversions.delete(id);

    if (this.db && !this.quotaExceeded) {
      try {
        await deleteDoc(doc(this.db, 'conversions', id));
        return true;
      } catch (err: any) {
        this.handleWriteError('Firestore Conversion Delete', err);
      }
    }
    return true;
  }

  // --- System & Audit Logging ---
  public async log(level: 'info' | 'warn' | 'error', message: string, source: string = 'backend'): Promise<void> {
    const entry: DbSystemLog = {
      id: Math.random().toString(36).substring(2, 11),
      level,
      message,
      source,
      timestamp: new Date().toISOString(),
    };

    this.fallbackLogs.unshift(entry);
    if (this.fallbackLogs.length > 300) {
      this.fallbackLogs.pop();
    }

    if (this.db && !this.quotaExceeded && level === 'error') {
      try {
        await setDoc(doc(this.db, 'logs', entry.id), entry);
      } catch (err: any) {
        this.handleWriteError('Firestore Log Save', err);
      }
    }
  }

  public getRecentLogs(limitCount = 100): DbSystemLog[] {
    return this.fallbackLogs.slice(0, limitCount);
  }

  // --- Hosted Websites & Custom Links ---
  public async saveHostedSite(site: DbHostedSite): Promise<void> {
    this.fallbackHostedSites.set(site.id, site);

    if (this.db && !this.quotaExceeded) {
      try {
        // Strip undefined fields for Firestore compatibility
        const cleanDoc: Record<string, any> = {};
        for (const [k, v] of Object.entries(site)) {
          if (v !== undefined) {
            cleanDoc[k] = v;
          }
        }
        await setDoc(doc(this.db, 'hosted_sites', site.id), cleanDoc, { merge: true });
      } catch (err: any) {
        this.handleWriteError('Firestore HostedSite Save', err);
      }
    }
  }

  public async getAllHostedSites(): Promise<DbHostedSite[]> {
    if (this.db) {
      try {
        const q = query(collection(this.db, 'hosted_sites'), limit(200));
        const snap = await getDocs(q);
        const list: DbHostedSite[] = [];
        snap.forEach((d) => list.push(d.data() as DbHostedSite));
        if (list.length > 0) {
          list.forEach((s) => this.fallbackHostedSites.set(s.id, s));
          return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }
      } catch (err: any) {
        console.warn('⚠️ Firestore Get HostedSites:', err.message);
      }
    }
    return Array.from(this.fallbackHostedSites.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public async deleteHostedSite(id: string): Promise<boolean> {
    this.fallbackHostedSites.delete(id);

    if (this.db && !this.quotaExceeded) {
      try {
        await deleteDoc(doc(this.db, 'hosted_sites', id));
        return true;
      } catch (err: any) {
        this.handleWriteError('Firestore HostedSite Delete', err);
      }
    }
    return true;
  }

  // --- Admin Settings & Security ---
  private fallbackAdminSettings: DbAdminSettings = {
    siteName: 'APK Converter Bot Studio',
    adminName: 'SK SAKIB',
    adminEmail: 'sk.sakibpro1@gmail.com',
    adminPasswordHash: hashAdminPassword('admin123456'),
    logoUrl: '/assets/default-app-icon.png',
    logoDataUrl: '',
    logoHidden: false,
    loginAttemptLimit: 5,
    otpExpiryMinutes: 5,
    sessionTimeoutMinutes: 60,
    googleSiteVerification: '',
    seoDescription: '',
    siteTagline: '',
    announcementBanner: '',
    announcementType: 'emerald',
    themeAccent: 'emerald',
    footerText: '',
    customSectionTitle: '',
    customSectionHtml: '',
    customCss: '',
    siteColorHex: '',
    siteColorName: '',
    siteColorId: 0,
    siteLanguage: 'bn',
    passwordCustomized: false,
    updatedAt: '',
  };

  private loadLocalAdminSettings() {
    try {
      if (fs.existsSync(this.adminSettingsLocalFile)) {
        const raw = JSON.parse(fs.readFileSync(this.adminSettingsLocalFile, 'utf8'));
        if (raw && typeof raw === 'object') {
          this.fallbackAdminSettings = {
            ...this.fallbackAdminSettings,
            ...raw,
          };
        }
      }
    } catch {}
  }

  private persistLocalAdminSettings() {
    try {
      const dir = path.dirname(this.adminSettingsLocalFile);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.adminSettingsLocalFile, JSON.stringify(this.fallbackAdminSettings, null, 2), 'utf8');
    } catch {}
  }

  public async getAdminSettings(): Promise<DbAdminSettings> {
    if (this.db) {
      try {
        const docSnap = await getDoc(doc(this.db, 'admin_settings', 'global'));
        if (docSnap.exists()) {
          const data = docSnap.data() as DbAdminSettings;
          const localTime = this.fallbackAdminSettings.updatedAt
            ? Date.parse(this.fallbackAdminSettings.updatedAt) || 0
            : 0;
          const remoteTime = data.updatedAt ? Date.parse(data.updatedAt) || 0 : 0;

          if (!localTime || remoteTime >= localTime) {
            this.fallbackAdminSettings = {
              ...this.fallbackAdminSettings,
              ...data,
            };
            this.persistLocalAdminSettings();
          }
          return this.fallbackAdminSettings;
        }
      } catch (err: any) {
        console.warn('⚠️ Firestore Admin Settings Load:', err.message);
      }
    }
    return this.fallbackAdminSettings;
  }

  public async updateAdminSettings(partial: Partial<DbAdminSettings>): Promise<DbAdminSettings> {
    this.fallbackAdminSettings = {
      ...this.fallbackAdminSettings,
      ...partial,
      updatedAt: new Date().toISOString(),
    };
    this.persistLocalAdminSettings();

    if (this.db && !this.quotaExceeded) {
      try {
        const cleanDoc: Record<string, any> = {};
        for (const [k, v] of Object.entries(this.fallbackAdminSettings)) {
          if (v !== undefined) {
            cleanDoc[k] = v;
          }
        }
        await setDoc(doc(this.db, 'admin_settings', 'global'), cleanDoc, { merge: true });
      } catch (err: any) {
        this.handleWriteError('Firestore Admin Settings Save', err);
      }
    }

    return this.fallbackAdminSettings;
  }
}

export const firebaseService = new FirebaseService();
