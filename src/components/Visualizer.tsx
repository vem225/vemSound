import { useEffect, useRef } from "react";

type Props = {
  getAnalyser: () => AnalyserNode | null;
  playing: boolean;
  enabled: boolean;
};

/**
 * "Light music" background: frequency bars, a waveform and soft colour
 * clouds driven by the real audio output (Web Audio AnalyserNode).
 */
export function Visualizer({ getAnalyser, playing, enabled }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const freq = new Uint8Array(128);
    const wave = new Uint8Array(256);
    const bars = new Float32Array(64).fill(0);
    const clouds = new Float32Array(4).fill(0);
    let smooth = 0;
    let start = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const t = (now - start) / 1000;
      const analyser = getAnalyser();
      let energy = 0;

      if (analyser && playingRef.current) {
        analyser.getByteFrequencyData(freq);
        analyser.getByteTimeDomainData(wave);
        let sum = 0;
        for (let i = 0; i < freq.length; i++) sum += freq[i];
        energy = sum / freq.length / 255;
      } else {
        // Gentle idle motion while paused or before the first play.
        for (let i = 0; i < freq.length; i++) freq[i] = 0;
        for (let i = 0; i < wave.length; i++) wave[i] = 128;
      }
      smooth += (energy - smooth) * 0.12;
      const level = playingRef.current ? Math.max(0.04, Math.min(1, smooth * 2.2)) : 0.05;

      ctx.clearRect(0, 0, width, height);

      // 1. Colour clouds behind everything.
      const cloudBands = [
        [0, 8, 0.22, 0.32, [139, 92, 246]],
        [8, 24, 0.6, 0.5, [34, 211, 238]],
        [24, 64, 0.82, 0.72, [167, 139, 250]],
        [64, 128, 0.42, 0.85, [56, 189, 248]],
      ] as const;
      cloudBands.forEach(([from, to, cx, cy, rgb], index) => {
        let band = 0;
        if (playingRef.current) {
          for (let i = from; i < to; i++) band += freq[i];
          band = band / ((to - from) * 255);
        } else {
          band = 0.08 + 0.05 * Math.sin(t * 0.7 + index * 1.7);
        }
        clouds[index] += (band - clouds[index]) * 0.1;
        const strength = 0.1 + clouds[index] * 0.55;
        const x = width * (cx + Math.sin(t * 0.25 + index * 2.1) * 0.08);
        const y = height * (cy + Math.cos(t * 0.21 + index * 1.3) * 0.1);
        const radius = Math.max(width, height) * (0.35 + clouds[index] * 0.45);
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${strength.toFixed(3)})`);
        gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
      });

      // 2. Waveform line.
      ctx.beginPath();
      const mid = height * 0.56;
      for (let i = 0; i < wave.length; i++) {
        const x = (i / (wave.length - 1)) * width;
        const amp = ((wave[i] - 128) / 128) * height * 0.16 * (playingRef.current ? 1 : 0.4);
        const idle = playingRef.current ? 0 : Math.sin(i * 0.05 + t * 1.4) * 6;
        const y = mid + amp + idle;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(216, 180, 254, 0.5)";
      ctx.lineWidth = 1.6;
      ctx.shadowColor = "rgba(139, 92, 246, 0.8)";
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 3. Frequency bars along the bottom, mirrored left/right.
      const count = bars.length;
      const gap = Math.max(2, width / 420);
      const barWidth = Math.max(3, (width - gap * (count * 2 + 1)) / (count * 2));
      const baseY = height;
      for (let i = 0; i < count; i++) {
        let value = 0;
        if (playingRef.current) {
          const a = Math.floor(Math.pow(i / count, 1.7) * 96) + 1;
          const b = Math.min(freq.length, a + 4);
          for (let k = a; k < b; k++) value += freq[k];
          value = value / ((b - a) * 255);
          value = Math.min(1, Math.pow(value, 1.25) * 1.15);
        } else {
          value = 0.04 + 0.03 * Math.abs(Math.sin(i * 0.35 + t * 1.8));
        }
        bars[i] += (value - bars[i]) * (value > bars[i] ? 0.45 : 0.14);
        const barHeight = Math.max(3, bars[i] * height * 0.42 * (0.8 + level * 0.4));
        const gradient = ctx.createLinearGradient(0, baseY - barHeight, 0, baseY);
        const alpha = 0.35 + bars[i] * 0.65;
        gradient.addColorStop(0, `rgba(34, 211, 238, ${alpha.toFixed(3)})`);
        gradient.addColorStop(1, `rgba(139, 92, 246, ${(alpha * 0.75).toFixed(3)})`);
        ctx.fillStyle = gradient;
        for (const side of [-1, 1]) {
          const x = side < 0 ? width / 2 - gap / 2 - (i + 1) * barWidth - i * gap : width / 2 + gap / 2 + i * barWidth + i * gap;
          const r = Math.min(barWidth / 2, 4);
          ctx.beginPath();
          ctx.roundRect(x, baseY - barHeight, barWidth, barHeight, [r, r, 0, 0]);
          ctx.fill();
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [enabled, getAnalyser]);

  if (!enabled) return null;
  return <canvas ref={canvasRef} className="visualizer" aria-hidden="true" />;
}
