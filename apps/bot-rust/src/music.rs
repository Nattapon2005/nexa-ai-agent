use crate::models::{Track, TrackSource};
use anyhow::{Context, Result};
use regex::Regex;
use serde_json::Value;
use std::path::PathBuf;
use std::process::Stdio;
use tokio::process::Command;

pub fn yt_dlp_path() -> String {
    if let Ok(p) = std::env::var("YT_DLP_PATH") {
        if !p.trim().is_empty() {
            return p;
        }
    }
    let candidates = [
        PathBuf::from("../../.tools/yt-dlp.exe"),
        PathBuf::from(".tools/yt-dlp.exe"),
    ];
    for c in candidates {
        if c.exists() {
            return c.to_string_lossy().to_string();
        }
    }
    "yt-dlp".to_string()
}

pub fn youtube_video_id(input: &str) -> Option<String> {
    let url = reqwest::Url::parse(input).ok()?;
    if url.scheme() != "https" {
        return None;
    }
    let host = url.host_str()?.to_lowercase();
    let id = if host == "youtu.be" {
        url.path_segments()?.next().map(|s| s.to_string())
    } else if ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]
        .contains(&host.as_str())
    {
        if url.path() == "/watch" {
            url.query_pairs()
                .find(|(k, _)| k == "v")
                .map(|(_, v)| v.to_string())
        } else if url.path().starts_with("/shorts/")
            || url.path().starts_with("/live/")
            || url.path().starts_with("/embed/")
        {
            url.path_segments()?.nth(1).map(|s| s.to_string())
        } else {
            None
        }
    } else {
        None
    }?;
    let re = Regex::new(r"^[\w-]{11}$").ok()?;
    if re.is_match(&id) {
        Some(id)
    } else {
        None
    }
}

pub async fn youtube_track(id: &str) -> Result<Option<Track>> {
    let re = Regex::new(r"^[\w-]{11}$")?;
    if !re.is_match(id) {
        return Ok(None);
    }
    let url = format!("https://www.youtube.com/watch?v={}", id);
    let output = Command::new(yt_dlp_path())
        .args([
            "--no-playlist",
            "--dump-single-json",
            "--skip-download",
            "--no-warnings",
            "--no-check-certificates",
            &url,
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .await
        .context("Failed to execute yt-dlp")?;

    if !output.status.success() {
        return Ok(None);
    }
    let item: Value = serde_json::from_slice(&output.stdout)?;
    if item.get("id").and_then(|v| v.as_str()) != Some(id) {
        return Ok(None);
    }
    if item.get("live_status").and_then(|v| v.as_str()) == Some("is_live") {
        return Ok(None);
    }
    let title = item
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled")
        .to_string();
    let artist = item
        .get("uploader")
        .or_else(|| item.get("channel"))
        .and_then(|v| v.as_str())
        .unwrap_or("YouTube")
        .to_string();
    let artwork = item
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let duration_sec = item.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);

    Ok(Some(Track {
        id: id.to_string(),
        title,
        artist,
        artwork,
        duration_ms: (duration_sec * 1000.0).round() as u64,
        stream_url: url,
        requested_by: String::new(),
        source: TrackSource::Youtube,
    }))
}

pub async fn search_youtube_first(query: &str) -> Result<Option<Track>> {
    let search_spec = format!("ytsearch1:{}", query.trim());
    let output = Command::new(yt_dlp_path())
        .args([
            "--no-playlist",
            "--dump-single-json",
            "--skip-download",
            "--no-warnings",
            "--no-check-certificates",
            &search_spec,
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .await?;

    if !output.status.success() {
        return Ok(None);
    }
    let root: Value = serde_json::from_slice(&output.stdout)?;
    let entry = root
        .get("entries")
        .and_then(|e| e.as_array())
        .and_then(|arr| arr.first())
        .unwrap_or(&root);

    let id = match entry.get("id").and_then(|v| v.as_str()) {
        Some(s) if s.len() == 11 => s.to_string(),
        _ => return Ok(None),
    };
    let title = entry
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled")
        .to_string();
    let artist = entry
        .get("uploader")
        .or_else(|| entry.get("channel"))
        .and_then(|v| v.as_str())
        .unwrap_or("YouTube")
        .to_string();
    let artwork = entry
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| Some(format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", id)));
    let duration_sec = entry
        .get("duration")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);

    Ok(Some(Track {
        id: id.clone(),
        title,
        artist,
        artwork,
        duration_ms: (duration_sec * 1000.0).round() as u64,
        stream_url: format!("https://www.youtube.com/watch?v={}", id),
        requested_by: String::new(),
        source: TrackSource::Youtube,
    }))
}

pub async fn search_itunes(client: &reqwest::Client, query: &str, limit: usize) -> Result<Vec<Track>> {
    let term: String = query.trim().chars().take(120).collect();
    if term.is_empty() {
        return Ok(vec![]);
    }
    let mut url = reqwest::Url::parse("https://itunes.apple.com/search")?;
    url.query_pairs_mut()
        .append_pair("term", &term)
        .append_pair("entity", "song")
        .append_pair("limit", &limit.min(25).to_string());

    let res: Value = client.get(url).send().await?.json().await?;
    let mut tracks = Vec::new();
    if let Some(results) = res.get("results").and_then(|v| v.as_array()) {
        for item in results {
            let Some(preview_url) = item.get("previewUrl").and_then(|v| v.as_str()) else {
                continue;
            };
            let Some(track_id) = item.get("trackId").and_then(|v| v.as_u64()) else {
                continue;
            };
            let title = item
                .get("trackName")
                .and_then(|v| v.as_str())
                .unwrap_or("Untitled")
                .to_string();
            let artist = item
                .get("artistName")
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown")
                .to_string();
            let artwork = item
                .get("artworkUrl100")
                .and_then(|v| v.as_str())
                .map(|s| s.replace("100x100", "600x600"));
            tracks.push(Track {
                id: track_id.to_string(),
                title,
                artist,
                artwork,
                duration_ms: 30000,
                stream_url: preview_url.to_string(),
                requested_by: String::new(),
                source: TrackSource::ItunesPreview,
            });
        }
    }
    Ok(tracks)
}

pub async fn resolve_track(client: &reqwest::Client, input: &str) -> Result<Option<Track>> {
    if let Some(yt_id) = youtube_video_id(input) {
        return youtube_track(&yt_id).await;
    }
    if !input.starts_with("http://") && !input.starts_with("https://") {
        // Prefer full YouTube track for direct song playback, fallback to iTunes preview if yt-dlp fails
        if let Ok(Some(yt)) = search_youtube_first(input).await {
            return Ok(Some(yt));
        }
        let mut list = search_itunes(client, input, 1).await?;
        return Ok(list.pop());
    }
    Ok(None)
}

