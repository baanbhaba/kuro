use rusqlite::types::Value;
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartRule {
    pub field: String,
    pub operator: String,
    pub value: String,
    #[serde(default)]
    pub value2: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartLimit {
    pub enabled: bool,
    pub count: i64,
    pub order_by: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartPlaylistRules {
    pub match_mode: String, // "all" | "any"
    pub rules: Vec<SmartRule>,
    pub limit: Option<SmartLimit>,
}

pub struct CompiledQuery {
    pub where_sql: String,
    pub order_sql: String,
    pub limit_sql: String,
    pub params: Vec<Value>,
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn escape_like(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn column_for_field(field: &str) -> Option<(&'static str, &'static str)> {
    match field {
        "title" => Some(("title", "text")),
        "artist" => Some(("artist", "text")),
        "albumArtist" | "album_artist" => Some(("album_artist", "text")),
        "album" => Some(("album", "text")),
        "genre" => Some(("genre", "text")),
        "composer" => Some(("composer", "text")),
        "grouping" => Some(("grouping", "text")),
        "comment" => Some(("comment", "text")),
        "codec" => Some(("codec", "text")),
        "year" => Some(("year", "int")),
        "durationMs" | "duration_ms" => Some(("duration_ms", "int")),
        "bitrateKbps" | "bitrate_kbps" => Some(("bitrate_kbps", "int")),
        "sampleRate" | "sample_rate" => Some(("sample_rate", "int")),
        "bitDepth" | "bit_depth" => Some(("bit_depth", "int")),
        "rating" => Some(("rating", "int")),
        "playCount" | "play_count" => Some(("play_count", "int")),
        "skipCount" | "skip_count" => Some(("skip_count", "int")),
        "bpm" => Some(("bpm", "int")),
        "loved" => Some(("loved", "bool")),
        "lossless" => Some(("lossless", "bool")),
        "compilation" => Some(("compilation", "bool")),
        "dateAdded" | "date_added" => Some(("date_added", "date")),
        "lastPlayedAt" | "last_played_at" => Some(("last_played_at", "date")),
        _ => None,
    }
}

pub fn compile_smart_rules(rules: &SmartPlaylistRules) -> CompiledQuery {
    let mut clauses = Vec::new();
    let mut params = Vec::new();

    for rule in &rules.rules {
        let Some((col, kind)) = column_for_field(&rule.field) else {
            continue;
        };

        match kind {
            "text" => {
                let val = rule.value.trim().to_string();
                let esc = escape_like(&val);
                match rule.operator.as_str() {
                    "contains" => {
                        clauses.push(format!("LOWER({col}) LIKE LOWER(?) ESCAPE '\\'"));
                        params.push(Value::Text(format!("%{esc}%")));
                    }
                    "not_contains" => {
                        clauses.push(format!("LOWER({col}) NOT LIKE LOWER(?) ESCAPE '\\'"));
                        params.push(Value::Text(format!("%{esc}%")));
                    }
                    "is" => {
                        clauses.push(format!("LOWER({col}) = LOWER(?)"));
                        params.push(Value::Text(val));
                    }
                    "is_not" => {
                        clauses.push(format!("LOWER({col}) != LOWER(?)"));
                        params.push(Value::Text(val));
                    }
                    "starts_with" => {
                        clauses.push(format!("LOWER({col}) LIKE LOWER(?) ESCAPE '\\'"));
                        params.push(Value::Text(format!("{esc}%")));
                    }
                    "ends_with" => {
                        clauses.push(format!("LOWER({col}) LIKE LOWER(?) ESCAPE '\\'"));
                        params.push(Value::Text(format!("%{esc}")));
                    }
                    _ => {}
                }
            }
            "int" => {
                let v1 = rule.value.trim().parse::<i64>().unwrap_or(0);
                let v2 = rule.value2.trim().parse::<i64>().unwrap_or(v1);
                match rule.operator.as_str() {
                    "is" | "eq" => {
                        clauses.push(format!("{col} = ?"));
                        params.push(Value::Integer(v1));
                    }
                    "is_not" | "neq" => {
                        clauses.push(format!("{col} != ?"));
                        params.push(Value::Integer(v1));
                    }
                    "gt" => {
                        clauses.push(format!("{col} > ?"));
                        params.push(Value::Integer(v1));
                    }
                    "gte" => {
                        clauses.push(format!("{col} >= ?"));
                        params.push(Value::Integer(v1));
                    }
                    "lt" => {
                        clauses.push(format!("{col} < ?"));
                        params.push(Value::Integer(v1));
                    }
                    "lte" => {
                        clauses.push(format!("{col} <= ?"));
                        params.push(Value::Integer(v1));
                    }
                    "between" => {
                        clauses.push(format!("{col} BETWEEN ? AND ?"));
                        params.push(Value::Integer(v1));
                        params.push(Value::Integer(v2));
                    }
                    _ => {}
                }
            }
            "bool" => {
                let b = match rule.operator.as_str() {
                    "is_true" => 1,
                    "is_false" => 0,
                    _ => {
                        if rule.value == "true" || rule.value == "1" {
                            1
                        } else {
                            0
                        }
                    }
                };
                clauses.push(format!("{col} = ?"));
                params.push(Value::Integer(b));
            }
            "date" => {
                let days = rule.value.trim().parse::<i64>().unwrap_or(30).max(0);
                let cutoff = now_secs().saturating_sub(days.saturating_mul(86_400));
                match rule.operator.as_str() {
                    "in_last_days" => {
                        clauses.push(format!("{col} >= ?"));
                        params.push(Value::Integer(cutoff));
                    }
                    "not_in_last_days" => {
                        clauses.push(format!("({col} = 0 OR {col} < ?)"));
                        params.push(Value::Integer(cutoff));
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }

    let joiner = if rules.match_mode.eq_ignore_ascii_case("any") {
        " OR "
    } else {
        " AND "
    };

    let where_sql = if clauses.is_empty() {
        if rules.rules.is_empty() {
            "1 = 1".to_string()
        } else {
            "1 = 0".to_string()
        }
    } else {
        format!("({})", clauses.join(joiner))
    };

    let (order_sql, limit_sql) = if let Some(limit) = &rules.limit {
        if limit.enabled && limit.count > 0 {
            let ord = match limit.order_by.as_str() {
                "random" => "RANDOM()",
                "most_played" => "play_count DESC, last_played_at DESC",
                "least_played" => "play_count ASC, date_added DESC",
                "recently_added" => "date_added DESC",
                "recently_played" => "last_played_at DESC",
                "highest_rating" => "rating DESC, loved DESC, play_count DESC",
                "title" => "LOWER(title) ASC",
                "artist" => "LOWER(artist) ASC, LOWER(album) ASC, track_number ASC",
                _ => "date_added DESC",
            };
            (format!("ORDER BY {ord}"), format!("LIMIT {}", limit.count))
        } else {
            (
                "ORDER BY LOWER(artist) ASC, LOWER(album) ASC, disc_number ASC, track_number ASC"
                    .to_string(),
                String::new(),
            )
        }
    } else {
        (
            "ORDER BY LOWER(artist) ASC, LOWER(album) ASC, disc_number ASC, track_number ASC"
                .to_string(),
            String::new(),
        )
    };

    CompiledQuery {
        where_sql,
        order_sql,
        limit_sql,
        params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compiles_and_rules_with_limit() {
        let rules = SmartPlaylistRules {
            match_mode: "all".into(),
            rules: vec![
                SmartRule {
                    field: "genre".into(),
                    operator: "contains".into(),
                    value: "Rock".into(),
                    value2: String::new(),
                },
                SmartRule {
                    field: "rating".into(),
                    operator: "gte".into(),
                    value: "80".into(),
                    value2: String::new(),
                },
                SmartRule {
                    field: "loved".into(),
                    operator: "is_true".into(),
                    value: "true".into(),
                    value2: String::new(),
                },
            ],
            limit: Some(SmartLimit {
                enabled: true,
                count: 25,
                order_by: "most_played".into(),
            }),
        };

        let compiled = compile_smart_rules(&rules);
        assert!(compiled.where_sql.contains("AND"));
        assert_eq!(compiled.params.len(), 3);
        assert_eq!(compiled.limit_sql, "LIMIT 25");
        assert!(compiled.order_sql.contains("play_count DESC"));
    }

    #[test]
    fn compiles_or_rules_with_date() {
        let rules = SmartPlaylistRules {
            match_mode: "any".into(),
            rules: vec![
                SmartRule {
                    field: "lossless".into(),
                    operator: "is_true".into(),
                    value: String::new(),
                    value2: String::new(),
                },
                SmartRule {
                    field: "dateAdded".into(),
                    operator: "in_last_days".into(),
                    value: "14".into(),
                    value2: String::new(),
                },
            ],
            limit: None,
        };
        let compiled = compile_smart_rules(&rules);
        assert!(compiled.where_sql.contains("OR"));
        assert_eq!(compiled.params.len(), 2);
        assert_eq!(compiled.limit_sql, "");
    }
}
