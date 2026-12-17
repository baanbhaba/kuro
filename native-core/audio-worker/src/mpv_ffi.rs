use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_double, c_int, c_void};
use std::ptr;

#[repr(C)]
pub struct MpvHandle {
    _private: [u8; 0],
}

#[allow(dead_code)]
pub const MPV_FORMAT_NONE: c_int = 0;
#[allow(dead_code)]
pub const MPV_FORMAT_STRING: c_int = 1;
pub const MPV_FORMAT_FLAG: c_int = 3;
pub const MPV_FORMAT_INT64: c_int = 4;
pub const MPV_FORMAT_DOUBLE: c_int = 5;

pub const MPV_EVENT_NONE: c_int = 0;
pub const MPV_EVENT_SHUTDOWN: c_int = 1;
pub const MPV_EVENT_END_FILE: c_int = 7;
pub const MPV_EVENT_FILE_LOADED: c_int = 8;
#[allow(dead_code)]
pub const MPV_EVENT_AUDIO_RECONFIG: c_int = 18;
#[allow(dead_code)]
pub const MPV_EVENT_PLAYBACK_RESTART: c_int = 21;
pub const MPV_EVENT_PROPERTY_CHANGE: c_int = 22;

pub const MPV_END_FILE_REASON_EOF: c_int = 0;
#[allow(dead_code)]
pub const MPV_END_FILE_REASON_STOP: c_int = 2;
pub const MPV_END_FILE_REASON_ERROR: c_int = 4;

#[repr(C)]
pub struct MpvEventProperty {
    pub name: *const c_char,
    pub format: c_int,
    pub data: *mut c_void,
}

#[repr(C)]
pub struct MpvEventEndFile {
    pub reason: c_int,
    pub error: c_int,
    pub playlist_entry_id: i64,
    pub playlist_insert_id: i64,
    pub playlist_insert_num_entries: c_int,
}

#[repr(C)]
pub struct MpvEvent {
    pub event_id: c_int,
    pub error: c_int,
    pub reply_userdata: u64,
    pub data: *mut c_void,
}

extern "C" {
    pub fn setlocale(category: c_int, locale: *const c_char) -> *const c_char;
    pub fn mpv_create() -> *mut MpvHandle;
    pub fn mpv_initialize(ctx: *mut MpvHandle) -> c_int;
    pub fn mpv_terminate_destroy(ctx: *mut MpvHandle);
    pub fn mpv_set_option_string(ctx: *mut MpvHandle, name: *const c_char, data: *const c_char) -> c_int;
    pub fn mpv_set_property_string(ctx: *mut MpvHandle, name: *const c_char, data: *const c_char) -> c_int;
    pub fn mpv_set_property(ctx: *mut MpvHandle, name: *const c_char, format: c_int, data: *mut c_void) -> c_int;
    pub fn mpv_get_property(ctx: *mut MpvHandle, name: *const c_char, format: c_int, data: *mut c_void) -> c_int;
    pub fn mpv_get_property_string(ctx: *mut MpvHandle, name: *const c_char) -> *mut c_char;
    pub fn mpv_command(ctx: *mut MpvHandle, args: *const *const c_char) -> c_int;
    pub fn mpv_observe_property(ctx: *mut MpvHandle, reply_userdata: u64, name: *const c_char, format: c_int) -> c_int;
    pub fn mpv_wait_event(ctx: *mut MpvHandle, timeout: c_double) -> *mut MpvEvent;
    pub fn mpv_wakeup(ctx: *mut MpvHandle);
    pub fn mpv_free(data: *mut c_void);
    pub fn mpv_error_string(error: c_int) -> *const c_char;
}

pub struct MpvInstance {
    ptr: *mut MpvHandle,
}

unsafe impl Send for MpvInstance {}
unsafe impl Sync for MpvInstance {}

impl MpvInstance {
    pub fn new(client_name: &str) -> Result<Self, String> {
        // libmpv mandates LC_NUMERIC == "C"
        const LC_NUMERIC: c_int = 1;
        let c_loc = CString::new("C").unwrap();
        unsafe { setlocale(LC_NUMERIC, c_loc.as_ptr()) };

        let ptr = unsafe { mpv_create() };
        if ptr.is_null() {
            return Err("mpv_create returned null".into());
        }
        let inst = Self { ptr };
        inst.set_option_str("vo", "null")?;
        inst.set_option_str("vid", "no")?;
        inst.set_option_str("audio-display", "no")?;
        inst.set_option_str("terminal", "no")?;
        inst.set_option_str("msg-level", "all=error")?;
        inst.set_option_str("ao", "pipewire,pulse,alsa")?;
        inst.set_option_str("gapless-audio", "yes")?;
        inst.set_option_str("audio-client-name", client_name)?;
        inst.set_option_str("volume-max", "150")?;
        inst.set_option_str("keep-open", "no")?;

        let rc = unsafe { mpv_initialize(inst.ptr) };
        if rc < 0 {
            return Err(format!("mpv_initialize failed: {}", mpv_err(rc)));
        }
        Ok(inst)
    }

