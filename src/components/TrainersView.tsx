import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Calculator,
  CheckCircle2,
  Eye,
  Flame,
  Layers,
  Play,
  RotateCcw,
  Scissors,
  Timer,
  Trophy,
  XCircle,
} from 'lucide-react';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../lib/accessControl.ts';
import { PremiumBadge } from './PremiumBadge.tsx';

type TrainerTab = 'speed_math' | 'cubes_3d' | 'paper_fold';
type SpeedLevel = 'oson' | 'orta' | 'olimpiada';

interface MathProblem {
  text: string;
  answer: number;
}

const SPEED_BEST_KEY = 'pm_ustoz_speed_math_best_v1';
const SPEED_DURATION_SEC = 180;

function loadSpeedBest(): Record<SpeedLevel, number> {
  try {
    const raw = window.localStorage.getItem(SPEED_BEST_KEY);
    if (!raw) return { oson: 0, orta: 0, olimpiada: 0 };
    const parsed = JSON.parse(raw);
    return {
      oson: Number(parsed.oson) || 0,
      orta: Number(parsed.orta) || 0,
      olimpiada: Number(parsed.olimpiada) || 0,
    };
  } catch {
    return { oson: 0, orta: 0, olimpiada: 0 };
  }
}

function generateSpeedProblem(level: SpeedLevel): MathProblem {
  const ops = level === 'oson' ? ['+', '-', '×'] : ['+', '-', '×', '÷'];
  const op = ops[Math.floor(Math.random() * ops.length)];

  if (op === '+') {
    const max = level === 'oson' ? 40 : level === 'orta' ? 120 : 450;
    const a = 5 + Math.floor(Math.random() * max);
    const b = 5 + Math.floor(Math.random() * max);
    return { text: `${a} + ${b}`, answer: a + b };
  }
  if (op === '-') {
    const max = level === 'oson' ? 45 : level === 'orta' ? 140 : 480;
    const a = 15 + Math.floor(Math.random() * max);
    const b = 5 + Math.floor(Math.random() * Math.max(5, a - 6));
    return { text: `${a} − ${b}`, answer: a - b };
  }
  if (op === '×') {
    const aMax = level === 'oson' ? 9 : level === 'orta' ? 15 : 24;
    const bMax = level === 'oson' ? 9 : level === 'orta' ? 12 : 15;
    const a = 2 + Math.floor(Math.random() * aMax);
    const b = 2 + Math.floor(Math.random() * bMax);
    return { text: `${a} × ${b}`, answer: a * b };
  }
  // Exact division
  const bMax = level === 'orta' ? 12 : 18;
  const qMax = level === 'orta' ? 15 : 24;
  const b = 2 + Math.floor(Math.random() * bMax);
  const q = 2 + Math.floor(Math.random() * qMax);
  return { text: `${b * q} ÷ ${b}`, answer: q };
}

// --- 3D Isometric Cube Presets ---
type Voxel = [number, number, number]; // [x, y (height), z]

