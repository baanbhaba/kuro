mod audio;
mod db;
mod library;
mod os;
mod scanner;
mod types;

use crate::audio::client::{AudioWorkerClient, PreloadedNext};
use crate::db::Db;
use crate::library::playlist_io::{export_m3u8, export_pls, parse_playlist_file};
use crate::library::tag_writer::write_track_tags;
use crate::os::mpris::{MprisCommand, MprisServer, MprisSnapshot};
use crate::scanner::{
    analyze_r128_loudness, collect_audio_files_from_paths, file_mtime_ns, scan_folder,
    scan_single_file, LibraryWatcher,
};
use crate::types::{
    AlbumDto, ArtistDetailDto, ArtistDto, AudioDeviceDto, DuplicateGroupDto, EqPresetDto, GenreDto,
    HomeDataDto, LibraryFolderDto, LibraryMaintenanceDto, ListeningStatsDto, PlaybackStateDto,
    PlaylistDto, ScanProgressDto, TrackDto, TrackMetadataUpdateDto,
};
use napi::bindgen_prelude::*;
use napi::threadsafe_function::{ErrorStrategy, ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi_derive::napi;
use parking_lot::Mutex;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

struct CoreState {
    db: Db,
    art_cache_dir: PathBuf,
    engine: AudioWorkerClient,
    watcher: LibraryWatcher,
    mpris: MprisServer,
    event_cb: ThreadsafeFunction<String, ErrorStrategy::Fatal>,
}

static CORE: Mutex<Option<Arc<CoreState>>> = Mutex::new(None);

fn core() -> Result<Arc<CoreState>> {
    CORE.lock()
        .as_ref()
        .cloned()
        .ok_or_else(|| Error::from_reason("Native core not initialized. Call initCore() first."))
}

fn refresh_watchers(c: &CoreState) {
    let folders: Vec<String> = c
        .db
        .get_libraries()
        .unwrap_or_default()
        .into_iter()
        .filter(|l| l.watch_enabled)
        .map(|l| l.folder_path)
        .collect();
    let cb_watch = c.event_cb.clone();
    c.watcher.watch_folders(&folders, move |folder| {
        emit_json_event(
            &cb_watch,
            "library:folderChanged",
            serde_json::json!({ "folder": folder }),
        );
    });
}

fn path_to_file_url(path: &Path) -> String {
    let raw = path.to_string_lossy();
    let mut encoded = String::with_capacity(raw.len() + 16);
    encoded.push_str("file://");
    for b in raw.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' => {
                encoded.push(*b as char);
            }
            _ => encoded.push_str(&format!("%{b:02X}")),
        }
    }
    encoded
}

fn to_napi_err(msg: String) -> Error {
    Error::from_reason(msg)
}

fn sound_check_gain_for_track(t: &TrackDto, prefer_album: bool) -> f64 {
    // Apple Sound Check targets approximately -16 LUFS
    if prefer_album {
        if let Some(rg_album) = t.replaygain_album_db {
            return (rg_album + 2.0).clamp(-12.0, 12.0);
        }
    }
    if let Some(lufs) = t.r128_integrated_lufs {
        (-16.0 - lufs).clamp(-12.0, 12.0)
    } else if let Some(rg) = t.replaygain_track_db {
        (rg + 2.0).clamp(-12.0, 12.0)
    } else if let Some(rg_album) = t.replaygain_album_db {
        (rg_album + 2.0).clamp(-12.0, 12.0)
    } else {
        0.0
    }
}

fn emit_json_event(cb: &ThreadsafeFunction<String, ErrorStrategy::Fatal>, kind: &str, payload: serde_json::Value) {
    let msg = serde_json::json!({
        "type": kind,
        "payload": payload,
    })
    .to_string();
    cb.call(msg, ThreadsafeFunctionCallMode::NonBlocking);
}

