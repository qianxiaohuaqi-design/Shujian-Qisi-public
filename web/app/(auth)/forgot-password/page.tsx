"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { emailEnabled, getAccountEmailOptions, type AccountEmailOptions } from "@/lib/account-email";
import SendAccountEmail from "../SendAccountEmail";
import styles from "../auth.module.css";

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [options, setOptions] = useState<AccountEmailOptions | null>(null);
  useEffect(() => {
    let active = true;
    void getAccountEmailOptions().then(value => { if (active) setOptions(value); });
    return () => { active = false; };
  }, []);
  return <section className={styles.panel}>
    <div className={styles.panelIntro}>
      <h2 className={styles.panelHeading}>{t("Reset your password")}</h2>
      <p className={styles.panelSub}>{t("Enter the verified email for your account.")}</p>
    </div>
    {emailEnabled(options) ? <div className={styles.form}>
      <div className={styles.field}>
        <label htmlFor="recovery-email">{t("Email address")}</label>
        <input id="recovery-email" type="email" autoComplete="email" value={email}
          onChange={event => setEmail(event.target.value)} />
      </div>
      <SendAccountEmail options={options} email={email} kind="recovery" />
    </div> : options && <p className={styles.hint}>{t("Email account verification is unavailable")}</p>}
    <Link href="/login" className={styles.accountLink}>{t("Back to sign in")}</Link>
  </section>;
}
