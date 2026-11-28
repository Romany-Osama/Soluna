// @vitest-environment jsdom
// Word sweep (Meld's SLIDE style): the pure math — estimated char-count
// shares for line-only payloads, the fill of a word at a playhead
// position, and the soft-edge gradient for the word under the playhead.
import { describe, expect, it } from "vitest";
import {
  LAST_LINE_WORD_MS,
  SWEEP_DIM_FLOOR,
  estimateWordTimings,
  sweepGradient,
  wordFillProgress,
  wordTimingsForLine,
} from "./wordSweepMath";
import type { LyricLine, LyricWord } from "../../types";

// The design's example line, from Romany's Meld recording (TTML):
// "I used to rule the world", 12.741-16.514 s, 19 chars.
const ruleLine: LyricLine = { timeMs: 12741, text: "I used to rule the world" };

describe("estimateWordTimings", () => {
  it("splits a line-only payload into char-count shares of the line", () => {
    const words = estimateWordTimings(ruleLine, 16514);
    expect(words.map((w) => w.text)).toEqual(["I", "used", "to", "rule", "the", "world"]);
    // I 1/19, used 4/19, to 2/19, rule 4/19, the 3/19, world 5/19.
    expect(words[0].timeMs).toBe(12741);
    expect(words[0].endMs).toBeCloseTo(12939.58, 1);
    expect(words[1].timeMs).toBeCloseTo(12939.58, 1);
    expect(words[1].endMs).toBeCloseTo(13733.89, 1);
    expect(words[2].endMs).toBeCloseTo(14131.05, 1);
    expect(words[3].timeMs).toBeCloseTo(14131.05, 1);
    expect(words[3].endMs).toBeCloseTo(14925.37, 1);
    expect(words[4].endMs).toBeCloseTo(15521.11, 1);
    expect(words[5].timeMs).toBeCloseTo(15521.11, 1);
    // The last word ends exactly at the line end (no float drift).
    expect(words[5].endMs).toBe(16514);
    // The shares are contiguous: each word starts where the last ended.
    for (let i = 1; i < words.length; i++) {
      expect(words[i].timeMs).toBe(words[i - 1].endMs);
    }
  });

  it("returns [] for an empty line", () => {
    expect(estimateWordTimings({ timeMs: 1000, text: "   " }, 2000)).toEqual([]);
    expect(estimateWordTimings({ timeMs: 1000, text: "" }, 2000)).toEqual([]);
  });

  it("falls back to 500ms per word for the last line (no next line)", () => {
    const words = estimateWordTimings({ timeMs: 12105, text: "So the bar is where I go" }, null);
    expect(words.length).toBe(7);
    expect(words[0].timeMs).toBe(12105);
    expect(words[6].endMs).toBe(12105 + 7 * LAST_LINE_WORD_MS);
    // "So" is 2 of 18 chars: 2/18 of the 3500ms window.
    expect(words[0].endMs).toBeCloseTo(12105 + (2 / 18) * 3500, 1);
  });
});

describe("wordTimingsForLine", () => {
  it("returns the real words when the line has timings", () => {
    const line: LyricLine = {
      timeMs: 9730,
      text: "The club isn't",
      words: [
        { timeMs: 9730, endMs: 9930, text: "The" },
        { timeMs: 9930, endMs: 10280, text: "club" },
      ],
    };
    expect(wordTimingsForLine(line, 12105)).toBe(line.words);
  });

  it("estimates shares when the line has no words", () => {
    const words = wordTimingsForLine(ruleLine, 16514);
    expect(words.length).toBe(6);
    expect(words[3].text).toBe("rule");
  });
});

describe("wordFillProgress", () => {
  const word: LyricWord = { timeMs: 13909, endMs: 15173, text: "rule" };

  it("is 0 before the word, 1 after, and the fraction inside", () => {
    expect(wordFillProgress(word, 13000)).toBe(0);
    expect(wordFillProgress(word, 13909)).toBe(0);
    expect(wordFillProgress(word, 15173)).toBe(1);
    expect(wordFillProgress(word, 16000)).toBe(1);
    // 55% through "rule" (the recording's 24.5s frame): the soft edge
    // sits inside the word, "ru" bright and "le" dim.
    expect(wordFillProgress(word, 13909 + 0.55 * 1264)).toBeCloseTo(0.55, 3);
  });

  it("counts a zero-length word as sung once reached", () => {
    const instant: LyricWord = { timeMs: 5000, endMs: 5000, text: "x" };
    expect(wordFillProgress(instant, 4999)).toBe(0);
    expect(wordFillProgress(instant, 5000)).toBe(1);
  });
});

describe("sweepGradient", () => {
  it("returns null at 0 and 1: unsung and finished words need no gradient", () => {
    expect(sweepGradient(0)).toBeNull();
    expect(sweepGradient(1)).toBeNull();
    expect(sweepGradient(-0.5)).toBeNull();
    expect(sweepGradient(1.5)).toBeNull();
  });

  it("is a white left-to-right gradient with a soft edge at 50%", () => {
    // Bright up to fill x 0.95 (47.5%), 0.9 alpha at the fill (50%),
    // dim floor at fill + 0.08 (58%), dim beyond.
    expect(sweepGradient(0.5)).toBe(
      "linear-gradient(90deg, #ffffff 0%, #ffffff 47.5%, " +
        "rgba(255, 255, 255, 0.9) 50%, rgba(255, 255, 255, 0.55) 58%, " +
        "rgba(255, 255, 255, 0.55) 100%)",
    );
  });

  it("dims to the unsung floor, not to transparent", () => {
    // The dim end matches `.lyric-word` opacity, so a word does not dip
    // darker the moment it becomes current.
    expect(SWEEP_DIM_FLOOR).toBe(0.55);
    expect(sweepGradient(0.55)).toContain("rgba(255, 255, 255, 0.55) 63%");
    expect(sweepGradient(0.55)).not.toContain("rgba(255, 255, 255, 0)");
  });

  it("clamps the soft edge at the end of the word", () => {
    // At 0.98 the edge would run past the word end; it stops at 100%.
    expect(sweepGradient(0.98)).toContain("rgba(255, 255, 255, 0.55) 100%)");
  });
});
