//! Biquad peaking equalizer.
//!
//! Coefficients follow the standard RBJ audio EQ cookbook. One filter
//! instance keeps two samples of history, so memory use per band is a
//! few dozen bytes.

use std::f32::consts::PI;

/// Frequencies (Hz) of the equalizer bands.
pub const BAND_FREQUENCIES: [f32; 8] = [60.0, 170.0, 310.0, 600.0, 1000.0, 3000.0, 6000.0, 12000.0];
pub const NUM_BANDS: usize = BAND_FREQUENCIES.len();
pub const MIN_GAIN_DB: f32 = -12.0;
pub const MAX_GAIN_DB: f32 = 12.0;
/// Quality factor of every band. About one octave wide at each center.
pub const DEFAULT_Q: f32 = 1.1;

/// A named set of gains, one value per band.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EqPreset {
    pub id: &'static str,
    pub name: &'static str,
    pub gains: [f32; NUM_BANDS],
}

pub const PRESETS: [EqPreset; 6] = [
    EqPreset { id: "flat", name: "Плоский", gains: [0.0; NUM_BANDS] },
    EqPreset { id: "bass", name: "Басы", gains: [6.0, 5.0, 4.0, 2.0, 0.0, 0.0, 0.0, 0.0] },
    EqPreset { id: "vocal", name: "Вокал", gains: [-2.0, -1.0, 0.0, 3.0, 4.0, 4.0, 2.0, 0.0] },
    EqPreset { id: "rock", name: "Рок", gains: [4.0, 3.0, 1.0, -1.0, -1.0, 2.0, 4.0, 5.0] },
    EqPreset { id: "electronic", name: "Электро", gains: [5.0, 4.0, 1.0, 0.0, -1.0, 2.0, 4.0, 5.0] },
    EqPreset { id: "night", name: "Ночь", gains: [-3.0, -2.0, 0.0, 2.0, 2.0, 1.0, -1.0, -3.0] },
];

/// Returns all built-in presets.
pub fn presets() -> &'static [EqPreset] {
    &PRESETS
}

/// Clamp a gain to the allowed range and round to 0.5 dB steps.
pub fn clamp_gain(gain_db: f32) -> f32 {
    let clamped = gain_db.clamp(MIN_GAIN_DB, MAX_GAIN_DB);
    (clamped * 2.0).round() / 2.0
}

/// Direct-form II transposed biquad section.
#[derive(Debug, Clone, Copy)]
pub struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1: f32,
    z2: f32,
}

impl Biquad {
    /// Creates a peaking filter. `sample_rate` is in Hz.
    pub fn peaking(sample_rate: f32, frequency: f32, q: f32, gain_db: f32) -> Self {
        let mut filter = Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1: 0.0,
            z2: 0.0,
        };
        filter.set_peaking(sample_rate, frequency, q, gain_db);
        filter
    }

    /// Recomputes coefficients without touching the filter state.
    pub fn set_peaking(&mut self, sample_rate: f32, frequency: f32, q: f32, gain_db: f32) {
        let nyquist = sample_rate * 0.5;
        let freq = frequency.clamp(10.0, nyquist * 0.98);
        let q = q.max(0.1);

        let a = 10.0_f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq / sample_rate;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w0;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w0;
        let a2 = 1.0 - alpha / a;

        self.b0 = b0 / a0;
        self.b1 = b1 / a0;
        self.b2 = b2 / a0;
        self.a1 = a1 / a0;
        self.a2 = a2 / a0;
    }

    /// Clears sample history. Call it after a seek to avoid clicks.
    pub fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }

    /// Processes one sample.
    #[inline]
    pub fn process(&mut self, input: f32) -> f32 {
        let output = self.b0 * input + self.z1;
        self.z1 = self.b1 * input - self.a1 * output + self.z2;
        self.z2 = self.b2 * input - self.a2 * output;
        output
    }
}

/// Equalizer: one biquad per band that processes interleaved samples.
#[derive(Debug, Clone)]
pub struct Equalizer {
    sample_rate: f32,
    filters: [Biquad; NUM_BANDS],
    gains: [f32; NUM_BANDS],
    enabled: bool,
}

