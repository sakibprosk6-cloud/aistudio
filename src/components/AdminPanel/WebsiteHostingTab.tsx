import React, { useState, useEffect, useRef } from 'react';
import {
  Globe,
  UploadCloud,
  FileArchive,
  FileCode2,
  Link2,
  Zap,
  Copy,
  Check,
  ExternalLink,
  Eye,
  Trash2,
  FolderDown,
  Edit3,
  RefreshCw,
  Cloud,
  ShieldCheck,
  CheckCircle,
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Server,
  X,
  FileText,
  Sparkles,
  Rocket,
  Code2,
} from 'lucide-react';
import { copyToClipboardSafe, downloadViaBlobSafe } from '../../utils/browserHelpers.ts';

interface HostedWebsite {
  id: string;
  name: string;
  originalFileName: string;
  slug: string;
  shortCode: string;
  liveUrl: string;
  customUrl: string;
  shortUrl: string;
  cloudflareUrl?: string;
  cloudflareProjectName?: string;
  hostingProvider: 'server' | 'cloudflare' | 'cloudflare+server';
  status: 'live' | 'deploying' | 'error';
  errorMessage?: string;
  fileCount: number;
  totalSizeBytes: number;
  files?: string[];
  visits: number;
  createdAt: string;
  updatedAt: string;
}

interface CloudflareStatus {
  configured: boolean;
  accountIdMasked: string;
  tokenMasked: string;
  workerUrl: string;
  workerName: string;
  workerScript?: string;
}

const D1_SQL_SCHEMA = `CREATE TABLE IF NOT EXISTS short_links (
  slug TEXT PRIMARY KEY,
  target_url TEXT NOT NULL,
  is_redirect INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);`;

