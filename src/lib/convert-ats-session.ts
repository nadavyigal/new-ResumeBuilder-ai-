/** Carries a free check into the signed-in account, and remembers one that failed. */

export const ATS_SESSION_STORAGE_KEY = 'ats_session_id';
const PENDING_KEY = 'ats_pending_conversion';
const CONVERT_TIMEOUT_MS = 8000;

export type ConvertResult = 'converted' | 'missing' | 'failed';

/** Never throws, and gives up after 8 seconds so it cannot hold up a sign-in. */
export async function convertAtsSession(sessionId: string, accessToken?: string | null): Promise<ConvertResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONVERT_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const response = await fetch('/api/public/convert-session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ sessionId }),
      signal: controller.signal,
    });

    if (!response.ok && response.status !== 404) {
      console.error('Anonymous ATS session conversion failed:', response.status);
      return 'failed';
    }

    // Spent: the next visitor on this browser starts with a new id.
    if (localStorage.getItem(ATS_SESSION_STORAGE_KEY) === sessionId) {
      localStorage.removeItem(ATS_SESSION_STORAGE_KEY);
    }
    return response.ok ? 'converted' : 'missing';
  } catch (error) {
    console.error('Anonymous ATS session conversion error:', error);
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

/** Tied to the user, so another person signing in on this tab never gets it. */
export function savePendingAtsSession(userId: string, sessionId: string) {
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ userId, sessionId }));
}

export function readPendingAtsSession(userId: string): string | null {
  try {
    const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null');
    return pending?.userId === userId && typeof pending.sessionId === 'string' ? pending.sessionId : null;
  } catch {
    return null;
  }
}

export function clearPendingAtsSession() {
  sessionStorage.removeItem(PENDING_KEY);
}
