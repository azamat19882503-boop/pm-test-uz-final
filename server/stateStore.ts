import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  isCloudSqlConfigured,
  readAdminSnapshotFromSql,
  writeAdminSnapshotToSql,
} from './cloudSqlStore.ts';

export type AdminStateStorageMode = 'cloud-sql' | 'remote-kv' | 'durable-file' | 'tmp-ephemeral';

export const LEGACY_TMP_STATE_FILE = '/tmp/pm_mentis_admin_state.json';
const REMOTE_STATE_KEY_DEFAULT = 'pm_mentis:admin_state:v1';
const REMOTE_HYDRATE_TTL_MS = 2_000;
const REMOTE_TIMEOUT_MS = 8_000;

export interface RemoteStateDiagnostic {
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

interface RemoteKvConfig {
  url: string;
  token: string;
  key: string;
}

function resolveRemoteKvConfig(): RemoteKvConfig | null {
  const rawUrl = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ''
  ).trim();
  if (!rawUrl || !token) return null;

  try {
    const parsed = new URL(rawUrl);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return null;
  } catch {
    return null;
  }

  const key = (process.env.ADMIN_STATE_KV_KEY || REMOTE_STATE_KEY_DEFAULT)
    .trim()
    .replace(/[^A-Za-z0-9:_-]/g, '')
    .slice(0, 96);
  return {
    url: rawUrl,
    token,
    key: key || REMOTE_STATE_KEY_DEFAULT,
  };
}

function isWritableDir(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveDurableStateFile(): { filePath: string; isDurable: boolean } {
  const envPath = (process.env.ADMIN_STATE_PATH || '').trim();
  if (envPath && !envPath.includes('\0')) {
    const resolved = path.resolve(envPath);
    if (isWritableDir(path.dirname(resolved))) {
      return {
        filePath: resolved,
        isDurable: resolved !== path.resolve(LEGACY_TMP_STATE_FILE),
      };
    }
  }

  if (!process.env.VERCEL) {
    const projectDataDir = path.resolve(process.cwd(), 'data');
    if (isWritableDir(projectDataDir)) {
      return {
        filePath: path.join(projectDataDir, 'pm_mentis_admin_state.json'),
        isDurable: true,
      };
    }
  }

  return { filePath: LEGACY_TMP_STATE_FILE, isDurable: false };
}

const resolvedFile = resolveDurableStateFile();
export const ADMIN_STATE_FILE = resolvedFile.filePath;
const FILE_IS_DURABLE = resolvedFile.isDurable;

let migratedFromLegacyTmp = false;

export function migrateLegacyTmpStateIfNeeded(): void {
  if (migratedFromLegacyTmp) return;
  migratedFromLegacyTmp = true;
  if (path.resolve(ADMIN_STATE_FILE) === path.resolve(LEGACY_TMP_STATE_FILE)) return;

  try {
    if (fs.existsSync(ADMIN_STATE_FILE)) return;
    if (!fs.existsSync(LEGACY_TMP_STATE_FILE)) return;

    const raw = fs.readFileSync(LEGACY_TMP_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;

    writeStateFileAtomically(raw);
    console.info('Migrated admin state from legacy /tmp file to durable storage.');
  } catch (err) {
    console.warn('Could not migrate legacy /tmp admin state:', err);
  }
}

export function getAdminStateStorageMode(): AdminStateStorageMode {
  if (isCloudSqlConfigured()) return 'cloud-sql';
  if (resolveRemoteKvConfig()) return 'remote-kv';
  if (FILE_IS_DURABLE) return 'durable-file';
  return 'tmp-ephemeral';
}

export function hasRemoteStateBackend(): boolean {
  return isCloudSqlConfigured() || Boolean(resolveRemoteKvConfig());
}

export function writeStateFileAtomically(serializedJson: string): number {
  const dir = path.dirname(ADMIN_STATE_FILE);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${ADMIN_STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, serializedJson, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, ADMIN_STATE_FILE);
  try {
    return fs.statSync(ADMIN_STATE_FILE).mtimeMs;
  } catch {
    return Date.now();
  }
}

function readLocalSeedRaw(): string | null {
  for (const candidate of [ADMIN_STATE_FILE, LEGACY_TMP_STATE_FILE]) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return raw;
        }
      }
    } catch {
      // Skip unreadable/corrupt seed candidate
    }
  }
  return null;
}

