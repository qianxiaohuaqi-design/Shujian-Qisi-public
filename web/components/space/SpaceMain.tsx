"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";

// Sections that own their full height + scroll (Mastery Path's list/detail
// console). They must NOT be squeezed into the centered, padded document
// container the list-style sections use.
const FULL_BLEED = ["/space/learning"];

function isFullBleed(pathname: string): boolean {
  return FULL_BLEED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Top-level modules that are already directly accessible from the main left sidebar.
// They must NOT display an unnecessary "Back to Space" link at the top level.
const SIDEBAR_TOP_LEVEL_ROUTES = [
  "/space",
  "/space/questions",
  "/space/analytics",
  "/space/learning",
];

function getContextualBackLink(pathname: string, t: (k: string) => string): { href: string; label: string } | null {
  // If it is an exact top-level route, no back button needed (navigate via left sidebar)
  if (SIDEBAR_TOP_LEVEL_ROUTES.includes(pathname)) {
    return null;
  }

  // Sub-routes under questions
  if (pathname.startsWith("/space/questions/")) {
    return { href: "/space/questions", label: "题库组卷" };
  }

  // Sub-routes under analytics
  if (pathname.startsWith("/space/analytics/")) {
    return { href: "/space/analytics", label: "学情分析" };
  }

  // All other sub-features under space (e.g. /space/chat-history, /space/personas, /space/skills, /space/mcp, /space/cli-apps)
  if (pathname.startsWith("/space/")) {
    return { href: "/space", label: "个人空间" };
  }

  return null;
}

function ContextualBackNav({ pathname }: { pathname: string }) {
  const { t } = useTranslation();
  const back = getContextualBackLink(pathname, t);
  if (!back) return null;

  return (
    <div className="mb-5">
      <Link
        href={back.href}
        className="group inline-flex items-center gap-1.5 text-[13px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
      >
        <ArrowLeft
          size={15}
          strokeWidth={1.8}
          className="transition-transform group-hover:-translate-x-0.5"
        />
        {back.label}
      </Link>
    </div>
  );
}

export default function SpaceMain({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname() ?? "";

  if (isFullBleed(pathname)) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[var(--background)]">
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-[var(--background)] [scrollbar-gutter:stable]">
      <div className="mx-auto max-w-5xl px-8 py-8 pb-12">
        <ContextualBackNav pathname={pathname} />
        {children}
      </div>
    </div>
  );
}
