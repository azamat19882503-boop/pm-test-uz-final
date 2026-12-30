import { useState } from 'react';
import { Check, ClipboardList, Copy, Minus, Plus, Printer, RefreshCw, Trash2 } from 'lucide-react';
import type { HomeworkAssignment, Subject } from '../../types.ts';
import { SUBJECT_LABELS } from '../../lib/gamification.ts';

interface AdminLmsTabProps {
  assignments: HomeworkAssignment[];
  busy: boolean;
  onCreateAssignment: (payload: {
    title: string;
    groupName: string;
    subject: Subject | 'aralash';
    questionCount: number;
    dueDate: string;
    note: string;
    totalStudents: number;
  }) => Promise<boolean>;
  onUpdateCompleted: (id: string, nextCount: number) => Promise<void>;
  onDeleteAssignment: (id: string) => Promise<void>;
  onOpenPdf: () => void;
  onRefresh: () => void;
}

export function AdminLmsTab({
  assignments,
  busy,
  onCreateAssignment,
  onUpdateCompleted,
  onDeleteAssignment,
  onOpenPdf,
  onRefresh,
}: AdminLmsTabProps) {
  const [copiedHwId, setCopiedHwId] = useState<string | null>(null);
  const [hwTitle, setHwTitle] = useState('');
  const [hwGroup, setHwGroup] = useState('4-A tayyorlov guruhi');
  const [hwSubject, setHwSubject] = useState<Subject | 'aralash'>('matematika');
  const [hwCount, setHwCount] = useState(15);
  const [hwStudents, setHwStudents] = useState(12);
  const [hwDue, setHwDue] = useState(() => {
    const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [hwNote, setHwNote] = useState('');

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwTitle.trim() || busy) return;
    const ok = await onCreateAssignment({
      title: hwTitle.trim(),
      groupName: hwGroup.trim() || 'Umumiy guruh',
      subject: hwSubject,
      questionCount: Math.max(5, Math.min(60, Number(hwCount) || 15)),
      dueDate: hwDue,
      note: hwNote.trim(),
      totalStudents: Math.max(1, Math.min(100, Number(hwStudents) || 12)),
    });
    if (ok) {
      setHwTitle('');
      setHwNote('');
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleCreateAssignment}
          className="lg:col-span-5 rounded-2xl border border-[#DCE6F5] bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[#0F1E3A] flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#0F62FE]" />
              Yangi uyga vazifa berish
            </h3>
          </div>

          <label className="block space-y-1 text-xs font-medium text-slate-600">
            <span>Vazifa nomi</span>
            <input
              type="text"
              required
              value={hwTitle}
              onChange={(e) => setHwTitle(e.target.value)}
              placeholder="Masalan: Kombinatorika va harakat masalalari"
              className="w-full h-10 px-3 rounded-xl border border-[#DDE6F2] text-sm text-[#10203A]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-medium text-slate-600">
              <span>Guruh</span>
              <input
                type="text"
                value={hwGroup}
                onChange={(e) => setHwGroup(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#DDE6F2] text-sm text-[#10203A]"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-slate-600">
              <span>Fan</span>
              <select
                value={hwSubject}
                onChange={(e) => setHwSubject(e.target.value as Subject | 'aralash')}
                className="w-full h-10 px-2.5 rounded-xl border border-[#DDE6F2] text-sm text-[#10203A] bg-white"
              >
                <option value="aralash">Aralash</option>
                <option value="matematika">Matematika</option>
                <option value="mantiq">Mantiq</option>
                <option value="ingliz_tili">Ingliz tili</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1 text-xs font-medium text-slate-600">
              <span>Savol soni</span>
              <input
                type="number"
                min={5}
                max={60}
                value={hwCount}
                onChange={(e) => setHwCount(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl border border-[#DDE6F2] font-mono text-sm text-[#10203A]"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-slate-600">
              <span>O‘quvchilar</span>
              <input
                type="number"
                min={1}
                max={100}
                value={hwStudents}
                onChange={(e) => setHwStudents(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl border border-[#DDE6F2] font-mono text-sm text-[#10203A]"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-slate-600">
              <span>Muddat</span>
              <input
                type="date"
                value={hwDue}
                onChange={(e) => setHwDue(e.target.value)}
                className="w-full h-10 px-2 rounded-xl border border-[#DDE6F2] font-mono text-xs text-[#10203A]"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs font-medium text-slate-600">
            <span>Ustoz izohi (ixtiyoriy)</span>
            <textarea
              rows={2}
              value={hwNote}
              onChange={(e) => setHwNote(e.target.value)}
              placeholder="Masalan: Avval qoralamada ishlang, keyin javobni belgilang."
              className="w-full p-3 rounded-xl border border-[#DDE6F2] text-xs text-[#10203A]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-soft flex-1 h-10 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saqlanmoqda...' : 'Vazifa yaratish'}
            </button>
            <button
              type="button"
              onClick={onOpenPdf}
              className="h-10 px-4 rounded-xl border border-[#DDE6F2] bg-white hover:bg-[#F4F7FC] text-xs font-semibold text-[#10203A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#0D9488]" />
              PDF yaratish
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#5B6B82]">
              Faol uyga vazifalar ({assignments.length}) — barcha o‘quvchilar kabinetida ko‘rinadi
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-xs font-semibold text-[#1A2B4B] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Yangilash
            </button>
          </div>
          {assignments.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE6F5] bg-white p-10 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="font-display font-bold text-base text-[#10203A]">
                Hozircha faol vazifalar yo‘q
              </div>
              <p className="text-xs text-slate-500">
                Chap tarafdagi shakldan guruhingizga uyga vazifa qo‘shing va Telegram guruhga tayyor xabar nusxalang.
              </p>
            </div>
          ) : (
            assignments.map((hw) => {
              const pct = Math.round((hw.completedCount / Math.max(1, hw.totalStudents)) * 100);
              const subjText = hw.subject === 'aralash' ? 'Aralash' : SUBJECT_LABELS[hw.subject];
              const tgText = `Uyga vazifa (${hw.groupName}): ${hw.title}\nFan: ${subjText} · ${hw.questionCount} ta savol\nMuddat: ${hw.dueDate}${hw.note ? `\nIzoh: ${hw.note}` : ''}\nTopshirganlar: ${hw.completedCount}/${hw.totalStudents} o‘quvchi`;

              return (
                <div key={hw.id} className="rounded-2xl border border-[#DCE6F5] bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-[#2563EB]">
                        {hw.groupName} · {subjText} · {hw.questionCount} ta savol
                      </div>
                      <h3 className="font-display font-bold text-base text-[#10203A] mt-0.5">
                        {hw.title}
                      </h3>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        Muddat: {hw.dueDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(tgText);
                            setCopiedHwId(hw.id);
                            window.setTimeout(() => setCopiedHwId(null), 2000);
                          } catch {
                            // ignore clipboard error
                          }
                        }}
                        className="h-8 px-3 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedHwId === hw.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedHwId === hw.id ? 'Nusxalandi' : 'Telegram'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onDeleteAssignment(hw.id)}
                        className="h-8 w-8 rounded-lg border border-[#DDE6F2] text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer disabled:opacity-60"
                        aria-label="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {hw.note && <p className="text-xs text-slate-600">{hw.note}</p>}

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 font-medium">
                        Bajargan o‘quvchilar:{' '}
                        <strong className="font-mono text-[#10203A]">
                          {hw.completedCount} / {hw.totalStudents}
                        </strong>{' '}
                        ({pct}%)
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy || hw.completedCount <= 0}
                          onClick={() =>
                            void onUpdateCompleted(hw.id, Math.max(0, hw.completedCount - 1))
                          }
                          className="w-7 h-7 rounded-md border border-[#DDE6F2] bg-white hover:bg-slate-50 flex items-center justify-center cursor-pointer disabled:opacity-50"
                          aria-label="Kamaytirish"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={busy || hw.completedCount >= hw.totalStudents}
                          onClick={() =>
                            void onUpdateCompleted(
                              hw.id,
                              Math.min(hw.totalStudents, hw.completedCount + 1),
                            )
                          }
                          className="w-7 h-7 rounded-md border border-[#DDE6F2] bg-white hover:bg-slate-50 flex items-center justify-center cursor-pointer disabled:opacity-50"
                          aria-label="Oshirish"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#059669] transition-all duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
