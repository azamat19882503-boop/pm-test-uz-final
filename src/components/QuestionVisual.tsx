import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { ImageOff, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { isValidSafeDataUrl, sanitizeSvgMarkup } from '../lib/visualSanitizer.ts';

interface QuestionVisualProps {
  svg?: string;
  dataUrl?: string;
  alt?: string;
  compact?: boolean;
  allowZoom?: boolean;
  className?: string;
}

const ZOOM_STEPS = [1, 1.5, 2] as const;
type ZoomStep = (typeof ZOOM_STEPS)[number];

const ZOOM_WIDTH_CLASS: Record<ZoomStep, string> = {
  1: 'w-full max-w-[680px]',
  1.5: 'w-[150%] max-w-none min-w-[460px]',
  2: 'w-[200%] max-w-none min-w-[620px]',
};

export function QuestionVisual({
  svg,
  dataUrl,
  alt = 'Savol chizmasi',
  compact = false,
  allowZoom = true,
  className = '',
}: QuestionVisualProps) {
  const [zoomed, setZoomed] = useState(false);
  const [zoomStep, setZoomStep] = useState<ZoomStep>(1);
  const [imgError, setImgError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const hasRawSvg = typeof svg === 'string' && svg.trim().length > 0;
  const hasRawImg = typeof dataUrl === 'string' && dataUrl.trim().length > 0;

  const safeSvg = useMemo(
    () => (hasRawSvg ? sanitizeSvgMarkup(svg, compact ? 8000 : 25000, { compact }) : ''),
    [svg, hasRawSvg, compact],
  );
  const safeImg = useMemo(
    () => (hasRawImg && isValidSafeDataUrl(dataUrl) ? dataUrl : ''),
    [dataUrl, hasRawImg],
  );

  // Build zoom SVG separately with standard (non-compact) readability settings
  const zoomSvg = useMemo(
    () =>
      zoomed && hasRawSvg
        ? sanitizeSvgMarkup(svg, 25000, { compact: false, padViewBox: true, enhanceMobileReadability: true })
        : '',
    [zoomed, hasRawSvg, svg],
  );

  useEffect(() => {
    setImgError(false);
    setRetryCount(0);
  }, [safeImg]);

  useEffect(() => {
    if (!zoomed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setZoomed(false);
        setZoomStep(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomed]);

  if (!hasRawSvg && !hasRawImg) return null;

  const canRenderSvg = Boolean(safeSvg);
  const canRenderImg = Boolean(safeImg) && !imgError;

  const handleOpenZoom = () => {
    if (compact || !allowZoom) return;
    setZoomStep(1);
    setZoomed(true);
  };

  const handleCloseZoom = () => {
    setZoomed(false);
    setZoomStep(1);
  };

  const handleRetryImage = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setImgError(false);
    setRetryCount((n) => n + 1);
  };

  const handleZoomIn = () => {
    setZoomStep((cur) => {
      const idx = ZOOM_STEPS.indexOf(cur);
      return ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, idx + 1)];
    });
  };

  const handleZoomOut = () => {
    setZoomStep((cur) => {
      const idx = ZOOM_STEPS.indexOf(cur);
      return ZOOM_STEPS[Math.max(0, idx - 1)];
    });
  };

  // Fallback state when visual data was supplied but could not be safely rendered or loaded
  if (!canRenderSvg && !canRenderImg) {
    if (compact) {
      return (
        <div
          role="img"
          aria-label={`${alt} — yuklanmadi`}
          className={`inline-flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-amber-300 bg-amber-50/80 px-2 py-2 text-center text-amber-800 max-w-[160px] w-full min-h-[60px] ${className}`}
        >
          <ImageOff className="w-4 h-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span className="text-[11px] font-medium leading-tight">Chizma yuklanmadi</span>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className={`rounded-2xl border border-dashed border-amber-300 bg-amber-50/80 p-3.5 sm:p-4 flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left w-full max-w-full ${className}`}
      >
        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <ImageOff className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold text-amber-900">
            {hasRawImg && safeImg && imgError
              ? 'Rasmni yuklab bo‘lmadi'
              : 'Chizmani ko‘rsatib bo‘lmadi'}
          </p>
          <p className="text-xs sm:text-sm text-amber-800/90 leading-snug">
            Savol shartiga e’tibor bering yoki sahifani yangilab qayta urinib ko‘ring.
          </p>
        </div>
        {hasRawImg && safeImg && imgError && allowZoom && (
          <button
            type="button"
            onClick={handleRetryImage}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-900 transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Qayta urinish
          </button>
        )}
      </div>
    );
  }

  const wrapperCls = compact
    ? 'question-visual-frame inline-flex items-center justify-center rounded-lg border border-[#DDE6F2] dark:border-slate-500 bg-white dark:bg-slate-100 p-1.5 overflow-hidden max-w-[160px] sm:max-w-[170px] min-h-[60px] w-full'
    : `question-visual-frame relative rounded-2xl border border-[#D6E4F7] dark:border-slate-500 bg-white dark:bg-slate-100 p-2.5 sm:p-4 ${
        allowZoom ? 'pr-11 sm:pr-12' : ''
      } overflow-hidden flex items-center justify-center w-full max-w-full shadow-[0_6px_18px_-14px_rgba(15,33,64,0.2)]`;

  const svgContainerCls = compact
    ? 'w-full max-w-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[84px] [&>svg]:block'
    : 'w-full max-w-[540px] flex items-center justify-center [&>svg]:max-w-full [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[300px] sm:[&>svg]:max-h-[320px] [&>svg]:block';

  const imgCls = compact
    ? 'max-w-full max-h-[84px] w-auto h-auto object-contain rounded block'
    : 'max-w-full max-h-[300px] sm:max-h-[320px] w-auto h-auto object-contain rounded-lg block';

  return (
    <>
      <div
        className={`${wrapperCls} ${!compact && allowZoom ? 'cursor-zoom-in' : ''} ${className}`}
        onClick={!compact && allowZoom ? handleOpenZoom : undefined}
      >
        {canRenderSvg ? (
          <div
            className={svgContainerCls}
            role="img"
            aria-label={alt}
            dangerouslySetInnerHTML={{ __html: safeSvg }}
          />
        ) : (
          <img
            key={`${retryCount}-${safeImg.slice(-24)}`}
            src={safeImg}
            alt={alt}
            className={imgCls}
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
          />
        )}

        {!compact && allowZoom && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenZoom();
            }}
            aria-label="Rasmni kattalashtirish"
            title="Kattalashtirish"
            className="absolute top-2 right-2 w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-white/95 hover:bg-[#EFF6FF] border border-[#D6E4F7] text-[#425470] hover:text-[#1D4ED8] flex items-center justify-center shadow-sm cursor-pointer transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        )}
      </div>

      {zoomed && (
        <div
          className="fixed inset-0 z-[70] bg-[#0F2140]/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
          onClick={handleCloseZoom}
          role="dialog"
          aria-modal="true"
          aria-label={alt}
        >
          <div
            className="relative bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-transparent dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3 border-b border-[#DDE6F2] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800 shrink-0">
              <p className="text-xs sm:text-sm font-semibold text-[#0F2140] dark:text-slate-100 truncate min-w-0">
                {alt}
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={zoomStep === ZOOM_STEPS[0]}
                  aria-label="Kichraytirish"
                  className="w-9 h-9 rounded-lg bg-white dark:bg-slate-700 hover:bg-[#EFF6FF] dark:hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed border border-[#D6E4F7] dark:border-slate-600 text-[#0F2140] dark:text-slate-100 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono font-semibold text-[#425470] dark:text-slate-300 w-11 text-center tabular-nums">
                  {Math.round(zoomStep * 100)}%
                </span>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={zoomStep === ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                  aria-label="Kattalashtirish"
                  className="w-9 h-9 rounded-lg bg-white dark:bg-slate-700 hover:bg-[#EFF6FF] dark:hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed border border-[#D6E4F7] dark:border-slate-600 text-[#0F2140] dark:text-slate-100 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleCloseZoom}
                  aria-label="Yopish"
                  className="ml-1 w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-[#0F2140] dark:text-slate-100 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="question-visual-frame flex-1 overflow-auto overscroll-contain p-3 sm:p-6 flex bg-white dark:bg-slate-100">
              {canRenderSvg ? (
                <div
                  className={`${ZOOM_WIDTH_CLASS[zoomStep]} shrink-0 m-auto [&>svg]:max-w-full [&>svg]:w-full [&>svg]:h-auto [&>svg]:block transition-all duration-150`}
                  role="img"
                  aria-label={alt}
                  dangerouslySetInnerHTML={{ __html: zoomSvg || safeSvg }}
                />
              ) : (
                <img
                  src={safeImg}
                  alt={alt}
                  className={`${ZOOM_WIDTH_CLASS[zoomStep]} ${
                    zoomStep === 1 ? 'max-h-[75vh]' : ''
                  } shrink-0 m-auto h-auto object-contain rounded-xl block transition-all duration-150`}
                  onError={() => {
                    setImgError(true);
                    handleCloseZoom();
                  }}
                />
              )}
            </div>

            <div className="px-3.5 py-2 sm:hidden border-t border-[#DDE6F2] bg-[#F8FAFD] text-center text-[11px] text-[#617492]">
              Batafsil ko‘rish uchun + tugmasini bosing va barmoq bilan suring
            </div>
          </div>
        </div>
      )}
    </>
  );
}
