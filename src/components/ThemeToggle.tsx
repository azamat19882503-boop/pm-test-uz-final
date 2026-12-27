import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export type AppTheme = 'light' | 'dark';

const STORAGE_KEY = 'pm_theme_v1';
const THEME_EVENT = 'pm-theme-change';

export function getInitialTheme(): AppTheme {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function applyTheme(theme: AppTheme) {
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#0B1220' : '#2563EB');
  }
  window.dispatchEvent(new CustomEvent<AppTheme>(THEME_EVENT, { detail: theme }));
}

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = false, className = '' }: ThemeToggleProps) {
  const [theme, setTheme] = useState<AppTheme>(() => getInitialTheme());

  useEffect(() => {
    const initial = getInitialTheme();
    setTheme(initial);
    const isDarkDoc = document.documentElement.classList.contains('dark');
    if ((initial === 'dark') !== isDarkDoc) {
      applyTheme(initial);
    }

    const onThemeChange = (e: Event) => {
      const next = (e as CustomEvent<AppTheme>).detail;
      if (next === 'dark' || next === 'light') {
        setTheme(next);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      if (e.newValue === 'dark' || e.newValue === 'light') {
        setTheme(e.newValue);
        const isDarkNext = e.newValue === 'dark';
        document.documentElement.classList.toggle('dark', isDarkNext);
        document.documentElement.dataset.theme = e.newValue;
        document.documentElement.style.colorScheme = e.newValue;
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
          metaTheme.setAttribute('content', isDarkNext ? '#0B1220' : '#2563EB');
        }
      }
    };
    window.addEventListener(THEME_EVENT, onThemeChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onThemeChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const isDark = theme === 'dark';

  const handleToggle = () => {
    const next: AppTheme = isDark ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? 'Kunduzgi rejimni yoqish' : 'Tungi rejimni yoqish'}
      title={isDark ? 'Kunduzgi rejim' : 'Tungi rejim'}
      aria-pressed={isDark}
      className={`${
        compact ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl'
      } border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-[#EFF6FF] dark:hover:bg-slate-700 text-[#334155] dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-amber-300 flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${className}`}
    >
      {isDark ? (
        <Sun className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-[#FBBF24]`} />
      ) : (
        <Moon className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      )}
    </button>
  );
}
