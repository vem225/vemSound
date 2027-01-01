//! Online features: direct audio links and the Internet Archive free catalog.
//!
//! Only direct audio URLs and items with open licenses (Creative Commons /
//! public domain collections on archive.org) are supported.

use std::path::PathBuf;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 150 * 1024 * 1024;
const AUDIO_EXTS: [&str; 8] = ["mp3", "flac", "ogg", "opus", "wav", "m4a", "aac", "oga"];
const USER_AGENT: &str = concat!("vemSound/", env!("CARGO_PKG_VERSION"));

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadResult {
    pub path: String,
    pub file_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveItem {
    pub identifier: String,
    pub title: String,
    pub creator: String,
    pub downloads: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveTrack {
    pub name: String,
    pub url: String,
    pub size: Option<u64>,
    pub format: String,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент: {error}"))
}

/// Folder for downloaded music: `<Музыка>/vemSound` (or app data as fallback).
fn music_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .audio_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|_| "Не удалось найти папку для музыки.".to_string())?;
    let dir = base.join("vemSound");
    std::fs::create_dir_all(&dir).map_err(|error| format!("Не удалось создать папку {}: {error}", dir.display()))?;
    Ok(dir)
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
            if let Ok(value) = u8::from_str_radix(hex, 16) {
                out.push(value);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn sanitize_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    if trimmed.is_empty() {
        "track.mp3".to_string()
    } else if trimmed.chars().count() > 140 {
        trimmed.chars().take(140).collect()
    } else {
        trimmed
    }
}

fn extension_of(name: &str) -> Option<String> {
    name.rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .filter(|ext| !ext.is_empty())
}

fn extension_from_content_type(content_type: &str) -> Option<&'static str> {
    let base = content_type.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    match base.as_str() {
        "audio/mpeg" | "audio/mp3" => Some("mp3"),
        "audio/flac" | "audio/x-flac" => Some("flac"),
        "audio/ogg" => Some("ogg"),
        "audio/opus" => Some("opus"),
        "audio/wav" | "audio/x-wav" | "audio/wave" => Some("wav"),
        "audio/mp4" | "audio/x-m4a" | "audio/m4a" => Some("m4a"),
        "audio/aac" => Some("aac"),
        _ => None,
    }
}

fn unique_path(dir: &PathBuf, file_name: &str) -> PathBuf {
    let candidate = dir.join(file_name);
    if !candidate.exists() {
        return candidate;
    }
    let (stem, ext) = match file_name.rsplit_once('.') {
        Some((stem, ext)) => (stem.to_string(), format!(".{ext}")),
        None => (file_name.to_string(), String::new()),
    };
    for index in 1..10_000 {
        let next = dir.join(format!("{stem} ({index}){ext}"));
        if !next.exists() {
            return next;
        }
    }
    dir.join(format!("{stem}-{}{ext}", std::process::id()))
}

/// Downloads an audio file to the music folder. Checks scheme, content type,
/// audio extension and size limit.
async fn save_audio(app: &AppHandle, url: &str, file_name_hint: Option<&str>) -> Result<DownloadResult, String> {
    let parsed = reqwest::Url::parse(url).map_err(|_| "Некорректная ссылка.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Поддерживаются только ссылки http и https.".to_string());
    }

    let response = client()?
        .get(parsed.clone())
        .send()
        .await
        .map_err(|error| format!("Не удалось открыть ссылку: {error}"))?;

    let status = response.status();
    if !status.is_success() {
        return Err(format!("Сервер ответил ошибкой {status}."));
    }

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string();

    let from_url = parsed
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .map(percent_decode)
        .filter(|name| !name.is_empty());

    let mut file_name = sanitize_file_name(file_name_hint.map(str::to_string).or(from_url).as_deref().unwrap_or("track"));
    let url_ext = extension_of(&file_name);
    let url_is_audio = url_ext.as_deref().map(|ext| AUDIO_EXTS.contains(&ext)).unwrap_or(false);
    let type_is_audio = content_type.to_ascii_lowercase().starts_with("audio/");

    if !url_is_audio && !type_is_audio {
        return Err("Ссылка не ведёт на аудиофайл. Нужна прямая ссылка на MP3, FLAC, OGG, OPUS, WAV или M4A.".to_string());
    }

    if !url_is_audio {
        if let Some(ext) = extension_from_content_type(&content_type) {
            file_name = format!("{file_name}.{ext}");
        }
    }

    if let Some(length) = response.content_length() {
        if length > MAX_BYTES {
            return Err("Файл больше 150 МБ — слишком большой для загрузки.".to_string());
        }
    }

    let dir = music_dir(app)?;
    let target = unique_path(&dir, &file_name);
    let mut file = std::fs::File::create(&target).map_err(|error| format!("Не удалось создать файл: {error}"))?;

    let mut stream = response.bytes_stream();
    let mut total: u64 = 0;
    use futures_util::StreamExt;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| format!("Обрыв загрузки: {error}"))?;
        total += chunk.len() as u64;
        if total > MAX_BYTES {
            drop(file);
            let _ = std::fs::remove_file(&target);
            return Err("Файл больше 150 МБ — загрузка остановлена.".to_string());
        }
        use std::io::Write;
        file.write_all(&chunk).map_err(|error| format!("Ошибка записи файла: {error}"))?;
    }

    let final_name = target
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or(file_name);

    Ok(DownloadResult {
        path: target.to_string_lossy().to_string(),
        file_name: final_name,
    })
}

