import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Square, Volume2 } from 'lucide-react';

const TTS_ERROR_MESSAGE = "Ovozli yordamni yuklab bo'lmadi, matnni o'qib chiqing";
const TTS_FETCH_TIMEOUT_MS = 30_000;
const AUDIO_CACHE_MAX_ITEMS = 40;

// Shared in-memory cache across mounts so re-tapping the same hint never re-fetches.
const audioUrlCache = new Map<string, string>();
let activeGlobalStop: (() => void) | null = null;

function getCachedAudioUrl(key: string): string | null {
  const hit = audioUrlCache.get(key);
  if (!hit) return null;
  audioUrlCache.delete(key);
  audioUrlCache.set(key, hit);
  return hit;
}

function setCachedAudioUrl(key: string, url: string): void {
  const existing = audioUrlCache.get(key);
  if (existing && existing !== url) {
    URL.revokeObjectURL(existing);
    audioUrlCache.delete(key);
  } else if (audioUrlCache.size >= AUDIO_CACHE_MAX_ITEMS) {
    const oldest = audioUrlCache.entries().next().value as [string, string] | undefined;
    if (oldest) {
      URL.revokeObjectURL(oldest[1]);
      audioUrlCache.delete(oldest[0]);
    }
  }
  audioUrlCache.set(key, url);
}

interface AudioHintButtonProps {
  text: string;
  label?: string;
  compact?: boolean;
  lang?: 'auto' | 'uz' | 'en';
  subject?: string;
}

