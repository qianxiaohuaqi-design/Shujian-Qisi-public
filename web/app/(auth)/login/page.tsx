"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { login, fetchAuthStatus, checkIsFirstUser, getSignInDestination } from "@/lib/auth";
import { emailEnabled, getAccountEmailOptions, type AccountEmailOptions } from "@/lib/account-email";
import { RegistrationNotice } from "../RegistrationNotice";
import styles from "../auth.module.css";

function LoginPageContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");

  const registered = searchParams.get("registered") === "1";
  const reset = searchParams.get("password_reset") === "1";
  const loggedOut = searchParams.get("logged_out") === "1";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<AccountEmailOptions | null>(null);
  const canRecover = emailEnabled(options);
  const canRegister = canRecover || options?.mode === "legacy";

  useEffect(() => {
    let active = true;
    void getAccountEmailOptions().then(options => {
      if (active) setOptions(options);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loggedOut) {
      // User explicitly requested logout; do not bounce back to next
      return;
    }
    // If already authenticated, skip login
    let active = true;
    fetchAuthStatus().then(async (status) => {
      if (!active) return;
      if (status?.authenticated) {
        const destination = await getSignInDestination(next);
        if (active) router.replace(destination);
        return;
      }
      // If no users exist yet, guide to register the first admin account
      checkIsFirstUser().then((first) => {
        if (active && first) router.replace("/register");
      });
    });
    return () => { active = false; };
  }, [router, next, loggedOut]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await login(username, password);

    if (result.ok) {
      router.replace(await getSignInDestination(next));
    } else {
      setError(
        result.error
          ? t(result.error, { defaultValue: result.error })
          : t("Login failed"),
      );
      setLoading(false);
    }
  }

  return (
    <div className={styles.panel}>
      {canRegister && (
        <nav className={styles.modeTabs} aria-label={t("Account mode")}>
          <span
            className={`${styles.modeTab} ${styles.modeTabActive}`}
            aria-current="page"
          >
            {t("Sign in")}
          </span>
          <Link href="/register" className={styles.modeTab}>
            {t("Create account")}
          </Link>
        </nav>
      )}

      <div className={styles.panelIntro}>
        <h2 className={styles.panelHeading}>{t("Sign in")}</h2>
        <p className={styles.panelSub}>
          {t("Enter courseware, classroom exercises, and analytics")}
        </p>
      </div>

      {options && !canRegister && <RegistrationNotice unavailable={options.mode === "unavailable"} />}
      {registered && (
        <p className={`${styles.message} ${styles.messageSuccess}`} role="status">
          {t("Account created! Sign in to continue.")}
        </p>
      )}
      {reset && <p className={`${styles.message} ${styles.messageSuccess}`} role="status">
        {t("Password reset. Sign in with your new password.")}
      </p>}

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="username">{t("Email or username")}</label>
          <input
            id="username"
            type="text"
            autoComplete="username"
            placeholder={t("Enter your username or email")}
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="password">{t("Password")}</label>
          <div className={styles.passwordBox}>
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder={t("Enter your password")}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-label={showPassword ? t("Hide password") : t("Show password")}
              aria-controls="password"
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? (
                <EyeOff size={18} aria-hidden="true" />
              ) : (
                <Eye size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        {canRecover && <Link className={styles.accountLink} href="/forgot-password">{t("Forgot password?")}</Link>}
        {error && (
          <p className={styles.message} role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={loading} className={styles.submit}>
          <span>{loading ? t("Signing in…") : t("Sign in")}</span>
          {!loading && <ArrowRight size={17} aria-hidden="true" />}
        </button>
      </form>
    </div>
  );
}

// Suspense fallbacks cannot call hooks from the parent's scope, so this
// needs to be a component of its own rather than an inline `{t(...)}`.
function SignInFallback() {
  const { t } = useTranslation();
  return (
    <div className={styles.panel}>
      <p className={styles.hint} role="status">
        {t("Loading sign in...")}
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<SignInFallback />}>
      <LoginPageContent />
    </Suspense>
  );
}
