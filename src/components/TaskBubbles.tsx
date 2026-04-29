/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import Matter from 'matter-js';
import * as d3 from 'd3';
import { Task } from '../types';
import { cn } from '../lib/utils';
import { Image as ImageIcon, Upload } from 'lucide-react';

interface TaskBubblesProps {
  tasks: Task[];
  onTaskClick: (task: Task) => void;
  wallpaper: string | null;
  onWallpaperChange: (wallpaper: string | null) => void;
}

interface BubbleNode {
  id: string;
  title: string;
  priority: string;
  radius: number;
  scaleX: number;
  scaleY: number;
  body: Matter.Body;
}

export const TaskBubbles: React.FC<TaskBubblesProps> = ({ tasks, onTaskClick, wallpaper, onWallpaperChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wallsRef = useRef<Matter.Body[]>([]);
  const engineRef = useRef<Matter.Engine>(Matter.Engine.create({
    enableSleeping: false
  }));
  const runnerRef = useRef<Matter.Runner>(Matter.Runner.create());
  const [nodes, setNodes] = useState<BubbleNode[]>([]);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [isReady, setIsReady] = useState(false);
  const mouseConstraintRef = useRef<Matter.MouseConstraint | null>(null);

  // Resize handling
  useEffect(() => {
    if (!containerRef.current) return;

    const updateSize = () => {
      if (containerRef.current) {
        const { clientWidth, clientHeight } = containerRef.current;
        if (clientWidth > 0 && clientHeight > 0) {
          setViewport({ width: clientWidth, height: clientHeight });
        }
      }
    };

    const observer = new ResizeObserver(updateSize);
    observer.observe(containerRef.current);
    updateSize();

    return () => observer.disconnect();
  }, []);

  const handleWallpaperUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        onWallpaperChange(base64);
      };
      reader.readAsDataURL(file);
    }
  };

  // Initialize Physics Engine
  useEffect(() => {
    const engine = engineRef.current;
    const runner = runnerRef.current;
    const world = engine.world;
    
    engine.gravity.y = 0;
    
    // Add Mouse Control
    if (containerRef.current) {
      const mouse = Matter.Mouse.create(containerRef.current);
      const mc = Matter.MouseConstraint.create(engine, {
        mouse,
        constraint: {
          stiffness: 0.2,
          render: { visible: false }
        }
      });
      
      Matter.Composite.add(world, mc);
      mouseConstraintRef.current = mc;

      const mouseElement = mc.mouse.element;
      if ((mc.mouse as any).mousewheel) {
        mouseElement.removeEventListener("mousewheel", (mc.mouse as any).mousewheel);
      }
    }

    Matter.Runner.run(runner, engine);
    setIsReady(true);

    return () => {
      Matter.Runner.stop(runner);
      Matter.Engine.clear(engine);
      if (mouseConstraintRef.current) {
        Matter.Composite.remove(world, mouseConstraintRef.current);
      }
    };
  }, []);

  // Update Walls when viewport changes
  useEffect(() => {
    if (!isReady || viewport.width === 0) return;
    const { width, height } = viewport;
    const engine = engineRef.current;
    const world = engine.world;
    const wallThickness = 100;
    const wallOptions = { isStatic: true, friction: 0.1, restitution: 0.5 };

    if (wallsRef.current.length === 0) {
      // Create walls
      const bottom = Matter.Bodies.rectangle(width / 2, height + wallThickness / 2, width * 10, wallThickness, wallOptions);
      const top = Matter.Bodies.rectangle(width / 2, -wallThickness / 2, width * 10, wallThickness, wallOptions);
      const left = Matter.Bodies.rectangle(-wallThickness / 2, height / 2, wallThickness, height * 10, wallOptions);
      const right = Matter.Bodies.rectangle(width + wallThickness / 2, height / 2, wallThickness, height * 10, wallOptions);

      wallsRef.current = [bottom, top, left, right];
      Matter.Composite.add(world, wallsRef.current);
    } else {
      // Update existing walls
      const [bottom, top, left, right] = wallsRef.current;
      Matter.Body.setPosition(bottom, { x: width / 2, y: height + wallThickness / 2 });
      Matter.Body.setPosition(top, { x: width / 2, y: -wallThickness / 2 });
      Matter.Body.setPosition(left, { x: -wallThickness / 2, y: height / 2 });
      Matter.Body.setPosition(right, { x: width + wallThickness / 2, y: height / 2 });
    }
  }, [viewport, isReady]);

  // Sync tasks to bodies
  useEffect(() => {
    if (!isReady || viewport.width === 0) return;

    const engine = engineRef.current;
    const world = engine.world;
    const { width, height } = viewport;

    // Clear existing task bodies (but keep walls)
    const taskBodies = world.bodies.filter(b => 
      !b.isStatic && 
      !wallsRef.current.includes(b) && 
      b.label !== 'Rectangle Body'
    );
    Matter.Composite.remove(world, taskBodies);

    const activeTasks = tasks.filter(t => !t.completed);
    const newNodes = activeTasks.map((t) => {
      const radius = t.priority === 'high' ? 95 : t.priority === 'medium' ? 65 : 42;
      
      // Spawn within current bounds
      const x = (width / 2) + (Math.random() - 0.5) * (width * 0.4);
      const y = (height / 2) + (Math.random() - 0.5) * (height * 0.4);

      const body = Matter.Bodies.circle(x, y, radius, {
        restitution: 0.6,
        friction: 0.1,
        frictionAir: 0.01, // Reduced frictionAir for smoother zero-g floating
        density: 0.001,
        label: t.id
      });

      return {
        id: t.id,
        title: t.title,
        priority: t.priority,
        radius,
        scaleX: 1,
        scaleY: 1,
        body
      };
    });

    Matter.Composite.add(world, newNodes.map(n => n.body));
    setNodes(newNodes);

    // Collision effects
    const onCollision = (event: any) => {
      event.pairs.forEach((pair: any) => {
        const nodeA = newNodes.find(n => n.body === pair.bodyA);
        const nodeB = newNodes.find(n => n.body === pair.bodyB);
        if (nodeA && nodeB) {
          const overlap = pair.collision.depth;
          const factor = Math.min(overlap * 0.05, 0.15);
          nodeA.scaleX = 1 - factor; nodeA.scaleY = 1 + factor;
          nodeB.scaleX = 1 - factor; nodeB.scaleY = 1 + factor;
        }
      });
    };
    Matter.Events.on(engine, 'collisionActive', onCollision);
    
    return () => {
      Matter.Events.off(engine, 'collisionActive', onCollision);
    };
  }, [tasks, isReady]);

  // Render Loop
  useEffect(() => {
    if (!svgRef.current || nodes.length === 0) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('.node-group').remove();

    const nodeGroups = svg.selectAll<SVGGElement, BubbleNode>('.node-group')
      .data(nodes)
      .enter()
      .append('g')
      .attr('class', 'node-group')
      .style('cursor', 'grab')
      .on('dblclick', (event, d: BubbleNode) => {
        const task = tasks.find(t => t.id === d.id);
        if (task) onTaskClick(task);
      });

    // Add a transparent circle for better mouse hit detection
    nodeGroups.append('circle')
      .attr('r', (d: BubbleNode) => d.radius)
      .attr('fill', 'transparent')
      .attr('stroke', 'none');

    nodeGroups.append('foreignObject')
      .attr('x', (d: BubbleNode) => -d.radius - 40)
      .attr('y', (d: BubbleNode) => -d.radius - 40)
      .attr('width', (d: BubbleNode) => d.radius * 2 + 80)
      .attr('height', (d: BubbleNode) => d.radius * 2 + 80)
      .style('pointer-events', 'none') // Ensure physics engine sees through to the SVG/Container
      .append('xhtml:div')
      .attr('class', 'w-full h-full flex items-center justify-center p-4 pointer-events-none')
      .html((d: BubbleNode) => {
        const isActive = d.priority === 'high';
        // Increase font sizes for better readability
        const fontSize = d.radius > 80 ? '20px' : d.radius > 50 ? '16px' : '13px';
        const padding = d.radius > 80 ? '20px' : d.radius > 50 ? '12px' : '8px';
        
        return `
          <div class="bubble-element bubble-glass relative transition-all duration-300" 
               style="width: ${d.radius * 2}px; height: ${d.radius * 2}px; border-color: rgba(255, 255, 255, ${isActive ? '0.4' : '0.1'}); border-radius: 50%; display: flex; align-items: center; justify-center; overflow: hidden;">
            ${isActive ? '<div class="absolute inset-[-20%] rounded-full opacity-40 blur-2xl animate-pulse" style="background: radial-gradient(circle, rgba(255,255,255,0.5) 0%, transparent 70%); z-index: -1;"></div>' : ''}
            <div class="relative z-10 text-center w-full" style="padding: ${padding}">
              <div style="font-size: ${fontSize}; font-family: var(--font-sans); font-weight: 500; color: #FFF; line-height: 1.3; -webkit-line-clamp: 3; display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; text-shadow: 0 1px 8px rgba(0,0,0,0.2);">
                ${d.title}
              </div>
            </div>
          </div>
        `;
      });

    let rafId: number;
    const tick = () => {
      nodeGroups.each(function(d: BubbleNode) {
        const { position, angle, velocity } = d.body;
        
        // Movement-aligned Squash & Stretch
        const speed = Math.sqrt(velocity.x**2 + velocity.y**2);
        // Distortion factor based on speed
        const dragDistortion = Math.min(speed * 0.008, 0.25);
        // Angle of current movement
        const moveAngle = speed > 0.1 ? Math.atan2(velocity.y, velocity.x) * (180 / Math.PI) : 0;
        
        // Scale recovery from collisions
        d.scaleX += (1 - d.scaleX) * 0.1;
        d.scaleY += (1 - d.scaleY) * 0.1;

        // Apply transformation: 
        // 1. Move to position
        // 2. Rotate to align X-axis with movement direction
        // 3. Stretch X (along movement), Squash Y (perpendicular)
        // 4. Rotate back to keep text upright (+ add body's natural angle)
        d3.select(this).attr('transform', 
          `translate(${position.x},${position.y}) 
           rotate(${moveAngle}) 
           scale(${d.scaleX + dragDistortion}, ${d.scaleY - dragDistortion}) 
           rotate(${-moveAngle + angle * (180/Math.PI)})`
        );
      });
      rafId = requestAnimationFrame(tick);
    };
    tick();

    return () => cancelAnimationFrame(rafId);
  }, [nodes, tasks]);

  return (
    <div 
      ref={containerRef} 
      className="group w-full h-full relative overflow-hidden bg-black/20 rounded-[2rem] border border-white/5 shadow-inner transition-all duration-700"
    >
      {/* Dynamic Wallpaper Layer */}
      {wallpaper && (
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-all duration-1000 scale-[1.02]"
          style={{ backgroundImage: `url(${wallpaper})` }}
        />
      )}
      
      {/* Decorative Overlay to ensure bubble readability */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] pointer-events-none" />

      {/* Wallpaper Controls (Subtle) */}
      <div className="absolute top-6 right-6 z-20 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleWallpaperUpload} 
          accept="image/*" 
          className="hidden" 
        />
        <button 
          onClick={() => fileInputRef.current?.click()}
          className="p-3 rounded-full bg-white/5 border border-white/10 text-white/40 hover:text-white hover:bg-white/10 transition-all shadow-xl backdrop-blur-md"
          title="自定义壁纸"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
        {wallpaper && (
          <button 
            onClick={() => {
              onWallpaperChange(null);
            }}
            className="p-3 rounded-full bg-white/5 border border-white/10 text-white/40 hover:text-white hover:bg-white/10 transition-all shadow-xl backdrop-blur-md"
            title="移除壁纸"
          >
            <Upload className="w-4 h-4 rotate-180" />
          </button>
        )}
      </div>

      <svg 
        ref={svgRef} 
        width={viewport.width}
        height={viewport.height}
        viewBox={`0 0 ${viewport.width || 1} ${viewport.height || 1}`}
        preserveAspectRatio="none"
        className={cn("relative z-10 transition-opacity duration-500", viewport.width === 0 ? "opacity-0" : "opacity-100")} 
        style={{ touchAction: 'none' }} 
      />
    </div>
  );
};
