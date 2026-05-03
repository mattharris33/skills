// =============================================================================
// MPK GROOVEBOX — vanilla JS, Web Audio + Web MIDI
// =============================================================================

// -------------------- Constants --------------------

const PAD_COUNT = 8;
const KEY_COUNT = 25;
const KNOB_COUNT = 8;

// MIDI notes for the 8 pads, indexed 0..7 (PAD1..PAD8)
const PAD_MIDI_NOTES = [36, 37, 38, 39, 40, 41, 42, 43];
// Knob CCs (K1..K8)
const KNOB_CCS = [70, 71, 72, 73, 74, 75, 76, 77];

// Chromatic key range
const KEY_MIDI_LOW  = 48; // C3
const KEY_MIDI_HIGH = 72; // C5
const CHROMATIC_ROOT = 60; // C4 — the pitch the loaded sample is assumed to be at

// Default samples per pad index. These names map to /samples/<name>.wav files,
// and also to the procedural fallback in `synthesizers`.
// Spec: physical layout has PAD5-8 on the TOP row (sample row 1) and
// PAD1-4 on the BOTTOM row (sample row 2). The sample list is given in
// physical order: row 1 (top) then row 2 (bottom), so:
//   PAD5..PAD8 (top row)    = kick, snare, hihat_closed, hihat_open
//   PAD1..PAD4 (bottom row) = clap, tom_lo, tom_mid, crash
const DEFAULT_PAD_SAMPLES = [
  'clap', 'tom_lo', 'tom_mid', 'crash',     // PAD1..PAD4 (bottom row)
  'kick', 'snare', 'hihat_closed', 'hihat_open' // PAD5..PAD8 (top row)
];

// Render order in the grid (top row first then bottom row)
// pad index that should appear at each grid cell, reading left-to-right top-to-bottom
const PAD_DISPLAY_ORDER = [4, 5, 6, 7, 0, 1, 2, 3]; // PAD5..8 then PAD1..4

const KNOB_ROLES = ['Vol', 'Pitch', 'Filter', 'Res', 'Attack', 'Decay', 'Pan', '—'];

const STORAGE_KEY = 'mpk-groovebox-v1';

// -------------------- State --------------------

const state = {
  audioCtx: null,
  pads: [],            // [{ name, buffer, source: 'builtin'|'user', dataUrl? }]
  chromatic: null,     // { name, buffer, source, dataUrl? }
  knobValues: new Array(KNOB_COUNT).fill(0),
  midiAccess: null
};

// -------------------- DOM refs --------------------

const $ = (sel) => document.querySelector(sel);
const els = {};

// -------------------- Audio context --------------------

function getAudioCtx() {
  if (!state.audioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    state.audioCtx = new Ctor();
  }
  return state.audioCtx;
}

function ensureAudioRunning() {
  const ctx = getAudioCtx();
  if (ctx.state === 'suspended') {
    ctx.resume();
  }
}

// -------------------- Procedural synth fallbacks --------------------

function makeBuffer(seconds, fillFn) {
  const ctx = getAudioCtx();
  const sr = ctx.sampleRate;
  const n = Math.max(1, Math.floor(sr * seconds));
  const buffer = ctx.createBuffer(1, n, sr);
  const data = buffer.getChannelData(0);
  fillFn(data, sr, n);
  return buffer;
}

