import { ArrowLeft, ArrowRight, Award, CheckCircle2, Flame, Play } from 'lucide-react';
import {
  computeCurriculumSummary,
  getQuestionMonth,
  isMockWeek,
  MONTH_DEFINITIONS,
  STAGE_DEFINITIONS,
  type PresetFilter,
  type StageNumber,
} from '../../lib/curriculum.ts';
import type { AppView, SessionMode } from '../../types.ts';
import type { CertificateData } from '../CertificateModal.tsx';
import { progressWidthClass } from '../homeData.ts';
import { STAGE_ICONS, STAGE_STYLES, type RoadmapProgress } from './dashboardTypes.ts';

interface CurriculumRoadmapSectionProps {
  selectedStage: StageNumber | null;
  onSelectStage: (stage: StageNumber | null) => void;
  summary: ReturnType<typeof computeCurriculumSummary>;
  roadmapProgress: RoadmapProgress;
  studentName: string;
  onStartSection: (preset: PresetFilter) => void;
  onLaunchMode?: (mode: SessionMode) => void;
  onOpenWorkspace?: (target: 'weekly' | 'full_exam' | 'handbook' | 'map' | 'exams') => void;
  onNavigate: (view: AppView) => void;
  onOpenCertificate: (data: CertificateData) => void;
}

