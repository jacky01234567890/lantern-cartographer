// renderer.js — painting the labyrinth.
//
// The maze is drawn as an expanded tile grid: cell floors and open passages
// are worn stone, walls are rounded, leaf-speckled hedge blocks. On top of
// that sit the thread, pickups, the glowing gate, the cartographer with a
// swinging lantern, fireflies, and a dusk vignette whose radius follows the
// oil in the lamp. Everything decorative is seeded, so frames never shimmer.

import { isHedgeTile } from './maze-generator.js';
import { cellKey, compassActive, lightRadiusCells } from './game-state.js';
import { tileNoise, clamp } from './rng.js';
import { drawStar, roundRectPath } from './minimap.js';

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;
export const BOARD_BOX = { x: 22, y: 20, w: 902, h: 680 };
export const SIDEBAR_BOX = { x: 940, y: 20, w: 318, h: 680 };

/**
 * Geometry of the drawn board for a run: tile size and origin, so input can
 * turn pixels back into cells with the exact same numbers.
 */
export function boardTransform(state) {
  const tilesX = state.maze.cols * 2 + 1;
  const tilesY = state.maze.rows * 2 + 1;
  const tile = Math.min(BOARD_BOX.w / tilesX, BOARD_BOX.h / tilesY);
  const width = tile * tilesX;
  const height = tile * tilesY;
  return {
    tile,
    tilesX,
    tilesY,
    originX: BOARD_BOX.x + (BOARD_BOX.w - width) / 2,
    originY: BOARD_BOX.y + (BOARD_BOX.h - height) / 2,
    width,
    height,
  };
}

/** Pixel centre of a cell (fractional cell coords allowed, for animation). */
export function cellCenter(transform, cellX, cellY) {
  return {
    x: transform.originX + (cellX * 2 + 1.5) * transform.tile,
    y: transform.originY + (cellY * 2 + 1.5) * transform.tile,
  };
}

/** Which cell contains a pixel, or null when the click missed the board. */
export function pixelToCell(transform, maze, px, py) {
  const tx = Math.floor((px - transform.originX) / transform.tile);
  const ty = Math.floor((py - transform.originY) / transform.tile);
  const cx = Math.floor(tx / 2);
  const cy = Math.floor(ty / 2);
  if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) return null;
  return { x: cx, y: cy };
}

/** Paint one full frame of the play field (the sidebar is hud.js). */
export function drawScene(ctx, state, nowSeconds) {
  const palette = state.level.palette;
  drawDuskBackdrop(ctx, state, nowSeconds);
  const transform = boardTransform(state);

  // Board frame and drop shadow.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  roundRectPath(ctx, transform.originX - 10, transform.originY - 10,
    transform.width + 20, transform.height + 20, 16);
  ctx.fillStyle = palette.boardEdge;
  ctx.fill();
  ctx.restore();
  roundRectPath(ctx, transform.originX - 10, transform.originY - 10,
    transform.width + 20, transform.height + 20, 16);
  ctx.strokeStyle = 'rgba(255, 214, 150, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // A small hedge-bump shake so walking into a wall is felt, not just heard.
  const bumpAge = state.elapsed - state.bumpAt;
  let shakeX = 0;
  let shakeY = 0;
  if (state.bumpDirection && bumpAge >= 0 && bumpAge < 0.18) {
    const strength = Math.sin((bumpAge / 0.18) * Math.PI) * 3;
    shakeX = state.bumpDirection.dx * strength;
    shakeY = state.bumpDirection.dy * strength;
  }

  ctx.save();
  roundRectPath(ctx, transform.originX, transform.originY, transform.width, transform.height, 8);
  ctx.clip();
  ctx.translate(shakeX, shakeY);
  drawTiles(ctx, state, transform);
  drawUnexploredDim(ctx, state, transform);
  drawThread(ctx, state, transform);
  drawStartMarker(ctx, state, transform);
  drawExitGate(ctx, state, transform, nowSeconds);
  drawPickups(ctx, state, transform, nowSeconds);
  drawParticles(ctx, state, transform);
  drawCartographer(ctx, state, transform, nowSeconds);
  if (compassActive(state)) drawCompassNeedle(ctx, state, transform, nowSeconds);
  drawLanternLight(ctx, state, transform, nowSeconds);
  drawFireflies(ctx, state, transform, nowSeconds);
  ctx.restore();

  return transform;
}

