// @vitest-environment jsdom
// Word-by-word lyrics: the active line highlights word by word from the
// provider's word timings, and the intro gets the instrumental animation.
import { createRef, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LyricLines } from "./LyricLines";
import type { LyricsPayload } from "../../types";

afterEach(cleanup);

const lines: LyricsPayload["lines"] = [
  {
    timeMs: 9730,
    text: "The club isn't",
    words: [
      { timeMs: 9730, endMs: 9930, text: "The" },
      { timeMs: 9930, endMs: 10280, text: "club" },
      { timeMs: 10280, endMs: 12105, text: "isn't" },
    ],
  },
  { timeMs: 12105, text: "So the bar is where I go", words: [] },
];

function renderLines(props: Partial<Parameters<typeof LyricLines>[0]> = {}) {
  const audioRef = createRef<HTMLAudioElement | null>();
  const containerRef = createRef<HTMLDivElement | null>();
  const activeRef = createRef<HTMLButtonElement | null>();
  return render(
    <LyricLines
      lines={lines}
      activeLyricIndex={0}
      activeLyricRef={activeRef}
      audioRef={audioRef}
      lyricsContainerRef={containerRef}
      lyricsAutoScrollEnabled
      playbackSeconds={10.1}
      setLyricsAutoScrollEnabled={() => undefined}
      {...props}
    />,
  );
}