export function CurriculumRoadmapSection({
  selectedStage,
  onSelectStage,
  summary,
  roadmapProgress,
  studentName,
  onStartSection,
  onLaunchMode,
  onOpenWorkspace,
  onNavigate,
  onOpenCertificate,
}: CurriculumRoadmapSectionProps) {
  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#2563EB] mb-1">
            O‘quv rejasi
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#10203A] tracking-tight">
            9 oylik dastur — {roadmapProgress.totalCompletedWeeks} / 36 hafta
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onStartSection({ section: 'mock', questionCount: 15 })}
            className="px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            Oylik test: {summary.mockCount} ta
          </button>
          <button
            type="button"
            onClick={() => onStartSection({ section: 'final_mock', questionCount: 15 })}
            className="px-3.5 py-2 text-xs font-semibold text-[#B45309] bg-[#FEF3C7] hover:bg-[#FDE68A] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            Yakuniy imtihon
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenWorkspace
                ? onOpenWorkspace('exams')
                : onLaunchMode
                  ? onLaunchMode('omr')
                  : onNavigate('session')
            }
            className="px-3.5 py-2 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] hover:bg-[#E0E7FF] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            Sertifikatli test
          </button>
        </div>
      </div>

      {selectedStage === null ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {STAGE_DEFINITIONS.map((stDef) => {
            const stProg = roadmapProgress.byStage[stDef.stage];
            const sectionKey = `stage_${stDef.stage}` as const;
            const stageMonths = MONTH_DEFINITIONS.filter((m) => m.stage === stDef.stage);
            const stStyle = STAGE_STYLES[stDef.stage];
            const StageIcon = STAGE_ICONS[stDef.stage];
            return (
              <div
                key={stDef.stage}
                className="card-soft card-vibrant-hover rounded-3xl overflow-hidden flex flex-col justify-between"
              >
                <div className={`h-1.5 w-full ${stStyle.topBar}`} aria-hidden="true" />
                <div className="p-5 sm:p-6 flex flex-col justify-between flex-1 gap-4">
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl ${stStyle.iconSolid} flex items-center justify-center shrink-0`}
                      >
                        <StageIcon className="w-5 h-5" />
                      </div>
                      <h3 className="font-display text-base sm:text-lg font-bold text-[#0F2140] leading-snug">
                        {stDef.title}
                      </h3>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-medium text-[#425470] tabular-nums">
                        <span>
                          {stProg.completedWeeks} / {stProg.totalWeeks} hafta
                        </span>
                        <span className={`font-mono font-bold ${stStyle.countText}`}>
                          {stProg.pct}%
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-[#E6EEF7] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${stStyle.barBg} transition-all duration-300 ${progressWidthClass(
                            stProg.pct,
                          )}`}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {stageMonths.map((mo) => {
                        const moStats = summary.byMonth[mo.month];
                        return (
                          <button
                            key={mo.month}
                            type="button"
                            onClick={() =>
                              onStartSection({
                                section: sectionKey,
                                month: mo.month,
                                questionCount: 5,
                              })
                            }
                            className={`px-2.5 py-2 rounded-xl bg-[#F5F9FF] border border-[#E2ECF8] text-left transition-colors cursor-pointer min-w-0 ${stStyle.monthHover}`}
                          >
                            <p className="text-xs font-bold text-[#0F2140]">{mo.title}</p>
                            <p className="font-mono tabular-nums text-[11px] text-[#425470] mt-0.5">
                              {moStats.total} savol
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-3.5 border-t border-[#E6EEF7] flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectStage(stDef.stage)}
                      className={`inline-flex items-center gap-1.5 text-sm font-bold transition-colors cursor-pointer ${stStyle.actionText}`}
                    >
                      <span>Haftalar jadvali</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    {stProg.pct >= 100 ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCertificate({
                            studentName,
                            achievementTitle: `9 oylik tayyorlov — ${stDef.title}`,
                            scoreLabel: `${stProg.completedWeeks}/${stProg.totalWeeks} hafta bajarildi`,
                            percent: 100,
                          })
                        }
                        className="btn-gold-soft h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>Sertifikat</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onStartSection({
                            section: sectionKey,
                            week: stageMonths[stageMonths.length - 1].mockWeek,
                            questionCount: 15,
                          })
                        }
                        className="text-xs font-semibold text-[#425470] hover:text-[#0F2140] transition-colors cursor-pointer"
                      >
                        {stageMonths[stageMonths.length - 1].mockWeek}-hafta sinovi →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <StageWeekMap
          selectedStage={selectedStage}
          roadmapProgress={roadmapProgress}
          onBack={() => onSelectStage(null)}
          onStartSection={onStartSection}
        />
      )}
    </section>
  );
}

interface StageWeekMapProps {
  selectedStage: StageNumber;
  roadmapProgress: RoadmapProgress;
  onBack: () => void;
  onStartSection: (preset: PresetFilter) => void;
}

function StageWeekMap({
  selectedStage,
  roadmapProgress,
  onBack,
  onStartSection,
}: StageWeekMapProps) {
  const stDef = STAGE_DEFINITIONS.find((s) => s.stage === selectedStage)!;
  const stProg = roadmapProgress.byStage[selectedStage];
  const stStyle = STAGE_STYLES[selectedStage];
  const StageIcon = STAGE_ICONS[selectedStage];
  const sectionKey = `stage_${selectedStage}` as const;
  const weeks = Array.from(
    { length: stDef.weekEnd - stDef.weekStart + 1 },
    (_, i) => stDef.weekStart + i,
  );
  const activeWeekNum = stProg.nextWeek ?? stDef.weekStart;

  return (
    <div className="card-soft rounded-3xl p-5 sm:p-7 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E6EEF7]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Bosqichlar</span>
        </button>

        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-xl ${stStyle.tint} ${stStyle.countText} flex items-center justify-center shrink-0`}
          >
            <StageIcon className="w-4.5 h-4.5" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#10203A] leading-tight">
            {stDef.title}
          </h3>
        </div>

        <span className="px-3.5 py-1.5 rounded-xl bg-[#FEF3C7] text-[#92400E] text-xs font-mono font-semibold tabular-nums">
          {stProg.remainingWeeks > 0 ? `${stProg.remainingWeeks} hafta qoldi` : 'Bajarilgan'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {weeks.map((weekNum) => {
          const info = roadmapProgress.byWeek[weekNum];
          const isCurrent = !info.isDone && weekNum === activeWeekNum;
          const cardCls = info.isDone
            ? 'bg-[#ECFDF5] border-[#059669]/60 hover:border-[#059669]'
            : isCurrent
              ? `bg-[#EFF6FF] ${stStyle.borderActive} border-2 shadow-[0_8px_20px_-10px_rgba(37,99,235,0.3)]`
              : 'bg-[#F8FAFD] border-[#DDE6F2] hover:border-[#2563EB]/60 hover:bg-white';

          return (
            <button
              key={weekNum}
              type="button"
              onClick={() =>
                onStartSection({
                  section: sectionKey,
                  month: info.month,
                  week: weekNum,
                  questionCount: info.isMock ? 15 : 5,
                })
              }
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${cardCls}`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {info.isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                  ) : isCurrent ? (
                    <Flame className="w-4 h-4 text-[#2563EB] shrink-0" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span className="font-display text-sm font-bold text-[#10203A]">
                    {weekNum}-hafta
                  </span>
                  {info.isFinalMock ? (
                    <span className="text-[11px] font-mono font-semibold text-[#B45309]">
                      Yakuniy
                    </span>
                  ) : info.isMock ? (
                    <span className="text-[11px] font-mono font-semibold text-[#2563EB]">
                      Oylik test
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-600 pl-6">
                  {info.month}-oy ·{' '}
                  {info.isDone ? 'Bajarilgan' : isCurrent ? 'Joriy hafta' : 'Tayyor'}
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 shrink-0">
                {info.completed}/{info.total}
              </span>
            </button>
          );
        })}
      </div>

      <div className="pt-4 border-t border-[#E6EEF7] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 space-y-2">
          <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-[#10203A] tabular-nums">
            <span>
              {selectedStage < 3 ? 'Keyingi bosqichgacha:' : 'Yakuniy maqsadgacha:'}
            </span>
            <span className="font-mono">
              {stProg.completedWeeks} / {stProg.totalWeeks} hafta ({stProg.pct}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#E6EEF7] overflow-hidden">
            <div
              className={`h-full rounded-full bg-[#059669] transition-all duration-300 ${progressWidthClass(
                stProg.pct,
              )}`}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            onStartSection({
              section: sectionKey,
              month: getQuestionMonth(activeWeekNum),
              week: activeWeekNum,
              questionCount: isMockWeek(activeWeekNum) ? 15 : 5,
            })
          }
          className="btn-primary-soft inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-2xl whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{activeWeekNum}-haftani boshlash</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
