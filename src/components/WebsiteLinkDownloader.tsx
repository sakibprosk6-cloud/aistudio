import React, { useState } from 'react';
import {
  Download,
  Globe,
  FileText,
  FileCheck,
  AlertCircle,
  Loader2,
  ExternalLink,
  Layers,
  FileCode,
  Image as ImageIcon,
  Archive,
  CheckCircle,
  Search,
  Filter,
  Play,
  Copy,
  Sparkles,
  Music,
  Video,
  Rocket,
  Check,
  Code2,
  Eye,
  Square,
  Shield,
  ShieldAlert,
  Package,
} from 'lucide-react';
import {
  copyToClipboardSafe,
  downloadViaBlobSafe,
  triggerBlobDownload,
} from '../utils/browserHelpers.ts';

interface ExtractedSiteFile {
  id: string;
  name: string;
  url: string;
  type: string;
  category: 'image' | 'document' | 'archive' | 'media' | 'code' | 'other';
  isPrimary?: boolean;
  sizeFormatted?: string;
}

interface AdminScanResult {
  status: 'found' | 'protected' | 'not_found';
  adminUrl?: string;
  primaryFileName?: string;
  primaryFileSizeFormatted?: string;
  totalFiles: number;
  files: ExtractedSiteFile[];
  sourceCode?: string;
  sourceTruncated?: boolean;
  probedUrls?: Array<{ url: string; status: number | string; note?: string }>;
  message: string;
}

interface FetchResult {
  targetUrl: string;
  primaryFileName: string;
  primaryFileSize: number;
  primaryFileSizeFormatted: string;
  contentType: string;
  isHtml: boolean;
  totalFiles: number;
  categoryCounts: {
    all: number;
    image: number;
    document: number;
    archive: number;
    media: number;
    code: number;
    other: number;
  };
  files: ExtractedSiteFile[];
  primaryDataUrl?: string;
  primarySourceCode?: string;
  primarySourceTruncated?: boolean;
  admin?: AdminScanResult;
}

