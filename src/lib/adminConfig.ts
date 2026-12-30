/**
 * Canonical list of primary administrator emails.
 * Keep in sync with `firestore.rules` -> `isAdmin()`.
 * Additional server-side admins may be added via `process.env.ADMIN_EMAILS`
 * and granted client-side Firestore access via `/admins/{uid}`.
 */
export const PRIMARY_ADMIN_EMAILS = [
  'azamat19882503@gmail.com',
  'sarvinoz19941403@gmail.com',
] as const;

export const PRIMARY_ADMIN_EMAIL = PRIMARY_ADMIN_EMAILS[0];
