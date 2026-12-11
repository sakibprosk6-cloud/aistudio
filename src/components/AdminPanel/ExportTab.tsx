import React, { useState } from 'react';
import {
  Download,
  FolderArchive,
  Cloud,
  Smartphone,
  Server,
  FileCode,
  Shield,
  Copy,
  Check,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import { copyToClipboardSafe, downloadViaBlobSafe } from '../../utils/browserHelpers.ts';

interface ExportTabProps {
  authToken: string;
}

export const ExportTab: React.FC<ExportTabProps> = ({ authToken }) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const copyToClipboard = async (text: string, id: string) => {
    const ok = await copyToClipboardSafe(text);
    if (ok) {
      setCopiedIndex(id);
      setTimeout(() => setCopiedIndex(null), 2500);
    } else {
      setDownloadError('কপি করা যায়নি। অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
    }
  };

  const handleDownloadAdminZip = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadViaBlobSafe('/api/admin/export-zip', 'telegram-bot-admin-panel.zip', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
    } catch (err: any) {
      setDownloadError(`ত্রুটি: ${err.message}`);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      {downloadError && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{downloadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            className="text-[11px] font-semibold text-rose-300 hover:text-white cursor-pointer"
          >
            বন্ধ করুন
          </button>
        </div>
      )}
      {/* Export Standalone Admin Panel Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/30 p-6 shadow-2xl">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <FolderArchive className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-white tracking-tight">
                স্বতন্ত্র Admin Panel Source Code ZIP এক্সপোর্ট
              </h3>
              <p className="text-xs text-slate-300 mt-1 max-w-xl leading-relaxed">
                এই কন্ট্রোল প্যানেলটির সম্পূর্ণ সোর্স কোড (Frontend, Backend, Firebase Rules, Dockerfile ও Deployment Guides) একটি আলাদা স্বতন্ত্র ZIP হিসেবে ডাউনলোড করুন।
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadAdminZip}
            disabled={isDownloading}
            className="w-full md:w-auto flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{isDownloading ? 'ZIP প্রস্তুত হচ্ছে...' : 'Admin Panel ZIP ডাউনলোড করুন'}</span>
          </button>
        </div>

        {/* Contents Checklist */}
        <div className="mt-6 pt-5 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-400">
          <span className="flex items-center gap-1.5 text-slate-300">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> React 19 Frontend
          </span>
          <span className="flex items-center gap-1.5 text-slate-300">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> Express Backend API
          </span>
          <span className="flex items-center gap-1.5 text-slate-300">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> Firebase Firestore
          </span>
          <span className="flex items-center gap-1.5 text-slate-300">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> Railway Ready .env
          </span>
        </div>
      </div>

      {/* Deployment Instructions Guides */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Guide 1: Railway */}
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 flex flex-col justify-between shadow-xl">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">Railway হোস্টিংয়ে ডেপ্লয় (সুপার সহজ)</h4>
                <p className="text-xs text-slate-400">২৪/৭ অনলাইন ও ফ্রি ক্লাউড হোস্টিং</p>
              </div>
            </div>

            <ol className="text-xs text-slate-300 space-y-2.5 list-decimal list-inside leading-relaxed">
              <li>ZIP ফাইলটি আনজিপ করে আপনার GitHub রিপোজিটরিতে আপলোড করুন।</li>
              <li>
                <a
                  href="https://railway.app"
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-400 underline"
                >
                  Railway.app
                </a>
                -এ গিয়ে <strong>New Project</strong> -&gt; <strong>Deploy from GitHub</strong> দিন।
              </li>
              <li>
                <strong>Variables</strong> সেকশনে গিয়ে ভেরিয়েবলগুলো যুক্ত করুন:
                <div className="mt-2 p-2.5 rounded-lg bg-slate-950 font-mono text-[11px] text-slate-300 space-y-1">
                  <div>BOT_TOKEN="আপনার_টেলিগ্রাম_টোকেন"</div>
                  <div>ADMIN_USERNAME="admin"</div>
                  <div>ADMIN_PASSWORD="আপনার_পছন্দমতো_পাসওয়ার্ড"</div>
                  <div>PORT=3000</div>
                </div>
              </li>
              <li>Railway স্বয়ংক্রিয়ভাবে বিল্ড করে একটি ফ্রি HTTPS ডোমেইন দেবে।</li>
            </ol>
          </div>
        </div>

        {/* Guide 2: Android Phone (Termux) */}
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 flex flex-col justify-between shadow-xl">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">Android ফোন দিয়ে চালানোর নিয়ম (Termux)</h4>
                <p className="text-xs text-slate-400">কম্পিউটার ছাড়াই ফোনে ২৪ ঘণ্টা রান রাখুন</p>
              </div>
            </div>

            <div className="text-xs text-slate-300 space-y-2.5 leading-relaxed">
              <p>১. ফোনে Termux অ্যাপ ওপেন করে নিচের কমান্ডটি পেস্ট করুন:</p>

              <div className="relative group">
                <pre className="p-3 rounded-xl bg-slate-950 font-mono text-[11px] text-emerald-400 overflow-x-auto">
{`pkg update -y && pkg install nodejs-lts git unzip -y
unzip telegram-bot-admin-panel.zip
cd telegram-bot-admin-panel
npm install
npm run dev`}
                </pre>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      'pkg update -y && pkg install nodejs-lts git unzip -y\nunzip telegram-bot-admin-panel.zip\ncd telegram-bot-admin-panel\nnpm install\nnpm run dev',
                      'termux'
                    )
                  }
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                >
                  {copiedIndex === 'termux' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <p>২. ব্রাউজারে গিয়ে লিখুন: <code className="text-emerald-400 bg-slate-950 px-1 py-0.5 rounded">http://localhost:3000</code></p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
