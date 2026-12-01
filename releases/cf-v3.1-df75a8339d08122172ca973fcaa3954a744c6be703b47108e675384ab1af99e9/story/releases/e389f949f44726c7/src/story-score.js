import {decodeLocalSample} from './sample-transport.js';

const TRACKS = {
  arrival: {url: new URL('../assets/audio/score/arrival.m4a', import.meta.url), gain: .28},
  woodland: {url: new URL('../assets/audio/score/woodland.m4a', import.meta.url), gain: .24},
  'woodland-run': {url: new URL('../assets/audio/score/woodland-run.m4a', import.meta.url), gain: .32},
  school: {url: new URL('../assets/audio/score/school.m4a', import.meta.url), gain: .24},
  'school-run': {url: new URL('../assets/audio/score/school-run.m4a', import.meta.url), gain: .33},
  morgue: {url: new URL('../assets/audio/score/morgue.m4a', import.meta.url), gain: .23},
  randall: {url: new URL('../assets/audio/score/randall.m4a', import.meta.url), gain: .30},
  safe: {url: new URL('../assets/audio/score/safe.m4a', import.meta.url), gain: .33},
};

// Warm only the tracks for the current sequence. Fetching never holds up a scene.
const PREPARE = {
  'CF-S02': ['arrival'],
  'CF-S05': ['woodland', 'woodland-run'],
  'CF-S10': ['school', 'school-run'],
  'CF-S11': ['school', 'school-run'],
  'CF-S15': ['morgue'],
  'CF-S16': ['morgue'],
  'CF-S18': ['randall'],
  'CF-S19': ['randall'],
  'CF-S21': ['safe'],
};
const PURSUIT = new Set(['chase', 'rage_chase', 'corn_rush']);
const SAFE_LATCH_LEAD = .13;
const SAFE_LATCH_TAIL = .59;

function cueFor(p) {
  const e = p.encounter;
  if (p.encounterStatus === 'captured' || p.encounterStatus === 'completed') return null;
  switch (p.sceneId) {
    case 'CF-S02':
      return p.legacyFrame?.driving?.parked && !p.actionResults?.arrivalHandoff?.skipped ? 'arrival' : null;
    case 'CF-S03':
      return p.actionResults?.arrivalHandoff?.skipped === false &&
        (p.farmDog?.phase === 'approach' || p.farmDog?.phase === 'brace') ? 'arrival' : null;
    case 'CF-S05':
      if (p.fieldActive) return e?.runEnabled ? (PURSUIT.has(e.enemy?.state) ? 'woodland-run' : 'woodland') : null;
      if (e?.state === 'fleeing') return 'woodland-run';
      return e?.state === 'searching' || e?.state === 'free' ? 'woodland' : null;
    case 'CF-S11':
      if (e?.phase === 'explore' && e.status === 'running') return 'school';
      return e?.phase === 'chase' && e.status === 'running' ? 'school-run' : null;
    case 'CF-S16':
      return e?.phase === 'search' || e?.phase === 'pulling' || e?.phase === 'opening' ? 'morgue' : null;
    case 'CF-S19':
      return p.fieldActive && e?.runEnabled ? 'randall' : null;
    case 'CF-S21': {
      const age = p.time - p.reveal?.latchedAt;
      return age >= SAFE_LATCH_LEAD && age < SAFE_LATCH_TAIL ? 'safe' : null;
    }
    default:
      return null;
  }
}

function mixLevel(p, id, speaking, quiet) {
  let gain = TRACKS[id].gain;
  if (quiet) gain *= .7;
  if (speaking) gain *= .24;
  if (p.soundCaption === '[Two taps.]') gain *= .3;
  if (id === 'arrival' && p.farmDog?.phase === 'brace') return 0;
  const e = p.encounter;
  if (id === 'morgue' && (p.scoreDoorActive || e.phase !== 'search' ||
    (e.rattleAge != null && e.rattleAge < .62))) return 0;
  if ((id === 'randall' || id === 'woodland') && e.hidden) gain *= .38;
  return gain;
}

