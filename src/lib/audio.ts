import { clampGain, EQ_FREQUENCIES, NUM_BANDS } from "./equalizer";

export type Track = {
  id: string;
  title: string;
  artist: string;
  url: string;
  fileName: string;
  album?: string;
  duration?: number;
  cover?: string;
  /** Path to a cached cover file on disk; used to restore the cover after restart. */
  coverPath?: string;
  path?: string;
  source?: "local" | "download" | "archive";
};

export type EngineEvents = {
  onTime: (time: number, duration: number) => void;
  onEnded: () => void;
  onPlayState: (playing: boolean) => void;
  onError?: (message: string) => void;
};

/**
 * Lightweight playback engine on top of HTMLAudioElement.
 * The equalizer chain is built once, on first play, and uses one biquad
 * filter per band. Disabled bands sit at 0 dB, so cost stays tiny.
 */
export class AudioEngine {
  private audio: HTMLAudioElement;
  private context: AudioContext | null = null;
  private chainDisabled = false;
  private filters: BiquadFilterNode[] = [];
  private analyserNode: AnalyserNode | null = null;
  private gains: number[] = Array<number>(NUM_BANDS).fill(0);
  private eqEnabled = false;
  private events: EngineEvents | null = null;
  private pendingSeek: number | null = null;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = "metadata";
    // The asset protocol answers with the window origin, so request CORS to
    // allow Web Audio (equalizer, visualizer) to read the samples.
    this.audio.crossOrigin = "anonymous";
  }

  bind(events: EngineEvents): void {
    this.events = events;
    this.audio.addEventListener("timeupdate", () => {
      events.onTime(this.audio.currentTime, Number.isFinite(this.audio.duration) ? this.audio.duration : 0);
    });
    this.audio.addEventListener("durationchange", () => {
      events.onTime(this.audio.currentTime, Number.isFinite(this.audio.duration) ? this.audio.duration : 0);
    });
    // Apply a saved playback position once the track metadata is ready.
    this.audio.addEventListener("loadedmetadata", () => {
      if (this.pendingSeek !== null) {
        const target = this.pendingSeek;
        this.pendingSeek = null;
        if (Number.isFinite(target) && target > 0 && (!Number.isFinite(this.audio.duration) || target < this.audio.duration - 1)) {
          try {
            this.audio.currentTime = target;
          } catch {
            // seeking is not possible yet; ignore
          }
        }
      }
    });
    this.audio.addEventListener("ended", events.onEnded);
    this.audio.addEventListener("play", () => events.onPlayState(true));
    this.audio.addEventListener("pause", () => events.onPlayState(false));
    this.audio.addEventListener("error", () => {
      const mediaError = this.audio.error;
      const message = mediaError ? `Код ${mediaError.code}: ${mediaError.message || "ошибка воспроизведения"}` : "Ошибка воспроизведения";
      events.onError?.(message);
    });
  }

  private ensureChain(): void {
    if (this.context || this.chainDisabled) return;
    try {
      const context = new AudioContext();
      const source = context.createMediaElementSource(this.audio);
      let node: AudioNode = source;
      for (const hz of EQ_FREQUENCIES) {
        const filter = context.createBiquadFilter();
        filter.type = "peaking";
        filter.frequency.value = hz;
        filter.Q.value = 1.1;
        filter.gain.value = 0;
        node.connect(filter);
        node = filter;
        this.filters.push(filter);
      }
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      node.connect(analyser);
      analyser.connect(context.destination);
      this.analyserNode = analyser;
      this.context = context;
      this.applyFilters();
    } catch (error) {
      this.chainDisabled = true;
      this.filters = [];
      this.analyserNode = null;
      this.context = null;
      console.error("Audio chain disabled:", error);
    }
  }

  /** Analyser for the music visualizer. Null until the first play. */
  getAnalyser(): AnalyserNode | null {
    return this.analyserNode;
  }

  private applyFilters(): void {
    this.filters.forEach((filter, index) => {
      filter.gain.value = this.eqEnabled ? clampGain(this.gains[index] ?? 0) : 0;
    });
  }

  setEq(gains: number[], enabled: boolean): void {
    this.gains = [...gains];
    this.eqEnabled = enabled;
    this.applyFilters();
  }

  load(track: Track | null, startAt = 0): void {
    this.audio.pause();
    if (!track) {
      this.audio.removeAttribute("src");
      this.pendingSeek = null;
      return;
    }
    this.pendingSeek = startAt > 0 ? startAt : null;
    // Blob/data URLs are same-origin; forcing CORS there can make the Android
    // WebView refuse to play them, so only request CORS for real remote/asset URLs.
    const needsCors = !track.url.startsWith("blob:") && !track.url.startsWith("data:");
    this.audio.crossOrigin = needsCors ? "anonymous" : null;
    this.audio.src = track.url;
    this.audio.load();
  }

  async play(): Promise<void> {
    if (!this.audio.src) {
      this.events?.onError?.("Пустой адрес трека");
      return;
    }
    try {
      this.ensureChain();
      if (this.context?.state === "suspended") await this.context.resume();
      await this.audio.play();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.events?.onError?.(message || "Не удалось воспроизвести трек");
      throw error;
    }
  }

  pause(): void {
    this.audio.pause();
  }

  /** Resumes a suspended audio context (for example after opening the lyrics view). */
  async resumeContext(): Promise<void> {
    if (this.context?.state === "suspended") {
      await this.context.resume().catch(() => undefined);
    }
  }

  seek(seconds: number): void {
    if (Number.isFinite(seconds)) this.audio.currentTime = seconds;
  }

  setVolume(value: number): void {
    this.audio.volume = Math.max(0, Math.min(1, value));
  }
}
