//! Track metadata from free, lawful sources:
//! - lyrics: LRCLIB (lrclib.net), free and open, synced LRC lines;
//! - covers: iTunes Search API, with Deezer as a fallback.

use std::time::Duration;

use serde::Serialize;

const USER_AGENT: &str = concat!("vemSound/", env!("CARGO_PKG_VERSION"), " (https://github.com/vem225/vemSound)");
const PLACEHOLDER_ARTISTS: [&str; 2] = ["Неизвестный исполнитель", "Unknown Artist"];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsResult {
    /// Synced lyrics in LRC format (timestamps per line).
    pub synced: Option<String>,
    /// Plain text lyrics without timestamps.
    pub plain: Option<String>,
    pub source: String,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент: {error}"))
}

fn clean_artist(artist: &str) -> String {
    let trimmed = artist.trim();
    if PLACEHOLDER_ARTISTS.iter().any(|name| name.eq_ignore_ascii_case(trimmed)) {
        String::new()
    } else {
        trimmed.to_string()
    }
}

fn lyrics_from(body: &serde_json::Value) -> Option<LyricsResult> {
    let synced = body
        .get("syncedLyrics")
        .and_then(|value| value.as_str())
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_string);
    let plain = body
        .get("plainLyrics")
        .and_then(|value| value.as_str())
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_string);
    if synced.is_none() && plain.is_none() {
        return None;
    }
    Some(LyricsResult {
        synced,
        plain,
        source: "LRCLIB".to_string(),
    })
}

/// Finds lyrics for a track: synced lines when available, plain text otherwise.
#[tauri::command]
pub async fn fetch_lyrics(
    title: String,
    artist: String,
    album: Option<String>,
    duration: Option<f64>,
) -> Result<LyricsResult, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("Не указано название трека.".to_string());
    }
    let artist = clean_artist(&artist);
    let client = client()?;

    // 1. Exact lookup by artist, track, album and duration.
    if !artist.is_empty() {
        let mut params: Vec<(&str, String)> = vec![
            ("track_name", title.to_string()),
            ("artist_name", artist.clone()),
        ];
        if let Some(album) = album.as_deref().map(str::trim).filter(|value| !value.is_empty()) {
            params.push(("album_name", album.to_string()));
        }
        if let Some(seconds) = duration.filter(|value| *value >= 1.0) {
            params.push(("duration", format!("{}", seconds.round() as i64)));
        }
        if let Ok(response) = client.get("https://lrclib.net/api/get").query(&params).send().await {
            if response.status().is_success() {
                if let Ok(body) = response.json::<serde_json::Value>().await {
                    if let Some(result) = lyrics_from(&body) {
                        return Ok(result);
                    }
                }
            }
        }
    }

    // 2. Fuzzy search: pick the result with synced lyrics and the closest duration.
    let mut params: Vec<(&str, String)> = vec![("track_name", title.to_string())];
    if !artist.is_empty() {
        params.push(("artist_name", artist));
    }
    let response = client
        .get("https://lrclib.net/api/search")
        .query(&params)
        .send()
        .await
        .map_err(|error| format!("Сервис текстов недоступен: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("Сервис текстов ответил ошибкой {}.", response.status()));
    }

    let results = response
        .json::<Vec<serde_json::Value>>()
        .await
        .map_err(|error| format!("Некорректный ответ сервиса текстов: {error}"))?;

    let mut best: Option<(f64, LyricsResult)> = None;
    for item in results {
        let Some(result) = lyrics_from(&item) else { continue };
        let mut score = 0.0;
        if result.synced.is_some() {
            score += 100.0;
        }
        if let (Some(seconds), Some(target)) = (
            item.get("duration").and_then(|value| value.as_f64()),
            duration.filter(|value| *value >= 1.0),
        ) {
            score -= (seconds - target).abs();
        }
        if best.as_ref().map(|(current, _)| score > *current).unwrap_or(true) {
            best = Some((score, result));
        }
    }

    best.map(|(_, result)| result).ok_or_else(|| "Текст песни не найден.".to_string())
}

/// Finds a cover image URL for the track (free public search APIs, no key).
#[tauri::command]
pub async fn fetch_cover(title: String, artist: String) -> Result<Option<String>, String> {
    let title = title.trim();
    if title.is_empty() {
        return Ok(None);
    }
    let artist = clean_artist(&artist);
    let query = if artist.is_empty() {
        title.to_string()
    } else {
        format!("{artist} {title}")
    };
    let client = client()?;

    // 1. iTunes Search API (artwork is served by Apple's public CDN).
    if let Ok(response) = client
        .get("https://itunes.apple.com/search")
        .query(&[("term", query.as_str()), ("entity", "song"), ("limit", "5")])
        .send()
        .await
    {
        if response.status().is_success() {
            if let Ok(body) = response.json::<serde_json::Value>().await {
                let needle = title.to_lowercase();
                let results = body
                    .get("results")
                    .and_then(|value| value.as_array())
                    .cloned()
                    .unwrap_or_default();
                let exact = results.iter().find(|item| {
                    item.get("trackName")
                        .and_then(|value| value.as_str())
                        .map(|name| name.to_lowercase().contains(&needle) || needle.contains(&name.to_lowercase()))
                        .unwrap_or(false)
                });
                let chosen = exact.or_else(|| results.first());
                if let Some(url) = chosen
                    .and_then(|item| item.get("artworkUrl100"))
                    .and_then(|value| value.as_str())
                {
                    if url.starts_with("https://") {
                        return Ok(Some(url.replace("100x100", "600x600")));
                    }
                }
            }
        }
    }

    // 2. Deezer public search API.
    if let Ok(response) = client
        .get("https://api.deezer.com/search")
        .query(&[("q", query.as_str()), ("limit", "1")])
        .send()
        .await
    {
        if response.status().is_success() {
            if let Ok(body) = response.json::<serde_json::Value>().await {
                if let Some(url) = body
                    .get("data")
                    .and_then(|value| value.get(0))
                    .and_then(|item| item.get("album"))
                    .and_then(|album| album.get("cover_xl").or_else(|| album.get("cover_big")))
                    .and_then(|value| value.as_str())
                    .filter(|url| url.starts_with("https://"))
                {
                    return Ok(Some(url.to_string()));
                }
            }
        }
    }

    Ok(None)
}
