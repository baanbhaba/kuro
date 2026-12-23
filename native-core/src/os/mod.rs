#[cfg(target_os = "linux")]
pub mod mpris;

#[cfg(not(target_os = "linux"))]
pub mod mpris {
    #[derive(Debug, Clone)]
    pub enum MprisCommand {
        Play,
        Pause,
        PlayPause,
        Stop,
        Next,
        Previous,
        SeekOffsetUs(i64),
        SetPositionUs(i64, i64),
        SetVolume(f64),
        Raise,
        Quit,
    }

    #[derive(Debug, Clone, Default)]
    pub struct MprisSnapshot {
        pub track_id: i64,
        pub title: String,
        pub artist: String,
        pub album: String,
        pub art_file_url: String,
        pub duration_us: i64,
        pub position_us: i64,
        pub status: String,
        pub volume: f64,
        pub can_go_next: bool,
        pub can_go_previous: bool,
        pub rate: f64,
    }

    pub struct MprisServer;

    impl MprisServer {
        pub fn start<F>(_on_command: F) -> Self
        where
            F: Fn(MprisCommand) + Send + Sync + 'static,
        {
            Self
        }

        pub fn update(&self, _snap: MprisSnapshot) {}
    }
}