describe("LyricLines word sweep", () => {
  it("sweeps inside the word under the playhead, finished words bright, unsung dim", () => {
    // Line 0 "The club isn't": The 9730-9930, club 9930-10280, isn't
    // 10280-12105. At 10.1s "The" is sung, "club" is 49% through (the
    // soft edge sits inside it), "isn't" is still dim.
    renderLines();
    const the = screen.getByText("The");
    const club = screen.getByText("club");
    const isnt = screen.getByText("isn't");
    expect(the.classList.contains("sung")).toBe(true);
    expect(the.style.backgroundImage).toBe("");
    expect(club.classList.contains("sung")).toBe(false);
    expect(club.style.backgroundImage).toContain("linear-gradient(90deg, rgb(255, 255, 255)");
    expect(club.style.backgroundImage).toContain("rgba(255, 255, 255, 0.55)");
    expect(isnt.classList.contains("sung")).toBe(false);
    expect(isnt.style.backgroundImage).toBe("");
  });

  it("renders the current word at full opacity so the gradient is the only dimming", () => {
    // Regression: the current word kept the `.lyric-word` opacity 0.55,
    // which multiplied the gradient's alpha — the bright end rendered
    // 0.55 (same as unsung, never bright) and the dim end 0.30 (darker
    // than unsung), so a word visibly dipped darker when it became
    // current and only jumped to bright when finished. WordSweep must
    // set the current word's element opacity to 1 while the gradient is
    // applied. jsdom does not load App.css, so pin the two class rules
    // here and assert the COMPUTED opacity — the value a browser renders.
    const style = document.createElement("style");
    style.textContent = ".lyric-word { opacity: 0.55; } .lyric-word.sung { opacity: 1; }";
    document.head.appendChild(style);
    try {
      renderLines();
      const the = screen.getByText("The");
      const club = screen.getByText("club");
      const isnt = screen.getByText("isn't");
      // Finished word: bright via the class, no inline overrides.
      expect(the.classList.contains("sung")).toBe(true);
      expect(the.style.backgroundImage).toBe("");
      expect(the.style.opacity).toBe("");
      expect(getComputedStyle(the).opacity).toBe("1");
      // Current word: gradient applied AND element opacity 1, so the
      // bright end renders 1.0 (matching finished) and the dim end 0.55
      // (matching unsung).
      expect(club.classList.contains("sung")).toBe(false);
      expect(club.style.backgroundImage).toContain("linear-gradient(90deg, rgb(255, 255, 255)");
      expect(club.style.opacity).toBe("1");
      expect(getComputedStyle(club).opacity).toBe("1");
      // Unsung word: dim via the class, no inline overrides.
      expect(isnt.classList.contains("sung")).toBe(false);
      expect(isnt.style.backgroundImage).toBe("");
      expect(isnt.style.opacity).toBe("");
      expect(getComputedStyle(isnt).opacity).toBe("0.55");
    } finally {
      style.remove();
    }
  });

  it("sweeps a line-only payload on estimated char-count shares", () => {
    // Line 1 "So the bar is where I go" has no word timings: it is the
    // last line, so its words share 500ms each from 12105. At 13.5s "So"
    // and "the" are sung and "bar" (13077-13661) is 72% through.
    renderLines({ activeLyricIndex: 1, playbackSeconds: 13.5 });
    const words = Array.from(document.querySelectorAll(".lyric-word"));
    expect(words.map((w) => w.textContent)).toEqual(["So", "the", "bar", "is", "where", "I", "go"]);
    expect(words[0].classList.contains("sung")).toBe(true);
    expect(words[1].classList.contains("sung")).toBe(true);
    expect(words[2].classList.contains("sung")).toBe(false);
    expect((words[2] as HTMLElement).style.backgroundImage).toContain("linear-gradient(90deg, rgb(255, 255, 255)");
    expect(words[3].classList.contains("sung")).toBe(false);
    expect((words[3] as HTMLElement).style.backgroundImage).toBe("");
  });

  it("keeps a line-only payload fully dim before its first word starts", () => {
    renderLines({ activeLyricIndex: 1, playbackSeconds: 10.1 });
    const words = Array.from(document.querySelectorAll(".lyric-word"));
    expect(words.length).toBe(7);
    for (const word of words) {
      expect(word.classList.contains("sung")).toBe(false);
      expect((word as HTMLElement).style.backgroundImage).toBe("");
    }
  });

  it("sweeps the design line inside 'rule' on the real timings", () => {
    // "I used to rule the world", rule 13.909-15.173: at 14.55s the fill
    // is ~51%, the same "ru|le" split as the recording's 24.5s frame.
    const ruleLines: LyricsPayload["lines"] = [
      {
        timeMs: 12741,
        text: "I used to rule the world",
        words: [
          { timeMs: 12741, endMs: 13055, text: "I" },
          { timeMs: 13055, endMs: 13455, text: "used" },
          { timeMs: 13455, endMs: 13909, text: "to" },
          { timeMs: 13909, endMs: 15173, text: "rule" },
          { timeMs: 15173, endMs: 15490, text: "the" },
          { timeMs: 15490, endMs: 16514, text: "world" },
        ],
      },
    ];
    renderLines({ lines: ruleLines, activeLyricIndex: 0, playbackSeconds: 14.55 });
    expect(screen.getByText("I").classList.contains("sung")).toBe(true);
    expect(screen.getByText("used").classList.contains("sung")).toBe(true);
    expect(screen.getByText("to").classList.contains("sung")).toBe(true);
    const rule = screen.getByText("rule");
    expect(rule.classList.contains("sung")).toBe(false);
    expect(rule.style.backgroundImage).toContain("linear-gradient(90deg, rgb(255, 255, 255) 0%, rgb(255, 255, 255) 48");
    expect(screen.getByText("the").classList.contains("sung")).toBe(false);
    expect(screen.getByText("world").style.backgroundImage).toBe("");
  });

  it("shows the intro animation before the first line", () => {
    renderLines({ playbackSeconds: 2 });
    expect(screen.getByText("Intro")).toBeTruthy();
  });

  it("does not show the intro once singing starts", () => {
    renderLines({ playbackSeconds: 10.1 });
    expect(screen.queryByText("Intro")).toBeNull();
  });
});

// Re-sync button: scrolling away disables follow and the pill appears;
// tapping it re-enables follow without seeking; 8s idle re-enables follow
// on its own (Meld's LYRICS_PREVIEW_TIME).
function renderResync(
  props: {
    initialEnabled?: boolean;
    activeLyricIndex?: number;
    playbackSeconds?: number;
    audioCurrentTime?: number;
  } = {},
) {
  // A stand-in audio element: LyricLines only reads/writes currentTime on
  // it, so a plain object proves the pill tap does not seek.
  const audioRef = { current: { currentTime: props.audioCurrentTime ?? 30 } as unknown as HTMLAudioElement };
  function Harness() {
    const [enabled, setEnabled] = useState(props.initialEnabled ?? true);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const activeRef = useRef<HTMLButtonElement | null>(null);
    return (
      <LyricLines
        lines={lines}
        activeLyricIndex={props.activeLyricIndex ?? 1}
        activeLyricRef={activeRef}
        audioRef={audioRef}
        lyricsContainerRef={containerRef}
        lyricsAutoScrollEnabled={enabled}
        playbackSeconds={props.playbackSeconds ?? 12.5}
        setLyricsAutoScrollEnabled={setEnabled}
      />
    );
  }
  render(<Harness />);
  return { audioRef };
}

