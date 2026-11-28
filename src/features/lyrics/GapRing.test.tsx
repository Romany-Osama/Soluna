// @vitest-environment jsdom
// Gap ring (Meld's IntervalIndicator, reimplemented for the DOM): a wavy
// circular progress ring in the silence between two lyric lines. The gap
// math is pure, so it is tested here without layout; the ring itself is
// also proven by the mocked-render probe.
import { describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { render } from "@testing-library/react";
import {
  GAP_RING_FADE_MS,
  GAP_RING_HOLD_MS,
  GAP_RING_TAIL_MS,
  findLyricsGap,
  gapRingState,
  trackArcPath,
  waveAmplitudeFactor,
  wavyArcPath,
} from "./lyricsGap";
import { GapRing } from "./GapRing";
import type { LyricLine } from "../../types";

function line(timeMs: number, wordEnds: number[]): LyricLine {
  return {
    timeMs,
    text: `line at ${timeMs}`,
    words: wordEnds.map((endMs, i) => ({ timeMs: endMs - 500, endMs, text: `w${i}` })),
  };
}

// The mock's Viva La Vida lines: a 10s gap (12s -> 22s) after line 2, whose
// last word ends at 12000ms.
const gapLines: LyricLine[] = [
  line(0, [3600]),
  line(4000, [8500]),
  line(8000, [12000]),
  line(22000, [26000]),
  line(26000, [29500]),
  line(29000, [31800]),
];

function angleDeg(x: number, y: number): number {
  // 0 deg = 12 o'clock, clockwise, from a point on the ring.
  return ((Math.atan2(y - 18, x - 18) * 180) / Math.PI + 90 + 360) % 360;
}

function parsePath(d: string): [number, number][] {
  return d
    .replace(/Z$/, "")
    .split(/[ML]/)
    .filter(Boolean)
    .map((p) => {
      const [x, y] = p.split(" ").map(Number);
      return [x, y] as [number, number];
    });
}

describe("findLyricsGap", () => {
  it("finds the gap after the last sung line, with Meld's window", () => {
    const gap = findLyricsGap(gapLines, 17000);
    expect(gap).not.toBeNull();
    expect(gap?.index).toBe(2);
    // Gap start is the last word's end (12000), not the line start (8000):
    // the ring fills through the silence, not while the line is sung.
    expect(gap?.gapStartMs).toBe(12000);
    expect(gap?.gapEndMs).toBe(22000);
    // Fill reaches 1.0 at gapEnd - 650ms, so at 17s it is 5000/9350.
    expect(gap?.progress).toBeCloseTo(5000 / 9350, 4);
  });

  it("returns null before the gap starts", () => {
    expect(findLyricsGap(gapLines, 10000)).toBeNull();
    expect(findLyricsGap(gapLines, 11999)).toBeNull();
  });

  it("returns the gap at its start, at 0% fill", () => {
    const gap = findLyricsGap(gapLines, 12000);
    expect(gap).not.toBeNull();
    expect(gap?.progress).toBe(0);
  });

  it("keeps the gap through the hold and fade, then hides it", () => {
    // Fill ends at gapEnd - 650ms = 21350; the bright full circle holds
    // 200ms, then fades out over 200ms, so the gap stays mounted until
    // 21750 and is gone 1ms later.
    const fillEndMs = 22000 - GAP_RING_TAIL_MS;
    expect(findLyricsGap(gapLines, fillEndMs)).not.toBeNull();
    expect(findLyricsGap(gapLines, fillEndMs + GAP_RING_HOLD_MS)).not.toBeNull();
    expect(findLyricsGap(gapLines, fillEndMs + GAP_RING_HOLD_MS + GAP_RING_FADE_MS)).not.toBeNull();
    expect(findLyricsGap(gapLines, fillEndMs + GAP_RING_HOLD_MS + GAP_RING_FADE_MS + 1)).toBeNull();
    expect(findLyricsGap(gapLines, 22000)).toBeNull();
  });

  it("returns null when the gap is 4000ms or less", () => {
    // Word-timed lines, so the gap is measured from the last word's end
    // and the null comes from the gap being too short, not from a missing
    // word timing.
    const short: LyricLine[] = [line(0, [500]), line(3000, [3500])];
    expect(findLyricsGap(short, 2000)).toBeNull();
    // Exactly 4000ms is not a gap: Meld requires gap > 4000.
    const exact: LyricLine[] = [line(0, [500]), line(4500, [5000])];
    expect(findLyricsGap(exact, 2000)).toBeNull();
  });

  it("finds a 4001ms gap", () => {
    const justOver: LyricLine[] = [line(0, [500]), line(4501, [5001])];
    const gap = findLyricsGap(justOver, 2000);
    expect(gap).not.toBeNull();
    expect(gap?.gapStartMs).toBe(500);
    expect(gap?.gapEndMs).toBe(4501);
  });

  it("gives no ring for a wordless line followed by a >4s gap", () => {
    // Meld's rule: without word timings a line cannot prove the singing
    // stopped, so it gets no ring at all — the old code fell back to the
    // line's own start and showed the ring while the line was still sung.
    const wordless: LyricLine[] = [
      { timeMs: 8000, text: "a" },
      { timeMs: 22000, text: "b" },
    ];
    expect(findLyricsGap(wordless, 12000)).toBeNull();
    expect(findLyricsGap(wordless, 15000)).toBeNull();
    // The same gap WITH word timings does get a ring.
    const worded: LyricLine[] = [line(8000, [12000]), line(22000, [26000])];
    const gap = findLyricsGap(worded, 15000);
    expect(gap).not.toBeNull();
    expect(gap?.gapStartMs).toBe(12000);
    expect(gap?.gapEndMs).toBe(22000);
  });

  it("returns null after the last line", () => {
    expect(findLyricsGap(gapLines, 30000)).toBeNull();
  });

  it("returns the gap that contains the position when there are several", () => {
    const two: LyricLine[] = [line(0, [1000]), line(8000, [9000]), line(20000, [21000]), line(30000, [31000])];
    // Gap 1: 1000 -> 8000. Gap 2: 9000 -> 20000. Gap 3: 21000 -> 30000.
    expect(findLyricsGap(two, 5000)?.index).toBe(0);
    expect(findLyricsGap(two, 15000)?.index).toBe(1);
    expect(findLyricsGap(two, 25000)?.index).toBe(2);
  });
});

describe("waveAmplitudeFactor", () => {
  it("is full strength while filling and eases to 0 over the last 10%", () => {
    expect(waveAmplitudeFactor(0)).toBe(1);
    expect(waveAmplitudeFactor(0.5)).toBe(1);
    expect(waveAmplitudeFactor(0.89)).toBe(1);
    expect(waveAmplitudeFactor(0.9)).toBe(1);
    expect(waveAmplitudeFactor(0.95)).toBeCloseTo(0.5, 6);
    expect(waveAmplitudeFactor(1)).toBe(0);
  });
});

describe("wavyArcPath", () => {
  it("starts at 12 o'clock with no progress", () => {
    expect(wavyArcPath(0, 0, 1)).toBe("M18.00 3.00");
  });

  it("ends at the bottom of the circle at 50%", () => {
    const [x, y] = parsePath(wavyArcPath(0.5, 0, 1)).pop()!;
    expect(x).toBeCloseTo(18);
    expect(y).toBeCloseTo(33);
  });

  it("closes seamlessly at 100% with no wave: first point equals last point", () => {
    const d = wavyArcPath(1, 0, 0);
    expect(d.endsWith("Z")).toBe(true);
    const points = parsePath(d);
    expect(points.length).toBe(361);
    expect(points[0]).toEqual(points[points.length - 1]);
  });

  it("samples the wave at the same fixed angles at every progress", () => {
    // The old path rebuilt with a different point count per progress, so
    // the crests crawled between frames (gear look). Here the point at
    // 45 deg is identical whether the arc is 25% or 50% filled.
    const quarter = parsePath(wavyArcPath(0.25, 0, 1));
    const half = parsePath(wavyArcPath(0.5, 0, 1));
    expect(quarter[45]).toEqual(half[45]);
    expect(quarter[45][0]).toBeCloseTo(29.31);
    expect(quarter[45][1]).toBeCloseTo(6.69);
  });

  it("keeps every point on the ripple radius, 15px +/- 1px", () => {
    for (const progress of [0.25, 0.5, 0.75, 1]) {
      for (const [x, y] of parsePath(wavyArcPath(progress, 0, 1))) {
        const r = Math.hypot(x - 18, y - 18);
        expect(r).toBeGreaterThanOrEqual(13.99);
        expect(r).toBeLessThanOrEqual(16.01);
      }
    }
  });

  it("is a perfect circle at 100% once the taper has flattened the wave", () => {
    // Coordinates are rounded to 2 decimals, so the radius reads
    // 15 +/- ~0.01; precision 1 (tolerance 0.05) is the honest check.
    for (const [x, y] of parsePath(wavyArcPath(1, 0, 0))) {
      expect(Math.hypot(x - 18, y - 18)).toBeCloseTo(15, 1);
    }
  });

  it("clamps progress to 0..1", () => {
    expect(wavyArcPath(-1, 0, 1)).toBe(wavyArcPath(0, 0, 1));
    expect(wavyArcPath(2, 0, 1)).toBe(wavyArcPath(1, 0, 1));
  });
});

describe("trackArcPath", () => {
  it("is the full circle at 0%: 361 points, closed, first equals last", () => {
    const d = trackArcPath(0);
    expect(d.endsWith("Z")).toBe(true);
    const points = parsePath(d);
    expect(points.length).toBe(361);
    expect(points[0]).toEqual(points[points.length - 1]);
  });

  it("is only the remaining part at 50%: from arc end + gap to 360 - gap", () => {
    const points = parsePath(trackArcPath(0.5));
    const firstAngle = angleDeg(points[0][0], points[0][1]);
    const lastAngle = angleDeg(points[points.length - 1][0], points[points.length - 1][1]);
    expect(firstAngle).toBeCloseTo(200, 0);
    expect(lastAngle).toBeCloseTo(340, 0);
    // A perfect circle, no wave: every point is radius 15 (within the
    // ~0.01 error from rounding coordinates to 2 decimals).
    for (const [x, y] of points) {
      expect(Math.hypot(x - 18, y - 18)).toBeCloseTo(15, 1);
    }
  });

  it("is empty once the arc plus the two gaps fill the circle", () => {
    expect(trackArcPath(0.9)).toBe("");
    expect(trackArcPath(0.95)).toBe("");
    expect(trackArcPath(1)).toBe("");
  });

  it("clamps progress to 0..1", () => {
    expect(trackArcPath(-1)).toBe(trackArcPath(0));
    expect(trackArcPath(2)).toBe(trackArcPath(1));
  });
});

describe("gapRingState", () => {
  it("fills linearly to 100% at gapEnd - 650ms", () => {
    const state = gapRingState(17000, 12000, 22000);
    expect(state.phase).toBe("filling");
    expect(state.fillProgress).toBeCloseTo(5000 / 9350, 4);
    expect(state.fadeProgress).toBe(0);
    expect(state.amplitudeFactor).toBe(1);
    const done = gapRingState(21350, 12000, 22000);
    expect(done.phase).toBe("filling");
    expect(done.fillProgress).toBe(1);
    expect(done.amplitudeFactor).toBe(0);
  });

  it("holds the bright full circle for 200ms after the fill", () => {
    const state = gapRingState(21400, 12000, 22000);
    expect(state.phase).toBe("holding");
    expect(state.fillProgress).toBe(1);
    expect(state.fadeProgress).toBe(0);
    expect(gapRingState(21550, 12000, 22000).phase).toBe("holding");
  });

  it("fades out over 200ms after the hold", () => {
    const state = gapRingState(21600, 12000, 22000);
    expect(state.phase).toBe("fading");
    expect(state.fillProgress).toBe(1);
    expect(state.fadeProgress).toBeCloseTo(0.25, 6);
    expect(gapRingState(21750, 12000, 22000).phase).toBe("fading");
    expect(gapRingState(21750, 12000, 22000).fadeProgress).toBeCloseTo(1, 6);
  });

  it("is gone after the fade", () => {
    const state = gapRingState(21800, 12000, 22000);
    expect(state.phase).toBe("gone");
    expect(state.fillProgress).toBe(1);
    expect(state.fadeProgress).toBe(1);
  });

  it("advances the wave phase one wavelength per second of playback", () => {
    const a = gapRingState(17000, 12000, 22000);
    const b = gapRingState(18000, 12000, 22000);
    expect(b.wavePhase - a.wavePhase).toBeCloseTo(2 * Math.PI, 6);
    // The phase is a function of playback position, not wall-clock time,
    // so the wave freezes on pause (same position, same phase).
    expect(gapRingState(17000, 12000, 22000).wavePhase).toBe(a.wavePhase);
  });
});

describe("GapRing", () => {
  function renderRing(playbackSeconds: number) {
    const audioRef = createRef<HTMLAudioElement>();
    const { container } = render(
      <GapRing gapStartMs={12000} gapEndMs={22000} audioRef={audioRef} playbackSeconds={playbackSeconds} />,
    );
    const row = container.querySelector(".lyrics-gap-row") as HTMLDivElement;
    const svg = row.querySelector("svg") as SVGSVGElement;
    const paths = svg.querySelectorAll("path");
    return { row, svg, track: paths[0], arc: paths[1] };
  }

  it("renders the two-piece ring at 50% fill from the audio clock", () => {
    const { row, svg, track, arc } = renderRing(17);
    expect(row).not.toBeNull();
    expect(svg.getAttribute("data-fill")).toBe("0.53");
    expect(svg.getAttribute("data-phase")).toBe("filling");
    expect(svg.getAttribute("width")).toBe("36");
    expect(svg.getAttribute("height")).toBe("36");
    expect(svg.getAttribute("viewBox")).toBe("-2 -2 40 40");
    // Both pieces are present: the wavy arc and the dim remaining track.
    expect(arc.getAttribute("d")).not.toBe("");
    expect(track.getAttribute("d")).not.toBe("");
    const arcPoints = parsePath(arc.getAttribute("d")!);
    const trackPoints = parsePath(track.getAttribute("d")!);
    // Fill is 5000/9350 = 0.5348, so the arc ends at 192.5 deg and the
    // track starts one gap (20 deg) later, at 212.5 deg.
    expect(angleDeg(arcPoints[arcPoints.length - 1][0], arcPoints[arcPoints.length - 1][1])).toBeCloseTo(192.5, 0);
    expect(angleDeg(trackPoints[0][0], trackPoints[0][1])).toBeCloseTo(212.5, 0);
    expect(angleDeg(trackPoints[trackPoints.length - 1][0], trackPoints[trackPoints.length - 1][1])).toBeCloseTo(
      340,
      0,
    );
  });

  it("renders a full dim circle at 0%", () => {
    const { svg, track, arc } = renderRing(12);
    expect(svg.getAttribute("data-fill")).toBe("0.00");
    expect(svg.getAttribute("data-phase")).toBe("filling");
    expect(parsePath(track.getAttribute("d")!).length).toBe(361);
    expect(arc.getAttribute("d")).toBe("M18.00 3.00");
  });

  it("holds the bright full circle at 100%", () => {
    const { svg, track, arc } = renderRing(21.4);
    expect(svg.getAttribute("data-fill")).toBe("1.00");
    expect(svg.getAttribute("data-phase")).toBe("holding");
    expect(arc.getAttribute("d")!.endsWith("Z")).toBe(true);
    expect(track.getAttribute("d")).toBe("");
  });

  it("fades the arc back to dim while fading out", () => {
    const { svg, arc } = renderRing(21.6);
    expect(svg.getAttribute("data-fill")).toBe("1.00");
    expect(svg.getAttribute("data-phase")).toBe("fading");
    // Fade is 25% through: mix of the accent [170,179,242] and the
    // track [238,240,255] at 0.25.
    expect(arc.getAttribute("stroke")).toBe("rgb(187, 194, 245)");
  });

  it("paints the arc in Soluna's accent, not the old blue", () => {
    // While filling the arc stroke is the accent #aab3f2 (periwinkle),
    // the same colour as .primary-button and the nav active inset.
    const { svg, arc } = renderRing(17);
    expect(svg.getAttribute("data-phase")).toBe("filling");
    expect(arc.getAttribute("stroke")).toBe("#aab3f2");
  });

  it("pushes the row to 72px over 200ms", () => {
    vi.useFakeTimers();
    try {
      const audioRef = createRef<HTMLAudioElement>();
      const { container } = render(
        <GapRing gapStartMs={12000} gapEndMs={22000} audioRef={audioRef} playbackSeconds={17} />,
      );
      const row = container.querySelector(".lyrics-gap-row") as HTMLDivElement;
      // The CSSOM normalises "0.0px" to "0px" and "72.0px" to "72px".
      expect(row.style.height).toBe("0px");
      vi.advanceTimersByTime(250);
      expect(row.style.height).toBe("72px");
      expect(row.style.opacity).toBe("1");
    } finally {
      vi.useRealTimers();
    }
  });
});
