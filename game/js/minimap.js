// minimap.js — the cartographer's chart.
//
// The chart is the heart of the game: it starts as blank parchment and fills
// in only where the lantern has actually been. Mapped cells show their hedge
// walls, the thread glows across it, the gate appears once sighted (or while
// the compass pulses), and the cartographer is a warm dot with a facing tick.

import { cellKey, exitSeen, compassActive } from './game-state.js';
import { WALL_NORTH, WALL_EAST, WALL_SOUTH, WALL_WEST, cellIndex } from './maze-generator.js';

/**
 * Draw the chart inside the given box. The maze is letterboxed to fit, so
 * the returned transform also tells callers where cells landed.
 */
export function drawMinimap(ctx, state, box) {
  const { maze, level } = state;
  const palette = level.palette;

  // Parchment card.
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.fillStyle = '#e9dcbc';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 64, 32, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Faint parchment mottling, fixed pattern.
  ctx.save();
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.clip();
  ctx.fillStyle = 'rgba(160, 120, 70, 0.10)';
  for (let i = 0; i < 26; i++) {
    const px = box.x + ((i * 67) % Math.max(1, box.w - 20)) + 8;
    const py = box.y + ((i * 41) % Math.max(1, box.h - 16)) + 6;
    ctx.beginPath();
    ctx.ellipse(px, py, 14 + (i % 5) * 5, 7 + (i % 3) * 4, i * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const pad = 12;
  const availW = box.w - pad * 2;
  const availH = box.h - pad * 2 - 18; // room for the caption line
  const cell = Math.min(availW / maze.cols, availH / maze.rows);
  const mapW = cell * maze.cols;
  const mapH = cell * maze.rows;
  const originX = box.x + (box.w - mapW) / 2;
  const originY = box.y + pad + (availH - mapH) / 2;
  const transform = { originX, originY, cell };

  // Unmapped ground: hatched blank parchment with a soft edge.
  ctx.fillStyle = 'rgba(120, 92, 52, 0.16)';
  ctx.fillRect(originX, originY, mapW, mapH);

  // Mapped floors.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!state.explored.has(cellKey(x, y))) continue;
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f4ead0' : '#eee0c0';
      ctx.fillRect(originX + x * cell, originY + y * cell, cell + 0.5, cell + 0.5);
    }
  }

  // Hedge walls of mapped cells, drawn as ink strokes.
  ctx.strokeStyle = '#4a5d3a';
  ctx.lineWidth = Math.max(1.6, cell * 0.20);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!state.explored.has(cellKey(x, y))) continue;
      const walls = maze.walls[cellIndex(maze, x, y)];
      const left = originX + x * cell;
      const top = originY + y * cell;
      if (walls & WALL_NORTH) { ctx.moveTo(left, top); ctx.lineTo(left + cell, top); }
      if (walls & WALL_SOUTH) { ctx.moveTo(left, top + cell); ctx.lineTo(left + cell, top + cell); }
      if (walls & WALL_WEST) { ctx.moveTo(left, top); ctx.lineTo(left, top + cell); }
      if (walls & WALL_EAST) { ctx.moveTo(left + cell, top); ctx.lineTo(left + cell, top + cell); }
    }
  }
  ctx.stroke();

  // The thread, glowing rose across the chart.
  if (state.threadTrail.length > 1) {
    ctx.strokeStyle = 'rgba(214, 51, 106, 0.9)';
    ctx.lineWidth = Math.max(1.8, cell * 0.24);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    state.threadTrail.forEach((point, i) => {
      const px = originX + (point.x + 0.5) * cell;
      const py = originY + (point.y + 0.5) * cell;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  // Start marker: a small ink cross.
  drawMapMarker(ctx, transform, maze.start, '#7a5a2e', 'cross');

  // The gate: shown once sighted, or revealed by a compass pulse.
  if (exitSeen(state) || compassActive(state)) {
    const pulse = compassActive(state) ? 1 + 0.25 * Math.sin(state.elapsed * 8) : 1;
    const gx = originX + (maze.exit.x + 0.5) * cell;
    const gy = originY + (maze.exit.y + 0.5) * cell;
    const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, cell * 1.5 * pulse);
    glow.addColorStop(0, 'rgba(255, 196, 64, 0.85)');
    glow.addColorStop(1, 'rgba(255, 196, 64, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(gx, gy, cell * 1.5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    drawStar(ctx, gx, gy, cell * 0.42 * pulse, '#b97e10');
  }

  // The cartographer: warm dot with a white ring and facing tick.
  const px = originX + (state.renderX + 0.5) * cell;
  const py = originY + (state.renderY + 0.5) * cell;
  const facingAngle = { north: -Math.PI / 2, east: 0, south: Math.PI / 2, west: Math.PI }[state.player.facing] || 0;
  ctx.strokeStyle = '#8a4b12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + Math.cos(facingAngle) * cell * 0.62, py + Math.sin(facingAngle) * cell * 0.62);
  ctx.stroke();
  ctx.fillStyle = palette.glow;
  ctx.strokeStyle = '#fff7e0';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3, cell * 0.30), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Caption: how much of the atlas page is drawn.
  const percent = Math.round((state.explored.size / (maze.cols * maze.rows)) * 100);
  ctx.fillStyle = '#6b4e26';
  ctx.font = '600 12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`charted ${percent}% of the labyrinth`, box.x + box.w / 2, box.y + box.h - 13);
  // Restore the caller's text state so later HUD lines are not centred.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  return transform;
}

function drawMapMarker(ctx, transform, cellPos, colour, shape) {
  const cx = transform.originX + (cellPos.x + 0.5) * transform.cell;
  const cy = transform.originY + (cellPos.y + 0.5) * transform.cell;
  const r = transform.cell * 0.30;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (shape === 'cross') {
    ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
  }
  ctx.stroke();
}

/** A five-pointed star centred at (cx, cy). */
export function drawStar(ctx, cx, cy, radius, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/** Rounded-rectangle path helper shared by the drawing modules. */
export function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}