const CUBE_PRESETS: { id: string; title: string; desc: string; voxels: Voxel[] }[] = [
  {
    id: 'l_shape',
    title: 'L-shakl',
    desc: 'Burchakli asosiy konstruksiya',
    voxels: [
      [0, 0, 0], [1, 0, 0], [2, 0, 0],
      [0, 0, 1], [0, 0, 2],
      [0, 1, 0], [0, 2, 0], [1, 1, 0],
    ],
  },
  {
    id: 'stairs',
    title: 'Zinapoya',
    desc: '3 qavatli klassik olimpiada zinasi',
    voxels: [
      // row z=0,1
      [0, 0, 0], [1, 0, 0], [2, 0, 0],
      [0, 0, 1], [1, 0, 1], [2, 0, 1],
      [0, 1, 0], [1, 1, 0],
      [0, 1, 1], [1, 1, 1],
      [0, 2, 0], [0, 2, 1],
    ],
  },
  {
    id: 'arch',
    title: 'Arkali ko‘prik',
    desc: 'Ichida bo‘sh joyi bor ko‘prik',
    voxels: [
      [0, 0, 0], [0, 0, 1], [2, 0, 0], [2, 0, 1],
      [0, 1, 0], [0, 1, 1], [2, 1, 0], [2, 1, 1],
      [0, 2, 0], [1, 2, 0], [2, 2, 0],
      [0, 2, 1], [1, 2, 1], [2, 2, 1],
    ],
  },
  {
    id: 'tower',
    title: 'Minora',
    desc: 'Markazda baland qasr minorasi',
    voxels: [
      [0, 0, 0], [1, 0, 0], [2, 0, 0],
      [0, 0, 1], [1, 0, 1], [2, 0, 1],
      [0, 0, 2], [1, 0, 2], [2, 0, 2],
      [1, 1, 1], [1, 2, 1], [1, 3, 1],
      [0, 1, 1], [2, 1, 1],
    ],
  },
  {
    id: 'hollow_cube',
    title: 'Bo‘sh kub (3×3)',
    desc: 'Sirtidagi kubchalar, o‘rtasi bo‘sh',
    voxels: (() => {
      const list: Voxel[] = [];
      for (let x = 0; x < 3; x++) {
        for (let y = 0; y < 3; y++) {
          for (let z = 0; z < 3; z++) {
            const isCenter = x === 1 && z === 1 && y === 1;
            const isSideOpening = (x === 1 && y === 1 && (z === 0 || z === 2)) || (z === 1 && y === 1 && (x === 0 || x === 2));
            if (!isCenter && !isSideOpening) list.push([x, y, z]);
          }
        }
      }
      return list;
    })(),
  },
];

// --- Paper Folding Helper ---
type FoldMode = 'hv' | 'diag';

function getUnfoldedHoles(mode: FoldMode, px: number, py: number): { x: number; y: number }[] {
  // px, py in [0, 1] on the unfolded 1x1 square
  const pts: { x: number; y: number }[] = [{ x: px, y: py }];
  const addUnique = (nx: number, ny: number) => {
    if (!pts.some((p) => Math.abs(p.x - nx) < 0.03 && Math.abs(p.y - ny) < 0.03)) {
      pts.push({ x: nx, y: ny });
    }
  };

  if (mode === 'hv') {
    // Folded horizontally (y -> 1-y) and vertically (x -> 1-x)
    const snapshot = [...pts];
    for (const p of snapshot) addUnique(1 - p.x, p.y);
    const snapshot2 = [...pts];
    for (const p of snapshot2) addUnique(p.x, 1 - p.y);
  } else {
    // Folded along both diagonals (y = x and y = 1 - x)
    const snapshot = [...pts];
    for (const p of snapshot) addUnique(p.y, p.x);
    const snapshot2 = [...pts];
    for (const p of snapshot2) addUnique(1 - p.y, 1 - p.x);
  }
  return pts;
}

interface TrainersViewProps {
  isPremium?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

export function TrainersView({ isPremium = true, onOpenSubscription }: TrainersViewProps) {
  const [tab, setTab] = useState<TrainerTab>('speed_math');

  // --- Speed Math State ---
  const [level, setLevel] = useState<SpeedLevel>('oson');
  const [speedPhase, setSpeedPhase] = useState<'idle' | 'playing' | 'done'>('idle');
  const [timeLeft, setTimeLeft] = useState(SPEED_DURATION_SEC);
  const [problem, setProblem] = useState<MathProblem>(() => generateSpeedProblem('oson'));
  const [inputVal, setInputVal] = useState('');
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<'ok' | 'err' | null>(null);
  const [bestScores, setBestScores] = useState<Record<SpeedLevel, number>>(() => loadSpeedBest());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (speedPhase !== 'playing') return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setSpeedPhase('done');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [speedPhase]);

  useEffect(() => {
    if (speedPhase !== 'done') return;
    setBestScores((prev) => {
      if (score <= prev[level]) return prev;
      const updated = { ...prev, [level]: score };
      window.localStorage.setItem(SPEED_BEST_KEY, JSON.stringify(updated));
      return updated;
    });
  }, [speedPhase, score, level]);

