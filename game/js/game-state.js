// game-state.js — the rules of Lantern Cartographer.
//
// One plain state object holds a run: the maze, the cartographer, the oil
// in the lantern, the thread on the spool, compass charges, what has been
// mapped, and the score. main.js drives time and input; this module decides
// what a step costs, what a pickup gives, and when a level is won or lost.

import { LEVELS, levelAt } from './levels.js';
import {
  generateMaze, canWalk, cellDegree, distanceField, cellIndex, DIRECTIONS,
} from './maze-generator.js';
import { createRng, clamp } from './rng.js';

export const PICKUP_INFO = {
  oil: { label: 'Lantern oil', score: 25 },
  thread: { label: 'Thread spool', score: 25 },
  compass: { label: 'Compass charge', score: 40 },
  star: { label: 'Atlas star', score: 100 },
};

/** Key for a cell in Sets/Maps. */
export function cellKey(x, y) {
  return `${x},${y}`;
}

/**
 * Create a fresh run of a level.
 * @param {number} levelIndex
 * @param {string} seed run seed (level id + attempt), deterministic per seed
 */
export function createRun(levelIndex, seed) {
  const level = levelAt(levelIndex);
  const maze = generateMaze(level, seed);
  const state = {
    screen: 'playing', // menu | playing | paused | complete | failed
    levelIndex,
    level,
    maze,
    seed,
    player: { x: maze.start.x, y: maze.start.y, facing: 'east' },
    // Smooth walking: render position in cell units, eased toward the cell.
    renderX: maze.start.x,
    renderY: maze.start.y,
    walkFrom: null,
    walkTo: null,
    walkT: 1,
    moveQueue: [],
    heldDirection: null,
    oil: level.startOil,
    threadLeft: level.startThread,
    threadOn: false,
    threadTrail: [], // ordered cells the thread passes through
    threadCells: new Set(),
    compassCharges: level.startCompass,
    compassUntil: 0, // elapsed-seconds timestamp when the needle fades
    explored: new Set(),
    pickups: new Map(), // cellKey -> {kind, x, y}
    starsCollected: 0,
    starsTotal: level.pickups.star,
    steps: 0,
    elapsed: 0,
    score: 0,
    deadEndsHit: 0,
    message: '',
    messageUntil: 0,
    bumpAt: 0,
    bumpDirection: null,
    lowOilWarned: false,
    finishedAt: null,
    rating: 0,
    events: [], // sound/particle cues drained by main.js each frame
    shotMode: false,
  };
  placePickups(state);
  revealAround(state, state.player.x, state.player.y);
  return state;
}

/**
 * Scatter pickups: stars and supplies favour dead ends and far corners, so
 * exploring wrong turns is rewarded even though it costs oil.
 */
function placePickups(state) {
  const { maze, level } = state;
  const rng = createRng(`pickups:${state.seed}`);
  const dist = distanceField(maze, maze.start);
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (x === maze.start.x && y === maze.start.y) continue;
      if (x === maze.exit.x && y === maze.exit.y) continue;
      const d = dist[cellIndex(maze, x, y)];
      if (d < 4) continue; // nothing free beside the start
      const deadEndBonus = cellDegree(maze, x, y) === 1 ? 14 : 0;
      candidates.push({ x, y, weight: d + deadEndBonus + rng.range(0, 10) });
    }
  }
  candidates.sort((a, b) => b.weight - a.weight);

  // Take from the most tempting cells, but keep pickups spread apart.
  const chosen = [];
  for (const cell of candidates) {
    if (chosen.length >= 40) break;
    if (chosen.some((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) < 3)) continue;
    chosen.push(cell);
  }
  rng.shuffle(chosen);

  const kinds = [];
  for (const [kind, count] of Object.entries(level.pickups)) {
    for (let i = 0; i < count; i++) kinds.push(kind);
  }
  kinds.forEach((kind, i) => {
    const cell = chosen[i];
    if (!cell) return;
    state.pickups.set(cellKey(cell.x, cell.y), { kind, x: cell.x, y: cell.y });
  });
}

