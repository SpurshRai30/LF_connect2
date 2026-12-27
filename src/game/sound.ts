// Lightweight synthesized Web Audio feedback with zero external audio files.

class SoundFX {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public step(): void {
    this.playTone(250, 190, 0.045, 'triangle', 0.045);
  }

  public bump(): void {
    this.playTone(135, 95, 0.05, 'sine', 0.05);
  }

  public collectKey(): void {
    this.playTone(587.33, 587.33, 0.11, 'triangle', 0.085, 0);
    this.playTone(880, 880, 0.18, 'triangle', 0.085, 0.065);
  }

  public exitOpen(): void {
    this.playTone(440, 440, 0.14, 'triangle', 0.08, 0.06);
    this.playTone(554.37, 554.37, 0.14, 'triangle', 0.08, 0.14);
    this.playTone(659.25, 659.25, 0.24, 'triangle', 0.09, 0.22);
  }

  public win(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, n, 0.26, 'triangle', 0.09, i * 0.075);
    });
  }

  public caught(): void {
    this.playTone(260, 180, 0.18, 'sawtooth', 0.055, 0);
    this.playTone(185, 115, 0.26, 'triangle', 0.08, 0.1);
  }

  public toggleRoute(): void {
    this.playTone(420, 480, 0.055, 'sine', 0.05);
  }

  public restart(): void {
    this.playTone(392, 523.25, 0.085, 'triangle', 0.065);
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }
}

export const soundFX = new SoundFX();
