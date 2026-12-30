'use strict';
// Rijmodel: vast aan de baan (track), los op het gras (ground) of in de lucht (air).
const PHYS = (function () {
  const { add, sub, mul, dot, norm, len } = TRACK;
  const GEARS = [0.3, 0.47, 0.64, 0.82, 1.02], PULL = [1.3, 1.15, 1, 0.88, 0.76];
  const TUBE = 6, GRIP = 22;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  function create(track, carId, manual) {
    const st = {
      track, car: CARS[carId], carId, manual: !!manual, mode: 'track',
      s: track.startS, sMax: track.startS, d: 0, yaw: 0, vyaw: 0, v: 0, gear: 0, rpm: 0.15, steer: 0,
      pos: [0, 0, 0], fwd: [0, 0, -1], up: [0, 1, 0], vel: [0, 0, 0],
      time: 0, penalty: 0, slip: 0, surf: 'asfalt', crash: '', air: 0, event: ''
    };
    place(st, track.at(st.s));
    return st;
  }

  function direction(m, angle) { return add(mul(m.t, Math.cos(angle)), mul(m.r, Math.sin(angle))); }

  function place(st, m) {
    if (m.kind === 'tube') {
      const q = st.d / TUBE;
      st.pos = add(m.p, add(mul(m.r, TUBE * Math.sin(q)), mul(m.u, TUBE * (1 - Math.cos(q)))));
      st.up = norm(sub(mul(m.u, Math.cos(q)), mul(m.r, Math.sin(q))));
    } else {
      st.pos = add(m.p, mul(m.r, st.d));
      st.up = m.u;
    }
    st.fwd = direction(m, st.yaw);
  }

  function crash(st, why) {
    st.mode = 'crash'; st.crash = why; st.event = 'crash';
  }

  // gas, rem, versnelling en weerstand; geeft de nieuwe snelheid terug
  function drive(st, input, dt, mu, grass, slope) {
    const car = st.car;
    let v = st.v;
    if (!st.manual) {
      if (st.gear < 4 && v > car.top * GEARS[st.gear] * 0.9) st.gear++;
      else if (st.gear > 0 && v < car.top * GEARS[st.gear - 1] * 0.78) st.gear--;
    } else if (input.shift) st.gear = clamp(st.gear + input.shift, 0, 4);
    const gearTop = car.top * GEARS[st.gear], ratio = Math.max(0, v) / gearTop;
    st.rpm = clamp(0.15 + ratio * 0.85 + (input.gas && v < 3 ? 0.3 : 0), 0.15, 1.05);
    let a = 0;
    if (input.gas) {
      let pull = car.acc * PULL[st.gear] * Math.max(0, 1 - ratio ** 6);
      if (st.manual && st.gear && ratio < 0.45) pull *= 0.35 + ratio;
      a += pull * input.gas * Math.min(1, mu + 0.35);
    }
    if (st.manual && ratio > 1) a -= (ratio - 1) * 30;
    if (input.brake) {
      if (v > 0.5) a -= 34 * input.brake * Math.min(1, mu + 0.12);
      else if (!input.gas && v > -8) a -= 7 * input.brake;
    }
    a -= Math.sign(v) * (0.5 + 0.0005 * v * v);
    if (grass) a -= v * 0.55;
    a -= slope * G;
    v += a * dt;
    if (!input.gas && !input.brake && Math.abs(v) < 0.6 && Math.abs(slope) < 0.05) v = 0;
    return v;
  }

  function steering(st, dt, aMax) {
    const speed = Math.abs(st.v);
    return st.steer * Math.min(st.car.turn, 1.25 * aMax / Math.max(speed, 1)) * Math.min(1, speed / 6) * Math.sign(st.v || 1) * dt;
  }

  // de rijrichting volgt de neus zo snel als de grip toelaat
  function grip(st, dt, aMax) {
    const diff = clamp(wrap(st.yaw - st.vyaw), -1, 1), rate = aMax / Math.max(Math.abs(st.v), 4) * dt;
    st.vyaw += clamp(diff, -rate, rate);
    st.yaw = st.vyaw + clamp(wrap(st.yaw - st.vyaw), -1, 1);
    st.slip = Math.abs(diff) * Math.min(1, Math.abs(st.v) / 15);
    st.v -= Math.sign(st.v) * Math.abs(Math.sin(diff)) * 7 * dt;
  }

  function muFor(st, surf) {
    return SURFACES[surf].mu * (surf === 'gravel' ? st.car.gravel : surf === 'ijs' && st.car.gravel > 1 ? 1.25 : 1);
  }

  function step(st, input, dt) {
    st.event = '';
    if (st.mode === 'crash' || st.mode === 'done') return st;
    st.time += dt;
    const want = clamp(input.steer || 0, -1, 1), rate = (want ? 4.5 : 7) * dt;
    st.steer += clamp(want - st.steer, -rate, rate);
    if (st.mode === 'track') onTrack(st, input, dt);
    else if (st.mode === 'ground') onGround(st, input, dt);
    else inAir(st, dt);
    return st;
  }

  function takeoff(st, m) {
    st.mode = 'air'; st.air = 0;
    st.vel = mul(direction(m, st.vyaw), st.v);
    st.event = 'takeoff';
  }

  function onTrack(st, input, dt) {
    const track = st.track;
    let m = track.at(st.s);
    const special = m.kind === 'loop' || m.kind === 'cork', tube = m.kind === 'tube';
    const off = !tube && Math.abs(st.d) > m.w;
    st.surf = off ? 'gras' : m.surf;
    const mu = off ? 0.55 : muFor(st, m.surf);
    const bank = m.u[1] > 0 && !special ? Math.max(0, 1 - m.u[1]) * 9 : 0;
    const aMax = mu * st.car.grip * GRIP * (1 + bank);
    st.v = drive(st, input, dt, mu, off, direction(m, st.vyaw)[1]);
    st.yaw += steering(st, dt, aMax) * (special ? 0.45 : 1);
    if (Math.abs(st.steer) < 0.05 && (special || Math.abs(m.k) < 0.002)) st.yaw *= Math.exp(-(special ? 3 : 1.4) * dt);
    grip(st, dt, aMax);
    if (tube) {
      const pull = G * Math.sin(st.d / TUBE) * dt / Math.max(Math.abs(st.v), 8);
      st.yaw -= pull; st.vyaw -= pull;
    }
    // in loopings en kurkentrekkers volgt de auto de draaiing van de baan vanzelf
    const k = special ? 0 : m.k;
    const ds = st.v * Math.cos(st.vyaw) * dt / clamp(1 - k * st.d, 0.4, 1.8);
    st.d += st.v * Math.sin(st.vyaw) * dt;
    st.s = Math.max(1, st.s + ds);
    st.yaw -= k * ds; st.vyaw -= k * ds;

    const next = track.at(st.s);
    if (next.kind === 'gap') { place(st, m); takeoff(st, m); return; }
    m = next;
    if (tube && m.kind === 'tube' && Math.abs(st.d / TUBE) > 1.75) { place(st, m); crash(st, 'Te hoog tegen de wand'); return; }
    if (m.kind !== 'tube' && tube) st.d = clamp(st.d, -m.w, m.w);
    if (m.kind === 'tunnel' && Math.abs(st.d) > m.w - 0.9) {
      if (Math.abs(st.v * Math.sin(st.vyaw)) > 16) { place(st, m); crash(st, 'Tegen de tunnelwand'); return; }
      st.d = Math.sign(st.d) * (m.w - 0.9);
      st.yaw = st.vyaw = st.vyaw * 0.3;
      st.v *= 1 - 0.6 * dt;
      st.slip = 0.5;
    }
    place(st, m);
    // te weinig snelheid om tegen de baan gedrukt te blijven
    if (m.kind !== 'tube' && st.v * st.v * m.kn + G * m.u[1] < -0.5) { takeoff(st, m); return; }
    if (m.kind !== 'tube' && Math.abs(st.d) > m.w + 0.4) {
      if (st.pos[1] > 1.6 || m.u[1] < 0.75) { takeoff(st, m); return; }
      if (Math.abs(st.d) > m.w + 1.5) { toGround(st, direction(m, st.yaw)); return; }
    }
    for (const block of track.blocks) {
      if (Math.abs(block.s - st.s) < 1.8 && Math.abs(block.d - st.d) < 1.9) {
        if (Math.abs(st.v) > 10) crash(st, 'Tegen een slalomblok');
        else { st.s -= ds; st.v = 0; place(st, track.at(st.s)); }
        return;
      }
    }
    st.sMax = Math.max(st.sMax, st.s);
    finish(st, st.s);
  }

  function finish(st, s) {
    if (s >= st.track.finishS && st.mode !== 'crash') { st.mode = 'done'; st.event = 'finish'; }
  }

  // yaw en vyaw zijn op het gras hoeken in de wereld
  function toGround(st, fwd) {
    const heading = Math.atan2(fwd[2], fwd[0]), slide = wrap(st.yaw - st.vyaw);
    st.mode = 'ground';
    st.yaw = heading;
    st.vyaw = heading - slide;
    st.pos = [st.pos[0], 0, st.pos[2]];
    st.up = [0, 1, 0];
  }

  function collide(st, x, z) {
    return st.track.colliders.some(c => Math.hypot(c.x - x, c.z - z) < c.r + 0.8);
  }

  function attach(st, i, side, fwd, velocity, threshold) {
    const m = st.track.samples[i];
    const angle = v => Math.atan2(dot(v, m.r), dot(v, m.t));
    st.s = m.s + dot(sub(st.pos, m.p), m.t);
    const skipped = st.s - st.sMax;
    if (skipped > threshold) { st.penalty += Math.ceil(skipped / 20); st.event = 'penalty'; }
    st.sMax = Math.max(st.sMax, st.s);
    st.d = m.kind === 'tube' ? TUBE * Math.asin(clamp(side / TUBE, -1, 1)) : side;
    st.yaw = angle(fwd); st.vyaw = angle(velocity);
    st.mode = 'track';
    place(st, m);
  }

  // zoekt het baanpunt onder een positie; het liefst vlak bij waar je was
  function contacts(st, pos, test) {
    let best = -1, bestScore = Infinity, bestSide = 0;
    for (const i of st.track.near(pos[0], pos[2])) {
      const m = st.track.samples[i];
      if (m.kind === 'gap') continue;
      const rel = sub(pos, m.p), along = dot(rel, m.t), side = dot(rel, m.r);
      if (Math.abs(along) > 0.8 || Math.abs(side) > m.w || !test(m, rel)) continue;
      const score = Math.abs(m.s - st.sMax);
      if (score < bestScore) { best = i; bestScore = score; bestSide = side; }
    }
    return { i: best, side: bestSide };
  }

  function onGround(st, input, dt) {
    st.surf = 'gras';
    const mu = 0.55, aMax = mu * st.car.grip * GRIP;
    st.v = drive(st, input, dt, mu, true, 0);
    st.yaw += steering(st, dt, aMax);
    grip(st, dt, aMax);
    const x = st.pos[0] + Math.cos(st.vyaw) * st.v * dt, z = st.pos[2] + Math.sin(st.vyaw) * st.v * dt;
    if (collide(st, x, z)) {
      if (Math.abs(st.v) > 11) return crash(st, 'Botsing');
      st.v = -st.v * 0.3;
    } else st.pos = [clamp(x, -80, GRID * CELL + 80), 0, clamp(z, -80, GRID * CELL + 80)];
    st.fwd = [Math.cos(st.yaw), 0, Math.sin(st.yaw)];
    const hit = contacts(st, st.pos, (m, rel) => m.p[1] < 0.8 && m.u[1] > 0.9 && Math.abs(rel[1]) < 1);
    if (hit.i >= 0) {
      attach(st, hit.i, hit.side, st.fwd, [Math.cos(st.vyaw), 0, Math.sin(st.vyaw)], 25);
      finish(st, st.s);
    }
  }

  function inAir(st, dt) {
    const prev = st.pos;
    st.air += dt;
    st.vel = [st.vel[0], st.vel[1] - G * dt, st.vel[2]];
    st.pos = add(prev, mul(st.vel, dt));
    st.fwd = norm(add(mul(st.fwd, 1 - 3 * dt), mul(norm(st.vel), 3 * dt)));
    const up = add(mul(st.up, 1 - 1.6 * dt), [0, 1.6 * dt, 0]);
    st.up = norm(sub(up, mul(st.fwd, dot(up, st.fwd))));
    st.slip = 0;
    if (st.pos[1] < 3 && collide(st, st.pos[0], st.pos[2])) return crash(st, 'Botsing');
    const hit = contacts(st, st.pos, (m, rel) => {
      const h = dot(rel, m.u);
      return dot(sub(prev, m.p), m.u) >= -0.1 && h <= 0 && h > -2;
    });
    if (hit.i >= 0 && st.air > 0.04) {
      const m = st.track.samples[hit.i], impact = -dot(st.vel, m.u);
      if (m.u[1] < 0.6) return crash(st, 'Uit de baan gevallen');
      if (impact > st.car.strength) return crash(st, 'Te hard geland');
      const flat = sub(st.vel, mul(m.u, dot(st.vel, m.u))), speed = len(flat);
      if (speed > 15 && Math.abs(Math.atan2(dot(flat, m.r), dot(flat, m.t))) > 1) return crash(st, 'Scheef geland');
      st.v = speed;
      attach(st, hit.i, hit.side, sub(st.fwd, mul(m.u, dot(st.fwd, m.u))), flat, 90);
      if (st.event !== 'penalty') st.event = impact > 5 ? 'land' : '';
      finish(st, st.s);
      return;
    }
    if (st.pos[1] <= 0) {
      const over = st.track.near(st.pos[0], st.pos[2]).some(i => {
        const m = st.track.samples[i];
        return m.kind === 'gap' && Math.hypot(m.p[0] - st.pos[0], m.p[2] - st.pos[2]) < 6;
      });
      if (over) return crash(st, 'In het gat gevallen');
      if (-st.vel[1] > st.car.strength || st.up[1] < 0.6) return crash(st, 'Hard neergekomen');
      const speed = Math.hypot(st.vel[0], st.vel[2]);
      st.v = speed * 0.8;
      st.yaw = st.vyaw = 0;
      toGround(st, speed > 1 ? st.vel : st.fwd);
      st.event = 'land';
    }
  }

  // computerrijder: een snelheidsprofiel langs de middenlijn
  function profile(track, carId, driver, random) {
    const car = CARS[carId], list = track.samples, n = list.length, v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const m = list[i], mu = SURFACES[m.surf].mu;
      const bank = m.u[1] > 0 && m.kind === 'road' ? Math.max(0, 1 - m.u[1]) * 9 : 0;
      const limit = Math.abs(m.k) > 0.004 && m.kind !== 'loop' && m.kind !== 'cork' ? Math.sqrt(mu * car.grip * GRIP * (1 + bank) / Math.abs(m.k)) : 99;
      v[i] = Math.min(car.top * 0.97, limit) * driver.skill;
    }
    for (const block of track.blocks) for (let i = 0; i < n; i++) if (Math.abs(list[i].s - block.s) < 10) v[i] = Math.min(v[i], 26 * driver.skill);
    // loopings en sprongen vragen om een minimumsnelheid
    for (let i = 0; i < n; i++) {
      const m = list[i];
      if (m.kind === 'loop') v[i] = 24 + Math.max(0, 14 - m.p[1] * 0.7);
      if (m.kind === 'gap') for (let j = i; j >= 0 && m.s - list[j].s < 25; j--) v[j] = Math.max(v[j], 31);
    }
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 24 * (list[i + 1].s - list[i].s)));
    const times = new Float64Array(n);
    let speed = 0, mistake = -1;
    if (random() < driver.risk) mistake = Math.floor(n * (0.25 + random() * 0.5));
    for (let i = 1; i < n; i++) {
      const ds = list[i].s - list[i - 1].s;
      speed = Math.min(v[i], Math.sqrt(speed * speed + 2 * car.acc * 0.8 * driver.skill * ds));
      if (i === mistake) { speed = 4; times[i - 1] += 2.5; }
      times[i] = times[i - 1] + ds / Math.max(speed, 3);
    }
    const timeAt = s => {
      let i = 0;
      while (i < n - 1 && list[i].s < s) i++;
      return times[i];
    };
    const start = timeAt(track.startS), total = timeAt(track.finishS) - start;
    function position(t) {
      let lo = 0, hi = n - 1;
      const goal = t + start;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= goal) lo = mid; else hi = mid; }
      const k = clamp((goal - times[lo]) / ((times[hi] - times[lo]) || 1), 0, 1);
      const s = Math.min(track.finishS, list[lo].s + (list[hi].s - list[lo].s) * k), m = track.at(s);
      let d = m.kind === 'road' ? -1.6 : 0;
      for (const block of track.blocks) {
        const near = Math.max(0, 1 - Math.abs(block.s - s) / 14);
        if (near) d += (-Math.sign(block.d) * 2.6 - d) * Math.min(1, near * 2);
      }
      return { s, pos: add(m.p, mul(m.r, m.kind === 'gap' ? 0 : d)), fwd: m.t, up: m.u };
    }
    return { total, position };
  }

  return { create, step, profile };
})();
