mod engine;
mod mpv_ffi;
mod types;

use crate::engine::{AudioEngine, EngineEvent, PreloadedNext};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::io::{self, BufRead, Write};
use std::sync::Arc;

#[derive(Deserialize)]
#[serde(tag = "cmd", rename_all = "camelCase")]
enum RequestPayload {
    PlayTrack {
        #[serde(rename = "trackId")]
        track_id: i64,
        path: String,
        #[serde(rename = "soundCheckDb")]
        sound_check_db: f64,
    },
    SetNextTrack {
        next: Option<NextTrackInput>,
    },
    Pause,
    Resume,
    TogglePause,
    Stop,
    Seek {
        seconds: f64,
    },
    SetVolume {
        volume: f64,
        muted: bool,
    },
    SetCrossfade {
        seconds: f64,
    },
    SetEq {
        enabled: bool,
        #[serde(rename = "preampDb")]
        preamp_db: f64,
        bands: Vec<f64>,
    },
    SetSoundCheck {
        enabled: bool,
    },
    SetPlaybackSpeed {
        speed: f64,
    },
    SetDspOptions {
        mono: bool,
        balance: f64,
    },
    GetAudioDevices,
    SetAudioDevice {
        #[serde(rename = "deviceName")]
        device_name: String,
    },
    GetState,
    Shutdown,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NextTrackInput {
    track_id: i64,
    path: String,
    sound_check_db: f64,
}

#[derive(Deserialize)]
struct RequestEnvelope {
    id: u64,
    #[serde(flatten)]
    payload: RequestPayload,
}

#[derive(Serialize)]
struct ResponseEnvelope {
    kind: &'static str,
    id: u64,
    ok: bool,
    data: serde_json::Value,
    error: Option<String>,
}

fn write_line(out: &Arc<Mutex<io::BufWriter<io::Stdout>>>, val: &impl Serialize) {
    if let Ok(line) = serde_json::to_string(val) {
        let mut g = out.lock();
        let _ = writeln!(g, "{line}");
        let _ = g.flush();
    }
}

fn main() {
    let stdout = Arc::new(Mutex::new(io::BufWriter::new(io::stdout())));

    let out_ev = Arc::clone(&stdout);
    let engine = match AudioEngine::new(move |ev| {
        let msg = match ev {
            EngineEvent::State(s) => serde_json::json!({
                "kind": "event",
                "type": "playback:state",
                "payload": s,
            }),
            EngineEvent::TrackEnded {
                track_id,
                crossfaded_to_next,
            } => serde_json::json!({
                "kind": "event",
                "type": "playback:ended",
                "payload": {
                    "trackId": track_id,
                    "crossfadedToNext": crossfaded_to_next,
                },
            }),
            EngineEvent::Error { track_id, message } => serde_json::json!({
                "kind": "event",
                "type": "playback:error",
                "payload": {
                    "trackId": track_id,
                    "message": message,
                },
            }),
        };
        write_line(&out_ev, &msg);
    }) {
        Ok(e) => e,
        Err(err) => {
            eprintln!("audio-worker init failed: {err}");
            std::process::exit(1);
        }
    };

    // Signal ready
    write_line(
        &stdout,
        &serde_json::json!({ "kind": "ready" }),
    );

    let stdin = io::stdin();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let req: RequestEnvelope = match serde_json::from_str(trimmed) {
            Ok(r) => r,
            Err(e) => {
                eprintln!("audio-worker parse error: {e}");
                if let Ok(raw) = serde_json::from_str::<serde_json::Value>(trimmed) {
                    if let Some(id) = raw.get("id").and_then(|v| v.as_u64()) {
                        write_line(
                            &stdout,
                            &ResponseEnvelope {
                                kind: "response",
                                id,
                                ok: false,
                                data: serde_json::Value::Null,
                                error: Some(format!("Invalid request: {e}")),
                            },
                        );
                    }
                }
                continue;
            }
        };

        let mut should_exit = false;
        let result: Result<serde_json::Value, String> = match req.payload {
            RequestPayload::PlayTrack {
                track_id,
                path,
                sound_check_db,
            } => engine
                .play_track(track_id, &path, sound_check_db)
                .map(|_| serde_json::Value::Null),
            RequestPayload::SetNextTrack { next } => {
                engine.set_next_track(next.map(|n| PreloadedNext {
                    track_id: n.track_id,
                    path: n.path,
                    sound_check_db: n.sound_check_db,
                }));
                Ok(serde_json::Value::Null)
            }
            RequestPayload::Pause => engine.pause().map(|_| serde_json::Value::Null),
            RequestPayload::Resume => engine.resume().map(|_| serde_json::Value::Null),
            RequestPayload::TogglePause => engine
                .toggle_pause()
                .map(|p| serde_json::Value::Bool(p)),
            RequestPayload::Stop => engine.stop().map(|_| serde_json::Value::Null),
            RequestPayload::Seek { seconds } => engine.seek(seconds).map(|_| serde_json::Value::Null),
            RequestPayload::SetVolume { volume, muted } => engine
                .set_volume(volume, muted)
                .map(|_| serde_json::Value::Null),
            RequestPayload::SetCrossfade { seconds } => {
                engine.set_crossfade(seconds);
                Ok(serde_json::Value::Null)
            }
            RequestPayload::SetEq {
                enabled,
                preamp_db,
                bands,
            } => engine
                .set_eq(enabled, preamp_db, &bands)
                .map(|_| serde_json::Value::Null),
            RequestPayload::SetSoundCheck { enabled } => engine
                .set_sound_check(enabled)
                .map(|_| serde_json::Value::Null),
            RequestPayload::SetPlaybackSpeed { speed } => engine
                .set_playback_speed(speed)
                .map(|_| serde_json::Value::Null),
            RequestPayload::SetDspOptions { mono, balance } => engine
                .set_dsp_options(mono, balance)
                .map(|_| serde_json::Value::Null),
            RequestPayload::GetAudioDevices => {
                Ok(serde_json::to_value(engine.get_audio_devices()).unwrap_or_default())
            }
            RequestPayload::SetAudioDevice { device_name } => engine
                .set_audio_device(&device_name)
                .map(|_| serde_json::Value::Null),
            RequestPayload::GetState => {
                Ok(serde_json::to_value(engine.get_state()).unwrap_or_default())
            }
            RequestPayload::Shutdown => {
                should_exit = true;
                Ok(serde_json::Value::Null)
            }
        };

        let resp = match result {
            Ok(data) => ResponseEnvelope {
                kind: "response",
                id: req.id,
                ok: true,
                data,
                error: None,
            },
            Err(err) => ResponseEnvelope {
                kind: "response",
                id: req.id,
                ok: false,
                data: serde_json::Value::Null,
                error: Some(err),
            },
        };
        write_line(&stdout, &resp);

        if should_exit {
            break;
        }
    }
}
