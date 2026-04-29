/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { motion } from "motion/react";
import { CheckCircle2, Circle, Trash2, Sparkles, Settings } from "lucide-react";
import { Task } from "../types";
import { cn } from "../lib/utils";

export interface TaskCardProps {
  task: Task;
  isFocused?: boolean;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (task: Task) => void;
  onDecompose: (id: string) => Promise<void> | void;
}

export const TaskCard: React.FC<TaskCardProps> = ({ task, isFocused, onToggle, onDelete, onEdit, onDecompose }) => {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      whileHover={{ y: -2 }}
      className="group relative"
    >
      {/* Border Glow Effect */}
      <div className={cn(
        "absolute -inset-0.5 rounded-2xl blur transition duration-500",
        isFocused 
          ? "bg-gradient-to-r from-blue-500/30 via-blue-400/20 to-blue-500/30 opacity-60" 
          : "bg-gradient-to-r from-blue-500/0 via-blue-500/0 to-gold-500/0 opacity-0 group-hover:opacity-30 group-hover:via-blue-500/20"
      )} />
      
      <div 
        onClick={() => onEdit(task)}
        className={cn(
          "relative glass p-5 flex items-start gap-4 transition-all duration-300 cursor-pointer",
          task.completed ? "opacity-50" : "opacity-100",
          (task.priority === 'high' || isFocused) && !task.completed && "glow-border",
          isFocused ? "bg-white/[0.04] border-blue-500/30" : "hover:bg-white/[0.02]"
        )}
      >
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onToggle(task.id);
          }}
          className="mt-1 text-white/40 hover:text-white transition-colors z-10"
        >
          {task.completed ? (
            <CheckCircle2 className="w-6 h-6 text-white" />
          ) : (
            <Circle className="w-6 h-6" />
          )}
        </button>
        
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className={cn(
              "text-lg font-medium transition-all text-white/90",
              task.completed && "line-through text-white/20"
            )}>
              {task.title}
            </h3>
            
            {isFocused && (
              <motion.div 
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 shadow-[0_0_10px_rgba(59,130,246,0.1)]"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                <span className="text-[9px] uppercase tracking-widest font-mono text-blue-300 font-medium">任务进行中</span>
              </motion.div>
            )}
          </div>
          
          {task.subtasks && task.subtasks.length > 0 && (
            <div className="mt-3 space-y-2">
              {task.subtasks.map((sub, idx) => (
                <div key={idx} className="flex items-center gap-2 text-sm text-white/30">
                  <div className="w-1.5 h-1.5 rounded-full bg-white/5" />
                  {sub}
                </div>
              ))}
            </div>
          )}
          
          <div className="mt-4 flex items-center gap-4 text-xs font-mono text-white/20">
            {task.priority && (
              <span className={cn(
                "px-2 py-0.5 rounded border border-white/10 uppercase tracking-widest text-[9px]",
                task.priority === 'high' && "text-white opacity-100 border-white/30 font-bold",
                task.priority === 'medium' && "text-white/60",
                task.priority === 'low' && "text-white/20"
              )}>
                {task.priority === 'high' ? '高' : task.priority === 'medium' ? '中' : '低'}
              </span>
            )}
            {task.dueDate && <span>{task.dueDate}</span>}
          </div>
        </div>

        <div className="flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity z-10">
          <button 
            onClick={(e) => {
              e.stopPropagation();
              onDecompose(task.id);
            }}
            className="p-2 hover:bg-white/5 rounded-lg text-white/40 hover:text-white transition-colors"
            title="AI 拆解"
          >
            <Sparkles className="w-4 h-4" />
          </button>
          <button 
            onClick={(e) => {
              e.stopPropagation();
              onEdit(task);
            }}
            className="p-2 hover:bg-white/5 rounded-lg text-white/40 hover:text-white transition-colors"
            title="编辑"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button 
            onClick={(e) => {
              e.stopPropagation();
              onDelete(task.id);
            }}
            className="p-2 hover:bg-white/5 rounded-lg text-white/40 hover:text-white transition-colors"
            title="删除"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
