// Simulation tunables (balancing lives here). Pure data, no imports of three.
export const TICK = 0.1;                 // game minutes per fixed logic step
export const MAX_TICKS_PER_FRAME = 24;   // cap work per frame (8x at 30 fps needs ~3)

export const PAX_CAP = 1200;             // hard cap of simulated passenger agents (rest are "virtual")
export const PAX_SPEED = 2.1;            // tiles per game minute
export const PAX_RUSH_SPEED = 2.8;
export const STAFF_SPEED = 2.3;
export const PATH_BUDGET = 60000;        // A* node expansions per frame

export const DEP_SPAWN_START = 170;      // pax arrive between dep-170 and dep-60
export const DEP_SPAWN_END = 60;
export const CHECKIN_CLOSE = 25;         // check-in closes dep-25
export const BOARD_LEAD = { S: 30, M: 36, L: 46 }; // boarding opens dep - lead
export const GATE_CLOSE = 4;             // last boarding dep-4 (unless delayed)
export const MAX_DELAY = 90;
export const BAG_CHANCE = 0.7;

export const NIGHT_START = 23 * 60;      // no flights 23:00-05:00 without night ops
export const NIGHT_END = 5 * 60;

// Aircraft motion (tiles, game minutes)
export const AC = {
  approachDist: 150, approachSpeed: 28, touchdownSpeed: 22, glide: 0.095, flare: 14,
  taxiSpeed: 5.5, taxiTurnRadius: 3.2, pushSpeed: 1.6, exitSpeed: 6,
  rollout: { S: 26, M: 40, L: 58 }, rotateDist: { S: 30, M: 46, L: 66 }, rotateSpeed: 30,
  climbAngle: 0.15, despawnAlt: 34,
};
export const VEH_SPEED = 4.5;

// Ground ops durations (game minutes)
export const OPS = { stairs: 1.5, fuelTruck: 8, fuelExternal: 16, catering: 6, tugCapacity: 30 };

// Economy
export const PARKING_FEE = 14;
export const UTILITY_PER_TILE = 1.2;     // per interior tile per day
export const LOAN_RATE = { easy: 0.0012, normal: 0.0018, hard: 0.0026 };
export const DIFFICULTY = {
  easy: { money: 1.5, income: 1.15, cost: 0.85 },
  normal: { money: 1, income: 1, cost: 1 },
  hard: { money: 0.6, income: 0.85, cost: 1.15 },
};
export const CANCEL_COMP = { S: 1500, M: 4000, L: 9000 };   // per cancelled flight
export const CLASS_RANK = { S: 1, M: 2, L: 3 };
export const CLASS_FEES = {          // base offer economics per class
  S: { pay: [30, 42], landing: [1400, 2000] },
  M: { pay: [36, 48], landing: [3200, 4600] },
  L: { pay: [48, 64], landing: [7500, 10500] },
};

// Staff
export const ENERGY_DRAIN = 0.16;        // per game minute while working
export const ENERGY_REST = 1.3;          // per game minute in a valid staff room
export const ENERGY_REST_POOR = 0.3;     // without a staff room
export const REST_AT = 28;
