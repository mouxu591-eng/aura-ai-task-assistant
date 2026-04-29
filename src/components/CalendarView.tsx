/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Task } from "../types";
import { cn } from "../lib/utils";

interface CalendarViewProps {
  tasks: Task[];
  viewDate: Date;
}

interface AmbientBubble {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  opacity: number;
  borderOpacity: number;
  homeX: number;
  homeY: number;
  pulse: number;
  cooldown: number;
}

const createAmbientBubbles = (width: number, height: number, count = 11): AmbientBubble[] =>
  Array.from({ length: count }, (_, index) => {
    const radius = 26 + Math.random() * 40;
    const x = radius + Math.random() * Math.max(40, width - radius * 2);
    const y = radius + Math.random() * Math.max(40, height - radius * 2);

    return {
      id: index,
      x,
      y,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      radius,
      opacity: 0.16 + Math.random() * 0.18,
      borderOpacity: 0.08 + Math.random() * 0.12,
      homeX: x,
      homeY: y,
      pulse: 0,
      cooldown: 0
    };
  });

const AmbientBubbleLayer: React.FC<{
  pointerRef: React.RefObject<{ x: number; y: number; vx: number; vy: number; active: boolean }>;
  reduceMotionRef: React.RefObject<boolean>;
}> = ({ pointerRef, reduceMotionRef }) => {
  const layerRef = useRef<HTMLDivElement>(null);
  const bubblesRef = useRef<AmbientBubble[]>([]);
  const frameRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const [renderBubbles, setRenderBubbles] = useState<AmbientBubble[]>([]);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const resetBubbles = () => {
      const rect = layer.getBoundingClientRect();
      bubblesRef.current = createAmbientBubbles(rect.width, rect.height);
      setRenderBubbles(bubblesRef.current.map((bubble) => ({ ...bubble })));
    };

    resetBubbles();
    const resizeObserver = new ResizeObserver(resetBubbles);
    resizeObserver.observe(layer);

    const tick = () => {
      const rect = layer.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      const pointer = pointerRef.current;
      const reduceMotion = reduceMotionRef.current;

      bubblesRef.current.forEach((bubble) => {
        const toHomeX = bubble.homeX - bubble.x;
        const toHomeY = bubble.homeY - bubble.y;

        // Keep bubbles drifting around their home position for a calm ambient motion.
        bubble.vx += toHomeX * 0.00055;
        bubble.vy += toHomeY * 0.00055;

        if (bubble.cooldown > 0) {
          bubble.cooldown -= 1;
        }

        if (!reduceMotion && pointer.active) {
          const dx = bubble.x - pointer.x;
          const dy = bubble.y - pointer.y;
          const distance = Math.hypot(dx, dy) + 0.001;
          const hoverRadius = bubble.radius + 14;

          // React only when cursor sweeps across a bubble; no global attraction.
          if (distance < hoverRadius && bubble.cooldown <= 0) {
            const pointerSpeed = Math.hypot(pointer.vx, pointer.vy);
            const awayX = dx / distance;
            const awayY = dy / distance;
            const sweepX = pointerSpeed > 0.001 ? pointer.vx / pointerSpeed : 0;
            const sweepY = pointerSpeed > 0.001 ? pointer.vy / pointerSpeed : 0;
            const impulse = 0.75 + Math.min(pointerSpeed * 0.28, 3.2);

            bubble.vx += awayX * impulse + sweepX * 0.35;
            bubble.vy += awayY * impulse + sweepY * 0.35;
            bubble.pulse = 1;
            bubble.cooldown = 6;
          }
        }

        bubble.vx *= reduceMotion ? 0.962 : 0.944;
        bubble.vy *= reduceMotion ? 0.962 : 0.944;
        bubble.x += bubble.vx;
        bubble.y += bubble.vy;
        bubble.pulse *= 0.9;

        const margin = bubble.radius * 0.72;
        if (bubble.x < margin) {
          bubble.x = margin;
          bubble.vx = Math.abs(bubble.vx) * 0.45;
        } else if (bubble.x > width - margin) {
          bubble.x = width - margin;
          bubble.vx = -Math.abs(bubble.vx) * 0.45;
        }

        if (bubble.y < margin) {
          bubble.y = margin;
          bubble.vy = Math.abs(bubble.vy) * 0.45;
        } else if (bubble.y > height - margin) {
          bubble.y = height - margin;
          bubble.vy = -Math.abs(bubble.vy) * 0.45;
        }
      });

      frameRef.current += 1;
      if (frameRef.current % 2 === 0) {
        setRenderBubbles(bubblesRef.current.map((bubble) => ({ ...bubble })));
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      resizeObserver.disconnect();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [pointerRef, reduceMotionRef]);

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0 overflow-hidden">
      {renderBubbles.map((bubble) => (
        <div
          key={bubble.id}
          className="absolute bubble-glass rounded-full"
          style={{
            left: `${bubble.x}px`,
            top: `${bubble.y}px`,
            width: `${bubble.radius * 2}px`,
            height: `${bubble.radius * 2}px`,
            transform: "translate(-50%, -50%)",
            opacity: Math.min(0.52, bubble.opacity + bubble.pulse * 0.22),
            borderColor: `rgba(255,255,255,${Math.min(0.5, bubble.borderOpacity + bubble.pulse * 0.2)})`,
            boxShadow: `
              inset 0 1px 0 rgba(255,255,255,0.22),
              0 8px 24px -12px rgba(0,0,0,0.45),
              0 0 16px -8px rgba(255,255,255,0.2)
            `
          }}
        />
      ))}
    </div>
  );
};

