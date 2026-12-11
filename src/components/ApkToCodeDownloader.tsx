import React, { useState, useRef, useMemo } from 'react';
import {
  Upload,
  FileCode2,
  Download,
  CheckCircle2,
  AlertCircle,
  Search,
  FolderOpen,
  FileText,
  Cpu,
  Shield,
  Copy,
  Check,
  Package,
  RefreshCw,
  Layers,
  Lock,
  Bot,
  Sparkles,
  ListChecks,
  Square,
} from 'lucide-react';
import { ApkExtractResponse, ExtractedApkFileItem } from '../types.ts';
import { copyToClipboardSafe, triggerBlobDownload } from '../utils/browserHelpers.ts';

type FileFilterCategory = 'all' | 'decoded' | 'manifest_xml' | 'dex' | 'code_assets' | 'other';

function formatBytesClient(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ApkToCodeDownloader: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);
  const batchCancelRef = useRef<boolean>(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isExtracting, setIsExtracting] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [downloadingEntryPath, setDownloadingEntryPath] = useState<string | null>(null);

  // One-by-one sequential download tracking state
  const [downloadedPaths, setDownloadedPaths] = useState<Record<string, boolean>>({});
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    currentFileName: string;
  }>({ current: 0, total: 0, currentFileName: '' });

  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [extractResult, setExtractResult] = useState<ApkExtractResponse | null>(null);

  // Code Viewer & File Tree state
  const [activeFilter, setActiveFilter] = useState<FileFilterCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntryPath, setSelectedEntryPath] = useState<string>('AndroidManifest.xml');
  const [viewerContent, setViewerContent] = useState<string>('');
  const [viewerIsBinary, setViewerIsBinary] = useState(false);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadFileContent = async (extractId: string, entry: ExtractedApkFileItem) => {
    setSelectedEntryPath(entry.path);
    setIsLoadingFile(true);
    setCopiedCode(false);

    try {
      const res = await fetch(
        `/api/apk-code/file/${encodeURIComponent(extractId)}?path=${encodeURIComponent(entry.path)}`
      );
      const data = await res.json();
      if (data.success) {
        setViewerIsBinary(Boolean(data.isBinary));
        setViewerContent(
          data.isBinary
            ? `// বাইনারি ফাইল: ${entry.path}\n// সাইজ: ${entry.sizeFormatted}\n// এই ফাইলটি দেখার জন্য নয়; পাশের ডাউনলোড বাটনে ক্লিক করে সংরক্ষণ করুন।`
            : data.content || ''
        );
      } else {
        setViewerIsBinary(false);
        setViewerContent(`// ফাইল লোড করা যায়নি: ${data.message || 'Unknown error'}`);
      }
    } catch (err: any) {
      setViewerIsBinary(false);
      setViewerContent(`// নেটওয়ার্ক ত্রুটি: ${err.message}`);
    } finally {
      setIsLoadingFile(false);
    }
  };

  const startExtractApk = (fileToExtract: File) => {
    if (!fileToExtract) return;

    // Cancel any ongoing sequential downloads or previous upload if APK is updated
    batchCancelRef.current = true;
    setIsBatchDownloading(false);
    setBatchProgress({ current: 0, total: 0, currentFileName: '' });
    setDownloadedPaths({});

    if (activeXhrRef.current) {
      try {
        activeXhrRef.current.abort();
      } catch {}
      activeXhrRef.current = null;
    }

    setIsExtracting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setProgress(12);
    setProgressLabel(`${fileToExtract.name} সার্ভারে আপলোড হচ্ছে...`);

    const formData = new FormData();
    formData.append('apk', fileToExtract);

    const xhr = new XMLHttpRequest();
    activeXhrRef.current = xhr;
    xhr.open('POST', '/api/apk-code/extract');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const uploadPct = Math.min(55, Math.max(15, Math.round((ev.loaded / ev.total) * 55)));
        setProgress(uploadPct);
        setProgressLabel(
          uploadPct < 55
            ? `আপলোড হচ্ছে (${uploadPct}%)...`
            : 'DEX, XML, Manifest ও মোট ফাইলগুলো Extract হচ্ছে...'
        );
      }
    };

    xhr.onload = () => {
      if (activeXhrRef.current === xhr) {
        activeXhrRef.current = null;
      }
      setProgress(92);
      setProgressLabel('মোট ফাইল তালিকা ও ডাউনলোড ZIP প্রস্তুত হচ্ছে...');
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && parsed.success && parsed.data) {
          const data: ApkExtractResponse = parsed.data;
          setProgress(100);
          setProgressLabel('সম্পন্ন!');
          setExtractResult(data);
          setSelectedEntryPath('AndroidManifest.xml');
          setViewerIsBinary(false);
          setViewerContent(data.manifestXml);
          setActiveFilter('all');
          setSearchQuery('');
          setDownloadedPaths({});
          setSuccessMsg(
            `সফলভাবে ${data.originalApkName} Extract সম্পন্ন হয়েছে! মোট ${data.totalFiles}টি ফাইল পাওয়া গেছে — আপনি এখন একটি একটি করে অথবা ZIP আকারে সব ডাউনলোড করতে পারবেন।`
          );
        } else {
          setErrorMsg(parsed.message || 'APK Extract করতে সমস্যা হয়েছে।');
          setProgress(0);
        }
      } catch {
        setErrorMsg('সার্ভার রেসপন্স পড়তে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
        setProgress(0);
      } finally {
        setIsExtracting(false);
      }
    };

    xhr.onerror = () => {
      if (activeXhrRef.current === xhr) {
        activeXhrRef.current = null;
      }
      setIsExtracting(false);
      setProgress(0);
      setErrorMsg('সার্ভারের সাথে সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন।');
    };

    xhr.onabort = () => {
      if (activeXhrRef.current === xhr) {
        activeXhrRef.current = null;
      }
    };

    xhr.send(formData);
  };

  const handleSelectApkFile = (file: File | null) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.apk')) {
      setErrorMsg('অসমর্থিত ফাইল! অনুগ্রহ করে শুধুমাত্র একটি বৈধ .apk ফাইল আপলোড করুন।');
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
    startExtractApk(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] || null;
    handleSelectApkFile(file);
  };

  const handleExtractApk = () => {
    if (!selectedFile || isExtracting) return;
    startExtractApk(selectedFile);
  };

  const fetchAndDownloadEntry = async (extractId: string, entry: ExtractedApkFileItem) => {
    const url = `/api/apk-code/file/${encodeURIComponent(extractId)}?path=${encodeURIComponent(
      entry.path
    )}&download=1`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new Error(errJson?.message || `${entry.name} ডাউনলোড করা যায়নি।`);
    }
    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      throw new Error(`${entry.name} ফাইলটি খালি পাওয়া গেছে।`);
    }
    const outName = entry.path.toLowerCase().endsWith('.dex')
      ? `${entry.name}_report.txt`
      : entry.name;
    triggerBlobDownload(blob, outName);
    setDownloadedPaths((prev) => ({ ...prev, [entry.path]: true }));
  };

  const handleDownloadZip = async () => {
    if (!extractResult || isDownloadingZip) return;
    setErrorMsg(null);
    setIsDownloadingZip(true);

    try {
      const res = await fetch(extractResult.zipDownloadUrl, {
        method: 'GET',
        cache: 'no-store',
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        let message = 'ZIP ফাইল ডাউনলোড করা যায়নি।';
        if (contentType.includes('application/json')) {
          const errJson = await res.json().catch(() => null);
          if (errJson?.message) message = errJson.message;
        }
        throw new Error(message);
      }

      if (contentType.includes('text/html')) {
        throw new Error('সার্ভার থেকে সঠিক ZIP ফাইল পাওয়া যায়নি। অনুগ্রহ করে APK আবার আপলোড করুন।');
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        throw new Error('ডাউনলোড করা ZIP ফাইলটি খালি। অনুগ্রহ করে আবার চেষ্টা করুন।');
      }

      triggerBlobDownload(blob, extractResult.zipFileName);
    } catch (err: any) {
      setErrorMsg(err?.message || 'ZIP ডাউনলোড করতে সমস্যা হয়েছে।');
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleDownloadSingleFile = async (entry: ExtractedApkFileItem) => {
    if (!extractResult || downloadingEntryPath || isBatchDownloading) return;
    setErrorMsg(null);
    setDownloadingEntryPath(entry.path);

    try {
      await fetchAndDownloadEntry(extractResult.id, entry);
    } catch (err: any) {
      setErrorMsg(err?.message || 'একক ফাইল ডাউনলোড করতে সমস্যা হয়েছে।');
    } finally {
      setDownloadingEntryPath(null);
    }
  };

  const filteredFiles = useMemo(() => {
    if (!extractResult) return [];
    const q = searchQuery.trim().toLowerCase();

    return extractResult.files.filter((file) => {
      if (q && !file.path.toLowerCase().includes(q)) return false;

      if (activeFilter === 'decoded') {
        return file.category === 'decoded';
      }
      if (activeFilter === 'manifest_xml') {
        return file.category === 'manifest' || file.category === 'xml';
      }
      if (activeFilter === 'dex') {
        return file.category === 'dex';
      }
      if (activeFilter === 'code_assets') {
        return file.category === 'code' || file.category === 'assets';
      }
      if (activeFilter === 'other') {
        return file.category === 'resources' || file.category === 'meta' || file.category === 'other';
      }
      return true;
    });
  }, [extractResult, activeFilter, searchQuery]);

  // Download filtered files OR all total files sequentially ONE BY ONE
  const handleSequentialDownloadAll = async (useAllTotalFiles = false) => {
    const targetList = useAllTotalFiles ? extractResult?.files || [] : filteredFiles;
    if (!extractResult || targetList.length === 0 || isBatchDownloading) return;
    setErrorMsg(null);
    batchCancelRef.current = false;
    setIsBatchDownloading(true);

    const queue = [...targetList];
    setBatchProgress({
      current: 0,
      total: queue.length,
      currentFileName: queue[0]?.name || '',
    });

    try {
      for (let i = 0; i < queue.length; i++) {
        if (batchCancelRef.current) break;

        const entry = queue[i];
        setDownloadingEntryPath(entry.path);
        setBatchProgress({
          current: i + 1,
          total: queue.length,
          currentFileName: entry.path,
        });

        try {
          await fetchAndDownloadEntry(extractResult.id, entry);
        } catch (err: any) {
          setErrorMsg(`ফাইল (${entry.name}) ডাউনলোডে ত্রুটি: ${err?.message || 'অজানা ত্রুটি'}`);
        }

        // Wait slightly between triggers so desktop & Android browsers process each file one-by-one without dropping
        if (i < queue.length - 1 && !batchCancelRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }
    } finally {
      setDownloadingEntryPath(null);
      setIsBatchDownloading(false);
    }
  };

  const handleStopSequentialDownload = () => {
    batchCancelRef.current = true;
    setIsBatchDownloading(false);
    setDownloadingEntryPath(null);
  };

  const handleCopyCode = async () => {
    if (!viewerContent) return;
    const copied = await copyToClipboardSafe(viewerContent);
    if (copied) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } else {
      setErrorMsg('কোড কপি করা যায়নি। অনুগ্রহ করে টেক্সট সিলেক্ট করে ম্যানুয়ালি কপি করুন।');
    }
  };

  const currentSelectedEntry = useMemo(() => {
    return extractResult?.files.find((f) => f.path === selectedEntryPath) || null;
  }, [extractResult, selectedEntryPath]);

  const downloadedCount = useMemo(() => Object.keys(downloadedPaths).length, [downloadedPaths]);

  const codeLines = useMemo(() => {
    const text = viewerContent || '';
    const split = text.split('\n');
    return split.slice(0, 1500);
  }, [viewerContent]);

  return (
    <div className="space-y-6">
      {/* Header Banner with Blue & Purple Gradient Accent */}
      <div className="relative overflow-hidden rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-7">
        <div className="absolute inset-0 bg-gradient-to-br from-blue-600/15 via-indigo-600/10 to-purple-600/20 pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
              <FileCode2 className="w-4 h-4 text-purple-400" />
              <span>Read-Only APK Decompiler &amp; Archive Extractor</span>
              <span aria-hidden="true">·</span>
              <span className="text-purple-300">Bot 4 Sync</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              APK File to Code Downloader
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              যেকোনো <code className="font-mono text-blue-300">.apk</code> ফাইল আপলোড বা আপডেট করলেই মোট ফাইলের সংখ্যা দেখাবে এবং{' '}
              <strong className="text-white">DEX, XML, Manifest, ডিকোড কোড ও Assets</strong> ফাইলগুলো{' '}
              <strong className="text-blue-300">একটি একটি করে</strong> অথবা একসাথে{' '}
              <strong className="text-purple-300">ZIP</strong> আকারে ডাউনলোড করতে পারবেন।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:via-indigo-500 hover:to-purple-500 text-white text-sm font-bold shadow-lg shadow-indigo-900/40 transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{selectedFile ? 'APK আপডেট করুন' : 'Upload APK'}</span>
            </button>

            {extractResult && (
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={isDownloadingZip}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-purple-900/40 transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
              >
                {isDownloadingZip ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{isDownloadingZip ? 'ZIP নামছে...' : 'Download ZIP'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Upload Dropzone & Action Controls */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <input
          ref={fileInputRef}
          type="file"
          accept=".apk,.APK,application/vnd.android.package-archive"
          onChange={(e) => {
            const file = e.target.files?.[0] || null;
            e.target.value = '';
            handleSelectApkFile(file);
          }}
          className="hidden"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed p-6 sm:p-8 text-center transition-all cursor-pointer ${
            isDragging
              ? 'border-purple-400 bg-purple-500/10'
              : selectedFile
              ? 'border-blue-500/50 bg-blue-500/5 hover:border-purple-400/70'
              : 'border-slate-700 bg-slate-950/60 hover:border-blue-500/60'
          }`}
        >
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600/25 to-purple-600/25 border border-indigo-500/30 flex items-center justify-center text-blue-300 mb-3">
            <Package className="w-7 h-7" />
          </div>

          {selectedFile ? (
            <div className="space-y-1">
              <p className="text-base font-bold text-white break-all">{selectedFile.name}</p>
              <p className="text-xs text-slate-400 font-mono tabular-nums">
                ফাইল সাইজ: {formatBytesClient(selectedFile.size)} ·{' '}
                {isExtracting
                  ? 'অটো Extract চলছে...'
                  : extractResult
                  ? `মোট ${extractResult.totalFiles}টি ফাইল Extract সম্পন্ন`
                  : 'প্রস্তুত Extract করার জন্য'}
              </p>
              <p className="text-xs text-blue-400 pt-1">
                নতুন বা আপডেটেড APK দিলে এখানে ক্লিক করুন — সাথে সাথেই মোট ফাইল দেখাবে ও ডাউনলোডের জন্য প্রস্তুত হবে
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="text-base font-bold text-white">
                এখানে আপনার <span className="text-blue-400">.apk</span> ফাইল টেনে ছাড়ুন অথবা ট্যাপ করুন
              </p>
              <p className="text-xs text-slate-400">
                সর্বোচ্চ ২৫০ MB পর্যন্ত যেকোনো Android APK ফাইল (আপলোড করলেই মোট ফাইল দেখাবে ও একটি একটি করে ডাউনলোড করা যাবে)
              </p>
            </div>
          )}
        </div>

        {/* Action Buttons Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[46px] px-4 py-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-100 text-sm font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4 text-blue-400" />
            <span>{selectedFile ? 'নতুন / আপডেট APK দিন' : 'Upload APK File'}</span>
          </button>

          <button
            type="button"
            onClick={handleExtractApk}
            disabled={!selectedFile || isExtracting}
            className="min-h-[46px] px-4 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:via-indigo-500 hover:to-purple-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold shadow-lg shadow-indigo-950/50 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            {isExtracting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Extracting APK...</span>
              </>
            ) : (
              <>
                <Layers className="w-4 h-4" />
                <span>{extractResult ? 'আবার Extract করুন' : 'Extract APK'}</span>
              </>
            )}
          </button>

          {extractResult ? (
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isDownloadingZip}
              className="min-h-[46px] px-4 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-purple-950/50 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {isDownloadingZip ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span className="truncate">
                {isDownloadingZip ? 'ZIP তৈরি হচ্ছে...' : `Download ZIP (${extractResult.zipFileName})`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="min-h-[46px] px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-500 text-sm font-semibold cursor-not-allowed flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download ZIP</span>
            </button>
          )}
        </div>

        {/* Real Progress Bar */}
        {(isExtracting || progress > 0) && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">{progressLabel || 'প্রসেসিং চলছে...'}</span>
              <span className="font-mono font-bold text-purple-300 tabular-nums">{progress}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Error Message */}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Success Message */}
        {successMsg && extractResult && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-emerald-300">কাজ সফলভাবে সম্পন্ন হয়েছে!</p>
                <p className="text-emerald-200/90 mt-0.5">{successMsg}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  isBatchDownloading
                    ? handleStopSequentialDownload()
                    : handleSequentialDownloadAll(false)
                }
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-emerald-400/40 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isBatchDownloading ? (
                  <>
                    <Square className="w-3.5 h-3.5 text-rose-400" />
                    <span>ডাউনলোড থামান ({batchProgress.current}/{batchProgress.total})</span>
                  </>
                ) : (
                  <>
                    <ListChecks className="w-3.5 h-3.5 text-emerald-400" />
                    <span>একটি একটি করে সব ডাউনলোড ({filteredFiles.length})</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={isDownloadingZip}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isDownloadingZip ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{extractResult.zipFileName} ডাউনলোড</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Extracted APK Info & Code Explorer */}
      {extractResult && (
        <div className="space-y-6">
          {/* APK Metadata & Total File Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
              <span className="text-xs text-slate-400">অ্যাপ ও ফাইল নাম</span>
              <p className="text-base font-bold text-white truncate">{extractResult.metadata.appName}</p>
              <p className="text-xs font-mono text-blue-300 truncate">{extractResult.originalApkName}</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
              <span className="text-xs text-slate-400">প্যাকেজ আইডি ও ভার্সন</span>
              <p className="text-sm font-mono font-bold text-purple-300 truncate">
                {extractResult.metadata.packageName}
              </p>
              <p className="text-xs font-mono text-slate-400 tabular-nums">
                v{extractResult.metadata.versionName} (Build {extractResult.metadata.versionCode}) · SDK {extractResult.metadata.minSdk}/{extractResult.metadata.targetSdk}
              </p>
            </div>

            <div className="bg-slate-900 border border-blue-500/30 rounded-xl p-4 space-y-1">
              <span className="text-xs text-blue-300 font-semibold">মোট ফাইল (Total Files)</span>
              <p className="text-xl font-extrabold text-white font-mono tabular-nums">
                {extractResult.totalFiles} টি ফাইল
              </p>
              <p className="text-xs text-slate-400 font-mono tabular-nums">
                APK: {extractResult.apkSizeFormatted} · ডিকোড: {extractResult.counts.decoded} · DEX: {extractResult.counts.dex} · XML: {extractResult.counts.xml + extractResult.counts.manifest}
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Read-Only ZIP আর্কাইভ</span>
                <Lock className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={isDownloadingZip}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isDownloadingZip ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span className="truncate">{extractResult.zipFileName} ({extractResult.zipSizeFormatted})</span>
              </button>
            </div>
          </div>

          {/* Interactive File Explorer + One-by-One File Downloader */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            {/* Total Files & Sequential One-by-One Download Bar */}
            <div className="px-4 py-3 border-b border-slate-800 bg-gradient-to-r from-blue-950/60 via-indigo-950/50 to-purple-950/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Sparkles className="w-4 h-4 text-purple-300 shrink-0" />
                <span className="font-bold text-white font-mono tabular-nums">
                  মোট ফাইল: {extractResult.totalFiles} টি
                </span>
                <span className="text-slate-400">|</span>
                <span className="text-blue-200">
                  বর্তমান তালিকায়: <strong className="text-white tabular-nums">{filteredFiles.length} টি</strong>
                </span>
                {downloadedCount > 0 && (
                  <>
                    <span className="text-slate-400">|</span>
                    <span className="text-emerald-300 font-semibold tabular-nums">
                      ডাউনলোড সম্পন্ন: {downloadedCount} / {extractResult.totalFiles}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isBatchDownloading ? (
                  <button
                    type="button"
                    onClick={handleStopSequentialDownload}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>ডাউনলোড থামান ({batchProgress.current}/{batchProgress.total})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSequentialDownloadAll(false)}
                    disabled={filteredFiles.length === 0}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    <span>একটি একটি করে সব ডাউনলোড ({filteredFiles.length} টি)</span>
                  </button>
                )}
              </div>
            </div>

            {/* Live Sequential One-by-One Progress Banner */}
            {isBatchDownloading && (
              <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/90 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-blue-200 font-medium truncate pr-4">
                    একটি একটি করে ডাউনলোড হচ্ছে ({batchProgress.current}/{batchProgress.total}):{' '}
                    <code className="font-mono text-purple-300">{batchProgress.currentFileName}</code>
                  </span>
                  <span className="font-mono font-bold text-emerald-300 tabular-nums shrink-0">
                    {batchProgress.total > 0
                      ? Math.round((batchProgress.current / batchProgress.total) * 100)
                      : 0}
                    %
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-900 border border-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-200"
                    style={{
                      width: `${
                        batchProgress.total > 0
                          ? Math.round((batchProgress.current / batchProgress.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Category Filter Toolbar */}
            <div className="p-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-slate-950/60">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as FileFilterCategory, label: `সব ফাইল (${extractResult.totalFiles})` },
                  {
                    id: 'decoded' as FileFilterCategory,
                    label: `ডিকোড করা কোড (${extractResult.counts.decoded})`,
                  },
                  {
                    id: 'manifest_xml' as FileFilterCategory,
                    label: `Manifest & XML (${extractResult.counts.manifest + extractResult.counts.xml})`,
                  },
                  { id: 'dex' as FileFilterCategory, label: `DEX (${extractResult.counts.dex})` },
                  {
                    id: 'code_assets' as FileFilterCategory,
                    label: `কোড ও Assets (${extractResult.counts.code + extractResult.counts.assets})`,
                  },
                  {
                    id: 'other' as FileFilterCategory,
                    label: `রিসোর্স ও অন্যান্য (${extractResult.counts.resources + extractResult.counts.meta + extractResult.counts.other})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveFilter(tab.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      activeFilter === tab.id
                        ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ফাইলের নাম খুঁজুন (যেমন: .java, .xml)"
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-purple-500 font-mono"
                />
              </div>
            </div>

            {/* Split Explorer & Code Pane */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left File List (Each file can be viewed OR downloaded individually one by one) */}
              <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-800 max-h-[460px] lg:max-h-[580px] overflow-y-auto divide-y divide-slate-800/60">
                {filteredFiles.length > 0 ? (
                  filteredFiles.map((file, idx) => {
                    const isSelected = selectedEntryPath === file.path;
                    const isDownloadingThis = downloadingEntryPath === file.path;
                    const isDownloaded = Boolean(downloadedPaths[file.path]);

                    return (
                      <div
                        key={file.path}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                          isSelected
                            ? 'bg-gradient-to-r from-blue-600/20 to-purple-600/20 text-white'
                            : 'hover:bg-slate-800/50 text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => loadFileContent(extractResult.id, file)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer py-1"
                        >
                          <span className="text-[11px] font-mono text-slate-500 w-6 shrink-0 tabular-nums">
                            {idx + 1}.
                          </span>
                          {file.isDex ? (
                            <Cpu className="w-4 h-4 text-purple-400 shrink-0" />
                          ) : file.category === 'decoded' ? (
                            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : file.category === 'manifest' || file.category === 'xml' ? (
                            <FileCode2 className="w-4 h-4 text-blue-400 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-mono font-semibold truncate">{file.path}</p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {file.sizeFormatted} · {file.category.toUpperCase()}
                              {file.isAxml ? ' · AXML' : ''}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadSingleFile(file);
                          }}
                          disabled={Boolean(downloadingEntryPath) || isBatchDownloading}
                          title={`${file.name} ডাউনলোড করুন`}
                          className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                            isDownloaded
                              ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                              : 'bg-slate-800 hover:bg-gradient-to-r hover:from-blue-600 hover:to-purple-600 text-slate-200 hover:text-white border border-slate-700'
                          } disabled:opacity-50`}
                        >
                          {isDownloadingThis ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-purple-300" />
                          ) : isDownloaded ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span className="hidden sm:inline">
                            {isDownloadingThis ? 'নামছে...' : isDownloaded ? 'হয়েছে' : 'ডাউনলোড'}
                          </span>
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center text-xs text-slate-500">
                    কোনো মিল থাকা ফাইল পাওয়া যায়নি।
                  </div>
                )}
              </div>

              {/* Right Code / File Viewer */}
              <div className="lg:col-span-7 flex flex-col bg-slate-950">
                <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-900/50">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderOpen className="w-4 h-4 text-blue-400 shrink-0" />
                    <span className="text-xs font-mono font-semibold text-white truncate">
                      {selectedEntryPath}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      (Read-Only View)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {!viewerIsBinary && viewerContent && (
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>কপি হয়েছে</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>কোড কপি</span>
                          </>
                        )}
                      </button>
                    )}

                    {currentSelectedEntry && (
                      <button
                        type="button"
                        onClick={() => handleDownloadSingleFile(currentSelectedEntry)}
                        disabled={Boolean(downloadingEntryPath) || isBatchDownloading}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-gradient-to-r from-blue-600/80 to-purple-600/80 hover:from-blue-500 hover:to-purple-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {downloadingEntryPath === currentSelectedEntry.path ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>এই ফাইল ডাউনলোড</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 overflow-auto max-h-[500px] font-mono text-xs leading-relaxed text-slate-200">
                  {isLoadingFile ? (
                    <div className="py-12 text-center text-slate-400 flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                      <span>কোড লোড হচ্ছে...</span>
                    </div>
                  ) : (
                    <table className="w-full border-collapse">
                      <tbody>
                        {codeLines.map((line, i) => (
                          <tr key={i} className="hover:bg-slate-900/70">
                            <td className="select-none pr-4 text-right text-slate-600 w-10 align-top tabular-nums">
                              {i + 1}
                            </td>
                            <td className="whitespace-pre-wrap break-all text-slate-200">
                              {line || ' '}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* DEX & Permissions Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* DEX Inspection Summary */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Cpu className="w-4 h-4 text-purple-400" />
                <span>DEX বাইনারি বিশ্লেষণ ({extractResult.dexSummaries.length} টি DEX ফাইল)</span>
              </div>
              {extractResult.dexSummaries.length > 0 ? (
                <div className="space-y-4">
                  {extractResult.dexSummaries.map((dex) => (
                    <div
                      key={dex.fileName}
                      className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-blue-300">{dex.fileName}</span>
                        <span className="font-mono text-slate-400 tabular-nums">
                          DEX v{dex.version} · {dex.fileSizeFormatted}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center bg-slate-900/80 p-2.5 rounded-lg text-xs font-mono tabular-nums">
                        <div>
                          <span className="block text-[10px] text-slate-500">Strings</span>
                          <span className="font-bold text-white">{dex.stringCount}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-500">Types</span>
                          <span className="font-bold text-white">{dex.typeCount}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-500">Methods</span>
                          <span className="font-bold text-purple-300">{dex.methodCount}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-500">Classes</span>
                          <span className="font-bold text-blue-300">{dex.classCount}</span>
                        </div>
                      </div>
                      {dex.sampleClasses.length > 0 && (
                        <div>
                          <p className="text-[11px] text-slate-400 mb-1">প্রধান ক্লাসসমূহ:</p>
                          <div className="max-h-28 overflow-y-auto text-[11px] font-mono text-slate-300 space-y-0.5">
                            {dex.sampleClasses.slice(0, 12).map((cls) => (
                              <div key={cls} className="truncate">
                                • {cls}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">এই APK ফাইলে কোনো classes.dex পাওয়া যায়নি।</p>
              )}
            </div>

            {/* Manifest Permissions & Activities */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Shield className="w-4 h-4 text-blue-400" />
                <span>AndroidManifest পারমিশন ও কম্পোনেন্ট</span>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-300 mb-1.5">
                    ব্যবহৃত পারমিশন ({extractResult.metadata.permissions.length} টি)
                  </p>
                  {extractResult.metadata.permissions.length > 0 ? (
                    <div className="max-h-36 overflow-y-auto space-y-1 bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs font-mono text-blue-200">
                      {extractResult.metadata.permissions.map((perm) => (
                        <div key={perm} className="truncate">
                          • {perm}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">কোনো বিশেষ পারমিশন ডিক্লেয়ার করা নেই।</p>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-300 mb-1.5">
                    Activities ({extractResult.metadata.activities.length} টি)
                  </p>
                  {extractResult.metadata.activities.length > 0 ? (
                    <div className="max-h-32 overflow-y-auto space-y-1 bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs font-mono text-purple-200">
                      {extractResult.metadata.activities.map((act) => (
                        <div key={act} className="truncate">
                          • {act}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">কোনো Activity তালিকাভুক্ত নেই।</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Final Bottom Card: Download All Total Files Together (লাস্টে মোট ফাইল একসাথে ডাউনলোড) */}
          <div className="relative overflow-hidden rounded-2xl bg-slate-900 border border-blue-500/40 p-5 sm:p-6">
            <div className="absolute inset-0 bg-gradient-to-r from-blue-600/15 via-indigo-600/10 to-purple-600/20 pointer-events-none" />
            <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                  <Package className="w-4 h-4 text-purple-400" />
                  <span>সম্পূর্ণ প্যাকেজ প্রস্তুত</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-emerald-300 tabular-nums">
                    মোট {extractResult.totalFiles} টি ফাইল
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-white">
                  মোট ফাইল একসাথে ডাউনলোড করুন ({extractResult.totalFiles} টি ফাইল)
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  মূল APK ফাইল ({extractResult.totalFiles - extractResult.counts.decoded} টি) + অতিরিক্ত ডিকোড করা কোড ফাইল (
                  {extractResult.counts.decoded} টি) সহ সব{' '}
                  <strong className="text-white">{extractResult.totalFiles}টি ফাইল</strong> একসাথে{' '}
                  <code className="font-mono text-purple-300">{extractResult.zipFileName}</code> ({extractResult.zipSizeFormatted}) হিসেবে ডাউনলোড করতে পারবেন।
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    isBatchDownloading
                      ? handleStopSequentialDownload()
                      : handleSequentialDownloadAll(true)
                  }
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {isBatchDownloading ? (
                    <>
                      <Square className="w-4 h-4 text-rose-400" />
                      <span>ডাউনলোড থামান ({batchProgress.current}/{batchProgress.total})</span>
                    </>
                  ) : (
                    <>
                      <ListChecks className="w-4 h-4 text-blue-400" />
                      <span>একটি একটি করে সব ({extractResult.totalFiles} টি)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadZip}
                  disabled={isDownloadingZip}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:via-indigo-500 hover:to-purple-500 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-indigo-950/60 flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  {isDownloadingZip ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isDownloadingZip
                      ? 'ZIP ডাউনলোড হচ্ছে...'
                      : `মোট ${extractResult.totalFiles} ফাইল একসাথে ডাউনলোড (ZIP)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bot 4 Info Card */}
      <div className="bg-slate-900/70 border border-purple-500/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600/20 to-purple-600/30 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">টেলিগ্রাম ৪ নং বট: APK File to Code Downloader</h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              এই ওয়েব বাটনের সব ফিচার এখন সরাসরি <strong className="text-purple-300">৪ নম্বর টেলিগ্রাম বটের</strong> ভেতরেও কাজ করবে!
              টেলিগ্রাম বটে যেকোনো <code className="text-blue-300 font-mono">.apk</code> পাঠালেই মোট ফাইল দেখাবে এবং প্রতিটি ফাইল{' '}
              <strong className="text-purple-300">একটি একটি করে</strong> অথবা সম্পূর্ণ <strong className="text-blue-300">ZIP</strong> আকারে ডাউনলোড করা যাবে।
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
