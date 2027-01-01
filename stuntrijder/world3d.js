'use strict';
// Alle 3D-opbouw: lucht, grond, baan, decor, auto's en deeltjes.
const WORLD = (function () {
  const V = a => new THREE.Vector3(a[0], a[1], a[2]);
  const SIZE = GRID * CELL;
  const matCache = {};
  const mat = color => matCache[color] || (matCache[color] = new THREE.MeshLambertMaterial({ color }));

  // Gemini-texturen; zonder (bij openen als los bestand, of nog niet geladen) tekenen we ze zelf
  const IMAGES = {};
  if (location.protocol !== 'file:') for (const name of ['asfalt', 'gravel', 'ijs', 'gras', 'zand', 'beton', 'golfplaat', 'lucht_polder', 'lucht_duinen', 'lucht_haven']) {
    IMAGES[name] = new Image();
    IMAGES[name].src = 'textures/' + name + '.jpg';
  }
  const image = name => IMAGES[name] && IMAGES[name].complete && IMAGES[name].naturalWidth ? IMAGES[name] : null;

  // zonkleur, -sterkte en -richting plus de grondsoort per landschap
  const LIGHT = {
    polder: { ground: 'gras', sun: '#fff1d6', power: 0.66, fill: 0.62, dir: [-0.45, 0.72, -0.52] },
    duinen: { ground: 'zand', sun: '#ffd093', power: 0.78, fill: 0.56, dir: [-0.68, 0.46, -0.45] },
    haven: { ground: 'beton', sun: '#e8eef8', power: 0.46, fill: 0.72, dir: [0.4, 0.76, -0.5] }
  };

  let envMap = null;
  const shiny = (options, reflectivity, shininess) => new THREE.MeshPhongMaterial(Object.assign({
    specular: '#555555', shininess, envMap, combine: THREE.MixOperation, reflectivity: envMap ? reflectivity : 0
  }, options));

  const surfaceCache = {};
  function textured(name, color) {
    const key = name + color + !!image(name);
    if (!surfaceCache[key]) {
      const map = image(name) ? new THREE.Texture(image(name)) : null;
      if (map) map.needsUpdate = true;
      surfaceCache[key] = new THREE.MeshLambertMaterial({ color, map });
    }
    return surfaceCache[key];
  }

  function canvasTexture(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }

  function puff(g, x, y, rx, ry, color, alpha) {
    g.save(); g.translate(x, y); g.scale(rx, ry);
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    fill.addColorStop(0, `rgba(${color},${alpha})`); fill.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = fill; g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  function sky(land, landId) {
    const rgba = (hex, a) => `rgba(${new THREE.Color(hex).toArray().map(v => Math.round(v * 255)).join()},${a})`;
    const map = canvasTexture(2048, 1024, (g, w, h) => {
      const fill = g.createLinearGradient(0, 0, 0, h / 2), photo = image('lucht_' + landId);
      fill.addColorStop(0, land.top); fill.addColorStop(0.7, land.mid); fill.addColorStop(0.98, land.fog);
      g.fillStyle = land.fog; g.fillRect(0, 0, w, h);
      g.fillStyle = fill; g.fillRect(0, 0, w, h / 2);
      if (photo) {
        g.drawImage(photo, 0, 0, w, h / 2);
        // in de top en aan de horizon overvloeien, anders knijpt de bol het beeld samen
        const blend = g.createLinearGradient(0, 0, 0, h / 2);
        blend.addColorStop(0, rgba(land.top, 1)); blend.addColorStop(0.2, rgba(land.top, 1)); blend.addColorStop(0.55, rgba(land.top, 0));
        blend.addColorStop(0.8, rgba(land.fog, 0)); blend.addColorStop(0.99, rgba(land.fog, 1));
        g.fillStyle = blend; g.fillRect(0, 0, w, h / 2);
      } else for (let i = 0; i < land.clouds; i++) {
        const cx = Math.random() * w, cy = h * (0.16 + Math.random() * 0.27), size = 1.2 + Math.random() * 2;
        for (let k = 0; k < 14; k++) {
          const x = cx + (Math.random() - 0.5) * 110 * size, y = cy + (Math.random() - 0.5) * 18 * size;
          const rx = (14 + Math.random() * 28) * size;
          for (const shift of [-w, 0, w]) puff(g, x + shift, y, rx, rx * 0.4, '248,250,252', 0.34);
        }
      }
      // de zon staat waar het licht vandaan komt
      const [x, y, z] = TRACK.norm(LIGHT[landId].dir);
      const sx = ((Math.atan2(z, -x) / (2 * Math.PI) + 1) % 1) * w, sy = Math.acos(y) / Math.PI * h;
      puff(g, sx, sy, 150, 150, '255,238,190', 0.6);
      puff(g, sx, sy, 28, 28, '255,252,235', 1);
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 24),
      new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.renderOrder = -1; dome.frustumCulled = false;
    return dome;
  }

  // goedkope reflecties: de lucht met daaronder de grond, gespiegeld zodat de zon op zijn plek staat
  function environment(dome, land) {
    const map = canvasTexture(512, 256, (g, w, h) => {
      const source = dome.material.map.image;
      g.translate(w, 0); g.scale(-1, 1);
      g.drawImage(source, 0, 0, source.width, source.height / 2, 0, 0, w, h / 2);
      g.fillStyle = land.ground; g.fillRect(0, h / 2, w, h / 2);
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, h * 0.56, w, h);
    });
    map.mapping = THREE.EquirectangularReflectionMapping;
    return map;
  }

  function speckle(g, w, h, base, spread, count) {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < count; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * spread})` : `rgba(255,255,255,${Math.random() * spread})`;
      const s = 1 + Math.random() * 3;
      g.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  }

  // grote vlekken in wereldcoördinaten tegen zichtbaar herhalende tegels
  function noisy(material) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 vGround;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;');
      shader.fragmentShader = `varying vec2 vGround;
        float hashG(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float noiseG(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hashG(i), hashG(i + vec2(1.0, 0.0)), f.x), mix(hashG(i + vec2(0.0, 1.0)), hashG(i + vec2(1.0, 1.0)), f.x), f.y);
        }
      ` + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= 1.0 + (noiseG(vGround * 0.025) - 0.5) * 0.28 + (noiseG(vGround * 0.2) - 0.5) * 0.16;`);
    };
    return material;
  }

  // lint langs de baan; cross geeft per baanpunt de punten van de dwarsdoorsnede
  function ribbon(samples, from, to, cross, material, color) {
    const pos = [], uv = [], col = [], index = [], c = new THREE.Color();
    let width = 0;
    for (let i = from; i <= to; i++) {
      const m = samples[i], points = cross(m);
      width = points.length;
      points.forEach((p, j) => {
        const [side, up] = p;
        pos.push(m.p[0] + m.r[0] * side + m.u[0] * up, m.p[1] + m.r[1] * side + m.u[1] * up, m.p[2] + m.r[2] * side + m.u[2] * up);
        uv.push(j / (width - 1), m.s / 12);
        if (color) { c.set(color(m)); col.push(c.r, c.g, c.b); }
      });
      if (i > from) for (let j = 0; j < width - 1; j++) {
        const a = (i - from - 1) * width + j, b = a + width;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (color) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  function runs(samples, key) {
    const out = [];
    let from = 0;
    for (let i = 1; i <= samples.length; i++) {
      if (i < samples.length && key(samples[i]) === key(samples[from])) continue;
      out.push({ from, to: Math.min(i, samples.length - 1), key: key(samples[from]) });
      from = i;
    }
    return out;
  }

  function roadMaterials() {
    const make = (name, spread, lines) => canvasTexture(512, 512, (g, w, h) => {
      const photo = image(name);
      if (photo) for (let x = 0; x < w; x += 256) for (let y = 0; y < h; y += 256) g.drawImage(photo, x, y, 256, 256);
      else speckle(g, w, h, SURFACES[name].color, spread, 9000);
      if (lines) { g.fillStyle = '#f2f2ea'; g.fillRect(16, 0, 16, h); g.fillRect(w - 32, 0, 16, h); g.fillRect(w / 2 - 8, 0, 16, h / 2); }
    }, true);
    const side = THREE.DoubleSide;
    return {
      asfalt: shiny({ side, map: make('asfalt', 0.14, true), specular: '#2c2c2c' }, 0.05, 18),
      gravel: new THREE.MeshLambertMaterial({ side, map: make('gravel', 0.35) }),
      ijs: shiny({ side, map: make('ijs', 0.12), specular: '#aaaaaa' }, 0.38, 90)
    };
  }

  function box(w, h, d, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    return m;
  }
  function shape(geo, color, x, y, z) {
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    return m;
  }

  function decorModel(type) {
    const g = new THREE.Group(), add = (...m) => g.add(...m);
    if (type === 'boom') add(shape(new THREE.CylinderGeometry(0.4, 0.5, 3, 6), '#76502e', 0, 1.5), shape(new THREE.IcosahedronGeometry(2.6, 0), '#3f8f3a', 0, 4.6));
    if (type === 'den') add(shape(new THREE.CylinderGeometry(0.4, 0.5, 2, 6), '#6b4526', 0, 1), shape(new THREE.ConeGeometry(2.6, 4, 8), '#2c6b3f', 0, 3.6), shape(new THREE.ConeGeometry(1.9, 3, 8), '#327a47', 0, 5.6));
    if (type === 'tulpen') {
      const colors = ['#e8413c', '#f6c32c', '#d84fa0', '#f07b22', '#8c52c9'];
      for (let i = 0; i < 5; i++) add(box(2.2, 0.7, 17, colors[i], -7 + i * 3.5, 0.35, 0));
    }
    if (type === 'vlag') for (let i = -1; i <= 1; i++) add(box(0.2, 7, 0.2, '#e9ecef', i * 5, 3.5, 0), box(2.4, 1.4, 0.08, ['#d62828', '#1d4ed8', '#f4a300'][i + 1], i * 5 + 1.3, 6.2, 0));
    if (type === 'molen') {
      add(shape(new THREE.CylinderGeometry(2.6, 4.4, 12, 8), '#8d5a3b', 0, 6), shape(new THREE.ConeGeometry(3, 3, 8), '#3b3f45', 0, 13.5));
      const sails = new THREE.Group();
      for (let i = 0; i < 4; i++) { const arm = new THREE.Group(); arm.add(box(0.3, 9, 0.2, '#4a3526', 0, 4.5, 0), box(1.6, 6.5, 0.1, '#efe6d2', 0.9, 5.4, 0)); arm.rotation.z = i * Math.PI / 2; sails.add(arm); }
      sails.position.set(0, 11.5, 3.6); sails.name = 'sails'; add(sails);
    }
    if (type === 'vuurtoren') for (let i = 0; i < 6; i++) add(shape(new THREE.CylinderGeometry(2.8 - i * 0.25, 3.05 - i * 0.25, 3, 12), i % 2 ? '#c8332b' : '#f2f2ee', 0, 1.5 + i * 3));
    if (type === 'vuurtoren') add(shape(new THREE.CylinderGeometry(1.4, 1.4, 2, 10), '#ffe27a', 0, 19), shape(new THREE.ConeGeometry(2, 1.6, 10), '#2b2f36', 0, 20.8));
    if (type === 'tribune') {
      for (let i = 0; i < 4; i++) {
        add(box(13, 1 + i, 2, '#9aa3ad', 0, (1 + i) / 2, 3 - i * 2));
        for (let x = -6; x <= 6; x += 1.2) add(box(0.6, 0.8, 0.5, ['#e63946', '#ffd166', '#3a86ff', '#f1faee'][Math.random() * 4 | 0], x, 1.4 + i, 3 - i * 2));
      }
      add(box(14, 0.3, 9, '#37608f', 0, 7.5, 0), box(0.3, 7.5, 0.3, '#555b63', -6.8, 3.75, -4), box(0.3, 7.5, 0.3, '#555b63', 6.8, 3.75, -4));
    }
    if (type === 'container') {
      const colors = ['#b84a2e', '#2a67c4', '#2e7d32', '#c99a1a'];
      for (let i = 0; i < 5; i++) {
        const c = box(3.2, 3, 8, '#ffffff', (i % 3 - 1) * 3.4, 1.5 + (i > 2 ? 3 : 0), 0);
        c.material = textured('golfplaat', colors[Math.random() * 4 | 0]);
        add(c);
      }
    }
    if (type === 'kraan') add(box(1, 18, 1, '#e8b21e', -2.5, 9, 0), box(1, 18, 1, '#e8b21e', 2.5, 9, 0), box(6, 1.2, 1.2, '#e8b21e', 0, 18, 0), box(1.2, 1.2, 18, '#e8b21e', 0, 19, 5), box(0.15, 8, 0.15, '#333333', 0, 14.5, 12), box(3, 1.8, 3, '#c8332b', 0, 10, 12));
    return g;
  }

  function carModel(id, color, ghost) {
    const car = CARS[id], g = new THREE.Group(), body = new THREE.Group(), cockpit = new THREE.Group();
    const paint = color || car.color, low = id === 'sperwer' || id === 'komeet';
    const base = low ? 0.55 : 0.68;
    const shellShape = new THREE.Shape();
    shellShape.moveTo(-0.62, 2.1);
    shellShape.quadraticCurveTo(-0.94, 2.1, -0.98, 1.75);
    shellShape.lineTo(-1.02, -1.35);
    shellShape.quadraticCurveTo(-1.02, -2.02, -0.7, -2.1);
    shellShape.quadraticCurveTo(0, -2.2, 0.7, -2.1);
    shellShape.quadraticCurveTo(1.02, -2.02, 1.02, -1.35);
    shellShape.lineTo(0.98, 1.75);
    shellShape.quadraticCurveTo(0.94, 2.1, 0.62, 2.1);
    shellShape.quadraticCurveTo(0, 2.17, -0.62, 2.1);
    shellShape.closePath();
    const shell = new THREE.Mesh(new THREE.ExtrudeGeometry(shellShape, {
      depth: base * 0.8, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.06, bevelThickness: 0.05, curveSegments: 8
    }), mat(paint));
    shell.rotation.x = -Math.PI / 2;
    shell.position.y = 0.45;
    body.add(shell);

    const roof = id === 'mees' || id === 'das' ? 1.82 : low ? 1.5 : 1.58;
    const frontBase = id === 'mees' ? 0.55 : low ? 0.65 : 0.72;
    const frontTop = id === 'mees' ? 0.12 : low ? 0.25 : 0.24;
    const rearTop = id === 'mees' ? -0.95 : id === 'das' ? -0.72 : low ? -0.85 : -0.88;
    const rearBase = id === 'mees' ? -1.65 : id === 'das' ? -1.45 : low ? -1.15 : -1.35;
    const cabinWidth = low ? 1.58 : 1.72;
    const cabinShape = new THREE.Shape();
    cabinShape.moveTo(rearBase, 1.0);
    cabinShape.lineTo(frontBase, 1.0);
    cabinShape.lineTo(frontTop, roof - 0.15);
    cabinShape.quadraticCurveTo(frontTop + 0.12, roof, frontTop + 0.3, roof);
    cabinShape.lineTo(rearTop, roof);
    cabinShape.quadraticCurveTo(rearTop - 0.15, roof, rearBase, 1.0);
    cabinShape.closePath();
    const cabin = new THREE.Mesh(new THREE.ExtrudeGeometry(cabinShape, {
      depth: cabinWidth, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.035, bevelThickness: 0.035, curveSegments: 6
    }), mat(paint));
    cabin.rotation.y = Math.PI / 2;
    cabin.position.x = -cabinWidth / 2;
    body.add(cabin);

    const windowMaterial = shiny({ color: '#1b303a', specular: '#b8d5e2', side: THREE.DoubleSide }, 0.48, 120);
    const addSideWindow = (points, side) => {
      const shape = new THREE.Shape();
      shape.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
      shape.closePath();
      const pane = new THREE.Mesh(new THREE.ShapeGeometry(shape), windowMaterial);
      pane.rotation.y = Math.PI / 2;
      pane.position.x = side * (cabinWidth / 2 + 0.04);
      body.add(pane);
    };
    for (const side of [-1, 1]) {
      addSideWindow([[frontBase - 0.1, 1.08], [frontTop + 0.1, roof - 0.12], [-0.12, roof - 0.12], [-0.12, 1.08]], side);
      addSideWindow([[-0.24, 1.08], [-0.24, roof - 0.12], [rearTop + 0.12, roof - 0.12], [rearBase + 0.15, 1.08]], side);
    }
    const glassHeight = roof - 1.1;
    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(cabinWidth * 0.82, glassHeight), windowMaterial);
    windshield.rotation.x = Math.atan2(frontBase - frontTop, glassHeight);
    windshield.position.set(0, 1.1 + glassHeight / 2, -(frontBase + frontTop) / 2);
    const rearWindow = new THREE.Mesh(new THREE.PlaneGeometry(cabinWidth * 0.76, glassHeight * 0.8), windowMaterial);
    rearWindow.rotation.x = Math.atan2(rearBase - rearTop, glassHeight * 0.8);
    rearWindow.position.set(0, 1.1 + glassHeight * 0.4, -(rearBase + rearTop) / 2);
    body.add(windshield, rearWindow);

    if (id === 'valk') body.add(box(1.6, 0.1, 0.5, paint, 0, 1.3, 2),
      box(0.12, 0.45, 0.3, '#111418', -0.8, 1.15, 2), box(0.12, 0.45, 0.3, '#111418', 0.8, 1.15, 2));
    if (id === 'das') body.add(box(1.6, 0.18, 0.4, '#f2f2ee', 0, 1.9, -0.5), box(1.9, 0.12, 0.6, '#f2f2ee', 0, 1.85, 1.6));
    if (id === 'mees') body.add(box(0.1, 0.42, 0.12, '#252a30', 0, 1.25, 0.18));
    if (id === 'sperwer' || id === 'komeet') body.add(box(1.55, 0.1, 0.3, paint, 0, 1.38, 1.72),
      box(0.12, 0.28, 0.12, '#252a30', -0.62, 1.24, 1.72), box(0.12, 0.28, 0.12, '#252a30', 0.62, 1.24, 1.72));
    if (id === 'komeet') body.add(box(0.35, 0.05, 4.22, '#ffe14d', 0, 1.0, 0));
    body.add(
      box(1.6, 0.2, 0.12, '#20262c', 0, 0.62, -2.12),
      box(0.62, 0.2, 0.12, '#fff6c2', -0.62, 0.9, -2.12), box(0.62, 0.2, 0.12, '#fff6c2', 0.62, 0.9, -2.12),
      box(0.9, 0.12, 0.08, '#181c21', 0, 0.78, -2.19),
      box(1.6, 0.18, 0.12, '#252a30', 0, 0.58, 2.12),
      box(0.58, 0.2, 0.12, '#ff3945', -0.65, 0.88, 2.12), box(0.58, 0.2, 0.12, '#ff3945', 0.65, 0.88, 2.12),
      box(0.12, 0.22, 1.45, id === 'komeet' ? '#ffe14d' : '#20262c', -1.02, 0.58, 0.15),
      box(0.12, 0.22, 1.45, id === 'komeet' ? '#ffe14d' : '#20262c', 1.02, 0.58, 0.15),
      box(0.12, 0.12, 0.35, paint, -1.03, 1.22, -0.35), box(0.12, 0.12, 0.35, paint, 1.03, 1.22, -0.35),
      box(0.16, 0.1, 0.32, '#dce9ef', -0.91, 1.3, -0.3), box(0.16, 0.1, 0.32, '#dce9ef', 0.91, 1.3, -0.3)
    );
    const wheels = [], tire = new THREE.CylinderGeometry(0.46, 0.46, 0.42, 20);
    for (const [x, z] of [[-1.02, -1.35], [1.02, -1.35], [-1.02, 1.35], [1.02, 1.35]]) {
      const pivot = new THREE.Group(), wheel = new THREE.Group();
      const a = shape(tire, '#171a1f'), disc = shape(new THREE.CylinderGeometry(0.3, 0.3, 0.44, 16), '#343b43');
      a.rotation.z = disc.rotation.z = Math.PI / 2;
      wheel.add(a, disc);
      for (const side of [-1, 1]) {
        const rim = shape(new THREE.CylinderGeometry(0.25, 0.25, 0.035, 16), '#c9ced6');
        rim.rotation.z = Math.PI / 2;
        rim.position.x = side * 0.23;
        wheel.add(rim);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.035, 6, 20), mat('#e0e5e9'));
        ring.rotation.y = Math.PI / 2;
        ring.position.x = side * 0.25;
        wheel.add(ring);
        for (let spoke = 0; spoke < 5; spoke++) {
          const angle = spoke * Math.PI * 2 / 5;
          const arm = box(0.045, 0.055, 0.2, '#e0e5e9', side * 0.255, Math.sin(angle) * 0.12, Math.cos(angle) * 0.12);
          arm.rotation.x = angle;
          wheel.add(arm);
        }
        const cap = shape(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12), paint);
        cap.rotation.z = Math.PI / 2;
        cap.position.x = side * 0.27;
        wheel.add(cap);
      }
      pivot.add(wheel); pivot.position.set(x, 0.46, z); g.add(pivot);
      wheels.push({ pivot, wheel, front: z < 0 });
    }
    // zicht vanaf de bestuurdersstoel: motorkap, dashboard, stuur en raamstijlen
    const steer = new THREE.Group();
    steer.add(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 24), mat('#15171a')), box(0.38, 0.035, 0.02, '#c9ced6'));
    steer.position.set(-0.4, 1.13, -0.42);
    cockpit.add(box(1.9, 0.08, 1.5, paint, 0, 0.93, -1.45), box(2, 0.3, 0.3, '#1d2126', 0, 0.98, -0.62), box(0.09, 1, 0.09, '#1d2126', -0.98, 1.5, -0.65), box(0.09, 1, 0.09, '#1d2126', 0.98, 1.5, -0.65), box(2.05, 0.09, 0.12, '#1d2126', 0, 1.98, -0.55), steer);
    cockpit.visible = false;
    cockpit.traverse(o => { o.castShadow = false; });
    g.add(body, cockpit);
    // glanzende lak, spiegelende ruiten en chroom
    const paintwork = shiny({ color: paint }, 0.32, 85), glass = shiny({ color: '#22303c', specular: '#aaaaaa' }, 0.55, 120), chrome = shiny({ color: '#c9ced6', specular: '#cccccc' }, 0.6, 90);
    g.traverse(o => {
      if (!o.isMesh) return;
      if (o.material === mat(paint)) o.material = paintwork;
      else if (o.material === mat('#22303c') || o.material === mat('#1b2630')) o.material = glass;
      else if (o.material === mat('#c9ced6')) o.material = chrome;
      o.receiveShadow = true;
    });
    if (ghost) g.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.42; o.material.depthWrite = false; o.castShadow = false;
    });
    return { root: g, body, cockpit, wheels, steer };
  }

  const basis = new THREE.Matrix4();
  function orient(object, pos, fwd, up) {
    const f = V(fwd).normalize(), u = V(up).normalize(), r = new THREE.Vector3().crossVectors(f, u).normalize();
    u.crossVectors(r, f);
    object.position.set(pos[0], pos[1], pos[2]);
    object.quaternion.setFromRotationMatrix(basis.makeBasis(r, u, f.negate()));
  }

  function particleSystem(scene, count, size, opacity) {
    const pos = new Float32Array(count * 3).fill(-999), col = new Float32Array(count * 3), vel = [], life = new Float32Array(count);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const map = canvasTexture(32, 32, g => puff(g, 16, 16, 16, 16, '255,255,255', 1));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ map, size, vertexColors: true, transparent: true, opacity, depthWrite: false }));
    points.frustumCulled = false;
    scene.add(points);
    let next = 0;
    const color = new THREE.Color();
    return {
      emit(p, v, hex, seconds) {
        const i = next; next = (next + 1) % count;
        pos.set(p, i * 3); vel[i] = v; life[i] = seconds;
        color.set(hex).toArray(col, i * 3);
        geo.attributes.color.needsUpdate = true;
      },
      update(dt) {
        for (let i = 0; i < count; i++) {
          if (life[i] <= 0) continue;
          life[i] -= dt;
          for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i][k] * dt;
          if (life[i] <= 0) pos[i * 3 + 1] = -999;
        }
        geo.attributes.position.needsUpdate = true;
      }
    };
  }

  // zwevend stof rond de camera
  function ambient(scene, land, count) {
    const R = 40, pos = new Float32Array(count * 3), col = new Float32Array(count * 3), color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos.set([Math.random() * R * 2, Math.random() * 14, Math.random() * R * 2], i * 3);
      color.set(land.dust[i % land.dust.length]).toArray(col, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false }));
    points.frustumCulled = false;
    scene.add(points);
    const wrap = (v, c) => c + ((((v - c + R) % (R * 2)) + R * 2) % (R * 2)) - R;
    return (dt, time, camera) => {
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        pos[j] = wrap(pos[j] + (1.6 + Math.sin(time + i)) * dt, camera.position.x);
        pos[j + 1] = (pos[j + 1] + Math.sin(time * 1.7 + i) * dt * 0.6 + 14) % 14;
        pos[j + 2] = wrap(pos[j + 2] + Math.cos(time * 0.8 + i) * dt, camera.position.z);
      }
      geo.attributes.position.needsUpdate = true;
    };
  }

  function scenery(group, landId, coarse) {
    const count = coarse ? 120 : 280, dummy = new THREE.Object3D();
    const spot = () => {
      for (;;) {
        const x = -220 + Math.random() * (SIZE + 440), z = -220 + Math.random() * (SIZE + 440);
        if (x < -15 || z < -15 || x > SIZE + 15 || z > SIZE + 15) return [x, z];
      }
    };
    const scatter = (geo, color, n, place, material) => {
      const mesh = new THREE.InstancedMesh(geo, material || mat(color), n);
      for (let i = 0; i < n; i++) { place(dummy, i); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
      mesh.castShadow = !coarse;
      group.add(mesh);
    };
    const spots = Array.from({ length: count }, spot);
    const at = (y, scale) => (o, i) => { const s = scale ? scale(i) : 1; o.position.set(spots[i][0], y * s, spots[i][1]); o.scale.setScalar(s); o.rotation.set(0, i, 0); };
    const size = i => 0.7 + (i * 37 % 10) / 10;
    if (landId === 'polder') {
      scatter(new THREE.CylinderGeometry(0.4, 0.5, 3, 5), '#76502e', count, at(1.5, size));
      scatter(new THREE.IcosahedronGeometry(2.6, 0), '#438c3b', count, at(4.6, size));
    } else if (landId === 'duinen') {
      scatter(new THREE.SphereGeometry(9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d3bc7e', count, (o, i) => { o.position.set(spots[i][0], -0.3, spots[i][1]); o.scale.set(size(i) * 1.4, size(i) * 0.5, size(i)); o.rotation.set(0, i, 0); });
      scatter(new THREE.ConeGeometry(0.7, 1.5, 5), '#7d8f48', count, (o, i) => { o.position.set(spots[i][0] + 11, 0.7, spots[i][1] + 6); o.scale.setScalar(size(i)); });
    } else {
      const colors = ['#b84a2e', '#2a67c4', '#2e7d32', '#c99a1a'];
      for (let c = 0; c < 4; c++) scatter(new THREE.BoxGeometry(3.2, 3, 8), colors[c], count / 4, (o, i) => { const p = spots[i * 4 + c]; o.position.set(p[0], 1.5 + (i % 3 === 0 ? 3 : 0), p[1]); o.rotation.set(0, (i % 2) * Math.PI / 2, 0);       o.scale.setScalar(1); }, textured('golfplaat', colors[c]));
            const ripples = canvasTexture(256, 256, (g, w, h) => {
              if (image('ijs')) g.drawImage(image('ijs'), 0, 0, w, h); else speckle(g, w, h, '#cfe8f4', 0.18, 2500);
            }, true);
            ripples.repeat.set(110, 34);
            const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 900), shiny({ color: '#3d6f8c', map: ripples, specular: '#999999' }, 0.45, 100));
      water.rotation.x = -Math.PI / 2; water.position.set(SIZE / 2, 0.1, -700);
      group.add(water);
            return ripples;
    }
          return null;
  }

  function gantry(m, text) {
    const g = new THREE.Group();
    g.add(box(0.5, 7, 0.5, '#e9ecef', -7, 3.5), box(0.5, 7, 0.5, '#e9ecef', 7, 3.5));
    const map = canvasTexture(512, 64, (c, w, h) => {
      c.fillStyle = '#17232b'; c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) if ((x / 16 + y / 16) % 2 === 0 && (x < 96 || x >= w - 96)) { c.fillStyle = '#fff'; c.fillRect(x, y, 16, 16); }
      c.fillStyle = '#ffe14d'; c.font = 'bold 48px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 3);
    });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.8, 0.3), [mat('#17232b'), mat('#17232b'), mat('#17232b'), mat('#17232b'), new THREE.MeshBasicMaterial({ map }), new THREE.MeshBasicMaterial({ map })]);
    banner.position.y = 6.4;
    g.add(banner);
    orient(g, m.p, m.t, [0, 1, 0]);
    return g;
  }

  function build(scene, data, track, coarse) {
    const land = LANDS[data.land], light = LIGHT[data.land], group = new THREE.Group(), list = track.samples;
    scene.add(group);
    scene.fog = new THREE.Fog(land.fog, 220, 800);
    const dome = sky(land, data.land);
    scene.add(dome);
    envMap = environment(dome, land);
    const roads = roadMaterials();
    const ground = noisy(new THREE.MeshLambertMaterial({
      map: canvasTexture(512, 512, (g, w, h) => {
        if (image(light.ground)) return g.drawImage(image(light.ground), 0, 0, w, h);
        speckle(g, w, h, land.ground, 0.12, 20000);
        for (let i = 0; i < 60; i++) puff(g, Math.random() * w, Math.random() * h, 44, 44, new THREE.Color(land.ground2).toArray().map(v => v * 255 | 0).join(), 0.5);
      }, true)
    }));
    // loopings, bruggen en hellingen werpen een schaduw; vlakke weg niet nodig
    const raised = run => list.slice(run.from, run.to + 1).some(m => m.p[1] > 1.2);
    const concrete = color => {
      const map = image('beton') ? canvasTexture(256, 256, (g, w, h) => g.drawImage(image('beton'), 0, 0, w, h), true) : null;
      if (map) map.repeat.set(3, 1);
      return new THREE.MeshLambertMaterial({ vertexColors: !color, color: color || '#ffffff', map, side: THREE.DoubleSide });
    };
    ground.map.repeat.set(160, 160);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), ground);
    floor.rotation.x = -Math.PI / 2; floor.position.set(SIZE / 2, -0.06, SIZE / 2); floor.receiveShadow = true;
    group.add(floor);

    for (const run of runs(list, m => m.kind === 'gap' ? 'gap' : m.kind === 'tube' ? 'tube' : m.surf)) {
      if (run.key === 'gap') continue;
      if (run.key === 'tube') {
        const arc = [];
        for (let i = -12; i <= 12; i++) { const a = i / 12 * 1.85; arc.push([6.2 * Math.sin(a), 6.2 * (1 - Math.cos(a)) - 0.2]); }
        const tube = ribbon(list, run.from, run.to, () => arc, shiny({ vertexColors: true, side: THREE.DoubleSide, specular: '#888888' }, 0.25, 60), m => Math.floor(m.s / 4) % 2 ? '#7a8a99' : '#66778a');
        tube.castShadow = true;
        group.add(tube);
        continue;
      }
      const road = ribbon(list, run.from, run.to, m => [[-m.w, 0], [m.w, 0]], roads[run.key]);
      road.castShadow = raised(run);
      group.add(road);
      const kerb = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      const stripes = m => m.kind === 'loop' || m.kind === 'cork' ? (Math.floor(m.s / 2.5) % 2 ? '#ffd166' : '#22252a') : (Math.floor(m.s / 2.5) % 2 ? '#d62828' : '#f4f4f0');
      group.add(ribbon(list, run.from, run.to, m => [[-m.w - 0.6, 0.12], [-m.w, 0.03]], kerb, stripes));
      group.add(ribbon(list, run.from, run.to, m => [[m.w, 0.03], [m.w + 0.6, 0.12]], kerb, stripes));
    }
    for (const run of runs(list, m => m.kind === 'tunnel')) {
      if (!run.key) continue;
      const arc = [];
      for (let i = -10; i <= 10; i++) { const a = i / 10 * Math.PI / 2; arc.push([6.6 * Math.sin(a), 5.8 * Math.cos(a)]); }
      const vault = ribbon(list, run.from, run.to, () => arc, concrete(), m => Math.floor(m.s / 8) % 2 ? '#bcb6ae' : '#a29d96');
      vault.castShadow = true;
      // de lampen verlichten het gewelf; anders is de binnenkant bijna zwart
      vault.material.emissive.set('#55504a');
      vault.material.emissiveMap = vault.material.map;
      group.add(vault);
      for (let i = run.from; i <= run.to; i += 8) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(2, 0.15, 0.6), new THREE.MeshBasicMaterial({ color: '#fff3b0' }));
        orient(lamp, TRACK.add(list[i].p, [0, 5.6, 0]), list[i].t, [0, 1, 0]);
        group.add(lamp);
      }
    }
    // pijlers onder verhoogde stukken, behalve waar eronder een weg loopt
    let last = -99;
    const pillar = concrete('#d5d8dc');
    for (const m of list) {
      if (m.s - last < 9 || m.p[1] < 1.4 || m.u[1] < 0.75 || m.kind === 'gap') continue;
      if (track.near(m.p[0], m.p[2]).some(i => list[i].p[1] < m.p[1] - 3 && Math.hypot(list[i].p[0] - m.p[0], list[i].p[2] - m.p[2]) < 7)) continue;
      last = m.s;
      const post = box(1.2, m.p[1] - 0.2, 1.2, '#8b9199', m.p[0], (m.p[1] - 0.2) / 2, m.p[2]);
      post.material = pillar;
      group.add(post);
    }
    for (const b of track.blocks) {
      const m = track.at(b.s), g = new THREE.Group();
      g.add(box(2.6, 0.5, 1.4, '#f4f4f0', 0, 0.25), box(2.4, 0.5, 1.2, '#e8641b', 0, 0.75), box(2.2, 0.5, 1, '#f4f4f0', 0, 1.25));
      orient(g, TRACK.add(m.p, TRACK.mul(m.r, b.d)), m.t, m.u);
      group.add(g);
    }
    group.add(gantry(track.at(track.startS + 5), 'START'), gantry(track.at(track.finishS), 'FINISH'));

    const spinners = [];
    for (const d of data.deco) {
      const model = decorModel(d.t);
      model.position.set((d.x + 0.5) * CELL, 0, (d.y + 0.5) * CELL);
      group.add(model);
      const sails = model.getObjectByName('sails');
      if (sails) spinners.push(sails);
    }
    const water = scenery(group, data.land, coarse);

    const hemi = new THREE.HemisphereLight('#eef6ff', land.ground, light.fill), sun = new THREE.DirectionalLight(light.sun, light.power);
    const sunDir = TRACK.norm(light.dir);
    if (!coarse) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 400 });
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.05;
      sun.shadow.radius = 3;
    }
    scene.add(hemi, sun, sun.target);
    const drift = ambient(scene, land, coarse ? 90 : 320);
    const spray = particleSystem(scene, coarse ? 90 : 280, 1.3, 0.55);
    const blobMap = canvasTexture(64, 64, g => puff(g, 32, 32, 32, 32, '0,0,0', 1));

    // zachte vlek onder een auto als er geen echte schaduwen zijn
    function blob() {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.6), new THREE.MeshBasicMaterial({ map: blobMap, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      m.geometry.rotateX(-Math.PI / 2);
      scene.add(m);
      return m;
    }
    // zonder echte schaduwen ook een vlek onder de decoratie
    if (coarse) for (const d of data.deco) {
      if (!DECOR[d.t].radius) continue;
      const m = blob();
      m.scale.set(DECOR[d.t].radius * 1.1, 1, DECOR[d.t].radius * 0.75);
      m.position.set((d.x + 0.5) * CELL, 0.03, (d.y + 0.5) * CELL);
    }

    function update(dt, time, camera, focus) {
      dome.position.copy(camera.position);
      drift(dt, time, camera);
      spray.update(dt);
      for (const s of spinners) s.rotation.z += dt * 0.9;
      if (water) water.offset.set(time * 0.04, time * 0.025);
      sun.position.set(focus[0] + sunDir[0] * 160, focus[1] + sunDir[1] * 160, focus[2] + sunDir[2] * 160);
      sun.target.position.set(focus[0], focus[1], focus[2]);
    }
    return { update, spray, blob };
  }

  function dispose(scene) {
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) { if (m.map) m.map.dispose(); }
    });
    if (envMap) envMap.dispose();
    envMap = null;
  }

  const thumbs = {};
  function thumbnail(id) {
    if (thumbs[id]) return thumbs[id];
    const renderer = thumbnail.renderer || (thumbnail.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
    renderer.setSize(240, 150, false);
    const previousEnvMap = envMap;
    let previewEnvMap = null;
    if (!envMap) {
      const dome = sky(LANDS.polder, 'polder');
      previewEnvMap = environment(dome, LANDS.polder);
      envMap = previewEnvMap;
      dome.geometry.dispose();
      dome.material.map.dispose();
      dome.material.dispose();
    }
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1.6, 0.1, 50), model = carModel(id);
    const sun = new THREE.DirectionalLight('#ffffff', 0.7);
    sun.position.set(-2, 5, -3);
    scene.add(new THREE.HemisphereLight('#ffffff', '#445566', 0.8), sun, model.root);
    camera.position.set(-6.2, 3.6, -7); camera.lookAt(0, 0.7, 0);
    renderer.render(scene, camera);
    if (previewEnvMap) {
      envMap = previousEnvMap;
      previewEnvMap.dispose();
    }
    return thumbs[id] = renderer.domElement.toDataURL();
  }

  return { build, carModel, orient, dispose, thumbnail };
})();
