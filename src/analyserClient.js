import { analyserConfig } from './config.js';

// Asks chess-analyse-nyp for every legal move in a position, best first. Results are cached per position, so moving
// back and forth does not start the engine again. Throws if the server cannot be reached or answers with an error.
export function createMoveAnalyser({ cacheSize = 200 } = {}) {
  const cache = new Map();

  async function evaluateMoves(fen) {
    const { baseUrl, timeoutMs, defaultDepth } = analyserConfig;
    const key = `${baseUrl} ${defaultDepth} ${fen}`;
    if (cache.has(key)) return cache.get(key);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${baseUrl}/api/position/moves`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fen, depth: defaultDepth }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`chess-analyse-nyp answered ${response.status}`);
      const result = await response.json();
      cache.set(key, result);
      if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  return { evaluateMoves };
}
