import { useEffect, type RefObject } from "react";

// Keep --soluna-topbar-height in sync with the real header height: the
// expanded-player overlay (and its blur) starts at that variable, and the
// header is 72px on desktop but 128px at narrow widths, so a fixed value
// strands a band of un-blurred page whenever the header changes (blur strip).
// Measure at runtime and re-measure on resize; the CSS value is only the
// pre-JS first-paint fallback.
export function useTopbarHeight(topbarRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const header = topbarRef.current;
    if (!header) return;
    const syncTopbarHeight = () => {
      const height = header.getBoundingClientRect().height;
      if (height > 0) document.documentElement.style.setProperty("--soluna-topbar-height", `${height}px`);
    };
    syncTopbarHeight();
    // jsdom has no ResizeObserver; the window resize listener still covers
    // breakpoint changes there, and the CSS fallback covers first paint.
    const observer =
      typeof globalThis.ResizeObserver === "undefined" ? null : new globalThis.ResizeObserver(syncTopbarHeight);
    observer?.observe(header);
    window.addEventListener("resize", syncTopbarHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", syncTopbarHeight);
      document.documentElement.style.removeProperty("--soluna-topbar-height");
    };
  }, [topbarRef]);
}
