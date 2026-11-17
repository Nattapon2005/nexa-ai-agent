use crate::models::{LoopMode, PlayerState, Track};
use rand::Rng;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Debug, Clone)]
pub struct GuildQueue {
    pub state: PlayerState,
}

impl GuildQueue {
    pub fn new(guild_id: impl Into<String>) -> Self {
        Self {
            state: PlayerState::empty(guild_id),
        }
    }

    pub fn add(&mut self, track: Track, next: bool) -> bool {
        if self.state.current.is_none() {
            self.state.current = Some(track);
            self.state.started_at = Some(now_ms());
            self.state.paused = false;
            self.state.paused_at = None;
            return true;
        }
        if next {
            self.state.upcoming.insert(0, track);
        } else {
            self.state.upcoming.push(track);
        }
        false
    }

    pub fn advance(&mut self, reason_ended: bool) -> Option<Track> {
        if let Some(current) = self.state.current.take() {
            if reason_ended && self.state.loop_mode == LoopMode::Song {
                self.state.started_at = Some(now_ms());
                self.state.current = Some(current.clone());
                return Some(current);
            }
            self.state.previous.insert(0, current.clone());
            if self.state.previous.len() > 30 {
                self.state.previous.truncate(30);
            }
            if self.state.loop_mode == LoopMode::Queue {
                self.state.upcoming.push(current);
            }
        }
        if self.state.upcoming.is_empty() {
            self.state.current = None;
            self.state.started_at = None;
            self.state.paused = false;
            self.state.paused_at = None;
            return None;
        }
        let idx = if self.state.shuffle && self.state.upcoming.len() > 1 {
            rand::thread_rng().gen_range(0..self.state.upcoming.len())
        } else {
            0
        };
        let next = self.state.upcoming.remove(idx);
        self.state.current = Some(next.clone());
        self.state.started_at = Some(now_ms());
        self.state.paused = false;
        self.state.paused_at = None;
        Some(next)
    }

    pub fn back(&mut self) -> Option<Track> {
        if self.state.previous.is_empty() {
            return None;
        }
        let prior = self.state.previous.remove(0);
        if let Some(curr) = self.state.current.take() {
            self.state.upcoming.insert(0, curr);
        }
        self.state.current = Some(prior.clone());
        self.state.started_at = Some(now_ms());
        self.state.paused = false;
        self.state.paused_at = None;
        Some(prior)
    }

    pub fn pause(&mut self) {
        if self.state.current.is_some() && !self.state.paused {
            self.state.paused = true;
            self.state.paused_at = Some(now_ms());
        }
    }

    pub fn resume(&mut self) {
        if !self.state.paused {
            return;
        }
        if let (Some(started), Some(paused_at)) = (self.state.started_at, self.state.paused_at) {
            self.state.started_at = Some(started.saturating_add(now_ms().saturating_sub(paused_at)));
        }
        self.state.paused = false;
        self.state.paused_at = None;
    }

    pub fn stop(&mut self) {
        self.state.current = None;
        self.state.upcoming.clear();
        self.state.started_at = None;
        self.state.paused = false;
        self.state.paused_at = None;
    }

    pub fn remove(&mut self, index: usize) -> Option<Track> {
        if index < self.state.upcoming.len() {
            Some(self.state.upcoming.remove(index))
        } else {
            None
        }
    }

    pub fn set_volume(&mut self, value: u8) -> anyhow::Result<()> {
        if value > 100 {
            anyhow::bail!("Volume must be 0–100");
        }
        self.state.volume = value;
        Ok(())
    }

    pub fn set_loop(&mut self, mode: LoopMode) {
        self.state.loop_mode = mode;
    }
}

