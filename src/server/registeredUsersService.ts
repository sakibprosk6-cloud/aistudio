import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface EncryptedSecret {
  iv: string;
  tag: string;
  data: string;
}

export interface RegisteredUserRecord {
  uid: string;
  emailNormalized: string;
  email: string;
  displayName: string;
  photoURL: string;
  provider: 'google.com';
  status: 'active' | 'blocked';
  loginCount: number;
  welcomeEmailSent?: boolean;
  welcomeEmailSentAt?: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface SafeRegisteredUserDto {
  userId: string;
  uid: string;
  authType: 'gmail';
  firstName: string;
  displayName: string;
  email: string;
  photoURL: string;
  username: string;
  provider: 'google.com';
  status: 'active' | 'blocked';
  isBlocked: boolean;
  loginCount: number;
  buildCount: number;
  welcomeEmailSent?: boolean;
  welcomeEmailSentAt?: string;
  createdAt: string;
  lastLoginAt: string;
  lastActive: string;
}

interface StoredUsersVault {
  encryptedPayload: EncryptedSecret;
  updatedAt: string;
}

interface DecryptedUsersPayload {
  users: RegisteredUserRecord[];
}

export class RegisteredUsersService {
  private workspaceDir = path.resolve(process.cwd(), 'workspace');
  private vaultFile = path.join(this.workspaceDir, 'registered_users_vault.json');
  private keyFile = path.join(this.workspaceDir, '.vault_key');
  private firebaseConfigFile = path.resolve(process.cwd(), 'firebase-applet-config.json');
  private usersByUid = new Map<string, RegisteredUserRecord>();
  private uidByEmail = new Map<string, string>();

  constructor() {
    this.ensureDir();
    this.loadFromVault();
  }

  private ensureDir() {
    try {
      if (!fs.existsSync(this.workspaceDir)) {
        fs.mkdirSync(this.workspaceDir, { recursive: true, mode: 0o700 });
      }
    } catch {}
  }

  private getOrCreateMasterKey(): Buffer {
    this.ensureDir();
    const envSecret = (process.env.BOT_VAULT_SECRET || process.env.SESSION_SECRET || '').trim();
    if (envSecret.length >= 16) {
      return crypto.createHash('sha256').update(envSecret).digest();
    }

    try {
      if (fs.existsSync(this.keyFile)) {
        const hex = fs.readFileSync(this.keyFile, 'utf8').trim();
        if (/^[a-f0-9]{64}$/i.test(hex)) {
          return Buffer.from(hex, 'hex');
        }
      }
      const generated = crypto.randomBytes(32);
      fs.writeFileSync(this.keyFile, generated.toString('hex'), { mode: 0o600 });
      return generated;
    } catch {
      return crypto.createHash('sha256').update(process.cwd()).digest();
    }
  }

  private encryptText(plain: string): EncryptedSecret {
    const key = this.getOrCreateMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: encrypted.toString('hex'),
    };
  }

  private decryptText(secret: EncryptedSecret): string {
    const key = this.getOrCreateMasterKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(secret.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(secret.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(secret.data, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  private loadFromVault() {
    try {
      if (!fs.existsSync(this.vaultFile)) return;
      const raw = JSON.parse(fs.readFileSync(this.vaultFile, 'utf8')) as StoredUsersVault;
      if (!raw?.encryptedPayload?.data) return;
      const decoded = JSON.parse(this.decryptText(raw.encryptedPayload)) as DecryptedUsersPayload;
      if (!Array.isArray(decoded?.users)) return;

      this.usersByUid.clear();
      this.uidByEmail.clear();
      for (const u of decoded.users) {
        if (!u?.uid || !u?.email) continue;
        const emailNorm = u.email.trim().toLowerCase();
        // Enforce 1 unique account per Gmail
        if (this.uidByEmail.has(emailNorm)) continue;
        this.usersByUid.set(u.uid, { ...u, emailNormalized: emailNorm });
        this.uidByEmail.set(emailNorm, u.uid);
      }
    } catch (err: any) {
      console.warn('⚠️ Registered users vault load warning:', err?.message || err);
      try {
        this.saveVault();
      } catch {}
    }
  }

  private saveVault() {
    try {
      this.ensureDir();
      const payload: DecryptedUsersPayload = {
        users: Array.from(this.usersByUid.values()),
      };
      const stored: StoredUsersVault = {
        encryptedPayload: this.encryptText(JSON.stringify(payload)),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(this.vaultFile, JSON.stringify(stored, null, 2), { mode: 0o600 });
    } catch (err: any) {
      console.warn('⚠️ Registered users vault save warning:', err?.message || err);
    }
  }

  private getFirebaseApiKey(): string {
    try {
      if (fs.existsSync(this.firebaseConfigFile)) {
        const cfg = JSON.parse(fs.readFileSync(this.firebaseConfigFile, 'utf8'));
        return String(cfg.apiKey || '').trim();
      }
    } catch {}
    return '';
  }

  private toDto(rec: RegisteredUserRecord): SafeRegisteredUserDto {
    return {
      userId: rec.uid,
      uid: rec.uid,
      authType: 'gmail',
      firstName: rec.displayName,
      displayName: rec.displayName,
      email: rec.email,
      photoURL: rec.photoURL,
      username: rec.email.split('@')[0] || '',
      provider: 'google.com',
      status: rec.status,
      isBlocked: rec.status === 'blocked',
      loginCount: rec.loginCount,
      buildCount: rec.loginCount,
      welcomeEmailSent: Boolean(rec.welcomeEmailSent),
      welcomeEmailSentAt: rec.welcomeEmailSentAt || '',
      createdAt: rec.createdAt,
      lastLoginAt: rec.lastLoginAt,
      lastActive: rec.lastLoginAt,
    };
  }

  public async verifyFirebaseIdToken(idToken: string): Promise<{
    uid: string;
    email: string;
    emailVerified: boolean;
  } | null> {
    const cleanToken = String(idToken || '').trim();
    if (!cleanToken) return null;
    const apiKey = this.getFirebaseApiKey();
    if (!apiKey) return null;

    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: cleanToken }),
        }
      );
      const lookupJson = (await lookupRes.json().catch(() => null)) as any;
      if (!lookupRes.ok || !Array.isArray(lookupJson?.users) || lookupJson.users.length === 0) {
        return null;
      }
      const fbUser = lookupJson.users[0];
      const uid = String(fbUser.localId || '').trim();
      const email = String(fbUser.email || '').trim().toLowerCase();
      if (!uid || !email) return null;
      return {
        uid,
        email,
        emailVerified: fbUser.emailVerified !== false,
      };
    } catch {
      return null;
    }
  }

