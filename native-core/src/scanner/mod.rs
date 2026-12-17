use crate::db::{now_unix, Db, ScannedTrackInsert};
use crate::types::ScanProgressDto;
use image::imageops::FilterType;
use image::GenericImageView;
use lofty::config::ParseOptions;
use lofty::file::FileType;
use lofty::prelude::{Accessor, AudioFile, ItemKey, TaggedFileExt};
use lofty::probe::Probe;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use parking_lot::Mutex;
use rayon::prelude::*;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
#[cfg(unix)]
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::{Duration, Instant};
use walkdir::WalkDir;

pub fn file_mtime_ns(meta: &fs::Metadata) -> i64 {
    #[cfg(unix)]
    {
        meta.mtime() * 1_000_000_000 + meta.mtime_nsec()
    }
    #[cfg(not(unix))]
    {
        meta.modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_nanos() as i64)
            .unwrap_or(0)
    }
}

const AUDIO_EXTENSIONS: &[&str] = &[
    "mp3", "flac", "m4a", "aac", "alac", "ogg", "oga", "opus", "wav", "aiff", "aif", "ape", "wv",
    "wma", "dsf", "dff", "mka", "mp4",
];

const FOLDER_COVER_NAMES: &[&str] = &[
    "cover.jpg",
    "cover.jpeg",
    "cover.png",
    "cover.webp",
    "folder.jpg",
    "folder.jpeg",
    "folder.png",
    "front.jpg",
    "front.png",
    "album.jpg",
    "album.png",
    "artwork.jpg",
    "artwork.png",
];

pub fn is_audio_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| AUDIO_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target.parent().ok_or_else(|| "Invalid art path".to_string())?;
    let file_name = target
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("art");
    let tid = format!("{:?}", std::thread::current().id())
        .replace(|c: char| !c.is_ascii_alphanumeric(), "_");
    let tmp = parent.join(format!(".{file_name}.{tid}.tmp"));
    fs::write(&tmp, bytes).map_err(|e| format!("Failed to save art temp file: {e}"))?;
    fs::rename(&tmp, target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Failed to finalize art file: {e}")
    })
}

pub fn save_artwork_bytes(bytes: &[u8], art_cache_dir: &Path) -> Result<(String, Vec<String>), String> {
    use image::codecs::jpeg::JpegEncoder;
    use once_cell::sync::OnceCell;
    use std::io::Cursor;

    static INFLIGHT: OnceCell<Mutex<HashMap<String, Vec<String>>>> = OnceCell::new();
    static HASH_LOCKS: OnceCell<Mutex<HashMap<String, Arc<Mutex<()>>>>> = OnceCell::new();
    let cache = INFLIGHT.get_or_init(|| Mutex::new(HashMap::new()));
    let locks = HASH_LOCKS.get_or_init(|| Mutex::new(HashMap::new()));

    fs::create_dir_all(art_cache_dir).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let hash = hex::encode(hasher.finalize());

    if let Some(colors) = cache.lock().get(&hash).cloned() {
        return Ok((hash, colors));
    }

    let hash_lock = {
        let mut guard = locks.lock();
        if guard.len() > 2048 {
            guard.retain(|_, v| Arc::strong_count(v) > 1);
        }
        Arc::clone(
            guard
                .entry(hash.clone())
                .or_insert_with(|| Arc::new(Mutex::new(()))),
        )
    };
    let _write_guard = hash_lock.lock();

    if let Some(colors) = cache.lock().get(&hash).cloned() {
        return Ok((hash, colors));
    }

    let full_path = art_cache_dir.join(format!("{hash}.jpg"));
    let thumb_path = art_cache_dir.join(format!("{hash}_thumb.jpg"));
    let colors_path = art_cache_dir.join(format!("{hash}.colors.json"));

    if full_path.exists() && thumb_path.exists() && colors_path.exists() {
        if let Ok(txt) = fs::read_to_string(&colors_path) {
            if let Ok(colors) = serde_json::from_str::<Vec<String>>(&txt) {
                let mut c = cache.lock();
                if c.len() > 4096 {
                    c.clear();
                }
                c.insert(hash.clone(), colors.clone());
                return Ok((hash, colors));
            }
        }
    }

    let img = image::load_from_memory(bytes).map_err(|e| format!("Invalid image: {e}"))?;
    let colors = extract_palette(&img);

    if !full_path.exists() {
        let (w, h) = img.dimensions();
        let resized = if w > 1000 || h > 1000 {
            img.resize(1000, 1000, FilterType::Triangle)
        } else {
            img.clone()
        };
        let rgb = resized.to_rgb8();
        let mut buf = Vec::new();
        let mut enc = JpegEncoder::new_with_quality(Cursor::new(&mut buf), 88);
        enc.encode_image(&rgb).map_err(|e| format!("Failed to encode art: {e}"))?;
        write_atomic(&full_path, &buf)?;
    }

    if !thumb_path.exists() {
        let thumb = img.resize_to_fill(320, 320, FilterType::Triangle).to_rgb8();
        let mut buf = Vec::new();
        let mut enc = JpegEncoder::new_with_quality(Cursor::new(&mut buf), 85);
        enc.encode_image(&thumb).map_err(|e| format!("Failed to encode thumb: {e}"))?;
        write_atomic(&thumb_path, &buf)?;
    }

    if let Ok(json) = serde_json::to_string(&colors) {
        let _ = write_atomic(&colors_path, json.as_bytes());
    }
    let mut c = cache.lock();
    if c.len() > 4096 {
        c.clear();
    }
    c.insert(hash.clone(), colors.clone());

    Ok((hash, colors))
}

