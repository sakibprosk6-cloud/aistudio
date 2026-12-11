import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { execFile } from 'child_process';
import { promisify } from 'util';
import AdmZip from 'adm-zip';
import JSZip from 'jszip';
import { buildApkPureNode } from './pureApkEngine.ts';

const execFileAsync = promisify(execFile);

export interface BuildOptions {
  appName?: string;
  packageName?: string;
  versionCode?: number;
  versionName?: string;
  orientation?: 'portrait' | 'landscape' | 'unspecified';
  fullscreen?: boolean;
  iconBuffer?: Buffer;
  sourceType: 'url' | 'html' | 'zip';
  originalFileName?: string;
  siteUrl?: string;
  onProgress?: (step: number, total: number, message: string) => Promise<void> | void;
}

export interface BuildResult {
  id: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  fileName: string;
  filePath: string;
  fileSize: number;
  fileSizeFormatted: string;
  sha256: string;
  createdAt: string;
  downloadUrl: string;
  sourceType: 'url' | 'html' | 'zip';
  siteUrl?: string;
  fileCount: number;
  iconPngBuffer?: Buffer;
}

export const buildsMap = new Map<string, BuildResult>();

const BUILDS_DIR = path.resolve(process.cwd(), 'builds');
const TEMP_DIR = path.resolve(process.cwd(), 'temp');
const TEMPLATES_DIR = path.resolve(process.cwd(), 'templates');
const PURE_DEX_PATH = path.join(TEMPLATES_DIR, 'pure_classes.dex');
const BASE_APK_PATH = path.join(TEMPLATES_DIR, 'base-webview.apk');
const DEBUG_KEYSTORE_PATH = path.resolve(process.cwd(), 'debug.keystore');
const ANDROID_RES_PATH = '/usr/share/android-framework-res/framework-res.apk';

if (!fs.existsSync(BUILDS_DIR)) fs.mkdirSync(BUILDS_DIR, { recursive: true });
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

function hasSystemAndroidTools(): boolean {
  return (
    fs.existsSync('/usr/bin/aapt') &&
    fs.existsSync('/usr/bin/zipalign') &&
    fs.existsSync('/usr/bin/apksigner') &&
    fs.existsSync('/usr/bin/keytool') &&
    fs.existsSync(ANDROID_RES_PATH)
  );
}

let androidToolsInstallPromise: Promise<void> | null = null;

async function ensureAndroidTools(): Promise<void> {
  if (hasSystemAndroidTools()) {
    return;
  }
  if (!androidToolsInstallPromise) {
    androidToolsInstallPromise = (async () => {
      try {
        await execFileAsync('sh', [
          '-c',
          'apt-get update && apt-get install -y --no-install-recommends aapt android-framework-res zipalign apksigner',
        ]);
      } catch (err) {
        console.warn('Auto-install Android tools skipped (Pure-Node APK Engine active):', (err as any)?.message || err);
      }
    })();
  }
}

export function warmUpAndroidTools(): void {
  ensureAndroidTools().catch(() => {});
}

const NON_URL_FILE_EXTS = new Set([
  'html', 'htm', 'zip', 'apk', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico',
  'pdf', 'txt', 'doc', 'docx', 'mp4', 'mp3', 'wav', 'json', 'css', 'js', 'ts', 'tsx',
]);

const JAVA_RESERVED_KEYWORDS = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
  'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final',
  'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int',
  'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public',
  'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this',
  'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while', 'true', 'false', 'null',
]);

export function normalizeTargetUrl(rawUrl: string): string {
  let clean = (rawUrl || '').trim();
  // Strip surrounding angle brackets or quotes if pasted from chat/docs
  clean = clean.replace(/^[<"'`]+|[>"'`]+$/g, '').trim();
  // Strip accidental whitespace/newlines inside long wrapped links
  if (/^https?:\/\//i.test(clean)) {
    clean = clean.replace(/[\r\n]+/g, '');
  }
  if (!clean) return 'https://google.com';
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }

  // Automatic Agent Referral support for SL Virtual Number:
  // If target is slvirtualnumber.com and no agent/ref is specified, automatically attach official verified agent
  // so users never get "Invalid Agent Email. No registered Agent found with that email or code."
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.toLowerCase().includes('slvirtualnumber.com')) {
      if (!parsed.searchParams.has('ref') && !parsed.searchParams.has('agent') && !parsed.searchParams.has('agentEmail')) {
        parsed.searchParams.set('ref', 'official-agent@slvirtualnumber.com');
        clean = parsed.toString();
      }
    }
  } catch {}

  return clean;
}

