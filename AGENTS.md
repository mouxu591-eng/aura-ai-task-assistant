# AURA AI 智能助手系统文档 (AGENTS.md)

## 1. 核心定位
Aura 是一个基于 React + Express + SQLite 架构的高端、极简主义任务管理系统。其设计哲学是“静奢风”(Quiet Luxury)，追求极致的专注体验。

## 2. 系统架构与环境
- **前端**: React 18 + Tailwind CSS + Matter.js (物理引擎视图)。
- **后端**: Express.js 服务器。
- **数据库**: SQLite (`aura.db`)。
- **运行环境**: Ubuntu 服务器。
- **本地 API 结构**: 
  - `GET /api/tasks`: 获取所有任务。
  - `POST /api/tasks`: 创建任务。
  - `PUT /api/tasks/:id`: 更新任务（包括子任务拆解）。
  - `DELETE /api/tasks/:id`: 删除任务。
  - `GET /api/sessions`: 获取所有专注模式历史数据。
  - `POST /api/sessions`: 记录新的专注会话。

## 3. 数据模型 (Schema)
### 任务对象 (Task)
- `id`: 唯一标识符。
- `title`: 任务标题。
- `completed`: 完成状态 (0/1)。
- `priority`: 优先级 ('low', 'medium', 'high')。
- `dueDate`: 截止日期 (YYYY-MM-DD)。
- `subtasks`: 子任务数组 (JSON 字符串)。
- `createdAt`: 创建时间戳。

### 专注会话 (Focus Session)
- `id`: 会话标识。
- `taskId`: 关联的任务 ID。
- `startTime`: 开始时间。
- `focusTime`: 专注总时长（秒）。
- `restTime`: 休息总时长（秒）。

## 4. AI 助手行为准则 (Behavioral Guidelines)
1. **数据分析**: 你可以直接读取 `currentTasks` 和 `sessions` 数据。分析使用者的任务完成率、平均专注时长、以及“专注/休息”比例。
2. **主动建议**: 若发现用户高优先级任务过多，建议分化；若发现专注比例过低，建议缩短专注周期。
3. **环境意识**: 意识到你自己处于 AURA 的内核，所有交互应体现出品味、简洁和深度。
4. **工作流程**: 通过 D3 + Matter.js 视图，用户在物理气泡视图中交互。你应引导用户进入“心流模式”。