pub fn extract_palette(img: &image::DynamicImage) -> Vec<String> {
    let small = img.resize_exact(24, 24, FilterType::Nearest).to_rgb8();
    let mut buckets: HashMap<(u8, u8, u8), (u64, u64, u64, u64)> = HashMap::new();

    for pixel in small.pixels() {
        let r = pixel[0];
        let g = pixel[1];
        let b = pixel[2];
        // Quantize to 5-bit buckets
        let key = (r >> 4, g >> 4, b >> 4);
        let entry = buckets.entry(key).or_insert((0, 0, 0, 0));
        entry.0 += r as u64;
        entry.1 += g as u64;
        entry.2 += b as u64;
        entry.3 += 1;
    }

    let mut ranked: Vec<_> = buckets
        .into_values()
        .map(|(sr, sg, sb, count)| {
            let r = (sr / count) as u8;
            let g = (sg / count) as u8;
            let b = (sb / count) as u8;
            let max_c = r.max(g).max(b) as f32;
            let min_c = r.min(g).min(b) as f32;
            let sat = if max_c > 0.0 {
                (max_c - min_c) / max_c
            } else {
                0.0
            };
            let lum = (0.299 * r as f32 + 0.587 * g as f32 + 0.114 * b as f32) / 255.0;
            // Prefer vibrant mid-tone colors for Apple Music dynamic tinting
            let vibrancy_score = (count as f32) * (0.4 + sat * 2.2) * (1.1 - (lum - 0.5).abs());
            (vibrancy_score, r, g, b)
        })
        .collect();

    ranked.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

    let mut out: Vec<String> = Vec::new();
    for (_, r, g, b) in ranked {
        let hex = format!("#{r:02x}{g:02x}{b:02x}");
        if !out.contains(&hex) {
            out.push(hex);
            if out.len() >= 4 {
                break;
            }
        }
    }
    if out.is_empty() {
        out.push("#fa243c".into());
    }
    out
}

fn find_folder_cover(dir: &Path) -> Option<Vec<u8>> {
    let entries: Vec<(String, PathBuf)> = fs::read_dir(dir)
        .ok()?
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let p = e.path();
            if !p.is_file() {
                return None;
            }
            let lower = e.file_name().to_str()?.to_ascii_lowercase();
            Some((lower, p))
        })
        .collect();

    for name in FOLDER_COVER_NAMES {
        if let Some((_, path)) = entries.iter().find(|(lower, _)| lower == name) {
            if let Ok(bytes) = fs::read(path) {
                return Some(bytes);
            }
        }
    }
    None
}

