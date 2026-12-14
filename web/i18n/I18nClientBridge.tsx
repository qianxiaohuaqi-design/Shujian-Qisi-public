"use client";

import { useEffect } from "react";
import { useSelectedLayoutSegment } from "next/navigation";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { AppShellProvider, useAppShell } from "@/context/AppShellContext";
import { COMPETITION_MODE } from "@/lib/competition-mode";
import zhApp from "@/locales/zh/app.json";
import { I18nProvider } from "./I18nProvider";

// Public account pages render before an account's language preferences are known.
// Use the same Chinese resources during prerender and hydration.
const authI18n = createInstance();
void authI18n.init({
  lng: "zh",
  resources: { zh: { app: zhApp } },
  defaultNS: "app",
  keySeparator: false,
  interpolation: { escapeValue: false },
  initAsync: false,
});

function AccountLanguage({ children }: { children: React.ReactNode }) {
  const { language } = useAppShell();
  return <I18nProvider language={language}>{children}</I18nProvider>;
}

export function I18nClientBridge({ children }: { children: React.ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const chineseAuth = COMPETITION_MODE && segment === "(auth)";
  useEffect(() => {
    if (chineseAuth) document.documentElement.lang = "zh-CN";
  }, [chineseAuth]);

  if (chineseAuth) {
    return <I18nextProvider i18n={authI18n}>{children}</I18nextProvider>;
  }
  return (
    <AppShellProvider>
      <AccountLanguage>{children}</AccountLanguage>
    </AppShellProvider>
  );
}
