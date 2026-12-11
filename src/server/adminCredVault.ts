import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const WORKSPACE_DIR = path.resolve(process.cwd(), 'workspace');
const VAULT_FILE = path.join(WORKSPACE_DIR, 'admin_cred_vault.json');
const KEY_FILE = path.join(WORKSPACE_DIR, '.vault_key');

interface EncryptedPayload {
  iv: string;
  tag: string;
  data: string;
  updatedAt: string;
}

class AdminCredVault {
  private cachedPassword: string | null = null;
  private initialized = false;

  private ensureWorkspaceDir() {
    if (!fs.existsSync(WORKSPACE_DIR)) {
      fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
    }
  }

  private getEncryptionKey(): Buffer {
    this.ensureWorkspaceDir();
    const envSecret = process.env.BOT_VAULT_SECRET || process.env.SESSION_SECRET;
    if (envSecret && envSecret.trim().length >= 16) {
      return crypto.createHash('sha256').update(envSecret.trim()).digest();
    }
    if (fs.existsSync(KEY_FILE)) {
      const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(hex)) {
        return Buffer.from(hex, 'hex');
      }
    }
    const key = crypto.randomBytes(32);
    try {
      fs.writeFileSync(KEY_FILE, key.toString('hex'), { mode: 0o600 });
    } catch {}
    return key;
  }

  private loadFromDisk() {
    if (this.initialized) return;
    this.initialized = true;
    try {
      if (!fs.existsSync(VAULT_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8')) as EncryptedPayload;
      if (!raw?.iv || !raw?.tag || !raw?.data) return;

      const key = this.getEncryptionKey();
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(raw.iv, 'hex'));
      decipher.setAuthTag(Buffer.from(raw.tag, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(raw.data, 'hex')),
        decipher.final(),
      ]).toString('utf8');
      const parsed = JSON.parse(decrypted);
      if (parsed && typeof parsed.password === 'string' && parsed.password.length > 0) {
        this.cachedPassword = parsed.password;
      }
    } catch {
      this.cachedPassword = null;
    }
  }

  public savePassword(password: string) {
    const clean = String(password || '');
    if (!clean) return;
    this.loadFromDisk();
    this.cachedPassword = clean;
    try {
      this.ensureWorkspaceDir();
      const key = this.getEncryptionKey();
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify({ password: clean }), 'utf8'),
        cipher.final(),
      ]);
      const tag = cipher.getAuthTag();
      const payload: EncryptedPayload = {
        iv: iv.toString('hex'),
        tag: tag.toString('hex'),
        data: encrypted.toString('hex'),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(VAULT_FILE, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch (err: any) {
      console.warn('⚠️ AdminCredVault save failed:', err?.message || err);
    }
  }

  public getPassword(passwordCustomized?: boolean): string | null {
    this.loadFromDisk();
    if (this.cachedPassword) {
      return this.cachedPassword;
    }
    if (!passwordCustomized) {
      return process.env.ADMIN_PASSWORD || 'admin123456';
    }
    return null;
  }
}

export const adminCredVault = new AdminCredVault();
