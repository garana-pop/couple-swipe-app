#!/usr/bin/env node
/**
 * Kotaeai プロモーション動画用 優しいアコースティック＆フェルトピアノ BGM + 効果音（SE）ジェネレーター
 * - 44.1kHz 16-bit Stereo WAV を高品質合成し、FFmpeg で温かみのあるリバーブ・EQ 仕上げを行います。
 * - 出力:
 *   - promo-assets/audio/mix-16x9-34s.wav（34秒 Google Play 用・タイムスタンプ同期 SE 入り）
 *   - promo-assets/audio/mix-9x16-22s.wav（22秒 SNS 用・タイムスタンプ同期 SE 入り）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const REPO = process.cwd();
const AUDIO_DIR = path.join(REPO, 'promo-assets', 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

const SR = 44100;

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

// Warm felt-piano / acoustic pluck voice with gentle overtones & soft attack
function addNote(bufL, bufR, startSec, durSec, midi, vel = 0.16, pan = 0, bright = 0.5) {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  const gainL = vel * Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = vel * Math.sin(((pan + 1) * Math.PI) / 4);
  const attack = Math.floor(0.014 * SR);

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= bufL.length) continue;
    const t = i / SR;
    const envAttack = i < attack ? i / attack : 1;
    const envDecay = Math.exp(-t * (2.2 / Math.max(0.4, durSec * 0.65)));
    const env = envAttack * envDecay;

    const w = 2 * Math.PI * freq * t;
    const s =
      Math.sin(w) * 1.0 +
      Math.sin(2 * w) * (0.34 * bright) * Math.exp(-t * 2.5) +
      Math.sin(3 * w) * (0.14 * bright) * Math.exp(-t * 4.5) +
      Math.sin(4 * w) * (0.05 * bright) * Math.exp(-t * 7.0);

    bufL[idx] += s * env * gainL;
    bufR[idx] += s * env * gainR;
  }
}

// Soft warm pad chord underneath
function addPad(bufL, bufR, startSec, durSec, midis, vel = 0.032) {
  const startIdx = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  const fade = Math.floor(0.45 * SR);
  for (const midi of midis) {
    const f1 = midiToFreq(midi);
    const f2 = f1 * 1.0025; // subtle warm stereo detune
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx < 0 || idx >= bufL.length) continue;
      const t = i / SR;
      let env = 1;
      if (i < fade) env = i / fade;
      else if (i > len - fade) env = (len - i) / fade;
      bufL[idx] += Math.sin(2 * Math.PI * f1 * t) * env * vel;
      bufR[idx] += Math.sin(2 * Math.PI * f2 * t) * env * vel;
    }
  }
}

// Crisp tactile paper-card swipe whoosh SE
function addSwipeSe(bufL, bufR, startSec, vel = 0.22) {
  const startIdx = Math.floor(startSec * SR);
  const len = Math.floor(0.19 * SR);
  let prev = 0;
  let prev2 = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= bufL.length) continue;
    const p = i / len;
    const env = Math.sin(Math.PI * p) * Math.pow(1 - p, 0.55);
    const white = Math.random() * 2 - 1;
    // Gentle band-pass whoosh
    const alpha = 0.08 + 0.22 * Math.sin(Math.PI * p);
    prev = prev + alpha * (white - prev);
    prev2 = prev2 + 0.05 * (prev - prev2);
    const hp = prev - prev2;
    const tone = Math.sin(2 * Math.PI * (340 + 480 * p) * (i / SR)) * 0.14;
    const sample = (hp * 1.6 + tone) * env * vel;
    bufL[idx] += sample * 0.95;
    bufR[idx] += sample * 1.05;
  }
}

// Gentle warm notification chime SE ("ポコン")
function addNotifySe(bufL, bufR, startSec, vel = 0.20) {
  addNote(bufL, bufR, startSec, 0.28, 76, vel, -0.15, 0.7); // E5
  addNote(bufL, bufR, startSec + 0.11, 0.42, 81, vel * 1.1, 0.15, 0.8); // A5
}

// Unlock sparkle arpeggio SE ("パッ！")
function addUnlockSe(bufL, bufR, startSec, vel = 0.17) {
  const notes = [77, 81, 84, 88]; // F5, A5, C6, E6
  notes.forEach((n, i) => {
    addNote(bufL, bufR, startSec + i * 0.055, 0.65, n, vel, (i - 1.5) * 0.25, 0.9);
  });
}

// Gentle rising chime for Couple Tree growth
function addTreeChimeSe(bufL, bufR, startSec, vel = 0.13) {
  const notes = [72, 74, 77, 81, 84]; // C5 D5 F5 A5 C6
  notes.forEach((n, i) => {
    addNote(bufL, bufR, startSec + i * 0.22, 0.7, n, vel, (i % 2 === 0 ? -0.2 : 0.2), 0.75);
  });
}

function addSoftReverb(bufL, bufR) {
  // Subtle lush stereo room reflection taps
  const tapsL = [[0.037, 0.18], [0.073, 0.12], [0.129, 0.08], [0.211, 0.05]];
  const tapsR = [[0.043, 0.18], [0.089, 0.12], [0.149, 0.08], [0.227, 0.05]];
  const outL = new Float32Array(bufL);
  const outR = new Float32Array(bufR);
  for (const [sec, g] of tapsL) {
    const d = Math.floor(sec * SR);
    for (let i = d; i < bufL.length; i++) outL[i] += bufR[i - d] * g;
  }
  for (const [sec, g] of tapsR) {
    const d = Math.floor(sec * SR);
    for (let i = d; i < bufR.length; i++) outR[i] += bufL[i - d] * g;
  }
  return [outL, outR];
}

function writeWav(outPath, bufL, bufR) {
  const n = bufL.length;
  const dataBytes = n * 4;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(2, 22); // stereo
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);

  const pcm = Buffer.alloc(dataBytes);
  for (let i = 0; i < n; i++) {
    // Soft tanh limiter to guarantee zero clipping
    const l = Math.tanh(bufL[i] * 1.15);
    const r = Math.tanh(bufR[i] * 1.15);
    pcm.writeInt16LE(Math.round(l * 32000), i * 4);
    pcm.writeInt16LE(Math.round(r * 32000), i * 4 + 2);
  }
  fs.writeFileSync(outPath, Buffer.concat([header, pcm]));
}

function buildMix(durationSec, seEvents, outWav) {
  const totalSamples = Math.floor(durationSec * SR);
  const bufL = new Float32Array(totalSamples);
  const bufR = new Float32Array(totalSamples);

  // Warm F-major progression (Fmaj7 -> Cmaj7 -> Dm7 -> Bbmaj7) at 100 BPM (beat = 0.6s, bar = 2.4s)
  const beat = 0.6;
  const chords = [
    { bass: 53, pad: [65, 69, 72, 76], arp: [65, 69, 72, 76, 72, 69, 74, 72] }, // Fmaj7
    { bass: 48, pad: [64, 67, 71, 72], arp: [64, 67, 72, 76, 74, 72, 67, 64] }, // Cmaj7
    { bass: 50, pad: [62, 65, 69, 72], arp: [62, 65, 69, 72, 74, 72, 69, 65] }, // Dm7
    { bass: 46, pad: [62, 65, 69, 70], arp: [62, 65, 70, 74, 72, 70, 65, 62] }, // Bbmaj7
  ];

  // Delicate top melody motif
  const melody = [77, null, 76, 72, 74, null, 72, null, 69, null, 72, 74, 76, null, 72, null];

  const barSec = beat * 4;
  const numBars = Math.ceil(durationSec / barSec);

  for (let b = 0; b < numBars; b++) {
    const ch = chords[b % chords.length];
    const barStart = b * barSec;
    addPad(bufL, bufR, barStart, barSec + 0.2, ch.pad, 0.026);
    addNote(bufL, bufR, barStart, barSec * 0.95, ch.bass, 0.14, 0, 0.35);

    // Gentle acoustic guitar / felt-piano 8th-note arpeggio
    for (let step = 0; step < 8; step++) {
      const t = barStart + step * (beat / 2);
      if (t >= durationSec - 1.2) break;
      const pan = step % 2 === 0 ? -0.25 : 0.25;
      addNote(bufL, bufR, t, 0.85, ch.arp[step], 0.085, pan, 0.55);
    }

    // Soft melody starting from bar 1
    if (b >= 1) {
      for (let m = 0; m < 4; m++) {
        const note = melody[((b - 1) * 4 + m) % melody.length];
        if (note != null) {
          const t = barStart + m * beat;
          if (t < durationSec - 1.8) {
            addNote(bufL, bufR, t, 1.15, note, 0.095, 0.1, 0.65);
          }
        }
      }
    }
  }

  // Final warm tonic Fmaj9 resolving chord
  addNote(bufL, bufR, durationSec - 2.6, 2.5, 53, 0.13, 0, 0.3);
  addNote(bufL, bufR, durationSec - 2.5, 2.4, 69, 0.10, -0.2, 0.5);
  addNote(bufL, bufR, durationSec - 2.42, 2.3, 72, 0.10, 0.2, 0.55);
  addNote(bufL, bufR, durationSec - 2.34, 2.2, 76, 0.09, 0, 0.6);

  // Mix synchronized UI sound effects
  for (const ev of seEvents) {
    if (ev.type === 'swipe') addSwipeSe(bufL, bufR, ev.t, ev.vel ?? 0.22);
    if (ev.type === 'notify') addNotifySe(bufL, bufR, ev.t, ev.vel ?? 0.20);
    if (ev.type === 'unlock') addUnlockSe(bufL, bufR, ev.t, ev.vel ?? 0.16);
    if (ev.type === 'tree') addTreeChimeSe(bufL, bufR, ev.t, ev.vel ?? 0.12);
  }

  // Apply gentle stereo room reverb + smooth fade-in (0.8s) & fade-out (2.0s)
  const [revL, revR] = addSoftReverb(bufL, bufR);
  const fadeIn = Math.floor(0.8 * SR);
  const fadeOut = Math.floor(2.0 * SR);
  for (let i = 0; i < totalSamples; i++) {
    let f = 1;
    if (i < fadeIn) f = i / fadeIn;
    else if (i > totalSamples - fadeOut) f = (totalSamples - i) / fadeOut;
    revL[i] *= f;
    revR[i] *= f;
  }

  const rawWav = outWav.replace(/\.wav$/, '.raw.wav');
  writeWav(rawWav, revL, revR);
  // Warm mastering EQ via FFmpeg (gentle low-shelf warmth + silky high roll-off + loudness normalization)
  execFileSync(
    'ffmpeg',
    [
      '-y', '-loglevel', 'error',
      '-i', rawWav,
      '-af', 'lowshelf=f=180:g=2.5,highshelf=f=6500:g=-3.0,dynaudnorm=f=200:g=15:p=0.85',
      outWav,
    ],
    { stdio: 'inherit' }
  );
  fs.unlinkSync(rawWav);
  console.log(`Generated ${path.basename(outWav)} (${durationSec}s)`);
}

// 16:9 Google Play (34s) timed SE events:
// 3-8s: 3 swipes | 8-15s: notify + unlock | 15-20s: Couple Tree chime | 22s: 3-card fan swipe
buildMix(
  34.0,
  [
    { type: 'swipe', t: 4.1, vel: 0.22 },
    { type: 'swipe', t: 5.5, vel: 0.22 },
    { type: 'swipe', t: 6.9, vel: 0.22 },
    { type: 'notify', t: 8.6, vel: 0.22 },
    { type: 'unlock', t: 9.6, vel: 0.18 },
    { type: 'tree', t: 15.6, vel: 0.13 },
    { type: 'swipe', t: 22.0, vel: 0.18 },
  ],
  path.join(AUDIO_DIR, 'mix-16x9-34s.wav')
);

// 9:16 SNS (22s) timed SE events:
// 0.2s: hook chime | 3.5-6.5s: 3 swipes | 8.5s: unlock | 12.2s: tree chime | 16.0s: ad-free chime
buildMix(
  22.0,
  [
    { type: 'notify', t: 0.25, vel: 0.18 },
    { type: 'swipe', t: 3.6, vel: 0.22 },
    { type: 'swipe', t: 4.7, vel: 0.22 },
    { type: 'swipe', t: 5.7, vel: 0.22 },
    { type: 'unlock', t: 8.4, vel: 0.18 },
    { type: 'tree', t: 12.1, vel: 0.13 },
    { type: 'notify', t: 16.1, vel: 0.16 },
  ],
  path.join(AUDIO_DIR, 'mix-9x16-22s.wav')
);
