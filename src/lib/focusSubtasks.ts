/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FocusSubtask, FocusSubtaskSource } from "../types";

type FocusSubtaskInput = {
  id?: string;
  title: string;
  completed?: boolean;
  completedAt?: string | null;
  createdAt?: string;
  source?: FocusSubtaskSource;
};

function normalizeSubtask(item: any): FocusSubtask {
  return {
    id: String(item.id),
    taskId: String(item.taskId),
    title: String(item.title ?? ""),
    sortOrder: Number(item.sortOrder ?? 0),
    completed: !!item.completed,
    completedAt: item.completedAt ?? null,
    createdAt: String(item.createdAt ?? new Date().toISOString()),
    source: item.source === "ai" ? "ai" : "manual",
  };
}

export async function getFocusSubtasks(taskId: string): Promise<FocusSubtask[]> {
  const res = await fetch(`/api/tasks/${taskId}/focus-subtasks`);
  if (!res.ok) {
    const details = await res.text();
    throw new Error(`Load focus subtasks failed: ${details}`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data.map(normalizeSubtask) : [];
}

export async function saveFocusSubtasks(taskId: string, subtasks: FocusSubtaskInput[]): Promise<FocusSubtask[]> {
  const res = await fetch(`/api/tasks/${taskId}/focus-subtasks`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subtasks: subtasks.map((item, index) => ({
        ...item,
        sortOrder: index,
      })),
    }),
  });

  if (!res.ok) {
    const details = await res.text();
    throw new Error(`Save focus subtasks failed: ${details}`);
  }

  const data = await res.json();
  return Array.isArray(data) ? data.map(normalizeSubtask) : [];
}

export async function toggleFocusSubtask(taskId: string, subtaskId: string): Promise<{
  subtask: FocusSubtask;
  taskCompleted: boolean;
}> {
  const res = await fetch(`/api/tasks/${taskId}/focus-subtasks/${subtaskId}/toggle`, {
    method: "POST",
  });

  if (!res.ok) {
    const details = await res.text();
    throw new Error(`Toggle focus subtask failed: ${details}`);
  }

  const data = await res.json();
  return {
    subtask: normalizeSubtask(data?.subtask ?? {}),
    taskCompleted: !!data?.taskCompleted,
  };
}
