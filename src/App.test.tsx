// @vitest-environment jsdom
// U4-002: App.tsx composes the feature hooks in an order that works at runtime (no use-before-declaration),
// and the start-up loads still go out.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

// Minimal answers for the commands App sends while starting up; anything else answers null.
const responses: Record<string, unknown> = {
  settings_get: [],
  session_status: { authenticated: false },
  spotify_session_status: { authenticated: false },
  ytm_home: {
    sections: [
      {
        title: "Albums for you",
        items: [
          {
            id: "MPREb_test",
            kind: "album",
            title: "Test Album",
            subtitle: "Artist",
            artists: [],
            browseId: "MPREb_test",
          },
        ],
      },
    ],
  },
  ytm_detail: { kind: "album", title: "Test Album", subtitle: "Artist", items: [], browseId: "MPREb_test" },
  ytm_playlist: {
    playlist: { id: "OLAK5uy_test", kind: "playlist", title: "Test Playlist", subtitle: "", artists: [] },
    songs: [],
  },
  speed_dial_items: [],
  search_history_items: [],
  history_items: [],
  library_playlists: [],
  library_mix_songs: [],
  library_liked_songs: [],
  library_songs: [],
  library_uploaded_songs: [],
  library_downloads: [],
  library_top_songs: [],
  library_player_cache: [],
  library_local_files: [],
  library_albums: [],
  library_artists: [],
  playlist_downloads: [],
  library_item_state: { liked: false, youtubeLiked: false, inLibrary: false, uploaded: false, pinned: false },
};
// Per-test answers that take precedence over `responses` (for example a deferred, slow answer).
const overrides: Record<string, (args: unknown) => Promise<unknown>> = {};
const invoke = vi.fn(async (command: string, args?: unknown): Promise<unknown> =>
  overrides[command] ? overrides[command](args) : (responses[command] ?? null),
);
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: unknown) => invoke(command, args),
  convertFileSrc: (path: string) => path,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => undefined }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "0.0.0-test" }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  for (const command of Object.keys(overrides)) delete overrides[command];
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const album = (browseId: string, title: string) => ({ kind: "album", title, subtitle: "Artist", items: [], browseId });

it("mounts, renders the shell and starts the initial loads", async () => {
  const { default: App } = await import("./App");
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent) => errors.push(event.error);
  window.addEventListener("error", onError);
  await act(async () => {
    render(<App />);
  });
  window.removeEventListener("error", onError);
  expect(errors).toEqual([]);
  expect(screen.getAllByText("Home").length).toBeGreaterThan(0);
  const commands = new Set(invoke.mock.calls.map(([command]) => command));
  for (const command of ["settings_get", "session_status", "spotify_session_status", "ytm_home", "speed_dial_items"])
    expect(commands).toContain(command);
}, 15000);

it("navigates with route-based back and forward history (U4-004)", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const back = screen.getByRole("button", { name: "Back" });
  const forward = screen.getByRole("button", { name: "Forward" });
  expect(route()).toBe("/home");
  expect(back).toHaveProperty("disabled", true);
  await click(screen.getByRole("button", { name: /Library/ }));
  expect(route()).toBe("/library/mix");
  await click(screen.getByRole("button", { name: /History/ }));
  expect(route()).toBe("/history/local");
  await click(back);
  expect(route()).toBe("/library/mix");
  await click(back);
  expect(route()).toBe("/home");
  expect(back).toHaveProperty("disabled", true);
  await click(forward);
  expect(route()).toBe("/library/mix");
  await click(forward);
  expect(route()).toBe("/history/local");
  expect(forward).toHaveProperty("disabled", true);
});

it("returns from a Library playlist card to the Library overview with Back", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  await click(screen.getByRole("button", { name: /Library/ }));
  expect(route()).toBe("/library/mix");
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  expect(route()).toBe("/library/liked");
  // The filter chips are gone: the overview cards are the playlist picker, so
  // there is no "Songs ×" chip or "Return to Library" button in the list view.
  expect(screen.queryByRole("button", { name: "Return to Library" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Liked" })).toBeNull();
  // Back goes to the Library overview, not to Home.
  await click(screen.getByRole("button", { name: "Back" }));
  expect(route()).toBe("/library/mix");
  // Tapping Library in the sidebar while a Songs list is open returns to the
  // overview instead of leaving the list on screen.
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  expect(route()).toBe("/library/liked");
  await click(screen.getByRole("button", { name: /Library/ }));
  expect(route()).toBe("/library/mix");
});

it("returns to the Library overview with Back from a Cache tile, a × chip and a Library tab (M5)", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const back = screen.getByRole("button", { name: "Back" });
  const forward = screen.getByRole("button", { name: "Forward" });
  await click(screen.getByRole("button", { name: /Library/ }));
  expect(route()).toBe("/library/mix");
  // Cache tile: a history entry is pushed, so Back returns to the overview, not Home.
  await click(screen.getByRole("button", { name: /Cached/ }));
  expect(route()).toBe("/library/cache");
  await click(back);
  expect(route()).toBe("/library/mix");
  // … and Forward returns to the cached view, proving the entry was recorded.
  await click(forward);
  expect(route()).toBe("/library/cache");
  // "Cache ×" chip: returns to the overview as its own history entry.
  await click(screen.getByRole("button", { name: "Return to Library" }));
  expect(route()).toBe("/library/mix");
  await click(back);
  expect(route()).toBe("/library/cache");
  await click(forward);
  expect(route()).toBe("/library/mix");
  // Library tab: Albums is a history entry too, and tapping the active tab
  // still toggles back to the overview.
  await click(screen.getByRole("button", { name: "Albums" }));
  expect(route()).toBe("/library/albums");
  await click(back);
  expect(route()).toBe("/library/mix");
  await click(screen.getByRole("button", { name: "Albums" }));
  expect(route()).toBe("/library/albums");
  await click(screen.getByRole("button", { name: "Albums" }));
  expect(route()).toBe("/library/mix");
  await click(back);
  expect(route()).toBe("/library/albums");
});

it("returns to a detail page that was open when the user navigated away (U4-004)", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  await click(screen.getByTitle("Open album"));
  expect(route()).toBe("/album/MPREb_test");
  await click(screen.getByRole("button", { name: /History/ }));
  expect(route()).toBe("/history/local");
  invoke.mockClear();
  await click(screen.getByRole("button", { name: "Back" }));
  expect(route()).toBe("/album/MPREb_test");
  // The page comes back from the cache as it was left, without fetching it again (U4-010).
  expect(invoke).not.toHaveBeenCalledWith("ytm_detail", expect.anything());
  expect(screen.getAllByText("Test Album").length).toBeGreaterThan(0);
  // The album was opened from Home, so Home is the selected destination again.
  expect(screen.getByRole("button", { name: /Home/, current: "page" })).toBeTruthy();
});

