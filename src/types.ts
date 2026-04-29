/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Task {
  id: string;
  title: string;
  completed: boolean;
  priority: 'low' | 'medium' | 'high';
  dueDate?: string;
  category?: string;
  subtasks?: string[];
  createdAt: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface FocusSession {
  id: string;
  taskId: string;
  startTime: string;
  focusTime: number; // total seconds focused
  restTime: number; // total seconds rested
  lastUpdate: string;
  status: 'completed' | 'interrupted';
}

export interface Habit {
  id: string;
  title: string;
  icon: string;
  color: string;
  streak: number;
  createdAt: string;
  logs: string[]; // dates of completion YYYY-MM-DD
}

export type FocusSubtaskSource = "manual" | "ai";

export interface FocusSubtask {
  id: string;
  taskId: string;
  title: string;
  sortOrder: number;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
  source: FocusSubtaskSource;
}

export type LayoutState = 'canvas' | 'copilot' | 'focus';
