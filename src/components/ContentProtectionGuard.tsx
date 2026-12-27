import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';

interface ContentProtectionGuardProps {
  children: ReactNode;
  enabled?: boolean;
  className?: string;
}

function isInteractiveOrEditable(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'input, textarea, select, button, a, label, [role="button"], [role="tab"], [contenteditable="true"]',
    )
  ) {
    return true;
  }
  if (target.closest('[data-allow-interact="true"]')) return true;
  return false;
}

/**
 * Protects student-facing question content (text, options, SVG/images) against
 * casual selection, copy/cut shortcuts, drag-save, and right-click context menus
 * while leaving buttons, navigation, form inputs, and ScratchpadCanvas completely usable.
 *
 * Offline-safe by design: never blocks the page, reloads, redirects, or interrupts
 * an active test when internet connectivity drops or reconnects.
 */
export function ContentProtectionGuard({
  children,
  enabled = true,
  className = '',
}: ContentProtectionGuardProps) {
  const [notice, setNotice] = useState(false);
  const timerRef = useRef<number | null>(null);

  const showNotice = useCallback(() => {
    setNotice(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setNotice(false);
      timerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!enabled) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div
      className={`select-none [&_img]:select-none ${className}`}
      style={{ WebkitTouchCallout: 'none' }}
      onCopyCapture={(e) => {
        if (isInteractiveOrEditable(e.target)) return;
        e.preventDefault();
        showNotice();
      }}
      onCutCapture={(e) => {
        if (isInteractiveOrEditable(e.target)) return;
        e.preventDefault();
        showNotice();
      }}
      onContextMenuCapture={(e) => {
        if (isInteractiveOrEditable(e.target)) return;
        e.preventDefault();
        showNotice();
      }}
      onDragStartCapture={(e) => {
        if (isInteractiveOrEditable(e.target)) return;
        e.preventDefault();
      }}
      onKeyDownCapture={(e) => {
        if (isInteractiveOrEditable(e.target)) return;
        if (e.ctrlKey || e.metaKey) {
          const key = e.key.toLowerCase();
          if (key === 'c' || key === 'x' || key === 'a') {
            e.preventDefault();
            if (key === 'c' || key === 'x') {
              showNotice();
            }
          }
        }
      }}
    >
      {children}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[80] pointer-events-none px-4 py-2.5 rounded-xl bg-[#0F2140]/95 text-white text-xs font-semibold shadow-xl border border-white/15 inline-flex items-center gap-2 whitespace-nowrap"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>PM-Ustoz: test savollarini nusxalash himoyalangan.</span>
        </div>
      )}
    </div>
  );
}
