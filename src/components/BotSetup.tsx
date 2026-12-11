import React, { useState, useEffect } from 'react';
import {
  Bot,
  Key,
  CheckCircle,
  AlertTriangle,
  Copy,
  Check,
  ShieldCheck,
  ExternalLink,
  Terminal,
  RefreshCw,
  Zap,
  Layers,
  Sparkles,
  Globe,
  Link2,
  FileCode2,
} from 'lucide-react';
import { BotStatusResponse, SingleBotStatus } from '../types.ts';
import { copyToClipboardSafe } from '../utils/browserHelpers.ts';

type BotIdOption = 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6';

export const BotSetup: React.FC = () => {
  const [status, setStatus] = useState<BotStatusResponse | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<BotIdOption>('bot6');
  const [tokenInput, setTokenInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [copiedCommands, setCopiedCommands] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/bot/status');
      const data = await res.json();
      if (data.success) {
        setStatus(data.data);
      }
    } catch {}
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, []);

  const bot1: SingleBotStatus | undefined = status?.bot1;
  const bot2: SingleBotStatus | undefined = status?.bot2;
  const bot3: SingleBotStatus | undefined = status?.bot3;
  const bot4: SingleBotStatus | undefined = status?.bot4;
  const bot5: SingleBotStatus | undefined = status?.bot5;
  const bot6: SingleBotStatus | undefined = status?.bot6;

  const currentSelectedBot =
    selectedBotId === 'bot6'
      ? bot6
      : selectedBotId === 'bot5'
      ? bot5
      : selectedBotId === 'bot4'
      ? bot4
      : selectedBotId === 'bot3'
      ? bot3
      : selectedBotId === 'bot2'
      ? bot2
      : bot1;

  const botDisplayName = (id: BotIdOption) =>
    id === 'bot6'
      ? 'বট ৬ (AI MEDIA BOT)'
      : id === 'bot5'
      ? 'বট ৫ (AI PRO)'
      : id === 'bot4'
      ? 'বট ৪'
      : id === 'bot3'
      ? 'বট ৩'
      : id === 'bot2'
      ? 'বট ২'
      : 'বট ১';

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;

    setIsSaving(true);
    setSaveMsg(null);

    try {
      const res = await fetch('/api/bot/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: tokenInput.trim(),
          botId: selectedBotId,
        }),
      });
      const data = await res.json();

      if (data.success) {
        setSaveMsg({
          text: data.message || `${botDisplayName(selectedBotId)} সফলভাবে সংযুক্ত হয়েছে!`,
          isError: false,
        });
        setTokenInput('');
        fetchStatus();
      } else {
        setSaveMsg({ text: data.message || 'টোকেন সংরক্ষণ ব্যর্থ হয়েছে।', isError: true });
      }
    } catch (err: any) {
      setSaveMsg({ text: `সার্ভার ত্রুটি: ${err.message}`, isError: true });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePolling = async (enable: boolean, botId?: BotIdOption) => {
    try {
      setIsActionLoading(true);
      setSaveMsg(null);
      const res = await fetch('/api/bot/toggle-polling', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enable, botId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'বটের পোলিং পরিবর্তন করা যায়নি।');
      }
      setSaveMsg({
        text:
          data.message ||
          `${botId ? botDisplayName(botId) : 'সব বটের'} পোলিং ${enable ? 'চালু' : 'বন্ধ'} করা হয়েছে।`,
        isError: false,
      });
      await fetchStatus();
    } catch (err: any) {
      setSaveMsg({
        text: err?.message || 'বটের পোলিং পরিবর্তন করতে সমস্যা হয়েছে।',
        isError: true,
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleStartAllBots = async () => {
    try {
      setIsActionLoading(true);
      setSaveMsg(null);
      const res = await fetch('/api/bot/toggle-polling', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enable: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'সব বট চালু করা যায়নি।');
      }
      setSaveMsg({
        text: data.message || 'সক্রিয় সব বটের পোলিং চালু করা হয়েছে!',
        isError: false,
      });
      await fetchStatus();
    } catch (err: any) {
      setSaveMsg({
        text: err?.message || 'বট চালু করতে সমস্যা হয়েছে।',
        isError: true,
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const copyBotFatherCommands = async () => {
    const commandsText =
      selectedBotId === 'bot6'
        ? `start - AI Media Bot মেনু খুলুন\nv2a - Video to Audio (MP3) রূপান্তর\na2v - Audio to Video (MP4) রূপান্তর\nimg2link - Image to Direct Link তৈরি\napk2link - APK to Direct Download Link\nstatus - মিডিয়া বট স্ট্যাটাস ও হিস্ট্রি`
        : selectedBotId === 'bot5'
        ? `start - AI PRO (SAKIB AI) মেনু খুলুন\nwebsite - AI দিয়ে Website তৈরি করুন\napp - AI দিয়ে Android App ও APK তৈরি করুন\ncode - AI Code Writer ও Bug Fixer\nreset - নতুন AI চ্যাট সেশন শুরু করুন\nstatus - বট ৫ ও AI PRO স্ট্যাটাস দেখুন`
        : selectedBotId === 'bot4'
        ? `start - APK File to Code Downloader মেনু খুলুন\nhelp - APK Extract ও কোড দেখার নিয়মাবলী\nstatus - বট ৪ ও Extract স্ট্যাটাস দেখুন`
        : selectedBotId === 'bot3'
        ? `start - Website Upload & Link Maker মেনু খুলুন\nsites - আমার সব হোস্টেড ওয়েবসাইট দেখুন\nhelp - ওয়েবসাইট আপলোড ও লিংক তৈরি নির্দেশিকা\nstatus - বট ৩ ও হোস্টিং স্ট্যাটাস দেখুন`
        : `start - বট চালু করুন ও স্বাগতম বার্তা দেখুন\nhelp - ব্যবহারের নিয়মাবলী ও টিপস\nstatus - সিস্টেম ও বিল্ড স্ট্যাটাস দেখুন`;
    const copied = await copyToClipboardSafe(commandsText);
    if (copied) {
      setCopiedCommands(true);
      setTimeout(() => setCopiedCommands(false), 2000);
    } else {
      setSaveMsg({ text: 'কমান্ড কপি করা যায়নি, ম্যানুয়ালি কপি করুন।', isError: true });
    }
  };

  return (
    <div className="space-y-8">
      {/* Header with Quad-Bot Highlight */}
      <div className="border-b border-slate-800 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mb-2">
              <Layers className="w-3.5 h-3.5" />
              <span>পেন্টা বট ইঞ্জিন (Penta-Bot Engine: APK + Link + APK Code + AI PRO)</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              টেলিগ্রাম বট কনফিগারেশন ও ম্যানেজমেন্ট
            </h1>
            <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
              একসাথে <strong className="text-emerald-400">৫টি টেলিগ্রাম বট</strong> সমান্তরালভাবে চলবে: <strong className="text-emerald-300">বট ১ ও বট ২</strong> (APK Converter), <strong className="text-cyan-400">বট ৩</strong> (Website Upload & Link Maker), <strong className="text-purple-400">বট ৪</strong> (APK to Code) এবং নতুন <strong className="text-emerald-300">বট ৫ (🤖 SAKIB AI PRO)</strong>!
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStartAllBots}
              disabled={isActionLoading}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-xs font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              <Zap className="w-4 h-4" />
              <span>একসাথে সব বট চালু করুন</span>
            </button>
          </div>
        </div>

        {saveMsg && (
          <div
            className={`mt-4 p-3 rounded-xl text-xs flex items-center gap-2 border ${
              saveMsg.isError
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {saveMsg.isError ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{saveMsg.text}</span>
          </div>
        )}
      </div>

      {/* Penta-Bot Status Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {/* Card 1: Bot 1 */}
        <div
          onClick={() => setSelectedBotId('bot1')}
          className={`cursor-pointer transition-all rounded-xl p-5 border relative ${
            selectedBotId === 'bot1'
              ? 'bg-slate-900/90 border-emerald-500/60 shadow-lg ring-1 ring-emerald-500/30'
              : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center font-bold text-sm">
                ১
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ১ (APK Primary)</span>
                  {selectedBotId === 'bot1' && (
                    <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-normal">
                      নির্বাচিত
                    </span>
                  )}
                </h3>
                <span className="text-xs text-slate-400 font-mono">
                  {bot1?.botInfo?.username ? `@${bot1.botInfo.username}` : 'কনফিগার করা হয়নি'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 text-xs">
              {bot1?.isOnline ? (
                <span className="flex items-center gap-1.5 text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>সচল</span>
                </span>
              ) : bot1?.configured ? (
                <span className="flex items-center gap-1.5 text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  <span>বন্ধ</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-slate-400 text-xs bg-slate-800 px-2 py-0.5 rounded">
                  টোকেন দিন
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">পোলিং:</span>
              <span className="text-slate-200 font-mono text-[11px]">
                {bot1?.isPolling ? 'চলমান' : 'বন্ধ'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">মোট বিল্ড:</span>
              <span className="text-emerald-400 font-bold font-mono text-[11px]">
                {bot1?.totalBuilds || 0} টি
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">টোকেন:</span>
              <span className="text-slate-400 font-mono text-[10px] truncate block">
                {bot1?.tokenMasked || 'নাই'}
              </span>
            </div>
          </div>

          <div className="mt-3 pt-2 flex items-center justify-between">
            {bot1?.botInfo?.username ? (
              <a
                href={`https://t.me/${bot1.botInfo.username}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-emerald-400 hover:underline flex items-center gap-1 font-mono"
              >
                <span>বট চ্যাট ওপেন</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <span className="text-[11px] text-slate-500">APK Converter Bot</span>
            )}
            {bot1?.configured && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTogglePolling(!bot1?.isPolling, 'bot1');
                }}
                disabled={isActionLoading}
                className={`text-xs px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  bot1?.isPolling
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30'
                }`}
              >
                {bot1?.isPolling ? 'পোলিং বন্ধ' : 'পোলিং চালু'}
              </button>
            )}
          </div>
        </div>

        {/* Card 2: Bot 2 */}
        <div
          onClick={() => setSelectedBotId('bot2')}
          className={`cursor-pointer transition-all rounded-xl p-5 border relative ${
            selectedBotId === 'bot2'
              ? 'bg-slate-900/90 border-teal-500/60 shadow-lg ring-1 ring-teal-500/30'
              : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-teal-500/10 text-teal-400 border border-teal-500/20 flex items-center justify-center font-bold text-sm">
                ২
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ২ (APK Secondary)</span>
                  {selectedBotId === 'bot2' && (
                    <span className="text-[10px] px-1.5 py-0.2 bg-teal-500/20 text-teal-300 rounded font-normal">
                      নির্বাচিত
                    </span>
                  )}
                </h3>
                <span className="text-xs text-slate-400 font-mono">
                  {bot2?.botInfo?.username ? `@${bot2.botInfo.username}` : 'আরেকটি APK বট'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 text-xs">
              {bot2?.isOnline ? (
                <span className="flex items-center gap-1.5 text-teal-400 font-semibold bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
                  <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
                  <span>সচল</span>
                </span>
              ) : bot2?.configured ? (
                <span className="flex items-center gap-1.5 text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  <span>বন্ধ</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-slate-400 text-xs bg-slate-800 px-2 py-0.5 rounded">
                  টোকেন দিন
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">পোলিং:</span>
              <span className="text-slate-200 font-mono text-[11px]">
                {bot2?.isPolling ? 'চলমান' : 'বন্ধ'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">মোট বিল্ড:</span>
              <span className="text-teal-400 font-bold font-mono text-[11px]">
                {bot2?.totalBuilds || 0} টি
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">টোকেন:</span>
              <span className="text-slate-400 font-mono text-[10px] truncate block">
                {bot2?.tokenMasked || 'সেট করুন'}
              </span>
            </div>
          </div>

          <div className="mt-3 pt-2 flex items-center justify-between">
            {bot2?.botInfo?.username ? (
              <a
                href={`https://t.me/${bot2.botInfo.username}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-teal-400 hover:underline flex items-center gap-1 font-mono"
              >
                <span>বট চ্যাট ওপেন</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <span className="text-[11px] text-teal-400/80 font-medium">
                ২য় APK বটের টোকেন দিন
              </span>
            )}
            {bot2?.configured && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTogglePolling(!bot2?.isPolling, 'bot2');
                }}
                disabled={isActionLoading}
                className={`text-xs px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  bot2?.isPolling
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-teal-500/10 text-teal-300 hover:bg-teal-500/20 border border-teal-500/30'
                }`}
              >
                {bot2?.isPolling ? 'পোলিং বন্ধ' : 'পোলিং চালু'}
              </button>
            )}
          </div>
        </div>

        {/* Card 3: Bot 3 — Website Upload & Link Maker */}
        <div
          onClick={() => setSelectedBotId('bot3')}
          className={`cursor-pointer transition-all rounded-xl p-5 border relative ${
            selectedBotId === 'bot3'
              ? 'bg-slate-900/90 border-cyan-500/70 shadow-lg ring-1 ring-cyan-500/35'
              : 'bg-slate-900/50 border-cyan-500/25 hover:border-cyan-500/50'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 flex items-center justify-center font-bold text-sm">
                ৩
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ৩ (🌐 Link Maker)</span>
                  {selectedBotId === 'bot3' && (
                    <span className="text-[10px] px-1.5 py-0.2 bg-cyan-500/20 text-cyan-300 rounded font-normal">
                      নির্বাচিত
                    </span>
                  )}
                </h3>
                <span className="text-xs text-cyan-300/90 font-mono">
                  {bot3?.botInfo?.username ? `@${bot3.botInfo.username}` : 'Website Upload & Link Bot'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 text-xs">
              {bot3?.isOnline ? (
                <span className="flex items-center gap-1.5 text-cyan-400 font-semibold bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                  <span>সচল</span>
                </span>
              ) : bot3?.configured ? (
                <span className="flex items-center gap-1.5 text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  <span>বন্ধ</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-cyan-300 font-semibold bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
                  <Sparkles className="w-3 h-3" />
                  <span>টোকেন দিন</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">পোলিং:</span>
              <span className="text-slate-200 font-mono text-[11px]">
                {bot3?.isPolling ? 'চলমান' : 'বন্ধ'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">সাইট হোস্ট:</span>
              <span className="text-cyan-400 font-bold font-mono text-[11px]">
                {bot3?.totalBuilds || 0} টি
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">টোকেন:</span>
              <span className="text-slate-400 font-mono text-[10px] truncate block">
                {bot3?.tokenMasked || 'এখনই দিন'}
              </span>
            </div>
          </div>

          <div className="mt-3 pt-2 flex items-center justify-between">
            {bot3?.botInfo?.username ? (
              <a
                href={`https://t.me/${bot3.botInfo.username}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-cyan-400 hover:underline flex items-center gap-1 font-mono"
              >
                <span>বট ৩ ওপেন করুন</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <span className="text-[11px] text-cyan-400 font-medium">
                Website Upload & Link Make বাটনসহ বট
              </span>
            )}
            {bot3?.configured && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTogglePolling(!bot3?.isPolling, 'bot3');
                }}
                disabled={isActionLoading}
                className={`text-xs px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  bot3?.isPolling
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20 border border-cyan-500/30'
                }`}
              >
                {bot3?.isPolling ? 'পোলিং বন্ধ' : 'পোলিং চালু'}
              </button>
            )}
          </div>
        </div>

        {/* Card 4: Bot 4 — APK File to Code Downloader */}
        <div
          onClick={() => setSelectedBotId('bot4')}
          className={`cursor-pointer transition-all rounded-xl p-5 border relative ${
            selectedBotId === 'bot4'
              ? 'bg-slate-900/90 border-purple-500/70 shadow-lg ring-1 ring-purple-500/35'
              : 'bg-slate-900/50 border-purple-500/25 hover:border-purple-500/50'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-600/20 to-purple-600/30 text-purple-300 border border-purple-500/30 flex items-center justify-center font-bold text-sm">
                ৪
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ৪ (🧬 APK to Code)</span>
                  {selectedBotId === 'bot4' && (
                    <span className="text-[10px] px-1.5 py-0.2 bg-purple-500/20 text-purple-300 rounded font-normal">
                      নির্বাচিত
                    </span>
                  )}
                </h3>
                <span className="text-xs text-purple-300/90 font-mono">
                  {bot4?.botInfo?.username ? `@${bot4.botInfo.username}` : 'APK Code Extractor Bot'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 text-xs">
              {bot4?.isOnline ? (
                <span className="flex items-center gap-1.5 text-purple-300 font-semibold bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
                  <span>সচল</span>
                </span>
              ) : bot4?.configured ? (
                <span className="flex items-center gap-1.5 text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  <span>বন্ধ</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-purple-300 font-semibold bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                  <FileCode2 className="w-3 h-3" />
                  <span>টোকেন দিন</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">পোলিং:</span>
              <span className="text-slate-200 font-mono text-[11px]">
                {bot4?.isPolling ? 'চলমান' : 'বন্ধ'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Extract:</span>
              <span className="text-purple-300 font-bold font-mono text-[11px]">
                {bot4?.totalBuilds || 0} টি
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">টোকেন:</span>
              <span className="text-slate-400 font-mono text-[10px] truncate block">
                {bot4?.tokenMasked || 'এখনই দিন'}
              </span>
            </div>
          </div>

          <div className="mt-3 pt-2 flex items-center justify-between">
            {bot4?.botInfo?.username ? (
              <a
                href={`https://t.me/${bot4.botInfo.username}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-purple-300 hover:underline flex items-center gap-1 font-mono"
              >
                <span>বট ৪ ওপেন করুন</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <span className="text-[11px] text-purple-300 font-medium">
                APK File to Code বাটনসহ বট
              </span>
            )}
            {bot4?.configured && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTogglePolling(!bot4?.isPolling, 'bot4');
                }}
                disabled={isActionLoading}
                className={`text-xs px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  bot4?.isPolling
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-purple-500/10 text-purple-300 hover:bg-purple-500/20 border border-purple-500/30'
                }`}
              >
                {bot4?.isPolling ? 'পোলিং বন্ধ' : 'পোলিং চালু'}
              </button>
            )}
          </div>
        </div>

        {/* Card 5: Bot 5 — SAKIB AI PRO */}
        <div
          onClick={() => setSelectedBotId('bot5')}
          className={`cursor-pointer transition-all rounded-xl p-5 border relative ${
            selectedBotId === 'bot5'
              ? 'bg-slate-900/90 border-emerald-400/80 shadow-lg ring-1 ring-emerald-400/40'
              : 'bg-slate-900/50 border-emerald-500/25 hover:border-emerald-400/50'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-500/20 to-cyan-500/30 text-emerald-300 border border-emerald-500/30 flex items-center justify-center font-bold text-sm">
                ৫
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ৫ (🤖 AI PRO)</span>
                  {selectedBotId === 'bot5' && (
                    <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-normal">
                      নির্বাচিত
                    </span>
                  )}
                </h3>
                <span className="text-xs text-emerald-300/90 font-mono">
                  {bot5?.botInfo?.username ? `@${bot5.botInfo.username}` : 'SAKIB AI Bot'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 text-xs">
              {bot5?.isOnline ? (
                <span className="flex items-center gap-1.5 text-emerald-300 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>সচল</span>
                </span>
              ) : bot5?.configured ? (
                <span className="flex items-center gap-1.5 text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  <span>বন্ধ</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-emerald-300 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  <Sparkles className="w-3 h-3" />
                  <span>টোকেন দিন</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">পোলিং:</span>
              <span className="text-slate-200 font-mono text-[11px]">
                {bot5?.isPolling ? 'চলমান' : 'বন্ধ'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">AI টাস্ক:</span>
              <span className="text-emerald-300 font-bold font-mono text-[11px]">
                {bot5?.totalBuilds || 0} টি
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">টোকেন:</span>
              <span className="text-slate-400 font-mono text-[10px] truncate block">
                {bot5?.tokenMasked || 'এখনই দিন'}
              </span>
            </div>
          </div>

          <div className="mt-3 pt-2 flex items-center justify-between">
            {bot5?.botInfo?.username ? (
              <a
                href={`https://t.me/${bot5.botInfo.username}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-emerald-300 hover:underline flex items-center gap-1 font-mono"
              >
                <span>বট ৫ ওপেন করুন</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <span className="text-[11px] text-emerald-300 font-medium">
                Chat + Web + App APK Bot
              </span>
            )}
            {bot5?.configured && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTogglePolling(!bot5?.isPolling, 'bot5');
                }}
                disabled={isActionLoading}
                className={`text-xs px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  bot5?.isPolling
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30'
                }`}
              >
                {bot5?.isPolling ? 'পোলিং বন্ধ' : 'পোলিং চালু'}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Token Form & Selected Bot Details (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Bot Tab Switcher (5 tabs) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1.5 bg-slate-900 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setSelectedBotId('bot1')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedBotId === 'bot1'
                  ? 'bg-emerald-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">বট ১</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedBotId('bot2')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedBotId === 'bot2'
                  ? 'bg-teal-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">বট ২</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedBotId('bot3')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedBotId === 'bot3'
                  ? 'bg-cyan-500 text-slate-950 shadow-md'
                  : 'text-cyan-300/80 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">বট ৩</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedBotId('bot4')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedBotId === 'bot4'
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-md'
                  : 'text-purple-300/80 hover:text-white'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">বট ৪</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedBotId('bot5')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedBotId === 'bot5'
                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-md'
                  : 'text-emerald-300/80 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">বট ৫: AI</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedBotId('bot6')}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer col-span-2 sm:col-span-1 ${
                selectedBotId === 'bot6'
                  ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md'
                  : 'text-indigo-300/80 hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">বট ৬: Media</span>
            </button>
          </div>

          {/* Bot 6 Feature Highlights */}
          {selectedBotId === 'bot6' && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-600/15 to-purple-600/15 border border-indigo-500/35 space-y-2">
              <div className="flex items-center gap-2 text-indigo-200 text-xs font-bold">
                <Bot className="w-4 h-4 text-indigo-300" />
                <span>বট ৬-এ যা যা থাকবে (🤖 Telegram AI Bot — All-in-One AI Media Converter):</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                বট ৬ চালু করে টেলিগ্রামে <code className="text-indigo-300 font-mono">/start</code> চাপলেই নিচের সব বাটন ও মিডিয়া ফিচার সরাসরি বটের ভেতরে চলে আসবে:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px] text-indigo-200">
                <span className="bg-slate-950/70 border border-indigo-500/20 px-2.5 py-1.5 rounded-lg">🎬 Video to Audio (MP3)</span>
                <span className="bg-slate-950/70 border border-indigo-500/20 px-2.5 py-1.5 rounded-lg">🎵 Audio to Video (MP4)</span>
                <span className="bg-slate-950/70 border border-indigo-500/20 px-2.5 py-1.5 rounded-lg">🖼️ Image to Direct Link</span>
                <span className="bg-slate-950/70 border border-indigo-500/20 px-2.5 py-1.5 rounded-lg">📦 APK to Direct Download</span>
              </div>
            </div>
          )}

          {/* Bot 3 Feature Highlights */}
          {selectedBotId === 'bot3' && (
            <div className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/30 space-y-2">
              <div className="flex items-center gap-2 text-cyan-300 text-xs font-bold">
                <Link2 className="w-4 h-4" />
                <span>বট ৩-এ যা যা থাকবে (Website Upload & Link Make Bot):</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                বট ৩ চালু করে টেলিগ্রামে <code className="text-cyan-300 font-mono">/start</code> চাপলেই নিচের সব বাটন ও ফিচার সরাসরি বটের ভেতরে চলে আসবে:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-cyan-200">
                <span className="bg-slate-950/70 border border-cyan-500/20 px-2.5 py-1.5 rounded-lg">📤 সাইট আপলোড (.html/.zip)</span>
                <span className="bg-slate-950/70 border border-cyan-500/20 px-2.5 py-1.5 rounded-lg">📋 আমার সব ওয়েবসাইট</span>
                <span className="bg-slate-950/70 border border-cyan-500/20 px-2.5 py-1.5 rounded-lg">✏️ নাম / লিংক পাল্টান</span>
                <span className="bg-slate-950/70 border border-cyan-500/20 px-2.5 py-1.5 rounded-lg">🔗 Custom URL পাল্টান</span>
                <span className="bg-slate-950/70 border border-cyan-500/20 px-2.5 py-1.5 rounded-lg">⚡ Short Link তৈরি</span>
                <span className="bg-slate-950/70 border border-cyan-500/20 px-2.5 py-1.5 rounded-lg">🌐 ওয়েব পোর্টাল ওপেন</span>
              </div>
            </div>
          )}

          {/* Bot 4 Feature Highlights */}
          {selectedBotId === 'bot4' && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-blue-600/15 to-purple-600/15 border border-purple-500/35 space-y-2">
              <div className="flex items-center gap-2 text-purple-200 text-xs font-bold">
                <FileCode2 className="w-4 h-4 text-blue-300" />
                <span>বট ৪-এ যা যা থাকবে (APK File to Code Downloader Bot):</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                বট ৪ চালু করে টেলিগ্রামে <code className="text-purple-300 font-mono">/start</code> দিয়ে যেকোনো <code className="text-blue-300 font-mono">.apk</code> ফাইল পাঠালেই নিচের সব ফিচার সরাসরি বটের ভেতরে কাজ করবে:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-blue-100">
                <span className="bg-slate-950/70 border border-purple-500/25 px-2.5 py-1.5 rounded-lg">📤 APK ফাইল আপলোড</span>
                <span className="bg-slate-950/70 border border-purple-500/25 px-2.5 py-1.5 rounded-lg">📜 ডিকোড Manifest XML</span>
                <span className="bg-slate-950/70 border border-purple-500/25 px-2.5 py-1.5 rounded-lg">🧠 DEX ক্লাস ও স্ট্রিংস</span>
                <span className="bg-slate-950/70 border border-purple-500/25 px-2.5 py-1.5 rounded-lg">📂 ভেতরের ফাইল তালিকা</span>
                <span className="bg-slate-950/70 border border-purple-500/25 px-2.5 py-1.5 rounded-lg">📦 আসল নামসহ ZIP ডাউনলোড</span>
                <span className="bg-slate-950/70 border border-purple-500/25 px-2.5 py-1.5 rounded-lg">🔒 Read-Only কোড ভিউ</span>
              </div>
            </div>
          )}

          {/* Bot 5 Feature Highlights */}
          {selectedBotId === 'bot5' && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-500/15 to-cyan-500/15 border border-emerald-400/35 space-y-2">
              <div className="flex items-center gap-2 text-emerald-200 text-xs font-bold">
                <Sparkles className="w-4 h-4 text-emerald-300" />
                <span>বট ৫-এ যা যা থাকবে (🤖 SAKIB AI PRO Bot):</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                বট ৫ চালু করে টেলিগ্রামে <code className="text-emerald-300 font-mono">/start</code> চাপলেই ব্যবহারকারীরা চ্যাটের ভেতর থেকেই পূর্ণাঙ্গ AI প্ল্যাটফর্ম ব্যবহার করতে পারবেন:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-emerald-100">
                <span className="bg-slate-950/70 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg">💬 ChatGPT-এর মতো AI চ্যাট</span>
                <span className="bg-slate-950/70 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg">🌐 AI Website Builder + ZIP</span>
                <span className="bg-slate-950/70 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg">📱 Android App + আসল APK</span>
                <span className="bg-slate-950/70 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg">💻 Code Writer &amp; Bug Fix</span>
                <span className="bg-slate-950/70 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg">🖼️ ছবি/ফাইল বিশ্লেষণ</span>
                <span className="bg-slate-950/70 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg">🔄 বাংলা ও ইংরেজি সাপোর্ট</span>
              </div>
            </div>
          )}

          {/* Token Setup Form */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Key className="w-4 h-4 text-emerald-400" />
                <span>
                  {selectedBotId === 'bot5'
                    ? 'বট ৫ (🤖 SAKIB AI PRO)-এর টোকেন দিন'
                    : selectedBotId === 'bot4'
                    ? 'বট ৪ (🧬 APK File to Code Downloader)-এর টোকেন দিন'
                    : selectedBotId === 'bot3'
                    ? 'বট ৩ (🌐 Website Upload & Link Maker Bot)-এর টোকেন দিন'
                    : selectedBotId === 'bot2'
                    ? 'বট ২ (Secondary APK Bot)-এর টোকেন দিন'
                    : 'বট ১ (Primary APK Bot)-এর টোকেন দিন'}
                </span>
              </h2>
              <span className="text-[11px] font-mono text-slate-400">
                {selectedBotId === 'bot5'
                  ? 'ENV: BOT_TOKEN_5'
                  : selectedBotId === 'bot4'
                  ? 'ENV: BOT_TOKEN_4'
                  : selectedBotId === 'bot3'
                  ? 'ENV: BOT_TOKEN_3'
                  : selectedBotId === 'bot2'
                  ? 'ENV: BOT_TOKEN_2'
                  : 'ENV: BOT_TOKEN'}
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              {selectedBotId === 'bot5'
                ? 'আপনার ৫ম টেলিগ্রাম বটের API টোকেন এখানে দিন (আগের ৪টি বট থেকে আলাদা টোকেন)। সেভ করার সাথে সাথে এই বটে SAKIB AI PRO চ্যাট, Website Builder, Android App + আসল APK এবং Code Assistant চালু হয়ে যাবে!'
                : selectedBotId === 'bot4'
                ? 'আপনার ৪র্থ টেলিগ্রাম বটের API টোকেন এখানে দিন (আগের ৩টি বট থেকে আলাদা টোকেন)। সেভ করার সাথে সাথে এই বটে যেকোনো .apk ফাইল Extract করে DEX/XML/Manifest কোড ও ZIP দেওয়ার ফিচার চালু হয়ে যাবে!'
                : selectedBotId === 'bot3'
                ? 'আপনার ৩য় টেলিগ্রাম বটের API টোকেন এখানে দিন (বট ১ ও বট ২ থেকে আলাদা বট)। সেভ করার সাথে সাথে এই বটে Website Upload & Link Maker-এর সব বাটন ও লাইভ হোস্টিং চালু হয়ে যাবে!'
                : selectedBotId === 'bot2'
                ? 'আপনার দ্বিতীয় টেলিগ্রাম বটের আলাদা টোকেন প্রবেশ করান (বট ১-এর সাথে একই টোকেন দেবেন না)। টোকেন সেভ করার সাথে সাথে বট ২ কাজ শুরু করবে!'
                : 'প্রথম টেলিগ্রাম বটের API টোকেন পরিবর্তন বা আপডেট করতে নিচে নতুন টোকেন দিন।'}
            </p>

            <form onSubmit={handleSaveToken} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Telegram Bot API Token ({botDisplayName(selectedBotId)})
                </label>
                <div className="relative">
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={
                      currentSelectedBot?.tokenMasked
                        ? `বর্তমান: ${currentSelectedBot.tokenMasked}`
                        : '7123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ'
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-purple-500 transition-colors pr-20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 hover:text-slate-300 px-2 py-1 rounded"
                  >
                    {showToken ? 'লুকান' : 'দেখুন'}
                  </button>
                </div>
              </div>

              {saveMsg && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                    saveMsg.isError
                      ? 'bg-rose-500/10 border border-rose-500/20 text-rose-300'
                      : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {saveMsg.isError ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{saveMsg.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSaving || !tokenInput.trim()}
                className={`w-full py-2.5 px-4 font-bold text-xs rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                  selectedBotId === 'bot5'
                    ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950'
                    : selectedBotId === 'bot4'
                    ? 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white'
                    : selectedBotId === 'bot3'
                    ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                    : selectedBotId === 'bot2'
                    ? 'bg-teal-500 hover:bg-teal-400 text-slate-950'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>যাচাই ও সংযুক্ত হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>
                      {botDisplayName(selectedBotId)} টোকেন যাচাই ও লাইভ চালু করুন
                    </span>
                  </>
                )}
              </button>
            </form>

            {/* Security Guarantee Box */}
            <div className="p-3 bg-slate-950 rounded-lg border border-slate-800/80 text-[11px] text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>নিরাপত্তা সুরক্ষা নীতি (Penta-Bot Security Guarantee):</span>
              </div>
              <p>
                পাঁচটি বটের টোকেন সম্পূর্ণ নিরাপদভাবে শুধুমাত্র ব্যাকএন্ড সার্ভারের সুরক্ষিত মেমরিতে সংরক্ষিত থাকে। ব্রাউজার বা কোনো পাবলিক কোডে টোকেন কখনোই উন্মুক্ত হবে না।
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: BotFather Guide & Live Event Logs (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* BotFather Instructions */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Bot className="w-4 h-4 text-cyan-400" />
              <span>
                {selectedBotId === 'bot5'
                  ? '৫ম বট (SAKIB AI PRO) তৈরির নিয়ম (@BotFather)'
                  : selectedBotId === 'bot4'
                  ? '৪র্থ বট (APK to Code Downloader) তৈরির নিয়ম (@BotFather)'
                  : selectedBotId === 'bot3'
                  ? '৩য় বট (Website & Link Maker) তৈরির নিয়ম (@BotFather)'
                  : 'নতুন বট তৈরির সহজ নিয়ম (@BotFather)'}
              </span>
            </h2>

            <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
              <li>
                টেলিগ্রাম অ্যাপে <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="text-emerald-400 font-semibold underline">@BotFather</a> ওপেন করুন।
              </li>
              <li>
                চ্যাটে লিখুন: <code className="bg-slate-950 px-1 py-0.5 rounded text-emerald-400 font-mono">/newbot</code>
              </li>
              <li>
                বটের নাম দিন (যেমন:{' '}
                <span className="text-white">
                  {selectedBotId === 'bot5'
                    ? 'SAKIB AI PRO Bot'
                    : selectedBotId === 'bot4'
                    ? 'APK File to Code Downloader'
                    : selectedBotId === 'bot3'
                    ? 'Website Upload & Link Bot'
                    : 'APK Converter Bot 2'}
                </span>
                )।
              </li>
              <li>একটি ইউনিক ইউজারনেম দিন যার শেষে "bot" থাকবে।</li>
              <li>
                @BotFather যে HTTP API Token দেবে, তা কপি করে বাম পাশের <strong className="text-cyan-400">"{botDisplayName(selectedBotId)}"</strong> ফর্মে পেস্ট করুন।
              </li>
            </ol>

            {/* Bot Commands Quick Copy */}
            <div className="pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-slate-300">
                  BotFather-এ কমান্ড সেট করুন (/setcommands):
                </span>
                <button
                  type="button"
                  onClick={copyBotFatherCommands}
                  className="flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  {copiedCommands ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>কপি হয়েছে</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>কমান্ড কপি করুন</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono text-slate-300 overflow-x-auto leading-tight">
{selectedBotId === 'bot6'
  ? `start - AI Media Bot মেনু খুলুন
v2a - Video to Audio (MP3) রূপান্তর
a2v - Audio to Video (MP4) রূপান্তর
img2link - Image to Direct Link তৈরি
apk2link - APK to Direct Download Link
status - মিডিয়া বট স্ট্যাটাস ও হিস্ট্রি`
  : selectedBotId === 'bot5'
  ? `start - AI PRO (SAKIB AI) মেনু খুলুন
website - AI দিয়ে Website তৈরি করুন
app - AI দিয়ে Android App ও APK তৈরি করুন
code - AI Code Writer ও Bug Fixer
reset - নতুন AI চ্যাট সেশন শুরু করুন
status - বট ৫ ও AI PRO স্ট্যাটাস দেখুন`
  : selectedBotId === 'bot4'
  ? `start - APK File to Code Downloader মেনু খুলুন
help - APK Extract ও কোড দেখার নিয়মাবলী
status - বট ৪ ও Extract স্ট্যাটাস দেখুন`
  : selectedBotId === 'bot3'
  ? `start - Website Upload & Link Maker মেনু খুলুন
sites - আমার সব হোস্টেড ওয়েবসাইট দেখুন
help - ওয়েবসাইট আপলোড ও লিংক তৈরি নির্দেশিকা
status - বট ৩ ও হোস্টিং স্ট্যাটাস দেখুন`
  : `start - বট চালু করুন ও স্বাগতম বার্তা দেখুন
help - ব্যবহারের নিয়মাবলী ও টিপস
status - সিস্টেম ও বিল্ড স্ট্যাটাস দেখুন`}
              </pre>
            </div>
          </div>

          {/* Live Activity Logs */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <span>সব বটের লাইভ ইভেন্ট লগ</span>
              </h2>
              <span className="text-[10px] text-slate-500 font-mono">রিয়েল-টাইম</span>
            </div>

            <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 h-64 overflow-y-auto space-y-2 font-mono text-[11px]">
              {status?.recentLogs && status.recentLogs.length > 0 ? (
                status.recentLogs.map((log) => (
                  <div key={log.id} className="flex items-start gap-2 text-slate-300 leading-snug">
                    <span className="text-slate-500 shrink-0 tabular-nums">[{log.timestamp}]</span>
                    <span
                      className={`font-semibold shrink-0 ${
                        log.type === 'error'
                          ? 'text-rose-400'
                          : log.type === 'success'
                          ? 'text-emerald-400'
                          : log.type === 'warn'
                          ? 'text-amber-400'
                          : 'text-sky-400'
                      }`}
                    >
                      {log.type.toUpperCase()}:
                    </span>
                    <span className="text-slate-300 break-words">{log.message}</span>
                  </div>
                ))
              ) : (
                <p className="text-slate-500 text-center py-8">কোনো সাম্প্রতিক লগ রেকর্ড নেই।</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

