import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  Heart,
  MessageSquare,
  Eye,
  Volume2,
  VolumeX,
  Search,
  ArrowLeft,
  Send,
  Film,
  Calendar,
  Download,
  Headphones,
  RotateCcw,
  RotateCw,
  Music,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Radio,
} from 'lucide-react';

interface VideoRecord {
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
  streamUrl?: string;
  audioUrl?: string;
  downloadVideoUrl?: string;
  downloadAudioUrl?: string;
}

interface VideoComment {
  id: string;
  videoId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhoto: string;
  comment: string;
  createdAt: string;
}

interface WatchVideosViewProps {
  currentUser: {
    uid: string;
    displayName: string;
    email: string;
    photoURL: string;
  } | null;
  onNotify: (msg: string) => void;
}

export const WatchVideosView: React.FC<WatchVideosViewProps> = ({ currentUser, onNotify }) => {
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<
    (VideoRecord & { hasLiked?: boolean; comments?: VideoComment[] }) | null
  >(null);
  const [mediaMode, setMediaMode] = useState<'video' | 'audio'>('video');
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [isLiking, setIsLiking] = useState(false);
  const [videoPlayError, setVideoPlayError] = useState(false);

  // Audio Player State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioVolume, setAudioVolume] = useState(1);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioSpeed, setAudioSpeed] = useState(1);
  const [isAudioLoading, setIsAudioLoading] = useState(false);

  // Download Loading States
  const [isDownloadingVideo, setIsDownloadingVideo] = useState(false);
  const [isDownloadingAudio, setIsDownloadingAudio] = useState(false);

  const fetchVideos = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/videos', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setVideos(data.data);
      }
    } catch {
      onNotify('❌ ভিডিও তালিকা লোড করতে সমস্যা হয়েছে।');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchVideos();
  }, []);

  const openVideoDetail = async (video: VideoRecord, initialMode: 'video' | 'audio' = 'video') => {
    setMediaMode(initialMode);
    setVideoPlayError(false);
    setIsPlayingAudio(false);
    try {
      const url = currentUser?.uid
        ? `/api/videos/${video.id}?userId=${encodeURIComponent(currentUser.uid)}`
        : `/api/videos/${video.id}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.data) {
        setSelectedVideo(data.data);
      } else {
        setSelectedVideo({ ...video, hasLiked: false, comments: [] });
      }
    } catch {
      setSelectedVideo({ ...video, hasLiked: false, comments: [] });
    }
  };

  // Synchronize audio player state when switching or seeking
  useEffect(() => {
    if (mediaMode === 'audio' && videoRef.current) {
      videoRef.current.pause();
    }
  }, [mediaMode]);

  const toggleAudioPlay = () => {
    if (!audioRef.current) return;
    if (isPlayingAudio) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      setIsAudioLoading(true);
      audioRef.current
        .play()
        .then(() => {
          setIsPlayingAudio(true);
          setIsAudioLoading(false);
        })
        .catch(() => {
          setIsPlayingAudio(false);
          setIsAudioLoading(false);
          onNotify('⚠️ অডিও প্লে করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
        });
    }
  };

  const handleAudioSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    setAudioCurrentTime(newTime);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  const handleSkipAudio = (seconds: number) => {
    if (!audioRef.current) return;
    const target = Math.max(0, Math.min(audioDuration, audioRef.current.currentTime + seconds));
    audioRef.current.currentTime = target;
    setAudioCurrentTime(target);
  };

  const handleAudioSpeedChange = (speed: number) => {
    setAudioSpeed(speed);
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  };

  const toggleAudioMute = () => {
    if (!audioRef.current) return;
    const nextMuted = !audioMuted;
    audioRef.current.muted = nextMuted;
    setAudioMuted(nextMuted);
  };

  const handleAudioVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setAudioVolume(val);
    if (audioRef.current) {
      audioRef.current.volume = val;
      audioRef.current.muted = val === 0;
      setAudioMuted(val === 0);
    }
  };

  // Download Trigger Helpers
  const triggerDownload = (url: string, fallbackName: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadVideo = async (video: VideoRecord) => {
    if (isDownloadingVideo) return;
    setIsDownloadingVideo(true);
    onNotify('📥 ভিডিও ডাউনলোড শুরু হচ্ছে...');
    try {
      const downloadUrl = `/api/videos/${video.id}/download-video`;
      triggerDownload(downloadUrl, `${video.title || 'video'}.mp4`);
      setTimeout(() => onNotify('✅ ভিডিও ডাউনলোড প্রসেস সম্পন্ন হয়েছে।'), 2000);
    } catch {
      onNotify('❌ ভিডিও ডাউনলোডে ত্রুটি ঘটেছে।');
    } finally {
      setTimeout(() => setIsDownloadingVideo(false), 2000);
    }
  };

  const handleDownloadAudio = async (video: VideoRecord) => {
    if (isDownloadingAudio) return;
    setIsDownloadingAudio(true);
    onNotify('🎧 অডিও (MP3) রূপান্তর ও ডাউনলোড শুরু হচ্ছে...');
    try {
      const downloadUrl = `/api/videos/${video.id}/download-audio`;
      triggerDownload(downloadUrl, `${video.title || 'audio'}.mp3`);
      setTimeout(() => onNotify('✅ অডিও (MP3) ডাউনলোড সফলভাবে শুরু হয়েছে!'), 2000);
    } catch {
      onNotify('❌ অডিও ডাউনলোডে ত্রুটি ঘটেছে।');
    } finally {
      setTimeout(() => setIsDownloadingAudio(false), 2500);
    }
  };

  const handleToggleLike = async () => {
    if (!currentUser) {
      onNotify('⚠️ লাইক দিতে হলে প্রথমে আপনার Gmail দিয়ে লগইন করতে হবে।');
      return;
    }
    if (!selectedVideo || isLiking) return;
    setIsLiking(true);
    try {
      const res = await fetch(`/api/videos/${selectedVideo.id}/like`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.uid }),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedVideo((prev) =>
          prev
            ? {
                ...prev,
                likes: data.totalLikes,
                hasLiked: data.liked,
              }
            : prev
        );
        onNotify(data.liked ? '❤️ ভিডিওটিতে লাইক দেওয়া হয়েছে!' : '🤍 লাইক তুলে নেওয়া হয়েছে।');
      } else {
        onNotify(`❌ ${data.message || 'লাইক দেওয়া যায়নি।'}`);
      }
    } catch (err: any) {
      onNotify(`❌ ত্রুটি: ${err?.message || 'আবার চেষ্টা করুন'}`);
    } finally {
      setIsLiking(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onNotify('⚠️ কমেন্ট করতে হলে প্রথমে আপনার Gmail দিয়ে লগইন করতে হবে।');
      return;
    }
    if (!selectedVideo || !newCommentText.trim() || isSubmittingComment) return;

    setIsSubmittingComment(true);
    try {
      const res = await fetch(`/api/videos/${selectedVideo.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.uid,
          userName: currentUser.displayName,
          userEmail: currentUser.email,
          userPhoto: currentUser.photoURL,
          comment: newCommentText.trim(),
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setSelectedVideo((prev) =>
          prev
            ? {
                ...prev,
                commentsCount: (prev.commentsCount || 0) + 1,
                comments: [data.data, ...(prev.comments || [])],
              }
            : prev
        );
        setNewCommentText('');
        onNotify('✅ কমেন্ট সফলভাবে পোস্ট হয়েছে!');
      } else {
        onNotify(`❌ ${data.message || 'কমেন্ট করা যায়নি।'}`);
      }
    } catch (err: any) {
      onNotify(`❌ ত্রুটি: ${err?.message || 'আবার চেষ্টা করুন'}`);
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const formatSeconds = (sec: number) => {
    if (isNaN(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const formatDateTimeBn = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('bn-BD', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return iso;
    }
  };

  const filteredVideos = videos.filter((v) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return v.title.toLowerCase().includes(q) || v.description.toLowerCase().includes(q);
  });

  // Detailed View (Video Player + Audio Player + Dual Downloads)
  if (selectedVideo) {
    const streamSourceUrl = `/api/videos/${selectedVideo.id}/stream`;
    const audioSourceUrl = `/api/videos/${selectedVideo.id}/audio`;

    return (
      <div className="max-w-5xl mx-auto space-y-6 pb-12">
        {/* Navigation & Mode Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (audioRef.current) audioRef.current.pause();
              setSelectedVideo(null);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-white transition-colors cursor-pointer shadow-md"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400" />
            <span>সকল ভিডিওর তালিকায় ফিরে যান</span>
          </button>

          {/* Player Mode Switch: Video vs Audio */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-900 border border-slate-700 shadow-inner">
            <button
              type="button"
              onClick={() => {
                setMediaMode('video');
                if (audioRef.current) audioRef.current.pause();
                setIsPlayingAudio(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mediaMode === 'video'
                  ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-md'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>🎥 ভিডিও দেখুন</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMediaMode('audio');
                if (videoRef.current) videoRef.current.pause();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mediaMode === 'audio'
                  ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-md'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>🎧 অডিও শুনুন</span>
            </button>
          </div>
        </div>

        {/* Media Container: Either Video Player or Dedicated Audio Player */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-2xl">
          {mediaMode === 'video' ? (
            /* VIDEO PLAYER */
            <div className="relative w-full bg-black aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                poster={selectedVideo.thumbnailUrl || undefined}
                controls
                playsInline
                preload="auto"
                onError={() => setVideoPlayError(true)}
                className="w-full h-full object-contain"
              >
                <source src={selectedVideo.videoUrl} type="video/mp4" />
                <source src={streamSourceUrl} type="video/mp4" />
                <source src={selectedVideo.videoUrl} />
                আপনার ব্রাউজার ভিডিও প্লে করতে সমর্থন করে না।
              </video>

              {videoPlayError && (
                <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center p-4 text-center space-y-3 z-10">
                  <AlertCircle className="w-8 h-8 text-amber-400" />
                  <p className="text-xs sm:text-sm text-slate-200 font-semibold">
                    ব্রাউজারে ভিডিও সরাসরি লোড হতে সমস্যা হলে নিচে থেকে ডাউনলোড করে অথবা অডিও মোডে উপভোগ করতে পারেন।
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMediaMode('audio')}
                      className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      🎧 অডিও শুনুন
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadVideo(selectedVideo)}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      📥 ভিডিও ডাউনলোড
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* AUDIO PLAYER (Exclusive Mode with Visualizer) */
            <div className="p-6 sm:p-8 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 flex flex-col items-center justify-center space-y-6">
              {/* Hidden native audio tag */}
              <audio
                ref={audioRef}
                src={audioSourceUrl}
                preload="auto"
                onTimeUpdate={() => {
                  if (audioRef.current) setAudioCurrentTime(audioRef.current.currentTime);
                }}
                onLoadedMetadata={() => {
                  if (audioRef.current) setAudioDuration(audioRef.current.duration);
                }}
                onEnded={() => setIsPlayingAudio(false)}
              />

              {/* Cover Art / Thumbnail Disc */}
              <div className="relative group">
                <div
                  className={`w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden shadow-2xl border-2 transition-all duration-500 ${
                    isPlayingAudio
                      ? 'border-cyan-400 shadow-[0_0_35px_rgba(34,211,238,0.25)] scale-105'
                      : 'border-slate-700 shadow-lg'
                  }`}
                >
                  {selectedVideo.thumbnailUrl ? (
                    <img
                      src={selectedVideo.thumbnailUrl}
                      alt={selectedVideo.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-slate-900 flex items-center justify-center text-cyan-400">
                      <Music className="w-16 h-16 opacity-60" />
                    </div>
                  )}
                </div>

                <div
                  onClick={toggleAudioPlay}
                  className="absolute inset-0 bg-black/40 hover:bg-black/20 rounded-2xl flex items-center justify-center cursor-pointer transition-colors"
                >
                  <div className="w-12 h-12 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center shadow-xl hover:scale-110 transition-transform">
                    {isPlayingAudio ? (
                      <Pause className="w-6 h-6 fill-slate-950" />
                    ) : (
                      <Play className="w-6 h-6 fill-slate-950 ml-0.5" />
                    )}
                  </div>
                </div>
              </div>

              {/* Audio Meta & Animated Wave */}
              <div className="text-center space-y-2 max-w-md w-full">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs font-bold">
                  <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                  <span>হাই-কোয়ালিটি MP3 অডিও প্লেয়ার</span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                  {selectedVideo.title}
                </h3>

                {/* Animated Sound Wave Bars */}
                <div className="flex items-center justify-center gap-1 py-2 h-8">
                  {[40, 70, 30, 90, 60, 100, 45, 80, 55, 95, 35, 75, 50, 85].map((h, i) => (
                    <span
                      key={i}
                      className={`w-1 rounded-full bg-gradient-to-t from-cyan-500 to-emerald-400 transition-all duration-300 ${
                        isPlayingAudio ? 'animate-pulse' : 'opacity-30'
                      }`}
                      style={{
                        height: isPlayingAudio ? `${h}%` : '20%',
                        animationDelay: `${i * 0.08}s`,
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* Seeker / Time Scrubber */}
              <div className="w-full max-w-lg space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={audioDuration || 100}
                  step={0.5}
                  value={audioCurrentTime}
                  onChange={handleAudioSeek}
                  className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>{formatSeconds(audioCurrentTime)}</span>
                  <span>{formatSeconds(audioDuration)}</span>
                </div>
              </div>

              {/* Player Controls Bar */}
              <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 pt-2">
                <button
                  type="button"
                  onClick={() => handleSkipAudio(-10)}
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer transition-colors"
                  title="১০ সেকেন্ড পিছিয়ে যান"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleAudioPlay}
                  disabled={isAudioLoading}
                  className="w-14 h-14 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 flex items-center justify-center shadow-xl cursor-pointer hover:scale-105 transition-all"
                >
                  {isPlayingAudio ? (
                    <Pause className="w-6 h-6 fill-slate-950" />
                  ) : (
                    <Play className="w-6 h-6 fill-slate-950 ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleSkipAudio(10)}
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer transition-colors"
                  title="১০ সেকেন্ড এগিয়ে যান"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                {/* Speed Toggle */}
                <div className="inline-flex items-center gap-1 bg-slate-800 px-2 py-1 rounded-xl text-xs font-mono font-bold text-slate-300">
                  {[1, 1.25, 1.5].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => handleAudioSpeedChange(spd)}
                      className={`px-1.5 py-0.5 rounded-md cursor-pointer ${
                        audioSpeed === spd ? 'bg-cyan-500 text-slate-950' : 'hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                {/* Volume Slider */}
                <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-1.5 rounded-xl">
                  <button
                    type="button"
                    onClick={toggleAudioMute}
                    className="text-slate-300 hover:text-white cursor-pointer"
                  >
                    {audioMuted || audioVolume === 0 ? (
                      <VolumeX className="w-4 h-4 text-rose-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-cyan-400" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioMuted ? 0 : audioVolume}
                    onChange={handleAudioVolumeChange}
                    className="w-16 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Video / Audio Details & Action Bar */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  {selectedVideo.title}
                </h2>
                <div className="flex items-center gap-4 mt-2 text-xs text-slate-400 font-mono">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{formatDateTimeBn(selectedVideo.createdAt)}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{selectedVideo.views || 1} বার দেখা হয়েছে</span>
                  </span>
                </div>
              </div>

              {/* Likes & Comments Count */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleToggleLike}
                  disabled={isLiking}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    selectedVideo.hasLiked
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 shadow-inner'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      selectedVideo.hasLiked ? 'fill-rose-400 text-rose-400' : 'text-slate-300'
                    }`}
                  />
                  <span>{selectedVideo.hasLiked ? 'Liked' : 'Like'}</span>
                  <span className="ml-1 px-2 py-0.5 rounded-md bg-slate-950 font-mono text-emerald-300">
                    {selectedVideo.likes || 0}
                  </span>
                </button>

                <div className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 font-mono">
                  <MessageSquare className="w-4 h-4 text-sky-400" />
                  <span>{selectedVideo.commentsCount || selectedVideo.comments?.length || 0} কমেন্ট</span>
                </div>
              </div>
            </div>

            {/* DUAL DOWNLOADS BAR: Video Download (MP4) & Audio Download (MP3) */}
            <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-inner">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-200">ডাউনলোড অপশন (Download Options):</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* 1. Download Video Button */}
                <button
                  type="button"
                  onClick={() => handleDownloadVideo(selectedVideo)}
                  disabled={isDownloadingVideo}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-xs shadow-lg cursor-pointer transition-all disabled:opacity-50"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>{isDownloadingVideo ? 'প্রস্তুত হচ্ছে...' : 'ভিডিও ডাউনলোড (MP4)'}</span>
                </button>

                {/* 2. Download Audio Button */}
                <button
                  type="button"
                  onClick={() => handleDownloadAudio(selectedVideo)}
                  disabled={isDownloadingAudio}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-extrabold text-xs shadow-lg cursor-pointer transition-all disabled:opacity-50"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>{isDownloadingAudio ? 'কনভার্ট হচ্ছে...' : 'অডিও ডাউনলোড (MP3)'}</span>
                </button>
              </div>
            </div>

            {/* Description */}
            {selectedVideo.description && (
              <div className="text-xs sm:text-sm text-slate-300 leading-relaxed bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
                <p className="font-semibold text-slate-200 mb-1">ভিডিও বিবরণী (Description):</p>
                <p className="whitespace-pre-wrap">{selectedVideo.description}</p>
              </div>
            )}
          </div>
        </div>

        {/* Comments Section */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 space-y-6 shadow-xl">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-sky-400" />
            <span>মন্তব্যসমূহ ({selectedVideo.comments?.length || 0})</span>
          </h3>

          {/* Comment Form */}
          <form onSubmit={handlePostComment} className="space-y-3">
            <textarea
              rows={3}
              value={newCommentText}
              onChange={(e) => setNewCommentText(e.target.value)}
              placeholder={currentUser ? 'আপনার মতামত এখানে লিখুন...' : 'কমেন্ট করতে প্রথমে লগইন করুন...'}
              disabled={!currentUser || isSubmittingComment}
              className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 outline-none resize-none"
            />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                {currentUser
                  ? `লগইন আছেন: ${currentUser.email}`
                  : '⚠️ কমেন্ট করতে ওপরের ডানদিক থেকে Google দিয়ে লগইন করুন।'}
              </span>
              <button
                type="submit"
                disabled={!currentUser || !newCommentText.trim() || isSubmittingComment}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs cursor-pointer shadow-lg transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmittingComment ? 'পোস্ট হচ্ছে...' : 'কমেন্ট করুন'}</span>
              </button>
            </div>
          </form>

          {/* Comments List */}
          <div className="space-y-3 pt-4 border-t border-slate-800">
            {!selectedVideo.comments || selectedVideo.comments.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                এখনো কোনো কমেন্ট নেই। প্রথম কমেন্টটি আপনি করুন!
              </div>
            ) : (
              selectedVideo.comments.map((c) => {
                const initial = (c.userName || c.userEmail || 'U').charAt(0).toUpperCase();
                return (
                  <div key={c.id} className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {c.userPhoto ? (
                          <img
                            src={c.userPhoto}
                            alt={c.userName}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover border border-slate-700"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-xs flex items-center justify-center">
                            {initial}
                          </div>
                        )}
                        <div>
                          <p className="text-xs font-bold text-white">{c.userName}</p>
                          <p className="text-[10px] font-mono text-slate-500">{formatDateTimeBn(c.createdAt)}</p>
                        </div>
                      </div>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed pl-9 whitespace-pre-wrap">
                      {c.comment}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  // Main Videos Gallery View
  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/40 border border-slate-800 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
            <Film className="w-3.5 h-3.5" />
            <span>Watch Video &amp; Audio Hub</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            ভিডিও দেখুন ও অডিও শুনুন (Watch &amp; Listen)
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
            এখানে ভিডিও দেখার পাশাপাশি সরাসরি অডিও ট্র্যাক শুনতে পারবেন এবং যেকোনো ভিডিও বা অডিও (MP3) ফাইল সম্পূর্ণ ফ্রিতে ডাউনলোড করতে পারবেন।
          </p>
        </div>

        {/* Search Bar */}
        <div className="w-full md:w-80 shrink-0">
          <div className="relative">
            <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ভিডিও খুঁজুন..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none shadow-inner"
            />
          </div>
        </div>
      </div>

      {/* Videos Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 py-12">
          {[1, 2, 3].map((n) => (
            <div key={n} className="rounded-2xl bg-slate-900/60 border border-slate-800 p-4 space-y-3 animate-pulse">
              <div className="w-full aspect-video rounded-xl bg-slate-800" />
              <div className="h-4 bg-slate-800 rounded w-3/4" />
              <div className="h-3 bg-slate-800 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="py-20 text-center rounded-2xl bg-slate-900/40 border border-slate-800 space-y-3">
          <Film className="w-12 h-12 text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-400">কোনো ভিডিও পাওয়া যায়নি।</p>
          <p className="text-xs text-slate-500">অ্যাডমিন প্যানেল থেকে নতুন ভিডিও আপলোড করলে এখানে দেখাবে।</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredVideos.map((video) => (
            <div
              key={video.id}
              className="group rounded-2xl bg-slate-900 border border-slate-800 hover:border-emerald-500/50 overflow-hidden shadow-xl hover:shadow-2xl transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                {/* Thumbnail / Video Preview Box */}
                <div
                  onClick={() => openVideoDetail(video, 'video')}
                  className="relative w-full aspect-video bg-slate-950 overflow-hidden cursor-pointer"
                >
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 text-emerald-400">
                      <Film className="w-10 h-10 opacity-60" />
                    </div>
                  )}

                  <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                    <div className="w-12 h-12 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                      <Play className="w-5 h-5 fill-slate-950 ml-0.5" />
                    </div>
                  </div>
                </div>

                {/* Info */}
                <div className="p-4 space-y-2">
                  <h3
                    onClick={() => openVideoDetail(video, 'video')}
                    className="text-sm sm:text-base font-bold text-white group-hover:text-emerald-300 transition-colors line-clamp-2 cursor-pointer"
                  >
                    {video.title}
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {video.description || 'কোনো বিবরণ নেই।'}
                  </p>

                  {/* Quick Action Buttons on Card */}
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => openVideoDetail(video, 'video')}
                      className="flex-1 py-1.5 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Play className="w-3 h-3 fill-emerald-300" />
                      <span>ভিডিও</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openVideoDetail(video, 'audio')}
                      className="flex-1 py-1.5 px-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Headphones className="w-3 h-3 text-cyan-400" />
                      <span>অডিও শুনুন</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Footer stats & Download Trigger */}
              <div className="px-4 py-3 bg-slate-950/60 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 text-rose-400 font-bold">
                    <Heart className="w-3.5 h-3.5 fill-rose-400" />
                    <span>{video.likes || 0}</span>
                  </span>
                  <span className="flex items-center gap-1 text-sky-400 font-bold">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{video.commentsCount || 0}</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadVideo(video);
                    }}
                    title="ভিডিও ডাউনলোড করুন (MP4)"
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-400 font-sans text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>MP4</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadAudio(video);
                    }}
                    title="অডিও ডাউনলোড করুন (MP3)"
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-400 font-sans text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Music className="w-3 h-3" />
                    <span>MP3</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
