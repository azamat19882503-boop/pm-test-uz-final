var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server/adminRoutes.ts
import crypto6 from "crypto";

// server/shared.ts
import crypto from "crypto";
import fs2 from "fs";

// shared/platformDefaults.ts
var DEFAULT_BOT_HANDLE = "PM_Mentis_bot";
var DEFAULT_SUB_BOT_HANDLE = "PM_Test_uz_bot";
var DEFAULT_CHANNEL_HANDLE = "PM_Mentis_uz";
var LEGACY_SUB_BOT_HANDLE = "PM_Mentis_obuna_bot";
var DEFAULT_BOT_USERNAME = `@${DEFAULT_BOT_HANDLE}`;
var DEFAULT_SUB_BOT_USERNAME = `@${DEFAULT_SUB_BOT_HANDLE}`;
var DEFAULT_CHANNEL_USERNAME = `@${DEFAULT_CHANNEL_HANDLE}`;
var LEGACY_SUB_BOT_USERNAME = `@${LEGACY_SUB_BOT_HANDLE}`;
var DEFAULT_SITE_URL = "https://pm-test.uz";
function sanitizeTelegramHandle(raw, fallback = DEFAULT_SUB_BOT_HANDLE) {
  const cleaned = raw.trim().replace(/^@+/, "").replace(/[^A-Za-z0-9_]/g, "");
  if (!cleaned || cleaned === LEGACY_SUB_BOT_HANDLE) return fallback;
  return cleaned.length >= 4 ? cleaned : fallback;
}
function ensureAtHandle(raw, fallback = DEFAULT_SUB_BOT_USERNAME) {
  const fallbackHandle = fallback.trim().replace(/^@+/, "");
  return `@${sanitizeTelegramHandle(raw, fallbackHandle)}`;
}

// server/platformConfig.ts
function getDefaultBotUsername() {
  return ensureAtHandle(process.env.TELEGRAM_BOT_USERNAME || "", DEFAULT_BOT_USERNAME);
}
function getDefaultSubBotUsername() {
  return ensureAtHandle(process.env.TELEGRAM_SUB_BOT_USERNAME || "", DEFAULT_SUB_BOT_USERNAME);
}
function getDefaultChannelUsername() {
  return ensureAtHandle(process.env.TELEGRAM_CHANNEL_USERNAME || "", DEFAULT_CHANNEL_USERNAME);
}
function getDefaultSiteUrl() {
  const envUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl.startsWith("https://")) return envUrl;
  return DEFAULT_SITE_URL;
}

// server/stateStore.ts
import fs from "fs";
import path from "path";

// server/cloudSqlStore.ts
import { eq } from "drizzle-orm";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  adminStateSnapshots: () => adminStateSnapshots,
  appUsers: () => appUsers,
  homeworkAssignments: () => homeworkAssignments,
  pendingApprovals: () => pendingApprovals,
  platformSettings: () => platformSettings,
  subscribers: () => subscribers
});
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp
} from "drizzle-orm/pg-core";
var appUsers = pgTable("app_users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var adminStateSnapshots = pgTable("admin_state_snapshots", {
  id: text("id").primaryKey(),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var subscribers = pgTable("subscribers", {
  telegramId: text("telegram_id").primaryKey(),
  siteUserId: text("site_user_id"),
  fullName: text("full_name").notNull(),
  username: text("username").notNull().default(""),
  plan: text("plan").notNull(),
  status: text("status").notNull(),
  amountUzs: integer("amount_uzs").notNull().default(0),
  accessCode: text("access_code").notNull().default(""),
  deviceLabel: text("device_label").notNull().default(""),
  receiptNote: text("receipt_note").notNull().default(""),
  source: text("source"),
  contact: text("contact"),
  expiresAt: bigint("expires_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull()
});
var pendingApprovals = pgTable("pending_approvals", {
  userId: text("user_id").primaryKey(),
  telegramChatId: text("telegram_chat_id").notNull().default(""),
  fullName: text("full_name").notNull(),
  username: text("username").notNull().default(""),
  plan: text("plan").notNull(),
  days: integer("days").notNull(),
  amountUzs: integer("amount_uzs").notNull().default(0),
  status: text("status").notNull(),
  isPremium: boolean("is_premium").notNull().default(false),
  subscriptionEndDate: bigint("subscription_end_date", { mode: "number" }),
  receiptNote: text("receipt_note"),
  approvedBy: text("approved_by"),
  approvedAt: bigint("approved_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull()
});
var homeworkAssignments = pgTable("homework_assignments", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  groupName: text("group_name").notNull(),
  subject: text("subject").notNull(),
  questionCount: integer("question_count").notNull(),
  dueDate: text("due_date").notNull().default(""),
  note: text("note").notNull().default(""),
  completedCount: integer("completed_count").notNull().default(0),
  totalStudents: integer("total_students").notNull().default(12),
  completedBy: jsonb("completed_by").$type().notNull().default([]),
  createdAt: bigint("created_at", { mode: "number" }).notNull()
});
var platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});

// src/db/index.ts
function isCloudSqlConfigured() {
  return Boolean(
    process.env["SQL_HOST"] && process.env["SQL_USER"] && process.env["SQL_PASSWORD"] && process.env["SQL_DB_NAME"]
  );
}
var createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env["SQL_HOST"],
      user: process.env["SQL_USER"],
      password: process.env["SQL_PASSWORD"],
      database: process.env["SQL_DB_NAME"],
      max: 10,
      connectionTimeoutMillis: 15e3
    });
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// server/cloudSqlStore.ts
var MAIN_SNAPSHOT_ID = "main";
async function readAdminSnapshotFromSql() {
  if (!isCloudSqlConfigured()) return { found: false, raw: null };
  try {
    const rows = await db.select({ payload: adminStateSnapshots.payload }).from(adminStateSnapshots).where(eq(adminStateSnapshots.id, MAIN_SNAPSHOT_ID)).limit(1);
    const payload = rows[0]?.payload;
    if (!payload || typeof payload !== "object") {
      return { found: false, raw: null };
    }
    return { found: true, raw: JSON.stringify(payload) };
  } catch (error) {
    console.error("Failed to read admin snapshot from Cloud SQL:", error);
    throw new Error("Database query failed. Please try again later.", { cause: error });
  }
}
async function writeAdminSnapshotToSql(serializedJson) {
  if (!isCloudSqlConfigured()) return;
  let parsed;
  try {
    parsed = JSON.parse(serializedJson);
  } catch (error) {
    console.error("Failed to serialize admin snapshot before SQL write:", error);
    throw new Error("Database query failed. Please try again later.", { cause: error });
  }
  try {
    const now = /* @__PURE__ */ new Date();
    await db.insert(adminStateSnapshots).values({
      id: MAIN_SNAPSHOT_ID,
      payload: parsed,
      updatedAt: now
    }).onConflictDoUpdate({
      target: adminStateSnapshots.id,
      set: { payload: parsed, updatedAt: now }
    });
    const subList = Object.values(parsed.subscribers || {});
    for (const sub of subList) {
      if (!sub?.telegramId) continue;
      await db.insert(subscribers).values({
        telegramId: sub.telegramId,
        siteUserId: sub.siteUserId || null,
        fullName: sub.fullName || "",
        username: sub.username || "",
        plan: sub.plan || "30d",
        status: sub.status || "pending",
        amountUzs: Math.max(0, Math.floor(Number(sub.amountUzs) || 0)),
        accessCode: sub.accessCode || "",
        deviceLabel: sub.deviceLabel || "",
        receiptNote: sub.receiptNote || "",
        source: sub.source || null,
        contact: sub.contact || null,
        expiresAt: typeof sub.expiresAt === "number" ? sub.expiresAt : null,
        createdAt: Number(sub.createdAt) || Date.now(),
        updatedAt: Number(sub.updatedAt) || Date.now()
      }).onConflictDoUpdate({
        target: subscribers.telegramId,
        set: {
          siteUserId: sub.siteUserId || null,
          fullName: sub.fullName || "",
          username: sub.username || "",
          plan: sub.plan || "30d",
          status: sub.status || "pending",
          amountUzs: Math.max(0, Math.floor(Number(sub.amountUzs) || 0)),
          accessCode: sub.accessCode || "",
          deviceLabel: sub.deviceLabel || "",
          receiptNote: sub.receiptNote || "",
          source: sub.source || null,
          contact: sub.contact || null,
          expiresAt: typeof sub.expiresAt === "number" ? sub.expiresAt : null,
          updatedAt: Number(sub.updatedAt) || Date.now()
        }
      });
    }
    const apprList = Object.values(parsed.pendingApprovals || {});
    for (const appr of apprList) {
      if (!appr?.userId) continue;
      await db.insert(pendingApprovals).values({
        userId: appr.userId,
        telegramChatId: appr.telegramChatId || "",
        fullName: appr.fullName || "",
        username: appr.username || "",
        plan: appr.plan || "30d",
        days: Math.max(1, Math.floor(Number(appr.days) || 30)),
        amountUzs: Math.max(0, Math.floor(Number(appr.amountUzs) || 0)),
        status: appr.status || "pending",
        isPremium: Boolean(appr.isPremium),
        subscriptionEndDate: typeof appr.subscriptionEndDate === "number" ? appr.subscriptionEndDate : null,
        receiptNote: appr.receiptNote || null,
        approvedBy: appr.approvedBy || null,
        approvedAt: typeof appr.approvedAt === "number" ? appr.approvedAt : null,
        createdAt: Number(appr.createdAt) || Date.now(),
        updatedAt: Number(appr.updatedAt) || Date.now()
      }).onConflictDoUpdate({
        target: pendingApprovals.userId,
        set: {
          telegramChatId: appr.telegramChatId || "",
          fullName: appr.fullName || "",
          username: appr.username || "",
          plan: appr.plan || "30d",
          days: Math.max(1, Math.floor(Number(appr.days) || 30)),
          amountUzs: Math.max(0, Math.floor(Number(appr.amountUzs) || 0)),
          status: appr.status || "pending",
          isPremium: Boolean(appr.isPremium),
          subscriptionEndDate: typeof appr.subscriptionEndDate === "number" ? appr.subscriptionEndDate : null,
          receiptNote: appr.receiptNote || null,
          approvedBy: appr.approvedBy || null,
          approvedAt: typeof appr.approvedAt === "number" ? appr.approvedAt : null,
          updatedAt: Number(appr.updatedAt) || Date.now()
        }
      });
    }
    const hwList = Array.isArray(parsed.assignments) ? parsed.assignments : [];
    const activeHwIds = /* @__PURE__ */ new Set();
    for (const hw of hwList) {
      if (!hw?.id) continue;
      activeHwIds.add(hw.id);
      await db.insert(homeworkAssignments).values({
        id: hw.id,
        title: hw.title || "",
        groupName: hw.groupName || "",
        subject: hw.subject || "aralash",
        questionCount: Math.max(1, Math.floor(Number(hw.questionCount) || 15)),
        dueDate: hw.dueDate || "",
        note: hw.note || "",
        completedCount: Math.max(0, Math.floor(Number(hw.completedCount) || 0)),
        totalStudents: Math.max(1, Math.floor(Number(hw.totalStudents) || 12)),
        completedBy: Array.isArray(hw.completedBy) ? hw.completedBy : [],
        createdAt: Number(hw.createdAt) || Date.now()
      }).onConflictDoUpdate({
        target: homeworkAssignments.id,
        set: {
          title: hw.title || "",
          groupName: hw.groupName || "",
          subject: hw.subject || "aralash",
          questionCount: Math.max(1, Math.floor(Number(hw.questionCount) || 15)),
          dueDate: hw.dueDate || "",
          note: hw.note || "",
          completedCount: Math.max(0, Math.floor(Number(hw.completedCount) || 0)),
          totalStudents: Math.max(1, Math.floor(Number(hw.totalStudents) || 12)),
          completedBy: Array.isArray(hw.completedBy) ? hw.completedBy : []
        }
      });
    }
    const existingHwRows = await db.select({ id: homeworkAssignments.id }).from(homeworkAssignments);
    for (const row of existingHwRows) {
      if (!activeHwIds.has(row.id)) {
        await db.delete(homeworkAssignments).where(eq(homeworkAssignments.id, row.id));
      }
    }
    const settingEntries = [
      ["olympiad", parsed.olympiad],
      ["botConfig", parsed.botConfig],
      ["marketingStats", parsed.marketingStats]
    ];
    for (const [key, value] of settingEntries) {
      if (!value || typeof value !== "object") continue;
      await db.insert(platformSettings).values({ key, value, updatedAt: now }).onConflictDoUpdate({
        target: platformSettings.key,
        set: { value, updatedAt: now }
      });
    }
  } catch (error) {
    console.error("Failed to persist admin snapshot to Cloud SQL:", error);
    throw new Error("Database query failed. Please try again later.", { cause: error });
  }
}

