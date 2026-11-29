// Global constants shared by every module. 1 tile = 1 world unit (~2 m).

export const GAME_NAME = 'Airport Manager';
export const SAVE_FORMAT = 'airport-manager-save';
export const SAVE_VERSION = 1;

export const MAP_SIZE = 512;            // tiles per side (~1 km)
export const PLOT_SIZE = 32;            // tiles per land plot side
export const PLOTS_PER_SIDE = MAP_SIZE / PLOT_SIZE; // 16 -> 256 plots

// Plots owned at the start (plot coordinates px,py): a 4x2 block (128x64 tiles) on the SOUTH
// border of the map, where the public highway and road gateways connect to the outside world.
export const START_PLOTS = [
  [6, 14], [7, 14], [8, 14], [9, 14],
  [6, 15], [7, 15], [8, 15], [9, 15],
];
export const PLOT_BASE_PRICE = 150000;   // grows with every plot bought (see plotPrice in commands.js)
export const PLOT_PRICE_GROWTH = 0.12;

// Road gateways: where the public road network enters the map. Each is a 2-lane road stub
// running from the map border inward (`len` tiles). Traffic (cars, taxis, buses, staff,
// passengers, service trucks) enters and leaves ONLY through gateways that the player has
// connected with road tiles. Gateways on unowned land become usable once the plot is bought.
// dir = direction pointing INTO the map: [dx, dy].
export const GATEWAYS = [
  { id: 'S1', name: 'South Motorway', x: 236, y: 511, dir: [0, -1], len: 10, width: 2, main: true },
  { id: 'S2', name: 'South Road', x: 296, y: 511, dir: [0, -1], len: 6, width: 2 },
  { id: 'S3', name: 'Southwest Road', x: 120, y: 511, dir: [0, -1], len: 6, width: 2 },
  { id: 'S4', name: 'Southeast Road', x: 400, y: 511, dir: [0, -1], len: 6, width: 2 },
  { id: 'W1', name: 'West Road', x: 0, y: 420, dir: [1, 0], len: 6, width: 2 },
  { id: 'W2', name: 'West Highway', x: 0, y: 200, dir: [1, 0], len: 6, width: 2 },
  { id: 'E1', name: 'East Road', x: 511, y: 420, dir: [-1, 0], len: 6, width: 2 },
  { id: 'E2', name: 'East Highway', x: 511, y: 200, dir: [-1, 0], len: 6, width: 2 },
  { id: 'N1', name: 'North Road', x: 256, y: 0, dir: [0, 1], len: 6, width: 2 },
];

export const WALL_HEIGHT = 1.6;          // world units (~3.2 m)
export const WALL_THICKNESS = 0.22;

export const START_MONEY = 2000000;
export const MINUTES_PER_DAY = 1440;
export const START_MINUTE = 8 * 60;      // day 0, 08:00 (bright first impression)
export const GAME_MINUTES_PER_SECOND = 1; // at speed 1x

export const SPEEDS = [0, 1, 2, 4, 8];

export const DEMOLISH_REFUND = 0.5;

// Aircraft classes. Sizes in tiles (compressed "game scale").
export const AIRCRAFT_CLASSES = {
  S: { name: 'Regional', length: 11, span: 12, standSize: 14, minRunway: 50, pax: [40, 72], turnaround: 45, model: 'aircraft_small' },
  M: { name: 'Narrow-body', length: 17, span: 17, standSize: 20, minRunway: 75, pax: [120, 186], turnaround: 60, model: 'aircraft_medium' },
  L: { name: 'Wide-body', length: 25, span: 25, standSize: 28, minRunway: 105, pax: [250, 380], turnaround: 90, model: 'aircraft_large' },
};
export const RUNWAY_MIN_WIDTH = 4;

export const PLAYER_COLORS = ['#3aa7ff', '#ff8a3a', '#6ad36a', '#e05ad6'];
