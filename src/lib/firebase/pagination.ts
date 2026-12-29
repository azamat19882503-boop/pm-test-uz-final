import {
  collection,
  documentId,
  getDocs,
  getDocsFromCache,
  limit,
  orderBy,
  query,
  startAfter,
  type DocumentData,
  type Query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db } from './core.ts';

export const QUESTIONS_PAGE_SIZE = 500;
export const QUESTIONS_MAX_PAGES = 40; // Safety guard: up to 20,000 questions per full sync
export const STUDENTS_PAGE_SIZE = 200;
export const STUDENTS_MAX_PAGES = 50; // Safety guard: up to 10,000 students per full sync

export async function fetchCollectionPaginated<T>(opts: {
  collectionName: string;
  constraints?: QueryConstraint[];
  pageSize: number;
  maxPages: number;
  fromCache?: boolean;
}): Promise<T[]> {
  const { collectionName, constraints = [], pageSize, maxPages, fromCache = false } = opts;
  const colRef = collection(db, collectionName);
  const items: T[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  const readPage = fromCache ? getDocsFromCache : getDocs;

  for (let page = 0; page < maxPages; page += 1) {
    const q: Query<DocumentData> = cursor
      ? query(colRef, ...constraints, orderBy(documentId()), startAfter(cursor), limit(pageSize))
      : query(colRef, ...constraints, orderBy(documentId()), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await readPage(q);
    if (snap.empty) break;
    for (const d of snap.docs) {
      items.push(d.data() as T);
    }
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
    if (page === maxPages - 1) {
      console.warn(
        `Firestore pagination safety cap reached for "${collectionName}" after ${items.length} docs (${maxPages} pages).`,
      );
    }
  }
  return items;
}
