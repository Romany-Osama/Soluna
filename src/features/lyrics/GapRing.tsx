// Gap ring (Meld's IntervalIndicator, reimplemented for the DOM): the
// wavy circular progress ring itself. The gap math lives in lyricsGap.ts
// (pure functions, no React) so this file only owns the animation loop
// and the DOM writes.
//
// The ring is two separate pieces that never touch: a wavy coloured arc
// that grows clockwise from 12 o'clock, over a dim track that is only
// the remaining part of the circle. The fill is driven by
// requestAnimationFrame reading the audio element's currentTime directly
// — not by React state — so it animates at the display rate instead of
// stepping at the ~4 Hz timeupdate rate, and the wave phase travels one
// wavelength per second of playback (frozen on pause). DOM writes are
// skipped when the computed state is unchanged, so a paused ring costs
// nothing.
import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import {
  GAP_RING_ROW_HEIGHT,
  GAP_RING_SIZE,
  GAP_RING_STROKE,
  GAP_RING_TRACK_STROKE,
  gapRingState,
  trackArcPath,
  wavyArcPath,
} from "./lyricsGap";

const ARC_RGB = [170, 179, 242]; // #aab3f2 (Soluna's UI accent)
const TRACK_RGB = [238, 240, 255];
const TRACK_ALPHA = 0.35;

function mix(a: number[], b: number[], t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function GapRing({
  gapStartMs,
  gapEndMs,
  audioRef,
  playbackSeconds,
}: {
  gapStartMs: number;
  gapEndMs: number;
  audioRef: RefObject<HTMLAudioElement | null>;
  /** Fallback position when the audio element is not mounted (tests). */
  playbackSeconds: number;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const arcRef = useRef<SVGPathElement | null>(null);
  const trackRef = useRef<SVGPathElement | null>(null);
  const latestRef = useRef({ gapStartMs, gapEndMs, audioRef, playbackSeconds });

  useEffect(() => {
    latestRef.current = { gapStartMs, gapEndMs, audioRef, playbackSeconds };
  });

  useEffect(() => {
    const mountedAt = performance.now();
    let raf = 0;
    let lastKey = "";
    let lastRowKey = "";

    function update() {
      const { audioRef: ref, playbackSeconds: fallbackSeconds } = latestRef.current;
      const positionMs = (ref.current?.currentTime ?? fallbackSeconds) * 1000;
      const state = gapRingState(positionMs, gapStartMs, gapEndMs);
      const arc = arcRef.current;
      const track = trackRef.current;
      const svg = svgRef.current;
      if (arc && track && svg) {
        // Skip DOM writes when nothing changed (a paused ring is frozen).
        const key = [
          state.fillProgress.toFixed(3),
          state.fadeProgress.toFixed(3),
          state.wavePhase.toFixed(3),
          state.amplitudeFactor.toFixed(3),
        ].join("|");
        if (key !== lastKey) {
          lastKey = key;
          arc.setAttribute("d", wavyArcPath(state.fillProgress, state.wavePhase, state.amplitudeFactor));
          track.setAttribute("d", trackArcPath(state.fillProgress));
          svg.setAttribute("data-fill", state.fillProgress.toFixed(2));
          svg.setAttribute("data-phase", state.phase);
          arc.setAttribute(
            "stroke",
            state.phase === "fading" ? mix(ARC_RGB, TRACK_RGB, state.fadeProgress) : "#aab3f2",
          );
        }
      }
      const row = rowRef.current;
      if (row) {
        // Entrance: height + opacity 0 -> 1 over 200ms from mount.
        // Exit: collapse + fade as the audio position fades out.
        const entrance = Math.min(1, (performance.now() - mountedAt) / 200);
        const exit = state.phase === "fading" ? 1 - state.fadeProgress : state.phase === "gone" ? 0 : 1;
        const height = GAP_RING_ROW_HEIGHT * entrance * exit;
        const opacity = entrance * exit;
        const rowKey = `${height.toFixed(1)}|${opacity.toFixed(2)}`;
        if (rowKey !== lastRowKey) {
          lastRowKey = rowKey;
          row.style.height = `${height.toFixed(1)}px`;
          row.style.opacity = opacity.toFixed(2);
        }
      }
      // Keep the loop running while mounted: the parent unmounts once the
      // playhead leaves the gap, and a seek back into the gap must pick
      // the fill up again. When paused the state key is unchanged, so the
      // loop costs only a few reads per frame and no DOM writes.
      raf = requestAnimationFrame(update);
    }

    update();
    return () => cancelAnimationFrame(raf);
  }, [gapStartMs, gapEndMs, audioRef]);

  return (
    <div ref={rowRef} className="lyrics-gap-row" style={{ height: 0, opacity: 0 }}>
      <svg
        ref={svgRef}
        width={GAP_RING_SIZE}
        height={GAP_RING_SIZE}
        viewBox="-2 -2 40 40"
        data-fill="0.00"
        data-phase="filling"
        aria-hidden="true"
      >
        <path
          ref={trackRef}
          d=""
          fill="none"
          stroke={`rgba(${TRACK_RGB[0]}, ${TRACK_RGB[1]}, ${TRACK_RGB[2]}, ${TRACK_ALPHA})`}
          strokeWidth={GAP_RING_TRACK_STROKE}
          strokeLinecap="round"
        />
        <path ref={arcRef} d="" fill="none" stroke="#aab3f2" strokeWidth={GAP_RING_STROKE} strokeLinecap="round" />
      </svg>
    </div>
  );
}
