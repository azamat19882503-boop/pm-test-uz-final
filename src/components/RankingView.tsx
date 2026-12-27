import { useMemo, useState } from 'react';
import { Award, ChevronDown, Flame, Medal, Save, Trophy, User } from 'lucide-react';
import type { LeaderboardEntry, UserGrade, UserProfile } from '../types.ts';
import { getRankInfo, RANKS, UZBEK_DISTRICTS } from '../lib/gamification.ts';
import { ShareButton } from './ShareButton.tsx';

interface RankingViewProps {
  entries: LeaderboardEntry[];
  userProfile: UserProfile | null;
  localXp: number;
  localStreak: number;
  onUpdateProfile: (updates: {
    displayName: string;
    district: string;
    school: string;
    grade: UserGrade;
  }) => Promise<void>;
  onSignIn: () => void;
  embedded?: boolean;
}

const PODIUM_STYLES = [
  {
    bg: 'bg-gradient-to-br from-[#FFFBEB] via-[#FEF3C7] to-[#FFEDD5] border-[#FBBF24] shadow-[0_14px_28px_-14px_rgba(217,119,6,0.45)]',
    rankText: 'text-[#B45309]',
    label: '1-o‘rin',
    iconColor: 'text-[#D97706]',
    topBar: 'bg-gradient-to-r from-[#F59E0B] to-[#EA580C]',
  },
  {
    bg: 'bg-gradient-to-br from-white via-[#F1F5F9] to-[#E2E8F0] border-[#CBD5E1] shadow-[0_12px_24px_-14px_rgba(71,85,105,0.28)]',
    rankText: 'text-[#334155]',
    label: '2-o‘rin',
    iconColor: 'text-[#64748B]',
    topBar: 'bg-gradient-to-r from-[#64748B] to-[#94A3B8]',
  },
  {
    bg: 'bg-gradient-to-br from-[#FFF7ED] via-[#FFEDD5] to-[#FED7AA]/70 border-[#FB923C] shadow-[0_12px_24px_-14px_rgba(234,88,12,0.32)]',
    rankText: 'text-[#C2410C]',
    label: '3-o‘rin',
    iconColor: 'text-[#EA580C]',
    topBar: 'bg-gradient-to-r from-[#EA580C] to-[#F97316]',
  },
];

