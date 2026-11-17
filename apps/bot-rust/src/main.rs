mod models;
mod music;
mod queue;
mod voice;

use anyhow::Result;
use dashmap::DashMap;
use futures::StreamExt;
use models::{CommandResult, CommandValue, LoopMode, MusicCommand, Track, TrackSource};
use music::{resolve_track, yt_dlp_path};
use queue::{now_ms, GuildQueue};
use redis::AsyncCommands;
use serenity::all::{
    Command, CommandInteraction, CommandOptionType, Context, CreateActionRow, CreateButton,
    CreateCommand, CreateCommandOption, CreateEmbed, CreateEmbedAuthor, CreateEmbedFooter,
    CreateInteractionResponse, CreateInteractionResponseMessage, EditInteractionResponse,
    EventHandler, GatewayIntents, GuildId, Interaction, Ready,
};
use serenity::async_trait;
use songbird::events::{Event, EventContext, EventHandler as VoiceEventHandler, TrackEvent};
use songbird::input::{HttpRequest, YoutubeDl};
use songbird::tracks::TrackHandle;
use songbird::SerenityInit;
use std::num::NonZeroU64;
use std::sync::Arc;
use tracing::{error, info};

pub struct AppState {
    pub queues: DashMap<String, GuildQueue>,
    pub active_tracks: DashMap<String, TrackHandle>,
    pub redis_client: redis::Client,
    pub http_client: reqwest::Client,
    pub songbird: Arc<songbird::Songbird>,
}

impl AppState {
    pub async fn publish_state(&self, guild_id: &str) {
        let Some(q) = self.queues.get(guild_id) else {
            return;
        };
        let Ok(payload) = serde_json::to_string(&q.state) else {
            return;
        };
        drop(q);
        if let Ok(mut conn) = self.redis_client.get_multiplexed_async_connection().await {
            let _: redis::RedisResult<()> = conn
                .set_ex(format!("nexa:state:{}", guild_id), &payload, 86400)
                .await;
            let _: redis::RedisResult<()> = conn
                .publish(format!("nexa:events:{}", guild_id), &payload)
                .await;
        }
    }
}

struct TrackEndNotifier {
    guild_id: String,
    app: Arc<AppState>,
}

#[async_trait]
impl VoiceEventHandler for TrackEndNotifier {
    async fn act(&self, _ctx: &EventContext<'_>) -> Option<Event> {
        let next_track = {
            let mut q = self
                .app
                .queues
                .entry(self.guild_id.clone())
                .or_insert_with(|| GuildQueue::new(&self.guild_id));
            q.advance(true)
        };
        if let Some(track) = next_track {
            let _ = start_playback(&self.app, &self.guild_id, track).await;
        } else {
            self.app.active_tracks.remove(&self.guild_id);
            self.app.publish_state(&self.guild_id).await;
        }
        None
    }
}

pub async fn start_playback(app: &Arc<AppState>, guild_id: &str, track: Track) -> Result<()> {
    let channel_id_str = {
        let q = app
            .queues
            .entry(guild_id.to_string())
            .or_insert_with(|| GuildQueue::new(guild_id));
        q.state.voice_channel_id.clone()
    }
    .ok_or_else(|| anyhow::anyhow!("Join a voice channel first"))?;

    let gid = GuildId::new(guild_id.parse::<u64>()?);
    let cid = serenity::model::id::ChannelId::new(channel_id_str.parse::<u64>()?);

    // Publish optimistic state immediately so the Web Dashboard updates in real-time (<5ms)
    {
        let mut q = app
            .queues
            .entry(guild_id.to_string())
            .or_insert_with(|| GuildQueue::new(guild_id));
        q.state.current = Some(track.clone());
        q.state.started_at = Some(now_ms());
        q.state.paused = false;
        q.state.paused_at = None;
    }
    app.publish_state(guild_id).await;

    let call_lock = app.songbird.join(gid, cid).await?;
    let source = match track.source {
        TrackSource::Youtube => {
            YoutubeDl::new_ytdl_like(yt_dlp_path(), app.http_client.clone(), track.stream_url.clone())
                .into()
        }
        TrackSource::ItunesPreview => {
            HttpRequest::new(app.http_client.clone(), track.stream_url.clone()).into()
        }
    };

    let volume = {
        app.queues
            .get(guild_id)
            .map(|q| (q.state.volume as f32) / 100.0)
            .unwrap_or(0.7)
    };

    let mut call = call_lock.lock().await;
    call.stop();
    let handle = call.play_only_input(source);
    let _ = handle.set_volume(volume);
    let _ = handle.add_event(
        Event::Track(TrackEvent::End),
        TrackEndNotifier {
            guild_id: guild_id.to_string(),
            app: Arc::clone(app),
        },
    );
    app.active_tracks.insert(guild_id.to_string(), handle);
    Ok(())
}