#[napi(ts_args_type = "dbPath: string, artCacheDir: string, onEvent: (jsonEvent: string) => void")]
pub fn init_core(
    db_path: String,
    art_cache_dir: String,
    on_event: ThreadsafeFunction<String, ErrorStrategy::Fatal>,
) -> Result<()> {
    if CORE.lock().is_some() {
        return Ok(());
    }

    let db = Db::open(Path::new(&db_path)).map_err(to_napi_err)?;
    let art_dir = PathBuf::from(&art_cache_dir);
    std::fs::create_dir_all(&art_dir).map_err(|e| Error::from_reason(e.to_string()))?;

    let cb_engine = on_event.clone();
    let engine = AudioWorkerClient::spawn(move |kind, payload| {
        emit_json_event(&cb_engine, kind, payload);
    })
    .map_err(to_napi_err)?;

    let cb_mpris = on_event.clone();
    let mpris = MprisServer::start(move |cmd| {
        let payload = match cmd {
            MprisCommand::Play => serde_json::json!({ "action": "play" }),
            MprisCommand::Pause => serde_json::json!({ "action": "pause" }),
            MprisCommand::PlayPause => serde_json::json!({ "action": "playPause" }),
            MprisCommand::Stop => serde_json::json!({ "action": "stop" }),
            MprisCommand::Next => serde_json::json!({ "action": "next" }),
            MprisCommand::Previous => serde_json::json!({ "action": "previous" }),
            MprisCommand::SeekOffsetUs(us) => serde_json::json!({ "action": "seekOffset", "seconds": (us as f64) / 1_000_000.0 }),
            MprisCommand::SetPositionUs(us) => serde_json::json!({ "action": "setPosition", "seconds": (us as f64) / 1_000_000.0 }),
            MprisCommand::SetVolume(v) => serde_json::json!({ "action": "setVolume", "volume": v * 100.0 }),
            MprisCommand::SetLoopStatus(s) => serde_json::json!({ "action": "setLoop", "loopStatus": s }),
            MprisCommand::SetShuffle(b) => serde_json::json!({ "action": "setShuffle", "shuffle": b }),
        };
        emit_json_event(&cb_mpris, "mpris:command", payload);
    });

    let watcher = LibraryWatcher::new();
    let folders: Vec<String> = db
        .get_libraries()
        .unwrap_or_default()
        .into_iter()
        .filter(|l| l.watch_enabled)
        .map(|l| l.folder_path)
        .collect();

    let cb_watch = on_event.clone();
    watcher.watch_folders(&folders, move |folder| {
        emit_json_event(&cb_watch, "library:folderChanged", serde_json::json!({ "folder": folder }));
    });

    let state = Arc::new(CoreState {
        db,
        art_cache_dir: art_dir,
        engine,
        watcher,
        mpris,
        event_cb: on_event,
    });

    *CORE.lock() = Some(state);
    Ok(())
}

#[napi]
pub fn shutdown_core() {
    if let Some(c) = CORE.lock().take() {
        c.engine.shutdown();
    }
}

#[napi]
pub async fn scan_library_folder(folder_path: String) -> Result<ScanProgressDto> {
    let c = core()?.clone();
    tokio_spawn_blocking(move || {
        let res = scan_folder(&c.db, Path::new(&folder_path), &c.art_cache_dir, |prog| {
            emit_json_event(
                &c.event_cb,
                "library:scanProgress",
                serde_json::to_value(prog).unwrap_or_default(),
            );
        });
        let folders: Vec<String> = c
            .db
            .get_libraries()
            .unwrap_or_default()
            .into_iter()
            .filter(|l| l.watch_enabled)
            .map(|l| l.folder_path)
            .collect();
        let cb_watch = c.event_cb.clone();
        c.watcher.watch_folders(&folders, move |folder| {
            emit_json_event(&cb_watch, "library:folderChanged", serde_json::json!({ "folder": folder }));
        });
        res
    })
    .await
}