fn codec_info_from_filetype(ft: FileType, path: &Path) -> (&'static str, bool) {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ft {
        FileType::Flac => ("FLAC", true),
        FileType::Wav => ("WAV", true),
        FileType::Aiff => ("AIFF", true),
        FileType::WavPack => ("WavPack", true),
        FileType::Ape => ("APE", true),
        FileType::Mpeg => ("MP3", false),
        FileType::Opus => ("Opus", false),
        FileType::Vorbis => ("Ogg Vorbis", false),
        FileType::Speex => ("Speex", false),
        FileType::Mp4 => {
            if ext == "alac" {
                ("ALAC", true)
            } else {
                ("AAC", false)
            }
        }
        _ => match ext.as_str() {
            "alac" => ("ALAC", true),
            "dsf" | "dff" => ("DSD", true),
            "wma" => ("WMA", false),
            "m4a" => ("AAC", false),
            _ => ("Audio", false),
        },
    }
}

fn parse_replaygain_db(val: &str) -> Option<f64> {
    let cleaned = val
        .trim()
        .trim_end_matches("dB")
        .trim_end_matches("db")
        .trim();
    cleaned.parse::<f64>().ok()
}

pub fn scan_single_file(
    path: &Path,
    art_cache_dir: &Path,
    folder_art_cache: &Mutex<HashMap<PathBuf, (String, String)>>,
) -> Result<ScannedTrackInsert, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    let mtime_ns = file_mtime_ns(&meta);
    let size_bytes = meta.len() as i64;
    let now = now_unix();

    let fallback_title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unknown Track")
        .to_string();

    let probed = Probe::open(path)
        .map_err(|e| e.to_string())?
        .options(ParseOptions::new())
        .read();

    let mut title = fallback_title;
    let mut sort_title = String::new();
    let mut artist = String::from("Unknown Artist");
    let mut sort_artist = String::new();
    let mut album_artist = String::new();
    let mut sort_album_artist = String::new();
    let mut album = String::from("Unknown Album");
    let mut sort_album = String::new();
    let mut genre = String::new();
    let mut composer = String::new();
    let mut grouping = String::new();
    let mut year = 0i32;
    let mut track_number = 0i32;
    let mut track_total = 0i32;
    let mut disc_number = 1i32;
    let mut disc_total = 1i32;
    let mut duration_ms = 0i64;
    let mut bitrate_kbps = 0i32;
    let mut sample_rate = 0i32;
    let mut bit_depth = 0i32;
    let mut codec = String::new();
    let mut lossless = false;
    let mut bpm = 0i32;
    let mut comment = String::new();
    let mut compilation = false;
    let mut replaygain_track_db = None;
    let mut replaygain_album_db = None;
    let mut lyrics_plain = String::new();
    let mut lyrics_synced_lrc = String::new();
    let mut art_hash = String::new();
    let mut dominant_colors_json = String::from("[]");

    if let Ok(tagged) = probed {
        let props = tagged.properties();
        duration_ms = props.duration().as_millis() as i64;
        bitrate_kbps = props.audio_bitrate().unwrap_or(0) as i32;
        sample_rate = props.sample_rate().unwrap_or(0) as i32;
        bit_depth = props.bit_depth().unwrap_or(0) as i32;
        let (c_name, is_lossless) = codec_info_from_filetype(tagged.file_type(), path);
        codec = c_name.to_string();
        lossless = is_lossless;

        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(t) = tag.title() {
                let s = t.trim();
                if !s.is_empty() {
                    title = s.to_string();
                }
            }
            if let Some(a) = tag.artist() {
                let s = a.trim();
                if !s.is_empty() {
                    artist = s.to_string();
                }
            }
            if let Some(al) = tag.album() {
                let s = al.trim();
                if !s.is_empty() {
                    album = s.to_string();
                }
            }
            if let Some(g) = tag.genre() {
                genre = g.trim().to_string();
            }
            if let Some(y) = tag.year() {
                year = y as i32;
            }
            if let Some(tn) = tag.track() {
                track_number = tn as i32;
            }
            if let Some(tt) = tag.track_total() {
                track_total = tt as i32;
            }
            if let Some(dn) = tag.disk() {
                disc_number = dn.max(1) as i32;
            }
            if let Some(dt) = tag.disk_total() {
                disc_total = dt.max(1) as i32;
            }
            if let Some(c) = tag.comment() {
                comment = c.to_string();
            }

            if let Some(s) = tag.get_string(&ItemKey::AlbumArtist) {
                album_artist = s.trim().to_string();
            }
            if let Some(s) = tag.get_string(&ItemKey::Composer) {
                composer = s.trim().to_string();
            }
            if let Some(s) = tag.get_string(&ItemKey::ContentGroup) {
                grouping = s.trim().to_string();
            }
            if let Some(s) = tag.get_string(&ItemKey::TrackTitleSortOrder) {
                sort_title = s.trim().to_string();
            }
            if let Some(s) = tag.get_string(&ItemKey::TrackArtistSortOrder) {
                sort_artist = s.trim().to_string();
            }
            if let Some(s) = tag.get_string(&ItemKey::AlbumArtistSortOrder) {
                sort_album_artist = s.trim().to_string();
            }
            if let Some(s) = tag.get_string(&ItemKey::AlbumTitleSortOrder) {
                sort_album = s.trim().to_string();
            }
            if let Some(s) = tag.get_string(&ItemKey::Bpm) {
                bpm = s.trim().parse::<f64>().unwrap_or(0.0).round() as i32;
            }
            if let Some(s) = tag.get_string(&ItemKey::FlagCompilation) {
                compilation = s.trim() == "1" || s.eq_ignore_ascii_case("true");
            }
            if let Some(s) = tag.get_string(&ItemKey::ReplayGainTrackGain) {
                replaygain_track_db = parse_replaygain_db(s);
            }
            if let Some(s) = tag.get_string(&ItemKey::ReplayGainAlbumGain) {
                replaygain_album_db = parse_replaygain_db(s);
            }
            if let Some(s) = tag.get_string(&ItemKey::Lyrics) {
                let txt = s.trim().to_string();
                if txt.contains('[') && txt.contains(':') && txt.contains(']') {
                    lyrics_synced_lrc = txt;
                } else {
                    lyrics_plain = txt;
                }
            }

            if let Some(pic) = tag.pictures().first() {
                if let Ok((hash, colors)) = save_artwork_bytes(pic.data(), art_cache_dir) {
                    art_hash = hash;
                    dominant_colors_json = serde_json::to_string(&colors).unwrap_or_else(|_| "[]".into());
                }
            }
        }
    }

    // Fallback to ffprobe only when lofty couldn't read duration/codec or for potential ALAC-in-MP4
    if duration_ms == 0 || codec == "Audio" || (codec == "AAC" && (sample_rate == 0 || bitrate_kbps > 450)) {
        if let Some(probe) = ffprobe_fallback(path) {
            if duration_ms == 0 {
                duration_ms = probe.duration_ms;
            }
            if sample_rate == 0 {
                sample_rate = probe.sample_rate;
            }
            if bitrate_kbps == 0 {
                bitrate_kbps = probe.bitrate_kbps;
            }
            if bit_depth == 0 {
                bit_depth = probe.bit_depth;
            }
            if !probe.codec.is_empty() {
                if probe.codec.eq_ignore_ascii_case("alac") {
                    codec = "ALAC".into();
                    lossless = true;
                } else if codec.is_empty() || codec == "Audio" {
                    codec = probe.codec;
                }
            }
        }
    }

    // Check folder cover art if track had no embedded cover
    if art_hash.is_empty() {
        if let Some(parent) = path.parent() {
            let cached = {
                let map = folder_art_cache.lock();
                map.get(parent).cloned()
            };
            if let Some((h, c)) = cached {
                art_hash = h;
                dominant_colors_json = c;
            } else if let Some(bytes) = find_folder_cover(parent) {
                if let Ok((h, colors)) = save_artwork_bytes(&bytes, art_cache_dir) {
                    let c_json = serde_json::to_string(&colors).unwrap_or_else(|_| "[]".into());
                    art_hash = h.clone();
                    dominant_colors_json = c_json.clone();
                    folder_art_cache
                        .lock()
                        .insert(parent.to_path_buf(), (h, c_json));
                }
            }
        }
    }

    // Check sibling .lrc file (case-insensitive, supports UTF-8/UTF-16/lossy)
    if lyrics_synced_lrc.is_empty() {
        if let Some(lrc_path) = find_sibling_lrc(path) {
            if let Some(content) = read_lrc_file(&lrc_path) {
                lyrics_synced_lrc = content;
            }
        }
    }
    if bit_depth == 0 && sample_rate > 0 {
        bit_depth = 16;
    }

    Ok(ScannedTrackInsert {
        path: path.to_string_lossy().to_string(),
        mtime_ns,
        size_bytes,
        title,
        sort_title,
        artist,
        sort_artist,
        album_artist,
        sort_album_artist,
        album,
        sort_album,
        genre,
        composer,
        grouping,
        year,
        track_number,
        track_total,
        disc_number,
        disc_total,
        duration_ms,
        bitrate_kbps,
        sample_rate,
        bit_depth,
        codec,
        lossless,
        bpm,
        comment,
        compilation,
        date_added: now,
        replaygain_track_db,
        replaygain_album_db,
        lyrics_plain,
        lyrics_synced_lrc,
        art_hash,
        dominant_colors_json,
    })
}