export const CalendarView: React.FC<CalendarViewProps> = ({ tasks, viewDate }) => {
  const today = new Date();
  const pointerRef = useRef({ x: 0, y: 0, vx: 0, vy: 0, active: false });
  const reduceMotionRef = useRef(false);

  const currentMonth = viewDate.getMonth();
  const currentYear = viewDate.getFullYear();
  
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
  
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const weekDays = ["日", "一", "二", "三", "四", "五", "六"];

  useEffect(() => {
    if (typeof window !== "undefined" && "matchMedia" in window) {
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      reduceMotionRef.current = media.matches;

      const updateReducedMotion = (event: MediaQueryListEvent) => {
        reduceMotionRef.current = event.matches;
      };

      media.addEventListener("change", updateReducedMotion);
      return () => media.removeEventListener("change", updateReducedMotion);
    }
  }, []);

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduceMotionRef.current) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const nextX = Math.min(rect.width, Math.max(0, e.clientX - rect.left));
    const nextY = Math.min(rect.height, Math.max(0, e.clientY - rect.top));

    pointerRef.current = {
      x: nextX,
      y: nextY,
      vx: nextX - pointerRef.current.x,
      vy: nextY - pointerRef.current.y,
      active: true
    };
  };

  const handlePointerLeave = () => {
    if (reduceMotionRef.current) return;
    pointerRef.current = {
      ...pointerRef.current,
      vx: 0,
      vy: 0,
      active: false
    };
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      <div
        className="flex-1 overflow-hidden flex flex-col rounded-[24px] shadow-2xl relative min-h-0 border border-white/[0.07] bg-white/[0.014] backdrop-blur-[18px]"
        onMouseMove={handlePointerMove}
        onMouseLeave={handlePointerLeave}
      >
        <AmbientBubbleLayer pointerRef={pointerRef} reduceMotionRef={reduceMotionRef} />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(152deg,rgba(255,255,255,0.075)_0%,rgba(255,255,255,0.015)_36%,rgba(8,12,20,0.22)_100%)]" />
        <div className="pointer-events-none absolute inset-0 rounded-[24px] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-18px_44px_rgba(0,0,0,0.14)]" />

        <div className="relative z-10 grid grid-cols-7 border-b border-white/[0.055] bg-white/[0.018] backdrop-blur-md">
          {weekDays.map(day => (
            <div key={day} className="py-2.5 text-center text-[10px] font-medium opacity-40 uppercase tracking-widest">
              {day}
            </div>
          ))}
        </div>
        
        <div className="relative z-10 flex-1 grid grid-cols-7 gap-px overflow-y-auto custom-scrollbar bg-white/[0.01]">
          {Array.from({ length: firstDayOfMonth }).map((_, i) => (
            <div key={`empty-${i}`} className="bg-white/[0.006] min-h-[108px] border-r border-b border-white/[0.06]" />
          ))}
          
          <AnimatePresence mode="popLayout">
            {days.map(day => {
              const currentDayStr = `${currentYear}-${(currentMonth + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
              
              const dayTasks = tasks.filter(t => {
                if (t.dueDate === currentDayStr) return true;
                if (!t.dueDate && t.createdAt) {
                  const d = new Date(t.createdAt);
                  return d.getFullYear() === currentYear && 
                         d.getMonth() === currentMonth && 
                         d.getDate() === day;
                }
                return false;
              });
              const isToday = day === today.getDate() && currentMonth === today.getMonth() && currentYear === today.getFullYear();

              return (
                <motion.div 
                  key={`${currentYear}-${currentMonth}-${day}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  whileHover={{ backgroundColor: "rgba(255,255,255,0.03)" }}
                  className={cn(
                    "relative p-3 min-h-[108px] border-r border-b border-white/[0.06] transition-colors duration-300 group flex flex-col bg-white/[0.006] backdrop-blur-[2px]",
                    isToday && "bg-white/[0.04]"
                  )}
                >
                  <div className={cn(
                    "text-[15px] font-mono font-bold mb-1 transition-transform group-hover:scale-110 origin-left leading-none",
                    isToday ? "text-white/95" : "opacity-55 group-hover:opacity-80"
                  )}>
                    {day}
                  </div>
                  
                  <div className="flex-1 flex flex-wrap gap-1 content-start overflow-hidden">
                    {dayTasks.slice(0, 3).map(task => (
                      <div 
                        key={task.id}
                        className={cn(
                          "w-1.5 h-1.5 rounded-full transition-transform hover:scale-150",
                          task.completed ? "bg-white/14" :
                          task.priority === 'high' ? "bg-white/90 shadow-[0_0_10px_rgba(255,255,255,0.42)]" :
                          task.priority === 'medium' ? "bg-white/68 shadow-[0_0_8px_rgba(255,255,255,0.22)]" :
                          "bg-white/44 shadow-[0_0_6px_rgba(255,255,255,0.14)]"
                        )}
                        title={task.title}
                      />
                    ))}
                    {dayTasks.length > 3 && (
                      <div className="text-[8px] opacity-20 font-mono">+{dayTasks.length - 3}</div>
                    )}
                    
                    {dayTasks.find(t => !t.completed) && (
                      <div className="w-full text-[9px] text-white/60 truncate font-light mt-1 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity">
                        {dayTasks.find(t => !t.completed)?.title}
                      </div>
                    )}
                  </div>
                  
                  {isToday && <div className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-white/90 animate-pulse shadow-[0_0_8px_rgba(255,255,255,0.3)]" />}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
