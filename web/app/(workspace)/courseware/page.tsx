"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  Presentation,
  Sparkles,
  Play,
  Trash2,
  ExternalLink,
  Search,
  Eye,
  Box,
  Shapes,
  X,
  Plus,
  FileText,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { apiFetch, apiUrl } from "@/lib/api";
import { bookApi } from "@/lib/book-api";
import {
  buildCoursewarePrompt,
  coursewareStatusForEvent,
  fileToCoursewareAttachment,
  findHtmlArtifact,
  hasReadSkill,
  isTerminalTurnError,
  latestAssistantMessage,
  resolveCoursewareTitle,
  resolveCoursewareDomain,
  resolveCoursewareBudget,
  resolveCoursewareLLM,
  detectCoursewareDomain,
  renderedCoursewareDomain,
  type CoursewareBudgetMode,
  type CoursewareDomain,
} from "@/lib/courseware-generation";
import {
  sameLLMSelection,
  isPresetLLMOption,
  getLLMOptionBadge,
} from "@/lib/llm-options";
import {
  getSession,
  notifySessionListChanged,
  updateSessionTitle,
} from "@/lib/session-api";
import {
  UnifiedWSClient,
  type LLMSelection,
  type StreamEvent,
} from "@/lib/unified-ws";
import { useLLMOptions } from "@/hooks/useLLMOptions";
import ModelSelector from "@/components/chat/home/ModelSelector";
import {
  AskUserOptions,
  extractAskUserPayload,
} from "@/components/chat/home/AskUserOptions";

interface CoursewareItem {
  id: string;
  title: string;
  domain: string;
  question_text: string;
  html_filename: string;
  is_default?: boolean;
  solution_markdown?: string;
  created_at: string;
  file_size?: number;
  html_content?: string;
  session_id?: string;
  turn_id?: string;
}

interface ActiveGeneration {
  sessionId: string;
  turnId: string;
  domain: CoursewareDomain;
  title: string;
  hasCustomTitle: boolean;
  question: string;
  events: StreamEvent[];
  finalizing: boolean;
  lastError: string;
}

