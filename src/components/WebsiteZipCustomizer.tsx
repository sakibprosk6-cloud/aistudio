import React, { useState, useRef } from 'react';
import {
  Upload,
  FileArchive,
  Globe,
  CheckCircle,
  AlertCircle,
  Loader2,
  Download,
  Rocket,
  Image as ImageIcon,
  Palette,
  Code2,
  Shield,
  FilePlus,
  Wrench,
  Sparkles,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { downloadViaBlobSafe } from '../utils/browserHelpers.ts';

interface InspectedFileItem {
  path: string;
  sizeFormatted: string;
  type: string;
  status: 'updated' | 'created' | 'checked';
}

interface CustomizeReport {
  id: string;
  zipFileName: string;
  zipSizeFormatted: string;
  websiteName: string;
  websiteUrl: string;
  totalFilesInOriginalZip: number;
  totalFilesInUpdatedZip: number;
  htmlFilesCount: number;
  cssFilesCount: number;
  jsFilesCount: number;
  imageFilesCount: number;
  fixedButtonsCount: number;
  fixedLinksCount: number;
  appliedPalette: {
    primary: string;
    background: string;
    surface: string;
    text: string;
    source: string;
  };
  createdFiles: string[];
  modifiedFiles: string[];
  inspectedFiles: InspectedFileItem[];
  appliedActions: string[];
}

export const WebsiteZipCustomizer: React.FC = () => {
  // 1. Website Information
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [websiteName, setWebsiteName] = useState('');

  // 2. ZIP File Upload
  const [zipFile, setZipFile] = useState<File | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  // 3. Checkboxes (কী কী পরিবর্তন করতে চান?)
  const [changes, setChanges] = useState({
    fullRedesign: true,
    changeLogo: false,
    changeBackground: false,
    changeImages: false,
    fixButtonsAndLinks: true,
    createNewPage: false,
    modifyCode: false,
    createAdminPanel: false,
    otherChanges: false,
  });

  // Contextual asset & customization inputs
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bgImageFile, setBgImageFile] = useState<File | null>(null);
  const [replacementImages, setReplacementImages] = useState<File[]>([]);
  const [bgColor, setBgColor] = useState('#090d16');
  const [accentColor, setAccentColor] = useState('#2563eb');
  const [newPageName, setNewPageName] = useState('about');
  const [newPageTitle, setNewPageTitle] = useState('আমাদের সম্পর্কে');
  const [newPageContent, setNewPageContent] = useState('');
  const [customHtml, setCustomHtml] = useState('');
  const [customCss, setCustomCss] = useState('');
  const [customJs, setCustomJs] = useState('');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('admin123');
  const [otherNotes, setOtherNotes] = useState('');

  // 4. নতুন ডিজাইন
  const [referenceUrl, setReferenceUrl] = useState('');
  const [designStyle, setDesignStyle] = useState('');

  // 5. Final Settings
  const [finalSettings, setFinalSettings] = useState({
    inspectAllFiles: true,
    replaceOldDesign: true,
    makeButtonsWorking: true,
    makeResponsive: true,
    outputUpdatedZip: true,
  });

  // Execution & Result states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [report, setReport] = useState<CustomizeReport | null>(null);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [isHostingLive, setIsHostingLive] = useState(false);
  const [hostedLiveUrl, setHostedLiveUrl] = useState<string | null>(null);

  const toggleChange = (key: keyof typeof changes) => {
    setChanges((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleFinal = (key: keyof typeof finalSettings) => {
    setFinalSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setHostedLiveUrl(null);

    if (!zipFile) {
      setErrorMsg('অনুগ্রহ করে প্রথমে আপনার ওয়েবসাইটের ZIP ফাইল আপলোড করুন।');
      return;
    }

    let cleanSiteUrl = websiteUrl.trim();
    if (cleanSiteUrl && !/^https?:\/\//i.test(cleanSiteUrl)) {
      cleanSiteUrl = `https://${cleanSiteUrl}`;
      setWebsiteUrl(cleanSiteUrl);
    }

    let cleanRefUrl = referenceUrl.trim();
    if (cleanRefUrl && !/^https?:\/\//i.test(cleanRefUrl)) {
      cleanRefUrl = `https://${cleanRefUrl}`;
      setReferenceUrl(cleanRefUrl);
    }

    setIsSubmitting(true);
    setProgress(20);
    const timer = setInterval(() => {
      setProgress((prev) => (prev >= 88 ? prev : prev + 14));
    }, 220);

    try {
      const formData = new FormData();
      formData.append('zipFile', zipFile);
      if (changes.changeLogo && logoFile) {
        formData.append('logoFile', logoFile);
      }
      if (changes.changeBackground && bgImageFile) {
        formData.append('bgImageFile', bgImageFile);
      }
      if (changes.changeImages && replacementImages.length > 0) {
        replacementImages.forEach((img) => formData.append('imageFiles', img));
      }

      formData.append(
        'options',
        JSON.stringify({
          websiteUrl: cleanSiteUrl,
          websiteName: websiteName.trim(),
          changes,
          finalSettings,
          referenceUrl: cleanRefUrl,
          designStyle: designStyle.trim(),
          bgColor,
          accentColor,
          newPageName: newPageName.trim(),
          newPageTitle: newPageTitle.trim(),
          newPageContent: newPageContent.trim(),
          customHtml,
          customCss,
          customJs,
          adminUsername: adminUsername.trim() || 'admin',
          adminPassword: adminPassword.trim() || 'admin123',
          otherNotes: otherNotes.trim(),
        })
      );

      const res = await fetch('/api/site-customizer/process', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => null);
      clearInterval(timer);
      setProgress(100);

      if (!res.ok || !data?.success || !data?.data) {
        throw new Error(data?.message || 'ZIP ফাইল আপডেট করতে সমস্যা হয়েছে।');
      }

      setReport(data.data);
      setSuccessMsg('✅ আপনার ওয়েবসাইটের ZIP ফাইল পরীক্ষা ও সম্পূর্ণ আপডেট সম্পন্ন হয়েছে!');
    } catch (err: any) {
      clearInterval(timer);
      setProgress(0);
      setErrorMsg(`ত্রুটি: ${err?.message || 'সার্ভারে সংযোগ করা যায়নি'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadUpdatedZip = async () => {
    if (!report || isDownloadingZip) return;
    setIsDownloadingZip(true);
    setErrorMsg(null);
    try {
      await downloadViaBlobSafe(`/api/site-customizer/download/${report.id}`, report.zipFileName);
      setSuccessMsg(`✅ "${report.zipFileName}" সফলভাবে ডাউনলোড হয়েছে!`);
    } catch (err: any) {
      setErrorMsg(`ডাউনলোডে ত্রুটি: ${err?.message || 'আবার চেষ্টা করুন'}`);
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleHostUpdatedZip = async () => {
    if (!report || isHostingLive) return;
    setIsHostingLive(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/site-customizer/host/${report.id}`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.data?.liveUrl) {
        throw new Error(data?.message || 'লাইভ হোস্টিং করা যায়নি।');
      }
      setHostedLiveUrl(data.data.liveUrl);
      setSuccessMsg('🚀 আপডেট করা ওয়েবসাইটটি সফলভাবে লাইভ হোস্ট হয়েছে!');
    } catch (err: any) {
      setErrorMsg(`হোস্টিংয়ে ত্রুটি: ${err?.message || 'সমস্যা হয়েছে'}`);
    } finally {
      setIsHostingLive(false);
    }
  };

  const resetForm = () => {
    setZipFile(null);
    setReport(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    setHostedLiveUrl(null);
    setProgress(0);
  };

  const changeItems: Array<{ key: keyof typeof changes; label: string; icon: React.ReactNode }> = [
    { key: 'fullRedesign', label: 'সম্পূর্ণ ওয়েবসাইট ডিজাইন পরিবর্তন', icon: <Palette className="w-4 h-4 text-cyan-400" /> },
    { key: 'changeLogo', label: 'লোগো পরিবর্তন', icon: <Sparkles className="w-4 h-4 text-emerald-400" /> },
    { key: 'changeBackground', label: 'ব্যাকগ্রাউন্ড পরিবর্তন', icon: <Palette className="w-4 h-4 text-blue-400" /> },
    { key: 'changeImages', label: 'ছবি পরিবর্তন', icon: <ImageIcon className="w-4 h-4 text-cyan-400" /> },
    { key: 'fixButtonsAndLinks', label: 'বাটন ও লিংক ঠিক করা', icon: <Wrench className="w-4 h-4 text-emerald-400" /> },
    { key: 'createNewPage', label: 'নতুন পেজ তৈরি', icon: <FilePlus className="w-4 h-4 text-blue-400" /> },
    { key: 'modifyCode', label: 'HTML, CSS ও JavaScript পরিবর্তন', icon: <Code2 className="w-4 h-4 text-emerald-400" /> },
    { key: 'createAdminPanel', label: 'Admin Panel তৈরি', icon: <Shield className="w-4 h-4 text-amber-400" /> },
    { key: 'otherChanges', label: 'অন্যান্য পরিবর্তন', icon: <Wrench className="w-4 h-4 text-slate-400" /> },
  ];

  const finalItems: Array<{ key: keyof typeof finalSettings; label: string }> = [
    { key: 'inspectAllFiles', label: 'ZIP ফাইলের সব ফাইল পরীক্ষা করতে হবে' },
    { key: 'replaceOldDesign', label: 'পুরোনো ডিজাইনের পরিবর্তে নতুন ডিজাইন বসাতে হবে' },
    { key: 'makeButtonsWorking', label: 'সব বাটন ও লিংক কার্যকর করতে হবে' },
    { key: 'makeResponsive', label: 'মোবাইল ও কম্পিউটারে Responsive করতে হবে' },
    { key: 'outputUpdatedZip', label: 'সম্পূর্ণ আপডেট করা ZIP ফাইল দিতে হবে' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-8 pb-16">
      {/* Header Section */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-cyan-400 font-semibold">
            <span>আমার সাইট কাস্টমাইজার</span>
            <span aria-hidden="true">·</span>
            <span>ZIP থেকে সম্পূর্ণ পরিবর্তন</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
            Website ZIP Upload &amp; Full Customization Form
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            আপনার ওয়েবসাইটের ZIP ফাইল আপলোড করে নাম, লোগো, ডিজাইন, ব্যাকগ্রাউন্ড, বাটন-লিংক, নতুন পেজ ও অ্যাডমিন প্যানেলসহ সবকিছু পরিবর্তন করে আপডেট করা ZIP ডাউনলোড করুন।
          </p>
        </div>

        {report && (
          <button
            type="button"
            onClick={resetForm}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>নতুন ZIP আপলোড</span>
          </button>
        )}
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-3 text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-emerald-300 text-sm">
          <CheckCircle className="w-5 h-5 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Main Customization Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Website Information */}
        <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 space-y-5">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="text-lg font-bold text-white">১. Website Information</h2>
            <p className="text-xs text-slate-400 mt-0.5">আপনার ওয়েবসাইটের URL এবং নতুন নাম লিখুন</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cust-site-url" className="block text-xs font-semibold text-slate-300 mb-2">
                Website URL
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="cust-site-url"
                  type="text"
                  inputMode="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full pl-10 pr-4 py-3 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cust-site-name" className="block text-xs font-semibold text-slate-300 mb-2">
                Website Name
              </label>
              <input
                id="cust-site-name"
                type="text"
                value={websiteName}
                onChange={(e) => setWebsiteName(e.target.value)}
                placeholder="যেমন: আমার ওয়েবসাইট"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 outline-none"
              />
            </div>
          </div>
        </section>

        {/* Section 2: ZIP File Upload */}
        <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="text-lg font-bold text-white">২. ZIP File Upload</h2>
            <p className="text-xs text-slate-400 mt-0.5">আপনার বর্তমান ওয়েবসাইটের সম্পূর্ণ ZIP ফাইলটি নির্বাচন করুন</p>
          </div>

          <div className="p-6 rounded-xl bg-slate-950 border border-dashed border-slate-700 hover:border-cyan-500/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-400 shrink-0">
                <FileArchive className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">
                  {zipFile ? zipFile.name : 'Upload Website ZIP File'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  {zipFile
                    ? `ফাইলের সাইজ: ${(zipFile.size / 1024).toFixed(1)} KB`
                    : 'শুধুমাত্র .zip ফাইল সাপোর্ট করে (সর্বোচ্চ 50MB)'}
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setZipFile(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => zipInputRef.current?.click()}
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs sm:text-sm font-bold text-white flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 text-cyan-400" />
                <span>{zipFile ? 'অন্য ZIP বাছুন' : 'Choose ZIP File'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Section 3: What to Change? */}
        <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 space-y-5">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="text-lg font-bold text-white">৩. কী কী পরিবর্তন করতে চান?</h2>
            <p className="text-xs text-slate-400 mt-0.5">প্রয়োজনীয় পরিবর্তনগুলোতে টিক দিন এবং নিচে বিবরণ/ফাইল যুক্ত করুন</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {changeItems.map((item) => {
              const checked = changes[item.key];
              return (
                <label
                  key={item.key}
                  className={`p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors min-h-[46px] ${
                    checked
                      ? 'bg-cyan-500/10 border-cyan-500/40 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleChange(item.key)}
                    className="w-4 h-4 accent-cyan-400 shrink-0 cursor-pointer"
                  />
                  {item.icon}
                  <span className="text-xs sm:text-sm font-medium">{item.label}</span>
                </label>
              );
            })}
          </div>

          {/* Contextual Controls for Selected Customizations */}
          {(changes.changeLogo ||
            changes.changeBackground ||
            changes.changeImages ||
            changes.createNewPage ||
            changes.modifyCode ||
            changes.createAdminPanel ||
            changes.otherChanges) && (
            <div className="pt-4 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
              {changes.changeLogo && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <label className="block text-xs font-bold text-emerald-300">নতুন লোগো আপলোড করুন (PNG/JPG/WEBP/SVG)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      setLogoFile(e.target.files?.[0] || null);
                    }}
                    className="block w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-300 hover:file:bg-emerald-500/30 cursor-pointer"
                  />
                  {logoFile && <p className="text-[11px] text-emerald-400">নির্বাচিত: {logoFile.name}</p>}
                </div>
              )}

              {changes.changeBackground && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <label className="block text-xs font-bold text-blue-300">ব্যাকগ্রাউন্ড রঙ বা ছবি সেট করুন</label>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">ব্যাকগ্রাউন্ড:</span>
                      <input
                        type="color"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="w-10 h-9 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">অ্যাকসেন্ট:</span>
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="w-10 h-9 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                      />
                    </div>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setBgImageFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-500/20 file:text-blue-300 cursor-pointer"
                  />
                </div>
              )}

              {changes.changeImages && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <label className="block text-xs font-bold text-cyan-300">নতুন ছবিগুলো আপলোড করুন (একাধিক ছবি দিতে পারবেন)</label>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      const files = e.target.files ? Array.from(e.target.files) : [];
                      setReplacementImages(files);
                    }}
                    className="block w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-cyan-500/20 file:text-cyan-300 cursor-pointer"
                  />
                  {replacementImages.length > 0 && (
                    <p className="text-[11px] text-cyan-400">{replacementImages.length}টি ছবি যুক্ত হয়েছে</p>
                  )}
                </div>
              )}

              {changes.createNewPage && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <label className="block text-xs font-bold text-blue-300">নতুন পেজের তথ্য</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newPageName}
                      onChange={(e) => setNewPageName(e.target.value)}
                      placeholder="পেজের ফাইল নাম (যেমন about)"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      value={newPageTitle}
                      onChange={(e) => setNewPageTitle(e.target.value)}
                      placeholder="পেজের শিরোনাম"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={newPageContent}
                    onChange={(e) => setNewPageContent(e.target.value)}
                    placeholder="নতুন পেজের বিবরণ লিখুন..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
              )}

              {changes.createAdminPanel && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <label className="block text-xs font-bold text-amber-300">নতুন Admin Panel লগইন তথ্য</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder="Admin Username"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Admin Password"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                  </div>
                </div>
              )}

              {changes.modifyCode && (
                <div className="md:col-span-2 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <label className="block text-xs font-bold text-emerald-300">কাস্টম HTML, CSS ও JavaScript কোড যুক্ত করুন</label>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <textarea
                      rows={3}
                      value={customHtml}
                      onChange={(e) => setCustomHtml(e.target.value)}
                      placeholder="অতিরিক্ত HTML কোড..."
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-emerald-300 outline-none"
                    />
                    <textarea
                      rows={3}
                      value={customCss}
                      onChange={(e) => setCustomCss(e.target.value)}
                      placeholder="অতিরিক্ত CSS কোড..."
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-cyan-300 outline-none"
                    />
                    <textarea
                      rows={3}
                      value={customJs}
                      onChange={(e) => setCustomJs(e.target.value)}
                      placeholder="অতিরিক্ত JavaScript কোড..."
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-amber-300 outline-none"
                    />
                  </div>
                </div>
              )}

              {changes.otherChanges && (
                <div className="md:col-span-2 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <label className="block text-xs font-bold text-slate-300">অন্যান্য পরিবর্তনের বিবরণ</label>
                  <textarea
                    rows={2}
                    value={otherNotes}
                    onChange={(e) => setOtherNotes(e.target.value)}
                    placeholder="আপনার বিশেষ কোনো চাহিদা বা নির্দেশনা লিখুন..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {/* Section 4: New Design */}
        <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 space-y-5">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="text-lg font-bold text-white">৪. নতুন ডিজাইন</h2>
            <p className="text-xs text-slate-400 mt-0.5">রেফারেন্স সাইটের লিংক এবং কেমন ডিজাইন চান তা উল্লেখ করুন</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cust-ref-url" className="block text-xs font-semibold text-slate-300 mb-2">
                Reference Website URL
              </label>
              <input
                id="cust-ref-url"
                type="text"
                inputMode="url"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://reference-site.com (ঐচ্ছিক)"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 outline-none"
              />
            </div>

            <div>
              <label htmlFor="cust-design-style" className="block text-xs font-semibold text-slate-300 mb-2">
                কী ধরনের ডিজাইন চান
              </label>
              <input
                id="cust-design-style"
                type="text"
                value={designStyle}
                onChange={(e) => setDesignStyle(e.target.value)}
                placeholder="যেমন: আধুনিক ডার্ক ব্লু / সবুজ ই-কমার্স / সাদা ক্লিন মিনিমাল"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl text-sm text-white placeholder-slate-500 outline-none"
              />
            </div>
          </div>
        </section>

        {/* Section 5: Final Settings */}
        <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="text-lg font-bold text-white">৫. Final Settings</h2>
            <p className="text-xs text-slate-400 mt-0.5">আপডেট প্রক্রিয়ার চূড়ান্ত নির্দেশনা নিশ্চিত করুন</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {finalItems.map((item) => {
              const checked = finalSettings[item.key];
              return (
                <label
                  key={item.key}
                  className={`p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors min-h-[46px] ${
                    checked
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleFinal(item.key)}
                    className="w-4 h-4 accent-emerald-400 shrink-0 cursor-pointer"
                  />
                  <span className="text-xs sm:text-sm font-medium">{item.label}</span>
                </label>
              );
            })}
          </div>
        </section>

        {/* Progress Bar during processing */}
        {isSubmitting && (
          <div className="p-4 rounded-xl bg-slate-900 border border-cyan-500/30 space-y-2">
            <div className="flex justify-between text-xs font-semibold text-cyan-300">
              <span>ZIP ফাইল পরীক্ষা ও ওয়েবসাইট আপডেট করা হচ্ছে...</span>
              <span className="tabular-nums">{progress}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 hover:from-blue-400 hover:to-emerald-300 disabled:opacity-50 text-slate-950 font-black text-sm sm:text-base tracking-wide flex items-center justify-center gap-2.5 cursor-pointer shadow-xl shadow-cyan-500/20 transition-all"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>ওয়েবসাইট আপডেট হচ্ছে...</span>
            </>
          ) : (
            <>
              <Upload className="w-5 h-5" />
              <span>UPLOAD &amp; UPDATE WEBSITE</span>
            </>
          )}
        </button>
      </form>

      {/* Output & Download Results Section */}
      {report && (
        <section className="rounded-2xl bg-slate-900 border border-emerald-500/35 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-5">
            <div>
              <h3 className="text-xl font-bold text-white">আপডেট সম্পন্ন: {report.zipFileName}</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1 tabular-nums">
                <span>মূল ফাইল: {report.totalFilesInOriginalZip}টি</span>
                <span aria-hidden="true">·</span>
                <span>আপডেট করা ZIP: {report.totalFilesInUpdatedZip}টি ({report.zipSizeFormatted})</span>
                <span aria-hidden="true">·</span>
                <span>পরিবর্তিত: {report.modifiedFiles.length}টি</span>
                <span aria-hidden="true">·</span>
                <span>নতুন তৈরি: {report.createdFiles.length}টি</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadUpdatedZip}
                disabled={isDownloadingZip}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-bold text-sm flex items-center gap-2 cursor-pointer shadow-lg whitespace-nowrap"
              >
                {isDownloadingZip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{isDownloadingZip ? 'ডাউনলোড হচ্ছে...' : 'আপডেট করা ZIP ডাউনলোড করুন'}</span>
              </button>

              <button
                type="button"
                onClick={handleHostUpdatedZip}
                disabled={isHostingLive}
                className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {isHostingLive ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4 text-cyan-400" />}
                <span>{isHostingLive ? 'হোস্ট হচ্ছে...' : 'লাইভ প্রিভিউ দেখুন'}</span>
              </button>
            </div>
          </div>

          {hostedLiveUrl && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-300">আপডেট করা ওয়েবসাইটটি লাইভ হয়েছে:</div>
                <div className="text-xs font-mono text-white truncate mt-0.5">{hostedLiveUrl}</div>
              </div>
              <a
                href={hostedLiveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>সাইট খুলুন</span>
              </a>
            </div>
          )}

          {/* Applied Changes Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-white">সম্পন্নকৃত পরিবর্তনসমূহ</h4>
              <ul className="space-y-2 text-xs text-slate-300">
                {report.appliedActions.map((act, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{act}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-bold text-white">ফাইল পরীক্ষার সারসংক্ষেপ</h4>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-400 block">HTML পেজ</span>
                  <span className="text-base font-bold text-white">{report.htmlFilesCount}টি</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-400 block">CSS ও JS ফাইল</span>
                  <span className="text-base font-bold text-white">{report.cssFilesCount + report.jsFilesCount}টি</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-400 block">ছবি ও মিডিয়া</span>
                  <span className="text-base font-bold text-white">{report.imageFilesCount}টি</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-400 block">প্রয়োগকৃত থিম রঙ</span>
                  <span className="text-sm font-mono font-bold text-cyan-300">{report.appliedPalette.primary}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Inspected Files Table */}
          <div className="space-y-2">
            <h4 className="text-sm font-bold text-white">পরীক্ষিত ও আপডেটকৃত ফাইল তালিকা</h4>
            <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 divide-y divide-slate-800/80 text-xs">
              {report.inspectedFiles.map((f, i) => (
                <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-4">
                  <span className="font-mono text-slate-200 truncate">{f.path}</span>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="text-slate-400">{f.sizeFormatted}</span>
                    <span
                      className={
                        f.status === 'created'
                          ? 'text-emerald-400 font-semibold'
                          : f.status === 'updated'
                          ? 'text-cyan-400 font-semibold'
                          : 'text-slate-400'
                      }
                    >
                      {f.status === 'created' ? 'নতুন তৈরি' : f.status === 'updated' ? 'আপডেট হয়েছে' : 'পরীক্ষিত'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
