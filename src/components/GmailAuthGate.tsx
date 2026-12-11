import React, { useState } from 'react';
import {
  ShieldCheck,
  Loader2,
  AlertTriangle,
  Smartphone,
  UserPlus,
  LogOut,
  CheckCircle2,
  Lock,
  Languages,
} from 'lucide-react';
import {
  switchSiteLanguageLive,
  useSiteLanguage,
} from '../utils/siteLanguageEngine.ts';

interface GmailAuthGateProps {
  siteName: string;
  logoUrl: string;
  isSigningIn: boolean;
  errorMsg: string | null;
  blockedUser?: {
    displayName: string;
    email: string;
  } | null;
  onGoogleSignIn: () => void;
  onSwitchAccount?: () => void;
}

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.04 21.15 7.21 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.03 14.02c-.25-.73-.39-1.51-.39-2.32s.14-1.59.39-2.32V6.24H1.03A11.98 11.98 0 0 0 0 11.7c0 1.93.46 3.76 1.03 5.46l4-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.85 1.03 7.04l4 3.14c.98-2.94 3.73-5.13 6.97-5.13Z"
    />
  </svg>
);

export const GmailAuthGate: React.FC<GmailAuthGateProps> = ({
  siteName,
  logoUrl,
  isSigningIn,
  errorMsg,
  blockedUser,
  onGoogleSignIn,
  onSwitchAccount,
}) => {
  const [logoError, setLogoError] = useState(false);
  const siteLanguage = useSiteLanguage();

  React.useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex-1 flex flex-col items-center justify-center gap-3">
        {/* Live Language Switcher on Login Screen */}
        <div
          data-no-translate="true"
          className="w-full max-w-md flex items-center justify-end"
        >
          <div className="inline-flex items-center p-1 rounded-xl bg-[#0B1220] border border-slate-800 shadow-lg">
            <Languages className="w-3.5 h-3.5 text-emerald-400 mx-1.5" />
            <button
              type="button"
              onClick={() => void switchSiteLanguageLive('bn', { pinLocal: true })}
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
              onClick={() => void switchSiteLanguageLive('en', { pinLocal: true })}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                siteLanguage === 'en'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              ইংরেজি (English)
            </button>
          </div>
        </div>

        <div className="w-full max-w-md rounded-2xl bg-[#0B1220] border border-slate-800 shadow-2xl overflow-hidden">
          {/* Top Brand Strip */}
          <div className="px-6 pt-7 pb-5 border-b border-slate-800/80 text-center space-y-3">
            {logoUrl ? (
              <div className="flex justify-center">
                {!logoError ? (
                  <img
                    key={logoUrl}
                    src={logoUrl}
                    alt={siteName}
                    referrerPolicy="no-referrer"
                    onError={() => setLogoError(true)}
                    className="w-16 h-16 rounded-2xl object-cover border border-emerald-500/35 bg-slate-900 shadow-lg"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-emerald-500/35 flex items-center justify-center text-emerald-400 font-extrabold text-base">
                    APK
                  </div>
                )}
              </div>
            ) : null}

            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
                {siteName}
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
                ওয়েবসাইট ও User Dashboard ব্যবহার করতে আপনার Gmail অ্যাকাউন্ট দিয়ে লগইন করুন
              </p>
            </div>
          </div>

          {/* Auth Body */}
          <div className="p-6 space-y-5">
            {blockedUser ? (
              <div className="space-y-4">
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 space-y-2"
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-rose-300">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>অ্যাকাউন্ট সাময়িকভাবে ব্লক করা হয়েছে</span>
                  </div>
                  <p className="text-xs text-rose-200/90 leading-relaxed">
                    <strong>{blockedUser.displayName}</strong> ({blockedUser.email}) অ্যাকাউন্টটি অ্যাডমিন কর্তৃক স্থগিত রয়েছে। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন অথবা অন্য Gmail দিয়ে প্রবেশ করুন।
                  </p>
                </div>

                {onSwitchAccount && (
                  <button
                    type="button"
                    onClick={onSwitchAccount}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>লগআউট ও অন্য Gmail ব্যবহার করুন</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Concise How-it-works list */}
                <div className="space-y-2.5 text-xs text-slate-300">
                  <div className="flex items-start gap-2.5">
                    <UserPlus className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>প্রথমবার Gmail নির্বাচন করলেই স্বয়ংক্রিয়ভাবে নতুন Account তৈরি হবে।</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    <span>একই Gmail দিয়ে একাধিক অ্যাকাউন্ট হবে না — পরবর্তী সময়ে একই অ্যাকাউন্টে লগইন হবে।</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Smartphone className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>লগইন সফল হলেই সরাসরি আপনার User Dashboard ও সাইটের সব ফিচার খুলে যাবে।</span>
                  </div>
                </div>

                {/* Inline Error */}
                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2.5 leading-relaxed"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Official Google Sign-In CTA */}
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={isSigningIn}
                  className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] disabled:opacity-70 text-slate-900 font-bold text-sm sm:text-base flex items-center justify-center gap-3 shadow-lg shadow-black/30 transition-all cursor-pointer whitespace-nowrap"
                >
                  {isSigningIn ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin text-slate-700 shrink-0" />
                      <span>Google যাচাই হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <GoogleGIcon className="w-5 h-5 shrink-0" />
                      <span>Google দিয়ে লগইন করুন</span>
                    </>
                  )}
                </button>

                <p className="text-center text-[11px] text-slate-400">
                  অথবা সরাসরি Google Sign-In উইন্ডো থেকে আপনার Gmail নির্বাচন করুন
                </p>
              </>
            )}

            {/* Security Notice */}
            <div className="pt-4 border-t border-slate-800/80 flex items-start gap-2.5 text-[11px] text-slate-400 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Google Firebase Authentication দ্বারা নিরাপদ। আপনার কোনো পাসওয়ার্ড বা গোপন তথ্য আমাদের সার্ভারে সরাসরি সংরক্ষণ করা হয় না।
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Minimal Footer */}
      <footer className="py-4 text-center text-[11px] text-slate-500">
        <span>{siteName}</span>
        <span className="mx-2">·</span>
        <span>Secure Gmail Authentication</span>
      </footer>
    </div>
  );
};
