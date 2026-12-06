import type { MapId, SeasonKind, WeatherKind } from './types';

type SfxName = 'step' | 'discovery' | 'talk' | 'switch';
type TimeBand = 'morning' | 'afternoon' | 'dusk' | 'night';

export interface AudioEnvironment {
  season: SeasonKind;
  weather: WeatherKind;
  timeMinutes: number;
  mapId: MapId;
}

interface AmbientGraph {
  out: GainNode;
  rainGain: GainNode;
  rainAirGain: GainNode;
  windBp: BiquadFilterNode;
  windGain: GainNode;
  windLfoGain: GainNode;
  windAmpLfoGain: GainNode;
  sunnyAirGain: GainNode;
  townAmbienceBp: BiquadFilterNode;
  townAmbienceGain: GainNode;
  sources: AudioScheduledSourceNode[];
}

function getTimeBand(timeMinutes: number): TimeBand {
  const hour = (timeMinutes / 60) % 24;
  if (hour >= 18.5 || hour < 5.5) return 'night';
  if (hour >= 16.0) return 'dusk';
  if (hour < 11.5) return 'morning';
  return 'afternoon';
}

function clampFreq(hz: number): number {
  return Math.max(24, Math.min(18000, hz));
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private indoorFilter: BiquadFilterNode | null = null;
  private bgmGain: GainNode | null = null;

  private enabled = true;
  private bgmBuffer: AudioBuffer | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmLoading = false;
  private sfxBuffers: Partial<Record<SfxName, AudioBuffer>> = {};
  private bgmTimer: number | null = null;
  private stepIndex = 0;
  private lastStepTime = 0;

  private noiseBuffer: AudioBuffer | null = null;
  private ambientGraph: AmbientGraph | null = null;
  private ambientTimer: number | null = null;
  private ambientSessionId = 0;
  private lastEveningChimeAt = 0;
  private lastOwlHootAt = 0;

  private env: AudioEnvironment = {
    season: 'spring',
    weather: 'sunny',
    timeMinutes: 9 * 60 + 30,
    mapId: 'town',
  };

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(value: boolean): void {
    const changed = this.enabled !== value;
    this.enabled = value;
    if (!value) {
      this.stopBgm();
      this.stopAmbient();
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.03);
      }
    } else if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(1.0, now, 0.04);
      }
      this.startBgm();
      this.startAmbient();
      if (changed) {
        this.applyEnvironmentTargets(true);
      }
    }
  }

  setEnvironment(next: AudioEnvironment): void {
    const prevBand = getTimeBand(this.env.timeMinutes);
    const nextBand = getTimeBand(next.timeMinutes);
    const majorChange =
      this.env.season !== next.season ||
      this.env.weather !== next.weather ||
      prevBand !== nextBand;
    const indoorChange =
      (this.env.mapId !== 'town') !== (next.mapId !== 'town');

    this.env = { ...next };

    if (!this.enabled || !this.ctx) return;
    if (majorChange || indoorChange) {
      this.applyEnvironmentTargets(false);
    }
    if (majorChange && this.ambientGraph) {
      this.rescheduleAmbientSoon(240);
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.setupMasterBus();
      }
    }
    if (!this.ctx) return;

    if (
      this.ctx.state === 'running' &&
      this.bgmLoading &&
      (!this.enabled || this.ambientGraph !== null)
    ) {
      return;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          if (this.enabled) {
            this.startBgm();
            this.startAmbient();
          }
        })
        .catch(() => {});
    }

    if (!this.bgmLoading) {
      this.bgmLoading = true;
      void this.preloadAssets();
    }

    if (this.enabled) {
      if (this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(1.0, now, 0.04);
      }
      this.startBgm();
      this.startAmbient();
    }
  }

  private setupMasterBus(): void {
    if (!this.ctx) return;
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.18;

    const masterGain = this.ctx.createGain();
    masterGain.gain.value = this.enabled ? 1.0 : 0.0001;

    const indoorFilter = this.ctx.createBiquadFilter();
    indoorFilter.type = 'lowpass';
    indoorFilter.frequency.value = this.env.mapId === 'town' ? 18000 : 1350;
    indoorFilter.Q.value = 0.55;

    const bgmGain = this.ctx.createGain();
    bgmGain.gain.value = this.env.weather === 'rainy' ? 0.11 : 0.15;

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

  private createSoftNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Pink-weighted soft noise (Paul Kellet's filter) for warm, non-harsh rain & wind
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
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink));
    }

    // Crossfade start & end samples for clickless seamless looping
    const fadeLen = Math.min(2048, Math.floor(length * 0.05));
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      data[i] = data[i] * t + data[length - fadeLen + i] * (1 - t);
    }
    return buffer;
  }

  private async preloadAssets(): Promise<void> {
    if (!this.ctx) return;
    const loadOne = async (url: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        return await this.ctx!.decodeAudioData(arr);
      } catch {
        return null;
      }
    };

    const [bgm, step, discovery, talk, sw] = await Promise.all([
      loadOne('assets/audio/town_bgm.mp3'),
      loadOne('assets/audio/step.wav'),
      loadOne('assets/audio/discovery.wav'),
      loadOne('assets/audio/talk.wav'),
      loadOne('assets/audio/switch.wav'),
    ]);

    if (step) this.sfxBuffers.step = step;
    if (discovery) this.sfxBuffers.discovery = discovery;
    if (talk) this.sfxBuffers.talk = talk;
    if (sw) this.sfxBuffers.switch = sw;
    if (bgm) {
      this.bgmBuffer = bgm;
      if (this.enabled && !this.bgmSource) {
        this.stopSynthFallback();
        this.startBufferBgm();
      }
    }
  }

  private playBuffer(buf: AudioBuffer | undefined, volume: number): boolean {
    if (!this.enabled || !this.ctx || !this.masterGain || !buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    return true;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    slideTo?: number,
  ): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(clampFreq(freq), now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(clampFreq(slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  // ==================== BGM ====================

  private startBufferBgm(): void {
    if (!this.enabled || !this.ctx || !this.bgmGain || !this.bgmBuffer || this.bgmSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.bgmBuffer;
    src.loop = true;
    src.connect(this.bgmGain);
    src.start();
    this.bgmSource = src;
  }

  private startBgm(): void {
    if (!this.enabled || !this.ctx) return;
    if (this.bgmBuffer) {
      this.startBufferBgm();
    } else if (this.bgmTimer === null) {
      const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0, 523.25];
      this.bgmTimer = window.setInterval(() => {
        if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
        const m = melody[this.stepIndex % melody.length];
        this.playTone(m, 0.36, 'triangle', 0.018);
        this.stepIndex++;
      }, 540);
    }
  }

  private stopSynthFallback(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  stopBgm(): void {
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // already stopped
      }
      this.bgmSource = null;
    }
    this.stopSynthFallback();
  }

  // ==================== AMBIENT SOUNDSCAPE ====================

  private startAmbient(): void {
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

  private stopAmbient(): void {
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
      graph.out.gain.setValueAtTime(Math.max(0.0001, graph.out.gain.value), now);
      graph.out.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    } catch {
      // ignore
    }

    window.setTimeout(() => {
      for (const src of graph.sources) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // already stopped
        }
      }
      try {
        graph.out.disconnect();
      } catch {
        // ignore
      }
    }, 75);
  }

  private buildAmbientGraph(
    ctx: AudioContext,
    destination: AudioNode,
    noiseBuffer: AudioBuffer,
  ): AmbientGraph {
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.connect(destination);

    // 1. Rain patter main body (warm filtered pink noise)
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = noiseBuffer;
    rainSource.loop = true;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 1400;
    rainLp.Q.value = 0.5;
    const rainBodyBp = ctx.createBiquadFilter();
    rainBodyBp.type = 'peaking';
    rainBodyBp.frequency.value = 780;
    rainBodyBp.Q.value = 0.8;
    rainBodyBp.gain.value = 4.0;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;
    rainSource.connect(rainLp);
    rainLp.connect(rainBodyBp);
    rainBodyBp.connect(rainGain);
    rainGain.connect(out);
    rainSource.start(now, Math.random() * 1.5);

    // 2. Rain soft drizzle shimmer
    const rainAirSource = ctx.createBufferSource();
    rainAirSource.buffer = noiseBuffer;
    rainAirSource.loop = true;
    const rainAirBp = ctx.createBiquadFilter();
    rainAirBp.type = 'bandpass';
    rainAirBp.frequency.value = 3100;
    rainAirBp.Q.value = 0.85;
    const rainAirGain = ctx.createGain();
    rainAirGain.gain.value = 0.0001;
    rainAirSource.connect(rainAirBp);
    rainAirBp.connect(rainAirGain);
    rainAirGain.connect(out);
    rainAirSource.start(now, Math.random() * 1.5);

    // 3. Seasonal & time-of-day breeze / wind bed with slow LFO modulation
    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;
    const windBp = ctx.createBiquadFilter();
    windBp.type = 'bandpass';
    windBp.frequency.value = 540;
    windBp.Q.value = 1.2;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0001;

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.11;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 140;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windBp.frequency);

    const windAmpLfo = ctx.createOscillator();
    windAmpLfo.type = 'sine';
    windAmpLfo.frequency.value = 0.075;
    const windAmpLfoGain = ctx.createGain();
    windAmpLfoGain.gain.value = 0.32;
    const windModGain = ctx.createGain();
    windModGain.gain.value = 1.0;
    windAmpLfo.connect(windAmpLfoGain);
    windAmpLfoGain.connect(windModGain.gain);

    windSource.connect(windBp);
    windBp.connect(windModGain);
    windModGain.connect(windGain);
    windGain.connect(out);
    windSource.start(now, Math.random() * 1.5);
    windLfo.start(now);
    windAmpLfo.start(now);

    // 4. Clear sunny ambient air bed
    const sunnyAirSource = ctx.createBufferSource();
    sunnyAirSource.buffer = noiseBuffer;
    sunnyAirSource.loop = true;
    const sunnyAirBp = ctx.createBiquadFilter();
    sunnyAirBp.type = 'bandpass';
    sunnyAirBp.frequency.value = 520;
    sunnyAirBp.Q.value = 0.55;
    const sunnyAirGain = ctx.createGain();
    sunnyAirGain.gain.value = 0.0001;
    sunnyAirSource.connect(sunnyAirBp);
    sunnyAirBp.connect(sunnyAirGain);
    sunnyAirGain.connect(out);
    sunnyAirSource.start(now, Math.random() * 1.5);

    // 5. Gentle distant daytime town ambiance bed (warm low-mid breath of town life)
    const townAmbienceSource = ctx.createBufferSource();
    townAmbienceSource.buffer = noiseBuffer;
    townAmbienceSource.loop = true;
    const townAmbienceBp = ctx.createBiquadFilter();
    townAmbienceBp.type = 'bandpass';
    townAmbienceBp.frequency.value = 340;
    townAmbienceBp.Q.value = 0.9;
    const townAmbienceGain = ctx.createGain();
    townAmbienceGain.gain.value = 0.0001;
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
        townAmbienceSource,
      ],
    };
  }

  private applyEnvironmentTargets(immediate: boolean): void {
    if (!this.ctx || !this.ambientGraph || !this.indoorFilter || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0.08 : 0.35;
    const g = this.ambientGraph;

    const isIndoor = this.env.mapId !== 'town';
    const isRainy = this.env.weather === 'rainy';
    const band = getTimeBand(this.env.timeMinutes);

    // Indoor acoustic muffling (cozy muffled sound through windows/roof)
    this.indoorFilter.frequency.setTargetAtTime(isIndoor ? 1350 : 18000, now, tau);
    g.out.gain.setTargetAtTime(isIndoor ? 0.52 : 1.0, now, tau);

    // Duck BGM gently in rain and at quiet night so rain, crickets & owl stay clear
    const bgmLevel = isRainy ? 0.105 : band === 'night' ? 0.115 : band === 'dusk' ? 0.135 : 0.15;
    this.bgmGain.gain.setTargetAtTime(bgmLevel, now, tau);

    // Steady rain bed layered cleanly regardless of time of day (slightly warmer/softer at night)
    const rainBody = isRainy ? (band === 'night' ? 0.135 : 0.155) : 0.0001;
    const rainShimmer = isRainy ? (band === 'night' ? 0.032 : 0.044) : 0.0001;
    g.rainGain.gain.setTargetAtTime(rainBody, now, tau);
    g.rainAirGain.gain.setTargetAtTime(rainShimmer, now, tau);

    // Clear-air & daytime distant town ambiance modulated by time of day
    const sunnyAirLevel = isRainy
      ? 0.003
      : band === 'morning'
        ? 0.022
        : band === 'afternoon'
          ? 0.024
          : band === 'dusk'
            ? 0.015
            : 0.008;
    g.sunnyAirGain.gain.setTargetAtTime(sunnyAirLevel, now, tau);

    const townLevel = isRainy
      ? 0.0001
      : band === 'afternoon'
        ? 0.024
        : band === 'morning'
          ? 0.014
          : band === 'dusk'
            ? 0.009
            : 0.0001;
    const townFreq = band === 'afternoon' ? 360 : band === 'morning' ? 420 : 300;
    g.townAmbienceBp.frequency.setTargetAtTime(townFreq, now, tau);
    g.townAmbienceGain.gain.setTargetAtTime(townLevel, now, tau);

    // Seasonal breeze character modulated by time of day (calmer at dusk, hushed soft wind at night)
    const breeze = {
      spring: { freq: 540, q: 1.05, gain: isRainy ? 0.012 : 0.032, lfoFreq: 150, lfoAmp: 0.25 },
      summer: { freq: 680, q: 0.9, gain: isRainy ? 0.01 : 0.026, lfoFreq: 130, lfoAmp: 0.22 },
      autumn: { freq: 1120, q: 1.35, gain: isRainy ? 0.016 : 0.046, lfoFreq: 340, lfoAmp: 0.34 },
      winter: { freq: 420, q: 1.9, gain: isRainy ? 0.02 : 0.056, lfoFreq: 190, lfoAmp: 0.35 },
    }[this.env.season];

    const timeWindFreqMul =
      band === 'night' ? 0.68 : band === 'dusk' ? 0.84 : band === 'morning' ? 1.06 : 1.0;
    const timeWindGainMul =
      band === 'night' ? 0.65 : band === 'dusk' ? 0.78 : band === 'afternoon' ? 1.05 : 0.95;

    g.windBp.frequency.setTargetAtTime(clampFreq(breeze.freq * timeWindFreqMul), now, tau);
    g.windBp.Q.setTargetAtTime(breeze.q, now, tau);
    g.windGain.gain.setTargetAtTime(Math.max(0.0001, breeze.gain * timeWindGainMul), now, tau);
    g.windLfoGain.gain.setTargetAtTime(breeze.lfoFreq * timeWindFreqMul, now, tau);
    g.windAmpLfoGain.gain.setTargetAtTime(breeze.lfoAmp, now, tau);
  }

  private rescheduleAmbientSoon(delayMs: number): void {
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

  private tickAmbientScheduler(): void {
    if (!this.enabled || !this.ctx || !this.ambientGraph) return;

    if (this.ctx.state !== 'running') {
      this.rescheduleAmbientSoon(500);
      return;
    }

    const { season, weather, timeMinutes } = this.env;
    const band = getTimeBand(timeMinutes);
    const isRainy = weather === 'rainy';

    if (isRainy) {
      // Steady raindrop plinks regardless of time of day
      this.playRainDrop(0.03 + Math.random() * 0.025);
      if (Math.random() < 0.42) {
        this.playRainDrop(0.018 + Math.random() * 0.018, 0.14 + Math.random() * 0.22);
      }
      // Subtle time-of-day + seasonal background cue layered softly beneath rain
      if (Math.random() < 0.22) {
        this.triggerSeasonalVoice(season, band, 0.34);
      }
      this.rescheduleAmbientSoon(420 + Math.random() * 760);
      return;
    }

    // Clear weather: full time-of-day + season soundscape
    this.triggerSeasonalVoice(season, band, 1.0);

    let nextDelay = 2300;
    if (band === 'morning') {
      nextDelay = season === 'winter' ? 2200 + Math.random() * 2000 : 1450 + Math.random() * 1900;
    } else if (band === 'afternoon') {
      nextDelay = season === 'summer' ? 1900 + Math.random() * 2100 : 2300 + Math.random() * 2300;
    } else if (band === 'dusk') {
      nextDelay = season === 'autumn' || season === 'summer'
        ? 1650 + Math.random() * 1950
        : 2200 + Math.random() * 2200;
    } else {
      // Night: calm, unhurried rhythm
      nextDelay = 1900 + Math.random() * 2300;
    }

    this.rescheduleAmbientSoon(nextDelay);
  }

  private triggerSeasonalVoice(season: SeasonKind, band: TimeBand, intensity: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const nowMs = performance.now();

    // ---- 1. MORNING (あさ): Lively morning birdsong & sparrows ----
    if (band === 'morning') {
      const r = Math.random();
      if (season === 'spring') {
        if (r < 0.4) this.playWarblerSong(0.048 * intensity);
        else if (r < 0.72) this.playSparrowChirps(0.046 * intensity, 2 + Math.floor(Math.random() * 3));
        else this.playMorningBirdTrill(0.04 * intensity);
      } else if (season === 'summer') {
        if (r < 0.42) this.playSparrowChirps(0.044 * intensity, 2 + Math.floor(Math.random() * 3));
        else if (r < 0.72) this.playMorningBirdTrill(0.038 * intensity);
        else this.playCicadaMinmin(0.026 * intensity);
      } else if (season === 'autumn') {
        if (r < 0.5) this.playSparrowChirps(0.042 * intensity, 2 + Math.floor(Math.random() * 2));
        else if (r < 0.8) this.playMorningBirdTrill(0.036 * intensity);
        else this.playBreezeSwell(1180, 0.036 * intensity, 1.0);
      } else {
        // Winter morning: crisp sparrow chirps + clear air chime
        if (r < 0.52) this.playSparrowChirps(0.036 * intensity, 2);
        else if (r < 0.8) this.playWinterAirChime(0.022 * intensity);
        else this.playBreezeSwell(460, 0.038 * intensity, 1.2);
      }
      return;
    }

    // ---- 2. DAY / AFTERNOON (ひる): Gentle breeze, distant town ambiance, summer cicadas ----
    if (band === 'afternoon') {
      const r = Math.random();
      if (season === 'summer') {
        if (r < 0.48) this.playCicadaMinmin(0.04 * intensity);
        else if (r < 0.82) this.playCicadaTsuku(0.035 * intensity);
        else this.playBreezeSwell(660, 0.032 * intensity, 1.15);
      } else if (season === 'spring') {
        if (r < 0.36) this.playSparrowChirps(0.036 * intensity, 2);
        else if (r < 0.64) this.playWarblerSong(0.038 * intensity);
        else this.playBreezeSwell(560, 0.034 * intensity, 1.25);
      } else if (season === 'autumn') {
        if (r < 0.48) this.playBreezeSwell(1380, 0.042 * intensity, 1.15);
        else if (r < 0.76) this.playSparrowChirps(0.032 * intensity, 2);
        else this.playSuzumushiBell(0.026 * intensity);
      } else {
        // Winter afternoon
        if (r < 0.55) this.playBreezeSwell(420, 0.042 * intensity, 1.35);
        else this.playWinterAirChime(0.022 * intensity);
      }
      return;
    }

    // ---- 3. EVENING (ゆうがた): Warm evening chimes/bell motif, calmer breeze, autumn insects ----
    if (band === 'dusk') {
      // Gentle town evening bell motif with cooldown (~14s) so it feels warm and unhurried
      if (nowMs - this.lastEveningChimeAt > 14000 && Math.random() < 0.42) {
        this.lastEveningChimeAt = nowMs;
        this.playEveningChime(0.036 * intensity);
        return;
      }

      const r = Math.random();
      if (season === 'autumn') {
        if (r < 0.45) this.playSuzumushiBell(0.038 * intensity);
        else if (r < 0.78) this.playMatsumushiChirp(0.036 * intensity);
        else this.playBreezeSwell(980, 0.032 * intensity, 1.2);
      } else if (season === 'summer') {
        if (r < 0.52) this.playHigurashiChime(0.036 * intensity);
        else if (r < 0.82) this.playNightCricket(0.028 * intensity);
        else this.playBreezeSwell(560, 0.028 * intensity, 1.1);
      } else if (season === 'spring') {
        if (r < 0.45) this.playBreezeSwell(480, 0.032 * intensity, 1.25);
        else this.playSparrowChirps(0.028 * intensity, 1 + Math.floor(Math.random() * 2));
      } else {
        if (r < 0.55) this.playBreezeSwell(390, 0.036 * intensity, 1.35);
        else this.playWinterAirChime(0.02 * intensity);
      }
      return;
    }

    // ---- 4. NIGHT (よる): Quiet night crickets/bell-crickets, distant owl hoot, soft night wind ----
    if (nowMs - this.lastOwlHootAt > 11000 && Math.random() < 0.28) {
      this.lastOwlHootAt = nowMs;
      this.playOwlHoot(0.038 * intensity);
      return;
    }

    const r = Math.random();
    if (season === 'autumn') {
      if (r < 0.42) this.playSuzumushiBell(0.038 * intensity);
      else if (r < 0.74) this.playMatsumushiChirp(0.034 * intensity);
      else if (r < 0.9) this.playNightCricket(0.032 * intensity);
      else this.playBreezeSwell(360, 0.03 * intensity, 1.45);
    } else if (season === 'summer') {
      if (r < 0.52) this.playNightCricket(0.036 * intensity);
      else if (r < 0.8) this.playSuzumushiBell(0.028 * intensity);
      else this.playBreezeSwell(380, 0.026 * intensity, 1.35);
    } else if (season === 'spring') {
      if (r < 0.55) this.playNightCricket(0.028 * intensity);
      else this.playBreezeSwell(360, 0.028 * intensity, 1.4);
    } else {
      // Winter night: soft hushed night wind + occasional crystalline chime
      if (r < 0.62) this.playBreezeSwell(330, 0.034 * intensity, 1.55);
      else this.playWinterAirChime(0.018 * intensity);
    }
  }

  // ---------- Procedural Nature & Weather Voices ----------

  private playRainDrop(volume: number, delay = 0): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime + delay;
    const baseFreq = 580 + Math.random() * 720;
    const dur = 0.055 + Math.random() * 0.03;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(clampFreq(baseFreq), now);
    osc.frequency.exponentialRampToValueAtTime(clampFreq(baseFreq * 1.42), now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(this.ambientGraph.out);
    osc.start(now);
    osc.stop(now + dur + 0.015);
  }

  private playSparrowChirps(volume: number, count: number): void {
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

      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(f0), now);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(f0 * 1.24), now + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(f0 * 0.92), now + dur);

      mod.type = 'sine';
      mod.frequency.setValueAtTime(32, now);
      modGain.gain.setValueAtTime(55, now);
      mod.connect(modGain);
      modGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(this.ambientGraph.out);
      osc.start(now);
      mod.start(now);
      osc.stop(now + dur + 0.015);
      mod.stop(now + dur + 0.015);
    }
  }

  private playWarblerSong(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const out = this.ambientGraph.out;

    // Gentle sustained "hoo~" whistle
    const osc1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    osc1.type = 'sine';
    const root = 1560 + Math.random() * 140;
    osc1.frequency.setValueAtTime(clampFreq(root), now);
    osc1.frequency.exponentialRampToValueAtTime(clampFreq(root * 1.08), now + 0.24);
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(volume * 0.72, now + 0.05);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);
    osc1.connect(g1);
    g1.connect(out);
    osc1.start(now);
    osc1.stop(now + 0.29);

    // Melodic "ho-ke-kyo" chirps
    const phrases = [
      { t: 0.34, fStart: 1880, fEnd: 2380, dur: 0.08 },
      { t: 0.45, fStart: 2050, fEnd: 2680, dur: 0.09 },
      { t: 0.57, fStart: 2240, fEnd: 3020, dur: 0.14 },
    ];
    for (const p of phrases) {
      const t0 = now + p.t;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(p.fStart), t0);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(p.fEnd), t0 + p.dur * 0.7);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(p.fEnd * 0.94), t0 + p.dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t0);
      osc.stop(t0 + p.dur + 0.015);
    }
  }

  private playCicadaMinmin(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const dur = 1.45 + Math.random() * 0.45;
    const baseFreq = 3450 + Math.random() * 350;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(clampFreq(baseFreq), now);
    osc.frequency.linearRampToValueAtTime(clampFreq(baseFreq * 1.05), now + dur * 0.35);
    osc.frequency.exponentialRampToValueAtTime(clampFreq(baseFreq * 0.82), now + dur);

    // Warm bandpass so cicada buzz sounds organic, never harsh
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(clampFreq(baseFreq), now);
    bp.Q.value = 2.6;

    // Rhythmic "min-min-min-min" AM pulse (~11 Hz) on dedicated gain stage
    const amStage = this.ctx.createGain();
    amStage.gain.value = 0.62;
    const amOsc = this.ctx.createOscillator();
    amOsc.type = 'sine';
    amOsc.frequency.setValueAtTime(10.5 + Math.random() * 2, now);
    const amDepth = this.ctx.createGain();
    amDepth.gain.value = 0.38;
    amOsc.connect(amDepth);
    amDepth.connect(amStage.gain);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + 0.22);
    env.gain.setValueAtTime(volume, now + dur - 0.38);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(bp);
    bp.connect(amStage);
    amStage.connect(env);
    env.connect(this.ambientGraph.out);

    osc.start(now);
    amOsc.start(now);
    osc.stop(now + dur + 0.02);
    amOsc.stop(now + dur + 0.02);
  }

  private playCicadaTsuku(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const cycles = 4;
    const out = this.ambientGraph.out;

    for (let i = 0; i < cycles; i++) {
      const t0 = now + i * 0.28;
      const notes = [
        { dt: 0, f: 3250, d: 0.06 },
        { dt: 0.075, f: 3750, d: 0.06 },
        { dt: 0.15, f: 4120, d: 0.09 },
      ];
      for (const n of notes) {
        const ts = t0 + n.dt;
        const osc = this.ctx.createOscillator();
        const bp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(clampFreq(n.f), ts);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(n.f * 0.88), ts + n.d);
        bp.type = 'bandpass';
        bp.frequency.value = n.f;
        bp.Q.value = 2.4;
        gain.gain.setValueAtTime(0.0001, ts);
        gain.gain.linearRampToValueAtTime(volume * 0.85, ts + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, ts + n.d);
        osc.connect(bp);
        bp.connect(gain);
        gain.connect(out);
        osc.start(ts);
        osc.stop(ts + n.d + 0.015);
      }
    }
  }

  private playHigurashiChime(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const out = this.ambientGraph.out;
    const count = 6;
    for (let i = 0; i < count; i++) {
      const ts = now + i * 0.13;
      const f = 3300 - i * 115;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(f), ts);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(f * 0.92), ts + 0.1);
      gain.gain.setValueAtTime(0.0001, ts);
      gain.gain.linearRampToValueAtTime(volume * (1 - i * 0.08), ts + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, ts + 0.11);
      osc.connect(gain);
      gain.connect(out);
      osc.start(ts);
      osc.stop(ts + 0.12);
    }
  }

  private playNightCricket(volume: number): void {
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
        osc.type = 'sine';
        osc.frequency.setValueAtTime(clampFreq(freq), ts);
        gain.gain.setValueAtTime(0.0001, ts);
        gain.gain.linearRampToValueAtTime(volume, ts + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, ts + 0.036);
        osc.connect(gain);
        gain.connect(out);
        osc.start(ts);
        osc.stop(ts + 0.045);
      }
    }
  }

  private playSuzumushiBell(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const dur = 0.9 + Math.random() * 0.45;
    const freq = 4150 + Math.random() * 240;

    // Dual detuned bell sines + crisp AM flutter ("ri-ri-ri-ri...")
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = 'sine';
    oscB.type = 'sine';
    oscA.frequency.setValueAtTime(clampFreq(freq), now);
    oscB.frequency.setValueAtTime(clampFreq(freq * 1.008), now);

    const amStage = this.ctx.createGain();
    amStage.gain.value = 0.58;
    const am = this.ctx.createOscillator();
    am.type = 'sine';
    am.frequency.setValueAtTime(24 + Math.random() * 4, now);
    const amGain = this.ctx.createGain();
    amGain.gain.value = 0.42;
    am.connect(amGain);
    amGain.connect(amStage.gain);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume * 0.72, now + 0.08);
    env.gain.setValueAtTime(volume * 0.72, now + dur - 0.25);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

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

  private playMatsumushiChirp(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const out = this.ambientGraph.out;
    // "chin-chi-ro-rin" melodic insect pulses
    const notes = [
      { dt: 0, f: 3420, d: 0.055 },
      { dt: 0.085, f: 3680, d: 0.045 },
      { dt: 0.145, f: 3540, d: 0.045 },
      { dt: 0.21, f: 3820, d: 0.14 },
    ];
    for (const n of notes) {
      const ts = now + n.dt;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(n.f), ts);
      gain.gain.setValueAtTime(0.0001, ts);
      gain.gain.linearRampToValueAtTime(volume, ts + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0001, ts + n.d);
      osc.connect(gain);
      gain.connect(out);
      osc.start(ts);
      osc.stop(ts + n.d + 0.015);
    }
  }

  private playWinterAirChime(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const out = this.ambientGraph.out;
    const pentatonic = [1318.5, 1567.98, 1760.0, 2093.0, 2349.32];
    const count = 1 + (Math.random() < 0.45 ? 1 : 0);

    for (let i = 0; i < count; i++) {
      const ts = now + i * 0.32;
      const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(freq), ts);
      gain.gain.setValueAtTime(0.0001, ts);
      gain.gain.linearRampToValueAtTime(volume, ts + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, ts + 1.15);
      osc.connect(gain);
      gain.connect(out);
      osc.start(ts);
      osc.stop(ts + 1.2);
    }
  }

  private playBreezeSwell(centerHz: number, volume: number, duration: number): void {
    if (!this.ctx || !this.ambientGraph || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(clampFreq(centerHz * 0.85), now);
    bp.frequency.linearRampToValueAtTime(clampFreq(centerHz * 1.2), now + duration * 0.5);
    bp.frequency.linearRampToValueAtTime(clampFreq(centerHz * 0.9), now + duration);
    bp.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.42);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ambientGraph.out);
    src.start(now, Math.random() * 1.5);
    src.stop(now + duration + 0.02);
  }

  private playMorningBirdTrill(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const out = this.ambientGraph.out;
    // Cheerful ascending-descending morning songbird phrase
    const base = 2600 + Math.random() * 480;
    const phrases = [
      { dt: 0, f0: base, f1: base * 1.28, d: 0.085 },
      { dt: 0.11, f0: base * 1.18, f1: base * 1.42, d: 0.085 },
      { dt: 0.22, f0: base * 1.32, f1: base * 1.05, d: 0.13 },
    ];
    for (const p of phrases) {
      const t0 = now + p.dt;
      const osc = this.ctx.createOscillator();
      const vib = this.ctx.createOscillator();
      const vibGain = this.ctx.createGain();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(p.f0), t0);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(p.f1), t0 + p.d);

      vib.type = 'sine';
      vib.frequency.setValueAtTime(28, t0);
      vibGain.gain.setValueAtTime(42, t0);
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + p.d);

      osc.connect(gain);
      gain.connect(out);
      osc.start(t0);
      vib.start(t0);
      osc.stop(t0 + p.d + 0.015);
      vib.stop(t0 + p.d + 0.015);
    }
  }

  private playEveningChime(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const out = this.ambientGraph.out;
    // Warm, gentle nostalgic 4-note town evening bell motif (original pentatonic phrase)
    const notes = [
      { dt: 0.0, freq: 587.33, dur: 0.95 }, // D5
      { dt: 0.52, freq: 523.25, dur: 0.95 }, // C5
      { dt: 1.04, freq: 440.0, dur: 1.05 }, // A4
      { dt: 1.62, freq: 392.0, dur: 1.45 }, // G4
    ];
    for (const n of notes) {
      const t0 = now + n.dt;
      const fundamental = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const ovGain = this.ctx.createGain();

      fundamental.type = 'sine';
      fundamental.frequency.setValueAtTime(clampFreq(n.freq), t0);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(clampFreq(n.freq * 2.0), t0);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t0);
      lp.Q.value = 0.7;

      ovGain.gain.setValueAtTime(0.22, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);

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

  private playOwlHoot(volume: number): void {
    if (!this.ctx || !this.ambientGraph) return;
    const now = this.ctx.currentTime;
    const out = this.ambientGraph.out;
    // Soft distant owl: "hoo... hoo-hoo"
    const root = 370 + Math.random() * 35;
    const hoots = [
      { dt: 0.0, f0: root * 1.06, f1: root * 0.96, dur: 0.42, amp: 0.9 },
      { dt: 0.62, f0: root * 1.02, f1: root * 0.92, dur: 0.24, amp: 0.72 },
      { dt: 0.94, f0: root * 0.98, f1: root * 0.86, dur: 0.48, amp: 0.85 },
    ];
    for (const h of hoots) {
      const t0 = now + h.dt;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(h.f0), t0);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(h.f1), t0 + h.dur);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(720, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(volume * h.amp, t0 + 0.065);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + h.dur);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      osc.start(t0);
      osc.stop(t0 + h.dur + 0.03);
    }
  }

  // ==================== SFX ====================

  playStep(): void {
    const now = performance.now();
    if (now - this.lastStepTime < 280) return;
    this.lastStepTime = now;
    if (!this.enabled) return;
    if (!this.playBuffer(this.sfxBuffers.step, 0.22)) {
      this.playTone(185 + (Math.random() * 25 - 12), 0.055, 'triangle', 0.02, 0, 120);
    }
  }

  playExamine(): void {
    this.playTone(587.33, 0.1, 'sine', 0.07, 0);
    this.playTone(783.99, 0.14, 'sine', 0.07, 0.06);
  }

  playDiscovery(): void {
    if (!this.enabled) return;
    if (!this.playBuffer(this.sfxBuffers.discovery, 0.42)) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this.playTone(n, 0.24, 'triangle', 0.085, i * 0.08);
      });
    }
  }

  playTalk(): void {
    if (!this.enabled) return;
    if (!this.playBuffer(this.sfxBuffers.talk, 0.36)) {
      this.playTone(440 + Math.random() * 140, 0.07, 'sine', 0.055, 0);
    }
  }

  playSwitch(): void {
    if (!this.enabled) return;
    if (!this.playBuffer(this.sfxBuffers.switch, 0.4)) {
      this.playTone(392.0, 0.12, 'triangle', 0.07, 0, 587.33);
      this.playTone(783.99, 0.18, 'sine', 0.065, 0.08);
    }
  }

  playUiClick(): void {
    this.playTone(620, 0.07, 'sine', 0.05, 0);
  }

  playSeasonSwitch(season: SeasonKind): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const notesBySeason: Record<SeasonKind, number[]> = {
      spring: [523.25, 659.25, 783.99, 987.77],
      summer: [587.33, 739.99, 880.0, 1174.66],
      autumn: [659.25, 523.25, 440.0, 523.25],
      winter: [1046.5, 1318.51, 1567.98],
    };
    const notes = notesBySeason[season];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.16, 'sine', 0.045, idx * 0.055);
    });
  }

  playWeatherSwitch(weather: WeatherKind): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (weather === 'rainy') {
      // Gentle water-drop cascade
      const drops = [920, 1160, 780];
      drops.forEach((f, idx) => {
        this.playTone(f, 0.09, 'sine', 0.045, idx * 0.065, f * 1.35);
      });
    } else {
      // Bright sunbeam shimmer
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        this.playTone(f, 0.18, 'triangle', 0.045, idx * 0.05);
      });
    }
  }

  playTimeSwitch(timeMinutes: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const band = getTimeBand(timeMinutes);
    const notesByBand: Record<TimeBand, number[]> = {
      morning: [659.25, 783.99, 1046.5],
      afternoon: [523.25, 659.25, 783.99],
      dusk: [587.33, 523.25, 440.0],
      night: [440.0, 392.0, 329.63],
    };
    notesByBand[band].forEach((f, idx) => {
      this.playTone(f, 0.18, 'sine', 0.04, idx * 0.06);
    });
  }
}
