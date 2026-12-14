"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  register, checkIsFirstUser, fetchAuthStatus, getSignInDestination,
  type RegistrationIntent,
} from "@/lib/auth";
import { COMPETITION_MODE } from "@/lib/competition-mode";
import { emailEnabled, getAccountEmailOptions, type AccountEmailOptions } from "@/lib/account-email";
import SendAccountEmail from "../SendAccountEmail";
import { RegistrationNotice } from "../RegistrationNotice";
import styles from "../auth.module.css";

export default function RegisterPage() {
  const { t } = useTranslation();
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailOptions, setEmailOptions] = useState<AccountEmailOptions | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isFirst, setIsFirst] = useState(false);
  const [checkingFirst, setCheckingFirst] = useState(true);
  const [intent, setIntent] = useState<RegistrationIntent>();
  const heading = useRef<HTMLHeadingElement>(null);
  const verifiedRegistration = emailEnabled(emailOptions);
  const registrationBlocked = !verifiedRegistration && emailOptions?.mode !== "legacy";
  const chooseIntent = (COMPETITION_MODE || verifiedRegistration) && !isFirst && !intent;

  function selectIntent(next?: RegistrationIntent) {
    setIntent(next);
    setError("");
    heading.current?.focus();
  }

  useEffect(() => {
    // Redirect if already logged in
    let active = true;
    fetchAuthStatus().then(async (status) => {
      if (active && status?.authenticated) {
        const destination = await getSignInDestination();
        if (active) router.replace(destination);
      }
    });

    // Check if this will be the first (admin) user
    Promise.all([checkIsFirstUser(), getAccountEmailOptions()]).then(([first, options]) => {
      if (!active) return;
      setEmailOptions(options);
      setIsFirst(first && options.mode === "legacy");
      setCheckingFirst(false);
    });
    return () => { active = false; };
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (checkingFirst || chooseIntent || registrationBlocked) return;
    setError("");

    if (password !== confirmPassword) {
      setError(t("Passwords do not match"));
      return;
    }

    setLoading(true);
    const result = await register(username, password, intent, verifiedRegistration
      ? { email_code: emailCode, nickname }
      : undefined);

    if (result.ok) {
      router.replace("/login?registered=1");
    } else {
      setError(result.error ? t(result.error, { defaultValue: result.error }) : t("Registration failed"));
      setLoading(false);
    }
  }

  return (
    <div className={styles.panel}>
      <nav className={styles.modeTabs} aria-label={t("Account mode")}>
        <Link href="/login" className={styles.modeTab}>
          {t("Sign in")}
        </Link>
        <span
          className={`${styles.modeTab} ${styles.modeTabActive}`}
          aria-current="page"
        >
          {registrationBlocked && !checkingFirst ? t("Registration") : t("Create account")}
        </span>
      </nav>

      <div className={styles.panelIntro}>
        <h2 className={styles.panelHeading} ref={heading} tabIndex={-1}>
          {checkingFirst ? t("Create your account")
            : registrationBlocked ? t("Registration")
            : chooseIntent ? t("Choose how to register")
            : intent === "teacher" ? t("Teacher registration")
            : intent === "student" ? t("Student registration")
            : t("Create your account")}
        </h2>
        {intent === "teacher" && (
          <p className={styles.panelSub}>{t("An administrator will review your request for teaching access.")}</p>
        )}
      </div>

      {checkingFirst ? (
        <p className={styles.hint} role="status">{t("Checking registration options…")}</p>
      ) : registrationBlocked ? (
        <RegistrationNotice unavailable={emailOptions?.mode === "unavailable"} />
      ) : chooseIntent ? (
        <div className={styles.registrationChoices}>
          <button type="button" onClick={() => selectIntent("student")}>
            <span>
              <strong>{t("Student registration")}</strong>
              <small>{t("Join a class and complete assignments.")}</small>
            </span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => selectIntent("teacher")}>
            <span>
              <strong>{t("Teacher registration")}</strong>
              <small>{t("Apply to create courses and publish assignments.")}</small>
            </span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          {intent && (
            <button
              type="button"
              className={styles.changeRegistration}
              disabled={loading}
              onClick={() => selectIntent()}
            >
              <ArrowLeft size={15} aria-hidden="true" /> {t("Change registration type")}
            </button>
          )}
          {!checkingFirst && isFirst && (
            <p className={`${styles.message} ${styles.messageSuccess}`} role="status">
              <strong>{t("First user:")}</strong>{" "}
              {t(
                "You will be granted admin privileges and can manage other users from the admin dashboard.",
              )}
            </p>
          )}

          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.field}>
              <label htmlFor="username">{t(verifiedRegistration ? "Email address" : "Email or username")}</label>
              <input
                id="username"
                type={verifiedRegistration ? "email" : "text"}
                autoComplete={verifiedRegistration ? "email" : "username"}
                placeholder={t(verifiedRegistration ? "Enter your email address" : "Enter your username or email")}
                required
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setEmailCode("");
                }}
              />
            </div>
            {verifiedRegistration && <>
              <SendAccountEmail options={emailOptions} email={username} kind="register" onSent={() => setEmailCode("")} />
              <div className={styles.field}>
                <label htmlFor="email-code">{t("Email verification code")}</label>
                <input id="email-code" required inputMode="numeric" autoComplete="one-time-code"
                  pattern="[0-9]{6}" maxLength={6} value={emailCode} onChange={event => setEmailCode(event.target.value)} />
              </div>
              <div className={styles.field}>
                <label htmlFor="nickname">{t("Display name")}</label>
                <input id="nickname" required autoComplete="nickname" maxLength={32}
                  aria-describedby="nickname-hint" value={nickname} onChange={event => setNickname(event.target.value)} />
                <p id="nickname-hint" className={styles.hint}>{t("Shown in class lists. You can use a nickname.")}</p>
              </div>
            </>}
            <div className={styles.field}>
              <label htmlFor="password">{t("Password")}</label>
              <div className={styles.passwordBox}>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  aria-describedby="password-hint"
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
              <p id="password-hint" className={styles.hint}>
                {t("At least 8 characters")}
              </p>
            </div>
            <div className={styles.field}>
              <label htmlFor="confirmPassword">{t("Confirm password")}</label>
              <input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder={t("Re-enter your password")}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            {error && (
              <p className={styles.message} role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={loading} className={styles.submit}>
              <span>{loading ? t("Creating account…") : t("Create account")}</span>
              {!loading && <ArrowRight size={17} aria-hidden="true" />}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