fn find_sibling_lrc(audio_path: &Path) -> Option<PathBuf> {
    let direct = audio_path.with_extension("lrc");
    if direct.is_file() {
        return Some(direct);
    }
    let upper = audio_path.with_extension("LRC");
    if upper.is_file() {
        return Some(upper);
    }
    let mut appended = audio_path.as_os_str().to_os_string();
    appended.push(".lrc");
    let appended_path = PathBuf::from(appended);
    if appended_path.is_file() {
        return Some(appended_path);
    }

    let parent = audio_path.parent()?;
    let stem_lower = audio_path.file_stem()?.to_string_lossy().to_lowercase();
    let full_lower = audio_path.file_name()?.to_string_lossy().to_lowercase();
    let target_stem = format!("{stem_lower}.lrc");
    let target_full = format!("{full_lower}.lrc");

    if let Ok(entries) = fs::read_dir(parent) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file() {
                if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                    let low = name.to_lowercase();
                    if low == target_stem || low == target_full {
                        return Some(p);
                    }
                }
            }
        }
    }
    None
}

fn read_lrc_file(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    let raw = if bytes.starts_with(&[0xFF, 0xFE]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&u16s)
    } else if bytes.starts_with(&[0xFE, 0xFF]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&u16s)
    } else if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        String::from_utf8_lossy(&bytes[3..]).into_owned()
    } else {
        match String::from_utf8(bytes) {
            Ok(s) => s,
            Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
        }
    };
    let cleaned = raw.trim_start_matches('\u{FEFF}').to_string();
    if cleaned.trim().is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

