"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { accountEmailAction, type AccountEmailOptions } from "@/lib/account-email";
import styles from "./auth.module.css";

type Widget = {
  render(container: HTMLElement, configuration: Record<string, unknown>): string;
  remove(id: string): void;
};

function HumanCheck({ options, action, onToken }: {
  options: Extract<AccountEmailOptions, { sitekey: string }>;
  action: string;
  onToken: (value: string) => void;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = container.current;
    const widget = (window as Window & { turnstile?: Widget }).turnstile;
    if (!ready || !element || !widget) return;
    const id = widget.render(element, {
      sitekey: options.sitekey,
      action,
      size: "flexible",
      callback: onToken,
      "expired-callback": () => onToken(""),
      "error-callback": () => {
        onToken("");
        setFailed(true);
      },
    });
    return () => widget.remove(id);
  }, [action, onToken, options.sitekey, ready]);

  const hostname = options.widget_host === "challenges.cloudflare-cn.com"
    ? options.widget_host : "challenges.cloudflare.com";
  return <>
    <Script
      src={`https://${hostname}/turnstile/v0/api.js?render=explicit`}
      onReady={() => { setReady(true); setFailed(false); }}
      onError={() => setFailed(true)}
    />
    <div ref={container} />
    {failed && <p role="alert" className={styles.message}>{t("Human verification is temporarily unavailable")}</p>}
  </>;
}

export default function SendAccountEmail({ options, email, kind, password, onSent }: {
  options: Extract<AccountEmailOptions, { sitekey: string }>;
  email: string;
  kind: "register" | "recovery" | "bind";
  password?: string;
  onSent?: () => void;
}) {
  const { t } = useTranslation();
  const [token, setToken] = useState("");
  const [version, setVersion] = useState(0);
  const [sending, setSending] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const preview = options.mode === "preview";

  useEffect(() => {
    if (!cooldownUntil) return;
    const timer = window.setTimeout(() => setCooldownUntil(0), Math.max(0, cooldownUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [cooldownUntil]);

  async function send() {
    setError("");
    setSent(false);
    setSending(true);
    const issue = await accountEmailAction(kind + "/send", {
      email, challenge: preview ? undefined : token, password,
    });
    setToken("");
    setVersion(n => n + 1);
    setSending(false);
    if (issue) setError(issue);
    else {
      setSent(true);
      setCooldownUntil(Date.now() + 60_000);
      onSent?.();
    }
  }

  return <div className={styles.emailActions}>
    {preview
      ? <p className={styles.hint}>{t("Local preview saves messages to the simulated inbox.")}</p>
      : <HumanCheck key={version} options={options} action={`account-${kind}`} onToken={setToken} />}
    <button
      type="button"
      className={styles.emailButton}
      disabled={(!preview && !token) || !email.includes("@") || (kind === "bind" && !password) || sending || !!cooldownUntil}
      onClick={() => void send()}
    >
      {t(sending ? "Sending email…" : cooldownUntil ? "Wait before resending" : kind === "recovery" ? "Send reset link" : "Send email code")}
    </button>
    {sent && <p className={styles.hint} role="status">
      {t(preview ? "Check the local simulated inbox for the message." : kind === "recovery"
        ? "If this email is verified for an account, a reset link will arrive shortly."
        : "Check your inbox for the verification code.")}
    </p>}
    {error && <p className={styles.message} role="alert">{t(error, { defaultValue: error })}</p>}
  </div>;
}
