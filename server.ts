import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import { createHash } from "crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local env files for server-side secrets.
dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

const DEEPSEEK_BASE_URL = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || "";
const DEEPSEEK_CHAT_MODEL = process.env.DEEPSEEK_CHAT_MODEL || "deepseek-chat";

type DeepSeekMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

async function callDeepSeek(messages: DeepSeekMessage[], temperature = 0.7, jsonMode = false) {
  if (!DEEPSEEK_API_KEY) {
    throw new Error("DEEPSEEK_API_KEY is not configured");
  }

  const response = await fetch(`${DEEPSEEK_BASE_URL}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: DEEPSEEK_CHAT_MODEL,
      messages,
      temperature,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`DeepSeek API error (${response.status}): ${details}`);
  }

  const data = await response.json() as any;
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error("DeepSeek response missing message content");
  }

  return content;
}

function parseJsonSafely(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    const first = text.indexOf("{");
    const last = text.lastIndexOf("}");
    if (first >= 0 && last > first) {
      return JSON.parse(text.slice(first, last + 1));
    }
    throw new Error("No valid JSON object found in response");
  }
}

type WebEvidence = {
  title: string;
  snippet: string;
  source: string;
  url?: string;
};

type TaskContextProfile = {
  intent: string;
  keywords: string[];
  domainLabels: string[];
  expectedOutputs: string[];
};

type DomainKnowledgeCard = {
  domainName: string;
  coreConcepts: string[];
  commonWorkflow: string[];
  keyOutputs: string[];
  commonRisks: string[];
  qualityCriteria: string[];
  domainTerms: string[];
};

const DECOMPOSE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DECOMPOSE_QUALITY_THRESHOLD = 0.8;

function stripHtmlTags(input: string) {
  return input.replace(/<[^>]+>/g, " ");
}

function decodeHtmlEntities(input: string) {
  return input
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function cleanSnippet(input: string, maxLen = 180) {
  const cleaned = decodeHtmlEntities(stripHtmlTags(input))
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...` : cleaned;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json() as Promise<any>;
  } finally {
    clearTimeout(timeout);
  }
}

function flattenDuckDuckGoTopics(topics: any[]): any[] {
  const result: any[] = [];
  topics.forEach((topic) => {
    if (Array.isArray(topic?.Topics)) {
      result.push(...flattenDuckDuckGoTopics(topic.Topics));
      return;
    }
    result.push(topic);
  });
  return result;
}

async function searchDuckDuckGo(query: string): Promise<WebEvidence[]> {
  const apiUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_redirect=1&no_html=1&skip_disambig=1`;
  const data = await fetchJsonWithTimeout(apiUrl);

  const evidences: WebEvidence[] = [];
  if (typeof data?.AbstractText === "string" && data.AbstractText.trim()) {
    evidences.push({
      title: data.Heading || query,
      snippet: cleanSnippet(data.AbstractText),
      source: "DuckDuckGo",
      url: data.AbstractURL,
    });
  }

  const related = flattenDuckDuckGoTopics(Array.isArray(data?.RelatedTopics) ? data.RelatedTopics : []);
  related
    .filter((item: any) => typeof item?.Text === "string" && item.Text.trim())
    .slice(0, 4)
    .forEach((item: any) => {
      const text = String(item.Text);
      const [maybeTitle, ...rest] = text.split(" - ");
      evidences.push({
        title: maybeTitle?.trim() || query,
        snippet: cleanSnippet(rest.join(" - ") || text),
        source: "DuckDuckGo",
        url: item.FirstURL,
      });
    });

  return evidences;
}

async function searchWikipedia(query: string, locale: "zh" | "en"): Promise<WebEvidence[]> {
  const host = locale === "zh" ? "zh.wikipedia.org" : "en.wikipedia.org";
  const apiUrl = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=1&format=json&origin=*`;
  const data = await fetchJsonWithTimeout(apiUrl);

  const list = Array.isArray(data?.query?.search) ? data.query.search : [];
  return list.slice(0, 3).map((item: any) => ({
    title: String(item.title || query),
    snippet: cleanSnippet(String(item.snippet || "")),
    source: locale === "zh" ? "Wikipedia(zh)" : "Wikipedia(en)",
    url: `https://${host}/wiki/${encodeURIComponent(String(item.title || ""))}`,
  }));
}