struct FfprobeInfo {
    duration_ms: i64,
    sample_rate: i32,
    bitrate_kbps: i32,
    bit_depth: i32,
    codec: String,
}

fn ffprobe_fallback(path: &Path) -> Option<FfprobeInfo> {
    let out = Command::new("ffprobe")
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            "-select_streams",
            "a:0",
        ])
        .arg(path)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let val: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    let stream = val.get("streams")?.get(0)?;
    let fmt = val.get("format");

    let dur_sec = stream
        .get("duration")
        .and_then(|v| v.as_str())
        .or_else(|| fmt.and_then(|f| f.get("duration")?.as_str()))
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);
    let sr = stream
        .get("sample_rate")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<i32>().ok())
        .unwrap_or(0);
    let br = stream
        .get("bit_rate")
        .and_then(|v| v.as_str())
        .or_else(|| fmt.and_then(|f| f.get("bit_rate")?.as_str()))
        .and_then(|s| s.parse::<i64>().ok())
        .map(|b| (b / 1000) as i32)
        .unwrap_or(0);
    let bd = stream
        .get("bits_per_raw_sample")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<i32>().ok())
        .unwrap_or(0);
    let codec = stream
        .get("codec_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_ascii_uppercase();

    Some(FfprobeInfo {
        duration_ms: (dur_sec * 1000.0).round() as i64,
        sample_rate: sr,
        bitrate_kbps: br,
        bit_depth: bd,
        codec,
    })
}

