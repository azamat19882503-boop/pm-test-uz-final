import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Crown,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type { Question, SkillDomain } from '../types.ts';
import {
  computeSkillTreeProgress,
  getTargetIrtLevelFromTheta,
  getThetaLabel,
  IRT_META,
  MASTERY_THRESHOLD,
  MIN_ATTEMPTS_FOR_MASTERY,
  SKILL_DOMAINS,
} from '../lib/skillTree.ts';
import { DYNAMIC_TEMPLATES } from '../lib/dynamicGenerator.ts';
import type { AttemptTimingRecord } from '../types.ts';
import { ContentProtectionGuard } from './ContentProtectionGuard.tsx';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../lib/accessControl.ts';
import { PremiumBadge } from './PremiumBadge.tsx';

interface SkillTreeViewProps {
  questions: Question[];
  timings: AttemptTimingRecord[];
  completedIds: string[];
  theta: number;
  isSubscriptionActive?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
  onStartNodePractice: (nodeId: string, mode: 'adaptive' | 'dynamic') => void;
  onStartDynamicCatalog: (templateId?: string) => void;
}

export function SkillTreeView({
  questions,
  timings,
  completedIds,
  theta,
  isSubscriptionActive = true,
  onOpenSubscription,
  onStartNodePractice,
  onStartDynamicCatalog,
}: SkillTreeViewProps) {
  const [selectedDomain, setSelectedDomain] = useState<SkillDomain>('matematika');
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const allNodes = useMemo(
    () => computeSkillTreeProgress(questions, timings, completedIds),
    [questions, timings, completedIds],
  );

  const activeDomainMeta = SKILL_DOMAINS.find((d) => d.id === selectedDomain) || SKILL_DOMAINS[0];
  const domainNodes = useMemo(
    () => allNodes.filter((n) => n.node.domain === selectedDomain),
    [allNodes, selectedDomain],
  );

  const totalMastered = allNodes.filter((n) => n.mastered).length;
  const totalUnlocked = allNodes.filter((n) => n.unlocked).length;
  const currentIrtLevel = getTargetIrtLevelFromTheta(theta);

  return (
    <ContentProtectionGuard>
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Top Header & Adaptive Level Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-sm font-bold text-gradient-brand">
            O‘quv dasturi · 80% o‘zlashtirish mezoni
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#0F2140] tracking-tight">
            Bilimlar xaritasi
          </h1>
          <p className="text-sm sm:text-base text-[#425470] leading-relaxed">
            Har bir fan mikro-mavzularga bo‘lingan. Keyingi bo‘limga o‘tish uchun joriy mavzuda kamida{' '}
            <strong className="text-[#0F2140] font-mono tabular-nums">{MIN_ATTEMPTS_FOR_MASTERY} ta</strong> savoldan{' '}
            <strong className="text-[#0F2140] font-mono tabular-nums">{MASTERY_THRESHOLD}%+</strong> natija qayd etiladi.
          </p>
        </div>

        <div className="card-soft rounded-2xl overflow-hidden shrink-0">
          <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#059669]" aria-hidden="true" />
          <div className="p-4 sm:px-6 flex flex-wrap items-center gap-6">
            <div>
              <div className="text-xs font-semibold text-[#425470]">
                Bilim darajangiz
              </div>
              <div className="font-mono text-xl font-bold text-[#1D4ED8] tabular-nums mt-0.5">
                {currentIrtLevel} daraja
              </div>
              <div className="text-xs text-[#425470]">{getThetaLabel(theta)}</div>
            </div>
            <div className="w-px h-10 bg-[#D6E4F7] hidden sm:block" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-[#425470]">
                O‘zlashtirilgan
              </div>
              <div className="font-mono text-xl font-bold text-[#059669] tabular-nums mt-0.5">
                {totalMastered} / {allNodes.length}
              </div>
              <div className="text-xs text-[#425470]">
                <span className="font-mono tabular-nums font-semibold">{totalUnlocked}</span> ta mavzu ochiq
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Domain Selector Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {SKILL_DOMAINS.map((domain) => {
          const nodes = allNodes.filter((n) => n.node.domain === domain.id);
          const masteredCount = nodes.filter((n) => n.mastered).length;
          const qCount = nodes.reduce((s, n) => s + n.questionCount, 0);
          const active = selectedDomain === domain.id;

          return (
            <button
              key={domain.id}
              type="button"
              onClick={() => setSelectedDomain(domain.id)}
              style={{
                borderColor: active ? domain.accent : undefined,
                boxShadow: active ? `0 12px 24px -14px ${domain.accent}80` : undefined,
              }}
              className={`card-soft card-vibrant-hover text-left rounded-2xl overflow-hidden cursor-pointer ${
                active ? 'border-2 bg-white' : 'bg-white/95'
              }`}
            >
              <div className="h-1.5 w-full" style={{ backgroundColor: domain.accent }} aria-hidden="true" />
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-base text-[#0F2140]">
                    {domain.title}
                  </span>
                  <span
                    className="font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded-lg"
                    style={{ color: domain.text, backgroundColor: `${domain.accent}18` }}
                  >
                    {masteredCount}/{nodes.length}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full rounded-full bg-[#E8F0FC] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${nodes.length ? Math.round((masteredCount / nodes.length) * 100) : 0}%`,
                      backgroundColor: domain.accent,
                    }}
                  />
                </div>
                <div className="mt-2 text-xs text-[#425470] font-medium tabular-nums">
                  {qCount} ta savol · {nodes.length} mikro-mavzu
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Skill Branch Path */}
      <section className="card-soft rounded-3xl overflow-hidden">
        <div className="h-1.5 w-full" style={{ backgroundColor: activeDomainMeta.accent }} aria-hidden="true" />
        <div className="p-5 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#D6E4F7]">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F2140]">
              {activeDomainMeta.title} yo‘nalishi
            </h2>
            <p className="text-sm text-[#425470] mt-0.5">{activeDomainMeta.subtitle}</p>
          </div>
          <div className="text-xs text-slate-500 font-medium">
            Ketma-ket qulflash · <span className="font-mono tabular-nums">≥{MASTERY_THRESHOLD}%</span> talab
          </div>
        </div>

        <div className="relative space-y-4">
          {domainNodes.map((item, idx) => {
            const { node } = item;
            const irt = IRT_META[node.targetIrt];
            const isFreeFirstTopic = node.order === 1;
            const isSubLocked = !isSubscriptionActive && !isFreeFirstTopic;
            const isLocked = isSubLocked || (!isFreeFirstTopic && !item.unlocked);

            return (
              <div key={node.id} className="relative">
                {/* Connecting vertical line */}
                {idx < domainNodes.length - 1 && (
                  <div
                    className="absolute left-6 top-16 bottom-[-20px] w-0.5 bg-[#DDE6F2] hidden sm:block"
                    aria-hidden="true"
                  />
                )}

                <div
                  className={`rounded-2xl border p-4 sm:p-5 transition-colors flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6 ${
                    isLocked
                      ? 'bg-slate-50/80 border-slate-200'
                      : item.mastered
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : item.status === 'weak'
                          ? 'bg-red-50/35 border-red-200'
                          : 'bg-white border-[#DDE6F2]'
                  }`}
                >
                  {/* Step Node Marker */}
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div
                      style={
                        !isLocked && !item.mastered && item.status !== 'weak'
                          ? { backgroundColor: activeDomainMeta.accent, borderColor: activeDomainMeta.accent, color: '#FFFFFF' }
                          : undefined
                      }
                      className={`w-12 h-12 rounded-2xl shrink-0 flex items-center justify-center font-mono font-bold text-sm border shadow-sm ${
                        isLocked
                          ? 'bg-slate-100 border-slate-300 text-slate-500 shadow-none'
                          : item.mastered
                            ? 'bg-gradient-to-br from-[#10B981] to-[#059669] border-emerald-500 text-white'
                            : item.status === 'weak'
                              ? 'bg-gradient-to-br from-[#F43F5E] to-[#DC2626] border-red-500 text-white'
                              : ''
                      }`}
                    >
                      {isLocked ? (
                        <Lock className="w-5 h-5" />
                      ) : item.mastered ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : item.status === 'weak' ? (
                        <ShieldAlert className="w-5 h-5" />
                      ) : (
                        <span>0{node.order}</span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="text-[11px] font-medium text-slate-500 truncate">
                          {node.pathLabel}
                        </div>
                        {isFreeFirstTopic && (
                          <span className="text-[11px] font-bold text-[#059669] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-md whitespace-nowrap">
                            Bepul mavzu
                          </span>
                        )}
                        {isSubLocked && <PremiumBadge tone="gold" />}
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#10203A] leading-snug">
                        {node.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600">{node.description}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-600 tabular-nums">
                        <span className="font-semibold text-[#10203A]">{irt.label}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span>{item.questionCount} ta bazaviy savol</span>
                        {item.avgSeconds > 0 && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span>O‘rtacha {item.avgSeconds} s/savol</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Mastery Gauge & Actions */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 lg:w-64 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                    <div className="w-full space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span
                          className={
                            isLocked
                              ? 'text-slate-500'
                              : item.mastered
                                ? 'text-emerald-800'
                                : item.status === 'weak'
                                  ? 'text-red-800'
                                  : item.status === 'developing'
                                    ? 'text-amber-800'
                                    : 'text-[#1D4ED8]'
                          }
                        >
                          {item.statusLabel}
                        </span>
                        <span className="font-mono tabular-nums text-[#10203A]">
                          {item.attempts > 0 ? `${item.masteryPercent}%` : '—'}
                          <span className="text-slate-400 font-normal"> ({item.correct}/{item.attempts})</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden relative">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${item.attempts > 0 ? item.masteryPercent : 0}%`,
                            backgroundColor: item.mastered
                              ? '#059669'
                              : item.status === 'weak'
                                ? '#DC2626'
                                : item.status === 'developing'
                                  ? '#D97706'
                                  : '#2563EB',
                          }}
                        />
                        {/* 80% threshold tick */}
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[#10203A]/50"
                          style={{ left: `${MASTERY_THRESHOLD}%` }}
                          title="80% o‘zlashtirish chegarasi"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                      {isSubLocked ? (
                        <button
                          type="button"
                          onClick={() => onOpenSubscription?.(PREMIUM_FEATURES.skilltree)}
                          className="btn-gold-soft flex-1 sm:flex-initial h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Crown className="w-3.5 h-3.5" />
                          <span>Obunani ochish</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => onStartNodePractice(node.id, 'adaptive')}
                          className={`flex-1 sm:flex-initial h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            isLocked
                              ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                              : 'btn-primary-soft cursor-pointer'
                          }`}
                        >
                          {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          <span>{isLocked ? 'Yopiq' : item.mastered ? 'Qayta mashq' : 'Mashq qilish'}</span>
                        </button>
                      )}

                      {!isLocked && node.templateIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onStartNodePractice(node.id, 'dynamic')}
                          className="h-10 px-3 rounded-xl text-xs font-semibold border border-[#DDE6F2] bg-white text-[#10203A] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                          title="Sonlari o‘zgaruvchi cheksiz mashq"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[#0D9488]" />
                          <span className="hidden sm:inline">Cheksiz mashq</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        </div>
      </section>

      {/* Default-Closed Accordion: Endless Practice Templates */}
      <section className="card-soft rounded-3xl overflow-hidden">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#0D9488] via-[#2563EB] to-[#EA580C]"
        />
        <button
          type="button"
          aria-expanded={templatesOpen}
          onClick={() => setTemplatesOpen((prev) => !prev)}
          className="w-full px-5 sm:px-7 py-5 flex items-center justify-between gap-4 text-left hover:bg-[#F5F9FF]/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0D9488] to-[#059669] text-white flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0F2140] leading-snug">
                  Cheksiz mashqlar to‘plami (Sonlari har safar o‘zgaradigan misollar)
                </h2>
                {!isSubscriptionActive && <PremiumBadge tone="gold" />}
              </div>
              <p className="text-xs sm:text-sm text-[#425470] mt-0.5">
                {DYNAMIC_TEMPLATES.length} xil mashq · Javobni yodlab olmaslik uchun · Internetsiz ishlaydi
              </p>
            </div>
          </div>
          <span
            className={`w-9 h-9 rounded-xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center shrink-0 transition-transform duration-200 ${
              templatesOpen ? 'rotate-180 bg-[#0D9488] text-white' : ''
            }`}
          >
            <ChevronDown className="w-5 h-5" />
          </span>
        </button>

        {templatesOpen && (
          <div className="px-5 sm:px-7 pb-7 pt-4 border-t border-[#E6EEF7] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[#425470]">
                Har safar yangi sonlar va shartlar tuziladi. O‘zingizga kerakli mashq turini tanlang.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!isSubscriptionActive) {
                    onOpenSubscription?.(PREMIUM_FEATURES.skilltree);
                    return;
                  }
                  onStartDynamicCatalog();
                }}
                className={`${
                  isSubscriptionActive ? 'btn-primary-soft' : 'btn-gold-soft'
                } h-10 px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0`}
              >
                {isSubscriptionActive ? <TrendingUp className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>Aralash cheksiz mashq</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {DYNAMIC_TEMPLATES.map((tpl, idx) => {
                const irt = tpl.difficulty === 'oson' ? IRT_META.A : tpl.difficulty === 'orta' ? IRT_META.B : IRT_META.C;
                const barPalette = [
                  'from-[#2563EB] to-[#38BDF8]',
                  'from-[#0D9488] to-[#34D399]',
                  'from-[#EA580C] to-[#FBBF24]',
                ];
                return (
                  <div
                    key={tpl.id}
                    className="rounded-2xl border border-[#DCE7F7] bg-[#F8FBFF] overflow-hidden flex flex-col justify-between"
                  >
                    <div className={`h-1 w-full bg-gradient-to-r ${barPalette[idx % barPalette.length]}`} aria-hidden="true" />
                    <div className="p-4 flex flex-col justify-between flex-1 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#617492]">
                          <span className="text-[#1D4ED8]">{irt.label}</span>
                          {isSubscriptionActive ? (
                            <span className="text-[#059669]">Internetsiz ishlaydi</span>
                          ) : (
                            <PremiumBadge tone="blue" />
                          )}
                        </div>
                        <h3 className="font-display font-bold text-base text-[#0F2140]">
                          {tpl.title}
                        </h3>
                        <p className="text-xs text-[#425470] leading-relaxed">{tpl.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isSubscriptionActive) {
                            onOpenSubscription?.(PREMIUM_FEATURES.skilltree);
                            return;
                          }
                          onStartDynamicCatalog(tpl.id);
                        }}
                        className="btn-secondary-soft w-full h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {isSubscriptionActive ? <RefreshCw className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-[#D97706]" />}
                        <span>{isSubscriptionActive ? 'Yangi variant tuzish' : 'Obuna bilan ochish'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
    </ContentProtectionGuard>
  );
}
