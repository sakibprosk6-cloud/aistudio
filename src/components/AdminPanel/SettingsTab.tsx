import React, { useState, useEffect } from 'react';
import {
  Settings,
  Image as ImageIcon,
  Save,
  CheckCircle,
  AlertCircle,
  Upload,
  AlertTriangle,
  Type,
  ToggleLeft,
  ToggleRight,
  Lock,
  KeyRound,
  Mail,
  ShieldAlert,
  LogOut,
  Eye,
  EyeOff,
  Trash2,
  Globe,
  Search,
  ExternalLink,
} from 'lucide-react';

interface SettingsTabProps {
  authToken: string;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({ authToken }) => {
  // General & Branding Settings
  const [siteName, setSiteName] = useState('APK Converter Bot Studio');
  const [adminName, setAdminName] = useState('SK SAKIB');
  const [adminEmail, setAdminEmail] = useState('sk.sakibpro1@gmail.com');
  const [logoUrl, setLogoUrl] = useState('/assets/default-app-icon.png');
  const [logoHidden, setLogoHidden] = useState(false);
  const [botName, setBotName] = useState('APK Converter Bot');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    'বটটি সাময়িক রক্ষণাবেক্ষণের জন্য স্থগিত রাখা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।'
  );

  // Security Settings
  const [loginAttemptLimit, setLoginAttemptLimit] = useState(5);
  const [otpExpiryMinutes, setOtpExpiryMinutes] = useState(5);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(60);

  // Optional Gmail SMTP OTP Delivery Settings
  const [smtpEmail, setSmtpEmail] = useState('');
  const [smtpAppPassword, setSmtpAppPassword] = useState('');
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [smtpSource, setSmtpSource] = useState<'env' | 'vault' | 'none'>('none');

