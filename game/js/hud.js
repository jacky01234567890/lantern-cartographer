// hud.js — the sidebar ledger and the menu / pause / results panels.
//
// The sidebar is the cartographer's ledger: level, timer, steps, lantern
// oil, thread and compass counts, stars, score, the filling chart (drawn by
// minimap.js), a message line, and clickable buttons. Overlays cover the
// title menu with its level cards, pause, level-complete and oil-out panels.
// Every clickable thing is returned as a button record for input.js/main.js.

import { LEVELS, levelLabel } from './levels.js';
import { formatTime, compassActive } from './game-state.js';
import { drawMinimap, drawStar, roundRectPath } from './minimap.js';
import { SIDEBAR_BOX, STAGE_WIDTH, STAGE_HEIGHT, hexToRgba } from './renderer.js';

const INK = '#f3e7c8';
const DIM = '#c9b48a';

/** Draw the right-hand ledger; returns its clickable buttons. */
export function drawSidebar(ctx, state, ui) {
  const buttons = [];
  const palette = state.level.palette;
  const box = SIDEBAR_BOX;

  roundRectPath(ctx, box.x, box.y, box.w, box.h, 16);
  ctx.fillStyle = hexToRgba(palette.panel, 0.92);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 214, 150, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const x = box.x + 18;
  const w = box.w - 36;
  let y = box.y + 16;

  // Title block.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 23px Georgia, serif';
  ctx.fillText('Lantern Cartographer', x, y + 22);
  y += 34;
  ctx.fillStyle = DIM;
  ctx.font = 'italic 14px Georgia, serif';
  ctx.fillText(`${levelLabel(state.levelIndex)} — ${state.level.name}`, x, y + 14);
  ctx.fillStyle = 'rgba(201, 180, 138, 0.75)';
  ctx.font = 'italic 12.5px Georgia, serif';
  ctx.fillText(state.level.subtitle, x, y + 30);
  y += 40;
  drawDivider(ctx, x, y, w, palette);
  y += 12;

  // Timer and steps, side by side: the timed, counted run.
  const half = (w - 10) / 2;
  drawStatBox(ctx, x, y, half, 58, 'TIME', formatTime(state.elapsed), palette);
  drawStatBox(ctx, x + half + 10, y, half, 58, 'STEPS', String(state.steps), palette);
  y += 68;

  // Lantern oil bar — the run's lifeline.
  ctx.fillStyle = INK;
  ctx.font = '700 12px Georgia, serif';
  ctx.fillText('LANTERN OIL', x, y + 12);
  ctx.textAlign = 'right';
  ctx.fillStyle = state.oil <= 22 ? '#ff9a7a' : DIM;
  ctx.fillText(`${Math.ceil(state.oil)}%`, x + w, y + 12);
  ctx.textAlign = 'left';
  y += 18;
  roundRectPath(ctx, x, y, w, 16, 8);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();
  const oilFraction = Math.max(0, Math.min(1, state.oil / 100));
  if (oilFraction > 0.01) {
    const oilGradient = ctx.createLinearGradient(x, y, x + w, y);
    oilGradient.addColorStop(0, '#e07f1f');
    oilGradient.addColorStop(1, state.oil <= 22 ? '#ff7a4d' : '#ffc46b');
    roundRectPath(ctx, x + 2, y + 2, (w - 4) * oilFraction, 12, 6);
    ctx.fillStyle = oilGradient;
    ctx.fill();
  }
  roundRectPath(ctx, x, y, w, 16, 8);
  ctx.strokeStyle = 'rgba(255, 214, 150, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  y += 26;

  // Tools and treasure: thread, compass, stars, score.
  const cellW = (w - 10) / 2;
  drawToolBox(ctx, x, y, cellW, 52, 'thread', 'THREAD [T]',
    `${state.threadLeft}${state.threadOn ? ' · laying' : ''}`, state.threadOn, palette);
  drawToolBox(ctx, x + cellW + 10, y, cellW, 52, 'compass', 'COMPASS [C]',
    `${state.compassCharges} charge${state.compassCharges === 1 ? '' : 's'}`, compassActive(state), palette);
  y += 60;
  drawToolBox(ctx, x, y, cellW, 52, 'star', 'ATLAS STARS',
    `${state.starsCollected} / ${state.starsTotal}`, false, palette);
  drawToolBox(ctx, x + cellW + 10, y, cellW, 52, 'score', 'SCORE',
    String(state.score), false, palette);
  y += 64;

  // The chart that fills as you walk.
  ctx.fillStyle = INK;
  ctx.font = '700 12px Georgia, serif';
  ctx.fillText("CARTOGRAPHER'S CHART", x, y + 12);
  y += 18;
  drawMinimap(ctx, state, { x, y, w, h: 184 });
  y += 192;

  // Message line (pickups, dead ends, warnings).
  const message = state.elapsed < state.messageUntil ? state.message : defaultHint(state);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(243, 231, 200, 0.92)';
  ctx.font = 'italic 13.5px Georgia, serif';
  wrapText(ctx, message, x, y + 14, w, 17, 2);
  y += 40;

  // Buttons: restart, menu, sound.
  const buttonW = (w - 16) / 3;
  buttons.push(drawButton(ctx, { id: 'restart', x, y, w: buttonW, h: 36, label: 'Restart' }, palette));
  buttons.push(drawButton(ctx, { id: 'menu', x: x + buttonW + 8, y, w: buttonW, h: 36, label: 'Levels' }, palette));
  buttons.push(drawButton(ctx, {
    id: 'sound', x: x + (buttonW + 8) * 2, y, w: buttonW, h: 36,
    label: ui.muted ? 'Sound off' : 'Sound on',
  }, palette));
  y += 46;

  ctx.fillStyle = 'rgba(201, 180, 138, 0.8)';
  ctx.font = '12px Georgia, serif';
  ctx.fillText('WASD / arrows walk · click a path to stroll there', x, y + 12);
  ctx.fillText('T thread · C compass · P pause · R restart · M mute', x, y + 29);

  return buttons;
}

