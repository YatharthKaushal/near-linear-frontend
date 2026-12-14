/**
 * Browser-local data that belongs to a SIGNED-IN USER or their workspace, as opposed to
 * device-scoped UI preferences (theme, sidebar layout, list widths, dismissed banners, ...).
 *
 * The backend is the source of truth for who is signed in and which workspace they are in
 * (GET /auth/me). Everything below is only a cache or a draft on top of that, so it must not
 * outlive the session it was created under: on a shared browser the next person to sign in would
 * otherwise inherit the previous person's workspace cache, chats, drafts and "remembered"
 * workspace pointer.
 *
 * Device-scoped preferences are deliberately NOT cleared - they are not tied to an account.
 */

const USER_SCOPED_LOCAL_STORAGE_KEYS = [
  "linearWorkspace", // remembered active workspace slug
  "linearWorkspaces", // workspace index for the switcher
  "linearOnboarding", // onboarding progress
  "agentChats",
  "agentLoops",
  "agentSkills",
  "customViews",
  "integrations",
  "issueDraft",
] as const;

/** Who the locally cached data above belongs to (set after every successful sign-in). */
const LAST_USER_KEY = "linearLastUser";

const DB_PREFIX = "linear_recon_";

/** Best-effort wipe of every per-workspace IndexedDB cache. Never throws, never blocks sign-out. */
async function deleteWorkspaceDatabases(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const dbs = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    for (const { name } of dbs) {
      // A connection still open in this tab only delays the delete until the page reloads or
      // navigates away - which is what both callers do next - so `blocked` is not an error.
      if (name?.startsWith(DB_PREFIX)) indexedDB.deleteDatabase(name);
    }
  } catch {
    /* storage unavailable (private mode / old runtime) - nothing was cached */
  }
}

/** Forget everything cached for the current user in this browser. */
export async function clearUserLocalState(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    for (const key of USER_SCOPED_LOCAL_STORAGE_KEYS) window.localStorage.removeItem(key);
    window.localStorage.removeItem(LAST_USER_KEY);
  } catch {
    /* private mode - nothing was persisted */
  }
  await deleteWorkspaceDatabases();
}

/**
 * Call right after a successful sign-in. If a DIFFERENT user last used this browser, drop their
 * cached data first so it can never be shown to (or synced as) the new account.
 */
export async function adoptSignedInUser(userId: string): Promise<void> {
  if (typeof window === "undefined") return;
  let previous: string | null = null;
  try {
    previous = window.localStorage.getItem(LAST_USER_KEY);
  } catch {
    return;
  }
  if (previous !== null && previous !== userId) await clearUserLocalState();
  try {
    window.localStorage.setItem(LAST_USER_KEY, userId);
  } catch {
    /* private mode */
  }
}
