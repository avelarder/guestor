"use client";

import { useEffect, useRef } from "react";

// Native HLS (Safari/iOS) first: when the browser can play HLS itself the
// src is set on mount (preload="none" still prevents any fetch until play).
// hls.js is only fetched on the first play intent on other browsers, so it
// stays out of the initial guest bundle.
export function HlsVideo({
  src,
  poster,
  label,
}: {
  src: string;
  poster: string;
  label: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<{ destroy: () => void } | null>(null);
  const loadingRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (video?.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
    }
    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [src]);

  const ensureSource = async () => {
    const video = videoRef.current;
    if (!video || video.src || hlsRef.current || loadingRef.current) return;
    loadingRef.current = true;
    try {
      const { default: Hls } = await import("hls.js/light");
      if (!Hls.isSupported()) return;
      const hls = new Hls();
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      await video.play().catch(() => {});
    } finally {
      loadingRef.current = false;
    }
  };

  return (
    <video
      ref={videoRef}
      controls
      playsInline
      preload="none"
      poster={poster}
      aria-label={label}
      className="aspect-video w-full rounded-lg bg-black object-cover"
      onPlay={() => {
        void ensureSource();
      }}
      onClick={() => {
        void ensureSource();
      }}
    />
  );
}