async function waitUntilConnected(client: UnifiedWSClient): Promise<void> {
  const startedAt = Date.now();
  while (!client.connected) {
    if (Date.now() - startedAt > 8_000) {
      throw new Error("无法连接 DeepTutor 原生任务通道");
    }
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
}

const DOMAIN_MAP: Record<string, { label: string; bgClass: string }> = {
  "edu-analytic-geometry": {
    label: "解析几何",
    bgClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/40",
  },
  "edu-solid-geometry": {
    label: "立体几何",
    bgClass: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/40",
  },
  "edu-chem-reaction": {
    label: "3D 化学反应",
    bgClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40",
  },
  geometry: {
    label: "数理与几何",
    bgClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/40",
  },
};

const DEMO_PRESET_QUESTIONS = [
  {
    id: "preset-a",
    name: "推荐测试题 A（3D 空间立体几何）",
    badge: "3D 立体几何",
    subtitle: "正四棱锥空间线面角与向量法求解",
    domain: "edu-solid-geometry",
    title: "正四棱锥空间线面角与向量法求解",
    text: "在正四棱锥 P-ABCD 中，底面正方形 ABCD 的边长为 2，高 PO = 1（O 为底面中心），E 为侧棱 PC 的中点。1. 建立适当的空间直角坐标系，写出各顶点的空间坐标；2. 计算侧棱中点 E 的坐标及直线 BE 的方向向量；3. 确定平面 PAC 的法向量；4. 利用空间向量数量积公式，求直线 BE 与平面 PAC 所成角的正弦值；5. 构造 3D 可视化交互场景，动态展示四棱锥几何模型、空间直角坐标系、线面角与法向量投影。",
  },
  {
    id: "preset-b",
    name: "推荐测试题 B（2D 解析几何·圆锥曲线）",
    badge: "2D 解析几何",
    subtitle: "经典几何定理·抛物线焦点弦与准线相切",
    domain: "edu-analytic-geometry",
    title: "抛物线焦点弦与准线相切定理动态演示",
    text: "已知抛物线标准方程为 y^2 = 4x，其焦点为 F(1, 0)，准线为 l: x = -1。过焦点 F 作倾斜角为 θ 的动直线与抛物线交于 A, B 两点。1. 计算弦长公式与中点坐标；2. 证明以焦点弦 AB 为直径的圆必与准线 l 相切；3. 构建 2D 交互课件：动态调节直线倾斜角 θ，实时观察抛物线、焦点弦 AB、以 AB 为直径的圆以及准线相切切点，直观验证相切几何性质。",
  },
];

export default function CoursewareHomePage() {
  const [lessonTarget, setLessonTarget] = useState<{ book: string; page: string } | null>(null);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const book = query.get("book");
    const page = query.get("page");
    if (query.get("tab") === "library") setActiveTab("history");
    if (book && page) {
      setLessonTarget({ book, page });
      setSelectedPresetId("custom");
    }
  }, []);
  const [activeTab, setActiveTab] = useState<"studio" | "history">("studio");
  const [domainFilter, setDomainFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Form State
  const [selectedPresetId, setSelectedPresetId] = useState<string>("preset-a");
  const [domain, setDomain] = useState<string>(DEMO_PRESET_QUESTIONS[0].domain);
  const [questionText, setQuestionText] = useState<string>(DEMO_PRESET_QUESTIONS[0].text);
  const [customTitle, setCustomTitle] = useState<string>(DEMO_PRESET_QUESTIONS[0].title);
  const [budgetMode, setBudgetMode] = useState<CoursewareBudgetMode>("standard");
  const [customBudgetRounds, setCustomBudgetRounds] = useState<number>(16);
  const [autoExtendBudget, setAutoExtendBudget] = useState(false);

  const handleSelectPreset = (preset: typeof DEMO_PRESET_QUESTIONS[number]) => {
    setSelectedPresetId(preset.id);
    setInputMode("text");
    setDomain(preset.domain);
    setQuestionText(preset.text);
    setCustomTitle(preset.title);
    setBudgetMode("standard");
    setAutoExtendBudget(false);
  };

  const handleClearToCustom = () => {
    setSelectedPresetId("custom");
    setQuestionText("");
    setCustomTitle("");
    setDomain("auto");
    setBudgetMode("standard");
    setAutoExtendBudget(false);
  };
  const [coursewareLLM, setCoursewareLLM] = useState<LLMSelection | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [genStatus, setGenStatus] = useState<string>("");
  const [generationError, setGenerationError] = useState<string>("");
  const [turnEvents, setTurnEvents] = useState<StreamEvent[]>([]);
  const [lastCompletedItem, setLastCompletedItem] = useState<CoursewareItem | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const clientRef = useRef<UnifiedWSClient | null>(null);
  const generationRef = useRef<ActiveGeneration | null>(null);

  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!isGenerating) {
      setElapsedSeconds(0);
      startTimeRef.current = 0;
      return;
    }
    const started = Date.now();
    startTimeRef.current = started;
    setElapsedSeconds(0);
    const update = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    };
    const timer = setInterval(update, 250);
    return () => {
      clearInterval(timer);
    };
  }, [isGenerating]);

  const { currentStageIdx, progressPct, stageText } = useMemo(() => {
    if (!isGenerating) return { currentStageIdx: 0, progressPct: 0, stageText: "" };
    let idx = 0;
    let pct = 10;
    if (elapsedSeconds < 15) {
      idx = 0;
      pct = 10 + Math.floor((elapsedSeconds / 15) * 20);
    } else if (elapsedSeconds < 45) {
      idx = 1;
      pct = 30 + Math.floor(((elapsedSeconds - 15) / 30) * 25);
    } else if (elapsedSeconds < 85) {
      idx = 2;
      pct = 55 + Math.floor(((elapsedSeconds - 45) / 40) * 25);
    } else if (elapsedSeconds < 130) {
      idx = 3;
      pct = 80 + Math.floor(((elapsedSeconds - 85) / 45) * 12);
    } else {
      idx = 4;
      pct = Math.min(96, 92 + Math.floor((elapsedSeconds - 130) / 10));
    }
    const stages = [
      "解析几何要素与空间拓扑关系",
      "CAS 符号代数与方程精确求解",
      "3D WebGL / Canvas 几何场景建模",
      "动态参数滑块与 KaTeX 公式注入",
      "课件沙箱自检与本地持久化收录",
    ];
    return { currentStageIdx: idx, progressPct: pct, stageText: stages[idx] };
  }, [isGenerating, elapsedSeconds]);

  // Multi-modal Upload Mode State
  const [inputMode, setInputMode] = useState<"text" | "file">("text");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const {
    options: llmOptions,
    activeDefault: activeLLMDefault,
    loading: llmOptionsLoading,
    error: llmOptionsError,
    refresh: refreshLLMOptions,
  } = useLLMOptions();
  const isImageInput =
    inputMode === "file" && !!selectedFile?.type.startsWith("image/");
  const visionLLMOptions = useMemo(
    () => llmOptions.filter((option) => option.supports_vision),
    [llmOptions],
  );
  const resolvedCoursewareLLM = useMemo(
    () =>
      resolveCoursewareLLM(
        llmOptions,
        coursewareLLM,
        activeLLMDefault,
        isImageInput,
      ),
    [activeLLMDefault, coursewareLLM, isImageInput, llmOptions],
  );
  const resolvedLLMOption = useMemo(
    () =>
      llmOptions.find((option) =>
        sameLLMSelection(option, resolvedCoursewareLLM),
      ) ?? null,
    [llmOptions, resolvedCoursewareLLM],
  );
  const preferredLLMOption = useMemo(() => {
    const preferred = coursewareLLM ?? activeLLMDefault;
    return (
      llmOptions.find((option) => sameLLMSelection(option, preferred)) ?? null
    );
  }, [activeLLMDefault, coursewareLLM, llmOptions]);
  const autoSwitchedToVision =
    isImageInput &&
    !!resolvedLLMOption &&
    !sameLLMSelection(preferredLLMOption, resolvedLLMOption);

  const handleFileChange = (file: File | null) => {
    setFilePreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return file?.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    });
    if (!file) {
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);

    // If text or markdown file, auto-populate questionText for convenience
    if (file.type.includes("text") || file.name.endsWith(".txt") || file.name.endsWith(".md")) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target?.result as string;
        if (text) setQuestionText(text);
      };
      reader.readAsText(file);
    }
  };

  // History Items
  const [coursewares, setCoursewares] = useState<CoursewareItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  // Modal State
  const [previewItem, setPreviewItem] = useState<CoursewareItem | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importDomain, setImportDomain] = useState<"edu-analytic-geometry" | "edu-solid-geometry">("edu-analytic-geometry");
  const [importError, setImportError] = useState("");
  const [isImporting, setIsImporting] = useState(false);

  // Fetch History List
  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await apiFetch(apiUrl("/api/v1/courseware/list"));
      if (res.ok) {
        const data = await res.json();
        setCoursewares(data.items || []);
      }
    } catch (e) {
      console.error("Failed to load courseware history", e);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => () => clientRef.current?.disconnect(), []);

  useEffect(
    () => () => {
      if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    },
    [filePreviewUrl],
  );

  const finalizeGeneration = useCallback(async (generation: ActiveGeneration) => {
    try {
      setGenStatus("正在读取原生对话结果并校验课件文件…");
      const session = await getSession(generation.sessionId);
      const assistant = latestAssistantMessage(session);
      if (!assistant) throw new Error("Agent 已结束，但没有生成助手回答");

      const persistedEvents = assistant.events.length > 0 ? assistant.events : generation.events;
      const rendered = renderedCoursewareDomain(persistedEvents);
      if (!rendered && !hasReadSkill(persistedEvents, generation.domain)) {
        throw new Error("Agent 未成功读取指定 EduLab 技能，已拒绝将结果收录为课件");
      }

      const artifact = findHtmlArtifact(assistant);
      if (!artifact?.url) throw new Error("未收到此次任务生成的 HTML 课件文件。");
      const artifactRes = await apiFetch(apiUrl(artifact.url), { cache: "no-store" });
      if (!artifactRes.ok) throw new Error("无法读取本次生成的 HTML 课件文件。");
      const htmlContent = (await artifactRes.text()).trim();
      if (!htmlContent) {
        throw new Error("Agent 未生成有效 HTML 文件；本次任务不会创建占位课件");
      }

      const finalTitle = resolveCoursewareTitle(
        htmlContent,
        generation.hasCustomTitle ? generation.title : "",
        generation.title,
      );
      if (!generation.hasCustomTitle && finalTitle !== generation.title) {
        setGenStatus("正在同步 AI 生成的课件名称…");
        await updateSessionTitle(generation.sessionId, `【课件】${finalTitle}`);
        notifySessionListChanged();
      }

      const actualDomain =
        generation.domain === "auto"
          ? detectCoursewareDomain(persistedEvents, "edu-solid-geometry")
          : generation.domain;

      setGenStatus("正在将真实课件产物收录到课件库…");
      const saveRes = await apiFetch(apiUrl("/api/v1/courseware/save"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: finalTitle,
          domain: actualDomain,
          question_text: generation.question,
          html_content: htmlContent,
          session_id: generation.sessionId,
          turn_id: generation.turnId,
        }),
      });
      if (!saveRes.ok) {
        const detail = await saveRes.json().catch(() => null);
        throw new Error(detail?.detail || "课件入库失败");
      }

      const savedData = await saveRes.json();
      const savedItem = savedData.item as CoursewareItem;
      setLastCompletedItem(savedItem);
      await fetchHistory();
      notifySessionListChanged();
      window.open(
        apiUrl(`/api/v1/courseware/files/${savedItem.html_filename}`),
        "_blank",
        "noopener,noreferrer",
      );
      let linkStatus = "";
      if (lessonTarget) {
        try {
          await bookApi.insertBlock({ book_id: lessonTarget.book, page_id: lessonTarget.page, block_type: "interactive", params: { courseware_id: savedItem.id }, compile_now: false });
          linkStatus = "已关联到教案，返回教案后刷新即可看到。";
        } catch {
          linkStatus = "教案关联未成功，但课件已保存；可返回教案手动从课件库关联。";
        }
      }
      setGenStatus(`课件已生成并保存；如果浏览器未自动打开，请点击下方按钮。${linkStatus}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "课件生成失败";
      console.error("Courseware finalization error:", error);
      setGenerationError(message);
      setGenStatus("");
    } finally {
      setIsGenerating(false);
      clientRef.current?.disconnect();
      clientRef.current = null;
      generationRef.current = null;
    }
  }, [fetchHistory, lessonTarget]);

  const handleStreamEvent = useCallback((event: StreamEvent) => {
    const generation = generationRef.current;
    if (!generation) return;
    generation.events.push(event);
    setTurnEvents([...generation.events]);

    const eventTurnId = event.turn_id || String(event.metadata?.turn_id || "");
    if (eventTurnId) generation.turnId = eventTurnId;
    const status = coursewareStatusForEvent(event);
    if (status) setGenStatus(status);
    const pendingQuestion = extractAskUserPayload(generation.events);
    if (event.type === "tool_result" && pendingQuestion && !pendingQuestion.resolved) {
      setGenStatus("Agent 需要你确认信息，提交后会在同一任务中继续生成。 ");
    }
    if (event.type === "session" || event.type === "done") notifySessionListChanged();
    if (event.type === "error" && event.content) generation.lastError = event.content;

    if (isTerminalTurnError(event)) {
      generation.finalizing = true;
      setGenerationError(status || "Agent 任务启动失败");
      setGenStatus("");
      setIsGenerating(false);
      clientRef.current?.disconnect();
      clientRef.current = null;
      generationRef.current = null;
      return;
    }

    if (event.type === "done" && !generation.finalizing) {
      generation.finalizing = true;
      const turnStatus = String(event.metadata?.status || "completed");
      if (turnStatus !== "completed") {
        setGenerationError(
          String(
            generation.lastError ||
              event.metadata?.error ||
              event.content ||
              `Agent 任务状态：${turnStatus}`,
          ),
        );
        setIsGenerating(false);
        clientRef.current?.disconnect();
        clientRef.current = null;
        generationRef.current = null;
        return;
      }
      void finalizeGeneration(generation);
    }
  }, [finalizeGeneration]);

  const handleGenerate = async () => {
    const activeFile = inputMode === "file" ? selectedFile : null;
    if (!questionText.trim() && !activeFile) return;
    if (!resolvedCoursewareLLM) {
      setGenerationError(
        isImageInput
          ? "当前没有可用的视觉模型，请先在模型设置中配置支持图片的模型。"
          : "当前没有可用的课件模型，请先检查模型设置。",
      );
      return;
    }

    setIsGenerating(true);
    setGenerationError("");
    setLastCompletedItem(null);
    setTurnEvents([]);
    setGenStatus("正在创建后台 Agent 对话…");

    try {
      const targetDomain = resolveCoursewareDomain(domain, questionText);
      const preset = !activeFile && DEMO_PRESET_QUESTIONS.find(
        (item) => item.id === selectedPresetId && item.text === questionText.trim() && item.domain === targetDomain,
      );
      const budget = resolveCoursewareBudget(
        budgetMode,
        customBudgetRounds,
        budgetMode === "custom" && autoExtendBudget,
      );
      const fallbackTitle =
        questionText.trim().slice(0, 20) || activeFile?.name.replace(/\.[^.]+$/, "") || "未命名课件";
      const title = customTitle.trim() || fallbackTitle;
      const sessionTitle = `【课件】${title}`;
      const createRes = await apiFetch(apiUrl("/api/v1/sessions"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: sessionTitle }),
      });
      if (!createRes.ok) throw new Error("创建后台课件对话失败");
      const sessionData = await createRes.json();
      const sessionId = String(sessionData.session_id || sessionData.session?.id || "");
      if (!sessionId) throw new Error("无法读取后台对话 ID");
      notifySessionListChanged();

      const attachments = activeFile
        ? [await fileToCoursewareAttachment(activeFile)]
        : undefined;
      const generation: ActiveGeneration = {
        sessionId,
        turnId: "",
        domain: targetDomain,
        title,
        hasCustomTitle: !!customTitle.trim(),
        question: questionText.trim() || `[附件题目] ${activeFile?.name || ""}`,
        events: [],
        finalizing: false,
        lastError: "",
      };
      generationRef.current = generation;

      const client = new UnifiedWSClient(handleStreamEvent, () => {
        if (generationRef.current) {
          setGenerationError("任务通道连接中断，原生任务可能仍在后台运行；请稍后从左侧对话查看结果。 ");
          setIsGenerating(false);
        }
      });
      clientRef.current = client;
      client.connect();
      await waitUntilConnected(client);
      setGenStatus("对话已创建，正在启动原生 Agent turn…");
      client.send({
        type: "start_turn",
        session_id: sessionId,
        capability: "chat",
        content: buildCoursewarePrompt({
          domain: targetDomain,
          question: questionText,
          hasAttachment: !!activeFile,
        }),
        display_content: `已发起一次${targetDomain === "auto" ? "几何智能自适应" : targetDomain === "edu-solid-geometry" ? "立体几何" : "解析几何"}交互式课件生成任务。`,
        attachments,
        language: "zh",
        llm_selection: resolvedCoursewareLLM,
        config: {
          ...budget,
          courseware_domain: targetDomain,
          ...(preset ? { courseware_preset: preset.id } : {}),
          required_artifact_suffix: ".html",
          required_artifact_marker:
            targetDomain === "edu-analytic-geometry"
              ? "edulab-analytic-geometry:validated-v1"
              : "",
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "启动课件任务失败";
      console.error("Courseware generation error:", error);
      setGenerationError(message);
      setGenStatus("");
      setIsGenerating(false);
      clientRef.current?.disconnect();
      clientRef.current = null;
      generationRef.current = null;
    }
  };

  const askUserData = useMemo(() => extractAskUserPayload(turnEvents), [turnEvents]);

  const handleAskUserSubmit = (payload: {
    text?: string;
    answers?: Array<{ questionId: string; text: string }>;
  }) => {
    const generation = generationRef.current;
    if (!generation?.turnId || !clientRef.current?.connected) return;
    clientRef.current.send({
      type: "submit_user_reply",
      turn_id: generation.turnId,
      ...payload,
    });
    setGenStatus("确认已提交，Agent 正在继续生成课件…");
  };

  const closeImportModal = () => {
    if (isImporting) return;
    setShowImportModal(false);
    setImportFile(null);
    setImportError("");
  };

  const handleImport = async () => {
    if (!importFile) {
      setImportError("请先选择一个 HTML 课件文件。");
      return;
    }
    if (!importFile.name.toLowerCase().endsWith(".html")) {
      setImportError("仅支持导入 .html 格式的课件文件。");
      return;
    }

    setIsImporting(true);
    setImportError("");
    try {
      const form = new FormData();
      form.append("file", importFile);
      form.append("domain", importDomain);
      const res = await apiFetch(apiUrl("/api/v1/courseware/import"), {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || "课件导入失败");
      await fetchHistory();
      setShowImportModal(false);
      setImportFile(null);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "课件导入失败");
    } finally {
      setIsImporting(false);
    }
  };

  // Delete handler
  const handleDelete = async (id: string) => {
    try {
      const res = await apiFetch(apiUrl(`/api/v1/courseware/${id}`), {
        method: "DELETE",
      });
      if (res.ok) {
        setCoursewares((prev) => prev.filter((item) => item.id !== id));
        if (previewItem?.id === id) setPreviewItem(null);
      }
    } catch (e) {
      console.error("Failed to delete courseware", e);
    } finally {
      setDeleteConfirmId(null);
    }
  };

  const filteredItems = coursewares.filter((item) => {
    const matchesDomain = domainFilter === "all" || item.domain === domainFilter;
    const matchesSearch =
      !searchQuery ||
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.question_text.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesDomain && matchesSearch;
  });

  return (
    <div className="h-full overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-5xl px-6 py-8">
        {/* Header matching Co-Writer / Book pattern */}
        <header className="mb-7 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-[19px] font-semibold tracking-tight text-[var(--foreground)] flex items-center gap-2">
              <span className="brand-icon-tile inline-flex h-10 w-10 items-center justify-center rounded-xl"><Presentation size={21} strokeWidth={1.8} /></span>
              可视化课件
            </h1>
            <p className="mt-1 text-[12.5px] text-[var(--muted-foreground)]">
              输入题目自动推导并生成可自由旋转拖拽的 3D/2D 交互式 HTML 教学课件。
            </p>
          </div>
        </header>
        <p className="mb-4 text-sm"><Link href="/teaching/courses" className="text-[var(--primary)]">用于课程 →</Link> 在课程备课页选择已有课件，预览后发布给教学班。</p>
        {lessonTarget && <p className="mb-4 rounded-xl border border-[var(--border)] p-3 text-sm">本次生成完成后将自动关联到教案。请填写本节实际使用的题目。<a className="ml-2 text-[var(--primary)]" href={`/book?book=${encodeURIComponent(lessonTarget.book)}&page=${encodeURIComponent(lessonTarget.page)}`}>返回教案</a></p>}

        {/* Tab Selection */}
        <div className="mb-6 flex border-b border-[var(--border)]">
          <button
            onClick={() => setActiveTab("studio")}
            className={`pb-3 px-4 text-[13px] font-medium transition-colors border-b-2 -mb-px ${
              activeTab === "studio"
                ? "border-[var(--primary)] text-[var(--primary)]"
                : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            工作台
          </button>
          <button
            onClick={() => setActiveTab("history")}
            className={`pb-3 px-4 text-[13px] font-medium transition-colors border-b-2 -mb-px ${
              activeTab === "history"
                ? "border-[var(--primary)] text-[var(--primary)]"
                : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            课件库 ({coursewares.length})
          </button>
        </div>

        {/* Studio Creator Tab */}
        {activeTab === "studio" ? (
          <div className="space-y-6">
            {/* Creator Container Card */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm space-y-5">
              {/* Domain Template Buttons */}
              <div>
                <label className="text-[12.5px] font-medium text-[var(--foreground)] mb-2 block">
                  目标领域
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: "auto", label: "智能识别", icon: Sparkles },
                    { id: "edu-analytic-geometry", label: "解析几何", icon: Shapes },
                    { id: "edu-solid-geometry", label: "立体几何", icon: Box },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDomain(item.id)}
                      aria-pressed={domain === item.id}
                      className={`flex flex-col items-center justify-center p-3 rounded-xl border text-[12px] font-medium transition-all gap-1.5 ${
                        domain === item.id
                          ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] shadow-sm"
                          : "border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      <span className="brand-icon-tile flex h-9 w-9 items-center justify-center rounded-lg"><item.icon size={20} strokeWidth={1.8} /></span>
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-[12.5px] font-medium text-[var(--foreground)]">
                  生成强度
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: "standard", label: "标准", hint: "适合单问或常规题" },
                    { id: "complex", label: "复杂", hint: "适合多问与证明题" },
                    {
                      id: "custom",
                      label: "自定义",
                      hint: autoExtendBudget ? "自动追加已开启" : "手动设置基础轮数",
                    },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setBudgetMode(item.id as CoursewareBudgetMode)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-all ${
                        budgetMode === item.id
                          ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                          : "border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--muted-foreground)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="block text-[12px] font-medium">{item.label}</span>
                        {item.id === "custom" && autoExtendBudget && (
                          <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-800/60 px-1.5 py-0.2 text-[9.5px] font-semibold">
                            自动追加
                          </span>
                        )}
                      </div>
                      <span className="mt-0.5 block text-[10.5px] opacity-80">{item.hint}</span>
                    </button>
                  ))}
                </div>
                {budgetMode === "custom" && (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5">
                      <label htmlFor="courseware-budget-rounds" className="text-[11.5px] text-[var(--muted-foreground)] shrink-0">
                        基础推理轮数
                      </label>
                      <input
                        id="courseware-budget-rounds"
                        type="number"
                        min={8}
                        max={100}
                        value={customBudgetRounds}
                        onChange={(event) => setCustomBudgetRounds(Number(event.target.value))}
                        className="w-20 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-center text-[12px] text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                      />
                      <span className="text-[10.5px] text-[var(--muted-foreground)]">
                        可设置 8–100 轮。
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-950/20">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs text-xs font-bold shrink-0">
                          ＋
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                            <span>自动追加校验轮数</span>
                            {selectedPresetId !== "custom" && (
                              <span className="rounded-full bg-emerald-200/80 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 px-2 py-0.5 text-[9.5px] font-bold">
                                当前例题
                              </span>
                            )}
                          </div>
                          <p className="text-[10.5px] text-emerald-800/80 dark:text-emerald-300/80 mt-0.5 leading-tight">
                            达到当前预算后，每次最多追加 6 轮，最多追加两次。
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          aria-label="自动追加校验轮数"
                          checked={autoExtendBudget}
                          onChange={(e) => setAutoExtendBudget(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-10 h-5.5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all dark:border-gray-600 peer-checked:bg-emerald-600"></div>
                      </label>
                    </div>
                  </div>
                )}
                <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--muted-foreground)]">
                  {budgetMode === "custom" && autoExtendBudget ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      已开启自动追加。连续缺少可用产物时，系统会停止并显示原因。
                    </span>
                  ) : (
                    "达到当前预算仍无合格课件时，系统会暂停并由你选择继续或停止，不会无限消耗额度。"
                  )}
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-3">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[var(--foreground)] flex items-center gap-2">
                    <span>课件模型</span>
                    {resolvedLLMOption && isPresetLLMOption(resolvedLLMOption) && (
                      <span className="rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/40 px-2 py-0.5 text-[10px] font-semibold">
                        系统托管
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-[var(--muted-foreground)]">
                    {llmOptionsLoading
                      ? "正在读取可用模型…"
                      : llmOptionsError
                        ? "模型列表读取失败，请刷新后重试。"
                        : !resolvedLLMOption
                          ? isImageInput
                            ? "没有已配置的视觉模型，图片题暂时无法提交。"
                            : (
                              <span>
                                没有可用模型，请先完成模型配置。
                                <Link
                                  href="/settings/models"
                                  className="ml-1 text-[var(--primary)] font-semibold hover:underline inline-flex items-center gap-0.5"
                                >
                                  前往配置模型 &rarr;
                                </Link>
                              </span>
                            )
                          : autoSwitchedToVision
                            ? `已为图片题自动切换到视觉模型 ${resolvedLLMOption.model}。`
                            : isImageInput
                              ? `图片题将使用视觉模型 ${resolvedLLMOption.model}。`
                              : `本次课件将固定使用 ${resolvedLLMOption.model}${isPresetLLMOption(resolvedLLMOption) ? "（系统托管）" : ""}。`}
                  </p>
                </div>
                <ModelSelector
                  options={isImageInput ? visionLLMOptions : llmOptions}
                  activeDefault={activeLLMDefault}
                  value={resolvedCoursewareLLM}
                  loading={llmOptionsLoading}
                  error={llmOptionsError}
                  placement="bottom"
                  helperText={
                    isImageInput ? "图片题仅显示支持视觉输入的模型" : undefined
                  }
                  onChange={setCoursewareLLM}
                  onRefresh={() =>
                    void refreshLLMOptions({ force: true })
                  }
                />
              </div>

              <section aria-labelledby="courseware-examples" className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id="courseware-examples" className="font-semibold text-[var(--foreground)]">从一道例题开始</h3>
                  <button type="button" onClick={() => setActiveTab("history")} className="text-sm font-medium text-[var(--primary)] hover:underline">打开已保存的课件</button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {DEMO_PRESET_QUESTIONS.map((preset) => (
                    <button key={preset.id} type="button" aria-pressed={selectedPresetId === preset.id}
                      onClick={() => handleSelectPreset(preset)}
                      className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--muted)] aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--primary)]/5">
                      <span className="block text-xs text-[var(--muted-foreground)]">{preset.badge}</span>
                      <span className="mt-1 block text-sm font-medium text-[var(--foreground)]">{preset.subtitle}</span>
                    </button>
                  ))}
                </div>
                {selectedPresetId !== "custom" && (
                  <button type="button" onClick={handleClearToCustom} className="text-xs text-[var(--primary)] hover:underline">清空并输入自己的题目</button>
                )}
              </section>

              {/* Title & Content Input */}
              <div className="space-y-3">
                <div>
                  <label className="text-[12px] text-[var(--muted-foreground)] mb-1 block">课件标题（可选）：</label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="例如：椭圆弦长计算与动态可视化"
                    className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-4 py-2.5 text-[13px] text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:outline-none focus:border-[var(--primary)] transition-colors"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[12.5px] font-medium text-[var(--foreground)]">题目提交方式：</label>
                    <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-0.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() => setInputMode("text")}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md transition-all font-medium ${
                          inputMode === "text"
                            ? "bg-[var(--card)] text-[var(--primary)] shadow-sm"
                            : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                        }`}
                      >
                        <FileText size={13} />
                        复制粘贴文本
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode("file")}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md transition-all font-medium ${
                          inputMode === "file"
                            ? "bg-[var(--card)] text-[var(--primary)] shadow-sm"
                            : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                        }`}
                      >
                        <UploadCloud size={13} />
                        上传文件
                      </button>
                    </div>
                  </div>

                  {inputMode === "text" ? (
                    <textarea
                      rows={6}
                      value={questionText}
                      onChange={(e) => {
                        setQuestionText(e.target.value);
                        setSelectedPresetId("custom");
                      }}
                      placeholder="请复制粘贴题目内容、求解要求或几何题干描述..."
                      className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl p-4 text-[13px] text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:outline-none focus:border-[var(--primary)] transition-colors resize-y font-mono leading-relaxed"
                    />
                  ) : (
                    <div className="space-y-3">
                      {/* Dropzone Card */}
                      <div
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                            handleFileChange(e.dataTransfer.files[0]);
                          }
                        }}
                        className="relative border-2 border-dashed border-[var(--border)] hover:border-[var(--primary)] bg-[var(--background)]/60 rounded-xl p-6 text-center transition-colors flex flex-col items-center justify-center cursor-pointer group"
                      >
                        <input
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.doc,.docx"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              handleFileChange(e.target.files[0]);
                            }
                          }}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                        <div className="w-11 h-11 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                          <UploadCloud size={20} />
                        </div>
                        <div className="text-[13px] font-medium text-[var(--foreground)] mb-1">
                          点击或拖拽文件到此处上传
                        </div>
                        <div className="text-[11.5px] text-[var(--muted-foreground)] flex items-center gap-2">
                          <span>支持格式：</span>
                          <span className="bg-[var(--muted)] px-1.5 py-0.5 rounded text-[10.5px]">图片 (PNG/JPG/WEBP)</span>
                          <span className="bg-[var(--muted)] px-1.5 py-0.5 rounded text-[10.5px]">文档 (PDF/TXT/MD/DOC)</span>
                        </div>
                      </div>

                      {/* Uploaded File Item Preview */}
                      {selectedFile && (
                        <div className="flex items-center justify-between p-3.5 rounded-xl border border-[var(--border)] bg-[var(--muted)]/30">
                          <div className="flex items-center gap-3 min-w-0">
                            {filePreviewUrl ? (
                              <img src={filePreviewUrl} alt="Upload preview" className="w-12 h-12 object-cover rounded-lg border border-[var(--border)] shrink-0" />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center shrink-0 font-semibold text-[11px]">
                                {selectedFile.name.split('.').pop()?.toUpperCase() || "FILE"}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-[var(--foreground)] truncate">{selectedFile.name}</div>
                              <div className="text-[11px] text-[var(--muted-foreground)]">
                                {(selectedFile.size / 1024).toFixed(1)} KB · {selectedFile.type || "文档文件"}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleFileChange(null)}
                            className="p-1.5 text-[var(--muted-foreground)] hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                            title="移除文件"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      )}

                      {/* Additional Question Text Area in File Mode */}
                      <div>
                        <label className="text-[11.5px] text-[var(--muted-foreground)] mb-1 block">补充说明 / 辅助要求（可选）：</label>
                        <textarea
                          rows={3}
                          value={questionText}
                          onChange={(e) => setQuestionText(e.target.value)}
                          placeholder="如果文件包含多道题，可在暗示具体求解哪一道或补充教学要点..."
                          className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl p-3 text-[12.5px] text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:outline-none focus:border-[var(--primary)] transition-colors resize-y font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating || llmOptionsLoading || !resolvedCoursewareLLM || (inputMode === "text" ? !questionText.trim() : (!selectedFile && !questionText.trim()))}
                className="brand-button-primary w-full py-3 px-6 rounded-xl font-medium text-[13px] text-[var(--primary-foreground)] bg-[var(--primary)] hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center justify-center gap-2 shadow-sm"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>正在推算并生成 3D/2D 交互课件中...</span>
                  </>
                ) : (
                  <>
                    <Play size={16} className="fill-current" />
                    <span>生成可视化课件并保存到本地</span>
                  </>
                )}
              </button>

              {/* Enhanced Generation Progress Panel */}
              {isGenerating && (
                <div className="rounded-2xl border border-blue-200 bg-gradient-to-b from-blue-50/90 to-indigo-50/50 p-5 text-[12px] text-blue-900 shadow-sm dark:border-blue-800/60 dark:from-blue-950/50 dark:to-indigo-950/30 dark:text-blue-200 space-y-4">
                  {/* Header: Title, elapsed time, percentage */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-blue-600"></span>
                      </span>
                      <span className="font-semibold text-[13px] text-blue-950 dark:text-blue-100">
                        {stageText}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11.5px] font-mono text-blue-600 dark:text-blue-300">
                      <span>已耗时: {Math.floor(elapsedSeconds / 60)}分{(elapsedSeconds % 60).toString().padStart(2, "0")}秒</span>
                      <span className="font-bold text-[13px] text-blue-600 dark:text-blue-400">{progressPct}%</span>
                    </div>
                  </div>

                  {/* Dynamic Progress Bar */}
                  <div className="w-full bg-blue-100 dark:bg-blue-900/50 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-blue-500 via-indigo-500 to-blue-600 h-2.5 rounded-full transition-all duration-700 ease-out relative"
                      style={{ width: `${progressPct}%` }}
                    >
                      <div className="absolute inset-0 bg-white/20 animate-pulse"></div>
                    </div>
                  </div>

                  {/* Step indicators */}
                  <div className="grid grid-cols-5 gap-1.5 pt-1">
                    {[
                      { step: 1, label: "拓扑解析" },
                      { step: 2, label: "符号求解" },
                      { step: 3, label: "场景建模" },
                      { step: 4, label: "交互注入" },
                      { step: 5, label: "自检收录" },
                    ].map((s, idx) => {
                      const isDone = idx < currentStageIdx;
                      const isCurrent = idx === currentStageIdx;
                      return (
                        <div
                          key={s.step}
                          className={`flex flex-col items-center text-center p-1.5 rounded-lg border transition-all ${
                            isCurrent
                              ? "bg-white/80 dark:bg-blue-900/40 border-blue-400 font-semibold shadow-xs text-blue-700 dark:text-blue-200"
                              : isDone
                              ? "bg-blue-100/50 dark:bg-blue-900/20 border-transparent text-blue-500 dark:text-blue-400/80"
                              : "border-transparent text-blue-300 dark:text-blue-700"
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] mb-1 font-bold ${
                            isCurrent ? "bg-blue-600 text-white animate-pulse" : isDone ? "bg-blue-200 text-blue-700 dark:bg-blue-800 dark:text-blue-200" : "bg-blue-100 text-blue-400 dark:bg-blue-950 dark:text-blue-800"
                          }`}>
                            {isDone ? "✓" : s.step}
                          </div>
                          <span className="text-[10px] leading-tight">{s.label}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Realtime Event / Status Message */}
                  <div className="flex items-center gap-2 text-[11px] text-blue-700/90 dark:text-blue-300/90 bg-white/70 dark:bg-blue-950/40 p-2.5 rounded-xl border border-blue-200/60 dark:border-blue-800/30">
                    <Sparkles size={13} className="shrink-0 text-blue-500 animate-spin" style={{ animationDuration: "3s" }} />
                    <span className="truncate">{genStatus || "Agent 正在根据题目约束进行精确推导并渲染 Three.js 课件…"}</span>
                  </div>

                  {/* Warm Note */}
                  <p className="text-[10.5px] leading-relaxed text-blue-600/80 dark:text-blue-400/80">
                    💡 提示：高质量 3D 立体几何课件包含独立三维视轨、网格着色及数值推导代码（通常约 1~3 分钟）。系统后台持续执行中，若离开此页面亦可在左侧对话中随时查收。
                  </p>

                  {askUserData && !askUserData.resolved && (
                    <div className="pt-2 border-t border-blue-200/60 dark:border-blue-800/40">
                      <AskUserOptions
                        data={askUserData}
                        onSubmit={handleAskUserSubmit}
                        collapsible={false}
                      />
                    </div>
                  )}
                </div>
              )}

              {generationError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-[12px] text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                  <p className="font-medium">课件任务未完成</p>
                  <p className="mt-1 leading-relaxed">{generationError}</p>
                </div>
              )}

              {lastCompletedItem && (
                <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-[12px] text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">课件已生成并收录</p>
                    <p className="mt-1 text-[11.5px] opacity-80">如果浏览器拦截了自动打开，请使用右侧按钮。</p>
                  </div>
                  <div className="flex gap-2">
                    {lastCompletedItem.session_id && (
                      <a
                        href={`/home/${lastCompletedItem.session_id}`}
                        className="rounded-lg border border-emerald-300 px-3 py-1.5 font-medium hover:bg-emerald-100 dark:border-emerald-800 dark:hover:bg-emerald-900/40"
                      >
                        查看对话
                      </a>
                    )}
                    <a
                      href={apiUrl(`/api/v1/courseware/files/${lastCompletedItem.html_filename}`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
                    >
                      打开课件
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Preview Card if Coursewares exist */}
            {coursewares.length > 0 && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{coursewares[0].is_default ? "默认课件" : "最近的课件"}</div>
                  <div className="text-[14px] font-medium text-[var(--foreground)] truncate">{coursewares[0].title}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(coursewares[0])}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)]/10 px-3 py-1.5 text-[12px] font-medium text-[var(--primary)] border border-[var(--primary)]/20 hover:bg-[var(--primary)]/20 transition-colors"
                  >
                    <Eye size={14} /> 预览
                  </button>
                  <a
                    href={apiUrl(`/api/v1/courseware/files/${coursewares[0].html_filename}`)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12px] font-medium text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors"
                  >
                    <ExternalLink size={14} /> 新窗口
                  </a>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* History Gallery Tab */
          <div className="space-y-5">
            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
              <div className="flex flex-wrap gap-1.5 w-full sm:w-auto">
                {[
                  { id: "all", label: "全部课件" },
                  { id: "edu-analytic-geometry", label: "解析几何" },
                  { id: "edu-solid-geometry", label: "立体几何" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDomainFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-[12px] font-medium transition-colors ${
                      domainFilter === f.id
                        ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="relative min-w-0 flex-1 sm:w-60">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜索题目或课件..."
                    className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg pl-8 pr-3 py-1.5 text-[12px] text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:outline-none focus:border-[var(--primary)] transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="brand-button-primary inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-[12px] font-medium text-[var(--primary-foreground)] hover:opacity-90"
                >
                  <UploadCloud size={14} /> 导入课件
                </button>
              </div>
            </div>

            {/* Content List / Empty State */}
            {loadingHistory ? (
              <div className="flex min-h-[300px] items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--card)]">
                <Loader2 size={24} className="animate-spin text-[var(--muted-foreground)]" />
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] px-8 text-center bg-[var(--card)]">
                <Presentation size={30} strokeWidth={1.5} className="mb-3 text-[var(--muted-foreground)]" />
                <p className="text-[14px] font-medium text-[var(--foreground)]">暂无过往课件记录</p>
                <p className="mt-1.5 text-[12.5px] text-[var(--muted-foreground)]">去制作工作台创建第一份 3D/2D 交互课件吧。</p>
                <button
                  type="button"
                  onClick={() => setActiveTab("studio")}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--primary-foreground)] hover:opacity-90 transition-opacity"
                >
                  <Plus size={14} /> 新建课件
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredItems.map((item) => {
                  const domainInfo = DOMAIN_MAP[item.domain] || DOMAIN_MAP["geometry"];
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-[var(--muted-foreground)] transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${domainInfo.bgClass}`}>
                            {domainInfo.label}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="mr-1 text-[11.5px] text-[var(--muted-foreground)]">
                              {item.is_default ? "默认课件" : item.created_at?.slice(0, 10)}
                            </span>
                            <a
                              href={apiUrl(`/api/v1/courseware/files/${item.html_filename}`)}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`在新窗口打开${item.title}`}
                              title="在新窗口打开"
                              className="brand-icon-button inline-flex items-center justify-center rounded-xl border border-[var(--border)] p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                            >
                              <ExternalLink size={13} />
                            </a>
                            {!item.is_default && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(item.id)}
                                aria-label={`删除${item.title}`}
                                title="删除课件"
                                className="brand-icon-button inline-flex items-center justify-center rounded-xl border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/40 dark:text-rose-400 dark:hover:bg-rose-950/30 transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                        <h3 className="text-[14px] font-semibold text-[var(--foreground)] truncate mb-1.5">{item.title}</h3>
                        <p className="text-[12px] text-[var(--muted-foreground)] line-clamp-2 bg-[var(--muted)]/50 p-2.5 rounded-xl border border-[var(--border)]/60 font-mono">
                          {item.question_text}
                        </p>
                      </div>

                      {/* Card Actions */}
                      <div className="pt-2 border-t border-[var(--border)]">
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="brand-icon-tile inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)]/10 px-3 py-2 text-[12px] font-medium text-[var(--primary)] border border-[var(--border)] hover:brightness-95 transition-colors"
                        >
                          <Eye size={13} /> 预览
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--foreground)]">导入 HTML 课件</h2>
                <p className="mt-1 text-[11.5px] text-[var(--muted-foreground)]">导入后可在课件库中预览、打开和删除。</p>
              </div>
              <button type="button" onClick={closeImportModal} aria-label="关闭导入窗口" className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]">
                <X size={17} />
              </button>
            </div>

            <label
              className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] px-5 text-center hover:border-[var(--primary)]"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                setImportFile(event.dataTransfer.files?.[0] ?? null);
                setImportError("");
              }}
            >
              <UploadCloud size={24} className="mb-2 text-[var(--primary)]" />
              <span className="text-[12.5px] font-medium text-[var(--foreground)]">
                {importFile ? importFile.name : "点击选择或拖入 HTML 文件"}
              </span>
              <span className="mt-1 text-[11px] text-[var(--muted-foreground)]">仅支持 .html，最大 20 MB</span>
              <input
                type="file"
                accept=".html,text/html"
                className="hidden"
                onChange={(event) => {
                  setImportFile(event.target.files?.[0] ?? null);
                  setImportError("");
                }}
              />
            </label>

            <fieldset>
              <legend className="mb-2 text-[12.5px] font-medium text-[var(--foreground)]">课件分类</legend>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ["edu-analytic-geometry", "解析几何"],
                  ["edu-solid-geometry", "立体几何"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setImportDomain(value)}
                    className={`rounded-xl border px-3 py-2.5 text-[12.5px] font-medium transition-colors ${
                      importDomain === value
                        ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                        : "border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>

            {importError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-600 dark:bg-rose-950/30 dark:text-rose-400">{importError}</p>}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={closeImportModal} disabled={isImporting} className="rounded-lg border border-[var(--border)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--foreground)] hover:bg-[var(--muted)] disabled:opacity-50">
                取消
              </button>
              <button type="button" onClick={() => void handleImport()} disabled={!importFile || isImporting} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--primary-foreground)] hover:opacity-90 disabled:opacity-50">
                {isImporting && <Loader2 size={13} className="animate-spin" />}
                {isImporting ? "正在导入…" : "确认导入"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Fullscreen Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex flex-col p-4 md:p-6 animate-fadeIn">
          <div className="flex items-center justify-between pb-3 bg-[var(--card)] px-5 py-3 rounded-t-2xl border-b border-[var(--border)]">
            <div className="flex items-center gap-2.5">
              <Presentation size={18} className="text-[var(--primary)]" />
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--foreground)]">{previewItem.title}</h2>
                <p className="text-[11px] text-[var(--muted-foreground)]">{previewItem.is_default ? "默认课件" : "个人课件"}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={apiUrl(`/api/v1/courseware/files/${previewItem.html_filename}`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12px] font-medium text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors"
              >
                <ExternalLink size={13} /> 新窗口打开
              </a>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)] rounded-lg transition-colors"
              >
                <X size={18} />
              </button>
            </div>
          </div>
          <div className="flex-1 bg-white rounded-b-2xl overflow-hidden relative shadow-2xl">
            <iframe
              src={apiUrl(`/api/v1/courseware/files/${previewItem.html_filename}`)}
              sandbox="allow-scripts"
              className="w-full h-full border-0"
              title={previewItem.title}
            />
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 max-w-sm w-full space-y-4 shadow-xl">
            <h3 className="text-[15px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <Trash2 size={16} /> 确认物理删除课件？
            </h3>
            <p className="text-[12.5px] text-[var(--muted-foreground)] leading-relaxed">
              此操作将同步从本地硬盘物理删除对应的 HTML 文件及索引项目，无法撤销。
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--border)] text-[12.5px] font-medium text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteConfirmId)}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[12.5px] font-medium transition-colors shadow-sm"
              >
                确认物理删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