  public async verifyAndUpsertFirebaseSession(idToken: string): Promise<{
    isNewUser: boolean;
    user: SafeRegisteredUserDto;
  }> {
    const cleanToken = String(idToken || '').trim();
    if (!cleanToken) {
      throw new Error('Firebase Auth ID টোকেন পাওয়া যায়নি।');
    }

    const apiKey = this.getFirebaseApiKey();
    if (!apiKey) {
      throw new Error('Firebase কনফিগারেশন পাওয়া যায়নি।');
    }

    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: cleanToken }),
      }
    );

    const lookupJson = (await lookupRes.json().catch(() => null)) as any;
    if (!lookupRes.ok || !Array.isArray(lookupJson?.users) || lookupJson.users.length === 0) {
      const errMsg = lookupJson?.error?.message || 'Firebase সেশন যাচাই করা যায়নি।';
      throw new Error(`Google Authentication যাচাই ব্যর্থ: ${errMsg}`);
    }

    const fbUser = lookupJson.users[0];
    const uid = String(fbUser.localId || '').trim();
    const emailRaw = String(fbUser.email || '').trim();
    const emailNorm = emailRaw.toLowerCase();

    if (!uid || !emailRaw) {
      throw new Error('Google অ্যাকাউন্ট থেকে ইমেইল পাওয়া যায়নি।');
    }

    const now = new Date().toISOString();
    const displayName =
      String(fbUser.displayName || '').trim() ||
      emailRaw.split('@')[0] ||
      'Google User';
    const photoURL = String(fbUser.photoUrl || '').trim();

    // Enforce single account per Gmail address (even across UID check)
    const existingUidByEmail = this.uidByEmail.get(emailNorm);
    const existing =
      this.usersByUid.get(uid) ||
      (existingUidByEmail ? this.usersByUid.get(existingUidByEmail) : undefined);

    if (existing) {
      const updated: RegisteredUserRecord = {
        ...existing,
        uid: existing.uid,
        email: emailRaw,
        emailNormalized: emailNorm,
        displayName: displayName || existing.displayName,
        photoURL: photoURL || existing.photoURL,
        loginCount: (existing.loginCount || 0) + 1,
        lastLoginAt: now,
      };
      this.usersByUid.set(updated.uid, updated);
      this.uidByEmail.set(emailNorm, updated.uid);
      this.saveVault();

      return {
        isNewUser: false,
        user: this.toDto(updated),
      };
    }

    const created: RegisteredUserRecord = {
      uid,
      emailNormalized: emailNorm,
      email: emailRaw,
      displayName,
      photoURL,
      provider: 'google.com',
      status: 'active',
      loginCount: 1,
      createdAt: now,
      lastLoginAt: now,
    };
    this.usersByUid.set(uid, created);
    this.uidByEmail.set(emailNorm, uid);
    this.saveVault();

    return {
      isNewUser: true,
      user: this.toDto(created),
    };
  }

  public getAllUsers(): SafeRegisteredUserDto[] {
    return Array.from(this.usersByUid.values())
      .map((u) => this.toDto(u))
      .sort((a, b) => new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime());
  }

  public hasUser(userId: string): boolean {
    return this.usersByUid.has(String(userId));
  }

  public updateUserStatus(userId: string, status: 'active' | 'blocked'): SafeRegisteredUserDto | null {
    const rec = this.usersByUid.get(String(userId));
    if (!rec) return null;
    const updated: RegisteredUserRecord = {
      ...rec,
      status,
    };
    this.usersByUid.set(updated.uid, updated);
    this.saveVault();
    return this.toDto(updated);
  }

  public deleteUser(userId: string): boolean {
    const uid = String(userId);
    const rec = this.usersByUid.get(uid);
    if (!rec) return false;
    this.usersByUid.delete(uid);
    if (rec.emailNormalized && this.uidByEmail.get(rec.emailNormalized) === uid) {
      this.uidByEmail.delete(rec.emailNormalized);
    }
    this.saveVault();
    return true;
  }

  public getUserByUid(userId: string): SafeRegisteredUserDto | null {
    const rec = this.usersByUid.get(String(userId));
    if (!rec) return null;
    return this.toDto(rec);
  }

  public recordWelcomeEmailSent(userId: string): SafeRegisteredUserDto | null {
    const rec = this.usersByUid.get(String(userId));
    if (!rec) return null;
    const updated: RegisteredUserRecord = {
      ...rec,
      welcomeEmailSent: true,
      welcomeEmailSentAt: new Date().toISOString(),
    };
    this.usersByUid.set(updated.uid, updated);
    this.saveVault();
    return this.toDto(updated);
  }
}

export const registeredUsersService = new RegisteredUsersService();
