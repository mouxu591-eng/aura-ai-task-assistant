/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Play, Pause, CheckCircle, Coffee, Target, ArrowLeft, CircleSlash2 } from "lucide-react";
import { Task, FocusSession } from "../types";
import { cn } from "../lib/utils";

interface FocusModeViewProps {
  tasks: Task[];
  activeTaskId: string | null;
  isActive: boolean;
  isResting: boolean;
  focusTime: number;
  restTime: number;
  onSetActiveTask: (id: string | null) => void;
  onSetIsActive: (active: boolean) => void;
  onSetIsResting: (resting: boolean) => void;
  onSetFocusTime: (time: number) => void;
  onSetRestTime: (time: number) => void;
  onCompleteTask: (id: string) => void;
  onInterruptTask: (id: string) => void;
  onSessionUpdate: (session: FocusSession) => void;
  onExit: () => void;
}

export const FocusModeView: React.FC<FocusModeViewProps> = ({ 
  tasks, 
  activeTaskId,
  isActive,
  isResting,
  focusTime,
  restTime,
  onSetActiveTask,
  onSetIsActive,
  onSetIsResting,
  onSetFocusTime,
  onSetRestTime,
  onCompleteTask,
  onInterruptTask,
  onSessionUpdate,
  onExit
}) => {
  const selectedTask = tasks.find(t => t.id === activeTaskId);
  const pendingTasks = tasks.filter(t => !t.completed);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleStart = () => {
    onSetIsActive(true);
    onSetIsResting(false);
  };

  const handlePause = () => {
    onSetIsResting(true);
  };

  const handleComplete = () => {
    if (activeTaskId) {
      onSessionUpdate({
        id: Date.now().toString(),
        taskId: activeTaskId,
        startTime: new Date().toISOString(),
        focusTime: focusTime,
        restTime: restTime,
        lastUpdate: new Date().toISOString(),
        status: "completed"
      });
      onCompleteTask(activeTaskId);
    }
  };

  const handleInterrupt = () => {
    if (activeTaskId) {
      onSessionUpdate({
        id: Date.now().toString(),
        taskId: activeTaskId,
        startTime: new Date().toISOString(),
        focusTime: focusTime,
        restTime: restTime,
        lastUpdate: new Date().toISOString(),
        status: "interrupted"
      });
      onInterruptTask(activeTaskId);
    }
  };

  if (!activeTaskId) {
    return (
      <div className="h-full flex flex-col items-center justify-center max-w-2xl mx-auto space-y-12">
        <div className="text-center space-y-4">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-16 h-16 bg-white/[0.03] border border-white/5 rounded-full flex items-center justify-center mx-auto mb-6"
          >
            <Target className="w-8 h-8 text-white/40" />
          </motion.div>
          <h2 className="text-4xl font-light tracking-tight">选择您的 <span className="opacity-40">专注目标</span></h2>
          <p className="text-white/20 uppercase tracking-[0.2em] font-mono text-[9px]">“一次只做一件事，并把它做到极致。”</p>
        </div>

        <div className="flex-1 w-full overflow-y-auto custom-scrollbar px-4">
          <div className="grid grid-cols-1 gap-4 py-4">
            {pendingTasks.map(task => (
              <motion.button
                key={task.id}
                whileHover={{ x: 6, backgroundColor: "rgba(255,255,255,0.02)" }}
                onClick={() => onSetActiveTask(task.id)}
                className="texture-glass p-6 text-left flex items-center justify-between group transition-all rounded-2xl border-white/5"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-lg font-medium group-hover:text-white transition-colors">{task.title}</span>
                  <span className={cn(
                    "text-[9px] uppercase tracking-widest font-mono",
                    task.priority === 'high' ? "text-white opacity-60" : "text-white/20"
                  )}>
                    {task.priority === 'high' ? '核心任务' : '常规任务'}
                  </span>
                </div>
                <Play className="w-4 h-4 opacity-0 group-hover:opacity-60 transition-opacity text-white" />
              </motion.button>
            ))}
            {pendingTasks.length === 0 && (
              <div className="text-center py-20 opacity-20 italic font-light tracking-widest text-sm">当前区域没有待办目标。</div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col items-center justify-center max-w-4xl mx-auto min-h-0 overflow-y-auto custom-scrollbar px-4 py-8">
      <button 
        onClick={() => onSetActiveTask(null)}
        className="sticky top-0 left-0 flex items-center gap-2 text-white/20 hover:text-white/50 transition-colors text-[9px] font-mono uppercase tracking-[0.3em] bg-[#0D0D0D]/50 backdrop-blur-md p-2 rounded-lg z-20"
      >
        <ArrowLeft size={12} /> 退出专注
      </button>

      <div className="w-full space-y-16 text-center py-8">
        <div className="space-y-4">
          <motion.div 
            layoutId="focus-badge"
            className={cn(
              "texture-glass inline-block px-4 py-1.5 rounded-full text-[9px] uppercase tracking-[0.3em] font-mono mb-4 transition-all duration-500",
              !isActive ? "text-white/20 border-white/5" : 
              isResting ? "text-white border-white/20 shadow-[0_0_20px_rgba(255,255,255,0.05)]" : 
              "text-white shadow-[0_0_30px_rgba(255,255,255,0.1)] border-white/30"
            )}
          >
            {!isActive ? '准备就绪' : isResting ? '休息恢复' : '高效心流中'}
          </motion.div>
          <h2 className="text-5xl font-light tracking-tight text-white/90">{selectedTask?.title}</h2>
        </div>

        {/* Timer Display */}
        <div className="relative flex items-center justify-center">
            <div className="absolute inset-0 flex items-center justify-center">
                <div className={cn(
                    "w-80 h-80 rounded-full border-2 border-dashed border-white/5 animate-[spin_120s_linear_infinite]",
                    !isActive && "animate-none"
                )} />
            </div>
            
            <div className="texture-glass relative flex flex-col items-center justify-center w-64 h-64 rounded-full shadow-[0_0_50px_rgba(255,255,255,0.02)] border-white/10">
                <div className="absolute inset-0 rounded-full bg-white/[0.01] blur-sm"></div>
                <div className="relative z-10 flex flex-col items-center">
                    <span className="text-6xl font-light font-mono tracking-tighter text-white/90">
                        {isResting ? formatTime(restTime) : formatTime(focusTime)}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.2em] font-mono opacity-20 mt-2">
                        {isResting ? '休息时长' : '当前专注'}
                    </span>
                </div>
            </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-12 pt-8">
          <div className="flex flex-col items-center gap-3">
             <button 
              onClick={!isActive || isResting ? handleStart : handlePause}
              className={cn(
                "w-16 h-16 rounded-full flex items-center justify-center transition-all duration-500",
                (!isActive || isResting)
                  ? "bg-white text-black shadow-2xl scale-110" 
                  : "texture-glass text-white hover:bg-white/[0.05] border-white/10"
              )}
            >
              {!isActive || isResting ? <Play className="w-6 h-6 ml-1" /> : <Coffee className="w-6 h-6" />}
            </button>
            <span className="text-[9px] uppercase font-mono tracking-widest opacity-20">
                {!isActive ? '开始执行' : isResting ? '继续专注' : '短暂休息'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-3">
            <button 
              onClick={handleComplete}
              className="w-16 h-16 rounded-full flex items-center justify-center texture-glass border-white/10 hover:bg-white/10 text-white transition-all duration-500"
            >
              <CheckCircle className="w-6 h-6" />
            </button>
            <span className="text-[9px] uppercase font-mono tracking-widest opacity-20">任务归档</span>
          </div>

          <div className="flex flex-col items-center gap-3">
            <button
              onClick={handleInterrupt}
              className="w-16 h-16 rounded-full flex items-center justify-center texture-glass border-white/10 hover:bg-white/10 text-white/80 transition-all duration-500"
            >
              <CircleSlash2 className="w-6 h-6" />
            </button>
            <span className="text-[9px] uppercase font-mono tracking-widest opacity-20">中断任务</span>
          </div>
        </div>

        {/* Efficiency Stats Summary */}
        <div className="pt-12 grid grid-cols-2 gap-px bg-white/5 border border-white/5 rounded-2xl overflow-hidden max-w-sm mx-auto">
            <div className="p-6 texture-glass rounded-none border-0 border-r border-white/5">
                <div className="text-[8px] uppercase tracking-widest opacity-20 mb-1 font-mono">总专注时长</div>
                <div className="text-xl font-mono text-white/80">{formatTime(focusTime)}</div>
            </div>
            <div className="p-6 texture-glass rounded-none border-0">
                <div className="text-[8px] uppercase tracking-widest opacity-20 mb-1 font-mono">总休息时长</div>
                <div className="text-xl font-mono text-white/80">{formatTime(restTime)}</div>
            </div>
        </div>
      </div>
    </div>
  );
};
