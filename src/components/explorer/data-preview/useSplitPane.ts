import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

/** Two side-by-side panes with a draggable divider. `percent` is the width of the first one. */
export function useSplitPane(initialPercent: number) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [percent, setPercent] = useState(initialPercent);
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    if (!resizing) return;

    const handlePointerMove = (event: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const next = ((event.clientX - rect.left) / rect.width) * 100;
      setPercent(Math.min(72, Math.max(28, next)));
    };

    const stopResize = () => setResizing(false);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResize, { once: true });

    return () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResize);
    };
  }, [resizing]);

  const startResize = (event: ReactPointerEvent) => {
    event.preventDefault();
    setResizing(true);
  };

  return { containerRef, percent, resizing, startResize };
}
