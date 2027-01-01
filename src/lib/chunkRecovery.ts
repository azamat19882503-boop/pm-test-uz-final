const RELOAD_GUARD_KEY = 'pm_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  if (!message) return false;
  return (
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /Unable to preload CSS/i.test(message) ||
    /Loading chunk [\w-]+ failed/i.test(message) ||
    /Loading CSS chunk [\w-]+ failed/i.test(message) ||
    /ChunkLoadError/i.test(message)
  );
}

function canAttemptAutoReload(): boolean {
  try {
    const raw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    const lastAt = raw ? Number(raw) : 0;
    return !Number.isFinite(lastAt) || Date.now() - lastAt > RELOAD_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markAutoReloadAttempt(): void {
  try {
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // ignore storage errors in private/restricted browsers
  }
}

async function clearStaleCachesAndServiceWorkers(): Promise<void> {
  const tasks: Promise<unknown>[] = [];

  if ('caches' in window) {
    tasks.push(
      window.caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('workbox-precache') || k === 'html-pages')
              .map((k) => window.caches.delete(k)),
          ),
        )
        .catch(() => undefined),
    );
  }

  if ('serviceWorker' in navigator) {
    tasks.push(
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister().catch(() => false))))
        .catch(() => undefined),
    );
  }

  await Promise.race([
    Promise.all(tasks),
    new Promise((resolve) => window.setTimeout(resolve, 1200)),
  ]);
}

let reloadInProgress = false;

export function forceReloadFresh(): void {
  if (reloadInProgress) return;
  reloadInProgress = true;
  void clearStaleCachesAndServiceWorkers().finally(() => {
    window.location.reload();
  });
}

/**
 * Silently recovers from stale lazy-loaded chunk errors after a deploy by
 * clearing outdated SW/HTML caches and performing a single reload.
 * Returns true if an automatic reload was started (or is already in progress).
 */
export function tryRecoverFromChunkError(): boolean {
  if (reloadInProgress) return true;
  if (!canAttemptAutoReload()) return false;
  markAutoReloadAttempt();
  forceReloadFresh();
  return true;
}

export function installChunkErrorRecovery(): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (tryRecoverFromChunkError()) {
      event.preventDefault();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason) && tryRecoverFromChunkError()) {
      event.preventDefault();
    }
  });
}
