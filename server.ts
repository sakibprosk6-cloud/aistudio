import dotenv from 'dotenv';
dotenv.config({ override: true });
import express from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import multer from 'multer';
import { botService } from './src/server/botService.ts';
import { botServerService, type BotServerAction } from './src/server/botServerService.ts';
import { customBotConnectorService } from './src/server/customBotConnectorService.ts';
import { registeredUsersService } from './src/server/registeredUsersService.ts';
import { mailerService } from './src/server/mailerService.ts';
import { videoManagementService } from './src/server/videoManagementService.ts';
import {
  buildApkFromBuffer,
  buildsMap,
  extractUrlFromText,
  normalizeTargetUrl,
  warmUpAndroidTools,
} from './src/server/apkBuilder.ts';
import { createProjectExportZip } from './src/server/projectExporter.ts';
import { firebaseService, hashAdminPassword } from './src/server/firebaseService.ts';
import { adminCredVault } from './src/server/adminCredVault.ts';
import {
  processSiteCommand,
  sanitizeCustomCss,
  sanitizeCustomHtml,
  type SiteControlState,
} from './src/server/adminSiteAiService.ts';
import { buildSsrSiteColorCss, normalizeHex, parseAnyColorCode } from './src/utils/siteColorTheme.ts';
import { createAdminPanelZip } from './src/server/adminExporter.ts';
import { hostingService, getMimeType } from './src/server/hostingService.ts';
import {
  apkExtractsMap,
  extractApkArchive,
  resolvePersistedExtractEntry,
  resolvePersistedExtractZip,
  serializeExtractionResponse,
} from './src/server/apkExtractorService.ts';
import {
  scanWebsiteOrFile,
  scanAdminForSite,
  buildHostingReadyZip,
  buildCombinedSiteAndAdminZip,
  rewriteHtmlUrls,
  makeCssPortableForSingleHost,
  getSafeFileNameFromUrl,
  fetchOriginalFileCode,
  smartFetchWithChallengeSolver,
} from './src/server/siteDownloaderService.ts';
import {
  processAndCustomizeWebsiteZip,
  customizedZipsMap,
} from './src/server/siteCustomizerService.ts';
import {
  aiProService,
  aiProjectZipsMap,
} from './src/server/aiProService.ts';
import { aiMediaBotService } from './src/server/aiMediaBotService.ts';
import {
  getSeoForPage,
  getSitemapPublicPages,
  parseGoogleVerificationCode,
} from './src/utils/seoConfig.ts';
import JSZip from 'jszip';

function isLocalHost(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(host.trim());
}

function resolvePublicProto(req: express.Request, host: string): string {
  const forwardedProto = ((req.headers['x-forwarded-proto'] as string) || '').split(',')[0].trim().toLowerCase();
  if (forwardedProto === 'https') return 'https';

  const originHeader = req.get('origin') || '';
  const refererHeader = req.get('referer') || '';
  if (
    originHeader.startsWith('https://') ||
    refererHeader.startsWith('https://') ||
    (process.env.APP_URL && process.env.APP_URL.startsWith('https://')) ||
    host.endsWith('.run.app')
  ) {
    return 'https';
  }

  return forwardedProto || req.protocol || 'http';
}

function getRequestBaseOrigin(req: express.Request): string {
  const captureAndReturn = (origin: string) => {
    const clean = origin.replace(/\/+$/, '');
    if (clean && !isLocalHost(clean.replace(/^https?:\/\//i, ''))) {
      hostingService.setPublicBaseOrigin(clean);
    }
    return clean;
  };

  const forwardedHost = ((req.headers['x-forwarded-host'] as string) || '').split(',')[0].trim();
  if (forwardedHost && !isLocalHost(forwardedHost)) {
    const proto = resolvePublicProto(req, forwardedHost);
    return captureAndReturn(`${proto}://${forwardedHost}`);
  }

  const originHeader = req.get('origin') || '';
  if (
    originHeader &&
    originHeader.startsWith('http') &&
    !originHeader.includes('localhost') &&
    !originHeader.includes('127.0.0.1')
  ) {
    return captureAndReturn(originHeader);
  }

  const hostHeader = (req.get('host') || '').trim();
  if (hostHeader && !isLocalHost(hostHeader)) {
    const proto = resolvePublicProto(req, hostHeader);
    return captureAndReturn(`${proto}://${hostHeader}`);
  }

  if (process.env.APP_URL && !process.env.APP_URL.includes('localhost')) {
    return captureAndReturn(process.env.APP_URL);
  }

  if (hostHeader) {
    const proto = resolvePublicProto(req, hostHeader);
    return `${proto}://${hostHeader}`;
  }

  return process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
}

const app = express();
app.set('trust proxy', true);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use('/uploads', express.static(path.resolve(process.cwd(), 'public/uploads')));
app.use(express.static(path.resolve(process.cwd(), 'public')));

// Multer memory storage for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
});

const apkExtractUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 250 * 1024 * 1024, // 250MB for large APKs
  },
});

function buildSafeContentDisposition(fileName: string): string {
  const asciiFallback = fileName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'download.zip';
  const utf8Encoded = encodeURIComponent(fileName).replace(/['()!*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`;
}

const execFileAsync = promisify(execFile);

function detectImageMimeFromBuffer(buf: Buffer): string {
  if (!buf || buf.length < 4) return 'image/png';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.slice(0, 3).toString('ascii') === 'GIF') return 'image/gif';
  const headText = buf.slice(0, 256).toString('utf8').trimStart().toLowerCase();
  if (headText.startsWith('<svg') || (headText.startsWith('<?xml') && headText.includes('<svg'))) {
    return 'image/svg+xml';
  }
  return 'image/png';
}

async function convertUploadedImageToLogoPng(
  inputBuffer: Buffer,
  originalName = 'logo.png',
  maxDim = 512
): Promise<{ buffer: Buffer; mimeType: string }> {
  const ext = (path.extname(originalName || '') || '.img').toLowerCase().replace(/[^a-z0-9.]/g, '') || '.img';
  if (ext === '.svg' || detectImageMimeFromBuffer(inputBuffer) === 'image/svg+xml') {
    return { buffer: inputBuffer, mimeType: 'image/svg+xml' };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-logo-'));
  const inPath = path.join(tmpDir, `input${ext}`);
  const outPath = path.join(tmpDir, 'output.png');
  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync(
      'convert',
      [`${inPath}[0]`, '-auto-orient', '-resize', `${maxDim}x${maxDim}>`, '-strip', outPath],
      { timeout: 15000 }
    );
    if (fs.existsSync(outPath)) {
      const converted = fs.readFileSync(outPath);
      if (converted.length > 0) {
        return { buffer: converted, mimeType: 'image/png' };
      }
    }
  } catch {
    // Fallback to raw uploaded buffer if ImageMagick conversion is not needed/applicable
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }

  return {
    buffer: inputBuffer,
    mimeType: detectImageMimeFromBuffer(inputBuffer),
  };
}

function getLogoDiskPaths() {
  return {
    publicAssetsDir: path.resolve(process.cwd(), 'public/assets'),
    publicLogoPath: path.resolve(process.cwd(), 'public/assets/site-logo.png'),
    publicDefaultPath: path.resolve(process.cwd(), 'public/assets/default-app-icon.png'),
    backupLogoPath: path.resolve(process.cwd(), 'hosted_sites/.site-logo.png'),
    distAssetsDir: path.resolve(process.cwd(), 'dist/assets'),
    distLogoPath: path.resolve(process.cwd(), 'dist/assets/site-logo.png'),
    distDefaultPath: path.resolve(process.cwd(), 'dist/assets/default-app-icon.png'),
  };
}

function decodeDataUrlToBuffer(dataUrl?: string): { buffer: Buffer; mimeType: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/i);
  if (!match) return null;
  try {
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0) return null;
    return { buffer, mimeType: match[1] || 'image/png' };
  } catch {
    return null;
  }
}

async function resolveDefaultLogoBuffer(): Promise<{ buffer: Buffer; mimeType: string }> {
  const paths = getLogoDiskPaths();
  for (const candidate of [paths.publicDefaultPath, paths.distDefaultPath]) {
    if (fs.existsSync(candidate)) {
      const buf = fs.readFileSync(candidate);
      if (buf.length > 0) {
        return { buffer: buf, mimeType: detectImageMimeFromBuffer(buf) };
      }
    }
  }
  const svgFallback = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" rx="56" fill="#09111f"/><rect x="14" y="14" width="228" height="228" rx="44" fill="#10b98122" stroke="#10b981" stroke-width="8"/><path d="M138 66L92 134h34l-10 56 48-68h-34z" fill="#10b981"/></svg>`;
  return { buffer: Buffer.from(svgFallback, 'utf8'), mimeType: 'image/svg+xml' };
}

async function resolveCurrentSiteLogoBuffer(): Promise<{ buffer: Buffer; mimeType: string; isCustom: boolean }> {
  const paths = getLogoDiskPaths();
  for (const candidate of [paths.publicLogoPath, paths.backupLogoPath, paths.distLogoPath]) {
    if (fs.existsSync(candidate)) {
      const buf = fs.readFileSync(candidate);
      if (buf.length > 0) {
        return { buffer: buf, mimeType: detectImageMimeFromBuffer(buf), isCustom: true };
      }
    }
  }

  try {
    const settings = await firebaseService.getAdminSettings();
    const decoded = decodeDataUrlToBuffer(settings.logoDataUrl);
    if (decoded) {
      try {
        if (!fs.existsSync(paths.publicAssetsDir)) fs.mkdirSync(paths.publicAssetsDir, { recursive: true });
        fs.writeFileSync(paths.publicLogoPath, decoded.buffer);
        const backupDir = path.dirname(paths.backupLogoPath);
        if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
        fs.writeFileSync(paths.backupLogoPath, decoded.buffer);
      } catch {}
      return { ...decoded, isCustom: true };
    }
  } catch {}

  const fallback = await resolveDefaultLogoBuffer();
  return { ...fallback, isCustom: false };
}

// ================= API ROUTES =================

// 1. Bot Status & Logs
app.get('/api/bot/status', (req, res) => {
  const status = botService.getStatus();
  res.json({
    success: true,
    data: {
      ...status,
      tokenMasked: botService.getTokenMasked(),
    },
  });
});

// 2. Configure Telegram Bot Token (supports bot1, bot2, bot3, bot4, and bot5)
app.post('/api/bot/configure', async (req, res) => {
  const { token, botId = 'bot1' } = req.body;
  if (!token) {
    return res.status(400).json({ success: false, message: 'টোকেন প্রদান করা আবশ্যক।' });
  }

  getRequestBaseOrigin(req);
  const validBotId: 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6' =
    botId === 'bot6'
      ? 'bot6'
      : botId === 'bot5'
      ? 'bot5'
      : botId === 'bot4'
      ? 'bot4'
      : botId === 'bot3'
      ? 'bot3'
      : botId === 'bot2'
      ? 'bot2'
      : 'bot1';
  const result = await botService.setToken(token, validBotId);
  return res.json(result);
});

// 3. Toggle Bot Polling (supports bot1, bot2, bot3, bot4, bot5, bot6, or all)
app.post('/api/bot/toggle-polling', (req, res) => {
  const { enable, botId } = req.body;
  getRequestBaseOrigin(req);
  const targetBotId: 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6' | undefined =
    botId === 'bot1' || botId === 'bot2' || botId === 'bot3' || botId === 'bot4' || botId === 'bot5' || botId === 'bot6'
      ? botId
      : undefined;

  const currentStatus = botService.getStatus();
  if (enable) {
    if (targetBotId) {
      if (!currentStatus[targetBotId]?.configured) {
        return res.status(400).json({
          success: false,
          message: 'বটের টোকেন সেট করা নেই! অনুগ্রহ করে প্রথমে @BotFather থেকে টোকেন সংযুক্ত করুন।',
          status: currentStatus,
        });
      }
    } else if (
      !currentStatus.bot1?.configured &&
      !currentStatus.bot2?.configured &&
      !currentStatus.bot3?.configured &&
      !currentStatus.bot4?.configured &&
      !currentStatus.bot5?.configured &&
      !currentStatus.bot6?.configured
    ) {
      return res.status(400).json({
        success: false,
        message: 'কোনো বটের টোকেন সেট করা নেই! অনুগ্রহ করে প্রথমে @BotFather থেকে টোকেন সংযুক্ত করুন।',
        status: currentStatus,
      });
    }
    botService.startPolling(targetBotId);
  } else {
    botService.stopPolling(targetBotId);
  }
  const status = botService.getStatus();
  return res.json({
    success: true,
    isPolling: status.isPolling,
    status,
    message: enable
      ? 'বট লং-পোলিং সক্রিয় করা হয়েছে।'
      : 'বট পোলিং বন্ধ করা হয়েছে।',
  });
});

// 4. Webhook Endpoint for Telegram Bot API (supports bot1..bot6)
app.post('/api/telegram/webhook/:botId?', async (req, res) => {
  try {
    getRequestBaseOrigin(req);
    const targetBot: 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6' =
      req.params.botId === 'bot6'
        ? 'bot6'
        : req.params.botId === 'bot5'
        ? 'bot5'
        : req.params.botId === 'bot4'
        ? 'bot4'
        : req.params.botId === 'bot3'
        ? 'bot3'
        : req.params.botId === 'bot2'
        ? 'bot2'
        : 'bot1';
    await botService.handleUpdate(req.body, targetBot);
    res.sendStatus(200);
  } catch (err) {
    res.sendStatus(500);
  }
});

// 4B. Telegram Bot Server Settings & Encrypted Vault Endpoints (Never exposes secrets to frontend)
app.get('/api/bot-server/config', (_req, res) => {
  return res.json({
    success: true,
    data: botServerService.getSafeConfig(),
  });
});

app.post('/api/bot-server/save', async (req, res) => {
  try {
    const body = req.body || {};
    const mode = body.mode === 'update' ? 'update' : 'save';
    const result = await botServerService.saveOrUpdateConfig(body, mode);
    return res.status(result.success ? 200 : 400).json({
      success: result.success,
      message: result.message,
      data: result.config,
      telegramSynced: result.telegramSynced,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'বট সার্ভার কনফিগারেশন সংরক্ষণে ত্রুটি হয়েছে।',
    });
  }
});

app.delete('/api/bot-server/config', async (_req, res) => {
  try {
    const result = await botServerService.deleteConfiguration();
    return res.json({
      success: result.success,
      message: result.message,
      data: result.config,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'কনফিগারেশন ডিলিট করতে সমস্যা হয়েছে।',
    });
  }
});

app.post('/api/bot-server/manage', async (req, res) => {
  try {
    const body = req.body || {};
    const action = body.action as BotServerAction;
    const result = await botServerService.performManagementAction(action, body.payload);
    return res.status(result.success ? 200 : 400).json({
      success: result.success,
      message: result.message,
      data: result.config,
      diagnostics: result.diagnostics,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'সার্ভার ম্যানেজমেন্ট কমান্ডে ত্রুটি হয়েছে।',
    });
  }
});

app.get('/api/bot-server/download-code', async (_req, res) => {
  try {
    const zipBuffer = await botServerService.createBotCodeZip();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', buildSafeContentDisposition('TELEGRAM_BOT_COMPLETE_CODE.zip'));
    res.setHeader('Cache-Control', 'no-store');
    return res.send(zipBuffer);
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'বট কোড ZIP তৈরি করতে সমস্যা হয়েছে।',
    });
  }
});

// 4C. Quick New Telegram Bot Connect / Disconnect Endpoints (Strictly separate from site bots; NEVER exposes Bot Token)
app.get('/api/telegram-connect/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.json({
    success: true,
    data: customBotConnectorService.getStatus(),
  });
});

app.post('/api/telegram-connect/connect', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const ownerChatId = typeof req.body?.ownerChatId === 'string' ? req.body.ownerChatId : undefined;
    const result = await customBotConnectorService.connectNewBot(token, ownerChatId);
    return res.status(result.success ? 200 : 400).json({
      success: result.success,
      message: result.message,
      data: result.data,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'Telegram Bot সংযোগ করতে সমস্যা হয়েছে।',
    });
  }
});

app.post('/api/telegram-connect/rename', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const botId = typeof req.body?.botId === 'string' ? req.body.botId : '';
    const newName = typeof req.body?.newName === 'string' ? req.body.newName : '';
    const result = await customBotConnectorService.updateBotFatherName(botId, newName);
    return res.status(result.success ? 200 : 400).json({
      success: result.success,
      message: result.message,
      data: result.data,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || '@BotFather নাম পরিবর্তন করতে সমস্যা হয়েছে।',
    });
  }
});

app.post('/api/telegram-connect/disconnect', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const botId = typeof req.body?.botId === 'string' ? req.body.botId : undefined;
    const result = await customBotConnectorService.disconnectBot(botId);
    return res.json({
      success: result.success,
      message: result.message,
      data: result.data,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'Telegram Bot ডিসকানেক্ট করতে সমস্যা হয়েছে।',
    });
  }
});

// 5. Build APK from Web Studio Form (supports File Upload OR Website URL)
app.post(
  '/api/build/upload',
  upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'icon', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const uploadedFile = files?.file?.[0];
      const iconFile = files?.icon?.[0];
      const { siteUrl, appName, packageName, versionName, orientation, fullscreen } = req.body;

      if (!uploadedFile && !siteUrl) {
        return res.status(400).json({
          success: false,
          message: 'অনুগ্রহ করে একটি .html/.zip ফাইল আপলোড করুন অথবা একটি ওয়েবসাইট লিংক প্রবেশ করান।',
        });
      }

      let result;

      if (siteUrl) {
        // Build APK from Website URL (supports short links & long links without modifying target URL)
        const targetUrl = normalizeTargetUrl(String(siteUrl));
        result = await buildApkFromBuffer(null, {
          sourceType: 'url',
          siteUrl: targetUrl,
          appName: appName || undefined,
          packageName: packageName || undefined,
          versionName: versionName || '1.0.0',
          orientation: (orientation as any) || 'portrait',
          fullscreen: fullscreen === 'true' || fullscreen === true,
          iconBuffer: iconFile?.buffer,
        });

        botService.addLog(
          'success',
          `ওয়েব স্টুডিও থেকে URL APK তৈরি সম্পন্ন: ${result.appName} (${result.siteUrl})`
        );
      } else if (uploadedFile) {
        // Build APK from File
        const origName = uploadedFile.originalname || 'app';
        const isHtml = origName.toLowerCase().endsWith('.html') || origName.toLowerCase().endsWith('.htm');
        const isZip = origName.toLowerCase().endsWith('.zip');

        if (!isHtml && !isZip) {
          return res.status(400).json({
            success: false,
            message: 'অসমর্থিত ফাইল ফরম্যাট! অনুগ্রহ করে শুধুমাত্র .html অথবা .zip ফাইল নির্বাচন করুন।',
          });
        }

        result = await buildApkFromBuffer(uploadedFile.buffer, {
          originalFileName: origName,
          sourceType: isZip ? 'zip' : 'html',
          appName: appName || path.parse(origName).name,
          packageName: packageName || undefined,
          versionName: versionName || '1.0.0',
          orientation: (orientation as any) || 'portrait',
          fullscreen: fullscreen === 'true' || fullscreen === true,
          iconBuffer: iconFile?.buffer,
        });

        botService.addLog(
          'success',
          `ওয়েব স্টুডিও থেকে APK তৈরি সম্পন্ন: ${result.fileName} (${result.fileSizeFormatted})`
        );
      }

      if (result) {
        firebaseService.recordConversion({
          id: result.id,
          appName: result.appName,
          siteUrl: result.siteUrl,
          fileName: result.fileName,
          fileSize: result.fileSize,
          userId: 'web_studio',
          status: 'completed',
          createdAt: new Date().toISOString(),
        }).catch(() => {});
      }

      return res.json({
        success: true,
        data: result,
      });
    } catch (err: any) {
      botService.addLog('error', `ওয়েব স্টুডিও বিল্ড ব্যর্থ: ${err.message}`);
      return res.status(500).json({
        success: false,
        message: err.message || 'APK তৈরিতে ত্রুটি ঘটেছে।',
      });
    }
  }
);

