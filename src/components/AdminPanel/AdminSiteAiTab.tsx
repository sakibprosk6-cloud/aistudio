import React, { useState, useEffect, useRef } from 'react';
import {
  Wand2,
  Send,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Save,
  Palette,
  Type,
  Megaphone,
  Code2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Globe,
  ExternalLink,
} from 'lucide-react';

interface AdminSiteAiTabProps {
  authToken: string;
}

interface SiteControlState {
  siteName: string;
  adminName: string;
  botName: string;
  defaultAppName: string;
  siteTagline: string;
  seoDescription: string;
  announcementBanner: string;
  announcementType: 'emerald' | 'cyan' | 'amber' | 'rose';
  themeAccent: 'emerald' | 'cyan' | 'blue' | 'purple' | 'amber' | 'rose';
  siteColorHex: string;
  siteColorName: string;
  siteColorId: number;
  footerText: string;
  customSectionTitle: string;
  customSectionHtml: string;
  customCss: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
}

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  changedFields?: string[];
  applied?: boolean;
}

const DEFAULT_STATE: SiteControlState = {
  siteName: 'APK Converter Bot Studio',
  adminName: 'SK SAKIB',
  botName: 'APK Converter Bot',
  defaultAppName: 'APK Converter Bot Studio',
  siteTagline: '',
  seoDescription: '',
  announcementBanner: '',
  announcementType: 'emerald',
  themeAccent: 'emerald',
  siteColorHex: '',
  siteColorName: '',
  siteColorId: 0,
  footerText: '',
  customSectionTitle: '',
  customSectionHtml: '',
  customCss: '',
  maintenanceMode: false,
  maintenanceMessage: '',
};

const QUICK_PROMPTS = [
  'আমার সাইটের নাম পরিবর্তন করে SAKIB STUDIO PRO করে দাও',
  'রঙ কোড #7C3AED দিয়ে পুরো ওয়েবসাইটের রং পরিবর্তন করে দাও',
  'উপরে একটি নতুন অ্যানাউন্সমেন্ট ব্যানার যোগ করো: "নতুন আপডেট! এখন আরও দ্রুত APK তৈরি হচ্ছে"',
  'ড্যাশবোর্ডে আমার ওয়েবসাইটের জন্য একটি প্রিমিয়াম ফিচার ও সাপোর্ট সেকশন তৈরি করে দাও',
  'সব কাস্টম ব্যানার ও ডিজাইন রিসেট করে ডিফল্ট অবস্থায় ফিরিয়ে নাও',
];

const THEME_ACCENTS: Array<{ id: SiteControlState['themeAccent']; label: string; dotClass: string }> = [
  { id: 'emerald', label: 'Emerald', dotClass: 'bg-emerald-400' },
  { id: 'cyan', label: 'Cyan', dotClass: 'bg-cyan-400' },
  { id: 'blue', label: 'Blue', dotClass: 'bg-blue-400' },
  { id: 'purple', label: 'Purple', dotClass: 'bg-purple-400' },
  { id: 'amber', label: 'Amber', dotClass: 'bg-amber-400' },
  { id: 'rose', label: 'Rose', dotClass: 'bg-rose-400' },
];

