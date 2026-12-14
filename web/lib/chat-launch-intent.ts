/**
 * The `/home` launch-URL contract — both ends in one place.
 *
 * Other surfaces (the Mastery Path dashboard, capability shortcuts) open a
 * chat by navigating to `/home` with query parameters that say how the
 * composer should be set up before the learner types anything. Building and
 * reading that URL are two halves of one contract, so they live together and
 * are covered by a round-trip test.
 *
 * Parsing is deliberately dependency-free: tool names are returned verbatim
 * and validated by the caller against its own tool registry.
 */

/** Composer setup requested by the URL that opened `/home`. */
export interface ChatLaunchIntent {
  /** Capability to activate. `""` means plain chat; `null` means unspecified. */
  capability: string | null;
  /** Raw `tool` values — the caller filters these against its registry. */
  tools: string[];
  /** Persistent mastery path this conversation should operate on. */
  masteryPathId: string | null;
  /** One-shot workflow staged in sessionStorage for this navigation. */
  launch: "mastery_tutoring" | null;
}

const EMPTY_INTENT: ChatLaunchIntent = {
  capability: null,
  tools: [],
  masteryPathId: null,
  launch: null,
};

const MASTERY_TUTORING_KEY = "deeptutor.mastery-tutoring-launch.v1";

export interface MasteryTutoringLaunch {
  version: 1;
  pathId: string;
  sourceEntryId: number;
  language: "zh" | "en";
  prompt: string;
  displayContent: string;
  diagnosis: {
    summary: string;
    error_codes: string[];
    knowledge_points: string[];
    steps: Array<{ evidence: string; judgment: string; suggestion: string }>;
  };
}

interface LaunchStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function clean(value: unknown, limit = 1200): string {
  return String(value ?? "").trim().slice(0, limit);
}

/** The notebook row is unique, so reopening one missed question reuses one path. */
export function questionMasteryPathId(sourceEntryId: number): string {
  return `hs-math-question-${Math.max(1, Math.trunc(sourceEntryId))}`;
}

/** Build a private tutor prompt without copying the trusted answer or explanation. */
export function buildMasteryTutoringLaunch(input: {
  sourceEntryId: number;
  question: string;
  userAnswer: string;
  language: string;
  diagnosis: {
    summary?: string;
    error_codes?: string[];
    knowledge_points?: string[];
    steps?: Array<Record<string, unknown>>;
  };
}): MasteryTutoringLaunch {
  const language = input.language.toLowerCase().startsWith("zh") ? "zh" : "en";
  const diagnosis = {
    summary: clean(input.diagnosis.summary, 600),
    error_codes: (input.diagnosis.error_codes ?? []).map((v) => clean(v, 80)).filter(Boolean),
    knowledge_points: (input.diagnosis.knowledge_points ?? [])
      .map((v) => clean(v, 100))
      .filter(Boolean),
    steps: (input.diagnosis.steps ?? []).slice(0, 12).map((step) => ({
      evidence: clean(step.evidence, 500),
      judgment: clean(step.judgment, 300),
      suggestion: clean(step.suggestion, 300),
    })),
  };
  const steps = diagnosis.steps
    .map(
      (step, index) =>
        `${index + 1}. ${step.evidence}${step.judgment ? `；判断：${step.judgment}` : ""}${step.suggestion ? `；建议：${step.suggestion}` : ""}`,
    )
    .join("\n");
  const prompt = [
    "这是从空间解析几何与向量代数错题诊断发起的启发式辅导任务。",
    "请复用当前精通之路：先根据原题、学生作答、诊断和知识点建立或更新学习路径，然后只推进一个知识点、提出一个引导问题并等待学生回答。禁止直接给出最终答案或完整解题过程。",
    `【原题】\n${clean(input.question, 5000)}`,
    `【学生作答】\n${clean(input.userAnswer, 3000) || "（未提供文字作答）"}`,
    `【诊断摘要】\n${diagnosis.summary || "需要从学生作答中确认薄弱点"}`,
    `【错因代码】\n${diagnosis.error_codes.join("、") || "未标注"}`,
    `【相关知识点】\n${diagnosis.knowledge_points.join("、") || "请先识别"}`,
    `【分步诊断】\n${steps || "暂无；请先用追问确认学生思路"}`,
  ].join("\n\n");
  return {
    version: 1,
    pathId: questionMasteryPathId(input.sourceEntryId),
    sourceEntryId: input.sourceEntryId,
    language,
    prompt,
    displayContent:
      language === "zh"
        ? "已从错题诊断进入空间解析几何与向量代数启发式辅导。"
        : "Started guided tutoring from this diagnosed question.",
    diagnosis,
  };
}

export function stageMasteryTutoringLaunch(
  launch: MasteryTutoringLaunch,
  storage: LaunchStorage = window.sessionStorage,
): void {
  storage.setItem(MASTERY_TUTORING_KEY, JSON.stringify(launch));
}

/** Consume once so refresh and React Strict Mode cannot submit it twice. */
export function consumeMasteryTutoringLaunch(
  expectedPathId: string,
  storage: LaunchStorage = window.sessionStorage,
): MasteryTutoringLaunch | null {
  const raw = storage.getItem(MASTERY_TUTORING_KEY);
  if (!raw) return null;
  storage.removeItem(MASTERY_TUTORING_KEY);
  try {
    const value = JSON.parse(raw) as Partial<MasteryTutoringLaunch>;
    if (
      value.version !== 1 ||
      value.pathId !== expectedPathId ||
      !Number.isInteger(value.sourceEntryId) ||
      Number(value.sourceEntryId) <= 0 ||
      typeof value.prompt !== "string" ||
      !value.prompt.trim() ||
      (value.language !== "zh" && value.language !== "en") ||
      !value.diagnosis
    )
      return null;
    return value as MasteryTutoringLaunch;
  } catch {
    return null;
  }
}

/** Read the launch intent out of a `location.search` string. */
export function readChatLaunchIntent(search: string): ChatLaunchIntent {
  if (!search) return { ...EMPTY_INTENT };
  const params = new URLSearchParams(search);
  const capability = params.get("capability");
  return {
    capability: capability === null ? null : capability.trim(),
    tools: params.getAll("tool").map((tool) => tool.trim()),
    masteryPathId: params.get("mastery_path_id")?.trim() || null,
    launch:
      params.get("launch") === "mastery_tutoring" ? "mastery_tutoring" : null,
  };
}

/** Build a fresh chat URL associated with existing persistent mastery state. */
export function newMasteryPathChatUrl(masteryPathId: string): string {
  const params = new URLSearchParams({
    capability: "mastery_path",
    mastery_path_id: masteryPathId,
  });
  return `/home?${params.toString()}`;
}

export function newQuestionMasteryChatUrl(masteryPathId: string): string {
  const params = new URLSearchParams({
    capability: "mastery_path",
    mastery_path_id: masteryPathId,
    launch: "mastery_tutoring",
  });
  return `/home?${params.toString()}`;
}
