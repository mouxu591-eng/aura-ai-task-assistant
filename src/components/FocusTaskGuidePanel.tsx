/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Bot,
  CheckCircle2,
  Compass,
  Flag,
  ListChecks,
  Loader2,
  PencilLine,
  Plus,
  RefreshCw,
  Trash2
} from "lucide-react";
import { FocusSubtask, FocusSubtaskSource, Task } from "../types";
import { cn } from "../lib/utils";
import { decomposeTaskWithMeta } from "../lib/gemini";
import { getFocusSubtasks, saveFocusSubtasks, toggleFocusSubtask } from "../lib/focusSubtasks";

interface FocusTaskGuidePanelProps {
  task: Task | null;
  className?: string;
  onTaskAutoCompleted?: (taskId: string) => void;
}

type GuideMode = "mode-select" | "ai-brief" | "draft-edit" | "review" | "checklist";
type PersistedFocusGuideProgress = {
  mode: GuideMode;
  draftSource: FocusSubtaskSource;
  draftTitles: string[];
  aiTaskContent: string;
  aiReferenceKeywords: string[];
  updatedAt: string;
};

const PRIORITY_LABEL: Record<Task["priority"], string> = {
  high: "高优先级",
  medium: "中优先级",
  low: "低优先级",
};

const AI_FOCUS_PROGRESS_KEY_PREFIX = "aura_focus_guide_progress_";
const DRAFT_MODES: GuideMode[] = ["ai-brief", "draft-edit", "review"];
const GUIDE_MODES: GuideMode[] = ["mode-select", "ai-brief", "draft-edit", "review", "checklist"];

const MODE_LABEL: Record<GuideMode, string> = {
  "mode-select": "选择拆分方式",
  "ai-brief": "补充任务信息",
  "draft-edit": "编辑拆分草稿",
  review: "总览确认",
  checklist: "逐步完成打卡",
};

function getFocusGuideProgressKey(taskId: string) {
  return `${AI_FOCUS_PROGRESS_KEY_PREFIX}${taskId}`;
}

function clearPersistedFocusGuideProgress(taskId: string) {
  try {
    localStorage.removeItem(getFocusGuideProgressKey(taskId));
  } catch (e) {
    console.warn("Failed to clear focus guide progress cache", e);
  }
}