  // Google SEO & Search Console Settings
  const [googleSiteVerification, setGoogleSiteVerification] = useState('');
  const [seoDescription, setSeoDescription] = useState(
    'Convert any website URL, HTML, or ZIP archive into a signed Android APK online with live Telegram Bot automation and hosting.'
  );

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);

  // UI status loaders
  const [isSavingGeneral, setIsSavingGeneral] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [isLoggingOutAll, setIsLoggingOutAll] = useState(false);
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);
  const [isTestingWelcome, setIsTestingWelcome] = useState(false);
  const [testWelcomeRecipient, setTestWelcomeRecipient] = useState('');
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [logoPreviewError, setLogoPreviewError] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const formatLogoPreviewUrl = (rawUrl?: string) => {
    if (!rawUrl) return '';
    if (rawUrl.startsWith('data:')) return rawUrl;
    const base = rawUrl.split('?')[0];
    return `${base}?t=${Date.now()}`;
  };

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    loadSettings();
  }, [authToken]);

  const loadSettings = async () => {
    try {
      const res = await fetch('/api/admin/settings', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('admin-session-expired'));
        return;
      }
      const data = await res.json();
      if (data.success && data.data) {
        const d = data.data;
        if (d.siteName) setSiteName(d.siteName);
        if (d.adminName) setAdminName(d.adminName);
        if (d.adminEmail) setAdminEmail(d.adminEmail);
        if (d.logoHidden) {
          setLogoHidden(true);
          setLogoUrl('');
          setLogoPreviewError(false);
        } else if (d.logoDataUrl) {
          setLogoHidden(false);
          setLogoUrl(d.logoDataUrl);
          setLogoPreviewError(false);
        } else if (d.logoUrl) {
          setLogoHidden(false);
          setLogoUrl(formatLogoPreviewUrl(d.logoUrl));
          setLogoPreviewError(false);
        } else {
          setLogoHidden(false);
          setLogoUrl('/assets/default-app-icon.png');
          setLogoPreviewError(false);
        }
        if (d.botName) setBotName(d.botName);
        if (d.maintenanceMode !== undefined) setMaintenanceMode(d.maintenanceMode);
        if (d.maintenanceMessage) setMaintenanceMessage(d.maintenanceMessage);
        if (d.loginAttemptLimit) setLoginAttemptLimit(d.loginAttemptLimit);
        if (d.otpExpiryMinutes) setOtpExpiryMinutes(d.otpExpiryMinutes);
        if (d.sessionTimeoutMinutes) setSessionTimeoutMinutes(d.sessionTimeoutMinutes);
        if (typeof d.googleSiteVerification === 'string') {
          setGoogleSiteVerification(d.googleSiteVerification);
        }
        if (typeof d.seoDescription === 'string' && d.seoDescription.trim()) {
          setSeoDescription(d.seoDescription);
        }
        if (d.smtpStatus) {
          setSmtpConfigured(Boolean(d.smtpStatus.configured));
          setSmtpSource(d.smtpStatus.source || 'none');
          if (d.smtpStatus.senderEmail) setSmtpEmail(d.smtpStatus.senderEmail);
        }
      }
    } catch {}
  };

  // 1, 2, 3, 6. Save General & Security Settings
  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingGeneral(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          siteName: siteName.trim(),
          adminName: adminName.trim(),
          adminEmail: adminEmail.trim(),
          loginAttemptLimit: Number(loginAttemptLimit),
          otpExpiryMinutes: Number(otpExpiryMinutes),
          sessionTimeoutMinutes: Number(sessionTimeoutMinutes),
          maintenanceMode,
          maintenanceMessage: maintenanceMessage.trim(),
          botName: botName.trim(),
          googleSiteVerification: googleSiteVerification.trim(),
          seoDescription: seoDescription.trim(),
          ...(smtpEmail.trim() && smtpAppPassword.trim()
            ? { smtpEmail: smtpEmail.trim(), smtpAppPassword: smtpAppPassword.trim() }
            : {}),
        }),
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('admin-session-expired'));
        throw new Error('অ্যাডমিন সেশন শেষ হয়েছে, অনুগ্রহ করে পুনরায় লগইন করুন।');
      }
      const data = await res.json();
      if (data.success) {
        const cleanedCode = data.data?.googleSiteVerification ?? googleSiteVerification.trim();
        setGoogleSiteVerification(cleanedCode);
        if (data.data?.smtpStatus) {
          setSmtpConfigured(Boolean(data.data.smtpStatus.configured));
          setSmtpSource(data.data.smtpStatus.source || 'none');
          if (data.data.smtpStatus.senderEmail) setSmtpEmail(data.data.smtpStatus.senderEmail);
          setSmtpAppPassword('');
        }
        window.dispatchEvent(
          new CustomEvent('site-settings-updated', {
            detail: {
              siteName: siteName.trim(),
              googleSiteVerification: cleanedCode,
              seoDescription: seoDescription.trim(),
            },
          })
        );
        showToast('success', 'সকল সেটিংস সফলভাবে সংরক্ষিত ও আপডেট হয়েছে!');
      } else {
        throw new Error(data.message);
      }
    } catch (err: any) {
      showToast('error', `সংরক্ষণে ত্রুটি: ${err.message}`);
    } finally {
      setIsSavingGeneral(false);
    }
  };

  // 2. Logo Upload
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingLogo(true);
    const formData = new FormData();
    formData.append('logo', file);

    try {
      const res = await fetch('/api/admin/settings/logo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        body: formData,
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('admin-session-expired'));
        throw new Error('অ্যাডমিন সেশন শেষ হয়েছে, অনুগ্রহ করে পুনরায় লগইন করুন।');
      }
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        const nextLogo = data.logoDataUrl || formatLogoPreviewUrl(data.logoUrl || '/assets/site-logo.png');
        setLogoHidden(false);
        setLogoUrl(nextLogo);
        setLogoPreviewError(false);
        window.dispatchEvent(
          new CustomEvent('site-settings-updated', {
            detail: {
              logoUrl: nextLogo,
              logoDataUrl: data.logoDataUrl || '',
              logoHidden: false,
            },
          })
        );
        showToast('success', 'সাইটের লোগো সফলভাবে সেট ও আপডেট করা হয়েছে!');
      } else {
        throw new Error(data?.message || 'লোগো আপলোড ব্যর্থ হয়েছে।');
      }
    } catch (err: any) {
      showToast('error', `লোগো আপলোডে ত্রুটি: ${err.message}`);
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async (mode: 'delete' | 'default' = 'delete') => {
    try {
      const res = await fetch('/api/admin/settings/logo/remove', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ mode }),
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('admin-session-expired'));
        throw new Error('অ্যাডমিন সেশন শেষ হয়েছে, অনুগ্রহ করে পুনরায় লগইন করুন।');
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'লোগো পরিবর্তন করা যায়নি।');
      }
      if (mode === 'default') {
        const nextLogo = formatLogoPreviewUrl(data.logoUrl || '/assets/default-app-icon.png');
        setLogoHidden(false);
        setLogoUrl(nextLogo);
        setLogoPreviewError(false);
        window.dispatchEvent(
          new CustomEvent('site-settings-updated', {
            detail: { logoUrl: nextLogo, logoDataUrl: '', logoHidden: false },
          })
        );
        showToast('success', data.message || 'ডিফল্ট লোগো পুনরায় সেট করা হয়েছে।');
      } else {
        setLogoHidden(true);
        setLogoUrl('');
        setLogoPreviewError(false);
        window.dispatchEvent(
          new CustomEvent('site-settings-updated', {
            detail: { logoUrl: '', logoDataUrl: '', logoHidden: true },
          })
        );
        showToast('success', data.message || 'লোগো সম্পূর্ণভাবে ডিলিট করা হয়েছে!');
      }
    } catch (err: any) {
      showToast('error', err.message || 'লোগো ডিলিট করতে সমস্যা হয়েছে।');
    }
  };

  // 4. Password Change
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast('error', 'নতুন পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না!');
      return;
    }
    if (newPassword.length < 6) {
      showToast('error', 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে!');
      return;
    }

    setIsSavingPassword(true);
    try {
      const res = await fetch('/api/admin/settings/password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', data.message || 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে!');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        throw new Error(data.message);
      }
    } catch (err: any) {
      showToast('error', `পাসওয়ার্ড পরিবর্তনে ত্রুটি: ${err.message}`);
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleTestSmtp = async () => {
    setIsTestingSmtp(true);
    try {
      const res = await fetch('/api/admin/settings/smtp/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          smtpEmail: smtpEmail.trim(),
          smtpAppPassword: smtpAppPassword.trim(),
          recipientEmail: adminEmail.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        if (data.smtpStatus) {
          setSmtpConfigured(Boolean(data.smtpStatus.configured));
          setSmtpSource(data.smtpStatus.source || 'none');
          if (data.smtpStatus.senderEmail) setSmtpEmail(data.smtpStatus.senderEmail);
          setSmtpAppPassword('');
        }
        showToast('success', data.message);
      } else {
        throw new Error(data.message || 'টেস্ট ইমেইল পাঠানো যায়নি।');
      }
    } catch (err: any) {
      showToast('error', err.message || 'টেস্ট ইমেইল পাঠাতে ত্রুটি হয়েছে।');
    } finally {
      setIsTestingSmtp(false);
    }
  };

  const handleTestWelcomeEmail = async () => {
    setIsTestingWelcome(true);
    try {
      const res = await fetch('/api/admin/settings/test-welcome-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          recipient: testWelcomeRecipient.trim() || adminEmail.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', data.message);
      } else {
        throw new Error(data.message || 'টেস্ট Welcome ইমেইল পাঠানো যায়নি।');
      }
    } catch (err: any) {
      showToast('error', err.message || 'টেস্ট Welcome ইমেইল পাঠাতে ত্রুটি হয়েছে।');
    } finally {
      setIsTestingWelcome(false);
    }
  };

  const handleClearSmtp = async () => {
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ clearSmtp: true }),
      });
      const data = await res.json();
      if (data.success) {
        setSmtpConfigured(Boolean(data.data?.smtpStatus?.configured));
        setSmtpSource(data.data?.smtpStatus?.source || 'none');
        setSmtpEmail('');
        setSmtpAppPassword('');
        showToast('success', 'Gmail SMTP তথ্য ভল্ট থেকে মুছে ফেলা হয়েছে।');
      }
    } catch {}
  };

  // 5. Logout All Devices
  const handleLogoutAllDevices = async () => {
    setIsLoggingOutAll(true);
    try {
      const res = await fetch('/api/admin/logout-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success) {
        setConfirmLogoutAll(false);
        localStorage.removeItem('admin_token');
        localStorage.removeItem('admin_user');
        showToast('success', data.message);
        setTimeout(() => window.location.reload(), 1200);
      } else {
        throw new Error(data.message || 'লগআউট ব্যর্থ হয়েছে');
      }
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setIsLoggingOutAll(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`p-4 rounded-2xl text-xs sm:text-sm flex items-center gap-3 border shadow-2xl transition-all z-50 ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle className="w-5 h-5 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
          )}
          <span className="font-medium">{toast.text}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 p-6 sm:p-8 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold mb-3">
            <Settings className="w-3.5 h-3.5 animate-spin-slow" />
            <span>অ্যাডমিন সেটিংস ও নিরাপত্তা কন্ট্রোল</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            সম্পূর্ণ সিস্টেম সেটিংস ও ম্যানেজমেন্ট প্যানেল
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            সাইটের নাম, লোগো, অ্যাডমিন প্রোফাইল, পাসওয়ার্ড পরিবর্তন এবং জিমেইল ওটিপি (OTP) রিসেট সিস্টেম।
          </p>
        </div>
      </div>

      <form onSubmit={handleSaveGeneral} className="space-y-8">
        {/* 1. Site Name Change */}
        <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-6">
            <div className="p-3 rounded-2xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Globe className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">১. সাইটের নাম পরিবর্তন (Site Name)</h3>
              <p className="text-xs text-slate-400">পুরো ওয়েবসাইটের টাইটেল, হেডার এবং ব্র্যান্ড নাম তাৎক্ষণিকভাবে পরিবর্তন হবে</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                বর্তমান ও নতুন সাইটের নাম (Website Title / Name)
              </label>
              <input
                type="text"
                required
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="যেমন: SK SAKIB WEBSITE & APK STUDIO"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-blue-500 rounded-2xl text-sm text-white placeholder-slate-500 outline-none transition-all shadow-inner"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                পরিবর্তন সেভ করার পর সাইট রিফ্রেশ করলে পুরো প্রজেক্টে নতুন নামটি স্থায়ীভাবে কার্যকর হবে।
              </p>
            </div>
          </div>
        </div>

        {/* 2. Site Logo Change */}
        <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-6">
            <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <ImageIcon className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">২. সাইটের লোগো পরিবর্তন (Site Logo)</h3>
              <p className="text-xs text-slate-400">JPG, PNG বা WEBP ফরম্যাটের ছবি আপলোড করুন</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative group shrink-0">
              <div className="w-28 h-28 rounded-3xl bg-slate-950 border-2 border-slate-700 p-2 flex items-center justify-center overflow-hidden shadow-xl">
                {logoHidden || !logoUrl ? (
                  <div className="w-full h-full rounded-2xl border border-dashed border-slate-600 flex flex-col items-center justify-center text-center px-2 gap-1">
                    <Trash2 className="w-5 h-5 text-slate-500" />
                    <span className="text-[10px] font-bold text-slate-400 leading-tight">
                      কোনো লোগো নেই (ডিলিট)
                    </span>
                  </div>
                ) : !logoPreviewError ? (
                  <img
                    key={logoUrl}
                    src={logoUrl}
                    alt="Site Logo Preview"
                    className="w-full h-full object-cover rounded-2xl"
                    onError={() => setLogoPreviewError(true)}
                  />
                ) : (
                  <div className="w-full h-full rounded-2xl bg-emerald-500/15 flex items-center justify-center text-emerald-400 font-extrabold text-lg">
                    APK
                  </div>
                )}
              </div>
              <span className="text-[10px] text-slate-400 block text-center mt-1.5 font-medium">
                {logoHidden || !logoUrl ? 'লোগো ডিলিট করা হয়েছে' : 'লোগো প্রিভিউ'}
              </span>
            </div>

            <div className="flex-1 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                আপনার আপলোড করা লোগোটি ওয়েবসাইটের নেভবার, প্রিভিউ এবং জেনারেট হওয়া APK ফাইলের ডিফল্ট অ্যাপ আইকন হিসেবে স্বয়ংক্রিয়ভাবে ব্যবহৃত হবে। আপনি চাইলে লোগো ডিলিট করতে পারবেন অথবা ডিফল্ট/নতুন লোগো আবার সেট করতে পারবেন।
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-xs font-bold bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 transition-all cursor-pointer shadow-lg shadow-amber-500/20">
                  <Upload className="w-4 h-4" />
                  <span>
                    {isUploadingLogo
                      ? 'আপলোড হচ্ছে...'
                      : logoHidden || !logoUrl
                        ? 'নতুন লোগো সেট করুন'
                        : 'নতুন লোগো আপলোড করুন'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                    disabled={isUploadingLogo}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => handleRemoveLogo('default')}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 transition-all cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>ডিফল্ট লোগো সেট</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRemoveLogo('delete')}
                  disabled={logoHidden || !logoUrl}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-45 disabled:cursor-not-allowed text-rose-300 border border-rose-500/30 transition-all cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{logoHidden || !logoUrl ? 'লোগো ডিলিট করা হয়েছে' : 'লোগো ডিলিট করুন'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Admin Panel Name Change */}
        <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-6">
            <div className="p-3 rounded-2xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Type className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">৩. অ্যাডমিন প্যানেলের নাম পরিবর্তন (Admin Name)</h3>
              <p className="text-xs text-slate-400">অ্যাডমিন প্যানেলে প্রদর্শিত অ্যাডমিনের নাম আপডেট করুন</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">অ্যাডমিন নাম (Admin Profile Name)</label>
              <input
                type="text"
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="যেমন: SK SAKIB"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-purple-500 rounded-2xl text-sm text-white placeholder-slate-500 outline-none transition-all shadow-inner"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">অ্যাডমিন রোল (Role)</label>
              <input
                type="text"
                disabled
                value="Super Administrator"
                className="w-full px-4 py-3 bg-slate-950/50 border border-slate-800 rounded-2xl text-sm text-slate-400 cursor-not-allowed"
              />
            </div>
          </div>
        </div>

        {/* 6. Security Settings */}
        <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-6">
            <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">৬. নিরাপত্তা সেটিংস (Security Settings)</h3>
              <p className="text-xs text-slate-400">অ্যাডমিন জিমেইল, লগইন লিমিট এবং সেশন নিরাপত্তা কনফিগার করুন</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                অ্যাডমিন জিমেইল ঠিকানা (Admin Gmail)
              </label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@gmail.com"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-2xl text-sm text-white placeholder-slate-500 outline-none transition-all shadow-inner"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                এই জিমেইল ঠিকানা লগইন বা ফরগট পাসওয়ার্ড পেজে কখনো দেখানো হবে না — শুধুমাত্র গোপনে এই ইনবক্সে OTP পাঠানো হবে।
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">লগইন প্রচেষ্টা সীমা (Login Attempt Limit)</label>
              <input
                type="number"
                min={3}
                max={10}
                value={loginAttemptLimit}
                onChange={(e) => setLoginAttemptLimit(Number(e.target.value))}
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-2xl text-sm text-white outline-none transition-all shadow-inner"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">ওটিপি মেয়াদ (OTP Expiry - Minutes)</label>
              <input
                type="number"
                min={2}
                max={15}
                value={otpExpiryMinutes}
                onChange={(e) => setOtpExpiryMinutes(Number(e.target.value))}
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-2xl text-sm text-white outline-none transition-all shadow-inner"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">সেশন টাইমআউট (Session Timeout - Minutes)</label>
              <input
                type="number"
                min={15}
                max={240}
                value={sessionTimeoutMinutes}
                onChange={(e) => setSessionTimeoutMinutes(Number(e.target.value))}
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-2xl text-sm text-white outline-none transition-all shadow-inner"
              />
            </div>
          </div>

          {/* Optional Gmail SMTP OTP Delivery Setup */}
          <div className="mt-6 pt-6 border-t border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-cyan-400" />
                <h4 className="text-xs font-bold text-white">
                  জিমেইল OTP ইমেইল সার্ভার (Gmail API সক্রিয় · SMTP App Password ঐচ্ছিক)
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                    smtpConfigured
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  }`}
                >
                  {smtpConfigured ? 'SMTP ও Gmail API সক্রিয়' : 'Gmail API সক্রিয়'}
                </span>
                {smtpConfigured && smtpSource === 'vault' && (
                  <button
                    type="button"
                    onClick={handleClearSmtp}
                    className="text-[11px] text-rose-300 hover:text-rose-200 underline cursor-pointer"
                  >
                    রিমুভ করুন
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                  প্রেরক জিমেইল (Sender Gmail)
                </label>
                <input
                  type="email"
                  value={smtpEmail}
                  onChange={(e) => setSmtpEmail(e.target.value)}
                  placeholder="your-gmail@gmail.com"
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                  Gmail App Password (১৬ অক্ষরের কোড)
                </label>
                <input
                  type="password"
                  value={smtpAppPassword}
                  onChange={(e) => setSmtpAppPassword(e.target.value)}
                  placeholder={smtpConfigured ? 'সংরক্ষিত আছে (পরিবর্তন করতে নতুন দিন)' : 'xxxx xxxx xxxx xxxx'}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none font-mono"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="text-[11px] text-slate-400 leading-relaxed space-y-1">
                <p>
                  📧 প্রাপক জিমেইল: <strong className="text-emerald-300">{adminEmail}</strong> — পাসওয়ার্ড ভুলে গেলে OTP কোড সরাসরি এই জিমেইল ইনবক্সেই যাবে।
                </p>
                <p>
                  💡 App Password পেতে: Google Account → Security → 2-Step Verification চালু করে <strong>App Passwords</strong> থেকে ১৬ অক্ষরের পাসওয়ার্ড তৈরি করে এখানে দিন।
                </p>
              </div>
              <button
                type="button"
                onClick={handleTestSmtp}
                disabled={isTestingSmtp}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 disabled:opacity-50 transition-all cursor-pointer shrink-0"
              >
                {isTestingSmtp ? 'টেস্ট পাঠানো হচ্ছে...' : 'টেস্ট OTP ইমেইল পাঠান'}
              </button>
            </div>

            {/* Auto Welcome Email System Card */}
            <div className="mt-4 p-4 rounded-xl bg-slate-950/70 border border-emerald-500/30 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-white flex items-center gap-2">
                      <span>নতুন সাইন-আপ স্বাগতম ইমেইল (Auto Welcome Email)</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                        স্বয়ংক্রিয় সক্রিয়
                      </span>
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      যে জিমেইল দিয়ে কোনো ইউজার সাইটে নতুন আইডি খুলবে, সাথে সাথে সেই জিমেইলে অ্যাকাউন্ট খোলার বার্তা ও ওয়েলকাম মেসেজ স্বয়ংক্রিয়ভাবে পাঠানো হবে।
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                <input
                  type="email"
                  value={testWelcomeRecipient}
                  onChange={(e) => setTestWelcomeRecipient(e.target.value)}
                  placeholder={`টেস্ট প্রাপক জিমেইল (খালি রাখলে ${adminEmail})`}
                  className="flex-1 px-3.5 py-2 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none"
                />
                <button
                  type="button"
                  onClick={handleTestWelcomeEmail}
                  disabled={isTestingWelcome}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 disabled:opacity-50 transition-all cursor-pointer shrink-0 inline-flex items-center justify-center gap-1.5"
                >
                  <Mail className={`w-3.5 h-3.5 ${isTestingWelcome ? 'animate-bounce' : ''}`} />
                  <span>{isTestingWelcome ? 'পাঠানো হচ্ছে...' : 'টেস্ট Welcome ইমেইল পাঠান'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h4 className="text-xs font-bold text-white">সকল ডিভাইস থেকে লগআউট (Logout All Devices)</h4>
              <p className="text-[11px] text-slate-400">অন্যান্য ব্রাউজার বা ডিভাইসে চালু থাকা অ্যাডমিন সেশনগুলো তাৎক্ষণিকভাবে বাতিল করুন।</p>
            </div>
            {confirmLogoutAll ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-rose-300 font-semibold">নিশ্চিত?</span>
                <button
                  type="button"
                  onClick={handleLogoutAllDevices}
                  disabled={isLoggingOutAll}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isLoggingOutAll ? 'লগআউট হচ্ছে...' : 'হ্যাঁ, সব লগআউট করুন'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLogoutAll(false)}
                  disabled={isLoggingOutAll}
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-all cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmLogoutAll(true)}
                disabled={isLoggingOutAll}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 transition-all cursor-pointer flex items-center gap-2 shrink-0"
              >
                <LogOut className="w-4 h-4" />
                <span>সব ডিভাইস থেকে লগআউট</span>
              </button>
            )}
          </div>
        </div>

        {/* Maintenance Mode Toggle Card */}
        <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight">মেইনটেন্যান্স মোড (Maintenance Mode)</h3>
                <p className="text-xs text-slate-400">আপডেট বা মেরামতের সময় বটের ব্যবহার সাময়িক স্থগিত রাখুন</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMaintenanceMode(!maintenanceMode)}
              className="text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              {maintenanceMode ? (
                <ToggleRight className="w-12 h-12 text-amber-400" />
              ) : (
                <ToggleLeft className="w-12 h-12 text-slate-600" />
              )}
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-2">ইউজারদের জন্য মেইনটেন্যান্স মেসেজ</label>
            <textarea
              rows={3}
              value={maintenanceMessage}
              onChange={(e) => setMaintenanceMessage(e.target.value)}
              className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-2xl text-xs text-white placeholder-slate-500 outline-none leading-relaxed shadow-inner"
            />
          </div>
        </div>

        {/* 7. Google Search Console & SEO Settings */}
        <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
                <Search className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight">
                  ৭. Google Search Console ও SEO সেটিংস
                </h3>
                <p className="text-xs text-slate-400">
                  Google Search Console ভেরিফিকেশন ট্যাগ, Sitemap, Robots.txt ও Meta Description নিয়ন্ত্রণ করুন
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 hover:border-sky-500/60 text-sky-300 text-xs font-semibold transition-all"
              >
                <span>sitemap.xml</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="/robots.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 hover:border-emerald-500/60 text-emerald-300 text-xs font-semibold transition-all"
              >
                <span>robots.txt</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                Google Search Console Verification Code বা সম্পূর্ণ Meta Tag
              </label>
              <input
                type="text"
                value={googleSiteVerification}
                onChange={(e) => setGoogleSiteVerification(e.target.value)}
                placeholder='যেমন: AbCdEf123456 অথবা <meta name="google-site-verification" content="..." />'
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-sky-500 rounded-2xl text-xs sm:text-sm font-mono text-white placeholder-slate-500 outline-none transition-all shadow-inner"
              />
              <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                Google Search Console থেকে পাওয়া <span className="text-sky-300 font-mono">HTML tag</span> বা শুধু{' '}
                <span className="text-sky-300 font-mono">content=&quot;...&quot;</span> কোডটি এখানে পেস্ট করে সেভ করলেই সাইটের{' '}
                <span className="text-emerald-300 font-mono">&lt;head&gt;</span>-এ স্বয়ংক্রিয়ভাবে যুক্ত হয়ে যাবে।
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-semibold text-slate-300">
                  হোমপেজ SEO Meta Description (১২০–১৬০ অক্ষর আদর্শ)
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  {seoDescription.trim().length} / 165 chars
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={320}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Convert any website URL, HTML, or ZIP archive into a signed Android APK online..."
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-sky-500 rounded-2xl text-xs text-white placeholder-slate-500 outline-none leading-relaxed shadow-inner"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 px-4 py-3">
                <p className="text-[11px] text-slate-400">Indexing Status</p>
                <p className="text-xs font-bold text-emerald-400 mt-0.5">index, follow (সক্রিয়)</p>
              </div>
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 px-4 py-3">
                <p className="text-[11px] text-slate-400">Open Graph &amp; Schema</p>
                <p className="text-xs font-bold text-sky-400 mt-0.5">og:tag + JSON-LD যুক্ত</p>
              </div>
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 px-4 py-3">
                <p className="text-[11px] text-slate-400">GSC Tag Status</p>
                <p className={`text-xs font-bold mt-0.5 ${googleSiteVerification.trim() ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {googleSiteVerification.trim() ? 'ভেরিফিকেশন কোড সেট করা আছে' : 'কোড সেট করা হয়নি'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Submit General Settings */}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSavingGeneral}
            className="flex items-center gap-2 px-8 py-3.5 rounded-2xl text-xs sm:text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 transition-all cursor-pointer shadow-xl shadow-emerald-500/20"
          >
            <Save className="w-4 h-4" />
            <span>{isSavingGeneral ? 'সংরক্ষণ করা হচ্ছে...' : 'সেটিংস পরিবর্তন সেভ করুন'}</span>
          </button>
        </div>
      </form>

      {/* 4. Admin Password Change Section */}
      <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-6">
          <div className="p-3 rounded-2xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">৪. পাসওয়ার্ড পরিবর্তন (Change Password)</h3>
            <p className="text-xs text-slate-400">বর্তমান পাসওয়ার্ড যাচাই করে নতুন নিরাপদ পাসওয়ার্ড সেট করুন</p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-6">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-2">বর্তমান পাসওয়ার্ড (Current Password)</label>
            <div className="relative">
              <input
                type={showCurrentPass ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-indigo-500 rounded-2xl text-sm text-white pr-12 outline-none shadow-inner"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPass(!showCurrentPass)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                {showCurrentPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">নতুন পাসওয়ার্ড (New Password)</label>
              <div className="relative">
                <input
                  type={showNewPass ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="কমপক্ষে ৬ অক্ষর"
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-indigo-500 rounded-2xl text-sm text-white pr-12 outline-none shadow-inner"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass(!showNewPass)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">কনফার্ম নতুন পাসওয়ার্ড (Confirm Password)</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="পুনরায় নতুন পাসওয়ার্ড দিন"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-indigo-500 rounded-2xl text-sm text-white outline-none shadow-inner"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSavingPassword}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl text-xs font-bold text-slate-950 bg-indigo-400 hover:bg-indigo-300 disabled:opacity-50 transition-all cursor-pointer shadow-lg shadow-indigo-500/20"
            >
              <KeyRound className="w-4 h-4" />
              <span>{isSavingPassword ? 'পরিবর্তন করা হচ্ছে...' : 'পাসওয়ার্ড আপডেট করুন'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