/// Downloads an audio file by a direct http(s) link.
#[tauri::command]
pub async fn download_track(app: AppHandle, url: String) -> Result<DownloadResult, String> {
    save_audio(&app, url.trim(), None).await
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportStart {
    pub path: String,
    pub file_name: String,
}

/// Checks that a path points to an audio file directly inside the music folder.
fn import_target(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    let dir = music_dir(app)?;
    let target = PathBuf::from(path);
    let parent = target.parent().and_then(|p| p.canonicalize().ok());
    let expected = dir.canonicalize().ok();
    if parent.is_none() || parent != expected {
        return Err("Недопустимый путь файла.".to_string());
    }
    let ext_ok = target
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| AUDIO_EXTS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false);
    if !ext_ok {
        return Err("Файл не похож на аудио.".to_string());
    }
    Ok(target)
}

pub struct ImportFile {
    file: std::fs::File,
    size: u64,
}

/// Open import files, so each chunk is written without reopening the path.
#[derive(Default)]
pub struct ImportState(std::sync::Mutex<std::collections::HashMap<String, ImportFile>>);

fn remove_import(app: &AppHandle, path: &str) {
    if let Ok(mut map) = app.state::<ImportState>().0.lock() {
        map.remove(path);
    }
}

/// Starts saving an audio file sent from the web view into the music folder.
/// Used on Android: a picked file has no stable path for the next app launch,
/// so it is copied to app storage and stays in the library after restart.
/// Data goes in small chunks (`import_audio_chunk`) because one big IPC
/// message is not delivered reliably by the Android WebView.
#[tauri::command]
pub fn import_audio_begin(app: AppHandle, file_name: String) -> Result<ImportStart, String> {
    let name = sanitize_file_name(file_name.trim());
    let ext_ok = extension_of(&name)
        .map(|ext| AUDIO_EXTS.contains(&ext.as_str()))
        .unwrap_or(false);
    if !ext_ok {
        return Err("Файл не похож на аудио.".to_string());
    }
    let dir = music_dir(&app)?;
    let target = unique_path(&dir, &name);
    let file = std::fs::File::create(&target).map_err(|error| format!("Не удалось создать файл: {error}"))?;
    let key = target.to_string_lossy().to_string();
    {
        let state = app.state::<ImportState>();
        let mut map = state.0.lock().map_err(|_| "Не удалось открыть файл.".to_string())?;
        map.insert(
            key.clone(),
            ImportFile {
                file,
                size: 0,
            },
        );
    }
    Ok(ImportStart {
        path: key,
        file_name: name,
    })
}

/// Appends one base64 chunk to a file started by `import_audio_begin`.
#[tauri::command]
pub async fn import_audio_chunk(app: AppHandle, path: String, data_base64: String) -> Result<(), String> {
    use base64::Engine as _;
    use std::io::Write;
    let encoded = data_base64.trim();
    if encoded.is_empty() {
        return Ok(());
    }
    if (encoded.len() as u64) > (MAX_BYTES / 3) * 4 + 4 {
        return Err("Файл больше 150 МБ — слишком большой для загрузки.".to_string());
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|_| "Не удалось прочитать данные файла.".to_string())?;
    let state = app.state::<ImportState>();
    let mut map = state.0.lock().map_err(|_| "Не удалось открыть файл.".to_string())?;
    if !map.contains_key(&path) {
        // No open handle (for example after a restart): reopen after a path check.
        let target = import_target(&app, &path)?;
        let size = std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
        let file = std::fs::OpenOptions::new()
            .append(true)
            .open(&target)
            .map_err(|error| format!("Не удалось открыть файл: {error}"))?;
        map.insert(path.clone(), ImportFile { file, size });
    }
    let entry = map
        .get_mut(&path)
        .ok_or_else(|| "Не удалось открыть файл.".to_string())?;
    if entry.size + bytes.len() as u64 > MAX_BYTES {
        return Err("Файл больше 150 МБ — слишком большой для загрузки.".to_string());
    }
    entry
        .file
        .write_all(&bytes)
        .map_err(|error| format!("Ошибка записи файла: {error}"))?;
    entry.size += bytes.len() as u64;
    Ok(())
}

/// Finishes a chunked import and returns the saved file.
#[tauri::command]
pub fn import_audio_finish(app: AppHandle, path: String) -> Result<DownloadResult, String> {
    remove_import(&app, &path);
    let target = import_target(&app, &path)?;
    let size = std::fs::metadata(&target)
        .map(|meta| meta.len())
        .map_err(|error| format!("Не удалось прочитать файл: {error}"))?;
    if size == 0 {
        let _ = std::fs::remove_file(&target);
        return Err("Пустой файл.".to_string());
    }
    let final_name = target
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "track.mp3".to_string());
    Ok(DownloadResult {
        path: target.to_string_lossy().to_string(),
        file_name: final_name,
    })
}

