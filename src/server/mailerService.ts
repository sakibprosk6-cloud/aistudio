import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';

interface EncryptedSecret {
  iv: string;
  tag: string;
  data: string;
}

interface SmtpVaultPayload {
  smtpEmail: string;
  smtpAppPassword: string;
  updatedAt: string;
}

interface StoredSmtpVault {
  encryptedPayload: EncryptedSecret;
  updatedAt: string;
}

export interface SmtpPublicStatus {
  configured: boolean;
  senderEmail: string;
  source: 'env' | 'vault' | 'none';
}

export interface SendOtpEmailResult {
  sent: boolean;
  reason?: 'not_configured' | 'send_failed';
  errorMessage?: string;
}

class MailerService {
  private workspaceDir = path.resolve(process.cwd(), 'workspace');
  private vaultFile = path.join(this.workspaceDir, 'smtp_vault.json');
  private keyFile = path.join(this.workspaceDir, '.vault_key');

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
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(secret.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(secret.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(secret.data, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  private loadVaultConfig(): SmtpVaultPayload | null {
    try {
      if (!fs.existsSync(this.vaultFile)) return null;
      const raw = JSON.parse(fs.readFileSync(this.vaultFile, 'utf8')) as StoredSmtpVault;
      if (!raw?.encryptedPayload?.data) return null;
      const decoded = JSON.parse(this.decryptText(raw.encryptedPayload)) as SmtpVaultPayload;
      if (!decoded?.smtpEmail || !decoded?.smtpAppPassword) return null;
      return decoded;
    } catch {
      return null;
    }
  }

  public saveVaultConfig(smtpEmail: string, smtpAppPassword?: string): SmtpPublicStatus {
    const cleanEmail = String(smtpEmail || '').trim();
    const cleanPass = String(smtpAppPassword || '').replace(/\s+/g, '').trim();

    if (!cleanEmail) {
      return this.getPublicStatus();
    }

    const existing = this.loadVaultConfig();
    const finalPass = cleanPass || existing?.smtpAppPassword || '';
    if (!finalPass) {
      throw new Error('Gmail App Password প্রদান করা আবশ্যক।');
    }

    this.ensureDir();
    const payload: SmtpVaultPayload = {
      smtpEmail: cleanEmail,
      smtpAppPassword: finalPass,
      updatedAt: new Date().toISOString(),
    };
    const stored: StoredSmtpVault = {
      encryptedPayload: this.encryptText(JSON.stringify(payload)),
      updatedAt: payload.updatedAt,
    };
    fs.writeFileSync(this.vaultFile, JSON.stringify(stored, null, 2), { mode: 0o600 });
    return this.getPublicStatus();
  }

  public clearVaultConfig(): SmtpPublicStatus {
    try {
      if (fs.existsSync(this.vaultFile)) {
        fs.unlinkSync(this.vaultFile);
      }
    } catch {}
    return this.getPublicStatus();
  }

  private resolveTransportConfig(): {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    source: 'env' | 'vault';
  } | null {
    const envUser = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
    const envPass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();
    if (envUser && envPass) {
      const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
      const port = Number(process.env.SMTP_PORT || 465);
      return {
        host,
        port,
        secure: port === 465,
        user: envUser,
        pass: envPass,
        source: 'env',
      };
    }

    const vault = this.loadVaultConfig();
    if (vault?.smtpEmail && vault?.smtpAppPassword) {
      return {
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        user: vault.smtpEmail,
        pass: vault.smtpAppPassword,
        source: 'vault',
      };
    }

    return null;
  }

  public getPublicStatus(): SmtpPublicStatus {
    const cfg = this.resolveTransportConfig();
    if (!cfg) {
      return {
        configured: false,
        senderEmail: '',
        source: 'none',
      };
    }
    return {
      configured: true,
      senderEmail: cfg.user,
      source: cfg.source,
    };
  }

  public async sendOtpEmail(params: {
    to: string;
    otp: string;
    siteName: string;
    expiryMinutes: number;
  }): Promise<SendOtpEmailResult> {
    const cfg = this.resolveTransportConfig();
    if (!cfg) {
      return { sent: false, reason: 'not_configured' };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: {
          user: cfg.user,
          pass: cfg.pass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
      });

      const safeSiteName = params.siteName || 'Admin Control Panel';
      const html = `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #0f172a; color: #f8fafc; border-radius: 16px; border: 1px solid #1e293b; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #065f46, #0f172a); padding: 24px 28px; border-bottom: 1px solid #1e293b;">
            <h2 style="margin: 0; font-size: 18px; color: #34d399;">${safeSiteName}</h2>
            <p style="margin: 6px 0 0; font-size: 13px; color: #cbd5e1;">অ্যাডমিন পাসওয়ার্ড রিসেট ভেরিফিকেশন কোড (OTP)</p>
          </div>
          <div style="padding: 28px;">
            <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #e2e8f0;">
              আপনার অ্যাডমিন প্যানেলের পাসওয়ার্ড রিসেট করার জন্য নিচের ৬ সংখ্যার ভেরিফিকেশন কোডটি ব্যবহার করুন:
            </p>
            <div style="background: #020617; border: 1px dashed #34d399; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
              <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #34d399;">
                ${params.otp}
              </span>
            </div>
            <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.6;">
              এই কোডটি <strong>${params.expiryMinutes} মিনিট</strong> পর্যন্ত কার্যকর থাকবে। আপনি যদি এই অনুরোধ না করে থাকেন তবে অনুগ্রহ করে ইমেইলটি উপেক্ষা করুন এবং কোডটি কারো সাথে শেয়ার করবেন না।
            </p>
          </div>
        </div>
      `;

      await transporter.sendMail({
        from: `"${safeSiteName}" <${cfg.user}>`,
        to: params.to,
        subject: `[${safeSiteName}] অ্যাডমিন পাসওয়ার্ড রিসেট OTP কোড: ${params.otp}`,
        text: `${safeSiteName} - আপনার অ্যাডমিন পাসওয়ার্ড রিসেট OTP কোড হলো: ${params.otp}। এটি ${params.expiryMinutes} মিনিট কার্যকর থাকবে।`,
        html,
      });

      return { sent: true };
    } catch (err: any) {
      return {
        sent: false,
        reason: 'send_failed',
        errorMessage: err?.message || 'SMTP ইমেইল পাঠাতে ব্যর্থ হয়েছে।',
      };
    }
  }

  public async sendOtpViaGmailApi(params: {
    accessToken: string;
    to: string;
    fromEmail: string;
    otp: string;
    siteName: string;
    expiryMinutes: number;
  }): Promise<SendOtpEmailResult> {
    const cleanToken = String(params.accessToken || '').trim();
    if (!cleanToken) {
      return { sent: false, reason: 'not_configured', errorMessage: 'Gmail access token missing.' };
    }

    const safeSiteName = params.siteName || 'Admin Control Panel';
    const subjectText = `[${safeSiteName}] অ্যাডমিন পাসওয়ার্ড রিসেট OTP কোড: ${params.otp}`;
    const encodedSubject = `=?UTF-8?B?${Buffer.from(subjectText, 'utf8').toString('base64')}?=`;

    const htmlBody = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #0f172a; color: #f8fafc; border-radius: 16px; border: 1px solid #1e293b; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #065f46, #0f172a); padding: 24px 28px; border-bottom: 1px solid #1e293b;">
          <h2 style="margin: 0; font-size: 18px; color: #34d399;">${safeSiteName}</h2>
          <p style="margin: 6px 0 0; font-size: 13px; color: #cbd5e1;">অ্যাডমিন পাসওয়ার্ড রিসেট ভেরিফিকেশন কোড (OTP)</p>
        </div>
        <div style="padding: 28px;">
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #e2e8f0;">
            আপনার অ্যাডমিন প্যানেলের পাসওয়ার্ড রিসেট করার জন্য নিচের ৬ সংখ্যার ভেরিফিকেশন কোডটি ব্যবহার করুন:
          </p>
          <div style="background: #020617; border: 1px dashed #34d399; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
            <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #34d399;">
              ${params.otp}
            </span>
          </div>
          <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.6;">
            এই কোডটি <strong>${params.expiryMinutes} মিনিট</strong> পর্যন্ত কার্যকর থাকবে। অনুগ্রহ করে কোডটি কারো সাথে শেয়ার করবেন না।
          </p>
        </div>
      </div>
    `.trim();

    const rawMime = [
      `From: ${params.fromEmail}`,
      `To: ${params.to}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(htmlBody, 'utf8').toString('base64'),
    ].join('\r\n');

    const base64UrlRaw = Buffer.from(rawMime, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');

    try {
      const apiRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: base64UrlRaw }),
      });

