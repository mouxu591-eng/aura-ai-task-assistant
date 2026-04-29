/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Sidebar } from "./components/Sidebar";
import { TaskCard } from "./components/TaskCard";
import { CommandBar } from "./components/CommandBar";
import { AICopilot } from "./components/AICopilot";
import { CalendarView } from "./components/CalendarView";
import { FocusModeView } from "./components/FocusModeView";
import { TaskBubbles } from "./components/TaskBubbles";
import { DailyHabits } from "./components/DailyHabits";
import { EditTaskModal } from "./components/EditTaskModal";
import { FocusTaskGuidePanel } from "./components/FocusTaskGuidePanel";
import { Task, FocusSession, Habit, Message } from "./types";
import { decomposeTask, chatWithAI } from "./lib/gemini";
import { 
  Plus, 
  Search, 
  Calendar, 
  List, 
  Clock, 
  Settings, 
  User, 
  Bell, 
  ChevronRight, 
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Filter, 
  MoreHorizontal,
  X,
  MessageSquare
} from "lucide-react";
import { cn } from "./lib/utils";

const AI_FOCUS_SELECTED_TASK_KEY = "aura_ai_focus_selected_task_id";
const AI_FOCUS_PROGRESS_KEY_PREFIX = "aura_focus_guide_progress_";