async fn tokio_spawn_blocking<F, T>(f: F) -> Result<T>
where
    F: FnOnce() -> std::result::Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    napi::tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| Error::from_reason(e.to_string()))?
        .map_err(to_napi_err)
}

#[napi]
pub async fn rescan_all_libraries() -> Result<Vec<ScanProgressDto>> {
    let c = core()?.clone();
    tokio_spawn_blocking(move || {
        let libs = c.db.get_libraries()?;
        let mut results = Vec::new();
        for lib in libs {
            let res = scan_folder(&c.db, Path::new(&lib.folder_path), &c.art_cache_dir, |prog| {
                emit_json_event(
                    &c.event_cb,
                    "library:scanProgress",
                    serde_json::to_value(prog).unwrap_or_default(),
                );
            })?;
            results.push(res);
        }
        Ok(results)
    })
    .await
}

#[napi]
pub fn get_libraries() -> Result<Vec<LibraryFolderDto>> {
    core()?.db.get_libraries().map_err(to_napi_err)
}

#[napi]
pub fn add_library_folder(folder_path: String) -> Result<i64> {
    let c = core()?;
    let id = c.db.add_library_folder(&folder_path).map_err(to_napi_err)?;
    refresh_watchers(&c);
    Ok(id)
}

#[napi]
pub async fn remove_library_folder(folder_path: String) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        c.db.remove_library_folder(&folder_path)?;
        refresh_watchers(&c);
        Ok(())
    })
    .await
}

#[napi]
pub async fn get_all_tracks() -> Result<Vec<TrackDto>> {
    let c = core()?;
    tokio_spawn_blocking(move || c.db.get_all_tracks()).await
}

#[napi]
pub fn get_track_by_id(id: i64) -> Result<Option<TrackDto>> {
    core()?.db.get_track_by_id(id).map_err(to_napi_err)
}

#[napi]
pub fn search_tracks(query: String, limit: Option<i32>) -> Result<Vec<TrackDto>> {
    core()?
        .db
        .search_tracks(&query, limit.unwrap_or(200) as i64)
        .map_err(to_napi_err)
}

#[napi]
pub fn get_albums(only_compilations: Option<bool>, limit: Option<i32>) -> Result<Vec<AlbumDto>> {
    core()?
        .db
        .get_albums(only_compilations.unwrap_or(false), limit.map(|l| l as i64))
        .map_err(to_napi_err)
}

#[napi]
pub fn get_recently_added_albums(limit: Option<i32>) -> Result<Vec<AlbumDto>> {
    core()?
        .db
        .get_recently_added_albums(limit.unwrap_or(40) as i64)
        .map_err(to_napi_err)
}

#[napi]
pub fn get_album_tracks(album: String, album_artist: String) -> Result<Vec<TrackDto>> {
    core()?
        .db
        .get_album_tracks(&album, &album_artist)
        .map_err(to_napi_err)
}

#[napi]
pub fn get_artists() -> Result<Vec<ArtistDto>> {
    core()?.db.get_artists().map_err(to_napi_err)
}

#[napi]
pub fn get_artist_detail(artist: String) -> Result<ArtistDetailDto> {
    core()?.db.get_artist_detail(&artist).map_err(to_napi_err)
}

#[napi]
pub fn get_genres() -> Result<Vec<GenreDto>> {
    core()?.db.get_genres().map_err(to_napi_err)
}

#[napi]
pub fn get_composers() -> Result<Vec<ArtistDto>> {
    core()?.db.get_composers().map_err(to_napi_err)
}

#[napi]
pub async fn get_home_data() -> Result<HomeDataDto> {
    let c = core()?;
    tokio_spawn_blocking(move || c.db.get_home_data()).await
}

#[napi]
pub fn get_radio_tracks(seed_type: String, seed_value: String, limit: Option<i32>) -> Result<Vec<TrackDto>> {
    core()?
        .db
        .get_radio_tracks(&seed_type, &seed_value, limit.unwrap_or(40) as i64)
        .map_err(to_napi_err)
}

