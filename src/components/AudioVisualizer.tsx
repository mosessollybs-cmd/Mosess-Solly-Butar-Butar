import React, { useEffect, useRef } from "react";

export type VisualizerVariant = "bars" | "waveform";

interface AudioVisualizerProps {
  analyserRef: React.RefObject<AnalyserNode | null>;
  isPlaying: boolean;
  enabled: boolean;
  isYouTube?: boolean;
  compact?: boolean;
  variant?: VisualizerVariant;
  showBandMeters?: boolean;
}

/**
 * Real-time Web Audio API Spectrum & Waveform Visualizer
 * - Tight rounded pill spectrum bars with vertical Neon Green (#4ADE80) -> Emerald (#10B981 / #059669) gradient
 * - Smooth gentle breathing idle wave when paused (zero rigid/dashed artifacts)
 * - Bass (20-250Hz), Mid (250-2.5kHz), Highs (2.5k-15kHz) zero-re-render meters
 */
export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  analyserRef,
  isPlaying,
  enabled,
  isYouTube = false,
  compact = false,
  variant = "bars",
  showBandMeters = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedBarsRef = useRef<Float32Array>(new Float32Array(44));
  const smoothedBandsRef = useRef<{ bass: number; mid: number; highs: number }>({
    bass: 0,
    mid: 0,
    highs: 0,
  });

  const bassBarRef = useRef<HTMLDivElement | null>(null);
  const midBarRef = useRef<HTMLDivElement | null>(null);
  const highBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !enabled) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    const barCount = 44;
    const smoothed = smoothedBarsRef.current;
    let freqData = new Uint8Array(512);
    let timeData = new Uint8Array(1024);

    const hzToBin = (hz: number, sampleRate: number, binCount: number) => {
      const nyquist = sampleRate / 2;
      const idx = Math.round((hz / nyquist) * binCount);
      return Math.max(0, Math.min(binCount - 1, idx));
    };

    const avgRangeEnergy = (
      data: Uint8Array,
      startBin: number,
      endBin: number
    ): number => {
      const s = Math.max(0, startBin);
      const e = Math.min(data.length - 1, Math.max(s, endBin));
      let sum = 0;
      let peak = 0;
      let count = 0;
      for (let i = s; i <= e; i++) {
        const norm = data[i] / 255;
        sum += norm;
        if (norm > peak) peak = norm;
        count++;
      }
      if (count === 0) return 0;
      return peak * 0.62 + (sum / count) * 0.38;
    };

    const render = (nowMs: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width > 0 && height > 0) {
        if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
          canvas.width = width * dpr;
          canvas.height = height * dpr;
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const analyser = analyserRef.current;
      let hasLiveAudio = false;
      let bassTarget = 0;
      let midTarget = 0;
      let highTarget = 0;

      if (analyser && isPlaying && !isYouTube) {
        if (freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(analyser.frequencyBinCount);
        }
        if (timeData.length !== analyser.fftSize) {
          timeData = new Uint8Array(analyser.fftSize);
        }
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        let energySum = 0;
        for (let k = 0; k < Math.min(110, freqData.length); k++) {
          energySum += freqData[k];
        }
        hasLiveAudio = energySum > 6;

        if (hasLiveAudio) {
          const sampleRate = analyser.context?.sampleRate || 48000;
          const bins = freqData.length;
          bassTarget = avgRangeEnergy(
            freqData,
            hzToBin(20, sampleRate, bins),
            hzToBin(250, sampleRate, bins)
          );
          midTarget = avgRangeEnergy(
            freqData,
            hzToBin(250, sampleRate, bins),
            hzToBin(2500, sampleRate, bins)
          );
          highTarget = avgRangeEnergy(
            freqData,
            hzToBin(2500, sampleRate, bins),
            hzToBin(15000, sampleRate, bins)
          );
        }
      }

      const sb = smoothedBandsRef.current;
      sb.bass += (bassTarget - sb.bass) * (bassTarget > sb.bass ? 0.56 : 0.18);
      sb.mid += (midTarget - sb.mid) * (midTarget > sb.mid ? 0.52 : 0.2);
      sb.highs += (highTarget - sb.highs) * (highTarget > sb.highs ? 0.56 : 0.22);

      if (bassBarRef.current) {
        bassBarRef.current.style.transform = `scaleX(${Math.max(0.05, Math.min(1, sb.bass))})`;
      }
      if (midBarRef.current) {
        midBarRef.current.style.transform = `scaleX(${Math.max(0.05, Math.min(1, sb.mid * 1.15))})`;
      }
      if (highBarRef.current) {
        highBarRef.current.style.transform = `scaleX(${Math.max(0.05, Math.min(1, sb.highs * 1.35))})`;
      }

      const phase = nowMs * 0.0022;

      // Render smooth gentle breathing wave whenever paused OR in waveform mode without live FFT
      if (variant === "waveform" || !hasLiveAudio) {
        const centerY = height * (variant === "bars" && !hasLiveAudio ? 0.62 : 0.5);
        const points = 72;
        const step = Math.max(1, Math.floor(timeData.length / points));

        const computeY = (idx: number): number => {
          const ratio = idx / (points - 1);
          if (hasLiveAudio && variant === "waveform") {
            const sample = (timeData[idx * step] - 128) / 128;
            const amp = Math.max(-1, Math.min(1, sample * (1.25 + sb.bass * 0.6)));
            return centerY + amp * (height * 0.44);
          }
          // Smooth gentle idle / ambient breathing wave (rounded organic sine motion)
          const env = Math.sin(ratio * Math.PI);
          const breathAmp = isPlaying ? height * 0.2 : height * 0.12;
          const speed = isPlaying ? 1.7 : 0.85;
          const wave =
            Math.sin(ratio * Math.PI * 3.2 + phase * speed) * 0.65 +
            Math.cos(ratio * Math.PI * 5.0 - phase * speed * 0.7) * 0.35;
          return centerY + wave * env * breathAmp;
        };

        ctx.beginPath();
        const y0 = computeY(0);
        ctx.moveTo(0, y0);
        for (let p = 1; p < points; p++) {
          const prevX = ((p - 1) / (points - 1)) * width;
          const prevY = computeY(p - 1);
          const x = (p / (points - 1)) * width;
          const y = computeY(p);
          const midX = (prevX + x) / 2;
          const midY = (prevY + y) / 2;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
        }
        ctx.lineTo(width, computeY(points - 1));

        const strokeGrad = ctx.createLinearGradient(0, 0, width, 0);
        if (hasLiveAudio) {
          strokeGrad.addColorStop(0, "#10B981");
          strokeGrad.addColorStop(0.5, "#4ADE80");
          strokeGrad.addColorStop(1, "#22FF88");
        } else {
          strokeGrad.addColorStop(0, "rgba(16, 185, 129, 0.32)");
          strokeGrad.addColorStop(0.5, "rgba(74, 222, 128, 0.58)");
          strokeGrad.addColorStop(1, "rgba(16, 185, 129, 0.32)");
        }

        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = hasLiveAudio ? 2.4 + sb.bass * 1.1 : 2.0;
        ctx.strokeStyle = strokeGrad;
        ctx.stroke();

        // Subtle emerald area wash underneath curve
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        const fillGrad = ctx.createLinearGradient(0, 0, 0, height);
        fillGrad.addColorStop(0, hasLiveAudio ? "rgba(74, 222, 128, 0.24)" : "rgba(16, 185, 129, 0.11)");
        fillGrad.addColorStop(1, "rgba(5, 150, 105, 0)");
        ctx.fillStyle = fillGrad;
        ctx.fill();

        ctx.restore();
        animId = requestAnimationFrame(render);
        return;
      }

      // Live Real-Time Tight Rounded Pill Spectrum Bars (Neon Green -> Deep Emerald vertical gradient)
      const gap = 2.5;
      const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);
      const sampleRate = analyser?.context?.sampleRate || 48000;
      const minHz = 28;
      const maxHz = Math.min(15500, sampleRate / 2);

      for (let i = 0; i < barCount; i++) {
        const norm0 = i / barCount;
        const norm1 = (i + 1) / barCount;
        const f0 = minHz * Math.pow(maxHz / minHz, norm0);
        const f1 = minHz * Math.pow(maxHz / minHz, norm1);

        const b0 = hzToBin(f0, sampleRate, freqData.length);
        const b1 = Math.max(b0, hzToBin(f1, sampleRate, freqData.length));
        const bandEnergy = avgRangeEnergy(freqData, b0, b1);

        const perceptualGain = 0.92 + norm0 * 0.58;
        const target = Math.max(0.08, Math.min(1.0, bandEnergy * perceptualGain));

        const prev = smoothed[i] || 0.08;
        const speed = target > prev ? 0.62 : 0.22;
        const val = prev + (target - prev) * speed;
        smoothed[i] = val;

        const barH = Math.max(barW, val * (height - 4));
        const x = i * (barW + gap);
        const y = height - barH;

        const pillGrad = ctx.createLinearGradient(0, y, 0, height);
        pillGrad.addColorStop(0, val > 0.65 ? "#6EE7B7" : "#4ADE80"); // Bright neon green peak
        pillGrad.addColorStop(0.5, "#10B981"); // Vibrant emerald mid
        pillGrad.addColorStop(1, "#059669"); // Deep emerald base

        ctx.fillStyle = pillGrad;
        const radius = barW / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, radius);
        ctx.fill();
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [analyserRef, isPlaying, enabled, isYouTube, variant]);

  if (!enabled) return null;

  return (
    <div className="w-full space-y-2">
      <canvas
        ref={canvasRef}
        aria-label="Real-time Web Audio Spectrum Visualizer"
        className={`block w-full ${compact ? "h-9" : "h-14"}`}
      />

      {showBandMeters && (
        <div className="grid grid-cols-3 gap-2.5 pt-0.5 text-[10px] font-semibold text-neutral-400">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span>Bass</span>
              <span className="font-mono-tabular text-neutral-500">20–250Hz</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                ref={bassBarRef}
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#059669] to-[#4ADE80] transition-transform duration-75"
                style={{ transform: "scaleX(0.05)" }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span>Mid</span>
              <span className="font-mono-tabular text-neutral-500">250–2.5k</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                ref={midBarRef}
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#10B981] to-[#6EE7B7] transition-transform duration-75"
                style={{ transform: "scaleX(0.05)" }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span>Highs</span>
              <span className="font-mono-tabular text-neutral-500">2.5–15k</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                ref={highBarRef}
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#34D399] to-[#A7F3D0] transition-transform duration-75"
                style={{ transform: "scaleX(0.05)" }}
              />
            </div>
          </div>
        </div>
      )}

      {isPlaying && isYouTube && (
        <p className="text-center text-[10px] text-neutral-400">
          Spektrum penuh aktif pada direct stream &amp; file audio lokal
        </p>
      )}
    </div>
  );
};
