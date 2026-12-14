"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAppShell } from "@/context/AppShellContext";
import {
  BookOpen,
  BookText,
  Bot,
  Brain,
  ChartNoAxesCombined,
  CircleHelp,
  ChevronDown,
  Github,
  GraduationCap,
  FolderOpen,
  House,
  LayoutGrid,
  Library,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import SessionList from "@/components/SessionList";
import { useSidebarDrawer } from "@/components/layout/AppShell";
import { useDevice } from "@/hooks/useDevice";
import { VersionBadge } from "@/components/sidebar/VersionBadge";
import type { SessionSummary } from "@/lib/session-api";
import { Tooltip } from "@/components/ui/Tooltip";
import { useCapabilityAccess } from "@/components/access/CapabilityAccessContext";
import type { Capability } from "@/lib/capability-routes";
import {
  COMPETITION_MODE,
  COMPETITION_PRIMARY_NAV,
  COMPETITION_PRODUCT_NAME,
  COMPETITION_PRODUCT_DESCRIPTION,
  COMPETITION_SECONDARY_NAV,
  COMPETITION_TEACHER_GROUPS,
  selectCompetitionNavigation,
  teacherNavigationHref,
} from "@/lib/competition-mode";
import { useTeachingNavigation } from "@/features/teaching/navigation-context";

interface NavEntry {
  href: string;
  label: string;
  icon: LucideIcon;
  tooltipKey?: string;
  /** Model capability this feature needs; locked when the user lacks it. */
  requires?: Capability;
}

const PRIMARY_NAV: NavEntry[] = [
  { href: "/teaching", label: "教学中心", icon: GraduationCap },
  {
    href: "/home",
    label: "Home",
    icon: House,
    tooltipKey: "Home tooltip",
    requires: "llm",
  },
  {
    href: "/courseware",
    label: "可视化课件",
    icon: Presentation,
    tooltipKey: "Courseware tooltip",
    requires: "llm",
  },
  {
    // My Agents is its own top-level feature (pulled out of the Learning
    // Space): connect a live local Claude Code / Codex to consult in chat,
    // and manage imported agent conversations. Ungated — managing connections
    // and imports needs no per-user model grant.
    href: "/agents",
    label: "My Agents",
    icon: Bot,
    tooltipKey: "Agents tooltip",
  },
  {
    href: "/book",
    label: "Book",
    icon: Library,
    tooltipKey: "Book tooltip",
    requires: "llm",
  },
  {
    href: "/space",
    label: "Learning Space",
    icon: LayoutGrid,
    tooltipKey: "Space tooltip",
  },
];

function isItemActive(itemHref: string, currentPath: string): boolean {
  if (itemHref === "/space") {
    if (
      currentPath.startsWith("/space/questions") ||
      currentPath.startsWith("/space/analytics") ||
      currentPath.startsWith("/space/learning")
    ) {
      return false;
    }
    return currentPath === "/space" || currentPath.startsWith("/space/");
  }
  return currentPath.startsWith(itemHref);
}

// Competition mode exposes focused shortcuts into the existing Learning Space.
// They remain separate so disabling the flag restores the upstream navigation
// without changing its order or labels.
const COMPETITION_ONLY_NAV: NavEntry[] = [
  { href: "/space/analytics", label: "学情分析", icon: ChartNoAxesCombined },
  {
    href: "/space/learning",
    label: "精通之路",
    icon: GraduationCap,
    requires: "llm",
  },
  {
    href: "/space/questions",
    label: "题库组卷",
    icon: Library,
    requires: "llm",
  },
];

const SECONDARY_NAV: NavEntry[] = [
  {
    // Memory is its own top-level console (pulled out of the Learning Space):
    // a place to inspect and curate the tutor's long-term memory, not a daily
    // workspace. Never gated — memory has no per-user model requirement.
    href: "/memory",
    label: "Memory",
    icon: Brain,
    tooltipKey: "Memory tooltip",
  },
  {
    // Knowledge Center sits just above Settings: it's a console for managing
    // KBs and retrieval engines, not a daily workspace. Never gated — embedding
    // / search are shared admin infrastructure, no per-user model grant needed.
    href: "/knowledge",
    label: "Knowledge Center",
    icon: BookOpen,
    tooltipKey: "Knowledge tooltip",
  },
  { href: "/settings", label: "Settings", icon: Settings },
];
const COMPETITION_NAV_ENTRIES = [...PRIMARY_NAV, ...COMPETITION_ONLY_NAV];
const VISIBLE_PRIMARY_NAV = COMPETITION_MODE
  ? selectCompetitionNavigation(
      COMPETITION_NAV_ENTRIES,
      COMPETITION_PRIMARY_NAV,
    )
  : PRIMARY_NAV;
const VISIBLE_SECONDARY_NAV = COMPETITION_MODE
  ? selectCompetitionNavigation([
      { href: "/guide", label: "使用指南", icon: CircleHelp },
      ...SECONDARY_NAV,
    ], COMPETITION_SECONDARY_NAV)
  : SECONDARY_NAV;
const TEACHER_GROUPS = COMPETITION_TEACHER_GROUPS.map(group => ({
  ...group,
  items: selectCompetitionNavigation<NavEntry>([
    ...COMPETITION_NAV_ENTRIES,
    { href: "/teaching/publications", label: "发布与记录", icon: BookText },
    { href: "/teaching/resources", label: "资源库", icon: FolderOpen },
  ], group.items),
}));
const CHAT = VISIBLE_PRIMARY_NAV.find(item => item.href === "/home")!;
const SPACE = VISIBLE_PRIMARY_NAV.find(item => item.href === "/space")!;
const GITHUB_REPO_URL = "https://github.com/HKUDS/DeepTutor";
const DOCS_URL = "https://deeptutor.info/";
const RECENTS_COLLAPSED_KEY = "deeptutor.sidebar.recentsCollapsed";

interface SidebarShellProps {
  sessions?: SessionSummary[];
  activeSessionId?: string | null;
  loadingSessions?: boolean;
  showSessions?: boolean;
  /** Clicking the Chat nav item resets to a fresh session via this handler. */
  onNewChat?: () => void;
  onSelectSession?: (sessionId: string) => void | Promise<void>;
  onRenameSession?: (sessionId: string, title: string) => void | Promise<void>;
  onDeleteSession?: (sessionId: string) => void | Promise<void>;
  /**
   * Footer content rendered below the nav. Pass a render function to receive
   * the current ``collapsed`` state so footer items (e.g. Admin / Sign out) can
   * switch to their icon-only variant when the rail is collapsed.
   */
  footerSlot?: ReactNode | ((collapsed: boolean) => ReactNode);
}

export function SidebarShell({
  sessions = [],
  activeSessionId = null,
  loadingSessions = false,
  showSessions = false,
  onNewChat,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  footerSlot,
}: SidebarShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useTranslation();
  const { has } = useCapabilityAccess();
  const { sidebarCollapsed, setSidebarCollapsed: setCollapsed } = useAppShell();
  const { isMobile } = useDevice();
  const drawer = useSidebarDrawer();
  const { teacher, groups, setExpanded } = useTeachingNavigation();
  const teacherNav = COMPETITION_MODE && teacher === true;
  const loadingTeachingNav = COMPETITION_MODE && teacher === null;
  const navPath = teacherNav ? teacherNavigationHref(pathname) : pathname;
  const isActive = (href: string) => teacherNav && href === "/teaching"
    ? navPath === href : isItemActive(href, navPath);
  const activeGroup = TEACHER_GROUPS.find(group =>
    group.items.some(item => isActive(item.href))
  )?.id;
  const primaryItems = teacherNav
    ? [CHAT, ...TEACHER_GROUPS.flatMap(group => group.items), SPACE]
    : loadingTeachingNav ? [CHAT, SPACE] : VISIBLE_PRIMARY_NAV;

  // Inside the mobile drawer the icon-only rail is pointless — the panel is
  // already hidden when you don't want it, so it always opens fully expanded
  // regardless of the persisted desktop preference.
  const collapsed = sidebarCollapsed && !isMobile;

  /** Dismiss the drawer on nav clicks that actually navigate in-place. */
  const closeDrawerOnNav = (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)
      return;
    drawer?.close();
  };

  const navLocked = (item: NavEntry) =>
    item.requires ? !has(item.requires) : false;
  const lockedTooltip = t("Locked — contact your administrator to get access.");
  const renderedFooter =
    typeof footerSlot === "function" ? footerSlot(collapsed) : footerSlot;
  const [recentsCollapsed, setRecentsCollapsed] = useState(false);

  // Hydrate Recents collapse from localStorage after first render to stay SSR-safe.
  useEffect(() => {
    if (typeof window === "undefined") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecentsCollapsed(
      window.localStorage.getItem(RECENTS_COLLAPSED_KEY) === "1",
    );
  }, []);

  const toggleRecents = () => {
    setRecentsCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(RECENTS_COLLAPSED_KEY, next ? "1" : "0");
      }
      return next;
    });
  };

  const handleHomeClick = (event: React.MouseEvent) => {
    // Always reset to a fresh session (mirrors the old "New Chat" affordance);
    // let modifier-clicks fall through to default Link behavior so middle-click
    // open-in-new-tab still works.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)
      return;
    event.preventDefault();
    drawer?.close();
    onNewChat?.();
    router.push("/home");
  };

  const renderPrimaryLink = (item: NavEntry) => {
    const active = isActive(item.href);
    const locked = navLocked(item);
    if (locked) {
      return (
        <Tooltip
          key={item.href}
          label={t(item.label)}
          description={lockedTooltip}
          side="right"
        >
          <div
            aria-label={`${t(item.label)} — ${lockedTooltip}`}
            aria-disabled
            className="flex cursor-not-allowed items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] text-[var(--muted-foreground)]/40"
          >
            <item.icon size={16} strokeWidth={1.5} />
            <span>{t(item.label)}</span>
            <Lock size={13} strokeWidth={1.8} className="ml-auto" />
          </div>
        </Tooltip>
      );
    }
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        onClick={
          item.href === "/home" ? handleHomeClick : closeDrawerOnNav
        }
        className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] transition-colors ${
          active
            ? (COMPETITION_MODE ? "brand-nav-active font-medium" : "bg-[var(--accent)] font-medium text-[var(--foreground)]")
            : "text-[var(--foreground)]/85 hover:bg-[var(--background)]/60 hover:text-[var(--foreground)]"
        }`}
      >
        <item.icon size={16} strokeWidth={active ? 1.9 : 1.5} />
        <span>{t(item.label)}</span>
      </Link>
    );
  };

  /* ---- Collapsed state ---- */
  if (collapsed) {
    return (
      <aside className="group/sb relative flex h-dvh w-[60px] shrink-0 flex-col items-center bg-[var(--secondary)] py-3 transition-all duration-200">
        {/* Header: logo + collapse toggle (toggle replaces logo on hover) */}
        <div className="relative mb-2 flex h-9 w-9 items-center justify-center">
          <Link
            href="/"
            aria-label={COMPETITION_MODE ? COMPETITION_PRODUCT_NAME : "DeepTutor"}
            className="flex items-center justify-center transition-opacity duration-150 group-hover/sb:opacity-0"
          >
            <Image
              src={COMPETITION_MODE ? "/shujian-mark.svg" : "/logo.png"}
              alt={COMPETITION_MODE ? COMPETITION_PRODUCT_NAME : "DeepTutor"}
              width={28}
              height={28}
              className="h-7 w-7 rounded-lg"
            />
          </Link>
          <button
            onClick={() => setCollapsed(false)}
            className="absolute inset-0 flex items-center justify-center rounded-lg text-[var(--muted-foreground)] opacity-0 transition-all duration-150 hover:bg-[var(--background)]/60 hover:text-[var(--foreground)] group-hover/sb:opacity-100"
            aria-label={t("Expand sidebar")}
          >
            <PanelLeftOpen size={16} />
          </button>
        </div>

        {/* Primary nav */}
        <nav className="mt-1 flex w-full flex-col items-center gap-1 px-1.5">
          {primaryItems.map((item) => {
            const active = isActive(item.href);
            const locked = navLocked(item);
            const description = locked
              ? lockedTooltip
              : item.tooltipKey
                ? t(item.tooltipKey)
                : undefined;
            if (locked) {
              return (
                <Tooltip
                  key={item.href}
                  label={t(item.label)}
                  description={description}
                  side="right"
                >
                  <div
                    aria-label={`${t(item.label)} — ${lockedTooltip}`}
                    aria-disabled
                    className="relative flex h-9 w-9 cursor-not-allowed items-center justify-center rounded-xl text-[var(--muted-foreground)]/40"
                  >
                    <item.icon size={18} strokeWidth={1.6} />
                    <Lock
                      size={10}
                      strokeWidth={2}
                      className="absolute bottom-1 right-1 text-[var(--muted-foreground)]/70"
                    />
                  </div>
                </Tooltip>
              );
            }
            return (
              <Tooltip
                key={item.href}
                label={t(item.label)}
                description={description}
                side="right"
              >
                <Link
                  href={item.href}
                  onClick={item.href === "/home" ? handleHomeClick : undefined}
                  aria-label={t(item.label)}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-150 ${
                    active
                      ? "bg-[var(--accent)] text-[var(--foreground)] shadow-sm"
                      : "text-[var(--foreground)]/85 hover:bg-[var(--background)]/60 hover:text-[var(--foreground)]"
                  }`}
                >
                  <item.icon size={18} strokeWidth={active ? 2 : 1.6} />
                </Link>
              </Tooltip>
            );
          })}
        </nav>

        <div className="flex-1" />

        {/* Secondary nav + footer */}
        <div className="flex w-full flex-col items-center gap-1 px-1.5">
          <div className="my-1 h-px w-7 bg-[var(--border)]/40" />
          {VISIBLE_SECONDARY_NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={t(item.label) as string}
                aria-label={t(item.label)}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-150 ${
                  active
                    ? "bg-[var(--accent)] text-[var(--foreground)] shadow-sm"
                    : "text-[var(--foreground)]/85 hover:bg-[var(--background)]/60 hover:text-[var(--foreground)]"
                }`}
              >
                <item.icon size={18} strokeWidth={active ? 2 : 1.6} />
              </Link>
            );
          })}
          {renderedFooter}
          {!COMPETITION_MODE && (
            <>
              <a
                href={DOCS_URL}
                target="_blank"
                rel="noreferrer noopener"
                title={t("Docs") as string}
                aria-label={t("Docs") as string}
                className="mt-1 flex h-9 w-9 items-center justify-center rounded-xl text-[var(--muted-foreground)]/70 transition-colors hover:bg-[var(--background)]/50 hover:text-[var(--foreground)]"
              >
                <BookText size={15} strokeWidth={1.6} />
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer noopener"
                title="GitHub"
                aria-label="GitHub"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--muted-foreground)]/70 transition-colors hover:bg-[var(--background)]/50 hover:text-[var(--foreground)]"
              >
                <Github size={15} strokeWidth={1.6} />
              </a>
            </>
          )}
          {!COMPETITION_MODE && <VersionBadge collapsed />}
        </div>
      </aside>
    );
  }

  /* ---- Expanded state ---- */
  return (
    <aside className="flex w-[220px] h-dvh shrink-0 flex-col overflow-y-auto bg-[var(--secondary)] transition-all duration-200">
      {/* Header: logo + collapse toggle */}
      <div className="flex h-[68px] items-center justify-between px-3.5">
        <Link href="/" className="group flex min-w-0 items-center gap-2.5">
          <Image
            src={COMPETITION_MODE ? "/shujian-mark.svg" : "/logo.png"}
            alt={COMPETITION_MODE ? COMPETITION_PRODUCT_NAME : "DeepTutor"}
            width={COMPETITION_MODE ? 32 : 22}
            height={COMPETITION_MODE ? 32 : 22}
            className={`${COMPETITION_MODE ? "h-8 w-8 rounded-[10px]" : "h-[22px] w-[22px]"} shrink-0 transition-transform duration-200 group-hover:scale-105`}
          />
          {COMPETITION_MODE ? (
            <span className="min-w-0 leading-none text-[var(--foreground)]">
              <strong className="block truncate text-[17px] font-semibold tracking-[0.04em]">
                {COMPETITION_PRODUCT_NAME}
              </strong>
              <span className="mt-1 block truncate text-[10px] tracking-[0.08em] text-[var(--muted-foreground)]">
                {COMPETITION_PRODUCT_DESCRIPTION}
              </span>
            </span>
          ) : (
            <Image
              src="/banner.png"
              alt="DeepTutor"
              width={897}
              height={236}
              priority
              className="h-[22px] w-auto transition-transform duration-200 group-hover:scale-105"
            />
          )}
        </Link>
        {/* The rail is a desktop affordance; in the drawer the scrim and the
            top-bar toggle already own "make this go away". */}
        <button
          onClick={() => setCollapsed(true)}
          className="rounded-md p-1 text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] max-md:hidden"
          aria-label={t("Collapse sidebar")}
        >
          <PanelLeftClose size={15} />
        </button>
      </div>

      {/* Primary nav */}
      <nav aria-label="主导航" className="shrink-0 px-2 pt-1">
        <div className="space-y-px">
          {teacherNav ? (
            <>
              {renderPrimaryLink(CHAT)}
              {TEACHER_GROUPS.map(group => {
                const Icon = group.id === "management" ? GraduationCap : FolderOpen;
                const expanded = groups[group.id] ?? (group.id === "management" || activeGroup === group.id);
                return (
                  <div key={group.id}>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={`teacher-nav-${group.id}`}
                      onClick={() => setExpanded(group.id, !expanded)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13.5px] hover:bg-[var(--background)]/60 ${activeGroup === group.id ? "brand-nav-active font-medium" : ""}`}
                    >
                      <Icon size={16} strokeWidth={1.5} />
                      <span>{group.label}</span>
                      <ChevronDown size={13} className={`ml-auto ${expanded ? "" : "-rotate-90"}`} />
                    </button>
                    <div
                      id={`teacher-nav-${group.id}`}
                      hidden={!expanded}
                      className="my-1 ml-5 space-y-px border-l border-[var(--border)] pl-1.5"
                    >
                      {group.items.map(renderPrimaryLink)}
                    </div>
                  </div>
                );
              })}
              {renderPrimaryLink(SPACE)}
            </>
          ) : primaryItems.map(renderPrimaryLink)}
        </div>
      </nav>

      {/* Chat history — its own region below the nav, takes remaining height */}
      {showSessions && onSelectSession && onRenameSession && onDeleteSession ? (
        <section
          className={`mt-4 flex min-h-0 flex-col ${
            recentsCollapsed ? "" : "flex-1"
          }`}
        >
          <button
            type="button"
            onClick={toggleRecents}
            className="group/recents mx-2 flex items-center justify-between rounded-md px-2 py-1 text-left text-[11.5px] font-normal text-[var(--muted-foreground)]/60 transition-colors hover:bg-[var(--background)]/40 hover:text-[var(--muted-foreground)]"
            aria-expanded={!recentsCollapsed}
            aria-label={
              recentsCollapsed
                ? (t("Show recents") as string)
                : (t("Hide recents") as string)
            }
          >
            <span>{t("Recents")}</span>
            <ChevronDown
              size={13}
              strokeWidth={1.7}
              className={`transition-all duration-200 ${
                recentsCollapsed
                  ? "-rotate-90 opacity-60"
                  : "rotate-0 opacity-0 group-hover/recents:opacity-60"
              }`}
            />
          </button>
          {!recentsCollapsed && (
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-0.5">
              <SessionList
                sessions={sessions}
                activeSessionId={activeSessionId}
                loading={loadingSessions}
                onSelect={(sessionId) => {
                  drawer?.close();
                  return onSelectSession(sessionId);
                }}
                onRename={onRenameSession}
                onDelete={onDeleteSession}
                compact
              />
            </div>
          )}
        </section>
      ) : null}

      {/* When recents is collapsed or unavailable, fill the gap above the footer. */}
      {(!showSessions ||
        !onSelectSession ||
        !onRenameSession ||
        !onDeleteSession ||
        recentsCollapsed) && <div className="flex-1" />}

      {/* Secondary nav + footer */}
      <div className="border-t border-[var(--border)]/40 px-2 py-2">
        {VISIBLE_SECONDARY_NAV.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={closeDrawerOnNav}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] transition-colors ${
                active
                  ? "bg-[var(--accent)] font-medium text-[var(--foreground)]"
                  : "text-[var(--foreground)]/85 hover:bg-[var(--background)]/60 hover:text-[var(--foreground)]"
              }`}
            >
              <item.icon size={16} strokeWidth={active ? 1.9 : 1.5} />
              <span>{t(item.label)}</span>
            </Link>
          );
        })}
        {renderedFooter}
        {/* The competition build used to print a year + edition caption here.
            That was dropped: the version badge belongs to the upstream product,
            and a hardcoded year string in the competitor's sidebar reads as
            stale the moment the year rolls over. Render the footer row only in
            non-competition mode, which is the only branch that still has items
            (VersionBadge + docs/repo links). */}
        {!COMPETITION_MODE && (
          <div className="mt-0.5 flex items-center gap-0.5">
            <VersionBadge />
            <a
              href={DOCS_URL}
              target="_blank"
              rel="noreferrer noopener"
              title={t("Docs") as string}
              aria-label={t("Docs") as string}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--muted-foreground)]/55 transition-colors hover:bg-[var(--background)]/50 hover:text-[var(--muted-foreground)]"
            >
              <BookText size={13} strokeWidth={1.7} />
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer noopener"
              title="GitHub"
              aria-label="GitHub"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--muted-foreground)]/55 transition-colors hover:bg-[var(--background)]/50 hover:text-[var(--muted-foreground)]"
            >
              <Github size={13} strokeWidth={1.7} />
            </a>
          </div>
        )}
      </div>
    </aside>
  );
}
