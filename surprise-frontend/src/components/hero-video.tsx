"use client";

import { useEffect, useRef } from "react";

/** Adds the background video after the page has loaded, and skips it for reduced motion or data saving. */
export function HeroVideo({ src }: { src: string }) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!element || connection?.saveData || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Browsers that cannot play the stream keep showing the hero behind it.
    if (new URL(src, location.href).pathname.endsWith(".m3u8") && !element.canPlayType("application/vnd.apple.mpegurl")) return;
    const start = () => {
      element.src = src;
      element.play().catch(() => {});
    };
    if (document.readyState === "complete") {
      start();
      return;
    }
    window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, [src]);

  return <video ref={video} muted loop playsInline preload="none" aria-hidden className="absolute inset-0 size-full object-cover" />;
}
