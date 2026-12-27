const VISITOR_KEY = 'pm_ustoz_visitor_id_v1';

export function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,48}$/.test(existing)) return existing;
    const rand = Math.random().toString(36).slice(2, 10);
    const id = `v_${Date.now().toString(36)}_${rand}`;
    localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    return `v_mem_${Date.now().toString(36)}`;
  }
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Brauzer';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Brauzer';
}

let lastTrackedKey = '';
let lastTrackedAt = 0;

export function trackVisit(params: {
  path: string;
  label: string;
  eventType?: 'page' | 'demo' | 'exam' | 'bot' | 'code';
  displayName?: string;
  telegramId?: string;
  subscriberStatus?: 'guest' | 'active' | 'pending' | 'expired';
}): void {
  const dedupeKey = `${params.path}:${params.eventType || 'page'}`;
  const now = Date.now();
  if (dedupeKey === lastTrackedKey && now - lastTrackedAt < 3500) return;
  lastTrackedKey = dedupeKey;
  lastTrackedAt = now;

  try {
    const payload = {
      visitorId: getOrCreateVisitorId(),
      device: detectDeviceLabel(),
      path: params.path,
      label: params.label,
      eventType: params.eventType || 'page',
      displayName: params.displayName || '',
      telegramId: params.telegramId || '',
      subscriberStatus: params.subscriberStatus || 'guest',
    };
    fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Ignore tracking network issues silently
  }
}

export function logExamAttemptToServer(params: {
  studentName: string;
  isGuest: boolean;
  section: string;
  grade: string;
  correctCount: number;
  totalQuestions: number;
  durationSeconds: number;
}): void {
  try {
    fetch('/api/admin/exam-attempt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorId: getOrCreateVisitorId(),
        ...params,
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Ignore silently
  }
}
