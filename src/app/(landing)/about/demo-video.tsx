"use client";

import { useEffect, useRef } from "react";

/*
 * Plays the demo loop only while it is on screen, and never by itself for
 * people who ask for reduced motion: they get the poster. Controls are always
 * there, so anyone can pause the loop.
 */
export function DemoVideo() {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (query.matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void element.play().catch(() => {});
      else element.pause();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={video}
      className="block h-auto w-full bg-well"
      width={960}
      height={600}
      poster="/demo/agent-edit-demo-poster.jpg"
      muted
      loop
      playsInline
      preload="none"
      controls
      aria-label="Recording: a person types at the end of a note in Vim while Claude Code replaces the Testing section. The agent's lines are highlighted and a notice says Claude Code edited this note."
    >
      <source src="/demo/agent-edit-demo.mp4" type="video/mp4" />
    </video>
  );
}
