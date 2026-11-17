use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum TrackSource {
    #[serde(rename = "itunes-preview")]
    ItunesPreview,
    #[serde(rename = "youtube")]
    Youtube,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub artwork: Option<String>,
    pub duration_ms: u64,
    pub stream_url: String,
    pub requested_by: String,
    pub source: TrackSource,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LoopMode {
    Off,
    Song,
    Queue,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerState {
    pub guild_id: String,
    pub current: Option<Track>,
    pub upcoming: Vec<Track>,
    pub previous: Vec<Track>,
    pub paused: bool,
    pub volume: u8,
    #[serde(rename = "loop")]
    pub loop_mode: LoopMode,
    pub shuffle: bool,
    pub started_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paused_at: Option<u64>,
    pub voice_channel_id: Option<String>,
}

impl PlayerState {
    pub fn empty(guild_id: impl Into<String>) -> Self {
        Self {
            guild_id: guild_id.into(),
            current: None,
            upcoming: Vec::new(),
            previous: Vec::new(),
            paused: false,
            volume: 70,
            loop_mode: LoopMode::Off,
            shuffle: false,
            started_at: None,
            paused_at: None,
            voice_channel_id: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum CommandValue {
    Number(f64),
    Text(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicCommand {
    pub guild_id: String,
    pub action: String,
    pub track: Option<Track>,
    pub value: Option<CommandValue>,
    pub user_id: String,
    pub voice_channel_id: Option<String>,
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommandResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

