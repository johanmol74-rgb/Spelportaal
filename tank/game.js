'use strict';
(function () {
  if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
  const $ = id => document.getElementById(id);
  const SAVE_KEY = 'spellenwereld.tank.v1';
  const coarse = matchMedia('(pointer:coarse)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const forward = yaw => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
  const euro = n => '€' + n.toLocaleString('nl-NL');

  // ---- voortgang ----
  const fresh = () => ({
    money: 1000, level: 2, streak: 0, wins: 0, losses: 0, pending: null, map: 'woestijn',
    parts: { hull: { ft17: 1 }, turret: { ft17: 1 }, barrel: { ft17: 1 } },
    build: { hull: 'ft17', turret: 'ft17', barrel: 'ft17' }
  });
  function load() {
    const s = fresh();
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!d) return s;
      for (const k of ['money', 'level', 'streak', 'wins', 'losses']) if (Number.isFinite(d[k])) s[k] = d[k];
      if (TANKS[d.pending]) s.pending = d.pending;
      if (MAPS.INFO[d.map]) s.map = d.map;
      for (const p in PARTS) {
        for (const id in (d.parts && d.parts[p]) || {}) if (TANKS[id]) s.parts[p][id] = d.parts[p][id];
        if (d.build && s.parts[p][d.build[p]]) s.build[p] = d.build[p];
      }
    } catch (e) { console.warn('Opslag kon niet worden gelezen', e); }
    return s;
  }
  const S = load();
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { toast('⚠ Voortgang opslaan lukt niet in deze browser'); }
  }
  let toastTimer;
  function toast(text) {
    const t = $('toast'); t.textContent = text; t.classList.remove('hide');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hide'), 2500);
  }

  // ---- geluid ----
  let soundOn = localStorage.getItem('spellenwereld.tank.sound') !== '0', actx = null, noise = null;
  function boom(volume, length, freq) {
    if (!soundOn || volume < 0.02) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      if (!noise) {
        noise = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = actx.createBufferSource(), filter = actx.createBiquadFilter(), gain = actx.createGain(), t = actx.currentTime;
      src.buffer = noise; filter.type = 'lowpass'; filter.frequency.setValueAtTime(freq, t); filter.frequency.exponentialRampToValueAtTime(60, t + length);
      gain.gain.setValueAtTime(volume, t); gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      src.connect(filter).connect(gain).connect(actx.destination); src.start(t); src.stop(t + length);
    } catch (e) { soundOn = false; }
  }
  function updateSoundButtons() { for (const b of document.querySelectorAll('[data-a="sound"]')) b.textContent = soundOn ? '🔊' : '🔇'; }

  // ---- renderer ----
  const canvas = $('cv');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); }
  catch (e) { $('lobby').innerHTML = '<p class="nogl">Dit apparaat kan geen 3D tonen. <a href="../">Terug naar alle spellen</a></p>'; return; }
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.shadowMap.enabled = !coarse;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 900);
  camera.rotation.order = 'YXZ';

  // ---- lobby-podium ----
  const show = new THREE.Scene();
  show.background = new THREE.Color(0x17232b);
  show.fog = new THREE.Fog(0x17232b, 25, 60);
  show.add(new THREE.HemisphereLight(0xdfeaff, 0x3a3228, 0.9));
  const spot = new THREE.DirectionalLight(0xfff0d0, 0.9); spot.position.set(6, 12, 8); show.add(spot);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), MODELS.mat(0x26343c)); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.42; show.add(floor);
  MODELS.add(show, new THREE.CylinderGeometry(6.4, 6.8, 0.4, 48), MODELS.mat(0x47565f), 0, -0.2, 0);
  const stand = new THREE.Group(); show.add(stand);
  let standModel = null, reveal = null, crate = null;

  function disposeGroup(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  function setStand(build) {
    if (standModel) { stand.remove(standModel.root); disposeGroup(standModel.root); standModel = null; }
    if (build) { standModel = MODELS.tank(build); stand.add(standModel.root); }
  }
  const fullBuild = id => ({ hull: id, turret: id, barrel: id });

  // ---- lobby ----
  let tab = 'garage', mode = 'lobby';
  function statBars(build) {
    const s = tankStats(build);
    const rows = [['Pantser', s.hp, 900, s.hp], ['Snelheid', s.speed, 17, Math.round(s.speed * 3.6) + ' km/u'],
      ['Schade', s.dmg, 170, s.dmg], ['Vuursnelheid', 1 / s.reload, 0.5, s.reload.toFixed(1) + ' s'], ['Torendraai', s.rot, 2.2, Math.round(s.rot * 57) + '°/s']];
    return '<div class="stats">' + rows.map(([n, v, max, label]) =>
      `<span>${n}</span><i><b style="width:${Math.min(100, v / max * 100)}%"></b></i><em>${label}</em>`).join('') + '</div>';
  }
  const rarityTag = id => `<span class="rar" style="color:${RARITY[TANKS[id].rarity].color}">${RARITY[TANKS[id].rarity].name}</span>`;
  const partInfo = (p, id) => {
    const d = TANKS[id][p];
    if (p === 'hull') return `${d.hp} pantser · ${Math.round(d.speed * 3.6)} km/u`;
    if (p === 'turret') return `${d.hp} pantser · ${Math.round(d.rot * 57)}°/s`;
    return `${d.dmg} schade · ${d.reload.toFixed(1)} s`;
  };

  function renderLobby() {
    $('money').textContent = euro(S.money);
    $('level').textContent = `Vijand niveau ${S.level}/${MAX_LEVEL}`;
    for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
    let html = '';
    if (tab === 'garage') {
      for (const p in PARTS) {
        html += `<h3>${PARTS[p]}</h3><div class="parts">` + Object.keys(TANKS).filter(id => S.parts[p][id]).map(id =>
          `<button class="part${S.build[p] === id ? ' on' : ''}" data-a="equip" data-p="${p}" data-id="${id}" aria-pressed="${S.build[p] === id}">
            <strong>${TANKS[id].name}${S.parts[p][id] > 1 ? ' ×' + S.parts[p][id] : ''}</strong>${rarityTag(id)}<small>${partInfo(p, id)}</small></button>`).join('') + '</div>';
      }
      html += '<h3>Jouw tank</h3>' + statBars(S.build) + '<button class="big go" data-tab="fight">⚔ Naar het gevecht</button>';
    } else if (tab === 'crates') {
      html += '<p>Open een kist, haal de tank uit elkaar en bouw in de garage je eigen tank.</p>';
      for (const kind in CRATES) {
        const c = CRATES[kind];
        html += `<div class="card"><div class="ic">${c.icon}</div><div><strong>${c.name}</strong>
          <small>${Object.keys(c.odds).map(r => `<span style="color:${RARITY[r].color}">${RARITY[r].name} ${c.odds[r]}%</span>`).join(' · ')}</small>
          ${kind === 'zeldzaam' ? '<small><b>2× zoveel geluk!</b></small>' : ''}
          <button class="big go" data-a="buy" data-kind="${kind}" ${S.money < c.price ? 'disabled' : ''}>Koop voor ${euro(c.price)}</button></div></div>`;
      }
      html += '<p class="hint">Geld verdien je met gevechten: winnen levert het meest op, maar ook verliezen geeft een beetje.</p>';
    } else {
      html += `<p>Gewonnen: <b>${S.wins}</b> · Verloren: <b>${S.losses}</b><br>Win je vaak, dan speelt de vijand slimmer. Verlies je, dan wordt hij makkelijker.</p>`;
      for (const id in MAPS.INFO) html += `<button class="big map" data-a="fight" data-map="${id}">${MAPS.INFO[id].icon} ${MAPS.INFO[id].name}</button>`;
      html += `<p class="hint">Winst: ${euro(REWARD.win + REWARD.winPerLevel * S.level)} · Verlies: ${euro(REWARD.lose)}</p>
        <h3>Besturing</h3><p class="hint">${coarse
    ? 'Links slepen: rijden en draaien · rechts slepen: richten · tik ergens of 💥: schieten · 👁 richtkijker.'
    : 'W/S rijden · A/D romp draaien · Shift vol gas · muis of pijltjes richten · klik of spatie schieten · V richtkijker · touchpad: twee vingers richten, knijpen zoomt, I keert om · Esc of rechtsklik: cursor en pauze.'}</p>`;
    }
    $('panel').innerHTML = html;
  }

  function showLobby(nextTab) {
    endBattle();
    mode = 'lobby'; if (nextTab) tab = nextTab;
    $('lobby').classList.remove('hide'); $('reveal').classList.add('hide');
    setStand(S.build); renderLobby(); resize();
  }

  // ---- kisten ----
  function buyCrate(kind) {
    const c = CRATES[kind];
    if (S.money < c.price || S.pending) return;
    S.money -= c.price; S.pending = rollCrate(kind); save();
    openReveal(kind);
  }
  function openReveal(kind) {
    mode = 'reveal';
    $('lobby').classList.add('hide'); $('reveal').classList.remove('hide');
    setStand(null);
    crate = new THREE.Group();
    const wood = MODELS.mat(kind === 'zeldzaam' ? 0x6b3fa0 : 0x9a6a34), metal = MODELS.mat(kind === 'zeldzaam' ? 0xffc83d : 0x555a5e);
    MODELS.add(crate, new THREE.BoxGeometry(5, 3, 5), wood, 0, 1.5, 0);
    const lid = new THREE.Group(); crate.add(lid);
    MODELS.add(lid, new THREE.BoxGeometry(5.3, 0.6, 5.3), wood, 0, 3.3, 0);
    for (const x of [-1.6, 1.6]) { MODELS.add(crate, new THREE.BoxGeometry(0.4, 3.05, 5.1), metal, x, 1.5, 0); MODELS.add(lid, new THREE.BoxGeometry(0.4, 0.65, 5.4), metal, x, 3.3, 0); }
    crate.userData.lid = lid;
    stand.add(crate);
    reveal = { t: 0, phase: 'shake', id: S.pending };
    $('reveal').innerHTML = '<h2>De kist gaat open…</h2>';
    resize();
  }
  function removeCrate() { if (crate) { stand.remove(crate); disposeGroup(crate); crate = null; } }
  function revealTank() {
    const id = reveal.id, t = TANKS[id];
    reveal.phase = 'tank'; reveal.t = 0;
    setStand(fullBuild(id));
    boom(0.3, 0.6, 1800);
    $('reveal').innerHTML = `<h2>${t.name}</h2>${rarityTag(id)}${statBars(fullBuild(id))}<button class="big go" data-a="split">🔧 Haal uit elkaar</button>`;
  }
  function splitTank() {
    if (!reveal || reveal.phase !== 'tank') return;
    const id = reveal.id;
    for (const p in PARTS) S.parts[p][id] = (S.parts[p][id] || 0) + 1;
    S.pending = null; save();
    reveal.phase = 'split'; reveal.t = 0;
    removeCrate(); boom(0.25, 0.3, 900);
    $('reveal').innerHTML = `<h2>Drie nieuwe onderdelen!</h2><ul>${Object.keys(PARTS).map(p => `<li><b>${PARTS[p]}</b> van de ${TANKS[id].name}</li>`).join('')}</ul>
      <button class="big go" data-a="garage">➡ Naar de garage</button>`;
  }
  function animateReveal(dt) {
    reveal.t += dt;
    const t = reveal.t;
    if (reveal.phase === 'shake') {
      crate.rotation.z = Math.sin(t * 38) * 0.04 * Math.min(1, t);
      if (t > 1.2) { const lid = crate.userData.lid; lid.position.y = (t - 1.2) * 16; lid.rotation.x = (t - 1.2) * 4; }
      if (t > 1.7) { removeCrate(); revealTank(); }
    } else if (reveal.phase === 'split' && standModel) {
      const k = Math.min(1, t / 0.8), m = standModel;
      m.turret.position.y = m.gunY - m.gun.position.y + k * 2.2;
      m.gun.position.z = -m.gunZ - k * 2.4;
    }
  }

  // ---- gevecht ----
  let B = null;
  const keys = new Set();
  const look = { dx: 0, dy: 0 };
  let touchMove = { x: 0, y: 0 }, mouseFire = false, touchFire = false, mouseLook = false, zoomFov = 65, gunner = false;

  function makeTank(build, stats, spawn, world, enemy) {
    const model = MODELS.tank(build);
    if (enemy) {
      MODELS.add(model.turret, new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5), MODELS.mat(0x222222), 0, 2.2, 0.9);
      MODELS.add(model.turret, new THREE.BoxGeometry(0.05, 0.6, 1), MODELS.mat(0xd8342c, { emissive: 0x551010 }), 0, 3.2, 1.4);
    }
    const t = { x: spawn.x, z: spawn.z, yaw: spawn.yaw, turretYaw: spawn.yaw, pitch: 0, speed: 0, vx: 0, vz: 0, hp: stats.hp, stats, model, reload: 0.5,
      radius: Math.min(2.5, model.wid / 2 + 0.35), build };
    world.group.add(model.root);
    if (coarse) SFEER.blob(model);
    syncModel(t);
    return t;
  }
  function syncModel(t) {
    const m = t.model;
    m.root.position.set(t.x, 0, t.z); m.root.rotation.y = t.yaw;
    m.turret.rotation.y = wrap(t.turretYaw - t.yaw);
    m.gun.rotation.x = t.pitch;
  }
  function gunPivot(t) {
    const f = forward(t.yaw), g = forward(t.turretYaw), m = t.model;
    return new THREE.Vector3(t.x - f.x * m.ringZ + g.x * m.gunZ, m.gunY, t.z - f.z * m.ringZ + g.z * m.gunZ);
  }
  const gunDir = t => forward(t.turretYaw).multiplyScalar(Math.cos(t.pitch)).setY(Math.sin(t.pitch));
  function hitsTank(t, p, margin) {
    if (p.y < 0 || p.y > t.model.height + margin) return false;
    const f = forward(t.yaw), dx = p.x - t.x, dz = p.z - t.z;
    return Math.abs(dx * f.x + dz * f.z) < t.model.len / 2 + margin && Math.abs(dx * -f.z + dz * f.x) < t.model.wid / 2 + margin;
  }

  function startBattle(mapId) {
    endBattle();
    S.map = mapId; save();
    const world = MAPS.world(mapId), scene = new THREE.Scene(), info = world.info;
    scene.background = new THREE.Color(info.sky);
    scene.fog = new THREE.Fog(info.sky, info.fog[0], info.fog[1]);
    scene.add(world.group);
    scene.add(new THREE.HemisphereLight(0xfff4e0,     mapId === 'stad' ? 0x52604a : 0x9a7b50, mapId === 'stad' ? 0.85 : 0.58));
        const sun = new THREE.DirectionalLight(0xfff0d8, mapId === 'stad' ? 0.6 : 0.65);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, far: 240 });
    scene.add(sun, sun.target);

    const skill = aiSkill(S.level), eb = enemyBuild(S.level), es = tankStats(eb);
    es.speed *= skill.speed; es.rot *= skill.rot; es.reload *= skill.reload; es.dmg = Math.round(es.dmg * skill.dmg);
    B = {
      world, scene, sun, skill, sfeer: SFEER.add(world, scene, coarse), level: S.level, time: 0, countdown: 3, over: false, paused: false, shells: [], fx: [],
      player: makeTank(S.build, tankStats(S.build), world.spawns.player, world, false),
      enemy: makeTank(eb, es, world.spawns.enemy, world, true),
      camYaw: world.spawns.player.yaw, camPitch: -0.14,
      ai: { seen: 0, error: 0, errorT: 0, path: [], repath: 0, side: 1, sideT: 2, stuck: 0, escape: 0 }
    };
    mode = 'battle'; keys.clear(); mouseFire = touchFire = false; touchMove = { x: 0, y: 0 }; look.dx = look.dy = 0; zoomFov = 65; gunner = false;
    $('lobby').classList.add('hide'); $('reveal').classList.add('hide'); $('overlay').classList.add('hide'); $('hud').classList.remove('hide');
    $('enemyName').textContent = `Vijand (niveau ${S.level}): ${eb.hull === eb.turret && eb.turret === eb.barrel ? TANKS[eb.hull].name : 'eigenbouw ' + TANKS[eb.hull].name}`;
    $('hint').textContent = coarse ? 'Links: rijden · rechts: richten · tik of 💥: schieten' : 'Klik voor muisbesturing · WASD rijden · klik/spatie schieten · V richtkijker · Esc pauze';
    resize();
  }
  function endBattle() {
    if (!B) return;
    B.over = true;
    B.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) if (m.map && !m.map.userData.shared) { m.map.dispose(); m.dispose(); }
    });
    B = null;
    if (document.pointerLockElement) document.exitPointerLock();
    $('hud').classList.add('hide'); $('overlay').classList.add('hide');
    camera.fov = 65; camera.clearViewOffset();
  }

  function drive(t, throttle, steer, boost, dt) {
    const max = t.stats.speed * (boost ? 1.4 : 1) * (throttle < 0 ? 0.6 : 1), want = throttle * max, accel = 14 * dt;
    t.speed += clamp(want - t.speed, -accel, accel);
    t.yaw = wrap(t.yaw + steer * t.stats.turn * dt);
    const f = forward(t.yaw), ox = t.x, oz = t.z;
    const p = { x: t.x + f.x * t.speed * dt, z: t.z + f.z * t.speed * dt };
    B.world.pushOut(p, t.radius);
    const other = t === B.player ? B.enemy : B.player;
    const dx = p.x - other.x, dz = p.z - other.z, d = Math.hypot(dx, dz), min = t.radius + other.radius;
    if (d < min && d > 0.001) { p.x = other.x + dx / d * min; p.z = other.z + dz / d * min; B.world.pushOut(p, t.radius); }
    t.x = p.x; t.z = p.z;
    t.vx = (t.x - ox) / dt; t.vz = (t.z - oz) / dt;
  }
  function turnTurret(t, yaw, pitch, dt) {
    const step = t.stats.rot * dt;
    t.turretYaw = wrap(t.turretYaw + clamp(wrap(yaw - t.turretYaw), -step, step));
    t.pitch += clamp(clamp(pitch, -0.14, 0.4) - t.pitch, -step * 0.6, step * 0.6);
  }

  function fire(t) {
    if (t.reload > 0 || t.hp <= 0) return;
    t.reload = t.stats.reload;
    const dir = gunDir(t), pos = gunPivot(t), muzzle = pos.clone().addScaledVector(dir, t.model.muzzle);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: t === B.player ? 0xffe27a : 0xff7a4a }));
    mesh.scale.set(1, 1, 4); mesh.position.copy(muzzle); mesh.lookAt(muzzle.clone().add(dir));
    B.scene.add(mesh);
    B.shells.push({ pos, dir, owner: t, mesh, travelled: 0 });
    explode(muzzle, 1.1, 0.18, 0xffc04a);
    const d = Math.hypot(t.x - B.player.x, t.z - B.player.z);
    boom(0.5 * Math.max(0.15, 1 - d / 150), 0.5, 1400);
  }
  function explode(pos, size, life, color, rise = 0) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    mesh.position.copy(pos); mesh.scale.setScalar(size * 0.3);
    B.scene.add(mesh);
    B.fx.push({ mesh, size, life, age: 0, rise });
  }
  function updateShells(dt) {
    for (let i = B.shells.length - 1; i >= 0; i--) {
      const s = B.shells[i], target = s.owner === B.player ? B.enemy : B.player;
      let move = s.owner.stats.vel * dt, hit = null;
      while (move > 0 && !hit) {
        const step = Math.min(0.6, move);
        move -= step; s.travelled += step;
        s.pos.addScaledVector(s.dir, step);
        if (hitsTank(target, s.pos, 0.2)) hit = 'tank';
        else if (B.world.inside(s.pos.x, s.pos.y, s.pos.z) || s.travelled > 260) hit = 'world';
      }
      s.mesh.position.copy(s.pos);
      if (!hit) continue;
      B.scene.remove(s.mesh); B.shells.splice(i, 1);
      explode(s.pos, hit === 'tank' ? 2.6 : 1.6, 0.45, 0xff8a2a);
      explode(s.pos, hit === 'tank' ? 2 : 2.4, 0.9, 0x6b655c, 1.5);
      boom((hit === 'tank' ? 0.6 : 0.3) * Math.max(0.15, 1 - s.pos.distanceTo(camera.position) / 180), 0.7, 700);
      if (hit === 'tank' && !B.over) damage(target, Math.round(s.owner.stats.dmg * (0.9 + Math.random() * 0.2)));
    }
    for (let i = B.fx.length - 1; i >= 0; i--) {
      const f = B.fx[i];
      f.age += dt;
      const k = f.age / f.life;
      if (k >= 1) { B.scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh.material.dispose(); B.fx.splice(i, 1); continue; }
      f.mesh.scale.setScalar(f.size * (0.3 + 0.7 * Math.sqrt(k)));
      f.mesh.position.y += f.rise * dt;
      f.mesh.material.opacity = 1 - k;
    }
  }
  function damage(t, amount) {
    t.hp = Math.max(0, t.hp - amount);
    if (t === B.player) { $('flash').classList.add('on'); setTimeout(() => $('flash').classList.remove('on'), 120); }
    else toast('💥 Raak! −' + amount);
    if (t.hp > 0) return;
    finishBattle(t === B.enemy);
  }

  function finishBattle(won) {
    B.over = true;
    const dead = won ? B.enemy : B.player, black = MODELS.mat(0x22201d);
    dead.model.root.traverse(o => { if (o.isMesh) o.material = black; });
    dead.model.turret.position.y += 0.7; dead.model.turret.rotation.z = 0.25;
    dead.burning = true;
    const reward = won ? REWARD.win + REWARD.winPerLevel * B.level : REWARD.lose;
    const next = nextDifficulty(S.level, S.streak, won), old = S.level;
    S.money += reward; S.level = next.level; S.streak = next.streak; S[won ? 'wins' : 'losses']++; save();
    boom(0.8, 1.4, 900);
    const battle = B;
    setTimeout(() => {
      if (B !== battle) return;
      if (document.pointerLockElement) document.exitPointerLock();
      const change = S.level > old ? 'De vijand gaat nu slimmer spelen.' : S.level < old ? 'De vijand wordt iets makkelijker.' : '';
      overlay(`<h2>${won ? '🏆 Gewonnen!' : '💥 Verloren…'}</h2><p>${won ? 'Je hebt de vijandelijke tank verslagen.' : 'Jouw tank is uitgeschakeld.'} Je krijgt <b>${euro(reward)}</b>.</p>
        <p>${change} Volgende vijand: niveau ${S.level}.</p>
        <button class="big go" data-a="again">🔁 Opnieuw</button><button class="big" data-a="lobby">🔧 Naar de lobby</button>`);
    }, 1600);
  }
  function overlay(html) {
    $('dialog').innerHTML = html + '<a class="portal-link" href="../">← Alle spellen</a>';
    $('overlay').classList.remove('hide');
  }
  function pause() {
    if (!B || B.over || B.paused) return;
    B.paused = true; keys.clear(); mouseFire = touchFire = false; touchMove = { x: 0, y: 0 };
    if (document.pointerLockElement) document.exitPointerLock();
    overlay('<h2>⏸ Pauze</h2><button class="big go" data-a="resume">▶ Verder</button><button class="big" data-a="lobby">🔧 Stoppen en naar de lobby</button>');
  }
  function resume() {
    if (!B) return;
    B.paused = false; $('overlay').classList.add('hide');
    if (!coarse) lockMouse();
  }

  function thinkEnemy(dt) {
    const e = B.enemy, p = B.player, a = B.ai, skill = B.skill, world = B.world;
    const eye = gunPivot(e);
    const dx = p.x - e.x, dz = p.z - e.z, dist = Math.hypot(dx, dz);
    const aimY = [p.model.height * 0.45, p.model.height - 0.35].find(y => world.clear(eye, new THREE.Vector3(p.x, y, p.z)));
    const sees = aimY !== undefined && dist < 130;
    a.seen = sees ? a.seen + dt : Math.max(0, a.seen - dt * 2);
    a.errorT -= dt;
    if (a.errorT <= 0) { a.errorT = 1.2; a.error = (Math.random() * 2 - 1) * skill.aimError; }
    a.sideT -= dt;
    if (a.sideT <= 0) { a.sideT = 1.5 + Math.random() * 3; a.side = Math.random() < 0.5 ? -1 : 1; }

    let heading = null, throttle = 0;
    if (sees) {
      const flight = dist / e.stats.vel * skill.lead;
      const tx = p.x + p.vx * flight - eye.x, tz = p.z + p.vz * flight - eye.z;
      const yaw = yawTo(tx, tz) + a.error;
      turnTurret(e, yaw, Math.atan2(aimY - eye.y, Math.hypot(tx, tz)) + a.error * 0.25, dt);
      if (a.seen > skill.reaction && Math.abs(wrap(yaw - e.turretYaw)) < 0.04) fire(e);
      const toPlayer = yawTo(dx, dz);
      if (dist > 45) { heading = toPlayer; throttle = 1; }
      else if (dist < 16) { heading = toPlayer; throttle = -0.8; }
      else { heading = wrap(toPlayer + a.side * 1.35); throttle = skill.dodge; }
      a.path = []; a.repath = 0;
    } else {
      a.repath -= dt;
      if (a.repath <= 0) { a.repath = 1; a.path = world.path(e, p); }
      while (a.path.length > 1 && Math.hypot(a.path[0].x - e.x, a.path[0].z - e.z) < 3.5) a.path.shift();
      const next = a.path[0] || p;
      heading = yawTo(next.x - e.x, next.z - e.z); throttle = 1;
      turnTurret(e, heading, 0, dt);
    }

    let steer = 0;
    if (a.escape > 0) { a.escape -= dt; throttle = -0.8; steer = a.side; }
    else if (heading !== null) {
      const facing = throttle < 0 ? wrap(e.yaw + Math.PI) : e.yaw;
      // achteruit tijdens het terugtrekken: romp blijft naar de speler wijzen
      const diff = throttle < 0 ? wrap(heading - e.yaw) : wrap(heading - facing);
      steer = clamp(diff * 2.5, -1, 1);
      if (throttle > 0 && Math.abs(diff) > 0.7) throttle = Math.abs(diff) > 1.3 ? 0 : throttle * 0.4;
    }
    const x = e.x, z = e.z;
    drive(e, throttle, steer, false, dt);
    const stuck = Math.abs(throttle) > 0.35 && Math.hypot(e.x - x, e.z - z) < e.stats.speed * Math.abs(throttle) * dt * 0.15;
    a.stuck = stuck ? a.stuck + dt : 0;
    if (a.stuck > 1) { a.stuck = 0; a.escape = 1; a.repath = 0; a.side = Math.random() < 0.5 ? -1 : 1; }
  }

  function updateCamera() {
    const p = B.player, m = p.model;
    const dir = new THREE.Vector3(-Math.sin(B.camYaw) * Math.cos(B.camPitch), Math.sin(B.camPitch), -Math.cos(B.camYaw) * Math.cos(B.camPitch));
    camera.rotation.set(B.camPitch, B.camYaw, 0);
    if (gunner) {
      camera.position.copy(gunPivot(p)).addScaledVector(dir, 0.6).y += 0.55;
    } else {
      const pivot = new THREE.Vector3(p.x, m.height + 1.8, p.z), back = dir.clone().negate();
      const range = 9 + m.len * 0.75 + (camera.aspect < 1 ? 4 : 0);
      const dist = Math.max(3, B.world.ray(pivot, back, range, 0.4) - 0.6);
      camera.position.copy(pivot).addScaledVector(back, dist);
      camera.position.y = Math.max(0.8, camera.position.y);
    }
    m.root.visible = !gunner;
    const fov = gunner ? zoomFov * 0.55 : zoomFov;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    return dir;
  }
  // het punt in de wereld waar het vizier op staat
  function aimPoint(dir) {
    const from = camera.position, skip = from.distanceTo(gunPivot(B.player)) * 0.8, q = new THREE.Vector3();
    for (let d = skip; d < 220; d += 0.7) {
      q.copy(from).addScaledVector(dir, d);
      if (hitsTank(B.enemy, q, 0.1) || B.world.inside(q.x, q.y, q.z)) return q;
    }
    return q.copy(from).addScaledVector(dir, 220);
  }

  function updateBattle(dt) {
    const p = B.player;
    B.camYaw = wrap(B.camYaw - look.dx * 0.0032 + ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * 1.8 * dt);
    B.camPitch = clamp(B.camPitch - look.dy * 0.0032 + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * 1.1 * dt, -0.7, 0.4);
    look.dx = look.dy = 0;
    let dir = updateCamera();
    const aim = aimPoint(dir), pivot = gunPivot(p);

    if (p.hp > 0) turnTurret(p, yawTo(aim.x - pivot.x, aim.z - pivot.z), Math.atan2(aim.y - pivot.y, Math.hypot(aim.x - pivot.x, aim.z - pivot.z)), dt);
    if (B.countdown > 0) B.countdown -= dt;
    else if (!B.over) {
      B.time += dt;
      const throttle = clamp((keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - touchMove.y, -1, 1);
      const steer = clamp((keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0) - touchMove.x, -1, 1);
      drive(p, throttle, steer, keys.has('ShiftLeft') || keys.has('ShiftRight'), dt);
      if (mouseFire || touchFire || keys.has('Space')) fire(p);
      thinkEnemy(dt);
    }
    p.reload = Math.max(0, p.reload - dt); B.enemy.reload = Math.max(0, B.enemy.reload - dt);
    syncModel(p); if (B.enemy.hp > 0) syncModel(B.enemy);
    updateShells(dt);
    for (const t of [p, B.enemy]) {
      if (t.burning && Math.random() < dt * 9) explode(new THREE.Vector3(t.x + Math.random() - 0.5, t.model.height - 0.4, t.z + Math.random() - 0.5), 1.4, 1.8, Math.random() < 0.3 ? 0xff7a1a : 0x2e2b28, 3);
    }
    dir = updateCamera();
    B.sfeer(dt, performance.now() / 1000, camera);
    B.sun.position.set(p.x + 45, 90, p.z + 30); B.sun.target.position.set(p.x, 0, p.z);
    updateHud();
  }

  function updateHud() {
    const p = B.player, e = B.enemy;
    $('myHp').style.width = p.hp / p.stats.hp * 100 + '%'; $('myHpText').textContent = p.hp + ' / ' + p.stats.hp;
    $('enemyHp').style.width = e.hp / e.stats.hp * 100 + '%'; $('enemyHpText').textContent = e.hp + ' / ' + e.stats.hp;
    $('reload').style.width = (1 - p.reload / p.stats.reload) * 100 + '%';
    $('reload').parentElement.classList.toggle('ready', p.reload <= 0);
    $('count').textContent = B.countdown > 0 ? Math.ceil(B.countdown) : B.time < 1 ? 'Vuur!' : '';
    // stip op de plek waar de loop nu echt naartoe wijst
    const pivot = gunPivot(p), d = gunDir(p), far = pivot.clone().addScaledVector(d, B.world.ray(pivot, d, 120, 1));
    camera.updateMatrixWorld();
    far.project(camera);
    const dot = $('gundot'), visible = far.z < 1 && p.hp > 0;
    dot.style.display = visible ? 'block' : 'none';
    if (visible) { dot.style.left = (far.x + 1) / 2 * innerWidth + 'px'; dot.style.top = (1 - far.y) / 2 * innerHeight + 'px'; }
    drawRadar();
  }
  function drawRadar() {
    const c = $('radar'), g = c.getContext('2d'), size = c.width, k = size / (B.world.half * 2);
    g.clearRect(0, 0, size, size);
    g.fillStyle = 'rgba(8,16,20,.6)'; g.fillRect(0, 0, size, size);
    const at = v => (v + B.world.half) * k;
    g.fillStyle = 'rgba(220,210,180,.45)';
    for (const o of B.world.obstacles) g.fillRect(at(o.x - o.hw), at(o.z - o.hd), o.hw * 2 * k, o.hd * 2 * k);
    for (const [t, color] of [[B.player, '#62e08a'], [B.enemy, '#ff5548']]) {
      g.save(); g.translate(at(t.x), at(t.z)); g.rotate(-t.turretYaw);
      g.fillStyle = color; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(-5, 5); g.fill(); g.restore();
    }
  }

  // ---- hoofdlus ----
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.clearViewOffset();
    if (mode !== 'battle') {
      // het podium in de vrije ruimte naast of boven het paneel zetten
      if (w > 760 && w > h) { camera.setViewOffset(w, h, -Math.min(430, w * 0.45) / 2, 0, w, h); camera.fov = 40; }
      else { camera.setViewOffset(w, h, 0, h * 0.24, w, h); camera.fov = w < h ? 66 : 50; }
    }
    camera.updateProjectionMatrix();
  }
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0.001, 0.05); last = now;
    if (mode === 'battle') {
      if (!B.paused) updateBattle(dt);
      renderer.render(B.scene, camera);
      return;
    }
    if (reveal && mode === 'reveal') animateReveal(dt);
    stand.rotation.y += dt * 0.35;
    camera.position.set(0, 7.5, 18); camera.lookAt(0, 1.5, 0);
    renderer.render(show, camera);
  }

  // ---- bediening ----
  document.addEventListener('click', ev => {
    const tabButton = ev.target.closest('[data-tab]');
    if (tabButton) { tab = tabButton.dataset.tab; renderLobby(); return; }
    const b = ev.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'equip') { S.build[b.dataset.p] = b.dataset.id; save(); setStand(S.build); renderLobby(); }
    else if (a === 'buy') buyCrate(b.dataset.kind);
    else if (a === 'split') splitTank();
    else if (a === 'garage') { reveal = null; showLobby('garage'); }
    else if (a === 'fight') startBattle(b.dataset.map);
    else if (a === 'again') startBattle(S.map);
    else if (a === 'lobby') showLobby('garage');
    else if (a === 'resume') resume();
    else if (a === 'pause') pause();
    else if (a === 'view') gunner = !gunner;
    else if (a === 'sound') { soundOn = !soundOn; localStorage.setItem('spellenwereld.tank.sound', soundOn ? '1' : '0'); updateSoundButtons(); }
    else if (a === 'full') {
      const d = window.frameElement ? parent.document : document;   // in de portal is de portal zelf volledig scherm
      if (d.fullscreenElement) d.exitFullscreen();
      else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(() => toast('Volledig scherm lukt niet'));
    }
  });
  addEventListener('keydown', ev => {
    if (mode !== 'battle' || !B) return;
    if ((ev.code === 'Escape' || ev.code === 'KeyP') && !ev.repeat) { if (B.paused) resume(); else pause(); ev.preventDefault(); return; }
    if (B.paused) return;
    keys.add(ev.code);
    if (ev.code === 'KeyV' && !ev.repeat) gunner = !gunner;
    if (ev.code === 'KeyI' && !ev.repeat) { padSign = -padSign; localStorage.setItem('padInvert', padSign === 1 ? '1' : '0'); toast('↔ Touchpad-richting omgekeerd'); }
    if (ev.code.startsWith('Arrow') || ev.code === 'Space') ev.preventDefault();
  });
  addEventListener('keyup', ev => keys.delete(ev.code));
  addEventListener('blur', () => { keys.clear(); mouseFire = touchFire = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('resize', resize);

  function lockMouse() {
    if (!canvas.requestPointerLock) return;
    try {
      const request = canvas.requestPointerLock();
      if (request && request.catch) request.catch(() => toast('Klik op het speelveld voor muisbesturing'));
    } catch (e) { toast('✖ Muisbesturing kon niet worden gestart'); }
  }
  canvas.addEventListener('mousedown', ev => {
    if (mode !== 'battle' || !B || B.paused || B.over || ev.button !== 0 || coarse) return;
    if (mouseLook) mouseFire = true; else lockMouse();
  });
  addEventListener('mouseup', () => { mouseFire = false; });
  document.addEventListener('mousedown', ev => {
    if (ev.button === 2 && mode === 'battle') { ev.preventDefault(); pause(); }
  }, true);
  document.addEventListener('contextmenu', ev => { if (mode === 'battle') ev.preventDefault(); });
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (mouseLook && !locked) pause();
    mouseLook = locked;
  });
  addEventListener('mousemove', ev => { if (mouseLook) { look.dx += ev.movementX; look.dy += ev.movementY; } });

  // touchpad: twee vingers richten, knijpen zoomt
  let padSign = localStorage.getItem('padInvert') === '1' ? 1 : -1;
  function onWheel(ev) {
    if (mode !== 'battle') return;
    ev.preventDefault();
    const m = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 100 : 1;
    if (ev.ctrlKey) { zoomFov = clamp(zoomFov + ev.deltaY * m * 0.4, 40, 95); return; }
    look.dx += padSign * ev.deltaX * m * 1.1; look.dy += padSign * ev.deltaY * m * 1.1;
  }
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function touchZone(zone, onMove, onEnd, stickMode) {
    let id = null, ox = 0, oy = 0, lx = 0, ly = 0, stick = null;
    zone.addEventListener('pointerdown', ev => {
      if (id !== null || ev.pointerType === 'mouse') return;
      id = ev.pointerId; zone.setPointerCapture(id); ox = lx = ev.clientX; oy = ly = ev.clientY;
      if (stickMode) { stick = document.createElement('div'); stick.className = 'stick'; stick.innerHTML = '<b></b>'; stick.style.left = ox + 'px'; stick.style.top = oy + 'px'; $('hud').appendChild(stick); }
      ev.preventDefault();
    });
    zone.addEventListener('pointermove', ev => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - ox, dy = ev.clientY - oy;
      if (stick) { const m = Math.min(1, Math.hypot(dx, dy) / 55), a = Math.atan2(dy, dx); stick.firstChild.style.transform = `translate(${Math.cos(a) * m * 55}px,${Math.sin(a) * m * 55}px)`; }
      onMove(dx, dy, ev.clientX - lx, ev.clientY - ly);
      lx = ev.clientX; ly = ev.clientY;
    });
    const end = ev => { if (ev.pointerId !== id) return; id = null; if (stick) { stick.remove(); stick = null; } if (onEnd) onEnd(); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }
  touchZone($('t-left'), (dx, dy) => { const m = Math.min(1, Math.hypot(dx, dy) / 55), a = Math.atan2(dy, dx); touchMove = { x: Math.cos(a) * m, y: Math.sin(a) * m }; }, () => { touchMove = { x: 0, y: 0 }; }, true);
  touchZone($('t-right'), (dx, dy, mx, my) => { look.dx += mx * 1.6; look.dy += my * 1.6; }, null, false);
  // een korte tik waar dan ook op het speelveld is ook een schot, zelfs tijdens rijden of richten
  const taps = new Map();
  for (const zone of [$('t-left'), $('t-right')]) {
    zone.addEventListener('pointerdown', ev => { if (ev.pointerType !== 'mouse') taps.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, time: ev.timeStamp }); });
    zone.addEventListener('pointercancel', ev => taps.delete(ev.pointerId));
    zone.addEventListener('pointerup', ev => {
      const tap = taps.get(ev.pointerId);
      taps.delete(ev.pointerId);
      if (!tap || ev.timeStamp - tap.time > 300 || Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) > 12) return;
      if (B && !B.paused && !B.over && B.countdown <= 0) fire(B.player);
    });
  }
  const fireButton = $('fire');
  fireButton.addEventListener('pointerdown', ev => { ev.preventDefault(); touchFire = true; fireButton.setPointerCapture(ev.pointerId); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) fireButton.addEventListener(type, () => { touchFire = false; });
  for (const id of ['t-left', 't-right']) $(id).addEventListener('wheel', onWheel, { passive: false });

  updateSoundButtons();
  showLobby('garage');
  if (S.pending) openReveal('normaal');
  requestAnimationFrame(frame);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline modus niet beschikbaar', e));

  window.__tank = { state: S, keys, get battle() { return B; }, start: startBattle, damage };
})();
