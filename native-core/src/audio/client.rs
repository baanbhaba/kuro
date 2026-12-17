use crate::types::{AudioDeviceDto, PlaybackStateDto};
use parking_lot::Mutex;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc};
use std::thread;
use std::time::Duration;

#[derive(Clone, Debug)]
pub struct PreloadedNext {
    pub track_id: i64,
    pub path: String,
    pub sound_check_db: f64,
}

#[derive(Clone)]
struct CachedConfig {
    volume: f64,
    muted: bool,
    crossfade_sec: f64,
    eq_enabled: bool,
    eq_preamp_db: f64,
    eq_bands: Vec<f64>,
    sound_check_enabled: bool,
    speed: f64,
    mono: bool,
    balance: f64,
    audio_device: String,
}

impl Default for CachedConfig {
    fn default() -> Self {
        Self {
            volume: 85.0,
            muted: false,
            crossfade_sec: 0.0,
            eq_enabled: false,
            eq_preamp_db: 0.0,
            eq_bands: vec![0.0; 10],
            sound_check_enabled: false,
            speed: 1.0,
            mono: false,
            balance: 0.0,
            audio_device: "auto".into(),
        }
    }
}

struct WorkerProcess {
    stdin: BufWriter<ChildStdin>,
    child: Child,
}

pub struct AudioWorkerClient {
    worker: Mutex<Option<WorkerProcess>>,
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Result<serde_json::Value, String>>>>>,
    next_id: AtomicU64,
    shutting_down: Arc<AtomicBool>,
    alive: Arc<AtomicBool>,
    on_event: Arc<dyn Fn(&str, serde_json::Value) + Send + Sync>,
    config: Mutex<CachedConfig>,
    respawn_lock: Mutex<()>,
}

fn find_worker_binary() -> Result<PathBuf, String> {
    if let Ok(p) = std::env::var("AM_AUDIO_WORKER_PATH") {
        let pb = PathBuf::from(p);
        if pb.is_file() {
            return Ok(pb);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for rel in [
                "audio-worker",
                "resources/native/audio-worker",
                "../Resources/native/audio-worker",
            ] {
                let pb = dir.join(rel);
                if pb.is_file() {
                    return Ok(pb);
                }
            }
        }
    }
    let candidates = [
        "electron/native/audio-worker",
        "native-core/target/release/audio-worker",
        "native-core/target/debug/audio-worker",
    ];
    for c in candidates {
        let pb = PathBuf::from(c);
        if pb.is_file() {
            return Ok(pb);
        }
    }
    Err("audio-worker binary not found (checked AM_AUDIO_WORKER_PATH, current_exe, and electron/native/audio-worker)".into())
}

fn spawn_worker_process(
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Result<serde_json::Value, String>>>>>,
    on_event: Arc<dyn Fn(&str, serde_json::Value) + Send + Sync>,
    alive: Arc<AtomicBool>,
    shutting_down: Arc<AtomicBool>,
) -> Result<WorkerProcess, String> {
    let bin = find_worker_binary()?;
    let mut child = Command::new(&bin)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|e| format!("Failed to spawn audio-worker ({}): {e}", bin.display()))?;

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to open audio-worker stdin".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to open audio-worker stdout".to_string())?;

    let (ready_tx, ready_rx) = mpsc::channel::<()>();
    alive.store(true, Ordering::SeqCst);
    let alive_thread = Arc::clone(&alive);

    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        let mut sent_ready = false;
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) else {
                continue;
            };
            match val.get("kind").and_then(|v| v.as_str()) {
                Some("ready") => {
                    if !sent_ready {
                        sent_ready = true;
                        let _ = ready_tx.send(());
                    }
                }
                Some("response") => {
                    let id = val.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
                    let ok = val.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
                    let res = if ok {
                        Ok(val.get("data").cloned().unwrap_or(serde_json::Value::Null))
                    } else {
                        Err(val
                            .get("error")
                            .and_then(|e| e.as_str())
                            .unwrap_or("audio-worker error")
                            .to_string())
                    };
                    if let Some(tx) = pending.lock().remove(&id) {
                        let _ = tx.send(res);
                    }
                }
                Some("event") => {
                    if let Some(ev_type) = val.get("type").and_then(|v| v.as_str()) {
                        let payload = val
                            .get("payload")
                            .cloned()
                            .unwrap_or(serde_json::Value::Null);
                        on_event(ev_type, payload);
                    }
                }
                _ => {}
            }
        }

        // Worker exited: mark dead and fail any pending callers immediately
        alive_thread.store(false, Ordering::SeqCst);
        let drained: Vec<_> = pending.lock().drain().collect();
        for (_, tx) in drained {
            let _ = tx.send(Err("audio-worker exited unexpectedly".into()));
        }
        if !shutting_down.load(Ordering::SeqCst) {
            on_event(
                "playback:error",
                serde_json::json!({
                    "trackId": null,
                    "message": "Audio worker stopped unexpectedly; recovering on next command.",
                }),
            );
        }
    });

    ready_rx
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| {
            alive.store(false, Ordering::SeqCst);
            let _ = child.kill();
            let _ = child.wait();
            "Timed out waiting for audio-worker ready signal".to_string()
        })?;

    Ok(WorkerProcess {
        stdin: BufWriter::new(stdin),
        child,
    })
}