pub async fn execute_command(app: &Arc<AppState>, cmd: MusicCommand) -> Result<()> {
    let guild_id = cmd.guild_id.clone();
    {
        let mut q = app
            .queues
            .entry(guild_id.clone())
            .or_insert_with(|| GuildQueue::new(&guild_id));
        if let Some(vc) = &cmd.voice_channel_id {
            q.state.voice_channel_id = Some(vc.clone());
        }
    }

    match cmd.action.as_str() {
        "play" => {
            let mut track = cmd
                .track
                .ok_or_else(|| anyhow::anyhow!("Track required"))?;
            track.requested_by = cmd.user_id.clone();
            let play_now = {
                let mut q = app
                    .queues
                    .entry(guild_id.clone())
                    .or_insert_with(|| GuildQueue::new(&guild_id));
                q.add(track.clone(), false)
            };
            if play_now {
                start_playback(app, &guild_id, track).await?;
            } else {
                app.publish_state(&guild_id).await;
            }
        }
        "pause" => {
            if let Some(h) = app.active_tracks.get(&guild_id) {
                let _ = h.pause();
            }
            if let Some(mut q) = app.queues.get_mut(&guild_id) {
                q.pause();
            }
            app.publish_state(&guild_id).await;
        }
        "resume" => {
            if let Some(h) = app.active_tracks.get(&guild_id) {
                let _ = h.play();
            }
            if let Some(mut q) = app.queues.get_mut(&guild_id) {
                q.resume();
            }
            app.publish_state(&guild_id).await;
        }
        "skip" => {
            let next = {
                let mut q = app
                    .queues
                    .entry(guild_id.clone())
                    .or_insert_with(|| GuildQueue::new(&guild_id));
                q.advance(false)
            };
            if let Some(t) = next {
                start_playback(app, &guild_id, t).await?;
            } else {
                if let Some(h) = app.active_tracks.remove(&guild_id) {
                    let _ = h.1.stop();
                }
                app.publish_state(&guild_id).await;
            }
        }
        "previous" => {
            let prev = {
                let mut q = app
                    .queues
                    .entry(guild_id.clone())
                    .or_insert_with(|| GuildQueue::new(&guild_id));
                q.back()
            };
            if let Some(t) = prev {
                start_playback(app, &guild_id, t).await?;
            }
        }
        "stop" => {
            if let Some(h) = app.active_tracks.remove(&guild_id) {
                let _ = h.1.stop();
            }
            if let Some(mut q) = app.queues.get_mut(&guild_id) {
                q.stop();
            }
            app.publish_state(&guild_id).await;
        }
        "clear" => {
            if let Some(mut q) = app.queues.get_mut(&guild_id) {
                q.state.upcoming.clear();
            }
            app.publish_state(&guild_id).await;
        }
        "shuffle" => {
            if let Some(mut q) = app.queues.get_mut(&guild_id) {
                q.state.shuffle = !q.state.shuffle;
            }
            app.publish_state(&guild_id).await;
        }
        "volume" => {
            let vol = match cmd.value {
                Some(CommandValue::Number(n)) => n.round() as u8,
                Some(CommandValue::Text(s)) => s.parse::<u8>().unwrap_or(70),
                None => 70,
            };
            if let Some(mut q) = app.queues.get_mut(&guild_id) {
                q.set_volume(vol)?;
            }
            if let Some(h) = app.active_tracks.get(&guild_id) {
                let _ = h.set_volume((vol as f32) / 100.0);
            }
            app.publish_state(&guild_id).await;
        }
        "loop" => {
            let mode = match cmd.value {
                Some(CommandValue::Text(ref s)) if s == "song" => LoopMode::Song,
                Some(CommandValue::Text(ref s)) if s == "queue" => LoopMode::Queue,
                _ => LoopMode::Off,
            };
            if let Some(mut q) = app.queues.get_mut(&guild_id) {
                q.set_loop(mode);
            }
            app.publish_state(&guild_id).await;
        }
        "remove" => {
            if let Some(CommandValue::Number(idx)) = cmd.value {
                if let Some(mut q) = app.queues.get_mut(&guild_id) {
                    q.remove(idx as usize);
                }
                app.publish_state(&guild_id).await;
            }
        }
        _ => {}
    }
    Ok(())
}