export const AdminSiteAiTab: React.FC<AdminSiteAiTabProps> = ({ authToken }) => {
  const [siteState, setSiteState] = useState<SiteControlState>(DEFAULT_STATE);
  const [isLoading, setIsLoading] = useState(true);
  const [isSendingAi, setIsSendingAi] = useState(false);
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [showAdvancedCode, setShowAdvancedCode] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [messages, setMessages] = useState<ChatItem[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'স্বাগতম! আমি আপনার শক্তিশালী Admin Site AI। আমাকে বাংলায় বা ইংরেজিতে বলুন — আমি আপনার সাইটের নাম পরিবর্তন, ট্যাগলাইন, অ্যানাউন্সমেন্ট ব্যানার, থিম কালার, ফুটার, SEO বা নতুন কাস্টম সেকশন সরাসরি আপনার লাইভ সাইটে সেট করে দেব।',
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const broadcastSiteUpdate = (updated: SiteControlState) => {
    window.dispatchEvent(new CustomEvent('site-settings-updated', { detail: updated }));
  };

  const loadSiteState = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/ai/site-state', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        window.dispatchEvent(new Event('admin-session-expired'));
        return;
      }
      const data = await res.json();
      if (data.success && data.data) {
        setSiteState({ ...DEFAULT_STATE, ...data.data });
      }
    } catch {
      setStatusBanner({ type: 'error', text: 'সাইটের বর্তমান তথ্য লোড করা যায়নি।' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSiteState();
  }, [authToken]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleRunAiCommand = async (promptText?: string) => {
    const cleanPrompt = String(promptText ?? instruction).trim();
    if (!cleanPrompt || isSendingAi) return;

    const userMsg: ChatItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanPrompt,
    };

    const nextHistory = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, userMsg]);
    if (!promptText) setInstruction('');
    setIsSendingAi(true);
    setStatusBanner(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch('/api/admin/ai/site-command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          instruction: cleanPrompt,
          history: nextHistory,
        }),
      });
      clearTimeout(timeoutId);
      if (res.status === 401) {
        window.dispatchEvent(new Event('admin-session-expired'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'AI কমান্ড প্রসেস করা যায়নি।');
      }

      if (data.data) {
        const merged = { ...DEFAULT_STATE, ...data.data };
        setSiteState(merged);
        if (data.applyChanges) {
          broadcastSiteUpdate(merged);
          setStatusBanner({
            type: 'success',
            text: `✨ AI সফলভাবে পরিবর্তন লাইভ সাইটে প্রয়োগ করেছে! (${(data.changedFields || []).join(', ')})`,
          });
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: data.reply,
          changedFields: data.changedFields || [],
          applied: Boolean(data.applyChanges),
        },
      ]);
    } catch (err: any) {
      clearTimeout(timeoutId);
      const errText =
        err?.name === 'AbortError'
          ? 'AI উত্তর দিতে অতিরিক্ত সময় নিচ্ছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : err?.message || 'AI সার্ভারে সমস্যা হয়েছে।';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: `⚠️ ${errText}`,
        },
      ]);
      setStatusBanner({ type: 'error', text: errText });
    } finally {
      setIsSendingAi(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingManual(true);
    setStatusBanner(null);

    try {
      const res = await fetch('/api/admin/ai/site-customize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(siteState),
      });
      if (res.status === 401) {
        window.dispatchEvent(new Event('admin-session-expired'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'সেভ করা যায়নি।');
      }
      if (data.data) {
        const merged = { ...DEFAULT_STATE, ...data.data };
        setSiteState(merged);
        broadcastSiteUpdate(merged);
      }
      setStatusBanner({ type: 'success', text: data.message || 'সাইটের নাম ও পরিবর্তন সেভ হয়েছে!' });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'সেভ করতে ত্রুটি হয়েছে।' });
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleResetCustomization = async () => {
    setIsSavingManual(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/admin/ai/site-customize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ resetAll: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'রিসেট করা যায়নি।');
      }
      if (data.data) {
        const merged = { ...DEFAULT_STATE, ...data.data };
        setSiteState(merged);
        broadcastSiteUpdate(merged);
      }
      setStatusBanner({ type: 'success', text: 'সব কাস্টম ডিজাইন ও ব্যানার ডিফল্ট অবস্থায় রিসেট হয়েছে!' });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'রিসেট ব্যর্থ হয়েছে।' });
    } finally {
      setIsSavingManual(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2">
        <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
        <span className="text-xs font-semibold">AI সাইট কন্ট্রোলার লোড হচ্ছে...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
            <Wand2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white">
              শক্তিশালী AI সাইট এডিটর ও কন্ট্রোলার
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              AI-কে বলে অথবা ডানপাশ থেকে সরাসরি আপনার সাইটের নাম, থিম, অ্যানাউন্সমেন্ট, SEO ও কাস্টম সেকশন লাইভ পরিবর্তন করুন।
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('navigate-app-tab', { detail: 'dashboard' }))}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-400 hover:bg-emerald-300 text-slate-950 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>লাইভ সাইটে দেখুন</span>
          </button>
          <button
            type="button"
            onClick={handleResetCustomization}
            disabled={isSavingManual}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>ডিজাইন রিসেট</span>
          </button>
        </div>
      </div>

      {/* Live Website Snapshot Strip */}
      <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <span className="text-slate-400 block text-[11px]">বর্তমান সাইটের নাম</span>
          <span className="font-bold text-white truncate block">{siteState.siteName}</span>
        </div>
        <div>
          <span className="text-slate-400 block text-[11px]">অ্যাক্টিভ থিম</span>
          <span className="font-bold text-cyan-300 capitalize">{siteState.themeAccent}</span>
        </div>
        <div>
          <span className="text-slate-400 block text-[11px]">অ্যানাউন্সমেন্ট ব্যানার</span>
          <span className="font-semibold text-emerald-300 truncate block">
            {siteState.announcementBanner ? siteState.announcementBanner : 'নেই'}
          </span>
        </div>
        <div>
          <span className="text-slate-400 block text-[11px]">কাস্টম সেকশন / CSS</span>
          <span className="font-semibold text-slate-200">
            {siteState.customSectionHtml || siteState.customCss ? 'সক্রিয় আছে' : 'ডিফল্ট'}
          </span>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Conversational AI Command Center */}
        <div className="xl:col-span-7 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col overflow-hidden min-h-[540px]">
          <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span className="text-xs sm:text-sm font-bold text-white">AI সাইট আর্কিটেক্ট কমান্ড</span>
            </div>
            <span className="text-[11px] font-mono text-emerald-400">Live Site Sync Active</span>
          </div>

          {/* Quick Command Chips */}
          <div className="px-4 py-3 border-b border-slate-800/70 bg-slate-950/30 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q, idx) => (
              <button
                key={idx}
                type="button"
                disabled={isSendingAi}
                onClick={() => handleRunAiCommand(q)}
                className="text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-emerald-500/15 hover:text-emerald-300 hover:border-emerald-500/30 border border-slate-700/80 text-slate-300 transition-colors text-left cursor-pointer disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[380px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-emerald-500/20 border border-emerald-500/35 text-emerald-100'
                      : 'bg-slate-950/90 border border-slate-800 text-slate-200'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.applied && msg.changedFields && msg.changedFields.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-800 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-emerald-400">লাইভ আপডেট হয়েছে:</span>
                      {msg.changedFields.map((field) => (
                        <span
                          key={field}
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                        >
                          {field}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {isSendingAi && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3 bg-slate-950/90 border border-slate-800 text-xs text-cyan-300 flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>AI আপনার নির্দেশনা অনুযায়ী ওয়েবসাইট পরিবর্তন করছে...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunAiCommand();
            }}
            className="p-4 border-t border-slate-800 bg-slate-950/70 flex gap-2"
          >
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="AI-কে লিখুন (যেমন: আমার সাইটের নাম SK STUDIO রাখো, উপরে নোটিশ দাও...)"
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-500 text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
            />
            <button
              type="submit"
              disabled={isSendingAi || !instruction.trim()}
              className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>নির্দেশ দিন</span>
            </button>
          </form>
        </div>

        {/* Right: Direct Manual Live Editor & Site Renamer */}
        <form
          onSubmit={handleSaveManual}
          className="xl:col-span-5 rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-400" />
              <span>সরাসরি সাইটের নাম ও পরিবর্তন</span>
            </h4>
            <span className="text-[11px] text-slate-400">তাৎক্ষণিক সেভ</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-emerald-400" />
              <span>ওয়েবসাইটের নাম (Site Name)</span>
            </label>
            <input
              type="text"
              required
              value={siteState.siteName}
              onChange={(e) => setSiteState({ ...siteState, siteName: e.target.value })}
              placeholder="আপনার ওয়েবসাইটের নাম লিখুন"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-sm text-white font-semibold outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              সাইটের ট্যাগলাইন / উপ-শিরোনাম
            </label>
            <input
              type="text"
              value={siteState.siteTagline}
              onChange={(e) => setSiteState({ ...siteState, siteTagline: e.target.value })}
              placeholder="যেমন: দ্রুত ও নিরাপদ Android APK কনভার্টার প্ল্যাটফর্ম"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-xs text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Megaphone className="w-3.5 h-3.5 text-cyan-400" />
              <span>টপ অ্যানাউন্সমেন্ট ব্যানার (ঐচ্ছিক)</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={siteState.announcementBanner}
                onChange={(e) => setSiteState({ ...siteState, announcementBanner: e.target.value })}
                placeholder="সাইটের উপরে যেকোনো নোটিশ লিখুন..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-500 text-xs text-white outline-none"
              />
              <select
                value={siteState.announcementType}
                onChange={(e) =>
                  setSiteState({
                    ...siteState,
                    announcementType: e.target.value as SiteControlState['announcementType'],
                  })
                }
                className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200 outline-none"
              >
                <option value="emerald">সবুজ</option>
                <option value="cyan">নীল</option>
                <option value="amber">হলুদ</option>
                <option value="rose">লাল</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-purple-400" />
              <span>থিম অ্যাক্সেন্ট ও সরাসরি রঙ কোড (Color Code)</span>
            </label>
            <div className="grid grid-cols-3 gap-2 mb-2.5">
              {THEME_ACCENTS.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setSiteState({ ...siteState, themeAccent: theme.id })}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-all ${
                    siteState.themeAccent === theme.id
                      ? 'bg-slate-800 border-emerald-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${theme.dotClass}`} />
                  <span>{theme.label}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(siteState.siteColorHex) ? siteState.siteColorHex : '#10B981'}
                onChange={(e) => {
                  const hex = e.target.value.toUpperCase();
                  setSiteState({
                    ...siteState,
                    siteColorHex: hex,
                    siteColorName: `কালার কোড (${hex})`,
                    siteColorId: 0,
                  });
                }}
                className="w-10 h-9 rounded-lg border border-slate-700 bg-slate-950 p-0.5 cursor-pointer shrink-0"
              />
              <input
                type="text"
                value={siteState.siteColorHex}
                onChange={(e) =>
                  setSiteState({
                    ...siteState,
                    siteColorHex: e.target.value,
                    siteColorName: e.target.value.trim() ? `কালার কোড (${e.target.value.trim()})` : '',
                    siteColorId: 0,
                  })
                }
                placeholder="সাইটের রঙ কোড লিখুন (যেমন #EF4444 বা rgb(239,68,68))"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-xs font-mono text-white outline-none"
              />
              {siteState.siteColorHex && (
                <button
                  type="button"
                  onClick={() =>
                    setSiteState({
                      ...siteState,
                      siteColorHex: '',
                      siteColorName: '',
                      siteColorId: 0,
                    })
                  }
                  className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300 border border-slate-700 cursor-pointer shrink-0"
                >
                  ক্লিয়ার
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              ফুটার টেক্সট (ঐচ্ছিক)
            </label>
            <input
              type="text"
              value={siteState.footerText}
              onChange={(e) => setSiteState({ ...siteState, footerText: e.target.value })}
              placeholder="খালি রাখলে ডিফল্ট ফুটার দেখাবে"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-xs text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              SEO Meta Description
            </label>
            <textarea
              rows={2}
              value={siteState.seoDescription}
              onChange={(e) => setSiteState({ ...siteState, seoDescription: e.target.value })}
              placeholder="Google সার্চ রেজাল্টে দেখানোর জন্য সাইটের সংক্ষিপ্ত বর্ণনা..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-xs text-white outline-none resize-none"
            />
          </div>

          {/* Toggle Advanced HTML/CSS */}
          <div className="border border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvancedCode(!showAdvancedCode)}
              className="w-full px-3.5 py-2.5 bg-slate-950/80 flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>কাস্টম ড্যাশবোর্ড সেকশন HTML ও লাইভ CSS</span>
              </span>
              {showAdvancedCode ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showAdvancedCode && (
              <div className="p-3.5 space-y-3 bg-slate-950/50 border-t border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    কাস্টম সেকশন শিরোনাম
                  </label>
                  <input
                    type="text"
                    value={siteState.customSectionTitle}
                    onChange={(e) => setSiteState({ ...siteState, customSectionTitle: e.target.value })}
                    placeholder="যেমন: বিশেষ ঘোষণা / প্রিমিয়াম ফিচার"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    কাস্টম HTML কোড (নিরাপদ স্যানিটাইজড)
                  </label>
                  <textarea
                    rows={3}
                    value={siteState.customSectionHtml}
                    onChange={(e) => setSiteState({ ...siteState, customSectionHtml: e.target.value })}
                    placeholder="<div class='text-sm text-slate-200'>আপনার কাস্টম তথ্য...</div>"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-cyan-200 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    লাইভ কাস্টম CSS
                  </label>
                  <textarea
                    rows={3}
                    value={siteState.customCss}
                    onChange={(e) => setSiteState({ ...siteState, customCss: e.target.value })}
                    placeholder="body { /* custom style */ }"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-emerald-200 outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isSavingManual}
            className="w-full py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            <Save className="w-4 h-4" />
            <span>{isSavingManual ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন লাইভ সাইটে সেভ করুন'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
