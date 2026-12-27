import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Square, Volume2 } from 'lucide-react';

const UNSUPPORTED_MESSAGE =
  "Ushbu brauzerda ovozli o'qish cheklangan, iltimos Chrome brauzerida oching";

interface AudioHintButtonProps {
  text: string;
  label?: string;
  compact?: boolean;
  lang?: 'auto' | 'uz' | 'en';
}

function hasSpeechSynthesisSupport(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function' &&
    typeof window.speechSynthesis?.getVoices === 'function' &&
    typeof window.speechSynthesis?.speak === 'function'
  );
}

function detectIsEnglishText(raw: string): boolean {
  const sample = raw.toLowerCase();
  if (/[ўқғҳа-яё]/i.test(sample)) return false;
  const uzbekMarkers = (
    sample.match(
      /\b(va|bilan|uchun|chunki|demak|javob|savol|emas|kerak|to['’‘`]?g['’‘`]?ri|bo['’‘`]?ladi|qiling|berilgan|echim|izoh|son|necha)\b/g,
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

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  isEnglish: boolean,
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (isEnglish) {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'en-us') ||
      voices.find((v) => v.lang.toLowerCase() === 'en-gb') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en-gb')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith('uz')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('tr')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('ru')) ||
    voices.find((v) => v.default) ||
    voices[0] ||
    null
  );
}

function waitForVoices(timeoutMs = 500): Promise<SpeechSynthesisVoice[]> {
  if (!hasSpeechSynthesisSupport()) return Promise.resolve([]);
  const immediate = window.speechSynthesis.getVoices();
  if (immediate.length > 0) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      window.clearTimeout(timer);
      try {
        resolve(window.speechSynthesis.getVoices() || []);
      } catch {
        resolve([]);
      }
    };
    const onVoicesChanged = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    try {
      window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
    } catch {
      finish();
    }
  });
}

