import React, { useEffect, useState } from 'react';
import {
  Send,
  X,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  WifiOff,
  Loader2,
  Eye,
  EyeOff,
  ExternalLink,
  ShieldCheck,
  PowerOff,
  Smartphone,
  UserCheck,
  HelpCircle,
} from 'lucide-react';

export interface ConnectedBotSummary {
  botId: string;
  botName: string;
  botUsername: string;
  connected: boolean;
  status: 'Connected' | 'Disconnected';
  ownerLinked: boolean;
  ownerLabel: string;
  telegramStartUrl: string;
  connectedAt: string;
}

export interface TelegramConnectStatus {
  connected: boolean;
  status: 'Connected' | 'Disconnected';
  botName: string;
  botUsername: string;
  botId: string;
  ownerLinked?: boolean;
  ownerLabel?: string;
  telegramStartUrl?: string;
  connectedCount?: number;
  bots?: ConnectedBotSummary[];
  updatedAt?: string;
}

interface TelegramConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: TelegramConnectStatus;
  onStatusChange: (next: TelegramConnectStatus) => void;
  onNotify?: (msg: string) => void;
}

export const TelegramConnectModal: React.FC<TelegramConnectModalProps> = ({
  isOpen,
  onClose,
  status,
  onStatusChange,
  onNotify,
}) => {
  const [tokenInput, setTokenInput] = useState('');
  const [ownerChatIdInput, setOwnerChatIdInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setTokenInput('');
      setShowToken(false);
      setFeedback(null);
      return;
    }

    let cancelled = false;
    const syncLatestStatus = async () => {
      setBusyAction('refresh');
      try {
        const res = await fetch('/api/telegram-connect/status', { cache: 'no-store' });
        const json = await res.json();
        if (!cancelled && json?.success && json?.data) {
          onStatusChange(json.data);
        }
      } catch {
      } finally {
        if (!cancelled) setBusyAction(null);
      }
    };

    syncLatestStatus();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const connectedBots = (status.bots || []).filter((b) => b.connected);
  const isConnected = connectedBots.length > 0 || status.connected;

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) {
      setFeedback({
        text: 'অনুগ্রহ করে আরেক মোবাইলের @BotFather থেকে পাওয়া নতুন Bot Token দিন।',
        type: 'error',
      });
      return;
    }

    setBusyAction('connect');
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram-connect/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: cleaned,
          ownerChatId: ownerChatIdInput.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (json?.data) {
        onStatusChange(json.data);
      }
      if (!res.ok || !json?.success) {
        setFeedback({
          text: json?.message || 'ভুল Bot Token! Telegram API যাচাই ব্যর্থ হয়েছে।',
          type: 'error',
        });
        return;
      }

      setTokenInput('');
      setShowToken(false);
      const successMsg = json.message || 'নতুন Telegram Bot সফলভাবে Connected হয়েছে!';
      setFeedback({ text: successMsg, type: 'success' });
      onNotify?.(successMsg);
    } catch (err: any) {
      setFeedback({
        text: err?.message || 'Telegram Bot API-এর সাথে সংযোগ করতে সমস্যা হয়েছে।',
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = async (targetBotId?: string) => {
    const idArg = targetBotId || 'all';
    setBusyAction(`disconnect:${idArg}`);
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram-connect/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botId: idArg }),
      });
      const json = await res.json();
      if (json?.data) {
        onStatusChange(json.data);
      }
      setTokenInput('');
      setShowToken(false);
      const msg = json?.message || 'Telegram Bot সফলভাবে Disconnect করা হয়েছে।';
      setFeedback({ text: msg, type: 'success' });
      onNotify?.(msg);
    } catch (err: any) {
      setFeedback({
        text: err?.message || 'Disconnect করতে সমস্যা হয়েছে।',
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const cleanUsername = status.botUsername ? status.botUsername.replace(/^@/, '') : '';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="telegram-connect-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#0B1220] border border-sky-500/30 shadow-2xl shadow-sky-950/50 overflow-hidden max-h-[92vh] overflow-y-auto">
        {/* Top Telegram Blue Header */}
        <div className="px-5 py-4 border-b border-slate-800/90 bg-gradient-to-r from-[#0F1B30] via-[#0E223D] to-[#0B1220] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#2AABEE] to-[#1D7FC4] flex items-center justify-center text-white shadow-md shadow-sky-500/25 shrink-0">
              <Send className="w-5 h-5 -translate-x-0.5 translate-y-0.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="telegram-connect-title"
                className="text-base sm:text-lg font-bold text-white tracking-tight truncate"
              >
                Connect Telegram Bot
              </h2>
              <p className="text-xs text-sky-300/80 truncate">
                অন্য মোবাইলের নতুন @BotFather বট সরাসরি আপনার টেলিগ্রামে যুক্ত করুন
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-10 h-10 rounded-xl border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-white hover:border-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-5">
          {/* Connection Status & Connected New Bot Info */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-800 divide-y divide-slate-800/80">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-400">Connection Status</span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                  isConnected ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {busyAction === 'refresh' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                    <span className="text-sky-300">Checking...</span>
                  </>
                ) : isConnected ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      Connected
                      {connectedBots.length > 1 ? ` · ${connectedBots.length} নতুন বট` : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-slate-500" />
                    <span>Disconnected</span>
                  </>
                )}
              </span>
            </div>

            {isConnected && (status.botName || cleanUsername) ? (
              <div className="px-4 py-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <span className="block text-[11px] text-slate-400">Bot Name</span>
                    <span className="mt-0.5 block text-sm font-semibold text-white truncate">
                      {status.botName || 'Telegram Bot'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] text-slate-400">Bot Username</span>
                    {cleanUsername ? (
                      <a
                        href={`https://t.me/${cleanUsername}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold text-[#2AABEE] hover:text-sky-300 transition-colors truncate max-w-full"
                      >
                        <span className="truncate">@{cleanUsername}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="mt-0.5 block text-sm text-slate-400">—</span>
                    )}
                  </div>
                </div>

                {status.telegramStartUrl && (
                  <div className="pt-2.5 border-t border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-300 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#2AABEE] shrink-0" />
                      <span>
                        {status.ownerLinked
                          ? `টেলিগ্রামে যুক্ত: ${status.ownerLabel || 'Linked'}`
                          : 'এই লিংকে ক্লিক করলে নতুন বট আপনার টেলিগ্রামে যুক্ত হবে:'}
                      </span>
                    </span>
                    <a
                      href={status.telegramStartUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2AABEE]/20 hover:bg-[#2AABEE]/30 border border-[#2AABEE]/40 text-sky-300 text-xs font-bold whitespace-nowrap transition-colors"
                    >
                      <Send className="w-3 h-3" />
                      <span>{status.ownerLinked ? 'Telegram-এ খুলুন' : 'আমার টেলিগ্রামে যুক্ত করুন'}</span>
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="px-4 py-3 text-xs text-slate-400 leading-relaxed flex items-start gap-2">
                <Smartphone className="w-4 h-4 text-[#2AABEE] shrink-0 mt-0.5" />
                <span>
                  এটি সাইটের মূল বট নয় — আরেক মোবাইলের <strong className="text-white">@BotFather</strong> থেকে তৈরি করা নতুন বটের Token দিলে সেই নতুন বটটি আলাদাভাবে সংযুক্ত হয়ে সরাসরি আপনার টেলিগ্রামে যুক্ত হবে।
                </span>
              </div>
            )}

            {/* List all connected external bots if 1+ exist */}
            {connectedBots.length > 0 && (
              <div className="px-4 py-3 space-y-2">
                <span className="block text-[11px] font-medium text-slate-400">
                  সংযুক্ত নতুন @BotFather বটসমূহ ({connectedBots.length})
                </span>
                <div className="space-y-1.5">
                  {connectedBots.map((bot) => {
                    const uClean = bot.botUsername.replace(/^@/, '');
                    const isBusyThis = busyAction === `disconnect:${bot.botId}`;
                    return (
                      <div
                        key={bot.botId}
                        className="flex items-center justify-between gap-2 py-2 px-2.5 rounded-lg bg-slate-950/70 border border-slate-800/90 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="font-semibold text-white truncate">{bot.botName}</span>
                          {uClean && (
                            <a
                              href={bot.telegramStartUrl || `https://t.me/${uClean}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#2AABEE] hover:underline truncate"
                            >
                              @{uClean}
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDisconnect(bot.botId)}
                          disabled={Boolean(busyAction)}
                          className="px-2.5 py-1 rounded-md border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          {isBusyThis ? '...' : 'Disconnect'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Token Form */}
          <form onSubmit={handleConnect} className="space-y-4">
            <div>
              <label
                htmlFor="telegram-bot-token-input"
                className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-2"
              >
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#2AABEE]" />
                  <span>নতুন বটের Telegram Bot Token</span>
                </span>
                <span className="text-[11px] font-normal text-slate-400">আরেক মোবাইলের @BotFather</span>
              </label>

              <div className="relative">
                <input
                  id="telegram-bot-token-input"
                  type={showToken ? 'text' : 'password'}
                  value={tokenInput}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    if (feedback?.type === 'error') setFeedback(null);
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="যেমন: 1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full min-h-[46px] rounded-xl bg-slate-950 border border-slate-700/90 focus:border-[#2AABEE] focus:ring-2 focus:ring-sky-500/20 px-4 pr-11 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none font-mono transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="telegram-owner-chat-id"
                className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5"
              >
                <span>আপনার Telegram Chat ID (ঐচ্ছিক)</span>
                <span className="text-[11px] text-slate-500">দিলে সাথে সাথে টেলিগ্রামে নোটিফিকেশন যাবে</span>
              </label>
              <input
                id="telegram-owner-chat-id"
                type="text"
                value={ownerChatIdInput}
                onChange={(e) => setOwnerChatIdInput(e.target.value)}
                placeholder="যেমন: 123456789 (ফাঁকা রাখলে লিংকে ক্লিক করেও যুক্ত করতে পারবেন)"
                className="w-full min-h-[42px] rounded-xl bg-slate-950 border border-slate-800 focus:border-[#2AABEE] px-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-slate-600 outline-none font-mono transition-colors"
              />
            </div>

            {/* Feedback / Error / Connected Banner */}
            {feedback && (
              <div
                role="alert"
                className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 leading-relaxed ${
                  feedback.type === 'error'
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                    : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                }`}
              >
                {feedback.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Action Buttons: Connect + Disconnect */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="submit"
                disabled={Boolean(busyAction && busyAction !== 'refresh')}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2AABEE] to-[#229ED9] hover:from-sky-400 hover:to-[#2AABEE] disabled:opacity-60 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 transition-all cursor-pointer whitespace-nowrap"
              >
                {busyAction === 'connect' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>যাচাই হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Connect</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleDisconnect('all')}
                disabled={Boolean(busyAction && busyAction !== 'refresh') || !isConnected}
                className="min-h-[46px] px-5 py-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 disabled:hover:bg-rose-500/10 text-rose-300 font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
              >
                {String(busyAction || '').startsWith('disconnect') ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>বিচ্ছিন্ন হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <PowerOff className="w-4 h-4" />
                    <span>Disconnect</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Backend Security Note */}
          <div className="pt-3 border-t border-slate-800/80 space-y-3">
            <div className="flex items-start gap-2.5 text-[11px] text-slate-400 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#2AABEE] shrink-0 mt-0.5" />
              <span>
                এটি সাইটের মূল APK বটের বাইরে সম্পূর্ণ আলাদা নতুন বট সিস্টেম। আপনার Bot Token কখনো HTML বা JavaScript-এ প্রকাশ করা হয় না এবং অন্য ব্যবহারকারীরা দেখতে পাবেন না।
              </span>
            </div>

            <details className="rounded-xl bg-[#0F172A]/90 border border-slate-800 px-3.5 py-2.5 text-[11px] text-slate-300">
              <summary className="cursor-pointer font-semibold text-sky-300 flex items-center justify-between gap-2 select-none">
                <span className="inline-flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-[#2AABEE] shrink-0" />
                  <span>অন্য মোবাইলের বট আমার @BotFather (My bots)-এ যুক্ত করতে চাইলে?</span>
                </span>
                <span className="text-[10px] text-slate-400">দেখুন</span>
              </summary>
              <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 space-y-2 text-slate-300 leading-relaxed">
                <p>
                  টেলিগ্রামের নিরাপত্তা নিয়মে কোনো ওয়েবসাইট বা শুধু Bot Token দিয়ে অন্য অ্যাকাউন্টের বট স্বয়ংক্রিয়ভাবে আপনার <strong className="text-white">@BotFather → My bots</strong> তালিকায় নেওয়া যায় না।
                </p>
                <p>
                  <strong className="text-sky-300">১. অন্য মোবাইল থেকে আপনার @BotFather-এ আনতে:</strong> অন্য মোবাইলের <strong className="text-white">@BotFather → My bots → বট সিলেক্ট → Transfer Ownership</strong> থেকে আপনার টেলিগ্রাম <code className="text-sky-300">@username</code> দিন (অ্যাকাউন্টে @username ও অন্য মোবাইলে ২-ধাপের ভেরিফিকেশন থাকতে হবে)।
                </p>
                <p>
                  <strong className="text-sky-300">২. নিজের @BotFather-এ নতুন বট বানাতে:</strong> নিজের টেলিগ্রাম থেকে <strong className="text-white">@BotFather → Create a New Bot</strong> দিয়ে Token নিয়ে এখানে <strong className="text-white">Connect</strong> করুন।
                </p>
                <div className="pt-1">
                  <a
                    href="https://t.me/BotFather"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2AABEE]/15 hover:bg-[#2AABEE]/25 border border-[#2AABEE]/35 text-sky-300 font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>@BotFather খুলুন</span>
                  </a>
                </div>
              </div>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
};
