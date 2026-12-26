// Web Audio API FX (Engine Purr, FM Static Burst, Ambient Synth Pad)
// + Live Multiverse Car Radio (Radio Browser API + HTML5 <audio> without CORS)

export class SoundFXEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.padGain = null;
    this.padOscs = [];
    this.muted = false;
    this.initialized = false;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.7;
    this.masterGain.connect(this.ctx.destination);

    // Subtle relaxing engine purr
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.03;
    const engineFilter = this.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 180;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'triangle';
    this.engineOsc1.frequency.value = 55;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'sine';
    this.engineOsc2.frequency.value = 110;

    this.engineOsc1.connect(engineFilter);
    this.engineOsc2.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc1.start();
    this.engineOsc2.start();

    // Soft ambient synth pad fallback
    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0.001;
    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 520;
    padFilter.connect(this.padGain);
    this.padGain.connect(this.masterGain);

    const freqs = [130.81, 196.00, 246.94, 329.63];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = (idx - 1.5) * 6;
      osc.connect(padFilter);
      osc.start();
      this.padOscs.push(osc);
    });

    this.initialized = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
    }
  }

  updateEngine(speedRatio) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const baseFreq = 48 + speedRatio * 74;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.025 + speedRatio * 0.045, now, 0.1);
  }

  setPadActive(active) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.padGain.gain.setTargetAtTime(active ? 0.09 : 0.0001, now, 0.6);
  }

  playStaticBurst(duration = 0.4) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const sampleRate = this.ctx.sampleRate;
    const frameCount = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      const env = Math.sin((i / frameCount) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.9;

    const g = this.ctx.createGain();
    g.gain.value = 0.32;

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start();
  }

  playThunder() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const duration = 2.6;
    const sr = this.ctx.sampleRate;
    const frameCount = Math.floor(sr * duration);
    const buffer = this.ctx.createBuffer(1, frameCount, sr);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      const t = i / frameCount;
      // Two rolling swells + exponential decay
      const swell = Math.exp(-t * 2.4) * (0.65 + 0.35 * Math.sin(t * 14.0));
      data[i] = (Math.random() * 2 - 1) * swell;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, this.ctx.currentTime);
    lp.frequency.exponentialRampToValueAtTime(55, this.ctx.currentTime + duration);

    const g = this.ctx.createGain();
    g.gain.value = 0.42;

    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start();
  }
}

export class MultiverseRadio {
  constructor(soundFX, ui) {
    this.soundFX = soundFX;
    this.ui = ui;
    this.audio = new Audio();
    this.audio.preload = 'none';
    // Do NOT set crossOrigin="anonymous" so streams without CORS headers play cleanly.

    this.stations = [];
    this.stationIdx = 0;
    this.currentTag = 'synthwave';
    this.stallTimer = null;
    this.fadeInterval = null;
    this.isFadingOut = false;
    this.muted = false;
    this.started = false;
    this.fetchAbort = null;
    this._featureClock = 0;
    this.audioFeatures = {
      bass: 0,
      mid: 0,
      high: 0,
      energy: 0,
      beatPulse: 0,
      chorus: 0.5,
      bpm: 110
    };

    this.audio.addEventListener('playing', () => {
      this.clearStallTimer();
      this.soundFX.setPadActive(false);
      this.fadeVolume(1.0, 400);
      const st = this.stations[this.stationIdx];
      this.ui.setRadioState('live', st ? st.name : 'Live FM');
    });

    this.audio.addEventListener('timeupdate', () => {
      const st = this.stations[this.stationIdx];
      if (st && st.source === 'MIX' && !this.isFadingOut && this.audio.currentTime >= 27.2) {
        this.isFadingOut = true;
        this.fadeVolume(0, 1400, () => {
          this.isFadingOut = false;
          this.skipNext(false);
        });
      }
    });

    this.audio.addEventListener('ended', () => {
      this.clearStallTimer();
      this.isFadingOut = false;
      this.skipNext(false);
    });

    this.audio.addEventListener('waiting', () => {
      this.soundFX.setPadActive(true);
      this.startStallWatchdog();
    });

    this.audio.addEventListener('error', () => {
      this.clearStallTimer();
      this.skipNext(false);
    });
  }

  start() {
    this.started = true;
    this.tuneToTag(this.currentTag, true);
  }

  setMuted(m) {
    this.muted = m;
    this.audio.muted = m;
  }

