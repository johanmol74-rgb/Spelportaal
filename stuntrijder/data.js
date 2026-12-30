'use strict';
const CELL = 20, GRID = 30, LEVEL = 5, G = 20;
const START_MONEY = 300;

const SURFACES = {
  asfalt: { name: 'Asfalt', mu: 1, color: '#55585e' },
  gravel: { name: 'Gravel', mu: 0.68, color: '#a98a62' },
  ijs: { name: 'IJs', mu: 0.3, color: '#bfe3f2' }
};

const CARS = {
  mees: { name: 'Mees 1.2', type: 'Lichte hatchback', price: 0, color: '#e8b21e', top: 46, acc: 13, grip: 1.08, turn: 2.2, strength: 21, gravel: 1 },
  valk: { name: 'Valk GT', type: 'Sportcoupé', price: 0, color: '#c8332b', top: 57, acc: 16, grip: 1.1, turn: 2, strength: 20, gravel: 0.95 },
  das: { name: 'Das RX', type: 'Rallyauto', price: 0, color: '#2a67c4', top: 52, acc: 17, grip: 1.14, turn: 2.3, strength: 27, gravel: 1.35 },
  sperwer: { name: 'Sperwer V12', type: 'Supercar (exoot)', price: 1500, color: '#19a974', top: 70, acc: 20, grip: 1.26, turn: 2.1, strength: 20, gravel: 0.85 },
  komeet: { name: 'Komeet X', type: 'Hypercar (exoot)', price: 3500, color: '#8b3fd1', top: 82, acc: 25, grip: 1.36, turn: 2.2, strength: 20, gravel: 0.85 }
};

const DRIVERS = {
  voorzichtig: { name: 'Voorzichtige Fien', skill: 0.7, risk: 0, color: '#7fc8f8', bonus: 80 },
  gemiddeld: { name: 'Gemiddelde Daan', skill: 0.84, risk: 0.08, color: '#ffd166', bonus: 150 },
  roekeloos: { name: 'Roekeloze Rik', skill: 0.98, risk: 0.3, color: '#ff6b6b', bonus: 260 }
};

const LANDS = {
  polder: { name: 'Polder', ground: '#5f9b45', ground2: '#6cab4c', top: '#4d8fd6', mid: '#b9d9ef', fog: '#c3dbea', clouds: 34, dust: [0xf2f7d0, 0x9fbf55] },
  duinen: { name: 'Duinen', ground: '#cdb477', ground2: '#d9c38a', top: '#3f86cf', mid: '#c5dcea', fog: '#d9d9cc', clouds: 18, dust: [0xfff0c8, 0xd9b878] },
  haven: { name: 'Haven', ground: '#7b8087', ground2: '#888e94', top: '#5b7186', mid: '#a9bac3', fog: '#adbac1', clouds: 52, dust: [0xe8eef2, 0xc4ced4] }
};

const DECOR = {
  boom: { name: 'Boom', icon: '🌳', price: 40, radius: 1.2 },
  den: { name: 'Dennenboom', icon: '🌲', price: 40, radius: 1.2 },
  tulpen: { name: 'Tulpenveld', icon: '🌷', price: 60, radius: 0 },
  vlag: { name: 'Vlaggen', icon: '🚩', price: 60, radius: 0.4 },
  molen: { name: 'Molen', icon: '🌬️', price: 180, radius: 5 },
  vuurtoren: { name: 'Vuurtoren', icon: '🗼', price: 180, radius: 4 },
  tribune: { name: 'Tribune', icon: '🏟️', price: 150, radius: 7 },
  container: { name: 'Containers', icon: '📦', price: 90, radius: 5 },
  kraan: { name: 'Havenkraan', icon: '🏗️', price: 200, radius: 4 }
};