// 6. Telegram Bot Simulator API (for testing in browser)
app.post('/api/build/simulate', upload.single('file'), async (req, res) => {
  const { command, message } = req.body;
  const file = req.file;

  if (command === '/start') {
    return res.json({
      success: true,
      type: 'text',
      message: `👋 স্বাগতম **APK Converter Bot**-এ!\n\nআমি যেকোনো **ওয়েবসাইট লিংক**, **HTML ফাইল** অথবা **ZIP ফাইল** থেকে সাথে সাথে সরাসরি অ্যান্ড্রয়েড APK তৈরি করে দিতে পারি!\n\n🌐 **সাইট লিংক পাঠান:**\nযেমন: \`https://facebook.com\` অথবা \`www.google.com\`\n\n📁 **ফাইল পাঠান:**\n• একক \`.html\` ফাইল\n• সম্পূর্ণ প্রজেক্টের \`.zip\` ফাইল`,
      buttons: [
        { text: 'ℹ️ নির্দেশিকা (/help)', data: '/help' },
        { text: '📊 সিস্টেম স্ট্যাটাস (/status)', data: '/status' },
      ],
    });
  }

  if (command === '/help') {
    return res.json({
      success: true,
      type: 'text',
      message: `ℹ️ **ব্যবহার নির্দেশিকা:**\n\n• **সাইট লিংক:** যেকোনো ওয়েবসাইটের সম্পূর্ণ ঠিকানা পাঠালে অটোমেটিক APK তৈরি হয়ে যাবে।\n• **HTML ফাইল:** একক ফাইল হিসেবে \`index.html\` আপলোড করুন।\n• **ZIP ফাইল:** নিশ্চিত করুন ZIP ফাইলের রুটে \`index.html\` আছে, সাথে CSS, JS এবং ছবি রাখা যাবে।\n• **ইনস্টলেশন:** প্রাপ্ত APK ফাইলটি যেকোনো Android ডিভাইসে ইনস্টল করা যাবে।`,
    });
  }

  if (command === '/status') {
    const status = botService.getStatus();
    return res.json({
      success: true,
      type: 'text',
      message: `📊 **সিস্টেম স্ট্যাটাস:**\n\n🟢 অবস্থা: সচল (Active)\n📦 মোট বিল্ড: ${status.totalBuilds + 1} টি\n🕒 আপটাইম: ${Math.floor(process.uptime() / 60)} মিনিট\n⚙️ ইঞ্জিন: Node.js WebView Engine v1.0.0`,
    });
  }

  // Check if message is a website link (supports short links & long links)
  if (message) {
    const extracted = extractUrlFromText(message);

    if (extracted) {
      try {
        const detectedUrl = extracted.url;

        let appTitle = '';
        const namePart = extracted.remainingText;
        if (namePart.length >= 2) {
          appTitle = namePart;
        } else {
          try {
            const parsed = new URL(detectedUrl);
            const host = parsed.hostname.replace(/^www\./, '');
            const hostFirst = host.split('.')[0] || 'App';
            appTitle = hostFirst.charAt(0).toUpperCase() + hostFirst.slice(1);
          } catch {
            appTitle = 'Web App';
          }
        }

        const result = await buildApkFromBuffer(null, {
          sourceType: 'url',
          siteUrl: detectedUrl,
          appName: appTitle,
        });

        return res.json({
          success: true,
          type: 'apk_ready',
          data: result,
          message: `🎉 **আপনার Android APK প্রস্তুত!**\n\n📱 অ্যাপের নাম: ${result.appName}\n🌐 ওয়েবসাইট: ${detectedUrl}\n🏷️ প্যাকেজ: \`${result.packageName}\`\n📦 সাইজ: ${result.fileSizeFormatted}\n🔐 সাইন: Debug Keystore Verified`,
        });
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          type: 'error',
          message: `❌ APK তৈরি ব্যর্থ হয়েছে:\n${err.message}`,
        });
      }
    }
  }

  if (file) {
    try {
      const origName = file.originalname;
      const isZip = origName.toLowerCase().endsWith('.zip');
      const isHtml = origName.toLowerCase().endsWith('.html') || origName.toLowerCase().endsWith('.htm');

      if (!isZip && !isHtml) {
        return res.status(400).json({
          success: false,
          type: 'error',
          message: '❌ অনুগ্রহ করে একটি বৈধ .html অথবা .zip ফাইল আপলোড করুন।',
        });
      }

      const result = await buildApkFromBuffer(file.buffer, {
        originalFileName: origName,
        sourceType: isZip ? 'zip' : 'html',
        appName: path.parse(origName).name,
      });

      return res.json({
        success: true,
        type: 'apk_ready',
        data: result,
        message: `🎉 **আপনার Android APK প্রস্তুত!**\n\n📱 অ্যাপ: ${result.appName}\n🏷️ প্যাকেজ: \`${result.packageName}\`\n📦 সাইজ: ${result.fileSizeFormatted}\n🔐 সাইন: Debug Keystore Verified`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        type: 'error',
        message: `❌ APK তৈরি ব্যর্থ হয়েছে:\n${err.message}`,
      });
    }
  }

  return res.json({
    success: true,
    type: 'text',
    message: '🤖 যেকোনো ওয়েবসাইট লিংক লিখুন (যেমন https://example.com) অথবা ফাইল আপলোড করুন।',
  });
});

// 7. Recent Builds List
app.get('/api/builds', (req, res) => {
  const builds = Array.from(buildsMap.values()).reverse();
  res.json({ success: true, data: builds });
});

// 8. Download Generated APK
app.get('/api/download/:buildId', (req, res) => {
  const { buildId } = req.params;
  const build = buildsMap.get(buildId);

  if (!build || !fs.existsSync(build.filePath)) {
    return res.status(404).send('APK ফাইলটি পাওয়া যায়নি বা মেয়াদ উত্তীর্ণ হয়েছে।');
  }

  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${build.fileName}"`);
  res.setHeader('Content-Length', build.fileSize);

  const fileStream = fs.createReadStream(build.filePath);
  fileStream.pipe(res);
});

// 9. Download Complete Project ZIP (SKSAKIB16_WEBSITE.zip)
app.get('/SKSAKIB16_WEBSITE.zip', async (req, res) => {
  try {
    const zipPath = path.resolve(process.cwd(), 'public/SKSAKIB16_WEBSITE.zip');
    if (fs.existsSync(zipPath)) {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="SKSAKIB16_WEBSITE.zip"');
      return fs.createReadStream(zipPath).pipe(res);
    }
    const zipBuffer = await createProjectExportZip();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="SKSAKIB16_WEBSITE.zip"');
    res.setHeader('Content-Length', zipBuffer.length);
    return res.send(zipBuffer);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `ZIP তৈরিতে ব্যর্থ: ${err.message}` });
  }
});

app.get('/apk-converter-bot.zip', (req, res) => {
  const zipPath = path.resolve(process.cwd(), 'public/apk-converter-bot.zip');
  if (fs.existsSync(zipPath)) {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="apk-converter-bot.zip"');
    return fs.createReadStream(zipPath).pipe(res);
  }
  res.redirect('/api/project/export-zip');
});

app.get('/api/project/export-zip', async (req, res) => {
  try {
    const zipBuffer = await createProjectExportZip();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="SKSAKIB16_WEBSITE.zip"');
    res.setHeader('Content-Length', zipBuffer.length);
    res.send(zipBuffer);
  } catch (err: any) {
    res.status(500).json({ success: false, message: `ZIP তৈরিতে ব্যর্থ: ${err.message}` });
  }
});

// ================= APK FILE TO CODE DOWNLOADER API =================

// Extract uploaded .apk file (read-only) and return decoded XML/DEX/code + ZIP download link
app.post('/api/apk-code/extract', (req, res) => {
  const handleUpload = apkExtractUpload.fields([
    { name: 'apk', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]);

  handleUpload(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      const msg =
        uploadErr.code === 'LIMIT_FILE_SIZE'
          ? 'APK ফাইলটি ২৫০ MB সীমার চেয়ে বড়। অনুগ্রহ করে ২৫০ MB-এর নিচের APK আপলোড করুন।'
          : uploadErr.message || 'APK আপলোড করতে সমস্যা হয়েছে।';
      return res.status(400).json({ success: false, message: msg });
    }

    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const uploaded = files?.apk?.[0] || files?.file?.[0];
      if (!uploaded) {
        return res.status(400).json({
          success: false,
          message: 'অনুগ্রহ করে একটি .apk ফাইল আপলোড করুন।',
        });
      }

      const origName = uploaded.originalname || 'app.apk';
      if (!origName.toLowerCase().endsWith('.apk')) {
        return res.status(400).json({
          success: false,
          message: 'শুধুমাত্র .apk (Android Package) ফাইল গ্রহণযোগ্য।',
        });
      }

      const session = await extractApkArchive(uploaded.buffer, origName);
      botService.addLog(
        'success',
        `APK File to Code Extract সম্পন্ন: ${session.originalApkName} (${session.totalFiles} files -> ${session.zipFileName})`
      );

      return res.json({
        success: true,
        data: serializeExtractionResponse(session),
        message: `সফলভাবে ${session.originalApkName} Extract সম্পন্ন হয়েছে!`,
      });
    } catch (err: any) {
      botService.addLog('error', `APK Extract ব্যর্থ: ${err.message}`);
      return res.status(400).json({
        success: false,
        message: err.message || 'APK ফাইল Extract করতে সমস্যা হয়েছে।',
      });
    }
  });
});

// Inspect or download an individual extracted file (read-only decoded/original)
app.get('/api/apk-code/file/:extractId', async (req, res) => {
  const { extractId } = req.params;
  const entryPath = String(req.query.path || '');
  const mode = String(req.query.mode || 'decoded');
  const download = req.query.download === '1' || req.query.download === 'true';

  const session = apkExtractsMap.get(extractId);
  const baseName = path.basename(entryPath) || 'file';

  if (session) {
    const rawBuf = session.rawEntries.get(entryPath);
    const decodedText = session.decodedTexts.get(entryPath);

    if (!rawBuf && decodedText === undefined) {
      return res.status(404).json({ success: false, message: 'ফাইলটি APK-এর ভেতরে পাওয়া যায়নি।' });
    }

    if (download) {
      const outBuf =
        mode === 'decoded' && decodedText !== undefined
          ? Buffer.from(decodedText, 'utf8')
          : rawBuf || Buffer.from(decodedText || '', 'utf8');
      const outName =
        mode === 'decoded' && entryPath.toLowerCase().endsWith('.dex')
          ? `${baseName}_report.txt`
          : baseName;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', buildSafeContentDisposition(outName));
      res.setHeader('Content-Length', outBuf.length);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(outBuf);
    }

    if (decodedText !== undefined) {
      return res.json({
        success: true,
        path: entryPath,
        fileName: baseName,
        isBinary: false,
        content: decodedText,
        size: decodedText.length,
      });
    }

    return res.json({
      success: true,
      path: entryPath,
      fileName: baseName,
      isBinary: true,
      content: '',
      size: rawBuf?.length || 0,
      message: 'এটি একটি বাইনারি ফাইল (যেমন ছবি বা লাইব্রেরি)। ডাউনলোড বাটনে ক্লিক করে সংরক্ষণ করুন।',
    });
  }

  // Fallback: read individual entry from persisted ZIP on disk
  const persistedEntry = await resolvePersistedExtractEntry(extractId, entryPath);
  if (!persistedEntry) {
    return res.status(404).json({ success: false, message: 'ফাইলটি পাওয়া যায়নি বা সেশনের মেয়াদ শেষ হয়েছে।' });
  }

  if (download) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', buildSafeContentDisposition(baseName));
    res.setHeader('Content-Length', persistedEntry.buffer.length);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(persistedEntry.buffer);
  }

  if (persistedEntry.isText) {
    const content = persistedEntry.buffer.toString('utf8');
    return res.json({
      success: true,
      path: entryPath,
      fileName: baseName,
      isBinary: false,
      content,
      size: content.length,
    });
  }

  return res.json({
    success: true,
    path: entryPath,
    fileName: baseName,
    isBinary: true,
    content: '',
    size: persistedEntry.buffer.length,
    message: 'এটি একটি বাইনারি ফাইল (যেমন ছবি বা লাইব্রেরি)। ডাউনলোড বাটনে ক্লিক করে সংরক্ষণ করুন।',
  });
});

// Download complete extracted APK files + decoded code as ZIP named after the uploaded APK
app.get('/api/apk-code/download/:extractId', (req, res) => {
  const { extractId } = req.params;
  const resolved = resolvePersistedExtractZip(extractId);
  if (!resolved) {
    return res.status(404).json({
      success: false,
      message: 'Extract করা ZIP ফাইলটি পাওয়া যায়নি বা মেয়াদ শেষ হয়েছে। অনুগ্রহ করে APK পুনরায় আপলোড করুন।',
    });
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', buildSafeContentDisposition(resolved.zipFileName));
  res.setHeader('Content-Length', resolved.zipBuffer.length);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(resolved.zipBuffer);
});

// ================= ADMIN WEB CONTROL PANEL API =================

// Active admin sessions persisted locally across server restarts & forgot password OTP store
const adminSessionsFile = path.resolve(process.cwd(), 'hosted_sites/.admin_sessions.json');
const adminSessions = new Set<string>();

try {
  if (fs.existsSync(adminSessionsFile)) {
    const parsed = JSON.parse(fs.readFileSync(adminSessionsFile, 'utf8'));
    if (Array.isArray(parsed)) {
      parsed.forEach((tok) => {
        if (typeof tok === 'string' && tok.trim()) adminSessions.add(tok);
      });
    }
  }
} catch {}

function persistAdminSessions() {
  try {
    const dir = path.dirname(adminSessionsFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(adminSessionsFile, JSON.stringify(Array.from(adminSessions)), 'utf8');
  } catch {}
}

interface OtpSession {
  email: string;
  otp: string;
  expiresAt: number;
  verified: boolean;
  attempts: number;
  resetToken?: string;
}
const forgotPasswordOtps = new Map<string, OtpSession>();

const requireAdminAuth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || (req.headers['x-admin-token'] as string);

  if (!token || !adminSessions.has(token)) {
    return res.status(401).json({
      success: false,
      message: 'অননুমোদিত অ্যাক্সেস! অনুগ্রহ করে অ্যাডমিন পাসওয়ার্ড দিয়ে লগইন করুন।',
    });
  }
  next();
};

const adminLoginAttempts = new Map<string, { count: number; blockedUntil: number }>();

// 10. Admin Login
app.post('/api/admin/login', async (req, res) => {
  const clientIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.ip) || 'unknown';
  const settings = await firebaseService.getAdminSettings();
  const maxAttempts = Math.min(20, Math.max(3, Number(settings.loginAttemptLimit || 5)));

  const tracker = adminLoginAttempts.get(clientIp);
  if (tracker && tracker.blockedUntil > Date.now()) {
    const minsLeft = Math.max(1, Math.ceil((tracker.blockedUntil - Date.now()) / 60000));
    return res.status(429).json({
      success: false,
      message: `অনেকবার ভুল লগইন প্রচেষ্টার কারণে নিরাপত্তার জন্য ${minsLeft} মিনিট ব্লক করা হয়েছে।`,
    });
  }

  const { username, password } = req.body || {};
  const inputUser = String(username || '').trim();
  const inputPass = String(password || '');
  const expectedUser = (settings.adminName || process.env.ADMIN_USERNAME || 'admin').trim();
  const expectedEmail = (settings.adminEmail || 'sk.sakibpro1@gmail.com').trim().toLowerCase();
  const hashedInput = hashAdminPassword(inputPass);

  const allowedUser =
    Boolean(inputUser) &&
    (inputUser === expectedUser ||
      inputUser.toLowerCase() === expectedEmail ||
      inputUser === 'admin');

  const canUseDefaultFallback = !settings.passwordCustomized;
  const defaultFallbackPass = process.env.ADMIN_PASSWORD || 'admin123456';
  const isValidPass =
    hashedInput === settings.adminPasswordHash ||
    (canUseDefaultFallback && inputPass === defaultFallbackPass);

  if (allowedUser && isValidPass) {
    adminLoginAttempts.delete(clientIp);
    adminCredVault.savePassword(inputPass);
    const sessionToken = `adm_${Math.random().toString(36).substring(2)}${Date.now().toString(36)}`;
    adminSessions.add(sessionToken);
    persistAdminSessions();

    firebaseService.log('info', `অ্যাডমিন লগইন সফল: ${inputUser}`, 'admin_panel').catch(() => {});

    return res.json({
      success: true,
      message: 'অ্যাডমিন লগইন সফল হয়েছে!',
      token: sessionToken,
      user: {
        username: settings.adminName || 'Admin',
        email: settings.adminEmail,
        role: 'superadmin',
      },
    });
  }

  const prevCount = tracker && tracker.blockedUntil <= Date.now() ? tracker.count : 0;
  const nextCount = prevCount + 1;
  if (nextCount >= maxAttempts) {
    adminLoginAttempts.set(clientIp, {
      count: nextCount,
      blockedUntil: Date.now() + 15 * 60 * 1000,
    });
  } else {
    adminLoginAttempts.set(clientIp, { count: nextCount, blockedUntil: 0 });
  }

  firebaseService.log('warn', `ব্যর্থ অ্যাডমিন লগইন প্রচেষ্টা: ${inputUser || 'unknown'}`, 'admin_panel').catch(() => {});
  return res.status(401).json({
    success: false,
    message: 'ভুল ইউজারনেম অথবা পাসওয়ার্ড!',
  });
});

// 11. Admin Logout
app.post('/api/admin/logout', requireAdminAuth, (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || (req.headers['x-admin-token'] as string);
  if (token) {
    adminSessions.delete(token);
    persistAdminSessions();
  }
  res.json({ success: true, message: 'সফলভাবে লগআউট করা হয়েছে।' });
});

// 12. Verify Admin Session
app.get('/api/admin/me', requireAdminAuth, async (req, res) => {
  const settings = await firebaseService.getAdminSettings();
  res.json({
    success: true,
    user: {
      username: settings.adminName || 'Admin',
      email: settings.adminEmail,
      role: 'superadmin',
    },
  });
});

