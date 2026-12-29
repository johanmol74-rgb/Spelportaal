'use strict';
// 3D-tanks uit losse onderdelen. Vooruit is -Z.
const MODELS = (function () {
  const matCache = {};
  const mat = (color, extra) => {
    const key = color + JSON.stringify(extra || '');
    return matCache[key] || (matCache[key] = new THREE.MeshLambertMaterial(Object.assign({ color }, extra)));
  };
  const shade = (hex, f) => new THREE.Color(hex).multiplyScalar(f).getHex();

  function add(parent, geo, material, x, y, z) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // zijprofiel [vooruit, hoogte] uitgerekt over de breedte, zodat schuine pantserplaten ontstaan
  function prism(points, width) {
    const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1])));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(Math.PI / 2);
    return geo;
  }

  function hull(id) {
    const t = TANKS[id], h = t.hull, g = new THREE.Group();
    const paint = mat(t.color), dark = mat(shade(t.color, 0.62)), track = mat(0x26241f), wheel = mat(shade(t.color, 0.8));
    const L = h.len / 2, W = h.wid / 2, base = 0.7, top = base + h.hei;
    add(g, prism([[-L * 0.95, base], [L * 0.8, base], [L, base + h.hei * 0.55], [L * 0.55, top], [-L, top], [-L, base + h.hei * 0.5]], h.wid - 1.1), paint);
    for (const side of [-1, 1]) {
      const x = side * (W - 0.32);
      add(g, prism([[-L + 0.3, 0], [L - 0.5, 0], [L + 0.1, 0.55], [L - 0.4, 1.05], [-L + 0.3, 1.05], [-L - 0.05, 0.6]], 0.62), track, x);
      add(g, new THREE.BoxGeometry(0.75, 0.1, h.len * 0.98), dark, x, 1.14, 0);
      const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12); geo.rotateZ(Math.PI / 2);
      for (let i = 0; i < h.wheels; i++) {
        const z = -L + 0.65 + i * (h.len - 1.3) / (h.wheels - 1);
        add(g, geo, wheel, side * (W + 0.02), 0.45, z);
      }
      add(g, new THREE.BoxGeometry(0.35, 0.18, 0.1), mat(0xffedb0, { emissive: 0x554400 }), side * (W - 1), base + h.hei * 0.6, -L * 0.92);
    }
    add(g, new THREE.BoxGeometry(h.wid * 0.5, 0.12, h.len * 0.22), dark, 0, top + 0.06, L * 0.68);
    for (const side of [-1, 1]) add(g, new THREE.CylinderGeometry(0.12, 0.12, 0.5, 8), track, side * (W - 0.85), top + 0.1, L * 0.95).rotation.x = Math.PI / 2;
    return g;
  }

  function turret(id) {
    const t = TANKS[id], s = t.turret, g = new THREE.Group();
    const paint = mat(shade(t.color, 1.08)), dark = mat(shade(t.color, 0.62));
    const W = s.wid / 2, L = s.len / 2, H = s.hei;
    add(g, new THREE.CylinderGeometry(Math.min(W, L) * 0.85, Math.min(W, L) * 0.85, 0.18, 20), dark, 0, 0.09, 0);
    if (s.shape === 'rond') {
      const geo = new THREE.CylinderGeometry(0.72, 1, H, 20); geo.scale(W, 1, L);
      add(g, geo, paint, 0, H / 2 + 0.1, 0);
    } else if (s.shape === 'wig') {
      add(g, prism([[-L, 0.1], [L * 0.75, 0.1], [L, H * 0.45], [L * 0.45, H + 0.1], [-L, H + 0.1]], s.wid * 0.85), paint);
    } else {
      add(g, prism([[-L, 0.25], [-L * 0.55, 0.1], [L * 0.6, 0.1], [L, H * 0.55], [L * 0.5, H + 0.1], [-L, H + 0.1]], s.wid), paint);
      for (const side of [-1, 1]) add(g, new THREE.BoxGeometry(0.1, H * 0.6, s.len * 0.6), dark, side * (W + 0.04), H * 0.6, L * 0.25);
    }
    add(g, new THREE.CylinderGeometry(0.42, 0.46, 0.28, 14), dark, -W * 0.35, H + 0.22, L * 0.2);
    add(g, new THREE.CylinderGeometry(0.02, 0.02, 1.8, 5), mat(0x222222), W * 0.55, H + 0.95, L * 0.65);
    add(g, new THREE.BoxGeometry(0.22, 0.2, 0.35), mat(0x1c2730), W * 0.3, H + 0.2, -L * 0.15);
    return g;
  }

  // de oorsprong is het scharnierpunt van de loop
  function barrel(id) {
    const t = TANKS[id], b = t.barrel, g = new THREE.Group();
    const paint = mat(shade(t.color, 0.9)), dark = mat(0x2b2b27);
    const tube = (r1, r2, len, z, material) => {
      const geo = new THREE.CylinderGeometry(r1, r2, len, 12); geo.rotateX(-Math.PI / 2);
      add(g, geo, material, 0, 0, z);
    };
    add(g, new THREE.BoxGeometry(b.cal * 5, b.cal * 4, 0.5), paint, 0, 0, -0.15);
    tube(b.cal, b.cal * 1.25, b.len, -b.len / 2, paint);
    tube(b.cal * 1.45, b.cal * 1.45, b.len * 0.2, -b.len * 0.45, paint);
    if (b.brake) tube(b.cal * 1.7, b.cal * 1.7, 0.45, -b.len + 0.2, dark);
    tube(b.cal * 0.65, b.cal * 0.65, 0.04, -b.len - 0.01, dark);
    return g;
  }

  function tank(build) {
    const root = new THREE.Group(), body = hull(build.hull), tur = turret(build.turret), gun = barrel(build.barrel);
    const h = TANKS[build.hull].hull, s = TANKS[build.turret].turret, b = TANKS[build.barrel].barrel;
    const ringY = 0.7 + h.hei, ringZ = -h.len * 0.03, gunY = s.hei * 0.55 + 0.1, gunZ = -s.len / 2 * 0.72;
    tur.position.set(0, ringY, ringZ);
    gun.position.set(0, gunY, gunZ);
    tur.add(gun);
    root.add(body, tur);
    return { root, body, turret: tur, gun, ringZ, gunY: ringY + gunY, gunZ: -gunZ, muzzle: b.len, height: ringY + s.hei + 0.3, len: h.len, wid: h.wid };
  }

  return { tank, hull, turret, barrel, add, mat };
})();
