export const COMPETITION_MODE =
  process.env.NEXT_PUBLIC_COMPETITION_MODE !== "false";

export const COMPETITION_PRODUCT_NAME = "数见·启思";
export const COMPETITION_PRODUCT_DESCRIPTION = "空间解析几何教学辅助智能体";
export const COMPETITION_TAGLINE = "看见数学，启发思考";

export interface CompetitionNavConfig {
  href: string;
  label: string;
}

export const COMPETITION_PRIMARY_NAV: CompetitionNavConfig[] = [
  { href: "/home", label: "智能对话" },
  { href: "/courseware", label: "可视化课件" },
  { href: "/teaching", label: "教学中心" },
  { href: "/space/analytics", label: "个人学情分析" },
  { href: "/space", label: "个人空间" },
];

export const COMPETITION_SECONDARY_NAV: CompetitionNavConfig[] = [
  { href: "/guide", label: "使用指南" },
  { href: "/memory", label: "记忆中心" },
  { href: "/knowledge", label: "知识中心" },
  { href: "/settings", label: "设置" },
];

export const COMPETITION_TEACHER_GROUPS = [
  { id: "management", label: "教学管理", items: [
    { href: "/teaching", label: "课程与班级" },
    { href: "/teaching/publications", label: "发布与记录" },
    { href: "/space/analytics", label: "学情分析" },
  ] },
  { id: "materials", label: "备课与资料", items: [
    { href: "/courseware", label: "可视化课件" },
    { href: "/book", label: "教案设计" },
    { href: "/space/questions", label: "题库组卷" },
    { href: "/teaching/resources", label: "资源库" },
  ] },
] as const;

export function teacherNavigationHref(path: string): string {
  if (/^\/teaching\/(publications|releases|activities)(\/|$)/.test(path) ||
      /^\/teaching\/courses\/[^/]+\/compose$/.test(path)) return "/teaching/publications";
  if (path === "/teaching/resources") return path;
  if (path === "/teaching" || path.startsWith("/teaching/")) return "/teaching";
  return path;
}

export function selectCompetitionNavigation<T extends { href: string; label: string }>(
  navigation: T[],
  config: readonly CompetitionNavConfig[],
): T[] {
  return config.flatMap(({ href, label }) => {
    const item = navigation.find((entry) => entry.href === href);
    return item ? [{ ...item, label }] : [];
  });
}