const synthesizers = {
  kick: () => makeBuffer(0.3, (data, sr, n) => {
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const freq = 40 + (150 - 40) * Math.exp(-t * 30);
      phase += freq * 2 * Math.PI / sr;
      const env = Math.exp(-t * 6);
      data[i] = Math.sin(phase) * env * 0.95;
    }
  }),

  snare: () => makeBuffer(0.2, (data, sr, n) => {
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const tone = Math.sin(phase) * 0.4;
      phase += 200 * 2 * Math.PI / sr;
      const noise = (Math.random() * 2 - 1) * 0.7;
      const env = Math.exp(-t * 18);
      data[i] = (tone + noise) * env;
    }
  }),

  hihat_closed: () => makeBuffer(0.08, (data, sr, n) => {
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const noise = Math.random() * 2 - 1;
      const hp = noise - prev;
      prev = noise;
      const env = Math.exp(-t * 60);
      data[i] = hp * env * 0.7;
    }
  }),

  hihat_open: () => makeBuffer(0.3, (data, sr, n) => {
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const noise = Math.random() * 2 - 1;
      const hp = noise - prev;
      prev = noise;
      const env = Math.exp(-t * 8);
      data[i] = hp * env * 0.6;
    }
  }),

  clap: () => makeBuffer(0.3, (data, sr, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const noise = Math.random() * 2 - 1;
      const burst1 = Math.exp(-Math.max(0, t - 0.000) * 200);
      const burst2 = Math.exp(-Math.max(0, t - 0.012) * 200);
      const burst3 = Math.exp(-Math.max(0, t - 0.024) * 200);
      const tail = Math.exp(-Math.max(0, t - 0.036) * 12) * 0.35;
      const env = Math.max(burst1, burst2, burst3, tail);
      data[i] = noise * env * 0.7;
    }
  }),

  tom_lo: () => makeBuffer(0.4, (data, sr, n) => {
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const freq = 80 + 40 * Math.exp(-t * 10);
      phase += freq * 2 * Math.PI / sr;
      const env = Math.exp(-t * 5);
      data[i] = Math.sin(phase) * env * 0.9;
    }
  }),

  tom_mid: () => makeBuffer(0.35, (data, sr, n) => {
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const freq = 140 + 60 * Math.exp(-t * 12);
      phase += freq * 2 * Math.PI / sr;
      const env = Math.exp(-t * 6);
      data[i] = Math.sin(phase) * env * 0.9;
    }
  }),

  crash: () => makeBuffer(1.5, (data, sr, n) => {
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const noise = Math.random() * 2 - 1;
      const hp = noise - prev * 0.5;
      prev = noise;
      const env = Math.exp(-t * 1.8);
      data[i] = hp * env * 0.5;
    }
  }),

  piano_c4: () => makeBuffer(1.5, (data, sr, n) => {
    const f = 261.63;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 2.5);
      const sample =
        Math.sin(2 * Math.PI * f * t)       * 0.6 +
        Math.sin(2 * Math.PI * f * 2 * t)   * 0.2 +
        Math.sin(2 * Math.PI * f * 3 * t)   * 0.1;
      data[i] = sample * env;
    }
  })
};

// -------------------- Sample loading --------------------

async function loadBuiltinSample(name) {
  // Try fetching the wav first; fall back to procedural synthesis.
  try {
    const resp = await fetch(`samples/${name}.wav`);
    if (!resp.ok) throw new Error('not found');
    const arr = await resp.arrayBuffer();
    return await getAudioCtx().decodeAudioData(arr);
  } catch (_e) {
    const synth = synthesizers[name];
    if (!synth) throw new Error(`No synthesizer for ${name}`);
    return synth();
  }
}

async function dataUrlToBuffer(dataUrl) {
  const resp = await fetch(dataUrl);
  const arr = await resp.arrayBuffer();
  return await getAudioCtx().decodeAudioData(arr);
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// -------------------- Persistence --------------------

function saveState() {
  const payload = {
    pads: state.pads.map((p) => ({
      name: p.name,
      source: p.source,
      dataUrl: p.source === 'user' ? p.dataUrl : undefined,
      builtin: p.source === 'builtin' ? p.name : undefined
    })),
    chromatic: state.chromatic && {
      name: state.chromatic.name,
      source: state.chromatic.source,
      dataUrl: state.chromatic.source === 'user' ? state.chromatic.dataUrl : undefined,
      builtin: state.chromatic.source === 'builtin' ? state.chromatic.name : undefined
    }
  };
  try {
    const str = JSON.stringify(payload);
    localStorage.setItem(STORAGE_KEY, str);
    if (str.length > 5 * 1024 * 1024) {
      console.warn('[groovebox] localStorage payload exceeds 5MB:', str.length);
    }
  } catch (e) {
    console.warn('[groovebox] localStorage save failed:', e);
  }
}

function loadStoredState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.warn('[groovebox] localStorage load failed:', e);
    return null;
  }
}

// -------------------- Initial sample setup --------------------

