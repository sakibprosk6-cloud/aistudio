import React, { useState } from 'react';
import {
  Smartphone,
  Server,
  Cloud,
  Copy,
  Check,
  ShieldCheck,
  Download,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { copyToClipboardSafe, downloadViaBlobSafe } from '../utils/browserHelpers.ts';

export const DeployGuides: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<'termux' | 'railway' | 'vps'>('termux');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const copyToClipboard = async (text: string, id: string) => {
    const ok = await copyToClipboardSafe(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } else {
      setFeedbackError('কপি করা যায়নি। অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
    }
  };

  const handleDownloadProjectZip = async () => {
    if (isDownloadingZip) return;
    setFeedbackError(null);
    setIsDownloadingZip(true);
    try {
      await downloadViaBlobSafe('/api/project/export-zip', 'SKSAKIB16_WEBSITE.zip');
    } catch (err: any) {
      setFeedbackError(err?.message || 'ZIP ডাউনলোড করা যায়নি।');
    } finally {
      setIsDownloadingZip(false);
    }
  };

  return (
    <div className="space-y-8">
      {feedbackError && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{feedbackError}</span>
        </div>
      )}

      {/* Header */}
      <div className="border-b border-slate-800 pb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            ডেপ্লয়মেন্ট ও হোস্টিং গাইডলাইন
          </h1>
          <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
            এই সম্পূর্ণ প্রজেক্টটি কোনো কম্পিউটার ছাড়াই আপনার হাতের Android ফোন (Termux) অথবা Railway হোস্টিং-এ ২৪/৭ নিরবচ্ছিন্নভাবে চালানো সম্ভব।
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadProjectZip}
          disabled={isDownloadingZip}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-60 text-slate-950 text-xs font-bold rounded-xl shadow-lg transition-all shrink-0 cursor-pointer"
        >
          {isDownloadingZip ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>{isDownloadingZip ? 'ZIP নামছে...' : 'Download ZIP (SKSAKIB16_WEBSITE.zip)'}</span>
        </button>
      </div>

      {/* Hosting Platform Tabs */}
      <div className="flex border-b border-slate-800 gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab('termux')}
          className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-2 border-b-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'termux'
              ? 'bg-slate-900 text-emerald-400 border-emerald-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>১. Android ফোন (Termux)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('railway')}
          className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-2 border-b-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'railway'
              ? 'bg-slate-900 text-emerald-400 border-emerald-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Cloud className="w-4 h-4" />
          <span>২. Railway ক্লাউড হোস্টিং</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('vps')}
          className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors flex items-center gap-2 border-b-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'vps'
              ? 'bg-slate-900 text-emerald-400 border-emerald-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Server className="w-4 h-4" />
          <span>৩. VPS / Ubuntu সার্ভার</span>
        </button>
      </div>

      {/* Tab 1: Android Phone Termux Guide */}
      {activeSubTab === 'termux' && (
        <div className="space-y-6">
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Android ফোনে Termux দিয়ে ২৪/৭ বট চালু রাখার উপায়
                </h2>
                <p className="text-xs text-slate-400">
                  কোনো কম্পিউটার বা ল্যাপটপ ছাড়াই আপনার অ্যান্ড্রয়েড মোবাইল থেকেই বট চালাতে পারবেন।
                </p>
              </div>
            </div>

            <div className="space-y-4 pt-2 text-xs text-slate-300">
              <div className="space-y-2">
                <p className="font-semibold text-white">
                  ধাপ ১: Termux ইনস্টল করুন
                </p>
                <p className="text-slate-400">
                  F-Droid অথবা বিশ্বস্ত সোর্স থেকে <a href="https://f-droid.org/packages/com.termux/" target="_blank" rel="noreferrer" className="text-emerald-400 underline">Termux অ্যাপ</a> ডাউনলোড করে ফোনে ইনস্টল করুন।
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-white">
                    ধাপ ২: Node.js এবং Unzip ইনস্টল করুন
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard('pkg update -y && pkg install nodejs-lts unzip -y', 't1')
                    }
                    className="flex items-center gap-1 text-[11px] text-emerald-400 hover:underline cursor-pointer"
                  >
                    {copiedId === 't1' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>কমান্ড কপি করুন</span>
                  </button>
                </div>
                <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-[11px] text-emerald-300 overflow-x-auto">
pkg update -y && pkg install nodejs-lts unzip -y
                </pre>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-white">
                    ধাপ ৩: প্রজেক্ট ZIP আনজিপ এবং ডিপেন্ডেন্সি ইনস্টল করুন
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        'unzip /sdcard/Download/SKSAKIB16_WEBSITE.zip -d sksakib16-website && cd sksakib16-website && npm install',
                        't2'
                      )
                    }
                    className="flex items-center gap-1 text-[11px] text-emerald-400 hover:underline cursor-pointer"
                  >
                    {copiedId === 't2' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>কমান্ড কপি করুন</span>
                  </button>
                </div>
                <p className="text-slate-400 text-[11px]">
                  প্রথমে উপরের "Download ZIP" বাটন দিয়ে <code className="text-slate-300">SKSAKIB16_WEBSITE.zip</code> ডাউনলোড করে নিন:
                </p>
                <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-[11px] text-emerald-300 overflow-x-auto">
unzip /sdcard/Download/SKSAKIB16_WEBSITE.zip -d sksakib16-website
cd sksakib16-website
npm install
                </pre>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-white">
                    ধাপ ৪: আপনার Telegram Bot Token সেট করুন ও বট চালান
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        'export BOT_TOKEN="your_token_here"\ntermux-wake-lock\nnpm start',
                        't3'
                      )
                    }
                    className="flex items-center gap-1 text-[11px] text-emerald-400 hover:underline cursor-pointer"
                  >
                    {copiedId === 't3' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>কমান্ড কপি করুন</span>
                  </button>
                </div>
                <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-[11px] text-emerald-300 overflow-x-auto">
export BOT_TOKEN="7123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"
termux-wake-lock
npm start
                </pre>
              </div>

              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-300 text-xs">
                💡 <span className="font-semibold">টিপ:</span> <code className="font-mono">termux-wake-lock</code> কমান্ডের কারণে মোবাইল স্ক্রিন অফ থাকলেও প্রসেসটি বন্ধ হবে না এবং বট ২৪ ঘণ্টা চলবে!
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Railway Hosting Guide */}
      {activeSubTab === 'railway' && (
        <div className="space-y-6">
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Railway.app ক্লাউড হোস্টিংয়ে ডেপ্লয়মেন্ট
                </h2>
                <p className="text-xs text-slate-400">
                  বিনামূল্যে ক্লাউড কনটেইনারে ডেপ্লয় করে ২৪ ঘণ্টা নিশ্চিন্তে বট চালান।
                </p>
              </div>
            </div>

            <div className="space-y-4 pt-2 text-xs text-slate-300 leading-relaxed">
              <div className="space-y-1">
                <p className="font-semibold text-white">ধাপ ১: GitHub রিপোজিটরি তৈরি</p>
                <p className="text-slate-400">
                  ডাউনলোড করা প্রজেক্ট ZIP-এর ফাইলগুলো আপনার নিজস্ব GitHub রিপোজিটরিতে পুশ করুন। প্রজেক্টটিতে ইতিমধ্যে <code className="text-emerald-400 font-mono">railway.json</code> এবং <code className="text-emerald-400 font-mono">Dockerfile</code> প্রস্তুত রয়েছে।
                </p>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-white">ধাপ ২: Railway-তে ডিপ্লয়</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400">
                  <li><a href="https://railway.app" target="_blank" rel="noreferrer" className="text-emerald-400 underline">Railway.app</a>-এ গিয়ে লগইন করুন।</li>
                  <li>"New Project" এ ক্লিক করে "Deploy from GitHub repo" সিলেক্ট করুন।</li>
                  <li>আপনার রিপোজিটরিটি নির্বাচন করুন।</li>
                </ol>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-white">ধাপ ৩: এনভায়রনমেন্ট ভেরিয়েবল যোগ করুন</p>
                <p className="text-slate-400">
                  Railway ড্যাশবোর্ডে গিয়ে "Variables" ট্যাবে নিচের ভেরিয়েবলগুলো যোগ করুন:
                </p>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-[11px] space-y-1">
                  <p><span className="text-emerald-400">BOT_TOKEN</span> = 7123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ</p>
                  <p><span className="text-emerald-400">PORT</span> = 3000</p>
                </div>
              </div>

              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-300 text-xs">
                ✅ Railway স্বয়ংক্রিয়ভাবে <code className="font-mono">npm run build && npm start</code> রান করে আপনার টেলিগ্রাম বট লাইভ করে দেবে!
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: VPS / Ubuntu Guide */}
      {activeSubTab === 'vps' && (
        <div className="space-y-6">
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  VPS অথবা Ubuntu লিনাক্স সার্ভার সেটআপ
                </h2>
                <p className="text-xs text-slate-400">
                  PM2 অথবা Docker দিয়ে সার্ভারে ব্যাকগ্রাউন্ড সার্ভিস হিসেবে বট চালান।
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Docker রান কমান্ড:</span>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      'docker build -t apk-bot .\ndocker run -d --restart always -e BOT_TOKEN="your_token" -p 3000:3000 apk-bot',
                      'v1'
                    )
                  }
                  className="flex items-center gap-1 text-[11px] text-emerald-400 hover:underline cursor-pointer"
                >
                  {copiedId === 'v1' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>কপি করুন</span>
                </button>
              </div>

              <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg font-mono text-[11px] text-emerald-300 overflow-x-auto">
docker build -t apk-bot .
docker run -d --name apk-converter-bot --restart always -e BOT_TOKEN="your_token_here" -p 3000:3000 apk-bot
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Security Best Practices */}
      <div className="p-5 bg-slate-900/40 border border-slate-800 rounded-xl space-y-2 text-xs text-slate-400">
        <div className="flex items-center gap-2 text-white font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>নিরাপত্তা চেকপ্রটোকল:</span>
        </div>
        <ul className="list-disc list-inside space-y-1 text-slate-400">
          <li>কখনোই আপনার বটের আসল <code className="text-slate-300">BOT_TOKEN</code> পাবলিক GitHub রিপোজিটরিতে আপলোড করবেন না।</li>
          <li>প্রজেক্টের <code className="text-slate-300">.gitignore</code> ফাইল ইতোমধ্যে <code className="text-slate-300">.env</code> এবং বিল্ড ফোল্ডারগুলোকে প্রটেক্ট করে রেখেছে।</li>
          <li>যদি কোনো কারণে টোকেন ফাঁস হয়ে যায়, সাথে সাথে @BotFather-এ গিয়ে <code className="text-slate-300">/revoke</code> কমান্ড দিয়ে নতুন টোকেন সংগ্রহ করুন।</li>
        </ul>
      </div>
    </div>
  );
};
