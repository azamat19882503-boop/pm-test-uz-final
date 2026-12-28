import type { Question, Subject } from '../../types.ts';

const subjectCache: Partial<Record<Subject, Question[]>> = {};
const subjectInFlight: Partial<Record<Subject, Promise<Question[]>>> = {};
let allCache: Question[] | null = null;
let allInFlight: Promise<Question[]> | null = null;

export async function loadQuestionsBySubject(subject: Subject): Promise<Question[]> {
  const cached = subjectCache[subject];
  if (cached) return cached;
  const inflight = subjectInFlight[subject];
  if (inflight) return inflight;

  const promise = (async (): Promise<Question[]> => {
    let loaded: Question[];
    if (subject === 'matematika') {
      const mod = await import('./mathQuestions.ts');
      loaded = mod.MATH_QUESTIONS;
    } else if (subject === 'mantiq') {
      const mod = await import('./logicQuestions.ts');
      loaded = mod.LOGIC_QUESTIONS;
    } else {
      const mod = await import('./englishQuestions.ts');
      loaded = mod.ENGLISH_QUESTIONS;
    }
    subjectCache[subject] = loaded;
    return loaded;
  })().finally(() => {
    delete subjectInFlight[subject];
  });

  subjectInFlight[subject] = promise;
  return promise;
}

export async function loadAllStarterQuestions(): Promise<Question[]> {
  if (allCache) return allCache;
  if (allInFlight) return allInFlight;

  allInFlight = Promise.all([
    loadQuestionsBySubject('matematika'),
    loadQuestionsBySubject('mantiq'),
    loadQuestionsBySubject('ingliz_tili'),
  ])
    .then(([math, logic, english]) => {
      allCache = [...math, ...logic, ...english];
      return allCache;
    })
    .finally(() => {
      allInFlight = null;
    });

  return allInFlight;
}

export const loadAllLocalQuestions = loadAllStarterQuestions;

export function getLoadedStarterQuestions(): Question[] {
  if (allCache) return allCache;
  return [
    ...(subjectCache.matematika || []),
    ...(subjectCache.mantiq || []),
    ...(subjectCache.ingliz_tili || []),
  ];
}

export function hasLoadedAllStarterQuestions(): boolean {
  return allCache !== null;
}

export function hasLoadedSubjectQuestions(subject: Subject): boolean {
  return Boolean(subjectCache[subject]);
}
