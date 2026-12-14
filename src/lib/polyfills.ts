/**
 * `crypto.randomUUID` only exists in secure contexts (https:// or localhost). Several screens
 * (create issue, comments, project updates, ...) call it directly, so on a plain-http deployment
 * - e.g. a bare Elastic IP before a domain/TLS is available (docs/DEPLOYMENT.md in the backend
 * repo) - they would throw. `crypto.getRandomValues` IS available over http, so fill the gap with
 * an RFC 4122 v4 UUID. A no-op wherever the native implementation exists (every https page).
 */
if (typeof crypto !== "undefined" && typeof crypto.randomUUID !== "function") {
  (crypto as { randomUUID: () => string }).randomUUID = (): string => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; // version 4
    b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
    const h = Array.from(b, (x) => x.toString(16).padStart(2, "0"));
    return `${h.slice(0, 4).join("")}-${h.slice(4, 6).join("")}-${h.slice(6, 8).join("")}-${h.slice(8, 10).join("")}-${h.slice(10).join("")}`;
  };
}

export {};
