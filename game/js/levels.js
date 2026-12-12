// levels.js — the five labyrinths of Lantern Cartographer.
//
// Each level is a place at a different hour of dusk: its own palette for the
// hedges and stone, its own size, braid (how many loops are knocked through
// the perfect maze), oil pressure and pickup counts. The renderer only reads
// these palettes; all rules live in game-state.js.

export const LEVELS = [
  {
    id: 'hedge-dusk',
    name: 'Hedge Dusk',
    subtitle: 'The garden gate',
    cols: 13,
    rows: 9,
    braid: 0.10,
    oilDrainPerSecond: 0.42,
    deadEndOilCost: 3,
    startOil: 100,
    startThread: 70,
    startCompass: 3,
    pickups: { oil: 3, thread: 2, compass: 1, star: 5 },
    parSeconds: 75,
    palette: {
      skyTop: '#2b2150', skyBottom: '#5a3358', horizon: '#c96f4a',
      boardEdge: '#241a38', floorA: '#8a7a63', floorB: '#7d6e58',
      floorGrain: '#6b5d49', hedge: '#2e6b3e', hedgeLight: '#4c995a',
      hedgeDark: '#1c4527', leaf: '#7fc46a', flower: '#e8a2c0',
      glow: '#ffc46b', accent: '#ffd98a', panel: '#221839',
    },
  },
  {
    id: 'bamboo-grove',
    name: 'Bamboo Grove',
    subtitle: 'Green shade, thin light',
    cols: 15,
    rows: 11,
    braid: 0.08,
    oilDrainPerSecond: 0.52,
    deadEndOilCost: 3.5,
    startOil: 100,
    startThread: 80,
    startCompass: 3,
    pickups: { oil: 4, thread: 2, compass: 2, star: 6 },
    parSeconds: 105,
    palette: {
      skyTop: '#0f2e33', skyBottom: '#1d4a42', horizon: '#7fb069',
      boardEdge: '#0d2622', floorA: '#7d8471', floorB: '#6f7863',
      floorGrain: '#5c6454', hedge: '#2f7d4f', hedgeLight: '#57b06e',
      hedgeDark: '#1b4d30', leaf: '#a7d97c', flower: '#f2e6a2',
      glow: '#ffe08a', accent: '#cdeac0', panel: '#122b28',
    },
  },
  {
    id: 'autumn-maze',
    name: 'Autumn Maze',
    subtitle: 'Copper leaves, early dark',
    cols: 17,
    rows: 11,
    braid: 0.07,
    oilDrainPerSecond: 0.62,
    deadEndOilCost: 4,
    startOil: 100,
    startThread: 90,
    startCompass: 3,
    pickups: { oil: 5, thread: 3, compass: 2, star: 7 },
    parSeconds: 130,
    palette: {
      skyTop: '#331d3d', skyBottom: '#6e2f35', horizon: '#e08a3c',
      boardEdge: '#2a1830', floorA: '#8d7460', floorB: '#7f6652',
      floorGrain: '#6a5543', hedge: '#8a4b2a', hedgeLight: '#c26d35',
      hedgeDark: '#5c2f1c', leaf: '#e0a458', flower: '#d95f4b',
      glow: '#ffcf7d', accent: '#ffb37a', panel: '#2b1a2e',
    },
  },
  {
    id: 'stone-crypt',
    name: 'Stone Crypt',
    subtitle: 'Cold walls, older maps',
    cols: 19,
    rows: 13,
    braid: 0.06,
    oilDrainPerSecond: 0.72,
    deadEndOilCost: 4.5,
    startOil: 100,
    startThread: 100,
    startCompass: 4,
    pickups: { oil: 6, thread: 3, compass: 2, star: 8 },
    parSeconds: 165,
    palette: {
      skyTop: '#10182e', skyBottom: '#26324f', horizon: '#5f7fa6',
      boardEdge: '#121a2c', floorA: '#6e7484', floorB: '#5f6577',
      floorGrain: '#4c5263', hedge: '#46536b', hedgeLight: '#68799a',
      hedgeDark: '#2c3649', leaf: '#93a7c4', flower: '#b8c7de',
      glow: '#ffd27a', accent: '#a9c6e8', panel: '#161f33',
    },
  },
  {
    id: 'midnight-garden',
    name: 'Midnight Garden',
    subtitle: 'The last page of the atlas',
    cols: 21,
    rows: 13,
    braid: 0.05,
    oilDrainPerSecond: 0.84,
    deadEndOilCost: 5,
    startOil: 100,
    startThread: 115,
    startCompass: 4,
    pickups: { oil: 7, thread: 3, compass: 3, star: 9 },
    parSeconds: 200,
    palette: {
      skyTop: '#0a0d26', skyBottom: '#241a4d', horizon: '#7a5fa8',
      boardEdge: '#100e2a', floorA: '#5f5a78', floorB: '#524e69',
      floorGrain: '#423e57', hedge: '#2c3a6e', hedgeLight: '#47579c',
      hedgeDark: '#1b2450', leaf: '#7f8fd0', flower: '#c9a7eb',
      glow: '#ffe29a', accent: '#cdbcf2', panel: '#171238',
    },
  },
];

/** Look up a level definition by index, clamped into range. */
export function levelAt(index) {
  const i = Math.max(0, Math.min(LEVELS.length - 1, index));
  return LEVELS[i];
}

/** Human label such as "Level 2 of 5". */
export function levelLabel(index) {
  return `Level ${index + 1} of ${LEVELS.length}`;
}
