"use client";

import { useRef } from "react";

/**
 * An audio player for a voice note. Recordings made with MediaRecorder (WebM) don't say how long
 * they are, so Chrome shows no length and can't seek. Asking for a time far past the end makes it
 * work the length out; then it goes back to the start.
 */
export function VoiceAudio({ src, autoPlay }: { src: string; autoPlay?: boolean }) {
  const fixing = useRef(false);
  return (
    <audio
      src={src}
      controls
      autoPlay={autoPlay}
      preload="metadata"
      className="w-full"
      onLoadedMetadata={(e) => {
        const a = e.currentTarget;
        if (a.duration === Infinity || Number.isNaN(a.duration)) {
          fixing.current = true;
          a.currentTime = 1e7;
        }
      }}
      onDurationChange={(e) => {
        const a = e.currentTarget;
        if (fixing.current && Number.isFinite(a.duration)) {
          fixing.current = false;
          a.currentTime = 0;
        }
      }}
    />
  );
}