/** Gradient sky, stars, a low moon and hedge silhouettes behind the board. */
function drawDuskBackdrop(ctx, state, nowSeconds) {
  const palette = state.level.palette;
  const sky = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(0.62, palette.skyBottom);
  sky.addColorStop(1, '#17102a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  // Stars, seeded so they hold still; a few twinkle.
  for (let i = 0; i < 110; i++) {
    const sx = tileNoise('stars', i, 3) * STAGE_WIDTH;
    const sy = tileNoise('stars', i, 7) * STAGE_HEIGHT * 0.72;
    const twinkle = 0.45 + 0.4 * Math.sin(nowSeconds * 1.7 + i * 1.3);
    ctx.fillStyle = `rgba(255, 246, 220, ${0.25 + twinkle * 0.5})`;
    const r = tileNoise('stars', i, 11) < 0.12 ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Moon with a soft halo, top-left where the board leaves sky.
  const moonX = 66;
  const moonY = 58;
  const halo = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, 74);
  halo.addColorStop(0, 'rgba(255, 240, 200, 0.35)');
  halo.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f7ecd2';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(210, 190, 150, 0.5)';
  ctx.beginPath();
  ctx.arc(moonX - 6, moonY - 4, 4.5, 0, Math.PI * 2);
  ctx.arc(moonX + 7, moonY + 8, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Horizon glow behind the board's lower edge.
  const horizon = ctx.createRadialGradient(470, 760, 60, 470, 760, 640);
  horizon.addColorStop(0, hexToRgba(palette.horizon, 0.34));
  horizon.addColorStop(1, hexToRgba(palette.horizon, 0));
  ctx.fillStyle = horizon;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
}

/** Stone floors and hedge walls, tile by tile. */
function drawTiles(ctx, state, transform) {
  const { maze, level } = state;
  const palette = level.palette;
  const { tile, originX, originY } = transform;

  for (let ty = 0; ty < transform.tilesY; ty++) {
    for (let tx = 0; tx < transform.tilesX; tx++) {
      const px = originX + tx * tile;
      const py = originY + ty * tile;
      if (isHedgeTile(maze, tx, ty)) {
        drawHedgeTile(ctx, state, px, py, tile, tx, ty);
      } else {
        ctx.fillStyle = (tx + ty) % 2 === 0 ? palette.floorA : palette.floorB;
        ctx.fillRect(px, py, tile + 0.6, tile + 0.6);
        // Stone grain: two seeded speckles and an occasional crack line.
        ctx.fillStyle = hexToRgba(palette.floorGrain, 0.55);
        for (let s = 0; s < 2; s++) {
          const gx = px + tileNoise(state.seed, tx, ty, s) * tile;
          const gy = py + tileNoise(state.seed, tx, ty, s + 9) * tile;
          ctx.beginPath();
          ctx.arc(gx, gy, Math.max(0.8, tile * 0.045), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(40, 30, 20, 0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
      }
    }
  }
}

/** One rounded, leafy hedge block with highlight, speckles and rare flowers. */
function drawHedgeTile(ctx, state, px, py, tile, tx, ty) {
  const palette = state.level.palette;
  const inset = Math.max(0.6, tile * 0.045);
  const gradient = ctx.createLinearGradient(px, py, px, py + tile);
  gradient.addColorStop(0, palette.hedgeLight);
  gradient.addColorStop(0.45, palette.hedge);
  gradient.addColorStop(1, palette.hedgeDark);
  roundRectPath(ctx, px + inset, py + inset, tile - inset * 2, tile - inset * 2, tile * 0.30);
  ctx.fillStyle = gradient;
  ctx.fill();

  // Leaf speckles in two tones.
  for (let s = 0; s < 4; s++) {
    const lx = px + (0.18 + tileNoise(state.seed, tx, ty, s + 20) * 0.64) * tile;
    const ly = py + (0.16 + tileNoise(state.seed, tx, ty, s + 30) * 0.62) * tile;
    ctx.fillStyle = s % 2 === 0
      ? hexToRgba(palette.leaf, 0.75)
      : hexToRgba(palette.hedgeDark, 0.65);
    ctx.beginPath();
    ctx.ellipse(lx, ly, tile * 0.10, tile * 0.06, tileNoise(state.seed, tx, ty, s + 40) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // A flower here and there — dusk gardens bloom.
  if (tileNoise(state.seed, tx, ty, 55) > 0.90) {
    const fx = px + (0.3 + tileNoise(state.seed, tx, ty, 56) * 0.4) * tile;
    const fy = py + (0.28 + tileNoise(state.seed, tx, ty, 57) * 0.4) * tile;
    ctx.fillStyle = palette.flower;
    for (let p = 0; p < 5; p++) {
      const angle = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(angle) * tile * 0.07, fy + Math.sin(angle) * tile * 0.07, tile * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
  // Moonlit top edge.
  ctx.strokeStyle = 'rgba(255, 246, 214, 0.20)';
  ctx.lineWidth = Math.max(1, tile * 0.05);
  ctx.beginPath();
  ctx.moveTo(px + tile * 0.22, py + inset + tile * 0.07);
  ctx.lineTo(px + tile * 0.78, py + inset + tile * 0.07);
  ctx.stroke();
}

/**
 * Ground the lantern has not reached sits a shade darker and bluer, so the
 * mapped region reads at a glance — without hiding the maze from the player.
 */
function drawUnexploredDim(ctx, state, transform) {
  const { maze } = state;
  const { tile, originX, originY } = transform;
  ctx.fillStyle = 'rgba(16, 14, 44, 0.30)';
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (state.explored.has(cellKey(x, y))) continue;
      // Cover the cell floor plus its half of each passage.
      ctx.fillRect(originX + (x * 2 + 0.5) * tile, originY + (y * 2 + 0.5) * tile, tile * 2, tile * 2);
    }
  }
}

/** The laid thread: a glowing rose line through every threaded cell. */
function drawThread(ctx, state, transform) {
  if (state.threadTrail.length === 0) return;
  const points = state.threadTrail.map((cell) => cellCenter(transform, cell.x, cell.y));
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 92, 150, 0.30)';
  ctx.lineWidth = Math.max(4, transform.tile * 0.34);
  tracePolyline(ctx, points);
  ctx.stroke();
  ctx.strokeStyle = '#ff5c96';
  ctx.lineWidth = Math.max(2, transform.tile * 0.16);
  tracePolyline(ctx, points);
  ctx.stroke();
  // Spool-end knot.
  const end = points[points.length - 1];
  ctx.fillStyle = '#ffd3e4';
  ctx.beginPath();
  ctx.arc(end.x, end.y, Math.max(2.4, transform.tile * 0.14), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function tracePolyline(ctx, points) {
  ctx.beginPath();
  points.forEach((point, i) => {
    if (i === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
}

/** A little wooden sign where the cartographer entered. */
function drawStartMarker(ctx, state, transform) {
  const { tile } = transform;
  const centre = cellCenter(transform, state.maze.start.x, state.maze.start.y);
  ctx.save();
  ctx.translate(centre.x - tile * 0.55, centre.y + tile * 0.55);
  ctx.fillStyle = '#6b4a26';
  ctx.fillRect(-tile * 0.05, -tile * 0.5, tile * 0.1, tile * 0.62);
  roundRectPath(ctx, -tile * 0.42, -tile * 0.78, tile * 0.84, tile * 0.34, tile * 0.07);
  ctx.fillStyle = '#8a6238';
  ctx.fill();
  ctx.strokeStyle = 'rgba(50, 32, 14, 0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ffe9bd';
  ctx.font = `700 ${Math.max(7, tile * 0.24)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IN', 0, -tile * 0.60);
  ctx.restore();
}

/**
 * The exit gate: a stone arch pouring golden light, a beam into the dusk and
 * rising motes. It must be findable from across the board — it is the prize.
 */
function drawExitGate(ctx, state, transform, nowSeconds) {
  const { tile } = transform;
  const centre = cellCenter(transform, state.maze.exit.x, state.maze.exit.y);
  const pulse = 0.5 + 0.5 * Math.sin(nowSeconds * 2.6);

  // Light beam rising from the arch.
  const beam = ctx.createLinearGradient(centre.x, centre.y - tile * 3.4, centre.x, centre.y);
  beam.addColorStop(0, 'rgba(255, 214, 110, 0)');
  beam.addColorStop(1, `rgba(255, 214, 110, ${0.30 + pulse * 0.14})`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(centre.x - tile * 0.34, centre.y - tile * 0.4);
  ctx.lineTo(centre.x - tile * 0.85, centre.y - tile * 3.4);
  ctx.lineTo(centre.x + tile * 0.85, centre.y - tile * 3.4);
  ctx.lineTo(centre.x + tile * 0.34, centre.y - tile * 0.4);
  ctx.closePath();
  ctx.fill();

  // Ground glow pool.
  const pool = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, tile * 2.1);
  pool.addColorStop(0, `rgba(255, 205, 92, ${0.55 + pulse * 0.2})`);
  pool.addColorStop(1, 'rgba(255, 205, 92, 0)');
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, tile * 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Arch: two posts, a lintel curve, and the bright doorway inside.
  const w = tile * 1.5;
  const h = tile * 1.9;
  const baseY = centre.y + tile * 0.85;
  ctx.save();
  ctx.translate(centre.x, baseY);
  // Doorway light.
  const door = ctx.createLinearGradient(0, -h, 0, 0);
  door.addColorStop(0, '#fff3c4');
  door.addColorStop(1, '#ffb84d');
  ctx.fillStyle = door;
  ctx.beginPath();
  ctx.moveTo(-w * 0.32, 0);
  ctx.lineTo(-w * 0.32, -h * 0.62);
  ctx.quadraticCurveTo(0, -h * 1.04, w * 0.32, -h * 0.62);
  ctx.lineTo(w * 0.32, 0);
  ctx.closePath();
  ctx.fill();
  // Stone frame.
  ctx.strokeStyle = '#d9c9a3';
  ctx.lineWidth = tile * 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, 0);
  ctx.lineTo(-w * 0.42, -h * 0.60);
  ctx.quadraticCurveTo(0, -h * 1.12, w * 0.42, -h * 0.60);
  ctx.lineTo(w * 0.42, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120, 96, 58, 0.8)';
  ctx.lineWidth = Math.max(1, tile * 0.05);
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, -h * 0.30); ctx.lineTo(-w * 0.30, -h * 0.30);
  ctx.moveTo(w * 0.30, -h * 0.30); ctx.lineTo(w * 0.42, -h * 0.30);
  ctx.stroke();
  // Keystone star.
  drawStar(ctx, 0, -h * 0.94, tile * 0.20, '#fff0b8');
  ctx.restore();

  // Rising motes in the beam.
  ctx.fillStyle = 'rgba(255, 230, 160, 0.9)';
  for (let i = 0; i < 9; i++) {
    const phase = (nowSeconds * 0.22 + tileNoise('motes', i, 4)) % 1;
    const mx = centre.x + (tileNoise('motes', i, 8) - 0.5) * tile * (0.7 + phase);
    const my = centre.y - phase * tile * 3.0;
    ctx.globalAlpha = (1 - phase) * 0.85;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(1.2, tile * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Pickups: flask, spool, compass and star, bobbing over a soft ring. */
function drawPickups(ctx, state, transform, nowSeconds) {
  const { tile } = transform;
  for (const pickup of state.pickups.values()) {
    const centre = cellCenter(transform, pickup.x, pickup.y);
    const bob = Math.sin(nowSeconds * 2.4 + (pickup.x * 3 + pickup.y * 7)) * tile * 0.08;
    const seen = state.explored.has(cellKey(pickup.x, pickup.y));

    ctx.save();
    ctx.globalAlpha = seen ? 1 : 0.82;
    // Ground ring so pickups read even at small tile sizes.
    ctx.strokeStyle = pickupColour(pickup.kind);
    ctx.globalAlpha *= 0.55;
    ctx.lineWidth = Math.max(1.4, tile * 0.07);
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y + tile * 0.52, tile * 0.42, tile * 0.17, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = seen ? 1 : 0.82;
    ctx.translate(centre.x, centre.y + bob);
    if (pickup.kind === 'oil') drawOilFlask(ctx, tile);
    else if (pickup.kind === 'thread') drawThreadSpool(ctx, tile);
    else if (pickup.kind === 'compass') drawCompassPickup(ctx, tile, nowSeconds);
    else drawStarPickup(ctx, tile, nowSeconds);
    ctx.restore();
  }
}

function pickupColour(kind) {
  return { oil: '#ffb84d', thread: '#ff5c96', compass: '#6fc3ff', star: '#ffd94d' }[kind] || '#ffffff';
}

function drawOilFlask(ctx, tile) {
  const s = tile;
  // Glass body with amber oil.
  ctx.fillStyle = 'rgba(255, 240, 210, 0.28)';
  roundRectPath(ctx, -s * 0.26, -s * 0.18, s * 0.52, s * 0.66, s * 0.16);
  ctx.fill();
  const oil = ctx.createLinearGradient(0, -s * 0.05, 0, s * 0.48);
  oil.addColorStop(0, '#ffc46b');
  oil.addColorStop(1, '#e07f1f');
  ctx.fillStyle = oil;
  roundRectPath(ctx, -s * 0.21, -s * 0.02, s * 0.42, s * 0.45, s * 0.12);
  ctx.fill();
  // Neck and cork.
  ctx.fillStyle = '#a8763e';
  ctx.fillRect(-s * 0.10, -s * 0.42, s * 0.20, s * 0.26);
  ctx.fillStyle = '#d9b078';
  roundRectPath(ctx, -s * 0.13, -s * 0.52, s * 0.26, s * 0.14, s * 0.05);
  ctx.fill();
  // Droplet shine.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-s * 0.10, s * 0.16, s * 0.05, s * 0.12, 0.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawThreadSpool(ctx, tile) {
  const s = tile;
  // Wooden spool wound with rose thread, a loose end curling away.
  ctx.fillStyle = '#c99a5b';
  roundRectPath(ctx, -s * 0.30, -s * 0.46, s * 0.60, s * 0.16, s * 0.06);
  ctx.fill();
  roundRectPath(ctx, -s * 0.30, s * 0.30, s * 0.60, s * 0.16, s * 0.06);
  ctx.fill();
  ctx.fillStyle = '#e8437f';
  ctx.fillRect(-s * 0.24, -s * 0.32, s * 0.48, s * 0.64);
  ctx.strokeStyle = 'rgba(255, 180, 205, 0.8)';
  ctx.lineWidth = Math.max(1, s * 0.045);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-s * 0.24, -s * 0.20 + i * s * 0.15);
    ctx.lineTo(s * 0.24, -s * 0.08 + i * s * 0.15);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ff7fab';
  ctx.lineWidth = Math.max(1.4, s * 0.07);
  ctx.beginPath();
  ctx.moveTo(s * 0.24, s * 0.28);
  ctx.quadraticCurveTo(s * 0.62, s * 0.30, s * 0.58, s * 0.62);
  ctx.stroke();
}

function drawCompassPickup(ctx, tile, nowSeconds) {
  const s = tile;
  ctx.fillStyle = '#274b73';
  ctx.strokeStyle = '#cfe6ff';
  ctx.lineWidth = Math.max(1.4, s * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.40, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#eaf4ff';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.31, 0, Math.PI * 2);
  ctx.fill();
  const angle = nowSeconds * 0.9;
  ctx.save();
  ctx.rotate(angle);
  ctx.fillStyle = '#d93b3b';
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.28); ctx.lineTo(s * 0.09, 0); ctx.lineTo(-s * 0.09, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#33506e';
  ctx.beginPath();
  ctx.moveTo(0, s * 0.28); ctx.lineTo(s * 0.09, 0); ctx.lineTo(-s * 0.09, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#274b73';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

function drawStarPickup(ctx, tile, nowSeconds) {
  const s = tile;
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.75);
  glow.addColorStop(0, 'rgba(255, 217, 77, 0.55)');
  glow.addColorStop(1, 'rgba(255, 217, 77, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.75, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.rotate(Math.sin(nowSeconds * 1.6) * 0.16);
  drawStar(ctx, 0, 0, s * 0.44, '#ffd94d');
  drawStar(ctx, 0, -s * 0.03, s * 0.30, '#ffe98a');
  ctx.restore();
}

/** Short-lived spark bursts (pickups, dead ends, the gate). */
function drawParticles(ctx, state, transform) {
  if (!state.particles) return;
  for (const particle of state.particles) {
    const centre = cellCenter(transform, particle.x, particle.y);
    ctx.globalAlpha = clamp(particle.life, 0, 1);
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, Math.max(1.2, transform.tile * particle.size), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * The cartographer: a cloaked figure with a hood, a satchel of maps and a
 * lantern swinging at arm's length. Facing flips the lantern side.
 */
function drawCartographer(ctx, state, transform, nowSeconds) {
  const { tile } = transform;
  const centre = cellCenter(transform, state.renderX, state.renderY);
  const walking = state.walkT < 1;
  const bob = walking ? Math.abs(Math.sin(nowSeconds * 14)) * tile * 0.10 : Math.sin(nowSeconds * 2.2) * tile * 0.03;
  const facingSign = state.player.facing === 'west' ? -1 : 1;
  const s = tile * 1.55; // figure height scale

  ctx.save();
  ctx.translate(centre.x, centre.y);
  // Ground shadow.
  ctx.fillStyle = 'rgba(10, 8, 24, 0.38)';
  ctx.beginPath();
  ctx.ellipse(0, tile * 0.62, tile * 0.52, tile * 0.20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -bob);

  // Cloak: a bell shape with a lighter hem.
  const cloak = ctx.createLinearGradient(0, -s * 0.62, 0, s * 0.42);
  cloak.addColorStop(0, '#7a4a8c');
  cloak.addColorStop(1, '#4a2a63');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.62);
  ctx.quadraticCurveTo(s * 0.42, -s * 0.30, s * 0.38, s * 0.40);
  ctx.quadraticCurveTo(0, s * 0.52, -s * 0.38, s * 0.40);
  ctx.quadraticCurveTo(-s * 0.42, -s * 0.30, 0, -s * 0.62);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 214, 150, 0.55)';
  ctx.lineWidth = Math.max(1.2, tile * 0.06);
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, s * 0.38);
  ctx.quadraticCurveTo(0, s * 0.50, s * 0.36, s * 0.38);
  ctx.stroke();

  // Map satchel on the hip opposite the lantern.
  ctx.save();
  ctx.translate(-facingSign * s * 0.34, s * 0.10);
  ctx.rotate(-facingSign * 0.18);
  ctx.fillStyle = '#a8763e';
  roundRectPath(ctx, -s * 0.14, -s * 0.12, s * 0.28, s * 0.26, s * 0.05);
  ctx.fill();
  ctx.fillStyle = '#f0e2c0';
  ctx.fillRect(-s * 0.10, -s * 0.18, s * 0.20, s * 0.10); // rolled chart peeking out
  ctx.restore();

  // Hood and face.
  ctx.fillStyle = '#5d3876';
  ctx.beginPath();
  ctx.arc(0, -s * 0.52, s * 0.27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(facingSign * s * 0.05, -s * 0.48, s * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2a1e';
  ctx.beginPath();
  ctx.arc(facingSign * s * 0.11, -s * 0.50, Math.max(1, s * 0.025), 0, Math.PI * 2);
  ctx.fill();
  // Hood point flopping back.
  ctx.fillStyle = '#5d3876';
  ctx.beginPath();
  ctx.moveTo(-facingSign * s * 0.10, -s * 0.76);
  ctx.quadraticCurveTo(-facingSign * s * 0.44, -s * 0.70, -facingSign * s * 0.40, -s * 0.44);
  ctx.quadraticCurveTo(-facingSign * s * 0.18, -s * 0.52, -facingSign * s * 0.06, -s * 0.58);
  ctx.closePath();
  ctx.fill();

  // Arm reaching to the lantern, which swings as they walk.
  const swing = walking ? Math.sin(nowSeconds * 14) * 0.16 : Math.sin(nowSeconds * 2.2) * 0.05;
  const handX = facingSign * s * 0.44;
  const handY = -s * 0.08;
  ctx.strokeStyle = '#5d3876';
  ctx.lineWidth = s * 0.13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(facingSign * s * 0.16, -s * 0.28);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(swing);
  drawLantern(ctx, s, nowSeconds, state.oil);
  ctx.restore();

  ctx.restore();
}

/** The brass lantern itself; flame height follows the oil level. */
function drawLantern(ctx, s, nowSeconds, oil) {
  const flicker = 0.9 + 0.1 * Math.sin(nowSeconds * 23) + 0.05 * Math.sin(nowSeconds * 41);
  const flameScale = (0.35 + (oil / 100) * 0.75) * flicker;
  // Handle.
  ctx.strokeStyle = '#8a6238';
  ctx.lineWidth = Math.max(1.2, s * 0.045);
  ctx.beginPath();
  ctx.arc(0, s * 0.02, s * 0.11, Math.PI, 0);
  ctx.stroke();
  // Cap and base.
  ctx.fillStyle = '#a8763e';
  roundRectPath(ctx, -s * 0.14, s * 0.08, s * 0.28, s * 0.07, s * 0.03);
  ctx.fill();
  roundRectPath(ctx, -s * 0.15, s * 0.38, s * 0.30, s * 0.08, s * 0.03);
  ctx.fill();
  // Glass with the flame inside.
  const glass = ctx.createRadialGradient(0, s * 0.27, 0, 0, s * 0.27, s * 0.20);
  glass.addColorStop(0, 'rgba(255, 236, 180, 0.95)');
  glass.addColorStop(1, 'rgba(255, 170, 60, 0.55)');
  ctx.fillStyle = glass;
  roundRectPath(ctx, -s * 0.12, s * 0.15, s * 0.24, s * 0.24, s * 0.05);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.ellipse(0, s * 0.30, s * 0.045 * flameScale + s * 0.02, s * 0.10 * flameScale + s * 0.02, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 60, 25, 0.8)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  roundRectPath(ctx, -s * 0.12, s * 0.15, s * 0.24, s * 0.24, s * 0.05);
  ctx.stroke();
}

/** Compass needle: a bold arrow above the cartographer, aimed at the gate. */
function drawCompassNeedle(ctx, state, transform, nowSeconds) {
  const { tile } = transform;
  const from = cellCenter(transform, state.renderX, state.renderY);
  const to = cellCenter(transform, state.maze.exit.x, state.maze.exit.y);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const remaining = state.compassUntil - state.elapsed;
  const alpha = clamp(remaining / 0.8, 0, 1);

  ctx.save();
  ctx.globalAlpha = alpha;
  // Pulsing sight ring.
  ctx.strokeStyle = 'rgba(111, 195, 255, 0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.lineDashOffset = -nowSeconds * 30;
  ctx.beginPath();
  ctx.arc(from.x, from.y, tile * (1.5 + 0.12 * Math.sin(nowSeconds * 5)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrow bobbing overhead.
  const ax = from.x;
  const ay = from.y - tile * 1.85 + Math.sin(nowSeconds * 4) * tile * 0.08;
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = '#6fc3ff';
  ctx.strokeStyle = '#eaf6ff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(tile * 0.72, 0);
  ctx.lineTo(-tile * 0.30, -tile * 0.34);
  ctx.lineTo(-tile * 0.12, 0);
  ctx.lineTo(-tile * 0.30, tile * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Distance readout under the arrow.
  const cells = Math.abs(state.maze.exit.x - state.player.x) + Math.abs(state.maze.exit.y - state.player.y);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#dff1ff';
  ctx.font = `700 ${Math.max(11, tile * 0.42)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText(`gate ≈ ${cells} paces`, from.x, from.y - tile * 2.62);
  ctx.restore();
}

/**
 * Dusk vignette plus warm lantern glow. The dark edge is kept gentle — the
 * maze stays readable — but it tightens visibly as the oil runs down.
 */
function drawLanternLight(ctx, state, transform, nowSeconds) {
  const centre = cellCenter(transform, state.renderX, state.renderY);
  const cellPitch = transform.tile * 2;
  const flicker = 1 + 0.02 * Math.sin(nowSeconds * 19) + 0.012 * Math.sin(nowSeconds * 31);
  const radius = lightRadiusCells(state) * cellPitch * flicker;
  const darkness = state.darkness ?? 0.46;

  const shade = ctx.createRadialGradient(centre.x, centre.y, radius * 0.35, centre.x, centre.y, radius * 2.5);
  shade.addColorStop(0, 'rgba(10, 8, 32, 0)');
  shade.addColorStop(0.55, `rgba(10, 8, 32, ${darkness * 0.45})`);
  shade.addColorStop(1, `rgba(8, 6, 28, ${darkness})`);
  ctx.fillStyle = shade;
  ctx.fillRect(transform.originX, transform.originY, transform.width, transform.height);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, radius);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.30)');
  glow.addColorStop(0.6, 'rgba(255, 170, 70, 0.12)');
  glow.addColorStop(1, 'rgba(255, 170, 70, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Fireflies drifting over the hedges, seeded paths, gentle blink. */
function drawFireflies(ctx, state, transform, nowSeconds) {
  const count = 34;
  for (let i = 0; i < count; i++) {
    const baseX = tileNoise('fireflies', i, 1);
    const baseY = tileNoise('fireflies', i, 2);
    const drift = 0.012;
    const fx = transform.originX + ((baseX + drift * Math.sin(nowSeconds * 0.35 + i * 2.1)) % 1) * transform.width;
    const fy = transform.originY + ((baseY + drift * Math.cos(nowSeconds * 0.28 + i * 1.7)) % 1) * transform.height;
    const blink = Math.max(0, Math.sin(nowSeconds * 1.4 + i * 2.7));
    if (blink < 0.25) continue;
    ctx.fillStyle = `rgba(255, 240, 170, ${blink * 0.85})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 230, 140, ${blink * 0.18})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Convert a #rrggbb colour to an rgba() string. */
export function hexToRgba(hex, alpha) {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
