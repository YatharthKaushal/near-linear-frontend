"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { AuthApiError, useAuth } from "@/lib/auth/AuthContext";
import {
  ArrowLeftGlyph,
  MailGlyph,
  // PasskeyGlyph, ShieldGlyph — unused now that the passkey/SAML buttons below are
  // commented out (2026-09-26); not deleted, restore alongside those buttons.
  ProductMark,
} from "./glyphs";
import styles from "./login.module.css";

/**
 * Login (docs/IMPLEMENTATION_PLAN.md Phases 3b/4) — real email + password against the backend,
 * via AuthContext. Google OAuth is dropped entirely (not deferred, per explicit direction);
 * passkey and SAML are shown as honest not-yet-available explainers, matching the backend's `501`
 * stubs — no button here pretends a provider answered.
 */

type Stage = "methods" | "auth";
type AuthMode = "login" | "signup";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ================================================================
 * Identity-provider explainer (passkey / SAML — not implemented)
 *
 * ⚠️ DISABLED (2026-09-26) — the passkey/SAML buttons that used this are
 * commented out below, per request ("comment out what's not working").
 * Commented out, not deleted — restore by uncommenting this whole block plus
 * the `provider` state, the two MethodButtons, and <ProviderDialog/> below.
 *
interface ProviderSeam {
  key: "passkey" | "saml";
  title: string;
  summary: string;
  steps: string[];
}

const PROVIDER_SEAMS: Record<ProviderSeam["key"], ProviderSeam> = {
  passkey: {
    key: "passkey",
    title: "Passkey sign-in",
    summary:
      "A passkey proves you hold a private key stored by this device. The proof is only meaningful against a challenge the server generated and remembers — the backend has this endpoint stubbed (POST /auth/passkey/challenge, /auth/passkey/verify) but doesn't implement WebAuthn yet.",
    steps: [
      "GET /auth/passkey/challenge for a fresh, single-use challenge",
      "navigator.credentials.get() signs it with the device passkey",
      "POST /auth/passkey/verify checks the signature against the stored credential",
    ],
  },
  saml: {
    key: "saml",
    title: "SAML single sign-on",
    summary:
      "SAML SSO sends you to your organization's own identity provider and trusts the signed assertion it returns. The backend has this endpoint stubbed (GET /auth/saml) but doesn't implement a SAML service provider yet.",
    steps: [
      "Look the email domain up in the workspace's configured SAML connections",
      "Redirect to the IdP's SSO URL with a signed AuthnRequest",
      "The IdP POSTs a signed assertion back to /auth/saml/acs, which starts the session",
    ],
  },
};