export function AudioHintButton({
  text,
  label = 'Ovozli tinglash',
  compact = false,
  lang = 'auto',
}: AudioHintButtonProps) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [voicesLoaded, setVoicesLoaded] = useState<boolean>(() => {
    if (!hasSpeechSynthesisSupport()) return false;
    try {
      return window.speechSynthesis.getVoices().length > 0;
    } catch {
      return false;
    }
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cachedUrlRef = useRef<{ text: string; url: string } | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const mountedRef = useRef(true);
  const activeRunIdRef = useRef(0);

  const stopAudio = useCallback(() => {
    activeRunIdRef.current += 1;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore audio pause errors on restricted WebViews
      }
      audioRef.current = null;
    }
    if (hasSpeechSynthesisSupport()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors on restricted WebViews
      }
    }
    utteranceRef.current = null;
    if (mountedRef.current) {
      setPlaying(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!hasSpeechSynthesisSupport()) {
      return () => {
        mountedRef.current = false;
      };
    }

    const syncVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (mountedRef.current && list.length > 0) {
          setVoicesLoaded(true);
        }
      } catch {
        // ignore getVoices errors
      }
    };

    syncVoices();
    try {
      window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    } catch {
      // Older Android WebView fallback
    }

    return () => {
      mountedRef.current = false;
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
      } catch {
        // ignore cleanup errors
      }
      stopAudio();
      if (cachedUrlRef.current) {
        URL.revokeObjectURL(cachedUrlRef.current.url);
        cachedUrlRef.current = null;
      }
    };
  }, [stopAudio]);

  // Stop previous playback if the text changes (e.g., moving to next question)
  useEffect(() => {
    stopAudio();
    setError('');
  }, [text, stopAudio]);

  const tryServerTtsFallback = async (runId: number): Promise<boolean> => {
    try {
      if (cachedUrlRef.current && cachedUrlRef.current.text === text) {
        const audio = new Audio(cachedUrlRef.current.url);
        audioRef.current = audio;
        audio.onended = () => {
          if (activeRunIdRef.current === runId && mountedRef.current) setPlaying(false);
        };
        audio.onerror = () => {
          if (activeRunIdRef.current === runId && mountedRef.current) {
            setPlaying(false);
            setError(UNSUPPORTED_MESSAGE);
          }
        };
        if (activeRunIdRef.current !== runId) return true;
        setPlaying(true);
        await audio.play();
        return true;
      }

      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 680) }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (!data?.audioBase64 || activeRunIdRef.current !== runId) return false;

      const binStr = atob(data.audioBase64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      if (cachedUrlRef.current) {
        URL.revokeObjectURL(cachedUrlRef.current.url);
      }
      cachedUrlRef.current = { text, url };

      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        if (activeRunIdRef.current === runId && mountedRef.current) setPlaying(false);
      };
      audio.onerror = () => {
        if (activeRunIdRef.current === runId && mountedRef.current) {
          setPlaying(false);
          setError(UNSUPPORTED_MESSAGE);
        }
      };
      setPlaying(true);
      await audio.play();
      return true;
    } catch {
      return false;
    }
  };

  const handleToggle = async () => {
    const cleanText = text.trim();
    if (!cleanText) return;

    if (playing || loading) {
      stopAudio();
      return;
    }

    setError('');
    const runId = ++activeRunIdRef.current;
    const isEnglish = lang === 'en' ? true : lang === 'uz' ? false : detectIsEnglishText(cleanText);

    // 1. Prefer Web Speech API (works offline, fast, zero API cost, tunable rate)
    if (hasSpeechSynthesisSupport()) {
      setLoading(true);
      const voices = voicesLoaded
        ? window.speechSynthesis.getVoices()
        : await waitForVoices(550);

      if (activeRunIdRef.current !== runId || !mountedRef.current) return;

      if (voices.length > 0) {
        setVoicesLoaded(true);
        try {
          window.speechSynthesis.cancel();
          const utterance = new window.SpeechSynthesisUtterance(cleanText.slice(0, 750));
          const chosenVoice = pickBestVoice(voices, isEnglish);
          if (chosenVoice) {
            utterance.voice = chosenVoice;
          }
          utterance.lang = isEnglish
            ? chosenVoice?.lang?.toLowerCase().startsWith('en-gb')
              ? 'en-GB'
              : 'en-US'
            : chosenVoice?.lang || 'uz-UZ';
          // Slightly slower and clearer for 3rd–4th grade students learning English
          utterance.rate = isEnglish ? 0.85 : 0.92;
          utterance.pitch = 1.0;

          utterance.onstart = () => {
            if (activeRunIdRef.current === runId && mountedRef.current) {
              setLoading(false);
              setPlaying(true);
            }
          };
          utterance.onend = () => {
            if (activeRunIdRef.current === runId && mountedRef.current) {
              utteranceRef.current = null;
              setPlaying(false);
              setLoading(false);
            }
          };
          utterance.onerror = () => {
            if (activeRunIdRef.current === runId && mountedRef.current) {
              utteranceRef.current = null;
              setPlaying(false);
              setLoading(false);
              setError(UNSUPPORTED_MESSAGE);
            }
          };

          utteranceRef.current = utterance;
          setLoading(false);
          setPlaying(true);
          window.speechSynthesis.speak(utterance);
          return;
        } catch {
          utteranceRef.current = null;
          setPlaying(false);
        }
      }
    }

    // 2. Try server-side TTS if browser voices are unavailable (e.g., restricted WebView)
    setLoading(true);
    const playedFromServer = await tryServerTtsFallback(runId);
    if (activeRunIdRef.current !== runId || !mountedRef.current) return;
    setLoading(false);

    if (!playedFromServer) {
      setPlaying(false);
      setError(UNSUPPORTED_MESSAGE);
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1.5">
      <button
        type="button"
        onClick={() => void handleToggle()}
        disabled={!text.trim()}
        aria-pressed={playing}
        aria-label={playing ? "Ovozli o'qishni to'xtatish" : label}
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
          {loading ? 'Yuklanmoqda...' : playing ? "O'qilmoqda..." : label}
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
