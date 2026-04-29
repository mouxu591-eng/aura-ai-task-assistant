/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Plus, Check, Flame, Trophy, Trash2, Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { Habit } from "../types";
import { cn } from "../lib/utils";

interface DailyHabitsProps {
  habits: Habit[];
  onToggleHabit: (id: string, date: string) => void;
  onAddHabit: (title: string) => void;
  onDeleteHabit: (id: string) => void;
}

export const DailyHabits: React.FC<DailyHabitsProps> = ({ 
  habits, 
  onToggleHabit, 
  onAddHabit,
  onDeleteHabit 
}) => {
  const [newHabitTitle, setNewHabitTitle] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  const today = new Date();
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(today.getDate() - (6 - i));
    return d;
  });

  const formatDate = (date: Date) => {
    return date.toISOString().split('T')[0];
  };

  const getDayName = (date: Date) => {
    return date.toLocaleDateString('zh-CN', { weekday: 'narrow' });
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (newHabitTitle.trim()) {
      onAddHabit(newHabitTitle.trim());
      setNewHabitTitle("");
      setIsAdding(false);
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0 py-2">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-xl font-light tracking-tight text-white/90">日常习惯</h2>
          <p className="text-[10px] uppercase tracking-[0.2em] opacity-40 font-mono mt-1">坚持是心流的基石</p>
        </div>
        
        <button 
          onClick={() => setIsAdding(true)}
          className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-all group"
        >
          <Plus size={14} className="group-hover:rotate-90 transition-transform" />
          <span className="text-[10px] uppercase tracking-widest font-medium">新增打卡项</span>
        </button>
      </div>

      <AnimatePresence>
        {isAdding && (
          <motion.form 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            onSubmit={handleAdd}
            className="mb-8 p-6 glass border border-white/20 rounded-2xl flex gap-4"
          >
            <input 
              autoFocus
              type="text"
              value={newHabitTitle}
              onChange={(e) => setNewHabitTitle(e.target.value)}
              placeholder="输入新的习惯..."
              className="flex-1 bg-transparent border-none outline-none text-sm text-white/80 placeholder:text-white/20"
            />
            <div className="flex gap-2">
              <button 
                type="button"
                onClick={() => setIsAdding(false)}
                className="px-4 py-1.5 text-[10px] uppercase tracking-widest opacity-40 hover:opacity-100 transition-opacity"
              >
                取消
              </button>
              <button 
                type="submit"
                className="px-6 py-1.5 texture-glass rounded-lg text-[10px] uppercase tracking-widest font-bold"
              >
                确认
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-6">
        {habits.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center opacity-20 py-20 border border-dashed border-white/10 rounded-[2rem]">
            <Trophy size={48} className="mb-4 stroke-1" />
            <p className="text-sm ai-font">开始建立你的第一个日常习惯</p>
          </div>
        ) : (
          habits.map((habit, index) => (
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05 }}
              key={habit.id}
              className="group p-6 glass border border-white/5 hover:border-white/20 transition-all duration-500 rounded-[2rem]"
            >
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-4">
                  <div className={cn(
                    "w-10 h-10 rounded-2xl flex items-center justify-center border border-white/10",
                    "bg-gradient-to-br from-white/10 to-transparent shadow-lg"
                  )}>
                    <Flame size={18} className="text-orange-400 animate-pulse" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-white/90">{habit.title}</h3>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[9px] font-mono uppercase tracking-widest text-white/30">连续打卡</span>
                      <span className="text-[10px] font-bold text-orange-400 ml-1">{habit.logs.length} 天</span>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={() => onDeleteHabit(habit.id)}
                  className="opacity-0 group-hover:opacity-40 hover:!opacity-100 p-2 text-red-400 transition-all"
                >
                  <Trash2 size={14} />
                </button>
              </div>

              <div className="flex items-center justify-between bg-white/[0.02] rounded-3xl p-6 border border-white/[0.03] transition-all hover:bg-white/[0.04]">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.3em] opacity-30">
                    {formatDate(today) === formatDate(today) ? '今日任务' : '历史状态'}
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-light text-white/90">
                      {habit.logs.includes(formatDate(today)) ? '今日已达成' : '尚未打卡'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[9px] font-mono uppercase opacity-20 tracking-wider">达成记录</span>
                    <div className="flex -space-x-1">
                      {habit.logs.slice(-5).map((log, i) => (
                        <div key={log} className="w-1.5 h-1.5 rounded-full bg-blue-500/40 border border-white/10" />
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => onToggleHabit(habit.id, formatDate(today))}
                    className={cn(
                      "group/btn relative w-16 h-16 rounded-full flex items-center justify-center transition-all duration-700 border overflow-hidden",
                      habit.logs.includes(formatDate(today))
                        ? "bg-blue-500/10 border-blue-500/30 text-blue-400 shadow-[0_0_30px_rgba(59,130,246,0.15)]"
                        : "bg-white/5 border-white/10 text-white/20 hover:border-white/30 hover:bg-white/10"
                    )}
                  >
                    <Check size={24} className={cn(
                      "transition-all duration-700 ease-spring",
                      habit.logs.includes(formatDate(today)) ? "scale-100 opacity-100 rotate-0" : "scale-50 opacity-0 -rotate-45"
                    )} />
                    
                    {!habit.logs.includes(formatDate(today)) && (
                      <div className="absolute inset-0 bg-gradient-to-tr from-white/0 via-white/[0.05] to-white/0 translate-x-[-100%] group-hover/btn:translate-x-[100%] transition-transform duration-1000" />
                    )}

                    {habit.logs.includes(formatDate(today)) && (
                      <motion.div 
                        layoutId={`spark-${habit.id}`}
                        className="absolute inset-0 bg-blue-400/5 animate-pulse" 
                      />
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          ))
        )}
      </div>
    </div>
  );
};