// 12.b. Forgot Password OTP Flow (Admin enters Gmail -> matched against hidden Admin Gmail -> OTP to Inbox -> Verify reveals password & allows change)
app.post('/api/admin/auth/forgot-password/send', async (req, res) => {
  const { email, idToken } = req.body || {};
  const inputEmail = String(email || '').trim().toLowerCase();
  const authHeader = req.headers.authorization || '';
  const gmailAccessToken = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!inputEmail || !inputEmail.includes('@')) {
    return res.status(400).json({
      success: false,
      message: 'অনুগ্রহ করে আপনার অ্যাডমিন জিমেইল ঠিকানা লিখুন।',
    });
  }

  const settings = await firebaseService.getAdminSettings();
  const configuredAdminEmail = (settings.adminEmail || 'sk.sakibpro1@gmail.com').trim().toLowerCase();
  if (!configuredAdminEmail || !configuredAdminEmail.includes('@')) {
    return res.status(400).json({
      success: false,
      message: 'অ্যাডমিন প্যানেলে কোনো বৈধ জিমেইল ঠিকানা সেট করা নেই।',
    });
  }

  if (inputEmail !== configuredAdminEmail) {
    botService.addLog('warn', `অ্যাডমিন পাসওয়ার্ড রিসেট ব্যর্থ (ভুল জিমেইল প্রচেষ্টা: ${inputEmail})`);
    return res.status(404).json({
      success: false,
      message: 'এই জিমেইল ঠিকানাটি অ্যাডমিন প্যানেলে সেট করা জিমেইলের সাথে মিলছে না।',
    });
  }

  const emailKey = configuredAdminEmail;
  const otp = crypto.randomInt(100000, 1000000).toString();
  const expiryMinutes = settings.otpExpiryMinutes || 5;
  const expiresAt = Date.now() + expiryMinutes * 60 * 1000;

  forgotPasswordOtps.set(emailKey, {
    email: emailKey,
    otp,
    expiresAt,
    verified: false,
    attempts: 0,
  });

  botService.addLog('info', 'অ্যাডমিন পাসওয়ার্ড রিসেট OTP ইমেইল পাঠানো হচ্ছে (যাচাইকৃত অ্যাডমিন জিমেইলে)');

  // 1. Try Gmail SMTP first if configured in Admin Security Settings or .env
  const smtpStatus = mailerService.getPublicStatus();
  if (smtpStatus.configured) {
    const mailResult = await mailerService.sendOtpEmail({
      to: configuredAdminEmail,
      otp,
      siteName: settings.siteName || 'APK Converter Bot Studio',
      expiryMinutes,
    });

    if (mailResult.sent) {
      return res.json({
        success: true,
        deliveryMethod: 'gmail_smtp',
        message:
          '৬ সংখ্যার OTP কোড আপনার জিমেইল ইনবক্সে পাঠানো হয়েছে! অনুগ্রহ করে Gmail Inbox বা Spam ফোল্ডার চেক করুন।',
      });
    }
  }

  // 2. Official Google Gmail API delivery (no App Password required)
  if (!gmailAccessToken) {
    forgotPasswordOtps.delete(emailKey);
    return res.status(401).json({
      success: false,
      needsGmailAuth: true,
      message: 'আপনার জিমেইলে OTP পাঠাতে Google অ্যাকাউন্ট অনুমোদন দিন।',
    });
  }

  // Verify the Google token belongs strictly to the configured Admin Gmail account
  let tokenMatchesAdmin = false;
  if (idToken) {
    const verifiedFb = await registeredUsersService.verifyFirebaseIdToken(String(idToken));
    if (verifiedFb && verifiedFb.emailVerified && verifiedFb.email === configuredAdminEmail) {
      tokenMatchesAdmin = true;
    }
  }

  if (!tokenMatchesAdmin) {
    try {
      const infoRes = await fetch(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(gmailAccessToken)}`
      );
      const infoJson = (await infoRes.json().catch(() => null)) as any;
      if (
        infoRes.ok &&
        String(infoJson?.email || '').trim().toLowerCase() === configuredAdminEmail
      ) {
        tokenMatchesAdmin = true;
      }
    } catch {}
  }

  if (!tokenMatchesAdmin) {
    forgotPasswordOtps.delete(emailKey);
    return res.status(401).json({
      success: false,
      needsGmailAuth: true,
      message: 'অনুগ্রহ করে আপনার অ্যাডমিন জিমেইল অ্যাকাউন্ট দিয়েই Google অনুমোদন দিন।',
    });
  }

  const gmailApiResult = await mailerService.sendOtpViaGmailApi({
    accessToken: gmailAccessToken,
    to: configuredAdminEmail,
    fromEmail: configuredAdminEmail,
    otp,
    siteName: settings.siteName || 'APK Converter Bot Studio',
    expiryMinutes,
  });

  if (gmailApiResult.sent) {
    return res.json({
      success: true,
      deliveryMethod: 'gmail_api',
      message:
        '৬ সংখ্যার OTP কোড আপনার জিমেইল ইনবক্সে পাঠানো হয়েছে! অনুগ্রহ করে আপনার Gmail Inbox চেক করুন।',
    });
  }

  forgotPasswordOtps.delete(emailKey);
  const errLower = String(gmailApiResult.errorMessage || '').toLowerCase();
  const isAuthOrScopeError =
    errLower.includes('401') ||
    errLower.includes('403') ||
    errLower.includes('invalid') ||
    errLower.includes('insufficient') ||
    errLower.includes('scope') ||
    errLower.includes('credentials');

  return res.status(isAuthOrScopeError ? 401 : 502).json({
    success: false,
    needsGmailAuth: isAuthOrScopeError,
    message: isAuthOrScopeError
      ? 'জিমেইল অ্যাকাউন্ট থেকে ইমেইল পাঠানোর অনুমতি পুনরায় যাচাই করুন।'
      : `জিমেইলে OTP ইমেইল পাঠানো যায়নি: ${gmailApiResult.errorMessage || 'Gmail API ত্রুটি'}`,
  });
});

app.post('/api/admin/auth/forgot-password/verify', async (req, res) => {
  const { email, otp } = req.body || {};
  if (!otp || !String(otp).trim()) {
    return res.status(400).json({ success: false, message: '৬ সংখ্যার ওটিপি (OTP) প্রদান করা আবশ্যক।' });
  }

  const settings = await firebaseService.getAdminSettings();
  const emailKey = (settings.adminEmail || 'sk.sakibpro1@gmail.com').trim().toLowerCase();
  if (email && String(email).trim().toLowerCase() !== emailKey) {
    return res.status(404).json({ success: false, message: 'জিমেইল ঠিকানা সঠিক নয়।' });
  }

  const session = forgotPasswordOtps.get(emailKey);
  if (!session) {
    return res.status(400).json({ success: false, message: 'কোনো ওটিপি রিকোয়েস্ট পাওয়া যায়নি। পুনরায় ওটিপি পাঠান।' });
  }

  if (Date.now() > session.expiresAt) {
    forgotPasswordOtps.delete(emailKey);
    return res.status(400).json({ success: false, message: 'ওটিপির মেয়াদ শেষ হয়ে গেছে। পুনরায় ওটিপি পাঠান।' });
  }

  if (session.otp !== String(otp).trim()) {
    session.attempts += 1;
    if (session.attempts >= 5) {
      forgotPasswordOtps.delete(emailKey);
      return res.status(429).json({
        success: false,
        message: 'অনেকবার ভুল ওটিপি দেওয়ার কারণে সেশন বাতিল হয়েছে। অনুগ্রহ করে নতুন ওটিপি পাঠান।',
      });
    }
    return res.status(400).json({ success: false, message: 'ভুল ওটিপি (OTP)! সঠিক ৬ সংখ্যার কোড লিখুন।' });
  }

  session.verified = true;
  const resetToken = `rst_${crypto.randomBytes(24).toString('hex')}`;
  session.resetToken = resetToken;

  const currentPassword = adminCredVault.getPassword(Boolean(settings.passwordCustomized));

  return res.json({
    success: true,
    message: 'ওটিপি সফলভাবে যাচাই করা হয়েছে!',
    resetToken,
    adminUsername: settings.adminName || 'Admin',
    currentPassword,
  });
});

app.post('/api/admin/auth/forgot-password/reset', async (req, res) => {
  const { email, resetToken, newPassword } = req.body || {};
  if (!resetToken || !newPassword) {
    return res.status(400).json({ success: false, message: 'সকল তথ্য প্রদান করা আবশ্যক।' });
  }

  if (String(newPassword).length < 6) {
    return res.status(400).json({ success: false, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
  }

  const settings = await firebaseService.getAdminSettings();
  const emailKey = (settings.adminEmail || 'sk.sakibpro1@gmail.com').trim().toLowerCase();
  if (email && String(email).trim().toLowerCase() !== emailKey) {
    return res.status(401).json({ success: false, message: 'অননুমোদিত জিমেইল সেশন।' });
  }

  const session = forgotPasswordOtps.get(emailKey);
  if (!session || !session.verified || session.resetToken !== resetToken) {
    return res.status(401).json({ success: false, message: 'অননুমোদিত বা মেয়াদোত্তীর্ণ রিসেট সেশন।' });
  }

  const newHash = hashAdminPassword(String(newPassword));
  await firebaseService.updateAdminSettings({
    adminPasswordHash: newHash,
    passwordCustomized: true,
  });
  adminCredVault.savePassword(String(newPassword));

  forgotPasswordOtps.delete(emailKey);
  adminSessions.clear();
  persistAdminSessions();

  botService.addLog('success', 'OTP যাচাইয়ের মাধ্যমে অ্যাডমিন পাসওয়ার্ড সফলভাবে রিসেট করা হয়েছে।');

  return res.json({
    success: true,
    message: 'নতুন পাসওয়ার্ড সফলভাবে সেট করা হয়েছে! এখন নতুন পাসওয়ার্ড দিয়ে অ্যাডমিন প্যানেলে লগইন করুন।',
  });
});

app.post('/api/admin/logout-all', requireAdminAuth, (req, res) => {
  adminSessions.clear();
  persistAdminSessions();
  botService.addLog('info', 'অ্যাডমিন সমস্ত ডিভাইস থেকে লগআউট করেছেন।');
  return res.json({ success: true, message: 'সকল ডিভাইস থেকে সফলভাবে লগআউট করা হয়েছে।' });
});

// 13. Admin Overview & Real-time Metrics
app.get('/api/admin/overview', requireAdminAuth, async (req, res) => {
  try {
    const botStatus = botService.getStatus();
    const [config, adminSettings, telegramUsers, conversions] = await Promise.all([
      firebaseService.getBotConfig(),
      firebaseService.getAdminSettings(),
      firebaseService.getAllUsers(),
      firebaseService.getAllConversions(),
    ]);
    const gmailUsers = registeredUsersService.getAllUsers();
    const allCombinedUsers = [
      ...gmailUsers,
      ...telegramUsers.map((u) => ({ ...u, authType: 'telegram' })),
    ];
    const hostedSites = hostingService.getAllSites(getRequestBaseOrigin(req));
    const recentLogs = firebaseService.getRecentLogs(20);

    const mem = process.memoryUsage();
    const memoryFormatted = `${Math.round(mem.rss / (1024 * 1024))} MB`;

    res.json({
      success: true,
      data: {
        bot: {
          isOnline: botStatus.isOnline,
          isPolling: botStatus.isPolling,
          mode: botStatus.mode,
          webhookUrl: botStatus.webhookUrl,
          isRestarting: botStatus.isRestarting,
          consecutiveErrors: botStatus.consecutiveErrors,
          botInfo: botStatus.botInfo,
          totalBuilds: botStatus.totalBuilds,
          uptimeSeconds: Math.floor(process.uptime()),
          dualMode: botStatus.dualMode,
          triMode: botStatus.triMode,
          quadMode: botStatus.quadMode,
          pentaMode: botStatus.pentaMode,
          activeBotsCount: botStatus.activeBotsCount,
          bot1: botStatus.bot1,
          bot2: botStatus.bot2,
          bot3: botStatus.bot3,
          bot4: botStatus.bot4,
          bot5: botStatus.bot5,
        },
        stats: {
          totalUsers: allCombinedUsers.length,
          gmailUsersCount: gmailUsers.length,
          blockedUsers: allCombinedUsers.filter((u) => u.status === 'blocked' || u.isBlocked).length,
          totalConversions: conversions.length,
          activeBuildsCount: buildsMap.size,
          totalHostedSites: hostedSites.length,
          totalHostedVisits: hostedSites.reduce((sum, s) => sum + (s.visits || 0), 0),
          totalApkExtracts: apkExtractsMap.size,
          memoryUsage: memoryFormatted,
        },
        adminSettings: {
          siteName: adminSettings.siteName,
          adminName: adminSettings.adminName,
          adminEmail: adminSettings.adminEmail,
          logoUrl: adminSettings.logoHidden ? '' : adminSettings.logoUrl,
          logoDataUrl: adminSettings.logoHidden ? '' : adminSettings.logoDataUrl || '',
          logoHidden: Boolean(adminSettings.logoHidden),
          siteLanguage: adminSettings.siteLanguage === 'en' ? 'en' : 'bn',
          updatedAt: adminSettings.updatedAt,
        },
        config,
        recentLogs,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 14. Bot Controls (Start / Stop / Restart / Mode Switch - supports bot1..bot5 or all)
app.post('/api/admin/bot/action', requireAdminAuth, async (req, res) => {
  const { action, mode, webhookUrl, botId = 'all' } = req.body;
  getRequestBaseOrigin(req);
  const target: 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6' | 'both' | 'all' =
    botId === 'bot1' ||
    botId === 'bot2' ||
    botId === 'bot3' ||
    botId === 'bot4' ||
    botId === 'bot5' ||
    botId === 'bot6' ||
    botId === 'both' ||
    botId === 'all'
      ? botId
      : 'all';

  try {
    if (action === 'start') {
      const result = await botService.startBot(target);
      return res.status(result.success ? 200 : 400).json(result);
    } else if (action === 'stop') {
      const result = await botService.stopBot(target);
      return res.status(result.success ? 200 : 400).json(result);
    } else if (action === 'restart') {
      const result = await botService.restartBot(target);
      return res.status(result.success ? 200 : 400).json(result);
    } else if (action === 'switch-mode') {
      if (!mode || (mode !== 'polling' && mode !== 'webhook')) {
        return res.status(400).json({ success: false, message: 'সঠিক মোড নির্বাচন করুন (polling বা webhook)।' });
      }
      const result = await botService.setMode(mode, webhookUrl, target);
      return res.status(result.success ? 200 : 400).json(result);
    } else {
      return res.status(400).json({ success: false, message: 'অজানা অ্যাকশন।' });
    }
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 15. Conversions List & Delete
app.get('/api/admin/conversions', requireAdminAuth, async (req, res) => {
  try {
    const list = await firebaseService.getAllConversions();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/admin/conversions/:id', requireAdminAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const build = buildsMap.get(id);
    if (build && fs.existsSync(build.filePath)) {
      try {
        fs.unlinkSync(build.filePath);
      } catch {}
      buildsMap.delete(id);
    }
    await firebaseService.deleteConversion(id);
    botService.addLog('info', `অ্যাডমিন বিল্ড ডিলিট করেছেন: ${id}`);
    res.json({ success: true, message: 'APK কনভার্সন সফলভাবে ডিলিট করা হয়েছে।' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 15b. Firebase Gmail Login & Auto-Registration Session Verification (Zero Plaintext Passwords)
app.post('/api/auth/firebase-session', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const authHeader = String(req.headers.authorization || '');
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const idToken = String(req.body?.idToken || bearerToken || '').trim();

    if (!idToken) {
      return res.status(400).json({ success: false, message: 'Firebase Auth টোকেন প্রয়োজন।' });
    }

    const result = await registeredUsersService.verifyAndUpsertFirebaseSession(idToken);
    if (result.user.status === 'blocked') {
      return res.status(403).json({
        success: false,
        blocked: true,
        user: result.user,
        message: 'আপনার অ্যাকাউন্টটি অ্যাডমিন কর্তৃক ব্লক করা হয়েছে।',
      });
    }

    if (result.isNewUser) {
      botService.addLog('info', `নতুন Gmail ইউজার রেজিস্টার হয়েছে: ${result.user.displayName} (${result.user.email})`);

      // ✉️ Automated Welcome Email Notification: sent immediately to user's Gmail address upon registration
      try {
        const siteSettings = await firebaseService.getAdminSettings();
        const currentSiteName = siteSettings?.siteName || 'APK Converter Bot Studio';
        const hostUrl = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

        mailerService
          .sendWelcomeEmail({
            to: result.user.email,
            userName: result.user.displayName,
            siteName: currentSiteName,
            siteUrl: hostUrl,
          })
          .then((mailRes) => {
            if (mailRes.sent) {
              registeredUsersService.recordWelcomeEmailSent(result.user.uid);
              botService.addLog(
                'info',
                `✉️ অ্যাকাউন্ট খোলার স্বাগতম ইমেইল সফলভাবে পাঠানো হয়েছে: ${result.user.email}`
              );
            } else if (mailRes.reason === 'not_configured') {
              botService.addLog(
                'warn',
                `⚠️ নতুন অ্যাকাউন্ট খোলা হয়েছে (${result.user.email}), কিন্তু Gmail SMTP/App Password কনফিগার না থাকায় স্বাগতম ইমেইল পাঠানো যায়নি।`
              );
            } else {
              botService.addLog(
                'warn',
                `⚠️ স্বাগতম ইমেইল পাঠাতে সমস্যা (${mailRes.errorMessage}): ${result.user.email}`
              );
            }
          })
          .catch((err) => {
            botService.addLog(
              'warn',
              `⚠️ স্বাগতম ইমেইল ব্যাকগ্রাউন্ড প্রসেসিং ত্রুটি: ${err?.message || err}`
            );
          });
      } catch (mailErr: any) {
        botService.addLog('warn', `⚠️ স্বাগতম ইমেইল ট্রিগার ব্যর্থ: ${mailErr?.message || mailErr}`);
      }
    }

    return res.json({
      success: true,
      isNewUser: result.isNewUser,
      user: result.user,
    });
  } catch (err: any) {
    return res.status(401).json({
      success: false,
      message: err?.message || 'Google Authentication যাচাই করা যায়নি।',
    });
  }
});

// 16a. Dedicated Admin Gmail User List Management (List, Block/Unblock, Delete)
app.get('/api/admin/gmail-users', requireAdminAuth, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const gmailUsers = registeredUsersService.getAllUsers();
    res.json({ success: true, data: gmailUsers });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/gmail-users/:userId/status', requireAdminAuth, (req, res) => {
  const { userId } = req.params;
  const { status } = req.body;
  if (!status || (status !== 'active' && status !== 'blocked')) {
    return res.status(400).json({ success: false, message: 'সঠিক স্ট্যাটাস (active বা blocked) প্রদান করুন।' });
  }

  try {
    const updated = registeredUsersService.updateUserStatus(userId, status);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Gmail ইউজার পাওয়া যায়নি।' });
    }
    botService.addLog('info', `অ্যাডমিন Gmail ইউজার ${updated.email} স্ট্যাটাস পরিবর্তন করেছেন: ${status}`);
    return res.json({
      success: true,
      message: status === 'blocked' ? 'Gmail ইউজার সফলভাবে ব্লক করা হয়েছে।' : 'Gmail ইউজার সফলভাবে আনব্লক করা হয়েছে।',
      data: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/admin/gmail-users/:userId', requireAdminAuth, (req, res) => {
  const { userId } = req.params;
  try {
    const deleted = registeredUsersService.deleteUser(userId);
    botService.addLog('info', `অ্যাডমিন Gmail ইউজার অ্যাকাউন্ট ডিলিট করেছেন: ${userId}`);
    return res.json({
      success: true,
      deletedInServer: deleted,
      message: 'Gmail ইউজার অ্যাকাউন্ট সফলভাবে ডিলিট করা হয়েছে।',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 16a2. Admin Manual / Resend Welcome Email to specific registered user
app.post('/api/admin/gmail-users/:userId/send-welcome-email', requireAdminAuth, async (req, res) => {
  const { userId } = req.params;
  try {
    const user = registeredUsersService.getUserByUid(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Gmail ইউজার পাওয়া যায়নি।' });
    }

    const siteSettings = await firebaseService.getAdminSettings();
    const currentSiteName = siteSettings?.siteName || 'APK Converter Bot Studio';
    const hostUrl = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const mailRes = await mailerService.sendWelcomeEmail({
      to: user.email,
      userName: user.displayName,
      siteName: currentSiteName,
      siteUrl: hostUrl,
    });

    if (!mailRes.sent) {
      if (mailRes.reason === 'not_configured') {
        return res.status(400).json({
          success: false,
          message:
            'Gmail SMTP বা App Password কনফিগার করা নেই। অনুগ্রহ করে অ্যাডমিন সেটিংস থেকে Gmail App Password সেট করুন।',
        });
      }
      return res.status(500).json({
        success: false,
        message: mailRes.errorMessage || 'Welcome ইমেইল পাঠাতে ব্যর্থ হয়েছে।',
      });
    }

    registeredUsersService.recordWelcomeEmailSent(userId);
    botService.addLog('info', `✉️ অ্যাডমিন কর্তৃক স্বাগতম ইমেইল পাঠানো হয়েছে: ${user.email}`);

    return res.json({
      success: true,
      message: `${user.email} ঠিকানায় স্বাগতম (Welcome) ইমেইল সফলভাবে পাঠানো হয়েছে!`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'এরর ঘটেছে।' });
  }
});

// 16a3. Admin Test Welcome Email to any address
app.post('/api/admin/settings/test-welcome-email', requireAdminAuth, async (req, res) => {
  try {
    const recipient = String(req.body?.recipient || '').trim();
    const siteSettings = await firebaseService.getAdminSettings();
    const currentSiteName = siteSettings?.siteName || 'APK Converter Bot Studio';
    const targetEmail = recipient || siteSettings?.adminEmail || 'sk.sakibpro1@gmail.com';
    const hostUrl = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const mailRes = await mailerService.sendWelcomeEmail({
      to: targetEmail,
      userName: 'টেস্ট ব্যবহারকারী',
      siteName: currentSiteName,
      siteUrl: hostUrl,
    });

    if (!mailRes.sent) {
      return res.status(400).json({
        success: false,
        message:
          mailRes.errorMessage ||
          'Gmail SMTP কনফিগার করা নেই বা পাঠানো ব্যর্থ হয়েছে। অ্যাডমিন সেটিংস থেকে Gmail App Password চেক করুন।',
      });
    }

    return res.json({
      success: true,
      message: `${targetEmail} ঠিকানায় টেস্ট Welcome ইমেইল সফলভাবে পাঠানো হয়েছে!`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'এরর ঘটেছে।' });
  }
});

// 16b. Registered Gmail & Telegram Users List + Status Management
app.get('/api/admin/users', requireAdminAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const gmailUsers = registeredUsersService.getAllUsers();
    const telegramUsers = (await firebaseService.getAllUsers()).map((u) => ({
      ...u,
      authType: 'telegram' as const,
    }));
    const combined = [...gmailUsers, ...telegramUsers].sort(
      (a, b) => new Date(b.lastActive || 0).getTime() - new Date(a.lastActive || 0).getTime()
    );
    res.json({ success: true, data: combined });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/users/:userId/status', requireAdminAuth, async (req, res) => {
  const { userId } = req.params;
  const { status } = req.body;
  if (!status || (status !== 'active' && status !== 'blocked')) {
    return res.status(400).json({ success: false, message: 'সঠিক স্ট্যাটাস (active বা blocked) প্রদান করুন।' });
  }

  try {
    let updated: any = null;
    if (registeredUsersService.hasUser(userId)) {
      updated = registeredUsersService.updateUserStatus(userId, status);
    } else {
      updated = await firebaseService.updateUserStatus(userId, status);
    }
    botService.addLog('info', `অ্যাডমিন ইউজার ${userId} স্ট্যাটাস পরিবর্তন করেছেন: ${status}`);
    res.json({
      success: true,
      message: status === 'blocked' ? 'ইউজার সফলভাবে ব্লক করা হয়েছে।' : 'ইউজার সফলভাবে আনব্লক করা হয়েছে।',
      data: updated,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Direct Logo Asset Routes (always return real image bytes, never HTML SPA fallback)
app.get('/assets/site-logo.png', async (_req, res) => {
  try {
    const resolved = await resolveCurrentSiteLogoBuffer();
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(resolved.buffer);
  } catch {
    const fallback = await resolveDefaultLogoBuffer();
    res.setHeader('Content-Type', fallback.mimeType);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.send(fallback.buffer);
  }
});

app.get('/assets/default-app-icon.png', async (_req, res) => {
  const fallback = await resolveDefaultLogoBuffer();
  res.setHeader('Content-Type', fallback.mimeType);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(fallback.buffer);
});

app.get('/api/public/logo', async (_req, res) => {
  const resolved = await resolveCurrentSiteLogoBuffer();
  res.setHeader('Content-Type', resolved.mimeType);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(resolved.buffer);
});

// 17. Admin Settings System
app.get('/api/public/settings', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const adminSettings = await firebaseService.getAdminSettings();
    const botConfig = await firebaseService.getBotConfig();
    const logoHidden = Boolean(adminSettings.logoHidden);
    const resolvedLogo = logoHidden
      ? { isCustom: false }
      : await resolveCurrentSiteLogoBuffer();
    const effectiveLogoUrl = logoHidden
      ? ''
      : resolvedLogo.isCustom
        ? '/assets/site-logo.png'
        : '/assets/default-app-icon.png';
    const googleSiteVerification = parseGoogleVerificationCode(
      adminSettings.googleSiteVerification || process.env.GOOGLE_SITE_VERIFICATION || ''
    );

    const safeBotName =
      (adminSettings.adminName && !adminSettings.adminName.includes('@') ? adminSettings.adminName : '') ||
      (botConfig.botName && !botConfig.botName.includes('@') ? botConfig.botName : '') ||
      'APK Converter Bot';

    res.json({
      success: true,
      siteName: adminSettings.siteName || botConfig.defaultAppName || 'APK Converter Bot Studio',
      logoUrl: effectiveLogoUrl,
      logoDataUrl: !logoHidden && resolvedLogo.isCustom ? adminSettings.logoDataUrl || '' : '',
      hasCustomLogo: !logoHidden && resolvedLogo.isCustom,
      logoHidden,
      botName: safeBotName,
      googleSiteVerification,
      seoDescription: adminSettings.seoDescription || '',
      siteTagline: adminSettings.siteTagline || '',
      announcementBanner: adminSettings.announcementBanner || '',
      announcementType: adminSettings.announcementType || 'emerald',
      themeAccent: adminSettings.themeAccent || 'emerald',
      footerText: adminSettings.footerText || '',
      customSectionTitle: adminSettings.customSectionTitle || '',
      customSectionHtml: sanitizeCustomHtml(adminSettings.customSectionHtml || ''),
      customCss: sanitizeCustomCss(adminSettings.customCss || ''),
      siteColorHex: normalizeHex(adminSettings.siteColorHex || ''),
      siteColorName: adminSettings.siteColorName || '',
      siteColorId: Number(adminSettings.siteColorId || 0),
      siteLanguage: adminSettings.siteLanguage === 'en' ? 'en' : 'bn',
      maintenanceMode: Boolean(botConfig.maintenanceMode),
      maintenanceMessage: botConfig.maintenanceMessage || '',
      passwordCustomized: Boolean(adminSettings.passwordCustomized),
    });
  } catch {
    res.json({
      success: true,
      siteName: 'APK Converter Bot Studio',
      logoUrl: '/assets/default-app-icon.png',
      logoDataUrl: '',
      hasCustomLogo: false,
      logoHidden: false,
      botName: 'APK Converter Bot',
      googleSiteVerification: parseGoogleVerificationCode(process.env.GOOGLE_SITE_VERIFICATION || ''),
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
      maintenanceMode: false,
      maintenanceMessage: '',
      passwordCustomized: false,
    });
  }
});

app.get('/api/admin/settings', requireAdminAuth, async (req, res) => {
  try {
    const adminSettings = await firebaseService.getAdminSettings();
    const botConfig = await firebaseService.getBotConfig();
    res.json({
      success: true,
      data: {
        ...adminSettings,
        googleSiteVerification: parseGoogleVerificationCode(
          adminSettings.googleSiteVerification || process.env.GOOGLE_SITE_VERIFICATION || ''
        ),
        smtpStatus: mailerService.getPublicStatus(),
        maintenanceMode: botConfig.maintenanceMode,
        maintenanceMessage: botConfig.maintenanceMessage,
        botName: botConfig.botName,
        defaultAppName: botConfig.defaultAppName,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/settings', requireAdminAuth, async (req, res) => {
  try {
    const {
      siteName,
      adminName,
      adminEmail,
      loginAttemptLimit,
      otpExpiryMinutes,
      sessionTimeoutMinutes,
      maintenanceMode,
      maintenanceMessage,
      botName,
      defaultAppName,
      googleSiteVerification,
      seoDescription,
      smtpEmail,
      smtpAppPassword,
      clearSmtp,
    } = req.body;

    if (clearSmtp) {
      mailerService.clearVaultConfig();
    } else if (smtpEmail && String(smtpEmail).trim() && (smtpAppPassword && String(smtpAppPassword).trim())) {
      mailerService.saveVaultConfig(String(smtpEmail), String(smtpAppPassword));
    } else if (smtpEmail && String(smtpEmail).trim() && mailerService.getPublicStatus().source === 'vault') {
      mailerService.saveVaultConfig(String(smtpEmail));
    }

    const updatedAdminSettings = await firebaseService.updateAdminSettings({
      ...(siteName !== undefined ? { siteName: String(siteName).trim() } : {}),
      ...(adminName !== undefined ? { adminName: String(adminName).trim() } : {}),
      ...(adminEmail !== undefined ? { adminEmail: String(adminEmail).trim() } : {}),
      ...(loginAttemptLimit !== undefined ? { loginAttemptLimit: Number(loginAttemptLimit) } : {}),
      ...(otpExpiryMinutes !== undefined ? { otpExpiryMinutes: Number(otpExpiryMinutes) } : {}),
      ...(sessionTimeoutMinutes !== undefined ? { sessionTimeoutMinutes: Number(sessionTimeoutMinutes) } : {}),
      ...(googleSiteVerification !== undefined
        ? { googleSiteVerification: parseGoogleVerificationCode(String(googleSiteVerification)) }
        : {}),
      ...(seoDescription !== undefined ? { seoDescription: String(seoDescription).trim().slice(0, 320) } : {}),
    });

    if (
      maintenanceMode !== undefined ||
      maintenanceMessage !== undefined ||
      botName !== undefined ||
      defaultAppName !== undefined ||
      siteName !== undefined
    ) {
      await firebaseService.updateBotConfig({
        ...(defaultAppName !== undefined ? { defaultAppName: String(defaultAppName) } : siteName !== undefined ? { defaultAppName: String(siteName) } : {}),
        ...(botName !== undefined ? { botName: String(botName) } : {}),
        ...(maintenanceMode !== undefined ? { maintenanceMode: Boolean(maintenanceMode) } : {}),
        ...(maintenanceMessage !== undefined ? { maintenanceMessage: String(maintenanceMessage) } : {}),
      });
    }

    botService.addLog('info', 'অ্যাডমিন সেটিংস এবং নিরাপত্তা সিস্টেম আপডেট করা হয়েছে।');
    res.json({
      success: true,
      data: {
        ...updatedAdminSettings,
        smtpStatus: mailerService.getPublicStatus(),
      },
      message: 'সেটিংস সফলভাবে সংরক্ষিত হয়েছে!',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Test Gmail SMTP OTP Delivery
app.post('/api/admin/settings/smtp/test', requireAdminAuth, async (req, res) => {
  try {
    const { smtpEmail, smtpAppPassword, recipientEmail } = req.body || {};
    const settings = await firebaseService.getAdminSettings();
    const targetEmail = String(recipientEmail || settings.adminEmail || 'sk.sakibpro1@gmail.com').trim();
    const result = await mailerService.sendTestEmail({
      to: targetEmail,
      siteName: settings.siteName || 'APK Converter Bot Studio',
      overrideEmail: smtpEmail ? String(smtpEmail).trim() : undefined,
      overrideAppPassword: smtpAppPassword ? String(smtpAppPassword).trim() : undefined,
    });

    if (result.sent) {
      return res.json({
        success: true,
        smtpStatus: mailerService.getPublicStatus(),
        message: `সফল! টেস্ট OTP ইমেইল সরাসরি ${targetEmail} জিমেইল ইনবক্সে পাঠানো হয়েছে।`,
      });
    }

    return res.status(400).json({
      success: false,
      message:
        result.reason === 'not_configured'
          ? 'প্রেরক জিমেইল এবং ১৬ অক্ষরের Gmail App Password লিখে টেস্ট করুন।'
          : `জিমেইল SMTP ত্রুটি: ${result.errorMessage || 'App Password বা ইমেইল সঠিক নয়।'}`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'টেস্ট ইমেইল পাঠানো যায়নি।' });
  }
});

// Full Website 500-Color System Endpoint (Apply / Save / Reset)
app.post('/api/admin/settings/color', requireAdminAuth, async (req, res) => {
  try {
    const { action, hex, name, id } = req.body || {};
    if (action === 'reset') {
      const updated = await firebaseService.updateAdminSettings({
        siteColorHex: '',
        siteColorName: '',
        siteColorId: 0,
      });
      botService.addLog('info', 'অ্যাডমিন ওয়েবসাইটের রং ডিফল্ট অবস্থায় রিসেট করেছেন।');
      return res.json({
        success: true,
        message: 'ওয়েবসাইটের ডিফল্ট রং পুনরায় সেট করা হয়েছে!',
        data: {
          siteColorHex: updated.siteColorHex || '',
          siteColorName: updated.siteColorName || '',
          siteColorId: Number(updated.siteColorId || 0),
        },
      });
    }

    const parsedColor = parseAnyColorCode(hex);
    const cleanHex = parsedColor?.hex || normalizeHex(hex);
    if (!cleanHex) {
      return res.status(400).json({
        success: false,
        message: 'সঠিক রঙ কোড দিন (যেমন #EF4444, #F00, বা rgb(239, 68, 68))।',
      });
    }

    const cleanName = String(name || cleanHex).trim().slice(0, 100);
    const cleanId = Number(id) > 0 ? Math.min(500, Math.max(1, Number(id))) : 0;

    const updated = await firebaseService.updateAdminSettings({
      siteColorHex: cleanHex,
      siteColorName: cleanName,
      siteColorId: cleanId,
    });

    botService.addLog('info', `অ্যাডমিন পুরো ওয়েবসাইটের রং পরিবর্তন করেছেন: ${cleanName} (${cleanHex})`);

    return res.json({
      success: true,
      message:
        action === 'save'
          ? `"${cleanName}" (${cleanHex}) স্থায়ীভাবে সংরক্ষিত হয়েছে!`
          : `পুরো ওয়েবসাইটে "${cleanName}" (${cleanHex}) সফলভাবে প্রয়োগ করা হয়েছে!`,
      data: {
        siteColorHex: updated.siteColorHex || cleanHex,
        siteColorName: updated.siteColorName || cleanName,
        siteColorId: Number(updated.siteColorId || cleanId),
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'ওয়েবসাইটের রং পরিবর্তন সংরক্ষণ করা যায়নি।',
    });
  }
});

// Full Website Language Switcher Endpoint (বাংলা <-> English)
app.post('/api/admin/settings/language', requireAdminAuth, async (req, res) => {
  try {
    const lang: 'bn' | 'en' = req.body?.language === 'en' ? 'en' : 'bn';
    const updated = await firebaseService.updateAdminSettings({ siteLanguage: lang });
    botService.addLog(
      'info',
      `অ্যাডমিন ওয়েবসাইটের ভাষা পরিবর্তন করেছেন: ${lang === 'en' ? 'English' : 'বাংলা'}`
    );
    return res.json({
      success: true,
      siteLanguage: updated.siteLanguage === 'en' ? 'en' : 'bn',
      message:
        lang === 'en'
          ? 'Website language switched to English!'
          : 'ওয়েবসাইটের ভাষা সফলভাবে বাংলা করা হয়েছে!',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'ভাষা পরিবর্তন সংরক্ষণ করা যায়নি।',
    });
  }
});

// Admin Password Change
app.post('/api/admin/settings/password', requireAdminAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'বর্তমান এবং নতুন পাসওয়ার্ড প্রদান করা আবশ্যক।' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
    }

    const settings = await firebaseService.getAdminSettings();
    const currentHash = hashAdminPassword(currentPassword);
    const canUseDefaultFallback = !settings.passwordCustomized;

    if (
      currentHash !== settings.adminPasswordHash &&
      !(canUseDefaultFallback && currentPassword === (process.env.ADMIN_PASSWORD || 'admin123456'))
    ) {
      return res.status(400).json({ success: false, message: 'বর্তমান পাসওয়ার্ড সঠিক নয়!' });
    }

    const newHash = hashAdminPassword(newPassword);
    await firebaseService.updateAdminSettings({
      adminPasswordHash: newHash,
      passwordCustomized: true,
    });
    adminCredVault.savePassword(String(newPassword));
    adminSessions.clear();
    persistAdminSessions();

    botService.addLog('success', 'অ্যাডমিন পাসওয়ার্ড সফলভাবে পরিবর্তন করেছেন।');
    res.json({
      success: true,
      message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে! সুরক্ষার স্বার্থে পুনরায় লগইন করুন।',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Site Logo Upload
app.post('/api/admin/settings/logo', requireAdminAuth, upload.single('logo'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'কোনো লোগো ফাইল নির্বাচন করা হয়নি।' });
    }

    const paths = getLogoDiskPaths();
    if (!fs.existsSync(paths.publicAssetsDir)) {
      fs.mkdirSync(paths.publicAssetsDir, { recursive: true });
    }
    const backupDir = path.dirname(paths.backupLogoPath);
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    let processed = await convertUploadedImageToLogoPng(file.buffer, file.originalname, 512);
    fs.writeFileSync(paths.publicLogoPath, processed.buffer);
    fs.writeFileSync(paths.backupLogoPath, processed.buffer);
    if (fs.existsSync(path.resolve(process.cwd(), 'dist'))) {
      if (!fs.existsSync(paths.distAssetsDir)) fs.mkdirSync(paths.distAssetsDir, { recursive: true });
      fs.writeFileSync(paths.distLogoPath, processed.buffer);
    }

    // Build compact base64 Data URL for Firestore persistence across server restarts
    let compactForDb = processed;
    if (compactForDb.buffer.length > 420 * 1024 && compactForDb.mimeType !== 'image/svg+xml') {
      compactForDb = await convertUploadedImageToLogoPng(file.buffer, file.originalname, 256);
    }
    const base64Str = compactForDb.buffer.toString('base64');
    const logoDataUrl =
      base64Str.length <= 680000 ? `data:${compactForDb.mimeType};base64,${base64Str}` : '';

    await firebaseService.updateAdminSettings({
      logoUrl: '/assets/site-logo.png',
      logoDataUrl,
      logoHidden: false,
    });
    await firebaseService.updateBotConfig({ customIconPath: '/assets/site-logo.png' });

    const cacheBustedUrl = `/assets/site-logo.png?t=${Date.now()}`;
    botService.addLog('success', 'অ্যাডমিন সাইটের লোগো আপডেট করেছেন।');
    res.json({
      success: true,
      logoUrl: cacheBustedUrl,
      logoDataUrl,
      logoHidden: false,
      message: 'লোগো সফলভাবে পরিবর্তন ও সেট করা হয়েছে!',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Site Logo Remove (mode = 'delete' deletes/hides logo completely; mode = 'default' restores default icon)
app.post('/api/admin/settings/logo/remove', requireAdminAuth, async (req, res) => {
  try {
    const mode = req.body?.mode === 'default' ? 'default' : 'delete';
    const paths = getLogoDiskPaths();
    for (const target of [paths.publicLogoPath, paths.backupLogoPath, paths.distLogoPath]) {
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {}
      }
    }

    if (mode === 'default') {
      await firebaseService.updateAdminSettings({
        logoUrl: '/assets/default-app-icon.png',
        logoDataUrl: '',
        logoHidden: false,
      });
      await firebaseService.updateBotConfig({ customIconPath: '/assets/default-app-icon.png' });

      botService.addLog('info', 'অ্যাডমিন ডিফল্ট লোগো পুনরায় সেট করেছেন।');
      return res.json({
        success: true,
        logoUrl: `/assets/default-app-icon.png?t=${Date.now()}`,
        logoDataUrl: '',
        logoHidden: false,
        message: 'ডিফল্ট লোগো সফলভাবে সেট করা হয়েছে!',
      });
    }

    await firebaseService.updateAdminSettings({
      logoUrl: '',
      logoDataUrl: '',
      logoHidden: true,
    });
    await firebaseService.updateBotConfig({ customIconPath: '/assets/default-app-icon.png' });

    botService.addLog('info', 'অ্যাডমিন সাইটের লোগো সম্পূর্ণভাবে ডিলিট করেছেন।');
    return res.json({
      success: true,
      logoUrl: '',
      logoDataUrl: '',
      logoHidden: true,
      message: 'লোগো সম্পূর্ণভাবে ডিলিট করা হয়েছে! প্রয়োজনে আবার নতুন বা ডিফল্ট লোগো সেট করতে পারবেন।',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 18. Global APK Icon Upload (legacy fallback)
app.post('/api/admin/upload-icon', requireAdminAuth, upload.single('icon'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'অনুগ্রহ করে একটি PNG/JPG ছবি নির্বাচন করুন।' });
    }

    const publicAssetsDir = path.resolve(process.cwd(), 'public/assets');
    if (!fs.existsSync(publicAssetsDir)) {
      fs.mkdirSync(publicAssetsDir, { recursive: true });
    }

    const iconPath = path.join(publicAssetsDir, 'default-app-icon.png');
    fs.writeFileSync(iconPath, file.buffer);

    await firebaseService.updateBotConfig({
      customIconPath: '/assets/default-app-icon.png',
    });

    botService.addLog('success', 'অ্যাডমিন গ্লোবাল APK আইকন আপডেট করেছেন।');
    res.json({ success: true, iconUrl: '/assets/default-app-icon.png', message: 'APK আইকন সফলভাবে সেট হয়েছে!' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 19. Server File Manager (List, Upload, Delete)
app.get('/api/admin/files', requireAdminAuth, (req, res) => {
  try {
    const buildsDir = path.resolve(process.cwd(), 'builds');
    const filesList: Array<{ name: string; size: number; sizeFormatted: string; mtime: string; path: string }> = [];

    if (fs.existsSync(buildsDir)) {
      const files = fs.readdirSync(buildsDir);
      for (const f of files) {
        const full = path.join(buildsDir, f);
        const stat = fs.statSync(full);
        if (stat.isFile()) {
          filesList.push({
            name: f,
            size: stat.size,
            sizeFormatted: `${(stat.size / (1024 * 1024)).toFixed(2)} MB`,
            mtime: stat.mtime.toISOString(),
            path: `/api/download-file/builds/${encodeURIComponent(f)}`,
          });
        }
      }
    }

    res.json({ success: true, data: filesList });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/admin/files/:fileName', requireAdminAuth, (req, res) => {
  const fileName = decodeURIComponent(req.params.fileName);
  try {
    const safeName = path.basename(fileName);
    const targetPath = path.resolve(process.cwd(), 'builds', safeName);
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
      botService.addLog('info', `অ্যাডমিন ফাইল মুছে ফেলেছেন: ${safeName}`);
      return res.json({ success: true, message: `ফাইল ${safeName} সফলভাবে ডিলিট করা হয়েছে।` });
    }
    return res.status(404).json({ success: false, message: 'ফাইলটি পাওয়া যায়নি।' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/files/upload', requireAdminAuth, upload.single('file'), (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'ফাইল প্রদান করা হয়নি।' });
    }
    const buildsDir = path.resolve(process.cwd(), 'builds');
    if (!fs.existsSync(buildsDir)) fs.mkdirSync(buildsDir, { recursive: true });

    const safeName = path.basename(file.originalname);
    fs.writeFileSync(path.join(buildsDir, safeName), file.buffer);

    botService.addLog('info', `অ্যাডমিন ফাইল আপলোড করেছেন: ${safeName}`);
    res.json({ success: true, message: `ফাইল ${safeName} সফলভাবে আপলোড হয়েছে!` });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 20. System Logs Viewer
app.get('/api/admin/logs', requireAdminAuth, (req, res) => {
  const botLogs = botService.getStatus().recentLogs;
  const sysLogs = firebaseService.getRecentLogs(100);
  res.json({
    success: true,
    botLogs,
    sysLogs,
  });
});

// 21. Standalone Admin Panel Source Code ZIP Export
app.get('/api/admin/export-zip', requireAdminAuth, async (req, res) => {
  try {
    const zipBuffer = await createAdminPanelZip();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="telegram-bot-admin-panel.zip"');
    res.setHeader('Content-Length', zipBuffer.length);
    res.send(zipBuffer);
  } catch (err: any) {
    res.status(500).json({ success: false, message: `Admin ZIP তৈরিতে ব্যর্থ: ${err.message}` });
  }
});

// 22. Health Monitoring & Auto-Recovery Diagnostic Endpoint
app.get('/api/health', (req, res) => {
  const botStatus = botService.getStatus();
  const mem = process.memoryUsage();
  const uptime = Math.floor(process.uptime());

  // AAPT check
  let aaptAvailable = false;
  try {
    aaptAvailable = fs.existsSync('/usr/bin/aapt') || fs.existsSync('/usr/local/bin/aapt');
  } catch {}

  const healthData = {
    status: botStatus.consecutiveErrors > 5 ? 'degraded' : 'healthy',
    timestamp: new Date().toISOString(),
    uptimeSeconds: uptime,
    memory: {
      rss: `${Math.round(mem.rss / (1024 * 1024))} MB`,
      heapUsed: `${Math.round(mem.heapUsed / (1024 * 1024))} MB`,
      heapTotal: `${Math.round(mem.heapTotal / (1024 * 1024))} MB`,
    },
    bot: {
      isOnline: botStatus.isOnline,
      isPolling: botStatus.isPolling,
      mode: botStatus.mode,
      totalBuilds: botStatus.totalBuilds,
      consecutiveErrors: botStatus.consecutiveErrors,
      autoRecoveryActive: true,
    },
    tools: {
      aaptAvailable,
      nodeVersion: process.version,
    },
    firebase: firebaseService.getStatus(),
  };

  res.json(healthData);
});

// ================= 23. WEBSITE UPLOAD & LIVE LINK MAKER (STANDALONE + PUBLIC SERVING) =================

// List all hosted websites
app.get('/api/hosting/sites', (req, res) => {
  try {
    const baseOrigin = getRequestBaseOrigin(req);
    const sites = hostingService.getAllSites(baseOrigin);
    res.json({
      success: true,
      data: sites,
      cloudflare: hostingService.getCloudflareStatus(),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Upload index.html or website ZIP & auto-host live
app.post('/api/hosting/upload', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'অনুগ্রহ করে একটি index.html অথবা ওয়েবসাইট .zip ফাইল নির্বাচন করুন।',
      });
    }

    const { name, customSlug, shortCode, deployToCloudflare } = req.body;
    const baseOrigin = getRequestBaseOrigin(req);

    const hosted = await hostingService.uploadAndHostWebsite({
      fileBuffer: file.buffer,
      originalFileName: file.originalname || 'website.zip',
      name,
      customSlug,
      shortCode,
      deployToCloudflare: deployToCloudflare !== 'false',
      baseOrigin,
    });

    res.json({
      success: true,
      data: hosted,
      message: `ওয়েবসাইটটি সফলভাবে লাইভ হয়েছে!`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'ওয়েবসাইট হোস্টিং ব্যর্থ হয়েছে।' });
  }
});

// Update website link name, custom URL slug, or short link code
app.patch('/api/hosting/sites/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, slug, shortCode } = req.body;
    const baseOrigin = getRequestBaseOrigin(req);

    const updated = await hostingService.updateWebsiteLinks(id, { name, slug, shortCode }, baseOrigin);
    res.json({
      success: true,
      data: updated,
      message: 'লিংক এবং ওয়েবসাইটের তথ্য সফলভাবে আপডেট করা হয়েছে!',
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Deploy / redeploy an existing site to Cloudflare Pages
app.post('/api/hosting/sites/:id/deploy-cloudflare', async (req, res) => {
  try {
    const { id } = req.params;
    const baseOrigin = getRequestBaseOrigin(req);
    const updated = await hostingService.deploySiteToCloudflare(id, baseOrigin);
    res.json({
      success: true,
      data: updated,
      message: `Cloudflare Pages-এ সফলভাবে ডেপ্লয় হয়েছে: ${updated.cloudflareUrl}`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Delete hosted website
app.delete('/api/hosting/sites/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await hostingService.deleteWebsite(id);
    res.json({ success: true, message: 'ওয়েবসাইটটি সফলভাবে ডিলিট করা হয়েছে।' });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Download uploaded files as ZIP
app.get('/api/hosting/sites/:id/download', (req, res) => {
  try {
    const { id } = req.params;
    const { buffer, fileName } = hostingService.getDownloadZipBuffer(id);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  } catch (err: any) {
    res.status(404).json({ success: false, message: err.message });
  }
});

// Get Cloudflare Backend Config Status + Worker Script (NO secret returned)
app.get('/api/hosting/cloudflare-config', (req, res) => {
  const baseOrigin = getRequestBaseOrigin(req);
  res.json({
    success: true,
    data: {
      ...hostingService.getCloudflareStatus(),
      workerScript: hostingService.generateCloudflareWorkerScript(baseOrigin),
    },
  });
});

// Save & Verify Cloudflare Credentials on Secure Backend
app.post('/api/hosting/cloudflare-config', async (req, res) => {
  try {
    const { accountId, apiToken, workerUrl, workerName } = req.body;
    const status = await hostingService.saveAndVerifyCloudflareConfig({
      accountId,
      apiToken,
      workerUrl,
      workerName,
    });
    res.json({
      success: true,
      data: status,
      message: 'Cloudflare API যাচাই এবং ব্যাকএন্ডে নিরাপদে সংরক্ষিত হয়েছে!',
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Deploy Cloudflare Worker Edge Link Router
app.post('/api/hosting/deploy-worker', async (req, res) => {
  try {
    const baseOrigin = getRequestBaseOrigin(req);
    const result = await hostingService.deployCloudflareWorker(baseOrigin);
    res.json({
      success: true,
      data: result,
      message: `Cloudflare Worker ডিপ্লয় সম্পন্ন: ${result.workerUrl}`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// --- PUBLIC LIVE WEBSITE SERVING & SHORT LINK REDIRECTS ---

function serveHostedSiteAsset(
  siteId: string,
  subPath: string,
  res: express.Response,
  countVisit: boolean
) {
  const resolvedPath = hostingService.resolveSiteAsset(siteId, subPath);
  if (!resolvedPath) {
    return res.status(404).send('404 — ফাইলটি পাওয়া যায়নি (Hosted File Not Found)');
  }
  if (countVisit) {
    hostingService.incrementVisit(siteId);
  }
  res.setHeader('Content-Type', getMimeType(resolvedPath));
  return fs.createReadStream(resolvedPath).pipe(res);
}

// Explicit hosted site route: /site/:slug/ and /site/:slug/*
app.get('/site/:slug', (req, res) => {
  const site = hostingService.getSiteBySlug(req.params.slug);
  if (!site) {
    return res.status(404).send('404 — এই ওয়েবসাইটটি খুঁজে পাওয়া যায়নি।');
  }
  if (!req.path.endsWith('/')) {
    const qIndex = req.originalUrl.indexOf('?');
    const qs = qIndex >= 0 ? req.originalUrl.slice(qIndex) : '';
    return res.redirect(302, `${req.path}/${qs}`);
  }
  return serveHostedSiteAsset(site.id, 'index.html', res, true);
});

app.get('/site/:slug/*', (req, res) => {
  const site = hostingService.getSiteBySlug(req.params.slug);
  if (!site) {
    return res.status(404).send('404 — এই ওয়েবসাইটটি খুঁজে পাওয়া যায়নি।');
  }
  const subPath = (req.params as any)[0] || 'index.html';
  return serveHostedSiteAsset(site.id, subPath, res, subPath === 'index.html');
});

// Short link routes: /go/:shortCode and /s/:shortCode
app.get(['/go/:shortCode', '/s/:shortCode'], (req, res) => {
  const site = hostingService.getSiteByShortCode(req.params.shortCode);
  if (!site) {
    return res.status(404).send('404 — শর্ট লিংকটি খুঁজে পাওয়া যায়নি।');
  }
  hostingService.incrementVisit(site.id);
  const target = site.cloudflareUrl || `/site/${site.slug}/`;
  return res.redirect(302, target);
});

// Root-level Custom URL Slug & Short Link Resolver (runs only if matching a hosted slug/shortCode)
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();

  const cleanPath = req.path.replace(/^\/+/, '');
  if (!cleanPath) return next();

  const segments = cleanPath.split('/');
  const firstSegment = segments[0];
  if (!firstSegment) return next();

  // Check custom website slug match
  const matchedSite = hostingService.getSiteBySlug(firstSegment);
  if (matchedSite) {
    if (segments.length === 1 && !req.path.endsWith('/')) {
      const qIndex = req.originalUrl.indexOf('?');
      const qs = qIndex >= 0 ? req.originalUrl.slice(qIndex) : '';
      return res.redirect(302, `/${firstSegment}/${qs}`);
    }
    const subPath = segments.slice(1).join('/') || 'index.html';
    return serveHostedSiteAsset(matchedSite.id, subPath, res, subPath === 'index.html');
  }

  // Check root short link match (e.g., https://domain.com/go or https://domain.com/myshort)
  if (segments.length === 1) {
    const shortMatched = hostingService.getSiteByShortCode(firstSegment);
    if (shortMatched) {
      hostingService.incrementVisit(shortMatched.id);
      const target = shortMatched.cloudflareUrl || `/site/${shortMatched.slug}/`;
      return res.redirect(302, target);
    }
  }

  // Fallback for root-relative asset requests (e.g. /style.css) triggered from a hosted /site/:slug/ or /:slug/ page
  const referer = req.get('referer') || '';
  if (referer && !cleanPath.startsWith('api/') && !cleanPath.startsWith('src/') && !cleanPath.startsWith('@')) {
    try {
      const refUrl = new URL(referer);
      const refParts = refUrl.pathname.replace(/^\/+/, '').split('/');
      const refSlug = refParts[0] === 'site' ? refParts[1] : refParts[0];
      if (refSlug) {
        const refSite = hostingService.getSiteBySlug(refSlug);
        if (refSite) {
          const assetPath = hostingService.resolveSiteAsset(refSite.id, cleanPath);
          if (assetPath) {
            res.setHeader('Content-Type', getMimeType(assetPath));
            return fs.createReadStream(assetPath).pipe(res);
          }
        }
      }
    } catch {}
  }

  return next();
});

// ================= WEBSITE LINK TO FILE DOWNLOADER API =================

// 1. Scan website link and return ALL files (total count + detailed file list)
app.post('/api/link-downloader/fetch', async (req, res) => {
  const { url, adminUrl } = req.body;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ success: false, message: 'অনুগ্রহ করে একটি বৈধ ওয়েবসাইট বা ফাইল URL প্রদান করুন।' });
  }

  const targetUrl = url.trim();
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    return res.status(400).json({ success: false, message: 'URL অবশ্যই http:// বা https:// দিয়ে শুরু হতে হবে।' });
  }

  try {
    const scanResult = await scanWebsiteOrFile(
      targetUrl,
      typeof adminUrl === 'string' && adminUrl.trim() ? adminUrl.trim() : undefined
    );
    return res.json({
      success: true,
      data: scanResult,
      message: `মোট ${scanResult.totalFiles}টি ফাইল সফলভাবে পাওয়া গেছে!`,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: `ডাউনলোড প্রক্রিয়ায় ত্রুটি: ${err.message || 'নেটওয়ার্ক সংযোগ ব্যর্থ'}`,
    });
  }
});

// 1A. Scan custom Admin Panel URL for a website
app.post('/api/link-downloader/scan-admin', async (req, res) => {
  const { siteUrl, adminUrl } = req.body;
  if (!adminUrl || typeof adminUrl !== 'string' || !adminUrl.trim()) {
    return res.status(400).json({ success: false, message: 'অনুগ্রহ করে অ্যাডমিন প্যানেলের URL বা পাথ (যেমন /admin) প্রদান করুন।' });
  }

  const baseSiteUrl = typeof siteUrl === 'string' && siteUrl.trim() ? siteUrl.trim() : adminUrl.trim();
  try {
    const adminResult = await scanAdminForSite({
      siteUrl: baseSiteUrl,
      customAdminUrl: adminUrl.trim(),
    });
    return res.json({
      success: adminResult.status === 'found',
      data: adminResult,
      message: adminResult.message,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: `অ্যাডমিন কোড স্ক্যানে ত্রুটি: ${err.message || 'নেটওয়ার্ক সংযোগ ব্যর্থ'}`,
    });
  }
});

// 1B. Fetch Original Unmodified Source Code for in-browser Code Viewer
app.get('/api/link-downloader/view-code', async (req, res) => {
  const fileUrl = String(req.query.url || '').trim();
  if (!fileUrl || (!fileUrl.startsWith('http://') && !fileUrl.startsWith('https://'))) {
    return res.status(400).json({ success: false, message: 'বৈধ ফাইল URL পাওয়া যায়নি।' });
  }

  try {
    const data = await fetchOriginalFileCode(fileUrl);
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `কোড লোডে ত্রুটি: ${err.message}` });
  }
});

// 2. Individual file streaming proxy (raw=1 returns 100% unmodified original code; default makes standalone HTML/CSS portable)
app.get('/api/link-downloader/download-single', async (req, res) => {
  const fileUrl = String(req.query.url || '').trim();
  const requestedName = String(req.query.name || '').trim();
  const isRawMode = req.query.raw === '1' || req.query.raw === 'true';

  if (!fileUrl || (!fileUrl.startsWith('http://') && !fileUrl.startsWith('https://'))) {
    return res.status(400).send('বৈধ ফাইল URL পাওয়া যায়নি।');
  }

  try {
    const fetched = await smartFetchWithChallengeSolver(fileUrl, { Referer: fileUrl });
    const upstreamRes = fetched.response;

    if (!upstreamRes.ok) {
      return res.status(upstreamRes.status).send(`ফাইল ডাউনলোড ব্যর্থ: HTTP ${upstreamRes.status}`);
    }

    const finalUrl = fetched.finalUrl;
    const { name: fallbackName } = getSafeFileNameFromUrl(finalUrl, 'download');
    const contentType = fetched.contentType;
    const isHtml = fetched.isHtml;
    const isCss = contentType.includes('text/css');

    const finalName = isHtml && (!requestedName || !requestedName.endsWith('.html'))
      ? 'index.html'
      : requestedName || fallbackName;

    let buffer: Buffer = fetched.buffer;

    if (!isRawMode) {
      if (isHtml) {
        const rewritten = rewriteHtmlUrls(buffer.toString('utf8'), finalUrl);
        buffer = Buffer.from(rewritten, 'utf8');
      } else if (isCss) {
        const rewritten = makeCssPortableForSingleHost(buffer.toString('utf8'), finalUrl);
        buffer = Buffer.from(rewritten, 'utf8');
      }
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', buildSafeContentDisposition(finalName));
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', buffer.length);

    return res.send(buffer);
  } catch (err: any) {
    return res.status(500).send(`ডাউনলোডে ত্রুটি: ${err.message}`);
  }
});

// 3. Download ZIP archive (mode: 'hosting' rewrites paths for hosting, 'raw' keeps 100% original code)
app.post('/api/link-downloader/download-zip', async (req, res) => {
  const { targetUrl, files, zipName, mode } = req.body;
  if (!Array.isArray(files) || files.length === 0) {
    return res.status(400).json({ success: false, message: 'কোনো ফাইল নির্বাচন করা হয়নি।' });
  }

  try {
    const { zipBuffer, finalZipName } = await buildHostingReadyZip({
      targetUrl,
      files,
      zipName,
      mode: mode === 'raw' ? 'raw' : 'hosting',
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', buildSafeContentDisposition(finalZipName));
    res.setHeader('Content-Length', zipBuffer.length);
    return res.send(zipBuffer);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `ZIP তৈরিতে ত্রুটি: ${err.message}` });
  }
});

// 3B. Combined Site Code + Admin Code Original ZIP Download
app.post('/api/link-downloader/download-combined-zip', async (req, res) => {
  const { siteTargetUrl, siteFiles, adminTargetUrl, adminFiles, zipName, mode } = req.body;
  if (!Array.isArray(siteFiles) || siteFiles.length === 0) {
    return res.status(400).json({ success: false, message: 'সাইটের কোনো ফাইল পাওয়া যায়নি।' });
  }

  try {
    const { zipBuffer, finalZipName } = await buildCombinedSiteAndAdminZip({
      siteTargetUrl,
      siteFiles,
      adminTargetUrl,
      adminFiles: Array.isArray(adminFiles) ? adminFiles : [],
      zipName,
      mode: mode === 'hosting' ? 'hosting' : 'raw',
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', buildSafeContentDisposition(finalZipName));
    res.setHeader('Content-Length', zipBuffer.length);
    return res.send(zipBuffer);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `একসাথে ZIP তৈরিতে ত্রুটি: ${err.message}` });
  }
});

// 4. One-click Direct Hosting from scanned website link
app.post('/api/link-downloader/host-now', async (req, res) => {
  const { targetUrl, files, siteName, customSlug } = req.body;
  if (!Array.isArray(files) || files.length === 0) {
    return res.status(400).json({ success: false, message: 'হোস্ট করার জন্য কোনো ফাইল পাওয়া যায়নি।' });
  }

  try {
    const { zipBuffer, finalZipName } = await buildHostingReadyZip({
      targetUrl,
      files,
      zipName: 'hosted_site.zip',
    });

    const baseOrigin = getRequestBaseOrigin(req);
    let derivedName = (siteName || '').trim();
    if (!derivedName && targetUrl) {
      try {
        derivedName = new URL(targetUrl).hostname.replace(/^www\./i, '');
      } catch {
        derivedName = 'Downloaded Website';
      }
    }

    const hosted = await hostingService.uploadAndHostWebsite({
      fileBuffer: zipBuffer,
      originalFileName: finalZipName.endsWith('.zip') ? finalZipName : `${finalZipName}.zip`,
      name: derivedName || 'Downloaded Website',
      customSlug: (customSlug || '').trim() || undefined,
      deployToCloudflare: true,
      baseOrigin,
    });

    return res.json({
      success: true,
      data: hosted,
      message: `ওয়েবসাইটটি সফলভাবে হোস্ট হয়েছে: ${hosted.liveUrl}`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `হোস্টিংয়ে ত্রুটি: ${err.message}` });
  }
});

// ================= WEBSITE ZIP UPLOAD & FULL CUSTOMIZATION ROUTES =================

app.post(
  '/api/site-customizer/process',
  upload.fields([
    { name: 'zipFile', maxCount: 1 },
    { name: 'logoFile', maxCount: 1 },
    { name: 'bgImageFile', maxCount: 1 },
    { name: 'imageFiles', maxCount: 20 },
  ]),
  async (req, res) => {
    try {
      const filesObj = (req.files || {}) as Record<string, Express.Multer.File[]>;
      const zipUploaded = filesObj.zipFile?.[0];
      if (!zipUploaded) {
        return res.status(400).json({ success: false, message: 'অনুগ্রহ করে একটি বৈধ .zip ফাইল আপলোড করুন।' });
      }

      let parsedOpts: any = {};
      try {
        parsedOpts = req.body.options ? JSON.parse(req.body.options) : req.body;
      } catch {
        parsedOpts = req.body || {};
      }

      const logoUploaded = filesObj.logoFile?.[0];
      const bgUploaded = filesObj.bgImageFile?.[0];
      const imgUploaded = filesObj.imageFiles || [];

      const stored = await processAndCustomizeWebsiteZip(zipUploaded.buffer, zipUploaded.originalname, {
        websiteUrl: String(parsedOpts.websiteUrl || ''),
        websiteName: String(parsedOpts.websiteName || ''),
        changes: {
          fullRedesign: Boolean(parsedOpts.changes?.fullRedesign),
          changeLogo: Boolean(parsedOpts.changes?.changeLogo),
          changeBackground: Boolean(parsedOpts.changes?.changeBackground),
          changeImages: Boolean(parsedOpts.changes?.changeImages),
          fixButtonsAndLinks: Boolean(parsedOpts.changes?.fixButtonsAndLinks),
          createNewPage: Boolean(parsedOpts.changes?.createNewPage),
          modifyCode: Boolean(parsedOpts.changes?.modifyCode),
          createAdminPanel: Boolean(parsedOpts.changes?.createAdminPanel),
          otherChanges: Boolean(parsedOpts.changes?.otherChanges),
        },
        finalSettings: {
          inspectAllFiles: parsedOpts.finalSettings?.inspectAllFiles !== false,
          replaceOldDesign: Boolean(parsedOpts.finalSettings?.replaceOldDesign),
          makeButtonsWorking: parsedOpts.finalSettings?.makeButtonsWorking !== false,
          makeResponsive: parsedOpts.finalSettings?.makeResponsive !== false,
          outputUpdatedZip: parsedOpts.finalSettings?.outputUpdatedZip !== false,
        },
        referenceUrl: String(parsedOpts.referenceUrl || ''),
        designStyle: String(parsedOpts.designStyle || ''),
        bgColor: String(parsedOpts.bgColor || '#090d16'),
        accentColor: String(parsedOpts.accentColor || '#2563eb'),
        newPageName: String(parsedOpts.newPageName || 'about'),
        newPageTitle: String(parsedOpts.newPageTitle || 'আমাদের সম্পর্কে'),
        newPageContent: String(parsedOpts.newPageContent || ''),
        customHtml: String(parsedOpts.customHtml || ''),
        customCss: String(parsedOpts.customCss || ''),
        customJs: String(parsedOpts.customJs || ''),
        otherNotes: String(parsedOpts.otherNotes || ''),
        adminUsername: String(parsedOpts.adminUsername || 'admin'),
        adminPassword: String(parsedOpts.adminPassword || 'admin123'),
        logoFile: logoUploaded
          ? { buffer: logoUploaded.buffer, originalname: logoUploaded.originalname, mimetype: logoUploaded.mimetype }
          : undefined,
        bgImageFile: bgUploaded
          ? { buffer: bgUploaded.buffer, originalname: bgUploaded.originalname, mimetype: bgUploaded.mimetype }
          : undefined,
        replacementImageFiles: imgUploaded.map((f) => ({
          buffer: f.buffer,
          originalname: f.originalname,
          mimetype: f.mimetype,
        })),
      });

      return res.json({
        success: true,
        data: stored.report,
        downloadUrl: `/api/site-customizer/download/${stored.id}`,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: `ZIP প্রসেসিংয়ে ত্রুটি: ${err?.message || 'অজানা ত্রুটি'}`,
      });
    }
  }
);

app.get('/api/site-customizer/download/:id', (req, res) => {
  const entry = customizedZipsMap.get(req.params.id);
  if (!entry) {
    return res.status(404).json({ success: false, message: 'আপডেট করা ZIP ফাইলটির মেয়াদ শেষ হয়েছে বা পাওয়া যায়নি।' });
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', buildSafeContentDisposition(entry.zipFileName));
  res.setHeader('Content-Length', entry.zipBuffer.length);
  return res.send(entry.zipBuffer);
});

app.post('/api/site-customizer/host/:id', async (req, res) => {
  const entry = customizedZipsMap.get(req.params.id);
  if (!entry) {
    return res.status(404).json({ success: false, message: 'আপডেট করা ZIP ফাইলটি পাওয়া যায়নি।' });
  }
  try {
    const baseOrigin = getRequestBaseOrigin(req);
    const hosted = await hostingService.uploadAndHostWebsite({
      fileBuffer: entry.zipBuffer,
      originalFileName: entry.zipFileName,
      name: entry.report.websiteName || 'Updated Website',
      deployToCloudflare: true,
      baseOrigin,
    });
    return res.json({ success: true, data: hosted });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `হোস্টিংয়ে ত্রুটি: ${err?.message || 'ব্যর্থ'}` });
  }
});

// ================= SAKIB AI PRO API ROUTES (GOOGLE GEMINI SERVER-SIDE) =================

app.get('/api/ai-pro/status', (req, res) => {
  const userId = String(req.query.userId || 'guest');
  return res.json({
    success: true,
    data: aiProService.getPublicStatus(userId),
  });
});

const optionalAttachmentUpload: express.RequestHandler = (req, res, next) => {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) {
    return next();
  }
  upload.single('attachment')(req, res, (err: any) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err?.message || 'ফাইল আপলোডে ত্রুটি হয়েছে (সর্বোচ্চ ৫০ MB)।',
      });
    }
    return next();
  });
};

app.post('/api/ai-pro/chat', optionalAttachmentUpload, async (req, res) => {
  try {
    const body = req.body || {};
    const prompt = String(body.prompt || '').trim();
    const model = body.model ? String(body.model) : undefined;
    const language = body.language === 'bn' || body.language === 'en' ? body.language : 'auto';
    const userId = String(body.userId || 'guest');
    const userLabel = body.userLabel ? String(body.userLabel) : undefined;
    let history: Array<{ role: 'user' | 'assistant'; text: string }> = [];
    try {
      history = body.history
        ? typeof body.history === 'string'
          ? JSON.parse(body.history)
          : body.history
        : [];
    } catch {
      history = [];
    }

    if (!prompt && !req.file) {
      return res.status(400).json({ success: false, message: 'বার্তা বা ফাইল প্রদান করা আবশ্যক।' });
    }

    let attachmentPayload:
      | { fileName: string; mimeType: string; base64Data?: string; textContent?: string }
      | undefined;

    if (req.file) {
      const mime = req.file.mimetype || 'application/octet-stream';
      const origName = req.file.originalname || 'attachment';
      if (mime.startsWith('image/') || mime === 'application/pdf') {
        attachmentPayload = {
          fileName: origName,
          mimeType: mime,
          base64Data: req.file.buffer.toString('base64'),
        };
      } else if (origName.toLowerCase().endsWith('.zip')) {
        const z = await JSZip.loadAsync(req.file.buffer);
        const entries = Object.keys(z.files).filter((k) => !z.files[k].dir).slice(0, 15);
        const parts: string[] = [];
        for (const k of entries) {
          if (/\.(html?|css|js|ts|tsx|jsx|py|json|xml|java|kt|md|txt)$/i.test(k)) {
            const txt = await z.files[k].async('string');
            parts.push(`--- ${k} ---\n${txt.slice(0, 5000)}`);
          }
        }
        attachmentPayload = {
          fileName: origName,
          mimeType: 'text/plain',
          textContent: parts.join('\n\n') || `ZIP Archive files: ${entries.join(', ')}`,
        };
      } else {
        attachmentPayload = {
          fileName: origName,
          mimeType: 'text/plain',
          textContent: req.file.buffer.toString('utf8'),
        };
      }
    }

    const result = await aiProService.chat({
      prompt: prompt || `এই ফাইলটি (${req.file?.originalname}) বিশ্লেষণ করে ব্যাখ্যা করো।`,
      history,
      model,
      language,
      userId,
      userLabel,
      attachment: attachmentPayload,
    });

    return res.json({ success: true, data: result });
  } catch (err: any) {
    const status = Number(err?.statusCode || 500);
    return res.status(status).json({
      success: false,
      message: err?.message || 'AI চ্যাট উত্তর তৈরিতে সমস্যা হয়েছে।',
    });
  }
});

app.post('/api/ai-pro/chat/stream', optionalAttachmentUpload, async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof (res as any).flushHeaders === 'function') {
    (res as any).flushHeaders();
  }
  res.write(': connected\n\n');

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableFinished) {
      clientClosed = true;
    }
  });

  const keepAliveTimer = setInterval(() => {
    if (!clientClosed && !res.writableEnded) {
      try {
        res.write(': keepalive\n\n');
      } catch {}
    }
  }, 4000);

  const sendEvent = (event: string, data: any) => {
    if (!clientClosed && !res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    const body = req.body || {};
    const prompt = String(body.prompt || '').trim();
    const model = body.model ? String(body.model) : undefined;
    const language = body.language === 'bn' || body.language === 'en' ? body.language : 'auto';
    const userId = String(body.userId || 'guest');
    const userLabel = body.userLabel ? String(body.userLabel) : undefined;
    let history: Array<{ role: 'user' | 'assistant'; text: string }> = [];
    try {
      history = body.history
        ? typeof body.history === 'string'
          ? JSON.parse(body.history)
          : body.history
        : [];
    } catch {
      history = [];
    }

    if (!prompt && !req.file) {
      sendEvent('error', { message: 'বার্তা বা ফাইল প্রদান করা আবশ্যক।', statusCode: 400 });
      return res.end();
    }

    let attachmentPayload:
      | { fileName: string; mimeType: string; base64Data?: string; textContent?: string }
      | undefined;

    if (req.file) {
      const mime = req.file.mimetype || 'application/octet-stream';
      const origName = req.file.originalname || 'attachment';
      if (mime.startsWith('image/') || mime === 'application/pdf') {
        attachmentPayload = {
          fileName: origName,
          mimeType: mime,
          base64Data: req.file.buffer.toString('base64'),
        };
      } else {
        attachmentPayload = {
          fileName: origName,
          mimeType: 'text/plain',
          textContent: req.file.buffer.toString('utf8'),
        };
      }
    }

    for await (const chunk of aiProService.streamChat({
      prompt: prompt || `এই ফাইলটি (${req.file?.originalname}) বিশ্লেষণ করো।`,
      history,
      model,
      language,
      userId,
      userLabel,
      attachment: attachmentPayload,
    })) {
      if (clientClosed) break;
      if (chunk.type === 'chunk') {
        sendEvent('chunk', { text: chunk.text, model: chunk.model });
      } else if (chunk.type === 'done') {
        sendEvent('done', { model: chunk.model, usage: chunk.usage });
      }
    }
    if (!res.writableEnded) {
      res.end();
    }
    return;
  } catch (err: any) {
    sendEvent('error', { message: err?.message || 'AI স্ট্রিমিং ব্যর্থ হয়েছে।', statusCode: err?.statusCode || 500 });
    if (!res.writableEnded) {
      res.end();
    }
    return;
  } finally {
    clearInterval(keepAliveTimer);
  }
});

app.post('/api/ai-pro/suggest-website-idea', async (req, res) => {
  try {
    const { topic, category, siteLanguage, model, userId, userLabel } = req.body || {};
    const result = await aiProService.suggestWebsiteIdea({
      topic: topic ? String(topic) : undefined,
      category: category ? String(category) : undefined,
      siteLanguage: siteLanguage ? String(siteLanguage) : undefined,
      model: model ? String(model) : undefined,
      userId: userId ? String(userId) : 'guest',
      userLabel: userLabel ? String(userLabel) : undefined,
    });
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(Number(err?.statusCode || 500)).json({
      success: false,
      message: err?.message || 'আইডিয়া তৈরি করতে সমস্যা হয়েছে।',
    });
  }
});

app.post('/api/ai-pro/build-website', async (req, res) => {
  try {
    const {
      prompt,
      siteName,
      category,
      designStyle,
      colorTheme,
      siteLanguage,
      features,
      includeBackend,
      existingFiles,
      model,
      userId,
      userLabel,
    } = req.body || {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ success: false, message: 'ওয়েবসাইট তৈরির নির্দেশনা লিখুন।' });
    }
    const result = await aiProService.buildWebsite({
      prompt: prompt.trim(),
      siteName: siteName ? String(siteName) : undefined,
      category: category ? String(category) : undefined,
      designStyle: designStyle ? String(designStyle) : undefined,
      colorTheme: colorTheme ? String(colorTheme) : undefined,
      siteLanguage: siteLanguage ? String(siteLanguage) : undefined,
      features: Array.isArray(features) ? features.map(String) : undefined,
      includeBackend: Boolean(includeBackend),
      existingFiles: Array.isArray(existingFiles) ? existingFiles : undefined,
      model: model ? String(model) : undefined,
      userId: userId ? String(userId) : 'guest',
      userLabel: userLabel ? String(userLabel) : undefined,
    });
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(Number(err?.statusCode || 500)).json({
      success: false,
      message: err?.message || 'ওয়েবসাইট তৈরিতে সমস্যা হয়েছে।',
    });
  }
});

app.post('/api/ai-pro/build-app', upload.single('iconFile'), async (req, res) => {
  try {
    const prompt = String(req.body.prompt || '').trim();
    const appName = String(req.body.appName || '').trim() || 'SAKIB AI App';
    const packageName = req.body.packageName ? String(req.body.packageName).trim() : undefined;
    const versionName = req.body.versionName ? String(req.body.versionName).trim() : '1.0.0';
    const model = req.body.model ? String(req.body.model) : undefined;
    const userId = String(req.body.userId || 'guest');
    const userLabel = req.body.userLabel ? String(req.body.userLabel) : undefined;

    if (!prompt) {
      return res.status(400).json({ success: false, message: 'Android App-এর বিবরণ লিখুন।' });
    }

    const result = await aiProService.buildAndroidApp({
      prompt,
      appName,
      packageName,
      versionName,
      iconBuffer: req.file?.buffer,
      model,
      userId,
      userLabel,
    });

    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(Number(err?.statusCode || 500)).json({
      success: false,
      message: err?.message || 'Android App তৈরিতে সমস্যা হয়েছে।',
    });
  }
});

app.post('/api/ai-pro/code-assist', async (req, res) => {
  try {
    const { action = 'fix', fileName = 'index.html', code = '', instruction = '', model, userId, userLabel } =
      req.body || {};
    if (!instruction && !code) {
      return res.status(400).json({ success: false, message: 'কোড বা নির্দেশনা প্রদান করুন।' });
    }
    const result = await aiProService.codeAssist({
      action: action === 'generate' || action === 'explain' ? action : 'fix',
      fileName: String(fileName),
      code: String(code),
      instruction: String(instruction || 'Analyze and fix bugs in this code'),
      model: model ? String(model) : undefined,
      userId: userId ? String(userId) : 'guest',
      userLabel: userLabel ? String(userLabel) : undefined,
    });
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(Number(err?.statusCode || 500)).json({
      success: false,
      message: err?.message || 'কোড অ্যাসিস্ট্যান্ট ব্যর্থ হয়েছে।',
    });
  }
});

app.post('/api/ai-pro/package-zip', async (req, res) => {
  try {
    const { projectName = 'sakib-ai-project', files = [] } = req.body || {};
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ success: false, message: 'ZIP তৈরি করতে অন্তত একটি ফাইল প্রয়োজন।' });
    }
    const slug = String(projectName).toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'project';
    const zipInfo = await aiProService.storeProjectZip(`${slug}.zip`, files);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', buildSafeContentDisposition(`${slug}.zip`));
    res.setHeader('Content-Length', zipInfo.buffer.length);
    return res.send(zipInfo.buffer);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `ZIP তৈরিতে ত্রুটি: ${err?.message}` });
  }
});

app.get('/api/ai-pro/download-zip/:id', (req, res) => {
  const stored = aiProjectZipsMap.get(req.params.id);
  if (!stored) {
    return res.status(404).json({ success: false, message: 'প্রজেক্ট ZIP ফাইলটি পাওয়া যায়নি বা মেয়াদ শেষ হয়েছে।' });
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', buildSafeContentDisposition(stored.fileName));
  res.setHeader('Content-Length', stored.buffer.length);
  return res.send(stored.buffer);
});

app.get('/api/ai-pro/projects', (req, res) => {
  const userId = req.query.userId ? String(req.query.userId) : undefined;
  return res.json({ success: true, data: aiProService.getProjectsForUser(userId) });
});

app.post('/api/ai-pro/publish/netlify', async (req, res) => {
  try {
    const { projectId, projectName = 'SAKIB AI Site', files = [], netlifyToken, userId } = req.body || {};
    const record = await aiProService.publishToNetlify({
      projectId,
      projectName: String(projectName),
      files: Array.isArray(files) ? files : [],
      netlifyToken: netlifyToken ? String(netlifyToken) : undefined,
      userId: userId ? String(userId) : 'guest',
    });
    return res.json({ success: true, data: record });
  } catch (err: any) {
    return res.status(Number(err?.statusCode || 500)).json({
      success: false,
      message: err?.message || 'Netlify Publish ব্যর্থ হয়েছে।',
    });
  }
});

app.post('/api/ai-pro/publish/github', async (req, res) => {
  try {
    const { projectId, projectName = 'SAKIB AI Project', repoName, files = [], githubToken, isPrivate, userId } =
      req.body || {};
    const record = await aiProService.publishToGithub({
      projectId,
      projectName: String(projectName),
      repoName: String(repoName || projectName),
      files: Array.isArray(files) ? files : [],
      githubToken: githubToken ? String(githubToken) : undefined,
      isPrivate: Boolean(isPrivate),
      userId: userId ? String(userId) : 'guest',
    });
    return res.json({ success: true, data: record });
  } catch (err: any) {
    return res.status(Number(err?.statusCode || 500)).json({
      success: false,
      message: err?.message || 'GitHub Publish ব্যর্থ হয়েছে।',
    });
  }
});

app.post('/api/ai-pro/publish/server', async (req, res) => {
  try {
    const { projectId, projectName = 'SAKIB AI Site', files = [], customSlug, userId } = req.body || {};
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ success: false, message: 'Publish করার জন্য ফাইল প্রয়োজন।' });
    }
    const result = await aiProService.publishToLiveServer({
      projectId,
      projectName: String(projectName),
      files,
      customSlug: customSlug ? String(customSlug) : undefined,
      baseOrigin: getRequestBaseOrigin(req),
      userId: userId ? String(userId) : 'guest',
    });
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'লাইভ সার্ভার Publish ব্যর্থ হয়েছে।',
    });
  }
});

// Admin AI PRO Management Endpoints
app.get('/api/admin/ai/overview', requireAdminAuth, (req, res) => {
  return res.json({ success: true, data: aiProService.getAdminOverview() });
});

app.post('/api/admin/ai/settings', requireAdminAuth, (req, res) => {
  const updated = aiProService.updateAdminSettings(req.body || {});
  return res.json({ success: true, data: updated, message: 'AI PRO সেটিংস সংরক্ষিত হয়েছে!' });
});

app.post('/api/admin/ai/users/:userId/block', requireAdminAuth, (req, res) => {
  const { blocked } = req.body || {};
  const user = aiProService.setUserBlocked(req.params.userId, Boolean(blocked));
  return res.json({ success: true, data: user });
});

app.post('/api/admin/ai/quota/reset', requireAdminAuth, (req, res) => {
  const { userId } = req.body || {};
  aiProService.resetUserDailyQuota(userId ? String(userId) : undefined);
  return res.json({ success: true, message: 'দৈনিক ব্যবহারের সীমা রিসেট করা হয়েছে!' });
});

app.delete('/api/admin/ai/projects/:id', requireAdminAuth, (req, res) => {
  const ok = aiProService.deleteProject(req.params.id);
  return res.json({ success: ok, message: ok ? 'প্রজেক্ট ডিলিট করা হয়েছে।' : 'প্রজেক্ট পাওয়া যায়নি।' });
});

// ================= AI MEDIA BOT (BOT 6) CONVERTER & DIRECT LINK ROUTES =================
const mediaBotUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 150 * 1024 * 1024, // 150MB
  },
});

// 1. Video to Audio (MP3)
app.post('/api/media-bot/convert/video-to-audio', mediaBotUpload.single('videoFile'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ success: false, message: 'ভিডিও ফাইল আপলোড করুন।' });
    }
    const origin = getRequestBaseOrigin(req);
    const { bitrate = '192k', userName = 'Web User', userId } = req.body || {};
    const item = await aiMediaBotService.convertVideoToAudio({
      inputBuffer: req.file.buffer,
      originalName: req.file.originalname || 'video.mp4',
      bitrate: String(bitrate),
      source: 'web',
      userName: String(userName),
      userId: userId ? String(userId) : undefined,
    });
    return res.json({
      success: true,
      data: item,
      downloadUrl: `${origin}${item.fileUrl}`,
      message: 'ভিডিও থেকে সফলভাবে MP3 অডিও তৈরি হয়েছে!',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || 'ভিডিও রূপান্তর ব্যর্থ হয়েছে।' });
  }
});

// 2. Audio to Video (MP4)
app.post(
  '/api/media-bot/convert/audio-to-video',
  mediaBotUpload.fields([
    { name: 'audioFile', maxCount: 1 },
    { name: 'coverFile', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const audioFile = files?.audioFile?.[0];
      const coverFile = files?.coverFile?.[0];

      if (!audioFile || !audioFile.buffer) {
        return res.status(400).json({ success: false, message: 'অডিও ফাইল আপলোড করুন।' });
      }

      const origin = getRequestBaseOrigin(req);
      const { userName = 'Web User', userId } = req.body || {};
      const item = await aiMediaBotService.convertAudioToVideo({
        audioBuffer: audioFile.buffer,
        coverImageBuffer: coverFile?.buffer,
        originalName: audioFile.originalname || 'audio.mp3',
        source: 'web',
        userName: String(userName),
        userId: userId ? String(userId) : undefined,
      });

      return res.json({
        success: true,
        data: item,
        downloadUrl: `${origin}${item.fileUrl}`,
        message: 'অডিও থেকে সফলভাবে MP4 ভিডিও তৈরি হয়েছে!',
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'অডিও রূপান্তর ব্যর্থ হয়েছে।' });
    }
  }
);

// 3. Image to Direct Link
app.post('/api/media-bot/upload/image-link', mediaBotUpload.single('imageFile'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ success: false, message: 'ইমেজ ফাইল আপলোড করুন।' });
    }
    const origin = getRequestBaseOrigin(req);
    const { userName = 'Web User', userId } = req.body || {};
    const item = aiMediaBotService.storeImageDirectLink({
      buffer: req.file.buffer,
      originalName: req.file.originalname || 'image.png',
      source: 'web',
      userName: String(userName),
      userId: userId ? String(userId) : undefined,
    });

    const directLink = `${origin}${item.fileUrl}`;
    return res.json({
      success: true,
      data: item,
      directLink,
      htmlTag: `<img src="${directLink}" alt="${item.title}" />`,
      markdownTag: `![${item.title}](${directLink})`,
      message: 'ইমেজ ডিরেক্ট লিঙ্ক তৈরি সম্পন্ন হয়েছে!',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || 'ইমেজ আপলোড ব্যর্থ হয়েছে।' });
  }
});

// 4. APK to Direct Download Link
app.post('/api/media-bot/upload/apk-link', apkExtractUpload.single('apkFile'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ success: false, message: 'APK ফাইল আপলোড করুন।' });
    }
    const origin = getRequestBaseOrigin(req);
    const { userName = 'Web User', userId } = req.body || {};
    const item = aiMediaBotService.storeApkDirectLink({
      buffer: req.file.buffer,
      originalName: req.file.originalname || 'application.apk',
      source: 'web',
      userName: String(userName),
      userId: userId ? String(userId) : undefined,
    });

    const directDownloadLink = `${origin}${item.fileUrl}`;
    return res.json({
      success: true,
      data: item,
      directDownloadLink,
      message: 'APK ডিরেক্ট ডাউনলোড লিংক তৈরি সম্পন্ন হয়েছে!',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || 'APK আপলোড ব্যর্থ হয়েছে।' });
  }
});

// 5. History & Stats
app.get('/api/media-bot/history', (req, res) => {
  const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;
  const type = req.query.type ? String(req.query.type) : undefined;
  const items = aiMediaBotService.getHistory(limit, type);
  const stats = aiMediaBotService.getStats();
  return res.json({ success: true, data: { items, stats } });
});

app.get('/api/media-bot/stats', (_req, res) => {
  return res.json({ success: true, data: aiMediaBotService.getStats() });
});

// 6. Delete item
app.delete('/api/media-bot/:id', (req, res) => {
  const ok = aiMediaBotService.deleteItem(req.params.id);
  return res.json({
    success: ok,
    message: ok ? 'মিডিয়া ফাইলটি ডিলিট করা হয়েছে।' : 'মিডিয়া ফাইল পাওয়া যায়নি।',
  });
});

// ================= SUPER-POWERFUL ADMIN AI SITE CONTROLLER =================

async function getCurrentSiteControlState(): Promise<SiteControlState> {
  const adminSettings = await firebaseService.getAdminSettings();
  const botConfig = await firebaseService.getBotConfig();
  return {
    siteName: adminSettings.siteName || 'APK Converter Bot Studio',
    adminName: adminSettings.adminName || 'SK SAKIB',
    botName: botConfig.botName || 'APK Converter Bot',
    defaultAppName: botConfig.defaultAppName || adminSettings.siteName || 'My Web App',
    siteTagline: adminSettings.siteTagline || '',
    seoDescription: adminSettings.seoDescription || '',
    announcementBanner: adminSettings.announcementBanner || '',
    announcementType: adminSettings.announcementType || 'emerald',
    themeAccent: adminSettings.themeAccent || 'emerald',
    siteColorHex: normalizeHex(adminSettings.siteColorHex || ''),
    siteColorName: adminSettings.siteColorName || '',
    siteColorId: Number(adminSettings.siteColorId || 0),
    siteLanguage: adminSettings.siteLanguage === 'en' ? 'en' : 'bn',
    footerText: adminSettings.footerText || '',
    customSectionTitle: adminSettings.customSectionTitle || '',
    customSectionHtml: adminSettings.customSectionHtml || '',
    customCss: adminSettings.customCss || '',
    maintenanceMode: Boolean(botConfig.maintenanceMode),
    maintenanceMessage: botConfig.maintenanceMessage || '',
  };
}

app.get('/api/admin/ai/site-state', requireAdminAuth, async (_req, res) => {
  try {
    const state = await getCurrentSiteControlState();
    return res.json({ success: true, data: state });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'সাইট ডাটা লোড ব্যর্থ হয়েছে।' });
  }
});

app.post('/api/admin/ai/site-command', requireAdminAuth, async (req, res) => {
  try {
    const { instruction, history } = req.body || {};
    const cleanInstruction = String(instruction || '').trim();
    if (!cleanInstruction) {
      return res.status(400).json({ success: false, message: 'AI-কে দেওয়ার জন্য নির্দেশনা লিখুন।' });
    }

    const currentState = await getCurrentSiteControlState();
    const aiResult = await processSiteCommand(
      cleanInstruction,
      currentState,
      Array.isArray(history) ? history : []
    );

    if (aiResult.applyChanges) {
      const u = aiResult.updates;
      if (u.resetCustomization) {
        await firebaseService.updateAdminSettings({
          siteTagline: '',
          announcementBanner: '',
          announcementType: 'emerald',
          themeAccent: 'emerald',
          siteColorHex: '',
          siteColorName: '',
          siteColorId: 0,
          footerText: '',
          customSectionTitle: '',
          customSectionHtml: '',
          customCss: '',
        });
      }

      const adminPatch: Record<string, any> = {};
      if (u.siteName !== undefined) adminPatch.siteName = u.siteName;
      if (u.adminName !== undefined) adminPatch.adminName = u.adminName;
      if (u.siteTagline !== undefined) adminPatch.siteTagline = u.siteTagline;
      if (u.seoDescription !== undefined) adminPatch.seoDescription = u.seoDescription;
      if (u.announcementBanner !== undefined) adminPatch.announcementBanner = u.announcementBanner;
      if (u.announcementType !== undefined) adminPatch.announcementType = u.announcementType;
      if (u.themeAccent !== undefined) adminPatch.themeAccent = u.themeAccent;
      if (u.siteColorHex !== undefined) adminPatch.siteColorHex = u.siteColorHex;
      if (u.siteColorName !== undefined) adminPatch.siteColorName = u.siteColorName;
      if (u.siteColorId !== undefined) adminPatch.siteColorId = u.siteColorId;
      if (u.siteLanguage === 'bn' || u.siteLanguage === 'en') adminPatch.siteLanguage = u.siteLanguage;
      if (u.footerText !== undefined) adminPatch.footerText = u.footerText;
      if (u.customSectionTitle !== undefined) adminPatch.customSectionTitle = u.customSectionTitle;
      if (u.customSectionHtml !== undefined) adminPatch.customSectionHtml = sanitizeCustomHtml(u.customSectionHtml);
      if (u.customCss !== undefined) adminPatch.customCss = sanitizeCustomCss(u.customCss);

      if (Object.keys(adminPatch).length > 0) {
        await firebaseService.updateAdminSettings(adminPatch);
      }

      const botPatch: Record<string, any> = {};
      if (u.botName !== undefined) botPatch.botName = u.botName;
      if (u.siteName !== undefined) botPatch.defaultAppName = u.siteName;
      if (u.maintenanceMode !== undefined) botPatch.maintenanceMode = Boolean(u.maintenanceMode);
      if (u.maintenanceMessage !== undefined) botPatch.maintenanceMessage = u.maintenanceMessage;

      if (Object.keys(botPatch).length > 0) {
        await firebaseService.updateBotConfig(botPatch);
      }

      botService.addLog(
        'info',
        `Admin AI (${aiResult.modelUsed}) সাইট পরিবর্তন করেছে: ${aiResult.changedFields.join(', ') || 'settings'}`
      );
    }

    const updatedState = await getCurrentSiteControlState();
    return res.json({
      success: true,
      reply: aiResult.reply,
      applyChanges: aiResult.applyChanges,
      changedFields: aiResult.changedFields,
      modelUsed: aiResult.modelUsed,
      data: updatedState,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'Admin AI কমান্ড প্রসেস করা যায়নি।',
    });
  }
});

app.post('/api/admin/ai/site-customize', requireAdminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    if (body.resetAll) {
      await firebaseService.updateAdminSettings({
        siteTagline: '',
        announcementBanner: '',
        announcementType: 'emerald',
        themeAccent: 'emerald',
        siteColorHex: '',
        siteColorName: '',
        siteColorId: 0,
        footerText: '',
        customSectionTitle: '',
        customSectionHtml: '',
        customCss: '',
      });
      const updatedState = await getCurrentSiteControlState();
      return res.json({
        success: true,
        message: 'কাস্টম ডিজাইন ও ব্যানার ডিফল্ট অবস্থায় রিসেট করা হয়েছে!',
        data: updatedState,
      });
    }

    const patch: Record<string, any> = {};
    if (typeof body.siteName === 'string' && body.siteName.trim()) {
      patch.siteName = body.siteName.trim().slice(0, 80);
    }
    if (typeof body.adminName === 'string' && body.adminName.trim()) {
      patch.adminName = body.adminName.trim().slice(0, 60);
    }
    if (typeof body.siteTagline === 'string') {
      patch.siteTagline = body.siteTagline.trim().slice(0, 180);
    }
    if (typeof body.seoDescription === 'string') {
      patch.seoDescription = body.seoDescription.trim().slice(0, 320);
    }
    if (typeof body.announcementBanner === 'string') {
      patch.announcementBanner = body.announcementBanner.trim().slice(0, 260);
    }
    if (['emerald', 'cyan', 'amber', 'rose'].includes(body.announcementType)) {
      patch.announcementType = body.announcementType;
    }
    if (['emerald', 'cyan', 'blue', 'purple', 'amber', 'rose'].includes(body.themeAccent)) {
      patch.themeAccent = body.themeAccent;
    }
    if (typeof body.siteColorHex === 'string') {
      const parsed = parseAnyColorCode(body.siteColorHex);
      if (parsed) {
        patch.siteColorHex = parsed.hex;
        patch.siteColorName =
          typeof body.siteColorName === 'string' && body.siteColorName.trim()
            ? body.siteColorName.trim().slice(0, 100)
            : `কালার কোড (${parsed.hex})`;
        patch.siteColorId = Number(body.siteColorId) > 0 ? Math.min(500, Math.max(1, Number(body.siteColorId))) : 0;
      } else if (body.siteColorHex.trim() === '') {
        patch.siteColorHex = '';
        patch.siteColorName = '';
        patch.siteColorId = 0;
      }
    }
    if (body.siteLanguage === 'bn' || body.siteLanguage === 'en') {
      patch.siteLanguage = body.siteLanguage;
    }
    if (typeof body.footerText === 'string') {
      patch.footerText = body.footerText.trim().slice(0, 200);
    }
    if (typeof body.customSectionTitle === 'string') {
      patch.customSectionTitle = body.customSectionTitle.trim().slice(0, 120);
    }
    if (typeof body.customSectionHtml === 'string') {
      patch.customSectionHtml = sanitizeCustomHtml(body.customSectionHtml);
    }
    if (typeof body.customCss === 'string') {
      patch.customCss = sanitizeCustomCss(body.customCss);
    }

    if (Object.keys(patch).length > 0) {
      await firebaseService.updateAdminSettings(patch);
    }

    const botPatch: Record<string, any> = {};
    if (patch.siteName) botPatch.defaultAppName = patch.siteName;
    if (typeof body.botName === 'string' && body.botName.trim()) {
      botPatch.botName = body.botName.trim().slice(0, 60);
    }
    if (typeof body.maintenanceMode === 'boolean') {
      botPatch.maintenanceMode = body.maintenanceMode;
    }
    if (typeof body.maintenanceMessage === 'string') {
      botPatch.maintenanceMessage = body.maintenanceMessage.trim().slice(0, 300);
    }
    if (Object.keys(botPatch).length > 0) {
      await firebaseService.updateBotConfig(botPatch);
    }

    const updatedState = await getCurrentSiteControlState();
    botService.addLog('info', 'অ্যাডমিন সরাসরি সাইট কাস্টমাইজেশন ও নাম আপডেট করেছেন।');
    return res.json({
      success: true,
      message: 'সাইটের নাম ও পরিবর্তন সফলভাবে সেভ করা হয়েছে!',
      data: updatedState,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'সাইট কাস্টমাইজেশন সেভ করা যায়নি।',
    });
  }
});

// ================= GOOGLE SEO: ROBOTS.TXT, SITEMAP.XML & META INJECTION =================

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

app.get('/robots.txt', (req, res) => {
  const origin = getRequestBaseOrigin(req);
  const content = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /workspace/',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.send(content);
});

app.get('/sitemap.xml', (req, res) => {
  const origin = getRequestBaseOrigin(req);
  const today = new Date().toISOString().split('T')[0];
  const publicPages = getSitemapPublicPages();

  const hostedSites = hostingService.getAllSites(origin).filter((s) => s.status === 'live' && s.liveUrl);

  const urlEntries = [
    ...publicPages.map((page) => ({
      loc: page.path === '/' ? `${origin}/` : `${origin}${page.path}`,
      lastmod: today,
      changefreq: page.changefreq,
      priority: page.priority,
    })),
    ...hostedSites.slice(0, 100).map((site) => ({
      loc: site.liveUrl.startsWith('http') ? site.liveUrl : `${origin}${site.liveUrl}`,
      lastmod: (site.updatedAt || site.createdAt || today).slice(0, 10),
      changefreq: 'weekly' as const,
      priority: '0.7',
    })),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlEntries.map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    ),
    '</urlset>',
    '',
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.send(xml);
});

async function injectSeoHead(rawHtml: string, req: express.Request): Promise<string> {
  const origin = getRequestBaseOrigin(req);
  const adminSettings = await firebaseService.getAdminSettings();
  const resolvedLogo = await resolveCurrentSiteLogoBuffer();
  const effectiveLogoPath = resolvedLogo.isCustom ? '/assets/site-logo.png' : '/assets/default-app-icon.png';
  const ogImageUrl = `${origin}${effectiveLogoPath}`;

  const rawTab = typeof req.query?.tab === 'string' ? req.query.tab : 'studio';
  const siteName = adminSettings.siteName || 'APK Converter Bot Studio';
  const seo = getSeoForPage(rawTab, siteName, adminSettings.seoDescription);
  const canonicalUrl = seo.path === '/' ? `${origin}/` : `${origin}${seo.path}`;

  const verificationCode = parseGoogleVerificationCode(
    adminSettings.googleSiteVerification || process.env.GOOGLE_SITE_VERIFICATION || ''
  );
  const verificationMeta = verificationCode
    ? `<meta name="google-site-verification" content="${escapeHtmlAttr(verificationCode)}" />`
    : '';
  const canonicalTag = `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`;

  const schemaJson = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: siteName,
    url: canonicalUrl,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'All',
    description: seo.description,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  });

  let html = rawHtml;
  html = html.replace('<!-- GOOGLE_SEARCH_CONSOLE_META -->', verificationMeta);
  html = html.replace('<!-- CANONICAL_SEO_TAG -->', canonicalTag);
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(seo.title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:site_name"[\s\S]*?\/>/i,
    `<meta property="og:site_name" content="${escapeHtmlAttr(siteName)}" />\n    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(seo.title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(seo.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:image"[\s\S]*?\/>/i,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImageUrl)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(seo.title)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(seo.description)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:image"[\s\S]*?\/>/i,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImageUrl)}" />`
  );
  html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${schemaJson}</script>`
  );

  const ssrColorCss = buildSsrSiteColorCss(adminSettings.siteColorHex || '');
  if (ssrColorCss) {
    html = html
      .replace(/<html\b([^>]*)>/i, '<html$1 data-site-color-active="true">')
      .replace(
        /<\/head>/i,
        `<style id="ssr-site-color-vars">${ssrColorCss}</style>\n  </head>`
      );
  }

  const safeCustomCss = sanitizeCustomCss(adminSettings.customCss || '');
  if (safeCustomCss) {
    html = html.replace(
      /<\/head>/i,
      `<style id="admin-site-custom-css">${safeCustomCss}</style>\n  </head>`
    );
  }

  return html;
}

// ================= FRONTEND / VITE INTEGRATION =================

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    // Development mode: hook into Vite dev server
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get(['/', '/index.html'], async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf8');
        const seoTemplate = await injectSeoHead(template, req);
        const transformed = await vite.transformIndexHtml(req.originalUrl, seoTemplate);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    // Production mode: serve static files from dist with dynamic SEO head injection
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', async (req, res) => {
      try {
        const indexPath = path.join(distPath, 'index.html');
        const template = fs.readFileSync(indexPath, 'utf8');
        const seoHtml = await injectSeoHead(template, req);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(seoHtml);
      } catch {
        res.sendFile(path.join(distPath, 'index.html'));
      }
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`✨ APK Converter Bot Studio listening on http://0.0.0.0:${PORT}`);
    warmUpAndroidTools();
    botServerService.restoreOnStartup().catch(() => {});
    customBotConnectorService.restoreOnStartup().catch(() => {});
  });
  httpServer.keepAliveTimeout = 120000;
  httpServer.headersTimeout = 125000;
  httpServer.requestTimeout = 300000;
}