    pub fn set_option_str(&self, name: &str, val: &str) -> Result<(), String> {
        let c_name = CString::new(name).map_err(|e| e.to_string())?;
        let c_val = CString::new(val).map_err(|e| e.to_string())?;
        let rc = unsafe { mpv_set_option_string(self.ptr, c_name.as_ptr(), c_val.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv_set_option_string({name}) failed: {}", mpv_err(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_property_str(&self, name: &str, val: &str) -> Result<(), String> {
        let c_name = CString::new(name).map_err(|e| e.to_string())?;
        let c_val = CString::new(val).map_err(|e| e.to_string())?;
        let rc = unsafe { mpv_set_property_string(self.ptr, c_name.as_ptr(), c_val.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv_set_property_string({name}) failed: {}", mpv_err(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_property_flag(&self, name: &str, val: bool) -> Result<(), String> {
        let c_name = CString::new(name).map_err(|e| e.to_string())?;
        let mut flag: c_int = if val { 1 } else { 0 };
        let rc = unsafe {
            mpv_set_property(
                self.ptr,
                c_name.as_ptr(),
                MPV_FORMAT_FLAG,
                (&mut flag as *mut c_int).cast(),
            )
        };
        if rc < 0 {
            Err(format!("mpv_set_property({name}) failed: {}", mpv_err(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_property_f64(&self, name: &str, mut val: f64) -> Result<(), String> {
        let c_name = CString::new(name).map_err(|e| e.to_string())?;
        let rc = unsafe {
            mpv_set_property(
                self.ptr,
                c_name.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut val as *mut f64).cast(),
            )
        };
        if rc < 0 {
            Err(format!("mpv_set_property({name}) failed: {}", mpv_err(rc)))
        } else {
            Ok(())
        }
    }

    pub fn get_property_str(&self, name: &str) -> Option<String> {
        let c_name = CString::new(name).ok()?;
        let p = unsafe { mpv_get_property_string(self.ptr, c_name.as_ptr()) };
        if p.is_null() {
            return None;
        }
        let s = unsafe { CStr::from_ptr(p) }.to_string_lossy().to_string();
        unsafe { mpv_free(p.cast()) };
        Some(s)
    }

    pub fn get_property_f64(&self, name: &str) -> Option<f64> {
        let c_name = CString::new(name).ok()?;
        let mut out: f64 = 0.0;
        let rc = unsafe {
            mpv_get_property(
                self.ptr,
                c_name.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut out as *mut f64).cast(),
            )
        };
        if rc == 0 { Some(out) } else { None }
    }

    pub fn get_property_i64(&self, name: &str) -> Option<i64> {
        let c_name = CString::new(name).ok()?;
        let mut out: i64 = 0;
        let rc = unsafe {
            mpv_get_property(
                self.ptr,
                c_name.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut out as *mut i64).cast(),
            )
        };
        if rc == 0 { Some(out) } else { None }
    }

    pub fn get_property_flag(&self, name: &str) -> Option<bool> {
        let c_name = CString::new(name).ok()?;
        let mut out: c_int = 0;
        let rc = unsafe {
            mpv_get_property(
                self.ptr,
                c_name.as_ptr(),
                MPV_FORMAT_FLAG,
                (&mut out as *mut c_int).cast(),
            )
        };
        if rc == 0 { Some(out != 0) } else { None }
    }

    pub fn command(&self, args: &[&str]) -> Result<(), String> {
        let c_args: Vec<CString> = args
            .iter()
            .map(|a| CString::new(*a))
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        let mut ptrs: Vec<*const c_char> = c_args.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(ptr::null());
        let rc = unsafe { mpv_command(self.ptr, ptrs.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv_command({args:?}) failed: {}", mpv_err(rc)))
        } else {
            Ok(())
        }
    }

    pub fn observe_property(&self, userdata: u64, name: &str, format: c_int) -> Result<(), String> {
        let c_name = CString::new(name).map_err(|e| e.to_string())?;
        let rc = unsafe { mpv_observe_property(self.ptr, userdata, c_name.as_ptr(), format) };
        if rc < 0 {
            Err(format!("mpv_observe_property({name}) failed: {}", mpv_err(rc)))
        } else {
            Ok(())
        }
    }

    pub fn wait_event(&self, timeout_sec: f64) -> *mut MpvEvent {
        unsafe { mpv_wait_event(self.ptr, timeout_sec) }
    }

    pub fn wakeup(&self) {
        unsafe { mpv_wakeup(self.ptr) };
    }
}

impl Drop for MpvInstance {
    fn drop(&mut self) {
        if !self.ptr.is_null() {
            unsafe { mpv_terminate_destroy(self.ptr) };
            self.ptr = ptr::null_mut();
        }
    }
}

pub fn mpv_err(code: c_int) -> String {
    let p = unsafe { mpv_error_string(code) };
    if p.is_null() {
        format!("mpv error {code}")
    } else {
        unsafe { CStr::from_ptr(p) }.to_string_lossy().to_string()
    }
}
