// Background music for every page: the Hex Men theme plays on a loop, and a
// small speaker icon in the top right corner opens a window with a volume
// slider (0% is mute, 100% is full).
//
// Notes:
//  - Browsers do not allow sound before the visitor has touched the page, so
//    the music starts on the first tap, click or key press. If the browser
//    allows it sooner, it starts at once.
//  - The music is played with the Web Audio API. That loops without a gap, and
//    it is the only way the volume slider works on iPhones and iPads.
//  - It always starts at 60%. Changes to the volume are kept for the rest of
//    the visit (including the guide page), and the position in the song is kept
//    too, so opening the guide does not restart it.

import { h, s } from './dom.js';

const SRC = '/music/hex-men.mp3';
const START_VOLUME = 60; // percent
const VOLUME_KEY = 'hexmen-music-volume';
const POSITION_KEY = 'hexmen-music-position';

const AudioContextClass = window.AudioContext || window.webkitAudioContext;

const remembered = (key) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key, value) => {
  try {
    sessionStorage.setItem(key, String(value));
  } catch {
    /* private mode: the music still works, it just forgets */
  }
};

function startingVolume() {
  const saved = remembered(VOLUME_KEY);
  const value = saved === null ? NaN : Number(saved);
  return Number.isInteger(value) && value >= 0 && value <= 100 ? value : START_VOLUME;
}

// ---------------------------------------------------------------- audio ----

let volume = startingVolume();
let ctx = null;
let gain = null;
let buffer = null;
let source = null;
let loadingFailed = false;
let loading = false;
let startedAt = 0; // ctx.currentTime when the song would have been at 0
let ui = null;

function position() {
  if (!ctx || !buffer || !source) return Number(remembered(POSITION_KEY)) || 0;
  return (ctx.currentTime - startedAt) % buffer.duration;
}

function savePosition() {
  if (source) remember(POSITION_KEY, position().toFixed(2));
}

function startPlaying() {
  if (!ctx || !buffer || source || ctx.state !== 'running') return;
  const from = (Number(remembered(POSITION_KEY)) || 0) % buffer.duration;
  source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(gain);
  startedAt = ctx.currentTime - from;
  source.start(0, from);
  showNote();
}

async function loadSong() {
  if (!ctx || buffer || loading) return;
  loading = true;
  try {
    const response = await fetch(SRC);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    loadingFailed = false;
  } catch {
    loadingFailed = true;
  } finally {
    loading = false;
  }
  startPlaying();
  showNote();
}

function setVolume(percent) {
  volume = Math.min(100, Math.max(0, Math.round(percent)));
  remember(VOLUME_KEY, volume);
  if (gain) gain.gain.setTargetAtTime(volume / 100, ctx.currentTime, 0.02);
  showVolume();
}

// The first tap, click or key press lets the page make sound.
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];

function unlock() {
  if (!ctx) return;
  if (!buffer) loadSong();
  ctx.resume().then(startPlaying, () => {});
}

function listenForUnlock(on) {
  for (const name of UNLOCK_EVENTS) {
    if (on) document.addEventListener(name, unlock, { capture: true, passive: true });
    else document.removeEventListener(name, unlock, { capture: true });
  }
}

function setUpAudio() {
  if (!AudioContextClass) return false;
  try {
    ctx = new AudioContextClass();
  } catch {
    return false;
  }
  gain = ctx.createGain();
  gain.gain.value = volume / 100; // the music always starts at the chosen volume (60% on a new visit)
  gain.connect(ctx.destination);

  ctx.addEventListener('statechange', () => {
    if (ctx.state === 'running') {
      listenForUnlock(false);
      startPlaying();
    } else {
      listenForUnlock(true); // for example after a phone call on an iPhone
    }
    showNote();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx.state !== 'running') ctx.resume().catch(() => {});
  });
  window.addEventListener('pagehide', savePosition);
  setInterval(savePosition, 1000);

  listenForUnlock(true);
  loadSong(); // download and decode now, so the music can start the moment it is allowed
  ctx.resume().catch(() => {}); // works when the browser already trusts this site
  return true;
}

// ------------------------------------------------------------------- UI ----

const level = (percent) => (percent === 0 ? 0 : percent < 50 ? 1 : 2);

function buildUi() {
  const icon = s(
    'svg',
    { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { class: 'speaker', d: 'M4 9.5v5h3.6L12.5 19V5L7.6 9.5z', fill: 'currentColor' }),
    s('path', { class: 'w1', d: 'M15.6 9.2a3.6 3.6 0 0 1 0 5.6', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }),
    s('path', { class: 'w2', d: 'M18.2 6.6a7.3 7.3 0 0 1 0 10.8', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }),
    s('path', { class: 'x', d: 'M16 9.5l5 5M21 9.5l-5 5', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }),
  );

  const button = h('button', { type: 'button', class: 'music-btn', 'aria-label': 'Music volume', 'aria-expanded': 'false', 'aria-controls': 'music-panel' }, icon);

  const value = h('output', { class: 'music-value', for: 'music-slider' });
  const slider = h('input', { type: 'range', id: 'music-slider', class: 'music-slider', min: 0, max: 100, step: 1, value: volume, 'aria-label': 'Music volume' });
  const note = h('p', { class: 'music-note', role: 'status', hidden: true });

  const panel = h(
    'div',
    { id: 'music-panel', class: 'music-panel', role: 'group', 'aria-label': 'Music volume', hidden: true },
    h('div', { class: 'music-head' }, h('label', { for: 'music-slider', text: 'Music' }), value),
    slider,
    h('div', { class: 'music-scale' }, h('span', { text: '0% Mute' }), h('span', { text: '100% Full' })),
    note,
  );

  const root = h('div', { class: 'music' }, button, panel);
  document.body.append(root);

  function open(on, viaKeyboard = false) {
    panel.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
    if (on && viaKeyboard) slider.focus();
    if (!on && viaKeyboard) button.focus();
  }

  button.addEventListener('click', (event) => {
    const viaKeyboard = event.detail === 0;
    open(panel.hidden, viaKeyboard);
    // After a mouse or touch click, do not keep focus on the icon: the game uses the Enter key to lock in.
    if (!viaKeyboard) button.blur();
  });
  // Keep the game's letter keys working after the slider has been dragged.
  slider.addEventListener('pointerup', () => slider.blur());
  slider.addEventListener('input', () => setVolume(Number(slider.value)));
  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !root.contains(event.target)) open(false);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      open(false, true);
    } else if (event.key === 'Enter' && event.target === slider) {
      event.preventDefault();
      open(false, true);
    }
  });

  return { button, slider, value, note };
}

function showVolume() {
  if (!ui) return;
  ui.slider.value = String(volume);
  ui.slider.style.setProperty('--fill', `${volume}%`);
  ui.slider.setAttribute('aria-valuetext', volume === 0 ? 'Muted' : `${volume} percent`);
  ui.value.textContent = volume === 0 ? 'Muted' : `${volume}%`;
  ui.button.dataset.level = String(level(volume));
  ui.button.title = volume === 0 ? 'Music is muted' : `Music volume ${volume}%`;
}

function showNote() {
  if (!ui) return;
  let text = '';
  if (loadingFailed) text = 'The music could not be loaded. Check your connection and tap anywhere to try again.';
  else if (!source) text = 'The music starts after your first tap or key press, because browsers block sound until then.';
  ui.note.textContent = text;
  ui.note.hidden = text === '';
}

function start() {
  if (!document.body) return;
  if (!AudioContextClass) return; // very old browser: no icon, no music
  ui = buildUi();
  showVolume();
  setUpAudio();
  showNote();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