startServer();

// ==========================================
// 17. Video Management, Watch, Likes & Comments System API Routes
// ==========================================

// Public: Get published videos list
app.get('/api/videos', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const list = videoManagementService.getAllVideos(false).map((v) => ({
      ...v,
      streamUrl: `/api/videos/${v.id}/stream`,
      audioUrl: `/api/videos/${v.id}/audio`,
      downloadVideoUrl: `/api/videos/${v.id}/download-video`,
      downloadAudioUrl: `/api/videos/${v.id}/download-audio`,
    }));
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'ভিডিও তালিকা লোড করা যায়নি।' });
  }
});

// Public: Get single video details + comments
app.get('/api/videos/:id', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const { id } = req.params;
  try {
    const video = videoManagementService.getVideoById(id);
    if (!video || !video.published) {
      return res.status(404).json({ success: false, message: 'ভিডিওটি পাওয়া যায়নি বা প্রকাশিত হয়নি।' });
    }
    videoManagementService.incrementView(id);
    const comments = videoManagementService.getComments(id);
    const userId = String(req.query.userId || '').trim();
    const hasLiked = userId ? videoManagementService.hasUserLiked(id, userId) : false;

    res.json({
      success: true,
      data: {
        ...video,
        streamUrl: `/api/videos/${video.id}/stream`,
        audioUrl: `/api/videos/${video.id}/audio`,
        downloadVideoUrl: `/api/videos/${video.id}/download-video`,
        downloadAudioUrl: `/api/videos/${video.id}/download-audio`,
        hasLiked,
        comments,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'ভিডিও লোড করা যায়নি।' });
  }
});