function detectIsEnglishText(raw: string): boolean {
  const sample = raw.toLowerCase();
  if (/[ўқғҳа-яё]/i.test(sample)) return false;
  const uzbekMarkers = (
    sample.match(
      /\b(va|bilan|uchun|chunki|demak|javob|savol|emas|kerak|to['’‘`]?g['’‘`]?ri|bo['’‘`]?ladi|qiling|berilgan|echim|izoh|son|necha|qadam|olma|daftar|qoidasi)\b/g,
    ) || []
  ).length;
  const englishMarkers = (
    sample.match(
      /\b(the|is|are|was|were|what|which|who|where|when|how|choose|read|sentence|word|correct|answer|blank|this|that|have|has|can|will|because|from|with)\b/g,
    ) || []
  ).length;
  if (uzbekMarkers > 0 && uzbekMarkers >= englishMarkers) return false;
  if (englishMarkers >= 2) return true;
  const latinLetters = (sample.match(/[a-z]/g) || []).length;
  const hasUzbekApostrophe = /\b[og]['’‘`]/i.test(sample);
  return !hasUzbekApostrophe && uzbekMarkers === 0 && latinLetters >= 12;
}

function decodeBase64ToBlobUrl(audioBase64: string, mimeType: string): string {
  const binStr = atob(audioBase64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

export function AudioHintButton({
  text,
  label = 'Ovozli tinglash',
  compact = false,
  lang = 'auto',
  subject,
}: AudioHintButtonProps) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const activeRunIdRef = useRef(0);

  const stopAudio = useCallback(() => {
    activeRunIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore audio pause errors on restricted WebViews
      }
      audioRef.current = null;
    }
    if (mountedRef.current) {
      setPlaying(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (activeGlobalStop === stopAudio) {
        activeGlobalStop = null;
      }
      stopAudio();
    };
  }, [stopAudio]);

  // Stop previous playback when text changes (e.g., moving to the next question)
  useEffect(() => {
    stopAudio();
    setError('');
  }, [text, stopAudio]);

  const playFromUrl = useCallback(
    async (url: string, runId: number): Promise<boolean> => {
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        if (activeRunIdRef.current === runId && mountedRef.current) {
          audioRef.current = null;
          setPlaying(false);
          setLoading(false);
          if (activeGlobalStop === stopAudio) {
            activeGlobalStop = null;
          }
        }
      };

      audio.onerror = () => {
        if (activeRunIdRef.current === runId && mountedRef.current) {
          audioRef.current = null;
          setPlaying(false);
          setLoading(false);
          setError(TTS_ERROR_MESSAGE);
          if (activeGlobalStop === stopAudio) {
            activeGlobalStop = null;
          }
        }
      };

      if (activeRunIdRef.current !== runId || !mountedRef.current) return false;
      setLoading(false);
      setPlaying(true);
      await audio.play();
      return true;
    },
    [stopAudio],
  );

  const handleToggle = async () => {
    const cleanText = text.trim();
    if (!cleanText) return;

    if (playing || loading) {
      stopAudio();
      if (activeGlobalStop === stopAudio) {
        activeGlobalStop = null;
      }
      return;
    }

    // Pause any other audio hint button currently playing
    if (activeGlobalStop && activeGlobalStop !== stopAudio) {
      activeGlobalStop();
    }
    activeGlobalStop = stopAudio;

    setError('');
    const runId = ++activeRunIdRef.current;
    const effectiveLang: 'uz' | 'en' =
      lang === 'en' ? 'en' : lang === 'uz' ? 'uz' : detectIsEnglishText(cleanText) ? 'en' : 'uz';
    const normalizedSubject = subject?.trim().toLowerCase() || '';
    const cacheKey = `${effectiveLang}:${normalizedSubject}:${cleanText}`;

    // 1. Replay instantly from memory cache without calling the backend
    const cachedUrl = getCachedAudioUrl(cacheKey);
    if (cachedUrl) {
      try {
        await playFromUrl(cachedUrl, runId);
        return;
      } catch {
        // Evict stale/broken object URL and re-fetch
        audioUrlCache.delete(cacheKey);
        URL.revokeObjectURL(cachedUrl);
      }
    }

    // 2. Request natural AI Uzbek/English speech from backend
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutTimer = window.setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);

    try {
      const res = await fetch('/api/uzbek-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText,
          lang: effectiveLang,
          ...(normalizedSubject ? { subject: normalizedSubject } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`TTS HTTP ${res.status}`);
      }

      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!data?.audioBase64) {
        throw new Error('TTS empty audio');
      }

      if (activeRunIdRef.current !== runId || !mountedRef.current) return;

      const url = decodeBase64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      setCachedAudioUrl(cacheKey, url);

      await playFromUrl(url, runId);
    } catch (err) {
      if (activeRunIdRef.current !== runId || !mountedRef.current) return;
      const isUserCancelled = err instanceof DOMException && err.name === 'AbortError' && !abortRef.current;
      setLoading(false);
      setPlaying(false);
      if (!isUserCancelled) {
        setError(TTS_ERROR_MESSAGE);
      }
      if (activeGlobalStop === stopAudio) {
        activeGlobalStop = null;
      }
    } finally {
      window.clearTimeout(timeoutTimer);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1.5">
      <button
        type="button"
        onClick={() => void handleToggle()}
        disabled={!text.trim()}
        aria-pressed={playing}
        aria-label={playing || loading ? "Ovozli yordamni to'xtatish" : label}
        className={`inline-flex items-center gap-2 rounded-xl border font-semibold transition-all cursor-pointer disabled:opacity-50 ${
          playing
            ? 'bg-[#10203A] border-[#10203A] text-white shadow-sm'
            : 'bg-white border-[#DDE6F2] text-[#10203A] hover:border-[#2563EB] hover:text-[#1D4ED8]'
        } ${compact ? 'h-8 px-2.5 text-[11px]' : 'h-9 px-3.5 text-xs'}`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB] shrink-0" />
        ) : playing ? (
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
              <span className="w-[2.5px] h-1.5 rounded-full bg-sky-300 animate-pulse" />
              <span className="w-[2.5px] h-3 rounded-full bg-white animate-pulse [animation-delay:150ms]" />
              <span className="w-[2.5px] h-2 rounded-full bg-sky-300 animate-pulse [animation-delay:300ms]" />
            </span>
            <Square className="w-2.5 h-2.5 fill-current text-rose-300" />
          </span>
        ) : (
          <Volume2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
        )}
        <span className="whitespace-nowrap">
          {loading ? 'Ovoz tayyorlanmoqda...' : playing ? "To'xtatish" : label}
        </span>
      </button>

      {error && (
        <span
          role="status"
          className="inline-flex items-start gap-1.5 text-[11px] leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 max-w-xs"
        >
          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </span>
      )}
    </div>
  );
}