let lastRemoteHydrateAt = 0;
let remoteHydrateInFlight: Promise<string | null> | null = null;
let remoteWriteChain: Promise<void> = Promise.resolve();
let pendingRemoteWrites = 0;
let sqlSeedChecked = false;
let lastRemoteDiag: RemoteStateDiagnostic = { backend: 'none' };

export function getRemoteStateDiagnostic(): RemoteStateDiagnostic {
  const backend: RemoteStateDiagnostic['backend'] = isCloudSqlConfigured()
    ? 'cloud-sql'
    : resolveRemoteKvConfig()
      ? 'remote-kv'
      : 'none';
  return {
    ...lastRemoteDiag,
    backend,
  };
}

function safeRemoteErrorText(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : '';
  return text.replace(/https?:\/\/\S+/g, '[url]').replace(/\s+/g, ' ').trim().slice(0, 180);
}

async function callRemoteKvCommand(
  cfg: RemoteKvConfig,
  command: string[],
): Promise<{ ok: boolean; status: number; error?: string; result?: unknown }> {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as { result?: unknown; error?: string } | null;
  if (!res.ok) {
    const errText = safeRemoteErrorText(body?.error || `HTTP ${res.status}`);
    return { ok: false, status: res.status, error: errText };
  }
  if (!body || body.error) {
    const errText = safeRemoteErrorText(body?.error || 'Bo‘sh yoki noto‘g‘ri Upstash javobi');
    return { ok: false, status: res.status, error: errText };
  }
  return { ok: true, status: res.status, result: body.result };
}

export async function fetchRemoteStateRaw(force = false): Promise<{
  fetched: boolean;
  raw: string | null;
}> {
  const useSql = isCloudSqlConfigured();
  const kvCfg = useSql ? null : resolveRemoteKvConfig();
  if (!useSql && !kvCfg) return { fetched: false, raw: null };

  const now = Date.now();
  if (!force && !process.env.VERCEL && now - lastRemoteHydrateAt < REMOTE_HYDRATE_TTL_MS) {
    return { fetched: false, raw: null };
  }

  if (remoteHydrateInFlight) {
    const raw = await remoteHydrateInFlight;
    return { fetched: true, raw };
  }

  remoteHydrateInFlight = (async () => {
    try {
      if (useSql) {
        const result = await readAdminSnapshotFromSql();
        lastRemoteHydrateAt = Date.now();
        lastRemoteDiag = {
          ...lastRemoteDiag,
          backend: 'cloud-sql',
          lastReadAt: lastRemoteHydrateAt,
          lastReadOk: true,
          lastReadStatus: 200,
          lastReadError: undefined,
          lastReadFound: Boolean(result.found && result.raw),
          lastReadBytes: result.raw ? result.raw.length : 0,
        };
        if (result.found && result.raw) {
          sqlSeedChecked = true;
          return result.raw;
        }
        // One-time automatic migration of existing local/tmp state into empty Cloud SQL
        if (!sqlSeedChecked) {
          sqlSeedChecked = true;
          const seedRaw = readLocalSeedRaw();
          if (seedRaw) {
            await writeAdminSnapshotToSql(seedRaw);
            console.info('Migrated existing admin state into Cloud SQL.');
            return seedRaw;
          }
        }
        return null;
      }
      if (kvCfg) {
        const resp = await callRemoteKvCommand(kvCfg, ['GET', kvCfg.key]);
        lastRemoteHydrateAt = Date.now();
        if (!resp.ok) {
          lastRemoteDiag = {
            ...lastRemoteDiag,
            backend: 'remote-kv',
            lastReadAt: lastRemoteHydrateAt,
            lastReadOk: false,
            lastReadStatus: resp.status,
            lastReadError: resp.error || `HTTP ${resp.status}`,
          };
          console.error('[stateStore] Remote KV GET failed:', {
            status: resp.status,
            error: resp.error,
          });
          return null;
        }
        const rawStr =
          typeof resp.result === 'string'
            ? resp.result
            : resp.result && typeof resp.result === 'object'
              ? JSON.stringify(resp.result)
              : null;
        const found = Boolean(rawStr && rawStr.length > 1);
        lastRemoteDiag = {
          ...lastRemoteDiag,
          backend: 'remote-kv',
          lastReadAt: lastRemoteHydrateAt,
          lastReadOk: true,
          lastReadStatus: resp.status,
          lastReadError: undefined,
          lastReadFound: found,
          lastReadBytes: rawStr ? rawStr.length : 0,
        };
        return found ? rawStr : null;
      }
      return null;
    } catch (err) {
      const errText = safeRemoteErrorText(err) || 'Tarmoq xatosi';
      lastRemoteDiag = {
        ...lastRemoteDiag,
        backend: useSql ? 'cloud-sql' : 'remote-kv',
        lastReadAt: Date.now(),
        lastReadOk: false,
        lastReadStatus: 0,
        lastReadError: errText,
      };
      console.error('[stateStore] Could not read admin state from remote database:', errText);
      return null;
    } finally {
      remoteHydrateInFlight = null;
    }
  })();

  const raw = await remoteHydrateInFlight;
  return { fetched: true, raw };
}

