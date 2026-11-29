/**
 * Internal Web Audio API Musical Fallback Engine
 * Routes directly into the player's 5-Band EQ -> BassBoost -> Analyser -> Master Gain graph
 * so fallback playback is audible, pleasant, EQ-reactive, and lights up the FFT spectrum.
 */
export class WebAudioFallbackSynth {
  private ctx: AudioContext | null = null;
  private destinationNode: AudioNode | null = null;
  private stepTimer: number | null = null;
  private running = false;
  private stepIndex = 0;

  // Pleasant warm ambient chord progression (Cmaj7 -> Am7 -> Fmaj7 -> G6)
  private readonly chordProgression: number[][] = [
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
    [110.0, 130.81, 164.81, 196.0],  // Am7
    [87.31, 130.81, 174.61, 220.0],  // Fmaj7
    [98.0, 146.83, 196.0, 246.94],   // G6
  ];

  public start(ctx: AudioContext, targetInputNode: AudioNode) {
    this.stop();
    this.ctx = ctx;
    this.destinationNode = targetInputNode;
    this.running = true;
    this.stepIndex = 0;

    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    this.triggerBeatStep();
    this.stepTimer = window.setInterval(() => {
      if (!this.running) return;
      this.triggerBeatStep();
    }, 600);
  }

  public stop() {
    this.running = false;
    if (this.stepTimer !== null) {
      clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  private triggerBeatStep() {
    const ctx = this.ctx;
    const dest = this.destinationNode;
    if (!ctx || !dest || !this.running) return;

    const now = ctx.currentTime;
    const step = this.stepIndex++;

    // Soft sub-bass pulse on every beat for smooth rhythmic energy & Bass meter response
    try {
      const kickOsc = ctx.createOscillator();
      const kickGain = ctx.createGain();
      kickOsc.type = "sine";
      kickOsc.frequency.setValueAtTime(step % 2 === 0 ? 88 : 68, now);
      kickOsc.frequency.exponentialRampToValueAtTime(42, now + 0.16);

      kickGain.gain.setValueAtTime(0.001, now);
      kickGain.gain.linearRampToValueAtTime(step % 2 === 0 ? 0.22 : 0.12, now + 0.015);
      kickGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);

      kickOsc.connect(kickGain);
      kickGain.connect(dest);
      kickOsc.start(now);
      kickOsc.stop(now + 0.3);
    } catch {
      // ignore closed/suspended context edge cases
    }

    // Warm chord pad change every 4 steps (2.4s)
    if (step % 4 === 0) {
      const chordIdx = Math.floor(step / 4) % this.chordProgression.length;
      const notes = this.chordProgression[chordIdx];

      notes.forEach((freq, idx) => {
        try {
          const osc = ctx.createOscillator();
          const toneFilter = ctx.createBiquadFilter();
          const noteGain = ctx.createGain();

          osc.type = idx === 0 ? "triangle" : "sine";
          osc.frequency.setValueAtTime(freq, now);

          toneFilter.type = "lowpass";
          toneFilter.frequency.setValueAtTime(920 + idx * 140, now);

          const peak = idx === 0 ? 0.08 : 0.045;
          noteGain.gain.setValueAtTime(0.0005, now);
          noteGain.gain.linearRampToValueAtTime(peak, now + 0.18);
          noteGain.gain.setValueAtTime(peak * 0.85, now + 1.55);
          noteGain.gain.exponentialRampToValueAtTime(0.0005, now + 2.35);

          osc.connect(toneFilter);
          toneFilter.connect(noteGain);
          noteGain.connect(dest);

          osc.start(now);
          osc.stop(now + 2.4);
        } catch {
          // ignore
        }
      });
    }

    // Subtle soft melody / shimmer accent on off-beats for Mid/Highs visualizer motion
    if (step % 2 === 1) {
      const chordIdx = Math.floor(step / 4) % this.chordProgression.length;
      const notes = this.chordProgression[chordIdx];
      const topFreq = notes[(step % notes.length)] * 2;
      try {
        const arpOsc = ctx.createOscillator();
        const arpGain = ctx.createGain();
        arpOsc.type = "sine";
        arpOsc.frequency.setValueAtTime(topFreq, now);

        arpGain.gain.setValueAtTime(0.0005, now);
        arpGain.gain.linearRampToValueAtTime(0.032, now + 0.04);
        arpGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.45);

        arpOsc.connect(arpGain);
        arpGain.connect(dest);
        arpOsc.start(now);
        arpOsc.stop(now + 0.48);
      } catch {
        // ignore
      }
    }
  }
}
