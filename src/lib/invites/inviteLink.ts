import { apiFetch } from "@/lib/auth/AuthContext";

const RETRY_DELAY_MS = 700;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Asks the backend for a shareable accept link for a pending invite
 * (`POST /api/invites/:id/link`, admin only). No mail provider is configured, so this link is how an
 * invite actually reaches the invitee: the admin copies it and sends it themselves. Opening it lets
 * the invitee create their account (or join with their existing one) with the invited role.
 *
 * Only token hashes are stored server-side, so every call returns a brand-new link; earlier links
 * for the same invite keep working.
 *
 * `attempts > 1` covers the window right after "Send invite": the Invite row is written through the
 * offline-first queue, so for a moment the server may not know the invite yet and answers 404.
 */
export async function fetchInviteLink(inviteId: string, attempts = 1): Promise<string> {
  let lastMessage = "Could not create an invite link.";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_DELAY_MS);
    let res: Response;
    try {
      res = await apiFetch(`/api/invites/${encodeURIComponent(inviteId)}/link`, {
        method: "POST",
      });
    } catch {
      lastMessage = "Network error while creating the invite link.";
      continue;
    }
    const body = (await res.json().catch(() => null)) as {
      data?: { url?: string };
      error?: { message?: string };
    } | null;
    if (res.ok && typeof body?.data?.url === "string") return body.data.url;
    lastMessage = body?.error?.message ?? `Request failed: HTTP ${res.status}`;
    if (res.status !== 404) break; // only "not there yet" is worth retrying
  }
  throw new Error(lastMessage);
}