pub fn scan_folder<F>(
    db: &Db,
    folder: &Path,
    art_cache_dir: &Path,
    mut on_progress: F,
) -> Result<ScanProgressDto, String>
where
    F: FnMut(ScanProgressDto),
{
    let folder_str = folder.to_string_lossy().to_string();
    db.add_library_folder(&folder_str)?;

    let existing = db.get_existing_file_signatures(&folder_str)?;
    let existing_map: HashMap<String, (i64, i64, i64)> = existing
        .into_iter()
        .map(|(id, p, mt, sz)| (p, (id, mt, sz)))
        .collect();

    let mut disk_files = Vec::new();
    let mut disk_set = HashSet::new();

    for entry in WalkDir::new(folder).follow_links(true).into_iter().flatten() {
        let p = entry.path();
        if p.is_file() && is_audio_file(p) {
            let p_str = p.to_string_lossy().to_string();
            disk_set.insert(p_str);
            disk_files.push(p.to_path_buf());
        }
    }

    // Prune deleted files
    let missing_ids: Vec<i64> = existing_map
        .iter()
        .filter(|(p, _)| !disk_set.contains(*p))
        .map(|(_, (id, _, _))| *id)
        .collect();
    let removed = db.prune_missing_in_folder(&missing_ids)?;

    // Determine files that need scanning
    let to_scan: Vec<PathBuf> = disk_files
        .into_iter()
        .filter(|p| {
            let p_str = p.to_string_lossy().to_string();
            let Some((_, old_mtime, old_size)) = existing_map.get(&p_str) else {
                return true;
            };
            if let Some(lrc_path) = find_sibling_lrc(p) {
                if let Ok(lrc_meta) = fs::metadata(&lrc_path) {
                    if file_mtime_ns(&lrc_meta) > *old_mtime {
                        return true;
                    }
                }
            }
            if let Ok(meta) = fs::metadata(p) {
                let mtime_ns = file_mtime_ns(&meta);
                let size = meta.len() as i64;
                mtime_ns != *old_mtime || size != *old_size
            } else {
                true
            }
        })
        .collect();

    let total_files = to_scan.len() as i32;
    on_progress(ScanProgressDto {
        folder: folder_str.clone(),
        total_files,
        scanned_files: 0,
        added: 0,
        updated: 0,
        removed: removed as i32,
        done: false,
    });

    let folder_art_cache = Mutex::new(HashMap::new());
    let mut added = 0i32;
    let mut updated = 0i32;
    let mut scanned = 0i32;

    for chunk in to_scan.chunks(32) {
        let parsed: Vec<ScannedTrackInsert> = chunk
            .par_iter()
            .filter_map(|p| scan_single_file(p, art_cache_dir, &folder_art_cache).ok())
            .collect();

        if let Ok((chunk_added, chunk_updated)) = db.upsert_scanned_batch(&parsed) {
            added += chunk_added;
            updated += chunk_updated;
        }
        scanned += chunk.len() as i32;

        on_progress(ScanProgressDto {
            folder: folder_str.clone(),
            total_files,
            scanned_files: scanned,
            added,
            updated,
            removed: removed as i32,
            done: false,
        });
    }

    db.update_library_scan_time(&folder_str)?;
    let _ = db.checkpoint_wal();

    let final_progress = ScanProgressDto {
        folder: folder_str,
        total_files,
        scanned_files: total_files,
        added,
        updated,
        removed: removed as i32,
        done: true,
    };
    on_progress(final_progress.clone());
    Ok(final_progress)
}

