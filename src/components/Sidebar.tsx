/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { motion } from "motion/react";
import { 
  LayoutGrid, 
  Settings, 
  Calendar, 
  Star, 
  Zap,
  Menu,
  MessageSquare,
  CheckCircle
} from "lucide-react";
import { cn } from "../lib/utils";

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenCopilot: () => void;
}

export function Sidebar({ activeTab, setActiveTab, onOpenCopilot }: SidebarProps) {
  const items = [
    { id: 'all', icon: LayoutGrid, label: '全部任务' },
    { id: 'habits', icon: CheckCircle, label: '日常打卡' },
    { id: 'focus', icon: Zap, label: '专注模式' },
    { id: 'chat', icon: MessageSquare, label: 'AI 专注' },
    { id: 'calendar', icon: Calendar, label: '日程表' },
  ];

  return (
    <aside className="w-20 lg:w-64 border-r border-white/5 flex flex-col items-center lg:items-stretch py-2 px-2 h-full">
      <nav className="flex-1 space-y-2 mt-8">
        {items.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveTab(item.id)}
            className={cn(
              "w-full flex items-center gap-4 p-4 rounded-xl transition-all duration-500 group",
              activeTab === item.id 
                ? "texture-glass text-white shadow-xl" 
                : "text-white/35 hover:text-white/70 hover:bg-white/[0.02]"
            )}
          >
            <item.icon className={cn(
              "w-4 h-4 transition-transform duration-300 group-hover:scale-110",
              activeTab === item.id ? "text-white" : "text-white/20"
            )} />
            <span className="hidden lg:block text-[13px] tracking-normal font-medium zh-readable">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="space-y-2 pt-4 border-t border-white/5">
        <button className="w-full flex items-center gap-4 p-4 rounded-xl text-white/20 hover:text-white hover:bg-white/[0.02] transition-all">
          <Settings className="w-4 h-4" />
          <span className="hidden lg:block text-[11px] uppercase tracking-widest font-medium">系统设置</span>
        </button>
      </div>
    </aside>
  );
}
