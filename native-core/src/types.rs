use napi_derive::napi;
use serde::{Deserialize, Serialize};

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackDto {
    pub id: i64,
    pub path: String,
    pub title: String,
    pub sort_title: String,
    pub artist: String,
    pub sort_artist: String,
    pub album_artist: String,
    pub sort_album_artist: String,
    pub album: String,
    pub sort_album: String,
    pub genre: String,
    pub composer: String,
    pub grouping: String,
    pub year: i32,
    pub track_number: i32,
    pub track_total: i32,
    pub disc_number: i32,
    pub disc_total: i32,
    pub duration_ms: i64,
    pub bitrate_kbps: i32,
    pub sample_rate: i32,
    pub bit_depth: i32,
    pub codec: String,
    pub lossless: bool,
    pub bpm: i32,
    pub comment: String,
    pub compilation: bool,
    pub rating: i32,
    pub loved: bool,
    pub play_count: i32,
    pub skip_count: i32,
    pub last_played_at: i64,
    pub date_added: i64,
    pub replaygain_track_db: Option<f64>,
    pub replaygain_album_db: Option<f64>,
    pub r128_integrated_lufs: Option<f64>,
    pub lyrics_plain: String,
    pub lyrics_synced_lrc: String,
    pub art_hash: String,
    pub dominant_colors: Vec<String>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumDto {
    pub album: String,
    pub album_artist: String,
    pub year: i32,
    pub genre: String,
    pub track_count: i32,
    pub total_duration_ms: i64,
    pub lossless: bool,
    pub hi_res: bool,
    pub compilation: bool,
    pub date_added: i64,
    pub art_hash: String,
    pub dominant_colors: Vec<String>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistDto {
    pub artist: String,
    pub album_count: i32,
    pub track_count: i32,
    pub art_hash: String,
    pub dominant_colors: Vec<String>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistDetailDto {
    pub artist: String,
    pub art_hash: String,
    pub dominant_colors: Vec<String>,
    pub top_songs: Vec<TrackDto>,
    pub albums: Vec<AlbumDto>,
    pub appears_on: Vec<AlbumDto>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenreDto {
    pub genre: String,
    pub track_count: i32,
    pub album_count: i32,
    pub art_hash: String,
    pub dominant_colors: Vec<String>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDto {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub kind: String,
    pub parent_id: Option<i64>,
    pub smart_rules_json: String,
    pub art_hash: String,
    pub track_count: i32,
    pub total_duration_ms: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EqPresetDto {
    pub id: i64,
    pub name: String,
    pub preamp_db: f64,
    pub bands: Vec<f64>,
    pub is_builtin: bool,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceDto {
    pub name: String,
    pub description: String,
}

#[napi(object)]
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

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgressDto {
    pub folder: String,
    pub total_files: i32,
    pub scanned_files: i32,
    pub added: i32,
    pub updated: i32,
    pub removed: i32,
    pub done: bool,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryFolderDto {
    pub id: i64,
    pub folder_path: String,
    pub last_scan_at: i64,
    pub watch_enabled: bool,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RadioMixDto {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub seed_type: String,
    pub seed_value: String,
    pub art_hash: String,
    pub dominant_colors: Vec<String>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeDataDto {
    pub recently_played: Vec<TrackDto>,
    pub heavy_rotation: Vec<AlbumDto>,
    pub recently_added: Vec<AlbumDto>,
    pub station_mixes: Vec<RadioMixDto>,
    pub favorite_tracks: Vec<TrackDto>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackMetadataUpdateDto {
    pub title: Option<String>,
    pub sort_title: Option<String>,
    pub artist: Option<String>,
    pub sort_artist: Option<String>,
    pub album_artist: Option<String>,
    pub sort_album_artist: Option<String>,
    pub album: Option<String>,
    pub sort_album: Option<String>,
    pub genre: Option<String>,
    pub composer: Option<String>,
    pub grouping: Option<String>,
    pub year: Option<i32>,
    pub track_number: Option<i32>,
    pub track_total: Option<i32>,
    pub disc_number: Option<i32>,
    pub disc_total: Option<i32>,
    pub bpm: Option<i32>,
    pub comment: Option<String>,
    pub compilation: Option<bool>,
    pub rating: Option<i32>,
    pub loved: Option<bool>,
    pub lyrics_plain: Option<String>,
    pub lyrics_synced_lrc: Option<String>,
    pub artwork_file_path: Option<String>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroupDto {
    pub title: String,
    pub artist: String,
    pub duration_ms: i64,
    pub tracks: Vec<TrackDto>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryMaintenanceDto {
    pub missing_tracks: Vec<TrackDto>,
    pub duplicate_groups: Vec<DuplicateGroupDto>,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatArtistDto {
    pub artist: String,
    pub play_count: i64,
    pub total_ms: i64,
    pub art_hash: String,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatAlbumDto {
    pub album: String,
    pub album_artist: String,
    pub play_count: i64,
    pub art_hash: String,
}

#[napi(object)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningStatsDto {
    pub total_plays: i64,
    pub total_listening_ms: i64,
    pub total_tracks: i64,
    pub lossless_tracks: i64,
    pub top_artists: Vec<StatArtistDto>,
    pub top_albums: Vec<StatAlbumDto>,
    pub top_tracks: Vec<TrackDto>,
}
