import type { SessionDetail, SessionMessage } from "./session-api";
import type { LLMOption } from "./llm-options";
import type { LLMSelection, StreamEvent } from "./unified-ws";

export type CoursewareDomain =
  | "edu-analytic-geometry"
  | "edu-solid-geometry"
  | "auto";

export interface CoursewareAttachment {
  type: "image" | "pdf" | "document";
  filename: string;
  mime_type: string;
  base64: string;
}

export type CoursewareBudgetMode = "standard" | "complex" | "custom";

export interface CoursewareBudgetConfig {
  min_loop_rounds: number;
  artifact_recovery_rounds: number;
  artifact_recovery_extension_rounds: number;
  artifact_recovery_max_extensions: number;
  artifact_recovery_auto_extend?: boolean;
}

export function resolveCoursewareBudget(
  mode: CoursewareBudgetMode,
  customRounds = 16,
  autoExtend = false,
): CoursewareBudgetConfig {
  const initialRounds =
    mode === "standard"
      ? 12
      : mode === "complex"
        ? 20
        : Math.min(100, Math.max(8, Math.round(customRounds) || 16));
  return {
    min_loop_rounds: initialRounds,
    artifact_recovery_rounds: 3,
    artifact_recovery_extension_rounds: autoExtend
      ? 6
      : mode === "standard"
        ? 6
        : mode === "complex"
          ? 10
          : Math.min(20, Math.max(4, Math.ceil(initialRounds / 2))),
    artifact_recovery_max_extensions: autoExtend
      ? 2
      : mode === "standard"
        ? 2
        : mode === "complex"
          ? 3
          : 5,
    artifact_recovery_auto_extend: autoExtend,
  };
}

const SOLID_HINTS = [
  "正方体",
  "长方体",
  "棱柱",
  "棱锥",
  "四面体",
  "多面体",
  "立体",
  "空间",
  "二面角",
  "线面角",
  "异面直线",
  "点到平面",
  "公垂线",
  "法向量",
];

const ANALYTIC_HINTS = [
  "平面直角坐标系",
  "椭圆",
  "双曲线",
  "抛物线",
  "圆锥曲线",
  "动直线",
  "焦点弦",
  "准线",
  "摆线",
  "切线",
  "法线",
  "曲率",
  "渐近线",
  "离心率",
  "参数方程",
];

export function resolveCoursewareDomain(
  selected: string,
  question: string,
): CoursewareDomain {
  if (selected === "edu-solid-geometry") return "edu-solid-geometry";
  if (selected === "edu-analytic-geometry") return "edu-analytic-geometry";
  const hasSolid = SOLID_HINTS.some((hint) => question.includes(hint));
  const hasAnalytic = ANALYTIC_HINTS.some((hint) => question.includes(hint));
  if (hasSolid && !hasAnalytic) return "edu-solid-geometry";
  if (hasAnalytic && !hasSolid) return "edu-analytic-geometry";
  if (!question.trim()) return "auto";
  return hasSolid ? "edu-solid-geometry" : "edu-analytic-geometry";
}

function matchesSelection(
  option: LLMOption,
  selection: LLMSelection | null,
): boolean {
  return (
    !!selection &&
    option.profile_id === selection.profile_id &&
    option.model_id === selection.model_id
  );
}

export function resolveCoursewareLLM(
  options: LLMOption[],
  selected: LLMSelection | null,
  activeDefault: LLMSelection | null,
  needsVision: boolean,
): LLMSelection | null {
  const preferred =
    options.find((option) => matchesSelection(option, selected)) ??
    options.find((option) => matchesSelection(option, activeDefault)) ??
    options[0] ??
    null;
  const resolved = needsVision
    ? preferred?.supports_vision
      ? preferred
      : options.find(
          (option) => option.supports_vision && /flash/i.test(option.model),
        ) ?? options.find((option) => option.supports_vision) ?? null
    : preferred;
  return resolved
    ? { profile_id: resolved.profile_id, model_id: resolved.model_id }
    : null;
}