/// Deletes an unfinished import file.
#[tauri::command]
pub fn import_audio_cancel(app: AppHandle, path: String) -> Result<(), String> {
    remove_import(&app, &path);
    let target = import_target(&app, &path)?;
    let _ = std::fs::remove_file(&target);
    Ok(())
}

fn json_text(value: Option<serde_json::Value>) -> String {
    match value {
        Some(serde_json::Value::String(text)) => text,
        Some(serde_json::Value::Array(items)) => items
            .iter()
            .filter_map(|item| item.as_str())
            .collect::<Vec<_>>()
            .join(", "),
        Some(serde_json::Value::Number(number)) => number.to_string(),
        _ => String::new(),
    }
}

/// Searches the Internet Archive for audio items with open licenses.
#[tauri::command]
pub async fn search_archive(query: String) -> Result<Vec<ArchiveItem>, String> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let safe_query = query.replace(['"', ':', '(', ')', '[', ']', '\\'], " ");
    let q = format!(
        "mediatype:(audio) AND (licenseurl:* OR collection:opensource_audio) AND (title:({safe_query}) OR creator:({safe_query}) OR subject:({safe_query}))"
    );

    let response = client()?
        .get("https://archive.org/advancedsearch.php")
        .query(&[
            ("q", q.as_str()),
            ("fl[]", "identifier"),
            ("fl[]", "title"),
            ("fl[]", "creator"),
            ("fl[]", "downloads"),
            ("sort[]", "downloads desc"),
            ("rows", "12"),
            ("page", "1"),
            ("output", "json"),
        ])
        .send()
        .await
        .map_err(|error| format!("Каталог недоступен: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("Каталог ответил ошибкой {}.", response.status()));
    }

    let body: serde_json::Value = response.json().await.map_err(|error| format!("Некорректный ответ каталога: {error}"))?;
    let docs = body
        .get("response")
        .and_then(|value| value.get("docs"))
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();

    let items = docs
        .into_iter()
        .filter_map(|doc| {
            let identifier = doc.get("identifier")?.as_str()?.to_string();
            let title = {
                let text = json_text(doc.get("title").cloned());
                if text.is_empty() { identifier.clone() } else { text }
            };
            let creator = json_text(doc.get("creator").cloned());
            let downloads = doc.get("downloads").and_then(|value| value.as_u64()).unwrap_or(0);
            Some(ArchiveItem { identifier, title, creator, downloads })
        })
        .collect();

    Ok(items)
}

/// Lists audio files inside one Internet Archive item.
#[tauri::command]
pub async fn list_archive_tracks(identifier: String) -> Result<Vec<ArchiveTrack>, String> {
    let identifier = identifier.trim();
    if identifier.is_empty() {
        return Err("Не указан идентификатор.".to_string());
    }

    let response = client()?
        .get(format!("https://archive.org/metadata/{identifier}"))
        .send()
        .await
        .map_err(|error| format!("Каталог недоступен: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("Каталог ответил ошибкой {}.", response.status()));
    }

    let body: serde_json::Value = response.json().await.map_err(|error| format!("Некорректный ответ каталога: {error}"))?;
    let files = body
        .get("files")
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();

    let mut tracks = Vec::new();
    for file in files {
        let Some(name) = file.get("name").and_then(|value| value.as_str()) else { continue };
        let Some(ext) = extension_of(name) else { continue };
        if !AUDIO_EXTS.contains(&ext.as_str()) {
            continue;
        }
        let mut url = reqwest::Url::parse("https://archive.org").unwrap();
        {
            let mut segments = url.path_segments_mut().unwrap();
            segments.push("download");
            segments.push(identifier);
            segments.push(name);
        }
        let format = file.get("format").and_then(|value| value.as_str()).unwrap_or(&ext.to_ascii_uppercase()).to_string();
        let size = file.get("size").and_then(|value| value.as_str()).and_then(|text| text.parse::<u64>().ok());
        tracks.push(ArchiveTrack { name: name.to_string(), url: url.to_string(), size, format });
        if tracks.len() >= 40 {
            break;
        }
    }

    Ok(tracks)
}

/// Downloads one audio file from an Internet Archive item.
#[tauri::command]
pub async fn download_archive_track(app: AppHandle, identifier: String, name: String) -> Result<DownloadResult, String> {
    let identifier = identifier.trim();
    let name = name.trim();
    if identifier.is_empty() || name.is_empty() {
        return Err("Не указан файл каталога.".to_string());
    }
    let mut url = reqwest::Url::parse("https://archive.org").unwrap();
    {
        let mut segments = url.path_segments_mut().unwrap();
        segments.push("download");
        segments.push(identifier);
        segments.push(name);
    }
    save_audio(&app, url.as_str(), Some(name)).await
}
