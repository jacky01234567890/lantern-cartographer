// main.js — Lantern Cartographer: boot, game loop and wiring.
//
// The rules live in game-state.js, the painting in renderer.js/hud.js, raw
// events in input.js and sound in audio.js. This module owns the clock, the
// walking animation queue, particles, progression (unlocked levels and best
// scores), and the deterministic screenshot states (?shot=cover|tools|deep|win)
// which stage real runs by auto-walking the solution path.

import { LEVELS } from './levels.js';
import { findPath, DIRECTIONS } from './maze-generator.js';
import {
  createRun, stepInDirection, toggleThread, useCompass, tickRun, showMessage,
} from './game-state.js';
import { drawScene, boardTransform, pixelToCell, STAGE_WIDTH, STAGE_HEIGHT } from './renderer.js';
import { drawSidebar, drawOverlay, hitButton } from './hud.js';
import { bindInput } from './input.js';
import * as audio from './audio.js';
import { easeInOut, lerp } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

const WALK_SECONDS_PER_CELL = 0.145;

const ui = {
  unlocked: 0,
  best: LEVELS.map(() => null),
  attempts: LEVELS.map(() => 0),
  muted: false,
};
loadProgress();

let state = createRun(0, 'menu-backdrop');
state.screen = 'menu';
state.particles = [];
let buttons = [];
let lastStatusText = '';

// ---------------------------------------------------------------- progression

function loadProgress() {
  try {
    const raw = window.localStorage.getItem('lantern-cartographer-progress');
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (typeof saved.unlocked === 'number') ui.unlocked = Math.min(LEVELS.length - 1, saved.unlocked);
    if (Array.isArray(saved.best)) {
      saved.best.forEach((entry, i) => { if (entry && i < ui.best.length) ui.best[i] = entry; });
    }
  } catch (error) {
    // Private mode etc.: progression simply does not persist.
  }
}

function saveProgress() {
  try {
    window.localStorage.setItem('lantern-cartographer-progress', JSON.stringify({
      unlocked: ui.unlocked,
      best: ui.best,
    }));
  } catch (error) {
    // See loadProgress.
  }
}

function recordCompletion() {
  const index = state.levelIndex;
  ui.unlocked = Math.max(ui.unlocked, Math.min(LEVELS.length - 1, index + 1));
  const previous = ui.best[index];
  if (!previous || state.score > previous.score) {
    ui.best[index] = { score: state.score, rating: state.rating };
  }
  saveProgress();
}

// ------------------------------------------------------------------- run flow

function startLevel(levelIndex) {
  ui.attempts[levelIndex]++;
  const level = LEVELS[levelIndex];
  state = createRun(levelIndex, `${level.id}:attempt-${ui.attempts[levelIndex]}`);
  state.particles = [];
  showMessage(state, `Chart ${level.name} — find the glowing gate before the oil runs out.`, 3.6);
  audio.ensureAudio();
  audio.startAmbient();
}

function goToMenu() {
  const backdropIndex = state.levelIndex;
  state = createRun(backdropIndex, 'menu-backdrop');
  state.screen = 'menu';
  state.particles = [];
  // Stage a partly-charted backdrop behind the menu panel.
  autoWalkSolution(state, 0.4, { thread: true });
  state.elapsed = 42;
  state.oil = 72;
}

function handleButton(button) {
  audio.ensureAudio();
  audio.playClick();
  if (button.id === 'level') startLevel(button.levelIndex);
  else if (button.id === 'restart') startLevel(state.levelIndex);
  else if (button.id === 'next') startLevel(Math.min(LEVELS.length - 1, state.levelIndex + 1));
  else if (button.id === 'menu') goToMenu();
  else if (button.id === 'resume') state.screen = 'playing';
  else if (button.id === 'sound') toggleSound();
}

function toggleSound() {
  audio.ensureAudio();
  ui.muted = audio.toggleMute();
}

function handleAction(action) {
  audio.ensureAudio();
  if (action === 'sound') { toggleSound(); return; }
  if (action === 'pause') {
    if (state.screen === 'playing') state.screen = 'paused';
    else if (state.screen === 'paused') state.screen = 'playing';
    return;
  }
  if (action === 'restart' && state.screen !== 'menu') { startLevel(state.levelIndex); return; }
  if (action === 'thread') toggleThread(state);
  else if (action === 'compass') useCompass(state);
  else if (action === 'confirm') {
    if (state.screen === 'menu') startLevel(ui.unlocked);
    else if (state.screen === 'complete') {
      if (state.levelIndex < LEVELS.length - 1) startLevel(state.levelIndex + 1);
      else goToMenu();
    } else if (state.screen === 'failed') startLevel(state.levelIndex);
    else if (state.screen === 'paused') state.screen = 'playing';
  }
}