      const apiJson = (await apiRes.json().catch(() => null)) as any;
      if (!apiRes.ok) {
        const apiErr = apiJson?.error?.message || `Gmail API HTTP ${apiRes.status}`;
        return {
          sent: false,
          reason: 'send_failed',
          errorMessage: apiErr,
        };
      }

      return { sent: true };
    } catch (err: any) {
      return {
        sent: false,
        reason: 'send_failed',
        errorMessage: err?.message || 'Gmail API-এর মাধ্যমে ইমেইল পাঠানো যায়নি।',
      };
    }
  }

  public async sendTestEmail(params: {
    to: string;
    siteName: string;
    overrideEmail?: string;
    overrideAppPassword?: string;
  }): Promise<SendOtpEmailResult> {
    const cleanEmail = String(params.overrideEmail || '').trim();
    const cleanPass = String(params.overrideAppPassword || '').replace(/\s+/g, '').trim();

    if (cleanEmail && cleanPass) {
      try {
        const transporter = nodemailer.createTransport({
          host: 'smtp.gmail.com',
          port: 465,
          secure: true,
          auth: { user: cleanEmail, pass: cleanPass },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
        });
        await transporter.sendMail({
          from: `"${params.siteName}" <${cleanEmail}>`,
          to: params.to,
          subject: `[${params.siteName}] Gmail OTP টেস্ট ইমেইল সফল!`,
          text: `অভিনন্দন! আপনার ${params.siteName} অ্যাডমিন প্যানেলের Gmail OTP ইমেইল সার্ভার সফলভাবে সংযুক্ত হয়েছে।`,
        });
        this.saveVaultConfig(cleanEmail, cleanPass);
        return { sent: true };
      } catch (err: any) {
        return {
          sent: false,
          reason: 'send_failed',
          errorMessage: err?.message || 'Gmail App Password বা ইমেইল সঠিক নয়।',
        };
      }
    }

    return this.sendOtpEmail({
      to: params.to,
      otp: '123456',
      siteName: params.siteName,
      expiryMinutes: 5,
    });
  }

  public async sendWelcomeEmail(params: {
    to: string;
    userName: string;
    siteName: string;
    siteUrl?: string;
  }): Promise<SendOtpEmailResult> {
    const cfg = this.resolveTransportConfig();
    if (!cfg) {
      return {
        sent: false,
        reason: 'not_configured',
        errorMessage: 'Gmail SMTP বা App Password কনফিগার করা নেই।',
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: {
          user: cfg.user,
          pass: cfg.pass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
      });

      const safeSiteName = params.siteName || 'APK Converter Bot Studio';
      const safeUserName = params.userName || params.to.split('@')[0] || 'User';
      const safeSiteUrl = params.siteUrl || 'https://ais-dev-liuxy2ua63ybyq6432bttv-263933732722.asia-southeast1.run.app';
      const nowFormatted = new Date().toLocaleString('bn-BD', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>${safeSiteName} - স্বাগতম!</title>
        </head>
        <body style="margin: 0; padding: 24px 12px; background-color: #030712; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f3f4f6;">
          <div style="max-width: 560px; margin: 0 auto; background: #0b1329; border: 1px solid #1e293b; border-radius: 20px; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.6);">
            <!-- Header Brand Banner -->
            <div style="background: linear-gradient(135deg, #065f46 0%, #064e3b 40%, #0f172a 100%); padding: 32px 28px; text-align: center; border-bottom: 1px solid #10b98133;">
              <div style="display: inline-block; background: #10b98126; border: 1px solid #10b98166; padding: 6px 14px; border-radius: 9999px; font-size: 11px; font-weight: 700; color: #6ee7b7; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px;">
                🎉 একাউন্ট নিবন্ধন সফল
              </div>
              <h1 style="margin: 0; font-size: 22px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px;">
                ${safeSiteName}
              </h1>
              <p style="margin: 6px 0 0; font-size: 13px; color: #a7f3d0;">
                আপনার নতুন অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!
              </p>
            </div>

            <!-- Body -->
            <div style="padding: 30px 28px;">
              <p style="margin: 0 0 16px; font-size: 15px; color: #f3f4f6; line-height: 1.6;">
                প্রিয় <strong>${safeUserName}</strong>,
              </p>
              <p style="margin: 0 0 20px; font-size: 14px; color: #cbd5e1; line-height: 1.7;">
                অভিনন্দন! আপনার জিমেইল (<span style="color: #38bdf8; font-weight: 600;">${params.to}</span>) দিয়ে আমাদের প্ল্যাটফর্মে একটি নতুন অ্যাকাউন্ট খোলা হয়েছে। এখন আপনি ওয়েবসাইটের সকল প্রিমিয়াম ফিচার ব্যবহার করতে পারবেন।
              </p>

              <!-- Account Summary Card -->
              <div style="background: #030712; border: 1px solid #1e293b; border-radius: 14px; padding: 18px 20px; margin-bottom: 24px;">
                <div style="font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px; border-bottom: 1px solid #1e293b; padding-bottom: 6px;">
                  নিবন্ধিত অ্যাকাউন্টের বিবরণ (Account Details)
                </div>
                <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                  <tr>
                    <td style="padding: 6px 0; color: #94a3b8; width: 140px;">ব্যবহারকারীর নাম:</td>
                    <td style="padding: 6px 0; color: #f3f4f6; font-weight: 600;">${safeUserName}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #94a3b8;">নিবন্ধিত জিমেইল:</td>
                    <td style="padding: 6px 0; color: #38bdf8; font-weight: 600; font-family: monospace;">${params.to}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #94a3b8;">প্ল্যাটফর্ম:</td>
                    <td style="padding: 6px 0; color: #34d399; font-weight: 600;">${safeSiteName}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #94a3b8;">রেজিস্ট্রেশনের সময়:</td>
                    <td style="padding: 6px 0; color: #cbd5e1;">${nowFormatted}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #94a3b8;">নিরাপত্তা:</td>
                    <td style="padding: 6px 0; color: #10b981; font-weight: 600;">Google Firebase Auth সুরক্ষিত</td>
                  </tr>
                </table>
              </div>

              <!-- Unlocked Features -->
              <div style="margin-bottom: 26px;">
                <div style="font-size: 13px; font-weight: 700; color: #e2e8f0; margin-bottom: 12px;">
                  ✨ আপনার জন্য প্রস্তুত ফিচারসমূহ:
                </div>
                <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 14px 16px;">
                  <ul style="margin: 0; padding-left: 20px; font-size: 13px; color: #cbd5e1; line-height: 1.8;">
                    <li><strong>APK Converter Studio:</strong> যেকোনো সাইট লিংক বা ZIP থেকে Android APK বিল্ড করুন</li>
                    <li><strong>SAKIB AI PRO Workspace:</strong> শক্তিশালী AI দিয়ে ওয়েবসাইট, কোড ও অ্যাপ ডিজাইন</li>
                    <li><strong>Telegram Bot Automation:</strong> ৫টি টেলিগ্রাম বটের মাধ্যমে স্বয়ংক্রিয় সেবা</li>
                    <li><strong>Website & Link Hosting:</strong> কাস্টম URL ও শর্ট লিংকে ওয়েবসাইট হোস্ট করুন</li>
                    <li><strong>APK to Code Extractor:</strong> যেকোনো APK থেকে সোর্স কোড ও ফাইল ডাউনলোড</li>
                  </ul>
                </div>
              </div>

              <!-- CTA Button -->
              <div style="text-align: center; margin: 30px 0 10px;">
                <a href="${safeSiteUrl}" target="_blank" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #022c22; font-weight: 800; font-size: 14px; text-decoration: none; padding: 14px 32px; border-radius: 12px; box-shadow: 0 4px 16px rgba(16, 185, 129, 0.4); text-transform: uppercase; letter-spacing: 0.5px;">
                  ড্যাশবোর্ডে প্রবেশ করুন (Open Dashboard) &rarr;
                </a>
              </div>
            </div>

            <!-- Footer -->
            <div style="background: #030712; border-top: 1px solid #1e293b; padding: 20px 28px; text-align: center; font-size: 11px; color: #64748b; line-height: 1.6;">
              <p style="margin: 0 0 6px;">
                🔒 এই ইমেইলটি Google Firebase Authentication ও ${safeSiteName} স্বয়ংক্রিয় সিস্টেম কর্তৃক পাঠানো হয়েছে।
              </p>
              <p style="margin: 0;">
                আপনার কোনো পাসওয়ার্ড প্রয়োজন নেই — পরবর্তীতে যেকোনো সময় সরাসরি এই Gmail দিয়ে লগইন করতে পারবেন।
              </p>
            </div>
          </div>
        </body>
        </html>
      `;

      await transporter.sendMail({
        from: `"${safeSiteName}" <${cfg.user}>`,
        to: params.to,
        subject: `[${safeSiteName}] আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে! স্বাগতম 🎉`,
        text: `অভিনন্দন ${safeUserName}! ${safeSiteName}-এ আপনার অ্যাকাউন্ট (${params.to}) সফলভাবে খোলা হয়েছে। এখনই সাইটে ভিজিট করে APK Converter, AI PRO এবং সকল টুলস ব্যবহার করুন: ${safeSiteUrl}`,
        html,
      });

      return { sent: true };
    } catch (err: any) {
      return {
        sent: false,
        reason: 'send_failed',
        errorMessage: err?.message || 'Welcome ইমেইল পাঠাতে ব্যর্থ হয়েছে।',
      };
    }
  }
}

export const mailerService = new MailerService();