async function initPads() {
  const stored = loadStoredState();
  const padsStored = stored && stored.pads;

  const out = [];
  for (let i = 0; i < PAD_COUNT; i++) {
    const defaultName = DEFAULT_PAD_SAMPLES[i];
    const s = padsStored && padsStored[i];
    if (s && s.source === 'user' && s.dataUrl) {
      try {
        const buffer = await dataUrlToBuffer(s.dataUrl);
        out.push({ name: s.name, buffer, source: 'user', dataUrl: s.dataUrl });
        continue;
      } catch (e) {
        console.warn(`[groovebox] could not restore user pad ${i}:`, e);
      }
    }
    // builtin (default or stored builtin)
    const name = (s && s.builtin) || defaultName;
    const buffer = await loadBuiltinSample(name);
    out.push({ name, buffer, source: 'builtin' });
  }
  state.pads = out;
}

async function initChromatic() {
  const stored = loadStoredState();
  const c = stored && stored.chromatic;
  if (c && c.source === 'user' && c.dataUrl) {
    try {
      const buffer = await dataUrlToBuffer(c.dataUrl);
      state.chromatic = { name: c.name, buffer, source: 'user', dataUrl: c.dataUrl };
      return;
    } catch (e) {
      console.warn('[groovebox] could not restore user chromatic sample:', e);
    }
  }
  const name = (c && c.builtin) || 'piano_c4';
  const buffer = await loadBuiltinSample(name);
  state.chromatic = { name, buffer, source: 'builtin' };
}

// -------------------- Triggering --------------------

function playBuffer(buffer, playbackRate = 1) {
  if (!buffer) return;
  ensureAudioRunning();
  const ctx = getAudioCtx();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = playbackRate;
  src.connect(ctx.destination);
  src.start();
}

function triggerPad(idx) {
  const p = state.pads[idx];
  if (!p) return;
  playBuffer(p.buffer, 1);
  flashPad(idx);
  showOnDisplay('PAD ' + (idx + 1), p.name);
}

function triggerKey(midiNote) {
  if (!state.chromatic) return;
  const rate = Math.pow(2, (midiNote - CHROMATIC_ROOT) / 12);
  playBuffer(state.chromatic.buffer, rate);
  flashKey(midiNote);
  showOnDisplay('NOTE ' + midiNoteName(midiNote), state.chromatic.name);
}

function midiNoteName(n) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return names[n % 12] + (Math.floor(n / 12) - 1);
}

// -------------------- Display --------------------

function showOnDisplay(line1, line2) {
  if (els.displayLine1) els.displayLine1.textContent = line1;
  if (els.displayLine2) els.displayLine2.textContent = line2;
}

// -------------------- Visual feedback --------------------

function flashPad(idx) {
  const el = document.querySelector(`.pad[data-pad-idx="${idx}"]`);
  if (!el) return;
  el.classList.add('active');
  setTimeout(() => el.classList.remove('active'), 100);
}

function flashKey(midiNote) {
  const el = document.querySelector(`.key[data-midi="${midiNote}"]`);
  if (!el) return;
  el.classList.add('active');
  setTimeout(() => el.classList.remove('active'), 120);
}

// -------------------- Knob rendering --------------------

