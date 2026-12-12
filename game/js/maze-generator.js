// maze-generator.js — procedural labyrinths for Lantern Cartographer.
//
// A maze is a grid of cells. Each cell stores a wall bitmask
// (N=1, E=2, S=4, W=8). Generation is a recursive backtracker (a perfect
// maze: exactly one route between any two cells), then "braiding" knocks
// through a few extra walls at dead ends so the player can loop back
// instead of always retracing. The exit is the cell farthest from the
// start by walking distance, so the glowing gate is always worth finding.

import { createRng } from './rng.js';

export const WALL_NORTH = 1;
export const WALL_EAST = 2;
export const WALL_SOUTH = 4;
export const WALL_WEST = 8;

export const DIRECTIONS = [
  { name: 'north', dx: 0, dy: -1, wall: WALL_NORTH, opposite: WALL_SOUTH },
  { name: 'east', dx: 1, dy: 0, wall: WALL_EAST, opposite: WALL_WEST },
  { name: 'south', dx: 0, dy: 1, wall: WALL_SOUTH, opposite: WALL_NORTH },
  { name: 'west', dx: -1, dy: 0, wall: WALL_WEST, opposite: WALL_EAST },
];

/** Flat index of cell (x, y). */
export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

/** Is (x, y) inside the maze? */
export function insideMaze(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/** Can the player walk from (x, y) in direction dir (a DIRECTIONS entry)? */
export function canWalk(maze, x, y, dir) {
  if (!insideMaze(maze, x + dir.dx, y + dir.dy)) return false;
  return (maze.walls[cellIndex(maze, x, y)] & dir.wall) === 0;
}

/** Open neighbours of a cell, as {x, y, dir} records. */
export function openNeighbours(maze, x, y) {
  const result = [];
  for (const dir of DIRECTIONS) {
    if (canWalk(maze, x, y, dir)) result.push({ x: x + dir.dx, y: y + dir.dy, dir });
  }
  return result;
}

/** How many open passages a cell has (1 = dead end, 2 = corridor, 3+ = junction). */
export function cellDegree(maze, x, y) {
  return openNeighbours(maze, x, y).length;
}

/**
 * Generate a maze.
 * @param {{cols:number, rows:number, braid:number}} level
 * @param {string|number} seed deterministic seed for this run
 */
export function generateMaze(level, seed) {
  const { cols, rows } = level;
  const rng = createRng(`maze:${seed}`);
  const walls = new Uint8Array(cols * rows).fill(15);
  const maze = { cols, rows, walls, seed: String(seed), start: { x: 0, y: rows - 1 }, exit: null };

  carvePerfectMaze(maze, rng);
  braidDeadEnds(maze, rng, level.braid);
  maze.exit = farthestCell(maze, maze.start);
  maze.solution = findPath(maze, maze.start, maze.exit);
  maze.deadEnds = collectDeadEnds(maze);
  return maze;
}

/** Recursive backtracker, written iteratively so big mazes cannot overflow. */
function carvePerfectMaze(maze, rng) {
  const { cols, rows, walls } = maze;
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: maze.start.x, y: maze.start.y }];
  visited[cellIndex(maze, maze.start.x, maze.start.y)] = 1;

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (insideMaze(maze, nx, ny) && !visited[cellIndex(maze, nx, ny)]) {
        options.push({ dir, nx, ny });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const chosen = rng.pick(options);
    walls[cellIndex(maze, current.x, current.y)] &= ~chosen.dir.wall;
    walls[cellIndex(maze, chosen.nx, chosen.ny)] &= ~chosen.dir.opposite;
    visited[cellIndex(maze, chosen.nx, chosen.ny)] = 1;
    stack.push({ x: chosen.nx, y: chosen.ny });
  }
}

/**
 * Knock through one extra wall at a fraction of the dead ends. Loops make
 * wrong turns recoverable and give the thread/compass real route choices.
 */
