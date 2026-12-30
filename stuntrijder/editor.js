'use strict';
// Baaneditor in bovenaanzicht, in de stijl van de dierentuin.
const EDITOR = (function () {
  const $ = q => document.querySelector(q);
  const EMOJI = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui,sans-serif';
  const cv = $('#ed'), ctx = cv.getContext('2d');
  const cam = { x: 0, y: 0, z: 1 };
  let data, app, tool = null, turn = 0, ghost = null, history = [], status = null, active = false, W = 0, H = 0, dpr = 1;

  const world = (px, py) => [(px - cam.x) / cam.z, (py - cam.y) / cam.z];
  const cellAt = (px, py) => world(px, py).map(v => Math.floor(v / CELL));

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    draw();
  }

  function fit() {
    const cells = data.pieces.flatMap(p => TRACK.info(p).cells);
    let x0 = 0, x1 = GRID - 1, y0 = 0, y1 = GRID - 1;
    if (cells.length) {
      x0 = Math.min(...cells.map(c => c[0])) - 2; x1 = Math.max(...cells.map(c => c[0])) + 2;
      y0 = Math.min(...cells.map(c => c[1])) - 2; y1 = Math.max(...cells.map(c => c[1])) + 2;
    }
    // op een touchscreen moeten de vakken groot genoeg zijn om aan te tikken
    const min = matchMedia('(pointer: coarse)').matches ? 26 / CELL : 0.5;
    cam.z = Math.max(min, Math.min(3, Math.min(W / ((x1 - x0 + 1) * CELL), (H - 190) / ((y1 - y0 + 1) * CELL))));
    cam.x = W / 2 - (x0 + x1 + 1) / 2 * CELL * cam.z;
    cam.y = H / 2 - (y0 + y1 + 1) / 2 * CELL * cam.z;
  }

  function open(track, hooks) {
    data = track; app = hooks; active = true; tool = null; ghost = null; history = []; turn = 0;
    $('#editor').classList.remove('hide');
    resize(); fit(); changed(false);
  }
  function close() { active = false; $('#editor').classList.add('hide'); }

  function remember() {
    history.push(JSON.stringify({ pieces: data.pieces, deco: data.deco }));
    if (history.length > 80) history.shift();
  }
  function undo() {
    if (!history.length) return app.toast('Niets om terug te draaien');
    Object.assign(data, JSON.parse(history.pop()));
    changed();
  }

  function changed(store) {
    const result = TRACK.follow(data);
    status = { result, length: result.ok ? Math.round(TRACK.build(data).length) : 0 };
    if (store !== false) app.save();
    renderBar(); draw();
  }

  // welke plaatsing hoort bij de aangewezen cel?
  function candidate(cell) {
    if (!tool || tool.kind === 'remove' || tool.kind === 'paint') return null;
    if (tool.kind === 'deco') {
      const d = { t: tool.id, x: cell[0], y: cell[1] };
      const busy = TRACK.occupancy(data.pieces).has(cell.join()) || data.deco.some(o => o.x === d.x && o.y === d.y);
      const out = d.x < 0 || d.y < 0 || d.x >= GRID || d.y >= GRID;
      return { item: d, error: out ? 'Buiten het raster' : busy ? 'Hier staat al iets' : '' };
    }
    const { at, side } = status.result;
    if (at && side !== undefined && at[0] === cell[0] && at[1] === cell[1]) {
      const list = TRACK.joins(data, tool.id, at, side);
      if (list.length) return { item: list[turn % list.length], error: '', joined: true };
    }
    const item = { t: tool.id, x: cell[0], y: cell[1], r: turn % 4 };
    return { item, error: TRACK.fits(data, item) };
  }

  function act(cell) {
    const key = cell.join(), occupied = TRACK.occupancy(data.pieces).get(key), deco = data.deco.findIndex(d => d.x + ',' + d.y === key);
    if (!tool) return app.toast(occupied !== undefined ? PIECES[data.pieces[occupied].t].name : 'Kies eerst een onderdeel onderin beeld');
    if (tool.kind === 'remove') {
      if (occupied === undefined && deco < 0) return;
      remember();
      if (occupied !== undefined) data.pieces.splice(occupied, 1); else data.deco.splice(deco, 1);
      return changed();
    }
    if (tool.kind === 'paint') {
      const piece = data.pieces[occupied];
      if (!piece || !PIECES[piece.t].surface) return app.toast('Deze ondergrond kun je niet veranderen');
      remember();
      const kinds = Object.keys(SURFACES), next = kinds[(kinds.indexOf(piece.surf || 'asfalt') + 1) % kinds.length];
      if (next === 'asfalt') delete piece.surf; else piece.surf = next;
      app.toast(SURFACES[next].name);
      return changed();
    }
    const c = candidate(cell);
    if (c.error) return app.toast(c.error);
    remember();
    if (tool.kind === 'deco') data.deco.push(c.item); else data.pieces.push({ ...c.item });
    turn = tool.kind === 'piece' && c.joined ? 0 : turn;
    changed();
    // cursor meteen op het nieuwe uiteinde zetten
    ghost = c.joined && status.result.at ? status.result.at : null;
    draw();
  }

  function choose(kind, id) {
    const same = tool && tool.kind === kind && tool.id === id;
    tool = same ? null : { kind, id };
    turn = 0;
    if (tool && kind === 'piece' && !ghost && status.result.at && status.result.side !== undefined) ghost = status.result.at;
    renderBar(); draw();
  }

  function rotate() { turn++; draw(); }

  function renderBar() {
    const slot = (kind, id, icon, name, locked, price) => {
      const on = tool && tool.kind === kind && tool.id === id;
      return `<button class="slot ${on ? 'sel' : ''} ${locked ? 'locked' : ''}" data-a="${locked ? 'shop' : 'tool'}" data-kind="${kind}" data-id="${id || ''}" title="${name}">
        <span>${icon}</span><small>${locked ? '🔒 ' + price : name}</small></button>`;
    };
    let h = slot('remove', '', '🗑️', 'Slopen') + slot('paint', '', '🎨', 'Ondergrond');
    for (const [id, p] of Object.entries(PIECES)) h += slot('piece', id, p.icon, p.name, p.price && !app.owns('piece', id), p.price);
    for (const [id, d] of Object.entries(DECOR)) h += slot('deco', id, d.icon, d.name, !app.owns('deco', id), d.price);
    const bar = $('#bar'), scroll = bar.scrollLeft;
    bar.innerHTML = h;
    bar.scrollLeft = scroll;
    const place = $('#place');
    place.classList.toggle('hide', !tool);
    if (tool) {
      const text = tool.kind === 'remove' ? '🗑️ Tik op iets om het te slopen.' : tool.kind === 'paint' ? '🎨 Tik op een stuk weg: asfalt → gravel → ijs.'
        : tool.kind === 'deco' ? 'Tik op een leeg vak.' : 'Tik op de gele pijl om de baan te verlengen, of op een leeg vak.';
      place.innerHTML = `<div id="phint">${text}</div><div class="row">${tool.kind === 'piece' ? '<button data-a="place" class="go">✔ Plaats (Enter)</button><button data-a="rotate" class="alt">🔄 Draai (R)</button>' : ''}<button data-a="stop" class="no">✖ Stop</button></div>`;
    }
    const st = $('#estatus'), ok = status.result.ok;
    st.className = ok ? 'ok' : 'warn';
    st.textContent = ok ? `✔ Start en finish verbonden · ${status.length} m` : '⚠ ' + status.result.error;
  }

  // ===== tekenen =====
  function line(points, width, color, dash) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p[0], p[2]) : ctx.moveTo(p[0], p[2]));
    ctx.stroke(); ctx.setLineDash([]);
  }
  function icon(text, x, y, size) {
    ctx.font = size + 'px ' + EMOJI; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
    ctx.fillText(text, x, y);
  }
  function arrow(from, to, size, color) {
    ctx.save(); ctx.translate(to[0], to[2]); ctx.rotate(Math.atan2(to[2] - from[2], to[0] - from[0]));
    ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(-size, -size); ctx.lineTo(-size, size); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 0.6; ctx.stroke(); ctx.restore();
  }

  function drawPiece(p, level) {
    const def = PIECES[p.t], fr = TRACK.frame(p);
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    def.paths.forEach((path, index) => {
      const pts = [], n = 60;
      for (let i = 0; i <= n; i++) pts.push(fr.point(path(i / n)));
      const high = level * LEVEL + Math.max(...pts.map(q => q[1]));
      if (high > 1.5) line(pts.map(q => [q[0] + 2, q[1], q[2] + 3]), 12, '#0004');
      line(pts, 13, p.t === 'kom' ? '#d62828' : def.kind === 'tube' ? '#4d6275' : '#f4f4f0');
      line(pts, 10.4, def.kind === 'tube' ? '#8ea6bd' : SURFACES[p.surf || 'asfalt'].color);
      line(pts, 0.6, '#fff9', [3, 3]);
      const mid = pts[n / 2];
      if (def.kind === 'tunnel') line(pts, 12, '#3b3734cc');
      if (def.kind === 'tube') { line(pts.map(q => [q[0], 0, q[2]]), 10.4, '#fff3', [1.2, 5]); }
      if (p.t === 'helling' || p.t === 'brug') arrow(pts[n / 5 | 0], pts[n / 4 | 0], 3, '#fff');
      if (p.t === 'schans') line(pts.slice(21, 37), 12, '#1b1b1b', [2, 2]);
      if (p.t === 'start' || p.t === 'finish') {
        const a = pts[n / 2], f = TRACK.DIRS[p.r], r = TRACK.DIRS[(p.r + 1) % 4];
        for (let i = -4; i < 4; i++) for (let j = -1; j < 1; j++) {
          ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff';
          ctx.fillRect(a[0] + r[0] * (i + 0.5) * 1.3 + f[0] * (j + 0.5) * 1.3 - 0.65, a[2] + r[1] * (i + 0.5) * 1.3 + f[1] * (j + 0.5) * 1.3 - 0.65, 1.3, 1.3);
        }
        if (p.t === 'start') arrow(pts[n * 0.7 | 0], pts[n * 0.85 | 0], 3, '#ffe14d');
      }
      if (['looping', 'kurk', 'schans', 'brug', 'tunnel', 'start', 'finish'].includes(p.t) && !index) icon(def.icon, mid[0] + (p.t === 'start' || p.t === 'finish' ? 8 : 0), mid[2] - (p.t === 'start' || p.t === 'finish' ? 6 : 0), p.t === 'looping' || p.t === 'kurk' ? 16 : 9);
    });
    for (const [along, d] of def.blocks || []) {
      const q = fr.point({ x: d, y: 0, z: along });
      ctx.fillStyle = '#e8641b'; ctx.fillRect(q[0] - 1.6, q[2] - 1.6, 3.2, 3.2);
    }
    if (level > 0) {
      const q = fr.point(def.paths[0](0.5));
      ctx.font = 'bold 6px system-ui'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText('▲' + level, q[0] - 7, q[2] + 7);
    }
  }

  function draw() {
    if (!active || !status) return;
    const land = LANDS[data.land], S = GRID * CELL;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#1d3b24'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(cam.x, cam.y); ctx.scale(cam.z, cam.z);
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      ctx.fillStyle = (x + y) & 1 ? land.ground : land.ground2;
      ctx.fillRect(x * CELL, y * CELL, CELL + 0.3, CELL + 0.3);
    }
    ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]); ctx.strokeRect(0, 0, S, S); ctx.setLineDash([]);
    for (const d of data.deco) icon(DECOR[d.t].icon, (d.x + 0.5) * CELL, (d.y + 0.5) * CELL, 15);
    const levels = new Map(status.result.route.map(s => [s.i, s.level]));
    data.pieces.map((p, i) => [p, levels.get(i) || 0]).sort((a, b) => a[1] - b[1]).forEach(([p, level]) => drawPiece(p, level));
    const { at, side, ok } = status.result;
    if (!ok && at) {
      ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 1.5; ctx.strokeRect(at[0] * CELL + 1, at[1] * CELL + 1, CELL - 2, CELL - 2);
      if (side !== undefined) {
        const f = TRACK.DIRS[(side + 2) % 4], c = [(at[0] + 0.5) * CELL, 0, (at[1] + 0.5) * CELL];
        arrow([c[0] - f[0] * 8, 0, c[2] - f[1] * 8], [c[0] - f[0] * 2, 0, c[2] - f[1] * 2], 5, '#ffe14d');
      }
    }
    const c = ghost && candidate(ghost);
    if (c) {
      ctx.globalAlpha = 0.7;
      const cells = tool.kind === 'deco' ? [[c.item.x, c.item.y]] : TRACK.info(c.item).cells;
      ctx.fillStyle = c.error ? '#ff000077' : '#00ff0055';
      for (const [x, y] of cells) ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      if (tool.kind === 'deco') icon(DECOR[c.item.t].icon, (c.item.x + 0.5) * CELL, (c.item.y + 0.5) * CELL, 15);
      else drawPiece(c.item, 0);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // ===== invoer =====
  const pointers = new Map();
  let drag = null, pinch = 0;
  function zoom(factor, px, py) {
    const before = world(px, py);
    cam.z = Math.max(0.5, Math.min(8, cam.z * factor));
    cam.x = px - before[0] * cam.z; cam.y = py - before[1] * cam.z;
    draw();
  }
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
    else if (drag) drag.moved = true;
    pinch = 0;
  });
  cv.addEventListener('pointermove', e => {
    const old = pointers.get(e.pointerId);
    if (!old) {
      if (tool && e.pointerType === 'mouse') { ghost = cellAt(e.clientX, e.clientY); draw(); }
      return;
    }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoom(dist / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      pinch = dist;
      cam.x += (e.clientX - old[0]) / 2; cam.y += (e.clientY - old[1]) / 2;
    } else if (drag && (drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8)) {
      drag.moved = true;
      cam.x += e.clientX - old[0]; cam.y += e.clientY - old[1];
    }
    draw();
  });
  function release(e) {
    pointers.delete(e.pointerId); pinch = 0;
    if (e.type === 'pointerup' && drag && !drag.moved && !pointers.size) {
      const cell = cellAt(e.clientX, e.clientY);
      if (drag.button === 2) rotate();
      // op touchscreen eerst tonen, bij de tweede tik plaatsen
      else if (e.pointerType !== 'mouse' && tool && (tool.kind === 'piece' || tool.kind === 'deco') && !(ghost && ghost[0] === cell[0] && ghost[1] === cell[1])) { ghost = cell; draw(); }
      else { ghost = cell; act(cell); }
    }
    if (!pointers.size) drag = null;
  }
  cv.addEventListener('pointerup', release);
  cv.addEventListener('pointercancel', release);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });

  function key(e) {
    if (e.ctrlKey && e.code === 'KeyZ') { e.preventDefault(); return undo(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyR') rotate();
    else if (e.code === 'Escape') { tool = null; renderBar(); draw(); }
    else if (e.code === 'Enter' && ghost && tool) { e.preventDefault(); act(ghost); }
    else if (e.code.startsWith('Arrow')) {
      e.preventDefault();
      const dx = (e.code === 'ArrowRight') - (e.code === 'ArrowLeft'), dy = (e.code === 'ArrowDown') - (e.code === 'ArrowUp');
      if (tool) ghost = ghost ? [ghost[0] + dx, ghost[1] + dy] : [GRID / 2, GRID / 2];
      else { cam.x -= dx * 40; cam.y -= dy * 40; }
      draw();
    }
  }

  function command(action, el) {
    if (action === 'tool') choose(el.dataset.kind, el.dataset.id);
    else if (action === 'place') { if (ghost) act(ghost); else app.toast('Tik eerst op een vak'); }
    else if (action === 'rotate') rotate();
    else if (action === 'stop') { tool = null; renderBar(); draw(); }
    else if (action === 'undo') undo();
    else if (action === 'zin') zoom(1.3, W / 2, H / 2);
    else if (action === 'zout') zoom(1 / 1.3, W / 2, H / 2);
    else if (action === 'clear') { remember(); data.pieces = []; data.deco = []; changed(); app.toast('Leeg terrein. ↶ zet alles terug.'); }
    else return false;
    return true;
  }

  addEventListener('resize', () => { if (active) resize(); });
  return { open, close, key, command, refresh: () => changed(false), get active() { return active; }, get valid() { return status && status.result.ok; } };
})();
