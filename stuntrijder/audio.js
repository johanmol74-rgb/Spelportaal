'use strict';
// WebAudio-effecten en muziek; motorgeluid gebruikt de loops in ./sounds.
const AUDIO = (function () {
  const ENGINE_SAMPLES = Array.from({ length: 6 }, (_, i) => `sounds/engine-${i}.wav`);
  let ctx = null, master, engineGain, skidGain, noise, muted = false, music = null, wantMusic = false, step = 0;
  let engineLayers = [], synth = null, engineLoad = null, driveActive = false;
  let driveState = { rpm: 0.15, gas: 0, brake: 0, skid: 0 };

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function init() {
    if (ctx || !(window.AudioContext || window.webkitAudioContext)) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
    engineGain = ctx.createGain(); engineGain.gain.value = 0.8; engineGain.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const hiss = ctx.createBufferSource(); hiss.buffer = noise; hiss.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1900; band.Q.value = 6;
    skidGain = ctx.createGain(); skidGain.gain.value = 0;
    hiss.connect(band).connect(skidGain).connect(master); hiss.start();
    loadEngineSamples();
    if (wantMusic) startMusic();
  }

  function resume() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); }

  // Engine recordings: domasx2, OpenGameArt "racing car engine sound loops", CC0 1.0.
  function loadEngineSamples() {
    if (engineLoad) return engineLoad;
    engineLoad = Promise.all(ENGINE_SAMPLES.map(async url => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not load ${url}: HTTP ${response.status}`);
      return ctx.decodeAudioData(await response.arrayBuffer());
    })).then(buffers => {
      engineLayers = buffers.map(buffer => {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const accelFilter = ctx.createBiquadFilter(), brakeFilter = ctx.createBiquadFilter();
        accelFilter.type = brakeFilter.type = 'lowpass';
        accelFilter.Q.value = 1.4; brakeFilter.Q.value = 0.55;
        const accelGain = ctx.createGain(), brakeGain = ctx.createGain();
        accelGain.gain.value = brakeGain.gain.value = 0;
        source.connect(accelFilter).connect(accelGain).connect(engineGain);
        source.connect(brakeFilter).connect(brakeGain).connect(engineGain);
        source.start();
        return { source, accelFilter, brakeFilter, accelGain, brakeGain };
      });
      applyDrive();
    }).catch(error => {
      console.error('Echte motorgeluiden konden niet worden geladen; synthetische fallback actief.', error);
      startSynthEngine();
      applyDrive();
    });
    return engineLoad;
  }

  function startSynthEngine() {
    if (synth) return;
    const filter = ctx.createBiquadFilter(), engine = ctx.createOscillator(), second = ctx.createOscillator();
    const half = ctx.createGain();
    filter.type = 'lowpass'; half.gain.value = 0.5;
    engine.type = 'sawtooth'; second.type = 'square';
    engine.connect(filter); second.connect(half).connect(filter); filter.connect(engineGain);
    engine.start(); second.start();
    synth = { engine, second, filter };
  }

  function applyDrive() {
    if (!ctx) return;
    const { rpm, gas, brake, skid } = driveState;
    const now = ctx.currentTime, revs = clamp(rpm, 0, 1);
    if (!driveActive) {
      engineLayers.forEach(layer => {
        layer.accelGain.gain.setTargetAtTime(0, now, 0.05);
        layer.brakeGain.gain.setTargetAtTime(0, now, 0.05);
      });
      if (synth) engineGain.gain.setTargetAtTime(0, now, 0.05);
      skidGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const position = revs * (engineLayers.length - 1), low = Math.floor(position), high = Math.min(engineLayers.length - 1, low + 1), mix = position - low;
    if (engineLayers.length) {
      engineLayers.forEach((layer, i) => {
        const weight = i === low ? 1 - mix : i === high ? mix : 0;
        layer.source.playbackRate.setTargetAtTime(0.92 + revs * 0.16, now, 0.08);
        layer.accelFilter.frequency.setTargetAtTime(650 + revs * 2050 + gas * 450, now, 0.06);
        layer.brakeFilter.frequency.setTargetAtTime(520 + revs * 850, now, 0.06);
        layer.accelGain.gain.setTargetAtTime(weight * (0.42 + gas * 0.38) * (1 - brake * 0.55), now, 0.07);
        layer.brakeGain.gain.setTargetAtTime(weight * brake * 0.38, now, 0.07);
      });
    } else if (synth) {
      const hz = 42 + revs * 150;
      synth.engine.frequency.setTargetAtTime(hz, now, 0.04);
      synth.second.frequency.setTargetAtTime(hz * 0.5 + 1.5, now, 0.04);
      synth.filter.frequency.setTargetAtTime((350 + revs * 1300 + gas * 500) * (1 - brake * 0.35), now, 0.05);
      engineGain.gain.setTargetAtTime(0.07 + gas * 0.07, now, 0.08);
    }
    skidGain.gain.setTargetAtTime(Math.min(0.22, skid), now, 0.05);
  }

  function drive(rpm, gas, skid, brake) {
    if (!ctx) return;
    driveActive = true;
    driveState = { rpm, gas: clamp(gas, 0, 1), brake: clamp(brake || 0, 0, 1), skid };
    applyDrive();
  }

  function quiet() {
    if (!ctx) return;
    driveActive = false;
    applyDrive();
  }

  function tone(freq, length, type, volume, when) {
    if (!ctx) return;
    const t = ctx.currentTime + (when || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(volume || 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(master); o.start(t); o.stop(t + length);
  }

  function burst(length, freq, volume) {
    if (!ctx) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + length);
  }

  const play = {
    crash() { burst(0.7, 1800, 0.9); tone(70, 0.5, 'sawtooth', 0.35); },
    land() { burst(0.2, 500, 0.5); },
    beep() { tone(440, 0.2); },
    go() { tone(880, 0.5); },
    finish() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.25, i * 0.12)); },
    penalty() { tone(180, 0.3, 'sawtooth', 0.2); },
    buy() { tone(784, 0.1, 'triangle', 0.2); tone(1175, 0.18, 'triangle', 0.2, 0.08); }
  };

  // eigen menudeuntje: baslijn met een korte melodie erboven
  const BASS = [110, 110, 165, 110, 87, 87, 131, 87, 98, 98, 147, 98, 131, 131, 98, 123];
  const LEAD = [440, 0, 523, 659, 0, 587, 523, 0, 392, 0, 494, 587, 659, 0, 494, 0];
  function startMusic() {
    if (music || !ctx) return;
    music = setInterval(() => {
      if (muted || ctx.state !== 'running' || document.hidden) return;
      tone(BASS[step % 16], 0.18, 'triangle', 0.16);
      if (LEAD[step % 16] && step % 64 >= 16) tone(LEAD[step % 16], 0.16, 'square', 0.035);
      if (step % 4 === 2) burst(0.05, 6000, 0.08);
      step++;
    }, 190);
  }
  function setMusic(on) {
    wantMusic = on;
    if (on) startMusic();
    else if (music) { clearInterval(music); music = null; }
  }

  function setMuted(value) {
    muted = value;
    if (ctx) master.gain.value = muted ? 0 : 0.7;
  }

  return { resume, drive, quiet, setMusic, setMuted, play };
})();
