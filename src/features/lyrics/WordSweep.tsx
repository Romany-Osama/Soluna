// Word sweep (Meld's SLIDE style, reimplemented for the DOM): the active
// lyric line's words light up left to right with a soft edge travelling
// inside each word. Lines WITH word timings sweep on the real timings;
// lines WITHOUT them sweep on estimated char-count shares (see
// wordSweepMath.ts), so both cases share one mechanism. The sweep is white,
// dim to bright; finished words stay bright, unsung words stay dim.
//
// The sweep runs on requestAnimationFrame reading the audio element's
// currentTime directly — not on React state — so it moves at the display
// rate instead of stepping at the ~4 Hz timeupdate rate, and it freezes
// on pause. DOM writes are skipped when the computed state is unchanged,
// so a paused line costs nothing. The gradient is written as an inline
// background with background-clip: text. The current word's opacity is
// also set inline to 1 — the `.lyric-word` class dims unsung words to
// 0.55, which would otherwise multiply the gradient's alpha and
// double-dim the word under the playhead. The `.lyric-word` /
// `.lyric-word.sung` classes only mark unsung / finished words.
import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { LyricLine } from "../../types";
import { sweepGradient, wordFillProgress, wordTimingsForLine } from "./wordSweepMath";

function applySweep(el: HTMLSpanElement, fill: number) {
  const gradient = sweepGradient(fill);
  if (gradient === null) {
    clearSweep(el);
    return;
  }
  el.style.setProperty("background-image", gradient);
  el.style.setProperty("background-clip", "text");
  el.style.setProperty("-webkit-background-clip", "text");
  el.style.setProperty("color", "transparent");
  // The `.lyric-word` class dims unsung words to opacity 0.55, and CSS
  // opacity multiplies the gradient's alpha — left alone, the current
  // word would render dimmer than an unsung word (bright end 0.55, dim
  // end 0.30) and only jump to bright when finished. The element itself
  // must render at full opacity while the sweep is applied, so the
  // gradient is the only dimming: bright end 1.0, dim end 0.55.
  el.style.setProperty("opacity", "1");
}

function clearSweep(el: HTMLSpanElement) {
  el.style.removeProperty("background-image");
  el.style.removeProperty("background-clip");
  el.style.removeProperty("-webkit-background-clip");
  el.style.removeProperty("color");
  // Hand the opacity back to the class: `.lyric-word.sung` is 1 for a
  // finished word, `.lyric-word` is 0.55 for an unsung one.
  el.style.removeProperty("opacity");
}

export function WordSweep({
  line,
  lineEndMs,
  audioRef,
  playbackSeconds,
}: {
  line: LyricLine;
  /** Start of the next line, or null for the last line (see wordSweepMath.ts). */
  lineEndMs: number | null;
  audioRef: RefObject<HTMLAudioElement | null>;
  /** Fallback position when the audio element is not mounted (tests). */
  playbackSeconds: number;
}) {
  const words = wordTimingsForLine(line, lineEndMs);
  const spanRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const latestRef = useRef({ line, lineEndMs, audioRef, playbackSeconds });

  useEffect(() => {
    latestRef.current = { line, lineEndMs, audioRef, playbackSeconds };
  });

  useEffect(() => {
    let raf = 0;
    let lastKey = "";

    function update() {
      const { line: cur, lineEndMs: end, audioRef: ref, playbackSeconds: fallback } = latestRef.current;
      const positionMs = (ref.current?.currentTime ?? fallback) * 1000;
      const timings = wordTimingsForLine(cur, end);
      // Each word's state at this position: finished (sung), under the
      // playhead (current, with a fill), or not yet sung.
      const states = timings.map((word) => {
        const fill = wordFillProgress(word, positionMs);
        return fill >= 1 ? "sung" : fill > 0 ? "current" : "unsung";
      });
      const currentIndex = states.indexOf("current");
      const fill = currentIndex >= 0 ? wordFillProgress(timings[currentIndex], positionMs) : 0;
      // Skip DOM writes when nothing changed (a paused line is frozen).
      const key = `${states.join(",")}|${fill.toFixed(3)}`;
      if (key !== lastKey) {
        lastKey = key;
        for (let i = 0; i < timings.length; i++) {
          const el = spanRefs.current[i];
          if (!el) continue;
          if (states[i] === "sung") {
            el.classList.add("sung");
            clearSweep(el);
          } else if (states[i] === "current") {
            el.classList.remove("sung");
            applySweep(el, fill);
          } else {
            el.classList.remove("sung");
            clearSweep(el);
          }
        }
      }
      // Keep the loop running while mounted: the parent unmounts once the
      // line is no longer active, and a seek back must pick the sweep up
      // again. When paused the state key is unchanged, so the loop costs
      // only a few reads per frame and no DOM writes.
      raf = requestAnimationFrame(update);
    }

    update();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <span className="lyric-words">
      {words.map((word, wordIndex) => (
        <span key={`${word.timeMs}-${wordIndex}`}>
          {wordIndex > 0 ? " " : null}
          <span
            ref={(el) => {
              spanRefs.current[wordIndex] = el;
            }}
            className="lyric-word"
          >
            {word.text}
          </span>
        </span>
      ))}
    </span>
  );
}
