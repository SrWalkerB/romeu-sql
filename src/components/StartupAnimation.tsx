import { useEffect, useState } from "react";
import catAnimation from "@/assets/cat_animation.png";
import { cn } from "@/lib/utils";

const FRAME_COUNT = 39;
const COLUMNS = 7;
const FRAME_DURATION_MS = 85;
const SCALE = 2;
const FRAME_WIDTH = 116 * SCALE;
const FRAME_HEIGHT = 74 * SCALE;

export function StartupAnimation({ onComplete }: { onComplete: () => void }) {
  const [reducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [frame, setFrame] = useState(reducedMotion ? FRAME_COUNT - 1 : 0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const interval = reducedMotion
      ? undefined
      : window.setInterval(() => {
          setFrame((current) => {
            if (current >= FRAME_COUNT - 1) return current;
            return current + 1;
          });
        }, FRAME_DURATION_MS);
    const leaveAfter = reducedMotion ? 350 : FRAME_DURATION_MS * FRAME_COUNT;
    const leaveTimer = window.setTimeout(() => setLeaving(true), leaveAfter);
    const completeTimer = window.setTimeout(onComplete, leaveAfter + 220);

    return () => {
      if (interval !== undefined) window.clearInterval(interval);
      window.clearTimeout(leaveTimer);
      window.clearTimeout(completeTimer);
    };
  }, [onComplete, reducedMotion]);

  const column = frame % COLUMNS;
  const row = Math.floor(frame / COLUMNS);

  return (
    <div
      role="status"
      aria-label="Starting Romeu SQL"
      className={cn(
        "pointer-events-none fixed bottom-5 right-5 z-[100] transition-opacity duration-200",
        leaving && "opacity-0",
      )}
    >
      <div
        aria-hidden="true"
        style={{
          width: FRAME_WIDTH,
          height: FRAME_HEIGHT,
          backgroundImage: `url(${catAnimation})`,
          backgroundPosition: `${-column * FRAME_WIDTH}px ${-row * FRAME_HEIGHT}px`,
          backgroundSize: `${FRAME_WIDTH * COLUMNS}px auto`,
          imageRendering: "pixelated",
        }}
      />
    </div>
  );
}