it("closes the topmost layer before navigating back (U4-005)", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Home/ }));
  await click(screen.getByTitle("Open album"));
  expect(route()).toBe("/album/MPREb_test");
  // Escape closes the album page, not the history entry behind it.
  await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
  expect(route()).toBe("/home");
  await click(screen.getByTitle("Open album"));
  await click(screen.getByRole("button", { name: "Back" }));
  expect(route()).toBe("/home");
  // With no layer left, Back steps through the history.
  await click(screen.getByRole("button", { name: "Back" }));
  expect(route()).toBe("/library/mix");
});

it("restores the last safe page after a restart (U4-006)", async () => {
  const { default: App } = await import("./App");
  localStorage.clear();
  const first = await act(async () => render(<App />));
  await act(async () => void fireEvent.click(screen.getByTitle("Open album")));
  expect(JSON.parse(localStorage.getItem("soluna:lastRoute") ?? "null")).toEqual({
    path: "/album/MPREb_test",
    tab: "home",
  });
  first.unmount();
  invoke.mockClear();
  const { container } = await act(async () => render(<App />));
  expect(container.querySelector("main")?.getAttribute("data-route")).toBe("/album/MPREb_test");
  expect(invoke).toHaveBeenCalledWith(
    "ytm_detail",
    expect.objectContaining({ kind: "album", browseId: "MPREb_test", requestId: expect.any(String) }),
  );
  // Settings is never restored; the page under it is.
  localStorage.setItem("soluna:lastRoute", JSON.stringify({ path: "/settings/integrations", tab: "home" }));
  cleanup();
  const again = await act(async () => render(<App />));
  expect(again.container.querySelector("main")?.getAttribute("data-route")).toBe("/home");
  localStorage.clear();
});

it("opens pasted YouTube Music links as pages (U4-007)", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const input = container.querySelector<HTMLInputElement>(".search-form input")!;
  const search = async (text: string) =>
    act(async () => {
      fireEvent.change(input, { target: { value: text } });
      fireEvent.submit(input.closest("form")!);
    });
  await search("https://music.youtube.com/browse/MPREb_test");
  expect(route()).toBe("/album/MPREb_test");
  expect(invoke).toHaveBeenCalledWith("ytm_detail", expect.objectContaining({ kind: "album", browseId: "MPREb_test" }));
  await search("music.youtube.com/playlist?list=OLAK5uy_test");
  expect(route()).toBe("/playlist/OLAK5uy_test");
  expect(invoke).toHaveBeenCalledWith(
    "ytm_playlist",
    expect.objectContaining({ playlistId: "OLAK5uy_test", requestId: expect.any(String) }),
  );
  // A link opens its page without a search page in between: Back closes the playlist screen (D-028), then returns to
  // the album the link was pasted on.
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back" })));
  expect(route()).toBe("/home");
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back" })));
  expect(route()).toBe("/album/MPREb_test");
});

it("never lets a slow page replace the page opened after it (U4-009)", async () => {
  const { default: App } = await import("./App");
  const slowA = deferred<unknown>();
  overrides.ytm_detail = (args) => {
    const { browseId } = args as { browseId: string };
    return browseId === "MPREb_A" ? slowA.promise : Promise.resolve(album("MPREb_B", "Second Album"));
  };
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const input = container.querySelector<HTMLInputElement>(".search-form input")!;
  const paste = async (text: string) =>
    act(async () => {
      fireEvent.change(input, { target: { value: text } });
      fireEvent.submit(input.closest("form")!);
    });
  await paste("https://music.youtube.com/browse/MPREb_A");
  expect(route()).toBe("/album/MPREb_A");
  await paste("https://music.youtube.com/browse/MPREb_B");
  expect(route()).toBe("/album/MPREb_B");
  expect(screen.getAllByText("Second Album").length).toBeGreaterThan(0);
  await act(async () => slowA.resolve(album("MPREb_A", "First Album")));
  expect(route()).toBe("/album/MPREb_B");
  expect(screen.queryByText("First Album")).toBeNull();
  expect(screen.getAllByText("Second Album").length).toBeGreaterThan(0);
});

it("drops search results that arrive after a newer search (U4-009)", async () => {
  const { default: App } = await import("./App");
  const slow = deferred<unknown>();
  const song = (id: string, title: string) => ({ id, kind: "song", title, subtitle: "", artists: [], videoId: id });
  overrides.ytm_search = (args) =>
    (args as { query: string }).query === "first"
      ? slow.promise
      : Promise.resolve({ items: [song("vid_second", "Second result")], continuation: null });
  const { container } = await act(async () => render(<App />));
  const input = container.querySelector<HTMLInputElement>(".search-form input")!;
  const searchFor = async (text: string) =>
    act(async () => {
      fireEvent.change(input, { target: { value: text } });
      fireEvent.submit(input.closest("form")!);
    });
  await searchFor("first");
  await searchFor("second");
  expect(screen.getAllByText("Second result").length).toBeGreaterThan(0);
  await act(async () => slow.resolve({ items: [song("vid_first", "First result")], continuation: null }));
  expect(container.querySelector("main")?.getAttribute("data-route")).toBe("/search?q=second");
  expect(screen.queryByText("First result")).toBeNull();
  expect(screen.getAllByText("Second result").length).toBeGreaterThan(0);
});

it("shows search results as they were left when going back (U4-010)", async () => {
  const { default: App } = await import("./App");
  overrides.ytm_search = async () => ({
    items: [{ id: "vid_lofi", kind: "song", title: "Lofi result", subtitle: "", artists: [], videoId: "vid_lofi" }],
    continuation: null,
  });
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const input = container.querySelector<HTMLInputElement>(".search-form input")!;
  await act(async () => {
    fireEvent.change(input, { target: { value: "lofi" } });
    fireEvent.submit(input.closest("form")!);
  });
  expect(route()).toBe("/search?q=lofi");
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Library/ })));
  invoke.mockClear();
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back" })));
  expect(route()).toBe("/search?q=lofi");
  expect(screen.getAllByText("Lofi result").length).toBeGreaterThan(0);
  expect(invoke).not.toHaveBeenCalledWith("ytm_search", expect.anything());
});

