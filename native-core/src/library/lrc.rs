use serde::{Deserialize, Serialize};

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub time_ms: i64,
    pub text: String,
}

#[allow(dead_code)]
pub fn parse_lrc(lrc: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();

    for raw_line in lrc.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }

        let mut rest = trimmed;
        let mut timestamps = Vec::new();

        while rest.starts_with('[') {
            let Some(close_idx) = rest.find(']') else {
                break;
            };
            let tag = &rest[1..close_idx];
            if let Some(ms) = parse_lrc_timestamp(tag) {
                timestamps.push(ms);
                rest = &rest[close_idx + 1..];
            } else {
                // Metadata tag like [ar:...], [ti:...], [offset:...]
                rest = "";
                break;
            }
        }

        let text = rest.trim().to_string();
        for ts in timestamps {
            lines.push(LyricLine {
                time_ms: ts,
                text: text.clone(),
            });
        }
    }

    lines.sort_by_key(|l| l.time_ms);
    lines
}

#[allow(dead_code)]
fn parse_lrc_timestamp(tag: &str) -> Option<i64> {
    let colon_idx = tag.find(':')?;
    let mins: i64 = tag[..colon_idx].trim().parse().ok()?;
    let sec_part = tag[colon_idx + 1..].trim();
    let (secs, frac_ms) = if let Some(dot_idx) = sec_part.find('.') {
        let s: i64 = sec_part[..dot_idx].parse().ok()?;
        let frac_str = &sec_part[dot_idx + 1..];
        let digits: String = frac_str.chars().take(3).collect();
        if digits.is_empty() {
            (s, 0)
        } else if !digits.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        } else {
            let val = digits.parse::<i64>().ok()?;
            let padded = match digits.len() {
                1 => val * 100,
                2 => val * 10,
                _ => val,
            };
            (s, padded)
        }
    } else {
        (sec_part.parse::<i64>().ok()?, 0)
    };
    Some(mins * 60_000 + secs * 1_000 + frac_ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_multi_timestamp_lrc() {
        let sample = "\
[ti:Test Song]
[00:12.34]First line
[00:24.5][01:02.100]Chorus line
[00:18.00]Second line
";
        let parsed = parse_lrc(sample);
        assert_eq!(parsed.len(), 4);
        assert_eq!(parsed[0], LyricLine { time_ms: 12_340, text: "First line".into() });
        assert_eq!(parsed[1], LyricLine { time_ms: 18_000, text: "Second line".into() });
        assert_eq!(parsed[2], LyricLine { time_ms: 24_500, text: "Chorus line".into() });
        assert_eq!(parsed[3], LyricLine { time_ms: 62_100, text: "Chorus line".into() });
    }

    #[test]
    fn handles_malformed_or_trailing_dot_timestamps_without_panic() {
        let sample = "[00:12.]Trailing dot\n[00:15.é]Utf8 frac\n[00:18.1234]Four digits\n";
        let parsed = parse_lrc(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0], LyricLine { time_ms: 12_000, text: "Trailing dot".into() });
        assert_eq!(parsed[1], LyricLine { time_ms: 18_123, text: "Four digits".into() });
    }
}