  const startSpeedGame = () => {
    setScore(0);
    setCorrectCount(0);
    setWrongCount(0);
    setStreak(0);
    setLastFeedback(null);
    setInputVal('');
    setTimeLeft(SPEED_DURATION_SEC);
    setProblem(generateSpeedProblem(level));
    setSpeedPhase('playing');
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const submitSpeedAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    if (speedPhase !== 'playing' || !inputVal.trim()) return;
    const num = Number(inputVal.trim());
    if (num === problem.answer) {
      const nextStreak = streak + 1;
      const mult = nextStreak >= 5 ? 3 : nextStreak >= 3 ? 2 : 1;
      setStreak(nextStreak);
      setCorrectCount((c) => c + 1);
      setScore((s) => s + 10 * mult);
      setLastFeedback('ok');
    } else {
      setStreak(0);
      setWrongCount((w) => w + 1);
      setLastFeedback('err');
    }
    setInputVal('');
    setProblem(generateSpeedProblem(level));
    inputRef.current?.focus();
  };

  // --- 3D Isometric Cube State ---
  const [presetId, setPresetId] = useState(CUBE_PRESETS[0].id);
  const [yawDeg, setYawDeg] = useState(38);
  const [pitchDeg, setPitchDeg] = useState(28);
  const [maxLayer, setMaxLayer] = useState(4);
  const [cubeGuess, setCubeGuess] = useState('');
  const [cubeReveal, setCubeReveal] = useState(false);
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  const activePreset = useMemo(
    () => CUBE_PRESETS.find((p) => p.id === presetId) || CUBE_PRESETS[0],
    [presetId],
  );
  const maxY = useMemo(
    () => Math.max(...activePreset.voxels.map((v) => v[1])) + 1,
    [activePreset],
  );
  const visibleVoxels = useMemo(
    () => activePreset.voxels.filter((v) => v[1] < maxLayer),
    [activePreset, maxLayer],
  );

  // Project 3D cube faces via painter's algorithm
  const renderedCubes = useMemo(() => {
    const yaw = (yawDeg * Math.PI) / 180;
    const pitch = (pitchDeg * Math.PI) / 180;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const scale = 38;
    const cx = 210;
    const cy = 185;

    const project = (x: number, y: number, z: number) => {
      const tx = x - 1;
      const ty = y - 1;
      const tz = z - 1;
      const rx = tx * cosY - tz * sinY;
      const rz = tx * sinY + tz * cosY;
      const ry = ty * cosP - rz * sinP;
      const depth = ty * sinP + rz * cosP;
      return { sx: cx + rx * scale, sy: cy - ry * scale, depth };
    };

    const layerColors = ['#2563EB', '#0D9488', '#D97706', '#EA580C'];

    return visibleVoxels
      .map(([x, y, z]) => {
        const center = project(x + 0.5, y + 0.5, z + 0.5);
        const verts = [
          project(x, y, z),
          project(x + 1, y, z),
          project(x + 1, y, z + 1),
          project(x, y, z + 1),
          project(x, y + 1, z),
          project(x + 1, y + 1, z),
          project(x + 1, y + 1, z + 1),
          project(x, y + 1, z + 1),
        ];
        const faces = [
          { id: 'top', pts: [4, 5, 6, 7], shade: 1.0 },
          { id: 'bottom', pts: [0, 3, 2, 1], shade: 0.55 },
          { id: 'front', pts: [3, 2, 6, 7], shade: 0.85 },
          { id: 'back', pts: [1, 0, 4, 5], shade: 0.65 },
          { id: 'right', pts: [2, 1, 5, 6], shade: 0.72 },
          { id: 'left', pts: [0, 3, 7, 4], shade: 0.9 },
        ].map((f) => ({
          ...f,
          depth: f.pts.reduce((acc, idx) => acc + verts[idx].depth, 0) / 4,
          d: f.pts.map((idx) => `${verts[idx].sx.toFixed(1)},${verts[idx].sy.toFixed(1)}`).join(' '),
        }));
        faces.sort((a, b) => a.depth - b.depth);
        return {
          key: `${x}_${y}_${z}`,
          y,
          color: layerColors[y % layerColors.length],
          depth: center.depth,
          visibleFaces: faces.slice(3),
        };
      })
      .sort((a, b) => a.depth - b.depth);
  }, [visibleVoxels, yawDeg, pitchDeg]);

