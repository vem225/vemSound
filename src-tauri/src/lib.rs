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

#[cfg(desktop)]
fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    use tauri::{Emitter, Manager};

    let show = MenuItem::with_id(app, "show", "Показать", true, None::<&str>)?;
    let play = MenuItem::with_id(app, "play", "Играть / Пауза", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "Следующий", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "prev", "Предыдущий", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &play, &next, &prev, &quit])?;

    let mut builder = TrayIconBuilder::with_id("vemsound-tray")
        .tooltip("vemSound")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
            "play" => {
                let _ = app.emit("tray:action", "play");
            }
            "next" => {
                let _ = app.emit("tray:action", "next");
            }
            "prev" => {
                let _ = app.emit("tray:action", "prev");
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if let Some(window) = tray.app_handle().get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            #[cfg(desktop)]
            build_tray(app)?;
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(EqState::default())
        .manage(online::ImportState::default())
        .invoke_handler(tauri::generate_handler![
            list_eq_presets,
            get_equalizer,
            apply_equalizer,
            online::download_track,
            online::import_audio_begin,
            online::import_audio_chunk,
            online::import_audio_finish,
            online::import_audio_cancel,
            online::search_archive,
            online::list_archive_tracks,
            online::download_archive_track,
            library::pick_music_folder,
            library::pick_audio_files,
            library::save_text_file,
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
