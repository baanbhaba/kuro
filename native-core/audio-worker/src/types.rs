use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceDto {
    pub name: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStateDto {
    pub playing: bool,
    pub paused: bool,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub volume: f64,
    pub track_id: Option<i64>,
    pub codec: String,
    pub sample_rate: i32,
    pub bit_depth: i32,
    pub bitrate_kbps: i32,
    pub audio_device: String,
}
