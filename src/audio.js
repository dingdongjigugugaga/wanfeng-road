/**
 * 晚风路的程序化环境声：晚风、江水、远处的人家、轻柔的铺底和弦与零星风铃。
 * 全部用 Web Audio API 实时合成，没有外部音频文件。
 */

const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const CHORDS = [
  { notes: [50, 57, 61, 64, 69], dur: 13.0 }, // Dmaj9
  { notes: [47, 54, 57, 62, 66], dur: 13.0 }, // Bm7
  { notes: [43, 50, 54, 59, 62, 66], dur: 13.0 }, // Gmaj7
  { notes: [45, 52, 57, 59, 64, 69], dur: 13.0 }, // Asus2
];
const CHIME_NOTES = [74, 76, 78, 81, 83, 86, 88]; // D major pentatonic, upper register

export class Ambience {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.ready = false;
    this.master = null;
    this.windGain = null;
    this.riverGain = null;
    this.padBus = null;
    this.chimeBus = null;
    this.noiseBuffer = null;
    this.nextChordTime = 0;
    this.chordIndex = 0;
    this.nextChimeTime = 0;
    this.nextHornTime = 0;
    this.nextBellTime = 0;
    this.chimeCount = 0;
    this.pendingDisable = null;
    this._fallbackStart = 0;
    // 天气：雨声 / 风雨增益，setWeather() 平滑驱动
    this.rainGain = null;
    this.rainHissGain = null;
    this.rainLevel = 0;
    this.rainTarget = 0;
    this.rainSwell = 1; // 雨势起伏：远雨 / 中雨 / 近处雨点分层随它呼吸
    this.indoorLevel = 0; // 室内程度：雨声变闷变小（屋顶雨声）
    this.indoorTarget = 0;
    this._rainPatFilter = null;
    this._rainPatLow = null;
    this._rainPatGain = null;
    this._rainMidFilter = null;
    this._rainMidGain = null;
    this._rainBedGain = null;
    this._rainBodyGain = null;
    this._rainWide = null;
    this.nextDripTime = 0;
    this.windLevel = 0;
    this.windTarget = 0;
    this.gustLevel = 1; // 阵风系数：让风声一阵一阵地起伏
    this.gustTarget = 1;
    this._windHowlGain = null;
    this._windHowlFilter = null;
    this.nextThunder = 0;
    // 夜色：夜间静化 / 夜枭 / 摇橹水声，setNight() 驱动
    this.nightLevel = 0;
    this.nightTarget = 0;
    this._padBase = null;
    this._chimeBase = null;
    this._nightCritterBase = null;
    this.nextOwlTime = 0;
    this.nextOarTime = 0;
    // 雨夜手机 + 耳机：0..1，雨声留在前景，风声 / 铺底 / 风铃让位给音乐
    this.headphoneLevel = 0;
    this.headphoneTarget = 0;
    // 去有风的地方：0..1。城市环境声整体淡出，风谷的谷风 / 草叶 / 轻风铃 / 鸟鸣淡入
    this.windyLevel = 0;
    this.windyTarget = 0;
    this.valleySwell = 1;
    this._valleyBus = null;
    this._valleyWindGain = null;
    this._valleyAirGain = null;
    this._valleyGrassGain = null;
    this.nextValleyChime = 0;
    this.nextValleyBird = 0;
  }

  get state() {
    return this.ctx ? this.ctx.state : 'closed';
  }

  async enable() {
    this.enabled = true;
    if (this.pendingDisable) {
      clearTimeout(this.pendingDisable);
      this.pendingDisable = null;
    }
    if (!this.ctx) this._build();
    if (!this.ctx) return false;
    try {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
    } catch {
      /* ignore */
    }
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.82, now, 0.6);
    return true;
  }

  disable() {
    this.enabled = false;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.0, now, 0.25);
    if (this.pendingDisable) clearTimeout(this.pendingDisable);
    this.pendingDisable = setTimeout(() => {
      if (!this.enabled && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }, 900);
  }

  async toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    await this.enable();
    return true;
  }

  _build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'playback' });
    } catch {
      try {
        this.ctx = new AC();
      } catch {
        this.ctx = null;
        return;
      }
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.05;
    comp.release.value = 0.4;
    this.master.connect(comp).connect(ctx.destination);

    // shared noise buffer (4s of pink-ish noise)
    const sr = ctx.sampleRate;
    const len = sr * 4;
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099;
      b1 = 0.963 * b1 + white * 0.2965;
      b2 = 0.57 * b2 + white * 1.0526;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
    }
    this.noiseBuffer = buf;

    // --- reverb impulse (soft, short hall) ---
    const irLen = Math.floor(sr * 2.8);
    const ir = ctx.createBuffer(2, irLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        const t = i / irLen;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (1 - 0.4 * Math.sin(t * 40 + ch));
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    convolver.connect(wet).connect(this.master);
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 1;
    this.reverbIn.connect(convolver);

    // --- wind ---
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 380;
    windFilter.Q.value = 0.4;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.09;
    windSrc.connect(windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();
    this._lfo(0.055, 0.035, this.windGain.gain, 0.09);
    this._lfo(0.13, 0.014, this.windGain.gain, 0.09);

    // high breeze through the trees
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = buf;
    breezeSrc.loop = true;
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 1500;
    breezeFilter.Q.value = 0.5;
    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.018;
    breezeSrc.connect(breezeFilter).connect(breezeGain).connect(this.master);
    breezeSrc.start();
    this._lfo(0.09, 0.012, breezeGain.gain, 0.02);

    // gusty wind howl: a narrow band of noise that rises and falls with gusts
    const howlSrc = ctx.createBufferSource();
    howlSrc.buffer = buf;
    howlSrc.loop = true;
    const howlFilter = ctx.createBiquadFilter();
    howlFilter.type = 'bandpass';
    howlFilter.frequency.value = 520;
    howlFilter.Q.value = 1.3;
    const howlGain = ctx.createGain();
    howlGain.gain.value = 0;
    howlSrc.connect(howlFilter).connect(howlGain).connect(this.master);
    howlSrc.start();
    this._windHowlFilter = howlFilter;
    this._windHowlGain = howlGain;

    // --- river lapping ---
    const riverSrc = ctx.createBufferSource();
    riverSrc.buffer = buf;
    riverSrc.loop = true;
    const riverFilter = ctx.createBiquadFilter();
    riverFilter.type = 'bandpass';
    riverFilter.frequency.value = 920;
    riverFilter.Q.value = 0.65;
    this.riverGain = ctx.createGain();
    this.riverGain.gain.value = 0.035;
    riverSrc.connect(riverFilter).connect(this.riverGain).connect(this.master);
    riverSrc.start();
    this._lfo(0.17, 0.016, this.riverGain.gain, 0.035);
    this._lfo(0.31, 0.008, this.riverGain.gain, 0.035);

    // --- buses ---
    this.padBus = ctx.createGain();
    this.padBus.gain.value = 0.75;
    this.padBus.connect(this.master);
    const padSend = ctx.createGain();
    padSend.gain.value = 0.5;
    this.padBus.connect(padSend).connect(this.reverbIn);

    // --- rain: 立体声宽雨幕 + 四层叠加 + 总线柔化 ---
    // 雨声专用立体声噪声（左右独立粉噪），比单声道共用噪声更宽、更自然
    const wide = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = wide.getChannelData(ch);
      let w0 = 0, w1 = 0, w2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        w0 = 0.99765 * w0 + white * 0.099;
        w1 = 0.963 * w1 + white * 0.2965;
        w2 = 0.57 * w2 + white * 1.0526;
        d[i] = (w0 + w1 + w2 + white * 0.1848) * 0.2;
      }
    }
    this._rainWide = wide;

    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    // 雨声总线做三件事：切掉 95Hz 以下浑浊低频、2.4kHz 以上高频衰减 5.5dB 去掉刺耳白噪感、
    // 5200Hz 低通收掉「沙沙」毛刺，再送一点点混响 —— 听起来更像远处连成一片的雨，而不是噪声发生器。
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 95;
    rainHp.Q.value = 0.5;
    const rainAir = ctx.createBiquadFilter();
    rainAir.type = 'highshelf';
    rainAir.frequency.value = 2400;
    rainAir.gain.value = -5.5;
    this._rainAir = rainAir;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 5200;
    rainLp.Q.value = 0.3;
    this.rainGain.connect(rainHp).connect(rainAir).connect(rainLp).connect(this.master);
    const rainSend = ctx.createGain();
    rainSend.gain.value = 0.14;
    rainLp.connect(rainSend).connect(this.reverbIn);

    const rainSource = (rate) => {
      const s = ctx.createBufferSource();
      s.buffer = wide;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start();
      return s;
    };

    // 1) 远处雨幕：低通 560Hz 的柔和宽雨声，负责「雨下大了」的整体包围感
    {
      const src = rainSource(0.94);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 140;
      hp.Q.value = 0.4;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 560;
      lp.Q.value = 0.35;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(hp).connect(lp).connect(g).connect(this.rainGain);
      this._rainBedGain = g;
    }
    // 2) 中景雨帘：约 1.1kHz 带通，带缓慢左右漂移，雨幕有宽有窄
    {
      const src = rainSource(1.07);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 0.32;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3000;
      lp.Q.value = 0.3;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(bp).connect(lp);
      let tail = lp;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        lp.connect(p);
        tail = p;
        this._lfo(0.043, 0.16, p.pan, 0);
        this._lfo(0.019, 0.07, p.pan, 0);
      }
      tail.connect(g).connect(this.rainGain);
      this._rainMidFilter = bp;
      this._rainMidGain = g;
    }
    // 3) 近处雨点 / 伞面滴答：2.3kHz 带通再经 3.6kHz 低通收柔，左右缓慢摆动
    {
      const src = rainSource(1.23);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2350;
      bp.Q.value = 0.55;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3600;
      lp.Q.value = 0.4;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(bp).connect(lp);
      let tail = lp;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        lp.connect(p);
        tail = p;
        this._lfo(0.061, 0.24, p.pan, 0);
        this._lfo(0.027, 0.1, p.pan, 0);
      }
      tail.connect(g).connect(this.rainGain);
      this._rainPatFilter = bp;
      this._rainPatLow = lp;
      this._rainPatGain = g;
    }
    // 4) 贴地的低音雨脚：320Hz 以下的一层薄薄的暖底，填住低频、不轰头
    {
      const src = rainSource(0.78);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      lp.Q.value = 0.2;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(lp).connect(g).connect(this.rainGain);
      this._rainBodyGain = g;
    }
    this.rainHissGain = this._rainBedGain;
    this.nextDripTime = ctx.currentTime + 0.8;

    // --- 去有风的地方：山谷风 / 高空风 / 草叶沙沙（独立 valleyBus，城市层会随 windyLevel 淡出）---
    this._valleyBus = ctx.createGain();
    this._valleyBus.gain.value = 1;
    this._valleyBus.connect(this.master);
    const valleySend = ctx.createGain();
    valleySend.gain.value = 0.55;
    this._valleyBus.connect(valleySend).connect(this.reverbIn);
    {
      // 低频谷风：宽阔柔和，一阵一阵
      const src = ctx.createBufferSource();
      src.buffer = wide;
      src.loop = true;
      src.playbackRate.value = 0.52;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 360;
      lp.Q.value = 0.32;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 70;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(hp).connect(lp).connect(g).connect(this._valleyBus);
      src.start();
      this._valleyWindGain = g;
    }
    {
      // 中频高空风：带一点左右移动
      const src = ctx.createBufferSource();
      src.buffer = wide;
      src.loop = true;
      src.playbackRate.value = 0.81;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 620;
      bp.Q.value = 0.55;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(bp);
      let tail = bp;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        bp.connect(p);
        tail = p;
        this._lfo(0.052, 0.34, p.pan, 0);
        this._lfo(0.021, 0.18, p.pan, 0);
      }
      tail.connect(g).connect(this._valleyBus);
      src.start();
      this._valleyAirGain = g;
    }
    {
      // 草叶 / 树叶沙沙：只留 1.8k~4k 的柔和摩擦声
      const src = ctx.createBufferSource();
      src.buffer = wide;
      src.loop = true;
      src.playbackRate.value = 1.37;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2300;
      bp.Q.value = 0.42;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4300;
      lp.Q.value = 0.3;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(bp).connect(lp);
      let tail = lp;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        lp.connect(p);
        tail = p;
        this._lfo(0.083, 0.42, p.pan, 0);
        this._lfo(0.034, 0.2, p.pan, 0);
      }
      tail.connect(g).connect(this._valleyBus);
      src.start();
      this._valleyGrassGain = g;
    }

    // wind gains: weather raises the existing wind + breeze beds
    this._windBase = this.windGain.gain.value;
    this._breezeBase = breezeGain.gain.value;
    this._breezeGain = breezeGain;
    this._riverBase = this.riverGain.gain.value;
    this._padBase = this.padBus.gain.value;

    this.chimeBus = ctx.createGain();
    this.chimeBus.gain.value = 0.85;
    this.chimeBus.connect(this.master);
    const chimeSend = ctx.createGain();
    chimeSend.gain.value = 0.6;
    this.chimeBus.connect(chimeSend).connect(this.reverbIn);
    this._chimeBase = this.chimeBus.gain.value;

    const now = ctx.currentTime;
    this.nextChordTime = now + 0.3;
    this.nextChimeTime = now + 5.5;
    this.nextHornTime = now + 9.0;
    this.nextBellTime = now + 6.0;
    this.nextValleyChime = now + 1.4;
    this.nextValleyBird = now + 2.2;
    this.chordIndex = 0;
    this.ready = true;
  }

  _lfo(freq, depth, targetParam, base) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = depth;
    osc.connect(g).connect(targetParam);
    targetParam.value = base;
    osc.start();
  }

  _scheduleChord(at, chord) {
    const ctx = this.ctx;
    const attack = 3.0;
    const release = 3.4;
    const hold = chord.dur;
    chord.notes.forEach((m, idx) => {
      const f = midiToHz(m);
      const pan = ((idx / Math.max(1, chord.notes.length - 1)) * 2 - 1) * 0.55;
      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (panner) panner.pan.value = pan;
      const voice = ctx.createGain();
      voice.gain.value = 0;
      voice.gain.setValueAtTime(0.0001, at);
      voice.gain.linearRampToValueAtTime(0.036, at + attack);
      voice.gain.setValueAtTime(0.036, at + hold);
      voice.gain.exponentialRampToValueAtTime(0.0001, at + hold + release);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 950 + idx * 90;
      filter.Q.value = 0.4;

      const oscA = ctx.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.value = f;
      oscA.detune.value = -4 + idx;
      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = f;
      oscB.detune.value = 5 - idx;
      const gA = ctx.createGain();
      gA.gain.value = 0.75;
      const gB = ctx.createGain();
      gB.gain.value = 0.22;
      oscA.connect(gA).connect(filter);
      oscB.connect(gB).connect(filter);
      filter.connect(voice);
      if (panner) {
        voice.connect(panner).connect(this.padBus);
      } else {
        voice.connect(this.padBus);
      }
      const end = at + hold + release + 0.2;
      oscA.start(at);
      oscB.start(at);
      oscA.stop(end);
      oscB.stop(end);
    });
  }

  _scheduleChime(at, midi) {
    const ctx = this.ctx;
    const f = midiToHz(midi);
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = (Math.random() * 2 - 1) * 0.65;
    const out = ctx.createGain();
    out.gain.value = 1;
    const env = ctx.createGain();
    const peak = 0.04 + Math.random() * 0.02;
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(peak, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 3.4);

    const partials = [
      { ratio: 1, gain: 0.8, type: 'sine' },
      { ratio: 2.0, gain: 0.16, type: 'sine' },
      { ratio: 3.01, gain: 0.06, type: 'sine' },
    ];
    for (const p of partials) {
      const o = ctx.createOscillator();
      o.type = p.type;
      o.frequency.value = f * p.ratio;
      const g = ctx.createGain();
      g.gain.value = p.gain;
      o.connect(g).connect(env);
      o.start(at);
      o.stop(at + 3.6);
    }
    env.connect(out);
    if (panner) {
      out.connect(panner).connect(this.chimeBus);
    } else {
      out.connect(this.chimeBus);
    }
  }

  /** Distant two-tone ship horn drifting up from the river. */
  _scheduleHorn(at) {
    const ctx = this.ctx;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = 0.35;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(0.05, at + 0.6);
    env.gain.setValueAtTime(0.05, at + 1.9);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 3.8);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 290;
    filter.Q.value = 0.6;
    for (const [freq, detune, gain] of [
      [92, -5, 0.7],
      [98, 4, 0.55],
      [138, -3, 0.4],
      [146, 5, 0.32],
    ]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(filter);
      o.start(at);
      o.stop(at + 4.0);
    }
    filter.connect(env);
    const dry = ctx.createGain();
    dry.gain.value = 0.55;
    const wet = ctx.createGain();
    wet.gain.value = 0.75;
    if (panner) {
      env.connect(dry).connect(panner).connect(this.master);
      env.connect(wet).connect(this.reverbIn);
    } else {
      env.connect(dry).connect(this.master);
      env.connect(wet).connect(this.reverbIn);
    }
  }

  /** A far-off bicycle bell: two quick metallic strikes. */
  _scheduleBell(at) {
    const ctx = this.ctx;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = (Math.random() * 2 - 1) * 0.55;
    const base = 2100 + Math.random() * 320;
    for (const [dt, amp] of [
      [0, 1.0],
      [0.17, 0.72],
    ]) {
      const t = at + dt;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.022 * amp, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      for (const [ratio, gain] of [
        [1, 0.8],
        [2.76, 0.22],
        [5.4, 0.08],
      ]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = base * ratio;
        const g = ctx.createGain();
        g.gain.value = gain;
        o.connect(g).connect(env);
        o.start(t);
        o.stop(t + 0.6);
      }
      if (panner) env.connect(panner).connect(this.chimeBus);
      else env.connect(this.chimeBus);
    }
  }

  /** Call once per frame — schedules pads and chimes a little ahead of time. */
  update() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.enabled) return;
    const now = this.ctx.currentTime;
    // chord scheduler
    let guard = 0;
    while (now > this.nextChordTime - 1.2 && guard++ < 4) {
      const chord = CHORDS[this.chordIndex % CHORDS.length];
      const at = Math.max(this.nextChordTime, now + 0.08);
      this._scheduleChord(at, chord);
      this.nextChordTime = at + chord.dur;
      this.chordIndex++;
    }
    // occasional distant wind chimes
    if (now > this.nextChimeTime) {
      const n = Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const note = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];
        this._scheduleChime(now + 0.05 + i * (0.35 + Math.random() * 0.5), note);
      }
      this.chimeCount++;
      this.nextChimeTime = now + 2.8 + Math.random() * 4.2;
    }
    // far ship horn from down the river
    if (now > this.nextHornTime) {
      this._scheduleHorn(now + 0.1);
      this.nextHornTime = now + 26 + Math.random() * 26;
    }
    // occasional bicycle bell
    if (now > this.nextBellTime) {
      this._scheduleBell(now + 0.1);
      this.nextBellTime = now + 13 + Math.random() * 22;
    }
    // weather: ease rain / wind gains toward their targets
    this.rainLevel += (this.rainTarget - this.rainLevel) * 0.02;
    this.windLevel += (this.windTarget - this.windLevel) * 0.02;
    this.gustLevel += (this.gustTarget - this.gustLevel) * 0.035;
    this.indoorLevel += (this.indoorTarget - this.indoorLevel) * 0.02;
    const ind = this.indoorLevel;
    const gust = this.gustLevel;
    // 耳机听歌：雨声基本保持（只轻收 8%），风声 / 铺底 / 风铃压低，让雨声托着音乐
    this.headphoneLevel += (this.headphoneTarget - this.headphoneLevel) * 0.03;
    const hp = this.headphoneLevel;
    // 去有风的地方：城市层（雨 / 风 / 江 / 铺底 / 风铃 / 夜枭）整体淡出，把声音让给风谷
    this.windyLevel += (this.windyTarget - this.windyLevel) * 0.035;
    if (this.windyLevel < 0.0005) this.windyLevel = 0;
    const wy = this.windyLevel;
    const cityK = 1 - wy * 0.97;
    const gustMul = 0.72 + Math.max(0, gust) * 0.28; // 阵风让风声底噪一起一伏
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(this.rainLevel * 0.35 * (1 - ind * 0.34) * (1 - hp * 0.08) * cityK, now, 0.4);
    }
    // 雨势起伏：几组慢波叠在一起，像真的雨一阵密一阵疏；阵风会让雨脚更碎更响一点
    const swell = Math.max(
      0.42,
      Math.min(1.42, 0.82 + 0.14 * Math.sin(now * 0.27 + 0.6) + 0.11 * Math.sin(now * 0.61 + 2.3) + 0.06 * Math.sin(now * 1.21 + 4.1) + (gust - 1) * 0.42),
    );
    this.rainSwell = swell;
    const gustK = Math.min(1.5, Math.max(0.4, gust));
    if (this._rainBedGain) {
      // 远处雨幕：稳稳托底，随雨势轻微涨落
      this._rainBedGain.gain.setTargetAtTime(0.54 * (0.84 + 0.16 * swell) * (1 - ind * 0.3) * cityK, now, 0.35);
    }
    if (this._rainBodyGain) {
      this._rainBodyGain.gain.setTargetAtTime(0.22 * (0.8 + 0.2 * swell) * (1 - ind * 0.25) * cityK, now, 0.5);
    }
    if (this._rainMidGain) {
      // 中景雨帘：起伏比远雨更明显
      this._rainMidGain.gain.setTargetAtTime(0.33 * (0.58 + 0.42 * swell) * (1 - ind * 0.5) * cityK, now, 0.35);
    }
    if (this._rainPatGain) {
      // 近处雨点：最敏感的一层，雨势大的时候「啪嗒啪嗒」密起来，小雨时退成很轻的沙沙
      this._rainPatGain.gain.setTargetAtTime(0.4 * (0.42 + 0.58 * swell) * (0.82 + gustK * 0.16) * (1 - ind * 0.78) * cityK, now, 0.3);
    }
    if (this._rainPatFilter) {
      // 屋里：清脆的雨点声闷成一层的屋顶鼓点；雨大时音色略微变亮但不刺耳
      this._rainPatFilter.frequency.setTargetAtTime(Math.max(650, 2220 + swell * 420 + (gustK - 0.8) * 380 - ind * 1620), now, 0.6);
    }
    if (this._rainPatLow) {
      this._rainPatLow.frequency.setTargetAtTime(Math.max(900, 3350 + swell * 780 - ind * 2300), now, 0.6);
    }
    if (this._rainMidFilter) {
      this._rainMidFilter.frequency.setTargetAtTime(Math.max(450, 1070 + swell * 190 - ind * 500), now, 0.8);
    }
    // 零星的近处滴水 / 檐下水珠：随机音高和左右位置的小水点，让雨声不只是「一片噪声」
    if (this.rainLevel > 0.06 && wy < 0.5 && now > this.nextDripTime) {
      const dens = Math.max(0.12, Math.min(1.1, this.rainLevel * (0.68 + (swell - 0.7) * 0.75) + (gust - 1) * 0.18));
      this._scheduleRainDrip(now + 0.025 + Math.random() * 0.05, dens);
      const gap = Math.max(0.045, 0.25 - dens * 0.17) * (0.45 + Math.random() * 1.15);
      this.nextDripTime = now + gap;
    }
    if (this.windGain && this._windBase !== undefined) {
      this.windGain.gain.setTargetAtTime(this._windBase * (0.9 + this.windLevel * 2.1) * gustMul * (1 - ind * 0.5) * (1 - hp * 0.34) * cityK, now, 0.6);
    }
    if (this._breezeGain && this._breezeBase !== undefined) {
      this._breezeGain.gain.setTargetAtTime(this._breezeBase * (0.9 + this.windLevel * 3.0) * gustMul * (1 - ind * 0.5) * (1 - hp * 0.4) * cityK, now, 0.6);
    }
    if (this._windHowlGain && this._windHowlFilter) {
      // 阵风呼啸：风越大、阵风越猛，中频风啸越明显；屋里闷掉一半
      const wl = this.windLevel;
      const g = Math.max(0, gust - 0.82);
      const indoor = 1 - ind * 0.55;
      this._windHowlGain.gain.setTargetAtTime((0.003 + wl * wl * 0.075 * (0.3 + g * 1.8)) * indoor * (1 - hp * 0.55) * cityK, now, 0.55);
      this._windHowlFilter.frequency.setTargetAtTime(360 + wl * 300 + g * 500, now, 0.7);
    }
    // 夜色：人声铺底与风铃退后半步，河水声更清、风更低——安静带一点孤独
    this.nightLevel += (this.nightTarget - this.nightLevel) * 0.015;
    const nl = this.nightLevel;
    if (this._padBase !== null) {
      this.padBus.gain.setTargetAtTime(this._padBase * (1 - nl * 0.55) * (1 - hp * 0.62) * cityK, now, 1.2);
    }
    if (this._chimeBase !== null) {
      this.chimeBus.gain.setTargetAtTime(this._chimeBase * (1 - nl * 0.45) * (1 - hp * 0.58) * cityK, now, 1.2);
    }
    if (this._riverBase !== undefined) {
      this.riverGain.gain.setTargetAtTime(this._riverBase * (1 + nl * 0.35) * (1 - hp * 0.18) * cityK, now, 1.2);
    }
    if (this._windBase !== undefined) {
      this.windGain.gain.setTargetAtTime(this._windBase * (0.9 + this.windLevel * 2.1) * gustMul * (1 - nl * 0.22) * (1 - ind * 0.5) * (1 - hp * 0.34) * cityK, now, 0.6);
    }
    // 夜枭：深夜偶尔一声远远的「呜——呜」
    if (nl * cityK > 0.45 && now > this.nextOwlTime) {
      this._scheduleOwl(now + 0.1);
      this.nextOwlTime = now + 28 + Math.random() * 44;
    }
    // 摇橹声：夜渔船划过时节奏性的吱呀水声（音量随夜色抬升）
    if (nl * cityK > 0.25 && now > this.nextOarTime) {
      this._scheduleOar(now + 0.1);
      this.nextOarTime = now + 3.4 + Math.random() * 3.4;
    }

    // 去有风的地方：谷风 / 高空风 / 草叶沙沙随慢波起伏，配极轻的风铃与几声鸟鸣
    if (wy > 0.002 && this._valleyBus) {
      const vsw = 0.8 + 0.2 * Math.sin(now * 0.31 + 0.4) + 0.13 * Math.sin(now * 0.73 + 1.8) + 0.07 * Math.sin(now * 1.6 + 3.2);
      const vw = clamp(vsw, 0.35, 1.3);
      this.valleySwell = vw;
      if (this._valleyWindGain) this._valleyWindGain.gain.setTargetAtTime(0.34 * wy * (0.6 + 0.4 * vw), now, 0.8);
      if (this._valleyAirGain) this._valleyAirGain.gain.setTargetAtTime(0.16 * wy * (0.5 + 0.5 * vw), now, 0.9);
      if (this._valleyGrassGain) {
        const gustK2 = Math.max(0, 0.22 + 0.78 * Math.max(0, vw - 0.45));
        this._valleyGrassGain.gain.setTargetAtTime(0.105 * wy * gustK2, now, 0.55);
      }
      if (wy > 0.3 && now > this.nextValleyChime) {
        this._scheduleValleyChime(now + 0.08, wy);
        this.nextValleyChime = now + 2.4 + Math.random() * 3.8;
      }
      if (wy > 0.3 && now > this.nextValleyBird) {
        this._scheduleValleyBird(now + 0.05 + Math.random() * 0.15, wy);
        this.nextValleyBird = now + 3.0 + Math.random() * 5.2;
      }
    } else if (this._valleyWindGain) {
      this._valleyWindGain.gain.setTargetAtTime(0, now, 0.5);
      if (this._valleyAirGain) this._valleyAirGain.gain.setTargetAtTime(0, now, 0.5);
      if (this._valleyGrassGain) this._valleyGrassGain.gain.setTargetAtTime(0, now, 0.5);
    }
  }

  /**
   * 夜色音效：由 nightsky.js 每帧调用。night 0..1 抬升夜里层（夜枭 / 摇橹 / 静化）。
   */
  setNight(night) {
    this.nightTarget = night;
  }

  /**
   * 雨夜手机 + 耳机听歌程度（0..1）：雨声留在前景（只轻收 8%），
   * 风声 / 阵风呼啸 / 铺底和弦 / 风铃 / 江水压低，把中频让给耳机里的歌。
   */
  setHeadphones(k) {
    this.headphoneTarget = Math.max(0, Math.min(1, Number(k) || 0));
  }

  /**
   * 去有风的地方：0..1。风谷打开时城市环境声淡出，谷风 / 草叶 / 轻风铃 / 鸟鸣淡入；
   * 暂停时给 0.35 让风轻一点。离开风谷后设回 0，城市声音原样回来。
   */
  setWindy(k) {
    this.windyTarget = Math.max(0, Math.min(1, Number(k) || 0));
  }

  /** 山谷里偶尔几声很轻的风铃（D 大调五声音阶），像风碰响了谁家门檐下的铃。 */
  _scheduleValleyChime(at, level = 1) {
    const notes = [74, 76, 78, 81, 83, 86];
    const n = Math.random() < 0.32 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const note = notes[Math.floor(Math.random() * notes.length)];
      const f = midiToHz(note);
      const t = at + i * (0.36 + Math.random() * 0.3);
      this._blip(t, f, 2.2, { gain: 0.022 * level * (i ? 0.7 : 1), attack: 0.09, bus: this._valleyBus });
      this._blip(t, f * 2, 1.4, { gain: 0.006 * level, attack: 0.06, bus: this._valleyBus });
    }
  }

  /** 山谷里的几声鸟鸣：短促的滑音，左右随机。 */
  _scheduleValleyBird(at, level = 1) {
    const n = 2 + Math.floor(Math.random() * 3);
    const base = 1900 + Math.random() * 1500;
    const pan = (Math.random() * 2 - 1) * 0.7;
    let t = at;
    for (let i = 0; i < n; i++) {
      const f = base * (1 + (Math.random() - 0.5) * 0.24);
      this._blip(t, f, 0.07 + Math.random() * 0.08, {
        type: 'sine',
        gain: (0.011 + Math.random() * 0.011) * level,
        slide: (Math.random() < 0.5 ? -1 : 1) * (320 + Math.random() * 520),
        attack: 0.006,
        pan,
        bus: this._valleyBus,
      });
      t += 0.07 + Math.random() * 0.07;
    }
  }

  /**
   * 一颗落在近处的雨滴 / 檐下水珠：很短、很轻、带随机音高与左右位置的小水点。
   * 它接在 rainGain 之前，所以音量自动跟着雨势和天气走；屋里会变闷变轻。
   */
  _scheduleRainDrip(at, strength = 0.5) {
    if (!this._rainWide) return;
    const ctx = this.ctx;
    const ind = this.indoorLevel;
    const src = ctx.createBufferSource();
    src.buffer = this._rainWide;
    const bright = Math.random() < 0.38;
    const freq = (bright ? 1450 + Math.random() * 1450 : 620 + Math.random() * 720) * (1 - ind * 0.48);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.max(260, freq);
    bp.Q.value = 2.2 + Math.random() * 3.4;
    const g = ctx.createGain();
    const dur = 0.035 + Math.random() * 0.075;
    const peak = (0.18 + Math.random() * 0.17) * (0.45 + strength * 0.65) * (1 - ind * 0.55);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(bp).connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = (Math.random() * 2 - 1) * 0.8;
      g.connect(p).connect(this.rainGain);
    } else {
      g.connect(this.rainGain);
    }
    src.start(at, Math.random() * 3.1, dur + 0.08);
  }

  /** 深夜远处的一声夜枭，两拍低鸣，空旷而轻。 */
  _scheduleOwl(at) {
    const ctx = this.ctx;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = Math.random() * 1.6 - 0.8;
    const out = ctx.createGain();
    out.gain.value = 1;
    for (const [dt0, gain0, f0] of [[0, 0.05, 400], [0.95, 0.032, 352]]) {
      const t0 = at + dt0;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.74, t0 + 0.34);
      const vib = ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.value = 5.4;
      const vibG = ctx.createGain();
      vibG.gain.value = 3.2;
      vib.connect(vibG).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain0, t0 + 0.11);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900;
      f.Q.value = 0.5;
      o.connect(g).connect(f).connect(out);
      o.start(t0);
      o.stop(t0 + 0.62);
      vib.start(t0);
      vib.stop(t0 + 0.62);
    }
    if (panner) {
      out.connect(panner).connect(this.master);
    } else {
      out.connect(this.master);
    }
    const send = ctx.createGain();
    send.gain.value = 0.6;
    out.connect(send).connect(this.reverbIn);
  }

  /** 江心夜渔船的摇橹声：吱呀一声 + 水花轻拍，很轻很慢。 */
  _scheduleOar(at) {
    const ctx = this.ctx;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = Math.random() * 1.8 - 0.9;
    const out = ctx.createGain();
    out.gain.value = this.nightLevel * 0.5;
    // 吱呀：短促的窄带噪声
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 480;
    bp.Q.value = 7;
    const g1 = ctx.createGain();
    const t0 = at;
    g1.gain.setValueAtTime(0.0001, t0);
    g1.gain.linearRampToValueAtTime(0.5, t0 + 0.06);
    g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
    src.connect(bp).connect(g1).connect(out);
    src.start(t0, Math.random() * 2.0, 0.5);
    // 水花：低通噪声轻拍两下
    for (const [dt0, g0] of [[0.32, 0.2], [0.72, 0.12]]) {
      const splash = ctx.createBufferSource();
      splash.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 620;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t0 + dt0);
      g2.gain.linearRampToValueAtTime(g0, t0 + dt0 + 0.05);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dt0 + 0.3);
      splash.connect(lp).connect(g2).connect(out);
      splash.start(t0 + dt0, Math.random() * 2.0, 0.4);
    }
    if (panner) {
      out.connect(panner).connect(this.master);
    } else {
      out.connect(this.master);
    }
    const send = ctx.createGain();
    send.gain.value = 0.35;
    out.connect(send).connect(this.reverbIn);
  }

  /**
   * 天气音效：由 weather.js 每帧调用。
   * rain 0..1 控制雨床，wind 0..1 抬高风与穿树叶的沙沙声，
   * indoor 0..1 让屋里雨声变闷变小，gust 0.7~1.4 是阵风系数（让风声一阵一阵地起）。
   */
  setWeather(rain, wind, indoor = 0, gust = 1) {
    this.rainTarget = rain;
    this.windTarget = wind;
    this.indoorTarget = indoor;
    this.gustTarget = gust;
  }

  /** 远处滚过的雷：低频隆隆 + 一点房闪，strength 0..1。 */
  thunder(strength = 1) {
    if (!this._live() || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.05;
    const dur = 2.6 + Math.random() * 2.2;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = 0.32;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(110, t0);
    f.frequency.exponentialRampToValueAtTime(46, t0 + dur);
    f.Q.value = 0.9;
    const g = ctx.createGain();
    const peak = 0.34 * strength;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.14);
    // 二段回响：隆隆声自然衰减
    g.gain.exponentialRampToValueAtTime(peak * 0.32, t0 + dur * 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(f).connect(g);
    if (pan) {
      pan.pan.value = Math.random() * 1.4 - 0.7;
      g.connect(pan).connect(this.master);
      const send = ctx.createGain();
      send.gain.value = 0.5;
      pan.connect(send).connect(this.reverbIn);
    } else {
      g.connect(this.master);
    }
    src.start(t0, Math.random() * 2.0, dur + 0.3);
  }

  /* ------------------------------------------------------------------ */
  /* interaction one-shots                                               */
  /* ------------------------------------------------------------------ */

  _live() {
    return !!(this.ctx && this.ctx.state === 'running' && this.enabled);
  }

  _blip(at, freq, dur, { type = 'sine', gain = 0.05, slide = 0, pan = 0, attack = 0.008, bus = null } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    let out = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    out.connect(bus || this.master);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  _noise(at, dur, { freq = 900, q = 1, gain = 0.05, type = 'bandpass', rate = 1, attack = 0.01, sweep = 0 } = {}) {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(60, freq + sweep), at + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(at, Math.random() * 2.5, dur + 0.08);
  }

  /** Bright handlebar bell right in front of the rider. */
  bikeBell() {
    if (!this._live()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.01;
    for (const [dt, amp] of [[0, 1], [0.16, 0.7]]) {
      const t = t0 + dt;
      for (const [ratio, g] of [[1, 0.9], [2.76, 0.3], [5.4, 0.12]]) {
        this._blip(t, 2380 * ratio, 0.55, { gain: 0.085 * amp * g, bus: this.chimeBus });
      }
    }
  }

  /** Low rumbling purr. */
  purr() {
    if (!this._live() || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.02;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 240;
    f.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.12);
    g.gain.setValueAtTime(0.16, t0 + 0.95);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.45);
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 23;
    const lg = ctx.createGain();
    lg.gain.value = 0.075;
    lfo.connect(lg).connect(g.gain);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, 0.2, 1.6);
    lfo.start(t0);
    lfo.stop(t0 + 1.6);
  }

  /** Soft two-syllable meow. */
  meow() {
    if (!this._live()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(560, t);
    o.frequency.exponentialRampToValueAtTime(880, t + 0.16);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.44);
    const vib = ctx.createOscillator();
    vib.frequency.value = 7;
    const vg = ctx.createGain();
    vg.gain.value = 14;
    vib.connect(vg).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(1500, t + 0.2);
    f.frequency.exponentialRampToValueAtTime(760, t + 0.44);
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.11, t + 0.07);
    g.gain.setValueAtTime(0.085, t + 0.28);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    vib.start(t);
    o.stop(t + 0.55);
    vib.stop(t + 0.55);
  }

  /** Slurping noodles / sipping sweet soup. */
  eat() {
    if (!this._live()) return;
    const t = this.ctx.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      this._noise(t + i * 0.22, 0.16, { freq: 1000 + i * 180, q: 1.6, gain: 0.055, sweep: 900 });
    }
    this._blip(t + 0.66, 1560, 0.3, { type: 'sine', gain: 0.035 });
    this._blip(t + 0.7, 2340, 0.26, { type: 'sine', gain: 0.02 });
  }

  /** Coin / can vending purchase. */
  buy() {
    if (!this._live()) return;
    const t = this.ctx.currentTime + 0.02;
    this._blip(t, 1320, 0.12, { type: 'square', gain: 0.025 });
    this._blip(t + 0.09, 1760, 0.16, { type: 'square', gain: 0.022 });
    this._blip(t + 0.24, 150, 0.22, { type: 'sine', gain: 0.09, slide: -70 });
    this._noise(t + 0.26, 0.18, { freq: 600, q: 0.8, gain: 0.05 });
  }

  /** Letter dropping into a postbox. */
  mail() {
    if (!this._live()) return;
    const t = this.ctx.currentTime + 0.02;
    this._noise(t, 0.16, { freq: 2400, q: 0.7, gain: 0.035, sweep: -1200 });
    this._blip(t + 0.16, 170, 0.2, { type: 'sine', gain: 0.1, slide: -90 });
  }

  /** Warm rising arpeggio when boarding / finishing a ride. */
  ferrisChime() {
    if (!this._live()) return;
    const t = this.ctx.currentTime + 0.03;
    [74, 78, 81, 86].forEach((n, i) => this._scheduleChime(t + i * 0.14, n));
    this._blip(t, 220, 0.8, { type: 'triangle', gain: 0.04, slide: 60 });
  }

  /** Vinyl crackle + a mellow chord. */
  vinyl() {
    if (!this._live()) return;
    const t = this.ctx.currentTime + 0.02;
    [62, 66, 69, 74].forEach((m, i) => {
      this._blip(t + i * 0.05, midiToHz(m), 1.9, { type: 'triangle', gain: 0.032, attack: 0.12 });
    });
    for (let i = 0; i < 14; i++) {
      this._noise(t + 0.05 + i * 0.13 + Math.random() * 0.05, 0.03, { freq: 3200, q: 2.5, gain: 0.022 });
    }
  }

  /** Small sparkle when a journal entry is unlocked. */
  journal() {
    if (!this._live()) return;
    const t = this.ctx.currentTime + 0.02;
    this._scheduleChime(t, 86);
    this._scheduleChime(t + 0.12, 90);
  }

  /** Soft procedural footstep. Call on each step while walking. */
  footstep() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.enabled || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.005;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.8 + Math.random() * 0.3;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620 + Math.random() * 260;
    filter.Q.value = 0.9;
    const env = ctx.createGain();
    const peak = 0.09 + Math.random() * 0.025;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    src.connect(filter).connect(env).connect(this.master);
    src.start(now, Math.random() * 2.5, 0.22);
    // low thump of the heel
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(82, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.exponentialRampToValueAtTime(0.075, now + 0.012);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(og).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}