#[napi]
pub fn set_track_loved(track_id: i64, loved: bool) -> Result<()> {
    core()?.db.set_track_loved(track_id, loved).map_err(to_napi_err)
}

#[napi]
pub fn set_track_rating(track_id: i64, rating: i32) -> Result<()> {
    core()?.db.set_track_rating(track_id, rating).map_err(to_napi_err)
}

#[napi]
pub fn record_play(track_id: i64, completed: bool) -> Result<()> {
    core()?.db.record_play(track_id, completed).map_err(to_napi_err)
}

#[napi]
pub async fn delete_tracks(track_ids: Vec<i64>) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.db.delete_tracks(&track_ids)).await
}

#[napi]
pub async fn update_track_metadata(
    track_id: i64,
    update: TrackMetadataUpdateDto,
    write_to_file: Option<bool>,
) -> Result<Option<TrackDto>> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        let track = c
            .db
            .get_track_by_id(track_id)?
            .ok_or_else(|| "Track not found".to_string())?;

        let (new_art_hash, new_colors_json, new_file_sig) = if write_to_file.unwrap_or(true) {
            let res = write_track_tags(Path::new(&track.path), &c.art_cache_dir, &update)?;
            let sig = std::fs::metadata(&track.path)
                .ok()
                .map(|m| (file_mtime_ns(&m), m.len() as i64));
            (res.0, res.1, sig)
        } else {
            (None, None, None)
        };

        c.db.update_track_db_metadata(
            track_id,
            &update,
            new_art_hash.as_deref(),
            new_colors_json.as_deref(),
            new_file_sig,
        )?;

        c.db.get_track_by_id(track_id)
    })
    .await
}

#[napi]
pub async fn analyze_track_loudness(track_id: i64) -> Result<Option<f64>> {
    let c = core()?.clone();
    tokio_spawn_blocking(move || {
        let Some(track) = c.db.get_track_by_id(track_id)? else {
            return Ok(None);
        };
        if let Some(lufs) = track.r128_integrated_lufs {
            return Ok(Some(lufs));
        }
        if let Some(lufs) = analyze_r128_loudness(Path::new(&track.path)) {
            c.db.set_track_r128(track_id, lufs)?;
            Ok(Some(lufs))
        } else {
            Ok(None)
        }
    })
    .await
}

// Playlists
#[napi]
pub fn get_playlists() -> Result<Vec<PlaylistDto>> {
    core()?.db.get_playlists().map_err(to_napi_err)
}

#[napi]
pub fn get_playlist_tracks(playlist_id: i64) -> Result<Vec<TrackDto>> {
    core()?
        .db
        .get_playlist_tracks(playlist_id)
        .map_err(to_napi_err)
}

#[napi]
pub fn evaluate_smart_playlist(rules_json: String) -> Result<Vec<TrackDto>> {
    core()?
        .db
        .evaluate_smart_playlist(&rules_json)
        .map_err(to_napi_err)
}

#[napi]
pub fn create_playlist(
    name: String,
    description: String,
    kind: String,
    parent_id: Option<i64>,
    smart_rules_json: String,
) -> Result<i64> {
    core()?
        .db
        .create_playlist(&name, &description, &kind, parent_id, &smart_rules_json)
        .map_err(to_napi_err)
}

#[napi]
pub fn update_playlist(
    playlist_id: i64,
    name: String,
    description: String,
    smart_rules_json: String,
) -> Result<()> {
    core()?
        .db
        .update_playlist(playlist_id, &name, &description, &smart_rules_json)
        .map_err(to_napi_err)
}

#[napi]
pub fn delete_playlist(playlist_id: i64) -> Result<()> {
    core()?.db.delete_playlist(playlist_id).map_err(to_napi_err)
}

