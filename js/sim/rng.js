// Deterministic helpers: seeded RNG stored in sim.rng (uint32), hashing, names.

/** Returns rand() -> [0,1) that advances holder.rng (plain number, survives JSON). */
export function makeRng(holder) {
  if (!Number.isFinite(holder.rng)) holder.rng = 0x1234567;
  return function rand() {
    let t = (holder.rng = (holder.rng + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash32(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}
export const hash01 = (n) => hash32(n) / 4294967296;

export const rint = (rand, a, b) => a + Math.floor(rand() * (b - a + 1));
export const rrange = (rand, a, b) => a + rand() * (b - a);
export const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];

const FIRST = ['Alex', 'Mia', 'Noah', 'Lena', 'Omar', 'Sofia', 'Lukas', 'Yuki', 'Priya', 'Mateo', 'Emma', 'Jonas', 'Aisha', 'Leo',
  'Hannah', 'Ravi', 'Chloe', 'Ivan', 'Nora', 'Felix', 'Amara', 'Ben', 'Elif', 'Kenji', 'Zoe', 'Diego', 'Freya', 'Samir', 'Ines',
  'Oskar', 'Mei', 'Tariq', 'Lucia', 'Erik', 'Ada', 'Hugo', 'Nia', 'Paul', 'Sara', 'Tom', 'Julia', 'Kai', 'Maya', 'Finn', 'Lina'];
const LAST = ['Novak', 'Schmidt', 'Okafor', 'Tanaka', 'Silva', 'Haddad', 'Larsen', 'Kowalski', 'Moreau', 'Rossi', 'Patel', 'Kim',
  'Jensen', 'Weber', 'Costa', 'Nguyen', 'Brennan', 'Fischer', 'Ortega', 'Ivanova', 'Sato', 'Becker', 'Dubois', 'Akhtar', 'Lindqvist',
  'Mendes', 'Varga', 'Yilmaz', 'Hughes', 'Keller', 'Romano', 'Baker', 'Petrov', 'Laurent', 'Wagner', 'Hoffmann', 'Clarke'];

/** Deterministic person name from an id (clients can derive it too). */
export function personName(id) {
  const h = hash32(id * 7919 + 13);
  return FIRST[h % FIRST.length] + ' ' + LAST[(h >>> 8) % LAST.length];
}

export const SHIRTS = ['#c94f4f', '#3f6fb5', '#4f9a5a', '#d9a23a', '#7a5ab0', '#2f8f9a', '#e07a3a', '#8a8f96', '#e8e4dc',
  '#2c3440', '#b0456e', '#6b8f3a', '#5a6fd0', '#a0522d', '#d6c25a', '#3a3a3a'];
export const shirtOf = (id) => SHIRTS[hash32(id * 31 + 5) % SHIRTS.length];
export const variantOf = (id) => hash32(id * 17 + 3) % 3;
