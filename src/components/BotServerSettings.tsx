import React, { useState, useEffect } from 'react';
import {
  Bot,
  Server,
  Shield,
  Lock,
  Globe,
  HardDrive,
  Database,
  Play,
  Square,
  RotateCw,
  Wifi,
  WifiOff,
  Activity,
  Save,
  RefreshCw,
  Trash2,
  Download,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Pencil,
  Loader2,
  Terminal,
} from 'lucide-react';
import { downloadViaBlobSafe } from '../utils/browserHelpers.ts';

type BotSlot = 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5';

interface SafeServerConfigState {
  targetBotSlot: BotSlot;
  botName: string;
  botUsername: string;
  telegramBotId: string;
  hasBotToken: boolean;

  serverName: string;
  serverProvider: string;
  serverIpAddress: string;
  serverHostname: string;
  serverPort: string;
  serverLocation: string;
  operatingSystem: string;
  serverStatus: 'Online' | 'Offline';

  serverType: 'VPS' | 'Dedicated' | 'Cloud' | 'Shared';
  sshHost: string;
  sshPort: string;
  sshUsername: string;
  hasSshSecret: boolean;
  connectionStatus: 'Connected' | 'Disconnected';

  telegramApiUrl: string;
  webhookUrl: string;
  webhookPort: string;
  apiStatus: 'Active' | 'Standby' | 'Error' | 'Disconnected';
  sslCertificate: 'Enabled' | 'Disabled';

  storageServer: string;
  storagePath: string;
  maxFileSize: string;
  allowedFileTypes: string;
  downloadPermission: string;
  fileBackup: 'Enabled' | 'Disabled';

  databaseType: string;
  databaseHost: string;
  databaseName: string;
  databaseUsername: string;
  hasDbPassword: boolean;

  lastTestedAt?: string;
  lastTestSummary?: string;
  updatedAt?: string;
  liveBotStatus?: {
    configured: boolean;
    isOnline: boolean;
    isPolling: boolean;
    mode: 'polling' | 'webhook';
    username?: string;
    firstName?: string;
    botId?: number;
  };
}

const DEFAULT_CONFIG: SafeServerConfigState = {
  targetBotSlot: 'bot1',
  botName: 'APK Converter Bot',
  botUsername: '',
  telegramBotId: '',
  hasBotToken: false,

  serverName: 'SAKIB Bot Cloud Server',
  serverProvider: 'Cloud VPS',
  serverIpAddress: '',
  serverHostname: '',
  serverPort: '3000',
  serverLocation: 'Singapore',
  operatingSystem: 'Ubuntu 24.04 LTS',
  serverStatus: 'Offline',

  serverType: 'VPS',
  sshHost: '',
  sshPort: '22',
  sshUsername: 'root',
  hasSshSecret: false,
  connectionStatus: 'Disconnected',

  telegramApiUrl: 'https://api.telegram.org',
  webhookUrl: '',
  webhookPort: '443',
  apiStatus: 'Standby',
  sslCertificate: 'Enabled',

  storageServer: 'Local Server Disk',
  storagePath: './workspace/bot_storage',
  maxFileSize: '50 MB',
  allowedFileTypes: '.html,.zip,.apk,.png,.jpg,.pdf,.js,.css',
  downloadPermission: 'All Users',
  fileBackup: 'Enabled',

  databaseType: 'Firebase Firestore',
  databaseHost: 'firestore.googleapis.com',
  databaseName: 'sakib_bot_db',
  databaseUsername: '',
  hasDbPassword: false,
};