  clearStallTimer() {
    if (this.stallTimer) {
      clearTimeout(this.stallTimer);
      this.stallTimer = null;
    }
  }

  startStallWatchdog() {
    this.clearStallTimer();
    this.stallTimer = setTimeout(() => {
      if (this.started && this.stations.length > 0) {
        this.skipNext(false);
      }
    }, 6500);
  }

  fadeVolume(target, durationMs = 400, onDone = null) {
    if (this.fadeRaf) {
      cancelAnimationFrame(this.fadeRaf);
      this.fadeRaf = null;
    }
    const startVol = this.audio.volume;
    const startTime = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - startTime) / Math.max(durationMs, 1));
      this.audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * t));
      if (t < 1) {
        this.fadeRaf = requestAnimationFrame(tick);
      } else {
        this.fadeRaf = null;
        if (onDone) onDone();
      }
    };
    this.fadeRaf = requestAnimationFrame(tick);
  }

  async fetchSomaFM(tag, signal) {
    const channelMap = {
      synthwave: ['vaporwaves', 'defcon', 'beatblender', 'cliqhop'],
      electronic: ['beatblender', 'cliqhop', 'thetrip', 'fluid'],
      ambient: ['dronezone', 'deepspaceone', 'spacestation', 'groovesalad'],
      space: ['deepspaceone', 'spacestation', 'dronezone', 'n5md'],
      lofi: ['groovesalad', 'gsclassic', 'lush', 'vaporwaves'],
      citypop: ['vaporwaves', 'lush', 'indiepop', 'groovesalad'],
      chillhop: ['fluid', 'groovesalad', 'beatblender', 'secretagent'],
      jazz: ['secretagent', 'sonicuniverse', 'illstreet', 'groovesalad'],
      indie: ['indiepop', 'bagel', 'u80s', 'covers'],
      chillout: ['groovesalad', 'lush', 'suburbsofgoa', 'thistle']
    };
    try {
      const res = await fetch('https://api.somafm.com/channels.json', { signal });
      if (!res.ok) return [];
      const json = await res.json();
      const channels = Array.isArray(json.channels) ? json.channels : [];
      const preferred = channelMap[tag] || ['groovesalad', 'spacestation', 'vaporwaves'];
      const picked = channels.filter((c) => preferred.includes(c.id));
      const pool = picked.length > 0 ? picked : channels.slice(0, 6);
      return pool.map((c) => ({
        name: `SomaFM: ${c.title}`,
        url_resolved: `https://ice1.somafm.com/${c.id}-128-mp3`,
        source: 'SOMAFM'
      }));
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      return [];
    }
  }

  async fetchItunesMix(tag, signal) {
    const termMap = {
      synthwave: ['synthwave retrowave', 'kavinsky', 'timecop1983', 'gunship'],
      electronic: ['electronic chill', 'odesza', 'bonobo', 'flume'],
      ambient: ['ambient space music', 'brian eno', 'stars of the lid', 'tycho'],
      space: ['space ambient', 'carbon based lifeforms', 'stellardrone'],
      lofi: ['lofi beats', 'nujabes', 'jinsang', 'chillhop'],
      citypop: ['city pop', 'tatsuro yamashita', 'mariya takeuchi', 'future funk'],
      chillhop: ['chillhop instrumental', 'jdilla', 'emancipator', 'khruangbin'],
      jazz: ['nu jazz lounge', 'kamasi washington', 'badbadnotgood', 'chet baker'],
      indie: ['dream pop indie', 'tame impala', 'beach house', 'men i trust'],
      chillout: ['chillout balearic', 'zero 7', 'air french band', 'thievery corporation']
    };
    const terms = termMap[tag] || ['chill electronic'];
    const term = terms[Math.floor(Math.random() * terms.length)];
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=25`;
      const res = await fetch(url, { signal });
      if (!res.ok) return [];
      const json = await res.json();
      const results = Array.isArray(json.results) ? json.results : [];
      return results
        .filter((r) => r.previewUrl && r.previewUrl.startsWith('https://'))
        .map((r) => ({
          name: `${r.artistName} — ${r.trackName}`,
          url_resolved: r.previewUrl,
          source: 'MIX'
        }));
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      return [];
    }
  }

  async fetchRadioBrowser(tag, signal) {
    const tagVariants = {
      synthwave: ['synthwave', 'retrowave', 'outrun'],
      electronic: ['electronic', 'house', 'chillout'],
      ambient: ['ambient', 'drone', 'downtempo'],
      space: ['space', 'ambient', 'psytrance'],
      lofi: ['lofi', 'chillhop', 'hiphop'],
      citypop: ['citypop', 'jpop', '80s'],
      chillhop: ['chillhop', 'lofi', 'triphop'],
      jazz: ['jazz', 'smooth jazz', 'bossa nova'],
      indie: ['indie', 'dreampop', 'alternative'],
      chillout: ['chillout', 'lounge', 'downtempo']
    };
    const variants = tagVariants[tag] || [tag];
    const chosenTag = variants[Math.floor(Math.random() * variants.length)];
    const query = `hidebroken=true&is_https=true&order=random&limit=25&tag=${encodeURIComponent(chosenTag)}`;
    const mirrors = [
      `https://de1.api.radio-browser.info/json/stations/search?${query}`,
      `https://fi1.api.radio-browser.info/json/stations/search?${query}`,
      `https://at1.api.radio-browser.info/json/stations/search?${query}`
    ];

    for (const url of mirrors) {
      try {
        const res = await fetch(url, { signal });
        if (!res.ok) continue;
        const json = await res.json();
        if (Array.isArray(json) && json.length > 0) {
          const valid = json
            .filter((s) => s.url_resolved && s.url_resolved.startsWith('https://'))
            .map((s) => ({
              name: s.name || 'Multiverse FM',
              url_resolved: s.url_resolved,
              source: 'FM'
            }));
          if (valid.length > 0) return valid;
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err;
      }
    }
    return [];
  }

  async tuneToTag(tag, playStatic = false) {
    this.currentTag = tag;
    if (!this.started) return;

    if (playStatic) this.soundFX.playStaticBurst(0.4);
    this.soundFX.setPadActive(true);
    this.ui.setRadioState('tuning', `Tuning #${tag}...`);

    if (this.fetchAbort) this.fetchAbort.abort();
    this.fetchAbort = new AbortController();
    const { signal } = this.fetchAbort;

    let combined = [];
    try {
      const [soma, itunes, rb] = await Promise.allSettled([
        this.fetchSomaFM(tag, signal),
        this.fetchItunesMix(tag, signal),
        this.fetchRadioBrowser(tag, signal)
      ]);
      const sList = soma.status === 'fulfilled' ? soma.value : [];
      const iList = itunes.status === 'fulfilled' ? itunes.value : [];
      const rList = rb.status === 'fulfilled' ? rb.value : [];

      const shuffle = (arr) => {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
      };
      shuffle(sList);
      shuffle(iList);
      shuffle(rList);

      // Rotate which source leads (Radio Browser, iTunes Mix, or SomaFM) so it never defaults to SomaFM every time
      const sources = [rList, iList, sList];
      const leadOffset = Math.floor(Math.random() * 3);
      const maxLen = Math.max(sList.length, iList.length, rList.length);
      for (let i = 0; i < maxLen; i++) {
        for (let s = 0; s < 3; s++) {
          const list = sources[(s + leadOffset) % 3];
          if (i < list.length) combined.push(list[i]);
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
    }

    if (combined.length === 0) {
      this.stations = [];
      this.ui.setRadioState('fallback', `Ambient Synth Pad (${tag})`);
      this.soundFX.setPadActive(true);
      try { this.audio.pause(); } catch (_) {}
      return;
    }

    this.stations = combined;
    this.stationIdx = 0;
    this.playCurrentStation();
  }

  playCurrentStation() {
    if (!this.started || this.stations.length === 0) return;
    const st = this.stations[this.stationIdx];
    this.ui.setRadioState('tuning', `${st.name || 'Multiverse FM'}`);
    this.soundFX.setPadActive(true);
    this.startStallWatchdog();
    this.isFadingOut = false;

    const startNext = () => {
      try {
        this.audio.volume = 0;
        this.audio.src = st.url_resolved;
        this.audio.muted = this.muted;
        const p = this.audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.skipNext(false);
          });
        }
      } catch (_) {
        this.skipNext(false);
      }
    };

    if (!this.audio.paused && this.audio.volume > 0.05) {
      this.fadeVolume(0, 320, startNext);
    } else {
      startNext();
    }
  }

  skipNext(userTriggered = true) {
    if (!this.started) return;
    if (userTriggered) this.soundFX.playStaticBurst(0.35);
    if (this.stations.length === 0) {
      this.tuneToTag(this.currentTag, false);
      return;
    }
    this.stationIdx = (this.stationIdx + 1) % this.stations.length;
    if (this.stationIdx === 0 && !userTriggered) {
      this.clearStallTimer();
      this.ui.setRadioState('fallback', `Ambient Synth Pad (${this.currentTag})`);
      this.soundFX.setPadActive(true);
      return;
    }
    this.playCurrentStation();
  }

  skipPrev() {
    if (!this.started) return;
    this.soundFX.playStaticBurst(0.35);
    if (this.stations.length === 0) return;
    this.stationIdx = (this.stationIdx - 1 + this.stations.length) % this.stations.length;
    this.playCurrentStation();
  }

  getVibeTempoMultiplier() {
    const tag = (this.currentTag || '').toLowerCase();
    const st = this.stations[this.stationIdx];
    const name = (st && st.name ? st.name : '').toLowerCase();

    if (/dnb|drum|edm|hard|fast|techno|trance|turbo|rave/.test(name)) return 1.24;
    if (/synth|electro|retro|wave|pop|dance/.test(name)) return 1.12;
    if (/ambient|sleep|space|meditat|drone|slow|deep/.test(name)) return 0.88;
    if (/lofi|chill|jazz|smooth|cafe|relax/.test(name)) return 0.93;

    if (tag === 'synthwave' || tag === 'electronic') return 1.12;
    if (tag === 'ambient' || tag === 'space') return 0.88;
    if (tag === 'lofi' || tag === 'chillhop' || tag === 'jazz') return 0.93;
    return 1.0;
  }

  getTagBpm() {
    const tag = (this.currentTag || '').toLowerCase();
    const map = {
      synthwave: 118,
      electronic: 124,
      citypop: 112,
      indie: 108,
      chillout: 96,
      jazz: 92,
      chillhop: 88,
      lofi: 82,
      space: 68,
      ambient: 60
    };
    const base = map[tag] || 105;
    return base * this.getVibeTempoMultiplier();
  }

  // Produces normalized, smoothed audio features (0..1) decoupled from
  // the world renderer. Syncs to the active radio tag's tempo and playback
  // state without requiring CORS headers on third-party FM streams.
  getAudioFeatures(dt) {
    const bpm = this.getTagBpm();
    const beatsPerSec = bpm / 60;
    this._featureClock += dt * beatsPerSec;

    const isPlayingLive = this.started && !this.muted && !this.audio.paused && this.audio.volume > 0.05;
    const activeScale = !this.started ? 0.28 : (this.muted ? 0.18 : (isPlayingLive ? 1.0 : 0.45));

    const beatFrac = this._featureClock % 1;
    const barPhase = (this._featureClock * 0.25) % 1;
    // Slow 16-bar musical arc: breakdown (0.35) <-> chorus (1.0)
    const chorus = 0.675 + 0.325 * Math.sin(this._featureClock * (Math.PI * 2 / 64));

    const kick = Math.pow(Math.max(0, 1 - beatFrac * 1.45), 2.8);
    const snare = Math.pow(Math.max(0, 1 - (((beatFrac + 0.5) % 1) * 1.8)), 3.2) * 0.7;
    const melodic = 0.5 + 0.5 * Math.sin(this._featureClock * Math.PI * 0.5);
    const shimmer = 0.5 + 0.5 * Math.sin(this._featureClock * Math.PI * 2.0 + 0.8);

    const targetBass = Math.min(1, kick * (0.65 + 0.35 * chorus)) * activeScale;
    const targetMid = Math.min(1, (0.35 * melodic + 0.65 * snare) * (0.55 + 0.45 * chorus)) * activeScale;
    const targetHigh = Math.min(1, shimmer * (0.45 + 0.55 * chorus)) * activeScale;
    const targetEnergy = Math.min(1, (0.45 * targetBass + 0.35 * targetMid + 0.20 * targetHigh));

    const smooth = (curr, target, rate) => curr + (target - curr) * Math.min(1, dt * rate);
    const f = this.audioFeatures;
    f.bass = smooth(f.bass, targetBass, 14);
    f.mid = smooth(f.mid, targetMid, 9);
    f.high = smooth(f.high, targetHigh, 11);
    f.energy = smooth(f.energy, targetEnergy, 6);
    f.beatPulse = kick * activeScale * chorus;
    f.chorus = chorus;
    f.bpm = bpm;
    return f;
  }
}
