import React, { useState, useEffect } from 'react';
import {
  Terminal,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Activity,
  Filter,
} from 'lucide-react';

interface LogsTabProps {
  authToken: string;
}

export const LogsTab: React.FC<LogsTabProps> = ({ authToken }) => {
  const [logs, setLogs] = useState<{ botLogs: any[]; sysLogs: any[] }>({ botLogs: [], sysLogs: [] });
  const [filterType, setFilterType] = useState<'all' | 'error' | 'warn' | 'success'>('all');
  const [isLoading, setIsLoading] = useState(false);

  const loadLogs = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/logs', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success) {
        setLogs({
          botLogs: data.botLogs || [],
          sysLogs: data.sysLogs || [],
        });
      }
    } catch {}
    setIsLoading(false);
  };

  useEffect(() => {
    loadLogs();
    const interval = setInterval(loadLogs, 8000);
    return () => clearInterval(interval);
  }, [authToken]);

  const allCombinedLogs = [
    ...logs.sysLogs.map((l) => ({
      id: l.id,
      timestamp: new Date(l.timestamp).toLocaleTimeString('bn-BD'),
      type: l.level === 'warn' ? 'warn' : l.level === 'error' ? 'error' : 'info',
      message: `[${l.source.toUpperCase()}] ${l.message}`,
    })),
    ...logs.botLogs,
  ].sort((a, b) => (b.id > a.id ? 1 : -1));

  const filteredLogs = allCombinedLogs.filter((l) => {
    if (filterType === 'all') return true;
    return l.type === filterType;
  });

  return (
    <div className="space-y-6">
      {/* Top Banner & Auto-Recovery Diagnostic Status */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">সিস্টেম ও এরর লগিং (Error Logging & Auto Recovery)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                রিয়েল-টাইম এরর সনাক্তকরণ এবং অটো-রিকভারি ট্র্যাকিং কনসোল
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadLogs}
              disabled={isLoading}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>রিফ্রেশ</span>
            </button>
          </div>
        </div>

        {/* Auto Recovery Guarantee */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">নেটওয়ার্ক সেলফ-হিলিং:</span>
            <span className="font-semibold text-emerald-400">সক্রিয় (Auto-Reconnect Backoff)</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">ডাটাবেস ফলব্যাক:</span>
            <span className="font-semibold text-emerald-400">Firebase + ইন-মেমোরি ক্যাশ</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 block text-[11px]">মেমোরি গার্ড:</span>
            <span className="font-semibold text-emerald-400">অটোমেটিক ফাইল ও লগ ক্লিনআপ</span>
          </div>
        </div>
      </div>

      {/* Terminal Console View */}
      <div className="rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden shadow-2xl">
        {/* Terminal Header */}
        <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80 inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80 inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 inline-block" />
            </div>
            <span className="text-xs font-mono text-slate-400 ml-2 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-slate-500" />
              <span>telegram-bot.log</span>
            </span>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 text-xs font-medium flex-wrap">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filterType === 'all'
                  ? 'bg-slate-700 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              সব লগ ({allCombinedLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('error')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filterType === 'error'
                  ? 'bg-rose-500/20 text-rose-300 font-semibold border border-rose-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              ত্রুটি (Error)
            </button>
            <button
              type="button"
              onClick={() => setFilterType('warn')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filterType === 'warn'
                  ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              সতর্কবার্তা
            </button>
            <button
              type="button"
              onClick={() => setFilterType('success')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filterType === 'success'
                  ? 'bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              সফল বিল্ড
            </button>
          </div>
        </div>

        {/* Terminal Log Lines */}
        <div className="p-4 max-h-[480px] overflow-y-auto font-mono text-xs space-y-2">
          {filteredLogs.length === 0 ? (
            <div className="py-12 text-center text-slate-600">
              কোনো এরর বা সিস্টেম লগ নেই। সব সার্ভিস স্বাভাবিকভাবে চলছে।
            </div>
          ) : (
            filteredLogs.map((log, idx) => (
              <div key={log.id || idx} className="flex items-start gap-3 leading-relaxed hover:bg-slate-900/40 p-1 rounded">
                <span className="text-slate-600 shrink-0 select-none text-[11px]">{log.timestamp}</span>
                <span className="shrink-0">
                  {log.type === 'error' && <AlertCircle className="w-3.5 h-3.5 text-rose-400 mt-0.5" />}
                  {log.type === 'warn' && <AlertTriangle className="w-3.5 h-3.5 text-amber-400 mt-0.5" />}
                  {log.type === 'success' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5" />}
                  {log.type === 'info' && <Info className="w-3.5 h-3.5 text-blue-400 mt-0.5" />}
                </span>
                <span
                  className={
                    log.type === 'error'
                      ? 'text-rose-300'
                      : log.type === 'warn'
                      ? 'text-amber-300'
                      : log.type === 'success'
                      ? 'text-emerald-300'
                      : 'text-slate-300'
                  }
                >
                  {log.message}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
