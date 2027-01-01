//! Track metadata from free, lawful sources (no API keys):
//! - lyrics: LRCLIB (synced LRC), lyrics.ovh, Lyrist, ChartLyrics;
//! - covers: iTunes Search API, Deezer, Cover Art Archive (MusicBrainz), TheAudioDB.
//!
//! The interface sends the enabled sources in priority order.

use std::time::Duration;

use serde::Serialize;

const USER_AGENT: &str = concat!("vemSound/", env!("CARGO_PKG_VERSION"), " (https://github.com/vem225/vemSound)");
const PLACEHOLDER_ARTISTS: [&str; 2] = ["Неизвестный исполнитель", "Unknown Artist"];

const LYRICS_DEFAULT: [&str; 4] = ["lrclib", "lyricsovh", "lyrist", "chartlyrics"];
const COVER_DEFAULT: [&str; 4] = ["itunes", "deezer", "coverart", "theaudiodb"];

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

fn source_order(sources: Option<Vec<String>>, defaults: &[&str]) -> Vec<String> {
    match sources {
        Some(list) => list
            .into_iter()
            .map(|item| item.trim().to_ascii_lowercase())
            .filter(|item| defaults.contains(&item.as_str()))
            .collect(),
        None => defaults.iter().map(|item| item.to_string()).collect(),
    }
}

fn url_with_segments(base: &str, parts: &[&str]) -> Option<reqwest::Url> {
    let mut url = reqwest::Url::parse(base).ok()?;
    {
        let mut segments = url.path_segments_mut().ok()?;
        segments.pop_if_empty();
        for part in parts {
            segments.push(part);
        }
    }
    Some(url)
}

fn plain_result(text: &str, source: &str) -> Option<LyricsResult> {
    let cleaned = text.replace("\r\n", "\n").replace('\r', "\n");
    let trimmed = strip_credits(&cleaned);
    if trimmed.is_empty() {
        return None;
    }
    Some(LyricsResult {
        synced: None,
        plain: Some(trimmed.to_string()),
        source: source.to_string(),
    })
}

/// Drops service headers such as "Paroles de la chanson ..." found in plain lyrics.
fn strip_credits(text: &str) -> String {
    let mut lines = text.trim().lines();
    let first = lines.clone().next().unwrap_or("").trim().to_lowercase();
    if first.starts_with("paroles de la chanson") || first.starts_with("lyrics powered by") {
        lines.next();
    }
    lines.collect::<Vec<_>>().join("\n").trim().to_string()
}

fn xml_tag(body: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = body.find(&open)? + open.len();
    let end = body[start..].find(&close)? + start;
    Some(body[start..end].to_string())
}

fn decode_entities(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
}

// ---------------------------- lyrics sources ----------------------------

