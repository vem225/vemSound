//! Local library: folder picker and folder scan with tag reading.
//!
//! Tags come from `lofty`, covers are cached as small files in the app
//! cache folder and shown through the asset protocol.

use std::collections::hash_map::DefaultHasher;
use std::collections::VecDeque;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

use lofty::file::{AudioFile, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::Accessor;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

const AUDIO_EXTS: [&str; 8] = ["mp3", "flac", "ogg", "opus", "wav", "m4a", "aac", "oga"];
const MAX_TRACKS: usize = 5000;
const STATE_FILE: &str = "library.json";
const MAX_STATE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedTrack {
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration: f64,
    pub cover: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScanProgress {
    done: usize,
    total: usize,
}

fn emit_progress(app: &AppHandle, done: usize, total: usize) {
    let _ = app.emit("scan:progress", ScanProgress { done, total });
}

fn is_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| AUDIO_EXTS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn cache_covers_dir(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_cache_dir().ok()?.join("covers");
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir)
}

fn save_cover(app: &AppHandle, path: &Path, data: &[u8], mime: Option<&str>) -> Option<String> {
    if data.is_empty() || data.len() > 8 * 1024 * 1024 {
        return None;
    }
    let ext = match mime.unwrap_or("").to_ascii_lowercase().as_str() {
        "image/png" => "png",
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        _ => return None,
    };
    let dir = cache_covers_dir(app)?;
    let mut hasher = DefaultHasher::new();
    path.to_string_lossy().hash(&mut hasher);
    data.hash(&mut hasher);
    let file = dir.join(format!("{:016x}.{ext}", hasher.finish()));
    if !file.exists() {
        std::fs::write(&file, data).ok()?;
    }
    Some(file.to_string_lossy().to_string())
}

fn read_track(app: &AppHandle, path: &Path) -> ScannedTrack {
    let file_stem = path
        .file_stem()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "Без названия".to_string());

    let mut title = file_stem.clone();
    let mut artist = "Неизвестный исполнитель".to_string();
    let mut album: Option<String> = None;
    let mut duration = 0.0_f64;
    let mut cover: Option<String> = None;

    if let Ok(tagged) = Probe::open(path).and_then(|probe| probe.read()) {
        duration = tagged.properties().duration().as_secs_f64();
        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(value) = tag.title().map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
                title = value;
            }
            if let Some(value) = tag.artist().map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
                artist = value;
            }
            album = tag.album().map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
            if let Some(picture) = tag.pictures().first() {
                cover = save_cover(app, path, picture.data(), picture.mime_type().map(|m| m.as_str()));
            }
        }
    }

    ScannedTrack {
        path: path.to_string_lossy().to_string(),
        title,
        artist,
        album,
        duration,
        cover,
    }
}

/// Opens the system folder picker (desktop only) and returns the chosen path.
#[tauri::command]
pub async fn pick_music_folder() -> Result<Option<String>, String> {
    #[cfg(desktop)]
    {
        let folder = tauri::async_runtime::spawn_blocking(|| {
            rfd::FileDialog::new()
                .set_title("Выберите папку с музыкой")
                .pick_folder()
        })
        .await
        .map_err(|error| format!("Не удалось открыть окно выбора: {error}"))?;
        Ok(folder.map(|path| path.to_string_lossy().to_string()))
    }
    #[cfg(mobile)]
    {
        Ok(None)
    }
}

/// Opens the system file picker (desktop only) and reads tags for each chosen file.
#[tauri::command]
pub async fn pick_audio_files(app: AppHandle) -> Result<Vec<ScannedTrack>, String> {
    #[cfg(desktop)]
    {
        let files = tauri::async_runtime::spawn_blocking(|| {
            rfd::FileDialog::new()
                .set_title("Выберите аудиофайлы")
                .add_filter("Аудио", &AUDIO_EXTS)
                .pick_files()
        })
        .await
        .map_err(|error| format!("Не удалось открыть окно выбора: {error}"))?;
        let Some(files) = files else { return Ok(Vec::new()); };
        let app_handle = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let total = files.len();
            emit_progress(&app_handle, 0, total);
            let mut tracks = Vec::with_capacity(total);
            for (index, path) in files.iter().enumerate() {
                tracks.push(read_track(&app_handle, path));
                emit_progress(&app_handle, index + 1, total);
            }
            tracks
        })
        .await
        .map_err(|error| format!("Ошибка чтения файлов: {error}"))
    }
    #[cfg(mobile)]
    {
        let _ = app;
        Ok(Vec::new())
    }
}

