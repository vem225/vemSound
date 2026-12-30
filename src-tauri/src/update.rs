//! In-app updates: check GitHub Releases, download the installer with
//! progress events, run it on Windows, open the release page on Android.

use std::path::PathBuf;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

const RELEASES_API: &str = "https://api.github.com/repos/vem225/vemSound/releases/latest";
const RELEASES_PAGE: &str = "https://github.com/vem225/vemSound/releases";
const USER_AGENT: &str = concat!("vemSound/", env!("CARGO_PKG_VERSION"));
const MAX_UPDATE_BYTES: u64 = 500 * 1024 * 1024;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub notes: String,
    pub release_url: String,
    pub asset_url: Option<String>,
    pub asset_name: Option<String>,
    pub asset_size: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    downloaded: u64,
    total: Option<u64>,
    done: bool,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(600))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент: {error}"))
}

fn parse_version(text: &str) -> Vec<u64> {
    let mut parts: Vec<u64> = text
        .trim()
        .trim_start_matches(['v', 'V'])
        .split('.')
        .map(|part| {
            let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
            digits.parse::<u64>().unwrap_or(0)
        })
        .collect();
    while parts.len() < 3 {
        parts.push(0);
    }
    parts.truncate(3);
    parts
}

fn is_newer(latest: &str, current: &str) -> bool {
    parse_version(latest) > parse_version(current)
}

/// Picks the best asset for the current platform from a release.
fn pick_asset(assets: &[serde_json::Value]) -> Option<(String, String, Option<u64>)> {
    let candidates: Vec<(String, String, Option<u64>)> = assets
        .iter()
        .filter_map(|asset| {
            let name = asset.get("name")?.as_str()?.to_string();
            let url = asset.get("browser_download_url")?.as_str()?.to_string();
            let size = asset.get("size").and_then(|value| value.as_u64());
            Some((name, url, size))
        })
        .filter(|(_, url, _)| url.starts_with("https://"))
        .collect();

    #[cfg(target_os = "windows")]
    {
        for suffix in ["-setup.exe", ".exe", ".msi"] {
            if let Some(found) = candidates.iter().find(|(name, _, _)| name.to_lowercase().ends_with(suffix)) {
                return Some(found.clone());
            }
        }
    }
    #[cfg(target_os = "android")]
    {
        if let Some(found) = candidates.iter().find(|(name, _, _)| name.to_lowercase().ends_with(".apk")) {
            return Some(found.clone());
        }
    }
    candidates.into_iter().next()
}

/// Checks GitHub Releases for a newer version.
#[tauri::command]
pub async fn check_update() -> Result<UpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let response = client()?
        .get(RELEASES_API)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|error| format!("GitHub недоступен: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("GitHub ответил ошибкой {}.", response.status()));
    }

    let body: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("Некорректный ответ GitHub: {error}"))?;

    let tag = body
        .get("tag_name")
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .trim_start_matches(['v', 'V'])
        .to_string();
    if tag.is_empty() {
        return Err("Не удалось определить версию релиза.".to_string());
    }

    let notes = body
        .get("body")
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let release_url = body
        .get("html_url")
        .and_then(|value| value.as_str())
        .unwrap_or(RELEASES_PAGE)
        .to_string();
    let assets = body
        .get("assets")
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();
    let asset = pick_asset(&assets);

    Ok(UpdateInfo {
        has_update: is_newer(&tag, &current),
        current_version: current,
        latest_version: tag,
        notes,
        release_url,
        asset_url: asset.as_ref().map(|(_, url, _)| url.clone()),
        asset_name: asset.as_ref().map(|(name, _, _)| name.clone()),
        asset_size: asset.and_then(|(_, _, size)| size),
    })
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
        "vemSound-update.exe".to_string()
    } else {
        trimmed
    }
}

/// Downloads the update installer into the cache folder and emits progress.
#[tauri::command]
pub async fn download_update(app: AppHandle, url: String, file_name: Option<String>) -> Result<String, String> {
    let parsed = reqwest::Url::parse(url.trim()).map_err(|_| "Некорректная ссылка обновления.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Обновление загружается только по https.".to_string());
    }
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    let allowed = host == "github.com"
        || host.ends_with(".githubusercontent.com")
        || host.ends_with(".github.com");
    if !allowed {
        return Err("Обновление можно скачать только с GitHub.".to_string());
    }

    let response = client()?
        .get(parsed.clone())
        .send()
        .await
        .map_err(|error| format!("Не удалось начать загрузку: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("Сервер ответил ошибкой {}.", response.status()));
    }
    let total = response.content_length();
    if let Some(length) = total {
        if length > MAX_UPDATE_BYTES {
            return Err("Файл обновления слишком большой.".to_string());
        }
    }

    let from_url = parsed
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .unwrap_or("vemSound-update.exe");
    let name = sanitize_file_name(file_name.as_deref().unwrap_or(from_url));

    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|_| "Не удалось найти папку кэша.".to_string())?
        .join("updates");
    std::fs::create_dir_all(&dir).map_err(|error| format!("Не удалось создать папку обновлений: {error}"))?;
    let target: PathBuf = dir.join(&name);
    if target.exists() {
        let _ = std::fs::remove_file(&target);
    }
    let mut file = std::fs::File::create(&target).map_err(|error| format!("Не удалось создать файл: {error}"))?;

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            downloaded: 0,
            total,
            done: false,
        },
    );

    use futures_util::StreamExt;
    use std::io::Write;
    let mut stream = response.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_emit: u64 = 0;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| format!("Обрыв загрузки: {error}"))?;
        downloaded += chunk.len() as u64;
        if downloaded > MAX_UPDATE_BYTES {
            drop(file);
            let _ = std::fs::remove_file(&target);
            return Err("Файл обновления слишком большой.".to_string());
        }
        file.write_all(&chunk).map_err(|error| format!("Ошибка записи файла: {error}"))?;
        if downloaded - last_emit >= 128 * 1024 {
            last_emit = downloaded;
            let _ = app.emit(
                "update-progress",
                UpdateProgress {
                    downloaded,
                    total,
                    done: false,
                },
            );
        }
    }

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            downloaded,
            total: total.or(Some(downloaded)),
            done: true,
        },
    );

    Ok(target.to_string_lossy().to_string())
}

/// Runs the downloaded installer and closes the app so files can be replaced.
#[tauri::command]
pub fn install_update(app: AppHandle, path: String) -> Result<(), String> {
    let file = PathBuf::from(path.trim());
    if !file.is_file() {
        return Err("Файл обновления не найден.".to_string());
    }
    let ext = file
        .extension()
        .map(|value| value.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();

    #[cfg(target_os = "windows")]
    {
        match ext.as_str() {
            "exe" => {
                std::process::Command::new(&file)
                    .spawn()
                    .map_err(|error| format!("Не удалось запустить установщик: {error}"))?;
            }
            "msi" => {
                std::process::Command::new("msiexec")
                    .arg("/i")
                    .arg(&file)
                    .spawn()
                    .map_err(|error| format!("Не удалось запустить установщик: {error}"))?;
            }
            _ => return Err("Неизвестный тип установщика.".to_string()),
        }
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(700));
            app.exit(0);
        });
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, file, ext);
        Err("Установка обновления работает только на Windows.".to_string())
    }
}

/// Opens an http(s) link in the system browser.
#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url.trim()).map_err(|_| "Некорректная ссылка.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Поддерживаются только ссылки http и https.".to_string());
    }
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|error| format!("Не удалось открыть ссылку: {error}"))
}
