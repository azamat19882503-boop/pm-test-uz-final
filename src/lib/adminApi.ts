import { auth } from './firebase.ts';
import { fetchWithTimeout } from './http.ts';

/**
 * Sends a fetch request to protected `/api/admin/*` endpoints with the
 * signed-in Firebase administrator's ID token in the Authorization header.
 */
export async function adminFetch(
  input: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (auth?.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // Let backend respond with 401 so UI prompts re-authentication cleanly
    }
  }
  return fetchWithTimeout(
    input,
    {
      ...init,
      headers,
    },
    timeoutMs,
  );
}