  // --- Paper Folding State ---
  const [foldMode, setFoldMode] = useState<FoldMode>('hv');
  const [punchPos, setPunchPos] = useState<{ x: number; y: number }>({ x: 0.28, y: 0.24 });
  const [unfolded, setUnfolded] = useState(false);
  const [foldGuess, setFoldGuess] = useState('');
  const [foldChecked, setFoldChecked] = useState(false);

  const unfoldedHoles = useMemo(
    () => getUnfoldedHoles(foldMode, punchPos.x, punchPos.y),
    [foldMode, punchPos],
  );

  const handlePunchClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0.08, Math.min(0.45, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.08, Math.min(0.45, (e.clientY - rect.top) / rect.height));
    setPunchPos({ x: nx, y: ny });
    setUnfolded(false);
    setFoldChecked(false);
  };

  return (
    <div className="max-w-[1280px] mx-auto overflow-x-hidden min-w-0 px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">
      <div className="space-y-1.5 min-w-0">
        <div className="text-sm font-bold text-[#0D9488]">
          Maxsus interaktiv trenajyorlar
        </div>
        <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-[#0F2140] tracking-tight break-words">
          Tezkor hisoblash va Fazoviy tasavvur (3D / 2D)
        </h1>
        <p className="text-sm sm:text-base text-[#425470] break-words">
          Imtihonda soniyalarni tejash uchun 3 daqiqalik mental arifmetika, aylanuvchi 3D kublar va qog‘oz buklash mashqlari.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border-[1.5px] border-[#D6E4F7] rounded-2xl w-full sm:w-fit max-w-full shadow-sm">
        {(
          [
            { id: 'speed_math', label: 'Tezkor hisoblash (3 daq)', icon: Calculator, activeCls: 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm' },
            { id: 'cubes_3d', label: '3D Kublar konstruktori', icon: Box, activeCls: 'bg-gradient-to-r from-[#2563EB] to-[#0284C7] text-white shadow-sm' },
            { id: 'paper_fold', label: 'Qog‘oz buklash (Paper Folding)', icon: Scissors, activeCls: 'bg-gradient-to-r from-[#EA580C] to-[#F59E0B] text-white shadow-sm' },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          const isLockedTab = !isPremium && t.id !== 'speed_math';
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (isLockedTab) {
                  onOpenSubscription?.(PREMIUM_FEATURES.trainers);
                  return;
                }
                setTab(t.id);
              }}
              className={`min-h-10 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer max-w-full text-left leading-tight break-words ${
                active
                  ? t.activeCls
                  : 'text-[#425470] hover:text-[#0F2140] hover:bg-[#F5F9FF]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
              {isLockedTab && <PremiumBadge tone="gold" />}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SPEED MATH */}
      {tab === 'speed_math' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 card-soft rounded-3xl p-5 sm:p-9 space-y-6 min-w-0 overflow-hidden">
            {speedPhase === 'idle' && (
              <div className="space-y-6">
                <div className="space-y-2">
                  <h2 className="font-display text-2xl font-bold text-[#10203A]">
                    3 daqiqalik mental arifmetika sinovi
                  </h2>
                  <p className="text-sm text-slate-600">
                    Qancha ko‘p ketma-ket to‘g‘ri topsangiz, ball koeffitsienti shuncha oshadi (3x streak = ×2, 5x = ×3).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      { id: 'oson', title: 'Oson', desc: '+, −, × (kichik sonlar)' },
                      { id: 'orta', title: 'O‘rta', desc: '+, −, ×, ÷ (2 xonali)' },
                      { id: 'olimpiada', title: 'Olimpiada', desc: 'Katta sonlar, yuqori tezlik' },
                    ] as const
                  ).map((lv) => {
                    const isLockedLevel = !isPremium && lv.id !== 'oson';
                    return (
                      <button
                        key={lv.id}
                        type="button"
                        onClick={() => {
                          if (isLockedLevel) {
                            onOpenSubscription?.(PREMIUM_FEATURES.trainers);
                            return;
                          }
                          setLevel(lv.id);
                        }}
                        className={`text-left p-4 rounded-2xl border transition-colors cursor-pointer ${
                          level === lv.id
                            ? 'bg-[#F0FDFA] border-[#0D9488] ring-1 ring-[#0D9488]'
                            : 'bg-white border-[#DDE6F2] hover:bg-[#F8FAFD]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-display font-bold text-base text-[#10203A]">{lv.title}</div>
                          {lv.id === 'oson' ? (
                            <span className="text-[10px] font-bold text-[#059669] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-md">
                              Bepul
                            </span>
                          ) : (
                            isLockedLevel && <PremiumBadge tone="gold" />
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">{lv.desc}</div>
                        <div className="font-mono text-[11px] font-semibold text-[#0D9488] mt-2 tabular-nums">
                          Rekord: {bestScores[lv.id]} ball
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={startSpeedGame}
                  className="btn-teal-soft h-12 px-7 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>3 daqiqalik mashqni boshlash</span>
                </button>
              </div>
            )}

            {speedPhase === 'playing' && (
              <div className="space-y-7 text-center">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#DDE6F2]">
                  <div className="inline-flex items-center gap-2 font-mono text-xl font-bold text-[#10203A] tabular-nums">
                    <Timer className="w-5 h-5 text-[#0D9488]" />
                    <span>
                      {String(Math.floor(timeLeft / 60)).padStart(2, '0')}:
                      {String(timeLeft % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#D97706] tabular-nums">
                    <Flame className="w-4 h-4" />
                    <span>Seriya: {streak} (×{streak >= 5 ? 3 : streak >= 3 ? 2 : 1})</span>
                  </div>
                  <div className="font-mono text-xl font-bold text-[#2563EB] tabular-nums">
                    {score} ball
                  </div>
                </div>

                <div className="py-4 min-w-0">
                  <div className="font-mono text-3xl min-[400px]:text-4xl sm:text-6xl font-bold text-[#10203A] tabular-nums tracking-tight break-words [overflow-wrap:anywhere]">
                    {problem.text} = ?
                  </div>
                  <div className="h-6 mt-3">
                    {lastFeedback === 'ok' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" /> To‘g‘ri! Davom eting
                      </span>
                    )}
                    {lastFeedback === 'err' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                        <XCircle className="w-4 h-4" /> Xato ketdi, keyingi misolga diqqat!
                      </span>
                    )}
                  </div>
                </div>

                <form onSubmit={submitSpeedAnswer} className="max-w-xs w-full mx-auto flex flex-wrap sm:flex-nowrap gap-2.5">
                  <input
                    ref={inputRef}
                    type="number"
                    inputMode="numeric"
                    value={inputVal}
                    onChange={(e) => setInputVal(e.target.value)}
                    placeholder="Javob..."
                    className="flex-1 min-w-0 w-full h-14 px-4 rounded-2xl border-2 border-[#DDE6F2] focus:border-[#0D9488] focus:outline-none font-mono text-2xl font-bold text-center text-[#10203A]"
                  />
                  <button
                    type="submit"
                    className="h-14 px-6 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold text-sm cursor-pointer shrink-0 w-full sm:w-auto"
                  >
                    OK
                  </button>
                </form>
                <p className="text-xs text-slate-500">
                  Tezlik uchun javobni yozib <strong>Enter</strong> tugmasini bosing.
                </p>
              </div>
            )}

            {speedPhase === 'done' && (
              <div className="text-center space-y-5 py-4">
                <Trophy className="w-12 h-12 text-[#D97706] mx-auto" />
                <h2 className="font-display text-3xl font-extrabold text-[#10203A]">
                  3 daqiqa yakunlandi!
                </h2>
                <div className="grid grid-cols-1 min-[340px]:grid-cols-3 gap-2 sm:gap-3 max-w-md mx-auto">
                  <div className="rounded-2xl bg-[#EFF6FF] p-3 sm:p-4 min-w-0">
                    <div className="text-xs text-slate-500 break-words">Natija</div>
                    <div className="font-mono text-xl sm:text-2xl font-bold text-[#2563EB] tabular-nums">
                      {score}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 p-3 sm:p-4 min-w-0">
                    <div className="text-xs text-slate-500 break-words">To‘g‘ri</div>
                    <div className="font-mono text-xl sm:text-2xl font-bold text-emerald-700 tabular-nums">
                      {correctCount}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-100 p-3 sm:p-4 min-w-0">
                    <div className="text-xs text-slate-500 break-words">Aniqlik</div>
                    <div className="font-mono text-xl sm:text-2xl font-bold text-[#10203A] tabular-nums">
                      {Math.round((correctCount / Math.max(1, correctCount + wrongCount)) * 100)}%
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={startSpeedGame}
                  className="btn-primary-soft h-11 px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Yana urinib ko‘rish</span>
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 card-soft rounded-3xl p-6 space-y-4 h-fit">
            <h3 className="font-display text-lg font-bold text-[#10203A]">Shaxsiy rekordlar</h3>
            <div className="space-y-3">
              {(['oson', 'orta', 'olimpiada'] as SpeedLevel[]).map((lv) => (
                <div
                  key={lv}
                  className="flex items-center justify-between p-3.5 rounded-xl bg-[#F8FAFD] border border-[#DDE6F2]"
                >
                  <span className="text-sm font-semibold capitalize text-[#10203A]">{lv === 'orta' ? 'O‘rta' : lv}</span>
                  <span className="font-mono font-bold text-[#0D9488] tabular-nums">
                    {bestScores[lv]} ball
                  </span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Kuniga 3 daqiqa tezkor hisoblash imtihondagi oddiy arifmetikaga ketadigan vaqtni 2 barobar qisqartiradi.
            </p>
          </div>
        </section>
      )}

      {/* TAB 2: 3D ISOMETRIC CUBE COUNTER */}
      {tab === 'cubes_3d' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 card-soft rounded-3xl p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="text-sm font-bold text-[#10203A] break-words">{activePreset.title}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setYawDeg((d) => d - 20)}
                  className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  ↺ Chapga
                </button>
                <button
                  type="button"
                  onClick={() => setYawDeg((d) => d + 20)}
                  className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  O‘ngga ↻
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setYawDeg(38);
                    setPitchDeg(28);
                  }}
                  className="h-8 px-3 rounded-lg bg-[#F4F7FC] text-xs font-semibold cursor-pointer"
                >
                  Tiklash
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[#F4F7FC] border border-[#DDE6F2] overflow-hidden touch-none select-none">
              <svg
                viewBox="0 0 420 340"
                className="w-full h-[320px] sm:h-[360px] cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  dragRef.current = { x: e.clientX, y: e.clientY, yaw: yawDeg, pitch: pitchDeg };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!dragRef.current) return;
                  const dx = e.clientX - dragRef.current.x;
                  const dy = e.clientY - dragRef.current.y;
                  setYawDeg(dragRef.current.yaw + dx * 0.55);
                  setPitchDeg(Math.max(10, Math.min(62, dragRef.current.pitch + dy * 0.35)));
                }}
                onPointerUp={() => {
                  dragRef.current = null;
                }}
              >
                {renderedCubes.map((cube) =>
                  cube.visibleFaces.map((f) => (
                    <polygon
                      key={`${cube.key}_${f.id}`}
                      points={f.d}
                      fill={cube.color}
                      fillOpacity={f.shade}
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                      strokeLinejoin="round"
                    />
                  )),
                )}
              </svg>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 min-w-0">
              <span className="break-words">Sichqoncha yoki barmoq bilan ushlab 360° aylantiring.</span>
              <label className="inline-flex flex-wrap items-center gap-2 font-semibold text-[#10203A] min-w-0 max-w-full">
                <Layers className="w-4 h-4 text-[#2563EB] shrink-0" />
                <span>Qavat kesimi:</span>
                <input
                  type="range"
                  min={1}
                  max={maxY}
                  value={Math.min(maxLayer, maxY)}
                  onChange={(e) => setMaxLayer(Number(e.target.value))}
                  className="accent-[#2563EB] min-w-0 max-w-[140px] flex-1"
                />
                <span className="font-mono tabular-nums shrink-0">
                  {Math.min(maxLayer, maxY)}/{maxY}
                </span>
              </label>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div className="card-soft rounded-3xl p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-[#10203A]">Shaklni tanlang</h3>
              <div className="grid grid-cols-1 gap-2">
                {CUBE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPresetId(p.id);
                      setMaxLayer(5);
                      setCubeGuess('');
                      setCubeReveal(false);
                    }}
                    className={`text-left px-4 py-3 rounded-xl border transition-colors cursor-pointer ${
                      presetId === p.id
                        ? 'bg-[#EFF6FF] border-[#2563EB] text-[#10203A]'
                        : 'bg-white border-[#DDE6F2] hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="text-sm font-bold">{p.title}</div>
                    <div className="text-xs text-slate-500">{p.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="card-soft rounded-3xl p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-[#10203A]">
                Viktorina: Jami nechta kubcha bor?
              </h3>
              <div className="flex flex-wrap sm:flex-nowrap gap-2">
                <input
                  type="number"
                  value={cubeGuess}
                  onChange={(e) => setCubeGuess(e.target.value)}
                  placeholder="Sonini yozing"
                  className="flex-1 min-w-0 w-full h-11 px-4 rounded-xl border border-[#DDE6F2] font-mono text-base text-[#10203A]"
                />
                <button
                  type="button"
                  onClick={() => setCubeReveal(true)}
                  className="btn-primary-soft h-11 px-5 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 w-full sm:w-auto"
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>Tekshirish</span>
                </button>
              </div>
              {cubeReveal && (
                <div
                  className={`p-4 rounded-xl border text-sm font-medium ${
                    Number(cubeGuess) === activePreset.voxels.length
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  {Number(cubeGuess) === activePreset.voxels.length
                    ? `Barakalla! Haqiqatan ham ${activePreset.voxels.length} ta kubcha bor.`
                    : `To‘g‘ri javob: ${activePreset.voxels.length} ta kubcha. Qavat kesimini surib sanab ko‘ring!`}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: PAPER FOLDING & HOLE PUNCH */}
      {tab === 'paper_fold' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 card-soft rounded-3xl p-4 sm:p-8 space-y-5 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#10203A] break-words">
                  {unfolded ? 'Ochilgan qog‘oz natijasi' : 'Buklangan burchakka teshik bosing'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  {foldMode === 'hv'
                    ? 'Qog‘oz avval gorizontal, so‘ng vertikal 2 marta buklandi.'
                    : 'Qog‘oz ikki diagonal bo‘yicha uchburchak qilib buklandi.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F4F7FC] border border-[#DDE6F2] max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    setFoldMode('hv');
                    setUnfolded(false);
                    setFoldChecked(false);
                  }}
                  className={`min-h-8 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer break-words ${
                    foldMode === 'hv' ? 'bg-white shadow-sm text-[#10203A]' : 'text-slate-600'
                  }`}
                >
                  Gorizontal + Vertikal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFoldMode('diag');
                    setUnfolded(false);
                    setFoldChecked(false);
                  }}
                  className={`min-h-8 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer break-words ${
                    foldMode === 'diag' ? 'bg-white shadow-sm text-[#10203A]' : 'text-slate-600'
                  }`}
                >
                  Diagonal
                </button>
              </div>
            </div>

            <div className="flex justify-center">
              <svg
                viewBox="0 0 300 300"
                onClick={unfolded ? undefined : handlePunchClick}
                className={`question-visual-frame w-full max-w-[280px] sm:max-w-[320px] aspect-square h-auto rounded-2xl border-2 border-[#CBD5E1] bg-white shadow-inner ${
                  unfolded ? '' : 'cursor-crosshair'
                }`}
              >
                {/* Paper fold dashed creases */}
                {foldMode === 'hv' ? (
                  <>
                    <line x1="150" y1="0" x2="150" y2="300" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="6 6" />
                    <line x1="0" y1="150" x2="300" y2="150" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="6 6" />
                  </>
                ) : (
                  <>
                    <line x1="0" y1="0" x2="300" y2="300" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="6 6" />
                    <line x1="300" y1="0" x2="0" y2="300" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="6 6" />
                  </>
                )}

                {/* Highlight active folded quadrant when folded */}
                {!unfolded && foldMode === 'hv' && (
                  <rect x="0" y="0" width="150" height="150" fill="#EFF6FF" fillOpacity="0.8" stroke="#2563EB" strokeWidth="2" />
                )}
                {!unfolded && foldMode === 'diag' && (
                  <polygon points="0,0 150,150 0,300" fill="#EFF6FF" fillOpacity="0.8" stroke="#2563EB" strokeWidth="2" />
                )}

                {/* Render holes */}
                {unfolded ? (
                  unfoldedHoles.map((pt, i) => (
                    <circle
                      key={i}
                      cx={pt.x * 300}
                      cy={pt.y * 300}
                      r="11"
                      fill="#10203A"
                      stroke="#2563EB"
                      strokeWidth="2.5"
                    />
                  ))
                ) : (
                  <circle
                    cx={punchPos.x * 300}
                    cy={punchPos.y * 300}
                    r="11"
                    fill="#EA580C"
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                )}
              </svg>
            </div>
          </div>

          <div className="lg:col-span-5 card-soft rounded-3xl p-6 sm:p-8 space-y-5 h-fit">
            <h3 className="font-display text-lg font-bold text-[#10203A]">
              Sinov: Qog‘oz ochilsa nechta teshik hosil bo‘ladi?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Prezident maktabi Tanqidiy fikrlash bo‘limida eng ko‘p tushadigan savollardan biri. Avval taxmin qiling, keyin qog‘ozni ochib simmetriyani tekshiring.
            </p>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="number"
                min={1}
                max={8}
                value={foldGuess}
                onChange={(e) => setFoldGuess(e.target.value)}
                placeholder="Taxminingiz"
                className="flex-1 min-w-0 w-full h-11 px-4 rounded-xl border border-[#DDE6F2] font-mono text-base text-[#10203A]"
              />
              <button
                type="button"
                onClick={() => {
                  setUnfolded(true);
                  setFoldChecked(true);
                }}
                className="btn-coral-soft h-11 px-5 rounded-xl text-xs font-bold cursor-pointer shrink-0 w-full sm:w-auto"
              >
                Qog‘ozni ochish
              </button>
            </div>

            {foldChecked && (
              <div
                className={`p-4 rounded-xl border text-sm font-medium ${
                  Number(foldGuess) === unfoldedHoles.length
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                {Number(foldGuess) === unfoldedHoles.length
                  ? `Zo‘r! Aynan ${unfoldedHoles.length} ta simmetrik teshik hosil bo‘ldi.`
                  : `To‘g‘ri javob: ${unfoldedHoles.length} ta teshik! O‘q chiziqlari bo‘yicha aks ettirib ko‘ring.`}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setUnfolded(false);
                setFoldChecked(false);
                setFoldGuess('');
              }}
              className="h-10 px-4 rounded-xl border border-[#DDE6F2] bg-white hover:bg-slate-50 text-xs font-semibold text-[#10203A] cursor-pointer"
            >
              Qayta buklash
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