// Public / Authenticated: Toggle Like on Video (1 like per unique user)
app.post('/api/videos/:id/like', (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  if (!userId || typeof userId !== 'string') {
    return res.status(400).json({ success: false, message: 'ইউজার ID পাওয়া যায়নি। অনুগ্রহ করে লগইন করুন।' });
  }

  try {
    const result = videoManagementService.toggleLike(id, userId.trim());
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || 'লাইক দেওয়া যায়নি।' });
  }
});

// Public / Authenticated: Add Comment
app.post('/api/videos/:id/comments', (req, res) => {
  const { id } = req.params;
  const { userId, userName, userEmail, userPhoto, comment } = req.body;
  if (!userId || !comment || !String(comment).trim()) {
    return res.status(400).json({ success: false, message: 'কমেন্ট বা ইউজার তথ্য অসম্পূর্ণ।' });
  }

  try {
    const newComment = videoManagementService.addComment({
      videoId: id,
      userId: String(userId).trim(),
      userName: String(userName || 'User').trim(),
      userEmail: String(userEmail || '').trim(),
      userPhoto: String(userPhoto || '').trim(),
      comment: String(comment).trim(),
    });
    res.json({ success: true, data: newComment, message: 'কমেন্ট সফলভাবে যোগ করা হয়েছে।' });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err?.message || 'কমেন্ট করা যায়নি।' });
  }
});

