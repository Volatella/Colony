// Procedural sound: every sound is synthesised with WebAudio, so the game ships no audio files.
// Ambience follows the weather, the hour and the season; stingers mark births, deaths, raids
// and the Director's own deeds. Nothing plays until the player has interacted with the page.
import { WEATHER } from '../sim/environment.js';
import { BIOMES } from '../sim/defs.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class SoundEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.layers = null;
    this.lastStinger = {};
    this.nextChirp = 0;
    const start = () => {
      this.start();
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
  }

  get enabled() {
    return !!this.settings.sound && this.ctx && this.ctx.state === 'running';
  }

  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.applyVolume();
    this.noise = this.makeNoise(2);
    // wind: brown-ish noise through a slowly wandering low-pass
    const wind = this.loop(this.noise);
    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 400;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windLp).connect(windGain).connect(this.master);
    // rain: bright noise through a band-pass
    const rain = this.loop(this.noise);
    const rainBp = ctx.createBiquadFilter();
    rainBp.type = 'highpass';
    rainBp.frequency.value = 2500;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rain.connect(rainBp).connect(rainGain).connect(this.master);
    // a low drone that deepens at night
    const drone = ctx.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = 55;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0;
    drone.connect(droneGain).connect(this.master);
    drone.start();
    this.layers = { windLp, windGain, rainGain, droneGain };
  }

  applyVolume() {
    if (!this.master) return;
    const v = this.settings.sound ? clamp(this.settings.volume ?? 0.6, 0, 1) : 0;
    this.master.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.1);
  }

  makeNoise(seconds) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b = (b + 0.04 * w) / 1.02;
      d[i] = w * 0.6 + b * 3;
    }
    return buf;
  }

  loop(buffer) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start(0, Math.random() * buffer.duration);
    return src;
  }

  /** Called every frame with the simulation; adjusts the ambient layers. */
  update(sim, speed, dt) {
    if (!this.enabled || !this.layers) return;
    const t = this.ctx.currentTime;
    const w = WEATHER[sim.env.weather] ?? WEATHER.clear;
    const hour = sim.hour;
    const night = hour < 5 || hour >= 21;
    const paused = speed === 0;
    const quiet = paused ? 0.35 : 1;
    const storm = w.lightning ? 1 : 0;
    const windLevel = (0.05 + (w.snow ? 0.25 : 0) + storm * 0.2 + (w.fog ? 0.05 : 0) + (sim.season === 3 ? 0.06 : 0)) * quiet;
    this.layers.windGain.gain.setTargetAtTime(windLevel, t, 1.5);
    this.layers.windLp.frequency.setTargetAtTime(300 + 500 * Math.abs(Math.sin(t * 0.13)) + storm * 600, t, 1);
    const rain = w.snow ? w.rain * 0.15 : w.rain;
    this.layers.rainGain.gain.setTargetAtTime(rain * 0.22 * quiet, t, 1.5);
    this.layers.droneGain.gain.setTargetAtTime((night ? 0.05 : 0.02) * quiet, t, 3);
    // the surf on a coast (or wherever the boats are), heavier in a squall
    const coastal = !!BIOMES[sim.options.biome]?.sea || !!sim.seas?.boats?.length;
    if (coastal && !paused) {
      this.nextSurf = (this.nextSurf ?? 2) - dt;
      if (this.nextSurf <= 0) {
        const squall = !!sim.seas?.squall;
        this.nextSurf = (squall ? 2 : 3.5) + Math.random() * 3;
        this.surf(squall ? 1.7 : 1);
      }
    }
    // birdsong by day in the warm seasons, crickets on summer and autumn nights
    if (paused || w.rain > 0.5) return;
    this.nextChirp -= dt;
    if (this.nextChirp > 0) return;
    this.nextChirp = 0.6 + Math.random() * 2.5;
    if (!night && coastal && hour > 5 && hour < 20 && Math.random() < 0.25) this.gull();
    else if (!night && sim.season < 3 && hour > 5 && hour < 19 && Math.random() < 0.6) this.bird();
    else if (night && (sim.season === 1 || sim.season === 2) && Math.random() < 0.8) this.cricket();
  }

  // ------------------------------------------------------------ voices
  tone(freq, dur, { type = 'sine', gain = 0.2, attack = 0.01, glide = 0, delay = 0 } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * glide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  burst(dur, { freq = 1000, q = 1, gain = 0.3, type = 'bandpass', delay = 0, sweep = 0 } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(30, freq * sweep), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  chord(freqs, dur, opts = {}) {
    freqs.forEach((f, i) => this.tone(f, dur, { ...opts, delay: (opts.delay ?? 0) + i * (opts.arp ?? 0) }));
  }

  bird() {
    const base = 2200 + Math.random() * 1600;
    const n = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) this.tone(base * (1 + Math.random() * 0.2), 0.08, { type: 'sine', gain: 0.035, glide: 1.3 + Math.random() * 0.3, delay: i * 0.11 });
  }

  /** A wave breaking and washing back. */
  surf(strength = 1) {
    this.burst(2.2, { freq: 500, q: 0.4, gain: 0.12 * strength, type: 'lowpass', sweep: 2.2 });
    this.burst(1.6, { freq: 1400, q: 0.5, gain: 0.05 * strength, type: 'lowpass', sweep: 0.4, delay: 1.1 });
  }

  gull() {
    const base = 1300 + Math.random() * 400;
    for (let i = 0; i < 2 + ((Math.random() * 2) | 0); i++) this.tone(base, 0.22, { type: 'triangle', gain: 0.03, glide: 0.7, delay: i * 0.28 });
  }

  cricket() {
    for (let i = 0; i < 3; i++) this.tone(4200, 0.04, { type: 'triangle', gain: 0.02, delay: i * 0.06 });
  }

  /** A short musical cue; rate-limited per kind so a flood of events doesn't become noise. */
  stinger(kind) {
    if (!this.enabled) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastStinger[kind] ?? -99) < 1.5) return;
    this.lastStinger[kind] = now;
    switch (kind) {
      case 'birth':
        this.chord([523, 659, 784, 1047], 0.9, { type: 'triangle', gain: 0.08, arp: 0.09 });
        break;
      case 'death':
        this.chord([220, 262, 311], 2.2, { type: 'sine', gain: 0.09, attack: 0.15 });
        this.tone(110, 2.5, { type: 'sine', gain: 0.08, attack: 0.3 });
        break;
      case 'raid':
        for (let i = 0; i < 3; i++) this.tone(98, 0.5, { type: 'sawtooth', gain: 0.06, delay: i * 0.35, attack: 0.05 });
        this.burst(0.4, { freq: 120, q: 0.8, gain: 0.5, type: 'lowpass' });
        break;
      case 'catastrophe':
        this.burst(2.5, { freq: 200, q: 0.5, gain: 0.6, type: 'lowpass', sweep: 0.3 });
        this.tone(65, 2.5, { type: 'sawtooth', gain: 0.05, attack: 0.3, glide: 0.7 });
        break;
      case 'victory':
        this.chord([392, 523, 659, 784, 1047], 2.4, { type: 'triangle', gain: 0.08, arp: 0.15 });
        break;
      case 'defeat':
        this.chord([196, 233, 294], 3, { type: 'sine', gain: 0.1, attack: 0.4, glide: 0.94 });
        break;
      case 'achievement':
        this.chord([784, 988, 1319], 0.7, { type: 'sine', gain: 0.07, arp: 0.07 });
        break;
      case 'good':
        this.chord([659, 880], 0.4, { type: 'sine', gain: 0.03, arp: 0.08 });
        break;
      default:
        break;
    }
  }

  /** The voice of a power, by its category. */
  power(p) {
    if (!this.enabled) return;
    const cat = p?.cat;
    if (cat === 'grace') this.chord([523, 784, 1047, 1568], 1.4, { type: 'sine', gain: 0.06, arp: 0.05, attack: 0.05 });
    else if (cat === 'nature') {
      this.burst(1.2, { freq: 600, q: 2, gain: 0.25, sweep: 3 });
      this.tone(196, 1, { type: 'triangle', gain: 0.06, attack: 0.1 });
    } else if (cat === 'wrath') {
      this.burst(0.08, { freq: 3000, q: 0.5, gain: 0.6, type: 'highpass' });
      this.burst(1.8, { freq: 140, q: 0.6, gain: 0.7, type: 'lowpass', sweep: 0.4, delay: 0.05 });
    } else {
      this.chord([440, 554, 659], 1.2, { type: 'triangle', gain: 0.05, arp: 0.12, glide: 1.02 });
    }
  }

  click() {
    if (this.enabled) this.tone(1200, 0.04, { type: 'square', gain: 0.02 });
  }

  /** Map a chronicle entry to a stinger. */
  onLog(e) {
    const text = e.text;
    if (/^Victory/.test(text)) this.stinger('victory');
    else if (/^Defeat|colony has fallen/.test(text)) this.stinger('defeat');
    else if (e.kind === 'death') this.stinger('death');
    else if (e.kind === 'birth') this.stinger('birth');
    else if (/^Raiders!|warband|is now hostile|carried off/.test(text)) this.stinger('raid');
    else if (/waters rise|tornado touches|mountain splits|locust swarm|plague rats|has come, and it is hungry|awakens|squall blows in|Leviathan has woken|capsizes/.test(text)) this.stinger('catastrophe');
    else if (/married|wandered in|ancient relic|has been slain|^Faith milestone/.test(text)) this.stinger('good');
  }
}
