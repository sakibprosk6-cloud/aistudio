import React, { useState, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { Navbar, NavTab } from './components/Navbar.tsx';
import { ApkStudio } from './components/ApkStudio.tsx';
import { BotSetup } from './components/BotSetup.tsx';
import { BotSimulator } from './components/BotSimulator.tsx';
import { DeployGuides } from './components/DeployGuides.tsx';
import { AdminPanel } from './components/AdminPanel/AdminPanel.tsx';
import { WebsiteUploadPortal } from './components/WebsiteUploadPortal.tsx';
import { ApkToCodeDownloader } from './components/ApkToCodeDownloader.tsx';
import { WebsiteLinkDownloader } from './components/WebsiteLinkDownloader.tsx';
import { WebsiteZipCustomizer } from './components/WebsiteZipCustomizer.tsx';
import { AIProWorkspace } from './components/AIProWorkspace.tsx';
import { BotServerSettings } from './components/BotServerSettings.tsx';
import { TelegramConnectModal, TelegramConnectStatus } from './components/TelegramConnectModal.tsx';
import { GmailAuthGate } from './components/GmailAuthGate.tsx';
import { UserDashboard } from './components/UserDashboard.tsx';
import { WatchVideosView } from './components/WatchVideosView.tsx';
import { AiMediaBotPanel } from './components/AiMediaBotPanel.tsx';
import { BuildResult } from './types.ts';
import {
  subscribeAuthState,
  signInWithGooglePopup,
  signOutFirebase,
  upsertCloudRegisteredUser,
  formatFirebaseAuthErrorBn,
  RegisteredUserProfile,
} from './lib/firebase.ts';
import { getSeoForPage, parseGoogleVerificationCode } from './utils/seoConfig.ts';
import { applySiteColorToDocument, normalizeHex } from './utils/siteColorTheme.ts';
import {
  applySiteLanguageToDocument,
  isSiteLanguagePinnedLocally,
} from './utils/siteLanguageEngine.ts';

const VALID_TABS: NavTab[] = [
  'dashboard',
  'studio',
  'apk-code',
  'link-downloader',
  'zip-customizer',
  'ai-pro',
  'bot-server',
  'watch-videos',
  'media-bot',
  'bot',
  'simulator',
  'deploy',
  'hosting',
  'admin',
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace('#', '') as NavTab;
      if (VALID_TABS.includes(hash)) {
        return hash;
      }
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') as NavTab | null;
      if (tabParam && VALID_TABS.includes(tabParam)) {
        return tabParam;
      }
      if (params.has('admin')) return 'admin';
      if (params.has('hosting')) return 'hosting';
      if (params.has('apk-code')) return 'apk-code';
      if (params.has('downloader')) return 'link-downloader';
      if (params.has('my-site') || params.has('customizer')) return 'zip-customizer';
      if (params.has('ai') || params.has('ai-pro')) return 'ai-pro';
      if (params.has('bot-server')) return 'bot-server';
    }
    return 'dashboard';
  });

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [siteName, setSiteName] = useState('APK Converter Bot Studio');
  const [seoDescription, setSeoDescription] = useState('');
  const [googleSiteVerification, setGoogleSiteVerification] = useState('');
  const [logoUrl, setLogoUrl] = useState('/assets/default-app-icon.png');
  const [siteTagline, setSiteTagline] = useState('');
  const [announcementBanner, setAnnouncementBanner] = useState('');
  const [announcementType, setAnnouncementType] = useState<'emerald' | 'cyan' | 'amber' | 'rose'>('emerald');
  const [themeAccent, setThemeAccent] = useState<'emerald' | 'cyan' | 'blue' | 'purple' | 'amber' | 'rose'>('emerald');
  const [footerText, setFooterText] = useState('');
  const [customSectionTitle, setCustomSectionTitle] = useState('');
  const [customSectionHtml, setCustomSectionHtml] = useState('');
  const [customCss, setCustomCss] = useState('');
  const [showTelegramConnectModal, setShowTelegramConnectModal] = useState(false);
  const [telegramBotStatus, setTelegramBotStatus] = useState<TelegramConnectStatus>({
    connected: false,
    status: 'Disconnected',
    botName: '',
    botUsername: '',
    botId: '',
  });

  // Firebase Auth Gate State
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<{
    uid: string;
    displayName: string;
    email: string;
    photoURL: string;
  } | null>(null);
  const [registeredProfile, setRegisteredProfile] = useState<RegisteredUserProfile | null>(null);
  const [isNewUser, setIsNewUser] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [blockedAccount, setBlockedAccount] = useState<{ displayName: string; email: string } | null>(null);
  const wasSignedOutRef = useRef(true);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const formatLogoUrl = (rawUrl?: string) => {
    if (!rawUrl) return '';
    if (rawUrl.startsWith('data:')) return rawUrl;
    const base = rawUrl.split('?')[0];
    return `${base}?t=${Date.now()}`;
  };

  const fetchPublicSettings = async () => {
    try {
      const res = await fetch('/api/public/settings', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        if (data.siteName) {
          setSiteName(data.siteName);
        }
        if (typeof data.seoDescription === 'string') {
          setSeoDescription(data.seoDescription);
        }
        if (typeof data.googleSiteVerification === 'string') {
          setGoogleSiteVerification(data.googleSiteVerification);
        }
        if (typeof data.siteTagline === 'string') setSiteTagline(data.siteTagline);
        if (typeof data.announcementBanner === 'string') setAnnouncementBanner(data.announcementBanner);
        if (data.announcementType) setAnnouncementType(data.announcementType);
        if (data.themeAccent) setThemeAccent(data.themeAccent);
        if (typeof data.footerText === 'string') setFooterText(data.footerText);
        if (typeof data.customSectionTitle === 'string') setCustomSectionTitle(data.customSectionTitle);
        if (typeof data.customSectionHtml === 'string') setCustomSectionHtml(data.customSectionHtml);
        if (typeof data.customCss === 'string') setCustomCss(data.customCss);
        if (data.siteColorHex !== undefined) {
          const cleanHex = normalizeHex(data.siteColorHex);
          if (cleanHex) {
            applySiteColorToDocument(
              {
                id: Number(data.siteColorId || 0),
                name: data.siteColorName || cleanHex,
                hex: cleanHex,
              },
              true
            );
          } else {
            applySiteColorToDocument(null, true);
          }
        }
        if (
          (data.siteLanguage === 'bn' || data.siteLanguage === 'en') &&
          !isSiteLanguagePinnedLocally()
        ) {
          applySiteLanguageToDocument(data.siteLanguage, true);
        }
        if (data.logoHidden) {
          setLogoUrl('');
        } else {
          const resolvedLogo = data.logoDataUrl || formatLogoUrl(data.logoUrl || '/assets/default-app-icon.png');
          setLogoUrl(resolvedLogo);
        }
      }
    } catch {}
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      let iconEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (logoUrl) {
        if (!iconEl) {
          iconEl = document.createElement('link');
          iconEl.rel = 'icon';
          document.head.appendChild(iconEl);
        }
        iconEl.href = logoUrl;
      } else if (iconEl) {
        iconEl.removeAttribute('href');
      }
    }
  }, [logoUrl]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const seo = getSeoForPage(activeTab, siteName, seoDescription);
    document.title = seo.title;

    const upsertMeta = (attrName: 'name' | 'property', attrValue: string, content: string) => {
      let el = document.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const origin = window.location.origin;
    const canonicalUrl = seo.path === '/' ? `${origin}/` : `${origin}${seo.path}`;
    const ogImageUrl = logoUrl.startsWith('http')
      ? logoUrl
      : logoUrl.startsWith('/')
        ? `${origin}${logoUrl.split('?')[0]}`
        : `${origin}/assets/default-app-icon.png`;

    upsertMeta('name', 'description', seo.description);
    upsertMeta('name', 'robots', 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');
    upsertMeta('name', 'googlebot', 'index, follow');
    upsertMeta('property', 'og:site_name', siteName);
    upsertMeta('property', 'og:title', seo.title);
    upsertMeta('property', 'og:description', seo.description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', ogImageUrl);
    upsertMeta('name', 'twitter:title', seo.title);
    upsertMeta('name', 'twitter:description', seo.description);
    upsertMeta('name', 'twitter:image', ogImageUrl);

    let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.rel = 'canonical';
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.href = canonicalUrl;

    const cleanGsc = parseGoogleVerificationCode(googleSiteVerification);
    const existingGsc = document.querySelector<HTMLMetaElement>('meta[name="google-site-verification"]');
    if (cleanGsc) {
      if (existingGsc) {
        existingGsc.setAttribute('content', cleanGsc);
      } else {
        const gscMeta = document.createElement('meta');
        gscMeta.name = 'google-site-verification';
        gscMeta.content = cleanGsc;
        document.head.appendChild(gscMeta);
      }
    } else if (existingGsc) {
      existingGsc.remove();
    }
  }, [activeTab, siteName, seoDescription, googleSiteVerification, logoUrl]);

  const fetchTelegramConnectStatus = async () => {
    try {
      const res = await fetch('/api/telegram-connect/status', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success && data?.data) {
        setTelegramBotStatus(data.data);
      }
    } catch {}
  };

  useEffect(() => {
    fetchPublicSettings();
    fetchTelegramConnectStatus();
    const handler = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail?.siteName) {
        setSiteName(detail.siteName);
      }
      if (typeof detail?.seoDescription === 'string') {
        setSeoDescription(detail.seoDescription);
      }
      if (typeof detail?.googleSiteVerification === 'string') {
        setGoogleSiteVerification(detail.googleSiteVerification);
      }
      if (typeof detail?.siteTagline === 'string') setSiteTagline(detail.siteTagline);
      if (typeof detail?.announcementBanner === 'string') setAnnouncementBanner(detail.announcementBanner);
      if (detail?.announcementType) setAnnouncementType(detail.announcementType);
      if (detail?.themeAccent) setThemeAccent(detail.themeAccent);
      if (typeof detail?.footerText === 'string') setFooterText(detail.footerText);
      if (typeof detail?.customSectionTitle === 'string') setCustomSectionTitle(detail.customSectionTitle);
      if (typeof detail?.customSectionHtml === 'string') setCustomSectionHtml(detail.customSectionHtml);
      if (typeof detail?.customCss === 'string') setCustomCss(detail.customCss);
      if (detail?.siteColorHex !== undefined) {
        const cleanHex = normalizeHex(detail.siteColorHex);
        if (cleanHex) {
          applySiteColorToDocument(
            {
              id: Number(detail.siteColorId || 0),
              name: detail.siteColorName || cleanHex,
              hex: cleanHex,
            },
            true
          );
        } else {
          applySiteColorToDocument(null, true);
        }
      }
      if (detail?.siteLanguage === 'bn' || detail?.siteLanguage === 'en') {
        applySiteLanguageToDocument(detail.siteLanguage, true);
      }
      if (detail?.logoHidden === true) {
        setLogoUrl('');
      } else if (typeof detail?.logoUrl === 'string') {
        setLogoUrl(detail.logoUrl ? formatLogoUrl(detail.logoUrl) : '');
      }
      fetchPublicSettings();
    };
    const navHandler = (event: Event) => {
      const targetTab = (event as CustomEvent)?.detail as NavTab | undefined;
      if (targetTab && VALID_TABS.includes(targetTab)) {
        setActiveTab(targetTab);
      }
    };
    window.addEventListener('site-settings-updated', handler);
    window.addEventListener('navigate-app-tab', navHandler);
    return () => {
      window.removeEventListener('site-settings-updated', handler);
      window.removeEventListener('navigate-app-tab', navHandler);
    };
  }, []);

  // Inject live sanitized Custom CSS whenever updated via Admin AI Site Editor
  useEffect(() => {
    if (typeof document === 'undefined') return;
    let styleEl = document.getElementById('admin-site-custom-css') as HTMLStyleElement | null;
    if (customCss.trim()) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'admin-site-custom-css';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = customCss;
    } else if (styleEl) {
      styleEl.remove();
    }
  }, [customCss]);

  // Subscribe to Firebase Auth State
  useEffect(() => {
    const unsub = subscribeAuthState(async (fbUser) => {
      if (!fbUser) {
        wasSignedOutRef.current = true;
        setAuthUser(null);
        setRegisteredProfile(null);
        setIsNewUser(false);
        setBlockedAccount(null);
        setAuthReady(true);
        return;
      }

      const basicUser = {
        uid: fbUser.uid,
        displayName:
          String(fbUser.displayName || '').trim() ||
          String(fbUser.email || 'Google User').split('@')[0],
        email: String(fbUser.email || '').trim(),
        photoURL: String(fbUser.photoURL || '').trim(),
      };

      setAuthUser(basicUser);
      setAuthError(null);

      let syncedNewUser = false;
      let resolvedProfile: RegisteredUserProfile | null = null;
      let isBlocked = false;

      try {
        const idToken = await fbUser.getIdToken();
        const sessionRes = await fetch('/api/auth/firebase-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        const sessionJson = await sessionRes.json().catch(() => null);
        if (sessionRes.status === 403 && sessionJson?.blocked) {
          isBlocked = true;
        }
        if (sessionJson?.user) {
          syncedNewUser = Boolean(sessionJson.isNewUser);
          resolvedProfile = {
            uid: sessionJson.user.uid || basicUser.uid,
            displayName: sessionJson.user.displayName || basicUser.displayName,
            email: sessionJson.user.email || basicUser.email,
            photoURL: sessionJson.user.photoURL || basicUser.photoURL,
            provider: 'google.com',
            status: sessionJson.user.status === 'blocked' ? 'blocked' : 'active',
            loginCount: Number(sessionJson.user.loginCount || 1),
            createdAt: sessionJson.user.createdAt || new Date().toISOString(),
            lastLoginAt: sessionJson.user.lastLoginAt || new Date().toISOString(),
          };
        }
      } catch {}

      try {
        const cloudResult = await upsertCloudRegisteredUser(fbUser);
        if (cloudResult.profile.status === 'blocked') {
          isBlocked = true;
        }
        if (!resolvedProfile) {
          resolvedProfile = cloudResult.profile;
          syncedNewUser = cloudResult.isNewUser;
        }
      } catch {}

      if (isBlocked) {
        setBlockedAccount({
          displayName: resolvedProfile?.displayName || basicUser.displayName,
          email: resolvedProfile?.email || basicUser.email,
        });
        setRegisteredProfile(resolvedProfile);
        setAuthReady(true);
        return;
      }

      setBlockedAccount(null);
      if (resolvedProfile) {
        setRegisteredProfile(resolvedProfile);
      }
      setIsNewUser(syncedNewUser);

      // On fresh sign-in transition -> always take user directly to User Dashboard
      if (wasSignedOutRef.current) {
        wasSignedOutRef.current = false;
        setActiveTab('dashboard');
        showToast(
          syncedNewUser
            ? `🎉 স্বাগতম ${basicUser.displayName}! নতুন অ্যাকাউন্ট তৈরি হয়েছে।`
            : `✅ স্বাগতম ${basicUser.displayName}! লগইন সফল হয়েছে।`
        );
      }

      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (authUser && !blockedAccount && typeof window !== 'undefined') {
      window.location.hash = activeTab;
    }
  }, [activeTab, authUser, blockedAccount]);

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err: unknown) {
      setAuthError(formatFirebaseAuthErrorBn(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await signOutFirebase();
      setAuthUser(null);
      setRegisteredProfile(null);
      setBlockedAccount(null);
      setIsNewUser(false);
      wasSignedOutRef.current = true;
      showToast('সফলভাবে লগআউট সম্পন্ন হয়েছে।');
    } catch (err: any) {
      showToast(`❌ লগআউট ব্যর্থ: ${err?.message || 'আবার চেষ্টা করুন'}`);
    } finally {
      setIsLoggingOut(false);
    }
  };

  // Initial session check splash
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
        <p className="text-sm font-semibold">{siteName} লোড হচ্ছে...</p>
      </div>
    );
  }

  // First screen: Gmail Login & Registration Gate (locks site & User Dashboard until signed in)
  if (!authUser || blockedAccount) {
    return (
      <GmailAuthGate
        siteName={siteName}
        logoUrl={logoUrl}
        isSigningIn={isSigningIn}
        errorMsg={authError}
        blockedUser={blockedAccount}
        onGoogleSignIn={handleGoogleSignIn}
        onSwitchAccount={handleLogout}
      />
    );
  }

  const bannerStyleMap: Record<string, string> = {
    emerald: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-200',
    cyan: 'bg-cyan-500/12 border-cyan-500/30 text-cyan-200',
    amber: 'bg-amber-500/12 border-amber-500/30 text-amber-200',
    rose: 'bg-rose-500/12 border-rose-500/30 text-rose-200',
  };

  return (
    <div
      data-theme-accent={themeAccent}
      className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-300"
    >
      {/* Top Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        siteName={siteName}
        logoUrl={logoUrl}
        onNotify={showToast}
        onOpenTelegramConnect={() => setShowTelegramConnectModal(true)}
        telegramBotConnected={telegramBotStatus.connected}
        currentUser={authUser}
        onLogout={handleLogout}
        isLoggingOut={isLoggingOut}
      />

      {/* Live Admin Announcement Banner */}
      {announcementBanner.trim() && (
        <div
          className={`border-b px-4 py-2 text-center text-xs sm:text-sm font-semibold ${
            bannerStyleMap[announcementType] || bannerStyleMap.emerald
          }`}
        >
          {announcementBanner}
        </div>
      )}

      {/* Main Viewport Content */}
      <main
        className={
          activeTab === 'ai-pro'
            ? 'flex-1 max-w-[1600px] w-full mx-auto px-1.5 sm:px-4 py-2 sm:py-3'
            : 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8'
        }
      >
        {activeTab === 'dashboard' && (
          <UserDashboard
            user={authUser}
            profile={registeredProfile}
            isNewUser={isNewUser}
            onNavigateTab={setActiveTab}
            onOpenTelegramConnect={() => setShowTelegramConnectModal(true)}
            onLogout={handleLogout}
            isLoggingOut={isLoggingOut}
            siteName={siteName}
            siteTagline={siteTagline}
            customSectionTitle={customSectionTitle}
            customSectionHtml={customSectionHtml}
          />
        )}

        {activeTab === 'studio' && (
          <ApkStudio
            onBuildComplete={(build: BuildResult) => {
              showToast(`🎉 APK প্রস্তুত: ${build.fileName}`);
            }}
            onOpenTelegramConnect={() => setShowTelegramConnectModal(true)}
            telegramBotConnected={telegramBotStatus.connected}
          />
        )}

        {activeTab === 'apk-code' && <ApkToCodeDownloader />}

        {activeTab === 'link-downloader' && <WebsiteLinkDownloader />}

        {activeTab === 'zip-customizer' && <WebsiteZipCustomizer />}

        {activeTab === 'ai-pro' && <AIProWorkspace onNotify={showToast} />}

        {activeTab === 'bot-server' && <BotServerSettings onNotify={showToast} />}

        {activeTab === 'watch-videos' && <WatchVideosView currentUser={authUser} onNotify={showToast} />}

        {activeTab === 'media-bot' && <AiMediaBotPanel />}

        {activeTab === 'bot' && <BotSetup />}

        {activeTab === 'simulator' && <BotSimulator />}

        {activeTab === 'deploy' && <DeployGuides />}

        {activeTab === 'hosting' && <WebsiteUploadPortal />}

        {activeTab === 'admin' && (
          <AdminPanel
            onBuildComplete={(build: BuildResult) => {
              showToast(`🎉 APK প্রস্তুত: ${build.fileName}`);
            }}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/60 py-5 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center text-center">
          {footerText.trim() ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="font-semibold text-slate-300">{siteName}</span>
              <span>·</span>
              <span className="text-slate-400">{footerText}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-400">{siteName}</span>
              <span>·</span>
              <span>HTML &amp; ZIP to Android APK</span>
              <span>·</span>
              <span className="font-mono text-emerald-400">v1.0.0</span>
            </div>
          )}
        </div>
      </footer>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 border border-slate-700 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 transition-all">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Connect Telegram Bot Modal */}
      <TelegramConnectModal
        isOpen={showTelegramConnectModal}
        onClose={() => setShowTelegramConnectModal(false)}
        status={telegramBotStatus}
        onStatusChange={setTelegramBotStatus}
        onNotify={showToast}
      />
    </div>
  );
}
