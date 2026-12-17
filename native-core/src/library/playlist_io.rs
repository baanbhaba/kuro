use crate::types::TrackDto;
use std::path::Path;

fn sanitize_line_field(s: &str) -> String {
    s.replace(['\r', '\n'], " ")
}

pub fn export_m3u8(playlist_name: &str, tracks: &[TrackDto]) -> String {
    let mut out = String::from("#EXTM3U\n");
    out.push_str(&format!("#PLAYLIST:{}\n", sanitize_line_field(playlist_name)));
    for t in tracks {
        let secs = (t.duration_ms / 1000).max(0);
        out.push_str(&format!(
            "#EXTINF:{secs},{} - {}\n",
            sanitize_line_field(&t.artist),
            sanitize_line_field(&t.title)
        ));
        out.push_str(&sanitize_line_field(&t.path));
        out.push('\n');
    }
    out
}

pub fn export_pls(tracks: &[TrackDto]) -> String {
    let mut out = String::from("[playlist]\n");
    for (idx, t) in tracks.iter().enumerate() {
        let n = idx + 1;
        let secs = (t.duration_ms / 1000).max(0);
        out.push_str(&format!("File{n}={}\n", sanitize_line_field(&t.path)));
        out.push_str(&format!(
            "Title{n}={} - {}\n",
            sanitize_line_field(&t.artist),
            sanitize_line_field(&t.title)
        ));
        out.push_str(&format!("Length{n}={secs}\n"));
    }
    out.push_str(&format!("NumberOfEntries={}\nVersion=2\n", tracks.len()));
    out
}

pub fn parse_playlist_file(file_path: &Path) -> Result<(String, Vec<String>), String> {
    let bytes = std::fs::read(file_path).map_err(|e| e.to_string())?;
    let content = match String::from_utf8(bytes) {
        Ok(s) => s,
        Err(e) => e.into_bytes().into_iter().map(|b| b as char).collect(),
    };
    let ext = file_path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let default_name = file_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Imported Playlist")
        .to_string();

    if ext == "pls" {
        let mut paths = Vec::new();
        for line in content.lines() {
            let t = line.trim();
            if t.len() >= 5 && t[..4].eq_ignore_ascii_case("file") {
                if let Some((key, val)) = t.split_once('=') {
                    if key[4..].chars().all(|c| c.is_ascii_digit()) {
                        let p = val.trim();
                        if !p.is_empty() {
                            paths.push(resolve_relative(file_path, p));
                        }
                    }
                }
            }
        }
        return Ok((default_name, paths));
    }

    if ext == "xml" {
        let mut paths = Vec::new();
        let mut search_from = 0usize;
        while let Some(rel_start) = content[search_from..].find("<key>Location</key>") {
            let after_key = search_from + rel_start + "<key>Location</key>".len();
            let rest = content[after_key..].trim_start();
            if let Some(after_tag) = rest.strip_prefix("<string>") {
                if let Some(end) = after_tag.find("</string>") {
                    let raw = decode_xml_entities(&after_tag[..end]);
                    let resolved = resolve_file_uri(&raw);
                    if !resolved.is_empty() {
                        paths.push(resolved);
                    }
                    search_from = after_key + (content[after_key..].len() - rest.len()) + "<string>".len() + end;
                    continue;
                }
            }
            search_from = after_key;
        }
        return Ok((default_name, paths));
    }

    // M3U / M3U8
    let mut name = default_name;
    let mut paths = Vec::new();
    for line in content.lines() {
        let t = line.trim();
        if t.is_empty() {
            continue;
        }
        if let Some(pl) = t.strip_prefix("#PLAYLIST:") {
            let trimmed = pl.trim();
            if !trimmed.is_empty() {
                name = trimmed.to_string();
            }
            continue;
        }
        if t.starts_with('#') {
            continue;
        }
        paths.push(resolve_relative(file_path, t));
    }

    Ok((name, paths))
}

fn decode_xml_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#38;", "&")
}