it("returns to the library with the filter it was left with (U4-010)", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const librarySearch = () => screen.getByPlaceholderText<HTMLInputElement>("Search your library");
  await click(screen.getByRole("button", { name: /Library/ }));
  await act(async () => void fireEvent.change(librarySearch(), { target: { value: "lofi" } }));
  await click(screen.getByRole("button", { name: /History/ }));
  await click(screen.getByRole("button", { name: /Library/ }));
  // A later visit changes the filter …
  await act(async () => void fireEvent.change(librarySearch(), { target: { value: "" } }));
  await click(screen.getByRole("button", { name: "Back" }));
  expect(route()).toBe("/history/local");
  await click(screen.getByRole("button", { name: "Back" }));
  // … but Back returns to the first visit as it was left.
  expect(route()).toBe("/library/mix");
  expect(librarySearch().value).toBe("lofi");
});

it("returns to the scroll position inside an album page (U4-010)", async () => {
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const route = () => container.querySelector("main")?.getAttribute("data-route");
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  await click(screen.getByTitle("Open album"));
  const panel = container.querySelector<HTMLElement>("[data-screen-scroll]")!;
  panel.scrollTop = 420;
  await click(screen.getByRole("button", { name: /History/ }));
  expect(container.querySelector("[data-screen-scroll]")).toBeNull();
  await click(screen.getByRole("button", { name: "Back" }));
  expect(route()).toBe("/album/MPREb_test");
  expect(container.querySelector<HTMLElement>("[data-screen-scroll]")?.scrollTop).toBe(420);
});

it("builds the item menu from the capability model (U4-011)", async () => {
  const { default: App } = await import("./App");
  await act(async () => render(<App />));
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "More options for Test Album" })));
  const menu = screen.getByRole("dialog");
  const labels = [...menu.querySelectorAll(".menu-option")].map((button) => button.textContent);
  // An album has no track actions; the model offers pinning and queueing only.
  expect(labels).toEqual(["Pin to Speed Dial", "Add to queue"]);
  invoke.mockClear();
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Pin to Speed Dial" })));
  expect(invoke).toHaveBeenCalledWith("speed_dial_toggle", expect.objectContaining({ pinned: true }));
});

it("asks before a permanent removal and reports the result in the notification center (U4-012, U4-013)", async () => {
  const { default: App } = await import("./App");
  await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  await click(screen.getByRole("button", { name: /History/ }));
  invoke.mockClear();
  // Escape closes the question first, and nothing is deleted.
  await click(screen.getByRole("button", { name: "Clear local history" }));
  expect(screen.getByRole("alertdialog")).toHaveProperty(
    "textContent",
    expect.stringContaining("Clear local history?"),
  );
  expect(document.activeElement?.textContent).toBe("Cancel");
  await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(invoke).not.toHaveBeenCalledWith("history_clear", undefined);
  // A failure stays on screen as an error with Retry; Retry does not ask again.
  overrides.history_clear = async () => {
    throw new Error("disk full");
  };
  await click(screen.getByRole("button", { name: "Clear local history" }));
  await click(screen.getByRole("button", { name: "Clear history" }));
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("History could not be cleared: disk full");
  delete overrides.history_clear;
  await click(screen.getByRole("button", { name: "Retry" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(invoke).toHaveBeenCalledWith("history_clear", undefined);
  expect(screen.getByText("Soluna playback history cleared.")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("restores the persistent queue when the setting is on (M3 guard)", async () => {
  const { default: App } = await import("./App");
  invoke.mockClear();
  const songs = [
    { id: "vid_one", kind: "song", title: "First restored song", subtitle: "Artist", artists: [], videoId: "vid_one" },
    { id: "vid_two", kind: "song", title: "Second restored song", subtitle: "Artist", artists: [], videoId: "vid_two" },
  ];
  localStorage.setItem(
    "soluna:persistentQueue",
    JSON.stringify({ items: songs, index: 0, continuation: null, continuationKind: null }),
  );
  localStorage.setItem(
    "soluna:persistentPlayback",
    JSON.stringify({
      items: songs,
      index: 0,
      continuation: null,
      continuationKind: null,
      item: songs[0],
      position: 12,
      playing: true,
      kind: "next",
    }),
  );
  overrides.settings_get = async () => [{ key: "persistentQueue", value: "true" }];
  overrides.ytm_player = async () => ({
    videoId: "vid_one",
    title: "First restored song",
    artist: "Artist",
    streamUrl: "https://example.test/stream",
    mimeType: "audio/webm",
    bitrate: 128,
    expiresInSeconds: 3600,
    duration: 200,
  });
  await act(async () => {
    render(<App />);
  });
  // The restore runs once the stored setting has loaded: the saved session resumes.
  await waitFor(() => expect(screen.getByText("First restored song")).toBeTruthy());
  expect(invoke).toHaveBeenCalledWith("ytm_player", expect.anything());
});

it("does not restore the persistent queue when the setting is off (M3)", async () => {
  const { default: App } = await import("./App");
  invoke.mockClear();
  const songs = [
    { id: "vid_one", kind: "song", title: "First restored song", subtitle: "Artist", artists: [], videoId: "vid_one" },
    { id: "vid_two", kind: "song", title: "Second restored song", subtitle: "Artist", artists: [], videoId: "vid_two" },
  ];
  localStorage.setItem(
    "soluna:persistentQueue",
    JSON.stringify({ items: songs, index: 0, continuation: null, continuationKind: null }),
  );
  localStorage.setItem(
    "soluna:persistentPlayback",
    JSON.stringify({
      items: songs,
      index: 0,
      continuation: null,
      continuationKind: null,
      item: songs[0],
      position: 12,
      playing: true,
      kind: "next",
    }),
  );
  // The stored setting is off, but it only arrives after the async settings load —
  // the mount render still sees the in-code default `persistentQueue: true`.
  overrides.settings_get = async () => [{ key: "persistentQueue", value: "false" }];
  overrides.ytm_player = async () => ({
    videoId: "vid_one",
    title: "First restored song",
    artist: "Artist",
    streamUrl: "https://example.test/stream",
    mimeType: "audio/webm",
    bitrate: 128,
    expiresInSeconds: 3600,
    duration: 200,
  });
  await act(async () => {
    render(<App />);
  });
  // Wait until the stored settings have loaded and the disabled path has run: the seeded
  // queue key is cleared by that path, with or without the fix.
  await waitFor(() => expect(localStorage.getItem("soluna:persistentQueue")).toBeNull());
  // The restore must never have fired: no stream was requested and nothing is playing.
  expect(invoke).not.toHaveBeenCalledWith("ytm_player", expect.anything());
  expect(screen.queryByText("First restored song")).toBeNull();
});

it("leaves the current queue and playback alone when the setting is switched off mid-session (M3 rework)", async () => {
  const { default: App } = await import("./App");
  invoke.mockClear();
  const songs = [
    { id: "vid_one", kind: "song", title: "First restored song", subtitle: "Artist", artists: [], videoId: "vid_one" },
    { id: "vid_two", kind: "song", title: "Second restored song", subtitle: "Artist", artists: [], videoId: "vid_two" },
  ];
  localStorage.setItem(
    "soluna:persistentQueue",
    JSON.stringify({ items: songs, index: 0, continuation: null, continuationKind: null }),
  );
  localStorage.setItem(
    "soluna:persistentPlayback",
    JSON.stringify({
      items: songs,
      index: 0,
      continuation: null,
      continuationKind: null,
      item: songs[0],
      position: 12,
      playing: true,
      kind: "next",
    }),
  );
  overrides.settings_get = async () => [{ key: "persistentQueue", value: "true" }];
  overrides.ytm_player = async () => ({
    videoId: "vid_one",
    title: "First restored song",
    artist: "Artist",
    streamUrl: "https://example.test/stream",
    mimeType: "audio/webm",
    bitrate: 128,
    expiresInSeconds: 3600,
    duration: 200,
  });
  await act(async () => {
    render(<App />);
  });
  // The saved session resumes first: the queue is restored and playback starts.
  await waitFor(() => expect(screen.getByText("First restored song")).toBeTruthy());
  expect(invoke).toHaveBeenCalledWith("ytm_player", expect.anything());
  const ytmCallsBefore = invoke.mock.calls.filter(([command]) => command === "ytm_player").length;
  // Switch the setting off from the settings screen (Player and audio page).
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Player and audio/ }));
  });
  const persistentQueueToggle = await waitFor(() => screen.getByRole("checkbox", { name: /Persistent queue/ }));
  await act(async () => {
    fireEvent.click(persistentQueueToggle);
  });
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("settings_set", { key: "persistentQueue", value: "false" }));
  expect((persistentQueueToggle as HTMLInputElement).checked).toBe(false);
  // The restored queue and player are untouched: the song is still the current player item,
  // no new stream was requested, and the queue panel still lists both restored songs.
  expect(screen.getByText("First restored song")).toBeTruthy();
  expect(invoke.mock.calls.filter(([command]) => command === "ytm_player").length).toBe(ytmCallsBefore);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Open queue" }));
  });
  await waitFor(() => expect(screen.getByText("2 songs")).toBeTruthy());
  expect(screen.getByText("Second restored song")).toBeTruthy();
});

