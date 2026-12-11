import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Users,
  FolderKanban,
  Rocket,
  AlertTriangle,
  Settings,
  RotateCw,
  ShieldBan,
  CheckCircle2,
  Trash2,
  ExternalLink,
  Save,
} from 'lucide-react';

interface AiAdminTabProps {
  authToken: string;
}

export const AiAdminTab: React.FC<AiAdminTabProps> = ({ authToken }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const [defaultModel, setDefaultModel] = useState('gemini-4-hydrogen');
  const [dailyLimit, setDailyLimit] = useState(100);
  const [enabled, setEnabled] = useState(true);
  const [systemPrompt, setSystemPrompt] = useState('');

  const fetchOverview = async () => {
    try {
      const res = await fetch('/api/admin/ai/overview', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
        const s = json.data.settings || {};
        setDefaultModel(s.defaultModel || 'gemini-4-hydrogen');
        setDailyLimit(Number(s.dailyLimitPerUser || 100));
        setEnabled(s.enabled !== false);
        setSystemPrompt(s.systemPrompt || '');
      }
    } catch {}
    finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [authToken]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/ai/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          defaultModel,
          dailyLimitPerUser: dailyLimit,
          enabled,
          systemPrompt,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'সেটিংস সেভ ব্যর্থ');
      setFeedback({ text: json.message || 'AI PRO সেটিংস সংরক্ষিত হয়েছে!' });
      fetchOverview();
    } catch (err: any) {
      setFeedback({ text: err?.message || 'ত্রুটি হয়েছে', isError: true });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBlockUser = async (userId: string, blocked: boolean) => {
    try {
      await fetch(`/api/admin/ai/users/${encodeURIComponent(userId)}/block`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ blocked }),
      });
      fetchOverview();
    } catch {}
  };

  const handleResetQuota = async (userId?: string) => {
    try {
      const res = await fetch('/api/admin/ai/quota/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ userId }),
      });
      const json = await res.json();
      if (json.success) {
        setFeedback({ text: json.message || 'কোটা রিসেট হয়েছে!' });
        fetchOverview();
      }
    } catch {}
  };

  const handleDeleteProject = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/ai/projects/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (json.success) {
        setFeedback({ text: json.message || 'প্রজেক্ট ডিলিট হয়েছে।' });
        fetchOverview();
      }
    } catch {}
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center text-slate-400 text-xs gap-2">
        <RotateCw className="w-4 h-4 animate-spin text-emerald-400" />
        <span>AI PRO অ্যাডমিন ডেটা লোড হচ্ছে...</span>
      </div>
    );
  }

  const stats = data?.stats || {};
  const users: any[] = data?.users || [];
  const projects: any[] = data?.projects || [];
  const publishes: any[] = data?.publishes || [];
  const errors: any[] = data?.errors || [];

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.isError
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
          }`}
        >
          {feedback.isError ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
            <span>মোট AI রিকোয়েস্ট</span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-2 tabular-nums">
            {stats.totalRequests || 0}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
            <span>অ্যাক্টিভ AI ইউজার</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-2 tabular-nums">
            {stats.totalUsers || 0}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
            <span>তৈরিকৃত প্রজেক্ট</span>
            <FolderKanban className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-2 tabular-nums">
            {stats.totalProjects || 0}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
            <span>পাবলিশ রেকর্ড</span>
            <Rocket className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-2 tabular-nums">
            {stats.totalPublishes || 0}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
            <span>API / Build এরর</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-extrabold text-rose-400 mt-2 tabular-nums">
            {stats.totalErrors || 0}
          </div>
        </div>
      </div>

      {/* AI Model Settings & Usage Limit Control */}
      <form
        onSubmit={handleSaveSettings}
        className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Settings className="w-4 h-4 text-emerald-400" />
            <span>AI মডেল সেটিংস ও Usage Limit নিয়ন্ত্রণ</span>
          </div>
          <span
            className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border ${
              data?.geminiConfigured
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            {data?.geminiConfigured ? 'GEMINI_API_KEY Active (Env)' : 'GEMINI_API_KEY Not Set (Settings > Secrets)'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-400 mb-1.5">ডিফল্ট Gemini মডেল</label>
            <select
              value={defaultModel}
              onChange={(e) => setDefaultModel(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-white outline-none"
            >
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Default)</option>
              <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
              <option value="gemini-4-argon">Gemini 4 Argon (Pro)</option>
              <option value="gemini-4-carbon">Gemini 4 Carbon (Deep)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-400 mb-1.5">
              দৈনিক ব্যবহারের সীমা (Requests / User)
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              value={dailyLimit}
              onChange={(e) => setDailyLimit(Number(e.target.value) || 100)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-white font-mono outline-none"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 font-semibold text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-emerald-500"
              />
              <span>AI PRO সিস্টেম চালু রাখুন</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5">
            AI সিস্টেম নির্দেশনা (System Prompt)
          </label>
          <textarea
            rows={2}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'সেভ হচ্ছে...' : 'AI সেটিংস সেভ করুন'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleResetQuota()}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
          >
            সকল ইউজারের দৈনিক কোটা রিসেট করুন
          </button>
        </div>
      </form>

      {/* AI Users Management */}
      <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Users className="w-4 h-4 text-cyan-400" />
          <span>AI ইউজার ম্যানেজমেন্ট ও কোটা মনিটরিং</span>
        </h3>
        {users.length === 0 ? (
          <p className="text-xs text-slate-500">এখনো কোনো AI ব্যবহারকারী রেকর্ড হয়নি।</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">ইউজার</th>
                  <th className="py-2 pr-3">আজকে</th>
                  <th className="py-2 pr-3">মোট</th>
                  <th className="py-2 pr-3">স্ট্যাটাস</th>
                  <th className="py-2">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {users.map((u) => (
                  <tr key={u.userId}>
                    <td className="py-2.5 pr-3 font-mono text-slate-200">{u.userLabel || u.userId}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{u.todayCount || 0}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{u.totalCount || 0}</td>
                    <td className="py-2.5 pr-3">
                      <span className={u.blocked ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                        {u.blocked ? 'Blocked' : 'Active'}
                      </span>
                    </td>
                    <td className="py-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleBlockUser(u.userId, !u.blocked)}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer flex items-center gap-1"
                      >
                        <ShieldBan className="w-3 h-3" />
                        <span>{u.blocked ? 'Unblock' : 'Block'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetQuota(u.userId)}
                        className="px-2.5 py-1 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 cursor-pointer"
                      >
                        Reset
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Generated Projects & Publish History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-blue-400" />
            <span>প্রজেক্ট ম্যানেজমেন্ট ({projects.length})</span>
          </h3>
          {projects.length === 0 ? (
            <p className="text-xs text-slate-500">কোনো তৈরি প্রজেক্ট নেই।</p>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
              {projects.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {p.type.toUpperCase()} · {p.filesCount || p.files?.length || 0} files
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(p.id)}
                    className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 cursor-pointer shrink-0"
                    title="Delete Project"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Rocket className="w-4 h-4 text-amber-400" />
            <span>Publish ম্যানেজমেন্ট ({publishes.length})</span>
          </h3>
          {publishes.length === 0 ? (
            <p className="text-xs text-slate-500">এখনো কোনো প্রজেক্ট Publish করা হয়নি।</p>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
              {publishes.map((pub) => (
                <div
                  key={pub.id}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {pub.projectName} ({pub.provider})
                    </div>
                    {pub.liveUrl ? (
                      <a
                        href={pub.liveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-cyan-400 hover:underline inline-flex items-center gap-1 truncate max-w-full"
                      >
                        <span className="truncate">{pub.liveUrl}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ) : (
                      <div className="text-[11px] text-rose-400 truncate">{pub.errorMessage}</div>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded shrink-0 ${
                      pub.status === 'published'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {pub.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Error Monitoring */}
      <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400" />
          <span>AI PRO Error Monitoring ({errors.length})</span>
        </h3>
        {errors.length === 0 ? (
          <p className="text-xs text-emerald-400">কোনো এরর পাওয়া যায়নি। সব সিস্টেম স্বাভাবিক।</p>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-1.5 font-mono text-[11px]">
            {errors.map((err) => (
              <div key={err.id} className="p-2.5 rounded-lg bg-slate-950 border border-rose-500/20 text-rose-300">
                <span className="text-slate-500">[{err.timestamp}]</span>{' '}
                <span className="text-amber-300">({err.action} · {err.model})</span> {err.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
