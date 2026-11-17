use anyhow::{Context, Result};
use regex::Regex;
use reqwest::multipart;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VoiceIntent {
    Play(String),
    Pause,
    Resume,
    Skip,
}

pub fn parse_voice_intent(transcript: &str) -> Option<VoiceIntent> {
    let re_wake_en = Regex::new(r"(?i)^hey\s+nexa[,\s]*").ok()?;
    let re_wake_th = Regex::new(r"^เฮ้\s*เน็กซ่า[,\s]*").ok()?;
    let s1 = re_wake_en.replace(transcript.trim(), "");
    let text = re_wake_th.replace(s1.trim(), "").trim().to_string();
    if text.is_empty() {
        return None;
    }

    let re_pause = Regex::new(r"(?i)^(pause|หยุด|หยุดเพลง|หยุดชั่วคราว|พักเพลง)$").ok()?;
    if re_pause.is_match(&text) {
        return Some(VoiceIntent::Pause);
    }

    let re_resume = Regex::new(r"(?i)^(resume|เล่นต่อ|เปิดต่อ)$").ok()?;
    if re_resume.is_match(&text) {
        return Some(VoiceIntent::Resume);
    }

    let re_skip = Regex::new(r"(?i)^(skip|next|ข้าม|ข้ามเพลง|เพลงถัดไป)$").ok()?;
    if re_skip.is_match(&text) {
        return Some(VoiceIntent::Skip);
    }

    let re_play_en = Regex::new(r"(?i)^(play|search|find)\s+").ok()?;
    let re_play_th = Regex::new(r"^(เปิดเพลง|เล่นเพลง|ฟังเพลง|หาเพลง|ค้นหาเพลง|เปิด)\s*").ok()?;
    let q1 = re_play_en.replace(&text, "");
    let query = re_play_th.replace(q1.trim(), "").trim().to_string();

    if query.is_empty() {
        None
    } else {
        Some(VoiceIntent::Play(query))
    }
}

pub fn wav_from_pcm(pcm: &[u8], sample_rate: u32, channels: u16) -> Vec<u8> {
    let mut out = Vec::with_capacity(44 + pcm.len());
    let data_len = pcm.len() as u32;
    let byte_rate = sample_rate * (channels as u32) * 2;
    let block_align = channels * 2;

    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVE");
    out.extend_from_slice(b"fmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&channels.to_le_bytes());
    out.extend_from_slice(&sample_rate.to_le_bytes());
    out.extend_from_slice(&byte_rate.to_le_bytes());
    out.extend_from_slice(&block_align.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    out.extend_from_slice(pcm);
    out
}

pub async fn transcribe_pcm(client: &reqwest::Client, pcm: &[u8]) -> Result<String> {
    let key = std::env::var("STT_API_KEY")
        .or_else(|_| std::env::var("AI_API_KEY"))
        .context("Set STT_API_KEY or AI_API_KEY to enable voice search")?;
    if key.trim().is_empty() {
        anyhow::bail!("Set STT_API_KEY or AI_API_KEY to enable voice search");
    }
    let base = std::env::var("STT_BASE_URL")
        .or_else(|_| std::env::var("AI_BASE_URL"))
        .unwrap_or_else(|_| "https://api.openai.com/v1".to_string());
    let base = base.trim_end_matches('/');
    let model = std::env::var("STT_MODEL").unwrap_or_else(|_| "whisper-1".to_string());

    let wav = wav_from_pcm(pcm, 48000, 2);
    let file_part = multipart::Part::bytes(wav)
        .file_name("voice.wav")
        .mime_str("audio/wav")?;

    let form = multipart::Form::new()
        .text("model", model)
        .part("file", file_part);

    let res = client
        .post(format!("{}/audio/transcriptions", base))
        .bearer_auth(key)
        .multipart(form)
        .send()
        .await?;

    if !res.status().is_success() {
        anyhow::bail!("Speech recognition unavailable ({})", res.status());
    }
    let json: serde_json::Value = res.json().await?;
    Ok(json
        .get("text")
        .and_then(|t| t.as_str())
        .unwrap_or("")
        .trim()
        .to_string())
}

