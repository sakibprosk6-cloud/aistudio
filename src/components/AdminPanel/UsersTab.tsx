import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Ban,
  CheckCircle,
  AlertTriangle,
  X,
  Mail,
  UserCheck,
  UserX,
} from 'lucide-react';

interface UsersTabProps {
  authToken: string;
}

export const UsersTab: React.FC<UsersTabProps> = ({ authToken }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTabFilter, setActiveTabFilter] = useState<'all' | 'gmail' | 'telegram' | 'active' | 'blocked'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Target user for Block/Unblock confirmation modal
  const [confirmTarget, setConfirmTarget] = useState<{
    userId: string;
    name: string;
    action: 'block' | 'unblock';
  } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success) {
        setUsers(data.data || []);
      }
    } catch (err: any) {
      showToast('error', `ইউজার তালিকা লোড ব্যর্থ: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [authToken]);

  const handleExecuteStatusChange = async () => {
    if (!confirmTarget) return;
    setIsProcessing(true);
    const newStatus = confirmTarget.action === 'block' ? 'blocked' : 'active';

    try {
      const res = await fetch(`/api/admin/users/${confirmTarget.userId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', data.message || 'ইউজার স্ট্যাটাস আপডেট হয়েছে!');
        setConfirmTarget(null);
        loadUsers();
      } else {
        throw new Error(data.message || 'স্ট্যাটাস আপডেট করা যায়নি।');
      }
    } catch (err: any) {
      showToast('error', `ত্রুটি: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const isBlocked = u.status === 'blocked' || u.isBlocked;
    const isGmail = u.authType === 'gmail' || u.provider === 'google.com';
    if (activeTabFilter === 'gmail' && !isGmail) return false;
    if (activeTabFilter === 'telegram' && isGmail) return false;
    if (activeTabFilter === 'active' && isBlocked) return false;
    if (activeTabFilter === 'blocked' && !isBlocked) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    return (
      u.displayName?.toLowerCase().includes(q) ||
      u.username?.toLowerCase().includes(q) ||
      u.firstName?.toLowerCase().includes(q) ||
      u.userId?.toLowerCase().includes(q) ||
      u.uid?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.chatId?.toLowerCase().includes(q)
    );
  });

  const gmailCount = users.filter((u) => u.authType === 'gmail' || u.provider === 'google.com').length;
  const activeCount = users.filter((u) => u.status !== 'blocked' && !u.isBlocked).length;
  const blockedCount = users.filter((u) => u.status === 'blocked' || u.isBlocked).length;

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 border shadow-lg ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header & Stats Cards */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-400" />
            <span>User Management &amp; Block System</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            সকল রেজিস্টার্ড ইউজারের তালিকা দেখুন, অনুসন্ধান করুন এবং যেকোনো অ্যাকাউন্ট ব্লক বা আনব্লক করুন।
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadUsers}
            disabled={isLoading}
            className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
            title="রিফ্রেশ"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Summary Filter Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveTabFilter('all')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            activeTabFilter === 'all'
              ? 'bg-blue-600/15 border-blue-500/40 text-white'
              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">সকল ইউজার</span>
            <Users className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 font-mono tabular-nums">{users.length} জন</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTabFilter('gmail')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            activeTabFilter === 'gmail'
              ? 'bg-sky-600/15 border-sky-500/40 text-white'
              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Registered Gmail ইউজার</span>
            <Mail className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-extrabold text-sky-400 mt-1 font-mono tabular-nums">{gmailCount} জন</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTabFilter('active')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            activeTabFilter === 'active'
              ? 'bg-emerald-600/15 border-emerald-500/40 text-white'
              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">সক্রিয় ইউজার (Active)</span>
            <UserCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono tabular-nums">{activeCount} জন</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTabFilter('blocked')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            activeTabFilter === 'blocked'
              ? 'bg-rose-600/15 border-rose-500/40 text-white'
              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">ব্লকড ইউজার (Blocked)</span>
            <UserX className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-extrabold text-rose-400 mt-1 font-mono tabular-nums">{blockedCount} জন</div>
        </button>
      </div>

      {/* Main Table Container */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
        {/* Search Bar */}
        <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-950/40">
          <div className="relative w-full sm:w-80">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="নাম, ইমেইল বা ইউজার ID দিয়ে খুঁজুন..."
              className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 outline-none focus:border-blue-500 font-mono"
            />
          </div>
          <span className="text-xs text-slate-400 font-mono">
            ফিল্টারকৃত তালিকা: {filteredUsers.length} জন
          </span>
        </div>

        {/* Users Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">ইউজার (Name &amp; ID)</th>
                <th className="py-3 px-4">Gmail / ধরন</th>
                <th className="py-3 px-4">অ্যাকাউন্ট স্ট্যাটাস</th>
                <th className="py-3 px-4">লগইন / APK</th>
                <th className="py-3 px-4">শেষ সক্রিয়</th>
                <th className="py-3 px-4 text-right">অ্যাকশন (Block / Unblock)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    কোনো ইউজার পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isBlocked = u.status === 'blocked' || u.isBlocked;
                  const isGmail = u.authType === 'gmail' || u.provider === 'google.com';
                  const displayName = u.displayName || u.firstName || 'ইউজার';
                  return (
                    <tr key={u.userId} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          {u.photoURL ? (
                            <img
                              src={u.photoURL}
                              alt={displayName}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
                            />
                          ) : (
                            <div
                              className={`w-8 h-8 rounded-full border flex items-center justify-center font-bold text-xs shrink-0 ${
                                isBlocked
                                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                                  : 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                              }`}
                            >
                              {displayName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{displayName}</p>
                            <p className="font-mono text-[11px] text-slate-400 truncate max-w-[160px]">
                              {isGmail ? 'Gmail User' : 'Telegram'} · {u.userId}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-slate-200 font-mono text-[11px]">
                            <Mail className="w-3 h-3 text-sky-400 shrink-0" />
                            <span>{u.email || `${u.userId}@telegram.org`}</span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {isGmail ? 'Google Firebase Auth' : u.username ? `@${u.username}` : 'Telegram Bot'}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        {isBlocked ? (
                          <span className="inline-flex items-center gap-1.5 text-rose-400 text-xs font-bold">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>Blocked</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Active</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums text-slate-200">
                        {isGmail ? `${u.loginCount || 1} লগইন` : `${u.buildCount || 0} APK`}
                      </td>

                      <td className="py-3 px-4 text-slate-400 text-[11px] font-mono tabular-nums">
                        {u.lastActive ? new Date(u.lastActive).toLocaleString('bn-BD') : 'আজ'}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {isBlocked ? (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmTarget({
                                userId: u.userId,
                                name: displayName || u.userId,
                                action: 'unblock',
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Unblock</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmTarget({
                                userId: u.userId,
                                name: displayName || u.userId,
                                action: 'block',
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Block</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2.5 rounded-xl border ${
                    confirmTarget.action === 'block'
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  }`}
                >
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">
                    {confirmTarget.action === 'block' ? 'ইউজার ব্লক নিশ্চিতকরণ' : 'ইউজার আনব্লক নিশ্চিতকরণ'}
                  </h4>
                  <p className="text-xs text-slate-400">ডাটাবেস ও সার্ভারে তাৎক্ষণিকভাবে কার্যকর হবে</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              আপনি কি নিশ্চিতভাবে ইউজার <strong className="text-white">"{confirmTarget.name}"</strong> (ID: {confirmTarget.userId})-কে{' '}
              {confirmTarget.action === 'block' ? (
                <span className="text-rose-400 font-bold">ব্লক (Block)</span>
              ) : (
                <span className="text-emerald-400 font-bold">আনব্লক (Unblock)</span>
              )}{' '}
              করতে চান?
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                disabled={isProcessing}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition-colors"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleExecuteStatusChange}
                disabled={isProcessing}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-lg cursor-pointer transition-all disabled:opacity-50 ${
                  confirmTarget.action === 'block'
                    ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-950/50'
                    : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/50'
                }`}
              >
                {confirmTarget.action === 'block' ? <Ban className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                <span>
                  {isProcessing
                    ? 'প্রসেসিং হচ্ছে...'
                    : confirmTarget.action === 'block'
                    ? 'হ্যাঁ, ব্লক করুন'
                    : 'হ্যাঁ, আনব্লক করুন'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