function ProviderDialog({
  seam,
  onClose,
}: {
  seam: ProviderSeam | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={seam !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={460}
      label={seam?.title ?? "Not available"}
    >
      {seam === null ? null : (
        <div className={styles.providerDialog}>
          <h2 className={styles.providerTitle}>{seam.title}</h2>
          <p className={styles.providerBody}>{seam.summary}</p>

          <h3 className={styles.providerStepsTitle}>What a connected backend would do</h3>
          <ol className={styles.providerSteps}>
            {seam.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>

          <div className={styles.providerActions}>
            <Button variant="primary" size={32} onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
*/

/* ================================================================
 * Privacy / Terms
 * ================================================================ */

const LEGAL: Record<"privacy" | "terms", { title: string; paragraphs: string[] }> = {
  privacy: {
    title: "Privacy",
    paragraphs: [
      "Signing in sends your email and password to this app's backend over an encrypted connection. Your password is hashed (bcrypt) before storage — the plaintext is never kept.",
      "The backend issues an httpOnly session cookie your browser cannot read directly; it's what keeps you signed in. Workspace data (issues, projects, comments, settings) lives in this browser's IndexedDB.",
      "Signing out from Settings → Security ends that session server-side; \"Log out all devices\" ends every session tied to your account.",
    ],
  },
  terms: {
    title: "Terms",
    paragraphs: [
      "This build is a study reconstruction of an issue tracker's interface, made for evaluating layout, interaction and keyboard behaviour. It is not affiliated with, endorsed by, or connected to any company whose product it resembles.",
      "It is provided as-is, with no warranty and no availability guarantee.",
      "Every name, avatar and issue in the seed workspace is fictional sample content.",
    ],
  },
};

function LegalDialog({ page, onClose }: { page: "privacy" | "terms" | null; onClose: () => void }) {
  const content = page === null ? null : LEGAL[page];
  return (
    <Dialog
      open={page !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={480}
      label={content?.title ?? "Legal"}
    >
      {content === null ? null : (
        <div className={styles.providerDialog}>
          <h2 className={styles.providerTitle}>{content.title}</h2>
          {content.paragraphs.map((paragraph) => (
            <p key={paragraph} className={styles.providerBody}>
              {paragraph}
            </p>
          ))}
          <div className={styles.providerActions}>
            <Button variant="primary" size={32} onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function LoginView() {
  const router = useRouter();
  const { login, signup } = useAuth();
  const [connecting, setConnecting] = useState(false);
  useEffect(() => {
    setConnecting(/^pms_request_[a-f0-9]{64}$/.test(new URLSearchParams(window.location.search).get("mcp") ?? ""));
  }, []);
  const [stage, setStage] = useState<Stage>("methods");
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Disabled per request (2026-09-26) — commented out, not deleted, alongside
  // ProviderSeam/PROVIDER_SEAMS/ProviderDialog above and the two MethodButtons below.
  // const [provider, setProvider] = useState<ProviderSeam | null>(null);
  const [legal, setLegal] = useState<"privacy" | "terms" | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (stage === "auth") emailRef.current?.focus();
  }, [stage]);

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!EMAIL_PATTERN.test(email.trim())) {
        setError("Enter a valid email address.");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      setError("");
      setSubmitting(true);
      try {
        if (mode === "login") {
          await login(email.trim(), password);
        } else {
          await signup(email.trim(), password, name.trim() || undefined);
        }
        const request = new URLSearchParams(window.location.search).get("mcp");
        router.replace(request && /^pms_request_[a-f0-9]{64}$/.test(request) ? "/mcp-connect?request=" + request : "/app");
      } catch (err) {
        setError(
          err instanceof AuthApiError
            ? err.message
            : "Something went wrong. Please try again.",
        );
      } finally {
        setSubmitting(false);
      }
    },
    [email, password, name, mode, login, signup, router],
  );

  const backToMethods = () => {
    setStage("methods");
    setError("");
  };

  return (
    <div className={styles.ground}>
      <div id="skip-nav" tabIndex={-1} />
      <div className={styles.column}>
        <span className={styles.mark}>
          <ProductMark size={32} />
        </span>

        {stage === "methods" ? (
          <>
            <h1 className={styles.title}>{connecting ? "Sign in to connect a coding agent" : "Log in to your workspace"}</h1>
            <div className={styles.methods}>
              <MethodButton
                glyph={<MailGlyph />}
                label="Continue with Email"
                onClick={() => {
                  setMode("login");
                  setStage("auth");
                }}
              />
              {/* "Continue with passkey" / "Continue with SAML SSO" disabled per request
                  (2026-09-26) — neither is implemented server-side (backend 501 stubs).
                  Commented out, not deleted.
              <MethodButton
                glyph={<PasskeyGlyph />}
                label="Continue with passkey"
                onClick={() => setProvider(PROVIDER_SEAMS.passkey)}
              />
              <MethodButton
                glyph={<ShieldGlyph />}
                label="Continue with SAML SSO"
                onClick={() => setProvider(PROVIDER_SEAMS.saml)}
              />
              */}
            </div>
          </>
        ) : null}

        {stage === "auth" ? (
          <>
            <h1 className={styles.title}>
              {mode === "login" ? "Log in with email" : "Create your account"}
            </h1>
            <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
              <label className={styles.fieldLabel} htmlFor="login-email">
                Email address
              </label>
              <Input
                id="login-email"
                ref={emailRef}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.currentTarget.value);
                  setError("");
                }}
              />

              {mode === "signup" ? (
                <>
                  <label className={styles.fieldLabel} htmlFor="login-name">
                    Name (optional)
                  </label>
                  <Input
                    id="login-name"
                    type="text"
                    name="name"
                    autoComplete="name"
                    placeholder="Your name"
                    value={name}
                    onChange={(e) => setName(e.currentTarget.value)}
                  />
                </>
              ) : null}

              <label className={styles.fieldLabel} htmlFor="login-password">
                Password
              </label>
              <Input
                id="login-password"
                type="password"
                name="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.currentTarget.value);
                  setError("");
                }}
              />

              <p className={styles.error} role="alert">
                {error}
              </p>
              <Button
                type="submit"
                variant="primary"
                size={44}
                className={styles.submit}
                disabled={submitting}
              >
                {submitting
                  ? mode === "login"
                    ? "Logging in…"
                    : "Creating account…"
                  : mode === "login"
                    ? "Log in"
                    : "Create account"}
              </Button>
            </form>
            <div className={styles.actions}>
              <button type="button" className={styles.linkButton} onClick={backToMethods}>
                <ArrowLeftGlyph size={14} />
                Back
              </button>
              <span className={styles.divider} aria-hidden="true" />
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => {
                  setMode((m) => (m === "login" ? "signup" : "login"));
                  setError("");
                }}
              >
                {mode === "login" ? "Create an account" : "Already have an account? Log in"}
              </button>
            </div>
          </>
        ) : null}
      </div>

      <footer className={styles.footer}>
        <button type="button" className={styles.footerLink} onClick={() => setLegal("privacy")}>
          Privacy
        </button>
        <button type="button" className={styles.footerLink} onClick={() => setLegal("terms")}>
          Terms
        </button>
      </footer>

      {/* <ProviderDialog seam={provider} onClose={() => setProvider(null)} /> — disabled, see above */}
      <LegalDialog page={legal} onClose={() => setLegal(null)} />
    </div>
  );
}

function MethodButton({
  glyph,
  label,
  onClick,
}: {
  glyph: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      size={44}
      className={styles.method}
      onClick={onClick}
      icon={<span className={styles.methodGlyph}>{glyph}</span>}
    >
      {label}
    </Button>
  );
}