/** Click-to-walk: pathfind to the clicked cell and queue the stroll. */
function clickToWalk(px, py) {
  if (state.screen !== 'playing') return;
  const transform = boardTransform(state);
  const target = pixelToCell(transform, state.maze, px, py);
  if (!target) return;
  if (target.x === state.player.x && target.y === state.player.y) return;
  const path = findPath(state.maze, state.player, target);
  if (!path || path.length < 2) return;
  state.moveQueue = [];
  for (let i = 1; i < path.length; i++) {
    const dx = path[i].x - path[i - 1].x;
    const dy = path[i].y - path[i - 1].y;
    const dir = DIRECTIONS.find((d) => d.dx === dx && d.dy === dy);
    if (dir) state.moveQueue.push(dir);
  }
}

// --------------------------------------------------------------------- events

function spawnParticles(x, y, colour, count, speed = 1.6) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
    const velocity = (0.4 + Math.random() * 0.9) * speed;
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 0.7,
      life: 1,
      decay: 1.1 + Math.random() * 0.8,
      colour,
      size: 0.05 + Math.random() * 0.07,
    });
  }
}

/** Turn rule events into sound and sparkle. */
function drainEvents() {
  for (const event of state.events.splice(0)) {
    if (event.type === 'footstep') audio.playFootstep();
    else if (event.type === 'bump') audio.playBump();
    else if (event.type === 'dead-end') {
      audio.playDeadEnd();
      spawnParticles(event.x, event.y, '#ffb37a', 10, 1.1);
    } else if (event.type === 'pickup') {
      audio.playPickup(event.kind);
      const colours = { oil: '#ffc46b', thread: '#ff7fab', compass: '#6fc3ff', star: '#ffd94d' };
      spawnParticles(event.x, event.y, colours[event.kind] || '#ffffff', 16, 1.8);
    } else if (event.type === 'compass') audio.playCompass();
    else if (event.type === 'thread') audio.playThread();
    else if (event.type === 'oil-warning') audio.playOilWarning();
    else if (event.type === 'win') {
      audio.playWin();
      spawnParticles(state.maze.exit.x, state.maze.exit.y, '#ffd94d', 46, 2.6);
      spawnParticles(state.maze.exit.x, state.maze.exit.y, '#fff3c4', 30, 1.7);
      recordCompletion();
    } else if (event.type === 'fail') audio.playFail();
  }
}

// ----------------------------------------------------------------------- loop

let lastTimestamp = performance.now();

function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  const nowSeconds = timestamp / 1000;

  update(dt);
  drawScene(ctx, state, nowSeconds);
  buttons = [...drawSidebar(ctx, state, ui), ...drawOverlay(ctx, state, ui)];
  announceStatus();
  requestAnimationFrame(frame);
}

