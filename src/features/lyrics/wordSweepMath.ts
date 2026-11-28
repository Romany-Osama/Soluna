// Word sweep for Meld's SLIDE style, reimplemented for the DOM (pure, no
// React): a soft left-to-right edge travelling INSIDE each word. Bright
// (white) up to fillProgress x 0.95, a soft edge (0.9 alpha at
// fillProgress, fading to the dim floor by +0.08), dim beyond. Finished
// words stay bright, unsung words stay dim. fillProgress = elapsed /
// wordDuration, 0 -> 1.
//
// The dim floor is 0.55, not Meld's 0.35: it matches Soluna's existing
// `.lyric-word` unsung opacity (App.css). That match is only seamless
// because WordSweep sets the current word's element opacity to 1 while
// the gradient is applied — the gradient is the only dimming, so the dim
// end renders 0.55 (like an unsung word) and the bright end 1.0 (like a
// finished word). Left at the class opacity 0.55, the two would multiply
// and the current word would dip darker than unsung. The sweep is white,
// dim to bright: the bright end is #ffffff (the fullscreen active line's
// colour) and the dim end is white at the floor alpha.
//
// Lines WITH word timings sweep on the real timings. Lines WITHOUT them
// sweep on estimated shares: each word gets len(word) / totalChars of
// the line duration, laid end to end from the line start (the line's
// window is [lineStart, nextLineStart); the last line has no next line,
// so it falls back to LAST_LINE_WORD_MS per word). Both cases go through
// wordTimingsForLine, so there is one sweep mechanism, not two.
import type { LyricLine, LyricWord } from "../../types";

/** Dim floor of the sweep gradient: matches `.lyric-word` opacity. */
export const SWEEP_DIM_FLOOR = 0.55;
/** Fallback window per word for the last line (no next line to bound it). */
export const LAST_LINE_WORD_MS = 500;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Estimated word timings for a line-only payload: split the text into
 * words and give each a share of the line duration by character count.
 * lineEndMs is the start of the next line, or null for the last line.
 * Returns [] for an empty line. The last word ends exactly at lineEndMs.
 */
export function estimateWordTimings(line: LyricLine, lineEndMs: number | null): LyricWord[] {
  const texts = line.text.split(/\s+/).filter(Boolean);
  if (texts.length === 0) return [];
  const totalChars = texts.reduce((sum, text) => sum + text.length, 0);
  if (totalChars === 0) return [];
  let end = lineEndMs;
  if (end === null || end <= line.timeMs) {
    end = line.timeMs + LAST_LINE_WORD_MS * texts.length;
  }
  const duration = end - line.timeMs;
  let cursor = line.timeMs;
  return texts.map((text, index) => {
    const startMs = cursor;
    // The last word ends exactly at the line end (no float drift).
    const endMs = index === texts.length - 1 ? end : cursor + (text.length / totalChars) * duration;
    cursor = endMs;
    return { timeMs: startMs, endMs, text };
  });
}

/**
 * The word timings a line sweeps on: the provider's real timings when
 * the line has them, otherwise the estimated char-count shares.
 */
export function wordTimingsForLine(line: LyricLine, lineEndMs: number | null): LyricWord[] {
  if (line.words && line.words.length > 0) return line.words;
  return estimateWordTimings(line, lineEndMs);
}

/**
 * How far through a word the playhead is, 0-1. 0 before the word starts,
 * 1 once it ends. A zero-length word counts as sung once reached.
 */
export function wordFillProgress(word: LyricWord, positionMs: number): number {
  const duration = word.endMs - word.timeMs;
  if (duration <= 0) return positionMs >= word.timeMs ? 1 : 0;
  if (positionMs <= word.timeMs) return 0;
  if (positionMs >= word.endMs) return 1;
  return (positionMs - word.timeMs) / duration;
}

/**
 * The CSS gradient for the word under the playhead: bright white on the
 * left, fading over a soft edge to the dim floor on the right. Null when
 * the word is unsung (0) or finished (1) — those need no gradient, the
 * `.lyric-word` / `.lyric-word.sung` classes cover them.
 */
export function sweepGradient(fillProgress: number): string | null {
  if (fillProgress <= 0 || fillProgress >= 1) return null;
  const fp = clamp01(fillProgress);
  // Bright plateau ends just before the playhead, then a soft edge down
  // to the dim floor 8% of the word later.
  const brightEnd = fp * 0.95;
  const edgeEnd = Math.min(fp + 0.08, 1);
  const pct = (x: number) => `${Number((x * 100).toFixed(2))}%`;
  return (
    `linear-gradient(90deg, #ffffff 0%, #ffffff ${pct(brightEnd)}, ` +
    `rgba(255, 255, 255, 0.9) ${pct(fp)}, rgba(255, 255, 255, ${SWEEP_DIM_FLOOR}) ${pct(edgeEnd)}, ` +
    `rgba(255, 255, 255, ${SWEEP_DIM_FLOOR}) 100%)`
  );
}
