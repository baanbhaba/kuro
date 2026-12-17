PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA temp_store = MEMORY;

CREATE TABLE IF NOT EXISTS libraries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    folder_path TEXT NOT NULL UNIQUE,
    last_scan_at INTEGER DEFAULT 0,
    watch_enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL UNIQUE,
    mtime_ns INTEGER NOT NULL DEFAULT 0,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    sort_title TEXT NOT NULL DEFAULT '',
    artist TEXT NOT NULL DEFAULT 'Unknown Artist',
    sort_artist TEXT NOT NULL DEFAULT '',
    album_artist TEXT NOT NULL DEFAULT '',
    sort_album_artist TEXT NOT NULL DEFAULT '',
    album TEXT NOT NULL DEFAULT 'Unknown Album',
    sort_album TEXT NOT NULL DEFAULT '',
    genre TEXT NOT NULL DEFAULT '',
    composer TEXT NOT NULL DEFAULT '',
    grouping TEXT NOT NULL DEFAULT '',
    year INTEGER DEFAULT 0,
    track_number INTEGER DEFAULT 0,
    track_total INTEGER DEFAULT 0,
    disc_number INTEGER DEFAULT 1,
    disc_total INTEGER DEFAULT 1,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    bitrate_kbps INTEGER NOT NULL DEFAULT 0,
    sample_rate INTEGER NOT NULL DEFAULT 0,
    bit_depth INTEGER NOT NULL DEFAULT 0,
    codec TEXT NOT NULL DEFAULT '',
    lossless INTEGER NOT NULL DEFAULT 0,
    bpm INTEGER DEFAULT 0,
    comment TEXT NOT NULL DEFAULT '',
    compilation INTEGER NOT NULL DEFAULT 0,
    rating INTEGER NOT NULL DEFAULT 0,
    loved INTEGER NOT NULL DEFAULT 0,
    play_count INTEGER NOT NULL DEFAULT 0,
    skip_count INTEGER NOT NULL DEFAULT 0,
    last_played_at INTEGER DEFAULT 0,
    date_added INTEGER NOT NULL DEFAULT 0,
    replaygain_track_db REAL,
    replaygain_album_db REAL,
    r128_integrated_lufs REAL,
    lyrics_plain TEXT NOT NULL DEFAULT '',
    lyrics_synced_lrc TEXT NOT NULL DEFAULT '',
    art_hash TEXT NOT NULL DEFAULT '',
    dominant_colors_json TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist);
CREATE INDEX IF NOT EXISTS idx_tracks_album_artist ON tracks(album_artist);
CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album);
CREATE INDEX IF NOT EXISTS idx_tracks_genre ON tracks(genre);
CREATE INDEX IF NOT EXISTS idx_tracks_composer ON tracks(composer);
CREATE INDEX IF NOT EXISTS idx_tracks_date_added ON tracks(date_added DESC);
CREATE INDEX IF NOT EXISTS idx_tracks_loved ON tracks(loved);
CREATE INDEX IF NOT EXISTS idx_tracks_art_hash ON tracks(art_hash);
CREATE INDEX IF NOT EXISTS idx_tracks_play_count ON tracks(play_count DESC);
CREATE INDEX IF NOT EXISTS idx_tracks_last_played ON tracks(last_played_at DESC);
CREATE INDEX IF NOT EXISTS idx_tracks_artist_lower ON tracks(LOWER(artist));
CREATE INDEX IF NOT EXISTS idx_tracks_album_lower ON tracks(LOWER(album));
CREATE INDEX IF NOT EXISTS idx_tracks_genre_lower ON tracks(LOWER(genre));

CREATE TABLE IF NOT EXISTS playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'manual',
    parent_id INTEGER REFERENCES playlists(id) ON DELETE CASCADE,
    smart_rules_json TEXT NOT NULL DEFAULT '',
    art_hash TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    added_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playlist_items_pid ON playlist_items(playlist_id, position);
CREATE INDEX IF NOT EXISTS idx_playlist_items_tid ON playlist_items(track_id);

CREATE TABLE IF NOT EXISTS play_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    played_at INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_play_history_played_at ON play_history(played_at DESC);
CREATE INDEX IF NOT EXISTS idx_play_history_tid ON play_history(track_id);

CREATE TABLE IF NOT EXISTS eq_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    preamp_db REAL NOT NULL DEFAULT 0.0,
    bands_json TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
);
