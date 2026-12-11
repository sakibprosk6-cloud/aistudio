import React, { useState } from 'react';
import { X, Smartphone, ExternalLink, Globe, Download, AlertCircle, RefreshCw } from 'lucide-react';
import { downloadViaBlobSafe } from '../utils/browserHelpers.ts';

interface PhonePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  appName: string;
  previewHtml: string;
  siteUrl?: string;
  downloadUrl?: string;
}

export const PhonePreviewModal: React.FC<PhonePreviewModalProps> = ({
  isOpen,
  onClose,
  appName,
  previewHtml,
  siteUrl,
  downloadUrl,
}) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (!isOpen) return null;

  const cleanUrl = siteUrl
    ? /^https?:\/\//i.test(siteUrl.trim())
      ? siteUrl.trim()
      : `https://${siteUrl.trim()}`
    : '';

  const isUrlApp = Boolean(cleanUrl && (!previewHtml || previewHtml.includes('<iframe')));

  const handleDownloadApk = async () => {
    if (!downloadUrl || isDownloading) return;
    setDownloadError(null);
    setIsDownloading(true);
    try {
      const safeName = `${(appName || 'app').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.apk`;
      await downloadViaBlobSafe(downloadUrl, safeName);
    } catch (err: any) {
      setDownloadError(err?.message || 'APK ডাউনলোড করা যায়নি।');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="relative flex flex-col items-center max-w-sm w-full">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-12 right-0 p-2 text-slate-400 hover:text-white rounded-full bg-slate-800/80 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Phone Frame */}
        <div className="w-[340px] h-[660px] bg-slate-900 rounded-[44px] p-3 shadow-2xl border-4 border-slate-700 flex flex-col relative overflow-hidden">
          {/* Top Notch / Camera & Speaker */}
          <div className="h-6 w-full flex items-center justify-center relative shrink-0">
            <div className="w-20 h-4 bg-slate-800 rounded-full flex items-center justify-center gap-2">
              <div className="w-2 h-2 rounded-full bg-slate-950"></div>
              <div className="w-8 h-1 rounded-full bg-slate-700"></div>
            </div>
          </div>

          {/* Android App Title Bar */}
          <div className="bg-slate-950 px-3 py-2 flex items-center justify-between text-xs text-slate-300 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-1.5 truncate">
              <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-semibold truncate">{appName || 'Android App'}</span>
            </div>
            <span className="text-[10px] text-emerald-400 font-mono">WebView App</span>
          </div>

          {/* WebView Screen Area */}
          <div className="flex-1 bg-slate-950 rounded-b-[24px] overflow-hidden relative flex flex-col">
            {isUrlApp ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 bg-gradient-to-b from-slate-900 to-slate-950 text-slate-100 overflow-y-auto">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-lg">
                  <Globe className="w-8 h-8 animate-pulse" />
                </div>

                <div className="space-y-1">
                  <h4 className="text-base font-bold text-white">{appName || 'Web App'}</h4>
                  <p className="text-xs font-mono text-cyan-300 break-all px-2">{cleanUrl}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] text-slate-300 text-left space-y-1.5 leading-relaxed">
                  <div className="flex items-start gap-1.5 text-amber-300 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>আইফ্রেম প্রিভিউ সীমাবদ্ধতা:</span>
                  </div>
                  <p className="text-slate-400">
                    আধুনিক ওয়েবসাইটগুলো ব্রাউজারের নিরাপত্তা নীতির কারণে (X-Frame-Options) থার্ড-পার্টি প্রিভিউ উইন্ডোতে সরাসরি লোড হতে দেয় না।
                  </p>
                  <p className="text-emerald-300 font-medium">
                    ✅ তবে আপনার তৈরি করা আসল APK ফাইলটি ফোনে ইনস্টল করলে কোনো সমস্যা ছাড়াই সরাসরি ফুল-স্ক্রিন ওয়েবসাইট ওপেন হবে!
                  </p>
                </div>

                {downloadError && (
                  <div className="w-full p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px]">
                    {downloadError}
                  </div>
                )}

                <div className="w-full space-y-2 pt-2">
                  <a
                    href={cleanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>ব্রাউজারে লাইভ খুলুন</span>
                  </a>

                  {downloadUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadApk}
                      disabled={isDownloading}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-2 border border-slate-700 transition-all cursor-pointer"
                    >
                      {isDownloading ? (
                        <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4 text-emerald-400" />
                      )}
                      <span>{isDownloading ? 'ডাউনলোড হচ্ছে...' : 'APK ফাইল ডাউনলোড'}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : previewHtml ? (
              <iframe
                title="WebView App Preview"
                srcDoc={previewHtml}
                className="w-full h-full border-0 bg-white"
                sandbox="allow-scripts allow-forms allow-same-origin"
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full p-6 text-center text-slate-500">
                <Smartphone className="w-12 h-12 mb-3 text-slate-400 opacity-60" />
                <p className="text-sm font-medium">কোনো প্রিভিউ ডেটা নেই</p>
                <p className="text-xs mt-1">ফাইল আপলোড করার পর প্রিভিউ দেখতে পারবেন।</p>
              </div>
            )}
          </div>

          {/* Android Navigation Bar */}
          <div className="h-8 flex items-center justify-center gap-8 shrink-0 bg-slate-900">
            <div className="w-3 h-3 border-2 border-slate-600 rounded-sm"></div>
            <div className="w-3 h-3 rounded-full border-2 border-slate-600"></div>
            <div className="w-3 h-3 border-r-2 border-b-2 border-slate-600 rotate-45 transform -translate-y-0.5"></div>
          </div>
        </div>
      </div>
    </div>
  );
};
