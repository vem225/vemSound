export const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000] as const;
export const NUM_BANDS = EQ_FREQUENCIES.length;
export const MIN_GAIN_DB = -12;
export const MAX_GAIN_DB = 12;

export type EqPreset = {
  id: string;
  name: string;
  gains: number[];
};

export const FLAT_GAINS: number[] = Array<number>(NUM_BANDS).fill(0);

export const PRESETS: EqPreset[] = [
  { id: "flat", name: "Плоский", gains: [0, 0, 0, 0, 0, 0, 0, 0] },
  { id: "bass", name: "Басы", gains: [6, 5, 4, 2, 0, 0, 0, 0] },
  { id: "vocal", name: "Вокал", gains: [-2, -1, 0, 3, 4, 4, 2, 0] },
  { id: "rock", name: "Рок", gains: [4, 3, 1, -1, -1, 2, 4, 5] },
  { id: "electronic", name: "Электро", gains: [5, 4, 1, 0, -1, 2, 4, 5] },
  { id: "night", name: "Ночь", gains: [-3, -2, 0, 2, 2, 1, -1, -3] },
];

export function bandLabel(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}

export function clampGain(value: number): number {
  const clamped = Math.max(MIN_GAIN_DB, Math.min(MAX_GAIN_DB, value));
  return Math.round(clamped * 2) / 2;
}

export function sameGains(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) < 0.01);
}
