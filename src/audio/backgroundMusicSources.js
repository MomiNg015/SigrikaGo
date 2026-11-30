const MAX_PRELOADED_BYTES = 16 * 1024 * 1024;
const preloadedSources = new Map();
let preloadedBytes = 0;

export async function fetchBackgroundSource(src) {
  const response = await fetch(src);
  if (response?.ok === false) {
    const error = new Error(`Failed to load background music: ${src}`);
    error.status = response.status;
    throw error;
  }
  return response.arrayBuffer();
}

export async function preloadBackgroundSource(src, { retain = false } = {}) {
  if (retain && preloadedSources.has(src)) return;
  const bytes = await fetchBackgroundSource(src);
  if (!retain || preloadedSources.has(src) || bytes.byteLength > MAX_PRELOADED_BYTES) return;
  while (preloadedBytes + bytes.byteLength > MAX_PRELOADED_BYTES) {
    takePreloadedBackgroundSource(preloadedSources.keys().next().value);
  }
  preloadedSources.set(src, bytes);
  preloadedBytes += bytes.byteLength;
}

export function takePreloadedBackgroundSource(src) {
  const bytes = preloadedSources.get(src);
  if (bytes) {
    preloadedSources.delete(src);
    preloadedBytes -= bytes.byteLength;
  }
  return bytes;
}
