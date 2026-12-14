"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { accountEmailAction } from "@/lib/account-email";
import styles from "../auth.module.css";

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function reset(event: React.FormEvent) {
    event.preventDefault();
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (!token) { setError("The verification code or link is invalid or expired"); return; }
    if (password !== confirmation) { setError("Passwords do not match"); return; }
    setBusy(true);
    setError("");
    const issue = await accountEmailAction("recovery/reset", { token, password });
    if (!issue) {
      router.replace("/login?password_reset=1");
      return;
    }
    setError(issue);
    setBusy(false);
  }

  return <section className={styles.panel}>
    <div className={styles.panelIntro}>
      <h2 className={styles.panelHeading}>{t("Set a new password")}</h2>
    </div>
    <form onSubmit={reset} className={styles.form}>
      <div className={styles.field}>
        <label htmlFor="reset-password">{t("New password")}</label>
        <input id="reset-password" type="password" minLength={8} required autoComplete="new-password"
          value={password} onChange={event => setPassword(event.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor="reset-confirmation">{t("Confirm password")}</label>
        <input id="reset-confirmation" type="password" minLength={8} required autoComplete="new-password"
          value={confirmation} onChange={event => setConfirmation(event.target.value)} />
      </div>
      {error && <p className={styles.message} role="alert">{t(error, { defaultValue: error })}</p>}
      <button className={styles.submit} disabled={busy}>{t("Reset password")}</button>
    </form>
    <Link href="/forgot-password" className={styles.accountLink}>{t("Request another reset link")}</Link>
  </section>;
}
