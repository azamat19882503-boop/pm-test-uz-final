import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import type { Question } from '../../types.ts';
import {
  computePromptSimilarity,
  deduplicateIncomingQuestions,
  DEFAULT_DEDUPE_THRESHOLD,
  findDuplicateQuestionGroups,
  normalizeForCompare,
} from '../questionDedupe.ts';
import { loadAllStarterQuestions } from '../questions/index.ts';
import {
  bumpQuestionsVersion,
  CACHE_ADMIN_Q_KEY,
  CACHE_PUBLISHED_Q_KEY,
  CACHE_TTL_24_HOURS,
  readTtlCache,
  writeTtlCache,
} from './cache.ts';
import {
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './core.ts';
import {
  fetchCollectionPaginated,
  QUESTIONS_MAX_PAGES,
  QUESTIONS_PAGE_SIZE,
} from './pagination.ts';

function attachOptionalVisualFields(
  target: Record<string, unknown>,
  data: Partial<Pick<Question, 'imageSvg' | 'imageDataUrl' | 'optionSvgs' | 'optionImages'>>,
): void {
  if (typeof data.imageSvg === 'string' && data.imageSvg.trim()) {
    target.imageSvg = data.imageSvg.trim().slice(0, 25000);
  }
  if (
    typeof data.imageDataUrl === 'string' &&
    data.imageDataUrl.length <= 150000 &&
    (data.imageDataUrl === '' || /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data.imageDataUrl))
  ) {
    if (data.imageDataUrl) target.imageDataUrl = data.imageDataUrl;
  }
  if (Array.isArray(data.optionSvgs) && data.optionSvgs.length === 4) {
    target.optionSvgs = data.optionSvgs.map((s) => (typeof s === 'string' ? s.trim().slice(0, 8000) : ''));
  }
  if (Array.isArray(data.optionImages) && data.optionImages.length === 4) {
    target.optionImages = data.optionImages.map((s) =>
      typeof s === 'string' &&
      s.length <= 45000 &&
      (s === '' || /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s))
        ? s
        : '',
    );
  }
}

export async function fetchPublishedQuestions(opts?: {
  forceRefresh?: boolean;
  preferIndexedDbCache?: boolean;
}): Promise<Question[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<Question[]>(CACHE_PUBLISHED_Q_KEY, CACHE_TTL_24_HOURS);
    if (cached && cached.length > 0) return cached;
  }
  const constraints: QueryConstraint[] = [where('status', '==', 'published')];
  if (!opts?.forceRefresh && opts?.preferIndexedDbCache) {
    try {
      const idbItems = await fetchCollectionPaginated<Question>({
        collectionName: 'questions',
        constraints,
        pageSize: QUESTIONS_PAGE_SIZE,
        maxPages: QUESTIONS_MAX_PAGES,
        fromCache: true,
      });
      if (idbItems.length > 0) {
        writeTtlCache(CACHE_PUBLISHED_Q_KEY, idbItems);
        return idbItems;
      }
    } catch {
      // Cache empty or unavailable — fall through to network fetch
    }
  }
  try {
    const items = await fetchCollectionPaginated<Question>({
      collectionName: 'questions',
      constraints,
      pageSize: QUESTIONS_PAGE_SIZE,
      maxPages: QUESTIONS_MAX_PAGES,
    });
    if (items.length > 0) writeTtlCache(CACHE_PUBLISHED_Q_KEY, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questions');
  }
}

export async function fetchAllQuestionsForAdmin(opts?: {
  forceRefresh?: boolean;
  preferIndexedDbCache?: boolean;
}): Promise<Question[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<Question[]>(CACHE_ADMIN_Q_KEY, CACHE_TTL_24_HOURS);
    if (cached && cached.length > 0) return cached;
  }
  if (!opts?.forceRefresh && opts?.preferIndexedDbCache) {
    try {
      const idbItems = await fetchCollectionPaginated<Question>({
        collectionName: 'questions',
        pageSize: QUESTIONS_PAGE_SIZE,
        maxPages: QUESTIONS_MAX_PAGES,
        fromCache: true,
      });
      if (idbItems.length > 0) {
        writeTtlCache(CACHE_ADMIN_Q_KEY, idbItems);
        return idbItems;
      }
    } catch {
      // Cache empty or unavailable — fall through to network fetch
    }
  }
  try {
    const items = await fetchCollectionPaginated<Question>({
      collectionName: 'questions',
      pageSize: QUESTIONS_PAGE_SIZE,
      maxPages: QUESTIONS_MAX_PAGES,
    });
    if (items.length > 0) writeTtlCache(CACHE_ADMIN_Q_KEY, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questions');
  }
}

async function deleteQuestionIdsInBatches(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  let deleted = 0;
  const chunkSize = 200;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const slice = ids.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const id of slice) {
      batch.delete(doc(db, 'questions', id));
      deleted += 1;
    }
    await batch.commit();
  }
  return deleted;
}