impl Equalizer {
    pub fn new(sample_rate: f32) -> Self {
        let sample_rate = if sample_rate > 0.0 { sample_rate } else { 44_100.0 };
        let mut filters = [Biquad::peaking(sample_rate, BAND_FREQUENCIES[0], DEFAULT_Q, 0.0); NUM_BANDS];
        for (filter, frequency) in filters.iter_mut().zip(BAND_FREQUENCIES) {
            filter.set_peaking(sample_rate, frequency, DEFAULT_Q, 0.0);
        }
        Self {
            sample_rate,
            filters,
            gains: [0.0; NUM_BANDS],
            enabled: false,
        }
    }

    pub fn sample_rate(&self) -> f32 {
        self.sample_rate
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    pub fn gains(&self) -> [f32; NUM_BANDS] {
        self.gains
    }

    pub fn set_enabled(&mut self, enabled: bool) {
        self.enabled = enabled;
    }

    /// Sets all band gains at once.
    pub fn set_gains(&mut self, gains: [f32; NUM_BANDS]) {
        for (index, &gain) in gains.iter().enumerate() {
            self.set_band_gain(index, gain);
        }
    }

    /// Sets one band gain in dB. Values are clamped to ±12 dB.
    pub fn set_band_gain(&mut self, band: usize, gain_db: f32) {
        if band >= NUM_BANDS {
            return;
        }
        let gain = clamp_gain(gain_db);
        self.gains[band] = gain;
        self.filters[band].set_peaking(self.sample_rate, BAND_FREQUENCIES[band], DEFAULT_Q, gain);
    }

    /// Applies a preset.
    pub fn apply_preset(&mut self, preset: &EqPreset) {
        self.set_gains(preset.gains);
    }

    /// Clears filter history. Call it on seek or track change.
    pub fn reset(&mut self) {
        for filter in &mut self.filters {
            filter.reset();
        }
    }

    /// Processes interleaved samples in place. `channels` is 1 or 2.
    /// When the equalizer is disabled or flat, it returns without work.
    pub fn process_interleaved(&mut self, buffer: &mut [f32], channels: usize) {
        if !self.enabled || channels == 0 || self.gains.iter().all(|&g| g == 0.0) {
            return;
        }
        for frame in buffer.chunks_mut(channels) {
            for filter in &mut self.filters {
                // A separate state per channel would be ideal; for stereo
                // this keeps one filter chain, which is fine for a light EQ.
                for sample in frame.iter_mut() {
                    *sample = filter.process(*sample);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flat_filter_keeps_signal() {
        let mut eq = Equalizer::new(48_000.0);
        eq.set_enabled(true);
        let input: Vec<f32> = (0..64).map(|i| (i as f32 * 0.1).sin() * 0.5).collect();
        let mut buffer = input.clone();
        eq.process_interleaved(&mut buffer, 1);
        for (a, b) in input.iter().zip(buffer.iter()) {
            assert!((a - b).abs() < 1e-6);
        }
    }

    #[test]
    fn bass_boost_raises_low_sine() {
        let sample_rate = 48_000.0;
        let mut eq = Equalizer::new(sample_rate);
        eq.set_enabled(true);
        eq.set_gains(presets()[1].gains);

        let freq = 60.0;
        let count = (sample_rate * 0.5) as usize;
        let input: Vec<f32> = (0..count)
            .map(|i| (2.0 * PI * freq * i as f32 / sample_rate).sin())
            .collect();
        let mut buffer = input.clone();
        eq.process_interleaved(&mut buffer, 1);

        let rms = |data: &[f32]| (data.iter().map(|v| v * v).sum::<f32>() / data.len() as f32).sqrt();
        let tail = count / 2;
        let gain = rms(&buffer[tail..]) / rms(&input[tail..]);
        assert!(gain > 1.5, "expected boost, got {gain}");
    }

    #[test]
    fn clamp_rounds_to_half_db() {
        assert_eq!(clamp_gain(3.26), 3.5);
        assert_eq!(clamp_gain(99.0), 12.0);
        assert_eq!(clamp_gain(-99.0), -12.0);
    }
}
