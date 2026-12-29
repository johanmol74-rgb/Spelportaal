'use strict';
// Tanks (geïnspireerd op echte), kisten, geld en moeilijkheid.
const RARITY = {
  gewoon: { name: 'Gewoon', color: '#b8c2cc' },
  zeldzaam: { name: 'Zeldzaam', color: '#55a8ff' },
  episch: { name: 'Episch', color: '#c277ff' },
  legendarisch: { name: 'Legendarisch', color: '#ffbf3f' }
};

// romp: [hp, snelheid m/s, draaien rad/s, lengte, breedte, hoogte, wielen]
// toren: [hp, draaien rad/s, vorm, breedte, lengte, hoogte]
// loop: [schade, herladen s, granaatsnelheid, lengte, dikte, mondingsrem]
const TANK_ROWS = [
  ['ft17', 'Renault FT', 'gewoon', 0x7d7a4f, [170, 9, 1.3, 4.6, 2.6, 0.9, 6], [70, 1.5, 'rond', 1.8, 1.9, 1.0], [38, 2.0, 90, 2.0, 0.11, 0]],
  ['sherman', 'M4 Sherman', 'gewoon', 0x5c6b3a, [220, 11, 1.2, 5.6, 3.0, 1.3, 6], [90, 1.4, 'rond', 2.3, 2.6, 1.0], [55, 2.6, 100, 2.6, 0.14, 0]],
  ['t34', 'T-34', 'gewoon', 0x47603c, [210, 13, 1.35, 6.0, 3.0, 1.0, 5], [80, 1.3, 'wig', 2.2, 2.5, 0.9], [55, 2.5, 105, 2.9, 0.14, 0]],
  ['amx13', 'AMX-13', 'gewoon', 0x6d7350, [180, 14, 1.5, 5.0, 2.6, 0.9, 5], [70, 1.6, 'wig', 1.9, 3.0, 0.8], [50, 2.1, 115, 3.4, 0.12, 1]],
  ['panther', 'Panther', 'zeldzaam', 0xb09a5a, [290, 12, 1.15, 6.8, 3.3, 1.2, 8], [120, 1.2, 'wig', 2.4, 2.8, 1.0], [75, 2.8, 130, 4.2, 0.15, 1]],
  ['tiger', 'Tiger I', 'zeldzaam', 0x8c8b66, [340, 9.5, 1.0, 6.4, 3.6, 1.4, 8], [150, 1.0, 'rond', 2.9, 2.9, 1.1], [90, 3.4, 120, 4.0, 0.18, 1]],
  ['is2', 'IS-2', 'zeldzaam', 0x3f5236, [320, 10, 1.05, 6.6, 3.2, 1.2, 6], [140, 1.0, 'rond', 2.6, 3.0, 1.1], [110, 4.2, 115, 4.1, 0.22, 1]],
  ['leo2', 'Leopard 2', 'episch', 0x4f5d3f, [360, 15, 1.4, 7.4, 3.6, 1.2, 7], [160, 1.8, 'wig', 3.0, 3.8, 1.0], [100, 2.8, 170, 5.0, 0.17, 0]],
  ['abrams', 'M1 Abrams', 'episch', 0xc2a878, [390, 14, 1.3, 7.6, 3.7, 1.2, 7], [180, 1.7, 'vlak', 3.2, 3.9, 0.95], [105, 3.0, 165, 4.8, 0.17, 0]],
  ['t90', 'T-90', 'episch', 0x41523a, [330, 14, 1.4, 6.8, 3.4, 1.0, 6], [160, 1.6, 'rond', 2.8, 3.0, 0.85], [115, 3.2, 160, 5.2, 0.18, 0]],
  ['maus', 'Maus', 'legendarisch', 0x77705c, [620, 7, 0.75, 9.0, 4.4, 1.8, 10], [280, 0.8, 'vlak', 3.4, 4.2, 1.6], [170, 4.6, 130, 4.8, 0.3, 0]],
  ['k2', 'K2 Black Panther', 'legendarisch', 0x3d4a45, [430, 17, 1.6, 7.4, 3.6, 1.1, 6], [190, 2.2, 'vlak', 3.0, 4.0, 0.9], [130, 2.6, 190, 5.6, 0.18, 1]]
];

const TANKS = {};
for (const [id, name, rarity, color, h, t, b] of TANK_ROWS) {
  TANKS[id] = {
    id, name, rarity, color,
    hull: { hp: h[0], speed: h[1], turn: h[2], len: h[3], wid: h[4], hei: h[5], wheels: h[6] },
    turret: { hp: t[0], rot: t[1], shape: t[2], wid: t[3], len: t[4], hei: t[5] },
    barrel: { dmg: b[0], reload: b[1], vel: b[2], len: b[3], cal: b[4], brake: b[5] }
  };
}

const PARTS = { hull: 'Romp', turret: 'Toren', barrel: 'Loop' };
const CRATES = {
  normaal: { name: 'Normale kist', price: 500, icon: '📦', odds: { gewoon: 60, zeldzaam: 28, episch: 9, legendarisch: 3 } },
  // twee keer zoveel kans op alles wat beter is dan gewoon
  zeldzaam: { name: 'Zeldzame kist', price: 1000, icon: '🎁', odds: { gewoon: 20, zeldzaam: 56, episch: 18, legendarisch: 6 } }
};
const REWARD = { win: 500, winPerLevel: 40, lose: 200 };
const MAX_LEVEL = 10;

function rollCrate(kind, rnd = Math.random) {
  const odds = CRATES[kind].odds;
  let r = rnd() * 100, rarity = 'gewoon';
  for (const key in odds) { r -= odds[key]; if (r < 0) { rarity = key; break; } }
  const pool = Object.values(TANKS).filter(t => t.rarity === rarity);
  return pool[Math.floor(rnd() * pool.length)].id;
}

function tankStats(build) {
  const h = TANKS[build.hull].hull, t = TANKS[build.turret].turret, b = TANKS[build.barrel].barrel;
  return { hp: h.hp + t.hp, speed: h.speed, turn: h.turn, rot: t.rot, dmg: b.dmg, reload: b.reload, vel: b.vel };
}

// Winnen maakt de vijand slimmer (een reeks telt extra), verliezen maakt hem makkelijker.
function nextDifficulty(level, streak, won) {
  const s = won ? Math.max(0, streak) + 1 : Math.min(0, streak) - 1;
  const step = Math.abs(s) >= 3 ? 2 : 1;
  return { level: Math.max(1, Math.min(MAX_LEVEL, level + (won ? step : -step))), streak: s };
}

function aiSkill(level) {
  const k = (level - 1) / (MAX_LEVEL - 1), mix = (a, b) => a + (b - a) * k;
  return {
    aimError: mix(0.11, 0.008), reaction: mix(1.8, 0.25), lead: mix(0, 1), rot: mix(0.55, 1.15),
    speed: mix(0.55, 1), reload: mix(1.6, 0.95), dmg: mix(0.6, 1.15), dodge: mix(0.1, 1)
  };
}

// De vijand krijgt op hogere niveaus betere onderdelen.
function enemyBuild(level, rnd = Math.random) {
  const allowed = level >= 8 ? ['zeldzaam', 'episch', 'legendarisch'] : level >= 6 ? ['gewoon', 'zeldzaam', 'episch'] : level >= 3 ? ['gewoon', 'zeldzaam'] : ['gewoon'];
  const pool = Object.values(TANKS).filter(t => allowed.includes(t.rarity));
  const pick = () => pool[Math.floor(rnd() * pool.length)].id;
  return { hull: pick(), turret: pick(), barrel: pick() };
}