it("does not restore the persistent queue when the settings load fails (M3 rework)", async () => {
  const { default: App } = await import("./App");
  invoke.mockClear();
  const songs = [
    { id: "vid_one", kind: "song", title: "First restored song", subtitle: "Artist", artists: [], videoId: "vid_one" },
    { id: "vid_two", kind: "song", title: "Second restored song", subtitle: "Artist", artists: [], videoId: "vid_two" },
  ];
  localStorage.setItem(
    "soluna:persistentQueue",
    JSON.stringify({ items: songs, index: 0, continuation: null, continuationKind: null }),
  );
  localStorage.setItem(
    "soluna:persistentPlayback",
    JSON.stringify({
      items: songs,
      index: 0,
      continuation: null,
      continuationKind: null,
      item: songs[0],
      position: 12,
      playing: true,
      kind: "next",
    }),
  );
  // The stored settings never arrive: the load throws, so the in-code default
  // `persistentQueue: true` must not be treated as a confirmed "on".
  overrides.settings_get = async () => {
    throw new Error("settings store unavailable");
  };
  overrides.ytm_player = async () => ({
    videoId: "vid_one",
    title: "First restored song",
    artist: "Artist",
    streamUrl: "https://example.test/stream",
    mimeType: "audio/webm",
    bitrate: 128,
    expiresInSeconds: 3600,
    duration: 200,
  });
  await act(async () => {
    render(<App />);
  });
  // Wait until the failed load has been reported: the load attempt is over, so the
  // gate has had its chance to open (wrongly, before the fix).
  await waitFor(() => expect(screen.getByText(/Settings could not be loaded/)).toBeTruthy());
  // Give a restore the gate wrongly allowed time to start its stream request.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  // The restore must never have fired, and the saved queue must not have been
  // overwritten by the empty default queue either.
  expect(invoke).not.toHaveBeenCalledWith("ytm_player", expect.anything());
  expect(screen.queryByText("First restored song")).toBeNull();
  expect(localStorage.getItem("soluna:persistentQueue")).not.toBeNull();
});

it("keeps the shell working when a page fails to render (U4-014)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  // A malformed answer makes the album page throw while rendering.
  overrides.ytm_detail = async () => ({
    kind: "album",
    title: "Broken",
    subtitle: "",
    items: null,
    browseId: "MPREb_x",
  });
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  await click(screen.getByTitle("Open album"));
  expect(screen.getByRole("alert").textContent).toContain("This page could not be shown.");
  // The rest of the app still answers: closing the broken page and navigating work.
  await click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("alert")).toBeNull();
  await click(screen.getByRole("button", { name: /Library/ }));
  expect(container.querySelector("main")?.getAttribute("data-route")).toBe("/library/mix");
});

