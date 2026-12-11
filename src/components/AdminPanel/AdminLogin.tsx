import React, { useState } from 'react';
import {
  Shield,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Mail,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  ArrowLeft,
  Copy,
  Check,
} from 'lucide-react';
import {
  auth,
  authorizeGmailSendAccess,
  formatFirebaseAuthErrorBn,
  getCachedGmailAccessToken,
} from '../../lib/firebase.ts';

interface AdminLoginProps {
  onLoginSuccess: (token: string, user: any) => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Forgot Password Mode: Admin enters their Gmail -> OTP sent to Inbox -> Verify reveals Admin Password + lets Admin change it
  const [viewMode, setViewMode] = useState<'login' | 'forgot'>('login');
  const [forgotStep, setForgotStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email');
  const [forgotEmail, setForgotEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [revealedUsername, setRevealedUsername] = useState('');
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [showRevealedPass, setShowRevealedPass] = useState(true);
  const [copiedPass, setCopiedPass] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [otpBanner, setOtpBanner] = useState<string | null>(null);
  const [isForgotBusy, setIsForgotBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password: password.trim() }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'লগইন ব্যর্থ হয়েছে।');
      }

      localStorage.setItem('admin_token', data.token);
      localStorage.setItem('admin_user', JSON.stringify(data.user));
      onLoginSuccess(data.token, data.user);
    } catch (err: any) {
      setErrorMsg(err.message || 'সার্ভার সংযোগে ত্রুটি ঘটেছে।');
    } finally {
      setIsLoading(false);
    }
  };

  const openForgotPassword = () => {
    setViewMode('forgot');
    setForgotStep('email');
    setForgotEmail('');
    setErrorMsg(null);
    setSuccessMsg(null);
    setOtpCode('');
    setResetToken('');
    setRevealedUsername('');
    setRevealedPassword(null);
    setCopiedPass(false);
    setNewPassword('');
    setConfirmPassword('');
    setOtpBanner(null);
  };

  const backToLogin = () => {
    setViewMode('login');
    setErrorMsg(null);
    setPassword('');
    setRevealedPassword(null);
    setRevealedUsername('');
  };

  const dispatchOtpRequest = async (email: string, accessToken: string | null, idToken: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const res = await fetch('/api/admin/auth/forgot-password/send', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, idToken }),
    });
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = forgotEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('অনুগ্রহ করে আপনার অ্যাডমিন জিমেইল ঠিকানা লিখুন।');
      return;
    }

    setIsForgotBusy(true);
    setErrorMsg(null);

    try {
      const currentAccessToken = getCachedGmailAccessToken();
      const currentIdToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '';

      let attempt = await dispatchOtpRequest(cleanEmail, currentAccessToken, currentIdToken);

      // If SMTP is not set or Gmail OAuth token needs fresh permission, prompt Google permission popup once & resend
      if (!attempt.ok && attempt.data?.needsGmailAuth) {
        try {
          const authRes = await authorizeGmailSendAccess();
          attempt = await dispatchOtpRequest(cleanEmail, authRes.accessToken, authRes.idToken);
        } catch (oauthErr: any) {
          throw new Error(formatFirebaseAuthErrorBn(oauthErr));
        }
      }

      if (!attempt.ok || !attempt.data?.success) {
        throw new Error(attempt.data?.message || 'জিমেইলে ওটিপি (OTP) পাঠানো যায়নি।');
      }

      setOtpBanner(attempt.data.message);
      setForgotStep('otp');
    } catch (err: any) {
      setErrorMsg(err.message || 'জিমেইলে ওটিপি পাঠাতে সমস্যা হয়েছে।');
    } finally {
      setIsForgotBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.trim().length !== 6) {
      setErrorMsg('আপনার জিমেইলে যাওয়া ৬ সংখ্যার ওটিপি (OTP) কোড লিখুন।');
      return;
    }

    setIsForgotBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/auth/forgot-password/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          otp: otpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'ওটিপি যাচাই ব্যর্থ হয়েছে।');
      }
      setResetToken(data.resetToken);
      setRevealedUsername(data.adminUsername || 'Admin');
      setRevealedPassword(typeof data.currentPassword === 'string' ? data.currentPassword : null);
      setShowRevealedPass(true);
      setForgotStep('reset');
    } catch (err: any) {
      setErrorMsg(err.message || 'ওটিপি যাচাই করতে ত্রুটি হয়েছে।');
    } finally {
      setIsForgotBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setErrorMsg('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('নতুন পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না!');
      return;
    }

    setIsForgotBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/auth/forgot-password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          resetToken,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।');
      }
      setForgotStep('done');
    } catch (err: any) {
      setErrorMsg(err.message || 'পাসওয়ার্ড পরিবর্তন করতে ত্রুটি হয়েছে।');
    } finally {
      setIsForgotBusy(false);
    }
  };

  const handleCopyPassword = async () => {
    if (!revealedPassword) return;
    try {
      await navigator.clipboard.writeText(revealedPassword);
      setCopiedPass(true);
      setTimeout(() => setCopiedPass(false), 2000);
    } catch {}
  };

  const useRevealedCredentialsToLogin = () => {
    if (!revealedPassword) return;
    setUsername(revealedUsername || 'Admin');
    setPassword(revealedPassword);
    setViewMode('login');
    setErrorMsg(null);
    setSuccessMsg('যাচাইকৃত অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড বসানো হয়েছে — এখন প্রবেশ করুন।');
  };

  return (
    <div className="max-w-md mx-auto my-8 sm:my-12 p-1">
      <div className="relative rounded-2xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
        {/* Glow accent */}
        <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-48 h-48 bg-emerald-500/10 blur-3xl pointer-events-none rounded-full" />

        {viewMode === 'login' ? (
          <>
            {/* Header */}
            <div className="text-center mb-7 relative">
              <div className="inline-flex p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 mb-4 shadow-inner">
                <Shield className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold text-white tracking-tight">অ্যাডমিন কন্ট্রোল প্যানেল</h2>
              <p className="text-xs text-slate-400 mt-1">সুরক্ষিত অ্যাডমিন প্যানেলে প্রবেশ করুন</p>
            </div>

            {successMsg && (
              <div className="mb-5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="mb-5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">অ্যাডমিন ইউজারনেম</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="অ্যাডমিন ইউজারনেম লিখুন"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950/80 border border-slate-700 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl text-sm text-white placeholder-slate-500 outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">অ্যাডমিন পাসওয়ার্ড</label>
                  <button
                    type="button"
                    onClick={openForgotPassword}
                    className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                  >
                    পাসওয়ার্ড ভুলে গেছেন?
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-950/80 border border-slate-700 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl text-sm text-white placeholder-slate-500 outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full mt-2 py-3 px-4 rounded-xl font-semibold text-sm text-slate-950 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.99] disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                {isLoading ? (
                  <span>যাচাই করা হচ্ছে...</span>
                ) : (
                  <>
                    <span>প্যানেলে প্রবেশ করুন</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Footer & Forgot Password Quick Trigger (zero credentials displayed) */}
            <div className="mt-6 pt-5 border-t border-slate-800/80 text-center">
              <button
                type="button"
                onClick={openForgotPassword}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>পাসওয়ার্ড ভুলে গেছি? জিমেইল দিয়ে পাসওয়ার্ড দেখুন / পরিবর্তন করুন</span>
              </button>
            </div>
          </>
        ) : (
          /* ================= FORGOT PASSWORD (ENTER GMAIL -> OTP -> REVEAL & CHANGE PASSWORD) ================= */
          <div className="relative">
            <button
              type="button"
              onClick={backToLogin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white mb-4 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>লগইন স্ক্রিনে ফিরে যান</span>
            </button>

            <div className="text-center mb-6">
              <div className="inline-flex p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 mb-3 shadow-inner">
                <Mail className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">জিমেইল পাসওয়ার্ড রিকভারি</h2>
              <p className="text-xs text-slate-400 mt-1">
                অ্যাডমিন জিমেইল যাচাই করে বর্তমান পাসওয়ার্ড দেখুন অথবা নতুন পাসওয়ার্ড সেট করুন
              </p>
            </div>

            {/* Step Indicator */}
            <div className="flex items-center justify-center gap-1.5 mb-6 text-[11px] font-semibold">
              <span
                className={`px-2.5 py-1 rounded-md ${
                  forgotStep === 'email' ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                ১. জিমেইল দিন
              </span>
              <span className="text-slate-600">→</span>
              <span
                className={`px-2.5 py-1 rounded-md ${
                  forgotStep === 'otp' ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                ২. OTP কোড
              </span>
              <span className="text-slate-600">→</span>
              <span
                className={`px-2.5 py-1 rounded-md ${
                  forgotStep === 'reset' || forgotStep === 'done'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                ৩. পাসওয়ার্ড দেখুন ও বদলান
              </span>
            </div>

            {errorMsg && (
              <div className="mb-5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Step 1: Enter Admin Gmail (Empty input, zero leaked email) */}
            {forgotStep === 'email' && (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    অ্যাডমিন প্যানেলের জিমেইল ঠিকানা লিখুন
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="your-admin-gmail@gmail.com"
                      autoComplete="off"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-950/80 border border-slate-700 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 outline-none transition-all"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                    🔒 অ্যাডমিন প্যানেলের ভেতরে সেট করা সঠিক জিমেইল দিলেই কেবল সেই জিমেইল ইনবক্সে ৬ সংখ্যার OTP কোড যাবে।
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isForgotBusy}
                  className="w-full py-3 px-4 rounded-xl font-bold text-sm text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer"
                >
                  <span>{isForgotBusy ? 'জিমেইলে OTP পাঠানো হচ্ছে...' : 'জিমেইলে OTP পাঠান'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* Step 2: Enter 6-digit OTP from Gmail Inbox */}
            {forgotStep === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {otpBanner && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs leading-relaxed">
                    📩 {otpBanner}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    জিমেইলে পাওয়া ৬ সংখ্যার OTP কোড
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-4 py-3 bg-slate-950/80 border border-slate-700 focus:border-cyan-500 rounded-xl text-lg font-mono tracking-[0.4em] text-center text-white placeholder-slate-600 outline-none"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="submit"
                    disabled={isForgotBusy}
                    className="flex-1 py-3 px-4 rounded-xl font-bold text-sm text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 transition-all cursor-pointer"
                  >
                    {isForgotBusy ? 'যাচাই হচ্ছে...' : 'OTP যাচাই করুন ও পাসওয়ার্ড দেখুন'}
                  </button>
                  <button
                    type="button"
                    disabled={isForgotBusy}
                    onClick={() => handleSendOtp()}
                    className="py-3 px-4 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>পুনরায় পাঠান</span>
                  </button>
                </div>
              </form>
            )}

            {/* Step 3: Reveal Verified Current Admin Password + Optional Change Password */}
            {forgotStep === 'reset' && (
              <div className="space-y-5">
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      জিমেইল যাচাই সফল! আপনার অ্যাডমিন পাসওয়ার্ড:
                    </span>
                  </div>

                  <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">ইউজারনেম:</span>
                      <span className="font-mono font-bold text-white">{revealedUsername || 'Admin'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-800/80">
                      <span className="text-slate-400 shrink-0">বর্তমান পাসওয়ার্ড:</span>
                      {revealedPassword ? (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono font-bold text-cyan-300 truncate">
                            {showRevealedPass ? revealedPassword : '••••••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowRevealedPass(!showRevealedPass)}
                            className="p-1 text-slate-400 hover:text-white cursor-pointer"
                            title="দেখুন / লুকান"
                          >
                            {showRevealedPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={handleCopyPassword}
                            className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                            title="কপি করুন"
                          >
                            {copiedPass ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      ) : (
                        <span className="text-amber-300 text-[11px] font-medium text-right">
                          আগে সেট করা পাসওয়ার্ড এনক্রিপ্টেড — নিচে নতুন পাসওয়ার্ড সেট করুন
                        </span>
                      )}
                    </div>
                  </div>

                  {revealedPassword && (
                    <button
                      type="button"
                      onClick={useRevealedCredentialsToLogin}
                      className="w-full py-2.5 px-3 rounded-xl font-bold text-xs text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>এই পাসওয়ার্ড দিয়ে লগইন করুন</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Change Password Right Below */}
                <form onSubmit={handleResetPassword} className="space-y-4 pt-4 border-t border-slate-800">
                  <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-emerald-400" />
                    <span>চাইলে এখনই পাসওয়ার্ড পরিবর্তন করুন:</span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">নতুন পাসওয়ার্ড</label>
                    <div className="relative">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="কমপক্ষে ৬ অক্ষর"
                        className="w-full pl-4 pr-10 py-2.5 bg-slate-950/80 border border-slate-700 focus:border-emerald-500 rounded-xl text-sm text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass(!showNewPass)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 cursor-pointer"
                      >
                        {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">কনফার্ম নতুন পাসওয়ার্ড</label>
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="পুনরায় নতুন পাসওয়ার্ড দিন"
                      className="w-full px-4 py-2.5 bg-slate-950/80 border border-slate-700 focus:border-emerald-500 rounded-xl text-sm text-white outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isForgotBusy}
                    className="w-full py-3 px-4 rounded-xl font-bold text-sm text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 transition-all cursor-pointer shadow-lg shadow-emerald-500/20"
                  >
                    {isForgotBusy ? 'সেভ করা হচ্ছে...' : 'নতুন পাসওয়ার্ড সেভ করুন'}
                  </button>
                </form>
              </div>
            )}

            {/* Step 4: Success -> Return to Login with New Password */}
            {forgotStep === 'done' && (
              <div className="text-center space-y-4 py-2">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <h3 className="text-base font-bold text-white">নতুন পাসওয়ার্ড সফলভাবে সেট হয়েছে!</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  আপনার পাসওয়ার্ড পরিবর্তন সম্পন্ন হয়েছে। এখন আপনার নতুন পাসওয়ার্ড দিয়ে অ্যাডমিন প্যানেলে লগইন করুন।
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSuccessMsg('নতুন পাসওয়ার্ড সেট হয়েছে! এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন।');
                    backToLogin();
                  }}
                  className="w-full py-3 px-4 rounded-xl font-bold text-sm text-slate-950 bg-emerald-400 hover:bg-emerald-300 transition-all cursor-pointer shadow-lg shadow-emerald-500/20"
                >
                  নতুন পাসওয়ার্ড দিয়ে লগইন করুন
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