// Paden zijn lokaal: x naar rechts, y omhoog, z vooruit vanaf het midden van de instaprand.
const straight = cells => t => ({ x: 0, y: 0, z: t * cells * CELL });
const smooth = t => t * t * (3 - 2 * t);
const bend = (radius, bank) => t => {
  const a = t * Math.PI / 2, roll = bank * smooth(Math.min(1, t * 3.5, (1 - t) * 3.5));
  return {
    x: radius - radius * Math.cos(a), y: Math.sin(roll) * 6, z: radius * Math.sin(a),
    u: [Math.cos(a) * Math.sin(roll), Math.cos(roll), -Math.sin(a) * Math.sin(roll)]
  };
};
const jump = t => {
  const z = t * 60, H = 3.4;
  let y = 0, gap = false;
  if (z <= 20) y = H * (z / 20) ** 2;
  else if (z < 36) { gap = true; y = H + Math.sin((z - 20) / 16 * Math.PI) * 2; }
  else y = H * ((60 - z) / 24) ** 2;
  return { x: 0, y, z, gap };
};
const loop = t => {
  const R = 10, a = 30, c = 2 * Math.PI * R, l = t * (2 * a + c), shift = 7;
  if (l < a) return { x: -shift / 2 * smooth(l / a), y: 0, z: l, special: 'loop' };
  if (l > a + c) { const k = (l - a - c) / a; return { x: shift / 2 * (1 - smooth(k)), y: 0, z: 30 + k * a, special: 'loop' }; }
  const k = (l - a) / c, q = k * 2 * Math.PI;
  return { x: -shift / 2 + shift * k, y: R * (1 - Math.cos(q)), z: 30 + R * Math.sin(q), u: [0, Math.cos(q), -Math.sin(q)], special: 'loop' };
};
const cork = t => {
  const z = t * 80, R = 5;
  if (z < 10 || z > 70) return { x: 0, y: 0, z };
  const q = smooth((z - 10) / 60) * 2 * Math.PI;
  return { x: R * Math.sin(q), y: R * (1 - Math.cos(q)), z, u: [-Math.sin(q), Math.cos(q), 0], special: 'cork' };
};

const PIECES = {
  start: { name: 'Start', icon: '🚦', price: 0, paths: [straight(1)] },
  finish: { name: 'Finish', icon: '🏁', price: 0, paths: [straight(1)] },
  recht: { name: 'Recht stuk', icon: '⬆️', price: 0, paths: [straight(1)], surface: true },
  bocht1: { name: 'Korte bocht', icon: '↪️', price: 0, paths: [bend(10, 0)], surface: true },
  bocht2: { name: 'Ruime bocht', icon: '⤵️', price: 0, paths: [bend(30, 0)], surface: true },
  bocht3: { name: 'Lange bocht', icon: '🔄', price: 0, paths: [bend(50, 0)], surface: true },
  kom: { name: 'Kombocht', icon: '🥣', price: 0, paths: [bend(30, 0.55)], surface: true },
  kruising: { name: 'Kruising', icon: '➕', price: 0, paths: [straight(1), t => ({ x: -10 + t * 20, y: 0, z: 10 })] },
  helling: { name: 'Helling', icon: '⛰️', price: 0, paths: [t => ({ x: 0, y: LEVEL * smooth(t), z: t * 40 })], surface: true },
  brug: { name: 'Brug', icon: '🌉', price: 150, paths: [t => ({ x: 0, y: LEVEL * smooth(Math.min(1, t * 2.5, (1 - t) * 2.5)), z: t * 100 })] },
  tunnel: { name: 'Tunnel', icon: '🚇', price: 150, paths: [straight(2)], kind: 'tunnel' },
  slalom: { name: 'Slalomblokken', icon: '🚧', price: 200, paths: [straight(3)], blocks: [[14, -3], [30, 3], [46, -3]] },
  schans: { name: 'Schans met gat', icon: '🛫', price: 350, paths: [jump] },
  buis: { name: 'Buis', icon: '🕳️', price: 400, paths: [straight(3)], kind: 'tube' },
  looping: { name: 'Looping', icon: '➰', price: 500, paths: [loop] },
  kurk: { name: 'Kurkentrekker', icon: '🌀', price: 600, paths: [cork] }
};

// S recht, G gravel, I ijs, R/L bochten met maat 1-3, K kombocht, H omhoog, D omlaag
const BUILTIN = [
  { id: 'kennismaking', name: 'Kennismaking', land: 'polder', x: 6, y: 22, dir: 0, route: 'start S S S S R2 S S S R2 S S G G R2 S S S S R2 S finish' },
  { id: 'stuntfeest', name: 'Stuntfeest', land: 'duinen', x: 4, y: 27, dir: 0, route: 'start S S S looping S S S S R2 S S schans S S R2 S S kurk S S R2 S buis finish' },
  { id: 'havenrit', name: 'Havenrit', land: 'haven', x: 12, y: 19, dir: 0, route: 'start S H S D K S tunnel R2 I I L2 G G R2 brug R2 slalom S finish' }
];