it("restores the previous queue when the next song fails to resolve (M4)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") throw new Error("stream gone");
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });
  const activeQueueItem = () => container.querySelector(".queue-item.active")?.textContent ?? "";

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song: queue is [First, Second], index 0, player is First.
  await click(playButtons()[0]);
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(2);
  expect(activeQueueItem()).toContain("First song");
  await click(container.querySelector<HTMLButtonElement>(".queue-panel .close-button")!);

  // The second song fails to resolve. The queue must roll back to the song
  // that is still playing instead of pointing at the failed track.
  await click(playButtons()[1]);
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(2);
  expect(activeQueueItem()).toContain("First song");
  expect(activeQueueItem()).not.toContain("Second song");
  // The player still shows the song that is actually playing.
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("keeps an add-to-queue edit made while the next song fails to resolve (M4 rework)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_search = async () => ({ items: [song("vid_third", "Third song")], continuation: null });
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });
  const activeQueueItem = () => container.querySelector(".queue-item.active")?.textContent ?? "";
  const queuePanelTitles = () =>
    [...container.querySelectorAll(".queue-item")].map((element) => element.textContent ?? "");

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song: queue is [First, Second], index 0, player is First.
  await click(playButtons()[0]);

  // The second song fails to resolve, slowly: the play stays in flight while the
  // user finds a third song (not yet queued) in search and adds it to the queue.
  await click(playButtons()[1]);
  const input = container.querySelector<HTMLInputElement>(".search-form input")!;
  await act(async () => {
    fireEvent.change(input, { target: { value: "third" } });
    fireEvent.submit(input.closest("form")!);
  });
  await screen.findByText("Third song");
  await click(screen.getByTitle("More options for Third song"));
  await click(await screen.findByRole("button", { name: "Add to queue" }));
  expect(screen.getByText("Added “Third song” to the Soluna queue.")).toBeTruthy();
  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(3);
  expect(activeQueueItem()).toContain("First song");
  // The add survives the rollback, in place at the end: an exact-order assertion,
  // so a merge that misplaces or duplicates a song while keeping the length would fail.
  expect(
    queuePanelTitles().map(
      (text) => ["First song", "Second song", "Third song"].find((title) => text.includes(title)) ?? text,
    ),
  ).toEqual(["First song", "Second song", "Third song"]);
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("keeps a play-next edit made while the next song fails to resolve (M4 rework)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_search = async () => ({ items: [song("vid_third", "Third song")], continuation: null });
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });
  const activeQueueItem = () => container.querySelector(".queue-item.active")?.textContent ?? "";
  const queuePanelTitles = () =>
    [...container.querySelectorAll(".queue-item")].map((element) => element.textContent ?? "");

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song: queue is [First, Second], index 0, player is First.
  await click(playButtons()[0]);

  // The second song fails to resolve, slowly: the play stays in flight while the
  // user finds a third song (not yet queued) in search and queues it to play next.
  await click(playButtons()[1]);
  const input = container.querySelector<HTMLInputElement>(".search-form input")!;
  await act(async () => {
    fireEvent.change(input, { target: { value: "third" } });
    fireEvent.submit(input.closest("form")!);
  });
  await screen.findByText("Third song");
  await click(screen.getByTitle("More options for Third song"));
  await click(await screen.findByRole("button", { name: "Play next" }));
  expect(screen.getByText("“Third song” will play next.")).toBeTruthy();
  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(3);
  expect(activeQueueItem()).toContain("First song");
  // The play-next insert survives the rollback: it lands after the song the failed
  // play was starting (Second, queue index 1 while the play was in flight), so the
  // exact order is [First, Second, Third]. An exact-order assertion, so a merge
  // that misplaces or duplicates a song while keeping the length would fail.
  expect(
    queuePanelTitles().map(
      (text) => ["First song", "Second song", "Third song"].find((title) => text.includes(title)) ?? text,
    ),
  ).toEqual(["First song", "Second song", "Third song"]);
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("honours a remove-from-queue edit made while the next song fails to resolve (M4 rework)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [
    song("vid_first", "First song"),
    song("vid_second", "Second song"),
    song("vid_third", "Third song"),
  ];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });
  const activeQueueItem = () => container.querySelector(".queue-item.active")?.textContent ?? "";
  const queuePanelText = () => container.querySelector(".queue-panel")?.textContent ?? "";

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(3);

  // Play the first song: queue is [First, Second, Third], index 0, player is First.
  await click(playButtons()[0]);
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(3);
  expect(activeQueueItem()).toContain("First song");
  await click(container.querySelector<HTMLButtonElement>(".queue-panel .close-button")!);

  // The second song fails to resolve, slowly: the play stays in flight while the
  // user removes the third song from the queue.
  await click(playButtons()[1]);
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(3);
  await click(screen.getByRole("button", { name: "Remove Third song from queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(2);
  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  // The removal survives the rollback: the third song is not resurrected, and the
  // queue still points at the song that is actually playing.
  expect(container.querySelectorAll(".queue-item")).toHaveLength(2);
  expect(activeQueueItem()).toContain("First song");
  expect(queuePanelText()).not.toContain("Third song");
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("keeps a continuation append loaded by the next-song play before it fails to resolve (M4 rework)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const first = song("vid_first", "First song");
  localStorage.setItem(
    "soluna:persistentQueue",
    JSON.stringify({ items: [first], index: 0, continuation: "cont-1", continuationKind: "next" }),
  );
  localStorage.setItem(
    "soluna:persistentPlayback",
    JSON.stringify({
      items: [first],
      index: 0,
      continuation: "cont-1",
      continuationKind: "next",
      item: first,
      position: 0,
      playing: true,
      kind: "next",
    }),
  );
  overrides.settings_get = async () => [{ key: "persistentQueue", value: "true" }];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") throw new Error("stream gone");
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.ytm_queue_continuation = async () => ({
    items: [song("vid_second", "Second song"), song("vid_third", "Third song")],
    continuation: null,
  });
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const activeQueueItem = () => container.querySelector(".queue-item.active")?.textContent ?? "";
  const queuePanelTitles = () =>
    [...container.querySelectorAll(".queue-item")].map((element) => element.textContent ?? "");

  // The saved session resumes first: the queue is [First] with a continuation, playing First.
  await waitFor(() => expect(screen.getByText("First song")).toBeTruthy());
  expect(invoke).toHaveBeenCalledWith("ytm_player", expect.anything());

  // Next loads the continuation page ([Second, Third] appended) and starts the second
  // song, which fails to resolve. The rollback must keep the appended songs: they were
  // already queued before the failed play, not conjured by it. (The append itself
  // happens inside playQueueIndex before playItem is invoked, so this test proves the
  // extended case keeps a just-loaded append — not an append landing mid-flight.)
  await click(screen.getByTitle("Next"));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(3);
  expect(activeQueueItem()).toContain("First song");
  expect(
    queuePanelTitles().map(
      (text) => ["First song", "Second song", "Third song"].find((title) => text.includes(title)) ?? text,
    ),
  ).toEqual(["First song", "Second song", "Third song"]);
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
  // The rollback keeps the live continuation: the append consumed "cont-1", so the
  // persisted queue after the rollback still has no continuation left.
  await waitFor(() => {
    const persisted = JSON.parse(localStorage.getItem("soluna:persistentQueue") ?? "null") as {
      items: { id: string }[];
      index: number;
      continuation: string | null;
    } | null;
    expect(persisted?.continuation).toBeNull();
    expect(persisted?.items.map((item) => item.id)).toEqual(["vid_first", "vid_second", "vid_third"]);
    expect(persisted?.index).toBe(0);
  });
});

it("restores the lyrics of the song that is still playing after the next song fails to resolve (M4 rework)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.fetch_lyrics = async () => ({
    provider: "Test",
    text: "First song lyric line",
    synced: false,
    matchedTitle: "First song",
    matchedArtist: "Artist",
    lines: [],
  });
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song and open its lyrics in the full player. (Closing the
  // full player would clear the lyrics too, so it stays open.)
  await click(playButtons()[0]);
  await click(screen.getByRole("button", { name: "Open synchronized lyrics" }));
  await screen.findByText("First song lyric line");

  // The second song fails to resolve, slowly. The failed play clears the lyrics first...
  await click(playButtons()[1]);
  expect(screen.queryByText("First song lyric line")).toBeNull();
  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  // ...and the rollback brings the first song's lyrics back.
  expect(screen.getByText("First song lyric line")).toBeTruthy();
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("restores shuffle after the next song fails to resolve (M4 rework)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song, then turn shuffle on.
  await click(playButtons()[0]);
  await click(screen.getByRole("button", { name: "Turn shuffle on" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Turn shuffle off" })).toBeTruthy());

  // The second song fails to resolve, slowly. Playing a new queue switches shuffle off...
  await click(playButtons()[1]);
  expect(screen.getByRole("button", { name: "Turn shuffle on" })).toBeTruthy();
  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  // ...and the rollback switches it back on.
  expect(screen.getByRole("button", { name: "Turn shuffle off" })).toBeTruthy();
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("keeps a play-next edit made while a shuffled same-queue song fails to resolve, without duplicating songs (M4 rework)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [
    song("vid_first", "First song"),
    song("vid_second", "Second song"),
    song("vid_third", "Third song"),
  ];
  overrides.ytm_search = async () => ({ items: [song("vid_fourth", "Fourth song")], continuation: null });
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  // Pin every shuffle to the identity permutation, so the failed play's reorder
  // ([Second, First, Third]) and the play-next tail shuffle are deterministic:
  // without this the merged order would depend on Math.random, not on the code.
  const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.999);
  try {
    const { default: App } = await import("./App");
    const { container } = await act(async () => render(<App />));
    const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
    const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });
    const activeQueueItem = () => container.querySelector(".queue-item.active")?.textContent ?? "";
    const queuePanelTitles = () =>
      [...container.querySelectorAll(".queue-item")].map((element) => element.textContent ?? "");
    const queueTitlesInOrder = () =>
      queuePanelTitles().map(
        (text) =>
          ["First song", "Second song", "Third song", "Fourth song"].find((title) => text.includes(title)) ?? text,
      );

    await click(screen.getByRole("button", { name: /Library/ }));
    await click(screen.getByRole("button", { name: /Liked Songs/ }));
    await screen.findByText("First song");
    expect(playButtons()).toHaveLength(3);

    // Play the first song, then turn shuffle on: queue is [First, Second, Third], index 0.
    await click(playButtons()[0]);
    await click(screen.getByRole("button", { name: "Turn shuffle on" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Turn shuffle off" })).toBeTruthy());

    // Play the second song from the queue panel: a same-queue play, so shuffle
    // reorders the queue to [Second, First, Third] before the slow resolve.
    await click(screen.getByRole("button", { name: "Open queue" }));
    expect(container.querySelectorAll(".queue-item")).toHaveLength(3);
    await click(container.querySelectorAll<HTMLButtonElement>(".queue-item-play")[1]);

    // While the second song fails to resolve, slowly, the user finds a fourth
    // song in search and queues it to play next.
    const input = container.querySelector<HTMLInputElement>(".search-form input")!;
    await act(async () => {
      fireEvent.change(input, { target: { value: "fourth" } });
      fireEvent.submit(input.closest("form")!);
    });
    await screen.findByText("Fourth song");
    await click(screen.getByTitle("More options for Fourth song"));
    await click(await screen.findByRole("button", { name: "Play next" }));
    expect(screen.getByText("“Fourth song” will play next.")).toBeTruthy();
    await act(async () => secondPlay.resolve(undefined));
    expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
    await click(screen.getByRole("button", { name: "Open queue" }));
    // The rollback restores the pre-play order with the play-next insert kept
    // after the second song: exactly [First, Second, Fourth, Third] — no
    // resurrected songs, no duplicates, still playing the first song.
    expect(container.querySelectorAll(".queue-item")).toHaveLength(4);
    expect(queueTitlesInOrder()).toEqual(["First song", "Second song", "Fourth song", "Third song"]);
    expect(activeQueueItem()).toContain("First song");
    expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
  } finally {
    randomSpy.mockRestore();
  }
});

it("keeps the second copy of a duplicated song active when the next song fails to resolve (M4 correction)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [
    song("vid_dup", "Same song"),
    song("vid_dup", "Same song"),
    song("vid_second", "Second song"),
  ];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "Same song",
      artist: "Artist",
      streamUrl: "https://example.test/dup.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });
  const queueItems = () => [...container.querySelectorAll(".queue-item")];

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("Second song");
  expect(playButtons()).toHaveLength(3);

  // Play the SECOND copy of the duplicated song: queue is [Same, Same, Second],
  // index 1, player is the second copy. The setup assertion pins the second row
  // active — if the app ever resolved the click to the first copy, this fails here,
  // not in the rollback assertion below.
  await click(playButtons()[1]);
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(queueItems()).toHaveLength(3);
  expect(queueItems()[1].classList.contains("active")).toBe(true);
  expect(queueItems()[0].classList.contains("active")).toBe(false);
  await click(container.querySelector<HTMLButtonElement>(".queue-panel .close-button")!);

  // The next song fails to resolve, slowly. The rollback must keep the second copy
  // active: the old first-occurrence lookup moved the highlight to the first copy.
  await click(playButtons()[2]);
  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(queueItems()).toHaveLength(3);
  expect(queueItems()[1].classList.contains("active")).toBe(true);
  expect(queueItems()[0].classList.contains("active")).toBe(false);
  expect(container.querySelector(".player-dock")?.textContent).toContain("Same song");
});

it("leaves no song active when the playing song is removed while the next song fails to resolve (M4 correction)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [
    song("vid_first", "First song"),
    song("vid_second", "Second song"),
    song("vid_third", "Third song"),
  ];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(3);

  // Play the first song, then start the second song, which fails to resolve slowly.
  await click(playButtons()[0]);
  await click(playButtons()[1]);

  // While the play is in flight, remove the song that is still playing from the queue.
  await click(screen.getByRole("button", { name: "Open queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(3);
  await click(screen.getByRole("button", { name: "Remove First song from queue" }));
  expect(container.querySelectorAll(".queue-item")).toHaveLength(2);
  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  // The playing song is gone from the queue: no row is highlighted, instead of the
  // old fallback pointing at the first remaining song. The player still shows it.
  expect(container.querySelectorAll(".queue-item")).toHaveLength(2);
  expect(container.querySelector(".queue-item.active")).toBeNull();
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("keeps lyrics opened for another song while the next song fails to resolve (M4 correction)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const secondPlay = deferred<unknown>();
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_search = async () => ({ items: [song("vid_third", "Third song")], continuation: null });
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    if (videoId === "vid_second") {
      await secondPlay.promise;
      throw new Error("stream gone");
    }
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.fetch_lyrics = async (args) => {
    const title = (args as { title?: string } | null)?.title ?? "";
    const line = title === "Third song" ? "Third song lyric line" : "First song lyric line";
    return {
      provider: "Test",
      text: line,
      synced: false,
      matchedTitle: title,
      matchedArtist: "Artist",
      lines: [],
    };
  };
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song and open its lyrics in the full player.
  await click(playButtons()[0]);
  await click(screen.getByRole("button", { name: "Open synchronized lyrics" }));
  await screen.findByText("First song lyric line");

  // The second song fails to resolve, slowly. The failed play clears the lyrics first...
  await click(playButtons()[1]);
  expect(screen.queryByText("First song lyric line")).toBeNull();

  // ...and while it is in flight the user opens the lyrics of a third song from search.
  const input = container.querySelector<HTMLInputElement>(".search-form input")!;
  await act(async () => {
    fireEvent.change(input, { target: { value: "third" } });
    fireEvent.submit(input.closest("form")!);
  });
  await screen.findByText("Third song");
  await click(screen.getByRole("button", { name: "Lyrics" }));
  await screen.findByText("Third song lyric line");

  await act(async () => secondPlay.resolve(undefined));
  expect(screen.getByText("Playback unavailable: stream gone")).toBeTruthy();
  // The rollback must not overwrite the third song's lyrics with the first song's.
  expect(screen.getByText("Third song lyric line")).toBeTruthy();
  expect(screen.queryByText("First song lyric line")).toBeNull();
  expect(container.querySelector(".player-dock")?.textContent).toContain("First song");
});

it("prefetches the next song's lyrics once lyrics were opened this session (PR 1)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.fetch_lyrics = async () => ({
    provider: "Test",
    text: "First song lyric line",
    synced: false,
    matchedTitle: "First song",
    matchedArtist: "Artist",
    lines: [],
  });
  const { default: App } = await import("./App");
  await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song, then open its lyrics: that sets the session flag, so the
  // gate is open from here on.
  await click(playButtons()[0]);
  await click(screen.getByRole("button", { name: "Open synchronized lyrics" }));
  await screen.findByText("First song lyric line");

  // Re-play the first song. The gated fire in playItem must now prefetch the
  // second song's lyrics through fetch_lyrics. Filtering by "Second song" makes
  // the assertion unambiguous: only the prefetch can produce it (the on-demand
  // call for the first song has title "First song").
  invoke.mockClear();
  await click(playButtons()[0]);
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      "fetch_lyrics",
      expect.objectContaining({
        title: "Second song",
        artist: "Artist",
        duration: -1,
        album: null,
        id: "vid_second",
        requestId: expect.any(String),
      }),
    ),
  );
});

