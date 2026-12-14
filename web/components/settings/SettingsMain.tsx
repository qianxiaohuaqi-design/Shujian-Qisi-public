"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";

import SettingsBreadcrumb from "@/components/settings/SettingsBreadcrumb";
import { SettingsToolbar } from "@/components/settings/SettingsToolbar";
import { SettingsLoadStatusBanner } from "@/components/settings/SettingsLoadStatusBanner";
import { COMPETITION_MODE } from "@/lib/competition-mode";
import { SETTINGS_HUB_HREF, isNavOnlyRoute } from "@/lib/settings-nav";

const RESTRICTED_COMPETITION_PREFIXES = [
  "/settings/network",
  "/settings/agents",
];

// Two-level hub: the dashboard at `/settings` is the entry; categories with
// several settings open a sub-hub, the rest go straight to a leaf. Every page
// below the hub carries a breadcrumb top-left so the user knows where they
// are. The sticky Save Draft / Apply toolbar rides above the scroll area on
// leaf pages only — nav-only pages (hub, sub-hubs) have nothing to save.

export default function SettingsMain({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const isHub = pathname === SETTINGS_HUB_HREF;

  const isRestricted =
    COMPETITION_MODE &&
    RESTRICTED_COMPETITION_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
    );

  useEffect(() => {
    if (isRestricted) {
      router.replace(SETTINGS_HUB_HREF);
    }
  }, [isRestricted, router]);

  if (isRestricted) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center bg-[var(--background)]">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 mb-4">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold text-[var(--foreground)]">
          配置已由服务端安全托管
        </h2>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--muted-foreground)]">
          评测模式下模型服务由系统统一安全托管，不支持在前端查看或修改。正在返回设置主页...
        </p>
      </div>
    );
  }

  if (isHub) {
    return (
      <div className="h-full overflow-y-auto bg-[var(--background)] [scrollbar-gutter:stable]">
        <div className="mx-auto w-full max-w-5xl px-8 py-8 pb-12">
          {children}
        </div>
      </div>
    );
  }

  const showToolbar = !isNavOnlyRoute(pathname);

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-[var(--background)]">
      <div className="mx-auto w-full max-w-5xl px-10 pt-5">
        <SettingsBreadcrumb />
        {showToolbar && (
          <div className="mt-2">
            <SettingsToolbar />
          </div>
        )}
        <SettingsLoadStatusBanner />
      </div>
      {/* Inner scroll container. Sticky elements inside (e.g. the profile-list
          aside in ServiceConfigEditor) anchor to this ancestor instead of the
          outer flex column, so the left column stays put while the right side
          scrolls. ``min-h-0`` is required for the flex child to constrain to
          remaining space — without it, ``overflow-y-auto`` would never clip. */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
        <div className="mx-auto w-full max-w-5xl px-10 pb-16">
          <div className="mt-4">{children}</div>
        </div>
      </div>
    </div>
  );
}