// server/stateStore.ts
var LEGACY_TMP_STATE_FILE = "/tmp/pm_mentis_admin_state.json";
var REMOTE_STATE_KEY_DEFAULT = "pm_mentis:admin_state:v1";
var REMOTE_HYDRATE_TTL_MS = 2e3;
var REMOTE_TIMEOUT_MS = 5e3;
function resolveRemoteKvConfig() {
  const rawUrl = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();
  if (!rawUrl || !token) return null;
  try {
    const parsed = new URL(rawUrl);
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (!isHttps && !isLocalHttp) return null;
  } catch {
    return null;
  }
  const key = (process.env.ADMIN_STATE_KV_KEY || REMOTE_STATE_KEY_DEFAULT).trim().replace(/[^A-Za-z0-9:_-]/g, "").slice(0, 96);
  return {
    url: rawUrl,
    token,
    key: key || REMOTE_STATE_KEY_DEFAULT
  };
}
function isWritableDir(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true, mode: 448 });
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
function resolveDurableStateFile() {
  const envPath = (process.env.ADMIN_STATE_PATH || "").trim();
  if (envPath && !envPath.includes("\0")) {
    const resolved = path.resolve(envPath);
    if (isWritableDir(path.dirname(resolved))) {
      return {
        filePath: resolved,
        isDurable: resolved !== path.resolve(LEGACY_TMP_STATE_FILE)
      };
    }
  }
  if (!process.env.VERCEL) {
    const projectDataDir = path.resolve(process.cwd(), "data");
    if (isWritableDir(projectDataDir)) {
      return {
        filePath: path.join(projectDataDir, "pm_mentis_admin_state.json"),
        isDurable: true
      };
    }
  }
  return { filePath: LEGACY_TMP_STATE_FILE, isDurable: false };
}
var resolvedFile = resolveDurableStateFile();
var ADMIN_STATE_FILE = resolvedFile.filePath;
var FILE_IS_DURABLE = resolvedFile.isDurable;
var migratedFromLegacyTmp = false;
function migrateLegacyTmpStateIfNeeded() {
  if (migratedFromLegacyTmp) return;
  migratedFromLegacyTmp = true;
  if (path.resolve(ADMIN_STATE_FILE) === path.resolve(LEGACY_TMP_STATE_FILE)) return;
  try {
    if (fs.existsSync(ADMIN_STATE_FILE)) return;
    if (!fs.existsSync(LEGACY_TMP_STATE_FILE)) return;
    const raw = fs.readFileSync(LEGACY_TMP_STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    writeStateFileAtomically(raw);
    console.info("Migrated admin state from legacy /tmp file to durable storage.");
  } catch (err) {
    console.warn("Could not migrate legacy /tmp admin state:", err);
  }
}
function getAdminStateStorageMode() {
  if (isCloudSqlConfigured()) return "cloud-sql";
  if (resolveRemoteKvConfig()) return "remote-kv";
  if (FILE_IS_DURABLE) return "durable-file";
  return "tmp-ephemeral";
}
function hasRemoteStateBackend() {
  return isCloudSqlConfigured() || Boolean(resolveRemoteKvConfig());
}
function writeStateFileAtomically(serializedJson) {
  const dir = path.dirname(ADMIN_STATE_FILE);
  fs.mkdirSync(dir, { recursive: true, mode: 448 });
  const tmpPath = `${ADMIN_STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, serializedJson, { encoding: "utf8", mode: 384 });
  fs.renameSync(tmpPath, ADMIN_STATE_FILE);
  try {
    return fs.statSync(ADMIN_STATE_FILE).mtimeMs;
  } catch {
    return Date.now();
  }
}
function readLocalSeedRaw() {
  for (const candidate of [ADMIN_STATE_FILE, LEGACY_TMP_STATE_FILE]) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return raw;
        }
      }
    } catch {
    }
  }
  return null;
}
var lastRemoteHydrateAt = 0;
var remoteHydrateInFlight = null;
var remoteWriteChain = Promise.resolve();
var pendingRemoteWrites = 0;
var sqlSeedChecked = false;
async function callRemoteKvCommand(cfg, command) {
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS)
  });
  if (!res.ok) {
    return { ok: false };
  }
  const body = await res.json().catch(() => null);
  if (!body || body.error) {
    return { ok: false };
  }
  return { ok: true, result: body.result };
}
async function fetchRemoteStateRaw(force = false) {
  const useSql = isCloudSqlConfigured();
  const kvCfg = useSql ? null : resolveRemoteKvConfig();
  if (!useSql && !kvCfg) return { fetched: false, raw: null };
  const now = Date.now();
  if (!force && !process.env.VERCEL && now - lastRemoteHydrateAt < REMOTE_HYDRATE_TTL_MS) {
    return { fetched: false, raw: null };
  }
  if (remoteHydrateInFlight) {
    const raw2 = await remoteHydrateInFlight;
    return { fetched: true, raw: raw2 };
  }
  remoteHydrateInFlight = (async () => {
    try {
      if (useSql) {
        const result = await readAdminSnapshotFromSql();
        lastRemoteHydrateAt = Date.now();
        if (result.found && result.raw) {
          sqlSeedChecked = true;
          return result.raw;
        }
        if (!sqlSeedChecked) {
          sqlSeedChecked = true;
          const seedRaw = readLocalSeedRaw();
          if (seedRaw) {
            await writeAdminSnapshotToSql(seedRaw);
            console.info("Migrated existing admin state into Cloud SQL.");
            return seedRaw;
          }
        }
        return null;
      }
      if (kvCfg) {
        const resp = await callRemoteKvCommand(kvCfg, ["GET", kvCfg.key]);
        lastRemoteHydrateAt = Date.now();
        if (resp.ok && typeof resp.result === "string" && resp.result.length > 1) {
          return resp.result;
        }
      }
      return null;
    } catch (err) {
      console.warn("Could not read admin state from remote database:", err);
      return null;
    } finally {
      remoteHydrateInFlight = null;
    }
  })();
  const raw = await remoteHydrateInFlight;
  return { fetched: true, raw };
}
function queueRemoteStatePersist(serializedJson) {
  const useSql = isCloudSqlConfigured();
  const kvCfg = useSql ? null : resolveRemoteKvConfig();
  if (!useSql && !kvCfg) return;
  pendingRemoteWrites += 1;
  remoteWriteChain = remoteWriteChain.then(async () => {
    try {
      if (useSql) {
        await writeAdminSnapshotToSql(serializedJson);
        lastRemoteHydrateAt = Date.now();
        return;
      }
      if (kvCfg) {
        const resp = await callRemoteKvCommand(kvCfg, ["SET", kvCfg.key, serializedJson]);
        if (!resp.ok) {
          console.warn("Remote KV SET returned non-OK response for admin state.");
        } else {
          lastRemoteHydrateAt = Date.now();
        }
      }
    } catch (err) {
      console.warn("Could not persist admin state to remote database:", err);
    } finally {
      pendingRemoteWrites = Math.max(0, pendingRemoteWrites - 1);
    }
  }).catch(() => {
    pendingRemoteWrites = Math.max(0, pendingRemoteWrites - 1);
  });
}
function hasPendingRemoteWrites() {
  return pendingRemoteWrites > 0;
}
async function awaitPendingStateWrites() {
  if (pendingRemoteWrites === 0) return;
  await remoteWriteChain;
}
function createStateMiddleware(hydrateFn) {
  return (_req, res, next) => {
    if (!hasRemoteStateBackend()) {
      next();
      return;
    }
    const originalJson = res.json.bind(res);
    let responseHandled = false;
    res.json = ((body) => {
      if (responseHandled || !hasPendingRemoteWrites()) {
        return originalJson(body);
      }
      responseHandled = true;
      void awaitPendingStateWrites().finally(() => {
        originalJson(body);
      });
      return res;
    });
    void hydrateFn().catch(() => void 0).finally(() => next());
  };
}

// server/shared.ts
var PLAN_PRICES = {
  "1d": 5e3,
  "30d": 49e3,
  "90d": 119e3,
  "180d": 199e3,
  "365d": 299e3,
  unlimited: 0
};
var PLAN_DAYS = {
  "1d": 1,
  "30d": 30,
  "90d": 90,
  "180d": 180,
  "365d": 365,
  unlimited: null
};
function isSystemCurrentlyClosed(botConfig, nowMs = Date.now()) {
  if (botConfig.systemClosed) return true;
  const rawDate = (botConfig.autoCloseDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return false;
  const closeAtMs = Date.parse(`${rawDate}T00:00:00+05:00`);
  return Number.isFinite(closeAtMs) && nowMs >= closeAtMs;
}
function computePromoDiscount(basePriceUzs, rawCode, botConfig) {
  const originalAmountUzs = Math.max(0, Math.round(basePriceUzs));
  const configuredCode = (botConfig.discountCode || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const configuredPercent = Math.max(0, Math.min(70, Math.floor(Number(botConfig.discountPercent) || 0)));
  const candidate = typeof rawCode === "string" ? rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "") : "";
  if (!configuredCode || configuredPercent <= 0 || !candidate || candidate !== configuredCode) {
    return {
      valid: false,
      code: "",
      percent: 0,
      originalAmountUzs,
      discountUzs: 0,
      finalAmountUzs: originalAmountUzs
    };
  }
  const discountUzs = Math.round(originalAmountUzs * configuredPercent / 100);
  const finalAmountUzs = Math.max(0, originalAmountUzs - discountUzs);
  return {
    valid: true,
    code: configuredCode,
    percent: configuredPercent,
    originalAmountUzs,
    discountUzs,
    finalAmountUzs
  };
}
var SAFE_RECEIPT_IMAGE_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
var MAX_RECEIPT_DATA_URL_LEN = 21e4;
var MAX_STORED_RECEIPT_IMAGES = 40;
function sanitizeString(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function getClientIp(req) {
  const realIp = typeof req.headers["x-real-ip"] === "string" ? req.headers["x-real-ip"].trim() : "";
  const vercelFwd = typeof req.headers["x-vercel-forwarded-for"] === "string" ? req.headers["x-vercel-forwarded-for"].split(",")[0].trim() : "";
  const fwd = typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0].trim() : "";
  return (vercelFwd || realIp || fwd || req.socket.remoteAddress || "unknown").slice(0, 64);
}
function createRateLimiter(maxRequests, windowMs, message) {
  const buckets = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const bucket = buckets.get(ip);
    if (!bucket || now >= bucket.resetAt) {
      if (buckets.size > 5e3) {
        for (const [k, v] of buckets) {
          if (now >= v.resetAt) buckets.delete(k);
        }
      }
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({ error: message, retryAfterSeconds: retryAfterSec });
    }
    bucket.count += 1;
    return next();
  };
}
function createDefaultAdminState() {
  return {
    trafficEvents: [],
    visitors: {},
    examAttempts: [],
    drafts: [],
    subscribers: {},
    pendingApprovals: {},
    telegramLinks: {},
    pendingTelegramLogins: {},
    assignments: [],
    questionReports: [],
    olympiad: {
      isOpen: false,
      title: "Respublika PM Olimpiadasi",
      nextScheduleLabel: "Yakshanba 20:00\u201321:00",
      lastPublishedAt: null,
      topParticipants: []
    },
    marketingStats: {
      dailyQuizzesSent: 0,
      discountOffersSent: 0,
      lastMarketingSentAt: null,
      todayQuestionId: ""
    },
    botConfig: {
      botUsername: getDefaultBotUsername(),
      subBotUsername: getDefaultSubBotUsername(),
      channelUsername: getDefaultChannelUsername(),
      channelId: sanitizeString(process.env.TELEGRAM_CHANNEL_ID || "", 64),
      cardNumber: "",
      cardHolder: "Nishanov Azamat",
      adminTelegramIds: sanitizeString(process.env.TELEGRAM_ADMIN_IDS || "", 200),
      systemClosed: false,
      autoCloseDate: "",
      discountCode: "PMUSTOZ20",
      discountPercent: 20,
      dailyQuizTime: "19:00"
    }
  };
}
function normalizeParsedAdminState(parsed) {
  const def = createDefaultAdminState();
  return {
    trafficEvents: Array.isArray(parsed.trafficEvents) ? parsed.trafficEvents.slice(-5e3) : [],
    visitors: parsed.visitors && typeof parsed.visitors === "object" ? parsed.visitors : {},
    examAttempts: Array.isArray(parsed.examAttempts) ? parsed.examAttempts.slice(-1e3) : [],
    drafts: Array.isArray(parsed.drafts) ? parsed.drafts.slice(-200) : [],
    subscribers: parsed.subscribers && typeof parsed.subscribers === "object" ? parsed.subscribers : {},
    pendingApprovals: parsed.pendingApprovals && typeof parsed.pendingApprovals === "object" ? parsed.pendingApprovals : {},
    telegramLinks: parsed.telegramLinks && typeof parsed.telegramLinks === "object" ? parsed.telegramLinks : {},
    pendingTelegramLogins: parsed.pendingTelegramLogins && typeof parsed.pendingTelegramLogins === "object" ? parsed.pendingTelegramLogins : {},
    assignments: Array.isArray(parsed.assignments) ? parsed.assignments.slice(0, 100) : [],
    questionReports: Array.isArray(parsed.questionReports) ? parsed.questionReports.slice(0, 300) : [],
    olympiad: { ...def.olympiad, ...parsed.olympiad || {} },
    marketingStats: { ...def.marketingStats, ...parsed.marketingStats || {} },
    botConfig: { ...def.botConfig, ...parsed.botConfig || {} }
  };
}
var cachedAdminState = null;
var cachedStateMtimeMs = 0;
var persistTimer = null;
var shutdownHooksRegistered = false;
function ensureShutdownHooks() {
  if (shutdownHooksRegistered) return;
  shutdownHooksRegistered = true;
  const flushOnExit = () => {
    flushPersistAdminState();
  };
  process.once("beforeExit", flushOnExit);
  process.once("SIGINT", () => {
    flushOnExit();
    process.exit(0);
  });
  process.once("SIGTERM", () => {
    flushOnExit();
    process.exit(0);
  });
}
async function hydrateAdminStateFromRemote(force = false) {
  const { fetched, raw } = await fetchRemoteStateRaw(force);
  if (!fetched || !raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    cachedAdminState = normalizeParsedAdminState(parsed);
    try {
      cachedStateMtimeMs = writeStateFileAtomically(JSON.stringify(cachedAdminState));
    } catch {
      cachedStateMtimeMs = Date.now();
    }
  } catch (err) {
    console.warn("Could not parse remote admin operational state:", err);
  }
}
function createAdminStateMiddleware() {
  return createStateMiddleware(() => hydrateAdminStateFromRemote(false));
}
function loadAdminState() {
  ensureShutdownHooks();
  migrateLegacyTmpStateIfNeeded();
  try {
    if (fs2.existsSync(ADMIN_STATE_FILE)) {
      const stat = fs2.statSync(ADMIN_STATE_FILE);
      if (cachedAdminState && stat.mtimeMs <= cachedStateMtimeMs) {
        return cachedAdminState;
      }
      const raw = fs2.readFileSync(ADMIN_STATE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      cachedAdminState = normalizeParsedAdminState(parsed);
      cachedStateMtimeMs = stat.mtimeMs;
      return cachedAdminState;
    }
  } catch (err) {
    console.warn("Could not load admin operational state:", err);
  }
  if (cachedAdminState) return cachedAdminState;
  cachedAdminState = createDefaultAdminState();
  return cachedAdminState;
}
function flushPersistAdminState() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!cachedAdminState) return;
  const serialized = JSON.stringify(cachedAdminState);
  try {
    cachedStateMtimeMs = writeStateFileAtomically(serialized);
  } catch (err) {
    console.warn("Could not persist admin operational state:", err);
  }
  queueRemoteStatePersist(serialized);
}
function schedulePersistAdminState() {
  if (process.env.VERCEL || hasRemoteStateBackend()) {
    flushPersistAdminState();
    return;
  }
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    flushPersistAdminState();
  }, 400);
}
function isValidReceiptDataUrl(val) {
  return typeof val === "string" && val.length > 32 && val.length <= MAX_RECEIPT_DATA_URL_LEN && SAFE_RECEIPT_IMAGE_RE.test(val);
}
function pruneOldReceiptImages(state) {
  const withImages = Object.values(state.subscribers).filter((s) => Boolean(s.receiptImageDataUrl)).sort((a, b) => b.updatedAt - a.updatedAt);
  if (withImages.length <= MAX_STORED_RECEIPT_IMAGES) return;
  for (const stale of withImages.slice(MAX_STORED_RECEIPT_IMAGES)) {
    delete stale.receiptImageDataUrl;
  }
}
function generateWebReferenceId() {
  const tail = String(Date.now()).slice(-9);
  const rand = String(crypto.randomInt(1e3, 9999));
  return `9${tail}${rand}`;
}
function isGeneratedWebReferenceId(id) {
  return /^9\d{13}$/.test(id.trim());
}
function generateAccessCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return `PM-${out}`;
}
function getStartOfTodayMs() {
  const d = /* @__PURE__ */ new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
function getAdminIdList(state) {
  const combined = [
    process.env.ADMIN_TELEGRAM_ID || "",
    process.env.TELEGRAM_ADMIN_IDS || "",
    state.botConfig.adminTelegramIds || ""
  ].join(",");
  const ids = combined.split(/[,\s]+/).map((s) => s.trim()).filter((s) => /^\d{5,20}$/.test(s));
  return Array.from(new Set(ids));
}
function getPaymentCardNumber(state) {
  const fromEnv = sanitizeString((process.env.PAYMENT_CARD_NUMBER || "").replace(/[^\d\s]/g, ""), 24);
  if (fromEnv) return fromEnv;
  return sanitizeString(state.botConfig.cardNumber || "", 24);
}
function getPaymentCardHolder(state) {
  const fromEnv = sanitizeString(process.env.PAYMENT_CARD_HOLDER || "", 80);
  if (fromEnv) return fromEnv;
  const fromState = sanitizeString(state.botConfig.cardHolder || "", 80);
  return fromState || "Nishanov Azamat";
}
function normalizeTelegramTarget(raw) {
  const cleaned = raw.trim().slice(0, 64);
  if (!cleaned) return "";
  if (/^-?\d{5,20}$/.test(cleaned)) return cleaned;
  const withAt = cleaned.startsWith("@") ? cleaned : `@${cleaned}`;
  return /^@[A-Za-z0-9_]{4,35}$/.test(withAt) ? withAt : "";
}
function isValidSafeId(raw) {
  return /^[A-Za-z0-9_-]{1,64}$/.test(raw);
}
async function callTelegramApi(token, method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(9e3)
  });
  const body = await res.json().catch(() => ({}));
  return {
    ok: res.ok && body.ok === true,
    status: res.status,
    description: typeof body.description === "string" ? body.description.slice(0, 180) : void 0,
    result: body.result
  };
}
function resolveOriginFromHeaders(headers) {
  const envUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl.startsWith("https://")) return envUrl;
  const vercelUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const fwdHostRaw = headers["x-forwarded-host"];
  const hostRaw = headers.host;
  const fwdHost = Array.isArray(fwdHostRaw) ? fwdHostRaw[0] : fwdHostRaw;
  const hostHeader = Array.isArray(hostRaw) ? hostRaw[0] : hostRaw;
  const host = (typeof fwdHost === "string" ? fwdHost.split(",")[0].trim() : "") || (typeof hostHeader === "string" ? hostHeader.trim() : "") || vercelUrl;
  if (host && !host.includes("localhost") && !host.includes("127.0.0.1")) {
    return `https://${host}`;
  }
  return "";
}
function resolvePublicOrigin(req) {
  return resolveOriginFromHeaders(req.headers);
}
function syncExpiredSubscribers(state) {
  const now = Date.now();
  let changed = false;
  for (const sub of Object.values(state.subscribers)) {
    if (sub.status === "active" && sub.expiresAt !== null && sub.expiresAt <= now) {
      sub.status = "expired";
      sub.updatedAt = now;
      changed = true;
    }
  }
  for (const appr of Object.values(state.pendingApprovals)) {
    if (appr.status === "approved" && appr.isPremium && appr.subscriptionEndDate !== null && appr.subscriptionEndDate <= now) {
      appr.isPremium = false;
      appr.updatedAt = now;
      changed = true;
    }
  }
  if (changed) schedulePersistAdminState();
}
function computeOverview(state, range) {
  syncExpiredSubscribers(state);
  const now = Date.now();
  const todayStart = getStartOfTodayMs();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1e3;
  const cutoff = range === "today" ? todayStart : range === "7d" ? sevenDaysAgo : 0;
  const filteredEvents = state.trafficEvents.filter((e) => e.ts >= cutoff);
  const allTodayEvents = state.trafficEvents.filter((e) => e.ts >= todayStart);
  const todayUniqueSet = new Set(allTodayEvents.map((e) => e.visitorId));
  const rangeUniqueSet = new Set(filteredEvents.map((e) => e.visitorId));
  const sectionMap = /* @__PURE__ */ new Map();
  for (const e of filteredEvents) {
    const key = e.path || "/";
    let entry = sectionMap.get(key);
    if (!entry) {
      entry = {
        path: key,
        label: e.label || key,
        todayVisitors: /* @__PURE__ */ new Set(),
        totalVisitors: /* @__PURE__ */ new Set(),
        totalHits: 0
      };
      sectionMap.set(key, entry);
    }
    entry.totalHits += 1;
    entry.totalVisitors.add(e.visitorId);
    if (e.ts >= todayStart) entry.todayVisitors.add(e.visitorId);
  }
  const totalHits = filteredEvents.length;
  const sections = Array.from(sectionMap.values()).map((s) => ({
    path: s.path,
    label: s.label,
    todayUnique: s.todayVisitors.size,
    totalUnique: s.totalVisitors.size,
    totalViews: s.totalHits,
    sharePercent: totalHits > 0 ? Math.round(s.totalHits / totalHits * 100) : 0
  })).sort((a, b) => b.totalViews - a.totalViews);
  const topSection = sections[0] ? { label: sections[0].label, views: sections[0].totalViews } : null;
  const visitors = Object.values(state.visitors).sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 300).map((v) => ({
    ...v,
    totalPages: Object.values(v.pagesVisited).reduce((acc, n) => acc + n, 0),
    history: v.history.slice(-60).reverse()
  }));
  const subscribers2 = Object.values(state.subscribers).sort((a, b) => b.updatedAt - a.updatedAt);
  const pendingApprovals2 = Object.values(state.pendingApprovals).sort((a, b) => {
    const aPend = a.status === "pending" ? 1 : 0;
    const bPend = b.status === "pending" ? 1 : 0;
    if (aPend !== bPend) return bPend - aPend;
    return b.updatedAt - a.updatedAt;
  });
  return {
    range,
    traffic: {
      totalViews: state.trafficEvents.length,
      rangeViews: filteredEvents.length,
      todayViews: allTodayEvents.length,
      todayUnique: todayUniqueSet.size,
      rangeUnique: rangeUniqueSet.size,
      allUnique: new Set(state.trafficEvents.map((e) => e.visitorId)).size,
      topSection,
      sections
    },
    visitors,
    examAttempts: state.examAttempts.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 300),
    drafts: state.drafts.slice().sort((a, b) => b.createdAt - a.createdAt),
    subscribers: subscribers2,
    pendingApprovals: pendingApprovals2,
    olympiad: state.olympiad,
    marketingStats: state.marketingStats,
    botStatus: {
      botConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN || "").trim()),
      subBotConfigured: Boolean((process.env.TELEGRAM_SUB_BOT_TOKEN || "").trim()),
      paymentConfigured: Boolean((process.env.TELEGRAM_PAYMENT_PROVIDER_TOKEN || "").trim()),
      config: state.botConfig
    }
  };
}