function defaultHint(state) {
  if (state.screen === 'complete') return 'The gate is charted. Onward, cartographer.';
  if (state.screen === 'failed') return 'The lantern is out — but the chart remembers.';
  if (state.oil <= 22) return 'Oil is low: the light shrinks. Hunt for a flask.';
  return 'Find the glowing gate. Dead ends cost oil; thread marks the way back.';
}

function drawDivider(ctx, x, y, w, palette) {
  ctx.strokeStyle = hexToRgba(palette.accent, 0.35);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();
  drawStar(ctx, x + w / 2, y, 5, hexToRgba(palette.accent, 0.8));
}

function drawStatBox(ctx, x, y, w, h, label, value, palette) {
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 214, 150, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = DIM;
  ctx.font = '700 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 18);
  ctx.fillStyle = palette.accent;
  ctx.font = '700 27px Georgia, serif';
  ctx.fillText(value, x + w / 2, y + 47);
  ctx.textAlign = 'left';
}

function drawToolBox(ctx, x, y, w, h, kind, label, value, active, palette) {
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = active ? 'rgba(255, 196, 107, 0.20)' : 'rgba(0, 0, 0, 0.32)';
  ctx.fill();
  ctx.strokeStyle = active ? 'rgba(255, 214, 150, 0.75)' : 'rgba(255, 214, 150, 0.22)';
  ctx.lineWidth = active ? 1.8 : 1;
  ctx.stroke();
  drawToolIcon(ctx, kind, x + 24, y + h / 2, palette);
  ctx.fillStyle = DIM;
  ctx.font = '700 10.5px Georgia, serif';
  ctx.fillText(label, x + 44, y + 20);
  ctx.fillStyle = INK;
  ctx.font = '700 16.5px Georgia, serif';
  ctx.fillText(value, x + 44, y + 41);
}

