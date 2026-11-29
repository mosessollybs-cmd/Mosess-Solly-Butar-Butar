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
 * Reads exact FFT bins from `analyserRef` using the active AudioContext sampleRate:
 * - Bass:  20 Hz – 250 Hz
 * - Mid:   250 Hz – 2,500 Hz
 * - Highs: 2,500 Hz – 16,000 Hz
 * Also supports time-domain waveform rendering via `getByteTimeDomainData`.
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
  const smoothedBarsRef = useRef<Float32Array>(new Float32Array(36));
  const smoothedBandsRef = useRef<{ bass: number; mid: number; highs: number }>({
    bass: 0,
    mid: 0,
    highs: 0,
  });

  // Zero-re-render DOM refs for Bass / Mid / Highs energy meters
  const bassBarRef = useRef<HTMLDivElement | null>(null);
  const midBarRef = useRef<HTMLDivElement | null>(null);
  const highBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !enabled) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    const barCount = 36;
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
      return peak * 0.6 + (sum / count) * 0.4;
    };

    const render = () => {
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
        for (let k = 0; k < Math.min(96, freqData.length); k++) {
          energySum += freqData[k];
        }
        hasLiveAudio = energySum > 8;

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

      // Smooth Bass / Mid / Highs band meters
      const sb = smoothedBandsRef.current;
      sb.bass += (bassTarget - sb.bass) * (bassTarget > sb.bass ? 0.55 : 0.2);
      sb.mid += (midTarget - sb.mid) * (midTarget > sb.mid ? 0.5 : 0.22);
      sb.highs += (highTarget - sb.highs) * (highTarget > sb.highs ? 0.55 : 0.24);

      if (bassBarRef.current) {
        bassBarRef.current.style.transform = `scaleX(${Math.max(0.04, Math.min(1, sb.bass))})`;
      }
      if (midBarRef.current) {
        midBarRef.current.style.transform = `scaleX(${Math.max(0.04, Math.min(1, sb.mid * 1.15))})`;
      }
      if (highBarRef.current) {
        highBarRef.current.style.transform = `scaleX(${Math.max(0.04, Math.min(1, sb.highs * 1.35))})`;
      }

      if (variant === "waveform") {
        // Real-time Oscilloscope / Dynamic Waveform synced to getByteTimeDomainData
        const centerY = height / 2;
        const points = 64;
        const step = Math.max(1, Math.floor(timeData.length / points));

        ctx.beginPath();
        ctx.moveTo(0, centerY);

        for (let p = 0; p < points; p++) {
          const x = (p / (points - 1)) * width;
          let y = centerY;
          if (hasLiveAudio) {
            const sample = (timeData[p * step] - 128) / 128;
            const amp = Math.max(-1, Math.min(1, sample * (1.2 + sb.bass * 0.6)));
            y = centerY + amp * (height * 0.44);
          }
          if (p === 0) {
            ctx.moveTo(x, y);
          } else {
            const prevX = ((p - 1) / (points - 1)) * width;
            const prevSample = hasLiveAudio
              ? Math.max(
                  -1,
                  Math.min(
                    1,
                    ((timeData[(p - 1) * step] - 128) / 128) * (1.2 + sb.bass * 0.6)
                  )
                )
              : 0;
            const prevY = centerY + prevSample * (height * 0.44);
            const midX = (prevX + x) / 2;
            const midY = (prevY + y) / 2;
            ctx.quadraticCurveTo(prevX, prevY, midX, midY);
          }
        }
        ctx.lineTo(width, centerY);

        ctx.lineWidth = hasLiveAudio ? 2 + sb.bass * 1.2 : 1.5;
        ctx.strokeStyle = hasLiveAudio
          ? "#1ED760"
          : isPlaying && isYouTube
          ? "rgba(29, 185, 84, 0.4)"
          : "rgba(255, 255, 255, 0.24)";
        ctx.stroke();

        if (hasLiveAudio) {
          ctx.lineTo(width, height);
          ctx.lineTo(0, height);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, 0, 0, height);
          grad.addColorStop(0, "rgba(30, 215, 96, 0.24)");
          grad.addColorStop(1, "rgba(29, 185, 84, 0.0)");
          ctx.fillStyle = grad;
          ctx.fill();
        }
      } else {
        // Real-time 36-Band Logarithmic Frequency Spectrum Bars (Bass -> Mid -> Highs)
        const gap = 3;
        const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);
        const sampleRate = analyser?.context?.sampleRate || 48000;
        const minHz = 30;
        const maxHz = Math.min(15500, sampleRate / 2);

        for (let i = 0; i < barCount; i++) {
          let target = 0.06;

          if (hasLiveAudio) {
            const norm0 = i / barCount;
            const norm1 = (i + 1) / barCount;
            const f0 = minHz * Math.pow(maxHz / minHz, norm0);
            const f1 = minHz * Math.pow(maxHz / minHz, norm1);

            const b0 = hzToBin(f0, sampleRate, freqData.length);
            const b1 = Math.max(b0, hzToBin(f1, sampleRate, freqData.length));
            const bandEnergy = avgRangeEnergy(freqData, b0, b1);

            // Perceptual weighting: keep sub-bass punchy and vocal mids/highs clear
            const perceptualGain = 0.9 + norm0 * 0.55;
            target = Math.max(0.06, Math.min(1.0, bandEnergy * perceptualGain));
          }

          const prev = smoothed[i] || 0.06;
          const speed = target > prev ? 0.58 : 0.22;
          const val = prev + (target - prev) * speed;
          smoothed[i] = val;

          const barH = Math.max(3, val * (height - 4));
          const x = i * (barW + gap);
          const y = height - barH;

          if (hasLiveAudio) {
            if (i < 11) {
              ctx.fillStyle = val > 0.65 ? "#1ED760" : "#1DB954"; // Bass
            } else if (i < 25) {
              ctx.fillStyle = val > 0.6 ? "#34D399" : "#1ED760"; // Mid / Vocals
            } else {
              ctx.fillStyle = val > 0.5 ? "#A7F3D0" : "#6EE7B7"; // Highs / Treble
            }
          } else {
            ctx.fillStyle =
              isPlaying && isYouTube
                ? "rgba(29, 185, 84, 0.34)"
                : "rgba(255, 255, 255, 0.18)";
          }

          const radius = Math.min(3, barW / 2);
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, [radius, radius, 1, 1]);
          ctx.fill();
        }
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
                className="h-full w-full origin-left rounded-full bg-[#1DB954] transition-transform duration-75"
                style={{ transform: "scaleX(0.04)" }}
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
                className="h-full w-full origin-left rounded-full bg-[#1ED760] transition-transform duration-75"
                style={{ transform: "scaleX(0.04)" }}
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
                className="h-full w-full origin-left rounded-full bg-[#6EE7B7] transition-transform duration-75"
                style={{ transform: "scaleX(0.04)" }}
              />
            </div>
          </div>
        </div>
      )}

      {isPlaying && isYouTube && (
        <p className="text-center text-[10px] text-neutral-400">
          Spektrum penuh aktif pada file offline &amp; direct audio stream
        </p>
      )}
    </div>
  );
};
