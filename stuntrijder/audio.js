'use strict';
// Geluid en muziek, ter plekke gemaakt met WebAudio (geen bestanden nodig).
const AUDIO = (function () {
  let ctx = null, master, engine, engineGain, filter, second, skidGain, noise, muted = false, music = null, wantMusic = false, step = 0;

  function init() {
    if (ctx || !(window.AudioContext || window.webkitAudioContext)) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 600;
    engine = ctx.createOscillator(); engine.type = 'sawtooth';
    second = ctx.createOscillator(); second.type = 'square';
    const half = ctx.createGain(); half.gain.value = 0.5;
    engine.connect(filter); second.connect(half).connect(filter); filter.connect(engineGain).connect(master);
    engine.start(); second.start();

    const hiss = ctx.createBufferSource(); hiss.buffer = noise; hiss.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1900; band.Q.value = 6;
    skidGain = ctx.createGain(); skidGain.gain.value = 0;
    hiss.connect(band).connect(skidGain).connect(master); hiss.start();
    if (wantMusic) startMusic();
  }

  function resume() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); }

  function drive(rpm, gas, skid) {
    if (!ctx) return;
    const now = ctx.currentTime, hz = 42 + rpm * 150;
    engine.frequency.setTargetAtTime(hz, now, 0.04);
    second.frequency.setTargetAtTime(hz * 0.5 + 1.5, now, 0.04);
    filter.frequency.setTargetAtTime(350 + rpm * 1300 + gas * 500, now, 0.05);
    engineGain.gain.setTargetAtTime(0.07 + gas * 0.07, now, 0.08);
    skidGain.gain.setTargetAtTime(Math.min(0.22, skid), now, 0.05);
  }

  function quiet() {
    if (!ctx) return;
    engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    skidGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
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
