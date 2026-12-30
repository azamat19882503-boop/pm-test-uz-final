export {
  activeFirestoreDatabaseId,
  auth,
  checkIsAdmin,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  isUserAdminEmail,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './firebase/core.ts';

export {
  bumpQuestionsVersion,
  CACHE_QUESTIONS_KEY,
  CACHE_TTL_12_HOURS,
  CACHE_TTL_15_MIN,
  CACHE_TTL_24_HOURS,
  CACHE_TTL_30_MIN,
  CACHE_VERSION_KEY,
  fetchLiveActivityEnabled,
  fetchPublicActivities,
  fetchQuestionsVersion,
  fetchSystemMetadata,
  invalidateTtlCache,
  LEADERBOARD_QUERY_LIMIT,
  patchCachedQuestions,
  readCachedQuestions,
  setLiveActivityEnabled,
  type SystemMetadataInfo,
  upsertCachedLeaderboardEntry,
  writeCachedQuestions,
} from './firebase/cache.ts';

export {
  ensureUserProfile,
  fetchLeaderboard,
  fetchStudentsForAdmin,
  fetchUserSessions,
  persistBatchedXpUpdate,
  persistSessionProgress,
  recordAiExplanationUsage,
  updateUserProfileInfo,
  updateUserSubscriptionInDb,
} from './firebase/users.ts';

export {
  createQuestionInDb,
  createQuestionsBatchInDb,
  createQuestionsBatchWithReportInDb,
  deduplicateQuestionsInDb,
  deleteQuestionInDb,
  fetchAllQuestionsForAdmin,
  fetchPublishedQuestions,
  restoreQuestionsFromBackupInDb,
  seedStarterQuestionsToDb,
  updateQuestionInDb,
} from './firebase/questions.ts';

export {
  createQuestionReportInDb,
  deleteQuestionReportInDb,
  fetchAdminUids,
  fetchQuestionReportsForAdmin,
  grantAdminRoleInDb,
  revokeAdminRoleInDb,
  updateQuestionReportStatusInDb,
} from './firebase/admin.ts';

export {
  fetchPaymentReceiptsForAdmin,
  PAYMENT_RECEIPTS_COLLECTION,
  updatePaymentReceiptStatusInClientDb,
  type FetchPaymentReceiptsResult,
  type FirestorePaymentReceipt,
} from './firebase/receipts.ts';
