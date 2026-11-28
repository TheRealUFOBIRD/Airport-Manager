// Single source of truth for everything buildable / hireable / unlockable.
// UI reads this to build menus, sim reads it for gameplay, render/models read `model` ids.
//
// Object local frame (rotation 0): footprint covers local tiles lx in [0,w), ly in [0,h).
// The FRONT of the object faces +ly (grid +y, world +Z). Interaction spots may lie
// outside the footprint (e.g. ly = h means "the tile just in front").

// ---------------------------------------------------------------- floors
// cls: exterior | interior | road | parking | apron | taxiway | runway
export const FLOORS = [
  null, // 0 = natural ground (grass)
  { id: 1, key: 'sidewalk', name: 'Pavement', cls: 'exterior', cost: 25, color: '#a7a59e', desc: 'Outdoor walkway for passengers.' },
  { id: 2, key: 'tile', name: 'Terminal Tile', cls: 'interior', cost: 45, color: '#d9d6cf', desc: 'Standard polished terminal floor.' },
  { id: 3, key: 'marble', name: 'Marble', cls: 'interior', cost: 110, color: '#ece9e4', desc: 'Premium floor. Raises passenger comfort.', comfort: 2 },
  { id: 4, key: 'carpet', name: 'Carpet', cls: 'interior', cost: 60, color: '#4b5d7a', desc: 'Quiet carpet for lounges and gates.', comfort: 1 },
  { id: 5, key: 'vinyl', name: 'Service Vinyl', cls: 'interior', cost: 35, color: '#8d9a8f', desc: 'Durable floor for staff and baggage areas.' },
  { id: 6, key: 'road', name: 'Road', cls: 'road', cost: 60, color: '#3b3d40', desc: 'Landside road for cars, taxis and buses.' },
  { id: 7, key: 'parking', name: 'Car Park', cls: 'parking', cost: 50, color: '#45484c', desc: 'Parking lot. Generates parking income.' },
  { id: 8, key: 'apron', name: 'Apron', cls: 'apron', cost: 90, color: '#9b9a95', desc: 'Concrete apron for stands and ground vehicles.' },
  { id: 9, key: 'taxiway', name: 'Taxiway', cls: 'taxiway', cost: 120, color: '#4a4c4f', desc: 'Connects runways to the apron.' },
  { id: 10, key: 'runway', name: 'Runway', cls: 'runway', cost: 250, color: '#2f3134', desc: 'Must be a straight strip at least 4 tiles wide.' },
];

// ---------------------------------------------------------------- walls
// pass: none | all | staff   (who can walk through)
export const WALLS = [
  null,
  { id: 1, key: 'concrete', name: 'Concrete Wall', kind: 'solid', pass: 'none', cost: 150, color: '#cfcac0' },
  { id: 2, key: 'brick', name: 'Brick Wall', kind: 'solid', pass: 'none', cost: 180, color: '#9a5a44' },
  { id: 3, key: 'glass', name: 'Glass Wall', kind: 'glass', pass: 'none', cost: 260, color: '#9cc7d8' },
  { id: 4, key: 'door', name: 'Sliding Door', kind: 'door', pass: 'all', cost: 900, color: '#7fb6c9' },
  { id: 5, key: 'staffdoor', name: 'Staff Door', kind: 'door', pass: 'staff', cost: 700, color: '#d9a441' },
  { id: 6, key: 'fence', name: 'Security Fence', kind: 'fence', pass: 'none', cost: 80, color: '#8c9196' },
  { id: 7, key: 'fencegate', name: 'Fence Gate', kind: 'fence', pass: 'staff', cost: 400, color: '#c9a640' },
];

