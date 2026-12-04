/**
 * Pure Web Audio API sound synthesizer for exam proctoring alerts.
 * Requires no external audio files and cleans up its AudioContext cleanly.
 */
export class AudioAlertEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastAlertPlayedAt = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private canPlayAlert(minGapMs = 350): boolean {
    const now = Date.now();
    if (now - this.lastAlertPlayedAt < minGapMs) {
      return false;
    }
    this.lastAlertPlayedAt = now;
    return true;
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext})
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Call inside a user gesture (e.g. Start Monitoring click) to unlock audio on iOS/Chrome */
  public unlock(): void {
    if (!this.enabled) return;
    this.getContext();
  }

  /** Gentle single-tone warning beep (amber alerts) */
  public playWarningBeep(): void {
    if (!this.enabled || !this.canPlayAlert(350)) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.16);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.24);
    } catch {
      // Ignore audio autoplay blocks gracefully
    }
  }

  /** Urgent double-pulse critical alert beep (red alerts) */
  public playCriticalBeep(): void {
    if (!this.enabled || !this.canPlayAlert(350)) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const pulses = [0, 0.18];

      for (const offset of pulses) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(920, now + offset);
        osc.frequency.setValueAtTime(760, now + offset + 0.07);

        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.2, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + offset);
        osc.stop(now + offset + 0.15);
      }
    } catch {
      // Ignore audio autoplay blocks gracefully
    }
  }

  /** Subtle camera shutter confirmation tone for manual verification photo */
  public playCaptureTone(): void {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1040, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.11);
    } catch {
      // Ignore audio autoplay blocks gracefully
    }
  }

  public dispose(): void {
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}