export function buildCoursewarePrompt({
  domain,
  question,
  hasAttachment,
}: {
  domain: CoursewareDomain;
  question: string;
  hasAttachment: boolean;
}): string {
  const isAuto = domain === "auto";
  const domainName =
    domain === "edu-solid-geometry"
      ? "立体几何"
      : domain === "edu-analytic-geometry"
        ? "解析几何"
        : "智能几何（立体/解析自适应）";
  const source = question.trim()
    ? question.trim()
    : "题目位于本条消息的附件中，请先仔细读取并分析附件中的几何图形与题干条件。";

  const skillDirective = isAuto
    ? `第一步必须先仔细观察并提取附件题图或文本中的几何要素，自主判定几何门类：
- 若属于【立体几何】（包含空间多面体、正棱锥、正方体、长方体、棱柱、线面角、二面角、异面直线、空间直角坐标系、空间向量或点面距离等）：必须调用 read_skill(name="edu-solid-geometry") 读取其 SKILL.md，并遵循 Three.js 3D 空间交互课件标准与规范构建；
- 若属于【解析几何】（包含平面直角坐标系、直线与圆、圆锥曲线、椭圆、双曲线、抛物线、切线割线、摆线等动态参数曲线）：必须调用 read_skill(name="edu-analytic-geometry") 读取其 SKILL.md，并遵循 2D Canvas 动态参数板书演化标准与规范构建。
判定完成后立即调用对应的 read_skill 读取技能规范；未读取技能前不得开始解题或生成课件代码。`
    : `第一步必须调用 read_skill，读取技能 ${domain} 的 SKILL.md；随后严格遵循该技能及其引用文件的工作流。未读取技能不得开始解题或生成课件。`;

  const skillReadRelative = isAuto
    ? '使用 `read_skill(name="<对应技能名称>", file="相对路径")` 读取'
    : `使用 \`read_skill(name="${domain}", file="相对路径")\` 读取`;

  const domainRules = [
    ...(domain !== "edu-solid-geometry" ? [
      "解析几何用 board 描述曲线、参数和读数。滑块的特殊值须能由 min + n*step 达到，例如 -7/8 不能配 0.01，可配 0.005。",
    ] : []),
    ...(domain !== "edu-analytic-geometry" ? [
      "立体几何用 model 描述空间点、线和面，标明与解题相关的方向、夹角或投影。",
    ] : []),
  ].join("\n");

  return `这是由课件工作台发起的【${domainName}】交互式课件生成任务。

${skillDirective}

【题目与补充要求】
${source}
${hasAttachment ? "结合附件中的题干与图形核对已知条件。如果关键信息不清楚，用 ask_user 向用户确认。" : ""}

【生成课件】
先读取对应技能；如需查阅数据格式，${skillReadRelative}。本工作台使用 render_courseware 生成并校验 .html 文件。
工作台已识别的原版推荐题可直接调用 render_courseware()。自定义题按题目推导答案，再调用 render_courseware(domain, lesson_data)，提交含 lesson、steps 及 model 或 board 的结构化数据。
${domainRules}
不要手写 HTML/CSS、脚本或文件路径。根据渲染工具的具体校验错误修正有误字段；拿到本轮生成的文件后，简要说明如何操作课件。`;
}

export function extractHtmlFromAnswer(content: string): string {
  const fenced = content.match(/```html\s*([\s\S]*?)```/i);
  const document = content.match(/(<!doctype\s+html[\s\S]*?<\/html>)/i);
  return (fenced?.[1] || document?.[1] || "").trim();
}