/**
 * Mark the map around a cell as drawn: the cell itself plus neighbours the
 * lantern light reaches through open passages (and one step beyond, faintly
 * remembered — the minimap shows all of these as mapped).
 */
export function revealAround(state, x, y) {
  const { maze } = state;
  state.explored.add(cellKey(x, y));
  for (const dir of DIRECTIONS) {
    if (!canWalk(maze, x, y, dir)) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    state.explored.add(cellKey(nx, ny));
    for (const dir2 of DIRECTIONS) {
      if (canWalk(maze, nx, ny, dir2)) {
        state.explored.add(cellKey(nx + dir2.dx, ny + dir2.dy));
      }
    }
  }
}

/** Fraction of the maze mapped so far, 0..1. */
export function exploredFraction(state) {
  return state.explored.size / (state.maze.cols * state.maze.rows);
}

/** Has the exit gate been seen (mapped) yet? */
export function exitSeen(state) {
  return state.explored.has(cellKey(state.maze.exit.x, state.maze.exit.y));
}

/** Show a short message line in the HUD. */
export function showMessage(state, text, seconds = 2.6) {
  state.message = text;
  state.messageUntil = state.elapsed + seconds;
}

function emit(state, type, data = {}) {
  state.events.push({ type, ...data });
}

/**
 * Attempt one step. Returns true if the cartographer moved.
 * Costs: thread while laying it; oil on entering a fresh dead end.
 */
export function stepInDirection(state, dir) {
  if (state.screen !== 'playing') return false;
  const { maze, player } = state;
  player.facing = dir.name;
  if (!canWalk(maze, player.x, player.y, dir)) {
    state.bumpAt = state.elapsed;
    state.bumpDirection = dir;
    emit(state, 'bump');
    return false;
  }

  state.walkFrom = { x: player.x, y: player.y };
  player.x += dir.dx;
  player.y += dir.dy;
  state.walkTo = { x: player.x, y: player.y };
  state.walkT = 0;
  state.steps++;
  emit(state, 'footstep');
  revealAround(state, player.x, player.y);

  if (state.threadOn) layThreadAt(state, player.x, player.y);
  collectPickupAt(state, player.x, player.y);
  checkDeadEnd(state, player.x, player.y);
  checkExit(state);
  return true;
}

/** Lay (or extend) the glowing thread through a cell. */
function layThreadAt(state, x, y) {
  const key = cellKey(x, y);
  if (state.threadCells.has(key)) return;
  if (state.threadLeft <= 0) {
    state.threadOn = false;
    showMessage(state, 'The spool is empty — find another thread spool.');
    emit(state, 'thread-empty');
    return;
  }
  state.threadLeft--;
  state.threadCells.add(key);
  state.threadTrail.push({ x, y });
}

/** Toggle thread-laying on/off (key T). Turning on seeds the current cell. */
export function toggleThread(state) {
  if (state.screen !== 'playing') return;
  if (!state.threadOn && state.threadLeft <= 0) {
    showMessage(state, 'No thread left on the spool.');
    emit(state, 'bump');
    return;
  }
  state.threadOn = !state.threadOn;
  if (state.threadOn) {
    layThreadAt(state, state.player.x, state.player.y);
    showMessage(state, 'Laying thread — it will mark your way back.');
  } else {
    showMessage(state, 'Thread tied off.');
  }
  emit(state, 'thread');
}

/**
 * Fire the compass (key C): for a few seconds a needle over the cartographer
 * points at the gate and the map pulses. Costs one charge.
 */
export function useCompass(state) {
  if (state.screen !== 'playing') return false;
  if (state.compassCharges <= 0) {
    showMessage(state, 'No compass charges left.');
    emit(state, 'bump');
    return false;
  }
  state.compassCharges--;
  state.compassUntil = state.elapsed + 4.5;
  showMessage(state, 'The needle swings toward the gate…');
  emit(state, 'compass');
  return true;
}

