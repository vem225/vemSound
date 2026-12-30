//! Lightweight audio core for vemSound.
//!
//! Pure Rust, no external dependencies. The equalizer is a chain of
//! peaking biquad filters, one per band, so the cost stays tiny and
//! predictable on desktop and mobile CPUs.

pub mod equalizer;

pub use equalizer::{presets, EqPreset, Equalizer, Biquad, NUM_BANDS};
