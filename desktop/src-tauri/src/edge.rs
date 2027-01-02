//! The top edge of the window. It stays a normal Windows one, so moving it, snapping it and the keyboard work as
//! everywhere else, but it gets the colors of the rest. Right-click it, or press Alt and the space bar, for the page with your server's address:
//! that always works, also when your server doesn't.

use std::{ffi::c_void, sync::OnceLock};

use tauri::{AppHandle, Manager};

type Handle = *mut c_void;
type Listener = unsafe extern "system" fn(Handle, u32, usize, isize, usize, usize) -> isize;

#[link(name = "dwmapi")]
extern "system" {
    fn DwmSetWindowAttribute(window: Handle, what: u32, value: *const c_void, size: u32) -> i32;
}
#[link(name = "user32")]
extern "system" {
    fn GetSystemMenu(window: Handle, revert: i32) -> Handle;
    fn AppendMenuW(menu: Handle, flags: u32, id: usize, text: *const u16) -> i32;
}
#[link(name = "comctl32")]
extern "system" {
    fn SetWindowSubclass(window: Handle, listener: Listener, id: usize, data: usize) -> i32;
    fn DefSubclassProc(window: Handle, message: u32, w: usize, l: isize) -> isize;
}

const SYSTEM_COMMAND: u32 = 0x0112;
const LINE: u32 = 0x0800;
const SERVER: usize = 0x0110; // Windows uses the last four bits, and everything from 0xF000
static APP: OnceLock<AppHandle> = OnceLock::new();

pub fn dress(app: &AppHandle) {
    let Some(window) = app.get_window("main").and_then(|w| w.hwnd().ok()) else { return };
    let window: Handle = window.0 as Handle;
    let _ = APP.set(app.clone());
    // The edge, the top and its text, as blue, green and red. Windows 10 doesn't know these, and keeps its own dark top.
    for (what, color) in [(34u32, 0x0020_222cu32), (35, 0x0009_0a0d), (36, 0x00d6_e6f0)] {
        unsafe { DwmSetWindowAttribute(window, what, (&color as *const u32).cast(), 4) };
    }
    let text: Vec<u16> = "Change server\0".encode_utf16().collect();
    unsafe {
        let menu = GetSystemMenu(window, 0);
        if !menu.is_null() {
            AppendMenuW(menu, LINE, 0, std::ptr::null());
            AppendMenuW(menu, 0, SERVER, text.as_ptr());
        }
        SetWindowSubclass(window, listen, 1, 0);
    }
}

unsafe extern "system" fn listen(window: Handle, message: u32, w: usize, l: isize, _id: usize, _data: usize) -> isize {
    if message == SYSTEM_COMMAND && w & 0xFFF0 == SERVER {
        if let Some(app) = APP.get().cloned() {
            tauri::async_runtime::spawn(async move { crate::server::home(&app) });
        }
        return 0;
    }
    DefSubclassProc(window, message, w, l)
}