/** Small ledger icons: spool, compass rose, star, quill-ish score mark. */
function drawToolIcon(ctx, kind, cx, cy, palette) {
  ctx.save();
  ctx.translate(cx, cy);
  if (kind === 'thread') {
    ctx.fillStyle = '#c99a5b';
    ctx.fillRect(-9, -12, 18, 5);
    ctx.fillRect(-9, 7, 18, 5);
    ctx.fillStyle = '#e8437f';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#ff7fab';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(7, 6);
    ctx.quadraticCurveTo(15, 8, 13, 14);
    ctx.stroke();
  } else if (kind === 'compass') {
    ctx.fillStyle = '#274b73';
    ctx.strokeStyle = '#cfe6ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d93b3b';
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(3, 0); ctx.lineTo(-3, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eaf4ff';
    ctx.beginPath();
    ctx.moveTo(0, 9); ctx.lineTo(3, 0); ctx.lineTo(-3, 0);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'star') {
    drawStar(ctx, 0, 0, 13, '#ffd94d');
    drawStar(ctx, 0, -1, 8.5, '#ffe98a');
  } else {
    ctx.fillStyle = palette.accent;
    ctx.font = '700 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', 0, 1);
  }
  ctx.restore();
}

/** A parchment-and-brass button; returns the record for hit-testing. */
export function drawButton(ctx, button, palette, options = {}) {
  const { x, y, w, h, label } = button;
  roundRectPath(ctx, x, y, w, h, 9);
  ctx.fillStyle = options.primary ? '#b97e2e' : 'rgba(255, 240, 210, 0.10)';
  ctx.fill();
  ctx.strokeStyle = options.primary ? '#ffd98a' : 'rgba(255, 214, 150, 0.45)';
  ctx.lineWidth = options.primary ? 1.8 : 1.2;
  ctx.stroke();
  ctx.fillStyle = options.primary ? '#fff6dd' : INK;
  ctx.font = `700 ${options.fontSize || 14.5}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return button;
}

/** Find the topmost button containing a point. */
export function hitButton(buttons, px, py) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
  }
  return null;
}

/**
 * Draw whichever overlay the screen calls for (menu / paused / complete /
 * failed). Returns its buttons; empty while playing.
 */
export function drawOverlay(ctx, state, ui) {
  if (state.screen === 'menu') return drawMenu(ctx, state, ui);
  if (state.screen === 'paused') return drawPausePanel(ctx, state, ui);
  if (state.screen === 'complete') return drawCompletePanel(ctx, state, ui);
  if (state.screen === 'failed') return drawFailedPanel(ctx, state, ui);
  return [];
}

function dimStage(ctx, alpha = 0.55) {
  ctx.fillStyle = `rgba(8, 6, 24, ${alpha})`;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
}

function panelCard(ctx, x, y, w, h, palette) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.fillStyle = hexToRgba(palette.panel, 0.97);
  ctx.fill();
  ctx.restore();
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.strokeStyle = 'rgba(255, 214, 150, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/** Title menu: name, how to play, and five level cards. */
function drawMenu(ctx, state, ui) {
  const buttons = [];
  const palette = state.level.palette;
  dimStage(ctx, 0.42);
  const panel = { x: 150, y: 52, w: 980, h: 616 };
  panelCard(ctx, panel.x, panel.y, panel.w, panel.h, palette);

  ctx.textAlign = 'center';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText('Lantern Cartographer', STAGE_WIDTH / 2, panel.y + 74);
  ctx.fillStyle = INK;
  ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText('Five dusk labyrinths. One lantern. A map that only exists where you have walked.', STAGE_WIDTH / 2, panel.y + 106);

  // How to play, three short columns.
  const columns = [
    ['Walk & chart', 'WASD / arrows, or click a path. Your chart fills in as the lantern passes.'],
    ['Mind the oil', 'Oil drains with time; dead ends sputter it away. Flasks refill the flame.'],
    ['Thread & compass', 'T lays a glowing thread home. C sights the gate — charges are precious.'],
  ];
  columns.forEach(([title, body], i) => {
    const cx = panel.x + 60 + i * 300;
    ctx.fillStyle = palette.accent;
    ctx.font = '700 16px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, cx, panel.y + 150);
    ctx.fillStyle = 'rgba(243, 231, 200, 0.88)';
    ctx.font = '14px Georgia, serif';
    wrapText(ctx, body, cx, panel.y + 172, 262, 19, 3);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = DIM;
  ctx.font = '700 13px Georgia, serif';
  ctx.fillText('CHOOSE A LABYRINTH', STAGE_WIDTH / 2, panel.y + 252);

  // Level cards.
  const cardW = 172;
  const cardH = 238;
  const gap = 16;
  const startX = STAGE_WIDTH / 2 - (cardW * LEVELS.length + gap * (LEVELS.length - 1)) / 2;
  const cardY = panel.y + 272;
  LEVELS.forEach((level, i) => {
    const x = startX + i * (cardW + gap);
    const locked = i > ui.unlocked;
    drawLevelCard(ctx, level, i, x, cardY, cardW, cardH, locked, ui.best[i]);
    if (!locked) buttons.push({ id: 'level', levelIndex: i, x, y: cardY, w: cardW, h: cardH, label: level.name });
  });

  ctx.fillStyle = 'rgba(201, 180, 138, 0.85)';
  ctx.font = 'italic 13.5px Georgia, serif';
  ctx.fillText('Reach the glowing gate before the oil runs out. Stars, speed and a fuller chart raise your score.', STAGE_WIDTH / 2, panel.y + panel.h - 28);
  ctx.textAlign = 'left';
  return buttons;
}

function drawLevelCard(ctx, level, index, x, y, w, h, locked, best) {
  const palette = level.palette;
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fillStyle = locked ? 'rgba(20, 16, 36, 0.85)' : hexToRgba(palette.panel, 0.95);
  ctx.fill();
  ctx.strokeStyle = locked ? 'rgba(160, 150, 130, 0.35)' : hexToRgba(palette.accent, 0.65);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Miniature hedge swatch in the level's own colours.
  const swatch = { x: x + 14, y: y + 14, w: w - 28, h: 92 };
  const sky = ctx.createLinearGradient(0, swatch.y, 0, swatch.y + swatch.h);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(1, palette.skyBottom);
  roundRectPath(ctx, swatch.x, swatch.y, swatch.w, swatch.h, 9);
  ctx.fillStyle = sky;
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, swatch.x, swatch.y, swatch.w, swatch.h, 9);
  ctx.clip();
  const cellW = swatch.w / 7;
  const cellH = swatch.h / 5;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 7; col++) {
      const hedge = (col * 3 + row * 5 + index * 2) % 4 !== 0;
      ctx.fillStyle = hedge ? palette.hedge : palette.floorA;
      if (hedge && (col + row) % 3 === 0) ctx.fillStyle = palette.hedgeLight;
      roundRectPath(ctx, swatch.x + col * cellW + 1.5, swatch.y + row * cellH + 1.5, cellW - 3, cellH - 3, 4);
      ctx.fill();
    }
  }
  // Gate glow in the swatch corner.
  const gx = swatch.x + swatch.w - cellW * 0.7;
  const gy = swatch.y + cellH * 0.8;
  const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, 26);
  glow.addColorStop(0, 'rgba(255, 214, 110, 0.95)');
  glow.addColorStop(1, 'rgba(255, 214, 110, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(gx, gy, 26, 0, Math.PI * 2);
  ctx.fill();
  drawStar(ctx, gx, gy, 7, '#fff0b8');
  if (locked) {
    ctx.fillStyle = 'rgba(10, 8, 24, 0.55)';
    ctx.fillRect(swatch.x, swatch.y, swatch.w, swatch.h);
  }
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = locked ? 'rgba(201, 180, 138, 0.6)' : palette.accent;
  ctx.font = '700 17px Georgia, serif';
  ctx.fillText(`${index + 1}. ${level.name}`, x + w / 2, y + 136);
  ctx.fillStyle = 'rgba(243, 231, 200, 0.8)';
  ctx.font = 'italic 12.5px Georgia, serif';
  ctx.fillText(level.subtitle, x + w / 2, y + 156);
  ctx.fillStyle = DIM;
  ctx.font = '12.5px Georgia, serif';
  ctx.fillText(`${level.cols} × ${level.rows} maze · par ${formatTime(level.parSeconds)}`, x + w / 2, y + 180);
  if (locked) {
    ctx.fillStyle = 'rgba(201, 180, 138, 0.75)';
    ctx.font = '700 13px Georgia, serif';
    ctx.fillText('🔒 finish the previous', x + w / 2, y + 208);
  } else if (best) {
    for (let s = 0; s < 3; s++) {
      drawStar(ctx, x + w / 2 - 26 + s * 26, y + 202, 10, s < best.rating ? '#ffd94d' : 'rgba(201,180,138,0.35)');
    }
    ctx.fillStyle = DIM;
    ctx.font = '12px Georgia, serif';
    ctx.fillText(`best ${best.score}`, x + w / 2, y + 226);
  } else {
    ctx.fillStyle = palette.accent;
    ctx.font = '700 13.5px Georgia, serif';
    ctx.fillText('▶  Begin charting', x + w / 2, y + 208);
  }
  ctx.textAlign = 'left';
}

function drawPausePanel(ctx, state, ui) {
  const buttons = [];
  dimStage(ctx, 0.5);
  const panel = { x: 440, y: 210, w: 400, h: 300 };
  panelCard(ctx, panel.x, panel.y, panel.w, panel.h, state.level.palette);
  ctx.textAlign = 'center';
  ctx.fillStyle = state.level.palette.accent;
  ctx.font = '700 36px Georgia, serif';
  ctx.fillText('Paused', STAGE_WIDTH / 2, panel.y + 64);
  ctx.fillStyle = INK;
  ctx.font = 'italic 15px Georgia, serif';
  ctx.fillText('The lantern waits, trimmed and patient.', STAGE_WIDTH / 2, panel.y + 94);
  const bx = panel.x + 70;
  const bw = panel.w - 140;
  buttons.push(drawButton(ctx, { id: 'resume', x: bx, y: panel.y + 122, w: bw, h: 44, label: 'Resume  (P)' }, state.level.palette, { primary: true }));
  buttons.push(drawButton(ctx, { id: 'restart', x: bx, y: panel.y + 178, w: bw, h: 44, label: 'Restart level  (R)' }, state.level.palette));
  buttons.push(drawButton(ctx, { id: 'menu', x: bx, y: panel.y + 234, w: bw, h: 44, label: 'Level menu' }, state.level.palette));
  ctx.textAlign = 'left';
  return buttons;
}

/** Level-complete panel: rating stars, the run's ledger, next steps. */
function drawCompletePanel(ctx, state, ui) {
  const buttons = [];
  const palette = state.level.palette;
  dimStage(ctx, 0.38);
  const panel = { x: 370, y: 118, w: 540, h: 484 };
  panelCard(ctx, panel.x, panel.y, panel.w, panel.h, palette);

  ctx.textAlign = 'center';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 38px Georgia, serif';
  ctx.fillText('Gate Charted!', STAGE_WIDTH / 2, panel.y + 58);
  ctx.fillStyle = INK;
  ctx.font = 'italic 15.5px Georgia, serif';
  ctx.fillText(`${state.level.name} is drawn into the atlas.`, STAGE_WIDTH / 2, panel.y + 86);

  for (let s = 0; s < 3; s++) {
    const cx = STAGE_WIDTH / 2 - 64 + s * 64;
    const cy = panel.y + 132;
    if (s < state.rating) {
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 40);
      glow.addColorStop(0, 'rgba(255, 217, 77, 0.5)');
      glow.addColorStop(1, 'rgba(255, 217, 77, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 40, 0, Math.PI * 2);
      ctx.fill();
    }
    drawStar(ctx, cx, cy, 27, s < state.rating ? '#ffd94d' : 'rgba(201,180,138,0.30)');
  }

  const charted = Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100);
  const rows = [
    ['Time', formatTime(state.elapsed)],
    ['Steps', String(state.steps)],
    ['Oil remaining', `${Math.ceil(state.oil)}%`],
    ['Atlas stars', `${state.starsCollected} / ${state.starsTotal}`],
    ['Labyrinth charted', `${charted}%`],
    ['Dead ends', String(state.deadEndsHit)],
  ];
  let y = panel.y + 186;
  rows.forEach(([label, value]) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = DIM;
    ctx.font = '15px Georgia, serif';
    ctx.fillText(label, panel.x + 70, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.font = '700 16px Georgia, serif';
    ctx.fillText(value, panel.x + panel.w - 70, y);
    y += 30;
  });

  drawDivider(ctx, panel.x + 70, y + 2, panel.w - 140, palette);
  ctx.textAlign = 'left';
  ctx.fillStyle = DIM;
  ctx.font = '700 14px Georgia, serif';
  ctx.fillText('SCORE', panel.x + 70, y + 34);
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 30px Georgia, serif';
  ctx.fillText(String(state.score), panel.x + panel.w - 70, y + 38);
  y += 58;

  const hasNext = state.levelIndex < LEVELS.length - 1;
  const bw = 150;
  const totalW = bw * 3 + 24;
  const startX = STAGE_WIDTH / 2 - totalW / 2;
  if (hasNext) {
    buttons.push(drawButton(ctx, { id: 'next', x: startX, y, w: bw, h: 46, label: 'Next level ▶' }, palette, { primary: true }));
  } else {
    buttons.push(drawButton(ctx, { id: 'menu', x: startX, y, w: bw, h: 46, label: 'Atlas complete!' }, palette, { primary: true }));
  }
  buttons.push(drawButton(ctx, { id: 'restart', x: startX + bw + 12, y, w: bw, h: 46, label: 'Replay' }, palette));
  buttons.push(drawButton(ctx, { id: 'menu', x: startX + (bw + 12) * 2, y, w: bw, h: 46, label: 'Levels' }, palette));
  ctx.textAlign = 'left';
  return buttons;
}

function drawFailedPanel(ctx, state, ui) {
  const buttons = [];
  const palette = state.level.palette;
  dimStage(ctx, 0.55);
  const panel = { x: 400, y: 190, w: 480, h: 340 };
  panelCard(ctx, panel.x, panel.y, panel.w, panel.h, palette);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb37a';
  ctx.font = '700 36px Georgia, serif';
  ctx.fillText('The Lantern Is Out', STAGE_WIDTH / 2, panel.y + 64);
  ctx.fillStyle = INK;
  ctx.font = 'italic 15.5px Georgia, serif';
  wrapText(ctx, 'Darkness folds over the hedges. But every path you charted is still inked on the page — walk it again, wiser.',
    panel.x + 56, panel.y + 100, panel.w - 112, 22, 3);
  ctx.fillStyle = DIM;
  ctx.font = '14.5px Georgia, serif';
  const charted = Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100);
  ctx.fillText(`You charted ${charted}% in ${formatTime(state.elapsed)} · ${state.steps} steps · score ${state.score}`,
    STAGE_WIDTH / 2, panel.y + 188);
  const bw = 160;
  buttons.push(drawButton(ctx, { id: 'restart', x: STAGE_WIDTH / 2 - bw - 8, y: panel.y + 224, w: bw, h: 46, label: 'Relight & retry' }, palette, { primary: true }));
  buttons.push(drawButton(ctx, { id: 'menu', x: STAGE_WIDTH / 2 + 8, y: panel.y + 224, w: bw, h: 46, label: 'Levels' }, palette));
  ctx.textAlign = 'left';
  return buttons;
}

/** Word-wrap helper: draws up to maxLines lines starting at (x, y). */
export function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text).split(' ');
  let line = '';
  let lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else {
      line = trial;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}
