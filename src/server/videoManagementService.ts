import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface VideoRecord {
  id: string;
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl: string;
  published: boolean;
  views: number;
  likes: number;
  commentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface VideoComment {
  id: string;
  videoId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhoto: string;
  comment: string;
  createdAt: string;
}

interface VideoVaultStorage {
  videos: VideoRecord[];
  likesMap: Record<string, string[]>; // videoId -> array of userIds who liked
  comments: VideoComment[];
  updatedAt: string;
}

export class VideoManagementService {
  private workspaceDir = path.resolve(process.cwd(), 'workspace');
  private vaultFile = path.join(this.workspaceDir, 'video_vault.json');
  private uploadDir = path.resolve(process.cwd(), 'public', 'uploads', 'videos');
  private audioCacheDir = path.resolve(process.cwd(), 'workspace', 'audio_cache');
  private videos: Map<string, VideoRecord> = new Map();
  private likesMap: Map<string, Set<string>> = new Map();
  private comments: VideoComment[] = [];

  constructor() {
    this.ensureDirs();
    this.loadFromVault();
  }

  private ensureDirs() {
    try {
      if (!fs.existsSync(this.workspaceDir)) {
        fs.mkdirSync(this.workspaceDir, { recursive: true, mode: 0o700 });
      }
      if (!fs.existsSync(this.uploadDir)) {
        fs.mkdirSync(this.uploadDir, { recursive: true, mode: 0o755 });
      }
      if (!fs.existsSync(this.audioCacheDir)) {
        fs.mkdirSync(this.audioCacheDir, { recursive: true, mode: 0o755 });
      }
    } catch {}
  }

  private loadFromVault() {
    try {
      if (!fs.existsSync(this.vaultFile)) return;
      const raw = JSON.parse(fs.readFileSync(this.vaultFile, 'utf8')) as VideoVaultStorage;
      if (Array.isArray(raw?.videos)) {
        this.videos.clear();
        for (const v of raw.videos) {
          this.videos.set(v.id, v);
        }
      }
      if (raw?.likesMap && typeof raw.likesMap === 'object') {
        this.likesMap.clear();
        for (const [vid, uids] of Object.entries(raw.likesMap)) {
          if (Array.isArray(uids)) {
            this.likesMap.set(vid, new Set(uids));
          }
        }
      }
      if (Array.isArray(raw?.comments)) {
        this.comments = raw.comments;
      }
    } catch (err: any) {
      console.warn('⚠️ Video vault load warning:', err?.message || err);
    }
  }

  private saveVault() {
    try {
      this.ensureDirs();
      const objLikes: Record<string, string[]> = {};
      for (const [vid, uids] of this.likesMap.entries()) {
        objLikes[vid] = Array.from(uids);
      }
      const payload: VideoVaultStorage = {
        videos: Array.from(this.videos.values()),
        likesMap: objLikes,
        comments: this.comments,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(this.vaultFile, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch (err: any) {
      console.warn('⚠️ Video vault save warning:', err?.message || err);
    }
  }

  public getAllVideos(includeUnpublished = false): VideoRecord[] {
    const list = Array.from(this.videos.values());
    const filtered = includeUnpublished ? list : list.filter((v) => v.published);
    return filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getVideoById(id: string): VideoRecord | null {
    return this.videos.get(id) || null;
  }

  public createVideo(data: {
    title: string;
    description: string;
    videoUrl: string;
    thumbnailUrl: string;
    published?: boolean;
    views?: number | string;
    likes?: number | string;
  }): VideoRecord {
    const id = 'vid_' + crypto.randomBytes(8).toString('hex');
    const now = new Date().toISOString();
    const isPub =
      typeof data.published === 'boolean'
        ? data.published
        : data.published !== false && data.published !== 'false' && data.published !== 0 && data.published !== '0';

    const initialViews = data.views !== undefined && !isNaN(Number(data.views)) ? Math.max(0, Math.floor(Number(data.views))) : 0;
    const initialLikes = data.likes !== undefined && !isNaN(Number(data.likes)) ? Math.max(0, Math.floor(Number(data.likes))) : 0;

    const video: VideoRecord = {
      id,
      title: String(data.title || 'Untitled Video').trim(),
      description: String(data.description || '').trim(),
      videoUrl: String(data.videoUrl || '').trim(),
      thumbnailUrl: String(data.thumbnailUrl || '').trim(),
      published: isPub,
      views: initialViews,
      likes: initialLikes,
      commentsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.videos.set(id, video);
    this.likesMap.set(id, new Set());
    this.saveVault();
    return video;
  }

  public updateVideo(
    id: string,
    data: Partial<{
      title: string;
      description: string;
      videoUrl: string;
      thumbnailUrl: string;
      published: boolean | string | number;
      views: number | string;
      likes: number | string;
    }>
  ): VideoRecord | null {
    const existing = this.videos.get(id);
    if (!existing) return null;

    let nextPub = existing.published;
    if (data.published !== undefined) {
      nextPub =
        typeof data.published === 'boolean'
          ? data.published
          : String(data.published).trim().toLowerCase() === 'true' ||
            String(data.published).trim() === '1' ||
            String(data.published).trim().toLowerCase() === 'public';
    }

    const updated: VideoRecord = {
      ...existing,
      ...(data.title !== undefined ? { title: String(data.title).trim() } : {}),
      ...(data.description !== undefined ? { description: String(data.description).trim() } : {}),
      ...(data.videoUrl !== undefined ? { videoUrl: String(data.videoUrl).trim() } : {}),
      ...(data.thumbnailUrl !== undefined ? { thumbnailUrl: String(data.thumbnailUrl).trim() } : {}),
      ...(data.views !== undefined && !isNaN(Number(data.views)) ? { views: Math.max(0, Math.floor(Number(data.views))) } : {}),
      ...(data.likes !== undefined && !isNaN(Number(data.likes)) ? { likes: Math.max(0, Math.floor(Number(data.likes))) } : {}),
      published: nextPub,
      updatedAt: new Date().toISOString(),
    };
    this.videos.set(id, updated);
    this.saveVault();
    return updated;
  }

  public updateMetrics(
    id: string,
    params: {
      views?: number;
      likes?: number;
      addViews?: number;
      addLikes?: number;
    }
  ): VideoRecord | null {
    const v = this.videos.get(id);
    if (!v) return null;

    if (params.views !== undefined && !isNaN(Number(params.views))) {
      v.views = Math.max(0, Math.floor(Number(params.views)));
    } else if (params.addViews !== undefined && !isNaN(Number(params.addViews))) {
      v.views = Math.max(0, (v.views || 0) + Math.floor(Number(params.addViews)));
    }

    if (params.likes !== undefined && !isNaN(Number(params.likes))) {
      v.likes = Math.max(0, Math.floor(Number(params.likes)));
    } else if (params.addLikes !== undefined && !isNaN(Number(params.addLikes))) {
      v.likes = Math.max(0, (v.likes || 0) + Math.floor(Number(params.addLikes)));
    }

    v.updatedAt = new Date().toISOString();
    this.saveVault();
    return v;
  }

  public resolveVideoDiskPath(video: VideoRecord): string | null {
    if (!video.videoUrl) return null;
    if (video.videoUrl.startsWith('/uploads/') || video.videoUrl.startsWith('uploads/')) {
      const clean = video.videoUrl.replace(/^\//, '');
      const p = path.resolve(process.cwd(), 'public', clean);
      if (fs.existsSync(p)) return p;
    }
    if (fs.existsSync(video.videoUrl)) {
      return video.videoUrl;
    }
    return null;
  }

  public async getOrCreateAudioMp3(videoId: string): Promise<string> {
    const video = this.getVideoById(videoId);
    if (!video) throw new Error('ভিডিও পাওয়া যায়নি।');

    const audioPath = path.join(this.audioCacheDir, `${videoId}.mp3`);
    if (fs.existsSync(audioPath) && fs.statSync(audioPath).size > 1000) {
      return audioPath;
    }

    const diskPath = this.resolveVideoDiskPath(video);
    const inputSource = diskPath || video.videoUrl;
    if (!inputSource) {
      throw new Error('ভিডিও সোর্স ফাইল পাওয়া যায়নি।');
    }

    const tmpAudio = path.join(this.audioCacheDir, `${videoId}_tmp_${Date.now()}.mp3`);
    try {
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', inputSource, '-vn', '-acodec', 'libmp3lame', '-b:a', '192k', tmpAudio],
        { timeout: 90000 }
      );
      if (fs.existsSync(tmpAudio) && fs.statSync(tmpAudio).size > 500) {
        fs.renameSync(tmpAudio, audioPath);
        return audioPath;
      }
      throw new Error('অডিও ফাইল রূপান্তর করা যায়নি।');
    } catch (err: any) {
      try {
        if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio);
      } catch {}
      throw new Error(`অডিও তৈরি করতে সমস্যা হয়েছে: ${err?.message || err}`);
    }
  }

  public deleteVideo(id: string): boolean {
    const video = this.videos.get(id);
    const existed = this.videos.delete(id);
    if (existed) {
      this.likesMap.delete(id);
      this.comments = this.comments.filter((c) => c.videoId !== id);

      // Clean up cached audio file
      const audioPath = path.join(this.audioCacheDir, `${id}.mp3`);
      try {
        if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
      } catch {}

      // Clean up uploaded files if local
      if (video) {
        const diskPath = this.resolveVideoDiskPath(video);
        if (diskPath && diskPath.includes('public/uploads/videos/')) {
          try {
            if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
          } catch {}
        }
        if (video.thumbnailUrl && video.thumbnailUrl.includes('/uploads/videos/')) {
          const thumbDisk = path.resolve(process.cwd(), 'public', video.thumbnailUrl.replace(/^\//, ''));
          try {
            if (fs.existsSync(thumbDisk)) fs.unlinkSync(thumbDisk);
          } catch {}
        }
      }

      this.saveVault();
    }
    return existed;
  }

  public incrementView(id: string): void {
    const v = this.videos.get(id);
    if (v) {
      v.views += 1;
      this.saveVault();
    }
  }

  public toggleLike(videoId: string, userId: string): { liked: boolean; totalLikes: number } {
    const v = this.videos.get(videoId);
    if (!v) throw new Error('ভিডিও পাওয়া যায়নি।');

    let uids = this.likesMap.get(videoId);
    if (!uids) {
      uids = new Set();
      this.likesMap.set(videoId, uids);
    }

    let liked = false;
    if (uids.has(userId)) {
      uids.delete(userId);
      liked = false;
      v.likes = Math.max(0, (v.likes || 1) - 1);
    } else {
      uids.add(userId);
      liked = true;
      v.likes = Math.max(1, (v.likes || 0) + 1);
    }

    this.saveVault();
    return { liked, totalLikes: v.likes };
  }

  public hasUserLiked(videoId: string, userId: string): boolean {
    const uids = this.likesMap.get(videoId);
    return uids ? uids.has(userId) : false;
  }

  public getComments(videoId: string): VideoComment[] {
    return this.comments
      .filter((c) => c.videoId === videoId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public addComment(data: {
    videoId: string;
    userId: string;
    userName: string;
    userEmail: string;
    userPhoto: string;
    comment: string;
  }): VideoComment {
    const v = this.videos.get(data.videoId);
    if (!v) throw new Error('ভিডিও পাওয়া যায়নি।');

    const commentId = 'com_' + crypto.randomBytes(8).toString('hex');
    const newComment: VideoComment = {
      id: commentId,
      videoId: data.videoId,
      userId: String(data.userId || '').trim(),
      userName: String(data.userName || 'User').trim(),
      userEmail: String(data.userEmail || '').trim(),
      userPhoto: String(data.userPhoto || '').trim(),
      comment: String(data.comment || '').trim(),
      createdAt: new Date().toISOString(),
    };

    this.comments.unshift(newComment);
    v.commentsCount = this.getComments(data.videoId).length;
    this.saveVault();
    return newComment;
  }

  public deleteComment(commentId: string): boolean {
    const idx = this.comments.findIndex((c) => c.id === commentId);
    if (idx === -1) return false;
    const videoId = this.comments[idx].videoId;
    this.comments.splice(idx, 1);

    const v = this.videos.get(videoId);
    if (v) {
      v.commentsCount = this.getComments(videoId).length;
    }
    this.saveVault();
    return true;
  }

  public getStats() {
    const videos = Array.from(this.videos.values());
    const totalVideos = videos.length;
    const publishedVideos = videos.filter((v) => v.published).length;
    const unpublishedVideos = totalVideos - publishedVideos;
    const totalViews = videos.reduce((sum, v) => sum + (v.views || 0), 0);
    const totalLikes = videos.reduce((sum, v) => sum + (v.likes || 0), 0);
    const totalComments = this.comments.length;

    return {
      totalVideos,
      publishedVideos,
      unpublishedVideos,
      totalViews,
      totalLikes,
      totalComments,
    };
  }
}

export const videoManagementService = new VideoManagementService();