function braidDeadEnds(maze, rng, braidFraction) {
  const deadEnds = collectDeadEnds(maze);
  rng.shuffle(deadEnds);
  const toOpen = Math.floor(deadEnds.length * braidFraction);
  let opened = 0;
  for (const cell of deadEnds) {
    if (opened >= toOpen) break;
    if (cellDegree(maze, cell.x, cell.y) !== 1) continue;
    const closed = DIRECTIONS.filter((dir) => {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      return insideMaze(maze, nx, ny) && (maze.walls[cellIndex(maze, cell.x, cell.y)] & dir.wall) !== 0;
    });
    if (closed.length === 0) continue;
    const dir = rng.pick(closed);
    maze.walls[cellIndex(maze, cell.x, cell.y)] &= ~dir.wall;
    maze.walls[cellIndex(maze, cell.x + dir.dx, cell.y + dir.dy)] &= ~dir.opposite;
    opened++;
  }
}

/** All cells with a single open passage (excluding start and exit). */
export function collectDeadEnds(maze) {
  const result = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (x === maze.start.x && y === maze.start.y) continue;
      if (maze.exit && x === maze.exit.x && y === maze.exit.y) continue;
      if (cellDegree(maze, x, y) === 1) result.push({ x, y });
    }
  }
  return result;
}

/**
 * Breadth-first distances from a cell to everywhere reachable.
 * Returns an Int32Array of step counts (-1 = unreachable, never happens here).
 */
export function distanceField(maze, from) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: from.x, y: from.y }];
  dist[cellIndex(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    const d = dist[cellIndex(maze, cell.x, cell.y)];
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const idx = cellIndex(maze, next.x, next.y);
      if (dist[idx] === -1) {
        dist[idx] = d + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/** The reachable cell with the longest walk from `from` — the exit gate. */
export function farthestCell(maze, from) {
  const dist = distanceField(maze, from);
  let best = { x: from.x, y: from.y };
  let bestDist = -1;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = dist[cellIndex(maze, x, y)];
      if (d > bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/**
 * Shortest walking path from `from` to `to` as a list of cells, including
 * both ends. Used for click-to-walk and for staging screenshot walks.
 */
export function findPath(maze, from, to) {
  if (!insideMaze(maze, to.x, to.y)) return null;
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [{ x: from.x, y: from.y }];
  prev[cellIndex(maze, from.x, from.y)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell.x === to.x && cell.y === to.y) break;
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const idx = cellIndex(maze, next.x, next.y);
      if (prev[idx] === -2) {
        prev[idx] = cellIndex(maze, cell.x, cell.y);
        queue.push(next);
      }
    }
  }
  const targetIdx = cellIndex(maze, to.x, to.y);
  if (prev[targetIdx] === -2) return null;
  const path = [];
  let cursor = targetIdx;
  while (cursor !== -1) {
    path.push({ x: cursor % maze.cols, y: Math.floor(cursor / maze.cols) });
    cursor = prev[cursor];
  }
  path.reverse();
  return path;
}

/**
 * Is a wall segment present on the expanded tile grid? The renderer draws
 * the maze as (2*cols+1) x (2*rows+1) tiles: odd/odd tiles are cell floors,
 * the rest are hedge. This helper answers for one expanded tile.
 */
export function isHedgeTile(maze, tx, ty) {
  const xOdd = tx % 2 === 1;
  const yOdd = ty % 2 === 1;
  if (xOdd && yOdd) return false; // a cell floor
  if (!xOdd && !yOdd) return true; // a corner post of hedge
  if (xOdd) {
    // Horizontal wall between cell row ty/2-1 (above) and ty/2 (below).
    const cx = (tx - 1) / 2;
    const below = ty / 2;
    if (below <= 0 || below >= maze.rows) return true;
    return (maze.walls[cellIndex(maze, cx, below)] & WALL_NORTH) !== 0;
  }
  // Vertical wall between cell column tx/2-1 (left) and tx/2 (right).
  const cy = (ty - 1) / 2;
  const right = tx / 2;
  if (right <= 0 || right >= maze.cols) return true;
  return (maze.walls[cellIndex(maze, right, cy)] & WALL_WEST) !== 0;
}
