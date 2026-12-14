// All sound is synthesised with Web Audio: no audio files.
// Music: an original, laid-back marimba and soft-bass groove with brushed shakers.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
const KEY = 'match-three';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.32;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.4; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
// music-box tine: sine plus a bright, fast-decaying overtone
function tine(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 1.4, 'sine');
  tone(bus, t, f * 4.02, vol * 0.25, 0.25, 'sine');
}
function noiseHit(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}

export type Sfx = 'swap' | 'nope' | 'match' | 'made' | 'row' | 'bomb' | 'rainbow' | 'ice' | 'kelp' | 'win' | 'lose' | 'click' | 'tick' | 'best' | 'shuffle' | 'select';
export function sfx(kind: Sfx, n = 0) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'swap': tone(sfxBus, t, 520, 0.04, 0.08, 'sine', 700); break;
    case 'select': tone(sfxBus, t, mtof(79), 0.03, 0.06, 'triangle'); break;
    case 'nope': tone(sfxBus, t, 300, 0.05, 0.1, 'triangle', 200); tone(sfxBus, t + 0.09, 280, 0.05, 0.12, 'triangle', 180); break;
    case 'match': { const m = 72 + [0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, n)]; marimba(sfxBus, t, mtof(m), 0.09); marimba(sfxBus, t + 0.05, mtof(m + 7), 0.05); break; }
    case 'made': [79, 83, 86, 91].forEach((m, i) => tine(sfxBus, t + i * 0.04, mtof(m), 0.05)); break;
    case 'row': noiseHit(t, 0.08, 0.3, 3000); tone(sfxBus, t, 300, 0.06, 0.3, 'sawtooth', 1400); break;
    case 'bomb': noiseHit(t, 0.16, 0.45, 500); tone(sfxBus, t, 140, 0.14, 0.4, 'sine', 45); break;
    case 'rainbow': [72, 76, 79, 84, 88, 91, 96].forEach((m, i) => tone(sfxBus, t + i * 0.035, mtof(m), 0.04, 0.2, 'triangle')); break;
    case 'kelp': noiseHit(t, 0.05, 0.1, 1800); tone(sfxBus, t, 520, 0.05, 0.1, 'triangle', 300); tone(sfxBus, t + 0.05, 700, 0.04, 0.08, 'triangle', 420); break;
    case 'ice': noiseHit(t, 0.06, 0.12, 5000); tone(sfxBus, t, 2400, 0.03, 0.12, 'sine', 3200); break;
    case 'shuffle': for (let i = 0; i < 8; i++) noiseHit(t + i * 0.04, 0.03, 0.04, 2000 + i * 300); break;
    case 'win': [72, 76, 79, 84, 88].forEach((m, i) => marimba(sfxBus, t + i * 0.09, mtof(m), 0.08)); break;
    case 'lose': [67, 64, 60].forEach((m, i) => marimba(sfxBus, t + i * 0.18, mtof(m), 0.07)); break;
    case 'best': [79, 83, 86, 91].forEach((m, i) => tine(sfxBus, t + 0.6 + i * 0.1, mtof(m), 0.07)); break;
    case 'tick': tone(sfxBus, t, 1500, 0.03, 0.04, 'square'); break;
    case 'click': tone(sfxBus, t, mtof(84), 0.04, 0.06, 'square'); break;
  }
}
// marimba: a sine with a quick wooden overtone
function marimba(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 0.5, 'sine');
  tone(bus, t, f * 3.9, vol * 0.3, 0.06, 'sine');
}

// ---- music: D major, 4/4 sixteenth grid at 96 BPM ----
let timer = 0, step = 0, next = 0, playing = false;
const BPM = 96;
export function setPlaying(on: boolean) { playing = on; }
// D – Bm – G – A
const ROOTS = [38, 35, 31, 33];
const CHORD = [[0, 4, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7]];
const PATTERN = [0, -1, 2, 1, -1, 2, 0, -1, 1, -1, 2, -1, 0, 2, -1, 1];
function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 16) % 4, pos = s % 16, cyc = Math.floor(s / 64);
  const r = ROOTS[bar], ch = CHORD[bar];
  if (pos === 0 || pos === 10) tone(musicBus, t, mtof(r), 0.1, 0.35, 'triangle');
  if (pos === 6) tone(musicBus, t, mtof(r + 7), 0.07, 0.2, 'triangle');
  const p = PATTERN[pos];
  if (p >= 0) marimba(musicBus, t, mtof(r + 36 + ch[p] + (cyc % 2 && pos > 11 ? 12 : 0)), 0.035);
  if (playing && pos % 2 === 1) noiseHit(t, 0.008, 0.04, 8000);
  if (pos % 8 === 4) noiseHit(t, 0.015, 0.06, 2500);
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.25) { scheduleStep(next, step++); next += 60 / BPM / 4; }
  }, 40);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