export const WebsiteHostingTab: React.FC = () => {
  const [sites, setSites] = useState<HostedWebsite[]>([]);
  const [cfStatus, setCfStatus] = useState<CloudflareStatus | null>(null);
  const [workerScript, setWorkerScript] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [siteName, setSiteName] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [deployToCf, setDeployToCf] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStepText, setUploadStepText] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Edit Modal state (3-in-1 Name, Custom Link Slug, Short Link Code)
  const [editingSite, setEditingSite] = useState<{
    site: HostedWebsite;
    mode: 'name' | 'slug' | 'short';
  } | null>(null);
  const [editName, setEditName] = useState('');
  const [editSlug, setEditSlug] = useState('');
  const [editShortCode, setEditShortCode] = useState('');
  const [syncSlugWithName, setSyncSlugWithName] = useState(true);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Preview Modal state
  const [previewSite, setPreviewSite] = useState<HostedWebsite | null>(null);

  // Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<HostedWebsite | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Downloading / Cloudflare Action state
  const [busySiteId, setBusySiteId] = useState<string | null>(null);

  // Cloudflare Config & Guide toggles
  const [showCfSettings, setShowCfSettings] = useState(false);
  const [showBengaliGuide, setShowBengaliGuide] = useState(false);
  const [cfAccountId, setCfAccountId] = useState('');
  const [cfApiToken, setCfApiToken] = useState('');
  const [cfWorkerUrl, setCfWorkerUrl] = useState('');
  const [cfWorkerName, setCfWorkerName] = useState('apk-studio-link-router');
  const [isSavingCf, setIsSavingCf] = useState(false);
  const [isDeployingWorker, setIsDeployingWorker] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const previewSlug = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    let base = trimmed;
    if (trimmed.includes('://') || trimmed.includes('/')) {
      try {
        const parsed = trimmed.includes('://')
          ? new URL(trimmed)
          : new URL(`https://x.local/${trimmed.replace(/^\/+/, '')}`);
        const parts = parsed.pathname.split('/').filter(Boolean);
        base = parts.length > 0 ? parts[parts.length - 1] : parsed.hostname.replace(/^www\./i, '');
      } catch {
        const parts = trimmed.split('/').filter(Boolean);
        base = parts[parts.length - 1] || trimmed;
      }
    }
    return base
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/\.{2,}/g, '.')
      .replace(/-{2,}/g, '-')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 80);
  };

  const normalizeSiteUrls = (site: HostedWebsite, workerUrlOverride?: string): HostedWebsite => {
    const browserOrigin =
      typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
    if (!browserOrigin) return site;

    const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const hasWorkerUrl = Boolean(workerUrlOverride || cfStatus?.workerUrl);

    const fixServerUrl = (raw: string, fallbackPath: string, allowExternalWorker = false) => {
      if (!raw) return `${browserOrigin}${fallbackPath}`;
      try {
        const parsed = new URL(raw);
        if (allowExternalWorker && hasWorkerUrl) {
          return isHttpsPage && parsed.protocol === 'http:'
            ? raw.replace(/^http:\/\//i, 'https://')
            : raw;
        }
        return `${browserOrigin}${parsed.pathname}${parsed.search}`;
      } catch {
        return `${browserOrigin}${fallbackPath}`;
      }
    };

    const fixLiveUrl = () => {
      if (site.cloudflareUrl) {
        return isHttpsPage && site.cloudflareUrl.startsWith('http://')
          ? site.cloudflareUrl.replace(/^http:\/\//i, 'https://')
          : site.cloudflareUrl;
      }
      return fixServerUrl(site.liveUrl, `/site/${site.slug}/`);
    };

    return {
      ...site,
      liveUrl: fixLiveUrl(),
      customUrl: fixServerUrl(site.customUrl, `/${site.slug}`, true),
      shortUrl: fixServerUrl(site.shortUrl, `/go/${site.shortCode}`, true),
    };
  };

  const loadAll = async () => {
    setIsLoading(true);
    try {
      const [sitesRes, cfRes] = await Promise.all([
        fetch('/api/hosting/sites'),
        fetch('/api/hosting/cloudflare-config'),
      ]);

      const cfJson = await cfRes.json();
      const loadedWorkerUrl = cfJson.success && cfJson.data ? cfJson.data.workerUrl : '';
      if (cfJson.success && cfJson.data) {
        setCfStatus(cfJson.data);
        setWorkerScript(cfJson.data.workerScript || '');
        if (cfJson.data.workerUrl) setCfWorkerUrl(cfJson.data.workerUrl);
        if (cfJson.data.workerName) setCfWorkerName(cfJson.data.workerName);
      }

      const sitesJson = await sitesRes.json();
      if (sitesJson.success) {
        setSites((sitesJson.data || []).map((s: HostedWebsite) => normalizeSiteUrls(s, loadedWorkerUrl)));
      }
    } catch (err: any) {
      showToast('error', `তথ্য লোড করতে সমস্যা: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCopy = async (text: string, key: string) => {
    const ok = await copyToClipboardSafe(text);
    if (ok) {
      setCopiedKey(key);
      showToast('success', 'লিংক কপি করা হয়েছে!');
      setTimeout(() => setCopiedKey(null), 2000);
    } else {
      showToast('error', 'কপি করা যায়নি, অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
    }
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.html') && !lower.endsWith('.htm') && !lower.endsWith('.zip')) {
      showToast('error', 'শুধুমাত্র index.html (.html) অথবা ওয়েবসাইট .zip ফাইল আপলোড করা যাবে!');
      return;
    }
    setSelectedFile(file);
    if (!siteName.trim()) {
      const baseName = file.name.replace(/\.(html|htm|zip)$/i, '');
      setSiteName(baseName);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleFilePick(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      showToast('error', 'অনুগ্রহ করে প্রথমে একটি HTML অথবা ZIP ফাইল নির্বাচন করুন।');
      return;
    }

    setIsUploading(true);
    setUploadStepText('ফাইল আপলোড ও স্বয়ংক্রিয় Extract হচ্ছে...');

    const formData = new FormData();
    formData.append('file', selectedFile);
    if (siteName.trim()) formData.append('name', siteName.trim());
    if (customSlug.trim()) formData.append('customSlug', customSlug.trim());
    if (shortCode.trim()) formData.append('shortCode', shortCode.trim());
    formData.append('deployToCloudflare', String(deployToCf));

    try {
      setTimeout(() => {
        setUploadStepText((prev) =>
          prev ? 'index.html যাচাই ও পাবলিক হোস্টিংয়ে ডিপ্লয় হচ্ছে...' : prev
        );
      }, 900);

      const res = await fetch('/api/hosting/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'ওয়েবসাইট হোস্টিং ব্যর্থ হয়েছে।');
      }

      showToast('success', `সফল! "${data.data.name}" এখন পাবলিক লাইভ!`);
      setSelectedFile(null);
      setSiteName('');
      setCustomSlug('');
      setShortCode('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setIsUploading(false);
      setUploadStepText('');
    }
  };

  const openEditModal = (site: HostedWebsite, mode: 'name' | 'slug' | 'short') => {
    setEditingSite({ site, mode });
    setEditName(site.name);
    setEditSlug(site.slug);
    setEditShortCode(site.shortCode);
    setSyncSlugWithName(mode === 'name');
    setModalError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSite) return;

    const trimmedName = editName.trim();
    const trimmedSlug = editSlug.trim();
    const trimmedShort = editShortCode.trim();

    if (!trimmedName) {
      setModalError('ওয়েবসাইটের নাম খালি রাখা যাবে না।');
      return;
    }

    setModalError(null);
    setIsSavingEdit(true);

    const payload: Record<string, string> = {};
    if (trimmedName !== editingSite.site.name) {
      payload.name = trimmedName;
    }
    if (trimmedSlug && trimmedSlug !== editingSite.site.slug) {
      payload.slug = trimmedSlug;
    }
    if (trimmedShort && trimmedShort !== editingSite.site.shortCode) {
      payload.shortCode = trimmedShort;
    }

    // If user didn't change anything, ensure at least active mode is submitted cleanly
    if (Object.keys(payload).length === 0) {
      payload.name = trimmedName;
    }

    try {
      const res = await fetch(`/api/hosting/sites/${editingSite.site.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'আপডেট ব্যর্থ হয়েছে।');
      }
      showToast('success', data.message || 'নাম ও লিংক সফলভাবে পরিবর্তন হয়েছে!');
      setEditingSite(null);
      await loadAll();
    } catch (err: any) {
      setModalError(err.message);
      showToast('error', err.message);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeploySiteToCloudflare = async (site: HostedWebsite) => {
    setBusySiteId(site.id);
    try {
      const res = await fetch(`/api/hosting/sites/${site.id}/deploy-cloudflare`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Cloudflare ডেপ্লয় ব্যর্থ হয়েছে।');
      }
      showToast('success', data.message);
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setBusySiteId(null);
    }
  };

  const handleDownloadSiteFiles = async (site: HostedWebsite) => {
    setBusySiteId(site.id);
    try {
      await downloadViaBlobSafe(
        `/api/hosting/sites/${site.id}/download`,
        `${site.slug || 'website'}-files.zip`
      );
      showToast('success', 'ওয়েবসাইট ফাইল ZIP ডাউনলোড শুরু হয়েছে!');
    } catch (err: any) {
      showToast('error', err.message || 'ফাইল ডাউনলোড ব্যর্থ হয়েছে।');
    } finally {
      setBusySiteId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/hosting/sites/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'ডিলিট করা যায়নি।');
      }
      showToast('success', `"${deleteTarget.name}" সফলভাবে ডিলিট করা হয়েছে।`);
      setDeleteTarget(null);
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveCloudflareConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingCf(true);
    try {
      const res = await fetch('/api/hosting/cloudflare-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          accountId: cfAccountId.trim(),
          apiToken: cfApiToken.trim() || undefined,
          workerUrl: cfWorkerUrl.trim(),
          workerName: cfWorkerName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Cloudflare সেভ ব্যর্থ হয়েছে।');
      }
      showToast('success', data.message);
      setCfApiToken('');
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setIsSavingCf(false);
    }
  };

  const handleDeployWorker = async () => {
    setIsDeployingWorker(true);
    try {
      const res = await fetch('/api/hosting/deploy-worker', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Worker ডেপ্লয় ব্যর্থ হয়েছে।');
      }
      showToast('success', data.message);
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setIsDeployingWorker(false);
    }
  };

  const filteredSites = sites.filter(
    (s) =>
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.slug.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.shortCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.originalFileName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-sm p-3.5 rounded-xl text-xs font-medium flex items-center gap-2.5 border shadow-2xl backdrop-blur-md ${
            toast.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/95 border-rose-500/40 text-rose-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Hero Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/40 border border-cyan-500/30 p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/30 text-cyan-300 shrink-0">
              <Globe className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  🌐 Website Upload & Link Maker
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold uppercase tracking-wider">
                  Instant Live Hosting
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                যেকোনো <code className="text-cyan-300">index.html</code> বা সম্পূর্ণ ওয়েবসাইট <code className="text-emerald-300">.zip</code> ফাইল আপলোড করে সাথে সাথেই পাবলিক লাইভ লিংক, কাস্টম URL ও শর্ট লিংক তৈরি করুন।
              </p>
            </div>
          </div>

          {/* Cloudflare Status & Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCfSettings((v) => !v)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                cfStatus?.configured
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25'
                  : 'bg-slate-800/90 text-slate-200 border-slate-700 hover:bg-slate-700'
              }`}
            >
              <Cloud className="w-4 h-4" />
              <span>{cfStatus?.configured ? 'Cloudflare সংযুক্ত' : 'Cloudflare সেটআপ'}</span>
              {showCfSettings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setShowBengaliGuide((v) => !v)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>বাংলা Cloudflare গাইড</span>
            </button>
          </div>
        </div>

        {/* Summary Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-800/80">
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">মোট লাইভ ওয়েবসাইট</div>
            <div className="text-lg font-bold text-white mt-0.5">{sites.length} টি</div>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">মোট ভিজিট (Views)</div>
            <div className="text-lg font-bold text-emerald-400 mt-0.5">
              {sites.reduce((sum, s) => sum + (s.visits || 0), 0)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Cloudflare Pages</div>
            <div className="text-sm font-bold mt-1 flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  cfStatus?.configured ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span className={cfStatus?.configured ? 'text-emerald-300' : 'text-amber-300'}>
                {cfStatus?.configured ? 'সক্রিয় (Pages + Workers)' : 'ব্যাকএন্ড সার্ভার মোড'}
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">API নিরাপত্তা</div>
            <div className="text-sm font-bold text-cyan-300 mt-1 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Backend Token Secure</span>
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Cloudflare Backend Config */}
      {showCfSettings && (
        <div className="rounded-2xl bg-slate-900/90 border border-amber-500/30 p-5 sm:p-6 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">
                  Cloudflare ফ্রি হোস্টিং ব্যাকএন্ড সেটিংস (Pages / Workers / R2 / D1)
                </h4>
                <p className="text-xs text-slate-400">
                  আপনার Cloudflare API Token সম্পূর্ণ নিরাপদভাবে শুধু সার্ভার ব্যাকএন্ডের `.env` ফাইলে সংরক্ষিত থাকবে।
                </p>
              </div>
            </div>

            {cfStatus?.configured && (
              <div className="text-[11px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 rounded-xl">
                Account: {cfStatus.accountIdMasked} | Token: {cfStatus.tokenMasked}
              </div>
            )}
          </div>

          <form onSubmit={handleSaveCloudflareConfig} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Cloudflare Account ID *
              </label>
              <input
                type="text"
                required
                value={cfAccountId}
                onChange={(e) => setCfAccountId(e.target.value)}
                placeholder={cfStatus?.accountIdMasked || 'যেমন: a1b2c3d4e5f67890...'}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Cloudflare API Token (Pages Edit & Workers Edit) *
              </label>
              <input
                type="password"
                required={!cfStatus?.configured}
                value={cfApiToken}
                onChange={(e) => setCfApiToken(e.target.value)}
                placeholder={cfStatus?.configured ? 'পরিবর্তন করতে নতুন টোকেন দিন' : 'আপনার Cloudflare API Token'}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Cloudflare Worker Name (অপশনাল)
              </label>
              <input
                type="text"
                value={cfWorkerName}
                onChange={(e) => setCfWorkerName(e.target.value)}
                placeholder="apk-studio-link-router"
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Custom Worker / Domain URL (অপশনাল)
              </label>
              <input
                type="url"
                value={cfWorkerUrl}
                onChange={(e) => setCfWorkerUrl(e.target.value)}
                placeholder="https://link.yourname.workers.dev"
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none font-mono"
              />
            </div>

            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={isSavingCf}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isSavingCf ? 'যাচাই হচ্ছে...' : 'যাচাই ও ব্যাকএন্ডে সেভ করুন'}</span>
                </button>

                {cfStatus?.configured && (
                  <button
                    type="button"
                    onClick={handleDeployWorker}
                    disabled={isDeployingWorker}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Rocket className="w-4 h-4" />
                    <span>{isDeployingWorker ? 'Worker ডিপ্লয় হচ্ছে...' : 'Edge Link Router Worker ডিপ্লয় করুন'}</span>
                  </button>
                )}
              </div>

              <span className="text-[11px] text-slate-400">
                * Cloudflare ছাড়াও বিল্ট-ইন পাবলিক হোস্টিং সর্বদা চালু থাকবে।
              </span>
            </div>
          </form>
        </div>
      )}

      {/* Collapsible Bengali Cloudflare Setup Guide */}
      {showBengaliGuide && (
        <div className="rounded-2xl bg-slate-900/90 border border-cyan-500/30 p-5 sm:p-6 shadow-xl space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 text-cyan-400" />
              <h4 className="text-base font-bold text-white">
                Cloudflare Pages, Workers, R2 ও D1 সেটআপ করার সম্পূর্ণ বাংলা গাইড
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setShowBengaliGuide(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs text-slate-300 leading-relaxed">
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-2">
              <h5 className="font-bold text-cyan-300 text-sm">ধাপ ১: ফ্রি Cloudflare অ্যাকাউন্ট ও Account ID</h5>
              <p>১. ব্রাউজারে <code className="text-emerald-300">dash.cloudflare.com</code>-এ গিয়ে ফ্রি অ্যাকাউন্ট লগইন করুন।</p>
              <p>২. বাম পাশের মেনু থেকে <strong>Workers & Pages</strong>-এ ক্লিক করুন।</p>
              <p>৩. ডান পাশে <strong>Account ID</strong> দেখতে পাবেন — সেটি কপি করে উপরের Cloudflare সেটিংসে বসান।</p>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-2">
              <h5 className="font-bold text-emerald-300 text-sm">ধাপ ২: API Token তৈরি করুন (নিরাপদ পদ্ধতি)</h5>
              <p>১. Cloudflare ড্যাশবোর্ডে <strong>My Profile → API Tokens → Create Token</strong>-এ যান।</p>
              <p>২. <strong>Create Custom Token</strong> বেছে নিয়ে নিচের ২টি পারমিশন দিন:</p>
              <ul className="list-disc pl-5 space-y-1 text-slate-200 font-mono text-[11px]">
                <li>Account → Cloudflare Pages → Edit</li>
                <li>Account → Workers Scripts → Edit</li>
              </ul>
              <p>৩. তৈরি হওয়া Token-টি উপরের ফর্মে পেস্ট করে <strong>যাচাই ও সেভ করুন</strong>। এখন যেকোনো ZIP আপলোড করলেই সরাসরি <code className="text-cyan-300">*.pages.dev</code>-এ লাইভ হয়ে যাবে!</p>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h5 className="font-bold text-amber-300 text-sm">ধাপ ৩: Cloudflare D1 ডাটাবেস SQL (শর্ট লিংকের জন্য)</h5>
                <button
                  type="button"
                  onClick={() => handleCopy(D1_SQL_SCHEMA, 'd1-sql')}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer flex items-center gap-1"
                >
                  {copiedKey === 'd1-sql' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>SQL কপি</span>
                </button>
              </div>
              <p>Cloudflare Dashboard → <strong>Storage & Databases → D1 SQL Database</strong> থেকে একটি ফ্রি ডাটাবেস তৈরি করে নিচের টেবিলটি রান করুন এবং Worker-এ <code className="text-amber-300">DB</code> নামে বাইন্ড করুন:</p>
              <pre className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto">
                {D1_SQL_SCHEMA}
              </pre>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h5 className="font-bold text-purple-300 text-sm">ধাপ ৪: Cloudflare Worker + R2 রাউটার কোড</h5>
                <button
                  type="button"
                  onClick={() => handleCopy(workerScript, 'worker-js')}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer flex items-center gap-1"
                >
                  {copiedKey === 'worker-js' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>Worker.js কপি</span>
                </button>
              </div>
              <p>আপনার সব কাস্টম স্লাগ ও শর্ট লিংক স্বয়ংক্রিয়ভাবে Cloudflare Edge-এ চালাতে চাইলে R2 বাকেট (<code className="text-purple-300">BUCKET</code>) বাইন্ড করে নিচের Worker কোড ব্যবহার করুন অথবা এক ক্লিকে <strong>Deploy Worker</strong> চাপুন:</p>
              <pre className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono text-slate-300 overflow-x-auto max-h-36">
                {workerScript || '// Worker script loading...'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Upload Website Dashboard Card */}
      <form
        onSubmit={handleUploadSubmit}
        className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 sm:p-6 shadow-xl space-y-5"
      >
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-white">নতুন ওয়েবসাইট আপলোড ও অটো লাইভ হোস্টিং</h4>
            <p className="text-xs text-slate-400">
              একটি <code className="text-emerald-300">index.html</code> অথবা সম্পূর্ণ Website ZIP (HTML, CSS, JS, Images সহ) দিন — অটো Extract হয়ে সাথে সাথে Live URL তৈরি হবে।
            </p>
          </div>
        </div>

        {/* Drag & Drop Upload Box */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`relative rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-all cursor-pointer ${
            isDragging
              ? 'border-cyan-400 bg-cyan-500/10'
              : selectedFile
              ? 'border-emerald-500/60 bg-emerald-500/5'
              : 'border-slate-700 hover:border-cyan-500/50 bg-slate-950/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".html,.htm,.zip,text/html,application/zip"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              handleFilePick(picked);
            }}
            className="hidden"
          />

          {selectedFile ? (
            <div className="flex flex-col items-center gap-2">
              <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {selectedFile.name.toLowerCase().endsWith('.zip') ? (
                  <FileArchive className="w-8 h-8" />
                ) : (
                  <FileCode2 className="w-8 h-8" />
                )}
              </div>
              <div className="text-sm font-bold text-white">{selectedFile.name}</div>
              <div className="text-xs text-emerald-300 font-mono">
                সাইজ: {formatBytes(selectedFile.size)} • আপলোডের জন্য প্রস্তুত
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="mt-1 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 cursor-pointer"
              >
                অন্য ফাইল পরিবর্তন করুন
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 text-cyan-400">
                <UploadCloud className="w-8 h-8" />
              </div>
              <div className="text-sm font-semibold text-white">
                ফাইল ড্র্যাগ করে এখানে ছাড়ুন অথবা ব্রাউজ করতে ক্লিক করুন
              </div>
              <div className="text-xs text-slate-400">
                সমর্থিত ফরম্যাট: <span className="text-cyan-300 font-mono">index.html</span> •{' '}
                <span className="text-emerald-300 font-mono">.zip</span> (HTML + CSS + JS + Assets, সর্বোচ্চ 50 MB)
              </div>
            </div>
          )}
        </div>

        {/* Custom Name, Custom Link Slug & Short Link Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              ওয়েবসাইটের নাম (Website / Link Name)
            </label>
            <input
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="যেমন: sakib.com বা Sakib Site"
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              কাস্টম লিংক নাম (Custom URL Slug)
            </label>
            <div className="flex items-center bg-slate-950 border border-slate-700 focus-within:border-cyan-500 rounded-xl overflow-hidden">
              <span className="px-2.5 text-xs text-slate-500 font-mono border-r border-slate-800 bg-slate-900/70 py-2.5">
                /
              </span>
              <input
                type="text"
                value={customSlug}
                onChange={(e) => setCustomSlug(e.target.value)}
                placeholder={previewSlug(siteName) || 'sakib.com'}
                className="w-full px-3 py-2.5 bg-transparent text-xs text-white placeholder-slate-500 outline-none font-mono"
              />
            </div>
            {(customSlug.trim() || previewSlug(siteName)) && (
              <p className="text-[11px] text-cyan-300/90 font-mono mt-1 break-all">
                লিংক হবে: /{previewSlug(customSlug.trim() || siteName)}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              শর্ট লিংক কোড (Short Link — ঐচ্ছিক)
            </label>
            <div className="flex items-center bg-slate-950 border border-slate-700 focus-within:border-emerald-500 rounded-xl overflow-hidden">
              <span className="px-2.5 text-xs text-slate-500 font-mono border-r border-slate-800 bg-slate-900/70 py-2.5">
                /go/
              </span>
              <input
                type="text"
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value)}
                placeholder="go বা vip"
                className="w-full px-3 py-2.5 bg-transparent text-xs text-white placeholder-slate-500 outline-none font-mono"
              />
            </div>
          </div>
        </div>

        {/* Submit & Cloudflare Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={deployToCf}
              onChange={(e) => setDeployToCf(e.target.checked)}
              className="w-4 h-4 rounded accent-cyan-400"
            />
            <span>
              Cloudflare API সংযুক্ত থাকলে স্বয়ংক্রিয়ভাবে <strong>Cloudflare Pages</strong>-এও ডেপ্লয় করুন
            </span>
          </label>

          <button
            type="submit"
            disabled={!selectedFile || isUploading}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
          >
            {isUploading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{uploadStepText || 'ডিপ্লয় হচ্ছে...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>আপলোড ও পাবলিক লাইভ করুন</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Websites Management List */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden shadow-xl">
        <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-cyan-400" />
              <span>আপলোডকৃত ওয়েবসাইট ও লিংক তালিকা ({filteredSites.length})</span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              সব ওয়েবসাইটের Live URL, Custom URL, Short Link ম্যানেজ এবং ডাউনলোড করুন
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="নাম বা লিংক দিয়ে খুঁজুন..."
              className="px-3.5 py-2 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none w-full sm:w-56"
            />
            <button
              type="button"
              onClick={loadAll}
              disabled={isLoading}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50"
              title="রিফ্রেশ"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sites List */}
        {isLoading ? (
          <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
            <span>ওয়েবসাইট তালিকা লোড হচ্ছে...</span>
          </div>
        ) : filteredSites.length === 0 ? (
          <div className="py-16 px-4 text-center text-slate-500 text-xs space-y-2">
            <Globe className="w-10 h-10 mx-auto text-slate-700" />
            <p className="text-sm font-medium text-slate-300">এখনো কোনো ওয়েবসাইট আপলোড করা হয়নি</p>
            <p>উপরের আপলোড বক্স থেকে একটি index.html বা .zip ফাইল আপলোড করে শুরু করুন।</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filteredSites.map((site) => (
              <div key={site.id} className="p-4 sm:p-5 hover:bg-slate-800/20 transition-colors space-y-4">
                {/* Top Metadata Row */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-white">{site.name}</span>
                      <button
                        type="button"
                        onClick={() => openEditModal(site, 'name')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-semibold cursor-pointer"
                        title="নাম ও কাস্টম লিংক পরিবর্তন করুন"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>নাম/লিংক পাল্টান</span>
                      </button>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          site.cloudflareUrl
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {site.cloudflareUrl ? '☁️ Cloudflare + Live' : '🟢 Public Live'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[10px] font-mono">
                        {site.fileCount} ফাইল • {formatBytes(site.totalSizeBytes)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-300 text-[10px] font-mono">
                        👁️ {site.visits || 0} ভিজিট
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                      <span>
                        মূল ফাইল: <code className="text-slate-200">{site.originalFileName}</code>
                      </span>
                      <span>
                        আপলোডের তারিখ: {new Date(site.createdAt).toLocaleString('bn-BD')}
                      </span>
                    </div>

                    {site.errorMessage && (
                      <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1 inline-block mt-1">
                        {site.errorMessage}
                      </div>
                    )}
                  </div>

                  {/* Cloudflare Deploy Button per site if configured and not yet deployed */}
                  {cfStatus?.configured && (
                    <button
                      type="button"
                      onClick={() => handleDeploySiteToCloudflare(site)}
                      disabled={busySiteId === site.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 cursor-pointer disabled:opacity-50 self-start md:self-center"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      <span>
                        {busySiteId === site.id
                          ? 'Cloudflare-এ যাচ্ছে...'
                          : site.cloudflareUrl
                          ? 'Cloudflare আপডেট করুন'
                          : 'Cloudflare Pages-এ ডিপ্লয়'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Live / Custom / Short URLs Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
                  {/* Live URL */}
                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-[10px] text-slate-400 font-semibold uppercase">Live URL</span>
                        <span className="text-[10px] font-mono text-emerald-400/90 truncate">/site/{site.slug}/</span>
                      </div>
                      <a
                        href={site.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-emerald-300 hover:underline font-mono break-all block leading-snug"
                      >
                        {site.liveUrl}
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(site.liveUrl, `live-${site.id}`)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 cursor-pointer"
                      title="Live URL কপি"
                    >
                      {copiedKey === `live-${site.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Custom URL */}
                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-[10px] text-slate-400 font-semibold uppercase">Custom URL</span>
                        <span className="text-[10px] font-mono text-cyan-400/90 truncate">/{site.slug}</span>
                      </div>
                      <a
                        href={site.customUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-cyan-300 hover:underline font-mono break-all block leading-snug"
                      >
                        {site.customUrl}
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(site.customUrl, `custom-${site.id}`)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 cursor-pointer"
                      title="Custom URL কপি"
                    >
                      {copiedKey === `custom-${site.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Short URL */}
                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-[10px] text-slate-400 font-semibold uppercase">Short Link</span>
                        <span className="text-[10px] font-mono text-amber-400/90 truncate">/go/{site.shortCode}</span>
                      </div>
                      <a
                        href={site.shortUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-amber-300 hover:underline font-mono break-all block leading-snug"
                      >
                        {site.shortUrl}
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(site.shortUrl, `short-${site.id}`)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 cursor-pointer"
                      title="Short Link কপি"
                    >
                      {copiedKey === `short-${site.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* All 8 Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(site, 'name')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Edit Link Name</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(site, 'slug')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Change Custom URL</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(site, 'short')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>Create Short Link</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy(site.customUrl || site.liveUrl, `btn-${site.id}`)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-sky-400" />
                    <span>Copy Link</span>
                  </button>

                  <a
                    href={site.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Live Website</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setPreviewSite(site)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View Website</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadSiteFiles(site)}
                    disabled={busySiteId === site.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 cursor-pointer disabled:opacity-50"
                  >
                    <FolderDown className="w-3.5 h-3.5" />
                    <span>Download Uploaded Files</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(site)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 cursor-pointer ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Website</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unified 3-in-1 Edit Name / Custom URL / Short Link Modal */}
      {editingSite && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 pt-6 overflow-y-auto bg-slate-950/85 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 sm:p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-base font-bold text-white">
                {editingSite.mode === 'name' && '✏️ ওয়েবসাইট ও লিংক নাম পরিবর্তন করুন'}
                {editingSite.mode === 'slug' && '🔗 কাস্টম লিংক নাম পরিবর্তন করুন'}
                {editingSite.mode === 'short' && '⚡ শর্ট লিংক তৈরি / পরিবর্তন করুন'}
              </h4>
              <button
                type="button"
                onClick={() => setEditingSite(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-950/90 border border-rose-500/50 text-xs text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* 1. Website / Display Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  ১. ওয়েবসাইটের নাম (Website Name)
                </label>
                <input
                  type="text"
                  required
                  autoFocus={editingSite.mode === 'name'}
                  value={editName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditName(val);
                    setModalError(null);
                    if (syncSlugWithName) {
                      const next = previewSlug(val);
                      if (next.length >= 2) {
                        setEditSlug(next);
                      }
                    }
                  }}
                  placeholder="যেমন: sakib.com বা Sakib Official"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-sm text-white outline-none"
                />
                <label className="flex items-center gap-2 mt-2 text-[11px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={syncSlugWithName}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSyncSlugWithName(checked);
                      if (checked) {
                        const next = previewSlug(editName);
                        if (next.length >= 2) setEditSlug(next);
                      }
                    }}
                    className="w-3.5 h-3.5 rounded accent-cyan-400"
                  />
                  <span>নাম লিখলেই নিচের Custom লিংক নাম অটো আপডেট হবে</span>
                </label>
              </div>

              {/* 2. Custom Link Slug */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  ২. কাস্টম লিংক নাম (Custom Link URL — যেমন: sakib.com)
                </label>
                <div className="flex items-center bg-slate-950 border border-slate-700 focus-within:border-emerald-500 rounded-xl overflow-hidden">
                  <span className="px-2.5 text-xs text-slate-400 font-mono border-r border-slate-800 bg-slate-900/70 py-2.5">
                    /
                  </span>
                  <input
                    type="text"
                    required
                    autoFocus={editingSite.mode === 'slug'}
                    value={editSlug}
                    onChange={(e) => {
                      setSyncSlugWithName(false);
                      setEditSlug(e.target.value);
                      setModalError(null);
                    }}
                    placeholder="sakib.com"
                    className="w-full px-3 py-2.5 bg-transparent text-sm text-white outline-none font-mono"
                  />
                </div>
                {previewSlug(editSlug) && (
                  <p className="text-[11px] text-emerald-300 font-mono mt-1.5 break-all bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-1.5">
                    Custom URL: {typeof window !== 'undefined' ? window.location.origin : ''}/{previewSlug(editSlug)}
                  </p>
                )}
              </div>

              {/* 3. Short Link Code */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  ৩. শর্ট লিংক কোড (Short Link — যেমন: go বা vip)
                </label>
                <div className="flex items-center bg-slate-950 border border-slate-700 focus-within:border-amber-500 rounded-xl overflow-hidden">
                  <span className="px-2.5 text-xs text-slate-400 font-mono border-r border-slate-800 bg-slate-900/70 py-2.5">
                    /go/
                  </span>
                  <input
                    type="text"
                    required
                    autoFocus={editingSite.mode === 'short'}
                    value={editShortCode}
                    onChange={(e) => {
                      setEditShortCode(e.target.value);
                      setModalError(null);
                    }}
                    placeholder="go"
                    className="w-full px-3 py-2.5 bg-transparent text-sm text-white outline-none font-mono"
                  />
                </div>
                {previewSlug(editShortCode) && (
                  <p className="text-[11px] text-amber-300 font-mono mt-1.5 break-all bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-1.5">
                    Short URL: {typeof window !== 'undefined' ? window.location.origin : ''}/go/{previewSlug(editShortCode)}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingSite(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 cursor-pointer disabled:opacity-50"
                >
                  {isSavingEdit ? 'সংরক্ষণ হচ্ছে...' : 'নাম ও লিংক সেভ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View / Inspect Website Modal */}
      {previewSite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 backdrop-blur-sm">
          <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden shadow-2xl flex flex-col">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm sm:text-base font-bold text-white truncate">
                  📊 {previewSite.name} — লাইভ প্রিভিউ ও ফাইল বিবরণ
                </h4>
                <p className="text-[11px] text-cyan-300 font-mono truncate">{previewSite.liveUrl}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewSite.liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>নতুন ট্যাবে খুলুন</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewSite(null)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 flex-1 min-h-0 overflow-hidden">
              {/* Live Iframe */}
              <div className="lg:col-span-3 bg-white min-h-[340px] lg:min-h-[500px]">
                <iframe
                  title={previewSite.name}
                  src={`/site/${previewSite.slug}/`}
                  className="w-full h-full border-0 min-h-[340px] lg:min-h-[500px]"
                />
              </div>

              {/* Files & Stats Sidebar */}
              <div className="p-4 bg-slate-950/90 border-t lg:border-t-0 lg:border-l border-slate-800 overflow-y-auto space-y-4 text-xs">
                <div className="space-y-2">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <Code2 className="w-4 h-4 text-cyan-400" />
                    <span>ওয়েবসাইট তথ্য</span>
                  </div>
                  <div className="text-[11px] text-slate-300 space-y-1">
                    <div>ভিজিট সংখ্যা: <strong className="text-emerald-400">{previewSite.visits}</strong></div>
                    <div>মোট ফাইল: <strong className="text-cyan-300">{previewSite.fileCount}</strong></div>
                    <div>মোট সাইজ: <strong>{formatBytes(previewSite.totalSizeBytes)}</strong></div>
                    <div>হোস্টিং: <strong>{previewSite.cloudflareUrl ? 'Cloudflare + Server' : 'Server Live'}</strong></div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-emerald-400" />
                    <span>আপলোড করা ফাইলসমূহ</span>
                  </div>
                  <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                    {(previewSite.files || ['index.html']).map((f) => (
                      <div
                        key={f}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 font-mono text-[11px] text-slate-300 truncate"
                        title={f}
                      >
                        {f}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-500/40 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">ওয়েবসাইট ডিলিট নিশ্চিত করুন</h4>
                <p className="text-xs text-slate-400">এই কাজটি পূর্বাবস্থায় ফেরানো যাবে না।</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              আপনি কি নিশ্চিতভাবে <strong className="text-white">"{deleteTarget.name}"</strong> (<code className="text-rose-300">/{deleteTarget.slug}</code>) এবং এর সব ফাইল সার্ভার থেকে ডিলিট করতে চান?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-500 hover:bg-rose-400 text-white cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'ডিলিট হচ্ছে...' : 'হ্যাঁ, ডিলিট করুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