export function queueRemoteStatePersist(serializedJson: string): void {
  const useSql = isCloudSqlConfigured();
  const kvCfg = useSql ? null : resolveRemoteKvConfig();
  if (!useSql && !kvCfg) return;

  const payloadBytes = Buffer.byteLength(serializedJson, 'utf8');
  pendingRemoteWrites += 1;
  remoteWriteChain = remoteWriteChain
    .then(async () => {
      try {
        if (useSql) {
          await writeAdminSnapshotToSql(serializedJson);
          lastRemoteHydrateAt = Date.now();
          lastRemoteDiag = {
            ...lastRemoteDiag,
            backend: 'cloud-sql',
            lastWriteAt: lastRemoteHydrateAt,
            lastWriteOk: true,
            lastWriteStatus: 200,
            lastWriteError: undefined,
            lastWriteBytes: payloadBytes,
          };
          return;
        }
        if (kvCfg) {
          const resp = await callRemoteKvCommand(kvCfg, ['SET', kvCfg.key, serializedJson]);
          const now = Date.now();
          if (!resp.ok) {
            lastRemoteDiag = {
              ...lastRemoteDiag,
              backend: 'remote-kv',
              lastWriteAt: now,
              lastWriteOk: false,
              lastWriteStatus: resp.status,
              lastWriteError: resp.error || `HTTP ${resp.status}`,
              lastWriteBytes: payloadBytes,
            };
            console.error('[stateStore] Remote KV SET failed:', {
              status: resp.status,
              error: resp.error,
              payloadBytes,
            });
          } else {
            lastRemoteHydrateAt = now;
            lastRemoteDiag = {
              ...lastRemoteDiag,
              backend: 'remote-kv',
              lastWriteAt: now,
              lastWriteOk: true,
              lastWriteStatus: resp.status,
              lastWriteError: undefined,
              lastWriteBytes: payloadBytes,
            };
          }
        }
      } catch (err) {
        const errText = safeRemoteErrorText(err) || 'Tarmoq xatosi';
        lastRemoteDiag = {
          ...lastRemoteDiag,
          backend: useSql ? 'cloud-sql' : 'remote-kv',
          lastWriteAt: Date.now(),
          lastWriteOk: false,
          lastWriteStatus: 0,
          lastWriteError: errText,
          lastWriteBytes: payloadBytes,
        };
        console.error('[stateStore] Could not persist admin state to remote database:', {
          error: errText,
          payloadBytes,
        });
      } finally {
        pendingRemoteWrites = Math.max(0, pendingRemoteWrites - 1);
      }
    })
    .catch(() => {
      pendingRemoteWrites = Math.max(0, pendingRemoteWrites - 1);
    });
}

export function hasPendingRemoteWrites(): boolean {
  return pendingRemoteWrites > 0;
}

export async function awaitPendingStateWrites(): Promise<void> {
  if (pendingRemoteWrites === 0) return;
  await remoteWriteChain;
}

export function createStateMiddleware(hydrateFn: () => Promise<void>): RequestHandler {
  return (_req: Request, res: Response, next: NextFunction): void => {
    if (!hasRemoteStateBackend()) {
      next();
      return;
    }

    const originalJson = res.json.bind(res);
    let responseHandled = false;
    res.json = ((body: unknown) => {
      if (responseHandled || !hasPendingRemoteWrites()) {
        return originalJson(body);
      }
      responseHandled = true;
      void awaitPendingStateWrites().finally(() => {
        originalJson(body);
      });
      return res;
    }) as Response['json'];

    void hydrateFn()
      .catch(() => undefined)
      .finally(() => next());
  };
}