struct BotHandler {
    app: Arc<AppState>,
}

#[async_trait]
impl EventHandler for BotHandler {
    async fn ready(&self, ctx: Context, ready: Ready) {
        info!("Nexa Rust Engine ready as {}", ready.user.name);
        let commands = vec![
            CreateCommand::new("play")
                .description("Search a song or play a YouTube/Apple Music link (Rust Real-Time Engine)")
                .add_option(
                    CreateCommandOption::new(
                        CommandOptionType::String,
                        "query",
                        "Song, artist, or link",
                    )
                    .required(true),
                ),
            CreateCommand::new("pause").description("Pause music"),
            CreateCommand::new("resume").description("Resume music"),
            CreateCommand::new("skip").description("Skip current song"),
            CreateCommand::new("previous").description("Play previous song"),
            CreateCommand::new("stop").description("Stop music and clear queue"),
            CreateCommand::new("queue").description("Show music queue"),
            CreateCommand::new("nowplaying").description("Show current playing song"),
            CreateCommand::new("shuffle").description("Toggle queue shuffle"),
            CreateCommand::new("clear").description("Clear upcoming queue"),
            CreateCommand::new("join").description("Join your voice channel"),
            CreateCommand::new("leave").description("Leave voice channel"),
        ];
        let _ = Command::set_global_commands(&ctx.http, commands).await;
    }

    async fn interaction_create(&self, ctx: Context, interaction: Interaction) {
        if let Interaction::Command(cmd) = interaction {
            let _ = handle_slash_command(&self.app, &ctx, &cmd).await;
        }
    }
}

