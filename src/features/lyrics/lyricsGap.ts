// Gap math for Meld's IntervalIndicator, reimplemented for the DOM (pure,
// no React): a wavy circular progress ring for the silence between two
// lyric lines.
//
// Meld inserts the indicator after a line when the gap to the next line is
// > 4000ms and shows it only while the playhead is inside
// [gapStart, gapEnd - 650ms]; progress is the playhead's position through
// the gap, clamped 0-1, and reaches 1.0 exactly at gapEnd - 650ms (the
// indicator receives gapEnd - 650ms as its end). The ring is two separate
// pieces that never touch: a wavy coloured arc that starts as a short dash
// at 12 o'clock and grows clockwise, and a dim track that is only the
// remaining part (a perfect circle, slightly thinner, rounded ends), with
// a constant gap at both junctions. At 0% the ring is a full dim circle;
// at 100% the dim piece is gone and the arc closes into a full ring, then
// goes smooth (the wave amplitude eases to 0 over the last 10% of fill).
// The wave is r(θ) = R + A·sin(10θ + φ): 10 whole waves so the track is
// seamless at the join, and φ travels one wavelength per second of
// playback (frozen on pause). The arc and track are always sampled at the
// same fixed 1° angles, so the wave crests never crawl between frames —
// only the phase travels.
import type { LyricLine } from "../../types";

export const GAP_RING_MIN_GAP_MS = 4000;
export const GAP_RING_TAIL_MS = 650;
export const GAP_RING_HOLD_MS = 200;
export const GAP_RING_FADE_MS = 200;
export const GAP_RING_RADIUS = 15;
export const GAP_RING_WAVES = 10;
export const GAP_RING_AMPLITUDE = 1;
export const GAP_RING_STROKE = 4;
export const GAP_RING_TRACK_STROKE = 3.5;
export const GAP_RING_SIZE = 36;
export const GAP_RING_CENTRE = 18; // viewBox "-2 -2 40 40"
export const GAP_RING_GAP_DEGREES = 20;
export const GAP_RING_ROW_HEIGHT = 72; // Meld's 72dp row, in px

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smoothstep(u: number): number {
  const t = Math.min(1, Math.max(0, u));
  return t * t * (3 - 2 * t);
}

export type LyricsGap = {
  /** Index of the line the gap follows. */
  index: number;
  gapStartMs: number;
  gapEndMs: number;
  /** Playhead position through the fill, 0-1 (1 once the fill is done). */
  progress: number;
};

/**
 * The silence after one line, if it qualifies for the ring. Meld's rule:
 * the gap starts at the current line's LAST WORD end, and a line without
 * word timings gets no ring at all — a wordless line cannot prove the
 * singing stopped, so showing a ring from its start would put the ring
 * under a line that may still be sung. The gap ends at the next line's
 * start; it only qualifies when it is > 4000ms. The ring stays mounted
 * while the playhead is inside [gapStart, gapEnd - 650ms + 400ms] so it
 * can hold at 100% for ~200ms and fade out over ~200ms instead of
 * vanishing the instant it fills.
 */
export function findLyricsGap(lines: LyricLine[], positionMs: number): LyricsGap | null {
  for (let i = 0; i < lines.length - 1; i++) {
    const words = lines[i].words ?? [];
    if (words.length === 0) continue;
    const gapStartMs = words[words.length - 1].endMs;
    const gapEndMs = lines[i + 1].timeMs;
    if (gapEndMs - gapStartMs <= GAP_RING_MIN_GAP_MS) continue;
    const visibleEndMs = gapEndMs - GAP_RING_TAIL_MS + GAP_RING_HOLD_MS + GAP_RING_FADE_MS;
    if (positionMs < gapStartMs || positionMs > visibleEndMs) continue;
    const fillEndMs = gapEndMs - GAP_RING_TAIL_MS;
    return {
      index: i,
      gapStartMs,
      gapEndMs,
      progress: clamp01((positionMs - gapStartMs) / (fillEndMs - gapStartMs)),
    };
  }
  return null;
}

/**
 * Wave amplitude factor: full strength while filling, easing to 0 over
 * the last 10% of the fill (progress 0.9 -> 1.0) so the ring is a perfect
 * smooth circle again at full fill.
 */
export function waveAmplitudeFactor(progress: number): number {
  if (progress < 0.9) return 1;
  return 1 - smoothstep((progress - 0.9) / 0.1);
}

export type GapRingPhase = "filling" | "holding" | "fading" | "gone";

export type GapRingState = {
  phase: GapRingPhase;
  /** Fill progress 0-1 (1 once the fill is done, through hold and fade). */
  fillProgress: number;
  /** Fade progress 0-1 (0 except while fading out). */
  fadeProgress: number;
  /** Wave phase in radians: 1 wavelength per second of playback, so the
   * crests travel while playing and freeze on pause (it is a function of
   * playback position, not wall-clock time). */
  wavePhase: number;
  /** Wave amplitude factor 0-1 (the taper over the last 10% of fill). */
  amplitudeFactor: number;
};

