import React, { useState } from 'react';
import {
  LogOut,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  FileCode2,
  Globe,
  Wrench,
  Server,
  Send,
  Bot,
  Shield,
  ArrowRight,
  Calendar,
  CheckCircle2,
} from 'lucide-react';
import { RegisteredUserProfile } from '../lib/firebase.ts';

type AppTab =
  | 'dashboard'
  | 'studio'
  | 'apk-code'
  | 'link-downloader'
  | 'zip-customizer'
  | 'ai-pro'
  | 'bot-server'
  | 'watch-videos'
  | 'media-bot'
  | 'bot'
  | 'simulator'
  | 'deploy'
  | 'hosting'
  | 'admin';

interface UserDashboardProps {
  user: {
    uid: string;
    displayName: string;
    email: string;
    photoURL: string;
  };
  profile: RegisteredUserProfile | null;
  isNewUser: boolean;
  onNavigateTab: (tab: AppTab) => void;
  onOpenTelegramConnect: () => void;
  onLogout: () => void;
  isLoggingOut?: boolean;
  siteName?: string;
  siteTagline?: string;
  customSectionTitle?: string;
  customSectionHtml?: string;
}

export const UserDashboard: React.FC<UserDashboardProps> = ({
  user,
  profile,
  isNewUser,
  onNavigateTab,
  onOpenTelegramConnect,
  onLogout,
  isLoggingOut = false,
  siteName,
  siteTagline,
  customSectionTitle,
  customSectionHtml,
}) => {
  const [imgError, setImgError] = useState(false);

  const displayName = profile?.displayName || user.displayName || 'Google User';
  const email = profile?.email || user.email || '';
  const photoUrl = profile?.photoURL || user.photoURL || '';
  const loginCount = profile?.loginCount || 1;
  const createdAtLabel = profile?.createdAt
    ? new Date(profile.createdAt).toLocaleDateString('bn-BD', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'আজ';

  const quickTools: Array<{
    id: string;
    title: string;
    desc: string;
    icon: React.ComponentType<any>;
    accentClass: string;
    action: () => void;
  }> = [
    {
      id: 'studio',
      title: 'APK কনভার্টার স্টুডিও',
      desc: 'যেকোনো ওয়েবসাইট লিংক বা HTML/ZIP থেকে সরাসরি Android APK তৈরি করুন',
      icon: Smartphone,
      accentClass: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
      action: () => onNavigateTab('studio'),
    },
    {
      id: 'ai-pro',
      title: 'AI PRO (SAKIB AI)',
      desc: 'AI দিয়ে সম্পূর্ণ ওয়েবসাইট, অ্যাপ এবং কোড তৈরি ও লাইভ প্রিভিউ করুন',
      icon: Sparkles,
      accentClass: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
      action: () => onNavigateTab('ai-pro'),
    },
    {
      id: 'media-bot',
      title: 'Telegram AI Bot (Bot 6)',
      desc: 'All-in-One AI Media Converter — Video to Audio, Audio to Video, Image & APK Direct Link',
      icon: Bot,
      accentClass: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
      action: () => onNavigateTab('media-bot'),
    },
    {
      id: 'telegram-connect',
      title: 'Connect Telegram Bot',
      desc: 'আপনার @BotFather বট টোকেন দিয়ে নিরাপদে টেলিগ্রাম বট যুক্ত করুন',
      icon: Send,
      accentClass: 'text-[#2AABEE] bg-sky-500/10 border-sky-500/25',
      action: onOpenTelegramConnect,
    },
    {
      id: 'apk-code',
      title: 'APK to Code',
      desc: 'যেকোনো APK ফাইল থেকে সম্পূর্ণ সোর্স কোড এক্সট্র্যাক্ট ও ডাউনলোড',
      icon: FileCode2,
      accentClass: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
      action: () => onNavigateTab('apk-code'),
    },
    {
      id: 'link-downloader',
      title: 'Website Link Downloader',
      desc: 'যেকোনো ওয়েবসাইট লিংকের সব HTML, CSS, JS ফাইল স্ক্যান ও ডাউনলোড',
      icon: Globe,
      accentClass: 'text-sky-400 bg-sky-500/10 border-sky-500/25',
      action: () => onNavigateTab('link-downloader'),
    },
    {
      id: 'zip-customizer',
      title: 'আমার সাইট (ZIP আপডেট)',
      desc: 'ZIP আপলোড করে আপনার সাইটের ডিজাইন ও লোগো কাস্টমাইজ করুন',
      icon: Wrench,
      accentClass: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
      action: () => onNavigateTab('zip-customizer'),
    },
    {
      id: 'hosting',
      title: 'Website & Link হোস্টিং',
      desc: 'নিজের ওয়েবসাইট হোস্ট করে লাইভ কাস্টম URL ও শর্ট লিংক পান',
      icon: Globe,
      accentClass: 'text-teal-400 bg-teal-500/10 border-teal-500/25',
      action: () => onNavigateTab('hosting'),
    },
    {
      id: 'bot-server',
      title: 'Bot Server Settings',
      desc: 'টেলিগ্রাম বট, সার্ভার, ওয়েবহুক ও ডাটাবেস সেটিংস পরিচালনা করুন',
      icon: Server,
      accentClass: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
      action: () => onNavigateTab('bot-server'),
    },
    {
      id: 'admin',
      title: 'Admin Panel ও ইউজার তালিকা',
      desc: 'Registered User তালিকা, সিস্টেম কনভার্সন ও অ্যাডমিন সেটিংস দেখুন',
      icon: Shield,
      accentClass: 'text-rose-400 bg-rose-500/10 border-rose-500/25',
      action: () => onNavigateTab('admin'),
    },
  ];

  const initials = displayName.trim().charAt(0).toUpperCase() || 'U';

  return (
    <div className="space-y-6">
      {/* Site Custom Headline / Tagline (when set via Admin AI Site Editor) */}
      {(siteTagline?.trim() || (siteName && siteName !== 'APK Converter Bot Studio')) && (
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-emerald-300">{siteName || 'APK Converter Bot Studio'}</div>
          {siteTagline?.trim() && (
            <div className="text-xs text-slate-300">{siteTagline}</div>
          )}
        </div>
      )}

      {/* First-Time Registration Success Banner */}
      {isNewUser && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            স্বাগতম <strong>{displayName}</strong>! প্রথমবার Gmail লগইনে আপনার নতুন অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে তৈরি হয়েছে।
          </span>
        </div>
      )}

      {/* User Profile Card (Single Elevation) */}
      <section
        aria-label="User Profile Dashboard"
        className="rounded-2xl bg-[#0B1220] border border-slate-800 p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5"
      >
        <div className="flex items-center gap-4 min-w-0">
          {!imgError && photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-emerald-500/35 bg-slate-900 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-900 border border-emerald-500/35 flex items-center justify-center text-emerald-400 font-extrabold text-2xl shrink-0">
              {initials}
            </div>
          )}

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-lg sm:text-2xl font-bold text-white tracking-tight truncate">
                {displayName}
              </h1>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verified Account</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-xs sm:text-sm text-sky-300 font-mono truncate">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{email}</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>যোগদান: {createdAtLabel}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>মোট লগইন: {loginCount} বার</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400 font-medium">Status: Active</span>
            </div>
          </div>
        </div>

        {/* Primary User Actions */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-start md:justify-end shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('studio')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Smartphone className="w-4 h-4" />
            <span>APK স্টুডিও খুলুন</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            disabled={isLoggingOut}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 text-rose-300 font-bold text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{isLoggingOut ? 'লগআউট হচ্ছে...' : 'Logout'}</span>
          </button>
        </div>
      </section>

      {/* Workspace Quick Access Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
            User Dashboard — আপনার সব টুলস ও ফিচার
          </h2>
          <span className="text-xs text-slate-400 tabular-nums">
            {quickTools.length} টি মডিউল
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={tool.action}
                className="group text-left rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 p-4 sm:p-5 transition-all cursor-pointer flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${tool.accentClass}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white group-hover:text-emerald-300 transition-colors">
                      {tool.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      {tool.desc}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/70 text-xs font-semibold text-slate-300 group-hover:text-emerald-400 transition-colors">
                  <span>ওপেন করুন</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Admin AI Custom Section Block (sanitized server-side) */}
      {customSectionHtml && customSectionHtml.trim() && (
        <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3">
          {customSectionTitle?.trim() && (
            <h3 className="text-base font-bold text-white tracking-tight">
              {customSectionTitle}
            </h3>
          )}
          <div
            className="text-sm text-slate-200 leading-relaxed"
            dangerouslySetInnerHTML={{ __html: customSectionHtml }}
          />
        </section>
      )}

      {/* Extra Bot & Simulator Quick Link Strip */}
      <div className="rounded-xl bg-slate-900/60 border border-slate-800 px-4 py-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-slate-300">
          <Bot className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>টেলিগ্রাম বট সেটআপ, সিমুলেটর এবং হোস্টিং গাইড সব আগের মতোই সচল রয়েছে।</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('bot')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
          >
            টেলিগ্রাম বট
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('simulator')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
          >
            সিমুলেটর
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('deploy')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
          >
            গাইড
          </button>
        </div>
      </div>
    </div>
  );
};
