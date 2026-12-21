"use client";

/**
 * Resolves where "open the app" actually goes, in this browser, right now:
 *
 *   ?demo=1              → provision/open the demo workspace and land in it
 *   no session           → /login
 *   membership pending   → waiting-for-approval screen (Phase 11, task 3)
 *   membership rejected  → rejected screen
 *   no workspace         → /onboarding/workspace  (genuine first run)
 *   otherwise            → /<session workspace slug>/agent  (falls back to the locally remembered one)
 *
 * Most of these answers depend on localStorage + IndexedDB, so none of them
 * can be decided on the server — hence a client view behind a static route.
 * The boot splash from the root layout is still on screen while this runs, so
 * the user sees the normal "Loading…" frame rather than a flash of empty page.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ProductMark } from "../login/glyphs";
import { useAuth } from "@/lib/auth/AuthContext";
// Demo flow disabled per request (2026-09-26) — commented out, not deleted.
// import { demoRequested, provisionDemoWorkspace } from "@/lib/data/demo";
import { readActiveWorkspace, rememberWorkspace } from "@/lib/workspace/active";
import styles from "./appentry.module.css";

export function AppEntryView() {
  const router = useRouter();
  const { status, membershipStatus, workspace, logout } = useAuth();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // `?demo=1` disabled per request (2026-09-26) — commented out, not deleted.
    // Restore by uncommenting this line (and the import above) and the
    // `if (isDemo)` branch below.
    // const isDemo = demoRequested(window.location.search);
    const isDemo = false;
    if (!isDemo && status === "loading") return;
    // A pending/rejected membership renders its own screen below rather than
    // redirecting anywhere — see the render branch.
    if (!isDemo && status === "authenticated" && membershipStatus !== "active" && membershipStatus !== null) {
      return;
    }

    let cancelled = false;

    const go = async (): Promise<void> => {
      // if (isDemo) {
      //   const slug = await provisionDemoWorkspace();
      //   if (!cancelled) router.replace(`/${slug}/agent`);
      //   return;
      // }
      if (status === "unauthenticated") {
        router.replace("/login");
        return;
      }
      // The session's workspace (from GET /auth/me) is authoritative: the backend serves exactly
      // that one, and it is known on a brand-new browser where localStorage is still empty. The
      // locally remembered slug is only a fallback (e.g. /auth/me carried no workspace).
      if (workspace !== null) rememberWorkspace({ slug: workspace.slug, name: workspace.name });
      const slug = workspace?.slug ?? readActiveWorkspace();
      router.replace(slug === null ? "/onboarding/workspace" : `/${slug}/agent`);
    };

    void go().catch(() => {
      if (!cancelled) setFailed(true);
    });

    return () => {
      cancelled = true;
    };
  }, [router, status, membershipStatus, workspace]);

  if (status === "authenticated" && membershipStatus === "pending") {
    return <MembershipNotice mode="pending" onLogout={() => void logout()} />;
  }
  if (status === "authenticated" && membershipStatus === "rejected") {
    return <MembershipNotice mode="rejected" onLogout={() => void logout()} />;
  }
  if (status === "authenticated" && membershipStatus === "removed") {
    return <MembershipNotice mode="deactivated" onLogout={() => void logout()} />;
  }

  return (
    <main className={styles.root}>
      {/* The layout's "Skip to content" link needs a target on every route. */}
      <div id="skip-nav" tabIndex={-1} />
      <p className={styles.message} role="status">
        {failed
          ? "This browser blocked local storage, so the workspace could not be opened."
          : "Opening your workspace…"}
      </p>
    </main>
  );
}

const MEMBERSHIP_COPY = {
  pending: {
    title: "Waiting for approval",
    body: "An admin needs to approve your membership before you can open this workspace. You'll be able to get in as soon as that happens — no need to sign up again.",
  },
  rejected: {
    title: "Access not granted",
    body: "An admin didn't approve your membership in this workspace. If you think that's a mistake, reach out to whoever invited you.",
  },
  deactivated: {
    title: "Your access is turned off",
    body: "An admin has deactivated your account in this workspace. Your work is kept. Ask an admin to reactivate you if you need access again.",
  },
} as const;

function MembershipNotice({
  mode,
  onLogout,
}: {
  mode: keyof typeof MEMBERSHIP_COPY;
  onLogout: () => void;
}) {
  const copy = MEMBERSHIP_COPY[mode];
  return (
    <main className={styles.root}>
      <div id="skip-nav" tabIndex={-1} />
      <div className={styles.noticeColumn}>
        <span className={styles.noticeMark}>
          <ProductMark size={32} />
        </span>
        <h1 className={styles.noticeTitle}>{copy.title}</h1>
        <p className={styles.noticeBody}>{copy.body}</p>
        <Button variant="secondary" size={32} onClick={onLogout}>
          Log out
        </Button>
      </div>
    </main>
  );
}