it("does not prefetch the next song's lyrics when lyrics were never opened (PR 1)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.fetch_lyrics = async () => ({
    provider: "Test",
    text: "First song lyric line",
    synced: false,
    matchedTitle: "First song",
    matchedArtist: "Artist",
    lines: [],
  });
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song with the gate closed (lyrics never opened), then re-play
  // it. The second play's ytm_player call proves the replay ran; the waitFor poll
  // runs on a macrotask, so by the time it observes the call, the playItem
  // continuation — setPlayer and the gate evaluation — has already run.
  await click(playButtons()[0]);
  await waitFor(() => expect(container.querySelector(".player-dock")?.textContent).toContain("First song"));
  invoke.mockClear();
  await click(playButtons()[0]);
  await waitFor(() => expect(invoke.mock.calls.filter(([command]) => command === "ytm_player")).toHaveLength(1));
  expect(
    invoke.mock.calls.filter(
      ([command, args]) => command === "fetch_lyrics" && (args as { title?: string })?.title === "Second song",
    ),
  ).toHaveLength(0);
});

it("aborts the in-flight lyrics prefetch when the next song is played (PR 1)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const prefetchLyrics = deferred<unknown>();
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.fetch_lyrics = async () => ({
    provider: "Test",
    text: "First song lyric line",
    synced: false,
    matchedTitle: "First song",
    matchedArtist: "Artist",
    lines: [],
  });
  const { default: App } = await import("./App");
  await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the first song and open its lyrics, so the gate is open.
  await click(playButtons()[0]);
  await click(screen.getByRole("button", { name: "Open synchronized lyrics" }));
  await screen.findByText("First song lyric line");

  // Hold the next prefetch in flight, then re-play the first song: the gate is
  // open, so the prefetch for the second song fires and stays pending.
  overrides.fetch_lyrics = async () => prefetchLyrics.promise;
  invoke.mockClear();
  await click(playButtons()[0]);
  let prefetchRequestId = "";
  await waitFor(() => {
    const call = invoke.mock.calls.find(
      ([command, args]) => command === "fetch_lyrics" && (args as { title?: string })?.title === "Second song",
    );
    expect(call).toBeTruthy();
    prefetchRequestId = (call![1] as { requestId: string }).requestId;
  });
  expect(typeof prefetchRequestId).toBe("string");
  expect(prefetchRequestId.length).toBeGreaterThan(0);

  // Playing the second song aborts the in-flight prefetch at the top of playItem.
  await click(playButtons()[1]);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("request_cancel", { requestId: prefetchRequestId }));

  // Let the held prefetch settle so nothing is left pending.
  await act(async () => prefetchLyrics.resolve(undefined));
});

