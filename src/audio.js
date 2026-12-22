/**
 * 晚风路的程序化环境声：晚风、江水、远处的人家、轻柔的铺底和弦与零星风铃。
 * 全部用 Web Audio API 实时合成，没有外部音频文件。
 */

const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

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
    this.indoorLevel = 0; // 室内程度：雨声变闷变小（屋顶雨声）
    this.indoorTarget = 0;
    this._rainPatFilter = null;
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

    // --- rain bed: two filtered noise layers, gains driven by setWeather() ---
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    this.rainGain.connect(this.master);
    const rainSend = ctx.createGain();
    rainSend.gain.value = 0.12;
    this.rainGain.connect(rainSend).connect(this.reverbIn);

    // pattering drops: bright bandpass noise with a slow wobble
    const rainPat = ctx.createBufferSource();
    rainPat.buffer = buf;
    rainPat.loop = true;
    const rainPatFilter = ctx.createBiquadFilter();
    rainPatFilter.type = 'bandpass';
    rainPatFilter.frequency.value = 2600;
    rainPatFilter.Q.value = 0.42;
    this._rainPatFilter = rainPatFilter;
    const rainPatGain = ctx.createGain();
    rainPatGain.gain.value = 0.8;
    rainPat.connect(rainPatFilter).connect(rainPatGain).connect(this.rainGain);
    rainPat.start();
    this._lfo(0.23, 0.16, rainPatGain.gain, 0.8);

    // low hiss of wide rainfall + distant rumble floor
    const rainHiss = ctx.createBufferSource();
    rainHiss.buffer = buf;
    rainHiss.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'lowpass';
    hissFilter.frequency.value = 700;
    hissFilter.Q.value = 0.3;
    this.rainHissGain = ctx.createGain();
    this.rainHissGain.gain.value = 0.55;
    rainHiss.connect(hissFilter).connect(this.rainHissGain).connect(this.rainGain);
    rainHiss.start();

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
    const gustMul = 0.72 + Math.max(0, gust) * 0.28; // 阵风让风声底噪一起一伏
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(this.rainLevel * 0.35 * (1 - ind * 0.34) * (1 - hp * 0.08), now, 0.4);
    }
    if (this._rainPatFilter) {
      // 屋里：清脆的雨点声闷成一层的屋顶鼓点
      this._rainPatFilter.frequency.setTargetAtTime(2600 - ind * 1750, now, 0.5);
    }
    if (this.windGain && this._windBase !== undefined) {
      this.windGain.gain.setTargetAtTime(this._windBase * (0.9 + this.windLevel * 2.1) * gustMul * (1 - ind * 0.5) * (1 - hp * 0.34), now, 0.6);
    }
    if (this._breezeGain && this._breezeBase !== undefined) {
      this._breezeGain.gain.setTargetAtTime(this._breezeBase * (0.9 + this.windLevel * 3.0) * gustMul * (1 - ind * 0.5) * (1 - hp * 0.4), now, 0.6);
    }
    if (this._windHowlGain && this._windHowlFilter) {
      // 阵风呼啸：风越大、阵风越猛，中频风啸越明显；屋里闷掉一半
      const wl = this.windLevel;
      const g = Math.max(0, gust - 0.82);
      const indoor = 1 - ind * 0.55;
      this._windHowlGain.gain.setTargetAtTime((0.003 + wl * wl * 0.075 * (0.3 + g * 1.8)) * indoor * (1 - hp * 0.55), now, 0.55);
      this._windHowlFilter.frequency.setTargetAtTime(360 + wl * 300 + g * 500, now, 0.7);
    }
    // 夜色：人声铺底与风铃退后半步，河水声更清、风更低——安静带一点孤独
    this.nightLevel += (this.nightTarget - this.nightLevel) * 0.015;
    const nl = this.nightLevel;
    if (this._padBase !== null) {
      this.padBus.gain.setTargetAtTime(this._padBase * (1 - nl * 0.55) * (1 - hp * 0.62), now, 1.2);
    }
    if (this._chimeBase !== null) {
      this.chimeBus.gain.setTargetAtTime(this._chimeBase * (1 - nl * 0.45) * (1 - hp * 0.58), now, 1.2);
    }
    if (this._riverBase !== undefined) {
      this.riverGain.gain.setTargetAtTime(this._riverBase * (1 + nl * 0.35) * (1 - hp * 0.18), now, 1.2);
    }
    if (this._windBase !== undefined) {
      this.windGain.gain.setTargetAtTime(this._windBase * (0.9 + this.windLevel * 2.1) * gustMul * (1 - nl * 0.22) * (1 - ind * 0.5) * (1 - hp * 0.34), now, 0.6);
    }
    // 夜枭：深夜偶尔一声远远的「呜——呜」
    if (nl > 0.45 && now > this.nextOwlTime) {
      this._scheduleOwl(now + 0.1);
      this.nextOwlTime = now + 28 + Math.random() * 44;
    }
    // 摇橹声：夜渔船划过时节奏性的吱呀水声（音量随夜色抬升）
    if (nl > 0.25 && now > this.nextOarTime) {
      this._scheduleOar(now + 0.1);
      this.nextOarTime = now + 3.4 + Math.random() * 3.4;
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