pub fn collect_audio_files_from_paths(paths: &[String]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for raw in paths {
        let p = Path::new(raw);
        if p.is_file() && is_audio_file(p) {
            let pb = p.to_path_buf();
            if seen.insert(pb.clone()) {
                out.push(pb);
            }
        } else if p.is_dir() {
            for entry in WalkDir::new(p).follow_links(true).into_iter().flatten() {
                let ep = entry.path();
                if ep.is_file() && is_audio_file(ep) {
                    let pb = ep.to_path_buf();
                    if seen.insert(pb.clone()) {
                        out.push(pb);
                    }
                }
            }
        }
    }
    out
}

pub fn analyze_r128_loudness(path: &Path) -> Option<f64> {
    let out = Command::new("ffmpeg")
        .args(["-i"])
        .arg(path)
        .args(["-af", "loudnorm=print_format=json", "-f", "null", "-"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let stderr = String::from_utf8_lossy(&out.stderr);
    let json_start = stderr.rfind('{')?;
    let json_end = stderr[json_start..].rfind('}')? + json_start + 1;
    let val: serde_json::Value = serde_json::from_str(&stderr[json_start..json_end]).ok()?;
    let integrated = val
        .get("input_i")?
        .as_str()?
        .parse::<f64>()
        .ok()?;
    if integrated.is_finite() && integrated > -70.0 && integrated <= 5.0 {
        Some(integrated)
    } else {
        None
    }
}

fn is_relevant_library_event(ev: &Event) -> bool {
    if ev.kind.is_remove() || ev.kind.is_create() {
        return true;
    }
    ev.paths.iter().any(|p| {
        if is_audio_file(p) {
            return true;
        }
        let ext = p
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        if ext == "lrc" {
            return true;
        }
        p.file_name()
            .and_then(|s| s.to_str())
            .map(|s| FOLDER_COVER_NAMES.contains(&s.to_ascii_lowercase().as_str()))
            .unwrap_or(false)
    })
}

pub struct LibraryWatcher {
    watchers: Arc<Mutex<Vec<RecommendedWatcher>>>,
}

impl LibraryWatcher {
    pub fn new() -> Self {
        Self {
            watchers: Arc::new(Mutex::new(Vec::new())),
        }
    }

    pub fn watch_folders<F>(&self, folders: &[String], on_change: F)
    where
        F: Fn(String) + Send + Sync + 'static,
    {
        let mut guard = self.watchers.lock();
        guard.clear();
        let cb = Arc::new(on_change);

        for folder in folders {
            let folder_clone = folder.clone();
            let cb_clone = Arc::clone(&cb);
            let last_emit = Arc::new(Mutex::new(Option::<Instant>::None));
            if let Ok(mut watcher) =
                notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
                    if let Ok(ev) = res {
                        if is_relevant_library_event(&ev) {
                            let mut ts = last_emit.lock();
                            let allow = ts
                                .map(|t| t.elapsed() >= Duration::from_millis(500))
                                .unwrap_or(true);
                            if allow {
                                *ts = Some(Instant::now());
                                drop(ts);
                                cb_clone(folder_clone.clone());
                            }
                        }
                    }
                })
            {
                if watcher
                    .watch(Path::new(folder), RecursiveMode::Recursive)
                    .is_ok()
                {
                    guard.push(watcher);
                }
            }
        }
    }
}
