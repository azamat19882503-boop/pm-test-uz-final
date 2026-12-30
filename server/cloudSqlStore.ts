import { eq } from 'drizzle-orm';
import { db, isCloudSqlConfigured } from '../src/db/index.ts';
import {
  adminStateSnapshots,
  appUsers,
  homeworkAssignments,
  pendingApprovals,
  platformSettings,
  subscribers,
} from '../src/db/schema.ts';

const MAIN_SNAPSHOT_ID = 'main';

export { isCloudSqlConfigured };

export async function upsertAppUser(uid: string, email: string): Promise<void> {
  if (!isCloudSqlConfigured()) return;
  try {
    await db
      .insert(appUsers)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: appUsers.uid,
        set: { email, updatedAt: new Date() },
      });
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function readAdminSnapshotFromSql(): Promise<{
  found: boolean;
  raw: string | null;
}> {
  if (!isCloudSqlConfigured()) return { found: false, raw: null };
  try {
    const rows = await db
      .select({ payload: adminStateSnapshots.payload })
      .from(adminStateSnapshots)
      .where(eq(adminStateSnapshots.id, MAIN_SNAPSHOT_ID))
      .limit(1);
    const payload = rows[0]?.payload;
    if (!payload || typeof payload !== 'object') {
      return { found: false, raw: null };
    }
    return { found: true, raw: JSON.stringify(payload) };
  } catch (error) {
    console.error('Failed to read admin snapshot from Cloud SQL:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

interface MirrorableSubscriber {
  telegramId: string;
  siteUserId?: string;
  fullName: string;
  username: string;
  plan: string;
  status: string;
  amountUzs: number;
  accessCode: string;
  deviceLabel: string;
  receiptNote: string;
  source?: string;
  contact?: string;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

interface MirrorableApproval {
  userId: string;
  telegramChatId: string;
  fullName: string;
  username: string;
  plan: string;
  days: number;
  amountUzs: number;
  status: string;
  isPremium: boolean;
  subscriptionEndDate: number | null;
  receiptNote?: string;
  approvedBy?: string;
  approvedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

interface MirrorableAssignment {
  id: string;
  title: string;
  groupName: string;
  subject: string;
  questionCount: number;
  dueDate: string;
  note: string;
  completedCount: number;
  totalStudents: number;
  completedBy?: string[];
  createdAt: number;
}

interface MirrorableState {
  subscribers?: Record<string, MirrorableSubscriber>;
  pendingApprovals?: Record<string, MirrorableApproval>;
  assignments?: MirrorableAssignment[];
  olympiad?: Record<string, unknown>;
  botConfig?: Record<string, unknown>;
  marketingStats?: Record<string, unknown>;
}

export async function writeAdminSnapshotToSql(serializedJson: string): Promise<void> {
  if (!isCloudSqlConfigured()) return;
  let parsed: MirrorableState;
  try {
    parsed = JSON.parse(serializedJson) as MirrorableState;
  } catch (error) {
    console.error('Failed to serialize admin snapshot before SQL write:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }

  try {
    const now = new Date();
    await db
      .insert(adminStateSnapshots)
      .values({
        id: MAIN_SNAPSHOT_ID,
        payload: parsed,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: adminStateSnapshots.id,
        set: { payload: parsed, updatedAt: now },
      });

    // Mirror normalized tables cleanly for direct relational queries
    const subList = Object.values(parsed.subscribers || {});
    for (const sub of subList) {
      if (!sub?.telegramId) continue;
      await db
        .insert(subscribers)
        .values({
          telegramId: sub.telegramId,
          siteUserId: sub.siteUserId || null,
          fullName: sub.fullName || '',
          username: sub.username || '',
          plan: sub.plan || '30d',
          status: sub.status || 'pending',
          amountUzs: Math.max(0, Math.floor(Number(sub.amountUzs) || 0)),
          accessCode: sub.accessCode || '',
          deviceLabel: sub.deviceLabel || '',
          receiptNote: sub.receiptNote || '',
          source: sub.source || null,
          contact: sub.contact || null,
          expiresAt: typeof sub.expiresAt === 'number' ? sub.expiresAt : null,
          createdAt: Number(sub.createdAt) || Date.now(),
          updatedAt: Number(sub.updatedAt) || Date.now(),
        })
        .onConflictDoUpdate({
          target: subscribers.telegramId,
          set: {
            siteUserId: sub.siteUserId || null,
            fullName: sub.fullName || '',
            username: sub.username || '',
            plan: sub.plan || '30d',
            status: sub.status || 'pending',
            amountUzs: Math.max(0, Math.floor(Number(sub.amountUzs) || 0)),
            accessCode: sub.accessCode || '',
            deviceLabel: sub.deviceLabel || '',
            receiptNote: sub.receiptNote || '',
            source: sub.source || null,
            contact: sub.contact || null,
            expiresAt: typeof sub.expiresAt === 'number' ? sub.expiresAt : null,
            updatedAt: Number(sub.updatedAt) || Date.now(),
          },
        });
    }

    const apprList = Object.values(parsed.pendingApprovals || {});
    for (const appr of apprList) {
      if (!appr?.userId) continue;
      await db
        .insert(pendingApprovals)
        .values({
          userId: appr.userId,
          telegramChatId: appr.telegramChatId || '',
          fullName: appr.fullName || '',
          username: appr.username || '',
          plan: appr.plan || '30d',
          days: Math.max(1, Math.floor(Number(appr.days) || 30)),
          amountUzs: Math.max(0, Math.floor(Number(appr.amountUzs) || 0)),
          status: appr.status || 'pending',
          isPremium: Boolean(appr.isPremium),
          subscriptionEndDate:
            typeof appr.subscriptionEndDate === 'number' ? appr.subscriptionEndDate : null,
          receiptNote: appr.receiptNote || null,
          approvedBy: appr.approvedBy || null,
          approvedAt: typeof appr.approvedAt === 'number' ? appr.approvedAt : null,
          createdAt: Number(appr.createdAt) || Date.now(),
          updatedAt: Number(appr.updatedAt) || Date.now(),
        })
        .onConflictDoUpdate({
          target: pendingApprovals.userId,
          set: {
            telegramChatId: appr.telegramChatId || '',
            fullName: appr.fullName || '',
            username: appr.username || '',
            plan: appr.plan || '30d',
            days: Math.max(1, Math.floor(Number(appr.days) || 30)),
            amountUzs: Math.max(0, Math.floor(Number(appr.amountUzs) || 0)),
            status: appr.status || 'pending',
            isPremium: Boolean(appr.isPremium),
            subscriptionEndDate:
              typeof appr.subscriptionEndDate === 'number' ? appr.subscriptionEndDate : null,
            receiptNote: appr.receiptNote || null,
            approvedBy: appr.approvedBy || null,
            approvedAt: typeof appr.approvedAt === 'number' ? appr.approvedAt : null,
            updatedAt: Number(appr.updatedAt) || Date.now(),
          },
        });
    }

    const hwList = Array.isArray(parsed.assignments) ? parsed.assignments : [];
    const activeHwIds = new Set<string>();
    for (const hw of hwList) {
      if (!hw?.id) continue;
      activeHwIds.add(hw.id);
      await db
        .insert(homeworkAssignments)
        .values({
          id: hw.id,
          title: hw.title || '',
          groupName: hw.groupName || '',
          subject: hw.subject || 'aralash',
          questionCount: Math.max(1, Math.floor(Number(hw.questionCount) || 15)),
          dueDate: hw.dueDate || '',
          note: hw.note || '',
          completedCount: Math.max(0, Math.floor(Number(hw.completedCount) || 0)),
          totalStudents: Math.max(1, Math.floor(Number(hw.totalStudents) || 12)),
          completedBy: Array.isArray(hw.completedBy) ? hw.completedBy : [],
          createdAt: Number(hw.createdAt) || Date.now(),
        })
        .onConflictDoUpdate({
          target: homeworkAssignments.id,
          set: {
            title: hw.title || '',
            groupName: hw.groupName || '',
            subject: hw.subject || 'aralash',
            questionCount: Math.max(1, Math.floor(Number(hw.questionCount) || 15)),
            dueDate: hw.dueDate || '',
            note: hw.note || '',
            completedCount: Math.max(0, Math.floor(Number(hw.completedCount) || 0)),
            totalStudents: Math.max(1, Math.floor(Number(hw.totalStudents) || 12)),
            completedBy: Array.isArray(hw.completedBy) ? hw.completedBy : [],
          },
        });
    }
    const existingHwRows = await db
      .select({ id: homeworkAssignments.id })
      .from(homeworkAssignments);
    for (const row of existingHwRows) {
      if (!activeHwIds.has(row.id)) {
        await db.delete(homeworkAssignments).where(eq(homeworkAssignments.id, row.id));
      }
    }

    const settingEntries: Array<[string, Record<string, unknown> | undefined]> = [
      ['olympiad', parsed.olympiad],
      ['botConfig', parsed.botConfig],
      ['marketingStats', parsed.marketingStats],
    ];
    for (const [key, value] of settingEntries) {
      if (!value || typeof value !== 'object') continue;
      await db
        .insert(platformSettings)
        .values({ key, value, updatedAt: now })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { value, updatedAt: now },
        });
    }
  } catch (error) {
    console.error('Failed to persist admin snapshot to Cloud SQL:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
