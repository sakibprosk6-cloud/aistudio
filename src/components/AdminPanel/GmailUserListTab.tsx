import React, { useEffect, useState } from 'react';
import {
  Mail,
  Users,
  Search,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Ban,
  UserCheck,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  Lock,
  Calendar,
  Clock,
} from 'lucide-react';
import {
  auth,
  isCloudFirestoreAdmin,
  loadAllCloudRegisteredUsers,
  updateCloudRegisteredUserStatus,
  deleteCloudRegisteredUser,
  RegisteredUserProfile,
} from '../../lib/firebase.ts';

interface GmailUserListTabProps {
  authToken: string;
}

interface ConfirmActionState {
  uid: string;
  displayName: string;
  email: string;
  action: 'block' | 'unblock' | 'delete';
}

export const GmailUserListTab: React.FC<GmailUserListTabProps> = ({ authToken }) => {
  const [users, setUsers] = useState<RegisteredUserProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmActionState | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [sendingWelcomeUid, setSendingWelcomeUid] = useState<string | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const formatDateTimeBn = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('bn-BD', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const loadGmailUsers = async () => {
    setIsLoading(true);
    try {
      const mergedMap = new Map<string, RegisteredUserProfile>();
      const uidByEmail = new Map<string, string>();

      const addRecord = (rec: RegisteredUserProfile) => {
        const emailNorm = String(rec.email || '').trim().toLowerCase();
        if (!emailNorm) return;
        const mappedUid = uidByEmail.get(emailNorm) || rec.uid;
        const existing = mergedMap.get(mappedUid);
        if (!existing) {
          uidByEmail.set(emailNorm, mappedUid);
          mergedMap.set(mappedUid, { ...rec, uid: mappedUid });
        } else {
          const latestLogin =
            new Date(rec.lastLoginAt || 0).getTime() > new Date(existing.lastLoginAt || 0).getTime()
              ? rec.lastLoginAt
              : existing.lastLoginAt;
          const earliestCreated =
            new Date(rec.createdAt || 0).getTime() < new Date(existing.createdAt || 0).getTime()
              ? rec.createdAt
              : existing.createdAt;
          mergedMap.set(mappedUid, {
            ...existing,
            displayName: rec.displayName || existing.displayName,
            photoURL: rec.photoURL || existing.photoURL,
            status: existing.status === 'blocked' || rec.status === 'blocked' ? 'blocked' : 'active',
            loginCount: Math.max(existing.loginCount || 1, rec.loginCount || 1),
            welcomeEmailSent: Boolean(existing.welcomeEmailSent || rec.welcomeEmailSent),
            welcomeEmailSentAt: rec.welcomeEmailSentAt || existing.welcomeEmailSentAt || '',
            createdAt: earliestCreated,
            lastLoginAt: latestLogin,
          });
        }
      };

      // 1. Load from backend encrypted RegisteredUsers store (Admin Auth protected)
      try {
        const res = await fetch('/api/admin/gmail-users', {
          headers: { Authorization: `Bearer ${authToken}` },
          cache: 'no-store',
        });
        const json = await res.json();
        if (json?.success && Array.isArray(json.data)) {
          for (const item of json.data) {
            addRecord({
              uid: item.uid || item.userId,
              displayName: item.displayName || item.firstName || 'Google User',
              email: item.email || '',
              photoURL: item.photoURL || '',
              provider: 'google.com',
              status: item.status === 'blocked' || item.isBlocked ? 'blocked' : 'active',
              loginCount: Number(item.loginCount || 1),
              welcomeEmailSent: Boolean(item.welcomeEmailSent),
              welcomeEmailSentAt: item.welcomeEmailSentAt || '',
              createdAt: item.createdAt || new Date().toISOString(),
              lastLoginAt: item.lastLoginAt || item.lastActive || new Date().toISOString(),
            });
          }
        }
      } catch {}

      // 2. Merge live Firestore registered_users ONLY if signed-in user is verified Firebase Admin
      if (await isCloudFirestoreAdmin(auth.currentUser)) {
        try {
          const cloudUsers = await loadAllCloudRegisteredUsers();
          for (const cu of cloudUsers) {
            addRecord(cu);
          }
        } catch {}
      }

      const sorted = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime()
      );
      setUsers(sorted);
    } catch (err: any) {
      showToast('error', `Gmail User তালিকা লোড ব্যর্থ: ${err?.message || 'আবার চেষ্টা করুন'}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadGmailUsers();
  }, [authToken]);

  const handleConfirmAction = async () => {
    if (!confirmTarget) return;
    setIsProcessing(true);

    try {
      if (confirmTarget.action === 'delete') {
        const res = await fetch(`/api/admin/gmail-users/${encodeURIComponent(confirmTarget.uid)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || 'অ্যাকাউন্ট ডিলিট করা যায়নি।');
        }

        if (await isCloudFirestoreAdmin(auth.currentUser)) {
          try {
            await deleteCloudRegisteredUser(confirmTarget.uid);
          } catch {}
        }

        setUsers((prev) => prev.filter((u) => u.uid !== confirmTarget.uid));
        showToast('success', `${confirmTarget.email} অ্যাকাউন্ট সফলভাবে ডিলিট করা হয়েছে।`);
      } else {
        const nextStatus: 'active' | 'blocked' =
          confirmTarget.action === 'block' ? 'blocked' : 'active';

        const res = await fetch(
          `/api/admin/gmail-users/${encodeURIComponent(confirmTarget.uid)}/status`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ status: nextStatus }),
          }
        );
        const json = await res.json().catch(() => null);

        const isFbAdmin = await isCloudFirestoreAdmin(auth.currentUser);
        if (isFbAdmin) {
          try {
            await updateCloudRegisteredUserStatus(confirmTarget.uid, nextStatus);
          } catch {}
        }

        if (!res.ok && !isFbAdmin) {
          throw new Error(json?.message || 'স্ট্যাটাস আপডেট করা যায়নি।');
        }

        setUsers((prev) =>
          prev.map((u) => (u.uid === confirmTarget.uid ? { ...u, status: nextStatus } : u))
        );
        showToast(
          'success',
          nextStatus === 'blocked'
            ? `${confirmTarget.email} সফলভাবে ব্লক করা হয়েছে।`
            : `${confirmTarget.email} সফলভাবে আনব্লক করা হয়েছে।`
        );
      }

      setConfirmTarget(null);
    } catch (err: any) {
      showToast('error', err?.message || 'অপারেশন সম্পন্ন করা যায়নি।');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSendWelcomeEmail = async (targetUser: RegisteredUserProfile) => {
    setSendingWelcomeUid(targetUser.uid);
    try {
      const res = await fetch(
        `/api/admin/gmail-users/${encodeURIComponent(targetUser.uid)}/send-welcome-email`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'স্বাগতম ইমেইল পাঠানো সম্ভব হয়নি।');
      }

      setUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUser.uid
            ? { ...u, welcomeEmailSent: true, welcomeEmailSentAt: new Date().toISOString() }
            : u
        )
      );
      showToast('success', data.message || `${targetUser.email} ঠিকানায় স্বাগতম ইমেইল সফলভাবে পাঠানো হয়েছে!`);
    } catch (err: any) {
      showToast('error', err?.message || 'Welcome ইমেইল পাঠাতে সমস্যা হয়েছে।');
    } finally {
      setSendingWelcomeUid(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    if (statusFilter === 'active' && u.status === 'blocked') return false;
    if (statusFilter === 'blocked' && u.status !== 'blocked') return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.uid?.toLowerCase().includes(q)
    );
  });

  const activeCount = users.filter((u) => u.status !== 'blocked').length;
  const blockedCount = users.filter((u) => u.status === 'blocked').length;

  return (
    <div className="space-y-6">
      {/* Feedback Alert */}
      {toast && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 border ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <Mail className="w-5 h-5 text-sky-400" />
            <span>Gmail User List</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Google Firebase Authentication ও Firestore-এ নিবন্ধিত সকল Gmail ইউজারের তালিকা ও নিয়ন্ত্রণ।
          </p>
        </div>

        <button
          type="button"
          onClick={loadGmailUsers}
          disabled={isLoading}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>তালিকা রিফ্রেশ করুন</span>
        </button>
      </div>

      {/* KPI Filter Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
            statusFilter === 'all'
              ? 'bg-sky-500/15 border-sky-500/40 text-white'
              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">মোট Registered Gmail User</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-white font-mono tabular-nums">
            {users.length} জন
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('active')}
          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
            statusFilter === 'active'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Active User</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-400 font-mono tabular-nums">
            {activeCount} জন
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('blocked')}
          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
            statusFilter === 'blocked'
              ? 'bg-rose-500/15 border-rose-500/40 text-white'
              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Blocked User</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-rose-400 font-mono tabular-nums">
            {blockedCount} জন
          </div>
        </button>
      </div>

      {/* Search & Table Container */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-950/40">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="User Name বা Gmail লিখে খুঁজুন..."
              className="w-full min-h-[40px] pl-9 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-sky-500 text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
            />
          </div>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            প্রদর্শিত ইউজার: {filteredUsers.length} জন
          </span>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800 font-semibold">
              <tr>
                <th className="py-3 px-4">User Name ও Profile Picture</th>
                <th className="py-3 px-4">Gmail Address</th>
                <th className="py-3 px-4">Account তৈরির তারিখ</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4">Welcome ইমেইল</th>
                <th className="py-3 px-4">User Status</th>
                <th className="py-3 px-4 text-right">Admin Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-300">
              {isLoading && filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Gmail User তালিকা লোড হচ্ছে...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    এখনো কোনো Registered Gmail User পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isBlocked = u.status === 'blocked';
                  const initial = (u.displayName || u.email || 'U').charAt(0).toUpperCase();
                  return (
                    <tr key={u.uid} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          {u.photoURL ? (
                            <img
                              src={u.photoURL}
                              alt={u.displayName}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-sky-300 shrink-0">
                              {initial}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate max-w-[180px]">{u.displayName}</p>
                            <p className="font-mono text-[11px] text-slate-500 truncate max-w-[180px]">
                              UID: {u.uid}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-sky-300">
                        {u.email}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-300">
                        {formatDateTimeBn(u.createdAt)}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-300">
                        <div>{formatDateTimeBn(u.lastLoginAt)}</div>
                        <div className="text-[11px] text-slate-500">মোট {u.loginCount || 1} বার</div>
                      </td>

                      <td className="py-3.5 px-4">
                        {isBlocked ? (
                          <span className="inline-flex items-center gap-1.5 text-rose-400 font-bold">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>Blocked</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Active</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSendWelcomeEmail(u)}
                            disabled={sendingWelcomeUid === u.uid}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            title="ব্যবহারকারীর জিমেইলে স্বাগতম (Welcome) ইমেইল পাঠান"
                          >
                            <Mail className={`w-3.5 h-3.5 text-sky-400 ${sendingWelcomeUid === u.uid ? 'animate-bounce' : ''}`} />
                            <span>{sendingWelcomeUid === u.uid ? 'পাঠানো হচ্ছে...' : 'Welcome ইমেইল'}</span>
                          </button>

                          {isBlocked ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmTarget({
                                  uid: u.uid,
                                  displayName: u.displayName,
                                  email: u.email,
                                  action: 'unblock',
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Unblock</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmTarget({
                                  uid: u.uid,
                                  displayName: u.displayName,
                                  email: u.email,
                                  action: 'block',
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Block</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setConfirmTarget({
                                uid: u.uid,
                                displayName: u.displayName,
                                email: u.email,
                                action: 'delete',
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Responsive Cards */}
        <div className="md:hidden divide-y divide-slate-800/70">
          {filteredUsers.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500">
              {isLoading ? 'লোড হচ্ছে...' : 'এখনো কোনো Registered Gmail User পাওয়া যায়নি।'}
            </div>
          ) : (
            filteredUsers.map((u) => {
              const isBlocked = u.status === 'blocked';
              const initial = (u.displayName || u.email || 'U').charAt(0).toUpperCase();
              return (
                <div key={u.uid} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {u.photoURL ? (
                        <img
                          src={u.photoURL}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-sm text-sky-300 shrink-0">
                          {initial}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{u.displayName}</p>
                        <p className="text-xs font-mono text-sky-300 truncate">{u.email}</p>
                      </div>
                    </div>

                    {isBlocked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400 shrink-0">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Blocked</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400 shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Active</span>
                      </span>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400 space-y-1 font-mono tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>তৈরি: {formatDateTimeBn(u.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Last Login: {formatDateTimeBn(u.lastLoginAt)} ({u.loginCount || 1}x)</span>
                    </div>
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <Mail className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>
                        Welcome ইমেইল:{' '}
                        {u.welcomeEmailSent ? (
                          <strong className="text-emerald-400">পাঠানো হয়েছে</strong>
                        ) : (
                          <strong className="text-amber-400">বাকি আছে</strong>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSendWelcomeEmail(u)}
                      disabled={sendingWelcomeUid === u.uid}
                      className="min-h-[40px] px-2 py-2 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      title="স্বাগতম ইমেইল পাঠান"
                    >
                      <Mail className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>{sendingWelcomeUid === u.uid ? 'পাঠাচ্ছে...' : 'Welcome Mail'}</span>
                    </button>

                    {isBlocked ? (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmTarget({
                            uid: u.uid,
                            displayName: u.displayName,
                            email: u.email,
                            action: 'unblock',
                          })
                        }
                        className="min-h-[40px] px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Unblock</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmTarget({
                            uid: u.uid,
                            displayName: u.displayName,
                            email: u.email,
                            action: 'block',
                          })
                        }
                        className="min-h-[40px] px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Block</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmTarget({
                          uid: u.uid,
                          displayName: u.displayName,
                          email: u.email,
                          action: 'delete',
                        })
                      }
                      className="min-h-[40px] px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Password Security Footer Note */}
      <div className="rounded-xl bg-slate-900/60 border border-slate-800 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-400 leading-relaxed">
        <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <span>
          নিরাপত্তা নীতি: ব্যবহারকারীর Gmail বা Google অ্যাকাউন্টের কোনো পাসওয়ার্ড কখনো সংগ্রহ, সংরক্ষণ বা Admin Panel-এ প্রদর্শন করা হয় না। কেবল Google Firebase Authentication-এর যাচাইকৃত প্রোফাইল তথ্য প্রদর্শিত হচ্ছে।
        </span>
      </div>

      {/* Confirmation Modal */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2.5 rounded-xl border ${
                    confirmTarget.action === 'unblock'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                  }`}
                >
                  {confirmTarget.action === 'delete' ? (
                    <Trash2 className="w-5 h-5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">
                    {confirmTarget.action === 'delete'
                      ? 'User Account ডিলিট নিশ্চিতকরণ'
                      : confirmTarget.action === 'block'
                      ? 'User ব্লক নিশ্চিতকরণ'
                      : 'User আনব্লক নিশ্চিতকরণ'}
                  </h4>
                  <p className="text-xs text-slate-400">{confirmTarget.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              আপনি কি নিশ্চিতভাবে <strong className="text-white">{confirmTarget.displayName}</strong> ({confirmTarget.email})-এর অ্যাকাউন্ট{' '}
              {confirmTarget.action === 'delete' ? (
                <span className="text-rose-400 font-bold">স্থায়ীভাবে ডিলিট (Delete)</span>
              ) : confirmTarget.action === 'block' ? (
                <span className="text-amber-400 font-bold">ব্লক (Block)</span>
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
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={isProcessing}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 ${
                  confirmTarget.action === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : confirmTarget.action === 'block'
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <span>
                  {isProcessing
                    ? 'প্রসেসিং হচ্ছে...'
                    : confirmTarget.action === 'delete'
                    ? 'হ্যাঁ, ডিলিট করুন'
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