function update(dt) {
  if (state.screen === 'playing') {
    tickRun(state, dt);
    updateWalking(dt);
  }
  // Particles drift even behind panels, but freeze while paused.
  if (state.screen !== 'paused' && state.particles) {
    for (const particle of state.particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 1.4 * dt; // gentle gravity, in cells/sec²
      particle.life -= particle.decay * dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }
  drainEvents();
}

/**
 * Walking animation: one cell at a time, eased. Queued click-to-walk steps
 * run first; a held direction key keeps walking while held.
 */
function updateWalking(dt) {
  if (state.walkT < 1) {
    state.walkT = Math.min(1, state.walkT + dt / WALK_SECONDS_PER_CELL);
    const t = easeInOut(state.walkT);
    state.renderX = lerp(state.walkFrom.x, state.walkTo.x, t);
    state.renderY = lerp(state.walkFrom.y, state.walkTo.y, t);
    return;
  }
  state.renderX = state.player.x;
  state.renderY = state.player.y;
  if (state.screen !== 'playing') return;

  let next = null;
  if (state.moveQueue.length > 0) next = state.moveQueue.shift();
  else if (state.heldDirection) next = state.heldDirection;
  if (next) {
    const moved = stepInDirection(state, next);
    if (!moved) {
      state.moveQueue = [];
      state.heldDirection = null;
    }
  }
}

function announceStatus() {
  let text = '';
  if (state.screen === 'menu') text = 'Lantern Cartographer menu. Choose a labyrinth.';
  else if (state.screen === 'complete') text = `Level complete. Score ${state.score}.`;
  else if (state.screen === 'failed') text = 'The lantern is out. Press R to retry.';
  else if (state.elapsed < state.messageUntil) text = state.message;
  if (text && text !== lastStatusText) {
    lastStatusText = text;
    statusLine.textContent = text;
  }
}

// ---------------------------------------------------------------------- input

bindInput(canvas, (intent) => {
  if (intent.type === 'direction-down') {
    audio.ensureAudio();
    audio.startAmbient();
    if (state.screen === 'playing') {
      state.moveQueue = [];
      state.heldDirection = intent.direction;
    }
  } else if (intent.type === 'direction-up') {
    if (state.heldDirection && intent.direction &&
        state.heldDirection.name === intent.direction.name) {
      state.heldDirection = intent.stillHeld;
    }
  } else if (intent.type === 'swipe') {
    audio.ensureAudio();
    if (state.screen === 'playing') {
      state.moveQueue = [];
      state.heldDirection = null;
      stepInDirection(state, intent.direction);
    }
  } else if (intent.type === 'pointer-down') {
    audio.ensureAudio();
    audio.startAmbient();
    const button = hitButton(buttons, intent.x, intent.y);
    if (button) handleButton(button);
    else clickToWalk(intent.x, intent.y);
  } else if (intent.type === 'action') {
    handleAction(intent.action);
  } else if (intent.type === 'blur') {
    state.heldDirection = null;
    if (state.screen === 'playing') state.screen = 'paused';
  }
}, { width: STAGE_WIDTH, height: STAGE_HEIGHT });

// ------------------------------------------------------- screenshot staging
//
// ?shot=cover|tools|deep|win stages a real run deterministically: the
// cartographer auto-walks the maze's solution path (laying thread, charting
// the map, collecting whatever lies on the way), then time freezes. These
// are genuine renders of the game, used for the entry screenshots.

function autoWalkSolution(run, fraction, { thread = false, threadFrom = 0 } = {}) {
  const path = run.maze.solution;
  const steps = Math.min(path.length - 1, Math.floor((path.length - 1) * fraction));
  for (let i = 1; i <= steps; i++) {
    if (thread && i / Math.max(1, steps) >= threadFrom && !run.threadOn) {
      run.threadOn = true;
    }
    const dx = path[i].x - path[i - 1].x;
    const dy = path[i].y - path[i - 1].y;
    const dir = DIRECTIONS.find((d) => d.dx === dx && d.dy === dy);
    if (dir) stepInDirection(run, dir);
  }
  run.renderX = run.player.x;
  run.renderY = run.player.y;
  run.walkT = 1;
  run.moveQueue = [];
  run.events = [];
  return steps;
}

function stageShot(name) {
  if (name === 'cover') {
    state = createRun(0, 'shot-cover');
    state.particles = [];
    autoWalkSolution(state, 0.62, { thread: true });
    state.elapsed = 38.4;
    state.oil = 67;
    showMessage(state, 'Thread laid, chart filling — the gate glows ahead.', 999);
  } else if (name === 'tools') {
    state = createRun(1, 'shot-tools');
    state.particles = [];
    autoWalkSolution(state, 0.38, { thread: true });
    state.elapsed = 57.2;
    state.oil = 73;
    state.compassCharges = Math.max(1, state.compassCharges);
    useCompass(state);
    state.events = [];
    showMessage(state, 'Compass sighted: the needle points to the gate.', 999);
  } else if (name === 'deep') {
    state = createRun(4, 'shot-deep');
    state.particles = [];
    autoWalkSolution(state, 0.62, { thread: true, threadFrom: 0.35 });
    state.elapsed = 96.8;
    state.oil = 33;
    state.darkness = 0.58;
    showMessage(state, 'Oil low, light shrinking — but the chart is nearly drawn.', 999);
  } else if (name === 'win') {
    state = createRun(0, 'shot-win');
    state.particles = [];
    const path = state.maze.solution;
    autoWalkSolution(state, (path.length - 2) / (path.length - 1), { thread: true });
    state.elapsed = 51.6;
    state.oil = 61;
    const last = path[path.length - 1];
    const before = path[path.length - 2];
    const dir = DIRECTIONS.find((d) => d.dx === last.x - before.x && d.dy === last.y - before.y);
    if (dir) stepInDirection(state, dir); // through the gate: screen -> complete
    state.renderX = state.player.x;
    state.renderY = state.player.y;
    state.walkT = 1;
    state.events = [];
    spawnParticles(state.maze.exit.x, state.maze.exit.y, '#ffd94d', 40, 2.4);
    for (const particle of state.particles) particle.life = 0.9;
  } else {
    return false;
  }
  state.shotMode = true;
  ui.unlocked = LEVELS.length - 1;
  return true;
}

const shotName = new URLSearchParams(window.location.search).get('shot');
if (shotName) stageShot(shotName);
else goToMenu();

// A small handle for smoke tests and curious cartographers.
window.__lantern = {
  get state() { return state; },
  get ui() { return ui; },
  startLevel,
  goToMenu,
};

requestAnimationFrame(frame);
