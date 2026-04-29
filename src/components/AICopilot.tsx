/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect, type KeyboardEvent } from "react";
import { Send, Bot, Sparkles } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Message } from "../types";
import { cn } from "../lib/utils";

interface AICopilotProps {
  messages: Message[];
  isTyping: boolean;
  onSendMessage: (content: string) => Promise<void> | void;
  className?: string;
}

export function AICopilot({ messages, isTyping, onSendMessage, className }: AICopilotProps) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const canSend = !!input.trim() && !isTyping;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isTyping]);

  const handleSend = async () => {
    if (!canSend) return;
    const content = input.trim();
    setInput("");
    await onSendMessage(content);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className={cn("glass p-6 h-full min-h-0 flex flex-col justify-between bg-gradient-to-br from-white/[0.02] to-transparent overflow-hidden", className)}>
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center border border-white/5">
            <Bot className="w-4 h-4 text-white/60" />
          </div>
          <div>
            <h2 className="text-sm font-medium uppercase tracking-widest text-[11px] opacity-90">智能助手 (Co-Pilot)</h2>
            <div className="flex items-center gap-1.5">
              <span className="indicator-pulse" />
              <span className="text-[9px] text-white/40 uppercase tracking-widest font-mono">系统待命</span>
            </div>
          </div>
        </div>
      </div>

      {/* Chat Container */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto space-y-6 scroll-smooth pr-2 mb-4"
      >
        {messages.map((msg) => (
          <div 
            key={msg.id}
            className={cn(
              "flex flex-col gap-2",
              msg.role === 'user' ? "items-end" : "items-start"
            )}
          >
            <div className={cn(
              "px-3 py-2 rounded-xl text-[11px] leading-relaxed break-words whitespace-pre-wrap",
              msg.role === 'user' 
                ? "bg-white/5 text-white/90 border border-white/10" 
                : "bg-white/[0.02] text-white/60 ai-font border border-white/5"
            )}>
              {msg.role === 'assistant' ? (
                <div className="markdown-content">
                  <ReactMarkdown>{msg.content}</ReactMarkdown>
                </div>
              ) : (
                msg.content
              )}
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex items-center gap-2 text-white/20 animate-pulse">
            <Sparkles className="w-3 h-3" />
            <span className="text-[10px] uppercase tracking-widest opacity-40">分析中...</span>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="pt-4 border-t border-white/5">
        <div className="relative">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={3}
            placeholder="咨询 Aura...（Enter 换行，Cmd/Ctrl + Enter 发送）"
            className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-4 pr-12 focus:outline-none focus:border-white/20 transition-all text-xs font-light resize-none max-h-32"
          />
          <button 
            onClick={handleSend}
            disabled={!canSend}
            className="absolute right-2 bottom-2 p-1.5 text-white/40 hover:text-white rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