function polarToCartesian(cx, cy, r, clockAngleDeg) {
  // clockAngleDeg: 0 = 12 o'clock, 90 = 3, 180 = 6, 270 = 9. clockwise.
  const a = (clockAngleDeg - 90) * Math.PI / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function arcPath(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end   = polarToCartesian(cx, cy, r, endAngle);
  // sweep is endAngle - startAngle, going clockwise
  let sweep = endAngle - startAngle;
  if (sweep < 0) sweep += 360;
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const KNOB_START = 210; // 7 o'clock
const KNOB_END   = 150; // 5 o'clock (wraps round through 12 o'clock = 300° sweep)
const KNOB_SWEEP = 300;

function buildKnob(i) {
  const wrap = document.createElement('div');
  wrap.className = 'knob';
  wrap.dataset.knobIdx = i;

  const size = 44;
  const cx = size / 2, cy = size / 2, r = 16;

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const bg = document.createElementNS(ns, 'path');
  bg.setAttribute('d', arcPath(cx, cy, r, KNOB_START, KNOB_END));
  bg.setAttribute('fill', 'none');
  bg.setAttribute('stroke', 'var(--knob-empty)');
  bg.setAttribute('stroke-width', '3');
  bg.setAttribute('stroke-linecap', 'round');
  svg.appendChild(bg);

  const fg = document.createElementNS(ns, 'path');
  fg.setAttribute('fill', 'none');
  fg.setAttribute('stroke', 'var(--knob-fill)');
  fg.setAttribute('stroke-width', '3');
  fg.setAttribute('stroke-linecap', 'round');
  fg.classList.add('knob-fill-arc');
  svg.appendChild(fg);

  // pointer line
  const pointer = document.createElementNS(ns, 'line');
  pointer.classList.add('knob-pointer');
  pointer.setAttribute('stroke', 'var(--knob-fill)');
  pointer.setAttribute('stroke-width', '2');
  pointer.setAttribute('stroke-linecap', 'round');
  svg.appendChild(pointer);

  // hub
  const hub = document.createElementNS(ns, 'circle');
  hub.setAttribute('cx', cx);
  hub.setAttribute('cy', cy);
  hub.setAttribute('r', '6');
  hub.setAttribute('fill', '#1a1a1a');
  hub.setAttribute('stroke', '#000');
  svg.appendChild(hub);

  wrap.appendChild(svg);

  const value = document.createElement('div');
  value.className = 'knob-value';
  value.textContent = '0';
  wrap.appendChild(value);

  const label = document.createElement('div');
  label.className = 'knob-label';
  label.textContent = 'K' + (i + 1);
  wrap.appendChild(label);

  const role = document.createElement('div');
  role.className = 'knob-role';
  role.textContent = KNOB_ROLES[i];
  wrap.appendChild(role);

  // initial 0 update
  updateKnobVisual(wrap, 0);
  return wrap;
}

function updateKnobVisual(wrapEl, value /* 0-127 */) {
  const v = Math.max(0, Math.min(127, value));
  const frac = v / 127;
  const cx = 22, cy = 22, r = 16;

  const fillEnd = KNOB_START + KNOB_SWEEP * frac;
  const fillArc = wrapEl.querySelector('.knob-fill-arc');
  if (frac > 0.001) {
    fillArc.setAttribute('d', arcPath(cx, cy, r, KNOB_START, fillEnd % 360));
    fillArc.setAttribute('opacity', '1');
  } else {
    fillArc.setAttribute('opacity', '0');
  }

  // pointer position
  const pointer = wrapEl.querySelector('.knob-pointer');
  const angle = KNOB_START + KNOB_SWEEP * frac;
  const inner = polarToCartesian(cx, cy, 5, angle);
  const outer = polarToCartesian(cx, cy, 14, angle);
  pointer.setAttribute('x1', inner.x.toFixed(2));
  pointer.setAttribute('y1', inner.y.toFixed(2));
  pointer.setAttribute('x2', outer.x.toFixed(2));
  pointer.setAttribute('y2', outer.y.toFixed(2));

  const valEl = wrapEl.querySelector('.knob-value');
  if (valEl) valEl.textContent = String(v);
}

function setKnob(i, value) {
  state.knobValues[i] = value;
  const wrap = document.querySelector(`.knob[data-knob-idx="${i}"]`);
  if (wrap) updateKnobVisual(wrap, value);
  showOnDisplay('K' + (i + 1) + ' ' + KNOB_ROLES[i], String(value));
}

// -------------------- Pads UI --------------------

function buildPad(idx) {
  const el = document.createElement('div');
  el.className = 'pad';
  el.dataset.padIdx = idx;

  const num = document.createElement('div');
  num.className = 'pad-num';
  num.textContent = 'PAD ' + (idx + 1);
  el.appendChild(num);

  const name = document.createElement('div');
  name.className = 'pad-name';
  name.textContent = state.pads[idx] ? state.pads[idx].name : '';
  el.appendChild(name);

  el.addEventListener('mousedown', (e) => {
    e.preventDefault();
    triggerPad(idx);
  });

  el.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.classList.add('dragover');
  });
  el.addEventListener('dragleave', () => el.classList.remove('dragover'));
  el.addEventListener('drop', async (e) => {
    e.preventDefault();
    el.classList.remove('dragover');
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    await loadFileIntoPad(idx, file);
  });

  return el;
}