// server/firebaseToken.ts
import crypto2 from "crypto";
import fs3 from "fs";
import path2 from "path";
var GOOGLE_CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
var cachedCerts = null;
var cachedProjectId = null;
var cachedDatabaseId = null;
function getFirebaseProjectId() {
  if (cachedProjectId !== null) return cachedProjectId;
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "").trim();
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return cachedProjectId;
  }
  try {
    const configPath = path2.resolve(process.cwd(), "firebase-applet-config.json");
    const raw = fs3.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw);
    cachedProjectId = typeof parsed.projectId === "string" ? parsed.projectId.trim() : "";
  } catch {
    cachedProjectId = "";
  }
  return cachedProjectId;
}
var DEFAULT_FIRESTORE_DATABASE_ID = "ai-studio-c3465440-5192-48d1-8068-a2c48142d709";
function getFirebaseDatabaseId() {
  if (cachedDatabaseId !== null) return cachedDatabaseId;
  const fromEnv = (process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || "").trim();
  if (fromEnv) {
    cachedDatabaseId = fromEnv;
    return cachedDatabaseId;
  }
  try {
    const configPath = path2.resolve(process.cwd(), "firebase-applet-config.json");
    const raw = fs3.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw);
    cachedDatabaseId = typeof parsed.firestoreDatabaseId === "string" && parsed.firestoreDatabaseId.trim() ? parsed.firestoreDatabaseId.trim() : DEFAULT_FIRESTORE_DATABASE_ID;
  } catch {
    cachedDatabaseId = DEFAULT_FIRESTORE_DATABASE_ID;
  }
  return cachedDatabaseId;
}
async function fetchGooglePublicCerts() {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL, {
    signal: AbortSignal.timeout(7e3)
  });
  if (!res.ok) {
    throw new Error(`Could not fetch Google certs: HTTP ${res.status}`);
  }
  const certs = await res.json();
  const cacheControl = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(3600, Math.max(60, Number(maxAgeMatch[1]))) : 300;
  cachedCerts = {
    certs,
    expiresAt: now + ttlSec * 1e3
  };
  return certs;
}
function decodeBase64Url(segment) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Buffer.from(padded, "base64");
}
async function verifyFirebaseIdToken(token) {
  if (!token || token.length > 4096) return null;
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header;
  let payload;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]).toString("utf8"));
    payload = JSON.parse(decodeBase64Url(parts[1]).toString("utf8"));
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1e3);
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}` || typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128 || typeof payload.exp !== "number" || payload.exp <= nowSec || typeof payload.iat !== "number" || payload.iat > nowSec + 300) {
    return null;
  }
  try {
    let certs = await fetchGooglePublicCerts();
    let certPem = certs[header.kid];
    if (!certPem) {
      cachedCerts = null;
      certs = await fetchGooglePublicCerts();
      certPem = certs[header.kid];
    }
    if (!certPem) return null;
    const verifier = crypto2.createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = decodeBase64Url(parts[2]);
    if (!verifier.verify(certPem, signature)) {
      return null;
    }
    return {
      uid: payload.sub,
      email: typeof payload.email === "string" ? payload.email.toLowerCase() : "",
      emailVerified: Boolean(payload.email_verified)
    };
  } catch {
    return null;
  }
}
function extractBearerToken(authHeader) {
  if (typeof authHeader !== "string") return "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

// server/telegram/authHelpers.ts
import crypto4 from "crypto";

// server/telegram/subscriptions.ts
import crypto3 from "crypto";

// server/telegram/receiptStore.ts
import { Timestamp } from "firebase-admin/firestore";

// src/lib/firebase-admin.ts
import fs4 from "fs";
import path3 from "path";
import {
  cert,
  getApp,
  getApps,
  initializeApp
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
var DEFAULT_FIRESTORE_DATABASE_ID2 = "ai-studio-c3465440-5192-48d1-8068-a2c48142d709";
function readLocalAppletConfig() {
  try {
    const configPath = path3.resolve(process.cwd(), "firebase-applet-config.json");
    if (!fs4.existsSync(configPath)) return {};
    const parsed = JSON.parse(fs4.readFileSync(configPath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function parseServiceAccountFromEnv() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_KEY || "").trim();
  if (!raw) return null;
  try {
    const jsonText = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.privateKey === "string") {
      parsed.privateKey = parsed.privateKey.replace(/\\n/g, "\n");
    } else if (typeof parsed.private_key === "string") {
      parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
    }
    return parsed;
  } catch (err) {
    console.error("[firebase-admin] Failed to parse service account JSON from env:", err);
    return null;
  }
}
var localConfig = readLocalAppletConfig();
var serviceAccount = parseServiceAccountFromEnv();
function resolveFirebaseProjectId() {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "").trim();
  if (fromEnv) return fromEnv;
  const saProjectId = serviceAccount && typeof serviceAccount.project_id === "string" ? String(serviceAccount.project_id).trim() : serviceAccount?.projectId?.trim() || "";
  if (saProjectId) return saProjectId;
  return typeof localConfig.projectId === "string" && localConfig.projectId.trim() ? localConfig.projectId.trim() : void 0;
}
function resolveFirebaseDatabaseId() {
  const fromEnv = (process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || "").trim();
  if (fromEnv) return fromEnv;
  if (typeof localConfig.firestoreDatabaseId === "string" && localConfig.firestoreDatabaseId.trim()) {
    return localConfig.firestoreDatabaseId.trim();
  }
  return DEFAULT_FIRESTORE_DATABASE_ID2;
}
var firebaseProjectId = resolveFirebaseProjectId();
var firebaseDatabaseId = resolveFirebaseDatabaseId();
var hasExplicitAdminCredentials = Boolean(
  serviceAccount || (process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim()
);
function initAdminApp() {
  if (getApps().length > 0) return getApp();
  const options = {};
  if (firebaseProjectId) options.projectId = firebaseProjectId;
  if (serviceAccount) options.credential = cert(serviceAccount);
  return Object.keys(options).length > 0 ? initializeApp(options) : initializeApp();
}
var adminApp = initAdminApp();
var adminAuth = getAuth(adminApp);
function initAdminFirestore() {
  return firebaseDatabaseId && firebaseDatabaseId !== "(default)" ? getFirestore(adminApp, firebaseDatabaseId) : getFirestore(adminApp);
}
var adminDb = initAdminFirestore();

// server/telegram/receiptStore.ts
var PAYMENT_RECEIPTS_COLLECTION = "paymentReceipts";
function sanitizeReceiptDocId(raw) {
  const cleaned = String(raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned || `rcpt_${Date.now()}`;
}
function buildTelegramReceiptFileUrl(fileId) {
  const clean = String(fileId || "").trim();
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(clean)) return "";
  return `/api/telegram/file?file_id=${encodeURIComponent(clean)}`;
}
function getErrCode(err) {
  if (err && typeof err === "object" && "code" in err) {
    return String(err.code ?? "");
  }
  return "";
}
function getErrMessage(err) {
  return err instanceof Error ? err.message : String(err);
}
async function savePaymentReceiptToFirestore(input) {
  const docId = sanitizeReceiptDocId(input.id || input.userId || input.telegramId);
  const nowMs = typeof input.updatedAtMs === "number" && Number.isFinite(input.updatedAtMs) ? input.updatedAtMs : Date.now();
  const createdMs = typeof input.createdAtMs === "number" && Number.isFinite(input.createdAtMs) ? input.createdAtMs : nowMs;
  const safeFileId = String(input.fileId || "").trim().slice(0, 200);
  const receiptUrl = buildTelegramReceiptFileUrl(safeFileId);
  const safeDays = Math.max(0, Math.min(3650, Math.floor(Number(input.days) || 0)));
  const safeAmount = Math.max(0, Math.min(1e8, Math.floor(Number(input.amount) || 0)));
  const payload = {
    id: docId,
    userId: String(input.userId || input.telegramId).trim().slice(0, 128),
    telegramId: String(input.telegramId || "").trim().slice(0, 64),
    siteUserId: String(input.siteUserId || "").trim().slice(0, 128),
    fullName: String(input.fullName || "Foydalanuvchi").trim().slice(0, 100),
    username: String(input.username || "").trim().replace(/^@+/, "").slice(0, 60),
    contact: String(input.contact || "").trim().slice(0, 80),
    tariff: input.tariff,
    plan: input.tariff,
    days: safeDays,
    amount: safeAmount,
    amountUzs: safeAmount,
    status: input.status,
    fileId: safeFileId,
    receiptUrl,
    receiptNote: String(input.receiptNote || "").trim().slice(0, 320),
    source: input.source,
    hasInlineImage: Boolean(input.hasInlineImage),
    expiresAt: typeof input.expiresAt === "number" && Number.isFinite(input.expiresAt) ? Math.floor(input.expiresAt) : null,
    createdAt: Timestamp.fromMillis(createdMs),
    updatedAt: Timestamp.fromMillis(nowMs)
  };
  if (input.reviewedBy) {
    payload.reviewedBy = String(input.reviewedBy).trim().slice(0, 120);
    payload.reviewedAt = Timestamp.fromMillis(nowMs);
  }
  try {
    await adminDb.collection(PAYMENT_RECEIPTS_COLLECTION).doc(docId).set(payload, { merge: true });
    return { ok: true, id: docId, databaseId: firebaseDatabaseId };
  } catch (err) {
    const code = getErrCode(err);
    const message = getErrMessage(err);
    console.error("[paymentReceipts] Failed to save receipt to Firestore:", {
      projectId: firebaseProjectId || "(unset)",
      databaseId: firebaseDatabaseId,
      hasExplicitAdminCredentials,
      docId,
      telegramId: input.telegramId,
      source: input.source,
      code,
      message
    });
    return { ok: false, id: docId, databaseId: firebaseDatabaseId, code, error: message };
  }
}
async function updatePaymentReceiptStatusInFirestore(opts) {
  const nowTs = Timestamp.fromMillis(Date.now());
  const patch = {
    status: opts.status,
    updatedAt: nowTs,
    reviewedBy: String(opts.reviewedBy || "admin_panel").trim().slice(0, 120),
    reviewedAt: nowTs
  };
  if (opts.tariff) {
    patch.tariff = opts.tariff;
    patch.plan = opts.tariff;
  }
  if (typeof opts.days === "number" && Number.isFinite(opts.days)) {
    patch.days = Math.max(0, Math.min(3650, Math.floor(opts.days)));
  }
  if (typeof opts.amount === "number" && Number.isFinite(opts.amount)) {
    const amt = Math.max(0, Math.min(1e8, Math.floor(opts.amount)));
    patch.amount = amt;
    patch.amountUzs = amt;
  }
  if (opts.expiresAt !== void 0) {
    patch.expiresAt = typeof opts.expiresAt === "number" && Number.isFinite(opts.expiresAt) ? Math.floor(opts.expiresAt) : null;
  }
  const targetIds = new Set(
    opts.docIds.map((id) => String(id || "").trim()).filter(Boolean).map(sanitizeReceiptDocId)
  );
  if (opts.telegramId && /^\d{5,20}$/.test(opts.telegramId.trim())) {
    targetIds.add(sanitizeReceiptDocId(opts.telegramId.trim()));
  }
  try {
    const col = adminDb.collection(PAYMENT_RECEIPTS_COLLECTION);
    if (opts.telegramId && /^\d{5,20}$/.test(opts.telegramId.trim())) {
      const snap = await col.where("telegramId", "==", opts.telegramId.trim()).limit(10).get();
      for (const docSnap of snap.docs) {
        targetIds.add(docSnap.id);
      }
    }
    const existingChecks = await Promise.all(
      Array.from(targetIds).map(async (id) => {
        const ref = col.doc(id);
        const snap = await ref.get();
        return snap.exists ? ref : null;
      })
    );
    const updates = existingChecks.filter((ref) => ref !== null).map((ref) => ref.update(patch));
    await Promise.all(updates);
  } catch (err) {
    console.error("[paymentReceipts] Failed to update receipt status in Firestore:", {
      projectId: firebaseProjectId || "(unset)",
      databaseId: firebaseDatabaseId,
      telegramId: opts.telegramId || "",
      status: opts.status,
      code: getErrCode(err),
      message: getErrMessage(err)
    });
  }
}

// server/telegram/subscriptions.ts
var SHORT_CALLBACK_KEYS = /* @__PURE__ */ new Map();
var DEFAULT_WEB_APP_URL = getDefaultSiteUrl();
function resolveWebAppUrl() {
  return getDefaultSiteUrl();
}
async function resetChatMenuButtonToDefault(botToken, chatId) {
  if (!botToken || !/^\d{5,20}$/.test(chatId)) return;
  await callTelegramApi(botToken, "setChatMenuButton", {
    chat_id: chatId,
    menu_button: { type: "default" }
  }).catch(() => void 0);
}
var PLAN_DAYS_PAID = {
  "30d": 30,
  "90d": 90,
  "180d": 180,
  "365d": 365
};
var PLAN_LABELS_UZ = {
  "30d": "1 oylik obuna (30 kun)",
  "90d": "3 oylik obuna (90 kun, 20% chegirma)",
  "180d": "Imtihongacha to\u2018liq paket (6 oy / 180 kun)",
  "365d": "Yillik \u2014 eng foydali (365 kun)"
};
function formatAmountUzs(amount) {
  return `${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so\u2018m`;
}
function formatDateUz(ts) {
  try {
    return new Date(ts).toLocaleDateString("uz-UZ", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}
function getSubPlanLabel(plan) {
  if (plan === "30d" || plan === "90d" || plan === "180d" || plan === "365d") {
    return PLAN_LABELS_UZ[plan];
  }
  if (plan === "1d") return "1 kunlik obuna (1 kun)";
  return "Obuna";
}
function encodeCallbackUserKey(userId) {
  if (userId.length <= 44 && /^[A-Za-z0-9_-]+$/.test(userId)) {
    return userId;
  }
  const shortKey = `k${crypto3.createHash("sha256").update(userId).digest("hex").slice(0, 12)}`;
  SHORT_CALLBACK_KEYS.set(shortKey, userId);
  return shortKey;
}
async function activateApprovedSubscription(state, userId, days, approvedBy, botToken, webAppUrlOverride) {
  const appr = state.pendingApprovals[userId];
  const link = state.telegramLinks[userId];
  const directSub = state.subscribers[userId];
  const linkedSubs = Object.values(state.subscribers).filter((s) => s.siteUserId === userId);
  const latestLinkedSub = linkedSubs.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const rawTgId = appr?.telegramChatId || link?.telegramChatId || (directSub && !isGeneratedWebReferenceId(directSub.telegramId) ? directSub.telegramId : "") || (latestLinkedSub && !isGeneratedWebReferenceId(latestLinkedSub.telegramId) ? latestLinkedSub.telegramId : "");
  const tgId = /^\d{5,20}$/.test(rawTgId) && !isGeneratedWebReferenceId(rawTgId) ? rawTgId : "";
  if (!appr && !link && !directSub && linkedSubs.length === 0) return null;
  const now = Date.now();
  const plan = days === 365 ? "365d" : days === 180 ? "180d" : days === 90 ? "90d" : "30d";
  const refSub = directSub || latestLinkedSub;
  const existingEnd = appr?.subscriptionEndDate && appr.subscriptionEndDate > now ? appr.subscriptionEndDate : refSub?.expiresAt && refSub.expiresAt > now ? refSub.expiresAt : now;
  const subscriptionEndDate = existingEnd + days * 24 * 60 * 60 * 1e3;
  const updated = {
    userId,
    telegramChatId: tgId,
    fullName: appr?.fullName || link?.fullName || refSub?.fullName || `Foydalanuvchi ${userId.slice(-4)}`,
    username: appr?.username || link?.username || refSub?.username || "",
    plan,
    days,
    amountUzs: PLAN_PRICES[plan],
    status: "approved",
    isPremium: true,
    subscriptionEndDate,
    receiptFileId: appr?.receiptFileId || refSub?.receiptFileId,
    receiptNote: appr?.receiptNote || refSub?.receiptNote || `${days} kunlik obuna tasdiqlandi`,
    approvedAt: now,
    approvedBy,
    createdAt: appr?.createdAt || refSub?.createdAt || now,
    updatedAt: now
  };
  state.pendingApprovals[userId] = updated;
  const sharedAccessCode = (tgId ? state.subscribers[tgId]?.accessCode : "") || refSub?.accessCode || generateAccessCode();
  for (const linked of linkedSubs) {
    linked.plan = plan;
    linked.status = "active";
    linked.amountUzs = PLAN_PRICES[plan];
    linked.expiresAt = subscriptionEndDate;
    linked.accessCode = linked.accessCode || sharedAccessCode;
    linked.updatedAt = now;
  }
  if (tgId) {
    const existingSub = state.subscribers[tgId];
    state.subscribers[tgId] = {
      telegramId: tgId,
      fullName: updated.fullName,
      username: updated.username,
      plan,
      status: "active",
      amountUzs: PLAN_PRICES[plan],
      createdAt: existingSub?.createdAt || now,
      updatedAt: now,
      expiresAt: subscriptionEndDate,
      accessCode: existingSub?.accessCode || sharedAccessCode,
      deviceLabel: existingSub?.deviceLabel || "",
      receiptNote: updated.receiptNote || "Tasdiqlandi",
      receiptFileId: updated.receiptFileId || existingSub?.receiptFileId,
      receiptImageDataUrl: existingSub?.receiptImageDataUrl || refSub?.receiptImageDataUrl,
      source: existingSub?.source || refSub?.source || "telegram",
      contact: existingSub?.contact || refSub?.contact,
      siteUserId: userId,
      discountEligible: false
    };
  }
  flushPersistAdminState();
  await updatePaymentReceiptStatusInFirestore({
    docIds: [userId, tgId].filter(Boolean),
    telegramId: tgId || void 0,
    status: "approved",
    tariff: plan,
    days,
    amount: PLAN_PRICES[plan],
    expiresAt: subscriptionEndDate,
    reviewedBy: approvedBy
  });
  if (botToken && tgId) {
    const envAppUrl = (process.env.APP_URL || "").trim();
    const baseTargetUrl = envAppUrl.startsWith("https://") ? envAppUrl.replace(/\/+$/, "") : webAppUrlOverride && webAppUrlOverride.startsWith("https://") ? webAppUrlOverride.replace(/\/+$/, "") : resolveWebAppUrl();
    const targetUrl = buildTelegramWebAppLaunchUrl(baseTargetUrl, tgId, subscriptionEndDate, {
      proGrant: true,
      displayName: updated.fullName,
      botToken
    });
    await resetChatMenuButtonToDefault(botToken, tgId);
    await callTelegramApi(botToken, "sendMessage", {
      chat_id: tgId,
      text: `Tabriklaymiz! Obunangiz muvaffaqiyatli faollashtirildi. Saytga kirib barcha testlardan foydalanishingiz mumkin!

Amal qilish muddati: ${formatDateUz(subscriptionEndDate)} gacha.`,
      reply_markup: {
        inline_keyboard: [[{ text: "\u{1F680} Testlarni boshlash", web_app: { url: targetUrl } }]]
      }
    }).catch(() => void 0);
  }
  return updated;
}
async function sendTelegramPhotoFromDataUrl(botToken, chatId, dataUrl, caption, replyMarkup) {
  if (!botToken || !chatId || !dataUrl) return { ok: false, description: "Missing arguments" };
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return { ok: false, description: "Unsupported image format" };
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    return { ok: false, description: "Image size out of range" };
  }
  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("photo", new Blob([buffer], { type: mimeType }), `receipt.${ext}`);
  form.append("caption", caption.slice(0, 1e3));
  if (replyMarkup) {
    form.append("reply_markup", JSON.stringify(replyMarkup));
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(12e3)
    });
    const json = await res.json().catch(() => null);
    return { ok: Boolean(res.ok && json?.ok), description: json?.description };
  } catch (err) {
    return { ok: false, description: err instanceof Error ? err.message : "Network error" };
  }
}
async function forwardWebReceiptToSubBot(opts) {
  const separateToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || "").trim();
  const botToken = separateToken || (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const usedSeparateSubBot = Boolean(separateToken);
  const now = Date.now();
  const paidPlan = opts.plan === "90d" || opts.plan === "180d" || opts.plan === "365d" ? opts.plan : "30d";
  const days = PLAN_DAYS_PAID[paidPlan];
  const approvalKey = opts.siteUserId || opts.referenceId;
  const prevAppr = opts.state.pendingApprovals[approvalKey];
  const existingSub = opts.state.subscribers[opts.referenceId];
  const linkedTgId = opts.siteUserId ? opts.state.telegramLinks[opts.siteUserId]?.telegramChatId || "" : "";
  const hasRealTelegramId = /^\d{5,20}$/.test(opts.referenceId) && !isGeneratedWebReferenceId(opts.referenceId);
  opts.state.pendingApprovals[approvalKey] = {
    userId: approvalKey,
    telegramChatId: hasRealTelegramId ? opts.referenceId : prevAppr?.telegramChatId || linkedTgId || "",
    fullName: opts.fullName,
    username: opts.username || prevAppr?.username || "",
    plan: paidPlan,
    days,
    amountUzs: opts.amountUzs,
    status: "pending",
    isPremium: Boolean(
      prevAppr?.isPremium && prevAppr.subscriptionEndDate && prevAppr.subscriptionEndDate > now
    ),
    subscriptionEndDate: prevAppr?.subscriptionEndDate ?? existingSub?.expiresAt ?? null,
    receiptFileId: prevAppr?.receiptFileId || existingSub?.receiptFileId,
    receiptNote: opts.note || `Sayt orqali chek yuborildi (${PLAN_DAYS[opts.plan] || days} kunlik)${opts.contact ? ` \xB7 Aloqa: ${opts.contact}` : ""}`,
    createdAt: prevAppr?.createdAt || now,
    updatedAt: now
  };
  schedulePersistAdminState();
  await savePaymentReceiptToFirestore({
    id: approvalKey,
    userId: approvalKey,
    telegramId: hasRealTelegramId ? opts.referenceId : prevAppr?.telegramChatId || linkedTgId || opts.referenceId,
    siteUserId: opts.siteUserId,
    fullName: opts.fullName,
    username: opts.username || prevAppr?.username || "",
    contact: opts.contact,
    tariff: opts.plan,
    days,
    amount: opts.amountUzs,
    status: "pending",
    fileId: prevAppr?.receiptFileId || existingSub?.receiptFileId || "",
    receiptNote: opts.state.pendingApprovals[approvalKey].receiptNote || "",
    source: "web",
    hasInlineImage: Boolean(opts.receiptImageDataUrl),
    expiresAt: opts.state.pendingApprovals[approvalKey].subscriptionEndDate ?? null,
    createdAtMs: prevAppr?.createdAt || now,
    updatedAtMs: now
  });
  if (!botToken) {
    console.warn("Web receipt saved, but neither TELEGRAM_SUB_BOT_TOKEN nor TELEGRAM_BOT_TOKEN is configured.");
    flushPersistAdminState();
    return { deliveredAdmins: 0, usedSeparateSubBot };
  }
  const adminIds = getAdminIdList(opts.state);
  if (adminIds.length === 0) {
    console.warn("Web receipt saved, but no admin Telegram IDs are configured (TELEGRAM_ADMIN_IDS / botConfig.adminTelegramIds).");
    flushPersistAdminState();
    return { deliveredAdmins: 0, usedSeparateSubBot };
  }
  const contactLine = opts.contact || (opts.username ? `@${opts.username}` : "kiritilmagan");
  const captionLines = [
    "\u{1F9FE} Yangi to\u2018lov cheki (sayt orqali)!",
    `\u{1F464} Foydalanuvchi: ${opts.fullName}${opts.username ? ` (@${opts.username})` : ""}`,
    `\u{1F4DE} Aloqa: ${contactLine}`,
    ...opts.siteUserId ? [`\u{1F517} Sayt User ID: ${opts.siteUserId}`] : [],
    `\u{1F194} Chek ID: ${opts.referenceId}`,
    `\u{1F4E6} Tarif: ${getSubPlanLabel(opts.plan)} \u2014 ${formatAmountUzs(opts.amountUzs)}`,
    ...opts.note ? [`\u{1F4AC} Izoh: ${opts.note}`] : []
  ];
  const caption = captionLines.join("\n").slice(0, 1e3);
  const callbackKey = encodeCallbackUserKey(approvalKey);
  const replyMarkup = {
    inline_keyboard: [
      [
        { text: "\u2705 Tasdiqlash", callback_data: `approve_${callbackKey}_${days}` },
        { text: "\u274C Rad etish", callback_data: `reject_${callbackKey}` }
      ]
    ]
  };
  let deliveredAdmins = 0;
  for (const aid of adminIds) {
    let sent = false;
    if (opts.receiptImageDataUrl) {
      const photoRes = await sendTelegramPhotoFromDataUrl(
        botToken,
        aid,
        opts.receiptImageDataUrl,
        caption,
        replyMarkup
      );
      sent = photoRes.ok;
      if (!sent) {
        console.warn(`Failed to send web receipt photo to admin ${aid}:`, photoRes.description || "unknown error");
      }
    }
    if (!sent) {
      const msgRes = await callTelegramApi(botToken, "sendMessage", {
        chat_id: aid,
        text: caption,
        reply_markup: replyMarkup
      }).catch((err) => ({
        ok: false,
        status: 0,
        description: err instanceof Error ? err.message : "network error"
      }));
      sent = Boolean(msgRes.ok);
      if (!sent) {
        console.warn(`Failed to send web receipt message to admin ${aid}:`, msgRes.description || `HTTP ${msgRes.status}`);
      }
    }
    if (sent) deliveredAdmins += 1;
  }
  flushPersistAdminState();
  return { deliveredAdmins, usedSeparateSubBot };
}
async function rejectPendingSubscription(state, userId, rejectedBy, botToken) {
  const appr = state.pendingApprovals[userId];
  const link = state.telegramLinks[userId];
  const directSub = state.subscribers[userId];
  const linkedSubs = Object.values(state.subscribers).filter((s) => s.siteUserId === userId);
  const latestLinkedSub = linkedSubs.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const rawTgId = appr?.telegramChatId || link?.telegramChatId || (directSub && !isGeneratedWebReferenceId(directSub.telegramId) ? directSub.telegramId : "") || (latestLinkedSub && !isGeneratedWebReferenceId(latestLinkedSub.telegramId) ? latestLinkedSub.telegramId : "");
  const tgId = /^\d{5,20}$/.test(rawTgId) && !isGeneratedWebReferenceId(rawTgId) ? rawTgId : "";
  if (!appr && !link && !directSub && linkedSubs.length === 0) return null;
  const refSub = directSub || latestLinkedSub;
  const now = Date.now();
  const updated = {
    userId,
    telegramChatId: tgId,
    fullName: appr?.fullName || link?.fullName || refSub?.fullName || `Foydalanuvchi ${userId.slice(-4)}`,
    username: appr?.username || link?.username || refSub?.username || "",
    plan: appr?.plan || "30d",
    days: appr?.days || 30,
    amountUzs: appr?.amountUzs || PLAN_PRICES["30d"],
    status: "rejected",
    isPremium: false,
    subscriptionEndDate: null,
    receiptFileId: appr?.receiptFileId || refSub?.receiptFileId,
    receiptNote: appr?.receiptNote || refSub?.receiptNote,
    approvedAt: now,
    approvedBy: rejectedBy,
    createdAt: appr?.createdAt || refSub?.createdAt || now,
    updatedAt: now
  };
  state.pendingApprovals[userId] = updated;
  for (const linked of linkedSubs) {
    linked.status = "expired";
    linked.updatedAt = now;
  }
  if (tgId && state.subscribers[tgId]) {
    state.subscribers[tgId].status = "expired";
    state.subscribers[tgId].updatedAt = now;
  }
  schedulePersistAdminState();
  await updatePaymentReceiptStatusInFirestore({
    docIds: [userId, tgId].filter(Boolean),
    telegramId: tgId || void 0,
    status: "rejected",
    expiresAt: null,
    reviewedBy: rejectedBy
  });
  if (botToken && tgId) {
    await callTelegramApi(botToken, "sendMessage", {
      chat_id: tgId,
      text: "Kechirasiz, yuborilgan to\u2018lov chekini tasdiqlab bo\u2018lmadi. Iltimos, aniqroq skrinshot yuboring yoki administrator bilan bog\u2018laning."
    }).catch(() => void 0);
  }
  return updated;
}

// server/telegram/authHelpers.ts
var TELEGRAM_LOGIN_TTL_MS = 10 * 60 * 1e3;
var CODE_FAIL_WINDOW_MS = 15 * 60 * 1e3;
function getConfiguredTelegramTokens() {
  return [
    (process.env.TELEGRAM_SUB_BOT_TOKEN || "").trim(),
    (process.env.TELEGRAM_BOT_TOKEN || "").trim()
  ].filter((t, i, arr) => t.length > 0 && arr.indexOf(t) === i);
}
function createTelegramLaunchToken(telegramId, expiresAt, botTokens = getConfiguredTelegramTokens(), opts) {
  const tgId = String(telegramId || "").replace(/[^\d]/g, "");
  if (!/^\d{5,20}$/.test(tgId) || botTokens.length === 0) return "";
  const nowSec = Math.floor(Date.now() / 1e3);
  const maxExpSec = nowSec + 366 * 86400;
  const subExpSec = typeof expiresAt === "number" && Number.isFinite(expiresAt) && expiresAt > Date.now() ? Math.ceil(expiresAt / 1e3) : maxExpSec;
  const exp = Math.min(maxExpSec, Math.max(nowSec + 3600, subExpSec));
  const payload = { tgId, iat: nowSec, exp };
  if (opts?.proGrant) {
    payload.proGrant = 1;
    if (expiresAt === null) payload.unlimited = 1;
  }
  const cleanName = sanitizeString(opts?.displayName || "", 60);
  if (cleanName) payload.name = cleanName;
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const secretKey = crypto4.createHmac("sha256", "TgLaunchToken").update(botTokens[0]).digest();
  const sigHex = crypto4.createHmac("sha256", secretKey).update(payloadB64).digest("hex");
  return `${payloadB64}.${sigHex}`;
}
function buildTelegramWebAppLaunchUrl(baseUrl, telegramId, expiresAt, opts) {
  const preferredTokens = opts?.botToken ? [opts.botToken, ...getConfiguredTelegramTokens().filter((t) => t !== opts.botToken)] : void 0;
  const token = createTelegramLaunchToken(telegramId, expiresAt, preferredTokens, opts);
  if (!token) return baseUrl;
  try {
    const u = new URL(baseUrl);
    u.searchParams.set("tgLaunch", token);
    return u.toString();
  } catch {
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}tgLaunch=${encodeURIComponent(token)}`;
  }
}

