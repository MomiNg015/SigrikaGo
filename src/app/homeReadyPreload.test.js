import { expect, it, vi } from "vitest";
import { preloadHomeReady } from "./homeReadyPreload.js";
it("waits for required fonts and dependencies while leaving IRIS to its window", async () => {
  let release;
  const loadFont = vi.fn(async () => []);
  let ready = false;
  const pending = preloadHomeReady({ loaders: [() => new Promise(resolve => { release = resolve; })], loadFont }).then(() => { ready = true; });
  await Promise.resolve();
  expect(ready).toBe(false);
  expect(loadFont).toHaveBeenCalledWith('400 16px "Sigrika Window Title"');
  expect(loadFont).not.toHaveBeenCalledWith('400 16px "IRIS Dotted Songti Circle"');
  release(); await pending;
  expect(ready).toBe(true);
});

it("settles failed and stalled window modules within the startup limit", async () => {
  await expect(preloadHomeReady({
    loaders: [() => new Promise(() => {}), () => { throw new Error("404"); }],
    loadFont: async () => [],
    timeoutMs: 20
  })).resolves.toBeUndefined();
});

it("bounds a stalled required font", async () => {
  await expect(preloadHomeReady({ loaders: [], loadFont: () => new Promise(() => {}), timeoutMs: 20 })).rejects.toThrow("字体加载超时");
});
