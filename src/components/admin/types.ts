export type SubPlan = '1d' | '30d' | '90d' | '180d' | '365d' | 'unlimited';
export type SubStatus = 'active' | 'pending' | 'expired' | 'blocked';
export type TrafficRange = 'today' | '7d' | 'all';

export interface ActivityEventItem {
  ts: number;
  path: string;
  label: string;
  eventType: 'page' | 'demo' | 'exam' | 'bot' | 'code';
}

export interface VisitorItem {
  visitorId: string;
  displayName: string;
  telegramId: string;
  device: string;
  subscriberStatus: 'guest' | 'active' | 'pending' | 'expired';
  firstSeen: number;
  lastSeen: number;
  pagesVisited: Record<string, number>;
  totalPages: number;
  demoCount: number;
  examCount: number;
  history: ActivityEventItem[];
}

export interface TrafficSectionItem {
  path: string;
  label: string;
  todayUnique: number;
  totalUnique: number;
  totalViews: number;
  sharePercent: number;
}

export interface TrafficSummary {
  totalViews: number;
  rangeViews: number;
  todayViews: number;
  todayUnique: number;
  rangeUnique: number;
  allUnique: number;
  topSection: { label: string; views: number } | null;
  sections: TrafficSectionItem[];
}

export interface ExamAttemptItem {
  id: string;
  visitorId: string;
  studentName: string;
  isGuest: boolean;
  section: string;
  grade: string;
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  durationSeconds: number;
  createdAt: number;
}

export interface TelegramDraftItem {
  id: string;
  source: 'quiz' | 'text' | 'photo';
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  subject: 'matematika' | 'mantiq' | 'ingliz_tili';
  fromName: string;
  createdAt: number;
}

export interface TelegramSubscriberItem {
  telegramId: string;
  fullName: string;
  username: string;
  plan: SubPlan;
  status: SubStatus;
  amountUzs: number;
  createdAt: number;
  updatedAt: number;
  expiresAt: number | null;
  accessCode: string;
  deviceLabel: string;
  receiptNote: string;
  receiptFileId?: string;
  receiptUrl?: string;
  receiptImage?: string;
  receiptImageDataUrl?: string;
  source?: 'telegram' | 'web';
  contact?: string;
  siteUserId?: string;
  discountEligible?: boolean;
}

export interface PendingApprovalItem {
  userId: string;
  telegramChatId: string;
  fullName: string;
  username: string;
  plan: '30d' | '90d' | '180d' | '365d';
  days: 30 | 90 | 180 | 365;
  amountUzs: number;
  status: 'pending' | 'approved' | 'rejected';
  isPremium: boolean;
  subscriptionEndDate: number | null;
  receiptFileId?: string;
  receiptUrl?: string;
  receiptImage?: string;
  receiptImageDataUrl?: string;
  receiptNote?: string;
  approvedAt?: number | null;
  approvedBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface OlympiadStateItem {
  isOpen: boolean;
  title: string;
  nextScheduleLabel: string;
  lastPublishedAt: number | null;
  topParticipants: Array<{ name: string; scorePercent: number; correct: number; total: number }>;
}

export interface BotDisplayConfig {
  botUsername: string;
  subBotUsername: string;
  channelUsername: string;
  channelId: string;
  cardNumber: string;
  cardHolder: string;
  adminTelegramIds: string;
  systemClosed: boolean;
  autoCloseDate: string;
  discountCode: string;
  discountPercent: number;
  dailyQuizTime: string;
}

export interface RemoteStateDiagnosticItem {
  backend: 'none' | 'remote-kv' | 'cloud-sql';
  lastReadAt?: number;
  lastReadOk?: boolean;
  lastReadStatus?: number;
  lastReadError?: string;
  lastReadBytes?: number;
  lastReadFound?: boolean;
  lastWriteAt?: number;
  lastWriteOk?: boolean;
  lastWriteStatus?: number;
  lastWriteError?: string;
  lastWriteBytes?: number;
}

export interface AdminOverviewResponse {
  range: TrafficRange;
  storageMode?: string;
  remoteStateDiag?: RemoteStateDiagnosticItem;
  traffic: TrafficSummary;
  visitors: VisitorItem[];
  examAttempts: ExamAttemptItem[];
  drafts: TelegramDraftItem[];
  subscribers: TelegramSubscriberItem[];
  pendingApprovals?: PendingApprovalItem[];
  olympiad: OlympiadStateItem;
  marketingStats: {
    dailyQuizzesSent: number;
    discountOffersSent: number;
    lastMarketingSentAt: number | null;
    todayQuestionId: string;
    lastInactiveReminderAt?: number | null;
    lastInactiveReminderCount?: number;
  };
  botStatus: {
    botConfigured: boolean;
    subBotConfigured: boolean;
    paymentConfigured: boolean;
    config: BotDisplayConfig;
  };
}
