import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface MediaBotItem {
  id: string;
  type: 'video_to_audio' | 'audio_to_video' | 'image_link' | 'apk_link';
  title: string;
  originalName: string;
  fileUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  fileSizeFormatted: string;
  createdAt: string;
  source: 'web' | 'telegram';
  userId?: string;
  userName?: string;
  durationSeconds?: number;
  meta?: Record<string, any>;
}

export interface MediaBotStats {
  totalItems: number;
  videoToAudioCount: number;
  audioToVideoCount: number;
  imageLinksCount: number;
  apkLinksCount: number;
  totalSizeBytes: number;
  totalSizeFormatted: string;
}

interface MediaBotVaultData {
  items: MediaBotItem[];
  updatedAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i] || 'MB'}`;
}

export class AiMediaBotService {
  private workspaceDir = path.resolve(process.cwd(), 'workspace');
  private vaultFile = path.join(this.workspaceDir, 'media_bot_vault.json');
  private baseUploadDir = path.resolve(process.cwd(), 'public', 'uploads', 'media_bot');
  private audioDir = path.join(this.baseUploadDir, 'audio');
  private videoDir = path.join(this.baseUploadDir, 'video');
  private imageDir = path.join(this.baseUploadDir, 'images');
  private apkDir = path.join(this.baseUploadDir, 'apks');
  private tempDir = path.resolve(process.cwd(), 'workspace', 'media_bot_temp');

  private items: MediaBotItem[] = [];

  constructor() {
    this.ensureDirs();
    this.loadVault();
  }

  private ensureDirs() {
    try {
      const dirs = [
        this.workspaceDir,
        this.baseUploadDir,
        this.audioDir,
        this.videoDir,
        this.imageDir,
        this.apkDir,
        this.tempDir,
      ];
      for (const d of dirs) {
        if (!fs.existsSync(d)) {
          fs.mkdirSync(d, { recursive: true, mode: 0o755 });
        }
      }
    } catch {}
  }

  private loadVault() {
    try {
      if (!fs.existsSync(this.vaultFile)) return;
      const raw = JSON.parse(fs.readFileSync(this.vaultFile, 'utf8')) as MediaBotVaultData;
      if (Array.isArray(raw?.items)) {
        this.items = raw.items;
      }
    } catch (err: any) {
      console.warn('⚠️ Media Bot Vault Load Warning:', err?.message || err);
    }
  }

  private saveVault() {
    try {
      this.ensureDirs();
      const payload: MediaBotVaultData = {
        items: this.items,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(this.vaultFile, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch (err: any) {
      console.warn('⚠️ Media Bot Vault Save Warning:', err?.message || err);
    }
  }

  public getHistory(limit = 100, typeFilter?: string): MediaBotItem[] {
    let list = [...this.items].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (typeFilter && typeFilter !== 'all') {
      list = list.filter((i) => i.type === typeFilter);
    }
    return list.slice(0, limit);
  }

  public getItemById(id: string): MediaBotItem | null {
    return this.items.find((i) => i.id === id) || null;
  }

  public deleteItem(id: string): boolean {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx === -1) return false;

    const item = this.items[idx];
    this.items.splice(idx, 1);

    // Delete file on disk if local
    try {
      if (item.fileUrl.startsWith('/uploads/')) {
        const clean = item.fileUrl.replace(/^\//, '');
        const diskPath = path.resolve(process.cwd(), 'public', clean);
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      }
    } catch {}

    this.saveVault();
    return true;
  }

  public getStats(): MediaBotStats {
    let videoToAudioCount = 0;
    let audioToVideoCount = 0;
    let imageLinksCount = 0;
    let apkLinksCount = 0;
    let totalSizeBytes = 0;

    for (const i of this.items) {
      totalSizeBytes += i.fileSizeBytes || 0;
      if (i.type === 'video_to_audio') videoToAudioCount++;
      else if (i.type === 'audio_to_video') audioToVideoCount++;
      else if (i.type === 'image_link') imageLinksCount++;
      else if (i.type === 'apk_link') apkLinksCount++;
    }

    return {
      totalItems: this.items.length,
      videoToAudioCount,
      audioToVideoCount,
      imageLinksCount,
      apkLinksCount,
      totalSizeBytes,
      totalSizeFormatted: formatBytes(totalSizeBytes),
    };
  }

  // Feature 1: Video to Audio (MP3) Converter
  public async convertVideoToAudio(opts: {
    inputPath?: string;
    inputBuffer?: Buffer;
    originalName: string;
    bitrate?: string; // 128k, 192k, 320k
    source?: 'web' | 'telegram';
    userId?: string;
    userName?: string;
  }): Promise<MediaBotItem> {
    this.ensureDirs();
    const id = 'v2a_' + crypto.randomBytes(8).toString('hex');
    const bitrate = opts.bitrate || '192k';
    let tempInput = opts.inputPath;
    let tempCleanNeeded = false;

    if (opts.inputBuffer && !tempInput) {
      tempInput = path.join(this.tempDir, `${id}_input_${Date.now()}.mp4`);
      fs.writeFileSync(tempInput, opts.inputBuffer);
      tempCleanNeeded = true;
    }

    if (!tempInput || !fs.existsSync(tempInput)) {
      throw new Error('ভিডিও ফাইল পাওয়া যায়নি।');
    }

    const outFileName = `audio_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.mp3`;
    const outDiskPath = path.join(this.audioDir, outFileName);

    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          tempInput,
          '-vn',
          '-acodec',
          'libmp3lame',
          '-b:a',
          bitrate,
          '-ar',
          '44100',
          outDiskPath,
        ],
        { timeout: 120000 }
      );

      if (!fs.existsSync(outDiskPath) || fs.statSync(outDiskPath).size < 100) {
        throw new Error('অডিও ফাইলে রূপান্তর ব্যর্থ হয়েছে।');
      }

      const stat = fs.statSync(outDiskPath);
      const cleanBaseName = path.parse(opts.originalName).name || 'video_audio';

      const item: MediaBotItem = {
        id,
        type: 'video_to_audio',
        title: `${cleanBaseName} (Audio MP3)`,
        originalName: opts.originalName,
        fileUrl: `/uploads/media_bot/audio/${outFileName}`,
        mimeType: 'audio/mpeg',
        fileSizeBytes: stat.size,
        fileSizeFormatted: formatBytes(stat.size),
        createdAt: new Date().toISOString(),
        source: opts.source || 'web',
        userId: opts.userId,
        userName: opts.userName,
        meta: { bitrate, outputFileName: outFileName },
      };

      this.items.unshift(item);
      this.saveVault();
      return item;
    } finally {
      if (tempCleanNeeded && tempInput && fs.existsSync(tempInput)) {
        try {
          fs.unlinkSync(tempInput);
        } catch {}
      }
    }
  }

  // Feature 2: Audio to Video (MP4) Converter with Visual Poster
  public async convertAudioToVideo(opts: {
    audioPath?: string;
    audioBuffer?: Buffer;
    coverImagePath?: string;
    coverImageBuffer?: Buffer;
    originalName: string;
    source?: 'web' | 'telegram';
    userId?: string;
    userName?: string;
  }): Promise<MediaBotItem> {
    this.ensureDirs();
    const id = 'a2v_' + crypto.randomBytes(8).toString('hex');
    let tempAudio = opts.audioPath;
    let tempCover = opts.coverImagePath;
    let cleanAudio = false;
    let cleanCover = false;

    if (opts.audioBuffer && !tempAudio) {
      tempAudio = path.join(this.tempDir, `${id}_audio_${Date.now()}.mp3`);
      fs.writeFileSync(tempAudio, opts.audioBuffer);
      cleanAudio = true;
    }

    if (opts.coverImageBuffer && !tempCover) {
      tempCover = path.join(this.tempDir, `${id}_cover_${Date.now()}.png`);
      fs.writeFileSync(tempCover, opts.coverImageBuffer);
      cleanCover = true;
    }

    if (!tempAudio || !fs.existsSync(tempAudio)) {
      throw new Error('অডিও ফাইল পাওয়া যায়নি।');
    }

    // If no cover provided, generate or use default cover image
    if (!tempCover || !fs.existsSync(tempCover)) {
      tempCover = path.resolve(process.cwd(), 'public', 'assets', 'default-app-icon.png');
      if (!fs.existsSync(tempCover)) {
        // Fallback to logo or generate dummy
        tempCover = path.resolve(process.cwd(), 'public', 'favicon.ico');
      }
    }

    const outFileName = `video_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.mp4`;
    const outDiskPath = path.join(this.videoDir, outFileName);

    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-loop',
          '1',
          '-i',
          tempCover,
          '-i',
          tempAudio,
          '-c:v',
          'libx264',
          '-tune',
          'stillimage',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-pix_fmt',
          'yuv420p',
          '-shortest',
          outDiskPath,
        ],
        { timeout: 180000 }
      );

      if (!fs.existsSync(outDiskPath) || fs.statSync(outDiskPath).size < 100) {
        throw new Error('ভিডিও ফাইলে রূপান্তর ব্যর্থ হয়েছে।');
      }

      const stat = fs.statSync(outDiskPath);
      const cleanBaseName = path.parse(opts.originalName).name || 'audio_video';

      const item: MediaBotItem = {
        id,
        type: 'audio_to_video',
        title: `${cleanBaseName} (Video MP4)`,
        originalName: opts.originalName,
        fileUrl: `/uploads/media_bot/video/${outFileName}`,
        mimeType: 'video/mp4',
        fileSizeBytes: stat.size,
        fileSizeFormatted: formatBytes(stat.size),
        createdAt: new Date().toISOString(),
        source: opts.source || 'web',
        userId: opts.userId,
        userName: opts.userName,
        meta: { outputFileName: outFileName },
      };

      this.items.unshift(item);
      this.saveVault();
      return item;
    } finally {
      if (cleanAudio && tempAudio && fs.existsSync(tempAudio)) {
        try {
          fs.unlinkSync(tempAudio);
        } catch {}
      }
      if (cleanCover && tempCover && fs.existsSync(tempCover)) {
        try {
          fs.unlinkSync(tempCover);
        } catch {}
      }
    }
  }

  // Feature 3: Image to Direct Link
  public storeImageDirectLink(opts: {
    buffer: Buffer;
    originalName: string;
    source?: 'web' | 'telegram';
    userId?: string;
    userName?: string;
  }): MediaBotItem {
    this.ensureDirs();
    const id = 'img_' + crypto.randomBytes(8).toString('hex');
    const ext = path.extname(opts.originalName || '.png') || '.png';
    const fileName = `img_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const diskPath = path.join(this.imageDir, fileName);

    fs.writeFileSync(diskPath, opts.buffer);
    const stat = fs.statSync(diskPath);

    const extLower = ext.toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
    };

    const item: MediaBotItem = {
      id,
      type: 'image_link',
      title: opts.originalName || 'Direct Image',
      originalName: opts.originalName,
      fileUrl: `/uploads/media_bot/images/${fileName}`,
      mimeType: mimeMap[extLower] || 'image/png',
      fileSizeBytes: stat.size,
      fileSizeFormatted: formatBytes(stat.size),
      createdAt: new Date().toISOString(),
      source: opts.source || 'web',
      userId: opts.userId,
      userName: opts.userName,
      meta: { fileName },
    };

    this.items.unshift(item);
    this.saveVault();
    return item;
  }

  // Feature 4: APK to Direct Download Link
  public storeApkDirectLink(opts: {
    buffer: Buffer;
    originalName: string;
    source?: 'web' | 'telegram';
    userId?: string;
    userName?: string;
  }): MediaBotItem {
    this.ensureDirs();
    const id = 'apk_' + crypto.randomBytes(8).toString('hex');
    const cleanName = (opts.originalName || 'app.apk')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.apk$/i, '');
    const fileName = `${cleanName}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.apk`;
    const diskPath = path.join(this.apkDir, fileName);

    fs.writeFileSync(diskPath, opts.buffer);
    const stat = fs.statSync(diskPath);

    const item: MediaBotItem = {
      id,
      type: 'apk_link',
      title: `${cleanName}.apk`,
      originalName: opts.originalName || `${cleanName}.apk`,
      fileUrl: `/uploads/media_bot/apks/${fileName}`,
      mimeType: 'application/vnd.android.package-archive',
      fileSizeBytes: stat.size,
      fileSizeFormatted: formatBytes(stat.size),
      createdAt: new Date().toISOString(),
      source: opts.source || 'web',
      userId: opts.userId,
      userName: opts.userName,
      meta: { fileName },
    };

    this.items.unshift(item);
    this.saveVault();
    return item;
  }
}

export const aiMediaBotService = new AiMediaBotService();