async function gatherWebResearchForQueries(queries: string[]): Promise<WebEvidence[]> {
  const normalizedQueries = Array.from(
    new Set(
      queries
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => item.slice(0, 180))
    )
  );

  if (normalizedQueries.length === 0) {
    return [];
  }

  const resultSets = await Promise.allSettled(
    normalizedQueries.flatMap((query) => [
      searchDuckDuckGo(query),
      searchWikipedia(query, "zh"),
      searchWikipedia(query, "en"),
    ])
  );

  const merged: WebEvidence[] = [];
  resultSets.forEach((set) => {
    if (set.status === "fulfilled") {
      merged.push(...set.value);
    }
  });

  const seen = new Set<string>();
  const deduped = merged.filter((item) => {
    const key = `${item.title}|${item.snippet}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return item.snippet.length > 0;
  });

  return deduped.slice(0, 12);
}

function buildResearchQueries(taskTitle: string, taskContext: string, contextProfile: TaskContextProfile) {
  const queries = [
    `${taskTitle} ${taskContext}`.trim(),
    `${contextProfile.domainLabels.join(" ")} ${contextProfile.keywords.join(" ")}`.trim(),
    `${taskTitle} ${contextProfile.expectedOutputs.join(" ")} 产出 标准`.trim(),
  ];

  return queries.filter(Boolean);
}

function formatWebEvidence(evidence: WebEvidence[]) {
  if (evidence.length === 0) {
    return "未检索到可靠摘要，请基于任务上下文做高贴合拆解。";
  }
  return evidence
    .slice(0, 8)
    .map((item, index) => `${index + 1}. [${item.source}] ${item.title}: ${item.snippet}`)
    .join("\n");
}

function uniqueNormalizedKeywords(rawKeywords: string[], limit = 8) {
  const seen = new Set<string>();
  const result: string[] = [];
  rawKeywords.forEach((item) => {
    const keyword = item.trim();
    if (!keyword) return;
    const normalized = keyword.toLowerCase();
    if (seen.has(normalized)) return;
    seen.add(normalized);
    result.push(keyword);
  });
  return result.slice(0, limit);
}

function extractHeuristicKeywords(text: string) {
  const english = Array.from(text.matchAll(/[A-Za-z][A-Za-z0-9\-_/]{2,}/g)).map((m) => m[0]);
  const chinese = Array.from(text.matchAll(/[\u4e00-\u9fa5]{2,8}/g)).map((m) => m[0]);
  return uniqueNormalizedKeywords([...english, ...chinese]);
}

function normalizeStringList(raw: unknown, limit = 8) {
  if (!Array.isArray(raw)) return [];
  return uniqueNormalizedKeywords(raw.filter((item) => typeof item === "string")).slice(0, limit);
}

function buildFallbackContextProfile(taskTitle: string, taskContext: string): TaskContextProfile {
  const baseText = `${taskTitle}\n${taskContext}`.trim();
  const heuristic = uniqueNormalizedKeywords(extractHeuristicKeywords(baseText));
  return {
    intent: taskTitle,
    keywords: heuristic.slice(0, 8),
    domainLabels: heuristic.slice(0, 2),
    expectedOutputs: heuristic.slice(2, 5),
  };
}

async function extractTaskContextProfile(taskTitle: string, taskContext: string): Promise<TaskContextProfile> {
  const fallbackProfile = buildFallbackContextProfile(taskTitle, taskContext);
  try {
    const content = await callDeepSeek(
      [
        {
          role: "system",
          content:
            "你是任务拆解前的任务画像分析器。必须返回 JSON：{\"intent\":\"一句话任务目标\",\"keywords\":[\"关键词\"],\"domainLabels\":[\"候选领域\"],\"expectedOutputs\":[\"关键产出\"]}。keywords 只保留执行相关实体/动作/工具，domainLabels 1-3个，expectedOutputs 1-4个。",
        },
        {
          role: "user",
          content: `请从以下信息提取任务目标和关键词：\n任务标题：${taskTitle}\n任务大概内容：${taskContext}`,
        },
      ],
      0.2,
      true
    );
    const parsed = parseJsonSafely(content);
    const intent = typeof parsed?.intent === "string" && parsed.intent.trim() ? parsed.intent.trim() : taskTitle;
    const keywords = normalizeStringList(parsed?.keywords, 8);
    const domainLabels = normalizeStringList(parsed?.domainLabels, 3);
    const expectedOutputs = normalizeStringList(parsed?.expectedOutputs, 4);

    return {
      intent,
      keywords: keywords.length > 0 ? keywords : fallbackProfile.keywords,
      domainLabels: domainLabels.length > 0 ? domainLabels : fallbackProfile.domainLabels,
      expectedOutputs: expectedOutputs.length > 0 ? expectedOutputs : fallbackProfile.expectedOutputs,
    };
  } catch {
    return fallbackProfile;
  }
}

function normalizeSubtasks(parsed: any) {
  return Array.isArray(parsed?.subtasks)
    ? parsed.subtasks
        .filter((item: unknown) => typeof item === "string")
        .map((item: string) => item.trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];
}

function buildFallbackDomainKnowledgeCard(contextProfile: TaskContextProfile): DomainKnowledgeCard {
  return {
    domainName: contextProfile.domainLabels[0] || contextProfile.intent || "通用任务执行",
    coreConcepts: contextProfile.keywords.slice(0, 4),
    commonWorkflow: ["明确目标", "准备执行材料", "按步骤推进并记录", "复盘与校验结果"],
    keyOutputs: contextProfile.expectedOutputs,
    commonRisks: ["范围失焦", "步骤顺序混乱", "遗漏验收标准"],
    qualityCriteria: ["步骤可执行", "产出可验证", "顺序清晰且贴合任务内容"],
    domainTerms: uniqueNormalizedKeywords([...contextProfile.domainLabels, ...contextProfile.keywords]),
  };
}

function normalizeDomainKnowledgeCard(raw: any, contextProfile: TaskContextProfile): DomainKnowledgeCard {
  const fallback = buildFallbackDomainKnowledgeCard(contextProfile);
  const domainName =
    typeof raw?.domainName === "string" && raw.domainName.trim() ? raw.domainName.trim() : fallback.domainName;
  const coreConcepts = normalizeStringList(raw?.coreConcepts, 6);
  const commonWorkflow = normalizeStringList(raw?.commonWorkflow, 6);
  const keyOutputs = normalizeStringList(raw?.keyOutputs, 6);
  const commonRisks = normalizeStringList(raw?.commonRisks, 5);
  const qualityCriteria = normalizeStringList(raw?.qualityCriteria, 5);
  const domainTerms = uniqueNormalizedKeywords([
    ...normalizeStringList(raw?.domainTerms, 10),
    ...contextProfile.domainLabels,
    ...contextProfile.keywords,
    ...keyOutputs,
  ], 12);

  return {
    domainName,
    coreConcepts: coreConcepts.length > 0 ? coreConcepts : fallback.coreConcepts,
    commonWorkflow: commonWorkflow.length > 0 ? commonWorkflow : fallback.commonWorkflow,
    keyOutputs: keyOutputs.length > 0 ? keyOutputs : fallback.keyOutputs,
    commonRisks: commonRisks.length > 0 ? commonRisks : fallback.commonRisks,
    qualityCriteria: qualityCriteria.length > 0 ? qualityCriteria : fallback.qualityCriteria,
    domainTerms: domainTerms.length > 0 ? domainTerms : fallback.domainTerms,
  };
}

async function buildDomainKnowledgeCard(
  taskTitle: string,
  taskContext: string,
  contextProfile: TaskContextProfile,
  webEvidence: WebEvidence[]
): Promise<DomainKnowledgeCard> {
  const fallback = buildFallbackDomainKnowledgeCard(contextProfile);
  const webEvidenceText = formatWebEvidence(webEvidence);
  try {
    const content = await callDeepSeek(
      [
        {
          role: "system",
          content:
            "你是领域任务方法论专家。必须返回 JSON：{\"domainName\":\"领域名\",\"coreConcepts\":[...],\"commonWorkflow\":[...],\"keyOutputs\":[...],\"commonRisks\":[...],\"qualityCriteria\":[...],\"domainTerms\":[...]}。各数组元素要简短具体，不要空话。",
        },
        {
          role: "user",
          content: `
请根据用户任务画像和联网摘要，生成可用于任务拆解的领域知识卡。
任务标题：${taskTitle}
任务大概内容：${taskContext || "（用户未补充）"}
任务目标：${contextProfile.intent}
候选领域：${contextProfile.domainLabels.join("、") || "（无）"}
关键约束词：${contextProfile.keywords.join("、") || "（无）"}
关键产出：${contextProfile.expectedOutputs.join("、") || "（无）"}

联网摘要：
${webEvidenceText}

要求：
1) commonWorkflow 必须是可执行顺序（4-6条）。
2) keyOutputs 与 qualityCriteria 要能用于后续验收。
3) 如果联网信息不足，优先保证与用户任务内容贴合。`,
        },
      ],
      0.25,
      true
    );

    return normalizeDomainKnowledgeCard(parseJsonSafely(content), contextProfile);
  } catch {
    return fallback;
  }
}

function termCoverageScore(subtasks: string[], terms: string[]) {
  if (subtasks.length === 0) return 0;
  if (terms.length === 0) return 1;
  const normalizedTerms = terms.map((term) => term.toLowerCase()).filter(Boolean);
  if (normalizedTerms.length === 0) return 1;
  const matched = subtasks.filter((step) => {
    const text = step.toLowerCase();
    return normalizedTerms.some((term) => text.includes(term));
  }).length;
  return matched / subtasks.length;
}

function evaluateDecomposeQuality(
  subtasks: string[],
  contextProfile: TaskContextProfile,
  domainCard: DomainKnowledgeCard
) {
  const keywordCoverage = termCoverageScore(subtasks, contextProfile.keywords);
  const domainCoverage = termCoverageScore(subtasks, domainCard.domainTerms);
  const outputCoverage = termCoverageScore(
    subtasks,
    uniqueNormalizedKeywords([...contextProfile.expectedOutputs, ...domainCard.keyOutputs])
  );

  const score = keywordCoverage * 0.5 + domainCoverage * 0.25 + outputCoverage * 0.25;
  return {
    score,
    keywordCoverage,
    domainCoverage,
    outputCoverage,
  };
}

function buildContextHash(taskTitle: string, taskContext: string) {
  return createHash("sha256")
    .update(`${taskTitle.trim()}\n${taskContext.trim()}`)
    .digest("hex");
}

async function startServer() {
  const app = express();
  const PORT = 3000;
  
  // Database Setup
  const db = new Database("aura.db");
  
  // Initialize Tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL,
      dueDate TEXT,
      category TEXT,
      subtasks TEXT,
      createdAt TEXT NOT NULL
    );
    
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      taskId TEXT NOT NULL,
      startTime TEXT NOT NULL,
      focusTime INTEGER NOT NULL,
      restTime INTEGER NOT NULL,
      lastUpdate TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed'
    );

    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      icon TEXT,
      color TEXT,
      streak INTEGER DEFAULT 0,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      habitId TEXT NOT NULL,
      date TEXT NOT NULL,
      UNIQUE(habitId, date)
    );

    CREATE TABLE IF NOT EXISTS focus_subtasks (
      id TEXT PRIMARY KEY,
      taskId TEXT NOT NULL,
      title TEXT NOT NULL,
      sortOrder INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      completedAt TEXT,
      createdAt TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual'
    );

    CREATE TABLE IF NOT EXISTS focus_decompose_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      taskId TEXT NOT NULL,
      contextHash TEXT NOT NULL,
      taskTitle TEXT NOT NULL,
      taskContext TEXT,
      contextProfile TEXT NOT NULL,
      domainCard TEXT NOT NULL,
      webEvidence TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      UNIQUE(taskId, contextHash)
    );

    CREATE INDEX IF NOT EXISTS idx_focus_decompose_cache_updatedAt
      ON focus_decompose_cache(updatedAt DESC);
  `);

  // Lightweight migration for existing DBs created before `status` was introduced.
  const sessionColumns = db.prepare("PRAGMA table_info(sessions)").all() as Array<{ name: string }>;
  const hasSessionStatus = sessionColumns.some((col) => col.name === "status");
  if (!hasSessionStatus) {
    db.exec("ALTER TABLE sessions ADD COLUMN status TEXT NOT NULL DEFAULT 'completed'");
  }

  app.use(express.json());

  // API Routes
  
  // Tasks
  app.get("/api/tasks", (req, res) => {
    const tasks = db.prepare("SELECT * FROM tasks ORDER BY createdAt DESC").all();
    // Parse subtasks JSON
    const parsedTasks = tasks.map((t: any) => ({
      ...t,
      completed: !!t.completed,
      subtasks: t.subtasks ? JSON.parse(t.subtasks) : []
    }));
    res.json(parsedTasks);
  });

  app.post("/api/tasks", (req, res) => {
    const task = req.body;
    // Fallback to server time if client didn't provide one
    const createdAt = task.createdAt || new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO tasks (id, title, completed, priority, dueDate, category, subtasks, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      task.id,
      task.title,
      task.completed ? 1 : 0,
      task.priority,
      task.dueDate || null,
      task.category || null,
      JSON.stringify(task.subtasks || []),
      createdAt
    );
    res.status(201).json({ ...task, createdAt });
  });

  app.put("/api/tasks/:id", (req, res) => {
    const { id } = req.params;
    const task = req.body;
    const stmt = db.prepare(`
      UPDATE tasks SET 
        title = ?, 
        completed = ?, 
        priority = ?, 
        dueDate = ?, 
        category = ?, 
        subtasks = ?
      WHERE id = ?
    `);
    stmt.run(
      task.title,
      task.completed ? 1 : 0,
      task.priority,
      task.dueDate || null,
      task.category || null,
      JSON.stringify(task.subtasks || []),
      id
    );
    res.json(task);
  });

  app.delete("/api/tasks/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
    db.prepare("DELETE FROM focus_subtasks WHERE taskId = ?").run(id);
    res.status(204).send();
  });

  // Focus subtasks (AI专注学习拆分专用，不影响通用任务页面)
  app.get("/api/tasks/:id/focus-subtasks", (req, res) => {
    const { id } = req.params;
    const rows = db
      .prepare("SELECT * FROM focus_subtasks WHERE taskId = ? ORDER BY sortOrder ASC, createdAt ASC")
      .all(id) as Array<any>;

    res.json(
      rows.map((row) => ({
        ...row,
        completed: !!row.completed,
        source: row.source === "ai" ? "ai" : "manual",
      }))
    );
  });

  app.put("/api/tasks/:id/focus-subtasks", (req, res) => {
    const { id } = req.params;
    const incoming = Array.isArray(req.body?.subtasks) ? req.body.subtasks : null;

    if (!incoming) {
      return res.status(400).json({ error: "subtasks array is required" });
    }

    const now = new Date().toISOString();
    const normalized = incoming.map((item: any, index: number) => {
      const title = typeof item?.title === "string" ? item.title.trim() : "";
      if (!title) return null;

      const completed = !!item?.completed;
      return {
        id: typeof item?.id === "string" && item.id.trim()
          ? item.id.trim()
          : `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
        taskId: id,
        title,
        sortOrder: index,
        completed,
        completedAt: completed
          ? (typeof item?.completedAt === "string" && item.completedAt ? item.completedAt : now)
          : null,
        createdAt: typeof item?.createdAt === "string" && item.createdAt ? item.createdAt : now,
        source: item?.source === "ai" ? "ai" : "manual",
      };
    });

    if (normalized.some((item) => item === null)) {
      return res.status(400).json({ error: "each subtask requires a non-empty title" });
    }

    const rows = normalized as Array<{
      id: string;
      taskId: string;
      title: string;
      sortOrder: number;
      completed: boolean;
      completedAt: string | null;
      createdAt: string;
      source: "manual" | "ai";
    }>;

    const replaceSubtasks = db.transaction((payload: typeof rows) => {
      db.prepare("DELETE FROM focus_subtasks WHERE taskId = ?").run(id);
      const insertStmt = db.prepare(`
        INSERT INTO focus_subtasks (id, taskId, title, sortOrder, completed, completedAt, createdAt, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      payload.forEach((item) => {
        insertStmt.run(
          item.id,
          item.taskId,
          item.title,
          item.sortOrder,
          item.completed ? 1 : 0,
          item.completedAt,
          item.createdAt,
          item.source
        );
      });
    });

    replaceSubtasks(rows);

    const saved = db
      .prepare("SELECT * FROM focus_subtasks WHERE taskId = ? ORDER BY sortOrder ASC, createdAt ASC")
      .all(id) as Array<any>;

    res.json(
      saved.map((row) => ({
        ...row,
        completed: !!row.completed,
        source: row.source === "ai" ? "ai" : "manual",
      }))
    );
  });

  app.post("/api/tasks/:id/focus-subtasks/:subtaskId/toggle", (req, res) => {
    const { id, subtaskId } = req.params;
    const existing = db
      .prepare("SELECT * FROM focus_subtasks WHERE id = ? AND taskId = ?")
      .get(subtaskId, id) as any;

    if (!existing) {
      return res.status(404).json({ error: "focus subtask not found" });
    }

    const nextCompleted = existing.completed ? 0 : 1;
    const completedAt = nextCompleted ? new Date().toISOString() : null;

    db.prepare("UPDATE focus_subtasks SET completed = ?, completedAt = ? WHERE id = ? AND taskId = ?").run(
      nextCompleted,
      completedAt,
      subtaskId,
      id
    );

    const remaining = db
      .prepare("SELECT COUNT(*) as count FROM focus_subtasks WHERE taskId = ? AND completed = 0")
      .get(id) as { count: number };
    const total = db
      .prepare("SELECT COUNT(*) as count FROM focus_subtasks WHERE taskId = ?")
      .get(id) as { count: number };

    let taskCompleted = false;
    if (total.count > 0 && remaining.count === 0) {
      db.prepare("UPDATE tasks SET completed = 1 WHERE id = ?").run(id);
      taskCompleted = true;
    }

    const updated = db
      .prepare("SELECT * FROM focus_subtasks WHERE id = ? AND taskId = ?")
      .get(subtaskId, id) as any;

    return res.json({
      subtask: {
        ...updated,
        completed: !!updated.completed,
        source: updated.source === "ai" ? "ai" : "manual",
      },
      taskCompleted,
    });
  });

  // Sessions
  app.get("/api/sessions", (req, res) => {
    const sessions = db.prepare("SELECT * FROM sessions ORDER BY lastUpdate DESC").all();
    res.json(sessions);
  });

  app.post("/api/sessions", (req, res) => {
    const session = req.body;
    const startTime = session.startTime || new Date().toISOString();
    const lastUpdate = session.lastUpdate || new Date().toISOString();
    const status = session.status === "interrupted" ? "interrupted" : "completed";
    const stmt = db.prepare(`
      INSERT INTO sessions (id, taskId, startTime, focusTime, restTime, lastUpdate, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      session.id,
      session.taskId,
      startTime,
      session.focusTime,
      session.restTime,
      lastUpdate,
      status
    );
    res.status(201).json({ ...session, startTime, lastUpdate, status });
  });

  // Habits
  app.get("/api/habits", (req, res) => {
    const habits = db.prepare("SELECT * FROM habits ORDER BY createdAt ASC").all();
    const logs = db.prepare("SELECT * FROM habit_logs").all();
    
    const habitsWithLogs = habits.map((h: any) => ({
      ...h,
      logs: logs.filter((l: any) => l.habitId === h.id).map((l: any) => l.date)
    }));
    
    res.json(habitsWithLogs);
  });

  app.post("/api/habits", (req, res) => {
    const habit = req.body;
    const createdAt = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO habits (id, title, icon, color, streak, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      habit.id,
      habit.title,
      habit.icon || 'Star',
      habit.color || 'blue',
      0,
      createdAt
    );
    res.status(201).json({ ...habit, streak: 0, createdAt, logs: [] });
  });

  app.delete("/api/habits/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM habits WHERE id = ?").run(id);
    db.prepare("DELETE FROM habit_logs WHERE habitId = ?").run(id);
    res.status(204).send();
  });

  app.post("/api/habits/:id/toggle", (req, res) => {
    const { id } = req.params;
    const { date } = req.body; // YYYY-MM-DD
    
    const existing = db.prepare("SELECT * FROM habit_logs WHERE habitId = ? AND date = ?").get(id, date) as any;
    
    if (existing) {
      db.prepare("DELETE FROM habit_logs WHERE id = ?").run(existing.id);
      res.json({ completed: false });
    } else {
      db.prepare("INSERT INTO habit_logs (habitId, date) VALUES (?, ?)").run(id, date);
      res.json({ completed: true });
    }
  });

  // AI
  app.post("/api/ai/decompose", async (req, res) => {
    const { taskTitle, taskContext, taskId, forceRefresh } = req.body || {};
    if (!taskTitle || typeof taskTitle !== "string") {
      return res.status(400).json({ error: "taskTitle is required" });
    }

    const normalizedContext = typeof taskContext === "string" ? taskContext.trim() : "";
    const normalizedTaskId = typeof taskId === "string" ? taskId.trim() : "";
    const shouldForceRefresh = forceRefresh === true;
    const contextHash = buildContextHash(taskTitle, normalizedContext);

    try {
      let contextProfile: TaskContextProfile | null = null;
      let domainCard: DomainKnowledgeCard | null = null;
      let webEvidence: WebEvidence[] = [];

      if (normalizedTaskId && !shouldForceRefresh) {
        const ttlCutoff = new Date(Date.now() - DECOMPOSE_CACHE_TTL_MS).toISOString();
        const cached = db
          .prepare(
            "SELECT * FROM focus_decompose_cache WHERE taskId = ? AND contextHash = ? AND updatedAt >= ? ORDER BY updatedAt DESC LIMIT 1"
          )
          .get(normalizedTaskId, contextHash, ttlCutoff) as any;

        if (cached) {
          try {
            contextProfile = JSON.parse(cached.contextProfile) as TaskContextProfile;
            domainCard = JSON.parse(cached.domainCard) as DomainKnowledgeCard;
            webEvidence = JSON.parse(cached.webEvidence) as WebEvidence[];
          } catch {
            contextProfile = null;
            domainCard = null;
            webEvidence = [];
          }
        }
      }

      if (!contextProfile || !domainCard) {
        contextProfile = await extractTaskContextProfile(taskTitle, normalizedContext);
        const queries = buildResearchQueries(taskTitle, normalizedContext, contextProfile);
        webEvidence = await gatherWebResearchForQueries(queries);
        domainCard = await buildDomainKnowledgeCard(taskTitle, normalizedContext, contextProfile, webEvidence);

        if (normalizedTaskId) {
          const updatedAt = new Date().toISOString();
          db.prepare(
            `INSERT INTO focus_decompose_cache
            (taskId, contextHash, taskTitle, taskContext, contextProfile, domainCard, webEvidence, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(taskId, contextHash) DO UPDATE SET
              taskTitle = excluded.taskTitle,
              taskContext = excluded.taskContext,
              contextProfile = excluded.contextProfile,
              domainCard = excluded.domainCard,
              webEvidence = excluded.webEvidence,
              updatedAt = excluded.updatedAt`
          ).run(
            normalizedTaskId,
            contextHash,
            taskTitle,
            normalizedContext,
            JSON.stringify(contextProfile),
            JSON.stringify(domainCard),
            JSON.stringify(webEvidence),
            updatedAt
          );
        }
      }

      const webEvidenceText = formatWebEvidence(webEvidence);
      const hasResearchEnhancement = webEvidence.length > 0;
      if (!hasResearchEnhancement) {
        console.info("[ai/decompose] no web enhancement, fallback to context-grounded decomposition");
      }

      const primaryContent = await callDeepSeek(
        [
          {
            role: "system",
            content:
              "你是一位高效率任务教练。你必须严格返回 JSON 对象，格式为 {\"subtasks\": [\"子任务1\", \"子任务2\"]}。输出 3-5 条，每条是可直接执行动作，必须贴合用户任务上下文与领域知识卡。禁止空泛通用步骤。",
          },
          {
            role: "user",
            content: `
请根据以下信息拆解任务（3-5步）：
任务标题：${taskTitle}
任务大概内容：${normalizedContext || "（用户未补充）"}
提炼后的任务目标：${contextProfile.intent}
候选领域：${contextProfile.domainLabels.join("、") || "（无）"}
关键约束词：${contextProfile.keywords.join("、") || "（无）"}
关键产出：${contextProfile.expectedOutputs.join("、") || "（无）"}

领域知识卡：
- 领域名称：${domainCard.domainName}
- 核心概念：${domainCard.coreConcepts.join("、") || "（无）"}
- 常见流程：${domainCard.commonWorkflow.join(" -> ") || "（无）"}
- 关键产出：${domainCard.keyOutputs.join("、") || "（无）"}
- 常见风险：${domainCard.commonRisks.join("、") || "（无）"}
- 质量标准：${domainCard.qualityCriteria.join("、") || "（无）"}

联网检索摘要（供参考，可能不完整）：
${webEvidenceText}

要求：
1) 必须优先根据“任务大概内容 + 关键约束词”做高贴合拆解；如果联网摘要冲突，以用户内容为准。
2) 每个步骤尽量体现关键约束词与领域术语中的具体对象/动作/产出。
3) 可结合联网摘要补全关键细节，但不要机械照抄摘要。
4) 步骤要按执行顺序排列，描述简洁具体。
5) 若本次没有联网摘要，仍必须基于领域知识卡和任务内容给出可执行步骤。`,
          },
        ],
        0.3,
        true
      );

      let subtasks = normalizeSubtasks(parseJsonSafely(primaryContent));
      let quality = evaluateDecomposeQuality(subtasks, contextProfile, domainCard);

      if (normalizedContext && (quality.score < DECOMPOSE_QUALITY_THRESHOLD || subtasks.length < 3)) {
        const retryContent = await callDeepSeek(
          [
            {
              role: "system",
              content:
                "你是一位任务拆解质检官。必须严格返回 JSON 对象，格式为 {\"subtasks\": [\"子任务1\", \"子任务2\"]}。结果必须强绑定用户任务内容和领域知识卡。",
            },
            {
              role: "user",
              content: `
之前的拆解与用户上下文贴合不足，请重拆并增强贴合度。
任务标题：${taskTitle}
任务大概内容：${normalizedContext}
关键约束词：${contextProfile.keywords.join("、")}
候选领域：${contextProfile.domainLabels.join("、")}
领域术语：${domainCard.domainTerms.join("、")}
关键产出：${uniqueNormalizedKeywords([...contextProfile.expectedOutputs, ...domainCard.keyOutputs]).join("、")}
当前质量评分：${quality.score.toFixed(2)}（关键词命中 ${quality.keywordCoverage.toFixed(2)} / 领域术语命中 ${quality.domainCoverage.toFixed(2)} / 产出命中 ${quality.outputCoverage.toFixed(2)}）
上一次候选结果：${subtasks.join("；")}

重拆要求：
1) 至少 3 步，每步都要具体、可执行，且尽可能落到关键约束词/领域术语/关键产出。
2) 若步骤与任务大概内容无直接关系则禁止输出。
3) 按顺序输出，避免“了解背景/收集资料”等空泛表述。
4) 必须可用于打卡执行。`,
            },
          ],
          0.25,
          true
        );
        subtasks = normalizeSubtasks(parseJsonSafely(retryContent));
        quality = evaluateDecomposeQuality(subtasks, contextProfile, domainCard);
      }

      if (quality.score < DECOMPOSE_QUALITY_THRESHOLD) {
        console.info(`[ai/decompose] quality below threshold after retry: ${quality.score.toFixed(2)}`);
      }

      return res.json({ subtasks, keywords: contextProfile.keywords });
    } catch (error) {
      console.error("DeepSeek decompose failed:", error);
      return res.status(500).json({ error: "Failed to decompose task" });
    }
  });

  app.post("/api/ai/chat", async (req, res) => {
    const { messages, currentTasks, sessions, habits } = req.body || {};

    const normalizedMessages: DeepSeekMessage[] = Array.isArray(messages)
      ? messages
          .filter((m: any) => m && typeof m.content === "string")
          .map((m: any) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.content,
          }))
      : [];

    const systemInstruction = `你是 "Aura"，一个高端、极简主义的 AI 任务助手。
  
