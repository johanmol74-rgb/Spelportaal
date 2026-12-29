'use strict';
// Speelwerelden, botsingen, zichtlijnen en padzoeken.
const MAPS = (function () {
  const HALF = 88, CELL = 4, N = HALF * 2 / CELL;
  const INFO = {
    woestijn: { name: 'Woestijndorp', icon: '🏜️', sky: 0xf2c98a, fog: [90, 330] },
    stad: { name: 'Verlaten stad', icon: '🏙️', sky: 0x9fb4b8, fog: [60, 280] }
  };
  const add = MODELS.add, mat = MODELS.mat;

  function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    return t;
  }
  function speckle(g, w, h, rnd, colors, count, size) {
    for (let i = 0; i < count; i++) { g.fillStyle = colors[Math.floor(rnd() * colors.length)]; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * size, 1 + rnd() * size); }
  }
  function lambertTex(t, extra) { return new THREE.MeshLambertMaterial(Object.assign({ map: t }, extra)); }

  function world(id) {
    const group = new THREE.Group(), obstacles = [], rnd = seeded(id === 'stad' ? 4711 : 1234);
    const solid = (x, z, hw, hd, h, pyr) => obstacles.push({ x, z, hw, hd, h, pyr: !!pyr });
    const box = (x, y, z, w, h, d, material) => add(group, new THREE.BoxGeometry(w, h, d), material, x, y + h / 2, z);
    const block = (x, z, w, h, d, material) => { solid(x, z, w / 2, d / 2, h); return box(x, 0, z, w, h, d, material); };
    if (id === 'stad') city(group, rnd, solid, box, block); else desert(group, rnd, solid, box, block);
    return finish(id, group, obstacles);
  }

  function ground(group, texture) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), SFEER.noisy(lambertTex(texture)));
    m.rotation.x = -Math.PI / 2; m.receiveShadow = true; group.add(m);
  }
  function farGround(group, color) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), SFEER.noisy(new THREE.MeshLambertMaterial({ color })));
    m.rotation.x = -Math.PI / 2; m.position.y = -0.05; group.add(m);
  }

  // ---- woestijndorp met piramides ----
  function desert(group, rnd, solid, box, block) {
    ground(group, canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#d9b877'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, rnd, ['#cfae6c', '#e3c588', '#c5a262', '#e9ce96'], 26000, 2);
      g.fillStyle = 'rgba(150,112,62,.28)';
      g.fillRect(w / 2 - 190, 0, 80, h); g.fillRect(w / 2 + 110, 0, 80, h); g.fillRect(0, h / 2 - 190, w, 70); g.fillRect(0, h / 2 + 120, w, 70);
    }));
    farGround(group, 0xd4b272);

    const stone = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#c9a15f'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) for (let x = -(y % 32); x < w; x += 32) {
        g.fillStyle = ['#c29a58', '#d2ab69', '#bb9352'][Math.floor(rnd() * 3)]; g.fillRect(x + 1, y + 1, 30, 14);
      }
    }, 3);
    const pyramidMat = lambertTex(stone);
    const pyramid = (x, z, half, height, collide) => {
      const geo = new THREE.ConeGeometry(half * Math.SQRT2, height, 4, 1); geo.rotateY(Math.PI / 4);
      add(group, geo, pyramidMat, x, height / 2, z);
      if (collide) solid(x, z, half, half, height, true);
    };
    pyramid(0, 0, 15, 19, true);
    pyramid(-58, -34, 13, 16, true);
    pyramid(58, 34, 13, 16, true);
    pyramid(-170, -120, 55, 70); pyramid(-60, -230, 45, 55); pyramid(150, -170, 65, 82); pyramid(210, 110, 40, 48);

    const walls = ['#d8b480', '#c99b6a', '#e2c9a0'].map(c => lambertTex(canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = c; g.fillRect(0, 0, w, h);
      speckle(g, w, h, rnd, ['rgba(90,60,30,.18)', 'rgba(255,240,210,.2)'], 700, 4);
    })));
    const wood = mat(0x5f3f22), dark = mat(0x2a1c10), cloth = [mat(0xb5432f), mat(0x2f6f8f), mat(0x7a8a3a)];
    const house = (x, z, w, d, h) => {
      const m = walls[Math.floor(rnd() * walls.length)];
      block(x, z, w, h, d, m);
      for (const s of [-1, 1]) {
        box(x, h, z + s * (d / 2 - 0.2), w, 0.6, 0.4, m); box(x + s * (w / 2 - 0.2), h, z, 0.4, 0.6, d, m);
        box(x - w * 0.2, 0, z + s * (d / 2 + 0.03), 1.3, 2.3, 0.1, wood);
        box(x + w * 0.22, h * 0.52, z + s * (d / 2 + 0.03), 1, 0.9, 0.1, dark);
        box(x + s * (w / 2 + 0.03), h * 0.52, z, 0.1, 0.9, 1, dark);
        for (let i = -w / 2 + 1; i < w / 2; i += 1.6) box(x + i, h - 0.7, z + s * (d / 2 + 0.25), 0.22, 0.22, 0.6, wood);
      }
      if (rnd() < 0.5) box(x - w * 0.2, 2.55, z + d / 2 + 0.7, 2.4, 0.12, 1.4, cloth[Math.floor(rnd() * 3)]);
      if (rnd() < 0.45) add(group, new THREE.SphereGeometry(Math.min(w, d) * 0.28, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), walls[2], x, h, z);
    };
    // dorp: huizen rond het plein, ten oosten en westen van de grote piramide
    for (const s of [-1, 1]) {
      house(s * 33, -14, 10, 9, 5); house(s * 34, 8, 9, 11, 4.2); house(s * 52, -8, 8, 8, 6);
      house(s * 16, 37, 11, 8, 4.5); house(s * 36, 50, 9, 9, 5.5); house(s * 16, -37, 11, 8, 4.5);
      house(s * 36, -52, 9, 9, 5.5); house(s * 68, -s * 58, 10, 10, 5); house(s * 70, s * 2, 8, 12, 4);
    }
    // waterput
    add(group, new THREE.CylinderGeometry(2, 2.2, 1.1, 18), walls[1], 0, 0.55, 28);
    add(group, new THREE.CylinderGeometry(1.5, 1.5, 0.1, 18), mat(0x1d5a70), 0, 1.11, 28);
    for (const s of [-1, 1]) box(s * 1.8, 0, 28, 0.25, 3.4, 0.25, wood);
    box(0, 3.3, 28, 4.4, 0.3, 1.6, cloth[0]);
    solid(0, 28, 2.1, 2.1, 1.2);
    // lage muurtjes om achter te schuilen
    for (const [x, z, w, d] of [[-12, 58, 12, 1.4], [14, -58, 12, 1.4], [-48, 26, 1.4, 12], [48, -28, 1.4, 12], [0, -24, 9, 1.4], [-70, 30, 10, 1.4], [70, -30, 10, 1.4]]) block(x, z, w, 2.4, d, walls[1]);

    const trunk = mat(0x8a6238), leaf = mat(0x3f8a3a, { side: THREE.DoubleSide });
    const leafGeo = new THREE.ConeGeometry(0.75, 4.2, 4); leafGeo.translate(0, 2.1, 0); leafGeo.scale(1, 1, 0.15);
    for (const [x, z] of [[5, 33], [-6, 24], [23, 22], [-24, -22], [-43, 41], [44, -44], [60, 12], [-62, -8], [8, -70], [-32, 70], [74, 72], [-74, -74], [30, 72], [-30, -72], [78, -18], [-78, 16]]) {
      const h = 5.5 + rnd() * 2.5;
      add(group, new THREE.CylinderGeometry(0.28, 0.45, h, 7), trunk, x, h / 2, z);
      for (let i = 0; i < 7; i++) {
        const l = add(group, leafGeo, leaf, x, h, z);
        l.rotation.order = 'YXZ'; l.rotation.set(1.85, i * Math.PI * 2 / 7, 0);
      }
      solid(x, z, 0.5, 0.5, h);
    }
    // duinen rond de rand
    const dune = mat(0xcda968);
    for (let i = -HALF; i <= HALF; i += 14) for (const [x, z] of [[i, -HALF - 5], [i, HALF + 5], [-HALF - 5, i], [HALF + 5, i]]) {
      add(group, new THREE.SphereGeometry(1, 12, 6), dune, x, -0.3, z).scale.set(9, 2 + rnd() * 2.5, 9);
    }
  }

  // ---- verlaten stad vol klimop ----
  function city(group, rnd, solid, box, block) {
    const BLOCKS = [-64, -32, 0, 32, 64];
    ground(group, canvasTex(1024, 1024, (g, w, h) => {
      const px = w / (HALF * 2), at = v => (v + HALF) * px;
      g.fillStyle = '#4a4c4b'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, rnd, ['#424443', '#565856', '#383a39'], 12000, 3);
      g.fillStyle = '#c9b96a';
      for (const s of [-80, -48, -16, 16, 48, 80]) for (let v = -HALF; v < HALF; v += 7) {
        g.fillRect(at(s) - 1.5, at(v), 3, 3.5 * px); g.fillRect(at(v), at(s) - 1.5, 3.5 * px, 3);
      }
      for (const x of BLOCKS) for (const z of BLOCKS) { g.fillStyle = '#8b8d85'; g.fillRect(at(x - 11), at(z - 11), 22 * px, 22 * px); }
      speckle(g, w, h, rnd, ['#4f7a35', '#628c3f', '#3d6330'], 2600, 6);
      g.strokeStyle = '#2b2c2b'; g.lineWidth = 1.5;
      for (let i = 0; i < 90; i++) {
        let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += rnd() * 40 - 20; y += rnd() * 40 - 20; g.lineTo(x, y); }
        g.stroke();
      }
    }));
    farGround(group, 0x4f5a48);

    const facades = ['#8d9199', '#a69a8a', '#6f7f8a', '#9a7f72'].map(c => canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = c; g.fillRect(0, 0, w, h);
      speckle(g, w, h, rnd, ['rgba(0,0,0,.14)', 'rgba(255,255,255,.1)'], 900, 6);
      for (let y = 8; y < h; y += 32) for (let x = 8; x < w; x += 32) {
        const r = rnd();
        g.fillStyle = r < 0.2 ? '#15181b' : r < 0.6 ? '#33495a' : '#48657a'; g.fillRect(x, y, 18, 22);
        if (r < 0.2) { g.fillStyle = '#7d98a8'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8, y); g.lineTo(x, y + 9); g.fill(); }
      }
    }));
    const ivy = [0, 1, 2].map(() => canvasTex(256, 512, (g, w, h) => {
      for (let v = 0; v < 16; v++) {
        let x = rnd() * w, y = h;
        const top = h * (0.08 + rnd() * 0.75);
        while (y > top) {
          const nx = x + rnd() * 22 - 11, ny = y - 8 - rnd() * 8;
          g.strokeStyle = '#4b3b22'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
          const thick = 6 + 18 * (y - top) / h;
          for (let k = 0; k < thick; k++) {
            g.fillStyle = ['#2f6b2a', '#3f8433', '#57963a', '#245522'][Math.floor(rnd() * 4)];
            g.beginPath(); g.ellipse(nx + (rnd() - 0.5) * thick * 2.2, ny + (rnd() - 0.5) * 18, 3 + rnd() * 4, 2 + rnd() * 3, rnd() * 3, 0, 7); g.fill();
          }
          x = nx; y = ny;
        }
      }
    }));
    const ivyMats = ivy.map(t => lambertTex(t, { transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
    const facadeMats = facades.map(t => lambertTex(t));
    const roof = mat(0x4c4d49), concrete = mat(0x8c8c83), bush = mat(0x3c7a30);

    function building(x, z, w, d, h) {
      const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
      // 8 ramen per 18 m breed en per 24 m hoog, ongeacht het formaat
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (i < 8 ? d : w) / 18, uv.getY(i) * h / 24);
      for (const t of facades) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      const side = facadeMats[Math.floor(rnd() * facadeMats.length)];
      add(group, geo, [side, side, roof, roof, side, side], x, h / 2, z);
      solid(x, z, w / 2, d / 2, h);
      for (let f = 0; f < 4; f++) {
        if (rnd() < 0.25) continue;
        const wide = f < 2 ? w : d, tall = Math.min(h, 14 + rnd() * h * 0.8), a = f < 2 ? (f ? Math.PI : 0) : (f === 2 ? 1 : -1) * Math.PI / 2;
        const p = add(group, new THREE.PlaneGeometry(wide, tall), ivyMats[Math.floor(rnd() * 3)], x + Math.sin(a) * (w / 2 + 0.08), tall / 2, z + Math.cos(a) * (d / 2 + 0.08));
        p.rotation.y = a; p.castShadow = false;
      }
      if (h > 20) {
        box(x - w * 0.15, h, z + d * 0.1, w * 0.45, 3, d * 0.45, roof);
        add(group, new THREE.CylinderGeometry(0.12, 0.12, 9, 5), roof, x + w * 0.25, h + 4.5, z - d * 0.2);
      }
      for (let i = 0; i < 7; i++) {
        const along = rnd() - 0.5, s = rnd() < 0.5 ? -1 : 1, onX = rnd() < 0.5;
        add(group, new THREE.IcosahedronGeometry(0.5 + rnd() * 0.8, 0), bush, x + (onX ? along * w : s * (w / 2 + 0.2)), rnd() * 0.8, z + (onX ? s * (d / 2 + 0.2) : along * d));
      }
    }
    for (const x of BLOCKS) for (const z of BLOCKS) {
      if (x === 0 && z === 0) continue;
      const r = rnd();
      if (r < 0.14) {
        // ingestorte flat
        building(x - 4, z - 3, 10, 11, 7 + rnd() * 6);
        for (let i = 0; i < 16; i++) {
          const c = add(group, new THREE.BoxGeometry(1 + rnd() * 3, 0.4 + rnd() * 1.4, 1 + rnd() * 3), concrete, x + rnd() * 12 - 3, 0.5, z + rnd() * 12 - 3);
          c.rotation.set(rnd() * 0.5, rnd() * 3, rnd() * 0.5);
        }
        solid(x + 3, z + 4, 5, 4, 1.6);
      } else building(x, z, 16 + rnd() * 3, 16 + rnd() * 3, 28 + rnd() * 52);
    }
    // plein met een overwoekerde zuil
    add(group, new THREE.CylinderGeometry(7, 7.5, 1.2, 8), concrete, 0, 0.6, 0);
    add(group, new THREE.CylinderGeometry(2.2, 2.8, 14, 8), concrete, 0, 8, 0);
    for (let i = 0; i < 40; i++) add(group, new THREE.IcosahedronGeometry(0.6 + rnd(), 0), bush, Math.cos(i * 1.1) * 2.8, 1 + i * 0.3, Math.sin(i * 1.1) * 2.8);
    solid(0, 0, 6.5, 6.5, 14);

    const rust = [mat(0x8a4b2a), mat(0x4d6272), mat(0x6e6a58)], glass = mat(0x1f2a30), tyre = mat(0x151515);
    for (const [x, z, turned] of [[-19, 22, 0], [13, -40, 0], [51, 12, 0], [-45, -55, 0], [22, 45, 1], [-52, 13, 1], [38, -19, 1], [-8, -77, 1], [77, 46, 0], [-77, -20, 0], [45, 78, 1], [-30, 51, 1]]) {
      const m = rust[Math.floor(rnd() * 3)], w = turned ? 4.6 : 2.2, d = turned ? 2.2 : 4.6;
      box(x, 0.45, z, w, 0.9, d, m); box(x, 1.35, z, turned ? 2.4 : 2, 0.7, turned ? 2 : 2.4, glass); box(x, 2.05, z, turned ? 2.5 : 2.1, 0.14, turned ? 2.1 : 2.5, m);
      for (const a of [-1, 1]) for (const b of [-1, 1]) box(x + a * (w / 2 - (turned ? 0.8 : 0.1)), 0, z + b * (d / 2 - (turned ? 0.1 : 0.8)), turned ? 0.9 : 0.3, 0.8, turned ? 0.3 : 0.9, tyre);
      solid(x, z, w / 2, d / 2, 2);
    }
    // puinwal rond de rand
    for (let i = -HALF; i <= HALF; i += 5) for (const [x, z] of [[i, -HALF - 2], [i, HALF + 2], [-HALF - 2, i], [HALF + 2, i]]) {
      box(x, 0, z, 4 + rnd() * 2, 1 + rnd() * 3, 4 + rnd() * 2, concrete).rotation.y = rnd() - 0.5;
    }
    // verre skyline
    for (let i = 0; i < 44; i++) {
      const a = i / 44 * Math.PI * 2, r = 140 + rnd() * 90, h = 30 + rnd() * 90, m = add(group, new THREE.BoxGeometry(14 + rnd() * 10, h, 14 + rnd() * 10), mat(rnd() < 0.3 ? 0x56705a : 0x78868a), Math.cos(a) * r, h / 2, Math.sin(a) * r);
      m.castShadow = false;
    }
  }

  function finish(id, group, obstacles) {
    const inside = (x, y, z) => {
      if (y < 0) return true;
      if (Math.abs(x) > HALF + 1 || Math.abs(z) > HALF + 1) return y < 2;
      for (const o of obstacles) {
        if (y > o.h) continue;
        const k = o.pyr ? 1 - y / o.h : 1;
        if (Math.abs(x - o.x) < o.hw * k && Math.abs(z - o.z) < o.hd * k) return true;
      }
      return false;
    };
    // afstand tot de eerste vaste plek langs een straal (dir is genormaliseerd)
    function ray(from, dir, max, step = 0.8) {
      for (let d = step; d < max; d += step) if (inside(from.x + dir.x * d, from.y + dir.y * d, from.z + dir.z * d)) return d;
      return max;
    }
    const clear = (a, b) => {
      const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
      return ray(a, dir.divideScalar(len || 1), len, 1) >= len;
    };
    // duwt een cirkel uit obstakels en houdt hem binnen de kaart
    function pushOut(p, r) {
      let hit = false;
      for (const o of obstacles) {
        const cx = Math.max(o.x - o.hw, Math.min(o.x + o.hw, p.x)), cz = Math.max(o.z - o.hd, Math.min(o.z + o.hd, p.z));
        const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        hit = true;
        if (d > 0.001) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
        else {
          const ex = o.hw - Math.abs(p.x - o.x), ez = o.hd - Math.abs(p.z - o.z);
          if (ex < ez) p.x = o.x + Math.sign(p.x - o.x || 1) * (o.hw + r); else p.z = o.z + Math.sign(p.z - o.z || 1) * (o.hd + r);
        }
      }
      const lim = HALF - r;
      if (Math.abs(p.x) > lim) { p.x = Math.sign(p.x) * lim; hit = true; }
      if (Math.abs(p.z) > lim) { p.z = Math.sign(p.z) * lim; hit = true; }
      return hit;
    }

    const R = 2.7, grid = new Uint8Array(N * N);
    const center = i => -HALF + (i + 0.5) * CELL;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = center(i), z = center(j);
      if (Math.abs(x) > HALF - R || Math.abs(z) > HALF - R || obstacles.some(o => Math.abs(x - o.x) < o.hw + R && Math.abs(z - o.z) < o.hd + R)) grid[j * N + i] = 1;
    }
    const cellOf = v => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL)));
    function nearestFree(i, j) {
      for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        const a = i + di, b = j + dj;
        if (a >= 0 && b >= 0 && a < N && b < N && !grid[b * N + a]) return b * N + a;
      }
      return j * N + i;
    }
    // A* over het rooster; geeft een lijst tussenpunten
    function path(from, to) {
      const start = nearestFree(cellOf(from.x), cellOf(from.z)), goal = nearestFree(cellOf(to.x), cellOf(to.z));
      const cost = new Float32Array(N * N).fill(Infinity), prev = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N);
      const open = [start]; cost[start] = 0;
      const h = c => Math.hypot(c % N - goal % N, Math.floor(c / N) - Math.floor(goal / N));
      while (open.length) {
        let best = 0;
        for (let k = 1; k < open.length; k++) if (cost[open[k]] + h(open[k]) < cost[open[best]] + h(open[best])) best = k;
        const c = open[best]; open[best] = open[open.length - 1]; open.pop();
        if (c === goal) break;
        if (done[c]) continue; done[c] = 1;
        const i = c % N, j = Math.floor(c / N);
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const a = i + di, b = j + dj;
          if ((!di && !dj) || a < 0 || b < 0 || a >= N || b >= N) continue;
          const n = b * N + a;
          if (grid[n] || done[n] || (di && dj && (grid[j * N + a] || grid[b * N + i]))) continue;
          const g = cost[c] + (di && dj ? 1.414 : 1);
          if (g < cost[n]) { cost[n] = g; prev[n] = c; open.push(n); }
        }
      }
      const out = [];
      for (let c = goal; c !== -1 && c !== start; c = prev[c]) out.push({ x: center(c % N), z: center(Math.floor(c / N)) });
      return out.reverse();
    }

    const spawns = id === 'stad'
      ? { player: { x: 16, z: 78, yaw: 0 }, enemy: { x: -16, z: -78, yaw: Math.PI } }
      : { player: { x: 0, z: 76, yaw: 0 }, enemy: { x: 0, z: -76, yaw: Math.PI } };
    return { id, group, obstacles, inside, ray, clear, pushOut, path, spawns, half: HALF, info: INFO[id] };
  }

  return { world, INFO };
})();