export const WebsiteLinkDownloader: React.FC = () => {
  const [urlInput, setUrlInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<FetchResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters & Search
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Individual file download states: fileId -> 'idle' | 'downloading' | 'completed' | 'error'
  const [downloadStates, setDownloadStates] = useState<Record<string, 'downloading' | 'completed' | 'error'>>({});

  // Batch auto sequential downloader
  const batchCancelRef = React.useRef(false);
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });

  // ZIP packaging & direct hosting states
  const [isZipping, setIsZipping] = useState(false);
  const [isZippingRaw, setIsZippingRaw] = useState(false);
  const [isHostingNow, setIsHostingNow] = useState(false);
  const [hostedLiveUrl, setHostedLiveUrl] = useState<string | null>(null);
  const [copiedHosted, setCopiedHosted] = useState(false);

  // Original Source Code Viewer states
  const [activeCodeFile, setActiveCodeFile] = useState<{
    name: string;
    url: string;
    code: string;
    sizeFormatted?: string;
    truncated?: boolean;
  } | null>(null);
  const [isLoadingCode, setIsLoadingCode] = useState(false);
  const [isDownloadingActiveCode, setIsDownloadingActiveCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Admin Code & Combined Site+Admin Downloader states
  const [adminResult, setAdminResult] = useState<AdminScanResult | null>(null);
  const [customAdminUrl, setCustomAdminUrl] = useState('');
  const [isScanningAdmin, setIsScanningAdmin] = useState(false);
  const [isDownloadingAdminZip, setIsDownloadingAdminZip] = useState(false);
  const [isDownloadingCombinedZip, setIsDownloadingCombinedZip] = useState(false);
  const [copiedAdminCode, setCopiedAdminCode] = useState(false);

  const handleFetchFiles = async (e: React.FormEvent) => {
    e.preventDefault();
    let normalizedUrl = urlInput.trim();
    if (!normalizedUrl) {
      setErrorMsg('অনুগ্রহ করে একটি বৈধ ওয়েবসাইট বা ফাইল URL প্রবেশ করান।');
      return;
    }
    if (!/^https?:\/\//i.test(normalizedUrl)) {
      normalizedUrl = `https://${normalizedUrl}`;
      setUrlInput(normalizedUrl);
    }

    setIsLoading(true);
    setProgress(15);
    setErrorMsg(null);
    setSuccessMsg(null);
    setResult(null);
    setAdminResult(null);
    setCustomAdminUrl('');
    setDownloadStates({});
    setActiveCategory('all');
    setSearchQuery('');
    setHostedLiveUrl(null);
    setActiveCodeFile(null);

    const timer = setInterval(() => {
      setProgress((prev) => (prev >= 88 ? prev : prev + 12));
    }, 200);

    try {
      const res = await fetch('/api/link-downloader/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalizedUrl }),
      });
      const data = await res.json();
      clearInterval(timer);
      setProgress(100);

      if (data.success && data.data) {
        setResult(data.data);
        setAdminResult(data.data.admin || null);
        if (data.data.admin?.adminUrl) {
          setCustomAdminUrl(data.data.admin.adminUrl);
        }
        if (data.data.primarySourceCode) {
          setActiveCodeFile({
            name: data.data.primaryFileName || 'index.html',
            url: data.data.targetUrl,
            code: data.data.primarySourceCode,
            sizeFormatted: data.data.primaryFileSizeFormatted,
            truncated: data.data.primarySourceTruncated,
          });
        }
        const adminNote =
          data.data.admin?.status === 'found'
            ? ` এবং এডমিন কোড (${data.data.admin.totalFiles}টি ফাইল)`
            : '';
        setSuccessMsg(`🎉 সাইট থেকে মোট ${data.data.totalFiles}টি ফাইল ও আসল কোড${adminNote} পাওয়া গেছে!`);
      } else {
        throw new Error(data.message || 'ফাইল ফেচ করতে সমস্যা হয়েছে।');
      }
    } catch (err: any) {
      clearInterval(timer);
      setProgress(0);
      setErrorMsg(`ত্রুটি: ${err.message || 'নেটওয়ার্ক সংযোগ ব্যর্থ'}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Scan custom Admin URL / path for authentic Admin Code
  const handleScanCustomAdmin = async () => {
    if (!result) return;
    const candidate = customAdminUrl.trim();
    if (!candidate) {
      setErrorMsg('অনুগ্রহ করে অ্যাডমিন প্যানেলের URL বা পাথ (যেমন /admin বা /admin.html) লিখুন।');
      return;
    }

    setIsScanningAdmin(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/link-downloader/scan-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteUrl: result.targetUrl,
          adminUrl: candidate,
        }),
      });
      const data = await res.json();
      if (data.data) {
        setAdminResult(data.data);
        if (data.data.status === 'found') {
          setSuccessMsg(data.data.message || '✅ আসল অ্যাডমিন কোড পাওয়া গেছে!');
        } else {
          setErrorMsg(data.data.message || 'অ্যাডমিন কোড পাওয়া যায়নি।');
        }
      } else {
        throw new Error(data.message || 'অ্যাডমিন কোড স্ক্যান করা যায়নি।');
      }
    } catch (err: any) {
      setErrorMsg(`অ্যাডমিন স্ক্যান ত্রুটি: ${err.message || 'নেটওয়ার্ক ত্রুটি'}`);
    } finally {
      setIsScanningAdmin(false);
    }
  };

  // Download ONLY Admin Code as 100% original ZIP
  const handleDownloadAdminZip = async () => {
    if (!adminResult || adminResult.files.length === 0) return;
    setIsDownloadingAdminZip(true);
    setErrorMsg(null);
    try {
      const hostName = (() => {
        try {
          return new URL(adminResult.adminUrl || result?.targetUrl || 'https://admin.local').hostname.replace(/^www\./, '');
        } catch {
          return 'admin';
        }
      })();
      const zipFileName = `${hostName}_admin_original_code.zip`;
      await downloadViaBlobSafe('/api/link-downloader/download-zip', zipFileName, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: adminResult.adminUrl,
          files: adminResult.files.map((f) => ({
            url: f.url,
            name: f.name,
            isPrimary: f.isPrimary,
            type: f.type,
          })),
          zipName: zipFileName,
          mode: 'raw',
        }),
      });
      setSuccessMsg('✅ ১০০% আসল এডমিন কোড ZIP সফলভাবে ডাউনলোড সম্পন্ন হয়েছে!');
    } catch (err: any) {
      setErrorMsg(`এডমিন ZIP ডাউনলোড ত্রুটি: ${err.message}`);
    } finally {
      setIsDownloadingAdminZip(false);
    }
  };

  // Download Combined Site Code + Admin Code together as ONE 100% original ZIP
  const handleDownloadCombinedZip = async () => {
    if (!result || result.files.length === 0) return;
    setIsDownloadingCombinedZip(true);
    setErrorMsg(null);
    try {
      const hostName = (() => {
        try {
          return new URL(result.targetUrl).hostname.replace(/^www\./, '');
        } catch {
          return 'website';
        }
      })();
      const hasAdmin = Boolean(adminResult?.status === 'found' && adminResult.files.length > 0);
      const zipFileName = `${hostName}_${hasAdmin ? 'site_and_admin_code' : 'site_original_code'}.zip`;

      await downloadViaBlobSafe('/api/link-downloader/download-combined-zip', zipFileName, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteTargetUrl: result.targetUrl,
          siteFiles: result.files.map((f) => ({
            url: f.url,
            name: f.name,
            isPrimary: f.isPrimary,
            type: f.type,
          })),
          adminTargetUrl: hasAdmin ? adminResult?.adminUrl : undefined,
          adminFiles: hasAdmin
            ? adminResult!.files.map((f) => ({
                url: f.url,
                name: f.name,
                isPrimary: f.isPrimary,
                type: f.type,
              }))
            : [],
          zipName: zipFileName,
          mode: 'raw',
        }),
      });
      setSuccessMsg(
        hasAdmin
          ? '🎉 সাইট কোড + এডমিন কোড (১০০% আসল) একসাথে ZIP ডাউনলোড সম্পন্ন হয়েছে!'
          : '🎉 সাইটের সব আসল কোড ও ফাইল একসাথে ZIP ডাউনলোড সম্পন্ন হয়েছে!'
      );
    } catch (err: any) {
      setErrorMsg(`একসাথে ডাউনলোডে ত্রুটি: ${err.message}`);
    } finally {
      setIsDownloadingCombinedZip(false);
    }
  };

  // 1. Download single file one by one via backend streaming proxy
  const downloadSingleFile = async (file: ExtractedSiteFile, rawOriginal = false) => {
    setDownloadStates((prev) => ({ ...prev, [file.id]: 'downloading' }));
    setErrorMsg(null);

    try {
      const proxyUrl = `/api/link-downloader/download-single?url=${encodeURIComponent(file.url)}&name=${encodeURIComponent(file.name)}${rawOriginal ? '&raw=1' : ''}`;
      await downloadViaBlobSafe(proxyUrl, file.name);

      setDownloadStates((prev) => ({ ...prev, [file.id]: 'completed' }));
      setSuccessMsg(`✅ "${file.name}" সফলভাবে ডাউনলোড সম্পন্ন হয়েছে!`);
    } catch (err: any) {
      setDownloadStates((prev) => ({ ...prev, [file.id]: 'error' }));
      setErrorMsg(`"${file.name}" ডাউনলোড করতে সমস্যা হয়েছে: ${err?.message || 'অজানা ত্রুটি'}`);
    }
  };

  // 2. Sequential "Download One by One" for all filtered files
  const downloadAllOneByOne = async () => {
    const listToDownload = filteredFiles;
    if (listToDownload.length === 0 || isBatchDownloading) return;

    batchCancelRef.current = false;
    setIsBatchDownloading(true);
    setBatchProgress({ current: 0, total: listToDownload.length });

    try {
      for (let i = 0; i < listToDownload.length; i++) {
        if (batchCancelRef.current) break;
        const item = listToDownload[i];
        setBatchProgress({ current: i + 1, total: listToDownload.length });
        await downloadSingleFile(item, isViewableCodeFile(item));
        if (i < listToDownload.length - 1 && !batchCancelRef.current) {
          await new Promise((r) => setTimeout(r, 500));
        }
      }
      if (!batchCancelRef.current) {
        setSuccessMsg('🎉 তালিকাভুক্ত সব ফাইল একটি একটি করে ডাউনলোড সম্পন্ন হয়েছে!');
      } else {
        setSuccessMsg('একটি একটি করে ডাউনলোড থামানো হয়েছে।');
      }
    } finally {
      setIsBatchDownloading(false);
    }
  };

  const stopBatchDownload = () => {
    batchCancelRef.current = true;
    setIsBatchDownloading(false);
  };

  // 3. Download All Files as ZIP (mode: 'hosting' or 'raw')
  const downloadAllAsZip = async (mode: 'hosting' | 'raw' = 'hosting') => {
    if (!result || result.files.length === 0) return;
    if (mode === 'raw') {
      setIsZippingRaw(true);
    } else {
      setIsZipping(true);
    }
    setErrorMsg(null);

    try {
      const hostName = (() => {
        try {
          return new URL(result.targetUrl).hostname.replace(/^www\./, '');
        } catch {
          return 'website';
        }
      })();
      const zipFileName = result.isHtml
        ? `${hostName}_${mode === 'raw' ? 'original_code' : 'hosting_ready'}.zip`
        : `${result.primaryFileName.replace(/\.[^/.]+$/, '')}_all_files.zip`;

      await downloadViaBlobSafe('/api/link-downloader/download-zip', zipFileName, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: result.targetUrl,
          files: result.files.map((f) => ({
            url: f.url,
            name: f.name,
            isPrimary: f.isPrimary,
            type: f.type,
          })),
          zipName: zipFileName,
          mode,
        }),
      });

      setSuccessMsg(
        mode === 'raw'
          ? '🎉 সাইটের আসল সোর্স কোড ZIP ডাউনলোড সম্পন্ন হয়েছে!'
          : '🎉 হোস্টিং-রেডি ZIP ডাউনলোড সম্পন্ন হয়েছে! এটি যেকোনো হোস্টিংয়ে আপলোড করলে সম্পূর্ণ সাইট দেখা যাবে।'
      );
    } catch (err: any) {
      setErrorMsg(`ZIP ডাউনলোডে ত্রুটি: ${err.message}`);
    } finally {
      setIsZipping(false);
      setIsZippingRaw(false);
    }
  };

  // View Original Source Code of any text/code file
  const handleViewCode = async (file: { name: string; url: string; isPrimary?: boolean }) => {
    if (file.isPrimary && result?.primarySourceCode) {
      setActiveCodeFile({
        name: file.name,
        url: file.url,
        code: result.primarySourceCode,
        sizeFormatted: result.primaryFileSizeFormatted,
        truncated: result.primarySourceTruncated,
      });
      setTimeout(() => {
        document.getElementById('original-code-viewer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
      return;
    }

    setIsLoadingCode(true);
    setErrorMsg(null);
    setTimeout(() => {
      document.getElementById('original-code-viewer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);

    try {
      const res = await fetch(`/api/link-downloader/view-code?url=${encodeURIComponent(file.url)}`);
      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        throw new Error(data.message || 'কোড লোড করা যায়নি');
      }
      setActiveCodeFile({
        name: file.name || data.data.fileName,
        url: file.url,
        code: data.data.code,
        sizeFormatted: data.data.sizeFormatted,
        truncated: data.data.truncated,
      });
      setTimeout(() => {
        document.getElementById('original-code-viewer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    } catch (err: any) {
      setErrorMsg(`কোড দেখতে সমস্যা: ${err.message}`);
    } finally {
      setIsLoadingCode(false);
    }
  };

  const handleDownloadActiveCodeFile = async () => {
    if (!activeCodeFile || isDownloadingActiveCode) return;
    setIsDownloadingActiveCode(true);
    setErrorMsg(null);
    try {
      if (activeCodeFile.code && !activeCodeFile.truncated) {
        const blob = new Blob([activeCodeFile.code], { type: 'text/plain;charset=utf-8' });
        triggerBlobDownload(blob, activeCodeFile.name);
        setSuccessMsg(`✅ "${activeCodeFile.name}" ডাউনলোড সম্পন্ন হয়েছে!`);
      } else {
        const proxyUrl = `/api/link-downloader/download-single?url=${encodeURIComponent(activeCodeFile.url)}&name=${encodeURIComponent(activeCodeFile.name)}&raw=1`;
        await downloadViaBlobSafe(proxyUrl, activeCodeFile.name);
        setSuccessMsg(`✅ "${activeCodeFile.name}" ডাউনলোড সম্পন্ন হয়েছে!`);
      }
    } catch (err: any) {
      setErrorMsg(`ফাইল ডাউনলোড ব্যর্থ: ${err?.message || 'অজানা ত্রুটি'}`);
    } finally {
      setIsDownloadingActiveCode(false);
    }
  };

  const isViewableCodeFile = (f: ExtractedSiteFile) => {
    const ext = (f.type || '').toLowerCase();
    return (
      f.category === 'code' ||
      ['html', 'htm', 'css', 'js', 'mjs', 'ts', 'json', 'xml', 'svg', 'txt', 'webmanifest', 'php', 'py', 'sh', 'sql'].includes(ext)
    );
  };

  // 4. One-Click Host Now on built-in Website Hosting
  const handleHostSiteNow = async () => {
    if (!result || result.files.length === 0) return;
    setIsHostingNow(true);
    setErrorMsg(null);
    setHostedLiveUrl(null);

    try {
      const res = await fetch('/api/link-downloader/host-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: result.targetUrl,
          files: result.files.map((f) => ({
            url: f.url,
            name: f.name,
            isPrimary: f.isPrimary,
            type: f.type,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        throw new Error(data.message || 'হোস্টিং করা যায়নি');
      }
      const rawLive = data.data.liveUrl || '';
      let finalLive = rawLive;
      try {
        const parsed = new URL(rawLive);
        if (!data.data.cloudflareUrl) {
          finalLive = `${window.location.origin}${parsed.pathname}`;
        }
      } catch {}
      setHostedLiveUrl(finalLive);
      setSuccessMsg('🚀 ওয়েবসাইটটি সফলভাবে লাইভ হোস্ট হয়েছে!');
    } catch (err: any) {
      setErrorMsg(`সরাসরি হোস্টিংয়ে ত্রুটি: ${err.message}`);
    } finally {
      setIsHostingNow(false);
    }
  };

  // Filtered list
  const filteredFiles = (result?.files || []).filter((f) => {
    const matchesCategory = activeCategory === 'all' || f.category === activeCategory;
    const matchesSearch =
      !searchQuery.trim() ||
      f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.url.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const getFileIcon = (category: string, ext: string) => {
    switch (category) {
      case 'image':
        return <ImageIcon className="w-5 h-5 text-cyan-400 shrink-0" />;
      case 'document':
        return <FileText className="w-5 h-5 text-rose-400 shrink-0" />;
      case 'archive':
        return <Archive className="w-5 h-5 text-amber-400 shrink-0" />;
      case 'media':
        return ext.includes('mp3') || ext.includes('wav') ? (
          <Music className="w-5 h-5 text-purple-400 shrink-0" />
        ) : (
          <Video className="w-5 h-5 text-blue-400 shrink-0" />
        );
      case 'code':
        return <FileCode className="w-5 h-5 text-emerald-400 shrink-0" />;
      default:
        return <FileCheck className="w-5 h-5 text-indigo-400 shrink-0" />;
    }
  };

  const copyUrl = async (text: string) => {
    const ok = await copyToClipboardSafe(text);
    if (ok) {
      setSuccessMsg('লিংক কপি করা হয়েছে!');
      setTimeout(() => setSuccessMsg(null), 2500);
    } else {
      setErrorMsg('কপি করা যায়নি, অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8 pb-16">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 border border-blue-500/30 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute -right-10 -bottom-10 w-56 h-56 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs font-bold mb-3">
              <Globe className="w-3.5 h-3.5" />
              <span>Website &amp; File Link Downloader</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              ওয়েবসাইট ও ফাইল লিংক ডাউনলোডার
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
              যেকোনো সাইটের লিংক দিন — মোট ফাইল একসাথে দেখা যাবে এবং প্রতিটি ফাইল একটি একটি করে আলাদাভাবে ডাউনলোড করা যাবে!
            </p>
          </div>
        </div>
      </div>

      {/* Main Input Form Card */}
      <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md space-y-4">
        <form onSubmit={handleFetchFiles} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-2 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-400" />
              <span>যেকোনো ওয়েবসাইট বা ফাইলের লিংক প্রবেশ করান (Website / File URL)</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <input
                  type="text"
                  inputMode="url"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com অথবা সরাসরি ফাইলের লিংক..."
                  className="w-full px-4 py-3.5 bg-slate-950 border border-slate-700 focus:border-blue-500 rounded-2xl text-sm text-white placeholder-slate-500 outline-none transition-all shadow-inner"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="flex items-center justify-center gap-2 px-8 py-3.5 rounded-2xl text-sm font-bold text-slate-950 bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400 hover:from-blue-300 hover:to-emerald-300 disabled:opacity-50 transition-all cursor-pointer shadow-xl shadow-cyan-500/20 whitespace-nowrap"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>ফাইল খোঁজা হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-5 h-5" />
                    <span>মোট ফাইল দেখুন</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Progress Bar */}
        {isLoading && (
          <div className="pt-2 space-y-2">
            <div className="flex justify-between text-xs text-slate-400 font-medium">
              <span>ওয়েবসাইট স্ক্যান ও ফাইল বিশ্লেষণ চলছে...</span>
              <span>{progress}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 transition-all duration-300 rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Notifications */}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-3 text-rose-300 text-xs sm:text-sm animate-fadeIn">
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-emerald-300 text-xs sm:text-sm animate-fadeIn">
            <CheckCircle className="w-5 h-5 shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>

      {/* Results Section */}
      {result && (
        <div className="space-y-6 animate-fadeIn">
          {/* 1. Prominent Total Files Summary Header Card */}
          <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-6">
              <div>
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                    <Layers className="w-7 h-7" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider block">
                      সাইটে প্রাপ্ত মোট ফাইল
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-black text-white">
                      মোট ফাইল: <span className="text-cyan-400">{result.totalFiles} টি</span>
                    </h2>
                  </div>
                </div>
                <p className="text-xs text-slate-400 mt-2 truncate max-w-xl" title={result.targetUrl}>
                  উৎস: <span className="text-slate-300 font-mono">{result.targetUrl}</span>
                </p>
              </div>

              {/* Master Actions */}
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                {/* Download One by One Sequentially / Stop */}
                {isBatchDownloading ? (
                  <button
                    type="button"
                    onClick={stopBatchDownload}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-bold text-rose-100 bg-rose-600/80 hover:bg-rose-500 border border-rose-400/50 transition-all cursor-pointer shadow-lg"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>থামান ({batchProgress.current}/{batchProgress.total})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={downloadAllOneByOne}
                    disabled={filteredFiles.length === 0}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-bold text-slate-950 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 disabled:opacity-50 transition-all cursor-pointer shadow-lg shadow-cyan-500/20"
                  >
                    <Play className="w-4 h-4 fill-slate-950" />
                    <span>একটি একটি করে ডাউনলোড শুরু</span>
                  </button>
                )}

                {/* Download All Files Together with 100% Original Unmodified Code */}
                <button
                  type="button"
                  onClick={() => downloadAllAsZip('raw')}
                  disabled={isZipping || isZippingRaw || result.files.length === 0}
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-bold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 transition-all cursor-pointer shadow-lg"
                >
                  {isZippingRaw ? <Loader2 className="w-4 h-4 animate-spin text-cyan-400" /> : <Code2 className="w-4 h-4 text-cyan-400" />}
                  <span>
                    {isZippingRaw
                      ? 'আসল কোড ZIP তৈরি হচ্ছে...'
                      : result.isHtml
                      ? `সব ${result.totalFiles}টি ফাইল (আসল কোড ZIP)`
                      : `সব ${result.totalFiles}টি ফাইল একসাথে (ZIP)`}
                  </span>
                </button>

                {/* Download Hosting-Ready ZIP with rewritten asset paths */}
                {result.isHtml && (
                  <button
                    type="button"
                    onClick={() => downloadAllAsZip('hosting')}
                    disabled={isZipping || isZippingRaw || result.files.length === 0}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-bold text-cyan-200 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 disabled:opacity-50 transition-all cursor-pointer shadow-lg"
                  >
                    {isZipping ? <Loader2 className="w-4 h-4 animate-spin text-cyan-300" /> : <Archive className="w-4 h-4 text-cyan-300" />}
                    <span>{isZipping ? 'তৈরি হচ্ছে...' : 'হোস্টিং-রেডি ZIP'}</span>
                  </button>
                )}

                {/* One-Click Host Now for HTML Sites */}
                {result.isHtml && (
                  <button
                    type="button"
                    onClick={handleHostSiteNow}
                    disabled={isHostingNow}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-xs sm:text-sm font-bold text-slate-950 bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 disabled:opacity-50 transition-all cursor-pointer shadow-lg shadow-emerald-500/20"
                  >
                    {isHostingNow ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
                    <span>{isHostingNow ? 'হোস্ট হচ্ছে...' : '১-ক্লিকে লাইভ হোস্ট করুন'}</span>
                  </button>
                )}
              </div>
            </div>

            {result.isHtml && (
              <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>
                  ✅ <strong className="text-white">আসল কোড ZIP</strong> ও আলাদা কোড ফাইলে সাইটের ১০০% আসল ও অপরিবর্তিত কোড পাওয়া যাবে; আর সরাসরি অন্য কোথাও আপলোড করতে চাইলে <strong className="text-white">হোস্টিং-রেডি ZIP</strong> ব্যবহার করুন।
                </span>
              </div>
            )}

            {hostedLiveUrl && (
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 shrink-0" />
                    <span>সাইটটি সফলভাবে হোস্ট হয়েছে!</span>
                  </div>
                  <p className="text-xs text-white font-mono truncate mt-1">{hostedLiveUrl}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboardSafe(hostedLiveUrl);
                      if (ok) {
                        setCopiedHosted(true);
                        setTimeout(() => setCopiedHosted(false), 2000);
                      } else {
                        setErrorMsg('কপি করা যায়নি, অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedHosted ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedHosted ? 'কপি হয়েছে' : 'কপি'}</span>
                  </button>
                  <a
                    href={hostedLiveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>লাইভ দেখুন</span>
                  </a>
                </div>
              </div>
            )}

            {/* Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeCategory === 'all'
                    ? 'bg-blue-500 text-white shadow-md'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                সব ফাইল ({result.categoryCounts.all})
              </button>
              {result.categoryCounts.image > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('image')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeCategory === 'image'
                      ? 'bg-cyan-500 text-slate-950 shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  🖼️ ছবি ({result.categoryCounts.image})
                </button>
              )}
              {result.categoryCounts.document > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('document')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeCategory === 'document'
                      ? 'bg-rose-500 text-white shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  📄 ডকুমেন্ট ({result.categoryCounts.document})
                </button>
              )}
              {result.categoryCounts.archive > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('archive')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeCategory === 'archive'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  📦 APK ও আর্কাইভ ({result.categoryCounts.archive})
                </button>
              )}
              {result.categoryCounts.media > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('media')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeCategory === 'media'
                      ? 'bg-purple-500 text-white shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  🎬 মিডিয়া ({result.categoryCounts.media})
                </button>
              )}
              {result.categoryCounts.code > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('code')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeCategory === 'code'
                      ? 'bg-emerald-500 text-slate-950 shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  💻 কোড ও স্ক্রিপ্ট ({result.categoryCounts.code})
                </button>
              )}
              {result.categoryCounts.other > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('other')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeCategory === 'other'
                      ? 'bg-indigo-500 text-white shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  🔤 ফন্ট ও অন্যান্য ({result.categoryCounts.other})
                </button>
              )}
            </div>

            {/* Search within extracted files */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ফাইলের নাম বা এক্সটেনশন দিয়ে খুঁজুন (যেমন: .png, .pdf, .apk, .css)..."
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none transition-all shadow-inner"
              />
            </div>
          </div>

          {/* 1B. Live Original Source Code Viewer */}
          {(activeCodeFile || isLoadingCode) && (
            <div
              id="original-code-viewer"
              className="rounded-3xl bg-slate-900/95 border border-cyan-500/30 p-5 sm:p-6 shadow-2xl backdrop-blur-md space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-400 shrink-0">
                    <Code2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-white truncate">
                        আসল সোর্স কোড: <span className="text-cyan-400 font-mono">{activeCodeFile?.name || 'লোড হচ্ছে...'}</span>
                      </h3>
                      {activeCodeFile?.sizeFormatted && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] text-slate-300 font-mono">
                          {activeCodeFile.sizeFormatted}
                        </span>
                      )}
                      {activeCodeFile?.code && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-[10px] text-emerald-300 font-mono">
                          {activeCodeFile.code.split('\n').length} লাইন
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      লিংক থেকে পাওয়া ১০০% আসল ও অপরিবর্তিত কোড (কপি করুন অথবা আসল ফাইল ডাউনলোড করুন)
                    </p>
                  </div>
                </div>

                {activeCodeFile && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyToClipboardSafe(activeCodeFile.code);
                        if (ok) {
                          setCopiedCode(true);
                          setSuccessMsg('✅ আসল সোর্স কোড ক্লিপবোর্ডে কপি হয়েছে!');
                          setTimeout(() => setCopiedCode(false), 2000);
                        } else {
                          setErrorMsg('কপি করা যায়নি, অনুগ্রহ করে কোড সিলেক্ট করে কপি করুন।');
                        }
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 transition-colors cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                      <span>{copiedCode ? 'কপি হয়েছে' : 'কোড কপি করুন'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadActiveCodeFile}
                      disabled={isDownloadingActiveCode}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 disabled:opacity-60 text-slate-950 text-xs font-bold transition-all shadow-md cursor-pointer"
                    >
                      {isDownloadingActiveCode ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{isDownloadingActiveCode ? 'নামছে...' : 'আসল ফাইল ডাউনলোড'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Quick switcher for available code files */}
              {result.files.filter(isViewableCodeFile).length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {result.files
                    .filter(isViewableCodeFile)
                    .slice(0, 10)
                    .map((cf) => {
                      const isSelected = activeCodeFile?.url === cf.url;
                      return (
                        <button
                          key={cf.id}
                          type="button"
                          onClick={() => handleViewCode(cf)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all cursor-pointer truncate max-w-[180px] ${
                            isSelected
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold'
                              : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                          }`}
                          title={cf.name}
                        >
                          {cf.name}
                        </button>
                      );
                    })}
                </div>
              )}

              {isLoadingCode ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-cyan-300">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>আসল কোড লোড হচ্ছে...</span>
                </div>
              ) : activeCodeFile ? (
                <div className="relative">
                  {activeCodeFile.truncated && (
                    <div className="mb-2 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200">
                      ফাইলটি বড় হওয়ায় প্রিভিউতে প্রথম অংশ দেখানো হয়েছে — সম্পূর্ণ কোড পেতে উপরের &ldquo;আসল ফাইল ডাউনলোড&rdquo; বাটনে ক্লিক করুন।
                    </div>
                  )}
                  <pre className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-[11px] sm:text-xs font-mono text-emerald-300 overflow-x-auto max-h-[420px] overflow-y-auto leading-relaxed whitespace-pre">
                    <code>{activeCodeFile.code}</code>
                  </pre>
                </div>
              ) : null}
            </div>
          )}

          {/* 2. Individual Files List Card */}
          <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  ফাইল তালিকা ({filteredFiles.length}টি ফাইল প্রদর্শিত)
                </h3>
                <p className="text-xs text-slate-400">প্রতিটি ফাইল আলাদাভাবে অথবা নিচ থেকে ১০০% আসল কোডসহ সব ফাইল একসাথে ডাউনলোড করুন</p>
              </div>
              <button
                type="button"
                onClick={() => downloadAllAsZip('raw')}
                disabled={isZipping || isZippingRaw || result.files.length === 0}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-slate-950 bg-gradient-to-r from-cyan-400 to-blue-400 hover:from-cyan-300 hover:to-blue-300 disabled:opacity-50 transition-all cursor-pointer shadow-md shrink-0"
              >
                {isZippingRaw ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-3.5 h-3.5" />}
                <span>
                  {isZippingRaw
                    ? 'আসল কোড ZIP হচ্ছে...'
                    : result.isHtml
                    ? `সব ${result.totalFiles}টি ফাইল (আসল কোড ZIP)`
                    : `সব ${result.totalFiles}টি ফাইল একসাথে (ZIP)`}
                </span>
              </button>
            </div>

            {filteredFiles.length === 0 ? (
              <div className="text-center py-12 text-slate-500 text-xs">
                কোনো ফাইল পাওয়া যায়নি।
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredFiles.map((file, idx) => {
                  const state = downloadStates[file.id];
                  return (
                    <div
                      key={file.id || idx}
                      className="p-3.5 sm:p-4 rounded-2xl bg-slate-950/80 border border-slate-800/80 hover:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all hover:bg-slate-950"
                    >
                      {/* Left: Icon + File Details */}
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 shrink-0">
                          {getFileIcon(file.category, file.type)}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-bold text-white truncate block" title={file.name}>
                              {file.name}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] font-mono text-cyan-300 uppercase shrink-0">
                              .{file.type}
                            </span>
                            {file.isPrimary && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-[10px] text-emerald-300 font-semibold shrink-0">
                                মূল ফাইল
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1 truncate">
                            <span className="truncate max-w-[280px] sm:max-w-md font-mono" title={file.url}>
                              {file.url}
                            </span>
                            {file.sizeFormatted && (
                              <span className="text-slate-400 shrink-0 font-medium">({file.sizeFormatted})</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                        {isViewableCodeFile(file) && (
                          <button
                            type="button"
                            onClick={() => handleViewCode(file)}
                            title="আসল কোড দেখুন"
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>কোড দেখুন</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => copyUrl(file.url)}
                          title="লিংক কপি করুন"
                          className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <a
                          href={file.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="ব্রাউজারে খুলুন"
                          className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-cyan-400 border border-slate-800 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                        {/* Direct Download Button */}
                        <button
                          type="button"
                          onClick={() => downloadSingleFile(file, isViewableCodeFile(file))}
                          disabled={state === 'downloading'}
                          className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md ${
                            state === 'completed'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : state === 'error'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : 'bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-slate-950 shadow-cyan-500/10'
                          }`}
                        >
                          {state === 'downloading' ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>ডাউনলোড হচ্ছে...</span>
                            </>
                          ) : state === 'completed' ? (
                            <>
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                              <span>ডাউনলোড সম্পন্ন</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              <span>ডাউনলোড</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Sticky/Summary Bulk Download Bar */}
            {result.files.length > 0 && (
              <div className="pt-5 mt-5 border-t border-slate-800 space-y-4">
                {(isZipping || isZippingRaw || isBatchDownloading || isDownloadingAdminZip || isDownloadingCombinedZip) && (
                  <div className="p-3.5 rounded-2xl bg-slate-950 border border-cyan-500/30 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-cyan-300">
                      <span>
                        {isBatchDownloading
                          ? `একটি একটি করে সব ফাইল ডাউনলোড চলছে (${batchProgress.current}/${batchProgress.total})...`
                          : isDownloadingCombinedZip
                          ? 'সাইট কোড ও এডমিন কোড একসাথে আসল ZIP তৈরি হচ্ছে...'
                          : isDownloadingAdminZip
                          ? 'আসল এডমিন কোড ZIP তৈরি হচ্ছে...'
                          : 'সাইটের মোট সব ফাইল একসাথে আসল কোড ZIP করা হচ্ছে...'}
                      </span>
                      {isBatchDownloading && batchProgress.total > 0 && (
                        <span>{Math.round((batchProgress.current / batchProgress.total) * 100)}%</span>
                      )}
                    </div>
                    <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden">
                      <div
                        className={`h-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 transition-all duration-300 ${
                          isBatchDownloading ? '' : 'animate-pulse w-3/4'
                        }`}
                        style={
                          isBatchDownloading && batchProgress.total > 0
                            ? { width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%` }
                            : undefined
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. নিচে: সাইট কোড এবং এডমিন কোড আলাদা সেকশন (১০০% আসল কোড) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* সাইট কোড (Site Code Card) */}
            <div className="rounded-3xl bg-slate-900/90 border border-blue-500/30 p-6 shadow-2xl backdrop-blur-md flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-white">সাইট কোড (Site Code)</h3>
                      <p className="text-[11px] text-slate-400">মূল ওয়েবসাইটের ১০০% আসল কোড ও ফাইল</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs font-bold shrink-0">
                    {result.totalFiles}টি ফাইল
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>মূল ফাইল:</span>
                    <span className="font-mono text-white font-semibold">{result.primaryFileName}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>ফাইল সাইজ:</span>
                    <span className="font-mono text-cyan-300">{result.primaryFileSizeFormatted}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>কোড ও স্ক্রিপ্ট:</span>
                    <span className="font-mono text-emerald-300">{result.categoryCounts.code}টি ফাইল</span>
                  </div>
                </div>

                {result.primarySourceCode ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-400">আসল সাইট কোড প্রিভিউ:</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCodeFile({
                            name: result.primaryFileName || 'index.html',
                            url: result.targetUrl,
                            code: result.primarySourceCode || '',
                            sizeFormatted: result.primaryFileSizeFormatted,
                            truncated: result.primarySourceTruncated,
                          });
                          document.getElementById('original-code-viewer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }}
                        className="text-[11px] font-bold text-cyan-400 hover:text-cyan-300 cursor-pointer flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>সম্পূর্ণ কোড দেখুন</span>
                      </button>
                    </div>
                    <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-40 overflow-y-auto whitespace-pre">
                      <code>{result.primarySourceCode.slice(0, 1800)}</code>
                    </pre>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
                    সরাসরি ফাইল ({result.primaryFileName}) ডাউনলোডের জন্য প্রস্তুত রয়েছে।
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => downloadAllAsZip('raw')}
                disabled={isZipping || isZippingRaw || isDownloadingCombinedZip || result.files.length === 0}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-bold text-white bg-blue-600/80 hover:bg-blue-500 border border-blue-400/40 disabled:opacity-50 transition-all cursor-pointer shadow-lg"
              >
                {isZippingRaw ? <Loader2 className="w-4 h-4 animate-spin" /> : <Code2 className="w-4 h-4" />}
                <span>{isZippingRaw ? 'সাইট কোড ZIP হচ্ছে...' : `শুধু সাইট কোড ডাউনলোড (আসল ZIP)`}</span>
              </button>
            </div>

            {/* এডমিন কোড (Admin Code Card) */}
            <div className="rounded-3xl bg-slate-900/90 border border-emerald-500/30 p-6 shadow-2xl backdrop-blur-md flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                      <Shield className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-white">এডমিন কোড (Admin Code)</h3>
                      <p className="text-[11px] text-slate-400">সাইটের অ্যাডমিন প্যানেলের ১০০% আসল কোড</p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 border ${
                      adminResult?.status === 'found'
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : adminResult?.status === 'protected'
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {adminResult?.status === 'found'
                      ? `${adminResult.totalFiles}টি ফাইল`
                      : adminResult?.status === 'protected'
                      ? 'সুরক্ষিত'
                      : 'খুঁজুন'}
                  </span>
                </div>

                {/* Custom Admin URL / Path Scanner */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={customAdminUrl}
                    onChange={(e) => setCustomAdminUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleScanCustomAdmin();
                      }
                    }}
                    placeholder="অ্যাডমিন লিংক দিন (যেমন /admin বা https://.../admin.html)"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-xs text-white placeholder-slate-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleScanCustomAdmin}
                    disabled={isScanningAdmin}
                    className="px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {isScanningAdmin ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>{isScanningAdmin ? 'খুঁজছে...' : 'এডমিন কোড খুঁজুন'}</span>
                  </button>
                </div>

                {/* Real Admin Detection Result */}
                {adminResult?.status === 'found' ? (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 flex items-center justify-between gap-2">
                      <span className="truncate font-mono" title={adminResult.adminUrl}>
                        {adminResult.adminUrl}
                      </span>
                      <span className="shrink-0 font-bold text-emerald-300">{adminResult.primaryFileSizeFormatted || ''}</span>
                    </div>

                    {adminResult.sourceCode && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-400">
                            আসল এডমিন কোড ({adminResult.primaryFileName}):
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await copyToClipboardSafe(adminResult.sourceCode || '');
                              if (ok) {
                                setCopiedAdminCode(true);
                                setSuccessMsg('✅ আসল এডমিন কোড কপি হয়েছে!');
                                setTimeout(() => setCopiedAdminCode(false), 2000);
                              }
                            }}
                            className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer flex items-center gap-1"
                          >
                            {copiedAdminCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedAdminCode ? 'কপি হয়েছে' : 'এডমিন কোড কপি'}</span>
                          </button>
                        </div>
                        <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-cyan-300 overflow-x-auto max-h-40 overflow-y-auto whitespace-pre">
                          <code>{adminResult.sourceCode.slice(0, 1800)}</code>
                        </pre>
                      </div>
                    )}

                    {/* Quick preview list of found admin files */}
                    {adminResult.files.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {adminResult.files.slice(0, 6).map((af) => (
                          <button
                            key={af.id}
                            type="button"
                            onClick={() => {
                              if (isViewableCodeFile(af)) {
                                handleViewCode(af);
                              } else {
                                downloadSingleFile(af, true);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-mono text-slate-300 cursor-pointer truncate max-w-[160px]"
                            title={af.url}
                          >
                            {af.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                      adminResult?.status === 'protected'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      {adminResult?.message ||
                        'যদি সাইটের আলাদা কোনো অ্যাডমিন লিংক থাকে, উপরের বক্সে দিয়ে “এডমিন কোড খুঁজুন” চাপুন। কোনো ভুয়া কোড দেখানো হয় না।'}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleDownloadAdminZip}
                disabled={isDownloadingAdminZip || isDownloadingCombinedZip || !adminResult || adminResult.files.length === 0}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-bold text-slate-950 bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 disabled:opacity-40 transition-all cursor-pointer shadow-lg"
              >
                {isDownloadingAdminZip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                <span>
                  {isDownloadingAdminZip
                    ? 'এডমিন কোড ZIP হচ্ছে...'
                    : adminResult?.files?.length
                    ? `শুধু এডমিন কোড ডাউনলোড (${adminResult.files.length}টি ফাইল ZIP)`
                    : 'প্রকাশ্য এডমিন কোড পাওয়া যায়নি'}
                </span>
              </button>
            </div>
          </div>

          {/* 4. সবচেয়ে নিচে: সাইট কোড + এডমিন কোড একসাথে ডাউনলোড প্যানেল */}
          <div className="rounded-3xl bg-gradient-to-r from-slate-950 via-blue-950/40 to-slate-950 border border-cyan-500/35 p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex items-start sm:items-center gap-4">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-blue-500/20 to-emerald-500/20 border border-cyan-500/30 text-cyan-300 shrink-0">
                  <Package className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
                    সাইট কোড + এডমিন কোড একসাথে ডাউনলোড করুন (১০০% আসল)
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1">
                    সাইট কোড ({result.totalFiles}টি ফাইল)
                    {adminResult?.status === 'found' && adminResult.files.length > 0
                      ? ` + এডমিন কোড (${adminResult.files.length}টি ফাইল)`
                      : ' (আলাদা এডমিন ফাইল যোগ করতে উপরের বক্সে এডমিন লিংক দিন)'}{' '}
                    — সবগুলো আসল ও অপরিবর্তিত কোড একসাথে ডাউনলোড হবে।
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadCombinedZip}
                  disabled={isDownloadingCombinedZip || isZippingRaw || isZipping || result.files.length === 0}
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-xs sm:text-sm font-black text-slate-950 bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400 hover:from-blue-300 hover:to-emerald-300 disabled:opacity-50 transition-all cursor-pointer shadow-xl shadow-cyan-500/25 whitespace-nowrap"
                >
                  {isDownloadingCombinedZip ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Package className="w-4 h-4" />
                  )}
                  <span>
                    {isDownloadingCombinedZip
                      ? 'একসাথে ZIP তৈরি হচ্ছে...'
                      : adminResult?.status === 'found' && adminResult.files.length > 0
                      ? 'সাইট কোড + এডমিন কোড একসাথে ডাউনলোড (ZIP)'
                      : `সব ${result.totalFiles}টি ফাইল একসাথে ডাউনলোড (আসল ZIP)`}
                  </span>
                </button>

                {result.isHtml && (
                  <button
                    type="button"
                    onClick={() => downloadAllAsZip('hosting')}
                    disabled={isZipping || isZippingRaw || isDownloadingCombinedZip || result.files.length === 0}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl text-xs font-bold text-cyan-200 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {isZipping ? (
                      <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                    ) : (
                      <Archive className="w-4 h-4 text-cyan-300" />
                    )}
                    <span>{isZipping ? 'তৈরি হচ্ছে...' : 'হোস্টিং-রেডি ZIP'}</span>
                  </button>
                )}

                {isBatchDownloading ? (
                  <button
                    type="button"
                    onClick={stopBatchDownload}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl text-xs font-bold text-rose-100 bg-rose-600/80 hover:bg-rose-500 border border-rose-400/50 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>থামান ({batchProgress.current}/{batchProgress.total})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={downloadAllOneByOne}
                    disabled={filteredFiles.length === 0}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl text-xs font-bold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-400" />
                    <span>আলাদা করে সব ডাউনলোড ({filteredFiles.length}টি)</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