// Shared helper for the PR 2 wiring tests: fire a timeupdate on the <audio> element with
// the given position, as the browser does ~4 times a second while a song plays. jsdom has
// no real media, so currentTime/duration are defined on the element for the event.
const fireTimeUpdate = async (container: HTMLElement, currentTime: number, duration: number) => {
  const audio = container.querySelector(".native-audio") as HTMLAudioElement;
  Object.defineProperty(audio, "currentTime", { value: currentTime, configurable: true, writable: true });
  Object.defineProperty(audio, "duration", { value: duration, configurable: true, writable: true });
  await act(async () => void fireEvent.timeUpdate(audio));
};

it("prefetches the next song's audio near the end of the current song, once per session (PR 2)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.player_cache_usage = async () => ({ bytes: 0, songs: 0, limitMb: 2048 });
  overrides.player_cache_prefetch = async () => undefined;
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  await click(playButtons()[0]);
  await waitFor(() => expect(container.querySelector(".player-dock")?.textContent).toContain("First song"));

  // 30s left of a 200s song: the near-end trigger fires the audio prefetch for the
  // second song (only the prefetch can produce this call).
  invoke.mockClear();
  await fireTimeUpdate(container, 170, 200);
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      "player_cache_prefetch",
      expect.objectContaining({ videoId: "vid_second", audioQuality: "auto", requestId: expect.any(String) }),
    ),
  );
  expect(invoke.mock.calls.filter(([command]) => command === "player_cache_usage")).toHaveLength(1);

  // A second near-end tick in the same playback session must not fire again.
  await fireTimeUpdate(container, 175, 200);
  expect(invoke.mock.calls.filter(([command]) => command === "player_cache_prefetch")).toHaveLength(1);
  expect(invoke.mock.calls.filter(([command]) => command === "player_cache_usage")).toHaveLength(1);
});

