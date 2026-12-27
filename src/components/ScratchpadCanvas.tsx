import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Eraser,
  Layers,
  Minimize2,
  PenTool,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';

interface ScratchpadCanvasProps {
  questionKey: string;
}

type StrokePoint = {
  x: number;
  y: number;
  pressure: number;
};

type StrokeRecord = {
  tool: 'pen' | 'eraser';
  color: string;
  points: StrokePoint[];
};

const PEN_COLORS = [
  { hex: '#10203A', label: 'Qora', bgClass: 'bg-[#10203A]' },
  { hex: '#2563EB', label: 'Ko‘k', bgClass: 'bg-[#2563EB]' },
  { hex: '#DC2626', label: 'Qizil', bgClass: 'bg-[#DC2626]' },
] as const;

export function ScratchpadCanvas({ questionKey }: ScratchpadCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [strokeColor, setStrokeColor] = useState<string>(PEN_COLORS[0].hex);
  const [overlayMode, setOverlayMode] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);

  const isDrawingRef = useRef(false);
  const strokesRef = useRef<StrokeRecord[]>([]);
  const activeStrokeRef = useRef<StrokeRecord | null>(null);

  const drawSingleStroke = useCallback(
    (ctx: CanvasRenderingContext2D, stroke: StrokeRecord) => {
      if (stroke.points.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation =
        stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;

      const first = stroke.points[0];
      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.arc(first.x, first.y, stroke.tool === 'eraser' ? 12 : 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      for (let i = 1; i < stroke.points.length; i += 1) {
        const prev = stroke.points[i - 1];
        const curr = stroke.points[i];
        ctx.beginPath();
        ctx.lineWidth = stroke.tool === 'eraser' ? 24 : 2.6 * curr.pressure;
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }
      ctx.restore();
    },
    [],
  );

  const redrawAllStrokes = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width || canvas.width, rect.height || canvas.height);
    for (const stroke of strokesRef.current) {
      drawSingleStroke(ctx, stroke);
    }
    if (activeStrokeRef.current) {
      drawSingleStroke(ctx, activeStrokeRef.current);
    }
  }, [drawSingleStroke]);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextWidth = Math.round(rect.width * dpr);
    const nextHeight = Math.round(rect.height * dpr);
    if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
      canvas.width = nextWidth;
      canvas.height = nextHeight;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
    redrawAllStrokes();
  }, [redrawAllStrokes]);

  // Reset drawings cleanly when moving to another question
  useEffect(() => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    isDrawingRef.current = false;
    setStrokeCount(0);
    resizeCanvas();
  }, [questionKey, resizeCanvas]);

  // Resize and redraw whenever viewport changes or overlay mode toggles
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => resizeCanvas());
    window.addEventListener('resize', resizeCanvas);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [overlayMode, resizeCanvas]);

  // Prevent mobile/tablet browsers from scrolling while drawing with a finger
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const preventScroll = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    canvas.addEventListener('touchstart', preventScroll, { passive: false });
    canvas.addEventListener('touchmove', preventScroll, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', preventScroll);
      canvas.removeEventListener('touchmove', preventScroll);
    };
  }, [overlayMode]);

  // Allow Escape key to exit overlay mode
  useEffect(() => {
    if (!overlayMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOverlayMode(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overlayMode]);

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redrawAllStrokes();
  };

  const handleClear = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    redrawAllStrokes();
  };

  const getPoint = (e: ReactPointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, pressure: 1 };
    const rect = canvas.getBoundingClientRect();
    const pressure =
      e.pressure && e.pressure > 0 ? Math.min(1.8, Math.max(0.7, e.pressure * 1.35)) : 1;
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pressure,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture failures on older WebViews
    }
    isDrawingRef.current = true;
    const point = getPoint(e);
    const stroke: StrokeRecord = {
      tool,
      color: strokeColor,
      points: [point],
    };
    activeStrokeRef.current = stroke;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawSingleStroke(ctx, stroke);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prevPoints = activeStrokeRef.current.points;
    const prev = prevPoints[prevPoints.length - 1];
    const curr = getPoint(e);
    prevPoints.push(curr);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation =
      activeStrokeRef.current.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = activeStrokeRef.current.color;
    ctx.lineWidth =
      activeStrokeRef.current.tool === 'eraser' ? 24 : 2.6 * curr.pressure;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
    ctx.restore();
  };

  const finishStroke = (e?: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (e && canvasRef.current) {
      try {
        canvasRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // ignore release failures
      }
    }
    if (activeStrokeRef.current && activeStrokeRef.current.points.length > 0) {
      strokesRef.current.push(activeStrokeRef.current);
      setStrokeCount(strokesRef.current.length);
    }
    activeStrokeRef.current = null;
  };

  const cardClasses = overlayMode
    ? 'w-full h-full max-w-4xl mx-auto rounded-2xl border-2 border-[#60A5FA]/80 bg-white/55 backdrop-blur-[1px] shadow-2xl overflow-hidden flex flex-col'
    : 'rounded-xl border border-[#DDE6F2] bg-white overflow-hidden';

  const toolbar = (
    <div className="px-3 py-2.5 bg-[#F8FAFD]/95 border-b border-[#DDE6F2] flex flex-wrap items-center justify-between gap-2 shrink-0">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* 1. Qalam + ranglar */}
        <button
          type="button"
          onClick={() => setTool('pen')}
          aria-pressed={tool === 'pen'}
          className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
            tool === 'pen'
              ? 'bg-[#2563EB] text-white border-[#2563EB]'
              : 'bg-white text-slate-700 border-[#DDE6F2] hover:bg-slate-50'
          }`}
        >
          <PenTool className="w-3.5 h-3.5 shrink-0" />
          <span>Qalam</span>
        </button>

        <div className="inline-flex items-center gap-1 px-1" role="group" aria-label="Qalam ranglari">
          {PEN_COLORS.map((color) => (
            <button
              key={color.hex}
              type="button"
              onClick={() => {
                setTool('pen');
                setStrokeColor(color.hex);
              }}
              aria-label={`Qalam rangi: ${color.label}`}
              title={color.label}
              className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${color.bgClass} ${
                tool === 'pen' && strokeColor === color.hex
                  ? 'border-white ring-2 ring-[#2563EB] scale-110'
                  : 'border-white ring-1 ring-slate-300 hover:scale-105'
              }`}
            />
          ))}
        </div>

        {/* 2. O'chirg'ich */}
        <button
          type="button"
          onClick={() => setTool('eraser')}
          aria-pressed={tool === 'eraser'}
          className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
            tool === 'eraser'
              ? 'bg-[#10203A] text-white border-[#10203A]'
              : 'bg-white text-slate-700 border-[#DDE6F2] hover:bg-slate-50'
          }`}
        >
          <Eraser className="w-3.5 h-3.5 shrink-0" />
          <span>O‘chirg‘ich</span>
        </button>

        {/* 3. Orqaga qaytarish (Undo) */}
        <button
          type="button"
          onClick={handleUndo}
          disabled={strokeCount === 0}
          className="h-8 px-2.5 rounded-lg text-xs font-semibold text-[#1E3A8A] bg-white border border-[#DDE6F2] hover:bg-[#EFF6FF] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
          title="Oxirgi chiziqni o‘chirish"
        >
          <Undo2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Orqaga qaytarish</span>
          <span className="sm:hidden">Orqaga</span>
        </button>

        {/* 4. Tozalash */}
        <button
          type="button"
          onClick={handleClear}
          disabled={strokeCount === 0}
          className="h-8 px-2.5 rounded-lg text-xs font-semibold text-red-700 bg-white border border-[#DDE6F2] hover:bg-red-50 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
          title="Ekranni to‘liq tozalash"
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" />
          <span>Tozalash</span>
        </button>
      </div>

      {/* Overlay Mode Toggle */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOverlayMode((prev) => !prev)}
          aria-pressed={overlayMode}
          className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition-colors whitespace-nowrap ${
            overlayMode
              ? 'bg-[#0D9488] text-white border-[#0D9488] hover:bg-[#0F766E]'
              : 'bg-white text-[#0F766E] border-[#99F6E4] hover:bg-[#F0FDFA]'
          }`}
          title={
            overlayMode
              ? 'Oddiy rejimga qaytish'
              : 'Savol ustida yarim shaffof qoralama ochish'
          }
        >
          {overlayMode ? (
            <>
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
              <span>Oddiy rejim</span>
            </>
          ) : (
            <>
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Savol ustida</span>
            </>
          )}
        </button>

        {overlayMode && (
          <button
            type="button"
            onClick={() => setOverlayMode(false)}
            aria-label="Qoralama oynasini yopish"
            className="h-8 w-8 rounded-lg border border-[#DDE6F2] bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  const canvasSurface = (
    <div
      className={`relative w-full select-none touch-none overscroll-contain ${
        overlayMode
          ? 'flex-1 min-h-[280px] bg-white/45'
          : 'h-56 sm:h-64 bg-white'
      } bg-[linear-gradient(to_right,rgba(148,163,184,0.18)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.18)_1px,transparent_1px)] [background-size:20px_20px]`}
    >
      {strokeCount === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center">
          <p className="text-xs font-medium text-slate-400">
            {overlayMode
              ? 'Savolga qarab turib shu yerda barmoq yoki stilus bilan hisoblang'
              : 'Qoralama daftarcha · barmoq yoki stilus bilan yozing'}
          </p>
        </div>
      )}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onPointerLeave={finishStroke}
        className="w-full h-full touch-none select-none cursor-crosshair block"
      />
    </div>
  );

  if (overlayMode) {
    return (
      <>
        <div className="rounded-xl border border-dashed border-[#93C5FD] bg-[#EFF6FF]/60 px-4 py-3 text-xs text-[#1E3A8A] flex items-center justify-between gap-2">
          <span>Qoralama daftarcha savol ustida yarim shaffof rejimda ochiq.</span>
          <button
            type="button"
            onClick={() => setOverlayMode(false)}
            className="font-bold underline cursor-pointer whitespace-nowrap"
          >
            Qaytarish
          </button>
        </div>

        <div
          data-allow-interact="true"
          className="fixed inset-0 z-50 p-3 sm:p-5 bg-slate-900/10 flex flex-col touch-none overscroll-contain"
          role="dialog"
          aria-label="Yarim shaffof qoralama daftarcha"
        >
          <div className={cardClasses}>
            {toolbar}
            {canvasSurface}
          </div>
        </div>
      </>
    );
  }

  return (
    <div data-allow-interact="true" className={cardClasses}>
      {toolbar}
      {canvasSurface}
    </div>
  );
}
