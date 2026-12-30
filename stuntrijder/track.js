'use strict';
// Baanlogica zonder 3D-bibliotheek: plaatsen, verbinden en bemonsteren.
const TRACK = (function () {
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => mul(a, 1 / (len(a) || 1));

  function frame(p) {
    const f = DIRS[p.r], r = DIRS[(p.r + 1) % 4];
    const origin = [(p.x + 0.5 - f[0] * 0.5) * CELL, 0, (p.y + 0.5 - f[1] * 0.5) * CELL];
    const vec = (x, y, z) => [r[0] * x + f[0] * z, y, r[1] * x + f[1] * z];
    return { vec, point: q => add(origin, vec(q.x, q.y, q.z)) };
  }

  const cellOf = q => [Math.floor(q[0] / CELL), Math.floor(q[2] / CELL)];
  function port(fr, path, t) {
    const inside = fr.point(path(t ? 1 - 1e-3 : 1e-3)), edge = fr.point(path(t));
    const out = sub(edge, inside);
    const side = Math.abs(out[0]) > Math.abs(out[2]) ? (out[0] > 0 ? 1 : 3) : (out[2] > 0 ? 2 : 0);
    const [x, y] = cellOf(inside);
    return { x, y, side };
  }

  const cache = {};
  function info(p) {
    const key = p.t + ',' + p.x + ',' + p.y + ',' + p.r;
    if (cache[key]) return cache[key];
    const def = PIECES[p.t], fr = frame(p), cells = new Map(), ports = [];
    for (const path of def.paths) {
      for (let i = 1; i < 100; i++) {
        const c = cellOf(fr.point(path(i / 100)));
        cells.set(c.join(), c);
      }
      ports.push({ a: port(fr, path, 0), b: port(fr, path, 1), dh: Math.round((path(1).y - path(0).y) / LEVEL) });
    }
    return cache[key] = { cells: [...cells.values()], ports };
  }

  function occupancy(pieces) {
    const map = new Map();
    pieces.forEach((p, i) => { for (const c of info(p).cells) map.set(c.join(), i); });
    return map;
  }

  function fits(data, p) {
    const map = occupancy(data.pieces);
    for (const [x, y] of info(p).cells) {
      if (x < 0 || y < 0 || x >= GRID || y >= GRID) return 'Buiten het raster';
      if (map.has(x + ',' + y) || data.deco.some(d => d.x === x && d.y === y)) return 'Hier staat al iets';
    }
    if (p.t === 'start' && data.pieces.some(q => q.t === 'start')) return 'Er is al een start';
    if (p.t === 'finish' && data.pieces.some(q => q.t === 'finish')) return 'Er is al een finish';
    return '';
  }

  function follow(data) {
    const pieces = data.pieces, start = pieces.findIndex(p => p.t === 'start');
    const route = [];
    const fail = (error, x, y, side) => ({ ok: false, error, at: x === undefined ? null : [x, y], side, route });
    if (start < 0) return fail('Plaats eerst een start 🚦');
    const map = occupancy(pieces), used = new Set([start + ':0']);
    route.push({ i: start, path: 0, rev: false, level: 0 });
    let exit = info(pieces[start]).ports[0].b, level = 0;
    for (let guard = 0; guard < 1000; guard++) {
      const nx = exit.x + DIRS[exit.side][0], ny = exit.y + DIRS[exit.side][1], want = (exit.side + 2) % 4;
      const i = map.get(nx + ',' + ny);
      if (i === undefined) return fail(pieces.some(p => p.t === 'finish') ? 'De baan houdt hier op' : 'Bouw verder en sluit af met een finish 🏁', nx, ny, want);
      let found = null;
      info(pieces[i]).ports.forEach((q, path) => {
        for (const rev of [false, true]) {
          const e = rev ? q.b : q.a;
          if (!found && e.x === nx && e.y === ny && e.side === want) found = { path, rev, out: rev ? q.a : q.b, dh: rev ? -q.dh : q.dh };
        }
      });
      if (!found) return fail('Dit onderdeel sluit niet aan (draai het)', nx, ny);
      if (used.has(i + ':' + found.path)) return fail('De baan loopt in een rondje zonder finish', nx, ny);
      used.add(i + ':' + found.path);
      if (level + found.dh < 0) return fail('De baan zou hier onder de grond gaan', nx, ny);
      route.push({ i, path: found.path, rev: found.rev, level });
      level += found.dh;
      if (pieces[i].t === 'finish') return { ok: true, error: '', at: null, route };
      exit = found.out;
    }
    return fail('De baan is te lang');
  }

  // alle manieren om een onderdeel op het open uiteinde van de baan aan te sluiten
  function joins(data, t, cell, side) {
    const out = [], seen = new Set();
    for (let r = 0; r < 4; r++) {
      for (const port of info({ t, x: 0, y: 0, r }).ports) for (const e of [port.a, port.b]) {
        if (e.side !== side) continue;
        const piece = { t, x: cell[0] - e.x, y: cell[1] - e.y, r }, key = piece.x + ',' + piece.y + ',' + r;
        if (!seen.has(key) && !fits(data, piece)) out.push(piece);
        seen.add(key);
      }
    }
    return out;
  }

  function build(data) {
    const result = follow(data);
    if (!result.ok) return null;
    const samples = [], blocks = [];
    let finishS = 0, s = 0;
    for (const step of result.route) {
      const p = data.pieces[step.i], def = PIECES[p.t], fr = frame(p), path = def.paths[step.path];
      // bij omgekeerd rijden ligt het beginpunt van het pad op de hoogte van het einde
      const base = step.level * LEVEL - (step.rev ? path(1).y : 0);
      let length = 0, prev = path(0);
      for (let i = 1; i <= 200; i++) { const q = path(i / 200); length += Math.hypot(q.x - prev.x, q.y - prev.y, q.z - prev.z); prev = q; }
      const n = Math.ceil(length), from = s;
      for (let i = samples.length ? 1 : 0; i <= n; i++) {
        const q = path(step.rev ? 1 - i / n : i / n), pos = fr.point(q);
        pos[1] += base + 0.05;
        if (samples.length) s += len(sub(pos, samples[samples.length - 1].p));
        const u = q.u ? norm(fr.vec(q.u[0], q.u[1], q.u[2])) : [0, 1, 0];
        const kind = q.gap ? 'gap' : q.special || def.kind || 'road';
        const w = kind === 'cork' || kind === 'loop' ? 4.5 : 5.5;
        samples.push({ p: pos, u, s, w, kind, surf: def.surface && p.surf || 'asfalt', piece: step.i });
      }
      for (const [along, d] of def.blocks || []) blocks.push({ s: from + (step.rev ? n - along : along), d: step.rev ? -d : d });
      if (p.t === 'finish') finishS = from + 10;
    }
    const count = samples.length;
    for (let i = 0; i < count; i++) {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(count - 1, i + 1)], m = samples[i];
      m.t = norm(sub(b.p, a.p));
      m.u = norm(sub(m.u, mul(m.t, dot(m.u, m.t))));
      m.r = cross(m.t, m.u);
    }
    for (let i = 0; i < count; i++) {
      const a = samples[Math.max(0, i - 2)], b = samples[Math.min(count - 1, i + 2)], m = samples[i];
      const curve = mul(sub(b.t, a.t), 1 / ((b.s - a.s) || 1));
      m.k = dot(curve, m.r);
      m.kn = dot(curve, m.u);
    }
    const hash = new Map();
    samples.forEach((m, i) => {
      const key = Math.floor(m.p[0] / 10) + ',' + Math.floor(m.p[2] / 10);
      if (!hash.has(key)) hash.set(key, []);
      hash.get(key).push(i);
    });
    function near(x, z) {
      const out = [], cx = Math.floor(x / 10), cz = Math.floor(z / 10);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(hash.get((cx + i) + ',' + (cz + j)) || []));
      return out;
    }
    function at(dist) {
      let lo = 0, hi = count - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid].s <= dist) lo = mid; else hi = mid; }
      const a = samples[lo], b = samples[hi], k = Math.max(0, Math.min(1, (dist - a.s) / ((b.s - a.s) || 1)));
      const mix = (v, w) => [v[0] + (w[0] - v[0]) * k, v[1] + (w[1] - v[1]) * k, v[2] + (w[2] - v[2]) * k];
      const m = k < 0.5 ? a : b;
      return { p: mix(a.p, b.p), t: norm(mix(a.t, b.t)), u: norm(mix(a.u, b.u)), r: norm(mix(a.r, b.r)), k: a.k + (b.k - a.k) * k, kn: a.kn + (b.kn - a.kn) * k, w: m.w, kind: m.kind, surf: m.surf };
    }
    const colliders = data.deco.filter(d => DECOR[d.t].radius).map(d => ({ x: (d.x + 0.5) * CELL, z: (d.y + 0.5) * CELL, r: DECOR[d.t].radius }));
    return { samples, at, near, blocks, colliders, finishS, startS: 6, length: finishS, route: result.route };
  }

  // zet een beschreven route om in geplaatste onderdelen (voor de ingebouwde banen)
  function turtle(spec) {
    const pieces = [], codes = { S: 'recht', G: 'recht', I: 'recht', K: 'kom', H: 'helling', D: 'helling' };
    let x = spec.x, y = spec.y, dir = spec.dir;
    for (const code of spec.route.split(' ')) {
      const bent = /^[RL][123]$/.test(code);
      const turn = bent ? (code[0] === 'R' ? 1 : 3) : code === 'K' ? 1 : 0;
      const t = bent ? 'bocht' + code[1] : codes[code] || code;
      const rev = code === 'D' || (bent && code[0] === 'L');
      let done = null;
      for (let r = 0; r < 4 && !done; r++) {
        const base = info({ t, x: 0, y: 0, r }).ports[0], inp = rev ? base.b : base.a, out = rev ? base.a : base.b;
        if (inp.side === (dir + 2) % 4 && out.side === (dir + turn) % 4) done = { piece: { t, x: x - inp.x, y: y - inp.y, r }, out };
      }
      const piece = done.piece;
      if (code === 'G') piece.surf = 'gravel';
      if (code === 'I') piece.surf = 'ijs';
      pieces.push(piece);
      const side = done.out.side;
      x = piece.x + done.out.x + DIRS[side][0];
      y = piece.y + done.out.y + DIRS[side][1];
      dir = side;
    }
    return { name: spec.name, land: spec.land, pieces, deco: [] };
  }

  function sanitize(raw) {
    if (!raw || !Array.isArray(raw.pieces) || raw.pieces.length > GRID * GRID) return null;
    const whole = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
    const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    const data = { name: String(raw.name || 'Naamloze baan').slice(0, 40), land: has(LANDS, raw.land) ? raw.land : 'polder', pieces: [], deco: [] };
    for (const p of raw.pieces) {
      if (!p || !has(PIECES, p.t) || !whole(p.x, GRID) || !whole(p.y, GRID) || !whole(p.r, 4)) return null;
      const piece = { t: p.t, x: p.x, y: p.y, r: p.r };
      if (PIECES[p.t].surface && has(SURFACES, p.surf) && p.surf !== 'asfalt') piece.surf = p.surf;
      if (fits(data, piece)) return null;
      data.pieces.push(piece);
    }
    const taken = occupancy(data.pieces);
    for (const d of Array.isArray(raw.deco) ? raw.deco.slice(0, GRID * GRID) : []) {
      if (!d || !has(DECOR, d.t) || !whole(d.x, GRID) || !whole(d.y, GRID)) return null;
      if (taken.has(d.x + ',' + d.y) || data.deco.some(o => o.x === d.x && o.y === d.y)) return null;
      data.deco.push({ t: d.t, x: d.x, y: d.y });
    }
    return data;
  }

  return { DIRS, info, frame, occupancy, fits, follow, joins, build, turtle, sanitize, add, sub, mul, dot, cross, norm, len };
})();