describe("LyricLines re-sync button", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const pill = () => document.querySelector(".lyrics-resync");
  const visiblePill = () => document.querySelector(".lyrics-resync.visible");
  const scrollLines = () => {
    const container = document.querySelector(".lyrics-lines");
    expect(container).not.toBeNull();
    fireEvent.wheel(container!);
  };

  it("hides the pill while follow is on", () => {
    renderResync();
    expect(pill()).not.toBeNull();
    expect(visiblePill()).toBeNull();
    expect(pill()?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the pill after a wheel scroll disables follow", () => {
    renderResync();
    scrollLines();
    expect(visiblePill()).not.toBeNull();
    expect(screen.getByText("Re-sync")).toBeTruthy();
    expect(pill()?.getAttribute("aria-hidden")).toBe("false");
  });

  it("tapping the pill re-enables follow without seeking", () => {
    const { audioRef } = renderResync({ audioCurrentTime: 30 });
    scrollLines();
    expect(visiblePill()).not.toBeNull();
    fireEvent.click(screen.getByText("Re-sync"));
    expect(visiblePill()).toBeNull();
    expect(audioRef.current.currentTime).toBe(30);
  });

  it("re-enables follow 8s after the last scroll input", () => {
    vi.useFakeTimers();
    renderResync();
    scrollLines();
    expect(visiblePill()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(7999);
    });
    expect(visiblePill()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(visiblePill()).toBeNull();
  });

  it("restarts the 8s wait on each new scroll input", () => {
    vi.useFakeTimers();
    renderResync();
    scrollLines();
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    scrollLines();
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(visiblePill()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(visiblePill()).toBeNull();
  });

  it("does not show the pill before the first line is active", () => {
    renderResync({ initialEnabled: false, activeLyricIndex: -1, playbackSeconds: 2 });
    expect(visiblePill()).toBeNull();
  });

  it("line click still seeks and re-enables follow", () => {
    const { audioRef } = renderResync({ initialEnabled: false, audioCurrentTime: 0 });
    expect(visiblePill()).not.toBeNull();
    // Click the line's button directly: the line text is split into word
    // spans now, so the whole line is not one text node anymore.
    const buttons = document.querySelectorAll(".lyric-line");
    expect(buttons.length).toBe(2);
    fireEvent.click(buttons[1]);
    expect(audioRef.current.currentTime).toBeCloseTo(12.105);
    expect(visiblePill()).toBeNull();
  });
});

// Gap ring (Meld's IntervalIndicator): rendered in-flow after the last sung
// line while the playhead is inside a >4s silence; distance classes on each
// line drive the fullscreen fade (jsdom proves the classes, not the layout
// — the mocked-render probe proves the sizes and opacities).
const gapLines: LyricsPayload["lines"] = [
  {
    timeMs: 0,
    text: "I used to rule the world",
    words: [{ timeMs: 0, endMs: 3600, text: "world" }],
  },
  {
    timeMs: 4000,
    text: "Seas would rise when I gave the word",
    words: [{ timeMs: 4000, endMs: 8500, text: "word" }],
  },
  {
    timeMs: 8000,
    text: "Now in the morning, I sleep alone",
    words: [{ timeMs: 8000, endMs: 12000, text: "alone" }],
  },
  {
    timeMs: 22000,
    text: "Be my mirror, my sword and shield",
    words: [{ timeMs: 22000, endMs: 26000, text: "shield" }],
  },
  {
    timeMs: 26000,
    text: "My missionaries in a foreign field",
    words: [{ timeMs: 26000, endMs: 29500, text: "field" }],
  },
  {
    timeMs: 29000,
    text: "For some reason, I can't explain",
    words: [{ timeMs: 29000, endMs: 31800, text: "explain" }],
  },
];

function renderGapLines(props: { playbackSeconds?: number; activeLyricIndex?: number } = {}) {
  const audioRef = createRef<HTMLAudioElement | null>();
  const containerRef = createRef<HTMLDivElement | null>();
  const activeRef = createRef<HTMLButtonElement | null>();
  render(
    <LyricLines
      lines={gapLines}
      activeLyricIndex={props.activeLyricIndex ?? 2}
      activeLyricRef={activeRef}
      audioRef={audioRef}
      lyricsContainerRef={containerRef}
      lyricsAutoScrollEnabled
      playbackSeconds={props.playbackSeconds ?? 17}
      setLyricsAutoScrollEnabled={() => undefined}
    />,
  );
}

describe("LyricLines gap ring", () => {
  const ring = () => document.querySelector(".lyrics-gap-row svg");

  it("shows the ring 53% filled at 17s in the 12s -> 22s gap", () => {
    renderGapLines();
    expect(ring()).not.toBeNull();
    // Fill reaches 1.0 at gapEnd - 650ms, so at 17s it is 5000/9350.
    expect(ring()?.getAttribute("data-fill")).toBe("0.53");
    expect(ring()?.getAttribute("data-phase")).toBe("filling");
    // In-flow, right after the active (last sung) line.
    const row = document.querySelector(".lyrics-gap-row");
    const prev = row?.previousElementSibling;
    expect(prev?.classList.contains("lyric-line")).toBe(true);
    expect(prev?.classList.contains("active")).toBe(true);
  });

  it("hides the ring before the gap starts", () => {
    renderGapLines({ playbackSeconds: 10 });
    expect(ring()).toBeNull();
  });

  it("keeps the ring while holding the bright full circle", () => {
    // Fill ends at 21.35s; the ring holds the bright full circle for
    // 200ms, so it is still mounted at 21.5s.
    renderGapLines({ playbackSeconds: 21.5 });
    expect(ring()).not.toBeNull();
    expect(ring()?.getAttribute("data-phase")).toBe("holding");
  });

  it("keeps the ring while fading out", () => {
    // After the 200ms hold the ring fades out over 200ms, so it is still
    // mounted at 21.7s.
    renderGapLines({ playbackSeconds: 21.7 });
    expect(ring()).not.toBeNull();
    expect(ring()?.getAttribute("data-phase")).toBe("fading");
  });

  it("hides the ring after the hold and fade", () => {
    renderGapLines({ playbackSeconds: 21.8 });
    expect(ring()).toBeNull();
  });

  it("keeps the ring at gapEnd - 650ms", () => {
    renderGapLines({ playbackSeconds: 21.35 });
    expect(ring()).not.toBeNull();
  });

  it("shows the ring at 0% at the gap start", () => {
    renderGapLines({ playbackSeconds: 12 });
    expect(ring()?.getAttribute("data-fill")).toBe("0.00");
  });

  it("shows no ring when the gap is 4000ms or less", () => {
    // The two-line fixture has a 2375ms gap: nothing to fill.
    renderLines({ playbackSeconds: 10.1 });
    expect(ring()).toBeNull();
  });

  it("shows no ring for a wordless line followed by a >4s gap", () => {
    // A wordless line cannot prove the singing stopped, so it gets no
    // ring — the old code fell back to the line's start and showed the
    // ring while the line was still sung.
    const wordlessGapLines: LyricsPayload["lines"] = [
      { timeMs: 8000, text: "a" },
      { timeMs: 22000, text: "b" },
    ];
    renderLines({ lines: wordlessGapLines, playbackSeconds: 15 });
    expect(ring()).toBeNull();
  });
});

describe("LyricLines fullscreen distance classes", () => {
  it("marks each line by its distance from the active line, capped at 3", () => {
    renderGapLines({ activeLyricIndex: 2 });
    const buttons = Array.from(document.querySelectorAll(".lyric-line"));
    expect(buttons.length).toBe(6);
    expect(buttons[2].classList.contains("lyric-dist-0")).toBe(true);
    expect(buttons[2].classList.contains("active")).toBe(true);
    expect(buttons[1].classList.contains("lyric-dist-1")).toBe(true);
    expect(buttons[3].classList.contains("lyric-dist-1")).toBe(true);
    expect(buttons[0].classList.contains("lyric-dist-2")).toBe(true);
    expect(buttons[4].classList.contains("lyric-dist-2")).toBe(true);
    expect(buttons[5].classList.contains("lyric-dist-3")).toBe(true);
  });

  it("marks no distance before the first line is active", () => {
    renderGapLines({ activeLyricIndex: -1, playbackSeconds: 0 });
    expect(document.querySelector(".lyric-dist-0")).toBeNull();
    expect(document.querySelector(".lyric-dist-1")).toBeNull();
    expect(document.querySelector(".lyric-dist-2")).toBeNull();
    expect(document.querySelector(".lyric-dist-3")).toBeNull();
  });
});