async fn handle_slash_command(
    app: &Arc<AppState>,
    ctx: &Context,
    cmd: &CommandInteraction,
) -> Result<()> {
    let Some(guild_id) = cmd.guild_id else {
        return Ok(());
    };
    let gid_str = guild_id.get().to_string();
    let voice_channel_id = ctx
        .cache
        .guild(guild_id)
        .and_then(|g| g.voice_states.get(&cmd.user.id).and_then(|vs| vs.channel_id))
        .map(|cid| cid.get().to_string());

    cmd.defer(&ctx.http).await?;

    let name = cmd.data.name.as_str();
    if name == "play" {
        let query = cmd
            .data
            .options
            .first()
            .and_then(|o| o.value.as_str())
            .unwrap_or("");
        let Some(vc_id) = voice_channel_id else {
            cmd.edit_response(
                &ctx.http,
                EditInteractionResponse::new().content("Join a voice channel first."),
            )
            .await?;
            return Ok(());
        };
        let track = resolve_track(&app.http_client, query)
            .await?
            .ok_or_else(|| anyhow::anyhow!("Song not found"))?;
        execute_command(
            app,
            MusicCommand {
                guild_id: gid_str,
                action: "play".to_string(),
                track: Some(track.clone()),
                value: None,
                user_id: cmd.user.id.get().to_string(),
                voice_channel_id: Some(vc_id),
                request_id: None,
            },
        )
        .await?;

        let embed = CreateEmbed::new()
            .color(0x7c3aed)
            .author(CreateEmbedAuthor::new("NEXA Rust Audio Engine"))
            .title(&track.title)
            .description(format!("**{}**", track.artist))
            .footer(CreateEmbedFooter::new("Real-time Opus Audio Pipeline"));

        cmd.edit_response(&ctx.http, EditInteractionResponse::new().embed(embed))
            .await?;
    } else {
        execute_command(
            app,
            MusicCommand {
                guild_id: gid_str,
                action: name.to_string(),
                track: None,
                value: None,
                user_id: cmd.user.id.get().to_string(),
                voice_channel_id,
                request_id: None,
            },
        )
        .await?;
        cmd.edit_response(
            &ctx.http,
            EditInteractionResponse::new().content(format!("/{} done", name)),
        )
        .await?;
    }
    Ok(())
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter("info")
        .init();

    let _ = dotenvy::from_filename("../../.env.local");
    let _ = dotenvy::from_filename(".env.local");
    let _ = dotenvy::dotenv();

    let token = std::env::var("DISCORD_TOKEN").expect("DISCORD_TOKEN must be set");
    let redis_url =
        std::env::var("REDIS_URL").unwrap_or_else(|_| "redis://localhost:6379".to_string());

    let redis_client = redis::Client::open(redis_url)?;
    let http_client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()?;

    let manager = songbird::Songbird::serenity();
    let app = Arc::new(AppState {
        queues: DashMap::new(),
        active_tracks: DashMap::new(),
        redis_client: redis_client.clone(),
        http_client,
        songbird: Arc::clone(&manager),
    });

    // Spawn Redis Pub/Sub listener for Web Dashboard real-time commands
    let app_redis = Arc::clone(&app);
    tokio::spawn(async move {
        let Ok(mut pubsub) = redis_client.get_async_pubsub().await else {
            error!("Failed to connect Redis PubSub");
            return;
        };
        if pubsub.subscribe("nexa:commands").await.is_err() {
            return;
        }
        let mut stream = pubsub.on_message();
        while let Some(msg) = stream.next().await {
            let Ok(payload) = msg.get_payload::<String>() else {
                continue;
            };
            let Ok(cmd) = serde_json::from_str::<MusicCommand>(&payload) else {
                continue;
            };
            let req_id = cmd.request_id.clone();
            let app_clone = Arc::clone(&app_redis);
            tokio::spawn(async move {
                let res = match execute_command(&app_clone, cmd).await {
                    Ok(_) => CommandResult {
                        ok: true,
                        error: None,
                    },
                    Err(e) => CommandResult {
                        ok: false,
                        error: Some(e.to_string()),
                    },
                };
                if let Some(rid) = req_id {
                    if let Ok(mut conn) =
                        app_clone.redis_client.get_multiplexed_async_connection().await
                    {
                        let key = format!("nexa:result:{}", rid);
                        let body = serde_json::to_string(&res).unwrap_or_default();
                        let _: redis::RedisResult<()> = conn.rpush(&key, body).await;
                        let _: redis::RedisResult<()> = conn.expire(&key, 90).await;
                    }
                }
            });
        }
    });

    let intents = GatewayIntents::GUILDS | GatewayIntents::GUILD_VOICE_STATES;
    let mut client = serenity::Client::builder(&token, intents)
        .event_handler(BotHandler { app })
        .register_songbird_with(manager)
        .await?;

    client.start().await?;
    Ok(())
}