function readPersistedFocusGuideProgress(taskId: string): PersistedFocusGuideProgress | null {
  try {
    const raw = localStorage.getItem(getFocusGuideProgressKey(taskId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedFocusGuideProgress>;
    const mode = GUIDE_MODES.includes(parsed.mode as GuideMode) ? (parsed.mode as GuideMode) : "mode-select";
    const draftSource = parsed.draftSource === "ai" ? "ai" : "manual";
    const draftTitles = Array.isArray(parsed.draftTitles)
      ? parsed.draftTitles.filter((item): item is string => typeof item === "string")
      : [];
    const aiTaskContent = typeof parsed.aiTaskContent === "string" ? parsed.aiTaskContent : "";
    const aiReferenceKeywords = Array.isArray(parsed.aiReferenceKeywords)
      ? parsed.aiReferenceKeywords.filter((item): item is string => typeof item === "string")
      : [];

    return {
      mode,
      draftSource,
      draftTitles,
      aiTaskContent,
      aiReferenceKeywords,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch (e) {
    console.warn("Failed to parse focus guide progress cache", e);
    return null;
  }
}

function writePersistedFocusGuideProgress(taskId: string, payload: PersistedFocusGuideProgress) {
  try {
    localStorage.setItem(getFocusGuideProgressKey(taskId), JSON.stringify(payload));
  } catch (e) {
    console.warn("Failed to persist focus guide progress cache", e);
  }
}

function formatCompletedAt(completedAt: string | null) {
  if (!completedAt) return "";
  const date = new Date(completedAt);
  if (Number.isNaN(date.getTime())) return completedAt;
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function FocusTaskGuidePanel({ task, className, onTaskAutoCompleted }: FocusTaskGuidePanelProps) {
  const [mode, setMode] = useState<GuideMode>("mode-select");
  const [subtasks, setSubtasks] = useState<FocusSubtask[]>([]);
  const [draftSource, setDraftSource] = useState<FocusSubtaskSource>("manual");
  const [draftTitles, setDraftTitles] = useState<string[]>([""]);
  const [aiTaskContent, setAiTaskContent] = useState("");
  const [aiReferenceKeywords, setAiReferenceKeywords] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  const normalizedDraftTitles = useMemo(
    () => draftTitles.map((title) => title.trim()).filter((title) => title.length > 0),
    [draftTitles]
  );

  useEffect(() => {
    let cancelled = false;

    if (!task) {
      setIsHydrated(false);
      setMode("mode-select");
      setSubtasks([]);
      setDraftTitles([""]);
      setDraftSource("manual");
      setAiTaskContent("");
      setAiReferenceKeywords([]);
      setError(null);
      return;
    }

    const bootstrap = async () => {
      setIsLoading(true);
      setIsHydrated(false);
      setError(null);
      setSubtasks([]);
      const persisted = readPersistedFocusGuideProgress(task.id);
      try {
        const saved = await getFocusSubtasks(task.id);
        if (cancelled) return;
        setSubtasks(saved);

        const hasDraftSnapshot =
          !!persisted &&
          DRAFT_MODES.includes(persisted.mode);

        if (hasDraftSnapshot && persisted) {
          setMode(persisted.mode);
          setDraftSource(persisted.draftSource);
          setDraftTitles(persisted.draftTitles.length > 0 ? persisted.draftTitles : [""]);
          setAiTaskContent(persisted.aiTaskContent);
          setAiReferenceKeywords(persisted.aiReferenceKeywords);
        } else if (saved.length > 0) {
          setMode("checklist");
          setDraftSource(saved.some((item) => item.source === "ai") ? "ai" : "manual");
          setDraftTitles(saved.map((item) => item.title));
          setAiTaskContent(persisted?.aiTaskContent ?? "");
          setAiReferenceKeywords(persisted?.aiReferenceKeywords ?? []);
        } else {
          setMode("mode-select");
          setDraftSource(persisted?.draftSource ?? "manual");
          setDraftTitles(
            persisted?.draftTitles?.some((title) => title.trim().length > 0)
              ? persisted.draftTitles
              : [""]
          );
          setAiTaskContent(persisted?.aiTaskContent ?? "");
          setAiReferenceKeywords(persisted?.aiReferenceKeywords ?? []);
        }
      } catch (loadErr) {
        if (cancelled) return;
        const hasDraftSnapshot =
          !!persisted &&
          DRAFT_MODES.includes(persisted.mode);
        if (hasDraftSnapshot && persisted) {
          setMode(persisted.mode);
          setDraftSource(persisted.draftSource);
          setDraftTitles(persisted.draftTitles.length > 0 ? persisted.draftTitles : [""]);
          setAiTaskContent(persisted.aiTaskContent);
          setAiReferenceKeywords(persisted.aiReferenceKeywords);
        } else {
          setMode("mode-select");
          setSubtasks([]);
          setDraftTitles([""]);
          setAiTaskContent("");
          setAiReferenceKeywords([]);
        }
        setError(loadErr instanceof Error ? loadErr.message : "加载拆分数据失败");
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          setIsHydrated(true);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [task]);

  useEffect(() => {
    if (!task || !isHydrated) return;
    writePersistedFocusGuideProgress(task.id, {
      mode,
      draftSource,
      draftTitles,
      aiTaskContent,
      aiReferenceKeywords,
      updatedAt: new Date().toISOString(),
    });
  }, [task, isHydrated, mode, draftSource, draftTitles, aiTaskContent, aiReferenceKeywords]);

  const beginManualSplit = () => {
    setDraftSource("manual");
    setDraftTitles(subtasks.length > 0 ? subtasks.map((item) => item.title) : [""]);
    setAiReferenceKeywords([]);
    setMode("draft-edit");
    setError(null);
  };

  const openAiBrief = () => {
    setDraftSource("ai");
    setMode("ai-brief");
    setAiReferenceKeywords([]);
    setError(null);
  };

  const beginAiSplit = async (forceRefresh = false) => {
    if (!task) return;
    const content = aiTaskContent.trim();
    if (!content) {
      setError("请先补充任务大概内容，再使用 AI 辅助拆分。");
      return;
    }

    setIsGenerating(true);
    setError(null);
    try {
      const taskContext = content;
      const result = await decomposeTaskWithMeta(task.title, taskContext, {
        taskId: task.id,
        forceRefresh,
      });
      if (result.subtasks.length === 0) {
        setDraftTitles([""]);
        setError("AI 暂时没有生成可用步骤，请手动补充。");
        setAiReferenceKeywords([]);
      } else {
        setDraftTitles(result.subtasks);
        setAiReferenceKeywords(result.keywords);
      }
      setMode("draft-edit");
    } finally {
      setIsGenerating(false);
    }
  };

  const addDraftRow = () => {
    setDraftTitles((prev) => [...prev, ""]);
  };

  const updateDraftRow = (index: number, nextValue: string) => {
    setDraftTitles((prev) => prev.map((title, i) => (i === index ? nextValue : title)));
  };

  const removeDraftRow = (index: number) => {
    setDraftTitles((prev) => {
      const filtered = prev.filter((_, i) => i !== index);
      return filtered.length > 0 ? filtered : [""];
    });
  };

  const goReview = () => {
    if (normalizedDraftTitles.length === 0) {
      setError("请至少保留一个有效子任务。");
      return;
    }
    setError(null);
    setMode("review");
  };

  const confirmDraft = async () => {
    if (!task) return;
    if (normalizedDraftTitles.length === 0) {
      setError("请至少保留一个有效子任务。");
      return;
    }

    setSavingDraft(true);
    setError(null);
    try {
      const saved = await saveFocusSubtasks(
        task.id,
        normalizedDraftTitles.map((title) => ({
          title,
          source: draftSource,
          completed: false,
          completedAt: null,
        }))
      );
      setSubtasks(saved);
      setDraftTitles(saved.map((item) => item.title));
      setMode("checklist");
    } catch (saveErr) {
      setError(saveErr instanceof Error ? saveErr.message : "保存拆分草稿失败");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleToggleSubtask = async (subtask: FocusSubtask) => {
    if (!task || togglingId) return;
    setTogglingId(subtask.id);
    setError(null);
    try {
      const result = await toggleFocusSubtask(task.id, subtask.id);
      setSubtasks((prev) => prev.map((item) => (item.id === result.subtask.id ? result.subtask : item)));
      if (result.taskCompleted) {
        clearPersistedFocusGuideProgress(task.id);
        onTaskAutoCompleted?.(task.id);
      }
    } catch (toggleErr) {
      setError(toggleErr instanceof Error ? toggleErr.message : "更新打卡状态失败");
    } finally {
      setTogglingId(null);
    }
  };

  if (!task) {
    return (
      <div className={cn("h-full min-h-0 flex flex-col items-center justify-center text-center p-10", className)}>
        <div className="w-14 h-14 rounded-full border border-white/10 bg-white/[0.03] flex items-center justify-center mb-6">
          <Compass className="w-6 h-6 text-white/45" />
        </div>
        <h3 className="text-xl font-light tracking-tight text-white/85 mb-2">请选择一个专注任务</h3>
        <p className="text-[11px] uppercase tracking-[0.24em] font-mono text-white/30">
          从左侧任务列表选择后，将在此进入拆分与打卡流程
        </p>
      </div>
    );
  }

  return (
    <div className={cn("h-full min-h-0 flex flex-col p-8", className)}>
      <div className="mb-7">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] font-mono text-white/35">
            <ListChecks className="w-3 h-3" />
            <span>学习陪同流程</span>
          </div>
          <span className="text-[10px] uppercase tracking-[0.24em] font-mono text-white/28">{MODE_LABEL[mode]}</span>
        </div>

        <h3 className="text-[28px] font-light tracking-tight text-white/90 leading-tight mb-4">{task.title}</h3>

        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/10 bg-white/[0.03] text-[10px] uppercase tracking-wider font-mono text-white/60">
            <Flag className="w-3 h-3" />
            {PRIORITY_LABEL[task.priority]}
          </span>
          <span className="px-3 py-1.5 rounded-full border border-white/10 bg-white/[0.02] text-[10px] uppercase tracking-wider font-mono text-white/45">
            当前步骤 {subtasks.length}
          </span>
        </div>

        {draftSource === "ai" && aiReferenceKeywords.length > 0 && (
          <div className="mt-4 p-3 rounded-xl border border-white/[0.08] bg-white/[0.02]">
            <div className="text-[10px] uppercase tracking-[0.22em] font-mono text-white/35 mb-2">
              本次拆解参考关键词
            </div>
            <div className="flex flex-wrap gap-2">
              {aiReferenceKeywords.map((keyword) => (
                <span
                  key={keyword}
                  className="px-2.5 py-1 rounded-full border border-white/[0.1] bg-white/[0.03] text-[10px] tracking-wide text-white/68"
                >
                  {keyword}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-white/12 bg-white/[0.03] px-4 py-3 text-xs text-white/70">{error}</div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-2">
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-white/45 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            加载专注步骤中...
          </div>
        ) : null}

        {!isLoading && mode === "mode-select" ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={beginManualSplit}
              className="w-full text-left texture-glass rounded-2xl p-5 border border-white/[0.08] hover:border-white/25 transition-all"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-white/80 mb-2">
                <PencilLine className="w-4 h-4" />
                自己拆分任务
              </div>
              <p className="text-sm text-white/45">手动编辑步骤，按你的学习节奏自定义拆分。</p>
            </button>

            <button
              type="button"
              onClick={openAiBrief}
              disabled={isGenerating}
              className="w-full text-left texture-glass rounded-2xl p-5 border border-white/[0.08] hover:border-white/25 transition-all disabled:opacity-60"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-white/80 mb-2">
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
                AI 辅助拆分
              </div>
              <p className="text-sm text-white/45">结合任务标题、任务内容与联网摘要，生成更贴切的 3-5 个步骤。</p>
            </button>

            {subtasks.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setMode("checklist")}
                  className="text-xs uppercase tracking-[0.2em] font-mono text-white/45 hover:text-white/75 transition-colors"
                >
                  继续当前打卡清单
                </button>
              </div>
            )}
          </div>
        ) : null}

        {!isLoading && mode === "ai-brief" ? (
          <div className="space-y-4">
            <div className="texture-glass rounded-2xl p-4 border border-white/[0.08]">
              <div className="text-[10px] uppercase tracking-[0.24em] font-mono text-white/30 mb-2">任务大概内容</div>
              <textarea
                value={aiTaskContent}
                onChange={(e) => setAiTaskContent(e.target.value)}
                placeholder="例如：我要准备一场 20 分钟的机器学习入门分享，包含案例演示..."
                rows={4}
                className="w-full bg-transparent border-none outline-none text-sm text-white/85 placeholder:text-white/20 resize-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setMode("mode-select")}
                className="px-4 py-2 text-xs uppercase tracking-widest font-mono rounded-xl border border-white/[0.08] text-white/40 hover:text-white/70 transition-all"
              >
                返回方式选择
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void beginAiSplit(true)}
                  disabled={isGenerating}
                  className="px-4 py-2 text-xs uppercase tracking-widest font-mono rounded-xl border border-white/[0.1] text-white/55 hover:text-white/85 hover:border-white/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  重新检索并拆解
                </button>
                <button
                  type="button"
                  onClick={() => void beginAiSplit()}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs uppercase tracking-widest font-medium rounded-xl border border-white/15 text-white/80 bg-white/[0.05] hover:bg-white/[0.09] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
                  生成拆分草稿
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {!isLoading && mode === "draft-edit" ? (
          <div className="space-y-4">
            {draftTitles.map((title, index) => (
              <motion.div
                key={`draft-${index}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="texture-glass rounded-2xl p-4 border border-white/[0.08]"
              >
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-mono uppercase tracking-[0.24em] text-white/35 shrink-0">步骤 {index + 1}</span>
                  <input
                    value={title}
                    onChange={(e) => updateDraftRow(index, e.target.value)}
                    placeholder="输入该步骤要完成的具体动作..."
                    className="flex-1 bg-transparent border-none outline-none text-sm text-white/85 placeholder:text-white/20"
                  />
                  <button
                    type="button"
                    onClick={() => removeDraftRow(index)}
                    className="text-white/25 hover:text-white/70 transition-colors"
                    aria-label={`删除步骤 ${index + 1}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            ))}

            <button
              type="button"
              onClick={addDraftRow}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs uppercase tracking-widest font-mono rounded-xl border border-white/[0.1] text-white/55 hover:text-white/85 hover:border-white/25 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              新增步骤
            </button>

            <div className="pt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setMode("mode-select")}
                className="px-4 py-2 text-xs uppercase tracking-widest font-mono rounded-xl border border-white/[0.08] text-white/40 hover:text-white/70 transition-all"
              >
                返回方式选择
              </button>
              <button
                type="button"
                onClick={goReview}
                disabled={normalizedDraftTitles.length === 0}
                className="px-5 py-2 text-xs uppercase tracking-widest font-medium rounded-xl border border-white/15 text-white/80 bg-white/[0.05] hover:bg-white/[0.09] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                进入总览确认
              </button>
            </div>
          </div>
        ) : null}

        {!isLoading && mode === "review" ? (
          <div className="space-y-4">
            {normalizedDraftTitles.map((title, index) => (
              <div key={`review-${index}`} className="texture-glass rounded-2xl p-4 border border-white/[0.08]">
                <div className="text-[10px] uppercase tracking-[0.24em] font-mono text-white/30 mb-2">步骤 {index + 1}</div>
                <p className="text-sm text-white/85 leading-relaxed">{title}</p>
              </div>
            ))}

            <div className="pt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setMode("draft-edit")}
                className="px-4 py-2 text-xs uppercase tracking-widest font-mono rounded-xl border border-white/[0.08] text-white/40 hover:text-white/70 transition-all"
              >
                返回编辑
              </button>
              <button
                type="button"
                onClick={() => void confirmDraft()}
                disabled={savingDraft}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs uppercase tracking-widest font-medium rounded-xl border border-white/15 text-white/80 bg-white/[0.05] hover:bg-white/[0.09] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {savingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                确认并开始打卡
              </button>
            </div>
          </div>
        ) : null}

        {!isLoading && mode === "checklist" ? (
          <div className="space-y-4">
            {subtasks.length === 0 ? (
              <div className="texture-glass rounded-2xl p-6 border border-white/[0.08]">
                <p className="text-sm text-white/55 mb-4">当前还没有拆分步骤，请先选择一种拆分方式。</p>
                <button
                  type="button"
                  onClick={() => setMode("mode-select")}
                  className="px-4 py-2 text-xs uppercase tracking-widest font-mono rounded-xl border border-white/[0.1] text-white/55 hover:text-white/85 transition-all"
                >
                  去拆分
                </button>
              </div>
            ) : (
              subtasks.map((subtask, index) => (
                <button
                  type="button"
                  key={subtask.id}
                  onClick={() => void handleToggleSubtask(subtask)}
                  disabled={togglingId === subtask.id}
                  className={cn(
                    "w-full text-left rounded-2xl p-4 border transition-all duration-300",
                    subtask.completed
                      ? "bg-white/[0.06] border-white/[0.18]"
                      : "texture-glass border-white/[0.08] hover:border-white/[0.22]"
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        "mt-1 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-all",
                        subtask.completed ? "border-white/60 bg-white/90 text-black" : "border-white/30 text-transparent"
                      )}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] uppercase tracking-[0.24em] font-mono text-white/30 mb-1">步骤 {index + 1}</div>
                      <p
                        className={cn(
                          "text-sm leading-relaxed",
                          subtask.completed ? "text-white/55 line-through" : "text-white/88"
                        )}
                      >
                        {subtask.title}
                      </p>
                      {subtask.completedAt && (
                        <p className="text-[11px] text-white/35 mt-2">完成于 {formatCompletedAt(subtask.completedAt)}</p>
                      )}
                    </div>
                    {togglingId === subtask.id && <Loader2 className="w-4 h-4 text-white/40 animate-spin mt-1" />}
                  </div>
                </button>
              ))
            )}

            <div className="pt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-white/35">
                已完成 {subtasks.filter((item) => item.completed).length} / {subtasks.length}
              </p>
              <button
                type="button"
                onClick={() => setMode("mode-select")}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs uppercase tracking-widest font-mono rounded-xl border border-white/[0.1] text-white/55 hover:text-white/85 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                重新拆分
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
