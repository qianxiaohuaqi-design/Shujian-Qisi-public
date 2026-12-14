"use client";

import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowUpRight, BookOpen, ChartNoAxesCombined, GraduationCap, Library,
  MessageSquare, NotebookPen, Presentation, Send,
} from "lucide-react";
import { useTeachingNavigation } from "@/features/teaching/navigation-context";
import { COMPETITION_MODE, COMPETITION_PRODUCT_NAME, COMPETITION_TAGLINE } from "@/lib/competition-mode";

const chat = {
  title: "开始智能对话", href: "/home", icon: MessageSquare,
  description: "写下题目和你已经尝试的步骤。比如问「求点到平面的距离时，怎样选法向量？」再针对卡住的那一步追问。",
};
const library = {
  title: "打开课件库", href: "/courseware?tab=library", icon: Presentation,
  description: "选一份课件，点击「预览」。在课件里旋转图形或调整参数，观察几何关系怎样变化。",
};
const studentSteps = [
  chat, library,
  { title: "进入教学中心", href: "/teaching", icon: GraduationCap,
    description: "点击「加入教学班」，填写老师提供的邀请码。进入班级后，打开课堂材料或待完成的作业。" },
  { title: "查看个人学情", href: "/space/analytics", icon: ChartNoAxesCombined,
    description: "提交作业或测试后查看回执。老师公布反馈后，再查看得分、错题和待复习的知识点。" },
];
const teacherSteps = [
  { title: "管理课程与班级", href: "/teaching", icon: GraduationCap,
    description: "点击「新建课程」，在课程中开设教学班。打开班级设置，将邀请码发给学生。" },
  library,
  { title: "设计教案", href: "/book", icon: BookOpen,
    description: "填写课题和课时，选择教案类型。生成后核对推导步骤，可以从课件库关联适合课堂演示的图形。" },
  { title: "从题库组卷", href: "/space/questions", icon: Library,
    description: "勾选题目后点击「智能组卷」，填写试卷名称，预览学生卷和解析卷。" },
  { title: "发布课堂活动", href: "/teaching/publications", icon: Send,
    description: "点击「新建发布」，添加内容并选择目标教学班。预览学生将看到的内容，再确认发布。" },
  { title: "查看班级学情", href: "/space/analytics", icon: ChartNoAxesCombined,
    description: "选择课程和教学班，查看学生作答与知识点得分，找出下次课要讲评的题目。" },
];

export default function GuidePage() {
  const { teacher } = useTeachingNavigation();
  if (!COMPETITION_MODE) notFound();
  const title = teacher === null ? "使用指南" : teacher ? "教师使用指南" : "学生使用指南";
  const steps = teacher === null ? [chat, library] : teacher ? teacherSteps : studentSteps;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:py-9">
        <header className="brand-hero mb-5 flex items-center justify-between gap-5 overflow-hidden rounded-[28px] border border-[var(--border)] px-6 py-7 sm:px-8">
          <div>
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-[var(--primary)]">
              <Image src="/shujian-mark.svg" alt="" width={26} height={26} className="rounded-lg" />
              {COMPETITION_PRODUCT_NAME}
              <span className="border-l border-[var(--border)] pl-2">{COMPETITION_TAGLINE}</span>
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-[var(--foreground)] sm:text-4xl">{title}</h1>
          </div>
          <Image src="/shujian-hero.png" alt="" width={144} height={144} sizes="144px" className="hidden h-28 w-28 rounded-2xl md:block" />
        </header>

        <ul className="grid gap-3 sm:grid-cols-2">
          {steps.map(({ title, description, href, icon: Icon }) => (
            <li key={href}>
              <Link href={href} aria-label={title}
                className="group block h-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 focus-visible:outline-2 focus-visible:outline-[var(--primary)] motion-safe:transition-colors hover:border-[var(--primary)]">
                <div className="flex items-center gap-3">
                  <span className="brand-icon-tile inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"><Icon size={18} aria-hidden /></span>
                  <h2 className="text-base font-semibold text-[var(--foreground)]">{title}</h2>
                  <ArrowUpRight size={16} aria-hidden className="ml-auto shrink-0 text-[var(--primary)]" />
                </div>
                <p className="mt-3 text-sm leading-6 text-[var(--muted-foreground)]">{description}</p>
              </Link>
            </li>
          ))}
        </ul>
        <section className="mt-5 rounded-2xl border border-[var(--border)] px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold"><NotebookPen size={17} aria-hidden />自己制作课件</h2>
          <p className="mt-2 text-sm leading-7 text-[var(--muted-foreground)]">
            打开<Link href="/courseware" className="mx-1 text-[var(--primary)] underline">可视化课件工作台</Link>，输入题目，选择模型并开始生成。生成成功后可以在课件库再次打开。
            如果模型列表为空，请先到<Link href="/settings/llm" className="mx-1 text-[var(--primary)] underline">模型设置</Link>添加可用的 API 配置。
          </p>
        </section>
      </div>
    </div>
  );
}
