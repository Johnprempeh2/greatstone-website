// GRE-7592: the portal's "who is signed in" check. A session or profile read that throws, hangs or comes back 429/5xx
// is "could not check", never "signed out" or "not a client": it is tried again, and if it still fails the page shows
// a retry instead of staying on "Checking…" (a rejected getSession() used to leave it there for good).
export const ACCOUNT_CHECK = Object.freeze({ attempts: 3, timeoutMs: 10_000, backoffMs: [1_000, 4_000] });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function within(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * checkSession() → { session, error }: error set only when the check itself failed.
 * loadProfile() → { data, error }, as customerStore('profile').
 * Resolves to { session: null } (signed out), { session, profile } (profile null: not a client) or { error: true }.
 */
export async function loadPortalAccount({ checkSession, loadProfile, wait = sleep, ...options }) {
  const { attempts, timeoutMs, backoffMs } = { ...ACCOUNT_CHECK, ...options };
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt) await wait(backoffMs[Math.min(attempt - 1, backoffMs.length - 1)]);
    try {
      const { session, error } = await within(Promise.resolve(checkSession()), timeoutMs);
      if (error) continue;
      if (!session) return { session: null };
      const profile = await within(Promise.resolve(loadProfile()), timeoutMs);
      if (profile.error) continue;
      return { session, profile: profile.data || null };
    } catch { /* thrown or timed out: try again */ }
  }
  return { error: true };
}

// A background re-check (focus, sign-in elsewhere) that fails keeps the account on screen.
export const nextPortalAccount = (previous, loaded) => (loaded?.error && previous?.session ? previous : loaded);
