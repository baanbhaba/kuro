use crate::mpv_ffi::{
    mpv_err, MpvEventEndFile, MpvEventProperty, MpvInstance, MPV_END_FILE_REASON_EOF,
    MPV_END_FILE_REASON_ERROR, MPV_EVENT_END_FILE, MPV_EVENT_FILE_LOADED, MPV_EVENT_NONE,
    MPV_EVENT_PROPERTY_CHANGE, MPV_EVENT_SHUTDOWN, MPV_FORMAT_DOUBLE, MPV_FORMAT_FLAG,
};
use crate::types::{AudioDeviceDto, PlaybackStateDto};
use parking_lot::Mutex;
use std::ffi::CStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

pub const EQ_FREQUENCIES: [f64; 10] = [
    32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];

#[derive(Clone, Debug)]
pub struct EqConfig {
    pub enabled: bool,
    pub preamp_db: f64,
    pub bands_db: [f64; 10],
}

impl Default for EqConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            preamp_db: 0.0,
            bands_db: [0.0; 10],
        }
    }
}

pub fn build_lavfi_filter_chain(
    eq: &EqConfig,
    sound_check_gain_db: f64,
    mono: bool,
    balance: f64,
) -> String {
    let mut filters: Vec<String> = Vec::new();
    let total_gain_db = (if eq.enabled { eq.preamp_db } else { 0.0 } + sound_check_gain_db)
        .clamp(-24.0, 18.0);

    if eq.enabled {
        for (idx, freq) in EQ_FREQUENCIES.iter().enumerate() {
            let g = eq.bands_db[idx].clamp(-12.0, 12.0);
            if g.abs() > 0.05 {
                filters.push(format!(
                    "equalizer=f={freq}:t=q:w=1.41:g={g:.2}"
                ));
            }
        }
    }

    if mono {
        filters.push("pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1".to_string());
    } else if balance.abs() > 0.02 {
        let bal = balance.clamp(-1.0, 1.0);
        let left = (1.0 - bal).clamp(0.0, 1.0);
        let right = (1.0 + bal).clamp(0.0, 1.0);
        filters.push(format!("pan=stereo|c0={left:.2}*c0|c1={right:.2}*c1"));
    }

    if total_gain_db.abs() > 0.05 {
        filters.push(format!("volume={total_gain_db:.2}dB"));
    }

    if filters.is_empty() {
        String::new()
    } else {
        format!("lavfi=[{}]", filters.join(","))
    }
}

/// Equal-power S-curve crossfade gains (fade_out_gain, fade_in_gain) for t in [0.0, 1.0].
pub fn crossfade_gains(t: f64) -> (f64, f64) {
    let clamped = t.clamp(0.0, 1.0);
    let angle = clamped * std::f64::consts::FRAC_PI_2;
    (angle.cos(), angle.sin())
}

#[derive(Clone)]
pub struct PreloadedNext {
    pub track_id: i64,
    pub path: String,
    pub sound_check_db: f64,
}

#[derive(Clone, Debug)]
pub enum EngineEvent {
    State(PlaybackStateDto),
    TrackEnded { track_id: i64, crossfaded_to_next: bool },
    Error { track_id: Option<i64>, message: String },
}

struct DeckState {
    track_id: Option<i64>,
    sound_check_db: f64,
    position_sec: f64,
    duration_sec: f64,
    paused: bool,
    playing: bool,
    codec: String,
    sample_rate: i32,
    bit_depth: i32,
    bitrate_kbps: i32,
}

impl Default for DeckState {
    fn default() -> Self {
        Self {
            track_id: None,
            sound_check_db: 0.0,
            position_sec: 0.0,
            duration_sec: 0.0,
            paused: false,
            playing: false,
            codec: String::new(),
            sample_rate: 0,
            bit_depth: 0,
            bitrate_kbps: 0,
        }
    }
}