fn resolve_file_uri(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix("file://localhost/") {
        percent_decode(&format!("/{rest}"))
    } else if let Some(rest) = raw.strip_prefix("file://") {
        percent_decode(rest)
    } else {
        raw.to_string()
    }
}

fn normalize_path(path: &Path) -> String {
    use std::path::Component;
    let mut parts = Vec::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                if matches!(parts.last(), Some(Component::Normal(_))) {
                    parts.pop();
                } else if !matches!(parts.last(), Some(Component::RootDir)) {
                    parts.push(comp);
                }
            }
            _ => parts.push(comp),
        }
    }
    let out: std::path::PathBuf = parts.into_iter().collect();
    out.to_string_lossy().to_string()
}

fn resolve_relative(base_file: &Path, raw: &str) -> String {
    let cleaned = resolve_file_uri(raw);
    let p = Path::new(&cleaned);
    if p.is_absolute() {
        normalize_path(p)
    } else if let Some(parent) = base_file.parent() {
        normalize_path(&parent.join(p))
    } else {
        cleaned
    }
}

fn percent_decode(input: &str) -> String {
    let mut bytes = Vec::with_capacity(input.len());
    let raw = input.as_bytes();
    let mut i = 0;
    while i < raw.len() {
        if raw[i] == b'%' && i + 2 < raw.len() {
            if let Ok(hex_str) = std::str::from_utf8(&raw[i + 1..i + 3]) {
                if let Ok(b) = u8::from_str_radix(hex_str, 16) {
                    bytes.push(b);
                    i += 3;
                    continue;
                }
            }
        }
        bytes.push(raw[i]);
        i += 1;
    }
    String::from_utf8_lossy(&bytes).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::TrackDto;

    fn sample_track(id: i64, path: &str, title: &str) -> TrackDto {
        TrackDto {
            id,
            path: path.into(),
            title: title.into(),
            sort_title: String::new(),
            artist: "Artist".into(),
            sort_artist: String::new(),
            album_artist: String::new(),
            sort_album_artist: String::new(),
            album: "Album".into(),
            sort_album: String::new(),
            genre: "Electronic".into(),
            composer: String::new(),
            grouping: String::new(),
            year: 2025,
            track_number: 1,
            track_total: 10,
            disc_number: 1,
            disc_total: 1,
            duration_ms: 215_000,
            bitrate_kbps: 320,
            sample_rate: 44100,
            bit_depth: 16,
            codec: "MP3".into(),
            lossless: false,
            bpm: 120,
            comment: String::new(),
            compilation: false,
            rating: 80,
            loved: true,
            play_count: 5,
            skip_count: 0,
            last_played_at: 0,
            date_added: 0,
            replaygain_track_db: None,
            replaygain_album_db: None,
            r128_integrated_lufs: None,
            lyrics_plain: String::new(),
            lyrics_synced_lrc: String::new(),
            art_hash: String::new(),
            dominant_colors: vec![],
        }
    }

    #[test]
    fn roundtrips_m3u8_and_pls() {
        let tracks = vec![
            sample_track(1, "/music/one.flac", "Song One"),
            sample_track(2, "/music/two.mp3", "Song Two"),
        ];
        let m3u = export_m3u8("Late Night", &tracks);
        assert!(m3u.contains("#EXTM3U"));
        assert!(m3u.contains("#PLAYLIST:Late Night"));
        assert!(m3u.contains("/music/one.flac"));

        let pls = export_pls(&tracks);
        assert!(pls.contains("File1=/music/one.flac"));
        assert!(pls.contains("NumberOfEntries=2"));

        let tmp = std::env::temp_dir().join("test_playlist_roundtrip.m3u8");
        std::fs::write(&tmp, m3u).unwrap();
        let (name, paths) = parse_playlist_file(&tmp).unwrap();
        let _ = std::fs::remove_file(&tmp);
        assert_eq!(name, "Late Night");
        assert_eq!(paths, vec!["/music/one.flac", "/music/two.mp3"]);
    }
}
