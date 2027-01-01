//! Finds your own Deckbeard server, and shows it in a window of its own.
//! That window can't use anything of this program, whatever the server sends.

use std::{fs, net::Ipv4Addr, path::PathBuf, time::Duration};

use tauri::{menu::Menu, menu::MenuItem, AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent};
use tauri_plugin_opener::OpenerExt;

const HOME: &str = "main";
const CARDS: &str = "cards";

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct Saved {
    url: String,
    id: String,
}

#[derive(serde::Deserialize)]
struct State {
    version: Option<String>,
    id: Option<String>,
    trouble: Option<Trouble>,
}
#[derive(serde::Deserialize)]
struct Trouble {
    text: String,
}

#[derive(serde::Serialize)]
pub struct Found {
    url: String,
    id: String,
    /// What you should know before you log in there.
    warning: Option<String>,
}

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("server.json"))
}
fn read(app: &AppHandle) -> Option<Saved> {
    serde_json::from_slice(&fs::read(file(app).ok()?).ok()?).ok()
}

#[tauri::command]
pub fn saved_server(app: AppHandle) -> Option<String> {
    read(&app).map(|s| s.url)
}

/// At home nobody else is listening. Outside, a password needs https.
fn at_home(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    if let Ok(ip) = host.parse::<Ipv4Addr>() {
        let [a, b, ..] = ip.octets();
        // The last one is what Tailscale uses, and Tailscale is safe by itself.
        return ip.is_private() || ip.is_loopback() || ip.is_link_local() || (a == 100 && (64..128).contains(&b));
    }
    if host.starts_with('[') {
        return host.starts_with("[fd") || host.starts_with("[fe80") || host == "[::1]";
    }
    !host.contains('.') || [".local", ".lan", ".home", ".home.arpa", ".ts.net"].iter().any(|end| host.ends_with(end))
}

/// People type "192.168.1.5:21993" or "cards.example.com", so we try what fits.
fn places(typed: &str) -> Result<Vec<Url>, String> {
    let typed = typed.trim();
    let wrong = || "That isn't an address. It looks like 192.168.1.5:21993 or https://cards.example.com".to_string();
    if typed.is_empty() {
        return Err(wrong());
    }
    let tries: Vec<String> = if typed.contains("://") { vec![typed.into()] } else { vec![format!("https://{typed}"), format!("http://{typed}")] };
    let mut all = vec![];
    for t in tries {
        let mut url = Url::parse(&t).map_err(|_| wrong())?;
        if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() {
            return Err(wrong());
        }
        url.set_path("/");
        url.set_query(None);
        url.set_fragment(None);
        all.push(url.clone());
        // Without a port, also try Deckbeard's own.
        if url.scheme() == "http" && url.port().is_none() && !typed.contains("://") && url.set_port(Some(21993)).is_ok() {
            all.push(url);
        }
    }
    Ok(all)
}

#[tauri::command]
pub async fn find_server(app: AppHandle, address: String) -> Result<Found, String> {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;
    let mut answered = false;
    for place in places(&address)? {
        let Ok(answer) = client.get(place.join("api/state").map_err(|e| e.to_string())?).send().await else { continue };
        answered = true;
        let Ok(mut url) = answer.url().join("/") else { continue };
        url.set_query(None);
        let Ok(state) = answer.json::<State>().await else { continue };
        if let Some(trouble) = state.trouble {
            return Err(format!("This is your Deckbeard, but it has a problem. {}", trouble.text));
        }
        let (Some(_), Some(id)) = (state.version, state.id) else { continue };
        let other = read(&app).is_some_and(|s| s.url == url.as_str() && !s.id.is_empty() && s.id != id);
        let warning = if other {
            Some("This is another Deckbeard than last time at this address. Did you start with a new, empty one? If not, don't log in.".into())
        } else if url.scheme() == "http" && !at_home(&url) {
            Some("This address isn't safe outside your home: others could read your password on the way. Use an address that starts with https.".into())
        } else {
            None
        };
        return Ok(Found { url: url.into(), id, warning });
    }
    Err(if answered {
        "Something answers there, but it isn't Deckbeard 0.1.0 or newer. Check the address, and update the server.".into()
    } else {
        "Nothing answers at that address. Check that it's right, and that your server is on.".into()
    })
}

/// Other websites open in your own browser.
fn outside(app: &AppHandle, to: &Url) {
    if matches!(to.scheme(), "http" | "https") {
        let _ = app.opener().open_url(to.as_str(), None::<&str>);
    }
}

#[tauri::command]
pub async fn open_server(app: AppHandle, url: String, id: String) -> Result<(), String> {
    let server = Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(server.scheme(), "http" | "https") {
        return Err("That isn't an address.".into());
    }
    let path = file(&app)?;
    fs::create_dir_all(path.parent().ok_or("No folder")?).map_err(|e| e.to_string())?;
    fs::write(path, serde_json::to_vec(&Saved { url, id }).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;

    if let Some(old) = app.get_webview_window(CARDS) {
        old.destroy().map_err(|e| e.to_string())?;
    }
    let item = MenuItem::with_id(&app, "home", "Server and updates", true, None::<&str>).map_err(|e| e.to_string())?;
    let menu = Menu::with_items(&app, &[&item]).map_err(|e| e.to_string())?;
    let (origin, opener, second) = (server.origin(), app.clone(), app.clone());
    WebviewWindowBuilder::new(&app, CARDS, WebviewUrl::External(server))
        .title("Deckbeard")
        .inner_size(1280.0, 820.0)
        .min_inner_size(420.0, 360.0)
        .theme(Some(tauri::Theme::Dark))
        // So the page doesn't offer you the program you're already in.
        .initialization_script("window.deckbeardProgram = true")
        .menu(menu)
        // Only your server is shown in here. Other links open in your browser.
        .on_navigation(move |to| {
            if to.origin() == origin {
                return true;
            }
            outside(&opener, to);
            false
        })
        .on_new_window(move |to, _| {
            outside(&second, &to);
            tauri::webview::NewWindowResponse::Deny
        })
        .build()
        .map_err(|e| e.to_string())?;
    if let Some(home) = app.get_webview_window(HOME) {
        let _ = home.hide();
    }
    Ok(())
}

/// There is something to tell in the small window. It doesn't take over what you're typing.
#[tauri::command]
pub fn show_home(app: AppHandle) {
    if let Some(home) = app.get_webview_window(HOME) {
        if !home.is_visible().unwrap_or(true) {
            let _ = home.set_focusable(false);
            let _ = home.show();
            let _ = home.set_focusable(true);
        }
    }
}

pub fn on_menu(app: &AppHandle, event: tauri::menu::MenuEvent) {
    if event.id() == "home" {
        if let Some(home) = app.get_webview_window(HOME) {
            let _ = home.show();
            let _ = home.set_focus();
        }
    }
}

pub fn on_window(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    match (window.label(), event) {
        (CARDS, WindowEvent::CloseRequested { .. }) => app.exit(0),
        (CARDS, WindowEvent::Focused(true)) => {
            let _ = app.emit_to(HOME, "back", ());
        }
        // With your cards open, closing the small window only puts it away.
        (HOME, WindowEvent::CloseRequested { api, .. }) if app.get_webview_window(CARDS).is_some() => {
            api.prevent_close();
            let _ = window.hide();
        }
        _ => {}
    }
}
