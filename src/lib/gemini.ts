/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Task, FocusSession, Habit } from "../types";

// Legacy filename retained to avoid broad import-path refactors.

export interface DecomposeMeta {
  subtasks: string[];
  keywords: string[];
}

export interface DecomposeOptions {
  taskId?: string;
  forceRefresh?: boolean;
}

export async function decomposeTaskWithMeta(
  taskTitle: string,
  taskContext?: string,
  options: DecomposeOptions = {}
): Promise<DecomposeMeta> {
  try {
    const response = await fetch("/api/ai/decompose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskTitle,
        taskContext,
        taskId: options.taskId,
        forceRefresh: options.forceRefresh === true,
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Decompose API error: ${details}`);
    }

    const data = await response.json();
    return {
      subtasks: Array.isArray(data?.subtasks) ? (data.subtasks as string[]) : [],
      keywords: Array.isArray(data?.keywords)
        ? data.keywords.filter((item: unknown) => typeof item === "string") as string[]
        : [],
    };
  } catch (error) {
    console.error("Failed to decompose task with meta:", error);
    return { subtasks: [], keywords: [] };
  }
}

export async function decomposeTask(taskTitle: string, taskContext?: string) {
  const data = await decomposeTaskWithMeta(taskTitle, taskContext);
  return data.subtasks;
}

export async function chatWithAI(
  messages: { role: string, content: string }[], 
  currentTasks: Task[],
  sessions: FocusSession[] = [],
  habits: Habit[] = []
) {
  try {
    const response = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages,
        currentTasks,
        sessions,
        habits,
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Chat API error: ${details}`);
    }

    const data = await response.json();
    return data?.content || "我在这里帮你保持专心。";
  } catch (error) {
    console.error("AI chat failed:", error);
    return "我现在连接有点问题，但我依然在这里支持你。";
  }
}
