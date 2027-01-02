// No extra console window next to the program.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod server;

use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

#[derive(serde::Serialize)]
struct NewVersion {
    version: String,
    notes: String,
}

#[tauri::command]
fn app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Opens our form in the browser, with the version filled in. It can't open anything else.
#[tauri::command]
fn tell_us(app: tauri::AppHandle) -> Result<(), String> {
    let url = format!(
        "https://github.com/gettic/deckbeard/issues/new?template=2-problem.yml&where=The+PC+program&version={}",
        app.package_info().version
    );
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Looks for a new version. Downloads nothing.
#[tauri::command]
async fn check_for_update(app: tauri::AppHandle) -> Result<Option<NewVersion>, String> {
    let found = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    Ok(found.map(|u| NewVersion {
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    }))
}

/// Only runs after a click. The updater refuses files that are not signed with our key.
#[tauri::command]
async fn install_update(app: tauri::AppHandle) -> Result<(), String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or("There is no new version")?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

fn main() {
    tauri::Builder::default()
        .manage(server::Shown(std::sync::Mutex::new(server::View::Home)))
        // Without its own script in every page. That one catches links that open a new window, such as Cardmarket, and then
        // isn't allowed to do anything with them in the page of your server. Ours does it in server.rs.
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            app_version,
            tell_us,
            check_for_update,
            install_update,
            server::saved_server,
            server::find_server,
            server::open_server,
            server::show_line,
            server::back_to_cards
        ])
        .on_menu_event(server::on_menu)
        .on_window_event(server::on_window)
        .run(tauri::generate_context!())
        .expect("Deckbeard could not start");
}