impl AudioWorkerClient {
    pub fn spawn<F>(on_event: F) -> Result<Self, String>
    where
        F: Fn(&str, serde_json::Value) + Send + Sync + 'static,
    {
        let pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Result<serde_json::Value, String>>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let shutting_down = Arc::new(AtomicBool::new(false));
        let alive = Arc::new(AtomicBool::new(false));
        let on_event: Arc<dyn Fn(&str, serde_json::Value) + Send + Sync> = Arc::new(on_event);

        let proc = spawn_worker_process(
            Arc::clone(&pending),
            Arc::clone(&on_event),
            Arc::clone(&alive),
            Arc::clone(&shutting_down),
        )?;

        Ok(Self {
            worker: Mutex::new(Some(proc)),
            pending,
            next_id: AtomicU64::new(1),
            shutting_down,
            alive,
            on_event,
            config: Mutex::new(CachedConfig::default()),
            respawn_lock: Mutex::new(()),
        })
    }

    fn ensure_alive(&self) -> Result<(), String> {
        if self.shutting_down.load(Ordering::SeqCst) {
            return Err("audio-worker is shut down".into());
        }
        if self.alive.load(Ordering::SeqCst) {
            return Ok(());
        }

        let _guard = self.respawn_lock.lock();
        if self.alive.load(Ordering::SeqCst) {
            return Ok(());
        }

        if let Some(mut old) = self.worker.lock().take() {
            let _ = old.child.kill();
            let _ = old.child.wait();
        }

        let proc = spawn_worker_process(
            Arc::clone(&self.pending),
            Arc::clone(&self.on_event),
            Arc::clone(&self.alive),
            Arc::clone(&self.shutting_down),
        )?;
        *self.worker.lock() = Some(proc);

        // Re-apply cached engine config
        let cfg = self.config.lock().clone();
        let _ = self.call_raw(serde_json::json!({ "cmd": "setVolume", "volume": cfg.volume, "muted": cfg.muted }));
        let _ = self.call_raw(serde_json::json!({ "cmd": "setCrossfade", "seconds": cfg.crossfade_sec }));
        let _ = self.call_raw(serde_json::json!({
            "cmd": "setEq",
            "enabled": cfg.eq_enabled,
            "preampDb": cfg.eq_preamp_db,
            "bands": cfg.eq_bands,
        }));
        let _ = self.call_raw(serde_json::json!({ "cmd": "setSoundCheck", "enabled": cfg.sound_check_enabled }));
        if (cfg.speed - 1.0).abs() > 0.01 {
            let _ = self.call_raw(serde_json::json!({ "cmd": "setPlaybackSpeed", "speed": cfg.speed }));
        }
        if cfg.mono || cfg.balance.abs() > 0.02 {
            let _ = self.call_raw(serde_json::json!({ "cmd": "setDspOptions", "mono": cfg.mono, "balance": cfg.balance }));
        }
        if cfg.audio_device != "auto" {
            let _ = self.call_raw(serde_json::json!({ "cmd": "setAudioDevice", "deviceName": cfg.audio_device }));
        }
        Ok(())
    }

    fn call_raw(&self, mut cmd_obj: serde_json::Value) -> Result<serde_json::Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        if let Some(map) = cmd_obj.as_object_mut() {
            map.insert("id".into(), serde_json::Value::from(id));
        }
        let line = serde_json::to_string(&cmd_obj).map_err(|e| e.to_string())?;
        let (tx, rx) = mpsc::channel();
        self.pending.lock().insert(id, tx);

        {
            let mut w_opt = self.worker.lock();
            let Some(proc) = w_opt.as_mut() else {
                self.pending.lock().remove(&id);
                return Err("audio-worker not running".into());
            };
            if let Err(e) = writeln!(proc.stdin, "{line}").and_then(|_| proc.stdin.flush()) {
                self.pending.lock().remove(&id);
                self.alive.store(false, Ordering::SeqCst);
                return Err(format!("audio-worker write failed: {e}"));
            }
        }

