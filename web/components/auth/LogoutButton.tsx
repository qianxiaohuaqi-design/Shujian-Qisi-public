"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { logout } from "@/lib/auth";
import { useAuthStatus } from "@/hooks/useAuthStatus";

interface LogoutButtonProps {
  collapsed?: boolean;
}

export function LogoutButton({ collapsed = false }: LogoutButtonProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const { enabled } = useAuthStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!enabled) return null;

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await logout();
      if (typeof window !== "undefined") {
        window.location.href = "/login?logged_out=1";
      } else {
        router.replace("/login");
      }
    } catch {
      setError(t("Sign out failed. Please retry."));
    } finally {
      setBusy(false);
    }
  }

  if (collapsed) {
    return <div>
      <button
        onClick={handleLogout}
        disabled={busy}
        aria-busy={busy}
        className="rounded-lg p-2 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--background)]/50 hover:text-red-500"
        aria-label={t("Sign out")}
        title={error || t("Sign out")}
      >
        <LogOut size={16} strokeWidth={1.5} />
      </button>
      {error && <span role="alert" className="sr-only">{error}</span>}
    </div>;
  }

  return <div>
    <button
      onClick={handleLogout}
      disabled={busy}
      aria-busy={busy}
      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--background)]/50 hover:text-red-500"
    >
      <LogOut size={16} strokeWidth={1.5} />
      <span>{t("Sign out")}</span>
    </button>
    {error && <p role="alert" className="px-3 pb-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
  </div>;
}
