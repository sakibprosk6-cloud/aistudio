import React, { useState } from 'react';
import {
  Play,
  Square,
  RotateCw,
  Radio,
  Globe,
  ShieldCheck,
  CheckCircle,
  AlertCircle,
  Zap,
  Bot,
  ExternalLink,
  Layers,
  Sparkles,
} from 'lucide-react';

interface BotControlsTabProps {
  overviewData: any;
  onBotAction: (action: string, extra?: any) => Promise<{ success: boolean; message?: string } | void>;
  isActionLoading: boolean;
  onRefresh: () => void;
}

export const BotControlsTab: React.FC<BotControlsTabProps> = ({
  overviewData,
  onBotAction,
  isActionLoading,
  onRefresh,
}) => {
  const bot = overviewData?.bot || {};
  const bot1 = bot.bot1 || {};
  const bot2 = bot.bot2 || {};
  const bot3 = bot.bot3 || {};
  const bot4 = bot.bot4 || {};
  const bot5 = bot.bot5 || {};
  const bot6 = bot.bot6 || {};

  const currentMode = bot.mode || 'polling';
  const [targetBot, setTargetBot] = useState<'all' | 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6'>('all');
  const [webhookUrl, setWebhookUrl] = useState(
    bot.webhookUrl || (typeof window !== 'undefined' ? `${window.location.origin}/api/telegram/webhook` : '')
  );
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const targetBotLabel = (t: typeof targetBot) =>
    t === 'all'
      ? 'সব বট'
      : t === 'bot1'
      ? 'বট ১'
      : t === 'bot2'
      ? 'বট ২'
      : t === 'bot3'
      ? 'বট ৩'
      : t === 'bot4'
      ? 'বট ৪'
      : t === 'bot5'
      ? 'বট ৫ (AI PRO)'
      : 'বট ৬ (AI Media Bot)';

  const handleAction = async (
    action: string,
    extra: any = {},
    botOverride?: typeof targetBot
  ) => {
    const effectiveBot = botOverride || targetBot;
    try {
      setFeedbackMsg(null);
      const res = await onBotAction(action, { ...extra, botId: effectiveBot });
      if (res && res.success === false) {
        setFeedbackMsg({
          type: 'error',
          text: res.message || 'অ্যাকশন পরিচালনায় সমস্যা হয়েছে।',
        });
        return;
      }
      setFeedbackMsg({
        type: 'success',
        text: res?.message || `অ্যাকশন সফলভাবে কার্যকর করা হয়েছে (${targetBotLabel(effectiveBot)})!`,
      });
      onRefresh();
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'অ্যাকশন পরিচালনায় সমস্যা হয়েছে।' });
    }
  };

  const handleModeChange = async (mode: 'polling' | 'webhook') => {
    try {
      setFeedbackMsg(null);
      const res = await onBotAction('switch-mode', {
        mode,
        webhookUrl: mode === 'webhook' ? webhookUrl : undefined,
        botId: targetBot,
      });
      if (res && res.success === false) {
        setFeedbackMsg({
          type: 'error',
          text: res.message || 'মোড পরিবর্তনে সমস্যা হয়েছে।',
        });
        return;
      }
      setFeedbackMsg({
        type: 'success',
        text:
          res?.message ||
          (mode === 'webhook' ? 'ওয়েবহুক সফলভাবে চালু হয়েছে!' : 'লং-পোলিং সফলভাবে চালু হয়েছে!'),
      });
      onRefresh();
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'মোড পরিবর্তনে সমস্যা হয়েছে।' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Feedback Alert */}
      {feedbackMsg && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center gap-2 border ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedbackMsg.type === 'success' ? (
            <CheckCircle className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* Penta-Bot Status Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {/* Bot 1 Card */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center font-bold text-xs">
                ১
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ১ (APK)</span>
                  {bot1.botInfo?.username && (
                    <a
                      href={`https://t.me/${bot1.botInfo.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:underline inline-flex items-center gap-0.5 text-xs font-mono"
                    >
                      @{bot1.botInfo.username}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  {bot1.configured ? `টোকেন: ${bot1.tokenMasked}` : 'টোকেন কনফিগার করা নেই'}
                </p>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                bot1.isOnline
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bot1.isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
              {bot1.isOnline ? 'Online' : 'Stopped'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <span>পোলিং: <strong className="text-white">{bot1.isPolling ? 'চলমান' : 'বন্ধ'}</strong></span>
            <span>বিল্ড: <strong className="text-emerald-400 font-mono">{bot1.totalBuilds || 0} টি</strong></span>
            <button
              type="button"
              onClick={() => handleAction(bot1.isOnline ? 'stop' : 'start', {}, 'bot1')}
              disabled={isActionLoading}
              className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                bot1.isOnline
                  ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                  : 'bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30'
              }`}
            >
              {bot1.isOnline ? 'বন্ধ করুন' : 'চালু করুন'}
            </button>
          </div>
        </div>

        {/* Bot 2 Card */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-500/10 text-teal-400 border border-teal-500/20 flex items-center justify-center font-bold text-xs">
                ২
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ২ (APK)</span>
                  {bot2.botInfo?.username ? (
                    <a
                      href={`https://t.me/${bot2.botInfo.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-400 hover:underline inline-flex items-center gap-0.5 text-xs font-mono"
                    >
                      @{bot2.botInfo.username}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ) : null}
                </h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  {bot2.configured ? `টোকেন: ${bot2.tokenMasked}` : 'টোকেন কনফিগার করা নেই'}
                </p>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                bot2.isOnline
                  ? 'bg-teal-500/10 text-teal-400 border border-teal-500/20'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bot2.isOnline ? 'bg-teal-400 animate-pulse' : 'bg-slate-500'}`} />
              {bot2.isOnline ? 'Online' : bot2.configured ? 'Stopped' : 'Not Set'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <span>পোলিং: <strong className="text-white">{bot2.isPolling ? 'চলমান' : 'বন্ধ'}</strong></span>
            <span>বিল্ড: <strong className="text-teal-400 font-mono">{bot2.totalBuilds || 0} টি</strong></span>
            {bot2.configured ? (
              <button
                type="button"
                onClick={() => handleAction(bot2.isOnline ? 'stop' : 'start', {}, 'bot2')}
                disabled={isActionLoading}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                  bot2.isOnline
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-teal-500/10 text-teal-300 hover:bg-teal-500/20 border border-teal-500/30'
                }`}
              >
                {bot2.isOnline ? 'বন্ধ করুন' : 'চালু করুন'}
              </button>
            ) : (
              <span className="text-[11px] text-amber-400">টোকেন সেট করুন</span>
            )}
          </div>
        </div>

        {/* Bot 3 Card */}
        <div className="bg-slate-900/80 border border-cyan-500/30 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 flex items-center justify-center font-bold text-xs">
                ৩
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ৩ (🌐 Link Maker)</span>
                  {bot3.botInfo?.username ? (
                    <a
                      href={`https://t.me/${bot3.botInfo.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-cyan-400 hover:underline inline-flex items-center gap-0.5 text-xs font-mono"
                    >
                      @{bot3.botInfo.username}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ) : null}
                </h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  {bot3.configured ? `টোকেন: ${bot3.tokenMasked}` : 'Website Upload & Link Bot'}
                </p>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                bot3.isOnline
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bot3.isOnline ? 'bg-cyan-400 animate-pulse' : 'bg-slate-500'}`} />
              {bot3.isOnline ? 'Online' : bot3.configured ? 'Stopped' : 'Not Set'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <span>পোলিং: <strong className="text-white">{bot3.isPolling ? 'চলমান' : 'বন্ধ'}</strong></span>
            <span>সাইট: <strong className="text-cyan-400 font-mono">{bot3.totalBuilds || 0} টি</strong></span>
            {bot3.configured ? (
              <button
                type="button"
                onClick={() => handleAction(bot3.isOnline ? 'stop' : 'start', {}, 'bot3')}
                disabled={isActionLoading}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                  bot3.isOnline
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20 border border-cyan-500/30'
                }`}
              >
                {bot3.isOnline ? 'বন্ধ করুন' : 'চালু করুন'}
              </button>
            ) : (
              <span className="text-[11px] text-cyan-400">টোকেন সেট করুন</span>
            )}
          </div>
        </div>

        {/* Bot 4 Card */}
        <div className="bg-slate-900/80 border border-purple-500/30 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600/20 to-purple-600/30 text-purple-300 border border-purple-500/30 flex items-center justify-center font-bold text-xs">
                ৪
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ৪ (🧬 APK Code)</span>
                  {bot4.botInfo?.username ? (
                    <a
                      href={`https://t.me/${bot4.botInfo.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-purple-300 hover:underline inline-flex items-center gap-0.5 text-xs font-mono"
                    >
                      @{bot4.botInfo.username}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ) : null}
                </h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  {bot4.configured ? `টোকেন: ${bot4.tokenMasked}` : 'APK File to Code Bot'}
                </p>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                bot4.isOnline
                  ? 'bg-purple-500/10 text-purple-300 border border-purple-500/20'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bot4.isOnline ? 'bg-purple-400 animate-pulse' : 'bg-slate-500'}`} />
              {bot4.isOnline ? 'Online' : bot4.configured ? 'Stopped' : 'Not Set'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <span>পোলিং: <strong className="text-white">{bot4.isPolling ? 'চলমান' : 'বন্ধ'}</strong></span>
            <span>Extract: <strong className="text-purple-300 font-mono">{bot4.totalBuilds || 0} টি</strong></span>
            {bot4.configured ? (
              <button
                type="button"
                onClick={() => handleAction(bot4.isOnline ? 'stop' : 'start', {}, 'bot4')}
                disabled={isActionLoading}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                  bot4.isOnline
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-purple-500/10 text-purple-300 hover:bg-purple-500/20 border border-purple-500/30'
                }`}
              >
                {bot4.isOnline ? 'বন্ধ করুন' : 'চালু করুন'}
              </button>
            ) : (
              <span className="text-[11px] text-purple-300">টোকেন সেট করুন</span>
            )}
          </div>
        </div>

        {/* Bot 5 Card */}
        <div className="bg-slate-900/80 border border-emerald-500/30 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500/20 to-cyan-500/30 text-emerald-300 border border-emerald-500/30 flex items-center justify-center font-bold text-xs">
                ৫
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ৫ (🤖 AI PRO)</span>
                  {bot5.botInfo?.username ? (
                    <a
                      href={`https://t.me/${bot5.botInfo.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-300 hover:underline inline-flex items-center gap-0.5 text-xs font-mono"
                    >
                      @{bot5.botInfo.username}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ) : null}
                </h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  {bot5.configured ? `টোকেন: ${bot5.tokenMasked}` : 'SAKIB AI PRO Bot'}
                </p>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                bot5.isOnline
                  ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bot5.isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
              {bot5.isOnline ? 'Online' : bot5.configured ? 'Stopped' : 'Not Set'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <span>পোলিং: <strong className="text-white">{bot5.isPolling ? 'চলমান' : 'বন্ধ'}</strong></span>
            <span>AI: <strong className="text-emerald-300 font-mono">{bot5.totalBuilds || 0} টি</strong></span>
            {bot5.configured ? (
              <button
                type="button"
                onClick={() => handleAction(bot5.isOnline ? 'stop' : 'start', {}, 'bot5')}
                disabled={isActionLoading}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                  bot5.isOnline
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30'
                }`}
              >
                {bot5.isOnline ? 'বন্ধ করুন' : 'চালু করুন'}
              </button>
            ) : (
              <span className="text-[11px] text-emerald-300">টোকেন সেট করুন</span>
            )}
          </div>
        </div>

        {/* Bot 6 Card (AI MEDIA BOT) */}
        <div className="bg-slate-900/80 border border-indigo-500/30 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500/20 to-purple-500/30 text-indigo-300 border border-indigo-500/30 flex items-center justify-center font-bold text-xs">
                ৬
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>বট ৬ (🤖 AI MEDIA BOT)</span>
                  {bot6.botInfo?.username ? (
                    <a
                      href={`https://t.me/${bot6.botInfo.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-300 hover:underline inline-flex items-center gap-0.5 text-xs font-mono"
                    >
                      @{bot6.botInfo.username}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ) : null}
                </h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  {bot6.configured ? `টোকেন: ${bot6.tokenMasked}` : 'All-in-One Media Converter'}
                </p>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                bot6.isOnline
                  ? 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/20'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bot6.isOnline ? 'bg-indigo-400 animate-pulse' : 'bg-slate-500'}`} />
              {bot6.isOnline ? 'Online' : bot6.configured ? 'Stopped' : 'Not Set'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <span>পোলিং: <strong className="text-white">{bot6.isPolling ? 'চলমান' : 'বন্ধ'}</strong></span>
            <span>মিডিয়া: <strong className="text-indigo-300 font-mono">{bot6.totalBuilds || 0} টি</strong></span>
            {bot6.configured ? (
              <button
                type="button"
                onClick={() => handleAction(bot6.isOnline ? 'stop' : 'start', {}, 'bot6')}
                disabled={isActionLoading}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                  bot6.isOnline
                    ? 'bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                    : 'bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 border border-indigo-500/30'
                }`}
              >
                {bot6.isOnline ? 'বন্ধ করুন' : 'চালু করুন'}
              </button>
            ) : (
              <span className="text-[11px] text-indigo-300">টোকেন সেট করুন</span>
            )}
          </div>
        </div>
      </div>

      {/* Main Bot Power Control Card */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-800 pb-4 mb-6 gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">বট পাওয়ার কন্ট্রোল (Start / Stop / Restart)</h3>
              <p className="text-xs text-slate-400">টেলিগ্রাম বটের লাইফসাইকেল সরাসরি এখান থেকে পরিচালনা করুন</p>
            </div>
          </div>

          {/* Target Selector */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => setTargetBot('all')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                targetBot === 'all' ? 'bg-emerald-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              সব বট (All)
            </button>
            <button
              type="button"
              onClick={() => setTargetBot('bot1')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                targetBot === 'bot1' ? 'bg-emerald-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              বট ১
            </button>
            <button
              type="button"
              onClick={() => setTargetBot('bot2')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                targetBot === 'bot2' ? 'bg-teal-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              বট ২
            </button>
            <button
              type="button"
              onClick={() => setTargetBot('bot3')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                targetBot === 'bot3' ? 'bg-cyan-500 text-slate-950 shadow' : 'text-cyan-300/80 hover:text-white'
              }`}
            >
              বট ৩ (Link)
            </button>
            <button
              type="button"
              onClick={() => setTargetBot('bot4')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                targetBot === 'bot4'
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow'
                  : 'text-purple-300/80 hover:text-white'
              }`}
            >
              বট ৪ (Code)
            </button>
            <button
              type="button"
              onClick={() => setTargetBot('bot5')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                targetBot === 'bot5'
                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow'
                  : 'text-emerald-300/80 hover:text-white'
              }`}
            >
              বট ৫ (AI)
            </button>
            <button
              type="button"
              onClick={() => setTargetBot('bot6')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                targetBot === 'bot6'
                  ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow'
                  : 'text-indigo-300/80 hover:text-white'
              }`}
            >
              বট ৬ (Media)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Action 1: Start */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-emerald-400 mb-2 font-semibold text-sm">
                <Play className="w-4 h-4" />
                <span>চালু করুন (Start)</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                নির্বাচিত ({targetBotLabel(targetBot)}) থেকে মেসেজ ও লিংক প্রসেসিং পুনরায় শুরু করুন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAction('start')}
              disabled={isActionLoading}
              className="w-full py-2.5 px-3 rounded-lg text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 disabled:opacity-40 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Play className="w-3.5 h-3.5" />
              <span>স্টার্ট করুন</span>
            </button>
          </div>

          {/* Action 2: Stop */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-rose-400 mb-2 font-semibold text-sm">
                <Square className="w-4 h-4" />
                <span>বন্ধ করুন (Stop)</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                সাময়িকভাবে টেলিগ্রাম মেসেজ প্রসেসিং ও লং পোলিং বন্ধ করে রাখতে এটি ব্যবহার করুন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAction('stop')}
              disabled={isActionLoading}
              className="w-full py-2.5 px-3 rounded-lg text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 disabled:opacity-40 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Square className="w-3.5 h-3.5" />
              <span>বট বন্ধ করুন</span>
            </button>
          </div>

          {/* Action 3: Restart */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-blue-400 mb-2 font-semibold text-sm">
                <RotateCw className="w-4 h-4" />
                <span>রিস্টার্ট (Restart)</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                টেলিগ্রাম এপিআই কানেকশন ফ্রেশ করতে ও কনফিগারেশন রি-লোড করতে নিরাপদে রিস্টার্ট করুন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAction('restart')}
              disabled={isActionLoading}
              className="w-full py-2.5 px-3 rounded-lg text-xs font-semibold bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border border-blue-500/40 disabled:opacity-40 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isActionLoading ? 'animate-spin' : ''}`} />
              <span>রিস্টার্ট সম্পন্ন করুন</span>
            </button>
          </div>
        </div>
      </div>

      {/* Telegram Update Transport Mode: Polling vs Webhook */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 shadow-xl">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-6">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">মেসেজ ট্রান্সপোর্ট মোড (Polling বনাম Webhook)</h3>
            <p className="text-xs text-slate-400">টেলিগ্রাম থেকে মেসেজ গ্রহণ করার প্রযুক্তি নির্বাচন করুন</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Option 1: Polling */}
          <div
            className={`p-5 rounded-2xl border transition-all cursor-pointer ${
              currentMode === 'polling'
                ? 'bg-slate-950 border-emerald-500/40 ring-1 ring-emerald-500/20'
                : 'bg-slate-950/40 border-slate-800 hover:border-slate-700'
            }`}
            onClick={() => handleModeChange('polling')}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-bold text-white text-sm flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-400 inline-block" />
                লং পোলিং (Long Polling - ডিফল্ট)
              </span>
              {currentMode === 'polling' && (
                <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                  সক্রিয়
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              কোনো পাবলিক ডোমেইন বা SSL ছাড়াই যেকোনো হোস্টিং, লোকাল পিসি কিংবা অ্যান্ড্রয়েড Termux-এ সরাসরি কাজ করে।
            </p>
          </div>

          {/* Option 2: Webhook */}
          <div
            className={`p-5 rounded-2xl border transition-all cursor-pointer ${
              currentMode === 'webhook'
                ? 'bg-slate-950 border-indigo-500/40 ring-1 ring-indigo-500/20'
                : 'bg-slate-950/40 border-slate-800 hover:border-slate-700'
            }`}
            onClick={() => handleModeChange('webhook')}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-bold text-white text-sm flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-indigo-400 inline-block" />
                টেলিগ্রাম ওয়েবহুক (Webhook - প্রোডাকশন)
              </span>
              {currentMode === 'webhook' && (
                <span className="text-[11px] font-semibold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-md border border-indigo-500/20">
                  সক্রিয়
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Railway বা Render-এ HTTPS ইউআরএল থাকলে টেলিগ্রাম সরাসরি ইনস্ট্যান্ট পুশ করে দেয়, ফলে রিয়েল-টাইম গতি বাড়ে।
            </p>
          </div>
        </div>

        {/* Webhook URL Input */}
        <div className="mt-6 pt-5 border-t border-slate-800">
          <label className="block text-xs font-semibold text-slate-300 mb-2">
            ওয়েবহুক ইউআরএল (Webhook Endpoint URL)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Globe className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-domain.railway.app/api/telegram/webhook"
                className="w-full pl-9 pr-4 py-2.5 bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() => handleModeChange('webhook')}
              disabled={isActionLoading || !webhookUrl}
              className="py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-950 bg-indigo-400 hover:bg-indigo-300 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              ওয়েবহুক রেজিস্টার করুন
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            * দ্রষ্টব্য: টেলিগ্রাম ওয়েবহুকের জন্য বৈধ HTTPS ডোমেইন থাকা আবশ্যক (যেমন Railway/Render প্রদান করে)।
          </p>
        </div>
      </div>

      {/* Bot Token Security Card */}
      <div className="rounded-2xl bg-slate-900/40 border border-slate-800/80 p-5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">টোকেন নিরাপত্তা ও গোপনীয়তা মানদণ্ড (Token Security)</h4>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              আপনার টেলিগ্রাম বট টোকেন কঠোরভাবে সার্ভার ব্যাকএন্ডের সুরক্ষিত মেমরিতে সংরক্ষিত। ব্রাউজার বা ক্লায়েন্ট সাইডে টোকেন কখনো উন্মুক্ত হয় না। বট স্বয়ংক্রিয়ভাবে সুরক্ষিত API এর মাধ্যমে সার্ভারের সাথে যোগাযোগ করে।
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
