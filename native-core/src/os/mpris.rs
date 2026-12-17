use parking_lot::Mutex;
use std::collections::HashMap;
use std::sync::Arc;
use std::thread;
use zbus::blocking::ConnectionBuilder;
use zbus::interface;
use zbus::zvariant::{ObjectPath, Value};

#[derive(Clone, Debug)]
pub enum MprisCommand {
    Play,
    Pause,
    PlayPause,
    Stop,
    Next,
    Previous,
    SeekOffsetUs(i64),
    SetPositionUs(i64),
    SetVolume(f64),
    SetLoopStatus(String),
    SetShuffle(bool),
}

#[derive(Clone, Debug, Default)]
pub struct MprisSnapshot {
    pub playback_status: String, // "Playing" | "Paused" | "Stopped"
    pub loop_status: String,     // "None" | "Track" | "Playlist"
    pub shuffle: bool,
    pub volume: f64,
    pub position_us: i64,
    pub track_id: i64,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub art_file_url: String,
    pub duration_us: i64,
}

struct MediaPlayer2Root;

#[interface(name = "org.mpris.MediaPlayer2")]
impl MediaPlayer2Root {
    fn raise(&self) {}
    fn quit(&self) {}

    #[zbus(property)]
    fn can_quit(&self) -> bool {
        false
    }
    #[zbus(property)]
    fn can_raise(&self) -> bool {
        false
    }
    #[zbus(property)]
    fn has_track_list(&self) -> bool {
        false
    }
    #[zbus(property)]
    fn identity(&self) -> &str {
        "Music"
    }
    #[zbus(property)]
    fn desktop_entry(&self) -> &str {
        "Kuro"
    }
    #[zbus(property)]
    fn supported_uri_schemes(&self) -> Vec<String> {
        vec!["file".into()]
    }
    #[zbus(property)]
    fn supported_mime_types(&self) -> Vec<String> {
        vec![
            "audio/mpeg".into(),
            "audio/flac".into(),
            "audio/mp4".into(),
            "audio/ogg".into(),
            "audio/wav".into(),
        ]
    }
}

struct MediaPlayer2Player {
    state: Arc<Mutex<MprisSnapshot>>,
    on_cmd: Arc<dyn Fn(MprisCommand) + Send + Sync>,
}

#[interface(name = "org.mpris.MediaPlayer2.Player")]
impl MediaPlayer2Player {
    fn next(&self) {
        (self.on_cmd)(MprisCommand::Next);
    }
    fn previous(&self) {
        (self.on_cmd)(MprisCommand::Previous);
    }
    fn pause(&self) {
        (self.on_cmd)(MprisCommand::Pause);
    }
    fn play_pause(&self) {
        (self.on_cmd)(MprisCommand::PlayPause);
    }
    fn stop(&self) {
        (self.on_cmd)(MprisCommand::Stop);
    }
    fn play(&self) {
        (self.on_cmd)(MprisCommand::Play);
    }
    fn seek(&self, offset: i64) {
        (self.on_cmd)(MprisCommand::SeekOffsetUs(offset));
    }
    fn set_position(&self, track_id: ObjectPath<'_>, position: i64) {
        let cur_tid = self.state.lock().track_id.max(0);
        let expected = format!("/org/mpris/MediaPlayer2/Track/{cur_tid}");
        if track_id.as_str() == expected {
            (self.on_cmd)(MprisCommand::SetPositionUs(position));
        }
    }
    fn open_uri(&self, _uri: String) {}

    #[zbus(signal)]
    async fn seeked(ctxt: &zbus::SignalContext<'_>, position: i64) -> zbus::Result<()>;

    #[zbus(property)]
    fn playback_status(&self) -> String {
        let s = self.state.lock().playback_status.clone();
        if s.is_empty() { "Stopped".into() } else { s }
    }

    #[zbus(property)]
    fn loop_status(&self) -> String {
        let s = self.state.lock().loop_status.clone();
        if s.is_empty() { "None".into() } else { s }
    }

    #[zbus(property)]
    fn set_loop_status(&self, val: String) {
        (self.on_cmd)(MprisCommand::SetLoopStatus(val));
    }

    #[zbus(property)]
    fn rate(&self) -> f64 {
        1.0
    }

    #[zbus(property)]
    fn shuffle(&self) -> bool {
        self.state.lock().shuffle
    }

    #[zbus(property)]
    fn set_shuffle(&self, val: bool) {
        (self.on_cmd)(MprisCommand::SetShuffle(val));
    }

    #[zbus(property)]
    fn metadata(&self) -> HashMap<String, Value<'static>> {
        let snap = self.state.lock().clone();
        let mut map = HashMap::new();
        let obj_path = format!("/org/mpris/MediaPlayer2/Track/{}", snap.track_id.max(0));
        if let Ok(op) = ObjectPath::try_from(obj_path) {
            map.insert("mpris:trackid".into(), Value::from(op));
        }
        if snap.duration_us > 0 {
            map.insert("mpris:length".into(), Value::from(snap.duration_us));
        }
        if !snap.art_file_url.is_empty() {
            map.insert("mpris:artUrl".into(), Value::from(snap.art_file_url));
        }
        if !snap.title.is_empty() {
            map.insert("xesam:title".into(), Value::from(snap.title));
        }
        if !snap.artist.is_empty() {
            map.insert("xesam:artist".into(), Value::from(vec![snap.artist]));
        }
        if !snap.album.is_empty() {
            map.insert("xesam:album".into(), Value::from(snap.album));
        }
        map
    }

