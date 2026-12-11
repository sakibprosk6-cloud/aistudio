import React from 'react';
import {
  Activity,
  Bot,
  Users,
  Package,
  HardDrive,
  Cpu,
  Play,
  Square,
  RotateCw,
  CheckCircle,
  AlertTriangle,
  ArrowUpRight,
  Globe,
  FileCode2,
  Download,
  Smartphone,
  Settings,
  Terminal,
  MessageSquare,
  BookOpen,
  Wrench,
  Sparkles,
  Mail,
  Wand2,
  Palette,
  Languages,
} from 'lucide-react';
import type { SiteLanguage } from '../../utils/siteLanguageEngine.ts';

interface OverviewTabProps {
  overviewData: any;
  onBotAction: (action: string, extra?: any) => Promise<{ success: boolean; message?: string } | void>;
  isActionLoading: boolean;
  onTabChange: (tab: string) => void;
  siteLanguage?: SiteLanguage;
  onLanguageChange?: (lang: SiteLanguage) => void;
  isChangingLang?: boolean;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  overviewData,
  onBotAction,
  isActionLoading,
  onTabChange,
  siteLanguage = 'bn',
  onLanguageChange,
  isChangingLang = false,
}) => {
  const bot = overviewData?.bot || {};
  const stats = overviewData?.stats || {};
  const config = overviewData?.config || {};
  const adminSettings = overviewData?.adminSettings || {};

  const isOnline = bot.isOnline;
  const mode = bot.mode || 'polling';

  const formatUptime = (seconds: number) => {
    if (!seconds) return '০ মিনিট';
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours > 0) return `${hours} ঘণ্টা ${mins} মিনিট`;
    return `${mins} মিনিট`;
  };

  const quickModules = [
    {
      id: 'color-system',
      title: '🎨 ৫০০টি রঙ — পুরো সাইট কালার',
      desc: '৫০০ বাংলা রঙ থেকে যেকোনো রঙ বেছে ১ ক্লিকে পুরো ওয়েবসাইটের রঙ পরিবর্তন করুন',
      icon: Palette,
      accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
    },
    {
      id: 'ai-site-editor',
      title: '✨ AI সাইট এডিটর ও নাম পরিবর্তন',
      desc: 'AI দিয়ে সাইটের নাম পাল্টান, থিম, অ্যানাউন্সমেন্ট, ফুটার ও নতুন সেকশন তৈরি করুন',
      icon: Wand2,
      accent: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/35',
    },
    {
      id: 'ai-pro-admin',
      title: 'AI PRO কন্ট্রোল ও মনিটরিং',
      desc: 'Gemini মডেল, Usage Limit, ইউজার ব্লক, প্রজেক্ট ও এরর মনিটরিং',
      icon: Sparkles,
      accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
    },
    {
      id: 'studio',
      title: 'APK স্টুডিও',
      desc: 'URL, HTML বা ZIP থেকে সরাসরি APK তৈরি করুন',
      icon: Smartphone,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    },
    {
      id: 'apk-code',
      title: 'APK to Code',
      desc: 'যেকোনো APK ডিকম্পাইল ও ফাইল ডাউনলোড করুন',
      icon: FileCode2,
      accent: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
    },
    {
      id: 'link-downloader',
      title: 'Link Downloader',
      desc: 'যেকোনো ওয়েবসাইট লিংকের সব ফাইল স্ক্যান ও ডাউনলোড',
      icon: Download,
      accent: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
    },
    {
      id: 'zip-customizer',
      title: 'আমার সাইট (ZIP আপডেট)',
      desc: 'ZIP আপলোড করে ডিজাইন, লোগো, ব্যাকগ্রাউন্ড ও Admin তৈরি',
      icon: Wrench,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    },
    {
      id: 'hosting',
      title: 'Website ও Link হোস্টিং',
      desc: 'HTML/ZIP হোস্ট, কাস্টম URL ও শর্ট লিংক তৈরি',
      icon: Globe,
      accent: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
    },
    {
      id: 'controls',
      title: 'বট পাওয়ার ও টোকেন',
      desc: '৫টি টেলিগ্রাম বট (APK + Link + Code + AI PRO) চালু/বন্ধ ও সেটআপ',
      icon: Bot,
      accent: 'text-teal-400 bg-teal-500/10 border-teal-500/20',
    },
    {
      id: 'simulator',
      title: 'বট সিমুলেটর',
      desc: 'ব্রাউজার থেকেই টেলিগ্রাম বট টেস্ট করুন',
      icon: MessageSquare,
      accent: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
    },
    {
      id: 'gmail-users',
      title: 'Gmail User List',
      desc: 'Registered Gmail ইউজার দেখা, Search, Block/Unblock ও Delete করুন',
      icon: Mail,
      accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    },
    {
      id: 'users',
      title: 'ইউজার ও ব্লক সিস্টেম',
      desc: 'সকল ইউজার লিস্ট দেখুন এবং Block / Unblock করুন',
      icon: Users,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    },
    {
      id: 'settings',
      title: 'সাইট ও অ্যাডমিন সেটিংস',
      desc: 'সাইটের নাম, লোগো, পাসওয়ার্ড ও OTP রিসেট',
      icon: Settings,
      accent: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
    },
    {
      id: 'logs',
      title: 'সিস্টেম লগ',
      desc: 'রিয়েল-টাইম সার্ভার ও বট ইভেন্ট লগ',
      icon: Terminal,
      accent: 'text-slate-300 bg-slate-500/10 border-slate-500/20',
    },
    {
      id: 'guides',
      title: 'ডেপ্লয় গাইড',
      desc: 'Termux, Railway ও Render হোস্টিং গাইড',
      icon: BookOpen,
      accent: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Website Language Switcher Card (বাংলা / ইংরেজি) */}
      {onLanguageChange && (
        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                ওয়েবসাইটের ভাষা (Website Language)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                বাংলা বা ইংরেজি বাটনে ক্লিক করলে পুরো ওয়েবসাইটের সব লেখা সেই ভাষায় পরিবর্তিত হবে
              </p>
            </div>
          </div>

          <div
            data-no-translate="true"
            className="flex items-center gap-2 shrink-0 w-full sm:w-auto"
          >
            <button
              type="button"
              disabled={isChangingLang}
              onClick={() => onLanguageChange('bn')}
              className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                siteLanguage === 'bn'
                  ? 'bg-emerald-400 border-emerald-300 text-slate-950 shadow-lg shadow-emerald-500/20'
                  : 'bg-slate-950 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              disabled={isChangingLang}
              onClick={() => onLanguageChange('en')}
              className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                siteLanguage === 'en'
                  ? 'bg-cyan-400 border-cyan-300 text-slate-950 shadow-lg shadow-cyan-500/20'
                  : 'bg-slate-950 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              ইংরেজি (English)
            </button>
          </div>
        </div>
      )}

      {/* Quick AI Site Editor Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-cyan-500/15 via-emerald-500/10 to-slate-900 border border-cyan-500/35 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/20 border border-cyan-400/35 text-cyan-300 shrink-0">
            <Wand2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              ✨ AI দিয়ে আপনার সাইট পরিবর্তন করুন ও প্রশ্ন করুন
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              AI-কে বাংলায় বললেই আপনার সাইটের নাম, থিম কালার, ব্যানার, ফুটার ও নতুন সেকশন তাৎক্ষণিক পরিবর্তন হয়ে যাবে এবং AI উত্তর দেবে।
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onTabChange('ai-site-editor')}
          className="px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer shrink-0 shadow-md shadow-cyan-500/20"
        >
          <Wand2 className="w-4 h-4" />
          <span>AI সাইট এডিটর খুলুন</span>
          <ArrowUpRight className="w-4 h-4" />
        </button>
      </div>

      {/* Bot Status Banner Card */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border border-slate-800 p-6 shadow-xl">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div
              className={`relative w-16 h-16 rounded-2xl flex items-center justify-center border ${
                isOnline
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
              }`}
            >
              <Bot className="w-8 h-8" />
              {isOnline && (
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500"></span>
                </span>
              )}
            </div>

            <div>
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-xl font-bold text-white tracking-tight">
                  {adminSettings.siteName || bot.botInfo?.first_name || config.botName || 'APK Converter Bot'}
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
                    isOnline
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                  {isOnline ? 'সচল (Online)' : 'বন্ধ (Offline)'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                <span>@{bot.botInfo?.username || 'apk62sakibot'}</span>
                {bot.bot2?.botInfo?.username && (
                  <>
                    <span>+</span>
                    <span className="text-teal-400 font-medium">@{bot.bot2.botInfo.username}</span>
                  </>
                )}
                {bot.bot3?.botInfo?.username && (
                  <>
                    <span>+</span>
                    <span className="text-cyan-400 font-medium">@{bot.bot3.botInfo.username} (Website/Link)</span>
                  </>
                )}
                {bot.bot4?.botInfo?.username && (
                  <>
                    <span>+</span>
                    <span className="text-purple-400 font-medium">@{bot.bot4.botInfo.username} (APK Code)</span>
                  </>
                )}
                {bot.bot5?.botInfo?.username && (
                  <>
                    <span>+</span>
                    <span className="text-emerald-300 font-medium">@{bot.bot5.botInfo.username} (AI PRO)</span>
                  </>
                )}
                {bot.bot6?.botInfo?.username && (
                  <>
                    <span>+</span>
                    <span className="text-indigo-400 font-medium">@{bot.bot6.botInfo.username} (AI Media)</span>
                  </>
                )}
                <span>•</span>
                <span className="font-mono text-slate-300">মোড: {mode.toUpperCase()}</span>
                <span>•</span>
                <span>আপটাইম: {formatUptime(bot.uptimeSeconds)}</span>
                {(bot.hexaMode || bot.pentaMode || bot.quadMode || bot.triMode || bot.dualMode) && (
                  <>
                    <span>•</span>
                    <span className="text-emerald-400 font-semibold">
                      Hexa-Bot ({bot.activeBotsCount || 1}/৬ সচল)
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Quick Action Controls */}
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            {isOnline ? (
              <button
                type="button"
                onClick={() => onBotAction('stop')}
                disabled={isActionLoading}
                className="flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-all cursor-pointer disabled:opacity-50"
              >
                <Square className="w-3.5 h-3.5" />
                <span>বট বন্ধ করুন</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onBotAction('start')}
                disabled={isActionLoading}
                className="flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 transition-all cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>বট চালু করুন</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onBotAction('restart')}
              disabled={isActionLoading}
              className="flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer disabled:opacity-50"
            >
              <RotateCw className={`w-3.5 h-3.5 ${bot.isRestarting || isActionLoading ? 'animate-spin' : ''}`} />
              <span>রিস্টার্ট</span>
            </button>
          </div>
        </div>

        {config.maintenanceMode && (
          <div className="mt-4 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>⚠️ মেইনটেন্যান্স মোড সক্রিয়: সাধারণ ইউজারদের জন্য সাময়িকভাবে বটটি স্থগিত রয়েছে।</span>
          </div>
        )}
      </div>

      {/* KPI Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Card 1: Total Users */}
        <div
          onClick={() => onTabChange('users')}
          className="rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 p-5 shadow-lg transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">মোট ইউজার</span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-white tracking-tight tabular-nums">
              {stats.totalUsers || 0}
            </span>
            <span className="text-xs text-blue-400 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              বিস্তারিত <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            ব্লক করা ইউজার: <span className="text-rose-400 font-semibold">{stats.blockedUsers || 0}</span> জন
          </p>
        </div>

        {/* Card 2: Total APK Conversions */}
        <div
          onClick={() => onTabChange('conversions')}
          className="rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 p-5 shadow-lg transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">মোট APK তৈরি</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-white tracking-tight tabular-nums">
              {bot.totalBuilds || stats.totalConversions || 0}
            </span>
            <span className="text-xs text-emerald-400 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              ফাইল দেখুন <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">বট ও স্টুডিও উভয় মাধ্যম থেকে</p>
        </div>

        {/* Card 3: Hosted Websites */}
        <div
          onClick={() => onTabChange('hosting')}
          className="rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 p-5 shadow-lg transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">হোস্টেড ওয়েবসাইট</span>
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400">
              <Globe className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-white tracking-tight tabular-nums">
              {stats.totalHostedSites || 0}
            </span>
            <span className="text-xs text-cyan-400 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              ম্যানেজ করুন <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            মোট ভিজিট: <span className="text-cyan-300 font-semibold">{stats.totalHostedVisits || 0}</span> বার
          </p>
        </div>

        {/* Card 4: APK Code Extracts */}
        <div
          onClick={() => onTabChange('apk-code')}
          className="rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-purple-500/40 p-5 shadow-lg transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">APK ডিকম্পাইল সেশন</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400">
              <FileCode2 className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-white tracking-tight tabular-nums">
              {stats.totalApkExtracts || 0}
            </span>
            <span className="text-xs text-purple-400 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              খুলুন <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">APK থেকে সোর্স ও XML Extract</p>
        </div>

        {/* Card 5: Memory Usage */}
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">র‌্যাম ব্যবহার (RAM)</span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
              <HardDrive className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-white tracking-tight tabular-nums">
              {stats.memoryUsage || '১২০ MB'}
            </span>
            <span className="text-xs text-indigo-400 font-mono">নরমাল</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">অটোমেটিক মেমোরি রিকভারি সক্রিয়</p>
        </div>

        {/* Card 6: Architecture & Health */}
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">ইঞ্জিন ও সাইন</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-bold text-white tracking-tight">
              AAPT + Dalvik
            </span>
            <span className="text-xs text-emerald-400 flex items-center gap-1">
              <CheckCircle className="w-3.5 h-3.5" /> ওকে
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">v1+v2+v3 Keystore Verified</p>
        </div>
      </div>

      {/* All Website Features Quick Access Grid */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h4 className="text-base font-bold text-white">সাইটের সব মডিউল ও টুলস (অ্যাডমিন কন্ট্রোল)</h4>
            <p className="text-xs text-slate-400 mt-0.5">
              ওয়েবসাইটের প্রতিটি ফিচার সরাসরি অ্যাডমিন প্যানেলের ভেতর থেকেই নিয়ন্ত্রণ করুন
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {quickModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onTabChange(mod.id)}
                className="text-left p-4 rounded-xl bg-slate-950/70 hover:bg-slate-950 border border-slate-800 hover:border-slate-600 transition-all cursor-pointer group flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between">
                  <div className={`p-2 rounded-lg border ${mod.accent}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-600 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">{mod.title}</div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-relaxed">{mod.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Auto-Recovery & Health Diagnostic Bar */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">স্বয়ংক্রিয় রিকভারি ও হেলথ মনিটরিং (Auto-Recovery)</h4>
              <p className="text-xs text-slate-400 mt-0.5">
                নেটওয়ার্ক ড্রপ বা এরর হলে সার্ভার নিজে থেকে ৩-১৫ সেকেন্ড ব্যাক-অফ করে পুনরায় টেলিগ্রাম এপিআইতে রিকানেক্ট করে।
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 font-mono">
              /api/health (সক্রিয়)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