        match rx.recv_timeout(Duration::from_secs(5)) {
            Ok(res) => res,
            Err(_) => {
                self.pending.lock().remove(&id);
                Err("audio-worker RPC timeout".into())
            }
        }
    }

    fn call(&self, cmd_obj: serde_json::Value) -> Result<serde_json::Value, String> {
        self.ensure_alive()?;
        self.call_raw(cmd_obj)
    }

    pub fn play_track(&self, track_id: i64, path: &str, sound_check_db: f64) -> Result<(), String> {
        self.call(serde_json::json!({
            "cmd": "playTrack",
            "trackId": track_id,
            "path": path,
            "soundCheckDb": sound_check_db,
        }))?;
        Ok(())
    }

    pub fn set_next_track(&self, next: Option<PreloadedNext>) {
        let next_val = next.map(|n| {
            serde_json::json!({
                "trackId": n.track_id,
                "path": n.path,
                "soundCheckDb": n.sound_check_db,
            })
        });
        let _ = self.call(serde_json::json!({
            "cmd": "setNextTrack",
            "next": next_val,
        }));
    }

    pub fn pause(&self) -> Result<(), String> {
        self.call(serde_json::json!({ "cmd": "pause" }))?;
        Ok(())
    }

    pub fn resume(&self) -> Result<(), String> {
        self.call(serde_json::json!({ "cmd": "resume" }))?;
        Ok(())
    }

    pub fn toggle_pause(&self) -> Result<bool, String> {
        let val = self.call(serde_json::json!({ "cmd": "togglePause" }))?;
        Ok(val.as_bool().unwrap_or(false))
    }

    pub fn stop(&self) -> Result<(), String> {
        self.call(serde_json::json!({ "cmd": "stop" }))?;
        Ok(())
    }

    pub fn seek(&self, seconds: f64) -> Result<(), String> {
        self.call(serde_json::json!({ "cmd": "seek", "seconds": seconds }))?;
        Ok(())
    }

    pub fn set_volume(&self, volume: f64, muted: bool) -> Result<(), String> {
        {
            let mut cfg = self.config.lock();
            cfg.volume = volume;
            cfg.muted = muted;
        }
        self.call(serde_json::json!({ "cmd": "setVolume", "volume": volume, "muted": muted }))?;
        Ok(())
    }

    pub fn set_crossfade(&self, seconds: f64) {
        self.config.lock().crossfade_sec = seconds;
        let _ = self.call(serde_json::json!({ "cmd": "setCrossfade", "seconds": seconds }));
    }

    pub fn set_eq(&self, enabled: bool, preamp_db: f64, bands: &[f64]) -> Result<(), String> {
        {
            let mut cfg = self.config.lock();
            cfg.eq_enabled = enabled;
            cfg.eq_preamp_db = preamp_db;
            cfg.eq_bands = bands.to_vec();
        }
        self.call(serde_json::json!({
            "cmd": "setEq",
            "enabled": enabled,
            "preampDb": preamp_db,
            "bands": bands,
        }))?;
        Ok(())
    }

    pub fn set_sound_check(&self, enabled: bool) -> Result<(), String> {
        self.config.lock().sound_check_enabled = enabled;
        self.call(serde_json::json!({ "cmd": "setSoundCheck", "enabled": enabled }))?;
        Ok(())
    }

    pub fn set_playback_speed(&self, speed: f64) -> Result<(), String> {
        self.config.lock().speed = speed;
        self.call(serde_json::json!({ "cmd": "setPlaybackSpeed", "speed": speed }))?;
        Ok(())
    }

    pub fn set_dsp_options(&self, mono: bool, balance: f64) -> Result<(), String> {
        {
            let mut cfg = self.config.lock();
            cfg.mono = mono;
            cfg.balance = balance;
        }
        self.call(serde_json::json!({ "cmd": "setDspOptions", "mono": mono, "balance": balance }))?;
        Ok(())
    }

    pub fn get_audio_devices(&self) -> Vec<AudioDeviceDto> {
        match self.call(serde_json::json!({ "cmd": "getAudioDevices" })) {
            Ok(v) => serde_json::from_value(v).unwrap_or_default(),
            Err(_) => Vec::new(),
        }
    }

    pub fn set_audio_device(&self, device_name: &str) -> Result<(), String> {
        self.config.lock().audio_device = device_name.to_string();
        self.call(serde_json::json!({
            "cmd": "setAudioDevice",
            "deviceName": device_name,
        }))?;
        Ok(())
    }

    pub fn get_state(&self) -> PlaybackStateDto {
        match self.call(serde_json::json!({ "cmd": "getState" })) {
            Ok(v) => serde_json::from_value(v).unwrap_or_else(|_| PlaybackStateDto {
                playing: false,
                paused: false,
                position_sec: 0.0,
                duration_sec: 0.0,
                volume: 85.0,
                track_id: None,
                codec: String::new(),
                sample_rate: 0,
                bit_depth: 0,
                bitrate_kbps: 0,
                audio_device: "auto".into(),
            }),
            Err(_) => PlaybackStateDto {
                playing: false,
                paused: false,
                position_sec: 0.0,
                duration_sec: 0.0,
                volume: 85.0,
                track_id: None,
                codec: String::new(),
                sample_rate: 0,
                bit_depth: 0,
                bitrate_kbps: 0,
                audio_device: "auto".into(),
            },
        }
    }

    pub fn shutdown(&self) {
        self.shutting_down.store(true, Ordering::SeqCst);
        let _ = self.call_raw(serde_json::json!({ "cmd": "shutdown" }));
        if let Some(mut proc) = self.worker.lock().take() {
            let _ = proc.child.wait();
        }
        self.alive.store(false, Ordering::SeqCst);
    }
}

impl Drop for AudioWorkerClient {
    fn drop(&mut self) {
        self.shutting_down.store(true, Ordering::SeqCst);
        if let Some(mut proc) = self.worker.lock().take() {
            let _ = proc.child.kill();
            let _ = proc.child.wait();
        }
    }
}
