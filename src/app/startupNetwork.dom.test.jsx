// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useStartupPreload } from "./useStartupPreload.js";
import { useAuthSession } from "./useAuthSession.js";
import ConnectionNotice from "./ConnectionNotice.jsx";
import { api } from "../api/client.js";
import { preloadLoginAssets } from "../shared/preloadAssets.js";
vi.mock("../api/client.js", () => ({ api: vi.fn(), configureAuthRefresh: vi.fn() }));
vi.mock("./homeReadyPreload.js", () => ({ preloadHomeReady: async () => {} }));
vi.mock("./characterCatalog.js", () => ({ loadPublicCharacterCatalog: async () => ({}) }));
vi.mock("./musicTrackCatalog.js", () => ({ loadMusicTrackCatalog: async () => { throw Object.assign(new Error("503"), { status: 503 }); } }));
vi.mock("../shared/preloadAssets.js", async (importOriginal) => ({
  ...await importOriginal(), preloadLoginAssets: vi.fn(async () => {})
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });
function args() {
  return { token: "valid", fallbackCharacters: {}, matchSuccessRef: { current: null }, roomRef: { current: null }, viewRef: { current: "preloading" },
    refreshSiteSettings: async () => {}, ...Object.fromEntries(["AssetProgress", "Characters", "LobbyStats", "MatchStart", "MatchSuccess", "MusicTracks", "Room", "ShowHouse", "ShowLeaderboard", "ShowShop", "ShowWarehouse", "ShowWatch", "Token", "User", "View", "StartupError"].map((name) => [`set${name}`, vi.fn()])) };
}
describe("startup network recovery", () => {
  test("includes live catalog images and waits for the startup manifest before entering home", async () => {
    vi.useFakeTimers();
    api.mockImplementation(async (url) => url === "/api/me"
      ? { user: { id: "u" } }
      : { items: [{ imageUrl: `${url}/item.webp` }] });
    let release;
    preloadLoginAssets.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const options = args();
    renderHook(() => useStartupPreload(options));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    const [assets] = preloadLoginAssets.mock.calls[0];
    expect(assets.criticalImages).toEqual(expect.arrayContaining([
      "/api/shop/item.webp", "/api/items/inventory/item.webp", "/api/recruitment/item.webp"
    ]));
    expect(assets.homeAudio.length).toBeGreaterThan(0);
    expect(options.setView).not.toHaveBeenCalledWith("home");
    await act(async () => { release(); await vi.advanceTimersByTimeAsync(2000); });
    expect(options.setView).toHaveBeenCalledWith("home");
  });
  test("a late home preload failure does not cover a recovered match with a stale error", async () => {
    api.mockResolvedValue({ user: { id: "u" } });
    let rejectAssets;
    preloadLoginAssets.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectAssets = reject; }));
    const options = args();
    renderHook(() => useStartupPreload(options));
    await waitFor(() => expect(rejectAssets).toBeTypeOf("function"));
    options.roomRef.current = { code: "recovered-room" };
    options.viewRef.current = "room";
    await act(async () => { rejectAssets(new Error("offline")); });
    expect(options.setStartupError).not.toHaveBeenCalledWith(expect.objectContaining({ source: "preload" }));
    expect(options.setToken).not.toHaveBeenCalled();
    expect(options.setView).not.toHaveBeenCalledWith("home");
  });
  test("100% waits for settings, holds two seconds, and unmount cancels entry", async () => {
    vi.useFakeTimers();
    api.mockImplementation(async (url) => url === "/api/me" ? { user: { id: "u" } } : { items: [] });
    let releaseSettings;
    const options = args();
    options.refreshSiteSettings = () => new Promise(resolve => { releaseSettings = resolve; });
    const { unmount } = renderHook(() => useStartupPreload(options));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(options.setAssetProgress).not.toHaveBeenCalledWith(1);
    await act(async () => { releaseSettings(); await vi.advanceTimersByTimeAsync(0); });
    expect(options.setAssetProgress).toHaveBeenLastCalledWith(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1999); });
    expect(options.setView).not.toHaveBeenCalledWith("home");
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(options.setView).toHaveBeenCalledWith("home");
    unmount();

    const next = args();
    const mounted = renderHook(() => useStartupPreload(next));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(next.setAssetProgress).toHaveBeenLastCalledWith(1);
    mounted.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(next.setView).not.toHaveBeenCalledWith("home");
  });
  test("a music 503 falls back while authenticated startup still enters home", async () => {
    api.mockImplementation(async (url) => url === "/api/me" ? { user: { id: "u" } } : { items: [] });
    const options = args();
    renderHook(() => useStartupPreload(options));
    await waitFor(() => expect(options.setView).toHaveBeenCalledWith("home"), { timeout: 3500 });
    expect(options.setToken).not.toHaveBeenCalled();
    expect(options.setMusicTracks).toHaveBeenCalled();
  });
  test("a me 503 preserves session and a retry restores startup; a confirmed 401 logs out", async () => {
    api.mockRejectedValue(Object.assign(new Error("busy"), { status: 503 }));
    const options = args();
    const { rerender } = renderHook(({ key }) => useStartupPreload({ ...options, retryKey: key }), { initialProps: { key: 0 } });
    await waitFor(() => expect(options.setStartupError).toHaveBeenCalledWith({ source: "preload", message: "暂时无法加载账号，请检查网络后重试" }));
    expect(options.setToken).not.toHaveBeenCalled();
    api.mockImplementation(async (url) => url === "/api/me" ? { user: { id: "u" } } : { items: [] });
    rerender({ key: 1 });
    await waitFor(() => expect(options.setView).toHaveBeenCalledWith("home"), { timeout: 3500 });
    api.mockRejectedValue(Object.assign(new Error("expired"), { status: 401 }));
    rerender({ key: 2 });
    await waitFor(() => expect(options.setToken).toHaveBeenCalledWith(""));
  });
  test("a refresh 503 remains retryable without deleting the cached session", async () => {
    api.mockRejectedValue(Object.assign(new Error("unavailable"), { status: 503 }));
    const options = { ...args(), updateUser: vi.fn(), showToast: vi.fn() };
    const { result } = renderHook(() => useAuthSession(options));
    await waitFor(() => expect(options.setStartupError).toHaveBeenCalledWith(expect.objectContaining({ source: "auth" })));
    expect(options.setToken).not.toHaveBeenCalled();
    api.mockResolvedValue({ token: "renewed", user: { id: "u" } });
    await act(async () => { await result.current({ silent: true }); });
    expect(options.setToken).toHaveBeenCalledWith("renewed");
  });
  test("connection loss is visible and its listener is removed on reconnect/unmount", () => {
    const listeners = new Map();
    const socket = { connected: true, on: (event, callback) => listeners.set(event, callback), off: vi.fn() };
    const { unmount } = render(<ConnectionNotice socket={socket} />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => listeners.get("disconnect")());
    expect(screen.getByRole("status").textContent).toContain("正在重连");
    act(() => listeners.get("connect")());
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    expect(socket.off).toHaveBeenCalledTimes(3);
    const retry = vi.fn();
    render(<ConnectionNotice startupError={{ message: "加载失败" }} onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
