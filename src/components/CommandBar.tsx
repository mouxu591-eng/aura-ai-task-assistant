/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Command, Mic, Plus, Search, Sparkles } from "lucide-react";

interface CommandBarProps {
  onAddTask: (title: string) => void;
}

export function CommandBar({ onAddTask }: CommandBarProps) {
  const [input, setInput] = useState("");
  const [isFocused, setIsFocused] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim()) {
      onAddTask(input);
      setInput("");
    }
  };

  return (
    <div className="w-full">
      <motion.form
        onSubmit={handleSubmit}
        animate={isFocused ? { scale: 1.01 } : { scale: 1 }}
        className="relative group"
      >
        <div className="absolute -inset-1 bg-white/5 rounded-2xl blur-lg opacity-0 group-hover:opacity-100 transition duration-1000" />
        
        <div className="relative glass flex items-center gap-3 px-4 py-2 bg-white/5 border-white/10 shadow-lg">
          <span className="text-white opacity-40 text-base font-bold">/</span>
          
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            placeholder="搜索或添加新任务..."
            className="flex-1 bg-transparent border-none focus:ring-0 text-white placeholder-white/20 text-sm outline-none tracking-tight font-light"
          />
          
          {input.length > 5 && isFocused && (
            <div className="absolute left-10 top-full mt-2 pointer-events-none">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-[10px] uppercase tracking-widest text-white/30 flex items-center gap-2"
              >
                <Sparkles className="w-3 h-3" />
                按下 TAB 键进行 AI 拆解
              </motion.div>
            </div>
          )}
          
          <div className="flex items-center gap-3">
            <div className="h-8 w-px bg-white/10" />
            <button 
              type="button" 
              className="opacity-40 hover:opacity-100 transition-opacity"
            >
              <Mic className="w-5 h-5" />
            </button>
          </div>
        </div>
      </motion.form>
      
      <AnimatePresence>
        {isFocused && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="absolute top-full mt-4 left-0 w-full flex justify-center gap-6"
          >
            <div className="flex items-center gap-2 text-[10px] text-white/30 uppercase tracking-[0.2em] font-mono">
              <span className="px-1.5 py-0.5 rounded border border-white/10 bg-white/5 font-sans">CMD</span> + <span>K</span>
              <span className="ml-2">快速搜索</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-white/30 uppercase tracking-[0.2em] font-mono">
              <span className="px-1.5 py-0.5 rounded border border-white/10 bg-white/5 font-sans">CMD</span> + <span>J</span>
              <span className="ml-2">打开助手</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
