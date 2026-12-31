import { useEffect, useRef } from "react";

export type VisualizerMode =
  | "bars"
  | "wave"
  | "circle"
  | "particles"
  | "clouds"
  | "spectrum"
  | "pulse";

export type VisualizerEffects = {
  clouds: boolean;
  bars: boolean;
  wave: boolean;
  particles: boolean;
  glow: boolean;
  mirror: boolean;
};

type Props = {
  getAnalyser: () => AnalyserNode | null;
  playing: boolean;
  enabled: boolean;
  mode: VisualizerMode;
  effects: VisualizerEffects;
};

const MODES: VisualizerMode[] = ["bars", "wave", "circle", "particles", "clouds", "spectrum", "pulse"];

export function Visualizer({ getAnalyser, playing, enabled, mode, effects }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const effectsRef = useRef(effects);
  effectsRef.current = effects;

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
    const particles = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.002,
      vy: (Math.random() - 0.5) * 0.002,
      size: 1 + Math.random() * 2.5,
    }));
    let smooth = 0;
    let start = performance.now();

    const bandValue = (from: number, to: number) => {
      if (!playingRef.current) return 0;
      let sum = 0;
      const a = Math.max(0, from);
      const b = Math.min(freq.length, to);
      for (let i = a; i < b; i++) sum += freq[i];
      return sum / (Math.max(1, b - a) * 255);
    };

    const drawCloudsLayer = (t: number) => {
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
    };

    const drawBarsLayer = (t: number, level: number, glow: boolean) => {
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
        if (glow) {
          ctx.shadowColor = "rgba(34, 211, 238, 0.7)";
          ctx.shadowBlur = 10;
        }
        for (const side of [-1, 1]) {
          const x = side < 0 ? width / 2 - gap / 2 - (i + 1) * barWidth - i * gap : width / 2 + gap / 2 + i * barWidth + i * gap;
          const r = Math.min(barWidth / 2, 4);
          ctx.beginPath();
          ctx.roundRect(x, baseY - barHeight, barWidth, barHeight, [r, r, 0, 0]);
          ctx.fill();
        }
        ctx.shadowBlur = 0;
        if (effectsRef.current.mirror) {
          for (const side of [-1, 1]) {
            const x = side < 0 ? width / 2 - gap / 2 - (i + 1) * barWidth - i * gap : width / 2 + gap / 2 + i * barWidth + i * gap;
            const r = Math.min(barWidth / 2, 4);
            ctx.beginPath();
            ctx.roundRect(x, 0, barWidth, barHeight * 0.35, [0, 0, r, r]);
            ctx.fill();
          }
        }
      }
    };

    const drawWaveLayer = (glow: boolean) => {
      ctx.beginPath();
      const mid = height * 0.56;
      for (let i = 0; i < wave.length; i++) {
        const x = (i / (wave.length - 1)) * width;
        const amp = ((wave[i] - 128) / 128) * height * 0.16 * (playingRef.current ? 1 : 0.4);
        const idle = playingRef.current ? 0 : Math.sin(i * 0.05 + performance.now() / 1000 * 1.4) * 6;
        const y = mid + amp + idle;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(216, 180, 254, 0.6)";
      ctx.lineWidth = 2;
      if (glow) {
        ctx.shadowColor = "rgba(139, 92, 246, 0.8)";
        ctx.shadowBlur = 14;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    const drawCircleLayer = (glow: boolean) => {
      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.22;
      const count = 64;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const from = Math.floor((i / count) * 96);
        const to = Math.min(freq.length, from + 3);
        const v = playingRef.current ? bandValue(from, to) : 0.05 + 0.03 * Math.abs(Math.sin(i * 0.4 + performance.now() / 1000 * 2));
        const len = v * radius * 2.4 + 4;
        const x1 = cx + Math.cos(angle) * radius;
        const y1 = cy + Math.sin(angle) * radius;
        const x2 = cx + Math.cos(angle) * (radius + len);
        const y2 = cy + Math.sin(angle) * (radius + len);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.strokeStyle = "rgba(34, 211, 238, 0.8)";
      ctx.lineWidth = 2.5;
      if (glow) {
        ctx.shadowColor = "rgba(34, 211, 238, 0.9)";
        ctx.shadowBlur = 12;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    const drawParticlesLayer = (energy: number) => {
      particles.forEach((p) => {
        p.x += p.vx + (Math.random() - 0.5) * 0.0008 * energy;
        p.y += p.vy + (Math.random() - 0.5) * 0.0008 * energy;
        if (p.x < 0) p.x = 1;
        if (p.x > 1) p.x = 0;
        if (p.y < 0) p.y = 1;
        if (p.y > 1) p.y = 0;
        const size = p.size * (0.6 + energy * 2.5);
        const alpha = 0.25 + energy * 0.6;
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(167, 139, 250, ${alpha.toFixed(3)})`;
        ctx.fill();
      });
    };

    const drawSpectrumLayer = (glow: boolean) => {
      const count = 48;
      const gap = 2;
      const barW = (width - gap * (count - 1)) / count;
      for (let i = 0; i < count; i++) {
        const from = Math.floor((i / count) * 96);
        const to = Math.min(freq.length, from + 3);
        const v = playingRef.current ? bandValue(from, to) : 0.05 + 0.03 * Math.abs(Math.sin(i * 0.3 + performance.now() / 1000 * 1.5));
        const h = Math.max(2, v * height * 0.6);
        const x = i * (barW + gap);
        const gradient = ctx.createLinearGradient(0, height - h, 0, height);
        gradient.addColorStop(0, "rgba(34, 211, 238, 0.85)");
        gradient.addColorStop(1, "rgba(139, 92, 246, 0.6)");
        ctx.fillStyle = gradient;
        if (glow) {
          ctx.shadowColor = "rgba(34, 211, 238, 0.7)";
          ctx.shadowBlur = 8;
        }
        ctx.fillRect(x, height - h, barW, h);
        ctx.shadowBlur = 0;
      }
    };

    const drawPulseLayer = (level: number, glow: boolean) => {
      const cx = width / 2;
      const cy = height / 2;
      const r = Math.min(width, height) * (0.12 + level * 0.28);
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2);
      gradient.addColorStop(0, "rgba(139, 92, 246, 0.55)");
      gradient.addColorStop(0.6, "rgba(34, 211, 238, 0.25)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(216, 180, 254, 0.8)";
      ctx.lineWidth = 3;
      if (glow) {
        ctx.shadowColor = "rgba(216, 180, 254, 0.9)";
        ctx.shadowBlur = 18;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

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
        for (let i = 0; i < freq.length; i++) freq[i] = 0;
        for (let i = 0; i < wave.length; i++) wave[i] = 128;
      }
      smooth += (energy - smooth) * 0.12;
      const level = playingRef.current ? Math.max(0.04, Math.min(1, smooth * 2.2)) : 0.05;

      ctx.clearRect(0, 0, width, height);

      const m = modeRef.current;
      const eff = effectsRef.current;
      const glow = eff.glow;

      // Background clouds.
      if (eff.clouds || m === "clouds") drawCloudsLayer(t);

      // Particles.
      if (m === "particles" || eff.particles) drawParticlesLayer(energy);

      // Primary mode visuals.
      if (m === "bars") drawBarsLayer(t, level, glow);
      if (m === "wave") drawWaveLayer(glow);
      if (m === "circle") drawCircleLayer(glow);
      if (m === "spectrum") drawSpectrumLayer(glow);
      if (m === "pulse") drawPulseLayer(level, glow);

      // Optional overlays.
      if (eff.bars && m !== "bars" && m !== "spectrum") drawBarsLayer(t, level, glow);
      if (eff.wave && m !== "wave") drawWaveLayer(glow);
      if (eff.particles && m !== "particles") drawParticlesLayer(energy);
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

export { MODES };