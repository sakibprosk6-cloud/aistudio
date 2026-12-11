import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Video,
  Music,
  Image as ImageIcon,
  Package,
  Send,
  Download,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  FileText,
  Play,
  Layers,
  Link as LinkIcon,
  Bot,
} from 'lucide-react';
import type { BotStatusResponse } from '../types';

interface MediaBotItem {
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
  meta?: Record<string, any>;
}

interface MediaBotStats {
  totalItems: number;
  videoToAudioCount: number;
  audioToVideoCount: number;
  imageLinksCount: number;
  apkLinksCount: number;
  totalSizeBytes: number;
  totalSizeFormatted: string;
}

interface AiMediaBotPanelProps {
  botStatus?: BotStatusResponse | null;
  onRefreshStatus?: () => void;
  isAdmin?: boolean;
}

export const AiMediaBotPanel: React.FC<AiMediaBotPanelProps> = ({
  botStatus,
  onRefreshStatus,
  isAdmin = false,
}) => {
  const [activeTab, setActiveTab] = useState<'v2a' | 'a2v' | 'img' | 'apk' | 'history'>('v2a');
  const [history, setHistory] = useState<MediaBotItem[]>([]);
  const [stats, setStats] = useState<MediaBotStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Video to Audio state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoBitrate, setVideoBitrate] = useState<string>('192k');
  const [v2aResult, setV2aResult] = useState<MediaBotItem | null>(null);

  // Audio to Video state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [a2vResult, setA2vResult] = useState<MediaBotItem | null>(null);

  // Image to Link state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imgResult, setImgResult] = useState<{ item: MediaBotItem; directLink: string; htmlTag: string; markdownTag: string } | null>(null);

  // APK to Link state
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [apkResult, setApkResult] = useState<MediaBotItem | null>(null);

  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const apkInputRef = useRef<HTMLInputElement>(null);

  const bot6 = botStatus?.bot6;
  const isBot6Online = Boolean(bot6?.configured && (bot6?.isOnline || bot6?.isPolling));
  const bot6Username = bot6?.botInfo?.username ? bot6.botInfo.username.replace(/^@/, '') : '';

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch('/api/media-bot/history');
      const data = await res.json();
      if (data.success && data.data) {
        setHistory(data.data.items || []);
        setStats(data.data.stats || null);
      }
    } catch {
      // silently handle
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const handleVideoToAudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile) {
      setFeedback({ type: 'error', message: 'অনুগ্রহ করে একটি ভিডিও ফাইল নির্বাচন করুন।' });
      return;
    }

    setLoading(true);
    setFeedback(null);
    setV2aResult(null);

    const formData = new FormData();
    formData.append('videoFile', videoFile);
    formData.append('bitrate', videoBitrate);
    formData.append('userName', 'Web User');

    try {
      const res = await fetch('/api/media-bot/convert/video-to-audio', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (json.success && json.data) {
        setV2aResult(json.data);
        setFeedback({ type: 'success', message: json.message || 'ভিডিও থেকে সফলভাবে MP3 অডিও তৈরি হয়েছে!' });
        loadHistory();
      } else {
        setFeedback({ type: 'error', message: json.message || 'ভিডিও রূপান্তর ব্যর্থ হয়েছে।' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'সার্ভারে সংযোগ ব্যর্থ হয়েছে।' });
    } finally {
      setLoading(false);
    }
  };

  const handleAudioToVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setFeedback({ type: 'error', message: 'অনুগ্রহ করে একটি অডিও ফাইল নির্বাচন করুন।' });
      return;
    }

    setLoading(true);
    setFeedback(null);
    setA2vResult(null);

    const formData = new FormData();
    formData.append('audioFile', audioFile);
    if (coverFile) {
      formData.append('coverFile', coverFile);
    }
    formData.append('userName', 'Web User');

    try {
      const res = await fetch('/api/media-bot/convert/audio-to-video', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (json.success && json.data) {
        setA2vResult(json.data);
        setFeedback({ type: 'success', message: json.message || 'অডিও থেকে সফলভাবে MP4 ভিডিও তৈরি হয়েছে!' });
        loadHistory();
      } else {
        setFeedback({ type: 'error', message: json.message || 'অডিও রূপান্তর ব্যর্থ হয়েছে।' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'সার্ভারে সংযোগ ব্যর্থ হয়েছে।' });
    } finally {
      setLoading(false);
    }
  };

  const handleImageToLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageFile) {
      setFeedback({ type: 'error', message: 'অনুগ্রহ করে একটি ইমেজ ফাইল নির্বাচন করুন।' });
      return;
    }

    setLoading(true);
    setFeedback(null);
    setImgResult(null);

    const formData = new FormData();
    formData.append('imageFile', imageFile);
    formData.append('userName', 'Web User');

    try {
      const res = await fetch('/api/media-bot/upload/image-link', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (json.success && json.data) {
        setImgResult({
          item: json.data,
          directLink: json.directLink,
          htmlTag: json.htmlTag,
          markdownTag: json.markdownTag,
        });
        setFeedback({ type: 'success', message: json.message || 'ইমেজ ডিরেক্ট লিঙ্ক তৈরি সম্পন্ন হয়েছে!' });
        loadHistory();
      } else {
        setFeedback({ type: 'error', message: json.message || 'ইমেজ আপলোড ব্যর্থ হয়েছে।' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'সার্ভারে সংযোগ ব্যর্থ হয়েছে।' });
    } finally {
      setLoading(false);
    }
  };

  const handleApkToLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apkFile) {
      setFeedback({ type: 'error', message: 'অনুগ্রহ করে একটি APK ফাইল নির্বাচন করুন।' });
      return;
    }

    setLoading(true);
    setFeedback(null);
    setApkResult(null);

    const formData = new FormData();
    formData.append('apkFile', apkFile);
    formData.append('userName', 'Web User');

    try {
      const res = await fetch('/api/media-bot/upload/apk-link', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (json.success && json.data) {
        setApkResult(json.data);
        setFeedback({ type: 'success', message: json.message || 'APK ডিরেক্ট ডাউনলোড লিংক তৈরি সম্পন্ন হয়েছে!' });
        loadHistory();
      } else {
        setFeedback({ type: 'error', message: json.message || 'APK আপলোড ব্যর্থ হয়েছে।' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'সার্ভারে সংযোগ ব্যর্থ হয়েছে।' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (!confirm('আপনি কি নিশ্চিত যে এই ফাইলটি ডিলিট করতে চান?')) return;
    try {
      const res = await fetch(`/api/media-bot/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setHistory((prev) => prev.filter((i) => i.id !== id));
        loadHistory();
      }
    } catch {}
  };

  const getFullUrl = (path: string) => {
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    return `${window.location.origin}${path}`;
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner Card */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/30 p-6 md:p-8 shadow-2xl">
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Button Status: Active
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                <Bot className="w-3.5 h-3.5 text-indigo-400" />
                Bot Connection: Bot 6 (AI Media Bot)
              </span>
              {isBot6Online ? (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                  <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
                  @{bot6Username || 'Bot 6'} Live
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  Bot 6 অফলাইন (টোকেন দিন)
                </span>
              )}
            </div>

            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2">
              🤖 Telegram AI Bot
              <span className="text-indigo-400 text-lg md:text-xl font-normal">— All-in-One AI Media Converter</span>
            </h1>

            <p className="text-slate-300 text-sm md:text-base max-w-2xl leading-relaxed">
              ভিডিও থেকে অডিও (MP3) রূপান্তর, অডিও থেকে ভিডিও (MP4), ইমেজ পার্মানেন্ট লিঙ্ক এবং অ্যান্ড্রয়েড APK-এর হাই-স্পিড ডিরেক্ট ডাউনলোড লিংক তৈরির সম্পূর্ণ এআই সিস্টেম।
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {bot6Username ? (
              <a
                href={`https://t.me/${bot6Username}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white shadow-lg shadow-indigo-500/25 transition-all transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <span>🚀 Open AI Media Bot6</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            ) : (
              <button
                onClick={() => {
                  window.location.hash = 'admin';
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white shadow-lg shadow-indigo-500/25 transition-all"
              >
                <span>🚀 Open AI Media Bot6</span>
                <ExternalLink className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={loadHistory}
              disabled={historyLoading}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl font-medium text-xs text-slate-300 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 transition"
              title="রিফ্রেশ করুন"
            >
              <RefreshCw className={`w-4 h-4 ${historyLoading ? 'animate-spin' : ''}`} />
              রিফ্রেশ
            </button>
          </div>
        </div>

        {/* Quick Stats Grid */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 mt-6 pt-6 border-t border-slate-800/80">
            <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
              <span className="text-xs text-slate-400 block">মোট কনভার্ট</span>
              <span className="text-lg font-bold text-white">{stats.totalItems} টি</span>
            </div>
            <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
              <span className="text-xs text-indigo-400 block">Video ➔ Audio</span>
              <span className="text-lg font-bold text-indigo-300">{stats.videoToAudioCount} টি</span>
            </div>
            <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
              <span className="text-xs text-cyan-400 block">Audio ➔ Video</span>
              <span className="text-lg font-bold text-cyan-300">{stats.audioToVideoCount} টি</span>
            </div>
            <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
              <span className="text-xs text-emerald-400 block">Image Links</span>
              <span className="text-lg font-bold text-emerald-300">{stats.imageLinksCount} টি</span>
            </div>
            <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
              <span className="text-xs text-amber-400 block">APK Links</span>
              <span className="text-lg font-bold text-amber-300">{stats.apkLinksCount} টি</span>
            </div>
            <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
              <span className="text-xs text-purple-400 block">স্টোরেজ সাইজ</span>
              <span className="text-lg font-bold text-purple-300">{stats.totalSizeFormatted}</span>
            </div>
          </div>
        )}
      </div>

      {/* Alert feedback */}
      {feedback && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between gap-3 text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-950/80 border border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/80 border border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* 4 Feature Tabs Bar */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 p-1.5 bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg">
        <button
          onClick={() => setActiveTab('v2a')}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs md:text-sm font-bold transition-all ${
            activeTab === 'v2a'
              ? 'bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-lg shadow-indigo-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Video className="w-4 h-4 text-indigo-300" />
          <span>1. Video ➔ Audio</span>
        </button>

        <button
          onClick={() => setActiveTab('a2v')}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs md:text-sm font-bold transition-all ${
            activeTab === 'a2v'
              ? 'bg-gradient-to-r from-cyan-600 to-cyan-500 text-white shadow-lg shadow-cyan-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Music className="w-4 h-4 text-cyan-300" />
          <span>2. Audio ➔ Video</span>
        </button>

        <button
          onClick={() => setActiveTab('img')}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs md:text-sm font-bold transition-all ${
            activeTab === 'img'
              ? 'bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-lg shadow-emerald-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <ImageIcon className="w-4 h-4 text-emerald-300" />
          <span>3. Image to Link</span>
        </button>

        <button
          onClick={() => setActiveTab('apk')}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs md:text-sm font-bold transition-all ${
            activeTab === 'apk'
              ? 'bg-gradient-to-r from-amber-600 to-amber-500 text-white shadow-lg shadow-amber-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Package className="w-4 h-4 text-amber-300" />
          <span>4. APK to Link</span>
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={`col-span-2 md:col-span-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs md:text-sm font-bold transition-all ${
            activeTab === 'history'
              ? 'bg-gradient-to-r from-purple-600 to-purple-500 text-white shadow-lg shadow-purple-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Layers className="w-4 h-4 text-purple-300" />
          <span>আপলোড হিস্ট্রি ({history.length})</span>
        </button>
      </div>

      {/* TAB 1: Video to Audio */}
      {activeTab === 'v2a' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                <Video className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">🎬 Video to Audio (MP3) Converter</h2>
                <p className="text-xs text-slate-400">ভিডিও ফাইল থেকে ব্যাকগ্রাউন্ড মিউজিক বা কণ্ঠস্বর আলাদা করে উচ্চমানের MP3 তৈরি করুন।</p>
              </div>
            </div>

            <form onSubmit={handleVideoToAudio} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  ভিডিও ফাইল নির্বাচন করুন (MP4, MKV, WebM, MOV)
                </label>
                <div
                  onClick={() => videoInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-indigo-500/60 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-800/40 hover:bg-slate-800/70"
                >
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*,.mp4,.mkv,.webm,.mov,.avi"
                    onChange={(e) => {
                      if (e.target.files?.[0]) setVideoFile(e.target.files[0]);
                    }}
                    className="hidden"
                  />
                  {videoFile ? (
                    <div className="flex items-center justify-center gap-3">
                      <Video className="w-8 h-8 text-indigo-400" />
                      <div className="text-left">
                        <span className="font-semibold text-white text-sm block">{videoFile.name}</span>
                        <span className="text-xs text-slate-400">
                          {(videoFile.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Video className="w-10 h-10 text-slate-500 mx-auto" />
                      <p className="text-sm text-slate-300 font-medium">ক্লিক করে ভিডিও ফাইল আপলোড করুন</p>
                      <p className="text-xs text-slate-500">সর্বোচ্চ 150MB পর্যন্ত সাপোর্টেড</p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">অডিও বিটরেট (Bitrate)</label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { val: '128k', label: '128 kbps (স্ট্যান্ডার্ড)' },
                    { val: '192k', label: '192 kbps (উচ্চমান HQ)' },
                    { val: '320k', label: '320 kbps (আল্ট্রা হাই)' },
                  ].map((b) => (
                    <button
                      type="button"
                      key={b.val}
                      onClick={() => setVideoBitrate(b.val)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-medium border transition ${
                        videoBitrate === b.val
                          ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300 font-bold'
                          : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:bg-slate-700/60'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !videoFile}
                className="w-full py-3.5 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 transition"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>অডিও কনভার্ট হচ্ছে (FFmpeg)...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>🎬 অডিও (MP3) রূপান্তর শুরু করুন</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Result Card */}
          <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              কনভার্ট ফলাফল (Download Result)
            </h3>

            {v2aResult ? (
              <div className="space-y-4 bg-slate-800/60 border border-slate-700/60 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-indigo-500/20 text-indigo-300">
                    <Music className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-white truncate">{v2aResult.title}</h4>
                    <span className="text-xs text-slate-400 block">{v2aResult.fileSizeFormatted}</span>
                  </div>
                </div>

                {/* Audio Player */}
                <div className="bg-slate-900/80 rounded-lg p-2">
                  <audio controls className="w-full h-10" src={getFullUrl(v2aResult.fileUrl)} />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <a
                      href={getFullUrl(v2aResult.fileUrl)}
                      download={v2aResult.originalName ? v2aResult.originalName.replace(/\.[^.]+$/, '.mp3') : 'audio.mp3'}
                      className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                    >
                      <Download className="w-4 h-4" />
                      <span>সরাসরি MP3 ডাউনলোড</span>
                    </a>
                    <button
                      onClick={() => copyToClipboard(getFullUrl(v2aResult.fileUrl), v2aResult.id)}
                      className="p-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 transition"
                      title="ডাউনলোড লিঙ্ক কপি করুন"
                    >
                      {copiedId === v2aResult.id ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="bg-slate-900/90 rounded-lg p-2.5 border border-slate-700/50">
                    <span className="text-[11px] text-slate-400 block font-mono">Direct URL:</span>
                    <input
                      readOnly
                      value={getFullUrl(v2aResult.fileUrl)}
                      className="w-full bg-transparent text-xs text-indigo-300 font-mono focus:outline-none select-all"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center text-slate-500 border border-dashed border-slate-800 rounded-xl p-6">
                <Music className="w-12 h-12 mb-3 text-slate-600" />
                <p className="text-sm font-medium text-slate-400">কোনো ভিডিও এখনো কনভার্ট করা হয়নি</p>
                <p className="text-xs text-slate-500 mt-1">বাম পাশে ভিডিও আপলোড করে রূপান্তর বাটনে চাপুন।</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Audio to Video */}
      {activeTab === 'a2v' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                <Music className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">🎵 Audio to Video (MP4) Converter</h2>
                <p className="text-xs text-slate-400">অডিও ফাইলের সাথে আকর্ষণীয় পোস্টার যুক্ত করে পূর্ণাঙ্গ MP4 ভিডিও ফাইল তৈরি করুন।</p>
              </div>
            </div>

            <form onSubmit={handleAudioToVideo} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  অডিও ফাইল নির্বাচন করুন (MP3, WAV, M4A, OGG)
                </label>
                <div
                  onClick={() => audioInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-cyan-500/60 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-800/40 hover:bg-slate-800/70"
                >
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                    onChange={(e) => {
                      if (e.target.files?.[0]) setAudioFile(e.target.files[0]);
                    }}
                    className="hidden"
                  />
                  {audioFile ? (
                    <div className="flex items-center justify-center gap-3">
                      <Music className="w-8 h-8 text-cyan-400" />
                      <div className="text-left">
                        <span className="font-semibold text-white text-sm block">{audioFile.name}</span>
                        <span className="text-xs text-slate-400">
                          {(audioFile.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Music className="w-10 h-10 text-slate-500 mx-auto" />
                      <p className="text-sm text-slate-300 font-medium">ক্লিক করে অডিও গান/ফাইল নির্বাচন করুন</p>
                      <p className="text-xs text-slate-500">MP3, WAV, M4A সাপোর্টেড</p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  ভিডিও পোস্টার / কভার ছবি (ঐচ্ছিক)
                </label>
                <div
                  onClick={() => coverInputRef.current?.click()}
                  className="border border-slate-700 hover:border-slate-600 rounded-xl p-4 text-center cursor-pointer bg-slate-800/40 flex items-center justify-between gap-4"
                >
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setCoverFile(f);
                        const r = new FileReader();
                        r.onload = (ev) => setCoverPreview(ev.target?.result as string);
                        r.readAsDataURL(f);
                      }
                    }}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3">
                    {coverPreview ? (
                      <img src={coverPreview} alt="cover" className="w-12 h-12 object-cover rounded-lg border border-slate-700" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-slate-700/60 flex items-center justify-center text-slate-400">
                        <ImageIcon className="w-6 h-6" />
                      </div>
                    )}
                    <div className="text-left">
                      <span className="text-xs font-semibold text-slate-200 block">
                        {coverFile ? coverFile.name : 'পোস্টার ছবি দিন (না দিলে ডিফল্ট পোস্টার যুক্ত হবে)'}
                      </span>
                      <span className="text-[11px] text-slate-500">PNG, JPG, WebP</span>
                    </div>
                  </div>
                  <span className="text-xs text-cyan-400 hover:underline">ব্রাউজ করুন</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !audioFile}
                className="w-full py-3.5 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-cyan-600/30 flex items-center justify-center gap-2 transition"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>ভিডিও তৈরি হচ্ছে (H.264 MP4)...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>🎵 ভিডিও (MP4) রূপান্তর শুরু করুন</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Result Card */}
          <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ভিডিও ফলাফল (Download Result)
            </h3>

            {a2vResult ? (
              <div className="space-y-4 bg-slate-800/60 border border-slate-700/60 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-cyan-500/20 text-cyan-300">
                    <Video className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-white truncate">{a2vResult.title}</h4>
                    <span className="text-xs text-slate-400 block">{a2vResult.fileSizeFormatted}</span>
                  </div>
                </div>

                {/* Video Player */}
                <div className="bg-black rounded-lg overflow-hidden aspect-video border border-slate-800">
                  <video controls className="w-full h-full object-contain" src={getFullUrl(a2vResult.fileUrl)} />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <a
                      href={getFullUrl(a2vResult.fileUrl)}
                      download={a2vResult.originalName ? a2vResult.originalName.replace(/\.[^.]+$/, '.mp4') : 'video.mp4'}
                      className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                    >
                      <Download className="w-4 h-4" />
                      <span>সরাসরি MP4 ডাউনলোড</span>
                    </a>
                    <button
                      onClick={() => copyToClipboard(getFullUrl(a2vResult.fileUrl), a2vResult.id)}
                      className="p-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 transition"
                      title="ডাউনলোড লিঙ্ক কপি করুন"
                    >
                      {copiedId === a2vResult.id ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="bg-slate-900/90 rounded-lg p-2.5 border border-slate-700/50">
                    <span className="text-[11px] text-slate-400 block font-mono">Direct Video URL:</span>
                    <input
                      readOnly
                      value={getFullUrl(a2vResult.fileUrl)}
                      className="w-full bg-transparent text-xs text-cyan-300 font-mono focus:outline-none select-all"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center text-slate-500 border border-dashed border-slate-800 rounded-xl p-6">
                <Video className="w-12 h-12 mb-3 text-slate-600" />
                <p className="text-sm font-medium text-slate-400">কোনো ভিডিও এখনো তৈরি করা হয়নি</p>
                <p className="text-xs text-slate-500 mt-1">বাম পাশে অডিও ও ছবি দিয়ে রূপান্তর বাটনে চাপুন।</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Image to Direct Link */}
      {activeTab === 'img' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                <ImageIcon className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">🖼️ Image to Direct Link Generator</h2>
                <p className="text-xs text-slate-400">যেকোনো ছবি আপলোড করে চিরস্থায়ী হাই-স্পিড ডিরেক্ট URL ও কোড তৈরি করুন।</p>
              </div>
            </div>

            <form onSubmit={handleImageToLink} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  ছবি আপলোড করুন (PNG, JPG, WebP, GIF, SVG)
                </label>
                <div
                  onClick={() => imageInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-emerald-500/60 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-800/40 hover:bg-slate-800/70"
                >
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setImageFile(f);
                        const r = new FileReader();
                        r.onload = (ev) => setImagePreview(ev.target?.result as string);
                        r.readAsDataURL(f);
                      }
                    }}
                    className="hidden"
                  />
                  {imagePreview ? (
                    <div className="space-y-3">
                      <img
                        src={imagePreview}
                        alt="preview"
                        className="max-h-40 mx-auto rounded-lg border border-slate-700 shadow-md object-contain"
                      />
                      <span className="text-xs text-slate-400 block font-semibold">{imageFile?.name}</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <ImageIcon className="w-10 h-10 text-slate-500 mx-auto" />
                      <p className="text-sm text-slate-300 font-medium">ক্লিক করে ছবি আপলোড করুন</p>
                      <p className="text-xs text-slate-500">পার্মানেন্ট হাই-স্পিড ডিরেক্ট লিংক তৈরি হবে</p>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !imageFile}
                className="w-full py-3.5 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>লিঙ্ক তৈরি হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>🖼️ ডিরেক্ট লিংক তৈরি করুন</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Result Card */}
          <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              লিঙ্ক ফলাফল (Direct Image Link)
            </h3>

            {imgResult ? (
              <div className="space-y-4 bg-slate-800/60 border border-slate-700/60 rounded-xl p-4">
                <img
                  src={getFullUrl(imgResult.item.fileUrl)}
                  alt="result"
                  className="w-full max-h-44 object-contain rounded-lg border border-slate-700 bg-slate-900"
                />

                <div className="space-y-3">
                  {/* Direct Link */}
                  <div className="bg-slate-900/90 rounded-lg p-2.5 border border-slate-700/50">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] text-slate-400 font-semibold">1. Direct URL:</span>
                      <button
                        onClick={() => copyToClipboard(imgResult.directLink, 'img_url')}
                        className="text-xs text-emerald-400 hover:underline flex items-center gap-1"
                      >
                        {copiedId === 'img_url' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        কপি
                      </button>
                    </div>
                    <input
                      readOnly
                      value={imgResult.directLink}
                      className="w-full bg-transparent text-xs text-emerald-300 font-mono select-all"
                    />
                  </div>

                  {/* HTML Tag */}
                  <div className="bg-slate-900/90 rounded-lg p-2.5 border border-slate-700/50">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] text-slate-400 font-semibold">2. HTML &lt;img&gt; Embed:</span>
                      <button
                        onClick={() => copyToClipboard(imgResult.htmlTag, 'img_html')}
                        className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
                      >
                        {copiedId === 'img_html' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        কপি
                      </button>
                    </div>
                    <input
                      readOnly
                      value={imgResult.htmlTag}
                      className="w-full bg-transparent text-xs text-cyan-300 font-mono select-all"
                    />
                  </div>

                  {/* Markdown */}
                  <div className="bg-slate-900/90 rounded-lg p-2.5 border border-slate-700/50">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] text-slate-400 font-semibold">3. Markdown Tag:</span>
                      <button
                        onClick={() => copyToClipboard(imgResult.markdownTag, 'img_md')}
                        className="text-xs text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        {copiedId === 'img_md' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        কপি
                      </button>
                    </div>
                    <input
                      readOnly
                      value={imgResult.markdownTag}
                      className="w-full bg-transparent text-xs text-indigo-300 font-mono select-all"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center text-slate-500 border border-dashed border-slate-800 rounded-xl p-6">
                <ImageIcon className="w-12 h-12 mb-3 text-slate-600" />
                <p className="text-sm font-medium text-slate-400">কোনো ছবি এখনো আপলোড করা হয়নি</p>
                <p className="text-xs text-slate-500 mt-1">বাম পাশে ছবি সিলেক্ট করে জেনারেট বাটনে চাপুন।</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: APK to Direct Download Link */}
      {activeTab === 'apk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                <Package className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">📦 APK to Direct Download Link</h2>
                <p className="text-xs text-slate-400">অ্যান্ড্রয়েড APK আপলোড করে যেকোনো ইউজারের জন্য হাই-স্পিড ডিরেক্ট ডাউনলোড লিংক পান।</p>
              </div>
            </div>

            <form onSubmit={handleApkToLink} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  অ্যান্ড্রয়েড APK ফাইল নির্বাচন করুন (.apk)
                </label>
                <div
                  onClick={() => apkInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-amber-500/60 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-800/40 hover:bg-slate-800/70"
                >
                  <input
                    ref={apkInputRef}
                    type="file"
                    accept=".apk,application/vnd.android.package-archive"
                    onChange={(e) => {
                      if (e.target.files?.[0]) setApkFile(e.target.files[0]);
                    }}
                    className="hidden"
                  />
                  {apkFile ? (
                    <div className="flex items-center justify-center gap-3">
                      <Package className="w-8 h-8 text-amber-400" />
                      <div className="text-left">
                        <span className="font-semibold text-white text-sm block">{apkFile.name}</span>
                        <span className="text-xs text-slate-400">
                          {(apkFile.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Package className="w-10 h-10 text-slate-500 mx-auto" />
                      <p className="text-sm text-slate-300 font-medium">ক্লিক করে APK ফাইল নির্বাচন করুন</p>
                      <p className="text-xs text-slate-500">সুপারফাস্ট ক্লাউড লিঙ্ক তৈরি হবে</p>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !apkFile}
                className="w-full py-3.5 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-amber-600/30 flex items-center justify-center gap-2 transition"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>APK আপলোড ও লিংক তৈরি হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>📦 ডিরেক্ট ডাউনলোড লিংক জেনারেট করুন</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Result Card */}
          <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              APK ডাউনলোড ফলাফল (Download Result)
            </h3>

            {apkResult ? (
              <div className="space-y-4 bg-slate-800/60 border border-slate-700/60 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-amber-500/20 text-amber-300">
                    <Package className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-white truncate">{apkResult.title}</h4>
                    <span className="text-xs text-slate-400 block">{apkResult.fileSizeFormatted}</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="bg-slate-900/90 rounded-lg p-3 border border-slate-700/50">
                    <span className="text-[11px] text-slate-400 font-semibold block mb-1">
                      ⚡ হাই-স্পিড ডিরেক্ট ডাউনলোড লিংক:
                    </span>
                    <input
                      readOnly
                      value={getFullUrl(apkResult.fileUrl)}
                      className="w-full bg-transparent text-xs text-amber-300 font-mono select-all focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={getFullUrl(apkResult.fileUrl)}
                      download={apkResult.originalName || 'app.apk'}
                      className="flex-1 py-2.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                    >
                      <Download className="w-4 h-4" />
                      <span>সরাসরি APK ডাউনলোড</span>
                    </a>
                    <button
                      onClick={() => copyToClipboard(getFullUrl(apkResult.fileUrl), apkResult.id)}
                      className="p-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 transition"
                      title="লিঙ্ক কপি করুন"
                    >
                      {copiedId === apkResult.id ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <a
                      href={`https://t.me/share/url?url=${encodeURIComponent(getFullUrl(apkResult.fileUrl))}&text=${encodeURIComponent(`Download ${apkResult.title}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white transition"
                      title="Telegram-এ শেয়ার করুন"
                    >
                      <Send className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center text-slate-500 border border-dashed border-slate-800 rounded-xl p-6">
                <Package className="w-12 h-12 mb-3 text-slate-600" />
                <p className="text-sm font-medium text-slate-400">কোনো APK এখনো আপলোড করা হয়নি</p>
                <p className="text-xs text-slate-500 mt-1">বাম পাশে APK ফাইল দিয়ে লিংক জেনারেট করুন।</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: History & File Management */}
      {activeTab === 'history' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-purple-400" />
                আপলোড ও কনভার্ট হিস্ট্রি (File Management)
              </h2>
              <p className="text-xs text-slate-400">ওয়েবসাইট এবং টেলিগ্রাম বট থেকে প্রসেস করা সব মিডিয়া ফাইল ও ডাউনলোড লিঙ্ক।</p>
            </div>
            <button
              onClick={loadHistory}
              disabled={historyLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              রিফ্রেশ
            </button>
          </div>

          {history.length === 0 ? (
            <div className="py-12 text-center text-slate-500 border border-dashed border-slate-800 rounded-xl">
              <FileText className="w-10 h-10 mx-auto mb-2 text-slate-600" />
              <p className="text-sm text-slate-400">কোনো হিস্ট্রি পাওয়া যায়নি</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/80 text-slate-400 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-3">টাইপ</th>
                    <th className="py-3 px-3">নাম</th>
                    <th className="py-3 px-3">সাইজ</th>
                    <th className="py-3 px-3">উৎস</th>
                    <th className="py-3 px-3">তারিখ</th>
                    <th className="py-3 px-3 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {history.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3">
                        {item.type === 'video_to_audio' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                            Video ➔ Audio
                          </span>
                        )}
                        {item.type === 'audio_to_video' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                            Audio ➔ Video
                          </span>
                        )}
                        {item.type === 'image_link' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            Direct Image
                          </span>
                        )}
                        {item.type === 'apk_link' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            Direct APK
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-semibold text-white max-w-xs truncate">
                        {item.title}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-400">{item.fileSizeFormatted}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] ${
                            item.source === 'telegram'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'bg-slate-700/50 text-slate-300'
                          }`}
                        >
                          {item.source === 'telegram' ? '📱 Telegram' : '🌐 Web'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-400">
                        {new Date(item.createdAt).toLocaleDateString('bn-BD', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => copyToClipboard(getFullUrl(item.fileUrl), item.id)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                            title="লিংক কপি করুন"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <a
                            href={getFullUrl(item.fileUrl)}
                            download
                            className="p-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white transition"
                            title="ডাউনলোড করুন"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeleteItem(item.id)}
                              className="p-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-300 transition"
                              title="ডিলিট করুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