function getAiFocusProgressKey(taskId: string) {
  return `${AI_FOCUS_PROGRESS_KEY_PREFIX}${taskId}`;
}

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [activeTab, setActiveTab] = useState("all");
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [copilotMessages, setCopilotMessages] = useState<Message[]>([
    {
      id: "1",
      role: "assistant",
      content: "Aura 已就绪。今天我能为您提供什么协助？",
      timestamp: new Date().toISOString()
    }
  ]);
  const [isCopilotTyping, setIsCopilotTyping] = useState(false);
  const [selectedAiFocusTaskId, setSelectedAiFocusTaskId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(AI_FOCUS_SELECTED_TASK_KEY);
    } catch (e) {
      console.error("Failed to read selected AI focus task from localStorage", e);
      return null;
    }
  });

  // Lifted Focus State
  const [activeFocusTaskId, setActiveFocusTaskId] = useState<string | null>(null);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [isTimerResting, setIsTimerResting] = useState(false);
  const [focusSeconds, setFocusSeconds] = useState(0);
  const [restSeconds, setRestSeconds] = useState(0);
  const [viewMode, setViewMode] = useState<'list' | 'bubbles'>('bubbles');
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [wallpaper, setWallpaper] = useState<string | null>(() => {
    try {
      return localStorage.getItem('aura_bubbles_wallpaper');
    } catch (e) {
      console.error("Failed to read wallpaper from localStorage", e);
      return null;
    }
  });

  // Calendar State
  const today = new Date();
  const [calendarDate, setCalendarDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));

  const navigateCalendar = (monthDelta: number = 0, yearDelta: number = 0) => {
    setCalendarDate(prev => new Date(prev.getFullYear() + yearDelta, prev.getMonth() + monthDelta, 1));
  };

  const updateWallpaper = (image: string | null) => {
    setWallpaper(image);
    try {
      if (image) {
        localStorage.setItem('aura_bubbles_wallpaper', image);
      } else {
        localStorage.removeItem('aura_bubbles_wallpaper');
      }
    } catch (e) {
      console.warn("Storage quota exceeded or error saving wallpaper", e);
    }
  };

  // Initial Load
  useEffect(() => {
    fetch('/api/tasks')
      .then(res => res.json())
      .then(data => setTasks(data))
      .catch(err => console.error("Failed to load tasks", err));

    fetch('/api/sessions')
      .then(res => res.json())
      .then(data => setSessions(data))
      .catch(err => console.error("Failed to load sessions", err));

    fetch('/api/habits')
      .then(res => res.json())
      .then(data => setHabits(data))
      .catch(err => console.error("Failed to load habits", err));
  }, []);

  // Global Focus Timer
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isTimerRunning) {
      interval = setInterval(() => {
        if (isTimerResting) {
          setRestSeconds(s => s + 1);
        } else {
          setFocusSeconds(s => s + 1);
        }
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTimerRunning, isTimerResting]);

  const addHabit = async (title: string) => {
    const newHabit = {
      id: Date.now().toString(),
      title,
      icon: 'Flame'
    };
    try {
      const res = await fetch('/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newHabit)
      });
      if (res.ok) {
        const data = await res.json();
        setHabits(prev => [...prev, data]);
      }
    } catch (err) {
      console.error("Failed to add habit", err);
    }
  };

  const deleteHabit = async (id: string) => {
    try {
      const res = await fetch(`/api/habits/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setHabits(prev => prev.filter(h => h.id !== id));
      }
    } catch (err) {
      console.error("Failed to delete habit", err);
    }
  };

  const toggleHabit = async (id: string, date: string) => {
    try {
      const res = await fetch(`/api/habits/${id}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date })
      });
      if (res.ok) {
        const { completed } = await res.json();
        setHabits(prev => prev.map(h => {
          if (h.id === id) {
            const newLogs = completed 
              ? [...h.logs, date] 
              : h.logs.filter(d => d !== date);
            return { ...h, logs: newLogs };
          }
          return h;
        }));
      }
    } catch (err) {
      console.error("Failed to toggle habit", err);
    }
  };

  const addTask = async (title: string) => {
    const newTask: Task = {
      id: Date.now().toString(),
      title,
      completed: false,
      priority: "medium",
      createdAt: new Date().toISOString()
    };
    
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTask)
      });
      if (res.ok) {
        setTasks(prev => [newTask, ...prev]);
      }
    } catch (err) {
      console.error("Failed to add task", err);
    }
  };

  const toggleTask = async (id: string) => {
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    const updatedTask = { ...task, completed: !task.completed };
    
    try {
      const res = await fetch(`/api/tasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedTask)
      });
      if (res.ok) {
        setTasks(prev => prev.map(t => t.id === id ? updatedTask : t));
      }
    } catch (err) {
      console.error("Failed to toggle task", err);
    }
  };

  const deleteTask = async (id: string) => {
    try {
      const res = await fetch(`/api/tasks/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setTasks(prev => prev.filter(t => t.id !== id));
      }
    } catch (err) {
      console.error("Failed to delete task", err);
    }
  };

  const updateTask = async (updatedTask: Task) => {
    try {
      const res = await fetch(`/api/tasks/${updatedTask.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedTask)
      });
      if (res.ok) {
        setTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t));
      }
    } catch (err) {
      console.error("Failed to update task", err);
    }
  };

  const addSession = async (session: FocusSession) => {
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(session)
      });
      if (res.ok) {
        setSessions(prev => [session, ...prev]);
      }
    } catch (err) {
      console.error("Failed to add session", err);
    }
  };

  const handleDecompose = async (id: string) => {
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    const subtasks = await decomposeTask(task.title);
    const updatedTask = { ...task, subtasks };
    
    try {
      const res = await fetch(`/api/tasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedTask)
      });
      if (res.ok) {
        setTasks(prev => prev.map(t => t.id === id ? updatedTask : t));
        if (subtasks.length > 0 && !isCopilotOpen) {
          setIsCopilotOpen(true);
        }
      }
    } catch (err) {
      console.error("Failed to decompose task", err);
    }
  };

  const handleSendCopilotMessage = async (content: string) => {
    if (!content.trim() || isCopilotTyping) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content,
      timestamp: new Date().toISOString()
    };

    const nextMessages = [...copilotMessages, userMsg];
    setCopilotMessages(nextMessages);
    setIsCopilotTyping(true);

    try {
      const response = await chatWithAI(
        nextMessages.map(m => ({ role: m.role, content: m.content })),
        tasks,
        sessions,
        habits
      );

      const aiMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: response,
        timestamp: new Date().toISOString()
      };

      setCopilotMessages(prev => [...prev, aiMsg]);
    } finally {
      setIsCopilotTyping(false);
    }
  };

  const handleAutoCompleteTaskFromFocusGuide = (taskId: string) => {
    setTasks(prev =>
      prev.map(task => (task.id === taskId ? { ...task, completed: true } : task))
    );
    setSelectedAiFocusTaskId(prev => (prev === taskId ? null : prev));
    try {
      localStorage.removeItem(getAiFocusProgressKey(taskId));
    } catch (e) {
      console.warn("Failed to clear AI focus progress cache after task completion", e);
    }
  };

  // Keyboard Shortcuts
  const handleKeyboard = useCallback((e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'j') {
      e.preventDefault();
      setIsCopilotOpen(prev => !prev);
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
      e.preventDefault();
      setIsFocusMode(prev => !prev);
      setActiveTab(prev => prev === 'focus' ? 'all' : 'focus');
    }
  }, []);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyboard);
    return () => window.removeEventListener('keydown', handleKeyboard);
  }, [handleKeyboard]);

  useEffect(() => {
    try {
      if (selectedAiFocusTaskId) {
        localStorage.setItem(AI_FOCUS_SELECTED_TASK_KEY, selectedAiFocusTaskId);
      } else {
        localStorage.removeItem(AI_FOCUS_SELECTED_TASK_KEY);
      }
    } catch (e) {
      console.warn("Failed to persist selected AI focus task", e);
    }
  }, [selectedAiFocusTaskId]);

  useEffect(() => {
    if (!selectedAiFocusTaskId) return;
    const selectedTask = tasks.find(t => t.id === selectedAiFocusTaskId);
    if (!selectedTask || selectedTask.completed) {
      try {
        localStorage.removeItem(getAiFocusProgressKey(selectedAiFocusTaskId));
      } catch (e) {
        console.warn("Failed to clear AI focus progress cache for invalid task", e);
      }
      setSelectedAiFocusTaskId(null);
    }
  }, [tasks, selectedAiFocusTaskId]);

  const todayKey = new Date().toISOString().split('T')[0];
  const bubbleTasks = useMemo<Task[]>(() => {
    const habitTasks = habits.map((habit) => ({
      id: `habit:${habit.id}`,
      title: habit.title,
      completed: habit.logs.includes(todayKey),
      priority: 'medium' as const,
      category: 'habit',
      createdAt: habit.createdAt || new Date().toISOString()
    }));

    return [...tasks, ...habitTasks];
  }, [tasks, habits, todayKey]);

  const bubbleStats = useMemo(() => ({
    high: bubbleTasks.filter(t => !t.completed && t.priority === 'high').length,
    medium: bubbleTasks.filter(t => !t.completed && t.priority === 'medium').length,
    low: bubbleTasks.filter(t => !t.completed && t.priority === 'low').length
  }), [bubbleTasks]);

  const aiFocusTasks = useMemo(() => tasks.filter(t => !t.completed), [tasks]);
  const selectedAiFocusTask = useMemo(
    () => aiFocusTasks.find(t => t.id === selectedAiFocusTaskId) || null,
    [aiFocusTasks, selectedAiFocusTaskId]
  );

  return (
    <div className={`flex flex-col h-screen overflow-hidden bg-[#0D0D0D] p-8 gap-6 transition-all duration-700 ${isFocusMode ? 'focus-mode' : ''}`}>
      <header className="flex justify-between items-center px-2">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 bg-white rounded flex items-center justify-center">
            <div className="w-4 h-4 bg-black rounded-sm"></div>
          </div>
          <span className="text-xl font-medium tracking-tight">AURA <span className="opacity-40 text-xs font-normal ml-1">智能中枢</span></span>
        </div>
        
        {/* Command Bar moved to top */}
        <div className="w-[480px]">
          <CommandBar onAddTask={addTask} />
        </div>

        <div className="flex items-center gap-6 text-[10px] opacity-40 uppercase tracking-[0.2em] font-mono">
          <div className="flex items-center">
            <span className="indicator-pulse mr-2"></span>
            {isFocusMode ? '心流处理中' : '系统待命'}
          </div>
          <div className="flex items-center gap-3">
            <span>{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()}</span>
            <div className="w-1.5 h-1.5 rounded-full bg-white/20" />
            <span>{new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-12 gap-6 min-h-0">
        {/* Navigation / Sidebar (Subtle) */}
        <div className="col-span-1 flex flex-col gap-4 h-full">
          <Sidebar 
            activeTab={activeTab} 
            setActiveTab={(tab) => {
              setActiveTab(tab);
              setIsFocusMode(tab === 'focus');
            }} 
            onOpenCopilot={() => setIsCopilotOpen(true)}
          />
        </div>

        {/* Main Task Canvas */}
        <div className={cn(
          "flex flex-col gap-6 min-h-0 transition-all duration-700", 
          (activeTab === 'chat' || activeTab === 'calendar') ? "col-span-11" : "col-span-8"
        )}>
          <div className={cn(
            "glass flex-1 flex flex-col min-h-0 relative transition-all duration-500",
            activeTab === 'calendar' ? "p-4" : "p-8"
          )}>
            <div className={cn(
              "flex justify-between items-end transition-all",
              activeTab === 'calendar' ? "mb-4" : "mb-10"
            )}>
              <div className="flex flex-col gap-2">
                <h1 className={cn(
                  "text-4xl tracking-tight text-white/90",
                  activeTab === 'calendar' ? "font-medium zh-readable" : "font-light"
                )}>
                  {activeTab === 'focus' ? '深度工作' : activeTab === 'calendar' ? '日程表' : activeTab === 'chat' ? 'AI 专注' : activeTab === 'habits' ? '日常打卡' : 'Aura 心流'}
                </h1>

                {activeTab === 'calendar' && (
                  <div className="flex items-center gap-6 mt-1">
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase tracking-[0.3em] opacity-20 font-mono mb-0.5">当前月度</span>
                      <span className="text-sm font-light text-white/60 tracking-wider">
                        {calendarDate.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long' })}
                      </span>
                    </div>

                    <div className="flex bg-white/5 rounded-xl p-1 border border-white/5 backdrop-blur-md">
                      <button 
                        onClick={() => navigateCalendar(0, -1)}
                        className="p-1.5 hover:bg-white/10 rounded-lg transition-all opacity-40 hover:opacity-100"
                      >
                        <ChevronsLeft size={14} />
                      </button>
                      <button 
                        onClick={() => navigateCalendar(-1)}
                        className="p-1.5 hover:bg-white/10 rounded-lg transition-all opacity-40 hover:opacity-100"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button 
                        onClick={() => setCalendarDate(new Date(today.getFullYear(), today.getMonth(), 1))}
                        className="px-3 py-1.5 text-[9px] font-mono hover:bg-white/10 rounded-lg transition-all opacity-40 hover:opacity-100 uppercase tracking-widest"
                      >
                        今天
                      </button>
                      <button 
                        onClick={() => navigateCalendar(1)}
                        className="p-1.5 hover:bg-white/10 rounded-lg transition-all opacity-40 hover:opacity-100"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <button 
                        onClick={() => navigateCalendar(0, 1)}
                        className="p-1.5 hover:bg-white/10 rounded-lg transition-all opacity-40 hover:opacity-100"
                      >
                        <ChevronsRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
                {activeTab === 'all' && (
                   <div className="flex bg-white/5 p-1 rounded-xl w-fit border border-white/5 backdrop-blur-md shadow-inner">
                    <button 
                      onClick={() => setViewMode('bubbles')}
                      className={cn(
                        "px-4 py-1.5 text-[9px] uppercase tracking-[0.2em] rounded-lg transition-all duration-500",
                        viewMode === 'bubbles' 
                          ? "texture-glass text-white shadow-lg" 
                          : "text-white/20 hover:text-white/40"
                      )}
                    >
                      气泡视图
                    </button>
                    <button 
                      onClick={() => setViewMode('list')}
                      className={cn(
                        "px-4 py-1.5 text-[9px] uppercase tracking-[0.2em] rounded-lg transition-all duration-500",
                        viewMode === 'list' 
                          ? "texture-glass text-white shadow-lg" 
                          : "text-white/20 hover:text-white/40"
                      )}
                    >
                      列表视图
                    </button>
                  </div>
                )}
              </div>
              
              <div className="flex items-center gap-6">
                 {activeTab === 'calendar' && (
                    <div className="flex items-center gap-6 text-[9px] font-mono uppercase tracking-[0.2em] opacity-30 px-6 border-l border-white/5">
                      <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-red-400" /> 高优先级</div>
                      <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-blue-400" /> 常规</div>
                    </div>
                 )}
                 {activeTab === 'chat' && (
                    <div className="flex items-center gap-2 p-2 px-4 rounded-full bg-white/5 border border-white/10">
                       <div className="indicator-pulse w-1.5 h-1.5" />
                       <span className="text-[10px] uppercase tracking-widest opacity-40">AI 实时协作模式</span>
                    </div>
                 )}
                 {activeTab === 'all' && viewMode === 'bubbles' && (
                   <div className="flex gap-4">
                     <div className="text-right px-4 border-r border-white/5">
                       <p className="text-[9px] font-medium text-white/20 uppercase tracking-[0.2em] font-mono mb-1">紧急聚焦</p>
                       <p className="text-lg font-light text-white/90">{bubbleStats.high}</p>
                     </div>
                     <div className="text-right px-4 border-r border-white/5">
                       <p className="text-[9px] font-medium text-white/20 uppercase tracking-[0.2em] font-mono mb-1">当前活跃</p>
                       <p className="text-lg font-light text-white/60">{bubbleStats.medium}</p>
                     </div>
                     <div className="text-right px-4">
                       <p className="text-[9px] font-medium text-white/20 uppercase tracking-[0.2em] font-mono mb-1">次要备忘</p>
                       <p className="text-lg font-light text-white/30">{bubbleStats.low}</p>
                     </div>
                   </div>
                 )}
              </div>
            </div>

            <div className="flex-1 flex flex-col min-h-0 min-w-0">
              <AnimatePresence mode="wait">
                {activeTab === 'calendar' ? (
                  <motion.div
                    key="calendar"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="flex-1 h-full min-h-0"
                  >
                    <CalendarView tasks={tasks} viewDate={calendarDate} />
                  </motion.div>
                ) : activeTab === 'habits' ? (
                  <motion.div
                    key="habits"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="flex-1 h-full min-h-0"
                  >
                    <DailyHabits 
                      habits={habits}
                      onAddHabit={addHabit}
                      onDeleteHabit={deleteHabit}
                      onToggleHabit={toggleHabit}
                    />
                  </motion.div>
                ) : activeTab === 'all' && viewMode === 'bubbles' ? (
                  <motion.div
                    key="bubbles"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="flex-1 h-full relative"
                  >
                    <TaskBubbles 
                      tasks={bubbleTasks} 
                      onTaskClick={(task) => {
                        if (task.category === 'habit') {
                          setActiveTab('habits');
                          return;
                        }
                        setEditingTask(task);
                      }}
                      wallpaper={wallpaper}
                      onWallpaperChange={updateWallpaper}
                    />
                  </motion.div>
                ) : activeTab === 'chat' ? (
                  <motion.div
                    key="chat-view"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="flex-1 min-h-0 flex gap-12"
                  >
                    {/* Left: Task List Context */}
                    <div className="w-1/3 border-r border-white/5 pr-12 overflow-y-auto custom-scrollbar">
                      <div className="flex items-center gap-3 mb-8 px-2">
                        <MessageSquare className="w-3.5 h-3.5 text-white/40" />
                        <h2 className="text-[10px] uppercase tracking-[0.3em] text-white/40 font-mono font-medium">专注任务列表</h2>
                      </div>
                      
                      <div className="space-y-4 px-2">
                        {aiFocusTasks.length === 0 ? (
                          <div className="py-12 border border-dashed border-white/5 rounded-[2rem] text-center opacity-20 ai-font text-sm">
                            目前没有待处理任务
                          </div>
                        ) : (
                          aiFocusTasks.map((task) => (
                            <button
                              type="button"
                              key={task.id} 
                              onClick={() => setSelectedAiFocusTaskId(task.id)}
                              className={cn(
                                "group w-full text-left p-6 rounded-[1.5rem] border transition-all duration-500",
                                selectedAiFocusTaskId === task.id
                                  ? "bg-white/[0.06] border-white/25 shadow-[0_12px_36px_-24px_rgba(255,255,255,0.35)]"
                                  : "bg-white/[0.02] border-white/5 hover:border-white/20"
                              )}
                            >
                              <div className={cn(
                                "flex items-center justify-between mb-3 text-[10px] uppercase tracking-widest font-mono",
                                selectedAiFocusTaskId === task.id ? "opacity-55" : "opacity-20"
                              )}>
                                <span>{task.priority === 'high' ? '高优先级' : '常规'}</span>
                                <div className={cn(
                                  "w-1.5 h-1.5 rounded-full transition-all",
                                  selectedAiFocusTaskId === task.id ? "bg-white shadow-[0_0_8px_rgba(255,255,255,0.45)]" :
                                  task.priority === 'high' ? "bg-white" : "bg-white/20"
                                )} />
                              </div>
                              <p className={cn(
                                "text-[13px] leading-relaxed font-light transition-colors",
                                selectedAiFocusTaskId === task.id ? "text-white/95" : "text-white/80"
                              )}>{task.title}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Right: Task Guide Placeholder */}
                    <div className="flex-1 flex flex-col min-h-0 h-full bg-white/[0.01] rounded-[2rem] overflow-hidden">
                      <FocusTaskGuidePanel
                        task={selectedAiFocusTask}
                        onTaskAutoCompleted={handleAutoCompleteTaskFromFocusGuide}
                        className="bg-transparent"
                      />
                    </div>
                  </motion.div>
                ) : activeTab === 'focus' ? (
                  <motion.div
                    key="focus-view"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="h-full"
                  >
                    <FocusModeView 
                      tasks={tasks}
                      activeTaskId={activeFocusTaskId}
                      isActive={isTimerRunning}
                      isResting={isTimerResting}
                      focusTime={focusSeconds}
                      restTime={restSeconds}
                      onSetActiveTask={setActiveFocusTaskId}
                      onSetIsActive={setIsTimerRunning}
                      onSetIsResting={setIsTimerResting}
                      onSetFocusTime={setFocusSeconds}
                      onSetRestTime={setRestSeconds}
                      onCompleteTask={async (id) => {
                        await toggleTask(id);
                        setActiveFocusTaskId(null);
                        setIsTimerRunning(false);
                        setFocusSeconds(0);
                        setRestSeconds(0);
                      }}
                      onInterruptTask={async (_id) => {
                        setActiveFocusTaskId(null);
                        setIsTimerRunning(false);
                        setIsTimerResting(false);
                        setFocusSeconds(0);
                        setRestSeconds(0);
                      }}
                      onSessionUpdate={addSession}
                      onExit={() => setActiveTab('all')}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="tasks"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-4"
                  >
                    <AnimatePresence mode="popLayout">
                      {tasks
                        .filter(t => {
                          if (activeTab === 'important') return t.priority === 'high';
                          if (activeTab === 'focus') return !t.completed && t.priority === 'high';
                          return true;
                        })
                        .map((task) => (
                          <TaskCard 
                            key={task.id} 
                            task={task} 
                            isFocused={activeFocusTaskId === task.id && isTimerRunning}
                            onToggle={toggleTask}
                            onDelete={deleteTask}
                            onEdit={(task) => setEditingTask(task)}
                            onDecompose={handleDecompose}
                          />
                        ))}
                    </AnimatePresence>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* AI Copilot (Bento) - Hide if in dedicated chat or calendar tab */}
        {activeTab !== 'chat' && activeTab !== 'calendar' && (
          <div className="col-span-3 min-h-0">
            <AICopilot 
              messages={copilotMessages}
              isTyping={isCopilotTyping}
              onSendMessage={handleSendCopilotMessage}
            />
          </div>
        )}
      </main>

      {/* Focus Mode Overlay */}
      <AnimatePresence>
        {isFocusMode && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 pointer-events-none border-[1px] border-blue-500/20 z-0"
            style={{
              boxShadow: 'inset 0 0 100px rgba(0, 122, 255, 0.05)'
            }}
          />
        )}
      </AnimatePresence>

      <EditTaskModal 
        task={editingTask}
        isOpen={!!editingTask}
        onClose={() => setEditingTask(null)}
        onSave={updateTask}
      />
    </div>
  );
}