struct SharedState {
    active_deck: usize, // 0 or 1
    decks: [DeckState; 2],
    volume: f64,        // 0..100
    muted: bool,
    crossfade_sec: f64, // 0..12
    eq: EqConfig,
    sound_check_enabled: bool,
    mono: bool,
    balance: f64,
    speed: f64,
    audio_device: String,
    next_track: Option<PreloadedNext>,
    gapless_queued: Option<PreloadedNext>,
    crossfading: bool,
    crossfade_gen: u64,
    crossfade_triggered_for_track: Option<i64>,
}

pub struct AudioEngine {
    decks: [Arc<MpvInstance>; 2],
    shared: Arc<Mutex<SharedState>>,
    stop_flag: Arc<AtomicBool>,
    listener_handles: Vec<thread::JoinHandle<()>>,
    crossfade_handle: Arc<Mutex<Option<thread::JoinHandle<()>>>>,
}

impl AudioEngine {
    pub fn new<F>(on_event: F) -> Result<Self, String>
    where
        F: Fn(EngineEvent) + Send + Sync + 'static,
    {
        let deck_a = Arc::new(MpvInstance::new("Music (Deck A)")?);
        let deck_b = Arc::new(MpvInstance::new("Music (Deck B)")?);

        for deck in [&deck_a, &deck_b] {
            let _ = deck.observe_property(1, "time-pos", MPV_FORMAT_DOUBLE);
            let _ = deck.observe_property(2, "duration", MPV_FORMAT_DOUBLE);
            let _ = deck.observe_property(3, "pause", MPV_FORMAT_FLAG);
        }

        let shared = Arc::new(Mutex::new(SharedState {
            active_deck: 0,
            decks: [DeckState::default(), DeckState::default()],
            volume: 85.0,
            muted: false,
            crossfade_sec: 0.0,
            eq: EqConfig::default(),
            sound_check_enabled: false,
            mono: false,
            balance: 0.0,
            speed: 1.0,
            audio_device: "auto".into(),
            next_track: None,
            gapless_queued: None,
            crossfading: false,
            crossfade_gen: 0,
            crossfade_triggered_for_track: None,
        }));

        let stop_flag = Arc::new(AtomicBool::new(false));
        let cb = Arc::new(on_event);
        let crossfade_handle: Arc<Mutex<Option<thread::JoinHandle<()>>>> =
            Arc::new(Mutex::new(None));
        let mut listener_handles = Vec::with_capacity(2);

        // Spawn event listener thread per deck
        for (deck_idx, deck_inst) in [(0usize, Arc::clone(&deck_a)), (1usize, Arc::clone(&deck_b))] {
            let shared_c = Arc::clone(&shared);
            let stop_c = Arc::clone(&stop_flag);
            let cb_c = Arc::clone(&cb);
            let cf_handle_c = Arc::clone(&crossfade_handle);
            let other_deck = if deck_idx == 0 {
                Arc::clone(&deck_b)
            } else {
                Arc::clone(&deck_a)
            };

            let handle = thread::spawn(move || {
                let mut last_pos_emit = Instant::now();
                while !stop_c.load(Ordering::Relaxed) {
                    let ev_ptr = deck_inst.wait_event(0.05);
                    if ev_ptr.is_null() {
                        continue;
                    }
                    let ev = unsafe { &*ev_ptr };
                    match ev.event_id {
                        MPV_EVENT_NONE => continue,
                        MPV_EVENT_SHUTDOWN => break,
                        MPV_EVENT_FILE_LOADED => {
                            let mut st = shared_c.lock();
                            let d = &mut st.decks[deck_idx];
                            d.playing = true;
                            d.paused = deck_inst.get_property_flag("pause").unwrap_or(false);
                            d.duration_sec = deck_inst.get_property_f64("duration").unwrap_or(0.0);
                            d.codec = deck_inst
                                .get_property_str("audio-codec-name")
                                .unwrap_or_default()
                                .to_ascii_uppercase();
                            d.sample_rate = deck_inst
                                .get_property_i64("audio-params/samplerate")
                                .unwrap_or(0) as i32;
                            d.bitrate_kbps = deck_inst
                                .get_property_f64("audio-bitrate")
                                .map(|b| (b / 1000.0).round() as i32)
                                .unwrap_or(0);
                            if let Some(fmt) = deck_inst.get_property_str("audio-params/format") {
                                d.bit_depth = parse_mpv_bit_depth(&fmt);
                            }
                            if st.active_deck == deck_idx {
                                let snap = build_state_snapshot(&st);
                                drop(st);
                                cb_c(EngineEvent::State(snap));
                            }
                        }
                        MPV_EVENT_PROPERTY_CHANGE => {
                            if ev.data.is_null() {
                                continue;
                            }
                            let prop = unsafe { &*(ev.data as *const MpvEventProperty) };
                            if prop.name.is_null() {
                                continue;
                            }
                            let name = unsafe { CStr::from_ptr(prop.name) }.to_string_lossy();
                            let mut should_emit = false;
                            let mut maybe_crossfade: Option<(PreloadedNext, f64, EqConfig, bool, bool, f64, f64, String, u64)> = None;

                            {
                                let mut st = shared_c.lock();
                                let is_active = st.active_deck == deck_idx;
                                match name.as_ref() {
                                    "time-pos" if prop.format == MPV_FORMAT_DOUBLE && !prop.data.is_null() => {
                                        let pos = unsafe { *(prop.data as *const f64) };
                                        st.decks[deck_idx].position_sec = pos;
                                        if is_active && last_pos_emit.elapsed() >= Duration::from_millis(200) {
                                            last_pos_emit = Instant::now();
                                            should_emit = true;
                                        }
                                        // Check crossfade trigger
                                        let dur_sec = st.decks[deck_idx].duration_sec;
                                        let tid_opt = st.decks[deck_idx].track_id;
                                        if is_active
                                            && st.crossfade_sec > 0.25
                                            && !st.crossfading
                                            && dur_sec > st.crossfade_sec + 1.0
                                            && (dur_sec - pos) <= st.crossfade_sec
                                        {
                                            if let Some(tid) = tid_opt {
                                                if st.crossfade_triggered_for_track != Some(tid) {
                                                    if let Some(next) = st.next_track.take() {
                                                        st.crossfade_triggered_for_track = Some(tid);
                                                        st.crossfading = true;
                                                        st.crossfade_gen = st.crossfade_gen.wrapping_add(1);
                                                        maybe_crossfade = Some((
                                                            next,
                                                            st.crossfade_sec,
                                                            st.eq.clone(),
                                                            st.sound_check_enabled,
                                                            st.mono,
                                                            st.balance,
                                                            st.speed,
                                                            st.audio_device.clone(),
                                                            st.crossfade_gen,
                                                        ));
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    "duration" if prop.format == MPV_FORMAT_DOUBLE && !prop.data.is_null() => {
                                        st.decks[deck_idx].duration_sec = unsafe { *(prop.data as *const f64) };
                                        if is_active {
                                            should_emit = true;
                                        }
                                    }
                                    "pause" if prop.format == MPV_FORMAT_FLAG && !prop.data.is_null() => {
                                        let p = unsafe { *(prop.data as *const i32) } != 0;
                                        st.decks[deck_idx].paused = p;
                                        if is_active {
                                            should_emit = true;
                                        }
                                    }
                                    _ => {}
                                }

                                if should_emit {
                                    let snap = build_state_snapshot(&st);
                                    drop(st);
                                    cb_c(EngineEvent::State(snap));
                                }
                            }

                            if let Some((next, cf_sec, eq_cfg, sc_enabled, mono, balance, speed, dev, my_gen)) = maybe_crossfade {
                                let out_deck = Arc::clone(&deck_inst);
                                let in_deck = Arc::clone(&other_deck);
                                let shared_cf = Arc::clone(&shared_c);
                                let cb_cf = Arc::clone(&cb_c);
                                let stop_cf = Arc::clone(&stop_c);
                                let in_idx = 1 - deck_idx;
                                let out_track_id = {
                                    let st = shared_cf.lock();
                                    st.decks[deck_idx].track_id.unwrap_or(0)
                                };

                                // Join any previous finished crossfade thread before starting a new one
                                if let Some(prev) = cf_handle_c.lock().take() {
                                    let _ = prev.join();
                                }

                                // Start incoming deck at 0 volume and ramp
                                let h = thread::spawn(move || {
                                    let sc_db = if sc_enabled { next.sound_check_db } else { 0.0 };
                                    let af = build_lavfi_filter_chain(&eq_cfg, sc_db, mono, balance);
                                    let _ = in_deck.set_property_str("audio-device", &dev);
                                    let _ = in_deck.set_property_str("af", &af);
                                    let _ = in_deck.set_property_f64("speed", speed);
                                    let _ = in_deck.set_property_f64("volume", 0.0);
                                    let _ = in_deck.set_property_flag("pause", false);
                                    if let Err(err) = in_deck.command(&["loadfile", &next.path, "replace"]) {
                                        let mut st = shared_cf.lock();
                                        if st.crossfade_gen == my_gen {
                                            st.crossfading = false;
                                        }
                                        drop(st);
                                        cb_cf(EngineEvent::Error {
                                            track_id: Some(next.track_id),
                                            message: err,
                                        });
                                        return;
                                    }

                                    {
                                        let mut st = shared_cf.lock();
                                        if st.crossfade_gen != my_gen || stop_cf.load(Ordering::Relaxed) {
                                            let _ = in_deck.command(&["stop"]);
                                            return;
                                        }
                                        st.active_deck = in_idx;
                                        // Allow the new active track to crossfade even if it has the same track_id
                                        st.crossfade_triggered_for_track = None;
                                        st.decks[in_idx] = DeckState {
                                            track_id: Some(next.track_id),
                                            sound_check_db: next.sound_check_db,
                                            position_sec: 0.0,
                                            duration_sec: 0.0,
                                            paused: false,
                                            playing: true,
                                            ..Default::default()
                                        };
                                        let snap = build_state_snapshot(&st);
                                        drop(st);
                                        cb_cf(EngineEvent::State(snap));
                                        cb_cf(EngineEvent::TrackEnded {
                                            track_id: out_track_id,
                                            crossfaded_to_next: true,
                                        });
                                    }

                                    let steps = ((cf_sec * 1000.0) / 30.0).max(1.0) as usize;
                                    let mut step = 1usize;
                                    let mut aborted = false;
                                    while step <= steps {
                                        let (is_paused, cur_vol) = {
                                            let st = shared_cf.lock();
                                            if st.crossfade_gen != my_gen
                                                || st.active_deck != in_idx
                                                || stop_cf.load(Ordering::Relaxed)
                                            {
                                                aborted = true;
                                                break;
                                            }
                                            (
                                                st.decks[in_idx].paused,
                                                if st.muted { 0.0 } else { st.volume },
                                            )
                                        };
                                        if is_paused {
                                            thread::sleep(Duration::from_millis(30));
                                            continue;
                                        }
                                        let t = step as f64 / steps as f64;
                                        let (g_out, g_in) = crossfade_gains(t);
                                        let _ = out_deck.set_property_f64("volume", cur_vol * g_out);
                                        let _ = in_deck.set_property_f64("volume", cur_vol * g_in);
                                        step += 1;
                                        thread::sleep(Duration::from_millis(30));
                                    }

                                    if !aborted {
                                        let _ = out_deck.command(&["stop"]);
                                        let final_vol = {
                                            let mut st = shared_cf.lock();
                                            if st.crossfade_gen == my_gen {
                                                st.decks[deck_idx].playing = false;
                                                st.crossfading = false;
                                                Some(if st.muted { 0.0 } else { st.volume })
                                            } else {
                                                None
                                            }
                                        };
                                        if let Some(v) = final_vol {
                                            let _ = in_deck.set_property_f64("volume", v);
                                        }
                                    }
                                });
                                *cf_handle_c.lock() = Some(h);
                            }
                        }
                        MPV_EVENT_END_FILE => {
                            if ev.data.is_null() {
                                continue;
                            }
                            let end_info = unsafe { &*(ev.data as *const MpvEventEndFile) };
                            if end_info.reason == MPV_END_FILE_REASON_EOF {
                                let mut ended_tid = None;
                                let mut gapless_transition: Option<(i64, String, PlaybackStateDto)> = None;
                                {
                                    let mut st = shared_c.lock();
                                    if st.active_deck == deck_idx && !st.crossfading {
                                        if let Some(next) = st.gapless_queued.take() {
                                            let old_tid = st.decks[deck_idx].track_id.unwrap_or(0);
                                            if st.next_track.as_ref().map(|n| n.track_id) == Some(next.track_id) {
                                                st.next_track = None;
                                            }
                                            let sc_db = if st.sound_check_enabled {
                                                next.sound_check_db
                                            } else {
                                                0.0
                                            };
                                            let af = build_lavfi_filter_chain(&st.eq, sc_db, st.mono, st.balance);
                                            st.decks[deck_idx] = DeckState {
                                                track_id: Some(next.track_id),
                                                sound_check_db: next.sound_check_db,
                                                position_sec: 0.0,
                                                duration_sec: 0.0,
                                                paused: false,
                                                playing: true,
                                                ..Default::default()
                                            };
                                            gapless_transition =
                                                Some((old_tid, af, build_state_snapshot(&st)));
                                        } else {
                                            st.decks[deck_idx].playing = false;
                                            ended_tid = st.decks[deck_idx].track_id;
                                        }
                                    } else {
                                        st.decks[deck_idx].playing = false;
                                    }
                                }
                                if let Some((old_tid, af, snap)) = gapless_transition {
                                    let _ = deck_inst.set_property_str("af", &af);
                                    cb_c(EngineEvent::State(snap));
                                    cb_c(EngineEvent::TrackEnded {
                                        track_id: old_tid,
                                        crossfaded_to_next: true,
                                    });
                                } else if let Some(tid) = ended_tid {
                                    cb_c(EngineEvent::TrackEnded {
                                        track_id: tid,
                                        crossfaded_to_next: false,
                                    });
                                }
                            } else if end_info.reason == MPV_END_FILE_REASON_ERROR {
                                let msg = mpv_err(end_info.error);
                                let mut emit_err = None;
                                {
                                    let mut st = shared_c.lock();
                                    st.decks[deck_idx].playing = false;
                                    if st.active_deck == deck_idx {
                                        st.crossfading = false;
                                        st.gapless_queued = None;
                                        st.crossfade_gen = st.crossfade_gen.wrapping_add(1);
                                        emit_err = Some((st.decks[deck_idx].track_id, build_state_snapshot(&st)));
                                    }
                                }
                                if let Some((tid, snap)) = emit_err {
                                    cb_c(EngineEvent::State(snap));
                                    cb_c(EngineEvent::Error {
                                        track_id: tid,
                                        message: msg,
                                    });
                                }
                            }
                        }
                        _ => {}
                    }
                }
            });
            listener_handles.push(handle);
        }

        Ok(Self {
            decks: [deck_a, deck_b],
            shared,
            stop_flag,
            listener_handles,
            crossfade_handle,
        })
    }

    pub fn play_track(&self, track_id: i64, path: &str, sound_check_db: f64) -> Result<(), String> {
        let (active_idx, other_idx, vol, af, speed, dev) = {
            let mut st = self.shared.lock();
            st.crossfading = false;
            st.crossfade_gen = st.crossfade_gen.wrapping_add(1);
            st.crossfade_triggered_for_track = None;
            st.next_track = None;
            st.gapless_queued = None;

            let idx = st.active_deck;
            let other = 1 - idx;
            let sc_db = if st.sound_check_enabled { sound_check_db } else { 0.0 };
            let af = build_lavfi_filter_chain(&st.eq, sc_db, st.mono, st.balance);
            let vol = if st.muted { 0.0 } else { st.volume };
            let speed = st.speed;
            let dev = st.audio_device.clone();

            st.decks[idx] = DeckState {
                track_id: Some(track_id),
                sound_check_db,
                position_sec: 0.0,
                duration_sec: 0.0,
                paused: false,
                playing: true,
                ..Default::default()
            };
            st.decks[other].playing = false;
            (idx, other, vol, af, speed, dev)
        };

        let _ = self.decks[other_idx].command(&["stop"]);
        let deck = &self.decks[active_idx];
        deck.set_property_str("audio-device", &dev)?;
        deck.set_property_str("af", &af)?;
        deck.set_property_f64("speed", speed)?;
        deck.set_property_f64("volume", vol)?;
        deck.set_property_flag("pause", false)?;
        deck.command(&["loadfile", path, "replace"])
    }

    pub fn set_next_track(&self, next: Option<PreloadedNext>) {
        let action: Option<(usize, Option<PreloadedNext>)> = {
            let mut st = self.shared.lock();
            st.next_track = next.clone();
            let idx = st.active_deck;
            if st.crossfade_sec <= 0.25 && !st.crossfading && st.decks[idx].playing {
                let same = match (&st.gapless_queued, &next) {
                    (Some(a), Some(b)) => a.track_id == b.track_id && a.path == b.path,
                    (None, None) => true,
                    _ => false,
                };
                if same {
                    None
                } else {
                    st.gapless_queued = next.clone();
                    Some((idx, next))
                }
            } else {
                None
            }
        };

        if let Some((idx, maybe_next)) = action {
            let _ = self.decks[idx].command(&["playlist-clear"]);
            if let Some(n) = maybe_next {
                if self.decks[idx].command(&["loadfile", &n.path, "append"]).is_err() {
                    self.shared.lock().gapless_queued = None;
                }
            }
        }
    }

    pub fn pause(&self) -> Result<(), String> {
        let (idx, crossfading) = {
            let mut st = self.shared.lock();
            let idx = st.active_deck;
            st.decks[idx].paused = true;
            if st.crossfading {
                st.decks[1 - idx].paused = true;
            }
            (idx, st.crossfading)
        };
        if crossfading {
            let _ = self.decks[1 - idx].set_property_flag("pause", true);
        }
        self.decks[idx].set_property_flag("pause", true)
    }

    pub fn resume(&self) -> Result<(), String> {
        let (idx, crossfading) = {
            let mut st = self.shared.lock();
            let idx = st.active_deck;
            st.decks[idx].paused = false;
            if st.crossfading {
                st.decks[1 - idx].paused = false;
            }
            (idx, st.crossfading)
        };
        if crossfading {
            let _ = self.decks[1 - idx].set_property_flag("pause", false);
        }
        self.decks[idx].set_property_flag("pause", false)
    }

    pub fn toggle_pause(&self) -> Result<bool, String> {
        let (idx, crossfading) = {
            let st = self.shared.lock();
            (st.active_deck, st.crossfading)
        };
        let cur = self.decks[idx].get_property_flag("pause").unwrap_or(false);
        let next = !cur;
        {
            let mut st = self.shared.lock();
            st.decks[idx].paused = next;
            if crossfading {
                st.decks[1 - idx].paused = next;
            }
        }
        if crossfading {
            let _ = self.decks[1 - idx].set_property_flag("pause", next);
        }
        self.decks[idx].set_property_flag("pause", next)?;
        Ok(next)
    }

    pub fn stop(&self) -> Result<(), String> {
        {
            let mut st = self.shared.lock();
            st.crossfading = false;
            st.crossfade_gen = st.crossfade_gen.wrapping_add(1);
            st.crossfade_triggered_for_track = None;
            st.next_track = None;
            st.gapless_queued = None;
            st.decks[0].playing = false;
            st.decks[1].playing = false;
        }
        let r0 = self.decks[0].command(&["stop"]);
        let r1 = self.decks[1].command(&["stop"]);
        r0.or(r1)
    }

    pub fn seek(&self, seconds: f64) -> Result<(), String> {
        let clamped = seconds.max(0.0);
        let idx = {
            let mut st = self.shared.lock();
            let idx = st.active_deck;
            st.decks[idx].position_sec = clamped;
            idx
        };
        let s = format!("{clamped:.3}");
        self.decks[idx].command(&["seek", &s, "absolute"])
    }

    pub fn set_volume(&self, volume_0_100: f64, muted: bool) -> Result<(), String> {
        let clamped = volume_0_100.clamp(0.0, 100.0);
        let idx = {
            let mut st = self.shared.lock();
            st.volume = clamped;
            st.muted = muted;
            st.active_deck
        };
        let eff = if muted { 0.0 } else { clamped };
        self.decks[idx].set_property_f64("volume", eff)
    }

    pub fn set_crossfade(&self, seconds: f64) {
        let clamped = seconds.clamp(0.0, 12.0);
        let action = {
            let mut st = self.shared.lock();
            st.crossfade_sec = clamped;
            let idx = st.active_deck;
            if clamped > 0.25 && st.gapless_queued.is_some() {
                st.gapless_queued = None;
                Some((idx, None))
            } else if clamped <= 0.25
                && !st.crossfading
                && st.decks[idx].playing
                && st.gapless_queued.is_none()
                && st.next_track.is_some()
            {
                let next = st.next_track.clone();
                st.gapless_queued = next.clone();
                Some((idx, next))
            } else {
                None
            }
        };
        if let Some((idx, maybe_next)) = action {
            let _ = self.decks[idx].command(&["playlist-clear"]);
            if let Some(n) = maybe_next {
                if self.decks[idx].command(&["loadfile", &n.path, "append"]).is_err() {
                    self.shared.lock().gapless_queued = None;
                }
            }
        }
    }

    pub fn set_eq(&self, enabled: bool, preamp_db: f64, bands: &[f64]) -> Result<(), String> {
        let (idx, af) = {
            let mut st = self.shared.lock();
            st.eq.enabled = enabled;
            st.eq.preamp_db = preamp_db;
            st.eq.bands_db = [0.0; 10];
            for (i, b) in bands.iter().take(10).enumerate() {
                st.eq.bands_db[i] = *b;
            }
            let idx = st.active_deck;
            let sc_db = if st.sound_check_enabled {
                st.decks[idx].sound_check_db
            } else {
                0.0
            };
            (idx, build_lavfi_filter_chain(&st.eq, sc_db, st.mono, st.balance))
        };
        self.decks[idx].set_property_str("af", &af)
    }

    pub fn set_sound_check(&self, enabled: bool) -> Result<(), String> {
        let (idx, af) = {
            let mut st = self.shared.lock();
            st.sound_check_enabled = enabled;
            let idx = st.active_deck;
            let sc_db = if enabled {
                st.decks[idx].sound_check_db
            } else {
                0.0
            };
            (idx, build_lavfi_filter_chain(&st.eq, sc_db, st.mono, st.balance))
        };
        self.decks[idx].set_property_str("af", &af)
    }

    pub fn set_playback_speed(&self, speed: f64) -> Result<(), String> {
        let clamped = speed.clamp(0.5, 2.0);
        let idx = {
            let mut st = self.shared.lock();
            st.speed = clamped;
            st.active_deck
        };
        let _ = self.decks[1 - idx].set_property_f64("speed", clamped);
        self.decks[idx].set_property_f64("speed", clamped)
    }

    pub fn set_dsp_options(&self, mono: bool, balance: f64) -> Result<(), String> {
        let clamped_bal = balance.clamp(-1.0, 1.0);
        let (idx, af) = {
            let mut st = self.shared.lock();
            st.mono = mono;
            st.balance = clamped_bal;
            let idx = st.active_deck;
            let sc_db = if st.sound_check_enabled {
                st.decks[idx].sound_check_db
            } else {
                0.0
            };
            (idx, build_lavfi_filter_chain(&st.eq, sc_db, st.mono, st.balance))
        };
        self.decks[idx].set_property_str("af", &af)
    }

    pub fn get_audio_devices(&self) -> Vec<AudioDeviceDto> {
        let json_str = self.decks[0]
            .get_property_str("audio-device-list")
            .unwrap_or_else(|| "[]".into());
        let val: serde_json::Value = serde_json::from_str(&json_str).unwrap_or_default();
        val.as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        let name = item.get("name")?.as_str()?.to_string();
                        let description = item
                            .get("description")
                            .and_then(|d| d.as_str())
                            .unwrap_or(&name)
                            .to_string();
                        Some(AudioDeviceDto { name, description })
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn set_audio_device(&self, device_name: &str) -> Result<(), String> {
        let idx = {
            let mut st = self.shared.lock();
            st.audio_device = device_name.to_string();
            st.active_deck
        };
        let r_active = self.decks[idx].set_property_str("audio-device", device_name);
        let _ = self.decks[1 - idx].set_property_str("audio-device", device_name);
        r_active
    }

    pub fn get_state(&self) -> PlaybackStateDto {
        let st = self.shared.lock();
        build_state_snapshot(&st)
    }
}

impl Drop for AudioEngine {
    fn drop(&mut self) {
        self.stop_flag.store(true, Ordering::Relaxed);
        {
            let mut st = self.shared.lock();
            st.crossfading = false;
            st.crossfade_gen = st.crossfade_gen.wrapping_add(1);
        }
        self.decks[0].wakeup();
        self.decks[1].wakeup();
        if let Some(h) = self.crossfade_handle.lock().take() {
            let _ = h.join();
        }
        for h in self.listener_handles.drain(..) {
            let _ = h.join();
        }
    }
}

fn build_state_snapshot(st: &SharedState) -> PlaybackStateDto {
    let d = &st.decks[st.active_deck];
    PlaybackStateDto {
        playing: d.playing,
        paused: d.paused,
        position_sec: d.position_sec,
        duration_sec: d.duration_sec,
        volume: if st.muted { 0.0 } else { st.volume },
        track_id: d.track_id,
        codec: d.codec.clone(),
        sample_rate: d.sample_rate,
        bit_depth: d.bit_depth,
        bitrate_kbps: d.bitrate_kbps,
        audio_device: st.audio_device.clone(),
    }
}

fn parse_mpv_bit_depth(fmt: &str) -> i32 {
    if fmt.contains("32") || fmt.contains("float") {
        32
    } else if fmt.contains("24") {
        24
    } else if fmt.contains("16") {
        16
    } else {
        16
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_lavfi_eq_and_soundcheck_filter() {
        let mut eq = EqConfig::default();
        assert_eq!(build_lavfi_filter_chain(&eq, 0.0, false, 0.0), "");

        eq.enabled = true;
        eq.preamp_db = 2.0;
        eq.bands_db[0] = 5.5;
        eq.bands_db[9] = -3.0;
        let chain = build_lavfi_filter_chain(&eq, -4.5, true, 0.0);
        assert!(chain.starts_with("lavfi=["));
        assert!(chain.contains("equalizer=f=32:t=q:w=1.41:g=5.50"));
        assert!(chain.contains("equalizer=f=16000:t=q:w=1.41:g=-3.00"));
        assert!(chain.contains("pan=stereo|c0=0.5*c0+0.5*c1"));
        assert!(chain.contains("volume=-2.50dB"));
    }

    #[test]
    fn computes_equal_power_crossfade() {
        let (out0, in0) = crossfade_gains(0.0);
        assert!((out0 - 1.0).abs() < 1e-6);
        assert!(in0.abs() < 1e-6);

        let (out_mid, in_mid) = crossfade_gains(0.5);
        assert!((out_mid * out_mid + in_mid * in_mid - 1.0).abs() < 1e-6);

        let (out1, in1) = crossfade_gains(1.0);
        assert!(out1.abs() < 1e-6);
        assert!((in1 - 1.0).abs() < 1e-6);
    }
}