/// Saves text to a file chosen by the user (desktop only). Returns the saved path.
#[tauri::command]
pub async fn save_text_file(default_name: String, content: String) -> Result<Option<String>, String> {
    #[cfg(desktop)]
    {
        let path = tauri::async_runtime::spawn_blocking(move || {
            rfd::FileDialog::new()
                .set_title("Сохранить файл")
                .set_file_name(&default_name)
                .save_file()
        })
        .await
        .map_err(|error| format!("Не удалось открыть окно сохранения: {error}"))?;
        let Some(path) = path else { return Ok(None); };
        std::fs::write(&path, content.as_bytes())
            .map_err(|error| format!("Не удалось сохранить файл: {error}"))?;
        Ok(Some(path.to_string_lossy().to_string()))
    }
    #[cfg(mobile)]
    {
        let _ = (default_name, content);
        Ok(None)
    }
}

/// Scans a folder recursively and reads title, artist, album, duration and cover.
#[tauri::command]
pub async fn scan_folder(app: AppHandle, path: String) -> Result<Vec<ScannedTrack>, String> {
    let root = PathBuf::from(path.trim());
    if !root.is_dir() {
        return Err("Папка не найдена.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut paths: Vec<PathBuf> = Vec::new();
        let mut queue = VecDeque::from([root]);

        while let Some(dir) = queue.pop_front() {
            let Ok(entries) = std::fs::read_dir(&dir) else { continue };
            for entry in entries.flatten() {
                let entry_path = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with('.') {
                    continue;
                }
                if entry_path.is_dir() {
                    queue.push_back(entry_path);
                } else if is_audio(&entry_path) {
                    paths.push(entry_path);
                    if paths.len() >= MAX_TRACKS {
                        break;
                    }
                }
            }
            if paths.len() >= MAX_TRACKS {
                break;
            }
        }

        let total = paths.len();
        emit_progress(&app, 0, total);
        let mut tracks = Vec::with_capacity(total);
        for (index, path) in paths.iter().enumerate() {
            tracks.push(read_track(&app, path));
            emit_progress(&app, index + 1, total);
        }

        Ok(tracks)
    })
    .await
    .map_err(|error| format!("Ошибка сканирования: {error}"))?
}

fn state_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "Не удалось найти папку данных приложения.".to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| format!("Не удалось создать папку данных: {error}"))?;
    Ok(dir.join(STATE_FILE))
}

/// Reads the saved library and playlists from the app data folder.
/// The file sits outside the install folder, so updates keep it.
#[tauri::command]
pub fn load_library(app: AppHandle) -> Result<Option<String>, String> {
    let path = state_path(&app)?;
    if !path.is_file() {
        return Ok(None);
    }
    let data = std::fs::read_to_string(&path).map_err(|error| format!("Не удалось прочитать медиатеку: {error}"))?;
    if data.len() > MAX_STATE_BYTES {
        return Ok(None);
    }
    Ok(Some(data))
}

/// Saves the library and playlists as JSON with an atomic replace.
#[tauri::command]
pub fn save_library(app: AppHandle, data: String) -> Result<(), String> {
    if data.len() > MAX_STATE_BYTES {
        return Err("Файл медиатеки слишком большой.".to_string());
    }
    serde_json::from_str::<serde_json::Value>(&data)
        .map_err(|error| format!("Некорректные данные медиатеки: {error}"))?;
    let path = state_path(&app)?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, data.as_bytes()).map_err(|error| format!("Не удалось сохранить медиатеку: {error}"))?;
    std::fs::rename(&tmp, &path).map_err(|error| format!("Не удалось заменить файл медиатеки: {error}"))?;
    Ok(())
}