// server/telegram/adminRoutes.ts
import crypto5 from "crypto";

// src/lib/adminConfig.ts
var PRIMARY_ADMIN_EMAILS = [
  "azamat19882503@gmail.com",
  "sarvinoz19941403@gmail.com"
];
var PRIMARY_ADMIN_EMAIL = PRIMARY_ADMIN_EMAILS[0];

// server/adminAuth.ts
var ADMIN_DOC_CACHE_TTL_MS = 5 * 60 * 1e3;
var adminDocCache = /* @__PURE__ */ new Map();
function getEnvAdminEmails() {
  const extra = (process.env.ADMIN_EMAILS || "").trim();
  if (!extra) return [];
  const emails = /* @__PURE__ */ new Set();
  for (const part of extra.split(/[,\s]+/)) {
    const cleaned = part.trim().toLowerCase();
    if (cleaned && cleaned.includes("@")) {
      emails.add(cleaned);
    }
  }
  return Array.from(emails);
}
function getPrimaryAdminEmailSet() {
  return new Set(PRIMARY_ADMIN_EMAILS.map((e) => e.toLowerCase()));
}
async function hasFirestoreAdminDoc(uid, bearerToken) {
  if (!uid || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false;
  const now = Date.now();
  const cached = adminDocCache.get(uid);
  if (cached && cached.expiresAt > now) {
    return cached.allowed;
  }
  const projectId = getFirebaseProjectId();
  if (!projectId) return false;
  const dbId = getFirebaseDatabaseId() || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(uid)}`;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${bearerToken}`
      },
      signal: AbortSignal.timeout(5e3)
    });
    const allowed = res.ok;
    if (adminDocCache.size > 500) {
      for (const [k, v] of adminDocCache) {
        if (v.expiresAt <= now) adminDocCache.delete(k);
      }
    }
    adminDocCache.set(uid, { allowed, expiresAt: now + ADMIN_DOC_CACHE_TTL_MS });
    return allowed;
  } catch {
    return false;
  }
}
async function requireAdminAuth(req, res, next) {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    res.status(503).json({
      error: "Serverda administrator autentifikatsiyasi sozlanmagan (FIREBASE_PROJECT_ID).",
      code: "AUTH_NOT_CONFIGURED"
    });
    return;
  }
  const bearer = extractBearerToken(req.headers.authorization);
  if (!bearer) {
    res.status(401).json({
      error: "Administrator sifatida tizimga kirish talab qilinadi.",
      code: "ADMIN_AUTH_REQUIRED"
    });
    return;
  }
  const verified = await verifyFirebaseIdToken(bearer);
  if (!verified) {
    res.status(401).json({
      error: "Sessiya muddati tugagan yoki token yaroqsiz. Qaytadan kiring.",
      code: "INVALID_ADMIN_TOKEN"
    });
    return;
  }
  if (!verified.emailVerified) {
    res.status(403).json({
      error: "Administrator email manzili tasdiqlanmagan.",
      code: "EMAIL_NOT_VERIFIED"
    });
    return;
  }
  const emailLower = verified.email.trim().toLowerCase();
  const isPrimaryAdmin = emailLower.length > 0 && getPrimaryAdminEmailSet().has(emailLower);
  if (isPrimaryAdmin) {
    req.adminUser = verified;
    req.adminRoleSource = "primary";
    next();
    return;
  }
  const isDynamicAdmin = await hasFirestoreAdminDoc(verified.uid, bearer);
  if (isDynamicAdmin) {
    req.adminUser = verified;
    req.adminRoleSource = "firestore_doc";
    next();
    return;
  }
  const isEnvAdmin = emailLower.length > 0 && getEnvAdminEmails().includes(emailLower);
  if (isEnvAdmin) {
    req.adminUser = verified;
    req.adminRoleSource = "env";
    next();
    return;
  }
  res.status(403).json({
    error: "Bu amal faqat tasdiqlangan administratorlar uchun ruxsat etilgan.",
    code: "ADMIN_FORBIDDEN"
  });
}

