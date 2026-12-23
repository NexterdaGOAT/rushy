// Synthesized Web Audio API combat SFX engine for R.U.S.H.

class CombatSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildNoise();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private buildNoise(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.4);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playWhoosh(heavy = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 520 : 980, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 180 : 320, now + 0.14);
    filter.Q.setValueAtTime(1.8, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.14 : 0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.16 : 0.1));
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playHit(heavy: boolean, isCounter: boolean, isSteel: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sub punch body
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isCounter ? 'sawtooth' : 'triangle';
    const base = heavy || isCounter ? 135 : 175;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + (heavy || isCounter ? 0.18 : 0.1));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isCounter ? 950 : 620, now);
    g.gain.setValueAtTime(heavy || isCounter ? 0.36 : 0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy || isCounter ? 0.2 : 0.11));
    osc.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);

    // Impact transient
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isCounter ? 2600 : heavy ? 1600 : 1900, now);
      bp.Q.setValueAtTime(1.0, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(heavy || isCounter ? 0.28 : 0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      n.start(now);
      n.stop(now + 0.1);
    }

    // Metallic Steel Hand clang accent!
    if (isSteel || isCounter) {
      const cl = ctx.createOscillator();
      const cg = ctx.createGain();
      cl.type = 'square';
      cl.frequency.setValueAtTime(isCounter ? 740 : 540, now);
      cl.frequency.exponentialRampToValueAtTime(isCounter ? 310 : 220, now + 0.11);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(380, now);
      cg.gain.setValueAtTime(isCounter ? 0.085 : 0.05, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      cl.connect(hp);
      hp.connect(cg);
      cg.connect(ctx.destination);
      cl.start(now);
      cl.stop(now + 0.15);
    }
  }

  public playBlock(heavy = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(heavy ? 240 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.065);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(860, now);
    g.gain.setValueAtTime(heavy ? 0.14 : 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playSidestep(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(600, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.1);
  }

  public playEvade(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playElectric(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1500, now);
    bp.Q.setValueAtTime(2.6, now);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.16, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      n.connect(hp);
      hp.connect(ng);
      ng.connect(ctx.destination);
      n.start(now);
      n.stop(now + 0.15);
    }
  }

  public playLowParry(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [660, 990].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.14);
      g.gain.setValueAtTime(i === 0 ? 0.16 : 0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    });
  }

  public playKOImpact(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.55);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  public playRoundGong(final = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const root = final ? 86 : 128;
    [1, 1.49, 2.08].forEach((m, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(root * m, now);
      o.frequency.exponentialRampToValueAtTime(root * m * 0.96, now + (final ? 1.0 : 0.6));
      g.gain.setValueAtTime(i === 0 ? 0.22 : 0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (final ? 1.05 : 0.65));
      o.connect(g);
      g.connect(ctx.destination);
      o.start(now);
      o.stop(now + 1.1);
    });
  }
}

export const combatSound = new CombatSoundEngine();
