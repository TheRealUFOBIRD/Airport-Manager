// Global constants shared by every module. 1 tile = 1 world unit (~2 m).

export const GAME_NAME = 'Airport Manager';
export const SAVE_FORMAT = 'airport-manager-save';
export const SAVE_VERSION = 1;

export const MAP_SIZE = 192;            // tiles per side
export const PLOT_SIZE = 32;            // tiles per land plot side
export const PLOTS_PER_SIDE = MAP_SIZE / PLOT_SIZE; // 6

// Plots owned at the start (plot coordinates px,py). Center 4x2 band = 128x64 tiles.
export const START_PLOTS = [
  [1, 2], [2, 2], [3, 2], [4, 2],
  [1, 3], [2, 3], [3, 3], [4, 3],
];
export const PLOT_BASE_PRICE = 250000;   // grows with every plot bought (see world commands)

// Player-built voxels: 2x2 per tile horizontally, VOXEL_MAX_Z levels high.
export const VOXEL_SIZE = 0.5;
export const VOXELS_PER_TILE = 2;
export const VOXEL_GRID = MAP_SIZE * VOXELS_PER_TILE; // 384
export const VOXEL_MAX_Z = 16;

export const WALL_HEIGHT = 1.6;          // world units (~3.2 m)
export const WALL_THICKNESS = 0.22;

export const START_MONEY = 2000000;
export const MINUTES_PER_DAY = 1440;
export const START_MINUTE = 6 * 60;      // day 0, 06:00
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
