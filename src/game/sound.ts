/**
 * Zero-dependency Web Audio procedural sound engine for VOXL 1px Survival.
 * Generates tactile block sounds, footsteps, combat hits, creeper hiss, explosions, eating,
 * level-up chimes, portal hum, and gentle ambient piano chords.
 */

export type SoundGroup = 'grass' | 'stone' | 'wood' | 'sand' | 'glass' | 'metal' | 'water';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicTimer = 0;
  private musicStep = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playNoiseBurst(duration: number, filterFreq: number, gainPeak: number, q = 1.2): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.45));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq * (0.92 + Math.random() * 0.16), now);
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    const jitter = 0.94 + Math.random() * 0.12;
    osc.frequency.setValueAtTime(freqStart * jitter, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd * jitter), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playStep(group: SoundGroup): void {
    switch (group) {
      case 'stone':
      case 'metal':
        this.playNoiseBurst(0.055, 900, 0.06, 2.2);
        break;
      case 'wood':
        this.playTone(150, 90, 0.06, 'triangle', 0.08);
        break;
      case 'sand':
        this.playNoiseBurst(0.08, 1600, 0.05, 0.8);
        break;
      case 'water':
        this.playNoiseBurst(0.12, 650, 0.07, 0.9);
        break;
      default:
        this.playNoiseBurst(0.06, 520, 0.05, 1.4);
    }
  }

  playMineHit(group: SoundGroup): void {
    switch (group) {
      case 'stone':
      case 'metal':
        this.playNoiseBurst(0.07, 1400, 0.09, 2.8);
        this.playTone(320, 190, 0.05, 'square', 0.04);
        break;
      case 'wood':
        this.playTone(210, 110, 0.07, 'triangle', 0.1);
        break;
      case 'glass':
        this.playTone(1800, 1100, 0.06, 'sine', 0.07);
        break;
      default:
        this.playNoiseBurst(0.065, 680, 0.08, 1.2);
    }
  }

  playBlockBreak(group: SoundGroup): void {
    this.playMineHit(group);
    if (group === 'glass') {
      this.playNoiseBurst(0.14, 3400, 0.12, 1.5);
    } else {
      this.playTone(190, 85, 0.09, 'triangle', 0.12);
    }
  }

  playBlockPlace(group: SoundGroup): void {
    if (group === 'stone' || group === 'metal') {
      this.playTone(260, 160, 0.07, 'triangle', 0.11);
    } else {
      this.playTone(180, 130, 0.065, 'sine', 0.11);
    }
  }

  playPickup(): void {
    this.playTone(540, 880, 0.08, 'sine', 0.09);
  }

  playSwing(): void {
    this.playNoiseBurst(0.09, 750, 0.07, 0.9);
  }

  playHitEnemy(): void {
    this.playTone(190, 75, 0.11, 'sawtooth', 0.13);
    this.playNoiseBurst(0.08, 950, 0.09, 1.4);
  }

  playPlayerHurt(): void {
    this.playTone(150, 65, 0.18, 'sawtooth', 0.16);
    this.playNoiseBurst(0.12, 420, 0.11, 1.0);
  }

  playBowShoot(): void {
    this.playTone(420, 180, 0.12, 'triangle', 0.11);
  }

  playEat(): void {
    this.playNoiseBurst(0.09, 1200, 0.1, 1.6);
    setTimeout(() => this.playNoiseBurst(0.08, 1450, 0.08, 1.8), 110);
  }

  playCreeperHiss(): void {
    this.playNoiseBurst(0.55, 2800, 0.14, 0.6);
  }

  playExplosion(): void {
    this.playNoiseBurst(0.55, 190, 0.28, 0.5);
    this.playTone(95, 28, 0.45, 'sawtooth', 0.2);
  }

  playLevelUp(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n, 0.18, 'triangle', 0.09), idx * 75);
    });
  }

  playPortalTravel(): void {
    this.playTone(140, 420, 0.65, 'sine', 0.14);
    this.playTone(210, 630, 0.65, 'triangle', 0.08);
  }

  playCraft(): void {
    this.playTone(360, 520, 0.09, 'triangle', 0.09);
  }

  /**
   * Gentle sparse Minecraft-inspired ambient piano notes every ~5-8 seconds while playing.
   */
  tickAmbientMusic(dt: number, isNight: boolean): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;

    this.musicTimer = 4.5 + Math.random() * 4.5;
    const dayScale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
    const nightScale = [220.0, 261.63, 293.66, 329.63, 392.0, 493.88];
    const scale = isNight ? nightScale : dayScale;
    const note = scale[(this.musicStep * 3 + Math.floor(Math.random() * 2)) % scale.length];
    this.musicStep++;
    this.playTone(note, note * 0.998, 2.2, 'sine', 0.028);
  }
}