/** A single score source on the story mix. The scene clock owns every start. */
export function createStoryScore(audio) {
  const buffers = new Map();
  const requests = new Map();
  const failed = new Set();
  let current = null;
  let safeEntry = null;
  let disposed = false;

  function load(id) {
    if (buffers.has(id) || requests.has(id) || failed.has(id)) return;
    const request = new AbortController();
    requests.set(id, request);
    const timer = setTimeout(() => request.abort(), 5000);
    void decodeLocalSample({url: TRACKS[id].url, context: audio.ctx, signal: request.signal, maxBytes: 48000})
      .then(buffer => { if (!disposed) buffers.set(id, buffer); })
      .catch(() => { if (!disposed) failed.add(id); })
      .finally(() => { clearTimeout(timer); requests.delete(id); });
  }

  function release(voice, ended = false) {
    if (current !== voice) return;
    current = null;
    voice.source.onended = null;
    if (!ended) voice.source.stop();
    voice.source.disconnect();
    voice.level.disconnect();
  }

  function stop() { if (current) release(current); }

  function fadeOut() {
    if (!current || current.stopping) return;
    const now = audio.ctx.currentTime;
    current.stopping = true;
    current.gain = 0;
    current.level.gain.setTargetAtTime(0, now, .009);
    current.source.stop(now + .05);
  }

  function sync(frame, {blocked = false, quiet = false, speaking = false} = {}) {
    const ctx = audio.ctx;
    if (disposed || blocked || ctx?.state !== 'running' || !audio.lifecycle?.active ||
        !audio.master || audio.muted || audio.volume <= 0 || frame.recapping) { stop(); return; }
    const p = frame.presentation;
    if (!p?.ready || frame.state.status !== 'active') {
      // Keep the single live cue through the naturally retained roadside world.
      const handoff = frame.heldOpening?.actionResults?.arrivalHandoff;
      if (!(handoff?.exitComplete && !handoff.skipped && current?.id === 'arrival')) fadeOut();
      return;
    }
    for (const id of PREPARE[p.sceneId] || []) load(id);
    const id = frame.title && !frame.title.acknowledged ? null : cueFor(p);
    const key = id === 'arrival' ? `arrival:${p.token.runId}` : `${p.token.runId}:${p.token.entryId}:${id}`;
    if (current && current.key !== key) fadeOut();
    if (!id || (current && (current.stopping || current.key !== key))) return;
    const buffer = buffers.get(id);
    if (!buffer) return;
    const now = ctx.currentTime;
    const gain = mixLevel(p, id, speaking, quiet);
    if (current) {
      if (gain !== current.gain) {
        current.level.gain.setTargetAtTime(gain, now, gain === 0 ? .045 : .14);
        current.gain = gain;
      }
      return;
    }
    // The latch cue is a one-shot. A pause or a repaint cannot play it twice.
    const oneShot = id === 'safe';
    if (oneShot && safeEntry === key) return;
    const offset = oneShot ? p.time - p.reveal.latchedAt - SAFE_LATCH_LEAD : 0;
    if (offset >= buffer.duration) return;
    const source = ctx.createBufferSource();
    const level = ctx.createGain();
    const voice = {id, key, source, level, gain, stopping: false};
    source.buffer = buffer;
    source.loop = !oneShot;
    level.gain.setValueAtTime(0, now);
    level.gain.setTargetAtTime(gain, now, .035);
    source.connect(level).connect(audio.master);
    current = voice;
    source.onended = () => release(voice, true);
    source.start(now, offset);
    if (oneShot) safeEntry = key;
  }

  return {
    sync, stop,
    isPlaying: id => current?.id === id && !current.stopping,
    diagnostics: () => ({track: current?.stopping ? null : current?.id ?? null,
      gain: current?.gain ?? 0, activeSources: Number(!!current), failed: [...failed]}),
    dispose() {
      disposed = true;
      stop();
      for (const request of requests.values()) request.abort();
      buffers.clear();
    },
  };
}
