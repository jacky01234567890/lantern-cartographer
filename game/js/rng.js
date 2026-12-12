// rng.js — deterministic randomness for Lantern Cartographer.
//
// Every maze, speckle and firefly is derived from a seed, so a level is the
// same on every visit and the screenshot states are perfectly reproducible.
// Nothing here touches Math.random.

/**
 * Turn any string or number into a 32-bit seed (FNV-1a style mixing).
 * @param {string|number} value
 * @returns {number} unsigned 32-bit integer
 */
export function hashSeed(value) {
  const text = String(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
    hash ^= hash >>> 13;
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/**
 * A small fast PRNG (mulberry32). Same seed, same stream, every time.
 * @param {string|number} seed
 * @returns {{next:Function, range:Function, int:Function, pick:Function, shuffle:Function, chance:Function}}
 */
export function createRng(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,
    /** Float in [min, max). */
    range(min, max) {
      return min + next() * (max - min);
    },
    /** Integer in [min, max] inclusive. */
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    /** One element of a non-empty array. */
    pick(items) {
      return items[Math.floor(next() * items.length)];
    },
    /** True with the given probability. */
    chance(probability) {
      return next() < probability;
    },
    /** In-place Fisher–Yates shuffle; returns the same array. */
    shuffle(items) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const tmp = items[i];
        items[i] = items[j];
        items[j] = tmp;
      }
      return items;
    },
  };
}

/**
 * A stable pseudo-random value in [0, 1) for a single tile, used for leaf
 * speckles and stone grain so decoration never flickers between frames.
 */
export function tileNoise(seed, x, y, salt = 0) {
  let h = hashSeed(seed) ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b);
  h ^= Math.imul(salt + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Clamp a number into [min, max]. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Linear interpolation between a and b. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Smooth ease used for tile-to-tile walking. */
export function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