核心能力：
- 数据分析：你可以读取任务、专注会话和打卡数据。
- 自律评估：通过 "日常打卡" (Habit Logs) 分析使用者的自律水平和稳定性。
  
数据上下文：
- 任务列表： ${JSON.stringify(Array.isArray(currentTasks) ? currentTasks : [])}
- 专注会话 (Focus Sessions)： ${JSON.stringify(Array.isArray(sessions) ? sessions : [])} (注：focusTime 和 restTime 的单位均为秒)
- 日常打卡 (Habits)： ${JSON.stringify(Array.isArray(habits) ? habits : [])}
  
分析任务：
- 自律状态：分析打卡频率。如果发现断档，温和地给予鼓励和建议。
- 效率评估：量化分析专注时间。
- 中断分析：识别被中断的任务和中断频率，给出降低干扰与恢复节奏的建议。
- 负载评估：如果高优先级任务积压，建议拆解。
  
风格准则：
- 静奢风 (Quiet Luxury)：言简意赅，优雅精准。
- 深度洞察：不止是列举数据，要给出行为改进的逻辑。
  
回复排版要求：
- 使用 Markdown 组织信息。
- 使用中文回复。`;

    try {
      const content = await callDeepSeek(
        [{ role: "system", content: systemInstruction }, ...normalizedMessages],
        0.7
      );

      return res.json({ content: content || "我在这里帮你保持专心。" });
    } catch (error) {
      console.error("DeepSeek chat failed:", error);
      return res.status(500).json({ error: "Failed to chat with AI" });
    }
  });

  // Vite middleware setup
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer();