// server/telegram/fileProxy.ts
var FILE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
var FILE_PATH_RE = /^[A-Za-z0-9_./-]{1,200}$/;
var MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
var ALLOWED_EXT_MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf"
};
async function handleTelegramFileProxy(req, res) {
  const rawFileId = typeof req.params.fileId === "string" && req.params.fileId.trim() ? req.params.fileId : typeof req.query.file_id === "string" ? req.query.file_id : "";
  const fileId = sanitizeString(rawFileId, 200);
  if (!FILE_ID_RE.test(fileId)) {
    return res.status(400).json({ error: "Noto\u2018g\u2018ri fayl ID." });
  }
  const tokens = [
    (process.env.TELEGRAM_SUB_BOT_TOKEN || "").trim(),
    (process.env.TELEGRAM_BOT_TOKEN || "").trim()
  ].filter((t, i, arr) => t.length > 0 && arr.indexOf(t) === i);
  if (tokens.length === 0) {
    console.error("[telegram/file] Neither TELEGRAM_SUB_BOT_TOKEN nor TELEGRAM_BOT_TOKEN is configured.");
    return res.status(503).json({ error: "Telegram bot token sozlanmagan." });
  }
  let lastReason = "";
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const info = await callTelegramApi(token, "getFile", { file_id: fileId }).catch((err) => ({
      ok: false,
      status: 500,
      description: err instanceof Error ? err.message : "Network error",
      result: void 0
    }));
    const rawPath = info.ok && info.result && typeof info.result === "object" ? String(info.result.file_path || "") : "";
    if (!rawPath || rawPath.includes("..") || rawPath.startsWith("/") || !FILE_PATH_RE.test(rawPath)) {
      lastReason = info.description || `getFile HTTP ${info.status}`;
      continue;
    }
    const ext = rawPath.split(".").pop()?.toLowerCase() || "";
    const safeMime = ALLOWED_EXT_MIME[ext];
    if (!safeMime) {
      return res.status(415).json({ error: "Qo\u2018llab-quvvatlanmaydigan fayl formati." });
    }
    try {
      const fileUrl = `https://api.telegram.org/file/bot${token}/${rawPath}`;
      const fileRes = await fetch(fileUrl, {
        signal: AbortSignal.timeout(1e4)
      });
      if (!fileRes.ok) {
        lastReason = `download HTTP ${fileRes.status}`;
        continue;
      }
      const arrBuf = await fileRes.arrayBuffer();
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_RECEIPT_BYTES) {
        return res.status(413).json({ error: "Chek fayli hajmi juda katta." });
      }
      res.setHeader("Content-Type", safeMime);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=300");
      return res.send(Buffer.from(arrBuf));
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "Download error";
      continue;
    }
  }
  console.error("[telegram/file] Could not fetch receipt file from Telegram:", {
    fileIdPrefix: fileId.slice(0, 12),
    tokensTried: tokens.length,
    lastReason
  });
  return res.status(404).json({
    error: "Telegramdan chek rasmini yuklab bo\u2018lmadi (fayl eskirgan yoki bot tokeni mos emas)."
  });
}

// server/telegram/adminRoutes.ts
var INACTIVE_THRESHOLD_MS = 48 * 60 * 60 * 1e3;
var REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1e3;
var lastInactiveReminderSentMap = /* @__PURE__ */ new Map();
function parseActivityTimestampMs(lastActiveDate, lastSessionDate) {
  const parseOne = (val) => {
    if (typeof val !== "string") return 0;
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed2 = Date.parse(`${trimmed}T23:59:59Z`);
      return Number.isFinite(parsed2) ? parsed2 : 0;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const activeMs = parseOne(lastActiveDate);
  if (activeMs > 0) return activeMs;
  return parseOne(lastSessionDate);
}
function registerTelegramAdminRoutes(app2) {
  app2.use(
    "/api/admin/telegram-remind",
    createRateLimiter(
      10,
      6e4,
      "Telegram xabarlari limiti tugadi. 1 daqiqadan keyin qayta urinib ko\u2018ring."
    )
  );
  app2.use(
    "/api/admin/telegram/remind-inactive",
    createRateLimiter(
      6,
      6e4,
      "Faol bo\u2018lmagan o\u2018quvchilarga eslatma limiti tugadi. 1 daqiqadan keyin qayta urinib ko\u2018ring."
    )
  );
  app2.use(
    "/api/admin/telegram",
    createRateLimiter(30, 6e4, "Telegram so\u2018rovlari limiti tugadi. 1 daqiqadan keyin qayta urinib ko\u2018ring.")
  );
  app2.use("/api/admin/telegram-remind", requireAdminAuth);
  app2.use("/api/admin/telegram", requireAdminAuth);
  app2.post("/api/admin/telegram-remind", async (req, res) => {
    try {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      if (!botToken) {
        return res.status(503).json({
          error: `TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. ${getDefaultBotUsername()} orqali avtomatik xabar yuborish uchun tokenni Environment/Secrets bo\u2018limiga qo\u2018shing.`
        });
      }
      const rawMessage = sanitizeString(req.body?.message, 1e3);
      if (rawMessage.length < 10) {
        return res.status(400).json({ error: "Xabar matni kamida 10 ta belgidan iborat bo\u2018lishi kerak." });
      }
      const rawRecipients = Array.isArray(req.body?.recipients) ? req.body.recipients.slice(0, 200) : [];
      const recipients = rawRecipients.map((r) => ({
        chatId: typeof r?.chatId === "string" || typeof r?.chatId === "number" ? String(r.chatId).trim() : "",
        name: sanitizeString(typeof r?.name === "string" ? r.name : "", 80)
      })).filter((r) => /^-?\d{5,20}$/.test(r.chatId));
      if (recipients.length === 0) {
        return res.status(400).json({
          error: "Telegram ulangan (telegramChatId mavjud) bepul foydalanuvchilar topilmadi."
        });
      }
      let sent = 0;
      let failed = 0;
      const errors = [];
      const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;
      for (const r of recipients) {
        try {
          const personalized = r.name ? rawMessage.replace(/\{ism\}/gi, r.name) : rawMessage.replace(/\{ism\}/gi, "Hurmatli ota-ona");
          const tgRes = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: r.chatId,
              text: personalized,
              disable_web_page_preview: true
            }),
            signal: AbortSignal.timeout(8e3)
          });
          if (tgRes.ok) {
            sent += 1;
          } else {
            failed += 1;
            const errBody = await tgRes.text().catch(() => "");
            if (errors.length < 5) {
              errors.push(`${r.name || r.chatId}: HTTP ${tgRes.status}${errBody ? ` (${errBody.slice(0, 80)})` : ""}`);
            }
          }
        } catch (sendErr) {
          failed += 1;
          if (errors.length < 5) {
            errors.push(`${r.name || r.chatId}: ${sendErr instanceof Error ? sendErr.message : "tarmoq xatosi"}`);
          }
        }
      }
      return res.json({
        sent,
        failed,
        total: recipients.length,
        errors
      });
    } catch (err) {
      console.error("/api/admin/telegram-remind error:", err);
      return res.status(500).json({ error: "Eslatma yuborishda server xatoligi yuz berdi." });
    }
  });
  app2.post("/api/admin/telegram/config", (req, res) => {
    const state = loadAdminState();
    const b = req.body || {};
    if (typeof b.botUsername === "string") {
      state.botConfig.botUsername = sanitizeString(b.botUsername, 50);
    }
    if (typeof b.subBotUsername === "string") {
      state.botConfig.subBotUsername = sanitizeString(b.subBotUsername, 50);
    }
    if (typeof b.channelUsername === "string") {
      state.botConfig.channelUsername = sanitizeString(b.channelUsername, 64);
    }
    if (typeof b.channelId === "string") {
      state.botConfig.channelId = sanitizeString(b.channelId, 64);
    }
    if (typeof b.cardNumber === "string") {
      state.botConfig.cardNumber = sanitizeString(b.cardNumber.replace(/[^\d\s]/g, ""), 24);
    }
    if (typeof b.cardHolder === "string") {
      state.botConfig.cardHolder = sanitizeString(b.cardHolder, 80);
    }
    if (typeof b.adminTelegramIds === "string") {
      state.botConfig.adminTelegramIds = sanitizeString(b.adminTelegramIds.replace(/[^\d,\s]/g, ""), 200);
    }
    if (typeof b.systemClosed === "boolean") {
      state.botConfig.systemClosed = b.systemClosed;
    }
    if (typeof b.autoCloseDate === "string") {
      state.botConfig.autoCloseDate = sanitizeString(b.autoCloseDate, 20);
    }
    if (typeof b.discountCode === "string") {
      state.botConfig.discountCode = sanitizeString(
        b.discountCode.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
        24
      );
    }
    if (typeof b.discountPercent === "number" && Number.isFinite(b.discountPercent)) {
      const pct = Math.floor(b.discountPercent);
      state.botConfig.discountPercent = pct <= 0 ? 0 : Math.max(5, Math.min(70, pct));
    }
    if (typeof b.dailyQuizTime === "string" && /^\d{2}:\d{2}$/.test(b.dailyQuizTime.trim())) {
      state.botConfig.dailyQuizTime = b.dailyQuizTime.trim();
    }
    schedulePersistAdminState();
    return res.json({ ok: true, config: state.botConfig });
  });
  app2.post("/api/admin/telegram/send-quiz", async (req, res) => {
    try {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      if (!botToken) {
        return res.status(503).json({
          error: "TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. Tokenni Environment/Secrets bo\u2018limiga qo\u2018shing."
        });
      }
      const state = loadAdminState();
      const target = normalizeTelegramTarget(
        sanitizeString(req.body?.chatId, 64) || state.botConfig.channelId || state.botConfig.channelUsername
      );
      if (!target) {
        return res.status(400).json({ error: "Kanal @username yoki chat ID noto\u2018g\u2018ri." });
      }
      const question = sanitizeString(req.body?.question, 290);
      const options = Array.isArray(req.body?.options) ? req.body.options.slice(0, 4).map((o) => sanitizeString(String(o || ""), 95) || "\u2014") : [];
      const correctOptionId = Math.max(0, Math.min(3, Math.floor(Number(req.body?.correctIndex) || 0)));
      const explanation = sanitizeString(req.body?.explanation, 195);
      if (!question || options.length < 2) {
        return res.status(400).json({ error: "Savol matni va kamida 2 ta variant kerak." });
      }
      const result = await callTelegramApi(botToken, "sendPoll", {
        chat_id: target,
        question,
        options,
        type: "quiz",
        correct_option_id: correctOptionId,
        explanation: explanation || void 0,
        is_anonymous: true
      });
      if (!result.ok) {
        return res.status(502).json({
          error: `Telegram xatolik qaytardi: ${result.description || `HTTP ${result.status}`}`
        });
      }
      state.marketingStats.todayQuestionId = sanitizeString(req.body?.questionId, 64);
      state.marketingStats.lastMarketingSentAt = Date.now();
      schedulePersistAdminState();
      return res.json({ ok: true, target });
    } catch (err) {
      console.error("/api/admin/telegram/send-quiz error:", err);
      return res.status(500).json({ error: "Telegram quiz yuborishda xatolik yuz berdi." });
    }
  });
  app2.post("/api/admin/telegram/send-post", async (req, res) => {
    try {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      if (!botToken) {
        return res.status(503).json({
          error: "TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. Tokenni Environment/Secrets bo\u2018limiga qo\u2018shing."
        });
      }
      const state = loadAdminState();
      const target = normalizeTelegramTarget(
        sanitizeString(req.body?.chatId, 64) || state.botConfig.channelId || state.botConfig.channelUsername
      );
      if (!target) {
        return res.status(400).json({ error: "Kanal @username yoki chat ID noto\u2018g\u2018ri." });
      }
      const text2 = sanitizeString(req.body?.text, 3500);
      const imageDataUrl = typeof req.body?.imageDataUrl === "string" ? req.body.imageDataUrl.trim() : "";
      if (!text2 && !imageDataUrl) {
        return res.status(400).json({ error: "Xabar matni yoki rasm yuborilmadi." });
      }
      if (imageDataUrl && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl)) {
        const commaIdx = imageDataUrl.indexOf(",");
        const header = imageDataUrl.slice(0, commaIdx);
        const mime = header.includes("jpeg") ? "image/jpeg" : header.includes("webp") ? "image/webp" : "image/png";
        const ext = mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png";
        const buffer = Buffer.from(imageDataUrl.slice(commaIdx + 1), "base64");
        const form = new FormData();
        form.append("chat_id", target);
        form.append("caption", text2.slice(0, 1e3));
        form.append("photo", new Blob([buffer], { type: mime }), `pm-ustoz-yechim.${ext}`);
        const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(12e3)
        });
        const body = await tgRes.json().catch(() => ({}));
        if (!tgRes.ok || !body.ok) {
          return res.status(502).json({
            error: `Telegram rasm yubormadi: ${body.description || `HTTP ${tgRes.status}`}`
          });
        }
        return res.json({ ok: true, target });
      }
      const result = await callTelegramApi(botToken, "sendMessage", {
        chat_id: target,
        text: text2,
        disable_web_page_preview: true
      });
      if (!result.ok) {
        return res.status(502).json({
          error: `Telegram xatolik qaytardi: ${result.description || `HTTP ${result.status}`}`
        });
      }
      return res.json({ ok: true, target });
    } catch (err) {
      console.error("/api/admin/telegram/send-post error:", err);
      return res.status(500).json({ error: "Telegram post yuborishda xatolik yuz berdi." });
    }
  });
  app2.post("/api/admin/telegram/marketing-send", async (req, res) => {
    try {
      const botToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "").trim();
      if (!botToken) {
        return res.status(503).json({
          error: "Telegram bot token server muhitida sozlanmagan."
        });
      }
      const mode = req.body?.mode === "discount" ? "discount" : "daily_quiz";
      const customText = sanitizeString(req.body?.message, 1200);
      const state = loadAdminState();
      syncExpiredSubscribers(state);
      const now = Date.now();
      const threeDaysMs = 3 * 24 * 60 * 60 * 1e3;
      const recipients = Object.values(state.subscribers).filter((sub) => {
        if (sub.status === "blocked") return false;
        if (mode === "discount") {
          return sub.status !== "active" && now - sub.createdAt >= threeDaysMs;
        }
        return sub.status !== "active";
      });
      const defaultMsg = mode === "discount" ? `Siz uchun maxsus ${state.botConfig.discountPercent}% chegirma! Promo kod: ${state.botConfig.discountCode}
Obunani ${state.botConfig.subBotUsername} orqali rasmiylashtiring.` : `PM-Ustoz: Bugungi bepul mashq savoli tayyor! Tayyorgarlikni hozir boshlang: ${state.botConfig.channelUsername}`;
      const text2 = customText || defaultMsg;
      let sent = 0;
      let failed = 0;
      for (const sub of recipients.slice(0, 150)) {
        const result = await callTelegramApi(botToken, "sendMessage", {
          chat_id: sub.telegramId,
          text: text2,
          disable_web_page_preview: true
        }).catch(() => ({ ok: false }));
        if (result.ok) sent += 1;
        else failed += 1;
      }
      if (mode === "discount") state.marketingStats.discountOffersSent += sent;
      else state.marketingStats.dailyQuizzesSent += sent;
      state.marketingStats.lastMarketingSentAt = Date.now();
      schedulePersistAdminState();
      return res.json({ ok: true, sent, failed, totalTargets: recipients.length });
    } catch (err) {
      console.error("/api/admin/telegram/marketing-send error:", err);
      return res.status(500).json({ error: "Marketing xabarini yuborishda xatolik." });
    }
  });
  app2.post("/api/admin/telegram/remind-inactive", async (req, res) => {
    try {
      const now = Date.now();
      const dryRun = Boolean(req.body?.dryRun);
      const includeSubscribers = req.body?.includeSubscribers !== false;
      const state = loadAdminState();
      syncExpiredSubscribers(state);
      const seenChatIds = /* @__PURE__ */ new Set();
      const eligible = [];
      let skippedActive = 0;
      let skippedCooldown = 0;
      const tryAddCandidate = (rawChatId, rawName, lastActiveMs, createdMs = 0) => {
        const chatId = typeof rawChatId === "string" || typeof rawChatId === "number" ? String(rawChatId).trim() : "";
        if (!/^-?\d{5,20}$/.test(chatId) || seenChatIds.has(chatId)) return;
        seenChatIds.add(chatId);
        const refMs = lastActiveMs > 0 ? lastActiveMs : createdMs;
        if (refMs > 0 && now - refMs < INACTIVE_THRESHOLD_MS) {
          skippedActive += 1;
          return;
        }
        const lastRemindedAt = lastInactiveReminderSentMap.get(chatId) || 0;
        if (lastRemindedAt > 0 && now - lastRemindedAt < REMINDER_COOLDOWN_MS) {
          skippedCooldown += 1;
          return;
        }
        const cleanName = sanitizeString(typeof rawName === "string" ? rawName : "", 60);
        eligible.push({
          chatId,
          name: cleanName || "o'quvchi",
          lastActiveMs: refMs
        });
      };
      const rawRecipients = Array.isArray(req.body?.recipients) ? req.body.recipients.slice(0, 200) : [];
      for (const r of rawRecipients) {
        if (!r || typeof r !== "object") continue;
        const rec = r;
        const lastActiveMs = parseActivityTimestampMs(rec.lastActiveDate, rec.lastSessionDate);
        const createdMs = typeof rec.createdAtMs === "number" && Number.isFinite(rec.createdAtMs) && rec.createdAtMs > 0 ? rec.createdAtMs : 0;
        tryAddCandidate(rec.chatId, rec.name, lastActiveMs, createdMs);
      }
      if (includeSubscribers) {
        for (const sub of Object.values(state.subscribers)) {
          if (sub.status === "blocked") continue;
          const refMs = Math.max(sub.updatedAt || 0, sub.createdAt || 0);
          tryAddCandidate(sub.telegramId, sub.fullName, refMs, sub.createdAt || 0);
        }
      }
      if (dryRun) {
        return res.json({
          ok: true,
          dryRun: true,
          totalEligible: eligible.length,
          skippedActive,
          skippedCooldown,
          preview: eligible.slice(0, 8).map((e) => ({
            name: e.name,
            lastActiveMs: e.lastActiveMs
          })),
          checkedAt: now
        });
      }
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      if (!botToken) {
        return res.status(503).json({
          error: "TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. Eslatma yuborish uchun tokenni Environment/Secrets bo\u2018limiga qo\u2018shing.",
          totalEligible: eligible.length
        });
      }
      if (eligible.length === 0) {
        return res.json({
          ok: true,
          sent: 0,
          failed: 0,
          totalEligible: 0,
          skippedActive,
          skippedCooldown,
          errors: [],
          checkedAt: now
        });
      }
      const resolvedOrigin = resolvePublicOrigin(req);
      const siteUrl = resolvedOrigin || getDefaultSiteUrl();
      let sent = 0;
      let failed = 0;
      const errors = [];
      for (const recipient of eligible.slice(0, 150)) {
        const text2 = `Salom, ${recipient.name}! Bugungi 5 ta qiziqarli mantiq va matematika masalasi seni kutmoqda. Bilimingni mustahkamlash uchun hoziroq boshla!`;
        const isPrivateChat = !recipient.chatId.startsWith("-");
        const button = isPrivateChat ? { text: "\u{1F680} Mashqni boshlash", web_app: { url: siteUrl } } : { text: "\u{1F680} Mashqni boshlash", url: siteUrl };
        const result = await callTelegramApi(botToken, "sendMessage", {
          chat_id: recipient.chatId,
          text: text2,
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [[button]]
          }
        }).catch(() => ({ ok: false, status: 0, description: "Tarmoq xatosi" }));
        if (result.ok) {
          sent += 1;
          lastInactiveReminderSentMap.set(recipient.chatId, Date.now());
        } else {
          failed += 1;
          if (errors.length < 5) {
            errors.push(`${recipient.name}: ${result.description || `HTTP ${result.status}`}`);
          }
        }
      }
      state.marketingStats.lastInactiveReminderAt = Date.now();
      state.marketingStats.lastInactiveReminderCount = sent;
      schedulePersistAdminState();
      return res.json({
        ok: true,
        sent,
        failed,
        totalEligible: eligible.length,
        skippedActive,
        skippedCooldown,
        errors,
        checkedAt: Date.now()
      });
    } catch (err) {
      console.error("/api/admin/telegram/remind-inactive error:", err);
      return res.status(500).json({ error: "Faol bo\u2018lmagan o\u2018quvchilarga eslatma yuborishda server xatoligi." });
    }
  });
  app2.post("/api/admin/telegram/olympiad", async (req, res) => {
    const action = req.body?.action;
    const state = loadAdminState();
    if (action === "toggle") {
      state.olympiad.isOpen = !state.olympiad.isOpen;
      schedulePersistAdminState();
      return res.json({ ok: true, olympiad: state.olympiad });
    }
    if (action === "update_schedule") {
      const label = sanitizeString(req.body?.nextScheduleLabel, 80);
      if (label) state.olympiad.nextScheduleLabel = label;
      const title = sanitizeString(req.body?.title, 100);
      if (title) state.olympiad.title = title;
      schedulePersistAdminState();
      return res.json({ ok: true, olympiad: state.olympiad });
    }
    if (action === "publish_top10") {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      const target = normalizeTelegramTarget(state.botConfig.channelId || state.botConfig.channelUsername);
      if (!botToken || !target) {
        return res.status(400).json({ error: "Bot token yoki kanal manzili sozlanmagan." });
      }
      const top = state.examAttempts.slice().sort((a, b) => b.scorePercent - a.scorePercent || a.durationSeconds - b.durationSeconds).slice(0, 10);
      if (top.length === 0) {
        return res.status(400).json({ error: "Hozircha reyting uchun topshirilgan testlar yo\u2018q." });
      }
      const lines = [
        `${state.olympiad.title} \u2014 Top-10 natijalari`,
        "",
        ...top.map(
          (item, i) => `${i + 1}. ${item.studentName} \u2014 ${item.scorePercent}% (${item.correctCount}/${item.totalQuestions})`
        ),
        "",
        `Keyingi olimpiada: ${state.olympiad.nextScheduleLabel}`
      ];
      const result = await callTelegramApi(botToken, "sendMessage", {
        chat_id: target,
        text: lines.join("\n"),
        disable_web_page_preview: true
      });
      if (!result.ok) {
        return res.status(502).json({ error: `Kanalga chiqarilmadi: ${result.description || "xatolik"}` });
      }
      state.olympiad.lastPublishedAt = Date.now();
      state.olympiad.topParticipants = top.map((t) => ({
        name: t.studentName,
        scorePercent: t.scorePercent,
        correct: t.correctCount,
        total: t.totalQuestions
      }));
      schedulePersistAdminState();
      return res.json({ ok: true, olympiad: state.olympiad });
    }
    return res.status(400).json({ error: "Noto\u2018g\u2018ri amal." });
  });
  app2.post("/api/admin/telegram/drafts/add", (req, res) => {
    const prompt = sanitizeString(req.body?.prompt, 600);
    if (!prompt) return res.status(400).json({ error: "Savol matni bo\u2018sh." });
    const subject = ["matematika", "mantiq", "ingliz_tili"].includes(
      req.body?.subject
    ) ? req.body.subject : "matematika";
    const options = Array.isArray(req.body?.options) && req.body.options.length === 4 ? req.body.options.map((o) => sanitizeString(String(o || ""), 200) || "\u2014") : ["A", "B", "C", "D"];
    const correctIndex = Math.max(0, Math.min(3, Math.floor(Number(req.body?.correctIndex) || 0)));
    const explanation = sanitizeString(req.body?.explanation, 700);
    const state = loadAdminState();
    const draft = {
      id: `drf_${Date.now()}_${crypto5.randomBytes(2).toString("hex")}`,
      source: req.body?.source === "quiz" ? "quiz" : req.body?.source === "photo" ? "photo" : "text",
      prompt,
      options,
      correctIndex,
      explanation,
      subject,
      fromName: sanitizeString(req.body?.fromName, 60) || "Admin",
      createdAt: Date.now()
    };
    state.drafts.push(draft);
    if (state.drafts.length > 200) state.drafts.splice(0, state.drafts.length - 200);
    schedulePersistAdminState();
    return res.json({ ok: true, draft });
  });
  app2.delete("/api/admin/telegram/drafts/:id", (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) return res.status(400).json({ error: "ID noto\u2018g\u2018ri." });
    const state = loadAdminState();
    state.drafts = state.drafts.filter((d) => d.id !== id);
    schedulePersistAdminState();
    return res.json({ ok: true });
  });
  app2.get("/api/admin/telegram/receipt-file/:fileId", (req, res) => {
    void handleTelegramFileProxy(req, res);
  });
  app2.get("/api/telegram/file", requireAdminAuth, (req, res) => {
    void handleTelegramFileProxy(req, res);
  });
  app2.get("/api/admin/telegram/webhook-info", async (_req, res) => {
    const state = loadAdminState();
    const adminIds = getAdminIdList(state);
    const adminToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || "").trim();
    const inspectBot = async (token) => {
      if (!token) return null;
      const r = await callTelegramApi(token, "getWebhookInfo", {}).catch(() => ({
        ok: false,
        status: 500,
        description: "Tarmoq xatosi",
        result: void 0
      }));
      if (!r.ok || !r.result || typeof r.result !== "object") {
        return { ok: false, error: r.description || `HTTP ${r.status}` };
      }
      const info = r.result;
      return {
        ok: true,
        url: typeof info.url === "string" ? info.url : "",
        pendingUpdateCount: Number(info.pending_update_count) || 0,
        lastErrorDate: typeof info.last_error_date === "number" ? info.last_error_date : null,
        lastErrorMessage: typeof info.last_error_message === "string" ? info.last_error_message.slice(0, 200) : ""
      };
    };
    const sameToken = Boolean(adminToken && subToken && adminToken === subToken);
    const [adminBot, subBot] = await Promise.all([
      inspectBot(adminToken),
      sameToken ? Promise.resolve(null) : inspectBot(subToken)
    ]);
    return res.json({
      ok: true,
      storageMode: getAdminStateStorageMode(),
      firebaseProjectId: firebaseProjectId || "",
      firebaseDatabaseId,
      adminCredentialsConfigured: hasExplicitAdminCredentials,
      adminIdsCount: adminIds.length,
      webhookSecretConfigured: Boolean((process.env.TELEGRAM_WEBHOOK_SECRET || "").trim()),
      sharedBotToken: sameToken,
      adminBot,
      subBot: sameToken ? adminBot : subBot
    });
  });
  app2.post("/api/admin/telegram/connect-webhooks", async (req, res) => {
    const origin = resolvePublicOrigin(req);
    if (!origin) {
      return res.status(400).json({
        error: "Ommaviy HTTPS manzil aniqlanmadi. Webhookni ulash uchun saytni deploy qiling yoki APP_URL o\u2018rnating."
      });
    }
    const adminToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || "").trim();
    const sameToken = Boolean(adminToken && subToken && adminToken === subToken);
    const results = {};
    const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
    const commonPayload = {
      allowed_updates: ["message", "callback_query", "poll"],
      ...webhookSecret ? { secret_token: webhookSecret } : {}
    };
    if (sameToken) {
      const targetUrl = `${origin}/api/telegram-webhook`;
      const r = await callTelegramApi(subToken, "setWebhook", {
        url: targetUrl,
        ...commonPayload
      }).catch(() => ({ ok: false, status: 500, description: "Tarmoq xatosi" }));
      if (r.ok) {
        await callTelegramApi(subToken, "setChatMenuButton", {
          menu_button: { type: "default" }
        }).catch(() => void 0);
      }
      const status = {
        ok: r.ok,
        message: r.ok ? `Ulandi (${targetUrl})` : r.description || `Xato (${r.status})`
      };
      results.adminBot = status;
      results.subBot = status;
      return res.json({ ok: true, results });
    }
    if (adminToken) {
      const targetUrl = `${origin}/api/telegram/admin-webhook`;
      const r = await callTelegramApi(adminToken, "setWebhook", {
        url: targetUrl,
        ...commonPayload
      }).catch(() => ({ ok: false, status: 500, description: "Tarmoq xatosi" }));
      if (r.ok) {
        await callTelegramApi(adminToken, "setChatMenuButton", {
          menu_button: { type: "default" }
        }).catch(() => void 0);
      }
      results.adminBot = {
        ok: r.ok,
        message: r.ok ? `Ulandi (${targetUrl})` : r.description || `Xato (${r.status})`
      };
    } else {
      results.adminBot = { ok: false, message: "TELEGRAM_BOT_TOKEN sozlanmagan" };
    }
    if (subToken) {
      const targetUrl = `${origin}/api/telegram-webhook`;
      const r = await callTelegramApi(subToken, "setWebhook", {
        url: targetUrl,
        ...commonPayload
      }).catch(() => ({ ok: false, status: 500, description: "Tarmoq xatosi" }));
      if (r.ok) {
        await callTelegramApi(subToken, "setChatMenuButton", {
          menu_button: { type: "default" }
        }).catch(() => void 0);
      }
      results.subBot = {
        ok: r.ok,
        message: r.ok ? `Ulandi (${targetUrl})` : r.description || `Xato (${r.status})`
      };
    } else {
      results.subBot = { ok: false, message: "TELEGRAM_SUB_BOT_TOKEN sozlanmagan" };
    }
    return res.json({ ok: true, results });
  });
}

