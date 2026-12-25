#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
#[cfg(target_os = "windows")]
use std::sync::OnceLock;
#[cfg(target_os = "windows")]
use tauri::{AppHandle, Emitter, Manager};

#[cfg(target_os = "windows")]
const THBN_PREV: u32 = 1001;
#[cfg(target_os = "windows")]
const THBN_PLAY_PAUSE: u32 = 1002;
#[cfg(target_os = "windows")]
const THBN_NEXT: u32 = 1003;

#[cfg(target_os = "windows")]
const THBN_CLICKED: u32 = 0x1800;
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
static ORIG_WNDPROC: AtomicIsize = AtomicIsize::new(0);
#[cfg(target_os = "windows")]
static MAIN_HWND: AtomicIsize = AtomicIsize::new(0);
#[cfg(target_os = "windows")]
static TASKBAR_MSG_ID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
#[cfg(target_os = "windows")]
static BUTTONS_ADDED: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "windows")]
static CURRENT_PLAYING: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "windows")]
static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

#[cfg(target_os = "windows")]
struct IconSet {
    prev: isize,
    play: isize,
    pause: isize,
    next: isize,
}

#[cfg(target_os = "windows")]
static ICONS: OnceLock<IconSet> = OnceLock::new();

/// Register HKCU\Software\Classes\AppUserModelId\com.musicshelf.desktop
/// AND set SetCurrentProcessExplicitAppUserModelID so Windows 11 SMTC shows "Music Shelf"
/// instead of "Aplicativo desconhecido".
#[cfg(target_os = "windows")]
pub fn register_app_user_model_id() {
    use windows::core::w;
    use windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;

    let exe_path = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let key = r"HKCU\Software\Classes\AppUserModelId\com.musicshelf.desktop";
    let _ = std::process::Command::new("reg")
        .args(["add", key, "/v", "DisplayName", "/t", "REG_SZ", "/d", "Music Shelf", "/f"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    if !exe_path.is_empty() {
        let _ = std::process::Command::new("reg")
            .args(["add", key, "/v", "IconUri", "/t", "REG_SZ", "/d", &exe_path, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }

    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(w!("com.musicshelf.desktop"));
    }
}

#[cfg(not(target_os = "windows"))]
pub fn register_app_user_model_id() {}

#[cfg(target_os = "windows")]
fn create_icon_from_pixels<F>(size: usize, draw: F) -> isize
where
    F: Fn(f32, f32) -> bool,
{
    use windows::Win32::Graphics::Gdi::{CreateBitmap, DeleteObject, HBITMAP};
    use windows::Win32::UI::WindowsAndMessaging::{CreateIconIndirect, ICONINFO};

    let mut bgra = vec![0u8; size * size * 4];
    for y in 0..size {
        for x in 0..size {
            let nx = (x as f32 + 0.5) / size as f32;
            let ny = (y as f32 + 0.5) / size as f32;
            if draw(nx, ny) {
                let idx = (y * size + x) * 4;
                bgra[idx] = 0xE6;     // B
                bgra[idx + 1] = 0xF0; // G
                bgra[idx + 2] = 0xFA; // R
                bgra[idx + 3] = 0xFF; // A
            }
        }
    }

    let mask = vec![0u8; size * size / 8];
    unsafe {
        let hbm_color: HBITMAP = CreateBitmap(
            size as i32,
            size as i32,
            1,
            32,
            Some(bgra.as_ptr() as *const core::ffi::c_void),
        );
        let hbm_mask: HBITMAP = CreateBitmap(
            size as i32,
            size as i32,
            1,
            1,
            Some(mask.as_ptr() as *const core::ffi::c_void),
        );

        let info = ICONINFO {
            fIcon: true.into(),
            xHotspot: 0,
            yHotspot: 0,
            hbmMask: hbm_mask,
            hbmColor: hbm_color,
        };
        let hicon = CreateIconIndirect(&info).ok();
        let _ = DeleteObject(hbm_color.into());
        let _ = DeleteObject(hbm_mask.into());
        hicon.map(|h| h.0 as isize).unwrap_or(0)
    }
}

#[cfg(target_os = "windows")]
fn get_icons() -> &'static IconSet {
    ICONS.get_or_init(|| {
        let size = 24usize;
        // Previous: vertical bar on left + left-pointing triangle
        let prev = create_icon_from_pixels(size, |x, y| {
            if (0.20..=0.31).contains(&x) && (0.22..=0.78).contains(&y) {
                return true;
            }
            if (0.34..=0.78).contains(&x) {
                let t = (x - 0.34) / (0.78 - 0.34);
                let half_h = 0.28 * t;
                return (y - 0.5).abs() <= half_h;
            }
            false
        });
        // Play: right-pointing triangle
        let play = create_icon_from_pixels(size, |x, y| {
            if (0.26..=0.80).contains(&x) {
                let t = (0.80 - x) / (0.80 - 0.26);
                let half_h = 0.30 * t;
                return (y - 0.5).abs() <= half_h;
            }
            false
        });
        // Pause: two vertical bars
        let pause = create_icon_from_pixels(size, |x, y| {
            (0.22..=0.78).contains(&y)
                && ((0.26..=0.41).contains(&x) || (0.59..=0.74).contains(&x))
        });
        // Next: right-pointing triangle + vertical bar on right
        let next = create_icon_from_pixels(size, |x, y| {
            if (0.69..=0.80).contains(&x) && (0.22..=0.78).contains(&y) {
                return true;
            }
            if (0.22..=0.66).contains(&x) {
                let t = (0.66 - x) / (0.66 - 0.22);
                let half_h = 0.28 * t;
                return (y - 0.5).abs() <= half_h;
            }
            false
        });
        IconSet { prev, play, pause, next }
    })
}

#[cfg(target_os = "windows")]
fn set_tooltip(buf: &mut [u16; 260], text: &str) {
    for (i, code) in text.encode_utf16().take(259).enumerate() {
        buf[i] = code;
    }
}

#[cfg(target_os = "windows")]
fn apply_taskbar_buttons(hwnd_val: isize, is_playing: bool, add: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
    use windows::Win32::UI::Shell::{
        ITaskbarList3, TaskbarList, THBF_ENABLED, THUMBBUTTON, THB_FLAGS, THB_ICON, THB_TOOLTIP,
    };
    use windows::Win32::UI::WindowsAndMessaging::HICON;

    if hwnd_val == 0 {
        return;
    }

    let icons = get_icons();
    let hwnd = HWND(hwnd_val as *mut core::ffi::c_void);

    let mut b_prev = THUMBBUTTON {
        dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
        iId: THBN_PREV,
        iBitmap: 0,
        hIcon: HICON(icons.prev as *mut core::ffi::c_void),
        szTip: [0; 260],
        dwFlags: THBF_ENABLED,
    };
    set_tooltip(&mut b_prev.szTip, "Faixa anterior");

    let mut b_play = THUMBBUTTON {
        dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
        iId: THBN_PLAY_PAUSE,
        iBitmap: 0,
        hIcon: HICON((if is_playing { icons.pause } else { icons.play }) as *mut core::ffi::c_void),
        szTip: [0; 260],
        dwFlags: THBF_ENABLED,
    };
    set_tooltip(&mut b_play.szTip, if is_playing { "Pausar" } else { "Reproduzir" });

    let mut b_next = THUMBBUTTON {
        dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
        iId: THBN_NEXT,
        iBitmap: 0,
        hIcon: HICON(icons.next as *mut core::ffi::c_void),
        szTip: [0; 260],
        dwFlags: THBF_ENABLED,
    };
    set_tooltip(&mut b_next.szTip, "Próxima faixa");

    let buttons = [b_prev, b_play, b_next];

    unsafe {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);

        let taskbar: Result<ITaskbarList3, _> =
            CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER);
        if let Ok(tb) = taskbar {
            let _ = tb.HrInit();
            if add {
                if tb.ThumbBarAddButtons(hwnd, &buttons).is_ok() {
                    BUTTONS_ADDED.store(true, Ordering::SeqCst);
                }
            } else {
                let _ = tb.ThumbBarUpdateButtons(hwnd, &buttons);
            }
        }
    }
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn taskbar_wndproc(
    hwnd: windows::Win32::Foundation::HWND,
    msg: u32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::WindowsAndMessaging::{CallWindowProcW, WM_COMMAND, WNDPROC};

    let created_msg = TASKBAR_MSG_ID.load(Ordering::SeqCst);
    if created_msg != 0 && msg == created_msg {
        let is_playing = CURRENT_PLAYING.load(Ordering::SeqCst);
        apply_taskbar_buttons(hwnd.0 as isize, is_playing, true);
    } else if msg == WM_COMMAND {
        let notif = ((wparam.0 >> 16) & 0xFFFF) as u32;
        let id = (wparam.0 & 0xFFFF) as u32;
        if notif == THBN_CLICKED {
            if let Some(app) = APP_HANDLE.get() {
                match id {
                    THBN_PREV => {
                        let _ = app.emit("media-control", "prev");
                    }
                    THBN_PLAY_PAUSE => {
                        let _ = app.emit("media-control", "playpause");
                    }
                    THBN_NEXT => {
                        let _ = app.emit("media-control", "next");
                    }
                    _ => {}
                }
            }
            return windows::Win32::Foundation::LRESULT(0);
        }
    }

    let orig = ORIG_WNDPROC.load(Ordering::SeqCst);
    let orig_fn: WNDPROC = std::mem::transmute(orig);
    CallWindowProcW(orig_fn, hwnd, msg, wparam, lparam)
}

#[cfg(target_os = "windows")]
pub fn init_taskbar_buttons(app: &AppHandle) {
    use windows::core::w;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        RegisterWindowMessageW, SetWindowLongPtrW, GWLP_WNDPROC,
    };

    let _ = APP_HANDLE.set(app.clone());

    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let Ok(raw_hwnd) = window.hwnd() else {
        return;
    };

    let hwnd_val = raw_hwnd.0 as isize;
    MAIN_HWND.store(hwnd_val, Ordering::SeqCst);

    unsafe {
        let msg_id = RegisterWindowMessageW(w!("TaskbarButtonCreated"));
        TASKBAR_MSG_ID.store(msg_id, Ordering::SeqCst);

        let hwnd = HWND(raw_hwnd.0);
        let prev = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, taskbar_wndproc as *const () as isize);
        ORIG_WNDPROC.store(prev, Ordering::SeqCst);
    }

    let app_clone = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(800));
        let _ = app_clone.run_on_main_thread(move || {
            if !BUTTONS_ADDED.load(Ordering::SeqCst) {
                apply_taskbar_buttons(hwnd_val, CURRENT_PLAYING.load(Ordering::SeqCst), true);
            }
        });
    });
}

#[cfg(not(target_os = "windows"))]
pub fn init_taskbar_buttons(_app: &AppHandle) {}

#[cfg(target_os = "windows")]
pub fn update_taskbar_play_state(app: &AppHandle, is_playing: bool) {
    CURRENT_PLAYING.store(is_playing, Ordering::SeqCst);
    let hwnd_val = MAIN_HWND.load(Ordering::SeqCst);
    if hwnd_val == 0 {
        return;
    }
    let add = !BUTTONS_ADDED.load(Ordering::SeqCst);
    let _ = app.run_on_main_thread(move || {
        apply_taskbar_buttons(hwnd_val, is_playing, add);
    });
}

#[cfg(not(target_os = "windows"))]
pub fn update_taskbar_play_state(_app: &AppHandle, _is_playing: bool) {}
