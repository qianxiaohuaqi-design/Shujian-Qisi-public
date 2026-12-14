"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { accountEmailAction, emailEnabled, getAccountEmailOptions, type AccountEmailOptions } from "@/lib/account-email";
import SendAccountEmail from "../SendAccountEmail";
import styles from "../auth.module.css";

export default function BindEmailPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [options, setOptions] = useState<AccountEmailOptions | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void getAccountEmailOptions().then(value => { if (active) setOptions(value); });
    return () => { active = false; };
  }, []);

  async function bind(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const issue = await accountEmailAction("bind", { email, password, email_code: code });
    if (!issue) {
      router.replace("/profile");
      return;
    }
    setError(issue);
    setBusy(false);
  }
  return <section className={styles.panel}>
    <div className={styles.panelIntro}>
      <h2 className={styles.panelHeading}>{t("Link a recovery email")}</h2>
      <p className={styles.panelSub}>{t("You can keep signing in with your original username.")}</p>
    </div>
    {emailEnabled(options) ? <form className={styles.form} onSubmit={bind}>
      <div className={styles.field}>
        <label htmlFor="bind-email">{t("Email address")}</label>
        <input id="bind-email" type="email" required autoComplete="email" value={email}
          onChange={event => { setEmail(event.target.value); setCode(""); }} />
      </div>
      <div className={styles.field}>
        <label htmlFor="bind-password">{t("Current password")}</label>
        <input id="bind-password" type="password" required autoComplete="current-password"
          value={password} onChange={event => setPassword(event.target.value)} />
      </div>
      <SendAccountEmail options={options} email={email} password={password} kind="bind" onSent={() => setCode("")} />
      <div className={styles.field}>
        <label htmlFor="bind-code">{t("Email verification code")}</label>
        <input id="bind-code" required inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value)} />
      </div>
      {error && <p className={styles.message} role="alert">{t(error, { defaultValue: error })}</p>}
      <button type="submit" className={styles.submit} disabled={busy}>{t("Verify email address")}</button>
    </form> : options && <p className={styles.hint}>{t("Email account verification is unavailable")}</p>}
    <Link href="/profile" className={styles.accountLink}>{t("Back to profile")}</Link>
  </section>;
}
