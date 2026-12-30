import { useMemo, useState } from 'react';
import {
  MapPin,
  Search,
  Shield,
  ShieldOff,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react';
import type { UserProfile } from '../../types';

interface AdminUsersTabProps {
  students: UserProfile[];
  adminUids: string[];
  primaryAdminEmails: string[];
  envAdminEmails?: string[];
  currentAdminEmail: string;
  onGrantAdmin: (uid: string, email: string) => Promise<void>;
  onRevokeAdmin: (uid: string) => Promise<void>;
}

type UserFilter = 'all' | 'admins' | 'with_region' | 'active_testers';

export function AdminUsersTab({
  students,
  adminUids,
  primaryAdminEmails,
  envAdminEmails = [],
  currentAdminEmail,
  onGrantAdmin,
  onRevokeAdmin,
}: AdminUsersTabProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const isPrimaryOwner = (u: UserProfile) =>
    primaryAdminEmails.includes((u.email || '').toLowerCase());

  const isEnvAdmin = (u: UserProfile) =>
    envAdminEmails.includes((u.email || '').toLowerCase());

  const isUserAdmin = (u: UserProfile) =>
    isPrimaryOwner(u) || isEnvAdmin(u) || adminUids.includes(u.uid);

  const stats = useMemo(() => {
    const total = students.length;
    const withRegion = students.filter((s) => Boolean(s.district && s.district.trim())).length;
    const testers = students.filter((s) => (s.totalAnswered || 0) > 0).length;
    const admins = students.filter((s) => isUserAdmin(s)).length;
    return { total, withRegion, testers, admins };
  }, [students, adminUids]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((u) => {
      if (filter === 'admins' && !isUserAdmin(u)) return false;
      if (filter === 'with_region' && !(u.district && u.district.trim())) return false;
      if (filter === 'active_testers' && (u.totalAnswered || 0) === 0) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.district || '').toLowerCase().includes(q)
      );
    });
  }, [students, filter, search, adminUids]);

  const handleToggle = async (u: UserProfile) => {
    setBusyUid(u.uid);
    try {
      if (adminUids.includes(u.uid)) {
        await onRevokeAdmin(u.uid);
      } else {
        await onGrantAdmin(u.uid, u.email || '');
      }
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 shadow-[0_2px_10px_rgba(20,40,80,0.03)]">
      <div className="flex items-start gap-3 mb-5">
        <div className="h-10 w-10 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center shrink-0">
          <UserCog className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-[17px] font-bold text-[#0F1E3A] leading-tight">
            Foydalanuvchilar va administrator huquqlari
          </h2>
          <p className="text-[13px] text-[#5B6B82] mt-0.5">
            Ro‘yxatdan o‘tgan o‘quvchilar, hududlar, natijalar hamda admin huquqlarini boshqarish.
          </p>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#E6F0FF] text-[#0F62FE] flex items-center justify-center mb-2">
            <Users className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.total}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Jami foydalanuvchilar</p>
        </div>
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center mb-2">
            <MapPin className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.withRegion}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Hudud tanlangan</p>
        </div>
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#E6F7EE] text-[#15803D] flex items-center justify-center mb-2">
            <Trophy className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.testers}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Test topshirganlar</p>
        </div>
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#FEF3C7] text-[#D97706] flex items-center justify-center mb-2">
            <Shield className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.admins}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Administratorlar</p>
        </div>
      </div>

      {/* Search + filter */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-[#8595AD] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ism, email yoki viloyat..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `Hammasi (${stats.total})` },
              { id: 'admins', label: `Adminlar (${stats.admins})` },
              { id: 'with_region', label: `Hududli (${stats.withRegion})` },
              { id: 'active_testers', label: `Test ishlagan (${stats.testers})` },
            ] as Array<{ id: UserFilter; label: string }>
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilter(c.id)}
              className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold border cursor-pointer ${
                filter === c.id
                  ? 'bg-[#0F62FE] border-[#0F62FE] text-white'
                  : 'bg-white border-[#D4E0F0] text-[#3B4C66] hover:bg-[#F4F8FD]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[#E2EAF5] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#6C7E98]">
            Mos foydalanuvchilar topilmadi.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead className="bg-[#F6F9FD] border-b border-[#E2EAF5] text-[11px] font-bold text-[#5B6B82]">
                <tr>
                  <th className="py-3 px-4">Foydalanuvchi</th>
                  <th className="py-3 px-4">Hudud</th>
                  <th className="py-3 px-4 text-right">Testlar / Ball</th>
                  <th className="py-3 px-4">Huquq</th>
                  <th className="py-3 px-4 text-right">Boshqaruv</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                {filtered.map((u) => {
                  const primary = isPrimaryOwner(u);
                  const envOnly = isEnvAdmin(u) && !primary && !adminUids.includes(u.uid);
                  const admin = isUserAdmin(u);
                  const isSelf = (u.email || '').toLowerCase() === currentAdminEmail.toLowerCase();
                  return (
                    <tr key={u.uid} className="hover:bg-[#F9FBFE]">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0F1E3A]">
                          {u.displayName || 'Foydalanuvchi'}
                        </div>
                        <div className="text-[11.5px] text-[#6C7E98]">{u.email || u.uid}</div>
                      </td>
                      <td className="py-3 px-4 text-[#334155]">
                        {u.district || <span className="text-[#94A3B8]">Tanlanmagan</span>}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-bold text-[#0F1E3A]">{u.xp || 0} ball</div>
                        <div className="text-[11.5px] text-[#6C7E98]">
                          {u.totalAnswered || 0} ta savol
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                            primary
                              ? 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]'
                              : envOnly
                                ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                                : admin
                                  ? 'bg-[#E6F0FF] text-[#0F62FE] border-[#BFDBFE]'
                                  : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]'
                          }`}
                        >
                          {primary
                            ? 'Asosiy ega'
                            : envOnly
                              ? 'ADMIN_EMAILS (Firestore kerak)'
                              : admin
                                ? 'Admin'
                                : 'O‘quvchi'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {primary || isSelf ? (
                          <span className="text-[11.5px] text-[#94A3B8]">Himoyalangan</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyUid === u.uid}
                            onClick={() => handleToggle(u)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer disabled:opacity-60 ${
                              adminUids.includes(u.uid)
                                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                                : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#0F62FE]'
                            }`}
                          >
                            {adminUids.includes(u.uid) ? (
                              <>
                                <ShieldOff className="h-3.5 w-3.5" /> Huquqni olish
                              </>
                            ) : (
                              <>
                                <Shield className="h-3.5 w-3.5" /> Admin qilish
                              </>
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