#[napi]
pub fn add_tracks_to_playlist(playlist_id: i64, track_ids: Vec<i64>) -> Result<()> {
    core()?
        .db
        .add_tracks_to_playlist(playlist_id, &track_ids)
        .map_err(to_napi_err)
}

#[napi]
pub fn remove_track_from_playlist(playlist_id: i64, position: i64) -> Result<()> {
    core()?
        .db
        .remove_track_from_playlist(playlist_id, position)
        .map_err(to_napi_err)
}

#[napi]
pub fn reorder_playlist_tracks(playlist_id: i64, ordered_track_ids: Vec<i64>) -> Result<()> {
    core()?
        .db
        .reorder_playlist_tracks(playlist_id, &ordered_track_ids)
        .map_err(to_napi_err)
}

#[napi]
pub async fn export_playlist_file(playlist_id: i64, format: String, output_path: String) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        let name = c
            .db
            .get_playlist_name(playlist_id)?
            .unwrap_or_else(|| "Playlist".into());
        let tracks = c.db.get_playlist_tracks(playlist_id)?;
        let content = match format.to_ascii_lowercase().as_str() {
            "pls" => export_pls(&tracks),
            _ => export_m3u8(&name, &tracks),
        };
        std::fs::write(&output_path, content).map_err(|e| e.to_string())
    })
    .await
}

#[napi]
pub async fn import_playlist_file(file_path: String) -> Result<i64> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        let (name, paths) = parse_playlist_file(Path::new(&file_path))?;
        let pid = c.db.create_playlist(&name, "", "manual", None, "")?;
        let mut by_path = c.db.get_all_track_path_ids()?;

        let folder_cache = Mutex::new(HashMap::new());
        let mut matched_ids = Vec::new();
        for p in paths {
            if let Some(&id) = by_path.get(&p) {
                matched_ids.push(id);
            } else if Path::new(&p).is_file() {
                if let Ok(ins) = scan_single_file(Path::new(&p), &c.art_cache_dir, &folder_cache) {
                    let _ = c.db.upsert_scanned_track(&ins);
                    if let Ok(Some(id)) = c.db.with_conn(|conn| {
                        use rusqlite::OptionalExtension;
                        conn.query_row("SELECT id FROM tracks WHERE path = ?1", [&p], |r| r.get::<_, i64>(0))
                            .optional()
                    }) {
                        by_path.insert(p, id);
                        matched_ids.push(id);
                    }
                }
            }
        }

        if !matched_ids.is_empty() {
            c.db.add_tracks_to_playlist(pid, &matched_ids)?;
        }
        Ok(pid)
    })
    .await
}

#[napi]
pub async fn duplicate_playlist(playlist_id: i64) -> Result<i64> {
    let c = core()?;
    tokio_spawn_blocking(move || c.db.duplicate_playlist(playlist_id)).await
}

#[napi]
pub async fn import_audio_files(paths: Vec<String>) -> Result<Vec<TrackDto>> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        let files = collect_audio_files_from_paths(&paths);
        if files.is_empty() {
            return Ok(Vec::new());
        }
        let folder_cache = Mutex::new(HashMap::new());
        let mut inserts = Vec::new();
        let mut ordered_paths = Vec::new();
        for p in &files {
            if let Ok(ins) = scan_single_file(p, &c.art_cache_dir, &folder_cache) {
                ordered_paths.push(ins.path.clone());
                inserts.push(ins);
            }
        }
        if !inserts.is_empty() {
            c.db.upsert_scanned_batch(&inserts)?;
        }
        let mut tracks = Vec::with_capacity(ordered_paths.len());
        for p in ordered_paths {
            if let Ok(Some(t)) = c.db.with_conn(|conn| {
                use rusqlite::OptionalExtension;
                conn.query_row("SELECT * FROM tracks WHERE path = ?1", [&p], Db::map_track_row)
                    .optional()
            }) {
                tracks.push(t);
            }
        }
        Ok(tracks)
    })
    .await
}

