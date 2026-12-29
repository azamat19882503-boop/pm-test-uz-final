import { RANKS } from '../../lib/gamification.ts';

interface RankLadderCardProps {
  currentXp: number;
  rankTitle: string;
}

const RANK_COLORS = [
  'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]',
  'bg-[#F0FDFA] border-[#99F6E4] text-[#115E59]',
  'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]',
  'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]',
];

export function RankLadderCard({ currentXp, rankTitle }: RankLadderCardProps) {
  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
      <div className="card-soft rounded-2xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="font-display font-bold text-[#0F2140]">Darajalar zinapoyasi</span>
          <span className="font-mono tabular-nums font-bold text-[#1D4ED8]">
            {currentXp} ball · {rankTitle}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          {RANKS.map((r, idx) => {
            const achieved = currentXp >= r.minXp;
            return (
              <div
                key={r.title}
                className={`p-3 rounded-xl border transition-colors ${
                  achieved
                    ? RANK_COLORS[idx % RANK_COLORS.length]
                    : 'bg-white/80 border-[#E2ECF8] text-[#425470]'
                }`}
              >
                <p
                  className={`font-mono tabular-nums text-[11px] font-bold ${
                    achieved ? '' : 'text-slate-500'
                  }`}
                >
                  {r.maxXp ? `${r.minXp}–${r.maxXp}` : `${r.minXp}+`} ball
                </p>
                <p className="text-xs font-bold mt-1 leading-snug">{r.title}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
