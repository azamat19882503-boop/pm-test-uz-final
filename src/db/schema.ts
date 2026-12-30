import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const appUsers = pgTable('app_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Canonical full operational snapshot for atomic cross-instance persistence
export const adminStateSnapshots = pgTable('admin_state_snapshots', {
  id: text('id').primaryKey(),
  payload: jsonb('payload').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Normalized queryable mirror tables kept in sync with operational state
export const subscribers = pgTable('subscribers', {
  telegramId: text('telegram_id').primaryKey(),
  siteUserId: text('site_user_id'),
  fullName: text('full_name').notNull(),
  username: text('username').notNull().default(''),
  plan: text('plan').notNull(),
  status: text('status').notNull(),
  amountUzs: integer('amount_uzs').notNull().default(0),
  accessCode: text('access_code').notNull().default(''),
  deviceLabel: text('device_label').notNull().default(''),
  receiptNote: text('receipt_note').notNull().default(''),
  source: text('source'),
  contact: text('contact'),
  expiresAt: bigint('expires_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const pendingApprovals = pgTable('pending_approvals', {
  userId: text('user_id').primaryKey(),
  telegramChatId: text('telegram_chat_id').notNull().default(''),
  fullName: text('full_name').notNull(),
  username: text('username').notNull().default(''),
  plan: text('plan').notNull(),
  days: integer('days').notNull(),
  amountUzs: integer('amount_uzs').notNull().default(0),
  status: text('status').notNull(),
  isPremium: boolean('is_premium').notNull().default(false),
  subscriptionEndDate: bigint('subscription_end_date', { mode: 'number' }),
  receiptNote: text('receipt_note'),
  approvedBy: text('approved_by'),
  approvedAt: bigint('approved_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const homeworkAssignments = pgTable('homework_assignments', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  groupName: text('group_name').notNull(),
  subject: text('subject').notNull(),
  questionCount: integer('question_count').notNull(),
  dueDate: text('due_date').notNull().default(''),
  note: text('note').notNull().default(''),
  completedCount: integer('completed_count').notNull().default(0),
  totalStudents: integer('total_students').notNull().default(12),
  completedBy: jsonb('completed_by').$type<string[]>().notNull().default([]),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
