import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Share, Wifi, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../lib/offlineSync.ts';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canPrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) return null;
  if (!canPrompt && !isIOS) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canPrompt) {
            void promptInstall();
          } else if (isIOS) {
            setShowIosGuide(true);
          }
        }}
        className={`inline-flex items-center justify-center gap-2 font-bold border-[1.5px] border-[#93C5FD] bg-gradient-to-b from-[#EFF6FF] to-[#E0F2FE] text-[#1D4ED8] hover:border-[#2563EB] hover:from-[#DBEAFE] hover:to-[#BAE6FD] transition-all cursor-pointer whitespace-nowrap ${
          compact ? 'h-9 px-3.5 rounded-xl text-xs' : 'h-10 px-4 rounded-xl text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Ilovani o‘rnatish</span>
      </button>

      {showIosGuide && (
        <div className="fixed inset-0 z-50 bg-[#10203A]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 border border-[#DDE6F2] shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-[#10203A]">
                iPhone / iPad ga o‘rnatish
              </h3>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
              <li>
                Safari pastki panelidagi <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#2563EB]" />{' '}
                <strong>Ulashish</strong> tugmasini bosing.
              </li>
              <li>
                Ro‘yxatdan <strong>“Add to Home Screen”</strong> (Bosh ekranga qo‘shish) bandini tanlang.
              </li>
              <li>
                O‘ng yuqoridagi <strong>Add</strong> tugmasini bosing — PM-Ustoz offline ham ishlaydi.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full h-10 rounded-xl bg-[#2563EB] text-white text-sm font-semibold cursor-pointer"
            >
              Tushunarli
            </button>
          </div>
        </div>
      )}
    </>
  );
}

interface OfflineStatusBarProps {
  online: boolean;
  pendingCount: number;
  syncing: boolean;
  syncedNoticeCount?: number;
  onSyncNow: () => void;
  onDismissSyncedNotice?: () => void;
}

/**
 * Compact, non-intrusive bottom-right corner notification showing offline mode,
 * reconnection, and automatic background sync status in kid-friendly Uzbek.
 */
export function OfflineStatusBar({
  online,
  pendingCount,
  syncing,
  syncedNoticeCount = 0,
  onSyncNow,
  onDismissSyncedNotice,
}: OfflineStatusBarProps) {
  const prevOnlineRef = useRef(online);
  const [showReconnected, setShowReconnected] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const wasOffline = !prevOnlineRef.current;
    prevOnlineRef.current = online;

    if (wasOffline && online) {
      setShowReconnected(true);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        setShowReconnected(false);
        hideTimerRef.current = null;
      }, 4500);
    } else if (!online) {
      setShowReconnected(false);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    }
  }, [online]);

  useEffect(() => {
    if (syncedNoticeCount > 0 && online) {
      setShowReconnected(true);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        setShowReconnected(false);
        onDismissSyncedNotice?.();
        hideTimerRef.current = null;
      }, 4500);
    }
  }, [syncedNoticeCount, online, onDismissSyncedNotice]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const isOffline = !online;
  const isSyncing = online && syncing;
  const hasPending = online && !syncing && pendingCount > 0;
  const isBackOnline = online && !syncing && pendingCount === 0 && (showReconnected || syncedNoticeCount > 0);

  if (!isOffline && !isSyncing && !hasPending && !isBackOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-allow-interact="true"
      className="no-print fixed bottom-20 md:bottom-5 right-3 sm:right-5 left-3 sm:left-auto z-[75] sm:max-w-[340px] pointer-events-auto"
    >
      <div
        className={`rounded-2xl border px-3.5 py-2.5 shadow-[0_14px_32px_-12px_rgba(15,33,64,0.35)] backdrop-blur-md text-xs flex items-start gap-2.5 transition-all ${
          isOffline
            ? 'bg-amber-50/95 border-amber-300 text-amber-950'
            : isBackOnline
              ? 'bg-emerald-50/95 border-emerald-300 text-emerald-950'
              : 'bg-[#EFF6FF]/95 border-[#93C5FD] text-[#1E3A8A]'
        }`}
      >
        <div
          className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
            isOffline
              ? 'bg-amber-500 text-white'
              : isBackOnline
                ? 'bg-emerald-500 text-white'
                : 'bg-[#2563EB] text-white'
          }`}
        >
          {isOffline && <WifiOff className="w-3.5 h-3.5" />}
          {isSyncing && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
          {hasPending && <Wifi className="w-3.5 h-3.5" />}
          {isBackOnline && <CheckCircle2 className="w-3.5 h-3.5" />}
        </div>

        <div className="min-w-0 flex-1 leading-snug space-y-1">
          <div className="font-bold">
            {isOffline
              ? 'Internet uzildi'
              : isSyncing
                ? 'Natijalar yuborilmoqda...'
                : hasPending
                  ? 'Internet qayta ulandi'
                  : 'Internet qayta ulandi!'}
          </div>
          <p className="text-[11px] opacity-90">
            {isOffline
              ? pendingCount > 0
                ? `Testni bemalol davom eting. ${pendingCount} ta natija xotirada xavfsiz saqlanmoqda.`
                : 'Xavotir olmang, test to‘xtamaydi — ballaringiz xotirada saqlanadi.'
              : isSyncing
                ? 'Xotiradagi natija va ballar bazaga avtomatik yuborilmoqda.'
                : hasPending
                  ? `${pendingCount} ta saqlangan natija bazaga yuborishni kutmoqda.`
                  : syncedNoticeCount > 0
                    ? `${syncedNoticeCount} ta saqlangan natija bazaga muvaffaqiyatli yuborildi.`
                    : 'Aloqa tiklandi, barcha natijalar xavfsiz.'}
          </p>
          {hasPending && (
            <button
              type="button"
              onClick={onSyncNow}
              className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2563EB] text-white text-[11px] font-bold hover:bg-[#1D4ED8] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Hozir yuborish</span>
            </button>
          )}
        </div>

        {isBackOnline && (
          <button
            type="button"
            onClick={() => {
              setShowReconnected(false);
              onDismissSyncedNotice?.();
            }}
            aria-label="Bildirishnomani yopish"
            className="p-0.5 rounded-lg text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