// ---------------------------------------------------------------- zones / rooms
export const ZONES = [
  null,
  { id: 1, key: 'restroom', name: 'Restroom', color: '#4fb3e8', staffOnly: false, requires: ['toilet_stall', 'sink'], desc: 'Needs toilets and sinks.' },
  { id: 2, key: 'staffroom', name: 'Staff Room', color: '#e8a84f', staffOnly: true, requires: ['staff_locker'], desc: 'Staff rest here to recover energy. Needs lockers.' },
  { id: 3, key: 'baggage', name: 'Baggage Hall', color: '#a77be0', staffOnly: true, requires: ['baggage_sorter'], desc: 'Bags from check-in are sorted here.' },
  { id: 4, key: 'gate', name: 'Gate Lounge', color: '#5fd38a', staffOnly: false, requires: ['gate_desk'], desc: 'Departure gate. Must be behind security.' },
  { id: 5, key: 'foodcourt', name: 'Food Court', color: '#f06a5a', staffOnly: false, requires: [], desc: 'Restaurants and cafés.' },
  { id: 6, key: 'retail', name: 'Retail', color: '#f0d35a', staffOnly: false, requires: [], desc: 'Shops and duty free.' },
  { id: 7, key: 'office', name: 'Office', color: '#8fa3b8', staffOnly: true, requires: ['office_desk'], desc: 'Each office desk raises the staff limit.' },
  { id: 8, key: 'staffonly', name: 'Staff Only', color: '#b06060', staffOnly: true, requires: [], desc: 'Generic restricted area.' },
];

// ---------------------------------------------------------------- staff
export const STAFF_ROLES = {
  checkin: { name: 'Check-in Agent', wage: 140, color: '#2d5fa8', desc: 'Works check-in and info desks.' },
  security: { name: 'Security Officer', wage: 170, color: '#2b2f36', desc: 'Operates security checkpoints.' },
  gate: { name: 'Gate Agent', wage: 150, color: '#7a2d4f', desc: 'Boards passengers at gates.' },
  janitor: { name: 'Janitor', wage: 100, color: '#4f7f3a', desc: 'Cleans litter and restrooms.' },
  baggage: { name: 'Baggage Handler', wage: 130, color: '#d97a1e', desc: 'Sorts and transports luggage.' },
  ground: { name: 'Ground Crew', wage: 140, color: '#e0c21e', desc: 'Fuels and services aircraft.' },
};
export const BASE_STAFF_LIMIT = 12;      // without offices
export const STAFF_PER_OFFICE_DESK = 8;

// ---------------------------------------------------------------- upgrades
export const UPGRADES = [
  { id: 'medium', name: 'Narrow-body Operations', cost: 400000, rating: 2, requires: [], desc: 'Unlocks medium stands and narrow-body contracts.' },
  { id: 'large', name: 'Wide-body Operations', cost: 1200000, rating: 3.5, requires: ['medium'], desc: 'Unlocks large stands and wide-body contracts.' },
  { id: 'jetbridge', name: 'Jet Bridges', cost: 250000, rating: 2, requires: [], desc: 'Board passengers dry-footed. Big comfort boost.' },
  { id: 'selfservice', name: 'Self-Service Check-in', cost: 150000, rating: 1.5, requires: [], desc: 'Unstaffed check-in kiosks.' },
  { id: 'advsecurity', name: 'Advanced Security', cost: 300000, rating: 2.5, requires: [], desc: 'Body scanners with double throughput.' },
  { id: 'dutyfree', name: 'Duty Free Licence', cost: 200000, rating: 2, requires: [], desc: 'Large duty-free shops.' },
  { id: 'nightops', name: 'Night Operations', cost: 350000, rating: 2, requires: [], desc: 'Flights between 23:00 and 05:00. Needs runway lights.' },
  { id: 'autobaggage', name: 'Automated Baggage', cost: 400000, rating: 3, requires: [], desc: 'Sorters process bags twice as fast.' },
];