function refreshPadName(idx) {
  const el = document.querySelector(`.pad[data-pad-idx="${idx}"] .pad-name`);
  if (el && state.pads[idx]) el.textContent = state.pads[idx].name;
}

async function loadFileIntoPad(idx, file) {
  try {
    ensureAudioRunning();
    const dataUrl = await fileToDataUrl(file);
    const buffer = await dataUrlToBuffer(dataUrl);
    const name = file.name.replace(/\.[^/.]+$/, '');
    state.pads[idx] = { name, buffer, source: 'user', dataUrl };
    refreshPadName(idx);
    showOnDisplay('PAD ' + (idx + 1), name);
    saveState();
    triggerPad(idx);
  } catch (e) {
    console.error('[groovebox] failed to load file into pad', e);
    showOnDisplay('LOAD ERROR', file.name);
  }
}

// -------------------- Keyboard UI --------------------

function isBlackKey(midi) {
  const pc = ((midi % 12) + 12) % 12;
  return ![0, 2, 4, 5, 7, 9, 11].includes(pc);
}

function buildKeyboard() {
  const kb = els.keyboard;
  kb.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'keys-wrap';
  kb.appendChild(wrap);

  const whiteCount = countWhiteKeys();
  const whiteWidthPct = 100 / whiteCount;
  const blackWidthPct = whiteWidthPct * 0.6;

  let whiteIndex = 0;
  for (let m = KEY_MIDI_LOW; m <= KEY_MIDI_HIGH; m++) {
    const black = isBlackKey(m);
    const key = document.createElement('div');
    key.className = 'key ' + (black ? 'black' : 'white');
    key.dataset.midi = m;

    if (!black) {
      key.style.left = (whiteIndex * whiteWidthPct) + '%';
      key.style.width = whiteWidthPct + '%';
      whiteIndex++;
    } else {
      // black key sits between previous white and next white
      // its left edge is centered on the boundary between the two adjacent whites
      const prevWhiteIdx = whiteIndex - 1;
      const center = (prevWhiteIdx + 1) * whiteWidthPct;
      key.style.left = (center - blackWidthPct / 2) + '%';
      key.style.width = blackWidthPct + '%';
    }

    key.addEventListener('mousedown', (e) => {
      e.preventDefault();
      triggerKey(m);
    });
    wrap.appendChild(key);
  }

  // drag-and-drop on the whole keyboard
  const onDragover = (e) => { e.preventDefault(); kb.classList.add('dragover'); };
  const onDragleave = () => kb.classList.remove('dragover');
  const onDrop = async (e) => {
    e.preventDefault();
    kb.classList.remove('dragover');
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    await loadFileIntoChromatic(file);
  };
  kb.addEventListener('dragover', onDragover);
  kb.addEventListener('dragleave', onDragleave);
  kb.addEventListener('drop', onDrop);
}

function countWhiteKeys() {
  let n = 0;
  for (let m = KEY_MIDI_LOW; m <= KEY_MIDI_HIGH; m++) {
    if (!isBlackKey(m)) n++;
  }
  return n;
}

async function loadFileIntoChromatic(file) {
  try {
    ensureAudioRunning();
    const dataUrl = await fileToDataUrl(file);
    const buffer = await dataUrlToBuffer(dataUrl);
    const name = file.name.replace(/\.[^/.]+$/, '');
    state.chromatic = { name, buffer, source: 'user', dataUrl };
    showOnDisplay('CHROMATIC', name);
    saveState();
    triggerKey(CHROMATIC_ROOT);
  } catch (e) {
    console.error('[groovebox] failed to load file into chromatic', e);
    showOnDisplay('LOAD ERROR', file.name);
  }
}

// -------------------- MIDI --------------------

function setMidiStatus(connected, message) {
  els.midiDot.classList.toggle('dot-green', connected);
  els.midiDot.classList.toggle('dot-red', !connected);
  els.midiStatus.textContent = message;
}

async function initMidi() {
  if (!navigator.requestMIDIAccess) {
    showBanner('Web MIDI not supported in this browser. Use Chrome or Edge.', false);
    setMidiStatus(false, 'Web MIDI unsupported');
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess({ sysex: false });
    state.midiAccess = access;
    attachMidiInputs(access);
    access.onstatechange = () => attachMidiInputs(access);
  } catch (e) {
    console.warn('[groovebox] MIDI access denied', e);
    setMidiStatus(false, 'MIDI access denied');
  }
}

