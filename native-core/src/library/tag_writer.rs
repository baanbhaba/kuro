use crate::scanner::save_artwork_bytes;
use crate::types::TrackMetadataUpdateDto;
use lofty::config::WriteOptions;
use lofty::picture::{MimeType, Picture, PictureType};
use lofty::prelude::{Accessor, AudioFile, ItemKey, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::{ItemValue, Tag, TagItem};
use std::path::Path;

pub fn write_track_tags(
    file_path: &Path,
    art_cache_dir: &Path,
    upd: &TrackMetadataUpdateDto,
) -> Result<(Option<String>, Option<String>), String> {
    let mut tagged_file = Probe::open(file_path)
        .map_err(|e| format!("Failed to open file: {e}"))?
        .read()
        .map_err(|e| format!("Failed to read tags: {e}"))?;

    let primary_type = tagged_file.primary_tag_type();
    if tagged_file.primary_tag().is_none() {
        tagged_file.insert_tag(Tag::new(primary_type));
    }

    let tag = tagged_file
        .primary_tag_mut()
        .ok_or_else(|| "Unable to create primary tag".to_string())?;

    if let Some(v) = &upd.title {
        tag.set_title(v.clone());
    }
    if let Some(v) = &upd.artist {
        tag.set_artist(v.clone());
    }
    if let Some(v) = &upd.album {
        tag.set_album(v.clone());
    }
    if let Some(v) = &upd.genre {
        tag.set_genre(v.clone());
    }
    if let Some(v) = upd.year {
        if v > 0 {
            tag.set_year(v as u32);
        } else {
            tag.remove_year();
        }
    }
    if let Some(v) = upd.track_number {
        if v > 0 {
            tag.set_track(v as u32);
        } else {
            tag.remove_track();
        }
    }
    if let Some(v) = upd.track_total {
        if v > 0 {
            tag.set_track_total(v as u32);
        } else {
            tag.remove_track_total();
        }
    }
    if let Some(v) = upd.disc_number {
        if v > 0 {
            tag.set_disk(v as u32);
        } else {
            tag.remove_disk();
        }
    }
    if let Some(v) = upd.disc_total {
        if v > 0 {
            tag.set_disk_total(v as u32);
        } else {
            tag.remove_disk_total();
        }
    }
    if let Some(v) = &upd.comment {
        tag.set_comment(v.clone());
    }
    if let Some(v) = &upd.album_artist {
        set_text_item(tag, ItemKey::AlbumArtist, v);
    }
    if let Some(v) = &upd.composer {
        set_text_item(tag, ItemKey::Composer, v);
    }
    if let Some(v) = &upd.grouping {
        set_text_item(tag, ItemKey::ContentGroup, v);
    }
    if let Some(v) = &upd.sort_title {
        set_text_item(tag, ItemKey::TrackTitleSortOrder, v);
    }
    if let Some(v) = &upd.sort_artist {
        set_text_item(tag, ItemKey::TrackArtistSortOrder, v);
    }
    if let Some(v) = &upd.sort_album_artist {
        set_text_item(tag, ItemKey::AlbumArtistSortOrder, v);
    }
    if let Some(v) = &upd.sort_album {
        set_text_item(tag, ItemKey::AlbumTitleSortOrder, v);
    }
    if let Some(v) = upd.bpm {
        if v > 0 {
            set_text_item(tag, ItemKey::Bpm, &v.to_string());
        } else {
            tag.remove_key(&ItemKey::Bpm);
        }
    }
    if let Some(v) = upd.compilation {
        set_text_item(tag, ItemKey::FlagCompilation, if v { "1" } else { "0" });
    }
    if let Some(v) = &upd.lyrics_plain {
        set_text_item(tag, ItemKey::Lyrics, v);
    }

    let mut new_art_hash = None;
    let mut new_colors_json = None;

    if let Some(art_path_str) = &upd.artwork_file_path {
        if !art_path_str.trim().is_empty() {
            let bytes = std::fs::read(art_path_str)
                .map_err(|e| format!("Failed to read artwork file: {e}"))?;
            let mime = if art_path_str.to_ascii_lowercase().ends_with(".png") {
                MimeType::Png
            } else if art_path_str.to_ascii_lowercase().ends_with(".webp") {
                MimeType::Unknown("image/webp".to_string())
            } else {
                MimeType::Jpeg
            };

            let pic = Picture::new_unchecked(PictureType::CoverFront, Some(mime), None, bytes.clone());
            tag.remove_picture_type(PictureType::CoverFront);
            tag.push_picture(pic);

            let (hash, colors) = save_artwork_bytes(&bytes, art_cache_dir)?;
            new_art_hash = Some(hash);
            new_colors_json = Some(serde_json::to_string(&colors).unwrap_or_else(|_| "[]".into()));
        }
    }

    tagged_file
        .save_to_path(file_path, WriteOptions::default())
        .map_err(|e| format!("Failed to save audio tags: {e}"))?;

    // If synced lyrics were updated, also save a sibling .lrc file so it's portable
    if let Some(lrc) = &upd.lyrics_synced_lrc {
        let lrc_path = file_path.with_extension("lrc");
        if !lrc.trim().is_empty() {
            std::fs::write(&lrc_path, lrc)
                .map_err(|e| format!("Failed to write .lrc file: {e}"))?;
        } else if lrc_path.is_file() {
            let _ = std::fs::remove_file(&lrc_path);
        }
    }

    Ok((new_art_hash, new_colors_json))
}

fn set_text_item(tag: &mut Tag, key: ItemKey, value: &str) {
    tag.remove_key(&key);
    if !value.is_empty() {
        tag.insert(TagItem::new(key, ItemValue::Text(value.to_string())));
    }
}
