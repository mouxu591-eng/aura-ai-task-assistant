/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Calendar, Flag, AlignLeft, Check } from "lucide-react";
import { Task } from "../types";
import { cn } from "../lib/utils";

interface EditTaskModalProps {
  task: Task | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedTask: Task) => void;
}

export const EditTaskModal: React.FC<EditTaskModalProps> = ({ task, isOpen, onClose, onSave }) => {
  const [title, setTitle] = useState("");
  const [subtasks, setSubtasks] = useState("");
  const [priority, setPriority] = useState<Task['priority']>('low');
  const [dueDate, setDueDate] = useState("");

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setSubtasks(task.subtasks?.join("\n") || "");
      setPriority(task.priority);
      setDueDate(task.dueDate || "");
    }
  }, [task]);

  const handleSave = () => {
    if (!task) return;
    onSave({
      ...task,
      title,
      subtasks: subtasks.split("\n").filter(s => s.trim() !== ""),
      priority,
      dueDate
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
          />
          
          <motion.div 
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            className="relative w-full max-w-lg texture-glass p-8 border-white/10 shadow-2xl rounded-[32px] overflow-hidden"
          >
            {/* Ambient background glow */}
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-blue-500/10 blur-[80px] rounded-full" />
            <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-indigo-500/10 blur-[80px] rounded-full" />

            <div className="flex items-center justify-between mb-8 relative z-10">
              <h2 className="text-xl font-medium tracking-tight text-white/90">编辑任务</h2>
              <button 
                onClick={onClose}
                className="p-2 hover:bg-white/5 rounded-full text-white/40 hover:text-white transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-6 relative z-10">
              {/* Title Section */}
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-[0.2em] font-mono text-white/30 ml-1">任务名称</label>
                <input 
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-white focus:outline-none focus:border-white/20 transition-all placeholder:text-white/10"
                  placeholder="要做点什么？"
                />
              </div>

              {/* Description/Subtasks Section */}
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-[0.2em] font-mono text-white/30 ml-1 flex items-center gap-2">
                  <AlignLeft size={12} /> 具体内容 (每行一个子任务)
                </label>
                <textarea 
                  value={subtasks}
                  onChange={(e) => setSubtasks(e.target.value)}
                  className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-white focus:outline-none focus:border-white/20 transition-all min-h-[120px] resize-none placeholder:text-white/10 text-sm leading-relaxed"
                  placeholder="详细描述或拆解步骤..."
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Priority Section */}
                <div className="space-y-2">
                  <label className="text-[10px] uppercase tracking-[0.2em] font-mono text-white/30 ml-1 flex items-center gap-2">
                    <Flag size={12} /> 任务等级
                  </label>
                  <div className="flex bg-white/5 p-1 rounded-xl border border-white/5 shadow-inner">
                    {(['low', 'medium', 'high'] as const).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPriority(p)}
                        className={cn(
                          "flex-1 py-2 text-[10px] uppercase tracking-widest rounded-lg transition-all duration-300",
                          priority === p 
                            ? "bg-white/10 text-white shadow-sm" 
                            : "text-white/20 hover:text-white/40"
                        )}
                      >
                        {p === 'high' ? '高' : p === 'medium' ? '中' : '低'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Due Date Section */}
                <div className="space-y-2">
                  <label className="text-[10px] uppercase tracking-[0.2em] font-mono text-white/30 ml-1 flex items-center gap-2">
                    <Calendar size={12} /> 时间限制
                  </label>
                  <input 
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-white/20 transition-all [color-scheme:dark]"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-6 flex gap-3">
                <button 
                  onClick={onClose}
                  className="flex-1 py-4 px-6 rounded-2xl border border-white/5 text-sm font-medium text-white/40 hover:text-white hover:bg-white/5 transition-all"
                >
                  取消
                </button>
                <button 
                  onClick={handleSave}
                  className="flex-1 py-4 px-6 rounded-2xl bg-white text-black text-sm font-medium shadow-lg shadow-white/10 hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <Check size={18} /> 保存更改
                </button>
              </div>
            </div>
            
            {/* Glossy texture layer */}
            <div className="absolute inset-0 pointer-events-none bg-gradient-to-br from-white/[0.03] to-transparent" />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