function attachMidiInputs(access) {
  let count = 0;
  let mpkSeen = false;
  for (const input of access.inputs.values()) {
    input.onmidimessage = handleMidiMessage;
    count++;
    if (input.name && /mpk\s*mini/i.test(input.name)) mpkSeen = true;
  }
  if (count === 0) {
    setMidiStatus(false, 'No MIDI device found');
    showBanner('No MIDI device detected — mouse input still works. Connect your MPK Mini and refresh.', true);
  } else {
    hideBanner();
    setMidiStatus(true, mpkSeen ? 'MPK Mini connected' : `${count} MIDI input${count > 1 ? 's' : ''} connected`);
  }
}

function handleMidiMessage(e) {
  const [status, d1, d2] = e.data;
  const cmd = status & 0xF0;
  // Note On
  if (cmd === 0x90 && d2 > 0) {
    handleNoteOn(d1, d2);
    return;
  }
  // Note Off (also Note On with velocity 0)
  if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
    return; // one-shots; nothing to do for note off
  }
  // Control Change
  if (cmd === 0xB0) {
    handleCC(d1, d2);
    return;
  }
}

function handleNoteOn(note, _velocity) {
  // is it a pad?
  const padIdx = PAD_MIDI_NOTES.indexOf(note);
  if (padIdx !== -1) {
    triggerPad(padIdx);
    return;
  }
  // is it in keyboard range?
  if (note >= KEY_MIDI_LOW && note <= KEY_MIDI_HIGH) {
    triggerKey(note);
    return;
  }
  // out-of-range notes: still play chromatically (some users transpose octave)
  if (state.chromatic) {
    const rate = Math.pow(2, (note - CHROMATIC_ROOT) / 12);
    playBuffer(state.chromatic.buffer, rate);
  }
}

function handleCC(cc, value) {
  const knobIdx = KNOB_CCS.indexOf(cc);
  if (knobIdx !== -1) {
    setKnob(knobIdx, value);
  }
}

// -------------------- Banner --------------------

function showBanner(msg, isWarn) {
  els.banner.textContent = msg;
  els.banner.classList.remove('hidden', 'warn');
  if (isWarn) els.banner.classList.add('warn');
}
function hideBanner() {
  els.banner.classList.add('hidden');
}

// -------------------- Audio overlay --------------------

function maybeShowAudioOverlay() {
  const ctx = getAudioCtx();
  if (ctx.state === 'suspended') {
    els.overlay.classList.remove('hidden');
    const dismiss = () => {
      ctx.resume().then(() => {
        els.overlay.classList.add('hidden');
        els.overlay.removeEventListener('click', dismiss);
        document.removeEventListener('keydown', dismiss);
      });
    };
    els.overlay.addEventListener('click', dismiss);
    document.addEventListener('keydown', dismiss);
  }
}

// -------------------- Init --------------------

async function init() {
  els.banner = $('#midi-banner');
  els.overlay = $('#audio-overlay');
  els.midiDot = $('#midi-dot');
  els.midiStatus = $('#midi-status');
  els.displayLine1 = $('#display-line1');
  els.displayLine2 = $('#display-line2');
  els.padsContainer = $('#pads');
  els.knobsContainer = $('#knobs');
  els.keyboard = $('#keyboard');

  // Load samples (creates AudioContext)
  try {
    await initPads();
    await initChromatic();
  } catch (e) {
    console.error('[groovebox] sample init failed', e);
  }

  // Build pads in display order (PAD5..8 on top row, PAD1..4 on bottom row)
  for (const idx of PAD_DISPLAY_ORDER) {
    els.padsContainer.appendChild(buildPad(idx));
  }

  // Build knobs
  for (let i = 0; i < KNOB_COUNT; i++) {
    els.knobsContainer.appendChild(buildKnob(i));
  }

  // Build keyboard
  buildKeyboard();

  // Audio overlay if needed
  maybeShowAudioOverlay();

  // MIDI
  await initMidi();

  showOnDisplay('MPK MINI', 'READY');

  // Save state once on init to keep storage consistent
  saveState();
}

// kick things off
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