// ---------------------------------------------------------------- objects
// placeOn: interior | exterior | apron | ground (natural or exterior) | any
// solid: default true. walkable: footprint tiles anyone may walk on.
// staffSpots: tiles staff stand on (inside footprint, staff-walkable).
// userSpots: where passengers stand to use it. seats: sitting positions.
// fn: gameplay function tag used by the simulation.
export const OBJECT_CATEGORIES = [
  { id: 'terminal', name: 'Terminal' },
  { id: 'gates', name: 'Gates' },
  { id: 'facilities', name: 'Facilities' },
  { id: 'commerce', name: 'Food & Retail' },
  { id: 'baggage', name: 'Baggage' },
  { id: 'airside', name: 'Airside' },
  { id: 'landside', name: 'Landside' },
  { id: 'decor', name: 'Decoration' },
];

const O = (o) => ({ solid: true, rotatable: true, placeOn: 'interior', zone: null, upkeep: Math.round(o.cost * 0.002), ...o });

export const OBJECT_LIST = [
  // ---- terminal
  O({ id: 'checkin_desk', name: 'Check-in Desk', cat: 'terminal', size: [1, 2], cost: 12000, model: 'checkin_desk', fn: 'checkin', staffRole: 'checkin', staffSpots: [[0, 0]], userSpots: [[0, 2]], desc: 'Passengers check in and drop bags. Connect to a baggage sorter with conveyors.' }),
  O({ id: 'self_checkin', name: 'Check-in Kiosk', cat: 'terminal', size: [1, 1], cost: 6000, model: 'self_checkin', fn: 'checkin', userSpots: [[0, 1]], unlock: 'selfservice', desc: 'Unstaffed check-in for passengers without bags.' }),
  O({ id: 'security_checkpoint', name: 'Security Checkpoint', cat: 'terminal', size: [3, 3], cost: 45000, model: 'security_checkpoint', fn: 'security', staffRole: 'security', staffSpots: [[2, 1]], walkable: [[1, 0], [1, 1], [1, 2]], userSpots: [[1, 3]], desc: 'Passengers enter from the front and exit at the back into the secure area.' }),
  O({ id: 'body_scanner', name: 'Body Scanner Lane', cat: 'terminal', size: [3, 3], cost: 90000, model: 'body_scanner', fn: 'security', speed: 2, staffRole: 'security', staffSpots: [[2, 1]], walkable: [[1, 0], [1, 1], [1, 2]], userSpots: [[1, 3]], unlock: 'advsecurity', desc: 'Twice as fast as a standard checkpoint.' }),
  O({ id: 'info_desk', name: 'Information Desk', cat: 'terminal', size: [2, 2], cost: 8000, model: 'info_desk', fn: 'info', staffRole: 'checkin', staffSpots: [[0, 0]], userSpots: [[0, 2], [1, 2]], desc: 'Improves passenger satisfaction nearby.' }),
  O({ id: 'queue_barrier', name: 'Queue Barrier', cat: 'terminal', size: [1, 1], cost: 300, model: 'queue_barrier', fn: 'deco', desc: 'Stanchions to shape queues.' }),
  O({ id: 'bench', name: 'Bench', cat: 'terminal', size: [2, 1], cost: 900, model: 'bench', fn: 'seat', seats: [[0, 0], [1, 0]], desc: 'Seating for waiting passengers.' }),
  O({ id: 'departure_board', name: 'Departure Board', cat: 'terminal', size: [1, 1], cost: 3500, model: 'departure_board', fn: 'deco', comfort: 2, desc: 'Flight information display.' }),
  O({ id: 'trash_bin', name: 'Trash Bin', cat: 'terminal', size: [1, 1], cost: 250, model: 'trash_bin', fn: 'bin', placeOn: 'any', desc: 'Reduces litter nearby.' }),
  O({ id: 'atm', name: 'ATM', cat: 'terminal', size: [1, 1], cost: 4000, model: 'atm', fn: 'atm', userSpots: [[0, 1]], desc: 'Small fee income.' }),
  O({ id: 'vending_machine', name: 'Vending Machine', cat: 'terminal', size: [1, 1], cost: 3000, model: 'vending_machine', fn: 'vending', userSpots: [[0, 1]], desc: 'Snacks and drinks.' }),
  O({ id: 'water_fountain', name: 'Water Fountain', cat: 'terminal', size: [1, 1], cost: 1200, model: 'water_fountain', fn: 'drink', userSpots: [[0, 1]], desc: 'Free drinking water.' }),

  // ---- gates
  O({ id: 'gate_desk', name: 'Gate Desk', cat: 'gates', size: [2, 2], cost: 18000, model: 'gate_desk', fn: 'gate', zone: 'gate', staffRole: 'gate', staffSpots: [[0, 0]], userSpots: [[0, 2], [1, 2]], desc: 'Boards passengers. Link it to a stand. Place inside a Gate Lounge behind security.' }),
  O({ id: 'seat_row', name: 'Gate Seating', cat: 'gates', size: [3, 1], cost: 1500, model: 'seat_row', fn: 'seat', seats: [[0, 0], [1, 0], [2, 0]], desc: 'Row of three seats.' }),
  O({ id: 'gate_sign', name: 'Gate Sign', cat: 'gates', size: [1, 1], cost: 1500, model: 'gate_sign', fn: 'deco', comfort: 1, desc: 'Gate number display.' }),
  O({ id: 'jet_bridge', name: 'Jet Bridge', cat: 'gates', size: [2, 7], cost: 120000, model: 'jet_bridge', fn: 'jetbridge', placeOn: 'apron', solid: false, unlock: 'jetbridge', desc: 'Place on the apron touching the terminal, front facing the stand.' }),

  // ---- facilities
  O({ id: 'toilet_stall', name: 'Toilet Stall', cat: 'facilities', size: [1, 1], cost: 2500, model: 'toilet_stall', fn: 'toilet', zone: 'restroom', userSpots: [[0, 1]], desc: 'Place inside a Restroom.' }),
  O({ id: 'sink', name: 'Sink', cat: 'facilities', size: [1, 1], cost: 1500, model: 'sink', fn: 'sink', zone: 'restroom', userSpots: [[0, 1]], desc: 'Place inside a Restroom.' }),
  O({ id: 'staff_locker', name: 'Staff Lockers', cat: 'facilities', size: [1, 1], cost: 1200, model: 'staff_locker', fn: 'locker', zone: 'staffroom', userSpots: [[0, 1]], desc: 'Required for a Staff Room.' }),
  O({ id: 'staff_table', name: 'Staff Table', cat: 'facilities', size: [2, 2], cost: 2500, model: 'staff_table', fn: 'rest', zone: 'staffroom', seats: [[0, 0], [1, 0], [0, 1], [1, 1]], desc: 'Staff rest here.' }),
  O({ id: 'coffee_machine', name: 'Coffee Machine', cat: 'facilities', size: [1, 1], cost: 2200, model: 'coffee_machine', fn: 'rest', zone: 'staffroom', userSpots: [[0, 1]], desc: 'Staff recover energy faster.' }),
  O({ id: 'staff_sofa', name: 'Staff Sofa', cat: 'facilities', size: [2, 1], cost: 2000, model: 'staff_sofa', fn: 'rest', zone: 'staffroom', seats: [[0, 0], [1, 0]], desc: 'Comfortable rest spot.' }),
  O({ id: 'office_desk', name: 'Office Desk', cat: 'facilities', size: [2, 1], cost: 4000, model: 'office_desk', fn: 'office', zone: 'office', userSpots: [[0, 1]], desc: `Each desk raises the staff limit.` }),
  O({ id: 'filing_cabinet', name: 'Filing Cabinet', cat: 'facilities', size: [1, 1], cost: 600, model: 'filing_cabinet', fn: 'deco', desc: 'Office furniture.' }),

  // ---- commerce
  O({ id: 'cafe_counter', name: 'Café', cat: 'commerce', size: [3, 2], cost: 25000, model: 'cafe_counter', fn: 'food', zone: 'foodcourt', userSpots: [[0, 2], [1, 2], [2, 2]], desc: 'Coffee and pastries. Place in a Food Court.' }),
  O({ id: 'burger_counter', name: 'Burger Bar', cat: 'commerce', size: [3, 2], cost: 30000, model: 'burger_counter', fn: 'food', zone: 'foodcourt', userSpots: [[0, 2], [1, 2], [2, 2]], desc: 'Hot meals. Place in a Food Court.' }),
  O({ id: 'food_table', name: 'Dining Table', cat: 'commerce', size: [2, 2], cost: 1800, model: 'food_table', fn: 'seat', seats: [[0, 0], [1, 0], [0, 1], [1, 1]], desc: 'Seats four.' }),
  O({ id: 'newsstand', name: 'Newsstand', cat: 'commerce', size: [2, 2], cost: 18000, model: 'newsstand', fn: 'shop', zone: 'retail', userSpots: [[0, 2], [1, 2]], desc: 'Magazines and snacks. Place in Retail.' }),
  O({ id: 'dutyfree_shop', name: 'Duty Free Shop', cat: 'commerce', size: [3, 3], cost: 60000, model: 'dutyfree_shop', fn: 'shop', zone: 'retail', userSpots: [[0, 3], [1, 3], [2, 3]], unlock: 'dutyfree', desc: 'High revenue retail behind security.' }),
  O({ id: 'shop_shelf', name: 'Shop Shelf', cat: 'commerce', size: [2, 1], cost: 1500, model: 'shop_shelf', fn: 'deco', desc: 'Retail decoration.' }),

  // ---- baggage
  O({ id: 'conveyor', name: 'Conveyor Belt', cat: 'baggage', size: [1, 1], cost: 600, model: 'conveyor', fn: 'conveyor', placeOn: 'any', desc: 'Moves bags toward its front. Chain from check-in desks to a sorter.' }),
  O({ id: 'baggage_sorter', name: 'Baggage Sorter', cat: 'baggage', size: [3, 3], cost: 40000, model: 'baggage_sorter', fn: 'sorter', zone: 'baggage', staffRole: 'baggage', staffSpots: [[1, 0]], userSpots: [[1, 3]], desc: 'Sorts checked bags for loading. Place in a Baggage Hall.' }),
  O({ id: 'baggage_claim', name: 'Baggage Claim', cat: 'baggage', size: [5, 2], cost: 35000, model: 'baggage_claim', fn: 'claim', userSpots: [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]], desc: 'Arriving passengers collect bags here.' }),

  // ---- airside
  O({ id: 'stand_small', name: 'Regional Stand', cat: 'airside', size: [14, 14], cost: 30000, model: 'stand_small', fn: 'stand', aircraftClass: 'S', placeOn: 'apron', solid: false, desc: 'Parking for regional aircraft. Front faces the terminal.' }),
  O({ id: 'stand_medium', name: 'Narrow-body Stand', cat: 'airside', size: [20, 20], cost: 60000, model: 'stand_medium', fn: 'stand', aircraftClass: 'M', placeOn: 'apron', solid: false, unlock: 'medium', desc: 'Parking for narrow-body aircraft (fits regional too).' }),
  O({ id: 'stand_large', name: 'Wide-body Stand', cat: 'airside', size: [28, 28], cost: 120000, model: 'stand_large', fn: 'stand', aircraftClass: 'L', placeOn: 'apron', solid: false, unlock: 'large', desc: 'Parking for any aircraft.' }),
  O({ id: 'control_tower', name: 'Control Tower', cat: 'airside', size: [4, 4], cost: 150000, model: 'control_tower', fn: 'tower', placeOn: 'ground', rotatable: true, desc: 'Required before any flight can operate.' }),
  O({ id: 'fire_station', name: 'Fire Station', cat: 'airside', size: [6, 5], cost: 90000, model: 'fire_station', fn: 'fire', placeOn: 'ground', desc: 'Required for narrow-body and wide-body operations.' }),
  O({ id: 'fuel_depot', name: 'Fuel Depot', cat: 'airside', size: [5, 4], cost: 80000, model: 'fuel_depot', fn: 'fuel', placeOn: 'ground', desc: 'Fuel trucks refuel aircraft from here.' }),
  O({ id: 'vehicle_depot', name: 'Vehicle Depot', cat: 'airside', size: [6, 4], cost: 40000, model: 'vehicle_depot', fn: 'depot', placeOn: 'apron', solid: false, desc: 'Home of baggage tugs and service vehicles.' }),
  O({ id: 'hangar', name: 'Maintenance Hangar', cat: 'airside', size: [12, 10], cost: 220000, model: 'hangar', fn: 'hangar', placeOn: 'ground', desc: 'Raises airline satisfaction and rating.' }),
  O({ id: 'runway_light', name: 'Runway Light', cat: 'airside', size: [1, 1], cost: 200, model: 'runway_light', fn: 'runwaylight', placeOn: 'any', solid: false, rotatable: false, desc: 'Edge lighting. Needed for night operations.' }),
  O({ id: 'windsock', name: 'Windsock', cat: 'airside', size: [1, 1], cost: 500, model: 'windsock', fn: 'deco', placeOn: 'ground', desc: 'Classic airfield detail.' }),
  O({ id: 'radar', name: 'Radar', cat: 'airside', size: [2, 2], cost: 50000, model: 'radar', fn: 'radar', placeOn: 'ground', desc: 'Reduces delays.' }),

  // ---- landside
  O({ id: 'bus_stop', name: 'Bus Stop', cat: 'landside', size: [3, 1], cost: 6000, model: 'bus_stop', fn: 'spawn', placeOn: 'exterior', desc: 'Passengers arrive and leave here. Place next to a road.' }),
  O({ id: 'taxi_stand', name: 'Taxi Stand', cat: 'landside', size: [3, 1], cost: 4000, model: 'taxi_stand', fn: 'spawn', placeOn: 'exterior', desc: 'Passengers arrive and leave here.' }),
  O({ id: 'parking_machine', name: 'Parking Meter', cat: 'landside', size: [1, 1], cost: 2500, model: 'parking_machine', fn: 'deco', placeOn: 'exterior', desc: 'Boosts parking income.' }),
  O({ id: 'street_lamp', name: 'Street Lamp', cat: 'landside', size: [1, 1], cost: 700, model: 'street_lamp', fn: 'light', placeOn: 'any', desc: 'Lights up the night.' }),
  O({ id: 'airport_sign', name: 'Airport Sign', cat: 'landside', size: [4, 1], cost: 8000, model: 'airport_sign', fn: 'deco', placeOn: 'ground', comfort: 2, desc: 'Monumental entrance sign.' }),
  O({ id: 'fountain', name: 'Fountain', cat: 'landside', size: [3, 3], cost: 12000, model: 'fountain', fn: 'deco', placeOn: 'any', comfort: 3, desc: 'Plaza centerpiece.' }),
  O({ id: 'bench_outdoor', name: 'Park Bench', cat: 'landside', size: [2, 1], cost: 700, model: 'bench_outdoor', fn: 'seat', placeOn: 'ground', seats: [[0, 0], [1, 0]], desc: 'Outdoor seating.' }),
  O({ id: 'flag_pole', name: 'Flag Pole', cat: 'landside', size: [1, 1], cost: 1000, model: 'flag_pole', fn: 'deco', placeOn: 'ground', desc: 'Waving flag.' }),

  // ---- decoration
  O({ id: 'plant_pot', name: 'Potted Plant', cat: 'decor', size: [1, 1], cost: 400, model: 'plant_pot', fn: 'deco', placeOn: 'any', comfort: 1, desc: 'Greenery.' }),
  O({ id: 'palm_indoor', name: 'Indoor Palm', cat: 'decor', size: [1, 1], cost: 900, model: 'palm_indoor', fn: 'deco', placeOn: 'any', comfort: 2, desc: 'Tall potted palm.' }),
  O({ id: 'tree', name: 'Tree', cat: 'decor', size: [1, 1], cost: 300, model: 'tree', fn: 'deco', placeOn: 'ground', desc: 'Deciduous tree.' }),
  O({ id: 'tree_pine', name: 'Pine Tree', cat: 'decor', size: [1, 1], cost: 300, model: 'tree_pine', fn: 'deco', placeOn: 'ground', desc: 'Conifer.' }),
  O({ id: 'hedge', name: 'Hedge', cat: 'decor', size: [1, 1], cost: 150, model: 'hedge', fn: 'deco', placeOn: 'ground', desc: 'Trimmed hedge block.' }),
  O({ id: 'sculpture', name: 'Art Sculpture', cat: 'decor', size: [2, 2], cost: 15000, model: 'sculpture', fn: 'deco', placeOn: 'any', comfort: 4, desc: 'Modern art piece.' }),
  O({ id: 'planter_box', name: 'Planter Box', cat: 'decor', size: [2, 1], cost: 700, model: 'planter_box', fn: 'deco', placeOn: 'any', comfort: 1, desc: 'Long planter with shrubs.' }),
];

