import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  Gauge,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import type { Question, QuestionReport, ReportStatus } from '../../types';
import type { ExamAttemptItem } from './types';
import { exportResultsCsv } from '../../lib/adminCsv';

interface AdminParticipantsTabProps {
  attempts: ExamAttemptItem[];
  questions: Question[];
  reports: QuestionReport[];
  loading: boolean;
  onRefresh: () => void;
  onDeleteAttempt: (id: string) => Promise<void>;
  onUpdateReportStatus: (id: string, status: ReportStatus) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
  onEditQuestion: (q: Question) => void;
}

type SubTab = 'results' | 'ranking' | 'hardest' | 'qa';

function formatDuration(sec: number): string {
  if (sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} daq ${s} son` : `${s} son`;
}

function getLevelBadge(score: number): { label: string; cls: string } {
  if (score >= 85) return { label: 'Oliy natija (PM tayyor)', cls: 'text-[#15803D]' };
  if (score >= 70) return { label: 'Yaxshi daraja (70%+)', cls: 'text-[#0F62FE]' };
  if (score >= 50) return { label: 'O‘rtacha daraja', cls: 'text-[#B45309]' };
  return { label: 'Tayyorgarlikni davom ettiring', cls: 'text-[#DC2626]' };
}

export function AdminParticipantsTab({
  attempts,
  questions,
  reports,
  loading,
  onRefresh,
  onDeleteAttempt,
  onUpdateReportStatus,
  onDeleteReport,
  onEditQuestion,
}: AdminParticipantsTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('results');
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'high' | 'mid' | 'low'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'score_desc' | 'score_asc'>('newest');

  const uniqueSections = useMemo(
    () => Array.from(new Set(attempts.map((a) => a.section))).filter(Boolean),
    [attempts],
  );

  const stats = useMemo(() => {
    const totalTests = attempts.length;
    const uniqueUsers = new Set(attempts.map((a) => a.studentName.toLowerCase())).size;
    const avgScore =
      totalTests > 0
        ? Math.round(attempts.reduce((sum, a) => sum + a.scorePercent, 0) / totalTests)
        : 0;
    const highResults = attempts.filter((a) => a.scorePercent >= 70).length;
    return { totalTests, uniqueUsers, avgScore, highResults };
  }, [attempts]);

  const filteredAttempts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = attempts.filter((a) => {
      if (sectionFilter !== 'all' && a.section !== sectionFilter) return false;
      if (tierFilter === 'high' && a.scorePercent < 70) return false;
      if (tierFilter === 'mid' && (a.scorePercent < 50 || a.scorePercent >= 70)) return false;
      if (tierFilter === 'low' && a.scorePercent >= 50) return false;
      if (q && !a.studentName.toLowerCase().includes(q) && !a.section.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === 'score_desc') return b.scorePercent - a.scorePercent;
      if (sortBy === 'score_asc') return a.scorePercent - b.scorePercent;
      return b.createdAt - a.createdAt;
    });
  }, [attempts, search, sectionFilter, tierFilter, sortBy]);

  const ranking = useMemo(() => {
    const byStudent = new Map<
      string,
      { name: string; bestScore: number; avgScore: number; count: number; totalCorrect: number }
    >();
    for (const a of attempts) {
      const key = a.studentName.toLowerCase();
      const prev = byStudent.get(key);
      if (!prev) {
        byStudent.set(key, {
          name: a.studentName,
          bestScore: a.scorePercent,
          avgScore: a.scorePercent,
          count: 1,
          totalCorrect: a.correctCount,
        });
      } else {
        prev.bestScore = Math.max(prev.bestScore, a.scorePercent);
        prev.totalCorrect += a.correctCount;
        prev.avgScore = Math.round((prev.avgScore * prev.count + a.scorePercent) / (prev.count + 1));
        prev.count += 1;
      }
    }
    return Array.from(byStudent.values()).sort((a, b) => b.bestScore - a.bestScore || b.totalCorrect - a.totalCorrect);
  }, [attempts]);

  const hardestQuestions = useMemo(() => {
    return questions
      .filter((q) => (q.totalAttempts || 0) > 0)
      .map((q) => ({
        question: q,
        attempts: q.totalAttempts || 0,
        wrong: q.wrongAttempts || 0,
        errorRate: Math.round(((q.wrongAttempts || 0) / Math.max(1, q.totalAttempts || 1)) * 100),
      }))
      .sort((a, b) => b.errorRate - a.errorRate || b.wrong - a.wrong)
      .slice(0, 25);
  }, [questions]);

  const openReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'open').length,
    [reports],
  );

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 shadow-[0_2px_10px_rgba(20,40,80,0.03)]">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[17px] font-bold text-[#0F1E3A] leading-tight">
              Ishtirokchilar natijalari va xatolar tahlili
            </h2>
            <p className="text-[13px] text-[#5B6B82] mt-0.5">
              Barcha test natijalari, reyting, eng ko‘p xato qilingan savollar hamda QA xabarlari.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#D4E0F0] bg-[#F4F8FD] p-1">
            {(
              [
                { id: 'results', label: 'Barcha natijalar' },
                { id: 'ranking', label: 'Reyting' },
                { id: 'hardest', label: 'Eng qiyin savollar' },
                { id: 'qa', label: `QA xabarlar (${openReportsCount})` },
              ] as Array<{ id: SubTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                  subTab === t.id
                    ? 'bg-[#0F62FE] text-white shadow-xs'
                    : 'text-[#3B4C66] hover:text-[#0F1E3A]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => exportResultsCsv(filteredAttempts)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#1A2B4B] cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#15803D]" />
            Excel
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#1A2B4B] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#E6F0FF] text-[#0F62FE] flex items-center justify-center mb-2">
            <ClipboardList className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.totalTests}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Jami ishlangan testlar</p>
        </div>
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#E6F7EE] text-[#15803D] flex items-center justify-center mb-2">
            <Users className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.uniqueUsers}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Noyob ishtirokchilar</p>
        </div>
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center mb-2">
            <Gauge className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.avgScore}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">O‘rtacha ball (100 dan)</p>
        </div>
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="h-8 w-8 rounded-lg bg-[#FEF3C7] text-[#D97706] flex items-center justify-center mb-2">
            <Award className="h-4 w-4" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {stats.highResults}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Yuqori natijalar (70%+)</p>
        </div>
      </div>

      {/* Sub-tab content */}
      {subTab === 'results' && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 mb-4">
            <div className="relative">
              <Search className="h-4 w-4 text-[#8595AD] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ismi bo‘yicha qidirish..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25"
              />
            </div>
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] bg-white text-[#1A2B4B]"
            >
              <option value="all">Barcha imtihon va bo‘limlar</option>
              {uniqueSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as 'all' | 'high' | 'mid' | 'low')}
              className="px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] bg-white text-[#1A2B4B]"
            >
              <option value="all">Barcha natija darajalari</option>
              <option value="high">Yuqori (70%+)</option>
              <option value="mid">O‘rtacha (50–69%)</option>
              <option value="low">Past (50% dan kam)</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'score_desc' | 'score_asc')}
              className="px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] bg-white text-[#1A2B4B]"
            >
              <option value="newest">Eng so‘nggi natijalar</option>
              <option value="score_desc">Ball bo‘yicha (yuqoridan)</option>
              <option value="score_asc">Ball bo‘yicha (pastdan)</option>
            </select>
          </div>

          <div className="rounded-xl border border-[#E2EAF5] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#F6F9FD] border-b border-[#E2EAF5] text-[12px]">
              <span className="font-bold text-[#0F1E3A]">Topshirilgan testlar ro‘yxati</span>
              <span className="text-[#5B6B82] tabular-nums">
                Ko‘rsatilmoqda: {filteredAttempts.length} ta
              </span>
            </div>
            {filteredAttempts.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#6C7E98]">
                Hozircha topshirilgan testlar qayd etilmagan.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead className="sticky top-0 bg-white border-b border-[#E9EFF8] text-[11px] font-bold text-[#5B6B82]">
                    <tr>
                      <th className="py-3 px-4 w-12">#</th>
                      <th className="py-3 px-4">Ismi</th>
                      <th className="py-3 px-4">Imtihon / Bo‘lim</th>
                      <th className="py-3 px-4">To‘plagan bali</th>
                      <th className="py-3 px-4">Daraja</th>
                      <th className="py-3 px-4 text-right">Vaqti</th>
                      <th className="py-3 px-4 text-right w-16">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                    {filteredAttempts.map((a, idx) => {
                      const badge = getLevelBadge(a.scorePercent);
                      return (
                        <tr key={a.id} className="hover:bg-[#F9FBFE]">
                          <td className="py-3 px-4 tabular-nums text-[#6C7E98]">{idx + 1}</td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#0F1E3A]">{a.studentName}</div>
                            <div className="text-[11.5px] text-[#6C7E98]">
                              {a.isGuest ? 'Mehmon' : 'Ro‘yxatdan o‘tgan'} · {a.grade}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#1E293B]">{a.section}</div>
                            <div className="text-[11.5px] text-[#6C7E98] tabular-nums">
                              {a.correctCount} / {a.totalQuestions} to‘g‘ri
                            </div>
                          </td>
                          <td className="py-3 px-4 font-extrabold tabular-nums text-[#0F1E3A]">
                            {a.scorePercent} ball
                          </td>
                          <td className={`py-3 px-4 text-[12.5px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </td>
                          <td className="py-3 px-4 text-right text-[12px] text-[#5B6B82] tabular-nums">
                            <div>{new Date(a.createdAt).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                            <div className="text-[11px] text-[#8595AD]">{formatDuration(a.durationSeconds)}</div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteAttempt(a.id)}
                              title="Natijani o‘chirish"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#7C8EA8] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {subTab === 'ranking' && (
        <div className="rounded-xl border border-[#E2EAF5] overflow-hidden">
          {ranking.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#6C7E98]">Reyting uchun hali natijalar yo‘q.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F6F9FD] border-b border-[#E2EAF5] text-[11px] font-bold text-[#5B6B82]">
                <tr>
                  <th className="py-3 px-4 w-16">O‘rin</th>
                  <th className="py-3 px-4">Ishtirokchi</th>
                  <th className="py-3 px-4 text-right">Testlar soni</th>
                  <th className="py-3 px-4 text-right">O‘rtacha ball</th>
                  <th className="py-3 px-4 text-right">Eng yuqori ball</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                {ranking.map((r, i) => (
                  <tr key={r.name} className="hover:bg-[#F9FBFE]">
                    <td className="py-3 px-4 font-extrabold tabular-nums text-[#0F62FE]">{i + 1}</td>
                    <td className="py-3 px-4 font-bold text-[#0F1E3A]">{r.name}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#3B4C66]">{r.count} ta</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#3B4C66]">{r.avgScore}%</td>
                    <td className="py-3 px-4 text-right font-extrabold tabular-nums text-[#15803D]">
                      {r.bestScore}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subTab === 'hardest' && (
        <div className="rounded-xl border border-[#E2EAF5] overflow-hidden">
          {hardestQuestions.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#6C7E98]">
              Hozircha savollar bo‘yicha xato statistikasi yig‘ilmagan.
            </div>
          ) : (
            <div className="divide-y divide-[#EEF3FA]">
              {hardestQuestions.map((item, idx) => (
                <div
                  key={item.question.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9FBFE]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[#5B6B82]">
                      <span>#{idx + 1}</span>
                      <span className="px-2 py-0.5 rounded-md bg-[#EBF3FF] text-[#0F62FE]">
                        {item.question.subject}
                      </span>
                      <span>{item.question.topic}</span>
                    </div>
                    <p className="text-[13.5px] font-semibold text-[#0F1E3A] mt-1 line-clamp-2">
                      {item.question.prompt}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-[15px] font-extrabold text-[#DC2626] tabular-nums">
                        {item.errorRate}% xato
                      </div>
                      <div className="text-[11px] text-[#6C7E98] tabular-nums">
                        {item.wrong} / {item.attempts} urinish
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditQuestion(item.question)}
                      className="px-3 py-1.5 rounded-lg border border-[#D4E0F0] bg-white hover:bg-[#EFF5FF] text-[12px] font-semibold text-[#0F1E3A] cursor-pointer"
                    >
                      Tahrirlash
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'qa' && (
        <div className="rounded-xl border border-[#E2EAF5] overflow-hidden">
          {reports.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#6C7E98]">
              Savollar bo‘yicha xatolik xabarlari (QA) hozircha yo‘q.
            </div>
          ) : (
            <div className="divide-y divide-[#EEF3FA]">
              {reports.map((rep) => (
                <div key={rep.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                          rep.status === 'open'
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : rep.status === 'resolved'
                              ? 'bg-[#E6F7EE] text-[#15803D]'
                              : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        {rep.status === 'open' ? (
                          <AlertTriangle className="h-3 w-3" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {rep.status === 'open' ? 'Ochiq' : rep.status === 'resolved' ? 'Hal etildi' : 'Rad etildi'}
                      </span>
                      <span className="font-semibold text-[#0F1E3A]">{rep.reporterName}</span>
                      <span className="text-[#6C7E98]">· {rep.reason}</span>
                    </div>
                    <p className="text-[13px] font-semibold text-[#1E293B] mt-1">{rep.questionPrompt}</p>
                    {rep.note && <p className="text-[12px] text-[#5B6B82] mt-0.5">Izoh: {rep.note}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {rep.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => onUpdateReportStatus(rep.id, 'resolved')}
                        className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-[12px] font-semibold hover:bg-[#15803D] cursor-pointer"
                      >
                        Hal etildi
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteReport(rep.id)}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2EAF5] text-[#7C8EA8] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