export async function deduplicateQuestionsInDb(
  adminUid: string,
): Promise<{ scanned: number; kept: number; deleted: number }> {
  try {
    const existing = await fetchAllQuestionsForAdmin();
    const { keepIds, deleteIds } = findDuplicateQuestionGroups(existing, DEFAULT_DEDUPE_THRESHOLD);
    const deleted = await deleteQuestionIdsInBatches(deleteIds);
    if (deleted > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return {
      scanned: existing.length,
      kept: keepIds.length,
      deleted,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'questions');
  }
}

export async function createQuestionInDb(
  adminUid: string,
  data: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>,
): Promise<{ created: boolean; deletedDuplicates: number; skippedDuplicates: number; nextVersion?: number }> {
  const path = `questions/${data.id}`;
  try {
    const existing = await fetchAllQuestionsForAdmin({ preferIndexedDbCache: true });
    const { uniqueIncoming, skippedDuplicates, deleteExistingIds } = deduplicateIncomingQuestions(
      [data],
      existing,
      DEFAULT_DEDUPE_THRESHOLD,
    );

    const deletedDuplicates = await deleteQuestionIdsInBatches(deleteExistingIds);

    if (uniqueIncoming.length === 0) {
      const nextVersion = deletedDuplicates > 0 ? await bumpQuestionsVersion(adminUid) : undefined;
      return { created: false, deletedDuplicates, skippedDuplicates, nextVersion };
    }

    const payload: Record<string, unknown> = {
      id: data.id,
      subject: data.subject,
      difficulty: data.difficulty,
      week: Math.max(1, Math.min(36, Math.floor(data.week))),
      grade: data.grade,
      topic: data.topic.trim().slice(0, 100),
      prompt: data.prompt.trim().slice(0, 600),
      options: data.options.map((opt) => opt.trim().slice(0, 200)),
      correctIndex: Math.max(0, Math.min(3, Math.floor(data.correctIndex))),
      explanation: data.explanation.trim().slice(0, 800),
      isFreeTier: Boolean(data.isFreeTier),
      status: data.status,
      totalAttempts: 0,
      wrongAttempts: 0,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    attachOptionalVisualFields(payload, data);
    await setDoc(doc(db, 'questions', data.id), payload);
    const nextVersion = await bumpQuestionsVersion(adminUid);
    return { created: true, deletedDuplicates, skippedDuplicates: 0, nextVersion };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createQuestionsBatchWithReportInDb(
  adminUid: string,
  items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
): Promise<{ added: number; skippedDuplicates: number; deletedDuplicates: number }> {
  if (items.length === 0) {
    return { added: 0, skippedDuplicates: 0, deletedDuplicates: 0 };
  }
  try {
    const existing = await fetchAllQuestionsForAdmin();
    const { uniqueIncoming, skippedDuplicates, deleteExistingIds } = deduplicateIncomingQuestions(
      items,
      existing,
      DEFAULT_DEDUPE_THRESHOLD,
    );

    const deletedDuplicates = await deleteQuestionIdsInBatches(deleteExistingIds);

    let added = 0;
    const hasHeavyVisuals = uniqueIncoming.some(
      (item) =>
        Boolean(item.imageDataUrl) ||
        Boolean(item.imageSvg) ||
        Boolean(item.optionImages?.some(Boolean)) ||
        Boolean(item.optionSvgs?.some(Boolean)),
    );
    const chunkSize = hasHeavyVisuals ? 15 : 100;
    for (let i = 0; i < uniqueIncoming.length; i += chunkSize) {
      const slice = uniqueIncoming.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const data of slice) {
        const ref = doc(db, 'questions', data.id);
        const payload: Record<string, unknown> = {
          id: data.id,
          subject: data.subject,
          difficulty: data.difficulty,
          week: Math.max(1, Math.min(36, Math.floor(data.week))),
          grade: data.grade,
          topic: data.topic.trim().slice(0, 100),
          prompt: data.prompt.trim().slice(0, 600),
          options: data.options.map((opt) => opt.trim().slice(0, 200)),
          correctIndex: Math.max(0, Math.min(3, Math.floor(data.correctIndex))),
          explanation: data.explanation.trim().slice(0, 800),
          isFreeTier: Boolean(data.isFreeTier),
          status: data.status,
          totalAttempts: 0,
          wrongAttempts: 0,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        attachOptionalVisualFields(payload, data);
        batch.set(ref, payload, { merge: false });
        added += 1;
      }
      await batch.commit();
    }

    if (added > 0 || deletedDuplicates > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return { added, skippedDuplicates, deletedDuplicates };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'questions');
  }
}

export async function createQuestionsBatchInDb(
  adminUid: string,
  items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
): Promise<number> {
  const res = await createQuestionsBatchWithReportInDb(adminUid, items);
  return res.added;
}

/** Restore missing questions from a JSON backup without modifying or deleting any existing records */
export async function restoreQuestionsFromBackupInDb(
  adminUid: string,
  items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
): Promise<{ totalInFile: number; added: number; skippedExisting: number }> {
  if (items.length === 0) {
    return { totalInFile: 0, added: 0, skippedExisting: 0 };
  }
  try {
    const existing = await fetchAllQuestionsForAdmin({ forceRefresh: true });
    const existingIds = new Set(existing.map((q) => q.id));
    const promptIndex = existing.map((q) => normalizeForCompare(q.prompt)).filter(Boolean);

    const toRestore: Omit<
      Question,
      'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'
    >[] = [];
    let skippedExisting = 0;

    for (const item of items) {
      if (existingIds.has(item.id)) {
        skippedExisting += 1;
        continue;
      }
      const norm = normalizeForCompare(item.prompt);
      const isDuplicatePrompt =
        Boolean(norm) &&
        promptIndex.some((existingNorm) => computePromptSimilarity(norm, existingNorm) >= DEFAULT_DEDUPE_THRESHOLD);
      if (isDuplicatePrompt) {
        skippedExisting += 1;
        continue;
      }
      toRestore.push(item);
      existingIds.add(item.id);
      if (norm) promptIndex.push(norm);
    }

    let added = 0;
    const hasHeavyVisuals = toRestore.some(
      (item) =>
        Boolean(item.imageDataUrl) ||
        Boolean(item.imageSvg) ||
        Boolean(item.optionImages?.some(Boolean)) ||
        Boolean(item.optionSvgs?.some(Boolean)),
    );
    const chunkSize = hasHeavyVisuals ? 15 : 100;
    for (let i = 0; i < toRestore.length; i += chunkSize) {
      const slice = toRestore.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const data of slice) {
        const ref = doc(db, 'questions', data.id);
        const payload: Record<string, unknown> = {
          id: data.id,
          subject: data.subject,
          difficulty: data.difficulty,
          week: Math.max(1, Math.min(36, Math.floor(data.week))),
          grade: data.grade,
          topic: data.topic.trim().slice(0, 100),
          prompt: data.prompt.trim().slice(0, 600),
          options: data.options.map((opt) => opt.trim().slice(0, 200)),
          correctIndex: Math.max(0, Math.min(3, Math.floor(data.correctIndex))),
          explanation: data.explanation.trim().slice(0, 800),
          isFreeTier: Boolean(data.isFreeTier),
          status: data.status,
          totalAttempts: 0,
          wrongAttempts: 0,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        attachOptionalVisualFields(payload, data);
        batch.set(ref, payload, { merge: false });
        added += 1;
      }
      await batch.commit();
    }

    if (added > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return {
      totalInFile: items.length,
      added,
      skippedExisting,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'questions');
  }
}

export async function updateQuestionInDb(
  id: string,
  data: Partial<Omit<Question, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  adminUid?: string,
): Promise<number> {
  const path = `questions/${id}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.subject !== undefined) clean.subject = data.subject;
    if (data.difficulty !== undefined) clean.difficulty = data.difficulty;
    if (data.week !== undefined) clean.week = Math.max(1, Math.min(36, Math.floor(data.week)));
    if (data.grade !== undefined) clean.grade = data.grade;
    if (data.topic !== undefined) clean.topic = data.topic.trim().slice(0, 100);
    if (data.prompt !== undefined) clean.prompt = data.prompt.trim().slice(0, 600);
    if (data.options !== undefined) clean.options = data.options.map((o) => o.trim().slice(0, 200));
    if (data.correctIndex !== undefined) clean.correctIndex = Math.max(0, Math.min(3, Math.floor(data.correctIndex)));
    if (data.explanation !== undefined) clean.explanation = data.explanation.trim().slice(0, 800);
    if (data.isFreeTier !== undefined) clean.isFreeTier = Boolean(data.isFreeTier);
    if (data.status !== undefined) clean.status = data.status;
    attachOptionalVisualFields(clean, data);

    await updateDoc(doc(db, 'questions', id), clean);
    return await bumpQuestionsVersion(adminUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuestionInDb(id: string, adminUid?: string): Promise<number> {
  const path = `questions/${id}`;
  try {
    await deleteDoc(doc(db, 'questions', id));
    return await bumpQuestionsVersion(adminUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedStarterQuestionsToDb(
  adminUid: string,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  try {
    const [existing, starterQuestions] = await Promise.all([
      fetchAllQuestionsForAdmin(),
      loadAllStarterQuestions(),
    ]);
    const { uniqueIncoming, deleteExistingIds } = deduplicateIncomingQuestions(
      starterQuestions,
      existing,
      DEFAULT_DEDUPE_THRESHOLD,
    );
    const deletedDuplicates = await deleteQuestionIdsInBatches(deleteExistingIds);

    let added = 0;
    const chunkSize = 50;
    for (let i = 0; i < uniqueIncoming.length; i += chunkSize) {
      const slice = uniqueIncoming.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const q of slice) {
        const ref = doc(db, 'questions', q.id);
        batch.set(
          ref,
          {
            ...q,
            createdBy: adminUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: false },
        );
        added += 1;
      }
      await batch.commit();
      onProgress?.(added, uniqueIncoming.length);
    }

    if (added > 0 || deletedDuplicates > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'questions');
  }
}
