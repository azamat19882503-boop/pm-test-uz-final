export type Subject = 'matematika' | 'mantiq' | 'ingliz_tili';
export type Difficulty = 'oson' | 'orta' | 'qiyin';
export type IrtLevel = 'A' | 'B' | 'C';
export type SkillDomain =
  | 'matematika'
  | 'critical_thinking'
  | 'problem_solving'
  | 'ingliz_tili';
export type SessionMode = 'adaptive' | 'dynamic' | 'omr' | 'error_bank';

export type GradeLevel = '3-sinf' | '4-sinf' | '3-4-sinf';
export type UserGrade = '3-sinf' | '4-sinf';
export type PlanTier = 'start' | 'pro' | 'center';
export type UserRole = 'student' | 'teacher';
export type QuestionStatus = 'published' | 'draft';

export type ReportReason = 'wrong_answer' | 'typo' | 'unclear' | 'duplicate' | 'other';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';

export interface Question {
  id: string;
  subject: Subject;
  difficulty: Difficulty;
  week: number;
  grade: GradeLevel;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  isFreeTier: boolean;
  status: QuestionStatus;
  totalAttempts: number;
  wrongAttempts: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  /** Optional metadata for client-side dynamic generator templates */
  isDynamic?: boolean;
  socraticHint?: string;
  domain?: SkillDomain;
  nodeId?: string;
  /** Optional sanitized SVG markup or compact cropped image for visual questions */
  imageSvg?: string;
  imageDataUrl?: string;
  optionSvgs?: [string, string, string, string];
  optionImages?: [string, string, string, string];
}

export interface SystemMetadata {
  questionsVersion: number;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface CloneQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  district: string;
  school: string;
  grade: UserGrade;
  plan: PlanTier;
  role: UserRole;
  xp: number;
  streak: number;
  bestStreak: number;
  lastSessionDate: string;
  lastActiveDate?: string;
  goldenOwlEarned: boolean;
  mockTickets: number;
  aiExplanationsUsedToday: number;
  aiUsageDate: string;
  totalAnswered: number;
  totalCorrect: number;
  wrongQuestionIds: string[];
  completedQuestionIds: string[];
  isPro?: boolean;
  proExpiresAt?: number | null;
  isPremium?: boolean;
  subscriptionEndDate?: number | null;
  telegramChatId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  district: string;
  school: string;
  grade: UserGrade;
  xp: number;
  streak: number;
  goldenOwlEarned: boolean;
  updatedAt?: unknown;
}

export interface SessionRecord {
  id: string;
  userId: string;
  subject: Subject | 'aralash';
  correctCount: number;
  totalCount: number;
  xpEarned: number;
  durationSeconds: number;
  dateKey: string;
  createdAt?: unknown;
}

export interface PublicActivity {
  id: string;
  userId: string;
  firstName: string;
  grade: UserGrade;
  subject: Subject | 'aralash';
  correctCount: number;
  totalCount: number;
  streak: number;
  dateKey: string;
  createdAt?: unknown;
}

export interface QuestionAttempt {
  id: string;
  userId: string;
  questionId: string;
  subject: Subject;
  isCorrect: boolean;
  selectedIndex: number;
  durationSeconds?: number;
  irtLevel?: IrtLevel;
  createdAt?: unknown;
}

export interface QuestionReport {
  id: string;
  questionId: string;
  questionPrompt: string;
  subject: Subject;
  reason: ReportReason;
  note: string;
  reporterUid: string;
  reporterName: string;
  reporterTelegramId?: string;
  status: ReportStatus;
  adminNote?: string;
  resolvedAt?: number | null;
  source?: 'firestore' | 'server';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ErrorBankItem {
  questionId: string;
  subject: Subject;
  domain: SkillDomain;
  nodeId: string;
  irtLevel: IrtLevel;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  addedAt: number;
  /** 0 => 3 kun, 1 => 7 kun, 2 => 14 kun, 3 => o'zlashtirilgan */
  reviewStage: 0 | 1 | 2 | 3;
  intervalDays: 3 | 7 | 14;
  nextReviewAt: number;
  wrongCount: number;
  lastReviewedAt?: number;
}

export interface AttemptTimingRecord {
  id: string;
  questionId: string;
  subject: Subject;
  domain: SkillDomain;
  nodeId: string;
  irtLevel: IrtLevel;
  isCorrect: boolean;
  durationSeconds: number;
  timestamp: number;
}

export interface OfflineSessionPayload {
  id: string;
  subject: Subject | 'aralash';
  correctCount: number;
  totalCount: number;
  xpEarned: number;
  durationSeconds: number;
  dateKey: string;
  attempts: Omit<QuestionAttempt, 'createdAt'>[];
  wrongIds: string[];
  completedIds: string[];
  createdAtMs: number;
}

export interface OfflineReportPayload {
  id: string;
  questionId: string;
  questionPrompt: string;
  subject: Subject;
  reason: ReportReason;
  note: string;
  reporterUid?: string;
  reporterName?: string;
  reporterTelegramId?: string;
  visitorId?: string;
  createdAtMs: number;
}

export type AppView =
  | 'home'
  | 'skilltree'
  | 'session'
  | 'analytics'
  | 'arena'
  | 'trainers'
  | 'ranking'
  | 'admin'
  | 'parent';

export type HomeTab = 'home' | 'student' | 'parent' | 'guide';

export interface StudyPlanDay {
  day: string;
  focus: string;
  minutes: number;
  modeLabel: string;
  task: string;
}

export interface StudyPlanData {
  summary: string;
  days: StudyPlanDay[];
  daysLeft: number;
  dailyMinutes: number;
  createdAt: number;
  completedDays: number[];
}

export type LeagueTier = 'bronza' | 'kumush' | 'oltin' | 'prezident';

export interface HomeworkAssignment {
  id: string;
  title: string;
  groupName: string;
  subject: Subject | 'aralash';
  questionCount: number;
  dueDate: string;
  note: string;
  completedCount: number;
  totalStudents: number;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}
