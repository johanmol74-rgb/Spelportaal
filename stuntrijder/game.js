'use strict';
(function () {
  const $ = q => document.querySelector(q);
  const KEY = 'spellenwereld-stuntrijder-v1';
  const coarse = matchMedia('(pointer: coarse)').matches;
  const esc = text => String(text).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clock = t => { const c = Math.round(t * 100); return Math.floor(c / 6000) + ':' + String(Math.floor(c / 100) % 60).padStart(2, '0') + '.' + String(c % 100).padStart(2, '0'); };

  // ===== opslag =====
  const defaults = () => ({
    money: START_MONEY, owned: {}, car: 'mees', opp: 'klok', manual: false, sound: true, track: 'kennismaking',
    tracks: {}, records: {}, ghosts: {}, medals: {}, draft: { name: 'Mijn baan', land: 'polder', pieces: [], deco: [] }
  });
  function load() {
    const s = defaults();
    try {
      const j = JSON.parse(localStorage.getItem(KEY));
      if (j && typeof j === 'object') {
        Object.assign(s, j);
        s.draft = TRACK.sanitize(j.draft) || defaults().draft;
        const tracks = {};
        for (const t of Object.values(j.tracks || {})) { const clean = TRACK.sanitize(t); if (clean) tracks[clean.name] = clean; }
        s.tracks = tracks;
      }
    } catch (e) { }
    if (!CARS[s.car]) s.car = 'mees';
    return s;
  }
  const S = load();
  let storageWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { if (!storageWarned) { storageWarned = true; toast('✖ Opslaan in de browser mislukt'); } }
  }

  const PRICES = { car: CARS, piece: PIECES, deco: DECOR };
  const owns = (kind, id) => !PRICES[kind][id].price || !!S.owned[kind + ':' + id];
  function buy(kind, id) {
    const item = PRICES[kind][id];
    if (owns(kind, id) || S.money < item.price) return;
    S.money -= item.price; S.owned[kind + ':' + id] = true; save();
    AUDIO.play.buy(); toast('✔ ' + item.name + ' gekocht!');
  }

  function hash(data) {
    const text = JSON.stringify([data.pieces, data.deco]);
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = (h * 33 ^ text.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  const builtins = BUILTIN.map(spec => ({ id: spec.id, data: TRACK.turtle(spec) }));
  function allTracks() {
    return builtins.map(b => ({ id: b.id, data: b.data, own: false }))
      .concat(Object.values(S.tracks).map(data => ({ id: 'eigen:' + data.name, data, own: true })));
  }
  const selected = () => allTracks().find(t => t.id === S.track) || allTracks()[0];

  // ===== meldingen en vensters =====
  let toastTimer = 0;
  function toast(text) {
    const el = $('#toast');
    el.textContent = text; el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 2400);
  }
  function openModal(html) { $('#mbox').innerHTML = html; $('#modal').classList.remove('hide'); }
  function closeModal() { $('#modal').classList.add('hide'); $('#mbox').innerHTML = ''; }
  const modalOpen = () => !$('#modal').classList.contains('hide');

  // ===== winkel =====
  let shopTab = 'car';
  function shopCards(kind) {
    return Object.entries(PRICES[kind]).map(([id, item]) => {
      if (kind === 'piece' && !item.price) return '';
      const picture = kind === 'car' ? `<img src="${WORLD.thumbnail(id)}" alt="">` : `<div class="ic">${item.icon}</div>`;
      const info = kind === 'car' ? `${item.type} · ${Math.round(item.top * 3.6)} km/u · optrekken ${bars(item.acc, 25)} · grip ${bars(item.grip * item.grip, 1.9)} · stevig ${bars(item.strength, 27)}` : '';
      return `<div class="card">${picture}<div class="t"><b>${item.name}</b><small>${info}</small></div><div class="b">` +
        (owns(kind, id) ? '<b>✔ Van jou</b>' : `<button data-a="buy" data-kind="${kind}" data-id="${id}" ${S.money < item.price ? 'disabled' : ''}>€${item.price}</button>`) + '</div></div>';
    }).join('');
  }
  const bars = (v, max) => '●'.repeat(Math.max(1, Math.round(v / max * 5))).padEnd(5, '○');
  function shop(tab) {
    if (tab) shopTab = tab;
    const tabs = [['car', '🚗 Auto\'s'], ['piece', '➰ Stuntstukken'], ['deco', '🌷 Decoratie']];
    openModal(`<h2>🛒 Winkel <span class="pill right">€${S.money}</span></h2><div class="tabs">` +
      tabs.map(t => `<button data-a="shoptab" data-id="${t[0]}" class="${t[0] === shopTab ? 'on' : ''}">${t[1]}</button>`).join('') + '</div>' +
      shopCards(shopTab) + '<p class="muted">Start, finish, rechte stukken, bochten, hellingen en kruisingen zijn gratis. Munten verdien je met racen.</p><div class="row"><button data-a="close">Sluiten</button></div>');
  }

  // ===== hoofdmenu =====
  let tab = 'race';
  function menu(to) {
    if (to) tab = to;
    closeModal(); EDITOR.close(); endRace();
    $('#menu').classList.remove('hide');
    AUDIO.setMusic(true);
    $('#money').textContent = '💰 €' + S.money;
    $('#msound').textContent = S.sound ? '🔊' : '🔇';
    for (const b of document.querySelectorAll('#menu nav button')) b.classList.toggle('on', b.dataset.id === tab);
    const panel = $('#panel'), scroll = panel.scrollTop;
    if (tab === 'race') panel.innerHTML = racePanel();
    else if (tab === 'build') panel.innerHTML = buildPanel();
    else panel.innerHTML = helpPanel();
    panel.scrollTop = scroll;
  }

  function racePanel() {
    const track = selected(), id = hash(track.data), records = S.records[id] || [], ghost = S.ghosts[id];
    const cars = Object.entries(CARS).map(([key, car]) => {
      const own = owns('car', key);
      return `<button class="pick ${S.car === key ? 'on' : ''} ${own ? '' : 'lock'}" data-a="${own ? 'car' : 'shop'}" data-id="${own ? key : 'car'}">
        <img src="${WORLD.thumbnail(key)}" alt=""><b>${car.name}</b><small>${own ? car.type : '🔒 €' + car.price}</small></button>`;
    }).join('');
    const tracks = allTracks().map(t => {
      const best = (S.records[hash(t.data)] || [])[0];
      return `<button class="pick ${t.id === track.id ? 'on' : ''}" data-a="track" data-id="${esc(t.id)}"><b>${esc(t.data.name)}</b>
        <small>${LANDS[t.data.land].name}${t.own ? ' · eigen' : ''}${best ? ' · ⏱ ' + clock(best.time) : ''} ${'🥉🥈🥇'.slice(0, (S.medals[hash(t.data)] || 0) * 2)}</small></button>`;
    }).join('');
    const opps = [['klok', '⏱ De klok'], ['spook', '👻 Mijn spookauto']].concat(Object.entries(DRIVERS).map(([k, d]) => [k, '🤖 ' + d.name]));
    if (S.opp === 'spook' && !ghost) S.opp = 'klok';
    return `<h2>Auto</h2><div class="picks cars">${cars}</div><h2>Baan</h2><div class="picks">${tracks}</div>
      <h2>Tegenstander</h2><div class="picks">${opps.map(([k, name]) => `<button class="pick ${S.opp === k ? 'on' : ''}" data-a="opp" data-id="${k}" ${k === 'spook' && !ghost ? 'disabled' : ''}><b>${name}</b></button>`).join('')}</div>
      <div class="row go-row"><button data-a="gears" class="alt">⚙ ${S.manual ? 'Handgeschakeld' : 'Automaat'}</button><button data-a="start" class="go big">🏁 Start</button></div>
      ${records.length ? '<h2>Ranglijst</h2><ol class="board">' + records.map(r => `<li><b>${clock(r.time)}</b> ${esc(CARS[r.car] ? CARS[r.car].name : r.car)} <small>${esc(r.date)}</small></li>`).join('') + '</ol>' : ''}`;
  }

  function buildPanel() {
    return `<h2>Baanbouwer</h2><p>Bouw je eigen stuntbaan op een raster van ${GRID} × ${GRID} vakken en rijd hem direct proef.</p>
      <div class="row"><button data-a="edit" class="go">🔧 Verder met “${esc(S.draft.name)}”</button><button data-a="new">✨ Nieuwe baan</button><button data-a="files" class="alt">📂 Banen</button></div>`;
  }

  function helpPanel() {
    return `<h2>Rijden</h2><table class="keys">
      <tr><td>↑ / W</td><td>gas</td></tr><tr><td>↓ / S</td><td>remmen en achteruit</td></tr><tr><td>← → / A D</td><td>sturen</td></tr>
      <tr><td>E / Q</td><td>op- en terugschakelen (handgeschakeld)</td></tr><tr><td>C</td><td>camera: achter de auto, cockpit, tv</td></tr>
      <tr><td>R of Enter</td><td>opnieuw starten</td></tr><tr><td>Esc</td><td>pauze</td></tr></table>
      <p>In de cockpit: klik om met de muis rond te kijken (rechtsklik of Esc geeft de cursor terug), of kijk met twee vingers op het touchpad; knijpen zoomt en I keert de richting om.</p>
      <p>Touchscreen: zet je duim ergens neer als onzichtbare joystick. Linkerhelft: omhoog is gas, omlaag is rem. Rechterhelft: naar links of rechts schuiven stuurt. Gamepad: linkerstick sturen, trekkers gas en rem, schouderknoppen schakelen, Y camera.</p>
      <h2>Stunts</h2><p>➰ Looping: minstens 130 km/u en recht insturen. 🛫 Schans: te langzaam val je in het gat, te hard klap je neer. 🌀 Kurkentrekker: genoeg vaart en rustig sturen. 🕳️ Buis: niet te hoog tegen de wand.</p>
      <p>Buiten de weg rijd je trager. Wie een stuk baan afsnijdt, krijgt straftijd. Spookauto en computerrijders kun je niet raken.</p>`;
  }

  // ===== eigen banen bewaren en delen =====
  function files() {
    const rows = Object.keys(S.tracks).map(name => `<div class="card"><div class="ic">🛣️</div><div class="t"><b>${esc(name)}</b><small>${LANDS[S.tracks[name].land].name}</small></div>
      <div class="row"><button data-a="loadtrack" data-id="${esc(name)}">Openen</button><button data-a="export" data-id="${esc(name)}" class="alt">📤 Delen</button><button data-a="deltrack" data-id="${esc(name)}" class="no">🗑️</button></div></div>`).join('');
    const copies = builtins.map(b => `<button data-a="copy" data-id="${b.id}" class="alt">${b.data.name}</button>`).join('');
    openModal(`<h2>📂 Banen</h2>${rows || '<p class="muted">Nog geen opgeslagen banen.</p>'}
      <h3>Voorbeeld aanpassen</h3><div class="row">${copies}</div>
      <div class="row foot"><label class="fbtn">📥 Baanbestand laden<input type="file" id="import" accept=".json,application/json"></label><button data-a="close">Sluiten</button></div>`);
    $('#import').onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 200000) return toast('✖ Dit is geen baanbestand');
      file.text().then(text => {
        let data = null;
        try { data = TRACK.sanitize(JSON.parse(text)); } catch (err) { }
        if (!data) return toast('✖ Dit is geen baanbestand');
        let name = data.name, n = 2;
        while (S.tracks[name] || name === '__proto__') name = data.name.slice(0, 36) + ' ' + n++;
        data.name = name;
        S.tracks[name] = data; save(); files(); toast('✔ Baan "' + name + '" toegevoegd');
      });
    };
  }

  function saveDraft() {
    openModal(`<h2>💾 Baan opslaan</h2><p><input id="tname" maxlength="40" value="${esc(S.draft.name)}" aria-label="Naam van de baan"></p>
      <div class="row"><button data-a="dosave" class="go">✔ Opslaan</button><button data-a="close" class="no">Annuleren</button></div>`);
    $('#tname').select();
  }

  function exportTrack(data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = data.name.replace(/[^\w\- ]+/g, '').trim() + '.stuntbaan.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ===== editor =====
  function openEditor() {
    closeModal(); endRace(); AUDIO.setMusic(true);
    $('#menu').classList.add('hide');
    $('#eland').value = S.draft.land;
    EDITOR.open(S.draft, { save, toast, owns });
  }

  // ===== race =====
  let R = null, renderer = null;
  const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 2000);
  const keys = {}, touch = { steer: 0, gas: 0, brake: 0, shift: 0 }, look = { x: 0, y: 0, invert: 1, fov: 68 };
  const CAMS = ['Achter de auto', 'Cockpit', 'Tv-camera'];
  let cameraMode = 0;

  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas: $('#cv3'), antialias: true });
    renderer.shadowMap.enabled = !coarse;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  function resize3d() {
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(coarse ? 1.5 : 2, devicePixelRatio || 1));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize3d);

  function startRace(data, test) {
    const track = TRACK.build(data);
    if (!track) return toast('⚠ ' + TRACK.follow(data).error);
    const carId = owns('car', S.car) ? S.car : 'mees';
    closeModal(); EDITOR.close(); endRace();
    $('#menu').classList.add('hide');
    ensureRenderer(); resize3d();
    AUDIO.setMusic(false); AUDIO.resume();

    const scene = new THREE.Scene(), world = WORLD.build(scene, data, track, coarse);
    const model = WORLD.carModel(carId);
    scene.add(model.root);
    const id = hash(data);
    let opponent = null;
    const driver = DRIVERS[S.opp];
    if (driver) {
      const ai = PHYS.profile(track, carId, driver, Math.random), ref = WORLD.carModel(carId, driver.color);
      opponent = { name: driver.name, total: ai.total, at: ai.position, model: ref, bonus: driver.bonus };
    } else if (S.opp === 'spook' && S.ghosts[id]) {
      const g = S.ghosts[id];
      opponent = { name: 'Spookauto', total: g.time, at: t => sample(g.frames, t, GHOST_RATE), model: WORLD.carModel(CARS[g.car] ? g.car : carId, '#dfe8ff', true), bonus: 60 };
    }
    if (opponent) scene.add(opponent.model.root);
    const blobs = coarse ? [world.blob(), opponent ? world.blob() : null] : [];

    R = {
      data, track, carId, test, id, scene, world, model, opponent, blobs,
      st: PHYS.create(track, carId, S.manual), state: 'count', count: 3.2, beep: 4, acc: 0, frames: [], ghostFrames: [], frameT: 0,
      time: 0, clock: 0, camPos: null, camUp: new THREE.Vector3(0, 1, 0), tv: -1, replay: null, sparks: 0
    };
    R.tvSpots = [];
    for (let s = 20; s < track.finishS + 60; s += 75) {
      const m = track.at(s), side = R.tvSpots.length % 2 ? 1 : -1, flat = TRACK.norm([m.r[0], 0, m.r[2]]);
      R.tvSpots.push([m.p[0] + flat[0] * side * 17, Math.max(5, m.p[1] + 6), m.p[2] + flat[2] * side * 17]);
    }
    buildMap();
    for (const k in keys) keys[k] = false;
    Object.assign(touch, { steer: 0, gas: 0, brake: 0, shift: 0 });
    look.x = look.y = 0;
    $('#race').classList.remove('hide');
    $('#race').classList.toggle('manual', S.manual);
    $('#hud').classList.remove('hide');
    $('#replaybar').classList.add('hide');
    hidePanel();
    record(); updateCar(0);
  }

  function endRace() {
    if (!R) return;
    WORLD.dispose(R.scene);
    R = null;
    AUDIO.quiet();
    if (document.pointerLockElement) document.exitPointerLock();
    $('#race').classList.add('hide');
  }

  function showPanel(html) { $('#rpanel').innerHTML = html; $('#overlay').classList.remove('hide'); if (document.pointerLockElement) document.exitPointerLock(); }
  function hidePanel() { $('#overlay').classList.add('hide'); }
  const panelButtons = () => `<div class="row"><button data-a="retry" class="go">🔁 Opnieuw (R)</button>${R.frames.length > 30 ? '<button data-a="replay" class="alt">🎬 Herhaling</button>' : ''}<button data-a="leave">${R.test ? '🔧 Terug naar editor' : '☰ Menu'}</button></div>`;

  function pause() {
    if (!R || R.state === 'paused' || R.state === 'over' || R.state === 'replay') return;
    R.resume = R.state; R.state = 'paused'; AUDIO.quiet();
    showPanel(`<h2>⏸ Pauze</h2><div class="row"><button data-a="resume" class="go">▶ Verder</button><button data-a="retry">🔁 Opnieuw</button><button data-a="leave">${R.test ? '🔧 Terug naar editor' : '☰ Menu'}</button></div><p><a class="portal-link" href="../">← Alle spellen</a></p>`);
  }

  function result() {
    const st = R.st, total = st.time + st.penalty, opponent = R.opponent;
    let html = `<h2>🏁 ${clock(total)}</h2>` + (st.penalty ? `<p>Rijtijd ${clock(st.time)} + ${st.penalty} s straftijd</p>` : '');
    if (opponent) html += `<p>${total < opponent.total ? '🏆 Je versloeg' : '😅 Je verloor van'} ${opponent.name} (${clock(opponent.total)})</p>`;
    if (R.test) html += '<p class="muted">Proefrit: geen ranglijst en geen munten.</p>';
    else {
      const records = S.records[R.id] || (S.records[R.id] = []), best = records[0];
      const entry = { time: total, car: R.carId, date: new Date().toLocaleDateString('nl-NL') };
      records.push(entry);
      records.sort((a, b) => a.time - b.time);
      records.length = Math.min(records.length, 10);
      const place = records.indexOf(entry);
      const lines = [['Gereden', Math.floor(R.track.length / 5)]];
      // medailles en bonussen alleen op banen van enige lengte
      if (R.track.length >= 300) {
        if (best && total < best.time) lines.push(['Persoonlijk record', 60]);
        if (opponent && total < opponent.total) lines.push([opponent.name + ' verslagen', opponent.bonus]);
        const limits = Object.values(DRIVERS).map(d => PHYS.profile(R.track, R.carId, d, () => 1).total);
        const medal = total <= limits[2] ? 3 : total <= limits[1] ? 2 : total <= limits[0] ? 1 : 0;
        const had = S.medals[R.id] || 0;
        if (medal) html += `<p>${['', '🥉 Brons', '🥈 Zilver', '🥇 Goud'][medal]}!</p>`;
        if (medal > had) { lines.push(['Nieuwe medaille', (medal - had) * 100]); S.medals[R.id] = medal; }
      }
      const coins = lines.reduce((sum, l) => sum + l[1], 0);
      S.money += coins;
      if (!S.ghosts[R.id] || total < S.ghosts[R.id].time) {
        S.ghosts = { ...S.ghosts, [R.id]: { time: total, car: R.carId, frames: R.ghostFrames } };
        // bewaar hooguit acht spookritten zodat de opslag niet volloopt
        const ids = Object.keys(S.ghosts);
        if (ids.length > 8) delete S.ghosts[ids.find(k => k !== R.id)];
      }
      save();
      html += (place >= 0 ? `<p>Plaats ${place + 1} op je ranglijst</p>` : '') + '<ul class="coins">' + lines.map(l => `<li>${esc(l[0])}<b>+€${l[1]}</b></li>`).join('') + '</ul>';
    }
    showPanel(html + panelButtons());
  }

  // ===== opnemen en terugspelen =====
  const round = v => Math.round(v * 1000) / 1000;
  const GHOST_RATE = 10;
  function record(input) {
    const st = R.st, o = R.model.root;
    WORLD.orient(o, st.pos, st.fwd, st.up);
    const frame = [...o.position.toArray(), ...o.quaternion.toArray()].map(round);
    frame.push(round(st.s), round(st.v), round(st.steer), round(st.rpm));
    frame.push(round(input ? input.gas : 0), round(input ? input.brake : 0));
    R.frames.push(frame);
    if (R.frames.length % (30 / GHOST_RATE) === 1) R.ghostFrames.push(frame.slice(0, 8));
  }

  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  function sample(frames, t, rate) {
    const i = Math.max(0, Math.min(frames.length - 1, Math.floor(t * rate))), a = frames[i], b = frames[Math.min(frames.length - 1, i + 1)];
    const k = Math.max(0, Math.min(1, t * rate - i)), mix = j => a[j] + (b[j] - a[j]) * k;
    qa.fromArray(a, 3).slerp(qb.fromArray(b, 3), k);
    return { pos: [mix(0), mix(1), mix(2)], quat: qa, s: mix(7), v: a.length > 8 ? mix(8) : 0, steer: a.length > 9 ? mix(9) : 0, rpm: a.length > 10 ? mix(10) : 0, gas: a.length > 11 ? mix(11) : 0.5, brake: a.length > 12 ? mix(12) : 0 };
  }

  function startReplay() {
    hidePanel();
    R.replay = { t: 0, speed: 1, playing: true, after: $('#rpanel').innerHTML };
    R.state = 'replay'; R.camPos = null;
    $('#replaybar').classList.remove('hide');
    $('#hud').classList.add('hide');
    $('#rseek').max = (R.frames.length - 1) / 30;
    $('#rplay').textContent = '⏸';
    $('#rspeed').textContent = '1×';
  }
  function stopReplay() {
    R.state = 'over'; AUDIO.quiet();
    $('#replaybar').classList.add('hide');
    $('#hud').classList.remove('hide');
    showPanel(R.replay.after);
  }

  // ===== besturing =====
  let padPrev = [];
  function readInput() {
    const input = {
      steer: ((keys.ArrowRight || keys.KeyD) ? 1 : 0) - ((keys.ArrowLeft || keys.KeyA) ? 1 : 0) + touch.steer,
      gas: (keys.ArrowUp || keys.KeyW || touch.gas) ? 1 : 0,
      brake: (keys.ArrowDown || keys.KeyS || touch.brake) ? 1 : 0,
      shift: touch.shift
    };
    touch.shift = 0;
    const pad = navigator.getGamepads && Array.from(navigator.getGamepads()).find(p => p);
    if (pad) {
      const b = i => pad.buttons[i] ? pad.buttons[i].value : 0, pressed = i => b(i) > 0.5 && !(padPrev[i] > 0.5);
      if (Math.abs(pad.axes[0]) > 0.12) input.steer += pad.axes[0];
      input.steer += b(15) - b(14);
      input.gas = Math.max(input.gas, b(7), b(0));
      input.brake = Math.max(input.brake, b(6), b(1));
      input.shift += pressed(5) - pressed(4);
      if (pressed(3)) nextCamera();
      if (pressed(9)) { if (R.state === 'paused') command('resume'); else pause(); }
      if (pressed(8)) command('retry');
      padPrev = pad.buttons.map(x => x.value);
    }
    return input;
  }

  function nextCamera() {
    cameraMode = (cameraMode + 1) % CAMS.length;
    if (R) { R.camPos = null; R.tv = -1; }
    if (cameraMode !== 1 && document.pointerLockElement) document.exitPointerLock();
    look.x = look.y = 0;
    toast('📷 ' + CAMS[cameraMode]);
  }

  // ===== beeld =====
  function spinWheels(model, v, steer, dt) {
    for (const w of model.wheels) {
      w.wheel.rotation.x -= v * dt / 0.46;
      if (w.front) w.pivot.rotation.y = -steer * 0.45;
    }
    model.steer.rotation.z = -steer * 1.8;
  }

  function updateCar(dt) {
    const st = R.st, root = R.model.root;
    let view = { pos: st.pos, v: st.v, steer: st.steer, rpm: st.rpm, s: st.s };
    if (R.state === 'replay') {
      view = sample(R.frames, R.replay.t, 30);
      root.position.fromArray(view.pos); root.quaternion.copy(view.quat);
    } else WORLD.orient(root, st.pos, st.fwd, st.up);
    spinWheels(R.model, view.v, view.steer, dt);

    if (R.opponent) {
      const t = R.state === 'replay' ? R.replay.t : R.state === 'count' ? 0 : R.time;
      const o = R.opponent.at(t), m = R.opponent.model.root;
      if (o.quat) { m.position.fromArray(o.pos); m.quaternion.copy(o.quat); }
      else WORLD.orient(m, o.pos, o.fwd, o.up);
      // vlak naast elkaar aan de start in plaats van door elkaar heen
      if (t < 2 && o.fwd) m.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(m.quaternion), -1.4 * (1 - t / 2));
      spinWheels(R.opponent.model, t > 0 ? 25 : 0, 0, dt);
    }
    if (coarse) [R.model, R.opponent && R.opponent.model].forEach((model, i) => {
      const b = R.blobs[i];
      if (!b) return;
      const p = model.root.position;
      if (i === 0 && R.state !== 'replay' && st.mode === 'air') { b.position.set(p.x, 0.08, p.z); b.quaternion.identity(); }
      else { b.position.copy(p); b.quaternion.copy(model.root.quaternion); b.translateY(0.06); }
    });
    return view;
  }

  const offset = new THREE.Vector3(), up = new THREE.Vector3(), aim = new THREE.Vector3(), turnQ = new THREE.Quaternion(), eulerQ = new THREE.Euler(0, 0, 0, 'YXZ');
  function updateCamera(dt) {
    const root = R.model.root;
    up.set(0, 1, 0).applyQuaternion(root.quaternion);
    R.model.cockpit.visible = cameraMode === 1;
    R.model.body.visible = cameraMode !== 1;
    for (const w of R.model.wheels) w.pivot.visible = cameraMode !== 1;
    let fov = 68;
    if (cameraMode === 1) {
      offset.set(-0.4, 1.45, 0.25).applyQuaternion(root.quaternion);
      camera.position.copy(root.position).add(offset);
      turnQ.setFromEuler(eulerQ.set(look.y - 0.04, look.x, 0));
      camera.quaternion.copy(root.quaternion).multiply(turnQ);
      fov = look.fov;
    } else if (cameraMode === 0) {
      // in een looping of kurkentrekker dichterbij, anders kijkt de camera door het wegdek heen
      const p = root.position;
      const tight = R.track.near(p.x, p.z).some(i => {
        const m = R.track.samples[i];
        return (m.kind === 'loop' || m.kind === 'cork') && Math.hypot(m.p[0] - p.x, m.p[1] - p.y, m.p[2] - p.z) < 8;
      });
      offset.set(0, tight ? 2.5 : 3.4, tight ? 5.5 : 9).applyQuaternion(root.quaternion);
      aim.copy(root.position).add(offset);
      aim.y = Math.max(aim.y, 0.8);
      if (!R.camPos) { R.camPos = aim.clone(); R.camUp.copy(up); }
      R.camPos.lerp(aim, 1 - Math.exp(-10 * dt));
      // niet te ver achterblijven bij hoge snelheid
      if (R.camPos.distanceTo(aim) > 4) R.camPos.sub(aim).setLength(4).add(aim);
      R.camUp.lerp(up, 1 - Math.exp(-6 * dt)).normalize();
      camera.position.copy(R.camPos);
      camera.up.copy(R.camUp);
      camera.lookAt(offset.set(0, 1.1, -4).applyQuaternion(root.quaternion).add(root.position));
    } else {
      const dist = i => root.position.distanceTo(aim.fromArray(R.tvSpots[i]));
      let best = 0;
      for (let i = 1; i < R.tvSpots.length; i++) if (dist(i) < dist(best)) best = i;
      if (R.tv < 0 || dist(best) < dist(R.tv) - 12) R.tv = best;
      camera.position.fromArray(R.tvSpots[R.tv]);
      camera.up.set(0, 1, 0);
      camera.lookAt(root.position);
      fov = Math.max(18, Math.min(60, 900 / Math.max(15, camera.position.distanceTo(root.position))));
    }
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  function effects(dt, view) {
    const st = R.st, root = R.model.root;
    if (R.state !== 'race' && R.state !== 'over') return;
    const gravel = st.mode !== 'air' && (st.surf === 'gravel' || st.surf === 'gras') && Math.abs(st.v) > 6;
    const skid = st.mode !== 'air' && st.slip > 0.14;
    R.sparks += dt * (coarse ? 14 : 36);
    while (R.sparks > 1) {
      R.sparks--;
      if (R.state !== 'race' || !(gravel || skid)) continue;
      const p = offset.set((Math.random() - 0.5) * 2, 0.3, 2).applyQuaternion(root.quaternion).add(root.position).toArray();
      const color = st.surf === 'gras' ? LANDS[R.data.land].ground2 : st.surf === 'gravel' ? '#b39a74' : st.surf === 'ijs' ? '#eefaff' : '#c9c9c9';
      R.world.spray.emit(p, [(Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3], color, 0.7);
    }
  }

  // ===== minikaart =====
  const map = $('#map'), mg = map.getContext('2d'), mapBase = document.createElement('canvas');
  let mapView = null;
  function buildMap() {
    const xs = R.track.samples.map(m => m.p[0]), zs = R.track.samples.map(m => m.p[2]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const k = 134 / Math.max(x1 - x0, z1 - z0, 1);
    mapView = (x, z) => [75 + (x - (x0 + x1) / 2) * k, 75 + (z - (z0 + z1) / 2) * k];
    mapBase.width = mapBase.height = 150;
    const g = mapBase.getContext('2d');
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.lineJoin = 'round';
    g.beginPath();
    R.track.samples.forEach((m, i) => g[i ? 'lineTo' : 'moveTo'](...mapView(m.p[0], m.p[2])));
    g.stroke();
  }
  function drawMap() {
    mg.clearRect(0, 0, 150, 150);
    mg.drawImage(mapBase, 0, 0);
    const dot = (p, color) => { mg.fillStyle = color; mg.beginPath(); mg.arc(...mapView(p.x, p.z), 4.5, 0, 7); mg.fill(); };
    if (R.opponent) dot(R.opponent.model.root.position, '#7fc8f8');
    dot(R.model.root.position, '#ffe14d');
  }

  function opponentDelta() {
    const o = R.opponent;
    if (!o || R.time < 1) return '';
    let lo = 0, hi = o.total + 30;
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (o.at(mid).s < R.st.s) lo = mid; else hi = mid; }
    const d = R.time - lo;
    return (d > 0 ? '+' : '−') + Math.abs(d).toFixed(1) + ' s';
  }

  let hudT = 0;
  function hud(dt, view) {
    hudT -= dt;
    $('#speed').textContent = Math.round(Math.abs(view.v) * 3.6);
    $('#rpm i').style.width = Math.min(100, view.rpm * 100) + '%';
    drawMap();
    if (hudT > 0) return;
    hudT = 0.1;
    $('#time').textContent = clock(R.time);
    $('#gear').textContent = R.st.v < -0.5 ? 'R' : R.st.gear + 1;
    $('#penalty').textContent = R.st.penalty ? '+' + R.st.penalty + ' s' : '';
    const delta = opponentDelta();
    $('#delta').textContent = delta;
    $('#delta').className = delta[0] === '+' ? 'bad' : 'good';
  }

  // ===== hoofdlus =====
  function simulate(dt) {
    const st = R.st;
    const input = readInput();
    if (!R) return;
    if (R.state === 'count') {
      R.count -= dt;
      const n = Math.ceil(R.count);
      if (n < R.beep && n > 0 && n <= 3) { R.beep = n; AUDIO.play.beep(); $('#count').textContent = n; }
      if (R.count <= 0) { R.state = 'race'; AUDIO.play.go(); $('#count').textContent = 'GO!'; setTimeout(() => { if (R && R.state === 'race') $('#count').textContent = ''; }, 700); }
      AUDIO.drive(input.gas ? 0.6 : 0.15, input.gas, 0, input.brake);
      st.rpm = input.gas ? 0.6 : 0.15;
      return;
    }
    R.acc = Math.min(0.25, R.acc + dt);
    const h = 1 / 120;
    while (R.acc >= h && R.state === 'race') {
      R.acc -= h;
      PHYS.step(st, input, h);
      input.shift = 0;
      R.time = st.time;
      R.frameT += h;
      if (R.frameT >= 1 / 30 - 1e-6) { R.frameT -= 1 / 30; record(input); }
      if (st.event === 'land') AUDIO.play.land();
      else if (st.event === 'penalty') { AUDIO.play.penalty(); toast('✂ Stuk afgesneden: straftijd'); }
      if (st.mode === 'crash') {
        record(input);
        R.state = 'over'; AUDIO.quiet(); AUDIO.play.crash();
        for (let i = 0; i < 40; i++) R.world.spray.emit(st.pos, [(Math.random() - 0.5) * 14, Math.random() * 9, (Math.random() - 0.5) * 14], i % 3 ? '#8a8a8a' : '#ff9b2f', 1.2);
        showPanel(`<h2>💥 Crash!</h2><p>${st.crash}</p>` + panelButtons());
      } else if (st.mode === 'done') {
        record(input);
        R.state = 'over'; AUDIO.quiet(); AUDIO.play.finish();
        result();
      }
    }
    if (R.state === 'race') AUDIO.drive(st.rpm, input.gas, st.mode === 'air' ? 0 : Math.max(0, st.slip - 0.12) * 0.7, input.brake);
  }

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!R) return;
    if (R.state === 'count' || R.state === 'race') simulate(dt);
    else readInput();
    if (!R) return;
    if (R.state === 'replay') {
      const rp = R.replay, end = (R.frames.length - 1) / 30;
      if (rp.playing) rp.t = Math.min(end, rp.t + dt * rp.speed);
      $('#rseek').value = rp.t;
      $('#rtime').textContent = clock(rp.t);
      const f = sample(R.frames, rp.t, 30);
      if (rp.playing && rp.t < end) AUDIO.drive(f.rpm, f.gas, 0, f.brake); else AUDIO.quiet();
    }
    const still = R.state === 'paused' || (R.state === 'replay' && !R.replay.playing);
    const step = still ? 0 : dt * (R.state === 'replay' ? R.replay.speed : 1);
    R.clock += step;
    const view = updateCar(step);
    effects(step, view);
    updateCamera(dt);
    const p = R.model.root.position;
    R.world.update(step, R.clock, camera, [p.x, p.y, p.z]);
    hud(dt, view);
    renderer.render(R.scene, camera);
  }

  // ===== knoppen =====
  function command(action, el) {
    const id = el && el.dataset.id;
    if (EDITOR.active && EDITOR.command(action, el)) return;
    switch (action) {
      case 'tab': menu(id); break;
      case 'car': S.car = id; save(); menu(); break;
      case 'track': S.track = id; save(); menu(); break;
      case 'opp': S.opp = id; save(); menu(); break;
      case 'gears': S.manual = !S.manual; save(); menu(); break;
      case 'start': startRace(selected().data, false); break;
      case 'shop': shop(id || (el.dataset.kind === 'deco' ? 'deco' : el.dataset.kind === 'piece' ? 'piece' : null)); break;
      case 'shoptab': shop(id); break;
      case 'buy': buy(el.dataset.kind, id); shop(); $('#money').textContent = '💰 €' + S.money; if (EDITOR.active) EDITOR.refresh(); break;
      case 'close': closeModal(); if (!EDITOR.active && !R) menu(); break;
      case 'menu': menu(); break;
      case 'edit': openEditor(); break;
      case 'new': S.draft = { name: 'Mijn baan', land: S.draft.land, pieces: [], deco: [] }; save(); openEditor(); break;
      case 'files': files(); break;
      case 'save': saveDraft(); break;
      case 'dosave': {
        const name = $('#tname').value.trim().slice(0, 40);
        if (!name || name === '__proto__') return toast('Geef de baan een naam');
        S.draft.name = name;
        S.tracks[name] = JSON.parse(JSON.stringify(S.draft));
        S.track = 'eigen:' + name;
        save(); closeModal(); toast('💾 Opgeslagen als "' + name + '"');
        break;
      }
      case 'share': if (!S.draft.pieces.length) return toast('Bouw eerst een baan'); exportTrack(S.draft); break;
      case 'export': exportTrack(S.tracks[id]); break;
      case 'loadtrack': S.draft = JSON.parse(JSON.stringify(S.tracks[id])); save(); openEditor(); break;
      case 'copy': {
        const source = builtins.find(b => b.id === id).data;
        S.draft = JSON.parse(JSON.stringify(source)); S.draft.name = source.name + ' (kopie)'; save(); openEditor();
        break;
      }
      case 'deltrack': openModal(`<h2>Baan verwijderen?</h2><p><b>${esc(id)}</b></p><div class="row"><button data-a="reallydelete" data-id="${esc(id)}" class="no">Verwijderen</button><button data-a="files">Terug</button></div>`); break;
      case 'reallydelete': delete S.tracks[id]; save(); files(); if (!EDITOR.active) { menu(); files(); } break;
      case 'test': if (!EDITOR.valid) return toast('⚠ ' + TRACK.follow(S.draft).error); startRace(S.draft, true); break;
      case 'retry': if (R) startRace(R.data, R.test); break;
      case 'leave': if (R) { if (R.test) openEditor(); else menu('race'); } break;
      case 'resume': if (R && R.state === 'paused') { R.state = R.resume; hidePanel(); } break;
      case 'pause': pause(); break;
      case 'camera': nextCamera(); break;
      case 'replay': startReplay(); break;
      case 'rplay': {
        const rp = R.replay;
        if (!rp.playing && rp.t >= (R.frames.length - 1) / 30) rp.t = 0;
        rp.playing = !rp.playing; $('#rplay').textContent = rp.playing ? '⏸' : '▶';
        break;
      }
      case 'rspeed': R.replay.speed = R.replay.speed === 1 ? 0.5 : R.replay.speed === 0.5 ? 0.25 : 1; $('#rspeed').textContent = R.replay.speed + '×'; break;
      case 'rstop': stopReplay(); break;
      case 'sound': S.sound = !S.sound; save(); AUDIO.setMuted(!S.sound); for (const b of document.querySelectorAll('[data-a="sound"]')) b.textContent = S.sound ? '🔊' : '🔇'; break;
      case 'full': {
        const d = window.frameElement ? parent.document : document, root = d.documentElement;   // in de portal is de portal zelf volledig scherm
        if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
        else {
          const request = root.requestFullscreen || root.webkitRequestFullscreen, result = request && request.call(root);
          if (result && result.catch) result.catch(() => toast('Volledig scherm lukt hier niet'));
        }
        break;
      }
    }
  }

  document.addEventListener('click', e => {
    AUDIO.resume();
    const el = e.target.closest('[data-a]');
    if (!el) return;
    // voorkomt dat Enter of spatie later dezelfde knop nog eens indrukt
    el.blur();
    command(el.dataset.a, el);
  });
  $('#eland').onchange = e => { S.draft.land = e.target.value; EDITOR.refresh(); save(); };
  $('#rseek').oninput = e => { if (R && R.replay) { R.replay.t = +e.target.value; R.camPos = null; } };

  addEventListener('keydown', e => {
    AUDIO.resume();
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') { if (e.key === 'Enter') command('dosave'); return; }
    if (modalOpen()) { if (e.key === 'Escape') command('close'); return; }
    if (R) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      keys[e.code] = true;
      if (e.repeat) return;
      if (e.code === 'KeyC') nextCamera();
      else if (e.code === 'KeyI') { look.invert *= -1; toast('Kijkrichting omgekeerd'); }
      else if (e.code === 'KeyE') touch.shift = 1;
      else if (e.code === 'KeyQ') touch.shift = -1;
      else if (e.code === 'KeyR' || (e.code === 'Enter' && R.state === 'over')) command('retry');
      else if (e.code === 'Escape') { if (R.state === 'replay') stopReplay(); else if (R.state === 'paused') command('resume'); else pause(); }
      else if (e.code === 'Space' && R.state === 'replay') command('rplay');
    } else if (EDITOR.active) EDITOR.key(e);
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && R) pause(); });

  // rondkijken in de cockpit
  const view = $('#cv3');
  const turnHead = (dx, dy) => {
    look.x = Math.max(-2.2, Math.min(2.2, look.x - dx * 0.003 * look.invert));
    look.y = Math.max(-0.8, Math.min(0.8, look.y - dy * 0.003 * look.invert));
  };
  view.addEventListener('mousedown', e => {
    if (e.button === 2) { if (document.pointerLockElement) document.exitPointerLock(); look.x = look.y = 0; }
    else if (cameraMode === 1 && view.requestPointerLock && !document.pointerLockElement) {
      const locked = view.requestPointerLock();
      if (locked && locked.catch) locked.catch(() => { });
    }
  });
  view.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => { if (document.pointerLockElement === view) turnHead(e.movementX, e.movementY); });
  view.addEventListener('wheel', e => {
    e.preventDefault();
    if (cameraMode !== 1) return;
    if (e.ctrlKey) look.fov = Math.max(40, Math.min(90, look.fov + e.deltaY * 0.2));
    else turnHead(e.deltaX, e.deltaY);
  }, { passive: false });

  // ===== touchbediening: onzichtbare joysticks, links gas en rem, rechts sturen =====
  function joystick(el, update) {
    let id = null, ox = 0, oy = 0;
    const axis = d => Math.max(-1, Math.min(1, d / 55));
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      id = e.pointerId; ox = e.clientX; oy = e.clientY;
      el.setPointerCapture(id);
      AUDIO.resume();
      update(0, 0);
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) update(axis(e.clientX - ox), axis(e.clientY - oy)); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, e => { if (e.pointerId === id) { id = null; update(0, 0); } });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  joystick($('#tleft'), (x, y) => { touch.gas = y < -0.25 ? 1 : 0; touch.brake = y > 0.25 ? 1 : 0; });
  joystick($('#tright'), x => { touch.steer = Math.abs(x) > 0.12 ? x : 0; });
  $('#tup').addEventListener('pointerdown', () => { touch.shift = 1; });
  $('#tdown').addEventListener('pointerdown', () => { touch.shift = -1; });
  if (coarse) document.body.classList.add('coarse');
  // bv. iPhone kent geen volledig scherm
  if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) for (const b of document.querySelectorAll('[data-a="full"]')) b.style.display = 'none';

  // ===== start =====
  for (const [id, land] of Object.entries(LANDS)) $('#eland').add(new Option(land.name, id));
  AUDIO.setMuted(!S.sound);
  for (const b of document.querySelectorAll('[data-a="sound"]')) b.textContent = S.sound ? '🔊' : '🔇';
  menu('race');
  requestAnimationFrame(loop);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
