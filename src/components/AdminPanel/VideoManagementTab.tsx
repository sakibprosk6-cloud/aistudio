import React, { useState, useEffect } from 'react';
import {
  Film,
  Plus,
  Trash2,
  Edit,
  Eye,
  Heart,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Video,
  Image as ImageIcon,
  Save,
  X,
  Check,
  ToggleLeft,
  ToggleRight,
  Download,
  Headphones,
  Music,
  Globe,
  Lock,
  AlertTriangle,
  Sparkles,
  Sliders,
} from 'lucide-react';

interface AdminVideoItem {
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
}

interface AdminCommentItem {
  id: string;
  videoId: string;
  userName: string;
  userEmail: string;
  comment: string;
  createdAt: string;
}

interface VideoManagementTabProps {
  authToken: string;
}

export const VideoManagementTab: React.FC<VideoManagementTabProps> = ({ authToken }) => {
  const [videos, setVideos] = useState<AdminVideoItem[]>([]);
  const [stats, setStats] = useState({
    totalVideos: 0,
    publishedVideos: 0,
    unpublishedVideos: 0,
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal State for Create / Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [published, setPublished] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Comments Management Modal
  const [activeCommentsVideo, setActiveCommentsVideo] = useState<AdminVideoItem | null>(null);
  const [videoComments, setVideoComments] = useState<AdminCommentItem[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(false);

  // In-app delete confirmation states (replaces window.confirm which fails on mobile WebViews/iframes)
  const [deleteVideoTarget, setDeleteVideoTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteCommentTarget, setDeleteCommentTarget] = useState<{ id: string; userName: string; comment: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Custom Views & Likes Modal States (আমার মতো ভিডিও লাইক ও ভিউ সেট)
  const [metricsModalVideo, setMetricsModalVideo] = useState<AdminVideoItem | null>(null);
  const [customViewsInput, setCustomViewsInput] = useState<number | string>(0);
  const [customLikesInput, setCustomLikesInput] = useState<number | string>(0);
  const [isSavingMetrics, setIsSavingMetrics] = useState(false);
  const [quickUpdatingId, setQuickUpdatingId] = useState<string | null>(null);

  // Views & Likes inputs for Create/Edit Modal
  const [viewsInput, setViewsInput] = useState<number>(0);
  const [likesInput, setLikesInput] = useState<number>(0);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/videos', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success && data.data) {
        setVideos(data.data.videos || []);
        if (data.data.stats) setStats(data.data.stats);
      }
    } catch {
      showToast('error', 'ভিডিও ম্যানেজমেন্ট ডাটা লোড ব্যর্থ হয়েছে।');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [authToken]);

  const handleOpenCreateModal = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setVideoUrl('');
    setThumbnailUrl('');
    setVideoFile(null);
    setThumbnailFile(null);
    setPublished(true);
    setViewsInput(0);
    setLikesInput(0);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (v: AdminVideoItem) => {
    setEditingId(v.id);
    setTitle(v.title);
    setDescription(v.description);
    setVideoUrl(v.videoUrl);
    setThumbnailUrl(v.thumbnailUrl);
    setVideoFile(null);
    setThumbnailFile(null);
    setPublished(v.published);
    setViewsInput(v.views || 0);
    setLikesInput(v.likes || 0);
    setIsModalOpen(true);
  };

  const handleOpenMetricsModal = (v: AdminVideoItem) => {
    setMetricsModalVideo(v);
    setCustomViewsInput(v.views || 0);
    setCustomLikesInput(v.likes || 0);
  };

  const handleQuickAddMetrics = async (
    video: AdminVideoItem,
    delta: { addViews?: number; addLikes?: number }
  ) => {
    setQuickUpdatingId(video.id);
    // Optimistic UI update
    setVideos((prev) =>
      prev.map((item) =>
        item.id === video.id
          ? {
              ...item,
              views: delta.addViews !== undefined ? Math.max(0, (item.views || 0) + delta.addViews) : item.views,
              likes: delta.addLikes !== undefined ? Math.max(0, (item.likes || 0) + delta.addLikes) : item.likes,
            }
          : item
      )
    );

    try {
      const res = await fetch(`/api/admin/videos/${video.id}/metrics`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(delta),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const msg = delta.addViews
          ? `+${delta.addViews} ভিউ যোগ করা হয়েছে!`
          : `+${delta.addLikes} লাইক যোগ করা হয়েছে!`;
        showToast('success', msg);
        await loadData();
      } else {
        throw new Error(data.message || 'মেট্রিক্স আপডেট করা যায়নি।');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'মেট্রিক্স পরিবর্তন ব্যর্থ।');
      await loadData();
    } finally {
      setQuickUpdatingId(null);
    }
  };

  const handleSaveCustomMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metricsModalVideo) return;

    const targetId = metricsModalVideo.id;
    const numViews = Math.max(0, parseInt(String(customViewsInput || 0), 10));
    const numLikes = Math.max(0, parseInt(String(customLikesInput || 0), 10));

    setIsSavingMetrics(true);
    // Optimistic update
    setVideos((prev) =>
      prev.map((item) =>
        item.id === targetId ? { ...item, views: numViews, likes: numLikes } : item
      )
    );

    try {
      const res = await fetch(`/api/admin/videos/${targetId}/metrics`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          views: numViews,
          likes: numLikes,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', `"${metricsModalVideo.title}" ভিডিওতে ${numViews} ভিউ এবং ${numLikes} লাইক সফলভাবে সেট করা হয়েছে!`);
        setMetricsModalVideo(null);
        await loadData();
      } else {
        throw new Error(data.message || 'সেট করা যায়নি।');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'ভিউ ও লাইক সেট করতে সমস্যা হয়েছে।');
      await loadData();
    } finally {
      setIsSavingMetrics(false);
    }
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || (!videoUrl.trim() && !videoFile && !editingId)) {
      showToast('error', 'ভিডিওর শিরোনাম এবং ভিডিও ফাইল অথবা ভিডিও লিংক আবশ্যক!');
      return;
    }

    setIsSaving(true);
    try {
      const endpoint = editingId ? `/api/admin/videos/${editingId}` : '/api/admin/videos';
      const method = editingId ? 'PUT' : 'POST';

      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      if (videoUrl.trim()) formData.append('videoUrl', videoUrl.trim());
      if (thumbnailUrl.trim()) formData.append('thumbnailUrl', thumbnailUrl.trim());
      formData.append('published', String(published));
      formData.append('views', String(viewsInput));
      formData.append('likes', String(likesInput));
      if (videoFile) formData.append('videoFile', videoFile);
      if (thumbnailFile) formData.append('thumbnailFile', thumbnailFile);

      const res = await fetch(endpoint, {
        method,
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        body: formData,
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', data.message || 'ভিডিও সফলভাবে সংরক্ষিত হয়েছে!');
        setIsModalOpen(false);
        loadData();
      } else {
        throw new Error(data.message || 'সংরক্ষণ করা যায়নি।');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'ভিডিও সেভ করতে ত্রুটি ঘটেছে।');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExecuteDeleteVideo = async () => {
    if (!deleteVideoTarget) return;
    const targetId = deleteVideoTarget.id;
    setIsDeleting(true);

    // Optimistically update list for immediate snappy UI feedback
    const prevVideos = [...videos];
    setVideos((prev) => prev.filter((v) => v.id !== targetId));

    try {
      // First attempt standard DELETE method
      let res = await fetch(`/api/admin/videos/${targetId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });

      // If DELETE is disallowed by proxy/browser environment, fallback to POST /delete
      if (!res.ok) {
        res = await fetch(`/api/admin/videos/${targetId}/delete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
        });
      }

      const data = await res.json();
      if (data.success) {
        showToast('success', data.message || 'ভিডিও সফলভাবে ডিলিট করা হয়েছে।');
        setDeleteVideoTarget(null);
        await loadData();
      } else {
        throw new Error(data.message || 'ভিডিও ডিলিট করা যায়নি।');
      }
    } catch (err: any) {
      // Revert optimistic update on failure
      setVideos(prevVideos);
      showToast('error', err?.message || 'ডিলিট করতে সমস্যা হয়েছে।');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleTogglePublish = async (v: AdminVideoItem, forcePublic?: boolean) => {
    const nextPub = forcePublic !== undefined ? forcePublic : !v.published;
    setVideos((prev) =>
      prev.map((item) => (item.id === v.id ? { ...item, published: nextPub } : item))
    );
    try {
      const res = await fetch(`/api/admin/videos/${v.id}/toggle-publish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ published: nextPub }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          'success',
          data.message || (nextPub ? 'ভিডিওটি সফলভাবে পাবলিক করা হয়েছে!' : 'ভিডিওটি আনপাবলিক করা হয়েছে।')
        );
        loadData();
      } else {
        throw new Error(data.message || 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
      loadData();
    }
  };

  const handleOpenComments = async (v: AdminVideoItem) => {
    setActiveCommentsVideo(v);
    setIsLoadingComments(true);
    try {
      const res = await fetch(`/api/videos/${v.id}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.data?.comments) {
        setVideoComments(data.data.comments);
      } else {
        setVideoComments([]);
      }
    } catch {
      setVideoComments([]);
    } finally {
      setIsLoadingComments(false);
    }
  };

  const handleExecuteDeleteComment = async () => {
    if (!deleteCommentTarget) return;
    const commentId = deleteCommentTarget.id;
    setIsDeleting(true);

    const prevComments = [...videoComments];
    setVideoComments((prev) => prev.filter((c) => c.id !== commentId));

    try {
      let res = await fetch(`/api/admin/video-comments/${commentId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });

      if (!res.ok) {
        res = await fetch(`/api/admin/video-comments/${commentId}/delete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
        });
      }

      const data = await res.json();
      if (data.success) {
        showToast('success', data.message || 'কমেন্ট সফলভাবে ডিলিট করা হয়েছে।');
        setDeleteCommentTarget(null);
        await loadData();
      } else {
        throw new Error(data.message || 'কমেন্ট ডিলিট করা যায়নি।');
      }
    } catch (err: any) {
      setVideoComments(prevComments);
      showToast('error', err?.message || 'কমেন্ট ডিলিট করা যায়নি।');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 border ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header & Upload Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <Film className="w-5 h-5 text-emerald-400" />
            <span>Video Management &amp; Analytics</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            ভিডিও আপলোড, পাবলিশ/আনপাবলিশ, লাইক-ভিউ পরিসংখ্যান এবং ইউজার কমেন্ট মডারেশন।
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>রিফ্রেশ</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 shadow-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন ভিডিও আপলোড করুন</span>
          </button>
        </div>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] text-slate-400">Total Videos</span>
          <p className="text-2xl font-extrabold text-white font-mono">{stats.totalVideos}</p>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] text-emerald-400 font-semibold">Published</span>
          <p className="text-2xl font-extrabold text-emerald-300 font-mono">{stats.publishedVideos}</p>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] text-amber-400 font-semibold">Unpublished</span>
          <p className="text-2xl font-extrabold text-amber-300 font-mono">{stats.unpublishedVideos}</p>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] text-cyan-400 font-semibold">Total Views</span>
          <p className="text-2xl font-extrabold text-cyan-300 font-mono">{stats.totalViews}</p>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] text-rose-400 font-semibold">Total Likes</span>
          <p className="text-2xl font-extrabold text-rose-300 font-mono">{stats.totalLikes}</p>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] text-sky-400 font-semibold">Total Comments</span>
          <p className="text-2xl font-extrabold text-sky-300 font-mono">{stats.totalComments}</p>
        </div>
      </div>



      {/* Mobile Card List for Smartphones / Android Screen */}
      <div className="block lg:hidden space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-slate-300">ভিডিও তালিকা (মোবাইল ভিউ)</span>
          <span className="text-[11px] text-slate-400">মোট: {videos.length}টি ভিডিও</span>
        </div>
        {isLoading && videos.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 rounded-2xl bg-slate-900 border border-slate-800">
            ভিডিও তালিকা লোড হচ্ছে...
          </div>
        ) : videos.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 rounded-2xl bg-slate-900 border border-slate-800">
            এখনো কোনো ভিডিও আপলোড করা হয়নি।
          </div>
        ) : (
          videos.map((v) => (
            <div key={`m_${v.id}`} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 shadow-lg">
              {/* Video Title & Cover */}
              <div className="flex items-start gap-3">
                <div className="w-20 h-14 rounded-xl bg-slate-950 overflow-hidden shrink-0 border border-slate-800">
                  {v.thumbnailUrl ? (
                    <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-600">
                      <Film className="w-6 h-6" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h4 className="text-sm font-bold text-white truncate">{v.title}</h4>
                  <p className="text-[11px] text-slate-400 line-clamp-1">{v.description || 'কোনো বিবরণী নেই'}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleTogglePublish(v)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                        v.published
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {v.published ? <Globe className="w-3 h-3 text-emerald-400" /> : <Lock className="w-3 h-3 text-amber-400" />}
                      <span>{v.published ? '🌐 পাবলিক' : '🔒 আনপাবলিক'}</span>
                    </button>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {new Date(v.createdAt).toLocaleDateString('bn-BD')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Views & Likes Controls in Mobile Card */}
              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                {/* Views */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-cyan-300 flex items-center gap-1">
                      <Eye className="w-3 h-3 text-cyan-400" />
                      <span>ভিউ: {v.views || 0}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleQuickAddMetrics(v, { addViews: 10 })}
                      disabled={quickUpdatingId === v.id}
                      title="+১০ ভিউ যোগ করুন"
                      className="flex-1 py-1 px-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 text-[11px] font-bold border border-cyan-500/30 cursor-pointer active:scale-95 transition-all text-center"
                    >
                      +১০
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAddMetrics(v, { addViews: 50 })}
                      disabled={quickUpdatingId === v.id}
                      title="+৫০ ভিউ যোগ করুন"
                      className="flex-1 py-1 px-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 text-[11px] font-bold border border-cyan-500/30 cursor-pointer active:scale-95 transition-all text-center"
                    >
                      +৫০
                    </button>
                  </div>
                </div>

                {/* Likes */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-rose-300 flex items-center gap-1">
                      <Heart className="w-3 h-3 text-rose-400 fill-rose-500/30" />
                      <span>লাইক: {v.likes || 0}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleQuickAddMetrics(v, { addLikes: 5 })}
                      disabled={quickUpdatingId === v.id}
                      title="+৫ লাইক যোগ করুন"
                      className="flex-1 py-1 px-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[11px] font-bold border border-rose-500/30 cursor-pointer active:scale-95 transition-all text-center"
                    >
                      +৫
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAddMetrics(v, { addLikes: 20 })}
                      disabled={quickUpdatingId === v.id}
                      title="+২০ লাইক যোগ করুন"
                      className="flex-1 py-1 px-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[11px] font-bold border border-rose-500/30 cursor-pointer active:scale-95 transition-all text-center"
                    >
                      +২০
                    </button>
                  </div>
                </div>
              </div>

              {/* Main Custom Views/Likes Button for Mobile */}
              <button
                type="button"
                onClick={() => handleOpenMetricsModal(v)}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-500/20 via-cyan-500/20 to-rose-500/20 hover:from-indigo-500/30 hover:to-rose-500/30 border border-indigo-500/40 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-98 transition-all"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>আমার মতো ভিউ ও লাইক সেট করুন (Custom)</span>
              </button>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => handleOpenComments(v)}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 text-sky-300 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>কমেন্ট ({v.commentsCount || 0})</span>
                </button>
                <a
                  href={`/api/videos/${v.id}/download-video`}
                  download
                  className="px-2 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>MP4</span>
                </a>
                <a
                  href={`/api/videos/${v.id}/download-audio`}
                  download
                  className="px-2 py-1.5 rounded-lg bg-cyan-500/15 text-cyan-300 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Music className="w-3 h-3" />
                  <span>MP3</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleOpenEditModal(v)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-bold text-xs inline-flex items-center gap-1 cursor-pointer ml-auto"
                >
                  <Edit className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteVideoTarget({ id: v.id, title: v.title })}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Videos Table (Desktop / Large Screen View) */}
      <div className="hidden lg:block rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-semibold">
              <tr>
                <th className="py-3 px-4">Thumbnail &amp; Title</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Views (ভিউ)</th>
                <th className="py-3 px-4">Likes (লাইক)</th>
                <th className="py-3 px-4">Comments</th>
                <th className="py-3 px-4">Created Date</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-300">
              {isLoading && videos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    ভিডিও তালিকা লোড হচ্ছে...
                  </td>
                </tr>
              ) : videos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    এখনো কোনো ভিডিও আপলোড করা হয়নি।
                  </td>
                </tr>
              ) : (
                videos.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-0 max-w-xs">
                        <div className="w-16 h-10 rounded-lg bg-slate-950 overflow-hidden shrink-0 border border-slate-800">
                          {v.thumbnailUrl ? (
                            <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-600">
                              <Film className="w-4 h-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{v.title}</p>
                          <p className="text-[10px] text-slate-400 truncate">{v.videoUrl}</p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(v)}
                        title={v.published ? 'ক্লিক করে আনপাবলিক (Private) করুন' : 'ক্লিক করে পাবলিক (Public) করুন'}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                          v.published
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-emerald-500/20 hover:text-emerald-300'
                        }`}
                      >
                        {v.published ? (
                          <>
                            <Globe className="w-3.5 h-3.5 text-emerald-400" />
                            <span>🌐 পাবলিক (Public)</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 text-amber-400" />
                            <span>🔒 আনপাবলিক (পাবলিক করুন)</span>
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1 min-w-[110px]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-cyan-300 text-xs flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5 text-cyan-400" />
                            {v.views || 0}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenMetricsModal(v)}
                            title="ভিউ ও লাইক কাস্টমাইজ করুন"
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Sliders className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleQuickAddMetrics(v, { addViews: 10 })}
                            disabled={quickUpdatingId === v.id}
                            title="+১০ ভিউ যোগ করুন"
                            className="px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-bold border border-cyan-500/30 cursor-pointer active:scale-95 transition-all"
                          >
                            +১০
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAddMetrics(v, { addViews: 50 })}
                            disabled={quickUpdatingId === v.id}
                            title="+৫০ ভিউ যোগ করুন"
                            className="px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-bold border border-cyan-500/30 cursor-pointer active:scale-95 transition-all"
                          >
                            +৫০
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1 min-w-[110px]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-rose-300 text-xs flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-500/30" />
                            {v.likes || 0}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenMetricsModal(v)}
                            title="ভিউ ও লাইক কাস্টমাইজ করুন"
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Sliders className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleQuickAddMetrics(v, { addLikes: 5 })}
                            disabled={quickUpdatingId === v.id}
                            title="+৫ লাইক যোগ করুন"
                            className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold border border-rose-500/30 cursor-pointer active:scale-95 transition-all"
                          >
                            +৫
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAddMetrics(v, { addLikes: 20 })}
                            disabled={quickUpdatingId === v.id}
                            title="+২০ লাইক যোগ করুন"
                            className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold border border-rose-500/30 cursor-pointer active:scale-95 transition-all"
                          >
                            +২০
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleOpenComments(v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-200 font-bold cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{v.commentsCount || 0}</span>
                      </button>
                    </td>

                    <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                      {new Date(v.createdAt).toLocaleDateString('bn-BD')}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenMetricsModal(v)}
                          className="px-2 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-300 font-bold inline-flex items-center gap-1 text-[11px] cursor-pointer shadow-sm active:scale-95"
                          title="ইচ্ছামতো ভিউ ও লাইক সংখ্যা সেট করুন"
                        >
                          <Sparkles className="w-3 h-3 text-amber-400" />
                          <span>ভিউ/লাইক</span>
                        </button>
                        {v.published ? (
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(v, false)}
                            className="px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-bold inline-flex items-center gap-1 text-[11px] cursor-pointer"
                            title="ভিডিওটি আনপাবলিক করুন (Private)"
                          >
                            <Lock className="w-3 h-3" />
                            <span>আনপাবলিক</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(v, true)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold inline-flex items-center gap-1 text-[11px] cursor-pointer shadow-md"
                            title="ভিডিওটি সবার জন্য পাবলিক করুন"
                          >
                            <Globe className="w-3 h-3" />
                            <span>পাবলিক করুন</span>
                          </button>
                        )}
                        <a
                          href={`/api/videos/${v.id}/download-video`}
                          download
                          title="ভিডিও ডাউনলোড (MP4)"
                          className="px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold inline-flex items-center gap-1 text-[11px] cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>MP4</span>
                        </a>
                        <a
                          href={`/api/videos/${v.id}/download-audio`}
                          download
                          title="অডিও ডাউনলোড (MP3)"
                          className="px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 font-bold inline-flex items-center gap-1 text-[11px] cursor-pointer"
                        >
                          <Music className="w-3 h-3" />
                          <span>MP3</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(v)}
                          className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold inline-flex items-center gap-1 text-[11px] cursor-pointer"
                          title="এডিট করুন"
                        >
                          <Edit className="w-3 h-3 text-emerald-400" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteVideoTarget({ id: v.id, title: v.title })}
                          className="px-2 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold inline-flex items-center gap-1 text-[11px] cursor-pointer transition-colors active:scale-95"
                          title="ভিডিও ডিলিট করুন"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal for Create / Edit Video */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                <Film className="w-4 h-4 text-emerald-400" />
                <span>{editingId ? 'ভিডিও এডিট করুন' : 'নতুন ভিডিও আপলোড করুন'}</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVideo} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">ভিডিও শিরোনাম (Title) *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="যেমন: SAKIB AI PRO সম্পূর্ণ টিউটোরিয়াল"
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl text-xs text-white outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">ভিডিও ফাইল আপলোড করুন (MP4 / WebM) *</label>
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-500/20 file:text-emerald-300 hover:file:bg-emerald-500/30 file:cursor-pointer cursor-pointer bg-slate-950 border border-slate-700 rounded-xl p-1.5"
                  required={!editingId}
                />
                <p className="text-[10px] text-slate-400 mt-1">আপনার ডিভাইস থেকে একটি ভিডিও ফাইল সিলেক্ট করুন।</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">থাম্বনেইল ইমেজ ফাইল আপলোড করুন</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-cyan-500/20 file:text-cyan-300 hover:file:bg-cyan-500/30 file:cursor-pointer cursor-pointer bg-slate-950 border border-slate-700 rounded-xl p-1.5"
                />
                <p className="text-[10px] text-slate-400 mt-1">ভিডিওর কভার ছবি (ঐচ্ছিক)।</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">ভিডিও বিবরণী (Description)</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="ভিডিও সম্পর্কে বিস্তারিত লিখুন..."
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl text-xs text-white outline-none resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div>
                  <label className="block text-xs font-semibold text-cyan-300 mb-1 flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 text-cyan-400" />
                    <span>ভিউ সংখ্যা (Views)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={viewsInput}
                    onChange={(e) => setViewsInput(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-xl text-xs text-white outline-none font-mono"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">ভিডিওর মোট ভিউ</p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-rose-300 mb-1 flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-500/30" />
                    <span>লাইক সংখ্যা (Likes)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={likesInput}
                    onChange={(e) => setLikesInput(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 focus:border-rose-500 rounded-xl text-xs text-white outline-none font-mono"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">ভিডিওর মোট লাইক</p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <label className="block text-xs font-bold text-white">ভিডিও ভিজিবিলিটি (Visibility):</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPublished(true)}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      published
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 shadow-md ring-1 ring-emerald-500/50'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span>🌐 পাবলিক (Public)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPublished(false)}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      !published
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 shadow-md ring-1 ring-amber-500/50'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Lock className="w-4 h-4 text-amber-400" />
                    <span>🔒 আনপাবলিক (Private)</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">
                  {published
                    ? '✅ পাবলিক: সাইটের সকল ভিজিটর ও ইউজার ভিডিওটি দেখতে ও শুনতে পারবেন।'
                    : '🔒 আনপাবলিক: ভিডিওটি ড্রাফট হিসেবে থাকবে, সাইটে দর্শকরা দেখতে পাবে না।'}
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Comments Moderation Modal */}
      {activeCommentsVideo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 shrink-0">
              <div>
                <h4 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-sky-400" />
                  <span>কমেন্ট মডারেশন: {activeCommentsVideo.title}</span>
                </h4>
                <p className="text-[11px] text-slate-400">অপ্রয়োজনীয় বা আপত্তিকর কমেন্ট ডিলিট করতে পারবেন।</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveCommentsVideo(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {isLoadingComments ? (
                <div className="py-12 text-center text-xs text-slate-400">কমেন্ট লোড হচ্ছে...</div>
              ) : videoComments.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">এই ভিডিওটিতে এখনো কোনো কমেন্ট নেই।</div>
              ) : (
                videoComments.map((c) => (
                  <div key={c.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{c.userName}</span>
                        <span className="text-[10px] font-mono text-slate-500">({c.userEmail})</span>
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">{c.comment}</p>
                      <p className="text-[10px] font-mono text-slate-500">{new Date(c.createdAt).toLocaleString('bn-BD')}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDeleteCommentTarget({ id: c.id, userName: c.userName, comment: c.comment })}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold text-xs inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors active:scale-95"
                      title="কমেন্ট ডিলিট করুন"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-slate-800 pt-3 text-right shrink-0">
              <button
                type="button"
                onClick={() => setActiveCommentsVideo(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Video Confirmation Modal (In-App modal replaces window.confirm) */}
      {deleteVideoTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">ভিডিও ডিলিট নিশ্চিতকরণ</h4>
                  <p className="text-xs text-rose-400 font-medium">স্থায়ীভাবে মুছে ফেলা হবে</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeleting && setDeleteVideoTarget(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <p className="text-xs text-slate-300 leading-relaxed">
                আপনি কি নিশ্চিতভাবে এই ভিডিওটি সার্ভার থেকে ডিলিট করতে চান?
              </p>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-white truncate flex items-center gap-2">
                <Film className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">{deleteVideoTarget.title}</span>
              </div>
              <p className="text-[11px] text-slate-400">
                ⚠️ এই ভিডিওর ফাইল, থাম্বনেইল ইমেজ এবং সকল ইউজার কমেন্ট সার্ভার থেকে স্থায়ীভাবে মুছে যাবে।
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteVideoTarget(null)}
                disabled={isDeleting}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition-colors disabled:opacity-50"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleExecuteDeleteVideo}
                disabled={isDeleting}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/50 cursor-pointer transition-all disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeleting ? 'ডিলিট হচ্ছে...' : 'হ্যাঁ, ডিলিট করুন'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Comment Confirmation Modal */}
      {deleteCommentTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">কমেন্ট ডিলিট নিশ্চিতকরণ</h4>
                  <p className="text-xs text-rose-400 font-medium">ইউজার কমেন্ট মুছে ফেলা হবে</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeleting && setDeleteCommentTarget(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <p className="text-xs text-slate-400">
                ব্যবহারকারী: <strong className="text-white">{deleteCommentTarget.userName}</strong>
              </p>
              <p className="text-xs text-slate-200 bg-slate-900 p-2.5 rounded-lg border border-slate-800 italic line-clamp-3">
                "{deleteCommentTarget.comment}"
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteCommentTarget(null)}
                disabled={isDeleting}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition-colors disabled:opacity-50"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleExecuteDeleteComment}
                disabled={isDeleting}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/50 cursor-pointer transition-all disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeleting ? 'ডিলিট হচ্ছে...' : 'হ্যাঁ, কমেন্ট মুছুন'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Views & Likes Modal (আমার মতো ভিডিও লাইক ও ভিউ সেট) */}
      {metricsModalVideo && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-indigo-500/30 shadow-2xl overflow-hidden p-6 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-gradient-to-tr from-cyan-500/20 to-rose-500/20 border border-indigo-500/30 text-white">
                  <Sparkles className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white flex items-center gap-2">
                    <span>ভিউ ও লাইক কন্ট্রোল</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">
                      Admin Booster
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400 truncate max-w-xs sm:max-w-sm mt-0.5">
                    ভিডিও: <strong className="text-slate-200">"{metricsModalVideo.title}"</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSavingMetrics && setMetricsModalVideo(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomMetrics} className="space-y-5">
              {/* SECTION 1: VIEWS */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-cyan-400" />
                    <span>ভিডিও ভিউ সংখ্যা (Total Views)</span>
                  </label>
                  <span className="text-[11px] font-mono font-semibold text-slate-400">
                    বর্তমান: <strong className="text-cyan-300 font-bold">{metricsModalVideo.views || 0}</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={customViewsInput}
                    onChange={(e) => setCustomViewsInput(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    placeholder="যেমন: 500"
                    className="w-full px-4 py-2.5 bg-slate-900 border border-cyan-500/40 focus:border-cyan-400 rounded-xl text-base font-bold text-cyan-200 outline-none font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setCustomViewsInput(0)}
                    title="ভিউ ০ করুন"
                    className="px-2.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    রিসেট
                  </button>
                </div>

                {/* Quick Add Pills for Views */}
                <div>
                  <span className="text-[10px] text-slate-400 block mb-1.5">দ্রুত ভিউ যোগ করুন (+Quick Add):</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[10, 50, 100, 500, 1000, 5000].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() =>
                          setCustomViewsInput((prev) =>
                            Math.max(0, (parseInt(String(prev || 0), 10) || 0) + num)
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold border border-cyan-500/30 cursor-pointer active:scale-95 transition-all"
                      >
                        +{num >= 1000 ? `${num / 1000}k` : num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* SECTION 2: LIKES */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                    <Heart className="w-4 h-4 text-rose-400 fill-rose-500/30" />
                    <span>ভিডিও লাইক সংখ্যা (Total Likes)</span>
                  </label>
                  <span className="text-[11px] font-mono font-semibold text-slate-400">
                    বর্তমান: <strong className="text-rose-300 font-bold">{metricsModalVideo.likes || 0}</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={customLikesInput}
                    onChange={(e) => setCustomLikesInput(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    placeholder="যেমন: 50"
                    className="w-full px-4 py-2.5 bg-slate-900 border border-rose-500/40 focus:border-rose-400 rounded-xl text-base font-bold text-rose-200 outline-none font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setCustomLikesInput(0)}
                    title="লাইক ০ করুন"
                    className="px-2.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    রিসেট
                  </button>
                </div>

                {/* Quick Add Pills for Likes */}
                <div>
                  <span className="text-[10px] text-slate-400 block mb-1.5">দ্রুত লাইক যোগ করুন (+Quick Add):</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[5, 10, 25, 50, 100, 500].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() =>
                          setCustomLikesInput((prev) =>
                            Math.max(0, (parseInt(String(prev || 0), 10) || 0) + num)
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-xs font-bold border border-rose-500/30 cursor-pointer active:scale-95 transition-all"
                      >
                        +{num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setMetricsModalVideo(null)}
                  disabled={isSavingMetrics}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSavingMetrics}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-lg disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingMetrics ? 'সেভ হচ্ছে...' : 'সংরক্ষণ ও প্রয়োগ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
