'use strict';
// Goedkope sfeer: lucht met wolken, vlekschaduwen, zwevende deeltjes en grondruis.
const SFEER = (function () {
  const LOOK = {
    woestijn: { top: '#4f8fd0', mid: '#a9c6da', cloud: '255,244,226', clouds: 16, glow: '255,226,160', shade: 0.3 },
    stad: { top: '#5d7487', mid: '#8aa2ac', cloud: '214,222,226', clouds: 46, glow: '235,240,225', shade: 0.42 }
  };

  function texture(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function puff(g, x, y, rx, ry, color, alpha) {
    g.save(); g.translate(x, y); g.scale(rx, ry);
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    fill.addColorStop(0, `rgba(${color},${alpha})`); fill.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = fill; g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  function sky(look, horizon) {
    const map = texture(1024, 512, (g, w, h) => {
      const fill = g.createLinearGradient(0, 0, 0, h / 2);
      fill.addColorStop(0, look.top); fill.addColorStop(0.65, look.mid); fill.addColorStop(0.97, horizon);
      g.fillStyle = horizon; g.fillRect(0, 0, w, h);
      g.fillStyle = fill; g.fillRect(0, 0, w, h / 2);
      // zelfde richting als het zonlicht in de wereld
      puff(g, w * 0.406, h * 0.17, 90, 90, look.glow, 0.75);
      puff(g, w * 0.406, h * 0.17, 16, 16, '255,252,235', 1);
      for (let i = 0; i < look.clouds; i++) {
        const cx = Math.random() * w, cy = h * (0.16 + Math.random() * 0.27), size = 0.6 + Math.random();
        for (let k = 0; k < 14; k++) {
          const x = cx + (Math.random() - 0.5) * 110 * size, y = cy + (Math.random() - 0.5) * 18 * size;
          const rx = (14 + Math.random() * 28) * size, ry = rx * 0.4;
          // dubbel tekenen over de naad zodat de lucht rondom doorloopt
          for (const shift of [-w, 0, w]) puff(g, x + shift, y, rx, ry, look.cloud, 0.34);
        }
      }
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 24),
      new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.renderOrder = -1; dome.frustumCulled = false;
    return dome;
  }

  function flat(map, w, d, opacity) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2;
    return m;
  }
  const blobMap = () => texture(64, 64, g => puff(g, 32, 32, 32, 32, '0,0,0', 1));

  // vlekschaduw voor apparaten zonder echte schaduwen
  function blob(model) {
    const m = flat(blobMap(), model.wid * 1.9, model.len * 1.5, 0.75);
    m.position.y = 0.06;
    model.root.add(m);
  }

  // zachte donkere rand onderaan gebouwen en muren (nagebootste ambient occlusion)
  function contact(world, strength) {
    const map = texture(128, 128, g => {
      g.shadowColor = '#000'; g.shadowBlur = 20; g.shadowOffsetX = 200;
      g.fillRect(24 - 200, 24, 80, 80);
    });
    for (const o of world.obstacles) {
      const m = flat(map, o.hw * 2 * 1.45 + 0.8, o.hd * 2 * 1.45 + 0.8, strength);
      m.position.set(o.x, 0.03, o.z);
      world.group.add(m);
    }
  }

  function particles(scene, count, opt) {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), phase = [], color = new THREE.Color();
    const R = opt.range;
    for (let i = 0; i < count; i++) {
      pos.set([(Math.random() * 2 - 1) * R, Math.random() * opt.height, (Math.random() * 2 - 1) * R], i * 3);
      color.set(opt.colors[i % opt.colors.length]).toArray(col, i * 3);
      phase.push(Math.random() * 7);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const map = texture(32, 32, g => {
      if (!opt.leaf) return puff(g, 16, 16, 16, 16, '255,255,255', 1);
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(16, 16, 15, 8, 0.7, 0, 7); g.fill();
    });
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      map, size: opt.size, vertexColors: true, transparent: true, opacity: opt.opacity, depthWrite: false
    }));
    points.frustumCulled = false;
    scene.add(points);
    const wrap = (v, c) => c + ((((v - c + R) % (R * 2)) + R * 2) % (R * 2)) - R;
    return (dt, time, camera) => {
      for (let i = 0; i < count; i++) {
        const j = i * 3, p = phase[i];
        pos[j] = wrap(pos[j] + (opt.wind + Math.sin(time * 1.3 + p) * opt.sway) * dt, camera.position.x);
        pos[j + 2] = wrap(pos[j + 2] + Math.cos(time + p) * opt.sway * dt, camera.position.z);
        pos[j + 1] -= (opt.fall + Math.sin(time * 2 + p) * opt.fall) * dt;
        if (pos[j + 1] < 0.05) pos[j + 1] += opt.height;
        else if (pos[j + 1] > opt.height) pos[j + 1] -= opt.height;
      }
      geo.attributes.position.needsUpdate = true;
    };
  }

  // grote en kleine vlekken in wereldcoördinaten, zodat de grond niet egaal of herhalend oogt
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
        float near = 1.0 - smoothstep(15.0, 60.0, distance(vGround, cameraPosition.xz));
        float grain = (noiseG(vGround * 0.07) - 0.5) * 0.22 + (noiseG(vGround * 0.45) - 0.5) * 0.14
          + (noiseG(vGround * 3.5) - 0.5) * 0.2 * near;
        diffuseColor.rgb *= 1.0 + grain;`);
    };
    return material;
  }

  // voegt de sfeer toe aan een gevechtsscène en geeft de functie terug die alles laat bewegen
  function add(world, scene, coarse) {
    const look = LOOK[world.id], dome = sky(look, '#' + new THREE.Color(world.info.sky).getHexString());
    scene.add(dome);
    contact(world, coarse ? look.shade + 0.15 : look.shade);
    const drift = world.id === 'stad'
      ? [particles(scene, coarse ? 120 : 320, { colors: [0x6f9a3c, 0x4f7a2c, 0xa8843a], leaf: true, size: 0.28, opacity: 0.95, range: 30, height: 16, fall: 0.7, wind: 0.8, sway: 1.1 }),
        particles(scene, coarse ? 80 : 220, { colors: [0xe8eee4], size: 0.09, opacity: 0.45, range: 20, height: 8, fall: 0.05, wind: 0.2, sway: 0.35 })]
      : [particles(scene, coarse ? 220 : 650, { colors: [0xfff0c8, 0xe2bd7c], size: 0.13, opacity: 0.65, range: 28, height: 6, fall: 0.08, wind: 4.5, sway: 0.8 })];
    return (dt, time, camera) => {
      dome.position.copy(camera.position);
      for (const move of drift) move(dt, time, camera);
    };
  }

  return { add, blob, noisy };
})();