// Helper to stream media with standard HTTP 206 Range support
function streamMediaFileWithRanges(
  req: express.Request,
  res: express.Response,
  filePath: string,
  contentType: string,
  attachmentName?: string
) {
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'মিডিয়া ফাইলটি পাওয়া যায়নি।' });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  if (attachmentName) {
    res.setHeader('Content-Disposition', buildSafeContentDisposition(attachmentName));
  }

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (start >= fileSize || end >= fileSize) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      return res.status(416).end();
    }

    const chunkSize = end - start + 1;
    const fileStream = fs.createReadStream(filePath, { start, end });

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });
    fileStream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

// Public: Stream Video with full 206 Range support
app.get('/api/videos/:id/stream', (req, res) => {
  const { id } = req.params;
  try {
    const video = videoManagementService.getVideoById(id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'ভিডিও পাওয়া যায়নি।' });
    }
    const diskPath = videoManagementService.resolveVideoDiskPath(video);
    if (diskPath) {
      const ext = path.extname(diskPath).toLowerCase() || '.mp4';
      const mimeType = ext === '.webm' ? 'video/webm' : 'video/mp4';
      return streamMediaFileWithRanges(req, res, diskPath, mimeType);
    }
    return res.redirect(video.videoUrl);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'ভিডিও স্ট্রিম করা যায়নি।' });
  }
});