export const OBJECTS = Object.fromEntries(OBJECT_LIST.map((o) => [o.id, o]));

// ---------------------------------------------------------------- voxel materials (player voxel build mode)
// mat: std | metal | glass | emissive
export const VOXEL_MATERIALS = [
  null,
  { id: 1, name: 'Concrete', color: '#b9b6ae', mat: 'std', rough: 0.9 },
  { id: 2, name: 'White Plaster', color: '#ecebe6', mat: 'std', rough: 0.8 },
  { id: 3, name: 'Brick', color: '#9a5442', mat: 'std', rough: 0.95 },
  { id: 4, name: 'Sandstone', color: '#d6c29a', mat: 'std', rough: 0.9 },
  { id: 5, name: 'Dark Stone', color: '#4a4d52', mat: 'std', rough: 0.8 },
  { id: 6, name: 'Wood', color: '#9a6a3f', mat: 'std', rough: 0.75 },
  { id: 7, name: 'Steel', color: '#a8adb3', mat: 'metal', rough: 0.35 },
  { id: 8, name: 'Dark Metal', color: '#3a3e44', mat: 'metal', rough: 0.4 },
  { id: 9, name: 'Copper', color: '#b8734a', mat: 'metal', rough: 0.35 },
  { id: 10, name: 'Glass', color: '#9fd2e6', mat: 'glass', rough: 0.05 },
  { id: 11, name: 'Tinted Glass', color: '#3d5866', mat: 'glass', rough: 0.05 },
  { id: 12, name: 'Hedge', color: '#3f6b35', mat: 'std', rough: 1.0 },
  { id: 13, name: 'Red Paint', color: '#b8322c', mat: 'std', rough: 0.5 },
  { id: 14, name: 'Blue Paint', color: '#2c5cb8', mat: 'std', rough: 0.5 },
  { id: 15, name: 'Yellow Paint', color: '#e0b52c', mat: 'std', rough: 0.5 },
  { id: 16, name: 'Black', color: '#1d1f22', mat: 'std', rough: 0.6 },
  { id: 17, name: 'Light Panel', color: '#fff3d6', mat: 'emissive', rough: 0.5 },
];
export const VOXEL_COST = 8;

export const floorByKey = (k) => FLOORS.find((f) => f && f.key === k);
export const wallByKey = (k) => WALLS.find((w) => w && w.key === k);
export const zoneByKey = (k) => ZONES.find((z) => z && z.key === k);