it("does not prefetch the next song's audio while the song is far from its end (PR 2)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.player_cache_usage = async () => ({ bytes: 0, songs: 0, limitMb: 2048 });
  overrides.player_cache_prefetch = async () => undefined;
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  await click(playButtons()[0]);
  await waitFor(() => expect(container.querySelector(".player-dock")?.textContent).toContain("First song"));

  // 100s left: the threshold is 30s, so the trigger must not call the module at all.
  invoke.mockClear();
  await fireTimeUpdate(container, 100, 200);
  // A macrotask, so any prefetch the tick might have started has landed by now.
  await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)));
  expect(invoke.mock.calls.filter(([command]) => command === "player_cache_prefetch")).toHaveLength(0);
  expect(invoke.mock.calls.filter(([command]) => command === "player_cache_usage")).toHaveLength(0);
});

it("does not prefetch the next song's audio at the end of the queue (PR 2)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.player_cache_usage = async () => ({ bytes: 0, songs: 0, limitMb: 2048 });
  overrides.player_cache_prefetch = async () => undefined;
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  // Play the second song (last in the queue), then tick near its end: there is no
  // next song, so the trigger must not call the module at all.
  await click(playButtons()[1]);
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("ytm_player", expect.objectContaining({ videoId: "vid_second" })),
  );
  invoke.mockClear();
  await fireTimeUpdate(container, 170, 200);
  await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)));
  expect(invoke.mock.calls.filter(([command]) => command === "player_cache_prefetch")).toHaveLength(0);
  expect(invoke.mock.calls.filter(([command]) => command === "player_cache_usage")).toHaveLength(0);
});

it("aborts the in-flight audio prefetch when the next song is played (PR 2)", async () => {
  const song = (id: string, title: string) => ({
    id,
    kind: "song",
    title,
    subtitle: "Artist",
    artists: [],
    videoId: id,
  });
  const prefetchAudio = deferred<unknown>();
  overrides.library_liked_songs = async () => [song("vid_first", "First song"), song("vid_second", "Second song")];
  overrides.ytm_player = async (args) => {
    const { videoId } = args as { videoId: string };
    return {
      videoId,
      title: "First song",
      artist: "Artist",
      streamUrl: "https://example.test/first.mp3",
      mimeType: "audio/mpeg",
      bitrate: 128,
      expiresInSeconds: 3600,
      duration: 200,
    };
  };
  overrides.player_cache_usage = async () => ({ bytes: 0, songs: 0, limitMb: 2048 });
  overrides.player_cache_prefetch = async () => prefetchAudio.promise;
  const { default: App } = await import("./App");
  const { container } = await act(async () => render(<App />));
  const click = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
  const playButtons = () => screen.getAllByRole("button", { name: "Play in Soluna" });

  await click(screen.getByRole("button", { name: /Library/ }));
  await click(screen.getByRole("button", { name: /Liked Songs/ }));
  await screen.findByText("First song");
  expect(playButtons()).toHaveLength(2);

  await click(playButtons()[0]);
  await waitFor(() => expect(container.querySelector(".player-dock")?.textContent).toContain("First song"));

  // Fire near the end: the prefetch for the second song starts and stays pending.
  invoke.mockClear();
  await fireTimeUpdate(container, 170, 200);
  let prefetchRequestId = "";
  await waitFor(() => {
    const call = invoke.mock.calls.find(([command]) => command === "player_cache_prefetch");
    expect(call).toBeTruthy();
    prefetchRequestId = (call![1] as { requestId: string }).requestId;
  });
  expect(typeof prefetchRequestId).toBe("string");
  expect(prefetchRequestId.length).toBeGreaterThan(0);

  // Playing the second song aborts the in-flight prefetch at the top of playItem.
  await click(playButtons()[1]);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("request_cancel", { requestId: prefetchRequestId }));

  // Let the held prefetch settle so nothing is left pending.
  await act(async () => prefetchAudio.resolve(undefined));
});

it("keeps --soluna-topbar-height in sync with the measured header height (blur strip)", async () => {
  // jsdom has no ResizeObserver and no layout (getBoundingClientRect is 0),
  // so the effect's measurement is driven by a mocked observer + rect here.
  // Before the fix no code sets the variable at all, so this fails there.
  const callbacks: Array<() => void> = [];
  const OriginalResizeObserver = globalThis.ResizeObserver;
  class MockResizeObserver {
    constructor(callback: () => void) {
      callbacks.push(callback);
    }
    observe() {}
    disconnect() {}
    unobserve() {}
  }
  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  const { default: App } = await import("./App");
  try {
    await act(async () => {
      render(<App />);
    });
    const header = document.querySelector(".topbar") as HTMLElement;
    expect(header).not.toBeNull();
    // Desktop header: the variable follows the measured 72px.
    let measuredHeight = 72;
    header.getBoundingClientRect = () => ({ height: measuredHeight }) as unknown as DOMRect;
    expect(callbacks.length).toBeGreaterThan(0);
    await act(async () => {
      callbacks[0]();
    });
    expect(document.documentElement.style.getPropertyValue("--soluna-topbar-height")).toBe("72px");
    // Narrow width: the header grows to 128px and the variable follows on resize.
    measuredHeight = 128;
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(document.documentElement.style.getPropertyValue("--soluna-topbar-height")).toBe("128px");
  } finally {
    globalThis.ResizeObserver = OriginalResizeObserver;
    document.documentElement.style.removeProperty("--soluna-topbar-height");
  }
});
