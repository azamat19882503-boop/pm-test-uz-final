import { Loader2, X } from 'lucide-react';
import type { Difficulty, GradeLevel, QuestionStatus, Subject } from '../../types.ts';

export interface QuestionFormState {
  id: string;
  subject: Subject;
  difficulty: Difficulty;
  week: number;
  grade: GradeLevel;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  isFreeTier: boolean;
  status: QuestionStatus;
}

export const EMPTY_QUESTION_FORM: QuestionFormState = {
  id: '',
  subject: 'matematika',
  difficulty: 'orta',
  week: 1,
  grade: '4-sinf',
  topic: '',
  prompt: '',
  options: ['', '', '', ''],
  correctIndex: 0,
  explanation: '',
  isFreeTier: true,
  status: 'published',
};

interface AdminQuestionModalProps {
  open: boolean;
  editingId: string | null;
  form: QuestionFormState;
  formError: string;
  submitting: boolean;
  onChange: (next: QuestionFormState) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function AdminQuestionModal({
  open,
  editingId,
  form,
  formError,
  submitting,
  onChange,
  onSubmit,
  onClose,
}: AdminQuestionModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#10203A]/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white border border-[#DDE6F2] rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#10203A]">
            {editingId ? 'Savolni tahrirlash' : 'Yangi savol qo‘shish'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="p-2 text-slate-500 hover:bg-[#EFF4FB] rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {formError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
            {formError}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Fan</label>
              <select
                value={form.subject}
                onChange={(e) => onChange({ ...form, subject: e.target.value as Subject })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                <option value="matematika">Matematika</option>
                <option value="mantiq">Mantiq</option>
                <option value="ingliz_tili">Ingliz tili</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Qiyinlik</label>
              <select
                value={form.difficulty}
                onChange={(e) => onChange({ ...form, difficulty: e.target.value as Difficulty })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                <option value="oson">Oson</option>
                <option value="orta">O‘rta</option>
                <option value="qiyin">Qiyin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Hafta (1–36)</label>
              <input
                type="number"
                min={1}
                max={36}
                value={form.week}
                onChange={(e) => onChange({ ...form, week: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mavzu nomi</label>
              <input
                type="text"
                value={form.topic}
                onChange={(e) => onChange({ ...form, topic: e.target.value })}
                placeholder="Masalan: Perimetr va yuza"
                className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Sinf</label>
              <select
                value={form.grade}
                onChange={(e) => onChange({ ...form, grade: e.target.value as GradeLevel })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                <option value="3-4-sinf">3–4-sinf</option>
                <option value="3-sinf">3-sinf</option>
                <option value="4-sinf">4-sinf</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Savol matni</label>
            <textarea
              rows={3}
              value={form.prompt}
              onChange={(e) => onChange({ ...form, prompt: e.target.value })}
              placeholder="Cambridge Assessment uslubidagi savol shartini yozing..."
              className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600">
              Javob variantlari (to‘g‘risini belgilang)
            </label>
            {form.options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correctIndex"
                  checked={form.correctIndex === idx}
                  onChange={() => onChange({ ...form, correctIndex: idx })}
                  className="w-4 h-4 accent-[#1D4ED8] cursor-pointer"
                  aria-label={`Variant ${idx + 1} to‘g‘ri`}
                />
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const next: [string, string, string, string] = [...form.options];
                    next[idx] = e.target.value;
                    onChange({ ...form, options: next });
                  }}
                  placeholder={`${idx + 1}-variant`}
                  className="flex-1 px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Qisqa yechim tushuntirishi
            </label>
            <textarea
              rows={2}
              value={form.explanation}
              onChange={(e) => onChange({ ...form, explanation: e.target.value })}
              placeholder="Qisqa yechim va metodik izoh..."
              className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isFreeTier}
                onChange={(e) => onChange({ ...form, isFreeTier: e.target.checked })}
                className="w-4 h-4 accent-[#1D4ED8]"
              />
              <span>Bepul (Start) tarifda ochiq</span>
            </label>
            <select
              value={form.status}
              onChange={(e) => onChange({ ...form, status: e.target.value as QuestionStatus })}
              className="px-3 py-1.5 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg"
            >
              <option value="published">Nashr etilgan</option>
              <option value="draft">Qoralama</option>
            </select>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingId ? 'Saqlash' : 'Qo‘shish'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
