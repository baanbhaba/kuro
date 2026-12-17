use crate::library::smart_playlists::{compile_smart_rules, SmartPlaylistRules};
use crate::types::{
    AlbumDto, ArtistDetailDto, ArtistDto, EqPresetDto, GenreDto, HomeDataDto, LibraryFolderDto,
    PlaylistDto, RadioMixDto, TrackDto, TrackMetadataUpdateDto,
};
use parking_lot::Mutex;
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::collections::{HashMap, VecDeque};
use std::path::Path;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

const SCHEMA_SQL: &str = include_str!("schema.sql");

fn escape_like(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

pub fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
}

impl Db {
    pub fn open(db_path: &Path) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
        conn.busy_timeout(std::time::Duration::from_millis(5000))
            .map_err(|e| e.to_string())?;
        conn.execute_batch(SCHEMA_SQL).map_err(|e| e.to_string())?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.seed_defaults()?;
        Ok(db)
    }

    #[allow(dead_code)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        conn.execute_batch(SCHEMA_SQL).map_err(|e| e.to_string())?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.seed_defaults()?;
        Ok(db)
    }

    fn seed_defaults(&self) -> Result<(), String> {
        let presets: &[(&str, f64, [f64; 10])] = &[
            ("Flat", 0.0, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
            ("Acoustic", 0.0, [5.0, 4.5, 3.5, 1.0, 2.0, 1.5, 3.0, 4.0, 3.5, 2.5]),
            ("Bass Booster", 0.0, [6.0, 5.0, 4.0, 2.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
            ("Bass Reducer", 0.0, [-6.0, -5.0, -4.0, -2.5, -1.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
            ("Classical", 0.0, [4.5, 3.5, 2.5, 1.5, -1.5, -1.5, 0.0, 2.0, 3.0, 4.0]),
            ("Dance", 0.0, [4.0, 6.5, 4.5, 0.0, 1.5, 3.0, 4.5, 4.0, 3.5, 0.0]),
            ("Deep", 0.0, [4.5, 3.5, 1.5, 1.0, 2.5, 2.0, 1.0, -2.0, -3.5, -4.5]),
            ("Electronic", 0.0, [4.5, 4.0, 1.0, 0.0, -2.0, 2.0, 1.0, 1.5, 4.0, 4.5]),
            ("Hip-Hop", 0.0, [5.0, 4.5, 1.5, 3.0, -1.5, -1.0, 1.5, -1.0, 2.0, 3.0]),
            ("Jazz", 0.0, [4.0, 3.0, 1.0, 2.0, -1.5, -1.5, 0.0, 1.5, 3.0, 4.0]),
            ("Latin", 0.0, [4.5, 3.0, 0.0, 0.0, -1.5, -1.5, -1.5, 0.0, 3.0, 4.5]),
            ("Loudness", 0.0, [6.0, 4.0, 0.0, 0.0, -2.0, 0.0, -1.0, -4.0, 5.0, 1.0]),
            ("Lounge", 0.0, [-3.0, -1.5, -0.5, 1.5, 4.0, 3.0, 0.0, -1.5, 2.0, 1.0]),
            ("Piano", 0.0, [3.0, 2.0, 0.0, 2.5, 3.0, 1.5, 3.5, 4.5, 3.0, 3.5]),
            ("Pop", 0.0, [-1.5, -1.0, 0.0, 2.0, 4.0, 4.0, 2.0, 0.0, -1.5, -2.0]),
            ("R&B", 0.0, [3.0, 7.0, 6.0, 1.5, -2.5, -1.5, 2.5, 3.0, 3.0, 4.0]),
            ("Rock", 0.0, [5.0, 4.0, 3.0, 1.5, -0.5, -1.5, 0.5, 2.5, 3.5, 4.5]),
            ("Small Speakers", 0.0, [5.5, 4.5, 3.5, 2.0, 1.0, 0.0, -1.5, -2.5, -3.5, -4.5]),
            ("Spoken Word", 0.0, [-3.5, -0.5, 0.0, 1.0, 3.5, 5.0, 5.0, 4.0, 2.0, 0.0]),
            ("Treble Booster", 0.0, [0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 2.5, 4.0, 5.0, 6.0]),
            ("Treble Reducer", 0.0, [0.0, 0.0, 0.0, 0.0, 0.0, -1.0, -2.5, -4.0, -5.0, -6.0]),
            ("Vocal Booster", 0.0, [-1.5, -3.0, -3.0, 1.5, 3.5, 3.5, 3.0, 1.5, 0.0, -1.5]),
        ];

        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "INSERT OR IGNORE INTO eq_presets (name, preamp_db, bands_json, is_builtin)
                 VALUES (?1, ?2, ?3, 1)",
            )
            .map_err(|e| e.to_string())?;
        for (name, preamp, bands) in presets {
            let bands_json = serde_json::to_string(bands).unwrap_or_else(|_| "[]".into());
            stmt.execute(params![name, preamp, bands_json])
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn with_conn<F, T>(&self, f: F) -> Result<T, String>
    where
        F: FnOnce(&Connection) -> Result<T, rusqlite::Error>,
    {
        let conn = self.conn.lock();
        f(&conn).map_err(|e| e.to_string())
    }

    pub fn map_track_row(row: &Row<'_>) -> Result<TrackDto, rusqlite::Error> {
        let colors_json: String = row.get("dominant_colors_json")?;
        let dominant_colors: Vec<String> = serde_json::from_str(&colors_json).unwrap_or_default();
        Ok(TrackDto {
            id: row.get("id")?,
            path: row.get("path")?,
            title: row.get("title")?,
            sort_title: row.get("sort_title")?,
            artist: row.get("artist")?,
            sort_artist: row.get("sort_artist")?,
            album_artist: row.get("album_artist")?,
            sort_album_artist: row.get("sort_album_artist")?,
            album: row.get("album")?,
            sort_album: row.get("sort_album")?,
            genre: row.get("genre")?,
            composer: row.get("composer")?,
            grouping: row.get("grouping")?,
            year: row.get("year")?,
            track_number: row.get("track_number")?,
            track_total: row.get("track_total")?,
            disc_number: row.get("disc_number")?,
            disc_total: row.get("disc_total")?,
            duration_ms: row.get("duration_ms")?,
            bitrate_kbps: row.get("bitrate_kbps")?,
            sample_rate: row.get("sample_rate")?,
            bit_depth: row.get("bit_depth")?,
            codec: row.get("codec")?,
            lossless: row.get::<_, i64>("lossless")? != 0,
            bpm: row.get("bpm")?,
            comment: row.get("comment")?,
            compilation: row.get::<_, i64>("compilation")? != 0,
            rating: row.get("rating")?,
            loved: row.get::<_, i64>("loved")? != 0,
            play_count: row.get("play_count")?,
            skip_count: row.get("skip_count")?,
            last_played_at: row.get("last_played_at")?,
            date_added: row.get("date_added")?,
            replaygain_track_db: row.get("replaygain_track_db")?,
            replaygain_album_db: row.get("replaygain_album_db")?,
            r128_integrated_lufs: row.get("r128_integrated_lufs")?,
            lyrics_plain: row.get("lyrics_plain")?,
            lyrics_synced_lrc: row.get("lyrics_synced_lrc")?,
            art_hash: row.get("art_hash")?,
            dominant_colors,
        })
    }

    pub fn get_all_tracks(&self) -> Result<Vec<TrackDto>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT * FROM tracks ORDER BY LOWER(artist) ASC, LOWER(album) ASC, disc_number ASC, track_number ASC, LOWER(title) ASC",
            )?;
            let rows = stmt.query_map([], Self::map_track_row)?;
            rows.collect()
        })
    }

    pub fn get_track_by_id(&self, id: i64) -> Result<Option<TrackDto>, String> {
        self.with_conn(|conn| {
            conn.query_row("SELECT * FROM tracks WHERE id = ?1", [id], Self::map_track_row)
                .optional()
        })
    }

    pub fn search_tracks(&self, query: &str, limit: i64) -> Result<Vec<TrackDto>, String> {
        let pattern = format!("%{}%", escape_like(query.trim()));
        let clamped_limit = limit.clamp(1, 10_000);
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT * FROM tracks
                 WHERE title LIKE ?1 ESCAPE '\\'
                    OR artist LIKE ?1 ESCAPE '\\'
                    OR album_artist LIKE ?1 ESCAPE '\\'
                    OR album LIKE ?1 ESCAPE '\\'
                    OR genre LIKE ?1 ESCAPE '\\'
                    OR composer LIKE ?1 ESCAPE '\\'
                 ORDER BY play_count DESC, LOWER(title) ASC
                 LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![pattern, clamped_limit], Self::map_track_row)?;
            rows.collect()
        })
    }

    pub fn get_albums(&self, only_compilations: bool, limit: Option<i64>) -> Result<Vec<AlbumDto>, String> {
        let where_clause = if only_compilations {
            "WHERE compilation = 1"
        } else {
            ""
        };
        let limit_clause = limit
            .map(|l| format!("LIMIT {}", l.clamp(1, 10_000)))
            .unwrap_or_default();

        self.with_conn(|conn| {
            let sql = format!(
                "SELECT
                    album,
                    COALESCE(NULLIF(album_artist, ''), artist) AS effective_artist,
                    MAX(year) AS year,
                    MAX(genre) AS genre,
                    COUNT(*) AS track_count,
                    SUM(duration_ms) AS total_duration_ms,
                    MAX(lossless) AS lossless,
                    MAX(CASE WHEN lossless = 1 AND (sample_rate > 48000 OR bit_depth > 16) THEN 1 ELSE 0 END) AS hi_res,
                    MAX(compilation) AS compilation,
                    MAX(date_added) AS date_added,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 {where_clause}
                 GROUP BY LOWER(album), LOWER(COALESCE(NULLIF(album_artist, ''), artist))
                 ORDER BY LOWER(album) ASC
                 {limit_clause}"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map([], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(AlbumDto {
                    album: row.get("album")?,
                    album_artist: row.get("effective_artist")?,
                    year: row.get("year")?,
                    genre: row.get("genre")?,
                    track_count: row.get("track_count")?,
                    total_duration_ms: row.get("total_duration_ms")?,
                    lossless: row.get::<_, i64>("lossless")? != 0,
                    hi_res: row.get::<_, i64>("hi_res")? != 0,
                    compilation: row.get::<_, i64>("compilation")? != 0,
                    date_added: row.get("date_added")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect()
        })
    }

    pub fn get_recently_added_albums(&self, limit: i64) -> Result<Vec<AlbumDto>, String> {
        let clamped_limit = limit.clamp(1, 10_000);
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    album,
                    COALESCE(NULLIF(album_artist, ''), artist) AS effective_artist,
                    MAX(year) AS year,
                    MAX(genre) AS genre,
                    COUNT(*) AS track_count,
                    SUM(duration_ms) AS total_duration_ms,
                    MAX(lossless) AS lossless,
                    MAX(CASE WHEN lossless = 1 AND (sample_rate > 48000 OR bit_depth > 16) THEN 1 ELSE 0 END) AS hi_res,
                    MAX(compilation) AS compilation,
                    MAX(date_added) AS date_added,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 GROUP BY LOWER(album), LOWER(COALESCE(NULLIF(album_artist, ''), artist))
                 ORDER BY date_added DESC
                 LIMIT ?1",
            )?;
            let rows = stmt.query_map([clamped_limit], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(AlbumDto {
                    album: row.get("album")?,
                    album_artist: row.get("effective_artist")?,
                    year: row.get("year")?,
                    genre: row.get("genre")?,
                    track_count: row.get("track_count")?,
                    total_duration_ms: row.get("total_duration_ms")?,
                    lossless: row.get::<_, i64>("lossless")? != 0,
                    hi_res: row.get::<_, i64>("hi_res")? != 0,
                    compilation: row.get::<_, i64>("compilation")? != 0,
                    date_added: row.get("date_added")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect()
        })
    }

    pub fn get_album_tracks(&self, album: &str, album_artist: &str) -> Result<Vec<TrackDto>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT * FROM tracks
                 WHERE LOWER(album) = LOWER(?1)
                   AND (LOWER(COALESCE(NULLIF(album_artist, ''), artist)) = LOWER(?2) OR ?2 = '')
                 ORDER BY disc_number ASC, track_number ASC, LOWER(title) ASC",
            )?;
            let rows = stmt.query_map(params![album, album_artist], Self::map_track_row)?;
            rows.collect()
        })
    }

    pub fn get_artists(&self) -> Result<Vec<ArtistDto>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    COALESCE(NULLIF(album_artist, ''), artist) AS artist_name,
                    COUNT(DISTINCT LOWER(album)) AS album_count,
                    COUNT(*) AS track_count,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 GROUP BY LOWER(COALESCE(NULLIF(album_artist, ''), artist))
                 ORDER BY LOWER(artist_name) ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(ArtistDto {
                    artist: row.get("artist_name")?,
                    album_count: row.get("album_count")?,
                    track_count: row.get("track_count")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect()
        })
    }

    pub fn get_artist_detail(&self, artist: &str) -> Result<ArtistDetailDto, String> {
        let top_songs = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT * FROM tracks
                 WHERE LOWER(artist) = LOWER(?1) OR LOWER(album_artist) = LOWER(?1)
                 ORDER BY play_count DESC, loved DESC, rating DESC, track_number ASC
                 LIMIT 20",
            )?;
            let rows = stmt.query_map([artist], Self::map_track_row)?;
            rows.collect::<Result<Vec<_>, _>>()
        })?;

        let albums = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    album,
                    COALESCE(NULLIF(album_artist, ''), artist) AS effective_artist,
                    MAX(year) AS year,
                    MAX(genre) AS genre,
                    COUNT(*) AS track_count,
                    SUM(duration_ms) AS total_duration_ms,
                    MAX(lossless) AS lossless,
                    MAX(CASE WHEN lossless = 1 AND (sample_rate > 48000 OR bit_depth > 16) THEN 1 ELSE 0 END) AS hi_res,
                    MAX(compilation) AS compilation,
                    MAX(date_added) AS date_added,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 WHERE LOWER(COALESCE(NULLIF(album_artist, ''), artist)) = LOWER(?1)
                 GROUP BY LOWER(album)
                 ORDER BY year DESC, LOWER(album) ASC",
            )?;
            let rows = stmt.query_map([artist], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(AlbumDto {
                    album: row.get("album")?,
                    album_artist: row.get("effective_artist")?,
                    year: row.get("year")?,
                    genre: row.get("genre")?,
                    track_count: row.get("track_count")?,
                    total_duration_ms: row.get("total_duration_ms")?,
                    lossless: row.get::<_, i64>("lossless")? != 0,
                    hi_res: row.get::<_, i64>("hi_res")? != 0,
                    compilation: row.get::<_, i64>("compilation")? != 0,
                    date_added: row.get("date_added")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })?;

        let appears_on = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    album,
                    COALESCE(NULLIF(album_artist, ''), artist) AS effective_artist,
                    MAX(year) AS year,
                    MAX(genre) AS genre,
                    COUNT(*) AS track_count,
                    SUM(duration_ms) AS total_duration_ms,
                    MAX(lossless) AS lossless,
                    MAX(CASE WHEN lossless = 1 AND (sample_rate > 48000 OR bit_depth > 16) THEN 1 ELSE 0 END) AS hi_res,
                    MAX(compilation) AS compilation,
                    MAX(date_added) AS date_added,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 WHERE LOWER(artist) = LOWER(?1)
                   AND LOWER(COALESCE(NULLIF(album_artist, ''), artist)) != LOWER(?1)
                 GROUP BY LOWER(album), LOWER(COALESCE(NULLIF(album_artist, ''), artist))
                 ORDER BY year DESC",
            )?;
            let rows = stmt.query_map([artist], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(AlbumDto {
                    album: row.get("album")?,
                    album_artist: row.get("effective_artist")?,
                    year: row.get("year")?,
                    genre: row.get("genre")?,
                    track_count: row.get("track_count")?,
                    total_duration_ms: row.get("total_duration_ms")?,
                    lossless: row.get::<_, i64>("lossless")? != 0,
                    hi_res: row.get::<_, i64>("hi_res")? != 0,
                    compilation: row.get::<_, i64>("compilation")? != 0,
                    date_added: row.get("date_added")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })?;

        let art_hash = albums
            .iter()
            .find(|a| !a.art_hash.is_empty())
            .map(|a| a.art_hash.clone())
            .or_else(|| {
                top_songs
                    .iter()
                    .find(|t| !t.art_hash.is_empty())
                    .map(|t| t.art_hash.clone())
            })
            .unwrap_or_default();

        let dominant_colors = albums
            .first()
            .map(|a| a.dominant_colors.clone())
            .unwrap_or_default();

        Ok(ArtistDetailDto {
            artist: artist.to_string(),
            art_hash,
            dominant_colors,
            top_songs,
            albums,
            appears_on,
        })
    }

    pub fn get_genres(&self) -> Result<Vec<GenreDto>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    CASE WHEN TRIM(genre) = '' THEN 'Unknown Genre' ELSE genre END AS genre_name,
                    COUNT(*) AS track_count,
                    COUNT(DISTINCT LOWER(album)) AS album_count,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 GROUP BY LOWER(CASE WHEN TRIM(genre) = '' THEN 'Unknown Genre' ELSE genre END)
                 ORDER BY LOWER(genre_name) ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(GenreDto {
                    genre: row.get("genre_name")?,
                    track_count: row.get("track_count")?,
                    album_count: row.get("album_count")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect()
        })
    }

    pub fn get_composers(&self) -> Result<Vec<ArtistDto>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    composer,
                    COUNT(DISTINCT LOWER(album)) AS album_count,
                    COUNT(*) AS track_count,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 WHERE TRIM(composer) != ''
                 GROUP BY LOWER(composer)
                 ORDER BY LOWER(composer) ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(ArtistDto {
                    artist: row.get("composer")?,
                    album_count: row.get("album_count")?,
                    track_count: row.get("track_count")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect()
        })
    }

    pub fn get_home_data(&self) -> Result<HomeDataDto, String> {
        let recently_played = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT * FROM tracks WHERE last_played_at > 0 ORDER BY last_played_at DESC LIMIT 20",
            )?;
            let rows = stmt.query_map([], Self::map_track_row)?;
            rows.collect::<Result<Vec<_>, _>>()
        })?;

        let heavy_rotation = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    album,
                    COALESCE(NULLIF(album_artist, ''), artist) AS effective_artist,
                    MAX(year) AS year,
                    MAX(genre) AS genre,
                    COUNT(*) AS track_count,
                    SUM(duration_ms) AS total_duration_ms,
                    MAX(lossless) AS lossless,
                    MAX(CASE WHEN lossless = 1 AND (sample_rate > 48000 OR bit_depth > 16) THEN 1 ELSE 0 END) AS hi_res,
                    MAX(compilation) AS compilation,
                    MAX(date_added) AS date_added,
                    MAX(art_hash) AS art_hash,
                    COALESCE(MAX(NULLIF(dominant_colors_json, '[]')), '[]') AS dominant_colors_json
                 FROM tracks
                 GROUP BY LOWER(album), LOWER(COALESCE(NULLIF(album_artist, ''), artist))
                 ORDER BY SUM(play_count) DESC, MAX(loved) DESC, MAX(date_added) DESC
                 LIMIT 12",
            )?;
            let rows = stmt.query_map([], |row| {
                let colors_json: String = row.get("dominant_colors_json")?;
                let dominant_colors: Vec<String> =
                    serde_json::from_str(&colors_json).unwrap_or_default();
                Ok(AlbumDto {
                    album: row.get("album")?,
                    album_artist: row.get("effective_artist")?,
                    year: row.get("year")?,
                    genre: row.get("genre")?,
                    track_count: row.get("track_count")?,
                    total_duration_ms: row.get("total_duration_ms")?,
                    lossless: row.get::<_, i64>("lossless")? != 0,
                    hi_res: row.get::<_, i64>("hi_res")? != 0,
                    compilation: row.get::<_, i64>("compilation")? != 0,
                    date_added: row.get("date_added")?,
                    art_hash: row.get("art_hash")?,
                    dominant_colors,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })?;

        let recently_added = self.get_recently_added_albums(12)?;

        let favorite_tracks = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT * FROM tracks WHERE loved = 1 ORDER BY play_count DESC, date_added DESC LIMIT 20",
            )?;
            let rows = stmt.query_map([], Self::map_track_row)?;
            rows.collect::<Result<Vec<_>, _>>()
        })?;

        let genres = self.get_genres()?;
        let artists = self.get_artists()?;
        let mut station_mixes = vec![RadioMixDto {
            id: "station-personal".into(),
            title: "My Personal Station".into(),
            subtitle: "Infinite mix from your favorites & library".into(),
            seed_type: "personal".into(),
            seed_value: String::new(),
            art_hash: heavy_rotation.first().map(|a| a.art_hash.clone()).unwrap_or_default(),
            dominant_colors: heavy_rotation
                .first()
                .map(|a| a.dominant_colors.clone())
                .unwrap_or_default(),
        }];

        for g in genres.iter().take(4) {
            if g.genre != "Unknown Genre" {
                station_mixes.push(RadioMixDto {
                    id: format!("station-genre-{}", g.genre),
                    title: format!("{} Radio", g.genre),
                    subtitle: format!("{} tracks in your library", g.track_count),
                    seed_type: "genre".into(),
                    seed_value: g.genre.clone(),
                    art_hash: g.art_hash.clone(),
                    dominant_colors: g.dominant_colors.clone(),
                });
            }
        }
        for a in artists.iter().take(4) {
            station_mixes.push(RadioMixDto {
                id: format!("station-artist-{}", a.artist),
                title: format!("{} & Similar", a.artist),
                subtitle: "Artist Radio Station".into(),
                seed_type: "artist".into(),
                seed_value: a.artist.clone(),
                art_hash: a.art_hash.clone(),
                dominant_colors: a.dominant_colors.clone(),
            });
        }

        Ok(HomeDataDto {
            recently_played,
            heavy_rotation,
            recently_added,
            station_mixes,
            favorite_tracks,
        })
    }

    pub fn get_radio_tracks(&self, seed_type: &str, seed_value: &str, limit: i64) -> Result<Vec<TrackDto>, String> {
        let clamped_limit = limit.clamp(1, 10_000);
        self.with_conn(|conn| {
            let sql = match seed_type {
                "genre" => "SELECT * FROM tracks WHERE LOWER(genre) = LOWER(?1) ORDER BY (loved * 2 + RANDOM()) DESC LIMIT ?2",
                "artist" => "SELECT * FROM tracks WHERE LOWER(artist) = LOWER(?1) OR LOWER(album_artist) = LOWER(?1) OR (TRIM(genre) != '' AND LOWER(genre) = (SELECT NULLIF(LOWER(TRIM(genre)), '') FROM tracks WHERE LOWER(artist) = LOWER(?1) AND TRIM(genre) != '' LIMIT 1)) ORDER BY CASE WHEN LOWER(artist) = LOWER(?1) THEN 0 ELSE 1 END, RANDOM() LIMIT ?2",
                "track" => "SELECT * FROM tracks WHERE (TRIM(genre) != '' AND LOWER(genre) = (SELECT NULLIF(LOWER(TRIM(genre)), '') FROM tracks WHERE id = CAST(?1 AS INTEGER) LIMIT 1)) OR LOWER(artist) = (SELECT LOWER(artist) FROM tracks WHERE id = CAST(?1 AS INTEGER) LIMIT 1) ORDER BY RANDOM() LIMIT ?2",
                _ => "SELECT * FROM tracks ORDER BY (loved * 3 + CASE WHEN play_count > 0 THEN 1 ELSE 0 END) DESC, RANDOM() LIMIT ?2",
            };
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map(params![seed_value, clamped_limit], Self::map_track_row)?;
            rows.collect()
        })
    }

    pub fn set_track_loved(&self, track_id: i64, loved: bool) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE tracks SET loved = ?1 WHERE id = ?2",
                params![if loved { 1 } else { 0 }, track_id],
            )?;
            Ok(())
        })
    }

    pub fn set_track_rating(&self, track_id: i64, rating: i32) -> Result<(), String> {
        let clamped = rating.clamp(0, 100);
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE tracks SET rating = ?1 WHERE id = ?2",
                params![clamped, track_id],
            )?;
            Ok(())
        })
    }

    pub fn record_play(&self, track_id: i64, completed: bool) -> Result<(), String> {
        let now = now_unix();
        self.with_conn(|conn| {
            if completed {
                conn.execute(
                    "UPDATE tracks SET play_count = play_count + 1, last_played_at = ?1 WHERE id = ?2",
                    params![now, track_id],
                )?;
            } else {
                conn.execute(
                    "UPDATE tracks SET skip_count = skip_count + 1 WHERE id = ?1",
                    params![track_id],
                )?;
            }
            conn.execute(
                "INSERT INTO play_history (track_id, played_at, completed) VALUES (?1, ?2, ?3)",
                params![track_id, now, if completed { 1 } else { 0 }],
            )?;
            Ok(())
        })
    }

    pub fn update_track_db_metadata(
        &self,
        track_id: i64,
        upd: &TrackMetadataUpdateDto,
        new_art_hash: Option<&str>,
        new_colors_json: Option<&str>,
        new_file_sig: Option<(i64, i64)>,
    ) -> Result<(), String> {
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        if let Some(v) = &upd.title {
            tx.execute("UPDATE tracks SET title = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.sort_title {
            tx.execute("UPDATE tracks SET sort_title = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.artist {
            tx.execute("UPDATE tracks SET artist = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.sort_artist {
            tx.execute("UPDATE tracks SET sort_artist = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.album_artist {
            tx.execute("UPDATE tracks SET album_artist = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.sort_album_artist {
            tx.execute("UPDATE tracks SET sort_album_artist = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.album {
            tx.execute("UPDATE tracks SET album = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.sort_album {
            tx.execute("UPDATE tracks SET sort_album = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.genre {
            tx.execute("UPDATE tracks SET genre = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.composer {
            tx.execute("UPDATE tracks SET composer = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.grouping {
            tx.execute("UPDATE tracks SET grouping = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.year {
            tx.execute("UPDATE tracks SET year = ?1 WHERE id = ?2", params![v.max(0), track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.track_number {
            tx.execute("UPDATE tracks SET track_number = ?1 WHERE id = ?2", params![v.max(0), track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.track_total {
            tx.execute("UPDATE tracks SET track_total = ?1 WHERE id = ?2", params![v.max(0), track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.disc_number {
            tx.execute("UPDATE tracks SET disc_number = ?1 WHERE id = ?2", params![v.max(0), track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.disc_total {
            tx.execute("UPDATE tracks SET disc_total = ?1 WHERE id = ?2", params![v.max(0), track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.bpm {
            tx.execute("UPDATE tracks SET bpm = ?1 WHERE id = ?2", params![v.max(0), track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.comment {
            tx.execute("UPDATE tracks SET comment = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.compilation {
            tx.execute("UPDATE tracks SET compilation = ?1 WHERE id = ?2", params![if v { 1 } else { 0 }, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.rating {
            tx.execute("UPDATE tracks SET rating = ?1 WHERE id = ?2", params![v.clamp(0, 100), track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = upd.loved {
            tx.execute("UPDATE tracks SET loved = ?1 WHERE id = ?2", params![if v { 1 } else { 0 }, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.lyrics_plain {
            tx.execute("UPDATE tracks SET lyrics_plain = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(v) = &upd.lyrics_synced_lrc {
            tx.execute("UPDATE tracks SET lyrics_synced_lrc = ?1 WHERE id = ?2", params![v, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(h) = new_art_hash {
            tx.execute("UPDATE tracks SET art_hash = ?1 WHERE id = ?2", params![h, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some(c) = new_colors_json {
            tx.execute("UPDATE tracks SET dominant_colors_json = ?1 WHERE id = ?2", params![c, track_id]).map_err(|e| e.to_string())?;
        }
        if let Some((mtime_ns, size_bytes)) = new_file_sig {
            tx.execute(
                "UPDATE tracks SET mtime_ns = ?1, size_bytes = ?2 WHERE id = ?3",
                params![mtime_ns, size_bytes, track_id],
            ).map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn set_track_r128(&self, track_id: i64, lufs: f64) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE tracks SET r128_integrated_lufs = ?1 WHERE id = ?2",
                params![lufs, track_id],
            )?;
            Ok(())
        })
    }

    pub fn create_playlist(
        &self,
        name: &str,
        description: &str,
        kind: &str,
        parent_id: Option<i64>,
        smart_rules_json: &str,
    ) -> Result<i64, String> {
        let now = now_unix();
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO playlists (name, description, kind, parent_id, smart_rules_json, art_hash, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, '', ?6, ?6)",
                params![name, description, kind, parent_id, smart_rules_json, now],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn update_playlist(
        &self,
        playlist_id: i64,
        name: &str,
        description: &str,
        smart_rules_json: &str,
    ) -> Result<(), String> {
        let now = now_unix();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE playlists SET name = ?1, description = ?2, smart_rules_json = ?3, updated_at = ?4 WHERE id = ?5",
                params![name, description, smart_rules_json, now, playlist_id],
            )?;
            Ok(())
        })
    }

    pub fn delete_playlist(&self, playlist_id: i64) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM playlists WHERE id = ?1", [playlist_id])?;
            Ok(())
        })
    }

    pub fn get_playlists(&self) -> Result<Vec<PlaylistDto>, String> {
        let raw = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT
                    p.id, p.name, p.description, p.kind, p.parent_id, p.smart_rules_json, p.art_hash,
                    p.created_at, p.updated_at,
                    COUNT(pi.id) AS track_count,
                    COALESCE(SUM(t.duration_ms), 0) AS total_duration_ms
                 FROM playlists p
                 LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
                 LEFT JOIN tracks t ON t.id = pi.track_id
                 GROUP BY p.id
                 ORDER BY CASE p.kind WHEN 'folder' THEN 0 ELSE 1 END, LOWER(p.name) ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(PlaylistDto {
                    id: row.get("id")?,
                    name: row.get("name")?,
                    description: row.get("description")?,
                    kind: row.get("kind")?,
                    parent_id: row.get("parent_id")?,
                    smart_rules_json: row.get("smart_rules_json")?,
                    art_hash: row.get("art_hash")?,
                    track_count: row.get("track_count")?,
                    total_duration_ms: row.get("total_duration_ms")?,
                    created_at: row.get("created_at")?,
                    updated_at: row.get("updated_at")?,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })?;

        // Populate dynamic counts & cover art for playlists without materializing full TrackDtos
        let mut out = Vec::with_capacity(raw.len());
        for mut pl in raw {
            if pl.kind == "smart" {
                if let Ok((cnt, dur, art)) = self.summarize_smart_playlist(&pl.smart_rules_json) {
                    pl.track_count = cnt;
                    pl.total_duration_ms = dur;
                    if pl.art_hash.is_empty() {
                        pl.art_hash = art;
                    }
                }
            } else if pl.kind == "manual" && pl.art_hash.is_empty() {
                if let Ok(Some(art)) = self.with_conn(|conn| {
                    conn.query_row(
                        "SELECT t.art_hash FROM playlist_items pi
                         JOIN tracks t ON t.id = pi.track_id
                         WHERE pi.playlist_id = ?1 AND t.art_hash != ''
                         ORDER BY pi.position ASC, pi.id ASC
                         LIMIT 1",
                        [pl.id],
                        |r| r.get::<_, String>(0),
                    )
                    .optional()
                }) {
                    pl.art_hash = art;
                }
            }
            out.push(pl);
        }
        Ok(out)
    }

    fn summarize_smart_playlist(&self, rules_json: &str) -> Result<(i32, i64, String), String> {
        let rules: SmartPlaylistRules =
            serde_json::from_str(rules_json).map_err(|e| format!("Invalid smart rules: {e}"))?;
        let compiled = compile_smart_rules(&rules);
        let sql = if compiled.limit_sql.is_empty() {
            format!(
                "SELECT COUNT(*), COALESCE(SUM(duration_ms), 0), COALESCE(MAX(NULLIF(art_hash, '')), '')
                 FROM tracks WHERE {}",
                compiled.where_sql
            )
        } else {
            format!(
                "SELECT COUNT(*), COALESCE(SUM(duration_ms), 0), COALESCE(MAX(NULLIF(art_hash, '')), '')
                 FROM (SELECT duration_ms, art_hash FROM tracks WHERE {} {} {})",
                compiled.where_sql, compiled.order_sql, compiled.limit_sql
            )
        };
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(&sql)?;
            let params_refs: Vec<&dyn rusqlite::ToSql> =
                compiled.params.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            stmt.query_row(params_refs.as_slice(), |r| {
                Ok((r.get::<_, i32>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?))
            })
        })
    }

    pub fn get_playlist_name(&self, playlist_id: i64) -> Result<Option<String>, String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT name FROM playlists WHERE id = ?1",
                [playlist_id],
                |r| r.get(0),
            )
            .optional()
        })
    }

    pub fn duplicate_playlist(&self, playlist_id: i64) -> Result<i64, String> {
        let now = now_unix();
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let (name, desc, kind, parent_id, rules_json): (String, String, String, Option<i64>, String) = tx
            .query_row(
                "SELECT name, description, kind, parent_id, smart_rules_json FROM playlists WHERE id = ?1",
                [playlist_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .map_err(|e| e.to_string())?;
        let copy_name = format!("{name} Copy");
        tx.execute(
            "INSERT INTO playlists (name, description, kind, parent_id, smart_rules_json, art_hash, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, '', ?6, ?6)",
            params![copy_name, desc, kind, parent_id, rules_json, now],
        )
        .map_err(|e| e.to_string())?;
        let new_id = tx.last_insert_rowid();
        if kind == "manual" {
            tx.execute(
                "INSERT INTO playlist_items (playlist_id, track_id, position, added_at)
                 SELECT ?1, track_id, position, ?2 FROM playlist_items WHERE playlist_id = ?3 ORDER BY position ASC",
                params![new_id, now, playlist_id],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(new_id)
    }

    pub fn get_all_track_path_ids(&self) -> Result<HashMap<String, i64>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare("SELECT path, id FROM tracks")?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
            let mut map = HashMap::new();
            for row in rows {
                let (p, id) = row?;
                map.insert(p, id);
            }
            Ok(map)
        })
    }

    pub fn get_listening_stats(&self) -> Result<crate::types::ListeningStatsDto, String> {
        use crate::types::{ListeningStatsDto, StatAlbumDto, StatArtistDto};
        self.with_conn(|conn| {
            let (total_tracks, lossless_tracks, total_plays, total_listening_ms): (i64, i64, i64, i64) =
                conn.query_row(
                    "SELECT
                        COUNT(*),
                        COALESCE(SUM(CASE WHEN lossless = 1 THEN 1 ELSE 0 END), 0),
                        COALESCE(SUM(play_count), 0),
                        COALESCE(SUM(play_count * duration_ms), 0)
                     FROM tracks",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )?;

            let mut top_artists_stmt = conn.prepare(
                "SELECT
                    COALESCE(NULLIF(album_artist, ''), artist) AS a_name,
                    SUM(play_count) AS plays,
                    SUM(play_count * duration_ms) AS ms,
                    COALESCE(MAX(NULLIF(art_hash, '')), '') AS art
                 FROM tracks
                 WHERE play_count > 0
                 GROUP BY LOWER(COALESCE(NULLIF(album_artist, ''), artist))
                 ORDER BY plays DESC, ms DESC
                 LIMIT 6",
            )?;
            let top_artists = top_artists_stmt
                .query_map([], |r| {
                    Ok(StatArtistDto {
                        artist: r.get(0)?,
                        play_count: r.get(1)?,
                        total_ms: r.get(2)?,
                        art_hash: r.get(3)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            let mut top_albums_stmt = conn.prepare(
                "SELECT
                    album,
                    COALESCE(NULLIF(album_artist, ''), artist) AS a_name,
                    SUM(play_count) AS plays,
                    COALESCE(MAX(NULLIF(art_hash, '')), '') AS art
                 FROM tracks
                 WHERE play_count > 0
                 GROUP BY LOWER(album), LOWER(COALESCE(NULLIF(album_artist, ''), artist))
                 ORDER BY plays DESC
                 LIMIT 6",
            )?;
            let top_albums = top_albums_stmt
                .query_map([], |r| {
                    Ok(StatAlbumDto {
                        album: r.get(0)?,
                        album_artist: r.get(1)?,
                        play_count: r.get(2)?,
                        art_hash: r.get(3)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            let mut top_tracks_stmt = conn.prepare(
                "SELECT * FROM tracks WHERE play_count > 0 ORDER BY play_count DESC, last_played_at DESC LIMIT 8",
            )?;
            let top_tracks = top_tracks_stmt
                .query_map([], Self::map_track_row)?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(ListeningStatsDto {
                total_plays,
                total_listening_ms,
                total_tracks,
                lossless_tracks,
                top_artists,
                top_albums,
                top_tracks,
            })
        })
    }

    pub fn evaluate_smart_playlist(&self, rules_json: &str) -> Result<Vec<TrackDto>, String> {
        let rules: SmartPlaylistRules =
            serde_json::from_str(rules_json).map_err(|e| format!("Invalid smart rules: {e}"))?;
        let compiled = compile_smart_rules(&rules);
        let sql = format!(
            "SELECT * FROM tracks WHERE {} {} {}",
            compiled.where_sql, compiled.order_sql, compiled.limit_sql
        );
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(&sql)?;
            let params_refs: Vec<&dyn rusqlite::ToSql> =
                compiled.params.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            let rows = stmt.query_map(params_refs.as_slice(), Self::map_track_row)?;
            rows.collect()
        })
    }

    pub fn get_playlist_tracks(&self, playlist_id: i64) -> Result<Vec<TrackDto>, String> {
        let meta: Option<(String, String)> = self.with_conn(|conn| {
            conn.query_row(
                "SELECT kind, smart_rules_json FROM playlists WHERE id = ?1",
                [playlist_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
        })?;

        match meta {
            Some((kind, rules_json)) if kind == "smart" => {
                self.evaluate_smart_playlist(&rules_json)
            }
            Some(_) => self.with_conn(|conn| {
                let mut stmt = conn.prepare(
                    "SELECT t.* FROM playlist_items pi
                     JOIN tracks t ON t.id = pi.track_id
                     WHERE pi.playlist_id = ?1
                     ORDER BY pi.position ASC, pi.id ASC",
                )?;
                let rows = stmt.query_map([playlist_id], Self::map_track_row)?;
                rows.collect()
            }),
            None => Ok(Vec::new()),
        }
    }

    pub fn add_tracks_to_playlist(&self, playlist_id: i64, track_ids: &[i64]) -> Result<(), String> {
        let now = now_unix();
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let max_pos: i64 = tx
            .query_row(
                "SELECT COALESCE(MAX(position), -1) FROM playlist_items WHERE playlist_id = ?1",
                [playlist_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?1, ?2, ?3, ?4)",
                )
                .map_err(|e| e.to_string())?;
            for (idx, tid) in track_ids.iter().enumerate() {
                stmt.execute(params![playlist_id, tid, max_pos + 1 + idx as i64, now])
                    .map_err(|e| e.to_string())?;
            }
        }
        tx.execute(
            "UPDATE playlists SET updated_at = ?1 WHERE id = ?2",
            params![now, playlist_id],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn remove_track_from_playlist(&self, playlist_id: i64, position: i64) -> Result<(), String> {
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM playlist_items WHERE playlist_id = ?1 AND position = ?2",
            params![playlist_id, position],
        )
        .map_err(|e| e.to_string())?;
        let ids: Vec<i64> = {
            let mut stmt = tx
                .prepare("SELECT id FROM playlist_items WHERE playlist_id = ?1 ORDER BY position ASC, id ASC")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([playlist_id], |r| r.get(0))
                .map_err(|e| e.to_string())?;
            rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?
        };
        {
            let mut upd = tx
                .prepare("UPDATE playlist_items SET position = ?1 WHERE id = ?2")
                .map_err(|e| e.to_string())?;
            for (i, item_id) in ids.into_iter().enumerate() {
                upd.execute(params![i as i64, item_id]).map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn reorder_playlist_tracks(&self, playlist_id: i64, ordered_track_ids: &[i64]) -> Result<(), String> {
        let now = now_unix();
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut added_map: HashMap<i64, VecDeque<i64>> = HashMap::new();
        {
            let mut q = tx
                .prepare("SELECT track_id, added_at FROM playlist_items WHERE playlist_id = ?1 ORDER BY position ASC, id ASC")
                .map_err(|e| e.to_string())?;
            let rows = q
                .query_map([playlist_id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))
                .map_err(|e| e.to_string())?;
            for row in rows {
                let (tid, added) = row.map_err(|e| e.to_string())?;
                added_map.entry(tid).or_default().push_back(added);
            }
        }
        tx.execute("DELETE FROM playlist_items WHERE playlist_id = ?1", [playlist_id])
            .map_err(|e| e.to_string())?;
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?1, ?2, ?3, ?4)",
                )
                .map_err(|e| e.to_string())?;
            for (pos, tid) in ordered_track_ids.iter().enumerate() {
                let added_at = added_map
                    .get_mut(tid)
                    .and_then(|q| q.pop_front())
                    .unwrap_or(now);
                stmt.execute(params![playlist_id, tid, pos as i64, added_at])
                    .map_err(|e| e.to_string())?;
            }
        }
        tx.execute(
            "UPDATE playlists SET updated_at = ?1 WHERE id = ?2",
            params![now, playlist_id],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn get_eq_presets(&self) -> Result<Vec<EqPresetDto>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, preamp_db, bands_json, is_builtin FROM eq_presets ORDER BY is_builtin DESC, LOWER(name) ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                let bands_json: String = row.get(3)?;
                let bands: Vec<f64> = serde_json::from_str(&bands_json).unwrap_or_else(|_| vec![0.0; 10]);
                Ok(EqPresetDto {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    preamp_db: row.get(2)?,
                    bands,
                    is_builtin: row.get::<_, i64>(4)? != 0,
                })
            })?;
            rows.collect()
        })
    }

    pub fn save_eq_preset(&self, name: &str, preamp_db: f64, bands: &[f64]) -> Result<i64, String> {
        let bands_json = serde_json::to_string(bands).map_err(|e| e.to_string())?;
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO eq_presets (name, preamp_db, bands_json, is_builtin)
                 VALUES (?1, ?2, ?3, 0)
                 ON CONFLICT(name) DO UPDATE SET preamp_db = excluded.preamp_db, bands_json = excluded.bands_json",
                params![name, preamp_db, bands_json],
            )?;
            let id: i64 = conn.query_row("SELECT id FROM eq_presets WHERE name = ?1", [name], |r| r.get(0))?;
            Ok(id)
        })
    }

    pub fn delete_eq_preset(&self, id: i64) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM eq_presets WHERE id = ?1 AND is_builtin = 0", [id])?;
            Ok(())
        })
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        self.with_conn(|conn| {
            conn.query_row("SELECT value_json FROM settings WHERE key = ?1", [key], |r| r.get(0))
                .optional()
        })
    }

    pub fn set_setting(&self, key: &str, value_json: &str) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO settings (key, value_json) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
                params![key, value_json],
            )?;
            Ok(())
        })
    }

    pub fn get_libraries(&self) -> Result<Vec<LibraryFolderDto>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, folder_path, last_scan_at, watch_enabled FROM libraries ORDER BY LOWER(folder_path) ASC",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(LibraryFolderDto {
                    id: r.get(0)?,
                    folder_path: r.get(1)?,
                    last_scan_at: r.get(2)?,
                    watch_enabled: r.get::<_, i64>(3)? != 0,
                })
            })?;
            rows.collect()
        })
    }

    pub fn add_library_folder(&self, folder_path: &str) -> Result<i64, String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO libraries (folder_path, last_scan_at, watch_enabled) VALUES (?1, 0, 1)",
                [folder_path],
            )?;
            let id: i64 = conn.query_row(
                "SELECT id FROM libraries WHERE folder_path = ?1",
                [folder_path],
                |r| r.get(0),
            )?;
            Ok(id)
        })
    }

    pub fn remove_library_folder(&self, folder_path: &str) -> Result<(), String> {
        let esc = escape_like(folder_path);
        let prefix = if folder_path.ends_with('/') {
            format!("{esc}%")
        } else {
            format!("{esc}/%")
        };
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM libraries WHERE folder_path = ?1", [folder_path])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM tracks WHERE path LIKE ?1 ESCAPE '\\'", [prefix])
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn delete_tracks(&self, track_ids: &[i64]) -> Result<(), String> {
        if track_ids.is_empty() {
            return Ok(());
        }
        self.with_conn(|conn| {
            let placeholders: Vec<String> = (1..=track_ids.len()).map(|i| format!("?{i}")).collect();
            let sql = format!("DELETE FROM tracks WHERE id IN ({})", placeholders.join(","));
            let params: Vec<&dyn rusqlite::ToSql> =
                track_ids.iter().map(|id| id as &dyn rusqlite::ToSql).collect();
            conn.execute(&sql, params.as_slice())?;
            Ok(())
        })
    }

    pub fn update_library_scan_time(&self, folder_path: &str) -> Result<(), String> {
        let now = now_unix();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE libraries SET last_scan_at = ?1 WHERE folder_path = ?2",
                params![now, folder_path],
            )?;
            Ok(())
        })
    }

    pub fn checkpoint_wal(&self) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
            Ok(())
        })
    }

    pub fn upsert_scanned_batch(&self, rows: &[ScannedTrackInsert]) -> Result<(i32, i32), String> {
        if rows.is_empty() {
            return Ok((0, 0));
        }
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut added = 0i32;
        let mut updated = 0i32;

        for row in rows {
            let existing: Option<i64> = {
                let mut sel = tx
                    .prepare_cached("SELECT id FROM tracks WHERE path = ?1")
                    .map_err(|e| e.to_string())?;
                sel.query_row([&row.path], |r| r.get(0))
                    .optional()
                    .map_err(|e| e.to_string())?
            };

            let mut ins = tx
                .prepare_cached(
                    "INSERT INTO tracks (
                    path, mtime_ns, size_bytes, title, sort_title, artist, sort_artist,
                    album_artist, sort_album_artist, album, sort_album, genre, composer, grouping,
                    year, track_number, track_total, disc_number, disc_total, duration_ms,
                    bitrate_kbps, sample_rate, bit_depth, codec, lossless, bpm, comment,
                    compilation, date_added, replaygain_track_db, replaygain_album_db,
                    lyrics_plain, lyrics_synced_lrc, art_hash, dominant_colors_json
                ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, ?6, ?7,
                    ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                    ?15, ?16, ?17, ?18, ?19, ?20,
                    ?21, ?22, ?23, ?24, ?25, ?26, ?27,
                    ?28, ?29, ?30, ?31,
                    ?32, ?33, ?34, ?35
                )
                ON CONFLICT(path) DO UPDATE SET
                    mtime_ns = excluded.mtime_ns,
                    size_bytes = excluded.size_bytes,
                    title = excluded.title,
                    sort_title = excluded.sort_title,
                    artist = excluded.artist,
                    sort_artist = excluded.sort_artist,
                    album_artist = excluded.album_artist,
                    sort_album_artist = excluded.sort_album_artist,
                    album = excluded.album,
                    sort_album = excluded.sort_album,
                    genre = excluded.genre,
                    composer = excluded.composer,
                    grouping = excluded.grouping,
                    year = excluded.year,
                    track_number = excluded.track_number,
                    track_total = excluded.track_total,
                    disc_number = excluded.disc_number,
                    disc_total = excluded.disc_total,
                    duration_ms = excluded.duration_ms,
                    bitrate_kbps = excluded.bitrate_kbps,
                    sample_rate = excluded.sample_rate,
                    bit_depth = excluded.bit_depth,
                    codec = excluded.codec,
                    lossless = excluded.lossless,
                    bpm = excluded.bpm,
                    comment = excluded.comment,
                    compilation = excluded.compilation,
                    replaygain_track_db = COALESCE(excluded.replaygain_track_db, tracks.replaygain_track_db),
                    replaygain_album_db = COALESCE(excluded.replaygain_album_db, tracks.replaygain_album_db),
                    r128_integrated_lufs = CASE WHEN excluded.mtime_ns != tracks.mtime_ns OR excluded.size_bytes != tracks.size_bytes THEN NULL ELSE tracks.r128_integrated_lufs END,
                    lyrics_plain = CASE WHEN excluded.lyrics_plain != '' THEN excluded.lyrics_plain ELSE tracks.lyrics_plain END,
                    lyrics_synced_lrc = CASE WHEN excluded.lyrics_synced_lrc != '' THEN excluded.lyrics_synced_lrc ELSE tracks.lyrics_synced_lrc END,
                    art_hash = CASE WHEN excluded.art_hash != '' THEN excluded.art_hash ELSE tracks.art_hash END,
                    dominant_colors_json = CASE WHEN excluded.dominant_colors_json != '[]' THEN excluded.dominant_colors_json ELSE tracks.dominant_colors_json END",
                )
                .map_err(|e| e.to_string())?;
            ins.execute(params![
                    row.path,
                    row.mtime_ns,
                    row.size_bytes,
                    row.title,
                    row.sort_title,
                    row.artist,
                    row.sort_artist,
                    row.album_artist,
                    row.sort_album_artist,
                    row.album,
                    row.sort_album,
                    row.genre,
                    row.composer,
                    row.grouping,
                    row.year,
                    row.track_number,
                    row.track_total,
                    row.disc_number,
                    row.disc_total,
                    row.duration_ms,
                    row.bitrate_kbps,
                    row.sample_rate,
                    row.bit_depth,
                    row.codec,
                    if row.lossless { 1i64 } else { 0i64 },
                    row.bpm,
                    row.comment,
                    if row.compilation { 1i64 } else { 0i64 },
                    row.date_added,
                    row.replaygain_track_db,
                    row.replaygain_album_db,
                    row.lyrics_plain,
                    row.lyrics_synced_lrc,
                    row.art_hash,
                    row.dominant_colors_json,
                ],
            )
            .map_err(|e| e.to_string())?;

            if existing.is_none() {
                added += 1;
            } else {
                updated += 1;
            }
        }

        tx.commit().map_err(|e| e.to_string())?;
        Ok((added, updated))
    }

    pub fn upsert_scanned_track(&self, row: &ScannedTrackInsert) -> Result<bool, String> {
        self.with_conn(|conn| {
            let existing: Option<i64> = conn
                .query_row("SELECT id FROM tracks WHERE path = ?1", [&row.path], |r| r.get(0))
                .optional()?;

            conn.execute(
                "INSERT INTO tracks (
                    path, mtime_ns, size_bytes, title, sort_title, artist, sort_artist,
                    album_artist, sort_album_artist, album, sort_album, genre, composer, grouping,
                    year, track_number, track_total, disc_number, disc_total, duration_ms,
                    bitrate_kbps, sample_rate, bit_depth, codec, lossless, bpm, comment,
                    compilation, date_added, replaygain_track_db, replaygain_album_db,
                    lyrics_plain, lyrics_synced_lrc, art_hash, dominant_colors_json
                ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, ?6, ?7,
                    ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                    ?15, ?16, ?17, ?18, ?19, ?20,
                    ?21, ?22, ?23, ?24, ?25, ?26, ?27,
                    ?28, ?29, ?30, ?31,
                    ?32, ?33, ?34, ?35
                )
                ON CONFLICT(path) DO UPDATE SET
                    mtime_ns = excluded.mtime_ns,
                    size_bytes = excluded.size_bytes,
                    title = excluded.title,
                    sort_title = excluded.sort_title,
                    artist = excluded.artist,
                    sort_artist = excluded.sort_artist,
                    album_artist = excluded.album_artist,
                    sort_album_artist = excluded.sort_album_artist,
                    album = excluded.album,
                    sort_album = excluded.sort_album,
                    genre = excluded.genre,
                    composer = excluded.composer,
                    grouping = excluded.grouping,
                    year = excluded.year,
                    track_number = excluded.track_number,
                    track_total = excluded.track_total,
                    disc_number = excluded.disc_number,
                    disc_total = excluded.disc_total,
                    duration_ms = excluded.duration_ms,
                    bitrate_kbps = excluded.bitrate_kbps,
                    sample_rate = excluded.sample_rate,
                    bit_depth = excluded.bit_depth,
                    codec = excluded.codec,
                    lossless = excluded.lossless,
                    bpm = excluded.bpm,
                    comment = excluded.comment,
                    compilation = excluded.compilation,
                    replaygain_track_db = COALESCE(excluded.replaygain_track_db, tracks.replaygain_track_db),
                    replaygain_album_db = COALESCE(excluded.replaygain_album_db, tracks.replaygain_album_db),
                    r128_integrated_lufs = CASE WHEN excluded.mtime_ns != tracks.mtime_ns OR excluded.size_bytes != tracks.size_bytes THEN NULL ELSE tracks.r128_integrated_lufs END,
                    lyrics_plain = CASE WHEN excluded.lyrics_plain != '' THEN excluded.lyrics_plain ELSE tracks.lyrics_plain END,
                    lyrics_synced_lrc = CASE WHEN excluded.lyrics_synced_lrc != '' THEN excluded.lyrics_synced_lrc ELSE tracks.lyrics_synced_lrc END,
                    art_hash = CASE WHEN excluded.art_hash != '' THEN excluded.art_hash ELSE tracks.art_hash END,
                    dominant_colors_json = CASE WHEN excluded.dominant_colors_json != '[]' THEN excluded.dominant_colors_json ELSE tracks.dominant_colors_json END",
                params![
                    row.path,
                    row.mtime_ns,
                    row.size_bytes,
                    row.title,
                    row.sort_title,
                    row.artist,
                    row.sort_artist,
                    row.album_artist,
                    row.sort_album_artist,
                    row.album,
                    row.sort_album,
                    row.genre,
                    row.composer,
                    row.grouping,
                    row.year,
                    row.track_number,
                    row.track_total,
                    row.disc_number,
                    row.disc_total,
                    row.duration_ms,
                    row.bitrate_kbps,
                    row.sample_rate,
                    row.bit_depth,
                    row.codec,
                    if row.lossless { 1i64 } else { 0i64 },
                    row.bpm,
                    row.comment,
                    if row.compilation { 1i64 } else { 0i64 },
                    row.date_added,
                    row.replaygain_track_db,
                    row.replaygain_album_db,
                    row.lyrics_plain,
                    row.lyrics_synced_lrc,
                    row.art_hash,
                    row.dominant_colors_json,
                ],
            )?;

            Ok(existing.is_none())
        })
    }

    pub fn get_existing_file_signatures(&self, folder: &str) -> Result<Vec<(i64, String, i64, i64)>, String> {
        let esc = escape_like(folder);
        let prefix = if folder.ends_with('/') {
            format!("{esc}%")
        } else {
            format!("{esc}/%")
        };
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, path, mtime_ns, size_bytes FROM tracks WHERE path LIKE ?1 ESCAPE '\\'",
            )?;
            let rows = stmt.query_map([prefix], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })?;
            rows.collect()
        })
    }

    pub fn prune_missing_in_folder(&self, ids: &[i64]) -> Result<usize, String> {
        if ids.is_empty() {
            return Ok(0);
        }
        self.delete_tracks(ids)?;
        Ok(ids.len())
    }
}

pub struct ScannedTrackInsert {
    pub path: String,
    pub mtime_ns: i64,
    pub size_bytes: i64,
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
    pub date_added: i64,
    pub replaygain_track_db: Option<f64>,
    pub replaygain_album_db: Option<f64>,
    pub lyrics_plain: String,
    pub lyrics_synced_lrc: String,
    pub art_hash: String,
    pub dominant_colors_json: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_insert(path: &str, album: &str, colors: &str) -> ScannedTrackInsert {
        ScannedTrackInsert {
            path: path.into(),
            mtime_ns: 100,
            size_bytes: 1000,
            title: path.into(),
            sort_title: String::new(),
            artist: "Artist".into(),
            sort_artist: String::new(),
            album_artist: "Artist".into(),
            sort_album_artist: String::new(),
            album: album.into(),
            sort_album: String::new(),
            genre: "Rock".into(),
            composer: String::new(),
            grouping: String::new(),
            year: 2024,
            track_number: 1,
            track_total: 2,
            disc_number: 1,
            disc_total: 1,
            duration_ms: 180_000,
            bitrate_kbps: 320,
            sample_rate: 44100,
            bit_depth: 16,
            codec: "FLAC".into(),
            lossless: true,
            bpm: 120,
            comment: String::new(),
            compilation: false,
            date_added: 1000,
            replaygain_track_db: None,
            replaygain_album_db: None,
            lyrics_plain: String::new(),
            lyrics_synced_lrc: String::new(),
            art_hash: if colors == "[]" { String::new() } else { "abc123".into() },
            dominant_colors_json: colors.into(),
        }
    }

    #[test]
    fn album_palette_ignores_empty_arrays_and_like_escapes_wildcards() {
        let db = Db::open_in_memory().unwrap();
        db.upsert_scanned_batch(&[
            test_insert("/music_a/1.flac", "Mixed Art", r##"["#112233","#445566"]"##),
            test_insert("/music_a/2.flac", "Mixed Art", "[]"),
            test_insert("/musicb/3.flac", "Other", "[]"),
        ])
        .unwrap();

        let albums = db.get_albums(false, None).unwrap();
        let mixed = albums.iter().find(|a| a.album == "Mixed Art").unwrap();
        assert_eq!(mixed.dominant_colors, vec!["#112233", "#445566"]);

        // Underscore in remove_library_folder must not match /musicb
        db.add_library_folder("/music_a").unwrap();
        db.add_library_folder("/musicb").unwrap();
        db.remove_library_folder("/music_a").unwrap();
        let remaining = db.get_all_tracks().unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].path, "/musicb/3.flac");
    }

    #[test]
    fn duplicate_playlist_and_listening_stats_work() {
        let db = Db::open_in_memory().unwrap();
        db.upsert_scanned_batch(&[
            test_insert("/m/1.flac", "Album A", "[]"),
            test_insert("/m/2.flac", "Album A", "[]"),
        ])
        .unwrap();
        let tracks = db.get_all_tracks().unwrap();
        let pid = db.create_playlist("Favorites Mix", "Desc", "manual", None, "").unwrap();
        db.add_tracks_to_playlist(pid, &[tracks[0].id, tracks[1].id]).unwrap();

        let copy_id = db.duplicate_playlist(pid).unwrap();
        let copy_tracks = db.get_playlist_tracks(copy_id).unwrap();
        assert_eq!(copy_tracks.len(), 2);
        assert_eq!(
            db.get_playlist_name(copy_id).unwrap().as_deref(),
            Some("Favorites Mix Copy")
        );

        db.record_play(tracks[0].id, true).unwrap();
        db.record_play(tracks[0].id, true).unwrap();
        let stats = db.get_listening_stats().unwrap();
        assert_eq!(stats.total_tracks, 2);
        assert_eq!(stats.total_plays, 2);
        assert_eq!(stats.lossless_tracks, 2);
        assert_eq!(stats.top_artists.len(), 1);
        assert_eq!(stats.top_artists[0].play_count, 2);
    }
}