    #[zbus(property)]
    fn volume(&self) -> f64 {
        self.state.lock().volume
    }

    #[zbus(property)]
    fn set_volume(&self, val: f64) {
        (self.on_cmd)(MprisCommand::SetVolume(val.clamp(0.0, 1.0)));
    }

    #[zbus(property)]
    fn position(&self) -> i64 {
        self.state.lock().position_us
    }

    #[zbus(property)]
    fn minimum_rate(&self) -> f64 {
        1.0
    }
    #[zbus(property)]
    fn maximum_rate(&self) -> f64 {
        1.0
    }
    #[zbus(property)]
    fn can_go_next(&self) -> bool {
        true
    }
    #[zbus(property)]
    fn can_go_previous(&self) -> bool {
        true
    }
    #[zbus(property)]
    fn can_play(&self) -> bool {
        true
    }
    #[zbus(property)]
    fn can_pause(&self) -> bool {
        true
    }
    #[zbus(property)]
    fn can_seek(&self) -> bool {
        true
    }
    #[zbus(property)]
    fn can_control(&self) -> bool {
        true
    }
}

pub struct MprisServer {
    state: Arc<Mutex<MprisSnapshot>>,
    conn: Arc<Mutex<Option<zbus::blocking::Connection>>>,
}

impl MprisServer {
    pub fn start<F>(on_cmd: F) -> Self
    where
        F: Fn(MprisCommand) + Send + Sync + 'static,
    {
        let state = Arc::new(Mutex::new(MprisSnapshot {
            playback_status: "Stopped".into(),
            loop_status: "None".into(),
            volume: 0.85,
            ..Default::default()
        }));
        let conn_holder = Arc::new(Mutex::new(None));

        let st_c = Arc::clone(&state);
        let conn_c = Arc::clone(&conn_holder);
        let cb = Arc::new(on_cmd);

        thread::spawn(move || {
            let player_iface = MediaPlayer2Player {
                state: st_c,
                on_cmd: cb,
            };
            if let Ok(builder) = ConnectionBuilder::session() {
                if let Ok(builder) = builder.name("org.mpris.MediaPlayer2.musicplayer") {
                    if let Ok(builder) = builder.serve_at("/org/mpris/MediaPlayer2", MediaPlayer2Root) {
                        if let Ok(builder) = builder.serve_at("/org/mpris/MediaPlayer2", player_iface) {
                            if let Ok(conn) = builder.build() {
                                *conn_c.lock() = Some(conn);
                                // Keep thread alive to service D-Bus messages
                                loop {
                                    thread::sleep(std::time::Duration::from_secs(60));
                                }
                            }
                        }
                    }
                }
            }
        });

        Self {
            state,
            conn: conn_holder,
        }
    }

    pub fn update(&self, snap: MprisSnapshot) {
        let prev = {
            let mut g = self.state.lock();
            let old = g.clone();
            *g = snap.clone();
            old
        };

        let conn_opt = self.conn.lock().clone();
        if let Some(conn) = conn_opt {
            if let Ok(iface_ref) = conn
                .object_server()
                .interface::<_, MediaPlayer2Player>("/org/mpris/MediaPlayer2")
            {
                let ctxt = iface_ref.signal_context();
                if prev.playback_status != snap.playback_status {
                    let _ = iface_ref.get().playback_status_changed(ctxt);
                }
                if prev.track_id != snap.track_id
                    || prev.title != snap.title
                    || prev.artist != snap.artist
                    || prev.album != snap.album
                    || prev.art_file_url != snap.art_file_url
                    || prev.duration_us != snap.duration_us
                {
                    let _ = iface_ref.get().metadata_changed(ctxt);
                }
                if prev.loop_status != snap.loop_status {
                    let _ = iface_ref.get().loop_status_changed(ctxt);
                }
                if prev.shuffle != snap.shuffle {
                    let _ = iface_ref.get().shuffle_changed(ctxt);
                }
                if (prev.volume - snap.volume).abs() > 0.01 {
                    let _ = iface_ref.get().volume_changed(ctxt);
                }
                if prev.track_id == snap.track_id
                    && prev.track_id != 0
                    && (snap.position_us - prev.position_us).abs() > 2_500_000
                {
                    let _ = conn.emit_signal(
                        None::<&str>,
                        "/org/mpris/MediaPlayer2",
                        "org.mpris.MediaPlayer2.Player",
                        "Seeked",
                        &(snap.position_us,),
                    );
                }
            }
        }
    }
}