function normalizeCoursewareTitle(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function extractCoursewareTitle(html: string): string {
  const lessonData = html.match(
    /<script[^>]*\bid=["']lesson-data["'][^>]*>([\s\S]*?)<\/script>/i,
  )?.[1];
  if (lessonData) {
    try {
      const payload = JSON.parse(lessonData) as {
        lesson?: { title?: unknown };
      };
      if (typeof payload.lesson?.title === "string") {
        const lessonTitle = normalizeCoursewareTitle(payload.lesson.title);
        if (lessonTitle) return lessonTitle;
      }
    } catch {
      // Fall through to the document title for non-standard generated HTML.
    }
  }

  const documentTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
  return normalizeCoursewareTitle(documentTitle);
}

export function resolveCoursewareTitle(
  html: string,
  customTitle: string,
  fallbackTitle: string,
): string {
  return customTitle.trim() || extractCoursewareTitle(html) || fallbackTitle;
}

export function latestAssistantMessage(
  session: SessionDetail,
): SessionMessage | null {
  return [...session.messages].reverse().find((message) => message.role === "assistant") ?? null;
}

export function findHtmlArtifact(message: SessionMessage | null) {
  return (
    message?.attachments.find((attachment) => {
      const filename = (attachment.filename || "").toLowerCase();
      return attachment.generated === true && filename.endsWith(".html") && !!attachment.url;
    }) ?? null
  );
}

export function hasReadSkill(
  events: StreamEvent[],
  skillName: CoursewareDomain,
): boolean {
  if (skillName === "auto") {
    return (
      hasReadSkill(events, "edu-solid-geometry") ||
      hasReadSkill(events, "edu-analytic-geometry")
    );
  }
  return events.some(
    (event) =>
      event.type === "tool_result" &&
      String(event.metadata?.tool_name || "") === "read_skill" &&
      (event.content.includes(skillName) ||
        String(event.metadata?.args || "").includes(skillName)),
  );
}

export function renderedCoursewareDomain(events: StreamEvent[]): CoursewareDomain | null {
  for (const event of [...events].reverse()) {
    if (event.type !== "tool_result" || event.metadata?.tool_name !== "render_courseware") continue;
    const result = event.metadata.tool_metadata;
    if (!result || typeof result !== "object" || !("renderer" in result) || result.renderer !== "edulab") continue;
    if ("domain" in result && (result.domain === "edu-solid-geometry" || result.domain === "edu-analytic-geometry")) {
      return result.domain;
    }
  }
  return null;
}

export function detectCoursewareDomain(
  events: StreamEvent[],
  fallback: CoursewareDomain = "edu-solid-geometry",
): CoursewareDomain {
  const rendered = renderedCoursewareDomain(events);
  if (rendered) return rendered;
  if (hasReadSkill(events, "edu-solid-geometry")) {
    return "edu-solid-geometry";
  }
  if (hasReadSkill(events, "edu-analytic-geometry")) {
    return "edu-analytic-geometry";
  }
  return fallback === "auto" ? "edu-solid-geometry" : fallback;
}

export function coursewareStatusForEvent(event: StreamEvent): string | null {
  const toolName = String(event.metadata?.tool_name || event.content || "");
  if (event.type === "session") return "Agent 对话已建立，正在启动原生任务…";
  if (event.type === "tool_call" && toolName === "read_skill") {
    return "正在读取并应用 EduLab 技能规范…";
  }
  if (event.type === "tool_call" && ["render_courseware", "exec", "code_execution"].includes(toolName)) {
    return "正在执行精确计算并生成交互课件…";
  }
  if (event.type === "sources") return "正在校验 Agent 生成的课件文件…";
  if (
    event.type === "progress" &&
    ["required_artifact_missing", "courseware_budget_extended"].includes(
      String(event.metadata?.error_code || ""),
    )
  ) {
    return event.content || "HTML 尚未生成，Agent 正在同一任务中继续交付…";
  }
  if (event.type === "error") {
    if (event.content.includes("Invalid chat config")) {
      return "课件生成配置与当前后端版本不一致，请重启 DeepTutor 后重试。";
    }
    return event.content || "Agent 任务执行失败";
  }
  return null;
}

export function isTerminalTurnError(event: StreamEvent): boolean {
  return event.type === "error" && event.metadata?.turn_terminal === true;
}

export async function fileToCoursewareAttachment(
  file: File,
): Promise<CoursewareAttachment> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return {
    type: file.type.startsWith("image/")
      ? "image"
      : file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
        ? "pdf"
        : "document",
    filename: file.name,
    mime_type: file.type || "application/octet-stream",
    base64: btoa(binary),
  };
}
