// input.js — keyboard, mouse and touch for Lantern Cartographer.
//
// This module only translates raw browser events into intentions
// ({type:'direction'}, {type:'click'}, {type:'action'} …) and hands them to
// the callback main.js provides. It knows nothing about mazes or rules.

import { DIRECTIONS } from './maze-generator.js';

const KEY_DIRECTIONS = {
  ArrowUp: 'north', KeyW: 'north',
  ArrowRight: 'east', KeyD: 'east',
  ArrowDown: 'south', KeyS: 'south',
  ArrowLeft: 'west', KeyA: 'west',
};

const KEY_ACTIONS = {
  KeyT: 'thread',
  KeyC: 'compass',
  KeyP: 'pause',
  Escape: 'pause',
  KeyR: 'restart',
  KeyM: 'sound',
  Enter: 'confirm',
  Space: 'confirm',
};

/** Look up a DIRECTIONS entry by name. */
export function directionByName(name) {
  return DIRECTIONS.find((dir) => dir.name === name) || null;
}

/**
 * Bind all input on the canvas/window.
 * @param {HTMLCanvasElement} canvas
 * @param {(intent: object) => void} onIntent
 * @param {{width:number, height:number}} stage logical stage size
 */
export function bindInput(canvas, onIntent, stage) {
  const heldKeys = new Set();

  function stagePoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * stage.width,
      y: ((event.clientY - rect.top) / rect.height) * stage.height,
    };
  }

  window.addEventListener('keydown', (event) => {
    const directionName = KEY_DIRECTIONS[event.code];
    if (directionName) {
      event.preventDefault();
      if (!event.repeat) {
        heldKeys.add(event.code);
        onIntent({ type: 'direction-down', direction: directionByName(directionName) });
      }
      return;
    }
    const action = KEY_ACTIONS[event.code];
    if (action && !event.repeat) {
      if (action === 'confirm') event.preventDefault();
      onIntent({ type: 'action', action });
    }
  });

  window.addEventListener('keyup', (event) => {
    const directionName = KEY_DIRECTIONS[event.code];
    if (!directionName) return;
    heldKeys.delete(event.code);
    // If another direction key is still held, that becomes the held walk.
    let stillHeld = null;
    for (const code of heldKeys) stillHeld = KEY_DIRECTIONS[code];
    onIntent({
      type: 'direction-up',
      direction: directionByName(directionName),
      stillHeld: stillHeld ? directionByName(stillHeld) : null,
    });
  });

  window.addEventListener('blur', () => {
    heldKeys.clear();
    onIntent({ type: 'blur' });
  });

  canvas.addEventListener('pointerdown', (event) => {
    const point = stagePoint(event);
    onIntent({ type: 'pointer-down', x: point.x, y: point.y });
  });

  // Touch swipe: a flick walks one cell in the flick direction; a tap is a
  // click (handled by pointerdown above when it barely moves).
  let touchStart = null;
  canvas.addEventListener('touchstart', (event) => {
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  canvas.addEventListener('touchend', (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.hypot(dx, dy) < 28) return; // a tap, not a swipe
    const name = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? 'east' : 'west')
      : (dy > 0 ? 'south' : 'north');
    onIntent({ type: 'swipe', direction: directionByName(name) });
  }, { passive: true });
}