#[napi]
pub async fn find_missing_and_duplicate_tracks() -> Result<LibraryMaintenanceDto> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        let all = c.db.get_all_tracks()?;
        let mut missing_tracks = Vec::new();
        let mut by_key: HashMap<(String, String, i64), Vec<TrackDto>> = HashMap::new();

        for t in all {
            if !Path::new(&t.path).is_file() {
                missing_tracks.push(t.clone());
            }
            let key = (
                t.title.trim().to_ascii_lowercase(),
                t.artist.trim().to_ascii_lowercase(),
                t.duration_ms / 2000,
            );
            by_key.entry(key).or_default().push(t);
        }

        let mut duplicate_groups: Vec<DuplicateGroupDto> = by_key
            .into_values()
            .filter(|group| group.len() > 1)
            .map(|group| DuplicateGroupDto {
                title: group[0].title.clone(),
                artist: group[0].artist.clone(),
                duration_ms: group[0].duration_ms,
                tracks: group,
            })
            .collect();
        duplicate_groups.sort_by(|a, b| a.title.cmp(&b.title));

        Ok(LibraryMaintenanceDto {
            missing_tracks,
            duplicate_groups,
        })
    })
    .await
}

#[napi]
pub async fn get_listening_stats() -> Result<ListeningStatsDto> {
    let c = core()?;
    tokio_spawn_blocking(move || c.db.get_listening_stats()).await
}

// Playback & DSP
#[napi]
pub async fn play_track(track_id: i64, prefer_album: Option<bool>) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        let track = c
            .db
            .get_track_by_id(track_id)?
            .ok_or_else(|| "Track not found".to_string())?;
        let sc_db = sound_check_gain_for_track(&track, prefer_album.unwrap_or(false));
        c.engine.play_track(track.id, &track.path, sc_db)
    })
    .await
}

#[napi]
pub async fn set_next_track(track_id: Option<i64>, prefer_album: Option<bool>) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        if let Some(tid) = track_id {
            if let Some(track) = c.db.get_track_by_id(tid)? {
                let sc_db = sound_check_gain_for_track(&track, prefer_album.unwrap_or(false));
                c.engine.set_next_track(Some(PreloadedNext {
                    track_id: track.id,
                    path: track.path,
                    sound_check_db: sc_db,
                }));
                return Ok(());
            }
        }
        c.engine.set_next_track(None);
        Ok(())
    })
    .await
}

#[napi]
pub async fn set_next_stream(virtual_id: Option<i64>, stream_url: Option<String>) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        if let (Some(tid), Some(url)) = (virtual_id, stream_url) {
            c.engine.set_next_track(Some(PreloadedNext {
                track_id: tid,
                path: url,
                sound_check_db: 0.0,
            }));
        } else {
            c.engine.set_next_track(None);
        }
        Ok(())
    })
    .await
}

#[napi]
pub async fn pause_playback() -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.pause()).await
}

#[napi]
pub async fn resume_playback() -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.resume()).await
}

#[napi]
pub async fn toggle_pause() -> Result<bool> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.toggle_pause()).await
}

#[napi]
pub async fn stop_playback() -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.stop()).await
}

#[napi]
pub async fn seek_playback(seconds: f64) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.seek(seconds)).await
}

#[napi]
pub async fn set_volume(volume_0_100: f64, muted: bool) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.set_volume(volume_0_100, muted)).await
}

#[napi]
pub async fn set_crossfade(seconds: f64) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || {
        c.engine.set_crossfade(seconds);
        Ok(())
    })
    .await
}

#[napi]
pub async fn set_equalizer(enabled: bool, preamp_db: f64, bands: Vec<f64>) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.set_eq(enabled, preamp_db, &bands)).await
}

#[napi]
pub async fn set_sound_check(enabled: bool) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.set_sound_check(enabled)).await
}

#[napi]
pub async fn set_playback_speed(speed: f64) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.set_playback_speed(speed)).await
}