/** Is the compass needle currently showing? */
export function compassActive(state) {
  return state.elapsed < state.compassUntil;
}

/** Pick up whatever lies on a cell. */
function collectPickupAt(state, x, y) {
  const key = cellKey(x, y);
  const pickup = state.pickups.get(key);
  if (!pickup) return;
  state.pickups.delete(key);
  state.score += PICKUP_INFO[pickup.kind].score;
  if (pickup.kind === 'oil') {
    state.oil = clamp(state.oil + 32, 0, 100);
    showMessage(state, 'Lantern oil +32 — the flame stands taller.');
  } else if (pickup.kind === 'thread') {
    state.threadLeft += 45;
    showMessage(state, 'Thread spool +45 — more line for the way back.');
  } else if (pickup.kind === 'compass') {
    state.compassCharges += 1;
    showMessage(state, 'Compass charge +1 — press C to sight the gate.');
  } else if (pickup.kind === 'star') {
    state.starsCollected++;
    showMessage(state, `Atlas star ${state.starsCollected} of ${state.starsTotal} charted.`);
  }
  emit(state, 'pickup', { kind: pickup.kind, x, y });
}

/** Wrong turns cost oil: entering a dead end sputters the lantern. */
function checkDeadEnd(state, x, y) {
  const { maze } = state;
  if (x === maze.start.x && y === maze.start.y) return;
  if (x === maze.exit.x && y === maze.exit.y) return;
  if (cellDegree(maze, x, y) !== 1) return;
  state.deadEndsHit++;
  state.oil = clamp(state.oil - state.level.deadEndOilCost, 0, 100);
  showMessage(state, `A dead end — the lantern sputters (−${state.level.deadEndOilCost} oil).`);
  emit(state, 'dead-end', { x, y });
}

/** Reaching the gate completes the level and rates the run 1–3 stars. */
function checkExit(state) {
  const { maze, player } = state;
  if (player.x !== maze.exit.x || player.y !== maze.exit.y) return;
  state.screen = 'complete';
  state.finishedAt = state.elapsed;
  const timeBonus = Math.max(0, Math.round((state.level.parSeconds - state.elapsed) * 4));
  const oilBonus = Math.round(state.oil * 3);
  const mapBonus = Math.round(exploredFraction(state) * 300);
  state.score += 500 + timeBonus + oilBonus + mapBonus;
  state.scoreBreakdown = { gate: 500, time: timeBonus, oil: oilBonus, map: mapBonus };
  let rating = 1;
  if (state.elapsed <= state.level.parSeconds * 1.15 && state.oil >= 18) rating = 2;
  if (state.elapsed <= state.level.parSeconds && state.oil >= 35 &&
      state.starsCollected >= Math.ceil(state.starsTotal / 2)) rating = 3;
  state.rating = rating;
  emit(state, 'win');
}

/**
 * Advance run time: oil drains, the low-oil warning fires once, and an
 * empty lantern ends the run.
 */
export function tickRun(state, dt) {
  if (state.screen !== 'playing' || state.shotMode) return;
  state.elapsed += dt;
  state.oil = clamp(state.oil - state.level.oilDrainPerSecond * dt, 0, 100);
  if (state.oil <= 22 && !state.lowOilWarned) {
    state.lowOilWarned = true;
    showMessage(state, 'The oil is low — the light is shrinking. Find a flask!', 3.4);
    emit(state, 'oil-warning');
  }
  if (state.oil > 30) state.lowOilWarned = false;
  if (state.oil <= 0) {
    state.screen = 'failed';
    state.finishedAt = state.elapsed;
    emit(state, 'fail');
  }
}

/** Lantern light radius in cells, shrinking as oil runs down. */
export function lightRadiusCells(state) {
  return 1.6 + (state.oil / 100) * 3.4;
}

/** Format seconds as m:ss.t for the HUD timer. */
export function formatTime(seconds) {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  const tenths = Math.floor((total * 10) % 10);
  return `${minutes}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export { LEVELS };