// Public: Stream extracted Audio (MP3) for Audio Listening Mode
app.get('/api/videos/:id/audio', async (req, res) => {
  const { id } = req.params;
  try {
    const video = videoManagementService.getVideoById(id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'ভিডিও পাওয়া যায়নি।' });
    }
    const audioPath = await videoManagementService.getOrCreateAudioMp3(id);
    return streamMediaFileWithRanges(req, res, audioPath, 'audio/mpeg');
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'অডিও তৈরি বা স্ট্রিম করতে সমস্যা হয়েছে।' });
  }
});

// Public: Download Video file directly
app.get('/api/videos/:id/download-video', (req, res) => {
  const { id } = req.params;
  try {
    const video = videoManagementService.getVideoById(id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'ভিডিও পাওয়া যায়নি।' });
    }
    const safeTitle = (video.title || 'video').replace(/[^\w\s\u0980-\u09FF.-]/g, '_').trim();
    const diskPath = videoManagementService.resolveVideoDiskPath(video);
    if (diskPath) {
      const ext = path.extname(diskPath).toLowerCase() || '.mp4';
      return streamMediaFileWithRanges(req, res, diskPath, 'video/mp4', `${safeTitle}${ext}`);
    }
    return res.redirect(video.videoUrl);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'ভিডিও ডাউনলোড করতে সমস্যা হয়েছে।' });
  }
});