#[napi]
pub async fn set_dsp_options(mono: bool, balance: f64) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.set_dsp_options(mono, balance)).await
}

#[napi]
pub fn get_eq_presets() -> Result<Vec<EqPresetDto>> {
    core()?.db.get_eq_presets().map_err(to_napi_err)
}

#[napi]
pub fn save_eq_preset(name: String, preamp_db: f64, bands: Vec<f64>) -> Result<i64> {
    core()?
        .db
        .save_eq_preset(&name, preamp_db, &bands)
        .map_err(to_napi_err)
}

#[napi]
pub fn delete_eq_preset(id: i64) -> Result<()> {
    core()?.db.delete_eq_preset(id).map_err(to_napi_err)
}

#[napi]
pub async fn get_audio_devices() -> Result<Vec<AudioDeviceDto>> {
    let c = core()?;
    tokio_spawn_blocking(move || Ok(c.engine.get_audio_devices())).await
}

#[napi]
pub async fn set_audio_device(device_name: String) -> Result<()> {
    let c = core()?;
    tokio_spawn_blocking(move || c.engine.set_audio_device(&device_name)).await
}

#[napi]
pub async fn get_playback_state() -> Result<PlaybackStateDto> {
    let c = core()?;
    tokio_spawn_blocking(move || Ok(c.engine.get_state())).await
}

// Settings & MPRIS
#[napi]
pub fn get_setting(key: String) -> Result<Option<String>> {
    core()?.db.get_setting(&key).map_err(to_napi_err)
}

#[napi]
pub fn set_setting(key: String, value_json: String) -> Result<()> {
    core()?
        .db
        .set_setting(&key, &value_json)
        .map_err(to_napi_err)
}

#[napi]
pub fn update_mpris_state(
    playback_status: String,
    loop_status: String,
    shuffle: bool,
    volume_0_100: f64,
    position_sec: f64,
    track_id: Option<i64>,
) -> Result<()> {
    let c = core()?;
    let track = track_id.and_then(|id| c.db.get_track_by_id(id).ok().flatten());
    let (tid, title, artist, album, art_file_url, duration_us) = if let Some(t) = track {
        let art_url = if !t.art_hash.is_empty() {
            let thumb_file = c.art_cache_dir.join(format!("{}_thumb.jpg", t.art_hash));
            let full_file = c.art_cache_dir.join(format!("{}.jpg", t.art_hash));
            if thumb_file.exists() {
                path_to_file_url(&thumb_file)
            } else if full_file.exists() {
                path_to_file_url(&full_file)
            } else {
                String::new()
            }
        } else {
            String::new()
        };
        (
            t.id,
            t.title,
            t.artist,
            t.album,
            art_url,
            t.duration_ms * 1000,
        )
    } else {
        (0, String::new(), String::new(), String::new(), String::new(), 0)
    };

    c.mpris.update(MprisSnapshot {
        playback_status,
        loop_status,
        shuffle,
        volume: (volume_0_100 / 100.0).clamp(0.0, 1.0),
        position_us: (position_sec * 1_000_000.0) as i64,
        track_id: tid,
        title,
        artist,
        album,
        art_file_url,
        duration_us,
    });
    Ok(())
}

#[napi]
pub fn update_mpris_stream_state(
    playback_status: String,
    loop_status: String,
    shuffle: bool,
    volume_0_100: f64,
    position_sec: f64,
    track_id: i64,
    title: String,
    artist: String,
    album: String,
    art_url: String,
    duration_ms: i64,
) -> Result<()> {
    let c = core()?;
    c.mpris.update(MprisSnapshot {
        playback_status,
        loop_status,
        shuffle,
        volume: (volume_0_100 / 100.0).clamp(0.0, 1.0),
        position_us: (position_sec * 1_000_000.0) as i64,
        track_id: track_id.abs(),
        title,
        artist,
        album,
        art_file_url: art_url,
        duration_us: duration_ms * 1000,
    });
    Ok(())
}
