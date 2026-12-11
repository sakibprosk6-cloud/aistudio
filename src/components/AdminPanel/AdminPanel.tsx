import React, { useState, useEffect, useRef } from 'react';
import {
  Shield,
  Activity,
  Bot,
  Package,
  Users,
  Settings,
  Terminal,
  Download,
  LogOut,
  RotateCw,
  Globe,
  FileCode2,
  Smartphone,
  MessageSquare,
  BookOpen,
  AlertCircle,
  Wrench,
  Sparkles,
  Mail,
  Wand2,
  Palette,
  Languages,
  Film,
} from 'lucide-react';
import {
  applySiteLanguageToDocument,
  clearLocalLanguagePin,
  isSiteLanguagePinnedLocally,
  useSiteLanguage,
  type SiteLanguage,
} from '../../utils/siteLanguageEngine.ts';
import { AdminLogin } from './AdminLogin.tsx';
import { OverviewTab } from './OverviewTab.tsx';
import { BotControlsTab } from './BotControlsTab.tsx';
import { ConversionsTab } from './ConversionsTab.tsx';
import { UsersTab } from './UsersTab.tsx';
import { GmailUserListTab } from './GmailUserListTab.tsx';
import { SettingsTab } from './SettingsTab.tsx';
import { LogsTab } from './LogsTab.tsx';
import { ExportTab } from './ExportTab.tsx';
import { WebsiteHostingTab } from './WebsiteHostingTab.tsx';
import { AiAdminTab } from './AiAdminTab.tsx';
import { AdminSiteAiTab } from './AdminSiteAiTab.tsx';
import { SiteColorSystemTab } from './SiteColorSystemTab.tsx';
import { VideoManagementTab } from './VideoManagementTab.tsx';
import { ApkStudio } from '../ApkStudio.tsx';
import { ApkToCodeDownloader } from '../ApkToCodeDownloader.tsx';
import { WebsiteLinkDownloader } from '../WebsiteLinkDownloader.tsx';
import { WebsiteZipCustomizer } from '../WebsiteZipCustomizer.tsx';
import { AIProWorkspace } from '../AIProWorkspace.tsx';
import { BotSetup } from '../BotSetup.tsx';
import { BotSimulator } from '../BotSimulator.tsx';
import { DeployGuides } from '../DeployGuides.tsx';
import { BuildResult } from '../../types.ts';

type AdminTabType =
  | 'overview'
  | 'color-system'
  | 'ai-site-editor'
  | 'ai-pro-admin'
  | 'ai-pro'
  | 'studio'
  | 'apk-code'
  | 'link-downloader'
  | 'zip-customizer'
  | 'hosting'
  | 'video-management'
  | 'controls'
  | 'simulator'
  | 'conversions'
  | 'gmail-users'
  | 'users'
  | 'settings'
  | 'logs'
  | 'guides'
  | 'export';

