// No extra console window next to the program.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
mod edge;
mod frame;
mod server;

use std::{fs, path::PathBuf};

use tauri::{Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(serde::Serialize)]
struct NewVersion {
    version: String,
    notes: String,
}

#[tauri::command]
fn app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GetTimeFormatEx(
        place: *const u16,
        flags: u32,
        time: *const std::ffi::c_void,
        format: *const u16,
        text: *mut u16,
        size: i32,
    ) -> i32;
}
/// What time it is, the way this PC writes it: 16:44 or 4:44 PM. The page only knows the language of Windows, and not that.
#[tauri::command]
fn clock() -> String {
    #[cfg(windows)]
    {
        let mut text = [0u16; 80];
        // 2 leaves out the seconds.
        let long = unsafe {
            GetTimeFormatEx(
                std::ptr::null(),
                2,
                std::ptr::null(),
                std::ptr::null(),
                text.as_mut_ptr(),
                text.len() as i32,
            )
        };
        return String::from_utf16_lossy(&text[..(long.max(1) - 1) as usize]);
    }
    #[cfg(not(windows))]
    String::new()
}

/// Opens our form in the browser, with the version filled in. It can't open anything else.
#[tauri::command]
fn tell_us(app: tauri::AppHandle) -> Result<(), String> {
    let url = format!(
        "https://github.com/gettic/deckbeard/issues/new?template=2-problem.yml&where=The+PC+program&version={}",
        app.package_info().version
    );
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

/// The newest version, if it isn't this one. With betas on, a beta counts too. That list also has the normal versions.
async fn newest(app: &tauri::AppHandle) -> Result<Option<Update>, String> {
    let mut look = app.updater_builder();
    let list = app
        .config()
        .plugins
        .0
        .get("deckbeard")
        .and_then(|c| c["beta"].as_str())
        .and_then(|u| u.parse().ok());
    if let (true, Some(list)) = (server::wants_beta(app), list) {
        look = look.endpoints(vec![list]).map_err(|e| e.to_string())?;
    }
    look.build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())
}

/// Looks for a new version. Downloads nothing.
#[tauri::command]
async fn check_for_update(app: tauri::AppHandle) -> Result<Option<NewVersion>, String> {
    let found = newest(&app).await?;
    Ok(found.map(|u| NewVersion {
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    }))
}

/// Only runs after a click. The updater refuses files that are not signed with our key.
#[tauri::command]
async fn install_update(app: tauri::AppHandle) -> Result<(), String> {
    let update = newest(&app).await?.ok_or("There is no new version")?;
    let (teller, mut got, mut told) = (app.clone(), 0u64, 101u64);
    let file = update
        .download(
            move |part, all| {
                got += part as u64;
                let now = all
                    .filter(|a| *a > 0)
                    .map_or(0, |a| (got * 100 / a).min(100));
                if now != told {
                    told = now;
                    let _ = teller.emit_to("main", "progress", now);
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    frame::keep(&app);
    // From here the installer takes over. If this version opens again after all, it can say why.
    let started = started(&app);
    if let Some(started) = &started {
        let _ = started.parent().map(fs::create_dir_all);
        let _ = fs::write(started, &update.version);
    }
    if let Err(error) = update.install(file) {
        let _ = started.map(fs::remove_file);
        return Err(error.to_string());
    }
    app.restart();
}

fn started(app: &tauri::AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("updating.txt"))
}

/// The version that should have been here now, if an update was started and didn't happen. Said once.
#[tauri::command]
fn unfinished_update(app: tauri::AppHandle) -> Option<String> {
    let file = started(&app)?;
    let wanted = fs::read_to_string(&file).ok()?;
    let _ = fs::remove_file(file);
    (wanted != app.package_info().version.to_string()).then_some(wanted)
}

/// Installed for everyone on this PC. Then Windows asks for a yes at each update.
#[tauri::command]
fn for_everyone() -> bool {
    let (Ok(me), Some(shared)) = (std::env::current_exe(), std::env::var_os("ProgramFiles")) else {
        return false;
    };
    me.starts_with(shared)
}

fn main() {
    tauri::Builder::default()
        .manage(server::Shown(std::sync::Mutex::new(server::View::Home)))
        // Without its own script in every page. That one catches links that open a new window, such as Cardmarket, and then
        // isn't allowed to do anything with them in the page of your server. Ours does it in server.rs.
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            app_version,
            clock,
            tell_us,
            check_for_update,
            install_update,
            unfinished_update,
            for_everyone,
            server::saved_server,
            server::find_server,
            server::open_server,
            server::show_line,
            server::back_to_cards,
            server::show_home,
            server::server_answers,
            server::mend_cards,
            server::saved_beta,
            server::set_beta,
            #[cfg(windows)]
            edge::bar_look,
            #[cfg(windows)]
            edge::bar_button
        ])
        .setup(|_app| {
            #[cfg(windows)]
            edge::dress(_app.handle());
            frame::open(_app.handle());
            Ok(())
        })
        .on_window_event(server::on_window)
        .run(tauri::generate_context!())
        .expect("Deckbeard could not start");
}