export const BotServerSettings: React.FC<{ onNotify?: (msg: string) => void }> = ({ onNotify }) => {
  const [form, setForm] = useState<SafeServerConfigState>(DEFAULT_CONFIG);

  // Write-only secret inputs (NEVER populated from server responses, cleared right after submit)
  const [tokenInput, setTokenInput] = useState('');
  const [sshSecretInput, setSshSecretInput] = useState('');
  const [dbPasswordInput, setDbPasswordInput] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);
  const [diagnostics, setDiagnostics] = useState<Record<string, any> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadConfig = async () => {
    try {
      const res = await fetch('/api/bot-server/config');
      const data = await res.json();
      if (data.success && data.data) {
        setForm({ ...DEFAULT_CONFIG, ...data.data });
      }
    } catch {}
    setIsLoading(false);
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const buildPayload = () => ({
    ...form,
    ...(tokenInput.trim() ? { telegramBotToken: tokenInput.trim() } : {}),
    ...(sshSecretInput.trim() ? { sshSecret: sshSecretInput.trim() } : {}),
    ...(dbPasswordInput.trim() ? { dbPassword: dbPasswordInput.trim() } : {}),
  });

  const clearSecretInputs = () => {
    setTokenInput('');
    setSshSecretInput('');
    setDbPasswordInput('');
  };

  const handleSaveOrUpdate = async (mode: 'save' | 'update') => {
    setBusyAction(mode);
    setFeedback(null);
    try {
      const res = await fetch('/api/bot-server/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...buildPayload(), mode }),
      });
      const data = await res.json();
      if (data.data) {
        setForm({ ...DEFAULT_CONFIG, ...data.data });
      }
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'সেটিংস সংরক্ষণ ব্যর্থ হয়েছে।');
      }
      clearSecretInputs();
      setFeedback({ text: data.message, isError: false });
      onNotify?.(data.message);
    } catch (err: any) {
      setFeedback({ text: err?.message || 'সার্ভারে সংরক্ষণ করতে সমস্যা হয়েছে।', isError: true });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteConfig = async () => {
    setBusyAction('delete');
    setFeedback(null);
    setConfirmDelete(false);
    try {
      const res = await fetch('/api/bot-server/config', { method: 'DELETE' });
      const data = await res.json();
      if (data.data) {
        setForm({ ...DEFAULT_CONFIG, ...data.data });
      }
      clearSecretInputs();
      setDiagnostics(null);
      setFeedback({ text: data.message || 'কনফিগারেশন মুছে ফেলা হয়েছে।', isError: false });
      onNotify?.('🗑️ বট সার্ভার কনফিগারেশন মুছে ফেলা হয়েছে।');
    } catch (err: any) {
      setFeedback({ text: err?.message || 'ডিলিট ব্যর্থ হয়েছে।', isError: true });
    } finally {
      setBusyAction(null);
    }
  };

  const handleManageAction = async (
    action: 'connect' | 'test' | 'restart' | 'stop' | 'update_config' | 'disconnect' | 'set_bot_name'
  ) => {
    setBusyAction(action);
    setFeedback(null);
    try {
      const res = await fetch('/api/bot-server/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          payload: action === 'disconnect' ? undefined : buildPayload(),
        }),
      });
      const data = await res.json();
      if (data.data) {
        setForm({ ...DEFAULT_CONFIG, ...data.data });
      }
      if (data.diagnostics) {
        setDiagnostics(data.diagnostics);
      }
      if (data.success) {
        clearSecretInputs();
      }
      setFeedback({ text: data.message || 'অ্যাকশন সম্পন্ন হয়েছে।', isError: !data.success });
      if (data.success) {
        onNotify?.(data.message);
      }
    } catch (err: any) {
      setFeedback({ text: err?.message || 'অ্যাকশন সম্পন্ন করতে সমস্যা হয়েছে।', isError: true });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadBotCode = async () => {
    setBusyAction('download_code');
    try {
      await downloadViaBlobSafe('/api/bot-server/download-code', 'TELEGRAM_BOT_COMPLETE_CODE.zip');
      onNotify?.('✅ সম্পূর্ণ বট কোড ZIP (গোপন টোকেন ও পাসওয়ার্ড ছাড়া সুরক্ষিত) ডাউনলোড শুরু হয়েছে!');
    } catch (err: any) {
      setFeedback({ text: `ডাউনলোড ব্যর্থ: ${err?.message || 'আবার চেষ্টা করুন'}`, isError: true });
    } finally {
      setBusyAction(null);
    }
  };

  const cleanUsername = form.botUsername.replace(/^@/, '').trim();

  return (
    <div className="space-y-6">
      {/* Top Header & Live Control Bar */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 border border-slate-800 p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
              <Shield className="w-3.5 h-3.5" />
              <span>Encrypted Server Vault · @BotFather Live Integration</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
              <Server className="w-6 h-6 text-cyan-400 shrink-0" />
              <span>Telegram Bot Server Settings &amp; Control Panel</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
              আপনার <strong className="text-emerald-300">@BotFather</strong> বটের টোকেন, নাম ও সার্ভার কনফিগারেশন সেট করে সরাসরি বট কন্ট্রোল করুন। সব সিক্রেট (Bot Token, SSH Password, Database Password) সার্ভারে AES-256 এনক্রিপ্টেড থাকে এবং ফ্রন্টএন্ডে কখনো দেখানো হয় না।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadBotCode}
              disabled={busyAction === 'download_code'}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-extrabold text-xs shadow-lg flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busyAction === 'download_code' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>বট মোট কোড ফাইল ডাউনলোড (ZIP)</span>
            </button>

            {cleanUsername && (
              <a
                href={`https://t.me/${cleanUsername}`}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1.5"
              >
                <Bot className="w-4 h-4" />
                <span>@{cleanUsername} খুলুন</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {/* Live Telemetry Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80 text-xs">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">Server Status</span>
            <span
              className={`font-bold flex items-center gap-1.5 mt-1 ${
                form.serverStatus === 'Online' ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  form.serverStatus === 'Online' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span>{form.serverStatus}</span>
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">Connection Status</span>
            <span
              className={`font-bold flex items-center gap-1.5 mt-1 ${
                form.connectionStatus === 'Connected' ? 'text-cyan-400' : 'text-slate-400'
              }`}
            >
              {form.connectionStatus === 'Connected' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              <span>{form.connectionStatus}</span>
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">@BotFather &amp; API Status</span>
            <span
              className={`font-bold flex items-center gap-1.5 mt-1 ${
                form.apiStatus === 'Active'
                  ? 'text-emerald-400'
                  : form.apiStatus === 'Error'
                  ? 'text-rose-400'
                  : 'text-slate-300'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>
                {form.apiStatus}
                {cleanUsername ? ` (@${cleanUsername})` : ''}
              </span>
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">Secrets Vault Security</span>
            <span className="font-bold text-emerald-300 flex items-center gap-1.5 mt-1">
              <Lock className="w-3.5 h-3.5" />
              <span>{form.hasBotToken ? 'টোকেন সুরক্ষিত ও সক্রিয়' : 'গোপন ও এনক্রিপ্টেড'}</span>
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              feedback.isError
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {feedback.isError ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{feedback.text}</span>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="p-10 rounded-2xl bg-slate-900/60 border border-slate-800 flex items-center justify-center gap-3 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          <span>সার্ভার সেটিংস লোড হচ্ছে...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* ১. Bot Information */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-400" />
                <span>১. Bot Information (@BotFather সংযোগ)</span>
              </h2>
              <a
                href="https://t.me/BotFather"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-cyan-400 hover:underline flex items-center gap-1"
              >
                <span>@BotFather খুলুন</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  টার্গেট বট স্লট (কোন বটটি আপনার কন্ট্রোলে যুক্ত হবে)
                </label>
                <select
                  value={form.targetBotSlot}
                  onChange={(e) => setForm({ ...form, targetBotSlot: e.target.value as BotSlot })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="bot1">বট ১ — Primary APK Converter Bot (Main)</option>
                  <option value="bot2">বট ২ — Secondary APK Converter Bot</option>
                  <option value="bot3">বট ৩ — Website Upload &amp; Link Maker Bot</option>
                  <option value="bot4">বট ৪ — APK to Code Extractor Bot</option>
                  <option value="bot5">বট ৫ — SAKIB AI PRO Bot</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Bot Name (নাম সেট করুন — সরাসরি @BotFather-এ আপডেট হবে)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.botName}
                    onChange={(e) => setForm({ ...form, botName: e.target.value })}
                    placeholder="যেমন: Sakib Pro Assistant Bot"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleManageAction('set_bot_name')}
                    className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 font-bold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                    title="@BotFather-এ বটের নাম লাইভ পরিবর্তন করুন"
                  >
                    {busyAction === 'set_bot_name' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Pencil className="w-3.5 h-3.5" />
                    )}
                    <span>নাম সেট</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Bot Username</label>
                  <input
                    type="text"
                    value={form.botUsername}
                    onChange={(e) => setForm({ ...form, botUsername: e.target.value })}
                    placeholder="@my_sakib_bot"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Telegram Bot ID</label>
                  <input
                    type="text"
                    value={form.telegramBotId}
                    onChange={(e) => setForm({ ...form, telegramBotId: e.target.value })}
                    placeholder="7123456789 (টোকেন দিলে অটো আসবে)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-300">
                    Telegram Bot Token (@BotFather থেকে পাওয়া টোকেন)
                  </label>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      form.hasBotToken
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    {form.hasBotToken ? '🔒 সার্ভারে গোপনভাবে সংরক্ষিত' : 'এখনো টোকেন দেওয়া হয়নি'}
                  </span>
                </div>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={
                    form.hasBotToken
                      ? '•••••••••• (নতুন টোকেন দিয়ে পরিবর্তন করতে চাইলে লিখুন)'
                      : '7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>নিরাপত্তা: টোকেন সংরক্ষণের পর ফ্রন্টএন্ডে আর কখনো দেখানো হবে না।</span>
                </p>
              </div>
            </div>
          </section>

          {/* ২. Server Configuration */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-cyan-400" />
                <span>২. Server Configuration</span>
              </h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  form.serverStatus === 'Online'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {form.serverStatus}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server Name</label>
                <input
                  type="text"
                  value={form.serverName}
                  onChange={(e) => setForm({ ...form, serverName: e.target.value })}
                  placeholder="SAKIB Bot Server"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server Provider</label>
                <input
                  type="text"
                  value={form.serverProvider}
                  onChange={(e) => setForm({ ...form, serverProvider: e.target.value })}
                  placeholder="DigitalOcean / AWS / Contabo / Railway"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server IP Address</label>
                <input
                  type="text"
                  value={form.serverIpAddress}
                  onChange={(e) => setForm({ ...form, serverIpAddress: e.target.value })}
                  placeholder="103.xxx.xxx.xxx"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server Hostname</label>
                <input
                  type="text"
                  value={form.serverHostname}
                  onChange={(e) => setForm({ ...form, serverHostname: e.target.value })}
                  placeholder="bot.example.com"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server Port</label>
                <input
                  type="text"
                  value={form.serverPort}
                  onChange={(e) => setForm({ ...form, serverPort: e.target.value })}
                  placeholder="3000"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server Location</label>
                <input
                  type="text"
                  value={form.serverLocation}
                  onChange={(e) => setForm({ ...form, serverLocation: e.target.value })}
                  placeholder="Singapore / Frankfurt / Dhaka"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Operating System</label>
                <input
                  type="text"
                  value={form.operatingSystem}
                  onChange={(e) => setForm({ ...form, operatingSystem: e.target.value })}
                  placeholder="Ubuntu 24.04 LTS"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server Status</label>
                <select
                  value={form.serverStatus}
                  onChange={(e) =>
                    setForm({ ...form, serverStatus: e.target.value as 'Online' | 'Offline' })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="Online">Online</option>
                  <option value="Offline">Offline</option>
                </select>
              </div>
            </div>
          </section>

          {/* ৩. Server Connection */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <span>৩. Server Connection (SSH)</span>
              </h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  form.connectionStatus === 'Connected'
                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {form.connectionStatus}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Server Type</label>
                <select
                  value={form.serverType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      serverType: e.target.value as 'VPS' | 'Dedicated' | 'Cloud' | 'Shared',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="VPS">VPS</option>
                  <option value="Dedicated">Dedicated</option>
                  <option value="Cloud">Cloud</option>
                  <option value="Shared">Shared</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">SSH Host</label>
                <input
                  type="text"
                  value={form.sshHost}
                  onChange={(e) => setForm({ ...form, sshHost: e.target.value })}
                  placeholder="ssh.example.com বা IP"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">SSH Port</label>
                <input
                  type="text"
                  value={form.sshPort}
                  onChange={(e) => setForm({ ...form, sshPort: e.target.value })}
                  placeholder="22"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">SSH Username</label>
                <input
                  type="text"
                  value={form.sshUsername}
                  onChange={(e) => setForm({ ...form, sshUsername: e.target.value })}
                  placeholder="root / ubuntu"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-300">SSH Password / SSH Key</label>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      form.hasSshSecret
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    {form.hasSshSecret ? '🔒 গোপন পাসওয়ার্ড/কী সংরক্ষিত' : 'সেট করা নেই'}
                  </span>
                </div>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={sshSecretInput}
                  onChange={(e) => setSshSecretInput(e.target.value)}
                  placeholder={
                    form.hasSshSecret
                      ? '•••••••••• (নতুন SSH Password বা Key দিতে চাইলে লিখুন)'
                      : 'SSH Password অথবা Private Key দিন'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-300 mb-1">Connection Status</label>
                <select
                  value={form.connectionStatus}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      connectionStatus: e.target.value as 'Connected' | 'Disconnected',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="Connected">Connected</option>
                  <option value="Disconnected">Disconnected</option>
                </select>
              </div>
            </div>
          </section>

          {/* ৪. API Configuration */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-cyan-400" />
                <span>৪. API Configuration</span>
              </h2>
              <span className="text-[11px] font-mono text-cyan-300">{form.apiStatus}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-300 mb-1">Telegram API URL</label>
                <input
                  type="url"
                  value={form.telegramApiUrl}
                  onChange={(e) => setForm({ ...form, telegramApiUrl: e.target.value })}
                  placeholder="https://api.telegram.org"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-cyan-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-300 mb-1">
                  Webhook URL (খালি রাখলে Long Polling মোড চলবে)
                </label>
                <input
                  type="url"
                  value={form.webhookUrl}
                  onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
                  placeholder="https://yourdomain.com/api/telegram/webhook"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Webhook Port</label>
                <input
                  type="text"
                  value={form.webhookPort}
                  onChange={(e) => setForm({ ...form, webhookPort: e.target.value })}
                  placeholder="443 / 8443"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">API Status</label>
                <select
                  value={form.apiStatus}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      apiStatus: e.target.value as 'Active' | 'Standby' | 'Error' | 'Disconnected',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Standby">Standby</option>
                  <option value="Error">Error</option>
                  <option value="Disconnected">Disconnected</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-300 mb-1">SSL Certificate</label>
                <select
                  value={form.sslCertificate}
                  onChange={(e) =>
                    setForm({ ...form, sslCertificate: e.target.value as 'Enabled' | 'Disabled' })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="Enabled">Enabled</option>
                  <option value="Disabled">Disabled</option>
                </select>
              </div>
            </div>
          </section>

          {/* ৫. File Storage Settings */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-amber-400" />
                <span>৫. File Storage Settings</span>
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Storage Server</label>
                <input
                  type="text"
                  value={form.storageServer}
                  onChange={(e) => setForm({ ...form, storageServer: e.target.value })}
                  placeholder="Local Server Disk / S3 / R2"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Storage Path</label>
                <input
                  type="text"
                  value={form.storagePath}
                  onChange={(e) => setForm({ ...form, storagePath: e.target.value })}
                  placeholder="./workspace/bot_storage"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Maximum File Size</label>
                <input
                  type="text"
                  value={form.maxFileSize}
                  onChange={(e) => setForm({ ...form, maxFileSize: e.target.value })}
                  placeholder="50 MB / 2000 MB"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Allowed File Types</label>
                <input
                  type="text"
                  value={form.allowedFileTypes}
                  onChange={(e) => setForm({ ...form, allowedFileTypes: e.target.value })}
                  placeholder=".html,.zip,.apk,.png,.jpg,.pdf"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Download Permission</label>
                <select
                  value={form.downloadPermission}
                  onChange={(e) => setForm({ ...form, downloadPermission: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="All Users">All Users (সবাই ডাউনলোড করতে পারবে)</option>
                  <option value="Verified Users">Verified Users Only</option>
                  <option value="Admin Only">Admin Only</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">File Backup</label>
                <select
                  value={form.fileBackup}
                  onChange={(e) =>
                    setForm({ ...form, fileBackup: e.target.value as 'Enabled' | 'Disabled' })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="Enabled">Enabled</option>
                  <option value="Disabled">Disabled</option>
                </select>
              </div>
            </div>
          </section>

          {/* ৬. Database Settings */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-purple-400" />
                <span>৬. Database Settings</span>
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Database Type</label>
                <select
                  value={form.databaseType}
                  onChange={(e) => setForm({ ...form, databaseType: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white outline-none"
                >
                  <option value="Firebase Firestore">Firebase Firestore</option>
                  <option value="PostgreSQL">PostgreSQL</option>
                  <option value="MySQL">MySQL</option>
                  <option value="MongoDB">MongoDB</option>
                  <option value="SQLite">SQLite</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Database Host</label>
                <input
                  type="text"
                  value={form.databaseHost}
                  onChange={(e) => setForm({ ...form, databaseHost: e.target.value })}
                  placeholder="localhost / db.example.com"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Database Name</label>
                <input
                  type="text"
                  value={form.databaseName}
                  onChange={(e) => setForm({ ...form, databaseName: e.target.value })}
                  placeholder="sakib_bot_db"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Database Username</label>
                <input
                  type="text"
                  value={form.databaseUsername}
                  onChange={(e) => setForm({ ...form, databaseUsername: e.target.value })}
                  placeholder="db_admin"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-purple-500"
                />
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-300">Database Password</label>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      form.hasDbPassword
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    {form.hasDbPassword ? '🔒 গোপন পাসওয়ার্ড সংরক্ষিত' : 'সেট করা নেই'}
                  </span>
                </div>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={dbPasswordInput}
                  onChange={(e) => setDbPasswordInput(e.target.value)}
                  placeholder={
                    form.hasDbPassword
                      ? '•••••••••• (পরিবর্তন করতে চাইলে নতুন পাসওয়ার্ড দিন)'
                      : 'Database Password দিন'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-purple-500"
                />
              </div>
            </div>
          </section>

          {/* ৭. Server Management */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <span>৭. Server Management (বট ও সার্ভার কন্ট্রোল)</span>
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-bold">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleManageAction('connect')}
                className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'connect' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                <span>Connect Server</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleManageAction('test')}
                className="py-2.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/35 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'test' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}
                <span>Test Connection</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleManageAction('restart')}
                className="py-2.5 px-3 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border border-blue-500/35 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'restart' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCw className="w-4 h-4" />}
                <span>Restart Bot</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleManageAction('stop')}
                className="py-2.5 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/35 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'stop' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Square className="w-4 h-4" />}
                <span>Stop Bot</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleManageAction('update_config')}
                className="py-2.5 px-3 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/35 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'update_config' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Update Configuration</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleManageAction('disconnect')}
                className="py-2.5 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/35 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'disconnect' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <WifiOff className="w-4 h-4" />
                )}
                <span>Disconnect Server</span>
              </button>
            </div>

            {diagnostics && (
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-[11px] font-mono">
                <div className="text-cyan-400 font-bold">Live Connection Test Report:</div>
                {diagnostics.telegram && (
                  <div className={diagnostics.telegram.ok ? 'text-emerald-300' : 'text-rose-300'}>
                    • Telegram API: {diagnostics.telegram.ok ? `OK (${diagnostics.telegram.username}, ${diagnostics.telegram.latencyMs}ms)` : diagnostics.telegram.error}
                  </div>
                )}
                {diagnostics.serverTcp && (
                  <div className={diagnostics.serverTcp.ok ? 'text-emerald-300' : 'text-amber-300'}>
                    • Server Socket: {diagnostics.serverTcp.localMode ? diagnostics.serverTcp.note : diagnostics.serverTcp.ok ? `Connected ${diagnostics.serverTcp.host}:${diagnostics.serverTcp.port} (${diagnostics.serverTcp.latencyMs}ms)` : `Unreachable (${diagnostics.serverTcp.error})`}
                  </div>
                )}
                {diagnostics.databaseTcp && (
                  <div className={diagnostics.databaseTcp.ok ? 'text-emerald-300' : 'text-amber-300'}>
                    • Database Socket: {diagnostics.databaseTcp.ok ? `Connected ${diagnostics.databaseTcp.host}:${diagnostics.databaseTcp.port}` : `Unreachable (${diagnostics.databaseTcp.error})`}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ৮. Save Settings & Complete Bot Code Download */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Save className="w-4 h-4 text-emerald-400" />
                <span>৮. Save Settings &amp; Code Export</span>
              </h2>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              কনফিগারেশন সেভ করলেই আপনার <strong className="text-emerald-300">@BotFather</strong> বট লাইভ কন্ট্রোলে যুক্ত হয়ে যাবে এবং বটের নাম স্বয়ংক্রিয়ভাবে টেলিগ্রামে আপডেট হবে। চাইলে বটের সম্পূর্ণ সোর্স কোড ZIP আকারে ডাউনলোড করে যেকোনো VPS বা ক্লাউড সার্ভারে চালাতে পারবেন।
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-bold">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSaveOrUpdate('save')}
                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 flex items-center justify-center gap-1.5 cursor-pointer shadow-md disabled:opacity-50"
              >
                {busyAction === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Configuration</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSaveOrUpdate('update')}
                className="py-2.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/35 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'update' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Update Settings</span>
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => setConfirmDelete(true)}
                  className="py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Configuration</span>
                </button>
              ) : (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleDeleteConfig}
                    className="flex-1 py-2.5 px-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-[11px] cursor-pointer"
                  >
                    নিশ্চিত ডিলিট
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="py-2.5 px-2.5 rounded-xl bg-slate-800 text-slate-300 text-[11px] cursor-pointer"
                  >
                    বাতিল
                  </button>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400">
                সম্পূর্ণ বট ইঞ্জিন + সার্ভার কনফিগ কোড (গোপন টোকেন ও পাসওয়ার্ড ছাড়া):
              </div>
              <button
                type="button"
                disabled={busyAction === 'download_code'}
                onClick={handleDownloadBotCode}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/35 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>TELEGRAM_BOT_COMPLETE_CODE.zip</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