// server/adminRoutes.ts
function registerAdminRoutes(app2) {
  app2.use(
    "/api/analytics/track",
    createRateLimiter(120, 6e4, "Juda ko\u2018p tashrif hodisasi yuborildi.")
  );
  app2.use(
    "/api/subscriptions/submit-receipt",
    createRateLimiter(
      8,
      6e4,
      "Juda ko\u2018p chek yuborildi. Iltimos, 1 daqiqadan keyin qayta urinib ko\u2018ring."
    )
  );
  app2.use(
    "/api/subscriptions/validate-promo",
    createRateLimiter(
      15,
      6e4,
      "Juda ko\u2018p promo kod tekshirildi. Iltimos, 1 daqiqadan keyin qayta urinib ko\u2018ring."
    )
  );
  app2.use(
    "/api/admin/exam-attempt",
    createRateLimiter(20, 6e4, "Juda ko\u2018p natija yuborildi. Iltimos, birozdan keyin qayta urinib ko\u2018ring.")
  );
  app2.use(
    "/api/reports",
    createRateLimiter(30, 6e4, "Juda ko\u2018p xabar so\u2018rovi yuborildi. Birozdan keyin qayta urinib ko\u2018ring.")
  );
  app2.use(
    "/api/lms/assignments",
    createRateLimiter(60, 6e4, "Juda ko\u2018p so\u2018rov yuborildi. Birozdan keyin qayta urinib ko\u2018ring.")
  );
  app2.use(
    "/api/olympiad",
    createRateLimiter(60, 6e4, "Juda ko\u2018p so\u2018rov yuborildi. Birozdan keyin qayta urinib ko\u2018ring.")
  );
  app2.post("/api/analytics/track", (req, res) => {
    const visitorId = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, "");
    if (visitorId.length < 4) {
      return res.status(400).json({ error: "visitorId noto\u2018g\u2018ri." });
    }
    const rawPath = sanitizeString(req.body?.path, 80) || "/";
    const safePath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    const label = sanitizeString(req.body?.label, 80) || safePath;
    const device = sanitizeString(req.body?.device, 60) || "Brauzer";
    const displayName = sanitizeString(req.body?.displayName, 80);
    const telegramId = sanitizeString(req.body?.telegramId, 24).replace(/[^\d]/g, "");
    const eventType = ["page", "demo", "exam", "bot", "code"].includes(
      req.body?.eventType
    ) ? req.body.eventType : "page";
    const subStatus = ["guest", "active", "pending", "expired"].includes(
      req.body?.subscriberStatus
    ) ? req.body.subscriberStatus : "guest";
    const state = loadAdminState();
    const now = Date.now();
    state.trafficEvents.push({ ts: now, visitorId, path: safePath, label });
    if (state.trafficEvents.length > 5e3) {
      state.trafficEvents.splice(0, state.trafficEvents.length - 5e3);
    }
    let visitor = state.visitors[visitorId];
    if (!visitor) {
      const shortCode = visitorId.slice(-6).toUpperCase();
      visitor = {
        visitorId,
        displayName: displayName || `Mehmon #${shortCode}`,
        telegramId,
        device,
        subscriberStatus: subStatus,
        firstSeen: now,
        lastSeen: now,
        pagesVisited: {},
        demoCount: 0,
        examCount: 0,
        history: []
      };
      state.visitors[visitorId] = visitor;
    } else {
      visitor.lastSeen = now;
      if (displayName) visitor.displayName = displayName;
      if (telegramId) visitor.telegramId = telegramId;
      if (device) visitor.device = device;
      if (subStatus !== "guest") visitor.subscriberStatus = subStatus;
    }
    if (telegramId && state.subscribers[telegramId]) {
      const sub = state.subscribers[telegramId];
      visitor.subscriberStatus = sub.status === "active" ? "active" : sub.status === "pending" ? "pending" : "expired";
    }
    visitor.pagesVisited[safePath] = (visitor.pagesVisited[safePath] || 0) + 1;
    if (eventType === "demo") visitor.demoCount += 1;
    if (eventType === "exam") visitor.examCount += 1;
    visitor.history.push({ ts: now, path: safePath, label, eventType });
    if (visitor.history.length > 80) {
      visitor.history.splice(0, visitor.history.length - 80);
    }
    const visitorKeys = Object.keys(state.visitors);
    if (visitorKeys.length > 1e3) {
      visitorKeys.sort((a, b) => state.visitors[a].lastSeen - state.visitors[b].lastSeen).slice(0, visitorKeys.length - 1e3).forEach((k) => delete state.visitors[k]);
    }
    schedulePersistAdminState();
    return res.json({ ok: true });
  });
  app2.get("/api/admin/me", requireAdminAuth, (req, res) => {
    const adminUser = req.adminUser;
    if (!adminUser) {
      return res.status(401).json({ ok: false, isAdmin: false });
    }
    const source = req.adminRoleSource || "primary";
    return res.json({
      ok: true,
      isAdmin: true,
      uid: adminUser.uid,
      email: adminUser.email,
      source,
      firestoreAdminReady: source !== "env",
      envAdminEmails: getEnvAdminEmails()
    });
  });
  app2.get("/api/admin/overview", requireAdminAuth, (req, res) => {
    const rawRange = String(req.query.range || "all");
    const range = rawRange === "today" || rawRange === "7d" ? rawRange : "all";
    const state = loadAdminState();
    return res.json(computeOverview(state, range));
  });
  app2.post("/api/admin/exam-attempt", (req, res) => {
    const studentName = sanitizeString(req.body?.studentName, 80) || "Mehmon";
    const visitorId = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, "") || "anon";
    const section = sanitizeString(req.body?.section, 80) || "Sinov imtihoni";
    const grade = sanitizeString(req.body?.grade, 24) || "4-sinf";
    const totalQuestions = Math.max(1, Math.min(200, Math.floor(Number(req.body?.totalQuestions) || 1)));
    const correctCount = Math.max(0, Math.min(totalQuestions, Math.floor(Number(req.body?.correctCount) || 0)));
    const durationSeconds = Math.max(0, Math.min(14400, Math.floor(Number(req.body?.durationSeconds) || 0)));
    const scorePercent = Math.round(correctCount / totalQuestions * 100);
    const isGuest = Boolean(req.body?.isGuest);
    const state = loadAdminState();
    const record = {
      id: `att_${Date.now()}_${crypto6.randomBytes(3).toString("hex")}`,
      visitorId,
      studentName,
      isGuest,
      section,
      grade,
      correctCount,
      totalQuestions,
      scorePercent,
      durationSeconds,
      createdAt: Date.now()
    };
    state.examAttempts.push(record);
    if (state.examAttempts.length > 1e3) {
      state.examAttempts.splice(0, state.examAttempts.length - 1e3);
    }
    if (state.visitors[visitorId]) {
      state.visitors[visitorId].examCount += 1;
      state.visitors[visitorId].lastSeen = record.createdAt;
      state.visitors[visitorId].history.push({
        ts: record.createdAt,
        path: "/imtihon",
        label: `${section} (${correctCount}/${totalQuestions})`,
        eventType: "exam"
      });
    }
    schedulePersistAdminState();
    return res.json({ ok: true, attempt: record });
  });
  app2.delete("/api/admin/exam-attempt/:id", requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: "ID noto\u2018g\u2018ri." });
    }
    const state = loadAdminState();
    const prevLen = state.examAttempts.length;
    state.examAttempts = state.examAttempts.filter((a) => a.id !== id);
    if (state.examAttempts.length !== prevLen) {
      schedulePersistAdminState();
    }
    return res.json({ ok: true, deleted: prevLen - state.examAttempts.length });
  });
  app2.get("/api/subscriptions/config", (_req, res) => {
    const state = loadAdminState();
    const effectiveClosed = isSystemCurrentlyClosed(state.botConfig);
    const hasPromo = Boolean(
      (state.botConfig.discountCode || "").trim() && (state.botConfig.discountPercent || 0) > 0
    );
    return res.json({
      subBotUsername: state.botConfig.subBotUsername || getDefaultSubBotUsername(),
      botUsername: state.botConfig.botUsername || getDefaultBotUsername(),
      channelUsername: state.botConfig.channelUsername || getDefaultChannelUsername(),
      cardNumber: getPaymentCardNumber(state),
      cardHolder: getPaymentCardHolder(state),
      systemClosed: effectiveClosed,
      manualSystemClosed: Boolean(state.botConfig.systemClosed),
      autoCloseDate: state.botConfig.autoCloseDate || "",
      discountAvailable: hasPromo,
      plans: ["30d", "90d", "180d"].map((id) => ({
        id,
        days: PLAN_DAYS[id],
        priceUzs: PLAN_PRICES[id]
      }))
    });
  });
  app2.post("/api/subscriptions/validate-promo", (req, res) => {
    const rawPlan = String(req.body?.plan || "90d");
    if (!["1d", "30d", "90d", "180d", "365d"].includes(rawPlan)) {
      return res.status(400).json({ valid: false, error: "Noto\u2018g\u2018ri tarif tanlandi." });
    }
    const plan = rawPlan;
    const rawCode = sanitizeString(req.body?.code, 32);
    if (!rawCode) {
      return res.status(400).json({ valid: false, error: "Promo kodni kiriting." });
    }
    const state = loadAdminState();
    const result = computePromoDiscount(PLAN_PRICES[plan], rawCode, state.botConfig);
    if (!result.valid) {
      return res.status(400).json({
        valid: false,
        error: "Promo kod noto\u2018g\u2018ri yoki faol emas."
      });
    }
    return res.json({
      ok: true,
      ...result
    });
  });
  app2.post("/api/subscriptions/submit-receipt", async (req, res) => {
    const rawPlan = String(req.body?.plan || "");
    if (!["1d", "30d", "90d", "180d", "365d"].includes(rawPlan)) {
      return res.status(400).json({ error: "Noto\u2018g\u2018ri tarif tanlandi." });
    }
    const plan = rawPlan;
    const fullName = sanitizeString(req.body?.fullName, 80);
    if (fullName.length < 2) {
      return res.status(400).json({ error: "Iltimos, o\u2018quvchi yoki ota-ona ism-familiyasini kiriting." });
    }
    const rawTgId = sanitizeString(req.body?.telegramId, 24).replace(/[^\d]/g, "");
    const username = sanitizeString(req.body?.username, 40).replace(/^@/, "").replace(/[^A-Za-z0-9_]/g, "");
    const contact = sanitizeString(req.body?.contact, 64);
    const note = sanitizeString(req.body?.note, 240);
    const rawReceipt = req.body?.receiptImageDataUrl;
    let receiptImageDataUrl;
    if (rawReceipt !== void 0 && rawReceipt !== null && rawReceipt !== "") {
      if (!isValidReceiptDataUrl(rawReceipt)) {
        return res.status(400).json({
          error: "Chek rasmi noto\u2018g\u2018ri formatda yoki juda katta. JPG, PNG yoki WebP rasm yuklang."
        });
      }
      receiptImageDataUrl = rawReceipt;
    }
    if (!receiptImageDataUrl && !note) {
      return res.status(400).json({
        error: "Iltimos, to\u2018lov cheki skrinshotini yuklang yoki to\u2018lov haqida qisqa izoh qoldiring."
      });
    }
    let verifiedSiteUserId = "";
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (!verified) {
        return res.status(401).json({
          error: "Sessiya muddati tugagan yoki noto\u2018g\u2018ri. Akkauntingizga qaytadan kiring va qayta urinib ko\u2018ring."
        });
      }
      verifiedSiteUserId = verified.uid;
    }
    const state = loadAdminState();
    const rawPromoCode = sanitizeString(req.body?.promoCode, 32);
    const promo = rawPromoCode ? computePromoDiscount(PLAN_PRICES[plan], rawPromoCode, state.botConfig) : null;
    if (rawPromoCode && (!promo || !promo.valid)) {
      return res.status(400).json({
        error: "Kiritilgan promo kod noto\u2018g\u2018ri. Tekshirib qayta urinib ko\u2018ring yoki bo\u2018sh qoldiring."
      });
    }
    const finalAmountUzs = promo && promo.valid ? promo.finalAmountUzs : PLAN_PRICES[plan];
    const promoSuffix = promo && promo.valid ? ` \xB7 Promo: ${promo.code} (-${promo.percent}%)` : "";
    const matchedExisting = /^\d{5,20}$/.test(rawTgId) ? state.subscribers[rawTgId] : void 0;
    const canReuseId = /^\d{5,20}$/.test(rawTgId) && !isGeneratedWebReferenceId(rawTgId) && (!matchedExisting || matchedExisting.status !== "active" && matchedExisting.status !== "blocked" && (!matchedExisting.siteUserId || matchedExisting.siteUserId === verifiedSiteUserId));
    const referenceId = canReuseId ? rawTgId : generateWebReferenceId();
    const now = Date.now();
    const existing = state.subscribers[referenceId];
    const effectiveSiteUserId = verifiedSiteUserId || existing?.siteUserId || void 0;
    const effectiveContact = contact || (!canReuseId && /^\d{5,20}$/.test(rawTgId) ? `TG ID: ${rawTgId}` : existing?.contact || "");
    const effectiveNote = `${note || `Sayt orqali chek yuborildi (${PLAN_DAYS[plan] || ""} kunlik)${effectiveContact ? ` \xB7 Aloqa: ${effectiveContact}` : ""}`}${promoSuffix}`.slice(0, 320);
    const record = {
      telegramId: referenceId,
      fullName,
      username: username || existing?.username || "",
      plan,
      status: "pending",
      amountUzs: finalAmountUzs,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      expiresAt: existing?.expiresAt ?? null,
      accessCode: existing?.accessCode || "",
      deviceLabel: existing?.deviceLabel || "",
      receiptNote: effectiveNote,
      receiptFileId: existing?.receiptFileId,
      receiptImageDataUrl: receiptImageDataUrl || existing?.receiptImageDataUrl,
      source: "web",
      contact: effectiveContact,
      siteUserId: effectiveSiteUserId,
      discountEligible: false
    };
    state.subscribers[referenceId] = record;
    pruneOldReceiptImages(state);
    schedulePersistAdminState();
    const delivery = await forwardWebReceiptToSubBot({
      state,
      referenceId,
      siteUserId: effectiveSiteUserId,
      fullName,
      username,
      contact: effectiveContact,
      plan,
      amountUzs: finalAmountUzs,
      note: effectiveNote,
      receiptImageDataUrl
    });
    return res.json({
      ok: true,
      referenceId,
      linkedAccount: Boolean(effectiveSiteUserId),
      status: record.status,
      plan: record.plan,
      amountUzs: record.amountUzs,
      promoApplied: promo && promo.valid ? promo : null,
      days: PLAN_DAYS[plan],
      createdAt: now,
      deliveredAdmins: delivery.deliveredAdmins,
      usedSeparateSubBot: delivery.usedSeparateSubBot
    });
  });
  const findLinkedApprovalKeys = (state, sub, tgId) => {
    const keys = /* @__PURE__ */ new Set();
    if (sub.siteUserId) keys.add(sub.siteUserId);
    for (const link of Object.values(state.telegramLinks)) {
      if (link.telegramChatId === tgId && link.userId) {
        keys.add(link.userId);
      }
    }
    if (state.pendingApprovals[tgId]) keys.add(tgId);
    return Array.from(keys);
  };
  const getRealTelegramChatId = (state, sub, tgId, fallbackChatId) => {
    const candidates = [
      sub.source !== "web" ? tgId : "",
      fallbackChatId || "",
      sub.siteUserId ? state.telegramLinks[sub.siteUserId]?.telegramChatId || "" : "",
      sub.siteUserId ? state.pendingApprovals[sub.siteUserId]?.telegramChatId || "" : ""
    ];
    for (const raw of candidates) {
      const clean = String(raw || "").replace(/[^\d]/g, "");
      if (/^\d{5,20}$/.test(clean) && !isGeneratedWebReferenceId(clean)) {
        return clean;
      }
    }
    return "";
  };
  const syncApprovalStateForSubscriber = (state, sub, tgId, mode, now) => {
    const keys = findLinkedApprovalKeys(state, sub, tgId);
    if (keys.length === 0) return "";
    const paidPlan = sub.plan === "90d" || sub.plan === "180d" || sub.plan === "365d" ? sub.plan : "30d";
    const paidDays = sub.plan === "365d" ? 365 : sub.plan === "180d" ? 180 : sub.plan === "90d" ? 90 : 30;
    const activeNotExpired = Boolean(
      sub.status === "active" && (sub.expiresAt === null || sub.expiresAt > now)
    );
    for (const userId of keys) {
      const prevAppr = state.pendingApprovals[userId];
      const realTgId = getRealTelegramChatId(state, sub, tgId, prevAppr?.telegramChatId);
      const isDenied = mode === "blocked" || mode === "rejected";
      state.pendingApprovals[userId] = {
        userId,
        telegramChatId: realTgId,
        fullName: prevAppr?.fullName || sub.fullName,
        username: prevAppr?.username || sub.username,
        plan: prevAppr?.plan || paidPlan,
        days: prevAppr?.days || paidDays,
        amountUzs: prevAppr?.amountUzs || sub.amountUzs || PLAN_PRICES[paidPlan],
        status: isDenied ? "rejected" : "approved",
        isPremium: isDenied ? false : activeNotExpired,
        subscriptionEndDate: isDenied ? null : activeNotExpired ? sub.expiresAt : null,
        receiptFileId: prevAppr?.receiptFileId || sub.receiptFileId,
        receiptNote: prevAppr?.receiptNote || sub.receiptNote,
        approvedAt: now,
        approvedBy: mode === "blocked" ? "admin_panel_block" : "admin_panel",
        createdAt: prevAppr?.createdAt || sub.createdAt || now,
        updatedAt: now
      };
    }
    return keys[0];
  };
  app2.post("/api/admin/subscribers/activate", requireAdminAuth, async (req, res) => {
    const telegramId = sanitizeString(req.body?.telegramId, 24).replace(/[^\d]/g, "");
    if (!/^\d{5,20}$/.test(telegramId)) {
      return res.status(400).json({ error: "Telegram ID 5\u201320 xonali raqam bo\u2018lishi kerak." });
    }
    const fullName = sanitizeString(req.body?.fullName, 80) || `Foydalanuvchi ${telegramId.slice(-4)}`;
    const username = sanitizeString(req.body?.username, 40).replace(/^@/, "");
    const plan = ["1d", "30d", "90d", "180d", "365d", "unlimited"].includes(req.body?.plan) ? req.body.plan : "30d";
    const state = loadAdminState();
    const now = Date.now();
    const days = PLAN_DAYS[plan];
    const existing = state.subscribers[telegramId];
    const baseMs = existing && existing.status === "active" && existing.expiresAt && existing.expiresAt > now ? existing.expiresAt : now;
    const expiresAt = days === null ? null : baseMs + days * 24 * 60 * 60 * 1e3;
    const record = {
      telegramId,
      fullName,
      username: username || existing?.username || "",
      plan,
      status: "active",
      amountUzs: PLAN_PRICES[plan],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      expiresAt,
      accessCode: existing?.accessCode || generateAccessCode(),
      deviceLabel: existing?.deviceLabel || "",
      receiptNote: existing?.receiptNote || "Admin tomonidan Telegram ID bo\u2018yicha faollashtirildi",
      receiptFileId: existing?.receiptFileId,
      receiptImageDataUrl: existing?.receiptImageDataUrl,
      source: existing?.source,
      contact: existing?.contact,
      siteUserId: existing?.siteUserId,
      discountEligible: false
    };
    state.subscribers[telegramId] = record;
    const linkedUserIdForSync = syncApprovalStateForSubscriber(state, record, telegramId, "approved", now);
    schedulePersistAdminState();
    await updatePaymentReceiptStatusInFirestore({
      docIds: [telegramId, linkedUserIdForSync, record.siteUserId || ""].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(telegramId) ? telegramId : void 0,
      status: "approved",
      tariff: plan,
      days: days ?? 3650,
      amount: PLAN_PRICES[plan],
      expiresAt,
      reviewedBy: "admin_panel"
    });
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "").trim();
    if (subToken && existing?.source !== "web" && !isGeneratedWebReferenceId(telegramId)) {
      const planLabel = plan === "1d" ? "1 kunlik" : plan === "30d" ? "1 oylik obuna (30 kun)" : plan === "90d" ? "3 oylik obuna (20% chegirma) (90 kun)" : plan === "180d" ? "Imtihongacha to\u2018liq paket (6 oy) (180 kun)" : plan === "365d" ? "365 kunlik (Yillik)" : "Cheksiz";
      const envAppUrl = (process.env.APP_URL || "").trim();
      const originFallback = resolvePublicOrigin(req);
      const baseTargetUrl = envAppUrl.startsWith("https://") ? envAppUrl.replace(/\/+$/, "") : originFallback.startsWith("https://") ? originFallback.replace(/\/+$/, "") : resolveWebAppUrl();
      const targetUrl = buildTelegramWebAppLaunchUrl(
        baseTargetUrl,
        telegramId,
        record.expiresAt,
        { proGrant: true, displayName: record.fullName, botToken: subToken }
      );
      await resetChatMenuButtonToDefault(subToken, telegramId);
      callTelegramApi(subToken, "sendMessage", {
        chat_id: telegramId,
        text: `PM-Ustoz obunangiz faollashtirildi!
Tarif: ${planLabel}
Kirish kodingiz: ${record.accessCode}
Saytga kirish uchun ushbu kodni saqlang.`,
        reply_markup: {
          inline_keyboard: [[{ text: "\u{1F680} Testlarni boshlash", web_app: { url: targetUrl } }]]
        }
      }).catch(() => void 0);
    }
    const linkedUserId = findLinkedApprovalKeys(state, record, telegramId)[0] || "";
    return res.json({ ok: true, subscriber: record, linkedUserId });
  });
  app2.post("/api/admin/subscribers/:tgId/extend", requireAdminAuth, async (req, res) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, "");
    const days = Math.max(1, Math.min(365, Math.floor(Number(req.body?.days) || 30)));
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: "Obunachi topilmadi." });
    const now = Date.now();
    const base = sub.expiresAt && sub.expiresAt > now ? sub.expiresAt : now;
    sub.expiresAt = base + days * 24 * 60 * 60 * 1e3;
    sub.status = "active";
    sub.updatedAt = now;
    const linkedUserId = syncApprovalStateForSubscriber(state, sub, tgId, "approved", now);
    schedulePersistAdminState();
    await updatePaymentReceiptStatusInFirestore({
      docIds: [tgId, linkedUserId, sub.siteUserId || ""].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(tgId) ? tgId : void 0,
      status: "approved",
      expiresAt: sub.expiresAt,
      reviewedBy: "admin_panel_extend"
    });
    return res.json({ ok: true, subscriber: sub, linkedUserId });
  });
  app2.post("/api/admin/subscribers/:tgId/code", requireAdminAuth, (req, res) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, "");
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: "Obunachi topilmadi." });
    sub.accessCode = generateAccessCode();
    sub.updatedAt = Date.now();
    schedulePersistAdminState();
    return res.json({ ok: true, subscriber: sub });
  });
  app2.post("/api/admin/subscribers/:tgId/toggle-block", requireAdminAuth, async (req, res) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, "");
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: "Obunachi topilmadi." });
    const now = Date.now();
    sub.status = sub.status === "blocked" ? "active" : "blocked";
    sub.updatedAt = now;
    const linkedUserId = syncApprovalStateForSubscriber(
      state,
      sub,
      tgId,
      sub.status === "blocked" ? "blocked" : "approved",
      now
    );
    schedulePersistAdminState();
    await updatePaymentReceiptStatusInFirestore({
      docIds: [tgId, linkedUserId, sub.siteUserId || ""].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(tgId) ? tgId : void 0,
      status: sub.status === "blocked" ? "rejected" : "approved",
      expiresAt: sub.status === "blocked" ? null : sub.expiresAt,
      reviewedBy: sub.status === "blocked" ? "admin_panel_block" : "admin_panel_unblock"
    });
    return res.json({ ok: true, subscriber: sub, linkedUserId });
  });
  app2.post("/api/admin/subscribers/:tgId/disconnect", requireAdminAuth, (req, res) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, "");
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: "Obunachi topilmadi." });
    sub.deviceLabel = "";
    sub.updatedAt = Date.now();
    schedulePersistAdminState();
    return res.json({ ok: true, subscriber: sub });
  });
  app2.post("/api/admin/subscribers/:tgId/reject", requireAdminAuth, async (req, res) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, "");
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: "Obunachi topilmadi." });
    const now = Date.now();
    sub.status = "expired";
    sub.updatedAt = now;
    const linkedUserId = syncApprovalStateForSubscriber(state, sub, tgId, "rejected", now);
    schedulePersistAdminState();
    await updatePaymentReceiptStatusInFirestore({
      docIds: [tgId, linkedUserId, sub.siteUserId || ""].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(tgId) ? tgId : void 0,
      status: "rejected",
      expiresAt: null,
      reviewedBy: "admin_panel_reject"
    });
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const notifyTgId = getRealTelegramChatId(state, sub, tgId);
    let notifiedTelegram = false;
    if (subToken && notifyTgId) {
      const sendRes = await callTelegramApi(subToken, "sendMessage", {
        chat_id: notifyTgId,
        text: "Kechirasiz, yuborilgan to\u2018lov chekini tasdiqlab bo\u2018lmadi. Iltimos, aniqroq skrinshot yuboring yoki administrator bilan bog\u2018laning."
      }).catch(() => ({ ok: false }));
      notifiedTelegram = Boolean(sendRes.ok);
    }
    return res.json({ ok: true, subscriber: sub, linkedUserId, notifiedTelegram });
  });
  const toPublicAssignment = (item) => ({
    id: item.id,
    title: item.title,
    groupName: item.groupName,
    subject: item.subject,
    questionCount: item.questionCount,
    dueDate: item.dueDate,
    note: item.note,
    completedCount: item.completedCount,
    totalStudents: item.totalStudents,
    createdAt: item.createdAt
  });
  app2.get("/api/lms/assignments", (_req, res) => {
    const state = loadAdminState();
    const list = (state.assignments || []).slice().sort((a, b) => b.createdAt - a.createdAt).map(toPublicAssignment);
    return res.json({ ok: true, assignments: list });
  });
  app2.post("/api/lms/assignments/:id/complete", async (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: "Vazifa ID noto\u2018g\u2018ri." });
    }
    const state = loadAdminState();
    const item = (state.assignments || []).find((a) => a.id === id);
    if (!item) {
      return res.status(404).json({ error: "Uyga vazifa topilmadi." });
    }
    let actorKey = "";
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (verified) actorKey = `u_${verified.uid}`;
    }
    if (!actorKey) {
      const rawVisitor = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, "");
      if (rawVisitor.length >= 4) actorKey = `v_${rawVisitor}`;
    }
    const completedBy = Array.isArray(item.completedBy) ? item.completedBy : [];
    const alreadyDone = Boolean(actorKey && completedBy.includes(actorKey));
    if (!alreadyDone) {
      if (actorKey && completedBy.length < 500) {
        completedBy.push(actorKey);
        item.completedBy = completedBy;
      }
      item.completedCount = Math.min(item.totalStudents, item.completedCount + 1);
      schedulePersistAdminState();
    }
    return res.json({ ok: true, alreadyCompleted: alreadyDone, assignment: toPublicAssignment(item) });
  });
  app2.post("/api/admin/lms/assignments", requireAdminAuth, (req, res) => {
    const title = sanitizeString(req.body?.title, 140);
    if (title.length < 2) {
      return res.status(400).json({ error: "Vazifa nomini kiriting (kamida 2 ta belgi)." });
    }
    const groupName = sanitizeString(req.body?.groupName, 80) || "Umumiy guruh";
    const rawSubject = String(req.body?.subject || "aralash");
    const subject = rawSubject === "matematika" || rawSubject === "mantiq" || rawSubject === "ingliz_tili" ? rawSubject : "aralash";
    const questionCount = Math.max(5, Math.min(60, Math.floor(Number(req.body?.questionCount) || 15)));
    const totalStudents = Math.max(1, Math.min(100, Math.floor(Number(req.body?.totalStudents) || 12)));
    const rawDue = sanitizeString(req.body?.dueDate, 16);
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : "";
    const note = sanitizeString(req.body?.note, 400);
    const state = loadAdminState();
    const record = {
      id: `hw_${Date.now()}_${crypto6.randomBytes(2).toString("hex")}`,
      title,
      groupName,
      subject,
      questionCount,
      dueDate,
      note,
      completedCount: 0,
      totalStudents,
      completedBy: [],
      createdAt: Date.now()
    };
    state.assignments = [record, ...state.assignments || []].slice(0, 100);
    schedulePersistAdminState();
    return res.json({ ok: true, assignment: toPublicAssignment(record) });
  });
  app2.patch("/api/admin/lms/assignments/:id", requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: "Vazifa ID noto\u2018g\u2018ri." });
    }
    const state = loadAdminState();
    const item = (state.assignments || []).find((a) => a.id === id);
    if (!item) {
      return res.status(404).json({ error: "Uyga vazifa topilmadi." });
    }
    if (typeof req.body?.completedCount === "number" && Number.isFinite(req.body.completedCount)) {
      item.completedCount = Math.max(0, Math.min(item.totalStudents, Math.floor(req.body.completedCount)));
    }
    schedulePersistAdminState();
    return res.json({ ok: true, assignment: toPublicAssignment(item) });
  });
  app2.delete("/api/admin/lms/assignments/:id", requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: "Vazifa ID noto\u2018g\u2018ri." });
    }
    const state = loadAdminState();
    const prevLen = (state.assignments || []).length;
    state.assignments = (state.assignments || []).filter((a) => a.id !== id);
    if (state.assignments.length !== prevLen) {
      schedulePersistAdminState();
    }
    return res.json({ ok: true, deleted: prevLen - state.assignments.length });
  });
  app2.get("/api/olympiad", (_req, res) => {
    const state = loadAdminState();
    const oly = state.olympiad;
    return res.json({
      ok: true,
      olympiad: {
        isOpen: Boolean(oly?.isOpen),
        title: oly?.title || "Respublika PM Olimpiadasi",
        nextScheduleLabel: oly?.nextScheduleLabel || "Yakshanba 20:00\u201321:00",
        lastPublishedAt: oly?.lastPublishedAt || null,
        topParticipants: Array.isArray(oly?.topParticipants) ? oly.topParticipants.slice(0, 10).map((p) => ({
          name: String(p?.name || "").slice(0, 80),
          scorePercent: Math.max(0, Math.min(100, Number(p?.scorePercent) || 0)),
          correct: Math.max(0, Math.floor(Number(p?.correct) || 0)),
          total: Math.max(0, Math.floor(Number(p?.total) || 0))
        })) : []
      }
    });
  });
  app2.post("/api/admin/approvals/:userId/approve", requireAdminAuth, async (req, res) => {
    const userId = sanitizeString(req.params.userId, 128);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
      return res.status(400).json({ error: "userId noto\u2018g\u2018ri." });
    }
    const rawDays = Number(req.body?.days);
    const days = rawDays === 365 ? 365 : rawDays === 180 ? 180 : rawDays === 90 ? 90 : 30;
    const state = loadAdminState();
    const botToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const updated = await activateApprovedSubscription(state, userId, days, "admin_panel", botToken);
    if (!updated) {
      return res.status(404).json({ error: "Tasdiqlash so\u2018rovi topilmadi." });
    }
    return res.json({ ok: true, approval: updated });
  });
  app2.post("/api/admin/approvals/:userId/reject", requireAdminAuth, async (req, res) => {
    const userId = sanitizeString(req.params.userId, 128);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
      return res.status(400).json({ error: "userId noto\u2018g\u2018ri." });
    }
    const state = loadAdminState();
    const botToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "").trim();
    const updated = await rejectPendingSubscription(state, userId, "admin_panel", botToken);
    if (!updated) {
      return res.status(404).json({ error: "Tasdiqlash so\u2018rovi topilmadi." });
    }
    return res.json({ ok: true, approval: updated });
  });
  const isValidRealTelegramId = (raw) => {
    const clean = String(raw || "").replace(/[^\d]/g, "");
    return /^\d{5,20}$/.test(clean) && !isGeneratedWebReferenceId(clean) ? clean : "";
  };
  const toPublicReport = (r) => ({
    id: r.id,
    questionId: r.questionId,
    questionPrompt: r.questionPrompt,
    subject: r.subject,
    reason: r.reason,
    note: r.note,
    reporterUid: r.reporterUid,
    reporterName: r.reporterName,
    reporterTelegramId: r.reporterTelegramId || "",
    status: r.status,
    adminNote: r.adminNote || "",
    resolvedAt: r.resolvedAt ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    source: "server"
  });
  app2.post("/api/reports", async (req, res) => {
    const questionId = sanitizeString(req.body?.questionId, 80);
    const questionPrompt = sanitizeString(req.body?.questionPrompt, 600);
    if (!questionId || questionPrompt.length < 3) {
      return res.status(400).json({ error: "Savol ma\u2019lumotlari to\u2018liq emas." });
    }
    const rawSubject = String(req.body?.subject || "");
    const subject = rawSubject === "matematika" || rawSubject === "mantiq" || rawSubject === "ingliz_tili" ? rawSubject : "matematika";
    const rawReason = String(req.body?.reason || "other");
    const reason = rawReason === "wrong_answer" || rawReason === "typo" || rawReason === "unclear" || rawReason === "duplicate" ? rawReason : "other";
    const note = sanitizeString(req.body?.note, 400);
    const rawId = sanitizeString(req.body?.id, 64);
    const reportId = rawId && isValidSafeId(rawId) ? rawId : `rep_${Date.now()}_${crypto6.randomBytes(2).toString("hex")}`;
    const rawVisitor = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, "");
    const visitorId = rawVisitor.length >= 6 ? rawVisitor : "";
    const state = loadAdminState();
    let reporterUid = "guest_local";
    let reporterName = sanitizeString(req.body?.reporterName, 80) || "Mehmon o\u2018quvchi";
    let reporterTelegramId = isValidRealTelegramId(req.body?.telegramId);
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (verified) {
        reporterUid = verified.uid;
        if (!req.body?.reporterName && verified.email) {
          reporterName = verified.email.split("@")[0].slice(0, 60);
        }
        const linkedTg = state.telegramLinks[verified.uid]?.telegramChatId;
        if (!reporterTelegramId && linkedTg) {
          reporterTelegramId = isValidRealTelegramId(linkedTg);
        }
      }
    }
    if (reporterUid === "guest_local") {
      if (reporterTelegramId) {
        reporterUid = `tg_${reporterTelegramId}`;
        if (reporterName === "Mehmon o\u2018quvchi") {
          const subName = state.subscribers[reporterTelegramId]?.fullName;
          reporterName = subName || `Telegram foydalanuvchi ${reporterTelegramId.slice(-4)}`;
        }
      } else if (visitorId) {
        reporterUid = `visitor_${visitorId}`;
      }
    }
    const now = Date.now();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    const existing = list.find((item) => item.id === reportId);
    if (existing) {
      if (reporterTelegramId && !existing.reporterTelegramId) {
        existing.reporterTelegramId = reporterTelegramId;
        existing.updatedAt = now;
        schedulePersistAdminState();
      }
      return res.json({ ok: true, duplicate: true, report: toPublicReport(existing) });
    }
    const record = {
      id: reportId,
      questionId,
      questionPrompt,
      subject,
      reason,
      note,
      reporterUid,
      reporterName,
      reporterTelegramId: reporterTelegramId || void 0,
      visitorId: visitorId || void 0,
      status: "open",
      adminNote: "",
      resolvedAt: null,
      createdAt: now,
      updatedAt: now
    };
    state.questionReports = [record, ...list].slice(0, 300);
    schedulePersistAdminState();
    return res.json({ ok: true, report: toPublicReport(record) });
  });
  app2.get("/api/reports/mine", async (req, res) => {
    let verifiedUid = "";
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (verified) verifiedUid = verified.uid;
    }
    const tgId = isValidRealTelegramId(req.query?.telegramId);
    const rawVisitor = sanitizeString(req.query?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, "");
    const visitorId = rawVisitor.length >= 6 ? rawVisitor : "";
    if (!verifiedUid && !tgId && !visitorId) {
      return res.json({ ok: true, reports: [] });
    }
    const state = loadAdminState();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    const matched = list.filter((r) => {
      if (verifiedUid && r.reporterUid === verifiedUid) return true;
      if (tgId && (r.reporterTelegramId === tgId || r.reporterUid === `tg_${tgId}`)) return true;
      if (visitorId && (r.visitorId === visitorId || r.reporterUid === `visitor_${visitorId}`)) return true;
      return false;
    }).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30).map(toPublicReport);
    return res.json({ ok: true, reports: matched });
  });
  app2.get("/api/admin/reports", requireAdminAuth, (_req, res) => {
    const state = loadAdminState();
    const list = (Array.isArray(state.questionReports) ? state.questionReports : []).slice().sort((a, b) => b.createdAt - a.createdAt).map(toPublicReport);
    return res.json({ ok: true, reports: list });
  });
  app2.patch("/api/admin/reports/:id", requireAdminAuth, async (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: "Xabar ID noto\u2018g\u2018ri." });
    }
    const rawStatus = String(req.body?.status || "");
    if (rawStatus !== "open" && rawStatus !== "resolved" && rawStatus !== "dismissed") {
      return res.status(400).json({ error: "Noto\u2018g\u2018ri holat qiymati." });
    }
    const nextStatus = rawStatus;
    const adminNote = typeof req.body?.adminNote === "string" ? sanitizeString(req.body.adminNote, 300) : void 0;
    const state = loadAdminState();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    let item = list.find((r) => r.id === id);
    const now = Date.now();
    if (!item) {
      const fallbackQuestionId = sanitizeString(req.body?.questionId, 80);
      const fallbackPrompt = sanitizeString(req.body?.questionPrompt, 600);
      const fallbackUid = sanitizeString(req.body?.reporterUid, 128);
      if (!fallbackQuestionId && !fallbackPrompt && !fallbackUid) {
        return res.status(404).json({ error: "Xato savol xabari topilmadi." });
      }
      const rawSubject = String(req.body?.subject || "");
      const subject = rawSubject === "matematika" || rawSubject === "mantiq" || rawSubject === "ingliz_tili" ? rawSubject : "matematika";
      const rawReason = String(req.body?.reason || "other");
      const reason = rawReason === "wrong_answer" || rawReason === "typo" || rawReason === "unclear" || rawReason === "duplicate" ? rawReason : "other";
      const linkedTgFromUid = fallbackUid && state.telegramLinks[fallbackUid]?.telegramChatId ? isValidRealTelegramId(state.telegramLinks[fallbackUid].telegramChatId) : "";
      item = {
        id,
        questionId: fallbackQuestionId || "unknown",
        questionPrompt: fallbackPrompt || "Savol",
        subject,
        reason,
        note: sanitizeString(req.body?.note, 400),
        reporterUid: fallbackUid || "guest_local",
        reporterName: sanitizeString(req.body?.reporterName, 80) || "O\u2018quvchi",
        reporterTelegramId: isValidRealTelegramId(req.body?.reporterTelegramId) || linkedTgFromUid || void 0,
        status: "open",
        adminNote: "",
        resolvedAt: null,
        createdAt: now,
        updatedAt: now
      };
      state.questionReports = [item, ...list].slice(0, 300);
    }
    const prevStatus = item.status;
    item.status = nextStatus;
    if (adminNote !== void 0) item.adminNote = adminNote;
    item.resolvedAt = nextStatus === "open" ? null : now;
    item.updatedAt = now;
    schedulePersistAdminState();
    let notifiedTelegram = false;
    const realTgId = isValidRealTelegramId(item.reporterTelegramId) || (item.reporterUid.startsWith("tg_") ? isValidRealTelegramId(item.reporterUid.slice(3)) : "") || (state.telegramLinks[item.reporterUid]?.telegramChatId ? isValidRealTelegramId(state.telegramLinks[item.reporterUid].telegramChatId) : "");
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_SUB_BOT_TOKEN || "").trim();
    if (botToken && realTgId && prevStatus !== nextStatus && (nextStatus === "resolved" || nextStatus === "dismissed")) {
      const shortPrompt = item.questionPrompt.slice(0, 120);
      const header = nextStatus === "resolved" ? "\u2705 Xato haqidagi xabaringiz ko\u2018rib chiqildi va hal qilindi!" : "\u2139\uFE0F Xato haqidagi xabaringiz ko\u2018rib chiqildi.";
      const lines = [header, `Savol: ${shortPrompt}${item.questionPrompt.length > 120 ? "..." : ""}`];
      if (item.adminNote) {
        lines.push(`Ustoz izohi: ${item.adminNote}`);
      } else if (nextStatus === "resolved") {
        lines.push("Rahmat! Savol tekshirildi va kerakli tuzatish kiritildi.");
      }
      const sendRes = await callTelegramApi(botToken, "sendMessage", {
        chat_id: realTgId,
        text: lines.join("\n")
      }).catch(() => ({ ok: false }));
      notifiedTelegram = Boolean(sendRes.ok);
    }
    return res.json({ ok: true, report: toPublicReport(item), notifiedTelegram });
  });
  app2.delete("/api/admin/reports/:id", requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: "Xabar ID noto\u2018g\u2018ri." });
    }
    const state = loadAdminState();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    const next = list.filter((r) => r.id !== id);
    if (next.length !== list.length) {
      state.questionReports = next;
      schedulePersistAdminState();
    }
    return res.json({ ok: true, deleted: list.length - next.length });
  });
}