/**
 * The ring's state at a playhead position, from the audio clock. The fill
 * reaches 100% at gapEnd - 650ms; then the bright full circle holds
 * ~200ms, then fades back to dim and out over ~200ms. The next line
 * starts 650ms after 100%.
 */
export function gapRingState(positionMs: number, gapStartMs: number, gapEndMs: number): GapRingState {
  const fillEndMs = gapEndMs - GAP_RING_TAIL_MS;
  const fillProgress = clamp01((positionMs - gapStartMs) / (fillEndMs - gapStartMs));
  const wavePhase = 2 * Math.PI * ((positionMs - gapStartMs) / 1000);
  const amplitudeFactor = waveAmplitudeFactor(fillProgress);
  if (positionMs <= fillEndMs) {
    return { phase: "filling", fillProgress, fadeProgress: 0, wavePhase, amplitudeFactor };
  }
  if (positionMs <= fillEndMs + GAP_RING_HOLD_MS) {
    return { phase: "holding", fillProgress: 1, fadeProgress: 0, wavePhase, amplitudeFactor };
  }
  if (positionMs <= fillEndMs + GAP_RING_HOLD_MS + GAP_RING_FADE_MS) {
    return {
      phase: "fading",
      fillProgress: 1,
      fadeProgress: (positionMs - fillEndMs - GAP_RING_HOLD_MS) / GAP_RING_FADE_MS,
      wavePhase,
      amplitudeFactor,
    };
  }
  return { phase: "gone", fillProgress: 1, fadeProgress: 1, wavePhase, amplitudeFactor };
}

function pointOnRing(angleDeg: number, radius: number): { x: number; y: number } {
  const a = (angleDeg * Math.PI) / 180 - Math.PI / 2; // 0 deg = 12 o'clock, clockwise
  return {
    x: GAP_RING_CENTRE + radius * Math.cos(a),
    y: GAP_RING_CENTRE + radius * Math.sin(a),
  };
}

function fmt(n: number): string {
  return n.toFixed(2);
}

/**
 * The coloured arc: from 12 o'clock clockwise to progress * 360 deg,
 * wavy (r = R + A * amplitudeFactor * sin(10θ + phase)). The wave is
 * always evaluated at the same fixed 1 deg sample angles, so the crests
 * never crawl between frames — only the phase travels. At progress 1 the
 * amplitude factor is 0, so the arc is a perfect circle and closes with Z.
 */
export function wavyArcPath(progress: number, phase: number, amplitudeFactor: number): string {
  const fraction = clamp01(progress);
  if (fraction <= 0) {
    const p = pointOnRing(0, GAP_RING_RADIUS + GAP_RING_AMPLITUDE * amplitudeFactor * Math.sin(phase));
    return `M${fmt(p.x)} ${fmt(p.y)}`;
  }
  const endDeg = fraction * 360;
  const steps = Math.floor(endDeg);
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const theta = (i * Math.PI) / 180;
    const r = GAP_RING_RADIUS + GAP_RING_AMPLITUDE * amplitudeFactor * Math.sin(GAP_RING_WAVES * theta + phase);
    const p = pointOnRing(i, r);
    d += (i === 0 ? "M" : "L") + fmt(p.x) + " " + fmt(p.y);
  }
  if (endDeg > steps) {
    const theta = (endDeg * Math.PI) / 180;
    const r = GAP_RING_RADIUS + GAP_RING_AMPLITUDE * amplitudeFactor * Math.sin(GAP_RING_WAVES * theta + phase);
    const p = pointOnRing(endDeg, r);
    d += "L" + fmt(p.x) + " " + fmt(p.y);
  }
  if (fraction >= 1) d += "Z";
  return d;
}

/**
 * The dim track: ONLY the remaining part — from (arc end + gap) clockwise
 * to (360 - gap) — a perfect circle, no wave. At 0% (no arc yet) it is the
 * full circle. Empty once the arc plus the two gaps fill the circle.
 */
export function trackArcPath(progress: number): string {
  const fraction = clamp01(progress);
  const startDeg = fraction <= 0 ? 0 : fraction * 360 + GAP_RING_GAP_DEGREES;
  const endDeg = fraction <= 0 ? 360 : 360 - GAP_RING_GAP_DEGREES;
  if (endDeg <= startDeg) return "";
  const steps = Math.floor(endDeg - startDeg);
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const p = pointOnRing(startDeg + i, GAP_RING_RADIUS);
    d += (i === 0 ? "M" : "L") + fmt(p.x) + " " + fmt(p.y);
  }
  if (endDeg > startDeg + steps) {
    const p = pointOnRing(endDeg, GAP_RING_RADIUS);
    d += "L" + fmt(p.x) + " " + fmt(p.y);
  }
  if (fraction <= 0) d += "Z";
  return d;
}
