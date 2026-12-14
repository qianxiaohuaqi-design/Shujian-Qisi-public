"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, Printer, Wand2, X } from "lucide-react";
import {
  buildQuestionPaper,
  saveQuestionPaper,
  type QuestionPaperPreview,
  type QuestionPaperRequest,
} from "@/lib/notebook-api";
import { useTeachingAccess } from "@/features/teaching/use-teaching-access";

const MarkdownRenderer = dynamic(
  () => import("@/components/common/MarkdownRenderer"),
  {
    ssr: false,
  },
);

export default function PaperBuilder({
  entryIds,
  onClose,
}: {
  entryIds: number[];
  onClose: () => void;
}) {
  const [title, setTitle] = useState("空间解析几何专题测试卷");
  const [count, setCount] = useState(entryIds.length || 10);
  const [points, setPoints] = useState(5);
  const [knowledge, setKnowledge] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [questionType, setQuestionType] = useState("");
  const [paper, setPaper] = useState<QuestionPaperPreview | null>(null);
  const [answerMode, setAnswerMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const teacher = useTeachingAccess();
  const [generated, setGenerated] = useState<QuestionPaperRequest | null>(null);
  const [saved, setSaved] = useState("");

  async function generate() {
    setLoading(true);
    setError("");
    try {
      const query = {
          title,
          question_count: count,
          seed: 2026,
          points_per_question: points,
          entry_ids: entryIds,
          knowledge_points: knowledge.trim() ? [knowledge.trim()] : [],
          question_types: questionType ? [questionType] : [],
          difficulties: difficulty ? [difficulty] : [],
      };
      setPaper(await buildQuestionPaper(query));
      setGenerated(query);
      setSaved("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (!generated || !paper?.preview_key) return;
    setLoading(true);
    setError("");
    try {
      setSaved((await saveQuestionPaper({ ...generated, preview_key: paper.preview_key })).id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/35 p-4 paper-no-print">
      <div className="mx-auto max-w-4xl rounded-2xl border border-[var(--border)] bg-[var(--background)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">轻量组卷</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              {entryIds.length
                ? `优先使用已选择的 ${entryIds.length} 道题`
                : "从当前题目本按条件抽题，不创建额外试卷数据库"}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-3 p-5 sm:grid-cols-3">
          <label className="sm:col-span-3 text-xs">
            试卷名称
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2"
            />
          </label>
          <label className="text-xs">
            题量
            <input
              type="number"
              min={1}
              max={100}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2"
            />
          </label>
          <label className="text-xs">
            每题默认分值
            <input
              type="number"
              min={1}
              max={100}
              value={points}
              onChange={(e) => setPoints(Math.max(1, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2"
            />
          </label>
          <label className="text-xs">
            知识点（可选）
            <input
              value={knowledge}
              onChange={(e) => setKnowledge(e.target.value)}
              placeholder="如：椭圆"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2"
            />
          </label>
          <label className="text-xs">
            难度（可选）
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2"
            >
              <option value="">全部</option>
              <option value="foundation">基础</option>
              <option value="improvement">提升</option>
              <option value="gaokao_simulation">综合拔尖</option>
              <option value="olympiad">学科竞赛</option>
            </select>
          </label>
          <label className="text-xs">
            题型（可选）
            <select
              value={questionType}
              onChange={(e) => setQuestionType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2"
            >
              <option value="">全部</option>
              <option value="choice">单选</option>
              <option value="multiple_choice">多选</option>
              <option value="fill_in_blank">填空</option>
              <option value="short_answer">解答</option>
              <option value="optional">选做</option>
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => void generate()}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              生成预览
            </button>
          </div>
        </div>

        {error && (
          <p className="mx-5 mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
            {error}
          </p>
        )}
        {paper && (
          <div className="border-t border-[var(--border)] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[var(--muted-foreground)]">
                {paper.summary.question_count} 题 · {paper.summary.total_score}{" "}
                分 · 约 {paper.summary.estimated_minutes} 分钟 · 覆盖{" "}
                {paper.summary.knowledge_points.join("、")}
              </div>
              <div className="flex gap-2">
                {teacher && paper.items.length > 0 && (saved ? (
                  <Link className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs" href={`/teaching/resources?type=paper&item=${saved}`}>
                    查看已保存试卷
                  </Link>
                ) : (
                  <button type="button" disabled={loading} onClick={() => void save()} className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs">
                    保存到资源库
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAnswerMode((value) => !value)}
                  className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs"
                >
                  {answerMode ? "切换学生卷" : "切换解析卷"}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  浏览器打印
                </button>
              </div>
            </div>
            <div className="mb-4 grid gap-2 text-xs sm:grid-cols-3">
              <p className="rounded-lg bg-[var(--muted)]/40 p-2">
                知识点：
                {Object.entries(paper.summary.knowledge_coverage)
                  .map(([name, value]) => `${name} ${value}题`)
                  .join("、")}
              </p>
              <p className="rounded-lg bg-[var(--muted)]/40 p-2">
                题型：
                {Object.entries(paper.summary.question_type_distribution)
                  .map(([name, value]) => `${name} ${value}题`)
                  .join("、")}
              </p>
              <p className="rounded-lg bg-[var(--muted)]/40 p-2">
                难度：
                {Object.entries(paper.summary.difficulty_distribution)
                  .map(([name, value]) => `${name} ${value}题`)
                  .join("、")}
              </p>
            </div>
            {paper.warnings.map((warning) => (
              <p
                key={warning}
                className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-700"
              >
                <AlertTriangle className="h-4 w-4" />
                {warning}
              </p>
            ))}
            <article
              id="question-paper-print"
              className="rounded-xl bg-white p-8 text-black"
            >
              <h1 className="text-center text-xl font-bold">
                {paper.title}
                {answerMode ? "（解析卷）" : "（学生卷）"}
              </h1>
              <p className="mt-2 text-center text-sm">
                总分：{paper.summary.total_score} 分　建议用时：
                {paper.summary.estimated_minutes} 分钟
              </p>
              <div className="mt-8 space-y-7">
                {paper.items.map((item, index) => (
                  <section key={item.id} className="break-inside-avoid">
                    <div className="flex gap-2">
                      <b>{index + 1}.</b>
                      <MarkdownRenderer
                        content={item.question}
                        variant="prose"
                      />
                      <span className="ml-auto shrink-0 text-sm">
                        （{Number(item.metadata?.score) || points} 分）
                      </span>
                    </div>
                    {Object.entries(item.options || {}).map(([key, value]) => (
                      <p key={key} className="ml-7 text-sm">
                        {key}. {value}
                      </p>
                    ))}
                    {answerMode && (
                      <div className="ml-7 mt-3 border-l-2 border-slate-300 pl-3 text-sm">
                        <p>
                          <b>答案：</b>
                          {item.correct_answer}
                        </p>
                        {item.explanation && (
                          <MarkdownRenderer
                            content={item.explanation}
                            variant="prose"
                          />
                        )}
                      </div>
                    )}
                  </section>
                ))}
              </div>
            </article>
          </div>
        )}
      </div>
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #question-paper-print,
          #question-paper-print * {
            visibility: visible !important;
          }
          #question-paper-print {
            position: absolute;
            inset: 0;
            width: 100%;
            padding: 24mm;
          }
          .paper-no-print {
            background: white !important;
            padding: 0 !important;
          }
        }
      `}</style>
    </div>
  );
}
