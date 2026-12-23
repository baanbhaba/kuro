#[cfg(target_os = "linux")]
pub mod mpris;

#[cfg(not(target_os = "linux"))]
pub mod mpris {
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
        pub playback_status: String,
        pub loop_status: String,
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