// server/serverlessHelper.ts
import express from "express";
function createBaseServerlessApp() {
  const app2 = express();
  app2.disable("x-powered-by");
  app2.set("trust proxy", 1);
  app2.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    next();
  });
  app2.use((req, _res, next) => {
    const rawReq = req;
    if (rawReq.body !== void 0 && rawReq.body !== null && !Buffer.isBuffer(rawReq.body) && typeof rawReq.body === "object") {
      rawReq._body = true;
    }
    next();
  });
  app2.use(express.json({ limit: "50mb" }));
  app2.use(express.urlencoded({ limit: "50mb", extended: true }));
  return app2;
}
function attachServerlessErrorAndNotFound(app2) {
  app2.use("/api", (err, _req, res, _next) => {
    const e = err;
    if (e?.type === "entity.too.large" || e?.status === 413 || e?.statusCode === 413) {
      return res.status(413).json({
        error: "Yuklangan rasm hajmi juda katta (50MB chegaradan oshdi). Iltimos, kichikroq rasm yuklang."
      });
    }
    if (e instanceof SyntaxError || e?.type === "entity.parse.failed") {
      return res.status(400).json({
        error: "Serverga yuborilgan ma\u2019lumot (JSON) formati noto\u2018g\u2018ri."
      });
    }
    const status = typeof e?.status === "number" && e.status >= 400 && e.status < 600 ? e.status : 500;
    console.error("Unhandled API error:", err);
    return res.status(status).json({
      error: e?.message ? `Server xatosi: ${e.message.slice(0, 220)}` : "Kutilmagan server xatosi yuz berdi."
    });
  });
  app2.use("/api", (req, res) => {
    res.status(404).json({
      error: "API manzil topilmadi.",
      path: req.path
    });
  });
}
function normalizeVercelRequestUrl(req) {
  const rawUrl = typeof req.url === "string" ? req.url : "/";
  let parsed;
  try {
    parsed = new URL(rawUrl, "http://localhost");
  } catch {
    return;
  }
  const rewrittenSubPath = parsed.searchParams.get("__path");
  if (rewrittenSubPath === null) return;
  parsed.searchParams.delete("__path");
  const cleaned = rewrittenSubPath.replace(/^\/+/, "").split("/").filter((segment) => segment.length > 0 && segment !== "." && segment !== "..").join("/");
  const qs = parsed.searchParams.toString();
  req.url = `/api/${cleaned}${qs ? `?${qs}` : ""}`;
}
function wrapServerlessHandler(app2) {
  return (req, res) => {
    normalizeVercelRequestUrl(req);
    app2(req, res);
  };
}

// api/admin.ts
var app = createBaseServerlessApp();
app.use("/api", createAdminStateMiddleware());
registerAdminRoutes(app);
registerTelegramAdminRoutes(app);
attachServerlessErrorAndNotFound(app);
var admin_default = wrapServerlessHandler(app);
export {
  admin_default as default
};
