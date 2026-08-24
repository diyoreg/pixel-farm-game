// Весь звук синтезируется на лету: осцилляторы Web Audio, никаких файлов.

const SCALE = [0, 2, 4, 7, 9]; // пентатоника — почти любое сочетание звучит опрятно

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.comboStep = 0;
    this.lastClick = 0;
  }

  /** Контекст создаётся лениво: браузеры разрешают звук только после жеста. */
  ensure() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.28;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 12;
      this.master.connect(comp).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.28;
  }

  /** Один тон с ADSR-огибающей. */
  tone({ freq = 440, type = 'square', at = 0, dur = 0.12, gain = 0.2, glide = 0, detune = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t0 = ctx.currentTime + at;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * glide), t0 + dur);
    osc.detune.value = detune;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** Короткий шумовой всплеск — «шелест» листвы и воды. */
  noise({ at = 0, dur = 0.18, gain = 0.06, freq = 1800, q = 0.9 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t0 = ctx.currentTime + at;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur);
  }

  /** Сбор урожая: ступенька вверх по пентатонике, если кликать часто. */
  harvest() {
    const now = performance.now();
    if (now - this.lastClick < 700) this.comboStep = Math.min(this.comboStep + 1, 12);
    else this.comboStep = 0;
    this.lastClick = now;

    const semis = SCALE[this.comboStep % SCALE.length] + 12 * Math.floor(this.comboStep / SCALE.length);
    const freq = 523.25 * Math.pow(2, semis / 12);
    this.tone({ freq, type: 'square', dur: 0.075, gain: 0.16 });
    this.tone({ freq: freq * 2, type: 'triangle', dur: 0.05, gain: 0.06, at: 0.01 });
    this.noise({ dur: 0.09, gain: 0.035, freq: 2600 });
  }

  /** Покупка: уверенная кварта вверх. */
  buy() {
    this.tone({ freq: 392.0, type: 'triangle', dur: 0.11, gain: 0.18 });
    this.tone({ freq: 523.25, type: 'triangle', dur: 0.16, gain: 0.18, at: 0.075 });
    this.tone({ freq: 784.0, type: 'sine', dur: 0.2, gain: 0.09, at: 0.075 });
  }

  /** Апгрейд: три ноты вверх и лёгкий блеск. */
  upgrade() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone({ freq: f, type: 'square', dur: 0.12, gain: 0.13, at: i * 0.055 })
    );
    this.noise({ at: 0.16, dur: 0.25, gain: 0.03, freq: 5200, q: 2 });
  }

  /** Не хватает денег: мягкий отказ. */
  denied() {
    this.tone({ freq: 180, type: 'sine', dur: 0.12, gain: 0.09, glide: 0.7 });
  }

  /** Победа: небольшая фанфара. */
  win() {
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    seq.forEach((f, i) => {
      this.tone({ freq: f, type: 'square', dur: 0.22, gain: 0.15, at: i * 0.12 });
      this.tone({ freq: f * 1.5, type: 'triangle', dur: 0.2, gain: 0.06, at: i * 0.12 });
    });
    const t = seq.length * 0.12;
    [523.25, 659.25, 783.99, 1046.5].forEach((f) => {
      this.tone({ freq: f, type: 'triangle', dur: 1.4, gain: 0.1, at: t });
      this.tone({ freq: f, type: 'sine', dur: 1.4, gain: 0.06, at: t, detune: 8 });
    });
    this.noise({ at: t, dur: 0.9, gain: 0.04, freq: 4200, q: 1.4 });
  }

  /** Чит принят: короткий «денежный» перезвон. */
  cheat() {
    const seq = [659.25, 987.77, 1318.5, 1567.98];
    seq.forEach((f, i) => {
      this.tone({ freq: f, type: 'square', dur: 0.09, gain: 0.13, at: i * 0.045 });
      this.tone({ freq: f * 2, type: 'sine', dur: 0.07, gain: 0.05, at: i * 0.045 });
    });
    this.tone({ freq: 1318.5, type: 'triangle', dur: 0.5, gain: 0.1, at: 0.2 });
    this.noise({ at: 0.2, dur: 0.4, gain: 0.035, freq: 6000, q: 2 });
  }

  /** Баланс обнулён: нисходящая фигура и глухой удар. */
  wipe() {
    const seq = [880, 659.25, 493.88, 329.63];
    seq.forEach((f, i) => {
      this.tone({ freq: f, type: 'square', dur: 0.13, gain: 0.12, at: i * 0.075 });
    });
    this.tone({ freq: 160, type: 'sine', dur: 0.6, gain: 0.16, at: 0.3, glide: 0.4 });
    this.noise({ at: 0.3, dur: 0.5, gain: 0.05, freq: 400, q: 0.7 });
  }

  /** Тихий «плюх» при появлении нового поля. */
  unlock() {
    this.tone({ freq: 330, type: 'sine', dur: 0.25, gain: 0.12, glide: 1.6 });
  }
}