fn lyrics_from_lrclib(body: &serde_json::Value) -> Option<LyricsResult> {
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

async fn find_lrclib(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    album: Option<&str>,
    duration: Option<f64>,
) -> Option<LyricsResult> {
    // 1. Exact lookup by artist, track, album and duration.
    if !artist.is_empty() {
        let mut params: Vec<(&str, String)> = vec![
            ("track_name", title.to_string()),
            ("artist_name", artist.to_string()),
        ];
        if let Some(album) = album.map(str::trim).filter(|value| !value.is_empty()) {
            params.push(("album_name", album.to_string()));
        }
        if let Some(seconds) = duration.filter(|value| *value >= 1.0) {
            params.push(("duration", format!("{}", seconds.round() as i64)));
        }
        if let Ok(response) = client.get("https://lrclib.net/api/get").query(&params).send().await {
            if response.status().is_success() {
                if let Ok(body) = response.json::<serde_json::Value>().await {
                    if let Some(result) = lyrics_from_lrclib(&body) {
                        return Some(result);
                    }
                }
            }
        }
    }

    // 2. Fuzzy search: pick the result with synced lyrics and the closest duration.
    let mut params: Vec<(&str, String)> = vec![("track_name", title.to_string())];
    if !artist.is_empty() {
        params.push(("artist_name", artist.to_string()));
    }
    let response = client
        .get("https://lrclib.net/api/search")
        .query(&params)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let results = response.json::<Vec<serde_json::Value>>().await.ok()?;

    let mut best: Option<(f64, LyricsResult)> = None;
    for item in results {
        let Some(result) = lyrics_from_lrclib(&item) else { continue };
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

    best.map(|(_, result)| result)
}

async fn find_lyricsovh(client: &reqwest::Client, title: &str, artist: &str) -> Option<LyricsResult> {
    if artist.is_empty() {
        return None;
    }
    let url = url_with_segments("https://api.lyrics.ovh/v1", &[artist, title])?;
    let response = client.get(url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let body = response.json::<serde_json::Value>().await.ok()?;
    let text = body.get("lyrics").and_then(|value| value.as_str())?;
    plain_result(text, "lyrics.ovh")
}

async fn find_lyrist(client: &reqwest::Client, title: &str, artist: &str) -> Option<LyricsResult> {
    let url = if artist.is_empty() {
        url_with_segments("https://lyrist.vercel.app/api", &[title])?
    } else {
        url_with_segments("https://lyrist.vercel.app/api", &[title, artist])?
    };
    let response = client.get(url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let body = response.json::<serde_json::Value>().await.ok()?;
    let text = body.get("lyrics").and_then(|value| value.as_str())?;
    plain_result(text, "Lyrist")
}

async fn find_chartlyrics(client: &reqwest::Client, title: &str, artist: &str) -> Option<LyricsResult> {
    if artist.is_empty() {
        return None;
    }
    let response = client
        .get("http://api.chartlyrics.com/apiv1.asmx/SearchLyricDirect")
        .query(&[("artist", artist), ("song", title)])
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let body = response.text().await.ok()?;
    let lyric = xml_tag(&body, "Lyric")?;
    let decoded = decode_entities(&lyric);
    plain_result(&decoded, "ChartLyrics")
}

/// Finds lyrics for a track from the enabled sources, in order.
#[tauri::command]
pub async fn fetch_lyrics(
    title: String,
    artist: String,
    album: Option<String>,
    duration: Option<f64>,
    sources: Option<Vec<String>>,
) -> Result<LyricsResult, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("Не указано название трека.".to_string());
    }
    let artist = clean_artist(&artist);
    let album = album.map(|value| value.trim().to_string()).filter(|value| !value.is_empty());
    let client = client()?;
    let order = source_order(sources, &LYRICS_DEFAULT);
    if order.is_empty() {
        return Err("В настройках не выбран ни один источник текстов.".to_string());
    }

    for source in order {
        let found = match source.as_str() {
            "lrclib" => find_lrclib(&client, title, &artist, album.as_deref(), duration).await,
            "lyricsovh" => find_lyricsovh(&client, title, &artist).await,
            "lyrist" => find_lyrist(&client, title, &artist).await,
            "chartlyrics" => find_chartlyrics(&client, title, &artist).await,
            _ => None,
        };
        if let Some(result) = found {
            return Ok(result);
        }
    }

    Err("Текст песни не найден.".to_string())
}

// ---------------------------- cover sources ----------------------------

async fn find_itunes(client: &reqwest::Client, title: &str, artist: &str) -> Option<String> {
    let query = if artist.is_empty() {
        title.to_string()
    } else {
        format!("{artist} {title}")
    };
    let response = client
        .get("https://itunes.apple.com/search")
        .query(&[("term", query.as_str()), ("entity", "song"), ("limit", "5")])
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let body = response.json::<serde_json::Value>().await.ok()?;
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
    let url = chosen
        .and_then(|item| item.get("artworkUrl100"))
        .and_then(|value| value.as_str())?;
    if url.starts_with("https://") {
        Some(url.replace("100x100", "600x600"))
    } else {
        None
    }
}

async fn find_deezer(client: &reqwest::Client, title: &str, artist: &str) -> Option<String> {
    let query = if artist.is_empty() {
        title.to_string()
    } else {
        format!("{artist} {title}")
    };
    let response = client
        .get("https://api.deezer.com/search")
        .query(&[("q", query.as_str()), ("limit", "1")])
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let body = response.json::<serde_json::Value>().await.ok()?;
    body.get("data")
        .and_then(|value| value.get(0))
        .and_then(|item| item.get("album"))
        .and_then(|album| album.get("cover_xl").or_else(|| album.get("cover_big")))
        .and_then(|value| value.as_str())
        .filter(|url| url.starts_with("https://"))
        .map(str::to_string)
}

fn mb_text(value: &str) -> String {
    value.replace(['"', '\\', ':'], " ").trim().to_string()
}

async fn find_coverart(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    album: Option<&str>,
) -> Option<String> {
    let artist_part = if artist.is_empty() {
        String::new()
    } else {
        format!(" AND artist:\"{}\"", mb_text(artist))
    };

    let mbid = if let Some(album) = album.map(str::trim).filter(|value| !value.is_empty()) {
        // An album tag is the most precise route: find the release directly.
        let query = format!("release:\"{}\"{artist_part}", mb_text(album));
        let response = client
            .get("https://musicbrainz.org/ws/2/release")
            .query(&[("query", query.as_str()), ("fmt", "json"), ("limit", "1")])
            .send()
            .await
            .ok()?;
        if !response.status().is_success() {
            return None;
        }
        let body = response.json::<serde_json::Value>().await.ok()?;
        body.get("releases")
            .and_then(|value| value.get(0))
            .and_then(|item| item.get("id"))
            .and_then(|value| value.as_str())
            .map(str::to_string)
    } else {
        // Without an album, find the recording and take its first release.
        let query = format!("recording:\"{}\"{artist_part}", mb_text(title));
        let response = client
            .get("https://musicbrainz.org/ws/2/recording")
            .query(&[("query", query.as_str()), ("fmt", "json"), ("limit", "1")])
            .send()
            .await
            .ok()?;
        if !response.status().is_success() {
            return None;
        }
        let body = response.json::<serde_json::Value>().await.ok()?;
        body.get("recordings")
            .and_then(|value| value.get(0))
            .and_then(|item| item.get("releases"))
            .and_then(|value| value.get(0))
            .and_then(|item| item.get("id"))
            .and_then(|value| value.as_str())
            .map(str::to_string)
    }?;

    Some(format!("https://coverartarchive.org/release/{mbid}/front-500"))
}

async fn find_theaudiodb(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    album: Option<&str>,
) -> Option<String> {
    if artist.is_empty() {
        return None;
    }
    if let Some(album) = album.map(str::trim).filter(|value| !value.is_empty()) {
        if let Ok(response) = client
            .get("https://www.theaudiodb.com/api/v1/json/2/searchalbum.php")
            .query(&[("s", artist), ("a", album)])
            .send()
            .await
        {
            if response.status().is_success() {
                if let Ok(body) = response.json::<serde_json::Value>().await {
                    if let Some(url) = body
                        .get("album")
                        .and_then(|value| value.get(0))
                        .and_then(|item| item.get("strAlbumThumb"))
                        .and_then(|value| value.as_str())
                        .filter(|url| url.starts_with("https://"))
                    {
                        return Some(url.to_string());
                    }
                }
            }
        }
    }
    let response = client
        .get("https://www.theaudiodb.com/api/v1/json/2/searchtrack.php")
        .query(&[("s", artist), ("t", title)])
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let body = response.json::<serde_json::Value>().await.ok()?;
    let track = body.get("track")?.get(0)?;
    for key in ["strAlbumThumb", "strTrackThumb"] {
        if let Some(url) = track
            .get(key)
            .and_then(|value| value.as_str())
            .filter(|url| url.starts_with("https://"))
        {
            return Some(url.to_string());
        }
    }
    None
}

/// Finds a cover image URL for the track from the enabled sources, in order.
#[tauri::command]
pub async fn fetch_cover(
    title: String,
    artist: String,
    album: Option<String>,
    sources: Option<Vec<String>>,
) -> Result<Option<String>, String> {
    let title = title.trim();
    if title.is_empty() {
        return Ok(None);
    }
    let artist = clean_artist(&artist);
    let album = album.map(|value| value.trim().to_string()).filter(|value| !value.is_empty());
    let client = client()?;
    let order = source_order(sources, &COVER_DEFAULT);

    for source in order {
        let found = match source.as_str() {
            "itunes" => find_itunes(&client, title, &artist).await,
            "deezer" => find_deezer(&client, title, &artist).await,
            "coverart" => find_coverart(&client, title, &artist, album.as_deref()).await,
            "theaudiodb" => find_theaudiodb(&client, title, &artist, album.as_deref()).await,
            _ => None,
        };
        if found.is_some() {
            return Ok(found);
        }
    }

    Ok(None)
}
