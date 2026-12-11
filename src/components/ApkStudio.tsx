import React, { useState, useRef } from 'react';
import {
  Globe,
  UploadCloud,
  FileCode,
  Archive,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  QrCode,
  Download,
  Settings2,
  RefreshCw,
  Sparkles,
  Eye,
  Link2,
  Send,
} from 'lucide-react';
import { BuildResult } from '../types.ts';
import { PhonePreviewModal } from './PhonePreviewModal.tsx';
import { downloadViaBlobSafe } from '../utils/browserHelpers.ts';

interface ApkStudioProps {
  onBuildComplete?: (build: BuildResult) => void;
  onOpenTelegramConnect?: () => void;
  telegramBotConnected?: boolean;
}

export const ApkStudio: React.FC<ApkStudioProps> = ({
  onBuildComplete,
  onOpenTelegramConnect,
  telegramBotConnected = false,
}) => {
  const [sourceMode, setSourceMode] = useState<'url' | 'file'>('url');
  const [siteUrl, setSiteUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [appName, setAppName] = useState('');
  const [isAppNameManual, setIsAppNameManual] = useState(false);
  const [packageName, setPackageName] = useState('');
  const [versionName, setVersionName] = useState('1.0.0');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape' | 'unspecified'>('portrait');
  const [fullscreen, setFullscreen] = useState(false);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconPreview, setIconPreview] = useState<string | null>(null);

  const [isBuilding, setIsBuilding] = useState(false);
  const [isDownloadingApk, setIsDownloadingApk] = useState(false);
  const [buildStep, setBuildStep] = useState(0);
  const [buildStatusMsg, setBuildStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedBuild, setCompletedBuild] = useState<BuildResult | null>(null);

  // Phone preview
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');

  // QR Code visibility
  const [showQrModal, setShowQrModal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const iconInputRef = useRef<HTMLInputElement>(null);

  const handleUrlChange = (url: string) => {
    setSiteUrl(url);
    setErrorMsg(null);
    setCompletedBuild(null);

    // Auto extract App Name and valid Android package name from domain
    try {
      let clean = url.trim().replace(/^[<"'`]+|[>"'`]+$/g, '');
      if (!clean) {
        if (!isAppNameManual) setAppName('');
        setPackageName('');
        return;
      }
      if (!/^https?:\/\//i.test(clean)) {
        clean = `https://${clean}`;
      }
      const parsed = new URL(clean);
      const host = parsed.hostname.replace(/^www\./, '');
      const domain = host.split('.')[0] || 'App';
      const formattedName = domain.charAt(0).toUpperCase() + domain.slice(1);

      if (!isAppNameManual) {
        setAppName(formattedName);
      }
      let pkgSlug = domain.toLowerCase().replace(/[^a-z0-9]/g, '') || 'app';
      if (!/^[a-z]/.test(pkgSlug)) {
        pkgSlug = `app${pkgSlug}`;
      }
      setPackageName(`com.apkconverter.${pkgSlug}`);
    } catch {}
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setErrorMsg(null);
      setCompletedBuild(null);

      // Auto-populate App Name if empty
      const baseName = file.name.replace(/\.[^/.]+$/, '');
      if (!appName || appName === 'Web App') {
        setAppName(baseName.replace(/[-_]/g, ' '));
      }
      if (!packageName) {
        const cleanSlug = baseName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'app';
        setPackageName(`com.apkconverter.${cleanSlug}`);
      }

      // If single HTML file, read for preview
      if (file.name.endsWith('.html') || file.name.endsWith('.htm')) {
        const reader = new FileReader();
        reader.onload = (event) => {
          setPreviewHtml((event.target?.result as string) || '');
        };
        reader.readAsText(file);
      }
    }
    e.target.value = '';
  };

  const handleIconChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setIconFile(file);
      const reader = new FileReader();
      reader.onload = (event) => {
        setIconPreview((event.target?.result as string) || null);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleDownloadApk = async () => {
    if (!completedBuild || isDownloadingApk) return;
    setErrorMsg(null);
    setIsDownloadingApk(true);
    try {
      await downloadViaBlobSafe(completedBuild.downloadUrl, completedBuild.fileName);
    } catch (err: any) {
      setErrorMsg(err?.message || 'APK ডাউনলোড করা যায়নি।');
    } finally {
      setIsDownloadingApk(false);
    }
  };

  const loadSampleUrl = (url: string, name: string) => {
    setSourceMode('url');
    setSiteUrl(url);
    setAppName(name);
    setIsAppNameManual(false);
    setPackageName(`com.apkconverter.${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`);
    setCompletedBuild(null);
    setErrorMsg(null);
  };

  const loadSampleTemplate = (type: 'game' | 'calculator' | 'portfolio') => {
    setSourceMode('file');
    let sampleHtml = '';
    let sampleName = '';

    if (type === 'game') {
      sampleName = 'Tap Bird Game';
      sampleHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
  <title>Tap Bird</title>
  <style>
    body { margin:0; overflow:hidden; background:#1e293b; font-family:sans-serif; text-align:center; color:#fff; }
    canvas { display:block; margin:auto; background:#0f172a; }
    #score { position:absolute; top:20px; left:0; width:100%; font-size:28px; font-weight:bold; }
  </style>
</head>
<body>
  <div id="score">Score: <span id="s">0</span></div>
  <canvas id="c" width="320" height="480"></canvas>
  <script>
    const c = document.getElementById('c'), ctx = c.getContext('2d');
    let bird = { y: 200, vy: 0 }, pipes = [], score = 0, over = false;
    function flap() { if(over){ reset(); return; } bird.vy = -6; }
    window.addEventListener('pointerdown', flap);
    function reset() { bird.y = 200; bird.vy = 0; pipes = []; score = 0; over = false; }
    setInterval(() => { if(!over) pipes.push({ x: 320, h: Math.random()*200 + 80, pass: false }); }, 1600);
    function loop() {
      ctx.clearRect(0, 0, 320, 480);
      bird.vy += 0.35; bird.y += bird.vy;
      ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(60, bird.y, 14, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#38bdf8';
      for(let p of pipes) {
        p.x -= 2.5;
        ctx.fillRect(p.x, 0, 40, p.h - 60);
        ctx.fillRect(p.x, p.h + 60, 40, 480);
        if(!p.pass && p.x < 60) { p.pass = true; score++; document.getElementById('s').innerText = score; }
        if(p.x < 74 && p.x + 40 > 46 && (bird.y - 14 < p.h - 60 || bird.y + 14 > p.h + 60)) over = true;
      }
      if(bird.y > 470 || bird.y < 10) over = true;
      if(over) { ctx.fillStyle = '#f87171'; ctx.font = '22px sans-serif'; ctx.fillText('Game Over! Tap to retry', 45, 240); }
      requestAnimationFrame(loop);
    }
    loop();
  </script>
</body>
</html>`;
    } else {
      sampleName = 'Fast Calculator';
      sampleHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Calculator</title>
  <style>
    * { box-sizing: border-box; }
    body { margin:0; background:#090d16; color:#fff; font-family:system-ui; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:16px; }
    .box { width:100%; max-width:320px; background:#131c2e; border:1px solid #1e293b; border-radius:24px; padding:20px; }
    #res { width:100%; height:64px; background:#0a0f1d; border-radius:14px; text-align:right; font-size:32px; font-weight:bold; padding:16px; margin-bottom:16px; color:#10b981; }
    .grid { display:grid; grid-template-columns:repeat(4, 1fr); gap:10px; }
    button { height:56px; border-radius:14px; border:none; background:#1e293b; color:#fff; font-size:18px; font-weight:600; cursor:pointer; }
    button.op { background:#047857; color:#fff; }
    button.eq { background:#10b981; color:#0f172a; grid-column:span 2; }
    button.c { background:#ef4444; }
  </style>
</head>
<body>
  <div class="box">
    <div id="res">0</div>
    <div class="grid">
      <button class="c" onclick="clr()">C</button>
      <button onclick="press('/')" class="op">÷</button>
      <button onclick="press('*')" class="op">×</button>
      <button onclick="press('-')" class="op">-</button>
      <button onclick="press('7')">7</button>
      <button onclick="press('8')">8</button>
      <button onclick="press('9')">9</button>
      <button onclick="press('+')" class="op">+</button>
      <button onclick="press('4')">4</button>
      <button onclick="press('5')">5</button>
      <button onclick="calc()" class="eq">=</button>
      <button onclick="press('0')">0</button>
    </div>
  </div>
  <script>
    let v = '';
    function press(n) { v += n; document.getElementById('res').innerText = v; }
    function clr() { v = ''; document.getElementById('res').innerText = '0'; }
    function calc() { try { v = String(eval(v)); document.getElementById('res').innerText = v; } catch(e){ document.getElementById('res').innerText = 'Err'; v = ''; } }
  </script>
</body>
</html>`;
    }

    const file = new File([sampleHtml], `${sampleName.toLowerCase().replace(/\s+/g, '-')}.html`, {
      type: 'text/html',
    });
    setSelectedFile(file);
    setAppName(sampleName);
    setPackageName(`com.apkconverter.${sampleName.toLowerCase().replace(/[^a-z0-9]/g, '')}`);
    setPreviewHtml(sampleHtml);
    setCompletedBuild(null);
    setErrorMsg(null);
  };

  const handleStartBuild = async () => {
    if (sourceMode === 'url' && !siteUrl.trim()) {
      setErrorMsg('অনুগ্রহ করে একটি বৈধ ওয়েবসাইট লিংক (যেমন: https://google.com) প্রবেশ করান।');
      return;
    }

    if (sourceMode === 'file' && !selectedFile) {
      setErrorMsg('অনুগ্রহ করে একটি .html বা .zip ফাইল নির্বাচন করুন।');
      return;
    }

    setIsBuilding(true);
    setErrorMsg(null);
    setCompletedBuild(null);
    setBuildStep(1);
    setBuildStatusMsg(
      sourceMode === 'url'
        ? 'ওয়েবসাইট লিংক যাচাই এবং সংযোগ প্রস্তুত করা হচ্ছে...'
        : 'ফাইল আপলোড এবং ভ্যালিডেশন করা হচ্ছে...'
    );

    const formData = new FormData();
    if (sourceMode === 'url') {
      formData.append('siteUrl', siteUrl.trim());
    } else if (selectedFile) {
      formData.append('file', selectedFile);
    }

    formData.append('appName', appName || (sourceMode === 'url' ? 'Web App' : selectedFile?.name.replace(/\.[^/.]+$/, '') || 'My App'));
    formData.append('packageName', packageName);
    formData.append('versionName', versionName);
    formData.append('orientation', orientation);
    formData.append('fullscreen', String(fullscreen));
    if (iconFile) {
      formData.append('icon', iconFile);
    }

    try {
      setBuildStep(2);
      setBuildStatusMsg('AndroidManifest.xml এবং WebView আর্কিটেকচার কনফিগার করা হচ্ছে...');

      const response = await fetch('/api/build/upload', {
        method: 'POST',
        body: formData,
      });

      setBuildStep(3);
      setBuildStatusMsg('Web Assets, অফলাইন ফলব্যাক স্ক্রিন এবং রিসোর্স বান্ডিল করা হচ্ছে...');

      const rawText = await response.text();
      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`সার্ভার রেসপন্স ত্রুটি (${response.status}): অনুগ্রহ করে আবার চেষ্টা করুন।`);
      }

      setBuildStep(4);
      setBuildStatusMsg('Debug Keystore v1 দিয়ে APK সাইন এবং ভ্যালিডেশন সম্পন্ন হচ্ছে...');

      if (!response.ok || !data?.success) {
        throw new Error(data?.message || 'APK তৈরিতে ত্রুটি ঘটেছে।');
      }

      setBuildStep(5);
      setBuildStatusMsg('✅ APK প্রস্তুত!');
      setCompletedBuild(data.data);
      onBuildComplete?.(data.data);
    } catch (err: any) {
      setErrorMsg(err.message || 'বিল্ড ব্যর্থ হয়েছে।');
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Hero Intro */}
      <div className="border-b border-slate-800 pb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              APK কনভার্টার স্টুডিও
            </h1>
            <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
              যেকোনো <strong className="text-emerald-400">ওয়েবসাইট লিংক</strong> অথবা <strong className="text-emerald-400">HTML / ZIP ফাইল</strong> থেকে মুহূর্তের মধ্যে সম্পূর্ণ সাইন করা এবং সরাসরি ইনস্টলযোগ্য <strong className="text-white">Android APK</strong> তৈরি করুন।
            </p>
          </div>
          {onOpenTelegramConnect && (
            <button
              type="button"
              onClick={onOpenTelegramConnect}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2AABEE] to-[#229ED9] hover:from-sky-400 hover:to-[#2AABEE] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 transition-all cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Connect Telegram Bot</span>
              {telegramBotConnected && (
                <span className="text-[11px] font-bold text-emerald-950">· Connected</span>
              )}
            </button>
          )}
        </div>

        {/* Quick Sample Links & Templates */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">দ্রুত টেস্ট করার লিংক:</span>
          <button
            type="button"
            onClick={() => loadSampleUrl('https://wikipedia.org', 'Wikipedia')}
            className="px-2.5 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            🌐 Wikipedia.org
          </button>
          <button
            type="button"
            onClick={() => loadSampleUrl('https://news.ycombinator.com', 'HackerNews')}
            className="px-2.5 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            🌐 Hacker News
          </button>
          <button
            type="button"
            onClick={() => loadSampleTemplate('game')}
            className="px-2.5 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            🎮 Tap Bird Game (.html)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Source Selection & Configuration Form (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Source Mode Toggle: URL vs File */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <span>১. ইনপুট সোর্স নির্বাচন করুন</span>
              </h2>

              {/* Segmented Control */}
              <div className="flex items-center p-1 bg-slate-950 rounded-lg border border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setSourceMode('url')}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                    sourceMode === 'url'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>সাইট লিংক (URL)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('file')}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                    sourceMode === 'file'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>ফাইল (.html / .zip)</span>
                </button>
              </div>
            </div>

            {/* Mode 1: Website URL Input */}
            {sourceMode === 'url' && (
              <div className="space-y-3 pt-1">
                <label className="block text-xs font-medium text-slate-400">
                  ওয়েবসাইটের ঠিকানা বা লিংক (Website URL)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Link2 className="w-4 h-4 text-emerald-400" />
                  </div>
                  <input
                    type="text"
                    inputMode="url"
                    value={siteUrl}
                    onChange={(e) => handleUrlChange(e.target.value)}
                    placeholder="https://yourwebsite.com অথবা www.daraz.com.bd"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono transition-colors"
                  />
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  💡 যেকোনো লাইভ ওয়েবসাইটের লিংক দিলে সেটি পিওর অ্যান্ড্রয়েড WebView অ্যাপে পরিণত হবে। অ্যাপে অফলাইন ডিটেকশন ও অটো-রিফ্রেশ থাকবে।
                </p>
              </div>
            )}

            {/* Mode 2: File Upload (HTML or ZIP) */}
            {sourceMode === 'file' && (
              <div className="space-y-3 pt-1">
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-all ${
                    selectedFile
                      ? 'border-emerald-500/50 bg-emerald-500/5'
                      : 'border-slate-700 hover:border-slate-500 bg-slate-950/40'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".html,.htm,.zip"
                    className="hidden"
                    onChange={handleFileChange}
                  />

                  {selectedFile ? (
                    <div className="flex flex-col items-center">
                      {selectedFile.name.endsWith('.zip') ? (
                        <Archive className="w-10 h-10 text-emerald-400 mb-2" />
                      ) : (
                        <FileCode className="w-10 h-10 text-emerald-400 mb-2" />
                      )}
                      <p className="text-sm font-semibold text-white truncate max-w-xs">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                        {(selectedFile.size / 1024).toFixed(1)} KB · ফাইল প্রস্তুত
                      </p>
                      <span className="mt-3 text-xs text-emerald-400 underline">
                        অন্য ফাইল পরিবর্তন করতে ক্লিক করুন
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      <UploadCloud className="w-10 h-10 text-slate-500 mb-2" />
                      <p className="text-sm font-medium text-slate-300">
                        এখানে ক্লিক করে .html অথবা .zip ফাইল নির্বাচন করুন
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        ZIP ফাইলের ভেতরে অবশ্যই <code className="text-slate-300 font-mono">index.html</code> থাকতে হবে
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Android App Configuration */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-emerald-400" />
              <span>২. Android অ্যাপ সেটিংস</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  অ্যাপের নাম (App Name)
                </label>
                <input
                  type="text"
                  value={appName}
                  onChange={(e) => {
                    setAppName(e.target.value);
                    setIsAppNameManual(Boolean(e.target.value.trim()));
                  }}
                  placeholder="যেমন: My Super App"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  প্যাকেজ আইডি (Package Name)
                </label>
                <input
                  type="text"
                  value={packageName}
                  onChange={(e) => setPackageName(e.target.value)}
                  placeholder="com.apkconverter.myapp"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono text-xs focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  ভার্সন (Version Name)
                </label>
                <input
                  type="text"
                  value={versionName}
                  onChange={(e) => setVersionName(e.target.value)}
                  placeholder="1.0.0"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono text-xs focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  স্ক্রিন ওরিয়েন্টেশন (Orientation)
                </label>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as any)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors"
                >
                  <option value="portrait">পোর্ট্রেট (Portrait - সাধারণ ওয়েবসাইট)</option>
                  <option value="landscape">ল্যান্ডস্কেপ (Landscape - গেম বা ভিডিও)</option>
                  <option value="unspecified">অটো রোটেট (Auto-Rotate)</option>
                </select>
              </div>
            </div>

            {/* Custom Icon & Fullscreen Toggle */}
            <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  onClick={() => iconInputRef.current?.click()}
                  className="w-12 h-12 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center overflow-hidden cursor-pointer hover:border-slate-600 transition-colors"
                  title="কাস্টম আইকন পরিবর্তন করুন"
                >
                  {iconPreview ? (
                    <img src={iconPreview} alt="App Icon" className="w-full h-full object-cover" />
                  ) : (
                    <Smartphone className="w-5 h-5 text-slate-500" />
                  )}
                </div>
                <input
                  ref={iconInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={handleIconChange}
                />
                <div>
                  <button
                    type="button"
                    onClick={() => iconInputRef.current?.click()}
                    className="text-xs text-slate-300 hover:text-white underline cursor-pointer"
                  >
                    {iconFile ? 'আইকন পরিবর্তন করুন' : 'কাস্টম অ্যাপ আইকন আপলোড'}
                  </button>
                  <p className="text-[11px] text-slate-500">PNG বা JPEG (192×192 রেকমেন্ডেড)</p>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={fullscreen}
                  onChange={(e) => setFullscreen(e.target.checked)}
                  className="rounded border-slate-700 text-emerald-500 focus:ring-0 focus:ring-offset-0 bg-slate-950"
                />
                <span>ফুলস্ক্রিন মোড (স্ট্যাটাস বার লুকান)</span>
              </label>
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleStartBuild}
                disabled={isBuilding || (sourceMode === 'url' ? !siteUrl.trim() : !selectedFile)}
                className="w-full py-3.5 px-4 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-bold text-sm rounded-lg shadow-sm shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isBuilding ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>APK তৈরি হচ্ছে... ({buildStep}/5)</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {sourceMode === 'url' ? 'ওয়েবসাইট থেকে Android APK তৈরি করুন' : 'ফাইল থেকে Android APK তৈরি করুন'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <div>
                  <p className="font-semibold">APK তৈরি করা যায়নি:</p>
                  <p className="mt-0.5">{errorMsg}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Build Status & Result Card (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Real-time Build Progress Monitor */}
          {isBuilding && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4 animate-pulse">
              <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                <span>বিল্ড পাইপলাইন চলমান</span>
                <span className="tabular-nums font-bold text-emerald-400">
                  {Math.round((buildStep / 5) * 100)}%
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-emerald-400 h-full transition-all duration-300"
                  style={{ width: `${(buildStep / 5) * 100}%` }}
                ></div>
              </div>

              <div className="p-3 bg-slate-950 rounded-lg text-xs font-mono text-emerald-300 border border-slate-800/80">
                <p className="flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                  <span>{buildStatusMsg}</span>
                </p>
              </div>
            </div>
          )}

          {/* Completed APK Card */}
          {completedBuild ? (
            <div className="bg-slate-900 border border-emerald-500/30 rounded-xl p-5 space-y-4 shadow-lg shadow-emerald-500/5">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold text-lg">
                    APK
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white leading-tight">
                      {completedBuild.appName}
                    </h3>
                    <p className="text-xs text-slate-400 font-mono mt-0.5 truncate max-w-[200px]">
                      {completedBuild.packageName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>বিল্ড সফল</span>
                </div>
              </div>

              {/* Specs Table */}
              <div className="border-t border-b border-slate-800 py-3 text-xs space-y-2">
                {completedBuild.siteUrl && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">সাইট লিংক:</span>
                    <span className="text-emerald-400 font-mono text-[11px] truncate max-w-[180px]">
                      {completedBuild.siteUrl}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">ফাইলের নাম:</span>
                  <span className="text-slate-200 font-mono text-[11px] truncate max-w-[180px]">
                    {completedBuild.fileName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">ফাইলের আকার:</span>
                  <span className="text-slate-200 font-mono tabular-nums font-semibold">
                    {completedBuild.fileSizeFormatted}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">স্বাক্ষর:</span>
                  <span className="text-emerald-400 font-mono text-[11px]">Debug Keystore v1</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">SHA-256:</span>
                  <span className="text-slate-500 font-mono text-[10px] truncate max-w-[170px]" title={completedBuild.sha256}>
                    {completedBuild.sha256.slice(0, 16)}...
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleDownloadApk}
                  disabled={isDownloadingApk}
                  className="w-full py-2.5 px-4 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                >
                  {isDownloadingApk ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isDownloadingApk
                      ? 'ডাউনলোড হচ্ছে...'
                      : `APK ডাউনলোড করুন (${completedBuild.fileSizeFormatted})`}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQrModal(!showQrModal)}
                    className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>ফোনের QR কোড</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (completedBuild.siteUrl) {
                        setPreviewHtml(
                          `<iframe src="${completedBuild.siteUrl}" style="width:100%;height:100%;border:none;"></iframe>`
                        );
                      }
                      setIsPreviewOpen(true);
                    }}
                    className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>লাইভ প্রিভিউ</span>
                  </button>
                </div>
              </div>

              {/* QR Code Popup */}
              {showQrModal && (
                <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-center space-y-3">
                  <p className="text-xs text-slate-300 font-medium">
                    অ্যান্ড্রয়েড ফোনের ক্যামেরা দিয়ে স্ক্যান করে সরাসরি ডাউনলোড করুন:
                  </p>
                  <div className="flex justify-center p-2 bg-white rounded-lg inline-block mx-auto">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(
                        window.location.origin + completedBuild.downloadUrl
                      )}`}
                      alt="Download QR"
                      className="w-32 h-32"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono truncate">
                    {window.location.origin + completedBuild.downloadUrl}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-6 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-slate-800/80 flex items-center justify-center text-slate-500">
                <Globe className="w-6 h-6 text-emerald-400" />
              </div>
              <h3 className="text-sm font-semibold text-slate-300">
                যেকোনো সাইট লিংক বা ফাইল দিয়ে APK তৈরি করুন
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
                যেকোনো ওয়েবসাইটের লিংক (যেমন: <code className="text-slate-400">https://facebook.com</code>) অথবা আপনার নিজস্ব HTML/ZIP ফাইল দিয়ে সরাসরি ইনস্টলযোগ্য Android APK তৈরি হবে।
              </p>
            </div>
          )}

          {/* Android Installation Tip */}
          <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 text-xs space-y-2 text-slate-400">
            <h4 className="font-semibold text-slate-300 flex items-center gap-1.5">
              <span>💡 ফোনে ইনস্টল করার টিপস:</span>
            </h4>
            <p className="leading-relaxed">
              এই APK-টি সরাসরি অ্যান্ড্রয়েড ডিবাগ কি দিয়ে স্বাক্ষরিত, তাই ফোনে ইনস্টল করার সময় "Install from unknown sources" অথবা "Install anyway" নির্বাচন করলেই অ্যাপটি ইনস্টল হয়ে যাবে।
            </p>
          </div>
        </div>
      </div>

      {/* Phone Preview Modal */}
      <PhonePreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        appName={appName || 'Android App'}
        previewHtml={previewHtml}
        siteUrl={siteUrl}
        downloadUrl={completedBuild?.downloadUrl}
      />
    </div>
  );
};
