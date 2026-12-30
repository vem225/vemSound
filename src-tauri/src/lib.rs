//! Tauri shell for vemSound.
//!
//! Commands are thin: the audio work lives in `vemsound-core`.

mod library;
mod meta;
mod online;
mod update;

use std::sync::Mutex;

use serde::Serialize;
use tauri::State;
use vemsound_core::{presets, NUM_BANDS};

/// Equalizer state shared between the interface and future audio pipeline.
struct EqState {
    gains: Mutex<[f32; NUM_BANDS]>,
    enabled: Mutex<bool>,
}

impl Default for EqState {
    fn default() -> Self {
        Self {
            gains: Mutex::new([0.0; NUM_BANDS]),
            enabled: Mutex::new(true),
        }
    }
}

#[derive(Serialize)]
struct PresetInfo {
    id: &'static str,
    name: &'static str,
    gains: Vec<f32>,
}

#[derive(Serialize)]
struct EqSnapshot {
    gains: Vec<f32>,
    enabled: bool,
}

#[tauri::command]
fn list_eq_presets() -> Vec<PresetInfo> {
    presets()
        .iter()
        .map(|preset| PresetInfo {
            id: preset.id,
            name: preset.name,
            gains: preset.gains.to_vec(),
        })
        .collect()
}

#[tauri::command]
fn get_equalizer(state: State<'_, EqState>) -> EqSnapshot {
    let gains = *state.gains.lock().unwrap();
    let enabled = *state.enabled.lock().unwrap();
    EqSnapshot {
        gains: gains.to_vec(),
        enabled,
    }
}

#[tauri::command]
fn apply_equalizer(gains: Vec<f32>, enabled: bool, state: State<'_, EqState>) -> Result<EqSnapshot, String> {
    if gains.len() != NUM_BANDS {
        return Err(format!("Нужно {} полос, получено {}", NUM_BANDS, gains.len()));
    }
    let mut next = [0.0; NUM_BANDS];
    for (slot, &gain) in next.iter_mut().zip(gains.iter()) {
        *slot = vemsound_core::equalizer::clamp_gain(gain);
    }
    *state.gains.lock().unwrap() = next;
    *state.enabled.lock().unwrap() = enabled;
    Ok(EqSnapshot {
        gains: next.to_vec(),
        enabled,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(EqState::default())
        .invoke_handler(tauri::generate_handler![
            list_eq_presets,
            get_equalizer,
            apply_equalizer,
            online::download_track,
            online::search_archive,
            online::list_archive_tracks,
            online::download_archive_track,
            library::pick_music_folder,
            library::scan_folder,
            library::load_library,
            library::save_library,
            meta::fetch_lyrics,
            meta::fetch_cover,
            update::check_update,
            update::download_update,
            update::install_update,
            update::open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running vemSound");
}
