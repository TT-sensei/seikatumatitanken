(() => {
  // src/audio.ts
  function getTimeBand(timeMinutes) {
    const hour = timeMinutes / 60 % 24;
    if (hour >= 18.5 || hour < 5.5) return "night";
    if (hour >= 16) return "dusk";
    if (hour < 11.5) return "morning";
    return "afternoon";
  }
  function clampFreq(hz) {
    return Math.max(24, Math.min(18e3, hz));
  }
  var SoundEngine = class {
    ctx = null;
    masterGain = null;
    compressor = null;
    indoorFilter = null;
    bgmGain = null;
    enabled = true;
    bgmTimer = null;
    stepIndex = 0;
    lastStepTime = 0;
    noiseBuffer = null;
    ambientGraph = null;
    ambientTimer = null;
    ambientSessionId = 0;
    lastEveningChimeAt = 0;
    lastOwlHootAt = 0;
    env = {
      season: "spring",
      weather: "sunny",
      timeMinutes: 9 * 60 + 30,
      mapId: "town"
    };
    isEnabled() {
      return this.enabled;
    }
    setEnabled(value) {
      const changed = this.enabled !== value;
      this.enabled = value;
      if (!value) {
        this.stopBgm();
        this.stopAmbient();
        if (this.ctx && this.masterGain) {
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setTargetAtTime(1e-4, now, 0.03);
        }
      } else if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {
          });
        }
        if (this.masterGain) {
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setTargetAtTime(1, now, 0.04);
        }
        this.startBgm();
        this.startAmbient();
        if (changed) {
          this.applyEnvironmentTargets(true);
        }
      }
    }
    setEnvironment(next) {
      const prevBand = getTimeBand(this.env.timeMinutes);
      const nextBand = getTimeBand(next.timeMinutes);
      const majorChange = this.env.season !== next.season || this.env.weather !== next.weather || prevBand !== nextBand;
      const indoorChange = this.env.mapId !== "town" !== (next.mapId !== "town");
      this.env = { ...next };
      if (!this.enabled || !this.ctx) return;
      if (majorChange || indoorChange) {
        this.applyEnvironmentTargets(false);
      }
      if (majorChange && this.ambientGraph) {
        this.rescheduleAmbientSoon(240);
      }
    }
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          this.ctx = new AC();
          this.setupMasterBus();
        }
      }
      if (!this.ctx) return;
      if (this.ctx.state === "running" && (!this.enabled || this.ambientGraph !== null)) {
        return;
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().then(() => {
          if (this.enabled) {
            this.startBgm();
            this.startAmbient();
          }
        }).catch(() => {
        });
      }
      if (this.enabled) {
        if (this.masterGain) {
          const now = this.ctx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setTargetAtTime(1, now, 0.04);
        }
        this.startBgm();
        this.startAmbient();
      }
    }
    setupMasterBus() {
      if (!this.ctx) return;
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 5e-3;
      compressor.release.value = 0.18;
      const masterGain = this.ctx.createGain();
      masterGain.gain.value = this.enabled ? 1 : 1e-4;
      const indoorFilter = this.ctx.createBiquadFilter();
      indoorFilter.type = "lowpass";
      indoorFilter.frequency.value = this.env.mapId === "town" ? 18e3 : 1350;
      indoorFilter.Q.value = 0.55;
      const bgmGain = this.ctx.createGain();
      bgmGain.gain.value = this.env.weather === "rainy" ? 0.11 : 0.15;
      indoorFilter.connect(masterGain);
      bgmGain.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.compressor = compressor;
      this.masterGain = masterGain;
      this.indoorFilter = indoorFilter;
      this.bgmGain = bgmGain;
      this.noiseBuffer = this.createSoftNoiseBuffer(this.ctx, 3.5);
    }
    createSoftNoiseBuffer(ctx2, seconds) {
      const length = Math.max(1, Math.floor(ctx2.sampleRate * seconds));
      const buffer = ctx2.createBuffer(1, length, ctx2.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
        data[i] = Math.max(-1, Math.min(1, pink));
      }
      const fadeLen = Math.min(2048, Math.floor(length * 0.05));
      for (let i = 0; i < fadeLen; i++) {
        const t = i / fadeLen;
        data[i] = data[i] * t + data[length - fadeLen + i] * (1 - t);
      }
      return buffer;
    }
    playTone(freq, duration, type, volume, delay = 0, slideTo) {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(clampFreq(freq), now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(clampFreq(slideTo), now + duration);
      }
      gain.gain.setValueAtTime(1e-4, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.025);
    }
    // ==================== BGM ====================
    startBgm() {
      if (!this.enabled || !this.ctx) return;
      if (this.bgmTimer === null) {
        const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 440, 523.25];
        this.bgmTimer = window.setInterval(() => {
          if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;
          const m = melody[this.stepIndex % melody.length];
          this.playTone(m, 0.36, "triangle", 0.018);
          this.stepIndex++;
        }, 540);
      }
    }
    stopBgm() {
      if (this.bgmTimer !== null) {
        window.clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
    // ==================== AMBIENT SOUNDSCAPE ====================
    startAmbient() {
      if (!this.enabled || !this.ctx || !this.indoorFilter || !this.noiseBuffer) return;
      if (!this.ambientGraph) {
        this.ambientSessionId += 1;
        this.ambientGraph = this.buildAmbientGraph(this.ctx, this.indoorFilter, this.noiseBuffer);
        this.applyEnvironmentTargets(true);
      }
      if (this.ambientTimer === null) {
        this.rescheduleAmbientSoon(260);
      }
    }
    stopAmbient() {
      this.ambientSessionId += 1;
      if (this.ambientTimer !== null) {
        window.clearTimeout(this.ambientTimer);
        this.ambientTimer = null;
      }
      const graph = this.ambientGraph;
      this.ambientGraph = null;
      if (!graph || !this.ctx) return;
      const now = this.ctx.currentTime;
      try {
        graph.out.gain.cancelScheduledValues(now);
        graph.out.gain.setValueAtTime(Math.max(1e-4, graph.out.gain.value), now);
        graph.out.gain.exponentialRampToValueAtTime(1e-4, now + 0.05);
      } catch {
      }
      window.setTimeout(() => {
        for (const src of graph.sources) {
          try {
            src.stop();
            src.disconnect();
          } catch {
          }
        }
        try {
          graph.out.disconnect();
        } catch {
        }
      }, 75);
    }
    buildAmbientGraph(ctx2, destination, noiseBuffer) {
      const now = ctx2.currentTime;
      const out = ctx2.createGain();
      out.gain.setValueAtTime(1e-4, now);
      out.connect(destination);
      const rainSource = ctx2.createBufferSource();
      rainSource.buffer = noiseBuffer;
      rainSource.loop = true;
      const rainLp = ctx2.createBiquadFilter();
      rainLp.type = "lowpass";
      rainLp.frequency.value = 1400;
      rainLp.Q.value = 0.5;
      const rainBodyBp = ctx2.createBiquadFilter();
      rainBodyBp.type = "peaking";
      rainBodyBp.frequency.value = 780;
      rainBodyBp.Q.value = 0.8;
      rainBodyBp.gain.value = 4;
      const rainGain = ctx2.createGain();
      rainGain.gain.value = 1e-4;
      rainSource.connect(rainLp);
      rainLp.connect(rainBodyBp);
      rainBodyBp.connect(rainGain);
      rainGain.connect(out);
      rainSource.start(now, Math.random() * 1.5);
      const rainAirSource = ctx2.createBufferSource();
      rainAirSource.buffer = noiseBuffer;
      rainAirSource.loop = true;
      const rainAirBp = ctx2.createBiquadFilter();
      rainAirBp.type = "bandpass";
      rainAirBp.frequency.value = 3100;
      rainAirBp.Q.value = 0.85;
      const rainAirGain = ctx2.createGain();
      rainAirGain.gain.value = 1e-4;
      rainAirSource.connect(rainAirBp);
      rainAirBp.connect(rainAirGain);
      rainAirGain.connect(out);
      rainAirSource.start(now, Math.random() * 1.5);
      const windSource = ctx2.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;
      const windBp = ctx2.createBiquadFilter();
      windBp.type = "bandpass";
      windBp.frequency.value = 540;
      windBp.Q.value = 1.2;
      const windGain = ctx2.createGain();
      windGain.gain.value = 1e-4;
      const windLfo = ctx2.createOscillator();
      windLfo.type = "sine";
      windLfo.frequency.value = 0.11;
      const windLfoGain = ctx2.createGain();
      windLfoGain.gain.value = 140;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windBp.frequency);
      const windAmpLfo = ctx2.createOscillator();
      windAmpLfo.type = "sine";
      windAmpLfo.frequency.value = 0.075;
      const windAmpLfoGain = ctx2.createGain();
      windAmpLfoGain.gain.value = 0.32;
      const windModGain = ctx2.createGain();
      windModGain.gain.value = 1;
      windAmpLfo.connect(windAmpLfoGain);
      windAmpLfoGain.connect(windModGain.gain);
      windSource.connect(windBp);
      windBp.connect(windModGain);
      windModGain.connect(windGain);
      windGain.connect(out);
      windSource.start(now, Math.random() * 1.5);
      windLfo.start(now);
      windAmpLfo.start(now);
      const sunnyAirSource = ctx2.createBufferSource();
      sunnyAirSource.buffer = noiseBuffer;
      sunnyAirSource.loop = true;
      const sunnyAirBp = ctx2.createBiquadFilter();
      sunnyAirBp.type = "bandpass";
      sunnyAirBp.frequency.value = 520;
      sunnyAirBp.Q.value = 0.55;
      const sunnyAirGain = ctx2.createGain();
      sunnyAirGain.gain.value = 1e-4;
      sunnyAirSource.connect(sunnyAirBp);
      sunnyAirBp.connect(sunnyAirGain);
      sunnyAirGain.connect(out);
      sunnyAirSource.start(now, Math.random() * 1.5);
      const townAmbienceSource = ctx2.createBufferSource();
      townAmbienceSource.buffer = noiseBuffer;
      townAmbienceSource.loop = true;
      const townAmbienceBp = ctx2.createBiquadFilter();
      townAmbienceBp.type = "bandpass";
      townAmbienceBp.frequency.value = 340;
      townAmbienceBp.Q.value = 0.9;
      const townAmbienceGain = ctx2.createGain();
      townAmbienceGain.gain.value = 1e-4;
      townAmbienceSource.connect(townAmbienceBp);
      townAmbienceBp.connect(townAmbienceGain);
      townAmbienceGain.connect(out);
      townAmbienceSource.start(now, Math.random() * 1.5);
      return {
        out,
        rainGain,
        rainAirGain,
        windBp,
        windGain,
        windLfoGain,
        windAmpLfoGain,
        sunnyAirGain,
        townAmbienceBp,
        townAmbienceGain,
        sources: [
          rainSource,
          rainAirSource,
          windSource,
          windLfo,
          windAmpLfo,
          sunnyAirSource,
          townAmbienceSource
        ]
      };
    }
    applyEnvironmentTargets(immediate) {
      if (!this.ctx || !this.ambientGraph || !this.indoorFilter || !this.bgmGain) return;
      const now = this.ctx.currentTime;
      const tau = immediate ? 0.08 : 0.35;
      const g = this.ambientGraph;
      const isIndoor = this.env.mapId !== "town";
      const isRainy = this.env.weather === "rainy";
      const band = getTimeBand(this.env.timeMinutes);
      this.indoorFilter.frequency.setTargetAtTime(isIndoor ? 1350 : 18e3, now, tau);
      g.out.gain.setTargetAtTime(isIndoor ? 0.52 : 1, now, tau);
      const bgmLevel = isRainy ? 0.105 : band === "night" ? 0.115 : band === "dusk" ? 0.135 : 0.15;
      this.bgmGain.gain.setTargetAtTime(bgmLevel, now, tau);
      const rainBody = isRainy ? band === "night" ? 0.135 : 0.155 : 1e-4;
      const rainShimmer = isRainy ? band === "night" ? 0.032 : 0.044 : 1e-4;
      g.rainGain.gain.setTargetAtTime(rainBody, now, tau);
      g.rainAirGain.gain.setTargetAtTime(rainShimmer, now, tau);
      const sunnyAirLevel = isRainy ? 3e-3 : band === "morning" ? 0.022 : band === "afternoon" ? 0.024 : band === "dusk" ? 0.015 : 8e-3;
      g.sunnyAirGain.gain.setTargetAtTime(sunnyAirLevel, now, tau);
      const townLevel = isRainy ? 1e-4 : band === "afternoon" ? 0.024 : band === "morning" ? 0.014 : band === "dusk" ? 9e-3 : 1e-4;
      const townFreq = band === "afternoon" ? 360 : band === "morning" ? 420 : 300;
      g.townAmbienceBp.frequency.setTargetAtTime(townFreq, now, tau);
      g.townAmbienceGain.gain.setTargetAtTime(townLevel, now, tau);
      const breeze = {
        spring: { freq: 540, q: 1.05, gain: isRainy ? 0.012 : 0.032, lfoFreq: 150, lfoAmp: 0.25 },
        summer: { freq: 680, q: 0.9, gain: isRainy ? 0.01 : 0.026, lfoFreq: 130, lfoAmp: 0.22 },
        autumn: { freq: 1120, q: 1.35, gain: isRainy ? 0.016 : 0.046, lfoFreq: 340, lfoAmp: 0.34 },
        winter: { freq: 420, q: 1.9, gain: isRainy ? 0.02 : 0.056, lfoFreq: 190, lfoAmp: 0.35 }
      }[this.env.season];
      const timeWindFreqMul = band === "night" ? 0.68 : band === "dusk" ? 0.84 : band === "morning" ? 1.06 : 1;
      const timeWindGainMul = band === "night" ? 0.65 : band === "dusk" ? 0.78 : band === "afternoon" ? 1.05 : 0.95;
      g.windBp.frequency.setTargetAtTime(clampFreq(breeze.freq * timeWindFreqMul), now, tau);
      g.windBp.Q.setTargetAtTime(breeze.q, now, tau);
      g.windGain.gain.setTargetAtTime(Math.max(1e-4, breeze.gain * timeWindGainMul), now, tau);
      g.windLfoGain.gain.setTargetAtTime(breeze.lfoFreq * timeWindFreqMul, now, tau);
      g.windAmpLfoGain.gain.setTargetAtTime(breeze.lfoAmp, now, tau);
    }
    rescheduleAmbientSoon(delayMs) {
      if (this.ambientTimer !== null) {
        window.clearTimeout(this.ambientTimer);
        this.ambientTimer = null;
      }
      if (!this.enabled || !this.ambientGraph) return;
      const session = this.ambientSessionId;
      this.ambientTimer = window.setTimeout(() => {
        if (session !== this.ambientSessionId) return;
        this.ambientTimer = null;
        this.tickAmbientScheduler();
      }, delayMs);
    }
    tickAmbientScheduler() {
      if (!this.enabled || !this.ctx || !this.ambientGraph) return;
      if (this.ctx.state !== "running") {
        this.rescheduleAmbientSoon(500);
        return;
      }
      const { season, weather, timeMinutes } = this.env;
      const band = getTimeBand(timeMinutes);
      const isRainy = weather === "rainy";
      if (isRainy) {
        this.playRainDrop(0.03 + Math.random() * 0.025);
        if (Math.random() < 0.42) {
          this.playRainDrop(0.018 + Math.random() * 0.018, 0.14 + Math.random() * 0.22);
        }
        if (Math.random() < 0.22) {
          this.triggerSeasonalVoice(season, band, 0.34);
        }
        this.rescheduleAmbientSoon(420 + Math.random() * 760);
        return;
      }
      this.triggerSeasonalVoice(season, band, 1);
      let nextDelay = 2300;
      if (band === "morning") {
        nextDelay = season === "winter" ? 2200 + Math.random() * 2e3 : 1450 + Math.random() * 1900;
      } else if (band === "afternoon") {
        nextDelay = season === "summer" ? 1900 + Math.random() * 2100 : 2300 + Math.random() * 2300;
      } else if (band === "dusk") {
        nextDelay = season === "autumn" || season === "summer" ? 1650 + Math.random() * 1950 : 2200 + Math.random() * 2200;
      } else {
        nextDelay = 1900 + Math.random() * 2300;
      }
      this.rescheduleAmbientSoon(nextDelay);
    }
    triggerSeasonalVoice(season, band, intensity) {
      if (!this.ctx || !this.ambientGraph) return;
      const nowMs = performance.now();
      if (band === "morning") {
        const r2 = Math.random();
        if (season === "spring") {
          if (r2 < 0.4) this.playWarblerSong(0.048 * intensity);
          else if (r2 < 0.72) this.playSparrowChirps(0.046 * intensity, 2 + Math.floor(Math.random() * 3));
          else this.playMorningBirdTrill(0.04 * intensity);
        } else if (season === "summer") {
          if (r2 < 0.42) this.playSparrowChirps(0.044 * intensity, 2 + Math.floor(Math.random() * 3));
          else if (r2 < 0.72) this.playMorningBirdTrill(0.038 * intensity);
          else this.playCicadaMinmin(0.026 * intensity);
        } else if (season === "autumn") {
          if (r2 < 0.5) this.playSparrowChirps(0.042 * intensity, 2 + Math.floor(Math.random() * 2));
          else if (r2 < 0.8) this.playMorningBirdTrill(0.036 * intensity);
          else this.playBreezeSwell(1180, 0.036 * intensity, 1);
        } else {
          if (r2 < 0.52) this.playSparrowChirps(0.036 * intensity, 2);
          else if (r2 < 0.8) this.playWinterAirChime(0.022 * intensity);
          else this.playBreezeSwell(460, 0.038 * intensity, 1.2);
        }
        return;
      }
      if (band === "afternoon") {
        const r2 = Math.random();
        if (season === "summer") {
          if (r2 < 0.48) this.playCicadaMinmin(0.04 * intensity);
          else if (r2 < 0.82) this.playCicadaTsuku(0.035 * intensity);
          else this.playBreezeSwell(660, 0.032 * intensity, 1.15);
        } else if (season === "spring") {
          if (r2 < 0.36) this.playSparrowChirps(0.036 * intensity, 2);
          else if (r2 < 0.64) this.playWarblerSong(0.038 * intensity);
          else this.playBreezeSwell(560, 0.034 * intensity, 1.25);
        } else if (season === "autumn") {
          if (r2 < 0.48) this.playBreezeSwell(1380, 0.042 * intensity, 1.15);
          else if (r2 < 0.76) this.playSparrowChirps(0.032 * intensity, 2);
          else this.playSuzumushiBell(0.026 * intensity);
        } else {
          if (r2 < 0.55) this.playBreezeSwell(420, 0.042 * intensity, 1.35);
          else this.playWinterAirChime(0.022 * intensity);
        }
        return;
      }
      if (band === "dusk") {
        if (nowMs - this.lastEveningChimeAt > 14e3 && Math.random() < 0.42) {
          this.lastEveningChimeAt = nowMs;
          this.playEveningChime(0.036 * intensity);
          return;
        }
        const r2 = Math.random();
        if (season === "autumn") {
          if (r2 < 0.45) this.playSuzumushiBell(0.038 * intensity);
          else if (r2 < 0.78) this.playMatsumushiChirp(0.036 * intensity);
          else this.playBreezeSwell(980, 0.032 * intensity, 1.2);
        } else if (season === "summer") {
          if (r2 < 0.52) this.playHigurashiChime(0.036 * intensity);
          else if (r2 < 0.82) this.playNightCricket(0.028 * intensity);
          else this.playBreezeSwell(560, 0.028 * intensity, 1.1);
        } else if (season === "spring") {
          if (r2 < 0.45) this.playBreezeSwell(480, 0.032 * intensity, 1.25);
          else this.playSparrowChirps(0.028 * intensity, 1 + Math.floor(Math.random() * 2));
        } else {
          if (r2 < 0.55) this.playBreezeSwell(390, 0.036 * intensity, 1.35);
          else this.playWinterAirChime(0.02 * intensity);
        }
        return;
      }
      if (nowMs - this.lastOwlHootAt > 11e3 && Math.random() < 0.28) {
        this.lastOwlHootAt = nowMs;
        this.playOwlHoot(0.038 * intensity);
        return;
      }
      const r = Math.random();
      if (season === "autumn") {
        if (r < 0.42) this.playSuzumushiBell(0.038 * intensity);
        else if (r < 0.74) this.playMatsumushiChirp(0.034 * intensity);
        else if (r < 0.9) this.playNightCricket(0.032 * intensity);
        else this.playBreezeSwell(360, 0.03 * intensity, 1.45);
      } else if (season === "summer") {
        if (r < 0.52) this.playNightCricket(0.036 * intensity);
        else if (r < 0.8) this.playSuzumushiBell(0.028 * intensity);
        else this.playBreezeSwell(380, 0.026 * intensity, 1.35);
      } else if (season === "spring") {
        if (r < 0.55) this.playNightCricket(0.028 * intensity);
        else this.playBreezeSwell(360, 0.028 * intensity, 1.4);
      } else {
        if (r < 0.62) this.playBreezeSwell(330, 0.034 * intensity, 1.55);
        else this.playWinterAirChime(0.018 * intensity);
      }
    }
    // ---------- Procedural Nature & Weather Voices ----------
    playRainDrop(volume, delay = 0) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime + delay;
      const baseFreq = 580 + Math.random() * 720;
      const dur = 0.055 + Math.random() * 0.03;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(clampFreq(baseFreq), now);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(baseFreq * 1.42), now + dur);
      gain.gain.setValueAtTime(1e-4, now);
      gain.gain.linearRampToValueAtTime(volume, now + 6e-3);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + dur);
      osc.connect(gain);
      gain.connect(this.ambientGraph.out);
      osc.start(now);
      osc.stop(now + dur + 0.015);
    }
    playSparrowChirps(volume, count) {
      if (!this.ctx || !this.ambientGraph) return;
      const base = 2250 + Math.random() * 550;
      for (let i = 0; i < count; i++) {
        const delay = i * (0.11 + Math.random() * 0.06);
        const now = this.ctx.currentTime + delay;
        const dur = 0.065 + Math.random() * 0.025;
        const f0 = base + (Math.random() * 260 - 130);
        const osc = this.ctx.createOscillator();
        const mod = this.ctx.createOscillator();
        const modGain = this.ctx.createGain();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(clampFreq(f0), now);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(f0 * 1.24), now + dur * 0.45);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(f0 * 0.92), now + dur);
        mod.type = "sine";
        mod.frequency.setValueAtTime(32, now);
        modGain.gain.setValueAtTime(55, now);
        mod.connect(modGain);
        modGain.connect(osc.frequency);
        gain.gain.setValueAtTime(1e-4, now);
        gain.gain.linearRampToValueAtTime(volume, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(1e-4, now + dur);
        osc.connect(gain);
        gain.connect(this.ambientGraph.out);
        osc.start(now);
        mod.start(now);
        osc.stop(now + dur + 0.015);
        mod.stop(now + dur + 0.015);
      }
    }
    playWarblerSong(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const osc1 = this.ctx.createOscillator();
      const g1 = this.ctx.createGain();
      osc1.type = "sine";
      const root = 1560 + Math.random() * 140;
      osc1.frequency.setValueAtTime(clampFreq(root), now);
      osc1.frequency.exponentialRampToValueAtTime(clampFreq(root * 1.08), now + 0.24);
      g1.gain.setValueAtTime(1e-4, now);
      g1.gain.linearRampToValueAtTime(volume * 0.72, now + 0.05);
      g1.gain.exponentialRampToValueAtTime(1e-4, now + 0.27);
      osc1.connect(g1);
      g1.connect(out);
      osc1.start(now);
      osc1.stop(now + 0.29);
      const phrases = [
        { t: 0.34, fStart: 1880, fEnd: 2380, dur: 0.08 },
        { t: 0.45, fStart: 2050, fEnd: 2680, dur: 0.09 },
        { t: 0.57, fStart: 2240, fEnd: 3020, dur: 0.14 }
      ];
      for (const p of phrases) {
        const t0 = now + p.t;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(clampFreq(p.fStart), t0);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(p.fEnd), t0 + p.dur * 0.7);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(p.fEnd * 0.94), t0 + p.dur);
        gain.gain.setValueAtTime(1e-4, t0);
        gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(1e-4, t0 + p.dur);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t0);
        osc.stop(t0 + p.dur + 0.015);
      }
    }
    playCicadaMinmin(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const dur = 1.45 + Math.random() * 0.45;
      const baseFreq = 3450 + Math.random() * 350;
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(clampFreq(baseFreq), now);
      osc.frequency.linearRampToValueAtTime(clampFreq(baseFreq * 1.05), now + dur * 0.35);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(baseFreq * 0.82), now + dur);
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(clampFreq(baseFreq), now);
      bp.Q.value = 2.6;
      const amStage = this.ctx.createGain();
      amStage.gain.value = 0.62;
      const amOsc = this.ctx.createOscillator();
      amOsc.type = "sine";
      amOsc.frequency.setValueAtTime(10.5 + Math.random() * 2, now);
      const amDepth = this.ctx.createGain();
      amDepth.gain.value = 0.38;
      amOsc.connect(amDepth);
      amDepth.connect(amStage.gain);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(1e-4, now);
      env.gain.linearRampToValueAtTime(volume, now + 0.22);
      env.gain.setValueAtTime(volume, now + dur - 0.38);
      env.gain.exponentialRampToValueAtTime(1e-4, now + dur);
      osc.connect(bp);
      bp.connect(amStage);
      amStage.connect(env);
      env.connect(this.ambientGraph.out);
      osc.start(now);
      amOsc.start(now);
      osc.stop(now + dur + 0.02);
      amOsc.stop(now + dur + 0.02);
    }
    playCicadaTsuku(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const cycles = 4;
      const out = this.ambientGraph.out;
      for (let i = 0; i < cycles; i++) {
        const t0 = now + i * 0.28;
        const notes = [
          { dt: 0, f: 3250, d: 0.06 },
          { dt: 0.075, f: 3750, d: 0.06 },
          { dt: 0.15, f: 4120, d: 0.09 }
        ];
        for (const n of notes) {
          const ts = t0 + n.dt;
          const osc = this.ctx.createOscillator();
          const bp = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(clampFreq(n.f), ts);
          osc.frequency.exponentialRampToValueAtTime(clampFreq(n.f * 0.88), ts + n.d);
          bp.type = "bandpass";
          bp.frequency.value = n.f;
          bp.Q.value = 2.4;
          gain.gain.setValueAtTime(1e-4, ts);
          gain.gain.linearRampToValueAtTime(volume * 0.85, ts + 0.012);
          gain.gain.exponentialRampToValueAtTime(1e-4, ts + n.d);
          osc.connect(bp);
          bp.connect(gain);
          gain.connect(out);
          osc.start(ts);
          osc.stop(ts + n.d + 0.015);
        }
      }
    }
    playHigurashiChime(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const count = 6;
      for (let i = 0; i < count; i++) {
        const ts = now + i * 0.13;
        const f = 3300 - i * 115;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(clampFreq(f), ts);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(f * 0.92), ts + 0.1);
        gain.gain.setValueAtTime(1e-4, ts);
        gain.gain.linearRampToValueAtTime(volume * (1 - i * 0.08), ts + 0.01);
        gain.gain.exponentialRampToValueAtTime(1e-4, ts + 0.11);
        osc.connect(gain);
        gain.connect(out);
        osc.start(ts);
        osc.stop(ts + 0.12);
      }
    }
    playNightCricket(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const bursts = 2 + Math.floor(Math.random() * 2);
      const freq = 3950 + Math.random() * 350;
      for (let b = 0; b < bursts; b++) {
        const bStart = now + b * 0.34;
        for (let p = 0; p < 4; p++) {
          const ts = bStart + p * 0.048;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(clampFreq(freq), ts);
          gain.gain.setValueAtTime(1e-4, ts);
          gain.gain.linearRampToValueAtTime(volume, ts + 6e-3);
          gain.gain.exponentialRampToValueAtTime(1e-4, ts + 0.036);
          osc.connect(gain);
          gain.connect(out);
          osc.start(ts);
          osc.stop(ts + 0.045);
        }
      }
    }
    playSuzumushiBell(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const dur = 0.9 + Math.random() * 0.45;
      const freq = 4150 + Math.random() * 240;
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      oscA.type = "sine";
      oscB.type = "sine";
      oscA.frequency.setValueAtTime(clampFreq(freq), now);
      oscB.frequency.setValueAtTime(clampFreq(freq * 1.008), now);
      const amStage = this.ctx.createGain();
      amStage.gain.value = 0.58;
      const am = this.ctx.createOscillator();
      am.type = "sine";
      am.frequency.setValueAtTime(24 + Math.random() * 4, now);
      const amGain = this.ctx.createGain();
      amGain.gain.value = 0.42;
      am.connect(amGain);
      amGain.connect(amStage.gain);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(1e-4, now);
      env.gain.linearRampToValueAtTime(volume * 0.72, now + 0.08);
      env.gain.setValueAtTime(volume * 0.72, now + dur - 0.25);
      env.gain.exponentialRampToValueAtTime(1e-4, now + dur);
      oscA.connect(amStage);
      oscB.connect(amStage);
      amStage.connect(env);
      env.connect(this.ambientGraph.out);
      oscA.start(now);
      oscB.start(now);
      am.start(now);
      oscA.stop(now + dur + 0.02);
      oscB.stop(now + dur + 0.02);
      am.stop(now + dur + 0.02);
    }
    playMatsumushiChirp(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const notes = [
        { dt: 0, f: 3420, d: 0.055 },
        { dt: 0.085, f: 3680, d: 0.045 },
        { dt: 0.145, f: 3540, d: 0.045 },
        { dt: 0.21, f: 3820, d: 0.14 }
      ];
      for (const n of notes) {
        const ts = now + n.dt;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(clampFreq(n.f), ts);
        gain.gain.setValueAtTime(1e-4, ts);
        gain.gain.linearRampToValueAtTime(volume, ts + 7e-3);
        gain.gain.exponentialRampToValueAtTime(1e-4, ts + n.d);
        osc.connect(gain);
        gain.connect(out);
        osc.start(ts);
        osc.stop(ts + n.d + 0.015);
      }
    }
    playWinterAirChime(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const pentatonic = [1318.5, 1567.98, 1760, 2093, 2349.32];
      const count = 1 + (Math.random() < 0.45 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const ts = now + i * 0.32;
        const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(clampFreq(freq), ts);
        gain.gain.setValueAtTime(1e-4, ts);
        gain.gain.linearRampToValueAtTime(volume, ts + 0.025);
        gain.gain.exponentialRampToValueAtTime(1e-4, ts + 1.15);
        osc.connect(gain);
        gain.connect(out);
        osc.start(ts);
        osc.stop(ts + 1.2);
      }
    }
    playBreezeSwell(centerHz, volume, duration) {
      if (!this.ctx || !this.ambientGraph || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(clampFreq(centerHz * 0.85), now);
      bp.frequency.linearRampToValueAtTime(clampFreq(centerHz * 1.2), now + duration * 0.5);
      bp.frequency.linearRampToValueAtTime(clampFreq(centerHz * 0.9), now + duration);
      bp.Q.value = 1.6;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(1e-4, now);
      gain.gain.linearRampToValueAtTime(volume, now + duration * 0.42);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + duration);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ambientGraph.out);
      src.start(now, Math.random() * 1.5);
      src.stop(now + duration + 0.02);
    }
    playMorningBirdTrill(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const base = 2600 + Math.random() * 480;
      const phrases = [
        { dt: 0, f0: base, f1: base * 1.28, d: 0.085 },
        { dt: 0.11, f0: base * 1.18, f1: base * 1.42, d: 0.085 },
        { dt: 0.22, f0: base * 1.32, f1: base * 1.05, d: 0.13 }
      ];
      for (const p of phrases) {
        const t0 = now + p.dt;
        const osc = this.ctx.createOscillator();
        const vib = this.ctx.createOscillator();
        const vibGain = this.ctx.createGain();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(clampFreq(p.f0), t0);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(p.f1), t0 + p.d);
        vib.type = "sine";
        vib.frequency.setValueAtTime(28, t0);
        vibGain.gain.setValueAtTime(42, t0);
        vib.connect(vibGain);
        vibGain.connect(osc.frequency);
        gain.gain.setValueAtTime(1e-4, t0);
        gain.gain.linearRampToValueAtTime(volume, t0 + 0.014);
        gain.gain.exponentialRampToValueAtTime(1e-4, t0 + p.d);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t0);
        vib.start(t0);
        osc.stop(t0 + p.d + 0.015);
        vib.stop(t0 + p.d + 0.015);
      }
    }
    playEveningChime(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const notes = [
        { dt: 0, freq: 587.33, dur: 0.95 },
        // D5
        { dt: 0.52, freq: 523.25, dur: 0.95 },
        // C5
        { dt: 1.04, freq: 440, dur: 1.05 },
        // A4
        { dt: 1.62, freq: 392, dur: 1.45 }
        // G4
      ];
      for (const n of notes) {
        const t0 = now + n.dt;
        const fundamental = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        const ovGain = this.ctx.createGain();
        fundamental.type = "sine";
        fundamental.frequency.setValueAtTime(clampFreq(n.freq), t0);
        overtone.type = "triangle";
        overtone.frequency.setValueAtTime(clampFreq(n.freq * 2), t0);
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(1600, t0);
        lp.Q.value = 0.7;
        ovGain.gain.setValueAtTime(0.22, t0);
        gain.gain.setValueAtTime(1e-4, t0);
        gain.gain.linearRampToValueAtTime(volume, t0 + 0.035);
        gain.gain.exponentialRampToValueAtTime(1e-4, t0 + n.dur);
        fundamental.connect(lp);
        overtone.connect(ovGain);
        ovGain.connect(lp);
        lp.connect(gain);
        gain.connect(out);
        fundamental.start(t0);
        overtone.start(t0);
        fundamental.stop(t0 + n.dur + 0.04);
        overtone.stop(t0 + n.dur + 0.04);
      }
    }
    playOwlHoot(volume) {
      if (!this.ctx || !this.ambientGraph) return;
      const now = this.ctx.currentTime;
      const out = this.ambientGraph.out;
      const root = 370 + Math.random() * 35;
      const hoots = [
        { dt: 0, f0: root * 1.06, f1: root * 0.96, dur: 0.42, amp: 0.9 },
        { dt: 0.62, f0: root * 1.02, f1: root * 0.92, dur: 0.24, amp: 0.72 },
        { dt: 0.94, f0: root * 0.98, f1: root * 0.86, dur: 0.48, amp: 0.85 }
      ];
      for (const h of hoots) {
        const t0 = now + h.dt;
        const osc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(clampFreq(h.f0), t0);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(h.f1), t0 + h.dur);
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(720, t0);
        gain.gain.setValueAtTime(1e-4, t0);
        gain.gain.linearRampToValueAtTime(volume * h.amp, t0 + 0.065);
        gain.gain.exponentialRampToValueAtTime(1e-4, t0 + h.dur);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(out);
        osc.start(t0);
        osc.stop(t0 + h.dur + 0.03);
      }
    }
    // ==================== SFX ====================
    playStep() {
      const now = performance.now();
      if (now - this.lastStepTime < 280) return;
      this.lastStepTime = now;
      if (!this.enabled) return;
      this.playTone(185 + (Math.random() * 25 - 12), 0.055, "triangle", 0.02, 0, 120);
    }
    playExamine() {
      this.playTone(587.33, 0.1, "sine", 0.07, 0);
      this.playTone(783.99, 0.14, "sine", 0.07, 0.06);
    }
    playDiscovery() {
      if (!this.enabled) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this.playTone(n, 0.24, "triangle", 0.085, i * 0.08);
      });
    }
    playTalk() {
      if (!this.enabled) return;
      this.playTone(440 + Math.random() * 140, 0.07, "sine", 0.055, 0);
    }
    playSwitch() {
      if (!this.enabled) return;
      this.playTone(392, 0.12, "triangle", 0.07, 0, 587.33);
      this.playTone(783.99, 0.18, "sine", 0.065, 0.08);
    }
    playUiClick() {
      this.playTone(620, 0.07, "sine", 0.05, 0);
    }
    playSeasonSwitch(season) {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      const notesBySeason = {
        spring: [523.25, 659.25, 783.99, 987.77],
        summer: [587.33, 739.99, 880, 1174.66],
        autumn: [659.25, 523.25, 440, 523.25],
        winter: [1046.5, 1318.51, 1567.98]
      };
      const notes = notesBySeason[season];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.16, "sine", 0.045, idx * 0.055);
      });
    }
    playWeatherSwitch(weather) {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      if (weather === "rainy") {
        const drops = [920, 1160, 780];
        drops.forEach((f, idx) => {
          this.playTone(f, 0.09, "sine", 0.045, idx * 0.065, f * 1.35);
        });
      } else {
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((f, idx) => {
          this.playTone(f, 0.18, "triangle", 0.045, idx * 0.05);
        });
      }
    }
    playTimeSwitch(timeMinutes) {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      const band = getTimeBand(timeMinutes);
      const notesByBand = {
        morning: [659.25, 783.99, 1046.5],
        afternoon: [523.25, 659.25, 783.99],
        dusk: [587.33, 523.25, 440],
        night: [440, 392, 329.63]
      };
      notesByBand[band].forEach((f, idx) => {
        this.playTone(f, 0.18, "sine", 0.04, idx * 0.06);
      });
    }
  };

  // src/data/badges.ts
  var CATEGORY_LABELS = {
    creatures: "生き物図鑑",
    plants: "植物図鑑",
    equipment: "町の設備",
    town: "町・おみせ",
    wonders: "生活の不思議"
  };
  var CATEGORY_ICONS = {
    creatures: "🦋",
    plants: "🌷",
    equipment: "🚦",
    town: "🏘️",
    wonders: "🔍"
  };
  var DOMAIN_ORDER = [
    "self_life",
    "family_life",
    "food_life",
    "clothing_life",
    "housing_life",
    "community",
    "traffic_safety",
    "nature",
    "consumer_eco",
    "people"
  ];
  var DOMAIN_LABELS = {
    self_life: "① 自分の生活",
    family_life: "② 家庭生活",
    food_life: "③ 食生活",
    clothing_life: "④ 衣生活",
    housing_life: "⑤ 住生活",
    community: "⑥ 地域・社会",
    traffic_safety: "⑦ 交通・安全",
    nature: "⑧ 自然・生き物",
    consumer_eco: "⑨ 消費・環境",
    people: "⑩ 人との関わり"
  };
  var DOMAIN_ICONS = {
    self_life: "⏰",
    family_life: "🏡",
    food_life: "🥗",
    clothing_life: "👕",
    housing_life: "🧹",
    community: "🏛️",
    traffic_safety: "🚦",
    nature: "🌿",
    consumer_eco: "♻️",
    people: "🤝"
  };
  var MINIGAME_LIST = [
    {
      id: "job_firefighter",
      title: "しょうぼうし体験！ まちの火の用心＆しゅつどう",
      icon: "🧑‍🚒",
      kind: "job",
      domain: "traffic_safety",
      locationHint: "駅前エリアの「まちの消防署」",
      summary: "しょうぼうしの そうびを えらび、まちの「ひのようじん」チェックや 119ばんの やくそくを たいけんしよう！",
      realLifeTip: "おうちでも コンロや コンセントの まわりが あんぜんか、おうちの 人と みまわってみよう！"
    },
    {
      id: "job_police",
      title: "おまわりさん体験！ おとしもの・まいご・みちあんない",
      icon: "👮",
      kind: "job",
      domain: "community",
      locationHint: "住宅街の「まちの交番」",
      summary: "おとしものの うけつけや、まいごの おともだちの おたすけ、ちずを みた みちあんないに ちょうせん！",
      realLifeTip: "まちで まよったり こまったりしたら、こうばんの おまわりさんや おみせの 人に すぐ たよろうね！"
    },
    {
      id: "job_delivery",
      title: "はいたつやさん体験！ てがみ・にもつの しわけ＆おとどけ",
      icon: "📦",
      kind: "job",
      domain: "community",
      locationHint: "商店街の「宅配トラック」・住宅街の「ポスト」",
      summary: "クールびんや われものなどの しわけから、ひょうさつチェック、おるすのときの マナーまで おしごとたいけん！",
      realLifeTip: "おうちに とどいた にもつや てがみは、じゅうしょや 宛名（あてな）を みるくふうも さがしてみよう！"
    },
    {
      id: "mail_sorting",
      title: "ゆうびんしわけ体験！ 郵便番号で おとどけしよう",
      icon: "📮",
      kind: "job",
      domain: "community",
      locationHint: "商店街の「ゆうびんしわけ所」",
      summary: "ゆうびん番号（〒110・〒210・〒310・〒410）と きって・マークを みて、手紙や はがきを まちの ちいきごとに しわけよう！",
      realLifeTip: "おうちにとどいた はがきや 封筒の ゆうびん番号が、どの まちを あらわしているか 見てみよう！"
    },
    {
      id: "flower_bouquet",
      title: "お花屋さん体験！ きせつの 花束づくり",
      icon: "💐",
      kind: "job",
      domain: "people",
      locationHint: "商店街の「お花屋さん」",
      summary: "おきゃくさんの きもちや きせつに あわせて 3本のお花と リボンを えらび、すてきな 花束を つくろう！",
      realLifeTip: "だれかに「ありがとう」や「げんきでね」の きもちを、お花や お手紙で つたえてみるのも すてきだね！"
    },
    {
      id: "librarian_sort",
      title: "図書館の 司書さん体験！ 本のぶんるい＆せいとん",
      icon: "📚",
      kind: "job",
      domain: "community",
      locationHint: "図書館エリアの「司書さんカウンター」",
      summary: "返ってきた 本を ぶんるい番号（NDC）と テーマを みて ただしい 本だなへ もどし、本を まもる おしごとを 体験しよう！",
      realLifeTip: "図書館の 本の 背表紙に ついている「ぶんるいラベル」を みると、さがしたい 本が すぐ 見つかるよ！"
    },
    {
      id: "supermarket",
      title: "スーパーでお買い物",
      icon: "🛒",
      kind: "life",
      domain: "consumer_eco",
      locationHint: "商店街のスーパーマーケット",
      summary: "予算1,000円で 夕ごはんの 材料を えらび、食品ラベル・エコバッグ・おつり・リサイクルまで 体験！",
      realLifeTip: "おうちの 人と いっしょに、スーパーで 食品ラベルや 値段を くらべてみよう！"
    },
    {
      id: "cooking",
      title: "料理をつくろう（野菜スープ）",
      icon: "🍲",
      kind: "life",
      domain: "food_life",
      locationHint: "自分の家の「台所」",
      summary: "手洗い・食材洗い・安全な 道具えらび・盛り付け・かたづけまで、お料理の だんどりを 体験しよう！",
      realLifeTip: "おうちでも、あんぜんに きをつけて 料理の お手伝いを してみよう！"
    },
    {
      id: "cleaning",
      title: "お部屋のお片付け・掃除",
      icon: "🧹",
      kind: "life",
      domain: "housing_life",
      locationHint: "自分の家の「掃除道具入れ」",
      summary: "場所や よごれに あった そうじどうぐを えらんで、みんなが きもちよく くららせる お部屋にしよう！",
      realLifeTip: "じぶんの 机や リビングも、つかった 道具を もとの 場所に もどしてみよう！"
    },
    {
      id: "morning_routine",
      title: "朝の準備ミッション",
      icon: "☀️",
      kind: "life",
      domain: "self_life",
      locationHint: "自分の家の「玄関の整理棚」",
      summary: "洗顔・着替え・朝ごはん・歯みがき・持ち物かくにんを じゅんばんよく すすめて 出発しよう！",
      realLifeTip: "あしたの 朝も、じぶんで 時計を みながら 忘れ物が ないか チェックしてみよう！"
    },
    {
      id: "trash_sort",
      title: "ごみ分別チャレンジ",
      icon: "♻️",
      kind: "life",
      domain: "consumer_eco",
      locationHint: "住宅街の「ごみ収集車・分別看板」",
      summary: "ナビのまちの 分別ルールに そって、資源ごみと 燃えるごみを 正しく わけてみよう！",
      realLifeTip: "じぶんの すんでいる 地域の ごみ分別ルールも、おうちの 人と たしかめてみよう！"
    },
    {
      id: "safe_crossing",
      title: "安全な通学路・道路の渡り方",
      icon: "🚦",
      kind: "life",
      domain: "traffic_safety",
      locationHint: "駅前の「横断歩道の押しボタン」",
      summary: "信号・歩道・曲がり角・大雨の 川辺など、まいにちの あんぜんを まもる 判断を 体験しよう！",
      realLifeTip: "いつもの 通学路でも、止まって「みぎ・ひだり・みぎ」を わすれずにね！"
    },
    {
      id: "bike_check",
      title: "じてんしゃ安全点検（ブタハシャベル）",
      icon: "🚲",
      kind: "life",
      domain: "traffic_safety",
      locationHint: "駅前の「じてんしゃ屋さん」",
      summary: "ブレーキ・タイヤ・ハンドル・しゃたい（チェーン）・ベルと ライトの 5か所を てんけんして 安全に 出発しよう！",
      realLifeTip: "じてんしゃに のるまえは「ブタハシャベル」と ヘルメットを わすれずに チェックしよう！"
    }
  ];
  var MINIGAME_MAP = Object.fromEntries(
    MINIGAME_LIST.map((m) => [m.id, m])
  );
  function getDiscoveryDomain(d) {
    if (d.domain) return d.domain;
    if (d.category === "creatures" || d.category === "plants") return "nature";
    if (d.category === "equipment") {
      if (d.id.includes("traffic") || d.id.includes("crosswalk") || d.id.includes("fire") || d.id.includes("hydrant") || d.id.includes("guardrail") || d.id.includes("mirror") || d.id.includes("reflector") || d.id.includes("stop") || d.id.includes("evac") || d.id.includes("bollard") || d.id.includes("lamp") || d.id.includes("ambulance") || d.id.includes("patrol") || d.id.includes("aed") || d.id.includes("acoustic")) {
        return "traffic_safety";
      }
      if (d.id.includes("tactile") || d.id.includes("braille") || d.id.includes("ramp")) {
        return "people";
      }
      return "community";
    }
    if (d.id.includes("traffic") || d.id.includes("crosswalk") || d.id.includes("fire") || d.id.includes("police") || d.id.includes("evacuation") || d.id.includes("curve_mirror") || d.id.includes("security_lamp")) {
      return "traffic_safety";
    }
    if (d.id.includes("recycling") || d.id.includes("garbage") || d.id.includes("vending")) {
      return "consumer_eco";
    }
    if (d.id.includes("bakery") || d.id.includes("lunch") || d.id.includes("veggie")) {
      return "food_life";
    }
    if (d.id.includes("tactile") || d.id.includes("peace_bell") || d.id.includes("park_etiquette")) {
      return "people";
    }
    if (d.id.includes("handwash") || d.id.includes("height") || d.id.includes("eye_chart") || d.id.includes("infirmary")) {
      return "self_life";
    }
    return "community";
  }
  var BADGES = [
    {
      id: "first_step",
      name: "はじめての発見",
      description: "町や 学校・おうちの なかで さいしょの 発見を みつけた！",
      icon: "🌟",
      color: "#f5b041"
    },
    {
      id: "creatures_master",
      name: "生き物博士",
      description: "生き物図鑑を すべて あつめた！",
      icon: "🦋",
      color: "#58b368"
    },
    {
      id: "plants_master",
      name: "花と緑の友だち",
      description: "植物図鑑を すべて あつめた！",
      icon: "🌻",
      color: "#e67e22"
    },
    {
      id: "equipment_master",
      name: "町の設備はかせ",
      description: "町の設備を 20こ 以上 みつけた！",
      icon: "🚦",
      color: "#0ea5e9"
    },
    {
      id: "town_master",
      name: "まちの名案内人",
      description: "町・おみせの 発見を 30こ 以上 あつめた！",
      icon: "🏘️",
      color: "#5dade2"
    },
    {
      id: "wonders_master",
      name: "ふしぎ探求者",
      description: "生活の不思議を 20こ 以上 あつめた！",
      icon: "🔭",
      color: "#9b59b6"
    },
    {
      id: "school_explorer",
      name: "学校探検マスター",
      description: "学校の中モードで 10こ 以上 発見した！",
      icon: "🎒",
      color: "#e07a24"
    },
    {
      id: "home_explorer",
      name: "おうち生活マスター",
      description: "自分の家モードで 10こ 以上 発見した！",
      icon: "🏡",
      color: "#e06470"
    },
    {
      id: "supermarket_pro",
      name: "お買い物名人",
      description: "スーパーで お買い物体験を クリアした！",
      icon: "🛒",
      color: "#16a34a"
    },
    {
      id: "life_experience_master",
      name: "くらし体験マスター",
      description: "体験ミニゲームを 3つ 以上 クリアした！",
      icon: "🎮",
      color: "#0284c7"
    },
    {
      id: "job_experience_master",
      name: "おしごと体験マスター",
      description: "しょうぼうし・おまわりさん・はいたつやさんの 3つの お仕事を クリアした！",
      icon: "🧑‍🚒",
      color: "#dc2626"
    },
    {
      id: "all_areas",
      name: "まちの探検家",
      description: "町の 9エリア＋学校の中＋自分の家 すべてを あるいた！",
      icon: "🧭",
      color: "#2e86c1"
    },
    {
      id: "all_friends",
      name: "みんなとおともだち",
      description: "なかまの ナビたちと はなした（5人 以上）",
      icon: "💬",
      color: "#ec7063"
    },
    {
      id: "quiz_master",
      name: "生活の知恵名人",
      description: "生活クイズを 5もん 以上 クリアした！",
      icon: "💡",
      color: "#f39c12"
    },
    {
      id: "explorer_200",
      name: "まちの大博士（200発見）",
      description: "町・学校・おうちで 200こ 以上の 発見を あつめた！",
      icon: "🏆",
      color: "#d97706"
    },
    {
      id: "mission_first",
      name: "ミッション初クリア",
      description: "きょうのミッションを はじめて クリアした！",
      icon: "🎯",
      color: "#2563eb"
    },
    {
      id: "mission_master",
      name: "ミッション名人",
      description: "きょうのミッションを 10こ 以上 クリアした！",
      icon: "🎖️",
      color: "#ea580c"
    },
    {
      id: "sketch_artist",
      name: "かんさつ日記めいじん",
      description: "いきもの・しぜん かんさつ日記（スケッチ）を 3つ 以上 かいた！",
      icon: "🎨",
      color: "#16a34a"
    },
    {
      id: "complete_town",
      name: "まち探検コンプリート",
      description: "すべての 発見を たっせいした！",
      icon: "👑",
      color: "#d4ac0d"
    }
  ];

  // src/data/characters.ts
  var AREAS = {
    forest: {
      id: "forest",
      name: "森エリア",
      subtitle: "木もれ日と 虫や 鳥が くらす しずかな 森",
      accent: "#2f8548"
    },
    riverside: {
      id: "riverside",
      name: "川辺エリア",
      subtitle: "きらめく 川と 木の はしが わたる 水辺",
      accent: "#2e9cca"
    },
    library: {
      id: "library",
      name: "図書館エリア",
      subtitle: "ほんと まちの れきし・古地図が そろう ばしょ",
      accent: "#8a5a44"
    },
    park: {
      id: "park",
      name: "公園エリア",
      subtitle: "みどりと 花と 生きものたちの ひろば",
      accent: "#4da856"
    },
    plaza: {
      id: "plaza",
      name: "中央広場",
      subtitle: "ふんすいと みんなの まちあわせ ばしょ",
      accent: "#e39a3b"
    },
    school: {
      id: "school",
      name: "学校エリア",
      subtitle: "りかの かんさつや スポーツが たのしい こうてい",
      accent: "#d9822b"
    },
    school_inside: {
      id: "school_inside",
      name: "学校の中",
      subtitle: "きょうしつ・りかしつ・おんがくしつ・ほけんしつを たんけんしよう",
      accent: "#e07a24"
    },
    residential: {
      id: "residential",
      name: "住宅街",
      subtitle: "あたたかい おうちと しずかな こみち",
      accent: "#5d93d6"
    },
    home_inside: {
      id: "home_inside",
      name: "自分の家",
      subtitle: "だいどころ・リビング・せんめんじょ・こどもべやで くらし体験！",
      accent: "#e06470"
    },
    shopping: {
      id: "shopping",
      name: "商店街",
      subtitle: "おいしい かおりと にぎやかな おみせどおり",
      accent: "#e06470"
    },
    station: {
      id: "station",
      name: "駅前エリア",
      subtitle: "でんしゃと バスが ゆきかう まちの げんかんぐち",
      accent: "#5669a8"
    }
  };
  var AREA_GRID = [
    ["forest", "riverside", "library"],
    ["park", "plaza", "school"],
    ["residential", "shopping", "station"]
  ];
  var AREA_ICONS = {
    forest: "🌲",
    riverside: "🌉",
    library: "📚",
    park: "🌷",
    plaza: "⛲",
    school: "🏫",
    school_inside: "🎒",
    residential: "🏡",
    home_inside: "🏠",
    shopping: "🥐",
    station: "🚉"
  };
  var CHARACTERS = {
    riku: {
      id: "riku",
      name: "リク",
      shortName: "リ",
      trait: "たんけん だいすき",
      specialty: "まちたんけん・あんぜん（あぶない ばしょや めじるしを みつけるのが とくい）",
      specialtyTheme: "まちたんけん・あんぜん",
      specialtyDomains: ["traffic_safety", "community"],
      specialtyTip: "みちの あんぜんや まちの めじるし チェックは ぼくに まかせて！ とまって かくにんが たんけんの きほんだよ！",
      color: "#2f539b",
      bgTint: "#e7eefc",
      imagePath: "assets/characters/riku.png",
      facePath: "assets/characters/riku-face.png",
      intro: "いつも げんきいっぱい！ まちの すみずみまで あるいて あんぜんと ワクワクを みつけよう。",
      spots: {
        morning: { area: "park", tx: 16, ty: 36, note: "こうえんの こみち ちかく" },
        afternoon: { area: "residential", tx: 16, ty: 58, note: "じゅうたくがいの まがりかど" },
        evening: { area: "plaza", tx: 44, ty: 37, note: "ちゅうおうひろばの ふんすい ちかく" }
      },
      greetings: [
        "やあ！ 9つの エリアと がっこうの なかまで、たんけんしがいが あるね！",
        "きたの もりや かわべから、ひがしの としょかんや えきまえまで ぜんぶ あるいていけるよ！",
        "ちずに ない ちいさな はっけんを みつけるのが いちばん たのしいよね。"
      ],
      timeGreetings: {
        morning: [
          "おはよう！ あさの くうきは シャキッとしてて、たんけん スタートに さいこうだね！",
          "ごぜんちゅうは いきものも げんきだよ。まずは ちかくの みちから パトロールしよう！",
          "あさつゆで キラキラしてるうちに、こうえんや もりの ひみつを さがしに いこうぜ！"
        ],
        afternoon: [
          "やあ、おひるの じかんだね！ おひさまが たかいから とおくの どうぞうまで よく みえるよ！",
          "おひるは まちの みんなが うごきまわってて にぎやかだね。しょうてんがいや えきまえも おもしろそう！",
          "ちょっと きゅうけいしたら、がっこうの なかも たんけんしてみない？"
        ],
        evening: [
          "ゆうやけいろに そまった まちも カッコいいなあ！ かげが ながーく のびてるよ！",
          "ゆうがたに なると ちゅうおうひろばに みんなが あつまってくるんだ。きょうの はっけんを はなそうよ！",
          "そろそろ ぼうはんとうや がいとうが つく じかんだね。かえりみちの あんぜんチェックも たんけんの うち！"
        ]
      },
      areaLines: {
        forest: ["もりの みちは わかれみちが いっぱい！ フクロウぞうを めじるしに しよう！", "きの あいだ から さす ひかりが きれいだなあ。むしも かくれていそう！"],
        riverside: ["かわべの かぜって きもちいいな！ はしの むこうぎしにも いってみようぜ！", "かわぞいに ふるい せきひが あるみたい。みずの おとと あわせて たんけんきぶんだ！"],
        library: ["としょかん エリアは おちつくね。まちを ひらいた ひとの どうぞうも りっぱだったよ！", "こちずを みながら まちを あるくと、たからさがしみたいで ワクワクするね！"],
        park: ["こうえんは ひろくて はしりまわりたくなるね！ きたの ほうに へいわの かねが あるよ！", "いけの まわりも しばふも、ちいさな はっけんが いっぱい かくれてるんだ！"],
        plaza: ["ちゅうおうひろばは まちの まんなか！ ふんすいに とけいだい、ほういじしんも あるよ！", "ここから とうざいなんぼく どこへでも いけるから、さくせんかいぎに ぴったりだね！"],
        school: ["がっこうの いりぐちから なかに はいって「がっこうたんけん」も できるんだって！", "こうていの かざみどりや サクラの き、いろんな めじるしが あるね！"],
        school_inside: ["がっこうの なかって、きょうしつも りかしつも おんがくしつも ワクワクするなあ！", "しょうこうぐちから いつでも そとに でられるから、じっくり たんけんしよう！"],
        residential: ["じゅうたくがいには、こうばんや しょうかせんなど くらしを まもる くふうが いっぱい！", "まがりかどでは カーブミラーを しっかり たしかめて あるこうね！"],
        home_inside: ["ここが ぼくたちの「じぶんの いえ」だね！ げんかんや だいどころにも はっけんが いっぱいあるよ！", "おうちの なかの あんぜんチェック、コンセントや そうじどうぐも しらべてみよう！"],
        shopping: ["しょうてんがいは いい においが するなあ！ はいたつトラックや スーパーも あるよ！", "アーケードの したを あるくと、おみせごとの くふうが みえて おもしろいね！"],
        station: ["えきまえの ようこそアーチを くぐると、たびに でるみたいな きぶんに なるね！", "でんしゃや バス、しょうぼうしょや おしボタンしんごうまで みどころだらけだよ！"]
      },
      hintsByArea: {
        forest: "きたにしの もりには クワガタや フクロウの すばこ、フクロウぞうも あるらしいぞ！",
        riverside: "かわべの きの はしを わたると、まるい いしや サワガニ、すいいひょうじが みつかるかもよ！",
        library: "としょかんの まわりには、こちずや まちを ひらいた ひとの どうぞうが あるんだって！",
        park: "こうえんの きたに ある へいわの かねや、みずのみば・すなばも しらべてみた？",
        plaza: "ちゅうおうひろばの ほういじしんや とけいだい、ぼうさいむせんを チェックしよう！",
        school: "がっこうの いりぐち（しょうこうぐち）に ちかづくと、がっこうの なかへ はいれるよ！",
        school_inside: "がっこうの なかの りかしつには メダカや けんびきょう、おんがくしつには ピアノが あるよ！",
        residential: "じゅうたくがいの こうばんで おまわりさんたいけん！ あかい やねの いえにも はいれるぞ！",
        home_inside: "おうちの だいどころで お料理、そうじどうぐいれで おかたづけ、げんかんで あさの じゅんびが できるよ！",
        shopping: "しょうてんがいの はいたつやさん体験と、ひがしの スーパーの おかいもの体験に ちょうせんだ！",
        station: "えきまえの しょうぼうしょで しょうぼうし体験！ おしボタンしんごうも チェックしよう！"
      }
    },
    sora: {
      id: "sora",
      name: "ソラ",
      shortName: "ソ",
      trait: "げんきな こうどうは",
      specialty: "けんこう・うんどう（げんきに すごす せいかつしゅうかんが とくい）",
      specialtyTheme: "けんこう・うんどう",
      specialtyDomains: ["self_life"],
      specialtyTip: "はやおき・あさごはん・てあらい・うんどう！ げんきな まいにちの せいかつしゅうかんなら おまかせあれ！",
      color: "#1b6be0",
      bgTint: "#e3f0ff",
      imagePath: "assets/characters/sora.png",
      facePath: "assets/characters/sora-face.png",
      intro: "おもいたったら すぐ しゅっぱつ！ げんきな せいかつしゅうかんで まちを かけめぐるよ。",
      spots: {
        morning: { area: "school", tx: 75, ty: 37, note: "がっこうの グラウンド" },
        afternoon: { area: "park", tx: 10, ty: 36, note: "こうえんの ゆうぐコーナー" },
        evening: { area: "plaza", tx: 51, ty: 38, note: "ちゅうおうひろばの ベンチまえ" }
      },
      greetings: [
        "おっ、いい タイミング！ がっこうの トラックを いっしゅうしたあと、たんけんしようぜ！",
        "こうえんの ブランコも がっこうの てつぼうも、からだを うごかすと きもちいいんだ！",
        "あさごはんを しっかり たべて、てあらい・はみがきすると まいにち げんき 100ばいだぜ！"
      ],
      timeGreetings: {
        morning: [
          "おはよう！ あさの グラウンドで おもいっきり はしったら めが バッチリ さめたぜ！",
          "ごぜんちゅうは げんき 100ばい！ じぶんの いえで「あさの じゅんびミッション」も やってみようぜ！",
          "あさから がっこうの サクラの きの したで ストレッチしてたんだ。いっしょに いこうぜ！"
        ],
        afternoon: [
          "よっ！ おひるごはん たべたら パワー まんたんだ！ つぎは どこを しらべようか？",
          "ひるまの こうえんは こどもたちの わらいごえが いっぱいで たのしいよな！",
          "おひさま ポカポカ！ ちょっと はしって かわべや もりまで いってみるか！"
        ],
        evening: [
          "ふぅー、きょうも いっぱい うごいたな！ ゆうがたの かぜが すずしくて きもちいいぜ！",
          "ゆうがたの ちゅうおうひろば、オレンジいろの ひかりが ふんすいに うつって すごく キレイだな！",
          "かえったら しっかり てを あらって、よるも ぐっすり ねむろうぜ！"
        ]
      },
      areaLines: {
        forest: ["もりの トレイルを はしるの さいこうだぜ！ カブトムシや クワガタ いないかな！", "たかい きが たくさんあって、まるで ひみつきちみたいだな！"],
        riverside: ["かわべの はしを ダッシュで わたると かぜが ビューンって きもちいいんだ！", "みずべで カエルや サワガニを みつけたら おしえてくれよな！"],
        library: ["としょかんの なかでは しずかに あるくのが ルールだぜ。よし、しのびあしだ！", "ぼうけんの ほんが たくさんあって、ついつい よみふけっちゃうんだよな！"],
        park: ["こうえんの すべりだいと ブランコ、じゅんばんを まもって あそぶと さいこうだよな！", "あそんだ あとは みずのみばで てを あらって スッキリしようぜ！"],
        plaza: ["ちゅうおうひろばの ベンチで ひとやすみ！ とけいだいの はりも よく みえるな！", "ひろばは いろんな エリアの まんなかだから、なかまと すぐ あえるぜ！"],
        school: ["がっこうの グラウンドは ひろくて きもちいい！ こうしゃの なかも たんけんできるぞ！", "サツマイモばたけや かざみどり、こうていにも たのしいものが いっぱいあるんだ！"],
        school_inside: ["おおっ、がっこうの なかだ！ ろうかは はしらずに、でも ワクワク たんけんしようぜ！", "ほけんしつの しんちょうけいで せが のびたか はかってみたくなるよな！"],
        residential: ["じゅうたくがいは とびだし ちゅうい！ カーブミラーを みて あんぜんに あるこうぜ！", "こうばんの おまわりさんたいけんや、あかい やねの いえで りょうりにも ちょうせんできるぞ！"],
        home_inside: ["じぶんの いえの なかだ！ せんめんじょで てあらい、しんしつで ぐっすり、けんこうの ヒミツが いっぱいだな！", "げんかんの たなで「あさの じゅんびミッション」に チャレンジしようぜ！"],
        shopping: ["しょうてんがいの パンやさんと スーパー、どっちも げんきが でる たべものが たくさんだな！", "はいたつトラックの そばで「はいたつやさん体験」も やってみようぜ！"],
        station: ["えきまえの でんしゃと バス、どっちも カッコいいよな！ しょうぼうしょでは しょうぼうし体験も できるぜ！", "おうだんほどうの おしボタンで、あんぜんな わたりかたも マスターしようぜ！"]
      },
      hintsByArea: {
        forest: "もりの おくには カブトムシや ミンミンゼミ、ちいさな おやしろも あるらしいぜ！",
        riverside: "かわべの さんばしの アユや、くさむらの アマガエルを さがしてみようぜ！",
        library: "としょかんの いりぐちの へんきゃくポストと、なかにわの どうぞうも みてみたか？",
        park: "こうえんの へいわの かねや、みずのみば・すなばも しらべてみろよ！",
        plaza: "ひろばの ハトや スズメ、それに じめんの ほういじしんも カッコいいぜ！",
        school: "がっこうの いりぐちから なかに はいれるぞ！ こうていの かざみどりや サツマイモばたけも チェックだ！",
        school_inside: "がっこうの なかの きゅうしょくはいぜんだいや こくばん、ほけんしつの しんちょうけいも しらべてみようぜ！",
        residential: "こうばんで おまわりさん体験！ あかい やねの「じぶんの いえ」にも はいれるぞ！",
        home_inside: "げんかんの たなで「あさの じゅんび」、せんめんじょや おふろも チェックしようぜ！",
        shopping: "しょうてんがいの はいたつやさん体験と、スーパーの おかいもの体験に いってみようぜ！",
        station: "しょうぼうしょの しょうぼうし体験と、えきまえの AED・おしボタンしんごうも ようチェックだ！"
      }
    },
    kai: {
      id: "kai",
      name: "カイ",
      shortName: "カ",
      trait: "けんきゅう だいすき",
      specialty: "かがく・ちょうさ（まちの しくみや ふしぎを しらべるのが とくい）",
      specialtyTheme: "かがく・ちょうさ",
      specialtyDomains: ["community", "consumer_eco"],
      specialtyTip: "「どうしてだろう？」を しらべるのが だいすき！ マンホールや でんちゅう、しょくひんひょうじの ひみつも ときあかそう！",
      color: "#4f92d6",
      bgTint: "#e5f4ff",
      imagePath: "assets/characters/kai.png",
      facePath: "assets/characters/kai-face.png",
      intro: "「どうしてだろう？」が くちぐせ。まちの ふしぎと しくみを じっくり かんさつしよう。",
      spots: {
        morning: { area: "library", tx: 77, ty: 12, note: "としょかんの いりぐちまえ" },
        afternoon: { area: "library", tx: 82, ty: 15, note: "としょかんの こちずボード ちかく" },
        evening: { area: "school", tx: 70, ty: 34, note: "がっこうの ひゃくようばこ まえ" }
      },
      greetings: [
        "こんにちは。としょかんや がっこうには、しらべがくしゅうの ヒントが たくさん あるんだよ。",
        "マンホールや でんちゅう、たいようこうパネルなど、まちの しくみにも すごい かがくが つまっているよ！",
        "スーパーの しょくひんラベルを よみくらべると、さんちや ほぞんほうほうの しくみが よく わかるんだ。"
      ],
      timeGreetings: {
        morning: [
          "おはよう。ごぜんちゅうは おひさまの たかさが ひくいから、ひどけいの かげが ながくて かんさつに ぴったりだよ。",
          "あさの としょかんは しずかで、ずかんや こちずを じっくり よみこめるんだ。",
          "あさの きおんを ひゃくようばこで はかってみると、ひるとの ちがいが よく わかるんだよ。"
        ],
        afternoon: [
          "こんにちは。おひるは おひさまが いちばん たかいところに あるから、たいようこうパネルも だいかつやくだね！",
          "ひるまの ひかりが あると、ふんすいの しぶきに ちいさな にじが みえることが あるよ！",
          "がっこうの りかしつに ある けんびきょうや ちきゅうぎも、ぜひ かんさつしてみてほしいな。"
        ],
        evening: [
          "こんばんは、もう ゆうがただね。そらが あかくなるのは「ゆうやけの ひかり」の しわざなんだよ。",
          "ゆうがたになると がいとうが ともる しくみも、くらしを ささえる たいせつな かがくなんだよ。",
          "おうちに かえったら、つかわない へやの でんきを けす しょうエネも やってみようね！"
        ]
      },
      areaLines: {
        forest: ["もりの おちばや きのこは、しぜんの おおきな めぐりの なかに あるんだよ。", "セミの ぬけがらや マツぼっくりの かさ、かんさつすると おもしろい きまりが あるんだ。"],
        riverside: ["かわの じょうりゅうから ながれてきた いしが まるくなるのは、みずの ちからと すれあいの おかげだよ。", "かわの すいもんや すいいひょうじは、おおあめのとき まちを まもるための たいせつな くふうなんだ。"],
        library: ["としょかんは ちしきの たからこだね。へんきゃくポストの しくみも くふうされているんだよ。", "こちずと いまの まちを くらべると、みちの へんかに いろんな りゆうが みえてくるんだ。"],
        park: ["こうえんの いけの はもんや タンポポの わたげ、みぢかな ばしょにも かがくが いっぱいだよ。", "すなばの すなは みずに ぬれると くっつきやすくなるんだよ。おもしろいね！"],
        plaza: ["ちゅうおうひろばの ほういじしんと ひどけいを くみあわせると、ほうがくと じこくの かんけいが よく わかるよ。", "でんちゅうや ぼうさいむせんなど、まち ぜんたいを つなぐ しくみも みつかるよ！"],
        school: ["がっこうの ひゃくようばこと かざみどりは、おてんきを しらべるための たのもしい どうぐだよ。", "こうしゃの なかの りかしつ・せいかつかしつにも、かんさつグッズが たくさん そろっているんだ！"],
        school_inside: ["りかしつの けんびきょうや メダカの すいそう、ちきゅうぎまで！ しらべたいことが つきないよ！", "ほけんしつの しりょくけんさひょうの「C」マークは「ランドルトかん」っていうんだよ。"],
        residential: ["マンホールや うすいます、たいようこうパネルなど、じゅうたくがいには くらしの かがくが いっぱい！", "ごみぶんべつ チャレンジで、しげんが どう うまれかわるか しらべてみよう！"],
        home_inside: ["いえの なかにも かがくが いっぱい！ れいぞうこが ひえる しくみや、まどの かんきの ながれも おもしろいよ。", "コンセントの あんぜんな つかいかたも、でんきの たいせつな ちしきなんだよ。"],
        shopping: ["スーパーの しょくひんラベルには、げんざいりょう・ないようりょう・きげん・ほぞんほうほうなど だいじな じょうほうが つまってるよ！", "宅配トラックの しくみや クールびんも、にもつを まもる すごい くふうだね。"],
        station: ["しんごうきの いろや てんじブロック、AEDなど、いのちと あんぜんを まもる くふうがいっぱいだよ。", "しょうぼうしょの しょうかきや ぼうかふくにも、ひから ひとを まもる かがくが つまっているんだ。"]
      },
      hintsByArea: {
        forest: "もりの きのこや マツぼっくり、ミンミンゼミの なきごえの ひみつを しらべてみて！",
        riverside: "かわべの まるい いしと すいいひょうじ・すいもん、どちらも かわを まもる ちえが わかるよ！",
        library: "としょかんの こちずボードと へんきゃくポスト、まちを ひらいた ひとの どうぞうを みてみよう。",
        park: "こうえんの いけの はもんや アリの ぎょうれつ、すなばの せいしつを かんさつしてみてね。",
        plaza: "ちゅうおうひろばの でんちゅう、ぼうさいむせん、ひどけいの しくみを チェックしよう！",
        school: "がっこうの ひゃくようばこと かざみどり、それに こうしゃの なかの りかしつも おすすめだよ！",
        school_inside: "りかしつの けんびきょう・ちきゅうぎ・ヒヤシンスの すいこうさいばいを ぜひ しらべてみて！",
        residential: "じゅうたくがいの マンホール、たいようこうパネル、ごみしゅうしゅうしゃ、こうばんに ちゅうもくしてみよう！",
        home_inside: "おうちの れいぞうこ・まどの かんき・コンセント・でんきスイッチの しくみを しらべてみて！",
        shopping: "しょうてんがいの スーパーで「しょくひんラベル」や はいたつやさん体験を チェックしてみよう！",
        station: "えきまえの しんごうき、AED、てんじあんないばん、しょうぼうしょを しらべてみよう！"
      }
    },
    saku: {
      id: "saku",
      name: "サク",
      shortName: "サ",
      trait: "おしゃべり だいすき",
      specialty: "ひととの こうりゅう（まちの ひととの たすけあい・あいさつが とくい）",
      specialtyTheme: "ひととの こうりゅう",
      specialtyDomains: ["people"],
      specialtyTip: "げんきな あいさつと やさしい きくばりが たいせつ！ みんなが つかいやすい まちの くふうも いっしょに さがそう♪",
      color: "#c97a4b",
      bgTint: "#fff1e6",
      imagePath: "assets/characters/saku.png",
      facePath: "assets/characters/saku-face.png",
      intro: "おしゃべりと たすけあいが だいすき！ まちの ひととの やさしい つながりを みつけよう。",
      spots: {
        morning: { area: "shopping", tx: 39, ty: 59, note: "しょうてんがいの パンやさん まえ" },
        afternoon: { area: "station", tx: 78, ty: 58, note: "えきまえの にぎやかな ひろば" },
        evening: { area: "plaza", tx: 44, ty: 39, note: "ちゅうおうひろばの ふんすい まえ" }
      },
      greetings: [
        "わあ、あえて うれしい！ えきまえも しょうてんがいも、ひとが いっぱいで たのしいね♪",
        "いろんな ナビと こうたいして おなじものを みると、コメントが かわって たのしいよ！",
        "くるまいすよう スロープや てんじあんないなど、みんなに やさしい くふうを みつけると うれしくなるね♪"
      ],
      timeGreetings: {
        morning: [
          "おはよう♪ あさの しょうてんがいは やきたてパンの かおりが ふわ〜っとして しあわせだよ！",
          "ごぜんちゅうは おみせの ひとたちが かいてんじゅんびで ニコニコしてるね。あいさつしよう♪",
          "あさの うちに パンやさんや スーパーで おかいもの体験するのも おすすめだよ！"
        ],
        afternoon: [
          "こんにちは〜！ おひるの えきまえは でんしゃや バスが つぎつぎ きて ワクワクするね♪",
          "おひるやすみは みんなで きょう みつけた はっけんの はなしで もりあがろうよ！",
          "がっこうの なかの おんがくしつから、たのしそうな ピアノの おとが きこえてきそう♪"
        ],
        evening: [
          "ゆうがたの ひろばって すてきだね♪ みんなが「また あしたね」って てを ふってるよ。",
          "ゆうやけの なか、しょうてんがいの ちょうちんが ぽわっと ともると あたたかいね〜！",
          "きょうも いろんな ひとと おしゃべりできたね。はっけんノートを よみかえすのが たのしみ♪"
        ]
      },
      areaLines: {
        forest: ["もりの フクロウぞうや おやしろ、ちいきの みんなが たいせつに している ばしょなんだね♪", "モミジの はっぱって ほしみたいな かたちで オシャレだよね！"],
        riverside: ["かわべに ゆれる コスモス、ピンクいろが かぜに そよいで すてきだね♪", "おじいさんと かわべで おしゃべりすると、むかしの あそびを おしえてくれるよ！"],
        library: ["としょかんの ししょさん、いつも おすすめの えほんを おしえてくれるんだ♪", "なかにわの イチョウの きと ベンチ、おしゃべりにも どくしょにも ぴったり！"],
        park: ["こうえんの おはなだんと へいわの かね、みんなで たいせつに つかうと きもちいいね♪", "こどもたちと おはなを みたり あそんだり、にぎやかで たのしいなあ！"],
        plaza: ["ちゅうおうひろばは みんなの まちあわせ ばしょ！ こうしゅうトイレも みんなに やさしい くふうが あるよ♪", "ハトさんたちが トコトコ あるいてて かわいいね！"],
        school: ["がっこうの サクラの き、はるに なったら ピンクの トンネルみたいに なるんだよ♪", "がっこうの いりぐちから なかに はいると、せんせいや おともだちに あえるよ！"],
        school_inside: ["わぁ、がっこうの なかだ！ ろうかの ずこうさくひんや おんがくしつの ピアノ、みてみたいね♪", "としょコーナーの えほんたなで、おきにいりの いっさつを さがそうよ！"],
        residential: ["じゅうたくがいでは ごきんじょさんに げんきに あいさつすると、まちが あたたかくなるね♪", "こうばんの おまわりさんや、あかい やねの「じぶんの いえ」も みてみよう！"],
        home_inside: ["おうちの リビングや しょくたくって、みんなで たのしく おしゃべりできる すてきな ばしょだね♪", "かじは だれか ひとりじゃなくて、みんなで きょうりょくすると あっというまだよ！"],
        shopping: ["しょうてんがいの パンやさん、やおやさん、スーパーまで ぜーんぶ だいすき♪", "はいたつトラックの ひとや パンやさん、みんなの くらしを ささえてくれてるんだね！"],
        station: ["えきまえの スロープや てんじあんない、だれでも あんしんして おでかけできる くふうだね♪", "えきいんさんや しょうぼうしさんに げんきに あいさつしてみようよ！"]
      },
      hintsByArea: {
        forest: "もりの ちいさな おやしろや フクロウぞう、ちいきの みんなの たいせつな ばしょを みてみてね♪",
        riverside: "かわべの コスモスばたけと きの はし、かぜが きもちよくて おすすめだよ！",
        library: "としょかんの ブックボックスと へんきゃくポスト、なかにわの どうぞうも みてみてね♪",
        park: "こうえんの へいわの かねや かだん、みんなで つかう ベンチや みずのみばも すてきだよ！",
        plaza: "ちゅうおうひろばの けいじばんや こうしゅうトイレ、かわいい ハトさんたちを さがしてみて♪",
        school: "がっこうの いりぐちから なかに はいれるよ！ サクラの きや ヒマワリばたけも きれい♪",
        school_inside: "がっこうの なかの おんがくしつの ピアノや ずこうさくひん、ほけんしつの せんせいとも はなしてみてね♪",
        residential: "こうばんで おまわりさん体験を したり、「じぶんの いえ」の なかも みてみてね！",
        home_inside: "リビングや しょくたくで、かぞくや みんなと きもちよく すごす くふうを みつけよう♪",
        shopping: "しょうてんがいの はいたつやさん体験や、スーパーで おかいもの体験を してみよう♪",
        station: "しょうぼうしょの しょうぼうし体験や、えきまえの スロープ・てんじあんないばんを さがしてみて♪"
      }
    },
    tsuki: {
      id: "tsuki",
      name: "ツキ",
      shortName: "ツ",
      trait: "しぜん だいすき",
      specialty: "しぜん・いきもの（きせつの しょくぶつや むし・いきものの かんさつが とくい）",
      specialtyTheme: "しぜん・いきもの",
      specialtyDomains: ["nature"],
      specialtyTip: "ちいさな はなや むし、きせつの へんかに きづくのが とくいだよ！ かんさつしたら しぜんへ やさしく かえそうね。",
      color: "#e57c23",
      bgTint: "#fff3e2",
      imagePath: "assets/characters/tsuki.png",
      facePath: "assets/characters/tsuki-face.png",
      intro: "くさばなの かおりや とりの こえが だいすき！ ちいさな いのちと きせつの ふしぎを みつけに いこう。",
      spots: {
        morning: { area: "forest", tx: 15, ty: 13, note: "もりの ひだまり ひろば" },
        afternoon: { area: "park", tx: 18, ty: 34, note: "こうえんの いけと かだんの あいだ" },
        evening: { area: "riverside", tx: 43, ty: 15, note: "かわべの はしの ちかく" }
      },
      greetings: [
        "あっ、ちょうどいい ところに！ もりと かわべに いろんな いきものが いるんだよ！",
        "みみを すますと、かわの せせらぎや とりの こえが いっぱい きこえてくるね。",
        "こうえんの おちばや かわの みずくさなど、しぜんの ちいさな へんかに きづくと たのしいよ！"
      ],
      timeGreetings: {
        morning: [
          "おはよう！ あさは アサガオや チューリップが げんきに はなを ひらいてて うれしいな。",
          "ごぜんちゅうの もりは ことりの さえずりが いっぱい！ しんこきゅうすると きの いい かおりだよ。",
          "あさの つゆが きらきら ひかる はっぱの うえ、ちいさな むしたちが おきだしてるよ。"
        ],
        afternoon: [
          "こんにちは！ ぽかぽかの おひるは、モンシロチョウや ミツバチが いそがしそうに とんでるよ。",
          "こうえんの いけの ほとりで、カルガモの おやこや ダンゴムシを じっくり かんさつしてたの！",
          "おひさまを たっぷり あびて、がっこうの ヒマワリや じゅうたくがいの はたけも ぐんぐん そだってるよ。"
        ],
        evening: [
          "ゆうがたの かわべって、みなもが オレンジいろに きらめいて とっても きれいなんだよ。",
          "ゆうがたになると あかトンボが すーいっと とんで、かわの かぜが すずしくなってくるね。",
          "もうすぐ よるだね。ひるまの むしたちが おやすみして、もりの フクロウが おきる じかんだよ。"
        ]
      },
      areaLines: {
        forest: ["もりの コナラや モミジの き、カブトムシや セミの こえが すぐ ちかくから きこえるよ！", "マツぼっくりが おちてるのを みつけると、もりの たからものみたいで うれしいな。"],
        riverside: ["きれいな かわだから、アユや サワガニ、みずくさも げんきに そだつんだね。", "かわべに さく コスモスが かぜに ゆれて、とっても やさしい きもちに なるよ。"],
        library: ["としょかんの なかにわの イチョウの き、はっぱの かたちが おうぎみたいで かわいいよね。", "しぜんの ずかんを ひらくと、きょう みつけた むしや はなの なまえが すぐ しらべられるよ！"],
        park: ["こうえんの おちばや タンポポ、あしもとを みるだけで ちいさな せかいが ひろがってるの。", "かだんの おていれを している ひとのおかげで、チョウも たくさん あつまるんだね。"],
        plaza: ["ちゅうおうひろばの シンボルツリーの したは、はっぱが すずしい かぜを つくってくれるよ。", "スズメや ハトも ひろばの たいせつな なかまだね。やさしく みまもろうね。"],
        school: ["がっこうの ヒマワリばたけに ミツバチが きてたよ！ サクラや サツマイモも げんきいっぱい！", "こうしゃの なかの きょうしつでは アサガオ、りかしつでは メダカを そだててるんだって！"],
        school_inside: ["きょうしつの アサガオや りかしつの メダカ、ヒヤシンスの ねっこまで かんさつできるなんて すてき！", "みんなで まいにち おせわを しているから、いきものも しょくぶつも いきいきしてるね。"],
        residential: ["じゅうたくがいの はずれの ちいさな はたけや カキの き、おうちの そばにも みどりが いっぱいだね。", "ミケや テントウムシも、あたたかい じゅうたくがいが だいすきなんだと おもうよ。"],
        home_inside: ["おうちの まどを あけると、そとの かぜや とりの こえが きこえて きもちいいね！", "だいどころに ある おやさいも、はたけの つちと おひさまの めぐみなんだよ。"],
        shopping: ["しょうてんがいの のきしたに ツバメの す が あるの！ ひなどりが げんきに そだつと いいね。", "スーパーや やおやさんの しゅんの くだもの・やさい、きせつの めぐみが いっぱいだよ！"],
        station: ["えきまえからも とおくの やまや かわへ つながってるんだね。しぜんは ずっと つづいているよ。", "せんろの わきにも ちいさな くさばなが たくましく さいているのが みえるよ。"]
      },
      hintsByArea: {
        forest: "もりには クワガタ、カブトムシ、ミンミンゼミ、モミジや マツぼっくりが あるよ！",
        riverside: "かわべに アユ、アメンボ、アマガエル、サワガニ、それに みずべの みずくさも そだっているよ！",
        library: "としょかんの みなみがわの イチョウの き、ぜひ みあげてみてね。",
        park: "こうえんの おちば、タンポポ、ダンゴムシ、アリの ぎょうれつ、モンシロチョウを さがしてみよう！",
        plaza: "ちゅうおうひろばの シンボルツリーと、スズメや ハトたちを かんさつしてみてね！",
        school: "こうていの ミツバチ、あかトンボ、サクラの き、サツマイモばたけも チェックしてね！",
        school_inside: "がっこうの なかの メダカの すいそう、アサガオ、ヒヤシンスの すいこうさいばいを みてみて！",
        residential: "じゅうたくがいの ちいさな はたけ、カキの き、ハーブばち、アジサイ、テントウムシを みつけてね！",
        home_inside: "おうちの だいどころの おやさいや、まどから はいる かぜと ひかりも かんじてみてね！",
        shopping: "しょうてんがいの ツバメの すや、スーパーの しゅんの くだもの・おさかな うりばを みてみてね！",
        station: "えきまえの まわりを あるきながら、そらを とぶ とりや かぜの ながれも かんじてみよう！"
      }
    },
    nami: {
      id: "nami",
      name: "ナミ",
      shortName: "ナ",
      trait: "くらし だいすき",
      specialty: "かていせいかつ・いしょくじゅう（りょうり・おかいもの・せんたく・おかたづけが とくい）",
      specialtyTheme: "くらし・いしょくじゅう",
      specialtyDomains: ["family_life", "food_life", "clothing_life", "housing_life"],
      specialtyTip: "おりょうりや おかいもの、せんたくに おかたづけまで！ まいにちの くらしを たのしくする ちえが いっぱいあるよ。",
      color: "#4c75a8",
      bgTint: "#eaf2fa",
      imagePath: "assets/characters/nami.png",
      facePath: "assets/characters/nami-face.png",
      intro: "まいにちの いしょくじゅうや おかいものの くふうを たいせつにしたいな。いっしょに くらしを たいけんしよう！",
      spots: {
        morning: { area: "residential", tx: 12, ty: 59, note: "じゅうたくがいの ポストの まえ" },
        afternoon: { area: "shopping", tx: 54, ty: 60, note: "しょうてんがいの スーパー ちかく" },
        evening: { area: "station", tx: 73, ty: 58, note: "えきまえの バスロータリー ちかく" }
      },
      greetings: [
        "こんにちは。スーパーでの おかいものや、じぶんの いえでの りょうり・そうじたいけん、ぜひ ちょうせんしてみてね！",
        "かじは おうちの ひと みんなで きょうりょくして おこなうと、まいにちが もっと たのしくなりますよ。",
        "あわてずに ゆっくり あるくと、まいにち とおる みちにも くらしの ちえが たくさん みつかりますよ。"
      ],
      timeGreetings: {
        morning: [
          "おはようございます。あさは せんたくものを ほしたり、あさの じゅんびを して げんきに スタートする じかんですね。",
          "ごぜんちゅうに ポストへ おてがみを だしたり、ごきんじょに あいさつすると きもちが いいですよ。",
          "「じぶんの いえ」で あさの じゅんびミッションに ちょうせんしてみると、まいにちの だんどりが バッチリになりますよ！"
        ],
        afternoon: [
          "こんにちは。おひるの しょうてんがいの スーパーで、1,000えんいないの ゆうごはんの おかいものに ちょうせんしてみませんか？",
          "エコバッグを つかったり、しょくひんトレイを リサイクルしたり、ちきゅうに やさしい くふうが すてきですね。",
          "がっこうの なかの きゅうしょくはいぜんだいや てあらいばも、まいにちの せいかつを ささえる たいせつな ばしょですよ。"
        ],
        evening: [
          "ゆうがたに なりましたね。かってきた ざいりょうで、じぶんの いえの だいどころで「やさいスープ」を つくってみましょう！",
          "くらくなる まえに ぼうはんとうが ともって、かえりみちを やさしく てらしてくれるんですね。",
          "きょうも くらしの ちえに たくさん であえましたね。おうちでも おてつだいしてみよう！"
        ]
      },
      areaLines: {
        forest: ["もりの すばこや かんばん、しぜんと なかよく くらすための おもいやりが かんじられますね。", "おちばや きのみも、むかしから ちいきの くらしに いかされてきたんですよ。"],
        riverside: ["かわべの はしや すいいひょうじは、ちいきの あんぜんと つながりを まもっているんですね。", "きれいな かわを つぎの せだいへ のこすために、ゴミを もちかえることも たいせつですね。"],
        library: ["としょかんの へんきゃくポストの おかげで、しまっている じかんでも ほんを かえせるんですね。", "ちいきの れきしを つたえる どうぞうや せきひ、たいせつに うけつがれているのが すてきです。"],
        park: ["こうえんの ルールかんばんや へいわの かね、みんなが あんしんして すごせる くふうですね。", "かだんの おていれを してくれる ちいきの かたがたに かんしゃしたいですね。"],
        plaza: ["ちゅうおうひろばの けいじばんや ぼうはんとう、とけいだいは まちの くらしの シンボルですね。", "ほういじしんが あると、はじめて きた ひとにも ほうこうが わかって しんせつですね。"],
        school: ["しょうがっこうの こうていと こうしゃは、ちいきの ひなんばしょにも なる たいせつな しせつなんですよ。", "しょうこうぐちから がっこうの なかに はいって、くらしの ルールや せつびも けんがくしてみましょう！"],
        school_inside: ["げたばこや かさたて、ひなんけいろずに しょうかき…がっこうの なかは あんぜんと せいかつの ちえが いっぱい！", "ほけんしつの しんちょうけいや てあらいば、まいにちの けんこうを まもる たいせつな ばしょですね。"],
        residential: ["あかい やねの「じぶんの いえ」に はいって、りょうり・おかたづけ・あさの じゅんびを たいけんできますよ！", "こうばんの おまわりさん体験や、ごみぶんべつチャレンジも ぜひ やってみてくださいね！"],
        home_inside: ["ようこそ「じぶんの いえ」へ！ だいどころで やさいスープづくり、そうじどうぐいれで おかたづけを たいけんしてみよう！", "せんたくき・クローゼット・れいぞうこ・ながしだいまで、いしょくじゅうの ちえが いっぱいですよ！"],
        shopping: ["しょうてんがいの スーパーで「きょうの ゆうごはんの ざいりょう（よさん 1,000えん）」の おかいものに ちょうせんしてみてね！", "はいたつやさん体験や エコバッグ、リサイクルばこも ぜひ チェックしましょう！"],
        station: ["てんじブロック、くるまいすよう スロープ、しょうぼうしょ…だれもが あんしんして くらせる まちですね。", "ようこそアーチを みると、この まちに かえってきたなあと ほっとします。"]
      },
      hintsByArea: {
        forest: "もりの フクロウぞうや すばこ、しぜんと いっしょに くらす くふうを みてみてくださいね。",
        riverside: "かわべの きの はしと すいいひょうじ・すいもん、ちいきの あんぜんを まもる くふうが わかりますよ。",
        library: "としょかんの へんきゃくポストや こちず、まちを ひらいた ひとの どうぞうも ぜひ みてくださいね。",
        park: "こうえんの へいわの かねと みずのみば、みんなの やさしい やくそくが わかりますよ。",
        plaza: "ちゅうおうひろばの ぼうはんとう、こうしゅうトイレ、ぼうさいむせんを チェックしてみてくださいね。",
        school: "がっこうの いりぐちから なかへ はいれますよ！ こうていの ひゃくようばこや サツマイモばたけも すてきです。",
        school_inside: "がっこうの なかの げたばこ、ひなんけいろず、しょうかき、てあらいば、きゅうしょくはいぜんだいを みてみてね！",
        residential: "こうばんで おまわりさん体験！ あかい やねの「じぶんの いえ」にも はいってみよう！",
        home_inside: "だいどころで りょうり体験、そうじどうぐいれで おかたづけ、げんかんで あさの じゅんびミッションに ちょうせんしてみてね！",
        shopping: "しょうてんがいの はいたつやさん体験と、スーパーでの 1,000えん おかいもの体験を してみよう！",
        station: "しょうぼうしょで しょうぼうし体験！ えきまえの てんじブロックや AED、おしボタンも みてみましょう！"
      }
    }
  };
  var CHARACTER_ORDER = ["riku", "sora", "kai", "saku", "tsuki", "nami"];

  // src/data/discoveriesSchool.ts
  var SCHOOL_DISCOVERIES = [
    // ================= CREATURES (1) =================
    {
      id: "school_medaka",
      name: "理科室のメダカの水槽",
      category: "creatures",
      area: "school_inside",
      mapId: "school_inside",
      tx: 19,
      ty: 4,
      range: 92,
      propType: "medaka_tank",
      summary: "理科室で大切に育てられているメダカの水槽。水草のあいだを小さなメダカが元気に泳いでいます。",
      trivia: "メダカは漢字で「目高」と書くよ！ 目の位置が頭の上のほうについていて、水面の上の敵やエサを見つけやすいからなんだって！",
      comments: {
        riku: "ちっちゃくてかわいい！ 水草のかくれがをスイスイ探検してるみたいだ！",
        sora: "みんなで群れになって泳ぐ姿、チームワークがいいな！",
        kai: "メダカのたまごは透明だから、顕微鏡で観察すると中で育つ様子や心臓の鼓動まで見えるんだよ。",
        saku: "オレンジ色と黄色のメダカがキラキラしてきれい〜♪ 毎日ごはんをもらってるんだね！",
        tsuki: "水草が酸素を出してくれるおかげで、メダカが気持ちよく息をできるんだよ。",
        nami: "クラスのみんなで生きもの当番をして、命の大切さを学んでいるんですね。"
      }
    },
    // ================= PLANTS (2) =================
    {
      id: "school_morning_glory",
      name: "観察日記のアサガオ",
      category: "plants",
      area: "school_inside",
      mapId: "school_inside",
      tx: 10,
      ty: 3,
      propType: "morning_glory_pot",
      summary: "1・2年生の教室の窓べで育てているアサガオの鉢植え。つるが支柱にくるくる巻きついています。",
      trivia: "アサガオのつるは必ず上から見て「反時計回り（左巻き）」に支柱へ巻きついていくよ！ 朝の光で花が開き、お昼ごろにはしぼむんだ。",
      comments: {
        riku: "うわあ、つるがぐんぐん伸びてる！ 毎日観察日記をつけるのが楽しみだね！",
        sora: "朝いちばんにパッと花をひらくなんて、早起き名人だぜ！",
        kai: "つるが巻きつく向きがいつも同じなのは、植物の成長の不思議な性質なんだよ。",
        saku: "紫とピンクのラッパみたいな花、とってもかわいいね♪",
        tsuki: "葉っぱに小さな毛が生えてて、種から双葉が出たときの形も特徴的なんだよ。",
        nami: "毎日お水をあげて変化を記録する、生活科の定番のすてきな学びですね。"
      }
    },
    {
      id: "school_hyacinth",
      name: "水耕栽培のヒヤシンス",
      category: "plants",
      area: "school_inside",
      mapId: "school_inside",
      tx: 14,
      ty: 8,
      propType: "hyacinth_jar",
      summary: "透明なガラスびんに水を入れて育てているヒヤシンス。白い根っこが伸びる様子がよく見えます。",
      trivia: "球根の中には花が咲くための栄養がたっぷりつまっているから、土がなくても水と光だけで美しい花を咲かせることができるんだよ！",
      comments: {
        riku: "普段は土の下で見えない根っこが丸見えだ！ すごく面白いね！",
        sora: "水だけでこんなにきれいな花が咲くなんて、球根のパワーすごいぜ！",
        kai: "水耕栽培（すいこうさいばい）をすると、根が毎日どれくらい伸びるか定規で測って観察できるんだ。",
        saku: "紫のお花がとってもいい香り〜♪ ガラスのびんも涼しげでステキ！",
        tsuki: "まっしろな根っこがレースみたいにきれいに伸びているよ。",
        nami: "お水をこまめに取りかえてあげることで、元気に咲いてくれるんですね。"
      }
    },
    // ================= TOWN / SCHOOL LIFE (10) =================
    {
      id: "school_shoe_locker",
      name: "昇降口の上履き入れ",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 15,
      ty: 19,
      range: 92,
      propType: "shoe_locker",
      summary: "学校の昇降口にずらりと並ぶ下駄箱。外靴から上履きに履きかえて、校舎の中をきれいに保ちます。",
      trivia: "靴のかかとをそろえて入れると、見た目も気持ちいいうえに、急いで避難するときにもサッと取り出せて安全なんだよ！",
      comments: {
        riku: "自分の名前シールを見つけると、なんだか学校に来たーって実感がわくね！",
        sora: "かかとをピシッとそろえて入れると、気分もシャキッとするぜ！",
        kai: "外靴と上履きを分けることで、校舎の中に土やほこりを持ち込まない衛生的な工夫なんだ。",
        saku: "みんなの上履きがきれいに並んでいて、気持ちがいいね♪",
        tsuki: "校庭でたくさん遊んだあとも、ここで履きかえれば廊下はピカピカだね。",
        nami: "みんなで使う学校をきれいに保つ、毎日の大切な生活習慣ですね。"
      }
    },
    {
      id: "school_umbrella_stand",
      name: "昇降口の傘立て",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 20,
      ty: 19,
      propType: "umbrella_stand",
      summary: "雨の日に色とりどりの傘がならぶ昇降口の傘立て。くるくる巻いてネームバンドを留めるのがマナーです。",
      trivia: "濡れた傘をくるっと丸めて入れると、となりの友だちの傘とからまず、床もびしょびしょにならずに安全なんだよ！",
      comments: {
        riku: "赤・青・黄色の傘が並んでカラフルだね！ 自分の傘がすぐわかりそう！",
        sora: "雨の日は傘をさして視界が狭くなるから、気をつけて登校しようぜ！",
        kai: "傘立ての下に受け皿があって、しずくが床に広がって滑らないように工夫されているんだ。",
        saku: "雨の日の昇降口も、カラフルな傘が並ぶとちょっと楽しくなるね♪",
        tsuki: "雨のしずくの音を聞きながら帰るのも、たまにはいいものだよ。",
        nami: "傘をきちんと巻いて入れるちょっとした気配りが、みんなの安全を守りますね。"
      }
    },
    {
      id: "school_motto_board",
      name: "学校のめあてパネル",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 19,
      ty: 16,
      range: 92,
      propType: "school_motto_board",
      summary: "昇降口に掲げられた「げんきにあいさつ・なかよくまなぶ」の学校目標パネル。",
      trivia: "毎朝みんなの目に入る昇降口に目標を飾ることで、学校じゅうが明るくやさしい気持ちで一日をスタートできるんだよ！",
      comments: {
        riku: "「げんきにあいさつ！」よし、町でも学校でも大きな声であいさつしよう！",
        sora: "毎日これを見て元気をチャージしてから教室へ向かうんだぜ！",
        kai: "みんなで同じ目標を共有すると、学年がちがっても協力しやすくなるんだよ。",
        saku: "すてきな言葉が書いてあるね♪ 今日も楽しい一日になりそう！",
        tsuki: "生きものにも友だちにも、やさしい気持ちで接しようって書いてあるよ。",
        nami: "あたたかいあいさつが飛び交う学校は、地域の自慢ですね。"
      }
    },
    {
      id: "school_evacuation_map",
      name: "廊下の避難経路図",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 11,
      ty: 11,
      range: 92,
      propType: "evacuation_map",
      summary: "地震や火事が起きたときに、どの道を通って校庭へ避難すればよいか示した大切な地図です。",
      trivia: "避難するときの合言葉は「お・は・し・も」（おさない・はしらない・しゃべらない・もどらない）！ 普段から出口を確認しておこう！",
      comments: {
        riku: "現在地と非常口が赤い矢印で書いてあるね！ 探検マップとしてもバッチリ頭に入れたぞ！",
        sora: "「お・は・し・も」をしっかり守って、落ち着いて行動するのがカッコいいんだぜ！",
        kai: "部屋ごとに現在地マークが違うから、どの教室にいても最短の安全ルートがわかるんだ。",
        saku: "もしものときに迷わないように、みんなで確認しておくの大事だね！",
        tsuki: "避難訓練でちゃんと練習しておけば、いざというときも安心だよ。",
        nami: "学校のみんなの命を守る、とても大切な安全の地図ですね。"
      }
    },
    {
      id: "school_handwash_sink",
      name: "廊下の手洗い場",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 14,
      ty: 11,
      range: 92,
      propType: "handwash_sink",
      summary: "蛇口がずらりと並ぶ廊下の手洗い場。外遊びのあとや給食の前に、みんなで手洗い・うがいをします。",
      trivia: "せっけんをつけて指の間や手首まで30秒くらい丁寧に洗うと、目に見えないバイ菌や汚れをしっかり落とせるんだよ！",
      comments: {
        riku: "探検から戻ったら、まずここでゴシゴシ手洗いだね！",
        sora: "冷たい水が気持ちいいぜ！ 蛇口をきゅっと閉めて節水もバッチリ！",
        kai: "手洗い場の高さは、低学年の子でも使いやすいように少し低めに設計されているんだよ。",
        saku: "泡をモコモコにして洗うの楽しいよね♪ ハンカチも忘れずに！",
        tsuki: "植物にお水をあげるジョウロも、ここでくむんだね。",
        nami: "手洗い・うがいと節水、どちらも毎日の暮らしの基本ですね。"
      }
    },
    {
      id: "school_lunch_cart",
      name: "給食配膳台（きゅうしょくワゴン）",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 24,
      ty: 11,
      range: 92,
      propType: "lunch_cart",
      summary: "おいしい給食の食缶や牛乳、パンをのせて運ぶ給食ワゴン。お昼前になると良い香りがただよいます。",
      trivia: "学校の給食は、成長に必要な栄養バランスを栄養士さんが毎日考えて、地元の新鮮な野菜もたくさん使って作られているんだよ！",
      comments: {
        riku: "うわー、いいにおい！ 今日の献立はカレーかな？ それとも揚げパンかな！",
        sora: "おなかペコペコだぜ！ 給食当番でエプロンつけて運ぶの楽しいよな！",
        kai: "食べ物を赤・黄・緑の3つの栄養グループにわけると、バランスのよい食事がよくわかるんだ。",
        saku: "みんなで「いただきます！」って食べる給食、最高においしいよね♪",
        tsuki: "商店街の八百屋さんや農家さんが育てた野菜も入っているのかな！",
        nami: "作ってくれた人や食べ物の命に感謝して、残さずおいしくいただきたいですね。"
      }
    },
    {
      id: "school_art_board",
      name: "みんなの図工作品",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 3,
      ty: 11,
      range: 92,
      propType: "student_art_board",
      summary: "廊下の壁にずらりと飾られた、町探検の絵やカラフルな図工作品。みんなの個性が光っています。",
      trivia: "同じ町を歩いて見ても、人それぞれ気づくことや心に残る景色が違うよ！ 友だちの作品を見ると新しい発見があるんだ！",
      comments: {
        riku: "わあ、噴水や電車、森の虫たちの絵がいっぱい！ どれも上手だなあ！",
        sora: "色づかいがダイナミックで元気が出る作品ばかりだぜ！",
        kai: "観察した特徴を絵に描いてみると、言葉だけでは気づかなかった細かな部分が見えてくるんだよ。",
        saku: "みんな違ってみんないいね♪ 廊下が小さな美術館みたい！",
        tsuki: "お花や鳥の絵を見てると、描いた人のやさしい気持ちが伝わってくるよ。",
        nami: "それぞれの発見を共有し合うと、町のことがもっと好きになりますね。"
      }
    },
    {
      id: "school_blackboard",
      name: "教室の黒板とチョーク",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 5,
      ty: 2,
      range: 96,
      propType: "blackboard",
      summary: "1・2年生の教室の正面にある大きな黒板。日直の名前や今日の予定、学習のまとめが書かれています。",
      trivia: "「黒板」という名前なのに濃い緑色をしているのは、光の反射をおさえて目にやさしく、白いチョークの文字がいちばん見やすいからなんだよ！",
      comments: {
        riku: "日直の予定表に「生活科・まち探検」って書いてある！ ぼくたちのことだ！",
        sora: "黒板消しできれいに消すとスッキリ気持ちいいんだよな！",
        kai: "最近のチョークはホタテの貝がらをリサイクルして作られているものも多いんだよ。エコだね！",
        saku: "カラフルなチョークでお花のイラストも描いてあってかわいいね♪",
        tsuki: "目にやさしい深い緑色って、森の色にも似ていて落ち着くね。",
        nami: "みんなの意見を黒板に書き出してまとめると、考えがぐんと広がりますね。"
      }
    },
    {
      id: "school_randoseru_shelf",
      name: "教室のランドセル棚",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 2,
      ty: 3,
      range: 92,
      propType: "randoseru_shelf",
      summary: "教室のうしろに並ぶ個人ロッカー。赤・黒・青など色とりどりのランドセルがきちんとしまわれています。",
      trivia: "ランドセルは両手があいて安全に歩けるうえに、万が一後ろに転んだときも頭や背中を守るクッションの役割もしてくれるんだよ！",
      comments: {
        riku: "探検リュックみたいに両手があくから、登下校も安全なんだね！",
        sora: "6年間ずーっと一緒に通う相棒だぜ！ いろんな色があってカッコいいな！",
        kai: "「ランドセル」という言葉は、オランダ語の背負いかばん「ランセル」が由来なんだよ。",
        saku: "自分のロッカーをきれいに整頓しておくと、忘れ物もしにくくなるね♪",
        tsuki: "教科書や観察ノート、筆箱がぎゅっと詰まっているんだね。",
        nami: "自分の持ち物を決められた場所に片づける、大切な自立の練習ですね。"
      }
    },
    {
      id: "school_library_shelf",
      name: "図書コーナーの絵本棚",
      category: "town",
      area: "school_inside",
      mapId: "school_inside",
      tx: 5,
      ty: 16,
      range: 96,
      propType: "bookshelf_tall",
      summary: "学校の図書コーナーに並ぶ大きな本棚。生きもの図鑑や物語の絵本がわかりやすく分類されています。",
      trivia: "本棚の本は「日本十進分類法」というルールで番号ごとに並んでいるから、探したいテーマの本がすぐ見つけられるんだよ！",
      comments: {
        riku: "うわあ、昆虫図鑑も電車の本もある！ 休み時間にずっといたくなっちゃうな！",
        sora: "カーペットに座ってみんなで絵本を読むの、落ち着いていいよな！",
        kai: "町探検で見つけた不思議を、ここで図鑑をひらいてすぐ調べられるのが最高だね！",
        saku: "図書委員のユイちゃんがおすすめコーナーを作ってくれてるんだって♪",
        tsuki: "植物や鳥の図鑑をめくると、季節ごとの変化までわかって面白いよ！",
        nami: "本を通して世界中のいろんな暮らしや知恵に出会えるすてきな場所ですね。"
      }
    },
    // ================= WONDERS (7) =================
    {
      id: "school_fire_extinguisher",
      name: "廊下の消火器（しょうかき）",
      category: "wonders",
      area: "school_inside",
      mapId: "school_inside",
      tx: 22,
      ty: 11,
      propType: "fire_extinguisher",
      summary: "廊下の目立つ場所に置かれた真っ赤な消火器。小さな火をすぐに消すための防災アイテムです。",
      trivia: "消火器の中からはピンク色や白い粉（または泡）が勢いよく出て、火に酸素が届かないように包み込んで消すんだよ！ いたずらで触らないのが約束！",
      comments: {
        riku: "どこに置いてあるか覚えておくと、もしものとき大人の人にすぐ伝えられるね！",
        sora: "いたずら禁止！ 大事な防災アイテムだから大切に守ろうぜ！",
        kai: "火が燃え続けるには「酸素」が必要。消火剤の粉で酸素を遮断する科学の仕組みなんだよ。",
        saku: "町の消防署と合わせて、学校の中もしっかり守られているんだね！",
        tsuki: "定期点検のシールも貼ってあって、いつも使えるようにチェックしてるんだね。",
        nami: "安全に学校生活を送るための、とても頼もしい備えですね。"
      }
    },
    {
      id: "school_microscope",
      name: "理科室の顕微鏡（けんびきょう）",
      category: "wonders",
      area: "school_inside",
      mapId: "school_inside",
      tx: 15,
      ty: 5,
      range: 92,
      propType: "microscope",
      summary: "目では見えない小さな世界を大きく映し出す顕微鏡。花の花粉や水の中の小さな生きものを観察できます。",
      trivia: "顕微鏡は2枚の凸レンズを組み合わせて、数十倍から数百倍に拡大して見ることができるよ！ 太陽の光は絶対に直接見ないのが大切なルール！",
      comments: {
        riku: "うわあ、ミクロの世界の大探検だ！ 池の水を一滴のぞいてみたいなあ！",
        sora: "ふつうに見えないものが見えるなんて、まるでスーパーアイみたいだぜ！",
        kai: "接眼レンズと対物レンズの倍率をかけ合わせると、全部で何倍に見えるか計算できるんだよ！",
        saku: "お花の花粉って、顕微鏡で見るとトゲトゲや丸い宝石みたいな形なんだって♪",
        tsuki: "葉っぱの裏の小さな呼吸口（気孔）も見えるんだよ。自然ってすごいね！",
        nami: "道具を正しく大切に使うことで、普段気づかない世界が見えてくるんですね。"
      }
    },
    {
      id: "school_globe",
      name: "理科室の地球儀（ちきゅうぎ）",
      category: "wonders",
      area: "school_inside",
      mapId: "school_inside",
      tx: 21,
      ty: 7,
      propType: "school_globe",
      summary: "青い海と緑の大陸が描かれた丸い地球儀。すこし傾いた軸を中心にくるくる回ります。",
      trivia: "地球儀が約23.4度かたむいているのは、実際の地球もかたむきながら太陽のまわりを回っているから！ そのおかげで春夏秋冬の四季が生まれるんだよ！",
      comments: {
        riku: "くるくる回すと、世界中の国や海がぜんぶつながっているのがわかるね！",
        sora: "いつかこの地球儀の向こう側まで冒険してみたいなあ！",
        kai: "平らな世界地図とちがって、地球儀は大陸の大きさや距離が正確に表されているんだよ。",
        saku: "青い海がとっても広くてきれいだね♪ 日本はどこにあるかな？",
        tsuki: "地球のかたむきのおかげで、春の花や秋の紅葉の季節がめぐるんだね！",
        nami: "私たちが暮らすこの町も、広い地球の大切な一部分なんですね。"
      }
    },
    {
      id: "school_grand_piano",
      name: "音楽室のグランドピアノ",
      category: "wonders",
      area: "school_inside",
      mapId: "school_inside",
      tx: 26,
      ty: 4,
      range: 105,
      propType: "grand_piano",
      summary: "ツヤツヤの黒いボディが美しいグランドピアノ。88個の鍵盤から豊かな音色が生まれます。",
      trivia: "鍵盤を押すと、中にある小さなフェルトのハンマーがピンと張った金属の弦をたたいて音が出るんだよ！ 低い音ほど弦が長くて太いんだ！",
      comments: {
        riku: "中をのぞくと弦がいっぱい張ってある！ すごい仕組みだなあ！",
        sora: "強く弾くと大きな音、やさしく弾くと小さな音が出るんだな！",
        kai: "グランドピアノの大きな羽のようなフタは、音の波を客席へきれいに反射させる役割があるんだよ。",
        saku: "ポロロンって弾くと音楽室いっぱいにきれいな音が響くね♪",
        tsuki: "低い音は大きな川みたいで、高い音は小鳥のさえずりみたいに聞こえるよ。",
        nami: "みんなで校歌や合奏を楽しむ、学校のあたたかい思い出が詰まった楽器ですね。"
      }
    },
    {
      id: "school_xylophone",
      name: "音楽室のリズム木琴",
      category: "wonders",
      area: "school_inside",
      mapId: "school_inside",
      tx: 30,
      ty: 5,
      range: 92,
      propType: "xylophone",
      summary: "長さのちがう木の板が並んだ木琴。バチでたたくと温かみのあるコロコロとした音が出ます。",
      trivia: "木の板が「長いほど低い音」、「短いほど高い音」が出るよ！ 下についているパイプは音を大きく響かせるための共鳴管なんだ！",
      comments: {
        riku: "ドレミファソラシド！ 左から右へだんだん板が短くなってるね！",
        sora: "リズムに合わせてトントンたたくの、めちゃくちゃ楽しいぜ！",
        kai: "短い板のほうが1秒間に速く振動するから、高い音に聞こえるんだよ。音の科学だね！",
        saku: "木のやさしい音色って、聞いてるだけで笑顔になっちゃうね♪",
        tsuki: "森の木から生まれた楽器だと思うと、なんだか森の音が聞こえる気がするよ。",
        nami: "友だちとパートを分け合って合奏すると、協力する楽しさが味わえますね。"
      }
    },
    {
      id: "school_height_scale",
      name: "保健室の身長計と体重計",
      category: "wonders",
      area: "school_inside",
      mapId: "school_inside",
      tx: 23,
      ty: 17,
      range: 92,
      propType: "height_scale",
      summary: "保健室にある背の高さと体重を測る道具。毎年の身体測定で自分の成長をたしかめます。",
      trivia: "人の身長は、実は「朝起きたとき」がいちばん高くて、夕方はすこしだけ低くなるよ！ 寝ている間に背骨のクッションがふくらむからなんだって！",
      comments: {
        riku: "去年より何センチ伸びたかな？ 背筋をピンと伸ばして測ろう！",
        sora: "いっぱい食べていっぱい遊んで、ぐんぐん大きくなるぞー！",
        kai: "背骨のあいだの軟骨が重力で少しずつ縮むから、朝と夕方で1〜2cmくらい差が出るんだよ。",
        saku: "自分の成長が数字でわかると、なんだかお兄さん・お姉さんになった気分だね♪",
        tsuki: "植物と同じように、ぼくたちも毎日すこしずつ成長しているんだね。",
        nami: "自分の体の変化を知って健康を大切にするのも、生活科の大事な学びですね。"
      }
    },
    {
      id: "school_eye_chart",
      name: "保健室の視力検査表",
      category: "wonders",
      area: "school_inside",
      mapId: "school_inside",
      tx: 29,
      ty: 16,
      propType: "eye_chart",
      summary: "保健室の壁に貼られた「C」のマークが並ぶ視力検査表。遠くの文字がどれくらい見えるか調べます。",
      trivia: "この「C」の形は「ランドルト環（かん）」というよ！ 文字が読めない小さな子どもでも、世界じゅうの誰でも同じ基準で目の見え方を測れるんだ！",
      comments: {
        riku: "うえ！ みぎ！ ひだり！ 遠くの小さなマークまで当てられるとうれしいね！",
        sora: "片目をかくしてじっと見るの、なんだか狙撃手みたいで燃えるぜ！",
        kai: "5メートル離れた場所から測るのが標準で、すき間の向きで視力の数値を調べるんだよ。",
        saku: "本を読むときは明るい場所で、画面から目を離して大切にしようね♪",
        tsuki: "ときどき遠くの緑の木々をながめると、目がリラックスして休まるんだよ。",
        nami: "大切な目を守るために、正しい姿勢と明るさを心がけたいですね。"
      }
    }
  ];

  // src/data/discoveriesTownExtra.ts
  var R1 = 24;
  var R2 = 48;
  var TOWN_EXTRA_DISCOVERIES = [
    // ================= NEW TOWN CREATURES (9) =================
    {
      id: "rhino_beetle",
      name: "森のカブトムシ",
      category: "creatures",
      area: "forest",
      tx: 24,
      ty: 12,
      propType: "beetle",
      summary: "立派なツノをもつ夏の森の王者カブトムシ。クヌギの木の甘い樹液に集まります。",
      trivia: "カブトムシは自分の体重の20倍もの重さを引っ張れる力持ち！ ツノは相手を持ち上げて押し出すために使われるよ。",
      comments: {
        riku: "うわあ、立派なツノだ！ 森の探検でいちばんの宝物を見つけた気分！",
        sora: "すげーパワーだな！ ぼくも負けないくらい元気いっぱいだぜ！",
        kai: "かたい前羽の下に、うすい後ろ羽をたたんでいて、意外と上手に飛べるんだよ。",
        saku: "ツヤツヤの茶色がカッコいいね♪ そっと見守ってあげよう！",
        tsuki: "樹液をおいしそうに吸ってるよ。おどろかせないように静かに観察しようね。",
        nami: "豊かな森の自然が守られているからこそ、カブトムシも暮らせるんですね。"
      }
    },
    {
      id: "forest_cicada",
      name: "ミンミンゼミ",
      category: "creatures",
      area: "forest",
      tx: 14,
      ty: 6,
      propType: "cicada",
      summary: "「ミーンミンミン！」と元気な声で夏の森をにぎわせるセミ。木の幹にしっかりつかまっています。",
      trivia: "セミの幼虫は何年も土の中で暮らしてから地上に出て羽化するよ。鳴くのはオスだけで、おなかの空洞で音を大きくひびかせているんだ！",
      comments: {
        riku: "すごい大音量！ 木のどこにとまっているか探すのも探検みたいだね！",
        sora: "夏の森の応援団長みたいだぜ！ 声の大きさが半端ないな！",
        kai: "おなかの中が太鼓のように空洞になっているから、小さな体でも遠くまで届く声が出せるんだよ。",
        saku: "セミの声を聞くと、夏休みがきたーってワクワクしちゃうね♪",
        tsuki: "近くにぬけがらもあるかな？ 土の中でずっとがんばって育ったんだね。",
        nami: "季節の訪れを音で知らせてくれる、自然のカレンダーみたいですね。"
      }
    },
    {
      id: "river_frog",
      name: "川辺のアマガエル",
      category: "creatures",
      area: "riverside",
      tx: 42,
      ty: 14,
      propType: "frog",
      summary: "きれいな緑色の小さなアマガエル。葉っぱの上で雨の気配をかんじて鳴きます。",
      trivia: "アマガエルはまわりの色に合わせて、体の色を緑から茶色っぽくすこし変えることができるよ！ 指先の丸い吸盤で葉っぱにピタッとくっつくんだ。",
      comments: {
        riku: "ぴょこんと跳ねた！ 葉っぱと同じ色だから、よく見ないと気づかないね！",
        sora: "ジャンプ力すごいな！ 体の何倍も遠くまでひとっ飛びだぜ！",
        kai: "雨が近づいて湿度が高くなると鳴くから、昔から「雨の予報士」と呼ばれているんだよ。",
        saku: "ちっちゃな手足がかわいい〜♪ ケロケロって歌ってるみたい！",
        tsuki: "水辺の草むらがかくれがなんだね。きれいな水がある証拠だよ！",
        nami: "田んぼや川辺の虫を食べてくれる、自然の大切な仲間ですね。"
      }
    },
    {
      id: "river_crab",
      name: "清流のサワガニ",
      category: "creatures",
      area: "riverside",
      tx: 51,
      ty: 6,
      propType: "crab",
      summary: "きれいな川辺の石の下にかくれて暮らす小さなサワガニ。ヨコ歩きがとくいです。",
      trivia: "サワガニは海へ下りず、一生をきれいな川（淡水）で過ごすカニなんだ。水がよごれると生きられないから、きれいな川のバロメーターだよ！",
      comments: {
        riku: "石のすきまからハサミをちょこんと出してる！ 川の北岸まで来てよかった！",
        sora: "ヨコ歩きがめちゃ速いな！ 小さくても元気いっぱいだぜ！",
        kai: "サワガニはたまごからそのまま小さなカニの姿で生まれて、お母さんのおなかで守られるんだよ。",
        saku: "赤っぽい色がつやつやしててかわいいね♪ そっと見守ろう！",
        tsuki: "石の下は涼しくて安心なんだね。観察したらそっと元の場所へ残しておこうね。",
        nami: "この川の水がとてもきれいなことを教えてくれる、大切な生きものですね。"
      }
    },
    {
      id: "park_pillbug",
      name: "公園のダンゴムシ",
      category: "creatures",
      area: "park",
      tx: 8,
      ty: R1 + 18,
      propType: "pillbug",
      summary: "落ち葉の下や石のそばで見つかるダンゴムシ。びっくりするとまんまるに丸まります。",
      trivia: "ダンゴムシは実は虫ではなく、エビやカニに近い甲殻類の仲間なんだよ！ 落ち葉を食べて土を豊かにしてくれる森と公園のお掃除屋さん！",
      comments: {
        riku: "ころんと丸まった！ まるで小さなビー玉みたいでおもしろいなあ！",
        sora: "敵から身を守る防御ポーズだな！ まんまるガードがかっこいいぜ！",
        kai: "ダンゴムシは迷路を歩かせると「右・左・右・左」と交互に曲がる「交替性転向反応」をするんだよ。",
        saku: "手の上でころころ転がるとかわいいね♪ 終わったら葉っぱの下へ返してあげよう。",
        tsuki: "枯れた葉っぱを食べて、新しい植物が育つ土を作ってくれているんだね。",
        nami: "小さな生きものも、公園の自然をきれいに保つ大事な役割をもっているんですね。"
      }
    },
    {
      id: "park_ants",
      name: "アリの行列",
      category: "creatures",
      area: "park",
      tx: 21,
      ty: R1 + 14,
      propType: "ants",
      summary: "一列になって食べ物を巣へ運ぶ働きアリたち。みんなで力を合わせて暮らしています。",
      trivia: "アリが迷わず一列に歩けるのは、先を歩くアリが地面に「道しるべフェロモン」というにおいを残しているからだよ！",
      comments: {
        riku: "ずーっと一列に続いてる！ たどっていったら巣の入り口が見つかるかな！",
        sora: "みんなで大きなかけらを運んでるぞ！ チームワーク抜群だな！",
        kai: "すれ違うときに触角をちょんと合わせるのは、においで仲間かどうか確認しているんだよ。",
        saku: "「こんにちは」「がんばってね」ってあいさつしながら歩いてるみたいだね♪",
        tsuki: "ふまないように気をつけて歩こうね。みんな一生懸命お仕事してるよ。",
        nami: "小さな体で協力し合って暮らす姿、わたしたちの町づくりにも似ていますね。"
      }
    },
    {
      id: "plaza_pigeon",
      name: "中央広場のハト",
      category: "creatures",
      area: "plaza",
      tx: 54,
      ty: R1 + 13,
      propType: "pigeon",
      summary: "首を前後にふりながらトコトコ歩く広場のハト。のんびり広場を見わたしています。",
      trivia: "ハトが歩くときに首をふるのは、景色がぶれないように目の位置を一瞬止めてしっかり見ているからなんだって！",
      comments: {
        riku: "首をふりながら歩く姿、リズムがあって見ていて楽しいなあ！",
        sora: "パタパタッと一気に空へ飛び立つと、けっこうスピードが速いんだぜ！",
        kai: "ハトは地球の磁場や太陽の位置を感じ取る「帰巣本能」がとても優れているんだよ。",
        saku: "羽の色が光にあたると少しキラキラして、とってもきれいだね♪",
        tsuki: "広場でのんびり日向ぼっこしてるよ。そっと見守ってあげようね。",
        nami: "昔から平和の象徴として親しまれてきた鳥さん。広場にぴったりですね。"
      }
    },
    {
      id: "swallow_nest",
      name: "商店街のツバメの巣",
      category: "creatures",
      area: "shopping",
      tx: 42,
      ty: R2 + 5,
      propType: "swallow_nest",
      summary: "お店の軒下に泥と枯れ草で作られたツバメの巣。ひな鳥たちが元気にごはんを待っています。",
      trivia: "ツバメが人通りの多い商店街や駅に巣をつくるのは、カラスなどの天敵が人の近くには近づきにくいからなんだよ！",
      comments: {
        riku: "うわっ、お店の屋根の下に上手に作ったね！ 絶好の安全スポットだ！",
        sora: "親鳥がビューンってすごいスピードで虫を運んでくるぞ！",
        kai: "春になると南の国から何千キロも海を渡って日本へやってくる「渡り鳥」なんだよ。",
        saku: "お店の人も下にダンボールを敷いてやさしく見守ってるんだって♪ あたたかいね！",
        tsuki: "ちいさなクチバシがぴょこんと並んでるよ。元気に巣立てますように！",
        nami: "人と鳥が安心して暮らしを分け合う、商店街のすてきな風景ですね。"
      }
    },
    {
      id: "school_honeybee",
      name: "花壇のミツバチ",
      category: "creatures",
      area: "school",
      tx: 85,
      ty: R1 + 9,
      propType: "honeybee",
      summary: "ヒマワリや花壇の花から花へ飛びまわるミツバチ。足に黄色い花粉をつけています。",
      trivia: "ミツバチは巣へ帰ると「8の字ダンス」を踊って、太陽の向きと花までのきょりを仲間に伝えることができるんだよ！",
      comments: {
        riku: "ダンスで花の場所を教え合うなんて、すごい探検チームだね！",
        sora: "ブンブン飛び回って大忙しだな！ そっと離れて観察しようぜ！",
        kai: "ミツバチが花粉を運んでくれるおかげで、植物は実や種をつくることができるんだ。",
        saku: "しましま模様がかわいいね♪ びっくりさせないように静かに見てよう。",
        tsuki: "お花とミツバチは助け合って生きているんだね。自然のつながりってすごいな。",
        nami: "私たちが食べる果物や野菜も、ミツバチの働きにたくさん支えられているんですよ。"
      }
    },
    // ================= NEW TOWN PLANTS (8) =================
    {
      id: "park_dandelion",
      name: "タンポポと綿毛",
      category: "plants",
      area: "park",
      tx: 16,
      ty: R1 + 17,
      propType: "dandelion_patch",
      summary: "元気な黄色い花と、ふわふわの白い綿毛が並ぶ公園のタンポポ。風にのって種が旅立ちます。",
      trivia: "タンポポの綿毛は、雨が降ると閉じて晴れの日だけひらくよ！ 風に乗って遠くまで飛べるようにパラシュートの形をしているんだ。",
      comments: {
        riku: "ふーっと吹くと、綿毛が空へ旅立っていくね！ どこまで飛ぶのかな！",
        sora: "アスファルトのすき間からでも咲くなんて、タンポポってめちゃくちゃ根性あるな！",
        kai: "実は1つの黄色い花に見えて、200個くらいの小さな花の集まりなんだよ。",
        saku: "黄色いお花もふわふわの綿毛も、春の公園にぴったりだね♪",
        tsuki: "根っこが地中深くまで伸びているから、踏まれてもまた元気に咲くんだよ。",
        nami: "昔から子どもたちの草花遊びに親しまれてきた、身近で愛らしいお花ですね。"
      }
    },
    {
      id: "river_cosmos",
      name: "川辺のコスモス",
      category: "plants",
      area: "riverside",
      tx: 53,
      ty: 17,
      propType: "cosmos_bed",
      summary: "川辺のそよ風にゆれるピンクや白のコスモス。細い茎でしなやかに風を受け流します。",
      trivia: "コスモスは漢字で「秋桜（あきざくら）」と書くよ。花びらが桜に似ていて、秋に美しく咲くからなんだって！",
      comments: {
        riku: "川風にゆらゆら揺れて、歩くだけで気持ちいい道だね！",
        sora: "細い茎なのに強い風が吹いても折れないんだな！ しなやかで強いぜ！",
        kai: "コスモスという言葉はギリシャ語で「調和」や「美しい秩序」という意味もあるんだよ。",
        saku: "うすいピンクと濃いピンクが並んでて、川辺がパッと華やかになるね♪",
        tsuki: "花びらの先がすこしギザギザしていて、よく見るととっても繊細な形だよ。",
        nami: "川辺をお散歩する人たちの目を楽しませてくれる、すてきな季節の花ですね。"
      }
    },
    {
      id: "school_sakura",
      name: "校庭のサクラの木",
      category: "plants",
      area: "school",
      tx: 70,
      ty: R1 + 4,
      propType: "sakura_tree",
      summary: "校舎のそばでみんなの成長を見守りつづける大きなサクラの木。春には淡いピンクの花が咲きます。",
      trivia: "サクラの花芽（はなめ）は、実は前の年の夏にできていて、冬の寒さを経験してから春にあたたかくなると目を覚まして咲くんだよ！",
      comments: {
        riku: "入学式から毎日みんなを見守ってくれる、学校のシンボルツリーだね！",
        sora: "春は花びらがひらひら舞う中で走るのが最高なんだぜ！",
        kai: "冬の寒さで休眠から目覚める「休眠打破」という仕組みがあるから、春にいっせいに咲くんだ。",
        saku: "ピンク色の花びらがふわっと広がって、見上げるだけで幸せな気分になるね♪",
        tsuki: "花が終わったあとのみずみずしい緑の葉っぱも、夏に涼しい木かげを作ってくれるよ。",
        nami: "卒業生も在校生も、みんなこのサクラの木の下でたくさんの思い出をつくるんですね。"
      }
    },
    {
      id: "forest_maple",
      name: "森のモミジの木",
      category: "plants",
      area: "forest",
      tx: 10,
      ty: 16,
      propType: "maple_tree",
      summary: "小さな手のひらのような形の葉をつけるモミジの木。季節がすすむと鮮やかな赤色に染まります。",
      trivia: "モミジの種には「プロペラ」のような羽がついていて、高い木からくるくる回りながら遠くまで飛んでいくんだよ！",
      comments: {
        riku: "葉っぱが星みたいでカッコいい！ プロペラの種も探してみたいな！",
        sora: "くるくる回る種を空に投げて遊びたくなるぜ！",
        kai: "秋に葉が赤くなるのは、気温が下がると葉の中に「アントシアニン」という赤い色素ができるからだよ。",
        saku: "真っ赤なモミジの葉っぱ、押し花にしてしおりにしたらオシャレだね♪",
        tsuki: "森の緑の中で赤い葉っぱがゆれて、とってもきれいな色のコントラストだよ。",
        nami: "四季の移り変わりを鮮やかに教えてくれる、森のすてきな木ですね。"
      }
    },
    {
      id: "forest_pinecone",
      name: "森のマツぼっくり",
      category: "plants",
      area: "forest",
      tx: 5,
      ty: 11,
      propType: "pinecone_spot",
      summary: "マツの木の下にころんと落ちているマツぼっくり。生活科の工作でも大人気の木の実です。",
      trivia: "マツぼっくりは晴れて乾いているとカサが開き、雨でぬれるとギュッと閉じるよ！ 晴れの日に種を遠くへ飛ばすためのすごい仕組みなんだ！",
      comments: {
        riku: "うわ、ゴロゴロ落ちてる！ 拾って工作に使うのも楽しいよね！",
        sora: "水につけると本当にカサが閉じるのか、今度ためしてみようぜ！",
        kai: "湿度の変化でカサが開閉するから、天然の湿度計としても観察できるんだよ。",
        saku: "リボンをつけたらかわいい飾りになりそうだね♪",
        tsuki: "リスさんたちもマツぼっくりの種が大好きなんだって。森の恵みだね！",
        nami: "自然の材料を使っておもちゃや飾りを作るのも、生活科の楽しい学びですね。"
      }
    },
    {
      id: "residential_herb",
      name: "玄関のハーブ鉢",
      category: "plants",
      area: "residential",
      tx: 24,
      ty: R2 + 5,
      propType: "herb_pot",
      summary: "住宅街のおうちの玄関先に置かれたミントの鉢植え。葉っぱをやさしくなでると爽やかな香りがします。",
      trivia: "ミントやローズマリーなどのハーブは、お料理の香りづけやお茶だけでなく、虫よけとしても暮らしに役立っているんだよ！",
      comments: {
        riku: "わあ、スッとするいい香り！ 歩いた疲れが吹き飛ぶみたいだ！",
        sora: "シャキッと目がさめる匂いだな！ 元気が出るぜ！",
        kai: "ミントの葉に含まれる「メントール」という成分が、涼しく感じる感覚を刺激するんだよ。",
        saku: "おうちの玄関にいい香りの鉢植えがあるって、とってもすてきだね♪",
        tsuki: "葉っぱのふちがギザギザしていて、よく見ると小さな産毛も生えているよ。",
        nami: "身近な植物を育てて暮らしに取り入れる、やさしい工夫ですね。"
      }
    },
    {
      id: "residential_persimmon",
      name: "住宅街の柿の木",
      category: "plants",
      area: "residential",
      tx: 11,
      ty: R2 + 12,
      propType: "persimmon_tree",
      summary: "お庭の片隅でオレンジ色の実をたわわにつける柿の木。昔から日本の住宅街でおなじみの果樹です。",
      trivia: "秋の終わりに木の上のほうに1つだけ実を残す「木守り（きもり）」という風習があるよ。鳥へのおすそ分けと、来年の豊作を願う優しい心なんだ！",
      comments: {
        riku: "オレンジ色の実がいっぱい！ なんだかほっこりする風景だなあ！",
        sora: "甘くてシャキシャキして美味しそうだな！ 鳥たちも狙ってるかも！",
        kai: "柿の葉はビタミンが豊富で、昔から「柿の葉寿司」など食べ物を包む知恵にも使われてきたんだよ。",
        saku: "つやつやのオレンジ色が青空に映えてとってもきれい♪",
        tsuki: "てっぺんに1つ残す「木守り」、鳥さんへの思いやりがすてきだね。",
        nami: "ご近所でおすそ分けし合うのも、あたたかい地域のつながりですね。"
      }
    },
    {
      id: "school_sweet_potato",
      name: "学校のサツマイモ畑",
      category: "plants",
      area: "school",
      tx: 86,
      ty: R1 + 10,
      propType: "sweet_potato_patch",
      summary: "小学校のみんなが生活科の授業で育てているサツマイモ畑。つるが元気いっぱいに伸びています。",
      trivia: "サツマイモは土の中の「根っこ」が大きくふくらんで栄養をためたものなんだよ！ 葉っぱが太陽の光をたくさん浴びるほど甘くなるんだ。",
      comments: {
        riku: "うわー、土の下にどれくらい大きなおいもが隠れているかワクワクするね！",
        sora: "みんなで「うんとこしょ！」ってつるを引っ張るいもほり、最高だよな！",
        kai: "ジャガイモは「茎」だけど、サツマイモは「根」がふくらんだものなんだ。面白い違いだね！",
        saku: "収穫したサツマイモで焼きいもパーティーしたいね♪",
        tsuki: "つるがどんどん伸びて葉っぱも青々してるよ。みんなのお世話が上手なんだね！",
        nami: "自分たちの手で育てて収穫すると、食べ物のありがたみがよく分かりますね。"
      }
    },
    // ================= NEW TOWN MONUMENTS (7 in town + 2 in wonders below) =================
    {
      id: "forest_owl_statue",
      name: "森のフクロウ像",
      category: "town",
      area: "forest",
      tx: 18,
      ty: 11,
      range: 92,
      propType: "mascot_statue",
      summary: "森エリアの入口に立つ、愛らしい石のフクロウ像。森の生きものを守る町のマスコットです。",
      trivia: "フクロウは「不苦労（ふくろう）」や「福来朗」とも書かれ、昔から森の知恵と幸せを運ぶ守り神として親しまれてきたんだよ！",
      comments: {
        riku: "森の探検の目印にぴったり！ 「いってきます！」って言いたくなるね！",
        sora: "くりくりした目がかわいいな！ 森のリーダーみたいだぜ！",
        kai: "石に彫られた羽の模様がとても丁寧だね。町の職人さんが作ってくれたのかな。",
        saku: "森のアイドル発見♪ ここで記念写真をとりたくなっちゃうね！",
        tsuki: "本物のフクロウさんも、夜になったらこの像のとなりに遊びに来るかもよ。",
        nami: "森を大切にするみんなの願いが込められた、すてきなモニュメントですね。"
      }
    },
    {
      id: "founder_hero_statue",
      name: "まちを開いた人の銅像",
      category: "town",
      area: "library",
      tx: 70,
      ty: 17,
      range: 98,
      propType: "hero_statue",
      summary: "図書館のそばに立つ、100年前にこの町の道と学び舎をつくった先人の銅像です。",
      trivia: "銅像がすこし緑色（青銅色）になっているのは、「緑青（ろくしょう）」というサビの膜が表面を守って、何百年も長持ちさせてくれているからだよ！",
      comments: {
        riku: "本を手にもって遠くを見つめているね！ ぼくもいろんなことを知りたいな！",
        sora: "かっこいいポーズだな！ 昔の人のパワーで今の町があるんだぜ！",
        kai: "台座のプレートを読むと、図書館や学校をみんなで協力して建てた歴史が書かれているよ。",
        saku: "みんなの町を大切に思ってくれた人なんだね。ありがとうって伝えたいな♪",
        tsuki: "木々にかこまれて、今の緑豊かな町をうれしそうに見守っているみたいだよ。",
        nami: "今の便利な暮らしがあるのは、昔の地域の人たちのおかげなんですね。"
      }
    },
    {
      id: "park_peace_bell",
      name: "公園の平和のかね",
      category: "town",
      area: "park",
      tx: 10,
      ty: R1 + 3,
      range: 98,
      propType: "peace_bell",
      summary: "公園の北の芝生に建つ、やさしい音色がひびく「平和のかね」のモニュメント。",
      trivia: "町のみんなが仲よく平和に暮らせるようにと願いをこめて建てられた鐘だよ。記念日や季節のイベントのときにきれいな音を鳴らすんだ！",
      comments: {
        riku: "立派な屋根と黄金色の鐘だね！ どんな音色が響くんだろう！",
        sora: "ゴーンって鳴ったら、公園じゅうに気持ちよく響きわたりそうだぜ！",
        kai: "鐘の形は音が長く美しく響くように、金属の厚みやカーブが細かく計算されているんだよ。",
        saku: "みんなの笑顔がずっと続きますようにって、お願いしたくなっちゃうね♪",
        tsuki: "鳥たちも鐘の屋根の上でひと休みすることがあるみたいだよ。",
        nami: "平和と助け合いの心を忘れないように、町の大切なシンボルになっているんですね。"
      }
    },
    {
      id: "river_guardian_stone",
      name: "川の守り石碑",
      category: "town",
      area: "riverside",
      tx: 42,
      ty: 17,
      range: 92,
      propType: "river_stone_monument",
      summary: "川辺の道ばたに立つ、青い波の模様が刻まれた石碑。川のめぐみと安全を祈っています。",
      trivia: "昔の大雨で川が増水したときの記録や、橋を架けたときの感謝の言葉が石に刻まれているよ。先人の防災の知恵を未来へ伝えているんだ！",
      comments: {
        riku: "波の模様がかっこいいね！ 川の歴史をずっと見守ってきたんだなあ！",
        sora: "大雨のときは川に近づかない！ 昔の人のメッセージをしっかり覚えておこうぜ！",
        kai: "過去の自然災害の記録を石碑に残すことは、命を守る大切な「防災の知恵」なんだよ。",
        saku: "青い波の彫刻がすてきだね。きれいな川をみんなで守っていきたいな♪",
        tsuki: "川は魚や植物を育ててくれる大切な存在。やさしく向き合いたいね。",
        nami: "自然の恵みに感謝しつつ、安全に暮らす知恵が刻まれているんですね。"
      }
    },
    {
      id: "station_welcome_arch",
      name: "駅前のようこそアーチ",
      category: "town",
      area: "station",
      tx: 78,
      ty: R2 + 5,
      range: 105,
      propType: "welcome_arch_monument",
      summary: "駅から町へ向かう通りに架かるカラフルな歓迎アーチ。訪れる人を笑顔で迎えます。",
      trivia: "町の玄関口である駅前にシンボルアーチがあると、初めて訪れた人にも「町の中心はこっちだよ！」とひと目でわかる親切な目印になるんだ！",
      comments: {
        riku: "このアーチをくぐると、新しい冒険が始まる感じがしてワクワクするね！",
        sora: "カラフルで元気が出るアーチだぜ！ 町の自慢の玄関口だな！",
        kai: "高い位置に看板があるから、人ごみの向こうからでも見やすいように設計されているんだ。",
        saku: "「ようこそ！」って歓迎されてるみたいで、見るたびにニコッとしちゃうよ♪",
        tsuki: "電車で遠くから来た人にも、この町のあたたかさが伝わるといいな。",
        nami: "町の入り口を明るく彩る、おもてなしの心がこもったモニュメントですね。"
      }
    },
    {
      id: "shopping_lucky_cat",
      name: "商店街のまねきねこ像",
      category: "town",
      area: "shopping",
      tx: 43,
      ty: R2 + 13,
      range: 92,
      propType: "shopping_mascot_statue",
      summary: "商店街の広場で片手をあげてにっこり笑う、真っ白なまねきねこのモニュメント。",
      trivia: "まねきねこは「左手をあげていると人（お客さん）を招き、右手をあげていると福やお金を招く」と言われているんだよ！",
      comments: {
        riku: "赤い首輪に金の鈴！ 商店街の待ち合わせスポットに最高だね！",
        sora: "よし、タッチしていこう！ いい発見がいっぱい見つかりますように！",
        kai: "江戸時代からお店のにぎわいを願う縁起物として親しまれてきた日本の文化なんだよ。",
        saku: "にっこり笑顔がすっごくかわいい〜♪ 商店街のマスコットだね！",
        tsuki: "住宅街のミケちゃんとも、なんだか仲よくなれそうだね！",
        nami: "たくさんの人が集まって笑顔になる、活気ある商店街のシンボルですね。"
      }
    },
    {
      id: "time_capsule_monument",
      name: "タイムカプセル記念碑",
      category: "town",
      area: "residential",
      tx: 18,
      ty: R2 + 12,
      range: 92,
      propType: "time_capsule_monument",
      summary: "住宅街の小さな広場に立つ青い記念碑。町の子どもたちが未来の自分へ宛てた手紙が眠っています。",
      trivia: "タイムカプセルには、当時の写真や将来の夢を書いた作文などを入れ、10年後や20年後にみんなで集まって開けるワクワクの約束が込められているよ！",
      comments: {
        riku: "未来の自分への宝ばこだね！ ぼくも探検マップを入れてみたいな！",
        sora: "10年後にみんなで集まって開けるなんて、めちゃくちゃロマンがあるぜ！",
        kai: "中の手紙が湿気で傷まないように、さびにくい金属の容器でしっかり密閉して埋めるんだよ。",
        saku: "未来のみんなへ「元気ですか？」ってメッセージを書くの、すてきだね♪",
        tsuki: "そのころには町の木々ももっと大きく育っているんだろうなあ。",
        nami: "今の思い出を未来へつなぐ、地域のみんなのあたたかい絆の証ですね。"
      }
    },
    // ================= NEW TOWN LIFE STUDIES & SAFETY (5 in town + 5 in wonders) =================
    {
      id: "fire_hydrant",
      name: "赤い消火栓（しょうかせん）",
      category: "town",
      area: "residential",
      tx: 13,
      ty: R2 + 6,
      propType: "fire_hydrant",
      summary: "住宅街の道ばたに立つ真っ赤な消火栓。もしもの火事のとき、消防車のホースをつないで水を出します。",
      trivia: "消火栓のすぐそばは、いざというとき消防車がすぐ使えるように駐車禁止になっているよ！ 普段から場所を知っておくと安心だね。",
      comments: {
        riku: "真っ赤だからすぐ見つかるね！ 町のあちこちに隠れた守り神みたいだ！",
        sora: "消防士さんたちがすぐ使えるように、まわりをきれいにしておこうぜ！",
        kai: "地下を通る太い水道管につながっていて、たくさんの水を勢いよく送れる仕組みなんだよ。",
        saku: "丸っこい形がちょっとかわいいけど、すっごく大事な働きをしてるんだね！",
        tsuki: "住宅街のおうちや木々を火事から守ってくれているんだね。",
        nami: "普段は目立たなくても、暮らしの安全を陰で支える大切な設備ですね。"
      }
    },
    {
      id: "tactile_paving",
      name: "ホームの点字ブロック",
      category: "town",
      area: "station",
      tx: 79,
      ty: R2 + 17,
      propType: "tactile_paving",
      summary: "駅のホームや歩道に敷かれた黄色い点字ブロック。目の不自由な方が安全に歩くための道しるべです。",
      trivia: "点字ブロックには2種類の形があるよ！「線」はまっすぐ進むしるし、「点」は止まる・曲がる・危険のしるし。実は日本で発明されて世界へ広がったんだ！",
      comments: {
        riku: "線と点で意味がちがうんだ！ 今度から足もとにも注目して歩いてみよう！",
        sora: "点字ブロックの上には荷物や自転車を置かないのが大切なルールだぜ！",
        kai: "日本の三宅精一さんが発明したもので、今では世界中の駅や街で使われているんだよ。",
        saku: "だれもが安心して出かけられるように考えられた、やさしい工夫だね♪",
        tsuki: "鮮やかな黄色だから、弱視の人にも見やすいように工夫されているんだね。",
        nami: "みんなで思いやりをもって、点字ブロックの上をふさがないように気をつけましょうね。"
      }
    },
    {
      id: "public_phone",
      name: "緑の公衆電話",
      category: "town",
      area: "station",
      tx: 85,
      ty: R2 + 14,
      propType: "public_phone",
      summary: "駅前にある緑色の公衆電話ボックス。スマホがないときや災害時にもつながる頼もしい電話です。",
      trivia: "公衆電話は災害で停電しても通話でき、優先的につながりやすいんだよ！ 緊急通報（110番・119番）はお金を入れずにかけられるんだ。",
      comments: {
        riku: "もしものときに使えるように、場所を覚えておくのは探検の基本だね！",
        sora: "停電しても使えるなんて、めちゃくちゃタフで頼りになるな！",
        kai: "電話線そのものから電気を送る仕組みになっているから、停電に強いんだよ。",
        saku: "レトロな緑色のボックス、駅前の風景にすてきになじんでいるね♪",
        tsuki: "おうちの電話番号を覚えておくと、いざというときも安心だね。",
        nami: "地域の防災拠点にもなる駅前ならではの、安心を支える設備ですね。"
      }
    },
    {
      id: "shopping_lantern",
      name: "商店街のちょうちん",
      category: "town",
      area: "shopping",
      tx: 51,
      ty: R2 + 7,
      propType: "shopping_lantern",
      summary: "商店街の通りを明るく彩る赤と白のちょうちん。夕方になるとあたたかな明かりがともります。",
      trivia: "ちょうちんは竹ひごと和紙で作られる日本の伝統的なあかり。折りたたんでしまえるから、お祭りや商店街の飾りとして昔から大人気だよ！",
      comments: {
        riku: "赤い明かりが並ぶと、お祭りみたいでワクワクしてくるなあ！",
        sora: "夕方になってちょうちんが光ると、商店街がいちだんとカッコよくなるぜ！",
        kai: "和紙を通して光が広がるから、まぶしすぎずやわらかい明るさになるんだよ。",
        saku: "ぽわっとあたたかい光、夕方の商店街が大好きになっちゃうね♪",
        tsuki: "風にすこしゆれる姿が、なんだかほっとするね。",
        nami: "夕方のお買い物帰りも明るくて安心できる、商店街のおもてなしですね。"
      }
    },
    {
      id: "library_return_box",
      name: "図書館の返却ポスト",
      category: "town",
      area: "library",
      tx: 81,
      ty: 9,
      propType: "book_return_box",
      summary: "図書館の入り口わきにある青い返却ポスト。図書館が閉まっている時間でも本を返せます。",
      trivia: "返却ポストの中は、落とした本が傷まないように底がやわらかいクッションやバネ式の台になっていて、本の重さに合わせてゆっくり沈むんだよ！",
      comments: {
        riku: "お休みの日でも本を返せるなんて便利だね！ 中の仕組みもすごいや！",
        sora: "本を傷めないクッションが入ってるんだな！ やさしい工夫だぜ！",
        kai: "本の重みで底板が下がる構造になっているから、高い位置から落ちても角が傷みにくいんだ。",
        saku: "DVDや大きな紙芝居は壊れやすいから、カウンターへ直接返すのがルールなんだって♪",
        tsuki: "本を大切にする気持ちが、ポストのつくりにも込められているんだね。",
        nami: "忙しい家族でも利用しやすいように考えられた、親切な図書館のサービスですね。"
      }
    },
    // ================= NEW TOWN WONDERS (5) =================
    {
      id: "school_weathervane",
      name: "校庭の風見鶏（かざみどり）",
      category: "wonders",
      area: "school",
      tx: 82,
      ty: R1 + 5,
      range: 92,
      propType: "weathervane_tower",
      summary: "校舎のわきに立つ風見鶏のモニュメント。風の向きに合わせてニワトリがくるりと回ります。",
      trivia: "風見鶏のくちばしが向いているほうが「風が吹いてくる方向（風上）」だよ！ しっぽのほうが広くて風を受けるから、くちばしが風上を向くんだ！",
      comments: {
        riku: "今日はどっちから風が吹いてるのかな？ 探検の天気予報にぴったりだね！",
        sora: "風に合わせてクルッと回るのがカッコいいぜ！",
        kai: "尾羽の面積が大きいことで風圧のバランスが取れ、自然と風上を指す物理の仕組みなんだよ。",
        saku: "かわいいニワトリさんがお空を見上げていてオシャレだね♪",
        tsuki: "北風か南風かで、季節や空気のにおいも変わるのがわかって面白いよ！",
        nami: "百葉箱とならんで、お天気を観察する学校のすてきなモニュメントですね。"
      }
    },
    {
      id: "plaza_compass_rose",
      name: "広場の方位じしん石碑",
      category: "wonders",
      area: "plaza",
      tx: 46,
      ty: R1 + 15,
      range: 96,
      propType: "compass_rose",
      summary: "中央広場の石畳に埋め込まれた大きな方位じしんのモニュメント。東西南北がひと目でわかります。",
      trivia: "この町の9つのエリアは、北に森・川辺・図書館、南に住宅街・商店街・駅前が広がっているよ！ 地図と実際の方角を比べてみよう！",
      comments: {
        riku: "赤い矢印が北だね！ ここから北へ行くと川辺の橋に出られるぞ！",
        sora: "よし、東西南北ぜんぶのエリアを制覇するぞー！",
        kai: "太陽は東からのぼって南を通り、西へ沈むから、方位じしんと日時計で方角と時間がわかるんだ。",
        saku: "石畳に星みたいな模様がうめこまれていて、とっても素敵だね♪",
        tsuki: "渡り鳥も季節ごとに北と南を行き来するんだよね。広い世界につながってるなあ。",
        nami: "まち探検で地図をよむときの、とてもわかりやすい基準になりますね。"
      }
    },
    {
      id: "plaza_security_lamp",
      name: "まちの防犯灯（ぼうはんとう）",
      category: "wonders",
      area: "plaza",
      tx: 38,
      ty: R1 + 12,
      propType: "security_lamp",
      summary: "夕方暗くなると自動でパッと点灯する防犯灯。帰り道の足もとをやさしく照らしてくれます。",
      trivia: "防犯灯の上には「明るさセンサー」がついていて、暗くなると自動で明かりがつき、朝明るくなると自動で消える省エネの仕組みなんだよ！",
      comments: {
        riku: "スイッチを押さなくても自動でつくなんて賢いなあ！",
        sora: "夕方遅くなっても明るくて安心だぜ！ LEDだから長持ちするんだって！",
        kai: "光センサーが周囲の照度を測っていて、曇りの日でも暗くなったらすぐ反応するんだよ。",
        saku: "青い地域見守りステッカーも貼ってあって、町のみんなの優しさを感じるね♪",
        tsuki: "虫が集まりにくい光を使っている防犯灯もあるんだって。自然にもやさしいね。",
        nami: "毎日の通学や夕方の帰り道を安全に照らしてくれる、大切な町の設備ですね。"
      }
    },
    {
      id: "garbage_sorting_sign",
      name: "ゴミ集積所の分別看板",
      category: "wonders",
      area: "residential",
      tx: 6,
      ty: R2 + 8,
      propType: "garbage_sign",
      summary: "住宅街のゴミ集積所に立つ色分けされた分別看板。燃えるゴミ・資源ゴミなどのルールが書かれています。",
      trivia: "ゴミを種類ごとに分別して出すと、紙は新しいノートに、ペットボトルは服の繊維に生まれ変わって、地球の資源を大切にできるんだよ！",
      comments: {
        riku: "色分けされてイラストもあるから、だれが見てもすぐわかるね！",
        sora: "決められた曜日と時間を守るのが、きれいな町を保つコツだぜ！",
        kai: "ゴミを減らす「リデュース・リユース・リサイクル」の3R（スリーアール）につながる大事な仕組みなんだ。",
        saku: "おうちでも分別のお手伝いをすると、地球にやさしくなれるね♪",
        tsuki: "ゴミが正しく片づいていると、カラスに荒らされず町の自然もきれいなままだよ。",
        nami: "町のみんなが毎日ルールを守ることで、清潔で気持ちのよい住宅街が保たれているんですね。"
      }
    },
    {
      id: "station_bicycle_rack",
      name: "駅前の駐輪場（ちゅうりんじょう）",
      category: "wonders",
      area: "station",
      tx: 88,
      ty: R2 + 8,
      range: 92,
      propType: "bicycle_rack",
      summary: "駅のそばに整然と自転車が並ぶ駐輪場。歩道をふさがず安全に通れるように工夫されています。",
      trivia: "駐輪場にきちんと自転車を停めることで、ベビーカーや車いす、点字ブロックを使う人が歩道を安全に通れるようになるんだよ！",
      comments: {
        riku: "きれいに並んで停まってるね！ 自転車で駅まで来て電車に乗り換えるんだな！",
        sora: "カギをしっかりかけるのと、ルールを守って停めるのがカッコいい乗り方だぜ！",
        kai: "自転車はガソリンを使わず二酸化炭素を出さない、とてもエコな移動手段なんだよ。",
        saku: "カラフルな自転車がずらっと並んでいて、なんだか楽しいね♪",
        tsuki: "風を感じながら自転車で走るのも気持ちいいよね。安全運転がいちばん！",
        nami: "歩道の安全とみんなの便利さを両立させる、駅前ならではの大切な工夫ですね。"
      }
    }
  ];

  // src/data/discoveriesLife.ts
  function makeComments(name, domain, overrides) {
    const defaultsByDomain = {
      self_life: {
        riku: `${name}をしっかり意識すると、毎日の探検も元気にスタートできるね！`,
        sora: `${name}は元気な体をつくる基本だぜ！ 毎日コツコツ続けよう！`,
        kai: `${name}の習慣には、体や時間の使い方をよくする理由があるんだよ。`,
        saku: `${name}を気持ちよくできると、周りのみんなも笑顔になるね♪`,
        tsuki: `朝のおひさまや季節のリズムにあわせて、${name}を大切にしたいな。`,
        nami: `毎日の${name}を自分のペースでできるようになると、暮らしがもっと楽しくなりますよ。`
      },
      family_life: {
        riku: `${name}はおうちのみんなで協力する大切なポイントだね！`,
        sora: `みんなで力を合わせれば、${name}もあっという間に楽しく終わるぜ！`,
        kai: `${name}の工夫を知っておくと、毎日の生活がスムーズになるんだよ。`,
        saku: `${name}をみんなで助け合ってやると、おうちがもっとあたたかくなるね♪`,
        tsuki: `家族みんなが気持ちよく過ごせるように、${name}を大切にしようね。`,
        nami: `家事はだれか一人の仕事ではなく、みんなで協力して行うのがすてきですね！`
      },
      food_life: {
        riku: `しっかり食べてエネルギー満タン！ ${name}にはおいしい秘密がいっぱいだね！`,
        sora: `バランスのよい食事でパワー全開！ ${name}もチェックしておこうぜ！`,
        kai: `${name}には、食べ物を安全でおいしく保つための科学の知恵がつまっているよ。`,
        saku: `みんなで「いただきます」って食べると、${name}がもっとおいしく感じるね♪`,
        tsuki: `野菜やお魚、お米もみんな自然のめぐみ。${name}に感謝して食べたいな。`,
        nami: `${name}の知恵を活かして、おうちでも安全に食事の準備をお手伝いしてみよう！`
      },
      clothing_life: {
        riku: `天気や動きやすさに合わせて${name}を工夫すると、探検がもっと快適になるよ！`,
        sora: `思いっきり動ける服や、きれいな服だと気分もシャキッとするぜ！`,
        kai: `${name}には、布を長持ちさせたり体温を調節したりする仕組みがあるんだよ。`,
        saku: `季節にぴったりの${name}を選ぶのって、おしゃれで楽しいね♪`,
        tsuki: `雨や風、気温の変化を感じながら${name}を選ぶのが大切だね。`,
        nami: `衣服を大切に手入れして長く使うことも、すてきな暮らしの知恵ですよ。`
      },
      housing_life: {
        riku: `通り道がすっきりしていると安全だね！ ${name}をみんなでチェックしよう！`,
        sora: `きれいな部屋だと気持ちがいいぜ！ ${name}もバッチリ整えよう！`,
        kai: `${name}は空気の流れや衛生、安全を守るための大切な仕組みなんだよ。`,
        saku: `みんなで使う場所をきれいにすると、お友だちも呼びたくなるね♪`,
        tsuki: `光や風を上手に取り入れると、おうちの中も心地よい空間になるよ。`,
        nami: `使ったものを元の場所へもどす小さな習慣が、快適な住まいをつくりますね。`
      },
      community: {
        riku: `町を支える${name}を見つけた！ 見慣れた場所にも大きな役割があるんだね！`,
        sora: `いろんな人の仕事や設備のおかげで、ぼくたちの町が動いているんだな！`,
        kai: `${name}の仕組みを調べると、町全体がどうつながっているかよく分かるよ。`,
        saku: `町のために働いてくれる人や設備に、ありがとうって伝えたいね♪`,
        tsuki: `町の設備も自然とうまく調和して作られているんだね。`,
        nami: `地域の施設や仕組みを知っておくと、いざというときも安心して暮らせますよ。`
      },
      traffic_safety: {
        riku: `安全第一！ ${name}を見つけたら、まわりの様子をしっかり確認しよう！`,
        sora: `あわてず落ち着いて行動することが、自分の命を守るいちばんのコツだぜ！`,
        kai: `${name}には、事故や災害からみんなを守るための大切な工夫があるんだよ。`,
        saku: `自分だけでなく、周りの人の安全も一緒に気をつけられるといいね♪`,
        tsuki: `お天気や川の様子の変化にも気づいて、安全な行動を選ぼうね。`,
        nami: `日ごろから${name}の場所や使い方を知っておくと、もしものとき安心ですね。`
      },
      nature: {
        riku: `自然の中には発見がいっぱい！ ${name}をよく観察してみよう！`,
        sora: `外に出て${name}に触れると、季節の変化を体いっぱいに感じられるぜ！`,
        kai: `${name}の性質や仕組みを観察すると、理科の学びにもつながるんだよ。`,
        saku: `季節ごとの${name}って、見ているだけでやさしい気持ちになるね♪`,
        tsuki: `わあ、${name}だ！ 生きものや植物の小さな変化をそっと見守ろうね。`,
        nami: `身近な自然を大切にすることが、豊かな町を未来へ残すことにつながりますね。`
      },
      consumer_eco: {
        riku: `${name}を意識して、資源も大事にしながら町を探検しよう！`,
        sora: `むだを減らして地球をまもる！ ${name}はかっこいいエコ行動だぜ！`,
        kai: `${name}は、限られた資源やエネルギーを上手に活かすための工夫なんだよ。`,
        saku: `ひとりひとりの小さな${name}が集まると、町全体がもっときれいになるね♪`,
        tsuki: `ごみを減らして自然を守ると、生きものたちもよろこぶよ！`,
        nami: `必要なものを考えて選び、資源を大切にする買い物を心がけたいですね。`
      },
      people: {
        riku: `だれもが安心して町を歩ける${name}、すてきな工夫だね！`,
        sora: `困っている人がいたら、やさしく声をかけられるようになりたいぜ！`,
        kai: `${name}は、年齢や体のちがいをこえて使いやすいユニバーサルデザインなんだよ。`,
        saku: `みんなが笑顔で過ごせるように考えられた${name}、とってもあたたかいね♪`,
        tsuki: `人にも自然にもやさしい町って、歩いているだけでうれしいね。`,
        nami: `相手を思いやる気持ちとあいさつが、あたたかい地域をつくりますね。`
      }
    };
    return { ...defaultsByDomain[domain], ...overrides };
  }
  var SPECS = [
    // ==================== HOME INTERIOR (18) ====================
    {
      id: "home_genkan",
      name: "玄関のくつならべ",
      category: "town",
      domain: "housing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 15,
      ty: 16,
      propType: "home_genkan_shoes",
      summary: "おうちの玄関で、ぬいだ靴のかかとをそろえて並べています。次に出かけるときにサッと履けて安全です。",
      trivia: "靴をそろえて端におくと、玄関が広く使えてつまずきにくくなるよ。もしもの避難のときもすぐ履けて安心だね！",
      comments: {
        nami: "かかとをそろえて並べると、玄関がすっきり気持ちよくなりますよ！",
        riku: "よし！ 次に探検へ出発するときも、すぐ靴を履いて飛び出せるぞ！"
      }
    },
    {
      id: "home_shoe_shelf",
      name: "玄関の整理棚（朝の準備）",
      category: "town",
      domain: "self_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 12,
      ty: 15,
      range: 92,
      propType: "home_shoe_shelf",
      minigameId: "morning_routine",
      summary: "ハンカチや名札、帽子など、出かける前に必要な物をまとめておく玄関の整理棚。忘れ物をふせぎます。",
      trivia: "よく使う持ち物の「定位置（おきばしょ）」を決めておくと、朝の準備であわてず忘れ物をぐっと減らせるよ！",
      comments: {
        sora: "ここで「朝の準備ミッション」に挑戦できるぜ！ 忘れ物ゼロで出発しよう！",
        nami: "前の日の夜に持ち物をそろえておくと、朝に余裕がうまれますよ。"
      }
    },
    {
      id: "home_clock",
      name: "家の時計と生活時間",
      category: "wonders",
      domain: "self_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 15,
      ty: 9,
      propType: "home_wall_clock",
      summary: "廊下から見やすい場所にかけられた壁時計。起きる時間、出かける時間、寝る時間の目安になります。",
      trivia: "「あと何分で出発かな？」と時計を見て自分で計画を立てられると、毎日の生活リズムがぐんと整うよ！"
    },
    {
      id: "home_kitchen",
      name: "台所と料理の段取り",
      category: "town",
      domain: "food_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 3,
      ty: 2,
      range: 96,
      propType: "home_kitchen_counter",
      minigameId: "cooking",
      summary: "おいしいごはんをつくる台所。調理の前に手を洗い、材料・道具・安全を確認してから始めます。",
      trivia: "火や包丁をつかうときは必ず大人の人と一緒に！ エプロンや三角巾をつけると衛生面もバッチリだよ。",
      comments: {
        nami: "ここで「野菜スープづくり」の料理体験ができるよ！ 手洗いから順番にやってみよう！",
        kai: "手順を考えてから動くと、安全でおいしく料理ができるんだね。"
      }
    },
    {
      id: "home_fridge",
      name: "冷蔵庫と食品の保存",
      category: "wonders",
      domain: "food_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 8,
      ty: 2,
      range: 92,
      propType: "home_fridge",
      summary: "牛乳やお肉、豆腐、野菜などを冷やして新鮮にたもつ冷蔵庫。開けっぱなしにしない工夫が大切です。",
      trivia: "冷蔵庫のドアを開けたままにすると冷気がにげて余分な電気を使うよ。取り出す物を決めてからサッと開け閉めしよう！",
      comments: {
        kai: "冷蔵室は約2〜5℃、冷凍室は約マイナス18℃に保たれていて、食べ物がいたむのを防いでいるんだ。",
        nami: "食べ物の期限表示を見て、古いものから手前に置くと食べ残しを減らせますよ。"
      }
    },
    {
      id: "home_sink",
      name: "流し台と水の節約",
      category: "town",
      domain: "consumer_eco",
      area: "home_inside",
      mapId: "home_inside",
      tx: 5,
      ty: 2,
      range: 92,
      propType: "home_sink",
      summary: "野菜を洗ったり、使った食器をきれいにする流し台。水を出しっぱなしにしない工夫で節水できます。",
      trivia: "食器のよごれを先に紙などで軽くふき取ってから洗うと、使う水の量も減って川や海もきれいになるよ！"
    },
    {
      id: "home_dining_table",
      name: "食卓と食事のマナー",
      category: "town",
      domain: "food_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 5,
      ty: 5,
      range: 96,
      propType: "home_dining_table",
      summary: "みんなでごはんを囲むあたたかい食卓。「いただきます」「ごちそうさま」のあいさつが響きます。",
      trivia: "「いただきます」は食べ物や作ってくれた人への感謝の言葉。姿勢よく食べると消化もよくなっておいしいよ！",
      comments: {
        saku: "みんなで「おいしいね！」っておしゃべりしながら食べるごはんは最高だね♪"
      }
    },
    {
      id: "home_cupboard",
      name: "食器棚と安全な片付け",
      category: "town",
      domain: "family_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 12,
      ty: 2,
      range: 92,
      propType: "home_cupboard",
      summary: "お茶碗やお皿をきれいにしまう食器棚。割れやすい食器は両手でていねいに運びます。",
      trivia: "重たいお皿は下の段に、軽いコップは取り出しやすい高さにしまうと、地震のときも安全で片付けやすいよ！"
    },
    {
      id: "home_washbasin",
      name: "洗面所と正しい手洗い",
      category: "town",
      domain: "self_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 16,
      ty: 2,
      range: 92,
      propType: "home_washbasin",
      summary: "外から帰ったときや食事の前に、せっけんで手を洗う洗面所。歯みがきや洗顔もここで行います。",
      trivia: "手のひら・手の甲・指の間・親指・爪の先・手首の6か所を、せっけんでていねいに洗うとバイキンを落とせるよ！",
      comments: {
        sora: "外でいっぱい遊んだあとは、手洗い・うがいで元気をキープだぜ！"
      }
    },
    {
      id: "home_bath",
      name: "お風呂と衛生・節水",
      category: "town",
      domain: "self_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 23,
      ty: 2,
      range: 96,
      propType: "home_bathtub",
      summary: "一日の汗や汚れを洗い流してリラックスするお風呂。シャワーをこまめに止めるのも大切な節水です。",
      trivia: "シャワーを1分間出しっぱなしにすると約12リットルの水を使うよ。体を洗う間は止めるだけで大きな節水になるんだ！"
    },
    {
      id: "home_washing_machine",
      name: "洗濯機と洗濯表示",
      category: "wonders",
      domain: "clothing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 19,
      ty: 2,
      range: 92,
      propType: "home_washing_machine",
      summary: "よごれた服をきれいにしてくれる洗濯機。洗濯の前にポケットの中身と「洗濯表示」を確認します。",
      trivia: "ポケットにティッシュやハンカチが入ったままだと大変！ 服のタグにある洗濯表示を見ると洗い方がわかるよ。",
      comments: {
        nami: "洗濯ものを干す前にパンパンとしわをのばすと、乾いたときにきれいに仕上がりますよ！"
      }
    },
    {
      id: "home_closet",
      name: "クローゼットと季節の服装",
      category: "town",
      domain: "clothing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 17,
      ty: 13,
      range: 92,
      propType: "home_closet",
      summary: "季節ごとの服や上着を整理してしまっておくクローゼット。天気や気温に合わせて服を選びます。",
      trivia: "暑い日は風通しのよい服、寒い日は重ね着で空気の層をつくるとあたたかいよ。活動に合う服装を選ぼう！"
    },
    {
      id: "home_living_room",
      name: "リビングと家族の団らん",
      category: "town",
      domain: "family_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 4,
      ty: 14,
      range: 96,
      propType: "home_sofa",
      summary: "おうちのみんなが集まっておしゃべりしたり、本を読んだりするリビング。通り道に物を置かない工夫が大切です。",
      trivia: "床に物を置きっぱなしにしないようにすると、つまずきを防げて、地震や火事のときも安全に動けるよ！"
    },
    {
      id: "home_window",
      name: "窓の換気と採光",
      category: "wonders",
      domain: "housing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 2,
      ty: 13,
      propType: "home_window_spot",
      summary: "お日さまの光と新鮮な風を取り入れる大きな窓。2か所以上の窓を開けると空気の入れ替えがスムーズです。",
      trivia: "向かい合う2つの窓を開けると「風の通り道」ができて、部屋の空気をすばやくきれいに換気できるんだよ！"
    },
    {
      id: "home_light_switch",
      name: "照明スイッチと節電",
      category: "wonders",
      domain: "consumer_eco",
      area: "home_inside",
      mapId: "home_inside",
      tx: 11,
      ty: 9,
      propType: "home_light_switch",
      summary: "部屋のあかりをつけたり消したりするスイッチ。だれもいない部屋の電気はこまめに消します。",
      trivia: "使わない電気を消すだけで、発電に使われるエネルギーとCO2を減らせるよ。小さな習慣が地球をまもるんだ！"
    },
    {
      id: "home_cleaning_closet",
      name: "掃除道具入れ（お片付け）",
      category: "town",
      domain: "housing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 9,
      ty: 13,
      range: 92,
      propType: "home_cleaning_closet",
      minigameId: "cleaning",
      summary: "ほうき・ちりとり・掃除機・ふきん・雑巾などが整理された掃除道具入れ。場所に合った道具を選びます。",
      trivia: "床のほこりにはほうきや掃除機、机にはふきん、窓には専用の布。道具を使い分けるとピカピカになるよ！",
      comments: {
        nami: "ここで「お部屋のお片付け・掃除」にチャレンジできるよ！ 場所に合う道具を選ぼう！"
      }
    },
    {
      id: "home_bedroom",
      name: "寝室とぐっすり睡眠",
      category: "town",
      domain: "self_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 23,
      ty: 14,
      range: 96,
      propType: "home_bed",
      summary: "一日のつかれをとる寝室。決まった時間にふとんに入ってしっかり眠ると、体も頭も元気に育ちます。",
      trivia: "小学生には9〜11時間くらいの睡眠が大切と言われているよ。寝る前に部屋を少し暗くするとぐっすり眠れるんだ！"
    },
    {
      id: "home_outlet",
      name: "コンセントと電気の安全",
      category: "wonders",
      domain: "traffic_safety",
      area: "home_inside",
      mapId: "home_inside",
      tx: 23,
      ty: 9,
      propType: "home_outlet",
      summary: "家電に電気を送る壁のコンセント。ぬれた手でさわらない、プラグのほこりをためないことが安全の約束です。",
      trivia: "水は電気を通しやすいので、ぬれた手でコンセントをさわると感電の危険があるよ。抜くときはコードではなくプラグを持とう！",
      comments: {
        riku: "電気は便利だけど安全ルールが超大事！ ぬれた手でさわらないように気をつけよう！"
      }
    },
    // ==================== SUPERMARKET & SHOPPING (12) ====================
    {
      id: "super_building",
      name: "まちのスーパーマーケット",
      category: "town",
      domain: "consumer_eco",
      area: "shopping",
      tx: 60,
      ty: 52,
      range: 108,
      propType: "building_supermarket",
      minigameId: "supermarket",
      summary: "野菜・果物・魚・肉・お米・豆腐・牛乳など毎日の食材がそろうスーパー。予算を考えてお買い物体験ができます。",
      trivia: "買い物前にリストを作って予算を決めると、買い忘れや買いすぎを防げるよ。ぜひ「スーパーでお買い物」に挑戦してね！",
      comments: {
        nami: "ここで予算1,000円の「スーパーでお買い物」体験ができるよ！ 食品ラベルも見てみよう！"
      }
    },
    {
      id: "super_food_label",
      name: "食品表示ラベルのひみつ",
      category: "wonders",
      domain: "food_life",
      area: "shopping",
      tx: 58,
      ty: 54,
      propType: "super_ecobag_stand",
      minigameId: "supermarket",
      summary: "食べ物のパッケージに書かれた食品表示。原材料・内容量・期限表示・保存方法・産地がわかります。",
      trivia: "「消費期限」は安全に食べられる期限、「賞味期限」はおいしく食べられる期限なんだよ。ちがいを覚えておこう！"
    },
    {
      id: "super_price_tag",
      name: "値札と内容量のくらべ方",
      category: "wonders",
      domain: "consumer_eco",
      area: "shopping",
      tx: 61,
      ty: 54,
      propType: "super_recycle_tray",
      minigameId: "supermarket",
      summary: "同じ種類の商品でも、値段と内容量（グラムや本数）がちがいます。食べきれる量と値段をあわせて比べます。",
      trivia: "安いからといって多すぎると食べ残してしまうことも。家族の人数や使う分に合わせて選ぶのがかしこい買い物だよ！"
    },
    {
      id: "super_ecobag",
      name: "エコバッグのくふう",
      category: "town",
      domain: "consumer_eco",
      area: "shopping",
      tx: 59,
      ty: 53,
      propType: "super_ecobag_stand",
      summary: "繰り返し使えるエコバッグ（マイバッグ）。お買い物のたびにレジ袋をもらわずにすむので、プラスチックごみを減らせます。",
      trivia: "重たい牛乳や野菜を下に、やわらかいパンや豆腐を上に詰めると、エコバッグの中でつぶれずにきれいに運べるよ！"
    },
    {
      id: "super_recycle_tray",
      name: "食品トレイのリサイクル箱",
      category: "town",
      domain: "consumer_eco",
      area: "shopping",
      tx: 62,
      ty: 53,
      propType: "super_recycle_tray",
      summary: "スーパーの入り口に置かれた回収ボックス。洗って乾かした食品トレイや牛乳パックを集めて資源に生まれ変わらせます。",
      trivia: "牛乳パック6枚でトイレットペーパーが1個できることもあるんだよ！ 洗って開いて乾かしてから出そう！"
    },
    {
      id: "super_fish_corner",
      name: "お魚売り場と食文化",
      category: "town",
      domain: "food_life",
      area: "shopping",
      tx: 56,
      ty: 54,
      propType: "veggie_crates",
      summary: "海や港から届いた新鮮なお魚が並ぶコーナー。氷の上で冷やして鮮度を保っています。",
      trivia: "漁師さんが海でとった魚が、市場やトラックを通って朝早くお店に届くんだ。たくさんの人の仕事に支えられているよ！"
    },
    {
      id: "super_rice_corner",
      name: "お米売り場と食卓",
      category: "town",
      domain: "food_life",
      area: "shopping",
      tx: 55,
      ty: 53,
      propType: "veggie_crates",
      summary: "日本の食卓の主食であるお米。田んぼで稲を育て、収穫・精米されてお店に並びます。",
      trivia: "お米は体のエネルギーのもとになる「黄色のグループの食べ物」。主菜や副菜と組み合わせると栄養バランスがよくなるよ！"
    },
    {
      id: "super_meat_storage",
      name: "お肉売り場と保存のくふう",
      category: "town",
      domain: "food_life",
      area: "shopping",
      tx: 57,
      ty: 53,
      propType: "veggie_crates",
      summary: "体をつくるタンパク質が豊富なお肉。温度管理された冷蔵ケースで安全に販売されています。",
      trivia: "お肉は傷みやすいので「要冷蔵（10℃以下）」で保存し、中心までしっかり火を通して食べることが大切だよ！"
    },
    {
      id: "super_fruit_season",
      name: "くだもの売り場と旬",
      category: "plants",
      domain: "food_life",
      area: "shopping",
      tx: 54,
      ty: 53,
      propType: "veggie_crates",
      summary: "春はいちご、夏はすいか、秋はりんごや柿、冬はみかん。季節ごとの「旬」のくだものが並びます。",
      trivia: "旬のくだものはその季節の気温や日差しで自然に育つから、甘みと栄養がぎゅっと詰まっているんだよ！"
    },
    {
      id: "super_register",
      name: "レジとお金のやりとり",
      category: "wonders",
      domain: "consumer_eco",
      area: "shopping",
      tx: 60,
      ty: 53,
      propType: "building_supermarket",
      minigameId: "supermarket",
      summary: "商品のバーコードを読み取って合計金額を計算するレジ。おつりの確認も大切なお金の学びです。",
      trivia: "レシートを見ると、何を買っていくら払ったかが記録されているよ。おこづかい帳をつけるときにも役立つんだ！"
    },
    {
      id: "town_delivery_truck",
      name: "宅配トラックと はいたつの しくみ",
      category: "town",
      domain: "community",
      area: "shopping",
      tx: 33,
      ty: 54,
      range: 96,
      propType: "town_delivery_truck",
      minigameId: "job_delivery",
      summary: "商店街の おみせや おうちへ 荷物を とどけてくれる 宅配トラック。とおくの まちと わたしたちの くらしを つないでいます。",
      trivia: "れいぞう・れいとうの 荷物も つめたいまま はこべる「クールびん」の 車もあるよ。時間どおりに とどけるための くふうが いっぱい！"
    },
    {
      id: "town_vending_machine",
      name: "自動販売機のしくみ",
      category: "wonders",
      domain: "consumer_eco",
      area: "shopping",
      tx: 50,
      ty: 62,
      range: 92,
      propType: "vending",
      summary: "お金を入れてボタンを押すと冷たい・温かい飲み物が出てくる自動販売機。お金の種類を瞬時に見分けます。",
      trivia: "硬貨の大きさ・重さ・材質をセンサーで見分けて、ぴったりのおつりを計算しているよ。災害時に無料で飲み物を出せる自販機もあるんだ！"
    },
    // ==================== TOWN-WIDE LIFE, SAFETY & INFRASTRUCTURE (24) ====================
    {
      id: "town_manhole",
      name: "道路のマンホールと下水道",
      category: "wonders",
      domain: "community",
      area: "residential",
      tx: 15,
      ty: 56,
      propType: "town_manhole",
      summary: "道路に埋め込まれた丸い鉄のふた。この下には雨や生活排水を流してきれいにする下水道管が通っています。",
      trivia: "マンホールのふたが「丸い」のは、どの向きにしても穴の中に落ちない形だからなんだよ！ 町のオリジナルデザインもあるね。",
      comments: {
        kai: "円はどの方向の幅も同じだから、絶対に中に落ちない幾何学の知恵なんだよ！"
      }
    },
    {
      id: "town_utility_pole",
      name: "電柱と電気のとどき方",
      category: "wonders",
      domain: "community",
      area: "plaza",
      tx: 34,
      ty: 36,
      range: 94,
      propType: "town_utility_pole",
      summary: "発電所から送られてきた電気を、おうちや学校、お店まで安全に届けてくれる電柱と電線。",
      trivia: "電柱の上にあるバケツのような機械は「変圧器」。高い電圧を家庭で安全に使える100ボルトに下げてくれているよ！"
    },
    {
      id: "town_street_light",
      name: "夜の安全をまもる街灯",
      category: "town",
      domain: "traffic_safety",
      area: "plaza",
      tx: 50,
      ty: 32,
      propType: "lamp",
      summary: "暗くなると自動で明かりがつく町の街灯。夕方や夜に歩く人の足元を照らし、安全を守ります。",
      trivia: "明るさセンサーがついていて、暗くなると自動で点灯し、朝になると消える省エネなLED街灯が増えているんだよ！"
    },
    {
      id: "town_crosswalk_button",
      name: "横断歩道の押しボタン",
      category: "town",
      domain: "traffic_safety",
      area: "station",
      tx: 73,
      ty: 58,
      range: 96,
      propType: "town_crosswalk_button",
      minigameId: "safe_crossing",
      summary: "歩行者が道路を渡りたいときに押すボタン。「おまちください」が光り、安全に渡れる青信号へ変わります。",
      trivia: "青になってもすぐ飛び出さず、車が止まったか「みぎ・ひだり・みぎ」を確認しよう！「安全な通学路チャレンジ」もやってみてね。",
      comments: {
        riku: "ここで「安全な通学路チャレンジ」ができるよ！ いっしょに安全ルールを確認しよう！"
      }
    },
    {
      id: "town_aed",
      name: "命をまもるAED",
      category: "town",
      domain: "traffic_safety",
      area: "station",
      tx: 78,
      ty: 61,
      propType: "town_aed",
      summary: "駅や学校、公共施設に置かれている救命装置（AED）。急に心臓が止まった人の命を助けるための大切な機械です。",
      trivia: "ふたを開けると音声で使い方を教えてくれるよ。もし倒れている人を見つけたら、すぐに近くの大人を呼んで119番とAEDを伝えよう！"
    },
    {
      id: "town_disaster_speaker",
      name: "防災行政無線スピーカー",
      category: "town",
      domain: "traffic_safety",
      area: "plaza",
      tx: 57,
      ty: 30,
      range: 96,
      propType: "town_disaster_speaker",
      summary: "高い柱の上に取り付けられた町のスピーカー。夕方のチャイムや、大雨・地震などの大切な防災情報を知らせます。",
      trivia: "毎日の夕やけチャイムは、子どもたちへの帰宅のお知らせだけでなく、スピーカーが故障していないか点検する役割もあるんだよ！"
    },
    {
      id: "town_disaster_board",
      name: "防災掲示板と避難場所",
      category: "town",
      domain: "traffic_safety",
      area: "residential",
      tx: 17,
      ty: 51,
      range: 94,
      propType: "town_disaster_board",
      summary: "地震や大雨のときに逃げる「避難場所」や、安全なルートが書かれた地域の防災掲示板。",
      trivia: "小学校の校庭や公民館などが避難場所になるよ。おうちの人と「もしものときはどこへ逃げるか」話し合っておこう！"
    },
    {
      id: "town_rain_drain",
      name: "雨水をながす雨水ます",
      category: "wonders",
      domain: "community",
      area: "residential",
      tx: 13,
      ty: 58,
      propType: "town_rain_drain",
      summary: "道路の端にある網目状のふた。降った雨水を素早く排水管へ流し、道路が水びたしになるのを防ぎます。",
      trivia: "落ち葉やごみが詰まると水が流れにくくなるよ。雨水ますにゴミを捨てないことも町を水害から守る大切な行動なんだ！"
    },
    {
      id: "town_solar_panel",
      name: "太陽光パネルと省エネ",
      category: "wonders",
      domain: "consumer_eco",
      area: "residential",
      tx: 19,
      ty: 60,
      propType: "town_solar_panel",
      summary: "太陽の光を電気に変えるソーラーパネル。二酸化炭素を出さないクリーンな再生可能エネルギーです。",
      trivia: "晴れた日の昼間にたくさん電気をつくり、蓄電池にためておくと夜や停電のときにも使えて安心なんだよ！"
    },
    {
      id: "town_garbage_truck",
      name: "ごみ収集車の仕事",
      category: "town",
      domain: "consumer_eco",
      area: "residential",
      tx: 3,
      ty: 56,
      range: 102,
      propType: "town_garbage_truck",
      minigameId: "trash_sort",
      summary: "町のごみ置き場を回って、みんなの家庭から出たごみを集めてくれるはたらく車。町を清潔に保ちます。",
      trivia: "分別して出すと、リサイクル工場で紙や缶が新しい製品に生まれ変わるよ！ ここで「ごみ分別チャレンジ」に挑戦しよう！",
      comments: {
        nami: "「ごみ分別チャレンジ」に挑戦してみてね！ 町のルールを守ると資源が活きるよ。"
      }
    },
    {
      id: "town_wheelchair_ramp",
      name: "車いす用スロープ",
      category: "town",
      domain: "people",
      area: "station",
      tx: 74,
      ty: 63,
      propType: "town_wheelchair_ramp",
      summary: "階段のよこに作られたなだらかな坂道（スロープ）。車いすやベビーカー、スーツケースでも安全に通れます。",
      trivia: "段差をなくす「バリアフリー」の工夫は、お年寄りや小さな子ども、けがをした人など、みんなにとって使いやすい仕組みなんだよ！"
    },
    {
      id: "town_braille_guide",
      name: "点字案内板",
      category: "town",
      domain: "people",
      area: "station",
      tx: 83,
      ty: 63,
      propType: "town_braille_guide",
      summary: "指でさわって駅の施設や乗り場がわかる点字と、立体的な地図がついた案内板。",
      trivia: "点字は縦3点×横2点の6つの点の組み合わせで、ひらがなや数字を表しているよ。目が見えにくい人にも情報を伝える工夫だね！"
    },
    {
      id: "town_public_restroom",
      name: "みんなが使いやすい公衆トイレ",
      category: "town",
      domain: "community",
      area: "plaza",
      tx: 36,
      ty: 40,
      range: 96,
      propType: "town_public_restroom",
      summary: "中央広場にある公衆トイレ。広い多目的トイレもあり、だれでも安心して利用できます。",
      trivia: "次に使う人が気持ちよく使えるように、水を流し、手をきれいに洗って、きれいに使うのが公共施設のマナーだよ！"
    },
    {
      id: "town_house_nameplate",
      name: "玄関の表札と住所",
      category: "town",
      domain: "community",
      area: "residential",
      tx: 9,
      ty: 62,
      propType: "town_house_nameplate",
      summary: "家の門や玄関についている表札と住所表示。郵便配達の人や救急車が迷わず家を見つける目印になります。",
      trivia: "自分の家の住所を覚えておくと、もし道に迷ったときや緊急のときに大人へ正しく伝えることができて安心だよ！"
    },
    {
      id: "town_laundry_line",
      name: "庭の洗濯物と天気",
      category: "town",
      domain: "clothing_life",
      area: "residential",
      tx: 25,
      ty: 50,
      range: 92,
      propType: "town_laundry_line",
      summary: "お日さまと風に当てて乾かす洗濯物。晴れの日・雨の日で干し方を工夫します。",
      trivia: "風通しがよく間隔をあけて干すと早く乾くよ。雨が降りそうなときは室内干しにして、扇風機などで風を当てると乾きやすいんだ！"
    },
    {
      id: "town_home_extinguisher",
      name: "住宅街の消火器",
      category: "town",
      domain: "traffic_safety",
      area: "residential",
      tx: 10,
      ty: 51,
      propType: "town_home_extinguisher",
      summary: "町かどに設置された赤い消火器ボックス。火事の初期に火を消すために備えられています。",
      trivia: "子どもが火事を見つけたときは、自分で消そうとせず大きな声で大人に知らせ、すぐ安全な場所へ逃げて119番通報してもらおう！"
    },
    {
      id: "town_river_gauge",
      name: "川の水位表示",
      category: "town",
      domain: "traffic_safety",
      area: "riverside",
      tx: 49,
      ty: 13,
      propType: "town_river_gauge",
      summary: "川のふちに立てられた赤・黄・白の目盛り板。川の水の高さ（水位）がひと目でわかります。",
      trivia: "大雨のときは、晴れの日には穏やかな川でも急に水が増えて流れが速くなるよ。雨が強い日はぜったいに川へ近づかないようにしよう！",
      comments: {
        riku: "大雨のときは川を見に行っちゃダメ！ 水位表示は安全をまもる大事なサインだね。"
      }
    },
    {
      id: "town_river_sluice",
      name: "川の水門と治水のくふう",
      category: "wonders",
      domain: "community",
      area: "riverside",
      tx: 57,
      ty: 12,
      range: 96,
      propType: "town_river_sluice",
      summary: "川の横にある大きな水門。大雨で川の水が増えたときにゲートを閉め、町へ水があふれるのを防ぎます。",
      trivia: "普段は田んぼや町へ水を届け、大雨のときは町を水害から守る「治水（ちすい）」の大切な設備なんだよ！"
    },
    {
      id: "town_river_waterplant",
      name: "水辺の水草",
      category: "plants",
      domain: "nature",
      area: "riverside",
      tx: 35,
      ty: 13,
      propType: "town_river_waterplant",
      summary: "川の浅瀬でゆらゆら揺れる水草。小魚やヤゴ（トンボの幼虫）の大切な隠れ家になっています。",
      trivia: "水草は水の中で光合成をして酸素を出し、水をきれいに保つ働きもあるんだよ。川の生きものたちの頼もしい味方だね！"
    },
    {
      id: "town_park_water_fountain",
      name: "公園の水飲み場",
      category: "town",
      domain: "consumer_eco",
      area: "park",
      tx: 12,
      ty: 36,
      propType: "town_park_water_fountain",
      summary: "公園で遊んだあとに手を洗ったり、のどをうるおしたりできる水飲み場。背の高さに合わせて2つの蛇口があります。",
      trivia: "使ったあとは蛇口をしっかり閉めて、水をむだにしないようにしようね。飲み口に口を直接つけないのも衛生のマナーだよ！"
    },
    {
      id: "town_park_sandbox",
      name: "公園の砂場",
      category: "wonders",
      domain: "nature",
      area: "park",
      tx: 5,
      ty: 39,
      range: 96,
      propType: "town_park_sandbox",
      summary: "さらさらの砂でお山やトンネルをつくれる公園の砂場。水を含ませると形が固まる性質があります。",
      trivia: "乾いた砂はさらさらくずれるけど、水を少し混ぜると砂の粒どうしが水の力でくっついて丈夫なお城ができるよ。遊んだあとは手洗いを忘れずに！"
    },
    {
      id: "town_park_fallen_leaves",
      name: "季節の落ち葉",
      category: "plants",
      domain: "nature",
      area: "park",
      tx: 20,
      ty: 41,
      propType: "town_park_fallen_leaves",
      summary: "赤や黄色、茶色に色づいて地面に降り積もった落ち葉。形や大きさ、葉脈のもようが木ごとに違います。",
      trivia: "秋に葉を落とす「落葉樹」は、寒い冬を乗り切るために葉を落として水分や栄養を節約しているんだよ。落ち葉は土の栄養にもなるんだ！"
    },
    {
      id: "town_shrine_festival",
      name: "地域の小さなお社・お祭り",
      category: "town",
      domain: "people",
      area: "forest",
      tx: 24,
      ty: 5,
      range: 98,
      propType: "town_shrine_festival",
      summary: "森のそばで昔から地域のみんなが大切にしている小さなお社。秋には地域の安全と豊作を願うお祭りが開かれます。",
      trivia: "お祭りや伝統行事は、子どもからお年寄りまで地域の人が集まって交流し、町のつながりを深める大切な機会なんだよ！"
    },
    {
      id: "town_rice_field",
      name: "まちのはずれの小さな畑",
      category: "plants",
      domain: "food_life",
      area: "residential",
      tx: 3,
      ty: 63,
      range: 102,
      propType: "town_rice_field",
      summary: "住宅街のはずれにある地域の小さな畑。季節ごとの野菜や稲が大切に育てられています。",
      trivia: "土を耕し、種をまき、水をやり、草を取って大切に育てた野菜がみんなの食卓に届くんだよ。農家さんの工夫がいっぱいだね！"
    }
  ];
  var LIFE_DISCOVERIES = SPECS.map((s) => ({
    id: s.id,
    name: s.name,
    category: s.category,
    domain: s.domain,
    minigameId: s.minigameId,
    area: s.area,
    mapId: s.mapId,
    tx: s.tx,
    ty: s.ty,
    range: s.range,
    propType: s.propType,
    summary: s.summary,
    trivia: s.trivia,
    comments: makeComments(s.name, s.domain, s.comments)
  }));

  // src/data/discoveriesTownV10.ts
  var R12 = 24;
  var R22 = 48;
  function makeComments2(name, domain, overrides) {
    const base = {
      self_life: {
        riku: `${name}を おぼえておくと、まいにちの せいかつが もっと たのしくなるね！`,
        sora: `よし、${name}を しっかり チェックして 元気に スタートしようぜ！`,
        kai: `${name}の くふうには、からだや じかんを たいせつにする 理由が あるんだよ。`,
        saku: `${name}を じょうずに つかえると、まいにちが きもちよく すごせるね♪`,
        tsuki: `おうちでも ${name}の やくわりを よく かんさつしてみたいな。`,
        nami: `身近な ${name}に きがつくと、じぶんの 暮らしが もっと すてきになりますよ。`
      },
      family_life: {
        riku: `${name}は おうちの みんなで つかう たいせつな どうぐだね！`,
        sora: `みんなで 協力して ${name}を つかうと、おうちが すぐ ピカピカだぜ！`,
        kai: `${name}には 家族が あんぜんに すごすための 知恵が つまっているんだ。`,
        saku: `${name}を たいせつに 使うと、おうちの 人も にっこり よろこぶね♪`,
        tsuki: `使ったあとに もとの ばしょへ もどすと、つぎの 人も すぐ つかえるよ。`,
        nami: `おうちの なかの ${name}を 見なおすのも、すてきな 生活科の 発見ですね。`
      },
      food_life: {
        riku: `${name}を みると、おいしい 食べものの ひみつが よく わかるね！`,
        sora: `しっかり 食べて げんき まんたん！ ${name}も かかせないぜ！`,
        kai: `${name}には 食べものを おいしく あんぜんに まもる 科学の 知恵があるんだよ。`,
        saku: `みんなで 「いただきます」って 食べる じかんが だいすきだな♪`,
        tsuki: `自然の めぐみと つくってくれた 人に かんしゃして いただきたいね。`,
        nami: `${name}の くふうを しると、おうちの お手伝いも もっと 楽しくなりますよ。`
      },
      clothing_life: {
        riku: `${name}を くふうすると、お天気の ひも 快適に すごせるね！`,
        sora: `きれいな おようふくで 探検すると、きぶんも バッチリ だぜ！`,
        kai: `${name}には ぬのを まもったり 清潔を たもったりする 仕組みが あるんだ。`,
        saku: `だいじな おようふくを 長く きれいに きられる くふうって すてきだね♪`,
        tsuki: `お日さまや かぜの 力も かりて、おせんたくや ていれを したいな。`,
        nami: `おようふくや くつを 大切に お手入れする 気持ちは とっても たいせつですよ。`
      },
      housing_life: {
        riku: `${name}が あると、おうちや まちが ぐんと すみやすくなるね！`,
        sora: `ピカピカで 整理された おへやは、きもちよくて 最高だぜ！`,
        kai: `${name}の しくみは 空気や 熱、衛生を まもる 工夫で できているんだよ。`,
        saku: `おうちを きれいに する 道具って、よく 見ると おもしろい 形だね♪`,
        tsuki: `お日さまの ひかりや 風と なかよく くらす 知恵が いっぱいだね。`,
        nami: `まいにち 使う 道具を たいせつに すると、暮らしが あんしんに なりますよ。`
      },
      community: {
        riku: `まちの なかの ${name}！ こんな はたらきが あったなんて おどろきだ！`,
        sora: `いろんな おみせや 設備が ちからを あわせて、この町を ささえているんだな！`,
        kai: `${name}の しくみを くらべると、まちが どう つながっているか 見えてくるよ。`,
        saku: `町の 人たちが やさしく しごとを している すてきな 場所だね♪`,
        tsuki: `まいにち 見かける ものにも、ちゃーんと 大切な 理由が あるんだね。`,
        nami: `地域のおみせや 設備を しると、まちを 歩くのが もっと 楽しくなりますね！`
      },
      traffic_safety: {
        riku: `あんぜん 第一！ ${name}が どんな ときに 役立つか しっかり おぼえよう！`,
        sora: `ルールと 点検を まもれば、お出かけも 自転車も バッチリ 安全だぜ！`,
        kai: `${name}は 事故や 災害から みんなの いのちを まもる 工夫で できているんだよ。`,
        saku: `ちいさな 目じるしや サインが、みんなを やさしく まもってくれてるんだね♪`,
        tsuki: `あめの日や 暗い よるでも 見えるような 工夫に きがつくと すごいね。`,
        nami: `いつも 通る 道にある ${name}を、おうちの 人とも たしかめてみましょう。`
      },
      nature: {
        riku: `わあ、${name}を みつけた！ 自然の なかは 発見だらけだね！`,
        sora: `きせつが かわると 見られる ものも かわって、何度 来ても おもしろいぜ！`,
        kai: `${name}の すがたには、生きものや 植物が 生きのこるための ふしぎな 工夫があるんだ。`,
        saku: `そっと 観察すると、ちいさな いのちの がんばりが 伝わってくるね♪`,
        tsuki: `春・夏・秋・冬、その きせつならではの ${name}を たいせつに 見守ろうね。`,
        nami: `季節の うつろいや 自然の しくみに 気づける 目は、すてきな たからものですね。`
      },
      consumer_eco: {
        riku: `${name}って、ものや 資源を たいせつにする すばらしい 工夫だね！`,
        sora: `なおして つかったり リサイクルしたり、地球に やさしくて カッコいいぜ！`,
        kai: `${name}の しくみは、エネルギーや ごみを へらす たいせつな 知恵なんだよ。`,
        saku: `ひとつひとつの ものを 大事に すると、町も 地球も にっこりだね♪`,
        tsuki: `自然から もらった 資源を、むだなく 次の 人へ つないでいきたいな。`,
        nami: `「もったいない」を 大切にする おみせや 道具の 工夫は すてきですね。`
      },
      people: {
        riku: `${name}は まちの 人どうしを つなぐ やさしい 工夫だね！`,
        sora: `だれもが あんしんして すごせる 町って、ほんとうに いいな！`,
        kai: `${name}には、みんなが わかりやすく 使える デザインの 工夫が あるんだよ。`,
        saku: `「ありがとう」の きもちが つたわる すてきな 場所だね♪`,
        tsuki: `お年寄りから 子どもまで、みんなで 助け合って くらせる 町って あたたかいね。`,
        nami: `思いやりと つながりが、この町を もっと 住みやすく してくれていますね。`
      }
    };
    return { ...base[domain], ...overrides };
  }
  var V10_SPECS = [
    // ==================== 1. 道路・町の設備 (16) ====================
    {
      id: "equip_gutter",
      name: "道路わきの 側溝（そっこう）",
      category: "equipment",
      domain: "community",
      area: "residential",
      tx: 17,
      ty: R22 + 9,
      propType: "equip_gutter",
      diagramId: "rain_drain",
      summary: "道路の はしに そって つくられた 水の とおりみち。ふった 雨水を あつめて 雨水ますへ はこびます。",
      trivia: "道路の まんなかが すこし 高く なっているから、雨水は 自然と はしの 側溝へ ながれて いくんだよ！"
    },
    {
      id: "equip_guardrail",
      name: "歩道を まもる ガードレール",
      category: "equipment",
      domain: "traffic_safety",
      area: "station",
      tx: 69,
      ty: R22 + 11,
      range: 96,
      propType: "equip_guardrail",
      summary: "車道と 歩道の あいだに 立てられた 白い さく。くるまが 歩道に はいりこまないよう 歩行者を まもります。",
      trivia: "ガードレールの 波うった かたちは、ぶつかったときの 衝撃を やわらげて 力を 逃がすための 丈夫な 形なんだよ！"
    },
    {
      id: "equip_road_white_line",
      name: "道路の 白線（外側線）",
      category: "equipment",
      domain: "traffic_safety",
      area: "residential",
      tx: 18,
      ty: R22 + 11,
      propType: "equip_road_white_line",
      summary: "道路の はしに ひかれた 白い線（路側帯）。歩く 人が 通る 場所と、車が 走る 場所を わかりやすく 分けています。",
      trivia: "白い線には 「ここまでが 車道」と 伝える やくわりが あるよ。歩道が ない 道では、白線の 内側（外側のはし）を 歩こうね！"
    },
    {
      id: "equip_bollard",
      name: "公園いりぐちの 車止め（くるまどめ）",
      category: "equipment",
      domain: "traffic_safety",
      area: "park",
      tx: 28,
      ty: R12 + 12,
      propType: "equip_bollard",
      summary: "公園や 歩道の 入り口に ならぶ 短い 柱。車や バイクが 中へ 入ってこないよう 防いでいます。",
      trivia: "人が 歩きやすく、車いすや ベビーカーは 通れる ちょうどいい 幅に すきまを あけて 立てられているんだよ！"
    },
    {
      id: "equip_road_sign_stop",
      name: "「止まれ」などの 道路標識",
      category: "equipment",
      domain: "traffic_safety",
      area: "station",
      tx: 67,
      ty: R22 + 8,
      propType: "equip_road_sign_stop",
      summary: "赤い 逆三角形が めだつ 標識。形や 色で「とまれ」「進入禁止」などの 交通ルールを ひと目で 伝えます。",
      trivia: "「止まれ」の 標識だけが 逆三角形（▽）なのは、雪が つもっても、後ろから 見ても すぐ わかるように する 工夫なんだ！"
    },
    {
      id: "equip_transformer",
      name: "電柱の上の 変圧器（へんあつき）",
      category: "equipment",
      domain: "community",
      area: "plaza",
      tx: 34,
      ty: R12 + 7,
      range: 94,
      propType: "equip_transformer",
      diagramId: "electricity_grid",
      summary: "電柱の 上についた 灰色の バケツのような 機械。電線で 運ばれてきた 強い 電気を おうちで 使える 強さに 変えます。",
      trivia: "発電所から 送られてくる 電気は 何千ボルトもの 高い 電圧！ 変圧器が 家庭用の 100ボルトに さげてくれるから 安全に 使えるんだよ！"
    },
    {
      id: "equip_stop_line",
      name: "横断歩道まえの 停止線（ていしせん）",
      category: "equipment",
      domain: "traffic_safety",
      area: "station",
      tx: 73,
      ty: R22 + 9,
      propType: "equip_stop_line",
      diagramId: "traffic_signal",
      summary: "横断歩道や 交差点の 手前に 引かれた 太い 白線。車が 止まる 位置を しめしています。",
      trivia: "車が 停止線より 前に 出ると 横断歩道を 渡る 人が あぶないよ。停止線の手前で 止まって 歩行者に 道を ゆずる ルールなんだ！"
    },
    {
      id: "equip_bus_bench",
      name: "バス停の ベンチ",
      category: "equipment",
      domain: "people",
      area: "station",
      tx: 73,
      ty: R22 + 5,
      range: 92,
      propType: "equip_bus_bench",
      summary: "バスを 待つ 人が 座って 休める ベンチ。お年寄りや 荷物が多い 人、小さな 子どもも 安心して 待てます。",
      trivia: "雨に ぬれても 水はけが いい 穴あきの デザインや、立ち上がりやすい 高さに くふうされた ベンチが 多いんだよ！"
    },
    {
      id: "equip_road_reflector",
      name: "夜に 光る 道路の 反射材",
      category: "equipment",
      domain: "traffic_safety",
      area: "station",
      tx: 66,
      ty: R22 + 10,
      propType: "equip_road_reflector",
      diagramId: "curve_mirror_reflect",
      summary: "ガードレールや 道路に ついた 白や オレンジの 光る 板。夜に 車の ライトが 当たると キラッと 光ります。",
      trivia: "じつは 自分から 光っているのではなく、車の ライトを きた 方向へ まっすぐ はね返す「再帰性反射」の しくみを 使っているんだよ！"
    },
    {
      id: "equip_water_meter",
      name: "おうち前の 水道メーター",
      category: "equipment",
      domain: "community",
      area: "residential",
      tx: 9,
      ty: R22 + 5,
      propType: "equip_water_meter",
      diagramId: "water_supply",
      summary: "青い ふたの 中にある 水道メーター。おうちで どれくらい 水を つかったか 毎日 はかっています。",
      trivia: "蛇口を ひねって 水が 通ると、中の 小さな 羽根車が くるくる 回って 使った 量を 記録するよ。もし 水もれがあると 羽根が 回りつづけるんだ！"
    },
    {
      id: "equip_hydrant_sign",
      name: "消火栓の 赤い 標識",
      category: "equipment",
      domain: "traffic_safety",
      area: "plaza",
      tx: 59,
      ty: R12 + 17,
      propType: "equip_hydrant_sign",
      summary: "道路わきに 立つ「消火栓」の 標識。地面の 下に うまっている 消火栓の 場所を 消防士さんに 教えます。",
      trivia: "マンホール型の 消火栓が 雪や 落ち葉に かくれても 見つけられるよう、高い 位置に 赤い 標識が 立てられているんだよ！"
    },
    {
      id: "equip_acoustic_signal",
      name: "音で しらせる 音響式信号機",
      category: "equipment",
      domain: "people",
      area: "station",
      tx: 75,
      ty: R22 + 11,
      propType: "equip_acoustic_signal",
      diagramId: "traffic_signal",
      summary: "青信号に なると「ピヨピヨ」「カッコー」と 音が 鳴る 信号機。目が見えにくい 人にも 渡れることを 知らせます。",
      trivia: "通りを はさんで どちら向きが 青かわかるように、東西方向は「ピヨピヨ」、南北方向は「カッコー」のように 音の種類を わけているんだよ！"
    },
    {
      id: "equip_storm_grate",
      name: "雨水ますの 落ち葉よけ・どろだめ",
      category: "equipment",
      domain: "community",
      area: "park",
      tx: 16,
      ty: R12 + 20,
      propType: "equip_storm_grate",
      diagramId: "rain_drain",
      summary: "公園や 歩道の わきにある 雨水ます。雨と 一緒に 流れてきた 砂や 落ち葉を 中の「どろだめ」で 受け止めます。",
      trivia: "どろだめに ごみや 砂が しずんで 上澄みの 水だけを 排水管に 流すから、パイプが つまりにくくなる 工夫なんだよ！"
    },
    {
      id: "equip_evac_sign",
      name: "災害時の 避難場所 標識",
      category: "equipment",
      domain: "traffic_safety",
      area: "plaza",
      tx: 54,
      ty: R12 + 18,
      propType: "equip_evac_sign",
      diagramId: "evacuation_diff",
      summary: "緑色の 走る 人の マークが目印の 看板。火事や 地震の 危険から すぐ 逃げる「避難場所」を しめしています。",
      trivia: "「避難場所」は 一時的に 危険から 身を まもる 広い 場所、「避難所」は 災害の あとに しばらく 泊まって 生活する 学校などの 施設なんだよ！"
    },
    {
      id: "equip_guide_map",
      name: "まちの 公共施設 案内図",
      category: "equipment",
      domain: "community",
      area: "plaza",
      tx: 42,
      ty: R12 + 18,
      range: 96,
      propType: "equip_guide_map",
      summary: "図書館や 学校、公園、交番、避難場所などが わかりやすい 地図記号で かかれた 案内板。",
      trivia: "地図の 上が「北」に なっていることが 多いよ。現在地「いまここ」の マークを さがしてから 目的地を みるのが コツだね！"
    },
    {
      id: "equip_rainwater_tank",
      name: "校庭の 雨水（あまみず）タンク",
      category: "equipment",
      domain: "consumer_eco",
      area: "school",
      tx: 71,
      ty: R12 + 8,
      range: 94,
      propType: "equip_rainwater_tank",
      summary: "校舎の 屋根に ふった 雨水を ためておく 水色タンク。花壇の 水やりや 災害時の 掃除などに 再利用します。",
      trivia: "水道水を つかう 量を 減らせるうえに、大雨のときに 道路へ 水が 一気にあふれるのを ゆるやかにする エコの 工夫でもあるんだよ！"
    },
    // ==================== 2. お店・仕事・サービス (18) ====================
    {
      id: "shop_florist",
      name: "商店街の お花屋さん",
      category: "town",
      domain: "people",
      area: "shopping",
      tx: 35,
      ty: R22 + 18,
      range: 102,
      propType: "shop_florist",
      minigameId: "flower_bouquet",
      summary: "春は チューリップ、夏は ヒマワリ、秋は コスモスなど 季節の 花が ずらりと ならぶ お花屋さん。",
      trivia: "切り花を 長持ちさせるには、毎日 水を かえて、茎の先を 水の中で 少し切る「水あげ」が 大切！ 「花束づくり体験」も できるよ！"
    },
    {
      id: "shop_cleaning",
      name: "まちの クリーニング店",
      category: "town",
      domain: "clothing_life",
      area: "shopping",
      tx: 39,
      ty: R22 + 18,
      range: 102,
      propType: "shop_cleaning",
      summary: "コートや スーツ、大切な 制服など おうちでは 洗いにくい 服を 専用の 技術で きれいにする お店。",
      trivia: "おうちの 水洗いでは ちぢみやすい ウールや 絹も、クリーニング店では 特別な「ドライクリーニング」で やさしく 汚れを 落とすんだよ！"
    },
    {
      id: "shop_shoes",
      name: "商店街の くつ屋さん",
      category: "town",
      domain: "clothing_life",
      area: "shopping",
      tx: 43,
      ty: R22 + 18,
      range: 102,
      propType: "shop_shoes",
      summary: "運動ぐつや 長ぐつ、上ばきなど、足に ぴったりの くつを えらべる お店。足の サイズも はかってもらえます。",
      trivia: "くつは つま先に 0.5〜1センチくらいの ゆとりが あると 歩きやすいよ。夕方は 足が 少し むくむので 試し履きに ぴったりなんだ！"
    },
    {
      id: "shop_barber",
      name: "とこやさん・びようしつ",
      category: "town",
      domain: "self_life",
      area: "shopping",
      tx: 50,
      ty: R22 + 18,
      range: 102,
      propType: "shop_barber",
      summary: "赤・青・白の くるくる回る サインポールが めじるし！ 髪を 切って 身だしなみを 整えてくれます。",
      trivia: "サインポールの 赤・青・白は、むかし 医療の 仕事も していた 歴史から 動脈（赤）・静脈（青）・包帯（白）を 表しているという 説があるよ！"
    },
    {
      id: "shop_pharmacy",
      name: "まちの 薬局（やっきょく）",
      category: "town",
      domain: "self_life",
      area: "shopping",
      tx: 34,
      ty: R22 + 3,
      range: 102,
      propType: "shop_pharmacy",
      summary: "お医者さんの 処方せんを もとに お薬を わたしたり、飲み方の 注意を おしえてくれる 薬局。",
      trivia: "お薬は 決められた 量と タイミングを 守って、コップ 1ぱいの 水（または 白湯）で 飲むのが ルール！ ジュースや 牛乳で 飲むと 効き目が 変わることがあるよ！"
    },
    {
      id: "shop_clock",
      name: "まちの とけい屋さん",
      category: "town",
      domain: "community",
      area: "shopping",
      tx: 58,
      ty: R22 + 18,
      range: 102,
      propType: "shop_clock",
      summary: "腕時計や かけ時計の 修理、電池交換を してくれる お店。歯車と 電池の 仕組みに くわしいです。",
      trivia: "クォーツ時計の 中では、水晶の 結晶が 1秒間に 32,768回も 正確に ふるえて、針を 1秒ずつ 動かしているんだよ！"
    },
    {
      id: "shop_bikeshop",
      name: "駅前の じてんしゃ屋さん",
      category: "town",
      domain: "traffic_safety",
      area: "station",
      tx: 91,
      ty: R22 + 9,
      range: 102,
      propType: "shop_bikeshop",
      minigameId: "bike_check",
      summary: "自転車の パンク修理や ブレーキ調整、空気入れを してくれる お店。「自転車点検体験」に 挑戦できます！",
      trivia: "安全点検の 合言葉は「ブタハシャベル」！ ブレーキ・タイヤ・ハンドル・車体（チェーン）・ベルとライトを 乗る前に 確かめようね！"
    },
    {
      id: "shop_gas_station",
      name: "ガソリンスタンドと 洗車機",
      category: "town",
      domain: "community",
      area: "station",
      tx: 73,
      ty: R22 + 3,
      range: 102,
      propType: "shop_gas_station",
      summary: "自動車を 動かす エネルギー（ガソリンや 電気）を 補給し、大きな ブラシの 洗車機で 車を きれいにします。",
      trivia: "最近は ガソリンだけでなく、電気自動車（EV）に 電気を 充電する スタンドも まちに ふえているんだよ！"
    },
    {
      id: "shop_auto_repair",
      name: "くるまの 整備工場",
      category: "town",
      domain: "traffic_safety",
      area: "station",
      tx: 65,
      ty: R22 + 3,
      range: 98,
      propType: "shop_auto_repair",
      summary: "車や バスが 安全に 走れるよう、タイヤ・ブレーキ・エンジン・ライトなどを 点検・修理する 工場。",
      trivia: "毎日 たくさんの 人を 乗せる 町の バスや 消防車は、プロの 整備士さんが 定期的に 点検しているから 安全に 走れるんだね！"
    },
    {
      id: "shop_wagashi",
      name: "昔ながらの 和菓子屋さん",
      category: "town",
      domain: "food_life",
      area: "shopping",
      tx: 54,
      ty: R22 + 18,
      range: 102,
      propType: "shop_wagashi",
      summary: "お団子や どら焼き、季節の ねりきりなどを 手づくりする 和菓子屋さん。日本の 伝統的な 食文化が 味わえます。",
      trivia: "おもちや お団子は お米から、あんこは 小豆（あずき）から つくられるよ。春は さくら餅、秋は 月見団子など 季節を 楽しむ 文化なんだ！"
    },
    {
      id: "shop_bento",
      name: "駅前のおべんとう屋さん",
      category: "town",
      domain: "food_life",
      area: "station",
      tx: 68,
      ty: R22 + 16,
      range: 102,
      propType: "shop_bento",
      summary: "あたたかい ごはんと おかずを バランスよく つめてくれる お弁当屋さん。お出かけや 仕事帰りの 人に 人気です。",
      trivia: "お弁当は「ごはん（主食）・お肉や魚（主菜）・野菜（副菜）」を バランスよく 組み合わせると 栄養まんてん！ 赤・黄・緑の 彩りも 大事だね！"
    },
    {
      id: "shop_coin_laundry",
      name: "住宅街の コインランドリー",
      category: "town",
      domain: "clothing_life",
      area: "residential",
      tx: 15,
      ty: R22 + 18,
      range: 102,
      propType: "shop_coin_laundry",
      summary: "大きな 洗濯機と 乾燥機が ならぶ コインランドリー。雨つづきの日や 毛布を 洗うときに とても 便利です。",
      trivia: "洗濯機には おうち用よりも 大きな ドラムが 入っていて、熱い 風で すばやく 乾かせるから 梅雨の 季節に 大活躍するんだよ！"
    },
    {
      id: "shop_post_sorting",
      name: "郵便・宅配の しわけ所",
      category: "town",
      domain: "community",
      area: "shopping",
      tx: 35,
      ty: R22 + 14,
      range: 102,
      propType: "shop_post_sorting",
      minigameId: "mail_sorting",
      summary: "ポストや おうちから 集まった 手紙や 荷物を、郵便番号ごとに 地域分けする センター。「郵便仕分け体験」ができます！",
      trivia: "封筒の 7けたの「郵便番号」は、全国の 町や 地区を 表す 数字！ 機械が 一瞬で 読み取って 仕分けするから 早く 正確に 届くんだよ！"
    },
    {
      id: "shop_bank",
      name: "まちの 銀行（ぎんこう）",
      category: "town",
      domain: "consumer_eco",
      area: "station",
      tx: 90,
      ty: R22 + 13,
      range: 102,
      propType: "shop_bank",
      summary: "お金を 安全に あずけたり、引き出したり、お店どうしの 支払いを つないだりする 町の 銀行。",
      trivia: "日本の 硬貨に ぎざぎざや 穴・細かい もようが あるのは、にせ物を 防いだり 目の不自由な 人が さわって 見分けやすく したりする ためなんだよ！"
    },
    {
      id: "shop_petshop",
      name: "商店街の ペットショップ",
      category: "town",
      domain: "nature",
      area: "shopping",
      tx: 61,
      ty: R22 + 14,
      range: 102,
      propType: "shop_petshop",
      summary: "ワンちゃんや ネコちゃん、小鳥や 観賞魚などの お世話用品や エサが そろう ペットショップ。",
      trivia: "動物を おうちで 飼うときは、毎日の ごはん・お散歩・お掃除・病気のときの 病院など、いのちを 最後まで 責任もって 守る 約束が 大切だよ！"
    },
    {
      id: "shop_repair",
      name: "なんでも 修理屋さん",
      category: "town",
      domain: "consumer_eco",
      area: "shopping",
      tx: 38,
      ty: R22 + 13,
      range: 98,
      propType: "shop_repair",
      summary: "こわれた おもちゃや かさ、かばん、くつなどを ていねいに 直してくれる 町の 修理屋さん。",
      trivia: "こわれたら すぐ 捨てるのではなく、直して 長く つかうと ごみが 減って 地球の 資源も 大切に できるんだよ！"
    },
    {
      id: "shop_recycle",
      name: "リサイクルショップ",
      category: "town",
      domain: "consumer_eco",
      area: "shopping",
      tx: 52,
      ty: R22 + 14,
      range: 98,
      propType: "shop_recycle",
      summary: "まだ 使える 子ども服や 本、家具、おもちゃを 買い取って 次の 人へ バトンタッチする リユースの お店。",
      trivia: "着られなくなった 子ども服も、次の 小さい 友だちが 着てくれれば「リユース（くり返し使う）」に なって とても エコだね！"
    },
    {
      id: "library_librarian_desk",
      name: "図書館の 司書さんカウンター",
      category: "town",
      domain: "community",
      area: "library",
      tx: 79,
      ty: 10,
      range: 98,
      propType: "library_sort_desk",
      minigameId: "librarian_sort",
      summary: "本の 貸し出しや 調べ学習の お手伝い、返ってきた 本の 整理を する 司書さんの デスク。「司書さん体験」ができます！",
      trivia: "図書館の 本の 背表紙には「日本十進分類法」の 番号シールが はってあって、0〜9の テーマごとに 本だなへ 並んでいるんだよ！"
    },
    // ==================== 3. 自然・季節・生活の不思議 (16) ====================
    {
      id: "nature_tsukushi",
      name: "春をつげる「つくし」",
      category: "plants",
      domain: "nature",
      area: "riverside",
      tx: 39,
      ty: 17,
      propType: "nature_tsukushi",
      summary: "春の 日だまりに にょきっと 顔を だす つくし。土の中から 出てきたばかりの 春の サインです。",
      trivia: "つくしは「スギナ」という 植物の 胞子（ほうし）を 飛ばす 茎なんだよ。頭を そっと さわると 緑色の 粉（胞子）が 出ることがあるよ！"
    },
    {
      id: "nature_cicada_shell",
      name: "木の幹の セミのぬけがら",
      category: "creatures",
      domain: "nature",
      area: "forest",
      tx: 13,
      ty: 5,
      propType: "nature_cicada_shell",
      summary: "木の 幹に しっかり しがみついた セミの ぬけがら。背中の われめから 大人の セミが 羽化しました。",
      trivia: "セミは 夕方から 夜に かけて 土から 出てきて、天敵に おそわれない 静かな うちに 羽を のばして 大人に 変身するんだよ！"
    },
    {
      id: "nature_mantis_egg",
      name: "草むらの カマキリの卵",
      category: "creatures",
      domain: "nature",
      area: "forest",
      tx: 5,
      ty: 8,
      propType: "nature_mantis_egg",
      summary: "木の 枝や 草に ついている ふわふわの 泡みたいな 卵のう。春に なると 中から 何百ぴきもの 赤ちゃんが 生まれます！",
      trivia: "冬を こす カマキリの 卵は、雪が つもる 高さを よけて 枝の 高い 場所に 産まれることも あるという 不思議な 観察が あるんだよ！"
    },
    {
      id: "nature_spider_web",
      name: "朝露きらめく クモの巣",
      category: "creatures",
      domain: "nature",
      area: "forest",
      tx: 17,
      ty: 7,
      propType: "nature_spider_web",
      summary: "木と 木の あいだに 張られた きれいな 網目もようの クモの巣。エサの 虫を つかまえる ための わなです。",
      trivia: "じつは クモの巣には「ベタベタする 糸（横糸）」と「ベタベタしない 糸（たて糸）」の 2種類が あり、クモは くっつかない 糸の 上を 歩いているんだよ！"
    },
    {
      id: "nature_earthworm",
      name: "土を 耕す ミミズ",
      category: "creatures",
      domain: "nature",
      area: "park",
      tx: 12,
      ty: R12 + 18,
      propType: "nature_earthworm",
      summary: "落ち葉の 下や しめった 土の中で くらす ミミズ。土と 落ち葉を 食べて 栄養たっぷりの 土に 変えます。",
      trivia: "雨の あとに ミミズが 地面に 出てくるのは、土の すきまが 水で いっぱいに なって 皮膚呼吸が しにくくなるから なんだよ！"
    },
    {
      id: "nature_butterfly_pupa",
      name: "葉うらの チョウのさなぎ",
      category: "creatures",
      domain: "nature",
      area: "park",
      tx: 10,
      ty: R12 + 8,
      propType: "nature_butterfly_pupa",
      summary: "キャベツや 葉っぱの うらで じっと している チョウの さなぎ。中で 幼虫から 成虫へと 大変身しています。",
      trivia: "チョウは「たまご → 幼虫（アオムシ）→ さなぎ → 成虫」の 4段階（完全変態）を へて きれいな 羽をもつ 姿に なるんだよ！"
    },
    {
      id: "nature_frog_eggs",
      name: "池の カエルの卵と おたまじゃくし",
      category: "creatures",
      domain: "nature",
      area: "park",
      tx: 21,
      ty: R12 + 10,
      propType: "nature_frog_eggs",
      diagramId: "frog_lifecycle",
      summary: "透明な ゼリーに つつまれた カエルの 卵と、ぷかぷか 泳ぐ おたまじゃくし。水辺の 春の 風物詩です。",
      trivia: "おたまじゃくしは 最初 えらで 息をして、成長すると 後ろ足→前足が はえ、しっぽが 縮んで 肺で 息をする カエルに なるんだよ！"
    },
    {
      id: "nature_bird_feather",
      name: "道ばたの 鳥の羽",
      category: "wonders",
      domain: "nature",
      area: "riverside",
      tx: 37,
      ty: 19,
      propType: "nature_bird_feather",
      summary: "川辺に おちていた 軽くて ふんわりした 鳥の 羽。水を はじいたり 空を 飛んだりする ひみつが あります。",
      trivia: "鳥の 羽は「軽くて 丈夫」！ 飛行のための「風切羽」と、からだを あたためる ふわふわの「綿羽」で 役わりが 分かれているんだよ！"
    },
    {
      id: "nature_tree_rings",
      name: "切り株の 木の年輪（ねんりん）",
      category: "plants",
      domain: "nature",
      area: "forest",
      tx: 24,
      ty: 17,
      propType: "nature_tree_rings",
      summary: "森の 切り株に 見られる ぐるぐるの うずまき模様（年輪）。木が 生きてきた 年月と 成長の 記録です。",
      trivia: "1年に 1つずつ 輪が ふえるから、輪を 数えると 木の 年齢が わかるよ！ お日さまがよく 当たる 南側の 輪の 幅が 広く なりやすいんだ！"
    },
    {
      id: "wonders_frost",
      name: "寒い 朝の 霜（しも）の結晶",
      category: "wonders",
      domain: "nature",
      area: "forest",
      tx: 6,
      ty: 20,
      propType: "wonders_frost",
      summary: "冷えこんだ 冬の 朝に 地面や 葉っぱに つく まっしろな 氷の 結晶。お日さまが 昇ると とけて 水に なります。",
      trivia: "空気中の 水蒸気が 0℃以下に 冷えた 地面や 葉っぱに ふれて、水にならず いきなり キラキラの 氷の 粒に なったものが「霜」なんだよ！"
    },
    {
      id: "wonders_puddle",
      name: "雨上がりの 水たまりと じょうはつ",
      category: "wonders",
      domain: "nature",
      area: "plaza",
      tx: 42,
      ty: R12 + 10,
      propType: "wonders_puddle",
      diagramId: "water_evaporation",
      summary: "雨が やんだあと 広場の くぼみに できた 水たまり。お日さまが 出ると だんだん 小さくなって 消えていきます。",
      trivia: "水たまりの 水は 消えたのではなく、目に見えない「水蒸気」に なって 空へ のぼっていったんだよ！ それが 集まると 空の 雲に なるんだ！"
    },
    {
      id: "wonders_clouds",
      name: "天気を おしえる 雲の かたち",
      category: "wonders",
      domain: "nature",
      area: "riverside",
      tx: 42,
      ty: 4,
      propType: "wonders_clouds",
      diagramId: "water_evaporation",
      summary: "川辺の ひらけた 空に 浮かぶ さまざまな 雲。ふわふわの 綿雲や、縦に 高い 入道雲など 形が 変わります。",
      trivia: "雲の 正体は 空に うかぶ 小さな 水の 粒や 氷の 粒！ 黒っぽくて 大きな 雲が 近づいて 風が 冷たくなったら、雨が ふる サインだよ！"
    },
    {
      id: "wonders_rainbow",
      name: "川辺の 虹（にじ）のしくみ",
      category: "wonders",
      domain: "nature",
      area: "riverside",
      tx: 50,
      ty: 14,
      propType: "wonders_rainbow",
      diagramId: "rainbow_prism",
      summary: "雨上がりで 太陽を せなかに したとき、川辺の 水しぶきや 空に 7色の アーチが 見えることが あります。",
      trivia: "太陽の 白い 光は じつは 7色が まざっているよ！ 空気中の 水滴の なかで 光が 曲がって 反射して、7色に 分かれて 目に 届くんだ！"
    },
    {
      id: "wonders_windmill",
      name: "風の 力を うける かざぐるま",
      category: "wonders",
      domain: "nature",
      area: "park",
      tx: 7,
      ty: R12 + 5,
      propType: "wonders_windmill",
      summary: "風を うけて くるくる 回る 公園の 風車（かざぐるま）。風が 強いほど はやく 勢いよく 回ります。",
      trivia: "風が 吹くのは あたたかい 空気と 冷たい 空気が 入れかわって 動くから！ 大きな 風車をつかって 電気をつくる「風力発電」も あるんだよ！"
    },
    {
      id: "nature_cucumber",
      name: "つるに みのる きゅうり畑",
      category: "plants",
      domain: "food_life",
      area: "residential",
      tx: 8,
      ty: R22 + 17,
      propType: "nature_cucumber",
      summary: "支柱に つるを まきつけて ぐんぐん 育つ 夏野菜の きゅうり。黄色い 花が 咲いたあとに 実が なります。",
      trivia: "きゅうりは 約95%が 水分で できていて、暑い 夏に ぴったり！ つるが まきひげで 棒に つかまって 太陽の 光を 浴びているんだよ！"
    },
    {
      id: "nature_morning_dew",
      name: "葉っぱの 上の 朝つゆ（結露）",
      category: "wonders",
      domain: "nature",
      area: "riverside",
      tx: 56,
      ty: 4,
      propType: "nature_morning_dew",
      diagramId: "fridge_cooling",
      summary: "朝、川辺の 葉っぱの 上で キラキラ 光る 透明な 水の つぶ。雨が 降っていなくても つくことがあります。",
      trivia: "夜に 葉っぱが 冷えて、空気中の 水蒸気が 冷やされて 水滴に かわる「結露（けつろ）」という 現象だよ。冬の 窓ガラスが くもるのと おなじだね！"
    },
    // ==================== 4. 公共施設・文化・地域 & 暮らしの道具 (20) ====================
    {
      id: "culture_shrine_torii",
      name: "森の神社の 赤い 鳥居",
      category: "town",
      domain: "people",
      area: "forest",
      tx: 23,
      ty: 3,
      range: 98,
      propType: "culture_shrine_torii",
      summary: "お社の 入り口に 立つ 赤い 鳥居。ここから 先が 神社という 大切な 入り口の しるしです。",
      trivia: "鳥居を くぐるときは、真ん中（正中）を 少し 避けて 端を 歩き、軽く おじぎを するのが 昔から 伝わる やさしい マナーだよ！"
    },
    {
      id: "culture_temple_bell",
      name: "お寺の 大きな つり鐘",
      category: "town",
      domain: "people",
      area: "library",
      tx: 90,
      ty: 13,
      range: 98,
      propType: "culture_temple_bell",
      summary: "図書館東の 静かな 広場にある 伝統的な つり鐘。お祝いの 日や 大みそかに やさしい 音が 町中に 響きます。",
      trivia: "おおきな 銅の 鐘は 叩くと「ゴーン」と 長く ふるえて 遠くまで 音が 届くよ。みんなで 時間を 感じあう 地域の 文化だね！"
    },
    {
      id: "culture_festival_board",
      name: "地域の お祭り 看板",
      category: "town",
      domain: "people",
      area: "plaza",
      tx: 41,
      ty: R12 + 4,
      range: 94,
      propType: "culture_festival_board",
      summary: "季節の お祭りや 盆おどり、子ども会の 行事を おしらせする カラフルな 看板。みんなが 楽しみに しています。",
      trivia: "地域の 行事は、子どもから お年寄りまで 顔をあわせて 仲よくなる チャンス！ 準備や ゴミの お片付けも みんなで 協力するんだね！"
    },
    {
      id: "culture_hall_board",
      name: "公民館の 地域掲示板",
      category: "town",
      domain: "community",
      area: "library",
      tx: 86,
      ty: 15,
      propType: "culture_hall_board",
      summary: "料理教室や 読み聞かせ会、町内会の おしらせが たくさん はられた 地域の 情報ボード。",
      trivia: "まちの おしらせを 見比べると、みんなの 暮らしを 楽しく 便利にする 活動が 毎日 どこかで行われていることが わかるよ！"
    },
    {
      id: "culture_ambulance",
      name: "白い 救急車と 119ばん",
      category: "equipment",
      domain: "traffic_safety",
      area: "station",
      tx: 92,
      ty: R22 + 3,
      range: 98,
      propType: "culture_ambulance",
      summary: "消防署の となりに 待機する 白い 救急車。急な 病気や 大けがの 人を いそいで 病院へ 運びます。",
      trivia: "「ピーポーピーポー」の サイレンが 聞こえたら、歩道のはしに 寄って 道を ゆずろう！ 本当に 急ぐ 人のための 119番なんだね！"
    },
    {
      id: "culture_patrol_car",
      name: "交番の パトカー",
      category: "equipment",
      domain: "traffic_safety",
      area: "residential",
      tx: 27,
      ty: R22 + 9,
      range: 98,
      propType: "culture_patrol_car",
      summary: "白と 黒の ツートンカラーが めじるしの パトカー。まちの パトロールや 交通安全を まもるため 走っています。",
      trivia: "パトカーの上の 赤色灯は 遠くからでも よく 見えるように 高く ついているよ。交番の おまわりさんと 一緒に 24時間 町を守っているんだ！"
    },
    {
      id: "culture_election_board",
      name: "選挙（せんきょ）ポスター掲示場",
      category: "town",
      domain: "community",
      area: "plaza",
      tx: 50,
      ty: R12 + 4,
      propType: "culture_election_board",
      summary: "まちの 代表を えらぶ 選挙の ときに、立候補した 人の 顔と 考えが ならぶ 番号つきの 掲示板。",
      trivia: "18歳以上に なると 選挙で 投票して、まちや 国の 未来を きめる ことが できるよ。みんなが 平等に ポスターを 貼る ルールが あるんだ！"
    },
    {
      id: "culture_park_clock",
      name: "公園の みんなの 時計",
      category: "equipment",
      domain: "self_life",
      area: "park",
      tx: 18,
      ty: R12 + 5,
      range: 94,
      propType: "culture_park_clock",
      summary: "遊びに 夢中に なっていても すぐ 時間が わかる 公園の 時計。太陽電池で 動く ものも 多いです。",
      trivia: "公園で あそぶときも 「何時まで 遊ぶか」決めて 時計を 見ながら 行動できると、安全に 明るく 帰れるよ！"
    },
    {
      id: "culture_old_photo_board",
      name: "昔と今の まち 写真掲示板",
      category: "town",
      domain: "community",
      area: "library",
      tx: 67,
      ty: 11,
      propType: "culture_old_photo_board",
      summary: "白黒写真の 昔の まちの 姿と、今の 風景を ならべて 紹介している 歴史コーナー。",
      trivia: "昔は 砂利道だったり 小さな 木だったりした 場所が、みんなの 手で すてきな 商店街や 公園に 変わってきた 歴史が わかるよ！"
    },
    {
      id: "home_broom_dustpan",
      name: "ほうきと ちりとり",
      category: "town",
      domain: "housing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 7,
      ty: 14,
      propType: "home_broom_dustpan",
      summary: "電気を 使わずに すみずみの ゴミや ホコリを はき集められる、むかしからの 便利な お掃除道具。",
      trivia: "ほうきを 長く 使う コツは、穂先が まがらないよう「つるして しまう」こと！ ちりとりで 集めた ゴミは すぐ ごみ箱へ 捨てようね！"
    },
    {
      id: "home_clothespin",
      name: "洗濯ばさみと ハンガー",
      category: "wonders",
      domain: "clothing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 21,
      ty: 5,
      propType: "home_clothespin",
      summary: "洗った 洋服や タオルが 風で 飛ばないように はさんだり、型くずれを ふせいで 干したりする 道具。",
      trivia: "ハンガーを 使うと 肩の 形が きれいに たもたれて、風通しも よくなるよ！ プラスチック製は 太陽の光に 当たりつづけると 割れやすくなるんだ。"
    },
    {
      id: "home_thermometer",
      name: "たいちょう管理の 体温計",
      category: "wonders",
      domain: "self_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 21,
      ty: 16,
      propType: "home_thermometer",
      summary: "わきの下に はさんで 体の 温度を はかる 体温計。熱が ないか 毎日の 元気チェックに 使います。",
      trivia: "人の 平熱は 36.5℃くらい！ いつも 自分の 平熱を 知っておくと、ちょっと 調子が わるい ときに すぐ 気づくことが できるんだよ！"
    },
    {
      id: "home_thermos",
      name: "魔法瓶（まほうびん）と 水筒のしくみ",
      category: "wonders",
      domain: "housing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 10,
      ty: 6,
      propType: "home_thermos",
      diagramId: "thermos_vacuum",
      summary: "電気を 使わずに 飲みものの 冷たさや 温かさを 長く 保つ 魔法瓶や ステンレス水筒。",
      trivia: "水筒の 外側と 内側の 金属の あいだを「真空（空気をぬいた 状態）」にして、熱が 外へ 逃げるのを ブロックしているから「魔法」みたいに 長持ちするんだ！"
    },
    {
      id: "home_flashlight_battery",
      name: "懐中電灯と 乾電池の ＋・－",
      category: "wonders",
      domain: "traffic_safety",
      area: "home_inside",
      mapId: "home_inside",
      tx: 14,
      ty: 13,
      propType: "home_flashlight_battery",
      summary: "停電の ときや 防災リュックに かならず 備えておきたい 懐中電灯。乾電池の 向きを あわせて 入れます。",
      trivia: "乾電池に「＋（プラス）」と「－（マイナス）」が あるのは、電気が 流れる 向きが 決まっているから！ 使い終わった 電池は 市の 決められた 回収箱へ 出そうね！"
    },
    {
      id: "home_calendar_alarm",
      name: "カレンダーと 目覚まし時計",
      category: "town",
      domain: "self_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 17,
      ty: 15,
      propType: "home_calendar_alarm",
      summary: "日付や 曜日、学校の 行事を たしかめる カレンダーと、起きる 時間を 知らせる 目覚まし時計。",
      trivia: "前の日の 夜に 明日の 予定を カレンダーで 確認して 目覚ましを セットすると、朝あわてず 元気に 起きられるよ！"
    },
    {
      id: "home_measuring_cup",
      name: "計量カップと ものさし",
      category: "wonders",
      domain: "food_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 3,
      ty: 4,
      propType: "home_measuring_cup",
      summary: "お料理で 水の 量（ml）を はかる 計量カップと、ものの 長さ（cm・mm）を はかる ものさし。",
      trivia: "計量カップの 目盛りを 正しく 読むときは、平らな 台に 置いて「目の 高さと 同じ 位置」から 真横に 見るのが 正確に はかる コツだよ！"
    },
    {
      id: "home_umbrella_mat",
      name: "玄関マットと 傘立て",
      category: "town",
      domain: "housing_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 15,
      ty: 17,
      propType: "home_umbrella_mat",
      summary: "外から 帰ったとき くつの 泥を 落とす 玄関マットと、ぬれた 傘を 立てておく 傘立て。",
      trivia: "雨の日に 帰ったら、傘を 軽く 振って 水気を きり、ときどき ひらいて 乾かすと さびにくくなって 長持ちするよ！"
    },
    {
      id: "home_food_container",
      name: "食品保存容器と 保冷剤",
      category: "wonders",
      domain: "food_life",
      area: "home_inside",
      mapId: "home_inside",
      tx: 11,
      ty: 5,
      propType: "home_food_container",
      summary: "作りすぎた おかずを フタつき容器で 保存したり、お弁当が いたまないよう 冷やす 保冷剤。",
      trivia: "冷たい 空気は 上から 下へ おりる 性質があるから、お弁当に 保冷剤を 置くときは「容器の 上」に のせると 全体が よく 冷えるんだよ！"
    },
    {
      id: "wonders_magnet_compass",
      name: "磁石（じしゃく）と 鉄のひみつ",
      category: "wonders",
      domain: "nature",
      area: "school_inside",
      mapId: "school_inside",
      tx: 18,
      ty: 7,
      propType: "wonders_magnet_compass",
      summary: "理科室にある U字磁石や 方位じしん。鉄の クリップを 引きつけたり、いつも 北を さしたりします。",
      trivia: "磁石に つくのは 主に 鉄（スチール）！ アルミ缶や プラスチック、木、1円玉や 10円玉には くっつかないから 実験で くらべてみよう！"
    },
    {
      id: "wonders_pencil_eraser",
      name: "えんぴつと 消しゴムの ひみつ",
      category: "wonders",
      domain: "self_life",
      area: "school_inside",
      mapId: "school_inside",
      tx: 8,
      ty: 8,
      propType: "wonders_pencil_eraser",
      summary: "教室で 毎日 つかう えんぴつと 消しゴム。紙に 書いた 文字が どうして 消えるのか 知っているかな？",
      trivia: "えんぴつの 芯は「黒鉛（こくえん）」と 粘土で できているよ。消しゴムで こすると、紙より くっつきやすい 消しゴムの ほうへ 黒鉛が 移って 消えるんだ！"
    }
  ];
  var TOWN_V10_DISCOVERIES = V10_SPECS.map((s) => ({
    id: s.id,
    name: s.name,
    category: s.category,
    domain: s.domain,
    minigameId: s.minigameId,
    diagramId: s.diagramId,
    area: s.area,
    mapId: s.mapId,
    tx: s.tx,
    ty: s.ty,
    range: s.range,
    propType: s.propType,
    summary: s.summary,
    trivia: s.trivia,
    comments: makeComments2(s.name, s.domain, s.comments)
  }));

  // src/data/discoveriesTownV14.ts
  var R13 = 24;
  var R23 = 48;
  function makeV14Comments(name, domain, overrides) {
    const base = {
      self_life: {
        riku: `${name}を うまく つかうと、まいにちが もっと 元気に すごせるね！`,
        sora: `よっしゃ、${name}を つかって からだも こころも ピカピカに しようぜ！`,
        kai: `${name}には 健康や 清潔を たもつための 生活の 知恵が つまっているんだ。`,
        saku: `みんなで きもちよく つかえる ${name}って すてきだね♪`,
        tsuki: `まいにちの くらしの なかで、${name}の たいせつさを かんじるね。`,
        nami: `自分の からだを たいせつにする 習慣は、生活科の 大事な 学びですよ。`
      },
      family_life: {
        riku: `${name}は おうちと まちを つなぐ べんりな しくみだね！`,
        sora: `家族みんなで たすけあうのに ぴったりだぜ！`,
        kai: `${name}の しくみを しると、おうちの 暮らしが どう 支えられているか わかるよ。`,
        saku: `おうちの 人にも 教えてあげたくなる 発見だね♪`,
        tsuki: `まいにち 当たり前に 使っている ものにも、すてきな 工夫が あるんだね。`,
        nami: `家族の 暮らしを ささえる 工夫を、これからも たくさん 見つけましょうね。`
      },
      food_life: {
        riku: `${name}のおかげで、新鮮な たべものが とどくんだね！`,
        sora: `おいしい ごはんを まもる しくみ、かっこいいぜ！`,
        kai: `温度や 衛生を まもる 工夫が、おいしい 食卓を 支えているんだ。`,
        saku: `ありがとうの きもちで いただきたいね♪`,
        tsuki: `とどけてくれる 人たちへの かんしゃの 気持ちが わいてくるよ。`,
        nami: `食べものが 届くまでの 物語を しると、毎日が もっと 楽しくなりますよ。`
      },
      clothing_life: {
        riku: `お天気に あわせた 工夫が しっかり されているね！`,
        sora: `雨の日も 晴れの日も ばっちりだぜ！`,
        kai: `ぬれや よごれを ふせぐ 工夫が ちゃんと考えられているんだよ。`,
        saku: `みんなが きもちよく すごせる 気くばりだね♪`,
        tsuki: `季節や 天気に あわせて じょうずに 使いたいね。`,
        nami: `ちょっとした 工夫が、毎日の 暮らしを 快適にしてくれますね。`
      },
      housing_life: {
        riku: `${name}が あると、おうちや 建物が あんぜん・清潔に 保てるんだね！`,
        sora: `見えない ところでも しっかり 守ってくれてるんだな！`,
        kai: `${name}には 事故を ふせいだり 建物を 守ったりする 安全設計が あるんだよ。`,
        saku: `ていねいに 使うと、みんなが うれしいね♪`,
        tsuki: `ふだん 気にしていなかった 設備に 気づけて よかった！`,
        nami: `暮らしを 支える 設備の 働きを 知ると、町を見る 目が ぐっと 広がりますよ。`
      },
      community: {
        riku: `まちの みんなが べんりに 暮らせる ${name}を はっけん！`,
        sora: `いろんな 人や お店が ちからを 合わせてるんだな！`,
        kai: `${name}は、地域の人どうしや 訪れた人を スムーズに 案内する 工夫なんだ。`,
        saku: `まちの 人の あたたかさが つたわってくるね♪`,
        tsuki: `今度 おうちの人と 歩いたときにも、ここを 紹介したいな。`,
        nami: `地域の しくみを 知ると、この町が もっと 好きになりますね！`
      },
      traffic_safety: {
        riku: `あんぜん 第一！ ${name}の 場所を しっかり おぼえておこう！`,
        sora: `いざという ときの 備えが 町の あちこちに あって たのもしいぜ！`,
        kai: `${name}は、事故や 災害から みんなの 命を まもる 大切な 設備なんだよ。`,
        saku: `町の みんなが やさしく 見守ってくれてるんだね♪`,
        tsuki: `通学路や 家の まわりにも あるか、今度 さがしてみよう！`,
        nami: `安全の 目印を 知っておくことは、自分や 友だちを 守る 大きな 力になりますよ。`
      },
      nature: {
        riku: `わあ、${name}を みつけた！ 自然の ふしぎが いっぱいだね！`,
        sora: `じっくり 観察すると、おもしろい 発見が どんどん 出てくるぜ！`,
        kai: `${name}を よく 観察すると、生きものや 天気の つながりが 見えてくるんだ。`,
        saku: `季節ごとの 変化も いっしょに 見守りたいね♪`,
        tsuki: `自然の いのちを たいせつに しながら、やさしく 観察しようね。`,
        nami: `自然を 身近に 感じられる 場所は、町の たいせつな 宝ものですね。`
      },
      consumer_eco: {
        riku: `${name}は 資源を むだに しない すてきな エコの 工夫だね！`,
        sora: `地球に やさしい 取り組み、ぼくたちも どんどん 参加しようぜ！`,
        kai: `分けて 集めたり くり返し 使ったりすると、ごみも エネルギーも 減らせるんだよ。`,
        saku: `ちいさな 心がけが、きれいな 町と 地球を まもるんだね♪`,
        tsuki: `おうちでも リサイクルや ものを 大切にする 工夫を つづけたいな。`,
        nami: `「もったいない」を いかす 町の 工夫、とても すばらしいですね！`
      },
      people: {
        riku: `だれもが あんしんして 楽しめる ${name}って すてきだね！`,
        sora: `みんなに やさしい 町づくり、かっこいいぜ！`,
        kai: `年齢や 体の ちがいを こえて 使える ユニバーサルな 工夫が いきているんだ。`,
        saku: `おもいやりの 気持ちが あふれる 場所だね♪`,
        tsuki: `おたがいに ゆずりあって、気持ちよく つかいたいな。`,
        nami: `みんなが 笑顔で すごせる 工夫を 見つけると、心まで あたたかくなりますね。`
      }
    };
    return { ...base[domain], ...overrides };
  }
  var V14_SPECS = [
    // ==================== 1. 森 (forest: 4) ====================
    {
      id: "v14_forest_tree_plate",
      name: "森の 樹木名プレート（じゅもくめい）",
      category: "plants",
      domain: "nature",
      area: "forest",
      tx: 19,
      ty: 8,
      propType: "v14_forest_tree_plate",
      summary: "木の名前や 葉っぱの形、実のなる 季節を 教えてくれる 観察プレート。",
      trivia: "コナラや モミジなど 木の 名前を しると、葉の ぎざぎざや 樹皮の もようの ちがいが よく 見えるようになるよ！"
    },
    {
      id: "v14_forest_wildlife_sign",
      name: "「生きものをまもろう」自然保護看板",
      category: "town",
      domain: "nature",
      area: "forest",
      tx: 13,
      ty: 18,
      propType: "v14_forest_wildlife_sign",
      summary: "森の 動物や 植物を まもるための 大切な やくそくを 伝える 看板。",
      trivia: "「ごみを もちかえる」「木や 花を 折らない」「観察した 虫は もとの 場所へ 返す」ことで、豊かな 森が 未来へ つながるよ！"
    },
    {
      id: "v14_forest_water_spring",
      name: "森の わき水スポット",
      category: "wonders",
      domain: "nature",
      area: "forest",
      tx: 5,
      ty: 14,
      propType: "v14_forest_water_spring",
      diagramId: "water_supply",
      summary: "落ち葉の ふかふかの 土が 雨水を じっくり こして、つめたく きれいな 水が わき出る 場所。",
      trivia: "森の 土は「緑のダム」とも よばれるよ。雨を たくわえて 少しずつ 流すから、川の水が かれにくくなるんだ！"
    },
    {
      id: "v14_forest_trail_marker",
      name: "森の みちしるべ（距離ポスト）",
      category: "equipment",
      domain: "traffic_safety",
      area: "forest",
      tx: 23,
      ty: 14,
      propType: "v14_forest_trail_marker",
      summary: "公園や 川辺までの 方向と 距離を しめす 木の 道標（みちしるべ）。",
      trivia: "自然の なかでは 同じような 景色が つづくから、分かれ道の みちしるべを 確かめながら 歩くと 迷子に なりにくいよ！"
    },
    // ==================== 2. 川辺 (riverside: 4) ====================
    {
      id: "v14_lifebuoy_box",
      name: "川辺の 救命浮き輪（きゅうめいうきわ）ボックス",
      category: "equipment",
      domain: "traffic_safety",
      area: "riverside",
      tx: 51,
      ty: 14,
      propType: "v14_lifebuoy_box",
      summary: "もし だれかが 川に おちたときに すぐ 投げられる、赤い レスキューボックス。",
      trivia: "水辺で もし 人が おぼれていたら、自分で 飛びこまず「大人の 人を よぶ」「119番」「浮き輪を 投げる」が 命を まもる 鉄則だよ！"
    },
    {
      id: "v14_river_fish_board",
      name: "川の 生きもの図鑑ボード",
      category: "creatures",
      domain: "nature",
      area: "riverside",
      tx: 35,
      ty: 18,
      propType: "v14_river_fish_board",
      diagramId: "fish_gills",
      summary: "この川に すむ アユ・サワガニ・メダカ・カワセミなどを イラストで 紹介する パネル。",
      trivia: "川の 水の きれいさによって すめる 生きものが 変わるから、生きものは「水質の バロメーター（指標生物）」にも なるんだよ！"
    },
    {
      id: "v14_river_cleanup_sign",
      name: "「川をきれいに！」ごみ持ち帰り看板",
      category: "town",
      domain: "consumer_eco",
      area: "riverside",
      tx: 59,
      ty: 14,
      propType: "v14_river_cleanup_sign",
      summary: "川辺で 出た ごみを おうちへ 持ち帰ることを よびかける 看板。",
      trivia: "川に 落ちた プラスチックごみは 流れにのって 海まで 届いてしまうんだ。川を きれいに 保つことは 海の 生きものを 守ることにも つながるよ！"
    },
    {
      id: "v14_river_stepping_stones",
      name: "浅瀬の とび石（水辺かんさつスポット）",
      category: "wonders",
      domain: "nature",
      area: "riverside",
      tx: 39,
      ty: 6,
      propType: "v14_river_stepping_stones",
      summary: "川の水の つめたさや 流れの 速さ、丸くなった 石を 安全に 観察できる 水辺の とび石。",
      trivia: "上流から 流れてくるあいだに 石どうしが ぶつかって 角が とれるから、川辺の 石は つるつるで 丸い 形に なるんだよ！"
    },
    // ==================== 3. 図書館 (library: 4) ====================
    {
      id: "v14_reading_lamp_bench",
      name: "中庭の 絵本よみきかせテラス",
      category: "town",
      domain: "people",
      area: "library",
      tx: 73,
      ty: 16,
      propType: "v14_reading_lamp_bench",
      summary: "晴れた日に お外で 絵本を 読んだり、地域の ボランティアさんが 読み聞かせを 開いたりする テラス。",
      trivia: "図書館は 本を 借りるだけでなく、地域の 人が 集まって 物語や 調べ学習を 楽しむ「学びの 広場」なんだよ！"
    },
    {
      id: "v14_braille_book_guide",
      name: "点字図書・大きな字の本 案内サイン",
      category: "town",
      domain: "people",
      area: "library",
      tx: 72,
      ty: 8,
      propType: "v14_braille_book_guide",
      diagramId: "tactile_braille",
      summary: "目の 見えにくい 人も 指で 読める 点字図書や、大きな 文字の 本が あることを 知らせる サイン。",
      trivia: "録音された「声の本（デイジー図書）」も あって、だれもが 読書の 楽しさを あじわえるように 工夫されているんだよ！"
    },
    {
      id: "v14_library_flower_clock",
      name: "図書館の 季節ハーブ花壇",
      category: "plants",
      domain: "nature",
      area: "library",
      tx: 83,
      ty: 8,
      propType: "v14_library_flower_clock",
      summary: "ラベンダーや ミントなど、やさしい 香りの ハーブが 植えられた 中庭の 花壇。",
      trivia: "ハーブの 葉っぱを そっと 指で なでると すっきりした 香りが ひろがるよ。昔から くらしや お茶にも 役立てられてきたんだ！"
    },
    {
      id: "v14_umbrella_lock_stand",
      name: "図書館まえの カギつき傘立て",
      category: "equipment",
      domain: "housing_life",
      area: "library",
      tx: 81,
      ty: 7,
      propType: "v14_umbrella_lock_stand",
      summary: "雨の日に ぬれた 傘を 館外へ しまっておける、カギつきの 傘立て。",
      trivia: "図書館の 本は みんなの 宝もの。水滴が 本に ついたり 床が すべったり しないように、入り口で 傘を あずける 工夫だよ！"
    },
    // ==================== 4. 公園 (park: 4) ====================
    {
      id: "v14_birdbath",
      name: "小鳥の バードバス（水あび場）",
      category: "creatures",
      domain: "nature",
      area: "park",
      tx: 17,
      ty: R13 + 3,
      propType: "v14_birdbath",
      summary: "スズメや メジロが 水を 飲んだり 羽を 洗ったりする、公園の 石の 水盤。",
      trivia: "小鳥は 羽についた ほこりや 虫を おとして きれいに たもつために 水あびを するんだ。静かに 離れて 観察すると 来てくれるよ！"
    },
    {
      id: "v14_insect_hotel",
      name: "公園の 虫のおうち（インセクトホテル）",
      category: "creatures",
      domain: "nature",
      area: "park",
      tx: 25,
      ty: R13 + 15,
      propType: "v14_insect_hotel",
      summary: "竹筒や 小枝を 組み合わせて つくられた、テントウムシや ハチたちの すみか。",
      trivia: "草むらや 枯れ枝が へった 町でも、虫たちが 安全に 冬越ししたり 卵を 育てたり できるように つくられた 自然観察の 工夫だよ！"
    },
    {
      id: "v14_park_exercise_bar",
      name: "みんなの けんこう遊具（ストレッチベンチ）",
      category: "equipment",
      domain: "self_life",
      area: "park",
      tx: 19,
      ty: R13 + 14,
      propType: "v14_park_exercise_bar",
      summary: "子どもから お年寄りまで、背中を のばしたり 軽く 運動したり できる 公園の 遊具。",
      trivia: "公園は 子どもの 遊び場だけでなく、地域の みんなが 体を 動かして 元気に すごすための 場所でもあるんだよ！"
    },
    {
      id: "v14_park_compost",
      name: "落ち葉の たいひ箱（コンポスト）",
      category: "wonders",
      domain: "consumer_eco",
      area: "park",
      tx: 12,
      ty: R13 + 5,
      propType: "v14_park_compost",
      summary: "公園で 集めた 落ち葉を 土に もどして、花壇の 栄養（たいひ）を つくる 木の 箱。",
      trivia: "ミミズや 微生物（びせいぶつ）の はたらきで 落ち葉が ふかふかの 黒い 土に 生まれかわるんだ。ごみを 減らす すてきな 自然の リサイクルだよ！"
    },
    // ==================== 5. 中央広場 (plaza: 4) ====================
    {
      id: "v14_eco_station",
      name: "まちの エコステーション",
      category: "equipment",
      domain: "consumer_eco",
      area: "plaza",
      tx: 52,
      ty: R13 + 5,
      propType: "v14_eco_station",
      summary: "空き缶・ペットボトル・古紙を きちんと 分けて 集める、広場の 資源回収ボックス。",
      trivia: "アルミ缶は 新しい 缶に、ペットボトルは 洋服や 食品トレイに 生まれかわるよ。洗って 分別することが リサイクルの 第一歩だね！"
    },
    {
      id: "v14_plaza_seasonal_bed",
      name: "しきおりおりの 季節の花壇（はなだん）",
      category: "plants",
      domain: "nature",
      area: "plaza",
      tx: 40,
      ty: R13 + 14,
      propType: "v14_plaza_seasonal_bed",
      summary: "春はチューリップ、夏はマリーゴールド、秋はコスモス、冬はパンジーと 四季で 植えかえられる 花壇。",
      trivia: "地域の「花いっぱいボランティア」の 人たちが 水やりや 草むしりを して、一年じゅう 広場を 明るく いろどってくれているんだよ！"
    },
    {
      id: "v14_drinking_tap_plaza",
      name: "災害時にも使える 井戸ポンプ（いどポンプ）",
      category: "equipment",
      domain: "traffic_safety",
      area: "plaza",
      tx: 56,
      ty: R13 + 14,
      propType: "v14_drinking_tap_plaza",
      diagramId: "water_supply",
      summary: "地震などで 水道や 電気が 止まったときも、手で レバーを こいで 地下水を くみ上げられる 井戸ポンプ。",
      trivia: "電気を 使わない 手押しポンプだから 停電しても 動かせるんだ。トイレや 手洗い用の 生活用水として とても 頼りになるよ！"
    },
    {
      id: "v14_dog_manner_sign",
      name: "ペットのおさんぽ マナー看板",
      category: "town",
      domain: "people",
      area: "plaza",
      tx: 35,
      ty: R13 + 10,
      propType: "v14_dog_manner_sign",
      summary: "犬の おさんぽの ときに リードを つける・フンを 持ち帰るなど、みんなが 気持ちよく すごすための ルール看板。",
      trivia: "動物が 好きな 人も 苦手な 人も 安心して 広場を つかえるように、飼い主さんの やさしい 気くばりが 大切なんだよ！"
    },
    // ==================== 6. 学校 (school: 4) ====================
    {
      id: "v14_rain_gauge",
      name: "校庭の 雨量計（うりょうけい）",
      category: "wonders",
      domain: "nature",
      area: "school",
      tx: 69,
      ty: R13 + 7,
      propType: "v14_rain_gauge",
      diagramId: "rain_drain",
      summary: "降った 雨の 深さを ミリメートル（mm）で はかる 道具。となりの 百葉箱と いっしょに 天気を 記録します。",
      trivia: "「雨量10ミリ」は、降った 雨が どこにも 流れずに たまったとき 深さ1センチに なる 量のこと。大雨の 予報を 知るのにも 役立つよ！"
    },
    {
      id: "v14_insect_obs_corner",
      name: "いきもの 観察（かんさつ）コーナー",
      category: "creatures",
      domain: "nature",
      area: "school",
      tx: 84,
      ty: R13 + 7,
      propType: "v14_insect_obs_corner",
      summary: "虫かごや ルーペを つかって、バッタや ダンゴムシの 足の数や 動きを じっくり 観察する 台。",
      trivia: "昆虫（こんちゅう）の 体は「あたま・むね・はら」の 3つに 分かれていて、足は 6本！ 観察が 終わったら 元いた 草むらへ 返してあげようね。"
    },
    {
      id: "v14_crossing_flag_box",
      name: "通学路の 横断歩道 旗入れ（おうだんきいれ）",
      category: "equipment",
      domain: "traffic_safety",
      area: "school",
      tx: 76,
      ty: R13 + 21,
      propType: "v14_crossing_flag_box",
      diagramId: "traffic_signal",
      summary: "横断歩道を わたるときに 使う 黄色い 旗を しまっておく ボックス。",
      trivia: "黄色は 遠くからでも 車の 運転手さんに 目立ちやすい 色！ 旗を 高く あげて「わたりますよ！」と 合図し、渡り終えたら 反対側の 箱に 戻すよ。"
    },
    {
      id: "v14_school_footwash",
      name: "校庭の 足あらい場（あしあらいば）",
      category: "equipment",
      domain: "self_life",
      area: "school",
      tx: 72,
      ty: R13 + 19,
      propType: "v14_school_footwash",
      summary: "体育や サツマイモ畑の お世話の あと、どろの ついた 手足を きれいに 洗う 水道場。",
      trivia: "せっけんで しっかり 手を 洗い、じゃぐちを きちんと 閉めることで、バイ菌を ふせいで 水も たいせつに できるんだよ！"
    },
    // ==================== 7. 住宅街 (residential: 4) ====================
    {
      id: "v14_kodomo_110",
      name: "「子ども110番の家」プレート",
      category: "town",
      domain: "traffic_safety",
      area: "residential",
      tx: 19,
      ty: R23 + 3,
      propType: "v14_kodomo_110",
      summary: "こわい 思いをしたときや けが・道に 迷ったときに かけこめる、地域のおうちの 安全プレート。",
      trivia: "黄色と 赤の プレートが 目印！ 通学路の どこに「子ども110番の家」が あるか、ふだんから 確かめておくと いざというとき 安心だよ！"
    },
    {
      id: "v14_newspaper_box",
      name: "玄関の 新聞受け（しんぶんうけ）",
      category: "equipment",
      domain: "community",
      area: "residential",
      tx: 4,
      ty: R23 + 3,
      propType: "v14_newspaper_box",
      summary: "毎朝 はやく 新聞配達員さんが ニュースを とどけてくれる、雨に ぬれにくい ポスト。",
      trivia: "まだ 暗い 早朝から 雨の日も 風の日も、町の ニュースを 1軒ずつ 届けてくれる 配達員さんの おしごとで 朝が はじまるんだよ！"
    },
    {
      id: "v14_milk_box",
      name: "牛乳配達（ぎゅうにゅうはいたつ）ボックス",
      category: "equipment",
      domain: "consumer_eco",
      area: "residential",
      tx: 4,
      ty: R23 + 14,
      propType: "v14_milk_box",
      summary: "冷たい 新鮮な 牛乳を とどけてくれる 保冷ボックス。飲み終えた びんを 洗って 返します。",
      trivia: "牛乳びんは 工場で きれいに 消毒して 何十回も くり返し 使える「リターナブルびん」！ ごみを 出さない 昔からの エコの 知恵なんだよ！"
    },
    {
      id: "v14_gas_meter",
      name: "おうちの外の ガスメーター",
      category: "equipment",
      domain: "housing_life",
      area: "residential",
      tx: 25,
      ty: R23 + 14,
      propType: "v14_gas_meter",
      summary: "おうちで 使った ガスの 量を はかる メーター。大きな 地震のときは 自動で ガスを 止めます。",
      trivia: "「マイコンメーター」と よばれ、震度5以上の ゆれや ガスもれを 感知すると すぐ 止めて 火事を ふせいでくれる かしこい 安全装置なんだ！"
    },
    // ==================== 8. 商店街 (shopping: 4) ====================
    {
      id: "v14_shopping_map",
      name: "商店街の おみせ案内図（あんないず）",
      category: "town",
      domain: "community",
      area: "shopping",
      tx: 42,
      ty: R23 + 1,
      propType: "v14_shopping_map",
      summary: "パン屋さん・八百屋さん・本屋さんなど、どのお店が どこに あるか ひと目で わかる 案内マップ。",
      trivia: "商店街には いろんな 専門のお店が 並んでいるから、案内図を 見て お買い物の ルートを 考えるのも 楽しいよ！"
    },
    {
      id: "v14_milk_carton_box",
      name: "牛乳パック・キャップ回収箱",
      category: "equipment",
      domain: "consumer_eco",
      area: "shopping",
      tx: 58,
      ty: R23 + 5,
      propType: "v14_milk_carton_box",
      summary: "洗って 開いた 牛乳パックや ペットボトルキャップを 集める、お店まえの 回収ボックス。",
      trivia: "牛乳パック6まいを 集めると、トイレットペーパー1ロールに 生まれかわるんだって！ 乾かして 出すと きれいに リサイクルできるよ！"
    },
    {
      id: "v14_wooden_bench_rest",
      name: "おかいもの ひとやすみベンチ",
      category: "town",
      domain: "people",
      area: "shopping",
      tx: 42,
      ty: R23 + 8,
      propType: "v14_wooden_bench_rest",
      summary: "お買い物の とちゅうで 重い 荷物を 置いて ほっと 一息つける、商店街の 木の ベンチ。",
      trivia: "お年寄りや 小さな 子ども連れの 人が 休みやすいように 置かれているよ。地域の 人どうしの おしゃべりの 場所にも なるんだ！"
    },
    {
      id: "v14_point_card_board",
      name: "商店街の スタンプカード看板",
      category: "town",
      domain: "consumer_eco",
      area: "shopping",
      tx: 50,
      ty: R23 + 8,
      propType: "v14_point_card_board",
      summary: "商店街の お店で お買い物すると もらえる 共通スタンプカードを 案内する 看板。",
      trivia: "いろんな お店が 力を 合わせて スタンプラリーや お買い得デーを 開くことで、地域の お店と 町全体が 元気に なるんだよ！"
    },
    // ==================== 9. 駅前 (station: 4) ====================
    {
      id: "v14_station_coin_locker",
      name: "駅前の コインロッカー",
      category: "equipment",
      domain: "community",
      area: "station",
      tx: 84,
      ty: R23 + 13,
      propType: "v14_station_coin_locker",
      summary: "大きな かばんや おみやげを 一時的に あずけて 身軽に 歩ける、駅ならではの 設備。",
      trivia: "カギ番号や ICカードで 開け閉めできる ロッカーも 増えているよ。遠くから 来た 人が 町を 探検するときにも とても 便利だね！"
    },
    {
      id: "v14_station_taxi_stand",
      name: "駅前の タクシーのりば標識",
      category: "town",
      domain: "community",
      area: "station",
      tx: 69,
      ty: R23 + 13,
      propType: "v14_station_taxi_stand",
      summary: "大きな 荷物が あるときや 雨の日、病院へ 行くときに たすけになる タクシーを 待つ 場所。",
      trivia: "電車・バス・タクシーが 駅前に 集まっているおかげで、だれでも 目的地まで スムーズに 移動できる「交通の むすび目」に なっているよ！"
    },
    {
      id: "v14_station_evac_map",
      name: "駅前の 広域避難場所（こういきひなんばしょ）マップ",
      category: "town",
      domain: "traffic_safety",
      area: "station",
      tx: 80,
      ty: R23 + 3,
      propType: "v14_station_evac_map",
      diagramId: "evacuation_diff",
      summary: "初めて この町に 来た 人でも、地震や 水害のときに どこへ 逃げればよいか 分かる 避難マップ。",
      trivia: "「避難場所」は 火事や 津波から すぐ 命を 守る 広い 公園や 校庭、「避難所」は しばらく 泊まって 生活する 体育館などの ことだよ！"
    },
    {
      id: "v14_station_curved_mirror",
      name: "ロータリーの 安全カーブミラー",
      category: "equipment",
      domain: "traffic_safety",
      area: "station",
      tx: 76,
      ty: R23 + 3,
      propType: "v14_station_curved_mirror",
      diagramId: "curve_mirror_reflect",
      summary: "バスや 車が 曲がる 駅前ロータリーの 角を 大きく うつしだす 凸面鏡（とつめんきょう）。",
      trivia: "ふくらんだ 鏡だから 広い 範囲が うつるよ。ただし 実際の 距離より 遠くに 見えることが あるので、最後は 自分の 目でも 確かめようね！"
    }
  ];
  var TOWN_V14_DISCOVERIES = V14_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    category: spec.category,
    domain: spec.domain,
    area: spec.area,
    mapId: "town",
    tx: spec.tx,
    ty: spec.ty,
    propType: spec.propType,
    diagramId: spec.diagramId,
    summary: spec.summary,
    trivia: spec.trivia,
    comments: makeV14Comments(spec.name, spec.domain, spec.comments)
  }));

  // src/data/discoveriesTownV15.ts
  function makeV15Comments(name, domain, overrides) {
    const base = {
      self_life: {
        riku: `${name}を よく 知っておくと、まいにちの 学校や 生活が もっと 楽しくなるね！`,
        sora: `よっしゃ、${name}の しくみを マスターして 元気に チャレンジしようぜ！`,
        kai: `${name}には、みんなが 安全で 気持ちよく 活動できる 工夫が つまっているんだ。`,
        saku: `おともだちと 力を あわせて つかえる ${name}って すてきだね♪`,
        tsuki: `ふだんの 生活の なかで、${name}の はたらきに 気づけて うれしいな。`,
        nami: `毎日の くらしを 支える 身近な 工夫を、これからも 大切に しましょうね。`
      },
      family_life: {
        riku: `${name}は おうちと まちを つなぐ たのもしい しくみだね！`,
        sora: `おうちの 人にも 教えてあげたくなる すてきな 発見だぜ！`,
        kai: `${name}を しると、毎日の 暮らしが どれだけ 工夫されているか よく わかるよ。`,
        saku: `みんなが にっこり すごせる 工夫が たくさん つまってるね♪`,
        tsuki: `いつもの 通学路や おうちの まわりでも さがしてみたいな。`,
        nami: `家族の くらしを ささえる 仕組みに 目を 向けると、新しい 気づきが 広がりますね。`
      },
      food_life: {
        riku: `${name}を みると、おいしい 食べものが できる しくみが よく わかるね！`,
        sora: `あさ はやくから 準備してくれる お店の 人って かっこいいぜ！`,
        kai: `素材や 温度、衛生を まもる 知恵が、おいしさと 安全を つくっているんだ。`,
        saku: `つくってくれた 人に「ありがとう」って 言いたくなるね♪`,
        tsuki: `自然の めぐみと 人の 手しごとが つながって 食卓に とどくんだね。`,
        nami: `食べものが できるまでの 工夫を 知ると、食事の 時間が もっと 楽しみになりますね。`
      },
      clothing_life: {
        riku: `季節や 天気に あわせて 工夫された ${name}だね！`,
        sora: `いつでも 清潔で 快適に すごせる しくみは ばっちりだぜ！`,
        kai: `素材や 風通しを くふうすることで、暮らしの 快適さが ぐっと 上がるんだよ。`,
        saku: `やさしい 気くばりが いっぱい つまった 発見だね♪`,
        tsuki: `季節ごとに 変化する 工夫を 見つけるのって たのしいな。`,
        nami: `毎日の 暮らしを さわやかに 保つ 知恵が よく わかりますね。`
      },
      housing_life: {
        riku: `${name}が あるおかげで、おうちや まちが あんしん・清潔に 保てるんだね！`,
        sora: `見えない ところまで しっかり 考えられていて すごいぜ！`,
        kai: `${name}には 事故を ふせいだり 暮らしを 快適にしたりする 工夫があるんだよ。`,
        saku: `ていねいに 使うことで、みんなが 気持ちよく すごせるね♪`,
        tsuki: `ふだん 気づかなかった 大切な はたらきを 見つけられて よかった！`,
        nami: `住まいや 施設の くふうを 知ると、町を 見る 目が どんどん 育ちますよ。`
      },
      community: {
        riku: `まちの みんなが べんりに つながる ${name}を はっけん！`,
        sora: `地域の 人たちが 力を あわせて 町を つくっているんだな！`,
        kai: `${name}は、人と 人、場所と 場所を スムーズに むすぶ 工夫なんだよ。`,
        saku: `まちの 人の あたたかい 心づかいが つたわってくるね♪`,
        tsuki: `おうちの 人や おともだちにも、ここの ひみつを しょうかいしたいな。`,
        nami: `地域の しくみや 歴史を しると、この町への 愛着が いっそう 深まりますね。`
      },
      traffic_safety: {
        riku: `あんぜん 第一！ ${name}が どこに あるか しっかり おぼえておこう！`,
        sora: `いざという ときの そなえが まちの あちこちに あって 頼もしいぜ！`,
        kai: `${name}は、災害や 事故から みんなの 命を まもる 大切な 仕組みなんだよ。`,
        saku: `地域の みんなが やさしく 見守ってくれてる 安心感が あるね♪`,
        tsuki: `ふだんの 散歩の ときに 場所を 確かめておくと 安心だね。`,
        nami: `防災や 安全の 備えを 知っておくことは、自分や 家族を 守る 大きな 力になりますよ。`
      },
      nature: {
        riku: `わあ、${name}を みつけた！ 自然の ふしぎが いっぱいだね！`,
        sora: `じっくり 観察すると、生きものや 植物の すごい 工夫が みえてくるぜ！`,
        kai: `${name}をよく 観察すると、自然どうしの つながりや 生きのこる 知恵が わかるんだ。`,
        saku: `そっと やさしく 見守りたくなる すてきな 出会いだね♪`,
        tsuki: `季節ごとの 変化も かんさつ日記に 記録して みたいな。`,
        nami: `自然の 命と 町の くらしが 調和している 様子が よく 伝わりますね。`
      },
      consumer_eco: {
        riku: `${name}は エネルギーや 資源を 大切にする すばらしい エコの 工夫だね！`,
        sora: `地球にも お財布にも やさしい 仕組み、かっこいいぜ！`,
        kai: `電気や 水、ごみを へらす 工夫が、未来の 町を まもることに つながるんだよ。`,
        saku: `ちいさな 心がけの つみかさねが、きれいな 町を つくるんだね♪`,
        tsuki: `おうちでも できる エコの 工夫を さがして 実践してみたいな。`,
        nami: `「もったいない」を いかす 最新の 知恵と 工夫、とても 勉強になりますね！`
      },
      people: {
        riku: `だれもが あんしんして 楽しめる ${name}って すてきだね！`,
        sora: `みんなに やさしい 町づくり、おうえんしたくなるぜ！`,
        kai: `使う 人の 立場に たった 思いやりと デザインの 工夫が いきているんだ。`,
        saku: `笑顔が 広がる あたたかい 場所だね♪`,
        tsuki: `おたがいに 思いやりをもって 大切に つかいたいな。`,
        nami: `人と 人との つながりを 感じられる、やさしい 町の 風景ですね。`
      }
    };
    return { ...base[domain], ...overrides };
  }
  var V15_SPECS = [
    // ==================== 1. 森 (forest: 4) ====================
    {
      id: "v15_forest_squirrel",
      name: "森の リスと くるみの木",
      category: "creatures",
      domain: "nature",
      area: "forest",
      tx: 27,
      ty: 7,
      propType: "v15_forest_squirrel",
      summary: "ふさふさの しっぽを ゆらしながら、くるみや どんぐりを 集める 森の リス。",
      trivia: "リスは 秋に 木の実を 土の なかに 埋めて 隠す「貯食（ちょしょく）」を するよ。忘れられた 実から 新しい 木が 育ち、森が 広がるんだ！"
    },
    {
      id: "v15_forest_woodpecker",
      name: "森の 木つつき・キツツキ",
      category: "creatures",
      domain: "nature",
      area: "forest",
      tx: 16,
      ty: 4,
      propType: "v15_forest_woodpecker",
      summary: "くちばしで 木の みきを「トントントン」と たたいて、中の 虫を さがす キツツキ。",
      trivia: "キツツキの あたまは クッションの ような 骨と 筋肉で 守られていて、1秒に 10回以上 木を つついても あたまが いたくならないんだよ！"
    },
    {
      id: "v15_forest_moss_fern",
      name: "森の コケと シダ植物",
      category: "plants",
      domain: "nature",
      area: "forest",
      tx: 20,
      ty: 20,
      propType: "v15_forest_moss_fern",
      summary: "木かげの しめった 岩や 地面に ふかふかに 広がる コケと、羽のような 葉の シダ植物。",
      trivia: "コケや シダは 花や 種を つくらず、「胞子（ほうし）」で ふえる むかしからの 植物！ スポンジのように 水を ふくんで 森の しめりを 保つよ。"
    },
    {
      id: "v15_forest_thinning_sign",
      name: "森を そだてる 間伐（かんばつ）看板",
      category: "town",
      domain: "consumer_eco",
      area: "forest",
      tx: 28,
      ty: 12,
      propType: "v15_forest_thinning_sign",
      summary: "こみ合った 木を 少し 間引いて、森に 太陽の 光を とどける「間伐」を 紹介する 看板。",
      trivia: "木を 適度に 間引くと 地面まで 光が とどき、残った 木も 太く 丈夫に 育つよ。切った 木は イスや わりばし・紙にも いかされるんだ！"
    },
    // ==================== 2. 川辺 (riverside: 3) ====================
    {
      id: "v15_river_grasshopper",
      name: "川辺の バッタと 草むら",
      category: "creatures",
      domain: "nature",
      area: "riverside",
      tx: 53,
      ty: 20,
      propType: "v15_river_grasshopper",
      summary: "川辺の 草むらで 長い 後ろ足を バネにして ピョーンと はねる ショウリョウバッタや トノサマバッタ。",
      trivia: "バッタの 緑や 茶色の 体は まわりの 草に まぎれる「保護色（ほごしょく）」！ 鳥などの 敵から 身を まもる 上手な かくれんぼだよ。"
    },
    {
      id: "v15_river_reed_filter",
      name: "川を きれいにする ヨシの 群れ",
      category: "plants",
      domain: "nature",
      area: "riverside",
      tx: 61,
      ty: 18,
      range: 96,
      propType: "v15_river_reed_filter",
      summary: "川岸に せの高い 茎をのばして 茂る ヨシ。魚たちの すみかに なり、川の 水も きれいに します。",
      trivia: "ヨシの 根っこに 住む 微生物が 水の よごれを 分解してくれるため、ヨシが 育つ 水辺は 小魚や カニにとって 安心な「ゆりかご」になるよ！"
    },
    {
      id: "v15_river_ferry_sign",
      name: "むかしの 渡し舟（わたしぶね）案内板",
      category: "town",
      domain: "community",
      area: "riverside",
      tx: 43,
      ty: 21,
      propType: "v15_river_ferry_sign",
      summary: "まだ 橋が なかった ころ、舟で 川を わたっていた 町の 歴史を つたえる 案内板。",
      trivia: "舟着き場の まわりには 荷物を 運ぶ 人や お店が 集まり、それが 今の 商店街や 町の にぎわいの もとに なったんだよ！"
    },
    // ==================== 3. 図書館 (library: 4) ====================
    {
      id: "v15_library_bookmobile",
      name: "移動図書館「そよかぜ号」停留所",
      category: "town",
      domain: "community",
      area: "library",
      tx: 69,
      ty: 6,
      range: 96,
      propType: "v15_library_bookmobile",
      summary: "たくさんの 本を つんで、図書館から 遠い 地域や 小学校へ 本を とどける「移動図書館」の 停留所。",
      trivia: "移動図書館車は「走る 本だな」！ 図書館に 来にくい お年寄りや 子どもたちにも、本を 読む 楽しさを 届ける 大切な サービスだよ。"
    },
    {
      id: "v15_library_telescope",
      name: "図書館の 天体望遠鏡（てんたいぼうえんきょう）",
      category: "wonders",
      domain: "nature",
      area: "library",
      tx: 86,
      ty: 4,
      propType: "v15_library_telescope",
      summary: "星空かんさつ会で 使われる 天体望遠鏡。月の クレーターや 土星の わっかまで 見られます！",
      trivia: "望遠鏡は 大きな レンズや 鏡で たくさんの 光を 集める 道具。決して 太陽を 直接 のぞいてはいけない、という 大切な ルールがあるよ！"
    },
    {
      id: "v15_library_local_archive",
      name: "ふるさと新聞・郷土資料（きょうどしりょう）",
      category: "town",
      domain: "community",
      area: "library",
      tx: 70,
      ty: 20,
      propType: "v15_library_local_archive",
      summary: "町の むかしの 新聞や、お祭り・文化の 記録を 大切に 保存している 郷土資料コーナーの 案内。",
      trivia: "地域の 記録を 残しておくと、「むかし この場所で どんな 工夫を していたか」を 調べ学習で いつでも 調べられるんだよ！"
    },
    {
      id: "v15_library_pressed_flower",
      name: "押し花と しおりの 植物コーナー",
      category: "plants",
      domain: "nature",
      area: "library",
      tx: 84,
      ty: 20,
      propType: "v15_library_pressed_flower",
      summary: "中庭で 拾った 落ち葉や お花を 本にはさんで つくる、季節の「押し花しおり」の 展示コーナー。",
      trivia: "お花や 葉っぱの 水分を 新聞紙と 重しで しっかり ぬくと、きれいな 色を 残したまま 長持ちする しおりに なるんだよ！"
    },
    // ==================== 4. 公園 (park: 3) ====================
    {
      id: "v15_park_kingfisher",
      name: "公園の カワセミ観察スポット",
      category: "creatures",
      domain: "nature",
      area: "park",
      tx: 24,
      ty: 27,
      propType: "v15_park_kingfisher",
      summary: "池の そばの 枝に とまり、水面を じっと 見つめる 青い 宝石のような 鳥「カワセミ」。",
      trivia: "カワセミは ながい くちばしで 水の中に 飛びこみ、小魚や エビを すばやく つかまえるよ。水が きれいな 池の たいせつな 仲間だね！"
    },
    {
      id: "v15_park_kamado_bench",
      name: "公園の 防災（ぼうさい）かまどベンチ",
      category: "equipment",
      domain: "traffic_safety",
      area: "park",
      tx: 25,
      ty: 42,
      range: 96,
      propType: "v15_park_kamado_bench",
      diagramId: "evacuation_diff",
      summary: "ふだんは 座って 休める 木の ベンチ。災害のときは 座面を はずして「炊き出し用の かまど」に 変身します！",
      trivia: "電気や ガスが 止まっても、公園の 枯れ枝や まきで お湯を わかしたり ごはんを 炊いたりできる「フェーズフリー」の 防災設備だよ！"
    },
    {
      id: "v15_park_green_curtain",
      name: "公園の ヘチマ・緑のカーテン",
      category: "plants",
      domain: "consumer_eco",
      area: "park",
      tx: 5,
      ty: 31,
      range: 96,
      propType: "v15_park_green_curtain",
      diagramId: "water_evaporation",
      summary: "ヘチマや ゴーヤの ツルを ネットに はわせて つくった、涼しい 木かげの「緑のカーテン」。",
      trivia: "葉っぱが 日差しを さえぎるだけでなく、葉から 水分が 蒸発する（蒸散）ときに まわりの 熱を うばうから、クーラーの 節約にもなるんだよ！"
    },
    // ==================== 5. 中央広場 (plaza: 3) ====================
    {
      id: "v15_plaza_permeable_paving",
      name: "水を しみこませる 広場の ほそう",
      category: "equipment",
      domain: "consumer_eco",
      area: "plaza",
      tx: 37,
      ty: 27,
      range: 96,
      propType: "v15_plaza_permeable_paving",
      diagramId: "rain_drain",
      summary: "すき間から 雨水を すーっと 地面へ しみこませる、広場の「透水性（とうすいせい）ブロック」。",
      trivia: "ふつうの アスファルトと ちがい、雨を 地下へ 返すから 水たまりが できにくく、大雨のときの 洪水（こうずい）や 夏の 暑さも やわらげるよ！"
    },
    {
      id: "v15_plaza_solar_light",
      name: "太陽の 光で つく ソーラー街灯",
      category: "wonders",
      domain: "consumer_eco",
      area: "plaza",
      tx: 60,
      ty: 27,
      propType: "v15_plaza_solar_light",
      diagramId: "electricity_grid",
      summary: "うえに 太陽電池パネル、なかに バッテリーを もつ 街灯。昼の 光を ためて 夜に 光ります。",
      trivia: "電線から 送られる 電気だけでなく 自分でも 発電できるから、もし 停電しても 広場の 足もとを あかるく 照らしつづけられるんだよ！"
    },
    {
      id: "v15_plaza_fire_hose_box",
      name: "地域の 消防団（しょうぼうだん）ホース格納箱",
      category: "equipment",
      domain: "traffic_safety",
      area: "plaza",
      tx: 39,
      ty: 44,
      propType: "v15_plaza_fire_hose_box",
      summary: "近くの 消火栓に つないで すぐ 放水できるように ホースと 道具が 入っている 赤い 箱。",
      trivia: "消防車が 来るまえに、地域の「消防団」の 人たちが 力を 合わせて 初期消火を するための 大切な 地域の 守りなんだ！"
    },
    // ==================== 6. 学校 (school: 4) ====================
    {
      id: "v15_school_gourd_trellis",
      name: "校庭の アサガオ・ヘチマ観察棚",
      category: "plants",
      domain: "nature",
      area: "school",
      tx: 68,
      ty: 38,
      range: 96,
      propType: "v15_school_gourd_trellis",
      summary: "生活科や 理科で 育てる、ツルを くるくる 巻きつけて のびる アサガオと ヘチマの 観察棚。",
      trivia: "アサガオや ヘチマの ツルは 支柱に 左巻き（上から見て 反時計回り）に 巻きつく 性質が あるよ。花の あとの 種の かずも 数えてみよう！"
    },
    {
      id: "v15_school_line_marker",
      name: "校庭の 白線ひき（ラインカー）",
      category: "equipment",
      domain: "self_life",
      area: "school",
      tx: 82,
      ty: 43,
      propType: "v15_school_line_marker",
      summary: "体育や 運動会の コースづくりに 欠かせない、白い 粉で きれいな 線を ひく 道具。",
      trivia: "いま 多くの 学校で 使われている 白線の 粉は、石灰岩や 卵の カラから つくられた「炭酸カルシウム」で、人や 目に やさしいんだよ！"
    },
    {
      id: "v15_school_flagpole",
      name: "校庭の 旗（はた）ポールと 朝礼台",
      category: "town",
      domain: "community",
      area: "school",
      tx: 80,
      ty: 34,
      propType: "v15_school_flagpole",
      summary: "運動会や 行事のときに 校旗や 旗を かかげる ポール。ひもを 引く 滑車（かっしゃ）が ついています。",
      trivia: "高い ところへ 旗を あげるとき、てっぺんに ついた「定滑車（ていかっしゃ）」で 下向きに ひもを 引くことで 安全に 上げ下げできるんだよ！"
    },
    {
      id: "v15_school_rabbit_hutch",
      name: "学校の 飼育小屋（ウサギのおうち）",
      category: "creatures",
      domain: "nature",
      area: "school",
      tx: 89,
      ty: 28,
      range: 96,
      propType: "v15_school_rabbit_hutch",
      summary: "飼育委員のみんなが 毎日 エサやりや おそうじを して 大切に 育てている ウサギの小屋。",
      trivia: "ウサギの 長い 耳は 遠くの 音を 聞き分けるだけでなく、血管から 熱を にがして 体温を 下げる 大切な 働きも しているんだよ！"
    },
    // ==================== 7. 住宅街 (residential: 3) ====================
    {
      id: "v15_res_ev_charger",
      name: "電気自動車（EV）じゅうでんスタンド",
      category: "equipment",
      domain: "consumer_eco",
      area: "residential",
      tx: 21,
      ty: 66,
      propType: "v15_res_ev_charger",
      diagramId: "electricity_grid",
      summary: "ガソリンではなく 電気の ちからで 走る くるま（EV）に、エネルギーを ためる じゅうでん器。",
      trivia: "電気自動車は 走るときに 二酸化炭素（CO2）や 排ガスを 出さず 音も 静か！ 停電のときには 大きな 蓄電池として おうちに 電気も 送れるよ！"
    },
    {
      id: "v15_res_delivery_locker",
      name: "住宅街の 宅配（たくはい）ロッカー",
      category: "equipment",
      domain: "community",
      area: "residential",
      tx: 11,
      ty: 67,
      propType: "v15_res_delivery_locker",
      summary: "おうちに いない ときでも 荷物を 安全に あずかっておける、便利な ロッカー。",
      trivia: "1回で 荷物を 受け取れると 配達トラックが 何度も 往復しなくて すむため、はいたつやさんの 負担も 排ガスも ぐっと 減らせるんだよ！"
    },
    {
      id: "v15_res_green_hedge",
      name: "おうちの 緑の生け垣（いけがき）",
      category: "plants",
      domain: "traffic_safety",
      area: "residential",
      tx: 27,
      ty: 67,
      range: 96,
      propType: "v15_res_green_hedge",
      summary: "おうちの まわりを 植木で かこむ 緑の かべ。季節ごとに 花が さき、小鳥や 虫の やすらぎ場に なります。",
      trivia: "木を 植えた 生け垣は、コンクリートブロック塀と ちがって 大きな 地震のときに 倒れにくく、夏は 涼しくて まちの 空気も きれいに するよ！"
    },
    // ==================== 8. 商店街 (shopping: 3) ====================
    {
      id: "v15_shop_tofu",
      name: "商店街の 朝づくり おとうふ屋さん",
      category: "town",
      domain: "food_life",
      area: "shopping",
      tx: 53,
      ty: 49,
      range: 96,
      propType: "v15_shop_tofu",
      summary: "まだ 暗い 朝から 大豆を すりつぶして、できたての お豆腐や 油あげを つくる お店。",
      trivia: "豆乳に「にがり（海水からとれる成分）」を まぜると 固まって お豆腐に なるよ！ しぼりかすの「おから」も おいしい 料理に 変身するんだ。"
    },
    {
      id: "v15_shop_dagashi",
      name: "商店街の ちいさな 駄菓子（だがし）屋さん",
      category: "town",
      domain: "consumer_eco",
      area: "shopping",
      tx: 46,
      ty: 67,
      range: 96,
      propType: "v15_shop_dagashi",
      summary: "10円や 30円の お菓子が ずらりと ならぶ、子どもたちの 楽しみと 算数の 学び場。",
      trivia: "「100円の お小遣いで いくつ 買えるかな？」と 頭の中で たし算・ひき算を するのは、買い物上手に なる すてきな 練習だよ！"
    },
    {
      id: "v15_shop_electronics",
      name: "まちの 電気屋さん（LEDと 省エネ）",
      category: "wonders",
      domain: "consumer_eco",
      area: "shopping",
      tx: 57,
      ty: 68,
      range: 96,
      propType: "v15_shop_electronics",
      diagramId: "electricity_grid",
      summary: "電球の 交換や 家電の 修理をしてくれる お店。省エネの LED電球を くらべて 見られます。",
      trivia: "LED電球は むかしの 白熱電球にくらべて 消費電力が 約5分の1〜8分の1と とっても 省エネ！ 長持ちするので ごみも 減らせるよ。"
    },
    // ==================== 9. 駅前 (station: 3) ====================
    {
      id: "v15_station_info_kiosk",
      name: "駅前の まち案内所（インフォメーション）",
      category: "town",
      domain: "community",
      area: "station",
      tx: 69,
      ty: 49,
      range: 96,
      propType: "v15_station_info_kiosk",
      summary: "初めて きた 人に おすすめの 場所や バスの 乗り場、お祭り情報を おしえてくれる 案内所。",
      trivia: "おしゃべりして 案内するだけでなく、外国の 人向けの 地図や わかりやすい ピクトグラム（絵文字）も そろえて だれもが 迷わない 工夫をしているよ！"
    },
    {
      id: "v15_station_disaster_shed",
      name: "駅前の 防災備蓄（ぼうさいびちく）倉庫",
      category: "equipment",
      domain: "traffic_safety",
      area: "station",
      tx: 91,
      ty: 54,
      range: 96,
      propType: "v15_station_disaster_shed",
      diagramId: "evacuation_diff",
      summary: "地震や 台風のとき 電車が 止まって 帰れなくなった 人たちのために、毛布や 水を そなえた 倉庫。",
      trivia: "家だけでなく 駅や 公園にも「保存水・非常食（アルファ米・カンパン）・毛布・簡易トイレ」が 3日ぶん以上 備蓄されているんだよ！"
    },
    {
      id: "v15_station_ticket_gate",
      name: "駅の 自動改札機と ICカードの ふしぎ",
      category: "wonders",
      domain: "community",
      area: "station",
      tx: 88,
      ty: 64,
      range: 96,
      propType: "v15_station_ticket_gate",
      summary: "カードを「ピッ！」と かざすだけで、一瞬で 運賃を 計算して 通れる 駅の 自動改札機。",
      trivia: "ICカードの 中には 電池が 入っていないのに、改札機が 出している 電波から 電気を 受け取って 0.1秒ほどで 通信できる すごい 仕組みなんだ！"
    }
  ];
  var TOWN_V15_DISCOVERIES = V15_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    category: spec.category,
    domain: spec.domain,
    area: spec.area,
    mapId: "town",
    tx: spec.tx,
    ty: spec.ty,
    range: spec.range,
    propType: spec.propType,
    diagramId: spec.diagramId,
    summary: spec.summary,
    trivia: spec.trivia,
    comments: makeV15Comments(spec.name, spec.domain, spec.comments)
  }));

  // src/ui/furigana.ts
  var HAS_KANJI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
  var RAW_READINGS = [
    ["生活めいじんランク", "せいかつめいじんランク"],
    ["観察日記", "かんさつにっき"],
    ["成績表", "せいせきひょう"],
    ["達成状況", "たっせいじょうきょう"],
    ["達成率", "たっせいりつ"],
    ["達成", "たっせい"],
    ["様子", "ようす"],
    ["切替", "きりかえ"],
    ["変更", "へんこう"],
    ["詳細", "しょうさい"],
    ["消去", "しょうきょ"],
    ["削除", "さくじょ"],
    ["消しゴム", "けしゴム"],
    ["おすすめ", "おすすめ"],
    ["発見個数", "はっけんこすう"],
    ["挑戦中", "ちょうせんちゅう"],
    ["未挑戦", "みちょうせん"],
    ["未発見", "みはっけん"],
    ["クリア済み", "クリアずみ"],
    ["完全制覇", "かんぜんせいは"],
    ["振り返り", "ふりかえり"],
    ["称号", "しょうごう"],
    ["獲得", "かくとく"],
    ["達人", "たつじん"],
    ["伝説", "でんせつ"],
    ["総合", "そうごう"],
    ["評価", "ひょうか"],
    ["個数", "こすう"],
    ["回数", "かいすう"],
    ["合計", "ごうけい"],
    ["全体", "ぜんたい"],
    ["現在", "げんざい"],
    ["最高", "さいこう"],
    ["電気自動車", "でんきじどうしゃ"],
    ["入学", "にゅうがく"],
    ["逆三角形", "ぎゃくさんかっけい"],
    ["自動洗車機", "じどうせんしゃき"],
    ["料理教室", "りょうりきょうしつ"],
    ["完全変態", "かんぜんへんたい"],
    ["月見団子", "つきみだんご"],
    ["太陽電池", "たいようでんち"],
    ["電池交換", "でんちこうかん"],
    ["進入禁止", "しんにゅうきんし"],
    ["風力発電", "ふうりょくはつでん"],
    ["一時的", "いちじてき"],
    ["定期的", "ていきてき"],
    ["乾燥機", "かんそうき"],
    ["停止線", "ていしせん"],
    ["前照灯", "ぜんしょうとう"],
    ["入道雲", "にゅうどうぐも"],
    ["小麦粉", "こむぎこ"],
    ["体温計", "たいおんけい"],
    ["保冷剤", "ほれいざい"],
    ["掲示場", "けいじじょう"],
    ["整備士", "せいびし"],
    ["交差点", "こうさてん"],
    ["大図鑑", "だいずかん"],
    ["大博士", "だいはかせ"],
    ["案内図", "あんないず"],
    ["水蒸気", "すいじょうき"],
    ["水道水", "すいどうすい"],
    ["洗車機", "せんしゃき"],
    ["町内会", "ちょうないかい"],
    ["砂利道", "じゃりみち"],
    ["腕時計", "うでどけい"],
    ["薬剤師", "やくざいし"],
    ["観賞魚", "かんしょうぎょ"],
    ["赤色灯", "せきしょくとう"],
    ["路側帯", "ろそくたい"],
    ["郵便物", "ゆうびんぶつ"],
    ["郵便局", "ゆうびんきょく"],
    ["頭文字", "かしらもじ"],
    ["風切羽", "かざきりばね"],
    ["風物詩", "ふうぶつし"],
    ["羽根車", "はねぐるま"],
    ["和菓子", "わがし"],
    ["白い", "しろい"],
    ["白湯", "さゆ"],
    ["白線", "はくせん"],
    ["白黒", "しろくろ"],
    ["調整", "ちょうせい"],
    ["調子", "ちょうし"],
    ["小豆", "あずき"],
    ["切手", "きって"],
    ["団子", "だんご"],
    ["平熱", "へいねつ"],
    ["平等", "びょうどう"],
    ["年輪", "ねんりん"],
    ["包帯", "ほうたい"],
    ["動脈", "どうみゃく"],
    ["静脈", "じょうみゃく"],
    ["処方", "しょほう"],
    ["変身", "へんしん"],
    ["変色", "へんしょく"],
    ["修理", "しゅうり"],
    ["吸収", "きゅうしゅう"],
    ["呼吸", "こきゅう"],
    ["封筒", "ふうとう"],
    ["小枝", "こえだ"],
    ["小説", "しょうせつ"],
    ["二重", "にじゅう"],
    ["構造", "こうぞう"],
    ["保温", "ほおん"],
    ["保冷", "ほれい"],
    ["充電", "じゅうでん"],
    ["先頭", "せんとう"],
    ["別名", "べつめい"],
    ["制服", "せいふく"],
    ["固定", "こてい"],
    ["磁石", "じしゃく"],
    ["家具", "かぐ"],
    ["待機", "たいき"],
    ["投票", "とうひょう"],
    ["排水", "はいすい"],
    ["伝統", "でんとう"],
    ["優先", "ゆうせん"],
    ["大量", "たいりょう"],
    ["弁当", "べんとう"],
    ["成虫", "せいちゅう"],
    ["週間", "しゅうかん"],
    ["運転", "うんてん"],
    ["防水", "ぼうすい"],
    ["銀行", "ぎんこう"],
    ["灰色", "はいいろ"],
    ["点状", "てんじょう"],
    ["線状", "せんじょう"],
    ["真横", "まよこ"],
    ["真空", "しんくう"],
    ["目線", "めせん"],
    ["細長", "ほそなが"],
    ["結晶", "けっしょう"],
    ["結露", "けつろ"],
    ["綿羽", "わたばね"],
    ["綿雲", "わたぐも"],
    ["蒸発", "じょうはつ"],
    ["薬局", "やっきょく"],
    ["計量", "けいりょう"],
    ["貯金", "ちょきん"],
    ["速達", "そくたつ"],
    ["限定", "げんてい"],
    ["雨粒", "あまつぶ"],
    ["電流", "でんりゅう"],
    ["靴底", "くつぞこ"],
    ["風車", "かざぐるま"],
    ["鳥居", "とりい"],
    ["正中", "せいちゅう"],
    ["正体", "しょうたい"],
    ["歯車", "はぐるま"],
    ["段階", "だんかい"],
    ["毛布", "もうふ"],
    ["水滴", "すいてき"],
    ["水色", "みずいろ"],
    ["洗剤", "せんざい"],
    ["液体", "えきたい"],
    ["町中", "まちじゅう"],
    ["病院", "びょういん"],
    ["病気", "びょうき"],
    ["横糸", "よこいと"],
    ["縦糸", "たていと"],
    ["三角", "さんかく"],
    ["黄金色", "おうごんいろ"],
    ["田植え", "たうえ"],
    ["水洗い", "みずあらい"],
    ["傘立て", "かさたて"],
    ["財布", "さいふ"],
    // ---- v10 Life Studies compounds ----
    ["再帰性反射", "さいきせいはんしゃ"],
    ["懐中電灯", "かいちゅうでんとう"],
    ["お財布", "おさいふ"],
    ["お年寄り", "おとしより"],
    ["魔法瓶", "まほうびん"],
    ["変圧器", "へんあつき"],
    ["音響式", "おんきょうしき"],
    ["浄水場", "じょうすいじょう"],
    ["立候補", "りっこうほ"],
    ["皮膚呼吸", "ひふこきゅう"],
    ["皮膚", "ひふ"],
    ["側溝", "そっこう"],
    ["白杖", "はくじょう"],
    ["黒鉛", "こくえん"],
    ["衝撃", "しょうげき"],
    ["乾燥", "かんそう"],
    ["穀物", "こくもつ"],
    ["粘土", "ねんど"],
    ["胞子", "ほうし"],
    ["偽造", "ぎぞう"],
    ["選挙", "せんきょ"],
    ["補修", "ほしゅう"],
    ["裁縫", "さいほう"],
    ["責任", "せきにん"],
    ["柏もち", "かしわもち"],
    ["柏餅", "かしわもち"],
    ["桜餅", "さくらもち"],
    ["梅雨", "つゆ"],
    ["津波", "つなみ"],
    ["紹介", "しょうかい"],
    ["上澄み", "うわずみ"],
    ["皮膚", "ひふ"],
    ["項目", "こうもく"],
    ["誕生", "たんじょう"],
    ["水晶", "すいしょう"],
    ["磁気", "じき"],
    ["磁性", "じせい"],
    ["皮膚", "ひふ"],
    ["洋服", "ようふく"],
    ["条件", "じょうけん"],
    ["盆おどり", "ぼんおどり"],
    ["狩り", "かり"],
    ["叩く", "たたく"],
    ["泊まって", "とまって"],
    ["肺", "はい"],
    ["絹", "きぬ"],
    ["芯", "しん"],
    ["霜", "しも"],
    ["穂先", "ほさき"],
    ["穂", "ほ"],
    ["髪", "かみ"],
    ["餅", "もち"],
    ["魔", "ま"],
    ["偽", "にせ"],
    ["任", "にん"],
    ["充", "じゅう"],
    ["務", "む"],
    ["条", "じょう"],
    ["洋", "よう"],
    ["泊", "はく"],
    ["介", "かい"],
    ["候", "こう"],
    ["懐", "かい"],
    ["晶", "しょう"],
    ["杖", "つえ"],
    ["柏", "かしわ"],
    ["梅", "うめ"],
    ["津", "つ"],
    ["浄", "じょう"],
    ["溝", "みぞ"],
    ["澄", "す"],
    ["燥", "そう"],
    ["狩", "か"],
    ["盆", "ぼん"],
    ["穀", "こく"],
    ["粘", "ねん"],
    ["紹", "しょう"],
    ["胞", "ほう"],
    ["膚", "ふ"],
    ["衝", "しょう"],
    ["裁", "さい"],
    ["補", "ほ"],
    ["誕", "たん"],
    ["財", "ざい"],
    ["責", "せき"],
    ["鉛", "えん"],
    ["項", "こう"],
    // ---- v15 Life Studies & Mission readings ----
    ["天体望遠鏡", "てんたいぼうえんきょう"],
    ["望遠鏡", "ぼうえんきょう"],
    ["二酸化炭素", "にさんかたんそ"],
    ["炭酸カルシウム", "たんさんカルシウム"],
    ["非常用電源", "ひじょうようでんげん"],
    ["防災備蓄倉庫", "ぼうさいびちくそうこ"],
    ["備蓄倉庫", "びちくそうこ"],
    ["自動改札機", "じどうかいさつき"],
    ["改札機", "かいさつき"],
    ["広域避難場所", "こういきひなんばしょ"],
    ["広域", "こういき"],
    ["郷土資料", "きょうどしりょう"],
    ["飼育委員", "しいくいいん"],
    ["ブロック塀", "ブロックべい"],
    ["生け垣", "いけがき"],
    ["白熱電球", "はくねつでんきゅう"],
    ["LED電球", "LEDでんきゅう"],
    ["電球", "でんきゅう"],
    ["消費電力", "しょうひでんりょく"],
    ["電力", "でんりょく"],
    ["格納箱", "かくのうばこ"],
    ["透水性舗装", "とうすいせいほそう"],
    ["舗装", "ほそう"],
    ["炊き出し", "たきだし"],
    ["炊いたり", "たいたり"],
    ["欠かせない", "かかせない"],
    ["排ガス", "はいガス"],
    ["再配達", "さいはいたつ"],
    ["非常食", "ひじょうしょく"],
    ["非常", "ひじょう"],
    ["簡易トイレ", "かんいトイレ"],
    ["アルファ米", "アルファまい"],
    ["井戸ポンプ", "いどポンプ"],
    ["井戸", "いど"],
    ["大成功", "だいせいこう"],
    ["間伐", "かんばつ"],
    ["勉強", "べんきょう"],
    ["洪水", "こうずい"],
    ["往復", "おうふく"],
    ["回復", "かいふく"],
    ["豆乳", "とうにゅう"],
    ["駄菓子", "だがし"],
    ["算数", "さんすう"],
    ["運賃", "うんちん"],
    ["永久", "えいきゅう"],
    ["加える", "くわえる"],
    ["肌", "はだ"],
    ["伐", "ばつ"],
    ["勉", "べん"],
    ["望", "ぼう"],
    ["郷", "きょう"],
    ["資", "し"],
    ["炊", "た"],
    ["洪", "こう"],
    ["格", "かく"],
    ["欠", "か"],
    ["炭", "たん"],
    ["委", "い"],
    ["排", "はい"],
    ["復", "ふく"],
    ["垣", "がき"],
    ["塀", "へい"],
    ["乳", "にゅう"],
    ["菓", "か"],
    ["算", "さん"],
    ["電", "でん"],
    ["倉", "そう"],
    ["米", "まい"],
    ["簡", "かん"],
    ["改", "かい"],
    ["賃", "ちん"],
    ["再", "さい"],
    ["加", "くわ"],
    ["井", "い"],
    ["域", "いき"],
    ["功", "こう"],
    // ---- Compound audit fixes (longest-match before single kanji) ----
    ["学校", "がっこう"],
    ["科学", "かがく"],
    ["楽器", "がっき"],
    ["食事", "しょくじ"],
    ["迷路", "めいろ"],
    ["歩道", "ほどう"],
    ["道路", "どうろ"],
    ["車道", "しゃどう"],
    ["車体", "しゃたい"],
    ["車窓", "しゃそう"],
    ["信号", "しんごう"],
    ["青信号", "あおしんごう"],
    ["青空", "あおぞら"],
    ["青色", "あおいろ"],
    ["黄色", "きいろ"],
    ["赤色", "あかいろ"],
    ["緑色", "みどりいろ"],
    ["茶色", "ちゃいろ"],
    ["金色", "きんいろ"],
    ["銀色", "ぎんいろ"],
    ["黄金", "おうごん"],
    ["黄緑", "きみどり"],
    ["緑青", "ろくしょう"],
    ["緑豊か", "みどりゆたか"],
    ["入口", "いりぐち"],
    ["出口", "でぐち"],
    ["玄関口", "げんかんぐち"],
    ["入り口", "いりぐち"],
    ["出会い", "であい"],
    ["出会う", "であう"],
    ["出会え", "であえ"],
    ["大切", "たいせつ"],
    ["大変", "たいへん"],
    ["大事", "だいじ"],
    ["大好き", "だいすき"],
    ["大勢", "おおぜい"],
    ["大冒険", "だいぼうけん"],
    ["大探検", "だいたんけん"],
    ["大木", "たいぼく"],
    ["大雨", "おおあめ"],
    ["大人気", "だいにんき"],
    ["人気", "にんき"],
    ["人数", "にんずう"],
    ["人通り", "ひとどおり"],
    ["上品", "じょうひん"],
    ["上手", "じょうず"],
    ["上着", "うわぎ"],
    ["上下", "じょうげ"],
    ["上空", "じょうくう"],
    ["仕上げ", "しあげ"],
    ["仕上", "しあ"],
    ["一度", "いちど"],
    ["一日", "いちにち"],
    ["一気に", "いっきに"],
    ["一生", "いっしょう"],
    ["一部", "いちぶ"],
    ["一瞬", "いっしゅん"],
    ["三宅", "みやけ"],
    ["三日", "みっか"],
    ["世話", "せわ"],
    ["世界中", "せかいじゅう"],
    ["世界地図", "せかいちず"],
    ["並木", "なみき"],
    ["横並び", "よこならび"],
    ["中庭", "なかにわ"],
    ["中心", "ちゅうしん"],
    ["中身", "なかみ"],
    ["丸型", "まるがた"],
    ["丸見え", "まるみえ"],
    ["予定表", "よていひょう"],
    ["予算内", "よさんない"],
    ["今度", "こんど"],
    ["今夜", "こんや"],
    ["休日", "きゅうじつ"],
    ["休眠", "きゅうみん"],
    ["夏休み", "なつやすみ"],
    ["会計", "かいけい"],
    ["似合う", "にあう"],
    ["似合", "にあ"],
    ["低学年", "ていがくねん"],
    ["住所表", "じゅうしょひょう"],
    ["体温", "たいおん"],
    ["体重", "たいじゅう"],
    ["身長", "しんちょう"],
    ["身近", "みぢか"],
    ["何度", "なんど"],
    ["何時", "なんじ"],
    ["何万冊", "なんまんさつ"],
    ["何百個", "なんびゃっこ"],
    ["何百年", "なんびゃくねん"],
    ["余分", "よぶん"],
    ["作文", "さくぶん"],
    ["信頼", "しんらい"],
    ["個人", "こじん"],
    ["個分", "こぶん"],
    ["個性", "こせい"],
    ["倍率", "ばいりつ"],
    ["全力", "ぜんりょく"],
    ["全開", "ぜんかい"],
    ["右側", "みぎがわ"],
    ["左側", "ひだりがわ"],
    ["内側", "うちがわ"],
    ["外側", "そとがわ"],
    ["反対側", "はんたいがわ"],
    ["右手", "みぎて"],
    ["左手", "ひだりて"],
    ["右端", "みぎはし"],
    ["左右", "さゆう"],
    ["左巻き", "ひだりまき"],
    ["冷水", "れいすい"],
    ["冷気", "れいき"],
    ["出発直", "しゅっぱつちょく"],
    ["分散", "ぶんさん"],
    ["分野", "ぶんや"],
    ["分前", "ぶんまえ"],
    ["分間", "ふんかん"],
    ["秒間", "びょうかん"],
    ["瞬間", "しゅんかん"],
    ["切符", "きっぷ"],
    ["初期", "しょき"],
    ["前後", "ぜんご"],
    ["前足", "まえあし"],
    ["力強い", "ちからづよい"],
    ["力持ち", "ちからもち"],
    ["化石", "かせき"],
    ["北向き", "きたむき"],
    ["北風", "きたかぜ"],
    ["南風", "みなみかぜ"],
    ["川風", "かわかぜ"],
    ["半端", "はんぱ"],
    ["可愛い", "かわいい"],
    ["可愛", "かわい"],
    ["台座", "だいざ"],
    ["吸盤", "きゅうばん"],
    ["味方", "みかた"],
    ["四角", "しかく"],
    ["回収区", "かいしゅうく"],
    ["回転半径", "かいてんはんけい"],
    ["国内", "こくない"],
    ["土地", "とち"],
    ["地上", "ちじょう"],
    ["地下", "ちか"],
    ["地中", "ちちゅう"],
    ["坂道", "さかみち"],
    ["近道", "ちかみち"],
    ["木道", "きみち"],
    ["木守り", "きまもり"],
    ["外遊び", "そとあそび"],
    ["外靴", "そとぐつ"],
    ["多湿", "たしつ"],
    ["姿勢", "しせい"],
    ["子育て", "こそだて"],
    ["安全判断", "あんぜんはんだん"],
    ["安全性", "あんぜんせい"],
    ["安全確認", "あんぜんかくにん"],
    ["安全第一", "あんぜんだいいち"],
    ["実感", "じっかん"],
    ["実験室", "じっけんしつ"],
    ["室内", "しつない"],
    ["庫内", "こない"],
    ["町内", "ちょうない"],
    ["家事", "かじ"],
    ["対決", "たいけつ"],
    ["対流", "たいりゅう"],
    ["小魚", "こざかな"],
    ["小鳥", "ことり"],
    ["巣立ち", "すだち"],
    ["巣箱", "すばこ"],
    ["帰巣", "きそう"],
    ["工場", "こうじょう"],
    ["市場", "いちば"],
    ["広場", "ひろば"],
    ["年中", "ねんじゅう"],
    ["年前", "ねんまえ"],
    ["年後", "ねんご"],
    ["年月", "ねんげつ"],
    ["年生", "ねんせい"],
    ["弱視", "じゃくし"],
    ["彫刻", "ちょうこく"],
    ["役立つ", "やくだつ"],
    ["心地", "ここち"],
    ["応用", "おうよう"],
    ["応援団", "おうえんだん"],
    ["性質", "せいしつ"],
    ["意外", "いがい"],
    ["感覚", "かんかく"],
    ["所以上", "しょいじょう"],
    ["手元", "てもと"],
    ["手入れ", "ていれ"],
    ["手前", "てまえ"],
    ["手描き", "てがき"],
    ["手書き", "てがき"],
    ["手足", "てあし"],
    ["手順", "てじゅん"],
    ["手首", "てくび"],
    ["投函", "とうかん"],
    ["抜群", "ばつぐん"],
    ["指先", "ゆびさき"],
    ["掃除屋", "そうじや"],
    ["探検中", "たんけんちゅう"],
    ["支柱", "しちゅう"],
    ["放置", "ほうち"],
    ["放課", "ほうか"],
    ["数列", "すうれつ"],
    ["数十", "すうじゅう"],
    ["数百", "すうひゃく"],
    ["文化", "ぶんか"],
    ["食文化", "しょくぶんか"],
    ["旅立ち", "たびだち"],
    ["旅行気分", "りょこうきぶん"],
    ["日差し", "ひざし"],
    ["日後", "にちご"],
    ["日記", "にっき"],
    ["春夏", "はるなつ"],
    ["秋冬", "あきふゆ"],
    ["昼前", "ひるまえ"],
    ["昼間", "ひるま"],
    ["普通", "ふつう"],
    ["普段着", "ふだんぎ"],
    ["普段", "ふだん"],
    ["最大", "さいだい"],
    ["最短", "さいたん"],
    ["最近", "さいきん"],
    ["最高", "さいこう"],
    ["月後", "かげつご"],
    ["朝早く", "あさはやく"],
    ["朝明け", "あさあけ"],
    ["朝起き", "あさおき"],
    ["本数", "ほんすう"],
    ["材質", "ざいしつ"],
    ["枝分かれ", "えだわかれ"],
    ["栄養士", "えいようし"],
    ["標準", "ひょうじゅん"],
    ["機会", "きかい"],
    ["正確", "せいかく"],
    ["死角", "しかく"],
    ["毎年", "まいとし"],
    ["毎朝", "まいあさ"],
    ["毛色", "けいろ"],
    ["気分", "きぶん"],
    ["気持ち", "きもち"],
    ["気配り", "きくばり"],
    ["水分", "すいぶん"],
    ["水気", "みずけ"],
    ["水洗い", "みずあらい"],
    ["消化", "しょうか"],
    ["消火", "しょうか"],
    ["清流", "せいりゅう"],
    ["温度管理", "おんどかんり"],
    ["滑空", "かっくう"],
    ["災害時", "さいがいじ"],
    ["点滅", "てんめつ"],
    ["照度", "しょうど"],
    ["照明", "しょうめい"],
    ["煮込み", "にこみ"],
    ["煮込", "にこ"],
    ["物理", "ぶつり"],
    ["特徴的", "とくちょうてき"],
    ["王者", "おうじゃ"],
    ["生地", "きじ"],
    ["生肉", "なまにく"],
    ["用心", "ようじん"],
    ["番通報", "ばんつうほう"],
    ["発明", "はつめい"],
    ["白詰め", "しろつめ"],
    ["目安", "めやす"],
    ["目盛り", "めもり"],
    ["目盛", "めも"],
    ["目立つ", "めだつ"],
    ["目立", "めだ"],
    ["目覚め", "めざめ"],
    ["直接", "ちょくせつ"],
    ["石畳", "いしだたみ"],
    ["空中", "くうちゅう"],
    ["空間", "くうかん"],
    ["空気中", "くうきちゅう"],
    ["立体的", "りったいてき"],
    ["等高", "とうこう"],
    ["米売り場", "こめうりば"],
    ["肉売り場", "にくうりば"],
    ["魚売り場", "さかなうりば"],
    ["素手", "すで"],
    ["素敵", "すてき"],
    ["素早い", "すばやい"],
    ["素早", "すばや"],
    ["素材", "そざい"],
    ["絵本棚", "えほんだな"],
    ["絶好", "ぜっこう"],
    ["網目", "あみめ"],
    ["缶詰", "かんづめ"],
    ["美味しい", "おいしい"],
    ["美味", "おい"],
    ["羽板", "はごいた"],
    ["習性", "しゅうせい"],
    ["背骨", "せぼね"],
    ["自然光", "しぜんこう"],
    ["自然災害", "しぜんさいがい"],
    ["色分け", "いろわけ"],
    ["色素", "しきそ"],
    ["花序", "かじょ"],
    ["苗字", "みょうじ"],
    ["草花", "くさばな"],
    ["菌糸", "きんし"],
    ["葉物", "はもの"],
    ["蒸散", "じょうさん"],
    ["衛生的", "えいせいてき"],
    ["製造", "せいぞう"],
    ["見下ろし", "みおろし"],
    ["見下ろ", "みおろ"],
    ["見分け", "みわけ"],
    ["見守り", "みまもり"],
    ["見守", "みまも"],
    ["見慣れ", "みなれ"],
    ["見晴らし", "みはらし"],
    ["見比べ", "みくらべ"],
    ["見渡し", "みわたし"],
    ["見渡", "みわた"],
    ["見通し", "みとおし"],
    ["親子", "おやこ"],
    ["親指", "おやゆび"],
    ["親鳥", "おやどり"],
    ["観察園", "かんさつえん"],
    ["観察日", "かんさつび"],
    ["角運動", "かくうんどう"],
    ["調節", "ちょうせつ"],
    ["調理用", "ちょうりよう"],
    ["豆腐店", "とうふてん"],
    ["買い物袋", "かいものぶくろ"],
    ["起床", "きしょう"],
    ["足元", "あしもと"],
    ["足先", "あしさき"],
    ["足音", "あしおと"],
    ["転落", "てんらく"],
    ["通話", "つうわ"],
    ["連動", "れんどう"],
    ["週末", "しゅうまつ"],
    ["過去", "かこ"],
    ["部屋", "へや"],
    ["部分", "ぶぶん"],
    ["酸性", "さんせい"],
    ["重力", "じゅうりょく"],
    ["野菜洗い", "やさいあらい"],
    ["長持ち", "ながもち"],
    ["開封", "かいふう"],
    ["開閉", "かいへい"],
    ["防御", "ぼうぎょ"],
    ["防災情報", "ぼうさいじょうほう"],
    ["防災拠点", "ぼうさいきょてん"],
    ["集積", "しゅうせき"],
    ["電話線", "でんわせん"],
    ["音声", "おんせい"],
    ["頭状", "とうじょう"],
    ["風上", "かざかみ"],
    ["風下", "かざしも"],
    ["風圧", "ふうあつ"],
    ["風船", "ふうせん"],
    ["風通し", "かぜとおし"],
    ["飛行", "ひこう"],
    ["食材洗い", "しょくざいあらい"],
    ["首輪", "くびわ"],
    ["駅名", "えきめい"],
    ["高温", "こうおん"],
    ["高速", "こうそく"],
    ["黒板消し", "こくばんけし"],
    ["歩行者用", "ほこうしゃよう"],
    ["防災無線", "ぼうさいむせん"],
    // ---- Audit fixes: compounds & okurigana disambiguation ----
    ["日向ぼっこ", "ひなたぼっこ"],
    ["日向", "ひなた"],
    ["向かい", "むかい"],
    ["向いて", "むいて"],
    ["向く", "むく"],
    ["向け", "むけ"],
    ["衛生面", "えいせいめん"],
    ["地面", "じめん"],
    ["表面", "ひょうめん"],
    ["正面", "しょうめん"],
    ["画面", "がめん"],
    ["面白そう", "おもしろそう"],
    ["面白い", "おもしろい"],
    ["面白", "おもしろ"],
    ["面", "めん"],
    ["大活躍", "だいかつやく"],
    ["活躍", "かつやく"],
    ["活きる", "いきる"],
    ["活かす", "いかす"],
    ["活かし", "いかし"],
    ["活気", "かっき"],
    ["家電", "かでん"],
    ["本物", "ほんもの"],
    ["お金", "おかね"],
    ["お小遣い", "おこづかい"],
    ["早起き", "はやおき"],
    ["解き明かす", "ときあかす"],
    ["解き明かそう", "ときあかそう"],
    ["明かす", "あかす"],
    ["明かそう", "あかそう"],
    ["光り", "ひかり"],
    ["光る", "ひかる"],
    ["光って", "ひかって"],
    ["組み合", "くみあ"],
    ["組み立", "くみた"],
    ["組み込", "くみこ"],
    ["組み", "くみ"],
    ["話し", "はなし"],
    ["話して", "はなして"],
    ["話せる", "はなせる"],
    ["話そう", "はなそう"],
    ["足して", "たして"],
    ["足す", "たす"],
    ["足し", "たし"],
    ["上がる", "あがる"],
    ["上がり", "あがり"],
    ["上げる", "あげる"],
    ["上げて", "あげて"],
    ["見上げ", "みあげ"],
    ["下ろす", "おろす"],
    ["下ろし", "おろし"],
    ["下りる", "おりる"],
    ["下りて", "おりて"],
    // ---- Long & 4+ char compounds ----
    ["防災行政無線", "ぼうさいぎょうせいむせん"],
    ["生活習慣", "せいかつしゅうかん"],
    ["生活科室", "せいかつかしつ"],
    ["生活の知恵", "せいかつのちえ"],
    ["暮らしの知恵", "くらしのちえ"],
    ["生活クイズ", "せいかつクイズ"],
    ["生活科", "せいかつか"],
    ["生活", "せいかつ"],
    ["学校探検", "がっこうたんけん"],
    ["町探検", "まちたんけん"],
    ["まち探検", "まちたんけん"],
    ["小学校", "しょうがっこう"],
    ["図書委員", "としょいいん"],
    ["図書コーナー", "としょコーナー"],
    ["図書館", "としょかん"],
    ["養護教諭", "ようごきょうゆ"],
    ["保健室", "ほけんしつ"],
    ["理科室", "りかしつ"],
    ["音楽室", "おんがくしつ"],
    ["昇降口", "しょうこうぐち"],
    ["教室", "きょうしつ"],
    ["校舎", "こうしゃ"],
    ["校庭", "こうてい"],
    ["校歌", "こうか"],
    ["体育館", "たいいくかん"],
    ["下駄箱", "げたばこ"],
    ["上履き", "うわばき"],
    ["傘立て", "かさたて"],
    ["手洗い場", "てあらいば"],
    ["手洗い", "てあらい"],
    ["水道", "すいどう"],
    ["水飲み場", "みずのみば"],
    ["給食配膳台", "きゅうしょくはいぜんだい"],
    ["給食当番", "きゅうしょくとうばん"],
    ["給食", "きゅうしょく"],
    ["食缶", "しょっかん"],
    ["献立", "こんだて"],
    ["図工作品", "ずこうさくひん"],
    ["避難経路図", "ひなんけいろず"],
    ["避難場所", "ひなんばしょ"],
    ["避難訓練", "ひなんくんれん"],
    ["避難", "ひなん"],
    ["非常口", "ひじょうぐち"],
    ["消火栓", "しょうかせん"],
    ["消火器", "しょうかき"],
    ["初期消火", "しょきしょうか"],
    ["消防署", "しょうぼうしょ"],
    ["消防士", "しょうぼうし"],
    ["消防車", "しょうぼうしゃ"],
    ["防火服", "ぼうかふく"],
    ["救急箱", "きゅうきゅうばこ"],
    ["救急車", "きゅうきゅうしゃ"],
    ["救命装置", "きゅうめいそうち"],
    ["救急", "きゅうきゅう"],
    ["医療機器", "いりょうきき"],
    ["緊急車両", "きんきゅうしゃりょう"],
    ["緊急通報", "きんきゅうつうほう"],
    ["緊急", "きんきゅう"],
    ["顕微鏡", "けんびきょう"],
    ["接眼レンズ", "せつがんレンズ"],
    ["対物レンズ", "たいぶつレンズ"],
    ["地球儀", "ちきゅうぎ"],
    ["身長計", "しんちょうけい"],
    ["体重計", "たいじゅうけい"],
    ["視力検査表", "しりょくけんさひょう"],
    ["視力", "しりょく"],
    ["身体測定", "しんたいそくてい"],
    ["百葉箱", "ひゃくようばこ"],
    ["風見鶏", "かざみどり"],
    ["点字ブロック", "てんじブロック"],
    ["点字案内板", "てんじあんないばん"],
    ["点字", "てんじ"],
    ["横断歩道", "おうだんほどう"],
    ["歩行者用信号", "ほこうしゃようしんごう"],
    ["歩行者", "ほこうしゃ"],
    ["押しボタン", "おしボタン"],
    ["信号機", "しんごうき"],
    ["交通安全", "こうつうあんぜん"],
    ["右側通行", "みぎがわつうこう"],
    ["左側通行", "ひだりがわつうこう"],
    ["対向車", "たいこうしゃ"],
    ["自転車", "じてんしゃ"],
    ["駐輪場", "ちゅうりんじょう"],
    ["自動車", "じどうしゃ"],
    ["電車", "でんしゃ"],
    ["駅員", "えきいん"],
    ["駅前", "えきまえ"],
    ["線路", "せんろ"],
    ["車輪", "しゃりん"],
    ["車両", "しゃりょう"],
    ["時刻表", "じこくひょう"],
    ["路線図", "ろせんず"],
    ["発車", "はっしゃ"],
    ["発着", "はっちゃく"],
    ["乗換", "のりかえ"],
    ["乗り換え", "のりかえ"],
    ["乗り降り", "のりおり"],
    ["運転手", "うんてんしゅ"],
    ["安全運転", "あんぜんうんてん"],
    ["公衆電話", "こうしゅうでんわ"],
    ["公衆トイレ", "こうしゅうトイレ"],
    ["多目的トイレ", "たもくてきトイレ"],
    ["公共施設", "こうきょうしせつ"],
    ["自動販売機", "じどうはんばいき"],
    ["販売", "はんばい"],
    ["商店街", "しょうてんがい"],
    ["住宅街", "じゅうたくがい"],
    ["中央広場", "ちゅうおうひろば"],
    ["公園", "こうえん"],
    ["川辺", "かわべ"],
    ["河川", "かせん"],
    ["水門", "すいもん"],
    ["水位表示", "すいいひょうじ"],
    ["水位", "すいい"],
    ["治水", "ちすい"],
    ["水害", "すいがい"],
    ["増水", "ぞうすい"],
    ["下水道", "げすいどう"],
    ["排水管", "はいすいかん"],
    ["生活排水", "せいかつはいすい"],
    ["雨水ます", "うすいます"],
    ["雨水", "あまみず"],
    ["太陽光パネル", "たいようこうパネル"],
    ["再生可能", "さいせいかのう"],
    ["二酸化炭素", "にさんかたんそ"],
    ["発電所", "はつでんしょ"],
    ["発電", "はつでん"],
    ["変圧器", "へんあつき"],
    ["電柱", "でんちゅう"],
    ["電線", "でんせん"],
    ["電圧", "でんあつ"],
    ["感電", "かんでん"],
    ["導線", "どうせん"],
    ["断線", "だんせん"],
    ["停電", "ていでん"],
    ["節電", "せつでん"],
    ["節水", "せっすい"],
    ["節約", "せつやく"],
    ["省エネ", "しょうエネ"],
    ["防犯灯", "ぼうはんとう"],
    ["街灯", "がいとう"],
    ["防災掲示板", "ぼうさいけいじばん"],
    ["防災", "ぼうさい"],
    ["掲示板", "けいじばん"],
    ["記念碑", "きねんひ"],
    ["石碑", "せきひ"],
    ["銅像", "どうぞう"],
    ["噴水", "ふんすい"],
    ["時計台", "とけいだい"],
    ["日時計", "ひどけい"],
    ["壁時計", "かべどけい"],
    ["方位じしん", "ほういじしん"],
    ["方角", "ほうがく"],
    ["東西南北", "とうざいなんぼく"],
    ["北東", "ほくとう"],
    ["北西", "ほくせい"],
    ["南東", "なんとう"],
    ["南西", "なんせい"],
    ["返却ポスト", "へんきゃくポスト"],
    ["郵便ポスト", "ゆうびんポスト"],
    ["郵便番号", "ゆうびんばんごう"],
    ["郵便配達", "ゆうびんはいたつ"],
    ["郵便", "ゆうびん"],
    ["宅配トラック", "たくはいトラック"],
    ["宅配ボックス", "たくはいボックス"],
    ["ご不在連絡票", "ごふざいれんらくひょう"],
    ["不在票", "ふざいひょう"],
    ["不在", "ふざい"],
    ["配達", "はいたつ"],
    ["荷物", "にもつ"],
    ["手紙", "てがみ"],
    ["仕分け", "しわけ"],
    ["集荷", "しゅうか"],
    ["表札", "ひょうさつ"],
    ["住所", "じゅうしょ"],
    ["食品表示", "しょくひんひょうじ"],
    ["消費期限", "しょうひきげん"],
    ["賞味期限", "しょうみきげん"],
    ["製造年月日", "せいぞうねんがっぴ"],
    ["原材料名", "げんざいりょうめい"],
    ["原材料", "げんざいりょう"],
    ["内容量", "ないようりょう"],
    ["保存方法", "ほぞんほうほう"],
    ["要冷蔵", "ようれいぞう"],
    ["要加熱", "ようかねつ"],
    ["常温", "じょうおん"],
    ["冷凍室", "れいとうしつ"],
    ["冷蔵室", "れいぞうしつ"],
    ["冷蔵庫", "れいぞうこ"],
    ["野菜室", "やさいしつ"],
    ["冷蔵", "れいぞう"],
    ["冷凍", "れいとう"],
    ["産地", "さんち"],
    ["国産", "こくさん"],
    ["地元農家", "じもとのうか"],
    ["地元", "じもと"],
    ["農家", "のうか"],
    ["食品ロス", "しょくひんロス"],
    ["食品トレイ", "しょくひんトレイ"],
    ["回収箱", "かいしゅうばこ"],
    ["特別回収", "とくべつかいしゅう"],
    ["回収", "かいしゅう"],
    ["ごみ収集車", "ごみしゅうしゅうしゃ"],
    ["ごみ集積所", "ごみしゅうせきじょ"],
    ["分別看板", "ぶんべつかんばん"],
    ["分別", "ぶんべつ"],
    ["資源ごみ", "しげんごみ"],
    ["燃えるごみ", "もえるごみ"],
    ["燃えるゴミ", "もえるゴミ"],
    ["資源ゴミ", "しげんゴミ"],
    ["乾電池", "かんでんち"],
    ["生ごみ", "なまごみ"],
    ["空き缶", "あきかん"],
    ["古紙", "こし"],
    ["紙類", "かみるい"],
    ["紙パック", "かみパック"],
    ["新聞紙", "しんぶんし"],
    ["段ボール", "だんボール"],
    ["再利用", "さいりよう"],
    ["資源", "しげん"],
    ["環境", "かんきょう"],
    ["地球", "ちきゅう"],
    ["自然", "しぜん"],
    ["生き物図鑑", "いきものずかん"],
    ["植物図鑑", "しょくぶつずかん"],
    ["不思議図鑑", "ふしぎずかん"],
    ["生き物", "いきもの"],
    ["生きもの", "いきもの"],
    ["植物", "しょくぶつ"],
    ["動物", "どうぶつ"],
    ["昆虫", "こんちゅう"],
    ["幼虫", "ようちゅう"],
    ["益虫", "えきちゅう"],
    ["野鳥", "やちょう"],
    ["渡り鳥", "わたりどり"],
    ["水草", "みずくさ"],
    ["水かき", "みずかき"],
    ["落葉樹", "らくようじゅ"],
    ["街路樹", "がいろじゅ"],
    ["腐葉土", "ふようど"],
    ["光合成", "こうごうせい"],
    ["水耕栽培", "すいこうさいばい"],
    ["球根", "きゅうこん"],
    ["花壇", "かだん"],
    ["植木鉢", "うえきばち"],
    ["鉢植え", "はちうえ"],
    ["落ち葉", "おちば"],
    ["木の実", "きのみ"],
    ["樹液", "じゅえき"],
    ["花粉", "かふん"],
    ["栄養", "えいよう"],
    ["酸素", "さんそ"],
    ["温度", "おんど"],
    ["気温", "きおん"],
    ["湿度", "しつど"],
    ["表面張力", "ひょうめんちょうりょく"],
    ["空気", "くうき"],
    ["太陽", "たいよう"],
    ["直射日光", "ちょくしゃにっこう"],
    ["日光", "にっこう"],
    ["季節", "きせつ"],
    ["天気予報", "てんきよほう"],
    ["天気", "てんき"],
    ["晴", "は"],
    ["曇", "くも"],
    ["雨", "あめ"],
    ["雪", "ゆき"],
    ["台風", "たいふう"],
    ["地震", "じしん"],
    ["火事", "かじ"],
    ["火災", "かさい"],
    ["発火", "はっか"],
    ["洗濯機", "せんたくき"],
    ["洗濯表示", "せんたくひょうじ"],
    ["洗濯物", "せんたくもの"],
    ["洗濯", "せんたく"],
    ["掃除道具入れ", "そうじどうぐいれ"],
    ["掃除機", "そうじき"],
    ["掃除", "そうじ"],
    ["整理棚", "せいりだな"],
    ["片付け", "かたづけ"],
    ["片づけ", "かたづけ"],
    ["後片付け", "あとかたづけ"],
    ["台所", "だいどころ"],
    ["洗面所", "せんめんじょ"],
    ["食器棚", "しょっきだな"],
    ["子ども部屋", "こどもべや"],
    ["寝室", "しんしつ"],
    ["玄関", "げんかん"],
    ["廊下", "ろうか"],
    ["食卓", "しょくたく"],
    ["食器", "しょっき"],
    ["流し台", "ながしだい"],
    ["調理", "ちょうり"],
    ["料理", "りょうり"],
    ["盛り付け", "もりつけ"],
    ["夕ごはん", "ゆうごはん"],
    ["朝ごはん", "あさごはん"],
    ["お昼ごはん", "おひるごはん"],
    ["晩ごはん", "ばんごはん"],
    ["お味噌汁", "おみそしる"],
    ["おみそ汁", "おみそしる"],
    ["野菜", "やさい"],
    ["果物", "くだもの"],
    ["鶏肉", "とりにく"],
    ["牛肉", "ぎゅうにく"],
    ["お肉", "おにく"],
    ["お魚", "おさかな"],
    ["お米", "おこめ"],
    ["豆腐", "とうふ"],
    ["牛乳", "ぎゅうにゅう"],
    ["生乳", "せいにゅう"],
    ["砂糖", "さとう"],
    ["塩", "しお"],
    ["水あめ", "みずあめ"],
    ["果汁", "かじゅう"],
    ["香料", "こうりょう"],
    ["凝固剤", "ぎょうこざい"],
    ["大豆", "だいず"],
    ["流水", "りゅうすい"],
    ["包丁", "ほうちょう"],
    ["まな板", "まないた"],
    ["猫の手", "ねこのて"],
    ["清潔", "せいけつ"],
    ["衛生", "えいせい"],
    ["健康", "けんこう"],
    ["睡眠", "すいみん"],
    ["着替え", "きがえ"],
    ["服装", "ふくそう"],
    ["洗顔", "せんがん"],
    ["歯みがき", "はみがき"],
    ["持ち物", "もちもの"],
    ["忘れ物", "わすれもの"],
    ["連絡帳", "れんらくちょう"],
    ["水筒", "すいとう"],
    ["名札", "なふだ"],
    ["帽子", "ぼうし"],
    ["靴", "くつ"],
    ["お買い物", "おかいもの"],
    ["買い物", "かいもの"],
    ["予算", "よさん"],
    ["合計", "ごうけい"],
    ["金額", "きんがく"],
    ["値段", "ねだん"],
    ["支払い", "しはらい"],
    ["お支払い", "おしはらい"],
    ["おつり", "おつり"],
    ["お釣り", "おつり"],
    ["特大", "とくだい"],
    ["特選", "とくせん"],
    ["大袋", "おおぶくろ"],
    ["小袋", "こぶくろ"],
    ["新鮮", "しんせん"],
    ["店内", "てんない"],
    ["店員", "てんいん"],
    ["売り場", "うりば"],
    ["お店", "おみせ"],
    ["パン屋", "パンや"],
    ["八百屋", "やおや"],
    ["焼きたて", "やきたて"],
    ["できたて", "できたて"],
    ["冒険日誌", "ぼうけんにっし"],
    ["日誌", "にっし"],
    ["発見ノート", "はっけんノート"],
    ["発見", "はっけん"],
    ["探検", "たんけん"],
    ["体験", "たいけん"],
    ["お仕事", "おしごと"],
    ["仕事", "しごと"],
    ["職業", "しょくぎょう"],
    ["おまわりさん", "おまわりさん"],
    ["警察官", "けいさつかん"],
    ["警察署", "けいさつしょ"],
    ["交番", "こうばん"],
    ["迷子", "まいご"],
    ["落とし物", "おとしもの"],
    ["落としもの", "おとしもの"],
    ["落し物", "おとしもの"],
    ["道案内", "みちあんない"],
    ["案内板", "あんないばん"],
    ["案内", "あんない"],
    ["確認", "かくにん"],
    ["安全", "あんぜん"],
    ["危険", "きけん"],
    ["注意", "ちゅうい"],
    ["大切", "たいせつ"],
    ["準備", "じゅんび"],
    ["観察", "かんさつ"],
    ["記録", "きろく"],
    ["順番", "じゅんばん"],
    ["出発", "しゅっぱつ"],
    ["到着", "とうちゃく"],
    ["交代", "こうたい"],
    ["選択", "せんたく"],
    ["選択肢", "せんたくし"],
    ["挑戦", "ちょうせん"],
    ["説明", "せつめい"],
    ["正解", "せいかい"],
    ["問題", "もんだい"],
    ["理由", "りゆう"],
    ["特徴", "とくちょう"],
    ["秘密", "ひみつ"],
    ["歴史", "れきし"],
    ["古地図", "こちず"],
    ["地図記号", "ちずきごう"],
    ["地図", "ちず"],
    ["成長", "せいちょう"],
    ["協力", "きょうりょく"],
    ["感謝", "かんしゃ"],
    ["工夫", "くふう"],
    ["約束", "やくそく"],
    ["習慣", "しゅうかん"],
    ["段取り", "だんどり"],
    ["時間", "じかん"],
    ["時刻", "じこく"],
    ["時計", "とけい"],
    ["午前", "ごぜん"],
    ["午後", "ごご"],
    ["夕方", "ゆうがた"],
    ["昼休み", "ひるやすみ"],
    ["休み時間", "やすみじかん"],
    ["朝", "あさ"],
    ["昼", "ひる"],
    ["夜", "よる"],
    ["春", "はる"],
    ["夏", "なつ"],
    ["秋", "あき"],
    ["冬", "ふゆ"],
    ["場所", "ばしょ"],
    ["地域", "ちいき"],
    ["社会", "しゃかい"],
    ["家庭生活", "かていせいかつ"],
    ["家庭", "かてい"],
    ["食生活", "しょくせいかつ"],
    ["衣生活", "いせいかつ"],
    ["住生活", "じゅうせいかつ"],
    ["自分", "じぶん"],
    ["家族", "かぞく"],
    ["友だち", "ともだち"],
    ["友達", "ともだち"],
    ["仲間", "なかま"],
    ["人間", "にんげん"],
    ["大人", "おとな"],
    ["子ども", "こども"],
    ["小学生", "しょうがくせい"],
    ["1年生", "1ねんせい"],
    ["2年生", "2ねんせい"],
    ["6年間", "6ねんかん"],
    ["学年", "がくねん"],
    ["全員", "ぜんいん"],
    ["全体", "ぜんたい"],
    ["得意分野", "とくいぶんや"],
    ["得意", "とくい"],
    ["行動派", "こうどうは"],
    ["研究好き", "けんきゅうずき"],
    ["交流好き", "こうりゅうずき"],
    ["自然好き", "しぜんずき"],
    ["生活好き", "せいかつずき"],
    ["探検好き", "たんけんずき"],
    ["探検隊", "たんけんたい"],
    ["探検家", "たんけんか"],
    ["名案内人", "めいあんないにん"],
    ["探求者", "たんきゅうしゃ"],
    ["博士", "はかせ"],
    ["名人", "めいじん"],
    ["マスター", "マスター"],
    ["コンプリート", "コンプリート"],
    ["バッジ", "バッジ"],
    ["全体マップ", "ぜんたいマップ"],
    ["町・くらし", "まち・くらし"],
    ["暮らし", "くらし"],
    ["図鑑", "ずかん"],
    ["不思議", "ふしぎ"],
    ["毎日", "まいにち"],
    ["今日", "きょう"],
    ["明日", "あした"],
    ["今夜", "こんや"],
    ["今年", "ことし"],
    ["去年", "きょねん"],
    ["来年", "らいねん"],
    ["昔", "むかし"],
    ["未来", "みらい"],
    ["現在地", "げんざいち"],
    ["最初", "さいしょ"],
    ["最後", "さいご"],
    ["全部", "ぜんぶ"],
    ["全体", "ぜんたい"],
    ["すべて", "すべて"],
    ["以上", "いじょう"],
    ["以内", "いない"],
    ["以下", "いか"],
    ["以外", "いがい"],
    ["一緒", "いっしょ"],
    ["一番", "いちばん"],
    ["一歩", "いっぽ"],
    ["一列", "いちれつ"],
    ["一目", "ひとめ"],
    ["ひと目", "ひとめ"],
    ["一人", "ひとり"],
    ["二人", "ふたり"],
    ["6人", "ろくにん"],
    ["5人", "ごにん"],
    ["3つ", "みっつ"],
    ["4つ", "よっつ"],
    ["2つ", "ふたつ"],
    ["1つ", "ひとつ"],
    ["ひとつ", "ひとつ"],
    ["1個", "1こ"],
    ["1丁", "1ちょう"],
    ["1枚", "1まい"],
    ["1本", "1ぽん"],
    ["1回", "1かい"],
    ["3回", "3かい"],
    ["1点", "1てん"],
    ["2点", "2てん"],
    ["3点", "3てん"],
    ["4点", "4てん"],
    ["何分", "なんぷん"],
    ["何倍", "なんばい"],
    ["何年", "なんねん"],
    ["何百", "なんびゃく"],
    ["何千", "なんぜん"],
    ["何万", "なんまん"],
    // ---- Common 2-3 char words from discoveries/quizzes/minigames ----
    ["木もれ日", "こもれび"],
    ["木かげ", "こかげ"],
    ["木陰", "こかげ"],
    ["木琴", "もっきん"],
    ["木製", "もくせい"],
    ["木の橋", "きのはし"],
    ["橋脚", "きょうきゃく"],
    ["川面", "かわも"],
    ["川底", "かわぞこ"],
    ["上流", "じょうりゅう"],
    ["下流", "かりゅう"],
    ["河原", "かわら"],
    ["北岸", "ほくがん"],
    ["両岸", "りょうがん"],
    ["向こう岸", "むこうぎし"],
    ["水面", "みなも"],
    ["水底", "みなぞこ"],
    ["水しぶき", "みずしぶき"],
    ["波紋", "はもん"],
    ["同心円", "どうしんえん"],
    ["湧き水", "わきみず"],
    ["水運", "すいうん"],
    ["水切り", "みずきり"],
    ["水やり", "みずやり"],
    ["水道管", "すいどうかん"],
    ["水上", "すいじょう"],
    ["浅瀬", "あさせ"],
    ["淡水", "たんすい"],
    ["海水", "かいすい"],
    ["砂場", "すなば"],
    ["芝生", "しばふ"],
    ["遊具", "ゆうぐ"],
    ["鉄棒", "てつぼう"],
    ["逆上がり", "さかあがり"],
    ["回転", "かいてん"],
    ["重心", "じゅうしん"],
    ["振り子", "ふりこ"],
    ["運動", "うんどう"],
    ["鬼ごっこ", "おにごっこ"],
    ["登下校", "とうげこう"],
    ["登校", "とうこう"],
    ["下校", "げこう"],
    ["通学路", "つうがくろ"],
    ["通学", "つうがく"],
    ["通勤", "つうきん"],
    ["遠足", "えんそく"],
    ["入学式", "にゅうがくしき"],
    ["卒業生", "そつぎょうせい"],
    ["在校生", "ざいこうせい"],
    ["先生", "せんせい"],
    ["日直", "にっちょく"],
    ["授業", "じゅぎょう"],
    ["調べ学習", "しらべがくしゅう"],
    ["発表", "はっぴょう"],
    ["黒板", "こくばん"],
    ["教科書", "きょうかしょ"],
    ["筆箱", "ふでばこ"],
    ["定規", "じょうぎ"],
    ["本棚", "ほんだな"],
    ["絵本", "えほん"],
    ["物語", "ものがたり"],
    ["背表紙", "せびょうし"],
    ["紙芝居", "かみしばい"],
    ["読書", "どくしょ"],
    ["司書", "ししょ"],
    ["文庫", "ぶんこ"],
    ["分類", "ぶんるい"],
    ["番号", "ばんごう"],
    ["日本十進分類法", "にほんじっしんぶんるいほう"],
    ["日本", "にほん"],
    ["世界", "せかい"],
    ["伝統行事", "でんとうぎょうじ"],
    ["伝統的", "でんとうてき"],
    ["お祭り", "おまつり"],
    ["神社", "じんじゃ"],
    ["お社", "おやしろ"],
    ["守り神", "まもりがみ"],
    ["開拓者", "かいたくしゃ"],
    ["先人", "せんじん"],
    ["地域", "ちいき"],
    ["ご近所", "ごきんじょ"],
    ["近所", "きんじょ"],
    ["住民", "じゅうみん"],
    ["お年寄り", "おとしより"],
    ["車いす", "くるまいす"],
    ["福祉", "ふくし"],
    ["段差", "だんさ"],
    ["通路", "つうろ"],
    ["道しるべ", "みちしるべ"],
    ["目印", "めじるし"],
    ["目じるし", "めじるし"],
    ["看板", "かんばん"],
    ["標識", "ひょうしき"],
    ["合言葉", "あいことば"],
    ["合図", "あいず"],
    ["文字盤", "もじばん"],
    ["文字", "もじ"],
    ["数字", "すうじ"],
    ["記号", "きごう"],
    ["模様", "もよう"],
    ["水玉", "みずたま"],
    ["羽根", "はね"],
    ["羽音", "はおと"],
    ["尾羽", "おばね"],
    ["前羽", "まえばね"],
    ["後ろ羽", "うしろばね"],
    ["触角", "しょっかく"],
    ["大あご", "おおあご"],
    ["複眼", "ふくがん"],
    ["外骨格", "がいこっかく"],
    ["殻斗", "かくと"],
    ["葉脈", "ようみゃく"],
    ["花びら", "はなびら"],
    ["花芽", "はなめ"],
    ["双葉", "ふたば"],
    ["若葉", "わかば"],
    ["紅葉", "こうよう"],
    ["産毛", "うぶげ"],
    ["果樹", "かじゅ"],
    ["豊作", "ほうさく"],
    ["収穫", "しゅうかく"],
    ["精米", "せいまい"],
    ["田んぼ", "たんぼ"],
    ["畑", "はたけ"],
    ["稲", "いね"],
    ["種", "たね"],
    ["苗", "なえ"],
    ["根っこ", "ねっこ"],
    ["幹", "みき"],
    ["枝", "えだ"],
    ["茎", "くき"],
    ["つる", "つる"],
    ["綿毛", "わたげ"],
    ["秋桜", "あきざくら"],
    ["桜", "さくら"],
    ["柿", "かき"],
    ["栗", "くり"],
    ["松", "まつ"],
    ["竹", "たけ"],
    ["杉", "すぎ"],
    ["天道虫", "てんとうむし"],
    ["三毛猫", "みけねこ"],
    ["回遊魚", "かいゆうぎょ"],
    ["甲殻類", "こうかくるい"],
    ["目高", "めだか"],
    ["香魚", "こうぎょ"],
    ["天敵", "てんてき"],
    ["菌類", "きんるい"],
    ["分解者", "ぶんかいしゃ"],
    ["微生物", "びせいぶつ"],
    ["酵母", "こうぼ"],
    ["発酵", "はっこう"],
    ["炭酸ガス", "たんさんガス"],
    ["気泡", "きほう"],
    ["食感", "しょっかん"],
    ["主食", "しゅしょく"],
    ["主菜", "しゅさい"],
    ["副菜", "ふくさい"],
    ["加熱", "かねつ"],
    ["おなべ", "おなべ"],
    ["おたま", "おたま"],
    ["ふきん", "ふきん"],
    ["雑巾", "ぞうきん"],
    ["窓ふき", "まどふき"],
    ["窓ガラス", "まどガラス"],
    ["換気口", "かんきこう"],
    ["換気", "かんき"],
    ["採光", "さいこう"],
    ["天窓", "てんまど"],
    ["軒下", "のきした"],
    ["軒先", "のきさき"],
    ["屋根", "やね"],
    ["天井", "てんじょう"],
    ["壁", "かべ"],
    ["床", "ゆか"],
    ["階段", "かいだん"],
    ["玄関先", "げんかんさき"],
    ["建物", "たてもの"],
    ["施設", "しせつ"],
    ["設備", "せつび"],
    ["道具", "どうぐ"],
    ["機械", "きかい"],
    ["装置", "そうち"],
    ["構造", "こうぞう"],
    ["仕組み", "しくみ"],
    ["しくみ", "しくみ"],
    ["現象", "げんしょう"],
    ["屈折", "くっせつ"],
    ["反射", "はんしゃ"],
    ["散乱", "さんらん"],
    ["凸面鏡", "とつめんきょう"],
    ["平面", "へいめん"],
    ["立体", "りったい"],
    ["角度", "かくど"],
    ["距離", "きょり"],
    ["方向", "ほうこう"],
    ["位置", "いち"],
    ["高さ", "たかさ"],
    ["長さ", "ながさ"],
    ["重さ", "おもさ"],
    ["速さ", "はやさ"],
    ["大きさ", "おおきさ"],
    ["面積", "めんせき"],
    ["振動", "しんどう"],
    ["共鳴管", "きょうめいかん"],
    ["音色", "ねいろ"],
    ["音量", "おんりょう"],
    ["大音量", "だいおんりょう"],
    ["合奏", "がっそう"],
    ["鍵盤", "けんばん"],
    ["弦", "げん"],
    ["拍子", "ひょうし"],
    ["手拍子", "てびょうし"],
    ["鳴き声", "なきごえ"],
    ["さえずり", "さえずり"],
    ["話し合い", "はなしあい"],
    ["相談", "そうだん"],
    ["お願い", "おねがい"],
    ["お礼", "おれい"],
    ["お祝い", "おいわい"],
    ["挨拶", "あいさつ"],
    ["笑顔", "えがお"],
    ["親切", "しんせつ"],
    ["優しい", "やさしい"],
    ["思いやり", "おもいやり"],
    ["助け合い", "たすけあい"],
    ["手伝い", "てつだい"],
    ["お手伝い", "おてつだい"],
    ["気配り", "きくばり"],
    ["注意", "ちゅうい"],
    ["警戒", "けいかい"],
    ["見守り", "みまもり"],
    ["見張り", "みはり"],
    ["保護", "ほご"],
    ["安心", "あんしん"],
    ["快適", "かいてき"],
    ["便利", "べんり"],
    ["平和", "へいわ"],
    ["幸せ", "しあわせ"],
    ["元気", "げんき"],
    ["愛情", "あいじょう"],
    ["思い出", "おもいで"],
    ["記憶", "きおく"],
    ["約束", "やくそく"],
    ["目標", "もくひょう"],
    ["計画", "けいかく"],
    ["用意", "ようい"],
    ["整理", "せいり"],
    ["整頓", "せいとん"],
    ["収納", "しゅうのう"],
    ["保管", "ほかん"],
    ["点検", "てんけん"],
    ["整備", "せいび"],
    ["修理", "しゅうり"],
    ["調査", "ちょうさ"],
    ["研究", "けんきゅう"],
    ["練習", "れんしゅう"],
    ["訓練", "くんれん"],
    ["試験", "しけん"],
    ["測定", "そくてい"],
    ["計算", "けいさん"],
    ["暗算", "あんざん"],
    ["比較", "ひかく"],
    ["交換", "こうかん"],
    ["共有", "きょうゆう"],
    ["参加", "さんか"],
    ["活動", "かつどう"],
    ["行動", "こうどう"],
    ["運動", "うんどう"],
    ["移動", "いどう"],
    ["通行", "つうこう"],
    ["通過", "つうか"],
    ["出動", "しゅつどう"],
    ["到着", "とうちゃく"],
    ["帰宅", "きたく"],
    ["外出", "がいしゅつ"],
    ["旅行", "りょこう"],
    ["散歩", "さんぽ"],
    ["お散歩", "おさんぽ"],
    ["お出かけ", "おでかけ"],
    ["お出掛け", "おでかけ"],
    ["待ち合わせ", "まちあわせ"],
    ["買い物", "かいもの"],
    ["販売", "はんばい"],
    ["商品", "しょうひん"],
    ["食材", "しょくざい"],
    ["材料", "ざいりょう"],
    ["食べ物", "たべもの"],
    ["飲み物", "のみもの"],
    ["お菓子", "おかし"],
    ["お弁当", "おべんとう"],
    ["お小遣い", "おこづかい"],
    ["おこづかい帳", "おこづかいちょう"],
    ["お金", "おかね"],
    ["硬貨", "こうか"],
    ["お札", "おさつ"],
    ["1,000円札", "1,000えんさつ"],
    ["500円玉", "500えんだま"],
    ["円", "えん"],
    ["種類", "しゅるい"],
    ["状態", "じょうたい"],
    ["変化", "へんか"],
    ["工夫", "くふう"],
    ["役割", "やくわり"],
    ["目的", "もくてき"],
    ["意味", "いみ"],
    ["内容", "ないよう"],
    ["情報", "じょうほう"],
    ["知識", "ちしき"],
    ["知恵", "ちえ"],
    ["方法", "ほうほう"],
    ["ルール", "ルール"],
    ["マナー", "マナー"],
    ["ポイント", "ポイント"],
    ["場面", "ばめん"],
    ["場合", "ばあい"],
    ["状況", "じょうきょう"],
    ["時代", "じだい"],
    ["地域", "ちいき"],
    ["環境", "かんきょう"],
    ["社会", "しゃかい"],
    ["暮らし", "くらし"],
    ["生活", "せいかつ"],
    ["家族", "かぞく"],
    ["両親", "りょうしん"],
    ["お母さん", "おかあさん"],
    ["お父さん", "おとうさん"],
    ["おばあちゃん", "おばあちゃん"],
    ["おじいさん", "おじいさん"],
    ["お兄さん", "おにいさん"],
    ["お姉さん", "おねえさん"],
    ["兄弟", "きょうだい"],
    ["姉妹", "しまい"],
    ["友だち", "ともだち"],
    ["名前", "なまえ"],
    ["言葉", "ことば"],
    ["声", "こえ"],
    ["音", "おと"],
    ["色", "いろ"],
    ["形", "かたち"],
    ["数", "かず"],
    ["量", "りょう"],
    ["質", "しつ"],
    ["味", "あじ"],
    ["香り", "かおり"],
    ["におい", "におい"],
    ["匂い", "におい"],
    ["手触り", "てざわり"],
    ["見た目", "みため"],
    ["姿", "すがた"],
    ["顔", "かお"],
    ["頭", "あたま"],
    ["目", "め"],
    ["耳", "みみ"],
    ["鼻", "はな"],
    ["口", "くち"],
    ["歯", "は"],
    ["首", "くび"],
    ["肩", "かた"],
    ["腕", "うで"],
    ["手", "て"],
    ["指", "ゆび"],
    ["爪", "つめ"],
    ["背中", "せなか"],
    ["おなか", "おなか"],
    ["腰", "こし"],
    ["足", "あし"],
    ["ひざ", "ひざ"],
    ["体", "からだ"],
    ["心", "こころ"],
    ["命", "いのち"],
    ["力", "ちから"],
    ["気", "き"],
    ["火", "ひ"],
    ["水", "みず"],
    ["土", "つち"],
    ["石", "いし"],
    ["岩", "いわ"],
    ["砂", "すな"],
    ["木", "き"],
    ["森", "もり"],
    ["林", "はやし"],
    ["草", "くさ"],
    ["花", "はな"],
    ["葉", "は"],
    ["実", "み"],
    ["川", "かわ"],
    ["池", "いけ"],
    ["海", "うみ"],
    ["山", "やま"],
    ["空", "そら"],
    ["雲", "くも"],
    ["星", "ほし"],
    ["風", "かぜ"],
    ["光", "ひかり"],
    ["影", "かげ"],
    ["熱", "ねつ"],
    ["町", "まち"],
    ["村", "むら"],
    ["道", "みち"],
    ["角", "かど"],
    ["端", "はし"],
    ["橋", "はし"],
    ["駅", "えき"],
    ["家", "いえ"],
    ["庭", "にわ"],
    ["門", "もん"],
    ["窓", "まど"],
    ["戸", "と"],
    ["机", "つくえ"],
    ["椅子", "いす"],
    ["棚", "たな"],
    ["箱", "はこ"],
    ["袋", "ふくろ"],
    ["缶", "かん"],
    ["瓶", "びん"],
    ["紙", "かみ"],
    ["布", "ぬの"],
    ["糸", "いと"],
    ["針", "はり"],
    ["傘", "かさ"],
    ["服", "ふく"],
    ["車", "くるま"],
    ["船", "ふね"],
    ["鳥", "とり"],
    ["魚", "さかな"],
    ["虫", "むし"],
    ["犬", "いぬ"],
    ["猫", "ねこ"],
    ["卵", "たまご"],
    ["本", "ほん"],
    ["絵", "え"],
    ["字", "じ"],
    ["文", "ぶん"],
    ["歌", "うた"],
    ["話", "はなし"],
    ["事", "こと"],
    ["物", "もの"],
    ["人", "ひと"],
    ["方", "かた"],
    ["男", "おとこ"],
    ["女", "おんな"],
    ["子", "こ"],
    ["親", "おや"],
    ["友", "とも"],
    ["敵", "てき"],
    ["神", "かみ"],
    ["王", "おう"],
    ["上", "うえ"],
    ["下", "した"],
    ["左", "ひだり"],
    ["右", "みぎ"],
    ["前", "まえ"],
    ["後ろ", "うしろ"],
    ["後", "あと"],
    ["中", "なか"],
    ["外", "そと"],
    ["内", "うち"],
    ["間", "あいだ"],
    ["横", "よこ"],
    ["縦", "たて"],
    ["隣", "となり"],
    ["奥", "おく"],
    ["側", "そば"],
    ["先", "さき"],
    ["元", "もと"],
    ["次", "つぎ"],
    ["今", "いま"],
    ["新", "あたら"],
    ["古", "ふる"],
    ["高", "たか"],
    ["低", "ひく"],
    ["長", "なが"],
    ["短", "みじか"],
    ["大", "おお"],
    ["小", "ちい"],
    ["多", "おお"],
    ["少", "すく"],
    ["広", "ひろ"],
    ["狭", "せま"],
    ["深", "ふか"],
    ["浅", "あさ"],
    ["遠", "とお"],
    ["近", "ちか"],
    ["早", "はや"],
    ["速", "はや"],
    ["遅", "おそ"],
    ["強", "つよ"],
    ["弱", "よわ"],
    ["重", "おも"],
    ["軽", "かる"],
    ["明", "あか"],
    ["暗", "くら"],
    ["温", "あたた"],
    ["暖", "あたた"],
    ["涼", "すず"],
    ["暑", "あつ"],
    ["熱", "あつ"],
    ["寒", "さむ"],
    ["冷", "つめ"],
    ["甘", "あま"],
    ["辛", "から"],
    ["白", "しろ"],
    ["黒", "くろ"],
    ["赤", "あか"],
    ["青", "あお"],
    ["黄", "き"],
    ["緑", "みどり"],
    ["茶", "ちゃ"],
    ["金", "きん"],
    ["銀", "ぎん"],
    ["丸", "まる"],
    ["正", "ただ"],
    ["良", "よ"],
    ["悪", "わる"],
    ["楽", "たの"],
    ["嬉", "うれ"],
    ["悲", "かな"],
    ["驚", "おどろ"],
    ["好", "す"],
    ["嫌", "きら"],
    ["見", "み"],
    ["聞", "き"],
    ["言", "い"],
    ["話", "はな"],
    ["読", "よ"],
    ["書", "か"],
    ["描", "か"],
    ["歩", "ある"],
    ["走", "はし"],
    ["飛", "と"],
    ["跳", "は"],
    ["泳", "およ"],
    ["登", "のぼ"],
    ["降", "お"],
    ["入", "はい"],
    ["出", "で"],
    ["立", "た"],
    ["座", "すわ"],
    ["休", "やす"],
    ["寝", "ね"],
    ["起", "お"],
    ["食", "た"],
    ["飲", "の"],
    ["作", "つく"],
    ["造", "つく"],
    ["使", "つか"],
    ["持", "も"],
    ["運", "はこ"],
    ["届", "とど"],
    ["送", "おく"],
    ["渡", "わた"],
    ["通", "とお"],
    ["乗", "の"],
    ["買", "か"],
    ["売", "う"],
    ["払", "はら"],
    ["返", "かえ"],
    ["帰", "かえ"],
    ["来", "く"],
    ["行", "い"],
    ["待", "ま"],
    ["会", "あ"],
    ["遊", "あそ"],
    ["学", "まな"],
    ["教", "おし"],
    ["知", "し"],
    ["考", "かんが"],
    ["思", "おも"],
    ["覚", "おぼ"],
    ["忘", "わす"],
    ["探", "さが"],
    ["調", "しら"],
    ["選", "えら"],
    ["決", "き"],
    ["守", "まも"],
    ["助", "たす"],
    ["救", "すく"],
    ["育", "そだ"],
    ["咲", "さ"],
    ["散", "ち"],
    ["生", "い"],
    ["死", "し"],
    ["開", "ひら"],
    ["閉", "と"],
    ["始", "はじ"],
    ["終", "お"],
    ["続", "つづ"],
    ["変", "か"],
    ["減", "へ"],
    ["増", "ふ"],
    ["洗", "あら"],
    ["拭", "ふ"],
    ["干", "ほ"],
    ["乾", "かわ"],
    ["切", "き"],
    ["貼", "は"],
    ["押", "お"],
    ["引", "ひ"],
    ["投", "な"],
    ["打", "う"],
    ["鳴", "な"],
    ["笑", "わら"],
    ["泣", "な"],
    ["怒", "おこ"],
    ["困", "こま"],
    ["迷", "まよ"],
    ["急", "いそ"],
    ["止", "と"],
    ["動", "うご"],
    ["働", "はたら"],
    ["休", "やす"],
    ["取", "と"],
    ["置", "お"],
    ["並", "なら"],
    ["集", "あつ"],
    ["分", "わ"],
    ["合", "あ"],
    ["比", "くら"],
    ["測", "はか"],
    ["数", "かぞ"],
    ["答", "こた"],
    ["問", "と"],
    ["願", "ねが"],
    ["祈", "いの"],
    ["信", "しん"],
    ["感", "かん"],
    ["映", "うつ"],
    ["写", "うつ"],
    ["光", "ひか"],
    ["照", "て"],
    ["燃", "も"],
    ["消", "け"],
    ["冷", "ひ"],
    ["温", "あたた"],
    ["暖", "あたた"],
    ["湧", "わ"],
    ["流", "なが"],
    ["浮", "う"],
    ["沈", "しず"],
    ["濡", "ぬ"],
    ["乾", "かわ"],
    ["落", "お"],
    ["拾", "ひろ"],
    ["捨", "す"],
    ["壊", "こわ"],
    ["傷", "きず"],
    ["直", "なお"],
    ["治", "なお"],
    ["防", "ふせ"],
    ["避", "さ"],
    ["逃", "に"],
    ["隠", "かく"],
    ["見", "み"],
    ["残", "のこ"],
    ["余", "あま"],
    ["足", "た"],
    ["満", "み"],
    ["空", "あ"],
    ["閉", "し"],
    ["抜", "ぬ"],
    ["差", "さ"],
    ["挿", "さ"],
    ["巻", "ま"],
    ["折", "お"],
    ["曲", "ま"],
    ["伸", "の"],
    ["縮", "ちぢ"],
    ["広", "ひろ"],
    ["狭", "せば"],
    ["高", "たか"],
    ["低", "ひく"],
    ["深", "ふか"],
    ["丸", "まる"],
    ["固", "かた"],
    ["柔", "やわ"],
    ["濃", "こ"],
    ["薄", "うす"],
    ["太", "ふと"],
    ["細", "ほそ"],
    ["荒", "あ"],
    ["静", "しず"],
    ["騒", "さわ"],
    ["賑", "にぎ"],
    ["涼", "すず"],
    ["暑", "あつ"],
    ["寒", "さむ"],
    ["痛", "いた"],
    ["疲", "つか"],
    ["眠", "ねむ"],
    ["覚", "さ"],
    ["驚", "おどろ"],
    ["喜", "よろこ"],
    ["楽", "たの"],
    ["祝", "いわ"],
    ["褒", "ほ"],
    ["許", "ゆる"],
    ["謝", "あやま"],
    ["頼", "たの"],
    ["貸", "か"],
    ["借", "か"],
    ["返", "かえ"],
    ["届", "とど"],
    ["配", "くば"],
    ["預", "あず"],
    ["貯", "た"],
    ["稼", "かせ"],
    ["使", "つか"],
    ["捨", "す"],
    ["回る", "まわる"],
    ["回り", "まわり"],
    ["回す", "まわす"],
    ["回っ", "まわっ"],
    ["回れ", "まわれ"],
    ["回路", "かいろ"],
    ["転", "ころ"],
    ["滑", "すべ"],
    ["跳", "と"],
    ["潜", "もぐ"],
    ["吸", "す"],
    ["吹", "ふ"],
    ["吐", "は"],
    ["噛", "か"],
    ["触", "さわ"],
    ["握", "にぎ"],
    ["抱", "だ"],
    ["背負", "せお"],
    ["履", "は"],
    ["脱", "ぬ"],
    ["着", "き"],
    ["被", "かぶ"],
    ["結", "むす"],
    ["解", "ほど"],
    ["編", "あ"],
    ["縫", "ぬ"],
    ["貼", "は"],
    ["塗", "ぬ"],
    ["彫", "ほ"],
    ["刻", "きざ"],
    ["焼", "や"],
    ["煮", "に"],
    ["炒", "いた"],
    ["揚", "あ"],
    ["蒸", "む"],
    ["混ぜ", "まぜ"],
    ["混", "ま"],
    ["溶", "と"],
    ["凍", "こお"],
    ["腐", "くさ"],
    ["育", "そだ"],
    ["植", "う"],
    ["咲", "さ"],
    ["枯", "か"],
    ["実", "みの"],
    ["刈", "か"],
    ["耕", "たがや"],
    ["飼", "か"],
    ["釣", "つ"],
    ["捕", "つか"],
    ["放", "はな"],
    ["飛", "と"],
    ["羽", "はね"],
    ["毛", "け"],
    ["皮", "かわ"],
    ["骨", "ほね"],
    ["血", "ち"],
    ["汗", "あせ"],
    ["涙", "なみだ"],
    ["息", "いき"],
    ["胸", "むね"],
    ["腹", "はら"],
    ["尻", "しり"],
    ["尾", "お"],
    ["角", "つの"],
    ["牙", "きば"],
    ["嘴", "くちばし"],
    ["鱗", "うろこ"],
    ["殻", "から"],
    ["巣", "す"],
    ["網", "あみ"],
    ["糸", "いと"],
    ["針", "はり"],
    ["棒", "ぼう"],
    ["板", "いた"],
    ["柱", "はしら"],
    ["屋根", "やね"],
    ["床", "ゆか"],
    ["畳", "たたみ"],
    ["壁", "かべ"],
    ["扉", "とびら"],
    ["鍵", "かぎ"],
    ["鐘", "かね"],
    ["鈴", "すず"],
    ["笛", "ふえ"],
    ["太鼓", "たいこ"],
    ["鏡", "かがみ"],
    ["写真", "しゃしん"],
    ["旗", "はた"],
    ["印", "しるし"],
    ["線", "せん"],
    ["点", "てん"],
    ["輪", "わ"],
    ["玉", "たま"],
    ["粒", "つぶ"],
    ["粉", "こな"],
    ["泡", "あわ"],
    ["煙", "けむり"],
    ["炎", "ほのお"],
    ["灰", "はい"],
    ["油", "あぶら"],
    ["薬", "くすり"],
    ["毒", "どく"],
    ["菌", "きん"],
    ["病", "やまい"],
    ["傷", "きず"],
    ["怪我", "けが"],
    ["事故", "じこ"],
    ["事件", "じけん"],
    ["災", "わざわ"],
    ["危", "あぶ"],
    ["怖", "こわ"],
    ["難", "むずか"],
    ["易", "やさ"],
    ["違", "ちが"],
    ["同", "おな"],
    ["別", "べつ"],
    ["特", "とく"],
    ["普", "ふ"],
    ["毎", "まい"],
    ["各", "かく"],
    ["全", "ぜん"],
    ["半", "はん"],
    ["倍", "ばい"],
    ["約", "やく"],
    ["程", "ほど"],
    ["位", "くらい"],
    ["番", "ばん"],
    ["号", "ごう"],
    ["第", "だい"],
    ["回", "かい"],
    ["度", "ど"],
    ["年", "ねん"],
    ["月", "つき"],
    ["日", "ひ"],
    ["週", "しゅう"],
    ["時", "とき"],
    ["分", "ふん"],
    ["秒", "びょう"],
    ["歳", "さい"],
    ["才", "さい"],
    ["円", "えん"],
    ["個", "こ"],
    ["本", "ほん"],
    ["枚", "まい"],
    ["匹", "ひき"],
    ["羽", "わ"],
    ["頭", "とう"],
    ["台", "だい"],
    ["冊", "さつ"],
    ["杯", "はい"],
    ["足", "そく"],
    ["着", "ちゃく"],
    ["階", "かい"],
    ["軒", "けん"],
    ["人", "ひと"],
    ["名", "な"],
    ["様", "さま"],
    ["君", "くん"],
    ["達", "たち"],
    ["等", "ら"],
    ["的", "てき"],
    ["性", "せい"],
    ["用", "よう"],
    ["製", "せい"],
    ["産", "さん"],
    ["式", "しき"],
    ["型", "がた"],
    ["風", "ふう"],
    ["色", "いろ"],
    ["系", "けい"],
    ["代", "だい"],
    ["町", "まち"],
    ["市", "し"],
    ["県", "けん"],
    ["国", "くに"],
    ["都", "みやこ"],
    ["区", "く"],
    ["番", "ばん"],
    ["地", "ち"],
    ["野", "の"],
    ["原", "はら"],
    ["谷", "たに"],
    ["坂", "さか"],
    ["岸", "きし"],
    ["浜", "はま"],
    ["島", "しま"],
    ["港", "みなと"],
    ["橋", "はし"],
    ["園", "えん"],
    ["館", "かん"],
    ["堂", "どう"],
    ["寺", "てら"],
    ["社", "しゃ"],
    ["宮", "みや"],
    ["城", "しろ"],
    ["塔", "とう"],
    ["院", "いん"],
    ["局", "きょく"],
    ["署", "しょ"],
    ["店", "みせ"],
    ["屋", "や"],
    ["場", "ば"],
    ["所", "しょ"],
    ["室", "しつ"],
    ["家", "いえ"],
    ["宅", "たく"],
    ["宿", "やど"],
    ["校", "こう"],
    ["科", "か"],
    ["部", "ぶ"],
    ["組", "くみ"],
    ["班", "はん"],
    ["隊", "たい"],
    ["会", "かい"],
    ["団", "だん"],
    ["員", "いん"],
    ["長", "ちょう"],
    ["者", "しゃ"],
    ["士", "し"],
    ["師", "し"],
    ["家", "か"],
    ["主", "ぬし"],
    ["客", "きゃく"],
    ["王", "おう"],
    ["姫", "ひめ"],
    ["様", "さま"],
    // ---- Extended compounds & single kanji from full codebase audit ----
    ["電気", "でんき"],
    ["電灯", "でんとう"],
    ["電池", "でんち"],
    ["電話", "でんわ"],
    ["電話番号", "でんわばんごう"],
    ["交通", "こうつう"],
    ["交互", "こうご"],
    ["交流", "こうりゅう"],
    ["交替性転向反応", "こうたいせいてんこうはんのう"],
    ["交代", "こうたい"],
    ["交番", "こうばん"],
    ["行き交う", "いきかう"],
    ["向き", "むき"],
    ["向かう", "むかう"],
    ["向かって", "むかって"],
    ["向こう", "むこう"],
    ["背中", "せなか"],
    ["背表紙", "せびょうし"],
    ["背筋", "せすじ"],
    ["背", "せ"],
    ["真っ赤", "まっか"],
    ["真っ白", "まっしろ"],
    ["真っ黒", "まっくろ"],
    ["真っ暗", "まっくら"],
    ["真ん中", "まんなか"],
    ["保存", "ほぞん"],
    ["保護", "ほご"],
    ["保つ", "たもつ"],
    ["保って", "たもって"],
    ["保た", "たもた"],
    ["商品", "しょうひん"],
    ["作品", "さくひん"],
    ["お買い得品", "おかいどくひん"],
    ["製品", "せいひん"],
    ["食品", "しょくひん"],
    ["品", "しな"],
    ["期限表示", "きげんひょうじ"],
    ["期限", "きげん"],
    ["自動", "じどう"],
    ["自然", "しぜん"],
    ["自由", "じゆう"],
    ["自転車", "じてんしゃ"],
    ["自転", "じてん"],
    ["自立", "じりつ"],
    ["自信", "じしん"],
    ["自分", "じぶん"],
    ["必要", "ひつよう"],
    ["必須", "ひっす"],
    ["必ず", "かならず"],
    ["北", "きた"],
    ["南", "みなみ"],
    ["東", "ひがし"],
    ["西", "にし"],
    ["西日", "にしび"],
    ["西側", "にしがわ"],
    ["宝物", "たからもの"],
    ["宝庫", "ほうこ"],
    ["宝石箱", "ほうせきばこ"],
    ["宝石", "ほうせき"],
    ["宝", "たから"],
    ["活動", "かつどう"],
    ["活発", "かっぱつ"],
    ["活かす", "いかす"],
    ["活か", "いか"],
    ["進む", "すすむ"],
    ["進んで", "すすんで"],
    ["進み", "すすみ"],
    ["進め", "すすめ"],
    ["豊作", "ほうさく"],
    ["豊か", "ゆたか"],
    ["本当", "ほんとう"],
    ["当たり前", "あたりまえ"],
    ["日当たり", "ひあたり"],
    ["当番", "とうばん"],
    ["当時", "とうじ"],
    ["当たる", "あたる"],
    ["当たって", "あたって"],
    ["当てる", "あてる"],
    ["当て", "あて"],
    ["波長", "はちょう"],
    ["波", "なみ"],
    ["何", "なに"],
    ["辺り", "あたり"],
    ["周辺", "しゅうへん"],
    ["水辺", "みずべ"],
    ["海辺", "うみべ"],
    ["窓辺", "まどべ"],
    ["あたり", "あたり"],
    ["理科", "りか"],
    ["理由", "りゆう"],
    ["整理", "せいり"],
    ["料理", "りょうり"],
    ["無理", "むり"],
    ["無料", "むりょう"],
    ["無線", "むせん"],
    ["無", "む"],
    ["暮らし", "くらし"],
    ["暮らす", "くらす"],
    ["暮らせ", "くらせ"],
    ["絶対", "ぜったい"],
    ["基本", "きほん"],
    ["旅", "たび"],
    ["過ぎ", "すぎ"],
    ["過ごす", "すごす"],
    ["過ごせ", "すごせ"],
    ["過ぎる", "すぎる"],
    ["要冷蔵", "ようれいぞう"],
    ["要加熱", "ようかねつ"],
    ["重要", "じゅうよう"],
    ["呼ぶ", "よぶ"],
    ["呼ばれ", "よばれ"],
    ["呼吸口", "こきゅうこう"],
    ["旬", "しゅん"],
    ["両側", "りょうがわ"],
    ["両足", "りょうあし"],
    ["両手", "りょうて"],
    ["両方", "りょうほう"],
    ["両端", "りょうはし"],
    ["両立", "りょうりつ"],
    ["2両編成", "2りょうへんせい"],
    ["段取り", "だんどり"],
    ["段", "だん"],
    ["普段", "ふだん"],
    ["移動手段", "いどうしゅだん"],
    ["虹", "にじ"],
    ["景色", "けしき"],
    ["風景", "ふうけい"],
    ["四つ葉", "よつば"],
    ["四季", "しき"],
    ["四", "よん"],
    ["張る", "はる"],
    ["張って", "はって"],
    ["引っ張る", "ひっぱる"],
    ["引っ張って", "ひっぱって"],
    ["引っ張れ", "ひっぱれ"],
    ["響く", "ひびく"],
    ["響き", "ひびき"],
    ["響かせる", "ひびかせる"],
    ["反時計回り", "はんとけいまわり"],
    ["反対", "はんたい"],
    ["反射神経", "はんしゃしんけい"],
    ["反応", "はんのう"],
    ["定位置", "ていいち"],
    ["定期点検", "ていきてんけん"],
    ["決定", "けってい"],
    ["定番", "ていばん"],
    ["汚れる", "よごれる"],
    ["汚れ", "よごれ"],
    ["美しい", "うつくしい"],
    ["美しく", "うつくしく"],
    ["美術館", "びじゅつかん"],
    ["冒険", "ぼうけん"],
    ["危険", "きけん"],
    ["住まい", "すまい"],
    ["住んで", "すんで"],
    ["住宅", "じゅうたく"],
    ["受信", "じゅしん"],
    ["受け皿", "うけざら"],
    ["受ける", "うける"],
    ["受け止め", "うけとめ"],
    ["受け付け", "うけつけ"],
    ["受け継が", "うけつが"],
    ["似て", "にて"],
    ["似た", "にた"],
    ["容器", "ようき"],
    ["飾り", "かざり"],
    ["飾ら", "かざら"],
    ["飾る", "かざる"],
    ["記録", "きろく"],
    ["記念写真", "きねんしゃしん"],
    ["記念日", "きねんび"],
    ["存在", "そんざい"],
    ["停車", "ていしゃ"],
    ["停める", "とめる"],
    ["停まって", "とまって"],
    ["停めて", "とめて"],
    ["鉄則", "てっそく"],
    ["鉄", "てつ"],
    ["災害", "さいがい"],
    ["被害", "ひがい"],
    ["有害", "ゆうがい"],
    ["行動派", "こうどうは"],
    ["立派", "りっぱ"],
    ["衣服", "いふく"],
    ["衣食住", "いしょくじゅう"],
    ["仲よく", "なかよく"],
    ["仲間", "なかま"],
    ["初夏", "しょか"],
    ["初めて", "はじめて"],
    ["最初", "さいしょ"],
    ["誰", "だれ"],
    ["意味", "いみ"],
    ["意識", "いしき"],
    ["意見", "いけん"],
    ["注意", "ちゅうい"],
    ["用意", "ようい"],
    ["愛用", "あいよう"],
    ["愛らしい", "あいらしい"],
    ["愛おしく", "いとおしく"],
    ["愛", "あい"],
    ["負担", "ふたん"],
    ["負けない", "まけない"],
    ["勝負", "しょうぶ"],
    ["証拠", "しょうこ"],
    ["変化", "へんか"],
    ["酸化", "さんか"],
    ["羽化", "うか"],
    ["平ら", "たいら"],
    ["平日", "へいじつ"],
    ["平行", "へいこう"],
    ["揺れる", "ゆれる"],
    ["揺れ", "ゆれ"],
    ["確認", "かくにん"],
    ["勢いよく", "いきおいよく"],
    ["計算", "けいさん"],
    ["設計", "せっけい"],
    ["時計", "とけい"],
    ["温度計", "おんどけい"],
    ["湿度計", "しつどけい"],
    ["施設", "しせつ"],
    ["設置", "せっち"],
    ["鮮度", "せんど"],
    ["鮮やか", "あざやか"],
    ["接する", "せっする"],
    ["夕やけ", "ゆうやけ"],
    ["夕焼け", "ゆうやけ"],
    ["夕日", "ゆうひ"],
    ["周り", "まわり"],
    ["一周", "いっしゅう"],
    ["周囲", "しゅうい"],
    ["循環", "じゅんかん"],
    ["環境", "かんきょう"],
    ["関係", "かんけい"],
    ["係員", "かかりいん"],
    ["係", "かかり"],
    ["水槽", "すいそう"],
    ["行列", "ぎょうれつ"],
    ["浴槽", "よくそう"],
    ["お風呂", "おふろ"],
    ["扇形", "おうぎがた"],
    ["扇風機", "せんぷうき"],
    ["世界", "せかい"],
    ["世代", "せだい"],
    ["恵み", "めぐみ"],
    ["舞う", "まう"],
    ["舞って", "まって"],
    ["三角巾", "さんかくきん"],
    ["三色", "さんしょく"],
    ["三", "さん"],
    ["発見", "はっけん"],
    ["発達", "はったつ"],
    ["発展", "はってん"],
    ["群れ", "むれ"],
    ["根っこ", "ねっこ"],
    ["根性", "こんじょう"],
    ["紫", "むらさき"],
    ["含む", "ふくむ"],
    ["含ま", "ふくま"],
    ["含ませ", "ふくませ"],
    ["工作", "こうさく"],
    ["応援", "おうえん"],
    ["対応", "たいおう"],
    ["整理", "せいり"],
    ["整頓", "せいとん"],
    ["整然", "せいぜん"],
    ["整う", "ととのう"],
    ["整え", "ととのえ"],
    ["繊維", "せんい"],
    ["繊細", "せんさい"],
    ["軸", "じく"],
    ["横軸", "よこじく"],
    ["縦軸", "たてじく"],
    ["優しい", "やさしい"],
    ["優し", "やさし"],
    ["優れ", "すぐれ"],
    ["優先的", "ゆうせんてき"],
    ["利用", "りよう"],
    ["便利", "べんり"],
    ["建物", "たてもの"],
    ["建て", "たて"],
    ["建築", "けんちく"],
    ["倒れる", "たおれる"],
    ["倒れ", "たおれ"],
    ["倒れた", "たおれた"],
    ["積む", "つむ"],
    ["積まれ", "つまれ"],
    ["積んで", "つんで"],
    ["積もる", "つもる"],
    ["積もった", "つもった"],
    ["面積", "めんせき"],
    ["調和", "ちょうわ"],
    ["和紙", "わし"],
    ["安定", "あんてい"],
    ["着替え", "きがえ"],
    ["入れ替え", "いれかえ"],
    ["乗り換え", "のりかえ"],
    ["替える", "かえる"],
    ["お肉", "おにく"],
    ["鶏肉", "とりにく"],
    ["牛肉", "ぎゅうにく"],
    ["肉", "にく"],
    ["機械", "きかい"],
    ["自動販売機", "じどうはんばいき"],
    ["自販機", "じはんき"],
    ["券売機", "けんばいき"],
    ["蛇口", "じゃぐち"],
    ["片隅", "かたすみ"],
    ["片目", "かため"],
    ["片手", "かたて"],
    ["片方", "かたほう"],
    ["離れる", "はなれる"],
    ["離れて", "はなれて"],
    ["離れた", "はなれた"],
    ["離して", "はなして"],
    ["玄関", "げんかん"],
    ["関わる", "かかわる"],
    ["関わり", "かかわり"],
    ["遮断", "しゃだん"],
    ["摩擦", "まさつ"],
    ["盛り付け", "もりつけ"],
    ["盛り上がる", "もりあがる"],
    ["点灯", "てんとう"],
    ["灯る", "ともる"],
    ["灯って", "ともって"],
    ["忙しい", "いそがしい"],
    ["忙しそう", "いそがしそう"],
    ["大忙し", "おおいそがし"],
    ["裏", "うら"],
    ["経験", "けいけん"],
    ["学習", "がくしゅう"],
    ["練習", "れんしゅう"],
    ["風習", "ふうしゅう"],
    ["温度傾性", "おんどけいせい"],
    ["傾き", "かたむき"],
    ["傾いた", "かたむいた"],
    ["成長", "せいちょう"],
    ["成分", "せいぶん"],
    ["維持", "いじ"],
    ["丈夫", "じょうぶ"],
    ["由来", "ゆらい"],
    ["囲む", "かこむ"],
    ["囲まれ", "かこまれ"],
    ["範囲", "はんい"],
    ["記念碑", "きねんひ"],
    ["残念", "ざんねん"],
    ["小舟", "こぶね"],
    ["ささ舟", "ささぶね"],
    ["相手", "あいて"],
    ["相棒", "あいぼう"],
    ["お皿", "おさら"],
    ["皿", "さら"],
    ["値札", "ねふだ"],
    ["値段", "ねだん"],
    ["数値", "すうち"],
    ["一瞬", "いっしゅん"],
    ["瞬時", "しゅんじ"],
    ["埋める", "うめる"],
    ["埋め込ま", "うめこま"],
    ["心臓", "しんぞう"],
    ["漢字", "かんじ"],
    ["戻る", "もどる"],
    ["戻って", "もどって"],
    ["戻った", "もどった"],
    ["戻す", "もどす"],
    ["戻して", "もどして"],
    ["天気予報", "てんきよほう"],
    ["予報士", "よほうし"],
    ["予定", "よてい"],
    ["金属", "きんぞく"],
    ["弾く", "ひく"],
    ["弾いて", "ひいて"],
    ["弾くと", "ひくと"],
    ["基準", "きじゅん"],
    ["訪れる", "おとずれる"],
    ["訪れ", "おとずれ"],
    ["訪れた", "おとずれた"],
    ["不自由", "ふじゆう"],
    ["不思議", "ふしぎ"],
    ["不衛生", "ふえいせい"],
    ["不苦労", "ふくろう"],
    ["お迎え", "おむかえ"],
    ["迎える", "むかえる"],
    ["迎えて", "むかえて"],
    ["歓迎", "かんげい"],
    ["原因", "げんいん"],
    ["お召し上がり", "おめしあがり"],
    ["宛名", "あてな"],
    ["宛て", "あて"],
    ["判断", "はんだん"],
    ["隅々", "すみずみ"],
    ["朝露", "あさつゆ"],
    ["川沿い", "かわぞい"],
    ["線路沿い", "せんろぞい"],
    ["忍者", "にんじゃ"],
    ["桟橋", "さんばし"],
    ["実践", "じっせん"],
    ["法則", "ほうそく"],
    ["注意", "ちゅうい"],
    ["注目", "ちゅうもく"],
    ["拡大", "かくだい"],
    ["振り返る", "ふりかえる"],
    ["振り", "ふり"],
    ["振る", "ふる"],
    ["ふる", "ふる"],
    ["鉢植え", "はちうえ"],
    ["鉢", "はち"],
    ["受け継ぐ", "うけつぐ"],
    ["共生", "きょうせい"],
    ["共通", "きょうつう"],
    ["競走", "きょうそう"],
    ["競争", "きょうそう"],
    ["遺伝", "いでん"],
    ["お天道さま", "おてんとうさま"],
    ["天", "てん"],
    ["膜", "まく"],
    ["万が一", "まんがいち"],
    ["万個", "まんこ"],
    ["体験", "たいけん"],
    ["実験", "じっけん"],
    ["芽ぶく", "めぶく"],
    ["芽", "め"],
    ["恐竜", "きょうりゅう"],
    ["二又脈", "ふたまたみゃく"],
    ["二酸化炭素", "にさんかたんそ"],
    ["二", "に"],
    ["移動", "いどう"],
    ["状態", "じょうたい"],
    ["秩序", "ちつじょ"],
    ["百葉箱", "ひゃくようばこ"],
    ["元気百倍", "げんきひゃくばい"],
    ["百", "ひゃく"],
    ["お互い", "おたがい"],
    ["展示", "てんじ"],
    ["連続", "れんぞく"],
    ["3連", "3れん"],
    ["技術", "ぎじゅつ"],
    ["削る", "けずる"],
    ["削られ", "けずられ"],
    ["削り", "けずり"],
    ["納得", "なっとく"],
    ["順番", "じゅんばん"],
    ["順", "じゅん"],
    ["公園", "こうえん"],
    ["公民館", "こうみんかん"],
    ["公共", "こうきょう"],
    ["材料", "ざいりょう"],
    ["知識", "ちしき"],
    ["意識", "いしき"],
    ["余裕", "よゆう"],
    ["何層", "なんそう"],
    ["層", "そう"],
    ["お札", "おさつ"],
    ["名札", "なふだ"],
    ["豊富", "ほうふ"],
    ["管理", "かんり"],
    ["穴", "あな"],
    ["備え", "そなえ"],
    ["備える", "そなえる"],
    ["備わって", "そなわって"],
    ["設備", "せつび"],
    ["情報", "じょうほう"],
    ["通報", "つうほう"],
    ["透明", "とうめい"],
    ["透か", "すか"],
    ["視界", "しかい"],
    ["自慢", "じまん"],
    ["矢印", "やじるし"],
    ["丁寧", "ていねい"],
    ["物語", "ものがたり"],
    ["包む", "つつむ"],
    ["包み", "つつみ"],
    ["禁止", "きんし"],
    ["効率", "こうりつ"],
    ["大陸", "たいりく"],
    ["実際", "じっさい"],
    ["季節", "きせつ"],
    ["私たち", "わたしたち"],
    ["私", "わたし"],
    ["狙って", "ねらって"],
    ["狙撃手", "そげきしゅ"],
    ["空洞", "くうどう"],
    ["敷いて", "しいて"],
    ["敷か", "しか"],
    ["当然", "とうぜん"],
    ["突然", "とつぜん"],
    ["天然", "てんねん"],
    ["福来朗", "ふくろう"],
    ["福", "ふく"],
    ["架かる", "かかる"],
    ["架けた", "かけた"],
    ["歓迎", "かんげい"],
    ["彩る", "いろどる"],
    ["招く", "まねく"],
    ["招き", "まねき"],
    ["湿気", "しっけ"],
    ["底板", "そこいた"],
    ["底", "そこ"],
    ["音符", "おんぷ"],
    ["牧場", "ぼくじょう"],
    ["消費", "しょうひ"],
    ["休憩", "きゅうけい"],
    ["作戦会議", "さくせんかいぎ"],
    ["駆けめぐる", "かけめぐる"],
    ["駆けつける", "かけつける"],
    ["跳躍", "ちょうやく"],
    ["法則", "ほうそく"],
    ["尽きる", "つきる"],
    ["大豆", "だいず"],
    ["豆知識", "まめちしき"],
    ["追いかける", "おいかける"],
    ["斑点", "はんてん"],
    ["可能", "かのう"],
    ["武器", "ぶき"],
    ["掛けられ", "かけられ"],
    ["瞳", "ひとみ"],
    ["飽きない", "あきない"],
    ["詩", "し"],
    ["花束", "はなたば"],
    ["窒素", "ちっそ"],
    ["酸素", "さんそ"],
    ["勝つ", "かつ"],
    ["贈り物", "おくりもの"],
    ["又", "また"],
    ["珍しい", "めずらしい"],
    ["挟んだら", "はさんだら"],
    ["粉末", "ふんまつ"],
    ["競争", "きょうそう"],
    ["香り", "かおり"],
    ["途中", "とちゅう"],
    ["小麦", "こむぎ"],
    ["鉱石", "こうせき"],
    ["均等", "きんとう"],
    ["誇らしく", "ほこらしく"],
    ["直径", "ちょっけい"],
    ["半径", "はんけい"],
    ["日課", "にっか"],
    ["競技", "きょうぎ"],
    ["携帯", "けいたい"],
    ["記載", "きさい"],
    ["載って", "のって"],
    ["範囲", "はんい"],
    ["最適", "さいてき"],
    ["建築", "けんちく"],
    ["苔", "こけ"],
    ["切り株", "きりかぶ"],
    ["無駄", "むだ"],
    ["緩やか", "ゆるやか"],
    ["感慨深い", "かんがいぶかい"],
    ["斜め", "ななめ"],
    ["川霧", "かわぎり"],
    ["納得", "なっとく"],
    ["敬礼", "けいれい"],
    ["旭日章", "きょくじつしょう"],
    ["逆", "ぎゃく"],
    ["消滅", "しょうめつ"],
    ["節約", "せつやく"],
    ["習慣", "しゅうかん"],
    ["年齢", "ねんれい"],
    ["巾", "きん"],
    ["お茶碗", "おちゃわん"],
    ["割れやすい", "われやすい"],
    ["割", "わり"],
    ["手の甲", "てのこう"],
    ["仕組み", "しくみ"],
    ["専用", "せんよう"],
    ["超大事", "ちょうだいじ"],
    ["繰り返し", "くりかえし"],
    ["氷", "こおり"],
    ["漁師", "りょうし"],
    ["材料", "ざいりょう"],
    ["販売", "はんばい"],
    ["幅", "はば"],
    ["幾何学", "きかがく"],
    ["気付け", "きづけ"],
    ["気づけ", "きづけ"],
    ["付き", "つき"],
    ["故障", "こしょう"],
    ["障害", "しょうがい"],
    ["市民", "しみん"],
    ["蓄電池", "ちくでんち"],
    ["間隔", "かんかく"],
    ["穏やか", "おだやか"],
    ["鼓動", "こどう"],
    ["留める", "とめる"],
    ["世界", "せかい"],
    ["掲げ", "かかげ"],
    ["貝がら", "かいがら"],
    ["凝固剤", "ぎょうこざい"],
    ["遮る", "さえぎる"],
    ["凸", "とつ"],
    ["十", "じゅう"],
    ["一滴", "いってき"],
    ["気孔", "きこう"],
    ["客席", "きゃくせき"],
    ["背筋", "せすじ"],
    ["軟骨", "なんこつ"],
    ["目撃", "もくげき"],
    ["目標", "もくひょう"],
    ["計画", "けいかく"],
    ["応援", "おうえん"],
    ["盤", "ばん"],
    ["清潔", "せいけつ"],
    ["御", "お"],
    ["一生懸命", "いっしょうけんめい"],
    ["磁場", "じば"],
    ["本能", "ほんのう"],
    ["象徴", "しょうちょう"],
    ["特徴", "とくちょう"],
    ["泥", "どろ"],
    ["踊って", "おどって"],
    ["踏まれて", "ふまれて"],
    ["華やか", "はなやか"],
    ["淡い", "あわい"],
    ["休眠打破", "きゅうみんだは"],
    ["染まり", "そまり"],
    ["爽やか", "さわやか"],
    ["刺激", "しげき"],
    ["柿の葉寿司", "かきのはずし"],
    ["寿司", "すし"],
    ["苦労", "くろう"],
    ["朗", "ろう"],
    ["職人", "しょくにん"],
    ["校舎", "こうしゃ"],
    ["銅像", "どうぞう"],
    ["青銅色", "せいどういろ"],
    ["厚み", "あつみ"],
    ["去年", "きょねん"],
    ["現在", "げんざい"],
    ["江戸時代", "えどじだい"],
    ["縁起物", "えんぎもの"],
    ["将来", "しょうらい"],
    ["夢", "ゆめ"],
    ["内容量", "ないようりょう"],
    ["密閉", "みっぺい"],
    ["絆", "きずな"],
    ["駐車禁止", "ちゅうしゃきんし"],
    ["駐輪場", "ちゅうりんじょう"],
    ["陰", "かげ"],
    ["精一", "せいいち"],
    ["市街", "しがい"],
    ["水圧", "すいあつ"],
    ["制覇", "せいは"],
    ["賢い", "かしこい"],
    ["曜日", "ようび"],
    ["正午", "しょうご"],
    ["券", "けん"],
    ["効果", "こうか"],
    ["収まって", "おさまって"],
    ["配慮", "はいりょ"],
    ["担当", "たんとう"],
    ["処理", "しょり"],
    ["茂る", "しげる"],
    ["封", "ふう"],
    ["完了", "かんりょう"],
    ["湯気", "ゆげ"],
    ["お年寄り", "おとしより"],
    ["車道寄り", "しゃどうより"],
    ["一", "いち"],
    ["二", "に"],
    ["三", "さん"],
    ["四", "よん"],
    ["五", "ご"],
    ["六", "ろく"],
    ["七", "なな"],
    ["八", "はち"],
    ["九", "きゅう"],
    ["十", "じゅう"],
    ["百", "ひゃく"],
    ["千", "せん"],
    ["万", "まん"],
    ["伝", "つた"],
    ["真", "ま"],
    ["保", "たも"],
    ["最", "もっと"],
    ["支", "ささ"],
    ["素", "す"],
    ["路", "みち"],
    ["込", "こ"],
    ["期", "き"],
    ["詰", "つ"],
    ["自", "じ"],
    ["表", "おもて"],
    ["身", "み"],
    ["限", "かぎ"],
    ["対", "たい"],
    ["必", "かなら"],
    ["像", "ぞう"],
    ["進", "すす"],
    ["当", "あ"],
    ["交", "ま"],
    ["辺", "へん"],
    ["理", "り"],
    ["無", "な"],
    ["暮", "く"],
    ["絶", "ぜつ"],
    ["基", "き"],
    ["過", "す"],
    ["要", "よう"],
    ["呼", "よ"],
    ["両", "りょう"],
    ["景", "けい"],
    ["張", "は"],
    ["響", "ひび"],
    ["反", "はん"],
    ["示", "しめ"],
    ["定", "き"],
    ["汚", "よご"],
    ["美", "うつく"],
    ["冒", "ぼう"],
    ["険", "けん"],
    ["住", "す"],
    ["受", "う"],
    ["似", "に"],
    ["器", "うつわ"],
    ["飾", "かざ"],
    ["記", "き"],
    ["存", "ぞん"],
    ["停", "と"],
    ["害", "がい"],
    ["派", "は"],
    ["衣", "ころも"],
    ["仲", "なか"],
    ["初", "はつ"],
    ["意", "い"],
    ["負", "ま"],
    ["証", "しょう"],
    ["拠", "こ"],
    ["化", "か"],
    ["平", "ひら"],
    ["揺", "ゆ"],
    ["確", "たし"],
    ["勢", "いきお"],
    ["計", "はか"],
    ["設", "せつ"],
    ["鮮", "あざ"],
    ["接", "せっ"],
    ["夕", "ゆう"],
    ["周", "まわ"],
    ["環", "かん"],
    ["係", "かかり"],
    ["槽", "そう"],
    ["列", "れつ"],
    ["浴", "あ"],
    ["扇", "おうぎ"],
    ["世", "よ"],
    ["恵", "めぐ"],
    ["舞", "ま"],
    ["発", "はつ"],
    ["群", "む"],
    ["根", "ね"],
    ["含", "ふく"],
    ["工", "こう"],
    ["応", "おう"],
    ["整", "ととの"],
    ["繊", "せん"],
    ["優", "やさ"],
    ["利", "り"],
    ["建", "た"],
    ["倒", "たお"],
    ["積", "つ"],
    ["和", "わ"],
    ["安", "やす"],
    ["替", "か"],
    ["機", "き"],
    ["片", "かた"],
    ["離", "はな"],
    ["関", "かん"],
    ["断", "だん"],
    ["呂", "ろ"],
    ["摩", "ま"],
    ["擦", "さつ"],
    ["盛", "も"],
    ["灯", "とも"],
    ["忙", "いそが"],
    ["経", "へ"],
    ["習", "なら"],
    ["傾", "かたむ"],
    ["成", "な"],
    ["維", "い"],
    ["丈", "じょう"],
    ["夫", "ふ"],
    ["由", "ゆ"],
    ["囲", "かこ"],
    ["念", "ねん"],
    ["舟", "ふね"],
    ["相", "あい"],
    ["値", "あたい"],
    ["役", "やく"],
    ["瞬", "しゅん"],
    ["埋", "う"],
    ["臓", "ぞう"],
    ["漢", "かん"],
    ["戻", "もど"],
    ["予", "よ"],
    ["属", "ぞく"],
    ["弾", "ひ"],
    ["準", "じゅん"],
    ["訪", "おとず"],
    ["不", "ふ"],
    ["迎", "むか"],
    ["因", "いん"],
    ["召", "め"],
    ["宛", "あ"],
    ["判", "はん"],
    ["隅", "すみ"],
    ["露", "つゆ"],
    ["沿", "ぞ"],
    ["忍", "にん"],
    ["桟", "さん"],
    ["践", "せん"],
    ["循", "じゅん"],
    ["則", "そく"],
    ["庫", "こ"],
    ["注", "ちゅう"],
    ["拡", "かく"],
    ["振", "ふ"],
    ["継", "つ"],
    ["共", "とも"],
    ["競", "きそ"],
    ["遺", "い"],
    ["膜", "まく"],
    ["験", "けん"],
    ["恐", "きょう"],
    ["竜", "りゅう"],
    ["移", "うつ"],
    ["状", "じょう"],
    ["序", "じょ"],
    ["互", "たが"],
    ["展", "てん"],
    ["連", "つ"],
    ["術", "じゅつ"],
    ["削", "けず"],
    ["得", "え"],
    ["順", "じゅん"],
    ["公", "こう"],
    ["材", "ざい"],
    ["識", "しき"],
    ["裕", "ゆう"],
    ["札", "ふだ"],
    ["富", "と"],
    ["管", "くだ"],
    ["備", "そな"],
    ["報", "ほう"],
    ["透", "す"],
    ["視", "し"],
    ["慢", "まん"],
    ["矢", "や"],
    ["丁", "てい"],
    ["寧", "ねい"],
    ["語", "かた"],
    ["包", "つつ"],
    ["禁", "きん"],
    ["率", "りつ"],
    ["陸", "りく"],
    ["際", "さい"],
    ["季", "き"],
    ["狙", "ねら"],
    ["洞", "どう"],
    ["敷", "し"],
    ["然", "ぜん"],
    ["架", "か"],
    ["歓", "かん"],
    ["彩", "いろど"],
    ["招", "まね"],
    ["湿", "しめ"],
    ["符", "ふ"],
    ["牧", "まき"],
    ["費", "ひ"],
    ["憩", "けい"],
    ["戦", "せん"],
    ["議", "ぎ"],
    ["駆", "か"],
    ["躍", "やく"],
    ["法", "ほう"],
    ["尽", "つ"],
    ["豆", "まめ"],
    ["追", "お"],
    ["斑", "はん"],
    ["可", "か"],
    ["武", "ぶ"],
    ["掛", "か"],
    ["束", "たば"],
    ["窒", "ちつ"],
    ["酸", "さん"],
    ["勝", "か"],
    ["贈", "おく"],
    ["脈", "みゃく"],
    ["珍", "めずら"],
    ["挟", "はさ"],
    ["末", "まつ"],
    ["争", "あらそ"],
    ["函", "かん"],
    ["香", "かお"],
    ["途", "と"],
    ["麦", "むぎ"],
    ["鉱", "こう"],
    ["均", "きん"],
    ["誇", "ほこ"],
    ["径", "けい"],
    ["課", "か"],
    ["技", "ぎ"],
    ["帯", "お"],
    ["載", "の"],
    ["範", "はん"],
    ["適", "てき"],
    ["築", "ちく"],
    ["株", "かぶ"],
    ["駄", "だ"],
    ["緩", "ゆる"],
    ["慨", "がい"],
    ["斜", "なな"],
    ["霧", "きり"],
    ["納", "なっ"],
    ["敬", "けい"],
    ["礼", "れい"],
    ["旭", "きょく"],
    ["章", "しょう"],
    ["滅", "めつ"],
    ["節", "せつ"],
    ["慣", "な"],
    ["齢", "れい"],
    ["碗", "わん"],
    ["甲", "こう"],
    ["仕", "し"],
    ["専", "せん"],
    ["超", "ちょう"],
    ["繰", "く"],
    ["漁", "ぎょ"],
    ["料", "りょう"],
    ["販", "はん"],
    ["幾", "き"],
    ["付", "つ"],
    ["故", "こ"],
    ["障", "しょう"],
    ["民", "みん"],
    ["蓄", "たくわ"],
    ["隔", "かく"],
    ["穏", "おだ"],
    ["鼓", "こ"],
    ["留", "と"],
    ["界", "かい"],
    ["掲", "かか"],
    ["貝", "かい"],
    ["剤", "ざい"],
    ["遮", "さえぎ"],
    ["滴", "しずく"],
    ["孔", "こう"],
    ["席", "せき"],
    ["筋", "すじ"],
    ["軟", "なん"],
    ["撃", "げき"],
    ["標", "ひょう"],
    ["画", "かく"],
    ["援", "えん"],
    ["清", "せい"],
    ["懸", "けん"],
    ["磁", "じ"],
    ["能", "のう"],
    ["象", "しょう"],
    ["徴", "ちょう"],
    ["踊", "おど"],
    ["踏", "ふ"],
    ["秩", "ちつ"],
    ["華", "はな"],
    ["淡", "あわ"],
    ["破", "やぶ"],
    ["染", "そ"],
    ["爽", "さわ"],
    ["刺", "し"],
    ["激", "げき"],
    ["寿", "す"],
    ["司", "し"],
    ["苦", "く"],
    ["労", "ろう"],
    ["職", "しょく"],
    ["舎", "しゃ"],
    ["銅", "どう"],
    ["厚", "あつ"],
    ["去", "きょ"],
    ["在", "ざい"],
    ["江", "え"],
    ["縁", "えん"],
    ["将", "しょう"],
    ["容", "よう"],
    ["密", "みっ"],
    ["駐", "ちゅう"],
    ["精", "せい"],
    ["街", "まち"],
    ["圧", "あつ"],
    ["制", "せい"],
    ["覇", "は"],
    ["賢", "かしこ"],
    ["曜", "よう"],
    ["午", "ご"],
    ["効", "こう"],
    ["収", "おさ"],
    ["慮", "りょ"],
    ["担", "たん"],
    ["処", "しょ"],
    ["茂", "しげ"],
    ["了", "りょう"],
    ["湯", "ゆ"],
    ["有", "あ"],
    ["寄", "よ"]
  ];
  var SORTED_READINGS = (() => {
    const seen = /* @__PURE__ */ new Map();
    for (const [k, v] of RAW_READINGS) {
      if (!seen.has(k)) seen.set(k, v);
    }
    return Array.from(seen.entries()).sort((a, b) => b[0].length - a[0].length);
  })();
  var BY_FIRST_CHAR = /* @__PURE__ */ new Map();
  for (const entry of SORTED_READINGS) {
    const ch = entry[0][0];
    let list = BY_FIRST_CHAR.get(ch);
    if (!list) {
      list = [];
      BY_FIRST_CHAR.set(ch, list);
    }
    list.push(entry);
  }
  function furiHtml(html) {
    if (!html) return "";
    let out = "";
    let i = 0;
    let rubyDepth = 0;
    let rtDepth = 0;
    while (i < html.length) {
      if (html[i] === "<") {
        const end = html.indexOf(">", i);
        if (end === -1) {
          const tail = html.slice(i);
          out += rubyDepth === 0 && rtDepth === 0 ? furiTextRaw(tail) : tail;
          break;
        }
        const tag = html.slice(i, end + 1);
        const lower = tag.toLowerCase();
        if (/^<ruby[\s>]/.test(lower)) rubyDepth++;
        else if (/^<\/ruby>/.test(lower)) rubyDepth = Math.max(0, rubyDepth - 1);
        else if (/^<rt[\s>]/.test(lower)) rtDepth++;
        else if (/^<\/rt>/.test(lower)) rtDepth = Math.max(0, rtDepth - 1);
        out += tag;
        i = end + 1;
      } else {
        const nextTag = html.indexOf("<", i);
        const chunk = nextTag === -1 ? html.slice(i) : html.slice(i, nextTag);
        if (rubyDepth === 0 && rtDepth === 0) {
          out += furiTextRaw(chunk);
        } else {
          out += chunk;
        }
        i = nextTag === -1 ? html.length : nextTag;
      }
    }
    return out;
  }
  function furiTextRaw(text) {
    if (!text) return "";
    let out = "";
    let i = 0;
    while (i < text.length) {
      if (text[i] === "{") {
        const close = text.indexOf("}", i + 1);
        if (close !== -1) {
          const inner = text.slice(i + 1, close);
          const bar = inner.indexOf("|");
          if (bar !== -1) {
            const base = inner.slice(0, bar);
            const rt = inner.slice(bar + 1);
            out += `<ruby>${base}<rt>${rt}</rt></ruby>`;
            i = close + 1;
            continue;
          }
        }
      }
      const candidates = BY_FIRST_CHAR.get(text[i]);
      if (candidates) {
        let matched = null;
        for (const entry of candidates) {
          if (text.startsWith(entry[0], i)) {
            matched = entry;
            break;
          }
        }
        if (matched) {
          const [base, reading] = matched;
          let bEnd = base.length;
          let rEnd = reading.length;
          while (bEnd > 0 && rEnd > 0 && base[bEnd - 1] === reading[rEnd - 1] && !HAS_KANJI_RE.test(base[bEnd - 1])) {
            bEnd--;
            rEnd--;
          }
          let bStart = 0;
          let rStart = 0;
          while (bStart < bEnd && rStart < rEnd && base[bStart] === reading[rStart] && !HAS_KANJI_RE.test(base[bStart])) {
            bStart++;
            rStart++;
          }
          const prefix = base.slice(0, bStart);
          const coreBase = base.slice(bStart, bEnd);
          const coreReading = reading.slice(rStart, rEnd);
          const suffix = base.slice(bEnd);
          if (!coreBase || !HAS_KANJI_RE.test(coreBase) || coreBase === coreReading) {
            out += base;
          } else {
            out += `${prefix}<ruby>${coreBase}<rt>${coreReading}</rt></ruby>${suffix}`;
          }
          i += base.length;
          continue;
        }
      }
      out += text[i];
      i++;
    }
    return out;
  }

  // src/ui/mechanismDiagrams.ts
  var DIAGRAM_META = {
    manhole_sewer: {
      title: "動くしくみ図：マンホールの下の下水道",
      caption: "まるい ふたは どの向きでも 落ちないよ！ 地下の管を通って 水をきれいにして 川へ 返すんだ。"
    },
    rain_drain: {
      title: "動くしくみ図：側溝と雨水ますの働き",
      caption: "道路の 傾きから 側溝・雨水ますへ 流れ、ゴミや砂を ためてから 排水管で 川へ 流すよ！"
    },
    electricity_grid: {
      title: "動くしくみ図：発電所から おうちへの電気",
      caption: "発電所の 電気を 電線で 運び、電柱の「変圧器」で 100Vに 下げて おうちに とどけるよ！"
    },
    water_supply: {
      title: "動くしくみ図：水道メーターと 水の旅",
      caption: "浄水場できれいに した水が 水道管を通って メーターの羽根を 回し、蛇口から 出るよ！"
    },
    traffic_signal: {
      title: "動くしくみ図：押しボタンと音響式信号機",
      caption: "ボタンを押すと 車が 停止線で 止まり、青信号と「ピヨピヨ・カッコー」の音で 安全を 知らせるよ！"
    },
    curve_mirror_reflect: {
      title: "動くしくみ図：カーブミラーと反射材の光",
      caption: "曲がり角の見えない車も 鏡の反射で 見つけられ、反射材は 車のライトを まっすぐ 返すよ！"
    },
    tactile_braille: {
      title: "動くしくみ図：点字ブロックの 2つのサイン",
      caption: "線状ブロックは「まっすぐ すすめ」、点状ブロックは「とまれ・ちゅうい」を 足や 白杖に 伝えるよ！"
    },
    rainbow_prism: {
      title: "動くしくみ図：雨つぶと 光でできる虹",
      caption: "太陽の白い光が 空の 水滴の中で 曲がり（屈折）・はね返って（反射）、7色の 虹に わかれるよ！"
    },
    fridge_cooling: {
      title: "動くしくみ図：冷たい空気と 結露のひみつ",
      caption: "冷気は 下へ 下りるから ドアを開けると 逃げやすいよ！ あたたかい水蒸気が 冷えると 水滴になるんだ。"
    },
    evacuation_diff: {
      title: "動くしくみ図：避難場所と 避難所のちがい",
      caption: "まず 火事や津波から すぐ逃げるのが「避難場所（広場など）」、しばらく生活するのが「避難所（学校など）」だよ！"
    },
    plant_dandelion: {
      title: "動くしくみ図：たんぽぽの 綿毛の旅",
      caption: "綿毛が パラシュートのように 風をつかまえて、遠くの 新しい場所まで 種を 運ぶよ！"
    },
    pinecone_humidity: {
      title: "動くしくみ図：松ぼっくりと 湿度のへんか",
      caption: "晴れて 乾燥すると カサが開いて 種を飛ばし、雨が降りそうな 湿気があると カサを閉じるよ！"
    },
    frog_lifecycle: {
      title: "動くしくみ図：カエルの成長（卵→カエル）",
      caption: "たまご → おたまじゃくし → 後ろ足・前足がはえる → しっぽが 短くなって 大人カエルに 変身するよ！"
    },
    fish_gills: {
      title: "動くしくみ図：魚の「えら呼吸」",
      caption: "口から 水をすいこんで、赤い「えら」で 水のなかの 酸素を とりこみ、えらぶたから 出しているよ！"
    },
    water_evaporation: {
      title: "動くしくみ図：水たまりが 雲になるまで",
      caption: "太陽で あたためられた 水が 水蒸気になって 空へのぼり、冷えて 雲になり、また 雨で 降ってくるよ！"
    },
    thermos_vacuum: {
      title: "動くしくみ図：魔法瓶・水筒の 真空だんねつ",
      caption: "二重のかべの あいだを「真空（空気なし）」にして 熱のつたわりを 止めるから、温かさも 冷たさも 長持ち！"
    }
  };
  var DIAGRAM_MAP_BY_DISCOVERY = {
    town_manhole: "manhole_sewer",
    town_rain_drain: "rain_drain",
    equip_gutter: "rain_drain",
    equip_storm_grate: "rain_drain",
    town_utility_pole: "electricity_grid",
    equip_transformer: "electricity_grid",
    equip_water_meter: "water_supply",
    home_sink: "water_supply",
    traffic_signal: "traffic_signal",
    town_crosswalk_button: "traffic_signal",
    equip_acoustic_signal: "traffic_signal",
    equip_stop_line: "traffic_signal",
    curve_mirror: "curve_mirror_reflect",
    equip_road_reflector: "curve_mirror_reflect",
    tactile_paving: "tactile_braille",
    town_braille_guide: "tactile_braille",
    wonders_rainbow: "rainbow_prism",
    home_fridge: "fridge_cooling",
    home_window: "fridge_cooling",
    nature_morning_dew: "fridge_cooling",
    town_disaster_board: "evacuation_diff",
    equip_evac_sign: "evacuation_diff",
    park_dandelion: "plant_dandelion",
    forest_pinecone: "pinecone_humidity",
    river_frog: "frog_lifecycle",
    nature_frog_eggs: "frog_lifecycle",
    school_medaka: "fish_gills",
    river_sweetfish: "fish_gills",
    wonders_puddle: "water_evaporation",
    wonders_clouds: "water_evaporation",
    home_thermos: "thermos_vacuum"
  };
  function drawLabel(ctx2, text, x, y, color = "#463325") {
    ctx2.font = 'bold 11px "Varela Round", sans-serif';
    ctx2.textAlign = "center";
    ctx2.fillStyle = color;
    ctx2.fillText(text, x, y);
  }
  function drawRoundedBox(ctx2, x, y, w, h, r, fill, stroke) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx2.beginPath();
    ctx2.moveTo(x + rad, y);
    ctx2.arcTo(x + w, y, x + w, y + h, rad);
    ctx2.arcTo(x + w, y + h, x, y + h, rad);
    ctx2.arcTo(x, y + h, x, y, rad);
    ctx2.arcTo(x, y, x + w, y, rad);
    ctx2.closePath();
    ctx2.fillStyle = fill;
    ctx2.fill();
    if (stroke) {
      ctx2.strokeStyle = stroke;
      ctx2.lineWidth = 2;
      ctx2.stroke();
    }
  }
  function renderDiagramFrame(ctx2, w, h, id, t) {
    ctx2.clearRect(0, 0, w, h);
    switch (id) {
      case "manhole_sewer": {
        ctx2.fillStyle = "#e0f2fe";
        ctx2.fillRect(0, 0, w, 58);
        ctx2.fillStyle = "#64748b";
        ctx2.fillRect(0, 48, w, 16);
        ctx2.fillStyle = "#8b5e3c";
        ctx2.fillRect(0, 64, w, h - 64);
        drawRoundedBox(ctx2, 20, 18, 46, 30, 4, "#fff4e3", "#5c4332");
        ctx2.fillStyle = "#e05a47";
        ctx2.beginPath();
        ctx2.moveTo(14, 20);
        ctx2.lineTo(43, 6);
        ctx2.lineTo(72, 20);
        ctx2.closePath();
        ctx2.fill();
        ctx2.strokeStyle = "#5c4332";
        ctx2.lineWidth = 2;
        ctx2.stroke();
        const lift = Math.sin(t * 2) > 0.7 ? -6 : 0;
        ctx2.fillStyle = "#475569";
        ctx2.fillRect(140, 56, 36, 52);
        drawRoundedBox(ctx2, 136, 46 + lift, 44, 8, 3, "#334155", "#1e293b");
        drawLabel(ctx2, "丸いふた(落ちない!)", 158, 36, "#1e293b");
        ctx2.fillStyle = "#cbd5e1";
        ctx2.fillRect(36, 98, 250, 26);
        ctx2.strokeStyle = "#475569";
        ctx2.lineWidth = 2;
        ctx2.strokeRect(36, 98, 250, 26);
        ctx2.fillStyle = "#94a3b8";
        ctx2.fillRect(40, 48, 12, 52);
        for (let i = 0; i < 6; i++) {
          const px3 = 46 + (t * 58 + i * 42) % 235;
          ctx2.fillStyle = "#38bdf8";
          ctx2.beginPath();
          ctx2.ellipse(px3, 111 + Math.sin(t * 4 + i) * 2, 7, 4, 0, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawRoundedBox(ctx2, 286, 56, 78, 72, 8, "#e6f7ea", "#15803d");
        drawLabel(ctx2, "水再生センター", 325, 84, "#15803d");
        drawLabel(ctx2, "きれいに✨", 325, 104, "#0284c7");
        drawLabel(ctx2, "おうち", 43, 144, "#fff8e7");
        drawLabel(ctx2, "地下の下水道管", 162, 144, "#fff8e7");
        break;
      }
      case "rain_drain": {
        ctx2.fillStyle = "#cbd5e1";
        ctx2.fillRect(0, 0, w, 62);
        ctx2.fillStyle = "#64748b";
        ctx2.fillRect(0, 56, w, 14);
        ctx2.fillStyle = "#8b5e3c";
        ctx2.fillRect(0, 70, w, h - 70);
        drawRoundedBox(ctx2, 22, 8, 90, 22, 11, "#94a3b8");
        for (let i = 0; i < 6; i++) {
          const rx = 30 + i * 14;
          const ry = 32 + (t * 48 + i * 11) % 24;
          ctx2.fillStyle = "#38bdf8";
          ctx2.beginPath();
          ctx2.arc(rx, ry, 2.5, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "あめ → 側溝・雨水ますへ", 105, 50, "#1e293b");
        ctx2.fillStyle = "#e2e8f0";
        ctx2.fillRect(150, 62, 48, 76);
        ctx2.strokeStyle = "#334155";
        ctx2.lineWidth = 2;
        ctx2.strokeRect(150, 62, 48, 76);
        for (let x = 154; x < 194; x += 8) {
          ctx2.fillStyle = "#334155";
          ctx2.fillRect(x, 56, 4, 8);
        }
        ctx2.fillStyle = "#78350f";
        ctx2.fillRect(152, 122, 44, 14);
        drawLabel(ctx2, "どろだめ", 174, 150, "#fff8e7");
        ctx2.fillStyle = "#bae6fd";
        ctx2.fillRect(198, 92, 92, 18);
        for (let i = 0; i < 4; i++) {
          const fx = 204 + (t * 50 + i * 24) % 82;
          ctx2.fillStyle = "#0284c7";
          ctx2.beginPath();
          ctx2.arc(fx, 101, 3.5, 0, Math.PI * 2);
          ctx2.fill();
        }
        ctx2.fillStyle = "#38bdf8";
        ctx2.fillRect(290, 70, 90, 86);
        drawLabel(ctx2, "川へ流すよ", 335, 114, "#ffffff");
        break;
      }
      case "electricity_grid": {
        ctx2.fillStyle = "#f0f9ff";
        ctx2.fillRect(0, 0, w, h);
        ctx2.fillStyle = "#86efac";
        ctx2.fillRect(0, 124, w, 32);
        drawRoundedBox(ctx2, 14, 58, 66, 68, 6, "#fed7aa", "#9a3412");
        ctx2.fillStyle = "#ea580c";
        ctx2.fillRect(24, 34, 14, 24);
        ctx2.fillRect(46, 40, 14, 18);
        drawLabel(ctx2, "発電所", 47, 94, "#7c2d12");
        drawLabel(ctx2, "6,600V+", 47, 112, "#9a3412");
        ctx2.fillStyle = "#64748b";
        ctx2.fillRect(184, 30, 12, 96);
        ctx2.fillRect(164, 42, 52, 6);
        drawRoundedBox(ctx2, 174, 54, 32, 26, 4, "#475569", "#1e293b");
        drawLabel(ctx2, "変圧器", 190, 71, "#fef08a");
        drawLabel(ctx2, "100Vにさげる", 190, 142, "#1e293b");
        ctx2.strokeStyle = "#334155";
        ctx2.lineWidth = 2.5;
        ctx2.beginPath();
        ctx2.moveTo(60, 46);
        ctx2.quadraticCurveTo(122, 62, 176, 45);
        ctx2.moveTo(204, 62);
        ctx2.quadraticCurveTo(252, 76, 298, 66);
        ctx2.stroke();
        drawRoundedBox(ctx2, 294, 62, 70, 64, 6, "#fff7ed", "#5c4332");
        ctx2.fillStyle = "#ef4444";
        ctx2.beginPath();
        ctx2.moveTo(286, 64);
        ctx2.lineTo(329, 36);
        ctx2.lineTo(372, 64);
        ctx2.closePath();
        ctx2.fill();
        const glow = 0.55 + 0.45 * Math.sin(t * 4);
        ctx2.fillStyle = `rgba(250, 204, 21, ${glow})`;
        ctx2.beginPath();
        ctx2.arc(329, 92, 14, 0, Math.PI * 2);
        ctx2.fill();
        drawLabel(ctx2, "おうち 💡", 329, 96, "#713f12");
        const p1 = t * 0.7 % 1;
        const p2 = (t * 0.7 + 0.5) % 1;
        for (const p of [p1, p2]) {
          const ex = 60 + p * 116;
          const ey = (1 - p) * (1 - p) * 46 + 2 * (1 - p) * p * 62 + p * p * 45;
          ctx2.fillStyle = "#facc15";
          ctx2.beginPath();
          ctx2.arc(ex, ey, 5, 0, Math.PI * 2);
          ctx2.fill();
        }
        const p3 = t * 0.85 % 1;
        const hx = 204 + p3 * 94;
        const hy = (1 - p3) * (1 - p3) * 62 + 2 * (1 - p3) * p3 * 76 + p3 * p3 * 66;
        ctx2.fillStyle = "#38bdf8";
        ctx2.beginPath();
        ctx2.arc(hx, hy, 4.5, 0, Math.PI * 2);
        ctx2.fill();
        break;
      }
      case "water_supply": {
        ctx2.fillStyle = "#ecfeff";
        ctx2.fillRect(0, 0, w, h);
        drawRoundedBox(ctx2, 14, 34, 86, 62, 8, "#dbeafe", "#1d4ed8");
        drawLabel(ctx2, "浄水場", 57, 62, "#1e3a8a");
        drawLabel(ctx2, "水をきれいに", 57, 80, "#2563eb");
        ctx2.fillStyle = "#bae6fd";
        ctx2.fillRect(100, 74, 190, 18);
        ctx2.strokeStyle = "#0284c7";
        ctx2.lineWidth = 2;
        ctx2.strokeRect(100, 74, 190, 18);
        drawRoundedBox(ctx2, 162, 52, 56, 60, 10, "#e0f2fe", "#0369a1");
        ctx2.save();
        ctx2.translate(190, 82);
        ctx2.rotate(t * 4.5);
        ctx2.strokeStyle = "#ef4444";
        ctx2.lineWidth = 3;
        for (let a = 0; a < 4; a++) {
          ctx2.rotate(Math.PI / 2);
          ctx2.beginPath();
          ctx2.moveTo(0, 0);
          ctx2.lineTo(13, 0);
          ctx2.stroke();
        }
        ctx2.restore();
        drawLabel(ctx2, "水道メーター", 190, 42, "#0369a1");
        drawLabel(ctx2, "羽根が回って量る", 190, 132, "#0369a1");
        ctx2.fillStyle = "#94a3b8";
        ctx2.fillRect(290, 62, 46, 16);
        ctx2.fillRect(322, 62, 16, 30);
        for (let i = 0; i < 4; i++) {
          const wy = 96 + (t * 48 + i * 12) % 44;
          ctx2.fillStyle = "#0ea5e9";
          ctx2.beginPath();
          ctx2.arc(330, wy, 4, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "じゃぐち", 330, 148, "#0369a1");
        for (let i = 0; i < 5; i++) {
          const x = 108 + (t * 60 + i * 38) % 175;
          ctx2.fillStyle = "#0284c7";
          ctx2.beginPath();
          ctx2.arc(x, 83, 3.5, 0, Math.PI * 2);
          ctx2.fill();
        }
        break;
      }
      case "traffic_signal": {
        ctx2.fillStyle = "#e2e8f0";
        ctx2.fillRect(0, 0, w, h);
        ctx2.fillStyle = "#64748b";
        ctx2.fillRect(0, 108, w, 48);
        ctx2.fillStyle = "#ffffff";
        ctx2.fillRect(108, 112, 8, 40);
        for (let y = 114; y < 152; y += 10) {
          ctx2.fillRect(220, y, 54, 6);
        }
        drawLabel(ctx2, "停止線", 112, 102, "#1e293b");
        const phase = t % 4;
        const isCarRed = phase > 1.4;
        drawRoundedBox(ctx2, 146, 18, 86, 32, 10, "#334155");
        const colors = ["#22c55e", "#facc15", "#ef4444"];
        const activeIdx = phase < 0.8 ? 0 : phase < 1.4 ? 1 : 2;
        colors.forEach((col, idx) => {
          ctx2.fillStyle = idx === activeIdx ? col : "#1e293b";
          ctx2.beginPath();
          ctx2.arc(166 + idx * 23, 34, 8, 0, Math.PI * 2);
          ctx2.fill();
        });
        ctx2.fillStyle = "#475569";
        ctx2.fillRect(298, 22, 8, 92);
        drawRoundedBox(ctx2, 286, 20, 32, 34, 6, "#1e293b");
        ctx2.fillStyle = isCarRed ? "#22c55e" : "#ef4444";
        ctx2.beginPath();
        ctx2.arc(302, 37, 8, 0, Math.PI * 2);
        ctx2.fill();
        drawRoundedBox(ctx2, 292, 72, 20, 22, 4, "#facc15", "#92400e");
        drawLabel(ctx2, "ボタン", 338, 86, "#78350f");
        if (isCarRed) {
          const pulse = t * 2 % 1;
          ctx2.strokeStyle = `rgba(34, 197, 94, ${1 - pulse})`;
          ctx2.lineWidth = 2;
          ctx2.beginPath();
          ctx2.arc(302, 32, 14 + pulse * 18, -0.7, 0.7);
          ctx2.stroke();
          drawLabel(ctx2, "♪ ピヨピヨ！", 340, 24, "#15803d");
        }
        const carX = isCarRed ? 54 : Math.min(54, 10 + phase * 32);
        drawRoundedBox(ctx2, carX, 118, 44, 22, 6, "#f97316", "#5c4332");
        ctx2.fillStyle = "#1e293b";
        ctx2.beginPath();
        ctx2.arc(carX + 10, 141, 5, 0, Math.PI * 2);
        ctx2.arc(carX + 34, 141, 5, 0, Math.PI * 2);
        ctx2.fill();
        break;
      }
      case "curve_mirror_reflect": {
        ctx2.fillStyle = "#f8fafc";
        ctx2.fillRect(0, 0, w, h);
        drawRoundedBox(ctx2, 20, 68, 130, 82, 6, "#cbd5e1", "#64748b");
        drawLabel(ctx2, "かべ（見えない角）", 85, 112, "#334155");
        ctx2.fillStyle = "#f97316";
        ctx2.beginPath();
        ctx2.arc(210, 38, 22, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = "#e0f2fe";
        ctx2.beginPath();
        ctx2.arc(210, 38, 17, 0, Math.PI * 2);
        ctx2.fill();
        drawLabel(ctx2, "カーブミラー", 210, 14, "#c2410c");
        const pulse = t * 0.9 % 1;
        ctx2.strokeStyle = "#f59e0b";
        ctx2.lineWidth = 2.5;
        ctx2.setLineDash([5, 4]);
        ctx2.beginPath();
        ctx2.moveTo(110, 44);
        ctx2.lineTo(205, 42);
        ctx2.lineTo(212, 126);
        ctx2.stroke();
        ctx2.setLineDash([]);
        const lx = pulse < 0.5 ? 110 + pulse * 2 * 95 : 205 + (pulse - 0.5) * 2 * 7;
        const ly = pulse < 0.5 ? 44 - pulse * 2 * 2 : 42 + (pulse - 0.5) * 2 * 84;
        ctx2.fillStyle = "#f59e0b";
        ctx2.beginPath();
        ctx2.arc(lx, ly, 5, 0, Math.PI * 2);
        ctx2.fill();
        drawRoundedBox(ctx2, 64, 28, 44, 22, 5, "#ef4444");
        drawLabel(ctx2, "くるま", 86, 43, "#fff");
        drawRoundedBox(ctx2, 194, 122, 34, 22, 8, "#38bdf8");
        drawLabel(ctx2, "あなた", 211, 137, "#0c4a6e");
        drawRoundedBox(ctx2, 266, 26, 100, 114, 10, "#1e293b");
        drawLabel(ctx2, "夜の反射材", 316, 44, "#f8fafc");
        drawRoundedBox(ctx2, 336, 74, 16, 28, 4, "#ffffff", "#facc15");
        ctx2.strokeStyle = "#fef08a";
        ctx2.lineWidth = 2;
        ctx2.beginPath();
        ctx2.moveTo(278, 86);
        ctx2.lineTo(334, 86);
        ctx2.moveTo(334, 92);
        ctx2.lineTo(278, 92);
        ctx2.stroke();
        drawLabel(ctx2, "光がまっすぐ戻る!", 316, 126, "#fde047");
        break;
      }
      case "tactile_braille": {
        ctx2.fillStyle = "#f1f5f9";
        ctx2.fillRect(0, 0, w, h);
        drawRoundedBox(ctx2, 26, 36, 132, 84, 8, "#facc15", "#a16207");
        for (let y = 48; y <= 108; y += 20) {
          drawRoundedBox(ctx2, 38, y, 108, 8, 4, "#fde047", "#ca8a04");
        }
        drawLabel(ctx2, "線状ブロック", 92, 24, "#854d0e");
        drawLabel(ctx2, "まっすぐ すすめ →", 92, 140, "#854d0e");
        drawRoundedBox(ctx2, 218, 36, 132, 84, 8, "#facc15", "#a16207");
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            ctx2.fillStyle = "#ca8a04";
            ctx2.beginPath();
            ctx2.arc(240 + c * 29, 53 + r * 25, 7, 0, Math.PI * 2);
            ctx2.fill();
          }
        }
        drawLabel(ctx2, "点状ブロック", 284, 24, "#854d0e");
        drawLabel(ctx2, "とまれ・ちゅうい！", 284, 140, "#b91c1c");
        const cx = 60 + t * 50 % 240;
        ctx2.strokeStyle = "#ffffff";
        ctx2.lineWidth = 4;
        ctx2.beginPath();
        ctx2.moveTo(cx - 22, 10);
        ctx2.lineTo(cx, 78);
        ctx2.stroke();
        ctx2.fillStyle = "#ef4444";
        ctx2.beginPath();
        ctx2.arc(cx, 78, 5, 0, Math.PI * 2);
        ctx2.fill();
        break;
      }
      case "rainbow_prism": {
        ctx2.fillStyle = "#e0f2fe";
        ctx2.fillRect(0, 0, w, h);
        ctx2.fillStyle = "#facc15";
        ctx2.beginPath();
        ctx2.arc(40, 36, 20, 0, Math.PI * 2);
        ctx2.fill();
        drawLabel(ctx2, "太陽の光", 46, 72, "#9a3412");
        ctx2.fillStyle = "rgba(56, 189, 248, 0.35)";
        ctx2.strokeStyle = "#0284c7";
        ctx2.lineWidth = 3;
        ctx2.beginPath();
        ctx2.arc(190, 74, 42, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.stroke();
        drawLabel(ctx2, "空気中の 水滴", 190, 134, "#0369a1");
        ctx2.strokeStyle = "#ffffff";
        ctx2.lineWidth = 5;
        ctx2.beginPath();
        ctx2.moveTo(60, 44);
        ctx2.lineTo(154, 58);
        ctx2.stroke();
        const rainbow = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#38bdf8", "#6366f1", "#a855f7"];
        const pulse = (Math.sin(t * 3) + 1) * 0.5;
        rainbow.forEach((col, i) => {
          ctx2.strokeStyle = col;
          ctx2.lineWidth = 2.5 + pulse * 0.6;
          ctx2.beginPath();
          ctx2.moveTo(154, 58);
          ctx2.lineTo(226, 62 + i * 3);
          ctx2.lineTo(164, 92 + i * 2);
          ctx2.lineTo(352, 60 + i * 11);
          ctx2.stroke();
        });
        drawLabel(ctx2, "7色に わかれるよ🌈", 320, 44, "#7c3aed");
        break;
      }
      case "fridge_cooling": {
        ctx2.fillStyle = "#f8fafc";
        ctx2.fillRect(0, 0, w, h);
        drawRoundedBox(ctx2, 26, 18, 96, 122, 8, "#e0f2fe", "#0284c7");
        drawLabel(ctx2, "冷蔵庫(中)", 74, 36, "#0369a1");
        ctx2.fillStyle = "#bae6fd";
        ctx2.fillRect(122, 22, 16, 114);
        for (let i = 0; i < 4; i++) {
          const p = (t * 0.7 + i * 0.25) % 1;
          const ax = 110 + p * 66;
          const ay = 46 + p * p * 84;
          ctx2.fillStyle = `rgba(14, 165, 233, ${1 - p * 0.4})`;
          ctx2.beginPath();
          ctx2.arc(ax, ay, 5, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "冷気は下へ逃げる!", 170, 146, "#0284c7");
        drawRoundedBox(ctx2, 230, 18, 132, 122, 8, "#e2e8f0", "#475569");
        ctx2.fillStyle = "#38bdf8";
        ctx2.fillRect(240, 28, 112, 82);
        drawLabel(ctx2, "冷たい窓ガラス", 296, 22, "#1e293b");
        for (let i = 0; i < 5; i++) {
          const dy = 42 + (t * 18 + i * 15) % 60;
          ctx2.fillStyle = "#ffffff";
          ctx2.beginPath();
          ctx2.arc(254 + i * 21, dy, 3.2, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "水蒸気が水滴に(結露)", 296, 130, "#0369a1");
        break;
      }
      case "evacuation_diff": {
        ctx2.fillStyle = "#fffbeb";
        ctx2.fillRect(0, 0, w, h);
        drawRoundedBox(ctx2, 16, 26, 152, 112, 12, "#dcfce7", "#16a34a");
        drawLabel(ctx2, "① 避難場所（ひなんばしょ）", 92, 46, "#15803d");
        drawLabel(ctx2, "🏞️ 公園・広場", 92, 74, "#166534");
        drawLabel(ctx2, "きけんから すぐ逃げる！", 92, 102, "#1e293b");
        const ax = 176 + Math.sin(t * 4) * 4;
        drawLabel(ctx2, "➡", ax + 14, 84, "#ea580c");
        drawRoundedBox(ctx2, 212, 26, 152, 112, 12, "#dbeafe", "#2563eb");
        drawLabel(ctx2, "② 避難所（ひなんじょ）", 288, 46, "#1d4ed8");
        drawLabel(ctx2, "🏫 学校・公民館", 288, 74, "#1e40af");
        drawLabel(ctx2, "おちついたら しばらく過ごす", 288, 102, "#1e293b");
        break;
      }
      case "plant_dandelion": {
        ctx2.fillStyle = "#f0fdf4";
        ctx2.fillRect(0, 0, w, h);
        ctx2.fillStyle = "#86efac";
        ctx2.fillRect(0, 124, w, 32);
        ctx2.strokeStyle = "#15803d";
        ctx2.lineWidth = 4;
        ctx2.beginPath();
        ctx2.moveTo(64, 128);
        ctx2.lineTo(64, 68);
        ctx2.stroke();
        ctx2.fillStyle = "#ffffff";
        ctx2.beginPath();
        ctx2.arc(64, 62, 18, 0, Math.PI * 2);
        ctx2.fill();
        for (let i = 0; i < 4; i++) {
          const p = (t * 0.45 + i * 0.25) % 1;
          const sx = 82 + p * 255;
          const sy = 56 + Math.sin(p * 6 + i) * 14 + p * 56;
          ctx2.strokeStyle = "#64748b";
          ctx2.lineWidth = 1.5;
          ctx2.beginPath();
          ctx2.moveTo(sx, sy);
          ctx2.lineTo(sx, sy + 10);
          ctx2.moveTo(sx - 6, sy - 4);
          ctx2.lineTo(sx, sy);
          ctx2.lineTo(sx + 6, sy - 4);
          ctx2.stroke();
          ctx2.fillStyle = "#78350f";
          ctx2.beginPath();
          ctx2.arc(sx, sy + 11, 2.5, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "風に乗って 遠くへ たねを 運ぶよ！", 210, 26, "#15803d");
        break;
      }
      case "pinecone_humidity": {
        ctx2.fillStyle = "#fefce8";
        ctx2.fillRect(0, 0, w, h);
        const isDry = Math.sin(t * 1.4) > 0;
        drawRoundedBox(ctx2, 20, 20, 158, 120, 10, "#fff7ed", isDry ? "#f59e0b" : "#e2e8f0");
        drawLabel(ctx2, "☀️ 晴れ・かんそう", 99, 40, "#b45309");
        for (let r = 0; r < 4; r++) {
          ctx2.fillStyle = "#92400e";
          ctx2.beginPath();
          ctx2.ellipse(99 - 14, 60 + r * 14, 16, 5, -0.4, 0, Math.PI * 2);
          ctx2.ellipse(99 + 14, 60 + r * 14, 16, 5, 0.4, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "カサが開いて 種を飛ばす", 99, 128, "#78350f");
        drawRoundedBox(ctx2, 202, 20, 158, 120, 10, "#eff6ff", !isDry ? "#3b82f6" : "#e2e8f0");
        drawLabel(ctx2, "☔ 雨・しっけが高い", 281, 40, "#1d4ed8");
        ctx2.fillStyle = "#78350f";
        ctx2.beginPath();
        ctx2.ellipse(281, 82, 16, 28, 0, 0, Math.PI * 2);
        ctx2.fill();
        drawLabel(ctx2, "カサを閉じて 種をまもる", 281, 128, "#1e3a8a");
        break;
      }
      case "frog_lifecycle": {
        ctx2.fillStyle = "#ecfeff";
        ctx2.fillRect(0, 0, w, h);
        const step = Math.floor(t * 0.9) % 4;
        const stages = ["① たまご", "② おたまじゃくし", "③ 足がはえる", "④ カエルに変身"];
        stages.forEach((label, i) => {
          const bx = 14 + i * 90;
          drawRoundedBox(ctx2, bx, 28, 82, 98, 10, i === step ? "#dcfce7" : "#ffffff", i === step ? "#16a34a" : "#cbd5e1");
          drawLabel(ctx2, label, bx + 41, 114, "#1e293b");
        });
        ctx2.fillStyle = "#94a3b8";
        ctx2.beginPath();
        ctx2.arc(46, 66, 8, 0, Math.PI * 2);
        ctx2.arc(62, 72, 8, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = "#334155";
        ctx2.beginPath();
        ctx2.ellipse(140, 68, 10, 6, 0, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillRect(150, 66, 14, 3);
        ctx2.beginPath();
        ctx2.ellipse(230, 68, 10, 7, 0, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillRect(240, 67, 10, 3);
        ctx2.fillRect(232, 74, 4, 9);
        ctx2.fillStyle = "#22c55e";
        ctx2.beginPath();
        ctx2.ellipse(325, 70, 14, 10, 0, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = "#ffffff";
        ctx2.beginPath();
        ctx2.arc(319, 60, 4, 0, Math.PI * 2);
        ctx2.arc(331, 60, 4, 0, Math.PI * 2);
        ctx2.fill();
        break;
      }
      case "fish_gills": {
        ctx2.fillStyle = "#dbeafe";
        ctx2.fillRect(0, 0, w, h);
        ctx2.fillStyle = "#fb923c";
        ctx2.beginPath();
        ctx2.ellipse(190, 78, 82, 34, 0, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.beginPath();
        ctx2.moveTo(270, 78);
        ctx2.lineTo(310, 52);
        ctx2.lineTo(310, 104);
        ctx2.closePath();
        ctx2.fill();
        ctx2.fillStyle = "#1e293b";
        ctx2.beginPath();
        ctx2.arc(134, 68, 5, 0, Math.PI * 2);
        ctx2.fill();
        const gOpen = 3 + Math.sin(t * 4) * 2.5;
        ctx2.strokeStyle = "#dc2626";
        ctx2.lineWidth = 4;
        ctx2.beginPath();
        ctx2.arc(158, 78, 16, -0.7, 0.7);
        ctx2.stroke();
        ctx2.strokeStyle = "#9a3412";
        ctx2.lineWidth = 3;
        ctx2.beginPath();
        ctx2.arc(162 + gOpen, 78, 18, -0.8, 0.8);
        ctx2.stroke();
        for (let i = 0; i < 3; i++) {
          const x = 66 + (t * 40 + i * 16) % 44;
          ctx2.fillStyle = "#0284c7";
          ctx2.beginPath();
          ctx2.arc(x, 78, 4, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "口から水＋酸素 →", 72, 54, "#0369a1");
        drawLabel(ctx2, "えらで酸素を吸収！", 196, 26, "#b91c1c");
        drawLabel(ctx2, "えらぶたから水が出る", 238, 134, "#0369a1");
        break;
      }
      case "water_evaporation": {
        ctx2.fillStyle = "#e0f2fe";
        ctx2.fillRect(0, 0, w, h);
        ctx2.fillStyle = "#facc15";
        ctx2.beginPath();
        ctx2.arc(48, 36, 18, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = "#38bdf8";
        ctx2.beginPath();
        ctx2.ellipse(98, 132, 64, 14, 0, 0, Math.PI * 2);
        ctx2.fill();
        drawLabel(ctx2, "水たまり", 98, 136, "#ffffff");
        for (let i = 0; i < 4; i++) {
          const vy = 114 - (t * 36 + i * 20) % 72;
          ctx2.strokeStyle = "rgba(255,255,255,0.85)";
          ctx2.lineWidth = 2.5;
          ctx2.beginPath();
          ctx2.arc(74 + i * 16, vy, 4, 0, Math.PI * 2);
          ctx2.stroke();
        }
        drawLabel(ctx2, "↑ 水蒸気になって上へ", 112, 82, "#0369a1");
        drawRoundedBox(ctx2, 232, 22, 118, 34, 17, "#ffffff", "#94a3b8");
        drawLabel(ctx2, "冷えて 雲に！☁️", 291, 44, "#334155");
        for (let i = 0; i < 5; i++) {
          const ry = 60 + (t * 50 + i * 16) % 72;
          ctx2.fillStyle = "#0284c7";
          ctx2.beginPath();
          ctx2.arc(248 + i * 21, ry, 3.2, 0, Math.PI * 2);
          ctx2.fill();
        }
        drawLabel(ctx2, "雨になって 地面へ", 291, 144, "#0284c7");
        break;
      }
      case "thermos_vacuum": {
        ctx2.fillStyle = "#fffbeb";
        ctx2.fillRect(0, 0, w, h);
        drawRoundedBox(ctx2, 118, 22, 144, 114, 16, "#94a3b8", "#475569");
        drawRoundedBox(ctx2, 132, 34, 116, 90, 12, "#f8fafc", "#64748b");
        drawRoundedBox(ctx2, 146, 44, 88, 70, 8, "#fb923c", "#c2410c");
        drawLabel(ctx2, "あたたかい飲み物", 190, 82, "#ffffff");
        drawLabel(ctx2, "真空のすきま（熱を通さない!）", 190, 14, "#334155");
        const bounce = Math.abs(Math.sin(t * 3.5)) * 14;
        ctx2.fillStyle = "#ef4444";
        drawLabel(ctx2, "熱 ⛔", 92 + bounce * 0.4, 82, "#dc2626");
        drawLabel(ctx2, "⛔ 熱", 288 - bounce * 0.4, 82, "#dc2626");
        drawLabel(ctx2, "二重の壁のあいだが 真空だから 冷めにくい！", 190, 148, "#9a3412");
        break;
      }
    }
  }
  function mountMechanismDiagram(containerEl, diagramId) {
    const meta = DIAGRAM_META[diagramId];
    containerEl.innerHTML = furiHtml(`
    <div class="mech-diagram-card">
      <div class="mech-diagram-head">🎬 ${meta.title}</div>
      <canvas class="mech-diagram-canvas" width="380" height="156"></canvas>
      <p class="mech-diagram-caption">${meta.caption}</p>
    </div>
  `);
    const canvas2 = containerEl.querySelector(".mech-diagram-canvas");
    if (!canvas2) return () => {
    };
    const ctx2 = canvas2.getContext("2d");
    if (!ctx2) return () => {
    };
    let rafId = 0;
    let running = true;
    const start = performance.now();
    const tick = (now) => {
      if (!running) return;
      const t = (now - start) / 1e3;
      renderDiagramFrame(ctx2, canvas2.width, canvas2.height, diagramId, t);
      rafId = requestAnimationFrame(tick);
    };
    renderDiagramFrame(ctx2, canvas2.width, canvas2.height, diagramId, 0);
    rafId = requestAnimationFrame(tick);
    return () => {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }

  // src/data/discoveries.ts
  var R14 = 24;
  var R24 = 48;
  var BASE_DISCOVERIES = [
    // ================= 生き物図鑑 (10) =================
    {
      id: "monarch_butterfly",
      name: "モンシロチョウ",
      category: "creatures",
      area: "park",
      tx: 11,
      ty: R14 + 8,
      propType: "butterfly",
      summary: "白い羽に黒い模様がある、町でもおなじみのちょうちょ。花のみつを吸いにやってきます。",
      trivia: "モンシロチョウの幼虫（アオムシ）はキャベツやブロッコリーの葉っぱが大好き。前足ではなく「足の裏」で葉の味を感じているよ！",
      comments: {
        riku: "ひらひら舞っていて、追いかけるとついどこまでも歩いちゃうな！",
        sora: "ふわっと飛んでるのに、意外とすばやくてびっくりだぜ！",
        kai: "羽の白い部分は小さな「りんぷん」でできていて、光を反射しているんだよ。",
        saku: "白い羽がドレスみたいでかわいいね♪ お花とお似合い！",
        tsuki: "わぁ、同じ花のまわりをくるくる回ってる！ みつがおいしいのかな。",
        nami: "春や初夏の公園で出会えると、あたたかい季節だなあとほっとしますね。"
      }
    },
    {
      id: "pond_duck",
      name: "カルガモの親子",
      category: "creatures",
      area: "park",
      tx: 22,
      ty: R14 + 9,
      propType: "duck",
      summary: "公園の池を仲よく泳ぐカルガモたち。水草や小魚をさがしながら、すいすい進みます。",
      trivia: "カルガモの羽には油がついていて水をはじくから、ずっと浮いていられるんだ。足の水かきで力強く水をけって進むよ！",
      comments: {
        riku: "一列になって池をパトロールしてるみたいでかっこいい！",
        sora: "すいすい泳いで気持ちよさそう！ 競走したら速そうだぞ！",
        kai: "水かきのおかげで、水を後ろに押す力が大きくなるんだね。",
        saku: "みんなで並んで泳ぐ姿、見ているだけで笑顔になっちゃうね♪",
        tsuki: "ぴよぴよ、小ガモたちもお母さんのあとをしっかりついていってるよ！",
        nami: "おうちから公園におさんぽに来るたび、元気にしているか見守りたくなります。"
      }
    },
    {
      id: "sparrow",
      name: "まちのスズメ",
      category: "creatures",
      area: "plaza",
      tx: 52,
      ty: R14 + 16,
      propType: "sparrow",
      summary: "チュンチュンと元気に鳴く小さな野鳥。人の暮らしのすぐそばでくらしています。",
      trivia: "スズメが地面を歩くときは、両足をそろえてピョンピョン跳ねるよ。おうちの屋根のすきまなどに巣をつくるのが得意！",
      comments: {
        riku: "ピョンピョン跳ねて、広場の様子をよく知ってそうだなあ！",
        sora: "あはは、近づいたらサッと逃げられた！ 反射神経いいな！",
        kai: "ほっぺたの黒い斑点模様が、スズメの大きな特徴なんだよ。",
        saku: "朝から元気におしゃべりしていて、町のムードメーカーだね！",
        tsuki: "おなかの羽がふっくらしていてかわいいね。虫や木の実も食べるんだよ。",
        nami: "昔から人の近くで生きている鳥さん。声を聞くと今日も平和だなって感じます。"
      }
    },
    {
      id: "cat_calico",
      name: "みけねこ「ミケ」",
      category: "creatures",
      area: "residential",
      tx: 19,
      ty: R24 + 5,
      propType: "cat",
      summary: "住宅街のひなたでゴロゴロしている三毛猫。おさんぽ中の人たちに大人気です。",
      trivia: "白・茶・黒の三色をもつ三毛猫は、遺伝のしくみからほとんどがメスなんだって。日向ぼっこは体温を守る大事な時間！",
      comments: {
        riku: "いいおひるねスポットを知ってるんだね、ミケ！",
        sora: "おおっ、気持ちよさそうに寝てる！ ちょっとうらやましいぞ！",
        kai: "三毛猫の毛色の決まり方は、とても不思議な遺伝の仕組みになっているんだよ。",
        saku: "ふわふわでかわいい〜！ このへんのアイドルだね♪",
        tsuki: "ぽかぽかの太陽の下で、耳だけピクッと動かしてるよ。",
        nami: "近所のみんなに可愛がられていて、この通りの守り神みたいですね。"
      }
    },
    {
      id: "beetle_bush",
      name: "ナナホシテントウ",
      category: "creatures",
      area: "residential",
      tx: 8,
      ty: R24 + 15,
      propType: "ladybug",
      summary: "真っ赤な背中に7つの黒い点があるテントウムシ。植物の葉の上でお休み中。",
      trivia: "「天道虫」と書くのは、太陽（お天道さま）に向かって上へ登ってから飛び立つ習性があるからだよ！",
      comments: {
        riku: "小さくてもしっかりした模様！ 探検家バッジみたいだ！",
        sora: "指先にとまって、てっぺんまで登ったらパッと飛んでいくんだよな！",
        kai: "アブラムシを食べてくれるから、お花や野菜を守る益虫なんだ。",
        saku: "赤と黒の水玉模様、ブローチにしたいくらいおしゃれ！",
        tsuki: "7つの星がきれいに並んでる！ 葉っぱの裏から出てきたのかな。",
        nami: "植木鉢の植物を元気にしてくれる、小さな助っ人ですね。"
      }
    },
    {
      id: "stag_beetle",
      name: "森のクワガタムシ",
      category: "creatures",
      area: "forest",
      tx: 9,
      ty: 8,
      propType: "stag_beetle",
      summary: "立派な大あごをもつツヤツヤのクワガタムシ。クヌギやコナラの樹液が大好きです。",
      trivia: "クワガタムシの大あごは、エサ場やなわばりを守るための大事な武器。夜に活発に動き、昼間は木のすきまでじっと休んでいるよ！",
      comments: {
        riku: "うわあ、かっこいい大あご！ 森の探検ならではのビッグ発見だ！",
        sora: "すげーっ！ 強そうなクワガタだ！ そっと観察しようぜ！",
        kai: "かたい外骨格で体を守っているんだ。樹液の甘いにおいを触角でかぎ分けるよ。",
        saku: "ピカピカ光ってて、森のナイトさまみたいだね♪",
        tsuki: "びっくりさせないように静かに見てみよう。樹液をおいしそうに吸ってるよ。",
        nami: "豊かな森が残っているからこそ出会える、すてきな昆虫ですね。"
      }
    },
    {
      id: "forest_owl",
      name: "森のフクロウの巣箱",
      category: "creatures",
      area: "forest",
      tx: 7,
      ty: 17,
      propType: "birdhouse",
      summary: "木かげに掛けられた木の巣箱から、まるい瞳の小さなフクロウがのぞいています。",
      trivia: "フクロウの羽のふちはギザギザの柔らかい構造になっていて、飛ぶときにほとんど羽音がしないんだよ！ 首も約270度まで回るんだ。",
      comments: {
        riku: "森の静かな見張り番みたい！ 目がくりくりしてるね！",
        sora: "音も立てずに飛べるなんて、まるで森の忍者みたいだぜ！",
        kai: "左右の耳の位置がすこしずれていて、音の方向を立体的に聞き分けられるんだ。",
        saku: "ふわふわの羽でこっちを見てる〜！ かわいいね♪",
        tsuki: "ホーホーって優しい声で鳴くんだよ。森の仲間たちを見守っているみたい。",
        nami: "鳥たちが安心して子育てできるように、町の人が巣箱をかけてくれたんですね。"
      }
    },
    {
      id: "river_sweetfish",
      name: "川を泳ぐアユの群れ",
      category: "creatures",
      area: "riverside",
      tx: 38,
      ty: 12,
      range: 98,
      propType: "fish",
      summary: "すきとおった川の水の中を、きらりと銀色に光りながら泳ぐアユの群れ。",
      trivia: "アユは「香魚（こうぎょ）」とも呼ばれ、スイカやキュウリに似たさわやかな香りがするんだ。川底の石についたコケを食べて育つよ！",
      comments: {
        riku: "桟橋から見下ろすと、キラキラ光って泳ぐのがはっきり見えるね！",
        sora: "流れに負けずにスイスイ泳いでる！ すごいパワーだぜ！",
        kai: "アユがいる川は水がきれいな証拠。海と川を行き来する回遊魚なんだよ。",
        saku: "太陽の光がうろこに反射して、川の中が宝石箱みたいだね♪",
        tsuki: "石のコケをはむはむ食べてるのかな。元気いっぱいに泳いでるよ！",
        nami: "町のみんなが川をきれいに保っているおかげで、魚たちも安心して暮らせますね。"
      }
    },
    {
      id: "water_strider",
      name: "水辺のアメンボ",
      category: "creatures",
      area: "riverside",
      tx: 56,
      ty: 13,
      propType: "water_strider",
      summary: "長い足で水面をすべるようにスイスイ進むアメンボ。ヨシの葉かげがお気に入りです。",
      trivia: "アメンボが水に沈まないのは、足先に細かな毛がびっしり生えて水をはじき、「表面張力」をうまく使っているからだよ！",
      comments: {
        riku: "水面をスケートみたいにすべってる！ 見てて飽きないなあ！",
        sora: "ぴゅーっと一気に進んでかっこいい！ 水上ダッシュだ！",
        kai: "表面張力のおかげで水面がうすい膜のようになり、軽い体を支えているんだ。",
        saku: "スイ〜ッと動くたびに小さな丸い影が水底にうつってきれい♪",
        tsuki: "名前の「アメンボ」は、体からほんのり甘いアメの香りがするからなんだって！",
        nami: "静かな川辺の風景にぴったりの、涼やかな生きものですね。"
      }
    },
    {
      id: "school_dragonfly",
      name: "校庭の赤トンボ",
      category: "creatures",
      area: "school",
      tx: 72,
      ty: R14 + 17,
      propType: "dragonfly",
      summary: "日当たりのよい校庭の上空を、すーっと滑空する真っ赤なアキアカネ（赤トンボ）。",
      trivia: "トンボは4枚の羽を別々に動かせるから、空中でピタッと止まる「ホバリング」や後ろ向きに飛ぶこともできるんだよ！",
      comments: {
        riku: "棒の先にとまって辺りを見わたしてる！ 飛行の名人だね！",
        sora: "すごいスピードでターンしたぞ！ 空のアクロバットみたいだ！",
        kai: "大きな複眼には2万個以上の小さなレンズが集まっていて、ほぼ360度見渡せるんだ。",
        saku: "夕方の空に赤トンボが飛ぶと、なんだか詩みたいできれいだね♪",
        tsuki: "夏は涼しい山で過ごして、季節が変わると町へ下りてくるんだよ。",
        nami: "校庭を飛び回る姿を見ると、季節のうつろいをしみじみ感じますね。"
      }
    },
    // ================= 植物図鑑 (8) =================
    {
      id: "tulip_bed",
      name: "公園のチューリップ花壇",
      category: "plants",
      area: "park",
      tx: 12,
      ty: R14 + 13,
      propType: "flowerbed",
      summary: "赤・黄・ピンクのチューリップがずらりと並ぶ花壇。町の人が手入れしています。",
      trivia: "チューリップは気温があたたかくなると花びらを開き、涼しい夜になるとそっと花を閉じる性質があるんだよ！",
      comments: {
        riku: "カラフルで遠くからでもすぐ見える！ 公園の目印になるね。",
        sora: "赤も黄色も元気が出る色だな！ 並んでるとパワーをもらえるぜ！",
        kai: "花びらが温度の変化を感じて開閉する「温度傾性」っていう仕組みだよ。",
        saku: "花束みたいにきれい！ おともだちにも教えてあげたいな♪",
        tsuki: "甘い香りがほのかにして、虫たちも嬉しそうに集まってきてるよ！",
        nami: "花壇を毎日お手入れしてくれる町の方々のやさしさが伝わりますね。"
      }
    },
    {
      id: "clover_patch",
      name: "シロツメクサと四つ葉",
      category: "plants",
      area: "park",
      tx: 7,
      ty: R14 + 20,
      propType: "clover",
      summary: "芝生いっぱいに広がるシロツメクサ。よく見ると四つ葉がまじっていることも！",
      trivia: "「シロツメクサ（白詰草）」の名前は、昔ガラス製品を運ぶときのクッション（詰め物）に使われていたことからついたんだ。",
      comments: {
        riku: "よし、探検家の目で四つ葉のクローバーを探してみよう！",
        sora: "おっ、見つけたらいいことありそう！ 全力でさがすぞー！",
        kai: "シロツメクサの根っこには空気中の窒素を取り込む菌が住んでいて、土を豊かにするんだ。",
        saku: "お花でかんむりを作るのも楽しいよね♪ ひとつ編んでみたいな！",
        tsuki: "葉っぱのじゅうたんがふかふか！ あっ、あそこに四つ葉があるかも！",
        nami: "のんびり座ってくつろぐのにぴったりな、やさしい緑のじゅうたんですね。"
      }
    },
    {
      id: "plaza_zelkova",
      name: "広場のシンボルツリー",
      category: "plants",
      area: "plaza",
      tx: 37,
      ty: R14 + 8,
      propType: "bigtree",
      summary: "中央広場のすみに立つ大きなケヤキの木。暑い日も涼しい木かげをつくります。",
      trivia: "ケヤキの枝は空に向かってほうきのように広がる形が特徴。根を深く広く張るから、大きな風にも負けないんだよ！",
      comments: {
        riku: "すごく背が高い！ 町のどこからでも見えるランドマークだね！",
        sora: "この木の下でひと休みしてから、次のエリアへダッシュだ！",
        kai: "木陰が涼しいのは、葉っぱが光をさえぎるだけでなく「蒸散」で熱をうばうからなんだ。",
        saku: "みんなの待ち合わせにぴったり！ 「大きな木の下でね」って言いやすいよ。",
        tsuki: "幹にさわると、ずっと昔から町を見守ってきたあたたかさを感じるよ。",
        nami: "季節ごとに葉の色が変わって、町の人たちに季節を教えてくれる大切な木ですね。"
      }
    },
    {
      id: "potted_hydrangea",
      name: "軒先のアジサイ",
      category: "plants",
      area: "residential",
      tx: 13,
      ty: R24 + 15,
      propType: "hydrangea",
      summary: "住宅街のおうちの玄関先に置かれた、青と紫のまるいアジサイの花。",
      trivia: "実はアジサイの花びらに見える部分は「がく」という葉っぱの仲間！ 土の性質（酸性かアルカリ性か）で青やピンクに色が変わるよ。",
      comments: {
        riku: "おうちによって青っぽかったり紫だったり、見て回るのが楽しいね！",
        sora: "雨の日でもパッと映えてきれいな花だよな！",
        kai: "土に含まれるアルミニウムの溶け方で花の色が変わるなんて、自然の実験室だね！",
        saku: "手まりみたいにころんとしてて、とっても上品でかわいい♪",
        tsuki: "しずくが乗ったアジサイって、宝石みたいにキラキラして見えるんだ。",
        nami: "玄関先にお花があると、通りを歩く人の心までパッと明るくなりますね。"
      }
    },
    {
      id: "greengrocer_veggies",
      name: "八百屋さんの旬やさい",
      category: "plants",
      area: "shopping",
      tx: 55,
      ty: R24 + 5,
      propType: "veggiestall",
      summary: "商店街の八百屋さんに並んだ、真っ赤なトマトやみずみずしい葉物やさい。",
      trivia: "太陽の光をたっぷり浴びて育った「旬」の野菜は、栄養も甘みもぐんとアップ！ 色がこい野菜ほど元気な証拠だよ。",
      comments: {
        riku: "探検のおべんとうに、新鮮なトマトを入れたくなるなあ！",
        sora: "うわっ、色ツヤがすごい！ 食べたらエネルギー満タンになりそう！",
        kai: "野菜の赤い色素リコピンや緑のクロロフィルは、植物が自分を守るための成分なんだよ。",
        saku: "お店の人おすすめのレシピを聞くのも、商店街の楽しみのひとつだよね！",
        tsuki: "葉っぱがシャキッとしていて、育てた畑の土の元気が伝わってくるね！",
        nami: "今夜の晩ごはん、このお野菜で温かいスープを作りたくなりますね。"
      }
    },
    {
      id: "acorn_oak",
      name: "どんぐりとコナラの木",
      category: "plants",
      area: "forest",
      tx: 21,
      ty: 8,
      range: 98,
      propType: "acorn_tree",
      summary: "森の中でたくさん実をつけるコナラの木。足もとにはぼうしをかぶったどんぐりがころころ！",
      trivia: "どんぐりの「ぼうし」は殻斗（かくと）と呼ばれ、実が育つまでやさしく守っているんだ。リスやカケスが運んで森を広げるよ！",
      comments: {
        riku: "ぴかぴかのどんぐりを拾うと、なんだか宝物を見つけた気分になるね！",
        sora: "どんぐりゴマを作って勝負しようぜ！ 絶対まけないぞ！",
        kai: "どんぐりの中には新しい芽が出るためのデンプンがぎっしり詰まっているんだよ。",
        saku: "ぼうしつきのどんぐり、並べて飾ったらすごくかわいいね♪",
        tsuki: "森の動物たちにとって大切なごちそう！ いくつか残しておいてあげようね。",
        nami: "季節の工作にも使える、森からのやさしい贈り物ですね。"
      }
    },
    {
      id: "courtyard_ginkgo",
      name: "図書館のイチョウの木",
      category: "plants",
      area: "library",
      tx: 86,
      ty: 18,
      range: 98,
      propType: "ginkgo_tree",
      summary: "図書館の中庭にそびえる大きなイチョウの木。扇形の葉っぱが風にそよぎます。",
      trivia: "イチョウは恐竜がいた時代から姿がほとんど変わっていない「生きた化石」なんだ。水分を多く含み火に強いため、街路樹にも選ばれるよ！",
      comments: {
        riku: "恐竜の時代からある木なんだって！ 歴史を感じるなあ！",
        sora: "風が吹くと扇形の葉っぱがヒラヒラ舞ってかっこいいな！",
        kai: "イチョウの葉の葉脈は枝分かれしながら平行に伸びる「二又脈」という珍しい形なんだ。",
        saku: "本にしおりとして挟んだら、おしゃれな読書タイムになりそう♪",
        tsuki: "太陽の光をすかしたイチョウの葉、黄金色みたいに明るくてきれいだよ！",
        nami: "静かな図書館の中庭で、季節の移り変わりをそっと教えてくれますね。"
      }
    },
    {
      id: "sunflower_garden",
      name: "理科の観察・ヒマワリ畑",
      category: "plants",
      area: "school",
      tx: 85,
      ty: R14 + 8,
      range: 96,
      propType: "sunflower_bed",
      summary: "学校の観察園でぐんぐん背をのばすヒマワリたち。大きな黄色い花が元気いっぱいです！",
      trivia: "実はヒマワリの大きな花びらに見えるのは1つの花ではなく、真ん中に何百個もの小さな花が集まってできている「頭状花序」なんだよ！",
      comments: {
        riku: "ぼくの背より高く伸びそう！ 毎日観察日記をつけたくなるね！",
        sora: "太陽に向かってドンと咲いてて、見てるだけで元気百倍だぜ！",
        kai: "真ん中の種の並び方は、すき間なく詰め込める「フィボナッチ数列」のらせんになっているんだ！",
        saku: "ニコニコ笑ってるみたいでかわいい♪ 学校のアイドルだね！",
        tsuki: "ミツバチも花粉を集めに来てるよ。夏のおひさまのエネルギーがいっぱい！",
        nami: "子どもたちが毎日水やりをして育てた、愛情たっぷりの花壇ですね。"
      }
    },
    // ================= 町の発見 (12) =================
    {
      id: "plaza_bulletin",
      name: "まちの掲示板",
      category: "town",
      area: "plaza",
      tx: 47,
      ty: R14 + 6,
      propType: "bulletin",
      summary: "お祭りのお知らせや迷子ネコの情報、手描きマップが貼られた町の情報ボード。",
      trivia: "みんなで情報を共有する掲示板は、インターネットがない昔から町のつながりを支えてきた大切なしくみだよ！",
      comments: {
        riku: "おっ、9つのエリアの地図が貼ってある！ ぜんぶ歩いてみようぜ！",
        sora: "今度の週末にイベントがあるって！ みんなで行こうぜ！",
        kai: "情報を一か所に集めて見やすく整理すると、多くの人に伝わりやすくなるね。",
        saku: "カラフルなチラシがいっぱい！ 見るだけでワクワクしちゃう♪",
        tsuki: "「公園のヒマワリが咲きました」っていう手書きメモも貼ってあるよ！",
        nami: "町の人がお互いに助け合う気持ちが集まった、温かい掲示板ですね。"
      }
    },
    {
      id: "park_swing",
      name: "木かげのブランコ",
      category: "town",
      area: "park",
      tx: 7,
      ty: R14 + 13,
      propType: "swing",
      summary: "公園の子どもたちに大人気のブランコとすべり台。木かげにあって快適です。",
      trivia: "ブランコは「振り子」の運動！ 一番低いところを通るときがいちばん速くて、ひざを曲げて立ちこぎすると大きく揺れるよ。",
      comments: {
        riku: "高いところまでこぐと、遠くの屋根まで見わたせそう！",
        sora: "よっしゃ！ 誰がいちばん高くこげるか競争したくなるな！",
        kai: "重心の位置を上下させることで揺れが大きくなる、物理の応用なんだよ！",
        saku: "おともだちと並んでおしゃべりしながらこぐの、楽しいよね♪",
        tsuki: "こぐたびに木の葉のすきまから風がふいてきて気持ちいい〜！",
        nami: "遊具のまわりが安全なように、地面がやわらかく整えられていますね。"
      }
    },
    {
      id: "red_mailbox",
      name: "レトロな丸型ポスト",
      category: "town",
      area: "residential",
      tx: 11,
      ty: R24 + 9,
      propType: "mailbox",
      minigameId: "job_delivery",
      summary: "住宅街の かどに たつ あかい 郵便ポスト。とおくの まちへ おてがみを とどける まどぐちです。",
      trivia: "日本の ポストが あかいのは、とおくからでも ひと目で わかるように するため。はいたつやさんが きまった 時間に あつめて とどけてくれるよ！",
      comments: {
        riku: "ここから遠くの町まで手紙が旅していくんだね。ちょっとロマンがあるな！",
        sora: "真っ赤な色がパッと目立って、待ち合わせの目印にもバッチリだ！",
        kai: "郵便番号を読み取る機械のおかげで、たくさんのお手紙を正確かつ高速に分けられるんだ。",
        saku: "手書きのお手紙って、もらうとうれしくなるよね！ 絵はがき出そうかな♪",
        tsuki: "ポストの上に季節のシールが少し貼ってあって、なんだか親しみがあるね。",
        nami: "雨が降っても中のお手紙がぬれないように、投函口にひさしがついているんですよ。"
      }
    },
    {
      id: "bakery_display",
      name: "焼きたてパン屋さん",
      category: "town",
      area: "shopping",
      tx: 38,
      ty: R24 + 6,
      propType: "bakery",
      summary: "いい香りをただよわせる商店街のパン屋さん。メロンパンやクロワッサンが人気！",
      trivia: "パンがふっくらふくらむのは「イースト（酵母）」という微生物が炭酸ガスを出しているから。焼くと香ばしいきつね色になるよ！",
      comments: {
        riku: "焼きたてのいい匂い！ 探検の途中のおやつにぴったりだね！",
        sora: "うおー、メロンパンがこっちを見てる気がする！ おなかすいたー！",
        kai: "発酵のときにできる気泡が、焼いたあとのふわふわ食感を生むんだよ。",
        saku: "サクサクのクロワッサンと甘いクリームパン、どっちにするか迷っちゃう〜！",
        tsuki: "小麦のいい香り！ 朝の時間に通ると特に幸せな気分になるね。",
        nami: "毎日早起きしてパンを焼いてくれるお店の方に感謝ですね。"
      }
    },
    {
      id: "recycling_station",
      name: "まちのリサイクルステーション",
      category: "town",
      area: "shopping",
      tx: 56,
      ty: R24 + 14,
      propType: "recycling",
      summary: "ビン・カン・紙パックが色分けされた分別ボックス。町のエコ活動を支えています。",
      trivia: "アルミ缶をリサイクルすると、新しく鉱石から作るのに比べてなんと約97%もエネルギーを節約できるんだって！",
      comments: {
        riku: "色分けやイラストがついていて、子どもでも迷わず分別できるね！",
        sora: "シュッと正しく分けて入れると、なんだかスッキリ気持ちいいぜ！",
        kai: "紙パックはトイレットペーパーに、ペットボトルは服の繊維にも生まれ変わるんだよ。",
        saku: "みんながきれいに洗って入れているから、商店街もピカピカだね！",
        tsuki: "木や資源を大切にすることが、森や生きものたちを守ることにつながるんだね。",
        nami: "暮らしのちょっとした心がけが、町全体を気持ちよく保ってくれています。"
      }
    },
    {
      id: "arch_bridge",
      name: "かわべの木の橋",
      category: "town",
      area: "riverside",
      tx: 46,
      ty: 10,
      range: 92,
      propType: "bridge_sign",
      summary: "川の両岸を結ぶあたたかな木の橋。歩くとコツコツと心地よい足音がひびきます。",
      trivia: "橋の下の柱（橋脚）は、水の流れを受け流しやすい形に工夫されているんだ。雨で川の水が増えても丈夫に支えられるよ！",
      comments: {
        riku: "橋の真ん中から川を見わたすと、風が通って最高の見晴らしだね！",
        sora: "ここを渡って北の森までひとっ走りしたくなるぜ！",
        kai: "板を並べて重さを均等に分散する構造になっているから、大勢が渡っても安全なんだ。",
        saku: "夕方に橋の上から川面を見ると、オレンジ色にきらめいてロマンチックだよ♪",
        tsuki: "橋の上から魚や鳥たちをそっと観察するのが大好き！",
        nami: "昔から町の人たちが毎日行き来してきた、思い出いっぱいの橋ですね。"
      }
    },
    {
      id: "library_books",
      name: "図書館のえほん・図鑑コーナー",
      category: "town",
      area: "library",
      tx: 77,
      ty: 9,
      range: 96,
      propType: "book_kiosk",
      summary: "図書館の入り口に置かれた、だれでも自由に読める「まちかど文庫」と図鑑コーナー。",
      trivia: "図書館の本には「日本十進分類法」という番号がついていて、自然・歴史・物語などテーマごとに探しやすく並んでいるんだよ！",
      comments: {
        riku: "探検で見つけた虫や星のことを、ここで図鑑で調べられるんだね！",
        sora: "冒険の本もスポーツの本もずらり！ どれから読もうか迷うぜ！",
        kai: "分類番号のルールを知ると、何万冊もの中から目的の本をすぐに見つけられるよ。",
        saku: "中庭のベンチで好きな絵本を読む時間って、とってもぜいたくだよね♪",
        tsuki: "植物図鑑をひらいたら、森で見かけた木の実の名前がわかったよ！",
        nami: "みんなで大切に借りて返すことで、たくさんの本を分かち合える素敵な仕組みですね。"
      }
    },
    {
      id: "history_monument",
      name: "町の歴史の石碑",
      category: "town",
      area: "library",
      tx: 69,
      ty: 11,
      range: 92,
      propType: "history_stone",
      summary: "図書館の西側に静かにたたずむ石碑。この町ができたころの物語が刻まれています。",
      trivia: "昔の町は、川の水運や森の木、きれいな湧き水など、自然の恵みがある場所に人々が集まって発展していったんだよ！",
      comments: {
        riku: "むかしの人たちも、この川や森のそばで暮らしていたんだね！",
        sora: "長い歴史がある町なんだな！ なんだか誇らしくなってくるぜ！",
        kai: "石に文字を刻んでおくと、紙よりもずっと長い年月、後の世代に記録を残せるんだ。",
        saku: "昔のお祭りのことも書いてあるよ！ 今も続いてるって素敵だね♪",
        tsuki: "広場の大木も、この石碑と同じくらい昔から町を見守ってきたのかな。",
        nami: "先人の知恵や思いを知ると、今の町がもっと愛おしく感じられますね。"
      }
    },
    {
      id: "sports_bar",
      name: "校庭の鉄棒とトラック",
      category: "town",
      area: "school",
      tx: 85,
      ty: R14 + 16,
      range: 96,
      propType: "horizontal_bar",
      summary: "高さのちがう3連の鉄棒と、白いラインが引かれた校庭のランニングトラック。",
      trivia: "鉄棒の逆上がりは、腕の力だけでなく「おへそを鉄棒に近づけて回る」と回転半径が小さくなり、ぐっと回りやすくなるよ！",
      comments: {
        riku: "よし、逆上がりにチャレンジしてみようかな！ 体がポカポカするね！",
        sora: "おっ、鉄棒とトラックだ！ みんなでリレー対決したら盛り上がるぞー！",
        kai: "回転の軸に重心を近づけるほど速く回れる「角運動量保存」のコツが使えるんだ。",
        saku: "放課後にみんなで練習して、できるようになったときの笑顔って最高だよね♪",
        tsuki: "広い校庭の空を見上げると、雲の形までくっきり見えて気持ちいいよ。",
        nami: "低・中・高と3つの高さがあって、どの学年の子も安全に使える工夫ですね。"
      }
    },
    {
      id: "local_train",
      name: "まちを走るローカル電車",
      category: "town",
      area: "station",
      tx: 79,
      ty: R24 + 17,
      range: 118,
      propType: "train_car",
      summary: "駅前ホームに停車している2両編成のローカル電車。となりの町や海辺へもつながっています。",
      trivia: "電車は鉄のレールの上を鉄の車輪で走るため摩擦がとても小さく、少ないエネルギーでたくさんの人や荷物を運べるんだよ！",
      comments: {
        riku: "いつかこの電車に乗って、もっと遠くの町まで大冒険してみたいな！",
        sora: "ガタンゴトンって響きがいいよな！ 発車のベルを聞くとワクワクするぜ！",
        kai: "レールと車輪の摩擦が少ないぶん、ブレーキの距離を計算して正確に止める技術がすごいんだ。",
        saku: "かわいいツートンカラーの車体だね♪ 窓から見る景色もきっと素敵！",
        tsuki: "線路沿いには季節の花が咲いていて、車窓から自然を楽しめるんだよ。",
        nami: "通勤や通学、お買い物まで、町の暮らしを毎日支えてくれる頼もしい電車ですね。"
      }
    },
    {
      id: "bus_stop_rotary",
      name: "駅前ロータリーのまちバス",
      category: "town",
      area: "station",
      tx: 70,
      ty: R24 + 6,
      range: 100,
      propType: "bus_stop",
      summary: "駅前ロータリーのバス停に停まった町内循環バス。屋根つきベンチで雨の日も安心です。",
      trivia: "駅前ロータリーが丸い形をしているのは、大きなバスがバックせずにぐるっと安全に向きを変えて出発できるようにするためだよ！",
      comments: {
        riku: "ロータリーをくるっと回って出発するんだね！ 考えられたデザインだ！",
        sora: "よし、つぎのバスに乗ったら町のすみずみまでビューンと行けそうだぜ！",
        kai: "段差の低い「ノンステップバス」なら、お年寄りやベビーカーでも乗り降りしやすいんだ。",
        saku: "運転手さんが笑顔であいさつしてくれると、お出かけがもっと楽しくなるね♪",
        tsuki: "みんなでバスに乗れば車の数が減って、町の空気もきれいなまま守れるね。",
        nami: "雨の日でも濡れずに待てる屋根やベンチ、使う人への優しさが詰まっていますね。"
      }
    },
    {
      id: "station_timetable",
      name: "駅前の時刻表と路線図",
      category: "town",
      area: "station",
      tx: 84,
      ty: R24 + 11,
      range: 96,
      propType: "timetable_board",
      summary: "電車とバスの発車時刻や、乗り継ぎルートが一目でわかる駅前の案内ボード。",
      trivia: "時刻表では「平日」と「土・休日」で色が分けられていることが多いよ。朝の通勤・通学時間帯は本数が増える工夫もあるんだ！",
      comments: {
        riku: "次の電車まであと何分かすぐ分かる！ 旅の計画を立てるみたいで楽しいね！",
        sora: "よし、時刻表をチェックして乗り遅れないようにダッシュだ！",
        kai: "横軸が「分」、縦軸が「時」の表にすると、1日のダイヤ全体をコンパクトに見渡せるんだ。",
        saku: "路線図に色分けされた駅名が並んでて、見ているだけでも旅行気分になるね♪",
        tsuki: "山の駅や海の駅の名前が載ってるよ。どんな生きものがいるのかなあ。",
        nami: "色や大きな文字で分かりやすくまとめられていて、初めて来た人にも親切ですね。"
      }
    },
    // ================= 不思議図鑑 (10) =================
    {
      id: "plaza_fountain",
      name: "中央広場の噴水と虹",
      category: "wonders",
      area: "plaza",
      tx: 47,
      ty: R14 + 11,
      propType: "fountain",
      summary: "中央広場のシンボルである噴水。太陽の光が水しぶきにあたると小さな虹が見えます！",
      trivia: "太陽の光はいろんな色がまざった白い光。水のつぶを通るときに色ごとに曲がる角度がちがうため、7色の虹に分かれるんだよ！",
      comments: {
        riku: "あっ、太陽を背にして見たら小さな虹がきらっと見えたよ！",
        sora: "しぶきがキラキラしてて最高だな！ 広場のど真ん中って感じ！",
        kai: "光の「屈折」と「反射」がつくり出す、きれいなプリズム現象だね！",
        saku: "水の音って涼しくて心地いいよね♪ 待ち合わせが楽しくなる場所！",
        tsuki: "水のつぶひとつひとつが光を集めて、まるで宝石が舞っているみたい！",
        nami: "町のみんなが集まっておしゃべりする、すてきなオアシスですね。"
      }
    },
    {
      id: "pond_ripples",
      name: "水面の波紋のひみつ",
      category: "wonders",
      area: "park",
      tx: 19,
      ty: R14 + 10,
      propType: "dock",
      summary: "池のほとりの木道から見える、まんまるく広がる水面の波紋。",
      trivia: "波はどの方向にも同じ速さで進むから、しずくが落ちた点を中心にきれいな「同心円」になって広がっていくんだよ！",
      comments: {
        riku: "ぽちゃん、と波紋が広がるのがずーっと見ていられるなあ。",
        sora: "二つの波紋がぶつかっても、すり抜けて広がっていくのがおもしろい！",
        kai: "水面にできる波は、水が横に運ばれるのではなく上下の揺れが伝わっている現象なんだ。",
        saku: "空の青さが水面にうつって、波といっしょにキラキラゆれてるよ♪",
        tsuki: "アメンボや風が起こした小さな波も、ちゃんとまるく広がっていくんだね。",
        nami: "静かな水面をながめていると、心がすっと落ち着いてきますね。"
      }
    },
    {
      id: "curve_mirror",
      name: "まちかどのカーブミラー",
      category: "wonders",
      area: "residential",
      tx: 21,
      ty: R24 + 8,
      propType: "mirror",
      summary: "住宅街の見通しのよい角に立つ丸いミラー。曲がり角の向こうまで映ります。",
      trivia: "鏡の表面が外側にふくらんだ「凸面鏡（とつめんきょう）」になっているから、普通の平らな鏡よりもずっと広い範囲が映るよ！",
      comments: {
        riku: "角を曲がる前に、向こうから誰か来ないかチェックできる便利なアイテムだ！",
        sora: "のぞくと自分の顔がちょっと小さく広く映っておもしろいよな！",
        kai: "凸面鏡は光を広げる性質があるから、死角を減らして安全を守るのに最適なんだ。",
        saku: "みんなが安心してすれ違えるように、毎日がんばってくれてるんだね！",
        tsuki: "街路樹や空もまるくぎゅっと映っていて、小さな絵みたいだよ！",
        nami: "お散歩のときは、カーブミラーを見て安全確認する習慣が大切ですね。"
      }
    },
    {
      id: "clock_sundial",
      name: "広場の日時計と影",
      category: "wonders",
      area: "plaza",
      tx: 55,
      ty: R14 + 9,
      propType: "sundial",
      summary: "太陽の 位置と 影の 向きで 時刻が わかる 広場の 日時計。朝は 西へ 長く、昼は 北へ 短く、夕方は 東へ 長く 影が のびます。",
      trivia: "地球が 自転して 太陽が 東から 南を通って 西へ 動いて 見えるため、影は 反対の 西→北→東へ 回るよ。太陽が いちばん 高くなる お昼ごろは 影が もっとも 短くなり、夏より 冬の ほうが 影は 長くなるんだ！",
      comments: {
        riku: "今の影の向きを見ると、だいたい何時ごろか分かるのがかっこいい！",
        sora: "針も電池も使わないのに時間がわかるなんて、昔の人の知恵ってすごいな！",
        kai: "地球の傾きに合わせた角度で柱が立てられているから、季節が変わっても正確なんだ。",
        saku: "広場のおしゃれなモニュメントとしても素敵だね♪",
        tsuki: "おひさまの動きと連動してるんだね。自然のリズムを感じるなあ。",
        nami: "太陽が出ている時間に合わせて、町の1日がゆっくり進んでいきますね。"
      }
    },
    {
      id: "arcade_skylight",
      name: "商店街の天窓と風通し",
      category: "wonders",
      area: "shopping",
      tx: 47,
      ty: R24 + 7,
      propType: "skylight",
      summary: "商店街のアーケードに差し込むやわらかな自然光と、通り抜ける涼しい風。",
      trivia: "高い天井に光を通す天窓と換気口があると、電気を節約しながら明るくでき、あたたまった空気も上に逃がせるんだよ！",
      comments: {
        riku: "屋根の下なのに空みたいに明るい！ 雨の日でも安心して歩けそうだね。",
        sora: "風がすーっと通り抜けて、買い物しててもぜんぜん暑くならないな！",
        kai: "温かい空気は軽くて上に上がる「対流」を利用している、かしこい建築の工夫だね。",
        saku: "お日さまの光がお店の色とりどりの商品をきれいに照らしてるね♪",
        tsuki: "通りの中までお空の明るさが届いていて、植物の鉢植えも元気そうだよ！",
        nami: "雨が降っても濡れずにゆっくり買い物ができる、やさしい商店街の工夫ですね。"
      }
    },
    {
      id: "glowing_mushroom",
      name: "森のきのこと落ち葉の土",
      category: "wonders",
      area: "forest",
      tx: 24,
      ty: 19,
      propType: "stump",
      summary: "苔むした古い切り株のまわりに生えた小さなきのこと、ふかふかの腐葉土。",
      trivia: "きのこや菌類は「分解者」と呼ばれ、落ち葉や倒れた木を栄養たっぷりの土にもどして、次の新しい木を育てる森のリサイクル係なんだよ！",
      comments: {
        riku: "森の地面がふかふかなのには、こんな秘密があったんだね！",
        sora: "落ち葉が土に生まれ変わるなんて、自然ってすごいチームワークだな！",
        kai: "菌糸という細い糸を土の中に張りめぐらせて、木と栄養をやりとりすることもあるんだ。",
        saku: "まるい傘のきのこ、メルヘンな森の世界みたいでかわいいね♪",
        tsuki: "さわらずにそっと観察しようね。森の命がずっとめぐっている証拠だよ！",
        nami: "自然の中にも無駄のないリサイクルの仕組みがあるなんて素敵ですね。"
      }
    },
    {
      id: "river_current",
      name: "川の流れと丸い石",
      category: "wonders",
      area: "riverside",
      tx: 38,
      ty: 6,
      propType: "river_rock",
      summary: "川の北岸に並んだ、つるつるで丸い河原の石。上流から長い旅をしてきました。",
      trivia: "山の上ではゴツゴツ角ばっていた岩も、川の水に運ばれてぶつかり合い、削られながら下流へ来るうちに丸く小さくなるんだよ！",
      comments: {
        riku: "この丸い石ひとつひとつが、山のてっぺんから旅してきたんだね！",
        sora: "平らな石を見つけたら水切りしたくなっちゃうな！",
        kai: "川のカーブでは外側ほど流れが速く岸を削り、内側ほど緩やかで砂や石が積もるんだ。",
        saku: "水にぬれた石って色とりどりできれい！ しま模様の石もあるよ♪",
        tsuki: "長い時間をかけて水がみがいた自然の彫刻みたいだね。",
        nami: "川の流れの音と一緒に石をながめていると、ゆったりした気持ちになりますね。"
      }
    },
    {
      id: "old_town_map",
      name: "むかしの町の古地図ボード",
      category: "wonders",
      area: "library",
      tx: 85,
      ty: 11,
      range: 96,
      propType: "town_map_board",
      summary: "図書館の中庭に展示された、100年前の町と今の町を比べられる古地図ボード。",
      trivia: "地図の記号（地図記号）は、建物の形や使われ方をひと目で分かるように工夫されたマーク。昔と今を比べると町の成長が見えるよ！",
      comments: {
        riku: "うわあ、昔は駅前のあたりも広い田んぼだったんだ！ 探検のヒントになるね！",
        sora: "今の町と見比べると、ここが学校で、ここが商店街だってすぐわかるぞ！",
        kai: "等高線や地図記号を読み解くと、平面の紙から土地の高さや歴史までわかるんだよ。",
        saku: "手描きみたいな優しい地図だね♪ 自分でも探検マップを描いてみたいな！",
        tsuki: "森と川の位置は100年前からずっと変わらずに残っているんだね。うれしいな！",
        nami: "昔の道すじが今の商店街や住宅街につながっているのを見ると感慨深いですね。"
      }
    },
    {
      id: "weather_station",
      name: "学校の百葉箱",
      category: "wonders",
      area: "school",
      tx: 68,
      ty: R14 + 7,
      range: 92,
      propType: "weather_box",
      summary: "校庭の芝生のすみに立つ、真っ白な木製の百葉箱（ひゃくようばこ）。温度計が入っています。",
      trivia: "百葉箱が白いのは太陽の熱を反射するため、羽板が斜めなのは雨を防ぎつつ風を通すため、扉が北向きなのは直射日光を入れないためだよ！",
      comments: {
        riku: "ただの白い箱じゃなくて、どのパーツにもちゃんと理由があるんだね！",
        sora: "なるほどー！ 風は通すのに日光は入れないなんて、かしこい設計だな！",
        kai: "地面からの照り返しを避けるため、芝生の上の高さ1.2〜1.5メートルに設置する決まりなんだ。",
        saku: "真っ白でおうちみたいでかわいいね♪ 今日の気温は何度かな？",
        tsuki: "風通しや日かげの工夫、自然の力を上手に活かしているんだね。",
        nami: "毎日決まった時間に記録をつけると、天気の変化がよく分かるようになりますね。"
      }
    },
    {
      id: "traffic_signal",
      name: "信号機の色のひみつ",
      category: "wonders",
      area: "station",
      tx: 74,
      ty: R24 + 8,
      range: 96,
      propType: "traffic_light",
      summary: "駅前横断歩道に立つ信号機。赤・黄・青（緑）の3色で安全に交通を整理します。",
      trivia: "赤の光は波長が長くて雨や霧の中でも遠くまで届きやすいから「止まれ」に使われているよ。LED信号機は西日でも見やすく省エネなんだ！",
      comments: {
        riku: "赤が一番遠くから見えやすい色だから「止まれ」なんだ！ 納得だね！",
        sora: "青になったら左右をしっかり確認して、元気よく横断歩道を渡ろうぜ！",
        kai: "横並びの信号機は左から青・黄・赤の順。街路樹に隠れにくい右端が赤になっているんだよ。",
        saku: "歩行者用の「カッコー」や「ピヨピヨ」の音も、みんなが渡りやすい工夫だね♪",
        tsuki: "LEDになって電気も長持ちするなんて、地球にもやさしいんだね。",
        nami: "横断歩道と信号機があるおかげで、にぎやかな駅前も安心して歩けますね。"
      }
    },
    {
      id: "police_box",
      name: "まちの交番（こうばん）",
      category: "town",
      area: "residential",
      tx: 28,
      ty: R24 + 6,
      range: 105,
      propType: "building_police_box",
      minigameId: "job_police",
      summary: "住宅街の かどに たつ、まちの 安全を まもる 交番。おまわりさんが 道あんないや パトロールを しています。",
      trivia: "交番では 道あんないや おとしものの うけつけ、まいごの おたすけなど、みんなが あんしんして くらせるよう 24時間 まちを みまもっているよ！",
      comments: {
        riku: "みちに まよったときや こまったときの つよい みかただね！ おまわりさん体験も できるよ！",
        sora: "おまわりさん、いつも まちの パトロール ありがとう！ 敬礼したくなるぜ！",
        kai: "交番の マーク「旭日章（きょくじつしょう）」は、太陽の 光のように まちを てらす いみが あるんだ。",
        saku: "あかい ランプが 目じるしで、夕方でも すぐ みつけられて あんしんだね♪",
        tsuki: "おまわりさんが あいさつしてくれると、お散歩が もっと たのしくなるよ！",
        nami: "地域の人と きょうりょくして ぼうはんや 交通安全を まもってくれる 大切な ばしょですね。"
      }
    },
    {
      id: "fire_station",
      name: "まちの消防署と消防車",
      category: "town",
      area: "station",
      tx: 88,
      ty: R24 + 4,
      range: 112,
      propType: "building_fire_station",
      minigameId: "job_firefighter",
      summary: "あかい 消防車が ならぶ まちの 消防署。火事や きゅうきゅうのときに すぐ 出動できるよう そなえています。",
      trivia: "消防車が あかいのは、とおくからでも ひと目で わかって 道を ゆずりやすく するため。119ばんで すぐ かけつけるよ！",
      comments: {
        riku: "まっかな 消防車、ちかくで みると はくりょく まんてんだね！ しょうぼうし体験も やってみよう！",
        sora: "うおーっ！ 消防士さんの くんれんって すごく カッコいいよな！",
        kai: "ポンプ車には つよい 水の いきおいで とおくまで 水を とばす しくみや、熱に つよい 防火服が つまれているんだ。",
        saku: "ピカピカに みがかれていて、消防士さんが たいせつに ていれしているのが わかるね♪",
        tsuki: "森や まちを 火事から まもるために、ぼくたちも「火の用心」に きをつけようね！",
        nami: "ひるも よるも みんなの いのちと まちを まもってくれる、本当に ありがたい しごとですね。"
      }
    },
    {
      id: "clock_tower_monument",
      name: "広場の時計台と町の銅像",
      category: "town",
      area: "plaza",
      tx: 59,
      ty: R14 + 8,
      range: 105,
      propType: "clock_tower",
      summary: "中央広場にそびえるレンガ造りの時計台。やさしい鐘の音でみんなに時間を知らせます。",
      trivia: "時計台やモニュメントは町のシンボル（ランドマーク）！ 遠くからでも場所が分かりやすく、待ち合わせの目印にもなるよ！",
      comments: {
        riku: "高い時計台を見上げると、町のどこにいるかすぐ分かるね！",
        sora: "夕方のチャイムが鳴ったら、そろそろおうちに帰る合図だな！",
        kai: "文字盤が大きく作られているから、広場の反対側からでも針の位置がはっきり読めるんだ。",
        saku: "広場の銅像といっしょに記念写真をとりたくなる、すてきなスポットだね♪",
        tsuki: "時計台のてっぺんに、ときどき小鳥さんがひと休みしに来るんだよ！",
        nami: "町の歴史とともに時を刻みつづける、みんなに愛されるシンボルですね。"
      }
    },
    {
      id: "park_etiquette",
      name: "公園のあそびかたと約束",
      category: "town",
      area: "park",
      tx: 5,
      ty: R14 + 13,
      range: 92,
      propType: "park_rules_sign",
      summary: "公園の遊具のそばにある案内看板。みんなが安全に仲よく遊ぶためのルールが書かれています。",
      trivia: "「順番を守る」「すべり台を逆から登らない」「ゴミは持ち帰る」の3つを守ると、小さい子も大人も気持ちよく公園を使えるよ！",
      comments: {
        riku: "みんなでルールを守れば、ケガなく思いっきり遊べるね！",
        sora: "順番をゆずり合って遊ぶと、知らない子ともすぐ友だちになれるぜ！",
        kai: "公共の場所は「みんなで使う場所」だから、次の人のことを考えるマナーが大切なんだ。",
        saku: "イラストつきで分かりやすい看板だね♪ ゴミもちゃんと持ち帰ろう！",
        tsuki: "お花や木を折らずに大切にすると、虫や鳥たちもずっと遊びに来てくれるよ。",
        nami: "思いやりの気持ちをもって使うことで、みんなの大切な公園がずっときれいになりますね。"
      }
    },
    {
      id: "crosswalk_safety",
      name: "道路のわたりかた「みぎ・ひだり・みぎ」",
      category: "wonders",
      area: "station",
      tx: 76,
      ty: R24 + 11,
      range: 96,
      propType: "crosswalk_sign",
      summary: "駅前の横断歩道にある交通安全の標識。安全に道路をわたるための合言葉が学べます。",
      trivia: "道路をわたる前は必ず止まって「みぎ・ひだり・みぎ」を確認！ 日本の車は左側通行なので、最初に手前を走る右側を見ることが大切だよ！",
      comments: {
        riku: "よし！ わたる前にピタッと止まって、「みぎ・ひだり・みぎ」だね！",
        sora: "手をピンとあげて渡ると、車の運転手さんからもよく見えるんだぜ！",
        kai: "青信号が点滅しはじめたら無理にわたらず、次の青を待つのが安全の鉄則だよ。",
        saku: "合言葉を声に出して確認すると、楽しく安全チェックができるね♪",
        tsuki: "あわてずにゆっくり確認してから渡ろうね。車もちゃんと止まってくれるよ。",
        nami: "毎日の登下校やお出かけで、いつでも実践したい大切な生活の知恵ですね。"
      }
    },
    {
      id: "nature_play",
      name: "自然とのあそび（ささぶね・草花あそび）",
      category: "plants",
      area: "riverside",
      tx: 41,
      ty: 14,
      range: 96,
      propType: "leaf_boat_spot",
      summary: "川辺の草の葉っぱで「ささぶね」を作ったり、シロツメクサで花かんむりを作る自然あそび！",
      trivia: "ササやヨシの葉の両端を少し切って折り込むと、水に浮かぶかわいい小舟ができるよ。遊んだあとはゴミを残さず自然を大切にしよう！",
      comments: {
        riku: "葉っぱの舟が川をすいすい進んでいく！ どこまで冒険するのかな？",
        sora: "誰のささぶねが一番速く進むか、川辺でレースしようぜ！",
        kai: "葉っぱが水に浮くのは軽くて表面張力も働くから。自然の素材だけで遊べるってすごいね！",
        saku: "お花のかんむりや葉っぱの舟、おもちゃがなくてもこんなに楽しいんだね♪",
        tsuki: "生きものを観察したあとは、もとの場所へやさしく返してあげようね！",
        nami: "季節ごとの草花や水辺とふれあう遊びは、心がとっても豊かになりますね。"
      }
    }
  ];
  var EQUIPMENT_RECLASSIFY_IDS = /* @__PURE__ */ new Set([
    "curve_mirror",
    "town_manhole",
    "town_utility_pole",
    "town_street_light",
    "town_crosswalk_button",
    "town_aed",
    "town_disaster_speaker",
    "town_rain_drain",
    "town_wheelchair_ramp",
    "town_braille_guide",
    "town_river_gauge",
    "town_river_sluice",
    "fire_hydrant",
    "tactile_paving",
    "public_phone",
    "plaza_security_lamp",
    "garbage_sorting_sign",
    "station_bicycle_rack"
  ]);
  var SEASONAL_RULES = {
    nature_tsukushi: ["spring"],
    park_dandelion: ["spring"],
    school_sakura: ["spring"],
    potted_hydrangea: ["summer"],
    forest_cicada: ["summer"],
    nature_cicada_shell: ["summer"],
    acorn_oak: ["autumn"],
    forest_pinecone: ["autumn"],
    town_park_fallen_leaves: ["autumn"],
    wonders_frost: ["winter"]
  };
  var WEATHER_RULES = {
    wonders_puddle: ["rainy"],
    wonders_rainbow: ["rainy"],
    nature_earthworm: ["rainy"],
    river_frog: ["rainy"]
  };
  var DISCOVERIES = [
    ...BASE_DISCOVERIES,
    ...TOWN_EXTRA_DISCOVERIES,
    ...SCHOOL_DISCOVERIES,
    ...LIFE_DISCOVERIES,
    ...TOWN_V10_DISCOVERIES,
    ...TOWN_V14_DISCOVERIES,
    ...TOWN_V15_DISCOVERIES
  ].map((d) => ({
    ...d,
    category: EQUIPMENT_RECLASSIFY_IDS.has(d.id) ? "equipment" : d.category,
    diagramId: d.diagramId ?? DIAGRAM_MAP_BY_DISCOVERY[d.id],
    seasons: d.seasons ?? SEASONAL_RULES[d.id],
    weathers: d.weathers ?? WEATHER_RULES[d.id]
  }));
  function isDiscoveryActiveNow(d, season, weather) {
    if (d.seasons && d.seasons.length > 0 && !d.seasons.includes(season)) return false;
    if (d.weathers && d.weathers.length > 0 && !d.weathers.includes(weather)) return false;
    return true;
  }
  var DISCOVERY_MAP = Object.fromEntries(
    DISCOVERIES.map((d) => [d.id, d])
  );

  // src/data/homeMap.ts
  var HOME_COLS = 28;
  var HOME_ROWS = 20;
  var HOME_PORTALS = [
    {
      id: "enter_home",
      label: "自分の家の玄関",
      sublabel: "くらし体験モードへ！",
      actionLabel: "中に入る",
      fromMap: "town",
      toMap: "home_inside",
      tx: 6.5,
      ty: 52,
      destTx: 13.5,
      destTy: 16.4,
      range: 84
    },
    {
      id: "exit_home",
      label: "おうちの玄関（外へ）",
      sublabel: "住宅街（まち）へ戻る",
      actionLabel: "外へ出る",
      fromMap: "home_inside",
      toMap: "town",
      tx: 13.5,
      ty: 17.8,
      destTx: 6.5,
      destTy: 52.8,
      range: 80
    }
  ];
  function fillRect(grid, x0, y0, w, h, kind) {
    for (let y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= HOME_ROWS) continue;
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= HOME_COLS) continue;
        grid[y][x] = kind;
      }
    }
  }
  function fillSolid(solid, x0, y0, w, h, value) {
    for (let y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= HOME_ROWS) continue;
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= HOME_COLS) continue;
        solid[y][x] = value;
      }
    }
  }
  function buildHomeMap() {
    const tiles = Array.from(
      { length: HOME_ROWS },
      () => Array.from({ length: HOME_COLS }, () => "school_wall")
    );
    const solidTiles = Array.from(
      { length: HOME_ROWS },
      () => Array.from({ length: HOME_COLS }, () => true)
    );
    const carveRoom = (x, y, w, h, floor) => {
      fillRect(tiles, x, y, w, h, floor);
      fillSolid(solidTiles, x, y, w, h, false);
    };
    carveRoom(2, 9, 24, 3, "school_hall_floor");
    carveRoom(2, 2, 13, 6, "wood_floor");
    carveRoom(7, 8, 3, 1, "school_hall_floor");
    carveRoom(16, 2, 10, 6, "school_entrance_tile");
    carveRoom(19, 8, 2, 1, "school_hall_floor");
    carveRoom(2, 13, 9, 5, "school_class_floor");
    fillRect(tiles, 4, 14, 5, 3, "school_carpet");
    carveRoom(5, 12, 2, 1, "school_hall_floor");
    carveRoom(12, 12, 4, 4, "school_hall_floor");
    carveRoom(12, 16, 4, 3, "school_entrance_tile");
    fillRect(tiles, 13, 17, 2, 1, "school_mat");
    carveRoom(17, 13, 9, 5, "school_class_floor");
    fillRect(tiles, 19, 14, 5, 3, "school_carpet");
    carveRoom(20, 12, 2, 1, "school_hall_floor");
    const props = [];
    let autoId = 1;
    const addProp = (type, tx, ty, wTiles = 1, hTiles = 1, solid = true, colliderInset) => {
      props.push({
        id: `home_prop_${autoId++}`,
        type,
        tx,
        ty,
        wTiles,
        hTiles,
        solid,
        colliderInset
      });
    };
    addProp("home_kitchen_counter", 2, 2, 3, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("home_sink", 5, 2, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("home_fridge", 8, 2, 2, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
    addProp("home_cupboard", 12, 2, 2, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
    addProp("home_dining_table", 4, 5, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("home_washbasin", 16, 2, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("home_washing_machine", 19, 2, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("home_bathtub", 22, 2, 3, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("home_light_switch", 11, 9, 1, 1, false);
    addProp("home_wall_clock", 15, 9, 1, 1, false);
    addProp("home_outlet", 23, 9, 1, 1, false);
    addProp("home_sofa", 3, 14, 3, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("home_window_spot", 2, 13, 2, 1, false);
    addProp("home_cleaning_closet", 9, 13, 1, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("planter", 2, 16, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("home_shoe_shelf", 12, 15, 1, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("home_genkan_shoes", 15, 16, 1, 1, false);
    addProp("home_bed", 22, 14, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("home_closet", 17, 13, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("study_table", 18, 16, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("home_broom_dustpan", 7, 14, 1, 1, false);
    addProp("home_clothespin", 21, 5, 1, 1, false);
    addProp("home_thermometer", 21, 16, 1, 1, false);
    addProp("home_thermos", 10, 6, 1, 1, false);
    addProp("home_flashlight_battery", 14, 13, 1, 1, false);
    addProp("home_calendar_alarm", 17, 15, 1, 1, false);
    addProp("home_measuring_cup", 3, 4, 1, 1, false);
    addProp("home_umbrella_mat", 15, 17, 1, 1, false);
    addProp("home_food_container", 11, 5, 1, 1, false);
    return {
      cols: HOME_COLS,
      rows: HOME_ROWS,
      tiles,
      solidTiles,
      props
    };
  }

  // src/data/missions.ts
  var MISSION_CATEGORY_META = {
    safety: { label: "こうつう・あんぜん", icon: "🚦", color: "#b45309", bgColor: "#fef3c7" },
    nature: { label: "しぜん・いきもの", icon: "🦋", color: "#15803d", bgColor: "#dcfce7" },
    life: { label: "くらし・かていか", icon: "🏡", color: "#be185d", bgColor: "#fce7f3" },
    shop_job: { label: "おみせ・おしごと", icon: "🛒", color: "#1d4ed8", bgColor: "#dbeafe" },
    town_public: { label: "まちのしくみ", icon: "🏛️", color: "#7e22ce", bgColor: "#f3e8ff" },
    navi_wonders: { label: "ナビ・ふしぎ", icon: "🔭", color: "#0f766e", bgColor: "#ccfbf1" }
  };
  var MISSION_CATEGORY_ORDER = [
    "safety",
    "nature",
    "life",
    "shop_job",
    "town_public",
    "navi_wonders"
  ];
  var MISSIONS = [
    // ==================== 1. 交通安全・まちの安全 (5) ====================
    {
      id: "mission_safety_crosswalk",
      title: "「みぎ・ひだり・みぎ」あんぜんわたり",
      icon: "🚦",
      category: "safety",
      difficulty: 1,
      subjectLabel: "あんぜん・生活科",
      description: "おうだんほどうの わたりかたを しらべて、駅前で あんぜん通学路チャレンジを クリアしよう！",
      recommendedArea: "station",
      rewardCoins: 80,
      clearMessage: "止まって「みぎ・ひだり・みぎ」の やくそく、バッチリ 身についたね！",
      steps: [
        {
          id: "step_crosswalk_disc",
          label: "横断歩道の 押しボタン か 道路のわたりかたを しらべる",
          hint: "駅前エリアの おうだんほどう 近くを みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_crosswalk_button", "crosswalk_safety"] }
        },
        {
          id: "step_crosswalk_mg",
          label: "「安全な通学路」ミニゲームを クリアする",
          hint: "駅前の こうつうあんぜんのかかりいんさん に 話しかけてね！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["safe_crossing"] }
        }
      ]
    },
    {
      id: "mission_safety_signs",
      title: "道路の ３つの あんぜんマーク",
      icon: "🛑",
      category: "safety",
      difficulty: 2,
      subjectLabel: "社会科・あんぜん",
      description: "まちを あんぜんに あるくための 信号機・カーブミラー・道路標識の ３つを みつけて しらべよう！",
      recommendedArea: "residential",
      rewardCoins: 100,
      clearMessage: "まちの あちこちに、みんなを まもる あんぜんの くふうが たくさん あるんだね！",
      steps: [
        {
          id: "step_signal",
          label: "「信号機の色のひみつ」を しらべる",
          hint: "駅前エリアや 商店街の こうさてん 近くを さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["traffic_signal"] }
        },
        {
          id: "step_mirror",
          label: "「まちかどのカーブミラー」を しらべる",
          hint: "住宅街の まがりかどに ある 丸い かがみだよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["curve_mirror"] }
        },
        {
          id: "step_stop_sign",
          label: "「『止まれ』などの 道路標識」を しらべる",
          hint: "交差点の ちかくの 赤い さんかくの ひょうしきを さがそう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["equip_road_sign_stop", "equip_stop_line"] }
        }
      ]
    },
    {
      id: "mission_safety_night",
      title: "よる道と ぼうはんの まもり",
      icon: "💡",
      category: "safety",
      difficulty: 2,
      subjectLabel: "あんぜん教育",
      description: "ゆうがた や よるに なると はたらく まちの あかり・ぼうはん灯・反射材を しらべよう！",
      recommendedArea: "plaza",
      rewardCoins: 90,
      clearMessage: "くらい 道でも あんしんして かえれる くふうが わかったね！",
      steps: [
        {
          id: "step_night_env",
          label: "じかんを「ゆうがた」か「よる」に 切りかえる",
          hint: "がめん左上の じかんバッジを おしてみよう！",
          targetCount: 1,
          matcher: { kind: "set_env", timePeriod: "evening" }
        },
        {
          id: "step_night_lamp",
          label: "「まちの防犯灯」か「夜の安全をまもる街灯」を しらべる",
          hint: "中央広場や 住宅街の みちぞいの あかりを しらべてね！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["plaza_security_lamp", "town_street_light"] }
        },
        {
          id: "step_night_reflector",
          label: "「夜に 光る 道路の 反射材」を しらべる",
          hint: "住宅街や 駅前の 道路わきを よく みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["equip_road_reflector"] }
        }
      ]
    },
    {
      id: "mission_safety_disaster",
      title: "いざというときの 防災・ひなん",
      icon: "🧑‍🚒",
      category: "safety",
      difficulty: 3,
      subjectLabel: "あんぜん・社会科",
      description: "消火栓・避難場所・消防署の 3ステップで、まちの 防災の しくみを まなぼう！",
      recommendedArea: "station",
      rewardCoins: 130,
      clearMessage: "火の用心と ひなん場所のかくにん、とても だいじな 学びだったね！",
      steps: [
        {
          id: "step_hydrant",
          label: "「赤い消火栓」か「廊下の消火器」を しらべる",
          hint: "住宅街の あかい 消火栓か、学校の なかの 消火器だよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["fire_hydrant", "school_fire_extinguisher", "town_home_extinguisher", "equip_hydrant_sign"] }
        },
        {
          id: "step_evac",
          label: "「防災掲示板と避難場所」か「避難場所標識」を しらべる",
          hint: "中央広場や 公園・学校の 近くの 看板を さがそう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_disaster_board", "equip_evac_sign", "school_evacuation_map"] }
        },
        {
          id: "step_firefighter",
          label: "「しょうぼうし体験」を クリアする",
          hint: "駅前エリアの しょうぼうしょ に いる しょうぼうしさんに 話しかけよう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["job_firefighter"] }
        }
      ]
    },
    {
      id: "mission_safety_bike",
      title: "じてんしゃ「ブタハシャベル」点検",
      icon: "🚲",
      category: "safety",
      difficulty: 2,
      subjectLabel: "あんぜん・体育/生活",
      description: "じてんしゃの 安全点検「ブタハシャベル」を おぼえて、駅前で 点検に ちょうせんしよう！",
      recommendedArea: "station",
      rewardCoins: 95,
      clearMessage: "ブレーキ・タイヤ・ハンドル・しゃたい・ベルとライト！ のるまえに チェックしようね！",
      steps: [
        {
          id: "step_bikeshop",
          label: "「駅前の じてんしゃ屋さん」か「駐輪場」を しらべる",
          hint: "駅前エリアの ひがしがわを あるいてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["shop_bikeshop", "station_bicycle_rack"] }
        },
        {
          id: "step_bike_mg",
          label: "「じてんしゃ安全点検」ミニゲームを クリアする",
          hint: "じてんしゃやさんの おじさんに 話しかけてね！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["bike_check"] }
        }
      ]
    },
    // ==================== 2. 自然・季節・生き物 (5) ====================
    {
      id: "mission_nature_park",
      title: "公園の いきもの かんさつたい",
      icon: "🦋",
      category: "nature",
      difficulty: 1,
      subjectLabel: "生活科・理科",
      description: "公園エリアで ちがう 生きものを 2つ みつけて、ひとつ「かんさつ日記」に スケッチしよう！",
      recommendedArea: "park",
      rewardCoins: 90,
      clearMessage: "生きものの ようすを よく みて スケッチできたね！ 立派な かんさつたいだ！",
      steps: [
        {
          id: "step_park_creatures",
          label: "公園エリアで 生きものを 2しゅるい しらべる",
          hint: "チョウ・カルガモ・ダンゴムシ・アリなどを さがしてみてね！",
          targetCount: 2,
          matcher: { kind: "discover", area: "park", category: "creatures" }
        },
        {
          id: "step_park_sketch",
          label: "生きもの か 植物を「かんさつ日記」に 1つ かく",
          hint: "みつけた 生きものの がめん や 右上の「🎨 かんさつ」から かけるよ！",
          targetCount: 1,
          matcher: { kind: "observation" }
        }
      ]
    },
    {
      id: "mission_nature_spring",
      title: "はるの お花と ちょうちょを さがそう",
      icon: "🌸",
      category: "nature",
      difficulty: 2,
      subjectLabel: "生活科・理科",
      description: "きせつを「はる」にして、はるに げんきに さく 植物や ちょうちょを かんさつしよう！",
      recommendedArea: "park",
      rewardCoins: 95,
      clearMessage: "はるの しぜんは あたたかくて カラフルだね！",
      steps: [
        {
          id: "step_spring_env",
          label: "きせつを「はる 🌸」に する",
          hint: "がめん左上の きせつバッジを おしてね！",
          targetCount: 1,
          matcher: { kind: "set_env", season: "spring" }
        },
        {
          id: "step_spring_plant",
          label: "「タンポポと綿毛」「つくし」「サクラの木」の どれかを しらべる",
          hint: "公園・川辺・学校エリアを あるいてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["park_dandelion", "nature_tsukushi", "school_sakura", "tulip_bed"] }
        },
        {
          id: "step_spring_butterfly",
          label: "「モンシロチョウ」か「ミツバチ」を しらべる",
          hint: "公園や 学校の花壇の まわりを みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["monarch_butterfly", "school_honeybee"] }
        }
      ]
    },
    {
      id: "mission_nature_rain",
      title: "あめの 日の しぜんと 水の ふしぎ",
      icon: "☔",
      category: "nature",
      difficulty: 2,
      subjectLabel: "理科・生活科",
      description: "てんきを「アメ」に 変えて、あめの日に あらわれる 発見と 雨水の ゆくえを しらべよう！",
      recommendedArea: "riverside",
      rewardCoins: 100,
      clearMessage: "雨の日だからこそ みつかる 自然や まちの くふうが いっぱい あるんだね！",
      steps: [
        {
          id: "step_rain_env",
          label: "てんきを「アメ ☔」に する",
          hint: "がめん左上の てんきバッジを おしてね！",
          targetCount: 1,
          matcher: { kind: "set_env", weather: "rainy" }
        },
        {
          id: "step_rain_discovery",
          label: "雨の日ならではの 発見（アマガエル・水たまり・虹・アジサイ・ミミズ）を 1つ しらべる",
          hint: "川辺・中央広場・住宅街を あるいてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["river_frog", "wonders_puddle", "wonders_rainbow", "potted_hydrangea", "nature_earthworm", "plaza_fountain"] }
        },
        {
          id: "step_rain_drain",
          label: "「雨水ます」か「雨水タンク」か「側溝」を しらべる",
          hint: "道路の はしや 学校の 校庭を みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_rain_drain", "equip_rainwater_tank", "equip_gutter", "equip_storm_grate"] }
        }
      ]
    },
    {
      id: "mission_nature_forest",
      title: "森の いのちの めぐり調査",
      icon: "🌲",
      category: "nature",
      difficulty: 3,
      subjectLabel: "理科・環境",
      description: "森エリアの 生きものや 植物を 3つ しらべて、クイズと スケッチにも ちょうせんしよう！",
      recommendedArea: "forest",
      rewardCoins: 130,
      clearMessage: "木や きのこ、虫、鳥が みんなで 森の いのちを つないでいるんだね！",
      steps: [
        {
          id: "step_forest_3",
          label: "森エリアで 発見を 3つ しらべる",
          hint: "まちの 北西にある 森エリアを じっくり あるこう！",
          targetCount: 3,
          matcher: { kind: "discover", area: "forest" }
        },
        {
          id: "step_forest_quiz",
          label: "自然や 生きものの 生活クイズに 1もん 正解する",
          hint: "しらべた 画面の「💡 生活クイズに ちょうせん！」から 解けるよ！",
          targetCount: 1,
          matcher: { kind: "quiz", domain: "nature" }
        },
        {
          id: "step_forest_obs",
          label: "森や 自然の ようすを「かんさつ日記」に 1つ かく",
          hint: "見つけた 植物や 生きものの 画面から かんさつ日記を ひらこう！",
          targetCount: 1,
          matcher: { kind: "observation" }
        }
      ]
    },
    {
      id: "mission_nature_autumn_winter",
      title: "あき・ふゆの 季節を みつけよう",
      icon: "🍁",
      category: "nature",
      difficulty: 2,
      subjectLabel: "生活科・季節",
      description: "きせつを「あき」か「ふゆ」に して、その季節に ぴったりの 自然の 発見を 2つ みつけよう！",
      recommendedArea: "forest",
      rewardCoins: 95,
      clearMessage: "きせつを かえると、まちの けしきも 見つかるものも かわって おもしろいね！",
      steps: [
        {
          id: "step_aw_env",
          label: "きせつを「あき 🍁」か「ふゆ ❄️」に 切りかえる",
          hint: "がめん左上の きせつバッジを タップしてね！",
          targetCount: 1,
          matcher: { kind: "set_env", season: "autumn" }
        },
        {
          id: "step_aw_items",
          label: "どんぐり・マツぼっくり・モミジ・落ち葉・柿・霜の どれかを 2つ しらべる",
          hint: "森・公園・住宅街を さがしてみよう！（ふゆの 朝は「霜の結晶」も！）",
          targetCount: 2,
          matcher: {
            kind: "discover",
            discoveryIds: [
              "acorn_oak",
              "forest_pinecone",
              "forest_maple",
              "town_park_fallen_leaves",
              "residential_persimmon",
              "wonders_frost",
              "courtyard_ginkgo",
              "river_cosmos"
            ]
          }
        }
      ]
    },
    // ==================== 3. くらし・家庭科 (5) ====================
    {
      id: "mission_life_morning",
      title: "げんきな 朝の じゅんび名人",
      icon: "☀️",
      category: "life",
      difficulty: 1,
      subjectLabel: "家庭科・生活習慣",
      description: "住宅街の あかい屋根の「自分の家」に はいって、朝の 準備を じゅんばんよく しよう！",
      recommendedArea: "home_inside",
      rewardCoins: 85,
      clearMessage: "早起き・朝ごはん・歯みがき・持ち物チェック！ まいにち 元気に 出発だね！",
      steps: [
        {
          id: "step_home_morning_disc",
          label: "自分の家で「玄関の整理棚」か「洗面所と手洗い」を しらべる",
          hint: "住宅街の あかい家から なかに はいってね！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["home_shoe_shelf", "home_washbasin", "home_genkan", "home_calendar_alarm"] }
        },
        {
          id: "step_morning_mg",
          label: "「朝の準備ミッション」を クリアする",
          hint: "玄関の整理棚（または図鑑のくらし体験）から 遊べるよ！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["morning_routine"] }
        }
      ]
    },
    {
      id: "mission_life_cooking",
      title: "あんぜん・おいしい お料理チャレンジ",
      icon: "🍲",
      category: "life",
      difficulty: 2,
      subjectLabel: "家庭科・食生活",
      description: "おうちの 台所や 冷蔵庫の ひみつを しらべて、野菜スープづくりに ちょうせんしよう！",
      recommendedArea: "home_inside",
      rewardCoins: 100,
      clearMessage: "手洗い・道具の あんぜん・かたづけまで ばっちり！ おいしい スープが できたね！",
      steps: [
        {
          id: "step_kitchen_disc",
          label: "自分の家で「台所」か「冷蔵庫」か「計量カップ」を しらべる",
          hint: "自分の家の 台所コーナーを しらべてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["home_kitchen", "home_fridge", "home_measuring_cup", "home_food_container"] }
        },
        {
          id: "step_cooking_mg",
          label: "「料理をつくろう（野菜スープ）」を クリアする",
          hint: "台所を しらべて「体験！」ボタンを おそう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["cooking"] }
        }
      ]
    },
    {
      id: "mission_life_clean_eco",
      title: "おうちピッカピカ＆エコ生活",
      icon: "🧹",
      category: "life",
      difficulty: 3,
      subjectLabel: "家庭科・環境教育",
      description: "お片付け・節電や節水・ごみ分別の 3つを こなして、エコで きれいな くらしを 体験しよう！",
      recommendedArea: "home_inside",
      rewardCoins: 130,
      clearMessage: "おうちも まちも ピッカピカ！ 電気や 水、しげんを たいせつに できたね！",
      steps: [
        {
          id: "step_cleaning_mg",
          label: "「お部屋のお片付け・掃除」を クリアする",
          hint: "自分の家の 掃除道具入れ（または図鑑のくらし体験）から 遊べるよ！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["cleaning"] }
        },
        {
          id: "step_eco_disc",
          label: "「照明スイッチと節電」か「流し台と水の節約」か「お風呂と節水」を しらべる",
          hint: "自分の家の なかを さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["home_light_switch", "home_sink", "home_bath", "home_window"] }
        },
        {
          id: "step_trash_mg",
          label: "「ごみ分別チャレンジ」を クリアする",
          hint: "住宅街の せいそうのかかりいんさんに 話しかけよう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["trash_sort"] }
        }
      ]
    },
    {
      id: "mission_life_health",
      title: "けんこうと からだの チェック",
      icon: "🩺",
      category: "life",
      difficulty: 2,
      subjectLabel: "保健・家庭科",
      description: "おうちの 体温計や 学校の 保健室を めぐって、じぶんの けんこうを まもる 道具を しらべよう！",
      recommendedArea: "school_inside",
      rewardCoins: 95,
      clearMessage: "たいちょう管理と 手洗い・うがい、まいにち つづけて 元気に すごそう！",
      steps: [
        {
          id: "step_home_health",
          label: "「体温計」か「洗面所」か「寝室と睡眠」を しらべる",
          hint: "自分の家の なかで しらべられるよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["home_thermometer", "home_washbasin", "home_bedroom"] }
        },
        {
          id: "step_school_health",
          label: "学校の中の 保健室で「身長計と体重計」か「視力検査表」を しらべる",
          hint: "学校の いりぐちから 校舎の なかへ はいって 右下へ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["school_height_scale", "school_eye_chart", "school_handwash_sink"] }
        }
      ]
    },
    {
      id: "mission_life_home_safety",
      title: "おうちの 電気・道具の あんぜん",
      icon: "🔌",
      category: "life",
      difficulty: 2,
      subjectLabel: "家庭科・理科",
      description: "おうちの コンセントや 乾電池の ひみつを しらべて、くらしの クイズに 正解しよう！",
      recommendedArea: "home_inside",
      rewardCoins: 95,
      clearMessage: "電気や 道具を 正しく つかうと、あんぜんで とても べんりだね！",
      steps: [
        {
          id: "step_outlet",
          label: "「コンセントと電気の安全」か「懐中電灯と乾電池」を しらべる",
          hint: "自分の家の リビングなどを しらべてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["home_outlet", "home_flashlight_battery", "home_thermos"] }
        },
        {
          id: "step_home_quiz",
          label: "おうち（自分の家）に関する 生活クイズに 1もん 正解する",
          hint: "おうちの なかの 発見の 画面から クイズに ちょうせんしよう！",
          targetCount: 1,
          matcher: { kind: "quiz", area: "home_inside" }
        }
      ]
    },
    // ==================== 4. お店・お買い物・おしごと (5) ====================
    {
      id: "mission_shop_super",
      title: "予算1,000円！ スーパーで お買い物",
      icon: "🛒",
      category: "shop_job",
      difficulty: 2,
      subjectLabel: "家庭科・算数/消費",
      description: "食品ラベルや 値段の くらべ方を しらべて、スーパーで 予算内の お買い物に ちょうせんしよう！",
      recommendedArea: "shopping",
      rewardCoins: 110,
      clearMessage: "さんち・きげん・エコバッグ・おつりの 計算まで かんぺき！ お買い物名人だね！",
      steps: [
        {
          id: "step_super_label",
          label: "「食品表示ラベル」か「値札と内容量」か「エコバッグ」を しらべる",
          hint: "商店街の 東側にある スーパーの まわりを さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["super_food_label", "super_price_tag", "super_ecobag", "super_building"] }
        },
        {
          id: "step_super_mg",
          label: "「スーパーでお買い物」ミニゲームを クリアする",
          hint: "スーパーの てんいんさんに 話しかけて スタートしよう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["supermarket"] }
        }
      ]
    },
    {
      id: "mission_shop_bakery_veggie",
      title: "商店街の おいしい めぐり",
      icon: "🥐",
      category: "shop_job",
      difficulty: 1,
      subjectLabel: "生活科・地域社会",
      description: "商店街で おいしい パンを 買って、八百屋さんや お店の人と つながりを かんじよう！",
      recommendedArea: "shopping",
      rewardCoins: 85,
      clearMessage: "商店街の お店どうしが たすけあって、おいしい 食卓を とどけてくれているんだね！",
      steps: [
        {
          id: "step_buy_bread",
          label: "パン屋さんで パンを 1つ 買う",
          hint: "商店街の パンやさんの てんいんさんに 話しかけよう！",
          targetCount: 1,
          matcher: { kind: "buy_bread" }
        },
        {
          id: "step_shop_discover",
          label: "「八百屋さんの旬やさい」か「和菓子屋さん」か「おべんとう屋さん」を しらべる",
          hint: "商店街の いろんな おみせを みてまわろう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["greengrocer_veggies", "shop_wagashi", "shop_bento", "bakery_display"] }
        }
      ]
    },
    {
      id: "mission_job_town_heroes",
      title: "まちを まもる・つなぐ お仕事たいけん",
      icon: "👮",
      category: "shop_job",
      difficulty: 3,
      subjectLabel: "社会科・キャリア",
      description: "おまわりさん と はいたつやさん（または ゆうびんしわけ）の お仕事を たいけんしよう！",
      recommendedArea: "residential",
      rewardCoins: 140,
      clearMessage: "まちには みんなの くらしを まもったり つないだりする お仕事が いっぱいだね！",
      steps: [
        {
          id: "step_job_police",
          label: "「おまわりさん体験」を クリアする",
          hint: "住宅街の こうばんに いる おまわりさんに 話しかけよう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["job_police"] }
        },
        {
          id: "step_job_delivery",
          label: "「はいたつやさん体験」か「ゆうびんしわけ体験」を クリアする",
          hint: "商店街の 宅配トラック か 郵便しわけ所の かかりいんさんに 話しかけよう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["job_delivery", "mail_sorting"] }
        }
      ]
    },
    {
      id: "mission_job_flower_gift",
      title: "ありがとうを 届ける 花束づくり",
      icon: "💐",
      category: "shop_job",
      difficulty: 2,
      subjectLabel: "生活科・人との関わり",
      description: "商店街の お花屋さんを しらべて、おくる あいてを おもいながら 花束をつくろう！",
      recommendedArea: "shopping",
      rewardCoins: 95,
      clearMessage: "きもちを こめた すてきな 花束！ だれかに ありがとうを つたえたくなるね♪",
      steps: [
        {
          id: "step_florist_disc",
          label: "「商店街の お花屋さん」を しらべる",
          hint: "商店街の みなみがわに ある お花屋さんを さがそう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["shop_florist"] }
        },
        {
          id: "step_florist_mg",
          label: "「お花屋さん体験（花束づくり）」を クリアする",
          hint: "お花屋さんの おねえさんに 話しかけてね！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["flower_bouquet"] }
        }
      ]
    },
    {
      id: "mission_job_librarian",
      title: "図書館の 司書さんに なろう",
      icon: "📚",
      category: "shop_job",
      difficulty: 2,
      subjectLabel: "国語・社会科",
      description: "図書館エリアの 本の しくみを しらべて、本の ぶんるいと せいとんに ちょうせんしよう！",
      recommendedArea: "library",
      rewardCoins: 100,
      clearMessage: "本の ばんごうの ひみつが わかったね！ これからは 読みたい本が すぐ 見つかるよ！",
      steps: [
        {
          id: "step_lib_disc",
          label: "図書館エリアで 発見を 2つ しらべる",
          hint: "北東の 図書館エリアで えほんコーナー・返却ポスト・司書カウンターなどを さがそう！",
          targetCount: 2,
          matcher: { kind: "discover", area: "library" }
        },
        {
          id: "step_lib_mg",
          label: "「図書館の 司書さん体験」を クリアする",
          hint: "図書館の 司書スタッフさんに 話しかけて スタートしよう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["librarian_sort"] }
        }
      ]
    },
    // ==================== 5. まちのしくみ・公共施設 (5) ====================
    {
      id: "mission_town_infra",
      title: "くらしを ささえる 電気と水",
      icon: "⚡",
      category: "town_public",
      difficulty: 2,
      subjectLabel: "社会科・生活科",
      description: "じめんの したや 空の 上から 毎日のおうちに 電気と水が とどく しくみを しらべよう！",
      recommendedArea: "residential",
      rewardCoins: 100,
      clearMessage: "みえない ところでも、まちの せつびが くらしを しっかり ささえているんだね！",
      steps: [
        {
          id: "step_manhole",
          label: "「道路のマンホールと下水道」を しらべる",
          hint: "住宅街や 商店街の 道路の まるい ふたを さがそう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_manhole"] }
        },
        {
          id: "step_elec_water",
          label: "「電柱と電気」か「変圧器」か「水道メーター」を しらべる",
          hint: "住宅街や 中央広場を よく みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_utility_pole", "equip_transformer", "equip_water_meter"] }
        }
      ]
    },
    {
      id: "mission_town_barrierfree",
      title: "だれにも やさしい バリアフリー",
      icon: "♿",
      category: "town_public",
      difficulty: 2,
      subjectLabel: "道徳・社会科",
      description: "みんなが あんしんして くららせる「バリアフリー」の くふうを まちで 2つ みつけよう！",
      recommendedArea: "station",
      rewardCoins: 105,
      clearMessage: "みんなが つかいやすい くふうを しると、人への やさしさも どんどん ひろがるね！",
      steps: [
        {
          id: "step_tactile",
          label: "「点字ブロック」か「点字案内板」を しらべる",
          hint: "駅前エリアの ほどうや 駅の ホームを みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["tactile_paving", "town_braille_guide"] }
        },
        {
          id: "step_ramp_sound",
          label: "「車いす用スロープ」か「音響式信号機」か「みんなが使いやすい公衆トイレ」を しらべる",
          hint: "駅前・公園・図書館の ちかくを さがしてみてね！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_wheelchair_ramp", "equip_acoustic_signal", "town_public_restroom"] }
        }
      ]
    },
    {
      id: "mission_town_station",
      title: "まちの げんかんぐち・駅を 調査！",
      icon: "🚉",
      category: "town_public",
      difficulty: 2,
      subjectLabel: "社会科・生活科",
      description: "電車・バス・時刻表など 駅前エリアの しくみを 調査して、駅員さんに 話を きこう！",
      recommendedArea: "station",
      rewardCoins: 95,
      clearMessage: "電車も バスも じこくどおりに 動いて、みんなの お出かけを ささえているんだね！",
      steps: [
        {
          id: "step_station_disc",
          label: "駅前エリアで 発見を 2つ しらべる",
          hint: "まちの 南東にある 駅前エリアを 探検しよう！",
          targetCount: 2,
          matcher: { kind: "discover", area: "station" }
        },
        {
          id: "step_station_talk",
          label: "「えきいんさん」に 話しかける",
          hint: "駅の ホームの そばにいる えきいんさんを さがそう！",
          targetCount: 1,
          matcher: { kind: "talk_townsperson", townspersonIds: ["station_staff"] }
        }
      ]
    },
    {
      id: "mission_town_school_tour",
      title: "小学校の ひみつ 大探検",
      icon: "🏫",
      category: "town_public",
      difficulty: 3,
      subjectLabel: "生活科・学校探検",
      description: "学校の なかに はいって 教室・理科室・音楽室・保健室を まわり、学校の人と 話そう！",
      recommendedArea: "school_inside",
      rewardCoins: 125,
      clearMessage: "学校の なかには 学びを たすける お部屋と すてきな 道具が いっぱいあったね！",
      steps: [
        {
          id: "step_school_inside_3",
          label: "「学校の中」で 発見を 3つ しらべる",
          hint: "学校エリアの いりぐち（昇降口）から 校舎の なかへ はいろう！",
          targetCount: 3,
          matcher: { kind: "discover", area: "school_inside" }
        },
        {
          id: "step_school_talk",
          label: "校内の 先生か おともだち（ほけんしつ・おんがくしつ・ユイ・レン）と 1人 話す",
          hint: "それぞれの お部屋に いる 人に 話しかけてみてね！",
          targetCount: 1,
          matcher: { kind: "talk_townsperson", townspersonIds: ["school_nurse", "music_teacher", "library_kid", "class_kid", "teacher"] }
        }
      ]
    },
    {
      id: "mission_town_history",
      title: "100年まえの まちを しろう",
      icon: "🗺️",
      category: "town_public",
      difficulty: 2,
      subjectLabel: "社会科・歴史",
      description: "図書館の 古地図や 歴史の石碑・むかしの写真から、このまちが どうやって できたか しらべよう！",
      recommendedArea: "library",
      rewardCoins: 100,
      clearMessage: "昔と 今を くらべると、まちの 成長や 変わらない 自然の たいせつさが みえてくるね！",
      steps: [
        {
          id: "step_history_stone",
          label: "「町の歴史の石碑」か「昔と今のまち写真掲示板」を しらべる",
          hint: "図書館エリアや 公民館の まわりを さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["history_monument", "culture_old_photo_board", "founder_hero_statue"] }
        },
        {
          id: "step_old_map",
          label: "「むかしの町の古地図ボード」を しらべる",
          hint: "図書館の なかにわに 展示されているよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["old_town_map"] }
        }
      ]
    },
    // ==================== 6. ナビたちとの交流・ふしぎ発見 (5) ====================
    {
      id: "mission_navi_talk",
      title: "まちの ナビたちと おしゃべりしよう",
      icon: "💬",
      category: "navi_wonders",
      difficulty: 1,
      subjectLabel: "人との関わり",
      description: "まちの あちこちに いる ナビの なかまたち（2人）に 話しかけて、探検の ヒントを もらおう！",
      recommendedArea: "plaza",
      rewardCoins: 80,
      clearMessage: "みんなと 話すと、いろんな エリアの ひみつが わかって もっと たのしくなるね！",
      steps: [
        {
          id: "step_talk_2_navis",
          label: "まちに いる ナビ（リク・ソラ・カイ・サク・ツキ・ナミ）に 2人 話しかける",
          hint: "マップを みると いま どこに だれが いるか わかるよ！",
          targetCount: 2,
          matcher: { kind: "talk_npc" }
        }
      ]
    },
    {
      id: "mission_navi_switch",
      title: "バトンタッチ！ ナビ交代たんけん",
      icon: "👥",
      category: "navi_wonders",
      difficulty: 2,
      subjectLabel: "人との関わり・生活",
      description: "メニューの「交代」から べつの ナビに バトンタッチして、いっしょに まちの 発見を 1つ しらべよう！",
      recommendedArea: "plaza",
      rewardCoins: 90,
      clearMessage: "ナビによって ひとことや 得意な アドバイスが ちがうから、交代すると おもしろいね！",
      steps: [
        {
          id: "step_switch_char",
          label: "「交代（Mキー）」で べつの ナビに バトンタッチする",
          hint: "がめん右上の「👥 交代」ボタンを おしてみてね！",
          targetCount: 1,
          matcher: { kind: "switch_char" }
        },
        {
          id: "step_switch_discover",
          label: "交代した ナビで 発見を 1つ しらべる",
          hint: "ちかくの 気になる ものを スペースキー か タップで しらべよう！",
          targetCount: 1,
          matcher: { kind: "discover" }
        }
      ]
    },
    {
      id: "mission_wonders_science",
      title: "まちの「なぜ？」生活の不思議ハカセ",
      icon: "🔭",
      category: "navi_wonders",
      difficulty: 3,
      subjectLabel: "理科・生活の不思議",
      description: "「生活の不思議」を 3つ しらべて、なぜ そうなるのか クイズにも 2もん 正解しよう！",
      recommendedArea: "plaza",
      rewardCoins: 140,
      clearMessage: "「なぜだろう？」を かんがえて ためすのが 理科の だいご味！ きみは 立派な ハカセだ！",
      steps: [
        {
          id: "step_wonders_3",
          label: "「生活の不思議」カテゴリーの 発見を 3つ しらべる",
          hint: "噴水・波紋・カーブミラー・磁石・日時計など まちじゅうに あるよ！",
          targetCount: 3,
          matcher: { kind: "discover", category: "wonders" }
        },
        {
          id: "step_wonders_quiz_2",
          label: "生活クイズに 2もん 正解する",
          hint: "発見の 画面から「💡 生活クイズに ちょうせん！」を やってみてね！",
          targetCount: 2,
          matcher: { kind: "quiz" }
        }
      ]
    },
    {
      id: "mission_wonders_sky_water",
      title: "太陽・風・水の ふしぎ実験",
      icon: "🌈",
      category: "navi_wonders",
      difficulty: 2,
      subjectLabel: "理科・自然のしくみ",
      description: "太陽の かげや 虹、風や 気温をはかる しくみを 2つ くらべて しらべよう！",
      recommendedArea: "plaza",
      rewardCoins: 100,
      clearMessage: "光・風・水の はたらきが わかると、まいにちの 天気や 自然を みるのが 楽しくなるね！",
      steps: [
        {
          id: "step_sun_rainbow",
          label: "「中央広場の噴水と虹」か「広場の日時計と影」を しらべる",
          hint: "中央広場の まんなかを さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["plaza_fountain", "clock_sundial"] }
        },
        {
          id: "step_wind_weather",
          label: "「学校の百葉箱」か「校庭の風見鶏」か「かざぐるま」を しらべる",
          hint: "学校エリアや 川辺を あるいてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["weather_station", "school_weathervane", "wonders_windmill"] }
        }
      ]
    },
    {
      id: "mission_grand_explorer",
      title: "今日の まち探検 スペシャル！",
      icon: "🌟",
      category: "navi_wonders",
      difficulty: 3,
      subjectLabel: "総合・生活科",
      description: "ちがう エリアでの 発見・クイズ・たいけん の 3つに ちょうせんする スペシャルミッション！",
      recommendedArea: "plaza",
      rewardCoins: 160,
      clearMessage: "あるく・しらべる・かんがえる・たいけんする！ きょうの まち探検、大成功だね！！",
      steps: [
        {
          id: "step_grand_disc",
          label: "ちがう 2つ以上の エリアで 発見を 合計 3つ しらべる",
          hint: "いろんな エリアを あるいて 気になる ものを 3つ しらべてね！",
          targetCount: 3,
          matcher: { kind: "discover", distinctAreas: true }
        },
        {
          id: "step_grand_quiz",
          label: "生活クイズに 1もん 正解する",
          hint: "発見の 画面から クイズに ちょうせんしよう！",
          targetCount: 1,
          matcher: { kind: "quiz" }
        },
        {
          id: "step_grand_mg",
          label: "くらし体験 か お仕事体験を 1つ クリアする",
          hint: "図鑑の「くらし体験」「お仕事体験」タブや 町の人から 挑戦できるよ！",
          targetCount: 1,
          matcher: {
            kind: "minigame",
            minigameIds: [
              "supermarket",
              "cooking",
              "cleaning",
              "morning_routine",
              "trash_sort",
              "safe_crossing",
              "job_firefighter",
              "job_police",
              "job_delivery",
              "mail_sorting",
              "bike_check",
              "flower_bouquet",
              "librarian_sort"
            ]
          }
        }
      ]
    },
    // ==================== 7. 追加ミッション：交通安全・防災 (3) ====================
    {
      id: "mission_safety_school_route",
      title: "通学路の「子ども110番」と 黄色い旗",
      icon: "🚩",
      category: "safety",
      difficulty: 1,
      subjectLabel: "あんぜん・生活科",
      description: "学校へ 行く みちで みんなを まもってくれる「子ども110番の家」と「横断歩道 旗入れ」を しらべよう！",
      recommendedArea: "school",
      rewardCoins: 85,
      clearMessage: "通学路の たすけ合いの 目印を おぼえたね！ こまった ときは すぐ 大人の 人に たよろう！",
      steps: [
        {
          id: "step_kodomo_110",
          label: "住宅街で「『子ども110番の家』プレート」を しらべる",
          hint: "住宅街の あおいおうちの ちかく（北側）にある きいろと 赤の プレートだよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v14_kodomo_110"] }
        },
        {
          id: "step_crossing_flag",
          label: "学校まえの「通学路の 横断歩道 旗入れ」を しらべる",
          hint: "学校エリアの みなみ側の 出口ちかくを みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v14_crossing_flag_box"] }
        }
      ]
    },
    {
      id: "mission_safety_water_rescue",
      title: "水辺の あんぜん・川を まもる しくみ",
      icon: "🛟",
      category: "safety",
      difficulty: 2,
      subjectLabel: "あんぜん・社会科",
      description: "川辺を 安全に たのしむための 救命浮き輪・水位表示・水門の しくみを しらべよう！",
      recommendedArea: "riverside",
      rewardCoins: 100,
      clearMessage: "川には みんなを まもる 大事な 設備が たくさん あるんだね。大雨の 日は 川に 近づかないよう 気をつけよう！",
      steps: [
        {
          id: "step_lifebuoy",
          label: "「川辺の 救命浮き輪ボックス」を しらべる",
          hint: "川辺エリアの みなみ岸（橋の 東がわ）に ある 赤い ボックスだよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v14_lifebuoy_box"] }
        },
        {
          id: "step_river_gauge_sluice",
          label: "「川の水位表示」か「川の水門と治水のくふう」を しらべる",
          hint: "川辺エリアの 川ぎしを ひがしへ あるいて さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_river_gauge", "town_river_sluice"] }
        }
      ]
    },
    {
      id: "mission_safety_disaster_prep",
      title: "もしもの そなえ・まちの 防災グッズ",
      icon: "🆘",
      category: "safety",
      difficulty: 3,
      subjectLabel: "あんぜん・防災",
      description: "公園の かまどベンチや 駅前の 備蓄倉庫・井戸ポンプを しらべて、交通安全・防災クイズに 正解しよう！",
      recommendedArea: "station",
      rewardCoins: 135,
      clearMessage: "食べもの・水・あかり・お料理の そなえ！ まちじゅうの 防災の くふうが わかったね！",
      steps: [
        {
          id: "step_disaster_shed_bench",
          label: "「駅前の 防災備蓄倉庫」か「公園の 防災かまどベンチ」か「広域避難場所マップ」を しらべる",
          hint: "駅前エリアの 消防署まえ か、公園の ひがしがわを さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v15_station_disaster_shed", "v15_park_kamado_bench", "v14_station_evac_map"] }
        },
        {
          id: "step_disaster_pump_hose",
          label: "「災害時にも使える 井戸ポンプ」か「消防団ホース格納箱」か「ガスメーター」を しらべる",
          hint: "中央広場や 住宅街で さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v14_drinking_tap_plaza", "v15_plaza_fire_hose_box", "v14_gas_meter"] }
        },
        {
          id: "step_safety_quiz",
          label: "交通・安全に 関する 生活クイズに 1もん 正解する",
          hint: "しらべた 防災・安全の 画面から クイズに ちょうせんしよう！",
          targetCount: 1,
          matcher: { kind: "quiz", domain: "traffic_safety" }
        }
      ]
    },
    // ==================== 8. 追加ミッション：自然・季節・観察 (4) ====================
    {
      id: "mission_nature_summer",
      title: "なつの 虫とりと あじさい 観察",
      icon: "🌻",
      category: "nature",
      difficulty: 2,
      subjectLabel: "生活科・理科",
      description: "きせつを「なつ 🌻」に して、夏の 森の セミや カブトムシ、住宅街の アジサイを みつけよう！",
      recommendedArea: "forest",
      rewardCoins: 100,
      clearMessage: "セミの 声や カブトムシ、みずみずしい アジサイ！ 夏ならではの 自然が いっぱいだね！",
      steps: [
        {
          id: "step_summer_env",
          label: "きせつを「なつ 🌻」に する",
          hint: "がめん左上の きせつバッジを おして 夏に しよう！",
          targetCount: 1,
          matcher: { kind: "set_env", season: "summer" }
        },
        {
          id: "step_summer_items",
          label: "セミ・セミのぬけがら・カブトムシ・アジサイ・ヒマワリの どれかを 2つ しらべる",
          hint: "森エリア、住宅街の おうちの前、学校の 観察園を あるいてみよう！",
          targetCount: 2,
          matcher: {
            kind: "discover",
            discoveryIds: ["forest_cicada", "nature_cicada_shell", "rhino_beetle", "potted_hydrangea", "sunflower_garden"]
          }
        }
      ]
    },
    {
      id: "mission_nature_winter_morning",
      title: "ふゆの 朝の しもと 小鳥たち",
      icon: "❄️",
      category: "nature",
      difficulty: 2,
      subjectLabel: "生活科・理科",
      description: "きせつを「ふゆ ❄️」、じかんを「あさ 🌅」にして、寒い 朝ならではの 結晶や 森・公園の 生きものを かんさつしよう！",
      recommendedArea: "forest",
      rewardCoins: 110,
      clearMessage: "さむい 冬の 朝でも、霜の キラキラや 元気な 動物たちが 待っていたね！",
      steps: [
        {
          id: "step_winter_env",
          label: "きせつを「ふゆ ❄️」に する",
          hint: "がめん左上の きせつバッジを おして 冬に しよう！",
          targetCount: 1,
          matcher: { kind: "set_env", season: "winter" }
        },
        {
          id: "step_morning_env",
          label: "じかんを「あさ 🌅」に する",
          hint: "がめん左上の じかんバッジを おして「あさ」に しよう！",
          targetCount: 1,
          matcher: { kind: "set_env", timePeriod: "morning" }
        },
        {
          id: "step_winter_disc",
          label: "「霜の結晶」か「小鳥のバードバス」か「森のリス」か「フクロウの巣箱」を 2つ しらべる",
          hint: "森エリアの みなみ西や 公園の バードバスを さがしてみよう！",
          targetCount: 2,
          matcher: {
            kind: "discover",
            discoveryIds: ["wonders_frost", "v14_birdbath", "v15_forest_squirrel", "forest_owl", "v15_park_kingfisher"]
          }
        }
      ]
    },
    {
      id: "mission_nature_riverside_life",
      title: "きれいな 川と 生きもの 調査隊",
      icon: "🐟",
      category: "nature",
      difficulty: 2,
      subjectLabel: "理科・環境教育",
      description: "川辺エリアで 魚や 水辺の 植物を 2つ しらべて、川辺の 自然を かんさつ日記に かこう！",
      recommendedArea: "riverside",
      rewardCoins: 105,
      clearMessage: "きれいな 川に たくさんの 生きものが くらしていることが よく わかったね！",
      steps: [
        {
          id: "step_river_nature_2",
          label: "川辺エリアで 生きもの・植物を 2つ しらべる",
          hint: "アユ・アメンボ・サワガニ・バッタ・ヨシ・コスモスなどを さがそう！",
          targetCount: 2,
          matcher: { kind: "discover", area: "riverside", domain: "nature" }
        },
        {
          id: "step_river_obs",
          label: "川辺エリアの 発見を「かんさつ日記」に 1つ かく",
          hint: "川辺で みつけた 画面から「🎨 かんさつ日記にかく」を おしてね！",
          targetCount: 1,
          matcher: { kind: "observation", area: "riverside" }
        }
      ]
    },
    {
      id: "mission_nature_sketch_pro",
      title: "お外で スケッチ！ かんさつ日記マスター",
      icon: "🎨",
      category: "nature",
      difficulty: 3,
      subjectLabel: "生活科・図工/理科",
      description: "学校や 公園の 生きもの・植物を 2つ しらべて、かんさつ日記に 2さつ スケッチしよう！",
      recommendedArea: "school",
      rewardCoins: 140,
      clearMessage: "よく 見て、色や かたちを かんさつして かけたね！ きみは かんさつ日記マスターだ！",
      steps: [
        {
          id: "step_obs_targets",
          label: "学校の ウサギ小屋・アサガオ棚・ヒマワリ畑・公園のカワセミ・ヘチマの どれかを 2つ しらべる",
          hint: "学校エリアや 公園エリアを じっくり 探検しよう！",
          targetCount: 2,
          matcher: {
            kind: "discover",
            discoveryIds: [
              "v15_school_rabbit_hutch",
              "v15_school_gourd_trellis",
              "sunflower_garden",
              "v15_park_kingfisher",
              "v15_park_green_curtain",
              "v14_insect_obs_corner"
            ]
          }
        },
        {
          id: "step_obs_2",
          label: "「かんさつ日記」に 合計 2つ スケッチを かく",
          hint: "みつけた 植物や 生きものの 画面から かんさつ日記を かいてみよう！",
          targetCount: 2,
          matcher: { kind: "observation" }
        }
      ]
    },
    // ==================== 9. 追加ミッション：くらし・家庭科 (3) ====================
    {
      id: "mission_life_utilities",
      title: "おうちの 水道・ガス・電気の しくみ",
      icon: "🔋",
      category: "life",
      difficulty: 2,
      subjectLabel: "家庭科・社会科",
      description: "おうちの まわりにある 水道メーター・ガスメーター・クリーンエネルギーの 設備を しらべよう！",
      recommendedArea: "residential",
      rewardCoins: 100,
      clearMessage: "まいにち 使う 水・ガス・電気を はかる メーターと エコな 設備の ひみつが わかったね！",
      steps: [
        {
          id: "step_meters",
          label: "「水道メーター」か「ガスメーター」を しらべる",
          hint: "住宅街の おうちの そとを あるいて さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["equip_water_meter", "v14_gas_meter"] }
        },
        {
          id: "step_clean_energy",
          label: "「太陽光パネルと省エネ」か「EVじゅうでんスタンド」か「家の照明スイッチ」を しらべる",
          hint: "住宅街の みなみがわ や 自分の家の なかを みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["town_solar_panel", "v15_res_ev_charger", "home_light_switch"] }
        }
      ]
    },
    {
      id: "mission_life_clothing_laundry",
      title: "おようふくと おせんたくの くふう",
      icon: "👕",
      category: "life",
      difficulty: 2,
      subjectLabel: "家庭科・衣生活",
      description: "おうちと まちを めぐって、おようふくを きれいに たもつ 洗濯や 季節の 服装の くふうを しらべよう！",
      recommendedArea: "home_inside",
      rewardCoins: 95,
      clearMessage: "せんたく表示や お日さまの 力を いかすと、お気に入りの 服が ずっと 長持ちするね！",
      steps: [
        {
          id: "step_home_clothes",
          label: "自分の家で「洗濯機と洗濯表示」か「洗濯ばさみとハンガー」か「クローゼット」を しらべる",
          hint: "住宅街の あかい屋根の おうちに はいって しらべよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["home_washing_machine", "home_clothespin", "home_closet"] }
        },
        {
          id: "step_town_laundry",
          label: "「コインランドリー」か「庭の洗濯物と天気」か「クリーニング店」を しらべる",
          hint: "住宅街や 商店街に あるよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["shop_coin_laundry", "town_laundry_line", "shop_cleaning"] }
        }
      ]
    },
    {
      id: "mission_life_food_table",
      title: "おいしい 食卓と 食べものの 旅",
      icon: "🥢",
      category: "life",
      difficulty: 3,
      subjectLabel: "家庭科・食生活",
      description: "まちの お店から おうちの 食卓まで、食べものを おいしく 安全に まもる 知恵を しらべて クイズに 答えよう！",
      recommendedArea: "shopping",
      rewardCoins: 130,
      clearMessage: "つくってくれる 人と まもる 知恵のおかげで、まいにち おいしく「いただきます」ができるんだね！",
      steps: [
        {
          id: "step_food_shop",
          label: "「朝づくり おとうふ屋さん」か「八百屋さんの旬やさい」か「食品表示ラベル」を しらべる",
          hint: "商店街の お店を まわってみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v15_shop_tofu", "greengrocer_veggies", "super_food_label"] }
        },
        {
          id: "step_food_home",
          label: "自分の家で「食卓と食事のマナー」か「食品保存容器と保冷剤」か「冷蔵庫」を しらべる",
          hint: "自分の家の ダイニング・台所へ いってみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["home_dining_table", "home_food_container", "home_fridge"] }
        },
        {
          id: "step_food_quiz",
          label: "食生活に 関する 生活クイズに 1もん 正解する",
          hint: "おとうふ屋さん・冷蔵庫・お野菜などの クイズに ちょうせんしよう！",
          targetCount: 1,
          matcher: { kind: "quiz", domain: "food_life" }
        }
      ]
    },
    // ==================== 10. 追加ミッション：お店・おしごと (3) ====================
    {
      id: "mission_job_mail_news",
      title: "てがみと ニュースを 届ける しごと",
      icon: "📮",
      category: "shop_job",
      difficulty: 2,
      subjectLabel: "社会科・生活科",
      description: "ポストや 新聞受けの しくみを しらべて、商店街で「ゆうびんしわけ体験」か「はいたつやさん体験」を クリアしよう！",
      recommendedArea: "shopping",
      rewardCoins: 105,
      clearMessage: "郵便番号や あて名のおかげで、たいせつな お手紙や ニュースが まちじゅうに 届くんだね！",
      steps: [
        {
          id: "step_post_news_disc",
          label: "「レトロな丸型ポスト」か「玄関の 新聞受け」か「宅配ロッカー」を しらべる",
          hint: "住宅街の 道路ぞいや おうちの 前を みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["red_mailbox", "v14_newspaper_box", "v15_res_delivery_locker"] }
        },
        {
          id: "step_mail_mg",
          label: "「ゆうびんしわけ体験」か「はいたつやさん体験」を クリアする",
          hint: "商店街の 郵便しわけ所 か 宅配トラックの まえに いる 人に 話しかけよう！",
          targetCount: 1,
          matcher: { kind: "minigame", minigameIds: ["mail_sorting", "job_delivery"] }
        }
      ]
    },
    {
      id: "mission_shop_eco_loop",
      title: "もったいない！ まちの エコショップめぐり",
      icon: "♻️",
      category: "shop_job",
      difficulty: 2,
      subjectLabel: "社会科・消費/環境",
      description: "回収ボックスと 直して使う お店を めぐって、「3R（リデュース・リユース・リサイクル）」を まちで みつけよう！",
      recommendedArea: "shopping",
      rewardCoins: 100,
      clearMessage: "なおして つかったり 分けて 集めたり！ 「もったいない」の 心が まちに いっぱいだね！",
      steps: [
        {
          id: "step_eco_boxes",
          label: "「牛乳パック回収箱」か「食品トレイのリサイクル箱」か「エコステーション」を しらべる",
          hint: "商店街の スーパーまえ や 中央広場に あるよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v14_milk_carton_box", "super_recycle_tray", "v14_eco_station"] }
        },
        {
          id: "step_eco_shops",
          label: "「なんでも修理屋さん」か「リサイクルショップ」か「まちの電気屋さん（LEDと省エネ）」を しらべる",
          hint: "商店街の みなみがわを あるいて さがそう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["shop_repair", "shop_recycle", "v15_shop_electronics"] }
        }
      ]
    },
    {
      id: "mission_shop_craft_town",
      title: "商店街の すてきな お店めぐり",
      icon: "🍬",
      category: "shop_job",
      difficulty: 1,
      subjectLabel: "生活科・地域社会",
      description: "商店街の いろんな 専門のお店を 2つ しらべて、商店街にいる まちの人と 1人 おしゃべりしよう！",
      recommendedArea: "shopping",
      rewardCoins: 90,
      clearMessage: "商店街には それぞれ とくいな ことを もつ お店が ならんでいて、とっても にぎやかだね！",
      steps: [
        {
          id: "step_shops_2",
          label: "駄菓子屋さん・和菓子屋さん・とけい屋さん・くつ屋さん・薬局の どれかを 2つ しらべる",
          hint: "商店街の きた側と みなみ側を ぐるっと 歩いてみよう！",
          targetCount: 2,
          matcher: {
            kind: "discover",
            discoveryIds: ["v15_shop_dagashi", "shop_wagashi", "shop_clock", "shop_shoes", "shop_pharmacy", "v15_shop_tofu"]
          }
        },
        {
          id: "step_shop_talk",
          label: "商店街に いる まちの人（八百屋さん・お客さん など）と 1人 話す",
          hint: "商店街を あるいている 人に スペースキー か タップで 話しかけてね！",
          targetCount: 1,
          matcher: { kind: "talk_townsperson", area: "shopping" }
        }
      ]
    },
    // ==================== 11. 追加ミッション：まちのしくみ・公共 (3) ====================
    {
      id: "mission_town_weather_watch",
      title: "校庭の お天気かんそく隊！",
      icon: "🌡️",
      category: "town_public",
      difficulty: 2,
      subjectLabel: "理科・気象",
      description: "百葉箱・雨量計・風見鶏・雲など、まちの お天気を はかる 道具を 3つ しらべよう！",
      recommendedArea: "school",
      rewardCoins: 110,
      clearMessage: "気温・雨の量・風の向き・雲の かたち！ ぜんぶ あわせると 天気の 変化が みえてくるね！",
      steps: [
        {
          id: "step_hyakuyou",
          label: "「学校の百葉箱」を しらべる",
          hint: "学校エリアの にしがわ（校舎の よこ）にある 白い 箱だよ！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["weather_station"] }
        },
        {
          id: "step_rain_wind",
          label: "「校庭の 雨量計」か「校庭の 風見鶏」を しらべる",
          hint: "学校の 校庭の まわりを さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v14_rain_gauge", "school_weathervane"] }
        },
        {
          id: "step_clouds_sun",
          label: "「天気を おしえる 雲の かたち」か「広場の日時計と影」を しらべる",
          hint: "川辺の きた側 か 中央広場を あるいてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["wonders_clouds", "clock_sundial"] }
        }
      ]
    },
    {
      id: "mission_town_public_services",
      title: "みんなの ための 公共しせつ・案内板",
      icon: "🏛️",
      category: "town_public",
      difficulty: 2,
      subjectLabel: "社会科・生活科",
      description: "まちを わかりやすく 案内する 地図や、みんなが 使える 公共サービスを 2つ しらべよう！",
      recommendedArea: "library",
      rewardCoins: 100,
      clearMessage: "案内板や 移動図書館・公衆トイレなど、みんなが べんりに すごせる くふうが たくさんだね！",
      steps: [
        {
          id: "step_info_boards",
          label: "「公共施設 案内図」か「商店街 おみせ案内図」か「駅前の まち案内所」を しらべる",
          hint: "中央広場・商店街・駅前の いりぐち付近を さがそう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["equip_guide_map", "v14_shopping_map", "v15_station_info_kiosk"] }
        },
        {
          id: "step_public_services",
          label: "「移動図書館『そよかぜ号』」か「公民館の掲示板」か「公衆トイレ」を しらべる",
          hint: "図書館エリアや 中央広場を みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v15_library_bookmobile", "culture_hall_board", "town_public_restroom"] }
        }
      ]
    },
    {
      id: "mission_town_school_yard",
      title: "校庭・ともだち・健康の 発見",
      icon: "🏃",
      category: "town_public",
      difficulty: 1,
      subjectLabel: "生活科・体育",
      description: "小学校の 校庭で スポーツや 学校の 設備を 2つ しらべて、校庭の 先生に 話しかけよう！",
      recommendedArea: "school",
      rewardCoins: 85,
      clearMessage: "校庭は 体を うごかしたり 自然を かんさつしたり できる すてきな 場所だね！",
      steps: [
        {
          id: "step_school_yard_2",
          label: "学校（校庭）エリアで 発見を 2つ しらべる",
          hint: "鉄棒・白線ひき・旗ポール・足あらい場・ウサギ小屋などを さがそう！",
          targetCount: 2,
          matcher: { kind: "discover", area: "school" }
        },
        {
          id: "step_school_yard_talk",
          label: "校庭の「がっこうの せんせい」に 話しかける",
          hint: "校舎の いりぐちの すぐ 前に いるよ！",
          targetCount: 1,
          matcher: { kind: "talk_townsperson", townspersonIds: ["teacher"] }
        }
      ]
    },
    // ==================== 12. 追加ミッション：ナビ・ふしぎ (4) ====================
    {
      id: "mission_wonders_evening_lights",
      title: "ゆうがた〜よるの まちの あかり散歩",
      icon: "🏮",
      category: "navi_wonders",
      difficulty: 2,
      subjectLabel: "理科・あんぜん",
      description: "じかんを「ゆうがた」か「よる」に 切りかえて、まちを やさしく 照らす 2つの あかりを しらべよう！",
      recommendedArea: "shopping",
      rewardCoins: 100,
      clearMessage: "夕方の あたたかい ちょうちんや ソーラー街灯、あかりにも いろんな 種類が あるんだね！",
      steps: [
        {
          id: "step_evening_set",
          label: "じかんを「ゆうがた 🌇」か「よる 🌙」に する",
          hint: "がめん左上の じかんバッジを おして 夕方や 夜に しよう！",
          targetCount: 1,
          matcher: { kind: "set_env", timePeriod: "evening" }
        },
        {
          id: "step_evening_lights",
          label: "「商店街のちょうちん」「ソーラー街灯」「防犯灯」「街灯」の どれかを 2つ しらべる",
          hint: "商店街や 中央広場を あるいて みてね！",
          targetCount: 2,
          matcher: {
            kind: "discover",
            discoveryIds: ["shopping_lantern", "v15_plaza_solar_light", "plaza_security_lamp", "town_street_light"]
          }
        }
      ]
    },
    {
      id: "mission_wonders_sunny_light",
      title: "ハレの日の ひかり・かげ・電気の ふしぎ",
      icon: "🌞",
      category: "navi_wonders",
      difficulty: 2,
      subjectLabel: "理科・エネルギー",
      description: "てんきを「ハレ ☀️」に して、太陽の 光を いかす まちの くふうを 2つ しらべよう！",
      recommendedArea: "plaza",
      rewardCoins: 100,
      clearMessage: "おひさまの 光は かげで 時刻を おしえてくれたり、電気を つくったり 大活躍だね！",
      steps: [
        {
          id: "step_sunny_set",
          label: "てんきを「ハレ ☀️」に する",
          hint: "がめん左上の てんきバッジが ☀️ ハレに なっているか たしかめよう！",
          targetCount: 1,
          matcher: { kind: "set_env", weather: "sunny" }
        },
        {
          id: "step_sunny_items",
          label: "「日時計と影」「天窓と風通し」「太陽光パネル」「ソーラー街灯」「望遠鏡」の どれかを 2つ しらべる",
          hint: "中央広場・商店街・住宅街・図書館を めぐってみよう！",
          targetCount: 2,
          matcher: {
            kind: "discover",
            discoveryIds: ["clock_sundial", "arcade_skylight", "town_solar_panel", "v15_plaza_solar_light", "v15_library_telescope"]
          }
        }
      ]
    },
    {
      id: "mission_navi_town_cross",
      title: "ナビと いっしょに！ まち大横断ミッション",
      icon: "🧭",
      category: "navi_wonders",
      difficulty: 3,
      subjectLabel: "総合・人との関わり",
      description: "ナビの なかまと おしゃべりし、べつの ナビに バトンタッチして、ちがう エリアを 大横断しよう！",
      recommendedArea: "plaza",
      rewardCoins: 145,
      clearMessage: "ナビどうしで バトンタッチしながら まちじゅうを 探検！ すばらしい チームワークだ！",
      steps: [
        {
          id: "step_cross_talk",
          label: "まちに いる ほかの ナビに 1人 話しかける",
          hint: "マップを みて ちかくの ナビに 話しかけてみよう！",
          targetCount: 1,
          matcher: { kind: "talk_npc" }
        },
        {
          id: "step_cross_switch",
          label: "「交代（Mキー）」で べつの ナビに 交代する",
          hint: "右上の「👥 交代」から べつの ナビを えらぼう！",
          targetCount: 1,
          matcher: { kind: "switch_char" }
        },
        {
          id: "step_cross_discover",
          label: "ちがう 2つ以上の エリアで 発見を 合計 3つ しらべる",
          hint: "交代した 先の エリアと となりの エリアで 3つ みつけてね！",
          targetCount: 3,
          matcher: { kind: "discover", distinctAreas: true }
        }
      ]
    },
    {
      id: "mission_wonders_sound_science",
      title: "まちの 音と 科学の なぞを とけ！",
      icon: "🔬",
      category: "navi_wonders",
      difficulty: 3,
      subjectLabel: "理科・生活の不思議",
      description: "音で しらせる しくみと 電気・電波の ふしぎを しらべて、「生活の不思議」クイズに 正解しよう！",
      recommendedArea: "station",
      rewardCoins: 140,
      clearMessage: "身のまわりの「なぜ？」には、ちゃんとした 科学の 理由が あるんだね！",
      steps: [
        {
          id: "step_sound_item",
          label: "「音響式信号機」「つり鐘」「防災行政無線」「平和のかね」の どれかを 1つ しらべる",
          hint: "駅前・図書館・中央広場・公園を みてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["equip_acoustic_signal", "culture_temple_bell", "town_disaster_speaker", "park_peace_bell"] }
        },
        {
          id: "step_science_item",
          label: "「自動改札機とICカード」「LEDと省エネ」「透水性舗装」の どれかを 1つ しらべる",
          hint: "駅前・商店街・中央広場の あたらしい 発見を さがしてみよう！",
          targetCount: 1,
          matcher: { kind: "discover", discoveryIds: ["v15_station_ticket_gate", "v15_shop_electronics", "v15_plaza_permeable_paving"] }
        },
        {
          id: "step_wonders_quiz",
          label: "「生活の不思議」カテゴリーの クイズに 1もん 正解する",
          hint: "発見の 画面から「💡 生活クイズに ちょうせん！」を やってね！",
          targetCount: 1,
          matcher: { kind: "quiz", category: "wonders" }
        }
      ]
    }
  ];
  var MISSION_MAP = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));
  function getMissionRemainingSummary(mission, save2) {
    const active = save2.activeMission?.missionId === mission.id ? save2.activeMission : null;
    let completedSteps = 0;
    let remainingUnits = 0;
    for (const step of mission.steps) {
      const cur = Math.min(step.targetCount, active?.stepCounts[step.id] ?? 0);
      if (cur >= step.targetCount) completedSteps++;
      remainingUnits += Math.max(0, step.targetCount - cur);
    }
    return {
      completedSteps,
      totalSteps: mission.steps.length,
      remainingUnits,
      isComplete: remainingUnits === 0
    };
  }
  function getTodaysRecommendedMissions(save2) {
    const uncompleted = MISSIONS.filter((m) => !save2.completedMissions?.[m.id]);
    const pool = uncompleted.length >= 3 ? uncompleted : MISSIONS;
    const prioritized = [];
    const pushUnique = (m) => {
      if (m && !prioritized.some((x) => x.id === m.id)) prioritized.push(m);
    };
    if (save2.weather === "rainy") {
      pushUnique(pool.find((m) => m.id === "mission_nature_rain"));
    } else {
      pushUnique(pool.find((m) => m.id === "mission_wonders_sunny_light"));
    }
    if (save2.season === "spring") {
      pushUnique(pool.find((m) => m.id === "mission_nature_spring"));
    } else if (save2.season === "summer") {
      pushUnique(pool.find((m) => m.id === "mission_nature_summer"));
    } else if (save2.season === "autumn") {
      pushUnique(pool.find((m) => m.id === "mission_nature_autumn_winter"));
    } else if (save2.season === "winter") {
      pushUnique(pool.find((m) => m.id === "mission_nature_winter_morning"));
    }
    const hour = (save2.timeMinutes ?? 600) / 60;
    if (hour >= 16 || hour < 5.5) {
      pushUnique(pool.find((m) => m.id === "mission_wonders_evening_lights"));
    }
    const catOrder = ["safety", "nature", "life", "shop_job", "town_public", "navi_wonders"];
    for (const cat of catOrder) {
      if (prioritized.length >= 3) break;
      const match = pool.find((m) => m.category === cat && !prioritized.some((p) => p.id === m.id));
      pushUnique(match);
    }
    for (const m of pool) {
      if (prioritized.length >= 3) break;
      pushUnique(m);
    }
    return prioritized.slice(0, 3);
  }
  function doesStepMatchEvent(step, event, alreadyMatchedKeys) {
    const m = step.matcher;
    if (m.kind === "discover" && event.kind === "discover") {
      const d = event.discovery;
      if (m.discoveryIds && !m.discoveryIds.includes(d.id)) return { matched: false, uniqueKey: "" };
      if (m.area && d.area !== m.area) return { matched: false, uniqueKey: "" };
      if (m.category && d.category !== m.category) return { matched: false, uniqueKey: "" };
      if (m.domain && getDiscoveryDomain(d) !== m.domain) return { matched: false, uniqueKey: "" };
      if (m.season && event.season !== m.season) return { matched: false, uniqueKey: "" };
      if (m.weather && event.weather !== m.weather) return { matched: false, uniqueKey: "" };
      if (m.timePeriod && event.timePeriod !== m.timePeriod) return { matched: false, uniqueKey: "" };
      const uniqueKey = `disc:${d.id}`;
      if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: "" };
      if (m.distinctAreas && alreadyMatchedKeys.length >= step.targetCount - 1) {
        const existingAreas = new Set(
          alreadyMatchedKeys.map((k) => DISCOVERY_MAP[k.replace("disc:", "")]?.area).filter(Boolean)
        );
        existingAreas.add(d.area);
        if (existingAreas.size < 2) {
          return { matched: false, uniqueKey: "" };
        }
      }
      return { matched: true, uniqueKey };
    }
    if (m.kind === "quiz" && event.kind === "quiz") {
      const d = DISCOVERY_MAP[event.discoveryId];
      if (m.discoveryIds && !m.discoveryIds.includes(event.discoveryId)) return { matched: false, uniqueKey: "" };
      if (m.area && (!d || d.area !== m.area)) return { matched: false, uniqueKey: "" };
      if (m.category && (!d || d.category !== m.category)) return { matched: false, uniqueKey: "" };
      if (m.domain && (!d || getDiscoveryDomain(d) !== m.domain)) return { matched: false, uniqueKey: "" };
      const uniqueKey = `quiz:${event.discoveryId}`;
      if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: "" };
      return { matched: true, uniqueKey };
    }
    if (m.kind === "minigame" && event.kind === "minigame") {
      if (!m.minigameIds.includes(event.minigameId)) return { matched: false, uniqueKey: "" };
      const uniqueKey = `mg:${event.minigameId}`;
      if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: "" };
      return { matched: true, uniqueKey };
    }
    if (m.kind === "talk_npc" && event.kind === "talk_npc") {
      if (m.characterIds && !m.characterIds.includes(event.characterId)) return { matched: false, uniqueKey: "" };
      const uniqueKey = `npc:${event.characterId}`;
      if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: "" };
      return { matched: true, uniqueKey };
    }
    if (m.kind === "talk_townsperson" && event.kind === "talk_townsperson") {
      if (m.townspersonIds && !m.townspersonIds.includes(event.townspersonId)) return { matched: false, uniqueKey: "" };
      if (m.area && event.area !== m.area) return { matched: false, uniqueKey: "" };
      const uniqueKey = `tp:${event.townspersonId}`;
      if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: "" };
      return { matched: true, uniqueKey };
    }
    if (m.kind === "buy_bread" && event.kind === "buy_bread") {
      return { matched: true, uniqueKey: `bread:${alreadyMatchedKeys.length}` };
    }
    if (m.kind === "switch_char" && event.kind === "switch_char") {
      return { matched: true, uniqueKey: `switch:${event.characterId}` };
    }
    if (m.kind === "set_env" && event.kind === "set_env") {
      if (m.season) {
        if (step.id === "step_aw_env") {
          if (event.season !== "autumn" && event.season !== "winter") return { matched: false, uniqueKey: "" };
        } else if (event.season !== m.season) {
          return { matched: false, uniqueKey: "" };
        }
      }
      if (m.weather && event.weather !== m.weather) return { matched: false, uniqueKey: "" };
      if (m.timePeriod) {
        if (event.timePeriod !== m.timePeriod) return { matched: false, uniqueKey: "" };
      }
      return { matched: true, uniqueKey: `env:${step.id}` };
    }
    if (m.kind === "observation" && event.kind === "observation") {
      if (m.area && event.area !== m.area) return { matched: false, uniqueKey: "" };
      if (m.category && event.category !== m.category) return { matched: false, uniqueKey: "" };
      const uniqueKey = `obs:${event.entryId}`;
      if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: "" };
      return { matched: true, uniqueKey };
    }
    return { matched: false, uniqueKey: "" };
  }
  function applyMissionEvent(save2, event) {
    const active = save2.activeMission;
    if (!active) return { updated: false, justCompleted: false };
    const mission = MISSION_MAP[active.missionId];
    if (!mission) return { updated: false, justCompleted: false };
    let updated = false;
    for (const step of mission.steps) {
      const curCount = active.stepCounts[step.id] ?? 0;
      if (curCount >= step.targetCount) continue;
      const keys = active.matchedKeys[step.id] ?? [];
      const check = doesStepMatchEvent(step, event, keys);
      if (check.matched) {
        active.stepCounts[step.id] = Math.min(step.targetCount, curCount + 1);
        active.matchedKeys[step.id] = [...keys, check.uniqueKey];
        updated = true;
      }
    }
    if (!updated) return { updated: false, justCompleted: false };
    const allDone = mission.steps.every((s) => (active.stepCounts[s.id] ?? 0) >= s.targetCount);
    if (allDone) {
      const prev = save2.completedMissions[mission.id];
      save2.completedMissions[mission.id] = {
        id: mission.id,
        count: (prev?.count ?? 0) + 1,
        completedBy: save2.activeCharacter,
        timestamp: Date.now()
      };
      save2.nicoCoins += mission.rewardCoins;
      save2.activeMission = null;
      return { updated: true, justCompleted: true, mission };
    }
    return { updated: true, justCompleted: false, mission };
  }
  function initActiveMissionState(mission, save2, timePeriod) {
    const stepCounts = {};
    const matchedKeys = {};
    for (const step of mission.steps) {
      if (step.matcher.kind === "set_env") {
        const m = step.matcher;
        let ok = true;
        if (m.season) {
          if (step.id === "step_aw_env") ok = save2.season === "autumn" || save2.season === "winter";
          else ok = save2.season === m.season;
        }
        if (ok && m.weather) ok = save2.weather === m.weather;
        if (ok && m.timePeriod) ok = timePeriod === m.timePeriod;
        if (ok) {
          stepCounts[step.id] = 1;
          matchedKeys[step.id] = [`env:${step.id}`];
        }
      }
    }
    save2.activeMission = {
      missionId: mission.id,
      stepCounts,
      matchedKeys,
      startedAt: Date.now()
    };
  }

  // src/data/quizzesWondersV10.ts
  var WONDERS_V10_QUIZZES = [
    // ---- 道路・町の設備の不思議 ----
    {
      discoveryId: "equip_transformer",
      domain: "community",
      diagramId: "electricity_grid",
      question: "電柱の 上に ある 灰色の 箱は、何のために あるでしょう？",
      choices: ["電気を 家で 使える 強さに かえるため", "雨水を ためるため", "小鳥の 巣に するため"],
      correctIndex: 0,
      explanation: "発電所から 届く 電気は 強いので、電柱の 箱で 家で 使える 強さに かえているよ。"
    },
    {
      discoveryId: "town_rain_drain",
      domain: "community",
      diagramId: "rain_drain",
      question: "道路に ふった 雨水は、雨水ますの あと どこへ 流れていくでしょう？",
      choices: ["地下の 管を 通って、川などへ 流れる", "水道の 蛇口へ もどる", "ぜんぶ 空へ 飛んでいく"],
      correctIndex: 0,
      explanation: "雨水は、道路の ますから 地下の 管へ 入り、川などへ 流れていくよ。町によって しくみは ちがうんだ。"
    },
    {
      discoveryId: "equip_water_meter",
      domain: "community",
      diagramId: "water_supply",
      question: "おうちの 蛇口から 水が 出るまでに、どこで 水を きれいに するでしょう？",
      choices: ["浄水場", "消防署", "郵便局"],
      correctIndex: 0,
      explanation: "川や ダムなどから 集めた 水は、浄水場できれいにして、水道管を 通って おうちに 届くよ。"
    },
    {
      discoveryId: "equip_guardrail",
      domain: "traffic_safety",
      question: "歩道と 車道の あいだに ある ガードレールは、何のために あるでしょう？",
      choices: ["車が 歩道に 入るのを ふせぎ、人を 守るため", "雨水を かくすため", "自転車の 練習を するため"],
      correctIndex: 0,
      explanation: "ガードレールは、車が 歩道に 入りにくくして、歩く 人などを 守る 工夫だよ。"
    },
    {
      discoveryId: "equip_road_sign_stop",
      domain: "traffic_safety",
      question: "赤い「止まれ」の 標識を 見た 車は、どうするでしょう？",
      choices: ["交差点の 手前で 止まる", "速く 走りぬける", "クラクションを ならす"],
      correctIndex: 0,
      explanation: "「止まれ」の 標識は、車に 一度 止まって 安全を たしかめるように 知らせているよ。"
    },
    {
      discoveryId: "equip_road_reflector",
      domain: "traffic_safety",
      diagramId: "curve_mirror_reflect",
      question: "道路の 反射材が 夜に 光って 見えるのは、なぜでしょう？",
      choices: ["車の ライトの 光を 返すから", "中で 電気を 作っているから", "小さな 電球が 光るから"],
      correctIndex: 0,
      explanation: "反射材は、車の ライトの 光を もと来た 方向へ 返すよ。だから 運転する 人から 見えやすくなるんだ。"
    },
    {
      discoveryId: "equip_acoustic_signal",
      domain: "people",
      diagramId: "traffic_signal",
      question: "横断歩道の 信号から 音が なるのは、だれに 役立つでしょう？",
      choices: ["目の 見えにくい 人に 青信号を 知らせるため", "鳥を よびよせるため", "音楽を 聞かせるため"],
      correctIndex: 0,
      explanation: "信号の 音は、目の 見えにくい 人にも 青になったことを 知らせる 工夫だよ。"
    },
    {
      discoveryId: "equip_stop_line",
      domain: "traffic_safety",
      diagramId: "traffic_signal",
      question: "赤信号で 止まる 車は、どこで 止まるでしょう？",
      choices: ["横断歩道の 手前に ある 停止線の前", "横断歩道の 真ん中", "信号機を すぎた ところ"],
      correctIndex: 0,
      explanation: "停止線は、車が 止まる 場所を 示す 白い 線だよ。横断歩道の 手前で 止まろう。"
    },
    {
      discoveryId: "equip_evac_sign",
      domain: "traffic_safety",
      diagramId: "evacuation_diff",
      question: "「避難場所」と「避難所」は、同じ 場所の ことを いうのでしょうか？",
      choices: ["役目が ちがう。避難場所は 命を守るために 逃げる所、避難所は しばらく過ごす所", "まったく 同じ 意味", "避難所は 公園の 遊具のこと"],
      correctIndex: 0,
      explanation: "避難場所は 災害の 危険から 命を 守るために 逃げる所。避難所は 家に 戻れないときなどに しばらく 過ごす所だよ。どこへ 行くかは 大人と 地域の ハザードマップで たしかめよう。"
    },
    {
      discoveryId: "equip_bollard",
      domain: "traffic_safety",
      question: "公園や 歩道の 入り口に 車止めが あるのは、どうしてでしょう？",
      choices: ["車が 入ってくるのを ふせぎ、歩く 人を 守るため", "背くらべを するため", "かけっこの ゴールに するため"],
      correctIndex: 0,
      explanation: "車止めは、車が 歩道や 公園に 入りにくくして、歩く 人を 守るために あるよ。"
    },
    {
      discoveryId: "public_phone",
      domain: "traffic_safety",
      question: "公衆電話は、どんなときに 役立つでしょう？",
      choices: ["携帯電話が 使えないときなどに、電話を かけられる", "飲みものを 買う", "本を 借りる"],
      correctIndex: 0,
      explanation: "公衆電話からは、110ばんや 119ばんにも 電話できるよ。災害のときに 使えることも あるので、場所を 知っておくと 安心だね。"
    },
    {
      discoveryId: "fire_hydrant",
      domain: "traffic_safety",
      question: "赤い 消火栓は、火事のとき 何に 使うでしょう？",
      choices: ["消防車の ホースを つないで、水を 出す", "消防車を 充電する", "煙を すいこむ"],
      correctIndex: 0,
      explanation: "消火栓は 地下の 水道管につながっているよ。消防車が ホースを つないで、火を 消す 水を 取り出すんだ。"
    },
    // ---- 自然・季節・生き物の不思議 ----
    {
      discoveryId: "park_dandelion",
      domain: "nature",
      diagramId: "plant_dandelion",
      question: "タンポポの 白い わた毛は、何のために あるでしょう？",
      choices: ["たねを 風に のせて 運ぶため", "雨水を ためるため", "虫を つかまえるため"],
      correctIndex: 0,
      explanation: "わた毛は 風を うけて、たねを 遠くまで 運ぶ 手伝いを するよ。"
    },
    {
      discoveryId: "nature_earthworm",
      domain: "nature",
      question: "ミミズが 土の中で する 仕事は、どれでしょう？",
      choices: ["土を ほぐし、落ち葉などを くずす 手伝いを する", "土を 石に かえる", "花に 水を かける"],
      correctIndex: 0,
      explanation: "ミミズは 土の中を 動いて 土を ほぐすよ。落ち葉などを 食べて、土を ゆたかにする 手伝いも するんだ。"
    },
    {
      discoveryId: "park_ants",
      domain: "nature",
      question: "アリは、えさの ある 場所を 仲間に どうやって 知らせるでしょう？",
      choices: ["地面に においの 道しるべを つける", "地図を 書いて わたす", "歌を うたう"],
      correctIndex: 0,
      explanation: "えさを 見つけた アリは、帰るときに においの 道しるべを のこすよ。仲間は その においを たどるんだ。"
    },
    {
      discoveryId: "nature_frog_eggs",
      domain: "nature",
      diagramId: "frog_lifecycle",
      question: "カエルは、どんな 順番で 大きくなるでしょう？",
      choices: ["たまご → おたまじゃくし → カエル", "さなぎ → たまご → カエル", "おたまじゃくし → いもむし → カエル"],
      correctIndex: 0,
      explanation: "水の中の たまごから おたまじゃくしが 生まれ、足が はえて、しっぽが なくなると カエルに なるよ。"
    },
    {
      discoveryId: "nature_tree_rings",
      domain: "nature",
      question: "木の 切り口に ある 年輪を 数えると、何が わかるでしょう？",
      choices: ["木が 育った 年月の 目安", "木に とまった 鳥の 名前", "木が 歩いた 場所"],
      correctIndex: 0,
      explanation: "多くの 木では、年輪が 1年に 1本ずつ ふえるよ。輪を 数えると、木が 何年くらい 育ったかの 目安に なるんだ。"
    },
    {
      discoveryId: "wonders_frost",
      domain: "nature",
      question: "寒い 朝、葉っぱに 白い 霜が つくのは、なぜでしょう？",
      choices: ["空気の中の 水分が 冷えて、小さな 氷に なるから", "白い ペンキが ぬられるから", "塩が 空から ふるから"],
      correctIndex: 0,
      explanation: "地面や 葉が とても 冷えると、空気の中の 水分が 小さな 氷に なって、霜が できるよ。"
    },
    {
      discoveryId: "wonders_windmill",
      domain: "nature",
      question: "「風が ふく」とは、空気が どうなること でしょう？",
      choices: ["空気が 動くこと", "山が 息を はくこと", "電線が うちわに なること"],
      correctIndex: 0,
      explanation: "風は 空気が 動くことだよ。あたたかさの ちがいなどで、空気が 動くことが あるんだ。"
    },
    {
      discoveryId: "wonders_rainbow",
      domain: "nature",
      diagramId: "rainbow_prism",
      question: "雨上がりに 虹が 見えるのは、どうしてでしょう？",
      choices: ["太陽の 光が 水の つぶで 曲がり、色に 分かれるから", "空に 絵の具が こぼれるから", "鳥の 羽が 集まるから"],
      correctIndex: 0,
      explanation: "太陽の 光が 空気中の 水の つぶに 入ると、光が 曲がったり はね返ったりして、色が 見えるよ。"
    },
    {
      discoveryId: "wonders_puddle",
      domain: "nature",
      diagramId: "water_evaporation",
      question: "晴れた日に 水たまりが だんだん 小さくなるのは、なぜでしょう？",
      choices: ["水が 水蒸気になって 空気の中へ 出ていくから", "アリが ぜんぶ 飲むから", "夜になると 光って 消えるから"],
      correctIndex: 0,
      explanation: "太陽の 熱や 風で、水は 目に 見えない 水蒸気に なって 空気の中へ 出ていくよ。これを 蒸発というんだ。"
    },
    {
      discoveryId: "nature_cucumber",
      domain: "food_life",
      question: "キュウリは、畑の どんな ところに できるでしょう？",
      choices: ["つるに ぶら下がるように できる", "土の 中に できる", "池の 水の 中に できる"],
      correctIndex: 0,
      explanation: "キュウリは、つるを のばす 植物だよ。花が さいた あとに、つるに ぶら下がるように 実が できるんだ。"
    },
    {
      discoveryId: "town_rice_field",
      domain: "food_life",
      question: "わたしたちが 食べる お米は、どんな 植物から とれるでしょう？",
      choices: ["稲（いね）", "タンポポ", "トウモロコシ"],
      correctIndex: 0,
      explanation: "田んぼで 育つ 稲に、米つぶが できるよ。春に 植えて、秋ごろに 収穫するんだ。"
    },
    {
      discoveryId: "nature_bird_feather",
      domain: "nature",
      question: "鳥の 羽には、どんな 役目が あるでしょう？",
      choices: ["飛ぶことや、体を あたためること", "土を ほること", "水を 作ること"],
      correctIndex: 0,
      explanation: "羽は 空を 飛ぶのを 助けたり、体を あたためたりするよ。水を はじく 羽を もつ 鳥も いるんだ。"
    },
    {
      discoveryId: "nature_spider_web",
      domain: "nature",
      question: "クモが 糸で 巣を 作るのは、何のためでしょう？",
      choices: ["虫を つかまえて 食べるため", "ハンモックで ねるため", "人の 家を かざるため"],
      correctIndex: 0,
      explanation: "クモの 巣に 虫が かかると、クモは その 虫を 食べることが あるよ。"
    },
    {
      discoveryId: "nature_butterfly_pupa",
      domain: "nature",
      question: "アオムシが さなぎに なったあと、何に なるでしょう？",
      choices: ["チョウ", "カエル", "魚"],
      correctIndex: 0,
      explanation: "アオムシは さなぎの 中で 体の 形が かわり、やがて チョウに なるよ。"
    },
    {
      discoveryId: "nature_morning_dew",
      domain: "nature",
      diagramId: "fridge_cooling",
      question: "冬の 朝、部屋の 窓ガラスに 水の つぶが つくのは、なぜでしょう？",
      choices: ["部屋の 空気の 水分が、冷たい ガラスで 冷やされるから", "ガラスが 汗を かくから", "外の 雨が ガラスを 通りぬけるから"],
      correctIndex: 0,
      explanation: "部屋の あたたかい 空気に ふくまれる 水分が、冷たい 窓で 冷やされると 水の つぶに なるよ。これを 結露というんだ。"
    },
    // ---- 生活の知恵・道具・社会の不思議 ----
    {
      discoveryId: "home_thermos",
      domain: "housing_life",
      diagramId: "thermos_vacuum",
      question: "水とうの 飲みものが、長いあいだ 温かいまま・冷たいままで いられるのは、なぜでしょう？",
      choices: ["二重の かべなどで、熱が うつりにくくしているから", "中に こおりを 作る 機械が あるから", "ふたに 魔法が かかっているから"],
      correctIndex: 0,
      explanation: "水とうは、二重の かべなどで 熱が うつりにくい つくりに なっているよ。だから 温度が かわりにくいんだ。"
    },
    {
      discoveryId: "home_flashlight_battery",
      domain: "traffic_safety",
      question: "かん電池を ライトに 入れるとき、プラスと マイナスの 向きを 合わせるのは、なぜでしょう？",
      choices: ["正しい 向きに 入れると、電気が 流れるから", "電池を かるくするため", "色を そろえるため"],
      correctIndex: 0,
      explanation: "電池は プラスと マイナスの 向きを 合わせて 入れると、電気が 流れて ライトが つくよ。"
    },
    {
      discoveryId: "wonders_magnet_compass",
      domain: "nature",
      question: "磁石に くっつくものは、どれでしょう？",
      choices: ["鉄の クリップ", "1円玉", "プラスチックの 定規"],
      correctIndex: 0,
      explanation: "磁石は、鉄で できた ものを 引きつけるよ。すべての 金属が くっつくわけでは ないんだ。"
    },
    {
      discoveryId: "wonders_pencil_eraser",
      domain: "self_life",
      question: "えんぴつで 書いた 文字が 消しゴムで 消えるのは、なぜでしょう？",
      choices: ["黒い 粒が 消しゴムに くっついて はがれるから", "消しゴムから 透明な インクが 出るから", "紙を 切り取っているから"],
      correctIndex: 0,
      explanation: "消しゴムで こすると、えんぴつの 黒い 粒が 消しゴムに くっついて、紙から はがれるよ。"
    },
    {
      discoveryId: "home_food_container",
      domain: "food_life",
      question: "食品の「消費期限」と「賞味期限」は、何を 表しているでしょう？",
      choices: ["安全に 食べられる 期限と、おいしく 食べられる 目安", "作った 日と 買った 日", "どちらも 同じ 意味"],
      correctIndex: 0,
      explanation: "消費期限は 傷みやすい 食品を 安全に 食べられる 期限。賞味期限は おいしく 食べられる 目安だよ。どちらも 保存方法を 守り、開ける前の 食品についての 表示だよ。"
    },
    {
      discoveryId: "home_thermometer",
      domain: "self_life",
      question: "体温計で 体の 温度を はかるのは、なぜでしょう？",
      choices: ["熱が あるかなど、体の ようすを たしかめるため", "部屋の 温度を はかるため", "時間を はかるため"],
      correctIndex: 0,
      explanation: "体温を はかると、熱が あるかなど 体の ようすを たしかめられるよ。いつもと ちがうときは 大人に 伝えよう。"
    },
    {
      discoveryId: "home_measuring_cup",
      domain: "food_life",
      question: "水の 量を 計量カップで はかるとき、どう見ると よいでしょう？",
      choices: ["平らな 所に 置き、水の 面と 同じ 高さから 見る", "ゆらしながら 見る", "高い 所から 見下ろす"],
      correctIndex: 0,
      explanation: "計量カップを 平らな 所に 置き、水の 面と 同じ 高さから 目もりを 読むと、正しく はかりやすいよ。"
    },
    {
      discoveryId: "shop_bank",
      domain: "consumer_eco",
      question: "硬貨の 穴や ふちの ぎざぎざには、どんな 役目が あるでしょう？",
      choices: ["硬貨の 種類を 見分けやすくする 工夫", "くつの すべり止め", "重さを 1キログラムに するため"],
      correctIndex: 0,
      explanation: "硬貨には、穴や ふちの ぎざぎざなど、さわって 種類を 見分けやすくする 工夫が あるよ。"
    },
    {
      discoveryId: "shop_post_sorting",
      domain: "community",
      question: "手紙や はがきに 郵便番号を 書くのは、何のためでしょう？",
      choices: ["届ける 地域ごとに 分けやすくするため", "切手を はる 場所を 決めるため", "手紙の 重さを はかるため"],
      correctIndex: 0,
      explanation: "郵便番号が あると、どの 地域へ 届けるか わかりやすくなり、手紙を 分けて 配りやすくなるよ。"
    },
    {
      discoveryId: "shop_bikeshop",
      domain: "traffic_safety",
      question: "自転車に 乗る前の 点検の 合言葉「ブタハシャベル」の「ブ」は、何でしょう？",
      choices: ["ブレーキ", "ぶどう", "ぶた"],
      correctIndex: 0,
      explanation: "「ブ」は ブレーキのこと。タイヤや ハンドル、車体、ベルも たしかめて、安全に 乗ろうね。"
    },
    {
      discoveryId: "shop_florist",
      domain: "people",
      question: "切り花を 長く 楽しむために、どんな ことを すると よいでしょう？",
      choices: ["水を 取りかえ、暑すぎない 場所に 飾る", "水を 入れずに ストーブの 前に 置く", "花びらに 油を ぬる"],
      correctIndex: 0,
      explanation: "花びんの 水を きれいに して、暑すぎない 場所に 飾ると、花を 長く 楽しみやすいよ。"
    },
    {
      discoveryId: "library_librarian_desk",
      domain: "community",
      question: "図書館の 本に 番号や シールが ついているのは、どうしてでしょう？",
      choices: ["本を 仲間ごとに 分けて、見つけやすくするため", "本の 重さを 表すため", "本を かざるため"],
      correctIndex: 0,
      explanation: "本には、種類ごとに 分けるための 番号や シールが ついているよ。読みたい 本を 見つけやすくなるね。"
    },
    {
      discoveryId: "shop_cleaning",
      domain: "clothing_life",
      question: "クリーニング店では、どんな ことを してもらえるでしょう？",
      choices: ["服の よごれを 落とし、きれいに ととのえる", "服を はさみで 切る", "服を おもちゃに かえる"],
      correctIndex: 0,
      explanation: "クリーニング店では、服の 生地に 合った 方法で 洗ったり、アイロンを かけたりして きれいに するよ。"
    },
    {
      discoveryId: "shop_pharmacy",
      domain: "self_life",
      question: "薬を 飲むときに 大切なことは、どれでしょう？",
      choices: ["大人や 薬剤師さんの 説明を 聞き、決められた 量を 守る", "早く 治すために たくさん 飲む", "友だちの 薬を もらって 飲む"],
      correctIndex: 0,
      explanation: "薬は、自分で 量を ふやしたり、友だちのものを 飲んだり してはいけないよ。大人や 薬剤師さんの 説明を 守ろう。"
    },
    {
      discoveryId: "shop_repair",
      domain: "consumer_eco",
      question: "こわれた おもちゃを すぐに すてず、直して 使うと どんな よいことが あるでしょう？",
      choices: ["長く 使えて、ごみを へらせる", "ごみが ふえる", "すぐに 新しい おもちゃに かわる"],
      correctIndex: 0,
      explanation: "直して 使うと、お気に入りの ものを 長く 使えるし、ごみも へらせるね。"
    },
    {
      discoveryId: "shop_gas_station",
      domain: "community",
      question: "車の 洗車機は、何を するための 機械でしょう？",
      choices: ["車の よごれを 洗い落とす", "車を 空に 飛ばす", "ガソリンを 作る"],
      correctIndex: 0,
      explanation: "洗車機は、水や ブラシなどを 使って、車の よごれを 落とす 機械だよ。"
    },
    {
      discoveryId: "shop_petshop",
      domain: "people",
      question: "動物を 家で 飼うとき、いちばん 大切なことは どれでしょう？",
      choices: ["家族で 話し合い、最後まで 世話を する", "あきたら 外に はなす", "おなかが すいたときだけ 世話を する"],
      correctIndex: 0,
      explanation: "動物は 大切な 命だよ。ごはんや そうじ、病気のときの 世話まで、家族で 長く 責任を もとう。"
    },
    {
      discoveryId: "shop_bento",
      domain: "food_life",
      question: "毎日の 食事で、どんな 組み合わせに すると よいでしょう？",
      choices: ["ごはんや パン、肉や 魚、野菜などを 組み合わせる", "あまい おかしだけに する", "ごはんだけに する"],
      correctIndex: 0,
      explanation: "ごはんなどの 主食、肉や 魚などのおかず、野菜などを 組み合わせると、いろいろな 栄養を とれるよ。"
    },
    {
      discoveryId: "shop_wagashi",
      domain: "food_life",
      question: "和菓子屋さんの お菓子が、季節によって かわるのは どうしてでしょう？",
      choices: ["季節の 花や 行事を お菓子で 楽しむため", "毎週 名前を わすれるから", "いつも 同じ 材料が ないから"],
      correctIndex: 0,
      explanation: "桜もちや お月見だんごのように、季節の 花や 行事に 合わせた お菓子が あるよ。"
    },
    {
      discoveryId: "culture_old_photo_board",
      domain: "community",
      question: "昔の 町の 写真と 今の 写真を くらべると、何が わかるでしょう？",
      choices: ["道や 建物、人の 暮らしの かわり方", "昔は 色が なかったこと", "昔は 太陽が 二つ あったこと"],
      correctIndex: 0,
      explanation: "写真を くらべると、道や 建物、乗りものなどが どう かわったか 見つけられるよ。昔にも 色は あったんだ。"
    }
  ];

  // src/data/quizzesV14.ts
  var V14_LIFE_QUIZZES = [
    {
      discoveryId: "v14_kodomo_110",
      domain: "traffic_safety",
      question: "「子ども110番の家」は、どんなときに 助けを もとめる 場所でしょう？",
      choices: ["こわい思いをしたときや、けが・迷子で こまったとき", "おかしを もらいたいとき", "おもちゃを 借りたいとき"],
      correctIndex: 0,
      explanation: "子ども110番の家は、こまったときに 助けを もとめられる 場所だよ。通学路の どこに あるか、大人と たしかめておこう。"
    },
    {
      discoveryId: "v14_crossing_flag_box",
      domain: "traffic_safety",
      diagramId: "traffic_signal",
      question: "横断歩道の 旗を 使うとき、何のために 使うでしょう？",
      choices: ["車の 人に、わたることを 知らせるため", "雨に ぬれないため", "旗を かざるため"],
      correctIndex: 0,
      explanation: "旗を 高く かかげると、車の 人に わたることを 知らせやすくなるよ。使い方は 学校や 大人の 話を 聞こう。"
    },
    {
      discoveryId: "v14_rain_gauge",
      domain: "nature",
      diagramId: "rain_drain",
      question: "学校の 雨量計は、何を はかる どうぐでしょう？",
      choices: ["ふった 雨の 量", "風の 強さ", "気温"],
      correctIndex: 0,
      explanation: "雨量計は、どれくらい 雨が ふったかを はかる どうぐだよ。雨の 量は ミリメートル（mm）で 表すよ。"
    },
    {
      discoveryId: "v14_eco_station",
      domain: "consumer_eco",
      question: "空きかんや ペットボトルを 資源回収に 出すとき、大切なことは どれでしょう？",
      choices: ["町の きまりを 見て、種類ごとに 分ける", "何でも 同じ 箱に 入れる", "中身を のこしたまま 出す"],
      correctIndex: 0,
      explanation: "分け方や 洗い方は 町によって ちがうことが あるよ。回収場所の 案内を 見て 出そう。"
    },
    {
      discoveryId: "v14_milk_box",
      domain: "consumer_eco",
      question: "牛乳びんを 洗って 何度も 使うと、どんな よいことが あるでしょう？",
      choices: ["ごみを へらせる", "びんが 食べものに なる", "びんが かるくなる"],
      correctIndex: 0,
      explanation: "くり返し 使えるびんは、洗って また 使うことで、ごみを へらすことに つながるよ。"
    },
    {
      discoveryId: "v14_gas_meter",
      domain: "housing_life",
      question: "家の 外に ある ガスメーターの 中には、大きな 地震のとき どうするものが あるでしょう？",
      choices: ["自動で ガスを 止める", "ガスを ふやす", "水を 出す"],
      correctIndex: 0,
      explanation: "ガスメーターの 中には、大きな ゆれを 感じると ガスを 自動で 止めるものが あるよ。"
    },
    {
      discoveryId: "v14_lifebuoy_box",
      domain: "traffic_safety",
      question: "川で おぼれている 人を 見つけたら、子どもは まず どうするでしょう？",
      choices: ["川に 入らず、大人を よんで 助けを もとめる", "自分で 川に 飛びこむ", "だれにも 言わずに 見ている"],
      correctIndex: 0,
      explanation: "自分で 川に 入ると、とても 危険だよ。すぐ 大人を よび、119ばんに 電話してもらおう。"
    },
    {
      discoveryId: "v14_birdbath",
      domain: "nature",
      question: "小鳥が 水あびを するのは、何のためでしょう？",
      choices: ["羽の よごれを 落として、きれいに するため", "泳ぎの 練習を するため", "魚を つかまえるため"],
      correctIndex: 0,
      explanation: "小鳥は 水あびをして、羽についた よごれや 虫を 落とすことが あるよ。水を 飲みに 来ることも あるんだ。"
    },
    {
      discoveryId: "v14_insect_hotel",
      domain: "nature",
      question: "公園の「虫のおうち」は、どんな 役目が あるでしょう？",
      choices: ["虫が 休んだり、すみかに したりする", "虫を ぜんぶ つかまえる", "鳥の たまごを 入れる"],
      correctIndex: 0,
      explanation: "虫のおうちは、虫が 休んだり、冬を こしたりする 場所に なることが あるよ。"
    },
    {
      discoveryId: "v14_drinking_tap_plaza",
      domain: "traffic_safety",
      diagramId: "water_supply",
      question: "手で 動かす 井戸ポンプは、どんなときに 役立つでしょう？",
      choices: ["電気が なくても、手で 水を くみ上げられる", "お湯が いつでも 出る", "ジュースが 出る"],
      correctIndex: 0,
      explanation: "手押しポンプは、手で 動かして 地下の 水を くみ上げるよ。水が 飲めるかどうかは、別に たしかめる 必要が あるんだ。"
    },
    {
      discoveryId: "v14_station_evac_map",
      domain: "traffic_safety",
      diagramId: "evacuation_diff",
      question: "災害のときの「避難場所」は、何のための 場所でしょう？",
      choices: ["災害の 危険から 命を 守るために 逃げる 場所", "買い物を する 場所", "切符を 買う 場所"],
      correctIndex: 0,
      explanation: "避難場所は、災害の 危険から 命を 守るために 逃げる 場所だよ。災害の 種類で 行く 場所が ちがうことも あるので、大人と たしかめよう。"
    },
    {
      discoveryId: "v14_braille_book_guide",
      domain: "people",
      diagramId: "tactile_braille",
      question: "点字の 本は、どのように 読むでしょう？",
      choices: ["紙から 出た 小さな 点を 指で さわって 読む", "虫めがねで 見る", "水に ぬらして 読む"],
      correctIndex: 0,
      explanation: "点字は、紙から 出た 小さな 点の 並びを 指で さわって 読む 文字だよ。"
    },
    {
      discoveryId: "v14_forest_water_spring",
      domain: "nature",
      diagramId: "water_supply",
      question: "森の 土が「緑のダム」と よばれるのは、なぜでしょう？",
      choices: ["雨水を たくわえ、少しずつ 流す はたらきが あるから", "大きな コンクリートの 壁が あるから", "水を ぜんぶ こおらせるから"],
      correctIndex: 0,
      explanation: "森の 土や 落ち葉は、雨水を たくわえて 少しずつ 流す はたらきが あるよ。森を 守ることは 水を 守ることにも つながるね。"
    },
    {
      discoveryId: "v14_park_compost",
      domain: "consumer_eco",
      question: "コンポストの 中で、落ち葉や 生ごみを くずすのは、だれの はたらきでしょう？",
      choices: ["ミミズや 目に 見えない 小さな 生きもの", "風だけ", "石ころ"],
      correctIndex: 0,
      explanation: "ミミズや 小さな 生きものが、落ち葉などを 少しずつ くずして、土に もどす 手伝いを するよ。"
    },
    {
      discoveryId: "v14_milk_carton_box",
      domain: "consumer_eco",
      question: "洗って 開いた 牛乳パックは、何に 生まれかわることが あるでしょう？",
      choices: ["トイレットペーパーや ティッシュ", "ガラスの コップ", "アルミホイル"],
      correctIndex: 0,
      explanation: "牛乳パックの 紙は、トイレットペーパーなどに 生まれかわることが あるよ。回収の きまりを 守って 出そう。"
    },
    {
      discoveryId: "v14_station_curved_mirror",
      domain: "traffic_safety",
      diagramId: "curve_mirror_reflect",
      question: "カーブミラーを 見て 道を わたるとき、どうすると 安全でしょう？",
      choices: ["止まって、さいごは 自分の 目でも 左右を たしかめる", "鏡だけを 見て 走る", "鏡の うらを 見る"],
      correctIndex: 0,
      explanation: "カーブミラーは 広く 見えるけれど、車との 距離は わかりにくいよ。止まって 自分の 目でも たしかめよう。"
    },
    {
      discoveryId: "v14_river_cleanup_sign",
      domain: "consumer_eco",
      question: "川に ごみを 捨ててはいけないのは、どうしてでしょう？",
      choices: ["川から 海へ 流れて、生きものを きずつけることが あるから", "川の 水が あまく なるから", "橋が わたれなく なるから"],
      correctIndex: 0,
      explanation: "川の 水は 海へ つながっているよ。ごみが 流れると、魚や 海の 生きものが こまることが あるんだ。"
    },
    {
      discoveryId: "v14_insect_obs_corner",
      domain: "nature",
      question: "バッタや カブトムシなどの 昆虫の 足は、何本でしょう？",
      choices: ["6本", "4本", "8本"],
      correctIndex: 0,
      explanation: "昆虫の 足は 6本だよ。むねの 部分から 3組 はえているんだ。"
    }
  ];

  // src/data/quizzesV15.ts
  var V15_LIFE_QUIZZES = [
    {
      discoveryId: "v15_forest_squirrel",
      domain: "nature",
      question: "リスが 秋に どんぐりや くるみを 土に うめることが あるのは、なぜでしょう？",
      choices: ["あとで 食べるために たくわえる", "土を ほる 練習を する", "虫を よびよせる"],
      correctIndex: 0,
      explanation: "リスは 木の実を かくして、あとで 食べることが あるよ。食べのこした 木の実から 芽が 出ることも あるんだ。"
    },
    {
      discoveryId: "v15_forest_woodpecker",
      domain: "nature",
      question: "キツツキが 木を トントンと つつくのは、何のためでしょう？",
      choices: ["木の中に いる 虫を さがして 食べるため", "木に 水を あげるため", "木を たおすため"],
      correctIndex: 0,
      explanation: "キツツキは、くちばしで 木を つついて、中に いる 虫を さがして 食べることが あるよ。"
    },
    {
      discoveryId: "v15_forest_moss_fern",
      domain: "nature",
      question: "コケや シダが よく 育つのは、どんな 場所でしょう？",
      choices: ["しめっていて、日かげの 多い 場所", "かわいていて、日ざしが 強い 場所", "砂だけの 場所"],
      correctIndex: 0,
      explanation: "コケや シダは、しめった 日かげで 見つかることが 多いよ。森の どこに あるか さがしてみよう。"
    },
    {
      discoveryId: "v15_forest_thinning_sign",
      domain: "consumer_eco",
      question: "木が こみ合った 森で、木を 少し 切って 間を あけると、どうなるでしょう？",
      choices: ["木の あいだに 光や 風が 入りやすくなる", "森が ずっと まっくらに なる", "雨が ふらなくなる"],
      correctIndex: 0,
      explanation: "木が こみ合いすぎないように 手入れを すると、森の 中に 光や 風が 入りやすくなるよ。"
    },
    {
      discoveryId: "v15_river_grasshopper",
      domain: "nature",
      question: "草むらの バッタの 体が 緑色のことが あるのは、どんな 役目が あるでしょう？",
      choices: ["草に まぎれて、見つかりにくくする", "太陽を まぶしくする", "水の中を 泳ぐ"],
      correctIndex: 0,
      explanation: "草に 似た 色だと、敵から 見つかりにくくなることが あるよ。まわりの 色に 似せることを「保護色」というんだ。"
    },
    {
      discoveryId: "v15_river_reed_filter",
      domain: "nature",
      question: "川岸に 生える ヨシは、どんな ところで 生きものの 役に 立つでしょう？",
      choices: ["小魚や 虫が かくれたり、すんだりする 場所になる", "川の 水を ぜんぶ 飲む", "魚が 川に 入れないように する"],
      correctIndex: 0,
      explanation: "ヨシの あいだは、小魚や 虫などが かくれたり、すんだりする 場所に なるよ。"
    },
    {
      discoveryId: "v15_library_bookmobile",
      domain: "community",
      question: "移動図書館は、どんなことを する 車でしょう？",
      choices: ["本を のせて、図書館から 遠い 場所にも 届ける", "本を ぜんぶ 売る", "新聞を 集める"],
      correctIndex: 0,
      explanation: "移動図書館は、本を のせた 車で 町を 回り、図書館から 遠い 人にも 本を 届けるよ。"
    },
    {
      discoveryId: "v15_library_telescope",
      domain: "nature",
      question: "望遠鏡で 空を 見るとき、してはいけないことは どれでしょう？",
      choices: ["太陽を 直接 のぞく", "月を 見る", "ピントを 合わせる"],
      correctIndex: 0,
      explanation: "望遠鏡で 太陽を 直接 見ると、目を いためるよ。太陽は のぞかず、大人と 安全な 方法を たしかめよう。"
    },
    {
      discoveryId: "v15_park_kamado_bench",
      domain: "traffic_safety",
      diagramId: "evacuation_diff",
      question: "防災かまどベンチは、災害のとき 何に 使えるでしょう？",
      choices: ["座る 部分を はずして、かまどとして 使える", "ボートに なる", "すべり台に なる"],
      correctIndex: 0,
      explanation: "ふだんは ベンチ、災害のときは かまどとして 使えるように 作られたものが あるよ。"
    },
    {
      discoveryId: "v15_park_green_curtain",
      domain: "consumer_eco",
      diagramId: "water_evaporation",
      question: "ヘチマや ゴーヤで つくる「緑のカーテン」が 涼しいのは、なぜでしょう？",
      choices: ["葉が 日光を さえぎり、水分が 出るときに 熱を うばうから", "葉から 氷が 出るから", "実が つめたいから"],
      correctIndex: 0,
      explanation: "葉が 日かげを つくり、葉から 水分が 出るときに まわりの 熱を うばうよ。だから 涼しく 感じるんだ。"
    },
    {
      discoveryId: "v15_plaza_permeable_paving",
      domain: "consumer_eco",
      diagramId: "rain_drain",
      question: "雨水が 地面に しみこみやすい 道の ゆかには、どんな よいことが あるでしょう？",
      choices: ["水たまりが できにくくなることが ある", "雨水を 空へ はね返す", "雨の日だけ 赤くなる"],
      correctIndex: 0,
      explanation: "水を 通す ゆかは、雨水が 地面に しみこみやすいよ。水たまりを へらす 助けに なるんだ。"
    },
    {
      discoveryId: "v15_plaza_solar_light",
      domain: "consumer_eco",
      diagramId: "electricity_grid",
      question: "太陽の 光で 電気を ためる 街灯は、夜に どうなるでしょう？",
      choices: ["昼に ためた 電気で、夜に 光る", "昼だけ 光り、夜は ぜったいに 消える", "風が ないと 光らない"],
      correctIndex: 0,
      explanation: "太陽電池パネルと 電池が ついた 街灯は、昼に ためた 電気を 夜に 使うよ。"
    },
    {
      discoveryId: "v15_school_line_marker",
      domain: "self_life",
      question: "校庭に 白い 線を 引く ラインカーは、何のために 使うでしょう？",
      choices: ["走る 場所や 競技の 線を 見やすくするため", "校庭を 白く ぬるため", "雨を はかるため"],
      correctIndex: 0,
      explanation: "ラインカーは、運動するときの 線を 引く どうぐだよ。中の 粉は 目に 入れないように しよう。"
    },
    {
      discoveryId: "v15_school_rabbit_hutch",
      domain: "nature",
      question: "ウサギの 長い 耳には、音を 聞く ほかに どんな 役目が あるでしょう？",
      choices: ["体の 熱を 外に にがす 手伝いを する", "空を 飛ぶ", "土を ほる"],
      correctIndex: 0,
      explanation: "ウサギの 耳には 血が 流れていて、暑いときに 体の 熱を 外へ にがす 手伝いを するよ。"
    },
    {
      discoveryId: "v15_res_ev_charger",
      domain: "consumer_eco",
      diagramId: "electricity_grid",
      question: "電気自動車は、走っているとき 車から 何が 出ないでしょう？",
      choices: ["排気ガス", "水", "砂"],
      correctIndex: 0,
      explanation: "電気自動車は モーターで 走るので、走っている 車から 排気ガスは 出ないよ。電気を つくるときの 環境への 影響は 別に 考える 必要が あるね。"
    },
    {
      discoveryId: "v15_res_delivery_locker",
      domain: "community",
      question: "宅配ロッカーが あると、どんな よいことが あるでしょう？",
      choices: ["留守でも 荷物を 受け取れることがあり、再配達を へらせる", "荷物が かるくなる", "切手が いらなくなる"],
      correctIndex: 0,
      explanation: "宅配ロッカーに 入れられる 荷物なら、留守でも 受け取れるよ。再配達が へることも あるんだ。"
    },
    {
      discoveryId: "v15_res_green_hedge",
      domain: "traffic_safety",
      question: "家の まわりに 木や 草の 生けがきが あると、どんな よいことが あるでしょう？",
      choices: ["小鳥や 虫の すみかや かくれ場所に なる", "地震が おきなくなる", "家が 空に 浮かぶ"],
      correctIndex: 0,
      explanation: "生けがきには、小鳥や 虫が かくれたり、休んだりする 場所に なるものも あるよ。"
    },
    {
      discoveryId: "v15_shop_tofu",
      domain: "food_life",
      question: "とうふ屋さんが 豆乳を 固めるときに 入れるものは、どれでしょう？",
      choices: ["にがり", "しょうゆ", "さとう"],
      correctIndex: 0,
      explanation: "豆乳に にがりを 入れると、豆乳が 固まって とうふに なるよ。"
    },
    {
      discoveryId: "v15_shop_electronics",
      domain: "consumer_eco",
      diagramId: "electricity_grid",
      question: "LED電球の よいところは、どれでしょう？",
      choices: ["少ない 電気で 明るく 光り、長もちする", "電気を 使わずに 光りつづける", "ストーブの かわりに なる"],
      correctIndex: 0,
      explanation: "LED電球は、昔の 電球より 少ない 電気で 明るく 光り、長く 使えるものが 多いよ。"
    },
    {
      discoveryId: "v15_station_ticket_gate",
      domain: "community",
      question: "駅の 自動改札機に ICカードを かざすと、どうして 通れるのでしょう？",
      choices: ["カードの 情報を 読み取っているから", "カードの中に 駅員さんが いるから", "カードを 切っているから"],
      correctIndex: 0,
      explanation: "改札機は、カードの 情報を 読み取って、きっぷや 料金の 確認を しているよ。"
    }
  ];

  // src/data/quizzes.ts
  var BASE_QUIZZES = [
    // ================= 生き物図鑑 (10) =================
    {
      discoveryId: "monarch_butterfly",
      question: "モンシロチョウは、葉っぱの あじを どこで 感じるでしょう？",
      choices: ["足の うら", "羽の 先", "おなか"],
      correctIndex: 0,
      explanation: "モンシロチョウは、足で 葉っぱに ふれて、味を たしかめることが あるよ。"
    },
    {
      discoveryId: "pond_duck",
      question: "カルガモの 羽が 水を はじくのは、なぜでしょう？",
      choices: ["羽に 水を はじく あぶらが あるから", "羽に 大きな うきわが ついているから", "水の 中で 息を しないから"],
      correctIndex: 0,
      explanation: "カルガモは 羽づくろいをして、羽に あぶらを 広げるよ。その あぶらが 水を はじくんだ。"
    },
    {
      discoveryId: "sparrow",
      question: "スズメは 地面を 進むとき、よく どんな 動きを するでしょう？",
      choices: ["両足を そろえて ぴょんぴょん はねる", "片足ずつ ゆっくり 歩く", "おなかで すべる"],
      correctIndex: 0,
      explanation: "スズメは 地面で、両足を そろえて はねることが 多いよ。よく 見てみよう。"
    },
    {
      discoveryId: "cat_calico",
      question: "ネコが 日なたで ねころぶことが あるのは、どうしてでしょう？",
      choices: ["体を あたためて 休むため", "毛の 色を かえるため", "空を 飛ぶ 練習を するため"],
      correctIndex: 0,
      explanation: "日なたは あたたかいね。ネコは 体を あたためながら、ゆっくり 休むことが あるよ。"
    },
    {
      discoveryId: "beetle_bush",
      question: "ナナホシテントウは、どんな 虫を 食べるでしょう？",
      choices: ["アブラムシ", "ミツバチ", "カマキリ"],
      correctIndex: 0,
      explanation: "ナナホシテントウは、葉っぱや 茎に つく アブラムシを 食べるよ。"
    },
    {
      discoveryId: "stag_beetle",
      question: "クワガタムシは、いつ 活動することが 多いでしょう？",
      choices: ["夕方から 夜", "昼の いちばん 暑い 時間", "雪が ふる 冬"],
      correctIndex: 0,
      explanation: "クワガタムシは、夕方や 夜に 活動することが 多いよ。昼は 木の すきまなどに かくれていることも あるんだ。"
    },
    {
      discoveryId: "forest_owl",
      question: "フクロウが 飛ぶとき、羽の 音は どうでしょう？",
      choices: ["音が とても 小さい", "大きな 音が ずっと する", "鈴の ような 音が する"],
      correctIndex: 0,
      explanation: "フクロウの 羽には、音を 小さくする つくりが あるよ。しずかに 飛んで、えものに 近づくんだ。"
    },
    {
      discoveryId: "river_sweetfish",
      question: "アユは、川の 石に ついた 何を 食べるでしょう？",
      choices: ["藻（も）", "落ち葉", "砂"],
      correctIndex: 0,
      explanation: "アユは、川底の 石に ついた 藻を、口で こすり取るようにして 食べるよ。"
    },
    {
      discoveryId: "water_strider",
      question: "アメンボが 水の 上を すいすい 進めるのは、なぜでしょう？",
      choices: ["足が 水を はじき、水の 表面に 支えられるから", "大きな ひれで 泳いでいるから", "水の 底を 歩いているから"],
      correctIndex: 0,
      explanation: "アメンボの 足は 水を はじくよ。水の 表面が 足を 支えるので、沈まずに 進めるんだ。"
    },
    {
      discoveryId: "school_dragonfly",
      question: "トンボが 空中で できることは、どれでしょう？",
      choices: ["飛びながら、しばらく 空中に とまる", "水の 中を 泳いで 飛ぶ", "土の 中を ほって 進む"],
      correctIndex: 0,
      explanation: "トンボは 羽を 上手に 動かして、空中で しばらく とまるように 飛ぶことが あるよ。"
    },
    // ================= 植物図鑑 (8) =================
    {
      discoveryId: "tulip_bed",
      question: "チューリップの 花は、気温が 低くなると どうなることが あるでしょう？",
      choices: ["花が とじる", "花びらが 青くなる", "根が 土から 出てくる"],
      correctIndex: 0,
      explanation: "チューリップの 花は、気温が 下がると とじることが あるよ。昼か 夜か だけで 決まるわけでは ないんだ。"
    },
    {
      discoveryId: "clover_patch",
      question: "シロツメクサの 花で つくれるものは、どれでしょう？",
      choices: ["花かんむり", "紙ひこうき", "シャボン玉"],
      correctIndex: 0,
      explanation: "シロツメクサの 花を つないで、花かんむりを 作ることが できるよ。花を たいせつに 使おうね。"
    },
    {
      discoveryId: "plaza_zelkova",
      question: "大きな 木の 下が 涼しいのは、どうしてでしょう？",
      choices: ["葉が 日かげを つくり、水分が 出るときに まわりの 熱も うばうから", "木の みきから 氷が 出るから", "木が 風を ぜんぶ 止めるから"],
      correctIndex: 0,
      explanation: "木の 葉は 日かげを つくるよ。葉から 水分が 出ていくとき、まわりの 熱を うばうことも あるんだ。"
    },
    {
      discoveryId: "potted_hydrangea",
      question: "アジサイの 花の 色に 関係するものは、どれでしょう？",
      choices: ["土の 性質", "花だんの 大きさ", "水やりを する 人の 名前"],
      correctIndex: 0,
      explanation: "土の 性質や アジサイの 種類によって、花の 色が ちがうことが あるよ。"
    },
    {
      discoveryId: "greengrocer_veggies",
      question: "その 季節に おいしく 食べられる やさいを、何と よぶでしょう？",
      choices: ["旬（しゅん）の やさい", "空の やさい", "まぼろしの やさい"],
      correctIndex: 0,
      explanation: "その 季節に おいしく 食べられる 食べものを「旬」と いうよ。"
    },
    {
      discoveryId: "acorn_oak",
      question: "どんぐりの 上に ついている「ぼうし」は、どんな 役目を するでしょう？",
      choices: ["実が 育つ あいだ、実を つつんで 守る", "風に のって 飛ぶ", "鳥を よびよせる"],
      correctIndex: 0,
      explanation: "どんぐりの ぼうしは、実が 育つ あいだ ついているよ。"
    },
    {
      discoveryId: "courtyard_ginkgo",
      question: "イチョウの 葉っぱは、秋に なると どうなるでしょう？",
      choices: ["黄色く なる", "白く なる", "一年中 同じ 緑色の まま"],
      correctIndex: 0,
      explanation: "イチョウの 葉は、秋に 黄色く 色づいて、やがて 落ちるよ。"
    },
    {
      discoveryId: "sunflower_garden",
      question: "ヒマワリの 花が さいた あと、真ん中に できるものは 何でしょう？",
      choices: ["たね", "どんぐり", "まつぼっくり"],
      correctIndex: 0,
      explanation: "花が かれた あとの 真ん中には、たくさんの たねが できるよ。"
    },
    // ================= 町の発見 (12) =================
    {
      discoveryId: "plaza_bulletin",
      question: "町の 掲示板は、何を 知らせるために あるでしょう？",
      choices: ["おまつりや 町からの お知らせ", "パンの やき方", "明日の 学校の テストの 答え"],
      correctIndex: 0,
      explanation: "掲示板には、町のおまつりや 行事など、みんなに 知らせたいことが はってあるよ。"
    },
    {
      discoveryId: "park_swing",
      question: "公園の ブランコで 遊ぶとき、大切なことは どれでしょう？",
      choices: ["動いている ブランコの 前や 後ろに 近づかない", "ブランコに 立って 乗る", "くさりを ねじって 遊ぶ"],
      correctIndex: 0,
      explanation: "動いている ブランコに ぶつかると あぶないよ。順番を 守り、まわりを よく 見て 遊ぼう。"
    },
    {
      discoveryId: "red_mailbox",
      question: "赤い ポストには、何を 入れるでしょう？",
      choices: ["手紙や はがき", "食べもの", "読みおわった 本"],
      correctIndex: 0,
      explanation: "ポストは、手紙や はがきを 郵便屋さんに 届けてもらうための ものだよ。"
    },
    {
      discoveryId: "bakery_display",
      question: "パンを ふっくら ふくらませる はたらきを するものは、どれでしょう？",
      choices: ["イースト（こうぼ）", "こおり", "しお"],
      correctIndex: 0,
      explanation: "イーストは 小さな 生きものだよ。パンの 生地の中で ガスを 出し、その ガスで パンが ふくらむんだ。"
    },
    {
      discoveryId: "recycling_station",
      question: "びんや かんを 資源回収に 出すとき、まず 何を たしかめると よいでしょう？",
      choices: ["町の きまりを 見て、種類ごとに 分ける", "何でも 同じ 箱に 入れる", "飲みものを のこしたまま 出す"],
      correctIndex: 0,
      explanation: "ごみや 資源の 分け方は、町によって ちがうことが あるよ。回収場所の 案内を 見て 出そう。"
    },
    {
      discoveryId: "arch_bridge",
      question: "川に かかる 橋は、どんな 役目を しているでしょう？",
      choices: ["川の こちらと むこうを つなぐ", "川の 水を ぜんぶ 止める", "魚を 集める"],
      correctIndex: 0,
      explanation: "橋が あると、川の こちらと むこうを 行き来しやすく なるね。"
    },
    {
      discoveryId: "library_books",
      question: "図書館の 本を みんなで 気持ちよく 使うために、大切なことは どれでしょう？",
      choices: ["本を 大切に 読み、返す日を 守る", "本に らくがきを する", "大きな 声で はしりまわる"],
      correctIndex: 0,
      explanation: "図書館の 本は、みんなで 使うものだよ。次に 読む 人の ことも 考えて 大切に しよう。"
    },
    {
      discoveryId: "history_monument",
      question: "町の 出来事を 石の 記念碑に のこすのは、どうしてでしょう？",
      choices: ["あとから 来る 人にも 伝えるため", "石の ほうが 紙より 軽いから", "雨の日に 光らせるため"],
      correctIndex: 0,
      explanation: "石に 文字を きざむと、町の 出来事や 人の 思いを、長く のこして 伝えられるね。"
    },
    {
      discoveryId: "sports_bar",
      question: "校庭の 鉄棒に いろいろな 高さが あるのは、どうしてでしょう？",
      choices: ["自分に 合った 高さを えらべるように", "色を たくさん つけるため", "鳥の 止まり木に するため"],
      correctIndex: 0,
      explanation: "鉄棒の 高さが ちがうと、自分の 身長や 練習に 合わせて 使えるね。"
    },
    {
      discoveryId: "local_train",
      question: "駅の ホームで 電車を 待つとき、どこに いると 安全でしょう？",
      choices: ["黄色い ブロックより 内側で、線路から はなれて 待つ", "線路の すぐ そばに 立つ", "ホームを はしって 待つ"],
      correctIndex: 0,
      explanation: "黄色い ブロックは、ホームの 端が 近いことを 知らせるよ。線路から はなれて、内側で 待とう。"
    },
    {
      discoveryId: "bus_stop_rotary",
      question: "駅前の バスロータリーは、何を するための 場所でしょう？",
      choices: ["バスが 人を 乗せたり、おりたり、向きを かえたりする", "公園の かわりに 遊ぶ", "雨水を ためる"],
      correctIndex: 0,
      explanation: "ロータリーは、バスが 駅前に 来て、人を 乗せたり おろしたりする 場所だよ。"
    },
    {
      discoveryId: "station_timetable",
      question: "駅の 時刻表を 見ると、何が わかるでしょう？",
      choices: ["電車や バスが 出る 時こく", "明日の 天気", "パン屋さんの メニュー"],
      correctIndex: 0,
      explanation: "時刻表を見ると、電車や バスが 何時に 出るか わかるよ。"
    },
    // ================= 不思議図鑑 (10) =================
    {
      discoveryId: "plaza_fountain",
      question: "晴れた日に、噴水の 水しぶきに 日光が あたると、何が 見えることが あるでしょう？",
      choices: ["小さな 虹", "星", "雪"],
      correctIndex: 0,
      explanation: "水の つぶに 日光が あたると、光が 色に 分かれて 虹が 見えることが あるよ。"
    },
    {
      discoveryId: "pond_ripples",
      question: "静かな 池に 水つぶが 落ちると、波は どんな 形に 広がるでしょう？",
      choices: ["丸い 輪の 形", "四角い 形", "三角の 形"],
      correctIndex: 0,
      explanation: "水に しずくが 落ちると、丸い 輪のような 波が 外へ 広がるよ。"
    },
    {
      discoveryId: "curve_mirror",
      question: "道の 曲がり角に ある カーブミラーは、何のために あるでしょう？",
      choices: ["向こうから 来る 車や 人を 見つけやすくするため", "かみの毛を なおすため", "太陽の 光を 集めるため"],
      correctIndex: 0,
      explanation: "カーブミラーには 広い 範囲が うつるよ。でも 距離は わかりにくいので、止まって 自分の 目でも 左右を たしかめよう。"
    },
    {
      discoveryId: "clock_sundial",
      question: "日時計の 影が 短くなるのは、いつごろでしょう？",
      choices: ["太陽が 高くなる 昼ごろ", "朝早く", "夕方"],
      correctIndex: 0,
      explanation: "太陽が 高い 昼ごろは、棒などの 影が 短くなるよ。日時計は 晴れた日に 使えるね。"
    },
    {
      discoveryId: "arcade_skylight",
      question: "商店街の 屋根に 天窓が あると、どんな よいことが あるでしょう？",
      choices: ["雨を ふせぎながら、日光を 取り入れられる", "雨水を 店の 中に 入れられる", "昼でも まっくらに できる"],
      correctIndex: 0,
      explanation: "天窓から 日光が 入ると、屋根の 下でも 明るくなるよ。"
    },
    {
      discoveryId: "glowing_mushroom",
      question: "森の 落ち葉や 古い 木は、やがて どうなるでしょう？",
      choices: ["小さな 生きものなどの はたらきで、土に もどっていく", "ガラスに かわる", "石に かわる"],
      correctIndex: 0,
      explanation: "きのこなどの 小さな 生きものは、落ち葉や 古い 木を くずして、土に もどす 手伝いを するよ。"
    },
    {
      discoveryId: "river_current",
      question: "川辺の 石が 長い時間で 丸くなるのは、どうしてでしょう？",
      choices: ["水に はこばれ、石どうしが ぶつかって 角が けずれるから", "魚が 石を かじるから", "人が 毎日 みがくから"],
      correctIndex: 0,
      explanation: "川を 流れる 石は、ほかの 石と ぶつかったり こすれたりして、少しずつ 角が けずれるよ。"
    },
    {
      discoveryId: "old_town_map",
      question: "昔の 地図と 今の 地図を くらべると、何が わかるでしょう？",
      choices: ["道や 建物が どう かわったか", "明日の テストの 答え", "みんなの 好きな 食べもの"],
      correctIndex: 0,
      explanation: "地図を くらべると、昔から ある 道や、新しく できた 建物などを 見つけられるよ。"
    },
    {
      discoveryId: "weather_station",
      question: "学校の 百葉箱が 白く ぬられているのは、どうしてでしょう？",
      choices: ["太陽の 熱を 受けにくくして、気温を はかりやすくするため", "白い ペンキしか なかったから", "夜に 見えなくするため"],
      correctIndex: 0,
      explanation: "白い 色は 太陽の 光を はね返しやすいよ。百葉箱には 風が 通る すき間も あるんだ。"
    },
    {
      discoveryId: "traffic_signal",
      question: "赤信号を 見たら、どうするでしょう？",
      choices: ["止まる", "急いで 走る", "目を とじる"],
      correctIndex: 0,
      explanation: "赤信号は「止まれ」の 合図だよ。青になるまで 待とう。"
    },
    {
      discoveryId: "police_box",
      question: "交番の おまわりさんは、どんな ときに 助けてくれるでしょう？",
      choices: ["道に まよったときや、落としものを したとき", "パンを やくとき", "電車を うんてんするとき"],
      correctIndex: 0,
      explanation: "おまわりさんは、道を 教えたり、落としものを あずかったりして、町の 安全を まもっているよ。"
    },
    {
      discoveryId: "fire_station",
      question: "火事や 急な けが・病気の とき、消防車や 救急車を よぶ 電話番号は どれでしょう？",
      choices: ["119ばん", "110ばん", "100ばん"],
      correctIndex: 0,
      explanation: "火事や 救急車を よぶときは 119ばん。こまったときは 近くの 大人にも すぐ 知らせよう。"
    },
    {
      discoveryId: "clock_tower_monument",
      question: "町に 時計台などの 大きな 目じるしが あると、どんな よいことが あるでしょう？",
      choices: ["場所が わかりやすく、待ち合わせにも 使える", "雨が ふらなくなる", "時間が 止まる"],
      correctIndex: 0,
      explanation: "大きな 目じるしが あると、初めて 来た 人も 場所を 見つけやすいね。"
    },
    {
      discoveryId: "park_etiquette",
      question: "公園で みんなが 気持ちよく 遊ぶために、正しいことは どれでしょう？",
      choices: ["順番を 守り、ごみを 持ち帰る", "すべり台を 逆から のぼる", "花だんの 花を ぜんぶ つむ"],
      correctIndex: 0,
      explanation: "公園は みんなで 使う 場所だよ。順番を 守り、きれいに 使おう。"
    },
    {
      discoveryId: "crosswalk_safety",
      question: "横断歩道を わたる前に、まず することは どれでしょう？",
      choices: ["止まって、右・左・右を たしかめる", "走りながら 前だけ 見る", "目を とじて わたる"],
      correctIndex: 0,
      explanation: "横断歩道の 前で 止まり、右・左・右を 見て、車が 来ないか たしかめてから わたろう。"
    },
    {
      discoveryId: "nature_play",
      question: "川辺や 森で 生きものを つかまえて 観察したあと、どうすると よいでしょう？",
      choices: ["生きものを 見つけた 場所に そっと もどす", "ぜんぶ かばんに 入れて 持ち帰る", "ごみを そのまま のこす"],
      correctIndex: 0,
      explanation: "生きものを 観察したら、やさしく 元の 場所に もどそう。自然を よごさないことも 大切だよ。"
    },
    // ================= 追加モニュメント・学校探検クイズ (8) =================
    {
      discoveryId: "school_blackboard",
      question: "教室の 黒板が 濃い 緑色だと、どんな よいことが あるでしょう？",
      choices: ["白い チョークの 文字が 見やすい", "チョークが 緑色に なる", "黒板が 音を 出す"],
      correctIndex: 0,
      explanation: "濃い 緑色の 黒板は、白い チョークの 文字が はっきり 見えやすいよ。"
    },
    {
      discoveryId: "school_evacuation_map",
      question: "避難するときの 合言葉「お・は・し・も」の「お」は、何でしょう？",
      choices: ["おさない", "おおごえを 出す", "おにごっこを する"],
      correctIndex: 0,
      explanation: "「おさない・はしらない・しゃべらない・もどらない」の 約束だよ。先生の 話を 聞いて、落ち着いて 避難しよう。"
    },
    {
      discoveryId: "school_morning_glory",
      question: "アサガオの つるは、何に まきついて 上へのびるでしょう？",
      choices: ["支柱", "石", "水"],
      correctIndex: 0,
      explanation: "アサガオの つるは、支柱などに まきついて 上へ のびるよ。どんな 向きに まくかも 観察してみよう。"
    },
    {
      discoveryId: "school_medaka",
      question: "メダカが 水の中を 泳ぐとき、よく 動かすものは どれでしょう？",
      choices: ["ひれや 尾", "足", "羽"],
      correctIndex: 0,
      explanation: "メダカは ひれや 尾を 動かして、水の中を 泳ぐよ。"
    },
    {
      discoveryId: "school_xylophone",
      question: "木琴で 高い 音が 出るのは、どの 板でしょう？",
      choices: ["短い 板", "長い 板", "どの 板も 同じ"],
      correctIndex: 0,
      explanation: "木琴は、短い 板ほど 高い 音が 出るよ。長い 板は 低い 音に なるんだ。"
    },
    {
      discoveryId: "school_weathervane",
      question: "風見鶏の くちばしは、風が どちらから 吹いてくるかを 指すでしょう？",
      choices: ["風が 吹いてくる 方向", "風が 吹いていく 方向", "いつも 太陽の 方向"],
      correctIndex: 0,
      explanation: "風見鶏の くちばしは、風が 吹いてくる 方を 指すよ。"
    },
    {
      discoveryId: "tactile_paving",
      question: "駅の 黄色い 点字ブロックで、丸い 点の 形が 知らせることは 何でしょう？",
      choices: ["ここは 注意する 場所だということ", "まっすぐ 進む 方向", "ベンチが ある 場所"],
      correctIndex: 0,
      explanation: "丸い 点の ブロックは、ホームの 端などで 注意を 知らせるよ。線の 形の ブロックは、進む 方向を 案内するんだ。"
    },
    {
      discoveryId: "forest_pinecone",
      question: "松ぼっくりは、雨で ぬれると どうなるでしょう？",
      choices: ["かさが 閉じる", "かさが もっと 開く", "青色に かわる"],
      correctIndex: 0,
      explanation: "松ぼっくりは、ぬれると かさが 閉じ、かわくと 開くよ。"
    },
    // ================= くらし・安全・買い物・判断クイズ (22) =================
    {
      discoveryId: "town_crosswalk_button",
      domain: "traffic_safety",
      question: "歩行者用信号が 青に なったら、まず 何を するでしょう？",
      choices: ["止まって、車や 自転車が 来ないか 左右を 見る", "青に なったら すぐ 走り出す", "前の 人だけを 見て わたる"],
      correctIndex: 0,
      explanation: "青信号でも、曲がってくる 車などが いることが あるよ。止まって 左右を たしかめよう。"
    },
    {
      discoveryId: "town_river_gauge",
      domain: "traffic_safety",
      question: "大雨の とき、川の 水のようすが 気になったら、どうするのが 安全でしょう？",
      choices: ["川に 近づかず、大人と 安全な 場所で 情報を 確かめる", "川の ふちまで 見に行く", "橋から 身を のり出す"],
      correctIndex: 0,
      explanation: "大雨の 川は 急に 水が 増えて 危険だよ。川には 近づかず、大人と 情報を 確かめよう。"
    },
    {
      discoveryId: "town_disaster_board",
      domain: "traffic_safety",
      question: "知らない 場所で 迷子に なったら、どうすると 安全でしょう？",
      choices: ["安全な 場所で、警察官や お店の 人などに 助けを もとめる", "一人で 知らない 道を 歩きつづける", "車道の 真ん中に 出る"],
      correctIndex: 0,
      explanation: "一人で 動き回らず、近くの 警察官や お店の 人、駅員さんなどに 助けを もとめよう。"
    },
    {
      discoveryId: "town_home_extinguisher",
      domain: "traffic_safety",
      question: "町で 火事を 見つけたら、小学生が まず することは どれでしょう？",
      choices: ["近くの 大人に 知らせ、安全な 場所へ はなれる", "一人で 消火器を 使いに 行く", "火の 近くで ようすを 見つづける"],
      correctIndex: 0,
      explanation: "子どもだけで 火を 消そうとしないでね。大人に 知らせ、安全な 場所へ はなれよう。"
    },
    {
      discoveryId: "town_aed",
      domain: "traffic_safety",
      question: "駅や 学校に ある AEDは、どんなときに 使う 機械でしょう？",
      choices: ["急に 倒れた 人の 命を 助けるため", "おかしを 買うため", "電車の 切符を 買うため"],
      correctIndex: 0,
      explanation: "AEDは、急に 倒れて 心臓が 正しく 動かなくなった 人を 助ける 機械だよ。倒れた 人を 見たら、すぐ 大人を よび、119ばんに 電話してもらおう。"
    },
    {
      discoveryId: "home_washbasin",
      domain: "self_life",
      question: "食事や 料理を はじめる前に、何を すると よいでしょう？",
      choices: ["せっけんで 手を ていねいに 洗う", "手を 洗わずに 食べる", "指先を 一秒だけ ぬらす"],
      correctIndex: 0,
      explanation: "手には 目に 見えない よごれが ついていることが あるよ。せっけんで ていねいに 洗おう。"
    },
    {
      discoveryId: "home_fridge",
      domain: "consumer_eco",
      question: "冷蔵庫の ドアを 長いあいだ 開けたままに すると、どうなるでしょう？",
      choices: ["冷たい 空気が にげて、よけいに 電気を 使う", "中が もっと 冷たくなる", "食べものが ふえる"],
      correctIndex: 0,
      explanation: "冷蔵庫の ドアを 開けたままに すると、冷たい 空気が にげるよ。取り出す ものを 決めてから 開けよう。"
    },
    {
      discoveryId: "home_light_switch",
      domain: "consumer_eco",
      question: "だれも 使っていない 部屋の 電気は、どうすると よいでしょう？",
      choices: ["消して、電気を 大切に 使う", "一日中 つけたままに する", "カーテンだけ 閉める"],
      correctIndex: 0,
      explanation: "使っていない 部屋の 電気を 消すと、むだな 電気を へらせるね。"
    },
    {
      discoveryId: "home_washing_machine",
      domain: "clothing_life",
      question: "服を 洗濯機に 入れる前に、何を たしかめると よいでしょう？",
      choices: ["ポケットの 中と、服の 洗い方の 表示", "服の 値段だけ", "何も 見ずに 入れる"],
      correctIndex: 0,
      explanation: "ポケットの 中を たしかめ、服についている 洗濯表示を 見ると、服を 大切に 洗えるよ。"
    },
    {
      discoveryId: "home_outlet",
      domain: "traffic_safety",
      question: "コンセントを 安全に 使うために、正しいことは どれでしょう？",
      choices: ["ぬれた 手で さわらず、プラグを 持って 抜く", "ぬれた 手で さわる", "コードを 引っぱって 抜く"],
      correctIndex: 0,
      explanation: "ぬれた 手で コンセントや プラグを さわると 危険だよ。抜くときは コードではなく、プラグを 持とう。"
    },
    {
      discoveryId: "home_window",
      domain: "housing_life",
      question: "部屋の 空気を 入れかえるには、どんな 工夫が 役立つでしょう？",
      choices: ["窓を 2か所 開けて、風の 通り道を つくる", "窓を ぜんぶ 閉める", "窓を 一つも 開けない"],
      correctIndex: 0,
      explanation: "窓を 2か所 開けると、空気の 入り口と 出口が できて、風が 通りやすくなるよ。"
    },
    {
      discoveryId: "home_shoe_shelf",
      domain: "self_life",
      question: "朝の 忘れものを へらすには、どうすると よいでしょう？",
      choices: ["前の日に 持ちものを たしかめ、決まった 場所に そろえる", "家を 出る 直前に さがす", "何も たしかめずに 出る"],
      correctIndex: 0,
      explanation: "前の日に 持ちものを そろえておくと、朝 あわてずに すむね。"
    },
    {
      discoveryId: "super_food_label",
      domain: "food_life",
      question: "食品の「消費期限」と「賞味期限」は、同じ 意味でしょうか？",
      choices: ["ちがう。消費期限は 安全に食べられる期限、賞味期限は おいしく食べられる目安", "まったく 同じ 意味", "どちらも 作った 日のこと"],
      correctIndex: 0,
      explanation: "どちらの 期限も、書いてある 保存方法を 守り、開ける前の 食品についての 目安だよ。消費期限は 傷みやすい 食品に、賞味期限は おいしさを 保てる 目安として 使われるよ。"
    },
    {
      discoveryId: "super_price_tag",
      domain: "consumer_eco",
      question: "同じ 種類の 牛乳を くらべるとき、値段の ほかに 何を見ると よいでしょう？",
      choices: ["入っている 量や 期限", "絵の かわいさだけ", "棚の 高さ"],
      correctIndex: 0,
      explanation: "値段だけでなく、入っている 量や 期限も くらべて、飲みきれるものを えらぼう。"
    },
    {
      discoveryId: "super_register",
      domain: "consumer_eco",
      question: "70円の おかしを 買い、100円玉を 出しました。おつりは いくらでしょう？",
      choices: ["30円", "20円", "40円"],
      correctIndex: 0,
      explanation: "100円から 70円を 引くと 30円だよ。おつりを たしかめよう。"
    },
    {
      discoveryId: "super_building",
      domain: "consumer_eco",
      question: "10円の あめを 3こ 買うと、いくらに なるでしょう？",
      choices: ["30円", "20円", "40円"],
      correctIndex: 0,
      explanation: "10円が 3こで 30円だよ。お金を 数えて たしかめよう。"
    },
    {
      discoveryId: "super_ecobag",
      domain: "consumer_eco",
      question: "食べきれる 量を 考えて 買いものを すると、どんな よいことが あるでしょう？",
      choices: ["食べものを むだに すてることを へらせる", "食べものが ふえる", "ごみが ふえる"],
      correctIndex: 0,
      explanation: "食べきれる 量を えらぶと、まだ 食べられる 食品を すてることが へるよ。"
    },
    {
      discoveryId: "town_manhole",
      domain: "community",
      question: "マンホールの ふたが 丸い 大きな 理由は どれでしょう？",
      choices: ["どの 向きでも 穴の 中に 落ちにくいから", "四角より 色を ぬりやすいから", "ボールの ように 転がして 遊ぶため"],
      correctIndex: 0,
      explanation: "丸い ふたは、向きを かえても 穴の 中に 落ちない 形なんだ。下で 点検する 人を 守る 工夫でも あるよ。"
    },
    {
      discoveryId: "town_wheelchair_ramp",
      domain: "people",
      question: "駅や お店に スロープが あると、どんな 人が 使いやすくなるでしょう？",
      choices: ["車いすや ベビーカーを 使う 人など", "自転車で 速く 走りたい 人だけ", "雨水を ためたい 人だけ"],
      correctIndex: 0,
      explanation: "スロープが あると、段差を のぼりにくい 人や ベビーカーを 使う 人も 通りやすくなるよ。"
    },
    {
      discoveryId: "town_garbage_truck",
      domain: "consumer_eco",
      question: "ごみを 種類ごとに 分けて 出すのは、どうしてでしょう？",
      choices: ["資源として もう一度 使ったり、安全に 処理したりするため", "ごみ袋を ふやすため", "ごみ置き場を かざるため"],
      correctIndex: 0,
      explanation: "分けて 集めると、びんや かんなどを もう一度 資源として 使いやすくなるよ。分け方は 町の きまりを 見よう。"
    },
    {
      discoveryId: "town_park_sandbox",
      domain: "nature",
      question: "砂場の 砂に 少し 水を まぜると、どうなるでしょう？",
      choices: ["砂が くっつきやすくなり、山を 作りやすい", "砂が 水に とけて なくなる", "砂が 空に 浮かぶ"],
      correctIndex: 0,
      explanation: "少し 水を まぜると、砂の つぶが くっつきやすくなって、山や お城を 作りやすくなるよ。"
    },
    {
      discoveryId: "town_park_fallen_leaves",
      domain: "nature",
      question: "公園の 木の 下に 落ち葉が 多く 見られるのは、どの 季節でしょう？",
      choices: ["秋", "夏", "春"],
      correctIndex: 0,
      explanation: "秋には、葉を 落とす 木の 葉が 黄色や 赤に なって、地面に 落ちるよ。"
    }
  ];
  var QUIZZES = [...BASE_QUIZZES, ...WONDERS_V10_QUIZZES, ...V14_LIFE_QUIZZES, ...V15_LIFE_QUIZZES].map((q) => ({
    ...q,
    diagramId: q.diagramId ?? DIAGRAM_MAP_BY_DISCOVERY[q.discoveryId]
  }));
  var QUIZ_MAP = Object.fromEntries(
    QUIZZES.map((q) => [q.discoveryId, q])
  );

  // src/data/ranks.ts
  var DISCOVERY_TITLES = [
    {
      id: "apprentice",
      minCount: 0,
      name: "みならい探検家",
      icon: "🌱",
      color: "#15803d",
      bgColor: "#dcfce7",
      message: "これから まちの ふしぎや いきものを いっぱい みつけよう！"
    },
    {
      id: "town_explorer",
      minCount: 10,
      name: "まちのたんけんか",
      icon: "🧭",
      color: "#0369a1",
      bgColor: "#e0f2fe",
      message: "10こ 発見！ まちを あるく たのしさに めざめたね！"
    },
    {
      id: "nature_doctor",
      minCount: 30,
      name: "しぜんはかせ",
      icon: "🌿",
      color: "#15803d",
      bgColor: "#bbf7d0",
      message: "30こ 発見！ いきものや しょくぶつに とても くわしくなったね！"
    },
    {
      id: "life_expert",
      minCount: 60,
      name: "せいかつのたつじん",
      icon: "💡",
      color: "#b45309",
      bgColor: "#fef3c7",
      message: "60こ 発見！ くらしの ちえや まちの くふうが どんどん わかるね！"
    },
    {
      id: "town_meijin",
      minCount: 100,
      name: "まちのめいじん",
      icon: "🏅",
      color: "#c2410c",
      bgColor: "#ffedd5",
      message: "100こ 発見！ まちじゅうの ひみつを しりつくす めいじんだ！"
    },
    {
      id: "life_master",
      minCount: 150,
      name: "せいかつマスター",
      icon: "🌟",
      color: "#7e22ce",
      bgColor: "#f3e8ff",
      message: "150こ 発見！ 生活科の ちしきが ばつぐんの せいかつマスター！"
    },
    {
      id: "legend_navi",
      minCount: 200,
      name: "でんせつのナビ",
      icon: "👑",
      color: "#a16207",
      bgColor: "#fef08a",
      message: "200こ いじょう 大発見！ みんなが あこがれる でんせつのナビ！"
    }
  ];
  function getDiscoveryTitleProgress(foundCount) {
    const totalCount = DISCOVERIES.length;
    let current = DISCOVERY_TITLES[0];
    let next = null;
    for (let i = 0; i < DISCOVERY_TITLES.length; i++) {
      const tier = DISCOVERY_TITLES[i];
      if (foundCount >= tier.minCount) {
        current = tier;
        next = DISCOVERY_TITLES[i + 1] ?? null;
      } else {
        break;
      }
    }
    const remaining = next ? Math.max(0, next.minCount - foundCount) : 0;
    let progressPct = 100;
    if (next) {
      const span = Math.max(1, next.minCount - current.minCount);
      progressPct = Math.min(100, Math.max(0, Math.round((foundCount - current.minCount) / span * 100)));
    }
    return {
      foundCount,
      totalCount,
      current,
      next,
      remaining,
      progressPct,
      isAllComplete: foundCount >= totalCount
    };
  }
  var MEIJIN_RANKS = [
    {
      level: 1,
      grade: "E",
      minPoints: 0,
      name: "せいかつビギナー",
      icon: "🌱",
      color: "#475569",
      bgColor: "#f1f5f9",
      message: "まずは まちを あるいて 発見したり、クイズに ちょうせんしよう！"
    },
    {
      level: 2,
      grade: "D",
      minPoints: 30,
      name: "まち歩きチャレンジャー",
      icon: "👟",
      color: "#0369a1",
      bgColor: "#e0f2fe",
      message: "いい スタート！ クイズや くらし体験・お仕事体験も ためしてみよう！"
    },
    {
      level: 3,
      grade: "C",
      minPoints: 90,
      name: "きづきのルーキー",
      icon: "🔎",
      color: "#15803d",
      bgColor: "#dcfce7",
      message: "くらしの なかの「なるほど！」が どんどん ふえてきたね！"
    },
    {
      level: 4,
      grade: "B",
      minPoints: 180,
      name: "くらしのベテラン",
      icon: "📘",
      color: "#b45309",
      bgColor: "#fef3c7",
      message: "じぶんの くらしも まちの しごとも バランスよく まなべているよ！"
    },
    {
      level: 5,
      grade: "A",
      minPoints: 300,
      name: "生活めいじん",
      icon: "🏅",
      color: "#c2410c",
      bgColor: "#ffedd5",
      message: "はんぶん いじょう たっせい！ まいにちの 生活を いわせる めいじんだ！"
    },
    {
      level: 6,
      grade: "S",
      minPoints: 450,
      name: "まちのスーパーめいじん",
      icon: "🌟",
      color: "#7e22ce",
      bgColor: "#f3e8ff",
      message: "すごい！ どの 分野も ばっちり きわめている スーパーめいじん！"
    },
    {
      level: 7,
      grade: "SS",
      minPoints: 570,
      name: "きわめし生活大めいじん",
      icon: "👑",
      color: "#a16207",
      bgColor: "#fef08a",
      message: "さいこう ランク！ まちと くらしの すべてを しりつくした 大めいじん！"
    }
  ];
  function computeMeijinRank(save2) {
    const discoveredCount = Object.keys(save2.discovered ?? {}).length;
    const clearedQuizCount = Object.keys(save2.clearedQuizzes ?? {}).length;
    const completedMinigameCount = Object.keys(save2.completedMinigames ?? {}).length;
    const completedMissionCount = Object.keys(save2.completedMissions ?? {}).length;
    const observationCount = Object.keys(save2.observations ?? {}).length;
    const discoveredPts = discoveredCount * 1;
    const quizPts = clearedQuizCount * 2;
    const minigamePts = completedMinigameCount * 10;
    const missionPts = completedMissionCount * 4;
    const observationPts = Math.min(60, observationCount * 3);
    const points = discoveredPts + quizPts + minigamePts + missionPts + observationPts;
    const maxPoints = DISCOVERIES.length * 1 + QUIZZES.length * 2 + MINIGAME_LIST.length * 10 + MISSIONS.length * 4 + 60;
    const ratePct = maxPoints > 0 ? Math.min(100, Math.round(points / maxPoints * 100)) : 0;
    let current = MEIJIN_RANKS[0];
    let next = null;
    for (let i = 0; i < MEIJIN_RANKS.length; i++) {
      const rank = MEIJIN_RANKS[i];
      if (points >= rank.minPoints) {
        current = rank;
        next = MEIJIN_RANKS[i + 1] ?? null;
      } else {
        break;
      }
    }
    const pointsToNext = next ? Math.max(0, next.minPoints - points) : 0;
    let progressPct = 100;
    if (next) {
      const span = Math.max(1, next.minPoints - current.minPoints);
      progressPct = Math.min(100, Math.max(0, Math.round((points - current.minPoints) / span * 100)));
    }
    return {
      points,
      maxPoints,
      ratePct,
      discoveredPts,
      quizPts,
      minigamePts,
      missionPts,
      observationPts,
      current,
      next,
      pointsToNext,
      progressPct
    };
  }
  function getStampForPct(pct) {
    if (pct >= 80) return { text: "💮 たいへんよくできました", tone: "great" };
    if (pct >= 45) return { text: "⭐ よくできました", tone: "good" };
    if (pct > 0) return { text: "👍 がんばってるね", tone: "trying" };
    return { text: "🌱 これから", tone: "start" };
  }
  function buildReportCardData(save2) {
    const discovered = save2.discovered ?? {};
    const clearedQuizzes = save2.clearedQuizzes ?? {};
    const completedMgs = save2.completedMinigames ?? {};
    const completedMissions = save2.completedMissions ?? {};
    const observations = save2.observations ?? {};
    const discoveredCount = Object.keys(discovered).length;
    const clearedQuizCount = Object.keys(clearedQuizzes).length;
    const clearedMissionCount = Object.keys(completedMissions).length;
    const totalMissionClears = Object.values(completedMissions).reduce((acc, r) => acc + (r?.count ?? 0), 0);
    const observationCount = Object.keys(observations).length;
    const titleProgress = getDiscoveryTitleProgress(discoveredCount);
    const rankProgress = computeMeijinRank(save2);
    const categories = ["creatures", "plants", "equipment", "town", "wonders"];
    const categoryRows = categories.map((cat) => {
      const items = DISCOVERIES.filter((d) => d.category === cat);
      const found = items.filter((d) => Boolean(discovered[d.id])).length;
      const quizItems = items.filter((d) => Boolean(QUIZ_MAP[d.id]));
      const quizCleared = quizItems.filter((d) => Boolean(clearedQuizzes[d.id])).length;
      const totalUnits = items.length + quizItems.length;
      const doneUnits = found + quizCleared;
      const overallPct = totalUnits > 0 ? Math.round(doneUnits / totalUnits * 100) : 0;
      const foundPct = items.length > 0 ? Math.round(found / items.length * 100) : 0;
      const quizPct = quizItems.length > 0 ? Math.round(quizCleared / quizItems.length * 100) : 0;
      const stamp = getStampForPct(overallPct);
      return {
        category: cat,
        label: CATEGORY_LABELS[cat],
        icon: CATEGORY_ICONS[cat],
        found,
        total: items.length,
        foundPct,
        quizCleared,
        quizTotal: quizItems.length,
        quizPct,
        overallPct,
        stampText: stamp.text,
        stampTone: stamp.tone
      };
    });
    const domainRows = DOMAIN_ORDER.map((domain) => {
      const discItems = DISCOVERIES.filter((d) => getDiscoveryDomain(d) === domain);
      const found = discItems.filter((d) => Boolean(discovered[d.id])).length;
      const quizItems = QUIZZES.filter((q) => {
        const qDom = q.domain ?? (DISCOVERY_MAP[q.discoveryId] ? getDiscoveryDomain(DISCOVERY_MAP[q.discoveryId]) : void 0);
        return qDom === domain;
      });
      const quizCleared = quizItems.filter((q) => Boolean(clearedQuizzes[q.discoveryId])).length;
      const mgItems = MINIGAME_LIST.filter((m) => m.domain === domain);
      const mgCleared = mgItems.filter((m) => Boolean(completedMgs[m.id])).length;
      const totalUnits = discItems.length + quizItems.length * 2 + mgItems.length * 5;
      const doneUnits = found + quizCleared * 2 + mgCleared * 5;
      const overallPct = totalUnits > 0 ? Math.round(doneUnits / totalUnits * 100) : 0;
      const stamp = getStampForPct(overallPct);
      return {
        domain,
        label: DOMAIN_LABELS[domain],
        icon: DOMAIN_ICONS[domain],
        found,
        discTotal: discItems.length,
        quizCleared,
        quizTotal: quizItems.length,
        mgCleared,
        mgTotal: mgItems.length,
        overallPct,
        stampText: stamp.text,
        stampTone: stamp.tone
      };
    });
    const wondersRow = categoryRows.find((r) => r.category === "wonders");
    const lifeGames = MINIGAME_LIST.filter((m) => m.kind !== "job");
    const jobGames = MINIGAME_LIST.filter((m) => m.kind === "job");
    const completedLifeCount = lifeGames.filter((m) => Boolean(completedMgs[m.id])).length;
    const completedJobCount = jobGames.filter((m) => Boolean(completedMgs[m.id])).length;
    const totalMinigamePlays = Object.values(completedMgs).reduce((acc, rec) => acc + (rec?.count ?? 0), 0);
    const clearedQuizItems = [];
    for (const q of QUIZZES) {
      if (!clearedQuizzes[q.discoveryId]) continue;
      const d = DISCOVERY_MAP[q.discoveryId];
      if (!d) continue;
      clearedQuizItems.push({
        discovery: d,
        quiz: q,
        areaName: AREAS[d.area].name,
        categoryIcon: CATEGORY_ICONS[d.category],
        categoryLabel: CATEGORY_LABELS[d.category]
      });
    }
    const minigameItems = MINIGAME_LIST.map((m) => {
      const rec = completedMgs[m.id];
      return {
        id: m.id,
        title: m.title,
        icon: m.icon,
        kind: m.kind === "job" ? "job" : "life",
        domain: m.domain,
        count: rec?.count ?? 0,
        note: rec?.note ?? "",
        completedBy: rec?.completedBy,
        cleared: Boolean(rec)
      };
    });
    return {
      titleProgress,
      rankProgress,
      summary: {
        discoveredCount,
        totalDiscoveries: DISCOVERIES.length,
        clearedQuizCount,
        totalQuizzes: QUIZZES.length,
        wondersQuizCleared: wondersRow?.quizCleared ?? 0,
        wondersQuizTotal: wondersRow?.quizTotal ?? 0,
        completedLifeCount,
        totalLifeGames: lifeGames.length,
        completedJobCount,
        totalJobGames: jobGames.length,
        totalMinigamePlays,
        clearedMissionCount,
        totalMissions: MISSIONS.length,
        totalMissionClears,
        observationCount,
        visitedAreaCount: save2.visitedAreas?.length ?? 0,
        totalAreas: 11,
        talkedNpcCount: save2.talkedNpcs?.length ?? 0,
        totalNpcs: 6,
        boughtBreadsCount: save2.boughtBreads?.length ?? 0,
        totalBadges: BADGES.length
      },
      categoryRows,
      domainRows,
      clearedQuizItems,
      minigameItems
    };
  }

  // src/data/schoolMap.ts
  var SCHOOL_COLS = 36;
  var SCHOOL_ROWS = 24;
  var PORTALS = [
    {
      id: "enter_school",
      label: "学校の入り口（昇降口）",
      sublabel: "学校探検モードへ！",
      actionLabel: "中に入る",
      fromMap: "town",
      toMap: "school_inside",
      tx: 77,
      ty: 31,
      destTx: 17.5,
      destTy: 20.2,
      range: 76
    },
    {
      id: "exit_school",
      label: "昇降口の出口",
      sublabel: "学校の校庭（まち）へ戻る",
      actionLabel: "外へ出る",
      fromMap: "school_inside",
      toMap: "town",
      tx: 17.5,
      ty: 21.8,
      destTx: 77.5,
      destTy: 31.8,
      range: 76
    }
  ];
  function fillRect2(grid, x0, y0, w, h, kind) {
    for (let y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= SCHOOL_ROWS) continue;
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= SCHOOL_COLS) continue;
        grid[y][x] = kind;
      }
    }
  }
  function fillSolid2(solid, x0, y0, w, h, value) {
    for (let y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= SCHOOL_ROWS) continue;
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= SCHOOL_COLS) continue;
        solid[y][x] = value;
      }
    }
  }
  function buildSchoolMap() {
    const tiles = Array.from(
      { length: SCHOOL_ROWS },
      () => Array.from({ length: SCHOOL_COLS }, () => "school_wall")
    );
    const solidTiles = Array.from(
      { length: SCHOOL_ROWS },
      () => Array.from({ length: SCHOOL_COLS }, () => true)
    );
    const carveRoom = (x, y, w, h, floor) => {
      fillRect2(tiles, x, y, w, h, floor);
      fillSolid2(solidTiles, x, y, w, h, false);
    };
    carveRoom(2, 11, 32, 4, "school_hall_floor");
    carveRoom(2, 2, 10, 8, "school_class_floor");
    carveRoom(6, 10, 2, 1, "school_hall_floor");
    carveRoom(13, 2, 10, 8, "school_class_floor");
    carveRoom(17, 10, 2, 1, "school_hall_floor");
    carveRoom(24, 2, 10, 8, "school_class_floor");
    carveRoom(28, 10, 2, 1, "school_hall_floor");
    carveRoom(2, 16, 12, 6, "school_class_floor");
    fillRect2(tiles, 4, 18, 6, 3, "school_carpet");
    carveRoom(7, 15, 2, 1, "school_hall_floor");
    carveRoom(15, 15, 6, 4, "school_hall_floor");
    carveRoom(15, 19, 6, 3, "school_entrance_tile");
    fillRect2(tiles, 17, 21, 2, 1, "school_mat");
    carveRoom(22, 16, 12, 6, "school_class_floor");
    fillRect2(tiles, 25, 18, 5, 3, "school_carpet");
    carveRoom(26, 15, 2, 1, "school_hall_floor");
    const props = [];
    let autoId = 1;
    const addProp = (type, tx, ty, wTiles = 1, hTiles = 1, solid = true, colliderInset) => {
      props.push({
        id: `sch_prop_${autoId++}`,
        type,
        tx,
        ty,
        wTiles,
        hTiles,
        solid,
        colliderInset
      });
    };
    addProp("shoe_locker", 15, 19, 1, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("umbrella_stand", 20, 19, 1, 1, true, { top: 12, left: 8, right: 8, bottom: 4 });
    addProp("school_motto_board", 19, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("evacuation_map", 11, 11, 2, 1, false);
    addProp("handwash_sink", 14, 11, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("fire_extinguisher", 22, 11, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
    addProp("lunch_cart", 24, 11, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("student_art_board", 3, 11, 2, 1, false);
    addProp("blackboard", 4, 2, 4, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
    addProp("teacher_desk", 5, 4, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("school_desk", 3, 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("school_desk", 7, 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("school_desk", 3, 8, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("morning_glory_pot", 10, 3, 1, 1, true, { top: 12, left: 8, right: 8, bottom: 4 });
    addProp("randoseru_shelf", 2, 3, 1, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("blackboard", 16, 2, 3, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
    addProp("science_table", 14, 5, 3, 2, true, { top: 10, left: 6, right: 6, bottom: 4 });
    addProp("microscope", 15, 5, 1, 1, false);
    addProp("medaka_tank", 19, 4, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("school_globe", 21, 7, 1, 1, true, { top: 12, left: 8, right: 8, bottom: 4 });
    addProp("hyacinth_jar", 14, 8, 1, 1, true, { top: 12, left: 10, right: 10, bottom: 4 });
    addProp("grand_piano", 25, 3, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("xylophone", 30, 5, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("music_stand", 26, 7, 1, 1, true, { top: 12, left: 10, right: 10, bottom: 4 });
    addProp("music_stand", 30, 7, 1, 1, true, { top: 12, left: 10, right: 10, bottom: 4 });
    addProp("bookshelf_tall", 2, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("bookshelf_tall", 5, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("bookshelf_tall", 10, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("study_table", 10, 19, 3, 2, true, { top: 10, left: 6, right: 6, bottom: 4 });
    addProp("infirmary_bed", 30, 17, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("height_scale", 23, 17, 1, 2, true, { top: 12, left: 8, right: 8, bottom: 4 });
    addProp("eye_chart", 29, 16, 1, 1, false);
    addProp("first_aid_desk", 23, 20, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("wonders_magnet_compass", 18, 7, 1, 1, false);
    addProp("wonders_pencil_eraser", 8, 8, 1, 1, false);
    return {
      cols: SCHOOL_COLS,
      rows: SCHOOL_ROWS,
      tiles,
      solidTiles,
      props
    };
  }

  // src/data/townspeople.ts
  var BREAD_MENU = [
    {
      id: "melon_pan",
      name: "メロンパン",
      icon: "🍈",
      price: 120,
      description: "そとはサクサク、なかはふわふわ！ 子どもたちに大人気のパンだよ。",
      bakerReply: "まいどあり！ 焼きたてのメロンパンだよ！ 朝はやくから生地をこねて焼いたんだ♪"
    },
    {
      id: "croissant",
      name: "クロワッサン",
      icon: "🥐",
      price: 150,
      description: "バターのいい香りがひろがる、三日月のかたちのサクサクパン！",
      bakerReply: "ありがとう！ バターの香りがとってもいいでしょ？ 生地を何層にも折って作っているんだよ！"
    },
    {
      id: "anpan",
      name: "あんパン",
      icon: "🥯",
      price: 100,
      description: "やさしい甘さのつぶあんがたっぷり。町のじいちゃん・ばあちゃんにも人気！",
      bakerReply: "はいどうぞ！ あんパンは昔からの定番だよ。あんこは毎日お店でコトコト煮ているんだ！"
    },
    {
      id: "veggie_sand",
      name: "やさいサンド",
      icon: "🥪",
      price: 180,
      description: "となりの八百屋さんの新鮮トマトとレタスをはさんだ、元気いっぱいサンド！",
      bakerReply: "いいセレクトだね！ 商店街の八百屋さんから毎朝とどく新鮮な野菜を使っているんだよ！"
    }
  ];
  var TOWNSPEOPLE = [
    // ==================== TOWN NPCs ====================
    {
      id: "baker",
      name: "パンやさんの てんいんさん",
      role: "しょうてんがいの パンやさん",
      area: "shopping",
      mapId: "town",
      tx: 37,
      ty: 54,
      spriteType: "npc_baker",
      color: "#d97236",
      opensBakery: true,
      lines: [
        "いらっしゃいませ！ やきたての パンが ならんでるよ。おかいもの していく？",
        "しょうてんがいの おみせどうしで たすけあって、まいあさ おいしい パンを やいているんだよ！",
        "パンが ふくらむ ひみつ、もう「やきたてパンやさん」で しらべたかな？"
      ],
      linesByTime: {
        morning: [
          "おはよう！ ちょうど やきたての パンが オーブンから でたところだよ♪",
          "あさの メロンパンと クロワッサンは サクサクで だいにんきなんだ！"
        ],
        afternoon: [
          "いらっしゃい！ おひるごはんに ぴったりの「やさいサンド」が できたてだよ♪",
          "ごごの おやつに、やさしい あまさの あんパンも おすすめだよ！"
        ],
        evening: [
          "こんばんは！ ゆうがたの パンやさんへ ようこそ。あしたの あさごはんも えらんでいく？",
          "ゆうがたに なると しょうてんがいの ちょうちんが ともって、あたたかい ふんいきに なるね♪"
        ]
      }
    },
    {
      id: "station_staff",
      name: "えきいんさん",
      role: "まちの えき",
      area: "station",
      mapId: "town",
      tx: 79,
      ty: 64,
      spriteType: "npc_station",
      color: "#2c5d8f",
      lines: [
        "こんにちは！ でんしゃを まつときは、きいろい せんの うちがわで あんぜんに まってね！",
        "えきまえの じこくひょうボードを みると、でんしゃや バスの しゅっぱつ じかんが すぐ わかるよ。",
        "おうだんほどうを わたるときは「みぎ・ひだり・みぎ」を しっかり たしかめようね！"
      ],
      linesByTime: {
        morning: [
          "おはようございます！ あさは がっこうや おしごとへ いく ひとで にぎやかだよ。",
          "あさの ホームは ひとが おおいから、てんじブロックの うちがわで ならんで まとうね！"
        ],
        afternoon: [
          "こんにちは！ おひるの のどかな ローカルでんしゃ、のんびり けしきを たのしめるよ。",
          "えきまえの「ようこそアーチ」と「こうしゅうでんわ」も、ぜひ しらべてみてね！"
        ],
        evening: [
          "おつかれさま！ ゆうがたは おうちへ かえる ひとたちを「おかえりなさい」って おむかえする じかんだよ。",
          "くらくなってきたら、じてんしゃも ライトを つけて あんぜんに かえろうね！"
        ]
      }
    },
    {
      id: "police_officer",
      name: "おまわりさん",
      role: "おまわりさん体験（こうばん）",
      area: "residential",
      mapId: "town",
      tx: 27,
      ty: 55,
      spriteType: "npc_police",
      color: "#284a7e",
      opensMinigame: "job_police",
      lines: [
        "こんにちは！ こうばんで おまわりさんたいけんを やってみないかい？",
        "おとしものや まいごの おたすけ、ちずを みた みちあんないに ちょうせんだ！",
        "まちの あんぜんは ぼくに まかせて！"
      ]
    },
    {
      id: "firefighter",
      name: "しょうぼうしさん",
      role: "しょうぼうし体験（しょうぼうしょ）",
      area: "station",
      mapId: "town",
      tx: 86,
      ty: 53,
      spriteType: "npc_firefighter",
      color: "#c93838",
      opensMinigame: "job_firefighter",
      lines: [
        "やあ！ しょうぼうしょで「しょうぼうしたいけん」に ちょうせんしてみよう！",
        "しゅつどうの そうびえらびや、まちの「ひのようじん」チェックを いっしょに やろうぜ！",
        "もし 火事を みつけたら、すぐ おとなの ひとに つたえて「119ばん」だよ！"
      ]
    },
    {
      id: "librarian",
      name: "としょかんの ししょさん",
      role: "まちの としょかん",
      area: "library",
      mapId: "town",
      tx: 75,
      ty: 10,
      spriteType: "npc_librarian",
      color: "#7a523c",
      lines: [
        "ようこそ としょかんへ！ しらべたい いきものや しょくぶつが あったら、ずかんコーナーを のぞいてみてね。",
        "なかにわの「こちずボード」と「れきしの せきひ」を みると、100ねんまえの まちの すがたが わかるんですよ。",
        "かりた ほんは たいせつに よんで、つぎの ひとが きもちよく よめるように かえしましょうね♪"
      ],
      linesByTime: {
        morning: [
          "おはようございます♪ あさの しずかな としょかんで、あたらしい ずかんを ならべていた ところですよ。",
          "いりぐちの あおい「へんきゃくポスト」は、しまっている あさや よるでも ほんを かえせる べんりな はこなんですよ。"
        ],
        afternoon: [
          "こんにちは！ なかにわの「まちを ひらいた ひとの どうぞう」は、この としょかんづくりにも ちからを つくした かたなんです。",
          "おひるは しらべがくしゅうの しょうがくせいや、えほんを よむ おやこが たくさん きてくれて にぎやかですよ♪"
        ],
        evening: [
          "もう ゆうがたですね。イチョウの きが ゆうひに てらされて きんいろに ひかっていますよ。",
          "きょう まちで みつけた ふしぎを、あした また としょかんの ほんで しらべてみてくださいね♪"
        ]
      }
    },
    {
      id: "teacher",
      name: "がっこうの せんせい",
      role: "しょうがっこうの せんせい",
      area: "school",
      mapId: "town",
      tx: 78,
      ty: 32,
      spriteType: "npc_teacher",
      color: "#3f7d58",
      lines: [
        "こんにちは！ きょうの せいかつかは「まちたんけん」だね。いろんな はっけんを ノートに きろくしよう！",
        "こうしゃの いりぐち（しょうこうぐち）から なかに はいって「がっこうたんけん」も できるよ！ ぜひ はいってみてね。",
        "こうていの しろい「ひゃくようばこ」や「かざみどり」、みんなで そだてた「サツマイモばたけ」も かんさつしてみよう！"
      ],
      linesByTime: {
        morning: [
          "おはよう！ げんきな あいさつが きもちいいね。きょうは こうていも こうしゃの なかも たんけんしてみよう！",
          "あさの うちに アサガオや ヒマワリに おみずを あげると、おはなも よろこぶんだよ。"
        ],
        afternoon: [
          "こんにちは！ きゅうしょくの あとは、せいかつかの しらべがくしゅうの じかんだね！",
          "しょうこうぐちから がっこうの なかに はいると、りかしつや おんがくしつ、ほけんしつにも いろんな はっけんが あるよ！"
        ],
        evening: [
          "そろそろ げこうの じかんだね。きょう みつけた はっけんを ずかんで みなおしてみよう！",
          "ゆうがたの こうていを あかトンボが とんでいるよ。きをつけて おうちへ かえろうね。"
        ]
      }
    },
    {
      id: "park_kid",
      name: "ハル（こうえんの こども）",
      role: "こうえんで あそぶ こども",
      area: "park",
      mapId: "town",
      tx: 10,
      ty: 37,
      spriteType: "npc_kid",
      color: "#e07a24",
      lines: [
        "わーい！ こうえんの ブランコと すべりだい、みんなで じゅんばんを まもって あそぶと たのしいよ！",
        "すべりだいの かんばんに「こうえんの あそびかた」が かいてあるよ。よんでみた？",
        "シロツメクサの はらっぱで、よつばの クローバーや ダンゴムシを さがすのも おすすめだよ！"
      ],
      linesByTime: {
        morning: [
          "おはよう！ あさの こうえんは まだ すいてて、ブランコも すべりだいも あそびほうだいだよ！",
          "きたの ほうに ある「へいわの かね」、あさの ひかりで キラキラしてて かっこいいんだ！"
        ],
        afternoon: [
          "やっほー！ おひるは ともだち みんなで おにごっこしたり、タンポポの わたげを ふいたりしてるよ！",
          "じめんを よく みると、アリの ぎょうれつが たべものを おうちへ はこんでるのが みえるよ！"
        ],
        evening: [
          "あー、いっぱい あそんだ！ ゆうやけチャイムが なったら おうちへ かえる やくそくなんだ！",
          "また あしたも こうえんで いっしょに あそぼうね！ バイバーイ！"
        ]
      }
    },
    {
      id: "shopper",
      name: "しょうてんがいの おきゃくさん",
      role: "おかいものちゅう",
      area: "shopping",
      mapId: "town",
      tx: 48,
      ty: 59,
      spriteType: "npc_shopper",
      color: "#b85c7c",
      lines: [
        "あら こんにちは！ しょうてんがいの パンやさん、やきたての メロンパンが ぜっぴんなのよ♪",
        "やおやさんの しゅんの おやさいを かったあと、リサイクルボックスに かみパックを だしてきたわ。",
        "アーケードの やねが あるから、あめの ひでも ぬれずに ゆっくり おかいもの できるのよね。"
      ],
      linesByTime: {
        morning: [
          "おはよう！ あさいちばんの しょうてんがいは しんせんな やさいが ずらっと ならんでて だいすきなの♪",
          "おみせの のきしたに ツバメが すを つくっているのよ。そっと みまもってあげてね。"
        ],
        afternoon: [
          "こんにちは！ しょうてんがいの「まねきねこぞう」に おまいりしたら、おかいどくひんに であえたわ♪",
          "おみせの ひとと おしゃべりしながら えらぶのが、しょうてんがいの いいところよね。"
        ],
        evening: [
          "あら、もう ゆうごはんの したくを する じかんね！ こんやは やおやさんの トマトで サラダにするわ♪",
          "ゆうがたの しょうてんがいは ちょうちんが ともって、とても にぎやかで げんきを もらえるのよ。"
        ]
      }
    },
    {
      id: "river_elder",
      name: "かわべの おじいさん",
      role: "しぜんあそびの めいじん",
      area: "riverside",
      mapId: "town",
      tx: 41,
      ty: 15,
      spriteType: "npc_elder",
      color: "#4e7a5e",
      lines: [
        "ほっほ、いい かぜじゃな。かわべの くさの はっぱで「ささぶね」を つくって ながすのが たのしいぞい！",
        "しぜんで あそぶときは、いきものを かんさつしたら もとの ばしょへ やさしく かえしてあげようね。",
        "はしを わたって きたの きしへ いくと、まるい いしや サワガニが みつかるかもしれんぞい！"
      ],
      linesByTime: {
        morning: [
          "おはようさん！ あさの かわぎりが はれて、みずの なかの アユが よう みえるぞい。",
          "むかしは わしらも、あさの すずしいうちに かわべの まもりせきひの まえで すずんだもんじゃ。"
        ],
        afternoon: [
          "ほっほ、おひさまが たかいのう。くさむらで アマガエルが ケロケロ ないっとるよ。",
          "かわべの コスモスも きれいに さいておるな。きせつの はなは こころを なごませてくれるのう。"
        ],
        evening: [
          "ゆうやけが かわもに うつって、まるで きんの かわのようじゃな。みとれてしまうわい。",
          "くらくなると かわべは あしもとが みえにくいからのう、あかるいうちに かえるんじゃぞ。"
        ]
      }
    },
    {
      id: "park_gardener",
      name: "かだんの おていれさん",
      role: "こうえんボランティア",
      area: "park",
      mapId: "town",
      tx: 13,
      ty: 33,
      spriteType: "npc_gardener",
      color: "#16a34a",
      lines: [
        "こんにちは！ こうえんの かだんは ちいきの ボランティア みんなで きせつの おはなを うえているんだよ。",
        "おはなが げんきだと、モンシロチョウや ミツバチも よろこんで あつまってくるんだ♪"
      ],
      linesByTime: {
        morning: [
          "おはよう！ すずしい あさのうちに たっぷり おみずを あげると、おはなが シャキッとするんだよ！",
          "チューリップの はなびらが あさひを あびて ひらいてきたよ。きれいだろう？"
        ],
        afternoon: [
          "こんにちは！ ざっそうを とったり、かれた はなを つんだりして かだんを きれいに たもっているんだ。",
          "こうえんの タンポポも よくみると はなと わたげが ならんでいて おもしろいよ！"
        ],
        evening: [
          "きょうも いちにち、おはなたちが みんなを えがおに してくれたね。ありがとうって おれいを いってるんだ。",
          "ゆうがたの みずやりが おわったら、あしたの あさ また みにくるよ！"
        ]
      }
    },
    {
      id: "veggie_owner",
      name: "やおやさんの たいしょう",
      role: "しょうてんがいの やおやさん",
      area: "shopping",
      mapId: "town",
      tx: 53,
      ty: 54,
      spriteType: "npc_veggie",
      color: "#15803d",
      lines: [
        "いらっしゃい！ ちかくの のうかさんから とどいたばかりの しんせん やさいだよ！",
        "となりの パンやさんの「やさいサンド」にも、うちの トマトと レタスを つかってるんだぜ！"
      ],
      linesByTime: {
        morning: [
          "おはよう！ あさどり レタスに まっかな トマト、みずみずしくて さいこうだぜ！",
          "あさから げんきな こえを だすと、しょうてんがい みんなが あかるくなるんだよ！"
        ],
        afternoon: [
          "おう、たんけんたいかな？ やさいには それぞれ いちばん おいしい「しゅん」の きせつが あるんだぜ！",
          "がっこうの サツマイモばたけも げんきに そだってるかい？ あきの やきいもが たのしみだな！"
        ],
        evening: [
          "らっしゃい！ ゆうごはんの かいだし タイムだ！ きょうは ホクホクの かぼちゃが おすすめだぜ！",
          "くらくなってきたら、あかい ちょうちんが めじるしだよ！ また あしたも こいよな！"
        ]
      }
    },
    // ==================== SCHOOL INTERIOR NPCs (学校の中モード) ====================
    {
      id: "school_nurse",
      name: "ほけんしつの せんせい",
      role: "しょうがっこうの ほけんしつ",
      area: "school_inside",
      mapId: "school_inside",
      tx: 26,
      ty: 19,
      spriteType: "npc_nurse",
      color: "#ec4899",
      lines: [
        "ようこそ ほけんしつへ！ けがをしたときや、ちょっと げんきが ないときは いつでも きてね。",
        "しんちょうけいや たいじゅうけい、しりょくけんさひょうなど、からだの せいちょうを たしかめる どうぐが あるよ♪"
      ],
      linesByTime: {
        morning: [
          "おはよう！ あさごはんは しっかり たべてきたかな？ げんきな いちにちを はじめようね♪",
          "そとから かえったら、ろうかの てあらいばで しっかり てあらい・うがいを しようね！"
        ],
        afternoon: [
          "こんにちは！ やすみじかんに たくさん あそんで、すりきずを つくらないように きをつけてね。",
          "しりょくけんさひょうの「C」の すきま、どっちが あいているか みえるかな？"
        ],
        evening: [
          "きょうも いちにち よく がんばったね！ よるは ぐっすり ねむると せも ぐんぐん のびるよ♪",
          "ほけんしつの きゅうきゅうばこは、いつでも みんなを たすけられるように まいにち せいりしているのよ。"
        ]
      }
    },
    {
      id: "music_teacher",
      name: "おんがくの せんせい",
      role: "おんがくしつの せんせい",
      area: "school_inside",
      mapId: "school_inside",
      tx: 29,
      ty: 7,
      spriteType: "npc_music",
      color: "#7c3aed",
      lines: [
        "こんにちは♪ おんがくしつへ ようこそ！ グランドピアノや もっきんの ねいろは すてきでしょう？",
        "みんなで リズムを あわせて がっそうすると、こころが ひとつに なって たのしいんですよ♪"
      ],
      linesByTime: {
        morning: [
          "おはようございます♪ あさは あかるい こうかを ピアノで ひいて、きぶんを あげているんですよ。",
          "きの いたを たたいて おとを だす もっきん、みじかい いたほど たかい おとが でるのを しらべてみてね♪"
        ],
        afternoon: [
          "こんにちは♪ ごごの おんがくの じゅぎょうでは、みんなで てびょうしと もっきんで リズムあそびを するのよ！",
          "グランドピアノの おおきな やねは、きれいな おとを とおくまで ひびかせる くふうなのよ。"
        ],
        evening: [
          "ゆうがたの おんがくしつって、ゆうひが けんばんに うつって とっても きれいなのよ♪",
          "きょう みつけた まちの おと——とりの こえや かわの おとも、すてきな おんがくだね！"
        ]
      }
    },
    {
      id: "library_kid",
      name: "ユイ（としょいいん）",
      role: "がっこう としょコーナー",
      area: "school_inside",
      mapId: "school_inside",
      tx: 6,
      ty: 19,
      spriteType: "npc_student2",
      color: "#e11d48",
      lines: [
        "こんにちは！ ここは がっこうの としょコーナーだよ。えほんや いきものずかんが いっぱい あるんだ♪",
        "しらべがくしゅうの テーブルで、まちたんけんで みつけたことを まとめるのも たのしいよ！"
      ],
      linesByTime: {
        morning: [
          "おはよう！ あさの どくしょタイムに むけて、おすすめの ほんを ならべていた ところだよ♪",
          "せびょうしの いろごとに ほんを わけると、さがしたい ずかんが すぐ みつかるんだ！"
        ],
        afternoon: [
          "ひるやすみは としょコーナーが だいにんき！ みんなで カーペットに すわって えほんを よむんだ♪",
          "りかしつの メダカや ヒヤシンスのことを しらべるなら、この たなの ずかんが おすすめだよ！"
        ],
        evening: [
          "ほうかごの しずかな としょコーナーも すきだなあ。かりた ほんは たいせつに もちかえろうね♪",
          "あしたも また あたらしい はっけんを ずかんで しらべようね！"
        ]
      }
    },
    {
      id: "class_kid",
      name: "レン（クラスメイト）",
      role: "1・2ねんせいの きょうしつ",
      area: "school_inside",
      mapId: "school_inside",
      tx: 8,
      ty: 8,
      spriteType: "npc_student1",
      color: "#0284c7",
      lines: [
        "やあ！ ぼくたちの きょうしつへ ようこそ！ まどべで そだててる アサガオ、もう みてくれた？",
        "ろうかに はってある「ひなんけいろず」と「みんなの ずこうさくひん」も チェックしてね！"
      ],
      linesByTime: {
        morning: [
          "おはよう！ ランドセルを たなに しまったら、アサガオの かんさつにっきを つけるんだ！",
          "あさの アサガオって、きれいな むらさきいろや ピンクいろの はなが いっぱい さいてて すごいよ！"
        ],
        afternoon: [
          "こんにちは！ もうすぐ きゅうしょくの じかんだよ！ ろうかの きゅうしょくはいぜんだいに ワゴンが きてるんだ！",
          "せいかつかの「がっこうたんけん」、きょうしつの こくばんや りかしつの けんびきょうまで ぜんぶ みつけようぜ！"
        ],
        evening: [
          "ふぅー、きょうの べんきょうも おしまい！ しょうこうぐちで うわばきを しまってから かえろうね！",
          "また あした、きょうしつで まちたんけんの はっぴょうを するのが たのしみだなあ！"
        ]
      }
    },
    // ==================== LIFE & JOB EXPERIENCE MINI-GAME NPCs ====================
    {
      id: "delivery_worker",
      name: "はいたつやさん",
      role: "はいたつやさん体験（宅配トラック）",
      area: "shopping",
      mapId: "town",
      tx: 32,
      ty: 56,
      spriteType: "npc_delivery",
      color: "#2563eb",
      opensMinigame: "job_delivery",
      lines: [
        "おはよう！ おてがみや にもつを しわけして とどける「はいたつやさん体験」を やってみよう！",
        "クールびんや われもの、おうちの ひょうさつも よく みて おとどけするよ！"
      ]
    },
    {
      id: "supermarket_staff",
      name: "スーパーの てんいんさん",
      role: "お買い物体験（スーパー）",
      area: "shopping",
      mapId: "town",
      tx: 60,
      ty: 54,
      spriteType: "npc_shopper",
      color: "#16a34a",
      opensMinigame: "supermarket",
      lines: [
        "いらっしゃいませ！ ナミちゃんから たのまれた「ゆうごはんの ざいりょう（よさん 1,000えん）」の おかいものに ちょうせんしよう！",
        "しょうひんの「しょくひんラベル」を みて、さんちや きげんひょうじも くらべてみてね！"
      ]
    },
    {
      id: "garbage_worker",
      name: "せいそうの かかりいんさん",
      role: "ごみ分別チャレンジ",
      area: "residential",
      mapId: "town",
      tx: 5,
      ty: 57,
      spriteType: "npc_gardener",
      color: "#0284c7",
      opensMinigame: "trash_sort",
      lines: [
        "こんにちは！ まちの しげんを たいせつにする「ごみぶんべつ チャレンジ」を やってみないかい？",
        "ちいきによって ルールが ちがうことも あるから、「ナビのまち」の ルールを みながら わけてみよう！"
      ]
    },
    {
      id: "crossing_guard",
      name: "こうつうあんぜんの かかりいんさん",
      role: "あんぜんな つうがくろ チャレンジ",
      area: "station",
      mapId: "town",
      tx: 73,
      ty: 59,
      spriteType: "npc_police",
      color: "#d97706",
      opensMinigame: "safe_crossing",
      lines: [
        "こんにちは！ まいにち あんぜんに がっこうへ かようための「あんぜんな つうがくろ チャレンジ」を してみよう！",
        "しんごうや おうだんほどう、みとおしの わるい まがりかどを いっしょに たしかめようね！"
      ]
    },
    {
      id: "florist_staff",
      name: "おはなやさんの おねえさん",
      role: "お花屋さん体験（花束づくり）",
      area: "shopping",
      mapId: "town",
      tx: 35,
      ty: 67,
      spriteType: "npc_florist",
      color: "#ec4899",
      opensMinigame: "flower_bouquet",
      lines: [
        "いらっしゃいませ！ きせつの お花を えらんで「花束づくり体験」を してみよう♪",
        "おくる あいてを おもいうかべながら、いろや かたちを くみあわせるのが たのしいよ！"
      ]
    },
    {
      id: "bikeshop_owner",
      name: "じてんしゃやさんの おじさん",
      role: "じてんしゃ安全点検（ブタハシャベル）",
      area: "station",
      mapId: "town",
      tx: 91,
      ty: 58,
      spriteType: "npc_bikeshop",
      color: "#2563eb",
      opensMinigame: "bike_check",
      lines: [
        "おう！ じてんしゃに のるまえの「ブタハシャベル」安全点検に ちょうせんしていかないかい？",
        "ブレーキ・タイヤ・ハンドル・しゃたい・ベルと ライトを しっかり てんけんしよう！"
      ]
    },
    {
      id: "post_office_worker",
      name: "ゆうびんしわけの かかりいんさん",
      role: "郵便物しわけ体験",
      area: "shopping",
      mapId: "town",
      tx: 35,
      ty: 63,
      spriteType: "npc_postman",
      color: "#dc2626",
      opensMinigame: "mail_sorting",
      lines: [
        "こんにちは！ てがみや はがきを ゆうびん番号ごとに わける「ゆうびんしわけ体験」を やってみよう！",
        "〒110・〒210・〒310・〒410の すうじを みると、どの ちいきへ とどけるか すぐ わかるんだよ！"
      ]
    },
    {
      id: "library_helper",
      name: "としょかんの 司書スタッフさん",
      role: "図書館の司書さん体験",
      area: "library",
      mapId: "town",
      tx: 80,
      ty: 11,
      spriteType: "npc_helper",
      color: "#d97706",
      opensMinigame: "librarian_sort",
      lines: [
        "こんにちは！ 返ってきた ほんを ぶんるいごとに 本だなへ もどす「司書さん体験」を やってみない？",
        "ほんの 背表紙の ばんごうや ジャンルを みると、だれでも さがしやすい 図書館になるんだよ♪"
      ]
    }
  ];
  var TOWNSPERSON_MAP = Object.fromEntries(
    TOWNSPEOPLE.map((t) => [t.id, t])
  );

  // src/data/townMap.ts
  var TILE_SIZE = 48;
  var AREA_COLS = 32;
  var AREA_ROWS = 24;
  var MAP_COLS = AREA_COLS * 3;
  var MAP_ROWS = AREA_ROWS * 3;
  var WORLD_WIDTH = MAP_COLS * TILE_SIZE;
  var WORLD_HEIGHT = MAP_ROWS * TILE_SIZE;
  function getAreaAtTile(tx, ty) {
    const col = tx < AREA_COLS ? 0 : tx < AREA_COLS * 2 ? 1 : 2;
    const row = ty < AREA_ROWS ? 0 : ty < AREA_ROWS * 2 ? 1 : 2;
    if (row === 0) {
      if (col === 0) return "forest";
      if (col === 1) return "riverside";
      return "library";
    }
    if (row === 1) {
      if (col === 0) return "park";
      if (col === 1) return "plaza";
      return "school";
    }
    if (col === 0) return "residential";
    if (col === 1) return "shopping";
    return "station";
  }
  function getAreaAtWorld(wx, wy) {
    const tx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(wx / TILE_SIZE)));
    const ty = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(wy / TILE_SIZE)));
    return getAreaAtTile(tx, ty);
  }
  function fillRect3(grid, x0, y0, w, h, kind) {
    for (let y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= MAP_ROWS) continue;
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= MAP_COLS) continue;
        grid[y][x] = kind;
      }
    }
  }
  function fillSolid3(solid, x0, y0, w, h, value) {
    for (let y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= MAP_ROWS) continue;
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= MAP_COLS) continue;
        solid[y][x] = value;
      }
    }
  }
  function buildTownMap() {
    const tiles = Array.from(
      { length: MAP_ROWS },
      () => Array.from({ length: MAP_COLS }, () => "grass")
    );
    const solidTiles = Array.from(
      { length: MAP_ROWS },
      () => Array.from({ length: MAP_COLS }, () => false)
    );
    for (let y = 1; y < MAP_ROWS - 1; y++) {
      for (let x = 1; x < MAP_COLS - 1; x++) {
        const hash = (x * 73856093 ^ y * 19349663) >>> 0;
        if (x < 32 && y < 24) {
          tiles[y][x] = "forest_floor";
          if (hash % 17 === 0) tiles[y][x] = "clover";
          else if (hash % 23 === 0) tiles[y][x] = "grass_flower";
        } else if (x < 32 && y >= 24 && y < 48) {
          if (hash % 13 === 0) tiles[y][x] = "grass_flower";
          else if (hash % 9 === 0) tiles[y][x] = "clover";
        } else if (hash % 19 === 0) {
          tiles[y][x] = "grass_flower";
        }
      }
    }
    fillRect3(tiles, 14, 11, 3, 13, "dirt_path");
    fillRect3(tiles, 14, 15, 18, 3, "dirt_path");
    fillRect3(tiles, 8, 9, 14, 3, "dirt_path");
    fillRect3(tiles, 7, 11, 3, 7, "dirt_path");
    fillRect3(tiles, 19, 4, 13, 2, "dirt_path");
    fillRect3(tiles, 20, 6, 3, 10, "dirt_path");
    fillRect3(tiles, 11, 13, 8, 3, "clover");
    fillRect3(tiles, 32, 6, 32, 2, "sand");
    fillRect3(tiles, 32, 13, 32, 2, "sand");
    fillRect3(tiles, 32, 8, 32, 5, "water");
    fillSolid3(solidTiles, 32, 8, 32, 5, true);
    fillRect3(tiles, 45, 7, 4, 7, "bridge");
    fillSolid3(solidTiles, 45, 7, 4, 7, false);
    fillRect3(tiles, 37, 12, 2, 2, "dock");
    fillSolid3(solidTiles, 37, 12, 2, 2, false);
    fillRect3(tiles, 45, 14, 4, 10, "stone_plaza");
    fillRect3(tiles, 32, 15, 32, 3, "dirt_path");
    fillRect3(tiles, 32, 4, 28, 2, "dirt_path");
    fillRect3(tiles, 45, 4, 4, 3, "stone_trim");
    fillRect3(tiles, 68, 6, 22, 14, "stone_trim");
    fillRect3(tiles, 70, 9, 18, 9, "wood_floor");
    fillRect3(tiles, 64, 15, 18, 3, "stone_trim");
    fillRect3(tiles, 77, 13, 3, 11, "stone_plaza");
    fillRect3(tiles, 74, 8, 6, 3, "stone_plaza");
    const R15 = 24;
    fillRect3(tiles, 4, R15 + 18, 9, 4, "clover");
    fillRect3(tiles, 4, R15 + 11, 6, 4, "sand");
    fillRect3(tiles, 19, R15 + 5, 8, 5, "water");
    fillSolid3(solidTiles, 19, R15 + 5, 8, 5, true);
    tiles[R15 + 9][19] = "dock";
    solidTiles[R15 + 9][19] = false;
    tiles[R15 + 10][19] = "dock";
    fillRect3(tiles, 14, R15 + 0, 3, 13, "dirt_path");
    fillRect3(tiles, 16, R15 + 11, 16, 3, "dirt_path");
    fillRect3(tiles, 10, R15 + 11, 7, 2, "dirt_path");
    fillRect3(tiles, 14, R15 + 13, 3, 11, "dirt_path");
    fillRect3(tiles, 17, R15 + 10, 8, 2, "dirt_path");
    fillRect3(tiles, 10, R15 + 8, 5, 3, "dirt_path");
    fillRect3(tiles, 36, R15 + 5, 22, 14, "stone_trim");
    fillRect3(tiles, 37, R15 + 6, 20, 12, "stone_plaza");
    fillRect3(tiles, 32, R15 + 11, 5, 3, "stone_plaza");
    fillRect3(tiles, 45, R15 + 18, 4, 6, "stone_plaza");
    fillRect3(tiles, 45, R15 + 0, 4, 6, "stone_plaza");
    fillRect3(tiles, 57, R15 + 11, 7, 3, "stone_plaza");
    fillRect3(tiles, 67, R15 + 9, 24, 12, "school_ground");
    fillRect3(tiles, 71, R15 + 12, 16, 6, "grass");
    fillRect3(tiles, 77, R15 + 0, 3, 9, "stone_plaza");
    fillRect3(tiles, 64, R15 + 11, 8, 3, "stone_trim");
    fillRect3(tiles, 77, R15 + 18, 3, 6, "stone_plaza");
    const R25 = 48;
    fillRect3(tiles, 14, R25 + 0, 3, 19, "residential_road");
    fillRect3(tiles, 5, R25 + 9, 27, 3, "residential_road");
    fillRect3(tiles, 5, R25 + 4, 22, 2, "residential_road");
    fillRect3(tiles, 5, R25 + 16, 22, 2, "residential_road");
    fillRect3(tiles, 6, R25 + 3, 2, 2, "stone_trim");
    fillRect3(tiles, 21, R25 + 3, 2, 2, "stone_trim");
    fillRect3(tiles, 6, R25 + 14, 2, 2, "stone_trim");
    fillRect3(tiles, 21, R25 + 14, 2, 2, "stone_trim");
    fillRect3(tiles, 45, R25 + 0, 4, 20, "arcade_floor");
    fillRect3(tiles, 32, R25 + 9, 32, 4, "arcade_floor");
    fillRect3(tiles, 35, R25 + 5, 24, 4, "stone_trim");
    fillRect3(tiles, 38, R25 + 13, 20, 5, "stone_trim");
    fillRect3(tiles, 66, R25 + 2, 26, 15, "stone_plaza");
    fillRect3(tiles, 64, R25 + 9, 14, 4, "asphalt");
    fillRect3(tiles, 67, R25 + 4, 9, 8, "asphalt");
    fillRect3(tiles, 70, R25 + 6, 3, 4, "stone_trim");
    fillRect3(tiles, 74, R25 + 9, 2, 4, "crosswalk");
    fillRect3(tiles, 77, R25 + 0, 3, 14, "stone_plaza");
    fillRect3(tiles, 66, R25 + 17, 27, 2, "platform");
    fillRect3(tiles, 64, R25 + 19, 32, 2, "rail_track");
    fillSolid3(solidTiles, 64, R25 + 19, 32, 2, true);
    const props = [];
    let autoId = 1;
    const addProp = (type, tx, ty, wTiles = 1, hTiles = 1, solid = true, colliderInset, id) => {
      props.push({
        id: id ?? `prop_${autoId++}`,
        type,
        tx,
        ty,
        wTiles,
        hTiles,
        solid,
        colliderInset
      });
    };
    for (let x = 0; x < MAP_COLS; x += 2) {
      const northTree = x < 32 ? "tree_pine" : x < 64 ? "tree_oak" : "tree_round";
      addProp(northTree, x, 0, 2, 2, true, { top: 18, left: 10, right: 10, bottom: 4 });
      if (x < 64) {
        addProp("hedge", x, MAP_ROWS - 2, 2, 1, true);
      }
    }
    for (let y = 2; y < MAP_ROWS - 2; y += 2) {
      const leftProp = y < 24 ? "tree_pine" : y < 48 ? "tree_oak" : "hedge_v";
      addProp(leftProp, 0, y, leftProp === "hedge_v" ? 1 : 2, 2, true, {
        top: 12,
        left: 6,
        right: 6,
        bottom: 4
      });
      const railGap = y >= R25 + 18 && y <= R25 + 21;
      if (!railGap) {
        addProp(y < 24 ? "tree_round" : "tree_oak", MAP_COLS - 2, y, 2, 2, true, {
          top: 16,
          left: 10,
          right: 10,
          bottom: 4
        });
      }
    }
    addProp("tree_pine", 3, 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_pine", 12, 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_pine", 26, 2, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_oak", 8, 6, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("acorn_tree", 20, 6, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_pine", 3, 12, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_pine", 3, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_oak", 26, 10, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_pine", 27, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_round", 10, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("birdhouse", 7, 17, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("stump", 24, 19, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("stump", 12, 12, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("bench", 17, 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("signpost", 17, 21, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("signpost", 29, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("willow_tree", 34, 2, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("willow_tree", 53, 2, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("willow_tree", 34, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("willow_tree", 57, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("river_rock", 38, 6, 1, 1, false);
    addProp("river_rock", 52, 6, 1, 1, false);
    addProp("reed_clump", 55, 13, 2, 1, false);
    addProp("reed_clump", 41, 13, 2, 1, false);
    addProp("bridge_post", 44, 7, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
    addProp("bridge_post", 49, 7, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
    addProp("bridge_post", 44, 13, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
    addProp("bridge_post", 49, 13, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
    addProp("bench", 50, 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("lamp", 44, 18, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("signpost", 43, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("building_library", 74, 4, 6, 4, true, { top: 14, left: 6, right: 6, bottom: 4 });
    addProp("book_kiosk", 77, 9, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("history_stone", 69, 11, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("town_map_board", 85, 11, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("ginkgo_tree", 86, 17, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_round", 66, 4, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_round", 89, 4, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("bench", 71, 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("bench", 81, 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("planter", 73, 9, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("planter", 80, 9, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("lamp", 75, 18, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("lamp", 80, 18, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("signpost", 66, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("tree_oak", 3, R15 + 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_oak", 28, R15 + 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_round", 3, R15 + 16, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_round", 28, R15 + 17, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_oak", 22, R15 + 16, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("slide", 4, R15 + 11, 2, 2, true, { top: 16, left: 8, right: 8, bottom: 6 });
    addProp("swing", 7, R15 + 12, 2, 2, true, { top: 18, left: 6, right: 6, bottom: 6 });
    addProp("park_rules_sign", 5, R15 + 13, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("bench", 14, R15 + 9, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("bench", 24, R15 + 12, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("flowerbed", 11, R15 + 13, 3, 1, false);
    addProp("flowerbed", 9, R15 + 7, 3, 1, false);
    addProp("signpost", 29, R15 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("lamp", 17, R15 + 14, 1, 2, true, { top: 52, left: 14, right: 14, bottom: 4 });
    addProp("fountain", 46, R15 + 10, 3, 3, true, { top: 16, left: 10, right: 10, bottom: 10 });
    addProp("bulletin", 46, R15 + 6, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("bigtree", 37, R15 + 7, 2, 2, true, { top: 34, left: 16, right: 16, bottom: 6 });
    addProp("town_statue", 40, R15 + 7, 2, 2, true, { top: 20, left: 10, right: 10, bottom: 4 });
    addProp("clock_tower", 59, R15 + 6, 2, 3, true, { top: 30, left: 8, right: 8, bottom: 4 });
    addProp("sundial", 55, R15 + 9, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
    addProp("bench", 40, R15 + 11, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("bench", 52, R15 + 11, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("bench", 50, R15 + 15, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("planter", 39, R15 + 15, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("planter", 55, R15 + 15, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("lamp", 44, R15 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("lamp", 50, R15 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("signpost", 44, R15 + 18, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("signpost", 58, R15 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("signpost", 44, R15 + 2, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("building_school", 74, R15 + 3, 7, 4, true, { top: 14, left: 6, right: 6, bottom: 4 });
    addProp("weather_box", 68, R15 + 7, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("sunflower_bed", 84, R15 + 8, 3, 1, false);
    addProp("horizontal_bar", 84, R15 + 16, 2, 1, true, { top: 14, left: 6, right: 6, bottom: 4 });
    addProp("soccer_goal", 88, R15 + 13, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("fence_h", 67, R15 + 2, 4, 1, true, { top: 16, left: 2, right: 2, bottom: 4 });
    addProp("fence_h", 84, R15 + 2, 5, 1, true, { top: 16, left: 2, right: 2, bottom: 4 });
    addProp("tree_oak", 66, R15 + 18, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("tree_round", 90, R15 + 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("bench", 69, R15 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("signpost", 66, R15 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("house_red", 5, R25 + 1, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("house_blue", 20, R25 + 1, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("house_green", 5, R25 + 12, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("house_amber", 20, R25 + 12, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("building_police_box", 26, R25 + 4, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("mailbox", 11, R25 + 9, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("mirror", 21, R25 + 8, 1, 1, true, { top: 20, left: 14, right: 14, bottom: 4 });
    addProp("hydrangea", 13, R25 + 15, 1, 1, false);
    addProp("potted_plant", 8, R25 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("potted_plant", 24, R25 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("potted_plant", 9, R25 + 3, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("fence_h", 10, R25 + 2, 3, 1, true, { top: 16, left: 2, right: 2, bottom: 4 });
    addProp("lamp", 13, R25 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("tree_round", 27, R25 + 13, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("shop_bakery", 36, R25 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
    addProp("shop_books", 41, R25 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
    addProp("shop_sweets", 49, R25 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
    addProp("shop_veggie", 54, R25 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
    addProp("veggie_crates", 55, R25 + 5, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("bakery_sign", 38, R25 + 5, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });
    addProp("stall_crepe", 40, R25 + 14, 3, 2, true, { top: 16, left: 6, right: 6, bottom: 4 });
    addProp("vending", 50, R25 + 14, 1, 2, true, { top: 28, left: 8, right: 8, bottom: 4 });
    addProp("recycling", 56, R25 + 14, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("arcade_arch", 46, R25 + 7, 2, 1, false);
    addProp("lamp", 34, R25 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("lamp", 58, R25 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("planter", 44, R25 + 13, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("planter", 49, R25 + 13, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("signpost", 60, R25 + 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("building_fire_station", 83, R25 + 1, 5, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("fire_truck", 88, R25 + 2, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("building_station", 76, R25 + 14, 6, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("train_car", 76, R25 + 19, 6, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });
    addProp("town_bus", 68, R25 + 3, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("bus_stop", 70, R25 + 6, 2, 1, true, { top: 14, left: 6, right: 6, bottom: 4 });
    addProp("traffic_light", 74, R25 + 8, 1, 1, true, { top: 20, left: 14, right: 14, bottom: 4 });
    addProp("crosswalk_sign", 76, R25 + 11, 1, 1, true, { top: 16, left: 12, right: 12, bottom: 4 });
    addProp("timetable_board", 84, R25 + 11, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("vending", 86, R25 + 6, 1, 2, true, { top: 28, left: 8, right: 8, bottom: 4 });
    addProp("bench", 83, R25 + 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("planter", 75, R25 + 14, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("planter", 82, R25 + 14, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("lamp", 76, R25 + 6, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("lamp", 81, R25 + 6, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("signpost", 66, R25 + 13, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("mascot_statue", 18, 11, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
    addProp("maple_tree", 10, 16, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("pinecone_spot", 5, 11, 1, 1, false);
    addProp("river_stone_monument", 42, 17, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
    addProp("cosmos_bed", 53, 17, 2, 1, false);
    addProp("hero_statue", 70, 17, 2, 2, true, { top: 20, left: 10, right: 10, bottom: 4 });
    addProp("book_return_box", 81, 9, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });
    addProp("peace_bell", 10, R15 + 3, 2, 2, true, { top: 20, left: 8, right: 8, bottom: 4 });
    addProp("dandelion_patch", 16, R15 + 17, 2, 1, false);
    addProp("compass_rose", 46, R15 + 15, 2, 1, false);
    addProp("security_lamp", 38, R15 + 12, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
    addProp("school_entrance_mat", 77, R15 + 7, 1, 1, false);
    addProp("weathervane_tower", 82, R15 + 5, 1, 2, true, { top: 28, left: 10, right: 10, bottom: 4 });
    addProp("sakura_tree", 70, R15 + 4, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("sweet_potato_patch", 86, R15 + 10, 2, 1, false);
    addProp("time_capsule_monument", 18, R25 + 12, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
    addProp("fire_hydrant", 13, R25 + 6, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("garbage_sign", 6, R25 + 8, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("herb_pot", 24, R25 + 5, 1, 1, false);
    addProp("persimmon_tree", 11, R25 + 12, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
    addProp("shopping_mascot_statue", 43, R25 + 13, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
    addProp("shopping_lantern", 51, R25 + 7, 1, 2, true, { top: 48, left: 12, right: 12, bottom: 4 });
    addProp("welcome_arch_monument", 77, R25 + 4, 3, 2, false);
    addProp("tactile_paving", 79, R25 + 17, 2, 1, false);
    addProp("public_phone", 85, R25 + 14, 1, 2, true, { top: 30, left: 8, right: 8, bottom: 4 });
    addProp("bicycle_rack", 88, R25 + 8, 2, 1, true, { top: 14, left: 4, right: 4, bottom: 4 });
    fillRect3(tiles, 59, R25 + 5, 4, 4, "stone_trim");
    addProp("building_supermarket", 59, R25 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
    addProp("super_ecobag_stand", 59, R25 + 5, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });
    addProp("super_recycle_tray", 62, R25 + 5, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });
    addProp("town_delivery_truck", 33, R25 + 6, 2, 2, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("home_entrance_mat", 6, R25 + 4, 2, 1, false);
    addProp("town_garbage_truck", 3, R25 + 8, 2, 2, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("town_laundry_line", 25, R25 + 2, 2, 1, true, { top: 14, left: 6, right: 6, bottom: 4 });
    addProp("town_home_extinguisher", 10, R25 + 3, 1, 1, true, { top: 16, left: 12, right: 12, bottom: 4 });
    addProp("town_disaster_board", 17, R25 + 3, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("town_house_nameplate", 9, R25 + 14, 1, 1, false);
    addProp("town_solar_panel", 19, R25 + 12, 1, 1, false);
    addProp("town_manhole", 15, R25 + 8, 1, 1, false);
    addProp("town_rain_drain", 13, R25 + 10, 1, 1, false);
    addProp("town_rice_field", 3, R25 + 15, 3, 2, false);
    addProp("town_crosswalk_button", 73, R25 + 10, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("town_wheelchair_ramp", 74, R25 + 15, 2, 1, false);
    addProp("town_braille_guide", 83, R25 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("town_aed", 78, R25 + 13, 1, 1, false);
    addProp("town_utility_pole", 34, R15 + 12, 1, 2, true, { top: 52, left: 14, right: 14, bottom: 4 });
    addProp("town_disaster_speaker", 57, R15 + 6, 1, 2, true, { top: 52, left: 14, right: 14, bottom: 4 });
    addProp("town_public_restroom", 36, R15 + 16, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("town_park_water_fountain", 12, R15 + 12, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("town_park_sandbox", 5, R15 + 15, 2, 2, false);
    addProp("town_park_fallen_leaves", 20, R15 + 17, 2, 1, false);
    addProp("town_river_gauge", 49, 13, 1, 1, true, { top: 16, left: 12, right: 12, bottom: 4 });
    addProp("town_river_sluice", 57, 12, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("town_river_waterplant", 35, 13, 2, 1, false);
    addProp("town_shrine_festival", 24, 5, 2, 2, true, { top: 14, left: 6, right: 6, bottom: 4 });
    addProp("culture_shrine_torii", 22, 2, 2, 2, true, { top: 16, left: 8, right: 8, bottom: 4 });
    addProp("nature_cicada_shell", 13, 5, 1, 1, false);
    addProp("nature_mantis_egg", 5, 8, 1, 1, false);
    addProp("nature_spider_web", 17, 7, 1, 1, false);
    addProp("nature_tree_rings", 24, 17, 1, 1, false);
    addProp("wonders_frost", 6, 20, 1, 1, false);
    addProp("nature_tsukushi", 39, 17, 1, 1, false);
    addProp("wonders_rainbow", 50, 14, 1, 1, false);
    addProp("wonders_clouds", 42, 4, 1, 1, false);
    addProp("nature_morning_dew", 56, 4, 1, 1, false);
    addProp("nature_bird_feather", 37, 19, 1, 1, false);
    addProp("library_sort_desk", 79, 10, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
    addProp("culture_hall_board", 86, 15, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
    addProp("culture_old_photo_board", 67, 11, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
    addProp("culture_temple_bell", 89, 12, 2, 2, true, { top: 16, left: 8, right: 8, bottom: 4 });
    addProp("equip_bollard", 28, R15 + 12, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
    addProp("equip_storm_grate", 16, R15 + 20, 1, 1, false);
    addProp("culture_park_clock", 18, R15 + 4, 1, 2, true, { top: 34, left: 10, right: 10, bottom: 4 });
    addProp("nature_earthworm", 12, R15 + 18, 1, 1, false);
    addProp("nature_butterfly_pupa", 10, R15 + 8, 1, 1, false);
    addProp("nature_frog_eggs", 21, R15 + 10, 1, 1, false);
    addProp("wonders_windmill", 7, R15 + 5, 1, 1, false);
    addProp("equip_transformer", 34, R15 + 6, 1, 2, true, { top: 44, left: 12, right: 12, bottom: 4 });
    addProp("equip_hydrant_sign", 59, R15 + 17, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("equip_evac_sign", 54, R15 + 18, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("equip_guide_map", 42, R15 + 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("wonders_puddle", 42, R15 + 10, 1, 1, false);
    addProp("culture_festival_board", 40, R15 + 4, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("culture_election_board", 50, R15 + 4, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("equip_rainwater_tank", 71, R15 + 7, 1, 2, true, { top: 36, left: 10, right: 10, bottom: 4 });
    addProp("equip_gutter", 17, R25 + 9, 1, 1, false);
    addProp("equip_road_white_line", 18, R25 + 11, 1, 1, false);
    addProp("equip_water_meter", 9, R25 + 5, 1, 1, false);
    addProp("culture_patrol_car", 26, R25 + 8, 2, 2, true, { top: 14, left: 4, right: 4, bottom: 4 });
    addProp("shop_coin_laundry", 14, R25 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("nature_cucumber", 8, R25 + 17, 1, 1, false);
    fillRect3(tiles, 33, R25 + 16, 28, 4, "stone_trim");
    addProp("shop_florist", 34, R25 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_cleaning", 38, R25 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_shoes", 42, R25 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_barber", 49, R25 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_wagashi", 53, R25 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_clock", 57, R25 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_post_sorting", 34, R25 + 13, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_repair", 38, R25 + 12, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_pharmacy", 33, R25 + 2, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_recycle", 52, R25 + 13, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_petshop", 60, R25 + 13, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("equip_guardrail", 69, R25 + 11, 2, 1, true, { top: 14, left: 4, right: 4, bottom: 4 });
    addProp("equip_road_sign_stop", 67, R25 + 8, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("equip_stop_line", 73, R25 + 9, 1, 1, false);
    addProp("equip_bus_bench", 73, R25 + 5, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("equip_road_reflector", 66, R25 + 10, 1, 1, false);
    addProp("equip_acoustic_signal", 75, R25 + 10, 1, 2, true, { top: 52, left: 12, right: 12, bottom: 4 });
    addProp("culture_ambulance", 91, R25 + 2, 2, 2, true, { top: 14, left: 4, right: 4, bottom: 4 });
    addProp("shop_bikeshop", 90, R25 + 8, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_bank", 89, R25 + 12, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_bento", 67, R25 + 15, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_gas_station", 72, R25 + 2, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("shop_auto_repair", 65, R25 + 2, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
    addProp("v14_forest_tree_plate", 19, 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_forest_wildlife_sign", 13, 18, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_forest_water_spring", 5, 14, 2, 1, false);
    addProp("v14_forest_trail_marker", 23, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_lifebuoy_box", 51, 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_river_fish_board", 35, 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_river_cleanup_sign", 59, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_river_stepping_stones", 39, 6, 2, 1, false);
    addProp("v14_reading_lamp_bench", 73, 16, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_braille_book_guide", 72, 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_library_flower_clock", 83, 8, 2, 1, false);
    addProp("v14_umbrella_lock_stand", 81, 7, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_birdbath", 17, R15 + 3, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_insect_hotel", 25, R15 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_park_exercise_bar", 19, R15 + 14, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_park_compost", 12, R15 + 5, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
    addProp("v14_eco_station", 52, R15 + 5, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_plaza_seasonal_bed", 40, R15 + 14, 2, 1, false);
    addProp("v14_drinking_tap_plaza", 56, R15 + 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_dog_manner_sign", 35, R15 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_rain_gauge", 69, R15 + 7, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("v14_insect_obs_corner", 84, R15 + 7, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_crossing_flag_box", 76, R15 + 21, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("v14_school_footwash", 72, R15 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_kodomo_110", 19, R25 + 3, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_newspaper_box", 4, R25 + 3, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_milk_box", 4, R25 + 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_gas_meter", 25, R25 + 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_shopping_map", 42, R25 + 1, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_milk_carton_box", 58, R25 + 5, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v14_wooden_bench_rest", 42, R25 + 8, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_point_card_board", 50, R25 + 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_station_coin_locker", 84, R25 + 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_station_taxi_stand", 69, R25 + 13, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v14_station_evac_map", 80, R25 + 3, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v14_station_curved_mirror", 76, R25 + 3, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("v15_forest_squirrel", 27, 7, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_forest_woodpecker", 16, 4, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_forest_moss_fern", 20, 20, 1, 1, false);
    addProp("v15_forest_thinning_sign", 28, 12, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v15_river_grasshopper", 53, 20, 1, 1, false);
    addProp("v15_river_reed_filter", 61, 18, 2, 1, false);
    addProp("v15_river_ferry_sign", 43, 21, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v15_library_bookmobile", 69, 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_library_telescope", 86, 4, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_library_local_archive", 70, 20, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
    addProp("v15_library_pressed_flower", 84, 20, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_park_kingfisher", 24, R15 + 3, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_park_kamado_bench", 25, R15 + 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_park_green_curtain", 5, R15 + 7, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_plaza_permeable_paving", 37, R15 + 3, 2, 1, false);
    addProp("v15_plaza_solar_light", 60, R15 + 3, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
    addProp("v15_plaza_fire_hose_box", 39, R15 + 20, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
    addProp("v15_school_gourd_trellis", 68, R15 + 14, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_school_line_marker", 82, R15 + 19, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_school_flagpole", 80, R15 + 10, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_school_rabbit_hutch", 89, R15 + 4, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_res_ev_charger", 21, R25 + 18, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_res_delivery_locker", 11, R25 + 19, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
    addProp("v15_res_green_hedge", 27, R25 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_shop_tofu", 53, R25 + 1, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_shop_dagashi", 46, R25 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_shop_electronics", 57, R25 + 20, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_station_info_kiosk", 69, R25 + 1, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_station_disaster_shed", 91, R25 + 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    addProp("v15_station_ticket_gate", 88, R25 + 16, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
    return {
      cols: MAP_COLS,
      rows: MAP_ROWS,
      tiles,
      solidTiles,
      props
    };
  }

  // src/engine/camera.ts
  var Camera = class {
    x = 0;
    y = 0;
    viewW = 1280;
    viewH = 720;
    worldW = WORLD_WIDTH;
    worldH = WORLD_HEIGHT;
    setWorldSize(w, h) {
      this.worldW = w;
      this.worldH = h;
      this.clamp();
    }
    resize(w, h) {
      this.viewW = Math.max(320, w);
      this.viewH = Math.max(240, h);
      this.clamp();
    }
    snapTo(targetX, targetY) {
      this.x = targetX - this.viewW / 2;
      this.y = targetY - this.viewH / 2;
      this.clamp();
    }
    follow(targetX, targetY, dt) {
      const goalX = targetX - this.viewW / 2;
      const goalY = targetY - this.viewH / 2;
      const t = 1 - Math.exp(-8.5 * dt);
      this.x += (goalX - this.x) * t;
      this.y += (goalY - this.y) * t;
      this.clamp();
    }
    clamp() {
      if (this.worldW <= this.viewW) {
        this.x = (this.worldW - this.viewW) / 2;
      } else {
        const maxX = this.worldW - this.viewW;
        this.x = Math.max(0, Math.min(maxX, this.x));
      }
      if (this.worldH <= this.viewH) {
        this.y = (this.worldH - this.viewH) / 2;
      } else {
        const maxY = this.worldH - this.viewH;
        this.y = Math.max(0, Math.min(maxY, this.y));
      }
    }
  };

  // src/engine/collision.ts
  function buildPropColliders(props) {
    const colliders = [];
    for (const p of props) {
      if (!p.solid) continue;
      const inset = p.colliderInset ?? {};
      const left = inset.left ?? 4;
      const right = inset.right ?? 4;
      const top = inset.top ?? 8;
      const bottom = inset.bottom ?? 4;
      const x = p.tx * TILE_SIZE + left;
      const y = p.ty * TILE_SIZE + top;
      const w = Math.max(8, p.wTiles * TILE_SIZE - left - right);
      const h = Math.max(8, p.hTiles * TILE_SIZE - top - bottom);
      colliders.push({ x, y, w, h });
    }
    return colliders;
  }
  function isBoxBlocked(cx, cy, halfW, halfH, map, colliders) {
    const minX = cx - halfW;
    const maxX = cx + halfW;
    const minY = cy - halfH;
    const maxY = cy + halfH;
    if (minX < TILE_SIZE * 0.6 || maxX > (map.cols - 0.6) * TILE_SIZE) return true;
    if (minY < TILE_SIZE * 0.8 || maxY > (map.rows - 0.8) * TILE_SIZE) return true;
    const tx0 = Math.max(0, Math.floor(minX / TILE_SIZE));
    const tx1 = Math.min(map.cols - 1, Math.floor(maxX / TILE_SIZE));
    const ty0 = Math.max(0, Math.floor(minY / TILE_SIZE));
    const ty1 = Math.min(map.rows - 1, Math.floor(maxY / TILE_SIZE));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (map.solidTiles[ty][tx]) return true;
      }
    }
    for (const c of colliders) {
      if (maxX > c.x && minX < c.x + c.w && maxY > c.y && minY < c.y + c.h) {
        return true;
      }
    }
    return false;
  }
  function moveWithCollision(x, y, dx, dy, map, colliders) {
    const halfW = 14;
    const halfH = 10;
    const footOffset = -6;
    let nx = x;
    let ny = y;
    if (dx !== 0) {
      if (!isBoxBlocked(nx + dx, ny + footOffset, halfW, halfH, map, colliders)) {
        nx += dx;
      }
    }
    if (dy !== 0) {
      if (!isBoxBlocked(nx, ny + dy + footOffset, halfW, halfH, map, colliders)) {
        ny += dy;
      }
    }
    return { x: nx, y: ny };
  }

  // src/engine/propImages.ts
  var PROP_PNG_KEYS = [
    "acorn_tree",
    "bench",
    "bicycle_rack",
    "bigtree",
    "birdhouse",
    "book_kiosk",
    "book_return_box",
    "building_fire_station",
    "building_library",
    "building_police_box",
    "building_school",
    "building_station",
    "building_supermarket",
    "bulletin",
    "bus_stop",
    "clock_tower",
    "compass_rose",
    "fire_hydrant",
    "fire_truck",
    "flowerbed",
    "fountain",
    "ginkgo_tree",
    "hedge",
    "hero_statue",
    "history_stone",
    "horizontal_bar",
    "house_amber",
    "house_blue",
    "house_green",
    "house_red",
    "hydrangea",
    "lamp",
    "mailbox",
    "maple_tree",
    "mascot_statue",
    "mirror",
    "peace_bell",
    "persimmon_tree",
    "public_phone",
    "recycling",
    "river_stone_monument",
    "sakura_tree",
    "security_lamp",
    "shop_bakery",
    "shop_books",
    "shop_sweets",
    "shop_veggie",
    "shopping_lantern",
    "shopping_mascot_statue",
    "signpost",
    "slide",
    "soccer_goal",
    "stall_crepe",
    "stump",
    "sundial",
    "sunflower_bed",
    "swing",
    "time_capsule_monument",
    "timetable_board",
    "town_aed",
    "town_bus",
    "town_delivery_truck",
    "town_disaster_board",
    "town_disaster_speaker",
    "town_garbage_truck",
    "town_map_board",
    "town_park_sandbox",
    "town_park_water_fountain",
    "town_public_restroom",
    "town_rice_field",
    "town_river_gauge",
    "town_river_sluice",
    "town_shrine_festival",
    "town_statue",
    "town_utility_pole",
    "train_car",
    "tree_oak",
    "tree_pine",
    "tree_round",
    "veggie_crates",
    "vending",
    "weather_box",
    "weathervane_tower",
    "welcome_arch_monument",
    "willow_tree"
  ];
  function loadPropImages() {
    const map = {};
    for (const key of PROP_PNG_KEYS) {
      const img = new Image();
      img.src = `assets/props/${key}.png`;
      map[key] = img;
    }
    return map;
  }
  var FLAT_CONTAIN_TYPES = /* @__PURE__ */ new Set([
    "compass_rose",
    "town_park_sandbox",
    "town_rice_field",
    "flowerbed",
    "sunflower_bed",
    "hedge"
  ]);
  var WIDTH_FIT_TYPES = /* @__PURE__ */ new Set([
    "building_school",
    "building_library",
    "building_station",
    "building_fire_station",
    "building_police_box",
    "building_supermarket",
    "town_public_restroom",
    "town_shrine_festival",
    "house_red",
    "house_blue",
    "house_green",
    "house_amber",
    "shop_bakery",
    "shop_books",
    "shop_sweets",
    "shop_veggie",
    "fountain",
    "welcome_arch_monument",
    "stall_crepe",
    "bus_stop",
    "train_car",
    "town_bus",
    "fire_truck",
    "town_delivery_truck",
    "town_garbage_truck",
    "town_river_sluice",
    "swing",
    "slide",
    "soccer_goal",
    "bicycle_rack",
    "recycling",
    "veggie_crates",
    "bench",
    "bulletin",
    "town_map_board",
    "timetable_board",
    "town_disaster_board",
    "horizontal_bar"
  ]);
  function computePropDrawRect(type, px3, py, pw, ph, imgW, imgH) {
    const aspect = imgW / Math.max(1, imgH);
    if (FLAT_CONTAIN_TYPES.has(type)) {
      if (type === "compass_rose") {
        const size = Math.min(pw * 0.78, ph * 1.42);
        return {
          x: px3 + (pw - size) / 2,
          y: py + (ph - size) / 2,
          w: size,
          h: size,
          drawShadow: false,
          shadowRx: 0,
          shadowRy: 0
        };
      }
      const pad = type === "hedge" ? 0.98 : 0.94;
      const scale = Math.min(pw * pad / imgW, ph * pad / imgH);
      const w2 = imgW * scale;
      const h2 = imgH * scale;
      return {
        x: px3 + (pw - w2) / 2,
        y: py + (ph - h2) / 2,
        w: w2,
        h: h2,
        drawShadow: false,
        shadowRx: 0,
        shadowRy: 0
      };
    }
    if (WIDTH_FIT_TYPES.has(type)) {
      let w2 = pw * 0.98;
      let h2 = w2 / aspect;
      const maxH = type === "building_school" || type === "building_station" ? ph * 1.42 : type.startsWith("building_") || type.startsWith("house_") || type.startsWith("shop_") ? ph * 1.3 : ph * 1.25;
      if (h2 > maxH) {
        h2 = maxH;
        w2 = h2 * aspect;
      }
      const bottomPad = type === "fountain" ? 8 : 2;
      return {
        x: px3 + (pw - w2) / 2,
        y: py + ph - h2 - bottomPad,
        w: w2,
        h: h2,
        drawShadow: true,
        shadowRx: Math.min(w2 * 0.46, pw * 0.48),
        shadowRy: Math.max(6, ph * 0.08)
      };
    }
    let heightFactor = 1.14;
    let maxWidthFactor = 1.25;
    if (type === "bigtree") {
      heightFactor = 1.28;
      maxWidthFactor = 1.38;
    } else if (type.endsWith("_tree")) {
      heightFactor = 1.16;
      maxWidthFactor = 1.22;
    } else if (type === "clock_tower" || type === "town_utility_pole" || type === "town_disaster_speaker") {
      heightFactor = 1.24;
      maxWidthFactor = 1.05;
    } else if (type === "lamp" || type === "security_lamp" || type === "shopping_lantern") {
      heightFactor = 1.08;
      maxWidthFactor = 0.95;
    }
    let h = ph * heightFactor;
    let w = h * aspect;
    if (w > pw * maxWidthFactor) {
      w = pw * maxWidthFactor;
      h = w / aspect;
    }
    return {
      x: px3 + (pw - w) / 2,
      y: py + ph - h - 2,
      w,
      h,
      drawShadow: true,
      shadowRx: Math.min(w * 0.42, pw * 0.42),
      shadowRy: Math.max(5, Math.min(12, ph * 0.09))
    };
  }

  // src/engine/renderer.ts
  var SPRITE_TARGET_HEIGHT = 72;
  var MEADOW_TILES = /* @__PURE__ */ new Set(["grass", "grass_flower", "clover", "forest_floor"]);
  var SOFT_PATH_TILES = /* @__PURE__ */ new Set(["dirt_path", "sand", "school_ground", "residential_road", "stone_trim"]);
  function tileHash(tx, ty) {
    let h = tx * 374761393 + ty * 668265263 | 0;
    h = Math.imul(h ^ h >>> 13, 1274126177);
    return (h ^ h >>> 16) >>> 0;
  }
  function drawTerrainEdgeTransitions(ctx2, map, startRow, endRow, startCol, endCol, elapsedSec2) {
    const tileAt = (tx, ty) => {
      if (tx < 0 || tx >= map.cols || ty < 0 || ty >= map.rows) return null;
      return map.tiles[ty][tx];
    };
    for (let ty = startRow; ty <= endRow; ty++) {
      for (let tx = startCol; tx <= endCol; tx++) {
        const kind = map.tiles[ty][tx];
        const x = tx * TILE_SIZE;
        const y = ty * TILE_SIZE;
        if (SOFT_PATH_TILES.has(kind)) {
          const drawGrassEdge = (side, ntx, nty) => {
            const neighbor = tileAt(ntx, nty);
            if (!neighbor || !MEADOW_TILES.has(neighbor)) return;
            const dark = neighbor === "forest_floor" || (neighbor === "clover" || neighbor === "grass_flower") && ntx < 32 && nty < 24;
            ctx2.fillStyle = dark ? "#639e52" : "#85cb67";
            ctx2.strokeStyle = dark ? "rgba(58, 104, 46, 0.38)" : "rgba(84, 152, 60, 0.34)";
            ctx2.lineWidth = 1.2;
            for (let i = 0; i < 4; i++) {
              const off = 6 + i * 12;
              const r = 4.5 + (tx + ty + i) % 2 * 1.4;
              ctx2.beginPath();
              if (side === "n") ctx2.arc(x + off, y, r, 0, Math.PI);
              else if (side === "s") ctx2.arc(x + off, y + TILE_SIZE, r, Math.PI, Math.PI * 2);
              else if (side === "w") ctx2.arc(x, y + off, r, -Math.PI / 2, Math.PI / 2);
              else ctx2.arc(x + TILE_SIZE, y + off, r, Math.PI / 2, Math.PI * 1.5);
              ctx2.fill();
              ctx2.stroke();
            }
          };
          drawGrassEdge("n", tx, ty - 1);
          drawGrassEdge("s", tx, ty + 1);
          drawGrassEdge("w", tx - 1, ty);
          drawGrassEdge("e", tx + 1, ty);
        }
        if (kind === "stone_plaza" || kind === "stone_trim") {
          const isSoft = (n) => n !== null && n !== "stone_plaza" && n !== "stone_trim" && n !== "arcade_floor" && n !== "water";
          ctx2.fillStyle = "rgba(130, 112, 92, 0.20)";
          if (isSoft(tileAt(tx, ty + 1))) ctx2.fillRect(x, y + TILE_SIZE - 4, TILE_SIZE, 4);
          if (isSoft(tileAt(tx + 1, ty))) ctx2.fillRect(x + TILE_SIZE - 3, y, 3, TILE_SIZE);
          ctx2.fillStyle = "rgba(255, 252, 244, 0.32)";
          if (isSoft(tileAt(tx, ty - 1))) ctx2.fillRect(x, y, TILE_SIZE, 3);
        }
        if (kind === "water") {
          const wave = Math.sin(elapsedSec2 * 2.2 + tx * 0.7 + ty * 0.5) * 1.4;
          const nTop = tileAt(tx, ty - 1);
          const nBot = tileAt(tx, ty + 1);
          const nLeft = tileAt(tx - 1, ty);
          const nRight = tileAt(tx + 1, ty);
          if (nTop && nTop !== "water" && nTop !== "bridge") {
            ctx2.fillStyle = "rgba(42, 96, 128, 0.24)";
            ctx2.fillRect(x, y, TILE_SIZE, 7);
            ctx2.strokeStyle = "rgba(235, 251, 255, 0.72)";
            ctx2.lineWidth = 2;
            ctx2.beginPath();
            ctx2.moveTo(x + 3, y + 6 + wave);
            ctx2.quadraticCurveTo(x + 24, y + 4 - wave, x + TILE_SIZE - 3, y + 6 + wave);
            ctx2.stroke();
          }
          if (nBot && nBot !== "water" && nBot !== "bridge") {
            ctx2.strokeStyle = "rgba(235, 251, 255, 0.65)";
            ctx2.lineWidth = 2;
            ctx2.beginPath();
            ctx2.moveTo(x + 3, y + TILE_SIZE - 5 - wave);
            ctx2.quadraticCurveTo(x + 24, y + TILE_SIZE - 7 + wave, x + TILE_SIZE - 3, y + TILE_SIZE - 5 - wave);
            ctx2.stroke();
          }
          if (nLeft && nLeft !== "water" && nLeft !== "bridge") {
            ctx2.fillStyle = "rgba(42, 96, 128, 0.18)";
            ctx2.fillRect(x, y, 5, TILE_SIZE);
          }
          if (nRight && nRight !== "water" && nRight !== "bridge") {
            ctx2.fillStyle = "rgba(42, 96, 128, 0.18)";
            ctx2.fillRect(x + TILE_SIZE - 5, y, 5, TILE_SIZE);
          }
        }
      }
    }
  }
  var SCHOOL_ROOM_LABELS = [
    { label: "1・2ねんせいの きょうしつ", tx: 6.5, ty: 1.5 },
    { label: "りかしつ・せいかつかしつ", tx: 17.5, ty: 1.5 },
    { label: "おんがくしつ", tx: 28.5, ty: 1.5 },
    { label: "としょコーナー", tx: 7.5, ty: 15.5 },
    { label: "しょうこうぐち（でいりぐち）", tx: 17.5, ty: 15.5 },
    { label: "ほけんしつ", tx: 27.5, ty: 15.5 }
  ];
  var HOME_ROOM_LABELS = [
    { label: "🍲 だいどころ・ダイニング", tx: 8, ty: 1.5 },
    { label: "🛁 せんめんじょ・おふろ・せんたく", tx: 20.5, ty: 1.5 },
    { label: "🛋️ リビング・おそうじ", tx: 6, ty: 12.5 },
    { label: "🏠 げんかん（でいりぐち）", tx: 13.5, ty: 12.5 },
    { label: "🛏️ こどもべや・しんしつ", tx: 21, ty: 12.5 }
  ];
  function drawWorld(ctx2, cam, map, mapId, portals, assets, charImages2, characters, townspeople, discoveries, discovered, nearby, particles2, speechBubble2, elapsedSec2, timeMinutes, propImages2 = {}, weather = "sunny", season = "spring") {
    const startCol = Math.max(0, Math.floor(cam.x / TILE_SIZE) - 1);
    const endCol = Math.min(map.cols - 1, Math.ceil((cam.x + cam.viewW) / TILE_SIZE) + 1);
    const startRow = Math.max(0, Math.floor(cam.y / TILE_SIZE) - 1);
    const endRow = Math.min(map.rows - 1, Math.ceil((cam.y + cam.viewH) / TILE_SIZE) + 1);
    if (mapId === "school_inside" || mapId === "home_inside") {
      ctx2.fillStyle = mapId === "home_inside" ? "#3d352e" : "#334155";
      ctx2.fillRect(0, 0, cam.viewW, cam.viewH);
    }
    ctx2.save();
    ctx2.translate(-Math.round(cam.x), -Math.round(cam.y));
    ctx2.imageSmoothingEnabled = true;
    ctx2.imageSmoothingQuality = "high";
    const waterFrame = Math.floor(elapsedSec2 * 2.4) % 4;
    for (let ty = startRow; ty <= endRow; ty++) {
      for (let tx = startCol; tx <= endCol; tx++) {
        const kind = map.tiles[ty][tx];
        const variants = assets.tiles[kind];
        if (!variants || variants.length === 0) continue;
        let variantIdx = 0;
        if (kind === "water") {
          variantIdx = (waterFrame + (tx + ty) % variants.length) % variants.length;
        } else if ((kind === "clover" || kind === "grass_flower") && variants.length >= 6) {
          const isForest = mapId === "town" && tx < 32 && ty < 24;
          variantIdx = (isForest ? 3 : 0) + tileHash(tx, ty) % 3;
        } else if (variants.length > 1) {
          variantIdx = tileHash(tx, ty) % variants.length;
        }
        ctx2.drawImage(
          variants[variantIdx],
          tx * TILE_SIZE,
          ty * TILE_SIZE,
          TILE_SIZE,
          TILE_SIZE
        );
      }
    }
    if (mapId === "town") {
      drawTerrainEdgeTransitions(ctx2, map, startRow, endRow, startCol, endCol, elapsedSec2);
    }
    if (mapId === "town") {
      const rx = 19 * TILE_SIZE + 24;
      const ry = (24 + 8) * TILE_SIZE + 28;
      const p1 = elapsedSec2 * 0.65 % 1;
      const p2 = (elapsedSec2 * 0.65 + 0.5) % 1;
      ctx2.strokeStyle = `rgba(255,255,255,${(1 - p1) * 0.55})`;
      ctx2.lineWidth = 2;
      ctx2.beginPath();
      ctx2.ellipse(rx, ry, 6 + p1 * 22, 4 + p1 * 13, 0, 0, Math.PI * 2);
      ctx2.stroke();
      ctx2.strokeStyle = `rgba(255,255,255,${(1 - p2) * 0.55})`;
      ctx2.beginPath();
      ctx2.ellipse(rx, ry, 6 + p2 * 22, 4 + p2 * 13, 0, 0, Math.PI * 2);
      ctx2.stroke();
    }
    if (mapId === "school_inside" || mapId === "home_inside") {
      const roomList = mapId === "school_inside" ? SCHOOL_ROOM_LABELS : HOME_ROOM_LABELS;
      ctx2.save();
      ctx2.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      for (const room of roomList) {
        const rx = room.tx * TILE_SIZE + 24;
        const ry = room.ty * TILE_SIZE + 22;
        const tw = ctx2.measureText(room.label).width + 20;
        ctx2.fillStyle = "rgba(255, 251, 235, 0.94)";
        ctx2.strokeStyle = mapId === "home_inside" ? "#e06470" : "#d97706";
        ctx2.lineWidth = 2;
        roundRect(ctx2, rx - tw / 2, ry - 11, tw, 22, 8);
        ctx2.fill();
        ctx2.stroke();
        ctx2.fillStyle = "#451a03";
        ctx2.fillText(room.label, rx, ry);
      }
      ctx2.restore();
    }
    for (const portal of portals) {
      if (portal.fromMap !== mapId) continue;
      const px3 = portal.tx * TILE_SIZE + 24;
      const py = portal.ty * TILE_SIZE + 24;
      const pulse = 0.7 + Math.sin(elapsedSec2 * 4) * 0.3;
      ctx2.save();
      ctx2.strokeStyle = `rgba(245, 158, 11, ${0.85 * pulse})`;
      ctx2.lineWidth = 3;
      ctx2.beginPath();
      ctx2.ellipse(px3, py + 4, 24 + pulse * 4, 12 + pulse * 2, 0, 0, Math.PI * 2);
      ctx2.stroke();
      const tag = portal.toMap === "school_inside" ? "🏫 がっこうに はいる" : portal.toMap === "home_inside" ? "🏠 じぶんの いえに はいる" : "🚪 そとへ でる";
      ctx2.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
      const tw = ctx2.measureText(tag).width + 16;
      ctx2.fillStyle = "rgba(255, 247, 237, 0.95)";
      ctx2.strokeStyle = portal.toMap === "home_inside" ? "#e06470" : "#ea580c";
      ctx2.lineWidth = 2;
      roundRect(ctx2, px3 - tw / 2, py - 28 - pulse * 3, tw, 22, 11);
      ctx2.fill();
      ctx2.stroke();
      ctx2.fillStyle = "#9a3412";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillText(tag, px3, py - 17 - pulse * 3);
      ctx2.restore();
    }
    if (nearby) {
      const pulse = 0.75 + Math.sin(elapsedSec2 * 5) * 0.25;
      let hx = 0;
      let hy = 0;
      if (nearby.kind === "discovery") {
        hx = nearby.discovery.tx * TILE_SIZE + 24;
        hy = nearby.discovery.ty * TILE_SIZE + 28;
      } else if (nearby.kind === "townsperson") {
        hx = nearby.townsperson.tx * TILE_SIZE + 24;
        hy = nearby.townsperson.ty * TILE_SIZE + 24;
      } else if (nearby.kind === "portal") {
        hx = nearby.portal.tx * TILE_SIZE + 24;
        hy = nearby.portal.ty * TILE_SIZE + 26;
      } else {
        const npc = characters.find((c) => c.id === nearby.characterId);
        if (npc) {
          hx = npc.x;
          hy = npc.y;
        }
      }
      ctx2.save();
      ctx2.strokeStyle = nearby.kind === "discovery" && nearby.isNew ? `rgba(255, 196, 48, ${0.75 * pulse})` : nearby.kind === "portal" ? `rgba(234, 88, 12, ${0.85 * pulse})` : nearby.kind === "townsperson" && (nearby.townsperson.opensBakery || nearby.townsperson.opensMinigame) ? `rgba(240, 138, 36, ${0.8 * pulse})` : `rgba(120, 210, 255, ${0.65 * pulse})`;
      ctx2.lineWidth = 3;
      ctx2.beginPath();
      ctx2.ellipse(hx, hy, 22 + pulse * 4, 12 + pulse * 2, 0, 0, Math.PI * 2);
      ctx2.stroke();
      ctx2.restore();
    }
    const drawables = [];
    const hiddenPropByPos = /* @__PURE__ */ new Set();
    for (const d of discoveries) {
      if (!isDiscoveryActiveNow(d, season, weather)) {
        hiddenPropByPos.add(`${d.propType}:${d.tx},${d.ty}`);
      }
    }
    const lampLights = [];
    for (const prop of map.props) {
      const px3 = prop.tx * TILE_SIZE;
      const py = prop.ty * TILE_SIZE;
      const pw = prop.wTiles * TILE_SIZE;
      const ph = prop.hTiles * TILE_SIZE;
      if (px3 + pw < cam.x - 112 || px3 > cam.x + cam.viewW + 112 || py + ph < cam.y - 112 || py > cam.y + cam.viewH + 112) {
        continue;
      }
      if (prop.solid === false && hiddenPropByPos.has(`${prop.type}:${prop.tx},${prop.ty}`)) {
        continue;
      }
      if (prop.type === "lamp" || prop.type === "security_lamp" || prop.type === "shopping_lantern") {
        lampLights.push({
          x: px3 + pw * 0.5,
          y: py + ph * 0.25,
          color: prop.type === "shopping_lantern" ? "rgba(255, 180, 90, 0.55)" : "rgba(255, 232, 145, 0.50)",
          r: prop.type === "shopping_lantern" ? 68 : 78
        });
      }
      const png = propImages2[prop.type];
      const hasPng = Boolean(png && png.complete && png.naturalWidth > 0);
      const sprite = assets.props[prop.type];
      if (!hasPng && !sprite) continue;
      const sortY = prop.solid === false ? py + 4 : py + ph - 4;
      const isHiRes = hasPng || (sprite ? sprite.width >= pw * 0.75 : true);
      drawables.push({
        sortY,
        draw: () => {
          ctx2.imageSmoothingEnabled = isHiRes;
          if (isHiRes) ctx2.imageSmoothingQuality = "high";
          if (hasPng && png) {
            const rect = computePropDrawRect(prop.type, px3, py, pw, ph, png.naturalWidth, png.naturalHeight);
            if (rect.drawShadow) {
              ctx2.fillStyle = "rgba(38, 30, 22, 0.20)";
              ctx2.beginPath();
              ctx2.ellipse(
                px3 + pw / 2,
                py + ph - 4,
                rect.shadowRx,
                rect.shadowRy,
                0,
                0,
                Math.PI * 2
              );
              ctx2.fill();
            }
            ctx2.drawImage(png, rect.x, rect.y, rect.w, rect.h);
          } else if (sprite) {
            ctx2.drawImage(sprite, px3, py, pw, ph);
          }
          if (prop.type === "fountain") {
            for (let i = 0; i < 7; i++) {
              const ang = elapsedSec2 * 2.2 + i * 0.9;
              const sx = px3 + pw * 0.5 + Math.cos(ang) * 26;
              const sy = py + ph * 0.42 + Math.sin(ang * 2) * 10 - Math.abs(Math.sin(elapsedSec2 * 4 + i)) * 10;
              ctx2.fillStyle = i % 2 === 0 ? "#ffffff" : "#bfefff";
              ctx2.beginPath();
              ctx2.arc(sx, sy, 2.4, 0, Math.PI * 2);
              ctx2.fill();
            }
          }
        }
      });
    }
    for (const d of discoveries) {
      if (!isDiscoveryActiveNow(d, season, weather)) continue;
      const wx = d.tx * TILE_SIZE + 24;
      const wy = d.ty * TILE_SIZE + 24;
      if (wx < cam.x - 64 || wx > cam.x + cam.viewW + 64 || wy < cam.y - 64 || wy > cam.y + cam.viewH + 64) {
        continue;
      }
      if (d.propType === "butterfly") {
        drawables.push({
          sortY: wy + 8,
          draw: () => {
            const bx = wx + Math.sin(elapsedSec2 * 2.2) * 18;
            const by = wy - 10 + Math.cos(elapsedSec2 * 3.1) * 7;
            const flap = Math.abs(Math.sin(elapsedSec2 * 12));
            ctx2.fillStyle = "rgba(0,0,0,0.16)";
            ctx2.beginPath();
            ctx2.ellipse(bx, wy + 8, 5, 2.5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#fffef0";
            ctx2.beginPath();
            ctx2.ellipse(bx - 4 * flap, by, 5 * flap + 1, 4, -0.3, 0, Math.PI * 2);
            ctx2.ellipse(bx + 4 * flap, by, 5 * flap + 1, 4, 0.3, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#333";
            ctx2.fillRect(bx - 1, by - 3, 2, 6);
          }
        });
      } else if (d.propType === "duck") {
        drawables.push({
          sortY: wy + 6,
          draw: () => {
            const dx = wx + Math.sin(elapsedSec2 * 0.9) * 20;
            const dy = wy + Math.cos(elapsedSec2 * 1.3) * 4;
            ctx2.fillStyle = "#8b5e3c";
            ctx2.beginPath();
            ctx2.ellipse(dx, dy, 11, 7, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#5c4028";
            ctx2.beginPath();
            ctx2.arc(dx + 8, dy - 6, 5, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#f59e0b";
            ctx2.fillRect(dx + 12, dy - 7, 4, 2);
            ctx2.fillStyle = "#facc15";
            ctx2.beginPath();
            ctx2.arc(dx - 16, dy + 3, 5, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.beginPath();
            ctx2.arc(dx - 13, dy - 2, 3.5, 0, Math.PI * 2);
            ctx2.fill();
          }
        });
      } else if (d.propType === "sparrow") {
        drawables.push({
          sortY: wy + 8,
          draw: () => {
            const hop = Math.abs(Math.sin(elapsedSec2 * 5)) * 5;
            const sx = wx + Math.sin(elapsedSec2 * 1.1) * 10;
            ctx2.fillStyle = "rgba(0,0,0,0.18)";
            ctx2.beginPath();
            ctx2.ellipse(sx, wy + 8, 6, 3, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#9c6b43";
            ctx2.beginPath();
            ctx2.ellipse(sx, wy + 3 - hop, 7, 5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#f5efe6";
            ctx2.beginPath();
            ctx2.arc(sx + 2, wy + 4 - hop, 3.5, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#222";
            ctx2.fillRect(sx + 4, wy + 1 - hop, 2, 2);
          }
        });
      } else if (d.propType === "cat") {
        drawables.push({
          sortY: wy + 10,
          draw: () => {
            ctx2.fillStyle = "rgba(0,0,0,0.18)";
            ctx2.beginPath();
            ctx2.ellipse(wx, wy + 9, 13, 5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#fff9f0";
            ctx2.beginPath();
            ctx2.ellipse(wx, wy + 3, 12, 8, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#e07a32";
            ctx2.beginPath();
            ctx2.arc(wx - 4, wy + 1, 4.5, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#33302e";
            ctx2.beginPath();
            ctx2.arc(wx + 4, wy + 4, 4, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#fff9f0";
            ctx2.beginPath();
            ctx2.arc(wx - 7, wy - 4, 6.5, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#e07a32";
            ctx2.beginPath();
            ctx2.moveTo(wx - 12, wy - 8);
            ctx2.lineTo(wx - 10, wy - 14);
            ctx2.lineTo(wx - 7, wy - 9);
            ctx2.fill();
            ctx2.fillStyle = "#33302e";
            ctx2.beginPath();
            ctx2.moveTo(wx - 5, wy - 9);
            ctx2.lineTo(wx - 3, wy - 14);
            ctx2.lineTo(wx - 1, wy - 8);
            ctx2.fill();
            ctx2.strokeStyle = "#e07a32";
            ctx2.lineWidth = 3;
            ctx2.lineCap = "round";
            ctx2.beginPath();
            ctx2.moveTo(wx + 11, wy + 3);
            ctx2.quadraticCurveTo(wx + 18, wy - 3 + Math.sin(elapsedSec2 * 2) * 3, wx + 15, wy - 8);
            ctx2.stroke();
          }
        });
      } else if (d.propType === "ladybug") {
        drawables.push({
          sortY: wy + 12,
          draw: () => {
            const lx = wx + Math.sin(elapsedSec2 * 1.4) * 4;
            const ly = wy - 14 + Math.cos(elapsedSec2 * 1.7) * 2;
            ctx2.fillStyle = "#e63946";
            ctx2.beginPath();
            ctx2.arc(lx, ly, 4.5, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#1d1d1d";
            ctx2.fillRect(lx - 2, ly - 5, 4, 2);
            ctx2.fillRect(lx - 2, ly - 1, 1.5, 1.5);
            ctx2.fillRect(lx + 1, ly, 1.5, 1.5);
          }
        });
      } else if (d.propType === "clover") {
        drawables.push({
          sortY: wy - 4,
          draw: () => {
            for (const [ox, oy] of [[-10, -4], [0, 4], [10, -2]]) {
              ctx2.fillStyle = "#3f9142";
              ctx2.beginPath();
              ctx2.arc(wx + ox, wy + oy, 4, 0, Math.PI * 2);
              ctx2.fill();
              ctx2.fillStyle = "#ffffff";
              ctx2.beginPath();
              ctx2.arc(wx + ox + 1, wy + oy - 3, 3, 0, Math.PI * 2);
              ctx2.fill();
            }
          }
        });
      } else if (d.propType === "stag_beetle") {
        drawables.push({
          sortY: wy + 12,
          draw: () => {
            const sx = wx + Math.sin(elapsedSec2 * 1.1) * 3;
            const sy = wy - 10 + Math.cos(elapsedSec2 * 1.4) * 2;
            ctx2.fillStyle = "#2d1e18";
            ctx2.beginPath();
            ctx2.ellipse(sx, sy, 5, 7, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#4a3126";
            ctx2.beginPath();
            ctx2.ellipse(sx - 1, sy - 1, 2, 4, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.strokeStyle = "#2d1e18";
            ctx2.lineWidth = 2;
            ctx2.beginPath();
            ctx2.moveTo(sx - 2, sy - 6);
            ctx2.quadraticCurveTo(sx - 6, sy - 12, sx - 1, sy - 14);
            ctx2.moveTo(sx + 2, sy - 6);
            ctx2.quadraticCurveTo(sx + 6, sy - 12, sx + 1, sy - 14);
            ctx2.stroke();
          }
        });
      } else if (d.propType === "fish") {
        drawables.push({
          sortY: wy + 4,
          draw: () => {
            for (let i = 0; i < 3; i++) {
              const fx = wx - 12 + i * 12 + Math.sin(elapsedSec2 * 1.9 + i * 1.4) * 14;
              const fy = wy - 16 + i * 6 + Math.cos(elapsedSec2 * 2.4 + i) * 3;
              ctx2.fillStyle = "#d9f2ff";
              ctx2.beginPath();
              ctx2.ellipse(fx, fy, 7, 3, 0, 0, Math.PI * 2);
              ctx2.fill();
              ctx2.fillStyle = "#5fa8d3";
              ctx2.beginPath();
              ctx2.moveTo(fx - 6, fy);
              ctx2.lineTo(fx - 11, fy - 3);
              ctx2.lineTo(fx - 11, fy + 3);
              ctx2.closePath();
              ctx2.fill();
            }
          }
        });
      } else if (d.propType === "water_strider") {
        drawables.push({
          sortY: wy + 4,
          draw: () => {
            const sx = wx + Math.sin(elapsedSec2 * 2.6) * 14;
            const sy = wy - 20 + Math.cos(elapsedSec2 * 1.8) * 5;
            ctx2.strokeStyle = "rgba(255,255,255,0.55)";
            ctx2.lineWidth = 1.5;
            ctx2.beginPath();
            ctx2.ellipse(sx, sy + 2, 10, 4, 0, 0, Math.PI * 2);
            ctx2.stroke();
            ctx2.strokeStyle = "#2c3e50";
            ctx2.lineWidth = 1.5;
            ctx2.beginPath();
            ctx2.moveTo(sx - 8, sy - 4);
            ctx2.lineTo(sx + 8, sy + 4);
            ctx2.moveTo(sx - 8, sy + 4);
            ctx2.lineTo(sx + 8, sy - 4);
            ctx2.stroke();
            ctx2.fillStyle = "#1f2937";
            ctx2.fillRect(sx - 4, sy - 1.5, 8, 3);
          }
        });
      } else if (d.propType === "dragonfly") {
        drawables.push({
          sortY: wy + 10,
          draw: () => {
            const dx = wx + Math.sin(elapsedSec2 * 2) * 22;
            const dy = wy - 16 + Math.cos(elapsedSec2 * 3.4) * 6;
            ctx2.fillStyle = "rgba(0,0,0,0.14)";
            ctx2.beginPath();
            ctx2.ellipse(dx, wy + 8, 6, 2.5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "rgba(240, 250, 255, 0.85)";
            ctx2.beginPath();
            ctx2.ellipse(dx - 5, dy - 3, 7, 2.2, -0.2, 0, Math.PI * 2);
            ctx2.ellipse(dx + 5, dy - 3, 7, 2.2, 0.2, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#e53935";
            ctx2.fillRect(dx - 1.5, dy - 5, 3, 12);
            ctx2.fillStyle = "#b71c1c";
            ctx2.beginPath();
            ctx2.arc(dx, dy - 6, 2.5, 0, Math.PI * 2);
            ctx2.fill();
          }
        });
      } else if (d.propType === "leaf_boat_spot") {
        drawables.push({
          sortY: wy + 4,
          draw: () => {
            for (let i = 0; i < 2; i++) {
              const bx = wx - 14 + (elapsedSec2 * 14 + i * 24) % 44;
              const by = wy - 62 + i * 10 + Math.sin(elapsedSec2 * 3 + i) * 2;
              ctx2.fillStyle = "#3f9e4d";
              ctx2.beginPath();
              ctx2.ellipse(bx, by, 10, 4, 0, 0, Math.PI * 2);
              ctx2.fill();
              ctx2.fillStyle = "#7cd67c";
              ctx2.beginPath();
              ctx2.ellipse(bx, by - 1, 6, 2, 0, 0, Math.PI * 2);
              ctx2.fill();
            }
          }
        });
      } else if (d.propType === "beetle") {
        drawables.push({
          sortY: wy + 10,
          draw: () => {
            const bx = wx + Math.sin(elapsedSec2 * 1.2) * 3;
            const by = wy - 4;
            ctx2.fillStyle = "#4a2511";
            ctx2.beginPath();
            ctx2.ellipse(bx, by, 6, 8, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#6b381a";
            ctx2.beginPath();
            ctx2.ellipse(bx - 1, by - 1, 2.5, 4, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.strokeStyle = "#3b1c0b";
            ctx2.lineWidth = 2.5;
            ctx2.beginPath();
            ctx2.moveTo(bx, by - 7);
            ctx2.lineTo(bx, by - 14);
            ctx2.moveTo(bx - 3, by - 13);
            ctx2.lineTo(bx + 3, by - 13);
            ctx2.stroke();
          }
        });
      } else if (d.propType === "cicada") {
        drawables.push({
          sortY: wy + 10,
          draw: () => {
            const vib = Math.sin(elapsedSec2 * 30) * 0.8;
            ctx2.fillStyle = "#3f6212";
            ctx2.beginPath();
            ctx2.ellipse(wx + vib, wy - 6, 5, 8, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "rgba(220, 252, 231, 0.78)";
            ctx2.beginPath();
            ctx2.ellipse(wx - 4 + vib, wy - 4, 3, 9, -0.25, 0, Math.PI * 2);
            ctx2.ellipse(wx + 4 + vib, wy - 4, 3, 9, 0.25, 0, Math.PI * 2);
            ctx2.fill();
          }
        });
      } else if (d.propType === "frog") {
        drawables.push({
          sortY: wy + 8,
          draw: () => {
            const hop = Math.max(0, Math.sin(elapsedSec2 * 3.2)) * 8;
            ctx2.fillStyle = "rgba(0,0,0,0.16)";
            ctx2.beginPath();
            ctx2.ellipse(wx, wy + 8, 7, 3, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#22c55e";
            ctx2.beginPath();
            ctx2.ellipse(wx, wy + 2 - hop, 7, 5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#ffffff";
            ctx2.beginPath();
            ctx2.arc(wx - 3, wy - 2 - hop, 2.2, 0, Math.PI * 2);
            ctx2.arc(wx + 3, wy - 2 - hop, 2.2, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#111";
            ctx2.fillRect(wx - 3.5, wy - 3 - hop, 1.5, 1.5);
            ctx2.fillRect(wx + 2.5, wy - 3 - hop, 1.5, 1.5);
          }
        });
      } else if (d.propType === "crab") {
        drawables.push({
          sortY: wy + 8,
          draw: () => {
            const cx = wx + Math.sin(elapsedSec2 * 2.2) * 10;
            const cy = wy + 2;
            ctx2.fillStyle = "#dc2626";
            ctx2.beginPath();
            ctx2.ellipse(cx, cy, 6.5, 4.5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.beginPath();
            ctx2.arc(cx - 7, cy - 3, 2.8, 0, Math.PI * 2);
            ctx2.arc(cx + 7, cy - 3, 2.8, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#111";
            ctx2.fillRect(cx - 3, cy - 4, 1.5, 1.5);
            ctx2.fillRect(cx + 2, cy - 4, 1.5, 1.5);
          }
        });
      } else if (d.propType === "pillbug") {
        drawables.push({
          sortY: wy + 6,
          draw: () => {
            const px3 = wx + Math.sin(elapsedSec2 * 1.1) * 5;
            ctx2.fillStyle = "#475569";
            ctx2.beginPath();
            ctx2.ellipse(px3, wy + 2, 5.5, 3.8, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.strokeStyle = "#94a3b8";
            ctx2.lineWidth = 1;
            ctx2.beginPath();
            ctx2.moveTo(px3 - 2, wy - 1);
            ctx2.lineTo(px3 - 2, wy + 5);
            ctx2.moveTo(px3 + 2, wy - 1);
            ctx2.lineTo(px3 + 2, wy + 5);
            ctx2.stroke();
          }
        });
      } else if (d.propType === "ants") {
        drawables.push({
          sortY: wy + 4,
          draw: () => {
            for (let i = 0; i < 4; i++) {
              const ax = wx - 14 + (elapsedSec2 * 12 + i * 9) % 32;
              const ay = wy + 2 + Math.sin(elapsedSec2 * 4 + i) * 2;
              ctx2.fillStyle = "#1f2937";
              ctx2.beginPath();
              ctx2.arc(ax, ay, 2, 0, Math.PI * 2);
              ctx2.arc(ax + 3, ay, 1.6, 0, Math.PI * 2);
              ctx2.fill();
            }
          }
        });
      } else if (d.propType === "pigeon") {
        drawables.push({
          sortY: wy + 8,
          draw: () => {
            const px3 = wx + Math.sin(elapsedSec2 * 0.9) * 12;
            const bob = Math.abs(Math.sin(elapsedSec2 * 4.5)) * 2.5;
            ctx2.fillStyle = "rgba(0,0,0,0.16)";
            ctx2.beginPath();
            ctx2.ellipse(px3, wy + 9, 8, 3.5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#94a3b8";
            ctx2.beginPath();
            ctx2.ellipse(px3, wy + 3 - bob, 8.5, 5.5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#475569";
            ctx2.beginPath();
            ctx2.arc(px3 + 6, wy - 2 - bob, 4, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#22c55e";
            ctx2.fillRect(px3 + 3, wy - 1 - bob, 4, 2);
          }
        });
      } else if (d.propType === "swallow_nest") {
        drawables.push({
          sortY: wy + 12,
          draw: () => {
            ctx2.fillStyle = "#8b5e3c";
            ctx2.beginPath();
            ctx2.arc(wx, wy - 14, 9, 0, Math.PI);
            ctx2.fill();
            const peek = Math.sin(elapsedSec2 * 3) * 1.5;
            ctx2.fillStyle = "#1e293b";
            ctx2.beginPath();
            ctx2.arc(wx - 3, wy - 16 - peek, 3, 0, Math.PI * 2);
            ctx2.arc(wx + 3, wy - 16 + peek, 3, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#facc15";
            ctx2.fillRect(wx - 4, wy - 16 - peek, 2, 1.5);
            ctx2.fillRect(wx + 2, wy - 16 + peek, 2, 1.5);
          }
        });
      } else if (d.propType === "honeybee") {
        drawables.push({
          sortY: wy + 10,
          draw: () => {
            const bx = wx + Math.cos(elapsedSec2 * 3.1) * 14;
            const by = wy - 12 + Math.sin(elapsedSec2 * 5.2) * 5;
            ctx2.fillStyle = "rgba(255,255,255,0.8)";
            ctx2.beginPath();
            ctx2.ellipse(bx - 2, by - 4, 3.5, 2, -0.4, 0, Math.PI * 2);
            ctx2.ellipse(bx + 2, by - 4, 3.5, 2, 0.4, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#facc15";
            ctx2.beginPath();
            ctx2.ellipse(bx, by, 5, 3.5, 0, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = "#1f2937";
            ctx2.fillRect(bx - 2, by - 3, 1.5, 6);
            ctx2.fillRect(bx + 1, by - 3, 1.5, 6);
          }
        });
      }
    }
    for (const tp of townspeople) {
      const tx = tp.tx * TILE_SIZE + 24;
      const ty = tp.ty * TILE_SIZE + 24;
      if (tx < cam.x - 64 || tx > cam.x + cam.viewW + 64 || ty < cam.y - 64 || ty > cam.y + cam.viewH + 64) {
        continue;
      }
      const sprite = assets.props[tp.spriteType];
      if (!sprite) continue;
      drawables.push({
        sortY: ty,
        draw: () => {
          const bob = Math.sin(elapsedSec2 * 2.4 + tp.tx) * 1.6;
          ctx2.save();
          ctx2.fillStyle = "rgba(20, 28, 45, 0.22)";
          ctx2.beginPath();
          ctx2.ellipse(tx, ty - 2, 14, 5.5, 0, 0, Math.PI * 2);
          ctx2.fill();
          ctx2.imageSmoothingEnabled = true;
          ctx2.imageSmoothingQuality = "high";
          const w = 44;
          const h = 66;
          ctx2.drawImage(sprite, Math.round(tx - w / 2), Math.round(ty - h + 4 + bob), w, h);
          ctx2.restore();
          if (nearby?.kind === "townsperson" && nearby.townsperson.id === tp.id && (!speechBubble2 || speechBubble2.speakerId !== tp.id)) {
            ctx2.save();
            ctx2.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
            const textW = ctx2.measureText(tp.name).width;
            const pillW = textW + 18;
            ctx2.fillStyle = "rgba(255, 252, 244, 0.94)";
            ctx2.strokeStyle = tp.color;
            ctx2.lineWidth = 2;
            roundRect(ctx2, tx - pillW / 2, ty - h - 20, pillW, 22, 11);
            ctx2.fill();
            ctx2.stroke();
            ctx2.fillStyle = "#2c303a";
            ctx2.textAlign = "center";
            ctx2.textBaseline = "middle";
            ctx2.fillText(tp.name, tx, ty - h - 9);
            ctx2.restore();
          }
        }
      });
    }
    for (const ch of characters) {
      const img = charImages2[ch.id];
      drawables.push({
        sortY: ch.y,
        draw: () => {
          const bob = ch.moving ? Math.abs(Math.sin(ch.walkPhase)) * 5 : 0;
          const tilt = ch.moving ? Math.sin(ch.walkPhase) * 0.055 : 0;
          const breathe = ch.moving ? 0 : Math.sin(elapsedSec2 * 2.5 + (ch.isPlayer ? 0 : 1.7)) * 0.022;
          ctx2.save();
          ctx2.fillStyle = ch.isPlayer ? "rgba(20, 28, 45, 0.28)" : "rgba(20, 28, 45, 0.22)";
          const shadowScale = 1 - bob * 0.025;
          ctx2.beginPath();
          ctx2.ellipse(ch.x, ch.y - 2, 16 * shadowScale, 6.5 * shadowScale, 0, 0, Math.PI * 2);
          ctx2.fill();
          ctx2.imageSmoothingEnabled = true;
          ctx2.imageSmoothingQuality = "high";
          ctx2.translate(ch.x, ch.y - bob);
          ctx2.rotate(tilt);
          const flipX = ch.facing === "left" ? -1 : 1;
          ctx2.scale(flipX * (1 - breathe * 0.5), 1 + breathe);
          if (img && img.complete && img.naturalWidth > 0) {
            const aspect = img.naturalWidth / img.naturalHeight;
            const h = SPRITE_TARGET_HEIGHT;
            const w = h * aspect;
            ctx2.drawImage(img, -w / 2, -h + 4, w, h);
          } else {
            ctx2.fillStyle = CHARACTERS[ch.id].color;
            ctx2.beginPath();
            ctx2.arc(0, -24, 14, 0, Math.PI * 2);
            ctx2.fill();
          }
          ctx2.restore();
          if (!ch.isPlayer && nearby?.kind === "npc" && nearby.characterId === ch.id && (!speechBubble2 || speechBubble2.speakerId !== ch.id)) {
            const def = CHARACTERS[ch.id];
            ctx2.save();
            ctx2.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
            const textW = ctx2.measureText(def.name).width;
            const pillW = textW + 18;
            ctx2.fillStyle = "rgba(255, 252, 244, 0.94)";
            ctx2.strokeStyle = def.color;
            ctx2.lineWidth = 2;
            roundRect(ctx2, ch.x - pillW / 2, ch.y - SPRITE_TARGET_HEIGHT - 22, pillW, 22, 11);
            ctx2.fill();
            ctx2.stroke();
            ctx2.fillStyle = "#2c303a";
            ctx2.textAlign = "center";
            ctx2.textBaseline = "middle";
            ctx2.fillText(def.name, ch.x, ch.y - SPRITE_TARGET_HEIGHT - 11);
            ctx2.restore();
          }
        }
      });
    }
    drawables.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawables) {
      item.draw();
    }
    if (nearby && !speechBubble2) {
      const bob = Math.sin(elapsedSec2 * 5) * 3;
      let mx = 0;
      let my = 0;
      let badge = "？";
      let bg = "#ffbe2e";
      let fg = "#432806";
      if (nearby.kind === "discovery") {
        mx = nearby.discovery.tx * TILE_SIZE + 24;
        my = nearby.discovery.ty * TILE_SIZE - 14 + bob;
        if (nearby.discovery.minigameId) {
          badge = "🎮";
          bg = "#dcfce7";
          fg = "#15803d";
        } else if (!nearby.isNew) {
          badge = "✓";
          bg = "#e8f5e9";
          fg = "#2e7d32";
        }
      } else if (nearby.kind === "portal") {
        mx = nearby.portal.tx * TILE_SIZE + 24;
        my = nearby.portal.ty * TILE_SIZE - 18 + bob;
        badge = nearby.portal.toMap === "school_inside" ? "🏫" : nearby.portal.toMap === "home_inside" ? "🏠" : "🚪";
        bg = "#ffedd5";
        fg = "#c2410c";
      } else if (nearby.kind === "townsperson") {
        mx = nearby.townsperson.tx * TILE_SIZE + 24;
        my = nearby.townsperson.ty * TILE_SIZE - 78 + bob;
        badge = nearby.townsperson.opensMinigame ? "🎮" : nearby.townsperson.opensBakery ? "🥐" : "💬";
        bg = "#ffffff";
        fg = nearby.townsperson.color;
      } else {
        const npc = characters.find((c) => c.id === nearby.characterId);
        if (npc) {
          mx = npc.x;
          my = npc.y - SPRITE_TARGET_HEIGHT - 38 + bob;
          badge = "💬";
          bg = "#ffffff";
          fg = "#2563eb";
        }
      }
      ctx2.save();
      ctx2.fillStyle = "rgba(0,0,0,0.22)";
      ctx2.beginPath();
      ctx2.arc(mx, my + 2, 14, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = bg;
      ctx2.strokeStyle = "#ffffff";
      ctx2.lineWidth = 2.5;
      ctx2.beginPath();
      ctx2.arc(mx, my, 14, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.stroke();
      ctx2.fillStyle = fg;
      ctx2.font = 'bold 14px "Varela Round", "IPA Pゴシック", sans-serif';
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillText(badge, mx, my + 1);
      ctx2.restore();
    }
    for (const p of particles2) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx2.save();
      ctx2.globalAlpha = alpha;
      ctx2.fillStyle = p.color;
      ctx2.beginPath();
      ctx2.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.restore();
    }
    if (mapId === "town" && weather === "rainy") {
      ctx2.save();
      for (let i = 0; i < 6; i++) {
        const rx = (Math.floor(cam.x / 220) * 220 + i * 197 + 90) % (map.cols * TILE_SIZE - 120) + 60;
        const ry = (Math.floor(cam.y / 180) * 180 + i * 131 + 70) % (map.rows * TILE_SIZE - 120) + 60;
        const pulse = (elapsedSec2 * 1.4 + i * 0.37) % 1;
        ctx2.fillStyle = "rgba(135, 206, 250, 0.24)";
        ctx2.beginPath();
        ctx2.ellipse(rx, ry, 16, 7, 0, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.strokeStyle = `rgba(255, 255, 255, ${(1 - pulse) * 0.5})`;
        ctx2.lineWidth = 1.4;
        ctx2.beginPath();
        ctx2.ellipse(rx, ry, 4 + pulse * 11, 2 + pulse * 4.5, 0, 0, Math.PI * 2);
        ctx2.stroke();
      }
      ctx2.restore();
    }
    const hour = timeMinutes / 60;
    if (mapId === "town" && (hour >= 17 || hour < 5.5)) {
      ctx2.save();
      const lampStrength = hour >= 18.5 || hour < 5.5 ? 1 : Math.min(1, (hour - 17) / 1.5);
      ctx2.globalAlpha = lampStrength;
      for (const light of lampLights) {
        const g = ctx2.createRadialGradient(light.x, light.y, 4, light.x, light.y, light.r);
        g.addColorStop(0, light.color);
        g.addColorStop(1, "rgba(255, 220, 120, 0)");
        ctx2.fillStyle = g;
        ctx2.beginPath();
        ctx2.arc(light.x, light.y, light.r, 0, Math.PI * 2);
        ctx2.fill();
      }
      ctx2.restore();
    }
    if (speechBubble2) {
      drawSpeechBubble(ctx2, speechBubble2, cam);
    }
    ctx2.restore();
    if (mapId === "town") {
      const w = cam.viewW;
      const h = cam.viewH;
      ctx2.save();
      if (season === "spring") {
        for (let i = 0; i < 16; i++) {
          const sx = (i * 97 + elapsedSec2 * (22 + i % 4 * 6)) % (w + 40) - 20;
          const sy = (i * 67 + elapsedSec2 * (28 + i % 3 * 8)) % (h + 40) - 20;
          const sway = Math.sin(elapsedSec2 * 2 + i) * 10;
          ctx2.save();
          ctx2.translate(sx + sway, sy);
          ctx2.rotate(elapsedSec2 * 1.4 + i);
          ctx2.fillStyle = i % 2 === 0 ? "rgba(255, 192, 212, 0.78)" : "rgba(255, 224, 236, 0.78)";
          ctx2.beginPath();
          ctx2.ellipse(0, 0, 5, 2.8, 0, 0, Math.PI * 2);
          ctx2.fill();
          ctx2.restore();
        }
      } else if (season === "autumn") {
        for (let i = 0; i < 16; i++) {
          const ax = (i * 113 + elapsedSec2 * (26 + i % 4 * 5)) % (w + 40) - 20;
          const ay = (i * 73 + elapsedSec2 * (32 + i % 3 * 7)) % (h + 40) - 20;
          const sway = Math.sin(elapsedSec2 * 2.2 + i) * 12;
          ctx2.save();
          ctx2.translate(ax + sway, ay);
          ctx2.rotate(elapsedSec2 * 1.8 + i * 0.9);
          ctx2.fillStyle = i % 3 === 0 ? "rgba(234, 88, 12, 0.75)" : i % 3 === 1 ? "rgba(245, 158, 11, 0.78)" : "rgba(220, 38, 38, 0.68)";
          ctx2.beginPath();
          ctx2.ellipse(0, 0, 5.5, 3, 0, 0, Math.PI * 2);
          ctx2.fill();
          ctx2.restore();
        }
      } else if (season === "winter") {
        for (let i = 0; i < 24; i++) {
          const fx = (i * 89 + Math.sin(elapsedSec2 * 1.2 + i) * 18) % w;
          const fy = (i * 59 + elapsedSec2 * (36 + i % 4 * 8)) % (h + 20) - 10;
          ctx2.fillStyle = "rgba(255, 255, 255, 0.85)";
          ctx2.beginPath();
          ctx2.arc((fx + w) % w, fy, 2 + i % 3 * 0.8, 0, Math.PI * 2);
          ctx2.fill();
        }
      } else if (season === "summer" && weather === "sunny") {
        for (let i = 0; i < 10; i++) {
          const gx = (i * 137 + Math.sin(elapsedSec2 * 0.9 + i) * 24) % w;
          const gy = (i * 83 + Math.cos(elapsedSec2 * 1.1 + i) * 18) % h;
          const pulse = 0.25 + 0.45 * Math.abs(Math.sin(elapsedSec2 * 2.2 + i));
          ctx2.fillStyle = `rgba(254, 240, 138, ${pulse.toFixed(2)})`;
          ctx2.beginPath();
          ctx2.arc((gx + w) % w, (gy + h) % h, 2.6, 0, Math.PI * 2);
          ctx2.fill();
        }
      }
      ctx2.restore();
      if (weather === "rainy") {
        ctx2.save();
        ctx2.fillStyle = "rgba(30, 58, 95, 0.14)";
        ctx2.fillRect(0, 0, w, h);
        ctx2.strokeStyle = "rgba(186, 230, 253, 0.56)";
        ctx2.lineWidth = 1.6;
        ctx2.beginPath();
        for (let i = 0; i < 42; i++) {
          const rx = (i * 71 + elapsedSec2 * 120) % (w + 80) - 40;
          const ry = (i * 53 + elapsedSec2 * 520) % (h + 80) - 40;
          ctx2.moveTo(rx, ry);
          ctx2.lineTo(rx - 7, ry + 18);
        }
        ctx2.stroke();
        ctx2.restore();
      }
      if (season === "autumn" && hour < 16.5) {
        ctx2.fillStyle = "rgba(245, 158, 11, 0.045)";
        ctx2.fillRect(0, 0, w, h);
      } else if (season === "winter" && hour < 16.5) {
        ctx2.fillStyle = "rgba(186, 230, 253, 0.07)";
        ctx2.fillRect(0, 0, w, h);
      }
      if (hour >= 18.5 || hour < 5.5) {
        ctx2.fillStyle = "rgba(16, 28, 68, 0.30)";
        ctx2.fillRect(0, 0, w, h);
      } else if (hour >= 16) {
        const strength = Math.min(0.16, (hour - 16) / 2.5 * 0.16);
        ctx2.fillStyle = `rgba(255, 145, 65, ${strength.toFixed(3)})`;
        ctx2.fillRect(0, 0, w, h);
      }
    }
  }
  function drawSpeechBubble(ctx2, bubble, cam) {
    ctx2.save();
    ctx2.font = '14px "Varela Round", "IPA Pゴシック", sans-serif';
    const maxLineW = 215;
    const lines = [];
    let current = "";
    for (const ch of bubble.text) {
      const test = current + ch;
      if (ctx2.measureText(test).width > maxLineW && current.length > 0) {
        lines.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    const lineH = 20;
    const padX = 14;
    const padY = 10;
    const headerH = 20;
    const headerText = `${bubble.speakerName}（${bubble.speakerSub}）`;
    ctx2.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
    const headerW = ctx2.measureText(headerText).width;
    ctx2.font = '14px "Varela Round", "IPA Pゴシック", sans-serif';
    const contentW = Math.max(
      115,
      headerW,
      ...lines.map((l) => ctx2.measureText(l).width)
    );
    const boxW = contentW + padX * 2;
    const boxH = headerH + lines.length * lineH + padY * 2;
    let bx = bubble.x - boxW / 2;
    let by = bubble.y - SPRITE_TARGET_HEIGHT - boxH - 18;
    bx = Math.max(cam.x + 12, Math.min(cam.x + cam.viewW - boxW - 12, bx));
    by = Math.max(cam.y + 64, by);
    ctx2.fillStyle = "rgba(30, 35, 45, 0.18)";
    roundRect(ctx2, bx + 2, by + 4, boxW, boxH, 14);
    ctx2.fill();
    ctx2.fillStyle = "#fffdf7";
    ctx2.strokeStyle = bubble.color;
    ctx2.lineWidth = 2.5;
    roundRect(ctx2, bx, by, boxW, boxH, 14);
    ctx2.fill();
    ctx2.stroke();
    const tailX = Math.max(bx + 18, Math.min(bx + boxW - 18, bubble.x));
    ctx2.fillStyle = "#fffdf7";
    ctx2.beginPath();
    ctx2.moveTo(tailX - 7, by + boxH - 1);
    ctx2.lineTo(tailX + 7, by + boxH - 1);
    ctx2.lineTo(tailX, by + boxH + 10);
    ctx2.closePath();
    ctx2.fill();
    ctx2.strokeStyle = bubble.color;
    ctx2.beginPath();
    ctx2.moveTo(tailX - 7, by + boxH);
    ctx2.lineTo(tailX, by + boxH + 10);
    ctx2.lineTo(tailX + 7, by + boxH);
    ctx2.stroke();
    ctx2.fillStyle = bubble.color;
    ctx2.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
    ctx2.textAlign = "left";
    ctx2.textBaseline = "top";
    ctx2.fillText(headerText, bx + padX, by + padY);
    ctx2.fillStyle = "#2d3138";
    ctx2.font = '14px "Varela Round", "IPA Pゴシック", sans-serif';
    lines.forEach((line, idx) => {
      ctx2.fillText(line, bx + padX, by + padY + headerH + idx * lineH);
    });
    ctx2.restore();
  }
  function roundRect(ctx2, x, y, w, h, r) {
    ctx2.beginPath();
    ctx2.moveTo(x + r, y);
    ctx2.arcTo(x + w, y, x + w, y + h, r);
    ctx2.arcTo(x + w, y + h, x, y + h, r);
    ctx2.arcTo(x, y + h, x, y, r);
    ctx2.arcTo(x, y, x + w, y, r);
    ctx2.closePath();
  }

  // src/engine/extraSprites.ts
  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext("2d");
    ctx2.imageSmoothingEnabled = false;
    return [c, ctx2];
  }
  function px(ctx2, x, y, w, h, color) {
    ctx2.fillStyle = color;
    ctx2.fillRect(x, y, w, h);
  }
  function drawTreeVariant(main, light, dark, fruit) {
    const [c, ctx2] = makeCanvas(32, 32);
    px(ctx2, 8, 26, 16, 4, "rgba(20,30,20,0.22)");
    px(ctx2, 13, 18, 6, 11, "#7a4b2a");
    px(ctx2, 14, 18, 2, 10, "#96613a");
    px(ctx2, 6, 6, 20, 14, dark);
    px(ctx2, 8, 4, 16, 14, main);
    px(ctx2, 5, 9, 22, 9, main);
    px(ctx2, 9, 5, 6, 5, light);
    px(ctx2, 17, 7, 5, 4, light);
    if (fruit) {
      px(ctx2, 9, 10, 2, 2, fruit);
      px(ctx2, 20, 12, 2, 2, fruit);
      px(ctx2, 14, 14, 2, 2, fruit);
      px(ctx2, 17, 6, 2, 2, fruit);
    }
    return c;
  }
  function drawNpc(hair, hat, top, accent, pants) {
    const [c, ctx2] = makeCanvas(16, 24);
    px(ctx2, 4, 3, 8, 7, "#ffdfc4");
    px(ctx2, 4, 2, 8, 3, hair);
    px(ctx2, 3, 4, 2, 4, hair);
    px(ctx2, 11, 4, 2, 4, hair);
    if (hat) {
      px(ctx2, 3, 1, 10, 3, hat);
      px(ctx2, 4, 0, 8, 2, hat);
    }
    px(ctx2, 5, 6, 2, 2, "#222");
    px(ctx2, 9, 6, 2, 2, "#222");
    px(ctx2, 4, 8, 1, 1, "#f4a29e");
    px(ctx2, 11, 8, 1, 1, "#f4a29e");
    px(ctx2, 4, 10, 8, 7, top);
    px(ctx2, 6, 11, 4, 5, accent);
    px(ctx2, 2, 11, 2, 5, top);
    px(ctx2, 12, 11, 2, 5, top);
    px(ctx2, 2, 15, 2, 2, "#ffdfc4");
    px(ctx2, 12, 15, 2, 2, "#ffdfc4");
    px(ctx2, 5, 17, 2, 5, pants);
    px(ctx2, 9, 17, 2, 5, pants);
    px(ctx2, 4, 21, 3, 2, "#4a3525");
    px(ctx2, 9, 21, 3, 2, "#4a3525");
    return c;
  }
  function registerExtraAssets(tiles, props) {
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 0, 0, 16, 16, "#dfb784");
      px(ctx2, 0, 7, 16, 1, "#c69963");
      px(ctx2, 0, 15, 16, 1, "#c69963");
      px(ctx2, 8, 0, 1, 7, "#c69963");
      px(ctx2, 4, 8, 1, 7, "#c69963");
      px(ctx2, 1, 2, 6, 1, "#edd0a6");
      px(ctx2, 6, 10, 6, 1, "#edd0a6");
      tiles["school_hall_floor"] = [c];
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 0, 0, 16, 16, "#edd3a8");
      px(ctx2, 0, 7, 16, 1, "#d7b988");
      px(ctx2, 0, 15, 16, 1, "#d7b988");
      px(ctx2, 5, 0, 1, 7, "#d7b988");
      px(ctx2, 11, 8, 1, 7, "#d7b988");
      px(ctx2, 1, 2, 3, 1, "#f7e5c5");
      px(ctx2, 6, 10, 4, 1, "#f7e5c5");
      tiles["school_class_floor"] = [c];
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 0, 0, 16, 16, "#cfd6de");
      px(ctx2, 0, 7, 16, 1, "#b3bcc7");
      px(ctx2, 7, 0, 1, 16, "#b3bcc7");
      px(ctx2, 1, 1, 5, 5, "#dce2e9");
      px(ctx2, 9, 9, 5, 5, "#dce2e9");
      tiles["school_entrance_tile"] = [c];
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 0, 0, 16, 9, "#f6f1e3");
      px(ctx2, 0, 9, 16, 1, "#c8b99e");
      px(ctx2, 0, 10, 16, 5, "#6a8f8c");
      px(ctx2, 0, 15, 16, 1, "#4d6b69");
      px(ctx2, 0, 0, 16, 2, "#4a5568");
      tiles["school_wall"] = [c];
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 0, 0, 16, 16, "#9fd4c4");
      px(ctx2, 1, 1, 14, 14, "#b6e2d4");
      px(ctx2, 3, 3, 2, 2, "#9fd4c4");
      px(ctx2, 11, 11, 2, 2, "#9fd4c4");
      tiles["school_carpet"] = [c];
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 0, 0, 16, 16, "#cfd6de");
      px(ctx2, 1, 2, 14, 12, "#d97236");
      px(ctx2, 2, 3, 12, 10, "#f09a59");
      px(ctx2, 6, 7, 4, 2, "#fff5e6");
      tiles["school_mat"] = [c];
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 2, 27, 12, 4, "rgba(20,30,20,0.22)");
      px(ctx2, 3, 20, 10, 8, "#a69e92");
      px(ctx2, 2, 19, 12, 2, "#c8c0b4");
      px(ctx2, 4, 8, 8, 11, "#7a8a78");
      px(ctx2, 5, 6, 6, 4, "#8fa08d");
      px(ctx2, 4, 5, 2, 2, "#627060");
      px(ctx2, 10, 5, 2, 2, "#627060");
      px(ctx2, 5, 9, 2, 2, "#f7f3e3");
      px(ctx2, 9, 9, 2, 2, "#f7f3e3");
      px(ctx2, 6, 9, 1, 1, "#222");
      px(ctx2, 9, 9, 1, 1, "#222");
      px(ctx2, 7, 11, 2, 2, "#d4a24c");
      props["mascot_statue"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 32);
      px(ctx2, 5, 27, 22, 4, "rgba(25,30,40,0.22)");
      px(ctx2, 7, 19, 18, 9, "#9f988d");
      px(ctx2, 9, 17, 14, 3, "#c9c2b6");
      px(ctx2, 11, 22, 10, 4, "#d9b86c");
      px(ctx2, 13, 5, 6, 5, "#4c7c6f");
      px(ctx2, 11, 10, 10, 7, "#3f695d");
      px(ctx2, 19, 9, 4, 5, "#689b8d");
      px(ctx2, 14, 6, 2, 2, "#7ab0a1");
      props["hero_statue"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 32);
      px(ctx2, 4, 27, 24, 4, "rgba(25,30,40,0.2)");
      px(ctx2, 6, 24, 20, 4, "#b8b0a2");
      px(ctx2, 8, 9, 3, 16, "#7a4b2a");
      px(ctx2, 21, 9, 3, 16, "#7a4b2a");
      px(ctx2, 4, 6, 24, 4, "#4b6584");
      px(ctx2, 7, 3, 18, 3, "#627d9c");
      px(ctx2, 15, 9, 2, 3, "#4a3525");
      px(ctx2, 12, 12, 8, 8, "#c59d43");
      px(ctx2, 11, 19, 10, 2, "#9e7a2b");
      px(ctx2, 14, 13, 2, 4, "#f0d47c");
      props["peace_bell"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 4, 27, 8, 3, "rgba(25,30,40,0.2)");
      px(ctx2, 5, 22, 6, 6, "#b5ada1");
      px(ctx2, 7, 8, 2, 15, "#475569");
      px(ctx2, 3, 12, 10, 1, "#64748b");
      px(ctx2, 4, 4, 8, 4, "#d97706");
      px(ctx2, 3, 3, 3, 2, "#dc2626");
      px(ctx2, 10, 2, 3, 3, "#f59e0b");
      props["weathervane_tower"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 2, 27, 12, 4, "rgba(20,30,40,0.22)");
      px(ctx2, 3, 22, 10, 6, "#8f9aa6");
      px(ctx2, 4, 7, 8, 16, "#a8b4c0");
      px(ctx2, 5, 5, 6, 3, "#c4cfd9");
      px(ctx2, 5, 11, 6, 2, "#3b82c4");
      px(ctx2, 5, 15, 6, 2, "#5ca8e6");
      px(ctx2, 6, 19, 4, 1, "#3b82c4");
      props["river_stone_monument"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(48, 32);
      px(ctx2, 3, 8, 5, 23, "#3b5878");
      px(ctx2, 40, 8, 5, 23, "#3b5878");
      px(ctx2, 2, 27, 7, 4, "#94a3b8");
      px(ctx2, 39, 27, 7, 4, "#94a3b8");
      px(ctx2, 2, 3, 44, 7, "#2563eb");
      px(ctx2, 4, 4, 40, 5, "#fef3c7");
      px(ctx2, 9, 6, 5, 2, "#ef4444");
      px(ctx2, 17, 6, 6, 2, "#f59e0b");
      px(ctx2, 26, 6, 6, 2, "#10b981");
      px(ctx2, 35, 6, 4, 2, "#3b82f6");
      props["welcome_arch_monument"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 3, 27, 10, 4, "rgba(30,20,20,0.2)");
      px(ctx2, 3, 21, 10, 7, "#b45309");
      px(ctx2, 4, 10, 8, 11, "#fffdf7");
      px(ctx2, 4, 7, 2, 3, "#e11d48");
      px(ctx2, 10, 7, 2, 3, "#e11d48");
      px(ctx2, 5, 11, 2, 1, "#222");
      px(ctx2, 9, 11, 2, 1, "#222");
      px(ctx2, 4, 14, 8, 2, "#e11d48");
      px(ctx2, 7, 15, 2, 2, "#facc15");
      px(ctx2, 11, 11, 2, 4, "#fffdf7");
      props["shopping_mascot_statue"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 3, 27, 10, 4, "rgba(20,30,40,0.2)");
      px(ctx2, 3, 20, 10, 8, "#cbd5e1");
      px(ctx2, 5, 9, 6, 12, "#38bdf8");
      px(ctx2, 6, 7, 4, 3, "#7dd3fc");
      px(ctx2, 6, 13, 4, 4, "#fef08a");
      props["time_capsule_monument"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 4, 1, 24, 14, "#cfc5b4");
      px(ctx2, 6, 2, 20, 12, "#f5efe6");
      px(ctx2, 15, 2, 2, 12, "#2563eb");
      px(ctx2, 8, 7, 16, 2, "#2563eb");
      px(ctx2, 15, 2, 2, 5, "#dc2626");
      px(ctx2, 14, 6, 4, 4, "#f59e0b");
      props["compass_rose"] = c;
    }
    props["maple_tree"] = drawTreeVariant("#d9532f", "#f08243", "#a6361c");
    props["sakura_tree"] = drawTreeVariant("#f7a8c4", "#ffd1e3", "#d97ba0");
    props["persimmon_tree"] = drawTreeVariant("#4ea34b", "#74c864", "#387e38", "#f97316");
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 3, 7, 4, 5, "#7c4a26");
      px(ctx2, 4, 6, 2, 1, "#9c6238");
      px(ctx2, 9, 9, 4, 5, "#6b3e1f");
      px(ctx2, 10, 8, 2, 1, "#9c6238");
      props["pinecone_spot"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      for (let i = 0; i < 5; i++) {
        const fx = 3 + i * 6;
        px(ctx2, fx + 1, 8, 1, 6, "#3f8f45");
        px(ctx2, fx, 4, 4, 4, i % 2 === 0 ? "#f472b6" : "#fbcfe8");
        px(ctx2, fx + 1, 5, 2, 2, "#facc15");
      }
      props["cosmos_bed"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      for (let i = 0; i < 5; i++) {
        const fx = 3 + i * 6;
        px(ctx2, fx + 1, 9, 1, 5, "#4ca64c");
        px(ctx2, fx, 5, 4, 4, i === 2 || i === 4 ? "#f8fafc" : "#facc15");
      }
      props["dandelion_patch"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 1, 3, 30, 11, "#7c5132");
      px(ctx2, 2, 5, 28, 3, "#5a3a22");
      px(ctx2, 2, 10, 28, 3, "#5a3a22");
      for (let i = 0; i < 5; i++) {
        px(ctx2, 4 + i * 5, 3, 4, 3, "#4ca64c");
        px(ctx2, 6 + i * 5, 8, 4, 3, "#65b856");
      }
      props["sweet_potato_patch"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 4, 9, 8, 6, "#c2693e");
      px(ctx2, 3, 8, 10, 2, "#d97b4c");
      px(ctx2, 4, 3, 8, 5, "#34a853");
      px(ctx2, 6, 2, 4, 3, "#6ee7b7");
      props["herb_pot"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 3, 4, 10, 11, "#2563eb");
      px(ctx2, 2, 3, 12, 2, "#1d4ed8");
      px(ctx2, 5, 6, 6, 2, "#0f172a");
      px(ctx2, 5, 10, 6, 3, "#fef3c7");
      props["book_return_box"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 7, 6, 2, 24, "#64748b");
      px(ctx2, 5, 28, 6, 3, "#475569");
      px(ctx2, 6, 4, 7, 3, "#fef08a");
      px(ctx2, 4, 14, 4, 3, "#38bdf8");
      props["security_lamp"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 1, 3, 14, 10, "#d97236");
      px(ctx2, 2, 4, 12, 8, "#f59e0b");
      px(ctx2, 6, 6, 4, 4, "#fffbeb");
      props["school_entrance_mat"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 5, 5, 6, 10, "#dc2626");
      px(ctx2, 4, 4, 8, 2, "#b91c1c");
      px(ctx2, 3, 7, 10, 2, "#ef4444");
      px(ctx2, 6, 2, 4, 2, "#facc15");
      props["fire_hydrant"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 7, 9, 2, 6, "#64748b");
      px(ctx2, 2, 2, 12, 8, "#0ea5e9");
      px(ctx2, 3, 3, 10, 6, "#ffffff");
      px(ctx2, 4, 4, 3, 4, "#22c55e");
      px(ctx2, 8, 4, 4, 2, "#f59e0b");
      px(ctx2, 8, 7, 4, 1, "#3b82f6");
      props["garbage_sign"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 7, 4, 2, 26, "#7a4b2a");
      px(ctx2, 4, 6, 8, 10, "#ef4444");
      px(ctx2, 5, 8, 6, 6, "#fef3c7");
      px(ctx2, 5, 5, 6, 1, "#1f2937");
      px(ctx2, 5, 16, 6, 1, "#1f2937");
      props["shopping_lantern"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 1, 3, 30, 10, "#facc15");
      for (let x = 3; x < 30; x += 4) {
        px(ctx2, x, 5, 2, 2, "#eab308");
        px(ctx2, x, 9, 2, 2, "#eab308");
      }
      props["tactile_paving"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 2, 4, 12, 26, "#16a34a");
      px(ctx2, 4, 8, 8, 12, "#bbf7d0");
      px(ctx2, 5, 11, 6, 5, "#15803d");
      px(ctx2, 3, 2, 10, 3, "#15803d");
      props["public_phone"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 12, 28, 2, "#64748b");
      for (const bx of [5, 14, 23]) {
        px(ctx2, bx, 6, 3, 6, "#334155");
        px(ctx2, bx + 1, 4, 4, 2, "#3b82f6");
        px(ctx2, bx + 4, 6, 3, 6, "#334155");
      }
      props["bicycle_rack"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 2, 3, 12, 27, "#b07b4b");
      px(ctx2, 3, 5, 10, 23, "#8c5d34");
      for (let r = 0; r < 4; r++) {
        px(ctx2, 4, 6 + r * 5, 4, 4, "#f8fafc");
        px(ctx2, 9, 6 + r * 5, 3, 4, "#fef3c7");
      }
      props["shoe_locker"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 4, 7, 8, 8, "#64748b");
      px(ctx2, 5, 2, 2, 6, "#ef4444");
      px(ctx2, 8, 1, 2, 7, "#3b82f6");
      px(ctx2, 10, 3, 2, 5, "#facc15");
      props["umbrella_stand"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 2, 28, 12, "#8b5a33");
      px(ctx2, 4, 4, 24, 8, "#fffbeb");
      px(ctx2, 6, 6, 20, 2, "#d97706");
      px(ctx2, 8, 9, 16, 2, "#3b82f6");
      props["school_motto_board"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 2, 28, 12, "#16a34a");
      px(ctx2, 4, 4, 24, 8, "#ffffff");
      px(ctx2, 6, 5, 12, 6, "#dbeafe");
      px(ctx2, 19, 6, 7, 4, "#22c55e");
      px(ctx2, 10, 7, 8, 2, "#ef4444");
      props["evacuation_map"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 4, 28, 11, "#e2e8f0");
      px(ctx2, 4, 6, 24, 6, "#bae6fd");
      px(ctx2, 8, 3, 2, 4, "#64748b");
      px(ctx2, 15, 3, 2, 4, "#64748b");
      px(ctx2, 22, 3, 2, 4, "#64748b");
      props["handwash_sink"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 5, 5, 6, 10, "#dc2626");
      px(ctx2, 6, 3, 4, 2, "#1f2937");
      px(ctx2, 10, 4, 2, 6, "#334155");
      px(ctx2, 6, 8, 4, 3, "#fef08a");
      props["fire_extinguisher"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 3, 4, 26, 9, "#cbd5e1");
      px(ctx2, 5, 2, 7, 5, "#94a3b8");
      px(ctx2, 14, 3, 6, 4, "#fef3c7");
      px(ctx2, 22, 3, 5, 4, "#93c5fd");
      px(ctx2, 5, 13, 3, 2, "#334155");
      px(ctx2, 24, 13, 3, 2, "#334155");
      props["lunch_cart"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 2, 28, 12, "#a16207");
      px(ctx2, 4, 4, 7, 8, "#fecaca");
      px(ctx2, 13, 4, 7, 8, "#bbf7d0");
      px(ctx2, 22, 4, 6, 8, "#bfdbfe");
      props["student_art_board"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(64, 16);
      px(ctx2, 2, 2, 60, 12, "#7a4b2a");
      px(ctx2, 4, 4, 56, 8, "#1f4e3d");
      px(ctx2, 8, 6, 18, 1, "#f8fafc");
      px(ctx2, 8, 9, 12, 1, "#fef08a");
      px(ctx2, 44, 11, 8, 1, "#ffffff");
      props["blackboard"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 3, 4, 26, 10, "#a1683a");
      px(ctx2, 4, 5, 24, 5, "#c48652");
      px(ctx2, 20, 6, 5, 3, "#ffffff");
      props["teacher_desk"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 4, 12, 8, "#d4a373");
      px(ctx2, 18, 4, 12, 8, "#d4a373");
      px(ctx2, 4, 12, 8, 3, "#a1683a");
      px(ctx2, 20, 12, 8, 3, "#a1683a");
      props["school_desk"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 4, 10, 8, 5, "#2563eb");
      px(ctx2, 5, 2, 1, 9, "#16a34a");
      px(ctx2, 10, 2, 1, 9, "#16a34a");
      px(ctx2, 6, 4, 4, 6, "#22c55e");
      px(ctx2, 4, 3, 4, 3, "#8b5cf6");
      px(ctx2, 9, 5, 4, 3, "#ec4899");
      props["morning_glory_pot"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 2, 3, 12, 27, "#b07b4b");
      px(ctx2, 4, 5, 8, 5, "#ef4444");
      px(ctx2, 4, 12, 8, 5, "#1e293b");
      px(ctx2, 4, 19, 8, 5, "#3b82f6");
      props["randoseru_shelf"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(48, 32);
      px(ctx2, 3, 6, 42, 22, "#334155");
      px(ctx2, 5, 8, 38, 16, "#475569");
      px(ctx2, 28, 10, 6, 6, "#bae6fd");
      props["science_table"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 4, 12, 8, 3, "#1e293b");
      px(ctx2, 9, 5, 2, 8, "#cbd5e1");
      px(ctx2, 5, 3, 4, 6, "#f8fafc");
      px(ctx2, 4, 9, 6, 2, "#38bdf8");
      props["microscope"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 3, 28, 11, "#64748b");
      px(ctx2, 4, 5, 24, 7, "#7dd3fc");
      px(ctx2, 6, 9, 4, 3, "#22c55e");
      px(ctx2, 20, 8, 4, 4, "#22c55e");
      px(ctx2, 11, 7, 3, 1, "#f97316");
      px(ctx2, 16, 9, 3, 1, "#facc15");
      props["medaka_tank"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 5, 13, 6, 2, "#7a4b2a");
      px(ctx2, 7, 10, 2, 3, "#94a3b8");
      px(ctx2, 4, 2, 8, 8, "#38bdf8");
      px(ctx2, 5, 4, 3, 3, "#22c55e");
      px(ctx2, 9, 6, 2, 3, "#22c55e");
      props["school_globe"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 5, 7, 6, 8, "#bae6fd");
      px(ctx2, 6, 10, 4, 4, "#f8fafc");
      px(ctx2, 6, 5, 4, 3, "#a16207");
      px(ctx2, 5, 2, 6, 4, "#a855f7");
      props["hyacinth_jar"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(48, 32);
      px(ctx2, 4, 4, 38, 22, "#1e293b");
      px(ctx2, 6, 6, 30, 14, "#0f172a");
      px(ctx2, 6, 20, 24, 5, "#ffffff");
      for (let x = 8; x < 28; x += 4) {
        px(ctx2, x, 20, 2, 3, "#0f172a");
      }
      px(ctx2, 12, 26, 12, 4, "#7a4b2a");
      props["grand_piano"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 3, 4, 26, 9, "#7a4b2a");
      const barColors = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#8b5cf6"];
      for (let i = 0; i < 6; i++) {
        px(ctx2, 5 + i * 4, 5, 3, 7 - Math.floor(i / 2), barColors[i]);
      }
      props["xylophone"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 7, 8, 2, 7, "#334155");
      px(ctx2, 3, 3, 10, 6, "#475569");
      px(ctx2, 4, 4, 8, 4, "#ffffff");
      props["music_stand"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 2, 28, 13, "#8b5a33");
      px(ctx2, 4, 4, 24, 4, "#6e4526");
      px(ctx2, 4, 9, 24, 4, "#6e4526");
      const bCols = ["#ef4444", "#3b82f6", "#facc15", "#22c55e", "#ec4899", "#8b5cf6"];
      for (let i = 0; i < 6; i++) {
        px(ctx2, 5 + i * 4, 4, 3, 4, bCols[i]);
        px(ctx2, 5 + i * 4, 9, 3, 4, bCols[(i + 2) % 6]);
      }
      props["bookshelf_tall"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(48, 32);
      px(ctx2, 4, 6, 40, 20, "#c48652");
      px(ctx2, 6, 8, 36, 16, "#dfb183");
      px(ctx2, 10, 11, 10, 7, "#ffffff");
      px(ctx2, 26, 12, 10, 7, "#dbeafe");
      props["study_table"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(48, 32);
      px(ctx2, 4, 6, 40, 20, "#94a3b8");
      px(ctx2, 6, 8, 36, 16, "#ffffff");
      px(ctx2, 20, 8, 22, 16, "#93c5fd");
      px(ctx2, 8, 10, 9, 12, "#fef3c7");
      props["infirmary_bed"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 32);
      px(ctx2, 3, 24, 10, 6, "#e2e8f0");
      px(ctx2, 7, 5, 2, 20, "#64748b");
      px(ctx2, 4, 6, 7, 2, "#3b82f6");
      px(ctx2, 5, 25, 6, 3, "#38bdf8");
      props["height_scale"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(16, 16);
      px(ctx2, 3, 2, 10, 12, "#ffffff");
      px(ctx2, 6, 4, 4, 3, "#1e293b");
      px(ctx2, 5, 8, 2, 2, "#1e293b");
      px(ctx2, 9, 8, 2, 2, "#1e293b");
      px(ctx2, 5, 11, 6, 1, "#64748b");
      props["eye_chart"] = c;
    }
    {
      const [c, ctx2] = makeCanvas(32, 16);
      px(ctx2, 2, 4, 28, 10, "#e2e8f0");
      px(ctx2, 11, 5, 10, 7, "#ffffff");
      px(ctx2, 15, 6, 2, 5, "#ef4444");
      px(ctx2, 13, 8, 6, 1, "#ef4444");
      props["first_aid_desk"] = c;
    }
    props["npc_nurse"] = drawNpc("#5c3d2e", null, "#ffffff", "#f472b6", "#f8fafc");
    props["npc_music"] = drawNpc("#3b2f2f", null, "#7c3aed", "#fde68a", "#334155");
    props["npc_student1"] = drawNpc("#4a3525", null, "#38bdf8", "#ffffff", "#1e3a8a");
    props["npc_student2"] = drawNpc("#6b3e26", null, "#fb7185", "#fef3c7", "#475569");
    props["npc_gardener"] = drawNpc("#5c4033", "#eab308", "#16a34a", "#fef08a", "#4b5563");
    props["npc_veggie"] = drawNpc("#2c313d", "#16a34a", "#22c55e", "#ffffff", "#374151");
    props["npc_delivery"] = drawNpc("#3b2f2f", "#2563eb", "#3b82f6", "#facc15", "#1e293b");
  }

  // src/engine/illustratedProps.ts
  var INK = "#5c4332";
  function makeHi(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext("2d");
    ctx2.imageSmoothingEnabled = true;
    ctx2.imageSmoothingQuality = "high";
    return [c, ctx2];
  }
  function rrect(ctx2, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx2.beginPath();
    ctx2.moveTo(x + rad, y);
    ctx2.arcTo(x + w, y, x + w, y + h, rad);
    ctx2.arcTo(x + w, y + h, x, y + h, rad);
    ctx2.arcTo(x, y + h, x, y, rad);
    ctx2.arcTo(x, y, x + w, y, rad);
    ctx2.closePath();
  }
  function shadowEllipse(ctx2, cx, cy, rx, ry) {
    ctx2.fillStyle = "rgba(42, 32, 22, 0.20)";
    ctx2.beginPath();
    ctx2.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx2.fill();
  }
  function strokeOutline(ctx2, width = 2.4) {
    ctx2.strokeStyle = INK;
    ctx2.lineWidth = width;
    ctx2.lineJoin = "round";
    ctx2.stroke();
  }
  function drawIllustratedNpc(hair, hat, top, accent, pants) {
    const W = 64;
    const H = 96;
    const [c, ctx2] = makeHi(W, H);
    ctx2.fillStyle = pants;
    rrect(ctx2, 21, 66, 9, 20, 4);
    ctx2.fill();
    strokeOutline(ctx2, 2);
    rrect(ctx2, 34, 66, 9, 20, 4);
    ctx2.fill();
    strokeOutline(ctx2, 2);
    ctx2.fillStyle = "#5c402e";
    rrect(ctx2, 18, 82, 13, 8, 4);
    ctx2.fill();
    strokeOutline(ctx2, 2);
    rrect(ctx2, 33, 82, 13, 8, 4);
    ctx2.fill();
    strokeOutline(ctx2, 2);
    ctx2.fillStyle = top;
    rrect(ctx2, 11, 45, 9, 20, 4);
    ctx2.fill();
    strokeOutline(ctx2, 2);
    rrect(ctx2, 44, 45, 9, 20, 4);
    ctx2.fill();
    strokeOutline(ctx2, 2);
    ctx2.fillStyle = "#ffe2ca";
    ctx2.beginPath();
    ctx2.arc(15.5, 65, 4, 0, Math.PI * 2);
    ctx2.arc(48.5, 65, 4, 0, Math.PI * 2);
    ctx2.fill();
    strokeOutline(ctx2, 1.8);
    ctx2.fillStyle = top;
    rrect(ctx2, 18, 42, 28, 28, 8);
    ctx2.fill();
    strokeOutline(ctx2, 2.2);
    ctx2.fillStyle = accent;
    rrect(ctx2, 24, 45, 16, 22, 5);
    ctx2.fill();
    ctx2.fillStyle = "#ffe5cf";
    ctx2.beginPath();
    ctx2.arc(32, 27, 17, 0, Math.PI * 2);
    ctx2.fill();
    strokeOutline(ctx2, 2.2);
    ctx2.fillStyle = hair;
    ctx2.beginPath();
    ctx2.arc(32, 23, 18, Math.PI * 0.95, Math.PI * 2.05);
    ctx2.quadraticCurveTo(46, 22, 46, 31);
    ctx2.lineTo(42, 26);
    ctx2.quadraticCurveTo(32, 17, 22, 26);
    ctx2.lineTo(18, 31);
    ctx2.quadraticCurveTo(18, 22, 14, 23);
    ctx2.closePath();
    ctx2.fill();
    strokeOutline(ctx2, 2);
    ctx2.fillStyle = "#2d2118";
    ctx2.beginPath();
    ctx2.ellipse(25.5, 29, 2.2, 2.8, 0, 0, Math.PI * 2);
    ctx2.ellipse(38.5, 29, 2.2, 2.8, 0, 0, Math.PI * 2);
    ctx2.fill();
    ctx2.fillStyle = "#ffffff";
    ctx2.beginPath();
    ctx2.arc(24.8, 28, 0.9, 0, Math.PI * 2);
    ctx2.arc(37.8, 28, 0.9, 0, Math.PI * 2);
    ctx2.fill();
    ctx2.fillStyle = "rgba(244, 130, 128, 0.55)";
    ctx2.beginPath();
    ctx2.ellipse(21.5, 33, 3.2, 1.8, 0, 0, Math.PI * 2);
    ctx2.ellipse(42.5, 33, 3.2, 1.8, 0, 0, Math.PI * 2);
    ctx2.fill();
    ctx2.strokeStyle = "#6b4232";
    ctx2.lineWidth = 1.6;
    ctx2.lineCap = "round";
    ctx2.beginPath();
    ctx2.arc(32, 33, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx2.stroke();
    if (hat) {
      ctx2.fillStyle = hat;
      rrect(ctx2, 16, 6, 32, 11, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      rrect(ctx2, 12, 14, 40, 5, 2.5);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
    }
    return c;
  }
  function registerIllustratedPropsAndNpcs(props) {
    const S = 96;
    {
      const [c, ctx2] = makeHi(S, S * 2);
      shadowEllipse(ctx2, 48, 178, 34, 12);
      const puffs = [
        [48, 36, 28, "#3f8c44"],
        [48, 78, 30, "#46994b"],
        [48, 122, 30, "#46994b"],
        [48, 158, 28, "#3f8c44"],
        [38, 42, 18, "#66bd64"],
        [58, 92, 18, "#66bd64"],
        [40, 142, 18, "#66bd64"]
      ];
      for (const [x, y, r, col] of puffs) {
        ctx2.fillStyle = col;
        ctx2.beginPath();
        ctx2.arc(x, y, r, 0, Math.PI * 2);
        ctx2.fill();
      }
      ctx2.strokeStyle = "#2d6332";
      ctx2.lineWidth = 3;
      rrect(ctx2, 18, 10, 60, 172, 28);
      ctx2.stroke();
      ctx2.fillStyle = "#fff9d6";
      for (const [fx, fy] of [[38, 34], [56, 68], [36, 110], [54, 152]]) {
        ctx2.beginPath();
        ctx2.arc(fx, fy, 4, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["hedge_v"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S);
      shadowEllipse(ctx2, S * 1.5, 82, 134, 8);
      ctx2.fillStyle = "#c4905c";
      rrect(ctx2, 6, 36, S * 3 - 12, 11, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      rrect(ctx2, 6, 58, S * 3 - 12, 11, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      for (let x = 16; x < S * 3 - 12; x += 48) {
        const g = ctx2.createLinearGradient(x, 20, x + 18, 82);
        g.addColorStop(0, "#dfa972");
        g.addColorStop(1, "#b57b45");
        ctx2.fillStyle = g;
        rrect(ctx2, x, 20, 18, 64, 4);
        ctx2.fill();
        strokeOutline(ctx2, 2.2);
      }
      props["fence_h"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 30, 8);
      ctx2.fillStyle = "#b97848";
      rrect(ctx2, 14, 46, 68, 36, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#d39360";
      rrect(ctx2, 10, 40, 76, 12, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#53a54c";
      for (const [lx, ly, lr] of [[30, 36, 14], [48, 32, 16], [66, 36, 14]]) {
        ctx2.beginPath();
        ctx2.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 2);
      }
      for (const [fx, fy, col] of [[28, 30, "#ffd447"], [48, 24, "#ff6f8a"], [64, 32, "#ffd447"], [42, 36, "#ffffff"]]) {
        ctx2.fillStyle = col;
        ctx2.beginPath();
        ctx2.arc(fx, fy, 6, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 1.5);
      }
      props["planter"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 24, 7);
      ctx2.fillStyle = "#c86e44";
      ctx2.beginPath();
      ctx2.moveTo(26, 48);
      ctx2.lineTo(70, 48);
      ctx2.lineTo(62, 82);
      ctx2.lineTo(34, 82);
      ctx2.closePath();
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#df865b";
      rrect(ctx2, 22, 42, 52, 10, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#55ab52";
      ctx2.beginPath();
      ctx2.arc(48, 28, 22, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#ff7b8e";
      for (const [fx, fy] of [[38, 24], [56, 20], [50, 34]]) {
        ctx2.beginPath();
        ctx2.arc(fx, fy, 5, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["potted_plant"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 22, 7);
      ctx2.fillStyle = "#c97449";
      ctx2.beginPath();
      ctx2.moveTo(28, 50);
      ctx2.lineTo(68, 50);
      ctx2.lineTo(60, 82);
      ctx2.lineTo(36, 82);
      ctx2.closePath();
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#3ca35c";
      for (let i = -2; i <= 2; i++) {
        ctx2.beginPath();
        ctx2.ellipse(48 + i * 7, 36 - Math.abs(i) * 2, 7, 16, i * 0.25, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 1.8);
      }
      props["herb_pot"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 24, 7);
      ctx2.fillStyle = "#8b5a33";
      rrect(ctx2, 24, 22, 48, 60, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#fff5dc";
      rrect(ctx2, 30, 28, 36, 42, 4);
      ctx2.fill();
      ctx2.fillStyle = "#e58a42";
      ctx2.beginPath();
      ctx2.ellipse(48, 45, 13, 8, -0.2, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["bakery_sign"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      const g = ctx2.createLinearGradient(0, 0, S * 2, S);
      g.addColorStop(0, "rgba(255, 248, 204, 0.42)");
      g.addColorStop(0.5, "rgba(196, 236, 255, 0.35)");
      g.addColorStop(1, "rgba(255, 248, 204, 0.42)");
      ctx2.fillStyle = g;
      rrect(ctx2, 8, 8, S * 2 - 16, S - 16, 14);
      ctx2.fill();
      ctx2.strokeStyle = "rgba(218, 170, 96, 0.55)";
      ctx2.lineWidth = 3;
      ctx2.stroke();
      props["arcade_arch"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 76, 34, 10);
      for (const [rx, ry, rw, rh, col] of [
        [30, 56, 22, 16, "#969ea6"],
        [60, 48, 20, 14, "#838b94"],
        [48, 66, 16, 11, "#a9b1b8"]
      ]) {
        ctx2.fillStyle = col;
        ctx2.beginPath();
        ctx2.ellipse(rx, ry, rw, rh, -0.1, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 2.2);
        ctx2.fillStyle = "rgba(255,255,255,0.35)";
        ctx2.beginPath();
        ctx2.ellipse(rx - 4, ry - 5, rw * 0.45, rh * 0.3, -0.2, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["river_rock"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      for (let i = 0; i < 8; i++) {
        const bx = 18 + i * 22;
        ctx2.strokeStyle = i % 2 === 0 ? "#4d964b" : "#69b864";
        ctx2.lineWidth = 4;
        ctx2.lineCap = "round";
        ctx2.beginPath();
        ctx2.moveTo(bx, 84);
        ctx2.quadraticCurveTo(bx - 5 + i % 3 * 4, 48, bx + (i % 2 === 0 ? -4 : 6), 20);
        ctx2.stroke();
        if (i % 3 === 1) {
          ctx2.fillStyle = "#7a4b2a";
          rrect(ctx2, bx - 4, 16, 9, 20, 4);
          ctx2.fill();
          strokeOutline(ctx2, 1.8);
        }
      }
      props["reed_clump"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 20, 7);
      ctx2.fillStyle = "#9e683b";
      rrect(ctx2, 32, 24, 32, 60, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#d3975e";
      rrect(ctx2, 26, 16, 44, 16, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#f4cf6a";
      ctx2.beginPath();
      ctx2.arc(48, 16, 7, Math.PI, 0);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["bridge_post"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      for (const [px3, py, sc] of [[30, 52, 1], [62, 64, 0.9], [46, 36, 0.8]]) {
        ctx2.save();
        ctx2.translate(px3, py);
        ctx2.scale(sc, sc);
        ctx2.fillStyle = "#8b5732";
        ctx2.beginPath();
        ctx2.ellipse(0, 0, 12, 16, 0.3, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 2.2);
        ctx2.strokeStyle = "#5c361a";
        ctx2.lineWidth = 1.6;
        ctx2.beginPath();
        ctx2.moveTo(-8, -4);
        ctx2.lineTo(8, -4);
        ctx2.moveTo(-9, 4);
        ctx2.lineTo(9, 4);
        ctx2.stroke();
        ctx2.restore();
      }
      props["pinecone_spot"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      for (let i = 0; i < 6; i++) {
        const fx = 22 + i * 29;
        const fy = 40 + i % 2 * 14;
        ctx2.strokeStyle = "#479445";
        ctx2.lineWidth = 3;
        ctx2.beginPath();
        ctx2.moveTo(fx, 82);
        ctx2.quadraticCurveTo(fx - 4, 62, fx, fy);
        ctx2.stroke();
        ctx2.fillStyle = i % 2 === 0 ? "#f472b6" : "#fbcfe8";
        for (let a = 0; a < 8; a++) {
          const ang = a * Math.PI * 2 / 8;
          ctx2.beginPath();
          ctx2.ellipse(fx + Math.cos(ang) * 9, fy + Math.sin(ang) * 9, 5, 3.2, ang, 0, Math.PI * 2);
          ctx2.fill();
        }
        ctx2.fillStyle = "#facc15";
        ctx2.beginPath();
        ctx2.arc(fx, fy, 4.5, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["cosmos_bed"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      for (let i = 0; i < 6; i++) {
        const fx = 22 + i * 29;
        const fy = 44 + i % 2 * 12;
        ctx2.strokeStyle = "#4ca64c";
        ctx2.lineWidth = 3;
        ctx2.beginPath();
        ctx2.moveTo(fx, 82);
        ctx2.lineTo(fx, fy);
        ctx2.stroke();
        if (i === 2 || i === 5) {
          ctx2.fillStyle = "rgba(255,255,255,0.92)";
          ctx2.beginPath();
          ctx2.arc(fx, fy, 11, 0, Math.PI * 2);
          ctx2.fill();
          strokeOutline(ctx2, 1.5);
        } else {
          ctx2.fillStyle = "#facc15";
          ctx2.beginPath();
          ctx2.arc(fx, fy, 10, 0, Math.PI * 2);
          ctx2.fill();
          strokeOutline(ctx2, 1.8);
        }
      }
      props["dandelion_patch"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#8b5e3c";
      rrect(ctx2, 6, 16, S * 2 - 12, 68, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#5c3c24";
      rrect(ctx2, 14, 24, S * 2 - 28, 22, 6);
      ctx2.fill();
      rrect(ctx2, 14, 52, S * 2 - 28, 22, 6);
      ctx2.fill();
      for (let i = 0; i < 5; i++) {
        ctx2.fillStyle = i % 2 === 0 ? "#52b755" : "#6ed06b";
        ctx2.beginPath();
        ctx2.arc(28 + i * 32, 30, 11, 0, Math.PI * 2);
        ctx2.arc(38 + i * 32, 58, 11, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 1.6);
      }
      props["sweet_potato_patch"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#d97236";
      rrect(ctx2, 8, 18, 80, 60, 10);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#f59e0b";
      rrect(ctx2, 16, 26, 64, 44, 6);
      ctx2.fill();
      ctx2.fillStyle = "#fffbeb";
      rrect(ctx2, 34, 42, 28, 12, 4);
      ctx2.fill();
      props["school_entrance_mat"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#d97236";
      rrect(ctx2, 10, 18, S * 2 - 20, 62, 12);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#f29f5e";
      rrect(ctx2, 20, 26, S * 2 - 40, 46, 8);
      ctx2.fill();
      ctx2.fillStyle = "#fff8ec";
      rrect(ctx2, 58, 42, 76, 14, 6);
      ctx2.fill();
      props["home_entrance_mat"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 86, 16, 5);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 43, 46, 10, 40, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#0ea5e9";
      rrect(ctx2, 14, 12, 68, 42, 7);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 20, 18, 56, 30, 4);
      ctx2.fill();
      ctx2.fillStyle = "#22c55e";
      rrect(ctx2, 26, 24, 16, 18, 3);
      ctx2.fill();
      ctx2.fillStyle = "#f59e0b";
      rrect(ctx2, 46, 24, 24, 8, 2);
      ctx2.fill();
      ctx2.fillStyle = "#3b82f6";
      rrect(ctx2, 46, 34, 24, 8, 2);
      ctx2.fill();
      props["garbage_sign"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#facc15";
      rrect(ctx2, 8, 22, S * 2 - 16, 52, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#eab308";
      for (let x = 18; x < S * 2 - 22; x += 22) {
        rrect(ctx2, x, 32, 12, 10, 3);
        ctx2.fill();
        rrect(ctx2, x, 50, 12, 10, 3);
        ctx2.fill();
      }
      props["tactile_paving"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 86, 16, 5);
      ctx2.fillStyle = "#7a4b2a";
      rrect(ctx2, 43, 48, 10, 38, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#3b8c52";
      rrect(ctx2, 14, 12, 68, 44, 7);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#f7fcf7";
      rrect(ctx2, 20, 18, 56, 32, 4);
      ctx2.fill();
      ctx2.fillStyle = "#3b8c52";
      rrect(ctx2, 26, 24, 44, 6, 2);
      ctx2.fill();
      ctx2.fillStyle = "#e07a24";
      rrect(ctx2, 26, 34, 34, 6, 2);
      ctx2.fill();
      props["park_rules_sign"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 86, 16, 5);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 43, 44, 10, 42, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#2563eb";
      rrect(ctx2, 20, 10, 56, 44, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#ffffff";
      ctx2.beginPath();
      ctx2.arc(48, 22, 6, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.beginPath();
      ctx2.moveTo(48, 28);
      ctx2.lineTo(36, 46);
      ctx2.lineTo(60, 46);
      ctx2.closePath();
      ctx2.fill();
      props["crosswalk_sign"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 86, 16, 5);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 43, 46, 10, 40, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#334155";
      rrect(ctx2, 24, 8, 48, 46, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      for (const [ly, col] of [[20, "#ef4444"], [31, "#facc15"], [42, "#22c55e"]]) {
        ctx2.fillStyle = col;
        ctx2.beginPath();
        ctx2.arc(48, ly, 5.5, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["traffic_light"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 28, 8);
      ctx2.fillStyle = "#9c683e";
      rrect(ctx2, 18, 26, 60, 56, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#22c55e";
      rrect(ctx2, 26, 36, 18, 26, 4);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      ctx2.fillStyle = "#f59e0b";
      rrect(ctx2, 50, 36, 18, 26, 4);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["super_ecobag_stand"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 28, 8);
      ctx2.fillStyle = "#e2e8f0";
      rrect(ctx2, 18, 22, 60, 60, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#3b82f6";
      rrect(ctx2, 26, 28, 44, 14, 4);
      ctx2.fill();
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 30, 50, 36, 22, 4);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["super_recycle_tray"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#9c683e";
      rrect(ctx2, 14, 18, 10, 68, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      rrect(ctx2, S * 2 - 24, 18, 10, 68, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.strokeStyle = "#64748b";
      ctx2.lineWidth = 2.5;
      ctx2.beginPath();
      ctx2.moveTo(22, 26);
      ctx2.quadraticCurveTo(S, 36, S * 2 - 22, 26);
      ctx2.stroke();
      for (const [cx, col] of [[48, "#60a5fa"], [94, "#fb7185"], [140, "#fde047"]]) {
        ctx2.fillStyle = col;
        rrect(ctx2, cx - 14, 28, 28, 30, 4);
        ctx2.fill();
        strokeOutline(ctx2, 2);
      }
      props["town_laundry_line"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 20, 6);
      ctx2.fillStyle = "#e2e8f0";
      rrect(ctx2, 28, 28, 40, 54, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#dc2626";
      rrect(ctx2, 36, 36, 24, 40, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#1e293b";
      rrect(ctx2, 40, 26, 16, 10, 3);
      ctx2.fill();
      props["town_home_extinguisher"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 22, 7);
      ctx2.fillStyle = "#d6c3a8";
      rrect(ctx2, 28, 20, 40, 62, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#8b5a33";
      rrect(ctx2, 34, 34, 28, 18, 3);
      ctx2.fill();
      ctx2.fillStyle = "#fef3c7";
      rrect(ctx2, 38, 38, 20, 10, 2);
      ctx2.fill();
      props["town_house_nameplate"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 26, 7);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 40, 56, 16, 26, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#1d4ed8";
      rrect(ctx2, 14, 22, 68, 42, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.strokeStyle = "#93c5fd";
      ctx2.lineWidth = 2;
      ctx2.strokeRect(20, 28, 56, 30);
      ctx2.beginPath();
      ctx2.moveTo(48, 28);
      ctx2.lineTo(48, 58);
      ctx2.moveTo(20, 43);
      ctx2.lineTo(76, 43);
      ctx2.stroke();
      props["town_solar_panel"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 86, 14, 5);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 43, 24, 10, 62, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#facc15";
      rrect(ctx2, 34, 34, 28, 32, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#ef4444";
      ctx2.beginPath();
      ctx2.arc(48, 52, 7, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["town_crosswalk_button"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#cbd5e1";
      ctx2.beginPath();
      ctx2.moveTo(12, 74);
      ctx2.lineTo(S * 2 - 12, 74);
      ctx2.lineTo(S * 2 - 12, 36);
      ctx2.lineTo(12, 58);
      ctx2.closePath();
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#3b82f6";
      rrect(ctx2, 24, 56, 32, 14, 3);
      ctx2.fill();
      ctx2.strokeStyle = "#64748b";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.moveTo(16, 42);
      ctx2.lineTo(S * 2 - 16, 22);
      ctx2.stroke();
      props["town_wheelchair_ramp"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 24, 7);
      ctx2.fillStyle = "#475569";
      rrect(ctx2, 42, 46, 12, 36, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#fef08a";
      rrect(ctx2, 18, 22, 60, 34, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#854d0e";
      for (let x = 28; x <= 68; x += 10) {
        ctx2.beginPath();
        ctx2.arc(x, 34, 2.5, 0, Math.PI * 2);
        ctx2.arc(x, 44, 2.5, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["town_braille_guide"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      const cols = ["#ea580c", "#f59e0b", "#dc2626", "#fbbf24", "#c2410c"];
      for (let i = 0; i < 16; i++) {
        const lx = 26 + i * 23 % 140;
        const ly = 32 + i * 17 % 40;
        ctx2.save();
        ctx2.translate(lx, ly);
        ctx2.rotate(i * 0.8);
        ctx2.fillStyle = cols[i % cols.length];
        ctx2.beginPath();
        ctx2.ellipse(0, 0, 12, 7, 0, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 1.6);
        ctx2.restore();
      }
      props["town_park_fallen_leaves"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      for (let i = 0; i < 9; i++) {
        const x = 18 + i * 20;
        ctx2.strokeStyle = i % 2 === 0 ? "#16a34a" : "#22c55e";
        ctx2.lineWidth = 4.5;
        ctx2.lineCap = "round";
        ctx2.beginPath();
        ctx2.moveTo(x, 82);
        ctx2.quadraticCurveTo(x - 6, 48, x + (i % 2 === 0 ? 5 : -5), 24);
        ctx2.stroke();
      }
      for (const [fx, fy] of [[48, 28], [116, 26], [148, 34]]) {
        ctx2.fillStyle = "#8b5cf6";
        ctx2.beginPath();
        ctx2.arc(fx, fy, 7, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 1.5);
      }
      props["town_river_waterplant"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#757e87";
      ctx2.beginPath();
      ctx2.arc(48, 48, 34, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2.8);
      ctx2.strokeStyle = "#9aa3ad";
      ctx2.lineWidth = 2.4;
      ctx2.beginPath();
      ctx2.arc(48, 48, 24, 0, Math.PI * 2);
      ctx2.stroke();
      ctx2.fillStyle = "#60a5fa";
      ctx2.beginPath();
      ctx2.arc(48, 48, 12, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["town_manhole"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 14, 22, 68, 52, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.5);
      ctx2.fillStyle = "#1e293b";
      for (let x = 22; x <= 68; x += 10) {
        rrect(ctx2, x, 30, 5, 36, 2);
        ctx2.fill();
      }
      props["town_rain_drain"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S * 2);
      ctx2.fillStyle = "#b98350";
      rrect(ctx2, 14, 14, 68, 164, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.5);
      ctx2.fillStyle = "#8d5b32";
      rrect(ctx2, 20, 24, 56, 144, 4);
      ctx2.fill();
      for (let r = 0; r < 5; r++) {
        ctx2.fillStyle = "#f8fafc";
        rrect(ctx2, 24, 30 + r * 28, 22, 18, 3);
        ctx2.fill();
        ctx2.fillStyle = "#fef3c7";
        rrect(ctx2, 50, 30 + r * 28, 22, 18, 3);
        ctx2.fill();
      }
      props["shoe_locker"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 24, 42, 48, 42, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      for (const [ux, col] of [[32, "#ef4444"], [46, "#3b82f6"], [60, "#facc15"]]) {
        ctx2.fillStyle = col;
        rrect(ctx2, ux - 4, 14, 10, 34, 5);
        ctx2.fill();
        strokeOutline(ctx2, 1.8);
      }
      props["umbrella_stand"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#9c683e";
      rrect(ctx2, 10, 12, S * 2 - 20, 72, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#fffbeb";
      rrect(ctx2, 20, 22, S * 2 - 40, 52, 4);
      ctx2.fill();
      ctx2.fillStyle = "#d97706";
      rrect(ctx2, 32, 32, S * 2 - 64, 10, 3);
      ctx2.fill();
      ctx2.fillStyle = "#3b82f6";
      rrect(ctx2, 42, 50, S * 2 - 84, 10, 3);
      ctx2.fill();
      props["school_motto_board"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#16a34a";
      rrect(ctx2, 10, 12, S * 2 - 20, 72, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 20, 22, S * 2 - 40, 52, 4);
      ctx2.fill();
      ctx2.fillStyle = "#dbeafe";
      rrect(ctx2, 30, 28, 70, 38, 4);
      ctx2.fill();
      ctx2.fillStyle = "#22c55e";
      rrect(ctx2, 110, 34, 48, 26, 4);
      ctx2.fill();
      ctx2.fillStyle = "#ef4444";
      rrect(ctx2, 56, 42, 46, 8, 3);
      ctx2.fill();
      props["evacuation_map"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#e2e8f0";
      rrect(ctx2, 12, 24, S * 2 - 24, 62, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#bae6fd";
      rrect(ctx2, 24, 34, S * 2 - 48, 32, 5);
      ctx2.fill();
      for (const fx of [48, 96, 144]) {
        ctx2.fillStyle = "#64748b";
        rrect(ctx2, fx - 5, 16, 10, 20, 4);
        ctx2.fill();
        strokeOutline(ctx2, 1.8);
      }
      props["handwash_sink"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      shadowEllipse(ctx2, 48, 84, 18, 6);
      ctx2.fillStyle = "#dc2626";
      rrect(ctx2, 30, 28, 36, 56, 12);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#1f2937";
      rrect(ctx2, 36, 16, 24, 12, 4);
      ctx2.fill();
      ctx2.fillStyle = "#fef08a";
      rrect(ctx2, 36, 46, 24, 18, 3);
      ctx2.fill();
      props["fire_extinguisher"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#cbd5e1";
      rrect(ctx2, 16, 24, S * 2 - 32, 50, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#94a3b8";
      rrect(ctx2, 28, 12, 42, 26, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#fef3c7";
      rrect(ctx2, 82, 16, 36, 22, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#93c5fd";
      rrect(ctx2, 130, 16, 30, 22, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#334155";
      ctx2.beginPath();
      ctx2.arc(36, 78, 8, 0, Math.PI * 2);
      ctx2.arc(156, 78, 8, 0, Math.PI * 2);
      ctx2.fill();
      props["lunch_cart"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#a16207";
      rrect(ctx2, 10, 12, S * 2 - 20, 72, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      for (const [px3, col] of [[24, "#fecaca"], [78, "#bbf7d0"], [132, "#bfdbfe"]]) {
        ctx2.fillStyle = col;
        rrect(ctx2, px3, 22, 40, 52, 4);
        ctx2.fill();
        strokeOutline(ctx2, 1.8);
      }
      props["student_art_board"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 4, S);
      ctx2.fillStyle = "#8b5a33";
      rrect(ctx2, 10, 10, S * 4 - 20, 76, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.6);
      ctx2.fillStyle = "#1f4e3d";
      rrect(ctx2, 22, 20, S * 4 - 44, 54, 4);
      ctx2.fill();
      ctx2.strokeStyle = "rgba(248, 250, 252, 0.85)";
      ctx2.lineWidth = 3;
      ctx2.beginPath();
      ctx2.moveTo(46, 36);
      ctx2.lineTo(148, 36);
      ctx2.moveTo(46, 52);
      ctx2.lineTo(116, 52);
      ctx2.stroke();
      props["blackboard"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      shadowEllipse(ctx2, S, 82, 74, 9);
      ctx2.fillStyle = "#a1683a";
      rrect(ctx2, 18, 22, S * 2 - 36, 58, 7);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#c48652";
      rrect(ctx2, 24, 28, S * 2 - 48, 32, 5);
      ctx2.fill();
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 118, 34, 30, 18, 2);
      ctx2.fill();
      strokeOutline(ctx2, 1.5);
      props["teacher_desk"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      for (const dx of [12, 104]) {
        ctx2.fillStyle = "#d4a373";
        rrect(ctx2, dx, 20, 76, 48, 6);
        ctx2.fill();
        strokeOutline(ctx2, 2.2);
        ctx2.fillStyle = "#a1683a";
        rrect(ctx2, dx + 14, 70, 48, 16, 4);
        ctx2.fill();
        strokeOutline(ctx2, 2);
      }
      props["school_desk"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#2563eb";
      rrect(ctx2, 24, 56, 48, 30, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.strokeStyle = "#16a34a";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.moveTo(32, 56);
      ctx2.lineTo(32, 16);
      ctx2.moveTo(64, 56);
      ctx2.lineTo(64, 16);
      ctx2.stroke();
      ctx2.fillStyle = "#22c55e";
      ctx2.beginPath();
      ctx2.arc(48, 38, 18, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#8b5cf6";
      ctx2.beginPath();
      ctx2.arc(36, 24, 10, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      ctx2.fillStyle = "#ec4899";
      ctx2.beginPath();
      ctx2.arc(60, 32, 10, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["morning_glory_pot"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S * 2);
      ctx2.fillStyle = "#b98350";
      rrect(ctx2, 14, 16, 68, 160, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      for (const [ry, col] of [[28, "#ef4444"], [74, "#1e293b"], [120, "#3b82f6"]]) {
        ctx2.fillStyle = col;
        rrect(ctx2, 24, ry, 48, 34, 6);
        ctx2.fill();
        strokeOutline(ctx2, 2);
      }
      props["randoseru_shelf"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S * 2);
      ctx2.fillStyle = "#334155";
      rrect(ctx2, 16, 24, S * 3 - 32, S * 2 - 48, 10);
      ctx2.fill();
      strokeOutline(ctx2, 2.6);
      ctx2.fillStyle = "#475569";
      rrect(ctx2, 26, 34, S * 3 - 52, S * 2 - 74, 6);
      ctx2.fill();
      ctx2.fillStyle = "#bae6fd";
      rrect(ctx2, 176, 52, 46, 46, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["science_table"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#1e293b";
      rrect(ctx2, 24, 68, 48, 18, 5);
      ctx2.fill();
      ctx2.fillStyle = "#cbd5e1";
      rrect(ctx2, 54, 24, 12, 48, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#f8fafc";
      rrect(ctx2, 32, 16, 22, 34, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["microscope"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 12, 18, S * 2 - 24, 64, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#7dd3fc";
      rrect(ctx2, 20, 26, S * 2 - 40, 48, 5);
      ctx2.fill();
      ctx2.fillStyle = "#22c55e";
      ctx2.beginPath();
      ctx2.arc(40, 58, 12, 0, Math.PI * 2);
      ctx2.arc(136, 56, 14, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#f97316";
      ctx2.beginPath();
      ctx2.ellipse(82, 44, 8, 4, 0, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#facc15";
      ctx2.beginPath();
      ctx2.ellipse(110, 54, 8, 4, 0, 0, Math.PI * 2);
      ctx2.fill();
      props["medaka_tank"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#7a4b2a";
      rrect(ctx2, 28, 72, 40, 14, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#38bdf8";
      ctx2.beginPath();
      ctx2.arc(48, 42, 26, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#22c55e";
      ctx2.beginPath();
      ctx2.arc(40, 38, 10, 0, Math.PI * 2);
      ctx2.arc(58, 48, 8, 0, Math.PI * 2);
      ctx2.fill();
      props["school_globe"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#bae6fd";
      rrect(ctx2, 30, 42, 36, 44, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#a16207";
      ctx2.beginPath();
      ctx2.arc(48, 42, 12, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#a855f7";
      ctx2.beginPath();
      ctx2.arc(48, 24, 16, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["hyacinth_jar"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S * 2);
      shadowEllipse(ctx2, S * 1.5, 168, 110, 14);
      ctx2.fillStyle = "#1e293b";
      rrect(ctx2, 20, 18, S * 3 - 40, 120, 18);
      ctx2.fill();
      strokeOutline(ctx2, 2.6);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 32, 108, S * 3 - 96, 26, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      for (let x = 42; x < S * 3 - 76; x += 18) {
        ctx2.fillStyle = "#0f172a";
        ctx2.fillRect(x, 108, 9, 15);
      }
      ctx2.fillStyle = "#8b5a33";
      rrect(ctx2, 64, 146, 84, 24, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      props["grand_piano"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#8b5a33";
      rrect(ctx2, 14, 22, S * 2 - 28, 54, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      const bars = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#8b5cf6"];
      for (let i = 0; i < 6; i++) {
        ctx2.fillStyle = bars[i];
        rrect(ctx2, 24 + i * 24, 28, 18, 42 - i * 3, 3);
        ctx2.fill();
        strokeOutline(ctx2, 1.6);
      }
      props["xylophone"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#334155";
      rrect(ctx2, 43, 46, 10, 40, 3);
      ctx2.fill();
      ctx2.fillStyle = "#475569";
      rrect(ctx2, 18, 16, 60, 36, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 24, 22, 48, 24, 3);
      ctx2.fill();
      props["music_stand"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#8b5a33";
      rrect(ctx2, 10, 10, S * 2 - 20, 76, 7);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#5c3c22";
      rrect(ctx2, 18, 18, S * 2 - 36, 26, 3);
      ctx2.fill();
      rrect(ctx2, 18, 50, S * 2 - 36, 26, 3);
      ctx2.fill();
      const bCols = ["#ef4444", "#3b82f6", "#facc15", "#22c55e", "#ec4899", "#8b5cf6", "#f97316"];
      for (let i = 0; i < 7; i++) {
        ctx2.fillStyle = bCols[i];
        rrect(ctx2, 22 + i * 21, 20, 16, 22, 2);
        ctx2.fill();
        ctx2.fillStyle = bCols[(i + 3) % 7];
        rrect(ctx2, 22 + i * 21, 52, 16, 22, 2);
        ctx2.fill();
      }
      props["bookshelf_tall"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S * 2);
      shadowEllipse(ctx2, S * 1.5, 162, 114, 14);
      ctx2.fillStyle = "#c48652";
      rrect(ctx2, 18, 30, S * 3 - 36, S * 2 - 60, 10);
      ctx2.fill();
      strokeOutline(ctx2, 2.6);
      ctx2.fillStyle = "#e2b382";
      rrect(ctx2, 28, 40, S * 3 - 56, S * 2 - 84, 6);
      ctx2.fill();
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 56, 62, 60, 44, 4);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      ctx2.fillStyle = "#dbeafe";
      rrect(ctx2, 156, 68, 60, 44, 4);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["study_table"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S * 2);
      ctx2.fillStyle = "#94a3b8";
      rrect(ctx2, 18, 30, S * 3 - 36, S * 2 - 60, 10);
      ctx2.fill();
      strokeOutline(ctx2, 2.5);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 26, 38, S * 3 - 52, S * 2 - 76, 6);
      ctx2.fill();
      ctx2.fillStyle = "#93c5fd";
      rrect(ctx2, 110, 38, 144, S * 2 - 76, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#fef3c7";
      rrect(ctx2, 36, 52, 54, 72, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["infirmary_bed"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S * 2);
      ctx2.fillStyle = "#e2e8f0";
      rrect(ctx2, 18, 138, 60, 40, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 43, 24, 10, 120, 3);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#3b82f6";
      rrect(ctx2, 26, 30, 40, 12, 4);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["height_scale"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 20, 10, 56, 76, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#1e293b";
      ctx2.beginPath();
      ctx2.arc(48, 28, 10, 0.2 * Math.PI, 1.8 * Math.PI);
      ctx2.lineWidth = 4;
      ctx2.strokeStyle = "#1e293b";
      ctx2.stroke();
      ctx2.fillRect(34, 48, 10, 10);
      ctx2.fillRect(52, 48, 10, 10);
      props["eye_chart"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#e2e8f0";
      rrect(ctx2, 12, 20, S * 2 - 24, 62, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 64, 28, 64, 42, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#ef4444";
      ctx2.fillRect(92, 36, 8, 26);
      ctx2.fillRect(83, 45, 26, 8);
      props["first_aid_desk"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S);
      ctx2.fillStyle = "#f5ead6";
      rrect(ctx2, 10, 16, S * 3 - 20, 68, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#334155";
      rrect(ctx2, 24, 26, 76, 48, 6);
      ctx2.fill();
      ctx2.fillStyle = "#e07a5f";
      ctx2.beginPath();
      ctx2.arc(52, 50, 14, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#d4a373";
      rrect(ctx2, 120, 28, 130, 44, 5);
      ctx2.fill();
      props["home_kitchen_counter"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#e2e8f0";
      rrect(ctx2, 12, 18, S * 2 - 24, 64, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#bae6fd";
      rrect(ctx2, 28, 30, S * 2 - 56, 38, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#64748b";
      rrect(ctx2, 90, 14, 12, 22, 4);
      ctx2.fill();
      props["home_sink"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#f8fafc";
      rrect(ctx2, 44, 10, 104, 78, 10);
      ctx2.fill();
      strokeOutline(ctx2, 2.5);
      ctx2.strokeStyle = "#cbd5e1";
      ctx2.lineWidth = 3;
      ctx2.beginPath();
      ctx2.moveTo(46, 42);
      ctx2.lineTo(146, 42);
      ctx2.stroke();
      ctx2.fillStyle = "#94a3b8";
      rrect(ctx2, 130, 20, 6, 16, 2);
      ctx2.fill();
      rrect(ctx2, 130, 50, 6, 22, 2);
      ctx2.fill();
      props["home_fridge"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#b98350";
      rrect(ctx2, 16, 12, S * 2 - 32, 74, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#dff3ff";
      rrect(ctx2, 26, 22, 62, 54, 4);
      ctx2.fill();
      rrect(ctx2, 104, 22, 62, 54, 4);
      ctx2.fill();
      ctx2.fillStyle = "#ffffff";
      ctx2.beginPath();
      ctx2.arc(57, 48, 14, 0, Math.PI * 2);
      ctx2.arc(135, 48, 14, 0, Math.PI * 2);
      ctx2.fill();
      props["home_cupboard"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S * 2);
      shadowEllipse(ctx2, S * 1.5, 160, 110, 16);
      ctx2.fillStyle = "#c48652";
      rrect(ctx2, 32, 34, S * 3 - 64, S * 2 - 68, 14);
      ctx2.fill();
      strokeOutline(ctx2, 2.6);
      ctx2.fillStyle = "#e5b98a";
      rrect(ctx2, 44, 46, S * 3 - 88, S * 2 - 92, 8);
      ctx2.fill();
      for (const [px3, py] of [[92, 78], [194, 78], [92, 114], [194, 114]]) {
        ctx2.fillStyle = "#ffffff";
        ctx2.beginPath();
        ctx2.arc(px3, py, 12, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline(ctx2, 1.5);
      }
      props["home_dining_table"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#eff6ff";
      rrect(ctx2, 16, 16, S * 2 - 32, 68, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#bae6fd";
      ctx2.beginPath();
      ctx2.ellipse(96, 54, 42, 20, 0, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["home_washbasin"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#f8fafc";
      rrect(ctx2, 48, 12, 96, 74, 10);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#38bdf8";
      ctx2.beginPath();
      ctx2.arc(96, 54, 22, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      props["home_washing_machine"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S * 2);
      ctx2.fillStyle = "#e0f2fe";
      rrect(ctx2, 16, 18, S * 3 - 32, S * 2 - 36, 18);
      ctx2.fill();
      strokeOutline(ctx2, 2.6);
      ctx2.fillStyle = "#7dd3fc";
      rrect(ctx2, 32, 34, S * 3 - 64, S * 2 - 68, 12);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#facc15";
      ctx2.beginPath();
      ctx2.arc(210, 96, 12, 0, Math.PI * 2);
      ctx2.fill();
      props["home_bathtub"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#f8fafc";
      rrect(ctx2, 28, 20, 40, 56, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#fde047";
      rrect(ctx2, 38, 36, 20, 24, 3);
      ctx2.fill();
      strokeOutline(ctx2, 1.6);
      props["home_light_switch"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#9c6644";
      ctx2.beginPath();
      ctx2.arc(48, 48, 28, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#fffdf5";
      ctx2.beginPath();
      ctx2.arc(48, 48, 22, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.strokeStyle = "#334155";
      ctx2.lineWidth = 3;
      ctx2.beginPath();
      ctx2.moveTo(48, 48);
      ctx2.lineTo(48, 34);
      ctx2.moveTo(48, 48);
      ctx2.lineTo(60, 48);
      ctx2.stroke();
      props["home_wall_clock"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#f8fafc";
      rrect(ctx2, 28, 22, 40, 52, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2.2);
      ctx2.fillStyle = "#1e293b";
      ctx2.fillRect(38, 34, 6, 10);
      ctx2.fillRect(52, 34, 6, 10);
      ctx2.fillRect(38, 52, 6, 10);
      ctx2.fillRect(52, 52, 6, 10);
      props["home_outlet"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S);
      shadowEllipse(ctx2, S * 1.5, 84, 126, 8);
      ctx2.fillStyle = "#e07a5f";
      rrect(ctx2, 16, 18, S * 3 - 32, 62, 12);
      ctx2.fill();
      strokeOutline(ctx2, 2.5);
      ctx2.fillStyle = "#f4a288";
      rrect(ctx2, 36, 40, S * 3 - 72, 34, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["home_sofa"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#9c683e";
      rrect(ctx2, 14, 12, S * 2 - 28, 72, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#bae6fd";
      rrect(ctx2, 24, 22, S * 2 - 48, 52, 4);
      ctx2.fill();
      ctx2.strokeStyle = "#ffffff";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.moveTo(S, 22);
      ctx2.lineTo(S, 74);
      ctx2.stroke();
      props["home_window_spot"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S * 2);
      ctx2.fillStyle = "#c48652";
      rrect(ctx2, 16, 16, 64, 160, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.5);
      ctx2.fillStyle = "#8b5a33";
      rrect(ctx2, 24, 28, 48, 136, 4);
      ctx2.fill();
      ctx2.fillStyle = "#facc15";
      ctx2.beginPath();
      ctx2.arc(62, 96, 5, 0, Math.PI * 2);
      ctx2.fill();
      props["home_cleaning_closet"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S * 2);
      ctx2.fillStyle = "#b98350";
      rrect(ctx2, 16, 18, 64, 156, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.4);
      ctx2.fillStyle = "#3b82f6";
      rrect(ctx2, 28, 34, 40, 32, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#ef4444";
      rrect(ctx2, 28, 78, 40, 24, 5);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["home_shoe_shelf"] = c;
    }
    {
      const [c, ctx2] = makeHi(S, S);
      ctx2.fillStyle = "#3b82f6";
      rrect(ctx2, 20, 44, 24, 34, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      rrect(ctx2, 52, 44, 24, 34, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      props["home_genkan_shoes"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 3, S * 2);
      shadowEllipse(ctx2, S * 1.5, 168, 120, 12);
      ctx2.fillStyle = "#b98350";
      rrect(ctx2, 20, 20, S * 3 - 40, S * 2 - 42, 10);
      ctx2.fill();
      strokeOutline(ctx2, 2.6);
      ctx2.fillStyle = "#ffffff";
      rrect(ctx2, 32, 32, S * 3 - 64, S * 2 - 66, 6);
      ctx2.fill();
      ctx2.fillStyle = "#fb7185";
      rrect(ctx2, 32, 82, S * 3 - 64, S * 2 - 116, 6);
      ctx2.fill();
      strokeOutline(ctx2, 2);
      ctx2.fillStyle = "#fef3c7";
      rrect(ctx2, 64, 42, 64, 30, 8);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      rrect(ctx2, 160, 42, 64, 30, 8);
      ctx2.fill();
      strokeOutline(ctx2, 1.8);
      props["home_bed"] = c;
    }
    {
      const [c, ctx2] = makeHi(S * 2, S);
      ctx2.fillStyle = "#b98350";
      rrect(ctx2, 16, 12, S * 2 - 32, 74, 8);
      ctx2.fill();
      strokeOutline(ctx2, 2.5);
      ctx2.strokeStyle = "#7a4b2a";
      ctx2.lineWidth = 3;
      ctx2.beginPath();
      ctx2.moveTo(S, 14);
      ctx2.lineTo(S, 84);
      ctx2.stroke();
      ctx2.fillStyle = "#facc15";
      ctx2.beginPath();
      ctx2.arc(S - 10, 48, 4, 0, Math.PI * 2);
      ctx2.arc(S + 10, 48, 4, 0, Math.PI * 2);
      ctx2.fill();
      props["home_closet"] = c;
    }
    props["npc_baker"] = drawIllustratedNpc("#6b3e26", "#ffffff", "#e87846", "#ffffff", "#5b4636");
    props["npc_station"] = drawIllustratedNpc("#2c313d", "#1e3a5f", "#2c5d8f", "#facc15", "#1e293b");
    props["npc_police"] = drawIllustratedNpc("#222831", "#1e3a5f", "#284a7e", "#f6ad55", "#1e293b");
    props["npc_firefighter"] = drawIllustratedNpc("#332924", "#dc2626", "#ef4444", "#facc15", "#334155");
    props["npc_librarian"] = drawIllustratedNpc("#5c3d2e", null, "#8c6248", "#f5ebd8", "#4a3a30");
    props["npc_teacher"] = drawIllustratedNpc("#3b2f2f", null, "#3f7d58", "#fff8e7", "#374151");
    props["npc_kid"] = drawIllustratedNpc("#7a4420", "#f59e0b", "#fb923c", "#fef3c7", "#3b82f6");
    props["npc_shopper"] = drawIllustratedNpc("#6e473b", null, "#d96e8c", "#ffe4ec", "#4b5563");
    props["npc_elder"] = drawIllustratedNpc("#cbd5e1", "#8b5a33", "#528065", "#e2f0e6", "#475569");
    props["npc_nurse"] = drawIllustratedNpc("#5c3d2e", null, "#ffffff", "#f472b6", "#f8fafc");
    props["npc_music"] = drawIllustratedNpc("#3b2f2f", null, "#7c3aed", "#fde68a", "#334155");
    props["npc_student1"] = drawIllustratedNpc("#4a3525", null, "#38bdf8", "#ffffff", "#1e3a8a");
    props["npc_student2"] = drawIllustratedNpc("#6b3e26", null, "#fb7185", "#fef3c7", "#475569");
    props["npc_gardener"] = drawIllustratedNpc("#5c4033", "#eab308", "#16a34a", "#fef08a", "#4b5563");
    props["npc_veggie"] = drawIllustratedNpc("#2c313d", "#16a34a", "#22c55e", "#ffffff", "#374151");
  }

  // src/engine/illustratedArt.ts
  var TILE_TEX_SIZE = 96;
  function makeHiCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext("2d");
    ctx2.imageSmoothingEnabled = true;
    ctx2.imageSmoothingQuality = "high";
    return [c, ctx2];
  }
  function rrect2(ctx2, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx2.beginPath();
    ctx2.moveTo(x + rad, y);
    ctx2.arcTo(x + w, y, x + w, y + h, rad);
    ctx2.arcTo(x + w, y + h, x, y + h, rad);
    ctx2.arcTo(x, y + h, x, y, rad);
    ctx2.arcTo(x, y, x + w, y, rad);
    ctx2.closePath();
  }
  function seeded(v, i) {
    const x = Math.sin((v + 1) * 127.1 + i * 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }
  function buildIllustratedTiles() {
    const out = {};
    const S = TILE_TEX_SIZE;
    const makeTile = (fn, count = 1) => {
      const arr = [];
      for (let v = 0; v < count; v++) {
        const [c, ctx2] = makeHiCanvas(S, S);
        fn(ctx2, v);
        arr.push(c);
      }
      return arr;
    };
    const drawGrassBase = (ctx2, v, dark = false) => {
      ctx2.fillStyle = dark ? "#639e52" : "#85cb67";
      ctx2.fillRect(0, 0, S, S);
      const cx = 28 + seeded(v, 1) * 40;
      const cy = 28 + seeded(v, 2) * 40;
      const rg = ctx2.createRadialGradient(cx, cy, 6, cx, cy, 40);
      rg.addColorStop(0, dark ? "rgba(130, 185, 96, 0.08)" : "rgba(218, 246, 158, 0.09)");
      rg.addColorStop(1, "rgba(255,255,255,0)");
      ctx2.fillStyle = rg;
      ctx2.fillRect(0, 0, S, S);
      const sx = 24 + seeded(v, 3) * 48;
      const sy = 24 + seeded(v, 4) * 48;
      const sg = ctx2.createRadialGradient(sx, sy, 4, sx, sy, 36);
      sg.addColorStop(0, dark ? "rgba(55, 102, 45, 0.07)" : "rgba(90, 158, 65, 0.06)");
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx2.fillStyle = sg;
      ctx2.fillRect(0, 0, S, S);
      const tuftCount = 4 + v % 3;
      for (let i = 0; i < tuftCount; i++) {
        const bx = 12 + seeded(v, 10 + i * 3) * (S - 24);
        const by = 14 + seeded(v, 11 + i * 3) * (S - 24);
        const scale = 0.75 + seeded(v, 12 + i * 3) * 0.45;
        ctx2.strokeStyle = dark ? "rgba(56, 102, 44, 0.52)" : "rgba(82, 148, 58, 0.44)";
        ctx2.lineWidth = 1.9;
        ctx2.lineCap = "round";
        ctx2.beginPath();
        ctx2.moveTo(bx, by + 4 * scale);
        ctx2.quadraticCurveTo(bx - 2.5 * scale, by - 1, bx - 4 * scale, by - 4 * scale);
        ctx2.moveTo(bx + 3 * scale, by + 4 * scale);
        ctx2.quadraticCurveTo(bx + 4 * scale, by - 1, bx + 6 * scale, by - 3 * scale);
        ctx2.stroke();
        ctx2.strokeStyle = dark ? "rgba(155, 210, 118, 0.35)" : "rgba(225, 252, 170, 0.42)";
        ctx2.lineWidth = 1.3;
        ctx2.beginPath();
        ctx2.moveTo(bx + 1.5, by + 2);
        ctx2.quadraticCurveTo(bx + 1.5, by - 2, bx + 2.2, by - 4.2 * scale);
        ctx2.stroke();
      }
    };
    out.grass = makeTile((ctx2, v) => drawGrassBase(ctx2, v, false), 6);
    out.forest_floor = makeTile((ctx2, v) => {
      drawGrassBase(ctx2, v, true);
      for (let i = 0; i < 3; i++) {
        const lx = 16 + seeded(v, 30 + i * 2) * (S - 32);
        const ly = 16 + seeded(v, 31 + i * 2) * (S - 32);
        ctx2.save();
        ctx2.translate(lx, ly);
        ctx2.rotate(seeded(v, 40 + i) * Math.PI);
        ctx2.fillStyle = i % 2 === 0 ? "#b67d47" : "#cf9655";
        ctx2.beginPath();
        ctx2.ellipse(0, 0, 4.5, 2.5, 0, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.restore();
      }
    }, 4);
    const drawGrassFlower = (ctx2, v, dark) => {
      drawGrassBase(ctx2, v, dark);
      const palettes = [
        { petal: "#fff8b8", core: "#f09432" },
        { petal: "#ffd4e5", core: "#e6648c" },
        { petal: "#ffffff", core: "#f7c948" },
        { petal: "#d9ecff", core: "#5a9be6" }
      ];
      for (let i = 0; i < 4; i++) {
        const fx = 16 + seeded(v, 50 + i * 3) * (S - 32);
        const fy = 16 + seeded(v, 51 + i * 3) * (S - 32);
        const p = palettes[(v + i) % palettes.length];
        ctx2.fillStyle = dark ? "#3e7a35" : "#539e45";
        ctx2.beginPath();
        ctx2.ellipse(fx - 3, fy + 3, 3.5, 2, -0.4, 0, Math.PI * 2);
        ctx2.ellipse(fx + 3, fy + 3, 3.5, 2, 0.4, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = p.petal;
        for (let a = 0; a < 5; a++) {
          const ang = a * Math.PI * 2 / 5 + v * 0.4;
          ctx2.beginPath();
          ctx2.arc(fx + Math.cos(ang) * 4.2, fy + Math.sin(ang) * 4.2, 3.2, 0, Math.PI * 2);
          ctx2.fill();
        }
        ctx2.fillStyle = p.core;
        ctx2.beginPath();
        ctx2.arc(fx, fy, 2.8, 0, Math.PI * 2);
        ctx2.fill();
      }
    };
    out.grass_flower = [
      ...makeTile((ctx2, v) => drawGrassFlower(ctx2, v, false), 3),
      ...makeTile((ctx2, v) => drawGrassFlower(ctx2, v, true), 3)
    ];
    const drawClover = (ctx2, v, dark) => {
      drawGrassBase(ctx2, v + 2, dark);
      for (let i = 0; i < 5; i++) {
        const cx = 14 + seeded(v, 60 + i * 2) * (S - 28);
        const cy = 14 + seeded(v, 61 + i * 2) * (S - 28);
        ctx2.fillStyle = dark ? "#3d8236" : "#4e9b42";
        ctx2.beginPath();
        ctx2.arc(cx - 3.5, cy, 3.6, 0, Math.PI * 2);
        ctx2.arc(cx + 3.5, cy, 3.6, 0, Math.PI * 2);
        ctx2.arc(cx, cy - 3.5, 3.6, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = dark ? "#67b958" : "#7bd168";
        ctx2.beginPath();
        ctx2.arc(cx - 1.5, cy - 1.5, 1.5, 0, Math.PI * 2);
        ctx2.fill();
        if (i % 2 === 0) {
          ctx2.fillStyle = "#fbfef7";
          ctx2.beginPath();
          ctx2.arc(cx + 4, cy - 4, 2.5, 0, Math.PI * 2);
          ctx2.fill();
        }
      }
    };
    out.clover = [
      ...makeTile((ctx2, v) => drawClover(ctx2, v, false), 3),
      ...makeTile((ctx2, v) => drawClover(ctx2, v, true), 3)
    ];
    out.dirt_path = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#e4c592";
      ctx2.fillRect(0, 0, S, S);
      const cx = 24 + seeded(v, 1) * 48;
      const cy = 24 + seeded(v, 2) * 48;
      const rg = ctx2.createRadialGradient(cx, cy, 6, cx, cy, 38);
      rg.addColorStop(0, "rgba(248, 224, 180, 0.10)");
      rg.addColorStop(1, "rgba(255,255,255,0)");
      ctx2.fillStyle = rg;
      ctx2.fillRect(0, 0, S, S);
      ctx2.strokeStyle = "rgba(186, 146, 88, 0.22)";
      ctx2.lineWidth = 1.4;
      ctx2.lineCap = "round";
      for (let i = 0; i < 4; i++) {
        const gx = 14 + seeded(v, 64 + i * 2) * (S - 28);
        const gy = 14 + seeded(v, 65 + i * 2) * (S - 28);
        ctx2.beginPath();
        ctx2.moveTo(gx - 5, gy);
        ctx2.quadraticCurveTo(gx, gy + 1.5, gx + 6, gy - 0.5);
        ctx2.stroke();
      }
      for (let i = 0; i < 6; i++) {
        const px3 = 12 + seeded(v, 70 + i * 3) * (S - 24);
        const py = 12 + seeded(v, 71 + i * 3) * (S - 24);
        const r = 1.8 + seeded(v, 72 + i * 3) * 2.4;
        ctx2.fillStyle = i % 3 === 0 ? "rgba(255, 240, 210, 0.36)" : "rgba(182, 142, 86, 0.34)";
        ctx2.beginPath();
        ctx2.ellipse(px3, py, r * 1.25, r * 0.85, seeded(v, 80 + i), 0, Math.PI * 2);
        ctx2.fill();
      }
    }, 4);
    out.stone_plaza = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#d3c8b6";
      ctx2.fillRect(0, 0, S, S);
      const tones = ["#efe8dc", "#ebe2d3", "#f4eee4", "#e5dac7", "#ede4d5", "#e8decb"];
      const patterns = [
        [[2, 2, 44, 44], [50, 2, 44, 28], [50, 34, 44, 60], [2, 50, 44, 44]],
        [[2, 2, 56, 44], [62, 2, 32, 44], [2, 50, 32, 44], [38, 50, 56, 44]],
        [[2, 2, 44, 58], [50, 2, 44, 44], [2, 64, 44, 30], [50, 50, 44, 44]],
        [[2, 2, 28, 44], [34, 2, 60, 44], [2, 50, 44, 44], [50, 50, 44, 44]],
        [[2, 2, 44, 30], [2, 36, 44, 58], [50, 2, 44, 44], [50, 50, 44, 44]],
        [[2, 2, 44, 44], [50, 2, 44, 44], [2, 50, 58, 44], [64, 50, 30, 44]]
      ];
      const rects = patterns[v % patterns.length];
      rects.forEach(([x, y, w, h], idx) => {
        const col = tones[(v * 3 + idx * 5) % tones.length];
        ctx2.fillStyle = col;
        rrect2(ctx2, x, y, w, h, 8);
        ctx2.fill();
        ctx2.fillStyle = "rgba(255, 253, 248, 0.55)";
        rrect2(ctx2, x + 3, y + 2, w - 6, 4, 2);
        ctx2.fill();
        ctx2.fillStyle = "rgba(150, 134, 112, 0.16)";
        rrect2(ctx2, x + 2, y + h - 5, w - 4, 3, 2);
        ctx2.fill();
        ctx2.strokeStyle = "rgba(138, 120, 98, 0.25)";
        ctx2.lineWidth = 1.6;
        rrect2(ctx2, x, y, w, h, 8);
        ctx2.stroke();
      });
      if (v % 2 === 1) {
        ctx2.fillStyle = "rgba(132, 165, 102, 0.35)";
        ctx2.beginPath();
        ctx2.arc(48, 48, 3.2, 0, Math.PI * 2);
        ctx2.fill();
      }
    }, 6);
    out.stone_trim = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#c5b49e";
      ctx2.fillRect(0, 0, S, S);
      const brickCols = ["#e6d7c2", "#ded0b9", "#ebdcca", "#d8c8b0"];
      for (let row = 0; row < 2; row++) {
        const oy = row * 48;
        const ox = row === 0 ? 0 : 24;
        for (let col = -1; col < 3; col++) {
          const bx = col * 48 + ox + 2;
          const by = oy + 2;
          ctx2.fillStyle = brickCols[(row + col + v + 4) % brickCols.length];
          rrect2(ctx2, bx, by, 44, 44, 6);
          ctx2.fill();
          ctx2.fillStyle = "rgba(255,250,240,0.4)";
          ctx2.fillRect(bx + 4, by + 3, 36, 3);
          ctx2.strokeStyle = "rgba(128, 108, 86, 0.24)";
          ctx2.lineWidth = 1.5;
          rrect2(ctx2, bx, by, 44, 44, 6);
          ctx2.stroke();
        }
      }
    }, 4);
    out.residential_road = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#dfd3bf";
      ctx2.fillRect(0, 0, S, S);
      for (let i = 0; i < 6; i++) {
        const rx = 10 + seeded(v, 90 + i * 2) * (S - 20);
        const ry = 10 + seeded(v, 91 + i * 2) * (S - 20);
        ctx2.fillStyle = i % 2 === 0 ? "rgba(255, 250, 240, 0.32)" : "rgba(166, 146, 120, 0.18)";
        rrect2(ctx2, rx - 8, ry - 4, 16, 9, 4);
        ctx2.fill();
      }
    }, 4);
    out.arcade_floor = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#f5dec6";
      ctx2.fillRect(0, 0, S, S);
      const warmTile = v === 0 ? "#edd0b0" : "#ead4ba";
      ctx2.fillStyle = warmTile;
      rrect2(ctx2, 2, 2, 44, 44, 5);
      ctx2.fill();
      rrect2(ctx2, 50, 50, 44, 44, 5);
      ctx2.fill();
      ctx2.fillStyle = "#f9e7d3";
      rrect2(ctx2, 50, 2, 44, 44, 5);
      ctx2.fill();
      rrect2(ctx2, 2, 50, 44, 44, 5);
      ctx2.fill();
      ctx2.strokeStyle = "rgba(176, 128, 88, 0.28)";
      ctx2.lineWidth = 1.6;
      ctx2.strokeRect(1, 1, 46, 46);
      ctx2.strokeRect(49, 49, 46, 46);
    }, 2);
    out.water = makeTile((ctx2, v) => {
      const g = ctx2.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, "#5dc0ea");
      g.addColorStop(1, "#48a5d6");
      ctx2.fillStyle = g;
      ctx2.fillRect(0, 0, S, S);
      const cx = 24 + v * 20 % 48;
      const rg = ctx2.createRadialGradient(cx, 48, 4, cx, 48, 32);
      rg.addColorStop(0, "rgba(175, 238, 255, 0.25)");
      rg.addColorStop(1, "rgba(175, 238, 255, 0)");
      ctx2.fillStyle = rg;
      ctx2.fillRect(0, 0, S, S);
      const shift = v * 22;
      ctx2.strokeStyle = "rgba(235, 251, 255, 0.65)";
      ctx2.lineWidth = 3.2;
      ctx2.lineCap = "round";
      for (const [wx, wy] of [[(12 + shift) % 68, 26], [(48 + shift) % 68, 66]]) {
        ctx2.beginPath();
        ctx2.moveTo(wx, wy);
        ctx2.quadraticCurveTo(wx + 12, wy - 6, wx + 24, wy);
        ctx2.stroke();
      }
    }, 4);
    out.dock = makeTile((ctx2) => {
      ctx2.fillStyle = "#b97f4a";
      ctx2.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 24) {
        const g = ctx2.createLinearGradient(0, y, 0, y + 24);
        g.addColorStop(0, "#d59a63");
        g.addColorStop(1, "#b1743e");
        ctx2.fillStyle = g;
        ctx2.fillRect(0, y + 2, S, 20);
        ctx2.fillStyle = "#7c4d25";
        ctx2.fillRect(0, y, S, 2.5);
        ctx2.strokeStyle = "rgba(110, 65, 28, 0.28)";
        ctx2.lineWidth = 1.5;
        ctx2.beginPath();
        ctx2.moveTo(14, y + 10);
        ctx2.lineTo(74, y + 12);
        ctx2.stroke();
        ctx2.fillStyle = "#5c3618";
        ctx2.beginPath();
        ctx2.arc(12, y + 12, 2.6, 0, Math.PI * 2);
        ctx2.arc(S - 12, y + 12, 2.6, 0, Math.PI * 2);
        ctx2.fill();
      }
    });
    out.bridge = makeTile((ctx2) => {
      ctx2.fillStyle = "#c58a50";
      ctx2.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 24) {
        const g = ctx2.createLinearGradient(0, y, 0, y + 24);
        g.addColorStop(0, "#dba268");
        g.addColorStop(1, "#bd8148");
        ctx2.fillStyle = g;
        ctx2.fillRect(8, y + 2, S - 16, 20);
        ctx2.fillStyle = "#805026";
        ctx2.fillRect(8, y, S - 16, 2.5);
      }
      ctx2.fillStyle = "#6f421c";
      ctx2.fillRect(0, 0, 9, S);
      ctx2.fillRect(S - 9, 0, 9, S);
      ctx2.fillStyle = "#a46936";
      ctx2.fillRect(2, 0, 4, S);
      ctx2.fillRect(S - 6, 0, 4, S);
    });
    out.sand = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#f2da9f";
      ctx2.fillRect(0, 0, S, S);
      const rg = ctx2.createRadialGradient(48, 48, 6, 48, 48, 40);
      rg.addColorStop(0, "rgba(255, 248, 222, 0.35)");
      rg.addColorStop(1, "rgba(255,255,255,0)");
      ctx2.fillStyle = rg;
      ctx2.fillRect(0, 0, S, S);
      for (let i = 0; i < 6; i++) {
        const x = 12 + seeded(v, 110 + i * 2) * (S - 24);
        const y = 12 + seeded(v, 111 + i * 2) * (S - 24);
        ctx2.fillStyle = i % 2 === 0 ? "rgba(182, 142, 74, 0.35)" : "rgba(255, 250, 232, 0.55)";
        ctx2.beginPath();
        ctx2.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx2.fill();
      }
    }, 4);
    out.wood_floor = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#e2be8f";
      ctx2.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 32) {
        ctx2.fillStyle = (y / 32 + v) % 2 === 0 ? "#e9c99d" : "#dfb886";
        ctx2.fillRect(0, y + 2, S, 29);
        ctx2.fillStyle = "#c29864";
        ctx2.fillRect(0, y, S, 2.5);
        ctx2.fillRect(y === 32 ? 36 : 68, y, 2.5, 32);
      }
    });
    out.school_ground = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#ead099";
      ctx2.fillRect(0, 0, S, S);
      for (let i = 0; i < 5; i++) {
        const x = 12 + seeded(v, 130 + i * 2) * (S - 24);
        const y = 12 + seeded(v, 131 + i * 2) * (S - 24);
        ctx2.fillStyle = i % 2 === 0 ? "rgba(190, 152, 92, 0.3)" : "rgba(255, 245, 215, 0.35)";
        ctx2.beginPath();
        ctx2.ellipse(x, y, 5, 2.5, 0, 0, Math.PI * 2);
        ctx2.fill();
      }
    }, 4);
    out.asphalt = makeTile((ctx2, v) => {
      ctx2.fillStyle = "#8b95a2";
      ctx2.fillRect(0, 0, S, S);
      for (let i = 0; i < 6; i++) {
        const x = 10 + seeded(v, 150 + i * 2) * (S - 20);
        const y = 10 + seeded(v, 151 + i * 2) * (S - 20);
        ctx2.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.09)" : "rgba(40,48,60,0.12)";
        ctx2.beginPath();
        ctx2.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx2.fill();
      }
    }, 4);
    out.crosswalk = makeTile((ctx2) => {
      ctx2.fillStyle = "#87919e";
      ctx2.fillRect(0, 0, S, S);
      ctx2.fillStyle = "#fbfcfe";
      rrect2(ctx2, 8, 12, 80, 22, 4);
      ctx2.fill();
      rrect2(ctx2, 8, 54, 80, 22, 4);
      ctx2.fill();
      ctx2.fillStyle = "rgba(135, 145, 158, 0.14)";
      ctx2.fillRect(10, 30, 76, 4);
      ctx2.fillRect(10, 72, 76, 4);
    });
    out.platform = makeTile((ctx2) => {
      ctx2.fillStyle = "#d7dbe0";
      ctx2.fillRect(0, 0, S, S);
      ctx2.fillStyle = "#c4c9d1";
      ctx2.fillRect(0, 0, S, 6);
      ctx2.fillStyle = "#f5ca45";
      ctx2.fillRect(0, 70, S, 18);
      ctx2.fillStyle = "#e0ae24";
      for (let x = 8; x < S; x += 18) {
        rrect2(ctx2, x, 73, 10, 4, 2);
        ctx2.fill();
        rrect2(ctx2, x, 81, 10, 4, 2);
        ctx2.fill();
      }
      ctx2.fillStyle = "#9aa1ac";
      ctx2.fillRect(0, 88, S, 8);
    });
    out.rail_track = makeTile((ctx2) => {
      ctx2.fillStyle = "#958d84";
      ctx2.fillRect(0, 0, S, S);
      for (let i = 0; i < 16; i++) {
        ctx2.fillStyle = i % 2 === 0 ? "#a79f96" : "#817970";
        ctx2.beginPath();
        ctx2.arc((i * 19 + 7) % S, (i * 29 + 11) % S, 2.2, 0, Math.PI * 2);
        ctx2.fill();
      }
      for (let x = 8; x < S; x += 24) {
        ctx2.fillStyle = "#6e5038";
        rrect2(ctx2, x, 12, 12, 72, 3);
        ctx2.fill();
      }
      ctx2.fillStyle = "#cfd7df";
      ctx2.fillRect(0, 24, S, 10);
      ctx2.fillRect(0, 62, S, 10);
      ctx2.fillStyle = "#7b8590";
      ctx2.fillRect(0, 32, S, 4);
      ctx2.fillRect(0, 70, S, 4);
    });
    out.school_hall_floor = makeTile((ctx2) => {
      ctx2.fillStyle = "#e4be8b";
      ctx2.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 32) {
        ctx2.fillStyle = y === 32 ? "#ebd0a5" : "#e0b884";
        ctx2.fillRect(0, y + 2, S, 28);
        ctx2.fillStyle = "#c69860";
        ctx2.fillRect(0, y, S, 3);
      }
    });
    out.school_class_floor = makeTile((ctx2) => {
      ctx2.fillStyle = "#f1dbb4";
      ctx2.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 32) {
        ctx2.fillStyle = y === 32 ? "#f7e6c8" : "#edd5ab";
        ctx2.fillRect(0, y + 2, S, 28);
        ctx2.fillStyle = "#d7ba8b";
        ctx2.fillRect(0, y, S, 3);
      }
    });
    out.school_entrance_tile = makeTile((ctx2) => {
      ctx2.fillStyle = "#d5dce3";
      ctx2.fillRect(0, 0, S, S);
      ctx2.fillStyle = "#e3e8ee";
      rrect2(ctx2, 4, 4, 40, 40, 6);
      ctx2.fill();
      rrect2(ctx2, 52, 52, 40, 40, 6);
      ctx2.fill();
      ctx2.strokeStyle = "#bcc5cf";
      ctx2.lineWidth = 2;
      ctx2.strokeRect(1, 1, 46, 46);
      ctx2.strokeRect(49, 49, 46, 46);
    });
    out.school_wall = makeTile((ctx2) => {
      ctx2.fillStyle = "#526072";
      ctx2.fillRect(0, 0, S, 12);
      const g = ctx2.createLinearGradient(0, 12, 0, 60);
      g.addColorStop(0, "#fbf6ea");
      g.addColorStop(1, "#f0e7d4");
      ctx2.fillStyle = g;
      ctx2.fillRect(0, 12, S, 48);
      ctx2.fillStyle = "#cbb99d";
      ctx2.fillRect(0, 60, S, 6);
      ctx2.fillStyle = "#739895";
      ctx2.fillRect(0, 66, S, 26);
      ctx2.fillStyle = "#547370";
      ctx2.fillRect(0, 92, S, 4);
    });
    out.school_carpet = makeTile((ctx2) => {
      ctx2.fillStyle = "#a3d9c8";
      ctx2.fillRect(0, 0, S, S);
      ctx2.fillStyle = "#bce6d8";
      rrect2(ctx2, 6, 6, S - 12, S - 12, 10);
      ctx2.fill();
      ctx2.strokeStyle = "rgba(90, 155, 136, 0.35)";
      ctx2.lineWidth = 3;
      ctx2.stroke();
    });
    out.school_mat = makeTile((ctx2) => {
      ctx2.fillStyle = "#d5dce3";
      ctx2.fillRect(0, 0, S, S);
      ctx2.fillStyle = "#d97236";
      rrect2(ctx2, 8, 14, 80, 68, 12);
      ctx2.fill();
      ctx2.fillStyle = "#f29f5e";
      rrect2(ctx2, 16, 22, 64, 52, 8);
      ctx2.fill();
      ctx2.fillStyle = "#fff7e8";
      rrect2(ctx2, 34, 42, 28, 12, 6);
      ctx2.fill();
    });
    return out;
  }
  function applyIllustratedBrushup(tiles, props) {
    const illusTiles = buildIllustratedTiles();
    for (const [k, v] of Object.entries(illusTiles)) {
      tiles[k] = v;
    }
    registerIllustratedPropsAndNpcs(props);
  }

  // src/engine/townExtraProps.ts
  var INK2 = "#5c4332";
  function makeHi2(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext("2d");
    ctx2.imageSmoothingEnabled = true;
    ctx2.imageSmoothingQuality = "high";
    return [c, ctx2];
  }
  function rrect3(ctx2, x, y, w, h, r) {
    const safeW = Math.max(0.5, w);
    const safeH = Math.max(0.5, h);
    const rad = Math.max(0, Math.min(r, safeW / 2, safeH / 2));
    ctx2.beginPath();
    ctx2.moveTo(x + rad, y);
    ctx2.arcTo(x + safeW, y, x + safeW, y + safeH, rad);
    ctx2.arcTo(x + safeW, y + safeH, x, y + safeH, rad);
    ctx2.arcTo(x, y + safeH, x, y, rad);
    ctx2.arcTo(x, y, x + safeW, y, rad);
    ctx2.closePath();
  }
  function strokeOutline2(ctx2, width = 2.4) {
    ctx2.strokeStyle = INK2;
    ctx2.lineWidth = width;
    ctx2.lineJoin = "round";
    ctx2.stroke();
  }
  function shadowEllipse2(ctx2, cx, cy, rx, ry) {
    ctx2.fillStyle = "rgba(42, 32, 22, 0.18)";
    ctx2.beginPath();
    ctx2.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx2.fill();
  }
  function drawNpcIllustrated(hair, hat, top, accent, pants) {
    const [c, ctx2] = makeHi2(64, 96);
    ctx2.fillStyle = pants;
    rrect3(ctx2, 21, 66, 9, 20, 4);
    ctx2.fill();
    strokeOutline2(ctx2, 2);
    rrect3(ctx2, 34, 66, 9, 20, 4);
    ctx2.fill();
    strokeOutline2(ctx2, 2);
    ctx2.fillStyle = "#5c402e";
    rrect3(ctx2, 18, 82, 13, 8, 4);
    ctx2.fill();
    strokeOutline2(ctx2, 2);
    rrect3(ctx2, 33, 82, 13, 8, 4);
    ctx2.fill();
    strokeOutline2(ctx2, 2);
    ctx2.fillStyle = top;
    rrect3(ctx2, 11, 45, 9, 20, 4);
    ctx2.fill();
    strokeOutline2(ctx2, 2);
    rrect3(ctx2, 44, 45, 9, 20, 4);
    ctx2.fill();
    strokeOutline2(ctx2, 2);
    ctx2.fillStyle = "#ffe2ca";
    ctx2.beginPath();
    ctx2.arc(15.5, 65, 4, 0, Math.PI * 2);
    ctx2.arc(48.5, 65, 4, 0, Math.PI * 2);
    ctx2.fill();
    strokeOutline2(ctx2, 1.8);
    ctx2.fillStyle = top;
    rrect3(ctx2, 18, 42, 28, 28, 8);
    ctx2.fill();
    strokeOutline2(ctx2, 2.2);
    ctx2.fillStyle = accent;
    rrect3(ctx2, 24, 45, 16, 22, 5);
    ctx2.fill();
    ctx2.fillStyle = "#ffe5cf";
    ctx2.beginPath();
    ctx2.arc(32, 27, 16, 0, Math.PI * 2);
    ctx2.fill();
    strokeOutline2(ctx2, 2.2);
    ctx2.fillStyle = hair;
    ctx2.beginPath();
    ctx2.arc(32, 22, 16, Math.PI * 0.92, Math.PI * 2.08);
    ctx2.fill();
    strokeOutline2(ctx2, 2);
    if (hat) {
      ctx2.fillStyle = hat;
      rrect3(ctx2, 14, 7, 36, 12, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2);
      rrect3(ctx2, 20, 2, 24, 8, 4);
      ctx2.fill();
      strokeOutline2(ctx2, 2);
    }
    ctx2.fillStyle = "#2d1e18";
    ctx2.beginPath();
    ctx2.arc(26, 28, 2.5, 0, Math.PI * 2);
    ctx2.arc(38, 28, 2.5, 0, Math.PI * 2);
    ctx2.fill();
    ctx2.fillStyle = "#f8a599";
    ctx2.beginPath();
    ctx2.arc(21, 32, 2.8, 0, Math.PI * 2);
    ctx2.arc(43, 32, 2.8, 0, Math.PI * 2);
    ctx2.fill();
    return c;
  }
  function drawMiniShop(wTiles, hTiles, roof, roofStripe, wall, signBg, signSymbol, windowAccent) {
    const S = 96;
    const W = S * wTiles;
    const H = S * hTiles;
    const [c, ctx2] = makeHi2(W, H);
    shadowEllipse2(ctx2, W / 2, H - 10, W * 0.45, 12);
    ctx2.fillStyle = wall;
    rrect3(ctx2, 14, 34, W - 28, Math.max(24, H - 46), 12);
    ctx2.fill();
    strokeOutline2(ctx2, 3);
    ctx2.fillStyle = roof;
    rrect3(ctx2, 8, 14, W - 16, 32, 10);
    ctx2.fill();
    strokeOutline2(ctx2, 3);
    const stripeW = Math.max(18, Math.floor((W - 24) / 7));
    for (let x = 14, i = 0; x < W - 18; x += stripeW, i++) {
      const sw = Math.min(stripeW, W - 14 - x);
      if (sw <= 1) break;
      ctx2.fillStyle = i % 2 === 0 ? roof : roofStripe;
      rrect3(ctx2, x, 42, sw, 20, 4);
      ctx2.fill();
    }
    ctx2.strokeStyle = INK2;
    ctx2.lineWidth = 2.4;
    ctx2.strokeRect(14, 42, W - 28, 20);
    ctx2.fillStyle = signBg;
    rrect3(ctx2, W / 2 - 46, 6, 92, 30, 8);
    ctx2.fill();
    strokeOutline2(ctx2, 2.4);
    ctx2.font = "bold 19px sans-serif";
    ctx2.textAlign = "center";
    ctx2.textBaseline = "middle";
    ctx2.fillStyle = "#3f2e21";
    ctx2.fillText(signSymbol, W / 2, 22);
    if (H >= 140) {
      ctx2.fillStyle = "#bae6fd";
      rrect3(ctx2, 26, 74, W * 0.42, H - 94, 8);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = windowAccent;
      rrect3(ctx2, 34, H - 44, W * 0.34, 18, 5);
      ctx2.fill();
      ctx2.fillStyle = "#925e37";
      rrect3(ctx2, W - 26 - W * 0.28, 72, W * 0.28, H - 86, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#e0f2fe";
      rrect3(ctx2, W - 20 - W * 0.28, 80, W * 0.28 - 12, 28, 4);
      ctx2.fill();
    }
    return c;
  }
  function drawBadgeSign(bg, border, glyph, tall = false) {
    const S = 96;
    const [c, ctx2] = makeHi2(S, tall ? S * 2 : S);
    const H = tall ? S * 2 : S;
    shadowEllipse2(ctx2, S / 2, H - 10, 22, 7);
    ctx2.fillStyle = "#64748b";
    rrect3(ctx2, S / 2 - 5, H * 0.45, 10, H * 0.48, 3);
    ctx2.fill();
    strokeOutline2(ctx2, 2.2);
    ctx2.fillStyle = bg;
    rrect3(ctx2, 18, 12, 60, 52, 10);
    ctx2.fill();
    ctx2.strokeStyle = border;
    ctx2.lineWidth = 4;
    ctx2.stroke();
    strokeOutline2(ctx2, 2.2);
    ctx2.font = "bold 28px sans-serif";
    ctx2.textAlign = "center";
    ctx2.textBaseline = "middle";
    ctx2.fillStyle = "#1e293b";
    ctx2.fillText(glyph, S / 2, 39);
    return c;
  }
  function registerTownExtraProps(props) {
    const S = 96;
    {
      const [c, ctx2] = makeHi2(S, S);
      ctx2.fillStyle = "#94a3b8";
      rrect3(ctx2, 10, 26, 76, 44, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      for (let x = 18; x < 78; x += 12) {
        ctx2.fillStyle = "#334155";
        rrect3(ctx2, x, 34, 6, 28, 2);
        ctx2.fill();
      }
      props["equip_gutter"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S * 2, S);
      shadowEllipse2(ctx2, S, 78, 76, 8);
      for (const px3 of [26, 96, 166]) {
        ctx2.fillStyle = "#cbd5e1";
        rrect3(ctx2, px3 - 5, 36, 10, 44, 3);
        ctx2.fill();
        strokeOutline2(ctx2, 2.2);
      }
      ctx2.fillStyle = "#f8fafc";
      rrect3(ctx2, 12, 38, S * 2 - 24, 22, 5);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#e2e8f0";
      ctx2.fillRect(16, 46, S * 2 - 32, 6);
      props["equip_guardrail"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S, S);
      ctx2.fillStyle = "#64748b";
      rrect3(ctx2, 8, 20, 80, 56, 8);
      ctx2.fill();
      ctx2.fillStyle = "#ffffff";
      rrect3(ctx2, 14, 30, 68, 10, 3);
      ctx2.fill();
      rrect3(ctx2, 18, 56, 24, 8, 3);
      ctx2.fill();
      rrect3(ctx2, 54, 56, 24, 8, 3);
      ctx2.fill();
      props["equip_road_white_line"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S, S);
      shadowEllipse2(ctx2, 48, 82, 26, 7);
      for (const bx of [26, 56]) {
        ctx2.fillStyle = "#f8fafc";
        rrect3(ctx2, bx, 28, 14, 54, 7);
        ctx2.fill();
        strokeOutline2(ctx2, 2.2);
        ctx2.fillStyle = "#f59e0b";
        ctx2.fillRect(bx + 2, 42, 10, 10);
      }
      props["equip_bollard"] = c;
    }
    props["equip_road_sign_stop"] = drawBadgeSign("#ef4444", "#ffffff", "止");
    {
      const [c, ctx2] = makeHi2(S, S * 2);
      shadowEllipse2(ctx2, 48, 178, 22, 8);
      ctx2.fillStyle = "#94a3b8";
      rrect3(ctx2, 40, 14, 16, 164, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#64748b";
      rrect3(ctx2, 18, 32, 60, 8, 3);
      ctx2.fill();
      strokeOutline2(ctx2, 2);
      ctx2.fillStyle = "#cbd5e1";
      rrect3(ctx2, 30, 52, 36, 44, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#facc15";
      rrect3(ctx2, 40, 64, 16, 18, 3);
      ctx2.fill();
      props["equip_transformer"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S, S);
      ctx2.fillStyle = "#64748b";
      rrect3(ctx2, 10, 18, 76, 60, 8);
      ctx2.fill();
      ctx2.fillStyle = "#ffffff";
      rrect3(ctx2, 16, 40, 64, 16, 3);
      ctx2.fill();
      props["equip_stop_line"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S * 2, S);
      shadowEllipse2(ctx2, S, 80, 74, 9);
      ctx2.fillStyle = "#38bdf8";
      rrect3(ctx2, 18, 34, S * 2 - 36, 20, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#0284c7";
      rrect3(ctx2, 16, 54, S * 2 - 32, 16, 5);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#475569";
      ctx2.fillRect(28, 70, 10, 12);
      ctx2.fillRect(S * 2 - 38, 70, 10, 12);
      props["equip_bus_bench"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S, S);
      shadowEllipse2(ctx2, 48, 76, 22, 7);
      ctx2.fillStyle = "#334155";
      rrect3(ctx2, 26, 36, 44, 34, 8);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#fef08a";
      rrect3(ctx2, 34, 44, 28, 16, 4);
      ctx2.fill();
      props["equip_road_reflector"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S, S);
      ctx2.fillStyle = "#2563eb";
      rrect3(ctx2, 18, 28, 60, 44, 8);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#e0f2fe";
      ctx2.beginPath();
      ctx2.arc(48, 50, 15, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline2(ctx2, 2);
      ctx2.strokeStyle = "#ef4444";
      ctx2.lineWidth = 2.5;
      ctx2.beginPath();
      ctx2.moveTo(48, 50);
      ctx2.lineTo(56, 42);
      ctx2.stroke();
      props["equip_water_meter"] = c;
    }
    props["equip_hydrant_sign"] = drawBadgeSign("#ef4444", "#facc15", "消");
    props["equip_acoustic_signal"] = drawBadgeSign("#334155", "#22c55e", "🔊", true);
    {
      const [c, ctx2] = makeHi2(S, S);
      ctx2.fillStyle = "#64748b";
      rrect3(ctx2, 18, 24, 60, 50, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      ctx2.fillStyle = "#0ea5e9";
      for (let y = 32; y <= 62; y += 12) {
        ctx2.fillRect(26, y, 44, 6);
      }
      props["equip_storm_grate"] = c;
    }
    props["equip_evac_sign"] = drawBadgeSign("#22c55e", "#ffffff", "🏃");
    {
      const [c, ctx2] = makeHi2(S * 2, S);
      shadowEllipse2(ctx2, S, 84, 72, 8);
      ctx2.fillStyle = "#475569";
      ctx2.fillRect(30, 56, 10, 28);
      ctx2.fillRect(S * 2 - 40, 56, 10, 28);
      ctx2.fillStyle = "#f8fafc";
      rrect3(ctx2, 18, 14, S * 2 - 36, 52, 8);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      ctx2.fillStyle = "#bae6fd";
      rrect3(ctx2, 28, 24, 58, 32, 4);
      ctx2.fill();
      ctx2.fillStyle = "#86efac";
      rrect3(ctx2, 94, 24, 68, 32, 4);
      ctx2.fill();
      props["equip_guide_map"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S, S * 2);
      shadowEllipse2(ctx2, 48, 178, 28, 9);
      ctx2.fillStyle = "#38bdf8";
      rrect3(ctx2, 20, 44, 56, 130, 14);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      ctx2.fillStyle = "#0284c7";
      rrect3(ctx2, 26, 36, 44, 14, 5);
      ctx2.fill();
      strokeOutline2(ctx2, 2);
      ctx2.fillStyle = "#ffffff";
      ctx2.font = "bold 22px sans-serif";
      ctx2.textAlign = "center";
      ctx2.fillText("💧", 48, 114);
      props["equip_rainwater_tank"] = c;
    }
    props["shop_florist"] = drawMiniShop(3, 2, "#ec4899", "#fbcfe8", "#fff1f2", "#fef08a", "🌷 花屋", "#f472b6");
    props["shop_cleaning"] = drawMiniShop(3, 2, "#0ea5e9", "#e0f2fe", "#f8fafc", "#ffffff", "👔 ｸﾘｰﾆﾝｸﾞ", "#7dd3fc");
    props["shop_shoes"] = drawMiniShop(3, 2, "#d97706", "#fef3c7", "#fffbeb", "#fde68a", "👟 くつ屋", "#fb923c");
    props["shop_barber"] = drawMiniShop(3, 2, "#ef4444", "#3b82f6", "#ffffff", "#e0f2fe", "💈 びよう", "#f87171");
    props["shop_pharmacy"] = drawMiniShop(3, 2, "#16a34a", "#dcfce7", "#ffffff", "#dcfce7", "💊 薬局", "#4ade80");
    props["shop_clock"] = drawMiniShop(3, 2, "#78350f", "#fde68a", "#fefce8", "#fef08a", "🕰️ とけい", "#facc15");
    props["shop_bikeshop"] = drawMiniShop(3, 2, "#2563eb", "#bfdbfe", "#f8fafc", "#fef08a", "🚲 じてんしゃ", "#60a5fa");
    props["shop_gas_station"] = drawMiniShop(3, 2, "#f97316", "#ffffff", "#f1f5f9", "#fed7aa", "⛽ ｽﾀﾝﾄﾞ", "#ef4444");
    props["shop_auto_repair"] = drawMiniShop(2, 2, "#475569", "#facc15", "#e2e8f0", "#fef08a", "🔧", "#94a3b8");
    props["shop_wagashi"] = drawMiniShop(3, 2, "#84cc16", "#ecfccb", "#fefce8", "#fef3c7", "🍡 わがし", "#a3e635");
    props["shop_bento"] = drawMiniShop(3, 2, "#ea580c", "#ffedd5", "#fff7ed", "#fef08a", "🍱 べんとう", "#fb923c");
    props["shop_coin_laundry"] = drawMiniShop(3, 2, "#06b6d4", "#cffafe", "#f0fdfa", "#ffffff", "🫧 ｺｲﾝﾗﾝﾄﾞﾘ", "#67e8f9");
    props["shop_post_sorting"] = drawMiniShop(3, 2, "#dc2626", "#fee2e2", "#fff1f2", "#ffffff", "📮 しわけ所", "#f87171");
    props["shop_bank"] = drawMiniShop(3, 2, "#1e3a8a", "#dbeafe", "#f8fafc", "#fde68a", "🏦 ぎんこう", "#93c5fd");
    props["shop_petshop"] = drawMiniShop(3, 2, "#f59e0b", "#fef3c7", "#fffbeb", "#fef08a", "🐾 ペット", "#fbbf24");
    props["shop_repair"] = drawMiniShop(2, 2, "#9a3412", "#fed7aa", "#fff7ed", "#fef3c7", "🛠️", "#fb923c");
    props["shop_recycle"] = drawMiniShop(2, 2, "#15803d", "#bbf7d0", "#f0fdf4", "#dcfce7", "♻️", "#4ade80");
    {
      const [c, ctx2] = makeHi2(S * 2, S);
      shadowEllipse2(ctx2, S, 80, 74, 10);
      ctx2.fillStyle = "#b45309";
      rrect3(ctx2, 18, 28, S * 2 - 36, 48, 8);
      ctx2.fill();
      strokeOutline2(ctx2, 2.5);
      ctx2.fillStyle = "#fef3c7";
      rrect3(ctx2, 28, 34, S * 2 - 56, 20, 4);
      ctx2.fill();
      ctx2.font = "bold 20px sans-serif";
      ctx2.textAlign = "center";
      ctx2.fillText("📚 司書", S, 48);
      props["library_sort_desk"] = c;
    }
    const drawNatureSticker = (emoji, bg, ring) => {
      const [c, ctx2] = makeHi2(S, S);
      ctx2.fillStyle = bg;
      ctx2.beginPath();
      ctx2.arc(48, 52, 26, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.strokeStyle = ring;
      ctx2.lineWidth = 3;
      ctx2.stroke();
      ctx2.font = "32px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillText(emoji, 48, 52);
      return c;
    };
    props["nature_tsukushi"] = drawNatureSticker("🌱", "#dcfce7", "#16a34a");
    props["nature_cicada_shell"] = drawNatureSticker("🪲", "#fef3c7", "#b45309");
    props["nature_mantis_egg"] = drawNatureSticker("🥚", "#fef9c3", "#a16207");
    props["nature_spider_web"] = drawNatureSticker("🕸️", "#f1f5f9", "#64748b");
    props["nature_earthworm"] = drawNatureSticker("🪱", "#fce7f3", "#9d174d");
    props["nature_butterfly_pupa"] = drawNatureSticker("🫛", "#dcfce7", "#15803d");
    props["nature_frog_eggs"] = drawNatureSticker("🫧", "#dbeafe", "#0284c7");
    props["nature_bird_feather"] = drawNatureSticker("🪶", "#f8fafc", "#475569");
    props["nature_tree_rings"] = drawNatureSticker("🪵", "#fef3c7", "#78350f");
    props["wonders_frost"] = drawNatureSticker("❄️", "#e0f2fe", "#0ea5e9");
    props["wonders_puddle"] = drawNatureSticker("💧", "#bae6fd", "#0284c7");
    props["wonders_clouds"] = drawNatureSticker("☁️", "#f0f9ff", "#38bdf8");
    props["wonders_rainbow"] = drawNatureSticker("🌈", "#fef3c7", "#ec4899");
    props["wonders_windmill"] = drawNatureSticker("🌬️", "#fce7f3", "#ec4899");
    props["nature_cucumber"] = drawNatureSticker("🥒", "#dcfce7", "#15803d");
    props["nature_morning_dew"] = drawNatureSticker("💦", "#e0f2fe", "#0284c7");
    {
      const [c, ctx2] = makeHi2(S * 2, S * 2);
      shadowEllipse2(ctx2, S, S * 2 - 12, 68, 10);
      ctx2.fillStyle = "#dc2626";
      rrect3(ctx2, 36, 40, 22, 134, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      rrect3(ctx2, S * 2 - 58, 40, 22, 134, 6);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      rrect3(ctx2, 18, 24, S * 2 - 36, 22, 8);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      rrect3(ctx2, 26, 62, S * 2 - 52, 14, 4);
      ctx2.fill();
      strokeOutline2(ctx2, 2.4);
      props["culture_shrine_torii"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S * 2, S * 2);
      shadowEllipse2(ctx2, S, S * 2 - 12, 62, 10);
      ctx2.fillStyle = "#78350f";
      rrect3(ctx2, 28, 36, 16, 136, 4);
      ctx2.fill();
      rrect3(ctx2, S * 2 - 44, 36, 16, 136, 4);
      ctx2.fill();
      rrect3(ctx2, 18, 20, S * 2 - 36, 24, 8);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      ctx2.fillStyle = "#4b5563";
      rrect3(ctx2, 64, 52, 64, 78, 22);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      props["culture_temple_bell"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S * 2, S * 2);
      shadowEllipse2(ctx2, S, S * 2 - 14, 74, 12);
      ctx2.fillStyle = "#ffffff";
      rrect3(ctx2, 16, 56, S * 2 - 32, 92, 14);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      ctx2.fillStyle = "#ef4444";
      ctx2.fillRect(18, 106, S * 2 - 36, 12);
      rrect3(ctx2, 84, 44, 24, 14, 5);
      ctx2.fill();
      ctx2.font = "bold 26px sans-serif";
      ctx2.textAlign = "center";
      ctx2.fillText("🚑", S, 96);
      props["culture_ambulance"] = c;
    }
    {
      const [c, ctx2] = makeHi2(S * 2, S * 2);
      shadowEllipse2(ctx2, S, S * 2 - 14, 72, 12);
      ctx2.fillStyle = "#1e293b";
      rrect3(ctx2, 18, 86, S * 2 - 36, 62, 12);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      ctx2.fillStyle = "#ffffff";
      rrect3(ctx2, 32, 54, S * 2 - 64, 50, 12);
      ctx2.fill();
      strokeOutline2(ctx2, 2.6);
      ctx2.fillStyle = "#ef4444";
      rrect3(ctx2, 84, 42, 24, 14, 5);
      ctx2.fill();
      props["culture_patrol_car"] = c;
    }
    props["culture_festival_board"] = drawMiniShop(2, 1, "#ef4444", "#facc15", "#fffbeb", "#fef08a", "🏮 おまつり", "#f87171");
    props["culture_hall_board"] = drawBadgeSign("#f8fafc", "#0284c7", "📋");
    props["culture_election_board"] = drawBadgeSign("#fef3c7", "#d97706", "🗳️");
    props["culture_park_clock"] = drawBadgeSign("#f8fafc", "#16a34a", "🕒", true);
    props["culture_old_photo_board"] = drawBadgeSign("#fef3c7", "#78350f", "📷");
    props["home_broom_dustpan"] = drawNatureSticker("🧹", "#fef3c7", "#b45309");
    props["home_clothespin"] = drawNatureSticker("👕", "#e0f2fe", "#0284c7");
    props["home_thermometer"] = drawNatureSticker("🌡️", "#fee2e2", "#dc2626");
    props["home_thermos"] = drawNatureSticker("🫖", "#ffedd5", "#ea580c");
    props["home_flashlight_battery"] = drawNatureSticker("🔦", "#fef9c3", "#ca8a04");
    props["home_calendar_alarm"] = drawNatureSticker("⏰", "#ede9fe", "#7c3aed");
    props["home_measuring_cup"] = drawNatureSticker("📏", "#dbeafe", "#2563eb");
    props["home_umbrella_mat"] = drawNatureSticker("☂️", "#e0f2fe", "#0369a1");
    props["home_food_container"] = drawNatureSticker("🍱", "#dcfce7", "#16a34a");
    props["wonders_magnet_compass"] = drawNatureSticker("🧲", "#fee2e2", "#dc2626");
    props["wonders_pencil_eraser"] = drawNatureSticker("✏️", "#fef3c7", "#d97706");
    props["npc_florist"] = drawNpcIllustrated("#7c3aed", "#f472b6", "#ec4899", "#fef08a", "#4b5563");
    props["npc_bikeshop"] = drawNpcIllustrated("#1e293b", "#2563eb", "#3b82f6", "#facc15", "#334155");
    props["npc_postman"] = drawNpcIllustrated("#3f2e21", "#dc2626", "#ef4444", "#ffffff", "#1e293b");
    props["npc_helper"] = drawNpcIllustrated("#5c3d2e", "#f59e0b", "#fbbf24", "#ffffff", "#475569");
  }

  // src/engine/townLifeV14Props.ts
  var INK3 = "#5c4332";
  function makeHi3(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext("2d");
    ctx2.imageSmoothingEnabled = true;
    ctx2.imageSmoothingQuality = "high";
    return [c, ctx2];
  }
  function rrect4(ctx2, x, y, w, h, r) {
    const safeW = Math.max(0.5, w);
    const safeH = Math.max(0.5, h);
    const rad = Math.max(0, Math.min(r, safeW / 2, safeH / 2));
    ctx2.beginPath();
    ctx2.moveTo(x + rad, y);
    ctx2.arcTo(x + safeW, y, x + safeW, y + safeH, rad);
    ctx2.arcTo(x + safeW, y + safeH, x, y + safeH, rad);
    ctx2.arcTo(x, y + safeH, x, y, rad);
    ctx2.arcTo(x, y, x + safeW, y, rad);
    ctx2.closePath();
  }
  function strokeOutline3(ctx2, width = 2.4) {
    ctx2.strokeStyle = INK3;
    ctx2.lineWidth = width;
    ctx2.lineJoin = "round";
    ctx2.stroke();
  }
  function shadowEllipse3(ctx2, cx, cy, rx, ry) {
    ctx2.fillStyle = "rgba(42, 32, 22, 0.18)";
    ctx2.beginPath();
    ctx2.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx2.fill();
  }
  function drawSignBoard1x1(postColor, boardBg, headerBg, glyph, accentLine) {
    const S = 96;
    const [c, ctx2] = makeHi3(S, S);
    shadowEllipse3(ctx2, S / 2, S - 10, 22, 6);
    ctx2.fillStyle = postColor;
    rrect4(ctx2, 43, 46, 10, 40, 3);
    ctx2.fill();
    strokeOutline3(ctx2, 2.2);
    ctx2.fillStyle = boardBg;
    rrect4(ctx2, 16, 12, 64, 48, 8);
    ctx2.fill();
    strokeOutline3(ctx2, 2.4);
    ctx2.fillStyle = headerBg;
    rrect4(ctx2, 18, 14, 60, 14, 5);
    ctx2.fill();
    ctx2.font = "bold 21px sans-serif";
    ctx2.textAlign = "center";
    ctx2.textBaseline = "middle";
    ctx2.fillStyle = "#2d231b";
    ctx2.fillText(glyph, S / 2, 41);
    ctx2.fillStyle = accentLine;
    rrect4(ctx2, 24, 52, 48, 4, 2);
    ctx2.fill();
    return c;
  }
  function drawWideInfoBoard(frameColor, boardBg, headerBg, headerText, drawBody) {
    const [c, ctx2] = makeHi3(192, 96);
    shadowEllipse3(ctx2, 96, 86, 68, 8);
    ctx2.fillStyle = frameColor;
    rrect4(ctx2, 28, 48, 12, 38, 4);
    ctx2.fill();
    strokeOutline3(ctx2, 2.4);
    rrect4(ctx2, 152, 48, 12, 38, 4);
    ctx2.fill();
    strokeOutline3(ctx2, 2.4);
    ctx2.fillStyle = frameColor;
    rrect4(ctx2, 14, 8, 164, 62, 10);
    ctx2.fill();
    strokeOutline3(ctx2, 2.8);
    ctx2.fillStyle = boardBg;
    rrect4(ctx2, 20, 14, 152, 50, 6);
    ctx2.fill();
    strokeOutline3(ctx2, 2);
    ctx2.fillStyle = headerBg;
    rrect4(ctx2, 20, 14, 152, 15, 5);
    ctx2.fill();
    ctx2.font = "bold 11px sans-serif";
    ctx2.textAlign = "center";
    ctx2.textBaseline = "middle";
    ctx2.fillStyle = "#ffffff";
    ctx2.fillText(headerText, 96, 22);
    drawBody(ctx2);
    return c;
  }
  function registerTownLifeV14Props(props) {
    const S = 96;
    props["v14_forest_tree_plate"] = drawSignBoard1x1("#8d5b35", "#fef3c7", "#4d7c0f", "🌳", "#65a30d");
    props["v14_forest_wildlife_sign"] = drawSignBoard1x1("#785233", "#f0fdf4", "#15803d", "🦉", "#22c55e");
    {
      const [c, ctx2] = makeHi3(192, 96);
      ctx2.fillStyle = "#38bdf8";
      ctx2.beginPath();
      ctx2.ellipse(96, 54, 66, 28, 0, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#bae6fd";
      ctx2.beginPath();
      ctx2.ellipse(92, 50, 48, 17, -0.05, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.strokeStyle = "rgba(255,255,255,0.8)";
      ctx2.lineWidth = 2;
      ctx2.beginPath();
      ctx2.ellipse(96, 52, 22, 8, 0, 0, Math.PI * 2);
      ctx2.stroke();
      const rocks = [
        [34, 48, 18, 12],
        [54, 28, 22, 13],
        [138, 30, 20, 12],
        [156, 52, 18, 13],
        [126, 72, 16, 10]
      ];
      for (const [rx, ry, rw, rh] of rocks) {
        ctx2.fillStyle = "#94a3b8";
        ctx2.beginPath();
        ctx2.ellipse(rx, ry, rw, rh, 0, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline3(ctx2, 2.2);
        ctx2.fillStyle = "#65a30d";
        ctx2.beginPath();
        ctx2.ellipse(rx - 3, ry - 4, rw * 0.55, rh * 0.45, 0, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v14_forest_water_spring"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 20, 6);
      ctx2.fillStyle = "#925e37";
      rrect4(ctx2, 42, 16, 12, 70, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#fef3c7";
      ctx2.beginPath();
      ctx2.moveTo(46, 24);
      ctx2.lineTo(78, 24);
      ctx2.lineTo(86, 32);
      ctx2.lineTo(78, 40);
      ctx2.lineTo(46, 40);
      ctx2.closePath();
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#fde68a";
      ctx2.beginPath();
      ctx2.moveTo(50, 46);
      ctx2.lineTo(18, 46);
      ctx2.lineTo(10, 54);
      ctx2.lineTo(18, 62);
      ctx2.lineTo(50, 62);
      ctx2.closePath();
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#7c2d12";
      ctx2.fillRect(52, 30, 22, 4);
      ctx2.fillRect(22, 52, 22, 4);
      props["v14_forest_trail_marker"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 26, 7);
      ctx2.fillStyle = "#dc2626";
      rrect4(ctx2, 20, 14, 56, 68, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#fef2f2";
      rrect4(ctx2, 26, 22, 44, 46, 5);
      ctx2.fill();
      strokeOutline3(ctx2, 2);
      ctx2.strokeStyle = "#f97316";
      ctx2.lineWidth = 9;
      ctx2.beginPath();
      ctx2.arc(48, 45, 14, 0, Math.PI * 2);
      ctx2.stroke();
      ctx2.strokeStyle = "#ffffff";
      ctx2.lineWidth = 5;
      for (let a = 0; a < 4; a++) {
        const ang = a * (Math.PI / 2);
        ctx2.beginPath();
        ctx2.arc(48, 45, 14, ang - 0.18, ang + 0.18);
        ctx2.stroke();
      }
      ctx2.strokeStyle = INK3;
      ctx2.lineWidth = 1.8;
      ctx2.beginPath();
      ctx2.arc(48, 45, 18.5, 0, Math.PI * 2);
      ctx2.stroke();
      props["v14_lifebuoy_box"] = c;
    }
    props["v14_river_fish_board"] = drawWideInfoBoard(
      "#2563eb",
      "#eff6ff",
      "#0284c7",
      "かわの いきもの ずかん",
      (ctx2) => {
        const cols = [
          { x: 46, bg: "#bae6fd", ico: "🐟" },
          { x: 96, bg: "#fecaca", ico: "🦀" },
          { x: 146, bg: "#bbf7d0", ico: "🐸" }
        ];
        for (const item of cols) {
          ctx2.fillStyle = item.bg;
          rrect4(ctx2, item.x - 18, 33, 36, 26, 6);
          ctx2.fill();
          strokeOutline3(ctx2, 1.8);
          ctx2.font = "18px sans-serif";
          ctx2.textAlign = "center";
          ctx2.textBaseline = "middle";
          ctx2.fillText(item.ico, item.x, 47);
        }
      }
    );
    props["v14_river_cleanup_sign"] = drawSignBoard1x1("#475569", "#ecfeff", "#0891b2", "💧", "#38bdf8");
    {
      const [c, ctx2] = makeHi3(192, 96);
      const stones = [
        [34, 52, 22, 16, "#cbd5e1"],
        [74, 44, 24, 17, "#e2e8f0"],
        [118, 54, 23, 16, "#cbd5e1"],
        [158, 46, 21, 15, "#e2e8f0"]
      ];
      for (const [sx, sy, rx, ry, col] of stones) {
        shadowEllipse3(ctx2, sx, sy + 7, rx, ry * 0.7);
        ctx2.fillStyle = col;
        ctx2.beginPath();
        ctx2.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline3(ctx2, 2.4);
        ctx2.fillStyle = "rgba(255,255,255,0.45)";
        ctx2.beginPath();
        ctx2.ellipse(sx - 5, sy - 4, rx * 0.45, ry * 0.35, 0, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v14_river_stepping_stones"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      shadowEllipse3(ctx2, 96, 84, 74, 9);
      ctx2.fillStyle = "#b45309";
      rrect4(ctx2, 20, 42, 152, 34, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#d97706";
      rrect4(ctx2, 24, 26, 144, 20, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#fffbeb";
      rrect4(ctx2, 74, 34, 44, 26, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2);
      ctx2.beginPath();
      ctx2.moveTo(96, 34);
      ctx2.lineTo(96, 60);
      ctx2.stroke();
      ctx2.fillStyle = "#f43f5e";
      ctx2.fillRect(80, 40, 10, 8);
      ctx2.fillStyle = "#38bdf8";
      ctx2.fillRect(102, 40, 10, 8);
      props["v14_reading_lamp_bench"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 22, 6);
      ctx2.fillStyle = "#334155";
      rrect4(ctx2, 43, 50, 10, 36, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#fef08a";
      rrect4(ctx2, 16, 12, 64, 46, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#1e293b";
      const dots = [
        [28, 24],
        [38, 24],
        [28, 34],
        [28, 44],
        [38, 44],
        [54, 24],
        [64, 24],
        [64, 34],
        [54, 44]
      ];
      for (const [dx, dy] of dots) {
        ctx2.beginPath();
        ctx2.arc(dx, dy, 3.2, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v14_braille_book_guide"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      ctx2.fillStyle = "#b45309";
      rrect4(ctx2, 12, 18, 168, 62, 14);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#78350f";
      rrect4(ctx2, 20, 26, 152, 46, 10);
      ctx2.fill();
      const herbs = [40, 68, 96, 124, 152];
      for (let i = 0; i < herbs.length; i++) {
        const hx = herbs[i];
        ctx2.fillStyle = "#22c55e";
        ctx2.beginPath();
        ctx2.arc(hx, 54, 14, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline3(ctx2, 1.8);
        ctx2.fillStyle = i % 2 === 0 ? "#a855f7" : "#f472b6";
        ctx2.beginPath();
        ctx2.arc(hx - 4, 44, 5, 0, Math.PI * 2);
        ctx2.arc(hx + 5, 42, 5, 0, Math.PI * 2);
        ctx2.arc(hx, 37, 4.5, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v14_library_flower_clock"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 28, 7);
      ctx2.fillStyle = "#94a3b8";
      rrect4(ctx2, 16, 36, 64, 48, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#e2e8f0";
      rrect4(ctx2, 22, 42, 52, 34, 4);
      ctx2.fill();
      const umbs = [
        { x: 32, col: "#ef4444" },
        { x: 48, col: "#3b82f6" },
        { x: 64, col: "#f59e0b" }
      ];
      for (const u of umbs) {
        ctx2.strokeStyle = u.col;
        ctx2.lineWidth = 4;
        ctx2.beginPath();
        ctx2.moveTo(u.x, 72);
        ctx2.lineTo(u.x, 22);
        ctx2.arc(u.x + 5, 22, 5, Math.PI, 0, false);
        ctx2.stroke();
      }
      props["v14_umbrella_lock_stand"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 24, 7);
      ctx2.fillStyle = "#cbd5e1";
      rrect4(ctx2, 38, 44, 20, 38, 5);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      rrect4(ctx2, 28, 74, 40, 10, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#e2e8f0";
      ctx2.beginPath();
      ctx2.ellipse(48, 38, 32, 16, 0, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#38bdf8";
      ctx2.beginPath();
      ctx2.ellipse(48, 36, 24, 10, 0, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#fb923c";
      ctx2.beginPath();
      ctx2.ellipse(66, 27, 8, 6, -0.2, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline3(ctx2, 1.8);
      props["v14_birdbath"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 26, 7);
      ctx2.fillStyle = "#b45309";
      rrect4(ctx2, 22, 30, 52, 54, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#65a30d";
      ctx2.beginPath();
      ctx2.moveTo(14, 34);
      ctx2.lineTo(48, 10);
      ctx2.lineTo(82, 34);
      ctx2.closePath();
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#fef3c7";
      rrect4(ctx2, 28, 36, 40, 42, 4);
      ctx2.fill();
      for (let ry = 44; ry <= 70; ry += 12) {
        for (let rx = 35; rx <= 61; rx += 12) {
          ctx2.fillStyle = "#92400e";
          ctx2.beginPath();
          ctx2.arc(rx, ry, 4.5, 0, Math.PI * 2);
          ctx2.fill();
        }
      }
      props["v14_insect_hotel"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      shadowEllipse3(ctx2, 96, 84, 72, 8);
      ctx2.fillStyle = "#10b981";
      rrect4(ctx2, 26, 38, 140, 26, 12);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#facc15";
      rrect4(ctx2, 36, 26, 120, 14, 7);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#475569";
      rrect4(ctx2, 40, 62, 12, 22, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      rrect4(ctx2, 140, 62, 12, 22, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      props["v14_park_exercise_bar"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 28, 7);
      ctx2.fillStyle = "#78350f";
      rrect4(ctx2, 18, 28, 60, 56, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#a16207";
      for (let y = 34; y <= 70; y += 12) {
        rrect4(ctx2, 22, y, 52, 8, 2);
        ctx2.fill();
        strokeOutline3(ctx2, 1.6);
      }
      const leaves = [
        [34, 24, "#f97316"],
        [48, 20, "#eab308"],
        [62, 24, "#dc2626"]
      ];
      for (const [lx, ly, col] of leaves) {
        ctx2.fillStyle = col;
        ctx2.beginPath();
        ctx2.ellipse(lx, ly, 10, 6, 0, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline3(ctx2, 1.8);
      }
      props["v14_park_compost"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      shadowEllipse3(ctx2, 96, 86, 78, 8);
      ctx2.fillStyle = "#16a34a";
      rrect4(ctx2, 12, 10, 168, 20, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.font = "bold 11px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillStyle = "#ffffff";
      ctx2.fillText("♻️ エコステーション", 96, 20);
      const bins = [
        { x: 24, col: "#38bdf8", lbl: "かん" },
        { x: 76, col: "#4ade80", lbl: "ペット" },
        { x: 128, col: "#fbbf24", lbl: "かみ" }
      ];
      for (const b of bins) {
        ctx2.fillStyle = b.col;
        rrect4(ctx2, b.x, 34, 42, 48, 6);
        ctx2.fill();
        strokeOutline3(ctx2, 2.2);
        ctx2.fillStyle = "#1e293b";
        rrect4(ctx2, b.x + 10, 42, 22, 8, 4);
        ctx2.fill();
        ctx2.font = "bold 11px sans-serif";
        ctx2.fillStyle = "#1e293b";
        ctx2.fillText(b.lbl, b.x + 21, 66);
      }
      props["v14_eco_station"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      ctx2.fillStyle = "#d6d3d1";
      rrect4(ctx2, 10, 18, 172, 62, 14);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#713f12";
      rrect4(ctx2, 18, 26, 156, 46, 10);
      ctx2.fill();
      const colors = ["#f43f5e", "#facc15", "#fb923c", "#a855f7", "#ec4899"];
      for (let i = 0; i < 5; i++) {
        const fx = 36 + i * 30;
        ctx2.fillStyle = "#22c55e";
        ctx2.beginPath();
        ctx2.arc(fx, 54, 13, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = colors[i];
        ctx2.beginPath();
        ctx2.arc(fx, 44, 9, 0, Math.PI * 2);
        ctx2.fill();
        strokeOutline3(ctx2, 1.8);
        ctx2.fillStyle = "#fef08a";
        ctx2.beginPath();
        ctx2.arc(fx, 44, 3.5, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v14_plaza_seasonal_bed"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 26, 7);
      ctx2.fillStyle = "#94a3b8";
      rrect4(ctx2, 18, 62, 60, 22, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#15803d";
      rrect4(ctx2, 36, 20, 22, 46, 7);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#166534";
      rrect4(ctx2, 20, 38, 18, 10, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.strokeStyle = "#166534";
      ctx2.lineWidth = 6;
      ctx2.lineCap = "round";
      ctx2.beginPath();
      ctx2.moveTo(58, 30);
      ctx2.lineTo(78, 18);
      ctx2.stroke();
      ctx2.fillStyle = "#38bdf8";
      ctx2.beginPath();
      ctx2.arc(24, 56, 5, 0, Math.PI * 2);
      ctx2.fill();
      props["v14_drinking_tap_plaza"] = c;
    }
    props["v14_dog_manner_sign"] = drawSignBoard1x1("#64748b", "#fff7ed", "#ea580c", "🐕", "#fb923c");
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 20, 6);
      ctx2.fillStyle = "#e2e8f0";
      rrect4(ctx2, 38, 56, 20, 28, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#cbd5e1";
      rrect4(ctx2, 30, 18, 36, 42, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#38bdf8";
      rrect4(ctx2, 34, 38, 28, 18, 3);
      ctx2.fill();
      ctx2.strokeStyle = "#1e293b";
      ctx2.lineWidth = 1.8;
      for (let y = 26; y <= 50; y += 6) {
        ctx2.beginPath();
        ctx2.moveTo(35, y);
        ctx2.lineTo(44, y);
        ctx2.stroke();
      }
      props["v14_rain_gauge"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      shadowEllipse3(ctx2, 96, 86, 76, 8);
      ctx2.fillStyle = "#d97706";
      rrect4(ctx2, 18, 46, 156, 36, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#fef3c7";
      rrect4(ctx2, 22, 42, 148, 14, 5);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#e0f2fe";
      rrect4(ctx2, 36, 16, 48, 32, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#22c55e";
      rrect4(ctx2, 34, 12, 52, 10, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2);
      ctx2.fillStyle = "#ffffff";
      rrect4(ctx2, 106, 22, 34, 24, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 2);
      ctx2.strokeStyle = "#ef4444";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.arc(152, 28, 9, 0, Math.PI * 2);
      ctx2.stroke();
      props["v14_insect_obs_corner"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 20, 6);
      ctx2.fillStyle = "#64748b";
      rrect4(ctx2, 43, 36, 10, 50, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#0284c7";
      rrect4(ctx2, 34, 46, 28, 30, 5);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.strokeStyle = "#78350f";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.moveTo(48, 48);
      ctx2.lineTo(48, 12);
      ctx2.stroke();
      ctx2.fillStyle = "#facc15";
      rrect4(ctx2, 48, 14, 30, 22, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      props["v14_crossing_flag_box"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      shadowEllipse3(ctx2, 96, 86, 76, 8);
      ctx2.fillStyle = "#e0f2fe";
      rrect4(ctx2, 18, 36, 156, 46, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#7dd3fc";
      rrect4(ctx2, 26, 46, 140, 28, 5);
      ctx2.fill();
      for (const fx of [52, 96, 140]) {
        ctx2.fillStyle = "#94a3b8";
        rrect4(ctx2, fx - 5, 22, 10, 22, 4);
        ctx2.fill();
        strokeOutline3(ctx2, 2);
        ctx2.fillStyle = "#38bdf8";
        ctx2.beginPath();
        ctx2.arc(fx, 52, 4, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v14_school_footwash"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 22, 6);
      ctx2.fillStyle = "#64748b";
      rrect4(ctx2, 44, 52, 8, 34, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2);
      ctx2.fillStyle = "#facc15";
      rrect4(ctx2, 14, 12, 68, 48, 9);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#dc2626";
      rrect4(ctx2, 18, 16, 60, 14, 4);
      ctx2.fill();
      ctx2.font = "bold 11px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillStyle = "#ffffff";
      ctx2.fillText("こども", 48, 23);
      ctx2.font = "bold 20px sans-serif";
      ctx2.fillStyle = "#dc2626";
      ctx2.fillText("110", 48, 45);
      props["v14_kodomo_110"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 20, 6);
      ctx2.fillStyle = "#475569";
      rrect4(ctx2, 43, 46, 10, 40, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#2563eb";
      rrect4(ctx2, 20, 20, 56, 34, 7);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#f8fafc";
      rrect4(ctx2, 28, 28, 40, 16, 4);
      ctx2.fill();
      strokeOutline3(ctx2, 1.8);
      ctx2.fillStyle = "#64748b";
      ctx2.fillRect(34, 33, 28, 3);
      ctx2.fillRect(34, 38, 20, 3);
      props["v14_newspaper_box"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 24, 6);
      ctx2.fillStyle = "#f8fafc";
      rrect4(ctx2, 22, 24, 52, 58, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#38bdf8";
      rrect4(ctx2, 18, 16, 60, 18, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#0284c7";
      rrect4(ctx2, 41, 44, 14, 26, 4);
      ctx2.fill();
      ctx2.fillStyle = "#ffffff";
      rrect4(ctx2, 44, 52, 8, 14, 2);
      ctx2.fill();
      props["v14_milk_box"] = c;
    }
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 22, 6);
      ctx2.fillStyle = "#94a3b8";
      rrect4(ctx2, 32, 16, 8, 70, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2);
      rrect4(ctx2, 56, 16, 8, 70, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2);
      ctx2.fillStyle = "#cbd5e1";
      rrect4(ctx2, 24, 28, 48, 44, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#1e293b";
      rrect4(ctx2, 32, 36, 32, 14, 3);
      ctx2.fill();
      ctx2.fillStyle = "#22c55e";
      ctx2.fillRect(36, 41, 24, 4);
      ctx2.fillStyle = "#ef4444";
      ctx2.beginPath();
      ctx2.arc(48, 60, 5, 0, Math.PI * 2);
      ctx2.fill();
      props["v14_gas_meter"] = c;
    }
    props["v14_shopping_map"] = drawWideInfoBoard(
      "#ea580c",
      "#fff7ed",
      "#f97316",
      "しょうてんがい あんないず",
      (ctx2) => {
        const shops = [
          [30, 34, 24, 12, "#fb923c"],
          [60, 34, 24, 12, "#38bdf8"],
          [108, 34, 24, 12, "#f472b6"],
          [138, 34, 24, 12, "#4ade80"],
          [45, 50, 102, 8, "#fed7aa"]
        ];
        for (const [x, y, w, h, col] of shops) {
          ctx2.fillStyle = col;
          rrect4(ctx2, x, y, w, h, 3);
          ctx2.fill();
          strokeOutline3(ctx2, 1.5);
        }
      }
    );
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 26, 7);
      ctx2.fillStyle = "#16a34a";
      rrect4(ctx2, 20, 20, 56, 64, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#dcfce7";
      rrect4(ctx2, 26, 30, 44, 46, 5);
      ctx2.fill();
      ctx2.font = "bold 22px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillStyle = "#15803d";
      ctx2.fillText("♻", 48, 53);
      props["v14_milk_carton_box"] = c;
    }
    {
      const [c, ctx2] = makeHi3(192, 96);
      shadowEllipse3(ctx2, 96, 84, 74, 8);
      ctx2.fillStyle = "#92400e";
      rrect4(ctx2, 20, 36, 152, 22, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#d97706";
      rrect4(ctx2, 24, 54, 144, 18, 6);
      ctx2.fill();
      strokeOutline3(ctx2, 2.4);
      ctx2.fillStyle = "#fb7185";
      rrect4(ctx2, 64, 56, 64, 12, 4);
      ctx2.fill();
      ctx2.fillStyle = "#5c4033";
      rrect4(ctx2, 32, 70, 12, 16, 3);
      ctx2.fill();
      rrect4(ctx2, 148, 70, 12, 16, 3);
      ctx2.fill();
      props["v14_wooden_bench_rest"] = c;
    }
    props["v14_point_card_board"] = drawSignBoard1x1("#b45309", "#fef9c3", "#eab308", "⭐", "#f59e0b");
    {
      const [c, ctx2] = makeHi3(192, 96);
      shadowEllipse3(ctx2, 96, 86, 78, 8);
      ctx2.fillStyle = "#3b82f6";
      rrect4(ctx2, 16, 12, 160, 72, 8);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          const lx = 24 + col * 37;
          const ly = 20 + row * 30;
          ctx2.fillStyle = "#eff6ff";
          rrect4(ctx2, lx, ly, 32, 25, 4);
          ctx2.fill();
          strokeOutline3(ctx2, 1.8);
          ctx2.fillStyle = "#facc15";
          ctx2.beginPath();
          ctx2.arc(lx + 24, ly + 12, 3, 0, Math.PI * 2);
          ctx2.fill();
        }
      }
      props["v14_station_coin_locker"] = c;
    }
    props["v14_station_taxi_stand"] = drawSignBoard1x1("#334155", "#fef9c3", "#0284c7", "🚕", "#eab308");
    props["v14_station_evac_map"] = drawWideInfoBoard(
      "#15803d",
      "#f0fdf4",
      "#16a34a",
      "ひなんばしょ マップ",
      (ctx2) => {
        ctx2.fillStyle = "#22c55e";
        rrect4(ctx2, 30, 33, 34, 26, 6);
        ctx2.fill();
        strokeOutline3(ctx2, 1.8);
        ctx2.font = "bold 17px sans-serif";
        ctx2.textAlign = "center";
        ctx2.textBaseline = "middle";
        ctx2.fillStyle = "#ffffff";
        ctx2.fillText("🏃", 47, 46);
        ctx2.strokeStyle = "#ef4444";
        ctx2.lineWidth = 3;
        ctx2.beginPath();
        ctx2.moveTo(76, 54);
        ctx2.lineTo(106, 40);
        ctx2.lineTo(154, 40);
        ctx2.stroke();
        ctx2.fillStyle = "#ef4444";
        ctx2.beginPath();
        ctx2.arc(154, 40, 5, 0, Math.PI * 2);
        ctx2.fill();
      }
    );
    {
      const [c, ctx2] = makeHi3(S, S);
      shadowEllipse3(ctx2, 48, 86, 18, 6);
      ctx2.fillStyle = "#facc15";
      rrect4(ctx2, 43, 44, 10, 42, 3);
      ctx2.fill();
      strokeOutline3(ctx2, 2.2);
      ctx2.fillStyle = "#f97316";
      ctx2.beginPath();
      ctx2.arc(48, 30, 22, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline3(ctx2, 2.6);
      ctx2.fillStyle = "#bae6fd";
      ctx2.beginPath();
      ctx2.arc(48, 30, 16, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "rgba(255,255,255,0.75)";
      ctx2.beginPath();
      ctx2.ellipse(42, 24, 6, 4, -0.5, 0, Math.PI * 2);
      ctx2.fill();
      props["v14_station_curved_mirror"] = c;
    }
  }

  // src/engine/townV15Props.ts
  var INK4 = "#5c4332";
  function makeHi4(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext("2d");
    ctx2.imageSmoothingEnabled = true;
    ctx2.imageSmoothingQuality = "high";
    return [c, ctx2];
  }
  function rrect5(ctx2, x, y, w, h, r) {
    const safeW = Math.max(0.5, w);
    const safeH = Math.max(0.5, h);
    const rad = Math.max(0, Math.min(r, safeW / 2, safeH / 2));
    ctx2.beginPath();
    ctx2.moveTo(x + rad, y);
    ctx2.arcTo(x + safeW, y, x + safeW, y + safeH, rad);
    ctx2.arcTo(x + safeW, y + safeH, x, y + safeH, rad);
    ctx2.arcTo(x, y + safeH, x, y, rad);
    ctx2.arcTo(x, y, x + safeW, y, rad);
    ctx2.closePath();
  }
  function strokeOutline4(ctx2, width = 2.4) {
    ctx2.strokeStyle = INK4;
    ctx2.lineWidth = width;
    ctx2.lineJoin = "round";
    ctx2.stroke();
  }
  function shadowEllipse4(ctx2, cx, cy, rx, ry) {
    ctx2.fillStyle = "rgba(42, 32, 22, 0.18)";
    ctx2.beginPath();
    ctx2.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx2.fill();
  }
  function drawSignBoard1x12(postColor, boardBg, headerBg, glyph, accentLine) {
    const S = 96;
    const [c, ctx2] = makeHi4(S, S);
    shadowEllipse4(ctx2, S / 2, S - 10, 22, 6);
    ctx2.fillStyle = postColor;
    rrect5(ctx2, 43, 46, 10, 40, 3);
    ctx2.fill();
    strokeOutline4(ctx2, 2.2);
    ctx2.fillStyle = boardBg;
    rrect5(ctx2, 16, 12, 64, 48, 8);
    ctx2.fill();
    strokeOutline4(ctx2, 2.4);
    ctx2.fillStyle = headerBg;
    rrect5(ctx2, 18, 14, 60, 14, 5);
    ctx2.fill();
    ctx2.font = "bold 21px sans-serif";
    ctx2.textAlign = "center";
    ctx2.textBaseline = "middle";
    ctx2.fillStyle = "#2d231b";
    ctx2.fillText(glyph, S / 2, 41);
    ctx2.fillStyle = accentLine;
    rrect5(ctx2, 24, 52, 48, 4, 2);
    ctx2.fill();
    return c;
  }
  function drawShop2x1(roofA, roofB, wall, headerText, iconGlyph) {
    const [c, ctx2] = makeHi4(192, 96);
    shadowEllipse4(ctx2, 96, 86, 82, 8);
    ctx2.fillStyle = wall;
    rrect5(ctx2, 14, 24, 164, 60, 8);
    ctx2.fill();
    strokeOutline4(ctx2, 2.6);
    ctx2.fillStyle = roofA;
    rrect5(ctx2, 10, 10, 172, 22, 7);
    ctx2.fill();
    strokeOutline4(ctx2, 2.6);
    for (let x = 18; x < 170; x += 22) {
      ctx2.fillStyle = roofB;
      rrect5(ctx2, x, 24, 11, 10, 3);
      ctx2.fill();
      strokeOutline4(ctx2, 1.5);
    }
    ctx2.font = "bold 12px sans-serif";
    ctx2.textAlign = "center";
    ctx2.textBaseline = "middle";
    ctx2.fillStyle = "#ffffff";
    ctx2.fillText(headerText, 96, 18);
    ctx2.fillStyle = "#fef3c7";
    rrect5(ctx2, 26, 42, 76, 32, 5);
    ctx2.fill();
    strokeOutline4(ctx2, 2);
    ctx2.font = "20px sans-serif";
    ctx2.fillText(iconGlyph, 64, 58);
    ctx2.fillStyle = "#92400e";
    rrect5(ctx2, 122, 42, 38, 42, 5);
    ctx2.fill();
    strokeOutline4(ctx2, 2);
    ctx2.fillStyle = "#bae6fd";
    rrect5(ctx2, 128, 48, 26, 16, 3);
    ctx2.fill();
    return c;
  }
  function registerTownV15Props(props) {
    const S = 96;
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 84, 24, 7);
      ctx2.fillStyle = "#8d5b35";
      rrect5(ctx2, 30, 36, 36, 48, 8);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#4d7c0f";
      ctx2.beginPath();
      ctx2.arc(48, 28, 24, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#d97706";
      ctx2.beginPath();
      ctx2.ellipse(62, 54, 12, 16, 0.35, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.fillStyle = "#ea580c";
      ctx2.beginPath();
      ctx2.ellipse(46, 56, 9, 10, 0, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.beginPath();
      ctx2.arc(44, 43, 7, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.fillStyle = "#fef3c7";
      ctx2.beginPath();
      ctx2.arc(37, 48, 4, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 1.6);
      props["v15_forest_squirrel"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 84, 20, 6);
      ctx2.fillStyle = "#785233";
      rrect5(ctx2, 36, 14, 24, 70, 6);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#291a10";
      ctx2.beginPath();
      ctx2.arc(48, 42, 7, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#1e293b";
      ctx2.beginPath();
      ctx2.ellipse(62, 46, 7, 11, -0.2, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 1.8);
      ctx2.fillStyle = "#ef4444";
      ctx2.beginPath();
      ctx2.arc(60, 34, 4.5, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#facc15";
      ctx2.beginPath();
      ctx2.moveTo(56, 36);
      ctx2.lineTo(49, 39);
      ctx2.lineTo(56, 41);
      ctx2.closePath();
      ctx2.fill();
      props["v15_forest_woodpecker"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      ctx2.fillStyle = "#4d7c0f";
      ctx2.beginPath();
      ctx2.ellipse(48, 56, 34, 20, 0, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      ctx2.fillStyle = "#84cc16";
      ctx2.beginPath();
      ctx2.ellipse(44, 52, 24, 13, 0, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.strokeStyle = "#15803d";
      ctx2.lineWidth = 4;
      ctx2.lineCap = "round";
      for (const [dx, dy] of [[-20, -18], [0, -24], [20, -16], [-14, 8], [16, 10]]) {
        ctx2.beginPath();
        ctx2.moveTo(48, 52);
        ctx2.quadraticCurveTo(48 + dx * 0.6, 52 + dy - 6, 48 + dx, 52 + dy);
        ctx2.stroke();
      }
      props["v15_forest_moss_fern"] = c;
    }
    props["v15_forest_thinning_sign"] = drawSignBoard1x12("#8d5b35", "#ecfccb", "#65a30d", "🌲", "#84cc16");
    {
      const [c, ctx2] = makeHi4(S, S);
      ctx2.fillStyle = "#86efac";
      ctx2.beginPath();
      ctx2.ellipse(48, 66, 28, 12, 0, 0, Math.PI * 2);
      ctx2.fill();
      for (const gx of [30, 42, 54, 66]) {
        ctx2.strokeStyle = "#16a34a";
        ctx2.lineWidth = 4;
        ctx2.beginPath();
        ctx2.moveTo(gx, 72);
        ctx2.quadraticCurveTo(gx + (gx < 48 ? -6 : 6), 44, gx + (gx < 48 ? -10 : 10), 28);
        ctx2.stroke();
      }
      ctx2.fillStyle = "#65a30d";
      ctx2.beginPath();
      ctx2.ellipse(48, 48, 14, 6, -0.2, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.strokeStyle = "#365314";
      ctx2.lineWidth = 2.6;
      ctx2.beginPath();
      ctx2.moveTo(44, 48);
      ctx2.lineTo(36, 36);
      ctx2.lineTo(30, 54);
      ctx2.stroke();
      props["v15_river_grasshopper"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      ctx2.fillStyle = "rgba(56, 189, 248, 0.35)";
      ctx2.beginPath();
      ctx2.ellipse(96, 68, 76, 16, 0, 0, Math.PI * 2);
      ctx2.fill();
      for (let x = 28; x <= 164; x += 14) {
        const h = 42 + x * 7 % 16;
        ctx2.strokeStyle = "#15803d";
        ctx2.lineWidth = 4;
        ctx2.beginPath();
        ctx2.moveTo(x, 72);
        ctx2.quadraticCurveTo(x + 4, 72 - h * 0.5, x + 2, 72 - h);
        ctx2.stroke();
        ctx2.fillStyle = "#a16207";
        rrect5(ctx2, x - 1, 72 - h - 6, 6, 14, 3);
        ctx2.fill();
      }
      props["v15_river_reed_filter"] = c;
    }
    props["v15_river_ferry_sign"] = drawSignBoard1x12("#475569", "#e0f2fe", "#0369a1", "⛵", "#38bdf8");
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 84, 74, 8);
      ctx2.fillStyle = "#38bdf8";
      rrect5(ctx2, 20, 28, 114, 48, 12);
      ctx2.fill();
      strokeOutline4(ctx2, 2.6);
      ctx2.fillStyle = "#f8fafc";
      rrect5(ctx2, 28, 36, 64, 24, 5);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.fillStyle = "#bae6fd";
      rrect5(ctx2, 100, 36, 26, 20, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      for (const [bx, col] of [[34, "#ef4444"], [46, "#f59e0b"], [58, "#22c55e"], [70, "#8b5cf6"]]) {
        ctx2.fillStyle = col;
        rrect5(ctx2, bx, 40, 8, 16, 2);
        ctx2.fill();
      }
      for (const wx of [44, 110]) {
        ctx2.fillStyle = "#1e293b";
        ctx2.beginPath();
        ctx2.arc(wx, 76, 10, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = "#e2e8f0";
        ctx2.beginPath();
        ctx2.arc(wx, 76, 4.5, 0, Math.PI * 2);
        ctx2.fill();
      }
      ctx2.fillStyle = "#64748b";
      rrect5(ctx2, 156, 36, 8, 46, 3);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.fillStyle = "#fbbf24";
      ctx2.beginPath();
      ctx2.arc(160, 28, 14, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      ctx2.font = "14px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillText("📚", 160, 29);
      props["v15_library_bookmobile"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 86, 24, 6);
      ctx2.strokeStyle = "#475569";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.moveTo(48, 46);
      ctx2.lineTo(28, 82);
      ctx2.moveTo(48, 46);
      ctx2.lineTo(68, 82);
      ctx2.moveTo(48, 46);
      ctx2.lineTo(48, 84);
      ctx2.stroke();
      ctx2.save();
      ctx2.translate(48, 40);
      ctx2.rotate(-0.45);
      ctx2.fillStyle = "#f8fafc";
      rrect5(ctx2, -24, -8, 48, 16, 5);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#2563eb";
      rrect5(ctx2, 14, -10, 12, 20, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      ctx2.restore();
      ctx2.font = "14px sans-serif";
      ctx2.fillText("✨", 68, 22);
      props["v15_library_telescope"] = c;
    }
    props["v15_library_local_archive"] = drawSignBoard1x12("#92400e", "#fffbeb", "#b45309", "📰", "#d97706");
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 84, 24, 6);
      ctx2.fillStyle = "#fef3c7";
      rrect5(ctx2, 20, 20, 56, 62, 8);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#ffffff";
      rrect5(ctx2, 28, 28, 40, 46, 5);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      for (let a = 0; a < 5; a++) {
        const ang = Math.PI * 2 * a / 5;
        ctx2.fillStyle = "#f472b6";
        ctx2.beginPath();
        ctx2.arc(48 + Math.cos(ang) * 10, 48 + Math.sin(ang) * 10, 6, 0, Math.PI * 2);
        ctx2.fill();
      }
      ctx2.fillStyle = "#facc15";
      ctx2.beginPath();
      ctx2.arc(48, 48, 5, 0, Math.PI * 2);
      ctx2.fill();
      props["v15_library_pressed_flower"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 84, 22, 6);
      ctx2.fillStyle = "#78350f";
      rrect5(ctx2, 42, 42, 12, 42, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      ctx2.fillStyle = "#0ea5e9";
      ctx2.beginPath();
      ctx2.ellipse(48, 30, 11, 13, 0.15, 0, Math.PI * 2);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.fillStyle = "#f97316";
      ctx2.beginPath();
      ctx2.ellipse(45, 34, 6, 7, 0, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.fillStyle = "#334155";
      ctx2.beginPath();
      ctx2.moveTo(38, 24);
      ctx2.lineTo(24, 27);
      ctx2.lineTo(38, 29);
      ctx2.closePath();
      ctx2.fill();
      props["v15_park_kingfisher"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 84, 74, 8);
      ctx2.fillStyle = "#64748b";
      rrect5(ctx2, 26, 46, 140, 34, 6);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#f97316";
      rrect5(ctx2, 82, 54, 28, 20, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 1.8);
      ctx2.fillStyle = "#d97706";
      rrect5(ctx2, 18, 30, 156, 20, 6);
      ctx2.fill();
      strokeOutline4(ctx2, 2.6);
      ctx2.font = "bold 11px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillStyle = "#ffffff";
      ctx2.fillText("🔥 かまどベンチ", 96, 40);
      props["v15_park_kamado_bench"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 86, 76, 8);
      ctx2.fillStyle = "#78350f";
      rrect5(ctx2, 20, 12, 152, 70, 8);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#fef3c7";
      rrect5(ctx2, 26, 18, 140, 58, 5);
      ctx2.fill();
      for (let x = 36; x <= 156; x += 20) {
        for (let y = 26; y <= 66; y += 16) {
          ctx2.fillStyle = (x + y) % 40 === 0 ? "#16a34a" : "#22c55e";
          ctx2.beginPath();
          ctx2.arc(x, y, 11, 0, Math.PI * 2);
          ctx2.fill();
        }
      }
      for (const lx of [58, 112, 140]) {
        ctx2.fillStyle = "#84cc16";
        rrect5(ctx2, lx, 38, 10, 26, 5);
        ctx2.fill();
        strokeOutline4(ctx2, 1.8);
      }
      props["v15_park_green_curtain"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      ctx2.fillStyle = "#cbd5e1";
      rrect5(ctx2, 16, 20, 160, 56, 10);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 5; col++) {
          ctx2.fillStyle = (row + col) % 2 === 0 ? "#e2e8f0" : "#bae6fd";
          rrect5(ctx2, 24 + col * 30, 26 + row * 22, 26, 18, 4);
          ctx2.fill();
          strokeOutline4(ctx2, 1.6);
        }
      }
      ctx2.fillStyle = "#0284c7";
      ctx2.beginPath();
      ctx2.arc(96, 48, 7, 0, Math.PI * 2);
      ctx2.fill();
      props["v15_plaza_permeable_paving"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 86, 18, 5);
      ctx2.fillStyle = "#475569";
      rrect5(ctx2, 43, 28, 10, 56, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      ctx2.fillStyle = "#1e3a8a";
      rrect5(ctx2, 26, 10, 44, 16, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      ctx2.strokeStyle = "#93c5fd";
      ctx2.lineWidth = 1.5;
      ctx2.beginPath();
      ctx2.moveTo(40, 12);
      ctx2.lineTo(40, 24);
      ctx2.moveTo(56, 12);
      ctx2.lineTo(56, 24);
      ctx2.stroke();
      ctx2.fillStyle = "#fef08a";
      rrect5(ctx2, 36, 28, 24, 14, 5);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      props["v15_plaza_solar_light"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 86, 26, 7);
      ctx2.fillStyle = "#dc2626";
      rrect5(ctx2, 18, 16, 60, 68, 7);
      ctx2.fill();
      strokeOutline4(ctx2, 2.6);
      ctx2.fillStyle = "#fee2e2";
      rrect5(ctx2, 26, 26, 44, 36, 5);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.strokeStyle = "#ef4444";
      ctx2.lineWidth = 5;
      ctx2.beginPath();
      ctx2.arc(48, 44, 12, 0, Math.PI * 2);
      ctx2.stroke();
      props["v15_plaza_fire_hose_box"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 86, 76, 8);
      ctx2.fillStyle = "#b45309";
      rrect5(ctx2, 22, 14, 148, 68, 8);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#ecfccb";
      rrect5(ctx2, 28, 20, 136, 56, 5);
      ctx2.fill();
      for (let x = 40; x <= 152; x += 22) {
        ctx2.fillStyle = "#22c55e";
        ctx2.beginPath();
        ctx2.arc(x, 44, 12, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = x % 44 === 0 ? "#a855f7" : "#ec4899";
        ctx2.beginPath();
        ctx2.arc(x, 34, 6, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v15_school_gourd_trellis"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 84, 24, 6);
      ctx2.fillStyle = "#ffffff";
      rrect5(ctx2, 10, 74, 42, 6, 3);
      ctx2.fill();
      ctx2.fillStyle = "#2563eb";
      rrect5(ctx2, 32, 38, 34, 32, 6);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#ffffff";
      rrect5(ctx2, 38, 34, 22, 8, 3);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.strokeStyle = "#334155";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.moveTo(64, 42);
      ctx2.lineTo(78, 22);
      ctx2.stroke();
      ctx2.fillStyle = "#1e293b";
      ctx2.beginPath();
      ctx2.arc(40, 72, 8, 0, Math.PI * 2);
      ctx2.arc(60, 72, 8, 0, Math.PI * 2);
      ctx2.fill();
      props["v15_school_line_marker"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 86, 22, 6);
      ctx2.fillStyle = "#cbd5e1";
      rrect5(ctx2, 34, 68, 28, 16, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 2.2);
      ctx2.fillStyle = "#94a3b8";
      rrect5(ctx2, 45, 10, 6, 62, 3);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.fillStyle = "#38bdf8";
      rrect5(ctx2, 51, 14, 28, 18, 3);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.fillStyle = "#fef08a";
      ctx2.beginPath();
      ctx2.arc(65, 23, 5, 0, Math.PI * 2);
      ctx2.fill();
      props["v15_school_flagpole"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 86, 78, 8);
      ctx2.fillStyle = "#d97706";
      rrect5(ctx2, 16, 28, 160, 54, 8);
      ctx2.fill();
      strokeOutline4(ctx2, 2.6);
      ctx2.fillStyle = "#dc2626";
      rrect5(ctx2, 10, 12, 172, 20, 7);
      ctx2.fill();
      strokeOutline4(ctx2, 2.6);
      ctx2.fillStyle = "#fef3c7";
      rrect5(ctx2, 28, 36, 136, 38, 5);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.strokeStyle = "rgba(100,116,139,0.5)";
      ctx2.lineWidth = 1.5;
      for (let x = 44; x < 160; x += 16) {
        ctx2.beginPath();
        ctx2.moveTo(x, 36);
        ctx2.lineTo(x, 74);
        ctx2.stroke();
      }
      ctx2.font = "22px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillText("🐇", 72, 56);
      ctx2.fillText("🐰", 120, 56);
      props["v15_school_rabbit_hutch"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 86, 22, 6);
      ctx2.fillStyle = "#0ea5e9";
      rrect5(ctx2, 28, 16, 40, 68, 8);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.fillStyle = "#e0f2fe";
      rrect5(ctx2, 34, 24, 28, 22, 4);
      ctx2.fill();
      ctx2.font = "16px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillText("⚡", 48, 35);
      ctx2.strokeStyle = "#1e293b";
      ctx2.lineWidth = 4;
      ctx2.beginPath();
      ctx2.moveTo(68, 46);
      ctx2.quadraticCurveTo(80, 54, 72, 74);
      ctx2.stroke();
      props["v15_res_ev_charger"] = c;
    }
    {
      const [c, ctx2] = makeHi4(S, S);
      shadowEllipse4(ctx2, 48, 86, 24, 6);
      ctx2.fillStyle = "#64748b";
      rrect5(ctx2, 22, 16, 52, 68, 6);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      for (let row = 0; row < 3; row++) {
        ctx2.fillStyle = row === 1 ? "#fef08a" : "#e2e8f0";
        rrect5(ctx2, 28, 22 + row * 19, 40, 15, 3);
        ctx2.fill();
        strokeOutline4(ctx2, 1.6);
      }
      props["v15_res_delivery_locker"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 84, 78, 8);
      ctx2.fillStyle = "#15803d";
      rrect5(ctx2, 14, 28, 164, 52, 18);
      ctx2.fill();
      strokeOutline4(ctx2, 2.6);
      for (let x = 32; x <= 160; x += 26) {
        ctx2.fillStyle = "#22c55e";
        ctx2.beginPath();
        ctx2.arc(x, 42, 18, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = "#f43f5e";
        ctx2.beginPath();
        ctx2.arc(x + 4, 46, 4.5, 0, Math.PI * 2);
        ctx2.fill();
      }
      props["v15_res_green_hedge"] = c;
    }
    props["v15_shop_tofu"] = drawShop2x1("#0284c7", "#e0f2fe", "#f8fafc", "とうふ", "🧈");
    props["v15_shop_dagashi"] = drawShop2x1("#ea580c", "#fef3c7", "#fffbeb", "だがしや", "🍬");
    props["v15_shop_electronics"] = drawShop2x1("#4f46e5", "#e0e7ff", "#f1f5f9", "でんきや", "💡");
    props["v15_station_info_kiosk"] = drawShop2x1("#0d9488", "#ccfbf1", "#f0fdfa", "あんない所", "🗺️");
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 86, 78, 8);
      ctx2.fillStyle = "#e2e8f0";
      rrect5(ctx2, 18, 20, 156, 62, 7);
      ctx2.fill();
      strokeOutline4(ctx2, 2.6);
      ctx2.fillStyle = "#dc2626";
      rrect5(ctx2, 18, 16, 156, 16, 5);
      ctx2.fill();
      strokeOutline4(ctx2, 2.4);
      ctx2.font = "bold 11px sans-serif";
      ctx2.textAlign = "center";
      ctx2.textBaseline = "middle";
      ctx2.fillStyle = "#ffffff";
      ctx2.fillText("🆘 防災びちく倉庫", 96, 24);
      ctx2.fillStyle = "#94a3b8";
      rrect5(ctx2, 56, 38, 80, 42, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 2);
      ctx2.beginPath();
      ctx2.moveTo(96, 38);
      ctx2.lineTo(96, 80);
      ctx2.stroke();
      props["v15_station_disaster_shed"] = c;
    }
    {
      const [c, ctx2] = makeHi4(192, 96);
      shadowEllipse4(ctx2, 96, 86, 74, 8);
      for (const gx of [32, 128]) {
        ctx2.fillStyle = "#cbd5e1";
        rrect5(ctx2, gx, 28, 32, 54, 6);
        ctx2.fill();
        strokeOutline4(ctx2, 2.4);
        ctx2.fillStyle = "#38bdf8";
        rrect5(ctx2, gx + 6, 32, 20, 14, 4);
        ctx2.fill();
        strokeOutline4(ctx2, 1.6);
      }
      ctx2.fillStyle = "#ef4444";
      rrect5(ctx2, 64, 48, 22, 16, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 1.8);
      rrect5(ctx2, 106, 48, 22, 16, 4);
      ctx2.fill();
      strokeOutline4(ctx2, 1.8);
      props["v15_station_ticket_gate"] = c;
    }
  }

  // src/engine/tileset.ts
  function makeCanvas2(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext("2d");
    ctx2.imageSmoothingEnabled = false;
    return [c, ctx2];
  }
  function px2(ctx2, x, y, w, h, color) {
    ctx2.fillStyle = color;
    ctx2.fillRect(x, y, w, h);
  }
  function buildTileVariants(kind) {
    const variants = [];
    const count = kind === "water" ? 3 : kind === "grass" ? 2 : 1;
    for (let v = 0; v < count; v++) {
      const [c, ctx2] = makeCanvas2(16, 16);
      if (kind === "grass" || kind === "grass_flower" || kind === "clover") {
        px2(ctx2, 0, 0, 16, 16, "#7ec868");
        const blades = v === 0 ? [[2, 3], [9, 6], [13, 12], [5, 13]] : [[4, 2], [11, 5], [7, 10], [1, 13]];
        for (const [bx, by] of blades) {
          px2(ctx2, bx, by, 1, 2, "#64b04f");
          px2(ctx2, bx + 1, by + 1, 1, 1, "#98de7c");
        }
        if (kind === "grass_flower") {
          px2(ctx2, 3, 4, 3, 3, "#fff6a8");
          px2(ctx2, 4, 5, 1, 1, "#f08a24");
          px2(ctx2, 11, 10, 3, 3, "#ffd2e1");
          px2(ctx2, 12, 11, 1, 1, "#e85d8a");
        }
        if (kind === "clover") {
          for (const [cx, cy] of [[4, 4], [10, 7], [6, 12], [12, 13]]) {
            px2(ctx2, cx, cy, 2, 2, "#57a446");
            px2(ctx2, cx + 1, cy - 1, 1, 1, "#f4f9ee");
          }
        }
      } else if (kind === "dirt_path") {
        px2(ctx2, 0, 0, 16, 16, "#e2c18c");
        px2(ctx2, 2, 3, 2, 1, "#cfa86f");
        px2(ctx2, 10, 6, 3, 1, "#cfa86f");
        px2(ctx2, 5, 11, 2, 2, "#d5b078");
        px2(ctx2, 12, 12, 2, 1, "#edd2a4");
        px2(ctx2, 1, 9, 1, 1, "#edd2a4");
      } else if (kind === "stone_plaza") {
        px2(ctx2, 0, 0, 16, 16, "#e6dfd3");
        px2(ctx2, 0, 7, 16, 1, "#cfc5b4");
        px2(ctx2, 0, 15, 16, 1, "#cfc5b4");
        px2(ctx2, 7, 0, 1, 7, "#cfc5b4");
        px2(ctx2, 15, 8, 1, 7, "#cfc5b4");
        px2(ctx2, 1, 1, 5, 1, "#f4efe6");
        px2(ctx2, 9, 9, 5, 1, "#f4efe6");
        px2(ctx2, 3, 11, 2, 1, "#d8cfc0");
      } else if (kind === "stone_trim") {
        px2(ctx2, 0, 0, 16, 16, "#d9cbb8");
        px2(ctx2, 0, 0, 16, 1, "#c0ae97");
        px2(ctx2, 0, 8, 16, 1, "#c0ae97");
        px2(ctx2, 4, 1, 1, 7, "#c0ae97");
        px2(ctx2, 12, 9, 1, 7, "#c0ae97");
        px2(ctx2, 1, 2, 2, 1, "#eee4d5");
      } else if (kind === "residential_road") {
        px2(ctx2, 0, 0, 16, 16, "#d8ccb8");
        px2(ctx2, 2, 2, 4, 2, "#cbbeaa");
        px2(ctx2, 9, 5, 5, 2, "#cbbeaa");
        px2(ctx2, 3, 10, 4, 2, "#e4dac9");
        px2(ctx2, 11, 12, 3, 2, "#cbbeaa");
      } else if (kind === "arcade_floor") {
        px2(ctx2, 0, 0, 16, 16, "#f0d8c0");
        px2(ctx2, 0, 0, 8, 8, "#e8c4a4");
        px2(ctx2, 8, 8, 8, 8, "#e8c4a4");
        px2(ctx2, 0, 7, 16, 1, "#cfa481");
        px2(ctx2, 7, 0, 1, 16, "#cfa481");
      } else if (kind === "water") {
        px2(ctx2, 0, 0, 16, 16, "#4fa9d8");
        px2(ctx2, 0, 0, 16, 2, "#6ec3ec");
        const shift = v * 4;
        px2(ctx2, (2 + shift) % 13, 4, 4, 1, "#9ae0fa");
        px2(ctx2, (9 + shift) % 12, 10, 5, 1, "#9ae0fa");
        px2(ctx2, (5 + shift) % 13, 13, 3, 1, "#3b8fc2");
      } else if (kind === "dock") {
        px2(ctx2, 0, 0, 16, 16, "#b37944");
        for (let y = 0; y < 16; y += 4) {
          px2(ctx2, 0, y, 16, 1, "#7d4f27");
          px2(ctx2, 0, y + 1, 16, 1, "#cb8e56");
        }
        px2(ctx2, 2, 2, 1, 1, "#543318");
        px2(ctx2, 13, 2, 1, 1, "#543318");
        px2(ctx2, 2, 14, 1, 1, "#543318");
        px2(ctx2, 13, 14, 1, 1, "#543318");
      } else if (kind === "sand") {
        px2(ctx2, 0, 0, 16, 16, "#f0d79c");
        px2(ctx2, 3, 4, 1, 1, "#d8b775");
        px2(ctx2, 11, 9, 2, 1, "#d8b775");
        px2(ctx2, 6, 13, 1, 1, "#fae7b9");
      } else if (kind === "forest_floor") {
        px2(ctx2, 0, 0, 16, 16, "#5c9f4e");
        const tufts = v === 0 ? [[3, 2], [11, 5], [6, 11], [13, 13]] : [[2, 5], [9, 3], [12, 10], [5, 14]];
        for (const [bx, by] of tufts) {
          px2(ctx2, bx, by, 2, 2, "#48843d");
          px2(ctx2, bx + 1, by, 1, 1, "#75ba62");
        }
        px2(ctx2, 8, 8, 1, 1, "#9f7d4d");
      } else if (kind === "bridge") {
        px2(ctx2, 0, 0, 16, 16, "#bd8249");
        for (let y = 0; y < 16; y += 4) {
          px2(ctx2, 0, y, 16, 1, "#7e4f24");
          px2(ctx2, 0, y + 1, 16, 1, "#d69c60");
        }
        px2(ctx2, 0, 0, 1, 16, "#6e421d");
        px2(ctx2, 15, 0, 1, 16, "#6e421d");
        px2(ctx2, 2, 2, 1, 1, "#543114");
        px2(ctx2, 13, 10, 1, 1, "#543114");
      } else if (kind === "wood_floor") {
        px2(ctx2, 0, 0, 16, 16, "#d9b587");
        px2(ctx2, 0, 7, 16, 1, "#bc9564");
        px2(ctx2, 0, 15, 16, 1, "#bc9564");
        px2(ctx2, 8, 0, 1, 7, "#bc9564");
        px2(ctx2, 4, 8, 1, 7, "#bc9564");
        px2(ctx2, 1, 2, 5, 1, "#e8caa1");
        px2(ctx2, 6, 10, 6, 1, "#e8caa1");
      } else if (kind === "school_ground") {
        px2(ctx2, 0, 0, 16, 16, "#e7cb93");
        px2(ctx2, 2, 4, 2, 1, "#d3b276");
        px2(ctx2, 10, 7, 2, 1, "#d3b276");
        px2(ctx2, 5, 12, 2, 1, "#f2ddb0");
        px2(ctx2, 12, 13, 1, 1, "#d3b276");
      } else if (kind === "asphalt") {
        px2(ctx2, 0, 0, 16, 16, "#8d96a1");
        px2(ctx2, 3, 3, 2, 1, "#7d8691");
        px2(ctx2, 11, 8, 2, 1, "#9ca5b0");
        px2(ctx2, 6, 13, 2, 1, "#7d8691");
      } else if (kind === "crosswalk") {
        px2(ctx2, 0, 0, 16, 16, "#8d96a1");
        px2(ctx2, 1, 2, 14, 3, "#f7f8fa");
        px2(ctx2, 1, 9, 14, 3, "#f7f8fa");
      } else if (kind === "platform") {
        px2(ctx2, 0, 0, 16, 16, "#d2d5da");
        px2(ctx2, 0, 0, 16, 1, "#b8bdc5");
        px2(ctx2, 0, 12, 16, 3, "#f2c94c");
        px2(ctx2, 0, 15, 16, 1, "#8c929c");
      } else if (kind === "rail_track") {
        px2(ctx2, 0, 0, 16, 16, "#8f887f");
        for (let x = 1; x < 16; x += 4) {
          px2(ctx2, x, 2, 2, 12, "#694c35");
        }
        px2(ctx2, 0, 4, 16, 2, "#c8d0d8");
        px2(ctx2, 0, 10, 16, 2, "#c8d0d8");
        px2(ctx2, 0, 5, 16, 1, "#7a848e");
        px2(ctx2, 0, 11, 16, 1, "#7a848e");
      }
      variants.push(c);
    }
    return variants;
  }
  function drawHouse(roof, roofDark, wall) {
    const [c, ctx2] = makeCanvas2(64, 48);
    px2(ctx2, 4, 44, 56, 4, "rgba(30,30,40,0.22)");
    px2(ctx2, 6, 22, 52, 23, wall);
    px2(ctx2, 6, 42, 52, 3, "#b8a996");
    for (let row = 0; row < 20; row++) {
      const inset = Math.max(0, 16 - row);
      px2(ctx2, 2 + Math.floor(inset / 2), 3 + row, 60 - inset, 1, row % 4 === 3 ? roofDark : roof);
    }
    px2(ctx2, 4, 21, 56, 2, roofDark);
    px2(ctx2, 46, 2, 6, 10, "#8d5b4c");
    px2(ctx2, 45, 2, 8, 2, "#694034");
    px2(ctx2, 27, 29, 10, 16, "#7a4b2a");
    px2(ctx2, 28, 30, 8, 14, "#9a633b");
    px2(ctx2, 34, 37, 2, 2, "#f4d06f");
    for (const wx of [12, 43]) {
      px2(ctx2, wx, 28, 9, 9, "#5e493a");
      px2(ctx2, wx + 1, 29, 7, 7, "#9ce0ff");
      px2(ctx2, wx + 4, 29, 1, 7, "#f8f6ef");
      px2(ctx2, wx + 1, 32, 7, 1, "#f8f6ef");
      px2(ctx2, wx - 1, 37, 11, 2, "#8b5e3c");
    }
    return c;
  }
  function drawShop(awningA, awningB, wall, signColor) {
    const [c, ctx2] = makeCanvas2(64, 48);
    px2(ctx2, 2, 44, 60, 4, "rgba(30,30,40,0.22)");
    px2(ctx2, 4, 4, 56, 41, wall);
    px2(ctx2, 4, 4, 56, 4, awningB);
    px2(ctx2, 16, 10, 32, 8, "#5b3c25");
    px2(ctx2, 17, 11, 30, 6, signColor);
    for (let x = 2; x < 62; x += 6) {
      px2(ctx2, x, 20, 3, 7, awningA);
      px2(ctx2, x + 3, 20, 3, 7, awningB);
    }
    px2(ctx2, 2, 27, 60, 2, "rgba(0,0,0,0.18)");
    px2(ctx2, 10, 30, 22, 12, "#5e493a");
    px2(ctx2, 11, 31, 20, 10, "#fff4cf");
    px2(ctx2, 14, 34, 4, 4, awningA);
    px2(ctx2, 21, 34, 6, 4, "#f0a64b");
    px2(ctx2, 40, 29, 12, 16, "#6e4527");
    px2(ctx2, 41, 30, 10, 14, "#8d5a34");
    px2(ctx2, 43, 32, 6, 5, "#bdeaff");
    return c;
  }
  function drawTree(foliage, foliageHi, foliageLo, big = false) {
    const [c, ctx2] = makeCanvas2(32, 32);
    px2(ctx2, 7, 27, 18, 4, "rgba(20,40,20,0.24)");
    px2(ctx2, 13, 18, 6, 11, "#7c4f2b");
    px2(ctx2, 14, 19, 2, 9, "#9c683e");
    const r = big ? 13 : 11;
    const cx = 16;
    const cy = big ? 12 : 13;
    for (let y = 1; y < 24; y++) {
      for (let x = 2; x < 30; x++) {
        const d = Math.hypot(x - cx, (y - cy) * 1.15);
        if (d <= r) {
          if (d > r - 1.1) px2(ctx2, x, y, 1, 1, "#265c2d");
          else if (y < cy - 3 && x < cx + 3 && (x + y) % 3 !== 0) px2(ctx2, x, y, 1, 1, foliageHi);
          else if (y > cy + 4) px2(ctx2, x, y, 1, 1, foliageLo);
          else px2(ctx2, x, y, 1, 1, foliage);
        }
      }
    }
    return c;
  }
  function createPixelAssets() {
    const tileKinds = [
      "grass",
      "grass_flower",
      "clover",
      "forest_floor",
      "dirt_path",
      "stone_plaza",
      "stone_trim",
      "wood_floor",
      "school_ground",
      "residential_road",
      "arcade_floor",
      "asphalt",
      "crosswalk",
      "platform",
      "rail_track",
      "water",
      "bridge",
      "dock",
      "sand"
    ];
    const tiles = {};
    for (const k of tileKinds) {
      tiles[k] = buildTileVariants(k);
    }
    const props = {};
    props["tree_oak"] = drawTree("#4ea34b", "#74c864", "#387e38");
    props["tree_round"] = drawTree("#58af65", "#82d686", "#3d874a");
    props["bigtree"] = drawTree("#3f964e", "#6bc46d", "#2d703b", true);
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 1, 3, 30, 12, "#387b3c");
      px2(ctx2, 2, 2, 28, 9, "#55a852");
      px2(ctx2, 4, 3, 8, 3, "#7ad06e");
      px2(ctx2, 18, 4, 8, 3, "#7ad06e");
      props["hedge"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 32);
      px2(ctx2, 2, 1, 12, 30, "#387b3c");
      px2(ctx2, 3, 2, 10, 26, "#55a852");
      px2(ctx2, 5, 4, 4, 6, "#7ad06e");
      props["hedge_v"] = c;
    }
    props["house_red"] = drawHouse("#d95f4b", "#a84132", "#fff4e3");
    props["house_blue"] = drawHouse("#4e8fd6", "#3469a6", "#f4f8ff");
    props["house_green"] = drawHouse("#5aa874", "#3d7d53", "#f7f5e8");
    props["house_amber"] = drawHouse("#e09a3e", "#b37224", "#fff5e6");
    props["shop_bakery"] = drawShop("#e87846", "#fff2dc", "#ffe9ce", "#f8d288");
    props["shop_books"] = drawShop("#4f86c6", "#eef6ff", "#f3eadb", "#b5dcff");
    props["shop_sweets"] = drawShop("#eb6f8a", "#fff0f4", "#fff4e8", "#ffd2dc");
    props["shop_veggie"] = drawShop("#5cb35c", "#f2ffe8", "#f6efd8", "#c6f09e");
    {
      const [c, ctx2] = makeCanvas2(48, 48);
      px2(ctx2, 4, 14, 40, 28, "#9e978e");
      px2(ctx2, 6, 16, 36, 24, "#cfc7bc");
      px2(ctx2, 8, 18, 32, 20, "#4caee0");
      px2(ctx2, 10, 20, 28, 16, "#6cc8f2");
      px2(ctx2, 19, 10, 10, 18, "#b5ada1");
      px2(ctx2, 16, 16, 16, 4, "#dfd8ce");
      px2(ctx2, 21, 6, 6, 6, "#e8e2d8");
      px2(ctx2, 22, 2, 4, 6, "#bcecff");
      px2(ctx2, 19, 4, 2, 4, "#dff6ff");
      px2(ctx2, 27, 4, 2, 4, "#dff6ff");
      props["fountain"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 4, 11, 3, 5, "#6e4526");
      px2(ctx2, 25, 11, 3, 5, "#6e4526");
      px2(ctx2, 2, 1, 28, 12, "#8b5a33");
      px2(ctx2, 4, 3, 24, 8, "#f0d8a8");
      px2(ctx2, 6, 4, 6, 5, "#ffffff");
      px2(ctx2, 14, 4, 6, 4, "#ffd2d2");
      px2(ctx2, 22, 4, 4, 5, "#cce8ff");
      props["bulletin"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 3, 12, 26, 3, "rgba(0,0,0,0.2)");
      px2(ctx2, 4, 3, 24, 5, "#b8743e");
      px2(ctx2, 4, 8, 24, 4, "#9a5b2c");
      px2(ctx2, 6, 11, 2, 4, "#543318");
      px2(ctx2, 24, 11, 2, 4, "#543318");
      props["bench"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(48, 16);
      px2(ctx2, 1, 2, 46, 12, "#8b5e3c");
      px2(ctx2, 2, 3, 44, 10, "#624129");
      const cols = ["#ff5f6d", "#ffd447", "#ff85b3", "#ff5f6d", "#ffd447", "#ff85b3"];
      for (let i = 0; i < 6; i++) {
        const fx = 5 + i * 7;
        px2(ctx2, fx, 7, 3, 4, "#4ca64c");
        px2(ctx2, fx - 1, 4, 4, 4, cols[i]);
      }
      props["flowerbed"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 32);
      px2(ctx2, 4, 27, 24, 3, "rgba(0,0,0,0.18)");
      px2(ctx2, 5, 4, 2, 24, "#d9534f");
      px2(ctx2, 25, 4, 2, 24, "#d9534f");
      px2(ctx2, 4, 4, 24, 3, "#f0ad4e");
      px2(ctx2, 11, 7, 1, 14, "#777");
      px2(ctx2, 15, 7, 1, 14, "#777");
      px2(ctx2, 10, 21, 7, 2, "#5bc0de");
      px2(ctx2, 20, 7, 1, 14, "#777");
      px2(ctx2, 22, 7, 1, 14, "#777");
      px2(ctx2, 19, 21, 5, 2, "#5bc0de");
      props["swing"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 32);
      px2(ctx2, 4, 27, 24, 3, "rgba(0,0,0,0.18)");
      px2(ctx2, 6, 8, 2, 20, "#3b82f6");
      px2(ctx2, 12, 8, 2, 20, "#3b82f6");
      px2(ctx2, 6, 8, 8, 3, "#fbbf24");
      for (let i = 0; i < 14; i++) {
        px2(ctx2, 12 + i, 10 + i, 4, 3, "#f59e0b");
      }
      props["slide"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 5, 13, 6, 2, "rgba(0,0,0,0.2)");
      px2(ctx2, 6, 4, 4, 10, "#d93838");
      px2(ctx2, 5, 3, 6, 3, "#eb4c4c");
      px2(ctx2, 6, 6, 4, 1, "#551212");
      props["mailbox"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 7, 6, 2, 9, "#f29e2e");
      px2(ctx2, 4, 1, 8, 7, "#f29e2e");
      px2(ctx2, 5, 2, 6, 5, "#bfe9ff");
      px2(ctx2, 6, 3, 2, 2, "#ffffff");
      props["mirror"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 3, 12, 10, 3, "#9e978e");
      px2(ctx2, 5, 6, 6, 7, "#cfc7bc");
      px2(ctx2, 4, 4, 8, 3, "#f4d06f");
      px2(ctx2, 7, 2, 2, 3, "#7a5c2e");
      props["sundial"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 3, 11, 10, 4, "#9a5b32");
      px2(ctx2, 2, 4, 12, 8, "#4ea34b");
      px2(ctx2, 3, 4, 4, 4, "#6aa6f8");
      px2(ctx2, 9, 5, 4, 4, "#9b7cf7");
      px2(ctx2, 6, 3, 4, 3, "#88c5ff");
      props["hydrangea"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 4, 10, 8, 5, "#b86c3e");
      px2(ctx2, 3, 4, 10, 7, "#58af52");
      px2(ctx2, 5, 5, 2, 2, "#ff7788");
      props["potted_plant"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 2, 8, 12, 7, "#a87c52");
      px2(ctx2, 2, 4, 12, 5, "#59ab52");
      px2(ctx2, 4, 3, 3, 3, "#ffd447");
      px2(ctx2, 9, 4, 3, 3, "#ff6f7d");
      props["planter"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 7, 6, 2, 9, "#7a4b2a");
      px2(ctx2, 2, 2, 12, 5, "#d9a466");
      px2(ctx2, 3, 3, 10, 3, "#f6dfb8");
      props["signpost"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 32);
      px2(ctx2, 6, 27, 4, 3, "#3b424d");
      px2(ctx2, 7, 8, 2, 20, "#4f5866");
      px2(ctx2, 5, 3, 6, 6, "#ffeaa0");
      px2(ctx2, 4, 2, 8, 2, "#3b424d");
      props["lamp"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 2, 3, 8, 12, "#4ea3f0");
      px2(ctx2, 12, 3, 8, 12, "#58b368");
      px2(ctx2, 22, 3, 8, 12, "#f0b84e");
      px2(ctx2, 4, 6, 4, 3, "#ffffff");
      px2(ctx2, 14, 6, 4, 3, "#ffffff");
      px2(ctx2, 24, 6, 4, 3, "#ffffff");
      props["recycling"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 2, 4, 12, 11, "#b8743e");
      px2(ctx2, 4, 5, 8, 5, "#e63946");
      px2(ctx2, 18, 4, 12, 11, "#b8743e");
      px2(ctx2, 20, 5, 8, 5, "#52b788");
      props["veggie_crates"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 4, 4, 8, 11, "#8b5a33");
      px2(ctx2, 5, 5, 6, 6, "#fff2d6");
      px2(ctx2, 6, 7, 4, 2, "#e87846");
      props["bakery_sign"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(48, 32);
      px2(ctx2, 4, 16, 40, 14, "#e6a868");
      px2(ctx2, 4, 22, 40, 8, "#c27e42");
      for (let x = 2; x < 46; x += 6) {
        px2(ctx2, x, 4, 3, 8, "#f06478");
        px2(ctx2, x + 3, 4, 3, 8, "#ffffff");
      }
      px2(ctx2, 6, 12, 2, 6, "#7a4b2a");
      px2(ctx2, 40, 12, 2, 6, "#7a4b2a");
      props["stall_crepe"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 32);
      px2(ctx2, 2, 4, 12, 26, "#e04f5f");
      px2(ctx2, 4, 7, 8, 10, "#d8f3ff");
      px2(ctx2, 4, 22, 8, 5, "#333a44");
      props["vending"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 2, 2, 28, 12, "rgba(255, 248, 200, 0.45)");
      px2(ctx2, 5, 4, 6, 8, "rgba(180, 235, 255, 0.5)");
      px2(ctx2, 21, 4, 6, 8, "rgba(180, 235, 255, 0.5)");
      props["arcade_arch"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(48, 16);
      px2(ctx2, 0, 12, 48, 3, "rgba(0,0,0,0.14)");
      px2(ctx2, 0, 5, 48, 2, "#c89b68");
      px2(ctx2, 0, 9, 48, 2, "#b08250");
      for (let x = 2; x < 48; x += 8) {
        px2(ctx2, x, 3, 3, 11, "#a67644");
        px2(ctx2, x, 3, 2, 2, "#dfb585");
      }
      props["fence_h"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 32);
      px2(ctx2, 8, 27, 16, 4, "rgba(15,35,18,0.25)");
      px2(ctx2, 13, 21, 6, 8, "#6b4226");
      for (let tier = 0; tier < 3; tier++) {
        const topY = 2 + tier * 6;
        const halfBase = 6 + tier * 3;
        for (let r = 0; r < 9; r++) {
          const w = Math.max(2, Math.round((r + 1) / 9 * halfBase * 2));
          const x0 = 16 - Math.floor(w / 2);
          px2(ctx2, x0, topY + r, w, 1, r < 3 ? "#3b8c52" : r > 6 ? "#1f5932" : "#2c7342");
        }
      }
      props["tree_pine"] = c;
    }
    {
      const c = drawTree("#4f9c46", "#7ac75e", "#357431", true);
      const ctx2 = c.getContext("2d");
      for (const [ax, ay] of [[7, 26], [11, 28], [21, 27], [24, 25]]) {
        px2(ctx2, ax, ay, 3, 2, "#8b5a2b");
        px2(ctx2, ax, ay - 1, 3, 1, "#5c3a1a");
      }
      props["acorn_tree"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 32);
      px2(ctx2, 6, 27, 20, 4, "rgba(15,40,30,0.22)");
      px2(ctx2, 13, 17, 6, 12, "#7d5638");
      px2(ctx2, 5, 4, 22, 12, "#62b86d");
      px2(ctx2, 8, 2, 16, 8, "#85d68a");
      for (let x = 5; x <= 25; x += 3) {
        const len = 8 + x * 7 % 6;
        px2(ctx2, x, 13, 2, len, x % 2 === 0 ? "#4ca358" : "#73c97b");
      }
      props["willow_tree"] = c;
    }
    props["ginkgo_tree"] = drawTree("#d8b83c", "#f5da64", "#b08e24", true);
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 7, 8, 2, 7, "#6b4226");
      px2(ctx2, 4, 4, 8, 6, "#d9a466");
      px2(ctx2, 3, 3, 10, 2, "#8b5a33");
      px2(ctx2, 5, 2, 6, 1, "#8b5a33");
      px2(ctx2, 7, 6, 2, 2, "#2d1e12");
      px2(ctx2, 7, 6, 1, 1, "#ffe066");
      props["birdhouse"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 3, 12, 10, 3, "rgba(0,0,0,0.2)");
      px2(ctx2, 4, 6, 8, 7, "#8c5a34");
      px2(ctx2, 4, 5, 8, 3, "#d9b382");
      px2(ctx2, 5, 6, 6, 1, "#b88c58");
      px2(ctx2, 2, 10, 3, 2, "#e65c4f");
      px2(ctx2, 3, 12, 1, 2, "#fff4e0");
      px2(ctx2, 11, 9, 3, 2, "#f0a64b");
      px2(ctx2, 12, 11, 1, 2, "#fff4e0");
      props["stump"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 2, 8, 6, 5, "#8c949c");
      px2(ctx2, 3, 8, 4, 2, "#b4bcc4");
      px2(ctx2, 9, 6, 5, 4, "#7a828a");
      px2(ctx2, 10, 6, 3, 2, "#a3abb3");
      px2(ctx2, 7, 11, 4, 3, "#98a0a8");
      props["river_rock"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      for (let x = 3; x < 29; x += 4) {
        px2(ctx2, x, 4, 2, 11, "#4d964b");
        px2(ctx2, x + 1, 6, 1, 9, "#73bd68");
        if (x % 8 === 3) px2(ctx2, x, 2, 2, 3, "#7a4b2a");
      }
      props["reed_clump"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 5, 4, 6, 11, "#8b5a33");
      px2(ctx2, 4, 2, 8, 3, "#c88c52");
      px2(ctx2, 6, 5, 2, 8, "#a66e3f");
      props["bridge_post"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(96, 64);
      px2(ctx2, 4, 58, 88, 5, "rgba(30,30,40,0.22)");
      px2(ctx2, 6, 22, 84, 37, "#f5ebd8");
      px2(ctx2, 6, 55, 84, 4, "#b89f82");
      for (let r = 0; r < 18; r++) {
        const inset = Math.max(0, 14 - r);
        px2(ctx2, 3 + Math.floor(inset / 2), 4 + r, 90 - inset, 1, r % 4 === 3 ? "#3b5878" : "#4f7399");
      }
      px2(ctx2, 34, 12, 28, 12, "#efe2ca");
      px2(ctx2, 44, 14, 8, 8, "#3b5878");
      px2(ctx2, 45, 15, 6, 6, "#fff8e7");
      px2(ctx2, 47, 16, 1, 3, "#333");
      px2(ctx2, 48, 18, 2, 1, "#333");
      for (const cx of [14, 32, 60, 78]) {
        px2(ctx2, cx, 24, 4, 32, "#e2d2b8");
      }
      px2(ctx2, 40, 34, 16, 25, "#6b4226");
      px2(ctx2, 42, 36, 12, 23, "#8c5a34");
      px2(ctx2, 44, 38, 8, 8, "#bdeaff");
      for (const wx of [20, 66]) {
        px2(ctx2, wx, 29, 10, 16, "#5c4636");
        px2(ctx2, wx + 1, 30, 8, 14, "#a6e1ff");
        px2(ctx2, wx + 5, 30, 1, 14, "#f8f4e8");
        px2(ctx2, wx + 1, 36, 8, 1, "#f8f4e8");
      }
      props["building_library"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 6, 10, 4, 5, "#6e4526");
      px2(ctx2, 3, 3, 10, 8, "#a66e3f");
      px2(ctx2, 4, 4, 8, 6, "#fff3db");
      px2(ctx2, 5, 5, 2, 4, "#e05a4f");
      px2(ctx2, 8, 5, 2, 4, "#4e8fd6");
      px2(ctx2, 10, 5, 1, 4, "#58b368");
      props["book_kiosk"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 3, 12, 10, 3, "#8c887e");
      px2(ctx2, 4, 3, 8, 10, "#b8b4aa");
      px2(ctx2, 5, 4, 6, 8, "#d4d0c7");
      px2(ctx2, 6, 5, 4, 1, "#6e6a62");
      px2(ctx2, 6, 7, 4, 1, "#6e6a62");
      px2(ctx2, 6, 9, 3, 1, "#6e6a62");
      props["history_stone"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 4, 11, 3, 5, "#6e4526");
      px2(ctx2, 25, 11, 3, 5, "#6e4526");
      px2(ctx2, 2, 1, 28, 12, "#7d5333");
      px2(ctx2, 4, 3, 24, 8, "#f5e6c4");
      px2(ctx2, 6, 4, 5, 3, "#58a85c");
      px2(ctx2, 13, 4, 6, 2, "#5cb8e6");
      px2(ctx2, 21, 4, 5, 3, "#c88c52");
      px2(ctx2, 6, 8, 6, 2, "#86c86b");
      px2(ctx2, 14, 7, 4, 3, "#e6b85c");
      px2(ctx2, 20, 8, 6, 2, "#d96e7a");
      props["town_map_board"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(112, 64);
      px2(ctx2, 4, 58, 104, 5, "rgba(30,30,40,0.22)");
      px2(ctx2, 6, 16, 100, 43, "#fbf6ea");
      px2(ctx2, 6, 55, 100, 4, "#c7baa3");
      px2(ctx2, 4, 12, 104, 6, "#d46b4a");
      px2(ctx2, 4, 17, 104, 2, "#a84b2e");
      px2(ctx2, 46, 4, 20, 14, "#f5ebd6");
      px2(ctx2, 44, 3, 24, 3, "#d46b4a");
      px2(ctx2, 52, 7, 8, 8, "#ffffff");
      px2(ctx2, 52, 7, 8, 1, "#4f5d6b");
      px2(ctx2, 55, 9, 1, 3, "#222");
      px2(ctx2, 56, 11, 2, 1, "#222");
      px2(ctx2, 46, 38, 20, 21, "#7a5233");
      px2(ctx2, 48, 40, 16, 19, "#a6744c");
      px2(ctx2, 50, 42, 12, 8, "#bdeaff");
      for (const wx of [12, 28, 72, 88]) {
        px2(ctx2, wx, 23, 12, 10, "#5e5045");
        px2(ctx2, wx + 1, 24, 10, 8, "#9ce0ff");
        px2(ctx2, wx, 39, 12, 10, "#5e5045");
        px2(ctx2, wx + 1, 40, 10, 8, "#9ce0ff");
      }
      props["building_school"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 5, 10, 2, 5, "#d8d8d8");
      px2(ctx2, 9, 10, 2, 5, "#d8d8d8");
      px2(ctx2, 3, 3, 10, 8, "#ffffff");
      px2(ctx2, 2, 2, 12, 2, "#e2e6ec");
      px2(ctx2, 4, 5, 8, 1, "#b8c0cc");
      px2(ctx2, 4, 7, 8, 1, "#b8c0cc");
      px2(ctx2, 4, 9, 8, 1, "#b8c0cc");
      props["weather_box"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(48, 16);
      px2(ctx2, 1, 3, 46, 11, "#8b5e3c");
      px2(ctx2, 2, 4, 44, 9, "#624129");
      for (let i = 0; i < 6; i++) {
        const fx = 5 + i * 7;
        px2(ctx2, fx + 1, 7, 2, 5, "#469e46");
        px2(ctx2, fx - 1, 2, 5, 5, "#ffd43b");
        px2(ctx2, fx, 3, 3, 3, "#6e401d");
      }
      props["sunflower_bed"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 3, 12, 26, 3, "rgba(0,0,0,0.16)");
      px2(ctx2, 4, 3, 2, 11, "#3b82f6");
      px2(ctx2, 15, 5, 2, 9, "#ef4444");
      px2(ctx2, 26, 7, 2, 7, "#f59e0b");
      px2(ctx2, 5, 4, 11, 2, "#cbd5e1");
      px2(ctx2, 16, 6, 11, 2, "#cbd5e1");
      props["horizontal_bar"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 32);
      px2(ctx2, 6, 6, 20, 20, "rgba(255,255,255,0.28)");
      px2(ctx2, 6, 6, 2, 22, "#ffffff");
      px2(ctx2, 24, 6, 2, 22, "#ffffff");
      px2(ctx2, 6, 6, 20, 2, "#ffffff");
      for (let y = 10; y < 26; y += 4) px2(ctx2, 8, y, 16, 1, "rgba(255,255,255,0.55)");
      for (let x = 10; x < 24; x += 4) px2(ctx2, x, 8, 1, 18, "rgba(255,255,255,0.55)");
      props["soccer_goal"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(96, 48);
      px2(ctx2, 4, 43, 88, 4, "rgba(30,30,40,0.22)");
      px2(ctx2, 6, 16, 84, 28, "#f4f6fa");
      px2(ctx2, 6, 40, 84, 4, "#a8b2c0");
      px2(ctx2, 3, 10, 90, 8, "#3d72a6");
      px2(ctx2, 3, 17, 90, 2, "#295178");
      px2(ctx2, 38, 4, 20, 12, "#ffffff");
      px2(ctx2, 36, 3, 24, 3, "#3d72a6");
      px2(ctx2, 45, 6, 6, 6, "#e3f0ff");
      px2(ctx2, 47, 7, 1, 3, "#222");
      px2(ctx2, 48, 9, 2, 1, "#222");
      px2(ctx2, 36, 25, 24, 19, "#394657");
      px2(ctx2, 38, 27, 20, 17, "#cfe8ff");
      px2(ctx2, 42, 34, 3, 10, "#e87846");
      px2(ctx2, 51, 34, 3, 10, "#e87846");
      for (const wx of [14, 68]) {
        px2(ctx2, wx, 24, 14, 12, "#4a5a6e");
        px2(ctx2, wx + 1, 25, 12, 10, "#a6dcff");
      }
      props["building_station"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(96, 32);
      px2(ctx2, 3, 27, 90, 3, "rgba(20,25,35,0.28)");
      px2(ctx2, 4, 4, 88, 23, "#fff9eb");
      px2(ctx2, 4, 4, 88, 4, "#3d8b6e");
      px2(ctx2, 4, 18, 88, 5, "#e67e22");
      px2(ctx2, 4, 23, 88, 4, "#3d8b6e");
      for (let x = 10; x < 84; x += 12) {
        px2(ctx2, x, 9, 8, 8, "#384654");
        px2(ctx2, x + 1, 10, 6, 6, "#a6e1ff");
      }
      px2(ctx2, 5, 19, 2, 3, "#ffe066");
      px2(ctx2, 89, 19, 2, 3, "#ff6b6b");
      props["train_car"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(48, 32);
      px2(ctx2, 4, 26, 40, 4, "rgba(20,25,35,0.25)");
      px2(ctx2, 4, 6, 40, 20, "#ffffff");
      px2(ctx2, 4, 17, 40, 6, "#3b82f6");
      px2(ctx2, 4, 6, 40, 3, "#60a5fa");
      for (let x = 7; x < 38; x += 9) {
        px2(ctx2, x, 10, 7, 6, "#9ce0ff");
      }
      px2(ctx2, 9, 24, 6, 5, "#2c313d");
      px2(ctx2, 33, 24, 6, 5, "#2c313d");
      props["town_bus"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 3, 3, 18, 3, "#3b82f6");
      px2(ctx2, 5, 6, 2, 9, "#64748b");
      px2(ctx2, 17, 6, 2, 9, "#64748b");
      px2(ctx2, 7, 10, 10, 3, "#cbd5e1");
      px2(ctx2, 25, 7, 2, 8, "#475569");
      px2(ctx2, 23, 2, 6, 6, "#2563eb");
      px2(ctx2, 24, 3, 4, 4, "#ffffff");
      props["bus_stop"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 7, 8, 2, 7, "#64748b");
      px2(ctx2, 4, 1, 8, 9, "#334155");
      px2(ctx2, 6, 2, 4, 2, "#ef4444");
      px2(ctx2, 6, 5, 4, 2, "#facc15");
      px2(ctx2, 6, 8, 4, 2, "#22c55e");
      props["traffic_light"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 16);
      px2(ctx2, 5, 11, 2, 5, "#475569");
      px2(ctx2, 25, 11, 2, 5, "#475569");
      px2(ctx2, 2, 1, 28, 11, "#334155");
      px2(ctx2, 4, 3, 24, 7, "#f8fafc");
      px2(ctx2, 5, 4, 10, 2, "#3b82f6");
      px2(ctx2, 5, 7, 10, 2, "#f59e0b");
      px2(ctx2, 17, 4, 9, 5, "#e2e8f0");
      px2(ctx2, 18, 5, 7, 1, "#ef4444");
      px2(ctx2, 18, 7, 7, 1, "#22c55e");
      props["timetable_board"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(64, 48);
      px2(ctx2, 4, 43, 56, 4, "rgba(30,30,40,0.22)");
      px2(ctx2, 6, 14, 52, 30, "#f4f7fb");
      px2(ctx2, 6, 40, 52, 4, "#94a3b8");
      px2(ctx2, 4, 10, 56, 6, "#264673");
      px2(ctx2, 28, 4, 8, 6, "#e53e3e");
      px2(ctx2, 30, 5, 4, 3, "#feb2b2");
      px2(ctx2, 29, 18, 6, 6, "#f6ad55");
      px2(ctx2, 31, 19, 2, 4, "#fefcbf");
      px2(ctx2, 12, 26, 16, 18, "#3b5878");
      px2(ctx2, 14, 28, 12, 16, "#bde3ff");
      px2(ctx2, 36, 26, 16, 12, "#3b5878");
      px2(ctx2, 38, 28, 12, 8, "#cfeaff");
      props["building_police_box"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(80, 48);
      px2(ctx2, 4, 43, 72, 4, "rgba(30,30,40,0.22)");
      px2(ctx2, 6, 14, 68, 30, "#f8f5f0");
      px2(ctx2, 6, 40, 68, 4, "#a8a29e");
      px2(ctx2, 4, 8, 72, 8, "#d63b3b");
      px2(ctx2, 4, 15, 72, 2, "#9e2626");
      px2(ctx2, 36, 3, 8, 5, "#ef4444");
      px2(ctx2, 38, 4, 4, 2, "#fecaca");
      px2(ctx2, 12, 24, 32, 20, "#475569");
      for (let y = 26; y < 42; y += 4) {
        px2(ctx2, 14, y, 28, 2, "#94a3b8");
      }
      px2(ctx2, 50, 24, 18, 12, "#5c4b42");
      px2(ctx2, 52, 26, 14, 8, "#bae6fd");
      px2(ctx2, 56, 18, 6, 4, "#fbbf24");
      props["building_fire_station"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(48, 32);
      px2(ctx2, 4, 26, 40, 4, "rgba(20,25,35,0.26)");
      px2(ctx2, 4, 8, 40, 18, "#dc2626");
      px2(ctx2, 4, 17, 40, 3, "#f8fafc");
      px2(ctx2, 7, 10, 10, 7, "#bae6fd");
      px2(ctx2, 16, 4, 26, 3, "#cbd5e1");
      for (let x = 18; x < 40; x += 4) px2(ctx2, x, 4, 1, 3, "#64748b");
      px2(ctx2, 10, 5, 4, 3, "#fde047");
      px2(ctx2, 22, 11, 18, 10, "#e2e8f0");
      px2(ctx2, 24, 13, 14, 2, "#94a3b8");
      px2(ctx2, 24, 17, 14, 2, "#94a3b8");
      px2(ctx2, 9, 24, 6, 5, "#1e293b");
      px2(ctx2, 33, 24, 6, 5, "#1e293b");
      props["fire_truck"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 48);
      px2(ctx2, 5, 43, 22, 4, "rgba(30,30,40,0.24)");
      px2(ctx2, 8, 12, 16, 32, "#c86d4f");
      px2(ctx2, 6, 38, 20, 6, "#9e533b");
      for (let r = 0; r < 10; r++) {
        const w = 4 + r * 2;
        px2(ctx2, 16 - Math.floor(w / 2), 2 + r, w, 1, r % 2 === 0 ? "#3b5878" : "#2d445e");
      }
      px2(ctx2, 10, 16, 12, 12, "#4a3525");
      px2(ctx2, 11, 17, 10, 10, "#fffdf5");
      px2(ctx2, 15, 19, 2, 4, "#222");
      px2(ctx2, 16, 22, 4, 1, "#222");
      px2(ctx2, 12, 32, 8, 10, "#6e4526");
      props["clock_tower"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(32, 32);
      px2(ctx2, 6, 27, 20, 4, "rgba(30,30,40,0.22)");
      px2(ctx2, 8, 19, 16, 9, "#b5ada1");
      px2(ctx2, 10, 17, 12, 3, "#d6cfc4");
      px2(ctx2, 13, 6, 6, 5, "#5a8a7a");
      px2(ctx2, 11, 11, 10, 6, "#487365");
      px2(ctx2, 14, 7, 2, 2, "#82b5a4");
      props["town_statue"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 7, 9, 2, 6, "#7a4b2a");
      px2(ctx2, 2, 2, 12, 8, "#3b8c52");
      px2(ctx2, 3, 3, 10, 6, "#f4fbf6");
      px2(ctx2, 4, 4, 8, 1, "#3b8c52");
      px2(ctx2, 4, 6, 6, 1, "#e07a24");
      props["park_rules_sign"] = c;
    }
    {
      const [c, ctx2] = makeCanvas2(16, 16);
      px2(ctx2, 7, 8, 2, 7, "#64748b");
      px2(ctx2, 3, 1, 10, 8, "#2563eb");
      px2(ctx2, 4, 2, 8, 6, "#ffffff");
      px2(ctx2, 7, 3, 2, 2, "#2563eb");
      px2(ctx2, 6, 5, 4, 2, "#2563eb");
      props["crosswalk_sign"] = c;
    }
    const drawTownsperson = (hair, hat, top, accent, pants) => {
      const [c, ctx2] = makeCanvas2(16, 24);
      px2(ctx2, 4, 3, 8, 7, "#ffdfc4");
      px2(ctx2, 4, 2, 8, 3, hair);
      px2(ctx2, 3, 4, 2, 4, hair);
      px2(ctx2, 11, 4, 2, 4, hair);
      if (hat) {
        px2(ctx2, 3, 1, 10, 3, hat);
        px2(ctx2, 4, 0, 8, 2, hat);
      }
      px2(ctx2, 5, 6, 2, 2, "#222");
      px2(ctx2, 9, 6, 2, 2, "#222");
      px2(ctx2, 4, 8, 1, 1, "#f4a29e");
      px2(ctx2, 11, 8, 1, 1, "#f4a29e");
      px2(ctx2, 4, 10, 8, 7, top);
      px2(ctx2, 6, 11, 4, 5, accent);
      px2(ctx2, 2, 11, 2, 5, top);
      px2(ctx2, 12, 11, 2, 5, top);
      px2(ctx2, 2, 15, 2, 2, "#ffdfc4");
      px2(ctx2, 12, 15, 2, 2, "#ffdfc4");
      px2(ctx2, 5, 17, 2, 5, pants);
      px2(ctx2, 9, 17, 2, 5, pants);
      px2(ctx2, 4, 21, 3, 2, "#4a3525");
      px2(ctx2, 9, 21, 3, 2, "#4a3525");
      return c;
    };
    props["npc_baker"] = drawTownsperson("#6b3e26", "#ffffff", "#e87846", "#ffffff", "#5b4636");
    props["npc_station"] = drawTownsperson("#2c313d", "#1e3a5f", "#2c5d8f", "#facc15", "#1e293b");
    props["npc_police"] = drawTownsperson("#222831", "#1e3a5f", "#284a7e", "#f6ad55", "#1e293b");
    props["npc_firefighter"] = drawTownsperson("#332924", "#dc2626", "#ef4444", "#facc15", "#334155");
    props["npc_librarian"] = drawTownsperson("#5c3d2e", null, "#8c6248", "#f5ebd8", "#4a3a30");
    props["npc_teacher"] = drawTownsperson("#3b2f2f", null, "#3f7d58", "#fff8e7", "#374151");
    props["npc_kid"] = drawTownsperson("#7a4420", "#f59e0b", "#fb923c", "#fef3c7", "#3b82f6");
    props["npc_shopper"] = drawTownsperson("#6e473b", null, "#d96e8c", "#ffe4ec", "#4b5563");
    props["npc_elder"] = drawTownsperson("#cbd5e1", "#8b5a33", "#528065", "#e2f0e6", "#475569");
    registerExtraAssets(tiles, props);
    applyIllustratedBrushup(tiles, props);
    registerTownExtraProps(props);
    registerTownLifeV14Props(props);
    registerTownV15Props(props);
    return { tiles, props };
  }

  // src/platform.ts
  var SAVE_KEY = "navi_town_save_v1";
  var AUDIO_PREF_KEY = "navi_town_audio_enabled";
  var SKETCH_KEY_PREFIX = "navi_sketch_";
  var memoryFallback = /* @__PURE__ */ new Map();
  function persistAudioEnabled(enabled) {
    const val = enabled ? "1" : "0";
    try {
      window.localStorage.setItem(AUDIO_PREF_KEY, val);
    } catch {
      memoryFallback.set(AUDIO_PREF_KEY, val);
    }
  }
  function readLocalAudioEnabled() {
    try {
      const raw = window.localStorage.getItem(AUDIO_PREF_KEY);
      if (raw === "1" || raw === "true") return true;
      if (raw === "0" || raw === "false") return false;
    } catch {
      const mem = memoryFallback.get(AUDIO_PREF_KEY);
      if (mem === "1" || mem === "true") return true;
      if (mem === "0" || mem === "false") return false;
    }
    return null;
  }
  var VALID_CHARS = ["riku", "sora", "kai", "saku", "tsuki", "nami"];
  var VALID_WEATHERS = ["sunny", "rainy"];
  var VALID_SEASONS = ["spring", "summer", "autumn", "winter"];
  var VALID_OBS_CATS = ["creatures", "plants", "wonders", "free"];
  var VALID_AREAS = [
    "forest",
    "riverside",
    "library",
    "park",
    "plaza",
    "school",
    "school_inside",
    "residential",
    "home_inside",
    "shopping",
    "station"
  ];
  function createDefaultSave() {
    return {
      schemaVersion: 6,
      activeCharacter: "riku",
      currentMap: "town",
      // Start in Central Plaza (middle-center of the 3x3 town) right below the fountain promenade
      playerX: 46 * 48 + 24,
      playerY: 38 * 48 + 24,
      townX: 46 * 48 + 24,
      townY: 38 * 48 + 24,
      discovered: {},
      clearedQuizzes: {},
      completedMinigames: {},
      visitedAreas: ["plaza"],
      talkedNpcs: [],
      talkedTownspeople: [],
      nicoCoins: 500,
      boughtBreads: [],
      journal: [],
      audioEnabled: true,
      timeMinutes: 9 * 60 + 30,
      weather: "sunny",
      season: "spring",
      playMode: "free",
      activeMission: null,
      completedMissions: {},
      observations: {}
    };
  }
  function hydrateSave(raw) {
    const def = createDefaultSave();
    if (!raw || typeof raw !== "object") return def;
    const r = raw;
    const activeCharacter = VALID_CHARS.includes(r.activeCharacter) ? r.activeCharacter : def.activeCharacter;
    const currentMap = r.currentMap === "school_inside" ? "school_inside" : r.currentMap === "home_inside" ? "home_inside" : "town";
    const discovered = {};
    if (r.discovered && typeof r.discovered === "object") {
      for (const [k, v] of Object.entries(r.discovered)) {
        if (v && typeof v === "object" && typeof v.id === "string") {
          discovered[k] = {
            id: v.id,
            discoveredBy: VALID_CHARS.includes(v.discoveredBy) ? v.discoveredBy : "riku",
            area: VALID_AREAS.includes(v.area) ? v.area : "plaza",
            timestamp: Number.isFinite(v.timestamp) ? v.timestamp : Date.now()
          };
        }
      }
    }
    const clearedQuizzes = {};
    if (r.clearedQuizzes && typeof r.clearedQuizzes === "object") {
      for (const [k, v] of Object.entries(r.clearedQuizzes)) {
        if (v === true) clearedQuizzes[k] = true;
      }
    }
    const completedMinigames = {};
    if (r.completedMinigames && typeof r.completedMinigames === "object") {
      for (const [k, v] of Object.entries(r.completedMinigames)) {
        if (v && typeof v === "object" && typeof v.id === "string") {
          completedMinigames[k] = {
            id: v.id,
            count: Number.isFinite(v.count) ? Math.max(1, Math.floor(v.count)) : 1,
            completedBy: VALID_CHARS.includes(v.completedBy) ? v.completedBy : "riku",
            note: typeof v.note === "string" ? v.note : "",
            timestamp: Number.isFinite(v.timestamp) ? v.timestamp : Date.now()
          };
        }
      }
    }
    const visitedAreas = Array.isArray(r.visitedAreas) ? r.visitedAreas.filter((a) => VALID_AREAS.includes(a)) : [...def.visitedAreas];
    if (visitedAreas.length === 0) visitedAreas.push("plaza");
    const talkedNpcs = Array.isArray(r.talkedNpcs) ? r.talkedNpcs.filter((c) => VALID_CHARS.includes(c)) : [];
    const talkedTownspeople = Array.isArray(r.talkedTownspeople) ? r.talkedTownspeople.filter((s) => typeof s === "string") : [];
    const boughtBreads = Array.isArray(r.boughtBreads) ? r.boughtBreads.filter((s) => typeof s === "string") : [];
    const nicoCoins = Number.isFinite(r.nicoCoins) ? Math.max(0, Math.floor(r.nicoCoins)) : def.nicoCoins;
    const journal = Array.isArray(r.journal) ? r.journal.slice(0, 60) : [];
    const isLegacyV1 = (r.schemaVersion ?? 1) < 2;
    let playerX = Number.isFinite(r.playerX) ? r.playerX : def.playerX;
    let playerY = Number.isFinite(r.playerY) ? r.playerY : def.playerY;
    if (isLegacyV1 && Number.isFinite(r.playerY)) {
      playerY += 24 * 48;
    }
    const maxX = currentMap === "school_inside" ? 35 * 48 : currentMap === "home_inside" ? 27 * 48 : 95 * 48;
    const maxY = currentMap === "school_inside" ? 23 * 48 : currentMap === "home_inside" ? 19 * 48 : 71 * 48;
    if (playerX < 48 || playerX > maxX || playerY < 48 || playerY > maxY) {
      playerX = currentMap === "school_inside" ? 17.5 * 48 + 24 : currentMap === "home_inside" ? 13.5 * 48 + 24 : def.playerX;
      playerY = currentMap === "school_inside" ? 20 * 48 + 24 : currentMap === "home_inside" ? 16.5 * 48 + 24 : def.playerY;
    }
    const weather = VALID_WEATHERS.includes(r.weather) ? r.weather : def.weather;
    const season = VALID_SEASONS.includes(r.season) ? r.season : def.season;
    const playMode = r.playMode === "mission" ? "mission" : "free";
    let activeMission = null;
    if (r.activeMission && typeof r.activeMission === "object" && typeof r.activeMission.missionId === "string") {
      const stepCounts = {};
      if (r.activeMission.stepCounts && typeof r.activeMission.stepCounts === "object") {
        for (const [sk, sv] of Object.entries(r.activeMission.stepCounts)) {
          if (Number.isFinite(sv)) stepCounts[sk] = Math.max(0, Math.floor(sv));
        }
      }
      const matchedKeys = {};
      if (r.activeMission.matchedKeys && typeof r.activeMission.matchedKeys === "object") {
        for (const [mk, mv] of Object.entries(r.activeMission.matchedKeys)) {
          if (Array.isArray(mv)) {
            matchedKeys[mk] = mv.filter((s) => typeof s === "string");
          }
        }
      }
      activeMission = {
        missionId: r.activeMission.missionId,
        stepCounts,
        matchedKeys,
        startedAt: Number.isFinite(r.activeMission.startedAt) ? r.activeMission.startedAt : Date.now()
      };
    }
    const completedMissions = {};
    if (r.completedMissions && typeof r.completedMissions === "object") {
      for (const [k, v] of Object.entries(r.completedMissions)) {
        if (v && typeof v === "object" && typeof v.id === "string") {
          completedMissions[k] = {
            id: v.id,
            count: Number.isFinite(v.count) ? Math.max(1, Math.floor(v.count)) : 1,
            completedBy: VALID_CHARS.includes(v.completedBy) ? v.completedBy : "riku",
            timestamp: Number.isFinite(v.timestamp) ? v.timestamp : Date.now()
          };
        }
      }
    }
    const observations = {};
    if (r.observations && typeof r.observations === "object") {
      for (const [k, v] of Object.entries(r.observations)) {
        if (v && typeof v === "object" && typeof v.id === "string" && typeof v.title === "string") {
          observations[k] = {
            id: v.id,
            discoveryId: typeof v.discoveryId === "string" ? v.discoveryId : void 0,
            title: v.title,
            category: VALID_OBS_CATS.includes(v.category) ? v.category : "free",
            area: VALID_AREAS.includes(v.area) ? v.area : "plaza",
            season: VALID_SEASONS.includes(v.season) ? v.season : "spring",
            weather: VALID_WEATHERS.includes(v.weather) ? v.weather : "sunny",
            timeLabel: typeof v.timeLabel === "string" ? v.timeLabel : "あさ",
            characterId: VALID_CHARS.includes(v.characterId) ? v.characterId : "riku",
            stamps: Array.isArray(v.stamps) ? v.stamps.filter((s) => typeof s === "string").slice(0, 10) : [],
            soundNote: typeof v.soundNote === "string" ? v.soundNote.slice(0, 80) : "",
            memo: typeof v.memo === "string" ? v.memo.slice(0, 320) : "",
            hasSketch: Boolean(v.hasSketch),
            createdAt: Number.isFinite(v.createdAt) ? v.createdAt : Date.now(),
            updatedAt: Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now()
          };
        }
      }
    }
    return {
      schemaVersion: 6,
      activeCharacter,
      currentMap,
      playerX,
      playerY,
      townX: Number.isFinite(r.townX) ? r.townX : def.townX,
      townY: Number.isFinite(r.townY) ? r.townY : def.townY,
      discovered,
      clearedQuizzes,
      completedMinigames,
      visitedAreas,
      talkedNpcs,
      talkedTownspeople,
      nicoCoins,
      boughtBreads,
      journal,
      audioEnabled: typeof r.audioEnabled === "boolean" ? r.audioEnabled : true,
      timeMinutes: Number.isFinite(r.timeMinutes) ? r.timeMinutes : def.timeMinutes,
      weather,
      season,
      playMode,
      activeMission,
      completedMissions,
      observations
    };
  }
  async function loadSaveData() {
    const localAudio = readLocalAudioEnabled();
    const applyLocalAudioFallback = (save2, hasStoredSave) => {
      if (!hasStoredSave && localAudio !== null) {
        save2.audioEnabled = localAudio;
      }
      return save2;
    };
    try {
      const rawStr = window.localStorage.getItem(SAVE_KEY);
      if (rawStr) return applyLocalAudioFallback(hydrateSave(JSON.parse(rawStr)), true);
    } catch {
      const mem = memoryFallback.get(SAVE_KEY);
      if (mem) {
        try {
          return applyLocalAudioFallback(hydrateSave(JSON.parse(mem)), true);
        } catch {
          return applyLocalAudioFallback(createDefaultSave(), false);
        }
      }
    }
    return applyLocalAudioFallback(createDefaultSave(), false);
  }
  async function persistSaveData(data) {
    persistAudioEnabled(data.audioEnabled);
    const serialized = JSON.stringify(data);
    try {
      window.localStorage.setItem(SAVE_KEY, serialized);
    } catch {
      memoryFallback.set(SAVE_KEY, serialized);
    }
  }
  async function loadSketchDataUrl(obsId) {
    const key = `${SKETCH_KEY_PREFIX}${obsId}`;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw && raw.startsWith("data:image/")) return raw;
    } catch {
      const mem = memoryFallback.get(key);
      if (mem && mem.startsWith("data:image/")) return mem;
    }
    return null;
  }
  async function saveSketchDataUrl(obsId, dataUrl) {
    const key = `${SKETCH_KEY_PREFIX}${obsId}`;
    try {
      window.localStorage.setItem(key, dataUrl);
    } catch {
      memoryFallback.set(key, dataUrl);
    }
  }
  async function deleteSketchDataUrl(obsId) {
    const key = `${SKETCH_KEY_PREFIX}${obsId}`;
    try {
      window.localStorage.removeItem(key);
    } catch {
      memoryFallback.delete(key);
    }
  }
  function registerAutoSave(getSnapshot) {
    const onBeforeUnload = () => {
      const serialized = JSON.stringify(getSnapshot());
      try {
        window.localStorage.setItem(SAVE_KEY, serialized);
      } catch {
        memoryFallback.set(SAVE_KEY, serialized);
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }
  var touchControlsBound = false;
  function ensureTouchControls() {
    const el = document.getElementById("touch-controls");
    if (!el) return null;
    if (!touchControlsBound) {
      touchControlsBound = true;
      const send = (type, key, code) => {
        window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true }));
      };
      el.querySelectorAll("button[data-key]").forEach((btn) => {
        const key = btn.dataset.key ?? "";
        const code = btn.dataset.code ?? "";
        const down = (e) => {
          e.preventDefault();
          btn.classList.add("is-pressed");
          send("keydown", key, code);
        };
        const up = (e) => {
          e.preventDefault();
          if (btn.classList.contains("is-pressed")) {
            btn.classList.remove("is-pressed");
            send("keyup", key, code);
          }
        };
        btn.addEventListener("pointerdown", down);
        btn.addEventListener("pointerup", up);
        btn.addEventListener("pointerleave", up);
        btn.addEventListener("pointercancel", up);
        btn.addEventListener("contextmenu", (e) => e.preventDefault());
      });
    }
    return el;
  }
  function releaseTouchControls(el) {
    el.querySelectorAll("button.is-pressed").forEach((btn) => {
      btn.classList.remove("is-pressed");
      window.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: btn.dataset.key ?? "",
          code: btn.dataset.code ?? "",
          bubbles: true
        })
      );
    });
  }
  function setTouchControls(active) {
    const el = ensureTouchControls();
    if (!el) return;
    const touchCapable = window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    if (active && touchCapable) {
      el.classList.add("is-visible");
    } else {
      releaseTouchControls(el);
      el.classList.remove("is-visible");
    }
  }

  // src/ui/minigamesExtra.ts
  function setHtml(modalEl, html) {
    modalEl.innerHTML = furiHtml(html);
  }
  function renderMailSorting(modalEl, charId, h) {
    const LETTERS = [
      {
        postal: "〒110-0012",
        to: "パン屋さん さま",
        note: "🥐 あたらしい 小麦粉の チラシ",
        district: "shopping",
        hint: "「〒110」は 商店街エリア（パン屋さんや お花屋さん）だよ！"
      },
      {
        postal: "〒210-0005",
        to: "住宅街 2ばんち さくら さま",
        note: "💌 おばあちゃんからの お手紙",
        district: "residential",
        hint: "「〒210」は おうちが ならぶ 住宅街エリアだよ！"
      },
      {
        postal: "〒310-0001",
        to: "ナビ小学校 2年1組 さま",
        note: "📚 図書館からの おしらせ",
        district: "school",
        hint: "「〒310」は 学校・図書館エリアだよ！"
      },
      {
        postal: "〒410-0008",
        to: "公園かんり事務所 さま",
        note: "🌷 チューリップの 球根の お知らせ",
        district: "park",
        hint: "「〒410」は 公園・森エリアだよ！"
      },
      {
        postal: "〒210-0019",
        to: "まちの 交番 さま",
        note: "📮 地域あんぜん ニュース",
        district: "residential",
        hint: "交番は 住宅街に あるから「〒210」だね！"
      }
    ];
    let idx = 0;
    let stage = "sort";
    let feedback = "";
    const draw = () => {
      if (stage === "sort") {
        const mail = LETTERS[idx];
        const pct = Math.round((idx + 1) / (LETTERS.length + 1) * 100);
        setHtml(
          modalEl,
          `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📮 郵便物しわけ体験（${idx + 1} / ${LETTERS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-mail-card">
              <div class="mg-mail-stamp">🇯🇵 きって</div>
              <div class="mg-mail-postal">${mail.postal}</div>
              <div class="mg-mail-to">あてさき：<strong>${mail.to}</strong></div>
              <div class="mg-mail-note">${mail.note}</div>
            </div>
            <p class="mg-q-prompt">郵便番号を みて、どの 地域の 仕分け棚（たな）に 入れるか えらぼう！</p>
            <div class="mg-bin-grid">
              <button class="mg-bin-btn" data-dist="shopping" type="button">🛍️ 〒110<br>商店街</button>
              <button class="mg-bin-btn" data-dist="residential" type="button">🏡 〒210<br>住宅街</button>
              <button class="mg-bin-btn" data-dist="school" type="button">🏫 〒310<br>学校・図書館</button>
              <button class="mg-bin-btn" data-dist="park" type="button">🌳 〒410<br>公園・森</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${h.charCommentHtml(charId, "最初の 3けたの 郵便番号を みると、まちの どの エリアか 一瞬で わかるんだね！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `
        );
        modalEl.querySelectorAll("[data-dist]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.dist === mail.district) {
              h.onPlaySuccess();
              feedback = "";
              idx++;
              if (idx >= LETTERS.length) stage = "priority";
              draw();
            } else {
              h.onPlayClick();
              feedback = `💡 ${mail.hint}`;
              draw();
            }
          });
        });
      } else {
        setHtml(
          modalEl,
          `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📮 郵便物しわけ体験（しあげ）：とどけ方の ルール！</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:92%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">✉️ 右上に<strong>赤い線と「速達（そくたつ）」</strong>の ハンコが 押された 手紙が 見つかったよ！</div>
            <p class="mg-q-prompt">この「速達」の 手紙は どうやって 届けるのが 正しいかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">🚀 ふつうの 郵便より 優先して、いちばん 早く 届ける</button>
              <button class="quiz-choice-btn" data-ans="wait" type="button">🐢 1週間 あとで ゆっくり 届ける</button>
              <button class="quiz-choice-btn" data-ans="drop" type="button">🗑️ ポストに もどしておく</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${h.charCommentHtml(charId, "赤い「速達」マークには 大事な 意味があるんだ！ 正しい 対応を えらぼう！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `
        );
        modalEl.querySelectorAll("[data-ans]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.ans === "ok") {
              h.onPlaySuccess();
              const detail = "〒110・〒210・〒310・〒410の 郵便番号ごとの 地域仕分けと、急ぎの「速達」の ルールまで、郵便局の お仕事を バッチリ 体験したよ！";
              h.onComplete("mail_sorting", detail);
              h.renderCompletionView(modalEl, "mail_sorting", charId, detail);
            } else {
              h.onPlayClick();
              feedback = "💡 「速達」は 急いで とどけたい お手紙の しるし！ ほかの 郵便より 先に 届けるんだよ！";
              draw();
            }
          });
        });
      }
      modalEl.classList.remove("is-hidden");
      document.getElementById("btn-modal-close")?.addEventListener("click", () => h.onClose());
    };
    draw();
  }
  function renderBikeCheck(modalEl, charId, h) {
    const PARTS = [
      {
        id: "brake",
        letter: "ブ",
        name: "ブレーキ",
        icon: "🛑",
        situation: "左の ブレーキレバーを にぎったら、ハンドルに くっつくくらい スカスカだったよ！",
        options: [
          { label: "🔧 ワイヤーを しめて、しっかり 止まるように 調整する", ok: true, hint: "" },
          { label: "💨 そのまま 急いで のりだす", ok: false, hint: "ブレーキが 効かないと 止まれなくて とても 危険だよ！" }
        ]
      },
      {
        id: "tire",
        letter: "タ",
        name: "タイヤ",
        icon: "⭕",
        situation: "指で タイヤを 押してみたら、ペコペコして 空気が すくなかったよ！",
        options: [
          { label: "🌬️ 空気入れで ちょうどいい 硬さまで 空気を 入れる", ok: true, hint: "" },
          { label: "💧 水を かけて そのまま 乗る", ok: false, hint: "空気が すくないと パンクしやすくて 運転も ふらふらするよ！" }
        ]
      },
      {
        id: "handle",
        letter: "ハ",
        name: "ハンドル",
        icon: "🚲",
        situation: "ハンドルが グラグラ 少し 傾いていて、サドルの 高さも 足が つかないくらい 高いみたい！",
        options: [
          { label: "🔩 まっすぐ 固定して、両足の つま先が つく 高さに 合わせる", ok: true, hint: "" },
          { label: "🎈 立ったまま 乗るから 直さなくてよい", ok: false, hint: "止まるとき 両足が 地面に つく 高さが 安全なんだよ！" }
        ]
      },
      {
        id: "frame",
        letter: "シャ",
        name: "車体（チェーン）",
        icon: "⛓️",
        situation: "チェーンが サビて 少し たるんでいて、ペダルが ギシギシ 重いよ！",
        options: [
          { label: "🧴 専用の 油を さして、たるみを 直してもらう", ok: true, hint: "" },
          { label: "🪵 木の棒で チェーンを はずす", ok: false, hint: "油を さして 整えると スムーズに こげて チェーン外れも 防げるよ！" }
        ]
      },
      {
        id: "bell",
        letter: "ベル",
        name: "ベル・ライト・反射材",
        icon: "🔔",
        situation: "ベルは 鳴るけれど、前照灯（ライト）の 電気が つかず、後ろの 反射材も 泥で よごれていたよ！",
        options: [
          { label: "💡 ライトを 点くように 直して、反射材も きれいに ふく", ok: true, hint: "" },
          { label: "🌙 昼間しか 乗らないから ほっておく", ok: false, hint: "夕方暗くなったときや トンネルでも、ライトと 反射材が 命を まもるんだよ！" }
        ]
      }
    ];
    const fixed = /* @__PURE__ */ new Set();
    let activePartIdx = 0;
    let feedback = "";
    const draw = () => {
      const part = PARTS[activePartIdx];
      const doneAll = fixed.size === PARTS.length;
      const pct = Math.round(fixed.size / PARTS.length * 100);
      const pills = PARTS.map((p, idx) => {
        const ok = fixed.has(p.id);
        const cur = idx === activePartIdx;
        return `
        <button class="mg-bike-chip ${ok ? "is-done" : ""} ${cur ? "is-active" : ""}" data-part-idx="${idx}" type="button">
          <span class="mg-bike-letter">${p.letter}</span>
          <span>${p.icon} ${p.name}</span>
          <span>${ok ? "✅" : "🔍"}</span>
        </button>
      `;
      }).join("");
      setHtml(
        modalEl,
        `
      <div class="modal-panel modal-wide">
        <div class="discovery-banner is-new"><span>🚲 じてんしゃ安全点検「ブタハシャベル」（${fixed.size} / ${PARTS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-bike-chips">${pills}</div>
        ${doneAll ? `
              <div class="mg-checkout-card">
                <div class="mg-recycle-item">🪖 仕上げに：あごひもを しめて <strong>ヘルメット</strong> を かぶったら 点検カンペキ！</div>
                <div class="discovery-footer-actions">
                  <button class="btn-primary-cta" id="btn-bike-finish" type="button">✨ 点検を かんりょうする！</button>
                </div>
              </div>
            ` : `
              <div class="mg-checkout-card">
                <div class="mg-recycle-item">${part.icon} <strong>【${part.letter}】${part.name}</strong>：${part.situation}</div>
                <p class="mg-q-prompt">どう 整備（せいび）すれば 安全に 乗れるかな？</p>
                <div class="quiz-choices">
                  ${part.options.map(
          (op, oi) => `<button class="quiz-choice-btn" data-opt="${oi}" type="button">${op.label}</button>`
        ).join("")}
                </div>
                ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
              </div>
            `}
        ${h.charCommentHtml(charId, "乗るまえに「ブ・タ・ハ・シャ・ベル」を 点検すると、事故を ふせげて 安心だね！")}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `
      );
      modalEl.classList.remove("is-hidden");
      modalEl.querySelectorAll("[data-part-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          h.onPlayClick();
          activePartIdx = Number(btn.dataset.partIdx);
          feedback = "";
          draw();
        });
      });
      modalEl.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const op = part.options[Number(btn.dataset.opt)];
          if (op.ok) {
            h.onPlaySuccess();
            fixed.add(part.id);
            feedback = "";
            const next = PARTS.findIndex((p) => !fixed.has(p.id));
            if (next >= 0) activePartIdx = next;
            draw();
          } else {
            h.onPlayClick();
            feedback = `💡 ${op.hint}`;
            draw();
          }
        });
      });
      document.getElementById("btn-bike-finish")?.addEventListener("click", () => {
        h.onPlaySuccess();
        const detail = "ブレーキ・タイヤ・ハンドル・車体（チェーン）・ベルとライトの「ブタハシャベル」5か所を 点検・整備し、ヘルメット着用も 確認できたよ！";
        h.onComplete("bike_check", detail);
        h.renderCompletionView(modalEl, "bike_check", charId, detail);
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => h.onClose());
    };
    draw();
  }
  function renderFlowerBouquet(modalEl, charId, h) {
    const FLOWERS = [
      { id: "tulip", name: "チューリップ", icon: "🌷", season: "spring", meaning: "おもいやり" },
      { id: "sakura", name: "サクラの小枝", icon: "🌸", season: "spring", meaning: "やさしい心" },
      { id: "clover_f", name: "シロツメクサ", icon: "🌼", season: "spring", meaning: "こううん" },
      { id: "sunflower", name: "ヒマワリ", icon: "🌻", season: "summer", meaning: "げんきいっぱい" },
      { id: "hibiscus", name: "アジサイ", icon: "💠", season: "summer", meaning: "なかよし" },
      { id: "cosmos", name: "コスモス", icon: "🌺", season: "autumn", meaning: "まごころ" }
    ];
    const ORDERS = [
      {
        customer: "学校の せんせい",
        request: "「春に 入学する 1ねんせいに、チューリップ・サクラ・シロツメクサの 春の花束を おくりたいな♪」",
        needIds: ["tulip", "sakura", "clover_f"],
        ribbon: "🎀 ピンクのリボン",
        hint: "春の お花「🌷チューリップ・🌸サクラ・🌼シロツメクサ」を 3つ えらんでね！"
      },
      {
        customer: "公園の ハルくん",
        request: "「おじいちゃんに 元気が でる ヒマワリ・アジサイ・コスモスの カラフル花束を わたしたい！」",
        needIds: ["sunflower", "hibiscus", "cosmos"],
        ribbon: "🎗️ きいろのリボン",
        hint: "「🌻ヒマワリ・💠アジサイ・🌺コスモス」の 3つを えらんで 花束にしよう！"
      }
    ];
    let orderIdx = 0;
    const chosen = /* @__PURE__ */ new Set();
    let feedback = "";
    const draw = () => {
      const order = ORDERS[orderIdx];
      const pct = Math.round((orderIdx + chosen.size / 3) / ORDERS.length * 100);
      const cards = FLOWERS.map((f) => {
        const sel = chosen.has(f.id);
        return `
        <button class="mg-item-card ${sel ? "is-selected" : ""}" data-flw="${f.id}" type="button">
          <div class="mg-item-top">
            <span class="mg-item-ico">${f.icon}</span>
            <div class="mg-item-meta">
              <div class="mg-item-name">${f.name}</div>
              <div class="mg-item-sub">花ことば：${f.meaning}</div>
            </div>
          </div>
          <div class="mg-item-tip">${sel ? "💐 花束に いれた！" : "クリックして えらぶ"}</div>
        </button>
      `;
      }).join("");
      setHtml(
        modalEl,
        `
      <div class="modal-panel modal-wide">
        <div class="discovery-banner is-new"><span>💐 お花屋さん体験：花束づくり（注文 ${orderIdx + 1} / ${ORDERS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <div class="mg-recycle-item">🗣️ <strong>${order.customer}</strong>：${order.request}</div>
          <div class="mg-bouquet-preview">
            ${chosen.size === 0 ? "えらんだ お花（0/3）：下から 3本 えらんでね" : `えらんだ 花束（${chosen.size}/3）：${[...chosen].map((id) => FLOWERS.find((f) => f.id === id)).map((f) => `${f.icon}${f.name}`).join(" ＋ ")} ＋ ${order.ribbon}`}
          </div>
          <div class="mg-shop-grid">${cards}</div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          <div class="discovery-footer-actions" style="margin-top:10px;">
            <button class="btn-primary-cta" id="btn-wrap-bouquet" type="button" ${chosen.size === 3 ? "" : "disabled"}>
              🎀 3本で 花束を ラッピングする！
            </button>
          </div>
        </div>
        ${h.charCommentHtml(charId, "きせつの お花と 相手を おもう キモチを 花束に こめようね♪")}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `
      );
      modalEl.classList.remove("is-hidden");
      modalEl.querySelectorAll("[data-flw]").forEach((btn) => {
        btn.addEventListener("click", () => {
          h.onPlayClick();
          const id = btn.dataset.flw;
          if (chosen.has(id)) chosen.delete(id);
          else if (chosen.size < 3) chosen.add(id);
          feedback = "";
          draw();
        });
      });
      document.getElementById("btn-wrap-bouquet")?.addEventListener("click", () => {
        const ok = order.needIds.every((id) => chosen.has(id));
        if (!ok) {
          h.onPlayClick();
          feedback = `💡 ${order.hint}`;
          draw();
          return;
        }
        h.onPlaySuccess();
        chosen.clear();
        feedback = "";
        if (orderIdx + 1 < ORDERS.length) {
          orderIdx++;
          draw();
        } else {
          const detail = "季節の お花（チューリップ・サクラ・ヒマワリ・アジサイ・コスモス）の特徴と 花ことばを 考えて、2つの すてきな 花束を つくったよ！";
          h.onComplete("flower_bouquet", detail);
          h.renderCompletionView(modalEl, "flower_bouquet", charId, detail);
        }
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => h.onClose());
    };
    draw();
  }
  function renderLibrarianSort(modalEl, charId, h) {
    const BOOKS = [
      {
        code: "480（生き物）",
        title: "🦋 まちの こんちゅう大図鑑",
        shelf: "nature",
        hint: "400番台（4類）は 理科や 生き物・自然の 棚だよ！"
      },
      {
        code: "360（社会）",
        title: "🚒 しょうぼうしさんの 1日",
        shelf: "society",
        hint: "300番台（3類）は まちの仕事や 社会・くらしの ルールの 棚だよ！"
      },
      {
        code: "590（くらし）",
        title: "🍲 子どもと つくる お料理ノート",
        shelf: "life",
        hint: "500番台（5類）は お料理や 裁縫など 家庭・くらしの 棚だよ！"
      },
      {
        code: "913（ものがたり）",
        title: "📖 森の フクロウと 小さな ぼうけん",
        shelf: "story",
        hint: "900番台（9類）は えほんや 小説・ものがたりの 棚だよ！"
      },
      {
        code: "470（植物）",
        title: "🌻 季節の お花と たねの ひみつ",
        shelf: "nature",
        hint: "400番台（4類）は 植物や 生き物の 棚だよ！"
      }
    ];
    let idx = 0;
    let stage = "shelf";
    let feedback = "";
    const draw = () => {
      if (stage === "shelf") {
        const book = BOOKS[idx];
        const pct = Math.round((idx + 1) / (BOOKS.length + 1) * 100);
        setHtml(
          modalEl,
          `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📚 図書館の 司書さん体験（${idx + 1} / ${BOOKS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-book-card">
              <span class="mg-book-code">分類番号：${book.code}</span>
              <div class="mg-book-title">${book.title}</div>
            </div>
            <p class="mg-q-prompt">返却された 本を、どの 分類の本だなに もどせばよいかな？</p>
            <div class="mg-bin-grid">
              <button class="mg-bin-btn" data-shelf="nature" type="button">🌿 4類<br>生き物・植物</button>
              <button class="mg-bin-btn" data-shelf="society" type="button">🏘️ 3類<br>町の仕事・社会</button>
              <button class="mg-bin-btn" data-shelf="life" type="button">🍳 5類<br>料理・くらし</button>
              <button class="mg-bin-btn" data-shelf="story" type="button">📖 9類<br>えほん・物語</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${h.charCommentHtml(charId, "分類番号の 先頭の 数字を 見ると、どの 本だなに 並べるか すぐ わかるんだね！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `
        );
        modalEl.querySelectorAll("[data-shelf]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.shelf === book.shelf) {
              h.onPlaySuccess();
              feedback = "";
              idx++;
              if (idx >= BOOKS.length) stage = "repair";
              draw();
            } else {
              h.onPlayClick();
              feedback = `💡 ${book.hint}`;
              draw();
            }
          });
        });
      } else {
        setHtml(
          modalEl,
          `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📚 司書さん体験（しあげ）：やぶれた 本の 守り方！</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:92%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">📄 借りられていた 絵本の ページが すこし やぶれて しまったみたい！</div>
            <p class="mg-q-prompt">みんなが 読む 本を 長持ちさせるには、どう するのが いちばん よいかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-fix="ok" type="button">🩹 自分で セロハンテープを 貼らずに 司書さんに つたえて 専用の 補修テープで 直してもらう</button>
              <button class="quiz-choice-btn" data-fix="tape" type="button">✂️ セロハンテープで べったり 貼って かくす</button>
              <button class="quiz-choice-btn" data-fix="hide" type="button">🤫 だまって 棚の おくに 隠しておく</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${h.charCommentHtml(charId, "さいごの クイズ！ セロハンテープは 時間が たつと 黄色くなって 紙を 傷めちゃうんだって！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `
        );
        modalEl.querySelectorAll("[data-fix]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.fix === "ok") {
              h.onPlaySuccess();
              const detail = "3類（社会）・4類（自然）・5類（くらし）・9類（物語）の 分類番号どおりに 本を 棚へ もどし、本を 傷めない 修理の ルールまで 司書さん体験を クリアしたよ！";
              h.onComplete("librarian_sort", detail);
              h.renderCompletionView(modalEl, "librarian_sort", charId, detail);
            } else {
              h.onPlayClick();
              feedback = "💡 セロハンテープは 紙が 変色して 傷む 原因に なるよ。司書さんに 教えて 専用の テープで 直すのが 本を まもる コツなんだ！";
              draw();
            }
          });
        });
      }
      modalEl.classList.remove("is-hidden");
      document.getElementById("btn-modal-close")?.addEventListener("click", () => h.onClose());
    };
    draw();
  }

  // src/ui/minigames.ts
  function setModalHtml(modalEl, html) {
    modalEl.innerHTML = furiHtml(html);
  }
  var SUPERMARKET_ITEMS = [
    {
      id: "veggie_set",
      needGroup: "veggie",
      name: "にんじん・たまねぎセット",
      icon: "🥕",
      price: 220,
      amount: "3本＋2個（約500g）",
      label: {
        ingredients: "にんじん、たまねぎ",
        expiryKind: "賞味期限",
        expiryText: "お早めにお召し上がりください",
        storage: "涼しい場所または野菜室",
        origin: "ナビのまち産（地元農家）"
      },
      tip: "地元でとれた新鮮な野菜セット。スープにもぴったり！"
    },
    {
      id: "veggie_big",
      needGroup: "veggie",
      name: "特大やさいファミリー袋",
      icon: "🥬",
      price: 420,
      amount: "1.2kg（たくさん入り）",
      label: {
        ingredients: "キャベツ、にんじん、じゃがいも、たまねぎ",
        expiryKind: "賞味期限",
        expiryText: "お早めにお召し上がりください",
        storage: "冷蔵（野菜室）",
        origin: "国産"
      },
      tip: "量が多い分すこし高め。今夜食べきれるかも考えよう！"
    },
    {
      id: "meat_pack",
      needGroup: "meat",
      name: "とりむね肉（こま切れ）",
      icon: "🍗",
      price: 280,
      amount: "250g",
      label: {
        ingredients: "鶏肉",
        expiryKind: "消費期限",
        expiryText: "2日後（加熱してお召し上がりください）",
        storage: "要冷蔵（4℃以下）",
        origin: "国産"
      },
      tip: "夕ごはんにちょうどいい量で、予算にもやさしいお肉！"
    },
    {
      id: "meat_steak",
      needGroup: "meat",
      name: "特選ステーキ用お肉",
      icon: "🥩",
      price: 580,
      amount: "200g",
      label: {
        ingredients: "牛肉",
        expiryKind: "消費期限",
        expiryText: "2日後（要加熱）",
        storage: "要冷蔵（4℃以下）",
        origin: "国産"
      },
      tip: "ごちそうだけど、1,000円の予算をこえないかチェックしよう！"
    },
    {
      id: "tofu_pack",
      needGroup: "tofu",
      name: "きぬごし豆腐",
      icon: "🧊",
      price: 110,
      amount: "300g（1丁）",
      label: {
        ingredients: "大豆（国産）、凝固剤（にがり）",
        expiryKind: "消費期限",
        expiryText: "5日後",
        storage: "要冷蔵（10℃以下）",
        origin: "ナビのまち豆腐店"
      },
      tip: "なめらかでおみそ汁にもスープにも合うよ！"
    },
    {
      id: "milk_1l",
      needGroup: "milk",
      name: "まきば牛乳（1000ml）",
      icon: "🥛",
      price: 210,
      amount: "1000ml（1リットル）",
      label: {
        ingredients: "生乳100%",
        expiryKind: "賞味期限",
        expiryText: "7日後（開封後は早めに）",
        storage: "要冷蔵（10℃以下）",
        origin: "みどり牧場（国内製造）"
      },
      tip: "カルシウムたっぷり！ 飲み終わった紙パックはリサイクル箱へ！"
    },
    {
      id: "milk_small",
      needGroup: "milk",
      name: "ミニ牛乳（500ml）",
      icon: "🥛",
      price: 140,
      amount: "500ml",
      label: {
        ingredients: "生乳100%",
        expiryKind: "賞味期限",
        expiryText: "7日後",
        storage: "要冷蔵（10℃以下）",
        origin: "みどり牧場（国内製造）"
      },
      tip: "少し小さめサイズ。1000mlと内容量・値段をくらべてみよう！"
    },
    {
      id: "snack_candy",
      needGroup: "extra",
      name: "キラキラおかし大袋",
      icon: "🍬",
      price: 260,
      amount: "180g",
      label: {
        ingredients: "砂糖、水あめ、果汁、香料",
        expiryKind: "賞味期限",
        expiryText: "6か月後",
        storage: "直射日光・高温多湿をさけて保存",
        origin: "国内製造"
      },
      tip: "おいしそうだけど…今日の買い物リストに本当に必要かな？"
    }
  ];
  var NEED_GROUPS = [
    { key: "veggie", label: "野菜" },
    { key: "meat", label: "肉" },
    { key: "tofu", label: "豆腐" },
    { key: "milk", label: "牛乳" }
  ];
  function openMinigameModal(modalEl, id, save2, cb) {
    const extraHelpers = {
      onComplete: cb.onComplete,
      onClose: cb.onClose,
      onPlayClick: cb.onPlayClick,
      onPlaySuccess: cb.onPlaySuccess,
      charCommentHtml,
      renderCompletionView: (el, mgId, chId, detail) => renderCompletionView(el, mgId, chId, detail, cb)
    };
    if (id === "supermarket") renderSupermarket(modalEl, save2.activeCharacter, cb);
    else if (id === "cooking") renderCooking(modalEl, save2.activeCharacter, cb);
    else if (id === "cleaning") renderCleaning(modalEl, save2.activeCharacter, cb);
    else if (id === "morning_routine") renderMorningRoutine(modalEl, save2.activeCharacter, cb);
    else if (id === "trash_sort") renderTrashSort(modalEl, save2.activeCharacter, cb);
    else if (id === "safe_crossing") renderSafeCrossing(modalEl, save2.activeCharacter, cb);
    else if (id === "job_firefighter") renderJobFirefighter(modalEl, save2.activeCharacter, cb);
    else if (id === "job_police") renderJobPolice(modalEl, save2.activeCharacter, cb);
    else if (id === "job_delivery") renderJobDelivery(modalEl, save2.activeCharacter, cb);
    else if (id === "mail_sorting") renderMailSorting(modalEl, save2.activeCharacter, extraHelpers);
    else if (id === "bike_check") renderBikeCheck(modalEl, save2.activeCharacter, extraHelpers);
    else if (id === "flower_bouquet") renderFlowerBouquet(modalEl, save2.activeCharacter, extraHelpers);
    else if (id === "librarian_sort") renderLibrarianSort(modalEl, save2.activeCharacter, extraHelpers);
  }
  function charCommentHtml(charId, text) {
    const ch = CHARACTERS[charId];
    return `
    <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
      <img src="${ch.facePath}" alt="${ch.name}" />
      <div>
        <div class="comment-speaker" style="color:${ch.color}">${ch.name}のひとこと</div>
        <p>「${text}」</p>
      </div>
    </div>
  `;
  }
  function renderCompletionView(modalEl, id, charId, resultDetail, cb) {
    const meta = MINIGAME_MAP[id];
    const isJob = meta.kind === "job";
    setModalHtml(
      modalEl,
      `
    <div class="modal-panel modal-discovery">
      <div class="discovery-banner is-new">
        <span>🎉 ${meta.icon} ${meta.title} クリア！</span>
      </div>
      <div class="mg-complete-box">
        <div class="mg-complete-badge">${isJob ? "🏅 おしごと体験きろくに とうろくされたよ！" : "⭐ たいけん記録に とうろくされたよ！"}</div>
        <p class="mg-complete-detail">${resultDetail}</p>
        <div class="mg-reallife-box">
          <div class="mg-reallife-title">🏡 おうちや まちでも やってみよう！</div>
          <p>${meta.realLifeTip}</p>
        </div>
      </div>
      ${charCommentHtml(charId, isJob ? "まちの ひとを まもる おしごと、とっても カッコよかったよ！" : "とっても 上手に できたね！ 毎日の くらしでも ぜひ 活かしてみよう！")}
      <div class="discovery-footer-actions">
        <button class="btn-secondary-cta" id="btn-mg-retry" type="button">もういちど遊ぶ</button>
        <button class="btn-primary-cta" id="btn-mg-done" type="button">探検にもどる</button>
      </div>
    </div>
  `
    );
    modalEl.classList.remove("is-hidden");
    document.getElementById("btn-mg-retry")?.addEventListener("click", () => {
      cb.onPlayClick();
      openMinigameModal(modalEl, id, { activeCharacter: charId }, cb);
    });
    document.getElementById("btn-mg-done")?.addEventListener("click", () => cb.onClose());
  }
  function renderSupermarket(modalEl, charId, cb) {
    const BUDGET = 1e3;
    const basket = /* @__PURE__ */ new Set();
    let inspectingId = null;
    let stage = "shop";
    let useEcoBag = true;
    let feedbackMsg = "";
    let checkoutFeedback = "";
    let recycleDone = 0;
    const RECYCLE_TASKS = [
      { item: "牛乳パック（洗ってひらいたもの）", correct: "paper_pack", hint: "紙パック回収箱へ入れるとトイレットペーパーなどに生まれ変わるよ！" },
      { item: "洗って乾かした食品トレイ", correct: "tray", hint: "食品トレイ回収箱へ！ きれいなトレイはまたトレイにリサイクルされるよ！" },
      { item: "キャップとラベルを外したペットボトル", correct: "pet", hint: "ペットボトル回収箱へ！ キャップとラベルを分けるのがポイントだよ！" }
    ];
    const draw = () => {
      const selectedItems = SUPERMARKET_ITEMS.filter((it) => basket.has(it.id));
      const subtotal = selectedItems.reduce((s, it) => s + it.price, 0);
      const bagFee = useEcoBag ? 0 : 5;
      const total = subtotal + bagFee;
      const remaining = BUDGET - subtotal;
      if (stage === "shop") {
        const checklistHtml = NEED_GROUPS.map((g) => {
          const has = selectedItems.some((it) => it.needGroup === g.key);
          return `<span class="mg-check-pill ${has ? "is-ok" : ""}">${has ? "✓" : "☐"} ${g.label}</span>`;
        }).join("");
        const inspected = inspectingId ? SUPERMARKET_ITEMS.find((i) => i.id === inspectingId) : null;
        const labelBoxHtml = inspected ? `
          <div class="mg-food-label">
            <div class="mg-food-label-head">
              <strong>🏷️ 食品表示ラベル：${inspected.icon} ${inspected.name}</strong>
              <button class="encyclo-more-btn" id="btn-close-label" type="button">とじる</button>
            </div>
            <div class="mg-label-grid">
              <div><span>内容量</span><strong>${inspected.amount}</strong></div>
              <div><span>産地</span><strong>${inspected.label.origin}</strong></div>
              <div><span>${inspected.label.expiryKind}</span><strong>${inspected.label.expiryText}</strong></div>
              <div><span>保存方法</span><strong>${inspected.label.storage}</strong></div>
              <div class="mg-label-wide"><span>原材料名</span><strong>${inspected.label.ingredients}</strong></div>
            </div>
            <div class="mg-label-tip">💡 ${inspected.tip}</div>
          </div>
        ` : "";
        const itemsHtml = SUPERMARKET_ITEMS.map((it) => {
          const inCart = basket.has(it.id);
          return `
          <div class="mg-shop-card ${inCart ? "is-in-cart" : ""}">
            <div class="mg-shop-top">
              <span class="mg-shop-name">${it.icon} ${it.name}</span>
              <span class="mg-shop-price">${it.price}円</span>
            </div>
            <div class="mg-shop-amount">内容量: ${it.amount}</div>
            <div class="mg-shop-actions">
              <button class="mg-small-btn" data-inspect="${it.id}" type="button">🏷️ ラベル</button>
              <button class="mg-cart-btn ${inCart ? "is-added" : ""}" data-toggle="${it.id}" type="button">
                ${inCart ? "かごから出す" : "かごに入れる"}
              </button>
            </div>
          </div>
        `;
        }).join("");
        const overBudget = subtotal > BUDGET;
        const allNeeded = NEED_GROUPS.every((g) => selectedItems.some((it) => it.needGroup === g.key));
        const budgetStatus = overBudget ? `<div class="mg-warn-box">💡 <strong>あと ${subtotal - BUDGET}円 オーバーだよ！</strong> どの商品を選び直すといいかな？ 内容量や「本当に必要かな？」をくらべてみよう！</div>` : feedbackMsg ? `<div class="mg-info-box">${feedbackMsg}</div>` : "";
        setModalHtml(modalEl, `
        <div class="modal-panel modal-wide">
          <div class="modal-header">
            <div>
              <h2>🛒 スーパーでお買い物体験（予算 1,000円）</h2>
              <p class="modal-sub">ナミからのおねがい：「今日の夕ごはんの材料を、1,000円以内で買ってきてね！」</p>
            </div>
            <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
          </div>
          <div class="mg-status-bar">
            <div class="mg-checklist"><strong>買い物リスト：</strong>${checklistHtml}</div>
            <div class="mg-budget-pill ${overBudget ? "is-over" : ""}">
              合計 <strong>${subtotal}円</strong> ／ 予算 ${BUDGET}円（${overBudget ? `${subtotal - BUDGET}円オーバー` : `のこり ${remaining}円`}）
            </div>
          </div>
          ${budgetStatus}
          ${labelBoxHtml}
          <div class="mg-shop-grid">${itemsHtml}</div>
          <div class="discovery-footer-actions">
            <button class="btn-primary-cta" id="btn-go-register" type="button">🧾 レジへ進む（${selectedItems.length}点）</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-toggle]").forEach((btn) => {
          btn.addEventListener("click", () => {
            cb.onPlayClick();
            const itemId = btn.dataset.toggle;
            if (basket.has(itemId)) basket.delete(itemId);
            else basket.add(itemId);
            feedbackMsg = "";
            draw();
          });
        });
        modalEl.querySelectorAll("[data-inspect]").forEach((btn) => {
          btn.addEventListener("click", () => {
            cb.onPlayClick();
            inspectingId = btn.dataset.inspect;
            draw();
          });
        });
        document.getElementById("btn-close-label")?.addEventListener("click", () => {
          cb.onPlayClick();
          inspectingId = null;
          draw();
        });
        document.getElementById("btn-go-register")?.addEventListener("click", () => {
          cb.onPlayClick();
          if (subtotal > BUDGET) {
            feedbackMsg = `あと ${subtotal - BUDGET}円 オーバーだよ！ どの商品を選び直すといいかな？`;
            draw();
            return;
          }
          if (!allNeeded) {
            const missing = NEED_GROUPS.filter((g) => !selectedItems.some((it) => it.needGroup === g.key)).map((g) => g.label).join("・");
            feedbackMsg = `買い物リストの「${missing}」がまだかごに入っていないよ！ さがしてみよう！`;
            draw();
            return;
          }
          stage = "checkout";
          checkoutFeedback = "";
          draw();
        });
        document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
      } else if (stage === "checkout") {
        const correctChange = BUDGET - total;
        const distractA = Math.max(10, correctChange + 100);
        const distractB = Math.max(0, correctChange - 50 === correctChange ? correctChange + 50 : Math.abs(correctChange - 50));
        const options = Array.from(/* @__PURE__ */ new Set([correctChange, distractA, distractB])).sort((a, b) => a - b);
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧾 レジでお会計・エコバッグ選び</span></div>
          <div class="mg-checkout-card">
            <p><strong>選んだ商品（${selectedItems.length}点）：</strong>${selectedItems.map((i) => `${i.icon}${i.name}(${i.price}円)`).join("、")}</p>
            <div class="mg-ecobag-row">
              <span>🛍️ 買い物袋はどうする？</span>
              <div class="mg-ecobag-btns">
                <button class="mg-small-btn ${useEcoBag ? "is-selected" : ""}" id="btn-eco-yes" type="button">🌿 エコバッグを使う（0円・エコ！）</button>
                <button class="mg-small-btn ${!useEcoBag ? "is-selected" : ""}" id="btn-eco-no" type="button">🛍️ レジ袋をもらう（+5円）</button>
              </div>
            </div>
            <div class="mg-total-big">お支払い合計：<strong>${total}円</strong>（1,000円札で払います）</div>
            <div class="mg-q-prompt">💰 1,000円を出したとき、おつりは いくらになるかな？</div>
            <div class="mg-change-row">
              ${options.map(
          (amt) => `<button class="quiz-choice-btn" data-change="${amt}" type="button"><strong>${amt}円</strong></button>`
        ).join("")}
            </div>
            ${checkoutFeedback ? `<div class="mg-warn-box">${checkoutFeedback}</div>` : ""}
          </div>
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-back-shop" type="button">売り場にもどる</button>
          </div>
        </div>
      `);
        document.getElementById("btn-eco-yes")?.addEventListener("click", () => {
          cb.onPlayClick();
          useEcoBag = true;
          checkoutFeedback = "";
          draw();
        });
        document.getElementById("btn-eco-no")?.addEventListener("click", () => {
          cb.onPlayClick();
          if (subtotal + 5 > BUDGET) {
            checkoutFeedback = "レジ袋(+5円)を足すと1,000円をこえちゃうよ！ エコバッグを使ってみよう！";
          } else {
            useEcoBag = false;
            checkoutFeedback = "";
          }
          draw();
        });
        modalEl.querySelectorAll("[data-change]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const picked = Number(btn.dataset.change);
            if (picked === correctChange) {
              cb.onPlaySuccess();
              stage = "recycle";
              recycleDone = 0;
              checkoutFeedback = "";
              draw();
            } else {
              cb.onPlayClick();
              checkoutFeedback = `おしい！ 1,000円 − ${total}円 を ゆっくり計算してみよう！`;
              draw();
            }
          });
        });
        document.getElementById("btn-back-shop")?.addEventListener("click", () => {
          cb.onPlayClick();
          stage = "shop";
          draw();
        });
      } else {
        const task = RECYCLE_TASKS[recycleDone];
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>♻️ 仕上げ：お店のリサイクル箱へ！（${recycleDone + 1} / ${RECYCLE_TASKS.length}）</span></div>
          <div class="mg-checkout-card">
            <p class="mg-q-prompt">お会計バッチリ！ 最後に、おうちから持ってきた資源を正しい回収箱に入れよう：</p>
            <div class="mg-recycle-item">📦 <strong>${task.item}</strong></div>
            <div class="mg-change-row">
              <button class="quiz-choice-btn" data-bin="paper_pack" type="button">🥛 紙パック回収箱</button>
              <button class="quiz-choice-btn" data-bin="tray" type="button">🍱 食品トレイ回収箱</button>
              <button class="quiz-choice-btn" data-bin="pet" type="button">🧴 ペットボトル回収箱</button>
            </div>
            ${checkoutFeedback ? `<div class="mg-warn-box">${checkoutFeedback}</div>` : ""}
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-bin]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.bin === task.correct) {
              cb.onPlaySuccess();
              recycleDone++;
              checkoutFeedback = "";
              if (recycleDone >= RECYCLE_TASKS.length) {
                const ecoNote = useEcoBag ? "エコバッグも使って" : "";
                const detail = `${ecoNote}予算1,000円以内で夕ごはんの材料（合計${total}円・おつり${BUDGET - total}円）を上手に買い、リサイクルまで完了したよ！`;
                cb.onComplete("supermarket", detail);
                renderCompletionView(modalEl, "supermarket", charId, detail, cb);
              } else {
                draw();
              }
            } else {
              cb.onPlayClick();
              checkoutFeedback = `おしい！ ${task.hint}`;
              draw();
            }
          });
        });
      }
      modalEl.classList.remove("is-hidden");
    };
    draw();
  }
  function renderCooking(modalEl, charId, cb) {
    const STEPS = [
      {
        title: "ステップ1：調理をはじめる前にすることは？",
        choices: [
          { text: "🧼 せっけんで手をきれいに洗い、エプロンをつける", ok: true, reason: "清潔な手とエプロンで、安心・安全にお料理スタート！" },
          { text: "🏃 外から帰ってそのまま野菜をさわる", ok: false, reason: "手にバイキンがついていることがあるよ。まずはせっけんで手を洗おう！" },
          { text: "🔥 まずコンロの火を最大につける", ok: false, reason: "材料の準備をする前に火をつけると危ないよ。まずは手洗いと準備から！" }
        ]
      },
      {
        title: "ステップ2：にんじんやキャベツの野菜はどうする？",
        choices: [
          { text: "💧 流水できれいに洗う", ok: true, reason: "土や汚れをしっかり落とすと、おいしくて安全なスープになるよ！" },
          { text: "🧻 洗わずにティッシュで軽くふくだけ", ok: false, reason: "野菜の表面には土や汚れがついていることがあるよ。水でしっかり洗おう！" },
          { text: "🧊 洗わずにそのまま冷凍する", ok: false, reason: "まずは水で洗ってから下ごしらえをするのが大切だよ！" }
        ]
      },
      {
        title: "ステップ3：材料を切るときの安全な約束は？",
        choices: [
          { text: "🐱 大人の人と一緒に、指を丸める「猫の手」でゆっくり切る", ok: true, reason: "猫の手にすると指先を守れるよ！ 包丁は必ず大人の人と一緒に使おうね。" },
          { text: "⚡ よそ見をしながらすごい速さで切る", ok: false, reason: "よそ見やあわてて切ると指をけがしやすいよ。手元をしっかり見てゆっくり！" },
          { text: "✂️ まな板を使わず空中で切る", ok: false, reason: "まな板の上で安定させて切ることが安全の基本だよ！" }
        ]
      },
      {
        title: "ステップ4：野菜スープを煮込むのにぴったりな道具は？",
        choices: [
          { text: "🍲 おなべ と おたま", ok: true, reason: "おなべでコトコト煮込んで、おたまでやさしく混ぜよう！" },
          { text: "🧹 ほうき と ちりとり", ok: false, reason: "それはお掃除の道具だよ！ 料理に合う道具を選ぼう！" },
          { text: "🥣 プラスチックのザルを直接コンロにのせる", ok: false, reason: "プラスチックを火にかけると溶けてとても危険！ 調理用のおなべを使おうね。" }
        ]
      },
      {
        title: "ステップ5：あつあつのスープができた！ 盛り付けで気をつけることは？",
        choices: [
          { text: "🧤 やけどに気をつけて、おたまを使ってゆっくり器によそう", ok: true, reason: "熱いおなべや湯気に気をつけて盛り付けられたね！ とってもおいしそう！" },
          { text: "🖐️ 熱いおなべを素手でぎゅっとつかむ", ok: false, reason: "熱いおなべを素手でさわるとやけどするよ！ なべつかみを使おうね。" },
          { text: "💨 器を持って走りながらテーブルへ運ぶ", ok: false, reason: "熱いスープを持って走るとこぼれてやけどの危険があるよ。ゆっくり運ぼう！" }
        ]
      },
      {
        title: "ステップ6：「ごちそうさま！」のあとに大切なことは？",
        choices: [
          { text: "🧽 使った食器や道具を片付け、台所をきれいにする", ok: true, reason: "最後まで片付けができると、次にお料理するときも気持ちよく使えるね！" },
          { text: "🙈 そのまま出しっぱなしにして遊びに行く", ok: false, reason: "食べ残しや汚れを放置すると不衛生だよ。みんなで協力して片付けよう！" },
          { text: "💧 水道の水を出しっぱなしにする", ok: false, reason: "水を大切に！ こまめに止めながら洗って片付けようね。" }
        ]
      }
    ];
    let stepIdx = 0;
    let feedback = "";
    let isWrong = false;
    const draw = () => {
      const st = STEPS[stepIdx];
      const progressPct = Math.round(stepIdx / STEPS.length * 100);
      setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>🍲 料理をつくろう：野菜スープ（${stepIdx + 1} / ${STEPS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${progressPct}%"></div></div>
        <div class="mg-checkout-card">
          <p class="mg-q-prompt">${st.title}</p>
          <div class="quiz-choices">
            ${st.choices.map(
        (c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`
      ).join("")}
          </div>
          ${feedback ? `<div class="${isWrong ? "mg-warn-box" : "mg-info-box"}">${feedback}</div>` : ""}
        </div>
        ${charCommentHtml(charId, "安全と衛生に気をつけて、おいしい野菜スープをつくろう！")}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
      modalEl.classList.remove("is-hidden");
      modalEl.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const opt = st.choices[Number(btn.dataset.opt)];
          if (opt.ok) {
            cb.onPlaySuccess();
            stepIdx++;
            feedback = "";
            isWrong = false;
            if (stepIdx >= STEPS.length) {
              const detail = "手洗い・野菜洗い・安全な道具選び・盛り付け・後片付けまで、おいしい野菜スープの段取りをマスターしたよ！";
              cb.onComplete("cooking", detail);
              renderCompletionView(modalEl, "cooking", charId, detail, cb);
            } else {
              draw();
            }
          } else {
            cb.onPlayClick();
            feedback = `💡 ${opt.reason} もういちど選んでみよう！`;
            isWrong = true;
            draw();
          }
        });
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
    };
    draw();
  }
  function renderCleaning(modalEl, charId, cb) {
    const SPOTS = [
      { spot: "床にたまったほこりやパンくず", correct: "broom", wrongHint: "床のほこりには「ほうき・掃除機」がぴったりだよ！" },
      { spot: "ごはんを食べたあとの机のよごれ", correct: "cloth", wrongHint: "食卓の机は清潔な「ふきん」でふこうね！" },
      { spot: "くもってしまった窓ガラス", correct: "window", wrongHint: "窓には「窓ふき用の布（クロス）」を使うとピカピカになるよ！" },
      { spot: "床に出しっぱなしの絵本やノート", correct: "shelf", wrongHint: "通り道に物を置くとつまずくよ。「本棚」にしまおう！" },
      { spot: "空き缶と丸めた紙ごみ", correct: "trash", wrongHint: "種類ごとに「分別してごみ箱」へ入れよう！" }
    ];
    const TOOLS = [
      { id: "broom", label: "🧹 ほうき・掃除機" },
      { id: "cloth", label: "🧻 清潔なふきん" },
      { id: "window", label: "✨ 窓ふきクロス" },
      { id: "shelf", label: "📚 本棚へしまう" },
      { id: "trash", label: "♻️ 分別してごみ箱へ" }
    ];
    let idx = 0;
    let feedback = "";
    const draw = () => {
      const cur = SPOTS[idx];
      const pct = Math.round(idx / SPOTS.length * 100);
      setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>🧹 お部屋のお片付け・掃除（きれい度 ${pct}%）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <div class="mg-recycle-item">🏠 お掃除ポイント（${idx + 1}/${SPOTS.length}）：<strong>${cur.spot}</strong></div>
          <p class="mg-q-prompt">どの道具・片付けかたがぴったりかな？</p>
          <div class="mg-tool-grid">
            ${TOOLS.map((t) => `<button class="quiz-choice-btn" data-tool="${t.id}" type="button">${t.label}</button>`).join("")}
          </div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
        </div>
        ${charCommentHtml(charId, "場所や汚れに合う道具を選ぶと、お部屋があっという間にピカピカになるよ！")}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
      modalEl.classList.remove("is-hidden");
      modalEl.querySelectorAll("[data-tool]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (btn.dataset.tool === cur.correct) {
            cb.onPlaySuccess();
            idx++;
            feedback = "";
            if (idx >= SPOTS.length) {
              const detail = "床・机・窓・本棚・ごみの分別まで、正しい道具と収納でお部屋を100%ピカピカにしたよ！";
              cb.onComplete("cleaning", detail);
              renderCompletionView(modalEl, "cleaning", charId, detail, cb);
            } else {
              draw();
            }
          } else {
            cb.onPlayClick();
            feedback = `💡 ${cur.wrongHint}`;
            draw();
          }
        });
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
    };
    draw();
  }
  function renderMorningRoutine(modalEl, charId, cb) {
    const TASKS = [
      { id: "wash", label: "🧼 顔を洗う", order: 0, note: "冷たい水でシャキッと目がさめた！" },
      { id: "dress", label: "👕 天気に合った服に着替える", order: 1, note: "動きやすい服装にチェンジ！" },
      { id: "eat", label: "🍚 朝ごはんをしっかり食べる", order: 2, note: "頭と体のエネルギー満タン！" },
      { id: "brush", label: "🪥 歯をていねいにみがく", order: 3, note: "食べたあとの歯みがきでピカピカ！" },
      { id: "bag", label: "🎒 持ち物（ハンカチ・連絡帳・水筒）を確認する", order: 4, note: "忘れ物なし！ バッチリ確認したよ！" },
      { id: "go", label: "⏰ 時計を見て「いってきます！」と出発する", order: 5, note: "時間に余裕をもって安全に出発！" }
    ];
    const displayOrder = [2, 0, 4, 1, 5, 3];
    let nextStep = 0;
    let feedback = "起きたばかり！ まずは何から始めようかな？ 順番にタップしてね！";
    let isWarn = false;
    const draw = () => {
      const pct = Math.round(nextStep / TASKS.length * 100);
      setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>☀️ 朝の準備ミッション（${nextStep} / ${TASKS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <p class="mg-q-prompt">起床から出発まで、気持ちよい順番で準備をすすめよう！</p>
          <div class="quiz-choices">
            ${displayOrder.map((idx) => {
        const t = TASKS[idx];
        const done = t.order < nextStep;
        return `
                  <button class="quiz-choice-btn ${done ? "is-correct" : ""}" data-task="${t.order}" type="button" ${done ? "disabled" : ""}>
                    ${done ? `✅ ${t.order + 1}. ` : ""}${t.label}
                  </button>
                `;
      }).join("")}
          </div>
          <div class="${isWarn ? "mg-warn-box" : "mg-info-box"}">${feedback}</div>
        </div>
        ${charCommentHtml(charId, "順番を考えて準備すると、あわてず忘れ物ゼロで元気に一日をはじめられるよ！")}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
      modalEl.classList.remove("is-hidden");
      modalEl.querySelectorAll("[data-task]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const picked = Number(btn.dataset.task);
          if (picked === nextStep) {
            cb.onPlaySuccess();
            feedback = `✨ ${TASKS[picked].note}`;
            isWarn = false;
            nextStep++;
            if (nextStep >= TASKS.length) {
              const detail = "洗顔→着替え→朝ごはん→歯みがき→持ち物確認→時計を見て出発まで、パーフェクトな朝の準備ができたよ！";
              cb.onComplete("morning_routine", detail);
              renderCompletionView(modalEl, "morning_routine", charId, detail, cb);
            } else {
              draw();
            }
          } else {
            cb.onPlayClick();
            isWarn = true;
            if (picked === 3 && nextStep < 3) feedback = "💡 歯みがきは「朝ごはんを食べたあと」にするとスッキリきれいだよ！";
            else if (picked === 5) feedback = "💡 出発する前に、まだ終わっていない朝の準備があるよ！";
            else feedback = `💡 その前に「${TASKS[nextStep].label}」をやっておくとスムーズだよ！`;
            draw();
          }
        });
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
    };
    draw();
  }
  function renderTrashSort(modalEl, charId, cb) {
    const ITEMS = [
      { name: "🥫 飲み終わった空き缶（水ですすいだもの）", bin: "can_pet", hint: "空き缶は「資源ごみ（かん・ペットボトル）」へ！ 新しいアルミや鉄に生まれ変わるよ。" },
      { name: "🧴 ペットボトル（キャップ・ラベルを外したもの）", bin: "can_pet", hint: "ペットボトルは「資源ごみ（かん・ペットボトル）」へ！ 服の繊維やボトルに再利用されるよ。" },
      { name: "📰 読み終わった新聞紙・段ボール", bin: "paper", hint: "きれいな紙は「資源ごみ（古紙）」へ！ また新しい紙にリサイクルできるよ。" },
      { name: "🍌 野菜のくず・食べ残しの生ごみ", bin: "burnable", hint: "生ごみは水気を切って「燃えるごみ」へ！ 食べ残しを減らす工夫も大切だね。" },
      { name: "🍱 洗って乾かした食品トレイ", bin: "special", hint: "スーパーや町の「特別回収・トレイリサイクル」へ出すと資源になるよ！" },
      { name: "🔋 使い終わった乾電池", bin: "special", hint: "乾電池は燃えるごみに混ぜると発火の危険があるよ。「特別回収（有害・資源）」へ出そう！" }
    ];
    const BINS = [
      { id: "burnable", label: "🔥 燃えるごみ" },
      { id: "can_pet", label: "🥫 資源：かん・ペットボトル" },
      { id: "paper", label: "📰 資源：古紙（紙類）" },
      { id: "special", label: "♻️ 特別回収（電池・トレイ）" }
    ];
    let idx = 0;
    let feedback = "";
    const draw = () => {
      const cur = ITEMS[idx];
      const pct = Math.round(idx / ITEMS.length * 100);
      setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>♻️ ごみ分別チャレンジ（${idx + 1} / ${ITEMS.length}）</span></div>
        <div class="mg-rule-note">※ これは<strong>「ナビのまち」の分別ルール</strong>だよ（実際に住んでいる地域によってルールがちがうこともあるよ！）</div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <div class="mg-recycle-item">${cur.name}</div>
          <p class="mg-q-prompt">どのごみ箱・回収区分に分けるといいかな？</p>
          <div class="mg-tool-grid">
            ${BINS.map((b) => `<button class="quiz-choice-btn" data-bin="${b.id}" type="button">${b.label}</button>`).join("")}
          </div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
        </div>
        ${charCommentHtml(charId, "正しく分別すると、たくさんの資源が新しいものへ生まれ変われるんだよ！")}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
      modalEl.classList.remove("is-hidden");
      modalEl.querySelectorAll("[data-bin]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (btn.dataset.bin === cur.bin) {
            cb.onPlaySuccess();
            idx++;
            feedback = "";
            if (idx >= ITEMS.length) {
              const detail = "空き缶・ペットボトル・古紙・生ごみ・トレイ・乾電池の6種類を「ナビのまち」のルールで正しく分別できたよ！";
              cb.onComplete("trash_sort", detail);
              renderCompletionView(modalEl, "trash_sort", charId, detail, cb);
            } else {
              draw();
            }
          } else {
            cb.onPlayClick();
            feedback = `💡 ${cur.hint}`;
            draw();
          }
        });
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
    };
    draw();
  }
  function renderSafeCrossing(modalEl, charId, cb) {
    const SCENES = [
      {
        title: "場面1：押しボタン信号が「青」に変わったよ！",
        choices: [
          { text: "✋ いったん止まって「みぎ・ひだり・みぎ」を確認し、車が止まってから渡る", ok: true, reason: "大せいかい！ 信号が青でも、曲がってくる車や自転車が止まったか確認しようね！" },
          { text: "🏃 青になった瞬間にダッシュで飛び出す", ok: false, reason: "止まりきれない車や曲がってくる自転車とぶつかる危険があるよ！" },
          { text: "👀 まっすぐ前だけを見て渡る", ok: false, reason: "左右から来る車や自転車に気づけるように、首を振ってしっかり確認しよう！" }
        ]
      },
      {
        title: "場面2：歩道のない細い道路を歩くとき、どこを歩くのが安全？",
        choices: [
          { text: "🚶 対向車が前からよく見える「右側のはし」を歩く", ok: true, reason: "大せいかい！ 歩行者は右側通行。前から来る車が見えるから安全に避けられるよ！" },
          { text: "🛣️ 道路のど真ん中を横に広がって歩く", ok: false, reason: "車が通る場所の真ん中を歩くととても危険！ 端を一列で歩こうね。" },
          { text: "🙈 後ろから来る車が見えない左側の車道寄り", ok: false, reason: "歩道がない道では、向かってくる車が見える右側のはしを歩くのがルールだよ！" }
        ]
      },
      {
        title: "場面3：見通しの悪い住宅街の曲がり角にきたよ！",
        choices: [
          { text: "🪞 一度立ち止まり、カーブミラーと自分の目で左右を確認する", ok: true, reason: "大せいかい！ 飛び出しを防ぐために、見通しの悪い角では必ず止まって確認しよう！" },
          { text: "💨 早く学校へ着きたいから止まらずに曲がる", ok: false, reason: "角の向こうから自転車や車が来ているかもしれないよ。かならず一度止まろう！" },
          { text: "🎧 まわりの音が聞こえない状態で歩く", ok: false, reason: "車の近づく音に気づけることも大切！ しっかり見て聞いて安全確認しよう！" }
        ]
      },
      {
        title: "場面4：大雨で川の水が増えてきたみたい…どう行動する？",
        choices: [
          { text: "🏫 川には近づかず、安全な高い場所や大人と決めた避難経路へ行く", ok: true, reason: "大せいかい！ 大雨の川は急に増水して危険。絶対に近づかず、安全なルートを選ぼう！" },
          { text: "🌊 どれくらい増えたか川のすぐそばまで見に行く", ok: false, reason: "足元がすべりやすく、急に水かさが増えるので絶対に近づいてはいけないよ！" },
          { text: "☔ 近いからといって増水した川のわきの細い道を通る", ok: false, reason: "近道よりも「安全な道」を選ぶことが命を守るいちばんの知恵だよ！" }
        ]
      }
    ];
    let idx = 0;
    let feedback = "";
    const draw = () => {
      const sc = SCENES[idx];
      const pct = Math.round(idx / SCENES.length * 100);
      setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>🚦 安全な通学路・道路の渡り方（${idx + 1} / ${SCENES.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <p class="mg-q-prompt">${sc.title}</p>
          <div class="quiz-choices">
            ${sc.choices.map((c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`).join("")}
          </div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
        </div>
        ${charCommentHtml(charId, "近道よりも「安全」がいちばん大切！ 毎日の通学路を思い浮かべて考えてみよう！")}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
      modalEl.classList.remove("is-hidden");
      modalEl.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const opt = sc.choices[Number(btn.dataset.opt)];
          if (opt.ok) {
            cb.onPlaySuccess();
            idx++;
            feedback = "";
            if (idx >= SCENES.length) {
              const detail = "横断歩道・右側通行・曲がり角の確認・大雨の川辺の安全判断まで、安全な通学路の知恵をマスターしたよ！";
              cb.onComplete("safe_crossing", detail);
              renderCompletionView(modalEl, "safe_crossing", charId, detail, cb);
            } else {
              draw();
            }
          } else {
            cb.onPlayClick();
            feedback = `⚠️ ${opt.reason} もういちど安全な行動を選んでみよう！`;
            draw();
          }
        });
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
    };
    draw();
  }
  function renderJobFirefighter(modalEl, charId, cb) {
    const GEARS = [
      { id: "suit", label: "🧥 あつさに つよい 防火服", needed: true, hint: "火や あつい けむりから からだを まもる 大切な ふくだよ！" },
      { id: "helmet", label: "⛑️ ほご ヘルメット", needed: true, hint: "上から ものが おちてきても あたまを まもれるよ！" },
      { id: "hose", label: "🚿 ほうすい ホース", needed: true, hint: "たくさんの 水を とおくまで とばして 火を けすよ！" },
      { id: "extinguisher", label: "🧯 しょうかき", needed: true, hint: "ちいさな 火を すぐに けす だいじな どうぐだよ！" },
      { id: "sandals", label: "🩴 ビーチサンダル", needed: false, hint: "ビーチサンダルだと ガラスや あつい ゆかで あしを けがしちゃうよ！" },
      { id: "balloon", label: "🎈 おまつりの ふうせん", needed: false, hint: "ふうせんは 火に よわくて すぐ われちゃう。しゅつどうには いらないね！" }
    ];
    const HAZARDS = [
      {
        place: "おうちの だいどころ",
        scene: "🔥 コンロの すぐ よこに タオルや かみぶくろが 山づみに なっている！",
        choices: [
          { text: "🧹 コンロの まわりは すっきり かたづけて、もえる ものを とおくに おく", ok: true, reason: "大せいかい！ コンロの まわりに もえやすい ものを おかないのが「ひのようじん」の きほんだよ！" },
          { text: "🍳 そのまま 火を つけて お料理を つづける", ok: false, reason: "火が タオルや かみに うつると おおきな 火事に なる 危険が あるよ！" },
          { text: "🧻 タオルを コンロの うえに かぶせる", ok: false, reason: "タオルが すぐ もえて とても あぶないよ！ はなれた ばしょへ かたづけよう！" }
        ]
      },
      {
        place: "おうちの コンセント",
        scene: "⚡ テレビの うしろの コンセントに、ほこりが びっしり たまっている！",
        choices: [
          { text: "🔌 おとなの 人と プラグを ぬいて、かわいた ぬので ほこりを とる", ok: true, reason: "大せいかい！ たまった ほこりが 原因で 火が出る（トラッキング火災）のを ふせげるよ！" },
          { text: "💧 水を ばしゃっと かけて あらう", ok: false, reason: "電気の コンセントに 水を かけると 感電や 火事の もとに なって あぶないよ！" },
          { text: "🙈 みえない ふりをして そのままにする", ok: false, reason: "ほこりを ためたままにすると 発火する ことが あるよ。みつけたら そうじしよう！" }
        ]
      },
      {
        place: "がっこうの ろうか",
        scene: "🚪 ひじょうぐち（にげる ドア）の まえに おおきな にもつが おいてある！",
        choices: [
          { text: "📦 にもつを べつの あんぜんな ばしょに うごかし、とおりみちを ひろくする", ok: true, reason: "大せいかい！ いざというとき だれでも すぐ 避難できるように まえを あけておくんだよ！" },
          { text: "🪜 にもつの うえに のって あそぶ", ok: false, reason: "つまずいたり おちたりして けがをするし、にげ道が ふさがれて 危険だよ！" },
          { text: "🔒 ひじょうぐちに かぎを かけて あかないようにする", ok: false, reason: "ひじょうぐちは 火事や 地震のときに にげる 大切な 出口だよ！" }
        ]
      }
    ];
    const CALL_QUIZ = {
      place: "まちの 119ばん・ひなん れんしゅう",
      scene: "📞「火事や きゅうきゅうの ときに しょうぼうしょを よぶ ばんごうは いくつかな？」",
      choices: [
        { text: "🚒 119ばん（おちついて ばしょと なにが おきたか つたえる）", ok: true, reason: "バッチリ！ おとなの 人と 119ばんに かけたら、あわてず「お・は・し・も」で あんぜんな ばしょへ ひなんしよう！" },
        { text: "🚓 110ばん", ok: false, reason: "110ばんは けいさつ（こうばん）だよ！ 火事や きゅうきゅう車は「119ばん」をおぼえておこう！" },
        { text: "⏰ 117ばん", ok: false, reason: "117ばんは 時刻（いま 何時か）を おしえてくれる ばんごうだよ！ 火事は「119ばん」だね！" }
      ]
    };
    let stage = "gear";
    const pickedGear = /* @__PURE__ */ new Set();
    let patrolIdx = 0;
    let feedback = "しゅつどうに ひつような 4つの そうびを タップして えらぼう！";
    let isWarn = false;
    const draw = () => {
      if (stage === "gear") {
        const pct = Math.min(25, Math.round(pickedGear.size / 4 * 25));
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧑‍🚒 しょうぼうし体験 ①：しゅつどう じゅんび！（ステップ 1 / 3）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <p class="mg-q-prompt">🚒 しょうぼうしゃで しゅつどう！ ひつような 4つの そうびを えらんでね：</p>
            <div class="mg-tool-grid">
              ${GEARS.map((g) => {
          const on = pickedGear.has(g.id);
          return `
                  <button class="quiz-choice-btn ${on ? "is-correct" : ""}" data-gear="${g.id}" type="button">
                    ${on ? "✅ " : "☐ "}${g.label}
                  </button>
                `;
        }).join("")}
            </div>
            <div class="${isWarn ? "mg-warn-box" : "mg-info-box"}">${feedback}</div>
          </div>
          ${charCommentHtml(charId, "しょうぼうしさんの 大切な どうぐを かくにんして、まちの 安全を まもりに いこう！")}
          <div class="discovery-footer-actions">
            <button class="btn-primary-cta" id="btn-ff-go" type="button">🚒 そうびよし！ しゅつどうする</button>
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.classList.remove("is-hidden");
        modalEl.querySelectorAll("[data-gear]").forEach((btn) => {
          btn.addEventListener("click", () => {
            cb.onPlayClick();
            const id = btn.dataset.gear;
            if (pickedGear.has(id)) pickedGear.delete(id);
            else pickedGear.add(id);
            isWarn = false;
            feedback = `いま ${pickedGear.size}こ えらんでいるよ（ひつような そうびは 4つ！）`;
            draw();
          });
        });
        document.getElementById("btn-ff-go")?.addEventListener("click", () => {
          const wrongPicked = GEARS.find((g) => !g.needed && pickedGear.has(g.id));
          if (wrongPicked) {
            cb.onPlayClick();
            isWarn = true;
            feedback = `💡 ${wrongPicked.hint}`;
            draw();
            return;
          }
          const missing = GEARS.find((g) => g.needed && !pickedGear.has(g.id));
          if (missing) {
            cb.onPlayClick();
            isWarn = true;
            feedback = `💡 まだ たりない そうびが あるよ！「${missing.label}」も わすれずに えらぼう！`;
            draw();
            return;
          }
          cb.onPlaySuccess();
          stage = "patrol";
          patrolIdx = 0;
          isWarn = false;
          feedback = "";
          draw();
        });
        document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
      } else if (stage === "patrol") {
        const hz = HAZARDS[patrolIdx];
        const pct = 30 + Math.round(patrolIdx / HAZARDS.length * 45);
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧑‍🚒 しょうぼうし体験 ②：ひのようじん パトロール（${patrolIdx + 1} / ${HAZARDS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">📍 <strong>${hz.place}</strong><br>${hz.scene}</div>
            <p class="mg-q-prompt">あぶない ところを みつけた！ しょうぼうしとして どう なおす？</p>
            <div class="quiz-choices">
              ${hz.choices.map((c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`).join("")}
            </div>
            ${feedback ? `<div class="${isWarn ? "mg-warn-box" : "mg-info-box"}">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "火事を ふせぐには、まいにちの 小さな「ひのようじん」チェックが いちばん 大切なんだね！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.classList.remove("is-hidden");
        modalEl.querySelectorAll("[data-opt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const opt = hz.choices[Number(btn.dataset.opt)];
            if (opt.ok) {
              cb.onPlaySuccess();
              patrolIdx++;
              feedback = "";
              isWarn = false;
              if (patrolIdx >= HAZARDS.length) {
                stage = "call";
              }
              draw();
            } else {
              cb.onPlayClick();
              isWarn = true;
              feedback = `💡 ${opt.reason} もういちど えらんでみよう！`;
              draw();
            }
          });
        });
        document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
      } else {
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧑‍🚒 しょうぼうし体験 ③：119ばんと ひなんの やくそく（さいご！）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:85%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">${CALL_QUIZ.scene}</div>
            <p class="mg-q-prompt">ただしい ばんごうと こうどうを えらぼう！</p>
            <div class="quiz-choices">
              ${CALL_QUIZ.choices.map((c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`).join("")}
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "あと すこしで しょうぼうし体験 クリア！ みんなを まもる やくそくを たしかめよう！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.classList.remove("is-hidden");
        modalEl.querySelectorAll("[data-opt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const opt = CALL_QUIZ.choices[Number(btn.dataset.opt)];
            if (opt.ok) {
              cb.onPlaySuccess();
              const detail = "防火服やホースの そうびチェック、だいどころ・コンセント・非常口の「ひのようじん」点検、119ばんの やくそくまで しょうぼうしのお仕事を ばっちり 体験したよ！";
              cb.onComplete("job_firefighter", detail);
              renderCompletionView(modalEl, "job_firefighter", charId, detail, cb);
            } else {
              cb.onPlayClick();
              feedback = `💡 ${opt.reason}`;
              draw();
            }
          });
        });
        document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
      }
    };
    draw();
  }
  function renderJobPolice(modalEl, charId, cb) {
    let step = 1;
    let feedback = "";
    const MINI_MAP = [
      { id: "forest", label: "森エリア", icon: "🌲" },
      { id: "riverside", label: "川辺", icon: "🌉" },
      { id: "library", label: "図書館", icon: "📚", isTarget: true },
      { id: "park", label: "公園", icon: "🌷" },
      { id: "plaza", label: "中央広場", icon: "⛲" },
      { id: "school", label: "学校", icon: "🏫" },
      { id: "residential", label: "住宅街（交番）", icon: "🏡", isHere: true },
      { id: "shopping", label: "商店街", icon: "🥐" },
      { id: "station", label: "駅前", icon: "🚉" }
    ];
    const draw = () => {
      const pct = (step - 1) * 25;
      if (step === 1) {
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ①：おとしもの うけつけ（1 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🗣️「おまわりさん！ 公園の ブランコの よこで、<strong>『ほしマークの ついた きいろい ぼうし』</strong>を ひろったよ！」</div>
            <p class="mg-q-prompt">おとしもの ノートに 記録して、ただしい おとしものを さがそう！ どれかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">🧢⭐ ほしマークの きいろい ぼうし（ひろった ばしょ：公園と メモする）</button>
              <button class="quiz-choice-btn" data-ans="wrong_item" type="button">🧣 あかい マフラー（おとしものと ちがう もの）</button>
              <button class="quiz-choice-btn" data-ans="wrong_memo" type="button">🧢⭐ ほしマークの きいろい ぼうし（どこで ひろったか メモせずに しまう）</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "ひろった もの・ばしょ・時間を きちんと メモすると、持ち主が さがしやすくなるよ！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-ans]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const v = btn.dataset.ans;
            if (v === "ok") {
              cb.onPlaySuccess();
              step = 2;
              feedback = "";
              draw();
            } else {
              cb.onPlayClick();
              feedback = v === "wrong_item" ? "💡 とどけてくれた 人の おはなしを よく きいて、「ほしマークの きいろい ぼうし」を えらぼう！" : "💡「いつ・どこで ひろったか」を メモしておくと、さがしに きた 人に すぐ わたせるよ！";
              draw();
            }
          });
        });
      } else if (step === 2) {
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ②：まいごの おともだちを たすけよう！（2 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🧒「うわーん、おかあさんと はぐれちゃった… おおきな <strong>噴水（ふんすい）と 時計台（とけいだい）</strong>の そばで まちあわせ してたの…」</div>
            <p class="mg-q-prompt">あんしんさせて おはなしを きいたよ！ おかあさんが 待っているのは どのエリアかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">⛲ 中央広場（噴水と 時計台が ある まちの まんなか！）</button>
              <button class="quiz-choice-btn" data-ans="forest" type="button">🌲 森エリア</button>
              <button class="quiz-choice-btn" data-ans="station" type="button">🚉 駅前エリア</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "はぐれてしまったときは、うごきまわらず 交番や おみせの ひとに たすけを よぶのが あんしんだよ！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-ans]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.ans === "ok") {
              cb.onPlaySuccess();
              step = 3;
              feedback = "";
              draw();
            } else {
              cb.onPlayClick();
              feedback = "💡「おおきな 噴水と 時計台」が あるのは まちの まんなかの エリアだよ！ もういちど さがしてみよう！";
              draw();
            }
          });
        });
      } else if (step === 3) {
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ③：ちずを みて みちあんない！（3 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🧳「おまわりさん！ いま <strong>住宅街の 交番（ひだりした）</strong>に いるのですが、<strong>『図書館』</strong>は マップの どこですか？」</div>
            <p class="mg-q-prompt">ちずの なかから「📚 図書館」を タップして おしえてあげよう！</p>
            <div class="town-map-grid">
              ${MINI_MAP.map((cell) => `
                <button class="map-cell ${cell.isHere ? "is-current" : ""}" data-map="${cell.id}" type="button" style="cursor:pointer; text-align:left; font-family:var(--font-ui);">
                  <div class="map-cell-top">
                    <span class="map-cell-name">${cell.icon} ${cell.label}</span>
                    ${cell.isHere ? '<span class="map-cell-here">いまここ</span>' : ""}
                  </div>
                </button>
              `).join("")}
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "交番の おまわりさんは、まちの ちずが あたまの なかに ぜんぶ はいっているんだね！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-map]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const picked = btn.dataset.map;
            if (picked === "library") {
              cb.onPlaySuccess();
              step = 4;
              feedback = "";
              draw();
            } else {
              cb.onPlayClick();
              const label = MINI_MAP.find((m) => m.id === picked)?.label ?? "";
              feedback = `💡 そこは「${label}」だよ！「📚 図書館」を マップから みつけて タップしてね！`;
              draw();
            }
          });
        });
      } else {
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ④：ゆうがたの あんぜん パトロール（4 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:75%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🌆 もうすぐ 夕方！ まちの パトロールで みんなに つたえたい 大切な ことは？</div>
            <p class="mg-q-prompt">おまわりさんの パトロールの ひとことを えらぼう！</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">🔦「くらくなったら 防犯灯の ある あかるい 道を とおって、はやめに おうちへ かえろうね！」</button>
              <button class="quiz-choice-btn" data-ans="w1" type="button">🌑「まっくらな ほそい みちの ほうが ワクワクするから おすすめだよ！」</button>
              <button class="quiz-choice-btn" data-ans="w2" type="button">🏃「カーブミラーは みないで はしって 帰って だいじょうぶ！」</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "さいごの ミッションだよ！ みんなが あんぜんに 帰れるように 声を かけよう！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-ans]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.ans === "ok") {
              cb.onPlaySuccess();
              const detail = "おとしものの うけつけ・まいごの おたすけ・地図を つかった 道あんない・夕方の パトロールまで、おまわりさんのお仕事を りっぱに やりとげたよ！";
              cb.onComplete("job_police", detail);
              renderCompletionView(modalEl, "job_police", charId, detail, cb);
            } else {
              cb.onPlayClick();
              feedback = "💡 あかるい 道と カーブミラーの かくにんが まちの 安全を まもる ポイントだよ！";
              draw();
            }
          });
        });
      }
      modalEl.classList.remove("is-hidden");
      document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
    };
    draw();
  }
  function renderJobDelivery(modalEl, charId, cb) {
    const PARCELS = [
      {
        name: "🐟 しんせんな おさかな（れいぞう）",
        bin: "cool",
        hint: "つめたい おさかなは いたみやすいよ！「❄️ クールびん」の つめたい かごへ いれよう！"
      },
      {
        name: "🍶 ガラスの びん（われもの 注意）",
        bin: "fragile",
        hint: "ガラスの びんは われたら 大変！「🫧 われもの注意（クッション かご）」で やさしく はこぼう！"
      },
      {
        name: "✉️ おばあちゃんへの おてがみ",
        bin: "normal",
        hint: "ふつうの おてがみや ハガキは「📮 ふつうびん（てがみ かご）」へ いれるよ！"
      },
      {
        name: "🍨 アイスクリーム（れいとう）",
        bin: "cool",
        hint: "とけちゃう前に！「❄️ クールびん（つめたい かご）」で しっかり ひやして とどけよう！"
      },
      {
        name: "🪴 おはなの うえきばち（うえむき 注意）",
        bin: "fragile",
        hint: "ひっくりかえらないように「🫧 われもの注意（クッション かご）」で ていねいに はこぼう！"
      }
    ];
    const BINS = [
      { id: "normal", label: "📮 ふつうびん（てがみ かご）" },
      { id: "cool", label: "❄️ クールびん（つめたい かご）" },
      { id: "fragile", label: "🫧 われもの注意（クッション かご）" }
    ];
    let stage = "sort";
    let sortIdx = 0;
    let feedback = "";
    const draw = () => {
      if (stage === "sort") {
        const p = PARCELS[sortIdx];
        const pct = Math.round(sortIdx / PARCELS.length * 60);
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📦 はいたつやさん体験 ①：にもつの しわけ（${sortIdx + 1} / ${PARCELS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">${p.name}</div>
            <p class="mg-q-prompt">この てがみ・にもつは どの かごに わけるのが 正しいかな？</p>
            <div class="quiz-choices">
              ${BINS.map((b) => `<button class="quiz-choice-btn" data-bin="${b.id}" type="button">${b.label}</button>`).join("")}
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "にもつの しゅるいに あわせて わけると、きずつけず おいしいまま とどけられるんだね！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-bin]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.bin === p.bin) {
              cb.onPlaySuccess();
              sortIdx++;
              feedback = "";
              if (sortIdx >= PARCELS.length) {
                stage = "address";
              }
              draw();
            } else {
              cb.onPlayClick();
              feedback = `💡 ${p.hint}`;
              draw();
            }
          });
        });
      } else if (stage === "address") {
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📦 はいたつやさん体験 ②：おうちの ひょうさつ（表札）チェック！</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:72%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">📄 でんぴょう（おとどけさき）：<br><strong>「🏡 住宅街 2ばんち　さくら さま」</strong></div>
            <p class="mg-q-prompt">おうちを まちがえないように、表札と ばんちを しっかり みて とどけよう！</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-house="tanaka" type="button">🏠 表札「たなか」 ・ 住宅街 2ばんち</button>
              <button class="quiz-choice-btn" data-house="sakura_2" type="button">🏠 表札「さくら」 ・ 住宅街 2ばんち</button>
              <button class="quiz-choice-btn" data-house="sakura_5" type="button">🏠 表札「さくら」 ・ 住宅街 5ばんち</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "おなじ 苗字（みょうじ）のおうちも あるから、ばんちと 名前を 両方 たしかめるのが プロだね！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-house]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const picked = btn.dataset.house;
            if (picked === "sakura_2") {
              cb.onPlaySuccess();
              stage = "absent";
              feedback = "";
              draw();
            } else {
              cb.onPlayClick();
              feedback = picked === "tanaka" ? "💡 ばんちは 2ばんち だけど、表札の おなまえが ちがうよ！ もういちど みてみよう！" : "💡 おなまえは「さくら」だけど、ばんちが「5ばんち」になっているよ！ 2ばんちを さがそう！";
              draw();
            }
          });
        });
      } else {
        setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📦 はいたつやさん体験 ③：おうちが るす（不在）のときは？</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:90%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🔔 ピンポーン… おうちの方が いま お出かけちゅう（不在）みたい！</div>
            <p class="mg-q-prompt">たいせつな 荷物を まもるため、はいたつやさんは どうするのが 正しいかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-act="ok" type="button">📝「ご不在連絡票」を ポストに いれて、もってかえる（または 宅配ボックスへ）</button>
              <button class="quiz-choice-btn" data-act="street" type="button">🛣️ どうろの まんなかに おきっぱなしにして かえる</button>
              <button class="quiz-choice-btn" data-act="trash" type="button">🗑️ ちかくの ごみばこに いれる</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ""}
          </div>
          ${charCommentHtml(charId, "さいごの ステップ！ おるすの ときも あんしんして うけとれる しくみが あるんだね！")}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
        modalEl.querySelectorAll("[data-act]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.act === "ok") {
              cb.onPlaySuccess();
              const detail = "クールびん・われものの しわけから、表札と 住所の確認、不在のときの「ご不在連絡票」の ルールまで、はいたつやさんのお仕事を カンペキに 体験したよ！";
              cb.onComplete("job_delivery", detail);
              renderCompletionView(modalEl, "job_delivery", charId, detail, cb);
            } else {
              cb.onPlayClick();
              feedback = "💡 外に おきっぱなしだと 雨に ぬれたり なくなったり するよ。「ご不在連絡票」を いれて もういちど とどけるのが ルールだよ！";
              draw();
            }
          });
        });
      }
      modalEl.classList.remove("is-hidden");
      document.getElementById("btn-modal-close")?.addEventListener("click", () => cb.onClose());
    };
    draw();
  }

  // src/ui/observationSketch.ts
  var OBS_STAMPS = [
    "🦋 ひらひら",
    "🏃 げんきいっぱい",
    "🎵 いいこえ",
    "✨ キラキラ",
    "🌱 すくすく",
    "🔍 ふしぎ！",
    "💧 みずみずしい",
    "😴 ゆったり"
  ];
  var OBS_SOUND_CHIPS = [
    "チュンチュン",
    "ケロケロ",
    "ミーンミーン",
    "ホーホー",
    "サラサラ・ザザー",
    "しずかだったよ"
  ];
  var OBS_MEMO_CHIPS = [
    "よくみると きれいな もようが あったよ！",
    "いいにおいが したよ！",
    "おもったより おおきかったよ！",
    "ちいさくて かわいかったよ！",
    "太陽の ひかりで キラキラしてた！",
    "そっと うごいていたよ！"
  ];
  var SKETCH_COLORS = [
    { id: "ink", label: "くろ", hex: "#2c313d" },
    { id: "brown", label: "ちゃいろ", hex: "#8b5a2b" },
    { id: "red", label: "あか", hex: "#ef4444" },
    { id: "orange", label: "オレンジ", hex: "#f97316" },
    { id: "yellow", label: "きいろ", hex: "#eab308" },
    { id: "green", label: "みどり", hex: "#22c55e" },
    { id: "blue", label: "あお", hex: "#3b82f6" },
    { id: "pink", label: "ピンク", hex: "#ec4899" },
    { id: "eraser", label: "けしゴム", hex: "#fffdf7" }
  ];
  var BRUSH_SIZES = [
    { id: "s", label: "ほそい", px: 3 },
    { id: "m", label: "ふつう", px: 7 },
    { id: "l", label: "ふとい", px: 14 }
  ];
  function escapeHtml(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function isNatureObservable(d) {
    if (d.category === "creatures" || d.category === "plants") return true;
    if (d.domain === "nature") return true;
    return d.id.startsWith("nature_") || d.id.startsWith("wonders_");
  }
  var SEASON_LABELS = {
    spring: "🌸 はる",
    summer: "🌻 なつ",
    autumn: "🍁 あき",
    winter: "❄️ ふゆ"
  };
  var WEATHER_LABELS = {
    sunny: "☀️ ハレ",
    rainy: "☔ アメ"
  };
  function renderObservationListHtml(save2, sketches, savedTitle) {
    const entries = Object.values(save2.observations ?? {}).sort((a, b) => b.updatedAt - a.updatedAt);
    const discoveredNature = DISCOVERIES.filter(
      (d) => Boolean(save2.discovered[d.id]) && isNatureObservable(d)
    );
    const savedBannerHtml = savedTitle ? `<div class="discovery-banner is-new"><span>🎉 「${escapeHtml(savedTitle)}」を かんさつ日記に ほぞんしたよ！</span></div>` : "";
    const entriesHtml = entries.length === 0 ? '<p class="journal-empty">まだ かんさつ日記が ありません。したの「みつけた 生きもの・植物」や「じゆうスケッチ」から 1さつ かいてみよう！</p>' : `
        <div class="obs-card-grid">
          ${entries.map((e) => {
      const sketchUrl = sketches[e.id];
      const ch = CHARACTERS[e.characterId];
      const areaName = AREAS[e.area]?.name ?? "まち";
      const stampsHtml = e.stamps.length > 0 ? `<div class="obs-stamp-row">${e.stamps.map((s) => `<span class="obs-stamp-pill">${escapeHtml(s)}</span>`).join("")}</div>` : "";
      const soundHtml = e.soundNote ? `<div class="obs-sound-line">🔊 <strong>おと・鳴き声：</strong>${escapeHtml(e.soundNote)}</div>` : "";
      const memoHtml = e.memo ? `<div class="obs-memo-line">📝 ${escapeHtml(e.memo)}</div>` : '<div class="obs-memo-line is-muted">（メモなし）</div>';
      return `
                <div class="obs-entry-card">
                  <div class="obs-entry-thumb">
                    ${sketchUrl ? `<img src="${sketchUrl}" alt="${escapeHtml(e.title)}のスケッチ" />` : `<div class="obs-thumb-empty">${e.category === "creatures" ? "🦋" : e.category === "plants" ? "🌷" : "🌿"}<span>スケッチなし</span></div>`}
                  </div>
                  <div class="obs-entry-body">
                    <div class="obs-entry-head">
                      <div class="obs-entry-title">${escapeHtml(e.title)}</div>
                      <span class="obs-char-tag" style="background:${ch.bgTint}; color:${ch.color}; border-color:${ch.color}">${ch.name}</span>
                    </div>
                    <div class="obs-meta-row">
                      <span>📍 ${areaName}</span>
                      <span>${SEASON_LABELS[e.season]}</span>
                      <span>${WEATHER_LABELS[e.weather]}</span>
                      <span>🕒 ${escapeHtml(e.timeLabel)}</span>
                    </div>
                    ${stampsHtml}
                    ${soundHtml}
                    ${memoHtml}
                    <div class="obs-entry-actions">
                      <button class="report-mini-btn" data-edit-obs="${escapeHtml(e.id)}" type="button">✏️ みる・かきなおす</button>
                      <button class="obs-del-btn" data-del-obs="${escapeHtml(e.id)}" type="button">けす</button>
                    </div>
                  </div>
                </div>
              `;
    }).join("")}
        </div>
      `;
    const quickPickHtml = discoveredNature.length === 0 ? '<p class="obs-quick-empty">まだ 生きもの・植物の 発見が ありません。公園・森・川辺などを あるいて しらべてみよう！（「じゆうスケッチ」は いつでも かけるよ！）</p>' : `
        <div class="obs-quick-grid">
          ${discoveredNature.slice(0, 24).map((d) => {
      const obsId = `obs_${d.id}`;
      const hasObs = Boolean(save2.observations?.[obsId]);
      return `
                <button class="obs-quick-chip ${hasObs ? "is-done" : ""}" data-new-obs-disc="${d.id}" type="button">
                  <span>${CATEGORY_ICONS[d.category]} ${d.name}</span>
                  <span class="obs-quick-badge">${hasObs ? "✓ かいた" : "かく"}</span>
                </button>
              `;
    }).join("")}
        </div>
      `;
    return `
    <div class="obs-list-root">
      ${savedBannerHtml}
      <div class="obs-hero-bar">
        <div>
          <div class="obs-hero-title">🎨 いきもの・しぜん かんさつ日記（${entries.length}さつ）</div>
          <div class="obs-hero-sub">まちで みつけた 虫・鳥・お花・自然を スケッチして、きせつや 鳴き声の メモを のこそう！</div>
        </div>
        <button class="btn-primary-cta obs-free-btn" id="btn-obs-free-new" type="button">✏️ じゆうスケッチを かく</button>
      </div>

      <div class="obs-section-block">
        <div class="obs-section-title">📓 これまでにかいた かんさつ日記</div>
        ${entriesHtml}
      </div>

      <div class="obs-section-block">
        <div class="obs-section-title">🌱 みつけた 生きもの・植物から えらんでかく（${discoveredNature.length}しゅるい発見ずみ）</div>
        ${quickPickHtml}
      </div>
    </div>
  `;
  }
  function bindObservationListListeners(container, save2, callbacks) {
    container.querySelector("#btn-obs-free-new")?.addEventListener("click", () => {
      callbacks.onPlayClick();
      callbacks.onOpenEditor({ isFree: true });
    });
    container.querySelectorAll("[data-new-obs-disc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        const disc = DISCOVERY_MAP[btn.dataset.newObsDisc];
        if (!disc) return;
        const existing = save2.observations?.[`obs_${disc.id}`];
        callbacks.onOpenEditor({ discovery: disc, entry: existing });
      });
    });
    container.querySelectorAll("[data-edit-obs]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        const entry = save2.observations?.[btn.dataset.editObs];
        if (!entry) return;
        const disc = entry.discoveryId ? DISCOVERY_MAP[entry.discoveryId] : void 0;
        callbacks.onOpenEditor({ discovery: disc, entry });
      });
    });
    container.querySelectorAll("[data-del-obs]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        callbacks.onDeleteEntry(btn.dataset.delObs);
      });
    });
  }
  function openObservationListModal(modalEl, save2, sketches, callbacks, savedTitle) {
    modalEl.innerHTML = furiHtml(`
    <div class="modal-panel modal-wide">
      <div class="modal-header">
        <div>
          <h2>🎨 いきもの・しぜん かんさつ日記</h2>
          <p class="modal-sub">スケッチした 絵と 観察メモは いつでも 見かえせるよ！ 3つ かくと バッジも もらえるよ♪</p>
        </div>
        <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
      </div>
      ${renderObservationListHtml(save2, sketches, savedTitle)}
    </div>
  `);
    modalEl.classList.remove("is-hidden");
    bindObservationListListeners(modalEl, save2, callbacks);
    document.getElementById("btn-modal-close")?.addEventListener("click", () => {
      callbacks.onClose();
    });
  }
  function openObservationEditorModal(modalEl, params, save2, existingSketchUrl, callbacks) {
    const disc = params.discovery;
    const entry = params.entry;
    const obsId = entry?.id ?? (disc ? `obs_${disc.id}` : `obs_free_${Date.now()}`);
    const titleDefault = entry?.title ?? disc?.name ?? "";
    const area = entry?.area ?? disc?.area ?? params.currentArea;
    const season = entry?.season ?? save2.season;
    const weather = entry?.weather ?? save2.weather;
    const timeLabel = entry?.timeLabel ?? params.timeLabel;
    const category = entry?.category ?? (disc?.category === "creatures" ? "creatures" : disc?.category === "plants" ? "plants" : disc ? "wonders" : "free");
    const ch = CHARACTERS[save2.activeCharacter];
    const selectedStamps = new Set(entry?.stamps ?? []);
    const colorButtonsHtml = SKETCH_COLORS.map(
      (c, idx) => `
      <button
        class="sketch-color-btn ${idx === 0 ? "is-active" : ""} ${c.id === "eraser" ? "is-eraser" : ""}"
        data-sketch-color="${c.hex}"
        type="button"
        title="${c.label}"
        aria-label="${c.label}"
      >
        <span class="sketch-color-dot" style="background:${c.hex}"></span>
        <span class="sketch-color-lbl">${c.id === "eraser" ? "けす" : ""}</span>
      </button>
    `
    ).join("");
    const sizeButtonsHtml = BRUSH_SIZES.map(
      (b, idx) => `
      <button class="sketch-size-btn ${idx === 1 ? "is-active" : ""}" data-sketch-size="${b.px}" type="button">
        ${b.label}
      </button>
    `
    ).join("");
    const stampChipsHtml = OBS_STAMPS.map((st) => {
      const active = selectedStamps.has(st) ? "is-active" : "";
      return `<button class="obs-stamp-btn ${active}" data-stamp="${st}" type="button">${st}</button>`;
    }).join("");
    const soundChipsHtml = OBS_SOUND_CHIPS.map(
      (s) => `<button class="obs-quick-text-btn" data-sound-chip="${s}" type="button">${s}</button>`
    ).join("");
    const memoChipsHtml = OBS_MEMO_CHIPS.map(
      (m) => `<button class="obs-quick-text-btn" data-memo-chip="${m}" type="button">+ ${m}</button>`
    ).join("");
    modalEl.innerHTML = furiHtml(`
    <div class="modal-panel modal-wide obs-editor-panel">
      <div class="modal-header">
        <div>
          <h2>🎨 かんさつ日記をかこう</h2>
          <p class="modal-sub">みつけた いきものや しぜんの 絵を かいて、ようすを メモしよう！</p>
        </div>
        <div class="obs-head-btns">
          <button class="modal-close" id="btn-obs-back-list" type="button">一覧へ</button>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>

      <div class="obs-context-bar">
        <span class="obs-ctx-pill">📍 ${AREAS[area]?.name ?? "まち"}</span>
        <span class="obs-ctx-pill">${SEASON_LABELS[season]}</span>
        <span class="obs-ctx-pill">${WEATHER_LABELS[weather]}</span>
        <span class="obs-ctx-pill">🕒 ${escapeHtml(timeLabel)}</span>
        <span class="obs-ctx-pill" style="border-color:${ch.color}; background:${ch.bgTint}">👤 ${ch.name}</span>
      </div>

      <div class="obs-title-row">
        <label class="obs-field-label" for="obs-title-input">かんさつした もの（なまえ）</label>
        <input id="obs-title-input" class="obs-text-input" type="text" maxlength="40" placeholder="例：モンシロチョウ、おおきな木、みずたまり…" />
      </div>

      <div class="obs-editor-grid">
        <div class="obs-sketch-col">
          <div class="obs-sub-label">✏️ スケッチ（ゆび や マウスで かけるよ！）</div>
          <div class="sketch-canvas-wrap">
            <canvas id="obs-sketch-canvas" width="360" height="260"></canvas>
          </div>
          <div class="sketch-toolbar">
            <div class="sketch-colors">${colorButtonsHtml}</div>
            <div class="sketch-sizes-row">
              <div class="sketch-sizes">${sizeButtonsHtml}</div>
              <div class="sketch-actions">
                <button class="sketch-tool-btn" id="btn-sketch-undo" type="button">↩️ もどす</button>
                <button class="sketch-tool-btn" id="btn-sketch-clear" type="button">🗑️ ぜんぶけす</button>
              </div>
            </div>
          </div>
        </div>

        <div class="obs-memo-col">
          <div class="obs-sub-label">🏷️ ようすスタンプ（えらんでね）</div>
          <div class="obs-stamp-picker">${stampChipsHtml}</div>

          <div class="obs-sub-label">🔊 なきごえ・おと（タップで入るよ）</div>
          <div class="obs-chip-row">${soundChipsHtml}</div>
          <input id="obs-sound-input" class="obs-text-input" type="text" maxlength="60" placeholder="例：チュンチュン、サラサラ…" />

          <div class="obs-sub-label">📝 みつけた ようす・おもったこと</div>
          <div class="obs-chip-row">${memoChipsHtml}</div>
          <textarea id="obs-memo-input" class="obs-textarea" rows="3" maxlength="260" placeholder="色やかたち、うごき、みつけたときのおどろきを かいてみよう！"></textarea>
        </div>
      </div>

      <div class="obs-editor-footer">
        <button class="btn-primary-cta" id="btn-obs-save" type="button">💾 かんさつ日記に ほぞんする！</button>
        <button class="btn-secondary-cta" id="btn-obs-cancel" type="button">やめる</button>
      </div>
    </div>
  `);
    modalEl.classList.remove("is-hidden");
    const titleInput = document.getElementById("obs-title-input");
    const soundInput = document.getElementById("obs-sound-input");
    const memoInput = document.getElementById("obs-memo-input");
    titleInput.value = titleDefault;
    soundInput.value = entry?.soundNote ?? "";
    memoInput.value = entry?.memo ?? "";
    if (disc) {
      titleInput.readOnly = false;
    }
    const sketchCanvas = document.getElementById("obs-sketch-canvas");
    const sCtx = sketchCanvas.getContext("2d");
    const PAPER_BG = "#fffdf7";
    const fillPaper = () => {
      sCtx.fillStyle = PAPER_BG;
      sCtx.fillRect(0, 0, sketchCanvas.width, sketchCanvas.height);
    };
    fillPaper();
    const history = [];
    const pushHistory = () => {
      try {
        history.push(sCtx.getImageData(0, 0, sketchCanvas.width, sketchCanvas.height));
        if (history.length > 16) history.shift();
      } catch {
      }
    };
    let hasDrawn = false;
    if (existingSketchUrl) {
      const img = new Image();
      img.onload = () => {
        fillPaper();
        sCtx.drawImage(img, 0, 0, sketchCanvas.width, sketchCanvas.height);
        hasDrawn = true;
      };
      img.src = existingSketchUrl;
    }
    let brushColor = SKETCH_COLORS[0].hex;
    let brushSize = 7;
    let drawing = false;
    let lastPt = null;
    const getCanvasPt = (e) => {
      const rect = sketchCanvas.getBoundingClientRect();
      const scaleX = sketchCanvas.width / Math.max(1, rect.width);
      const scaleY = sketchCanvas.height / Math.max(1, rect.height);
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
      };
    };
    sketchCanvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      pushHistory();
      drawing = true;
      hasDrawn = true;
      sketchCanvas.setPointerCapture(e.pointerId);
      const pt = getCanvasPt(e);
      lastPt = pt;
      sCtx.fillStyle = brushColor;
      sCtx.beginPath();
      sCtx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      sCtx.fill();
    });
    sketchCanvas.addEventListener("pointermove", (e) => {
      if (!drawing || !lastPt) return;
      e.preventDefault();
      const pt = getCanvasPt(e);
      sCtx.strokeStyle = brushColor;
      sCtx.lineWidth = brushSize;
      sCtx.lineCap = "round";
      sCtx.lineJoin = "round";
      sCtx.beginPath();
      sCtx.moveTo(lastPt.x, lastPt.y);
      sCtx.lineTo(pt.x, pt.y);
      sCtx.stroke();
      lastPt = pt;
    });
    const endDraw = (e) => {
      if (!drawing) return;
      drawing = false;
      lastPt = null;
      if (sketchCanvas.hasPointerCapture(e.pointerId)) {
        sketchCanvas.releasePointerCapture(e.pointerId);
      }
    };
    sketchCanvas.addEventListener("pointerup", endDraw);
    sketchCanvas.addEventListener("pointercancel", endDraw);
    modalEl.querySelectorAll("[data-sketch-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        brushColor = btn.dataset.sketchColor;
        modalEl.querySelectorAll(".sketch-color-btn").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
      });
    });
    modalEl.querySelectorAll("[data-sketch-size]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        brushSize = Number(btn.dataset.sketchSize) || 7;
        modalEl.querySelectorAll(".sketch-size-btn").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
      });
    });
    document.getElementById("btn-sketch-undo")?.addEventListener("click", () => {
      callbacks.onPlayClick();
      const prev = history.pop();
      if (prev) {
        sCtx.putImageData(prev, 0, 0);
      }
    });
    document.getElementById("btn-sketch-clear")?.addEventListener("click", () => {
      callbacks.onPlayClick();
      pushHistory();
      fillPaper();
      hasDrawn = false;
    });
    modalEl.querySelectorAll("[data-stamp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        const st = btn.dataset.stamp;
        if (selectedStamps.has(st)) {
          selectedStamps.delete(st);
          btn.classList.remove("is-active");
        } else {
          selectedStamps.add(st);
          btn.classList.add("is-active");
        }
      });
    });
    modalEl.querySelectorAll("[data-sound-chip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        const s = btn.dataset.soundChip;
        soundInput.value = soundInput.value ? `${soundInput.value}、${s}` : s;
      });
    });
    modalEl.querySelectorAll("[data-memo-chip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        callbacks.onPlayClick();
        const m = btn.dataset.memoChip;
        memoInput.value = memoInput.value ? `${memoInput.value}
${m}` : m;
      });
    });
    document.getElementById("btn-obs-save")?.addEventListener("click", () => {
      const cleanTitle = titleInput.value.trim() || (disc?.name ?? "まちの しぜん");
      let sketchDataUrl = null;
      if (hasDrawn) {
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = 280;
        exportCanvas.height = 202;
        const eCtx = exportCanvas.getContext("2d");
        eCtx.fillStyle = PAPER_BG;
        eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
        eCtx.drawImage(sketchCanvas, 0, 0, exportCanvas.width, exportCanvas.height);
        const webp = exportCanvas.toDataURL("image/webp", 0.72);
        sketchDataUrl = webp.startsWith("data:image/webp") ? webp : exportCanvas.toDataURL("image/jpeg", 0.72);
      }
      const savedEntry = {
        id: obsId,
        discoveryId: disc?.id ?? entry?.discoveryId,
        title: cleanTitle,
        category,
        area,
        season,
        weather,
        timeLabel,
        characterId: save2.activeCharacter,
        stamps: [...selectedStamps],
        soundNote: soundInput.value.trim(),
        memo: memoInput.value.trim(),
        hasSketch: Boolean(sketchDataUrl),
        createdAt: entry?.createdAt ?? Date.now(),
        updatedAt: Date.now()
      };
      callbacks.onSave(savedEntry, sketchDataUrl);
    });
    document.getElementById("btn-obs-back-list")?.addEventListener("click", () => {
      callbacks.onPlayClick();
      callbacks.onBackToList();
    });
    document.getElementById("btn-obs-cancel")?.addEventListener("click", () => {
      callbacks.onClose();
    });
    document.getElementById("btn-modal-close")?.addEventListener("click", () => {
      callbacks.onClose();
    });
  }

  // src/ui/overlays.ts
  var SEASON_META = {
    spring: { label: "はる", icon: "🌸" },
    summer: { label: "なつ", icon: "🌻" },
    autumn: { label: "あき", icon: "🍁" },
    winter: { label: "ふゆ", icon: "❄️" }
  };
  var WEATHER_META = {
    sunny: { label: "ハレ", icon: "☀️" },
    rainy: { label: "アメ", icon: "☔" }
  };
  function getTimePeriod(timeMinutes) {
    const hour = timeMinutes / 60;
    if (hour >= 18.5 || hour < 5.5) return { period: "evening", label: "よる", icon: "🌙" };
    if (hour < 11.5) return { period: "morning", label: "あさ", icon: "🌅" };
    if (hour < 16) return { period: "afternoon", label: "ひる", icon: "☀️" };
    return { period: "evening", label: "ゆうがた", icon: "🌇" };
  }
  function computeEarnedBadges(save2) {
    const earned = /* @__PURE__ */ new Set();
    const discIds = Object.keys(save2.discovered);
    if (discIds.length >= 1) earned.add("first_step");
    if (discIds.length >= 200) earned.add("explorer_200");
    if (discIds.length >= DISCOVERIES.length) earned.add("complete_town");
    const isCatComplete = (cat) => {
      const items = DISCOVERIES.filter((d) => d.category === cat);
      return items.length > 0 && items.every((d) => Boolean(save2.discovered[d.id]));
    };
    if (isCatComplete("creatures")) earned.add("creatures_master");
    if (isCatComplete("plants")) earned.add("plants_master");
    const equipFound = DISCOVERIES.filter((d) => d.category === "equipment" && Boolean(save2.discovered[d.id])).length;
    if (equipFound >= 20) earned.add("equipment_master");
    const townFound = DISCOVERIES.filter((d) => d.category === "town" && Boolean(save2.discovered[d.id])).length;
    if (townFound >= 30) earned.add("town_master");
    const wondersFound = DISCOVERIES.filter((d) => d.category === "wonders" && Boolean(save2.discovered[d.id])).length;
    if (wondersFound >= 20) earned.add("wonders_master");
    const schoolFound = DISCOVERIES.filter(
      (d) => d.area === "school_inside" && Boolean(save2.discovered[d.id])
    ).length;
    if (schoolFound >= 10) earned.add("school_explorer");
    const homeFound = DISCOVERIES.filter(
      (d) => d.area === "home_inside" && Boolean(save2.discovered[d.id])
    ).length;
    if (homeFound >= 10) earned.add("home_explorer");
    if (save2.completedMinigames?.supermarket) earned.add("supermarket_pro");
    if (Object.keys(save2.completedMinigames ?? {}).length >= 3) earned.add("life_experience_master");
    if (save2.completedMinigames?.job_firefighter && save2.completedMinigames?.job_police && save2.completedMinigames?.job_delivery) {
      earned.add("job_experience_master");
    }
    if (save2.visitedAreas.length >= 11) earned.add("all_areas");
    if (save2.talkedNpcs.length >= 5) earned.add("all_friends");
    if (Object.keys(save2.clearedQuizzes).length >= 5) earned.add("quiz_master");
    if (Object.keys(save2.completedMissions ?? {}).length >= 1) earned.add("mission_first");
    if (Object.keys(save2.completedMissions ?? {}).length >= 10) earned.add("mission_master");
    if (Object.keys(save2.observations ?? {}).length >= 3) earned.add("sketch_artist");
    return earned;
  }
  var GameOverlays = class {
    constructor(callbacks) {
      this.callbacks = callbacks;
      this.titleEl = document.getElementById("title-overlay");
      this.hudEl = document.getElementById("hud-overlay");
      this.modalEl = document.getElementById("modal-overlay");
      this.promptEl = document.getElementById("context-prompt");
      this.areaBannerEl = document.getElementById("area-banner");
      this.toastEl = document.getElementById("celebration-toast");
      this.modalEl.addEventListener("click", (e) => {
        if (e.target === this.modalEl) {
          this.callbacks.onCloseModal();
        }
      });
    }
    callbacks;
    titleEl;
    hudEl;
    modalEl;
    promptEl;
    areaBannerEl;
    toastEl;
    titleSelectedChar = "riku";
    activeEncycloTab = "creatures";
    activeEncycloFilter = "all";
    activeJournalTab = "journal";
    activeMissionFilter = "all";
    activeMissionStatus = "all";
    expandedDiscoveryId = null;
    activeDiagramCleanup = null;
    bannerTimer = 0;
    toastTimer = 0;
    setJournalTab(tab) {
      this.activeJournalTab = tab;
    }
    setEncycloTab(tab) {
      this.activeEncycloTab = tab;
    }
    showCelebrationToast(opts) {
      if (!opts.newTitle && !opts.newRank && !opts.clearedMission && !opts.observationSaved) return;
      const rows = [];
      if (opts.clearedMission) {
        const m = opts.clearedMission;
        rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:#fef3c7; color:#b45309">${m.icon}</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">🎉 きょうのミッション クリア！ (+${m.rewardCoins}ニコ)</div>
            <div class="celebration-title">「${m.title}」</div>
            <div class="celebration-desc">${m.clearMessage}</div>
            <div class="celebration-actions-inline">
              <button class="report-mini-btn" id="btn-toast-next-mission" type="button">🎯 つぎの ミッションを えらぶ</button>
            </div>
          </div>
        </div>
      `);
      }
      if (opts.observationSaved) {
        rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:#dcfce7; color:#15803d">🎨</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">📓 かんさつ日記に きろくしたよ！</div>
            <div class="celebration-title">「${opts.observationSaved}」</div>
            <div class="celebration-desc">スケッチと メモが ほぞんされたよ！ 「🎨 かんさつ」から いつでも 見かえせるよ。</div>
          </div>
        </div>
      `);
      }
      if (opts.newTitle) {
        rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:${opts.newTitle.bgColor}; color:${opts.newTitle.color}">${opts.newTitle.icon}</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">🎉 あたらしい 称号を 獲得！</div>
            <div class="celebration-title">「${opts.newTitle.name}」になったよ！</div>
            <div class="celebration-desc">${opts.newTitle.message}</div>
          </div>
        </div>
      `);
      }
      if (opts.newRank) {
        rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:${opts.newRank.bgColor}; color:${opts.newRank.color}">${opts.newRank.icon}</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">🏆 生活めいじんランク アップ！</div>
            <div class="celebration-title">ランク${opts.newRank.grade}「${opts.newRank.name}」</div>
            <div class="celebration-desc">${opts.newRank.message}</div>
          </div>
        </div>
      `);
      }
      this.toastEl.innerHTML = furiHtml(`
      <div class="celebration-card">
        <div class="celebration-rows">${rows.join("")}</div>
        <button class="celebration-close" id="btn-toast-close" type="button" aria-label="とじる">✕</button>
      </div>
    `);
      this.toastEl.classList.remove("is-hidden");
      this.toastEl.classList.add("is-visible");
      this.toastTimer = opts.clearedMission ? 7.5 : 5.2;
      document.getElementById("btn-toast-next-mission")?.addEventListener("click", () => {
        this.toastTimer = 0;
        this.toastEl.classList.remove("is-visible");
        this.toastEl.classList.add("is-hidden");
        this.callbacks.onOpenModal("missions");
      });
      document.getElementById("btn-toast-close")?.addEventListener("click", () => {
        this.toastTimer = 0;
        this.toastEl.classList.remove("is-visible");
        this.toastEl.classList.add("is-hidden");
      });
    }
    tickToast(dt) {
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) {
          this.toastEl.classList.remove("is-visible");
          this.toastEl.classList.add("is-hidden");
        }
      }
    }
    clearActiveDiagram() {
      if (this.activeDiagramCleanup) {
        this.activeDiagramCleanup();
        this.activeDiagramCleanup = null;
      }
    }
    openMinigame(id, save2) {
      this.clearActiveDiagram();
      openMinigameModal(this.modalEl, id, save2, {
        onComplete: (mgId, note) => this.callbacks.onMinigameCompleted(mgId, note),
        onClose: () => this.callbacks.onCloseModal(),
        onPlayClick: () => this.callbacks.onPlayClick(),
        onPlaySuccess: () => this.callbacks.onPlaySuccess()
      });
    }
    renderTitle(save2) {
      this.titleSelectedChar = save2.activeCharacter;
      const foundCount = Object.keys(save2.discovered).length;
      const clearedMissionsCount = Object.keys(save2.completedMissions ?? {}).length;
      const obsCount = Object.keys(save2.observations ?? {}).length;
      const cardsHtml = CHARACTER_ORDER.map((id) => {
        const ch = CHARACTERS[id];
        const active = id === this.titleSelectedChar ? "is-selected" : "";
        return `
        <button class="title-char-chip ${active}" data-char="${id}" type="button">
          <img src="${ch.imagePath}" alt="${ch.name}" />
          <span class="title-char-name">${ch.name}</span>
          <span class="title-char-trait">${ch.specialtyTheme}</span>
        </button>
      `;
      }).join("");
      const sharedProgressHtml = foundCount > 0 || clearedMissionsCount > 0 || obsCount > 0 ? `
          <div class="title-shared-bar">
            <span>📖 発見 <strong>${foundCount}</strong>/${DISCOVERIES.length}</span>
            <span>🎯 ミッション <strong>${clearedMissionsCount}</strong>/${MISSIONS.length}</span>
            <span>🎨 かんさつ日記 <strong>${obsCount}</strong>さつ</span>
            <span class="title-shared-note">※ どちらの 入り口から でも 記録は 共通！</span>
          </div>
        ` : '<div class="title-shared-note-top">✨ どちらの 入り口から はじめても 発見や 図鑑・ランクは 共通で つみあがるよ！</div>';
      this.titleEl.innerHTML = furiHtml(`
      <div class="title-card">
        <div class="title-eyebrow">6人のナビと あるく・たいけんする・みつける・かんさつする</div>
        <h1 class="title-heading">ナビたちのまち探検</h1>
        <p class="title-lead">
          9つの町エリア＋「学校の中」＋「自分の家」をあるいて、全${DISCOVERIES.length}この 発見や かんさつ日記、お仕事体験・ミッションを たのしもう！
        </p>
        <div class="title-char-label">いっしょに出発する ナビを えらんでね</div>
        <div class="title-char-grid">${cardsHtml}</div>
        ${sharedProgressHtml}
        <div class="title-mode-grid">
          <button id="btn-start-game" class="title-mode-btn is-free" data-start="true" aria-label="Start じゆうに たんけん" type="button">
            <span class="mode-ico">🧭</span>
            <span class="mode-title">${foundCount > 0 ? "じゆうに たんけん（つづき）" : "じゆうに たんけん"}</span>
            <span class="mode-desc">すきな 場所へ 自由に出発！ 町や 生きものを たんけんしよう！</span>
          </button>
          <button id="btn-start-mission" class="title-mode-btn is-mission" aria-label="きょうの ミッション" type="button">
            <span class="mode-ico">🎯</span>
            <span class="mode-title">きょうの ミッション（全${MISSIONS.length}こ）</span>
            <span class="mode-desc">安全・自然・くらし・お仕事の 目標を えらんで 出発しよう！</span>
          </button>
        </div>
        <div class="title-actions">
          <div class="title-footer-row">
            <span class="title-controls-hint">いどう: 矢印キー / WASD　・　しらべる / はなす / はいる: Space / Enter　・　交代: M　・　マップ: T</span>
            <button
              id="btn-title-toggle-audio"
              class="title-audio-btn ${save2.audioEnabled ? "is-on" : "is-off"}"
              type="button"
              aria-label="おとの オン・オフ 切替"
              aria-pressed="${save2.audioEnabled ? "true" : "false"}"
            >
              <span class="title-audio-ico">${save2.audioEnabled ? "🔊" : "🔇"}</span>
              <span class="title-audio-label">${save2.audioEnabled ? "おと：オン" : "おと：オフ"}</span>
            </button>
          </div>
        </div>
      </div>
    `);
      this.titleEl.classList.remove("is-hidden");
      this.hudEl.classList.add("is-hidden");
      this.promptEl.classList.add("is-hidden");
      this.titleEl.querySelectorAll("[data-char]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.titleSelectedChar = btn.dataset.char;
          this.titleEl.querySelectorAll(".title-char-chip").forEach((el) => el.classList.remove("is-selected"));
          btn.classList.add("is-selected");
        });
      });
      document.getElementById("btn-start-game")?.addEventListener("click", () => {
        this.titleEl.classList.add("is-hidden");
        this.hudEl.classList.remove("is-hidden");
        this.callbacks.onStartGame(this.titleSelectedChar, "free");
      });
      document.getElementById("btn-start-mission")?.addEventListener("click", () => {
        this.titleEl.classList.add("is-hidden");
        this.hudEl.classList.remove("is-hidden");
        this.callbacks.onStartGame(this.titleSelectedChar, "mission");
      });
      document.getElementById("btn-title-toggle-audio")?.addEventListener("click", () => {
        this.callbacks.onToggleAudio();
      });
    }
    updateAudioToggleUi(enabled) {
      const titleBtn = document.getElementById("btn-title-toggle-audio");
      if (titleBtn) {
        titleBtn.classList.toggle("is-on", enabled);
        titleBtn.classList.toggle("is-off", !enabled);
        titleBtn.setAttribute("aria-pressed", enabled ? "true" : "false");
        titleBtn.innerHTML = furiHtml(
          `<span class="title-audio-ico">${enabled ? "🔊" : "🔇"}</span><span class="title-audio-label">${enabled ? "おと：オン" : "おと：オフ"}</span>`
        );
      }
      const hudBtn = document.getElementById("btn-toggle-audio");
      if (hudBtn) {
        hudBtn.classList.toggle("is-on", enabled);
        hudBtn.classList.toggle("is-off", !enabled);
        hudBtn.setAttribute("aria-pressed", enabled ? "true" : "false");
        hudBtn.innerHTML = furiHtml(
          `<span class="hud-btn-ico">${enabled ? "🔊" : "🔇"}</span><span>${enabled ? "おと オン" : "おと オフ"}</span>`
        );
      }
    }
    hideTitle() {
      this.titleEl.classList.add("is-hidden");
      this.hudEl.classList.remove("is-hidden");
    }
    updateHud(save2, currentArea2) {
      const ch = CHARACTERS[save2.activeCharacter];
      const area = AREAS[currentArea2];
      const found = Object.keys(save2.discovered).length;
      const total = DISCOVERIES.length;
      const { label: timeLabel, icon: timeIcon } = getTimePeriod(save2.timeMinutes);
      const seasonInfo = SEASON_META[save2.season];
      const weatherInfo = WEATHER_META[save2.weather];
      const rankInfo = computeMeijinRank(save2);
      const titleInfo = getDiscoveryTitleProgress(found);
      const activeMissionDef = save2.activeMission ? MISSION_MAP[save2.activeMission.missionId] : void 0;
      let missionTrackerHtml = "";
      if (save2.playMode === "mission") {
        if (activeMissionDef) {
          const sum = getMissionRemainingSummary(activeMissionDef, save2);
          const nextStep = activeMissionDef.steps.find(
            (s) => (save2.activeMission?.stepCounts[s.id] ?? 0) < s.targetCount
          );
          const stepProgressText = nextStep ? `▶ ${nextStep.label}（${Math.min(nextStep.targetCount, save2.activeMission?.stepCounts[nextStep.id] ?? 0)}/${nextStep.targetCount}）` : "🎉 クリア！";
          missionTrackerHtml = `
          <div class="hud-mission-tracker">
            <div class="hud-mission-top">
              <span class="hud-mission-badge">${activeMissionDef.icon} ${activeMissionDef.title}</span>
              <span class="hud-mission-rem ${sum.isComplete ? "is-done" : ""}">${sum.isComplete ? "クリア！" : `あと ${sum.remainingUnits}つ`}</span>
            </div>
            <div class="hud-mission-step">${stepProgressText}</div>
            <div class="hud-mission-actions">
              <button class="hud-mission-btn" id="btn-hud-mission-detail" type="button">詳細・変更</button>
              <button class="hud-mission-btn is-soft" id="btn-hud-mode-free" type="button">🧭 じゆうへ</button>
            </div>
          </div>
        `;
        } else {
          missionTrackerHtml = `
          <div class="hud-mission-tracker is-empty">
            <span class="hud-mission-empty-txt">🎯 きょうの ミッションを えらんでみよう！</span>
            <div class="hud-mission-actions">
              <button class="hud-mission-btn" id="btn-hud-mission-detail" type="button">ミッション一覧</button>
              <button class="hud-mission-btn is-soft" id="btn-hud-mode-free" type="button">🧭 じゆうへ</button>
            </div>
          </div>
        `;
        }
      }
      this.hudEl.innerHTML = furiHtml(`
      <div class="hud-left-col">
        <div class="hud-top-left">
          <div class="hud-avatar" style="border-color:${ch.color}; background:${ch.bgTint}">
            <img src="${ch.facePath}" alt="${ch.name}" />
          </div>
          <div class="hud-info">
            <div class="hud-area-row">
              <button class="hud-env-pill" id="btn-cycle-season" type="button" title="きせつをかえる">${seasonInfo.icon} ${seasonInfo.label}</button>
              <button class="hud-env-pill" id="btn-toggle-weather" type="button" title="てんきをかえる">${weatherInfo.icon} ${weatherInfo.label}</button>
              <button class="hud-env-pill" id="btn-cycle-time" type="button" title="じかんをかえる">${timeIcon} ${timeLabel}</button>
              <span class="hud-area-name">${AREA_ICONS[currentArea2]} ${area.name}</span>
            </div>
            <div class="hud-char-row">
              <span class="hud-char-name" style="color:${ch.color}">${ch.name}</span>
              <span class="hud-dot">•</span>
              <span class="hud-progress">発見 <strong>${found}</strong> / ${total}</span>
              <button class="hud-rank-pill" id="btn-hud-report" type="button" title="成績表と生活めいじんランクをみる">
                ${rankInfo.current.icon} ランク${rankInfo.current.grade} ・ ${titleInfo.current.icon} ${titleInfo.current.name}
              </button>
            </div>
          </div>
        </div>
        ${missionTrackerHtml}
      </div>
      <div class="hud-top-right">
        <button class="hud-btn ${save2.playMode === "mission" ? "is-mode-active" : ""}" data-open="missions" type="button" title="きょうのミッション・モード切替">
          <span class="hud-btn-ico">🎯</span><span>ミッション</span>
        </button>
        <button class="hud-btn" data-open="observation_list" type="button" title="いきもの・しぜん かんさつ日記">
          <span class="hud-btn-ico">🎨</span><span>かんさつ</span>
        </button>
        <button class="hud-btn" data-open="switch" type="button" title="キャラクター交代 (M)">
          <span class="hud-btn-ico">👥</span><span>交代</span>
        </button>
        <button class="hud-btn" data-open="encyclopedia" type="button" title="図鑑を見る">
          <span class="hud-btn-ico">📖</span><span>図鑑</span>
        </button>
        <button class="hud-btn" data-open="journal" type="button" title="冒険日誌と成績表">
          <span class="hud-btn-ico">📓</span><span>日誌</span>
        </button>
        <button class="hud-btn" data-open="map" type="button" title="まちのマップ (T)">
          <span class="hud-btn-ico">🗺️</span><span>マップ</span>
        </button>
        <button
          class="hud-btn hud-audio-btn ${save2.audioEnabled ? "is-on" : "is-off"}"
          id="btn-toggle-audio"
          type="button"
          aria-label="おとの オン・オフ 切替"
          aria-pressed="${save2.audioEnabled ? "true" : "false"}"
          title="おと（環境音・効果音）の オン・オフ"
        >
          <span class="hud-btn-ico">${save2.audioEnabled ? "🔊" : "🔇"}</span><span>${save2.audioEnabled ? "おと オン" : "おと オフ"}</span>
        </button>
      </div>
    `);
      this.hudEl.querySelectorAll("[data-open]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.callbacks.onOpenModal(btn.dataset.open);
        });
      });
      document.getElementById("btn-hud-report")?.addEventListener("click", () => {
        this.callbacks.onOpenModal("report");
      });
      document.getElementById("btn-hud-mission-detail")?.addEventListener("click", () => {
        this.callbacks.onOpenModal("missions");
      });
      document.getElementById("btn-hud-mode-free")?.addEventListener("click", () => {
        this.callbacks.onSwitchPlayMode("free");
      });
      document.getElementById("btn-cycle-season")?.addEventListener("click", () => {
        this.callbacks.onCycleSeason();
      });
      document.getElementById("btn-toggle-weather")?.addEventListener("click", () => {
        this.callbacks.onToggleWeather();
      });
      document.getElementById("btn-cycle-time")?.addEventListener("click", () => {
        this.callbacks.onCycleTime();
      });
      document.getElementById("btn-toggle-audio")?.addEventListener("click", () => {
        this.callbacks.onToggleAudio();
      });
    }
    showAreaBanner(areaId) {
      const area = AREAS[areaId];
      this.areaBannerEl.innerHTML = furiHtml(`
      <span class="area-banner-title">${area.name}</span>
      <span class="area-banner-sub">${area.subtitle}</span>
    `);
      this.areaBannerEl.classList.add("is-visible");
      this.bannerTimer = 2.6;
    }
    tickBanner(dt) {
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) {
          this.areaBannerEl.classList.remove("is-visible");
        }
      }
    }
    lastPromptKey = "";
    updateContextPrompt(nearby, modal2, activeScreen) {
      const key = activeScreen !== "playing" || modal2 !== "none" || !nearby ? "hidden" : nearby.kind === "discovery" ? `disc:${nearby.discovery.id}:${nearby.isNew}` : nearby.kind === "townsperson" ? `tp:${nearby.townsperson.id}` : nearby.kind === "portal" ? `portal:${nearby.portal.id}` : `npc:${nearby.characterId}`;
      if (key === this.lastPromptKey) return;
      this.lastPromptKey = key;
      if (key === "hidden" || !nearby) {
        this.promptEl.classList.add("is-hidden");
        return;
      }
      if (nearby.kind === "portal") {
        const p = nearby.portal;
        const ico = p.toMap === "home_inside" ? "🏠" : p.toMap === "school_inside" ? "🏫" : "🚪";
        this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            <span class="prompt-new">${ico} ${p.sublabel}</span>
            <div class="prompt-title">${p.label}</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">${p.actionLabel}</button>
        </div>
      `);
      } else if (nearby.kind === "discovery") {
        const d = nearby.discovery;
        const mgMeta = d.minigameId ? MINIGAME_MAP[d.minigameId] : null;
        const badge = mgMeta ? mgMeta.kind === "job" ? '<span class="prompt-new">🧑‍🚒 おしごと体験あり！</span>' : '<span class="prompt-new">🎮 くらし体験あり！</span>' : nearby.isNew ? '<span class="prompt-new">？ 新しい発見</span>' : '<span class="prompt-done">✓ 発見ずみ</span>';
        this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            ${badge}
            <div class="prompt-title">${d.name}</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">しらべる</button>
        </div>
      `);
      } else if (nearby.kind === "townsperson") {
        const tp = nearby.townsperson;
        const mg = tp.opensMinigame ? MINIGAME_MAP[tp.opensMinigame] : null;
        const actionLabel = mg ? mg.kind === "job" ? "おしごと体験" : "体験する" : tp.opensBakery ? "お買い物" : "はなす";
        const titleText = mg ? `${mg.icon} ${mg.title}` : tp.opensBakery ? "パン屋さんでお買い物！" : `${tp.name} と はなす`;
        this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            <span class="prompt-npc">${tp.role}</span>
            <div class="prompt-title">${titleText}</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">${actionLabel}</button>
        </div>
      `);
      } else {
        const ch = CHARACTERS[nearby.characterId];
        this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            <span class="prompt-npc">${ch.specialtyTheme}のナビ</span>
            <div class="prompt-title">${ch.name} と はなす</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">はなす</button>
        </div>
      `);
      }
      this.promptEl.classList.remove("is-hidden");
      document.getElementById("btn-context-action")?.addEventListener("click", () => {
        this.callbacks.onAction();
      });
    }
    openSwitchModal(save2) {
      this.clearActiveDiagram();
      const { period } = getTimePeriod(save2.timeMinutes);
      const cards = CHARACTER_ORDER.map((id) => {
        const ch = CHARACTERS[id];
        const isActive = id === save2.activeCharacter;
        const spot = ch.spots[period];
        const spotArea = AREAS[spot.area].name;
        return `
        <button class="switch-card ${isActive ? "is-active" : ""}" data-pick-char="${id}" type="button">
          <div class="switch-card-top">
            <div class="switch-avatar" style="background:${ch.bgTint}; border-color:${ch.color}">
              <img src="${ch.imagePath}" alt="${ch.name}" />
            </div>
            <div class="switch-meta">
              <div class="switch-name-row">
                <span class="switch-initial" style="background:${ch.color}">${ch.shortName}</span>
                <span class="switch-name">${ch.name}</span>
              </div>
              <div class="switch-trait">${ch.specialtyTheme}</div>
              <div class="switch-status ${isActive ? "status-active" : ""}">
                ${isActive ? "★ 探検中" : `町にいる（${spotArea}）`}
              </div>
            </div>
          </div>
          <div class="switch-intro">${ch.specialty}</div>
        </button>
      `;
      }).join("");
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>だれと探検する？</h2>
            <p class="modal-sub">いつでも すきな ナビに 交代できるよ！ だれを えらんでも すべての 体験が できて、得意分野の アドバイスが もらえるよ。</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="switch-grid">${cards}</div>
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      this.modalEl.querySelectorAll("[data-pick-char]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const picked = btn.dataset.pickChar;
          this.callbacks.onSelectCharacter(picked);
        });
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => {
        this.callbacks.onCloseModal();
      });
    }
    openDiscoveryModal(discovery, activeChar, isNew, quizCleared = false, celebration, hasObservation = false) {
      this.clearActiveDiagram();
      const ch = CHARACTERS[activeChar];
      const catLabel = CATEGORY_LABELS[discovery.category];
      const catIcon = CATEGORY_ICONS[discovery.category];
      const domain = getDiscoveryDomain(discovery);
      const domainBadge = `<span class="domain-chip">${DOMAIN_ICONS[domain]} ${DOMAIN_LABELS[domain]}</span>`;
      const areaName = AREAS[discovery.area].name;
      const hasQuiz = Boolean(QUIZ_MAP[discovery.id]);
      const mgMeta = discovery.minigameId ? MINIGAME_MAP[discovery.minigameId] : null;
      const isSpecialty = ch.specialtyDomains.includes(domain);
      const canObserve = isNatureObservable(discovery);
      const celebrationHtml = celebration?.newTitle || celebration?.newRank ? `
          <div class="discovery-celebration-box">
            ${celebration.newTitle ? `<div class="discovery-celebration-line">${celebration.newTitle.icon} <strong>あたらしい称号「${celebration.newTitle.name}」</strong>を 獲得したよ！</div>` : ""}
            ${celebration.newRank ? `<div class="discovery-celebration-line">${celebration.newRank.icon} <strong>生活めいじんランク${celebration.newRank.grade}「${celebration.newRank.name}」</strong>に アップ！</div>` : ""}
          </div>
        ` : "";
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner ${isNew ? "is-new" : ""}">
          <span>${isNew ? "✨ あたらしい発見！ 発見ノートに とうろくされたよ" : "📖 もういちど かんさつしてみよう"}</span>
        </div>
        ${celebrationHtml}
        <div class="discovery-header">
          <div class="discovery-badge-chip">${catIcon} ${catLabel} ・ ${areaName}${domainBadge}</div>
          <h2>${discovery.name}${quizCleared ? '<span class="quiz-cleared-pill">⭐ クイズクリア！</span>' : ""}${hasObservation ? '<span class="obs-done-pill">🎨 スケッチあり</span>' : ""}</h2>
        </div>
        <p class="discovery-summary">${discovery.summary}</p>
        <div class="discovery-trivia-box">
          <div class="trivia-label">💡 もっと しりたい！ 暮らしの知恵</div>
          <p>${discovery.trivia}</p>
        </div>
        ${discovery.diagramId ? '<div id="discovery-diagram-slot"></div>' : ""}
        ${isSpecialty ? `<div class="specialty-banner"><strong>✨ ${ch.name}の 得意分野（${ch.specialtyTheme}）アドバイス：</strong>${ch.specialtyTip}</div>` : ""}
        <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
          <img src="${ch.facePath}" alt="${ch.name}" />
          <div>
            <div class="comment-speaker" style="color:${ch.color}">${ch.name}のひとこと</div>
            <p>「${discovery.comments[activeChar]}」</p>
          </div>
        </div>
        <div class="discovery-footer-actions">
          ${mgMeta ? `<button class="btn-minigame-cta" id="btn-launch-mg" type="button">${mgMeta.icon} ${mgMeta.kind === "job" ? "おしごと体験へ！" : `${mgMeta.title}を体験！`}</button>` : ""}
          ${canObserve ? `<button class="btn-obs-cta" id="btn-open-obs-sketch" type="button">${hasObservation ? "🎨 かんさつ日記を みる・かく" : "🎨 かんさつ日記（スケッチ）"}</button>` : ""}
          ${hasQuiz ? `<button class="btn-quiz-cta" id="btn-start-quiz" type="button">${quizCleared ? "⭐ クイズに もういちど ちょうせん" : "💡 生活クイズに ちょうせん！"}</button>` : ""}
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      if (discovery.diagramId) {
        const slot = document.getElementById("discovery-diagram-slot");
        if (slot) {
          this.activeDiagramCleanup = mountMechanismDiagram(slot, discovery.diagramId);
        }
      }
      document.getElementById("btn-launch-mg")?.addEventListener("click", () => {
        if (discovery.minigameId) this.callbacks.onOpenMinigame(discovery.minigameId);
      });
      document.getElementById("btn-open-obs-sketch")?.addEventListener("click", () => {
        this.callbacks.onOpenObservationEditor({ discovery });
      });
      document.getElementById("btn-start-quiz")?.addEventListener("click", () => {
        this.callbacks.onStartQuiz(discovery.id, "none");
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => {
        this.callbacks.onCloseModal();
      });
    }
    openQuizModal(discovery, quiz, activeChar, alreadyCleared, returnTo) {
      this.clearActiveDiagram();
      const ch = CHARACTERS[activeChar];
      const catIcon = CATEGORY_ICONS[discovery.category];
      const areaName = AREAS[discovery.area].name;
      const diagramId = quiz.diagramId ?? discovery.diagramId;
      let hash = 0;
      for (let i = 0; i < discovery.id.length; i++) {
        hash = hash * 31 + discovery.id.charCodeAt(i) >>> 0;
      }
      const offset = hash % 3;
      const order = [0, 1, 2].map((i) => (i + offset) % 3);
      const displayChoices = order.map((origIdx) => ({
        text: quiz.choices[origIdx],
        isCorrect: origIdx === quiz.correctIndex,
        wrongReason: quiz.wrongReasons?.[origIdx] ?? ""
      }));
      const nums = ["①", "②", "③"];
      const choicesHtml = displayChoices.map(
        (c, idx) => `
          <button class="quiz-choice-btn" data-choice-idx="${idx}" data-correct="${c.isCorrect ? "1" : "0"}" type="button">
            <span class="quiz-choice-num">${nums[idx]}</span>
            <span>${c.text}</span>
          </button>
        `
      ).join("");
      const backLabel = returnTo === "encyclopedia" ? "発見ノートに もどる" : returnTo === "report" ? "成績表に もどる" : "とじる";
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-discovery">
        <div class="quiz-banner">
          <span>💡 生活の知恵クイズ ・ ${catIcon} ${discovery.name}（${areaName}）</span>
        </div>
        <div class="quiz-question-box">
          <div class="quiz-q-label">${alreadyCleared ? "⭐ クリアずみ！ もういっかい かんがえてみよう" : "もんだい（なんどでも ちょうせん できるよ！）"}</div>
          <p class="quiz-question-text">${quiz.question}</p>
        </div>
        <div class="quiz-choices" id="quiz-choices">${choicesHtml}</div>
        <div class="quiz-feedback is-hidden" id="quiz-feedback"></div>
        <div id="quiz-diagram-slot" class="is-hidden"></div>
        <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
          <img src="${ch.facePath}" alt="${ch.name}" />
          <div>
            <div class="comment-speaker" style="color:${ch.color}">${ch.name}のおうえん</div>
            <p id="quiz-cheer-text">「まちや おうちの 場面を おもいうかべて、これだ！と おもう こたえを えらんでね！」</p>
          </div>
        </div>
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-quiz-back" type="button">
            ${backLabel}
          </button>
        </div>
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      let solved = false;
      const feedbackEl = document.getElementById("quiz-feedback");
      const cheerEl = document.getElementById("quiz-cheer-text");
      const backBtn = document.getElementById("btn-quiz-back");
      const diagramSlot = document.getElementById("quiz-diagram-slot");
      this.modalEl.querySelectorAll("[data-choice-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (solved) return;
          const idx = Number(btn.dataset.choiceIdx);
          const choice = displayChoices[idx];
          if (choice.isCorrect) {
            solved = true;
            btn.classList.add("is-correct");
            this.modalEl.querySelectorAll("[data-choice-idx]").forEach((b) => {
              b.disabled = true;
            });
            feedbackEl.className = "quiz-feedback is-correct";
            feedbackEl.innerHTML = furiHtml(`
            <div class="quiz-feedback-title">🎉 せいかい！ なるほど発見！</div>
            <div>${quiz.explanation}</div>
          `);
            if (diagramId && diagramSlot) {
              diagramSlot.classList.remove("is-hidden");
              this.clearActiveDiagram();
              this.activeDiagramCleanup = mountMechanismDiagram(diagramSlot, diagramId);
            }
            cheerEl.innerHTML = furiHtml("「やったね！ 毎日の 暮らしに やくだつ 知恵が またひとつ ふえたよ！」");
            backBtn.className = "btn-primary-cta";
            backBtn.innerHTML = furiHtml(
              returnTo === "encyclopedia" ? "発見ノートに もどる" : returnTo === "report" ? "成績表に もどる" : "探検にもどる"
            );
            this.callbacks.onQuizCleared(discovery.id);
          } else {
            btn.classList.add("is-wrong");
            btn.disabled = true;
            const reasonHtml = choice.wrongReason ? choice.wrongReason : "なるほど、そう おもうことも あるよね！ もういちど 場面を おもいうかべて、のこりの こたえから えらんでみよう！";
            feedbackEl.className = "quiz-feedback is-wrong";
            feedbackEl.innerHTML = furiHtml(`
            <div class="quiz-feedback-title">💡 なるほど、もういちど かんがえてみよう！</div>
            <div>${reasonHtml}</div>
          `);
            cheerEl.innerHTML = furiHtml("「まちがえても だいじょうぶ！ 理由が わかると つぎは もっと バッチリ わかるよ！」");
            this.callbacks.onQuizWrong();
          }
        });
      });
      backBtn.addEventListener("click", () => {
        if (returnTo === "encyclopedia") {
          this.callbacks.onOpenModal("encyclopedia");
        } else if (returnTo === "report") {
          this.callbacks.onOpenModal("report");
        } else {
          this.callbacks.onCloseModal();
        }
      });
    }
    renderReportCardHtml(save2, returnTo) {
      const data = buildReportCardData(save2);
      const { titleProgress: tp, rankProgress: rp, summary: s } = data;
      const rankLadderHtml = MEIJIN_RANKS.map((r) => {
        const reached = rp.points >= r.minPoints;
        const isCur = rp.current.level === r.level;
        return `
        <div class="report-ladder-chip ${reached ? "is-reached" : "is-locked"} ${isCur ? "is-current" : ""}" title="${r.name}（${r.minPoints}pt〜）">
          <span class="ladder-grade">${r.icon} ${r.grade}</span>
          <span class="ladder-pt">${r.minPoints}pt</span>
        </div>
      `;
      }).join("");
      const titleMilestonesHtml = DISCOVERY_TITLES.map((t) => {
        const earned = tp.foundCount >= t.minCount;
        const isCur = tp.current.id === t.id;
        return `
        <div class="report-milestone-chip ${earned ? "is-earned" : "is-locked"} ${isCur ? "is-current" : ""}">
          <span class="ms-icon">${earned ? t.icon : "🔒"}</span>
          <div class="ms-body">
            <div class="ms-name">${t.name}</div>
            <div class="ms-req">${t.minCount}こ〜${earned ? " ✓獲得ずみ" : `（あと ${t.minCount - tp.foundCount}こ）`}</div>
          </div>
        </div>
      `;
      }).join("");
      const catRowsHtml = data.categoryRows.map(
        (c) => `
          <div class="report-cat-row">
            <div class="report-cat-head">
              <span class="report-cat-title">${c.icon} ${c.label}</span>
              <span class="report-stamp tone-${c.stampTone}">${c.stampText}</span>
            </div>
            <div class="report-cat-metrics">
              <div class="report-metric">
                <div class="report-metric-top">
                  <span>🔍 発見</span>
                  <strong>${c.found} / ${c.total}（${c.foundPct}%）</strong>
                </div>
                <div class="report-bar-track"><div class="report-bar-fill fill-disc" style="width:${c.foundPct}%"></div></div>
              </div>
              <div class="report-metric">
                <div class="report-metric-top">
                  <span>💡 生活クイズ</span>
                  <strong>${c.quizCleared} / ${c.quizTotal}（${c.quizPct}%）</strong>
                </div>
                <div class="report-bar-track"><div class="report-bar-fill fill-quiz" style="width:${c.quizPct}%"></div></div>
              </div>
            </div>
          </div>
        `
      ).join("");
      const domainRowsHtml = data.domainRows.map(
        (d) => `
          <div class="report-domain-card">
            <div class="report-domain-head">
              <span class="report-domain-name">${d.icon} ${d.label}</span>
              <span class="report-stamp-mini tone-${d.stampTone}">${d.overallPct}%</span>
            </div>
            <div class="report-bar-track"><div class="report-bar-fill fill-domain" style="width:${d.overallPct}%"></div></div>
            <div class="report-domain-counts">
              <span>🔍 発見 ${d.found}/${d.discTotal}</span>
              <span>💡 クイズ ${d.quizTotal > 0 ? `${d.quizCleared}/${d.quizTotal}` : "—"}</span>
              <span>🎮 体験 ${d.mgTotal > 0 ? `${d.mgCleared}/${d.mgTotal}` : "—"}</span>
            </div>
          </div>
        `
      ).join("");
      const clearedQuizHtml = data.clearedQuizItems.length === 0 ? '<p class="journal-empty">まだ クリアした クイズは ありません。町の発見を しらべて「💡 生活クイズ」に ちょうせんしてみよう！</p>' : `
          <div class="report-quiz-grid">
            ${data.clearedQuizItems.slice(0, 24).map(
        (item) => `
                  <div class="report-quiz-chip">
                    <div class="report-quiz-top">
                      <span>${item.categoryIcon} <strong>${item.discovery.name}</strong></span>
                      <button class="report-mini-btn" data-report-quiz="${item.discovery.id}" data-return-to="${returnTo}" type="button">もういちど</button>
                    </div>
                    <div class="report-quiz-sub">${item.areaName} ・ ${item.categoryLabel}</div>
                    <div class="report-quiz-exp">${item.quiz.explanation}</div>
                  </div>
                `
      ).join("")}
          </div>
          ${data.clearedQuizItems.length > 24 ? `<p class="report-more-note">ほかにも ${data.clearedQuizItems.length - 24}もんの クイズを クリアしているよ！（発見ノートで ぜんぶ みられるよ）</p>` : ""}
        `;
      const mgRecordsHtml = data.minigameItems.map(
        (m) => `
          <div class="report-mg-chip ${m.cleared ? "is-done" : ""}">
            <div class="report-mg-top">
              <span>${m.icon} <strong>${m.title}</strong></span>
              <button class="report-mini-btn" data-launch-mg="${m.id}" type="button">${m.cleared ? `${m.count}回・もう1回` : "やってみる"}</button>
            </div>
            <div class="report-mg-sub">${m.kind === "job" ? "🧑‍🚒 お仕事体験" : "🎮 くらし体験"} ・ ${DOMAIN_LABELS[m.domain]}</div>
            ${m.cleared ? `<div class="report-mg-note">📝 ${m.note}</div>` : '<div class="report-mg-note is-muted">まだ 体験していません</div>'}
          </div>
        `
      ).join("");
      return `
      <div class="report-root">
        <div class="report-hero-grid">
          <div class="report-hero-card is-rank">
            <div class="report-hero-eyebrow">🏆 生活めいじんランク</div>
            <div class="report-hero-main">
              <div class="report-big-badge" style="background:${rp.current.bgColor}; color:${rp.current.color}; border-color:${rp.current.color}">
                <span class="report-big-ico">${rp.current.icon}</span>
                <span class="report-big-grade">ランク ${rp.current.grade}</span>
              </div>
              <div class="report-hero-meta">
                <div class="report-hero-name">${rp.current.name}</div>
                <div class="report-hero-pts">めいじんポイント: <strong>${rp.points}</strong> / ${rp.maxPoints} pt（${rp.ratePct}%）</div>
              </div>
            </div>
            <div class="report-pt-breakdown">
              <span>🔍 発見 ${rp.discoveredPts}pt</span>
              <span>💡 クイズ ${rp.quizPts}pt</span>
              <span>🎮 体験 ${rp.minigamePts}pt</span>
              <span>🎯 ミッション ${rp.missionPts}pt</span>
              <span>🎨 かんさつ ${rp.observationPts}pt</span>
            </div>
            <div class="report-bar-track is-tall"><div class="report-bar-fill fill-rank" style="width:${rp.progressPct}%"></div></div>
            <div class="report-next-hint">
              ${rp.next ? `つぎの「${rp.next.icon} ランク${rp.next.grade} ${rp.next.name}」まで あと <strong>${rp.pointsToNext}</strong> pt！` : "🎉 さいこうランク「きわめし生活大めいじん」たっせい！"}
            </div>
            <div class="report-ladder">${rankLadderHtml}</div>
          </div>

          <div class="report-hero-card is-title">
            <div class="report-hero-eyebrow">🎖️ 発見の 称号（しょうごう）</div>
            <div class="report-hero-main">
              <div class="report-big-badge" style="background:${tp.current.bgColor}; color:${tp.current.color}; border-color:${tp.current.color}">
                <span class="report-big-ico">${tp.current.icon}</span>
                <span class="report-big-grade">${tp.foundCount}こ</span>
              </div>
              <div class="report-hero-meta">
                <div class="report-hero-name">${tp.current.name}</div>
                <div class="report-hero-pts">発見した数: <strong>${tp.foundCount}</strong> / ${tp.totalCount} こ</div>
              </div>
            </div>
            <p class="report-hero-msg">${tp.current.message}</p>
            <div class="report-bar-track is-tall"><div class="report-bar-fill fill-title" style="width:${tp.progressPct}%"></div></div>
            <div class="report-next-hint">
              ${tp.next ? `つぎの 称号「${tp.next.icon} ${tp.next.name}（${tp.next.minCount}こ）」まで あと <strong>${tp.remaining}</strong> こ！` : tp.isAllComplete ? "👑 全224この 発見を 完全制覇したよ！" : `🎉 さいこう 称号「${tp.current.name}」を かくとく！（全制覇まであと ${tp.totalCount - tp.foundCount}こ）`}
            </div>
          </div>
        </div>

        <div class="report-section">
          <div class="report-section-title">🎖️ 発見個数でもらえる 称号リスト（全7だんかい）</div>
          <div class="report-milestone-grid">${titleMilestonesHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">📈 これまでの たんけん・生活のきろく</div>
          <div class="report-stats-grid">
            <div class="report-stat-box">
              <div class="stat-label">🔍 発見した数</div>
              <div class="stat-val"><strong>${s.discoveredCount}</strong> / ${s.totalDiscoveries}</div>
              <div class="stat-sub">達成率 ${Math.round(s.discoveredCount / Math.max(1, s.totalDiscoveries) * 100)}%</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">💡 生活科クイズ</div>
              <div class="stat-val"><strong>${s.clearedQuizCount}</strong> / ${s.totalQuizzes}</div>
              <div class="stat-sub">生活の不思議: ${s.wondersQuizCleared}/${s.wondersQuizTotal}もん</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">🎮 くらし・お仕事体験</div>
              <div class="stat-val"><strong>${s.completedLifeCount + s.completedJobCount}</strong> / ${s.totalLifeGames + s.totalJobGames}</div>
              <div class="stat-sub">くらし ${s.completedLifeCount}/${s.totalLifeGames} ・ お仕事 ${s.completedJobCount}/${s.totalJobGames}（合計 ${s.totalMinigamePlays}かい）</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">🎯 ミッション＆🎨 かんさつ</div>
              <div class="stat-val"><strong>${s.clearedMissionCount}</strong> / ${s.totalMissions} ミッション</div>
              <div class="stat-sub">クリア合計 ${s.totalMissionClears}回 ・ かんさつ日記 ${s.observationCount}さつ</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">🗺️ まちと 仲間</div>
              <div class="stat-val"><strong>${s.visitedAreaCount}</strong> / ${s.totalAreas} エリア</div>
              <div class="stat-sub">ナビ ${s.talkedNpcCount}/${s.totalNpcs}にん ・ パン ${s.boughtBreadsCount}こ</div>
            </div>
          </div>
        </div>

        <div class="report-section">
          <div class="report-section-title">📊 図鑑カテゴリー別の 成績表（5分野）</div>
          <div class="report-cat-list">${catRowsHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">📚 生活科テーマ別の 成績表（10分野）</div>
          <div class="report-domain-grid">${domainRowsHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">🎮 くらし・お仕事体験の きろく（${s.completedLifeCount + s.completedJobCount} / ${s.totalLifeGames + s.totalJobGames}）</div>
          <div class="report-mg-grid">${mgRecordsHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">💡 クリアした 生活クイズの 振り返り（${s.clearedQuizCount} / ${s.totalQuizzes}）</div>
          ${clearedQuizHtml}
        </div>
      </div>
    `;
    }
    bindReportCardListeners() {
      this.modalEl.querySelectorAll("[data-report-quiz]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.reportQuiz;
          const ret = btn.dataset.returnTo || "report";
          this.callbacks.onStartQuiz(id, ret);
        });
      });
      this.modalEl.querySelectorAll("[data-launch-mg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.callbacks.onOpenMinigame(btn.dataset.launchMg);
        });
      });
    }
    openEncyclopediaModal(save2) {
      this.clearActiveDiagram();
      const categories = ["creatures", "plants", "equipment", "town", "wonders"];
      const lifeGames = MINIGAME_LIST.filter((m) => m.kind !== "job");
      const jobGames = MINIGAME_LIST.filter((m) => m.kind === "job");
      const completedLifeCount = lifeGames.filter((m) => Boolean(save2.completedMinigames?.[m.id])).length;
      const completedJobCount = jobGames.filter((m) => Boolean(save2.completedMinigames?.[m.id])).length;
      const completedMgCount = completedLifeCount + completedJobCount;
      const rankInfo = computeMeijinRank(save2);
      const tabsHtml = categories.map((cat) => {
        const total = DISCOVERIES.filter((d) => d.category === cat).length;
        const found = DISCOVERIES.filter((d) => d.category === cat && save2.discovered[d.id]).length;
        const active = cat === this.activeEncycloTab ? "is-active" : "";
        return `
            <button class="encyclo-tab ${active}" data-tab="${cat}" type="button">
              <span>${CATEGORY_ICONS[cat]} ${CATEGORY_LABELS[cat]}</span>
              <span class="tab-count">${found}/${total}</span>
            </button>
          `;
      }).join("") + `
        <button class="encyclo-tab ${this.activeEncycloTab === "experiences" ? "is-active" : ""}" data-tab="experiences" type="button">
          <span>🎮 くらし体験</span>
          <span class="tab-count">${completedLifeCount}/${lifeGames.length}</span>
        </button>
        <button class="encyclo-tab ${this.activeEncycloTab === "jobs" ? "is-active" : ""}" data-tab="jobs" type="button">
          <span>🧑‍🚒 お仕事体験</span>
          <span class="tab-count">${completedJobCount}/${jobGames.length}</span>
        </button>
        <button class="encyclo-tab ${this.activeEncycloTab === "report" ? "is-active" : ""}" data-tab="report" type="button">
          <span>📊 成績表・ランク</span>
          <span class="tab-count">ランク${rankInfo.current.grade}</span>
        </button>
      `;
      let filterHtml = "";
      let listHtml = "";
      if (this.activeEncycloTab === "report") {
        listHtml = this.renderReportCardHtml(save2, "encyclopedia");
      } else if (this.activeEncycloTab === "experiences" || this.activeEncycloTab === "jobs") {
        const pool = this.activeEncycloTab === "jobs" ? jobGames : lifeGames;
        listHtml = pool.map((m) => {
          const rec = save2.completedMinigames?.[m.id];
          return `
            <div class="mg-notebook-card ${rec ? "is-done" : ""}">
              <div class="encyclo-card-head">
                <span class="encyclo-icon">${m.icon}</span>
                <div class="encyclo-title-block">
                  <div class="encyclo-title">
                    ${m.title}
                    ${rec ? `<span class="quiz-cleared-pill">⭐ ${rec.count}回クリア！</span>` : ""}
                  </div>
                  <div class="encyclo-area">${DOMAIN_ICONS[m.domain]} ${DOMAIN_LABELS[m.domain]} ・ 場所: ${m.locationHint}</div>
                </div>
                <button class="encyclo-more-btn" data-launch-mg="${m.id}" type="button">
                  ${rec ? "もういちど遊ぶ" : "体験する"}
                </button>
              </div>
              <p class="encyclo-summary">${m.summary}</p>
              ${rec ? `<div class="encyclo-trivia"><strong>きろく：</strong>${rec.note}</div>` : ""}
            </div>
          `;
        }).join("");
      } else {
        const filterOpts = [
          { id: "all", label: "すべて" },
          { id: "found", label: "✓ 発見ずみ" },
          { id: "diagram", label: "🎬 動くしくみ図つき" },
          { id: "quiz", label: "💡 クイズあり" }
        ];
        filterHtml = `
        <div class="encyclo-filter-row">
          ${filterOpts.map(
          (f) => `<button class="encyclo-filter-pill ${this.activeEncycloFilter === f.id ? "is-active" : ""}" data-filter="${f.id}" type="button">${f.label}</button>`
        ).join("")}
        </div>
      `;
        const items = DISCOVERIES.filter((d) => {
          if (d.category !== this.activeEncycloTab) return false;
          if (this.activeEncycloFilter === "found") return Boolean(save2.discovered[d.id]);
          if (this.activeEncycloFilter === "diagram") return Boolean(d.diagramId);
          if (this.activeEncycloFilter === "quiz") return Boolean(QUIZ_MAP[d.id]);
          return true;
        });
        listHtml = items.length === 0 ? '<p class="journal-empty">この条件に あてはまる 項目は まだ ありません。ほかの フィルターや タブも みてみよう！</p>' : items.map((d) => {
          const rec = save2.discovered[d.id];
          const domain = getDiscoveryDomain(d);
          if (!rec) {
            const condHints = [];
            if (d.seasons?.length) condHints.push(d.seasons.map((s) => SEASON_META[s].label).join("・"));
            if (d.weathers?.length) condHints.push(d.weathers.map((w) => WEATHER_META[w].label).join("・"));
            const condTag = condHints.length > 0 ? `【${condHints.join(" / ")}限定】` : "";
            return `
                    <div class="encyclo-card is-locked">
                      <div class="encyclo-card-head">
                        <span class="encyclo-q">？</span>
                        <div>
                          <div class="encyclo-title">まだ みつかっていない 発見 ${condTag}</div>
                          <div class="encyclo-area">ヒント: ${AREAS[d.area].name}を あるいてみよう（${DOMAIN_LABELS[domain]}）</div>
                        </div>
                      </div>
                    </div>
                  `;
          }
          const finder = CHARACTERS[rec.discoveredBy];
          const expanded = this.expandedDiscoveryId === d.id;
          const quizCleared = Boolean(save2.clearedQuizzes[d.id]);
          const hasQuiz = Boolean(QUIZ_MAP[d.id]);
          const canObserve = isNatureObservable(d);
          const hasObs = Boolean(save2.observations?.[`obs_${d.id}`]);
          return `
                  <div class="encyclo-card is-found">
                    <div class="encyclo-card-head">
                      <span class="encyclo-icon">${CATEGORY_ICONS[d.category]}</span>
                      <div class="encyclo-title-block">
                        <div class="encyclo-title">
                          ${d.name}
                          <span class="domain-chip">${DOMAIN_ICONS[domain]} ${DOMAIN_LABELS[domain]}</span>
                          ${d.diagramId ? '<span class="quiz-cleared-pill">🎬 しくみ図</span>' : ""}
                          ${quizCleared ? '<span class="quiz-cleared-pill">⭐ クイズクリア！</span>' : ""}
                          ${hasObs ? '<span class="obs-done-pill">🎨 スケッチあり</span>' : ""}
                        </div>
                        <div class="encyclo-area">${AREAS[d.area].name} ・ ${finder.name}が 発見</div>
                      </div>
                      <button class="encyclo-more-btn" data-expand="${d.id}" type="button">
                        ${expanded ? "とじる" : "くわしく"}
                      </button>
                    </div>
                    <p class="encyclo-summary">${d.summary}</p>
                    ${expanded ? `
                          <div class="encyclo-detail">
                            <div class="encyclo-trivia"><strong>暮らしの知恵：</strong>${d.trivia}</div>
                            ${d.diagramId ? `<div id="encyclo-diagram-slot-${d.id}"></div>` : ""}
                            <div class="encyclo-comment" style="border-left-color:${CHARACTERS[save2.activeCharacter].color}">
                              <strong>${CHARACTERS[save2.activeCharacter].name}：</strong>「${d.comments[save2.activeCharacter]}」
                            </div>
                            ${hasQuiz || d.minigameId || canObserve ? `
                                  <div class="encyclo-quiz-row">
                                    ${d.minigameId ? `<button class="btn-encyclo-quiz" data-launch-mg="${d.minigameId}" type="button">${MINIGAME_MAP[d.minigameId].icon} ${MINIGAME_MAP[d.minigameId].kind === "job" ? "おしごと体験へ！" : "体験ミニゲームへ！"}</button>` : ""}
                                    ${canObserve ? `<button class="btn-encyclo-obs" data-obs-disc-id="${d.id}" type="button">${hasObs ? "🎨 かんさつ日記を みる・かく" : "🎨 かんさつ日記に かく"}</button>` : ""}
                                    ${hasQuiz ? `<button class="btn-encyclo-quiz" data-quiz-id="${d.id}" type="button">${quizCleared ? "⭐ クイズに もういちど ちょうせん" : "💡 生活クイズに ちょうせん！"}</button>` : ""}
                                  </div>
                                ` : ""}
                          </div>
                        ` : ""}
                  </div>
                `;
        }).join("");
      }
      const totalFound = Object.keys(save2.discovered).length;
      const totalQuizzesCleared = Object.keys(save2.clearedQuizzes).length;
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>📖 まちの発見ノート（${totalFound} / ${DISCOVERIES.length}）</h2>
            <p class="modal-sub">町の設備・生活の不思議・お仕事体験が 記録されるよ！ クイズ: ${totalQuizzesCleared}/${QUIZZES.length} ／ 体験: ${completedMgCount}/${MINIGAME_LIST.length}</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="encyclo-tabs">${tabsHtml}</div>
        ${filterHtml}
        <div class="encyclo-list">${listHtml}</div>
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      if (this.expandedDiscoveryId) {
        const expDisc = DISCOVERY_MAP[this.expandedDiscoveryId];
        if (expDisc?.diagramId) {
          const slot = document.getElementById(`encyclo-diagram-slot-${expDisc.id}`);
          if (slot) {
            this.activeDiagramCleanup = mountMechanismDiagram(slot, expDisc.diagramId);
          }
        }
      }
      this.modalEl.querySelectorAll("[data-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeEncycloTab = btn.dataset.tab;
          this.expandedDiscoveryId = null;
          this.openEncyclopediaModal(save2);
        });
      });
      this.modalEl.querySelectorAll("[data-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeEncycloFilter = btn.dataset.filter;
          this.expandedDiscoveryId = null;
          this.openEncyclopediaModal(save2);
        });
      });
      this.modalEl.querySelectorAll("[data-expand]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.expand;
          this.expandedDiscoveryId = this.expandedDiscoveryId === id ? null : id;
          this.openEncyclopediaModal(save2);
        });
      });
      this.modalEl.querySelectorAll("[data-obs-disc-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const disc = DISCOVERY_MAP[btn.dataset.obsDiscId];
          if (disc) this.callbacks.onOpenObservationEditor({ discovery: disc });
        });
      });
      this.modalEl.querySelectorAll("[data-quiz-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.quizId;
          this.callbacks.onStartQuiz(id, "encyclopedia");
        });
      });
      this.bindReportCardListeners();
      document.getElementById("btn-modal-close")?.addEventListener("click", () => {
        this.callbacks.onCloseModal();
      });
    }
    openJournalModal(save2, sketches = {}) {
      this.clearActiveDiagram();
      const earned = computeEarnedBadges(save2);
      const rankInfo = computeMeijinRank(save2);
      const titleInfo = getDiscoveryTitleProgress(Object.keys(save2.discovered).length);
      const clearedMissionCount = Object.keys(save2.completedMissions ?? {}).length;
      const obsCount = Object.keys(save2.observations ?? {}).length;
      const tabsHtml = `
      <div class="journal-tabs is-3col">
        <button class="journal-tab ${this.activeJournalTab === "journal" ? "is-active" : ""}" data-jtab="journal" type="button">
          📓 日誌とバッジ（${earned.size}/${BADGES.length}）
        </button>
        <button class="journal-tab ${this.activeJournalTab === "observation" ? "is-active" : ""}" data-jtab="observation" type="button">
          🎨 かんさつ日記（${obsCount}さつ）
        </button>
        <button class="journal-tab ${this.activeJournalTab === "report" ? "is-active" : ""}" data-jtab="report" type="button">
          📊 成績表・ランク（${rankInfo.current.grade}）
        </button>
      </div>
    `;
      let bodyHtml = "";
      if (this.activeJournalTab === "report") {
        bodyHtml = this.renderReportCardHtml(save2, "report");
      } else if (this.activeJournalTab === "observation") {
        bodyHtml = renderObservationListHtml(save2, sketches);
      } else {
        const badgesHtml = BADGES.map((b) => {
          const ok = earned.has(b.id);
          return `
          <div class="badge-card ${ok ? "is-earned" : "is-locked"}">
            <div class="badge-icon" style="${ok ? `background:${b.color}` : ""}">${ok ? b.icon : "🔒"}</div>
            <div>
              <div class="badge-name">${b.name}</div>
              <div class="badge-desc">${b.description}</div>
            </div>
          </div>
        `;
        }).join("");
        const entriesHtml = save2.journal.length === 0 ? '<p class="journal-empty">まだ きろくが ありません。町を あるいて 気になるものを しらべたり、お仕事体験に ちょうせんしよう！</p>' : save2.journal.slice(0, 20).map((e) => {
          const ch = CHARACTERS[e.characterId];
          return `
                  <div class="journal-row">
                    <span class="journal-time">${e.timeLabel}</span>
                    <span class="journal-char" style="background:${ch.color}">${ch.shortName}</span>
                    <div class="journal-body">
                      <div class="journal-title">${e.title}</div>
                      <div class="journal-detail">${e.detail}</div>
                    </div>
                  </div>
                `;
        }).join("");
        bodyHtml = `
        <div class="journal-rank-banner">
          <div class="journal-rank-info">
            <span class="journal-rank-pill">${rankInfo.current.icon} ランク${rankInfo.current.grade}「${rankInfo.current.name}」</span>
            <span class="journal-title-pill">${titleInfo.current.icon} 称号「${titleInfo.current.name}」</span>
            <span class="journal-title-pill">🎯 ミッション ${clearedMissionCount}/${MISSIONS.length}</span>
          </div>
          <button class="encyclo-more-btn" id="btn-jump-report" type="button">📊 成績表を くわしく見る</button>
        </div>
        <div class="journal-section-title">🏅 探検バッジ（${earned.size} / ${BADGES.length}）</div>
        <div class="badge-grid">${badgesHtml}</div>
        <div class="journal-section-title">📝 きょうの あしあと</div>
        <div class="journal-list">${entriesHtml}</div>
      `;
      }
      const visitedNames = save2.visitedAreas.map((a) => AREAS[a].name).join("・");
      const clearedQuizCount = Object.keys(save2.clearedQuizzes).length;
      const completedMgCount = Object.keys(save2.completedMinigames ?? {}).length;
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>${this.activeJournalTab === "report" ? "📊 成績表と 生活めいじんランク" : this.activeJournalTab === "observation" ? "🎨 いきもの・しぜん かんさつ日記" : "📓 冒険日誌とバッジ"}</h2>
            <p class="modal-sub">エリア: ${visitedNames} ／ 🎯 ミッション: ${clearedMissionCount}/${MISSIONS.length} ／ 💡 クイズ: ${clearedQuizCount}/${QUIZZES.length} ／ 🎮 体験: ${completedMgCount}/${MINIGAME_LIST.length}</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        ${tabsHtml}
        ${bodyHtml}
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      this.modalEl.querySelectorAll("[data-jtab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeJournalTab = btn.dataset.jtab;
          this.openJournalModal(save2, sketches);
        });
      });
      document.getElementById("btn-jump-report")?.addEventListener("click", () => {
        this.activeJournalTab = "report";
        this.openJournalModal(save2, sketches);
      });
      if (this.activeJournalTab === "report") {
        this.bindReportCardListeners();
      } else if (this.activeJournalTab === "observation") {
        bindObservationListListeners(this.modalEl, save2, {
          onOpenEditor: (target) => this.callbacks.onOpenObservationEditor(target),
          onDeleteEntry: (obsId) => this.callbacks.onDeleteObservation(obsId),
          onClose: () => this.callbacks.onCloseModal(),
          onPlayClick: () => this.callbacks.onPlayClick()
        });
      }
      document.getElementById("btn-modal-close")?.addEventListener("click", () => {
        this.callbacks.onCloseModal();
      });
    }
    openMissionsModal(save2) {
      this.clearActiveDiagram();
      const clearedCount = Object.keys(save2.completedMissions ?? {}).length;
      const totalClears = Object.values(save2.completedMissions ?? {}).reduce((a, r) => a + (r?.count ?? 0), 0);
      const activeDef = save2.activeMission ? MISSION_MAP[save2.activeMission.missionId] : void 0;
      const recommended = getTodaysRecommendedMissions(save2);
      const diffLabel = (d) => d === 1 ? "★ かんたん" : d === 2 ? "★★ ふつう" : "★★★ チャレンジ";
      const activeCardHtml = activeDef ? (() => {
        const sum = getMissionRemainingSummary(activeDef, save2);
        const stepsHtml = activeDef.steps.map((s) => {
          const cur = Math.min(s.targetCount, save2.activeMission?.stepCounts[s.id] ?? 0);
          const done = cur >= s.targetCount;
          return `
                <div class="mission-step-row ${done ? "is-done" : ""}">
                  <span class="mission-step-check">${done ? "✅" : "⬜"}</span>
                  <div class="mission-step-body">
                    <div class="mission-step-label">${s.label} <strong>(${cur}/${s.targetCount})</strong></div>
                    ${!done ? `<div class="mission-step-hint">💡 ヒント：${s.hint}</div>` : ""}
                  </div>
                </div>
              `;
        }).join("");
        return `
            <div class="mission-active-panel">
              <div class="mission-active-head">
                <div>
                  <span class="mission-active-eyebrow">🔥 いま ちょうせん中の ミッション（あと ${sum.remainingUnits}つ！）</span>
                  <h3>${activeDef.icon} ${activeDef.title}</h3>
                </div>
                <button class="mission-abandon-btn" id="btn-mission-abandon" type="button">いったん やめる</button>
              </div>
              <div class="mission-steps-list">${stepsHtml}</div>
            </div>
          `;
      })() : "";
      const recCardsHtml = recommended.map((m) => {
        const rec = save2.completedMissions?.[m.id];
        const cat = MISSION_CATEGORY_META[m.category];
        const isCurrent = save2.activeMission?.missionId === m.id;
        return `
          <div class="mission-rec-card ${isCurrent ? "is-current" : ""}">
            <div class="mission-card-top">
              <span class="mission-cat-pill" style="background:${cat.bgColor}; color:${cat.color}">${cat.icon} ${cat.label}</span>
              <span class="mission-diff-pill">${diffLabel(m.difficulty)}</span>
            </div>
            <div class="mission-card-title">${m.icon} ${m.title}</div>
            <p class="mission-card-desc">${m.description}</p>
            <div class="mission-card-foot">
              <span class="mission-reward">🪙 +${m.rewardCoins}ニコ ${rec ? `・ ⭐ ${rec.count}回クリア` : ""}</span>
              <button class="mission-go-btn" data-start-mission="${m.id}" type="button" ${isCurrent ? "disabled" : ""}>
                ${isCurrent ? "挑戦中" : "えらんで出発！"}
              </button>
            </div>
          </div>
        `;
      }).join("");
      const catTabsHtml = `
      <button class="encyclo-filter-pill ${this.activeMissionFilter === "all" ? "is-active" : ""}" data-mcat="all" type="button">すべて (${MISSIONS.length})</button>
      ${MISSION_CATEGORY_ORDER.map((c) => {
        const meta = MISSION_CATEGORY_META[c];
        return `<button class="encyclo-filter-pill ${this.activeMissionFilter === c ? "is-active" : ""}" data-mcat="${c}" type="button">${meta.icon} ${meta.label}</button>`;
      }).join("")}
    `;
      const statusTabsHtml = `
      <button class="mission-status-pill ${this.activeMissionStatus === "all" ? "is-active" : ""}" data-mstatus="all" type="button">ぜんぶ</button>
      <button class="mission-status-pill ${this.activeMissionStatus === "todo" ? "is-active" : ""}" data-mstatus="todo" type="button">まだクリアしてない</button>
      <button class="mission-status-pill ${this.activeMissionStatus === "done" ? "is-active" : ""}" data-mstatus="done" type="button">⭐ クリアずみ</button>
    `;
      const filteredMissions = MISSIONS.filter((m) => {
        if (this.activeMissionFilter !== "all" && m.category !== this.activeMissionFilter) return false;
        const done = Boolean(save2.completedMissions?.[m.id]);
        if (this.activeMissionStatus === "todo" && done) return false;
        if (this.activeMissionStatus === "done" && !done) return false;
        return true;
      });
      const listHtml = filteredMissions.length === 0 ? '<p class="journal-empty">あてはまる ミッションが ありません。ほかの フィルターも みてみてね！</p>' : filteredMissions.map((m) => {
        const rec = save2.completedMissions?.[m.id];
        const cat = MISSION_CATEGORY_META[m.category];
        const isCurrent = save2.activeMission?.missionId === m.id;
        const areaName = m.recommendedArea ? AREAS[m.recommendedArea]?.name : "まち全体";
        const stepsPreview = m.steps.map((s) => `<li>${s.label}</li>`).join("");
        return `
                <div class="mission-item-card ${rec ? "is-done" : ""} ${isCurrent ? "is-current" : ""}">
                  <div class="mission-item-head">
                    <div class="mission-item-badges">
                      <span class="mission-cat-pill" style="background:${cat.bgColor}; color:${cat.color}">${cat.icon} ${cat.label}</span>
                      <span class="mission-diff-pill">${diffLabel(m.difficulty)}</span>
                      <span class="mission-subj-pill">📘 ${m.subjectLabel}</span>
                      ${rec ? `<span class="quiz-cleared-pill">⭐ ${rec.count}回クリア</span>` : ""}
                    </div>
                    <button class="mission-go-btn" data-start-mission="${m.id}" type="button" ${isCurrent ? "disabled" : ""}>
                      ${isCurrent ? "ちょうせん中" : rec ? "もう1回ちょうせん" : "このミッションへ！"}
                    </button>
                  </div>
                  <div class="mission-item-title">${m.icon} ${m.title}</div>
                  <p class="mission-item-desc">${m.description}</p>
                  <ul class="mission-item-steps">${stepsPreview}</ul>
                  <div class="mission-item-meta">📍 おすすめ場所：${areaName}　／　🪙 ごほうび：+${m.rewardCoins}ニコ</div>
                </div>
              `;
      }).join("");
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>🎯 きょうの ミッション（クリア ${clearedCount} / ${MISSIONS.length}しゅるい ・ 合計${totalClears}回）</h2>
            <p class="modal-sub">小学生の 生活・安全・自然・社会につながる ミッションが いっぱい！ どの 発見も 図鑑と 共通で つみあがるよ。</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>

        <div class="mission-mode-switcher">
          <button class="mode-switch-pill ${save2.playMode === "free" ? "is-active" : ""}" id="btn-mode-free" type="button">
            🧭 じゆうに たんけんモード
          </button>
          <button class="mode-switch-pill ${save2.playMode === "mission" ? "is-active" : ""}" id="btn-mode-mission" type="button">
            🎯 きょうの ミッションモード
          </button>
        </div>

        ${activeCardHtml}

        <div class="mission-section-head">🌟 きょうの おすすめミッション（きせつ・てんきに合わせて 3つ）</div>
        <div class="mission-rec-grid">${recCardsHtml}</div>

        <div class="mission-section-head">📋 すべての ミッション一覧（${MISSIONS.length}しゅるい）</div>
        <div class="encyclo-filter-row">${catTabsHtml}</div>
        <div class="mission-status-row">${statusTabsHtml}</div>
        <div class="mission-list">${listHtml}</div>
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      document.getElementById("btn-mode-free")?.addEventListener("click", () => {
        this.callbacks.onSwitchPlayMode("free");
      });
      document.getElementById("btn-mode-mission")?.addEventListener("click", () => {
        this.callbacks.onSwitchPlayMode("mission");
      });
      document.getElementById("btn-mission-abandon")?.addEventListener("click", () => {
        this.callbacks.onAbandonMission();
      });
      this.modalEl.querySelectorAll("[data-start-mission]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.callbacks.onStartMission(btn.dataset.startMission);
        });
      });
      this.modalEl.querySelectorAll("[data-mcat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.callbacks.onPlayClick();
          this.activeMissionFilter = btn.dataset.mcat;
          this.openMissionsModal(save2);
        });
      });
      this.modalEl.querySelectorAll("[data-mstatus]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.callbacks.onPlayClick();
          this.activeMissionStatus = btn.dataset.mstatus;
          this.openMissionsModal(save2);
        });
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => {
        this.callbacks.onCloseModal();
      });
    }
    openObservationList(save2, sketches, savedTitle) {
      this.clearActiveDiagram();
      openObservationListModal(
        this.modalEl,
        save2,
        sketches,
        {
          onOpenEditor: (target) => this.callbacks.onOpenObservationEditor(target),
          onDeleteEntry: (obsId) => this.callbacks.onDeleteObservation(obsId),
          onClose: () => this.callbacks.onCloseModal(),
          onPlayClick: () => this.callbacks.onPlayClick()
        },
        savedTitle
      );
    }
    openObservationEditor(params, save2, existingSketchUrl) {
      this.clearActiveDiagram();
      openObservationEditorModal(this.modalEl, params, save2, existingSketchUrl, {
        onSave: (entry, sketchDataUrl) => this.callbacks.onSaveObservation(entry, sketchDataUrl),
        onBackToList: () => this.callbacks.onOpenModal("observation_list"),
        onClose: () => this.callbacks.onCloseModal(),
        onPlayClick: () => this.callbacks.onPlayClick()
      });
    }
    openMapModal(save2, currentArea2) {
      this.clearActiveDiagram();
      const { period, label: timeLabel, icon: timeIcon } = getTimePeriod(save2.timeMinutes);
      const seasonInfo = SEASON_META[save2.season];
      const weatherInfo = WEATHER_META[save2.weather];
      const cellsHtml = AREA_GRID.flat().map((areaId) => {
        const info = AREAS[areaId];
        const isCurrent = areaId === currentArea2;
        const visited = save2.visitedAreas.includes(areaId);
        const areaDiscoveries = DISCOVERIES.filter((d) => d.area === areaId);
        const foundCount = areaDiscoveries.filter((d) => Boolean(save2.discovered[d.id])).length;
        const navsHere = CHARACTER_ORDER.filter((charId) => {
          if (charId === save2.activeCharacter) return isCurrent;
          return CHARACTERS[charId].spots[period].area === areaId;
        });
        const navBadges = navsHere.map((charId) => {
          const ch = CHARACTERS[charId];
          const isPlayer = charId === save2.activeCharacter;
          return `<span class="map-nav-dot ${isPlayer ? "is-player" : ""}" style="background:${ch.color}" title="${ch.name}${isPlayer ? "（探検中）" : ""}">${ch.shortName}</span>`;
        }).join("");
        return `
          <div class="map-cell ${isCurrent ? "is-current" : ""} ${visited ? "" : "is-unvisited"}">
            <div class="map-cell-top">
              <span class="map-cell-name">${AREA_ICONS[areaId]} ${info.name}</span>
              ${isCurrent ? '<span class="map-cell-here">いまここ</span>' : ""}
            </div>
            <div class="map-cell-sub">${info.subtitle}</div>
            <div class="map-cell-foot">
              <span class="map-cell-count">発見 ${foundCount} / ${areaDiscoveries.length}</span>
              <div class="map-cell-navs">${navBadges}</div>
            </div>
          </div>
        `;
      }).join("");
      const schoolInfo = AREAS.school_inside;
      const schoolDiscoveries = DISCOVERIES.filter((d) => d.area === "school_inside");
      const schoolFound = schoolDiscoveries.filter((d) => Boolean(save2.discovered[d.id])).length;
      const inSchoolNow = currentArea2 === "school_inside";
      const visitedSchool = save2.visitedAreas.includes("school_inside");
      const homeInfo = AREAS.home_inside;
      const homeDiscoveries = DISCOVERIES.filter((d) => d.area === "home_inside");
      const homeFound = homeDiscoveries.filter((d) => Boolean(save2.discovered[d.id])).length;
      const inHomeNow = currentArea2 === "home_inside";
      const visitedHome = save2.visitedAreas.includes("home_inside");
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>まちの 全体マップ（${seasonInfo.icon}${seasonInfo.label} ・ ${weatherInfo.icon}${weatherInfo.label} ・ ${timeIcon}${timeLabel}）</h2>
            <p class="modal-sub">9つの町エリア＋「学校の中」＋「自分の家」！ おとずれた エリア: ${save2.visitedAreas.length} / 11</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="town-map-grid">${cellsHtml}</div>
        <div class="map-interior-row">
          <div class="map-cell ${inSchoolNow ? "is-current" : ""} ${visitedSchool ? "" : "is-unvisited"}">
            <div class="map-cell-top">
              <span class="map-cell-name">${AREA_ICONS.school_inside} ${schoolInfo.name}（学校探検）</span>
              ${inSchoolNow ? '<span class="map-cell-here">いまここ</span>' : '<span class="map-cell-count">学校の いりぐちから はいる</span>'}
            </div>
            <div class="map-cell-sub">${schoolInfo.subtitle}</div>
            <div class="map-cell-foot"><span class="map-cell-count">発見 ${schoolFound} / ${schoolDiscoveries.length}</span></div>
          </div>
          <div class="map-cell ${inHomeNow ? "is-current" : ""} ${visitedHome ? "" : "is-unvisited"}">
            <div class="map-cell-top">
              <span class="map-cell-name">${AREA_ICONS.home_inside} ${homeInfo.name}（くらし体験）</span>
              ${inHomeNow ? '<span class="map-cell-here">いまここ</span>' : '<span class="map-cell-count">住宅街の あかい家から はいる</span>'}
            </div>
            <div class="map-cell-sub">${homeInfo.subtitle}</div>
            <div class="map-cell-foot"><span class="map-cell-count">発見 ${homeFound} / ${homeDiscoveries.length}</span></div>
          </div>
        </div>
        <div class="map-legend">まるい アイコンは いまの じかんたいに いる ナビたち。がめん左上の バッジで きせつ・てんき・じかんを いつでも 変えられるよ！</div>
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      document.getElementById("btn-modal-close")?.addEventListener("click", () => {
        this.callbacks.onCloseModal();
      });
    }
    openBakeryModal(save2, lastReply) {
      this.clearActiveDiagram();
      const ch = CHARACTERS[save2.activeCharacter];
      const { period } = getTimePeriod(save2.timeMinutes);
      const defaultByTime = {
        morning: "「おはよう！ ちょうど 焼きたての パンが オーブンから 出たところだよ♪ すきな パンを えらんでね！」",
        afternoon: "「いらっしゃいませ！ お昼ごはんや おやつに ぴったりの パンが そろっているよ♪」",
        evening: "「こんばんは！ 夕方の パン屋さんへ ようこそ。あしたの 朝ごはんも えらんでいく？」"
      };
      const cardsHtml = BREAD_MENU.map((item) => {
        const canBuy = save2.nicoCoins >= item.price;
        return `
        <div class="bakery-card">
          <div class="bakery-card-head">
            <span class="bakery-item-name">${item.icon} ${item.name}</span>
            <span class="bakery-item-price">${item.price} ニコ</span>
          </div>
          <p class="bakery-item-desc">${item.description}</p>
          <button class="bakery-buy-btn" data-buy-bread="${item.id}" type="button" ${canBuy ? "" : "disabled"}>
            ${canBuy ? "これにする！" : "ニコが たりないよ"}
          </button>
        </div>
      `;
      }).join("");
      const bagSummary = save2.boughtBreads.length === 0 ? "まだ パンは かっていません。すきな パンを えらんでみてね！" : `👜 おかいものバッグ：${save2.boughtBreads.slice(-6).join("・")}（合計 ${save2.boughtBreads.length}こ）`;
      const replyText = lastReply ?? defaultByTime[period];
      this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>🥐 商店街の パン屋さん お買い物体験</h2>
            <p class="modal-sub">ゲームの中の「ニコ」で お買い物してみよう！ 商店街の おみせの くふうも まなべるよ。</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="bakery-wallet-bar">
          <span>🎫 もっている ニコ：<strong>${save2.nicoCoins} ニコ</strong></span>
          ${save2.nicoCoins < 180 ? '<button class="encyclo-more-btn" id="btn-refill-coins" type="button">✨ おてつだいで +300ニコ</button>' : "<span>※ ゲームの なかの お買い物ポイントです</span>"}
        </div>
        <div class="bakery-reply-box">
          <strong>👩‍🍳 パン屋さんの 店員さん：</strong>${replyText}
        </div>
        <div class="bakery-grid">${cardsHtml}</div>
        <div class="bakery-bag-row">${bagSummary}</div>
        <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
          <img src="${ch.facePath}" alt="${ch.name}" />
          <div>
            <div class="comment-speaker" style="color:${ch.color}">${ch.name}のひとこと</div>
            <p>「商店街の おみせどうしで 協力して パンを 作っているんだね！ とっても おいしそう！」</p>
          </div>
        </div>
      </div>
    `);
      this.modalEl.classList.remove("is-hidden");
      this.modalEl.querySelectorAll("[data-buy-bread]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.callbacks.onBuyBread(btn.dataset.buyBread);
        });
      });
      document.getElementById("btn-refill-coins")?.addEventListener("click", () => {
        this.callbacks.onRefillCoins();
      });
      document.getElementById("btn-modal-close")?.addEventListener("click", () => {
        this.callbacks.onCloseModal();
      });
    }
    closeModal() {
      this.clearActiveDiagram();
      this.modalEl.classList.add("is-hidden");
      this.modalEl.innerHTML = "";
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }
  };

  // src/main.ts
  var MOVE_SPEED = 236;
  var INTERACT_RANGE = 76;
  var canvas = document.getElementById("game-canvas");
  var ctx = canvas.getContext("2d");
  var townMap = buildTownMap();
  var schoolMap = buildSchoolMap();
  var homeMap = buildHomeMap();
  var ALL_PORTALS = [...PORTALS, ...HOME_PORTALS];
  var MAPS = {
    town: townMap,
    school_inside: schoolMap,
    home_inside: homeMap
  };
  var COLLIDERS = {
    town: buildPropColliders(townMap.props),
    school_inside: buildPropColliders(schoolMap.props),
    home_inside: buildPropColliders(homeMap.props)
  };
  var camera = new Camera();
  var audio = new SoundEngine();
  var pixelAssets = null;
  var propImages = loadPropImages();
  var charImages = {};
  for (const id of CHARACTER_ORDER) {
    const img = new Image();
    img.src = CHARACTERS[id].imagePath;
    charImages[id] = img;
  }
  var save = createDefaultSave();
  var sketchCache = {};
  var screen = "title";
  var modal = "none";
  var paused = false;
  var elapsedSec = 0;
  var playerFacing = "right";
  var playerMoving = false;
  var playerWalkPhase = 0;
  var playerVx = 0;
  var playerVy = 0;
  var currentArea = getAreaAtWorld(save.playerX, save.playerY);
  var speechBubble = null;
  var particles = [];
  var npcDialogueIndex = {
    riku: 0,
    sora: 0,
    kai: 0,
    saku: 0,
    tsuki: 0,
    nami: 0
  };
  var townspersonDialogueIndex = {};
  var pressedKeys = /* @__PURE__ */ new Set();
  function syncAudioEnvironment() {
    audio.setEnvironment({
      season: save.season,
      weather: save.weather,
      timeMinutes: save.timeMinutes,
      mapId: save.currentMap
    });
  }
  function getActiveMap() {
    return MAPS[save.currentMap];
  }
  function getActiveColliders() {
    return COLLIDERS[save.currentMap];
  }
  function resolveCurrentArea() {
    if (save.currentMap === "school_inside") return "school_inside";
    if (save.currentMap === "home_inside") return "home_inside";
    return getAreaAtWorld(save.playerX, save.playerY);
  }
  function syncCameraWorldSize() {
    const m = getActiveMap();
    camera.setWorldSize(m.cols * TILE_SIZE, m.rows * TILE_SIZE);
  }
  function spawnBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = Math.PI * 2 * i / count + Math.random() * 0.4;
      const speed = 40 + Math.random() * 75;
      particles.push({
        x,
        y: y - 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 25,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.75,
        color,
        size: 2.5 + Math.random() * 3
      });
    }
  }
  function getNpcPosition(id) {
    const { period } = getTimePeriod(save.timeMinutes);
    const spot = CHARACTERS[id].spots[period];
    return {
      x: spot.tx * TILE_SIZE + 24,
      y: spot.ty * TILE_SIZE + 24,
      area: spot.area
    };
  }
  var PROP_EXTRA_RANGE = {
    fountain: 122,
    bigtree: 98,
    acorn_tree: 98,
    ginkgo_tree: 98,
    maple_tree: 98,
    sakura_tree: 98,
    persimmon_tree: 98,
    swing: 98,
    bulletin: 96,
    town_map_board: 96,
    timetable_board: 96,
    book_kiosk: 96,
    bakery: 96,
    veggiestall: 98,
    recycling: 94,
    flowerbed: 92,
    sunflower_bed: 96,
    horizontal_bar: 96,
    bus_stop: 100,
    train_car: 118,
    building_police_box: 105,
    building_fire_station: 112,
    clock_tower: 105,
    hero_statue: 98,
    peace_bell: 98,
    welcome_arch_monument: 105,
    grand_piano: 105,
    blackboard: 96,
    bookshelf_tall: 96,
    dock: 90,
    shop_florist: 102,
    shop_cleaning: 102,
    shop_shoes: 102,
    shop_barber: 102,
    shop_pharmacy: 102,
    shop_clock: 102,
    shop_bikeshop: 102,
    shop_gas_station: 102,
    shop_auto_repair: 98,
    shop_wagashi: 102,
    shop_bento: 102,
    shop_coin_laundry: 102,
    shop_post_sorting: 102,
    shop_bank: 102,
    shop_petshop: 102,
    shop_repair: 98,
    shop_recycle: 98,
    library_sort_desk: 98,
    culture_shrine_torii: 98,
    culture_temple_bell: 98,
    culture_ambulance: 98,
    culture_patrol_car: 98,
    equip_guardrail: 96,
    equip_transformer: 94,
    equip_guide_map: 96,
    equip_rainwater_tank: 94
  };
  function findNearbyTarget() {
    let best = null;
    let bestDist = INTERACT_RANGE;
    for (const portal of ALL_PORTALS) {
      if (portal.fromMap !== save.currentMap) continue;
      const px3 = portal.tx * TILE_SIZE + 24;
      const py = portal.ty * TILE_SIZE + 24;
      const d = Math.hypot(px3 - save.playerX, py - save.playerY);
      const maxR = portal.range ?? INTERACT_RANGE;
      if (d <= maxR && d < bestDist) {
        bestDist = d;
        best = { kind: "portal", portal, dist: d };
      }
    }
    if (save.currentMap === "town") {
      for (const id of CHARACTER_ORDER) {
        if (id === save.activeCharacter) continue;
        const pos = getNpcPosition(id);
        const d = Math.hypot(pos.x - save.playerX, pos.y - save.playerY);
        if (d <= bestDist) {
          bestDist = d;
          best = { kind: "npc", characterId: id, dist: d };
        }
      }
    }
    for (const tp of TOWNSPEOPLE) {
      if ((tp.mapId ?? "town") !== save.currentMap) continue;
      const tx = tp.tx * TILE_SIZE + 24;
      const ty = tp.ty * TILE_SIZE + 24;
      const d = Math.hypot(tx - save.playerX, ty - save.playerY);
      if (d <= bestDist) {
        bestDist = d;
        best = { kind: "townsperson", townsperson: tp, dist: d };
      }
    }
    for (const disc of DISCOVERIES) {
      if ((disc.mapId ?? "town") !== save.currentMap) continue;
      if (!isDiscoveryActiveNow(disc, save.season, save.weather)) continue;
      const dx = disc.tx * TILE_SIZE + 24;
      const dy = disc.ty * TILE_SIZE + 24;
      const d = Math.hypot(dx - save.playerX, dy - save.playerY);
      const maxR = disc.range ?? PROP_EXTRA_RANGE[disc.propType] ?? INTERACT_RANGE;
      if (d <= maxR && (!best || d < bestDist + (maxR - INTERACT_RANGE) - 6)) {
        bestDist = d;
        best = {
          kind: "discovery",
          discovery: disc,
          dist: d,
          isNew: !save.discovered[disc.id]
        };
      }
    }
    return best;
  }
  function formatClockLabel(minutes) {
    const h = Math.floor(minutes / 60) % 24;
    const m = Math.floor(minutes % 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
  function pushJournal(kind, title, detail) {
    save.journal.unshift({
      kind,
      title,
      detail,
      characterId: save.activeCharacter,
      area: currentArea,
      timeLabel: formatClockLabel(save.timeMinutes)
    });
    if (save.journal.length > 50) save.journal.length = 50;
  }
  function transitionToMap(toMap, destTx, destTy) {
    if (save.currentMap === "town" && (toMap === "school_inside" || toMap === "home_inside")) {
      save.townX = save.playerX;
      save.townY = save.playerY;
    }
    save.currentMap = toMap;
    save.playerX = destTx * TILE_SIZE + 24;
    save.playerY = destTy * TILE_SIZE + 24;
    speechBubble = null;
    syncCameraWorldSize();
    camera.snapTo(save.playerX, save.playerY);
    const nextArea = resolveCurrentArea();
    currentArea = nextArea;
    if (!save.visitedAreas.includes(nextArea)) {
      save.visitedAreas.push(nextArea);
      pushJournal("area", `${AREAS[nextArea].name}へ！`, AREAS[nextArea].subtitle);
    }
    overlays.showAreaBanner(nextArea);
    overlays.updateHud(save, currentArea);
    spawnBurst(save.playerX, save.playerY, "#f59e0b", 16);
    syncAudioEnvironment();
    audio.playSwitch();
    void persistSaveData(save);
  }
  function openMinigame(id) {
    if (screen !== "playing") return;
    audio.playUiClick();
    modal = id;
    speechBubble = null;
    setTouchControls(false);
    overlays.openMinigame(id, save);
  }
  function handleMissionEvent(event) {
    if (save.playMode !== "mission" || !save.activeMission) return;
    const prevRank = computeMeijinRank(save).current;
    const res = applyMissionEvent(save, event);
    if (!res.updated) return;
    if (res.justCompleted && res.mission) {
      const m = res.mission;
      pushJournal("mission", `${m.icon} ミッション「${m.title}」クリア！`, `+${m.rewardCoins}ニコ かくとく！`);
      const nextRank = computeMeijinRank(save).current;
      const newRank = nextRank.level > prevRank.level ? nextRank : void 0;
      if (newRank) {
        pushJournal("rank", `${newRank.icon} ランク${newRank.grade}「${newRank.name}」にアップ！`, newRank.message);
      }
      audio.playDiscovery();
      spawnBurst(save.playerX, save.playerY, "#f59e0b", 24);
      overlays.showCelebrationToast({ clearedMission: m, newRank });
    }
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
  }
  async function preloadMissingSketches() {
    const obsEntries = Object.values(save.observations ?? {});
    for (const entry of obsEntries) {
      if (entry.hasSketch && !sketchCache[entry.id]) {
        const url = await loadSketchDataUrl(entry.id);
        if (url) sketchCache[entry.id] = url;
      }
    }
  }
  function openModal(kind) {
    if (screen !== "playing") return;
    audio.playUiClick();
    modal = kind;
    speechBubble = null;
    setTouchControls(false);
    if (kind === "switch") overlays.openSwitchModal(save);
    else if (kind === "encyclopedia") overlays.openEncyclopediaModal(save);
    else if (kind === "journal") {
      overlays.setJournalTab("journal");
      overlays.openJournalModal(save, sketchCache);
      void preloadMissingSketches().then(() => {
        if (modal === "journal") overlays.openJournalModal(save, sketchCache);
      });
    } else if (kind === "report") {
      overlays.setJournalTab("report");
      overlays.openJournalModal(save, sketchCache);
    } else if (kind === "map") overlays.openMapModal(save, currentArea);
    else if (kind === "missions") overlays.openMissionsModal(save);
    else if (kind === "observation_list") {
      overlays.openObservationList(save, sketchCache);
      void preloadMissingSketches().then(() => {
        if (modal === "observation_list") overlays.openObservationList(save, sketchCache);
      });
    }
  }
  function closeModal() {
    if (modal === "none") return;
    audio.playUiClick();
    modal = "none";
    overlays.closeModal();
    if (screen === "playing") {
      setTouchControls(true);
    }
  }
  function triggerAction() {
    if (screen !== "playing") return;
    audio.unlock();
    if (modal === "discovery") {
      closeModal();
      return;
    }
    if (modal !== "none") return;
    if (speechBubble) {
      speechBubble = null;
      audio.playUiClick();
      return;
    }
    const nearby = findNearbyTarget();
    if (!nearby) return;
    if (nearby.kind === "portal") {
      const p = nearby.portal;
      transitionToMap(p.toMap, p.destTx, p.destTy);
      return;
    }
    if (nearby.kind === "discovery") {
      const d = nearby.discovery;
      const isNew = !save.discovered[d.id];
      let celebration = {};
      if (isNew) {
        const prevDiscCount = Object.keys(save.discovered).length;
        const prevTitle = getDiscoveryTitleProgress(prevDiscCount).current;
        const prevRank = computeMeijinRank(save).current;
        save.discovered[d.id] = {
          id: d.id,
          discoveredBy: save.activeCharacter,
          area: d.area,
          timestamp: Date.now()
        };
        pushJournal("discovery", `${d.name}を 発見！`, `${AREAS[d.area].name}で みつけた`);
        const nextTitle = getDiscoveryTitleProgress(prevDiscCount + 1).current;
        const nextRank = computeMeijinRank(save).current;
        if (nextTitle.minCount > prevTitle.minCount) {
          celebration.newTitle = nextTitle;
          pushJournal("rank", `${nextTitle.icon} 称号「${nextTitle.name}」を獲得！`, nextTitle.message);
        }
        if (nextRank.level > prevRank.level) {
          celebration.newRank = nextRank;
          pushJournal("rank", `${nextRank.icon} ランク${nextRank.grade}「${nextRank.name}」にアップ！`, nextRank.message);
        }
        audio.playDiscovery();
        spawnBurst(d.tx * TILE_SIZE + 24, d.ty * TILE_SIZE + 24, "#ffd147", 18);
        if (celebration.newTitle || celebration.newRank) {
          overlays.showCelebrationToast(celebration);
        }
        void persistSaveData(save);
      } else {
        audio.playExamine();
      }
      handleMissionEvent({
        kind: "discover",
        discovery: d,
        season: save.season,
        weather: save.weather,
        timePeriod: getTimePeriod(save.timeMinutes).period
      });
      modal = "discovery";
      setTouchControls(false);
      overlays.updateHud(save, currentArea);
      overlays.openDiscoveryModal(
        d,
        save.activeCharacter,
        isNew,
        Boolean(save.clearedQuizzes[d.id]),
        celebration,
        Boolean(save.observations?.[`obs_${d.id}`])
      );
    } else if (nearby.kind === "townsperson") {
      const tp = nearby.townsperson;
      const tx = tp.tx * TILE_SIZE + 24;
      const ty = tp.ty * TILE_SIZE + 24;
      if (!save.talkedTownspeople.includes(tp.id)) {
        save.talkedTownspeople.push(tp.id);
        pushJournal("talk", `${tp.name}と おしゃべり`, `${AREAS[tp.area].name}で あった`);
        void persistSaveData(save);
      }
      handleMissionEvent({ kind: "talk_townsperson", townspersonId: tp.id, area: tp.area });
      if (tp.opensMinigame) {
        audio.playTalk();
        openMinigame(tp.opensMinigame);
        return;
      }
      if (tp.opensBakery) {
        audio.playTalk();
        modal = "bakery";
        setTouchControls(false);
        overlays.openBakeryModal(save, null);
        return;
      }
      const { period, label: timeLabel } = getTimePeriod(save.timeMinutes);
      const seasonInfo = SEASON_META[save.season];
      const weatherInfo = WEATHER_META[save.weather];
      const envLines = [];
      if (save.weather === "rainy") {
        envLines.push("あめの ひは まちの うすいますや みずたまり、あまがえるが みつかりやすいよ！");
      }
      if (save.season === "spring") envLines.push("はるの きせつは つくしや タンポポ、サクラが とっても きれいだね♪");
      else if (save.season === "summer") envLines.push("なつは セミや ぬけがら、アジサイが みつけられる きせつだよ！");
      else if (save.season === "autumn") envLines.push("あきは どんぐり・まつぼっくり・おちばを さがしてみよう！");
      else if (save.season === "winter") envLines.push("ふゆの さむい あさは もりの しもの けっしょうが キラキラしてるよ！");
      const timeLines = tp.linesByTime?.[period] ?? [];
      const pool = [...envLines, ...timeLines, ...tp.lines];
      const idx = townspersonDialogueIndex[tp.id] ?? 0;
      townspersonDialogueIndex[tp.id] = idx + 1;
      const text = pool[idx % pool.length];
      speechBubble = {
        speakerId: tp.id,
        speakerName: tp.name,
        speakerSub: `${tp.role}・${seasonInfo.label}/${weatherInfo.label}/${timeLabel}`,
        color: tp.color,
        text,
        x: tx,
        y: ty,
        timer: 5.5
      };
      audio.playTalk();
    } else {
      const npcId = nearby.characterId;
      const npcDef = CHARACTERS[npcId];
      const pos = getNpcPosition(npcId);
      const { period, label: timeLabel } = getTimePeriod(save.timeMinutes);
      const seasonInfo = SEASON_META[save.season];
      const weatherInfo = WEATHER_META[save.weather];
      const undiscoveredInOwnArea = DISCOVERIES.filter(
        (item) => item.area === pos.area && !save.discovered[item.id] && isDiscoveryActiveNow(item, save.season, save.weather)
      );
      const anyUndiscovered = DISCOVERIES.filter(
        (item) => !save.discovered[item.id] && isDiscoveryActiveNow(item, save.season, save.weather)
      );
      const rainyNaviLines = {
        riku: "アメの日は 広場に 水たまりが できるよ！ 雨水ますの はたらきや 虹も さがしてみよう！",
        sora: "アメでも 探検は たのしいぜ！ ただし 川には 近づきすぎず、すべらないよう 気をつけような！",
        kai: "雨が ふると ミミズや カエルが 出てきやすくなるんだよ。雨粒と 光で 虹が できる しくみも 見てみて！",
        saku: "あめ音が やさしいね♪ 商店街の アーケードの 下なら ぬれずに お買い物できるよ！",
        tsuki: "あめの しずくを 浴びた 葉っぱや あじさい、とっても キラキラして きれいだよ！",
        nami: "雨の日は 道路の みぞや 雨水ますの しくみが よく わかるね。足もとに 気をつけて 歩こう！"
      };
      const seasonNaviLines = {
        spring: "はるは 川辺の つくし・公園の タンポポ・学校の サクラが 見ごろだよ！",
        summer: "なつは 森の セミや セミのぬけがら、おうちの そばの アジサイが 元気いっぱい！",
        autumn: "あきは 森の どんぐりや 松ぼっくり、公園の カラフルな 落ち葉を さがしてみよう！",
        winter: "ふゆは 寒い 朝に 森の しもの結晶が キラキラ！ 商店街の ちょうちんも あたたかいね♪"
      };
      const turn = npcDialogueIndex[npcId]++;
      const timePool = npcDef.timeGreetings[period];
      const areaPool = npcDef.areaLines[pos.area] ?? npcDef.greetings;
      const cycle = turn % 5;
      let text;
      if (cycle === 0) {
        text = save.weather === "rainy" ? rainyNaviLines[npcId] : seasonNaviLines[save.season];
      } else if (cycle === 1) {
        text = timePool[Math.floor(turn / 5) % timePool.length];
      } else if (cycle === 2) {
        text = areaPool[Math.floor(turn / 5) % areaPool.length];
      } else if (cycle === 3 && undiscoveredInOwnArea.length > 0) {
        text = npcDef.hintsByArea[pos.area];
      } else if (cycle === 3 && anyUndiscovered.length > 0) {
        const target = anyUndiscovered[turn % anyUndiscovered.length];
        text = npcDef.hintsByArea[target.area];
      } else {
        text = npcDef.greetings[Math.floor(turn / 5) % npcDef.greetings.length];
      }
      speechBubble = {
        speakerId: npcId,
        speakerName: npcDef.name,
        speakerSub: `${npcDef.trait}・${seasonInfo.label}/${weatherInfo.label}/${timeLabel}`,
        color: npcDef.color,
        text,
        x: pos.x,
        y: pos.y,
        timer: 5.5
      };
      if (!save.talkedNpcs.includes(npcId)) {
        save.talkedNpcs.push(npcId);
        pushJournal("talk", `${npcDef.name}と おしゃべり`, `${AREAS[pos.area].name}で あった`);
        void persistSaveData(save);
      }
      handleMissionEvent({ kind: "talk_npc", characterId: npcId });
      audio.playTalk();
    }
  }
  var overlays = new GameOverlays({
    onStartGame(selectedChar, mode) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      audio.unlock();
      syncAudioEnvironment();
      audio.setEnabled(save.audioEnabled);
      save.activeCharacter = selectedChar;
      save.playMode = mode;
      screen = "playing";
      modal = "none";
      syncCameraWorldSize();
      camera.snapTo(save.playerX, save.playerY);
      currentArea = resolveCurrentArea();
      overlays.updateHud(save, currentArea);
      if (mode === "mission") {
        openModal("missions");
      } else {
        overlays.showAreaBanner(currentArea);
        setTouchControls(true);
      }
      void persistSaveData(save);
    },
    onSelectCharacter(id) {
      if (id !== save.activeCharacter) {
        const prev = CHARACTERS[save.activeCharacter];
        const next = CHARACTERS[id];
        const nextSpot = getNpcPosition(id);
        save.activeCharacter = id;
        save.currentMap = "town";
        save.playerX = nextSpot.x;
        save.playerY = nextSpot.y;
        syncCameraWorldSize();
        const prevArea = currentArea;
        currentArea = resolveCurrentArea();
        if (!save.visitedAreas.includes(currentArea)) {
          save.visitedAreas.push(currentArea);
          pushJournal("area", `${AREAS[currentArea].name}へ！`, AREAS[currentArea].subtitle);
        }
        pushJournal("switch", `${next.name}に 交代！`, `${prev.name}から バトンタッチ（${AREAS[currentArea].name}）`);
        camera.snapTo(save.playerX, save.playerY);
        spawnBurst(save.playerX, save.playerY, next.color, 16);
        syncAudioEnvironment();
        audio.playSwitch();
        if (currentArea !== prevArea) {
          overlays.showAreaBanner(currentArea);
        }
        handleMissionEvent({ kind: "switch_char", characterId: id });
        void persistSaveData(save);
      }
      modal = "none";
      overlays.closeModal();
      overlays.updateHud(save, currentArea);
      setTouchControls(true);
    },
    onOpenModal: openModal,
    onCloseModal: closeModal,
    onAction: triggerAction,
    onToggleAudio() {
      save.audioEnabled = !save.audioEnabled;
      if (save.audioEnabled) {
        audio.unlock();
        syncAudioEnvironment();
        audio.setEnabled(true);
        audio.playUiClick();
      } else {
        audio.setEnabled(false);
      }
      overlays.updateAudioToggleUi(save.audioEnabled);
      if (screen === "playing") {
        overlays.updateHud(save, currentArea);
      }
      persistAudioEnabled(save.audioEnabled);
      void persistSaveData(save);
    },
    onCycleSeason() {
      audio.unlock();
      const order = ["spring", "summer", "autumn", "winter"];
      const next = order[(order.indexOf(save.season) + 1) % order.length];
      save.season = next;
      syncAudioEnvironment();
      audio.playSeasonSwitch(next);
      spawnBurst(save.playerX, save.playerY, next === "spring" ? "#f472b6" : next === "summer" ? "#22c55e" : next === "autumn" ? "#f59e0b" : "#bae6fd", 14);
      handleMissionEvent({
        kind: "set_env",
        season: save.season,
        weather: save.weather,
        timePeriod: getTimePeriod(save.timeMinutes).period
      });
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
    },
    onToggleWeather() {
      audio.unlock();
      const next = save.weather === "sunny" ? "rainy" : "sunny";
      save.weather = next;
      syncAudioEnvironment();
      audio.playWeatherSwitch(next);
      spawnBurst(save.playerX, save.playerY, next === "rainy" ? "#38bdf8" : "#facc15", 14);
      handleMissionEvent({
        kind: "set_env",
        season: save.season,
        weather: save.weather,
        timePeriod: getTimePeriod(save.timeMinutes).period
      });
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
    },
    onCycleTime() {
      audio.unlock();
      const curLabel = getTimePeriod(save.timeMinutes).label;
      const slots = [
        { label: "あさ", minutes: 9 * 60 + 0 },
        { label: "ひる", minutes: 13 * 60 + 30 },
        { label: "ゆうがた", minutes: 17 * 60 + 0 },
        { label: "よる", minutes: 19 * 60 + 30 }
      ];
      const idx = slots.findIndex((s) => s.label === curLabel);
      const next = slots[(idx + 1) % slots.length];
      save.timeMinutes = next.minutes;
      syncAudioEnvironment();
      audio.playTimeSwitch(save.timeMinutes);
      handleMissionEvent({
        kind: "set_env",
        season: save.season,
        weather: save.weather,
        timePeriod: getTimePeriod(save.timeMinutes).period
      });
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
    },
    onStartQuiz(discoveryId, returnTo) {
      const disc = DISCOVERY_MAP[discoveryId];
      const quiz = QUIZ_MAP[discoveryId];
      if (!disc || !quiz) return;
      audio.playUiClick();
      modal = "quiz";
      setTouchControls(false);
      overlays.openQuizModal(disc, quiz, save.activeCharacter, Boolean(save.clearedQuizzes[discoveryId]), returnTo);
    },
    onQuizCleared(discoveryId) {
      const disc = DISCOVERY_MAP[discoveryId];
      const firstClear = !save.clearedQuizzes[discoveryId];
      save.clearedQuizzes[discoveryId] = true;
      if (firstClear && disc) {
        pushJournal("quiz", `💡 ${disc.name}クイズ クリア！`, `${AREAS[disc.area].name}の 生活クイズに せいかい`);
        void persistSaveData(save);
      }
      handleMissionEvent({ kind: "quiz", discoveryId });
      audio.playDiscovery();
      spawnBurst(save.playerX, save.playerY, "#47b870", 18);
    },
    onQuizWrong() {
      audio.playUiClick();
    },
    onBuyBread(breadId) {
      const item = BREAD_MENU.find((b) => b.id === breadId);
      if (!item || save.nicoCoins < item.price) return;
      save.nicoCoins -= item.price;
      save.boughtBreads.push(item.name);
      if (save.boughtBreads.length > 20) save.boughtBreads.shift();
      pushJournal("shop", `🥐 ${item.name}を お買い物！`, `商店街の パン屋さん（${item.price}ニコ）`);
      handleMissionEvent({ kind: "buy_bread", breadId });
      audio.playDiscovery();
      spawnBurst(save.playerX, save.playerY, "#f08a24", 14);
      void persistSaveData(save);
      overlays.openBakeryModal(save, item.bakerReply);
    },
    onRefillCoins() {
      save.nicoCoins += 300;
      audio.playSwitch();
      void persistSaveData(save);
      overlays.openBakeryModal(save, "おてつだい ありがとう！ まちの おかいものチケット 300ニコを プレゼントするよ♪");
    },
    onOpenMinigame(id) {
      openMinigame(id);
    },
    onMinigameCompleted(id, note) {
      const prev = save.completedMinigames[id];
      save.completedMinigames[id] = {
        id,
        count: (prev?.count ?? 0) + 1,
        completedBy: save.activeCharacter,
        note,
        timestamp: Date.now()
      };
      const meta = MINIGAME_MAP[id];
      pushJournal("minigame", `${meta.icon} ${meta.title}を クリア！`, note);
      handleMissionEvent({ kind: "minigame", minigameId: id });
      audio.playDiscovery();
      spawnBurst(save.playerX, save.playerY, "#22c55e", 22);
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
    },
    onStartMission(missionId) {
      const mission = MISSION_MAP[missionId];
      if (!mission) return;
      save.playMode = "mission";
      initActiveMissionState(mission, save, getTimePeriod(save.timeMinutes).period);
      modal = "none";
      overlays.closeModal();
      overlays.updateHud(save, currentArea);
      setTouchControls(true);
      spawnBurst(save.playerX, save.playerY, "#f59e0b", 16);
      audio.playSwitch();
      void persistSaveData(save);
    },
    onSwitchPlayMode(mode) {
      save.playMode = mode;
      audio.playUiClick();
      if (modal === "missions") {
        overlays.openMissionsModal(save);
      }
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
    },
    onAbandonMission() {
      save.activeMission = null;
      audio.playUiClick();
      if (modal === "missions") {
        overlays.openMissionsModal(save);
      }
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
    },
    onOpenObservationEditor(target) {
      if (screen !== "playing") return;
      audio.playUiClick();
      modal = "observation_editor";
      speechBubble = null;
      setTouchControls(false);
      const entry = target.entry ?? (target.discovery ? save.observations?.[`obs_${target.discovery.id}`] : void 0);
      const openNow = (sketchUrl) => {
        if (modal !== "observation_editor") return;
        overlays.openObservationEditor(
          {
            discovery: target.discovery,
            entry,
            isFree: target.isFree,
            currentArea,
            timeLabel: getTimePeriod(save.timeMinutes).label
          },
          save,
          sketchUrl
        );
      };
      if (entry?.hasSketch && !sketchCache[entry.id]) {
        void loadSketchDataUrl(entry.id).then((url) => {
          if (url) sketchCache[entry.id] = url;
          openNow(url);
        });
      } else {
        openNow(entry ? sketchCache[entry.id] ?? null : null);
      }
    },
    onSaveObservation(entry, sketchDataUrl) {
      const prevRank = computeMeijinRank(save).current;
      const isNewObs = !save.observations?.[entry.id];
      save.observations[entry.id] = entry;
      if (sketchDataUrl) {
        sketchCache[entry.id] = sketchDataUrl;
        void saveSketchDataUrl(entry.id, sketchDataUrl);
      } else {
        delete sketchCache[entry.id];
        void deleteSketchDataUrl(entry.id);
      }
      pushJournal(
        "observation",
        `🎨 「${entry.title}」のかんさつ日記`,
        `${AREAS[entry.area].name} ・ ${entry.memo || "スケッチをきろく"}`
      );
      const nextRank = computeMeijinRank(save).current;
      const newRank = isNewObs && nextRank.level > prevRank.level ? nextRank : void 0;
      if (newRank) {
        pushJournal("rank", `${newRank.icon} ランク${newRank.grade}「${newRank.name}」にアップ！`, newRank.message);
      }
      handleMissionEvent({
        kind: "observation",
        entryId: entry.id,
        area: entry.area,
        category: entry.category
      });
      audio.playDiscovery();
      spawnBurst(save.playerX, save.playerY, "#22c55e", 18);
      if (newRank) {
        overlays.showCelebrationToast({ newRank });
      }
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
      modal = "observation_list";
      overlays.openObservationList(save, sketchCache, entry.title);
    },
    onDeleteObservation(obsId) {
      delete save.observations[obsId];
      delete sketchCache[obsId];
      void deleteSketchDataUrl(obsId);
      audio.playUiClick();
      overlays.updateHud(save, currentArea);
      void persistSaveData(save);
      if (modal === "observation_list") {
        overlays.openObservationList(save, sketchCache);
      } else if (modal === "journal") {
        overlays.openJournalModal(save, sketchCache);
      }
    },
    onPlayClick() {
      audio.playUiClick();
    },
    onPlaySuccess() {
      audio.playDiscovery();
    }
  });
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    camera.resize(w, h);
  }
  function readMovementInput() {
    let ix = 0;
    let iy = 0;
    if (pressedKeys.has("ArrowLeft") || pressedKeys.has("KeyA")) ix -= 1;
    if (pressedKeys.has("ArrowRight") || pressedKeys.has("KeyD")) ix += 1;
    if (pressedKeys.has("ArrowUp") || pressedKeys.has("KeyW")) iy -= 1;
    if (pressedKeys.has("ArrowDown") || pressedKeys.has("KeyS")) iy += 1;
    if (typeof navigator.getGamepads === "function") {
      const pads = navigator.getGamepads();
      for (const pad of pads) {
        if (!pad) continue;
        const axX = pad.axes[0] ?? 0;
        const axY = pad.axes[1] ?? 0;
        if (Math.abs(axX) > 0.25) ix += Math.sign(axX);
        if (Math.abs(axY) > 0.25) iy += Math.sign(axY);
        if (pad.buttons[14]?.pressed) ix -= 1;
        if (pad.buttons[15]?.pressed) ix += 1;
        if (pad.buttons[12]?.pressed) iy -= 1;
        if (pad.buttons[13]?.pressed) iy += 1;
      }
    }
    ix = Math.max(-1, Math.min(1, ix));
    iy = Math.max(-1, Math.min(1, iy));
    if (ix !== 0 && iy !== 0) {
      const inv = 1 / Math.SQRT2;
      ix *= inv;
      iy *= inv;
    }
    return { ix, iy };
  }
  function stepGame(dt) {
    if (paused) return;
    elapsedSec += dt;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 90 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (screen === "title") {
      camera.setWorldSize(townMap.cols * TILE_SIZE, townMap.rows * TILE_SIZE);
      const panX = 46 * TILE_SIZE + Math.sin(elapsedSec * 0.28) * 140;
      const panY = 36 * TILE_SIZE + Math.cos(elapsedSec * 0.22) * 55;
      camera.snapTo(panX, panY);
      return;
    }
    overlays.tickBanner(dt);
    overlays.tickToast(dt);
    if (speechBubble) {
      speechBubble.timer -= dt;
      if (speechBubble.timer <= 0) speechBubble = null;
    }
    if (modal === "none") {
      const prevLabel = getTimePeriod(save.timeMinutes).label;
      save.timeMinutes += dt * 0.65;
      if (save.timeMinutes >= 21 * 60) {
        save.timeMinutes = 8 * 60 + 30;
      }
      if (getTimePeriod(save.timeMinutes).label !== prevLabel) {
        syncAudioEnvironment();
        overlays.updateHud(save, currentArea);
      }
    }
    if (modal === "none") {
      const { ix, iy } = readMovementInput();
      playerVx = ix * MOVE_SPEED;
      playerVy = iy * MOVE_SPEED;
      playerMoving = ix !== 0 || iy !== 0;
      if (playerMoving) {
        if (ix < -0.05) playerFacing = "left";
        else if (ix > 0.05) playerFacing = "right";
        const prevX = save.playerX;
        const prevY = save.playerY;
        const moved = moveWithCollision(
          save.playerX,
          save.playerY,
          playerVx * dt,
          playerVy * dt,
          getActiveMap(),
          getActiveColliders()
        );
        save.playerX = moved.x;
        save.playerY = moved.y;
        playerWalkPhase += dt * 13;
        if (Math.hypot(save.playerX - prevX, save.playerY - prevY) > 0.3) {
          audio.playStep();
        }
        if (speechBubble && Math.hypot(save.playerX - speechBubble.x, save.playerY - speechBubble.y) > 130) {
          speechBubble = null;
        }
        const nextArea = resolveCurrentArea();
        if (nextArea !== currentArea) {
          currentArea = nextArea;
          if (!save.visitedAreas.includes(nextArea)) {
            save.visitedAreas.push(nextArea);
            pushJournal("area", `${AREAS[nextArea].name}へ！`, AREAS[nextArea].subtitle);
            void persistSaveData(save);
          }
          overlays.showAreaBanner(nextArea);
          overlays.updateHud(save, currentArea);
        }
      }
    } else {
      playerMoving = false;
      playerVx = 0;
      playerVy = 0;
    }
    camera.follow(save.playerX, save.playerY, dt);
  }
  function renderFrame() {
    if (!pixelAssets) pixelAssets = createPixelAssets();
    const activeMapId = screen === "title" ? "town" : save.currentMap;
    const activeMap = MAPS[activeMapId];
    const nearby = screen === "playing" && modal === "none" ? findNearbyTarget() : null;
    overlays.updateContextPrompt(nearby, modal, screen);
    const renderChars = [];
    for (const id of CHARACTER_ORDER) {
      if (id === save.activeCharacter) {
        renderChars.push({
          id,
          x: save.playerX,
          y: save.playerY,
          facing: playerFacing,
          moving: playerMoving,
          walkPhase: playerWalkPhase,
          isPlayer: true
        });
      } else if (activeMapId === "town") {
        const pos = getNpcPosition(id);
        const facingToPlayer = Math.hypot(save.playerX - pos.x, save.playerY - pos.y) < 120 ? save.playerX < pos.x ? "left" : "right" : "right";
        renderChars.push({
          id,
          x: pos.x,
          y: pos.y,
          facing: facingToPlayer,
          moving: false,
          walkPhase: 0,
          isPlayer: false
        });
      }
    }
    const activeTownspeople = TOWNSPEOPLE.filter((tp) => (tp.mapId ?? "town") === activeMapId);
    const activeDiscoveries = DISCOVERIES.filter((d) => (d.mapId ?? "town") === activeMapId);
    ctx.clearRect(0, 0, camera.viewW, camera.viewH);
    drawWorld(
      ctx,
      camera,
      activeMap,
      activeMapId,
      ALL_PORTALS,
      pixelAssets,
      charImages,
      renderChars,
      activeTownspeople,
      activeDiscoveries,
      save.discovered,
      nearby,
      particles,
      speechBubble,
      elapsedSec,
      save.timeMinutes,
      propImages,
      save.weather,
      save.season
    );
    if (window.game) {
      const discCount = Object.keys(save.discovered).length;
      const rankInfo = computeMeijinRank(save);
      const titleInfo = getDiscoveryTitleProgress(discCount);
      window.game.state.screen = screen;
      window.game.state.score = discCount;
      window.game.state.activeCharacter = save.activeCharacter;
      window.game.state.playMode = save.playMode;
      window.game.state.activeMissionId = save.activeMission?.missionId ?? null;
      window.game.state.completedMissionCount = Object.keys(save.completedMissions ?? {}).length;
      window.game.state.observationCount = Object.keys(save.observations ?? {}).length;
      window.game.state.mapId = save.currentMap;
      window.game.state.area = currentArea;
      window.game.state.areaName = AREAS[currentArea].name;
      window.game.state.weather = save.weather;
      window.game.state.season = save.season;
      window.game.state.timeSlot = getTimePeriod(save.timeMinutes).label;
      window.game.state.discoveredCount = discCount;
      window.game.state.totalDiscoveries = DISCOVERIES.length;
      window.game.state.clearedQuizCount = Object.keys(save.clearedQuizzes).length;
      window.game.state.completedMinigameCount = Object.keys(save.completedMinigames).length;
      window.game.state.discoveryTitle = titleInfo.current.name;
      window.game.state.meijinRank = `ランク${rankInfo.current.grade} ${rankInfo.current.name}`;
      window.game.state.meijinPoints = rankInfo.points;
      window.game.state.audioEnabled = save.audioEnabled;
      window.game.state.modal = modal;
      window.game.state.player.x = Math.round(save.playerX);
      window.game.state.player.y = Math.round(save.playerY);
      window.game.state.player.vx = Math.round(playerVx);
      window.game.state.player.vy = Math.round(playerVy);
      window.game.state.player.facing = playerFacing;
    }
  }
  function handleFirstAudioGesture() {
    audio.unlock();
    syncAudioEnvironment();
  }
  window.addEventListener("pointerdown", handleFirstAudioGesture, { capture: true, passive: true });
  window.addEventListener("touchstart", handleFirstAudioGesture, { capture: true, passive: true });
  window.addEventListener("keydown", (e) => {
    handleFirstAudioGesture();
    const target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
      if (e.code === "Escape" && modal !== "none") closeModal();
      return;
    }
    pressedKeys.add(e.code);
    pressedKeys.add(e.key);
    if (e.code === "Space" || e.code === "Enter") {
      if (screen === "title") {
        e.preventDefault();
        document.getElementById("btn-start-game")?.click();
      } else if (screen === "playing") {
        e.preventDefault();
        triggerAction();
      }
    } else if (e.code === "KeyM" || e.code === "Tab" || e.key === "m" || e.key === "M") {
      if (screen === "playing") {
        e.preventDefault();
        if (modal === "switch") closeModal();
        else if (modal === "none") openModal("switch");
      }
    } else if (e.code === "KeyT" || e.key === "t" || e.key === "T") {
      if (screen === "playing") {
        e.preventDefault();
        if (modal === "map") closeModal();
        else if (modal === "none") openModal("map");
      }
    } else if (e.code === "Escape") {
      if (modal !== "none") closeModal();
    }
  });
  window.addEventListener("keyup", (e) => {
    pressedKeys.delete(e.code);
    pressedKeys.delete(e.key);
  });
  window.addEventListener("blur", () => pressedKeys.clear());
  window.addEventListener("resize", resizeCanvas);
  window.game = {
    state: {
      screen: "title",
      score: 0,
      lives: 1,
      activeCharacter: save.activeCharacter,
      playMode: save.playMode,
      activeMissionId: null,
      completedMissionCount: 0,
      observationCount: 0,
      mapId: save.currentMap,
      area: currentArea,
      areaName: AREAS[currentArea].name,
      weather: save.weather,
      season: save.season,
      timeSlot: getTimePeriod(save.timeMinutes).label,
      discoveredCount: 0,
      totalDiscoveries: DISCOVERIES.length,
      clearedQuizCount: 0,
      completedMinigameCount: 0,
      audioEnabled: save.audioEnabled,
      modal: "none",
      player: {
        x: Math.round(save.playerX),
        y: Math.round(save.playerY),
        vx: 0,
        vy: 0,
        facing: "right"
      }
    },
    sim(seconds) {
      const steps = Math.max(1, Math.round(seconds * 60));
      const dt = 1 / 60;
      for (let i = 0; i < steps; i++) {
        stepGame(dt);
      }
      renderFrame();
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    }
  };
  var lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(1e-3, (now - lastTime) / 1e3));
    lastTime = now;
    stepGame(dt);
    renderFrame();
    requestAnimationFrame(loop);
  }
  async function boot() {
    resizeCanvas();
    pixelAssets = createPixelAssets();
    overlays.renderTitle(save);
    setTouchControls(false);
    const hydrated = await loadSaveData();
    if (screen === "title") {
      const needsTitleRefresh = hydrated.activeCharacter !== save.activeCharacter || hydrated.audioEnabled !== save.audioEnabled || Object.keys(hydrated.discovered).length !== Object.keys(save.discovered).length || Object.keys(hydrated.completedMissions ?? {}).length !== Object.keys(save.completedMissions ?? {}).length || Object.keys(hydrated.observations ?? {}).length !== Object.keys(save.observations ?? {}).length;
      save = hydrated;
      currentArea = resolveCurrentArea();
      syncAudioEnvironment();
      audio.setEnabled(save.audioEnabled);
      if (needsTitleRefresh) {
        overlays.renderTitle(save);
      }
    }
    void preloadMissingSketches();
    registerAutoSave(() => save);
    requestAnimationFrame(loop);
  }
  void boot();
})();