// Public: Download Audio file (MP3) directly
app.get('/api/videos/:id/download-audio', async (req, res) => {
  const { id } = req.params;
  try {
    const video = videoManagementService.getVideoById(id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'ভিডিও পাওয়া যায়নি।' });
    }
    const safeTitle = (video.title || 'audio').replace(/[^\w\s\u0980-\u09FF.-]/g, '_').trim();
    const audioPath = await videoManagementService.getOrCreateAudioMp3(id);
    return streamMediaFileWithRanges(req, res, audioPath, 'audio/mpeg', `${safeTitle}.mp3`);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'অডিও ফাইল ডাউনলোড করতে সমস্যা হয়েছে।' });
  }
});

// Admin: Get all videos (including unpublished) + stats
app.get('/api/admin/videos', requireAdminAuth, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const videos = videoManagementService.getAllVideos(true);
    const stats = videoManagementService.getStats();
    res.json({ success: true, data: { videos, stats } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'অ্যাডমিন ভিডিও লোড ব্যর্থ।' });
  }
});

const adminVideoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

// Admin: Create video
app.post(
  '/api/admin/videos',
  requireAdminAuth,
  adminVideoUpload.fields([
    { name: 'videoFile', maxCount: 1 },
    { name: 'thumbnailFile', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const vFile = files?.videoFile?.[0];
      const tFile = files?.thumbnailFile?.[0];

      let { title, description, videoUrl, thumbnailUrl, published, views, likes } = req.body;
      const isPub = published === true || published === 'true';

      const uploadDir = path.resolve(process.cwd(), 'public', 'uploads', 'videos');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true, mode: 0o755 });
      }

      if (vFile) {
        const ext = path.extname(vFile.originalname || '.mp4') || '.mp4';
        const fileName = `vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, vFile.buffer);
        videoUrl = `/uploads/videos/${fileName}`;
      }

      if (tFile) {
        const ext = path.extname(tFile.originalname || '.png') || '.png';
        const fileName = `thumb_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, tFile.buffer);
        thumbnailUrl = `/uploads/videos/${fileName}`;
      }

      if (!title || (!videoUrl && !vFile)) {
        return res.status(400).json({ success: false, message: 'ভিডিওর শিরোনাম এবং ভিডিও ফাইল অথবা লিংক আবশ্যক।' });
      }

      const video = videoManagementService.createVideo({
        title,
        description,
        videoUrl: videoUrl || '',
        thumbnailUrl: thumbnailUrl || '',
        published: isPub,
        views: views !== undefined && views !== '' && !isNaN(Number(views)) ? Number(views) : undefined,
        likes: likes !== undefined && likes !== '' && !isNaN(Number(likes)) ? Number(likes) : undefined,
      });
      botService.addLog('info', `অ্যাডমিন নতুন ভিডিও আপলোড করেছেন: ${video.title}`);
      return res.json({ success: true, data: video, message: 'ভিডিও সফলভাবে আপলোড ও তৈরি করা হয়েছে।' });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'ভিডিও তৈরি করা যায়নি।' });
    }
  }
);

// Admin: Update video
app.put(
  '/api/admin/videos/:id',
  requireAdminAuth,
  adminVideoUpload.fields([
    { name: 'videoFile', maxCount: 1 },
    { name: 'thumbnailFile', maxCount: 1 },
  ]),
  async (req, res) => {
    const { id } = req.params;
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const vFile = files?.videoFile?.[0];
      const tFile = files?.thumbnailFile?.[0];

      let { title, description, videoUrl, thumbnailUrl, published, views, likes } = req.body || {};
      let isPub: boolean | undefined = undefined;
      if (published !== undefined) {
        isPub =
          typeof published === 'boolean'
            ? published
            : published === 'true' || published === 1 || published === '1' || published === 'public';
      }

      const uploadDir = path.resolve(process.cwd(), 'public', 'uploads', 'videos');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true, mode: 0o755 });
      }

      if (vFile) {
        const ext = path.extname(vFile.originalname || '.mp4') || '.mp4';
        const fileName = `vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, vFile.buffer);
        videoUrl = `/uploads/videos/${fileName}`;
      }

      if (tFile) {
        const ext = path.extname(tFile.originalname || '.png') || '.png';
        const fileName = `thumb_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, tFile.buffer);
        thumbnailUrl = `/uploads/videos/${fileName}`;
      }

      const updated = videoManagementService.updateVideo(id, {
        ...(title !== undefined ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(videoUrl !== undefined ? { videoUrl } : {}),
        ...(thumbnailUrl !== undefined ? { thumbnailUrl } : {}),
        ...(isPub !== undefined ? { published: isPub } : {}),
        ...(views !== undefined && views !== '' && !isNaN(Number(views)) ? { views: Number(views) } : {}),
        ...(likes !== undefined && likes !== '' && !isNaN(Number(likes)) ? { likes: Number(likes) } : {}),
      });

      if (!updated) {
        return res.status(404).json({ success: false, message: 'ভিডিওটি পাওয়া যায়নি।' });
      }
      botService.addLog('info', `অ্যাডমিন ভিডিও আপডেট করেছেন: ${updated.title}`);
      return res.json({ success: true, data: updated, message: 'ভিডিও সফলভাবে আপডেট করা হয়েছে।' });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'ভিডিও আপডেট করা যায়নি।' });
    }
  }
);

// Admin: Toggle Video Public / Published Status directly (Fast JSON endpoint)
app.post('/api/admin/videos/:id/toggle-publish', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  try {
    const video = videoManagementService.getVideoById(id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'ভিডিওটি পাওয়া যায়নি।' });
    }

    let targetPub: boolean;
    if (req.body?.published !== undefined) {
      const p = req.body.published;
      targetPub = typeof p === 'boolean' ? p : p === 'true' || p === 1 || p === '1' || p === 'public';
    } else {
      targetPub = !video.published;
    }

    const updated = videoManagementService.updateVideo(id, { published: targetPub });
    if (!updated) {
      return res.status(404).json({ success: false, message: 'ভিডিও আপডেট করা যায়নি।' });
    }

    botService.addLog(
      'info',
      `অ্যাডমিন ভিডিও পাবলিশ স্ট্যাটাস পরিবর্তন করেছেন: ${updated.title} -> ${updated.published ? 'Public (পাবলিক)' : 'Private (আনপাবলিক)'}`
    );

    return res.json({
      success: true,
      data: updated,
      published: updated.published,
      message: updated.published
        ? '✅ ভিডিওটি সফলভাবে পাবলিক করা হয়েছে! সাইটের সকল ভিজিটর এখন দেখতে পাবেন।'
        : '🔒 ভিডিওটি আনপাবলিক (প্রাইভেট) করা হয়েছে।',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'পাবলিশ স্ট্যাটাস পরিবর্তন ব্যর্থ।' });
  }
});

// Admin: Custom Views & Likes update / boost
const handleAdminVideoMetrics = (req: express.Request, res: express.Response) => {
  const { id } = req.params;
  try {
    const video = videoManagementService.getVideoById(id);
    if (!video) {
      return res.status(404).json({ success: false, message: 'ভিডিওটি পাওয়া যায়নি।' });
    }

    const { views, likes, addViews, addLikes } = req.body || {};
    const updated = videoManagementService.updateMetrics(id, {
      views: views !== undefined && views !== '' && !isNaN(Number(views)) ? Number(views) : undefined,
      likes: likes !== undefined && likes !== '' && !isNaN(Number(likes)) ? Number(likes) : undefined,
      addViews: addViews !== undefined && addViews !== '' && !isNaN(Number(addViews)) ? Number(addViews) : undefined,
      addLikes: addLikes !== undefined && addLikes !== '' && !isNaN(Number(addLikes)) ? Number(addLikes) : undefined,
    });

    if (!updated) {
      return res.status(404).json({ success: false, message: 'মেট্রিক্স আপডেট করা যায়নি।' });
    }

    botService.addLog(
      'info',
      `অ্যাডমিন ভিডিও মেট্রিক্স আপডেট করেছেন: "${updated.title}" -> Views: ${updated.views}, Likes: ${updated.likes}`
    );

    return res.json({
      success: true,
      data: updated,
      message: 'ভিডিও ভিউ এবং লাইক সফলভাবে আপডেট করা হয়েছে!',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'মেট্রিক্স আপডেট ব্যর্থ।' });
  }
};
app.post('/api/admin/videos/:id/metrics', requireAdminAuth, handleAdminVideoMetrics);
app.put('/api/admin/videos/:id/metrics', requireAdminAuth, handleAdminVideoMetrics);

// Admin: Delete video (supports DELETE and POST)
const handleAdminDeleteVideo = (req: express.Request, res: express.Response) => {
  const { id } = req.params;
  try {
    const success = videoManagementService.deleteVideo(id);
    if (!success) {
      return res.status(404).json({ success: false, message: 'ভিডিওটি পাওয়া যায়নি।' });
    }
    botService.addLog('info', `অ্যাডমিন ভিডিও ডিলিট করেছেন: ID ${id}`);
    res.json({ success: true, message: 'ভিডিও সফলভাবে ডিলিট করা হয়েছে।' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'ভিডিও ডিলিট করা যায়নি।' });
  }
};
app.delete('/api/admin/videos/:id', requireAdminAuth, handleAdminDeleteVideo);
app.post('/api/admin/videos/:id/delete', requireAdminAuth, handleAdminDeleteVideo);

// Admin: Delete comment (supports DELETE and POST)
const handleAdminDeleteComment = (req: express.Request, res: express.Response) => {
  const { commentId } = req.params;
  try {
    const success = videoManagementService.deleteComment(commentId);
    if (!success) {
      return res.status(404).json({ success: false, message: 'কমেন্টটি পাওয়া যায়নি।' });
    }
    botService.addLog('info', `অ্যাডমিন অপ্রয়োজনীয় কমেন্ট ডিলিট করেছেন: ID ${commentId}`);
    res.json({ success: true, message: 'কমেন্ট সফলভাবে ডিলিট করা হয়েছে।' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err?.message || 'কমেন্ট ডিলিট করা যায়নি।' });
  }
};
app.delete('/api/admin/video-comments/:commentId', requireAdminAuth, handleAdminDeleteComment);
app.post('/api/admin/video-comments/:commentId/delete', requireAdminAuth, handleAdminDeleteComment);
