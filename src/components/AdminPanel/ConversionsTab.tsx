import React, { useState, useEffect } from 'react';
import {
  Package,
  Search,
  Download,
  Trash2,
  Upload,
  RefreshCw,
  ExternalLink,
  FileText,
  AlertCircle,
  CheckCircle,
  Folder,
  X,
  AlertTriangle,
} from 'lucide-react';
import { downloadViaBlobSafe } from '../../utils/browserHelpers.ts';

interface ConversionsTabProps {
  authToken: string;
}

export const ConversionsTab: React.FC<ConversionsTabProps> = ({ authToken }) => {
  const [conversions, setConversions] = useState<any[]>([]);
  const [serverFiles, setServerFiles] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'conversions' | 'files'>('conversions');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // In-app delete confirmation states (replaces window.confirm which fails on mobile WebViews)
  const [deleteConversionTarget, setDeleteConversionTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteFileTarget, setDeleteFileTarget] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const convRes = await fetch('/api/admin/conversions', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const convData = await convRes.json();
      if (convData.success) {
        setConversions(convData.data || []);
      }

      const filesRes = await fetch('/api/admin/files', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const filesData = await filesRes.json();
      if (filesData.success) {
        setServerFiles(filesData.data || []);
      }
    } catch (err: any) {
      showToast('error', `ডাটা লোড ত্রুটি: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [authToken]);

  const confirmDeleteConversion = async () => {
    if (!deleteConversionTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/admin/conversions/${deleteConversionTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', 'কনভার্সন সফলভাবে ডিলিট করা হয়েছে!');
        setDeleteConversionTarget(null);
        loadData();
      } else {
        throw new Error(data.message);
      }
    } catch (err: any) {
      showToast('error', `ডিলিট ব্যর্থ: ${err.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmDeleteServerFile = async () => {
    if (!deleteFileTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/admin/files/${encodeURIComponent(deleteFileTarget)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', 'ফাইল সফলভাবে ডিলিট করা হয়েছে!');
        setDeleteFileTarget(null);
        loadData();
      } else {
        throw new Error(data.message);
      }
    } catch (err: any) {
      showToast('error', `ফাইল ডিলিট ব্যর্থ: ${err.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/admin/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        body: formData,
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', `"${file.name}" সফলভাবে আপলোড হয়েছে!`);
        loadData();
      } else {
        throw new Error(data.message);
      }
    } catch (err: any) {
      showToast('error', `আপলোড ত্রুটি: ${err.message}`);
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleDownloadConversion = async (conv: any) => {
    if (downloadingId) return;
    setDownloadingId(conv.id);
    try {
      const safeName = conv.fileName || `${(conv.appName || 'app').replace(/\s+/g, '_')}.apk`;
      await downloadViaBlobSafe(`/api/download/${encodeURIComponent(conv.id)}`, safeName);
      showToast('success', 'APK ডাউনলোড শুরু হয়েছে!');
    } catch (err: any) {
      showToast('error', err?.message || 'APK ডাউনলোড করা যায়নি (মেয়াদ উত্তীর্ণ হতে পারে)।');
    } finally {
      setDownloadingId(null);
    }
  };

  const filteredConversions = conversions.filter(
    (c) =>
      c.appName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.siteUrl?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.fileName?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 border shadow-lg ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header with Sub-tabs and Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveSubTab('conversions')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeSubTab === 'conversions'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📦 APK কনভার্সন হিস্টোরি ({conversions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('files')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeSubTab === 'files'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📁 সার্ভার ফাইল ম্যানেজার ({serverFiles.length})
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {activeSubTab === 'files' && (
            <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-400 hover:bg-emerald-300 text-slate-950 transition-colors cursor-pointer shadow-sm">
              <Upload className="w-3.5 h-3.5" />
              <span>{isUploading ? 'আপলোড হচ্ছে...' : 'সার্ভারে ফাইল আপলোড'}</span>
              <input type="file" onChange={handleFileUpload} className="hidden" />
            </label>
          )}

          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
            title="রিফ্রেশ"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {activeSubTab === 'conversions' && (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
          {/* Search Bar */}
          <div className="p-4 border-b border-slate-800 flex items-center gap-3">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="অ্যাপের নাম বা ওয়েবসাইট লিংক দিয়ে খুঁজুন..."
                className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500"
              />
            </div>
            <span className="text-xs text-slate-400 font-mono shrink-0">
              মোট: {filteredConversions.length} টি
            </span>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">অ্যাপের নাম</th>
                  <th className="py-3 px-4">উৎস (URL / ফাইল)</th>
                  <th className="py-3 px-4">সাইজ</th>
                  <th className="py-3 px-4">ইউজার ID</th>
                  <th className="py-3 px-4">তারিখ ও সময়</th>
                  <th className="py-3 px-4 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {filteredConversions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      কোনো APK কনভার্সন রেকর্ড পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  filteredConversions.map((conv) => (
                    <tr key={conv.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-semibold text-white flex items-center gap-2">
                        <Package className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{conv.appName}</span>
                      </td>
                      <td className="py-3 px-4 max-w-xs truncate font-mono text-[11px] text-slate-400">
                        {conv.siteUrl ? (
                          <a
                            href={conv.siteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:text-emerald-400 flex items-center gap-1 truncate"
                          >
                            <span>{conv.siteUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span>{conv.fileName || 'ফাইল আপলোড'}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400">
                        {conv.fileSize ? `${(conv.fileSize / (1024 * 1024)).toFixed(1)} MB` : '৩.২ MB'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                        {conv.userId || 'Telegram'}
                      </td>
                      <td className="py-3 px-4 text-slate-400 text-[11px]">
                        {conv.createdAt ? new Date(conv.createdAt).toLocaleString('bn-BD') : 'আজ'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownloadConversion(conv)}
                            disabled={downloadingId === conv.id}
                            className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50 text-emerald-400 border border-emerald-500/20 transition-colors cursor-pointer"
                            title="APK ডাউনলোড করুন"
                          >
                            {downloadingId === conv.id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConversionTarget({ id: conv.id, name: conv.appName })}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors cursor-pointer"
                            title="রেকর্ড মুছুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {activeSubTab === 'files' && (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
          <div className="p-4 border-b border-slate-800 bg-slate-950/40 flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-300 text-xs font-semibold">
              <Folder className="w-4 h-4 text-emerald-400" />
              <span>সার্ভার ডিরেক্টরি: <code className="text-emerald-400 font-mono">/builds</code></span>
            </div>
            <span className="text-xs text-slate-500 font-mono">মোট ফাইল: {serverFiles.length} টি</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">ফাইলের নাম</th>
                  <th className="py-3 px-4">ফাইলের আকার</th>
                  <th className="py-3 px-4">আপলোডের সময়</th>
                  <th className="py-3 px-4 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {serverFiles.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-500">
                      কোনো ফাইল পাওয়া যায়নি। উপরের "সার্ভারে ফাইল আপলোড" বাটনে ক্লিক করে ফাইল আপলোড করতে পারেন।
                    </td>
                  </tr>
                ) : (
                  serverFiles.map((file) => (
                    <tr key={file.name} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono font-medium text-white flex items-center gap-2">
                        <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{file.name}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400">{file.sizeFormatted}</td>
                      <td className="py-3 px-4 text-slate-400 text-[11px]">
                        {new Date(file.mtime).toLocaleString('bn-BD')}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDeleteFileTarget(file.name)}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors cursor-pointer"
                            title="ফাইল মুছুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* Delete Conversion Confirmation Modal */}
      {deleteConversionTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">কনভার্সন রেকর্ড ও ফাইল মুছুন</h4>
                  <p className="text-xs text-slate-400">এই কাজটি অপূরণীয়</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConversionTarget(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              আপনি কি নিশ্চিতভাবে <strong className="text-white">"{deleteConversionTarget.name}"</strong> APK কনভার্সন রেকর্ড ও সংশ্লিষ্ট বিল্ড ফাইল মুছে ফেলতে চান?
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConversionTarget(null)}
                disabled={isDeleting}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition-colors"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={confirmDeleteConversion}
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

      {/* Delete Server File Confirmation Modal */}
      {deleteFileTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">সার্ভার ফাইল মুছুন</h4>
                  <p className="text-xs text-slate-400">স্থায়ীভাবে মুছে ফেলা হবে</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteFileTarget(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              আপনি কি নিশ্চিতভাবে সার্ভার থেকে <strong className="text-white font-mono">{deleteFileTarget}</strong> ফাইলটি সম্পূর্ণ মুছে ফেলতে চান?
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteFileTarget(null)}
                disabled={isDeleting}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition-colors"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={confirmDeleteServerFile}
                disabled={isDeleting}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/50 cursor-pointer transition-all disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeleting ? 'ডিলিট হচ্ছে...' : 'হ্যাঁ, ফাইল ডিলিট করুন'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