interface AdminPanelProps {
  onBuildComplete?: (build: BuildResult) => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onBuildComplete }) => {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<AdminTabType>('overview');
  const [overviewData, setOverviewData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [isChangingLang, setIsChangingLang] = useState(false);
  const siteLanguage = useSiteLanguage();

  const isMountedRef = useRef(true);
  const overviewAbortRef = useRef<AbortController | null>(null);
  const settingsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    const token = localStorage.getItem('admin_token');
    const userStr = localStorage.getItem('admin_user');
    if (token) {
      setAuthToken(token);
      if (userStr) {
        try {
          setAdminUser(JSON.parse(userStr));
        } catch {}
      }
      fetchOverview(token);
    } else {
      setIsLoading(false);
    }
    return () => {
      isMountedRef.current = false;
      if (overviewAbortRef.current) {
        overviewAbortRef.current.abort();
      }
      if (settingsDebounceRef.current) {
        clearTimeout(settingsDebounceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleSettingsUpdate = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail && typeof detail === 'object') {
        setOverviewData((prev: any) =>
          prev
            ? {
                ...prev,
                adminSettings: {
                  ...prev.adminSettings,
                  ...(detail.siteName ? { siteName: detail.siteName } : {}),
                  ...(detail.adminName ? { adminName: detail.adminName } : {}),
                  ...(detail.logoHidden !== undefined ? { logoHidden: Boolean(detail.logoHidden) } : {}),
                  ...(detail.logoUrl !== undefined ? { logoUrl: detail.logoUrl } : {}),
                  ...(detail.logoDataUrl !== undefined ? { logoDataUrl: detail.logoDataUrl } : {}),
                },
              }
            : prev
        );
      }
      if (authToken) {
        if (settingsDebounceRef.current) {
          clearTimeout(settingsDebounceRef.current);
        }
        settingsDebounceRef.current = setTimeout(() => {
          fetchOverview(authToken, { silent: true });
        }, 300);
      }
    };
    const handleSessionExpired = () => {
      handleLogout(true);
    };
    window.addEventListener('site-settings-updated', handleSettingsUpdate);
    window.addEventListener('admin-session-expired', handleSessionExpired);
    return () => {
      window.removeEventListener('site-settings-updated', handleSettingsUpdate);
      window.removeEventListener('admin-session-expired', handleSessionExpired);
      if (settingsDebounceRef.current) {
        clearTimeout(settingsDebounceRef.current);
      }
    };
  }, [authToken]);

  const fetchOverview = async (
    token = authToken,
    options: { silent?: boolean; maxRetries?: number } = {}
  ) => {
    if (!token || !isMountedRef.current) {
      if (isMountedRef.current) setIsLoading(false);
      return;
    }

    const { silent = false, maxRetries = 2 } = options;

    if (overviewAbortRef.current) {
      overviewAbortRef.current.abort();
    }
    const controller = new AbortController();
    overviewAbortRef.current = controller;

    if (!silent) {
      setOverviewError(null);
    }

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (!isMountedRef.current || controller.signal.aborted) return;

      try {
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: controller.signal,
        });

        if (!isMountedRef.current || controller.signal.aborted) return;

        if (res.status === 401) {
          handleLogout(true);
          if (isMountedRef.current) setIsLoading(false);
          return;
        }

        if (!res.ok) {
          if (attempt < maxRetries && res.status >= 500) {
            await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
            continue;
          }
          throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        if (!isMountedRef.current || controller.signal.aborted) return;

        if (data.success) {
          setOverviewData(data.data);
          setOverviewError(null);
          if (
            (data.data?.adminSettings?.siteLanguage === 'bn' ||
              data.data?.adminSettings?.siteLanguage === 'en') &&
            !isSiteLanguagePinnedLocally()
          ) {
            applySiteLanguageToDocument(data.data.adminSettings.siteLanguage, true);
          }
          if (data.data?.adminSettings?.adminName) {
            setAdminUser((prev: any) => ({
              ...prev,
              username: data.data.adminSettings.adminName,
            }));
          }
        }
        if (isMountedRef.current) setIsLoading(false);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted || !isMountedRef.current) {
          return;
        }
        const isTransient =
          err instanceof TypeError ||
          /failed to fetch|networkerror|load failed/i.test(String(err?.message || ''));

        if (attempt < maxRetries && isTransient) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }

        if (isMountedRef.current) {
          setOverviewError(
            'অ্যাডমিন ওভারভিউ তথ্য লোড করতে সাময়িক সমস্যা হয়েছে। সার্ভারের সাথে সংযোগ যাচাই করে আবার চেষ্টা করুন।'
          );
          setIsLoading(false);
        }
        return;
      }
    }
  };

  const handleLoginSuccess = (token: string, user: any) => {
    setAuthToken(token);
    setAdminUser(user);
    setOverviewError(null);
    fetchOverview(token);
  };

  const handleLogout = async (skipServerCall = false) => {
    if (overviewAbortRef.current) {
      overviewAbortRef.current.abort();
    }
    if (!skipServerCall && authToken) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {}
    }
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    setAuthToken(null);
    setAdminUser(null);
    setOverviewData(null);
    setOverviewError(null);
  };

  const handleLanguageChange = async (lang: SiteLanguage) => {
    clearLocalLanguagePin();
    applySiteLanguageToDocument(lang, true);
    setOverviewData((prev: any) =>
      prev
        ? {
            ...prev,
            adminSettings: {
              ...prev.adminSettings,
              siteLanguage: lang,
            },
          }
        : prev
    );
    window.dispatchEvent(
      new CustomEvent('site-settings-updated', { detail: { siteLanguage: lang } })
    );
    if (!authToken) return;
    setIsChangingLang(true);
    try {
      const res = await fetch('/api/admin/settings/language', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ language: lang }),
      });
      if (res.status === 401) {
        handleLogout(true);
      }
    } catch {} finally {
      if (isMountedRef.current) setIsChangingLang(false);
    }
  };

  const handleBotAction = async (
    action: string,
    extra: any = {}
  ): Promise<{ success: boolean; message?: string }> => {
    if (!authToken) return { success: false, message: 'অননুমোদিত সেশন।' };
    setIsActionLoading(true);
    setActionError(null);
    try {
      const res = await fetch('/api/admin/bot/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'অ্যাকশন সম্পন্ন করা যায়নি।');
      }
      await fetchOverview(authToken);
      return { success: true, message: data.message };
    } catch (err: any) {
      const msg = err.message || 'অ্যাকশন পরিচালনায় ত্রুটি হয়েছে।';
      setActionError(msg);
      setTimeout(() => setActionError(null), 4000);
      return { success: false, message: msg };
    } finally {
      setIsActionLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-400">
        <RotateCw className="w-8 h-8 animate-spin text-emerald-400 mb-3" />
        <span className="text-xs font-semibold">অ্যাডমিন সিস্টেম লোড হচ্ছে...</span>
      </div>
    );
  }

  if (!authToken) {
    return <AdminLogin onLoginSuccess={handleLoginSuccess} />;
  }

  const isOnline = overviewData?.bot?.isOnline;
  const adminDisplayName =
    overviewData?.adminSettings?.adminName || adminUser?.username || 'Admin';

  const tabs: Array<{ id: AdminTabType; label: string; icon: React.ComponentType<any> }> = [
    { id: 'overview', label: 'ওভারভিউ', icon: Activity },
    { id: 'color-system', label: '🎨 ৫০০+ সাইট কালার', icon: Palette },
    { id: 'ai-site-editor', label: '✨ AI সাইট এডিটর', icon: Wand2 },
    { id: 'gmail-users', label: 'Gmail User List', icon: Mail },
    { id: 'ai-pro-admin', label: 'AI PRO কন্ট্রোল', icon: Sparkles },
    { id: 'ai-pro', label: 'SAKIB AI Workspace', icon: Sparkles },
    { id: 'studio', label: 'APK স্টুডিও', icon: Smartphone },
    { id: 'apk-code', label: 'APK to Code', icon: FileCode2 },
    { id: 'link-downloader', label: 'Link Downloader', icon: Globe },
    { id: 'zip-customizer', label: 'আমার সাইট (ZIP আপডেট)', icon: Wrench },
    { id: 'hosting', label: 'Website হোস্টিং', icon: Globe },
    { id: 'video-management', label: 'ভিডিও ম্যানেজমেন্ট', icon: Film },
    { id: 'controls', label: 'বট ও টোকেন', icon: Bot },
    { id: 'simulator', label: 'সিমুলেটর', icon: MessageSquare },
    { id: 'conversions', label: 'কনভার্সন ও ফাইল', icon: Package },
    { id: 'users', label: 'ইউজার ও ব্লক', icon: Users },
    { id: 'settings', label: 'সেটিংস ও পাসওয়ার্ড', icon: Settings },
    { id: 'logs', label: 'সিস্টেম লগ', icon: Terminal },
    { id: 'guides', label: 'গাইড', icon: BookOpen },
    { id: 'export', label: 'সোর্স ZIP ও ডেপ্লয়', icon: Download },
  ];

  return (
    <div className="space-y-6">
      {/* Inline Action Error Banner */}
      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Recoverable Overview Load Banner */}
      {overviewError && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
            <span>{overviewError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchOverview(authToken)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-400/30 font-semibold cursor-pointer transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>আবার চেষ্টা করুন</span>
          </button>
        </div>
      )}

      {/* Admin Sub-Header */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          {!overviewData?.adminSettings?.logoHidden &&
          (overviewData?.adminSettings?.logoDataUrl || overviewData?.adminSettings?.logoUrl) ? (
            <img
              key={overviewData.adminSettings.logoDataUrl || overviewData.adminSettings.updatedAt || overviewData.adminSettings.logoUrl}
              src={
                overviewData.adminSettings.logoDataUrl ||
                `${overviewData.adminSettings.logoUrl.split('?')[0]}?t=${overviewData.adminSettings.updatedAt || Date.now()}`
              }
              alt="Site Logo"
              className="w-11 h-11 rounded-xl object-cover border border-emerald-500/30 shadow-inner bg-slate-950 shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/assets/default-app-icon.png';
              }}
            />
          ) : (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-inner">
              <Shield className="w-6 h-6" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white tracking-tight">
                {adminDisplayName} — Admin Control Panel
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold font-mono">
                ALL-IN-ONE
              </span>
            </div>
            <p className="text-xs text-slate-400">
              অ্যাডমিন: <span className="text-slate-200 font-semibold">{adminDisplayName}</span> · সাইটের সব টুলস ও ডাটাবেস যুক্ত
            </p>
          </div>
        </div>

        {/* Live Badge, Language Switcher & Quick Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-between md:justify-end">
          {/* Bangla / English Website Switcher */}
          <div
            data-no-translate="true"
            className="inline-flex items-center p-1 rounded-xl bg-slate-950 border border-slate-700/90 shadow-inner"
            title="পুরো ওয়েবসাইটের ভাষা পরিবর্তন করুন (বাংলা / English)"
          >
            <span className="px-2 text-emerald-400 hidden sm:inline-flex items-center">
              <Languages className="w-3.5 h-3.5" />
            </span>
            <button
              type="button"
              disabled={isChangingLang}
              onClick={() => handleLanguageChange('bn')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                siteLanguage === 'bn'
                  ? 'bg-emerald-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              disabled={isChangingLang}
              onClick={() => handleLanguageChange('en')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                siteLanguage === 'en'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              ইংরেজি (English)
            </button>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800">
            <span className={`w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
            <span className="text-xs font-medium text-slate-300">
              {isOnline ? 'বট অনলাইন' : 'বট অফলাইন'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleBotAction('restart')}
            disabled={isActionLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            title="দ্রুত রিস্টার্ট"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isActionLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">রিস্টার্ট</span>
          </button>

          <button
            type="button"
            onClick={() => handleLogout(false)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition-colors cursor-pointer"
            title="লগআউট"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>লগআউট</span>
          </button>
        </div>
      </div>

      {/* Tabs Navigation (All Website Sections Integrated) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-slate-800 text-xs font-semibold">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer whitespace-nowrap min-h-[40px] ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      {activeTab === 'overview' && (
        <OverviewTab
          overviewData={overviewData}
          onBotAction={handleBotAction}
          isActionLoading={isActionLoading}
          onTabChange={(tab: string) => setActiveTab(tab as AdminTabType)}
          siteLanguage={siteLanguage}
          onLanguageChange={handleLanguageChange}
          isChangingLang={isChangingLang}
        />
      )}

      {activeTab === 'color-system' && <SiteColorSystemTab authToken={authToken} />}

      {activeTab === 'ai-site-editor' && <AdminSiteAiTab authToken={authToken} />}

      {activeTab === 'ai-pro-admin' && <AiAdminTab authToken={authToken} />}

      {activeTab === 'ai-pro' && <AIProWorkspace />}

      {activeTab === 'studio' && (
        <ApkStudio
          onBuildComplete={(build: BuildResult) => {
            fetchOverview(authToken);
            if (onBuildComplete) onBuildComplete(build);
          }}
        />
      )}

      {activeTab === 'apk-code' && <ApkToCodeDownloader />}

      {activeTab === 'link-downloader' && <WebsiteLinkDownloader />}

      {activeTab === 'zip-customizer' && <WebsiteZipCustomizer />}

      {activeTab === 'hosting' && <WebsiteHostingTab />}

      {activeTab === 'video-management' && <VideoManagementTab authToken={authToken} />}

      {activeTab === 'controls' && (
        <div className="space-y-8">
          <BotControlsTab
            overviewData={overviewData}
            onBotAction={handleBotAction}
            isActionLoading={isActionLoading}
            onRefresh={() => fetchOverview()}
          />
          <div className="pt-4 border-t border-slate-800">
            <BotSetup />
          </div>
        </div>
      )}

      {activeTab === 'simulator' && <BotSimulator />}

      {activeTab === 'conversions' && <ConversionsTab authToken={authToken} />}

      {activeTab === 'gmail-users' && <GmailUserListTab authToken={authToken} />}

      {activeTab === 'users' && <UsersTab authToken={authToken} />}

      {activeTab === 'settings' && <SettingsTab authToken={authToken} />}

      {activeTab === 'logs' && <LogsTab authToken={authToken} />}

      {activeTab === 'guides' && <DeployGuides />}

      {activeTab === 'export' && <ExportTab authToken={authToken} />}
    </div>
  );
};
