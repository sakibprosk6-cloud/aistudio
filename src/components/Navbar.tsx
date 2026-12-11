import React, { useEffect, useState } from 'react';
import {
  Download,
  FileCode2,
  Globe,
  Loader2,
  Wrench,
  Sparkles,
  Server,
  Send,
  LayoutDashboard,
  LogOut,
  Languages,
  Film,
} from 'lucide-react';
import { downloadViaBlobSafe } from '../utils/browserHelpers.ts';
import {
  switchSiteLanguageLive,
  useSiteLanguage,
  type SiteLanguage,
} from '../utils/siteLanguageEngine.ts';

export type NavTab =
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

interface NavbarProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  siteName?: string;
  logoUrl?: string;
  onNotify?: (msg: string) => void;
  onOpenTelegramConnect?: () => void;
  telegramBotConnected?: boolean;
  currentUser?: {
    displayName: string;
    email: string;
    photoURL: string;
  } | null;
  onLogout?: () => void;
  isLoggingOut?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  siteName = 'APK Converter Bot Studio',
  logoUrl = '/assets/default-app-icon.png',
  onNotify,
  onOpenTelegramConnect,
  telegramBotConnected = false,
  currentUser,
  onLogout,
  isLoggingOut = false,
}) => {
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const siteLanguage = useSiteLanguage();

  const handleLiveLanguageSwitch = (lang: SiteLanguage) => {
    void switchSiteLanguageLive(lang, { pinLocal: true });
    onNotify?.(
      lang === 'en' ? '🌐 Language switched to English!' : '🌐 ভাষা বাংলায় পরিবর্তন করা হয়েছে!'
    );
  };

  useEffect(() => {
    setLogoLoadError(false);
  }, [logoUrl]);

  const handleDownloadProjectZip = async () => {
    if (isExportingZip) return;
    setIsExportingZip(true);
    try {
      await downloadViaBlobSafe('/api/project/export-zip', 'SKSAKIB16_WEBSITE.zip');
      onNotify?.('✅ সম্পূর্ণ প্রজেক্ট ZIP ডাউনলোড শুরু হয়েছে!');
    } catch (err: any) {
      onNotify?.(`❌ ZIP ডাউনলোড ব্যর্থ: ${err?.message || 'আবার চেষ্টা করুন'}`);
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <header className="sticky top-0 z-50 bg-slate-950/80 backdrop-blur-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        {/* Zone 1: Brand wordmark */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="flex items-center gap-2.5 text-left focus:outline-none cursor-pointer min-w-0"
          >
            {logoUrl ? (
              !logoLoadError ? (
                <img
                  key={logoUrl}
                  src={logoUrl}
                  alt={siteName}
                  className="w-9 h-9 rounded-xl object-cover border border-emerald-500/30 shrink-0 shadow-sm bg-slate-900"
                  onError={() => setLogoLoadError(true)}
                />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 font-extrabold text-xs shrink-0 shadow-sm">
                  APK
                </div>
              )
            ) : null}
            <span className="text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap truncate max-w-[155px] sm:max-w-[230px] lg:max-w-none">
              {siteName}
            </span>
          </button>
        </div>

        {/* Live Language Toggle (Always visible on mobile & desktop header) */}
        <div
          data-no-translate="true"
          className="inline-flex items-center p-0.5 rounded-xl bg-slate-900 border border-slate-700/90 shrink-0 shadow-sm md:order-3"
          title="লাইভ ভাষা পরিবর্তন করুন (বাংলা / ইংরেজি)"
        >
          <Languages className="w-3.5 h-3.5 text-emerald-400 mx-1.5 hidden sm:block shrink-0" />
          <button
            type="button"
            onClick={() => handleLiveLanguageSwitch('bn')}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
              siteLanguage === 'bn'
                ? 'bg-emerald-400 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            বাংলা
          </button>
          <button
            type="button"
            onClick={() => handleLiveLanguageSwitch('en')}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
              siteLanguage === 'en'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            English
          </button>
        </div>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden md:flex items-center gap-2 text-sm font-medium overflow-x-auto md:order-2">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 px-2 rounded-lg flex items-center gap-1.5 cursor-pointer text-xs font-semibold ${
              activeTab === 'dashboard'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>ড্যাশবোর্ড</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
              activeTab === 'studio'
                ? 'text-emerald-400 border-emerald-400 font-semibold'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            APK স্টুডিও
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('apk-code')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer text-xs font-bold shadow-md ${
              activeTab === 'apk-code'
                ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white'
                : 'bg-blue-600/20 hover:bg-blue-600/30 text-blue-200 border border-purple-400/30'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>APK to Code</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('link-downloader')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer text-xs font-bold shadow-md ${
              activeTab === 'link-downloader'
                ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-slate-950'
                : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/30'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Link Downloader</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('zip-customizer')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer text-xs font-bold shadow-md ${
              activeTab === 'zip-customizer'
                ? 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950'
                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>আমার সাইট</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ai-pro')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer text-xs font-extrabold shadow-md ${
              activeTab === 'ai-pro'
                ? 'bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 text-slate-950'
                : 'bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 hover:from-emerald-500/30 hover:to-cyan-500/30 text-emerald-200 border border-emerald-400/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bot-server')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer text-xs font-bold shadow-md ${
              activeTab === 'bot-server'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/35'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>Bot Server</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('watch-videos')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer text-xs font-bold shadow-md ${
              activeTab === 'watch-videos'
                ? 'bg-gradient-to-r from-emerald-400 to-cyan-500 text-slate-950'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/35'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>ভিডিও দেখুন</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('media-bot')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-3 rounded-xl flex items-center gap-1.5 cursor-pointer text-xs font-extrabold shadow-md ${
              activeTab === 'media-bot'
                ? 'bg-gradient-to-r from-cyan-400 via-indigo-500 to-purple-500 text-white shadow-indigo-500/30'
                : 'bg-gradient-to-r from-indigo-500/20 to-purple-500/20 hover:from-indigo-500/30 hover:to-purple-500/30 text-indigo-200 border border-indigo-400/40'
            }`}
            title="Telegram AI Bot — All-in-One AI Media Converter"
          >
            <span>🚀 Open AI Media Bot6</span>
          </button>

          {onOpenTelegramConnect && (
            <button
              type="button"
              onClick={onOpenTelegramConnect}
              className="whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer text-xs font-bold shadow-md bg-gradient-to-r from-[#2AABEE] to-[#229ED9] hover:from-sky-400 hover:to-[#2AABEE] text-slate-950"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Connect Telegram Bot</span>
              {telegramBotConnected && (
                <span className="text-[10px] font-extrabold text-emerald-950">· Connected</span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('bot')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
              activeTab === 'bot'
                ? 'text-emerald-400 border-emerald-400 font-semibold'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            টেলিগ্রাম বট
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
              activeTab === 'simulator'
                ? 'text-emerald-400 border-emerald-400 font-semibold'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            সিমুলেটর
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deploy')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
              activeTab === 'deploy'
                ? 'text-emerald-400 border-emerald-400 font-semibold'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            গাইড
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('hosting')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer text-xs font-bold shadow-md ${
              activeTab === 'hosting'
                ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950'
                : 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40'
            }`}
          >
            <span>🌐 Website &amp; Link</span>
          </button>



          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`whitespace-nowrap shrink-0 transition-all py-1 px-2.5 rounded-lg flex items-center gap-1 cursor-pointer text-xs ${
              activeTab === 'admin'
                ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30'
                : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <span>🛡️ অ্যাডমিন</span>
          </button>

          {currentUser && (
            <div className="flex items-center gap-1.5 pl-1 border-l border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                title={currentUser.email}
                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 cursor-pointer shrink-0"
              >
                {!avatarLoadError && currentUser.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt={currentUser.displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarLoadError(true)}
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                    {(currentUser.displayName || 'U').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="text-xs font-semibold text-slate-200 max-w-[90px] truncate">
                  {currentUser.displayName}
                </span>
              </button>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  disabled={isLoggingOut}
                  title="Logout"
                  className="px-2 py-1 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              )}
            </div>
          )}
        </nav>
      </div>

      {/* Mobile nav tabs — ALL sections accessible on mobile */}
      <div className="md:hidden flex items-center border-t border-slate-800/80 px-2 py-1.5 bg-slate-900/60 text-[11px] overflow-x-auto gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
            activeTab === 'dashboard' ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-slate-200'
          }`}
        >
          <LayoutDashboard className="w-3 h-3" />
          <span>ড্যাশবোর্ড</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'studio' ? 'bg-emerald-500/15 text-emerald-300 font-bold' : 'text-slate-300'
          }`}
        >
          স্টুডিও
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('apk-code')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'apk-code' ? 'bg-purple-500/20 text-purple-300 font-bold' : 'text-slate-300'
          }`}
        >
          🧬 APK Code
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('link-downloader')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'link-downloader' ? 'bg-cyan-500/20 text-cyan-300 font-bold' : 'text-slate-300'
          }`}
        >
          📥 Downloader
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai-pro')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
            activeTab === 'ai-pro' ? 'bg-emerald-500/25 text-emerald-300 font-extrabold' : 'text-emerald-300 font-semibold'
          }`}
        >
          <Sparkles className="w-3 h-3" />
          <span>AI PRO</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('zip-customizer')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'zip-customizer' ? 'bg-amber-500/20 text-amber-300 font-bold' : 'text-amber-300'
          }`}
        >
          🛠️ আমার সাইট
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('hosting')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'hosting' ? 'bg-cyan-500/15 text-cyan-300 font-bold' : 'text-slate-300'
          }`}
        >
          🌐 Hosting
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bot-server')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
            activeTab === 'bot-server' ? 'bg-emerald-500/25 text-emerald-300 font-bold' : 'text-emerald-300 font-semibold'
          }`}
        >
          <Server className="w-3 h-3" />
          <span>Bot Server</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('watch-videos')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
            activeTab === 'watch-videos' ? 'bg-emerald-500/25 text-emerald-300 font-bold' : 'text-emerald-300 font-semibold'
          }`}
        >
          <Film className="w-3 h-3" />
          <span>ভিডিও দেখুন</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('media-bot')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 font-bold ${
            activeTab === 'media-bot'
              ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-sm'
              : 'text-indigo-300 bg-indigo-500/15 border border-indigo-500/30'
          }`}
          title="Telegram AI Bot — All-in-One AI Media Converter"
        >
          <span>🚀 Open AI Media Bot6</span>
        </button>
        {onOpenTelegramConnect && (
          <button
            type="button"
            onClick={onOpenTelegramConnect}
            className="px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 bg-gradient-to-r from-[#2AABEE] to-[#229ED9] text-slate-950 font-bold shadow-sm"
          >
            <Send className="w-3 h-3" />
            <span>Connect Telegram Bot</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('bot')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'bot' ? 'bg-emerald-500/15 text-emerald-300 font-bold' : 'text-slate-300'
          }`}
        >
          বট
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('simulator')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'simulator' ? 'bg-emerald-500/15 text-emerald-300 font-bold' : 'text-slate-300'
          }`}
        >
          সিমুলেটর
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('deploy')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'deploy' ? 'bg-emerald-500/15 text-emerald-300 font-bold' : 'text-slate-300'
          }`}
        >
          গাইড
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('admin')}
          className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'admin' ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-emerald-400'
          }`}
        >
          🛡️ অ্যাডমিন
        </button>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            disabled={isLoggingOut}
            className="px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer text-rose-300 bg-rose-500/10 border border-rose-500/30 flex items-center gap-1 disabled:opacity-50 font-bold"
          >
            <LogOut className="w-3 h-3" />
            <span>Logout</span>
          </button>
        )}
      </div>
    </header>
  );
};