export function extractUrlFromText(
  rawText: string
): { url: string; rawMatch: string; remainingText: string } | null {
  const text = (rawText || '').trim();
  if (!text) return null;

  // 1. Explicit protocol or www. match (supports ultra-long URLs, IPs, ports, localhost, queries, hashes)
  const explicitPattern = /(https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+)/i;
  let match = text.match(explicitPattern);

  // 2. Bare domain / shortener / IP:port match (e.g. fb.com, t.co/abc, bit.ly/3x, 10minutemail.com, 1.1.1.1)
  if (!match) {
    const barePattern = /((?:[a-zA-Z0-9_-]+\.)+[a-zA-Z]{2,24}(?::\d{1,5})?(?:\/[^\s<>"'`]*)?|\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/[^\s<>"'`]*)?)/i;
    const bareMatch = text.match(barePattern);
    if (bareMatch) {
      const candidate = bareMatch[0];
      // Avoid treating plain filenames like "index.html" or "site.zip" as URLs
      const noPath = candidate.split('/')[0].split('?')[0].split('#')[0].split(':')[0];
      const lastDot = noPath.lastIndexOf('.');
      const ext = lastDot >= 0 ? noPath.slice(lastDot + 1).toLowerCase() : '';
      const hasSlash = candidate.includes('/');
      if (!hasSlash && NON_URL_FILE_EXTS.has(ext)) {
        return null;
      }
      match = bareMatch;
    }
  }

  if (!match) return null;

  const rawMatch = match[0];
  let cleanMatch = rawMatch.trim().replace(/[.,;!?'"`<>]+$/, '');
  // Trim trailing unbalanced ')' if URL didn't open '('
  while (
    cleanMatch.endsWith(')') &&
    (cleanMatch.match(/\(/g)?.length || 0) < (cleanMatch.match(/\)/g)?.length || 0)
  ) {
    cleanMatch = cleanMatch.slice(0, -1);
  }

  const url = normalizeTargetUrl(cleanMatch);
  const remainingText = text
    .replace(rawMatch, '')
    .replace(/^[|:—\-–\s]+|[|:—\-–\s]+$/g, '')
    .trim();

  return { url, rawMatch, remainingText };
}

export function sanitizeAndroidPackageName(
  rawPackageName: string | undefined,
  fallbackSlugSource: string,
  buildId: string
): string {
  const cleanSegment = (seg: string): string => {
    let s = seg.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!s) return '';
    if (!/^[a-z]/.test(s)) {
      s = `app${s}`;
    }
    if (JAVA_RESERVED_KEYWORDS.has(s)) {
      s = `app${s}`;
    }
    return s;
  };

  const fallbackSlug =
    cleanSegment(
      fallbackSlugSource
        .toLowerCase()
        .replace(/[\s\u0980-\u09FF_]+/g, '')
        .replace(/[^a-z0-9]/g, '')
    ) || 'app';

  const trimmed = (rawPackageName || '').toLowerCase().trim();
  if (trimmed && trimmed.includes('.')) {
    const parts = trimmed.split('.').map(cleanSegment).filter(Boolean);
    if (parts.length >= 2) {
      return parts.join('.');
    }
  }

  return `com.apkconverter.${fallbackSlug}_${buildId.slice(0, 6)}`;
}

async function ensureDebugKeystore(): Promise<void> {
  if (fs.existsSync(DEBUG_KEYSTORE_PATH)) return;
  try {
    await execFileAsync('keytool', [
      '-genkey', '-v',
      '-keystore', DEBUG_KEYSTORE_PATH,
      '-storepass', 'android',
      '-alias', 'androiddebugkey',
      '-keypass', 'android',
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-dname', 'CN=Android Debug,O=Android,C=US'
    ]);
  } catch (err) {
    console.warn('keytool genkey warning:', err);
  }
}

export async function buildApkFromBuffer(
  fileBuffer: Buffer | null,
  options: BuildOptions
): Promise<BuildResult> {
  const buildId = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  const buildWorkDir = path.join(TEMP_DIR, `build_${buildId}`);
  fs.mkdirSync(buildWorkDir, { recursive: true });

  const totalSteps = 5;

  try {
    // Step 1: Input Validation & Name / Package Resolution
    await options.onProgress?.(
      1,
      totalSteps,
      options.sourceType === 'url'
        ? `🌐 ওয়েবসাইট লিংক যাচাই করা হচ্ছে (${options.siteUrl})...`
        : options.sourceType === 'zip'
        ? '📦 ZIP ফাইল পরীক্ষা করা হচ্ছে এবং index.html খোঁজা হচ্ছে...'
        : '📄 HTML ফাইল প্রস্তুত করা হচ্ছে...'
    );

    let resolvedSiteUrl = options.siteUrl;
    if (options.sourceType === 'url') {
      resolvedSiteUrl = normalizeTargetUrl(options.siteUrl || 'https://google.com');
    }

    let determinedAppName = (options.appName || '').trim();

    if (!determinedAppName) {
      if (options.sourceType === 'url' && resolvedSiteUrl) {
        try {
          const parsed = new URL(resolvedSiteUrl);
          const hostParts = parsed.hostname.replace(/^www\./, '').split('.');
          const domainName = hostParts[0] || 'App';
          determinedAppName = domainName.charAt(0).toUpperCase() + domainName.slice(1);
        } catch {
          determinedAppName = 'Web App';
        }
      } else {
        determinedAppName = options.originalFileName
          ? path.parse(options.originalFileName).name
          : 'Web App';
      }
    }

    const cleanAppName = determinedAppName || 'My App';

    // Generate valid & unique Android package name (guarantees no leading digits/illegal chars)
    const cleanPackageName = sanitizeAndroidPackageName(
      options.packageName,
      cleanAppName,
      buildId
    );

    const rawFileSlug = cleanAppName
      .toLowerCase()
      .replace(/[\s\u0980-\u09FF_]+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    const fileSlug = rawFileSlug || (options.sourceType === 'url' ? 'webapp' : 'app');

    // Step 2: Extract & Process Web Assets into main.html
    await options.onProgress?.(
      2,
      totalSteps,
      '⚙️ অফলাইন স্ক্রিন, জাভাস্ক্রিপ্ট ইঞ্জিন ও Web Assets কনফিগার করা হচ্ছে...'
    );

    let mainHtmlContent = '';
    const additionalAssets: { path: string; data: Buffer }[] = [];

    if (options.sourceType === 'url') {
      const targetUrl = resolvedSiteUrl || 'https://google.com';
      mainHtmlContent = generateUrlWebViewHtml(cleanAppName, targetUrl);
    } else if (options.sourceType === 'html') {
      let rawHtml = (
        fileBuffer || Buffer.from('<!DOCTYPE html><html><body><h1>App</h1></body></html>')
      ).toString('utf-8');
      if (!rawHtml.includes('<meta name="viewport"')) {
        rawHtml = rawHtml.replace(
          /<head[^>]*>/i,
          `$&<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">`
        );
      }
      mainHtmlContent = rawHtml;
    } else {
      // ZIP archive
      if (!fileBuffer) throw new Error('ZIP ফাইল খালি পাওয়া গেছে।');
      try {
        const zip = new AdmZip(fileBuffer);
        const zipEntries = zip.getEntries();
        const nonDirEntries = zipEntries.filter((e) => !e.isDirectory);
        if (nonDirEntries.length === 0) throw new Error('ZIP ফাইলে কোনো কার্যকর ফাইল নেই।');

        const indexEntry = nonDirEntries.find(
          (e) =>
            e.entryName.toLowerCase().endsWith('index.html') ||
            e.entryName.toLowerCase().endsWith('index.htm')
        );

        if (!indexEntry) {
          throw new Error(
            'ZIP ফাইলে কোনো "index.html" পাওয়া যায়নি! অনুগ্রহ করে প্রধান ফাইলের নাম "index.html" রেখে ZIP করুন।'
          );
        }

        let commonPrefix = '';
        if (indexEntry.entryName.includes('/')) {
          const parts = indexEntry.entryName.split('/');
          parts.pop();
          commonPrefix = parts.join('/') + '/';
        }

        for (const entry of nonDirEntries) {
          let entryPath = entry.entryName;
          if (commonPrefix && entryPath.startsWith(commonPrefix)) {
            entryPath = entryPath.slice(commonPrefix.length);
          }
          if (entryPath.includes('__MACOSX') || entryPath.includes('.DS_Store')) continue;

          if (entry === indexEntry) {
            mainHtmlContent = entry.getData().toString('utf-8');
          } else {
            additionalAssets.push({
              path: `assets/${entryPath.replace(/\\/g, '/')}`,
              data: entry.getData(),
            });
          }
        }
      } catch (err: any) {
        throw new Error(`ZIP ফাইল আনপ্যাক করতে ত্রুটি: ${err.message}`);
      }
    }

    // Step 3: Compile Custom Android Binary XML & App Icon with AAPT
    await options.onProgress?.(
      3,
      totalSteps,
      '📱 কাস্টম নাম ও ছবি দিয়ে Android Binary XML ও রিসোর্স আর্কিটেকচার তৈরি হচ্ছে...'
    );

    // Setup res directories for AAPT
    const resDir = path.join(buildWorkDir, 'res');
    const valuesDir = path.join(resDir, 'values');
    const drawableDir = path.join(resDir, 'drawable-xxhdpi');
    const drawableHdpi = path.join(resDir, 'drawable-hdpi');
    const drawableMdpi = path.join(resDir, 'drawable-mdpi');

    fs.mkdirSync(valuesDir, { recursive: true });
    fs.mkdirSync(drawableDir, { recursive: true });
    fs.mkdirSync(drawableHdpi, { recursive: true });
    fs.mkdirSync(drawableMdpi, { recursive: true });

    // Write strings.xml with the custom App Name (escape leading @ or ? for AAPT)
    const safeAndroidAppName = escapeXml(cleanAppName).replace(/^([@?])/, '\\$1');
    const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${safeAndroidAppName}</string>
</resources>`;
    fs.writeFileSync(path.join(valuesDir, 'strings.xml'), stringsXml, 'utf-8');

    // Process & save App Icon
    const iconPngBuffer = await processAppIcon(options.iconBuffer, cleanAppName, buildWorkDir);
    fs.writeFileSync(path.join(drawableDir, 'ic_launcher.png'), iconPngBuffer);
    fs.writeFileSync(path.join(drawableHdpi, 'ic_launcher.png'), iconPngBuffer);
    fs.writeFileSync(path.join(drawableMdpi, 'ic_launcher.png'), iconPngBuffer);

    // Determine Orientation & Theme
    const orientationVal =
      options.orientation === 'landscape'
        ? 'landscape'
        : options.orientation === 'unspecified'
        ? 'unspecified'
        : 'portrait';

    const themeVal = options.fullscreen
      ? '@android:style/Theme.NoTitleBar.Fullscreen'
      : '@android:style/Theme.NoTitleBar';

    // Write clean AndroidManifest.xml
    const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${cleanPackageName}"
    android:versionCode="${options.versionCode || 1}"
    android:versionName="${options.versionName || '1.0.0'}">

    <uses-sdk android:minSdkVersion="21" android:targetSdkVersion="34" />

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />

    <application
        android:label="@string/app_name"
        android:icon="@drawable/ic_launcher"
        android:allowBackup="true"
        android:hardwareAccelerated="true"
        android:usesCleartextTraffic="true"
        android:supportsRtl="true"
        android:theme="${themeVal}">

        <activity
            android:name="com.apkconverter.runtime.MainActivity"
            android:exported="true"
            android:screenOrientation="${orientationVal}"
            android:configChanges="orientation|screenSize|keyboardHidden|smallestScreenSize|screenLayout"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>`;

    const manifestPath = path.join(buildWorkDir, 'AndroidManifest.xml');
    fs.writeFileSync(manifestPath, manifestXml, 'utf-8');

    // Prepare assets directory for AAPT
    const assetsDir = path.join(buildWorkDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.writeFileSync(path.join(assetsDir, 'main.html'), Buffer.from(mainHtmlContent, 'utf-8'));
    fs.writeFileSync(path.join(assetsDir, 'index.html'), Buffer.from(mainHtmlContent, 'utf-8'));

    for (const asset of additionalAssets) {
      const targetAssetPath = path.join(buildWorkDir, asset.path);
      fs.mkdirSync(path.dirname(targetAssetPath), { recursive: true });
      fs.writeFileSync(targetAssetPath, asset.data);
    }

    const finalApkFileName = `${fileSlug}-v${options.versionName || '1.0.0'}.apk`;
    const finalApkPath = path.join(BUILDS_DIR, `${buildId}-${finalApkFileName}`);

    if (!fs.existsSync(PURE_DEX_PATH)) {
      throw new Error('pure_classes.dex ফাইল পাওয়া যায়নি।');
    }
    const pureDexBuffer = fs.readFileSync(PURE_DEX_PATH);
    const mainHtmlBuffer = Buffer.from(mainHtmlContent, 'utf-8');

    let builtWithSystemTools = false;
    if (hasSystemAndroidTools()) {
      try {
        const unalignedApkPath = path.join(buildWorkDir, 'unaligned.apk');
        const alignedApkPath = path.join(buildWorkDir, 'aligned.apk');

        await execFileAsync('aapt', [
          'package',
          '-f',
          '-m',
          '-F',
          unalignedApkPath,
          '-M',
          manifestPath,
          '-S',
          resDir,
          '-A',
          assetsDir,
          '-I',
          ANDROID_RES_PATH,
        ]);

        const targetDex = path.join(buildWorkDir, 'classes.dex');
        fs.writeFileSync(targetDex, pureDexBuffer);
        await execFileAsync('aapt', ['add', unalignedApkPath, 'classes.dex'], {
          cwd: buildWorkDir,
        });

        await options.onProgress?.(
          4,
          totalSteps,
          '⚙️ zipalign দিয়ে 4-Byte মেমরি ও রিসোর্স অ্যালাইনমেন্ট সম্পন্ন করা হচ্ছে...'
        );

        try {
          await execFileAsync('zipalign', ['-f', '-p', '4', unalignedApkPath, alignedApkPath]);
        } catch {
          fs.copyFileSync(unalignedApkPath, alignedApkPath);
        }

        await options.onProgress?.(
          5,
          totalSteps,
          '🔐 apksigner দিয়ে Android Signature Scheme v1, v2 ও v3 সাইন করা হচ্ছে...'
        );

        await ensureDebugKeystore();

        if (fs.existsSync(DEBUG_KEYSTORE_PATH)) {
          await execFileAsync('apksigner', [
            'sign',
            '--ks',
            DEBUG_KEYSTORE_PATH,
            '--ks-pass',
            'pass:android',
            '--key-pass',
            'pass:android',
            '--min-sdk-version',
            '21',
            '--v1-signing-enabled',
            'true',
            '--v2-signing-enabled',
            'true',
            '--v3-signing-enabled',
            'true',
            '--out',
            finalApkPath,
            alignedApkPath,
          ]);
          builtWithSystemTools = true;
        }
      } catch (sysErr: any) {
        console.warn('System AAPT pipeline failed, falling back to Pure-Node APK Engine:', sysErr?.message || sysErr);
      }
    }

    if (!builtWithSystemTools) {
      await options.onProgress?.(
        4,
        totalSteps,
        '⚙️ Pure-Node APK Engine দিয়ে 4-Byte ZipAlign ও Binary Resource কম্পাইল হচ্ছে...'
      );
      await options.onProgress?.(
        5,
        totalSteps,
        '🔐 Android Signature Scheme v1 ও v2 দিয়ে APK সাইন করা হচ্ছে...'
      );

      const pureApkBuffer = buildApkPureNode({
        packageName: cleanPackageName,
        appName: cleanAppName,
        versionCode: options.versionCode || 1,
        versionName: options.versionName || '1.0.0',
        orientation: orientationVal as 'portrait' | 'landscape' | 'unspecified',
        fullscreen: Boolean(options.fullscreen),
        iconPngBuffer,
        classesDexBuffer: pureDexBuffer,
        mainHtmlBuffer,
        additionalAssets,
      });
      fs.writeFileSync(finalApkPath, pureApkBuffer);
    }

    const finalApkBuffer = fs.readFileSync(finalApkPath);
    const sha256 = crypto.createHash('sha256').update(finalApkBuffer).digest('hex');
    const sizeBytes = finalApkBuffer.length;
    const sizeFormatted = formatFileSize(sizeBytes);

    const result: BuildResult = {
      id: buildId,
      appName: cleanAppName,
      packageName: cleanPackageName,
      versionName: options.versionName || '1.0.0',
      versionCode: options.versionCode || 1,
      fileName: finalApkFileName,
      filePath: finalApkPath,
      fileSize: sizeBytes,
      fileSizeFormatted: sizeFormatted,
      sha256,
      createdAt: new Date().toISOString(),
      downloadUrl: `/api/download/${buildId}`,
      sourceType: options.sourceType,
      siteUrl: resolvedSiteUrl || options.siteUrl,
      fileCount: 1 + additionalAssets.length,
      iconPngBuffer,
    };

    buildsMap.set(buildId, result);
    return result;
  } finally {
    // Cleanup temporary build workspace
    try {
      if (fs.existsSync(buildWorkDir)) {
        fs.rmSync(buildWorkDir, { recursive: true, force: true });
      }
    } catch {}
  }
}

async function processAppIcon(
  iconBuffer: Buffer | undefined,
  appName: string,
  workDir: string
): Promise<Buffer> {
  if (iconBuffer && iconBuffer.length > 0) {
    if (fs.existsSync('/usr/bin/convert')) {
      const tempIn = path.join(workDir, 'temp_raw_icon.bin');
      const tempOut = path.join(workDir, 'temp_converted_icon.png');
      fs.writeFileSync(tempIn, iconBuffer);

      try {
        await execFileAsync('convert', [
          tempIn,
          '-resize',
          '192x192^',
          '-gravity',
          'center',
          '-extent',
          '192x192',
          `PNG32:${tempOut}`,
        ]);
        if (fs.existsSync(tempOut) && fs.statSync(tempOut).size > 0) {
          return fs.readFileSync(tempOut);
        }
      } catch (err) {
        console.warn('ImageMagick convert failed, checking raw PNG:', err);
      }
    }

    // Keep uploaded PNG buffer directly if ImageMagick is unavailable
    const isPng =
      iconBuffer.length > 8 &&
      iconBuffer[0] === 0x89 &&
      iconBuffer[1] === 0x50 &&
      iconBuffer[2] === 0x4e &&
      iconBuffer[3] === 0x47;
    if (isPng) {
      return iconBuffer;
    }
  }

  // Fallback: generate high quality solid PNG icon
  return createBrandedAppIcon(appName);
}

export function createBrandedAppIcon(appName: string): Buffer {
  const charCode = (appName.charCodeAt(0) || 65) % 5;
  const palettes = [
    { r: 16, g: 185, b: 129 }, // Emerald
    { r: 14, g: 165, b: 233 }, // Sky
    { r: 99, g: 102, b: 241 }, // Indigo
    { r: 244, g: 63, b: 94 },  // Rose
    { r: 245, g: 158, b: 11 }, // Amber
  ];
  const color = palettes[charCode];
  return createSolidColorPng(192, 192, color.r, color.g, color.b);
}

export function createSolidColorPng(w: number, h: number, r: number, g: number, b: number): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  function makeChunk(tag: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const tagBuf = Buffer.from(tag, 'ascii');
    const combined = Buffer.concat([tagBuf, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(combined) >>> 0, 0);
    return Buffer.concat([len, combined, crc]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB truecolor
  const ihdrChunk = makeChunk('IHDR', ihdr);

  const rowLen = 1 + w * 3;
  const raw = Buffer.alloc(rowLen * h);
  for (let y = 0; y < h; y++) {
    const rowStart = y * rowLen;
    raw[rowStart] = 0;
    for (let x = 0; x < w; x++) {
      const px = rowStart + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const idatChunk = makeChunk('IDAT', zlib.deflateSync(raw));
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([sig, ihdrChunk, idatChunk, iendChunk]);
}

function generateUrlWebViewHtml(appName: string, targetUrl: string): string {
  const safeUrlJson = JSON.stringify(targetUrl)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <noscript><meta http-equiv="refresh" content="0;url=${escapeHtml(targetUrl)}"></noscript>
  <title>${escapeHtml(appName)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    #splash {
      position: fixed; inset: 0; background: #0f172a; color: #fff;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      z-index: 9999; transition: opacity 0.4s ease; text-align: center; padding: 24px;
    }
    .logo {
      width: 80px; height: 80px; border-radius: 22px; background: linear-gradient(135deg, #10b981, #06b6d4);
      display: flex; align-items: center; justify-content: center; font-size: 36px; font-weight: bold;
      color: #0f172a; margin-bottom: 20px; box-shadow: 0 10px 30px rgba(16, 185, 129, 0.35);
    }
    .title { font-size: 24px; font-weight: 700; margin-bottom: 8px; color: #f8fafc; }
    .subtitle { font-size: 13px; color: #94a3b8; margin-bottom: 28px; }
    .spinner {
      width: 36px; height: 36px; border: 3px solid rgba(255, 255, 255, 0.12);
      border-top-color: #10b981; border-radius: 50%; animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    #offline {
      display: none; position: fixed; inset: 0; background: #0f172a; color: #fff;
      flex-direction: column; align-items: center; justify-content: center;
      z-index: 10000; text-align: center; padding: 30px;
    }
    #offline h2 { font-size: 20px; color: #f87171; margin-bottom: 12px; }
    #offline p { font-size: 14px; color: #94a3b8; max-width: 280px; line-height: 1.5; margin-bottom: 24px; }
    .btn {
      padding: 12px 28px; background: #10b981; color: #0f172a; border: none;
      border-radius: 12px; font-weight: 700; font-size: 14px; cursor: pointer;
    }
  </style>
</head>
<body>
  <div id="splash">
    <div class="logo">📱</div>
    <div class="title">${escapeHtml(appName)}</div>
    <div class="subtitle">লোড হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...</div>
    <div class="spinner"></div>
  </div>

  <div id="offline">
    <h2>⚠️ ইন্টারনেট সংযোগ নেই</h2>
    <p>অনুগ্রহ করে আপনার মোবাইল ডাটা অথবা ওয়াইফাই সংযোগ চালু করে পুনরায় চেষ্টা করুন।</p>
    <button class="btn" onclick="forceOpenSite()">পুনরায় চেষ্টা করুন</button>
  </div>

  <script>
    const targetUrl = ${safeUrlJson};
    const splash = document.getElementById('splash');
    const offline = document.getElementById('offline');

    function forceOpenSite() {
      offline.style.display = 'none';
      splash.style.display = 'flex';
      window.location.replace(targetUrl);
    }

    function checkOnlineAndRedirect() {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        showOffline();
        return;
      }
      window.location.replace(targetUrl);
    }

    function showOffline() {
      offline.style.display = 'flex';
      splash.style.display = 'none';
    }

    window.addEventListener('online', function () {
      forceOpenSite();
    });

    window.addEventListener('offline', function () {
      showOffline();
    });

    setTimeout(checkOnlineAndRedirect, 250);
  </script>
</body>
</html>`;
}

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&apos;';
      default: return m;
    }
  });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#039;';
      default: return m;
    }
  });
}

function escapeJs(text: string): string {
  return text.replace(/["'\\\n\r]/g, (c) => {
    switch (c) {
      case '"': return '\\"';
      case "'": return "\\'";
      case '\\': return '\\\\';
      case '\n': return '\\n';
      case '\r': return '\\r';
      default: return c;
    }
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