export function RankingView({
  entries,
  userProfile,
  localXp,
  localStreak,
  onUpdateProfile,
  onSignIn,
  embedded = false,
}: RankingViewProps) {
  const [scope, setScope] = useState<'republic' | 'district' | 'school'>('republic');
  const [selectedDistrict, setSelectedDistrict] = useState(
    userProfile?.district || 'Nurota tumani',
  );
  const [ranksOpenMobile, setRanksOpenMobile] = useState(false);

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(userProfile?.displayName || '');
  const [districtInput, setDistrictInput] = useState(userProfile?.district || 'Nurota tumani');
  const [schoolInput, setSchoolInput] = useState(userProfile?.school || '');
  const [gradeInput, setGradeInput] = useState<UserGrade>(userProfile?.grade || '4-sinf');
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState('');

  const currentXp = userProfile ? userProfile.xp : localXp;
  const currentStreak = userProfile ? userProfile.streak : localStreak;
  const rank = getRankInfo(currentXp);
  const mySchool = (userProfile?.school || '').trim().toLowerCase();

  const filteredEntries = useMemo(() => {
    const activeSorted = [...entries]
      .filter((e) => e.xp > 0)
      .sort((a, b) => b.xp - a.xp);
    if (scope === 'district') {
      return activeSorted.filter((e) => e.district === selectedDistrict);
    }
    if (scope === 'school') {
      if (!mySchool) return [];
      return activeSorted.filter(
        (e) => (e.school || '').trim().toLowerCase() === mySchool,
      );
    }
    return activeSorted;
  }, [entries, scope, selectedDistrict, mySchool]);

  const myRankIndex = useMemo(() => {
    if (!userProfile?.uid || currentXp <= 0) return -1;
    return filteredEntries.findIndex((e) => e.userId === userProfile.uid);
  }, [filteredEntries, userProfile?.uid, currentXp]);

  const topThree = filteredEntries.slice(0, 3);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNote('');
    try {
      await onUpdateProfile({
        displayName: nameInput.trim() || "O‘quvchi",
        district: districtInput,
        school: schoolInput.trim() || '1-maktab',
        grade: gradeInput,
      });
      setEditing(false);
      setSavedNote("Profil ma’lumotlari saqlandi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={embedded ? 'space-y-6' : 'max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20 space-y-8'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#D6E4F7]">
        <div>
          <p className="text-sm font-bold text-[#D97706] mb-1">
            Motivatsiya va do‘stona bellashuv
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-tight">
            Umumiy Reyting jadvali
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ShareButton
            compact
            variant="gold"
            label="Do‘stlarni chaqirish"
            text={`Men PM-Ustoz reytingida ${currentXp} ball yig‘dim! Sen ham qo‘shil va bellash:`}
          />
          <div
            role="group"
            aria-label="Hudud filtri"
            className="flex flex-wrap items-center gap-1 p-1 bg-white border-[1.5px] border-[#D6E4F7] rounded-2xl w-fit shadow-sm"
          >
            {(
              [
                { id: 'republic', label: 'Respublika' },
                { id: 'district', label: 'Tumanim' },
                { id: 'school', label: 'Maktabim' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setScope(btn.id)}
                className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  scope === btn.id
                    ? 'bg-gradient-to-r from-[#2563EB] to-[#0284C7] text-white shadow-sm'
                    : 'text-[#425470] hover:text-[#0F2140]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Leaderboard Column */}
        <div className="lg:col-span-8 space-y-5">
          {scope === 'district' && (
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="district-select" className="text-sm font-medium text-slate-600 whitespace-nowrap">
                Tuman:
              </label>
              <select
                id="district-select"
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                className="px-4 py-2 text-sm font-medium bg-white border border-[#DDE6F2] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              >
                {UZBEK_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'school' && (
            <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] px-4 py-3 text-xs sm:text-sm text-[#1E3A8A] flex flex-wrap items-center justify-between gap-2">
              <span>
                Maktabingiz:{' '}
                <strong>{userProfile?.school?.trim() || 'Hali kiritilmagan'}</strong>
              </span>
              {userProfile && (
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(userProfile.displayName);
                    setDistrictInput(userProfile.district);
                    setSchoolInput(userProfile.school);
                    setGradeInput(userProfile.grade);
                    setEditing(true);
                  }}
                  className="text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
                >
                  Maktabni o‘zgartirish
                </button>
              )}
            </div>
          )}

          {/* Pinned Current Student Rank Card */}
          <div className="rounded-2xl border-[1.5px] border-[#93C5FD] bg-gradient-to-r from-[#EFF6FF] via-white to-[#EEF2FF] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white flex flex-col items-center justify-center shrink-0 shadow-sm">
                <span className="text-[10px] font-semibold leading-none opacity-90">O‘rin</span>
                <span className="font-mono text-base font-extrabold leading-tight tabular-nums">
                  {myRankIndex >= 0 ? `#${myRankIndex + 1}` : '—'}
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#1D4ED8] flex items-center gap-1">
                  <User className="w-3.5 h-3.5" />
                  <span>Sizning o‘rningiz ({scope === 'republic' ? 'Respublika' : scope === 'district' ? selectedDistrict : 'Maktabim'})</span>
                </div>
                <div className="font-display text-base sm:text-lg font-extrabold text-[#0F2140] truncate">
                  {userProfile?.displayName || 'Mehmon o‘quvchi'}
                </div>
                <div className="text-xs text-[#425470] truncate">
                  {currentXp <= 0
                    ? 'Reytingga kirish uchun birinchi ballni to‘plang'
                    : userProfile
                      ? `${userProfile.district} · ${userProfile.school || 'Maktab ko‘rsatilmagan'}`
                      : 'Google orqali kiring va reytingda saqlaning'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4 shrink-0 border-t sm:border-t-0 border-[#D6E4F7] pt-3 sm:pt-0">
              <div className="text-left sm:text-right">
                <div className="text-[11px] text-slate-500">Ketma-ket kun</div>
                <div className="font-mono text-sm font-bold text-[#D97706] tabular-nums">
                  {currentStreak} kun
                </div>
              </div>
              <div className="h-8 w-px bg-[#D6E4F7]" />
              <div className="text-left sm:text-right">
                <div className="text-[11px] text-slate-500">Umumiy ball</div>
                <div className="font-mono text-lg font-extrabold text-[#1D4ED8] tabular-nums">
                  {currentXp.toLocaleString('uz-UZ')} ball
                </div>
              </div>
            </div>
          </div>

          {/* Friendly Top 3 Podium */}
          {topThree.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {topThree.map((entry, idx) => {
                const style = PODIUM_STYLES[idx];
                const isMe = userProfile?.uid === entry.userId;
                return (
                  <div
                    key={entry.userId}
                    className={`rounded-3xl border-[1.5px] overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5 ${style.bg}`}
                  >
                    <div className={`h-1.5 w-full ${style.topBar}`} aria-hidden="true" />
                    <div className="p-5 flex flex-col justify-between flex-1 gap-4">
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold inline-flex items-center gap-1.5 ${style.rankText}`}>
                        {idx === 0 ? <Trophy className={`w-4 h-4 ${style.iconColor}`} /> : <Medal className={`w-4 h-4 ${style.iconColor}`} />}
                        <span>{style.label}</span>
                      </span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#B45309]">
                        {entry.streak} kun
                      </span>
                    </div>
                    <div>
                      <p className="font-display text-lg font-bold text-[#0F2140] truncate">
                        {entry.displayName}
                        {isMe ? ' (Siz)' : ''}
                      </p>
                      <p className="text-xs text-[#425470] mt-0.5 truncate">
                        {entry.district} · {entry.school}
                      </p>
                    </div>
                    <p className="font-mono tabular-nums text-xl font-bold text-[#0F2140]">
                      {entry.xp.toLocaleString('uz-UZ')} ball
                    </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="card-soft rounded-3xl overflow-hidden">
            {filteredEntries.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-600">
                {scope === 'school'
                  ? mySchool
                    ? 'Maktabingizda hozircha ball to‘plagan o‘quvchilar yo‘q. Birinchi bo‘lib ball yig‘ing!'
                    : 'Avval o‘ng tomondagi profildan maktabingiz nomini kiriting.'
                  : 'Ushbu hududda hozircha ball to‘plagan o‘quvchilar yo‘q. Birinchi bo‘lib ball yig‘ing!'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F4F7FC] text-xs font-semibold text-slate-500 border-b border-[#DDE6F2]">
                    <tr>
                      <th className="text-left px-6 py-3.5 w-14">#</th>
                      <th className="text-left px-4 py-3.5">O‘quvchi</th>
                      <th className="text-left px-4 py-3.5">Tuman / Maktab</th>
                      <th className="text-right px-4 py-3.5 whitespace-nowrap">Ketma-ket kun</th>
                      <th className="text-right px-6 py-3.5 whitespace-nowrap">Ball</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3FA]">
                    {filteredEntries.map((entry, idx) => {
                      const isMe = userProfile?.uid === entry.userId;
                      return (
                        <tr
                          key={entry.userId}
                          className={isMe ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFE] transition-colors'}
                        >
                          <td className="px-6 py-4 font-mono tabular-nums font-bold text-slate-700">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-4">
                            <div className="font-semibold text-[#10203A]">
                              {entry.displayName}
                              {isMe && <span className="text-xs text-[#2563EB] ml-2">(Siz)</span>}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {entry.grade} · {getRankInfo(entry.xp).title}
                            </div>
                          </td>
                          <td className="px-4 py-4 text-slate-600">
                            <div>{entry.district}</div>
                            <div className="text-xs text-slate-500">{entry.school}</div>
                          </td>
                          <td className="px-4 py-4 text-right font-mono tabular-nums font-semibold text-[#D97706] whitespace-nowrap">
                            {entry.streak} kun
                          </td>
                          <td className="px-6 py-4 text-right font-mono tabular-nums font-bold text-[#10203A] whitespace-nowrap">
                            {entry.xp.toLocaleString('uz-UZ')}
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

        {/* Right Profile & Ranks Column */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="card-soft rounded-3xl p-6 space-y-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border border-[#FDE68A] shrink-0 bg-[#FEF3C7]">
                <img
                  src="/assets/images/medal_faxriy_yulduz_photo.webp"
                  alt="Faxriy yulduz medali"
                  width={320}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover ${currentStreak >= 7 ? '' : 'opacity-50 grayscale'}`}
                />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Faxriy yulduz medali</p>
                <p className="font-display text-lg font-bold text-[#10203A]">
                  {currentStreak >= 7 ? 'Qozonilgan!' : `${currentStreak} / 7 ketma-ket kun`}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>Sinov chiptalari: {userProfile?.mockTickets ?? 0}</span>
                </p>
              </div>
            </div>

            <div className="border-t border-[#E6EEF7] pt-4">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-bold text-[#10203A]">{rank.title}</span>
                <span className="font-mono tabular-nums font-semibold text-[#2563EB]">{currentXp} ball</span>
              </div>
              <div className="h-3 bg-[#EDF2FA] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#2563EB] rounded-full"
                  style={{ width: `${rank.progressPercent}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 mt-2">
                {rank.nextTitle
                  ? `Keyingi daraja (${rank.nextTitle}) uchun yana ${rank.xpToNext} ball kerak.`
                  : "Siz eng yuqori darajadasiz!"}
              </p>
            </div>

            <div className="border-t border-[#E6EEF7] pt-3">
              <button
                type="button"
                onClick={() => setRanksOpenMobile((v) => !v)}
                aria-expanded={ranksOpenMobile}
                className="w-full flex items-center justify-between text-xs font-bold text-[#10203A] md:cursor-default md:pointer-events-none py-1 cursor-pointer"
              >
                <span>Darajalar zinapoyasi</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 transition-transform md:hidden ${ranksOpenMobile ? 'rotate-180' : ''}`}
                />
              </button>
              <div className={`${ranksOpenMobile ? 'block' : 'hidden'} md:block space-y-2 pt-2`}>
                {RANKS.map((r) => (
                  <div key={r.title} className="flex items-center justify-between text-xs">
                    <span className={currentXp >= r.minXp ? 'font-bold text-[#10203A]' : 'text-slate-500'}>
                      {r.title}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {r.maxXp ? `${r.minXp}–${r.maxXp}` : `${r.minXp}+`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card-soft rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#10203A] flex items-center gap-2">
                <Award className="w-4 h-4 text-[#2563EB]" />
                <span>O‘quvchi profili</span>
              </h2>
              {userProfile && !editing && (
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(userProfile.displayName);
                    setDistrictInput(userProfile.district);
                    setSchoolInput(userProfile.school);
                    setGradeInput(userProfile.grade);
                    setEditing(true);
                  }}
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  Tahrirlash
                </button>
              )}
            </div>

            {savedNote && <p className="text-xs text-[#059669] font-semibold">{savedNote}</p>}

            {!userProfile ? (
              <div className="space-y-3.5">
                <p className="text-sm text-slate-600 leading-relaxed">
                  Maktabingiz va tumaningiz reytingida qatnashish uchun Google akkaunt orqali kiring.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="btn-primary-soft w-full px-4 py-3 text-sm font-semibold rounded-2xl cursor-pointer"
                >
                  Google orqali kirish
                </button>
              </div>
            ) : editing ? (
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Ism familiya"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-[#DDE6F2] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
                <select
                  value={districtInput}
                  onChange={(e) => setDistrictInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-[#DDE6F2] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {UZBEK_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={schoolInput}
                  onChange={(e) => setSchoolInput(e.target.value)}
                  placeholder="Maktab (masalan: 1-IDUM)"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-[#DDE6F2] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
                <select
                  value={gradeInput}
                  onChange={(e) => setGradeInput(e.target.value as UserGrade)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-[#DDE6F2] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  <option value="3-sinf">3-sinf</option>
                  <option value="4-sinf">4-sinf</option>
                </select>
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary-soft flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-semibold rounded-xl cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Saqlash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-[#F4F7FC] rounded-xl cursor-pointer"
                  >
                    Bekor
                  </button>
                </div>
              </form>
            ) : (
              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Ism</dt>
                  <dd className="font-semibold text-[#10203A]">{userProfile.displayName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Hudud</dt>
                  <dd className="text-[#10203A]">{userProfile.district}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Maktab</dt>
                  <dd className="text-[#10203A]">{userProfile.school}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Sinf</dt>
                  <dd className="text-[#10203A]">{userProfile.grade}</dd>
                </div>
              </dl>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
